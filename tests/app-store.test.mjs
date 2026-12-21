import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, STORAGE_KEYS } from '../src/config/constants.js';
import { AppStore } from '../src/storage/app-store.js';
import { LS_STORAGE_KEYS, MAX_LS_VALUE_LENGTH, UserscriptStorageAdapter } from '../src/storage/storage-adapter.js';

function createMockEnv({ gm = {}, ls = {}, nowStart = 1_700_000_000_000 } = {}) {
  let gmStore = { ...gm };
  let lsStore = { ...ls };
  let gmGetCalls = 0;
  let nowVal = nowStart;
  let nextListenerId = 1;
  const gmListeners = new Map();
  const winListeners = new Map();

  const env = {
    gmGet: (k, d) => {
      gmGetCalls++;
      return Object.prototype.hasOwnProperty.call(gmStore, k) ? gmStore[k] : d;
    },
    gmSet: (k, v) => { gmStore[k] = v; },
    gmAddListener: (k, cb) => {
      const id = nextListenerId++;
      gmListeners.set(id, { k, cb });
      return id;
    },
    gmRemoveListener: id => { gmListeners.delete(id); },
    localStorage: {
      getItem: k => (Object.prototype.hasOwnProperty.call(lsStore, k) ? lsStore[k] : null),
      setItem: (k, v) => { lsStore[k] = String(v); },
    },
    windowObj: {
      addEventListener: (type, fn) => {
        if (!winListeners.has(type)) winListeners.set(type, new Set());
        winListeners.get(type).add(fn);
      },
      removeEventListener: (type, fn) => {
        winListeners.get(type)?.delete(fn);
      },
    },
    now: () => nowVal,
  };

  return {
    env,
    getGm: () => gmStore,
    setGm: next => { gmStore = next; },
    getLs: () => lsStore,
    setLs: next => { lsStore = next; },
    getGmReadCount: () => gmGetCalls,
    resetGmReadCount: () => { gmGetCalls = 0; },
    advanceTime: ms => { nowVal += ms; },
    emitGmRemote: (key, newVal) => {
      gmStore[key] = newVal;
      for (const { k, cb } of gmListeners.values()) {
        if (k === key) cb(k, null, newVal, true);
      }
    },
    emitStorageEvent: (key, newVal) => {
      lsStore[key] = newVal;
      for (const fn of (winListeners.get('storage') || [])) {
        fn({ key, newValue: newVal });
      }
    },
    listenerCount: () => gmListeners.size + (winListeners.get('storage')?.size || 0),
  };
}

