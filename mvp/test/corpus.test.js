/*
 * Rx Voice MVP — prescription corpus. Realistic dictations, each with the answer the parser must give.
 * Run: node test/corpus.test.js   (also run by `npm test`)
 *
 * Expectation keys (only the keys given are checked):
 *   drug: substring of the drug name     strength / dose / instr: exact text ('' = must be empty)
 *   slots: 'M-N' style (M/A/N or -)      sos: true/false     food: 'before'|'after'|'none'|''
 *   days: number or ''                   errs: fields that MUST be red     ok: true = no red at all
 *   n (per case): number of medicines    notes / follow: regex the notes / follow-up must match
 */
const P = require('../www/parser');

const CASES = [
  // ---------- 1. Standard full dictation ----------
  { t: 'Paracetamol 650 mg twice a day after food for 5 days', n: 1,
    m: [{ drug: 'Paracetamol', strength: '650 mg', slots: 'M-N', food: 'after', days: 5, ok: true }] },
  { t: 'Azithromycin 500 mg once a day in the morning before food for 3 days', n: 1,
    m: [{ strength: '500 mg', slots: 'M--', food: 'before', days: 3, ok: true }] },
  { t: 'Amoxicillin 500 mg three times a day after meals for 7 days.', n: 1,
    m: [{ slots: 'MAN', food: 'after', days: 7, ok: true }] },
  { t: 'Cetirizine 10 mg at bedtime for 5 days', n: 1, m: [{ slots: '--N', days: 5, ok: true }] },
  { t: 'Pantoprazole 40 mg empty stomach in the morning for 14 days', n: 1,
    m: [{ slots: 'M--', food: 'before', days: 14, ok: true }] },

  // ---------- 2. Abbreviations ----------
  { t: 'Tab Cefixime 200 mg BD PC x 7 days', n: 1, m: [{ slots: 'M-N', food: 'after', days: 7, ok: true }] },
  { t: 'Tab Paracetamol 500 mg TDS x 3 days', n: 1, m: [{ slots: 'MAN', days: 3 }] },
  { t: 'Tab Pan 40 OD AC x 10 days', n: 1, m: [{ drug: 'Pantoprazole', strength: '40 mg', food: 'before', days: 10, errs: ['timesPerDay'] }] },
  { t: 'Tab Cetzine 10 mg HS x 5/7', n: 1, m: [{ slots: '--N', days: 5, ok: true }] },
  { t: 'Tab Ondem 4 mg SOS', n: 1, m: [{ sos: true, slots: '---' }] },
  { t: 'Inj Ceftriaxone 1 g stat', n: 1, m: [{ strength: '1 g', instr: 'Single dose', days: 1 }] },
  { t: 'Tab Amoxicillin 500 mg QID x 5 days', n: 1, m: [{ errs: ['timesPerDay'] }] },

  // ---------- 3. Number patterns ----------
  { t: 'Tab Metformin 500 mg 1-0-1 after food for 30 days', n: 1, m: [{ slots: 'M-N', food: 'after', days: 30, ok: true }] },
  { t: 'Tab Paracetamol 650 1-1-1 x 3 days after food', n: 1, m: [{ slots: 'MAN', strength: '650 mg', days: 3 }] },
  { t: 'Tab Rosuvastatin 10 mg 0-0-1 for 30 days', n: 1, m: [{ slots: '--N', days: 30 }] },
  { t: 'Tab Metformin 500 mg 1 0 1 after food for 30 days', n: 1, m: [{ slots: 'M-N', days: 30 }] },           // speech drops the dashes
  { t: 'Metformin 500 mg one zero one after food for 30 days', n: 1, m: [{ slots: 'M-N', days: 30 }] },          // said as words
  { t: 'Tab Amlodipine 2.5 mg once daily in the morning for 30 days', n: 1, m: [{ strength: '2.5 mg', slots: 'M--' }] },
  { t: 'Amlodipine two point five mg once daily in the morning for 30 days', n: 1, m: [{ strength: '2.5 mg' }] },
  { t: 'Tab Paracetamol 1 g three times a day for 3 days', n: 1, m: [{ strength: '1 g', slots: 'MAN', ok: true }] },

  // ---------- 4. Spoken numbers ----------
  { t: 'Paracetamol six fifty milligram twice a day after food for five days', n: 1, m: [{ strength: '650 mg', days: 5 }] },
  { t: 'Azithromycin five hundred mg once a day for three days in the morning', n: 1, m: [{ strength: '500 mg', days: 3, slots: 'M--' }] },
  { t: 'Augmentin six twenty five twice daily after food for seven days', n: 1, m: [{ strength: '625 mg', days: 7 }] },
  { t: 'Paracetamol 650 mg twice a day after food for ten days', n: 1, m: [{ days: 10 }] },
  { t: 'Paracetamol 650 mg twice a day after food for a week', n: 1, m: [{ days: 7 }] },
  { t: 'Paracetamol 650 mg twice a day after food for two weeks', n: 1, m: [{ days: 14 }] },
  { t: 'Metformin 500 mg twice a day after food for one month', n: 1, m: [{ days: 30 }] },

  // ---------- 5. Forms: syrup, drops, inhaler, cream, sachet, injection ----------
  { t: 'Syrup Calpol 5 ml three times a day for 3 days', n: 1, m: [{ drug: 'Paracetamol', slots: 'MAN', days: 3 }] },
  { t: 'Syrup Amoxicillin 250 mg per 5 ml, 5 ml twice a day for 5 days', n: 1, m: [{ strength: '250 mg', dose: '5 ml', slots: 'M-N' }] },
  { t: 'Salbutamol inhaler 2 puffs when needed', n: 1, m: [{ dose: '2 puffs', sos: true, ok: true }] },
  { t: 'Moxifloxacin eye drops 1 drop three times a day for 7 days', n: 1, m: [{ dose: '1 drop', slots: 'MAN', days: 7, ok: true }] },
  { t: 'Apply Mupirocin ointment on the wound twice a day for 5 days', n: 1, m: [{ drug: 'Mupirocin', slots: 'M-N', days: 5, ok: true }] },
  { t: 'Apply Clotrimazole cream twice daily for 2 weeks', n: 1, m: [{ drug: 'Clotrimazole', days: 14, ok: true }] },
  { t: 'ORS one sachet in one litre of water after every loose motion', n: 1, m: [{ sos: true, ok: true }] },
  { t: 'Cap Omeprazole 20 mg before breakfast for 14 days', n: 1, m: [{ strength: '20 mg', food: 'before', slots: 'M--', days: 14, ok: true }] },

  // ---------- 6. Dose quantity ----------
  { t: 'Paracetamol 500 mg two tablets three times a day for 3 days', n: 1, m: [{ dose: '2 tablets' }] },
  { t: 'Cetirizine 10 mg half tablet at night for 5 days', n: 1, m: [{ dose: '½ tablet' }] },
  { t: 'Tab Levocetirizine 5 mg 1/2 tab at night for 5 days', n: 1, m: [{ dose: '½ tablet', strength: '5 mg' }] },
  { t: 'Tab Paracetamol 500 mg one tablet in the morning and two at night for 3 days', n: 1, m: [{ errs: ['dose'] }] },  // different amounts: cannot be shown, must be flagged

  // ---------- 7. Schedules ----------
  { t: 'Vitamin D3 60000 IU once a week for 8 weeks', n: 1, m: [{ instr: 'Once a week', days: 56, ok: true }] },
  { t: 'Folic acid 5 mg on alternate days for 30 days', n: 1, m: [{ instr: 'On alternate days', ok: true }] },
  { t: 'Amoxicillin 500 mg every 8 hours for 5 days', n: 1, m: [{ slots: 'MAN', ok: true }] },
  { t: 'Paracetamol 500 mg every 6 hours for 3 days', n: 1, m: [{ errs: ['timesPerDay'] }] },
  { t: 'Ibuprofen 400 mg SOS for pain, maximum three times a day', n: 1, m: [{ sos: true, slots: '---', ok: true }] },
  { t: 'Paracetamol 650 mg if fever more than 100', n: 1, m: [{ sos: true, slots: '---' }] },
  { t: 'Fluconazole 150 mg single dose', n: 1, m: [{ instr: 'Single dose', days: 1, ok: true }] },
  { t: 'Take Pantoprazole 40 mg after breakfast and after dinner for 5 days', n: 1, m: [{ slots: 'M-N', food: 'after' }] },
  { t: 'Telmisartan 40 mg in the evening for 30 days', n: 1, m: [{ slots: '--N' }] },

  // ---------- 8. Durations without a number of days ----------
  { t: 'Amlodipine 5 mg once daily in the morning, continue', n: 1, m: [{ days: '', errs: ['days'] }] },
  { t: 'Metformin 500 mg twice a day after food. Continue for 3 months.', n: 1, m: [{ days: 90 }] },
  { t: 'Paracetamol 650 mg twice a day for 3 to 5 days', n: 1, m: [{ errs: ['days'] }] },        // a range: the doctor must pick

  // ---------- 9. Several medicines ----------
  { t: 'Paracetamol 650 mg twice a day after food for 5 days, cetirizine 10 mg at night for 5 days and pantoprazole 40 mg before breakfast for 5 days', n: 3,
    m: [{ slots: 'M-N', days: 5 }, { slots: '--N', days: 5 }, { slots: 'M--', food: 'before', days: 5 }] },
  { t: 'paracetamol 650 mg twice a day after food for 5 days amoxicillin 500 mg three times a day for 5 days cetirizine 10 mg at night for 5 days', n: 3,
    m: [{ slots: 'M-N' }, { slots: 'MAN' }, { slots: '--N' }] },
  { t: '1. Tab Azee 500 OD x 3 days 2. Tab Dolo 650 TDS x 5 days 3. Tab Cetzine 10 HS x 5 days', n: 3,
    m: [{ drug: 'Azithromycin', strength: '500 mg' }, { drug: 'Paracetamol', slots: 'MAN' }, { drug: 'Cetirizine', slots: '--N' }] },
  { t: 'Ibuprofen 400 and paracetamol 500 both twice a day after food for 3 days', n: 2,
    m: [{ slots: 'M-N', days: 3 }, { slots: 'M-N', days: 3 }] },
  { t: 'Paracetamol 650 mg twice a day for 3 days. Same for cetirizine 10 mg.', n: 2, m: [{ days: 3 }, { strength: '10 mg' }] },

  // ---------- 10. Hinglish ----------
  { t: 'Paracetamol 500 mg do baar khane ke baad paanch din', n: 1, m: [{ slots: 'M-N', food: 'after', days: 5 }] },
  { t: 'Azithromycin 500 mg roz ek baar subah khali pet teen din', n: 1, m: [{ slots: 'M--', food: 'before', days: 3 }] },
  { t: 'Cetirizine 10 mg raat ko sone se pehle paanch din', n: 1, m: [{ slots: '--N', days: 5 }] },

  // ---------- 11. Notes and follow-up ----------
  { t: 'Paracetamol 650 mg twice a day after food for 3 days. Drink plenty of water. Review after 3 days.', n: 1,
    notes: /plenty of water/i, follow: /review after 3 days/i },
  { t: 'Cetirizine 10 mg at night for 5 days. Avoid cold drinks. Come back if the rash spreads.', n: 1,
    notes: /cold drinks/i, follow: /come back/i },

  // ---------- 12. Combinations, variants, tapers, unusual doses ----------
  { t: 'Tab Montair LC at night for 10 days', n: 1, m: [{ drug: 'Montelukast + Levocetirizine', strength: '', ok: true }] },
  { t: 'Tab Pan D before breakfast for 10 days', n: 1, m: [{ errs: ['drug'] }] },
  { t: 'Prednisolone 40 mg for 3 days then 20 mg for 3 days then 10 mg for 3 days after breakfast', n: 1, m: [{ errs: ['days'] }] },
  { t: 'Paracetamol 6500 mg twice a day for 3 days', n: 1, m: [{ errs: ['strength'] }] },
  { t: 'Paracetamol 650 g twice a day for 3 days', n: 1, m: [{ errs: ['strength'] }] },

  // ---------- 13. Speech-to-text slips ----------
  { t: 'Para cetamol 650 mg twice a day after food for 3 days', n: 1, m: [{ drug: 'Paracetamol' }] },
  { t: 'Azithromycine 500 mg once a day for 3 days in the morning', n: 1, m: [{ drug: 'Azithromycin' }] },
  { t: 'Zolvimax 20 mg twice a day for 5 days', n: 1, m: [{ errs: ['drug'] }] },
  { t: 'Paracetamol 650 milligrams twice a day after food for 5 days', n: 1, m: [{ strength: '650 mg' }] },
  { t: 'Paracetamol 650 MG twice a day after food for 5 days', n: 1, m: [{ strength: '650 mg' }] },
  { t: 'Paracetamol 650mg BD after food for 5 days', n: 1, m: [{ strength: '650 mg', slots: 'M-N' }] },
  // ---------- 14. Must NOT become medicines; tricky readings ----------
  { t: 'Drink plenty of water. Avoid oily food. Take rest for 3 days.', n: 0, notes: /rest for 3 days/i },
  { t: 'Steam inhalation twice a day for 5 days. Salt water gargles three times a day for 5 days.', n: 0, notes: /gargles/i },
  { t: 'Metformin 500 mg 101 after food for 30 days', n: 1, m: [{ slots: 'M-N', ok: true }] },
  { t: 'Calpol 120 mg per 5 ml syrup 5 ml three times a day for 3 days', n: 1, m: [{ strength: '120 mg', dose: '5 ml', slots: 'MAN' }] },
  { t: 'Paracetamol 650 mg twice a day for 3 days, then once a day for 2 days', n: 1, m: [{ errs: ['days'] }] },
  { t: 'Tab Shelcal 500 one tablet daily after lunch for 30 days', n: 1, m: [{ drug: 'Calcium', slots: '-A-', food: 'after', dose: '1 tablet', errs: ['strength'] }] },
  { t: 'Prednisolone 20 mg 2-0-1 after food for 5 days', n: 1, m: [{ slots: 'M-N', errs: ['dose'] }] },
  { t: 'Tab Levocetirizine 5 mg half-0-half for 5 days', n: 1, m: [{ slots: 'M-N', dose: '½ tablet' }] },
  { t: 'Tab Prednisolone 10 mg 2-0-2 after food for 5 days', n: 1, m: [{ dose: '2 tablets', slots: 'M-N', ok: true }] },
  { t: 'Use Moxifloxacin eye drops in both eyes 4 times a day for 7 days', n: 1, m: [{ errs: ['timesPerDay'] }] },
  { t: 'Apply Diclofenac gel on the affected area three times a day for 5 days', n: 1, m: [{ instr: 'Apply on the affected area', slots: 'MAN', ok: true }] },
  // Advice straight after the last medicine, no full stop (speech-to-text)
  { t: 'Paracetamol 650 mg twice a day after food for 5 days amoxicillin 500 mg three times a day for 5 days cetirizine 10 mg at night for 5 days drink plenty of water review after 5 days', n: 3,
    m: [{ slots: 'M-N' }, { slots: 'MAN' }, { slots: '--N', days: 5 }], notes: /drink plenty of water/i, follow: /review after 5 days/i },
  { t: 'Paracetamol 650 mg twice a day after food for 5 days, cetirizine 10 mg at night for 5 days, drink plenty of water, avoid cold drinks, review after 5 days', n: 2,
    m: [{ slots: 'M-N' }, { slots: '--N' }], notes: /plenty of water.*cold drinks/i, follow: /review/i },
  { t: 'Cetirizine 10 mg at night for 5 days take rest and avoid dust', n: 1, m: [{ slots: '--N', days: 5 }], notes: /take rest and avoid dust/i },
  { t: 'ORS one sachet in one litre of water and drink after every loose motion', n: 1, m: [{ sos: true }] },   // "drink" here is part of the dosing
  { t: 'Nitrofurantoin 100 mg twice a day after food with plenty of water for 5 days', n: 1, m: [{ slots: 'M-N', days: 5 }] },
  { t: 'Xylotrim 20 mg twice daily for 5 days', n: 1, m: [{ errs: ['drug'], slots: 'M-N' }] },
  { t: 'One tablet twice a day for 5 days after food', n: 1, m: [{ errs: ['drug'] }] },          // no name heard: a card, not a note
  { t: 'Amoxicillin 500 mg thrice daily for 5 days. Paracetamol 650 mg SOS. Cetirizine 10 mg at night for 3 days. Gargle with warm salt water. Review after 5 days.', n: 3,
    m: [{ slots: 'MAN' }, { sos: true }, { slots: '--N' }], notes: /gargle/i, follow: /review after 5 days/i },
];


