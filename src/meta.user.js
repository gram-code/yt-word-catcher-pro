// ==UserScript==
// @name           YT Word Catcher Pro
// @name:ru        YT Word Catcher Pro — Переводчик субтитров YouTube
// @name:es        YT Word Catcher Pro — Traductor de subtítulos
// @name:de        YT Word Catcher Pro — Untertitel-Übersetzer
// @name:fr        YT Word Catcher Pro — Traducteur de sous-titres
// @namespace      https://github.com/gram-code/yt-word-catcher-pro
// @version        11.0.2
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
