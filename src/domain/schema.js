import {
  DEFAULT_CONFIG,
  DEEPL_KEY_RE,
  DEEPL_STORED_SENTINEL,
  FONT_ALLOWLIST,
  LANGUAGES,
  THEMES,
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

export function sanitizeTtsOrder(arr) {
  const def = ['google', 'os'];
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
  const cfg = { ...DEFAULT_CONFIG, ...(isPlainObject(input) ? input : {}) };
  const num = (v, min, max, dflt) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
  };

  cfg.enabled = typeof cfg.enabled === 'boolean' ? cfg.enabled : DEFAULT_CONFIG.enabled;
  cfg.fontSize = num(cfg.fontSize, 14, 60, DEFAULT_CONFIG.fontSize);
  cfg.bgOpacity = num(cfg.bgOpacity, 0, 100, DEFAULT_CONFIG.bgOpacity);
  cfg.bottomOffset = num(cfg.bottomOffset, 0, 400, DEFAULT_CONFIG.bottomOffset);

  if (typeof cfg.fontFamily !== 'string' || !FONT_ALLOWLIST.has(cfg.fontFamily)) {
    cfg.fontFamily = DEFAULT_CONFIG.fontFamily;
  }

  if (!UI_LANGS.includes(cfg.uiLang)) cfg.uiLang = 'en';
  if (!Object.hasOwn(LANGUAGES, cfg.studyLang)) cfg.studyLang = 'en';
  if (!Object.hasOwn(LANGUAGES, cfg.nativeLang)) cfg.nativeLang = 'en';
  if (cfg.studyLang === cfg.nativeLang) {
    cfg.studyLang = cfg.nativeLang === 'en' ? 'es' : 'en';
  }

  const rawKey = typeof cfg.deeplKey === 'string' ? cfg.deeplKey.trim() : '';
  cfg.deeplKey = isConfiguredDeepLKey(rawKey) ? rawKey : '';

  const knownProviders = DEFAULT_CONFIG.providerOrder;
  if (!Array.isArray(cfg.providerOrder)) {
    cfg.providerOrder = [...knownProviders];
  } else {
    const seen = new Set();
    cfg.providerOrder = cfg.providerOrder.filter(id => {
      if (typeof id !== 'string' || !knownProviders.includes(id) || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    knownProviders.forEach(id => {
      if (!seen.has(id)) cfg.providerOrder.push(id);
    });
  }

  if (!Object.hasOwn(THEMES, cfg.theme)) cfg.theme = DEFAULT_CONFIG.theme;
  cfg.ttsOrder = sanitizeTtsOrder(cfg.ttsOrder);
  cfg._updatedAt = readTimestamp(cfg._updatedAt);
  return cfg;
}

export function stripConfigSecrets(cfg) {
  const { deeplKey: _omit, ...publicCfg } = cfg;
  return publicCfg;
}
