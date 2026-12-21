import { DEEPL_STORED_SENTINEL, STORAGE_KEYS } from '../../src/config/constants.js';
import { isPlainObject, isValidDeepLKey, readTimestamp } from '../../src/domain/schema.js';
import { getExtensionApi, storageGet, storageSet } from './browser-api.js';

function cloneJson(val) {
  if (val === null || val === undefined) return null;
  try {
    return JSON.parse(JSON.stringify(val));
  } catch {
    return null;
  }
}

export function parseStoredValue(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string') {
    try { return JSON.parse(raw); } catch { return null; }
  }
  return raw;
}

function maskConfigSecret(cfg, maskSecrets) {
  if (!isPlainObject(cfg)) return null;
  const out = cloneJson(cfg);
  if (maskSecrets && isValidDeepLKey(out.deeplKey)) {
    out.deeplKey = DEEPL_STORED_SENTINEL;
  }
  return out;
}

/**
 * WebExtension StorageAdapter backed strictly by `browser.storage.local`.
 * - Hydrates an in-memory cache via `await init()` for synchronous AppStore hot reads.
 * - Serializes async writes and tracks all pending timestamps in Sets so rapid
 *   consecutive writes never suffer out-of-order self-echo rollbacks.
 * - When `maskSecrets` is true (default for content scripts), raw `deeplKey` is
 *   never kept in content-script memory; background.js injects it from storage.local.
 */
export class ExtensionStorageAdapter {
  constructor(env = {}) {
    this._api = env.api !== undefined ? env.api : getExtensionApi();
    this._now = env.now || (() => Date.now());
    this._maskSecrets = env.maskSecrets !== false;
    this._cache = {
      config: null,
      words: {},
      wordsTs: 0,
    };
    this._pendingConfigTs = new Set();
    this._pendingWordsTs = new Set();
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
      const cfg = parseStoredValue(data?.[STORAGE_KEYS.CONFIG]);
      const words = parseStoredValue(data?.[STORAGE_KEYS.WORDS]);
      const wordsTs = readTimestamp(parseStoredValue(data?.[STORAGE_KEYS.WORDS_TS]));
      this._cache.config = isPlainObject(cfg) ? maskConfigSecret(cfg, this._maskSecrets) : null;
      this._cache.words = isPlainObject(words) ? cloneJson(words) : {};
      this._cache.wordsTs = wordsTs;
    } catch {}
  }

  _enqueueTask(task) {
    if (!this._api?.storage?.local) return;
    this._writeQueue = this._writeQueue
      .catch(() => {})
      .then(task)
      .catch(() => {});
  }

  flush() {
    return this._writeQueue;
  }

  readConfig() {
    return {
      stored: isPlainObject(this._cache.config) ? cloneJson(this._cache.config) : null,
      needsPrimarySync: false,
      needsMirrorSeed: false,
    };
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

    const ts = readTimestamp(out._updatedAt);
    const keepExistingSecret = out.deeplKey === DEEPL_STORED_SENTINEL;
    const maskedOut = maskConfigSecret(out, this._maskSecrets);

    this._cache.config = cloneJson(maskedOut);
    if (ts) this._pendingConfigTs.add(ts);

    const persistObj = cloneJson(out);
    this._enqueueTask(async () => {
      if (keepExistingSecret) {
        const existingData = await storageGet(this._api, [STORAGE_KEYS.CONFIG]).catch(() => ({}));
        const existingCfg = parseStoredValue(existingData?.[STORAGE_KEYS.CONFIG]);
        persistObj.deeplKey = isValidDeepLKey(existingCfg?.deeplKey) ? existingCfg.deeplKey : '';
      }
      await storageSet(this._api, { [STORAGE_KEYS.CONFIG]: persistObj });
    });

    return maskedOut;
  }

  readWords() {
    return {
      map: isPlainObject(this._cache.words) ? cloneJson(this._cache.words) : {},
      corruptKey: null,
    };
  }

  writeWords(map) {
    const cleanMap = isPlainObject(map) ? cloneJson(map) : {};
    const ts = Math.max(this._now(), this._cache.wordsTs + 1);
    this._cache.words = cleanMap;
    this._cache.wordsTs = ts;
    this._pendingWordsTs.add(ts);

    const payload = {
      [STORAGE_KEYS.WORDS]: cloneJson(cleanMap),
      [STORAGE_KEYS.WORDS_TS]: ts,
    };
    this._enqueueTask(() => storageSet(this._api, payload));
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
        const nextRaw = parseStoredValue(changes[STORAGE_KEYS.CONFIG].newValue);
        const nextCfg = isPlainObject(nextRaw) ? maskConfigSecret(nextRaw, this._maskSecrets) : null;
        const nextTs = readTimestamp(nextCfg?._updatedAt);
        const curTs = readTimestamp(this._cache.config?._updatedAt);

        if (nextTs && this._pendingConfigTs.delete(nextTs)) {
          // Self-echo from one of our own writes — ignore.
        } else if (nextTs && curTs && nextTs < curTs) {
          // Stale out-of-order write — ignore so cache never rolls back.
        } else {
          this._cache.config = nextCfg;
          try { onExternalConfig(); } catch {}
        }
      }

      const wordsChanged = Object.hasOwn(changes, STORAGE_KEYS.WORDS);
      const wordsTsChanged = Object.hasOwn(changes, STORAGE_KEYS.WORDS_TS);
      if (onExternalWords && (wordsChanged || wordsTsChanged)) {
        const nextTs = wordsTsChanged
          ? readTimestamp(parseStoredValue(changes[STORAGE_KEYS.WORDS_TS].newValue))
          : 0;

        if (nextTs && this._pendingWordsTs.delete(nextTs)) {
          return;
        }
        if (nextTs && this._cache.wordsTs && nextTs < this._cache.wordsTs) {
          return;
        }
        if (wordsChanged) {
          const nextRaw = parseStoredValue(changes[STORAGE_KEYS.WORDS].newValue);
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
