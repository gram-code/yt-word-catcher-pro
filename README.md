# YT Word Catcher Pro

<p>
  <img src="https://img.shields.io/badge/version-12.0.3-blue" alt="Version 12.0.3" height="20" />
  <img src="https://img.shields.io/badge/license-MIT-green" alt="License: MIT" height="20" />
  <a href="https://github.com/gram-code/yt-word-catcher-pro/releases/latest"><img src="https://img.shields.io/badge/GitHub%20Releases-Chrome%20%7C%20Firefox-2ea44f" alt="GitHub Releases" height="20" /></a>
  <img src="https://img.shields.io/badge/built-Vibe--Coded%20with%20AI-blueviolet" alt="Vibe-Coded with AI" height="20" />
</p>

A 100% free, open-source interactive YouTube subtitle translator and vocabulary builder built from a single zero-dependency codebase targeting **Chrome (MV3)**, **Firefox (MV3)**, and **Userscript**. Click any word or drag-select phrases directly in YouTube captions to see instant translations, hear pronunciation, save words by language pair, study flashcards with audio, search your word list, and export/import decks for Anki.

<p>
  <a href="https://chromewebstore.google.com/detail/yt-word-catcher-pro/abmkaeafmeeocmdehimlhlapdpjingmg">
    <img src="https://img.shields.io/badge/Add%20to%20Chrome-Chrome%20Web%20Store-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Add to Chrome — Chrome Web Store" height="36" />
  </a>
  <a href="https://addons.mozilla.org/addon/yt-word-catcher-pro/">
    <img src="https://img.shields.io/badge/Add%20to%20Firefox-Firefox%20Add--ons-FF7139?style=for-the-badge&logo=firefoxbrowser&logoColor=white" alt="Add to Firefox — Firefox Add-ons" height="36" />
  </a>
  <a href="https://greasyfork.org/en/scripts/612077-yt-word-catcher-pro">
    <img src="https://img.shields.io/badge/Install%20Userscript-GreasyFork-d32f2f?style=for-the-badge&logo=greasyfork&logoColor=white" alt="Install Userscript — GreasyFork" height="36" />
  </a>
</p>

---

## Screenshots

<p align="center">
  <a href="./screenshots/01-subtitle-translation.png">
    <img src="./screenshots/01-subtitle-translation.png" alt="Click or drag-select any YouTube subtitle phrase for instant translation and pronunciation" width="100%" />
  </a>
  <br />
  <sub><b>Instant Subtitle Translation</b> — click a word or drag-select a phrase directly in YouTube captions with auto-pause, TTS &amp; one-click save</sub>
</p>

<table>
  <tr>
    <td align="center" width="50%">
      <a href="./screenshots/02-flashcards.png">
        <img src="./screenshots/02-flashcards.png" alt="Flashcards with audio pronunciation and keyboard shortcuts" width="100%" />
      </a>
      <br />
      <sub><b>Flashcards</b> — shuffled review with TTS pronunciation &amp; keyboard shortcuts</sub>
    </td>
    <td align="center" width="50%">
      <a href="./screenshots/03-word-list.png">
        <img src="./screenshots/03-word-list.png" alt="Searchable Word List with highlighted subtitle context and video replay" width="100%" />
      </a>
      <br />
      <sub><b>Word List</b> — instant search, highlighted context &amp; one-click video replay</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <a href="./screenshots/04-anki-export.png">
        <img src="./screenshots/04-anki-export.png" alt="Anki TSV export, all-decks ZIP export, and JSON backup/import" width="100%" />
      </a>
      <br />
      <sub><b>Export &amp; Backup</b> — Anki <code>.txt</code> / <code>.zip</code> decks &amp; <code>.json</code> backup/import</sub>
    </td>
    <td align="center" width="50%">
      <a href="./screenshots/05-preferences.png">
        <img src="./screenshots/05-preferences.png" alt="Preferences modal with language pairs and 4 translation engines" width="100%" />
      </a>
      <br />
      <sub><b>Preferences</b> — language pairs, 4 translation engines, TTS &amp; themes</sub>
    </td>
  </tr>
