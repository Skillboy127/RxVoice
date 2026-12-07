// Run: node test/parser.test.js   (no test framework needed)
const assert = require('assert');
const P = require('../www/parser');
const warns = (c) => P.validate(c).filter((i) => i.level === 'warn').map((i) => i.field);

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + e.message); }
}
const slots = (c) => ['morning', 'afternoon', 'night'].filter((k) => c.timesPerDay[k]).join('+') || 'none';
const errors = (c) => P.validate(c).filter((i) => i.level === 'error').map((i) => i.field);

console.log('Parser tests');

test('1. basic English: twice a day after food for 5 days', () => {
  const r = P.parse('Paracetamol 500 mg twice a day after food for 5 days.');
  assert.strictEqual(r.medicines.length, 1);
  const c = r.medicines[0];
  assert.strictEqual(c.drug, 'Paracetamol');
  assert.strictEqual(c.strength, '500 mg');
  assert.strictEqual(slots(c), 'morning+night');
  assert.strictEqual(c.foodRelation, 'after');
  assert.strictEqual(c.days, 5);
  assert.deepStrictEqual(errors(c), []);
});

test('2. number words: "five hundred mg", "three times", "seven days"', () => {
  const c = P.parse('Amoxicillin five hundred mg three times a day after food for seven days').medicines[0];
  assert.strictEqual(c.strength, '500 mg');
  assert.strictEqual(slots(c), 'morning+afternoon+night');
  assert.strictEqual(c.days, 7);
});

test('3. Hinglish: subah shaam, khane ke baad, paanch din', () => {
  const c = P.parse('Cetirizine 10 mg subah shaam khane ke baad paanch din').medicines[0];
  assert.strictEqual(c.drug, 'Cetirizine');
  assert.strictEqual(slots(c), 'morning+night');
  assert.strictEqual(c.foodRelation, 'after');
  assert.strictEqual(c.days, 5);
});

test('4. Hinglish: do baar, khane se pehle, teen din', () => {
  const c = P.parse('Pantoprazole 40 mg do baar khane se pehle teen din').medicines[0];
  assert.strictEqual(c.freqCount, 2);
  assert.strictEqual(c.foodRelation, 'before');
  assert.strictEqual(c.days, 3);
});

test('5. "once a day" never guesses the time of day', () => {
  const c = P.parse('Azithromycin 500 mg once a day for 3 days').medicines[0];
  assert.strictEqual(slots(c), 'none');
  assert.ok(errors(c).includes('timesPerDay'));
  c.timesPerDay.morning = true;               // doctor picks a time
  assert.deepStrictEqual(errors(c), []);
});

test('6. "for a week" = 7 days, "at night" fills one slot', () => {
  const c = P.parse('Levocetirizine 5 mg once a day at night for a week').medicines[0];
  assert.strictEqual(slots(c), 'night');
  assert.strictEqual(c.days, 7);
  assert.deepStrictEqual(errors(c), []);
});

test('7. two drugs in one sentence are split into two cards', () => {
  const r = P.parse('Paracetamol 650 mg twice a day for 3 days and cetirizine 10 mg at night for 5 days');
  assert.strictEqual(r.medicines.length, 2);
  assert.strictEqual(r.medicines[0].days, 3);
  assert.strictEqual(r.medicines[1].drug, 'Cetirizine');
  assert.strictEqual(slots(r.medicines[1]), 'night');
});

test('8. unusual dose: paracetamol 1500 mg is flagged', () => {
  const c = P.parse('Paracetamol 1500 mg thrice a day after food for 5 days').medicines[0];
  assert.ok(errors(c).includes('strength'));
  assert.ok(P.isBlocked(c));
  c.confirmed = true;                          // doctor confirms on purpose
  assert.ok(!P.isBlocked(c));
});

