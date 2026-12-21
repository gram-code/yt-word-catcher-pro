export const LANGUAGES = {
  en: { code: 'en', native: 'English',    tts: 'en-US', deeplTarget: 'EN-US' },
  ru: { code: 'ru', native: 'Русский',    tts: 'ru-RU' },
  es: { code: 'es', native: 'Español',    tts: 'es-ES' },
  de: { code: 'de', native: 'Deutsch',    tts: 'de-DE' },
  fr: { code: 'fr', native: 'Français',   tts: 'fr-FR' },
  it: { code: 'it', native: 'Italiano',   tts: 'it-IT' },
  pt: { code: 'pt', native: 'Português',  tts: 'pt-PT', deeplTarget: 'PT-PT' },
  pl: { code: 'pl', native: 'Polski',     tts: 'pl-PL' },
  uk: { code: 'uk', native: 'Українська', tts: 'uk-UA' },
  ja: { code: 'ja', native: '日本語',      tts: 'ja-JP' },
  ko: { code: 'ko', native: '한국어',      tts: 'ko-KR' },
  zh: { code: 'zh', native: '中文',        tts: 'zh-CN', google: 'zh-CN', googleTts: 'zh-CN', edge: 'zh-Hans', mymemory: 'zh-CN', deeplTarget: 'ZH-HANS' },
  nl: { code: 'nl', native: 'Nederlands', tts: 'nl-NL' },
  tr: { code: 'tr', native: 'Türkçe',     tts: 'tr-TR' },
};

export const UI_LANGS = ['en', 'ru', 'es', 'de', 'fr'];
export const TRANS_LANGS = Object.keys(LANGUAGES);

export const PROVIDER_META = {
  google:   { id: 'google',   name: 'Google',   badgeKey: 'prov_google_badge', hintKey: 'prov_google_hint', needKey: false },
  edge:     { id: 'edge',     name: 'MS Bing',  badgeKey: 'prov_edge_badge',   hintKey: 'prov_edge_hint',   needKey: false },
  deepl:    { id: 'deepl',    name: 'DeepL',    badgeKey: 'prov_deepl_badge',  hintKey: 'prov_deepl_hint',  needKey: true },
  mymemory: { id: 'mymemory', name: 'MyMemory', badgeKey: 'prov_mm_badge',     hintKey: 'prov_mm_hint',     needKey: false },
};
export const PROVIDER_IDS = Object.keys(PROVIDER_META);
export function getProviderMeta(id) {
  return Object.hasOwn(PROVIDER_META, id) ? PROVIDER_META[id] : PROVIDER_META.google;
}
export const TTS_ENGINES = [
  { id: 'google', nameKey: 'tts_google', hintKey: 'tts_google_hint' },
  { id: 'os',     nameKey: 'tts_os',     hintKey: 'tts_os_hint' },
];
export const TTS_ENGINE_IDS = TTS_ENGINES.map(e => e.id);

export const isNoSpaceLang = lang => lang === 'ja' || lang === 'zh';
export const toHtmlLang = lang => (lang === 'zh' ? 'zh-Hans' : (Object.hasOwn(LANGUAGES, lang) ? lang : 'en'));

export function getProviderLang(code, provider, role = 'source') {
  const entry = Object.hasOwn(LANGUAGES, code) ? LANGUAGES[code] : null;
  if (provider === 'deepl') {
    if (role === 'target' && entry?.deeplTarget) return entry.deeplTarget;
    return String(entry?.code || code || 'en').toUpperCase();
  }
  if (entry && Object.hasOwn(entry, provider) && entry[provider]) {
    return entry[provider];
  }
  return entry?.code || code;
}

