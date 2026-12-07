# Rx Voice MVP — dictate, check, share as an image

A separate, simpler version of Rx Voice. The original app (repo root: `server.js`, `public/`) is untouched and still works.

**Flow:** doctor details (once, saved on the phone) → patient name and age → dictate or type → check the medicine cards → **Create prescription image** → **Share** (WhatsApp) or **Save image**.

- No server, no login, no data leaves the phone except what the doctor shares.
- English only for now.
- `www/parser.js` is a copy of the root `parser.js` with fixes (see `test/parser.test.js`, tests M1–M16). The root parser is unchanged.

## Get the APK
Every push to the `mvp-image-share` branch builds an APK with GitHub Actions and publishes it under **Releases** (`rx-voice-mvp.apk`).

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
