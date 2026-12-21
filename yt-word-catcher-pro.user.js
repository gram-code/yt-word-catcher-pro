// ==UserScript==
// @name           YT Word Catcher Pro
// @name:ru        YT Word Catcher Pro — Переводчик субтитров YouTube
// @name:es        YT Word Catcher Pro — Traductor de subtítulos
// @name:de        YT Word Catcher Pro — Untertitel-Übersetzer
// @name:fr        YT Word Catcher Pro — Traducteur de sous-titres
// @namespace      https://github.com/gram-code/yt-word-catcher-pro
// @version        12.0.3
// @description    Click or select any YouTube subtitle word to translate it. Per-pair dictionaries, flashcards, Anki export (.txt/.zip), natural TTS, 4 themes, 14 languages.
// @description:ru Кликайте или выделяйте слова в субтитрах YouTube для перевода: словари по языковым парам, карточки, экспорт в Anki (.txt/.zip), озвучка TTS, 4 темы, 14 языков.
// @description:es Traduce palabras y frases de subtítulos de YouTube al instante. Diccionarios por pares, tarjetas de estudio, exportación a Anki (.txt/.zip), TTS y 4 temas.
// @description:de Untertitel-Wörter auf YouTube per Klick oder Auswahl übersetzen. Vokabelpaare, Karteikarten, Anki-Export (.txt/.zip), TTS und 4 Designs.
// @description:fr Traduisez instantanément les mots et phrases des sous-titres YouTube. Dictionnaires par paires, cartes mémoire, export Anki (.txt/.zip), TTS et 4 thèmes.
// @author         gram-code
// @license        MIT
// @homepageURL    https://github.com/gram-code/yt-word-catcher-pro
// @supportURL     https://github.com/gram-code/yt-word-catcher-pro/issues
// @icon           data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path fill='%23ffd600' d='M21 5c-1.11-.35-2.33-.5-3.5-.5-1.95 0-4.05.4-5.5 1.5-1.45-1.1-3.55-1.5-5.5-1.5S2.45 4.9 1 6v14.65c0 .25.25.5.5.5.1 0 .15-.05.25-.05C3.1 20.45 5.05 20 6.5 20c1.95 0 4.05.4 5.5 1.5 1.35-.85 3.8-1.5 5.5-1.5 1.65 0 3.35.3 4.75 1.05.1.05.15.05.25.05.25 0 .5-.25.5-.5V6c-.6-.45-1.25-.75-2-1z'/></svg>
// @match          https://www.youtube.com/*
// @match          https://youtube.com/*
// @noframes
// @grant          GM_xmlhttpRequest
// @grant          GM_getValue
// @grant          GM_setValue
// @grant          GM_addValueChangeListener
// @grant          GM_removeValueChangeListener
// @grant          GM_registerMenuCommand
// @grant          GM_unregisterMenuCommand
// @connect        translate.googleapis.com
// @connect        translate.google.com
// @connect        edge.microsoft.com
// @connect        api-edge.cognitive.microsofttranslator.com
// @connect        api.mymemory.translated.net
// @connect        api-free.deepl.com
// @connect        api.deepl.com
// @run-at         document-idle
// ==/UserScript==