describe('AppStore & UserscriptStorageAdapter', () => {
  it('serves hot reads (hasWord, getWords, getConfig) from in-memory cache without re-reading GM', () => {
    const mock = createMockEnv();
    const store = new AppStore(new UserscriptStorageAdapter(mock.env), { browserLang: 'ru-RU' });
    store.toggleWord('hello', 'привет', '', 'say hello', 'https://youtu.be/abcdefghijk?t=5', 'en-ru');

    mock.resetGmReadCount();
    assert.equal(store.hasWord('hello', 'en-ru'), true);
    assert.equal(store.hasWord('missing', 'en-ru'), false);
    assert.equal(store.getWords('en-ru').length, 1);
    assert.equal(store.getConfig().nativeLang, 'ru');
    assert.equal(mock.getGmReadCount(), 0);
    store.destroy();
  });

  it('never writes deeplKey into localStorage and recovers from full GM wipe (Safari scenario)', () => {
    const mock = createMockEnv();
    const store1 = new AppStore(new UserscriptStorageAdapter(mock.env), { browserLang: 'ru-RU' });
    store1.saveConfig({
      ...store1.getConfig(),
      studyLang: 'ja',
      nativeLang: 'ru',
      theme: 'midnight',
      deeplKey: '12345678-aaaa-bbbb-cccc-1234567890ab:fx',
    });
    store1.toggleWord('猫', 'кошка', 'neko', '猫が好き', 'https://youtu.be/abcdefghijk?t=12', 'ja-ru');
    store1.destroy();

    assert.equal(JSON.stringify(mock.getLs()).includes('12345678-aaaa'), false);

    // Simulate Tampermonkey Safari wiping GM storage on reload/update
    mock.setGm({});
    const store2 = new AppStore(new UserscriptStorageAdapter(mock.env), { browserLang: 'ru-RU' });
    assert.equal(store2.getConfig().studyLang, 'ja');
    assert.equal(store2.getConfig().nativeLang, 'ru');
    assert.equal(store2.getConfig().theme, 'midnight');
    assert.equal(store2.getConfig().deeplKey, '');
    assert.equal(store2.getWords('ja-ru').length, 1);
    assert.equal(store2.getWords('ja-ru')[0].w, '猫');
    store2.destroy();
  });

  it('prefers newer localStorage snapshot over stale GM snapshot while keeping deeplKey from GM', () => {
    const oldTs = 1_700_000_000_000;
    const newTs = oldTs + 5000;
    const mock = createMockEnv({
      gm: {
        [STORAGE_KEYS.CONFIG]: JSON.stringify({ ...DEFAULT_CONFIG, studyLang: 'en', nativeLang: 'ru', deeplKey: 'keep-me:fx', _updatedAt: oldTs }),
        [STORAGE_KEYS.WORDS]: JSON.stringify({ 'ja-ru': [] }),
        [STORAGE_KEYS.WORDS_TS]: JSON.stringify(oldTs),
      },
      ls: {
        [LS_STORAGE_KEYS.CONFIG]: JSON.stringify({ ...DEFAULT_CONFIG, studyLang: 'de', nativeLang: 'ru', _updatedAt: newTs }),
        [LS_STORAGE_KEYS.WORDS]: JSON.stringify({ 'ja-ru': [{ w: '犬', tr: 'собака', read: 'inu', ctx: '', url: '', d: '2026-12-21' }] }),
        [LS_STORAGE_KEYS.WORDS_TS]: JSON.stringify(newTs),
      },
      nowStart: newTs,
    });

    const store = new AppStore(new UserscriptStorageAdapter(mock.env), { browserLang: 'ru-RU' });
    assert.equal(store.getConfig().studyLang, 'de');
    assert.equal(store.getConfig().deeplKey, 'keep-me:fx');
    assert.equal(store.getWords('ja-ru').length, 1);

    // Intentional clearWords within the exact same ms still beats a stale GM revert!
    const snapshotBeforeClear = { ...mock.getGm() };
    store.clearWords('ja-ru');
    mock.setGm(snapshotBeforeClear);
    assert.equal(store.reloadWords()['ja-ru'].length, 0);
    store.destroy();
  });

  it('handles corrupt config without creating backup keys containing deeplKey, and deduplicates corrupt words backup', () => {
    const mock = createMockEnv({
      gm: {
        [STORAGE_KEYS.CONFIG]: '{corrupt_config_with_deeplKey',
        [STORAGE_KEYS.WORDS]: '{corrupt_words',
      },
    });
    const store = new AppStore(new UserscriptStorageAdapter(mock.env), { browserLang: 'en-US' });
    const corruptKey = store.getCorruptKey();
    assert.ok(corruptKey && corruptKey.startsWith(STORAGE_KEYS.CORRUPT_PREFIX));
    // Config was reset cleanly without spawning a backup key; only 1 words backup exists
    const corruptKeys = Object.keys(mock.getGm()).filter(
      k => k.startsWith(STORAGE_KEYS.CORRUPT_PREFIX) && k !== STORAGE_KEYS.CORRUPT_LAST_KEY
    );
    assert.equal(corruptKeys.length, 1);
    assert.equal(mock.getGm()[corruptKeys[0]], '{corrupt_words');
    assert.equal(Object.values(mock.getGm()).includes('{corrupt_config_with_deeplKey'), false);
    store.destroy();
  });

  it('syncs config and words across tabs via both GM listeners and window storage events, and cleans up on destroy', () => {
    const mock = createMockEnv();
    const store = new AppStore(new UserscriptStorageAdapter(mock.env), { browserLang: 'en-US' });
    let lastCfg = null;
    let lastCfgMeta = null;
    let lastWords = null;
    let lastWordsMeta = null;
    store.subscribeConfig((c, meta) => { lastCfg = c; lastCfgMeta = meta; });
    store.subscribeWords((w, meta) => { lastWords = w; lastWordsMeta = meta; });

    store.saveConfig({ ...store.getConfig(), studyLang: 'de', nativeLang: 'en' });
    assert.equal(lastCfg.studyLang, 'de');
    assert.deepEqual(lastCfgMeta, { external: false });

    mock.advanceTime(1000);
    mock.emitStorageEvent(
      LS_STORAGE_KEYS.CONFIG,
      JSON.stringify({ ...DEFAULT_CONFIG, studyLang: 'fr', nativeLang: 'en', _updatedAt: mock.env.now() })
    );
    assert.equal(lastCfg.studyLang, 'fr');
    assert.deepEqual(lastCfgMeta, { external: true });

    mock.advanceTime(1000);
    mock.emitGmRemote(
      STORAGE_KEYS.WORDS,
      JSON.stringify({ 'fr-en': [{ w: 'merci', tr: 'thanks', read: '', ctx: '', url: '', d: '2026-12-21' }] })
    );
    assert.equal(lastWords['fr-en'][0].w, 'merci');
    assert.deepEqual(lastWordsMeta, { external: true });

    store.destroy();
    assert.equal(mock.listenerCount(), 0);
  });

  it('tolerates throwing localStorage (QuotaExceededError / SecurityError)', () => {
    const mock = createMockEnv();
    mock.env.localStorage = {
      getItem: () => { throw new Error('SecurityError'); },
      setItem: () => { throw new Error('QuotaExceededError'); },
    };
    const store = new AppStore(new UserscriptStorageAdapter(mock.env), { browserLang: 'en-US' });
    store.saveConfig({ ...store.getConfig(), studyLang: 'it', nativeLang: 'en' });
    assert.equal(store.reloadConfig().studyLang, 'it');
    store.destroy();
  });

  it('rejects tampered far-future localStorage timestamps so host page cannot lock out GM storage', () => {
    const now = 1_700_000_000_000;
    const mock = createMockEnv({
      gm: {
        [STORAGE_KEYS.CONFIG]: JSON.stringify({ ...DEFAULT_CONFIG, studyLang: 'ja', nativeLang: 'ru', _updatedAt: now - 1000 }),
      },
      ls: {
        [LS_STORAGE_KEYS.CONFIG]: JSON.stringify({ ...DEFAULT_CONFIG, studyLang: 'tr', nativeLang: 'en', _updatedAt: now + 10 * 365 * 86_400_000 }),
      },
      nowStart: now,
    });
    const store = new AppStore(new UserscriptStorageAdapter(mock.env), { browserLang: 'ru-RU' });
    assert.equal(store.getConfig().studyLang, 'ja');
    store.destroy();
  });

  it('normalizes Turkish case (İ/I) and Unicode NFC/NFD without duplicates and rejects empty words in toggleWord', () => {
    const mock = createMockEnv();
    const store = new AppStore(new UserscriptStorageAdapter(mock.env), { browserLang: 'en-US' });

    // Empty / whitespace word guard
    assert.equal(store.toggleWord('', 'empty', '', '', '', 'en-ru'), false);
    assert.equal(store.toggleWord('   \t\n ', 'empty', '', '', '', 'en-ru'), false);
    assert.equal(store.getWords('en-ru').length, 0);

    // Turkish dotted/dotless I matching
    assert.equal(store.toggleWord('İstanbul', 'Istanbul', '', 'İstanbul güzel', '', 'tr-en'), true);
    assert.equal(store.hasWord('istanbul', 'tr-en'), true);
    assert.equal(store.enrichSavedWord('istanbul', 'tr-en', { tr: 'ignored', read: 'is-tan-bul' }), true);
    assert.equal(store.getWords('tr-en')[0].read, 'is-tan-bul');
    assert.equal(store.toggleWord('istanbul', 'Istanbul', '', '', '', 'tr-en'), false);
    assert.equal(store.getWords('tr-en').length, 0);

    assert.equal(store.toggleWord('IŞIK', 'light', '', '', '', 'tr-en'), true);
    assert.equal(store.hasWord('ışık', 'tr-en'), true);
    store.deleteWord('ışık', 'tr-en');
    assert.equal(store.getWords('tr-en').length, 0);

    // Unicode NFD vs NFC (Latin accent & Korean Hangul)
    assert.equal(store.toggleWord('cafe\u0301', 'coffee', '', '', '', 'fr-en'), true);
    assert.equal(store.getWords('fr-en')[0].w, 'café');
    assert.equal(store.hasWord('café', 'fr-en'), true);
    assert.equal(store.toggleWord('café', 'coffee', '', '', '', 'fr-en'), false);
    assert.equal(store.getWords('fr-en').length, 0);

    assert.equal(store.toggleWord('\u1100\u1161', 'go', '', '', '', 'ko-en'), true);
    assert.equal(store.getWords('ko-en')[0].w, '가');
    assert.equal(store.hasWord('가', 'ko-en'), true);
    store.destroy();
  });

  it('rejects oversized localStorage payloads before calling JSON.parse', () => {
    const oversized = '"' + 'a'.repeat(MAX_LS_VALUE_LENGTH) + '"';
    assert.ok(oversized.length > MAX_LS_VALUE_LENGTH);
    const mock = createMockEnv({
      ls: { [LS_STORAGE_KEYS.WORDS]: oversized },
    });
    const adapter = new UserscriptStorageAdapter(mock.env);

    const origParse = JSON.parse;
    let parseCalls = 0;
    JSON.parse = (...args) => {
      parseCalls++;
      return origParse(...args);
    };
    try {
      assert.equal(adapter._lsGet(LS_STORAGE_KEYS.WORDS), null);
      assert.equal(parseCalls, 0);
    } finally {
      JSON.parse = origParse;
    }
  });

  it('imports JSON vocabulary backups cleanly, deduplicating NFC/Turkish entries and stripping unsafe URLs', () => {
    const mock = createMockEnv();
    const store = new AppStore(new UserscriptStorageAdapter(mock.env), { browserLang: 'en-US' });
    store.toggleWord('İstanbul', 'Istanbul', '', '', 'https://youtu.be/abcdefghijk?t=5', 'tr-en');

    const res = store.importWordsBackup({
      format: 'yt-word-catcher-backup',
      version: 1,
      words: {
        'tr-en': [
          { w: 'istanbul', tr: 'dup', read: '', ctx: '', url: '' },
          { w: 'IŞIK', tr: 'light', read: '', ctx: 'IŞIK açıldı', url: 'https://evil.example/phish' },
        ],
        'fr-en': [
          { w: 'cafe\u0301', tr: 'coffee', read: '', ctx: '', url: 'https://youtu.be/abcdefghijk?t=9', d: '2026-12-20' },
          { w: 'café', tr: 'dup2', read: '', ctx: '', url: '' },
        ],
        '../../evil': [{ w: 'bad', tr: 'ignored' }],
      },
    });

    assert.deepEqual(res, { added: 2, skipped: 2, pairs: 2, valid: true });
    assert.equal(store.getWords('tr-en').length, 2);
    assert.equal(store.getWords('tr-en')[1].url, '');
    assert.equal(store.getWords('fr-en').length, 1);
    assert.equal(store.getWords('fr-en')[0].w, 'café');
    assert.equal(store.getWords('fr-en')[0].url, 'https://youtu.be/abcdefghijk?t=9');
    assert.equal(store.importWordsBackup(null).valid, false);
    assert.equal(store.importWordsBackup({}).valid, false);
    assert.equal(store.importWordsBackup({ name: 'package-json', version: '1.0.0' }).valid, false);
    assert.deepEqual(
      store.importWordsBackup({ format: 'yt-word-catcher-backup', version: 1, words: {} }),
      { added: 0, skipped: 0, pairs: 0, valid: true }
    );
    store.destroy();
  });

  it('rejects invalid pair keys, avoids duplicate reloadWords per write, and sanitizes localStorage words mirror', () => {
    const mock = createMockEnv({
      ls: {
        [LS_STORAGE_KEYS.WORDS]: JSON.stringify({
          '../../evil': [{ w: 'pwn', tr: 'bad' }],
          'en-ru': [{ w: 'hello', tr: 'привет', read: '', ctx: '', url: 'https://evil.example/phish', d: '2026-12-21' }],
        }),
        [LS_STORAGE_KEYS.WORDS_TS]: JSON.stringify(1_700_000_000_000),
      },
    });
    const store = new AppStore(new UserscriptStorageAdapter(mock.env), { browserLang: 'en-US' });
    assert.equal(Object.hasOwn(store.getWordsMap(), '../../evil'), false);
    assert.equal(store.getWords('en-ru').length, 1);
    assert.equal(store.getWords('en-ru')[0].url, '');

    // Reject invalid pair keys cleanly
    assert.equal(store.toggleWord('test', 'тест', '', '', '', '__proto__'), false);
    assert.equal(store.toggleWord('test', 'тест', '', '', '', '../../evil'), false);
    assert.deepEqual(store.deleteWord('test', '../bad'), []);

    // Single reloadWords() per toggleWord (2 GM reads for WORDS + WORDS_TS, plus 1 in writeWords = 3 total, not 5)
    mock.resetGmReadCount();
    assert.equal(store.toggleWord('world', 'мир', '', '', '', 'en-ru'), true);
    assert.equal(mock.getGmReadCount(), 3);
    store.destroy();
  });

  it('prevents WORDS/WORDS_TS torn-read clobber, enforces 5m clock skew, sanitizes legacy v5 words, and emits write errors', () => {
    // 1) Torn-read check: writing WORDS_TS before WORDS ensures remote listener never overwrites new words with stale LS
    const gm = {
      [STORAGE_KEYS.WORDS]: JSON.stringify({ 'en-ru': [{ w: 'old', tr: 'старое', read: '', ctx: '', url: '', d: '2026-12-21' }] }),
      [STORAGE_KEYS.WORDS_TS]: JSON.stringify(1000),
    };
    const ls = {
      [LS_STORAGE_KEYS.WORDS]: JSON.stringify({ 'en-ru': [{ w: 'old', tr: 'старое', read: '', ctx: '', url: '', d: '2026-12-21' }] }),
      [LS_STORAGE_KEYS.WORDS_TS]: JSON.stringify(1500),
    };
    const gmListeners = [];
    const makeEnv = () => ({
      gmGet: (k, d) => (Object.hasOwn(gm, k) ? gm[k] : d),
      gmSet: (k, v) => {
        gm[k] = v;
        for (const l of gmListeners) if (l.k === k) l.cb(k, null, v, true);
      },
      gmAddListener: (k, cb) => { gmListeners.push({ k, cb }); return gmListeners.length; },
      gmRemoveListener: () => {},
      localStorage: { getItem: k => (Object.hasOwn(ls, k) ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); } },
      windowObj: null,
      now: () => 2000,
    });
    const tabA = new UserscriptStorageAdapter(makeEnv());
    const tabB = new UserscriptStorageAdapter(makeEnv());
    const unsub = tabB.subscribe({ onExternalWords: () => tabB.readWords('en-ru') });
    tabA.writeWords({
      'en-ru': [
        { w: 'old', tr: 'старое', read: '', ctx: '', url: '', d: '2026-12-21' },
        { w: 'brand-new', tr: 'новое', read: '', ctx: '', url: '', d: '2026-12-21' },
      ],
    });
    assert.deepEqual(JSON.parse(gm[STORAGE_KEYS.WORDS])['en-ru'].map(x => x.w), ['old', 'brand-new']);
    unsub();

    // 2) Rejects +1h future localStorage timestamp (beyond 5-minute skew allowance)
    const now = 1_700_000_000_000;
    const skewMock = createMockEnv({
      gm: { [STORAGE_KEYS.CONFIG]: JSON.stringify({ ...DEFAULT_CONFIG, studyLang: 'ja', nativeLang: 'ru', _updatedAt: now - 1000 }) },
      ls: { [LS_STORAGE_KEYS.CONFIG]: JSON.stringify({ ...DEFAULT_CONFIG, studyLang: 'tr', nativeLang: 'en', _updatedAt: now + 3_600_000 }) },
      nowStart: now,
    });
    const skewStore = new AppStore(new UserscriptStorageAdapter(skewMock.env), { browserLang: 'ru-RU' });
    assert.equal(skewStore.getConfig().studyLang, 'ja');
    skewStore.destroy();

    // 3) Legacy v5 words migration strips unsafe URLs and normalizes entries
    const legMock = createMockEnv({
      gm: {
        [STORAGE_KEYS.LEGACY_WORDS]: JSON.stringify([
          { w: 'cafe\u0301', tr: 'coffee', read: '', ctx: '', url: 'javascript:alert(1)' },
        ]),
      },
    });
    const legStore = new AppStore(new UserscriptStorageAdapter(legMock.env), { browserLang: 'ru-RU' });
    const migrated = legStore.getWords('en-ru');
    assert.equal(migrated.length, 1);
    assert.equal(migrated[0].w, 'café');
    assert.equal(migrated[0].url, '');
    legStore.destroy();

    // 4) Emits write errors when both GM and localStorage writes throw
    let writeErrs = 0;
    const errStore = new AppStore(new UserscriptStorageAdapter({
      gmGet: (_k, d) => d,
      gmSet: () => { throw new Error('GM quota'); },
      gmAddListener: () => null,
      gmRemoveListener: () => {},
      localStorage: { getItem: () => null, setItem: () => { throw new Error('LS quota'); } },
      windowObj: null,
    }), { browserLang: 'en-US' });
    errStore.subscribeWriteError(() => { writeErrs++; });
    errStore.saveConfig({ ...errStore.getConfig(), theme: 'light' });
    errStore.toggleWord('test', 'тест', '', '', '', 'es-en');
    assert.equal(writeErrs, 2);
    errStore.destroy();
  });
});
