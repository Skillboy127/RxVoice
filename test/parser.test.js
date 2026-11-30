// Run: node test/parser.test.js   (no test framework needed)
const assert = require('assert');
const P = require('../parser');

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

test('13. "Dolo 650" keeps the brand and does not invent a unit', () => {
  const c = P.parse('Dolo 650 twice a day after food for 3 days').medicines[0];
  assert.strictEqual(c.drug, 'Paracetamol (Dolo)');
  assert.strictEqual(c.strength, '650');
  assert.ok(errors(c).includes('strength'));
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

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
