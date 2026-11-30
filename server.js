const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const RxParser = require('./parser');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const PUBLIC_DIR = path.join(__dirname, 'public');
const ID_RE = /^[A-Za-z0-9_-]{8,32}$/;

fs.mkdirSync(DATA_DIR, { recursive: true });

app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'no-referrer');
  next();
});

// Shared code used by both the browser and the server.
app.get('/lib/parser.js', (req, res) => res.sendFile(path.join(__dirname, 'parser.js')));
app.get('/lib/translations.js', (req, res) => res.sendFile(path.join(__dirname, 'translations.js')));
app.get('/healthz', (req, res) => res.json({ ok: true }));
app.use(express.static(PUBLIC_DIR));

// ---------- Helpers ----------
const str = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
const fileFor = (id) => path.join(DATA_DIR, id + '.json');

function cleanMedicine(m) {
  const t = (m && m.timesPerDay) || {};
  const days = str(m && m.days, 4);
  return {
    drug: str(m.drug, 80),
    strength: str(m.strength, 40),
    timesPerDay: { morning: !!t.morning, afternoon: !!t.afternoon, night: !!t.night },
    freqCount: Number.isInteger(m.freqCount) ? m.freqCount : null,
    asNeeded: !!m.asNeeded,
    foodRelation: ['before', 'after', 'none'].includes(m.foodRelation) ? m.foodRelation : '',
    days: /^\d+$/.test(days) ? parseInt(days, 10) : '',
    confirmed: !!m.confirmed,
  };
}

function readPrescription(id) {
  if (!ID_RE.test(id)) return null;
  try { return JSON.parse(fs.readFileSync(fileFor(id), 'utf8')); } catch (e) { return null; }
}

function friendlyPage(title, message) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<link rel="stylesheet" href="/styles.css"></head>
<body class="patient"><main class="wrap"><div class="card notice">
<h1>${title}</h1><p>${message}</p></div></main></body></html>`;
}

// ---------- API ----------
app.post('/api/prescriptions', (req, res) => {
  const body = req.body || {};
  const meds = Array.isArray(body.medicines) ? body.medicines.slice(0, 30).map(cleanMedicine) : [];
  if (meds.length === 0) return res.status(400).json({ error: 'Add at least one medicine before sending.' });

  // Same rule as the doctor screen: a card with errors must be fixed or confirmed.
  const blocked = meds.map((m, i) => (RxParser.isBlocked(m) ? i + 1 : 0)).filter(Boolean);
  if (blocked.length) {
    return res.status(422).json({ error: 'Please check or confirm medicine ' + blocked.join(', ') + ' before sending.' });
  }

  const id = crypto.randomBytes(9).toString('base64url');
  const record = {
    id,
    createdAt: new Date().toISOString(),
    patient: { name: str(body.patient && body.patient.name, 80), phone: str(body.patient && body.patient.phone, 20) },
    medicines: meds,
    notes: str(body.notes, 2000),
    followUp: str(body.followUp, 1000),
    transcript: str(body.transcript, 5000),
  };
  try {
    const tmp = fileFor(id) + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(record, null, 2));
    fs.renameSync(tmp, fileFor(id));
  } catch (e) {
    console.error('Save failed:', e.message);
    return res.status(500).json({ error: 'Could not save the prescription. Please try again.' });
  }
  const linkPath = '/p/' + id;
  res.status(201).json({ id, path: linkPath, url: req.protocol + '://' + req.get('host') + linkPath });
});

app.get('/api/prescriptions/:id', (req, res) => {
  const rx = readPrescription(req.params.id);
  if (!rx) return res.status(404).json({ error: 'not_found' });
  // The patient page never needs the phone number or raw transcript.
  res.json({
    id: rx.id,
    createdAt: rx.createdAt,
    patientName: rx.patient.name,
    medicines: rx.medicines.map(({ confirmed, freqCount, ...m }) => m),
    notes: rx.notes,
    followUp: rx.followUp,
  });
});

// ---------- Patient page ----------
app.get('/p/:id', (req, res) => {
  if (!readPrescription(req.params.id)) {
    return res.status(404).send(friendlyPage('Prescription not found',
      'This link may be mistyped or the prescription may have been removed. Please ask your doctor or clinic to send the link again.'));
  }
  res.sendFile(path.join(PUBLIC_DIR, 'patient.html'));
});

app.use((req, res) => res.status(404).send(friendlyPage('Page not found', 'There is nothing at this address. <a href="/">Go to the start page</a>.')));

app.use((err, req, res, next) => {
  console.error(err.message);
  if (req.path.startsWith('/api/')) return res.status(err.status || 500).json({ error: 'Something went wrong. Please try again.' });
  res.status(500).send(friendlyPage('Something went wrong', 'Please try again in a moment.'));
});

app.listen(PORT, () => console.log(`Rx Voice listening on http://localhost:${PORT} (data in ${DATA_DIR})`));
