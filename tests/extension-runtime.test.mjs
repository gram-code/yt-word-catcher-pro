import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALLOWED_API_HOSTS,
  ALLOWED_API_PATHS,
  DEEPL_STORED_SENTINEL,
  DEFAULT_CONFIG,
  STORAGE_KEYS,
  UI_LANGS,
} from '../src/config/constants.js';
import { HttpClient } from '../src/services/http-client.js';
import { TranslationManager } from '../src/services/providers.js';
import { TtsService } from '../src/services/tts-service.js';
import { AppStore } from '../src/storage/app-store.js';
import { buildTtsRefererSessionRule, createBackgroundController, validateProxyRequest } from '../extension/src/background.js';
import { sendRuntimeMessage } from '../extension/src/browser-api.js';
import { createExtensionHttpTransport } from '../extension/src/extension-http-transport.js';
import { ExtensionStorageAdapter } from '../extension/src/extension-storage-adapter.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

function createMockExtensionApi(initialLocal = {}, { delaySet = false } = {}) {
  const localData = { ...initialLocal };
  const listeners = new Set();
  const deferredSets = [];
  const setWaiters = [];

  const api = {
    runtime: { id: 'ext-test-id' },
    storage: {
      local: {
        get: async keys => {
          const out = {};
          const list = Array.isArray(keys) ? keys : [keys];
          for (const k of list) {
            if (Object.hasOwn(localData, k)) out[k] = localData[k];
          }
          return out;
        },
        set: items => {
          const apply = () => {
            const changes = {};
            for (const [k, v] of Object.entries(items)) {
              changes[k] = { oldValue: localData[k], newValue: v };
              localData[k] = v;
            }
            for (const fn of [...listeners]) fn(changes, 'local');
          };
          if (!delaySet) {
            apply();
            return Promise.resolve();
          }
          return new Promise(resolve => {
            deferredSets.push(() => {
              apply();
              resolve();
            });
            const waiter = setWaiters.shift();
            if (waiter) waiter();
          });
        },
      },
      onChanged: {
        addListener: fn => listeners.add(fn),
        removeListener: fn => listeners.delete(fn),
      },
    },
  };

  return {
    api,
    getLocal: () => localData,
    listenerCount: () => listeners.size,
    flushNextSet: async () => {
      if (!deferredSets.length) {
        await new Promise(resolve => setWaiters.push(resolve));
      }
      const fn = deferredSets.shift();
      if (fn) fn();
    },
    emitExternalChange: async items => {
      const changes = {};
      for (const [k, v] of Object.entries(items)) {
        changes[k] = { oldValue: localData[k], newValue: v };
        localData[k] = v;
      }
      for (const fn of [...listeners]) fn(changes, 'local');
    },
  };
}

