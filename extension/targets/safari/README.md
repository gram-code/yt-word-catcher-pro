# Safari Web Extension Build Guide

Safari requires Web Extensions to be wrapped in an Xcode app container (macOS / iOS).

## Prerequisites
- macOS with Xcode installed (`xcrun safari-web-extension-converter` available).

## Generate the Xcode Project
```bash
npm run build:safari:xcode
```
This builds `dist/safari` from the shared `src/` + `extension/` codebase and runs `xcrun safari-web-extension-converter` to generate a ready-to-open Xcode project at `dist/safari-xcode/`.

## Run Locally in Safari
1. Open `dist/safari-xcode/YT Word Catcher Pro/YT Word Catcher Pro.xcodeproj` in Xcode.
2. Select the macOS target, sign with your Apple Developer team (or personal team for local testing), and click **Run** (`⌘R`).
3. In Safari, open **Settings → Extensions** (enable **Develop → Allow Unsigned Extensions** if running unsigned locally) and enable **YT Word Catcher Pro**.
4. Grant permission for `youtube.com` when prompted.
