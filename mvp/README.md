# Rx Voice MVP — dictate, check, share as an image

A separate, simpler version of Rx Voice. The original app (repo root: `server.js`, `public/`) is untouched and still works.

**Flow:** doctor details (once, saved on the phone) → patient name and age → dictate or type → check the medicine cards → **Create prescription image** → **Share** (WhatsApp) or **Save image**.

- No server, no login, no data leaves the phone except what the doctor shares.
- English only for now.
- `www/parser.js` is a copy of the root `parser.js` with fixes (see `test/parser.test.js`, tests M1–M16). The root parser is unchanged.

## Get the APK
Every push to the `mvp-image-share` branch builds an APK with GitHub Actions and publishes it under **Releases** (`rx-voice-mvp.apk`).

## Updates without a new APK
The app loads its screens from GitHub Pages (`https://skillboy127.github.io/RxVoice/`, set in `capacitor.config.json`).
Every push that changes `mvp/www` republishes them, and the installed app picks the change up the next time it's opened
(allow up to ~10 minutes for caching). The version shows under Doctor details.

- One-time setup: repo **Settings > Pages > Source: Deploy from a branch > `gh-pages` / (root)**.
- A new APK is only needed when native parts change (plugins, permissions, app name or icon).
- The app needs internet to open. Without it, it shows a "No internet connection" page.
- Loading from a URL is fine for testing. Before a Play Store release, switch to bundled files plus a live-update service.

## Run in a browser (quick check)
```
cd mvp/www && python3 -m http.server 8080
```
Open http://localhost:8080. Share falls back to downloading the image where the browser can't share files.

## Build locally (needs Node 24, JDK 21, Android SDK)
```
cd mvp
npm install
npm test
npm run sync
cd android && ./gradlew assembleDebug
```
