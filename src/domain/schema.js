import {
  DEFAULT_CONFIG,
  DEEPL_KEY_RE,
  DEEPL_STORED_SENTINEL,
  FONT_ALLOWLIST,
  LANGUAGES,
  PAIR_RE,
  THEMES,
  TTS_ENGINE_IDS,
  UI_LANGS,
} from '../config/constants.js';

export function readTimestamp(raw) {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

export function isValidDeepLKey(val) {
  return typeof val === 'string' && val.length > 0 && val.length <= 200 && DEEPL_KEY_RE.test(val);
}

export function isConfiguredDeepLKey(val) {
  return val === DEEPL_STORED_SENTINEL || isValidDeepLKey(val);
}

export function isValidWord(x) {
  return Boolean(x) && typeof x === 'object' && typeof x.w === 'string' && x.w.trim() !== '';
}

export function pairKey(cfg) {
  return `${cfg.studyLang}-${cfg.nativeLang}`;
}

export function studyLangFromPair(pair) {
  return String(pair || '').split('-')[0] || 'en';
}

export function normalizeWordText(word) {
  return String(word || '').normalize('NFC').trim();
}

export function normalizeWordKey(word, lang) {
  const text = normalizeWordText(word);
  if (!text) return '';
  try {
    return text.toLocaleLowerCase(lang || 'en');
  } catch {
    return text.toLowerCase();
  }
}

export function buildProviderOrder(primary) {
  const def = [...DEFAULT_CONFIG.providerOrder];
  if (typeof primary === 'string' && def.includes(primary)) {
    return [primary, ...def.filter(id => id !== primary)];
  }
  return def;
}

export function resolveProviderOrder(cfg) {
  const def = DEFAULT_CONFIG.providerOrder;
  const seen = new Set();
  const order = [];
  const src = Array.isArray(cfg?.providerOrder) ? cfg.providerOrder : [];
  for (const id of src) {
    if (typeof id === 'string' && def.includes(id) && !seen.has(id)) {
      seen.add(id);
      order.push(id);
    }
  }
  for (const id of def) {
    if (!seen.has(id)) {
      seen.add(id);
      order.push(id);
    }
  }
  return order;
}

export function sanitizeTtsOrder(arr) {
  const def = TTS_ENGINE_IDS;
  const seen = new Set();
  const out = [];
  (Array.isArray(arr) ? arr : []).forEach(id => {
    if (def.includes(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  });
  def.forEach(id => {
    if (!seen.has(id)) out.push(id);
  });
  return out;
}

export function applyLegacyConfigFields(rawStored) {
  const stored = { ...rawStored };
  if (stored.targetLang !== undefined) {
    stored.studyLang = stored.targetLang;
    delete stored.targetLang;
  }
  if (!Array.isArray(stored.providerOrder)) {
    stored.providerOrder = buildProviderOrder(stored.primary);
  }
  delete stored.primary;
  if (stored.ttsProvider !== undefined) {
    stored.ttsOrder = stored.ttsProvider === 'os' ? ['os', 'google'] : ['google', 'os'];
    delete stored.ttsProvider;
  }
  return stored;
}

export function convertLegacyV5Config(legacy) {
  if (!isPlainObject(legacy)) return null;
  return {
    uiLang: legacy.uiLang,
    studyLang: legacy.source,
    nativeLang: legacy.target,
    providerOrder: buildProviderOrder(legacy.primary),
    fontSize: legacy.fontSize,
    fontFamily: legacy.fontFamily,
    bgOpacity: legacy.bgOpacity,
    deeplKey: legacy.deeplKey,
    bottomOffset: legacy.bottomOffset,
  };
}

export function detectInitialLanguages(browserLang) {
  const sys = String(browserLang || 'en').slice(0, 2).toLowerCase();
  const uiLang = UI_LANGS.includes(sys) ? sys : 'en';
  const nativeLang = Object.hasOwn(LANGUAGES, sys) ? sys : 'en';
  const studyLang = nativeLang === 'en' ? 'es' : 'en';
  return { uiLang, nativeLang, studyLang };
}

export function sanitizeConfig(input) {
  const src = isPlainObject(input) ? input : {};
  const num = (v, min, max, dflt) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
  };

  // Construct strictly from known schema keys so unknown/untrusted properties are dropped.
  const cfg = {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_CONFIG.enabled,
    studyLang: Object.hasOwn(LANGUAGES, src.studyLang) ? src.studyLang : DEFAULT_CONFIG.studyLang,
    nativeLang: Object.hasOwn(LANGUAGES, src.nativeLang) ? src.nativeLang : DEFAULT_CONFIG.nativeLang,
    uiLang: UI_LANGS.includes(src.uiLang) ? src.uiLang : DEFAULT_CONFIG.uiLang,
    theme: Object.hasOwn(THEMES, src.theme) ? src.theme : DEFAULT_CONFIG.theme,
    ttsOrder: sanitizeTtsOrder(src.ttsOrder),
    providerOrder: [...DEFAULT_CONFIG.providerOrder],
    fontSize: num(src.fontSize, 14, 60, DEFAULT_CONFIG.fontSize),
    fontFamily: (typeof src.fontFamily === 'string' && FONT_ALLOWLIST.has(src.fontFamily))
      ? src.fontFamily
      : DEFAULT_CONFIG.fontFamily,
    bgOpacity: num(src.bgOpacity, 0, 100, DEFAULT_CONFIG.bgOpacity),
    deeplKey: '',
    bottomOffset: num(src.bottomOffset, 0, 400, DEFAULT_CONFIG.bottomOffset),
    _updatedAt: readTimestamp(src._updatedAt),
  };

  if (cfg.studyLang === cfg.nativeLang) {
    cfg.studyLang = cfg.nativeLang === 'en' ? 'es' : 'en';
  }

  const rawKey = typeof src.deeplKey === 'string' ? src.deeplKey.trim() : '';
  cfg.deeplKey = isConfiguredDeepLKey(rawKey) ? rawKey : '';

  const knownProviders = DEFAULT_CONFIG.providerOrder;
  if (Array.isArray(src.providerOrder)) {
    const seen = new Set();
    cfg.providerOrder = src.providerOrder.filter(id => {
      if (typeof id !== 'string' || !knownProviders.includes(id) || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    knownProviders.forEach(id => {
      if (!seen.has(id)) cfg.providerOrder.push(id);
    });
  }

  return cfg;
}

export function sanitizeWordEntry(entry, { parseSafeUrl, defaultDate = '' } = {}) {
  if (!isValidWord(entry)) return null;
  const cleanWord = normalizeWordText(entry.w).slice(0, 500);
  if (!cleanWord) return null;
  const url = typeof parseSafeUrl === 'function' ? parseSafeUrl(entry.url) : '';
  const d = typeof entry.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entry.d) ? entry.d : defaultDate;
  return {
    w: cleanWord,
    tr: String(entry.tr || '').trim().slice(0, 500),
    read: String(entry.read || '').trim().slice(0, 300),
    ctx: String(entry.ctx || '').trim().slice(0, 500),
    url,
    d,
  };
}

export function sanitizeWordsMap(rawMap, { parseSafeUrl, defaultDate = '' } = {}) {
  if (!isPlainObject(rawMap)) return {};
  const out = {};
  for (const pair of Object.keys(rawMap)) {
    if (!PAIR_RE.test(pair) || !Array.isArray(rawMap[pair])) continue;
    const lang = studyLangFromPair(pair);
    const seen = new Set();
    const list = [];
    for (const entry of rawMap[pair]) {
      const clean = sanitizeWordEntry(entry, { parseSafeUrl, defaultDate });
      if (!clean) continue;
      const key = normalizeWordKey(clean.w, lang);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push(clean);
    }
    out[pair] = list;
  }
  return out;
}

export function stripConfigSecrets(cfg) {
  const { deeplKey: _omit, ...publicCfg } = cfg;
  return publicCfg;
}