test('9. unknown drug is flagged "Please check"', () => {
  const c = P.parse('Tab Zolvimax 20 mg morning and night for 5 days').medicines[0];
  assert.strictEqual(c.drug, 'Zolvimax');
  const drugIssue = P.validate(c).find((i) => i.field === 'drug');
  assert.ok(drugIssue && /Please check/.test(drugIssue.msg));
});

test('10. missing frequency and duration stay EMPTY (no guessing)', () => {
  const c = P.parse('Metformin 500 mg after food').medicines[0];
  assert.strictEqual(slots(c), 'none');
  assert.strictEqual(c.days, '');
  assert.deepStrictEqual(errors(c).sort(), ['days', 'timesPerDay']);
});

test('11. advice goes to notes, follow-up to followUp', () => {
  const r = P.parse('Ibuprofen 400 mg twice a day after food for 3 days. Drink plenty of water. Follow up after one week.');
  assert.strictEqual(r.medicines.length, 1);
  assert.strictEqual(r.notes, 'Drink plenty of water');
  assert.strictEqual(r.followUp, 'Follow up after one week');
});

test('12. ORS with "teen baar" and no strength is OK', () => {
  const c = P.parse('ORS din mein teen baar for 3 days').medicines[0];
  assert.strictEqual(c.drug, 'ORS');
  assert.strictEqual(slots(c), 'morning+afternoon+night');
  assert.ok(!errors(c).includes('strength'));
});

test('13. "Dolo 650" keeps the brand; mg is filled in but flagged amber', () => {
  const c = P.parse('Dolo 650 twice a day after food for 3 days').medicines[0];
  assert.strictEqual(c.drug, 'Paracetamol (Dolo)');
  assert.strictEqual(c.strength, '650 mg');
  assert.ok(!errors(c).includes('strength'));
  assert.ok(warns(c).includes('strength'));
  c.strength = '650 mg ';                     // doctor retypes it: the note goes away
  c.assumedStrength = '';
  assert.ok(!warns(c).includes('strength'));
});

test('14. follow-on sentence fills the previous medicine', () => {
  const r = P.parse('Amlodipine 5 mg. Take it once a day in the morning for 30 days.');
  assert.strictEqual(r.medicines.length, 1);
  assert.strictEqual(slots(r.medicines[0]), 'morning');
  assert.strictEqual(r.medicines[0].days, 30);
});

test('15. very short transcript is rejected', () => {
  assert.ok(P.parse('uh').tooShort);
  assert.ok(P.parse('').tooShort);
  assert.ok(!P.parse('Paracetamol 500 mg').tooShort);
});

test('16. "1-0-1" pattern and "khali pet"', () => {
  const c = P.parse('Omeprazole 20 mg 1-0-1 khali pet for 2 weeks').medicines[0];
  assert.strictEqual(slots(c), 'morning+night');
  assert.strictEqual(c.foodRelation, 'before');
  assert.strictEqual(c.days, 14);
});

test('17. misspelt drug gets a suggestion', () => {
  const c = P.parse('Paracetemol 500 mg twice a day for 3 days').medicines[0];
  const msg = P.validate(c).find((i) => i.field === 'drug').msg;
  assert.ok(/Did you mean Paracetamol/.test(msg), msg);
});

test('18. "One tablet to be taken ..." with no drug name fills only empty fields of the previous card', () => {
  const r = P.parse('Tablet: Levocetirizine 5 mg at once at night for 5 days. One tablet to be taken at night after food and steam inhalation.');
  assert.strictEqual(r.medicines.length, 1);       // "steam inhalation" is not a drug: no card
  const c = r.medicines[0];
  assert.strictEqual(c.drug, 'Levocetirizine');
  assert.strictEqual(c.strength, '5 mg');
  assert.strictEqual(slots(c), 'night');
  assert.strictEqual(c.days, 5);
  assert.strictEqual(c.foodRelation, 'after');     // was empty, now filled
  // A different known drug in the follow-up sentence still makes a new card.
  const r2 = P.parse('Levocetirizine 5 mg at night for 5 days. One tablet of paracetamol 500 mg twice a day for 3 days.');
  assert.strictEqual(r2.medicines.length, 2);
  assert.strictEqual(r2.medicines[0].foodRelation, '');
  assert.strictEqual(r2.medicines[1].drug, 'Paracetamol');
});