(() => {
  'use strict';

  // --- src/config/constants.js ---

  const LANGUAGES = {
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

  const UI_LANGS = ['en', 'ru', 'es', 'de', 'fr'];
  const TRANS_LANGS = Object.keys(LANGUAGES);

  const PROVIDER_META = {
    google:   { id: 'google',   name: 'Google',   badgeKey: 'prov_google_badge', hintKey: 'prov_google_hint', needKey: false },
    edge:     { id: 'edge',     name: 'MS Bing',  badgeKey: 'prov_edge_badge',   hintKey: 'prov_edge_hint',   needKey: false },
    deepl:    { id: 'deepl',    name: 'DeepL',    badgeKey: 'prov_deepl_badge',  hintKey: 'prov_deepl_hint',  needKey: true },
    mymemory: { id: 'mymemory', name: 'MyMemory', badgeKey: 'prov_mm_badge',     hintKey: 'prov_mm_hint',     needKey: false },
  };
  const PROVIDER_IDS = Object.keys(PROVIDER_META);
  function getProviderMeta(id) {
    return Object.hasOwn(PROVIDER_META, id) ? PROVIDER_META[id] : PROVIDER_META.google;
  }
  const TTS_ENGINES = [
    { id: 'google', nameKey: 'tts_google', hintKey: 'tts_google_hint' },
    { id: 'os',     nameKey: 'tts_os',     hintKey: 'tts_os_hint' },
  ];
  const TTS_ENGINE_IDS = TTS_ENGINES.map(e => e.id);

  const isNoSpaceLang = lang => lang === 'ja' || lang === 'zh';
  const toHtmlLang = lang => (lang === 'zh' ? 'zh-Hans' : (Object.hasOwn(LANGUAGES, lang) ? lang : 'en'));

  function getProviderLang(code, provider, role = 'source') {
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

  const FONT_PRESETS = [
    { id: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', nameKey: 'font_sys' },
    { id: '"Roboto", Arial, sans-serif', nameKey: 'font_roboto' },
    { id: 'Georgia, Cambria, "Times New Roman", serif', nameKey: 'font_serif' },
    { id: 'ui-monospace, "SF Mono", Menlo, Monaco, monospace', nameKey: 'font_mono' },
  ];
  const FONT_ALLOWLIST = new Set(FONT_PRESETS.map(f => f.id));

  const THEMES = {
    classic:  { nameKey: 'theme_classic',  subRgb: '10,10,10',    subFg: '#fff' },
    youtube:  { nameKey: 'theme_youtube',  subRgb: '0,0,0',       subFg: '#fff' },
    light:    { nameKey: 'theme_light',    subRgb: '255,255,255', subFg: '#0f0f0f' },
    midnight: { nameKey: 'theme_midnight', subRgb: '0,0,0',       subFg: '#eaeaea' },
  };

  const DEFAULT_CONFIG = {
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

  const PAIR_RE = /^[a-z]{2,3}-[a-z]{2,3}$/;
  const DEEPL_KEY_RE = /^[A-Za-z0-9\-:]+$/;
  const DEEPL_STORED_SENTINEL = '__YWC_STORED_DEEPL_KEY__';

  const STORAGE_KEYS = {
    WORDS: 'ywc_words_v7',
    WORDS_TS: 'ywc_words_ts_v1',
    CONFIG: 'ywc_config_v7',
    DEEPL_KEY: 'ywc_deepl_key_v1',
    CORRUPT_LAST_KEY: 'ywc_words_v7_corrupt_last_key',
    LEGACY_WORDS: 'ywc_words_v5',
    LEGACY_CONFIG: 'ywc_config_v5',
    CORRUPT_PREFIX: 'ywc_words_v7_corrupt_',
  };

  const ALLOWED_API_HOSTS = [
    'translate.googleapis.com',
    'translate.google.com',
    'edge.microsoft.com',
    'api-edge.cognitive.microsofttranslator.com',
    'api.mymemory.translated.net',
    'api-free.deepl.com',
    'api.deepl.com',
  ];

  const ALLOWED_API_PATHS = {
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
  const CAPTION_JUNK = [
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
  const isCaptionJunk = t => CAPTION_JUNK.some(re => re.test(t));

  const POS_MAP = {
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
  const YT_SELECTORS = {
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

  // --- src/i18n/en.js ---

  const LOCALE_EN = {
    btn_speak: 'Pronounce', btn_save: 'Save word', btn_settings: 'Settings',
    btn_close: 'Close', btn_save_cfg: 'Save', btn_cancel: 'Cancel',
    btn_copy: '📋 Copy', btn_copied: 'Copied ✓',
    btn_dl_anki: '💾 Anki Deck (.txt)', btn_dl_all: '📦 Export All Decks (.zip)',
    btn_clear_vocab: '🗑️ Clear vocabulary',
    btn_clear_confirm: '⚠️ Confirm deletion?',
    btn_delete_word: 'Delete this word',
    btn_prev: '← Previous', btn_flip: '🔄 Reveal / Flip', btn_next: 'Next →',

    pop_translating: 'Translating...', pop_polling: 'Checking translation services...',
    pop_failed: 'Translation unavailable', pop_service: 'Provider', pop_fail_badge: 'Offline',
    pop_copy_hint: 'Click to copy translation', pop_copied: '✓ Copied to clipboard',
    pop_alt_label: 'Synonyms',

    ytp_vocab_title: 'Vocabulary & Flashcards (YWC)',

    settings_title: 'Preferences',
    tab_interface: '🎨 Appearance',
    tab_translation: '🌐 Language & Engine',
    toggle_enabled_label: 'Enable custom interactive subtitles',
    toggle_enabled_hint: 'Turn off to restore native YouTube captions without disabling YT Word Catcher.',
    ui_lang_label: 'Interface Language',
    theme_label: 'Subtitle Palette',
    theme_classic: 'Classic Amber', theme_youtube: 'YouTube Native',
    theme_light: 'Clean Paper', theme_midnight: 'Midnight Neon',
    typography_label: 'Subtitle Typography (Font & Size)',
    bg_opacity_label: 'Subtitle Background Opacity',
    bottom_offset_label: 'Subtitle Bottom Offset',

    study_lang_label: 'Video Spoken Language (Learning)',
    native_lang_label: 'Translation Language (Native)',
    sec_provider: 'Translation Provider Priority',
    prov_order_hint: 'Reorder using ▲/▼. If a provider fails, the next engine takes over automatically.',
    prov_default: 'Primary', prov_up: 'Move up', prov_down: 'Move down',
    tts_sec: 'Text-to-Speech Priority',
    tts_order_hint: 'Use ▲▼ to prioritize voice engines. Online voices fall back to system speech on error.',
    tts_google: 'Google Translate TTS',
    tts_google_hint: 'High-quality natural voice streaming (online).',
    tts_os: 'System Synthesizer',
    tts_os_hint: 'Native device speech engine (instant, offline).',
    deepl_hint_prefix: 'Free API keys end with ', deepl_hint_bold: ':fx',
    deepl_hint_suffix: '. Pro subscriptions are detected automatically.',
    deepl_privacy_note: 'Stored locally in your browser/manager storage and sent only to the DeepL API.',
    deepl_saved_placeholder: 'Saved securely — paste new key to replace',
    btn_clear_key: 'Clear saved key',
    deepl_link: 'Get a free DeepL API key ➔',
    key_connected: 'Connected ✓', key_needed: 'Key required',

    prov_google_badge: 'Free / Built-in',
    prov_google_hint: 'Instant and accurate. Includes full dictionary entries.',
    prov_edge_badge: 'Free / Built-in',
    prov_edge_hint: 'Microsoft Bing Translator. Excellent comprehension of modern slang and idioms.',
    prov_deepl_badge: 'High Precision',
    prov_deepl_hint: 'Industry-standard contextual translation. Requires free personal key.',
    prov_mm_badge: 'Backup Network',
    prov_mm_hint: 'Public community translation memory (submitted text is added to MyMemory\'s public database). Used as a fallback.',

    err_network: 'Network connection lost', err_timeout: 'Request timed out',
    err_empty: 'No translation returned',
    err_unavailable: 'temporarily paused (quota or missing key)',
    err_ms_token: 'Microsoft session expired',
    err_deepl_key: 'DeepL API key is missing',
    err_deepl_key_invalid: 'Invalid DeepL key format (ASCII letters, digits, hyphens, and optional :fx only).',
    err_quota: 'Daily request quota exceeded',

    pos_noun: 'noun', pos_verb: 'verb', pos_adj: 'adjective', pos_adv: 'adverb',
    pos_pron: 'pronoun', pos_prep: 'preposition', pos_conj: 'conjunction',
    pos_interj: 'interjection', pos_article: 'article', pos_num: 'numeral',
    pos_other: 'other',

    font_sys: 'System UI (Modern Sans)', font_roboto: 'YouTube Display (Roboto)',
    font_serif: 'Editorial (Georgia)', font_mono: 'Developer (Monospace)',

    vocab_title: 'Saved Vocabulary', tab_cards: 'Flashcards', tab_list: 'Word List', tab_export: 'Export & Backup',
    search_placeholder: 'Search word, translation, or context...',
    list_no_matches: 'No matching words found.',
    list_show_more: 'Show more',
    btn_dl_json: '💾 Backup (.json)', btn_import_json: '📥 Import (.json)',
    import_ok: 'Imported', import_skipped: 'skipped', import_err: 'Invalid backup JSON file.',
    vocab_empty: 'Your vocabulary is empty. Click on any subtitle word and press ⭐ to save it.',
    card_trans_shown: '(translation revealed)', card_check_hint: '(click to reveal translation)',
    watch_moment: '▶ Replay Video Context ↗',
    card_subhint: 'Shortcuts: Space = Flip, S = Pronounce, ← / → = Browse (Alt+Shift+Y toggles subtitles)',
    backup_warning: '⚠️ Browser storage is temporary. Export your words to Anki periodically to prevent data loss.',
    anki_video_link: '▶ Video timestamp',

    corrupt_toast: '⚠️ Dictionary backup found. Your data may have been corrupted. Export your words now and check the backup key: ',
    storage_write_err: '⚠️ Could not save changes (browser storage may be full). Export a backup to avoid data loss.',
    toast_enabled: 'Custom subtitles enabled',
    toast_disabled: 'Custom subtitles disabled (native YouTube captions restored)',

    menu_settings: '⚙ Subtitles & Translation Settings',
    menu_vocab: '📒 Vocabulary & Flashcards',
    menu_toggle: '🔀 Toggle Custom Subtitles (On / Off)',

    popup_vocab_short: 'Vocabulary',
    popup_open_dashboard: 'Vocabulary & Settings open in a dedicated tab when not on YouTube.',
    popup_reload_needed: 'Reload this YouTube tab to activate interactive subtitles.',
    popup_reload_btn: 'Reload YouTube tab',
    popup_perms_needed: 'Grant YouTube & translation site permissions to enable subtitles and translation.',
    popup_perms_btn: 'Grant permissions',
  };

  // --- src/i18n/ru.js ---

  const LOCALE_RU = {
    btn_speak: 'Озвучить', btn_save: 'Сохранить слово', btn_settings: 'Настройки',
    btn_close: 'Закрыть', btn_save_cfg: 'Сохранить', btn_cancel: 'Отмена',
    btn_copy: '📋 Скопировать', btn_copied: 'Скопировано ✓',
    btn_dl_anki: '💾 Экспорт пары (.txt)', btn_dl_all: '📦 Скачать все словари (.zip)',
    btn_clear_vocab: '🗑️ Очистить словарь',
    btn_clear_confirm: '⚠️ Подтвердить удаление?',
    btn_delete_word: 'Удалить это слово',
    btn_prev: '← Назад', btn_flip: '🔄 Перевернуть', btn_next: 'Вперёд →',

    pop_translating: 'Перевод...', pop_polling: 'Опрос сервисов перевода...',
    pop_failed: 'Не удалось получить перевод', pop_service: 'Сервис', pop_fail_badge: 'Офлайн',
    pop_copy_hint: 'Нажмите, чтобы скопировать перевод', pop_copied: '✓ Скопировано в буфер',
    pop_alt_label: 'Варианты',

    ytp_vocab_title: 'Словарь и карточки (YWC)',

    settings_title: 'Настройки',
    tab_interface: '🎨 Внешний вид',
    tab_translation: '🌐 Языки и движки',
    toggle_enabled_label: 'Включить интерактивные субтитры',
    toggle_enabled_hint: 'Отключите, чтобы вернуть нативные субтитры YouTube без выключения YT Word Catcher.',
    ui_lang_label: 'Язык интерфейса',
    theme_label: 'Цветовая схема субтитров',
    theme_classic: 'Классическая янтарная', theme_youtube: 'В стиле YouTube',
    theme_light: 'Светлая бумажная', theme_midnight: 'Полночный неон',
    typography_label: 'Шрифт и размер субтитров',
    bg_opacity_label: 'Прозрачность подложки субтитров',
    bottom_offset_label: 'Отступ субтитров снизу',

    study_lang_label: 'Язык видео и субтитров (изучаемый)',
    native_lang_label: 'Язык перевода (родной)',
    sec_provider: 'Приоритет движков перевода',
    prov_order_hint: 'Используйте ▲ и ▼ для настройки очереди. При сбое автоматически используется следующий сервис.',
    prov_default: 'Основной', prov_up: 'Выше', prov_down: 'Ниже',
    tts_sec: 'Приоритет синтеза речи (TTS)',
    tts_order_hint: 'Используйте ▲▼ для сортировки. При сетевом сбое автоматически включится системный голос.',
    tts_google: 'Google Translate TTS',
    tts_google_hint: 'Естественный диктор высокой чёткости (онлайн).',
    tts_os: 'Системный синтезатор',
    tts_os_hint: 'Встроенный речевой движок устройства (офлайн).',
    deepl_hint_prefix: 'Бесплатные ключи оканчиваются на ', deepl_hint_bold: ':fx',
    deepl_hint_suffix: '. Pro-тариф определяется автоматически.',
    deepl_privacy_note: 'Ключ хранится локально в хранилище браузера/менеджера и отправляется только в DeepL API.',
    deepl_saved_placeholder: 'Сохранён безопасно — вставьте новый ключ для замены',
    btn_clear_key: 'Удалить сохранённый ключ',
    deepl_link: 'Получить бесплатный ключ DeepL API ➔',
    key_connected: 'Подключён ✓', key_needed: 'Нужен ключ',

    prov_google_badge: 'Бесплатно / встроен',
    prov_google_hint: 'Быстрый и стабильный. Поддерживает словарные статьи.',
    prov_edge_badge: 'Бесплатно / встроен',
    prov_edge_hint: 'Движок Microsoft Bing. Отлично разбирает идиомы, фразовые глаголы и сленг.',
    prov_deepl_badge: 'Высокая точность',
    prov_deepl_hint: 'Литературный контекстный перевод. Требуется личный бесплатный ключ.',
    prov_mm_badge: 'Резервная база',
    prov_mm_hint: 'Публичная база переводов (отправляемые фразы попадают в открытую базу MyMemory). Используется как запасной вариант.',

    err_network: 'Сетевое соединение потеряно', err_timeout: 'Превышено время ожидания ответа',
    err_empty: 'Сервис вернул пустой перевод',
    err_unavailable: 'временно пропущен (лимит или нет ключа)',
    err_ms_token: 'Сессионный токен Microsoft истёк',
    err_deepl_key: 'Ключ DeepL API не указан',
    err_deepl_key_invalid: 'Неверный формат ключа DeepL (допустимы только латиница, цифры, дефис и суффикс :fx).',
    err_quota: 'Исчерпан суточный лимит запросов',

    pos_noun: 'существительное', pos_verb: 'глагол', pos_adj: 'прилагательное', pos_adv: 'наречие',
    pos_pron: 'местоимение', pos_prep: 'предлог', pos_conj: 'союз',
    pos_interj: 'междометие', pos_article: 'артикль', pos_num: 'числительное',
    pos_other: 'прочее',

    font_sys: 'Системный (Modern Sans)', font_roboto: 'YouTube (Roboto)',
    font_serif: 'Книжный с засечками (Georgia)', font_mono: 'Моноширинный (Code)',

    vocab_title: 'Сохранённые слова',
    tab_cards: 'Карточки', tab_list: 'Список слов', tab_export: 'Экспорт и бэкап',
    search_placeholder: 'Поиск слова, перевода или контекста...',
    list_no_matches: 'Совпадений не найдено.',
    list_show_more: 'Показать ещё',
    btn_dl_json: '💾 Бэкап (.json)', btn_import_json: '📥 Импорт (.json)',
    import_ok: 'Импортировано', import_skipped: 'пропущено', import_err: 'Некорректный JSON-файл бэкапа.',
    vocab_empty: 'В этой языковой паре пока нет слов. Нажмите на слово в субтитрах и выберите ⭐, чтобы добавить его.',
    card_trans_shown: '(показан перевод)', card_check_hint: '(кликните для проверки)',
    watch_moment: '▶ Смотреть фрагмент в видео ↗',
    card_subhint: 'Клавиши: Пробел — перевернуть, S — озвучить, ← / → — листать (Alt+Shift+Y — вкл/выкл)',
    backup_warning: '⚠️ Локальное хранилище браузера не вечно. Регулярно делайте экспорт в Anki, чтобы случайно не потерять словарь.',
    anki_video_link: '▶ Момент в видео',

    corrupt_toast: '⚠️ Обнаружена резервная копия словаря. Возможно, данные были повреждены. Сделайте экспорт и проверьте резервный ключ: ',
    storage_write_err: '⚠️ Не удалось сохранить изменения (возможно, переполнено хранилище браузера). Сделайте резервную копию.',
    toast_enabled: 'Интерактивные субтитры включены',
    toast_disabled: 'Интерактивные субтитры отключены (возвращены нативные субтитры YouTube)',

    menu_settings: '⚙ Настройки перевода и субтитров',
    menu_vocab: '📒 Словарь и карточки',
    menu_toggle: '🔀 Переключить субтитры (Вкл / Выкл)',

    popup_vocab_short: 'Словарь',
    popup_open_dashboard: 'Словарь и Настройки откроются в отдельной вкладке (вы не на YouTube).',
    popup_reload_needed: 'Обновите вкладку YouTube, чтобы активировать интерактивные субтитры.',
    popup_reload_btn: 'Обновить вкладку YouTube',
    popup_perms_needed: 'Выдайте разрешения для YouTube и сервисов перевода для работы расширения.',
    popup_perms_btn: 'Выдать разрешения',
  };

  // --- src/i18n/es.js ---

  const LOCALE_ES = {
    btn_speak: 'Pronunciar', btn_save: 'Guardar palabra', btn_settings: 'Ajustes',
    btn_close: 'Cerrar', btn_save_cfg: 'Guardar', btn_cancel: 'Cancelar',
    btn_copy: '📋 Copiar', btn_copied: 'Copiado ✓',
    btn_dl_anki: '💾 Mazo Anki (.txt)', btn_dl_all: '📦 Exportar todo (.zip)',
    btn_clear_vocab: '🗑️ Vaciar mazo',
    btn_clear_confirm: '⚠️ ¿Confirmar borrado?',
    btn_delete_word: 'Eliminar esta palabra',
    btn_prev: '← Anterior', btn_flip: '🔄 Voltear tarjeta', btn_next: 'Siguiente →',

    pop_translating: 'Traduciendo...', pop_polling: 'Consultando servicios...',
    pop_failed: 'Traducción no disponible', pop_service: 'Motor', pop_fail_badge: 'Sin conexión',
    pop_copy_hint: 'Haz clic para copiar', pop_copied: '✓ Copiado al portapapeles',
    pop_alt_label: 'Sinónimos',

    ytp_vocab_title: 'Vocabulario y tarjetas (YWC)',

    settings_title: 'Configuración',
    tab_interface: '🎨 Aspecto visual',
    tab_translation: '🌐 Idiomas y motores',
    toggle_enabled_label: 'Activar subtítulos interactivos',
    toggle_enabled_hint: 'Desactívalo para restaurar los subtítulos nativos de YouTube sin desactivar YT Word Catcher.',
    ui_lang_label: 'Idioma de la interfaz',
    theme_label: 'Paleta de subtítulos',
    theme_classic: 'Ámbar clásico', theme_youtube: 'YouTube original',
    theme_light: 'Papel claro', theme_midnight: 'Neón nocturno',
    typography_label: 'Tipografía y tamaño de subtítulos',
    bg_opacity_label: 'Opacidad del fondo de subtítulos',
    bottom_offset_label: 'Margen inferior de subtítulos',

    study_lang_label: 'Idioma del video (Aprendizaje)',
    native_lang_label: 'Idioma de traducción (Nativo)',
    sec_provider: 'Prioridad de motores de traducción',
    prov_order_hint: 'Reorganiza con ▲ y ▼. Si un motor falla, el siguiente responde automáticamente.',
    prov_default: 'Principal', prov_up: 'Subir', prov_down: 'Bajar',
    tts_sec: 'Prioridad de voz (TTS)',
    tts_order_hint: 'Usa ▲▼ para ordenar voces. En caso de fallo se utiliza la voz del sistema.',
    tts_google: 'Google Translate TTS',
    tts_google_hint: 'Pronunciación fluida y natural (en línea).',
    tts_os: 'Voz del sistema',
    tts_os_hint: 'Sintetizador integrado del dispositivo (offline).',
    deepl_hint_prefix: 'Las claves Free terminan en ', deepl_hint_bold: ':fx',
    deepl_hint_suffix: '. Las cuentas Pro se detectan automáticamente.',
    deepl_privacy_note: 'Se guarda localmente en el navegador o gestor de scripts y se envía únicamente a la API de DeepL.',
    deepl_saved_placeholder: 'Guardada de forma segura — pega una clave nueva para reemplazarla',
    btn_clear_key: 'Borrar clave guardada',
    deepl_link: 'Obtener clave gratuita de DeepL ➔',
    key_connected: 'Conectado ✓', key_needed: 'Clave requerida',

    prov_google_badge: 'Gratuito / Integrado',
    prov_google_hint: 'Rápido y fiable. Incluye definiciones léxicas completas.',
    prov_edge_badge: 'Gratuito / Integrado',
    prov_edge_hint: 'Motor Microsoft Bing. Excelente con expresiones coloquiales y modismos.',
    prov_deepl_badge: 'Máxima precisión',
    prov_deepl_hint: 'Traducción literaria contextual superior. Requiere clave personal gratuita.',
    prov_mm_badge: 'Red de respaldo',
    prov_mm_hint: 'Memoria de traducción pública (los textos enviados se añaden a la base pública de MyMemory). Usado como respaldo.',

    err_network: 'Sin conexión a la red', err_timeout: 'Tiempo de espera agotado',
    err_empty: 'Respuesta vacía',
    err_unavailable: 'temporalmente en pausa (límite o sin clave)',
    err_ms_token: 'Sesión de Microsoft caducada',
    err_deepl_key: 'Falta la clave API de DeepL',
    err_deepl_key_invalid: 'Formato de clave DeepL no válido (solo letras ASCII, dígitos, guiones y :fx opcional).',
    err_quota: 'Límite de solicitudes alcanzado',

    pos_noun: 'sustantivo', pos_verb: 'verbo', pos_adj: 'adjetivo', pos_adv: 'adverbio',
    pos_pron: 'pronombre', pos_prep: 'preposición', pos_conj: 'conjunción',
    pos_interj: 'interjección', pos_article: 'artículo', pos_num: 'numeral',
    pos_other: 'otro',

    font_sys: 'Sistema (Modern Sans)', font_roboto: 'Estilo YouTube (Roboto)',
    font_serif: 'Editorial (Georgia)', font_mono: 'Código (Monospace)',

    vocab_title: 'Vocabulario guardado', tab_cards: 'Tarjetas', tab_list: 'Lista', tab_export: 'Exportar y copia',
    search_placeholder: 'Buscar palabra, traducción o contexto...',
    list_no_matches: 'No se encontraron coincidencias.',
    list_show_more: 'Mostrar más',
    btn_dl_json: '💾 Copia (.json)', btn_import_json: '📥 Importar (.json)',
    import_ok: 'Importadas', import_skipped: 'omitidas', import_err: 'Archivo JSON de respaldo no válido.',
    vocab_empty: 'No hay palabras en este par de idiomas. Haz clic en una palabra y pulsa ⭐ para añadirla.',
    card_trans_shown: '(traducción visible)', card_check_hint: '(clic para comprobar)',
    watch_moment: '▶ Ver contexto en el video ↗',
    card_subhint: 'Atajos: Espacio = Voltear, S = Escuchar, ← / → = Navegar (Alt+Shift+Y alterna subtítulos)',
    backup_warning: '⚠️ El almacenamiento del navegador es volátil. Exporta regularmente a Anki para no perder tus datos.',
    anki_video_link: '▶ Momento del video',

    corrupt_toast: '⚠️ Se encontró una copia de respaldo del diccionario. Tus datos pueden estar corruptos. Exporta tus palabras ahora. Clave de respaldo: ',
    storage_write_err: '⚠️ No se pudieron guardar los cambios (el almacenamiento del navegador puede estar lleno). Exporta una copia de seguridad.',
    toast_enabled: 'Subtítulos interactivos activados',
    toast_disabled: 'Subtítulos interactivos desactivados (subtítulos nativos de YouTube restaurados)',

    menu_settings: '⚙ Configuración de subtítulos',
    menu_vocab: '📒 Vocabulario y tarjetas',
    menu_toggle: '🔀 Activar / desactivar subtítulos',

    popup_vocab_short: 'Vocabulario',
    popup_open_dashboard: 'Vocabulario y Ajustes se abrirán en una pestaña dedicada.',
    popup_reload_needed: 'Recarga esta pestaña de YouTube para activar los subtítulos interactivos.',
    popup_reload_btn: 'Recargar pestaña de YouTube',
    popup_perms_needed: 'Concede permisos de sitio para YouTube y traductores para activar la extensión.',
    popup_perms_btn: 'Conceder permisos',
  };

  // --- src/i18n/de.js ---

  const LOCALE_DE = {
    btn_speak: 'Anhören', btn_save: 'Wort merken', btn_settings: 'Einstellungen',
    btn_close: 'Schließen', btn_save_cfg: 'Speichern', btn_cancel: 'Abbrechen',
    btn_copy: '📋 Kopieren', btn_copied: 'Kopiert ✓',
    btn_dl_anki: '💾 Anki-Deck (.txt)', btn_dl_all: '📦 Alle Decks (.zip)',
    btn_clear_vocab: '🗑️ Vokabeln löschen',
    btn_clear_confirm: '⚠️ Löschen bestätigen?',
    btn_delete_word: 'Dieses Wort löschen',
    btn_prev: '← Zurück', btn_flip: '🔄 Umdrehen', btn_next: 'Weiter →',

    pop_translating: 'Übersetzen...', pop_polling: 'Übersetzungsdienste werden abgefragt...',
    pop_failed: 'Übersetzung nicht verfügbar', pop_service: 'Dienst', pop_fail_badge: 'Offline',
    pop_copy_hint: 'Klicken zum Kopieren', pop_copied: '✓ In die Zwischenablage kopiert',
    pop_alt_label: 'Synonyme',

    ytp_vocab_title: 'Wortschatz & Karteikarten (YWC)',

    settings_title: 'Einstellungen',
    tab_interface: '🎨 Erscheinungsbild',
    tab_translation: '🌐 Sprachen & Dienste',
    toggle_enabled_label: 'Interaktive Untertitel aktivieren',
    toggle_enabled_hint: 'Deaktivieren, um die nativen YouTube-Untertitel wiederherzustellen, ohne YT Word Catcher abzuschalten.',
    ui_lang_label: 'Benutzeroberfläche',
    theme_label: 'Untertitel-Farbschema',
    theme_classic: 'Klassisches Bernstein', theme_youtube: 'YouTube Original',
    theme_light: 'Helles Papier', theme_midnight: 'Mitternachts-Neon',
    typography_label: 'Schriftart & Textgröße',
    bg_opacity_label: 'Hintergrund-Deckkraft der Untertitel',
    bottom_offset_label: 'Unterer Abstand der Untertitel',

    study_lang_label: 'Gesprochene Videosprache (Lernen)',
    native_lang_label: 'Übersetzungssprache (Muttersprache)',
    sec_provider: 'Priorität der Übersetzungsdienste',
    prov_order_hint: 'Mit ▲ und ▼ sortieren. Bei Ausfall eines Dienstes springt automatisch der nächste ein.',
    prov_default: 'Standard', prov_up: 'Nach oben', prov_down: 'Nach unten',
    tts_sec: 'Sprachausgabe-Priorität (TTS)',
    tts_order_hint: 'Mit ▲▼ Stimmen sortieren. Bei Offline-Status wird der Systemstandard genutzt.',
    tts_google: 'Google Translate TTS',
    tts_google_hint: 'Natürliche und flüssige Online-Aussprache.',
    tts_os: 'Systemstimme',
    tts_os_hint: 'Lokale Sprachausgabe des Geräts (offline verfügbar).',
    deepl_hint_prefix: 'Kostenlose Schlüssel enden auf ', deepl_hint_bold: ':fx',
    deepl_hint_suffix: '. Pro-Abonnements werden automatisch erkannt.',
    deepl_privacy_note: 'Wird lokal im Browser-/Skriptspeicher gesichert und ausschließlich an die DeepL API gesendet.',
    deepl_saved_placeholder: 'Sicher gespeichert — neuen Schlüssel zum Ersetzen einfügen',
    btn_clear_key: 'Gespeicherten Schlüssel löschen',
    deepl_link: 'Kostenlosen DeepL-Schlüssel anfordern ➔',
    key_connected: 'Verbunden ✓', key_needed: 'Schlüssel fehlt',

    prov_google_badge: 'Kostenlos / Integriert',
    prov_google_hint: 'Präzise und schnell. Liefert vollständige Wörterbucheinträge.',
    prov_edge_badge: 'Kostenlos / Integriert',
    prov_edge_hint: 'Microsoft Bing Engine. Hervorragend bei Redewendungen und Umgangssprache.',
    prov_deepl_badge: 'Höchste Präzision',
    prov_deepl_hint: 'Branchenführende Kontextübersetzung. Erfordert persönlichen Free-Key.',
    prov_mm_badge: 'Ausfallreserve',
    prov_mm_hint: 'Öffentliche Übersetzungsdatenbank (gesendete Texte werden in MyMemorys öffentlicher Datenbank gespeichert). Als Ausfallreserve.',

    err_network: 'Netzwerkverbindung unterbrochen', err_timeout: 'Zeitüberschreitung der Anfrage',
    err_empty: 'Keine Daten empfangen',
    err_unavailable: 'vorübergehend pausiert (Limit oder Key fehlt)',
    err_ms_token: 'Microsoft-Sitzung abgelaufen',
    err_deepl_key: 'DeepL-Schlüssel ist nicht hinterlegt',
    err_deepl_key_invalid: 'Ungültiges DeepL-Schlüsselformat (nur ASCII-Buchstaben, Ziffern, Bindestriche und optional :fx).',
    err_quota: 'Tageskontingent erschöpft',

    pos_noun: 'Substantiv', pos_verb: 'Verb', pos_adj: 'Adjektiv', pos_adv: 'Adverb',
    pos_pron: 'Pronomen', pos_prep: 'Präposition', pos_conj: 'Konjunktion',
    pos_interj: 'Interjektion', pos_article: 'Artikel', pos_num: 'Zahlwort',
    pos_other: 'Sonstige',

    font_sys: 'Systemstandard (Modern Sans)', font_roboto: 'YouTube-Stil (Roboto)',
    font_serif: 'Buchschrift (Georgia)', font_mono: 'Programmierschrift (Monospace)',

    vocab_title: 'Gespeicherter Wortschatz', tab_cards: 'Karteikarten', tab_list: 'Wortliste', tab_export: 'Export & Backup',
    search_placeholder: 'Wort, Übersetzung oder Kontext suchen...',
    list_no_matches: 'Keine passenden Wörter gefunden.',
    list_show_more: 'Mehr anzeigen',
    btn_dl_json: '💾 Backup (.json)', btn_import_json: '📥 Import (.json)',
    import_ok: 'Importiert', import_skipped: 'übersprungen', import_err: 'Ungültige JSON-Backup-Datei.',
    vocab_empty: 'Für dieses Sprachenpaar sind noch keine Vokabeln gespeichert. Klicke auf ein Wort und drücke ⭐.',
    card_trans_shown: '(Übersetzung aufgedeckt)', card_check_hint: '(Klicken zum Aufdecken)',
    watch_moment: '▶ Szene im Video ansehen ↗',
    card_subhint: 'Tasten: Leertaste = Umdrehen, S = Anhören, ← / → = Wechseln (Alt+Shift+Y schaltet um)',
    backup_warning: '⚠️ Browserspeicher kann gelöscht werden. Exportiere dein Deck regelmäßig nach Anki.',
    anki_video_link: '▶ Video-Zeitstempel',

    corrupt_toast: '⚠️ Wörterbuch-Backup gefunden. Deine Daten könnten beschädigt sein. Exportiere jetzt deine Wörter. Backup-Schlüssel: ',
    storage_write_err: '⚠️ Änderungen konnten nicht gespeichert werden (Browserspeicher evtl. voll). Exportiere ein Backup.',
    toast_enabled: 'Interaktive Untertitel aktiviert',
    toast_disabled: 'Interaktive Untertitel deaktiviert (native YouTube-Untertitel aktiv)',

    menu_settings: '⚙ Untertitel & Übersetzung',
    menu_vocab: '📒 Wortschatz & Karteikarten',
    menu_toggle: '🔀 Untertitel umschalten (Ein / Aus)',

    popup_vocab_short: 'Wortschatz',
    popup_open_dashboard: 'Wortschatz und Einstellungen öffnen sich in einem eigenen Tab.',
    popup_reload_needed: 'Lade diesen YouTube-Tab neu, um interaktive Untertitel zu aktivieren.',
    popup_reload_btn: 'YouTube-Tab neu laden',
    popup_perms_needed: 'Erteile Website-Berechtigungen für YouTube und Übersetzer.',
    popup_perms_btn: 'Berechtigungen erteilen',
  };

  // --- src/i18n/fr.js ---

  const LOCALE_FR = {
    btn_speak: 'Écouter', btn_save: 'Enregistrer le mot', btn_settings: 'Paramètres',
    btn_close: 'Fermer', btn_save_cfg: 'Enregistrer', btn_cancel: 'Annuler',
    btn_copy: '📋 Copier', btn_copied: 'Copié ✓',
    btn_dl_anki: '💾 Paquet Anki (.txt)', btn_dl_all: '📦 Tout exporter (.zip)',
    btn_clear_vocab: '🗑️ Vider le lexique',
    btn_clear_confirm: '⚠️ Confirmer la suppression ?',
    btn_delete_word: 'Supprimer ce mot',
    btn_prev: '← Précédent', btn_flip: '🔄 Retourner', btn_next: 'Suivant →',

    pop_translating: 'Traduction en cours...', pop_polling: 'Interrogation des moteurs...',
    pop_failed: 'Traduction indisponible', pop_service: 'Moteur', pop_fail_badge: 'Hors-ligne',
    pop_copy_hint: 'Cliquer pour copier la traduction', pop_copied: '✓ Copié dans le presse-papiers',
    pop_alt_label: 'Synonymes',

    ytp_vocab_title: 'Vocabulaire & Cartes (YWC)',

    settings_title: 'Paramètres',
    tab_interface: '🎨 Apparence',
    tab_translation: '🌐 Langues & Moteurs',
    toggle_enabled_label: 'Activer les sous-titres interactifs',
    toggle_enabled_hint: 'Désactivez pour restaurer les sous-titres natifs de YouTube sans désactiver YT Word Catcher.',
    ui_lang_label: 'Langue de l\'interface',
    theme_label: 'Palette des sous-titres',
    theme_classic: 'Ambre classique', theme_youtube: 'Style YouTube',
    theme_light: 'Papier clair', theme_midnight: 'Néon de minuit',
    typography_label: 'Police & taille des sous-titres',
    bg_opacity_label: 'Opacité du fond des sous-titres',
    bottom_offset_label: 'Décalage inférieur des sous-titres',

    study_lang_label: 'Langue parlée dans la vidéo (Apprentissage)',
    native_lang_label: 'Langue de traduction (Maternelle)',
    sec_provider: 'Ordre de priorité des moteurs',
    prov_order_hint: 'Réorganisez avec ▲ et ▼. En cas d\'erreur, le service suivant prend le relais automatiquement.',
    prov_default: 'Principal', prov_up: 'Monter', prov_down: 'Descendre',
    tts_sec: 'Priorité de synthèse vocale (TTS)',
    tts_order_hint: 'Triez avec ▲▼. Si la voix en ligne échoue, la synthèse système prend le relais.',
    tts_google: 'Google Translate TTS',
    tts_google_hint: 'Prononciation fluide et naturelle (en ligne).',
    tts_os: 'Synthèse vocale système',
    tts_os_hint: 'Moteur vocal natif de l\'appareil (hors-ligne).',
    deepl_hint_prefix: 'Les clés gratuites se terminent par ', deepl_hint_bold: ':fx',
    deepl_hint_suffix: '. Les abonnements Pro sont détectés automatiquement.',
    deepl_privacy_note: 'Stockée localement dans votre navigateur/gestionnaire et envoyée uniquement à l\'API DeepL.',
    deepl_saved_placeholder: 'Enregistrée en sécurité — collez une nouvelle clé pour remplacer',
    btn_clear_key: 'Effacer la clé enregistrée',
    deepl_link: 'Obtenir une clé API DeepL gratuite ➔',
    key_connected: 'Connectée ✓', key_needed: 'Clé requise',

    prov_google_badge: 'Gratuit / Intégré',
    prov_google_hint: 'Rapide et fiable. Fournit les définitions lexicales.',
    prov_edge_badge: 'Gratuit / Intégré',
    prov_edge_hint: 'Moteur Microsoft Bing. Idéal pour les expressions familières et l\'argot.',
    prov_deepl_badge: 'Haute précision',
    prov_deepl_hint: 'Traduction littéraire et contextuelle de pointe. Nécessite une clé gratuite.',
    prov_mm_badge: 'File de secours',
    prov_mm_hint: 'Mémoire de traduction publique (les textes envoyés sont ajoutés à la base publique de MyMemory). Utilisée en secours.',

    err_network: 'Connexion réseau perdue', err_timeout: 'Délai d\'attente dépassé',
    err_empty: 'Aucune traduction reçue',
    err_unavailable: 'temporairement suspendu (quota ou clé absente)',
    err_ms_token: 'Jeton de session Microsoft expiré',
    err_deepl_key: 'Clé API DeepL manquante',
    err_deepl_key_invalid: 'Format de clé DeepL invalide (lettres ASCII, chiffres, tirets et :fx facultatif uniquement).',
    err_quota: 'Quota quotidien atteint',

    pos_noun: 'nom', pos_verb: 'verbe', pos_adj: 'adjectif', pos_adv: 'adverbe',
    pos_pron: 'pronom', pos_prep: 'préposition', pos_conj: 'conjonction',
    pos_interj: 'interjection', pos_article: 'article', pos_num: 'numéral',
    pos_other: 'autre',

    font_sys: 'Système (Modern Sans)', font_roboto: 'YouTube (Roboto)',
    font_serif: 'Livre (Georgia)', font_mono: 'Développeur (Monospace)',

    vocab_title: 'Vocabulaire enregistré', tab_cards: 'Cartes', tab_list: 'Liste', tab_export: 'Export & Sauvegarde',
    search_placeholder: 'Rechercher un mot, une traduction ou un contexte...',
    list_no_matches: 'Aucun mot correspondant.',
    list_show_more: 'Afficher plus',
    btn_dl_json: '💾 Sauvegarde (.json)', btn_import_json: '📥 Importer (.json)',
    import_ok: 'Importés', import_skipped: 'ignorés', import_err: 'Fichier de sauvegarde JSON invalide.',
    vocab_empty: 'Aucun mot dans cette paire de langues. Cliquez sur un mot dans les sous-titres et appuyez sur ⭐.',
    card_trans_shown: '(traduction visible)', card_check_hint: '(cliquer pour vérifier)',
    watch_moment: '▶ Revoir la scène en vidéo ↗',
    card_subhint: 'Raccourcis : Espace = Retourner, S = Écouter, ← / → = Parcourir (Alt+Shift+Y active/désactive)',
    backup_warning: '⚠️ Le stockage local du navigateur est éphémère. Exportez régulièrement vers Anki.',
    anki_video_link: '▶ Moment de la vidéo',

    corrupt_toast: '⚠️ Une sauvegarde du dictionnaire a été trouvée. Vos données pourraient être corrompues. Exportez vos mots maintenant. Clé de sauvegarde : ',
    storage_write_err: '⚠️ Impossible d\'enregistrer les modifications (stockage navigateur peut-être plein). Exportez une sauvegarde.',
    toast_enabled: 'Sous-titres interactifs activés',
    toast_disabled: 'Sous-titres interactifs désactivés (sous-titres natifs YouTube restaurés)',

    menu_settings: '⚙ Paramètres de traduction',
    menu_vocab: '📒 Vocabulaire & Cartes',
    menu_toggle: '🔀 Activer / désactiver les sous-titres',

    popup_vocab_short: 'Vocabulaire',
    popup_open_dashboard: 'Le Vocabulaire et les Paramètres s\'ouvrent dans un onglet dédié.',
    popup_reload_needed: 'Rechargez cet onglet YouTube pour activer les sous-titres interactifs.',
    popup_reload_btn: 'Recharger l\'onglet YouTube',
    popup_perms_needed: 'Accordez les autorisations pour YouTube et les services de traduction.',
    popup_perms_btn: 'Accorder les autorisations',
  };

  // --- src/i18n/i18n.js ---

  class I18n {
    static currentLang = 'en';

    static locales = {
      en: LOCALE_EN,
      ru: LOCALE_RU,
      es: LOCALE_ES,
      de: LOCALE_DE,
      fr: LOCALE_FR,
    };

    static init(lang) {
      if (lang && Object.hasOwn(this.locales, lang)) {
        this.currentLang = lang;
      } else {
        const sys = (typeof navigator !== 'undefined' ? (navigator.language || 'en') : 'en').slice(0, 2).toLowerCase();
        this.currentLang = Object.hasOwn(this.locales, sys) ? sys : 'en';
      }
    }

    static t(key) {
      const dict = Object.hasOwn(this.locales, this.currentLang) ? this.locales[this.currentLang] : this.locales.en;
      if (Object.hasOwn(dict, key)) return dict[key];
      if (Object.hasOwn(this.locales.en, key)) return this.locales.en[key];
      return key;
    }
  }

  // --- src/services/http-client.js ---

  class HttpError extends Error {
    constructor(code, message, status = null) {
      super(message || code);
      this.name = 'HttpError';
      this.code = code; // 'aborted' | 'timeout' | 'network' | 'http'
      this.status = status;
    }
  }

  class HttpClient {
    constructor(transport) {
      if (typeof transport !== 'function') {
        throw new Error('HttpClient requires a transport function');
      }
      this._transport = transport;
    }

    request(options, signal = null) {
      if (signal && signal.aborted) {
        return Promise.reject(new HttpError('aborted', 'Request aborted'));
      }

      return new Promise((resolve, reject) => {
        let settled = false;
        let handle = null;

        const cleanup = () => {
          if (signal && onAbort) {
            signal.removeEventListener('abort', onAbort);
          }
        };

        const finish = (fn, val) => {
          if (settled) return;
          settled = true;
          cleanup();
          fn(val);
        };

        const onAbort = () => {
          try { handle?.abort?.(); } catch {}
          finish(reject, new HttpError('aborted', 'Request aborted'));
        };

        if (signal) {
          signal.addEventListener('abort', onAbort, { once: true });
        }

        try {
          handle = this._transport({
            timeout: 5000,
            ...options,
            // Never forward browser cookies to external translation/TTS endpoints.
            anonymous: true,
            onload: res => {
              if (res.status >= 200 && res.status < 300) {
                finish(resolve, res);
              } else {
                finish(reject, new HttpError('http', `HTTP ${res.status}`, res.status));
              }
            },
            onerror: () => finish(reject, new HttpError('network', 'Network error')),
            ontimeout: () => finish(reject, new HttpError('timeout', 'Request timed out')),
            onabort: () => finish(reject, new HttpError('aborted', 'Request aborted')),
          });
        } catch (err) {
          finish(reject, new HttpError('network', err?.message || 'Network error'));
        }
      });
    }
  }

  // --- src/domain/schema.js ---

  function readTimestamp(raw) {
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function isPlainObject(v) {
    return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  }

  function isValidDeepLKey(val) {
    return typeof val === 'string' && val.length > 0 && val.length <= 200 && DEEPL_KEY_RE.test(val);
  }

  function isConfiguredDeepLKey(val) {
    return val === DEEPL_STORED_SENTINEL || isValidDeepLKey(val);
  }

  function isValidWord(x) {
    return Boolean(x) && typeof x === 'object' && typeof x.w === 'string' && x.w.trim() !== '';
  }

  function pairKey(cfg) {
    return `${cfg.studyLang}-${cfg.nativeLang}`;
  }

  function studyLangFromPair(pair) {
    return String(pair || '').split('-')[0] || 'en';
  }

  function normalizeWordText(word) {
    return String(word || '').normalize('NFC').trim();
  }

  function normalizeWordKey(word, lang) {
    const text = normalizeWordText(word);
    if (!text) return '';
    try {
      return text.toLocaleLowerCase(lang || 'en');
    } catch {
      return text.toLowerCase();
    }
  }

  function buildProviderOrder(primary) {
    const def = [...DEFAULT_CONFIG.providerOrder];
    if (typeof primary === 'string' && def.includes(primary)) {
      return [primary, ...def.filter(id => id !== primary)];
    }
    return def;
  }

  function resolveProviderOrder(cfg) {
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

  function sanitizeTtsOrder(arr) {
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

  function applyLegacyConfigFields(rawStored) {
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

  function convertLegacyV5Config(legacy) {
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

  function detectInitialLanguages(browserLang) {
    const sys = String(browserLang || 'en').slice(0, 2).toLowerCase();
    const uiLang = UI_LANGS.includes(sys) ? sys : 'en';
    const nativeLang = Object.hasOwn(LANGUAGES, sys) ? sys : 'en';
    const studyLang = nativeLang === 'en' ? 'es' : 'en';
    return { uiLang, nativeLang, studyLang };
  }

  function sanitizeConfig(input) {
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

  function sanitizeWordEntry(entry, { parseSafeUrl, defaultDate = '' } = {}) {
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

  function sanitizeWordsMap(rawMap, { parseSafeUrl, defaultDate = '' } = {}) {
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

  function stripConfigSecrets(cfg) {
    const { deeplKey: _omit, ...publicCfg } = cfg;
    return publicCfg;
  }

  // --- src/services/providers.js ---

  function parseProviderJson(text, expectArray, errMsg) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error(errMsg);
    }
    if (expectArray ? !Array.isArray(parsed) : !isPlainObject(parsed)) {
      throw new Error(errMsg);
    }
    return parsed;
  }

  class TranslationProvider {
    constructor(id, name, badgeKey, hintKey, needKey = false) {
      this.id = id;
      this.name = name;
      this.badgeKey = badgeKey;
      this.hintKey = hintKey;
      this.needKey = needKey;
      this.cooldownUntil = 0;
    }

    isAvailable(cfg) {
      if (this.needKey && !isConfiguredDeepLKey(cfg.deeplKey)) return false;
      return Date.now() >= this.cooldownUntil;
    }

    setCooldown(ms) { this.cooldownUntil = Date.now() + ms; }
    resetCooldown() { this.cooldownUntil = 0; }
    async translate() { throw new Error('Method translate() must be implemented'); }
  }

  class GoogleProvider extends TranslationProvider {
    constructor(http, t = key => I18n.t(key)) {
      const m = PROVIDER_META.google;
      super(m.id, m.name, m.badgeKey, m.hintKey, m.needKey);
      this.http = http;
      this.t = t;
    }

    async translate(text, cfg, signal) {
      const sl = encodeURIComponent(getProviderLang(cfg.studyLang, 'google', 'source'));
      const tl = encodeURIComponent(getProviderLang(cfg.nativeLang, 'google', 'target'));
      const res = await this.http.request({
        method: 'GET',
        url: `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${tl}&dt=t&dt=bd&dt=at&dt=rm&dj=1&q=${encodeURIComponent(text)}`,
      }, signal);
      const data = parseProviderJson(res.responseText, false, this.t('err_empty'));
      const sentences = Array.isArray(data.sentences) ? data.sentences : [];
      const main = sentences.map(s => s?.trans || '').join('').trim();
      const translitSrc = sentences.map(s => String(s?.src_translit || '').trim()).filter(Boolean).join(' ');
      const alts = [];
      (Array.isArray(data.alternative_translations) ? data.alternative_translations : []).forEach(a => {
        (Array.isArray(a?.alternative) ? a.alternative : []).forEach(x => {
          const w = String((x && x.word) || '').trim();
          if (w) alts.push(w);
        });
      });
      const mainLc = main.toLowerCase();
      const altList = [...new Set(alts)].filter(w => w.toLowerCase() !== mainLc).slice(0, 5);
      return {
        main,
        dict: (Array.isArray(data.dict) ? data.dict : []).slice(0, 3).map(x => ({
          pos: x?.pos,
          terms: (Array.isArray(x?.terms) ? x.terms : []).slice(0, 5),
        })),
        translitSrc,
        alts: altList,
      };
    }
  }

  class EdgeProvider extends TranslationProvider {
    constructor(http, t) {
      const m = PROVIDER_META.edge;
      super(m.id, m.name, m.badgeKey, m.hintKey, m.needKey);
      this.http = http;
      this.t = t;
      this.token = { val: '', exp: 0 };
    }

    async _fetchToken(signal) {
      const authRes = await this.http.request({ method: 'GET', url: 'https://edge.microsoft.com/translate/auth' }, signal);
      const auth = String(authRes.responseText || '').trim();
      // Reject empty, whitespace/CRLF-bearing, or HTML error responses before caching as a Bearer token.
      if (!auth || auth.length > 4096 || !/^[A-Za-z0-9._~+/=-]+$/.test(auth)) {
        throw new Error(this.t('err_ms_token'));
      }
      this.token = { val: auth, exp: Date.now() + 8 * 60 * 1000 };
      return auth;
    }

    async translate(text, cfg, signal) {
      const from = encodeURIComponent(getProviderLang(cfg.studyLang, 'edge', 'source'));
      const to = encodeURIComponent(getProviderLang(cfg.nativeLang, 'edge', 'target'));
      const url = `https://api-edge.cognitive.microsofttranslator.com/translate?api-version=3.0&from=${from}&to=${to}`;
      const body = JSON.stringify([{ Text: text }]);

      let usedCached = Boolean(this.token.val) && Date.now() <= this.token.exp;
      if (!usedCached) {
        await this._fetchToken(signal);
      }

      const doRequest = () => this.http.request({
        method: 'POST',
        url,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.token.val}` },
        data: body,
      }, signal);

      let res;
      try {
        res = await doRequest();
      } catch (err) {
        const isAuthErr = Boolean(err && (err.status === 400 || err.status === 401 || err.status === 403));
        if (isAuthErr) {
          this.token = { val: '', exp: 0 };
          // Retry once with a fresh token if the failure happened on a previously cached token.
          if (usedCached && (err.status === 401 || err.status === 403)) {
            await this._fetchToken(signal);
            try {
              res = await doRequest();
            } catch (retryErr) {
              if (retryErr && (retryErr.status === 400 || retryErr.status === 401 || retryErr.status === 403)) {
                this.token = { val: '', exp: 0 };
              }
              throw retryErr;
            }
          } else {
            throw err;
          }
        } else {
          throw err;
        }
      }
      const data = parseProviderJson(res.responseText, true, this.t('err_empty'));
      return { main: (data[0]?.translations?.[0]?.text || '').trim(), dict: [], translitSrc: '', alts: [] };
    }
  }

  class DeepLProvider extends TranslationProvider {
    constructor(http, t) {
      const m = PROVIDER_META.deepl;
      super(m.id, m.name, m.badgeKey, m.hintKey, m.needKey);
      this.http = http;
      this.t = t;
    }

    async translate(text, cfg, signal) {
      const key = String(cfg.deeplKey || '').trim();
      const useStoredKey = key === DEEPL_STORED_SENTINEL;
      if (!useStoredKey && !isValidDeepLKey(key)) throw new Error(this.t('err_deepl_key'));
      const isFreeKey = !useStoredKey && key.endsWith(':fx');
      const apiUrl = (useStoredKey || isFreeKey)
        ? 'https://api-free.deepl.com/v2/translate'
        : 'https://api.deepl.com/v2/translate';
      const targetLang = getProviderLang(cfg.nativeLang, 'deepl', 'target');
      const sourceLang = getProviderLang(cfg.studyLang, 'deepl', 'source');
      const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
      if (!useStoredKey) headers.Authorization = `DeepL-Auth-Key ${key}`;
      const res = await this.http.request({
        method: 'POST',
        url: apiUrl,
        headers,
        useStoredDeepLKey: useStoredKey,
        data: `text=${encodeURIComponent(text)}&source_lang=${encodeURIComponent(sourceLang)}&target_lang=${encodeURIComponent(targetLang)}`,
      }, signal);
      const data = parseProviderJson(res.responseText, false, this.t('err_empty'));
      return { main: (data.translations?.[0]?.text || '').trim(), dict: [], translitSrc: '', alts: [] };
    }
  }

  class MyMemoryProvider extends TranslationProvider {
    constructor(http, t) {
      const m = PROVIDER_META.mymemory;
      super(m.id, m.name, m.badgeKey, m.hintKey, m.needKey);
      this.http = http;
      this.t = t;
    }

    async translate(text, cfg, signal) {
      const sl = encodeURIComponent(getProviderLang(cfg.studyLang, 'mymemory', 'source'));
      const tl = encodeURIComponent(getProviderLang(cfg.nativeLang, 'mymemory', 'target'));
      const res = await this.http.request({
        method: 'GET',
        url: `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${sl}|${tl}`,
      }, signal);
      const data = parseProviderJson(res.responseText, false, this.t('err_empty'));
      // MyMemory may return HTTP 200 with a non-200 numeric or string responseStatus on errors.
      if (data.responseStatus !== undefined && data.responseStatus !== null && Number(data.responseStatus) !== 200) {
        throw new Error(data.responseDetails || this.t('err_empty'));
      }
      const out = String(data.responseData?.translatedText || '').trim();
      if (data.quotaFinished || /MYMEMORY WARNING/i.test(out)) throw new Error(this.t('err_quota'));
      return { main: out, dict: [], translitSrc: '', alts: [] };
    }
  }

  class TranslationManager {
    constructor(httpClient, t = key => I18n.t(key)) {
      this.http = httpClient;
      this.t = t;
      this.providers = {
        google: new GoogleProvider(this.http, this.t),
        edge: new EdgeProvider(this.http, this.t),
        deepl: new DeepLProvider(this.http, this.t),
        mymemory: new MyMemoryProvider(this.http, this.t),
      };
      this.defaultOrder = [...PROVIDER_IDS];
    }

    getProvider(id) {
      return Object.hasOwn(this.providers, id) ? this.providers[id] : this.providers.google;
    }

    resetProviderCooldown(id) {
      if (Object.hasOwn(this.providers, id)) {
        this.providers[id].resetCooldown();
      }
    }

    resetAllCooldowns() {
      Object.values(this.providers).forEach(p => p.resetCooldown());
    }

    resolveOrder(cfg) {
      return resolveProviderOrder(cfg);
    }

    _formatError(err) {
      if (err instanceof HttpError) {
        if (err.code === 'timeout') return this.t('err_timeout');
        if (err.code === 'http' && err.status) return `${this.t('err_network')} (HTTP ${err.status})`;
        return this.t('err_network');
      }
      if (err instanceof SyntaxError || err instanceof TypeError) {
        return this.t('err_empty');
      }
      return (err && err.message) || this.t('err_network');
    }

    async translate(text, cfg, { onProgress = null, signal = null } = {}) {
      const queue = this.resolveOrder(cfg).map(id => this.providers[id]);
      const errors = [];

      for (const provider of queue) {
        if (signal && signal.aborted) {
          throw new HttpError('aborted', 'Request aborted');
        }
        if (!provider.isAvailable(cfg)) {
          errors.push(`${provider.name}: ${this.t('err_unavailable')}`);
          continue;
        }
        if (onProgress) onProgress(provider);
        try {
          const res = await provider.translate(text, cfg, signal);
          if (signal && signal.aborted) {
            throw new HttpError('aborted', 'Request aborted');
          }
          if (!res.main) throw new Error(this.t('err_empty'));
          provider.resetCooldown();
          return { ...res, providerId: provider.id, providerName: provider.name };
        } catch (err) {
          if ((signal && signal.aborted) || (err instanceof HttpError && err.code === 'aborted')) {
            throw new HttpError('aborted', 'Request aborted');
          }
          const pause = [403, 429, 456].includes(err?.status || 0) ? 30000 : 10000;
          provider.setCooldown(pause);
          errors.push(`${provider.name}: ${this._formatError(err)}`);
        }
      }

      throw new Error(errors.join('\n'));
    }
  }

  // --- src/services/tts-service.js ---

  class TtsService {
    constructor(httpClient) {
      this.http = httpClient;
      this.cache = new Map();
      this.CACHE_MAX = 30;
      this.currentAudio = null;
      this.activeReqId = 0;
      this._fetchAc = null;
      this._osDelayTimer = null;
      this._revokeTimers = new Set();
      // Pluggable strategy table keyed by engine id (matches TTS_ENGINES).
      this.engines = {
        google: (clean, lang, ctx) => this._speakGoogle(clean, lang, ctx),
        os: (clean, lang, ctx) => this._speakOsWithFallback(clean, lang, ctx),
      };
    }

    stop() {
      this.activeReqId++;
      if (this._osDelayTimer) {
        clearTimeout(this._osDelayTimer);
        this._osDelayTimer = null;
      }
      if (this._fetchAc) {
        this._fetchAc.abort();
        this._fetchAc = null;
      }
      if (this.currentAudio) {
        try { this.currentAudio.pause(); } catch {}
        this.currentAudio = null;
      }
      let cancelledOs = false;
      try {
        if (typeof speechSynthesis !== 'undefined') {
          const active = speechSynthesis.speaking === undefined
            ? true
            : Boolean(speechSynthesis.speaking || speechSynthesis.pending);
          if (active) {
            speechSynthesis.cancel();
            cancelledOs = Boolean(speechSynthesis.speaking || speechSynthesis.pending);
          }
        }
      } catch {}
      return cancelledOs;
    }

    clearCache() {
      this.stop();
      for (const timer of this._revokeTimers) {
        clearTimeout(timer);
      }
      this._revokeTimers.clear();
      for (const url of this.cache.values()) {
        if (url) {
          try { URL.revokeObjectURL(url); } catch {}
        }
      }
      this.cache.clear();
    }

    _scheduleRevoke(url) {
      if (!url) return;
      const timer = setTimeout(() => {
        this._revokeTimers.delete(timer);
        try { URL.revokeObjectURL(url); } catch {}
      }, 5000);
      this._revokeTimers.add(timer);
    }

    async _speakGoogle(clean, lang, { key, reqId, signal }) {
      if (this.cache.has(key)) {
        return await this.playUrl(this.cache.get(key), reqId);
      }
      if (clean.length > 200) return false;
      try {
        const buf = await this.fetchGoogleTts(clean, lang, signal);
        if (reqId !== this.activeReqId) return true;
        const url = URL.createObjectURL(new Blob([buf], { type: 'audio/mpeg' }));
        this.remember(key, url);
        return await this.playUrl(url, reqId);
      } catch {
        return false;
      }
    }

    async _speakOsWithFallback(clean, lang, { key, reqId, signal, cancelledOs, remainingIds }) {
      // Avoid Chromium's synchronous cancel() + speak() utterance drop bug when
      // an active OS utterance was just cancelled.
      if (cancelledOs) {
        await new Promise(resolve => {
          this._osDelayTimer = setTimeout(() => {
            this._osDelayTimer = null;
            resolve();
          }, 25);
        });
        if (reqId !== this.activeReqId) return true;
      }

      const triggerFallback = () => {
        if (reqId !== this.activeReqId || !remainingIds.length) return;
        const fbAc = new AbortController();
        this._fetchAc = fbAc;
        (async () => {
          try {
            for (const nextId of remainingIds) {
              if (reqId !== this.activeReqId) return;
              const nextEngine = Object.hasOwn(this.engines, nextId) ? this.engines[nextId] : null;
              if (!nextEngine) continue;
              const ok = await nextEngine(clean, lang, {
                key, reqId, signal: fbAc.signal, cancelledOs: false, remainingIds: [],
              });
              if (ok || reqId !== this.activeReqId) return;
            }
          } finally {
            if (this._fetchAc === fbAc) this._fetchAc = null;
          }
        })().catch(() => {});
      };

      return this.speakOs(clean, lang, { onAsyncError: triggerFallback });
    }

    async speak(text, lang, order) {
      const clean = String(text || '').trim();
      if (!clean) return;
      const cancelledOs = this.stop();
      const key = `${lang}|${clean}`;
      const seq = Array.isArray(order) && order.length ? order : TTS_ENGINE_IDS;
      const reqId = ++this.activeReqId;
      const ac = new AbortController();
      this._fetchAc = ac;

      try {
        for (let i = 0; i < seq.length; i++) {
          const id = seq[i];
          if (reqId !== this.activeReqId) return;
          const engine = Object.hasOwn(this.engines, id) ? this.engines[id] : null;
          if (!engine) continue;
          const ok = await engine(clean, lang, {
            key,
            reqId,
            signal: ac.signal,
            cancelledOs,
            remainingIds: seq.slice(i + 1),
          });
          if (ok || reqId !== this.activeReqId) return;
        }
        if (reqId === this.activeReqId && !seq.includes('os')) {
          this.speakOs(clean, lang);
        }
      } finally {
        if (this._fetchAc === ac) this._fetchAc = null;
      }
    }

    remember(key, url) {
      if (this.cache.has(key)) {
        const oldUrl = this.cache.get(key);
        this._scheduleRevoke(oldUrl);
      }
      if (this.cache.size >= this.CACHE_MAX) {
        const oldestKey = this.cache.keys().next().value;
        const oldestUrl = this.cache.get(oldestKey);
        this.cache.delete(oldestKey);
        this._scheduleRevoke(oldestUrl);
      }
      this.cache.set(key, url);
    }

    async fetchGoogleTts(text, lang, signal = null) {
      const ttsLang = getProviderLang(lang, 'googleTts', 'source');
      const res = await this.http.request({
        method: 'GET',
        url: `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(ttsLang)}&q=${encodeURIComponent(text)}`,
        headers: { 'Referer': 'https://translate.google.com/' },
        responseType: 'arraybuffer',
        timeout: 5000,
      }, signal);
      // Verify MP3 magic bytes (ID3 header or MPEG frame sync) instead of trusting Content-Type.
      const isMp3 = res.response && res.response.byteLength > 128 && (() => {
        const b = new Uint8Array(res.response, 0, 3);
        return (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xFF && (b[1] & 0xE0) === 0xE0);
      })();
      if (!isMp3) throw new Error(`TTS invalid payload (status ${res.status})`);
      return res.response;
    }

    playUrl(url, reqId) {
      return new Promise(resolve => {
        if (reqId !== this.activeReqId) { resolve(false); return; }
        const audio = new Audio(url);
        this.currentAudio = audio;

        let settled = false;
        const done = ok => {
          if (settled) return;
          settled = true;
          audio.onerror = null;
          if (!ok && this.currentAudio === audio) this.currentAudio = null;
          resolve(ok && reqId === this.activeReqId);
        };

        audio.onended = () => {
          if (this.currentAudio === audio) this.currentAudio = null;
        };
        audio.onerror = () => done(false);
        audio.play().then(() => done(true)).catch(() => done(false));
      });
    }

    speakOs(text, lang, { onAsyncError = null } = {}) {
      try {
        if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') {
          return false;
        }
        const u = new SpeechSynthesisUtterance(text);
        const data = Object.hasOwn(LANGUAGES, lang) ? LANGUAGES[lang] : null;
        u.lang = data ? data.tts : lang;
        if (typeof onAsyncError === 'function') {
          let started = false;
          let errored = false;
          u.onstart = () => { started = true; };
          u.onerror = ev => {
            if (started || errored) return;
            const code = ev?.error || '';
            if (code === 'canceled' || code === 'interrupted') return;
            errored = true;
            onAsyncError();
          };
        }
        speechSynthesis.speak(u);
        return true;
      } catch (e) {
        console.warn('[YWC] Native speech error:', e);
        return false;
      }
    }
  }

  // --- src/utils/dom.js ---

  const YOUTUBE_VIDEO_HOSTS = new Set([
    'youtu.be',
    'youtube.com',
    'www.youtube.com',
    'm.youtube.com',
  ]);

  const CJK_GAP_RE = /([\p{Script_Extensions=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}\u3001-\u303F\uFF01-\uFF60])\s+([\p{Script_Extensions=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}\u3001-\u303F\uFF01-\uFF60])/gu;
  const WORD_CHAR_RE = /[\p{L}\p{N}\p{M}]/u;
  const HAS_WORD_CHAR_RE = /\p{L}|\p{N}/u;

  class DOM {
    static el(tag, cls, text) {
      const node = document.createElement(tag);
      if (cls) node.className = cls;
      if (text != null) node.textContent = text;
      return node;
    }

    static icons = {
      book: 'M21 5c-1.11-.35-2.33-.5-3.5-.5-1.95 0-4.05.4-5.5 1.5-1.45-1.1-3.55-1.5-5.5-1.5S2.45 4.9 1 6v14.65c0 .25.25.5.5.5.1 0 .15-.05.25-.05C3.1 20.45 5.05 20 6.5 20c1.95 0 4.05.4 5.5 1.5 1.35-.85 3.8-1.5 5.5-1.5 1.65 0 3.35.3 4.75 1.05.1.05.15.05.25.05.25 0 .5-.25.5-.5V6c-.6-.45-1.25-.75-2-1zm0 13.5c-1.1-.35-2.3-.5-3.5-.5-1.7 0-4.15.65-5.5 1.5V8c1.35-.85 3.8-1.5 5.5-1.5 1.2 0 2.4.15 3.5.5v11.5z',
    };

    static svg(paths, viewBox = '0 0 24 24', size = 26) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', viewBox);
      svg.setAttribute('width', String(size));
      svg.setAttribute('height', String(size));
      svg.style.width = `${size}px`;
      svg.style.height = `${size}px`;
      svg.style.display = 'block';
      const pathList = Array.isArray(paths) ? paths : [paths];
      pathList.forEach(d => {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', d);
        path.setAttribute('fill', 'currentColor');
        svg.appendChild(path);
      });
      return svg;
    }

    static escapeRegex(str) {
      return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    static escapeHtml(str) {
      const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
      return String(str || '').replace(/[&<>"']/g, m => map[m]);
    }

    static parseSafeHttpUrl(raw) {
      if (typeof raw !== 'string') return '';
      const cleaned = raw.replace(/[\t\r\n]+/g, '').trim();
      if (!cleaned) return '';
      try {
        const parsed = new URL(cleaned);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          return parsed.href;
        }
      } catch {}
      return '';
    }

    static parseSafeVideoUrl(raw) {
      const safe = this.parseSafeHttpUrl(raw);
      if (!safe) return '';
      try {
        const parsed = new URL(safe);
        if (parsed.protocol === 'https:' && YOUTUBE_VIDEO_HOSTS.has(parsed.hostname.toLowerCase())) {
          return parsed.href;
        }
      } catch {}
      return '';
    }

    static _stripSpeakerMarkers(text) {
      return String(text || '').replace(/\s*>{2,}\s*/g, ' ');
    }

    static _collapseCjkSpaces(text) {
      let out = text;
      let prev;
      do {
        prev = out;
        out = out.replace(CJK_GAP_RE, '$1$2');
      } while (out !== prev);
      return out;
    }

    static cleanCaptionLine(text, lang) {
      let out = this._stripSpeakerMarkers(text).replace(/\s+/g, ' ').trim();
      if (out && isNoSpaceLang(lang)) {
        // Collapse artificial spaces introduced across caption line breaks or segments between CJK glyphs.
        out = this._collapseCjkSpaces(out);
      }
      return out;
    }

    static normalizeQuery(text, lang) {
      return this.cleanCaptionLine(text, lang);
    }

    static hasWordChar(text) {
      return HAS_WORD_CHAR_RE.test(String(text || ''));
    }

    static joinLines(lines, lang) {
      const sep = isNoSpaceLang(lang) ? '' : ' ';
      return (Array.isArray(lines) ? lines : []).filter(Boolean).join(sep).trim();
    }

    // Cache Intl.Segmenter instances per CJK language to avoid repeated allocation.
    static _segmenters = new Map();

    static _tokenizeLatin(text) {
      const re = /[\p{L}\p{N}\p{M}]+(?:['’\-][\p{L}\p{N}\p{M}]+)*|[^\p{L}\p{N}\p{M}]+/gu;
      return Array.from(text.matchAll(re)).map(m => m[0]);
    }

    static tokenize(text, lang) {
      const cjkLangs = ['ja', 'zh', 'ko'];
      if (cjkLangs.includes(lang) && typeof Intl !== 'undefined' && Intl.Segmenter) {
        let seg = this._segmenters.get(lang);
        if (!seg) {
          try {
            seg = new Intl.Segmenter(lang, { granularity: 'word' });
            this._segmenters.set(lang, seg);
          } catch {
            return this._tokenizeLatin(text);
          }
        }
        try {
          return Array.from(seg.segment(text)).map(s => s.segment);
        } catch {
          return this._tokenizeLatin(text);
        }
      }
      return this._tokenizeLatin(text);
    }

    static snapSelectionToTokens(box, sel) {
      try {
        if (!sel || sel.rangeCount === 0) return false;
        const range = sel.getRangeAt(0);
        if (range.collapsed) return false;
        const inside = n => Boolean(n) && (n === box || box.contains(n));
        const startInside = inside(range.startContainer);
        const endInside = inside(range.endContainer);
        if (!startInside && !endInside) return false;

        const children = box.childNodes;
        const len = children.length;

        const tokenIndex = node => {
          let cur = node;
          while (cur && cur.parentNode !== box) cur = cur.parentNode;
          if (!cur) return -1;
          for (let i = 0; i < len; i++) {
            if (children[i] === cur) return i;
          }
          return -1;
        };

        const edge = (node, offset, isStart) => {
          if (node === box) return Math.min(offset, len);
          const t = tokenIndex(node);
          if (t < 0) return isStart ? 0 : len;
          const atStart = offset === 0;
          const isText = node.nodeType === 3;
          const nodeLen = isText
            ? (typeof node.data === 'string' ? node.data.length : String(node.textContent || '').length)
            : (node.childNodes ? node.childNodes.length : 0);
          const atEnd = offset >= nodeLen;
          if (isStart) return atEnd ? t + 1 : t;
          return atStart ? t : t + 1;
        };

        const isWordNode = n => Boolean(n && n.nodeType === 1 && n.classList && n.classList.contains('ywc-w'));
        const minIdx = len > 0 && children[0].classList && children[0].classList.contains('ywc-hl-layer') ? 1 : 0;
        let s = startInside ? Math.max(minIdx, edge(range.startContainer, range.startOffset, true)) : minIdx;
        let e = endInside ? Math.min(len, edge(range.endContainer, range.endOffset, false)) : len;
        while (s < e && !isWordNode(children[s])) s++;
        while (e > s && !isWordNode(children[e - 1])) e--;
        if (s >= e) return false;
        sel.setBaseAndExtent(box, s, box, e);
        return true;
      } catch {
        return false;
      }
    }

    static _toLowerLocale(str, lang) {
      try {
        return str.toLocaleLowerCase(lang || 'en');
      } catch {
        return str.toLowerCase();
      }
    }

    static _findHighlightSegments(text, word, lang = '') {
      if (!text) return [];
      const src = String(text).normalize('NFC');
      const rawWord = String(word || '').normalize('NFC').trim();
      if (!rawWord) return [{ text: src, match: false }];

      const wordCps = Array.from(rawWord);
      const spaced = !isNoSpaceLang(lang);
      const needLeftBoundary = spaced && WORD_CHAR_RE.test(wordCps[0]);
      const needRightBoundary = spaced && WORD_CHAR_RE.test(wordCps[wordCps.length - 1]);

      const prevCodePoint = i => {
        if (i <= 0) return '';
        const code = src.charCodeAt(i - 1);
        if (code >= 0xDC00 && code <= 0xDFFF && i >= 2) return src.slice(i - 2, i);
        return src[i - 1];
      };
      const nextCodePoint = i => {
        if (i >= src.length) return '';
        const code = src.charCodeAt(i);
        if (code >= 0xD800 && code <= 0xDBFF && i + 1 < src.length) return src.slice(i, i + 2);
        return src[i];
      };
      const isBoundaryOk = (idx, end) => {
        if (needLeftBoundary) {
          const left = prevCodePoint(idx);
          if (left && WORD_CHAR_RE.test(left)) return false;
        }
        if (needRightBoundary) {
          const right = nextCodePoint(end);
          if (right && WORD_CHAR_RE.test(right)) return false;
        }
        return true;
      };

      const segments = [];
      let lastPos = 0;

      const lowerWord = this._toLowerLocale(rawWord, lang);
      if (!lowerWord) return [{ text: src, match: false }];

      // Build locale-lowercased text with an exact per-UTF-16-unit offset map back into `src`
      // so length-changing characters (e.g. İ in non-Turkish, ß/ẞ, ligatures, surrogate pairs)
      // never degrade locale-aware matching across the rest of the sentence.
      let lowerSrc = '';
      const origStart = [];
      const origEnd = [];
      for (let i = 0; i < src.length; ) {
        const code = src.charCodeAt(i);
        const step = (code >= 0xD800 && code <= 0xDBFF && i + 1 < src.length) ? 2 : 1;
        const cp = src.slice(i, i + step);
        const low = this._toLowerLocale(cp, lang);
        for (let k = 0; k < low.length; k++) {
          origStart.push(i);
          origEnd.push(i + step);
        }
        lowerSrc += low;
        i += step;
      }

      let searchPos = 0;
      const wLen = lowerWord.length;
      while (searchPos <= lowerSrc.length - wLen) {
        const mStart = lowerSrc.indexOf(lowerWord, searchPos);
        if (mStart < 0) break;
        const mEnd = mStart + wLen;
        const alignedStart = mStart === 0 || origStart[mStart] !== origStart[mStart - 1];
        const alignedEnd = mEnd === lowerSrc.length || origEnd[mEnd - 1] !== origEnd[mEnd];
        if (alignedStart && alignedEnd) {
          const idx = origStart[mStart];
          const end = origEnd[mEnd - 1];
          if (idx >= lastPos && isBoundaryOk(idx, end)) {
            if (idx > lastPos) segments.push({ text: src.slice(lastPos, idx), match: false });
            segments.push({ text: src.slice(idx, end), match: true });
            lastPos = end;
            searchPos = mEnd;
            continue;
          }
        }
        searchPos = mStart + 1;
      }

      if (lastPos < src.length) {
        segments.push({ text: src.slice(lastPos), match: false });
      }
      return segments;
    }

    static formatAnkiContext(ctx, word, lang = '') {
      if (!ctx) return '';
      return this._findHighlightSegments(ctx, word, lang)
        .map(seg => (seg.match ? `<b>${this.escapeHtml(seg.text)}</b>` : this.escapeHtml(seg.text)))
        .join('');
    }

    static safeHighlight(container, text, word, lang = '') {
      container.textContent = '';
      if (!text) return;
      this._findHighlightSegments(text, word, lang).forEach(seg => {
        if (!seg.text) return;
        if (seg.match) {
          container.appendChild(DOM.el('b', null, seg.text));
        } else {
          container.appendChild(document.createTextNode(seg.text));
        }
      });
    }

    static today() {
      return new Date().toISOString().slice(0, 10);
    }
  }

  // --- src/ui/player-bar.js ---

  class YouTubePlayerBar {
    constructor(callbacks) {
      this.callbacks = callbacks;
      this.initButtons();
    }

    initButtons() {
      this.btnVocab = DOM.el('button', 'ytp-button ywc-ytp-btn');
      this.btnVocab.type = 'button';
      this.btnVocab.appendChild(DOM.svg(DOM.icons.book, '0 0 24 24', 26));
      this.btnVocab.onclick = e => {
        e.preventDefault();
        e.stopPropagation();
        this.callbacks.onOpenVocab();
      };
      this.updateTitles();
    }

    updateTitles() {
      const label = I18n.t('ytp_vocab_title');
      this.btnVocab.title = label;
      this.btnVocab.setAttribute('aria-label', label);
    }

    mount(playerContainer) {
      try {
        const rightControls = playerContainer.querySelector(YT_SELECTORS.RIGHT_CONTROLS);
        if (!rightControls) return;
        if (!rightControls.contains(this.btnVocab)) {
          const settingsBtn = rightControls.querySelector(YT_SELECTORS.SETTINGS_BTN);
          if (settingsBtn && settingsBtn.parentNode) settingsBtn.parentNode.insertBefore(this.btnVocab, settingsBtn);
          else rightControls.appendChild(this.btnVocab);
        }
      } catch (e) { console.warn('[YWC] Mount error:', e); }
    }
  }

  // --- src/ui/styles.js ---

  class StyleInjector {
    static _themeBlock(sel) {
      return `
  ${sel('classic')} {
    color-scheme: dark;
    --ywc-bg: rgba(24,24,27,.96); --ywc-panel:#27272a; --ywc-panel-h:#3f3f46; --ywc-fg:#f4f4f5; --ywc-mut:#a1a1aa;
    --ywc-acc:#ffd600; --ywc-acc-fg:#000; --ywc-brd:#3f3f46; --ywc-hov-bg:rgba(255,214,0,.25);
    --ywc-sel-bg:rgba(255,214,0,.35); --ywc-err:#f87171; --ywc-err-fg:#000; --ywc-ok:#4ade80; --ywc-sub-shadow: rgba(0,0,0,.5);
  }
  ${sel('youtube')} {
    color-scheme: dark;
    --ywc-bg: rgba(15,15,15,.95); --ywc-panel:#212121; --ywc-panel-h:#3d3d3d; --ywc-fg:#f1f1f1; --ywc-mut:#aaa;
    --ywc-acc:#fff; --ywc-acc-fg:#0f0f0f; --ywc-brd:#303030; --ywc-hov-bg:rgba(255,255,255,.15);
    --ywc-sel-bg:rgba(255,255,255,.24); --ywc-err:#ff8f8f; --ywc-err-fg:#000; --ywc-ok:#7fd67f; --ywc-sub-shadow: rgba(0,0,0,.6);
  }
  ${sel('light')} {
    color-scheme: light;
    --ywc-bg: rgba(255,255,255,.97); --ywc-panel:#f2f2f2; --ywc-panel-h:#e5e5e5; --ywc-fg:#0f0f0f; --ywc-mut:#606060;
    --ywc-acc:#065fd4; --ywc-acc-fg:#fff; --ywc-brd:#e0e0e0; --ywc-hov-bg:rgba(6,95,212,.12);
    --ywc-sel-bg:rgba(6,95,212,.18); --ywc-err:#c62828; --ywc-err-fg:#fff; --ywc-ok:#2e7d32; --ywc-sub-shadow: rgba(0,0,0,.25);
  }
  ${sel('midnight')} {
    color-scheme: dark;
    --ywc-bg: rgba(0,0,0,.92); --ywc-panel:#101010; --ywc-panel-h:#1f1f1f; --ywc-fg:#eaeaea; --ywc-mut:#8a8a8a;
    --ywc-acc:#00e5a0; --ywc-acc-fg:#000; --ywc-brd:#242424; --ywc-hov-bg:rgba(0,229,160,.2);
    --ywc-sel-bg:rgba(0,229,160,.28); --ywc-err:#ff7070; --ywc-err-fg:#000; --ywc-ok:#5df5a2; --ywc-sub-shadow: rgba(0,0,0,.7);
  }`;
    }

    static getLightDomCss() {
      return `
  ${this._themeBlock(name => `[data-ywc-theme="${name}"]`)}
  .ywc-on .ytp-caption-window-container { opacity: 0 !important; pointer-events: none !important; }
  .ywc-sub-container {
    position: absolute; left: 50%; transform: translateX(-50%); width: max-content; max-width: 90%; z-index: 2147483000;
    display: none; text-align: center; user-select: text; -webkit-user-select: text; pointer-events: auto; cursor: text;
  }
  .ywc-sub-box {
    display: inline-block; padding: 4px 12px; border-radius: 8px; line-height: 1.35; font-weight: 500;
    box-shadow: 0 4px 14px var(--ywc-sub-shadow); position: relative; z-index: 0;
  }
  .ywc-sub-box:lang(ko), .ywc-pop [lang="ko"] { word-break: keep-all; }
  .ywc-sub-box::selection, .ywc-sub-box *::selection { background: transparent !important; color: inherit !important; }
  .ywc-hl-layer { position: absolute; inset: 0; z-index: -1; pointer-events: none; }
  .ywc-hl { position: absolute; background: var(--ywc-sel-bg); border-radius: 5px; }
  .ywc-w { cursor: pointer; border-radius: 4px; }
  .ywc-w:hover { background: var(--ywc-hov-bg); }
  .ywc-pop {
    position: absolute; top: 8px; left: 50%; transform: translateX(-50%); width: min(90%, 460px);
    max-height: min(65%, calc(100% - 90px)); overflow-y: auto; overscroll-behavior: contain; z-index: 2147483002; display: none;
    background: var(--ywc-bg); backdrop-filter: blur(8px); color: var(--ywc-fg); border-radius: 12px;
    padding: 12px 14px; text-align: left; font: 14px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    box-shadow: 0 8px 30px rgba(0,0,0,0.7); border: 1px solid var(--ywc-brd); box-sizing: border-box;
  }
  .ywc-pop.ywc-open { display: block; }
  .ywc-pop .ywc-head { display: flex; align-items: center; gap: 6px; }
  .ywc-pop .ywc-src { flex: 1; font-weight: 600; color: var(--ywc-acc); font-size: 16px; word-break: break-word; }
  .ywc-pop .ywc-read { font-size: 13px; color: var(--ywc-mut); margin: -2px 0 6px; }
  .ywc-pop .ywc-tr { font-size: 18px; font-weight: 500; margin: 8px 0 6px; color: var(--ywc-fg); cursor: pointer; transition: color .15s ease; border-radius: 4px; }
  .ywc-pop .ywc-tr:hover { color: var(--ywc-acc); }
  .ywc-pop .ywc-tr.ywc-tr-static { cursor: default; }
  .ywc-pop .ywc-tr.ywc-tr-static:hover { color: var(--ywc-fg); }
  .ywc-pop .ywc-tr:focus-visible, .ywc-pop .ywc-btn:focus-visible { outline: 2px solid var(--ywc-acc); outline-offset: 2px; }
  .ywc-pop .ywc-btn {
    background: var(--ywc-panel); color: var(--ywc-fg); border: 1px solid var(--ywc-brd); border-radius: 6px; min-width: 32px;
    height: 32px; font-size: 15px; cursor: pointer; display: inline-flex; align-items: center;
    justify-content: center; transition: all .15s ease; padding: 0 12px;
  }
  .ywc-pop .ywc-btn:hover { background: var(--ywc-panel-h); }
  .ywc-pop .ywc-btn.ywc-dim { filter: grayscale(1); opacity: .65; }
  .ywc-pop .ywc-dict { font-size: 13px; color: var(--ywc-mut); border-top: 1px solid var(--ywc-brd); padding-top: 6px; margin-top: 6px; }
  .ywc-pop .ywc-dict-row { margin-top: 3px; }
  .ywc-pop .ywc-dict-pos { color: var(--ywc-fg); font-weight: 600; }
  .ywc-pop .ywc-foot { margin-top: 10px; display: flex; justify-content: flex-end; align-items: center; flex-wrap: wrap; gap: 8px; }
  .ywc-pop .ywc-badge { font-size: 11px; color: var(--ywc-mut); background: var(--ywc-panel); padding: 3px 8px; border-radius: 4px; border: 1px solid var(--ywc-brd); }
  .ywc-ytp-btn {
    width: 46px !important; min-width: 46px !important; height: 100% !important; border: none !important;
    background: transparent !important; padding: 0 !important; margin: 0 !important; cursor: pointer !important;
    display: inline-flex !important; align-items: center !important; justify-content: center !important;
    vertical-align: top !important; color: #fff !important; opacity: 0.9 !important;
    transition: opacity 0.15s ease, transform 0.15s ease !important; box-sizing: border-box !important;
  }
  .ywc-ytp-btn:hover { opacity: 1 !important; transform: scale(1.08) !important; }
  .ywc-ytp-btn svg { width: 26px !important; height: 26px !important; display: block !important; pointer-events: none !important; }
  `;
    }

    static getModalCss() {
      return `
  :host { all: initial; }
  *, *::before, *::after { box-sizing: border-box; }
  ${this._themeBlock(name => `:host([data-ywc-theme="${name}"])`)}
  .ywc-overlay {
    position: fixed; inset: 0;
    z-index: 2147483640; background: rgba(0, 0, 0, 0.78); backdrop-filter: blur(5px);
    display: flex; align-items: center; justify-content: center; overscroll-behavior: contain;
  }
  .ywc-modal {
    background: var(--ywc-bg); color: var(--ywc-fg); border-radius: 12px; padding: 18px 20px; width: min(92vw, 560px);
    max-height: 88vh; overflow-y: auto; border: 1px solid var(--ywc-brd); box-shadow: 0 16px 40px rgba(0,0,0,0.8);
    font: 14px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    overscroll-behavior: contain; outline: none;
  }
  .ywc-modal-title { font-size: 18px; font-weight: 700; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .ywc-modal-title > span:first-child { flex: 1 1 auto; }
  .ywc-modal-actions { display: flex; align-items: center; gap: 8px; }
  .ywc-btn {
    background: var(--ywc-panel); color: var(--ywc-fg); border: 1px solid var(--ywc-brd); border-radius: 6px; min-width: 32px;
    height: 32px; font-size: 14px; font-family: inherit; cursor: pointer; display: inline-flex; align-items: center;
    justify-content: center; transition: all .15s ease; padding: 0 12px;
  }
  .ywc-btn:hover { background: var(--ywc-panel-h); }
  .ywc-btn:disabled { opacity: .45; cursor: default; }
  .ywc-btn.ywc-act { background: var(--ywc-acc); color: var(--ywc-acc-fg); border-color: var(--ywc-acc); font-weight: 700; }
  .ywc-btn.ywc-btn-danger { background: var(--ywc-err); color: var(--ywc-err-fg); border-color: var(--ywc-err); font-weight: 700; }
  .ywc-btn.ywc-btn-danger-ghost { color: var(--ywc-err); }
  .ywc-btn.ywc-btn-danger-ghost:hover { border-color: var(--ywc-err); }
  .ywc-btn-hdr-settings {
    font-size: 13px; padding: 0 12px; height: 32px;
    display: inline-flex; align-items: center; gap: 7px; white-space: nowrap;
  }
  .ywc-read { font-size: 13px; color: var(--ywc-mut); margin: -2px 0 6px; }
  .ywc-foot { margin-top: 10px; display: flex; justify-content: flex-end; align-items: center; flex-wrap: wrap; gap: 8px; }
  .ywc-badge { font-size: 11px; color: var(--ywc-mut); background: var(--ywc-panel); padding: 3px 8px; border-radius: 4px; border: 1px solid var(--ywc-brd); }
  .ywc-badge-ok { color: var(--ywc-ok); border-color: var(--ywc-ok); background: transparent; }
  .ywc-badge-def { color: var(--ywc-acc); border-color: var(--ywc-acc); background: transparent; }
  .ywc-badge-status { flex: 0 0 auto; }
  .ywc-pair-bar { display: flex; gap: 6px; overflow-x: auto; padding: 0 0 10px; margin-bottom: 12px; border-bottom: 1px solid var(--ywc-brd); scrollbar-width: none; }
  .ywc-pair-bar::-webkit-scrollbar { display: none; }
  .ywc-pair-pill {
    background: var(--ywc-panel); color: var(--ywc-mut); border: 1px solid var(--ywc-brd);
    border-radius: 20px; padding: 4px 12px; font-size: 12px; font-weight: 600; font-family: inherit;
    cursor: pointer; white-space: nowrap; transition: all .15s ease;
  }
  .ywc-pair-pill:hover { background: var(--ywc-panel-h); color: var(--ywc-fg); }
  .ywc-pair-pill.active { background: var(--ywc-acc); color: var(--ywc-acc-fg); border-color: var(--ywc-acc); }
  .ywc-section { margin-bottom: 16px; padding-bottom: 14px; border-bottom: 1px solid var(--ywc-brd); }
  .ywc-label { display: block; font-weight: 600; margin-bottom: 6px; color: var(--ywc-fg); margin-top: 10px; }
  .ywc-section > .ywc-label:first-child { margin-top: 0; }
  .ywc-desc { font-size: 12px; color: var(--ywc-mut); margin-bottom: 8px; }
  .ywc-input, .ywc-select { width: 100%; background: var(--ywc-panel); color: var(--ywc-fg); border: 1px solid var(--ywc-brd); border-radius: 6px; padding: 8px 10px; font-size: 14px; font-family: inherit; }
  .ywc-input:focus, .ywc-select:focus { border-color: var(--ywc-acc); }
  .ywc-input:focus:not(:focus-visible), .ywc-select:focus:not(:focus-visible) { outline: none; }
  .ywc-btn:focus-visible, .ywc-mini:focus-visible, .ywc-tab:focus-visible, .ywc-settings-tab:focus-visible, .ywc-pair-pill:focus-visible, .ywc-card-box:focus-visible, .ywc-link:focus-visible, .ywc-input:focus-visible, .ywc-select:focus-visible, .ywc-range:focus-visible, .ywc-toggle-input:focus-visible {
    outline: 2px solid var(--ywc-acc); outline-offset: 2px;
  }
  .ywc-narrow { max-width: 280px; }
  .ywc-typography-row { display: flex; gap: 8px; align-items: center; width: 100%; }
  .ywc-typography-row .ywc-font-family { flex: 1 1 auto; min-width: 0; }
  .ywc-typography-row .ywc-font-size { flex: 0 0 95px; }
  .ywc-range-row { display: flex; align-items: center; gap: 10px; max-width: 340px; }
  .ywc-range { flex: 1 1 auto; accent-color: var(--ywc-acc); cursor: pointer; }
  .ywc-range-val { min-width: 48px; text-align: right; font-size: 13px; color: var(--ywc-fg); font-variant-numeric: tabular-nums; }
  .ywc-toggle-row {
    display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px; border-radius: 8px;
    border: 1px solid var(--ywc-brd); background: var(--ywc-panel); margin-bottom: 12px; cursor: pointer;
  }
  .ywc-toggle-input { margin-top: 2px; width: 16px; height: 16px; accent-color: var(--ywc-acc); cursor: pointer; flex: 0 0 auto; }
  .ywc-toggle-text { display: flex; flex-direction: column; gap: 2px; }
  .ywc-toggle-title { font-weight: 600; color: var(--ywc-fg); font-size: 14px; }
  .ywc-toggle-hint { font-size: 12px; color: var(--ywc-mut); }
  .ywc-deepl-box {
    margin-top: 8px; padding-top: 8px; border-top: 1px dashed var(--ywc-brd);
    display: flex; flex-direction: column; gap: 6px;
  }
  .ywc-deepl-input-row { display: flex; align-items: center; gap: 6px; }
  .ywc-deepl-input-row .ywc-input { flex: 1 1 auto; min-width: 0; }
  .ywc-deepl-box .ywc-input { height: 32px; padding: 4px 8px; font-size: 12px; }
  .ywc-deepl-link-row {
    display: flex; justify-content: space-between; align-items: center;
    flex-wrap: wrap; gap: 4px; font-size: 11px;
  }
  .ywc-deepl-link-row .ywc-desc { margin-bottom: 0; font-size: 11px; }
  .ywc-deepl-err { font-size: 11px; color: var(--ywc-err); line-height: 1.35; }
  .ywc-privacy-note { font-size: 11px; color: var(--ywc-mut); line-height: 1.35; opacity: .9; }
  .ywc-mini-nav { display: flex; gap: 4px; margin-left: 6px; }
  .ywc-mini {
    background: var(--ywc-panel); color: var(--ywc-fg); border: 1px solid var(--ywc-brd); border-radius: 6px;
    min-width: 28px; height: 28px; padding: 0 8px; font-size: 12px; font-family: inherit; cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center;
  }
  .ywc-mini:hover { background: var(--ywc-panel-h); }
  .ywc-mini:disabled { opacity: .35; cursor: default; }
  .ywc-provider-opt {
    display: flex; flex-direction: column; gap: 3px; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--ywc-brd);
    margin-bottom: 6px; transition: border-color .15s;
  }
  .ywc-provider-opt:first-child { border-color: var(--ywc-acc); }
  .ywc-opt-head { display: flex; align-items: center; gap: 8px; }
  .ywc-opt-name {
    font-weight: 600; color: var(--ywc-fg); flex: 1 1 auto; min-width: 0;
    display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
  }
  .ywc-lang-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
  .ywc-link { color: var(--ywc-acc); text-decoration: none; font-weight: 600; }
  .ywc-link:hover { text-decoration: underline; }
  .ywc-settings-tabs { display: flex; gap: 4px; margin-bottom: 16px; border-bottom: 1px solid var(--ywc-brd); padding-bottom: 4px; }
  .ywc-settings-tab {
    background: transparent; color: var(--ywc-mut); border: none; font-size: 13px; font-weight: 600; font-family: inherit;
    cursor: pointer; padding: 8px 14px; border-radius: 6px; transition: all .15s;
  }
  .ywc-settings-tab:hover { background: var(--ywc-panel); color: var(--ywc-fg); }
  .ywc-settings-tab.active { background: var(--ywc-panel-h); color: var(--ywc-fg); }
  .ywc-settings-content { display: none; }
  .ywc-settings-content.active { display: block; }
  .ywc-tabs { display: flex; gap: 8px; margin-bottom: 14px; border-bottom: 1px solid var(--ywc-brd); padding-bottom: 8px; }
  .ywc-tab { background: transparent; color: var(--ywc-mut); border: none; font-size: 14px; font-weight: 600; font-family: inherit; cursor: pointer; padding: 6px 12px; border-radius: 6px; }
  .ywc-tab:hover { background: var(--ywc-panel); color: var(--ywc-fg); }
  .ywc-tab.active { background: var(--ywc-panel-h); color: var(--ywc-fg); }
  .ywc-tab-content { display: none; }
  .ywc-tab-content.active { display: block; }
  .ywc-card-box {
    background: var(--ywc-panel); border: 1px solid var(--ywc-brd); border-radius: 12px; padding: 22px 20px;
    min-height: 200px; display: flex; flex-direction: column; justify-content: center; align-items: center;
    text-align: center; cursor: pointer; margin-bottom: 12px; user-select: none;
  }
  .ywc-card-word { font-size: 24px; font-weight: 700; color: var(--ywc-acc); margin-bottom: 8px; }
  .ywc-card-box [lang="ko"] { word-break: keep-all; }
  .ywc-card-tr { font-size: 18px; font-weight: 500; color: var(--ywc-fg); margin-bottom: 10px; }
  .ywc-card-ctx { font-size: 13px; color: var(--ywc-mut); font-style: italic; max-width: 90%; margin-bottom: 12px; line-height: 1.4; }
  .ywc-card-ctx b { color: var(--ywc-fg); }
  .ywc-card-url { font-size: 12px; margin-bottom: 8px; display: inline-flex; align-items: center; gap: 4px; padding: 4px 8px; background: var(--ywc-hov-bg); border-radius: 6px; color: var(--ywc-fg); }
  .ywc-card-hint { font-size: 11px; color: var(--ywc-mut); margin-top: 8px; }
  .ywc-card-nav { display: flex; justify-content: center; align-items: center; gap: 10px; flex-wrap: wrap; }
  .ywc-card-subhint { font-size: 11px; color: var(--ywc-mut); text-align: center; margin-top: 8px; }
  .ywc-backup-warn {
    font-size: 11px; color: var(--ywc-acc); background: transparent;
    border: 1px solid var(--ywc-acc); padding: 8px 10px; border-radius: 8px;
    margin-top: 10px; text-align: center; opacity: .85;
  }
  .ywc-search-input { margin-bottom: 10px; }
  .ywc-word-list { display: flex; flex-direction: column; gap: 8px; max-height: 46vh; overflow-y: auto; padding-right: 2px; }
  .ywc-word-row {
    display: flex; align-items: flex-start; justify-content: space-between; gap: 10px;
    background: var(--ywc-panel); border: 1px solid var(--ywc-brd); border-radius: 8px; padding: 10px 12px;
  }
  .ywc-word-row-main { flex: 1 1 auto; min-width: 0; }
  .ywc-word-row-head { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; }
  .ywc-word-row-w { font-weight: 700; color: var(--ywc-acc); font-size: 15px; word-break: break-word; }
  .ywc-word-row-read { font-size: 12px; color: var(--ywc-mut); }
  .ywc-word-row-tr { font-size: 14px; color: var(--ywc-fg); margin-top: 2px; word-break: break-word; }
  .ywc-word-row-ctx { font-size: 12px; color: var(--ywc-mut); font-style: italic; margin-top: 4px; line-height: 1.35; }
  .ywc-word-row-ctx b { color: var(--ywc-fg); }
  .ywc-word-row-actions { display: flex; align-items: center; gap: 4px; flex: 0 0 auto; }
  .ywc-list-more { width: 100%; margin-top: 4px; }
  .ywc-import-status { font-size: 12px; margin-top: 8px; min-height: 16px; }
  .ywc-import-ok { color: var(--ywc-ok); }
  .ywc-import-err { color: var(--ywc-err); }
  `;
    }

    static getToastCss() {
      return `
  :host { all: initial; }
  ${this._themeBlock(name => `:host([data-ywc-theme="${name}"])`)}
  .ywc-toast {
    position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%);
    width: max-content; max-width: min(90vw, 600px); background: #7c2d12; color: #fff;
    padding: 12px 16px; border-radius: 8px; font-size: 13px; line-height: 1.4;
    z-index: 2147483647; box-shadow: 0 4px 20px rgba(0,0,0,.5);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    animation: ywc-toast-in .25s ease;
  }
  .ywc-toast.ywc-toast-info {
    background: var(--ywc-bg); color: var(--ywc-fg); border: 1px solid var(--ywc-brd);
  }
  @keyframes ywc-toast-in {
    from { opacity: 0; transform: translate(-50%, 16px); }
    to { opacity: 1; transform: translate(-50%, 0); }
  }
  `;
    }

    static inject() {
      const style = DOM.el('style');
      style.id = 'ywc-light-styles';
      style.textContent = this.getLightDomCss();
      document.head.appendChild(style);
      return style;
    }
  }

  // --- src/ui/base-modal.js ---

  /**
   * Base modal isolated inside a closed Shadow DOM so host page scripts cannot
   * inspect sensitive inputs such as the DeepL API key.
   */
  class BaseModal {
    constructor(titleText, lifecycle = {}) {
      this._lifecycle = lifecycle;
      this._prevActiveElement = (typeof document !== 'undefined' && document.activeElement) ? document.activeElement : null;
      this._lifecycle.onOpen?.(this);

      this.prevBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';

      this.host = DOM.el('div', 'ywc-modal-host');
      this.setTheme(lifecycle.theme || 'youtube');
      this.shadow = this.host.attachShadow({ mode: 'closed' });

      const style = DOM.el('style');
      style.textContent = StyleInjector.getModalCss();
      this.shadow.appendChild(style);

      this.overlay = DOM.el('div', 'ywc-overlay');
      this.modal = DOM.el('div', 'ywc-modal');
      this.modal.tabIndex = -1;
      this.modal.setAttribute('role', 'dialog');
      this.modal.setAttribute('aria-modal', 'true');
      this.modal.setAttribute('aria-labelledby', 'ywc-modal-title');

      const head = DOM.el('div', 'ywc-modal-title');
      this.titleEl = DOM.el('span', null, titleText);
      this.titleEl.id = 'ywc-modal-title';
      head.append(this.titleEl);

      this.actionsWrap = DOM.el('div', 'ywc-modal-actions');
      this.btnX = DOM.el('button', 'ywc-btn', '❌');
      this.btnX.type = 'button';
      this.btnX.title = I18n.t('btn_close');
      this.btnX.setAttribute('aria-label', I18n.t('btn_close'));
      this.actionsWrap.appendChild(this.btnX);
      head.appendChild(this.actionsWrap);

      this.headEl = head;
      this.modal.appendChild(head);
      this.overlay.appendChild(this.modal);
      this.shadow.appendChild(this.overlay);
      this.isClosed = false;
      this.domObserver = null;

      this.keyHandler = this.onKeyDown.bind(this);
      this.overlay.onclick = e => { if (e.target === this.overlay) this.close(); };
      this.btnX.onclick = () => this.close();

      this.overlay.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
      this.modal.addEventListener('keydown', e => {
        if (e.key !== 'Escape') e.stopPropagation();
      });
      this.modal.addEventListener('keyup', e => e.stopPropagation());
      this.modal.addEventListener('keypress', e => e.stopPropagation());

      window.addEventListener('keydown', this.keyHandler, true);
      this.onNavigateHandler = () => this.close({ handoff: false, resumeVideo: false });
      window.addEventListener('yt-navigate-finish', this.onNavigateHandler, { once: true });

      this.mountTo = target => {
        if (!target || this.isClosed) return;
        // Disconnect before moving so relocating the host does not trigger close().
        if (this.domObserver) this.domObserver.disconnect();
        if (this.host.parentNode !== target) target.appendChild(this.host);
        this.domObserver = new MutationObserver(() => {
          if (!this.host.isConnected) this.close();
        });
        this.domObserver.observe(target, { childList: true });
      };

      this.onFullscreenHandler = () => {
        const target = document.fullscreenElement || document.body;
        this.mountTo(target);
      };
      document.addEventListener('fullscreenchange', this.onFullscreenHandler);

      const root = document.fullscreenElement || document.body;
      this.mountTo(root);
      this.modal.focus();
    }

    setTheme(theme) {
      this.host.setAttribute('data-ywc-theme', Object.hasOwn(THEMES, theme) ? theme : 'youtube');
    }

    setTitle(t) { this.titleEl.textContent = t; }

    onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.close();
        return;
      }
      if (e.key === 'Tab') {
        const isVisible = el => {
          if (typeof el.getClientRects === 'function') {
            return el.getClientRects().length > 0;
          }
          let cur = el;
          while (cur) {
            if (cur.style && cur.style.display === 'none') return false;
            cur = cur.parentNode;
          }
          return true;
        };
        const focusables = this.modal.querySelectorAll
          ? [...this.modal.querySelectorAll('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')].filter(isVisible)
          : [];
        if (focusables.length > 0) {
          const active = this.shadow?.activeElement;
          const idx = focusables.indexOf(active);
          if (e.shiftKey) {
            if (idx <= 0) {
              e.preventDefault();
              focusables[focusables.length - 1].focus();
            }
          } else if (idx === -1 || idx >= focusables.length - 1) {
            e.preventDefault();
            focusables[0].focus();
          }
        }
        return;
      }
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      const insideModal = path.includes(this.modal) || path.includes(this.host);
      if (!insideModal) {
        const blockedCodes = [
          'Space', 'KeyK', 'KeyJ', 'KeyL', 'KeyF', 'KeyT', 'KeyC', 'KeyM',
          'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Comma', 'Period',
          'Slash', 'Home', 'End',
          'Digit0', 'Digit1', 'Digit2', 'Digit3', 'Digit4',
          'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9',
        ];
        if (blockedCodes.includes(e.code)) {
          e.preventDefault();
          e.stopPropagation();
        }
      }
    }

    close(opts = {}) {
      if (this.isClosed) return;
      const { handoff = false, resumeVideo = true } = typeof opts === 'boolean'
        ? { handoff: opts, resumeVideo: !opts }
        : (opts || {});
      this.isClosed = true;
      if (this.prevBodyOverflow !== undefined) {
        document.body.style.overflow = this.prevBodyOverflow;
      }
      window.removeEventListener('keydown', this.keyHandler, true);
      window.removeEventListener('yt-navigate-finish', this.onNavigateHandler);
      document.removeEventListener('fullscreenchange', this.onFullscreenHandler);
      if (this.domObserver) { this.domObserver.disconnect(); this.domObserver = null; }
      if (this.host.isConnected) this.host.remove();
      if (!handoff && this._prevActiveElement && this._prevActiveElement.isConnected && typeof this._prevActiveElement.focus === 'function') {
        try { this._prevActiveElement.focus(); } catch {}
      }
      this._prevActiveElement = null;
      this._lifecycle.onClose?.(this, { handoff, resumeVideo });
    }
  }

  // --- src/ui/settings-modal.js ---

  class SettingsModal extends BaseModal {
    constructor(opts) {
      super(I18n.t('settings_title'), {
        theme: opts.config.theme,
        onOpen: opts.onOpen,
        onClose: opts.onClose,
      });
      this.opts = opts;
      this.draftConfig = {
        ...opts.config,
        providerOrder: [...opts.config.providerOrder],
        ttsOrder: [...opts.config.ttsOrder],
      };
      this._hasStoredSentinel = this.draftConfig.deeplKey === DEEPL_STORED_SENTINEL;
      this._deeplRawInput = this._hasStoredSentinel ? '' : (this.draftConfig.deeplKey || '');
      this._deeplErrorEl = null;
      this._chkEnabled = null;
      this._saved = false;
      this.render();
    }

    syncExternalEnabled(enabled) {
      this.draftConfig.enabled = Boolean(enabled);
      if (this._chkEnabled) {
        this._chkEnabled.checked = this.draftConfig.enabled;
      }
    }

    render() {
      const cfg = this.draftConfig;

      const tabs = DOM.el('div', 'ywc-settings-tabs');
      tabs.setAttribute('role', 'tablist');
      const tabDefs = [
        { id: 'interface', label: I18n.t('tab_interface') },
        { id: 'translation', label: I18n.t('tab_translation') },
      ];
      const tabButtons = {};
      const contents = {};
      const activateSettingsTab = activeId => {
        tabDefs.forEach(def => {
          const isActive = def.id === activeId;
          tabButtons[def.id].classList.toggle('active', isActive);
          tabButtons[def.id].setAttribute('aria-selected', isActive ? 'true' : 'false');
          tabButtons[def.id].tabIndex = isActive ? 0 : -1;
          contents[def.id].classList.toggle('active', isActive);
        });
      };
      tabDefs.forEach((def, i) => {
        const tabId = `ywc-settings-tab-${def.id}`;
        const panelId = `ywc-settings-panel-${def.id}`;
        const btn = DOM.el('button', `ywc-settings-tab ${i === 0 ? 'active' : ''}`, def.label);
        btn.type = 'button';
        btn.id = tabId;
        btn.tabIndex = i === 0 ? 0 : -1;
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', i === 0 ? 'true' : 'false');
        btn.setAttribute('aria-controls', panelId);
        const content = DOM.el('div', `ywc-settings-content ${i === 0 ? 'active' : ''}`);
        content.id = panelId;
        content.setAttribute('role', 'tabpanel');
        content.setAttribute('aria-labelledby', tabId);
        btn.onclick = () => activateSettingsTab(def.id);
        btn.addEventListener('keydown', e => {
          if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
          e.preventDefault();
          const nextIdx = e.key === 'Home' ? 0
            : e.key === 'End' ? tabDefs.length - 1
            : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabDefs.length) % tabDefs.length;
          const nextId = tabDefs[nextIdx].id;
          activateSettingsTab(nextId);
          tabButtons[nextId].focus();
        });
        tabs.appendChild(btn);
        tabButtons[def.id] = btn;
        contents[def.id] = content;
      });

      const makeLabel = (text, forId = '') => {
        const lbl = DOM.el('label', 'ywc-label', text);
        if (forId) lbl.htmlFor = forId;
        return lbl;
      };

      const secUi = DOM.el('div', 'ywc-section');

      const toggleRow = DOM.el('label', 'ywc-toggle-row');
      const chkEnabled = DOM.el('input', 'ywc-toggle-input');
      chkEnabled.type = 'checkbox';
      chkEnabled.checked = Boolean(cfg.enabled);
      this._chkEnabled = chkEnabled;
      chkEnabled.onchange = () => {
        cfg.enabled = chkEnabled.checked;
        this.opts.onPreviewEnabled?.(cfg.enabled);
      };
      const toggleText = DOM.el('span', 'ywc-toggle-text');
      toggleText.append(
        DOM.el('span', 'ywc-toggle-title', I18n.t('toggle_enabled_label')),
        DOM.el('span', 'ywc-toggle-hint', I18n.t('toggle_enabled_hint'))
      );
      toggleRow.append(chkEnabled, toggleText);
      secUi.appendChild(toggleRow);

      secUi.appendChild(makeLabel(I18n.t('ui_lang_label'), 'ywc-set-ui-lang'));
      const sLang = DOM.el('select', 'ywc-select ywc-narrow');
      sLang.id = 'ywc-set-ui-lang';
      UI_LANGS.forEach(code => {
        const o = DOM.el('option', null, LANGUAGES[code].native);
        o.value = code;
        if (cfg.uiLang === code) o.selected = true;
        sLang.appendChild(o);
      });
      sLang.onchange = () => { cfg.uiLang = sLang.value; };
      secUi.appendChild(sLang);

      secUi.appendChild(makeLabel(I18n.t('theme_label'), 'ywc-set-theme'));
      const sTheme = DOM.el('select', 'ywc-select ywc-narrow');
      sTheme.id = 'ywc-set-theme';
      Object.keys(THEMES).forEach(id => {
        const o = DOM.el('option', null, I18n.t(THEMES[id].nameKey));
        o.value = id;
        if (cfg.theme === id) o.selected = true;
        sTheme.appendChild(o);
      });
      sTheme.onchange = () => {
        cfg.theme = sTheme.value;
        this.setTheme(cfg.theme);
        this.opts.onPreviewTheme?.(cfg.theme);
        this.opts.onPreviewOverlay?.(cfg);
      };
      secUi.appendChild(sTheme);

      secUi.appendChild(makeLabel(I18n.t('typography_label'), 'ywc-set-font'));
      const typoRow = DOM.el('div', 'ywc-typography-row');

      const sFont = DOM.el('select', 'ywc-select ywc-font-family');
      sFont.id = 'ywc-set-font';
      sFont.setAttribute('aria-label', I18n.t('typography_label'));
      FONT_PRESETS.forEach(f => {
        const o = DOM.el('option', null, I18n.t(f.nameKey));
        o.value = f.id;
        if (cfg.fontFamily === f.id) o.selected = true;
        sFont.appendChild(o);
      });
      sFont.onchange = () => { cfg.fontFamily = sFont.value; this.opts.onPreviewOverlay?.(cfg); };

      const sSize = DOM.el('select', 'ywc-select ywc-font-size');
      sSize.id = 'ywc-set-size';
      sSize.setAttribute('aria-label', I18n.t('typography_label'));
      const sizes = [14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 42, 48, 60];
      const nearest = sizes.reduce((a, b) => Math.abs(b - cfg.fontSize) < Math.abs(a - cfg.fontSize) ? b : a);
      sizes.forEach(v => {
        const o = DOM.el('option', null, `${v}px`);
        o.value = v;
        if (v === nearest) o.selected = true;
        sSize.appendChild(o);
      });
      sSize.onchange = () => { cfg.fontSize = Number(sSize.value); this.opts.onPreviewOverlay?.(cfg); };

      typoRow.append(sFont, sSize);
      secUi.appendChild(typoRow);

      secUi.appendChild(makeLabel(I18n.t('bg_opacity_label'), 'ywc-set-opacity'));
      const opacityRow = DOM.el('div', 'ywc-range-row');
      const rOpacity = DOM.el('input', 'ywc-range');
      rOpacity.id = 'ywc-set-opacity';
      rOpacity.type = 'range'; rOpacity.min = '0'; rOpacity.max = '100'; rOpacity.step = '5';
      rOpacity.value = String(cfg.bgOpacity);
      const vOpacity = DOM.el('span', 'ywc-range-val', `${cfg.bgOpacity}%`);
      rOpacity.oninput = () => {
        cfg.bgOpacity = Number(rOpacity.value);
        vOpacity.textContent = `${cfg.bgOpacity}%`;
        this.opts.onPreviewOverlay?.(cfg);
      };
      opacityRow.append(rOpacity, vOpacity);
      secUi.appendChild(opacityRow);

      secUi.appendChild(makeLabel(I18n.t('bottom_offset_label'), 'ywc-set-offset'));
      const offsetRow = DOM.el('div', 'ywc-range-row');
      const rOffset = DOM.el('input', 'ywc-range');
      rOffset.id = 'ywc-set-offset';
      rOffset.type = 'range'; rOffset.min = '0'; rOffset.max = '400'; rOffset.step = '5';
      rOffset.value = String(cfg.bottomOffset);
      const vOffset = DOM.el('span', 'ywc-range-val', `${cfg.bottomOffset}px`);
      rOffset.oninput = () => {
        cfg.bottomOffset = Number(rOffset.value);
        vOffset.textContent = `${cfg.bottomOffset}px`;
        this.opts.onPreviewOverlay?.(cfg);
      };
      offsetRow.append(rOffset, vOffset);
      secUi.appendChild(offsetRow);

      contents.interface.appendChild(secUi);

      const secLangs = DOM.el('div', 'ywc-section');
      const langGrid = DOM.el('div', 'ywc-lang-grid');

      const studyWrap = DOM.el('div');
      studyWrap.appendChild(makeLabel(I18n.t('study_lang_label'), 'ywc-set-study'));
      const studySelect = DOM.el('select', 'ywc-select');
      studySelect.id = 'ywc-set-study';
      TRANS_LANGS.forEach(code => {
        const o = DOM.el('option', null, LANGUAGES[code].native);
        o.value = code;
        if (cfg.studyLang === code) o.selected = true;
        studySelect.appendChild(o);
      });
      studyWrap.appendChild(studySelect);

      const nativeWrap = DOM.el('div');
      nativeWrap.appendChild(makeLabel(I18n.t('native_lang_label'), 'ywc-set-native'));
      const nativeSelect = DOM.el('select', 'ywc-select');
      nativeSelect.id = 'ywc-set-native';
      TRANS_LANGS.forEach(code => {
        const o = DOM.el('option', null, LANGUAGES[code].native);
        o.value = code;
        if (cfg.nativeLang === code) o.selected = true;
        nativeSelect.appendChild(o);
      });
      nativeWrap.appendChild(nativeSelect);

      studySelect.onchange = () => {
        const prevStudy = cfg.studyLang;
        cfg.studyLang = studySelect.value;
        if (cfg.studyLang === cfg.nativeLang) {
          const swapped = prevStudy !== cfg.studyLang ? prevStudy : (cfg.studyLang === 'en' ? 'es' : 'en');
          cfg.nativeLang = swapped;
          nativeSelect.value = swapped;
        }
      };
      nativeSelect.onchange = () => {
        const prevNative = cfg.nativeLang;
        cfg.nativeLang = nativeSelect.value;
        if (cfg.studyLang === cfg.nativeLang) {
          const swapped = prevNative !== cfg.nativeLang ? prevNative : (cfg.nativeLang === 'en' ? 'es' : 'en');
          cfg.studyLang = swapped;
          studySelect.value = swapped;
        }
      };

      langGrid.append(studyWrap, nativeWrap);
      secLangs.appendChild(langGrid);

      const makeRow = (nameText, i, total, onUp, onDown, isDefault) => {
        const opt = DOM.el('div', 'ywc-provider-opt');
        const head = DOM.el('div', 'ywc-opt-head');
        const nameWrap = DOM.el('span', 'ywc-opt-name', nameText);
        head.append(nameWrap);
        if (isDefault) head.append(DOM.el('span', 'ywc-badge ywc-badge-def', I18n.t('prov_default')));
        const nav = DOM.el('div', 'ywc-mini-nav');
        const up = DOM.el('button', 'ywc-mini', '▲');
        up.type = 'button';
        up.title = I18n.t('prov_up');
        up.setAttribute('aria-label', `${nameText}: ${I18n.t('prov_up')}`);
        up.disabled = i === 0;
        const down = DOM.el('button', 'ywc-mini', '▼');
        down.type = 'button';
        down.title = I18n.t('prov_down');
        down.setAttribute('aria-label', `${nameText}: ${I18n.t('prov_down')}`);
        down.disabled = i === total - 1;
        up.onclick = ev => { ev.stopPropagation(); onUp(); };
        down.onclick = ev => { ev.stopPropagation(); onDown(); };
        nav.append(up, down);
        head.append(nav);
        opt.append(head);
        return { opt, up, down };
      };

      const swapIn = (arr, i, j) => { [arr[i], arr[j]] = [arr[j], arr[i]]; };

      secLangs.appendChild(DOM.el('div', 'ywc-label', I18n.t('sec_provider')));
      secLangs.appendChild(DOM.el('div', 'ywc-desc', I18n.t('prov_order_hint')));
      const providerListWrap = DOM.el('div');
      secLangs.appendChild(providerListWrap);

      let deeplBadgeNode = null;
      const renderProviders = (focusTarget = null) => {
        providerListWrap.textContent = '';
        deeplBadgeNode = null;
        this._deeplErrorEl = null;
        cfg.providerOrder = this.opts.resolveProviderOrder(cfg);
        let btnToFocus = null;
        cfg.providerOrder.forEach((id, i) => {
          const p = this.opts.getProvider(id);
          let badgeLabel = I18n.t(p.badgeKey);
          let isConfigured = false;
          if (p.id === 'deepl') {
            isConfigured = isConfiguredDeepLKey(cfg.deeplKey);
            badgeLabel = isConfigured ? I18n.t('key_connected') : I18n.t('key_needed');
          }
          const { opt: row, up, down } = makeRow(
            p.name, i, cfg.providerOrder.length,
            () => { swapIn(cfg.providerOrder, i - 1, i); renderProviders({ id, dir: i - 1 === 0 ? 'down' : 'up' }); },
            () => { swapIn(cfg.providerOrder, i + 1, i); renderProviders({ id, dir: i + 1 === cfg.providerOrder.length - 1 ? 'up' : 'down' }); },
            i === 0
          );
          if (focusTarget && focusTarget.id === id) {
            btnToFocus = focusTarget.dir === 'up' ? up : down;
          }
          const head = row.firstChild;
          const badge = DOM.el('span', `ywc-badge ywc-badge-status ${isConfigured ? 'ywc-badge-ok' : ''}`, badgeLabel);
          badge.title = badgeLabel;
          if (p.id === 'deepl') deeplBadgeNode = badge;
          head.insertBefore(badge, head.lastChild);
          row.append(DOM.el('div', 'ywc-desc', I18n.t(p.hintKey)));

          if (p.id === 'deepl') {
            const deeplBox = DOM.el('div', 'ywc-deepl-box');
            const inputRow = DOM.el('div', 'ywc-deepl-input-row');
            const inpKey = DOM.el('input', 'ywc-input');
            inpKey.id = 'ywc-set-deepl-key';
            inpKey.type = 'password';
            inpKey.autocomplete = 'off';
            inpKey.spellcheck = false;
            inpKey.setAttribute('aria-label', 'DeepL API Key');
            inpKey.placeholder = this._hasStoredSentinel
              ? I18n.t('deepl_saved_placeholder')
              : 'DeepL API Key (xxxxxxxx-xxxx:fx)';
            inpKey.value = this._deeplRawInput;

            const errEl = DOM.el('div', 'ywc-deepl-err');
            errEl.style.display = 'none';
            this._deeplErrorEl = errEl;

            const syncKeyUi = () => {
              const rawVal = inpKey.value.trim();
              const hasInvalid = rawVal !== '' && !isValidDeepLKey(rawVal);
              errEl.textContent = hasInvalid ? I18n.t('err_deepl_key_invalid') : '';
              errEl.style.display = hasInvalid ? 'block' : 'none';
              if (deeplBadgeNode) {
                const hasKey = !hasInvalid && isConfiguredDeepLKey(cfg.deeplKey);
                const label = hasKey ? I18n.t('key_connected') : I18n.t('key_needed');
                deeplBadgeNode.textContent = label;
                deeplBadgeNode.title = label;
                deeplBadgeNode.classList.toggle('ywc-badge-ok', hasKey);
              }
              btnClearKey.style.display = (this._hasStoredSentinel || rawVal !== '') ? 'inline-flex' : 'none';
            };

            const btnClearKey = DOM.el('button', 'ywc-mini', '✕');
            btnClearKey.type = 'button';
            btnClearKey.title = I18n.t('btn_clear_key');
            btnClearKey.setAttribute('aria-label', I18n.t('btn_clear_key'));
            btnClearKey.onclick = () => {
              this._hasStoredSentinel = false;
              this._deeplRawInput = '';
              cfg.deeplKey = '';
              inpKey.value = '';
              inpKey.placeholder = 'DeepL API Key (xxxxxxxx-xxxx:fx)';
              syncKeyUi();
            };

            inpKey.oninput = () => {
              const val = inpKey.value.trim();
              this._deeplRawInput = inpKey.value;
              cfg.deeplKey = val || (this._hasStoredSentinel ? DEEPL_STORED_SENTINEL : '');
              syncKeyUi();
            };

            syncKeyUi();
            inputRow.append(inpKey, btnClearKey);

            const linkRow = DOM.el('div', 'ywc-deepl-link-row');
            const hintSpan = DOM.el('span', 'ywc-desc', I18n.t('deepl_hint_prefix') + I18n.t('deepl_hint_bold') + I18n.t('deepl_hint_suffix'));
            const apiLink = DOM.el('a', 'ywc-link', I18n.t('deepl_link'));
            apiLink.href = 'https://www.deepl.com/pro-api';
            apiLink.target = '_blank';
            apiLink.rel = 'noopener noreferrer';

            linkRow.append(hintSpan, apiLink);
            const privacyNote = DOM.el('div', 'ywc-privacy-note', I18n.t('deepl_privacy_note'));
            deeplBox.append(inputRow, errEl, linkRow, privacyNote);
            row.appendChild(deeplBox);
          }

          providerListWrap.appendChild(row);
        });
        if (btnToFocus && typeof btnToFocus.focus === 'function') {
          try { btnToFocus.focus(); } catch {}
        }
      };
      renderProviders();

      secLangs.appendChild(DOM.el('div', 'ywc-label', I18n.t('tts_sec')));
      secLangs.appendChild(DOM.el('div', 'ywc-desc', I18n.t('tts_order_hint')));
      const ttsListWrap = DOM.el('div');
      secLangs.appendChild(ttsListWrap);
      const ttsById = Object.fromEntries(TTS_ENGINES.map(e => [e.id, e]));
      const renderTts = (focusTarget = null) => {
        ttsListWrap.textContent = '';
        cfg.ttsOrder = sanitizeTtsOrder(cfg.ttsOrder);
        let btnToFocus = null;
        cfg.ttsOrder.forEach((id, i) => {
          if (!Object.hasOwn(ttsById, id)) return;
          const item = ttsById[id];
          const { opt: row, up, down } = makeRow(
            I18n.t(item.nameKey), i, cfg.ttsOrder.length,
            () => { swapIn(cfg.ttsOrder, i - 1, i); renderTts({ id, dir: i - 1 === 0 ? 'down' : 'up' }); },
            () => { swapIn(cfg.ttsOrder, i + 1, i); renderTts({ id, dir: i + 1 === cfg.ttsOrder.length - 1 ? 'up' : 'down' }); },
            i === 0
          );
          if (focusTarget && focusTarget.id === id) {
            btnToFocus = focusTarget.dir === 'up' ? up : down;
          }
          row.append(DOM.el('div', 'ywc-desc', I18n.t(item.hintKey)));
          ttsListWrap.appendChild(row);
        });
        if (btnToFocus && typeof btnToFocus.focus === 'function') {
          try { btnToFocus.focus(); } catch {}
        }
      };
      renderTts();

      contents.translation.appendChild(secLangs);

      const footer = DOM.el('div', 'ywc-foot');
      const btnCancel = DOM.el('button', 'ywc-btn', I18n.t('btn_cancel'));
      btnCancel.type = 'button';
      btnCancel.onclick = () => this.close();
      const btnSaveCfg = DOM.el('button', 'ywc-btn ywc-act', I18n.t('btn_save_cfg'));
      btnSaveCfg.type = 'button';
      btnSaveCfg.onclick = () => {
        const trimmedInput = String(this._deeplRawInput || '').trim();
        if (trimmedInput !== '' && !isValidDeepLKey(trimmedInput)) {
          activateSettingsTab('translation');
          if (this._deeplErrorEl) {
            this._deeplErrorEl.textContent = I18n.t('err_deepl_key_invalid');
            this._deeplErrorEl.style.display = 'block';
          }
          return;
        }
        this._saved = true;
        this.opts.onSave(sanitizeConfig({ ...this.draftConfig }));
        this.close();
      };
      footer.append(btnCancel, btnSaveCfg);

      this.modal.append(tabs, contents.interface, contents.translation, footer);
    }

    close(opts = {}) {
      if (this.isClosed) return;
      if (!this._saved) {
        this.opts.onRevertPreview?.();
      }
      super.close(opts);
    }
  }

  // --- src/ui/subtitle-overlay.js ---

  class SubtitleOverlay {
    constructor(config) {
      this.config = config;
      this.container = DOM.el('div', 'ywc-sub-container');
      this.box = DOM.el('div', 'ywc-sub-box');
      this.container.appendChild(this.box);
      this.hlLayer = DOM.el('div', 'ywc-hl-layer');
      this.box.appendChild(this.hlLayer);
      this.currentText = '';
      this.applyStyles(config);
      ['pointerdown', 'mousedown', 'click', 'dblclick'].forEach(t => {
        this.container.addEventListener(t, e => e.stopPropagation());
      });
    }

    setTheme(theme) {
      this.container.setAttribute('data-ywc-theme', Object.hasOwn(THEMES, theme) ? theme : 'youtube');
    }

    applyStyles(cfg) {
      this.config = cfg;
      const th = Object.hasOwn(THEMES, cfg.theme) ? THEMES[cfg.theme] : THEMES.youtube;
      this.setTheme(cfg.theme);
      this.box.lang = toHtmlLang(cfg.studyLang);
      this.box.style.fontSize = `${cfg.fontSize}px`;
      this.box.style.fontFamily = cfg.fontFamily;
      this.box.style.background = `rgba(${th.subRgb}, ${cfg.bgOpacity / 100})`;
      this.box.style.color = th.subFg;
      this.container.style.bottom = `${cfg.bottomOffset}px`;
    }

    highlightSelection(sel) {
      this.clearHighlight();
      try {
        if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
        const range = sel.getRangeAt(0);
        if (!this.box.contains(range.startContainer) || !this.box.contains(range.endContainer)) return;
        const boxRect = this.box.getBoundingClientRect();
        const rawRects = Array.from(range.getClientRects()).filter(r => r.width > 0 && r.height > 0);
        if (!rawRects.length) return;

        const lines = [];
        rawRects.forEach(r => {
          const prev = lines[lines.length - 1];
          if (prev && Math.abs(r.top - prev.top) < 6) {
            prev.left = Math.min(prev.left, r.left);
            prev.right = Math.max(prev.right, r.right);
            prev.top = Math.min(prev.top, r.top);
            prev.bottom = Math.max(prev.bottom, r.bottom);
            prev.width = prev.right - prev.left;
            prev.height = prev.bottom - prev.top;
          } else {
            lines.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height });
          }
        });

        lines.forEach(r => {
          const d = DOM.el('div', 'ywc-hl');
          const padX = 2, padY = 1;
          d.style.left = `${r.left - boxRect.left - padX}px`;
          d.style.top = `${r.top - boxRect.top - padY}px`;
          d.style.width = `${r.width + (padX * 2)}px`;
          d.style.height = `${r.height + (padY * 2)}px`;
          this.hlLayer.appendChild(d);
        });
      } catch {}
    }

    clearHighlight() { this.hlLayer.textContent = ''; }

    render(lines, isFrozen) {
      if (isFrozen) return;
      const combined = lines.join('\n');
      if (combined === this.currentText) return;
      this.currentText = combined;
      this.box.textContent = '';
      this.box.appendChild(this.hlLayer);
      if (!lines.length) { this.container.style.display = 'none'; return; }

      const IS_WORD = /^[\p{L}\p{N}\p{M}]/u;
      lines.forEach((line, i) => {
        if (i > 0) this.box.appendChild(document.createElement('br'));
        const tokens = DOM.tokenize(line, this.config.studyLang);
        tokens.forEach(token => {
          if (IS_WORD.test(token)) {
            this.box.appendChild(DOM.el('span', 'ywc-w', token));
          } else {
            this.box.appendChild(document.createTextNode(token));
          }
        });
      });
      this.container.style.display = 'block';
    }

    reset() {
      this.currentText = '';
      this.clearHighlight();
      this.box.textContent = '';
      this.box.appendChild(this.hlLayer);
      this.container.style.display = 'none';
    }
  }

  // --- src/ui/subtitle-selection.js ---

  /**
   * Handles pointer drag-selection, word clicks, token snapping, selection
   * highlight syncing, and Escape-to-unfreeze on the subtitle overlay.
   */
  class SubtitleSelectionController {
    constructor({ overlay, isFrozen, isModalOpen, onFreeze, onUnfreeze, onLookup }) {
      this.overlay = overlay;
      this.isFrozen = isFrozen;
      this.isModalOpen = isModalOpen;
      this.onFreeze = onFreeze;
      this.onUnfreeze = onUnfreeze;
      this.onLookup = onLookup;
      this.ac = null;
      this._hlRaf = 0;
      this._downCoords = null;
      this._lastSelTime = 0;
    }

    start() {
      if (this.ac) this.destroy();
      this.ac = new AbortController();
      const { signal } = this.ac;

      this.overlay.container.addEventListener('dragstart', e => {
        e.preventDefault?.();
        this._downCoords = null;
      }, { signal });

      window.addEventListener('dragend', () => {
        this._downCoords = null;
      }, { signal });

      window.addEventListener('blur', () => {
        this._downCoords = null;
      }, { signal });

      this.overlay.container.addEventListener('mousedown', e => {
        if (e.button !== undefined && e.button !== 0) return;
        this._downCoords = { x: e.clientX, y: e.clientY };
        this.overlay.clearHighlight();
        this.onFreeze(true);
      }, { signal });

      // Freeze immediately on touchstart so captions do not advance mid-tap on touchscreens.
      this.overlay.container.addEventListener('touchstart', () => {
        this.overlay.clearHighlight();
        this.onFreeze(true);
      }, { passive: true, signal });

      this.overlay.container.addEventListener('touchend', e => {
        if (!this.isFrozen() || this.isModalOpen()) return;
        const touch = e?.changedTouches && e.changedTouches[0];
        if (!touch || typeof document.elementFromPoint !== 'function') return;
        const endEl = document.elementFromPoint(touch.clientX, touch.clientY);
        if (endEl && !this.overlay.box.contains(endEl)) {
          this.overlay.clearHighlight();
          this.onUnfreeze(true);
        }
      }, { passive: true, signal });

      this.overlay.container.addEventListener('touchcancel', () => {
        if (this.isFrozen() && !this.isModalOpen()) {
          this.overlay.clearHighlight();
          this.onUnfreeze(true);
        }
      }, { passive: true, signal });

      const scheduleHighlightSync = () => {
        if (!this.isFrozen() || this._hlRaf) return;
        this._hlRaf = requestAnimationFrame(() => {
          this._hlRaf = 0;
          this.overlay.highlightSelection(window.getSelection());
        });
      };

      document.addEventListener('selectionchange', scheduleHighlightSync, { signal });
      window.addEventListener('resize', scheduleHighlightSync, { signal });
      document.addEventListener('fullscreenchange', scheduleHighlightSync, { signal });

      window.addEventListener('mouseup', e => {
        if (!this._downCoords) return;
        if (e.button !== undefined && e.button !== 0) return;
        this._downCoords = null;
        const sel = window.getSelection();
        const snapped = DOM.snapSelectionToTokens(this.overlay.box, sel);
        if (!snapped) {
          if (
            sel && !sel.isCollapsed
            && (this.overlay.container.contains(sel.anchorNode) || this.overlay.container.contains(sel.focusNode))
          ) {
            try { sel.removeAllRanges?.(); } catch {}
          }
          this.overlay.clearHighlight();
          // If the user dragged off the subtitle box and released outside without selecting a word, unfreeze.
          if (e.target && !this.overlay.box.contains(e.target)) {
            this.onUnfreeze(true);
          }
          return;
        }
        this.overlay.highlightSelection(sel);
        const selText = sel ? sel.toString().trim() : '';
        // Trigger lookup for drags, double-clicks, AND jittery 1-5px clicks that snapped onto a valid word token.
        if (selText.length > 0 && DOM.hasWordChar(selText)) {
          if (this.overlay.container.contains(sel.anchorNode) || this.overlay.container.contains(sel.focusNode)) {
            this._lastSelTime = Date.now();
            this.onLookup(selText);
          }
        }
      }, { capture: true, signal });

      this.overlay.box.addEventListener('click', e => {
        if (Date.now() - this._lastSelTime < 250) return;
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;
        const wordEl = e.target && typeof e.target.closest === 'function' ? e.target.closest('.ywc-w') : null;
        if (wordEl) {
          const wordText = String(wordEl.textContent || '').trim();
          if (!DOM.hasWordChar(wordText)) return;
          const r = document.createRange();
          r.selectNode(wordEl);
          const s = window.getSelection();
          if (s) {
            s.removeAllRanges();
            s.addRange(r);
            this.overlay.highlightSelection(s);
          }
          this.onLookup(wordText);
        } else {
          this.onUnfreeze(true);
        }
      }, { signal });

      document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && this.isFrozen() && !this.isModalOpen()) {
          e.preventDefault?.();
          e.stopPropagation?.();
          this.onUnfreeze(true);
        }
      }, { signal });
    }

    destroy() {
      if (this._hlRaf) {
        if (typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(this._hlRaf);
        }
        this._hlRaf = 0;
      }
      if (this.ac) {
        this.ac.abort();
        this.ac = null;
      }
      this._downCoords = null;
    }
  }

  // --- src/ui/toast.js ---

  let activeToastCleanup = null;

  function dismissToast() {
    if (activeToastCleanup) {
      activeToastCleanup();
      activeToastCleanup = null;
    }
  }

  function showToast(message, duration = 12000, theme = 'youtube', variant = 'warn') {
    try {
      dismissToast();
      if (typeof document === 'undefined') return null;
      const doc = document;
      const host = DOM.el('div', 'ywc-toast-host');
      host.setAttribute('data-ywc-theme', Object.hasOwn(THEMES, theme) ? theme : 'youtube');
      const shadow = host.attachShadow({ mode: 'closed' });
      const style = DOM.el('style');
      style.textContent = StyleInjector.getToastCss();
      const toast = DOM.el('div', variant === 'info' ? 'ywc-toast ywc-toast-info' : 'ywc-toast', message);
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      shadow.append(style, toast);

      const mount = () => {
        const target = doc.fullscreenElement || doc.body;
        if (target && host.parentNode !== target) target.appendChild(host);
      };
      mount();
      if (!host.isConnected) return null;

      const onFullscreen = () => {
        if (host.isConnected) mount();
      };
      if (typeof doc.addEventListener === 'function') {
        doc.addEventListener('fullscreenchange', onFullscreen);
      }

      const cleanup = () => {
        clearTimeout(timer);
        if (typeof doc.removeEventListener === 'function') {
          doc.removeEventListener('fullscreenchange', onFullscreen);
        }
        if (host.isConnected) host.remove();
        if (activeToastCleanup === cleanup) activeToastCleanup = null;
      };

      const timer = setTimeout(cleanup, duration);
      activeToastCleanup = cleanup;
      return cleanup;
    } catch {
      return null;
    }
  }

  // --- src/ui/translation-popup.js ---

  class TranslationPopup {
    constructor(callbacks, theme) {
      this.callbacks = callbacks;
      this.node = DOM.el('div', 'ywc-pop');
      this.setTheme(theme);
      this.currentTranslationText = '';
      this.isCopying = false;
      this.copyTimeout = null;
      this._copyGen = 0;
      this.initUI();
    }

    setTheme(theme) {
      this.node.setAttribute('data-ywc-theme', Object.hasOwn(THEMES, theme) ? theme : 'youtube');
    }

    setLanguages(studyLang, nativeLang) {
      if (this.srcEl) this.srcEl.lang = toHtmlLang(studyLang);
      if (this.trEl) this.trEl.lang = toHtmlLang(nativeLang);
    }

    initUI() {
      this.node.setAttribute('role', 'region');
      const head = DOM.el('div', 'ywc-head');
      this.srcEl = DOM.el('div', 'ywc-src');
      this.btnSpeak = DOM.el('button', 'ywc-btn', '🔊');
      this.btnSpeak.type = 'button';
      this.btnSave = DOM.el('button', 'ywc-btn', '⭐');
      this.btnSave.type = 'button';
      this.btnSave.setAttribute('aria-pressed', 'false');
      this.btnClose = DOM.el('button', 'ywc-btn', '❌');
      this.btnClose.type = 'button';
      head.append(this.srcEl, this.btnSpeak, this.btnSave, this.btnClose);

      this.readEl = DOM.el('div', 'ywc-read');
      this.trEl = DOM.el('div', 'ywc-tr ywc-tr-static');
      this.trEl.tabIndex = -1;
      this.trEl.setAttribute('aria-live', 'polite');
      this.altEl = DOM.el('div', 'ywc-dict-row');
      this.dictEl = DOM.el('div', 'ywc-dict');
      const foot = DOM.el('div', 'ywc-foot');
      this.badgeEl = DOM.el('span', 'ywc-badge');
      foot.appendChild(this.badgeEl);

      this.node.append(head, this.readEl, this.trEl, this.altEl, this.dictEl, foot);

      ['pointerdown', 'mousedown', 'click', 'dblclick'].forEach(t => {
        this.node.addEventListener(t, e => e.stopPropagation());
      });
      this.node.addEventListener('wheel', e => e.stopPropagation(), { passive: true });

      this.btnSpeak.onclick = () => this.callbacks.onSpeak();
      this.btnSave.onclick = () => this.callbacks.onToggleSave();
      this.btnClose.onclick = () => this.callbacks.onClose();

      const copyTranslation = async () => {
        if (!this.currentTranslationText || this.isCopying) return;
        const gen = ++this._copyGen;
        const textToCopy = this.currentTranslationText;
        this.isCopying = true;
        let copied = false;
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(textToCopy);
            copied = true;
          }
        } catch {}
        if (gen !== this._copyGen) return;
        if (!copied) {
          try {
            const tmp = DOM.el('textarea');
            tmp.value = textToCopy;
            tmp.setAttribute('readonly', '');
            tmp.style.position = 'fixed';
            tmp.style.opacity = '0';
            tmp.style.pointerEvents = 'none';
            const mountTarget = (typeof document !== 'undefined' && (document.fullscreenElement || document.body)) || null;
            if (mountTarget) {
              mountTarget.appendChild(tmp);
              tmp.focus();
              tmp.select();
              copied = Boolean(document.execCommand && document.execCommand('copy'));
              tmp.remove();
            }
          } catch {}
        }
        if (gen !== this._copyGen) return;
        if (copied) {
          this.trEl.textContent = I18n.t('pop_copied');
          clearTimeout(this.copyTimeout);
          this.copyTimeout = setTimeout(() => {
            if (gen !== this._copyGen) return;
            this.trEl.textContent = this.currentTranslationText;
            this.isCopying = false;
          }, 1000);
        } else {
          this.isCopying = false;
        }
      };
      this.trEl.onclick = copyTranslation;
      this.trEl.addEventListener('keydown', e => {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          e.stopPropagation();
          copyTranslation();
        }
      });

      this.updateLocalization();
    }

    updateLocalization() {
      this.node.setAttribute('aria-label', I18n.t('pop_service'));
      this.btnSpeak.title = I18n.t('btn_speak');
      this.btnSpeak.setAttribute('aria-label', I18n.t('btn_speak'));
      this.btnSave.title = I18n.t('btn_save');
      this.btnSave.setAttribute('aria-label', I18n.t('btn_save'));
      this.btnClose.title = I18n.t('btn_close');
      this.btnClose.setAttribute('aria-label', I18n.t('btn_close'));
      this.trEl.title = this.currentTranslationText ? I18n.t('pop_copy_hint') : '';
    }

    _setTranslationCopyable(copyable) {
      this.trEl.classList.toggle('ywc-tr-static', !copyable);
      if (copyable) {
        this.trEl.tabIndex = 0;
        this.trEl.setAttribute('role', 'button');
        this.trEl.title = I18n.t('pop_copy_hint');
      } else {
        this.trEl.tabIndex = -1;
        if (typeof this.trEl.removeAttribute === 'function') this.trEl.removeAttribute('role');
        this.trEl.title = '';
      }
    }

    resetCopyState() {
      this._copyGen++;
      clearTimeout(this.copyTimeout);
      this.copyTimeout = null;
      this.isCopying = false;
    }

    showLoading(text) {
      this.resetCopyState();
      this.currentTranslationText = '';
      this._setTranslationCopyable(false);
      this.srcEl.textContent = text;
      this.readEl.style.display = 'none';
      this.altEl.style.display = 'none';
      this.trEl.textContent = I18n.t('pop_translating');
      this.dictEl.style.display = 'none';
      this.dictEl.textContent = '';
      this.badgeEl.textContent = I18n.t('pop_polling');
      this.updateSaveButton(this.callbacks.isSaved(text));
      this.node.classList.add('ywc-open');
    }

    setProgress(providerName) {
      if (this.node.classList.contains('ywc-open')) this.badgeEl.textContent = `${providerName}...`;
    }

    showResult(text, res) {
      this.resetCopyState();
      this.currentTranslationText = res.main;
      this._setTranslationCopyable(Boolean(res.main));
      this.srcEl.textContent = text;
      this.trEl.textContent = res.main;
      this.badgeEl.textContent = `${I18n.t('pop_service')}: ${res.providerName}`;

      const read = res.translitSrc || '';
      this.readEl.textContent = read ? `[${read}]` : '';
      this.readEl.style.display = read ? 'block' : 'none';

      this.altEl.textContent = '';
      if (res.alts && res.alts.length) {
        this.altEl.style.display = 'block';
        this.altEl.append(
          DOM.el('span', 'ywc-dict-pos', `${I18n.t('pop_alt_label')}: `),
          document.createTextNode(res.alts.join(', '))
        );
      } else {
        this.altEl.style.display = 'none';
      }

      this.dictEl.textContent = '';
      if (res.dict && res.dict.length > 0) {
        this.dictEl.style.display = 'block';
        res.dict.forEach(item => {
          const row = DOM.el('div', 'ywc-dict-row');
          const rawPos = String(item.pos || '').toLowerCase();
          const posKey = Object.hasOwn(POS_MAP, rawPos) ? POS_MAP[rawPos] : null;
          const posLabel = posKey ? I18n.t(posKey) : I18n.t('pos_other');
          row.append(DOM.el('span', 'ywc-dict-pos', `${posLabel}: `), document.createTextNode(item.terms.join(', ')));
          this.dictEl.appendChild(row);
        });
      } else {
        this.dictEl.style.display = 'none';
      }
      this.updateSaveButton(this.callbacks.isSaved(text));
    }

    showError(text, message) {
      this.resetCopyState();
      this.currentTranslationText = '';
      this._setTranslationCopyable(false);
      this.srcEl.textContent = text;
      this.readEl.style.display = 'none';
      this.altEl.style.display = 'none';
      this.trEl.textContent = I18n.t('pop_failed');
      this.dictEl.style.display = 'block';
      this.dictEl.textContent = '';
      String(message || '').split('\n').filter(Boolean).forEach(msg => {
        const row = DOM.el('div', 'ywc-dict-row', msg);
        row.style.color = 'var(--ywc-err)';
        this.dictEl.appendChild(row);
      });
      this.badgeEl.textContent = I18n.t('pop_fail_badge');
      this.updateSaveButton(this.callbacks.isSaved(text));
    }

    updateSaveButton(isSaved) {
      this.btnSave.textContent = '⭐';
      this.btnSave.classList.toggle('ywc-dim', !isSaved);
      this.btnSave.setAttribute('aria-pressed', isSaved ? 'true' : 'false');
    }

    close() { this.resetCopyState(); this.node.classList.remove('ywc-open'); }
    isOpen() { return this.node.classList.contains('ywc-open'); }
  }

  // --- src/utils/zip-writer.js ---

  class ZipWriter {
    static _crc32Table = (() => {
      const table = new Uint32Array(256);
      for (let i = 0; i < 256; i++) {
        let c = i;
        for (let j = 0; j < 8; j++) {
          c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        table[i] = c >>> 0;
      }
      return table;
    })();

    constructor() {
      this.files = [];
    }

    add(filename, content, { method = 0, compressedData = null } = {}) {
      const data = content instanceof Uint8Array
        ? content
        : new TextEncoder().encode(String(content ?? ''));
      const nameBytes = new TextEncoder().encode(filename);
      const payload = (method === 8 && compressedData instanceof Uint8Array) ? compressedData : data;
      const finalMethod = (method === 8 && compressedData instanceof Uint8Array) ? 8 : 0;
      this.files.push({ nameBytes, data, payload, method: finalMethod });
    }

    static crc32(buf) {
      let crc = 0xffffffff;
      for (let i = 0; i < buf.length; i++) {
        crc = this._crc32Table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
      }
      return (crc ^ 0xffffffff) >>> 0;
    }

    toBlob() {
      const fileParts = [];
      const cdParts = [];
      let offset = 0;
      // Valid deterministic DOS date: 1980-01-01 (day=1, month=1, year=0 -> 0x0021).
      const dosTime = 0x0000;
      const dosDate = 0x0021;

      for (const f of this.files) {
        const crc = ZipWriter.crc32(f.data);
        const rawSize = f.data.length;
        const compSize = f.payload.length;

        const lh = new Uint8Array(30);
        const lv = new DataView(lh.buffer);
        lv.setUint32(0, 0x04034b50, true);
        lv.setUint16(4, 20, true);
        lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
        lv.setUint16(8, f.method, true);
        lv.setUint16(10, dosTime, true);
        lv.setUint16(12, dosDate, true);
        lv.setUint32(14, crc, true);
        lv.setUint32(18, compSize, true);
        lv.setUint32(22, rawSize, true);
        lv.setUint16(26, f.nameBytes.length, true);

        fileParts.push(lh, f.nameBytes, f.payload);

        const cd = new Uint8Array(46);
        const cv = new DataView(cd.buffer);
        cv.setUint32(0, 0x02014b50, true);
        cv.setUint16(4, 20, true);
        cv.setUint16(6, 20, true);
        cv.setUint16(8, 0x0800, true); // UTF-8 filename flag
        cv.setUint16(10, f.method, true);
        cv.setUint16(12, dosTime, true);
        cv.setUint16(14, dosDate, true);
        cv.setUint32(16, crc, true);
        cv.setUint32(20, compSize, true);
        cv.setUint32(24, rawSize, true);
        cv.setUint16(28, f.nameBytes.length, true);
        cv.setUint32(42, offset, true);

        cdParts.push(cd, f.nameBytes);
        offset += 30 + f.nameBytes.length + compSize;
      }

      const cdOffset = offset;
      let cdSize = 0;
      for (const p of cdParts) cdSize += p.length;

      const eocd = new Uint8Array(22);
      const ev = new DataView(eocd.buffer);
      ev.setUint32(0, 0x06054b50, true);
      ev.setUint16(8, this.files.length, true);
      ev.setUint16(10, this.files.length, true);
      ev.setUint32(12, cdSize, true);
      ev.setUint32(16, cdOffset, true);

      return new Blob([...fileParts, ...cdParts, eocd], { type: 'application/zip' });
    }
  }

  // --- src/utils/anki-exporter.js ---

  class AnkiExporter {
    static entryToLine(x, videoLinkLabel, studyLang = '') {
      const cleanWord = String(x.w || '').replace(/[\t\r\n]+/g, ' ').trim();
      const cleanTr = String(x.tr || '').replace(/[\t\r\n]+/g, ' ').trim();
      const cleanRead = String(x.read || '').replace(/[\t\r\n]+/g, ' ').trim();
      const cleanCtx = String(x.ctx || '').replace(/[\t\r\n]+/g, ' ').trim();
      // Prevent Anki from treating lines starting with '#' as comments/directives.
      const safeWord = DOM.escapeHtml(cleanWord).replace(/^#/, '&#35;');
      const safeTr = DOM.escapeHtml(cleanTr);
      const safeRead = DOM.escapeHtml(cleanRead);
      const ctxHtml = DOM.formatAnkiContext(cleanCtx, cleanWord, studyLang);
      const safeUrl = DOM.parseSafeVideoUrl(x.url);

      let back = '';
      if (safeRead) back += `<span style="color:#a1a1aa;">[${safeRead}]</span><br>`;
      back += safeTr;
      if (ctxHtml) back += `<br><br><i>${ctxHtml}</i>`;
      if (safeUrl) back += `<br><a href="${DOM.escapeHtml(safeUrl)}">${DOM.escapeHtml(videoLinkLabel)}</a>`;
      return `${safeWord}\t${back}`;
    }

    static buildDeckText(entries, videoLinkLabel, studyLang = '') {
      const lines = ['#separator:tab', '#html:true'];
      (Array.isArray(entries) ? entries : []).forEach(x => {
        if (isValidWord(x)) lines.push(this.entryToLine(x, videoLinkLabel, studyLang));
      });
      return lines.join('\n');
    }

    static safeDeckFilename(pair) {
      const safePair = PAIR_RE.test(pair) ? pair : 'deck';
      return `anki-${safePair}.txt`;
    }

    static buildBackupZip(wordsMap, videoLinkLabel) {
      const zip = new ZipWriter();
      let totalCount = 0;
      const map = (wordsMap && typeof wordsMap === 'object' && !Array.isArray(wordsMap)) ? wordsMap : {};

      Object.keys(map).sort().forEach(pair => {
        if (!PAIR_RE.test(pair)) return;
        const entries = Array.isArray(map[pair]) ? map[pair].filter(x => isValidWord(x)) : [];
        if (!entries.length) return;
        totalCount += entries.length;
        zip.add(`anki-${pair}.txt`, this.buildDeckText(entries, videoLinkLabel, studyLangFromPair(pair)));
      });

      return { blob: totalCount > 0 ? zip.toBlob() : null, totalCount };
    }
  }

  // --- src/ui/vocabulary-modal.js ---

  const MAX_IMPORT_JSON_BYTES = 5_000_000;
  const LIST_PAGE_SIZE = 100;
  const LIST_DEBOUNCE_THRESHOLD = 150;

  class VocabularyModal extends BaseModal {
    constructor(opts) {
      super(I18n.t('vocab_title'), {
        theme: opts.theme,
        onOpen: opts.onOpen,
        onClose: opts.onClose,
      });
      this.opts = opts;
      this.cardKeyHandler = null;
      this.clearConfirmTimer = null;
      this.copyBtnTimer = null;
      this._searchDebounceTimer = null;
      this.pairPills = new Map();
      this.exportTa = null;
      this.btnCopy = null;
      this.btnDl = null;
      this.btnDlAll = null;
      this.btnDlJson = null;
      this.btnClear = null;
      this._renderListItems = null;
      this._rebuildFlashcardPanel = null;
      this._cardsDirty = false;
      this._cardsEmpty = true;
      this._listDirty = false;
      this._exportDirty = false;
      this._currentCardKey = '';
      this._currentCardFlipped = false;
      this._activeTab = 'cards';

      this.wordsMap = opts.getWordsMap();
      this.pair = opts.initialPair;
      this.pairs = Object.keys(this.wordsMap)
        .filter(k => PAIR_RE.test(k) && Array.isArray(this.wordsMap[k]) && this.wordsMap[k].some(x => isValidWord(x)))
        .sort();
      if (!this.pairs.includes(this.pair)) this.pairs.unshift(this.pair);
      this.loadPair(this.pair);

      if (typeof this.opts.onOpenSettings === 'function') {
        const btnHdrSettings = DOM.el('button', 'ywc-btn ywc-btn-hdr-settings', '⚙️ ' + I18n.t('btn_settings'));
        btnHdrSettings.type = 'button';
        btnHdrSettings.title = I18n.t('btn_settings');
        btnHdrSettings.onclick = () => {
          this.close({ handoff: true, resumeVideo: false });
          this.opts.onOpenSettings();
        };
        this.actionsWrap.insertBefore(btnHdrSettings, this.btnX);
      }

      this.render();
    }

    pairLabel(p) {
      const [s, n] = String(p).split('-');
      return `${(s || '').toUpperCase()} → ${(n || '').toUpperCase()}`;
    }

    loadPair(pair) {
      this.pair = pair;
      const raw = Object.hasOwn(this.wordsMap, pair) ? this.wordsMap[pair] : null;
      this.list = Array.isArray(raw) ? raw.filter(x => isValidWord(x)) : [];
    }

    _addPairPill(pair) {
      if (this.pairPills.has(pair)) return this.pairPills.get(pair);
      const count = Object.hasOwn(this.wordsMap, pair) && Array.isArray(this.wordsMap[pair])
        ? this.wordsMap[pair].filter(x => isValidWord(x)).length : 0;
      const pill = DOM.el('button', `ywc-pair-pill ${pair === this.pair ? 'active' : ''}`, `${this.pairLabel(pair)} (${count})`);
      pill.type = 'button';
      pill.setAttribute('aria-pressed', pair === this.pair ? 'true' : 'false');
      this.pairPills.set(pair, pill);
      pill.onclick = () => {
        this.pairBar.querySelectorAll('.ywc-pair-pill').forEach(el => {
          el.classList.remove('active');
          el.setAttribute('aria-pressed', 'false');
        });
        pill.classList.add('active');
        pill.setAttribute('aria-pressed', 'true');
        this.switchPair(pair);
      };
      if (this.pairBar) this.pairBar.appendChild(pill);
      return pill;
    }

    _wordsSignature(list) {
      return list.map(x => `${x.w}\u0000${x.tr || ''}\u0000${x.read || ''}\u0000${x.ctx || ''}\u0000${x.url || ''}`).join('\u0001');
    }

    syncExternalWords(wordsMap) {
      const prevSig = this._wordsSignature(this.list);
      this.wordsMap = (wordsMap && typeof wordsMap === 'object' && !Array.isArray(wordsMap)) ? wordsMap : {};
      const externalPairs = Object.keys(this.wordsMap)
        .filter(k => PAIR_RE.test(k) && Array.isArray(this.wordsMap[k]) && this.wordsMap[k].some(x => isValidWord(x)))
        .sort();
      externalPairs.forEach(p => {
        if (!this.pairPills.has(p)) {
          if (!this.pairs.includes(p)) this.pairs.push(p);
          this._addPairPill(p);
        }
      });
      this.pairs.forEach(p => this.updatePairPill(p));
      this.loadPair(this.pair);
      const nextSig = this._wordsSignature(this.list);
      if (nextSig !== prevSig) {
        this._cardsDirty = true;
        if (this._activeTab === 'cards' && this._rebuildFlashcardPanel) {
          this._rebuildFlashcardPanel();
        }
      }
      if (this._activeTab === 'list' && this._renderListItems) {
        this._renderListItems();
        this._listDirty = false;
      } else {
        this._listDirty = true;
      }
      this.refreshExportContent();
    }

    updatePairPill(pair) {
      const pill = this.pairPills.get(pair);
      if (pill) {
        const count = Object.hasOwn(this.wordsMap, pair) && Array.isArray(this.wordsMap[pair])
          ? this.wordsMap[pair].filter(x => isValidWord(x)).length : 0;
        pill.textContent = `${this.pairLabel(pair)} (${count})`;
      }
    }

    refreshExportContent(force = false) {
      if (this.exportTa) {
        if (force || this._activeTab === 'export') {
          this.exportTa.value = AnkiExporter.buildDeckText(
            this.list,
            I18n.t('anki_video_link'),
            studyLangFromPair(this.pair)
          );
          this._exportDirty = false;
        } else {
          this._exportDirty = true;
        }
      }
      const isEmpty = this.list.length === 0;
      const hasAnyWords = Object.keys(this.wordsMap).some(
        k => PAIR_RE.test(k) && Array.isArray(this.wordsMap[k]) && this.wordsMap[k].some(x => isValidWord(x))
      );
      if (this.btnCopy) this.btnCopy.disabled = isEmpty;
      if (this.btnDl) this.btnDl.disabled = isEmpty;
      if (this.btnDlAll) this.btnDlAll.disabled = !hasAnyWords;
      if (this.btnDlJson) this.btnDlJson.disabled = !hasAnyWords;
      if (this.btnClear) this.btnClear.disabled = isEmpty;
    }

    switchPair(pair, keepTab = false) {
      if (this.cardKeyHandler) {
        window.removeEventListener('keydown', this.cardKeyHandler, true);
        this.cardKeyHandler = null;
      }
      clearTimeout(this.clearConfirmTimer);
      this.clearConfirmTimer = null;
      clearTimeout(this.copyBtnTimer);
      this.copyBtnTimer = null;
      clearTimeout(this._searchDebounceTimer);
      this._searchDebounceTimer = null;
      this._currentCardKey = '';
      this._currentCardFlipped = false;
      if (!keepTab) this._activeTab = 'cards';
      if (this.contentWrap) this.contentWrap.remove();
      this.wordsMap = this.opts.getWordsMap();
      this.loadPair(pair);
      this.renderBody();
    }

    render() {
      this.pairBar = DOM.el('div', 'ywc-pair-bar');
      this.pairs.forEach(p => this._addPairPill(p));
      this.modal.appendChild(this.pairBar);

      this.renderBody();
    }

    renderBody() {
      this.contentWrap = DOM.el('div');
      const tabs = DOM.el('div', 'ywc-tabs');
      tabs.setAttribute('role', 'tablist');
      const tabOrder = ['cards', 'list', 'export'];
      const tabBtns = {
        cards: DOM.el('button', 'ywc-tab', I18n.t('tab_cards')),
        list: DOM.el('button', 'ywc-tab', I18n.t('tab_list')),
        export: DOM.el('button', 'ywc-tab', I18n.t('tab_export')),
      };
      tabOrder.forEach(name => {
        const b = tabBtns[name];
        b.type = 'button';
        b.id = `ywc-vocab-tab-${name}`;
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-controls', `ywc-vocab-panel-${name}`);
      });
      tabs.append(tabBtns.cards, tabBtns.list, tabBtns.export);

      const panels = {
        cards: this.createFlashcardTab(),
        list: this.createListTab(),
        export: this.createExportTab(),
      };
      tabOrder.forEach(name => {
        const p = panels[name];
        p.id = `ywc-vocab-panel-${name}`;
        p.setAttribute('role', 'tabpanel');
        p.setAttribute('aria-labelledby', `ywc-vocab-tab-${name}`);
      });
      this._cardsDirty = false;

      this._rebuildFlashcardPanel = () => {
        if (this.cardKeyHandler) {
          window.removeEventListener('keydown', this.cardKeyHandler, true);
          this.cardKeyHandler = null;
        }
        const oldPanel = panels.cards;
        const nextPanel = this.createFlashcardTab();
        nextPanel.id = 'ywc-vocab-panel-cards';
        nextPanel.setAttribute('role', 'tabpanel');
        nextPanel.setAttribute('aria-labelledby', 'ywc-vocab-tab-cards');
        nextPanel.classList.toggle('active', this._activeTab === 'cards');
        if (oldPanel && oldPanel.parentNode === this.contentWrap) {
          this.contentWrap.insertBefore(nextPanel, oldPanel);
          oldPanel.remove();
        }
        panels.cards = nextPanel;
        this._cardsDirty = false;
        if (this._activeTab === 'cards' && this.cardKeyHandler) {
          window.removeEventListener('keydown', this.cardKeyHandler, true);
          window.addEventListener('keydown', this.cardKeyHandler, true);
        }
      };

      const activateTab = name => {
        this._activeTab = name;
        if (name === 'cards' && this._cardsDirty && this._rebuildFlashcardPanel) {
          this._rebuildFlashcardPanel();
        }
        if (name === 'export' && this._exportDirty) {
          this.refreshExportContent(true);
        }
        if (name === 'list' && this._listDirty && this._renderListItems) {
          this._renderListItems();
          this._listDirty = false;
        }
        Object.entries(tabBtns).forEach(([k, b]) => {
          const isActive = k === name;
          b.classList.toggle('active', isActive);
          b.setAttribute('aria-selected', isActive ? 'true' : 'false');
          b.tabIndex = isActive ? 0 : -1;
        });
        Object.entries(panels).forEach(([k, p]) => p.classList.toggle('active', k === name));
        if (this.cardKeyHandler) {
          window.removeEventListener('keydown', this.cardKeyHandler, true);
          if (name === 'cards') window.addEventListener('keydown', this.cardKeyHandler, true);
        }
      };

      tabOrder.forEach((name, i) => {
        tabBtns[name].onclick = () => activateTab(name);
        tabBtns[name].addEventListener('keydown', e => {
          if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
          e.preventDefault();
          const nextIdx = e.key === 'Home' ? 0
            : e.key === 'End' ? tabOrder.length - 1
            : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabOrder.length) % tabOrder.length;
          const nextName = tabOrder[nextIdx];
          activateTab(nextName);
          tabBtns[nextName].focus();
        });
      });

      activateTab(this._activeTab || 'cards');
      this.contentWrap.append(tabs, panels.cards, panels.list, panels.export);
      this.modal.appendChild(this.contentWrap);
    }

    createFlashcardTab() {
      const fcContent = DOM.el('div', 'ywc-tab-content');
      if (this.list.length === 0) {
        this._cardsEmpty = true;
        this._currentCardKey = '';
        this._currentCardFlipped = false;
        fcContent.appendChild(DOM.el('div', 'ywc-desc', I18n.t('vocab_empty')));
        return fcContent;
      }
      this._cardsEmpty = false;
      const [pairStudy, pairNative] = String(this.pair).split('-');
      const shuffled = [...this.list];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      // Preserve the currently studied card across background sync rebuilds if it still exists.
      let idx = 0;
      let isFlipped = false;
      if (this._currentCardKey) {
        const keepIdx = shuffled.findIndex(x => normalizeWordKey(x.w, pairStudy) === this._currentCardKey);
        if (keepIdx >= 0) {
          if (keepIdx > 0) [shuffled[0], shuffled[keepIdx]] = [shuffled[keepIdx], shuffled[0]];
          isFlipped = this._currentCardFlipped;
        }
      }
      const cardBox = DOM.el('div', 'ywc-card-box');
      cardBox.tabIndex = 0;
      cardBox.setAttribute('role', 'button');
      cardBox.setAttribute('aria-label', I18n.t('btn_flip'));
      const wEl = DOM.el('div', 'ywc-card-word');
      wEl.lang = toHtmlLang(pairStudy);
      const readEl = DOM.el('div', 'ywc-read');
      const trEl = DOM.el('div', 'ywc-card-tr');
      trEl.lang = toHtmlLang(pairNative);
      const ctxEl = DOM.el('div', 'ywc-card-ctx');
      ctxEl.lang = toHtmlLang(pairStudy);
      const urlEl = DOM.el('a', 'ywc-link ywc-card-url');
      const hintEl = DOM.el('div', 'ywc-card-hint');
      cardBox.append(wEl, readEl, trEl, ctxEl, urlEl, hintEl);

      const renderCard = () => {
        const item = shuffled[idx];
        this._currentCardKey = item ? normalizeWordKey(item.w, pairStudy) : '';
        this._currentCardFlipped = isFlipped;
        wEl.textContent = item.w;
        if (isFlipped) {
          if (item.read) {
            readEl.textContent = `[${item.read}]`;
            readEl.style.display = 'block';
          } else {
            readEl.style.display = 'none';
          }
          trEl.style.display = 'block';
          ctxEl.style.display = 'block';
          trEl.textContent = item.tr;
          DOM.safeHighlight(ctxEl, item.ctx, item.w, pairStudy);
          const safeUrl = DOM.parseSafeVideoUrl(item.url);
          if (safeUrl) {
            urlEl.style.display = 'inline-flex';
            urlEl.href = safeUrl; urlEl.target = '_blank'; urlEl.rel = 'noopener noreferrer';
            urlEl.textContent = I18n.t('watch_moment');
            urlEl.onclick = e => e.stopPropagation();
          } else urlEl.style.display = 'none';
          hintEl.textContent = `${idx + 1} / ${shuffled.length} ${I18n.t('card_trans_shown')}`;
        } else {
          readEl.style.display = 'none';
          trEl.style.display = 'none';
          ctxEl.style.display = 'none';
          urlEl.style.display = 'none';
          hintEl.textContent = `${idx + 1} / ${shuffled.length} ${I18n.t('card_check_hint')}`;
        }
      };
      const flipCard = () => { isFlipped = !isFlipped; renderCard(); };
      const nextCard = () => { idx = (idx + 1) % shuffled.length; isFlipped = false; renderCard(); };
      const prevCard = () => { idx = (idx - 1 + shuffled.length) % shuffled.length; isFlipped = false; renderCard(); };
      const speakCurrentCard = () => {
        const item = shuffled[idx];
        if (item && typeof this.opts.onSpeak === 'function') {
          this.opts.onSpeak(item.w, pairStudy);
        }
      };
      const deleteCurrentCard = () => {
        const item = shuffled[idx];
        if (!item) return;
        this.list = this.opts.onDeleteWord(item.w, this.pair);
        this.wordsMap = this.opts.getWordsMap();
        this.updatePairPill(this.pair);
        this._listDirty = true;
        this.refreshExportContent();
        shuffled.splice(idx, 1);
        if (shuffled.length === 0) {
          this._cardsEmpty = true;
          this._currentCardKey = '';
          this._currentCardFlipped = false;
          if (this.cardKeyHandler) {
            window.removeEventListener('keydown', this.cardKeyHandler, true);
            this.cardKeyHandler = null;
          }
          fcContent.textContent = '';
          fcContent.appendChild(DOM.el('div', 'ywc-desc', I18n.t('vocab_empty')));
          this.modal.focus();
          return;
        }
        if (idx >= shuffled.length) idx = 0;
        isFlipped = false;
        renderCard();
      };

      cardBox.onclick = flipCard;
      renderCard();

      const navBar = DOM.el('div', 'ywc-card-nav');
      const btnPrev = DOM.el('button', 'ywc-btn', I18n.t('btn_prev')); btnPrev.type = 'button'; btnPrev.onclick = prevCard;
      const btnFlip = DOM.el('button', 'ywc-btn', I18n.t('btn_flip')); btnFlip.type = 'button'; btnFlip.onclick = flipCard;
      const btnNext = DOM.el('button', 'ywc-btn ywc-act', I18n.t('btn_next')); btnNext.type = 'button'; btnNext.onclick = nextCard;
      navBar.append(btnPrev, btnFlip, btnNext);

      if (typeof this.opts.onSpeak === 'function') {
        const btnSpeak = DOM.el('button', 'ywc-btn', '🔊');
        btnSpeak.type = 'button';
        btnSpeak.title = I18n.t('btn_speak');
        btnSpeak.setAttribute('aria-label', I18n.t('btn_speak'));
        btnSpeak.onclick = speakCurrentCard;
        navBar.appendChild(btnSpeak);
      }

      const btnDel = DOM.el('button', 'ywc-btn ywc-btn-danger-ghost', '🗑');
      btnDel.type = 'button';
      btnDel.title = I18n.t('btn_delete_word');
      btnDel.setAttribute('aria-label', I18n.t('btn_delete_word'));
      btnDel.onclick = deleteCurrentCard;
      navBar.appendChild(btnDel);

      const subHint = DOM.el('div', 'ywc-card-subhint', I18n.t('card_subhint'));
      const warn = DOM.el('div', 'ywc-backup-warn', I18n.t('backup_warning'));
      fcContent.append(cardBox, navBar, subHint, warn);

      this.cardKeyHandler = e => {
        if (!fcContent.classList.contains('active')) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
        const t = path.includes(this.host) ? (this.shadow.activeElement || e.target) : e.target;
        const tag = (t && t.tagName) ? t.tagName : '';
        if (/^(INPUT|SELECT|TEXTAREA)$/.test(tag)) return;
        if ((e.code === 'Space' || e.code === 'Enter') && (tag === 'BUTTON' || tag === 'A')) return;
        if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); e.stopPropagation(); flipCard(); }
        else if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); e.stopPropagation(); nextCard(); }
        else if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); e.stopPropagation(); prevCard(); }
        else if (e.code === 'KeyS') { e.preventDefault(); e.stopPropagation(); speakCurrentCard(); }
      };
      return fcContent;
    }

    createListTab() {
      const listContent = DOM.el('div', 'ywc-tab-content');
      const searchInp = DOM.el('input', 'ywc-input ywc-search-input');
      searchInp.type = 'search';
      searchInp.placeholder = I18n.t('search_placeholder');
      searchInp.setAttribute('aria-label', I18n.t('search_placeholder'));

      const rowsWrap = DOM.el('div', 'ywc-word-list');
      const [pairStudy, pairNative] = String(this.pair).split('-');
      let visibleLimit = LIST_PAGE_SIZE;

      const renderRows = ({ resetLimit = false } = {}) => {
        if (resetLimit) visibleLimit = LIST_PAGE_SIZE;
        rowsWrap.textContent = '';
        if (!this.list.length) {
          rowsWrap.appendChild(DOM.el('div', 'ywc-desc', I18n.t('vocab_empty')));
          return;
        }
        const qStudy = normalizeWordKey(searchInp.value, pairStudy);
        const qNative = normalizeWordKey(searchInp.value, pairNative);
        const qRead = normalizeWordKey(searchInp.value, 'en');
        const filtered = (qStudy || qNative || qRead)
          ? this.list.filter(item => (
            (qStudy && normalizeWordKey(item.w, pairStudy).includes(qStudy))
            || (qNative && normalizeWordKey(item.tr, pairNative).includes(qNative))
            || (qRead && normalizeWordKey(item.read, 'en').includes(qRead))
            || (qStudy && normalizeWordKey(item.ctx, pairStudy).includes(qStudy))
          ))
          : this.list;

        if (!filtered.length) {
          rowsWrap.appendChild(DOM.el('div', 'ywc-desc', I18n.t('list_no_matches')));
          return;
        }

        // Show newest words first and cap initial DOM nodes for large dictionaries.
        const reversed = [...filtered].reverse();
        const slice = reversed.slice(0, visibleLimit);
        slice.forEach(item => {
          const row = DOM.el('div', 'ywc-word-row');
          const main = DOM.el('div', 'ywc-word-row-main');

          const headLine = DOM.el('div', 'ywc-word-row-head');
          const wSpan = DOM.el('span', 'ywc-word-row-w', item.w);
          wSpan.lang = toHtmlLang(pairStudy);
          headLine.appendChild(wSpan);
          if (item.read) {
            headLine.appendChild(DOM.el('span', 'ywc-word-row-read', `[${item.read}]`));
          }
          main.appendChild(headLine);

          if (item.tr) {
            const trEl = DOM.el('div', 'ywc-word-row-tr', item.tr);
            trEl.lang = toHtmlLang(pairNative);
            main.appendChild(trEl);
          }

          if (item.ctx) {
            const ctxEl = DOM.el('div', 'ywc-word-row-ctx');
            ctxEl.lang = toHtmlLang(pairStudy);
            DOM.safeHighlight(ctxEl, item.ctx, item.w, pairStudy);
            main.appendChild(ctxEl);
          }

          const actions = DOM.el('div', 'ywc-word-row-actions');
          const safeUrl = DOM.parseSafeVideoUrl(item.url);
          if (safeUrl) {
            const link = DOM.el('a', 'ywc-mini ywc-link', '▶');
            link.href = safeUrl;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.title = I18n.t('watch_moment');
            link.setAttribute('aria-label', I18n.t('watch_moment'));
            actions.appendChild(link);
          }

          if (typeof this.opts.onSpeak === 'function') {
            const btnSpeak = DOM.el('button', 'ywc-mini', '🔊');
            btnSpeak.type = 'button';
            btnSpeak.title = I18n.t('btn_speak');
            btnSpeak.setAttribute('aria-label', I18n.t('btn_speak'));
            btnSpeak.onclick = () => this.opts.onSpeak(item.w, pairStudy);
            actions.appendChild(btnSpeak);
          }

          const btnDel = DOM.el('button', 'ywc-mini ywc-btn-danger-ghost', '🗑');
          btnDel.type = 'button';
          btnDel.title = I18n.t('btn_delete_word');
          btnDel.setAttribute('aria-label', I18n.t('btn_delete_word'));
          btnDel.onclick = () => {
            this.list = this.opts.onDeleteWord(item.w, this.pair);
            this.wordsMap = this.opts.getWordsMap();
            this._cardsDirty = true;
            this.updatePairPill(this.pair);
            this.refreshExportContent();
            renderRows();
          };
          actions.appendChild(btnDel);

          row.append(main, actions);
          rowsWrap.appendChild(row);
        });

        const remaining = reversed.length - slice.length;
        if (remaining > 0) {
          const btnMore = DOM.el('button', 'ywc-btn ywc-list-more', `${I18n.t('list_show_more')} (+${remaining})`);
          btnMore.type = 'button';
          btnMore.onclick = () => {
            visibleLimit += LIST_PAGE_SIZE;
            renderRows();
          };
          rowsWrap.appendChild(btnMore);
        }
      };

      searchInp.oninput = () => {
        clearTimeout(this._searchDebounceTimer);
        this._searchDebounceTimer = null;
        if (this.list.length > LIST_DEBOUNCE_THRESHOLD) {
          this._searchDebounceTimer = setTimeout(() => {
            this._searchDebounceTimer = null;
            if (!this.isClosed) renderRows({ resetLimit: true });
          }, 100);
        } else {
          renderRows({ resetLimit: true });
        }
      };
      this._renderListItems = () => renderRows();
      if (this._activeTab === 'list') {
        renderRows({ resetLimit: true });
        this._listDirty = false;
      } else {
        this._listDirty = true;
      }
      listContent.append(searchInp, rowsWrap);
      return listContent;
    }

    downloadBlob(blob, filename) {
      const url = URL.createObjectURL(blob);
      const a = DOM.el('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }

    createExportTab() {
      const exContent = DOM.el('div', 'ywc-tab-content');
      const ta = DOM.el('textarea', 'ywc-input');
      ta.style.height = '20vh';
      ta.style.fontFamily = 'monospace';
      ta.style.fontSize = '12px';
      ta.readOnly = true;
      this.exportTa = ta;

      const exBar = DOM.el('div', 'ywc-foot');
      const btnCopy = DOM.el('button', 'ywc-btn', I18n.t('btn_copy'));
      btnCopy.type = 'button';
      this.btnCopy = btnCopy;
      btnCopy.onclick = async () => {
        if (this.list.length === 0) return;
        if (this._exportDirty) this.refreshExportContent(true);
        let copied = false;
        try {
          await navigator.clipboard.writeText(ta.value);
          copied = true;
        } catch {
          try {
            ta.focus();
            ta.select();
            copied = document.execCommand('copy');
          } catch {}
        }
        if (copied && !this.isClosed && btnCopy.isConnected) {
          btnCopy.textContent = I18n.t('btn_copied');
          clearTimeout(this.copyBtnTimer);
          this.copyBtnTimer = setTimeout(() => {
            if (!this.isClosed && btnCopy.isConnected) btnCopy.textContent = I18n.t('btn_copy');
          }, 2000);
        }
      };

      const btnDl = DOM.el('button', 'ywc-btn ywc-act', I18n.t('btn_dl_anki'));
      btnDl.type = 'button';
      this.btnDl = btnDl;
      btnDl.onclick = () => {
        if (this.list.length === 0) return;
        if (this._exportDirty) this.refreshExportContent(true);
        const blob = new Blob([ta.value], { type: 'text/plain;charset=utf-8' });
        this.downloadBlob(blob, AnkiExporter.safeDeckFilename(this.pair));
      };

      const btnDlAll = DOM.el('button', 'ywc-btn', I18n.t('btn_dl_all'));
      btnDlAll.type = 'button';
      this.btnDlAll = btnDlAll;
      btnDlAll.onclick = () => {
        const { blob } = AnkiExporter.buildBackupZip(this.opts.getWordsMap(), I18n.t('anki_video_link'));
        if (!blob) return;
        this.downloadBlob(blob, `youtube-words-backup-${DOM.today()}.zip`);
      };

      const btnDlJson = DOM.el('button', 'ywc-btn', I18n.t('btn_dl_json'));
      btnDlJson.type = 'button';
      this.btnDlJson = btnDlJson;
      btnDlJson.onclick = () => {
        const rawMap = this.opts.getWordsMap();
        const cleanWords = {};
        if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
          Object.keys(rawMap).sort().forEach(p => {
            if (!PAIR_RE.test(p) || !Array.isArray(rawMap[p])) return;
            const valid = rawMap[p].filter(x => isValidWord(x));
            if (valid.length) cleanWords[p] = valid;
          });
        }
        const payload = {
          format: 'yt-word-catcher-backup',
          version: 1,
          exportedAt: new Date().toISOString(),
          words: cleanWords,
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
        this.downloadBlob(blob, `youtube-words-backup-${DOM.today()}.json`);
      };

      const importStatus = DOM.el('div', 'ywc-import-status');
      let btnImportJson = null;
      if (typeof this.opts.onImportBackup === 'function') {
        const fileInp = DOM.el('input');
        fileInp.type = 'file';
        fileInp.accept = '.json,application/json';
        fileInp.style.display = 'none';
        fileInp.onchange = async () => {
          const file = fileInp.files && fileInp.files[0];
          fileInp.value = '';
          if (!file) return;
          if (file.size > MAX_IMPORT_JSON_BYTES) {
            importStatus.textContent = I18n.t('import_err');
            importStatus.className = 'ywc-import-status ywc-import-err';
            return;
          }
          try {
            const text = await file.text();
            if (this.isClosed) return;
            const parsed = JSON.parse(text);
            const res = this.opts.onImportBackup(parsed);
            if (this.isClosed) return;
            if (!res || !res.valid) {
              importStatus.textContent = I18n.t('import_err');
              importStatus.className = 'ywc-import-status ywc-import-err';
              return;
            }
            if (res.added > 0 && typeof this.opts.onFlushWrite === 'function') {
              const persisted = await this.opts.onFlushWrite();
              if (this.isClosed) return;
              if (persisted === false) {
                this.syncExternalWords(this.opts.getWordsMap());
                importStatus.textContent = I18n.t('storage_write_err');
                importStatus.className = 'ywc-import-status ywc-import-err';
                return;
              }
            }
            this.syncExternalWords(this.opts.getWordsMap());
            importStatus.textContent = `${I18n.t('import_ok')}: +${res.added} (${res.skipped} ${I18n.t('import_skipped')})`;
            importStatus.className = 'ywc-import-status ywc-import-ok';
          } catch {
            if (this.isClosed) return;
            importStatus.textContent = I18n.t('import_err');
            importStatus.className = 'ywc-import-status ywc-import-err';
          }
        };

        btnImportJson = DOM.el('button', 'ywc-btn', I18n.t('btn_import_json'));
        btnImportJson.type = 'button';
        btnImportJson.onclick = () => fileInp.click();
        exContent.appendChild(fileInp);
      }

      const btnClear = DOM.el('button', 'ywc-btn', I18n.t('btn_clear_vocab'));
      btnClear.type = 'button';
      this.btnClear = btnClear;
      let clearArmed = false;
      const resetClearButton = () => {
        clearArmed = false;
        clearTimeout(this.clearConfirmTimer);
        this.clearConfirmTimer = null;
        btnClear.textContent = I18n.t('btn_clear_vocab');
        btnClear.classList.remove('ywc-btn-danger');
      };
      btnClear.onclick = () => {
        if (this.list.length === 0) return;
        if (!clearArmed) {
          clearArmed = true;
          btnClear.textContent = I18n.t('btn_clear_confirm');
          btnClear.classList.add('ywc-btn-danger');
          clearTimeout(this.clearConfirmTimer);
          this.clearConfirmTimer = setTimeout(resetClearButton, 4000);
          return;
        }
        resetClearButton();
        this.opts.onClearPair(this.pair);
        this.wordsMap = this.opts.getWordsMap();
        this.list = [];
        this.updatePairPill(this.pair);
        this.switchPair(this.pair, true);
        this.modal.focus();
      };

      this.refreshExportContent(false);
      exBar.append(btnCopy, btnDl, btnDlAll, btnDlJson);
      if (btnImportJson) exBar.appendChild(btnImportJson);
      exBar.appendChild(btnClear);
      exContent.append(ta, exBar, importStatus);
      return exContent;
    }

    close(opts = {}) {
      if (this.cardKeyHandler) {
        window.removeEventListener('keydown', this.cardKeyHandler, true);
        this.cardKeyHandler = null;
      }
      clearTimeout(this.clearConfirmTimer);
      this.clearConfirmTimer = null;
      clearTimeout(this.copyBtnTimer);
      this.copyBtnTimer = null;
      clearTimeout(this._searchDebounceTimer);
      this._searchDebounceTimer = null;
      super.close(opts);
    }
  }

  // --- src/youtube/youtube-adapter.js ---

  /**
   * Encapsulates all YouTube-specific DOM selectors, SPA navigation hooks,
   * MutationObservers, caption extraction, and video playback control.
   */
  class YouTubeAdapter {
    constructor(callbacks) {
      this.callbacks = callbacks;
      this.ac = new AbortController();
      this.player = null;
      this.video = null;
      this.capBox = null;
      this.onPlayHandler = null;
      this.captionObserver = null;
      this.playerObserver = null;
      this.bootObserver = null;
      this.bootTimeout = null;
      this._customCaptionsActive = true;
      this._studyLang = 'en';
      this._destroyed = false;
      this._captionsScheduler = null;
      this._playerScheduler = null;
      this._lastRouteKey = '';
    }

    _getRouteKey() {
      if (typeof location === 'undefined') return '';
      return `${location.pathname || ''}${location.search || ''}`;
    }

    setStudyLang(lang) {
      this._studyLang = lang || 'en';
    }

    _makeScheduler() {
      let raf = 0;
      return {
        schedule: fn => {
          if (this._destroyed || raf) return;
          raf = requestAnimationFrame(() => {
            raf = 0;
            if (!this._destroyed) fn();
          });
        },
        cancel: () => {
          if (raf) {
            if (typeof cancelAnimationFrame === 'function') {
              cancelAnimationFrame(raf);
            }
            raf = 0;
          }
        },
      };
    }

    isPlayerRoute() {
      return typeof location !== 'undefined' && /^\/(watch|shorts|live|embed)\b/.test(location.pathname || '');
    }

    _isShortsRoute() {
      return typeof location !== 'undefined' && /^\/shorts\b/.test(location.pathname || '');
    }

    _isVisiblePlayer(el) {
      if (!el || el.hidden) return false;
      if (typeof el.closest === 'function' && el.closest('[hidden]')) return false;
      if (typeof el.getBoundingClientRect === 'function') {
        const rect = el.getBoundingClientRect();
        if (rect && (rect.width === 0 || rect.height === 0)) return false;
      }
      return true;
    }

    _findPlayerContainer() {
      const queryAllFallback = () => (
        typeof document.querySelectorAll === 'function'
          ? [...document.querySelectorAll(YT_SELECTORS.PLAYER_FALLBACK)]
          : []
      );

      if (this._isShortsRoute()) {
        const shortsPlayer = document.getElementById(YT_SELECTORS.SHORTS_PLAYER_ID);
        if (shortsPlayer && this._isVisiblePlayer(shortsPlayer)) return shortsPlayer;
        const visible = queryAllFallback().find(el => this._isVisiblePlayer(el));
        if (visible) return visible;
        if (shortsPlayer) return shortsPlayer;
        const watchPlayer = document.getElementById(YT_SELECTORS.PLAYER_ID);
        return (watchPlayer && this._isVisiblePlayer(watchPlayer)) ? watchPlayer : null;
      }

      const mainPlayer = document.getElementById(YT_SELECTORS.PLAYER_ID);
      if (mainPlayer && this._isVisiblePlayer(mainPlayer)) return mainPlayer;
      const visible = queryAllFallback().find(el => this._isVisiblePlayer(el));
      if (visible) return visible;
      if (this.isPlayerRoute()) {
        return mainPlayer || document.querySelector(YT_SELECTORS.PLAYER_FALLBACK);
      }
      return null;
    }

    _stopBootObserver() {
      if (this.bootObserver) { this.bootObserver.disconnect(); this.bootObserver = null; }
      clearTimeout(this.bootTimeout);
      this.bootTimeout = null;
    }

    _startBootObserver(schedulePlayer) {
      if (this.bootObserver || !document.body || !this.isPlayerRoute()) return;
      this.bootObserver = new MutationObserver(() => schedulePlayer(() => this.checkPlayer()));
      this.bootObserver.observe(document.body, { childList: true, subtree: true });
      clearTimeout(this.bootTimeout);
      this.bootTimeout = setTimeout(() => this._stopBootObserver(), 15000);
    }

    _attachPlayerObserver(container, schedulePlayer) {
      if (this.playerObserver) this.playerObserver.disconnect();
      const el = n => (n.nodeType === 1 ? n : n.parentElement);
      const ignore = n => {
        const node = el(n);
        return node && node.closest(YT_SELECTORS.IGNORE_MUTATIONS);
      };
      this.playerObserver = new MutationObserver(ms => {
        if (ms.some(m => !ignore(m.target))) schedulePlayer(() => this.checkPlayer());
      });
      this.playerObserver.observe(container, { childList: true, subtree: true });
    }

    start() {
      this._destroyed = false;
      const { signal } = this.ac;
      this._captionsScheduler = this._makeScheduler();
      this._playerScheduler = this._makeScheduler();
      this._scheduleCaptions = this._captionsScheduler.schedule;
      this._schedulePlayer = this._playerScheduler.schedule;
      this.captionObserver = new MutationObserver(() => {
        this._scheduleCaptions(() => this.callbacks.onCaptionsChange(this.readCaptions()));
      });

      this._lastRouteKey = this._getRouteKey();

      const onNavigateFinish = () => {
        this._lastRouteKey = this._getRouteKey();
        this._stopBootObserver();
        this.checkPlayer();
        this.callbacks.onNavigate?.();
      };

      const onPageDataUpdated = () => {
        const nextRoute = this._getRouteKey();
        if (nextRoute !== this._lastRouteKey) {
          onNavigateFinish();
        } else {
          this.checkPlayer();
        }
      };

      window.addEventListener('yt-navigate-finish', onNavigateFinish, { signal });
      window.addEventListener('yt-page-data-updated', onPageDataUpdated, { signal });
      window.addEventListener('load', () => this.checkPlayer(), { signal });
      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && !this.player && this.isPlayerRoute()) {
            this.checkPlayer();
          }
        }, { signal });
      }
      this.checkPlayer();
    }

    _detachVideo() {
      if (this.video && this.onPlayHandler) {
        this.video.removeEventListener('play', this.onPlayHandler);
      }
      this.video = null;
      this.onPlayHandler = null;
    }

    checkPlayer() {
      if (this._destroyed) return;
      const playerContainer = this._findPlayerContainer();
      if (!playerContainer) {
        if (this.player) {
          this.player.classList.remove('ywc-on');
          this.player = null;
        }
        this._detachVideo();
        if (this.playerObserver) {
          this.playerObserver.disconnect();
          this.playerObserver = null;
        }
        if (this.capBox) {
          this.captionObserver?.disconnect();
          this.capBox = null;
        }
        this._startBootObserver(this._schedulePlayer);
        return;
      }
      this._stopBootObserver();
      if (playerContainer !== this.player) {
        if (this.player) this.player.classList.remove('ywc-on');
        this.player = playerContainer;
        this._attachPlayerObserver(playerContainer, this._schedulePlayer);
      }
      playerContainer.classList.toggle('ywc-on', Boolean(this._customCaptionsActive));
      this.callbacks.onPlayerSync(playerContainer);

      const v = playerContainer.querySelector('video');
      if (v && v !== this.video) {
        this._detachVideo();
        this.video = v;
        this.onPlayHandler = () => this.callbacks.onVideoPlay();
        v.addEventListener('play', this.onPlayHandler);
      } else if (!v && this.video) {
        this._detachVideo();
      }

      const box = playerContainer.querySelector(YT_SELECTORS.CAPTION_CONTAINER);
      if (box !== this.capBox) {
        this.captionObserver.disconnect();
        this.capBox = box;
        if (box) this.captionObserver.observe(box, { subtree: true, childList: true, characterData: true });
        this.callbacks.onCaptionsChange(this.readCaptions());
      }
    }

    setCustomCaptionsActive(enabled) {
      this._customCaptionsActive = Boolean(enabled);
      if (this.player) {
        this.player.classList.toggle('ywc-on', this._customCaptionsActive);
      }
    }

    readCaptions(lang = this._studyLang) {
      if (!this.capBox) return [];
      const lines = [...this.capBox.querySelectorAll(YT_SELECTORS.CAPTION_LINE)]
        .map(l => DOM.cleanCaptionLine(l.textContent, lang))
        .filter(t => t && !isCaptionJunk(t));
      if (lines.length) return lines;
      const segs = [...this.capBox.querySelectorAll(YT_SELECTORS.CAPTION_SEGMENT)]
        .map(s => DOM.cleanCaptionLine(s.textContent, lang))
        .filter(t => t && !isCaptionJunk(t));
      if (!segs.length) return [];
      const joined = DOM.cleanCaptionLine(segs.join(isNoSpaceLang(lang) ? '' : ' '), lang);
      return joined && !isCaptionJunk(joined) ? [joined] : [];
    }

    pauseIfPlaying() {
      if (this.video && !this.video.paused) {
        this.video.pause();
        return true;
      }
      return false;
    }

    resumeVideo() {
      if (this.video) {
        this.video.play().catch(() => {});
      }
    }

    getCurrentVideoUrl() {
      const rawV = new URLSearchParams(location.search).get('v');
      let vidId = (rawV && /^[a-zA-Z0-9_-]{11}$/.test(rawV)) ? rawV : '';
      if (!vidId) {
        const match = location.pathname.match(/\/(shorts|embed|live)\/([a-zA-Z0-9_-]{11})(?:\/|$)/);
        if (match) vidId = match[2];
      }
      const sec = Math.max(0, Math.floor(Number(this.video?.currentTime) || 0));
      return vidId
        ? `https://youtu.be/${vidId}?t=${sec}`
        : `${location.origin}${location.pathname}`;
    }

    destroy() {
      this._destroyed = true;
      this.ac.abort();
      this._captionsScheduler?.cancel();
      this._playerScheduler?.cancel();
      this._stopBootObserver();
      this._detachVideo();
      if (this.captionObserver) { this.captionObserver.disconnect(); this.captionObserver = null; }
      if (this.playerObserver) { this.playerObserver.disconnect(); this.playerObserver = null; }
      if (this.player) {
        this.player.classList.remove('ywc-on');
        this.player = null;
      }
    }
  }

  // --- src/app.js ---

  class YTWordCatcherApp {
    constructor(lightStyleEl, { store, httpClient, transManager, ttsService, menuAdapter = null } = {}) {
      if (!store) throw new Error('YTWordCatcherApp requires a store');
      if (!httpClient && (!transManager || !ttsService)) {
        throw new Error('YTWordCatcherApp requires httpClient or custom services');
      }
      this.lightStyleEl = lightStyleEl || null;
      this.store = store;
      this.httpClient = httpClient || null;
      this.transManager = transManager || new TranslationManager(this.httpClient);
      this.tts = ttsService || new TtsService(this.httpClient);
      this.menuAdapter = menuAdapter;

      this.isFrozen = false;
      this.isPausedByScript = false;
      this.activeReqId = 0;
      this._lookupAc = null;
      this.currentWord = '';
      this.currentTr = '';
      this.currentRead = '';
      this._lookupPair = null;
      this._lookupStudyLang = null;
      this.activeModal = null;
      this._corruptToastTimer = null;

      const cfg = this.store.getConfig();
      I18n.init(cfg.uiLang);

      this.overlay = new SubtitleOverlay(cfg);
      this.popup = new TranslationPopup({
        onSpeak: () => this.speakWord(),
        onToggleSave: () => this.toggleSaveWord(),
        onClose: () => this.unfreeze(true),
        isSaved: text => this.store.hasWord(text, this._lookupPair || this.store.getPairKey()),
      }, cfg.theme);
      this.playerBar = new YouTubePlayerBar({
        onOpenVocab: () => this.openVocabularyModal(),
      });

      this.youtube = new YouTubeAdapter({
        onPlayerSync: playerContainer => this._mountPlayerUi(playerContainer),
        onCaptionsChange: lines => this._renderCaptions(lines),
        onVideoPlay: () => { if (this.isFrozen) this.unfreeze(false); },
        onNavigate: () => {
          if (this.isFrozen && !this.activeModal) {
            this.unfreeze(false);
          } else if (!this.isFrozen) {
            this.overlay.reset();
            this._renderCaptions(this.youtube.readCaptions());
          }
        },
      });

      this.applyTheme(cfg.theme);
      this.popup.setLanguages(cfg.studyLang, cfg.nativeLang);
      this.youtube.setStudyLang(cfg.studyLang);
      this.youtube.setCustomCaptionsActive(cfg.enabled);
      this.selectionController = new SubtitleSelectionController({
        overlay: this.overlay,
        isFrozen: () => this.isFrozen,
        isModalOpen: () => Boolean(this.activeModal),
        onFreeze: pauseVideo => this.freeze(pauseVideo),
        onUnfreeze: resumeVideo => this.unfreeze(resumeVideo),
        onLookup: text => this.lookup(text),
      });
      this.selectionController.start();
      this.youtube.start();
      this.registerMenuCommands();
      this._notifyIfCorruptDictionary();

      this._unsubWords = this.store.subscribeWords((wordsMap, meta) => {
        if (this.popup.isOpen() && this.currentWord) {
          const activePair = this._lookupPair || this.store.getPairKey();
          this.popup.updateSaveButton(this.store.hasWord(this.currentWord, activePair));
        }
        if (meta?.external && this.activeModal instanceof VocabularyModal) {
          this.activeModal.syncExternalWords(wordsMap);
        }
      });

      this._lastUiLang = cfg.uiLang;
      this._lastStudyLang = cfg.studyLang;
      this._lastNativeLang = cfg.nativeLang;
      this._unsubConfig = this.store.subscribeConfig((nextCfg, meta) => {
        if (!meta?.external) return;
        if (this.activeModal instanceof SettingsModal) return;
        this._applyConfig(nextCfg);
        if (this.popup.isOpen() && this.currentWord) {
          const activePair = this._lookupPair || this.store.getPairKey();
          this.popup.updateSaveButton(this.store.hasWord(this.currentWord, activePair));
        }
      });

      this._unsubWriteErr = this.store.subscribeWriteError(() => {
        showToast(I18n.t('storage_write_err'), 8000, this.store.getConfig().theme, 'warn');
      });

      this._hotkeyAc = new AbortController();
      document.addEventListener('keydown', e => {
        if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.code !== 'KeyY') return;
        if (this.activeModal) return;
        const t = e.target;
        const tag = (t && t.tagName) ? t.tagName : '';
        if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (t && t.isContentEditable)) return;
        e.preventDefault();
        e.stopPropagation();
        this.setEnabled(!this.store.getConfig().enabled);
      }, { signal: this._hotkeyAc.signal });
    }

    _applyConfig(cfg) {
      const uiChanged = this._lastUiLang !== cfg.uiLang;
      const studyChanged = this._lastStudyLang !== cfg.studyLang;
      const nativeChanged = this._lastNativeLang !== cfg.nativeLang;
      this._lastUiLang = cfg.uiLang;
      this._lastStudyLang = cfg.studyLang;
      this._lastNativeLang = cfg.nativeLang;

      // Close open translation popup if the language pair changed so words are never saved to the wrong pair.
      if ((studyChanged || nativeChanged) && (this.popup.isOpen() || this._lookupAc)) {
        if (!this.activeModal && this.isFrozen) {
          this.unfreeze(false);
        } else {
          this._dismissPopupOnly();
        }
      }

      if (studyChanged || nativeChanged) {
        this.transManager.resetAllCooldowns?.();
      } else {
        // Clear DeepL cooldown on external/saved config changes (e.g. key updated via Options page).
        this.transManager.resetProviderCooldown?.('deepl');
      }

      this.applyTheme(cfg.theme);
      this.popup.setLanguages(cfg.studyLang, cfg.nativeLang);
      this.youtube.setStudyLang(cfg.studyLang);
      this.overlay.applyStyles(cfg);
      if (!cfg.enabled && this.isFrozen && !this.activeModal) {
        this.unfreeze(true);
      }
      this.applyEnabledVisuals(cfg.enabled);
      if (studyChanged && !this.isFrozen) {
        this.overlay.reset();
        this._renderCaptions(this.youtube.readCaptions());
      }
      if (uiChanged) {
        I18n.init(cfg.uiLang);
        this.updateLocalization();
      }
    }

    _dismissPopupOnly() {
      this.activeReqId++;
      if (this._lookupAc) {
        this._lookupAc.abort();
        this._lookupAc = null;
      }
      this.popup.close();
      this.tts.stop();
      this.overlay.clearHighlight();
      this._lookupPair = null;
      this._lookupStudyLang = null;
    }

    _mountPlayerUi(playerContainer) {
      if (this.overlay.container.parentNode !== playerContainer) {
        playerContainer.appendChild(this.overlay.container);
      }
      if (this.popup.node.parentNode !== playerContainer) {
        playerContainer.appendChild(this.popup.node);
      }
      this.playerBar.mount(playerContainer);
    }

    _renderCaptions(lines, force = false) {
      if (!force && !this.store.getConfig().enabled) {
        this.overlay.container.style.display = 'none';
        return;
      }
      this.overlay.render(lines, force ? false : this.isFrozen);
    }

    applyTheme(theme) {
      const valid = Object.hasOwn(THEMES, theme) ? theme : DEFAULT_CONFIG.theme;
      this.overlay.setTheme(valid);
      this.popup.setTheme(valid);
      if (this.activeModal) this.activeModal.setTheme(valid);
    }

    applyEnabledVisuals(enabled) {
      this.youtube.setCustomCaptionsActive(enabled);
      if (!enabled) {
        this.overlay.container.style.display = 'none';
        return;
      }
      if (this.isFrozen) {
        if (this.overlay.currentText) {
          this.overlay.container.style.display = 'block';
        } else {
          this._renderCaptions(this.youtube.readCaptions(), true);
        }
      } else {
        this.overlay.reset();
        this._renderCaptions(this.youtube.readCaptions());
      }
    }

    setEnabled(enabled) {
      const saved = this.store.setEnabled(enabled);
      if (this.activeModal instanceof SettingsModal) {
        this.activeModal.syncExternalEnabled?.(saved.enabled);
        this.applyEnabledVisuals(saved.enabled);
      } else {
        this._applyConfig(saved);
      }
      showToast(
        I18n.t(saved.enabled ? 'toast_enabled' : 'toast_disabled'),
        3500,
        saved.theme,
        'info'
      );
    }

    _modalLifecycle() {
      return {
        onOpen: modal => {
          if (this.popup.isOpen() || this._lookupAc) {
            this._dismissPopupOnly();
          }
          this.freeze(true);
          this.activeModal = modal;
        },
        onClose: (modal, { handoff = false, resumeVideo = true } = {}) => {
          this.tts.stop();
          if (this.activeModal === modal) this.activeModal = null;
          if (!handoff) this.unfreeze(resumeVideo);
        },
      };
    }

    openSettingsModal({ switchFromActive = false } = {}) {
      if (this.activeModal) {
        if (!switchFromActive || this.activeModal instanceof SettingsModal) return;
        this.activeModal.close({ handoff: true, resumeVideo: false });
      }
      const freshCfg = this.store.reloadConfig();
      const lc = this._modalLifecycle();
      new SettingsModal({
        config: freshCfg,
        resolveProviderOrder: cfg => this.transManager.resolveOrder(cfg),
        getProvider: id => this.transManager.getProvider(id),
        onOpen: lc.onOpen,
        onClose: lc.onClose,
        onPreviewTheme: theme => this.applyTheme(theme),
        onPreviewOverlay: cfg => this.overlay.applyStyles(cfg),
        onPreviewEnabled: enabled => this.applyEnabledVisuals(enabled),
        onRevertPreview: () => {
          this._applyConfig(this.store.getConfig());
        },
        onSave: nextCfg => {
          const saved = this.store.saveConfig(nextCfg);
          this.transManager.resetProviderCooldown?.('deepl');
          this._applyConfig(saved);
        },
      });
    }

    openVocabularyModal({ switchFromActive = false } = {}) {
      if (this.activeModal) {
        if (!switchFromActive || this.activeModal instanceof VocabularyModal) return;
        this.activeModal.close({ handoff: true, resumeVideo: false });
      }
      this.store.reloadWords();
      const lc = this._modalLifecycle();
      new VocabularyModal({
        theme: this.store.getConfig().theme,
        initialPair: this.store.getPairKey(),
        getWordsMap: () => this.store.getWordsMap(),
        onOpen: lc.onOpen,
        onClose: lc.onClose,
        onOpenSettings: () => this.openSettingsModal(),
        onSpeak: (word, studyLang) => {
          const cfg = this.store.getConfig();
          this.tts.speak(word, studyLang, cfg.ttsOrder);
        },
        onImportBackup: raw => this.store.importWordsBackup(raw),
        onFlushWrite: () => this.store.flush(),
        onDeleteWord: (word, pair) => this.store.deleteWord(word, pair),
        onClearPair: pair => {
          this.store.clearWords(pair);
          if (pair === this.store.getPairKey()) {
            this.popup.updateSaveButton(false);
          }
        },
      });
    }

    _notifyIfCorruptDictionary() {
      const corruptKey = this.store.getCorruptKey();
      if (corruptKey) {
        this._corruptToastTimer = setTimeout(() => {
          this._corruptToastTimer = null;
          showToast(I18n.t('corrupt_toast') + corruptKey, 20000, this.store.getConfig().theme, 'warn');
        }, 2000);
      }
    }

    updateLocalization() {
      this.playerBar.updateTitles();
      this.popup.updateLocalization();
      this.registerMenuCommands();
    }

    registerMenuCommands() {
      if (!this.menuAdapter || typeof this.menuAdapter.register !== 'function') return;
      this.menuAdapter.register([
        { label: I18n.t('menu_settings'), onClick: () => this.openSettingsModal() },
        { label: I18n.t('menu_vocab'), onClick: () => this.openVocabularyModal() },
        { label: I18n.t('menu_toggle'), onClick: () => this.setEnabled(!this.store.getConfig().enabled) },
      ]);
    }

    freeze(pauseVideo = false) {
      this.isFrozen = true;
      if (pauseVideo && this.youtube.pauseIfPlaying()) {
        this.isPausedByScript = true;
      }
    }

    unfreeze(resumeVideo = true) {
      this.isFrozen = false;
      this._dismissPopupOnly();
      if (resumeVideo && this.isPausedByScript) {
        this.youtube.resumeVideo();
      }
      this.isPausedByScript = false;
      this.overlay.reset();
      this._renderCaptions(this.youtube.readCaptions());
    }

    speakWord() {
      const cfg = this.store.getConfig();
      this.tts.speak(this.currentWord, this._lookupStudyLang || cfg.studyLang, cfg.ttsOrder);
    }

    toggleSaveWord() {
      if (!this.currentWord) return;
      const cfg = this.store.getConfig();
      const pair = this._lookupPair || this.store.getPairKey();
      const studyLang = this._lookupStudyLang || cfg.studyLang;
      const isSaved = this.store.toggleWord(
        this.currentWord,
        this.currentTr,
        this.currentRead,
        DOM.joinLines(this.overlay.currentText.split('\n'), studyLang),
        this.youtube.getCurrentVideoUrl(),
        pair
      );
      this.popup.updateSaveButton(isSaved);
    }

    async lookup(text) {
      const cfg = this.store.getConfig();
      const query = DOM.normalizeQuery(text, cfg.studyLang);
      if (!query || query.length > 500 || !DOM.hasWordChar(query)) return;

      if (this._lookupAc) {
        this._lookupAc.abort();
      }
      const ac = new AbortController();
      this._lookupAc = ac;

      this.freeze(true);
      const pair = this.store.getPairKey();
      this._lookupPair = pair;
      this._lookupStudyLang = cfg.studyLang;
      this.currentWord = query;
      this.currentTr = '';
      this.currentRead = '';
      this.popup.showLoading(query);

      const reqId = ++this.activeReqId;

      try {
        const res = await this.transManager.translate(query, cfg, {
          signal: ac.signal,
          onProgress: p => {
            if (reqId === this.activeReqId) this.popup.setProgress(p.name);
          },
        });
        if (reqId === this.activeReqId) {
          this.currentTr = res.main;
          this.currentRead = res.translitSrc || '';
          this.popup.showResult(query, res);
          this.store.enrichSavedWord(query, pair, { tr: res.main, read: res.translitSrc });
        }
      } catch (err) {
        if ((err instanceof HttpError && err.code === 'aborted') || err?.name === 'AbortError') return;
        if (reqId === this.activeReqId) this.popup.showError(query, err?.message || I18n.t('err_network'));
      } finally {
        if (this._lookupAc === ac) this._lookupAc = null;
      }
    }

    destroy() {
      if (this._corruptToastTimer) {
        clearTimeout(this._corruptToastTimer);
        this._corruptToastTimer = null;
      }
      dismissToast();
      if (this.selectionController) {
        this.selectionController.destroy();
        this.selectionController = null;
      }
      if (this._hotkeyAc) {
        this._hotkeyAc.abort();
        this._hotkeyAc = null;
      }
      if (this._lookupAc) { this._lookupAc.abort(); this._lookupAc = null; }
      if (this.activeModal) this.activeModal.close({ handoff: false, resumeVideo: false });
      if (this.menuAdapter && typeof this.menuAdapter.clear === 'function') {
        this.menuAdapter.clear();
      }
      if (this._unsubWords) { this._unsubWords(); this._unsubWords = null; }
      if (this._unsubConfig) { this._unsubConfig(); this._unsubConfig = null; }
      if (this._unsubWriteErr) { this._unsubWriteErr(); this._unsubWriteErr = null; }
      this.youtube.destroy();
      this.store.destroy();
      this.popup.close();
      this.tts.clearCache();
      if (this.overlay.container.isConnected) this.overlay.container.remove();
      if (this.popup.node.isConnected) this.popup.node.remove();
      if (this.playerBar.btnVocab.isConnected) this.playerBar.btnVocab.remove();
      if (this.lightStyleEl && this.lightStyleEl.isConnected) this.lightStyleEl.remove();
    }
  }

  // --- src/storage/app-store.js ---

  /**
   * In-memory cached state store backed by a platform-agnostic StorageAdapter
   * (`UserscriptStorageAdapter` or `ExtensionStorageAdapter`).
   * Keeps hot read paths synchronous while delegating persistence and cross-tab
   * sync to the injected adapter.
   */
  class AppStore {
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

  // --- src/storage/storage-adapter.js ---

  const LS_STORAGE_KEYS = {
    CONFIG: 'ywc_config_ls_v1',
    WORDS: 'ywc_words_ls_v1',
    WORDS_TS: 'ywc_words_ts_ls_v1',
  };

  const MAX_LS_VALUE_LENGTH = 2_000_000;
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
  class UserscriptStorageAdapter {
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

  // --- src/main.js ---

  function createGmMenuAdapter() {
    let commandIds = [];
    let registered = false;
    return {
      register(items) {
        if (typeof GM_registerMenuCommand !== 'function') return;
        if (registered) {
          if (typeof GM_unregisterMenuCommand !== 'function') return;
          commandIds.forEach(id => { try { GM_unregisterMenuCommand(id); } catch {} });
          commandIds = [];
        }
        commandIds = items
          .map(item => GM_registerMenuCommand(item.label, item.onClick))
          .filter(id => id !== undefined && id !== null);
        registered = true;
      },
      clear() {
        if (commandIds.length && typeof GM_unregisterMenuCommand === 'function') {
          commandIds.forEach(id => { try { GM_unregisterMenuCommand(id); } catch {} });
          commandIds = [];
          registered = false;
        }
      },
    };
  }

  const lightStyleEl = StyleInjector.inject();
  const store = new AppStore(new UserscriptStorageAdapter());
  const httpClient = new HttpClient(opts => GM_xmlhttpRequest(opts));

  new YTWordCatcherApp(lightStyleEl, {
    store,
    httpClient,
    menuAdapter: createGmMenuAdapter(),
  });

  try {
    speechSynthesis.getVoices();
    speechSynthesis.addEventListener?.('voiceschanged', () => speechSynthesis.getVoices());
  } catch {}
})();
