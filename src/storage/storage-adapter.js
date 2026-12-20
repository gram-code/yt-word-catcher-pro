import {
  isPlainObject,
  readTimestamp,
  stripConfigSecrets,
} from '../domain/schema.js';

export const STORAGE_KEYS = {
  WORDS: 'ywc_words_v7',
  WORDS_TS: 'ywc_words_ts_v1',
  CONFIG: 'ywc_config_v7',
  CORRUPT_LAST_KEY: 'ywc_words_v7_corrupt_last_key',
  LEGACY_WORDS: 'ywc_words_v5',
  LEGACY_CONFIG: 'ywc_config_v5',
  CORRUPT_PREFIX: 'ywc_words_v7_corrupt_',
};

export const LS_STORAGE_KEYS = {
  CONFIG: 'ywc_config_ls_v1',
  WORDS: 'ywc_words_ls_v1',
  WORDS_TS: 'ywc_words_ts_ls_v1',
};

export const MAX_LS_VALUE_LENGTH = 2_000_000;

function hasWordEntries(map) {
  if (!isPlainObject(map)) return false;
  return Object.keys(map).some(k => Array.isArray(map[k]) && map[k].length > 0);
}

/**
 * Persistence adapter combining Tampermonkey/Violentmonkey GM_* storage with
 * a youtube.com localStorage resilience mirror (strictly excluding deeplKey).
 */
export class UserscriptStorageAdapter {
  constructor(env = {}) {
    this._gmGet = env.gmGet || ((k, d) => (typeof GM_getValue === 'function' ? GM_getValue(k, d) : d));
    this._gmSet = env.gmSet || ((k, v) => { if (typeof GM_setValue === 'function') GM_setValue(k, v); });
    this._gmAddListener = env.gmAddListener || ((k, cb) => (
      typeof GM_addValueChangeListener === 'function' ? GM_addValueChangeListener(k, cb) : null
    ));
    this._gmRemoveListener = env.gmRemoveListener || (id => {
      if (id !== null && id !== undefined && typeof GM_removeValueChangeListener === 'function') {
        GM_removeValueChangeListener(id);
      }
    });
    this._ls = env.localStorage !== undefined
      ? env.localStorage
      : (typeof window !== 'undefined' ? window.localStorage : null);
    this._win = env.windowObj !== undefined
      ? env.windowObj
      : (typeof window !== 'undefined' ? window : null);
    this._now = env.now || (() => Date.now());
  }

  _gmGetWithMeta(key, fallback, { backupCorrupt = false } = {}) {
    const fb = typeof fallback === 'object' && fallback !== null
      ? JSON.parse(JSON.stringify(fallback)) : fallback;
    let raw = null;
    try {
      raw = this._gmGet(key, null);
      if (raw === null || raw === undefined) {
        return { value: fb, corruptKey: null, corrupted: false };
      }
      if (typeof raw !== 'string') {
        return { value: raw, corruptKey: null, corrupted: false };
      }
      return { value: JSON.parse(raw), corruptKey: null, corrupted: false };
    } catch {
      let corruptKey = null;
      if (backupCorrupt && key === STORAGE_KEYS.WORDS && raw !== null) {
        try {
          const lastKey = this._gmGet(STORAGE_KEYS.CORRUPT_LAST_KEY, null);
          const lastRaw = lastKey ? this._gmGet(lastKey, null) : null;
          if (lastKey && lastRaw === raw) {
            corruptKey = lastKey;
          } else {
            corruptKey = STORAGE_KEYS.CORRUPT_PREFIX + this._now();
            this._gmSet(corruptKey, raw);
            this._gmSet(STORAGE_KEYS.CORRUPT_LAST_KEY, corruptKey);
          }
        } catch {}
      }
      return { value: fb, corruptKey, corrupted: true };
    }
  }

  _gmGetParsed(key, fallback) {
    return this._gmGetWithMeta(key, fallback, { backupCorrupt: false }).value;
  }

  _gmSetJson(key, val) {
    try { this._gmSet(key, JSON.stringify(val)); } catch {}
  }