// ---------- runner ----------
const slotStr = (c) => (c.timesPerDay.morning ? 'M' : '-') + (c.timesPerDay.afternoon ? 'A' : '-') + (c.timesPerDay.night ? 'N' : '-');
let pass = 0, fail = 0;
const failures = [];
CASES.forEach((k, i) => {
  const r = P.parse(k.t);
  const probs = [];
  if (k.n != null && r.medicines.length !== k.n) probs.push(`expected ${k.n} medicines, got ${r.medicines.length} (${r.medicines.map((m) => m.drug).join(', ')})`);
  (k.m || []).forEach((e, j) => {
    const c = r.medicines[j];
    if (!c) return;
    const issues = P.validate(c);
    const errs = issues.filter((x) => x.level === 'error');
    const chk = (name, got, want) => { if (got !== want) probs.push(`#${j + 1} ${name}: got "${got}", want "${want}"`); };
    if (e.drug != null && !c.drug.includes(e.drug)) probs.push(`#${j + 1} drug: got "${c.drug}", want "${e.drug}"`);
    if (e.strength != null) chk('strength', c.strength, e.strength);
    if (e.dose != null) chk('dose', c.dose || '', e.dose);
    if (e.instr != null) chk('instructions', c.instructions || '', e.instr);
    if (e.slots != null) chk('slots', slotStr(c), e.slots);
    if (e.sos != null) chk('sos', c.asNeeded, e.sos);
    if (e.food != null) chk('food', c.foodRelation, e.food);
    if (e.days != null) chk('days', c.days == null ? '' : c.days, e.days);
    (e.errs || []).forEach((f) => { if (!errs.some((x) => x.field === f)) probs.push(`#${j + 1} should flag ${f} red`); });
    if (e.ok && errs.length) probs.push(`#${j + 1} should have no red, has: ${errs.map((x) => x.msg).join(' | ')}`);
  });
  if (k.notes && !k.notes.test(r.notes || '')) probs.push(`notes: got "${r.notes}"`);
  if (k.follow && !k.follow.test(r.followUp || '')) probs.push(`follow-up: got "${r.followUp}"`);
  if (probs.length) { fail++; failures.push(`✗ C${i + 1}: ${k.t}\n    ` + probs.join('\n    ')); } else pass++;
});
failures.forEach((f) => console.log(f));
console.log(`\nCorpus: ${pass} passed, ${fail} failed (of ${CASES.length})`);
if (fail) process.exitCode = 1;
