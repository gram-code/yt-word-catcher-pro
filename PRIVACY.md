# Privacy Policy — YT Word Catcher Pro

**Last updated:** 2026-12-21

YT Word Catcher Pro is an open-source, zero-analytics YouTube subtitle translator and vocabulary tool available as a userscript and as a browser extension (Chrome, Firefox).

## 1. Data We Collect
**We do not collect, track, sell, or transmit any analytics, telemetry, browsing history, or personal identifiers to the author or any author-controlled server.**

## 2. Data Stored Locally on Your Device
All application data is stored locally inside your browser:
- **Browser extensions (Chrome, Firefox):** Preferences, saved vocabulary words, subtitle context snippets, and YouTube timestamp links are stored locally in `browser.storage.local` (isolated from web pages). Your optional DeepL API key is stored in a dedicated `browser.storage.local` key separate from general settings, is never held in content-script runtime cache or modal DOM, and is injected into DeepL API requests solely by the extension background worker.
- **Userscript (Tampermonkey / Violentmonkey):** Data is stored in your userscript manager storage (`GM_getValue`/`GM_setValue`), with a `localStorage` resilience mirror on `youtube.com` for non-sensitive preferences and vocabulary. **Your DeepL API key is never written to `localStorage`.**

## 3. Data Sent to Third-Party Translation & TTS Providers
When (and only when) you click or select text in YouTube captions or press the Pronounce button, the selected word/phrase and language pair are sent directly from your browser to the active provider in your configured priority order. Every request omits browser cookies (`credentials: 'omit'` / `anonymous: true`):

| Provider | Domain(s) | Data Sent |
| --- | --- | --- |
| Google Translate | `translate.googleapis.com` | Selected text, source/target language codes |
| Google Translate TTS | `translate.google.com` | Selected text (≤ 200 chars), language code |
| Microsoft Bing (Edge) | `edge.microsoft.com`, `api-edge.cognitive.microsofttranslator.com` | Selected text, language codes, short-lived anonymous auth token |
| DeepL API *(optional)* | `api-free.deepl.com`, `api.deepl.com` | Selected text, language codes, your personal DeepL API key (only if you enter one) |
| MyMemory *(fallback)* | `api.mymemory.translated.net` | Selected text, language pair *(Note: MyMemory is a public translation memory)* |

No YouTube account cookies, watch history, or non-selected page content are ever transmitted.

## 4. Permissions Justification (Browser Extensions)
- `storage`: Save your settings, vocabulary, and optional DeepL API key locally.
- `declarativeNetRequestWithHostAccess`: Register a session-scoped rule limited strictly to non-tab extension background requests (`tabIds: [-1]`) to set the `Referer` header exclusively on `translate.google.com/translate_tts` audio requests without affecting any browser tabs.
- `host_permissions`: Limited strictly to `youtube.com` (to render interactive subtitles) and the 7 external translation/TTS endpoints listed above.

## 5. Contact & Source Code
Full inspectable source code and issue tracker: https://github.com/gram-code/yt-word-catcher-pro