describe('Extension runtime (storage, background proxy, bundles)', () => {
  it('hydrates AppStore from browser.storage.local, masks deeplKey in content cache, and ignores self-echo across rapid writes', async () => {
    const realKey = '12345678-aaaa-bbbb-cccc-1234567890ab:fx';
    const mock = createMockExtensionApi({
      [STORAGE_KEYS.CONFIG]: {
        ...DEFAULT_CONFIG,
        studyLang: 'ja',
        nativeLang: 'ru',
        deeplKey: realKey,
        _updatedAt: 1000,
      },
      [STORAGE_KEYS.WORDS]: {
        'ja-ru': [{ w: '猫', tr: 'кошка', read: 'neko', ctx: '猫が好き', url: '', d: '2026-12-21' }],
      },
      [STORAGE_KEYS.WORDS_TS]: 1000,
    }, { delaySet: true });

    let nowVal = 2000;
    const adapter = new ExtensionStorageAdapter({ api: mock.api, now: () => nowVal, maskSecrets: true });
    await adapter.init();
    const store = new AppStore(adapter, { browserLang: 'en-US' });

    // Content script cache only sees sentinel, never the raw DeepL key
    assert.equal(store.getConfig().studyLang, 'ja');
    assert.equal(store.getConfig().deeplKey, DEEPL_STORED_SENTINEL);
    assert.equal(store.hasWord('猫', 'ja-ru'), true);

    let extCfgEvents = 0;
    let extWordEvents = 0;
    store.subscribeConfig((_cfg, meta) => { if (meta?.external) extCfgEvents++; });
    store.subscribeWords((_w, meta) => { if (meta?.external) extWordEvents++; });

    // Rapid consecutive writes before storage.onChanged fires must NOT roll back cache
    store.saveConfig({ ...store.getConfig(), theme: 'midnight' });
    store.toggleWord('犬', 'собака', 'inu', '', '', 'ja-ru');
    store.toggleWord('鳥', 'птица', 'tori', '', '', 'ja-ru');

    // Flush queued storage.local.set calls one by one (simulating async onChanged arrival)
    await mock.flushNextSet(); // config write
    await mock.flushNextSet(); // words write #1 (2 words) -> must NOT roll back cache from 3 words!
    assert.equal(store.getWords('ja-ru').length, 3);
    await mock.flushNextSet(); // words write #2 (3 words)
    await adapter.flush();

    assert.equal(store.getWords('ja-ru').length, 3);
    assert.equal(mock.getLocal()[STORAGE_KEYS.WORDS]['ja-ru'].length, 3);
    // Saving unrelated config change migrated legacy v11 DeepL key into STORAGE_KEYS.DEEPL_KEY
    // and kept STORAGE_KEYS.CONFIG free of plaintext secrets.
    assert.equal(mock.getLocal()[STORAGE_KEYS.CONFIG].theme, 'midnight');
    assert.equal(mock.getLocal()[STORAGE_KEYS.CONFIG].deeplKey, DEEPL_STORED_SENTINEL);
    assert.equal(mock.getLocal()[STORAGE_KEYS.DEEPL_KEY], realKey);
    assert.equal(store.getConfig().deeplKey, DEEPL_STORED_SENTINEL);
    assert.equal(extCfgEvents, 0);
    assert.equal(extWordEvents, 0);

    // External update (e.g. from toolbar popup or another tab) must propagate immediately
    nowVal += 500;
    await mock.emitExternalChange({
      [STORAGE_KEYS.CONFIG]: { ...mock.getLocal()[STORAGE_KEYS.CONFIG], studyLang: 'de', _updatedAt: nowVal },
    });
    assert.equal(store.getConfig().studyLang, 'de');
    assert.equal(store.getConfig().deeplKey, DEEPL_STORED_SENTINEL);
    assert.equal(extCfgEvents, 1);

    nowVal += 500;
    await mock.emitExternalChange({
      [STORAGE_KEYS.WORDS]: { 'de-ru': [{ w: 'Hund', tr: 'собака', read: '', ctx: '', url: '', d: '2026-12-21' }] },
      [STORAGE_KEYS.WORDS_TS]: nowVal,
    });
    assert.equal(store.hasWord('Hund', 'de-ru'), true);
    assert.equal(extWordEvents, 1);

    store.destroy();
    assert.equal(mock.listenerCount(), 0);
  });

  it('calls browser.* Promise APIs directly without passing extra callback arguments', async () => {
    const savedBrowser = globalThis.browser;
    try {
      let argCounts = [];
      globalThis.browser = {
        runtime: {
          id: 'ff-test',
          sendMessage: (...args) => {
            argCounts.push(args.length);
            if (args.length > 1) throw new TypeError('Unexpected callback argument in browser.*');
            return Promise.resolve({ ok: true });
          },
        },
      };
      const res = await sendRuntimeMessage(globalThis.browser, { type: 'ywc:ping' });
      assert.deepEqual(res, { ok: true });
      assert.deepEqual(argCounts, [1]);
    } finally {
      if (savedBrowser === undefined) delete globalThis.browser;
      else globalThis.browser = savedBrowser;
    }
  });

  it('validates background proxy URLs, isolates stored DeepL key in background, enforces credentials: omit, and proxies binary MP3', async () => {
    assert.equal(validateProxyRequest({ url: 'https://evil.example/api', method: 'GET' }).ok, false);
    assert.equal(validateProxyRequest({ url: 'http://translate.googleapis.com/translate_a/single', method: 'GET' }).ok, false);
    assert.equal(validateProxyRequest({ url: 'https://translate.googleapis.com/translate_a/single', method: 'DELETE' }).ok, false);
    assert.equal(validateProxyRequest({ url: 'https://translate.googleapis.com:8443/translate_a/single', method: 'GET' }).ok, false);
    assert.equal(validateProxyRequest({ url: 'https://user:pass@translate.googleapis.com/translate_a/single', method: 'GET' }).ok, false);
    assert.equal(validateProxyRequest({ url: 'https://translate.googleapis.com/other/path', method: 'GET' }).ok, false);

    const gReq = validateProxyRequest({
      url: 'https://translate.googleapis.com/translate_a/single?q=hi',
      method: 'GET',
      headers: { Authorization: 'Bearer secret', 'X-Evil': '1', 'Content-Type': 'application/json' },
    });
    assert.equal(gReq.ok, true);
    assert.equal(gReq.headers.Authorization, undefined);
    assert.equal(gReq.headers['X-Evil'], undefined);
    assert.equal(gReq.headers['Content-Type'], 'application/json');

    // DeepL sentinel flow: content script never sends raw key; background injects Pro/Free URL + Authorization
    let seenUrl = '';
    let seenHeaders = null;
    const seenMessages = [];
    const deeplBg = createBackgroundController({
      runtimeId: 'ext-self',
      readStoredDeepLKey: async () => 'pro-secret-key-999',
      fetchImpl: async (url, init) => {
        seenUrl = url;
        seenHeaders = init.headers;
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ translations: [{ text: 'Привет' }] }),
        };
      },
    });
    const deeplApi = {
      runtime: {
        id: 'ext-self',
        sendMessage: msg => {
          seenMessages.push(msg);
          return deeplBg.handleMessage(msg, { id: 'ext-self' });
        },
      },
    };
    const tm = new TranslationManager(new HttpClient(createExtensionHttpTransport(deeplApi)));
    const tr = await tm.translate('hello', {
      ...DEFAULT_CONFIG,
      studyLang: 'en',
      nativeLang: 'ru',
      providerOrder: ['deepl'],
      deeplKey: DEEPL_STORED_SENTINEL,
    });
    assert.equal(tr.main, 'Привет');
    assert.equal(seenUrl, 'https://api.deepl.com/v2/translate');
    assert.equal(seenHeaders.Authorization, 'DeepL-Auth-Key pro-secret-key-999');
    assert.equal(JSON.stringify(seenMessages).includes('pro-secret-key-999'), false);

    // Binary MP3 round-trip via background proxy
    const mp3 = new Uint8Array(256);
    mp3[0] = 0x49; mp3[1] = 0x44; mp3[2] = 0x33;
    mp3[255] = 0xAB;
    let seenInit = null;

    const bg = createBackgroundController({
      runtimeId: 'ext-self',
      fetchImpl: async (_url, init) => {
        seenInit = init;
        return {
          ok: true,
          status: 200,
          arrayBuffer: async () => mp3.buffer.slice(0),
          text: async () => '{"ok":true}',
        };
      },
    });

    assert.equal(bg.handleMessage({ type: 'ywc:http', url: 'https://translate.google.com/translate_tts' }, { id: 'other-ext' }), null);

    const mockApi = {
      runtime: {
        id: 'ext-self',
        sendMessage: msg => bg.handleMessage(msg, { id: 'ext-self' }),
      },
    };
    const tts = new TtsService(new HttpClient(createExtensionHttpTransport(mockApi)));
    const audioBuf = await tts.fetchGoogleTts('hello', 'en');
    const outBytes = new Uint8Array(audioBuf);
    assert.equal(outBytes.byteLength, 256);
    assert.equal(outBytes[0], 0x49);
    assert.equal(outBytes[255], 0xAB);
    assert.equal(seenInit.credentials, 'omit');
    assert.equal(seenInit.redirect, 'error');

    // Non-OK arraybuffer response must skip reading/encoding body to base64
    let abCalled = false;
    const errBg = createBackgroundController({
      runtimeId: 'ext-self',
      fetchImpl: async () => ({
        ok: false,
        status: 429,
        arrayBuffer: async () => { abCalled = true; return new ArrayBuffer(10); },
      }),
    });
    const errRes = await errBg.handleMessage({
      type: 'ywc:http',
      method: 'GET',
      url: 'https://translate.google.com/translate_tts?q=hi',
      responseType: 'arraybuffer',
    }, { id: 'ext-self' });
    assert.equal(errRes.ok, false);
    assert.equal(errRes.status, 429);
    assert.equal(errRes.responseBase64, '');
    assert.equal(abCalled, false);

    // Abort in-flight request via ywc:http-abort
    let fetchAborted = false;
    const abortBg = createBackgroundController({
      runtimeId: 'ext-self',
      fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          fetchAborted = true;
          const e = new Error('Aborted');
          e.name = 'AbortError';
          reject(e);
        });
      }),
    });
    const abortApi = {
      runtime: {
        id: 'ext-self',
        sendMessage: msg => abortBg.handleMessage(msg, { id: 'ext-self' }),
      },
    };
    const abortHttp = new HttpClient(createExtensionHttpTransport(abortApi));
    const ac = new AbortController();
    const pending = abortHttp.request({ url: 'https://translate.googleapis.com/translate_a/single' }, ac.signal);
    ac.abort();
    await assert.rejects(pending, err => err.code === 'aborted');
    assert.equal(fetchAborted, true);
    assert.equal(abortBg.inFlightCount(), 0);

    // Cross-tab abort isolation: tab 1 aborting req-1 must NOT abort tab 2's req-1
    let tab2Aborted = false;
    let resolveTab2;
    const isoBg = createBackgroundController({
      runtimeId: 'ext-self',
      fetchImpl: (_url, init) => new Promise((resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          tab2Aborted = true;
          const e = new Error('Aborted');
          e.name = 'AbortError';
          reject(e);
        });
        resolveTab2 = () => resolve({ ok: true, status: 200, text: async () => 'ok' });
      }),
    });
    const tab2Req = isoBg.handleMessage(
      { type: 'ywc:http', requestId: 'same-id', method: 'GET', url: 'https://translate.googleapis.com/translate_a/single?q=a' },
      { id: 'ext-self', tab: { id: 2 }, frameId: 0 }
    );
    await isoBg.handleMessage(
      { type: 'ywc:http-abort', requestId: 'same-id' },
      { id: 'ext-self', tab: { id: 1 }, frameId: 0 }
    );
    assert.equal(tab2Aborted, false);
    resolveTab2();
    const tab2Res = await tab2Req;
    assert.equal(tab2Res.ok, true);

    // Oversized response must be rejected cleanly
    const bigBg = createBackgroundController({
      runtimeId: 'ext-self',
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        headers: { get: k => (k === 'content-length' ? String(5 * 1024 * 1024) : null) },
        text: async () => 'x',
      }),
    });
    const bigRes = await bigBg.handleMessage(
      { type: 'ywc:http', method: 'GET', url: 'https://translate.googleapis.com/translate_a/single?q=hi' },
      { id: 'ext-self' }
    );
    assert.equal(bigRes.ok, false);
    assert.equal(bigRes.errorCode, 'network');
  });

  it('preserves dedicated DeepL key on storageGet failure and distinguishes same-ms cross-tab writes from self-echo', async () => {
    const realKey = '12345678-aaaa-bbbb-cccc-1234567890ab:fx';
    const mock = createMockExtensionApi({
      [STORAGE_KEYS.DEEPL_KEY]: realKey,
      [STORAGE_KEYS.CONFIG]: { ...DEFAULT_CONFIG, deeplKey: DEEPL_STORED_SENTINEL, _updatedAt: 1000 },
    });

    const adapter = new ExtensionStorageAdapter({ api: mock.api, now: () => 2000, maskSecrets: true });
    await adapter.init();
    const store = new AppStore(adapter, { browserLang: 'en-US' });

    // Even if storage.local.get starts failing, saving unrelated config never reads or wipes DEEPL_KEY
    mock.api.storage.local.get = async () => { throw new Error('Transient read error'); };
    store.saveConfig({ ...store.getConfig(), theme: 'light' });
    await adapter.flush();
    assert.equal(mock.getLocal()[STORAGE_KEYS.DEEPL_KEY], realKey);
    assert.equal(mock.getLocal()[STORAGE_KEYS.CONFIG].theme, 'light');

    // Same-millisecond external write from another tab with different payload must NOT be treated as self-echo
    const delayedMock = createMockExtensionApi({
      [STORAGE_KEYS.CONFIG]: { ...DEFAULT_CONFIG, studyLang: 'en', nativeLang: 'ru', _updatedAt: 1000 },
    }, { delaySet: true });
    const adapter2 = new ExtensionStorageAdapter({ api: delayedMock.api, now: () => 3000, maskSecrets: true });
    await adapter2.init();
    const store2 = new AppStore(adapter2, { browserLang: 'en-US' });
    let extUpdates = 0;
    store2.subscribeConfig(() => { extUpdates++; });

    // Tab B queues write at ts=3000 (theme: 'midnight')
    store2.saveConfig({ ...store2.getConfig(), theme: 'midnight' });
    // Before Tab B flushes, Tab A lands an external write ALSO at ts=3000 (theme: 'classic')
    await delayedMock.emitExternalChange({
      [STORAGE_KEYS.CONFIG]: { ...DEFAULT_CONFIG, studyLang: 'en', nativeLang: 'ru', theme: 'classic', _updatedAt: 3000 },
    });
    assert.equal(extUpdates, 2); // 1 local save + 1 external update from Tab A (NOT swallowed!)
    assert.equal(store2.getConfig().theme, 'classic');
    await delayedMock.flushNextSet();
    await adapter2.flush();
    // Once Tab B's queued write actually lands in storage last, Tab B reconciles its cache with storage truth.
    assert.equal(delayedMock.getLocal()[STORAGE_KEYS.CONFIG].theme, 'midnight');
    assert.equal(store2.getConfig().theme, 'midnight');

    store.destroy();
    store2.destroy();

    // When storage.local.set rejects for words while a queued config write succeeds,
    // adapter rolls back ONLY words without clobbering the updated config cache.
    const failingMock = createMockExtensionApi({
      [STORAGE_KEYS.CONFIG]: { ...DEFAULT_CONFIG, theme: 'youtube', _updatedAt: 1000 },
      [STORAGE_KEYS.WORDS]: { 'en-ru': [{ w: 'kept', tr: 'сохранено', read: '', ctx: '', url: '', d: '2026-12-21' }] },
      [STORAGE_KEYS.WORDS_TS]: 1000,
    });
    const adapter3 = new ExtensionStorageAdapter({ api: failingMock.api, now: () => 5000, maskSecrets: true });
    await adapter3.init();
    const store3 = new AppStore(adapter3, { browserLang: 'en-US' });
    let writeErrors = 0;
    store3.subscribeWriteError(() => { writeErrors++; });
    const origSet = failingMock.api.storage.local.set;
    failingMock.api.storage.local.set = async items => {
      if (Object.hasOwn(items, STORAGE_KEYS.WORDS)) {
        throw new Error('QUOTA_BYTES quota exceeded');
      }
      return origSet(items);
    };

    store3.toggleWord('overflow', 'переполнение', '', '', '', 'en-ru');
    store3.saveConfig({ ...store3.getConfig(), theme: 'midnight' });
    await adapter3.flush();
    assert.equal(writeErrors, 1);
    assert.equal(store3.hasWord('overflow', 'en-ru'), false);
    assert.equal(store3.hasWord('kept', 'en-ru'), true);
    assert.equal(store3.getConfig().theme, 'midnight');
    assert.equal(failingMock.getLocal()[STORAGE_KEYS.CONFIG].theme, 'midnight');
    store3.destroy();

    // Legacy v11 DeepL key must NOT be wiped if write #1 fails storageSet while write #2 is queued
    const legacyMock = createMockExtensionApi({
      [STORAGE_KEYS.CONFIG]: { ...DEFAULT_CONFIG, deeplKey: realKey, _updatedAt: 1000 },
    });
    let failFirstLegacySet = true;
    let releaseFirstLegacySet;
    const origLegacySet = legacyMock.api.storage.local.set;
    legacyMock.api.storage.local.set = items => {
      if (failFirstLegacySet) {
        failFirstLegacySet = false;
        return new Promise((_res, rej) => {
          releaseFirstLegacySet = () => rej(new Error('Transient set error'));
        });
      }
      return origLegacySet(items);
    };
    const legacyAdapter = new ExtensionStorageAdapter({ api: legacyMock.api, now: () => 6000, maskSecrets: true });
    await legacyAdapter.init();
    legacyAdapter.writeConfig({ ...DEFAULT_CONFIG, deeplKey: DEEPL_STORED_SENTINEL, theme: 'light' });
    await new Promise(r => setTimeout(r, 10));
    legacyAdapter.writeConfig({ ...DEFAULT_CONFIG, deeplKey: DEEPL_STORED_SENTINEL, theme: 'classic' });
    releaseFirstLegacySet();
    const okLegacy = await legacyAdapter.flush();
    assert.equal(okLegacy, true);
    assert.equal(legacyMock.getLocal()[STORAGE_KEYS.DEEPL_KEY], realKey);
    assert.equal(legacyMock.getLocal()[STORAGE_KEYS.CONFIG].theme, 'classic');
  });

  it('enforces exact API paths, streaming response byte limits with body cancel, and avoids non-TypeError retries in browser-api', async () => {
    // Subpath under allowed endpoint is rejected
    assert.equal(validateProxyRequest({ url: 'https://translate.googleapis.com/translate_a/single/extra', method: 'GET' }).ok, false);

    // Chunked response without Content-Length exceeding MAX_RESPONSE_BYTES must cancel reader early
    let readerCancelled = false;
    const chunk = new Uint8Array(600 * 1024);
    let reads = 0;
    const streamBg = createBackgroundController({
      runtimeId: 'ext-self',
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        headers: { get: () => null },
        body: {
          getReader: () => ({
            read: async () => {
              reads++;
              if (reads <= 10) return { done: false, value: chunk };
              return { done: true, value: undefined };
            },
            cancel: async () => { readerCancelled = true; },
            releaseLock: () => {},
          }),
        },
      }),
    });
    const streamRes = await streamBg.handleMessage(
      { type: 'ywc:http', method: 'GET', url: 'https://translate.googleapis.com/translate_a/single?q=hi' },
      { id: 'ext-self' }
    );
    assert.equal(streamRes.ok, false);
    assert.equal(streamRes.errorCode, 'network');
    assert.equal(readerCancelled, true);
    assert.ok(reads <= 4, `Expected early stream abort, got ${reads} reads`);

    // Chrome callback path does not re-invoke API on non-TypeError synchronous throws
    let invokeCount = 0;
    const chromeMock = {
      runtime: {
        id: 'chrome-test',
        sendMessage: () => {
          invokeCount++;
          throw new Error('Extension context invalidated');
        },
      },
    };
    await assert.rejects(sendRuntimeMessage(chromeMock, { type: 'ywc:ping' }), /Extension context invalidated/);
    assert.equal(invokeCount, 1);
  });

  it('builds clean Chrome and Firefox MV3 bundles with _locales, options_ui, valid icons, and zero GM_* leaks', () => {
    const targets = ['chrome', 'firefox'];
    const expectedHosts = new Set([
      'https://www.youtube.com/*',
      'https://youtube.com/*',
      ...ALLOWED_API_HOSTS.map(h => `https://${h}/*`),
    ]);

    for (const target of targets) {
      const dir = path.join(ROOT, 'dist', target);
      const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));

      assert.equal(manifest.manifest_version, 3);
      assert.equal(manifest.default_locale, 'en');
      assert.equal(manifest.name, '__MSG_extName__');
      assert.equal(manifest.description, '__MSG_extDescription__');
      assert.equal(manifest.version, PKG.version);
      assert.deepEqual(manifest.options_ui, { page: 'options.html', open_in_tab: true });
      assert.deepEqual(manifest.permissions, ['storage', 'declarativeNetRequestWithHostAccess']);
      assert.deepEqual(new Set(manifest.host_permissions), expectedHosts);
      assert.equal(manifest.host_permissions.includes('<all_urls>'), false);

      if (target === 'firefox') {
        assert.deepEqual(manifest.background, { scripts: ['background.js'] });
        assert.ok(manifest.browser_specific_settings?.gecko?.id);
        assert.equal(manifest.browser_specific_settings?.gecko?.strict_min_version, '140.0');
      } else {
        assert.deepEqual(manifest.background, { service_worker: 'background.js' });
        assert.equal(Object.hasOwn(manifest.background, 'persistent'), false);
      }

      // Single-source-of-truth host parity across constants.js, meta.user.js, and manifests
      assert.deepEqual(Object.keys(ALLOWED_API_PATHS).sort(), [...ALLOWED_API_HOSTS].sort());
      const metaSrc = fs.readFileSync(path.join(ROOT, 'src', 'meta.user.js'), 'utf8');
      const connectHosts = [...metaSrc.matchAll(/^\/\/ @connect\s+(\S+)\s*$/gm)].map(m => m[1]).sort();
      assert.deepEqual(connectHosts, [...ALLOWED_API_HOSTS].sort());

      // TTS Referer uses a session DNR rule scoped to tabIds: [-1], not a global static ruleset
      assert.equal(manifest.declarative_net_request, undefined);
      const sessionRule = buildTtsRefererSessionRule();
      assert.deepEqual(sessionRule.condition.tabIds, [-1]);
      assert.deepEqual(sessionRule.condition.resourceTypes, ['xmlhttprequest', 'other']);
      assert.equal(fs.existsSync(path.join(dir, 'rules-tts.json')), false);

      for (const locale of UI_LANGS) {
        const msgFile = path.join(dir, '_locales', locale, 'messages.json');
        const msgs = JSON.parse(fs.readFileSync(msgFile, 'utf8'));
        assert.ok(msgs.extName?.message);
        assert.ok(msgs.extDescription?.message);
        assert.ok(
          msgs.extName.message.length <= 45,
          `extName too long for AMO (${locale}: ${msgs.extName.message.length} > 45)`
        );
        assert.ok(
          msgs.extDescription.message.length <= 132,
          `extDescription too long for CWS/AMO (${locale}: ${msgs.extDescription.message.length} > 132)`
        );
      }

      const optionsHtml = fs.readFileSync(path.join(dir, 'options.html'), 'utf8');
      assert.equal(/<style\b/i.test(optionsHtml), false, 'options.html should not contain inline <style>');
      assert.equal(/<script[^>]*>[^<]+<\/script>/i.test(optionsHtml), false, 'options.html should not contain inline <script>');

      const popupCss = fs.readFileSync(path.join(dir, 'popup.css'), 'utf8');
      assert.equal(/font:\s*[^;]+\s+inherit\b/.test(popupCss), false, 'popup.css must not use invalid font shorthand with inherit');

      for (const asset of ['popup.html', 'popup.css', 'options.html']) {
        assert.equal(fs.existsSync(path.join(dir, asset)), true, `Missing ${asset} in dist/${target}`);
      }
      for (const sz of [16, 32, 48, 128]) {
        const iconBytes = fs.readFileSync(path.join(dir, 'icons', `icon-${sz}.png`));
        assert.equal(iconBytes[0], 137);
        assert.equal(iconBytes[1], 80);
        assert.equal(iconBytes[2], 78);
        assert.equal(iconBytes[3], 71);
      }

      for (const script of ['content.js', 'background.js', 'popup.js', 'options.js']) {
        const src = fs.readFileSync(path.join(dir, script), 'utf8');
        assert.doesNotThrow(() => new Function(src), `Syntax error in dist/${target}/${script}`);
        assert.equal(/\bGM_/.test(src), false, `Unexpected GM_* reference in dist/${target}/${script}`);
        assert.equal(/innerHTML|outerHTML|insertAdjacentHTML|\beval\(|unsafeWindow|\bconfirm\(/.test(src), false);
        assert.equal(/ywc_config_ls_v1|ywc_words_ls_v1/.test(src), false, `Unexpected localStorage mirror in dist/${target}/${script}`);
      }
    }
  });
});
