import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALLOWED_API_HOSTS, DEFAULT_CONFIG, STORAGE_KEYS } from '../src/config/constants.js';
import { HttpClient } from '../src/services/http-client.js';
import { TtsService } from '../src/services/tts-service.js';
import { AppStore } from '../src/storage/app-store.js';
import { createBackgroundController, validateProxyRequest } from '../extension/src/background.js';
import { createExtensionHttpTransport } from '../extension/src/extension-http-transport.js';
import { ExtensionStorageAdapter } from '../extension/src/extension-storage-adapter.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

function createMockExtensionApi(initialLocal = {}) {
  const localData = { ...initialLocal };
  const listeners = new Set();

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
        set: async items => {
          const changes = {};
          for (const [k, v] of Object.entries(items)) {
            changes[k] = { oldValue: localData[k], newValue: v };
            localData[k] = v;
          }
          for (const fn of [...listeners]) fn(changes, 'local');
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
  it('hydrates AppStore from browser.storage.local, syncs external changes, and ignores self-echo', async () => {
    const mock = createMockExtensionApi({
      [STORAGE_KEYS.CONFIG]: {
        ...DEFAULT_CONFIG,
        studyLang: 'ja',
        nativeLang: 'ru',
        deeplKey: '12345678-aaaa-bbbb-cccc-1234567890ab:fx',
        _updatedAt: 1000,
      },
      [STORAGE_KEYS.WORDS]: {
        'ja-ru': [{ w: '猫', tr: 'кошка', read: 'neko', ctx: '猫が好き', url: '', d: '2026-12-21' }],
      },
      [STORAGE_KEYS.WORDS_TS]: 1000,
    });

    let nowVal = 2000;
    const adapter = new ExtensionStorageAdapter({ api: mock.api, now: () => nowVal });
    await adapter.init();
    const store = new AppStore(adapter, { browserLang: 'en-US' });

    assert.equal(store.getConfig().studyLang, 'ja');
    assert.equal(store.getConfig().deeplKey, '12345678-aaaa-bbbb-cccc-1234567890ab:fx');
    assert.equal(store.hasWord('猫', 'ja-ru'), true);

    let extCfgEvents = 0;
    let extWordEvents = 0;
    store.subscribeConfig((_cfg, meta) => { if (meta?.external) extCfgEvents++; });
    store.subscribeWords((_w, meta) => { if (meta?.external) extWordEvents++; });

    // Local writes must persist to browser.storage.local without triggering external self-echo
    store.saveConfig({ ...store.getConfig(), theme: 'midnight' });
    store.toggleWord('犬', 'собака', 'inu', '', '', 'ja-ru');
    await adapter.flush();

    assert.equal(mock.getLocal()[STORAGE_KEYS.CONFIG].theme, 'midnight');
    assert.equal(mock.getLocal()[STORAGE_KEYS.WORDS]['ja-ru'].length, 2);
    assert.equal(extCfgEvents, 0);
    assert.equal(extWordEvents, 0);

    // External update (e.g. from toolbar popup or another tab) must propagate immediately
    nowVal += 500;
    await mock.emitExternalChange({
      [STORAGE_KEYS.CONFIG]: { ...store.getConfig(), studyLang: 'de', _updatedAt: nowVal },
    });
    assert.equal(store.getConfig().studyLang, 'de');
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

  it('validates background proxy URLs, headers, sender id, credentials: omit, and binary MP3 round-trip', async () => {
    // Host & protocol & method & header validation
    assert.equal(validateProxyRequest({ url: 'https://evil.example/api', method: 'GET' }).ok, false);
    assert.equal(validateProxyRequest({ url: 'http://translate.googleapis.com/x', method: 'GET' }).ok, false);
    assert.equal(validateProxyRequest({ url: 'https://translate.googleapis.com/x', method: 'DELETE' }).ok, false);

    const gReq = validateProxyRequest({
      url: 'https://translate.googleapis.com/translate_a/single?q=hi',
      method: 'GET',
      headers: { Authorization: 'Bearer secret', 'X-Evil': '1', 'Content-Type': 'application/json' },
    });
    assert.equal(gReq.ok, true);
    assert.equal(gReq.headers.Authorization, undefined);
    assert.equal(gReq.headers['X-Evil'], undefined);
    assert.equal(gReq.headers['Content-Type'], 'application/json');

    const dlReq = validateProxyRequest({
      url: 'https://api-free.deepl.com/v2/translate',
      method: 'POST',
      headers: { Authorization: 'DeepL-Auth-Key test:fx', 'Content-Type': 'application/x-www-form-urlencoded' },
      data: 'text=hi',
    });
    assert.equal(dlReq.ok, true);
    assert.equal(dlReq.headers.Authorization, 'DeepL-Auth-Key test:fx');

    // Full end-to-end round-trip: TtsService -> HttpClient -> ExtensionHttpTransport -> BackgroundController
    const mp3 = new Uint8Array(256);
    mp3[0] = 0x49; mp3[1] = 0x44; mp3[2] = 0x33; // "ID3"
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

    // Reject foreign sender id
    assert.equal(bg.handleMessage({ type: 'ywc:http', url: 'https://translate.google.com/translate_tts' }, { id: 'other-ext' }), null);

    const mockApi = {
      runtime: {
        id: 'ext-self',
        sendMessage: msg => bg.handleMessage(msg, { id: 'ext-self' }),
      },
    };
    const http = new HttpClient(createExtensionHttpTransport(mockApi));
    const tts = new TtsService(http);

    const audioBuf = await tts.fetchGoogleTts('hello', 'en');
    const outBytes = new Uint8Array(audioBuf);
    assert.equal(outBytes.byteLength, 256);
    assert.equal(outBytes[0], 0x49);
    assert.equal(outBytes[255], 0xAB);
    assert.equal(seenInit.credentials, 'omit');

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
  });

  it('builds clean Chrome, Firefox, and Safari MV3 bundles with valid manifests, icons, and zero GM_* leaks', () => {
    const targets = ['chrome', 'firefox', 'safari'];
    const expectedHosts = new Set([
      'https://www.youtube.com/*',
      'https://youtube.com/*',
      ...ALLOWED_API_HOSTS.map(h => `https://${h}/*`),
    ]);

    for (const target of targets) {
      const dir = path.join(ROOT, 'dist', target);
      const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));

      assert.equal(manifest.manifest_version, 3);
      assert.equal(manifest.version, PKG.version);
      assert.deepEqual(manifest.permissions, ['storage', 'declarativeNetRequestWithHostAccess']);
      assert.deepEqual(new Set(manifest.host_permissions), expectedHosts);
      assert.equal(manifest.host_permissions.includes('<all_urls>'), false);

      if (target === 'firefox') {
        assert.deepEqual(manifest.background, { scripts: ['background.js'] });
        assert.ok(manifest.browser_specific_settings?.gecko?.id);
      } else {
        assert.deepEqual(manifest.background, { service_worker: 'background.js' });
        assert.equal(Object.hasOwn(manifest.background, 'persistent'), false);
      }

      // Required assets & valid PNG magic bytes for all icon sizes
      for (const asset of ['popup.html', 'popup.css', 'rules-tts.json']) {
        assert.equal(fs.existsSync(path.join(dir, asset)), true, `Missing ${asset} in dist/${target}`);
      }
      for (const sz of [16, 32, 48, 128]) {
        const iconBytes = fs.readFileSync(path.join(dir, 'icons', `icon-${sz}.png`));
        assert.equal(iconBytes[0], 137);
        assert.equal(iconBytes[1], 80);
        assert.equal(iconBytes[2], 78);
        assert.equal(iconBytes[3], 71);
      }

      // All JS bundles parse cleanly and contain zero GM_*, zero forbidden sinks, zero localStorage mirror keys
      for (const script of ['content.js', 'background.js', 'popup.js']) {
        const src = fs.readFileSync(path.join(dir, script), 'utf8');
        assert.doesNotThrow(() => new Function(src), `Syntax error in dist/${target}/${script}`);
        assert.equal(/\bGM_/.test(src), false, `Unexpected GM_* reference in dist/${target}/${script}`);
        assert.equal(/innerHTML|outerHTML|insertAdjacentHTML|\beval\(|unsafeWindow|\bconfirm\(/.test(src), false);
        assert.equal(/ywc_config_ls_v1|ywc_words_ls_v1/.test(src), false, `Unexpected localStorage mirror in dist/${target}/${script}`);
      }
    }
  });
});
