# Rx Voice

A doctor dictates a prescription, checks it as editable cards, and sends the patient a link.
The patient opens the link on their phone and reads (or hears) the prescription in **English, Hindi or Kannada**.

## Run

```
docker compose up --build
```

Open <http://localhost:3000> (port **3000**). Prescriptions are saved as JSON files on the `rxdata` Docker volume.

**No API keys, no `.env` file and no login are needed.** `.env.example` only lists optional settings.

Without Docker (Node 18+): `npm install && npm start`. Run the tests with `npm test`.

## Using the doctor screen

1. Enter a patient name and phone number (made-up data only).
2. Put the prescription into the big text box in any of these ways:
   - dictate with **Wispr Flow** (or any dictation tool), which types where the cursor is;
   - press the **mic button** to use the browser's speech recognition, with a live transcript (**Chrome or Edge only**);
   - type it;
   - press **Load sample prescription** to cycle through 3 samples. The third sample shows the warnings.
3. Press **Make prescription** to get one card per medicine, plus Notes and Follow-up.
4. Fix every red card, or tick "I have checked this card". **Send** stays disabled until every card is OK or confirmed.
   "Once a day" does not say when, so the doctor must pick the time.
5. Copy the patient link. It is built from the address of the page you are on, so it works on any host.

The patient page (`/p/<id>`) has a language picker, large cards with morning/afternoon/night icons, food timing,
number of days, and a **Play** button that reads the prescription aloud.

## Known limits

- Devanagari input isn't parsed. Dictation must be in Latin script (English or Hinglish).
- Links never expire, and there is no login or deletion.
- Patient-facing phrases are stored in `translations.js` for English, Hindi and Kannada.
  A native speaker should check them.
- Read-aloud depends on the voices installed on the device.

All patient data in this demo is made up.
