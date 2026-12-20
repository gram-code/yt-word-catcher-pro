# YT Word Catcher Pro

<p>
  <img src="https://img.shields.io/badge/version-9.0-blue" alt="Version 9.0" height="20" />
  <img src="https://img.shields.io/badge/license-MIT-green" alt="License: MIT" height="20" />
  <a href="https://greasyfork.org/en/scripts/612077-yt-word-catcher-pro"><img src="https://img.shields.io/badge/GreasyFork-install-red" alt="Install on GreasyFork" height="20" /></a>
  <img src="https://img.shields.io/badge/userscript-Tampermonkey%20%7C%20Violentmonkey-orange" alt="Tampermonkey | Violentmonkey" height="20" />
  <img src="https://img.shields.io/badge/built-Vibe--Coded%20with%20AI-blueviolet" alt="Vibe-Coded with AI" height="20" />
</p>

A 100% free, open-source interactive YouTube subtitle translator and vocabulary builder as a single, zero-dependency userscript. Click any word or drag-select phrases directly in YouTube captions to see instant translations, hear pronunciation, save words by language pair, review flashcards, and export decks to Anki.

<!-- Add screenshots or a short demo GIF here before publishing -->

---

## About This Project (Vibe-Coded Disclaimer)

This project was **vibe-coded with AI** — iteratively built and refined using AI coding assistants, followed by a manual security audit, reliability hardening, and code cleanup.

Why you can still inspect and trust it:
- **Single readable file:** No build step, no minification, no obfuscation, and zero third-party runtime libraries.
- **Easy to audit:** You can read the entire [`yt-word-catcher-pro.user.js`](./yt-word-catcher-pro.user.js) file in a few minutes before installing it.
- **Contributions welcome:** Bug reports, edge-case fixes, translations, and pull requests are always appreciated.

---

## Features

- **Click & Phrase Selection in Subtitles:** Click any single word or drag across multiple tokens to translate phrases while automatically pausing the video (and resuming when closed).
- **Smart CJK Tokenization:** Uses the browser's native `Intl.Segmenter` API for word-level segmentation in Japanese (`ja`), Chinese (`zh`), and Korean (`ko`).
- **4 Translation Engines with Automatic Fallback:** Reorderable priority queue with automatic failover across **Google Translate**, **Microsoft Bing (Edge)**, **DeepL** (Free & Pro API key), and **MyMemory**.
- **Text-to-Speech (TTS):** Configurable priority between **Google Cloud Voice** (online streaming with MP3 payload verification) and the **System Speech Synthesizer** (offline).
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
3. Open any YouTube video with captions enabled (`CC`), click a word in the subtitles, or click the book icon in the YouTube player bar to open your Vocabulary & Settings.

---

## Privacy & External Services

This userscript collects **no analytics or telemetry** and never sends your cookies to third-party APIs (`anonymous: true` is enforced on every `GM_xmlhttpRequest` call).

### External Domains (`@connect`)

| Domain | Service | Data Sent | Purpose |
| --- | --- | --- | --- |
| `translate.googleapis.com` | Google Translate | Selected text, source/target language codes | Translation, dictionary entries, transliteration |
| `translate.google.com` | Google TTS | Selected text (≤ 200 chars), language code | Audio pronunciation (MP3) |
| `edge.microsoft.com` | Microsoft Edge Auth | None (GET request) | Fetches short-lived bearer token for Bing Translate |
| `api-edge.cognitive.microsofttranslator.com` | Microsoft Bing Translator | Selected text, source/target language codes, bearer token | Translation |
| `api.mymemory.translated.net` | MyMemory | Selected text, language pair | Fallback translation |
| `api-free.deepl.com` | DeepL API Free | Selected text, language codes, your DeepL Free key | Translation (only if you enter a `:fx` key) |
| `api.deepl.com` | DeepL API Pro | Selected text, language codes, your DeepL Pro key | Translation (only if you enter a Pro key) |

### Local Storage & API Key Security

- **Local-only storage:** Your saved vocabulary, preferences, and optional DeepL API key are stored exclusively inside your userscript manager's local storage (`GM_getValue` / `GM_setValue`).
- **Closed Shadow DOM isolation:** All settings and vocabulary modals (including the DeepL API key field) and toast notifications are rendered inside a `closed` Shadow DOM so scripts running on `youtube.com` cannot inspect the key input.
- **No cookie forwarding:** Every outbound request uses `anonymous: true` so browser cookies are never leaked to external translation or TTS endpoints.
- **MyMemory public database notice:** MyMemory is a public community translation memory — text sent to MyMemory may be stored in their public translation database. If you prefer not to use MyMemory, place Google, MS Bing, or DeepL ahead of it (or configure a personal DeepL API key).

---

## Known Limitations

- **Unofficial endpoints (Google & MS Bing):** Both Google Translate and Microsoft Edge/Bing rely on unofficial web endpoints and may occasionally rate-limit or temporarily block requests. For the highest stability and accuracy, configure a free personal [DeepL API Free](https://www.deepl.com/pro-api) key.
- **Desktop YouTube only:** Built for desktop `www.youtube.com` / `youtube.com`. Mobile YouTube (`m.youtube.com`) and Shorts players with non-standard caption containers are not supported.
- **No built-in SRS algorithm:** The included flashcards provide a simple shuffled review mode rather than a Spaced Repetition System (SRS). For full spaced repetition scheduling, export your decks to [Anki](https://apps.ankiweb.net/) using the built-in `.txt` or `.zip` export.
- **Browser storage volatility:** Userscript storage can be cleared if you uninstall your userscript manager or reset browser profiles. Back up your vocabulary regularly via **Export All Decks (.zip)**.

---

## License

Released under the [MIT License](./LICENSE).