</table>

---

## About This Project (Vibe-Coded Disclaimer)

This project was **vibe-coded with AI** — iteratively built, audited for security, hardened, and cleaned up with AI coding assistants.

Why you can still inspect and trust it:
- **Readable, unminified output:** Authored as clean ES modules in [`src/`](./src) and [`extension/`](./extension) and assembled into unminified, unobfuscated bundles by a tiny zero-dependency build script ([`scripts/bundler-core.mjs`](./scripts/bundler-core.mjs)) — zero `node_modules` and zero third-party runtime libraries.
- **Inspectable & tested source:** Every build target can be audited line-by-line before installing, and the full test suite (`npm test`, 76 tests) runs on built-in Node.js with no package installation.
- **Contributions welcome:** Bug reports, edge-case fixes, translations, and pull requests are always appreciated.

---

## Features

- **Click & Phrase Selection in Subtitles:** Click any word or drag across multiple tokens to translate phrases while automatically pausing the video (and resuming when closed). Automatically strips YouTube's `>>` speaker markers.
- **Smart CJK Tokenization:** Uses the browser's native `Intl.Segmenter` API for word-level segmentation in Japanese (`ja`), Chinese (`zh`), and Korean (`ko`).
- **4 Translation Engines with Automatic Fallback:** Reorderable priority queue with automatic failover across **Google Translate**, **Microsoft Bing (Edge)**, **DeepL** (Free & Pro API key), and **MyMemory**.
- **Text-to-Speech (TTS):** Configurable priority between **Google Translate TTS** (online MP3 streaming with header verification) and the **System Speech Synthesizer** (offline) — available both in the subtitle popup and on flashcards.
- **Per-Language-Pair Dictionaries:** Automatically organizes saved words by learning/native language pair (e.g., `EN → RU`, `JA → EN`) with context sentences and video timestamps.
- **Flashcards + Searchable Word List:** Shuffled card review with keyboard shortcuts (`Space`/`Enter` flip, `S` pronounce, `←`/`→` or `A`/`D` navigate), one-click replay at the exact video moment, and a **Word List** tab with instant search across words, translations, readings, and contexts.
- **Anki Export (`.txt` / `.zip`) & JSON Backup / Import:** Export the active pair as an Anki-ready TSV `.txt` (`#separator:tab`, `#html:true`), export all pairs into a UTF-8 `.zip`, or save/restore a full `.json` backup (also makes migrating from the Userscript to the Chrome/Firefox Extension effortless).
- **Extension Toolbar Popup & Options Page:** Toggle interactive subtitles, switch language pairs, check saved word counts, and open Vocabulary/Settings from any tab (even when YouTube is not open).
- **Customizable Overlay & Quick Hotkey:** 4 themes (*Classic Amber*, *YouTube Native*, *Clean Paper*, *Midnight Neon*), font presets, font size, background opacity, vertical offset, and `Alt+Shift+Y` to toggle custom subtitles on/off at any time.
- **Multilingual Support:** 5 interface languages (`en`, `ru`, `es`, `de`, `fr`) and 14 translation languages (`en`, `ru`, `es`, `de`, `fr`, `it`, `pt`, `pl`, `uk`, `ja`, `ko`, `zh`, `nl`, `tr`).

---

## Installation

### Option 1: Chrome / Edge / Brave / Chromium (MV3 Extension)