  _lsGet(key) {
    try {
      if (!this._ls) return null;
      const raw = this._ls.getItem(key);
      if (typeof raw !== 'string' || raw.length > MAX_LS_VALUE_LENGTH) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  _lsSet(key, val) {
    try {
      if (!this._ls) return;
      this._ls.setItem(key, JSON.stringify(val));
    } catch {}
  }

  _readTrustedLsTs(raw) {
    const ts = readTimestamp(raw);
    if (!ts) return 0;
    // Reject tampered future timestamps (> 24h ahead of local clock) from host localStorage.
    return ts <= this._now() + 86_400_000 ? ts : 0;
  }

  readConfigRecord() {
    const { value: gmRaw, corrupted } = this._gmGetWithMeta(STORAGE_KEYS.CONFIG, null, { backupCorrupt: false });
    const gmStored = isPlainObject(gmRaw) ? gmRaw : null;
    const needsGmReset = corrupted || (gmRaw !== null && !gmStored);

    const lsRaw = this._lsGet(LS_STORAGE_KEYS.CONFIG);
    const lsStored = isPlainObject(lsRaw) ? lsRaw : null;

    let stored = null;
    let recoveredFromLs = false;

    if (gmStored && lsStored) {
      if (this._readTrustedLsTs(lsStored._updatedAt) > readTimestamp(gmStored._updatedAt)) {
        // localStorage has a newer write (e.g., GM_setValue failed to persist in Safari).
        // Keep deeplKey exclusively from GM storage.
        stored = { ...lsStored, deeplKey: gmStored.deeplKey || '' };
        recoveredFromLs = true;
      } else {
        stored = gmStored;
      }
    } else if (gmStored) {
      stored = gmStored;
    } else if (lsStored) {
      stored = { ...lsStored, deeplKey: '' };
      recoveredFromLs = true;
    }

    return {
      stored,
      needsGmReset,
      recoveredFromLs,
      needsLsSeed: Boolean(gmStored && !lsStored),
    };
  }

  readLegacyConfig() {
    const raw = this._gmGetParsed(STORAGE_KEYS.LEGACY_CONFIG, null);
    return isPlainObject(raw) ? raw : null;
  }

  writeConfig(cleanCfg, { bumpTimestamp = true } = {}) {
    const out = { ...cleanCfg };
    if (bumpTimestamp) {
      const prevTs = Math.max(
        readTimestamp(out._updatedAt),
        this._readTrustedLsTs(this._lsGet(LS_STORAGE_KEYS.CONFIG)?._updatedAt)
      );
      out._updatedAt = Math.max(this._now(), prevTs + 1);
    }
    this._gmSetJson(STORAGE_KEYS.CONFIG, out);
    // Never write deeplKey to localStorage because host page scripts can read it.
    this._lsSet(LS_STORAGE_KEYS.CONFIG, stripConfigSecrets(out));
    return out;
  }

  writeGmConfigOnly(cleanCfg) {
    this._gmSetJson(STORAGE_KEYS.CONFIG, cleanCfg);
  }

  seedPublicConfigMirror(cleanCfg) {
    this._lsSet(LS_STORAGE_KEYS.CONFIG, stripConfigSecrets(cleanCfg));
  }

  readWordsRecord() {
    const { value: gmRaw, corruptKey } = this._gmGetWithMeta(STORAGE_KEYS.WORDS, null, { backupCorrupt: true });
    const gmMap = isPlainObject(gmRaw) ? gmRaw : null;
    const gmTs = readTimestamp(this._gmGetParsed(STORAGE_KEYS.WORDS_TS, 0));

    const lsRaw = this._lsGet(LS_STORAGE_KEYS.WORDS);
    const lsMap = isPlainObject(lsRaw) ? lsRaw : null;
    const lsTs = this._readTrustedLsTs(this._lsGet(LS_STORAGE_KEYS.WORDS_TS));

    if (gmMap === null) {
      if (lsMap) {
        this._gmSetJson(STORAGE_KEYS.WORDS, lsMap);
        if (lsTs) this._gmSetJson(STORAGE_KEYS.WORDS_TS, lsTs);
        return { map: lsMap, corruptKey, needsLegacyMigration: false };
      }
      return { map: null, corruptKey, needsLegacyMigration: true };
    }

    if (lsMap && (lsTs > gmTs || (gmTs === 0 && !hasWordEntries(gmMap) && hasWordEntries(lsMap)))) {
      this._gmSetJson(STORAGE_KEYS.WORDS, lsMap);
      if (lsTs) this._gmSetJson(STORAGE_KEYS.WORDS_TS, lsTs);
      return { map: lsMap, corruptKey, needsLegacyMigration: false };
    }

    if (!lsMap && hasWordEntries(gmMap)) {
      this._lsSet(LS_STORAGE_KEYS.WORDS, gmMap);
      if (gmTs) this._lsSet(LS_STORAGE_KEYS.WORDS_TS, gmTs);
    }

    return { map: gmMap, corruptKey, needsLegacyMigration: false };
  }

  readLegacyWords() {
    const legacy = this._gmGetParsed(STORAGE_KEYS.LEGACY_WORDS, null);
    return Array.isArray(legacy) ? legacy : null;
  }

  writeWordsMap(map) {
    const prevTs = Math.max(
      readTimestamp(this._gmGetParsed(STORAGE_KEYS.WORDS_TS, 0)),
      this._readTrustedLsTs(this._lsGet(LS_STORAGE_KEYS.WORDS_TS))
    );
    const ts = Math.max(this._now(), prevTs + 1);
    this._gmSetJson(STORAGE_KEYS.WORDS, map);
    this._gmSetJson(STORAGE_KEYS.WORDS_TS, ts);
    this._lsSet(LS_STORAGE_KEYS.WORDS, map);
    this._lsSet(LS_STORAGE_KEYS.WORDS_TS, ts);
  }

  subscribe({ onExternalConfig, onExternalWords }) {
    const cleanups = [];

    if (onExternalConfig) {
      const cfgId = this._gmAddListener(STORAGE_KEYS.CONFIG, (_name, _oldVal, _newVal, remote) => {
        if (remote) { try { onExternalConfig(); } catch {} }
      });
      if (cfgId !== null && cfgId !== undefined) {
        cleanups.push(() => this._gmRemoveListener(cfgId));
      }
    }

    if (onExternalWords) {
      const wordsId = this._gmAddListener(STORAGE_KEYS.WORDS, (_name, _oldVal, _newVal, remote) => {
        if (remote) { try { onExternalWords(); } catch {} }
      });
      if (wordsId !== null && wordsId !== undefined) {
        cleanups.push(() => this._gmRemoveListener(wordsId));
      }
    }

    if (this._win && typeof this._win.addEventListener === 'function') {
      const onStorage = e => {
        if (onExternalConfig && e.key === LS_STORAGE_KEYS.CONFIG) {
          try { onExternalConfig(); } catch {}
        } else if (onExternalWords && e.key === LS_STORAGE_KEYS.WORDS) {
          try { onExternalWords(); } catch {}
        }
      };
      this._win.addEventListener('storage', onStorage);
      cleanups.push(() => this._win.removeEventListener('storage', onStorage));
    }

    return () => cleanups.forEach(fn => { try { fn(); } catch {} });
  }
}