console.log('\nMVP parser fixes');
const one = (t) => P.parse(t).medicines;

test('M1. "Dolo 650 one tablet" keeps 650 and the dose', () => {
  const c = one('Tab Dolo 650 one tablet three times a day after food for 3 days.')[0];
  assert.strictEqual(c.strength, '650 mg');
  assert.strictEqual(c.dose, '1 tablet');
  assert.strictEqual(slots(c), 'morning+afternoon+night');
});

test('M2. spoken strengths: "six fifty milligram" = 650 mg, "five hundred milligrams" = 500 mg', () => {
  assert.strictEqual(one('Paracetamol six fifty milligram twice a day after food for five days')[0].strength, '650 mg');
  assert.strictEqual(one('Azithromycin five hundred milligrams once a day for three days')[0].strength, '500 mg');
  assert.strictEqual(one('Augmentin six twenty five twice a day for 5 days')[0].strength, '625 mg');
});

test('M3. "1 tab TDS PC x 3 days" is one medicine, not two', () => {
  const r = one('Tab Paracetamol 500mg 1 tab TDS PC x 3 days');
  assert.strictEqual(r.length, 1);
  const c = r[0];
  assert.strictEqual(slots(c), 'morning+afternoon+night');
  assert.strictEqual(c.foodRelation, 'after');
  assert.strictEqual(c.days, 3);
  assert.strictEqual(c.dose, '1 tablet');
});

test('M4. SOS with a maximum never ticks fixed times', () => {
  const c = one('Ibuprofen 400 mg SOS for pain, maximum three times a day.')[0];
  assert.strictEqual(c.asNeeded, true);
  assert.strictEqual(slots(c), 'none');
  assert.ok(!errors(c).includes('timesPerDay'));
});

test('M5. once a week is not once a day', () => {
  const c = one('Vitamin D3 60000 IU once a week for 8 weeks')[0];
  assert.strictEqual(c.instructions, 'Once a week');
  assert.strictEqual(slots(c), 'none');
  assert.strictEqual(c.days, 56);
  assert.deepStrictEqual(errors(c), []);
  assert.strictEqual(one('Vitamin D 60k every sunday for 8 weeks')[0].instructions, 'Every Sunday');
});

test('M6. dose quantity: half tablet, two tablets, puffs, ml with a syrup strength', () => {
  assert.strictEqual(one('Cetirizine 10 mg half tablet at night for 5 days')[0].dose, '½ tablet');
  assert.strictEqual(one('Paracetamol 500 mg two tablets three times a day for 3 days')[0].dose, '2 tablets');
  const inh = one('Salbutamol inhaler two puffs when needed')[0];
  assert.strictEqual(inh.dose, '2 puffs');
  assert.ok(!errors(inh).includes('strength'));
  const syr = one('Amoxicillin 250 mg per 5 ml syrup 5 ml three times a day for 5 days');
  assert.strictEqual(syr.length, 1);
  assert.strictEqual(syr[0].strength, '250 mg');
  assert.strictEqual(syr[0].dose, '5 ml');
});

test('M7. abbreviations: OD, BD, TDS, HS, AC, PC, x 5/7', () => {
  const r = one('Rx: 1) Tab Azee 500 OD x 3 days 2) Tab Dolo 650 TDS x 5 days 3) Tab Cetzine 10 HS x 5 days');
  assert.strictEqual(r.length, 3);
  assert.strictEqual(r[0].strength, '500 mg');
  assert.ok(errors(r[0]).includes('timesPerDay'));          // OD alone: doctor picks the time
  assert.strictEqual(slots(r[2]), 'night');
  assert.strictEqual(r[2].drug, 'Cetirizine');
  const c = one('Tab Cefixime 200 1-0-1 PC x 5/7')[0];
  assert.strictEqual(c.days, 5);
  assert.strictEqual(c.foodRelation, 'after');
  assert.strictEqual(one('Omeprazole 20 mg 1-0-0 AC x 2/52')[0].days, 14);
});

