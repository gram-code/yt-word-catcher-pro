// ==UserScript==
// @name           YT Word Catcher Pro
// @name:ru        YT Word Catcher Pro — Переводчик субтитров YouTube
// @name:es        YT Word Catcher Pro — Traductor de subtítulos
// @name:de        YT Word Catcher Pro — Untertitel-Übersetzer
// @name:fr        YT Word Catcher Pro — Traducteur de sous-titres
// @namespace      https://github.com/gram-code/yt-word-catcher-pro
// @version        9.3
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

  // ==========================================================================
  // 0. REGISTRIES & CONSTANTS
  // ==========================================================================

  const LANGUAGES = {
    en: { code: 'en', native: 'English',    tts: 'en-US' },
    ru: { code: 'ru', native: 'Русский',    tts: 'ru-RU' },
    es: { code: 'es', native: 'Español',    tts: 'es-ES' },
    de: { code: 'de', native: 'Deutsch',    tts: 'de-DE' },
    fr: { code: 'fr', native: 'Français',   tts: 'fr-FR' },
    it: { code: 'it', native: 'Italiano',   tts: 'it-IT' },
    pt: { code: 'pt', native: 'Português',  tts: 'pt-PT' },
    pl: { code: 'pl', native: 'Polski',     tts: 'pl-PL' },
    uk: { code: 'uk', native: 'Українська', tts: 'uk-UA' },
    ja: { code: 'ja', native: '日本語',      tts: 'ja-JP' },
    ko: { code: 'ko', native: '한국어',      tts: 'ko-KR' },
    zh: { code: 'zh', native: '中文',        tts: 'zh-CN' },
    nl: { code: 'nl', native: 'Nederlands', tts: 'nl-NL' },
    tr: { code: 'tr', native: 'Türkçe',     tts: 'tr-TR' },
  };

  const UI_LANGS = ['en', 'ru', 'es', 'de', 'fr'];
  const TRANS_LANGS = Object.keys(LANGUAGES);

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

  const PAIR_RE = /^[a-z]{2,3}-[a-z]{2,3}$/;
  const DEEPL_KEY_RE = /^[A-Za-z0-9\-:]+$/;

  const CAPTION_JUNK = [
    /auto-?generated/i, /созданы автоматически/i, /автоматически создан/i,
    /click for settings/i, /нажмите для настроек/i, /haz clic para configurar/i,
    /klicke für einstellungen/i, /cliquez pour les paramètres/i,
  ];
  const isCaptionJunk = t => CAPTION_JUNK.some(re => re.test(t));

  const POS_MAP = {
    'noun': 'pos_noun', 'verb': 'pos_verb', 'adjective': 'pos_adj', 'adverb': 'pos_adv',
    'pronoun': 'pos_pron', 'preposition': 'pos_prep', 'conjunction': 'pos_conj',
    'interjection': 'pos_interj', 'article': 'pos_article', 'numeral': 'pos_num',
    'существительное': 'pos_noun', 'глагол': 'pos_verb', 'прилагательное': 'pos_adj',
    'наречие': 'pos_adv', 'местоимение': 'pos_pron', 'предлог': 'pos_prep',
    'союз': 'pos_conj', 'междометие': 'pos_interj', 'артикль': 'pos_article',
    'числительное': 'pos_num',
    'sustantivo': 'pos_noun', 'verbo': 'pos_verb', 'adjetivo': 'pos_adj',
    'adverbio': 'pos_adv', 'pronombre': 'pos_pron', 'preposición': 'pos_prep',
    'conjunción': 'pos_conj', 'interjección': 'pos_interj', 'artículo': 'pos_article',
    'substantiv': 'pos_noun', 'adjektiv': 'pos_adj', 'pronomen': 'pos_pron',
    'präposition': 'pos_prep', 'konjunktion': 'pos_conj', 'interjektion': 'pos_interj',
    'artikel': 'pos_article', 'zahlwort': 'pos_num',
    'nom': 'pos_noun', 'verbe': 'pos_verb', 'adjectif': 'pos_adj',
    'pronom': 'pos_pron', 'préposition': 'pos_prep', 'conjonction': 'pos_conj',
    'interjection': 'pos_interj', 'article': 'pos_article',
    'sostantivo': 'pos_noun', 'aggettivo': 'pos_adj', 'avverbio': 'pos_adv',
    'substantivo': 'pos_noun', 'adjetivo': 'pos_adj', 'advérbio': 'pos_adv',
    '名詞': 'pos_noun', '動詞': 'pos_verb', '形容詞': 'pos_adj', '副詞': 'pos_adv',
    '名词': 'pos_noun', '动词': 'pos_verb', '形容词': 'pos_adj', '副词': 'pos_adv',
    '명사': 'pos_noun', '동사': 'pos_verb', '형용사': 'pos_adj', '부사': 'pos_adv',
  };

  // ==========================================================================
  // 1. INTERNATIONALIZATION
  // ==========================================================================

  class I18n {
    static currentLang = 'en';

    static locales = {
      en: {
        btn_speak: 'Pronounce', btn_save: 'Save word', btn_settings: 'Settings',
        btn_close: 'Close', btn_done: 'Done', btn_save_cfg: 'Save', btn_cancel: 'Cancel',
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
        ytp_settings_title: 'Translator Settings (YWC)',

        settings_title: 'Preferences',
        tab_interface: '🎨 Appearance',
        tab_translation: '🌐 Language & Engine',
        toggle_enabled_label: 'Enable custom interactive subtitles',
        toggle_enabled_hint: 'Turn off to restore native YouTube captions without disabling the script.',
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
        deepl_key_label: 'DeepL API Key (Free or Pro)',
        deepl_hint_prefix: 'Free API keys end with ', deepl_hint_bold: ':fx',
        deepl_hint_suffix: '. Pro subscriptions are detected automatically.',
        deepl_privacy_note: 'Stored locally in your userscript manager storage and sent only to the DeepL API.',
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
        err_quota: 'Daily request quota exceeded',

        pos_noun: 'noun', pos_verb: 'verb', pos_adj: 'adjective', pos_adv: 'adverb',
        pos_pron: 'pronoun', pos_prep: 'preposition', pos_conj: 'conjunction',
        pos_interj: 'interjection', pos_article: 'article', pos_num: 'numeral',
        pos_other: 'other',

        font_sys: 'System UI (Modern Sans)', font_roboto: 'YouTube Display (Roboto)',
        font_serif: 'Editorial (Georgia)', font_mono: 'Developer (Monospace)',

        vocab_title: 'Saved Vocabulary', tab_cards: 'Flashcards', tab_export: 'Anki Export',
        vocab_empty: 'Your vocabulary is empty. Click on any subtitle word and press ⭐ to save it.',
        pair_select_title: 'Current language pair',
        card_trans_shown: '(translation revealed)', card_check_hint: '(click to reveal translation)',
        watch_moment: '▶ Replay Video Context ↗',
        card_subhint: 'Keyboard Shortcuts: Space = Flip card, ← / → = Browse cards',
        backup_warning: '⚠️ Browser storage is temporary. Export your words to Anki periodically to prevent data loss.',
        anki_video_link: '▶ Video timestamp',

        corrupt_toast: '⚠️ Dictionary backup found. Your data may have been corrupted. Export your words now and check the backup key: ',
        toast_enabled: 'Custom subtitles enabled',
        toast_disabled: 'Custom subtitles disabled (native YouTube captions restored)',

        menu_settings: '⚙ Subtitles & Translation Settings',
        menu_vocab: '📒 Vocabulary & Flashcards',
        menu_toggle: '🔀 Toggle Custom Subtitles (On / Off)',
      },

      ru: {
        btn_speak: 'Озвучить', btn_save: 'Сохранить слово', btn_settings: 'Настройки',
        btn_close: 'Закрыть', btn_done: 'Готово', btn_save_cfg: 'Сохранить', btn_cancel: 'Отмена',
        btn_copy: '📋 Скопировать', btn_copied: 'Скопировано ✓',
        btn_dl_anki: '💾 Экспорт пары (.txt)', btn_dl_all: '📦 Скачать все словари (.zip)',
        btn_clear_vocab: '🗑 Очистить словарь',
        btn_clear_confirm: '⚠️ Подтвердить удаление?',
        btn_delete_word: 'Удалить это слово',
        btn_prev: '← Назад', btn_flip: '🔄 Перевернуть', btn_next: 'Вперёд →',

        pop_translating: 'Перевод...', pop_polling: 'Опрос сервисов перевода...',
        pop_failed: 'Не удалось получить перевод', pop_service: 'Сервис', pop_fail_badge: 'Офлайн',
        pop_copy_hint: 'Нажмите, чтобы скопировать перевод', pop_copied: '✓ Скопировано в буфер',
        pop_alt_label: 'Варианты',

        ytp_vocab_title: 'Словарь и карточки (YWC)',
        ytp_settings_title: 'Настройки переводчика субтитров (YWC)',

        settings_title: 'Настройки',
        tab_interface: '🎨 Внешний вид',
        tab_translation: '🌐 Языки и движки',
        toggle_enabled_label: 'Включить интерактивные субтитры',
        toggle_enabled_hint: 'Отключите, чтобы вернуть нативные субтитры YouTube без выключения скрипта.',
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
        prov_order_hint: 'Используйте ▲ и ▼ для настройки очереди. При сбое скрипт автоматически перейдёт к следующему сервису.',
        prov_default: 'Основной', prov_up: 'Выше', prov_down: 'Ниже',
        tts_sec: 'Приоритет синтеза речи (TTS)',
        tts_order_hint: 'Используйте ▲▼ для сортировки. При сетевом сбое скрипт переключится на системный голос.',
        tts_google: 'Google Translate TTS',
        tts_google_hint: 'Естественный диктор высокой чёткости (онлайн).',
        tts_os: 'Системный синтезатор',
        tts_os_hint: 'Встроенный речевой движок устройства (офлайн).',
        deepl_key_label: 'Ключ DeepL API (Free или Pro)',
        deepl_hint_prefix: 'Бесплатные ключи оканчиваются на ', deepl_hint_bold: ':fx',
        deepl_hint_suffix: '. Pro-тариф определяется автоматически.',
        deepl_privacy_note: 'Ключ хранится локально в хранилище менеджера скриптов и отправляется только в DeepL API.',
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
        err_quota: 'Исчерпан суточный лимит запросов',

        pos_noun: 'существительное', pos_verb: 'глагол', pos_adj: 'прилагательное', pos_adv: 'наречие',
        pos_pron: 'местоимение', pos_prep: 'предлог', pos_conj: 'союз',
        pos_interj: 'междометие', pos_article: 'артикль', pos_num: 'числительное',
        pos_other: 'прочее',

        font_sys: 'Системный (Modern Sans)', font_roboto: 'YouTube (Roboto)',
        font_serif: 'Книжный с засечками (Georgia)', font_mono: 'Моноширинный (Code)',

        vocab_title: 'Сохранённые слова',
        tab_cards: 'Карточки слов', tab_export: 'Экспорт в Anki',
        vocab_empty: 'В этой языковой паре пока нет слов. Нажмите на слово в субтитрах и выберите ⭐, чтобы добавить его.',
        pair_select_title: 'Выбор языковой пары',
        card_trans_shown: '(показан перевод)', card_check_hint: '(кликните для проверки)',
        watch_moment: '▶ Смотреть фрагмент в видео ↗',
        card_subhint: 'Горячие клавиши: Пробел — перевернуть, ← / → — листать карточки',
        backup_warning: '⚠️ Память расширения не вечна. Регулярно делайте экспорт в Anki, чтобы случайно не потерять словарь.',
        anki_video_link: '▶ Момент в видео',

        corrupt_toast: '⚠️ Обнаружена резервная копия словаря. Возможно, данные были повреждены. Сделайте экспорт и проверьте резервный ключ: ',
        toast_enabled: 'Интерактивные субтитры включены',
        toast_disabled: 'Интерактивные субтитры отключены (возвращены нативные субтитры YouTube)',

        menu_settings: '⚙ Настройки перевода и субтитров',
        menu_vocab: '📒 Словарь и карточки',
        menu_toggle: '🔀 Переключить субтитры (Вкл / Выкл)',
      },

      es: {
        btn_speak: 'Pronunciar', btn_save: 'Guardar palabra', btn_settings: 'Ajustes',
        btn_close: 'Cerrar', btn_done: 'Listo', btn_save_cfg: 'Guardar', btn_cancel: 'Cancelar',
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
        ytp_settings_title: 'Configuración del traductor (YWC)',

        settings_title: 'Configuración',
        tab_interface: '🎨 Aspecto visual',
        tab_translation: '🌐 Idiomas y motores',
        toggle_enabled_label: 'Activar subtítulos interactivos',
        toggle_enabled_hint: 'Desactívalo para restaurar los subtítulos nativos de YouTube sin desactivar el script.',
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
        deepl_key_label: 'Clave API de DeepL (Free o Pro)',
        deepl_hint_prefix: 'Las claves Free terminan en ', deepl_hint_bold: ':fx',
        deepl_hint_suffix: '. Las cuentas Pro se detectan automáticamente.',
        deepl_privacy_note: 'Se guarda localmente en el gestor de userscripts y se envía únicamente a la API de DeepL.',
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
        err_quota: 'Límite de solicitudes alcanzado',

        pos_noun: 'sustantivo', pos_verb: 'verbo', pos_adj: 'adjetivo', pos_adv: 'adverbio',
        pos_pron: 'pronombre', pos_prep: 'preposición', pos_conj: 'conjunción',
        pos_interj: 'interjección', pos_article: 'artículo', pos_num: 'numeral',
        pos_other: 'otro',

        font_sys: 'Sistema (Modern Sans)', font_roboto: 'Estilo YouTube (Roboto)',
        font_serif: 'Editorial (Georgia)', font_mono: 'Código (Monospace)',

        vocab_title: 'Vocabulario guardado', tab_cards: 'Tarjetas de estudio', tab_export: 'Exportar a Anki',
        vocab_empty: 'No hay palabras en este par de idiomas. Haz clic en una palabra y pulsa ⭐ para añadirla.',
        pair_select_title: 'Par lingüístico actual',
        card_trans_shown: '(traducción visible)', card_check_hint: '(clic para comprobar)',
        watch_moment: '▶ Ver contexto en el video ↗',
        card_subhint: 'Atajos: Espacio = Voltear, ← / → = Navegar tarjetas',
        backup_warning: '⚠️ El almacenamiento del navegador es volátil. Exporta regularmente a Anki para no perder tus datos.',
        anki_video_link: '▶ Momento del video',

        corrupt_toast: '⚠️ Se encontró una copia de respaldo del diccionario. Tus datos pueden estar corruptos. Exporta tus palabras ahora. Clave de respaldo: ',
        toast_enabled: 'Subtítulos interactivos activados',
        toast_disabled: 'Subtítulos interactivos desactivados (subtítulos nativos de YouTube restaurados)',

        menu_settings: '⚙ Configuración de subtítulos',
        menu_vocab: '📒 Vocabulario y tarjetas',
        menu_toggle: '🔀 Activar / desactivar subtítulos',
      },

      de: {
        btn_speak: 'Anhören', btn_save: 'Wort merken', btn_settings: 'Einstellungen',
        btn_close: 'Schließen', btn_done: 'Fertig', btn_save_cfg: 'Speichern', btn_cancel: 'Abbrechen',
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
        ytp_settings_title: 'Untertitel-Einstellungen (YWC)',

        settings_title: 'Einstellungen',
        tab_interface: '🎨 Erscheinungsbild',
        tab_translation: '🌐 Sprachen & Dienste',
        toggle_enabled_label: 'Interaktive Untertitel aktivieren',
        toggle_enabled_hint: 'Deaktivieren, um die nativen YouTube-Untertitel wiederherzustellen, ohne das Skript abzuschalten.',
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
        deepl_key_label: 'DeepL API-Schlüssel (Free oder Pro)',
        deepl_hint_prefix: 'Kostenlose Schlüssel enden auf ', deepl_hint_bold: ':fx',
        deepl_hint_suffix: '. Pro-Abonnements werden automatisch erkannt.',
        deepl_privacy_note: 'Wird lokal im Userscript-Manager gespeichert und ausschließlich an die DeepL API gesendet.',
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
        err_quota: 'Tageskontingent erschöpft',

        pos_noun: 'Substantiv', pos_verb: 'Verb', pos_adj: 'Adjektiv', pos_adv: 'Adverb',
        pos_pron: 'Pronomen', pos_prep: 'Präposition', pos_conj: 'Konjunktion',
        pos_interj: 'Interjektion', pos_article: 'Artikel', pos_num: 'Zahlwort',
        pos_other: 'Sonstige',

        font_sys: 'Systemstandard (Modern Sans)', font_roboto: 'YouTube-Stil (Roboto)',
        font_serif: 'Buchschrift (Georgia)', font_mono: 'Programmierschrift (Monospace)',

        vocab_title: 'Gespeicherter Wortschatz', tab_cards: 'Karteikarten', tab_export: 'Anki-Export',
        vocab_empty: 'Für dieses Sprachenpaar sind noch keine Vokabeln gespeichert. Klicke auf ein Wort und drücke ⭐.',
        pair_select_title: 'Aktuelles Sprachenpaar',
        card_trans_shown: '(Übersetzung aufgedeckt)', card_check_hint: '(Klicken zum Aufdecken)',
        watch_moment: '▶ Szene im Video ansehen ↗',
        card_subhint: 'Tasten: Leertaste = Umdrehen, ← / → = Vokabel wechseln',
        backup_warning: '⚠️ Browserspeicher kann gelöscht werden. Exportiere dein Deck regelmäßig nach Anki.',
        anki_video_link: '▶ Video-Zeitstempel',

        corrupt_toast: '⚠️ Wörterbuch-Backup gefunden. Deine Daten könnten beschädigt sein. Exportiere jetzt deine Wörter. Backup-Schlüssel: ',
        toast_enabled: 'Interaktive Untertitel aktiviert',
        toast_disabled: 'Interaktive Untertitel deaktiviert (native YouTube-Untertitel aktiv)',

        menu_settings: '⚙ Untertitel & Übersetzung',
        menu_vocab: '📒 Wortschatz & Karteikarten',
        menu_toggle: '🔀 Untertitel umschalten (Ein / Aus)',
      },

      fr: {
        btn_speak: 'Écouter', btn_save: 'Enregistrer le mot', btn_settings: 'Paramètres',
        btn_close: 'Fermer', btn_done: 'Terminé', btn_save_cfg: 'Enregistrer', btn_cancel: 'Annuler',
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
        ytp_settings_title: 'Paramètres du traducteur (YWC)',

        settings_title: 'Paramètres',
        tab_interface: '🎨 Apparence',
        tab_translation: '🌐 Langues & Moteurs',
        toggle_enabled_label: 'Activer les sous-titres interactifs',
        toggle_enabled_hint: 'Désactivez pour restaurer les sous-titres natifs de YouTube sans désactiver le script.',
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
        deepl_key_label: 'Clé API DeepL (Free ou Pro)',
        deepl_hint_prefix: 'Les clés gratuites se terminent par ', deepl_hint_bold: ':fx',
        deepl_hint_suffix: '. Les abonnements Pro sont détectés automatiquement.',
        deepl_privacy_note: 'Stockée localement dans votre gestionnaire de scripts et envoyée uniquement à l\'API DeepL.',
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
        err_quota: 'Quota quotidien atteint',

        pos_noun: 'nom', pos_verb: 'verbe', pos_adj: 'adjectif', pos_adv: 'adverbe',
        pos_pron: 'pronom', pos_prep: 'préposition', pos_conj: 'conjonction',
        pos_interj: 'interjection', pos_article: 'article', pos_num: 'numéral',
        pos_other: 'autre',

        font_sys: 'Système (Modern Sans)', font_roboto: 'YouTube (Roboto)',
        font_serif: 'Livre (Georgia)', font_mono: 'Développeur (Monospace)',

        vocab_title: 'Vocabulaire enregistré', tab_cards: 'Cartes mémoire', tab_export: 'Exportation Anki',
        vocab_empty: 'Aucun mot dans cette paire de langues. Cliquez sur un mot dans les sous-titres et appuyez sur ⭐.',
        pair_select_title: 'Paire de langues actuelle',
        card_trans_shown: '(traduction visible)', card_check_hint: '(cliquer pour vérifier)',
        watch_moment: '▶ Revoir la scène en vidéo ↗',
        card_subhint: 'Raccourcis : Espace = Retourner, ← / → = Parcourir les cartes',
        backup_warning: '⚠️ Le stockage local du navigateur est éphémère. Exportez régulièrement vers Anki.',
        anki_video_link: '▶ Moment de la vidéo',

        corrupt_toast: '⚠️ Une sauvegarde du dictionnaire a été trouvée. Vos données pourraient être corrompues. Exportez vos mots maintenant. Clé de sauvegarde : ',
        toast_enabled: 'Sous-titres interactifs activés',
        toast_disabled: 'Sous-titres interactifs désactivés (sous-titres natifs YouTube restaurés)',

        menu_settings: '⚙ Paramètres de traduction',
        menu_vocab: '📒 Vocabulaire & Cartes',
        menu_toggle: '🔀 Activer / désactiver les sous-titres',
      },
    };

    static init(lang) {
      if (lang && Object.hasOwn(this.locales, lang)) {
        this.currentLang = lang;
      } else {
        const sys = (navigator.language || 'en').slice(0, 2).toLowerCase();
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

  // ==========================================================================
  // 2. UTILITIES
  // ==========================================================================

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

    // Cache Intl.Segmenter instances per CJK language to avoid repeated allocation.
    static _segmenters = new Map();

    static _tokenizeLatin(text) {
      const re = /[\p{L}\p{N}\p{M}][\p{L}\p{N}\p{M}'’\-]*|[^\p{L}\p{N}\p{M}]+/gu;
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
        if (!sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        if (range.collapsed) return;
        const inside = n => n === box || box.contains(n);
        if (!inside(range.startContainer) || !inside(range.endContainer)) return;

        const tokenIndex = node => {
          let cur = node;
          while (cur && cur.parentNode !== box) cur = cur.parentNode;
          if (!cur) return -1;
          let i = 0, n = box.firstChild;
          while (n && n !== cur) { i++; n = n.nextSibling; }
          return n ? i : -1;
        };

        const edge = (node, offset, isStart) => {
          if (node === box) return Math.min(offset, box.childNodes.length);
          const t = tokenIndex(node);
          if (t < 0) return isStart ? 0 : box.childNodes.length;
          const atStart = offset === 0;
          const atEnd = node.nodeType === Node.TEXT_NODE
            ? offset >= node.data.length
            : offset >= node.childNodes.length;
          if (isStart) return atEnd ? t + 1 : t;
          return atStart ? t : t + 1;
        };

        const s = edge(range.startContainer, range.startOffset, true);
        let e = edge(range.endContainer, range.endOffset, false);
        if (s < 0 || e < 0) return;
        if (e <= s) e = Math.min(s + 1, box.childNodes.length);
        sel.setBaseAndExtent(box, s, box, e);
      } catch {}
    }

    static formatAnkiContext(ctx, word) {
      if (!ctx) return '';
      if (!word || !word.trim()) return this.escapeHtml(ctx);
      const escaped = this.escapeRegex(word.trim());
      const parts = ctx.split(new RegExp(`(${escaped})`, 'gi'));
      return parts.map(part => {
        if (part.toLowerCase() === word.trim().toLowerCase()) {
          return `<b>${this.escapeHtml(part)}</b>`;
        }
        return this.escapeHtml(part);
      }).join('');
    }

    static safeHighlight(container, text, word) {
      container.textContent = '';
      if (!text || !word || !word.trim()) return;
      const escaped = this.escapeRegex(word.trim());
      const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
      parts.forEach(part => {
        if (part.toLowerCase() === word.trim().toLowerCase()) {
          container.appendChild(DOM.el('b', null, part));
        } else if (part) {
          container.appendChild(document.createTextNode(part));
        }
      });
    }

    static today() {
      return new Date().toISOString().slice(0, 10);
    }

    static showToast(message, duration = 12000, theme = 'youtube', variant = 'warn') {
      try {
        const host = this.el('div', 'ywc-toast-host');
        host.setAttribute('data-ywc-theme', Object.hasOwn(THEMES, theme) ? theme : 'youtube');
        const shadow = host.attachShadow({ mode: 'closed' });
        const style = this.el('style');
        style.textContent = StyleInjector.getToastCss();
        const toast = this.el('div', variant === 'info' ? 'ywc-toast ywc-toast-info' : 'ywc-toast', message);
        shadow.append(style, toast);
        const root = document.fullscreenElement || document.body;
        if (!root) return;
        root.appendChild(host);
        setTimeout(() => {
          if (host.isConnected) host.remove();
        }, duration);
      } catch {}
    }
  }

  class HttpClient {
    static request(options) {
      return new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
          timeout: 5000,
          ...options,
          // Never forward browser cookies to external translation/TTS endpoints.
          anonymous: true,
          onload: res => (res.status >= 200 && res.status < 300)
            ? resolve(res)
            : reject(Object.assign(new Error(I18n.t('err_network') + ` (HTTP ${res.status})`), { status: res.status })),
          onerror: () => reject(new Error(I18n.t('err_network'))),
          ontimeout: () => reject(new Error(I18n.t('err_timeout'))),
        });
      });
    }
  }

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

    add(filename, textContent) {
      const data = new TextEncoder().encode(textContent);
      const nameBytes = new TextEncoder().encode(filename);
      this.files.push({ nameBytes, data });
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

      for (const f of this.files) {
        const crc = ZipWriter.crc32(f.data);
        const size = f.data.length;

        const lh = new Uint8Array(30);
        const lv = new DataView(lh.buffer);
        lv.setUint32(0, 0x04034b50, true);
        lv.setUint16(4, 20, true);
        lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
        lv.setUint16(8, 0, true);
        lv.setUint32(14, crc, true);
        lv.setUint32(18, size, true);
        lv.setUint32(22, size, true);
        lv.setUint16(26, f.nameBytes.length, true);

        fileParts.push(lh, f.nameBytes, f.data);

        const cd = new Uint8Array(46);
        const cv = new DataView(cd.buffer);
        cv.setUint32(0, 0x02014b50, true);
        cv.setUint16(4, 20, true);
        cv.setUint16(6, 20, true);
        cv.setUint16(8, 0x0800, true); // UTF-8 filename flag
        cv.setUint16(10, 0, true);
        cv.setUint32(16, crc, true);
        cv.setUint32(20, size, true);
        cv.setUint32(24, size, true);
        cv.setUint16(28, f.nameBytes.length, true);
        cv.setUint32(42, offset, true);

        cdParts.push(cd, f.nameBytes);
        offset += 30 + f.nameBytes.length + size;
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

  class TtsService {
    static cache = new Map();
    static CACHE_MAX = 30;
    static currentAudio = null;
    static activeReqId = 0;

    static stop() {
      // Invalidate any in-flight TTS requests before stopping playback.
      this.activeReqId++;
      if (this.currentAudio) {
        try { this.currentAudio.pause(); } catch {}
        this.currentAudio = null;
      }
      try { speechSynthesis.cancel(); } catch {}
    }

    static clearCache() {
      this.stop();
      for (const url of this.cache.values()) {
        if (url) {
          try { URL.revokeObjectURL(url); } catch {}
        }
      }
      this.cache.clear();
    }

    static async speak(text, lang, order) {
      const clean = String(text || '').trim();
      if (!clean) return;
      this.stop();
      const key = `${lang}|${clean}`;
      const seq = Array.isArray(order) && order.length ? order : ['google', 'os'];
      const reqId = ++this.activeReqId;

      for (const m of seq) {
        if (reqId !== this.activeReqId) return;
        if (m === 'os') { this.speakOs(clean, lang); return; }
        if (this.cache.has(key)) {
          if (await this.playUrl(this.cache.get(key), reqId)) return;
        }
        if (clean.length <= 200) {
          try {
            const buf = await this.fetchGoogleTts(clean, lang);
            const url = URL.createObjectURL(new Blob([buf], { type: 'audio/mpeg' }));
            this.remember(key, url);
            if (await this.playUrl(url, reqId)) return;
          } catch {}
        }
      }
      if (reqId === this.activeReqId) this.speakOs(clean, lang);
    }

    static remember(key, url) {
      if (this.cache.has(key)) {
        const oldUrl = this.cache.get(key);
        if (oldUrl) setTimeout(() => URL.revokeObjectURL(oldUrl), 5000);
      }
      if (this.cache.size >= this.CACHE_MAX) {
        const oldestKey = this.cache.keys().next().value;
        const oldestUrl = this.cache.get(oldestKey);
        this.cache.delete(oldestKey);
        if (oldestUrl) setTimeout(() => URL.revokeObjectURL(oldestUrl), 5000);
      }
      this.cache.set(key, url);
    }

    static async fetchGoogleTts(text, lang) {
      const langData = Object.hasOwn(LANGUAGES, lang) ? LANGUAGES[lang] : null;
      const ttsLang = (langData?.code === 'zh') ? 'zh-CN' : (langData?.code || lang);
      const res = await HttpClient.request({
        method: 'GET',
        url: `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(ttsLang)}&q=${encodeURIComponent(text)}`,
        headers: { 'Referer': 'https://translate.google.com/' },
        responseType: 'arraybuffer',
        timeout: 5000,
      });
      // Verify MP3 magic bytes (ID3 header or MPEG frame sync) instead of trusting Content-Type.
      const isMp3 = res.response && res.response.byteLength > 128 && (() => {
        const b = new Uint8Array(res.response, 0, 3);
        return (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xFF && (b[1] & 0xE0) === 0xE0);
      })();
      if (!isMp3) throw new Error(`TTS invalid payload (status ${res.status})`);
      return res.response;
    }

    static playUrl(url, reqId) {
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

    static speakOs(text, lang) {
      try {
        const u = new SpeechSynthesisUtterance(text);
        const data = Object.hasOwn(LANGUAGES, lang) ? LANGUAGES[lang] : null;
        u.lang = data ? data.tts : lang;
        speechSynthesis.speak(u);
      } catch (e) {
        console.warn('[YWC] Native speech error:', e);
      }
    }
  }

  // ==========================================================================
  // 3. STORAGE SERVICE
  // ==========================================================================

  class StorageService {
    static KEYS = {
      WORDS: 'ywc_words_v7',
      WORDS_TS: 'ywc_words_ts_v1',
      CONFIG: 'ywc_config_v7',
      CORRUPT_LAST_KEY: 'ywc_words_v7_corrupt_last_key',
    };
    static LS_KEYS = {
      CONFIG: 'ywc_config_ls_v1',
      WORDS: 'ywc_words_ls_v1',
      WORDS_TS: 'ywc_words_ts_ls_v1',
    };
    static LEGACY_WORDS_KEY = 'ywc_words_v5';
    static LEGACY_CONFIG_KEY = 'ywc_config_v5';
    static CORRUPT_PREFIX = 'ywc_words_v7_corrupt_';

    static DEFAULT_CONFIG = {
      enabled: true,
      studyLang: 'en', nativeLang: 'en', uiLang: 'en', theme: 'youtube',
      ttsOrder: ['google', 'os'],
      providerOrder: ['google', 'edge', 'deepl', 'mymemory'],
      fontSize: 22,
      fontFamily: '"Roboto", Arial, sans-serif',
      bgOpacity: 85, deeplKey: '', bottomOffset: 70,
    };

    static pairKey(cfg) { return `${cfg.studyLang}-${cfg.nativeLang}`; }

    static isValidDeepLKey(val) {
      return typeof val === 'string' && val.length > 0 && val.length <= 200 && DEEPL_KEY_RE.test(val);
    }

    /**
     * Parses a stored JSON value. Only backs up corrupt payloads for KEYS.WORDS
     * (never for KEYS.CONFIG so API keys are never duplicated into backups).
     */
    static getWithMeta(key, fallback, { backupCorrupt = false } = {}) {
      const fb = typeof fallback === 'object' && fallback !== null
        ? JSON.parse(JSON.stringify(fallback)) : fallback;
      let raw = null;
      try {
        raw = GM_getValue(key, null);
        if (raw === null || raw === undefined) {
          return { value: fb, corruptKey: null, corrupted: false };
        }
        if (typeof raw !== 'string') {
          return { value: raw, corruptKey: null, corrupted: false };
        }
        return { value: JSON.parse(raw), corruptKey: null, corrupted: false };
      } catch {
        let corruptKey = null;
        if (backupCorrupt && key === this.KEYS.WORDS && raw !== null) {
          try {
            const lastKey = GM_getValue(this.KEYS.CORRUPT_LAST_KEY, null);
            const lastRaw = lastKey ? GM_getValue(lastKey, null) : null;
            if (lastKey && lastRaw === raw) {
              corruptKey = lastKey;
            } else {
              corruptKey = this.CORRUPT_PREFIX + Date.now();
              GM_setValue(corruptKey, raw);
              GM_setValue(this.KEYS.CORRUPT_LAST_KEY, corruptKey);
            }
          } catch {}
        }
        return { value: fb, corruptKey, corrupted: true };
      }
    }

    static get(key, fallback) {
      return this.getWithMeta(key, fallback, { backupCorrupt: false }).value;
    }

    static set(key, val) { GM_setValue(key, JSON.stringify(val)); }

    static _lsGet(key) {
      try {
        const raw = window.localStorage.getItem(key);
        if (raw === null || raw === undefined) return null;
        return JSON.parse(raw);
      } catch {
        return null;
      }
    }

    static _lsSet(key, val) {
      try {
        window.localStorage.setItem(key, JSON.stringify(val));
      } catch {}
    }

    static _readTs(raw) {
      const n = Number(raw);
      return Number.isFinite(n) && n > 0 ? n : 0;
    }

    static _hasWordEntries(map) {
      if (!map || typeof map !== 'object' || Array.isArray(map)) return false;
      return Object.keys(map).some(k => Array.isArray(map[k]) && map[k].length > 0);
    }

    static buildOrder(primary) {
      const def = [...this.DEFAULT_CONFIG.providerOrder];
      if (typeof primary === 'string' && def.includes(primary)) {
        return [primary, ...def.filter(id => id !== primary)];
      }
      return def;
    }

    static sanitizeTtsOrder(arr) {
      const def = ['google', 'os'];
      const seen = new Set(); const out = [];
      (Array.isArray(arr) ? arr : []).forEach(id => {
        if (def.includes(id) && !seen.has(id)) { seen.add(id); out.push(id); }
      });
      def.forEach(id => { if (!seen.has(id)) out.push(id); });
      return out;
    }

    static sanitizeConfig(cfg) {
      const num = (v, min, max, dflt) => {
        const n = Number(v);
        return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
      };
      cfg.enabled = typeof cfg.enabled === 'boolean' ? cfg.enabled : this.DEFAULT_CONFIG.enabled;
      cfg.fontSize = num(cfg.fontSize, 14, 60, this.DEFAULT_CONFIG.fontSize);
      cfg.bgOpacity = num(cfg.bgOpacity, 0, 100, this.DEFAULT_CONFIG.bgOpacity);
      cfg.bottomOffset = num(cfg.bottomOffset, 0, 400, this.DEFAULT_CONFIG.bottomOffset);
      if (typeof cfg.fontFamily !== 'string' || !FONT_ALLOWLIST.has(cfg.fontFamily)) {
        cfg.fontFamily = this.DEFAULT_CONFIG.fontFamily;
      }

      if (!UI_LANGS.includes(cfg.uiLang)) cfg.uiLang = 'en';
      if (!Object.hasOwn(LANGUAGES, cfg.studyLang)) cfg.studyLang = 'en';
      if (!Object.hasOwn(LANGUAGES, cfg.nativeLang)) cfg.nativeLang = 'en';
      if (cfg.studyLang === cfg.nativeLang) {
        cfg.studyLang = cfg.nativeLang === 'en' ? 'es' : 'en';
      }

      const rawKey = typeof cfg.deeplKey === 'string' ? cfg.deeplKey.trim() : '';
      cfg.deeplKey = this.isValidDeepLKey(rawKey) ? rawKey : '';

      const knownProviders = this.DEFAULT_CONFIG.providerOrder;
      if (!Array.isArray(cfg.providerOrder)) {
        cfg.providerOrder = [...knownProviders];
      } else {
        const seen = new Set();
        cfg.providerOrder = cfg.providerOrder.filter(id => {
          if (typeof id !== 'string' || !knownProviders.includes(id) || seen.has(id)) return false;
          seen.add(id);
          return true;
        });
        knownProviders.forEach(id => { if (!seen.has(id)) cfg.providerOrder.push(id); });
      }
      if (!Object.hasOwn(THEMES, cfg.theme)) cfg.theme = this.DEFAULT_CONFIG.theme;
      cfg.ttsOrder = this.sanitizeTtsOrder(cfg.ttsOrder);
      cfg._updatedAt = this._readTs(cfg._updatedAt);
      return cfg;
    }

    static loadConfig() {
      const { value: gmRaw, corrupted } = this.getWithMeta(this.KEYS.CONFIG, null, { backupCorrupt: false });
      const isPlainObj = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
      const gmStored = isPlainObj(gmRaw) ? gmRaw : null;
      const needsGmReset = corrupted || (gmRaw !== null && !gmStored);

      const lsRaw = this._lsGet(this.LS_KEYS.CONFIG);
      const lsStored = isPlainObj(lsRaw) ? lsRaw : null;

      let stored = null;
      let recoveredFromLs = false;

      if (gmStored && lsStored) {
        if (this._readTs(lsStored._updatedAt) > this._readTs(gmStored._updatedAt)) {
          // localStorage has a newer write (e.g., GM_setValue failed to persist in Safari).
          // Keep deeplKey exclusively from GM storage.
          stored = { ...lsStored, deeplKey: gmStored.deeplKey || '' };
          recoveredFromLs = true;
        } else {
          stored = gmStored;
        }
      } else if (gmStored) {
        stored = gmStored;
      } else if (lsStored) {
        stored = { ...lsStored, deeplKey: '' };
        recoveredFromLs = true;
      }

      if (!stored) {
        const legacyRaw = this.get(this.LEGACY_CONFIG_KEY, null);
        const legacy = isPlainObj(legacyRaw) ? legacyRaw : null;
        if (legacy) {
          stored = {
            uiLang: legacy.uiLang,
            studyLang: legacy.source, nativeLang: legacy.target,
            providerOrder: this.buildOrder(legacy.primary),
            fontSize: legacy.fontSize, fontFamily: legacy.fontFamily,
            bgOpacity: legacy.bgOpacity, deeplKey: legacy.deeplKey,
            bottomOffset: legacy.bottomOffset,
          };
        }
      } else {
        if (stored.targetLang !== undefined) {
          stored.studyLang = stored.targetLang;
          delete stored.targetLang;
        }
        if (!Array.isArray(stored.providerOrder)) {
          stored.providerOrder = this.buildOrder(stored.primary);
        }
        if (stored.ttsProvider !== undefined) {
          stored.ttsOrder = stored.ttsProvider === 'os' ? ['os', 'google'] : ['google', 'os'];
          delete stored.ttsProvider;
        }
      }

      const cfg = { ...this.DEFAULT_CONFIG, ...(stored || {}) };

      if (!stored) {
        const sys = (navigator.language || 'en').slice(0, 2).toLowerCase();
        cfg.uiLang = UI_LANGS.includes(sys) ? sys : 'en';
        cfg.nativeLang = Object.hasOwn(LANGUAGES, sys) ? sys : 'en';
        cfg.studyLang = cfg.nativeLang === 'en' ? 'es' : 'en';
      }

      const clean = this.sanitizeConfig(cfg);
      if (needsGmReset || recoveredFromLs) {
        try { this.set(this.KEYS.CONFIG, clean); } catch {}
      }
      if (gmStored && !lsStored) {
        const { deeplKey: _omit, ...publicCfg } = clean;
        this._lsSet(this.LS_KEYS.CONFIG, publicCfg);
      }
      return clean;
    }

    static saveConfig(cfg) {
      const clean = this.sanitizeConfig({ ...cfg });
      const prevTs = Math.max(
        this._readTs(cfg?._updatedAt),
        this._readTs(this._lsGet(this.LS_KEYS.CONFIG)?._updatedAt)
      );
      clean._updatedAt = Math.max(Date.now(), prevTs + 1);
      try { this.set(this.KEYS.CONFIG, clean); } catch {}
      // Mirror non-secret preferences to localStorage as fallback for Safari/Tampermonkey.
      // Never write deeplKey to localStorage because host page scripts can access it.
      const { deeplKey: _omit, ...publicCfg } = clean;
      this._lsSet(this.LS_KEYS.CONFIG, publicCfg);
      return clean;
    }

    static isValidWord(x) {
      return Boolean(x) && typeof x === 'object' && typeof x.w === 'string' && x.w.trim() !== '';
    }

    static loadWordsMapWithMeta() {
      const { value: gmRaw, corruptKey } = this.getWithMeta(this.KEYS.WORDS, null, { backupCorrupt: true });
      const isPlainObj = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
      const gmMap = isPlainObj(gmRaw) ? gmRaw : null;
      const gmTs = this._readTs(this.get(this.KEYS.WORDS_TS, 0));

      const lsRaw = this._lsGet(this.LS_KEYS.WORDS);
      const lsMap = isPlainObj(lsRaw) ? lsRaw : null;
      const lsTs = this._readTs(this._lsGet(this.LS_KEYS.WORDS_TS));

      if (gmMap === null) {
        if (lsMap) {
          try {
            this.set(this.KEYS.WORDS, lsMap);
            if (lsTs) this.set(this.KEYS.WORDS_TS, lsTs);
          } catch {}
          return { map: lsMap, corruptKey };
        }
        const map = {};
        const legacy = this.get(this.LEGACY_WORDS_KEY, null);
        if (Array.isArray(legacy) && legacy.length) {
          const cfg = this.loadConfig();
          map[this.pairKey(cfg)] = legacy.filter(x => this.isValidWord(x));
        }
        try { this.set(this.KEYS.WORDS, map); } catch {}
        return { map, corruptKey };
      }

      if (lsMap && (lsTs > gmTs || (gmTs === 0 && !this._hasWordEntries(gmMap) && this._hasWordEntries(lsMap)))) {
        try {
          this.set(this.KEYS.WORDS, lsMap);
          if (lsTs) this.set(this.KEYS.WORDS_TS, lsTs);
        } catch {}
        return { map: lsMap, corruptKey };
      }

      if (!lsMap && this._hasWordEntries(gmMap)) {
        this._lsSet(this.LS_KEYS.WORDS, gmMap);
        if (gmTs) this._lsSet(this.LS_KEYS.WORDS_TS, gmTs);
      }

      return { map: gmMap, corruptKey };
    }

    static loadWordsMap() {
      return this.loadWordsMapWithMeta().map;
    }

    static loadWords(pair) {
      const map = this.loadWordsMap();
      const list = Object.hasOwn(map, pair) ? map[pair] : null;
      return Array.isArray(list) ? list.filter(x => this.isValidWord(x)) : [];
    }

    static saveWords(list, pair) {
      const map = this.loadWordsMap();
      map[pair] = list;
      const prevTs = Math.max(
        this._readTs(this.get(this.KEYS.WORDS_TS, 0)),
        this._readTs(this._lsGet(this.LS_KEYS.WORDS_TS))
      );
      const ts = Math.max(Date.now(), prevTs + 1);
      try {
        this.set(this.KEYS.WORDS, map);
        this.set(this.KEYS.WORDS_TS, ts);
      } catch {}
      this._lsSet(this.LS_KEYS.WORDS, map);
      this._lsSet(this.LS_KEYS.WORDS_TS, ts);
    }

    static hasWord(text, pair) {
      const target = text.trim().toLowerCase();
      return this.loadWords(pair).some(item => (item.w || '').toLowerCase() === target);
    }

    static toggleWord(word, tr, read, ctx, url, pair) {
      const list = this.loadWords(pair);
      const cleanWord = String(word || '').trim().slice(0, 500);
      const idx = list.findIndex(x => (x.w || '').toLowerCase() === cleanWord.toLowerCase());
      let saved = false;
      if (idx >= 0) {
        list.splice(idx, 1);
      } else {
        list.push({
          w: cleanWord,
          tr: String(tr || '').trim().slice(0, 500),
          read: String(read || '').trim().slice(0, 300),
          ctx: String(ctx || '').trim().slice(0, 500),
          url: DOM.parseSafeHttpUrl(url),
          d: DOM.today(),
        });
        saved = true;
      }
      this.saveWords(list, pair);
      return saved;
    }

    static clearWords(pair) { this.saveWords([], pair); }

    static onWordsChanged(callback) {
      const cleanups = [];
      if (typeof GM_addValueChangeListener === 'function') {
        const listenerId = GM_addValueChangeListener(
          this.KEYS.WORDS,
          (name, old_value, new_value, remote) => {
            if (!remote) return;
            try {
              const parsed = new_value
                ? (typeof new_value === 'string' ? JSON.parse(new_value) : new_value)
                : {};
              callback(parsed);
            } catch {}
          }
        );
        cleanups.push(() => {
          if (typeof GM_removeValueChangeListener === 'function') GM_removeValueChangeListener(listenerId);
        });
      }
      const onStorage = e => {
        if (e.key === this.LS_KEYS.WORDS) {
          try { callback(this.loadWordsMap()); } catch {}
        }
      };
      window.addEventListener('storage', onStorage);
      cleanups.push(() => window.removeEventListener('storage', onStorage));
      return () => cleanups.forEach(fn => { try { fn(); } catch {} });
    }

    static onConfigChanged(callback) {
      const cleanups = [];
      if (typeof GM_addValueChangeListener === 'function') {
        const listenerId = GM_addValueChangeListener(
          this.KEYS.CONFIG,
          (name, old_value, new_value, remote) => {
            if (!remote) return;
            try { callback(this.loadConfig()); } catch {}
          }
        );
        cleanups.push(() => {
          if (typeof GM_removeValueChangeListener === 'function') GM_removeValueChangeListener(listenerId);
        });
      }
      const onStorage = e => {
        if (e.key === this.LS_KEYS.CONFIG) {
          try { callback(this.loadConfig()); } catch {}
        }
      };
      window.addEventListener('storage', onStorage);
      cleanups.push(() => window.removeEventListener('storage', onStorage));
      return () => cleanups.forEach(fn => { try { fn(); } catch {} });
    }
  }

  // ==========================================================================
  // 4. TRANSLATION PROVIDERS
  // ==========================================================================

  class TranslationProvider {
    constructor(id, name, badgeKey, hintKey, needKey = false) {
      this.id = id; this.name = name; this.badgeKey = badgeKey;
      this.hintKey = hintKey; this.needKey = needKey; this.cooldownUntil = 0;
    }
    isAvailable(cfg) {
      if (this.needKey && !StorageService.isValidDeepLKey(cfg.deeplKey)) return false;
      return Date.now() >= this.cooldownUntil;
    }
    setCooldown(ms) { this.cooldownUntil = Date.now() + ms; }
    resetCooldown() { this.cooldownUntil = 0; }
    async translate() { throw new Error('Method translate() must be implemented'); }
  }

  class GoogleProvider extends TranslationProvider {
    constructor() { super('google', 'Google', 'prov_google_badge', 'prov_google_hint'); }
    async translate(text, cfg) {
      const sl = encodeURIComponent(cfg.studyLang);
      const tl = encodeURIComponent(cfg.nativeLang);
      const res = await HttpClient.request({
        method: 'GET',
        url: `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${tl}&dt=t&dt=bd&dt=at&dt=rm&dj=1&q=${encodeURIComponent(text)}`,
      });
      const data = JSON.parse(res.responseText);
      const main = (data.sentences || []).map(s => s.trans || '').join('').trim();
      const translitSrc = (data.sentences || []).map(s => s.src_translit || '').join('').trim();
      const alts = [];
      (data.alternative_translations || []).forEach(a => {
        (a.alternative || []).forEach(x => {
          const w = String((x && x.word) || '').trim();
          if (w) alts.push(w);
        });
      });
      const mainLc = main.toLowerCase();
      const altList = [...new Set(alts)].filter(w => w.toLowerCase() !== mainLc).slice(0, 5);
      return {
        main,
        dict: (data.dict || []).slice(0, 3).map(x => ({ pos: x.pos, terms: (x.terms || []).slice(0, 5) })),
        translitSrc, alts: altList,
      };
    }
  }

  class EdgeProvider extends TranslationProvider {
    constructor() { super('edge', 'MS Bing', 'prov_edge_badge', 'prov_edge_hint'); this.token = { val: '', exp: 0 }; }
    async translate(text, cfg) {
      if (Date.now() > this.token.exp) {
        const authRes = await HttpClient.request({ method: 'GET', url: 'https://edge.microsoft.com/translate/auth' });
        const auth = authRes.responseText.trim();
        if (!auth) throw new Error(I18n.t('err_ms_token'));
        this.token = { val: auth, exp: Date.now() + 8 * 60 * 1000 };
      }
      const mapLang = code => (code === 'zh' ? 'zh-Hans' : code);
      const from = encodeURIComponent(mapLang(cfg.studyLang));
      const to = encodeURIComponent(mapLang(cfg.nativeLang));
      let res;
      try {
        res = await HttpClient.request({
          method: 'POST',
          url: `https://api-edge.cognitive.microsofttranslator.com/translate?api-version=3.0&from=${from}&to=${to}`,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.token.val}` },
          data: JSON.stringify([{ Text: text }]),
        });
      } catch (err) {
        if (err && (err.status === 401 || err.status === 403)) {
          this.token = { val: '', exp: 0 };
        }
        throw err;
      }
      const data = JSON.parse(res.responseText);
      return { main: (data[0]?.translations?.[0]?.text || '').trim(), dict: [], translitSrc: '', alts: [] };
    }
  }

  class DeepLProvider extends TranslationProvider {
    constructor() { super('deepl', 'DeepL', 'prov_deepl_badge', 'prov_deepl_hint', true); }
    async translate(text, cfg) {
      const key = cfg.deeplKey.trim();
      if (!StorageService.isValidDeepLKey(key)) throw new Error(I18n.t('err_deepl_key'));
      const isFreeKey = key.endsWith(':fx');
      const apiUrl = isFreeKey ? 'https://api-free.deepl.com/v2/translate' : 'https://api.deepl.com/v2/translate';
      let targetLang = cfg.nativeLang.toUpperCase();
      if (targetLang === 'EN') targetLang = 'EN-US';
      if (targetLang === 'PT') targetLang = 'PT-PT';
      const sourceLang = cfg.studyLang.toUpperCase();
      const res = await HttpClient.request({
        method: 'POST', url: apiUrl,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `DeepL-Auth-Key ${key}` },
        data: `text=${encodeURIComponent(text)}&source_lang=${encodeURIComponent(sourceLang)}&target_lang=${encodeURIComponent(targetLang)}`,
      });
      const data = JSON.parse(res.responseText);
      return { main: (data.translations?.[0]?.text || '').trim(), dict: [], translitSrc: '', alts: [] };
    }
  }

  class MyMemoryProvider extends TranslationProvider {
    constructor() { super('mymemory', 'MyMemory', 'prov_mm_badge', 'prov_mm_hint'); }
    async translate(text, cfg) {
      const sl = encodeURIComponent(cfg.studyLang);
      const tl = encodeURIComponent(cfg.nativeLang);
      const res = await HttpClient.request({
        method: 'GET',
        url: `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${sl}|${tl}`,
      });
      const data = JSON.parse(res.responseText);
      // MyMemory may return HTTP 200 with a non-200 responseStatus on errors.
      if (data.responseStatus && data.responseStatus !== 200) {
        throw new Error(data.responseDetails || I18n.t('err_empty'));
      }
      const out = String(data.responseData?.translatedText || '').trim();
      if (data.quotaFinished || /MYMEMORY WARNING/i.test(out)) throw new Error(I18n.t('err_quota'));
      return { main: out, dict: [], translitSrc: '', alts: [] };
    }
  }

  class TranslationManager {
    constructor() {
      this.providers = {
        google: new GoogleProvider(), edge: new EdgeProvider(),
        deepl: new DeepLProvider(), mymemory: new MyMemoryProvider(),
      };
      this.defaultOrder = ['google', 'edge', 'deepl', 'mymemory'];
    }
    getProvider(id) { return Object.hasOwn(this.providers, id) ? this.providers[id] : this.providers.google; }
    resolveOrder(cfg) {
      const seen = new Set(); const order = [];
      const src = Array.isArray(cfg.providerOrder) ? cfg.providerOrder : [];
      for (const id of src) {
        if (Object.hasOwn(this.providers, id) && !seen.has(id)) { seen.add(id); order.push(id); }
      }
      for (const id of this.defaultOrder) if (!seen.has(id)) { seen.add(id); order.push(id); }
      return order;
    }
    async translate(text, cfg, onProgress) {
      const queue = this.resolveOrder(cfg).map(id => this.providers[id]);
      const errors = [];
      for (const provider of queue) {
        if (!provider.isAvailable(cfg)) { errors.push(`${provider.name}: ${I18n.t('err_unavailable')}`); continue; }
        if (onProgress) onProgress(provider);
        try {
          const res = await provider.translate(text, cfg);
          if (!res.main) throw new Error(I18n.t('err_empty'));
          provider.resetCooldown();
          return { ...res, providerId: provider.id, providerName: provider.name };
        } catch (err) {
          const pause = [403, 429, 456].includes(err.status || 0) ? 30000 : 10000;
          provider.setCooldown(pause);
          errors.push(`${provider.name}: ${err.message || I18n.t('err_network')}`);
        }
      }
      throw new Error(errors.join('\n'));
    }
  }

  // ==========================================================================
  // 5. UI COMPONENTS & STYLES
  // ==========================================================================

  class StyleInjector {
    static _themeBlock(sel) {
      return `
${sel('classic')} {
  --ywc-bg: rgba(24,24,27,.96); --ywc-panel:#27272a; --ywc-panel-h:#3f3f46; --ywc-fg:#f4f4f5; --ywc-mut:#a1a1aa;
  --ywc-acc:#ffd600; --ywc-acc-fg:#000; --ywc-brd:#3f3f46; --ywc-hov-bg:rgba(255,214,0,.25);
  --ywc-sel-bg:rgba(255,214,0,.35); --ywc-err:#f87171; --ywc-ok:#4ade80; --ywc-sub-shadow: rgba(0,0,0,.5);
}
${sel('youtube')} {
  --ywc-bg: rgba(15,15,15,.95); --ywc-panel:#212121; --ywc-panel-h:#3d3d3d; --ywc-fg:#f1f1f1; --ywc-mut:#aaa;
  --ywc-acc:#fff; --ywc-acc-fg:#0f0f0f; --ywc-brd:#303030; --ywc-hov-bg:rgba(255,255,255,.15);
  --ywc-sel-bg:rgba(255,255,255,.24); --ywc-err:#ff8f8f; --ywc-ok:#7fd67f; --ywc-sub-shadow: rgba(0,0,0,.6);
}
${sel('light')} {
  --ywc-bg: rgba(255,255,255,.97); --ywc-panel:#f2f2f2; --ywc-panel-h:#e5e5e5; --ywc-fg:#0f0f0f; --ywc-mut:#606060;
  --ywc-acc:#065fd4; --ywc-acc-fg:#fff; --ywc-brd:#e0e0e0; --ywc-hov-bg:rgba(6,95,212,.12);
  --ywc-sel-bg:rgba(6,95,212,.18); --ywc-err:#c62828; --ywc-ok:#2e7d32; --ywc-sub-shadow: rgba(0,0,0,.25);
}
${sel('midnight')} {
  --ywc-bg: rgba(0,0,0,.92); --ywc-panel:#101010; --ywc-panel-h:#1f1f1f; --ywc-fg:#eaeaea; --ywc-mut:#8a8a8a;
  --ywc-acc:#00e5a0; --ywc-acc-fg:#000; --ywc-brd:#242424; --ywc-hov-bg:rgba(0,229,160,.2);
  --ywc-sel-bg:rgba(0,229,160,.28); --ywc-err:#ff7070; --ywc-ok:#5df5a2; --ywc-sub-shadow: rgba(0,0,0,.7);
}`;
    }

    static getLightDomCss() {
      return `
${this._themeBlock(name => `[data-ywc-theme="${name}"]`)}
.ywc-on .ytp-caption-window-container { opacity: 0 !important; pointer-events: none !important; }
.ywc-sub-container {
  position: absolute; left: 50%; transform: translateX(-50%); max-width: 90%; z-index: 2147483000;
  display: none; text-align: center; user-select: text; -webkit-user-select: text; pointer-events: auto; cursor: text;
}
.ywc-sub-box {
  display: inline-block; padding: 4px 12px; border-radius: 8px; line-height: 1.35; font-weight: 500;
  box-shadow: 0 4px 14px var(--ywc-sub-shadow); position: relative; z-index: 0;
}
.ywc-sub-box::selection, .ywc-sub-box *::selection { background: transparent !important; color: inherit !important; }
.ywc-hl-layer { position: absolute; inset: 0; z-index: -1; pointer-events: none; }
.ywc-hl { position: absolute; background: var(--ywc-sel-bg); border-radius: 5px; }
.ywc-w { cursor: pointer; border-radius: 4px; }
.ywc-w:hover { background: var(--ywc-hov-bg); }
.ywc-pop {
  position: absolute; top: 12px; left: 50%; transform: translateX(-50%); width: min(90%, 460px);
  max-height: calc(100% - 130px); overflow-y: auto; z-index: 2147483002; display: none;
  background: var(--ywc-bg); backdrop-filter: blur(8px); color: var(--ywc-fg); border-radius: 12px;
  padding: 12px 14px; text-align: left; font: 14px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  box-shadow: 0 8px 30px rgba(0,0,0,0.7); border: 1px solid var(--ywc-brd); box-sizing: border-box;
}
.ywc-pop.ywc-open { display: block; }
.ywc-pop .ywc-head { display: flex; align-items: center; gap: 6px; }
.ywc-pop .ywc-src { flex: 1; font-weight: 600; color: var(--ywc-acc); font-size: 16px; word-break: break-word; }
.ywc-pop .ywc-read { font-size: 13px; color: var(--ywc-mut); margin: -2px 0 6px; }
.ywc-pop .ywc-tr { font-size: 18px; font-weight: 500; margin: 8px 0 6px; color: var(--ywc-fg); cursor: pointer; transition: color .15s ease; }
.ywc-pop .ywc-tr:hover { color: var(--ywc-acc); }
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
  position: fixed; inset: 0; width: 100vw; height: 100vh;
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
.ywc-btn.ywc-btn-danger { background: var(--ywc-err); color: #000; border-color: var(--ywc-err); font-weight: 700; }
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
.ywc-input:focus, .ywc-select:focus { outline: none; border-color: var(--ywc-acc); }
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
.ywc-deepl-box .ywc-input { height: 32px; padding: 4px 8px; font-size: 12px; }
.ywc-deepl-link-row {
  display: flex; justify-content: space-between; align-items: center;
  flex-wrap: wrap; gap: 4px; font-size: 11px;
}
.ywc-deepl-link-row .ywc-desc { margin-bottom: 0; font-size: 11px; }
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
`;
    }

    static getToastCss() {
      return `
:host { all: initial; }
${this._themeBlock(name => `:host([data-ywc-theme="${name}"])`)}
.ywc-toast {
  position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%);
  max-width: min(90vw, 600px); background: #7c2d12; color: #fff;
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
      ['pointerdown', 'mousedown'].forEach(t => {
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
    }
  }

  class TranslationPopup {
    constructor(callbacks, theme) {
      this.callbacks = callbacks;
      this.node = DOM.el('div', 'ywc-pop');
      this.setTheme(theme);
      this.currentTranslationText = '';
      this.isCopying = false;
      this.copyTimeout = null;
      this.initUI();
    }

    setTheme(theme) {
      this.node.setAttribute('data-ywc-theme', Object.hasOwn(THEMES, theme) ? theme : 'youtube');
    }

    initUI() {
      const head = DOM.el('div', 'ywc-head');
      this.srcEl = DOM.el('div', 'ywc-src');
      this.btnSpeak = DOM.el('button', 'ywc-btn', '🔊');
      this.btnSave = DOM.el('button', 'ywc-btn', '⭐');
      this.btnClose = DOM.el('button', 'ywc-btn', '❌');
      head.append(this.srcEl, this.btnSpeak, this.btnSave, this.btnClose);

      this.readEl = DOM.el('div', 'ywc-read');
      this.trEl = DOM.el('div', 'ywc-tr');
      this.altEl = DOM.el('div', 'ywc-dict-row');
      this.dictEl = DOM.el('div', 'ywc-dict');
      const foot = DOM.el('div', 'ywc-foot');
      this.badgeEl = DOM.el('span', 'ywc-badge');
      foot.appendChild(this.badgeEl);

      this.node.append(head, this.readEl, this.trEl, this.altEl, this.dictEl, foot);

      ['pointerdown', 'mousedown'].forEach(t => {
        this.node.addEventListener(t, e => e.stopPropagation());
      });

      this.btnSpeak.onclick = () => this.callbacks.onSpeak();
      this.btnSave.onclick = () => this.callbacks.onToggleSave();
      this.btnClose.onclick = () => this.callbacks.onClose();

      this.trEl.onclick = async () => {
        if (!this.currentTranslationText || this.isCopying) return;
        this.isCopying = true;
        try {
          await navigator.clipboard.writeText(this.currentTranslationText);
          this.trEl.textContent = I18n.t('pop_copied');
          clearTimeout(this.copyTimeout);
          this.copyTimeout = setTimeout(() => {
            this.trEl.textContent = this.currentTranslationText;
            this.isCopying = false;
          }, 1000);
        } catch (e) {
          this.isCopying = false;
          console.warn('[YWC] Copy error:', e);
        }
      };

      this.updateLocalization();
    }

    updateLocalization() {
      this.btnSpeak.title = I18n.t('btn_speak');
      this.btnSave.title = I18n.t('btn_save');
      this.btnClose.title = I18n.t('btn_close');
      this.trEl.title = I18n.t('pop_copy_hint');
    }

    resetCopyState() { clearTimeout(this.copyTimeout); this.isCopying = false; }

    showLoading(text) {
      this.resetCopyState();
      this.currentTranslationText = '';
      this.srcEl.textContent = text;
      this.readEl.style.display = 'none';
      this.altEl.style.display = 'none';
      this.trEl.textContent = I18n.t('pop_translating');
      this.dictEl.style.display = 'none';
      this.dictEl.textContent = '';
      this.badgeEl.textContent = I18n.t('pop_polling');
      this.updateSaveButton(StorageService.hasWord(text, this.callbacks.pair()));
      this.node.classList.add('ywc-open');
    }

    setProgress(providerName) {
      if (this.node.classList.contains('ywc-open')) this.badgeEl.textContent = `${providerName}...`;
    }

    showResult(text, res) {
      this.resetCopyState();
      this.currentTranslationText = res.main;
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
      this.updateSaveButton(StorageService.hasWord(text, this.callbacks.pair()));
    }

    showError(text, message) {
      this.resetCopyState();
      this.currentTranslationText = '';
      this.srcEl.textContent = text;
      this.readEl.style.display = 'none';
      this.altEl.style.display = 'none';
      this.trEl.textContent = I18n.t('pop_failed');
      this.dictEl.style.display = 'block';
      this.dictEl.textContent = '';
      message.split('\n').forEach(msg => {
        const row = DOM.el('div', 'ywc-dict-row', msg);
        row.style.color = 'var(--ywc-err)';
        this.dictEl.appendChild(row);
      });
      this.badgeEl.textContent = I18n.t('pop_fail_badge');
      this.updateSaveButton(StorageService.hasWord(text, this.callbacks.pair()));
    }

    updateSaveButton(isSaved) {
      this.btnSave.textContent = '⭐';
      this.btnSave.classList.toggle('ywc-dim', !isSaved);
    }

    close() { this.resetCopyState(); this.node.classList.remove('ywc-open'); }
    isOpen() { return this.node.classList.contains('ywc-open'); }
  }

  // ==========================================================================
  // 6. MODALS (ISOLATED IN CLOSED SHADOW DOM)
  // ==========================================================================

  /**
   * Modals render inside a closed Shadow DOM so host page scripts cannot
   * inspect sensitive inputs such as the DeepL API key.
   */
  class BaseModal {
    constructor(titleText, app) {
      this.app = app;
      this.app.freeze(true);
      this.app.isModalOpen = true;
      this.app.activeModal = this;

      this.prevBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';

      this.host = DOM.el('div', 'ywc-modal-host');
      this.setTheme(this.app.config.theme);
      this.shadow = this.host.attachShadow({ mode: 'closed' });

      const style = DOM.el('style');
      style.textContent = StyleInjector.getModalCss();
      this.shadow.appendChild(style);

      this.overlay = DOM.el('div', 'ywc-overlay');
      this.modal = DOM.el('div', 'ywc-modal');
      this.modal.tabIndex = -1;

      const head = DOM.el('div', 'ywc-modal-title');
      this.titleEl = DOM.el('span', null, titleText);
      head.append(this.titleEl);

      this.actionsWrap = DOM.el('div', 'ywc-modal-actions');
      this.btnX = DOM.el('button', 'ywc-btn', '❌');
      this.btnX.title = I18n.t('btn_close');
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

      window.addEventListener('keydown', this.keyHandler, true);
      this.onNavigateHandler = () => this.close();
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
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      const insideModal = path.includes(this.modal) || path.includes(this.host);
      if (!insideModal) {
        if (['Space', 'KeyK', 'KeyJ', 'KeyL', 'KeyF', 'KeyT', 'KeyC', 'KeyM'].includes(e.code)) {
          e.preventDefault();
          e.stopPropagation();
        }
      }
    }

    close(handoff = false) {
      if (this.isClosed) return;
      this.isClosed = true;
      if (this.prevBodyOverflow !== undefined) {
        document.body.style.overflow = this.prevBodyOverflow;
      }
      window.removeEventListener('keydown', this.keyHandler, true);
      window.removeEventListener('yt-navigate-finish', this.onNavigateHandler);
      document.removeEventListener('fullscreenchange', this.onFullscreenHandler);
      if (this.domObserver) { this.domObserver.disconnect(); this.domObserver = null; }
      if (this.host.isConnected) this.host.remove();
      if (this.app.activeModal === this) this.app.activeModal = null;
      this.app.isModalOpen = false;
      if (!handoff) this.app.unfreeze(true);
    }
  }

  class SettingsModal extends BaseModal {
    constructor(app) {
      super(I18n.t('settings_title'), app);
      this.app.config = StorageService.loadConfig();
      this.draftConfig = {
        ...this.app.config,
        providerOrder: [...this.app.config.providerOrder],
        ttsOrder: [...this.app.config.ttsOrder],
      };
      this.render();
    }

    render() {
      const cfg = this.draftConfig;

      const tabs = DOM.el('div', 'ywc-settings-tabs');
      const tabDefs = [
        { id: 'interface', label: I18n.t('tab_interface') },
        { id: 'translation', label: I18n.t('tab_translation') },
      ];
      const contents = {};
      tabDefs.forEach((def, i) => {
        const btn = DOM.el('button', `ywc-settings-tab ${i === 0 ? 'active' : ''}`, def.label);
        const content = DOM.el('div', `ywc-settings-content ${i === 0 ? 'active' : ''}`);
        btn.onclick = () => {
          tabs.querySelectorAll('.ywc-settings-tab').forEach(t => t.classList.remove('active'));
          Object.values(contents).forEach(c => c.classList.remove('active'));
          btn.classList.add('active'); content.classList.add('active');
        };
        tabs.appendChild(btn); contents[def.id] = content;
      });

      const secUi = DOM.el('div', 'ywc-section');

      const toggleRow = DOM.el('label', 'ywc-toggle-row');
      const chkEnabled = DOM.el('input', 'ywc-toggle-input');
      chkEnabled.type = 'checkbox';
      chkEnabled.checked = Boolean(cfg.enabled);
      chkEnabled.onchange = () => {
        cfg.enabled = chkEnabled.checked;
        this.app.applyEnabledVisuals(cfg.enabled);
      };
      const toggleText = DOM.el('span', 'ywc-toggle-text');
      toggleText.append(
        DOM.el('span', 'ywc-toggle-title', I18n.t('toggle_enabled_label')),
        DOM.el('span', 'ywc-toggle-hint', I18n.t('toggle_enabled_hint'))
      );
      toggleRow.append(chkEnabled, toggleText);
      secUi.appendChild(toggleRow);

      secUi.appendChild(DOM.el('label', 'ywc-label', I18n.t('ui_lang_label')));
      const sLang = DOM.el('select', 'ywc-select ywc-narrow');
      UI_LANGS.forEach(code => {
        const o = DOM.el('option', null, LANGUAGES[code].native);
        o.value = code; if (cfg.uiLang === code) o.selected = true;
        sLang.appendChild(o);
      });
      sLang.onchange = () => { cfg.uiLang = sLang.value; };
      secUi.appendChild(sLang);

      secUi.appendChild(DOM.el('label', 'ywc-label', I18n.t('theme_label')));
      const sTheme = DOM.el('select', 'ywc-select ywc-narrow');
      Object.keys(THEMES).forEach(id => {
        const o = DOM.el('option', null, I18n.t(THEMES[id].nameKey));
        o.value = id; if (cfg.theme === id) o.selected = true;
        sTheme.appendChild(o);
      });
      sTheme.onchange = () => {
        cfg.theme = sTheme.value;
        this.app.applyTheme(cfg.theme);
        this.app.overlay.applyStyles(cfg);
      };
      secUi.appendChild(sTheme);

      secUi.appendChild(DOM.el('label', 'ywc-label', I18n.t('typography_label')));
      const typoRow = DOM.el('div', 'ywc-typography-row');

      const sFont = DOM.el('select', 'ywc-select ywc-font-family');
      FONT_PRESETS.forEach(f => {
        const o = DOM.el('option', null, I18n.t(f.nameKey));
        o.value = f.id; if (cfg.fontFamily === f.id) o.selected = true;
        sFont.appendChild(o);
      });
      sFont.onchange = () => { cfg.fontFamily = sFont.value; this.app.overlay.applyStyles(cfg); };

      const sSize = DOM.el('select', 'ywc-select ywc-font-size');
      const sizes = [16, 18, 20, 22, 24, 26, 28, 32];
      const nearest = sizes.reduce((a, b) => Math.abs(b - cfg.fontSize) < Math.abs(a - cfg.fontSize) ? b : a);
      sizes.forEach(v => {
        const o = DOM.el('option', null, `${v}px`);
        o.value = v; if (v === nearest) o.selected = true;
        sSize.appendChild(o);
      });
      sSize.onchange = () => { cfg.fontSize = Number(sSize.value); this.app.overlay.applyStyles(cfg); };

      typoRow.append(sFont, sSize);
      secUi.appendChild(typoRow);

      secUi.appendChild(DOM.el('label', 'ywc-label', I18n.t('bg_opacity_label')));
      const opacityRow = DOM.el('div', 'ywc-range-row');
      const rOpacity = DOM.el('input', 'ywc-range');
      rOpacity.type = 'range'; rOpacity.min = '0'; rOpacity.max = '100'; rOpacity.step = '5';
      rOpacity.value = String(cfg.bgOpacity);
      const vOpacity = DOM.el('span', 'ywc-range-val', `${cfg.bgOpacity}%`);
      rOpacity.oninput = () => {
        cfg.bgOpacity = Number(rOpacity.value);
        vOpacity.textContent = `${cfg.bgOpacity}%`;
        this.app.overlay.applyStyles(cfg);
      };
      opacityRow.append(rOpacity, vOpacity);
      secUi.appendChild(opacityRow);

      secUi.appendChild(DOM.el('label', 'ywc-label', I18n.t('bottom_offset_label')));
      const offsetRow = DOM.el('div', 'ywc-range-row');
      const rOffset = DOM.el('input', 'ywc-range');
      rOffset.type = 'range'; rOffset.min = '0'; rOffset.max = '400'; rOffset.step = '5';
      rOffset.value = String(cfg.bottomOffset);
      const vOffset = DOM.el('span', 'ywc-range-val', `${cfg.bottomOffset}px`);
      rOffset.oninput = () => {
        cfg.bottomOffset = Number(rOffset.value);
        vOffset.textContent = `${cfg.bottomOffset}px`;
        this.app.overlay.applyStyles(cfg);
      };
      offsetRow.append(rOffset, vOffset);
      secUi.appendChild(offsetRow);

      contents.interface.appendChild(secUi);

      const secLangs = DOM.el('div', 'ywc-section');
      const langGrid = DOM.el('div', 'ywc-lang-grid');

      const studyWrap = DOM.el('div');
      studyWrap.appendChild(DOM.el('label', 'ywc-label', I18n.t('study_lang_label')));
      const studySelect = DOM.el('select', 'ywc-select');
      TRANS_LANGS.forEach(code => {
        const o = DOM.el('option', null, LANGUAGES[code].native);
        o.value = code; if (cfg.studyLang === code) o.selected = true;
        studySelect.appendChild(o);
      });
      studyWrap.appendChild(studySelect);

      const nativeWrap = DOM.el('div');
      nativeWrap.appendChild(DOM.el('label', 'ywc-label', I18n.t('native_lang_label')));
      const nativeSelect = DOM.el('select', 'ywc-select');
      TRANS_LANGS.forEach(code => {
        const o = DOM.el('option', null, LANGUAGES[code].native);
        o.value = code; if (cfg.nativeLang === code) o.selected = true;
        nativeSelect.appendChild(o);
      });
      nativeWrap.appendChild(nativeSelect);

      const syncLanguages = (changedSource) => {
        if (cfg.studyLang === cfg.nativeLang) {
          const fallback = cfg.studyLang === 'en' ? 'es' : 'en';
          if (changedSource === 'study') {
            cfg.nativeLang = fallback;
            nativeSelect.value = fallback;
          } else {
            cfg.studyLang = fallback;
            studySelect.value = fallback;
          }
        }
      };

      studySelect.onchange = () => { cfg.studyLang = studySelect.value; syncLanguages('study'); };
      nativeSelect.onchange = () => { cfg.nativeLang = nativeSelect.value; syncLanguages('native'); };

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
        up.title = I18n.t('prov_up'); up.disabled = i === 0;
        const down = DOM.el('button', 'ywc-mini', '▼');
        down.title = I18n.t('prov_down'); down.disabled = i === total - 1;
        up.onclick = ev => { ev.stopPropagation(); onUp(); };
        down.onclick = ev => { ev.stopPropagation(); onDown(); };
        nav.append(up, down);
        head.append(nav);
        opt.append(head);
        return opt;
      };

      const swapIn = (arr, i, j) => { [arr[i], arr[j]] = [arr[j], arr[i]]; };

      secLangs.appendChild(DOM.el('label', 'ywc-label', I18n.t('sec_provider')));
      secLangs.appendChild(DOM.el('div', 'ywc-desc', I18n.t('prov_order_hint')));
      const providerListWrap = DOM.el('div');
      secLangs.appendChild(providerListWrap);

      let deeplBadgeNode = null;
      const renderProviders = () => {
        providerListWrap.textContent = '';
        deeplBadgeNode = null;
        cfg.providerOrder = this.app.transManager.resolveOrder(cfg);
        cfg.providerOrder.forEach((id, i) => {
          const p = this.app.transManager.getProvider(id);
          let badgeLabel = I18n.t(p.badgeKey);
          let isConfigured = false;
          if (p.id === 'deepl') {
            isConfigured = StorageService.isValidDeepLKey(cfg.deeplKey);
            badgeLabel = isConfigured ? I18n.t('key_connected') : I18n.t('key_needed');
          }
          const row = makeRow(p.name, i, cfg.providerOrder.length,
            () => { swapIn(cfg.providerOrder, i - 1, i); renderProviders(); },
            () => { swapIn(cfg.providerOrder, i + 1, i); renderProviders(); },
            i === 0);
          const head = row.firstChild;
          const badge = DOM.el('span', `ywc-badge ywc-badge-status ${isConfigured ? 'ywc-badge-ok' : ''}`, badgeLabel);
          badge.title = badgeLabel;
          if (p.id === 'deepl') deeplBadgeNode = badge;
          head.insertBefore(badge, head.lastChild);
          row.append(DOM.el('div', 'ywc-desc', I18n.t(p.hintKey)));

          if (p.id === 'deepl') {
            const deeplBox = DOM.el('div', 'ywc-deepl-box');
            const inpKey = DOM.el('input', 'ywc-input');
            inpKey.type = 'password';
            inpKey.autocomplete = 'off';
            inpKey.spellcheck = false;
            inpKey.placeholder = 'DeepL API Key (xxxxxxxx-xxxx:fx)';
            inpKey.value = cfg.deeplKey || '';
            inpKey.oninput = () => {
              cfg.deeplKey = inpKey.value.trim();
              if (deeplBadgeNode) {
                const hasKey = StorageService.isValidDeepLKey(cfg.deeplKey);
                const label = hasKey ? I18n.t('key_connected') : I18n.t('key_needed');
                deeplBadgeNode.textContent = label; deeplBadgeNode.title = label;
                deeplBadgeNode.classList.toggle('ywc-badge-ok', hasKey);
              }
            };

            const linkRow = DOM.el('div', 'ywc-deepl-link-row');
            const hintSpan = DOM.el('span', 'ywc-desc', I18n.t('deepl_hint_prefix') + I18n.t('deepl_hint_bold') + I18n.t('deepl_hint_suffix'));
            const apiLink = DOM.el('a', 'ywc-link', I18n.t('deepl_link'));
            apiLink.href = 'https://www.deepl.com/pro-api';
            apiLink.target = '_blank';
            apiLink.rel = 'noopener noreferrer';

            linkRow.append(hintSpan, apiLink);
            const privacyNote = DOM.el('div', 'ywc-privacy-note', I18n.t('deepl_privacy_note'));
            deeplBox.append(inpKey, linkRow, privacyNote);
            row.appendChild(deeplBox);
          }

          providerListWrap.appendChild(row);
        });
      };
      renderProviders();

      secLangs.appendChild(DOM.el('label', 'ywc-label', I18n.t('tts_sec')));
      secLangs.appendChild(DOM.el('div', 'ywc-desc', I18n.t('tts_order_hint')));
      const ttsListWrap = DOM.el('div');
      secLangs.appendChild(ttsListWrap);
      const TTS_CONFIG = {
        google: { nameKey: 'tts_google', hintKey: 'tts_google_hint' },
        os:     { nameKey: 'tts_os',     hintKey: 'tts_os_hint' },
      };
      const renderTts = () => {
        ttsListWrap.textContent = '';
        cfg.ttsOrder = StorageService.sanitizeTtsOrder(cfg.ttsOrder);
        cfg.ttsOrder.forEach((id, i) => {
          if (!Object.hasOwn(TTS_CONFIG, id)) return;
          const item = TTS_CONFIG[id];
          const row = makeRow(I18n.t(item.nameKey), i, cfg.ttsOrder.length,
            () => { swapIn(cfg.ttsOrder, i - 1, i); renderTts(); },
            () => { swapIn(cfg.ttsOrder, i + 1, i); renderTts(); },
            i === 0);
          row.append(DOM.el('div', 'ywc-desc', I18n.t(item.hintKey)));
          ttsListWrap.appendChild(row);
        });
      };
      renderTts();

      contents.translation.appendChild(secLangs);

      const footer = DOM.el('div', 'ywc-foot');
      const btnCancel = DOM.el('button', 'ywc-btn', I18n.t('btn_cancel'));
      btnCancel.onclick = () => this.close();
      const btnSaveCfg = DOM.el('button', 'ywc-btn ywc-act', I18n.t('btn_save_cfg'));
      btnSaveCfg.onclick = () => {
        const langChanged = this.app.config.uiLang !== this.draftConfig.uiLang;
        this.app.config = StorageService.sanitizeConfig({ ...this.draftConfig });
        StorageService.saveConfig(this.app.config);
        this.app.applyTheme(this.app.config.theme);
        this.app.overlay.applyStyles(this.app.config);
        this.app.applyEnabledVisuals(this.app.config.enabled);
        if (langChanged) {
          I18n.init(this.app.config.uiLang);
          this.app.updateLocalization();
        }
        this.close();
      };
      footer.append(btnCancel, btnSaveCfg);

      this.modal.append(tabs, contents.interface, contents.translation, footer);
    }

    close(handoff = false) {
      if (!handoff) {
        // Revert live-preview changes when closing without saving.
        this.app.applyTheme(this.app.config.theme);
        this.app.overlay.applyStyles(this.app.config);
        this.app.applyEnabledVisuals(this.app.config.enabled);
      }
      super.close(handoff);
    }
  }

  class VocabularyModal extends BaseModal {
    constructor(app) {
      super(I18n.t('vocab_title'), app);
      this.cardKeyHandler = null;
      this.clearConfirmTimer = null;
      this.pairPills = new Map();
      this.exportTa = null;
      this.btnCopy = null;
      this.btnDl = null;
      this.btnDlAll = null;
      this.btnClear = null;
      this.wordsMap = StorageService.loadWordsMap();
      this.pair = StorageService.pairKey(app.config);
      this.pairs = Object.keys(this.wordsMap)
        .filter(k => PAIR_RE.test(k) && Array.isArray(this.wordsMap[k]) && this.wordsMap[k].length)
        .sort();
      if (!this.pairs.includes(this.pair)) this.pairs.unshift(this.pair);
      this.loadPair(this.pair);

      const btnHdrSettings = DOM.el('button', 'ywc-btn ywc-btn-hdr-settings', '⚙️ ' + I18n.t('btn_settings'));
      btnHdrSettings.title = I18n.t('btn_settings');
      btnHdrSettings.onclick = () => {
        this.close(true);
        this.app.openModal(SettingsModal);
      };
      this.actionsWrap.insertBefore(btnHdrSettings, this.btnX);

      this.render();
    }

    pairLabel(p) {
      const [s, n] = String(p).split('-');
      return `${(s || '').toUpperCase()} → ${(n || '').toUpperCase()}`;
    }

    loadPair(pair) { this.pair = pair; this.list = StorageService.loadWords(pair); }

    updatePairPill(pair) {
      const pill = this.pairPills.get(pair);
      if (pill) {
        const count = Object.hasOwn(this.wordsMap, pair) && Array.isArray(this.wordsMap[pair])
          ? this.wordsMap[pair].length : 0;
        pill.textContent = `${this.pairLabel(pair)} (${count})`;
      }
    }

    refreshExportContent() {
      if (this.exportTa) {
        const lines = ['#separator:tab', '#html:true'];
        this.list.forEach(x => lines.push(this.entryToLine(x)));
        this.exportTa.value = lines.join('\n');
      }
      const isEmpty = this.list.length === 0;
      const hasAnyWords = Object.keys(this.wordsMap).some(
        k => PAIR_RE.test(k) && Array.isArray(this.wordsMap[k]) && this.wordsMap[k].length > 0
      );
      if (this.btnCopy) this.btnCopy.disabled = isEmpty;
      if (this.btnDl) this.btnDl.disabled = isEmpty;
      if (this.btnDlAll) this.btnDlAll.disabled = !hasAnyWords;
      if (this.btnClear) this.btnClear.disabled = isEmpty;
    }

    switchPair(pair) {
      if (this.cardKeyHandler) { window.removeEventListener('keydown', this.cardKeyHandler, true); this.cardKeyHandler = null; }
      clearTimeout(this.clearConfirmTimer);
      this.clearConfirmTimer = null;
      if (this.contentWrap) this.contentWrap.remove();
      this.loadPair(pair);
      this.renderBody();
    }

    render() {
      this.pairBar = DOM.el('div', 'ywc-pair-bar');
      this.pairs.forEach(p => {
        const count = Object.hasOwn(this.wordsMap, p) && Array.isArray(this.wordsMap[p]) ? this.wordsMap[p].length : 0;
        const pill = DOM.el('button', `ywc-pair-pill ${p === this.pair ? 'active' : ''}`, `${this.pairLabel(p)} (${count})`);
        this.pairPills.set(p, pill);
        pill.onclick = () => {
          this.pairBar.querySelectorAll('.ywc-pair-pill').forEach(el => el.classList.remove('active'));
          pill.classList.add('active');
          this.switchPair(p);
        };
        this.pairBar.appendChild(pill);
      });
      this.modal.appendChild(this.pairBar);

      this.renderBody();
    }

    renderBody() {
      this.contentWrap = DOM.el('div');
      const tabs = DOM.el('div', 'ywc-tabs');
      const tabFcBtn = DOM.el('button', 'ywc-tab active', I18n.t('tab_cards'));
      const tabExBtn = DOM.el('button', 'ywc-tab', I18n.t('tab_export'));
      tabs.append(tabFcBtn, tabExBtn);
      const fcContent = this.createFlashcardTab();
      const exContent = this.createExportTab();
      tabFcBtn.onclick = () => {
        tabExBtn.classList.remove('active'); tabFcBtn.classList.add('active');
        exContent.classList.remove('active'); fcContent.classList.add('active');
        if (this.cardKeyHandler) window.addEventListener('keydown', this.cardKeyHandler, true);
      };
      tabExBtn.onclick = () => {
        tabFcBtn.classList.remove('active'); tabExBtn.classList.add('active');
        fcContent.classList.remove('active'); exContent.classList.add('active');
        if (this.cardKeyHandler) window.removeEventListener('keydown', this.cardKeyHandler, true);
      };
      this.contentWrap.append(tabs, fcContent, exContent);
      this.modal.appendChild(this.contentWrap);
    }

    createFlashcardTab() {
      const fcContent = DOM.el('div', 'ywc-tab-content active');
      if (this.list.length === 0) {
        fcContent.appendChild(DOM.el('div', 'ywc-desc', I18n.t('vocab_empty')));
        return fcContent;
      }
      const shuffled = [...this.list];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      let idx = 0, isFlipped = false;
      const cardBox = DOM.el('div', 'ywc-card-box');
      const wEl = DOM.el('div', 'ywc-card-word');
      const readEl = DOM.el('div', 'ywc-read');
      const trEl = DOM.el('div', 'ywc-card-tr');
      const ctxEl = DOM.el('div', 'ywc-card-ctx');
      const urlEl = DOM.el('a', 'ywc-link ywc-card-url');
      const hintEl = DOM.el('div', 'ywc-card-hint');
      cardBox.append(wEl, readEl, trEl, ctxEl, urlEl, hintEl);

      const renderCard = () => {
        const item = shuffled[idx];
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
          DOM.safeHighlight(ctxEl, item.ctx, item.w);
          const safeUrl = DOM.parseSafeHttpUrl(item.url);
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
      const deleteCurrentCard = () => {
        const item = shuffled[idx];
        if (!item) return;
        const targetLower = (item.w || '').trim().toLowerCase();
        // Filter against fresh storage to avoid overwriting words saved in other tabs.
        const freshList = StorageService.loadWords(this.pair);
        const nextList = freshList.filter(x => (x.w || '').trim().toLowerCase() !== targetLower);
        StorageService.saveWords(nextList, this.pair);
        this.list = nextList;
        this.wordsMap = StorageService.loadWordsMap();
        this.updatePairPill(this.pair);
        this.refreshExportContent();
        if (this.app.popup.isOpen() && this.app.currentWord && this.pair === this.app.pairKey()) {
          this.app.popup.updateSaveButton(StorageService.hasWord(this.app.currentWord, this.pair));
        }
        shuffled.splice(idx, 1);
        if (shuffled.length === 0) {
          if (this.cardKeyHandler) {
            window.removeEventListener('keydown', this.cardKeyHandler, true);
            this.cardKeyHandler = null;
          }
          fcContent.textContent = '';
          fcContent.appendChild(DOM.el('div', 'ywc-desc', I18n.t('vocab_empty')));
          return;
        }
        if (idx >= shuffled.length) idx = 0;
        isFlipped = false;
        renderCard();
      };

      cardBox.onclick = flipCard;
      renderCard();

      const navBar = DOM.el('div', 'ywc-card-nav');
      const btnPrev = DOM.el('button', 'ywc-btn', I18n.t('btn_prev')); btnPrev.onclick = prevCard;
      const btnFlip = DOM.el('button', 'ywc-btn', I18n.t('btn_flip')); btnFlip.onclick = flipCard;
      const btnNext = DOM.el('button', 'ywc-btn ywc-act', I18n.t('btn_next')); btnNext.onclick = nextCard;
      const btnDel = DOM.el('button', 'ywc-btn ywc-btn-danger-ghost', '🗑');
      btnDel.title = I18n.t('btn_delete_word');
      btnDel.onclick = deleteCurrentCard;
      navBar.append(btnPrev, btnFlip, btnNext, btnDel);

      const subHint = DOM.el('div', 'ywc-card-subhint', I18n.t('card_subhint'));
      const warn = DOM.el('div', 'ywc-backup-warn', I18n.t('backup_warning'));
      fcContent.append(cardBox, navBar, subHint, warn);

      this.cardKeyHandler = e => {
        if (!fcContent.classList.contains('active')) return;
        const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
        // Resolve the real focused element inside our closed shadow tree.
        const t = path.includes(this.host) ? (this.shadow.activeElement || e.target) : e.target;
        const tag = (t && t.tagName) ? t.tagName : '';
        if (/^(INPUT|SELECT|TEXTAREA)$/.test(tag)) return;
        if ((e.code === 'Space' || e.code === 'Enter') && tag === 'BUTTON') return;
        if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); e.stopPropagation(); flipCard(); }
        else if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); e.stopPropagation(); nextCard(); }
        else if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); e.stopPropagation(); prevCard(); }
      };
      window.addEventListener('keydown', this.cardKeyHandler, true);
      return fcContent;
    }

    entryToLine(x) {
      const cleanWord = String(x.w || '').replace(/[\t\r\n]+/g, ' ').trim();
      const cleanTr = String(x.tr || '').replace(/[\t\r\n]+/g, ' ').trim();
      const cleanRead = String(x.read || '').replace(/[\t\r\n]+/g, ' ').trim();
      const cleanCtx = String(x.ctx || '').replace(/[\t\r\n]+/g, ' ').trim();
      const safeWord = DOM.escapeHtml(cleanWord);
      const safeTr = DOM.escapeHtml(cleanTr);
      const safeRead = DOM.escapeHtml(cleanRead);
      const ctxHtml = DOM.formatAnkiContext(cleanCtx, cleanWord);
      const safeUrl = DOM.parseSafeHttpUrl(x.url);

      let back = '';
      if (safeRead) back += `<span style="color:#a1a1aa;">[${safeRead}]</span><br>`;
      back += safeTr;
      if (ctxHtml) back += `<br><br><i>${ctxHtml}</i>`;
      if (safeUrl) back += `<br><a href="${DOM.escapeHtml(safeUrl)}">${DOM.escapeHtml(I18n.t('anki_video_link'))}</a>`;
      return `${safeWord}\t${back}`;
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
      ta.style.height = '22vh';
      ta.style.fontFamily = 'monospace';
      ta.style.fontSize = '12px';
      ta.readOnly = true;
      this.exportTa = ta;

      const exBar = DOM.el('div', 'ywc-foot');
      const btnCopy = DOM.el('button', 'ywc-btn', I18n.t('btn_copy'));
      this.btnCopy = btnCopy;
      btnCopy.onclick = async () => {
        if (this.list.length === 0) return;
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
        if (copied) {
          btnCopy.textContent = I18n.t('btn_copied');
          setTimeout(() => { btnCopy.textContent = I18n.t('btn_copy'); }, 2000);
        }
      };

      const btnDl = DOM.el('button', 'ywc-btn ywc-act', I18n.t('btn_dl_anki'));
      this.btnDl = btnDl;
      btnDl.onclick = () => {
        if (this.list.length === 0) return;
        const safePair = PAIR_RE.test(this.pair) ? this.pair : 'deck';
        const blob = new Blob([ta.value], { type: 'text/plain;charset=utf-8' });
        this.downloadBlob(blob, `anki-${safePair}.txt`);
      };

      const btnDlAll = DOM.el('button', 'ywc-btn', I18n.t('btn_dl_all'));
      this.btnDlAll = btnDlAll;
      btnDlAll.onclick = () => {
        const map = StorageService.loadWordsMap();
        const zip = new ZipWriter();
        let totalCount = 0;

        Object.keys(map).sort().forEach(pair => {
          if (!PAIR_RE.test(pair)) return;
          const entries = Array.isArray(map[pair]) ? map[pair].filter(x => StorageService.isValidWord(x)) : [];
          if (!entries.length) return;
          totalCount += entries.length;

          const tsv = ['#separator:tab', '#html:true'];
          entries.forEach(x => tsv.push(this.entryToLine(x)));
          zip.add(`anki-${pair}.txt`, tsv.join('\n'));
        });

        if (totalCount === 0) return;
        this.downloadBlob(zip.toBlob(), `youtube-words-backup-${DOM.today()}.zip`);
      };

      const btnClear = DOM.el('button', 'ywc-btn', I18n.t('btn_clear_vocab'));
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
        StorageService.clearWords(this.pair);
        this.list = [];
        this.wordsMap[this.pair] = [];
        this.updatePairPill(this.pair);
        if (this.pair === this.app.pairKey()) {
          this.app.popup.updateSaveButton(false);
        }
        this.switchPair(this.pair);
      };

      this.refreshExportContent();
      exBar.append(btnCopy, btnDl, btnDlAll, btnClear);
      exContent.append(ta, exBar);
      return exContent;
    }

    close(handoff = false) {
      if (this.cardKeyHandler) { window.removeEventListener('keydown', this.cardKeyHandler, true); this.cardKeyHandler = null; }
      clearTimeout(this.clearConfirmTimer);
      this.clearConfirmTimer = null;
      super.close(handoff);
    }
  }

  class YouTubePlayerBar {
    constructor(callbacks) { this.callbacks = callbacks; this.initButtons(); }
    initButtons() {
      this.btnVocab = DOM.el('button', 'ytp-button ywc-ytp-btn');
      this.btnVocab.appendChild(DOM.svg(DOM.icons.book, '0 0 24 24', 26));
      this.btnVocab.onclick = e => { e.preventDefault(); e.stopPropagation(); this.callbacks.onOpenVocab(); };
      this.updateTitles();
    }
    updateTitles() { this.btnVocab.title = I18n.t('ytp_vocab_title'); }
    mount(playerContainer) {
      try {
        const rightControls = playerContainer.querySelector('.ytp-right-controls') || document.querySelector('.ytp-right-controls');
        if (!rightControls) return;
        if (!rightControls.contains(this.btnVocab)) {
          const settingsBtn = rightControls.querySelector('.ytp-settings-button');
          if (settingsBtn && settingsBtn.parentNode) settingsBtn.parentNode.insertBefore(this.btnVocab, settingsBtn);
          else rightControls.appendChild(this.btnVocab);
        }
      } catch (e) { console.warn('[YWC] Mount error:', e); }
    }
  }

  // ==========================================================================
  // 7. APPLICATION COORDINATOR
  // ==========================================================================

  class YTWordCatcherApp {
    constructor(lightStyleEl) {
      this.lightStyleEl = lightStyleEl || null;
      this.config = StorageService.loadConfig();
      I18n.init(this.config.uiLang);

      this.ac = new AbortController();
      this.transManager = new TranslationManager();

      this.player = null; this.video = null; this.onPlayHandler = null; this.capBox = null;
      this.isFrozen = false; this.isPausedByScript = false;
      this.activeReqId = 0; this.currentWord = ''; this.currentTr = ''; this.currentRead = '';
      this.captionObserver = null;
      this.playerObserver = null;
      this.bootObserver = null;
      this.bootTimeout = null;
      this.isModalOpen = false;
      this.activeModal = null;
      this.menuCommandIds = [];
      this.menuRegistered = false;

      this.overlay = new SubtitleOverlay(this.config);
      this.popup = new TranslationPopup({
        onSpeak: () => this.speakWord(),
        onToggleSave: () => this.toggleSaveWord(),
        onClose: () => this.unfreeze(true),
        pair: () => this.pairKey(),
      }, this.config.theme);
      this.playerBar = new YouTubePlayerBar({
        onOpenVocab: () => this.openModal(VocabularyModal),
      });

      this.applyTheme(this.config.theme);
      this.initEvents();
      this.initPlayerObserver();
      this._checkCorruptDictionary();

      this.unsubscribeWords = StorageService.onWordsChanged(() => {
        if (this.popup.isOpen() && this.currentWord) {
          this.popup.updateSaveButton(StorageService.hasWord(this.currentWord, this.pairKey()));
        }
      });

      this.unsubscribeConfig = StorageService.onConfigChanged(nextCfg => {
        const prevUiLang = this.config.uiLang;
        const prevStudyLang = this.config.studyLang;
        this.config = nextCfg;
        if (this.activeModal instanceof SettingsModal) return;
        this.applyTheme(this.config.theme);
        this.overlay.applyStyles(this.config);
        if (!this.config.enabled && this.isFrozen && !this.isModalOpen) {
          this.unfreeze(true);
        }
        this.applyEnabledVisuals(this.config.enabled);
        if (prevStudyLang !== this.config.studyLang && !this.isFrozen) {
          this.overlay.reset();
          this.updateSubtitles();
        }
        if (prevUiLang !== this.config.uiLang) {
          I18n.init(this.config.uiLang);
          this.updateLocalization();
        }
      });
    }

    applyTheme(theme) {
      const valid = Object.hasOwn(THEMES, theme) ? theme : StorageService.DEFAULT_CONFIG.theme;
      this.overlay.setTheme(valid);
      this.popup.setTheme(valid);
      if (this.activeModal) this.activeModal.setTheme(valid);
    }

    applyEnabledVisuals(enabled) {
      if (this.player) {
        this.player.classList.toggle('ywc-on', Boolean(enabled));
      }
      if (!enabled) {
        this.overlay.container.style.display = 'none';
        return;
      }
      if (this.isFrozen) {
        if (this.overlay.currentText) {
          this.overlay.container.style.display = 'block';
        } else {
          this.updateSubtitles(true);
        }
      } else {
        this.overlay.reset();
        this.updateSubtitles();
      }
    }

    setEnabled(enabled) {
      // Reload latest config so toggling in another tab never overwrites recent settings.
      this.config = { ...StorageService.loadConfig(), enabled: Boolean(enabled) };
      StorageService.saveConfig(this.config);
      if (!this.config.enabled && this.isFrozen && !this.isModalOpen) {
        this.unfreeze(true);
      }
      this.applyEnabledVisuals(this.config.enabled);
      DOM.showToast(
        I18n.t(this.config.enabled ? 'toast_enabled' : 'toast_disabled'),
        3500,
        this.config.theme,
        'info'
      );
    }

    openModal(Cls) {
      if (this.isModalOpen) return;
      new Cls(this);
    }

    _checkCorruptDictionary() {
      try {
        const { corruptKey } = StorageService.loadWordsMapWithMeta();
        if (corruptKey) {
          setTimeout(() => {
            DOM.showToast(I18n.t('corrupt_toast') + corruptKey, 20000, this.config.theme, 'warn');
          }, 2000);
        }
      } catch {}
    }

    pairKey() { return StorageService.pairKey(this.config); }
    updateLocalization() {
      this.playerBar.updateTitles();
      this.popup.updateLocalization();
      this.registerMenuCommands();
    }

    registerMenuCommands() {
      if (typeof GM_registerMenuCommand !== 'function') return;
      if (this.menuRegistered) {
        if (typeof GM_unregisterMenuCommand !== 'function') return;
        this.menuCommandIds.forEach(id => {
          try { GM_unregisterMenuCommand(id); } catch {}
        });
        this.menuCommandIds = [];
      }
      this.menuCommandIds = [
        GM_registerMenuCommand(I18n.t('menu_settings'), () => this.openModal(SettingsModal)),
        GM_registerMenuCommand(I18n.t('menu_vocab'), () => this.openModal(VocabularyModal)),
        GM_registerMenuCommand(I18n.t('menu_toggle'), () => this.setEnabled(!this.config.enabled)),
      ].filter(id => id !== undefined && id !== null);
      this.menuRegistered = true;
    }

    destroy() {
      this.ac.abort();
      if (this.activeModal) this.activeModal.close();
      if (this.menuCommandIds.length && typeof GM_unregisterMenuCommand === 'function') {
        this.menuCommandIds.forEach(id => {
          try { GM_unregisterMenuCommand(id); } catch {}
        });
        this.menuCommandIds = [];
        this.menuRegistered = false;
      }
      if (this.video && this.onPlayHandler) {
        this.video.removeEventListener('play', this.onPlayHandler);
        this.video = null;
        this.onPlayHandler = null;
      }
      if (this.captionObserver) { this.captionObserver.disconnect(); this.captionObserver = null; }
      if (this.playerObserver) { this.playerObserver.disconnect(); this.playerObserver = null; }
      if (this.bootObserver) { this.bootObserver.disconnect(); this.bootObserver = null; }
      clearTimeout(this.bootTimeout);
      this.bootTimeout = null;
      if (this.unsubscribeWords) { this.unsubscribeWords(); this.unsubscribeWords = null; }
      if (this.unsubscribeConfig) { this.unsubscribeConfig(); this.unsubscribeConfig = null; }
      TtsService.clearCache();
      if (this.player) this.player.classList.remove('ywc-on');
      if (this.overlay.container.isConnected) this.overlay.container.remove();
      if (this.popup.node.isConnected) this.popup.node.remove();
      if (this.playerBar.btnVocab.isConnected) this.playerBar.btnVocab.remove();
      if (this.lightStyleEl && this.lightStyleEl.isConnected) this.lightStyleEl.remove();
    }

    freeze(pauseVideo = false) {
      this.isFrozen = true;
      if (pauseVideo && this.video && !this.video.paused) { this.video.pause(); this.isPausedByScript = true; }
    }

    unfreeze(resumeVideo = true) {
      this.isFrozen = false;
      this.activeReqId++;
      this.popup.close();
      TtsService.stop();
      this.overlay.clearHighlight();
      if (resumeVideo && this.isPausedByScript && this.video) {
        this.video.play().catch(() => {});
      }
      this.isPausedByScript = false;
      this.overlay.reset();
      this.updateSubtitles();
    }

    speakWord() {
      TtsService.speak(this.currentWord, this.config.studyLang, this.config.ttsOrder);
    }

    toggleSaveWord() {
      if (!this.currentWord) return;
      let vidId = new URLSearchParams(location.search).get('v');
      if (!vidId) {
        const match = location.pathname.match(/\/(shorts|embed|live)\/([a-zA-Z0-9_-]{11})/);
        if (match) vidId = match[2];
      }
      const url = vidId
        ? `https://youtu.be/${vidId}?t=${Math.floor(this.video?.currentTime || 0)}`
        : `${location.origin}${location.pathname}`;
      const isSaved = StorageService.toggleWord(
        this.currentWord, this.currentTr, this.currentRead,
        this.overlay.currentText.replace(/\n/g, ' '), url,
        this.pairKey()
      );
      this.popup.updateSaveButton(isSaved);
    }

    async lookup(text) {
      const query = text.replace(/\s+/g, ' ').trim();
      if (!query || query.length > 500) return;
      this.freeze(true);
      this.currentWord = query; this.currentTr = ''; this.currentRead = '';
      this.popup.showLoading(query);
      const reqId = ++this.activeReqId;
      const pair = this.pairKey();
      try {
        const res = await this.transManager.translate(query, this.config, p => {
          if (reqId === this.activeReqId) this.popup.setProgress(p.name);
        });
        if (reqId === this.activeReqId) {
          this.currentTr = res.main;
          this.currentRead = res.translitSrc || '';
          this.popup.showResult(query, res);
          if (StorageService.hasWord(query, pair)) {
            const list = StorageService.loadWords(pair);
            const item = list.find(x => (x.w || '').toLowerCase() === query.toLowerCase());
            if (item) {
              let changed = false;
              if (!item.tr) { item.tr = String(res.main || '').slice(0, 500); changed = true; }
              if (!item.read && res.translitSrc) { item.read = String(res.translitSrc).slice(0, 300); changed = true; }
              if (changed) StorageService.saveWords(list, pair);
            }
          }
        }
      } catch (err) {
        if (reqId === this.activeReqId) this.popup.showError(query, err.message);
      }
    }

    initEvents() {
      const { signal } = this.ac;
      let downCoords = null;
      let lastSelTime = 0;
      let hlRaf = 0;

      this.overlay.container.addEventListener('mousedown', e => {
        downCoords = { x: e.clientX, y: e.clientY };
        this.overlay.clearHighlight();
        this.freeze(true);
      });

      document.addEventListener('selectionchange', () => {
        if (!this.isFrozen || hlRaf) return;
        hlRaf = requestAnimationFrame(() => {
          hlRaf = 0;
          this.overlay.highlightSelection(window.getSelection());
        });
      }, { signal });

      window.addEventListener('mouseup', e => {
        if (!downCoords) return;
        const dist = Math.hypot(e.clientX - downCoords.x, e.clientY - downCoords.y);
        downCoords = null;
        const sel = window.getSelection();
        DOM.snapSelectionToTokens(this.overlay.box, sel);
        this.overlay.highlightSelection(sel);
        const selText = sel ? sel.toString().trim() : '';
        if (selText.length > 0 && (dist > 5 || e.detail >= 2)) {
          if (this.overlay.container.contains(sel.anchorNode) || this.overlay.container.contains(sel.focusNode)) {
            lastSelTime = Date.now();
            this.lookup(selText);
          }
        }
      }, { capture: true, signal });

      this.overlay.box.addEventListener('click', e => {
        if (Date.now() - lastSelTime < 250) return;
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;
        const wordEl = e.target.closest('.ywc-w');
        if (wordEl) {
          const r = document.createRange();
          r.selectNode(wordEl);
          const s = window.getSelection();
          s.removeAllRanges();
          s.addRange(r);
          this.overlay.highlightSelection(s);
          this.lookup(wordEl.textContent);
        } else {
          this.unfreeze(true);
        }
      });

      document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && this.isFrozen && !this.isModalOpen) this.unfreeze(true);
      }, { signal });
    }

    updateSubtitles(force = false) {
      if (!force && !this.config.enabled) {
        this.overlay.container.style.display = 'none';
        return;
      }
      const frozen = force ? false : this.isFrozen;
      if (!this.capBox) { this.overlay.render([], frozen); return; }
      const lines = [...this.capBox.querySelectorAll('.caption-visual-line')]
        .map(l => l.textContent.replace(/\s+/g, ' ').trim())
        .filter(t => t && !isCaptionJunk(t));
      if (lines.length) { this.overlay.render(lines, frozen); return; }
      const segs = [...this.capBox.querySelectorAll('.ytp-caption-segment')]
        .map(s => s.textContent.trim())
        .filter(t => t && !isCaptionJunk(t));
      this.overlay.render(segs.length ? [segs.join(' ')] : [], frozen);
    }

    initPlayerObserver() {
      const { signal } = this.ac;
      const makeScheduler = () => {
        let raf = 0;
        return fn => {
          if (raf) return;
          raf = requestAnimationFrame(() => { raf = 0; fn(); });
        };
      };
      const scheduleCaptions = makeScheduler();
      const schedulePlayer = makeScheduler();
      const app = this;
      this.captionObserver = new MutationObserver(() => scheduleCaptions(() => app.updateSubtitles()));

      const stopBootObserver = () => {
        if (app.bootObserver) { app.bootObserver.disconnect(); app.bootObserver = null; }
        clearTimeout(app.bootTimeout);
        app.bootTimeout = null;
      };

      const isPlayerRoute = () => /^\/(watch|shorts|live|embed)\b/.test(location.pathname);

      // Fallback observer for YouTube SPA navigation when #movie_player mounts late.
      const startBootObserver = () => {
        if (app.bootObserver || !document.body || !isPlayerRoute()) return;
        app.bootObserver = new MutationObserver(() => schedulePlayer(checkPlayer));
        app.bootObserver.observe(document.body, { childList: true, subtree: true });
        clearTimeout(app.bootTimeout);
        app.bootTimeout = setTimeout(stopBootObserver, 15000);
      };

      const attachPlayerObserver = container => {
        if (app.playerObserver) app.playerObserver.disconnect();
        const el = n => n.nodeType === 1 ? n : n.parentElement;
        const ignore = n => {
          const node = el(n);
          return node && node.closest(
            '.ytp-caption-window-container, .ywc-sub-container, .ywc-pop, .ytp-progress-bar-container, .ytp-time-display, .ytp-tooltip'
          );
        };
        app.playerObserver = new MutationObserver(ms => {
          if (ms.some(m => !ignore(m.target))) schedulePlayer(checkPlayer);
        });
        app.playerObserver.observe(container, { childList: true, subtree: true });
      };

      function checkPlayer() {
        const playerContainer = document.getElementById('movie_player') || document.querySelector('.html5-video-player');
        if (!playerContainer) {
          startBootObserver();
          return;
        }
        stopBootObserver();
        if (playerContainer !== app.player) {
          app.player = playerContainer;
          attachPlayerObserver(playerContainer);
        }
        playerContainer.classList.toggle('ywc-on', Boolean(app.config.enabled));
        if (!app.overlay.container.isConnected || !app.popup.node.isConnected) {
          playerContainer.appendChild(app.overlay.container);
          playerContainer.appendChild(app.popup.node);
        }
        app.playerBar.mount(playerContainer);
        const v = playerContainer.querySelector('video');
        if (v && v !== app.video) {
          if (app.video && app.onPlayHandler) app.video.removeEventListener('play', app.onPlayHandler);
          app.video = v;
          app.onPlayHandler = () => { if (app.isFrozen) app.unfreeze(false); };
          v.addEventListener('play', app.onPlayHandler);
        }
        const box = playerContainer.querySelector('.ytp-caption-window-container');
        if (box !== app.capBox) {
          app.captionObserver.disconnect();
          app.capBox = box;
          if (box) app.captionObserver.observe(box, { subtree: true, childList: true, characterData: true });
          app.updateSubtitles();
        }
      }

      const onRouteChange = () => {
        stopBootObserver();
        checkPlayer();
      };

      window.addEventListener('yt-navigate-finish', onRouteChange, { signal });
      window.addEventListener('yt-page-data-updated', onRouteChange, { signal });
      window.addEventListener('load', checkPlayer, { signal });
      checkPlayer();

      this.registerMenuCommands();
    }
  }

  // ==========================================================================
  // BOOTSTRAP
  // ==========================================================================

  const lightStyleEl = StyleInjector.inject();
  new YTWordCatcherApp(lightStyleEl);

  try {
    speechSynthesis.getVoices();
    speechSynthesis.addEventListener?.('voiceschanged', () => speechSynthesis.getVoices());
  } catch {}
})();