export const FONT_PRESETS = [
  { id: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', nameKey: 'font_sys' },
  { id: '"Roboto", Arial, sans-serif', nameKey: 'font_roboto' },
  { id: 'Georgia, Cambria, "Times New Roman", serif', nameKey: 'font_serif' },
  { id: 'ui-monospace, "SF Mono", Menlo, Monaco, monospace', nameKey: 'font_mono' },
];
export const FONT_ALLOWLIST = new Set(FONT_PRESETS.map(f => f.id));

export const THEMES = {
  classic:  { nameKey: 'theme_classic',  subRgb: '10,10,10',    subFg: '#fff' },
  youtube:  { nameKey: 'theme_youtube',  subRgb: '0,0,0',       subFg: '#fff' },
  light:    { nameKey: 'theme_light',    subRgb: '255,255,255', subFg: '#0f0f0f' },
  midnight: { nameKey: 'theme_midnight', subRgb: '0,0,0',       subFg: '#eaeaea' },
};

export const DEFAULT_CONFIG = {
  enabled: true,
  studyLang: 'en',
  nativeLang: 'en',
  uiLang: 'en',
  theme: 'youtube',
  ttsOrder: [...TTS_ENGINE_IDS],
  providerOrder: [...PROVIDER_IDS],
  fontSize: 22,
  fontFamily: '"Roboto", Arial, sans-serif',
  bgOpacity: 85,
  deeplKey: '',
  bottomOffset: 70,
  _updatedAt: 0,
};

export const PAIR_RE = /^[a-z]{2,3}-[a-z]{2,3}$/;
export const DEEPL_KEY_RE = /^[A-Za-z0-9\-:]+$/;
export const DEEPL_STORED_SENTINEL = '__YWC_STORED_DEEPL_KEY__';

export const STORAGE_KEYS = {
  WORDS: 'ywc_words_v7',
  WORDS_TS: 'ywc_words_ts_v1',
  CONFIG: 'ywc_config_v7',
  DEEPL_KEY: 'ywc_deepl_key_v1',
  CORRUPT_LAST_KEY: 'ywc_words_v7_corrupt_last_key',
  LEGACY_WORDS: 'ywc_words_v5',
  LEGACY_CONFIG: 'ywc_config_v5',
  CORRUPT_PREFIX: 'ywc_words_v7_corrupt_',
};

export const ALLOWED_API_HOSTS = [
  'translate.googleapis.com',
  'translate.google.com',
  'edge.microsoft.com',
  'api-edge.cognitive.microsofttranslator.com',
  'api.mymemory.translated.net',
  'api-free.deepl.com',
  'api.deepl.com',
];

export const ALLOWED_API_PATHS = {
  'translate.googleapis.com': ['/translate_a/single'],
  'translate.google.com': ['/translate_tts'],
  'edge.microsoft.com': ['/translate/auth'],
  'api-edge.cognitive.microsofttranslator.com': ['/translate'],
  'api.mymemory.translated.net': ['/get'],
  'api-free.deepl.com': ['/v2/translate'],
  'api.deepl.com': ['/v2/translate'],
};

// Match YouTube system caption notices (anchored so real speech mentioning
// "auto-generated" or "click for settings" is never discarded).
export const CAPTION_JUNK = [
  /^.{0,40}[(（]\s*(?:auto-?generated|generados?\s+automáticamente|automatisch\s+erzeugt|générés?\s+automatiquement|созданы\s+автоматически|автоматически\s+создан[^)）]*|自動生成|自动生成|自動產生|자동\s*생성[^)）]*)\s*[)）]$/i,
  /^(?:captions?\s+)?auto-?generated\.?$/i,
  /^(?:субтитры\s+)?(?:созданы\s+автоматически|автоматически\s+созданы)\.?$/i,
  /^(?:自動生成|自动生成|自動產生|자동\s*생성됨?)$/,
  /^click\s*(?:⚙|⚙️)?\s*for\s+settings\.?$/i,
  /^нажмите\s*(?:⚙|⚙️)?\s*для\s+настроек\.?$/i,
  /^haz\s+clic\s*(?:⚙|⚙️)?\s*para\s+configurar\.?$/i,
  /^klicke\s*(?:⚙|⚙️)?\s*für\s+einstellungen\.?$/i,
  /^cliquez\s*(?:⚙|⚙️)?\s*pour\s+les\s+paramètres\.?$/i,
  /^設定をクリック$/,
  /^(?:点击以进行设置|按一下即可開啟設定)$/,
  /^설정을\s*보려면\s*클릭(?:하세요)?\.?$/,
];
export const isCaptionJunk = t => CAPTION_JUNK.some(re => re.test(t));