test('M8. every 8 hours = 3 a day; every 6 hours is flagged (cannot show 4 times)', () => {
  assert.strictEqual(slots(one('Amoxicillin 500 mg every 8 hours for 5 days')[0]), 'morning+afternoon+night');
  assert.ok(errors(one('Paracetamol 500 mg every 6 hours for 3 days')[0]).includes('timesPerDay'));
});

test('M9. combination brands and variants are not mistaken for the plain drug', () => {
  assert.strictEqual(one('Tab Montair LC one at night for 10 days')[0].drug, 'Montelukast + Levocetirizine (Montair LC)');
  assert.strictEqual(one('Tab Montair LC one at night for 10 days')[0].strength, '');
  assert.strictEqual(one('Tab Zerodol P twice daily after food for 5 days')[0].drug, 'Aceclofenac + Paracetamol (Zerodol P)');
  const v = one('Tab Pan D 40 mg before breakfast for 5 days')[0];
  assert.ok(errors(v).includes('drug'), 'Pan D must be checked by the doctor');
});

test('M10. two doses in one line (taper) is flagged, not silently cut', () => {
  const c = one('Pantoprazole 40 mg before breakfast for 2 weeks then 20 mg for 2 weeks')[0];
  assert.ok(errors(c).includes('days'));
});

test('M11. "both" shares timing between two drugs', () => {
  const r = one('Ibuprofen 400 and paracetamol 500 both twice a day after food for 3 days');
  assert.strictEqual(r.length, 2);
  r.forEach((c) => { assert.strictEqual(slots(c), 'morning+night'); assert.strictEqual(c.days, 3); assert.strictEqual(c.foodRelation, 'after'); });
});

test('M12. no punctuation (speech-to-text): three drugs and a follow-up', () => {
  const r = P.parse('tab dolo 650 1 tablet thrice daily after food for 3 days tab pan 40 once daily before breakfast for 5 days review after 5 days');
  assert.strictEqual(r.medicines.length, 2);
  assert.strictEqual(r.medicines[1].days, 5);
  assert.deepStrictEqual(errors(r.medicines[1]), []);
  assert.ok(/review after 5 days/i.test(r.followUp));
});

test('M13. "Continue for 3 months" fills the duration; single dose = 1 day', () => {
  assert.strictEqual(one('Metformin 500 mg twice a day after food. Continue for 3 months.')[0].days, 90);
  const f = one('Fluconazole 150 mg single dose')[0];
  assert.strictEqual(f.instructions, 'Single dose');
  assert.strictEqual(f.days, 1);
  assert.deepStrictEqual(errors(f), []);
});

test('M14. "Ondem 4 SOS" is 4 mg, never 4 tablets', () => {
  const c = one('Tab Ondem 4 SOS for vomiting')[0];
  assert.strictEqual(c.strength, '4 mg');
  assert.strictEqual(c.dose, '');
});

test('M15. Vitamin D with no unit asks for IU, does not assume mg', () => {
  const c = one('Vitamin D 60k once a week for 8 weeks')[0];
  assert.strictEqual(c.strength, '60000');
  assert.ok(P.validate(c).some((i) => /60000 IU\?/.test(i.msg)));
});

test('M16. ORS after every loose motion', () => {
  const c = one('ORS after every loose motion')[0];
  assert.strictEqual(c.asNeeded, true);
  assert.strictEqual(c.instructions, 'After every loose motion');
  assert.deepStrictEqual(errors(c), []);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
