import { STORAGE_KEYS } from '../config/constants.js';
import {
  applyLegacyConfigFields,
  convertLegacyV5Config,
  isPlainObject,
  isValidWord,
  readTimestamp,
  sanitizeWordsMap,
  stripConfigSecrets,
} from '../domain/schema.js';
import { DOM } from '../utils/dom.js';

export const LS_STORAGE_KEYS = {
  CONFIG: 'ywc_config_ls_v1',
  WORDS: 'ywc_words_ls_v1',
  WORDS_TS: 'ywc_words_ts_ls_v1',
};

export const MAX_LS_VALUE_LENGTH = 2_000_000;
const MAX_LS_CLOCK_SKEW_MS = 5 * 60 * 1000;

function hasWordEntries(map) {
  if (!isPlainObject(map)) return false;
  return Object.keys(map).some(k => Array.isArray(map[k]) && map[k].length > 0);
}

/**
 * Persistence adapter combining Tampermonkey/Violentmonkey GM_* storage with
 * a youtube.com localStorage resilience mirror (strictly excluding deeplKey).
 * Encapsulates all userscript-specific legacy v5/v6 migrations and mirror sync.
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
    this._onWriteError = null;
    this._lastSyncWordsSig = null;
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
    try {
      this._gmSet(key, JSON.stringify(val));
      return { ok: true, error: null };
    } catch (err) {
      return { ok: false, error: err };
    }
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
      if (!this._ls) return { ok: false, error: null };
      this._ls.setItem(key, JSON.stringify(val));
      return { ok: true, error: null };
    } catch (err) {
      return { ok: false, error: err };
    }
  }

  _readTrustedLsTs(raw) {
    const ts = readTimestamp(raw);
    if (!ts) return 0;
    // Reject tampered future timestamps (> 5m ahead of local clock) from host localStorage.
    return ts <= this._now() + MAX_LS_CLOCK_SKEW_MS ? ts : 0;
  }

  readConfig() {
    const { value: gmRaw, corrupted } = this._gmGetWithMeta(STORAGE_KEYS.CONFIG, null, { backupCorrupt: false });
    const gmStored = isPlainObject(gmRaw) ? gmRaw : null;
    const needsGmReset = corrupted || (gmRaw !== null && !gmStored);

    const lsRaw = this._lsGet(LS_STORAGE_KEYS.CONFIG);
    const lsStored = isPlainObject(lsRaw) ? lsRaw : null;

    let rawStored = null;
    let recoveredFromLs = false;

    if (gmStored && lsStored) {
      if (this._readTrustedLsTs(lsStored._updatedAt) > readTimestamp(gmStored._updatedAt)) {
        // localStorage has a newer write (e.g., GM_setValue failed to persist in Safari).
        // Keep deeplKey exclusively from GM storage.
        rawStored = { ...lsStored, deeplKey: gmStored.deeplKey || '' };
        recoveredFromLs = true;
      } else {
        rawStored = gmStored;
      }
    } else if (gmStored) {
      rawStored = gmStored;
    } else if (lsStored) {
      rawStored = { ...lsStored, deeplKey: '' };
      recoveredFromLs = true;
    }

    let stored = rawStored ? applyLegacyConfigFields(rawStored) : null;
    if (!stored) {
      const rawLegacy = this._gmGetParsed(STORAGE_KEYS.LEGACY_CONFIG, null);
      const legacy = convertLegacyV5Config(isPlainObject(rawLegacy) ? rawLegacy : null);
      if (legacy) stored = legacy;
    }

    return {
      stored,
      needsPrimarySync: needsGmReset || recoveredFromLs,
      needsMirrorSeed: Boolean(gmStored && !lsStored),
    };
  }

  syncConfig(cleanCfg, { primary = false, mirror = false } = {}) {
    if (primary) this._gmSetJson(STORAGE_KEYS.CONFIG, cleanCfg);
    if (mirror) this._lsSet(LS_STORAGE_KEYS.CONFIG, stripConfigSecrets(cleanCfg));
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
    const gmRes = this._gmSetJson(STORAGE_KEYS.CONFIG, out);
    // Never write deeplKey to localStorage because host page scripts can read it.
    const lsRes = this._lsSet(LS_STORAGE_KEYS.CONFIG, stripConfigSecrets(out));
    if (!gmRes.ok && !lsRes.ok && (gmRes.error || lsRes.error)) {
      try { this._onWriteError?.(gmRes.error || lsRes.error); } catch {}
    }
    return out;
  }

  readWords(defaultPair) {
    const { value: gmRaw, corruptKey } = this._gmGetWithMeta(STORAGE_KEYS.WORDS, null, { backupCorrupt: true });
    const gmMap = isPlainObject(gmRaw) ? gmRaw : null;
    const gmTs = readTimestamp(this._gmGetParsed(STORAGE_KEYS.WORDS_TS, 0));

    const lsRaw = this._lsGet(LS_STORAGE_KEYS.WORDS);
    const lsMap = isPlainObject(lsRaw)
      ? sanitizeWordsMap(lsRaw, { parseSafeUrl: u => DOM.parseSafeVideoUrl(u), defaultDate: DOM.today() })
      : null;
    const lsTs = this._readTrustedLsTs(this._lsGet(LS_STORAGE_KEYS.WORDS_TS));

    if (gmMap === null) {
      if (lsMap) {
        if (lsTs) this._gmSetJson(STORAGE_KEYS.WORDS_TS, lsTs);
        this._gmSetJson(STORAGE_KEYS.WORDS, lsMap);
        return { map: lsMap, corruptKey };
      }
      let migrated = {};
      const legacy = this._gmGetParsed(STORAGE_KEYS.LEGACY_WORDS, null);
      if (Array.isArray(legacy) && legacy.length && defaultPair) {
        migrated = sanitizeWordsMap(
          { [defaultPair]: legacy.filter(x => isValidWord(x)) },
          { parseSafeUrl: u => DOM.parseSafeVideoUrl(u), defaultDate: DOM.today() }
        );
      }
      this.writeWords(migrated, { notifyError: false });
      return { map: migrated, corruptKey };
    }

    if (lsMap && (lsTs > gmTs || (gmTs === 0 && !hasWordEntries(gmMap) && hasWordEntries(lsMap)))) {
      if (lsTs) this._gmSetJson(STORAGE_KEYS.WORDS_TS, lsTs);
      this._gmSetJson(STORAGE_KEYS.WORDS, lsMap);
      return { map: lsMap, corruptKey };
    }

    if (!lsMap && hasWordEntries(gmMap)) {
      if (gmTs) this._lsSet(LS_STORAGE_KEYS.WORDS_TS, gmTs);
      this._lsSet(LS_STORAGE_KEYS.WORDS, gmMap);
    }

    return { map: gmMap, corruptKey };
  }

  writeWords(map, { notifyError = true } = {}) {
    const prevGmTs = readTimestamp(this._gmGetParsed(STORAGE_KEYS.WORDS_TS, 0));
    const prevLsTs = this._readTrustedLsTs(this._lsGet(LS_STORAGE_KEYS.WORDS_TS));
    const ts = Math.max(this._now(), Math.max(prevGmTs, prevLsTs) + 1);

    // Write timestamp BEFORE words payload so listeners woken by WORDS / LS_WORDS
    // never observe a stale timestamp (torn read) and roll back GM storage.
    this._gmSetJson(STORAGE_KEYS.WORDS_TS, ts);
    const gmRes = this._gmSetJson(STORAGE_KEYS.WORDS, map);
    if (!gmRes.ok) {
      this._gmSetJson(STORAGE_KEYS.WORDS_TS, prevGmTs);
    }

    this._lsSet(LS_STORAGE_KEYS.WORDS_TS, ts);
    const lsRes = this._lsSet(LS_STORAGE_KEYS.WORDS, map);
    if (!lsRes.ok && this._ls) {
      this._lsSet(LS_STORAGE_KEYS.WORDS_TS, prevLsTs);
    }

    if (notifyError && !gmRes.ok && !lsRes.ok && (gmRes.error || lsRes.error)) {
      try { this._onWriteError?.(gmRes.error || lsRes.error); } catch {}
    }
  }

  subscribe({ onExternalConfig, onExternalWords, onWriteError }) {
    const cleanups = [];
    this._onWriteError = onWriteError || null;
    this._lastSyncWordsSig = null;

    const emitExternalWordsDedup = rawVal => {
      if (!onExternalWords) return;
      const sig = typeof rawVal === 'string' ? rawVal : null;
      if (sig !== null && sig === this._lastSyncWordsSig) return;
      this._lastSyncWordsSig = sig;
      try { onExternalWords(); } catch {}
    };

    if (onExternalConfig) {
      const cfgId = this._gmAddListener(STORAGE_KEYS.CONFIG, (_name, _oldVal, _newVal, remote) => {
        if (remote) { try { onExternalConfig(); } catch {} }
      });
      if (cfgId !== null && cfgId !== undefined) {
        cleanups.push(() => this._gmRemoveListener(cfgId));
      }
    }

    if (onExternalWords) {
      const wordsId = this._gmAddListener(STORAGE_KEYS.WORDS, (_name, _oldVal, newVal, remote) => {
        if (remote) emitExternalWordsDedup(newVal);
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
          emitExternalWordsDedup(e.newValue);
        }
      };
      this._win.addEventListener('storage', onStorage);
      cleanups.push(() => this._win.removeEventListener('storage', onStorage));
    }

    return () => {
      this._onWriteError = null;
      this._lastSyncWordsSig = null;
      cleanups.forEach(fn => { try { fn(); } catch {} });
    };
  }
}
