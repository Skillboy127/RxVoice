# Rx Voice

A working prototype: a doctor dictates a prescription, checks it as editable cards, and sends the patient a link.
The patient opens the link on their phone and reads (or hears) it in **English, Hindi or Kannada**.

No AI, no API keys, no `.env` file, no login. Plain Node.js (Express) + plain HTML/CSS/JS, no build step.

## Run

```
docker compose up
```

Open <http://localhost:3000>. Prescriptions are saved as JSON files on the `rxdata` Docker volume, so they survive restarts.

Without Docker (Node 18+): `npm install && npm start`. Run the parser tests with `npm test`.

## How it works

**Doctor screen (`/`)**
1. Enter patient name and phone (use made-up data only).
2. Dictate into the big text box: Wispr Flow (or any dictation tool) types where the cursor is, or use the mic button (browser SpeechRecognition, `en-IN`) with a live transcript. Or press **Load sample prescription** (3 samples, the third one shows the warnings).
3. **Make prescription** turns the text into one card per medicine plus Notes and Follow-up.
4. Fix any red card, or tick "I have checked this card". **Send** stays disabled until every card is OK or confirmed. The server checks this rule again.
5. Copy the patient link (`/p/<id>`).

**Patient page (`/p/<id>`)**: choose a language, then see big cards with morning, afternoon and night icons, food timing and number of days. Drug names stay in English. Doctor's notes are shown in the original words, labelled "Doctor's note (original)". **Play** reads everything aloud with the browser's speechSynthesis. If the device has no voice for that language, Play is hidden and a message is shown instead.

## Parser rules (`parser.js`)

- Splits at sentence ends and at each drug name. Number words work ("five hundred mg", "teen din").
- Frequency: once/twice/thrice, "3 times", "morning and night", "subah shaam", "ek/do/teen baar", "1-0-1", OD/BD/TDS, "daily".
  "Twice a day" fills morning + night and "three times" fills all three. This follows the usual BD/TDS convention.
  **"Once a day" does not say when, so no time is chosen** and the doctor must pick one.
- Food: after/before food, "khane ke baad", "khane se pehle", "khali pet" / "empty stomach".
- Days: "5 days", "for a week" = 7, "2 weeks", "teen din", "paanch din".
- About 50 known drugs, including some Indian brands (Dolo shows as "Paracetamol (Dolo)"). An unknown name gets a red "Please check", with a spelling suggestion when one is close.
- Unusual dose: above the usual maximum single dose (e.g. paracetamol > 1000 mg) gets a red flag.
- **A missing dose, frequency or duration is never guessed.** It is left empty and shown in red. A bare number such as "Dolo 650" is kept without a unit and flagged.

## Files

| File | What it does |
|---|---|
| `server.js` | Express server, save/load API, friendly 404 pages |
| `parser.js` | Rule-based parser + validation (used by browser and server) |
| `translations.js` | Fixed phrases in en/hi/kn |
| `public/` | Doctor screen, patient page, styles |
| `test/parser.test.js` | 17 parser tests (`npm test`) |

## Known limits

- Dictation must be in Latin script (English or Hinglish). Text typed in Devanagari is not parsed.
- Browser speech recognition needs Chrome or Edge, and audio depends on the voices installed on the phone.
  Many Android phones have Hindi and Kannada voices. Desktop Chrome usually has Hindi but not Kannada.
- Prototype only: links are unguessable random IDs, but there is no login, no expiry and no deletion.
  Do not use it with real patient data.
