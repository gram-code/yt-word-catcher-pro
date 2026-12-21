import { DEFAULT_CONFIG, PAIR_RE } from '../config/constants.js';
import { DOM } from '../utils/dom.js';
import {
  detectInitialLanguages,
  isPlainObject,
  isValidWord,
  normalizeWordKey,
  normalizeWordText,
  pairKey,
  sanitizeConfig,
  sanitizeWordEntry,
  studyLangFromPair,
} from '../domain/schema.js';

/**
 * In-memory cached state store backed by a platform-agnostic StorageAdapter
 * (`UserscriptStorageAdapter` or `ExtensionStorageAdapter`).
 * Keeps hot read paths synchronous while delegating persistence and cross-tab
 * sync to the injected adapter.
 */
export class AppStore {
  constructor(adapter, { browserLang } = {}) {
    if (!adapter) throw new Error('AppStore requires a StorageAdapter instance');
    this.adapter = adapter;
    this._browserLang = browserLang ?? (typeof navigator !== 'undefined' ? navigator.language : 'en');
    this._configListeners = new Set();
    this._wordsListeners = new Set();
    this._writeErrorListeners = new Set();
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
      onWriteError: err => {
        this._emitWriteError(err);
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
    const { stored, needsPrimarySync = false, needsMirrorSeed = false } = this.adapter.readConfig();

    const cfg = { ...DEFAULT_CONFIG, ...(stored || {}) };
    if (!stored) {
      Object.assign(cfg, detectInitialLanguages(this._browserLang));
    }

    const clean = sanitizeConfig(cfg);
    if ((needsPrimarySync || needsMirrorSeed) && typeof this.adapter.syncConfig === 'function') {
      this.adapter.syncConfig(clean, { primary: needsPrimarySync, mirror: needsMirrorSeed });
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
    const { map, corruptKey = null } = this.adapter.readWords(pairKey(this._config));
    if (corruptKey) this._corruptKey = corruptKey;
    this._wordsMap = isPlainObject(map) ? map : {};
    return this._wordsMap;
  }

  _persistPairWords(list, pair, baseMap = null) {
    if (!PAIR_RE.test(pair)) return false;
    const freshMap = { ...(baseMap || this.reloadWords()) };
    freshMap[pair] = list;
    this.adapter.writeWords(freshMap);
    this._wordsMap = freshMap;
    this._emitWords({ external: false });
    return true;
  }

  toggleWord(word, tr, read, ctx, url, pair) {
    if (!PAIR_RE.test(pair)) return false;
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
    this._persistPairWords(list, pair, freshMap);
    return saved;
  }

  enrichSavedWord(word, pair, { tr, read }) {
    if (!PAIR_RE.test(pair) || !this.hasWord(word, pair)) return false;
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
    if (changed) this._persistPairWords(list, pair, freshMap);
    return changed;
  }

  deleteWord(word, pair) {
    if (!PAIR_RE.test(pair)) return [];
    const freshMap = this.reloadWords();
    const list = (Object.hasOwn(freshMap, pair) && Array.isArray(freshMap[pair]))
      ? freshMap[pair].filter(x => isValidWord(x)) : [];
    const lang = studyLangFromPair(pair);
    const targetKey = normalizeWordKey(word, lang);
    const nextList = list.filter(x => normalizeWordKey(x.w, lang) !== targetKey);
    this._persistPairWords(nextList, pair, freshMap);
    return nextList;
  }

  clearWords(pair) {
    if (!PAIR_RE.test(pair)) return;
    this._persistPairWords([], pair);
  }

  /**
   * Imports a JSON vocabulary backup (enables backup restore and migration
   * from Userscript to Browser Extension) by merging non-duplicate words per pair.
   */
  importWordsBackup(rawBackup) {
    if (!isPlainObject(rawBackup)) return { added: 0, skipped: 0, pairs: 0, valid: false };
    const isOfficialEnvelope = rawBackup.format === 'yt-word-catcher-backup' && isPlainObject(rawBackup.words);
    const source = isOfficialEnvelope
      ? rawBackup.words
      : (isPlainObject(rawBackup.words) ? rawBackup.words : rawBackup);

    const validPairKeys = Object.keys(source).filter(k => PAIR_RE.test(k) && Array.isArray(source[k]));
    if (!isOfficialEnvelope && validPairKeys.length === 0) {
      return { added: 0, skipped: 0, pairs: 0, valid: false };
    }

    const freshMap = { ...this.reloadWords() };
    let added = 0;
    let skipped = 0;
    let touchedPairs = 0;
    const today = DOM.today();
    const parseSafeUrl = rawUrl => DOM.parseSafeVideoUrl(rawUrl);

    for (const pair of validPairKeys) {
      const lang = studyLangFromPair(pair);
      const existing = (Object.hasOwn(freshMap, pair) && Array.isArray(freshMap[pair]))
        ? freshMap[pair].filter(x => isValidWord(x))
        : [];
      const seen = new Set(existing.map(x => normalizeWordKey(x.w, lang)));
      let pairAdded = 0;

      for (const entry of source[pair]) {
        const clean = sanitizeWordEntry(entry, { parseSafeUrl, defaultDate: today });
        if (!clean) { skipped++; continue; }
        const key = normalizeWordKey(clean.w, lang);
        if (!key || seen.has(key)) { skipped++; continue; }
        seen.add(key);
        existing.push(clean);
        added++;
        pairAdded++;
      }

      if (pairAdded > 0) {
        freshMap[pair] = existing;
        touchedPairs++;
      }
    }

    if (added > 0) {
      this.adapter.writeWords(freshMap);
      this._wordsMap = freshMap;
      this._emitWords({ external: false });
    }
    return { added, skipped, pairs: touchedPairs, valid: true };
  }

  subscribeConfig(listener) {
    this._configListeners.add(listener);
    return () => this._configListeners.delete(listener);
  }

  subscribeWords(listener) {
    this._wordsListeners.add(listener);
    return () => this._wordsListeners.delete(listener);
  }

  subscribeWriteError(listener) {
    this._writeErrorListeners.add(listener);
    return () => this._writeErrorListeners.delete(listener);
  }

  _emitConfig(meta = { external: false }) {
    this._configListeners.forEach(fn => { try { fn(this._config, meta); } catch {} });
  }

  _emitWords(meta = { external: false }) {
    this._wordsListeners.forEach(fn => { try { fn(this._wordsMap, meta); } catch {} });
  }

  _emitWriteError(err) {
    this._writeErrorListeners.forEach(fn => { try { fn(err); } catch {} });
  }

  async flush() {
    if (typeof this.adapter.flush === 'function') {
      return await this.adapter.flush();
    }
    return true;
  }

  destroy() {
    if (this._unsubscribeExternal) {
      this._unsubscribeExternal();
      this._unsubscribeExternal = null;
    }
    this._configListeners.clear();
    this._wordsListeners.clear();
    this._writeErrorListeners.clear();
  }
}
