# YT Word Catcher Pro

<p>
  <img src="https://img.shields.io/badge/version-11.0-blue" alt="Version 11.0" height="20" />
  <img src="https://img.shields.io/badge/license-MIT-green" alt="License: MIT" height="20" />
  <a href="https://greasyfork.org/en/scripts/612077-yt-word-catcher-pro"><img src="https://img.shields.io/badge/GreasyFork-install-red" alt="Install on GreasyFork" height="20" /></a>
  <img src="https://img.shields.io/badge/targets-Userscript%20%7C%20Chrome%20%7C%20Firefox%20%7C%20Safari-orange" alt="Userscript | Chrome | Firefox | Safari" height="20" />
  <img src="https://img.shields.io/badge/built-Vibe--Coded%20with%20AI-blueviolet" alt="Vibe-Coded with AI" height="20" />
</p>

A 100% free, open-source interactive YouTube subtitle translator and vocabulary builder built from a single zero-dependency codebase targeting **Userscript**, **Chrome (MV3)**, **Firefox (MV3)**, and **Safari Web Extension**. Click any word or drag-select phrases directly in YouTube captions to see instant translations, hear pronunciation, save words by language pair, review flashcards, and export decks to Anki.

---

## About This Project (Vibe-Coded Disclaimer)

This project was **vibe-coded with AI** — iteratively built, audited for security, hardened, and cleaned up with AI coding assistants.

Why you can still inspect and trust it:
- **Readable, unminified output:** Authored as clean ES modules in [`src/`](./src) and assembled into a single unminified, unobfuscated [`yt-word-catcher-pro.user.js`](./yt-word-catcher-pro.user.js) by a tiny zero-dependency build script ([`scripts/build-userscript.mjs`](./scripts/build-userscript.mjs)) — zero `node_modules` and zero third-party runtime libraries.
- **Inspectable & tested source:** You can inspect the full userscript directly before installing it and run the built-in Node test suite (`npm test`) without installing packages.
- **Contributions welcome:** Bug reports, edge-case fixes, translations, and pull requests are always appreciated.

---

## Features

- **Click & Phrase Selection in Subtitles:** Click any single word or drag across multiple tokens to translate phrases while automatically pausing the video (and resuming when closed).
- **Smart CJK Tokenization:** Uses the browser's native `Intl.Segmenter` API for word-level segmentation in Japanese (`ja`), Chinese (`zh`), and Korean (`ko`).
- **4 Translation Engines with Automatic Fallback:** Reorderable priority queue with automatic failover across **Google Translate**, **Microsoft Bing (Edge)**, **DeepL** (Free & Pro API key), and **MyMemory**.
- **Text-to-Speech (TTS):** Configurable priority between **Google Translate TTS** (online MP3 streaming with header verification) and the **System Speech Synthesizer** (offline).
- **Per-Language-Pair Dictionaries:** Automatically organizes saved words by learning/native language pair (e.g., `EN → RU`, `JA → EN`) with context sentences and video timestamps.
- **Built-in Flashcards:** Simple card review mode with keyboard shortcuts (`Space`/`Enter` to flip, `←`/`→` or `A`/`D` to navigate), one-click replay at the exact video moment, and per-card deletion.
- **Anki Export (`.txt` & `.zip`):** Export the active language pair as an Anki-ready tab-separated `.txt` file (`#separator:tab`, `#html:true`) or back up all pairs at once into a UTF-8 `.zip` archive.
- **Customizable Overlay & Quick Toggle:** 4 color themes (*Classic Amber*, *YouTube Native*, *Clean Paper*, *Midnight Neon*), font presets, font size, background opacity, vertical offset, and an On/Off toggle to restore native YouTube captions without disabling the script.
- **Multilingual Support:** 5 interface languages (`en`, `ru`, `es`, `de`, `fr`) and 14 translation languages (`en`, `ru`, `es`, `de`, `fr`, `it`, `pt`, `pl`, `uk`, `ja`, `ko`, `zh`, `nl`, `tr`).

---

## Installation

