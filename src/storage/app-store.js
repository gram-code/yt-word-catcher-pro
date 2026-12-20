import { DEFAULT_CONFIG } from '../config/constants.js';
import { DOM } from '../utils/dom.js';
import {
  applyLegacyConfigFields,
  convertLegacyV5Config,
  detectInitialLanguages,
  isValidWord,
  normalizeWordKey,
  normalizeWordText,
  pairKey,
  sanitizeConfig,
  studyLangFromPair,
} from '../domain/schema.js';
import { UserscriptStorageAdapter } from './storage-adapter.js';

/**
 * In-memory cached state store backed by a pluggable StorageAdapter.
 * Avoids repeated JSON.parse on hot read paths (hasWord, getWords) while
 * still refreshing from persistence before writes to prevent cross-tab races.
 */
export class AppStore {
  constructor(adapter = new UserscriptStorageAdapter(), { browserLang } = {}) {
    this.adapter = adapter;
    this._browserLang = browserLang ?? (typeof navigator !== 'undefined' ? navigator.language : 'en');
    this._configListeners = new Set();
    this._wordsListeners = new Set();
    this._corruptKey = null;

    this._config = this.reloadConfig();
    this._wordsMap = this.reloadWords();

    this._unsubscribeExternal = this.adapter.subscribe({
      onExternalConfig: () => {
        this._config = this.reloadConfig();
        this._emitConfig({ external: true });
      },
      onExternalWords: () => {
        this._wordsMap = this.reloadWords();
        this._emitWords({ external: true });
      },
    });
  }

  getCorruptKey() {
    return this._corruptKey;
  }

  getConfig() {
    return this._config;
  }

  getPairKey() {
    return pairKey(this._config);
  }

  getWordsMap() {
    return this._wordsMap;
  }

  getWords(pair) {
    const list = Object.hasOwn(this._wordsMap, pair) ? this._wordsMap[pair] : null;
    return Array.isArray(list) ? list.filter(x => isValidWord(x)) : [];
  }

  hasWord(text, pair) {
    const lang = studyLangFromPair(pair);
    const target = normalizeWordKey(text, lang);
    if (!target) return false;
    return this.getWords(pair).some(item => normalizeWordKey(item.w, lang) === target);
  }

  reloadConfig() {
    const { stored: rawStored, needsGmReset, recoveredFromLs, needsLsSeed } = this.adapter.readConfigRecord();
    let stored = rawStored ? applyLegacyConfigFields(rawStored) : null;

    if (!stored) {
      const legacy = convertLegacyV5Config(this.adapter.readLegacyConfig());
      if (legacy) stored = legacy;
    }

    const cfg = { ...DEFAULT_CONFIG, ...(stored || {}) };
    if (!stored) {
      Object.assign(cfg, detectInitialLanguages(this._browserLang));
    }

    const clean = sanitizeConfig(cfg);
    if (needsGmReset || recoveredFromLs) {
      this.adapter.writeGmConfigOnly(clean);
    }
    if (needsLsSeed) {
      this.adapter.seedPublicConfigMirror(clean);
    }
    this._config = clean;
    return clean;
  }

  saveConfig(nextCfg) {
    const clean = sanitizeConfig(nextCfg);
    const saved = this.adapter.writeConfig(clean, { bumpTimestamp: true });
    this._config = saved;
    this._emitConfig({ external: false });
    return saved;
  }

  setEnabled(enabled) {
    const fresh = this.reloadConfig();
    return this.saveConfig({ ...fresh, enabled: Boolean(enabled) });
  }

  reloadWords() {
    const { map, corruptKey, needsLegacyMigration } = this.adapter.readWordsRecord();
    if (corruptKey) this._corruptKey = corruptKey;

    if (needsLegacyMigration) {
      const migrated = {};
      const legacy = this.adapter.readLegacyWords();
      if (legacy && legacy.length) {
        migrated[pairKey(this._config)] = legacy.filter(x => isValidWord(x));
      }
      this.adapter.writeWordsMap(migrated);
      this._wordsMap = migrated;
      return migrated;
    }

    this._wordsMap = map || {};
    return this._wordsMap;
  }

  _persistPairWords(list, pair) {
    const freshMap = { ...this.reloadWords() };
    freshMap[pair] = list;
    this.adapter.writeWordsMap(freshMap);
    this._wordsMap = freshMap;
    this._emitWords({ external: false });
  }

  toggleWord(word, tr, read, ctx, url, pair) {
    const cleanWord = normalizeWordText(word).slice(0, 500);
    if (!cleanWord) return false;
    const freshMap = this.reloadWords();
    const list = (Object.hasOwn(freshMap, pair) && Array.isArray(freshMap[pair]))
      ? freshMap[pair].filter(x => isValidWord(x)) : [];
    const lang = studyLangFromPair(pair);
    const targetKey = normalizeWordKey(cleanWord, lang);
    const idx = list.findIndex(x => normalizeWordKey(x.w, lang) === targetKey);
    let saved = false;
    if (idx >= 0) {
      list.splice(idx, 1);
    } else {
      list.push({
        w: cleanWord,
        tr: String(tr || '').trim().slice(0, 500),
        read: String(read || '').trim().slice(0, 300),
        ctx: String(ctx || '').trim().slice(0, 500),
        url: DOM.parseSafeVideoUrl(url),
        d: DOM.today(),
      });
      saved = true;
    }
    this._persistPairWords(list, pair);
    return saved;
  }

  enrichSavedWord(word, pair, { tr, read }) {
    if (!this.hasWord(word, pair)) return false;
    const freshMap = this.reloadWords();
    const list = (Object.hasOwn(freshMap, pair) && Array.isArray(freshMap[pair]))
      ? freshMap[pair].filter(x => isValidWord(x)) : [];
    const lang = studyLangFromPair(pair);
    const target = normalizeWordKey(word, lang);
    const item = list.find(x => normalizeWordKey(x.w, lang) === target);
    if (!item) return false;
    let changed = false;
    if (!item.tr && tr) { item.tr = String(tr).trim().slice(0, 500); changed = true; }
    if (!item.read && read) { item.read = String(read).trim().slice(0, 300); changed = true; }
    if (changed) this._persistPairWords(list, pair);
    return changed;
  }

  deleteWord(word, pair) {
    const freshMap = this.reloadWords();
    const list = (Object.hasOwn(freshMap, pair) && Array.isArray(freshMap[pair]))
      ? freshMap[pair].filter(x => isValidWord(x)) : [];
    const lang = studyLangFromPair(pair);
    const targetKey = normalizeWordKey(word, lang);
    const nextList = list.filter(x => normalizeWordKey(x.w, lang) !== targetKey);
    this._persistPairWords(nextList, pair);
    return nextList;
  }

  clearWords(pair) {
    this._persistPairWords([], pair);
  }

  subscribeConfig(listener) {
    this._configListeners.add(listener);
    return () => this._configListeners.delete(listener);
  }

  subscribeWords(listener) {
    this._wordsListeners.add(listener);
    return () => this._wordsListeners.delete(listener);
  }

  _emitConfig(meta = { external: false }) {
    this._configListeners.forEach(fn => { try { fn(this._config, meta); } catch {} });
  }

  _emitWords(meta = { external: false }) {
    this._wordsListeners.forEach(fn => { try { fn(this._wordsMap, meta); } catch {} });
  }

  destroy() {
    if (this._unsubscribeExternal) {
      this._unsubscribeExternal();
      this._unsubscribeExternal = null;
    }
    this._configListeners.clear();
    this._wordsListeners.clear();
  }
}