- **From Chrome Web Store (Recommended):**
  Install in one click from the [Chrome Web Store](https://chromewebstore.google.com/detail/yt-word-catcher-pro/abmkaeafmeeocmdehimlhlapdpjingmg) *(works on Chrome, Edge, Brave, Arc, Opera, and Vivaldi)*.
  Open or reload any YouTube video with captions enabled (`CC`), and pin the extension icon in your toolbar for quick access.

<details>
<summary>Manual / local unpacked install</summary>

1. Download **`yt-word-catcher-pro-chrome-v*.zip`** from the latest [GitHub Release](https://github.com/gram-code/yt-word-catcher-pro/releases/latest) *(or build locally with `npm run build:chrome` → `dist/chrome`)*.
2. Unzip the archive into a permanent folder on your computer.
3. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`).
4. Enable **Developer mode** (top-right toggle).
5. Click **Load unpacked** and select the extracted folder (containing `manifest.json`).
6. Open or reload any YouTube video with captions enabled (`CC`).

</details>

### Option 2: Firefox (MV3 Extension)

- **From Firefox Add-ons (Recommended):**
  Install in one click from [Firefox Add-ons (AMO)](https://addons.mozilla.org/addon/yt-word-catcher-pro/).

> [!IMPORTANT]
> **Firefox Manifest V3 site permissions:**
> Firefox treats `host_permissions` in MV3 extensions as optional until granted. After installing, click the **YT Word Catcher Pro** toolbar icon and press **Grant permissions** (or enable permissions under `about:addons` → *YT Word Catcher Pro* → *Permissions*), then reload your YouTube tab.

<details>
<summary>Manual / local temporary install</summary>

1. Download **`yt-word-catcher-pro-firefox-v*.zip`** from the latest [GitHub Release](https://github.com/gram-code/yt-word-catcher-pro/releases/latest) *(or build locally with `npm run build:firefox` → `dist/firefox`)*.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and select `manifest.json` (or the `.zip` archive).

</details>

### Option 3: Userscript (Tampermonkey / Violentmonkey — Chrome, Firefox, Edge, Safari)

1. Install a userscript manager:
   - [Tampermonkey](https://www.tampermonkey.net/) (Chrome, Firefox, Edge, Safari)
   - [Violentmonkey](https://violentmonkey.github.io/) (Chrome, Firefox, Edge)
2. Install the script:
   - **From GreasyFork (Recommended):** Install from [GreasyFork](https://greasyfork.org/en/scripts/612077-yt-word-catcher-pro).
   - **From GitHub:** Open [`yt-word-catcher-pro.user.js`](https://raw.githubusercontent.com/gram-code/yt-word-catcher-pro/main/yt-word-catcher-pro.user.js).
   - **Manual:** Paste [`yt-word-catcher-pro.user.js`](./yt-word-catcher-pro.user.js) into a new userscript and save.
3. Open (or reload) any YouTube video with captions (`CC`), click any word, or click the book icon in the YouTube player bar.

> [!IMPORTANT]
> **Userscript manager permissions (only needed for Option 3):**
> - **Chromium 138+:** `chrome://extensions` → **Details** on Tampermonkey / Violentmonkey → enable **Allow User Scripts**.
> - **Chromium 120–137:** `chrome://extensions` → enable **Developer mode**.
> - **Safari (macOS):** **Safari → Settings → Extensions** → enable Tampermonkey and allow on `youtube.com` (**Always Allow**).
> - **Firefox:** Works out of the box.

*(Note: A native Safari Web Extension target is maintained separately on the [`safari-extension`](https://github.com/gram-code/yt-word-catcher-pro/tree/safari-extension) branch.)*

### Migrating Vocabulary (Userscript ↔ Browser Extension)

1. Open **Vocabulary → Export & Backup** in your current setup and click **💾 Backup (.json)**.
2. Open **Vocabulary → Export & Backup** in the new browser extension (or Options page) and click **📥 Import (.json)** — all language pairs are merged cleanly without duplicates.

---

## Privacy & External Services

YT Word Catcher Pro collects **no analytics or telemetry** and never sends your browser cookies to third-party APIs (`credentials: 'omit'` in extensions / `anonymous: true` in userscript). Full policy: [`PRIVACY.md`](./PRIVACY.md).

### External Domains (`host_permissions` / `@connect`)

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

- **Browser Extensions (Chrome & Firefox):** All settings, saved vocabulary, and your optional DeepL API key are stored locally in `browser.storage.local` (isolated from web pages, no `localStorage` mirror). Your DeepL API key lives in its own dedicated storage key separate from general settings, is never held in content-script runtime cache or modal DOM, and is injected into DeepL API requests solely by the extension background worker.
- **Userscript:** Stored locally in your userscript manager (`GM_getValue` / `GM_setValue`), with a `youtube.com` `localStorage` resilience mirror for non-sensitive preferences and vocabulary (to protect against Safari Tampermonkey storage resets). **Your DeepL API key is never written to `localStorage`.**
- **Closed Shadow DOM isolation:** All settings and vocabulary modals (including the DeepL key field) and toast notifications render inside a `closed` Shadow DOM isolated from YouTube's Light DOM.
- **Minimal extension permissions:** Only `storage`, `declarativeNetRequestWithHostAccess` (to register a session rule limited strictly to non-tab extension background requests `tabIds: [-1]` for attaching the `Referer` header on `translate.google.com/translate_tts`), and `host_permissions` limited to `youtube.com` and the 7 API domains above — no `<all_urls>` and no `tabs` permission.
- **MyMemory public database notice:** MyMemory is a public community translation memory — text sent to MyMemory may be stored in their public database. Placing reliable providers (or a personal DeepL API key) ahead of MyMemory avoids falling back to it.

---

## Known Limitations

- **Unofficial endpoints (Google & MS Bing):** Google Translate, Google Translate TTS, and Microsoft Edge/Bing rely on unofficial web endpoints and may occasionally rate-limit requests. For maximum reliability, configure a free personal [DeepL API Free](https://www.deepl.com/pro-api) key.
- **Desktop YouTube only:** Built for desktop `www.youtube.com` / `youtube.com` (including standard Shorts players). Mobile YouTube (`m.youtube.com`) is not supported.
- **No built-in SRS algorithm:** The included flashcards provide a shuffled review mode rather than Spaced Repetition (SRS). For full spaced repetition, export your decks to [Anki](https://apps.ankiweb.net/) via `.txt` or `.zip`.
- **Asian languages (CJK — Japanese, Chinese, Korean):**
  - **Transliteration (Romaji / Pinyin / Romanization):** Provided only by Google Translate (not DeepL or MS Bing). For Japanese, Google returns Romaji rather than Furigana/Hiragana.
  - **Word segmentation:** Uses the browser's native `Intl.Segmenter` without heavy morphological dictionaries. In Japanese, inflected verb/adjective endings may split from stems (drag-select to translate the full word/phrase); in Korean, tokens keep attached particles/endings as distinct entries.
  - **Chinese variant:** Configured for Simplified Chinese (`zh-CN` / `zh-Hans`). Traditional Chinese captions are understood on input; translations to Chinese and TTS output Simplified Chinese / Mandarin.
- **Portuguese variant:** Uses European Portuguese (`pt-PT`) by default for DeepL translations and TTS voices.
- **Back up your vocabulary:** Browser/extension data can be wiped when uninstalling or resetting profiles. Export regularly via **💾 Backup (.json)** or **📦 Export All Decks (.zip)**.

---

## Development & Architecture

The project uses native ES modules with **zero npm dependencies** (requires Node.js 20+) and builds all 3 distribution targets from one shared core:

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
├── shared/                     # Toolbar popup, options page, _locales (5 langs), PNG icons
├── src/                        # browser-api, ExtensionStorageAdapter, background HTTP proxy, content/popup/options entries
└── targets/                    # Per-browser MV3 manifests (chrome, firefox)

scripts/
├── bundler-core.mjs            # Shared zero-dep ES module bundler with top-level collision guard
├── build-userscript.mjs        # Builds yt-word-catcher-pro.user.js
├── build-extensions.mjs        # Builds dist/{chrome,firefox} (+ --pack .zip archives)
└── generate-icons.mjs          # Deterministic RGBA PNG icon generator
```

```bash
npm run build              # Build userscript + Chrome and Firefox extensions
npm run build:userscript   # Build yt-word-catcher-pro.user.js only
npm run build:chrome       # Build dist/chrome
npm run build:firefox      # Build dist/firefox
npm run pack:extensions    # Build and zip dist/packages/*.zip
npm test                   # Run built-in Node test suite (tests/*.test.mjs)
npm run check              # Build all targets + syntax checks + full test suite
```

---

## License

Released under the [MIT License](./LICENSE).
