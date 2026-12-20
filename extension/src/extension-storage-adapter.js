import { STORAGE_KEYS } from '../../src/config/constants.js';
import { isPlainObject, readTimestamp } from '../../src/domain/schema.js';
import { getExtensionApi, storageGet, storageSet } from './browser-api.js';

function cloneJson(val) {
  if (val === null || val === undefined) return null;
  try {
    return JSON.parse(JSON.stringify(val));
  } catch {
    return null;
  }
}

function parseMaybeJson(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string') {
    try { return JSON.parse(raw); } catch { return null; }
  }
  return raw;
}

/**
 * WebExtension StorageAdapter backed strictly by `browser.storage.local`.
 * Hydrates an in-memory cache via `await init()` so AppStore keeps synchronous
 * hot reads, serializes async writes, and never exposes data to host localStorage.
 */
export class ExtensionStorageAdapter {
  constructor(env = {}) {
    this._api = env.api !== undefined ? env.api : getExtensionApi();
    this._now = env.now || (() => Date.now());
    this._cache = {
      config: null,
      words: null,
      wordsTs: 0,
    };
    this._lastWrittenConfigTs = 0;
    this._lastWrittenWordsTs = 0;
    this._writeQueue = Promise.resolve();
  }

  async init() {
    if (!this._api?.storage?.local) return;
    try {
      const data = await storageGet(this._api, [
        STORAGE_KEYS.CONFIG,
        STORAGE_KEYS.WORDS,
        STORAGE_KEYS.WORDS_TS,
      ]);
      const cfg = parseMaybeJson(data?.[STORAGE_KEYS.CONFIG]);
      const words = parseMaybeJson(data?.[STORAGE_KEYS.WORDS]);
      const wordsTs = readTimestamp(parseMaybeJson(data?.[STORAGE_KEYS.WORDS_TS]));
      this._cache.config = isPlainObject(cfg) ? cloneJson(cfg) : null;
      this._cache.words = isPlainObject(words) ? cloneJson(words) : null;
      this._cache.wordsTs = wordsTs;
    } catch {}
  }

  _enqueueWrite(items) {
    if (!this._api?.storage?.local) return;
    const payload = cloneJson(items);
    if (!payload) return;
    this._writeQueue = this._writeQueue
      .catch(() => {})
      .then(() => storageSet(this._api, payload))
      .catch(() => {});
  }

  flush() {
    return this._writeQueue;
  }

  readConfigRecord() {
    return {
      stored: isPlainObject(this._cache.config) ? cloneJson(this._cache.config) : null,
      needsGmReset: false,
      recoveredFromLs: false,
      needsLsSeed: false,
    };
  }

  readLegacyConfig() {
    return null;
  }

  writeConfig(cleanCfg, { bumpTimestamp = true } = {}) {
    const out = cloneJson(cleanCfg) || { ...cleanCfg };
    if (bumpTimestamp) {
      const prevTs = Math.max(
        readTimestamp(out._updatedAt),
        readTimestamp(this._cache.config?._updatedAt)
      );
      out._updatedAt = Math.max(this._now(), prevTs + 1);
    }
    this._cache.config = cloneJson(out);
    this._lastWrittenConfigTs = readTimestamp(out._updatedAt);
    this._enqueueWrite({ [STORAGE_KEYS.CONFIG]: out });
    return out;
  }

  writeGmConfigOnly(cleanCfg) {
    this.writeConfig(cleanCfg, { bumpTimestamp: false });
  }

  seedPublicConfigMirror() {
    // Intentional no-op: extension storage is already isolated from the host page.
  }

  readWordsRecord() {
    return {
      map: isPlainObject(this._cache.words) ? cloneJson(this._cache.words) : {},
      corruptKey: null,
      needsLegacyMigration: false,
    };
  }

  readLegacyWords() {
    return null;
  }

  writeWordsMap(map) {
    const cleanMap = isPlainObject(map) ? cloneJson(map) : {};
    const ts = Math.max(this._now(), this._cache.wordsTs + 1);
    this._cache.words = cleanMap;
    this._cache.wordsTs = ts;
    this._lastWrittenWordsTs = ts;
    this._enqueueWrite({
      [STORAGE_KEYS.WORDS]: cleanMap,
      [STORAGE_KEYS.WORDS_TS]: ts,
    });
  }

  subscribe({ onExternalConfig, onExternalWords }) {
    const onChanged = this._api?.storage?.onChanged;
    if (!onChanged || typeof onChanged.addListener !== 'function') {
      return () => {};
    }

    const handler = (changes, areaName) => {
      if (areaName && areaName !== 'local') return;
      if (!changes || typeof changes !== 'object') return;

      if (onExternalConfig && Object.hasOwn(changes, STORAGE_KEYS.CONFIG)) {
        const nextRaw = parseMaybeJson(changes[STORAGE_KEYS.CONFIG].newValue);
        const nextCfg = isPlainObject(nextRaw) ? cloneJson(nextRaw) : null;
        const nextTs = readTimestamp(nextCfg?._updatedAt);
        if (!nextTs || nextTs !== this._lastWrittenConfigTs) {
          this._cache.config = nextCfg;
          try { onExternalConfig(); } catch {}
        }
      }

      const wordsChanged = Object.hasOwn(changes, STORAGE_KEYS.WORDS);
      const wordsTsChanged = Object.hasOwn(changes, STORAGE_KEYS.WORDS_TS);
      if (onExternalWords && (wordsChanged || wordsTsChanged)) {
        const nextTs = wordsTsChanged
          ? readTimestamp(parseMaybeJson(changes[STORAGE_KEYS.WORDS_TS].newValue))
          : 0;
        if (nextTs && nextTs === this._lastWrittenWordsTs) {
          return;
        }
        if (wordsChanged) {
          const nextRaw = parseMaybeJson(changes[STORAGE_KEYS.WORDS].newValue);
          this._cache.words = isPlainObject(nextRaw) ? cloneJson(nextRaw) : {};
        }
        if (wordsTsChanged) {
          this._cache.wordsTs = nextTs;
        }
        try { onExternalWords(); } catch {}
      }
    };

    onChanged.addListener(handler);
    return () => {
      try { onChanged.removeListener(handler); } catch {}
    };
  }
}