1. Install a userscript manager in your browser:
   - [Tampermonkey](https://www.tampermonkey.net/) (Chrome, Firefox, Edge, Safari)
   - [Violentmonkey](https://violentmonkey.github.io/) (Chrome, Firefox, Edge)
2. Install the script:
   - **From GreasyFork (Recommended):** Install directly from [GreasyFork](https://greasyfork.org/en/scripts/612077-yt-word-catcher-pro).
   - **From GitHub:** Open [`yt-word-catcher-pro.user.js`](https://raw.githubusercontent.com/gram-code/yt-word-catcher-pro/main/yt-word-catcher-pro.user.js) — your userscript manager will prompt you to install it.
   - **Manual:** Copy the contents of [`yt-word-catcher-pro.user.js`](./yt-word-catcher-pro.user.js) into a new script in Tampermonkey or Violentmonkey and save.
3. Open (or reload) any YouTube video with captions enabled (`CC`), click a word in the subtitles, or click the book icon in the YouTube player bar to open your Vocabulary & Settings.

> [!IMPORTANT]
> **Required browser permissions (otherwise the script will not run):**
> - **Chrome / Edge / Brave / Chromium-based (Manifest V3):**
>   - **Chromium 138+:** Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`) → click **Details** on Tampermonkey / Violentmonkey → enable **Allow User Scripts**.
>   - **Chromium 120–137:** Open `chrome://extensions` → enable **Developer mode** (top-right toggle).
> - **Safari (macOS):** Enable the userscript manager in **Safari → Settings → Extensions** and allow it on `youtube.com` (**Always Allow**).
> - **Firefox:** Works out of the box — no extra browser toggle required.
>
> Reload any already-open YouTube tabs after changing extension permissions.

### Browser Extensions (Chrome, Firefox, Safari)

Build all browser extension targets from source (`npm run build:extensions`), then load locally:

- **Chrome / Edge / Brave (MV3):** Open `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select `dist/chrome`.
- **Firefox (MV3):** Open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → select `dist/firefox/manifest.json`.
- **Safari (macOS / iOS):** Run `npm run build:safari:xcode` (requires macOS + Xcode) and open `dist/safari-xcode/YT Word Catcher Pro/YT Word Catcher Pro.xcodeproj` (see [`extension/targets/safari/README.md`](./extension/targets/safari/README.md)).

To package store-ready `.zip` archives into `dist/packages/`, run `npm run pack:extensions`.

---

## Privacy & External Services

This userscript collects **no analytics or telemetry** and never sends your cookies to third-party APIs (`anonymous: true` is enforced on every `GM_xmlhttpRequest` call).

### External Domains (`@connect`)

| Domain | Service | Data Sent | Purpose |
| --- | --- | --- | --- |
| `translate.googleapis.com` | Google Translate | Selected text, source/target language codes | Translation, dictionary entries, transliteration |
| `translate.google.com` | Google TTS | Selected text (≤ 200 chars), language code | Audio pronunciation (MP3) |
| `edge.microsoft.com` | Microsoft Edge Auth | No user text (GET request) | Fetches short-lived bearer token for Bing Translate |
| `api-edge.cognitive.microsofttranslator.com` | Microsoft Bing Translator | Selected text, source/target language codes, bearer token | Translation |
| `api.mymemory.translated.net` | MyMemory | Selected text, language pair | Fallback translation |
| `api-free.deepl.com` | DeepL API Free | Selected text, language codes, your DeepL Free key | Translation (only if you enter a `:fx` key) |
| `api.deepl.com` | DeepL API Pro | Selected text, language codes, your DeepL Pro key | Translation (only if you enter a Pro key) |

### Local Storage & API Key Security

- **Userscript manager storage + `localStorage` fallback:** Your saved vocabulary, preferences, and optional DeepL API key are stored locally in your userscript manager's storage (`GM_getValue` / `GM_setValue`), never sent to any author-controlled server. Non-sensitive preferences (languages, theme, typography, provider order) and saved vocabulary are also mirrored to `youtube.com` `localStorage` as a resilience fallback for browsers where userscript storage can reset on reload or update (such as Tampermonkey on Safari). **Your DeepL API key is never written to `localStorage`** and stays strictly inside userscript manager storage. Saved video timestamp links are restricted to `https://` YouTube domains (`youtu.be` / `youtube.com`). (Note: if you enable cloud sync in Tampermonkey/Violentmonkey, your manager may sync its own storage.)
- **Closed Shadow DOM isolation:** All settings and vocabulary modals (including the DeepL API key field) and toast notifications are rendered inside a `closed` Shadow DOM to keep them isolated from YouTube's Light DOM.
- **No cookie forwarding:** Every outbound request uses `anonymous: true` so browser cookies are never leaked to external translation or TTS endpoints.
- **MyMemory public database notice:** MyMemory is a public community translation memory — text sent to MyMemory may be stored in their public translation database. MyMemory cannot currently be disabled, so placing reliable providers (or a personal DeepL API key) ahead of it reduces the chance of falling back to MyMemory.

---

## Known Limitations

- **Unofficial endpoints (Google & MS Bing):** Google Translate, Google Translate TTS, and Microsoft Edge/Bing rely on unofficial web endpoints and may occasionally rate-limit or temporarily block requests. For the highest translation stability and accuracy, configure a free personal [DeepL API Free](https://www.deepl.com/pro-api) key.
- **Desktop YouTube only:** Built for desktop `www.youtube.com` / `youtube.com`. Mobile YouTube (`m.youtube.com`) and Shorts players with non-standard caption containers are not supported.
- **No built-in SRS algorithm:** The included flashcards provide a simple shuffled review mode rather than a Spaced Repetition System (SRS). For full spaced repetition scheduling, export your decks to [Anki](https://apps.ankiweb.net/) using the built-in `.txt` or `.zip` export.
- **Asian languages (CJK — Japanese, Chinese, Korean):**
  - **Transliteration (Romaji / Pinyin / Romanization):** Provided only by Google Translate (not available when DeepL or MS Bing is the active responder). For Japanese, Google returns Romaji rather than Furigana/Hiragana.
  - **Word segmentation:** Uses the browser's native `Intl.Segmenter` without heavy morphological dictionaries. In Japanese, inflected verb/adjective endings may split from stems (drag-select to translate the full word/phrase); in Korean, tokens keep attached particles/endings as distinct dictionary entries.
  - **Chinese variant:** Configured for Simplified Chinese (`zh-CN` / `zh-Hans`). Traditional Chinese captions are understood on input, while translations to Chinese and TTS output Simplified Chinese / Mandarin.
- **Portuguese variant:** Uses European Portuguese (`pt-PT`) by default for DeepL translations and TTS voices.
- **Browser storage volatility:** Userscript storage can be cleared if you uninstall your userscript manager or reset browser profiles. Back up your vocabulary regularly via **Export All Decks (.zip)**.

---

## Development & Architecture

The project uses native ES modules with **zero npm dependencies** (requires Node.js 20+) and builds all 4 distribution targets from one shared core:

```text
src/
├── meta.user.js                # Userscript metadata banner
├── config/constants.js         # Languages, themes, storage keys, API host allowlist, selectors
├── domain/schema.js            # Pure config validation, migrations, Unicode/locale normalization
├── i18n/                       # 5 locale dictionaries (en, ru, es, de, fr) + I18n
├── utils/                      # DOM helpers, ZipWriter (UTF-8 + CRC32), AnkiExporter
├── storage/                    # Cached AppStore + UserscriptStorageAdapter (GM + LS fallback)
├── services/                   # HttpClient (AbortSignal + anonymous), providers, TtsService
├── ui/                         # Styles, closed Shadow DOM modals/toasts, overlay, selection, popup
├── youtube/youtube-adapter.js  # YouTube DOM observers, SPA/Shorts navigation, caption extraction
├── app.js                      # Platform-agnostic application coordinator
└── main.js                     # Userscript entry point

extension/
├── shared/                     # Toolbar popup (HTML/CSS), PNG icons (16/32/48/128), DNR TTS rule
├── src/                        # browser-api, ExtensionStorageAdapter, background HTTP proxy, content & popup entries
└── targets/                    # Per-browser manifests (chrome, firefox, safari) + Safari Xcode guide

scripts/
├── bundler-core.mjs            # Shared zero-dep ES module bundler with top-level collision guard
├── build-userscript.mjs        # Builds yt-word-catcher-pro.user.js
├── build-extensions.mjs        # Builds dist/{chrome,firefox,safari} (+ --pack .zip archives)
├── build-safari-xcode.mjs      # Wraps dist/safari into dist/safari-xcode via xcrun
└── generate-icons.mjs          # Deterministic RGBA PNG icon generator
```

```bash
npm run build              # Build userscript + Chrome, Firefox, and Safari extensions
npm run build:userscript   # Build yt-word-catcher-pro.user.js only
npm run build:chrome       # Build dist/chrome
npm run build:firefox      # Build dist/firefox
npm run build:safari       # Build dist/safari
npm run build:safari:xcode # Generate Safari Xcode wrapper in dist/safari-xcode (macOS)
npm run pack:extensions    # Build and zip dist/packages/*.zip
npm test                   # Run built-in Node test suite (tests/*.test.mjs)
npm run check              # Build all targets + syntax checks + full test suite
```

---

## License

Released under the [MIT License](./LICENSE).