export const POS_MAP = {
  // en (also covers shared keys: verb/adverb in de, interjection/article in fr, numeral in es/pt)
  'noun': 'pos_noun', 'verb': 'pos_verb', 'adjective': 'pos_adj', 'adverb': 'pos_adv',
  'pronoun': 'pos_pron', 'preposition': 'pos_prep', 'conjunction': 'pos_conj',
  'interjection': 'pos_interj', 'article': 'pos_article', 'numeral': 'pos_num',
  // ru (also covers shared key: артикль in uk)
  'существительное': 'pos_noun', 'глагол': 'pos_verb', 'прилагательное': 'pos_adj',
  'наречие': 'pos_adv', 'местоимение': 'pos_pron', 'предлог': 'pos_prep',
  'союз': 'pos_conj', 'междометие': 'pos_interj', 'артикль': 'pos_article',
  'числительное': 'pos_num',
  // es (also covers shared keys: verbo in it/pt, adjetivo in pt)
  'sustantivo': 'pos_noun', 'verbo': 'pos_verb', 'adjetivo': 'pos_adj',
  'adverbio': 'pos_adv', 'pronombre': 'pos_pron', 'preposición': 'pos_prep',
  'conjunción': 'pos_conj', 'interjección': 'pos_interj', 'artículo': 'pos_article',
  // de
  'substantiv': 'pos_noun', 'adjektiv': 'pos_adj', 'pronomen': 'pos_pron',
  'präposition': 'pos_prep', 'konjunktion': 'pos_conj', 'interjektion': 'pos_interj',
  'artikel': 'pos_article', 'zahlwort': 'pos_num',
  // fr
  'nom': 'pos_noun', 'verbe': 'pos_verb', 'adjectif': 'pos_adj', 'adverbe': 'pos_adv',
  'pronom': 'pos_pron', 'préposition': 'pos_prep', 'conjonction': 'pos_conj',
  // it (also covers shared keys: nome/pronome in pt)
  'sostantivo': 'pos_noun', 'nome': 'pos_noun', 'aggettivo': 'pos_adj', 'avverbio': 'pos_adv',
  'pronome': 'pos_pron', 'preposizione': 'pos_prep', 'congiunzione': 'pos_conj',
  'interiezione': 'pos_interj', 'articolo': 'pos_article', 'numerale': 'pos_num',
  // pt
  'substantivo': 'pos_noun', 'advérbio': 'pos_adv', 'preposição': 'pos_prep',
  'conjunção': 'pos_conj', 'interjeição': 'pos_interj', 'artigo': 'pos_article',
  // pl
  'rzeczownik': 'pos_noun', 'czasownik': 'pos_verb', 'przymiotnik': 'pos_adj',
  'przysłówek': 'pos_adv', 'zaimek': 'pos_pron', 'przyimek': 'pos_prep',
  'spójnik': 'pos_conj', 'wykrzyknik': 'pos_interj', 'rodzajnik': 'pos_article',
  'liczebnik': 'pos_num',
  // uk
  'іменник': 'pos_noun', 'дієслово': 'pos_verb', 'прикметник': 'pos_adj',
  'прислівник': 'pos_adv', 'займенник': 'pos_pron', 'прийменник': 'pos_prep',
  'сполучник': 'pos_conj', 'вигук': 'pos_interj', 'числівник': 'pos_num',
  // nl
  'zelfstandig naamwoord': 'pos_noun', 'werkwoord': 'pos_verb',
  'bijvoeglijk naamwoord': 'pos_adj', 'bijwoord': 'pos_adv', 'voornaamwoord': 'pos_pron',
  'voorzetsel': 'pos_prep', 'voegwoord': 'pos_conj', 'tussenwerpsel': 'pos_interj',
  'lidwoord': 'pos_article', 'telwoord': 'pos_num',
  // tr
  'isim': 'pos_noun', 'ad': 'pos_noun', 'fiil': 'pos_verb', 'eylem': 'pos_verb',
  'sıfat': 'pos_adj', 'zarf': 'pos_adv', 'belirteç': 'pos_adv',
  'zamir': 'pos_pron', 'adıl': 'pos_pron', 'edat': 'pos_prep', 'ilgeç': 'pos_prep',
  'bağlaç': 'pos_conj', 'ünlem': 'pos_interj', 'sayı': 'pos_num', 'tanımlık': 'pos_article',
  // ja
  '名詞': 'pos_noun', '動詞': 'pos_verb', '形容詞': 'pos_adj', '副詞': 'pos_adv',
  '代名詞': 'pos_pron', '助詞': 'pos_prep', '前置詞': 'pos_prep', '接続詞': 'pos_conj',
  '感嘆詞': 'pos_interj', '感動詞': 'pos_interj', '冠詞': 'pos_article', '数詞': 'pos_num',
  // zh
  '名词': 'pos_noun', '动词': 'pos_verb', '形容词': 'pos_adj', '副词': 'pos_adv',
  '代词': 'pos_pron', '介词': 'pos_prep', '连词': 'pos_conj', '叹词': 'pos_interj',
  '感叹词': 'pos_interj', '冠词': 'pos_article', '数词': 'pos_num',
  // ko
  '명사': 'pos_noun', '동사': 'pos_verb', '형용사': 'pos_adj', '부사': 'pos_adv',
  '대명사': 'pos_pron', '조사': 'pos_prep', '전치사': 'pos_prep', '접속사': 'pos_conj',
  '감탄사': 'pos_interj', '관사': 'pos_article', '수사': 'pos_num',
};

// Centralized YouTube DOM selectors so player markup changes only need edits in one place.
export const YT_SELECTORS = {
  PLAYER_ID: 'movie_player',
  SHORTS_PLAYER_ID: 'shorts-player',
  PLAYER_FALLBACK: '.html5-video-player',
  CAPTION_CONTAINER: '.ytp-caption-window-container',
  CAPTION_LINE: '.caption-visual-line',
  CAPTION_SEGMENT: '.ytp-caption-segment',
  RIGHT_CONTROLS: '.ytp-right-controls',
  SETTINGS_BTN: '.ytp-settings-button',
  IGNORE_MUTATIONS: '.ytp-caption-window-container, .ywc-sub-container, .ywc-pop, .ytp-progress-bar-container, .ytp-time-display, .ytp-tooltip, .ytp-bezel, .ytp-spinner, .ytp-ce-element',
};
