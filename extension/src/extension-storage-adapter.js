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

function stableJson(val) {
  try {
    return JSON.stringify(val);
  } catch {
    return '';
  }
}

/**
 * WebExtension StorageAdapter backed strictly by `browser.storage.local`.
 * - Stores the optional DeepL API key in its own dedicated storage key
 *   (`STORAGE_KEYS.DEEPL_KEY`) separate from general settings (`STORAGE_KEYS.CONFIG`),
 *   so saving unrelated preferences never reads or risks wiping the API key.
 * - Hydrates an in-memory cache via `await init()` for synchronous AppStore hot reads.
 * - Serializes async writes and tracks expected write payloads per timestamp so rapid
 *   consecutive writes and same-millisecond cross-tab writes never cause rollbacks or
 *   dropped external updates, and failed writes clean up pending state safely.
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
    this._pendingConfig = new Map();
    this._pendingWords = new Map();
    this._needsLegacyKeyMigration = false;
    this._lastWriteFailed = false;
    this._writeQueue = Promise.resolve();
    this._callbacks = { onExternalConfig: null, onExternalWords: null, onWriteError: null };
  }

  async _rehydrateFromStorage({ config = true, words = true } = {}) {
    if (!this._api?.storage?.local) return false;
    const keys = [];
    if (config) keys.push(STORAGE_KEYS.CONFIG);
    if (words) keys.push(STORAGE_KEYS.WORDS, STORAGE_KEYS.WORDS_TS);
    if (!keys.length) return false;
    try {
      const data = await storageGet(this._api, keys);
      if (config) {
        const cfg = parseStoredValue(data?.[STORAGE_KEYS.CONFIG]);
        this._needsLegacyKeyMigration = Boolean(isPlainObject(cfg) && isValidDeepLKey(cfg.deeplKey));
        this._cache.config = isPlainObject(cfg) ? maskConfigSecret(cfg, this._maskSecrets) : null;
      }
      if (words) {
        const nextWords = parseStoredValue(data?.[STORAGE_KEYS.WORDS]);
        const wordsTs = readTimestamp(parseStoredValue(data?.[STORAGE_KEYS.WORDS_TS]));
        this._cache.words = isPlainObject(nextWords) ? cloneJson(nextWords) : {};
        this._cache.wordsTs = wordsTs;
      }
      return true;
    } catch {
      return false;
    }
  }

  async init() {
    if (!this._api?.storage?.local) return;
    await this._writeQueue.catch(() => {});
    await this._rehydrateFromStorage();
  }

  _enqueueTask(task, onError = null) {
    if (!this._api?.storage?.local) return;
    this._writeQueue = this._writeQueue
      .catch(() => {})
      .then(async () => {
        await task();
        this._lastWriteFailed = false;
      })
      .catch(async err => {
        this._lastWriteFailed = true;
        if (typeof onError === 'function') {
          try { await onError(err); } catch {}
        }
      });
  }

  async flush() {
    await this._writeQueue;
    return !this._lastWriteFailed;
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
    const rawNewKey = (!keepExistingSecret && isValidDeepLKey(out.deeplKey)) ? out.deeplKey.trim() : '';

    // Never persist raw deeplKey inside STORAGE_KEYS.CONFIG; store only sentinel or ''.
    const persistCfg = cloneJson(out);
    persistCfg.deeplKey = (keepExistingSecret || rawNewKey) ? DEEPL_STORED_SENTINEL : '';
    const maskedOut = maskConfigSecret(persistCfg, this._maskSecrets);

    this._cache.config = cloneJson(maskedOut);
    if (ts) this._pendingConfig.set(ts, stableJson(this._cache.config));

    const payload = { [STORAGE_KEYS.CONFIG]: persistCfg };
    if (!keepExistingSecret) {
      // Explicit key set or clear: atomically update the isolated key entry.
      payload[STORAGE_KEYS.DEEPL_KEY] = rawNewKey;
    }

    this._enqueueTask(
      async () => {
        if (keepExistingSecret && this._needsLegacyKeyMigration) {
          // Do NOT catch/swallow storageGet errors here: abort write instead of risking key loss.
          const existingData = await storageGet(this._api, [STORAGE_KEYS.DEEPL_KEY, STORAGE_KEYS.CONFIG]);
          const existingDedicated = typeof existingData?.[STORAGE_KEYS.DEEPL_KEY] === 'string'
            ? existingData[STORAGE_KEYS.DEEPL_KEY].trim()
            : '';
          if (!isValidDeepLKey(existingDedicated)) {
            const existingCfg = parseStoredValue(existingData?.[STORAGE_KEYS.CONFIG]);
            if (isValidDeepLKey(existingCfg?.deeplKey)) {
              payload[STORAGE_KEYS.DEEPL_KEY] = existingCfg.deeplKey.trim();
            }
          }
        }
        await storageSet(this._api, payload);
        // Only clear the legacy migration flag AFTER storageSet succeeds so a failed write
        // followed by another queued write can never wipe an unmigrated v11 DeepL key.
        this._needsLegacyKeyMigration = false;
      },
      async err => {
        if (ts) this._pendingConfig.delete(ts);
        if (this._pendingConfig.size === 0 && await this._rehydrateFromStorage({ config: true, words: false })) {
          try { this._callbacks.onExternalConfig?.(); } catch {}
        }
        try { this._callbacks.onWriteError?.(err); } catch {}
      }
    );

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
    this._pendingWords.set(ts, stableJson(cleanMap));

    const payload = {
      [STORAGE_KEYS.WORDS]: cloneJson(cleanMap),
      [STORAGE_KEYS.WORDS_TS]: ts,
    };
    this._enqueueTask(
      () => storageSet(this._api, payload),
      async err => {
        this._pendingWords.delete(ts);
        if (this._pendingWords.size === 0 && await this._rehydrateFromStorage({ config: false, words: true })) {
          try { this._callbacks.onExternalWords?.(); } catch {}
        }
        try { this._callbacks.onWriteError?.(err); } catch {}
      }
    );
  }

  subscribe({ onExternalConfig, onExternalWords, onWriteError }) {
    this._callbacks = {
      onExternalConfig: onExternalConfig || null,
      onExternalWords: onExternalWords || null,
      onWriteError: onWriteError || null,
    };
    const onChanged = this._api?.storage?.onChanged;
    if (!onChanged || typeof onChanged.addListener !== 'function') {
      return () => {
        this._callbacks = { onExternalConfig: null, onExternalWords: null, onWriteError: null };
      };
    }

    const handler = (changes, areaName) => {
      if (areaName && areaName !== 'local') return;
      if (!changes || typeof changes !== 'object') return;

      if (onExternalConfig && Object.hasOwn(changes, STORAGE_KEYS.CONFIG)) {
        const nextRaw = parseStoredValue(changes[STORAGE_KEYS.CONFIG].newValue);
        const nextCfg = isPlainObject(nextRaw) ? maskConfigSecret(nextRaw, this._maskSecrets) : null;
        const nextTs = readTimestamp(nextCfg?._updatedAt);
        const curTs = readTimestamp(this._cache.config?._updatedAt);
        const expected = nextTs ? this._pendingConfig.get(nextTs) : undefined;

        if (nextTs && expected !== undefined && expected === stableJson(nextCfg)) {
          // Exact self-echo from one of our own writes.
          this._pendingConfig.delete(nextTs);
          // If an external write intervened before our write flushed, reconcile cache to what actually landed last.
          if (this._pendingConfig.size === 0 && stableJson(this._cache.config) !== expected) {
            this._cache.config = nextCfg;
            try { onExternalConfig(); } catch {}
          }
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
        const nextRaw = wordsChanged ? parseStoredValue(changes[STORAGE_KEYS.WORDS].newValue) : null;
        const nextWords = wordsChanged ? (isPlainObject(nextRaw) ? cloneJson(nextRaw) : {}) : this._cache.words;
        const expected = nextTs ? this._pendingWords.get(nextTs) : undefined;

        if (nextTs && expected !== undefined && (!wordsChanged || expected === stableJson(nextWords))) {
          this._pendingWords.delete(nextTs);
          if (this._pendingWords.size === 0 && wordsChanged && stableJson(this._cache.words) !== expected) {
            this._cache.words = nextWords;
            if (wordsTsChanged) this._cache.wordsTs = nextTs;
            try { onExternalWords(); } catch {}
          }
          return;
        }
        if (nextTs && this._cache.wordsTs && nextTs < this._cache.wordsTs) {
          return;
        }
        if (wordsChanged) {
          this._cache.words = nextWords;
        }
        if (wordsTsChanged) {
          this._cache.wordsTs = nextTs;
        }
        try { onExternalWords(); } catch {}
      }
    };

    onChanged.addListener(handler);
    return () => {
      this._callbacks = { onExternalConfig: null, onExternalWords: null, onWriteError: null };
      try { onChanged.removeListener(handler); } catch {}
    };
  }
}
