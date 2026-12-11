/*
 * Rx Voice MVP — rule-based prescription parser. No AI, no network.
 * (Copy of ../../parser.js with fixes; the original app keeps using the original.)
 * Works in Node (require) and in the browser (window.RxParser).
 *
 * Golden rule: NEVER guess a missing dose, frequency or duration.
 * Missing values stay empty and validate() reports them as errors.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RxParser = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- Known drugs ----------
  // maxMg: usual maximum SINGLE adult dose in mg (null = no automatic check).
  // needsStrength:false => a missing strength is not an error (e.g. ORS sachet).
  // The first alias is the generic name; others are spellings or common brands.
  const DRUGS = [
    { name: 'Paracetamol', aliases: ['paracetamol', 'paracetamole', 'acetaminophen', 'pcm', 'dolo', 'crocin', 'calpol', 'pacimol'], maxMg: 1000 },
    { name: 'Ibuprofen', aliases: ['ibuprofen', 'brufen'], maxMg: 800 },
    { name: 'Diclofenac', aliases: ['diclofenac', 'voveran'], maxMg: 100 },
    { name: 'Aceclofenac + Paracetamol + Serratiopeptidase', aliases: ['zerodol sp', 'hifenac sp'], maxMg: null, needsStrength: false },
    { name: 'Aceclofenac + Paracetamol', aliases: ['aceclofenac paracetamol', 'aceclofenac and paracetamol', 'zerodol p', 'hifenac p'], maxMg: null, needsStrength: false },
    { name: 'Aceclofenac', aliases: ['aceclofenac', 'zerodol', 'hifenac'], maxMg: 200 },
    { name: 'Mefenamic acid', aliases: ['mefenamic acid', 'meftal'], maxMg: 500 },
    { name: 'Tramadol', aliases: ['tramadol'], maxMg: 100 },
    { name: 'Aspirin', aliases: ['aspirin', 'ecosprin'], maxMg: 1000 },
    { name: 'Azithromycin', aliases: ['azithromycin', 'azee', 'azithral', 'azithro'], maxMg: 500 },
    { name: 'Clarithromycin', aliases: ['clarithromycin'], maxMg: 500 },
    { name: 'Cephalexin', aliases: ['cephalexin', 'cefalexin'], maxMg: 1000 },
    { name: 'Cefpodoxime', aliases: ['cefpodoxime'], maxMg: 400 },
    { name: 'Linezolid', aliases: ['linezolid'], maxMg: 600 },
    { name: 'Norfloxacin', aliases: ['norfloxacin'], maxMg: 400 },
    { name: 'Nitrofurantoin', aliases: ['nitrofurantoin'], maxMg: 100 },
    { name: 'Fluconazole', aliases: ['fluconazole'], maxMg: 400 },
    { name: 'Moxifloxacin', aliases: ['moxifloxacin', 'moxicip', 'vigamox'], maxMg: 400 },
    { name: 'Tobramycin', aliases: ['tobramycin', 'tobrex'], maxMg: null },
    { name: 'Carboxymethylcellulose', aliases: ['carboxymethylcellulose', 'carboxymethyl cellulose', 'refresh tears'], maxMg: null, needsStrength: false },
    { name: 'Ceftriaxone', aliases: ['ceftriaxone', 'monocef'], maxMg: 2000 },
    { name: 'Mupirocin', aliases: ['mupirocin', 't-bact', 't bact'], maxMg: null, needsStrength: false },
    { name: 'Fusidic acid', aliases: ['fusidic acid', 'fucidin'], maxMg: null, needsStrength: false },
    { name: 'Clotrimazole', aliases: ['clotrimazole', 'candid'], maxMg: null, needsStrength: false },
    { name: 'Ketoconazole', aliases: ['ketoconazole'], maxMg: null, needsStrength: false },
    { name: 'Luliconazole', aliases: ['luliconazole', 'lulifin'], maxMg: null, needsStrength: false },
    { name: 'Terbinafine', aliases: ['terbinafine'], maxMg: 250 },
    { name: 'Silver sulfadiazine', aliases: ['silver sulfadiazine', 'silver sulphadiazine', 'silverex'], maxMg: null, needsStrength: false },
    { name: 'Povidone iodine', aliases: ['povidone iodine', 'betadine'], maxMg: null, needsStrength: false },
    { name: 'Calamine', aliases: ['calamine'], maxMg: null, needsStrength: false },
    { name: 'Itraconazole', aliases: ['itraconazole'], maxMg: 200 },
    { name: 'Amoxicillin + Clavulanate', aliases: ['amoxicillin clavulanate', 'amoxicillin and clavulanate', 'amoxicillin clavulanic acid', 'amoxyclav', 'co-amoxiclav', 'augmentin', 'moxclav', 'clavam'], maxMg: 1000 },
    { name: 'Amoxicillin', aliases: ['amoxicillin', 'amoxycillin', 'amoxil'], maxMg: 1000 },
    { name: 'Cefixime', aliases: ['cefixime', 'taxim-o', 'taxim o', 'zifi'], maxMg: 400 },
    { name: 'Cefuroxime', aliases: ['cefuroxime'], maxMg: 500 },
    { name: 'Ciprofloxacin', aliases: ['ciprofloxacin', 'cipro'], maxMg: 750 },
    { name: 'Ofloxacin', aliases: ['ofloxacin'], maxMg: 400 },
    { name: 'Levofloxacin', aliases: ['levofloxacin'], maxMg: 750 },
    { name: 'Doxycycline', aliases: ['doxycycline'], maxMg: 200 },
    { name: 'Metronidazole', aliases: ['metronidazole', 'flagyl'], maxMg: 800 },
    { name: 'Albendazole', aliases: ['albendazole'], maxMg: 400 },
    { name: 'Cetirizine', aliases: ['cetirizine', 'cetrizine', 'cetzine', 'okacet', 'alerid'], maxMg: 10 },
    { name: 'Levocetirizine', aliases: ['levocetirizine', 'levocetrizine', 'levocet', 'xyzal'], maxMg: 5 },
    { name: 'Pheniramine', aliases: ['pheniramine', 'avil'], maxMg: 50 },
    { name: 'Hydroxyzine', aliases: ['hydroxyzine', 'atarax'], maxMg: 50 },
    { name: 'Fexofenadine', aliases: ['fexofenadine', 'allegra'], maxMg: 180 },
    { name: 'Loratadine', aliases: ['loratadine'], maxMg: 10 },
    { name: 'Montelukast + Levocetirizine', aliases: ['montelukast levocetirizine', 'montelukast and levocetirizine', 'montair lc', 'montek lc'], maxMg: null, needsStrength: false },
    { name: 'Montelukast', aliases: ['montelukast', 'montair'], maxMg: 10 },
    { name: 'Pantoprazole', aliases: ['pantoprazole', 'pantop', 'pantocid', 'pan'], maxMg: 40 },
    { name: 'Omeprazole', aliases: ['omeprazole'], maxMg: 40 },
    { name: 'Rabeprazole', aliases: ['rabeprazole', 'rablet', 'razo'], maxMg: 40 },
    { name: 'Esomeprazole', aliases: ['esomeprazole'], maxMg: 40 },
    { name: 'Famotidine', aliases: ['famotidine'], maxMg: 40 },
    { name: 'Ranitidine', aliases: ['ranitidine', 'rantac', 'zinetac'], maxMg: 300 },
    { name: 'Sucralfate', aliases: ['sucralfate'], maxMg: 1000 },
    { name: 'Domperidone', aliases: ['domperidone'], maxMg: 20 },
    { name: 'Ondansetron', aliases: ['ondansetron', 'ondem', 'emeset', 'zofer'], maxMg: 8 },
    { name: 'Dicyclomine', aliases: ['dicyclomine'], maxMg: 20 },
    { name: 'Loperamide', aliases: ['loperamide'], maxMg: 4 },
    { name: 'Metformin', aliases: ['metformin', 'glycomet'], maxMg: 1000 },
    { name: 'Glimepiride', aliases: ['glimepiride'], maxMg: 8 },
    { name: 'Gliclazide', aliases: ['gliclazide'], maxMg: 160 },
    { name: 'Sitagliptin', aliases: ['sitagliptin'], maxMg: 100 },
    { name: 'Vildagliptin', aliases: ['vildagliptin'], maxMg: 50 },
    { name: 'Amlodipine', aliases: ['amlodipine'], maxMg: 10 },
    { name: 'Telmisartan', aliases: ['telmisartan'], maxMg: 80 },
    { name: 'Losartan', aliases: ['losartan'], maxMg: 100 },
    { name: 'Enalapril', aliases: ['enalapril'], maxMg: 40 },
    { name: 'Ramipril', aliases: ['ramipril'], maxMg: 10 },
    { name: 'Hydrochlorothiazide', aliases: ['hydrochlorothiazide'], maxMg: 50 },
    { name: 'Spironolactone', aliases: ['spironolactone'], maxMg: 100 },
    { name: 'Clopidogrel', aliases: ['clopidogrel'], maxMg: null },
    { name: 'Atenolol', aliases: ['atenolol'], maxMg: 100 },
    { name: 'Metoprolol', aliases: ['metoprolol'], maxMg: 200 },
    { name: 'Atorvastatin', aliases: ['atorvastatin'], maxMg: 80 },
    { name: 'Rosuvastatin', aliases: ['rosuvastatin'], maxMg: 40 },
    { name: 'Levothyroxine', aliases: ['levothyroxine', 'thyroxine', 'thyronorm'], maxMg: 0.3, unit: 'mcg' },
    { name: 'Prednisolone', aliases: ['prednisolone'], maxMg: 60 },
    { name: 'Salbutamol', aliases: ['salbutamol', 'asthalin'], maxMg: 8 },
    { name: 'Ambroxol', aliases: ['ambroxol'], maxMg: 75 },
    { name: 'Pregabalin', aliases: ['pregabalin'], maxMg: 300 },
    { name: 'Methylcobalamin', aliases: ['methylcobalamin', 'mecobalamin'], maxMg: null },
    { name: 'Ivermectin', aliases: ['ivermectin'], maxMg: null },
    { name: 'Folic acid', aliases: ['folic acid'], maxMg: 5 },
    { name: 'ORS', aliases: ['ors', 'oral rehydration salts', 'oral rehydration solution', 'electral'], maxMg: null, needsStrength: false },
    { name: 'Vitamin D3', aliases: ['vitamin d3', 'vitamin d', 'cholecalciferol', 'uprise d3', 'calcirol'], maxMg: null, unit: 'IU' },
    { name: 'Vitamin B complex', aliases: ['vitamin b complex', 'b complex', 'becosules'], maxMg: null, needsStrength: false },
    { name: 'Multivitamin', aliases: ['multivitamin', 'zincovit'], maxMg: null, needsStrength: false },
    { name: 'Calcium', aliases: ['calcium', 'shelcal'], maxMg: null },
    { name: 'Zinc', aliases: ['zinc'], maxMg: null },
  ];

  // Every alias, longest first, so "amoxicillin clavulanate" beats "amoxicillin".
  const ALIASES = [];
  DRUGS.forEach((d) => d.aliases.forEach((a) => ALIASES.push({ alias: a, drug: d })));
  ALIASES.sort((a, b) => b.alias.length - a.alias.length);

  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const ALIAS_RES = ALIASES.map((a) => ({ ...a, re: new RegExp('(?<![a-z0-9])' + escapeRe(a.alias) + '(?![a-z0-9])', 'g') }));

  const FORM = '(?:tablets?|tabs?|capsules?|caps?|syrup|syp|syr|injection|inj|drops?|ointment|cream|gel|sachet)';
  // Forms written after the name ("Moxifloxacin eye drops", "Mupirocin ointment").
  const AFTER_FORM = '(?:(?:eye|ear|nasal|nose)\\s+)?(?:drops?|ointment|cream|gel|lotion|spray|syrup|suspension|inhaler|soap|shampoo|powder|mouthwash|paint)';
  // Prescribed by amount or applied: a strength is not expected.
  const NO_STRENGTH_FORM = /\b(ointment|cream|gel|lotion|spray|soap|shampoo|powder|mouthwash|paint|eye drops?|ear drops?|nasal drops?|inhaler|sachets?)\b|\bapply\b/;
  const UNIT = '(?:milligrams?|milligram|mgs|mg|micrograms?|mcg|µg|ug|millilit(?:re|er)s?|ml|grams?|gm|g|international units?|iu|units?)';
  /** Spoken or long unit names -> the short form printed on the prescription. */
  function canonUnit(u) {
    u = String(u || '').toLowerCase();
    if (/^(milligrams?|mgs|mg)$/.test(u)) return 'mg';
    if (/^(micrograms?|mcg|µg|ug)$/.test(u)) return 'mcg';
    if (/^(millilit(re|er)s?|ml)$/.test(u)) return 'ml';
    if (/^(grams?|gm|g)$/.test(u)) return 'g';
    if (/^(international units?|iu|units?)$/.test(u)) return 'IU';
    return u;
  }
  const STOP = new Set(('take takes taking give use have the a an of and then also start continue with after before for ' +
    'dose each every daily morning night afternoon twice once thrice times time days day week weeks din baar bar subah ' +
    'shaam raat khane khana khaane one two three four five tablet tablets tab capsule syrup is it this that to in at ' +
    'mein me please only sos if when same vitamin plus drink water milk about around upto total max maximum ' +
    'od bd bid tds tid qid qds hs pc ac stat prn hourly hours hrs puff puffs drop drops ml mg x per by both all ' +
    'single dose syrup review check apply on wound affected area skin eye eyes ear nose local locally ' +
    'drink plenty glass litre liter warm cold rest avoid').split(' '));
  // Words after a brand that mean a different product (combination or special release).
  const VARIANT = /^\s+(p|sp|lc|d|ds|dsr|mr|xl|sr|er|cr|plus|forte|duo|kid|kids|junior|m|h|am|ls|cv|o|oz|t)(?![a-z0-9])/;

  // ---------- Number words ----------
  const EN_NUM = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
    nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const SCALE = { hundred: 100, thousand: 1000 };
  const HI_NUM = { ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, paach: 5, chhe: 6, chhah: 6,
    che: 6, saat: 7, sat: 7, aath: 8, aat: 8, nau: 9, das: 10, dus: 10, pandrah: 15, bees: 20, tees: 30 };

  const NUM_WORD = '(?:' + Object.keys(EN_NUM).concat(Object.keys(SCALE)).join('|') + ')';
  const EN_SEQ_RE = new RegExp('\\b' + NUM_WORD + '(?:[\\s-]+(?:and[\\s-]+)?' + NUM_WORD + ')*\\b', 'g');
  // Hindi number words only count when a counting word follows ("do baar", "teen din"),
  // because "do" is also an English word.
  const HI_RE = new RegExp('\\b(' + Object.keys(HI_NUM).join('|') +
    ')\\b(?=\\s+(?:baar|bar|din|dino|dinon|hafta|hafte|haftey|mahina|mahine|goli|tablet|tab|times?|days?|weeks?))', 'g');

  function wordsToNumber(str) {
    const words = str.split(/[\s-]+/).filter((w) => w !== 'and');
    // Spoken strengths: "six fifty" = 650, "six twenty five" = 625, "two fifty" = 250.
    if (words.length >= 2 && !words.some((w) => w in SCALE) && EN_NUM[words[0]] >= 1 && EN_NUM[words[0]] <= 9 && EN_NUM[words[1]] >= 10) {
      return EN_NUM[words[0]] * 100 + words.slice(1).reduce((n, w) => n + EN_NUM[w], 0);
    }
    let total = 0, current = 0;
    str.split(/[\s-]+/).forEach((w) => {
      if (w === 'and') return;
      if (w in EN_NUM) current += EN_NUM[w];
      else if (w === 'hundred') current = (current || 1) * 100;
      else if (w === 'thousand') { total += (current || 1) * 1000; current = 0; }
    });
    return total + current;
  }

  /** Lower-case and turn number words into digits: "five hundred mg" -> "500 mg", "teen din" -> "3 din". */
  const PAT_TOKEN = '(zero|one|two|half|0|1|2|½)';
  const PAT_SPOKEN = new RegExp('(?<![\\d.])\\b' + PAT_TOKEN + '(?:\\s*-\\s*|\\s+(?:dash\\s+)?)' + PAT_TOKEN +
    '(?:\\s*-\\s*|\\s+(?:dash\\s+)?)' + PAT_TOKEN + '\\b(?![\\d.]|\\s*(?:days?|weeks?|months?|mg|ml|tab))', 'g');
  const PAT_VAL = { zero: '0', one: '1', two: '2', half: '½', 0: '0', 1: '1', 2: '2', '½': '½' };
  function normalize(text) {
    return String(text || '').toLowerCase()
      // "1 0 1", "one zero one", "one dash zero dash one" -> "1-0-1" (speech-to-text drops the dashes)
      .replace(PAT_SPOKEN, (m, a, b, c) => PAT_VAL[a] + '-' + PAT_VAL[b] + '-' + PAT_VAL[c])
      .replace(EN_SEQ_RE, (m) => String(wordsToNumber(m)))
      .replace(/\b(\d+) point (\d+)\b/g, '$1.$2')                       // "two point five" = 2.5
      // "500 mg 101": speech wrote 1-0-1 as one number. Only right after a strength or form.
      .replace(/\b(mg|mcg|ml|iu|tablets?|tabs?|capsules?|caps?)\s+([012])([012])([012])\b(?!\s*(?:mg|mcg|ml|iu|days?|weeks?|months?|times?))/g,
        (m, u, a, b, c) => (a + b + c === '000' ? m : u + ' ' + a + '-' + b + '-' + c))
      .replace(HI_RE, (m) => String(HI_NUM[m]))
      .replace(/\b(\d+)\s?k\b/g, (m, n) => String(parseInt(n, 10) * 1000))     // "60k" = 60000
      .replace(/\s+/g, ' ').trim();
  }

  // ---------- Drug lookup ----------
  function levenshtein(a, b) {
    const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let prev = dp[0]; dp[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const tmp = dp[j];
        dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = tmp;
      }
    }
    return dp[b.length];
  }

  /** Find a known drug from what the doctor typed: "Paracetamol (Dolo)" -> Paracetamol entry. */
  function findDrug(name) {
    const key = String(name || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
    if (!key) return null;
    return DRUGS.find((d) => d.name.toLowerCase() === key || d.aliases.includes(key)) || null;
  }

  /** Closest known drug name for a misspelling, or null. */
  function suggestDrug(name) {
    const key = String(name || '').toLowerCase().replace(/\(.*?\)/g, '').trim();
    if (key.length < 4) return null;
    let best = null, bestDist = Infinity;
    ALIASES.forEach(({ alias, drug }) => {
      if (alias.length < 4) return;
      const d = levenshtein(key, alias);
      if (d < bestDist) { bestDist = d; best = drug; }
    });
    return bestDist <= (key.length >= 8 ? 2 : 1) ? best.name : null;
  }

  /** Generic name, plus the brand the doctor said so they recognise it: "Paracetamol (Dolo)". */
  function displayName(drug, alias, variant) {
    const generic = drug.name.toLowerCase();
    const isBrand = alias.length > 3 && levenshtein(alias, generic) > 3 && alias !== drug.aliases[0];
    if (variant) { alias += ' ' + variant.toLowerCase(); }
    const pretty = alias.split(' ').map((w) => (w.length <= 2 ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
    return isBrand || variant ? drug.name + ' (' + pretty + ')' : drug.name;
  }

  // ---------- Strength ----------
  /** "500 mg" -> {num:500, unit:'mg', mg:500}. "650" -> {num:650, unit:''}. Junk -> null. */
  function parseStrength(str) {
    const s = normalize(str);
    if (!s) return null;
    const m = s.match(new RegExp('^(\\d+(?:\\.\\d+)?)\\s*(' + UNIT + ')?(?:\\s*(?:/|per)\\s*\\d*\\s*' + UNIT + ')?$'));
    if (!m) return null;
    const num = parseFloat(m[1]);
    let unit = m[2] ? canonUnit(m[2]).toLowerCase() : '';
    let mg = null;
    if (unit === 'mg') mg = num;
    else if (unit === 'g') mg = num * 1000;
    else if (unit === 'mcg') mg = num / 1000;
    return { num, unit: unit === 'iu' ? 'IU' : unit, mg };
  }

  // ---------- Segmenting ----------
  /** Find drug mentions in a lower-case sentence. Unknown drugs are guessed from "tab X" or "X 20 mg". */
  function findMentions(lower) {
    const out = [];
    const overlaps = (s, e) => out.some((o) => s < o.end && e > o.start);
    ALIAS_RES.forEach(({ alias, drug, re }) => {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(lower))) {
        if (!overlaps(m.index, m.index + alias.length)) out.push({ start: m.index, end: m.index + alias.length, drug, alias });
      }
    });
    const addUnknown = (re, wordAtEnd) => {
      let m;
      while ((m = re.exec(lower))) {
        const word = m[1];
        const wStart = wordAtEnd ? m.index + m[0].length - word.length : m.index;
        if (STOP.has(word) || /^\d/.test(word) || overlaps(wStart, wStart + word.length)) continue;
        out.push({ start: wStart, end: wStart + word.length, drug: null, raw: word });
      }
    };
    addUnknown(new RegExp('(?<![a-z])' + FORM + '\\s+([a-z][a-z0-9-]{2,})', 'g'), true);
    addUnknown(new RegExp('(?<![a-z])([a-z][a-z-]{2,})\\s+\\d+(?:\\.\\d+)?\\s*' + UNIT + '(?![a-z])', 'g'), false);
    addUnknown(new RegExp('(?<![a-z])([a-z][a-z-]{2,})\\s+' + AFTER_FORM + '(?![a-z])', 'g'), false);
    addUnknown(/\bapply\s+([a-z][a-z-]{2,})/g, true);
    // Pull a preceding "tab"/"syrup" into the mention so splitting keeps it with its drug.
    out.forEach((o) => {
      const before = lower.slice(0, o.start);
      const fm = before.match(new RegExp(FORM + '\\s+$'));
      if (fm) o.start -= fm[0].length;
    });
    return out.sort((a, b) => a.start - b.start);
  }

  function splitSentences(text) {
    const cleaned = String(text || '')
      .replace(/\b(tabs?|caps?|syp|syr|inj|dr)\./gi, '$1')   // "Tab. Paracetamol" is not a sentence end
      .replace(/\bp\.\s?c\.?(?=\s|$)/gi, 'pc').replace(/\ba\.\s?c\.?(?=\s|$)/gi, 'ac')
      .replace(/\bh\.\s?s\.?(?=\s|$)/gi, 'hs').replace(/\bs\.\s?o\.\s?s\.?/gi, 'sos')
      .replace(/(\d)\.(?=\s|$)/g, '$1 .')                    // "for 5 days." still ends a sentence
      .replace(/\r/g, '');
    return cleaned.split(/(?:[.!?;।]+(?=\s|$))|\n+/).map((s) => s.trim()).filter(Boolean);
  }

  // ---------- Attribute extraction ----------
  const RX = {
    pattern: /(?<![\d.])([012½])\s*-\s*([012½])\s*-\s*([012½])(?![\d.])/,
    morning: /\b(morning|mornings|subah|subha|breakfast|nashta|nashte)\b/,
    afternoon: /\b(afternoon|noon|lunch|dopahar|dopehar|dopaher)\b/,
    night: /\b(night|nights|bedtime|bed time|sleeping|raat|rat ko|evening|shaam|sham|dinner|hs)\b/,
    asNeeded: /\b(sos|s\.o\.s|as needed|when needed|if needed|if required|when required|as required|prn|zarurat|zaroorat|only if|if fever|if pain|when fever|when pain|after (?:every|each) loose (?:motion|stool)s?)\b/,
    weekly: /\b(?:(once|twice|thrice|\d+ times?) (?:a|per|in a|every) week|weekly|every week|every (monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/,
    alternate: /\b(alternate days?|every other day|on alternate days)\b/,
    looseMotion: /\bafter (?:every|each) loose (?:motion|stool)s?\b/,
    foodNone: /\b(with or without food|irrespective of food|independent of food|any time of day)\b/,
    foodBefore: /\b(before (?:food|foods|meals?|eating|breakfast|lunch|dinner)|empty stomach|ac|khali pet|khaali pet|(?:khane|khaane|khana|khaana) (?:se |ke )?(?:pehle|pahle|pehele|pahele))\b/,
    foodAfter: /\b(after (?:food|foods|meals?|eating|breakfast|lunch|dinner)|pc|(?:khane|khaane|khana|khaana)(?: khane)? (?:ke )?(?:baad|bad))\b/,
    followUp: /\b(follow[\s-]?up|review|come back|revisit|report back|see me|dobara|wapas aana|wapas aaye|next visit)\b/,
    // Also "1 tablet to be taken ..." — a dose quantity with no drug name refers to the previous medicine.
    continuation: new RegExp('^(?:\\d+(?:\\.\\d+)? ?' + FORM + '\\b|take|takes|give|use|have|to be taken|it|this|continue|continue it|lena|lein|le lo|lo|dena|khaye|khayein)\\b'),
  };

  function extractCount(s) {
    const h = s.match(/\b(?:every|each|har) (\d+) ?(?:hours?|hrs?|ghante)\b|\b(\d+) ?(?:th )?(?:hourly|hrly)\b/);
    if (h) {
      const n = parseInt(h[1] || h[2], 10);
      if (n > 0 && 24 % n === 0) return 24 / n;
    }
    if (/\b(4|four) (?:times|baar|bar)\b|\b(qid|qds)\b/.test(s)) return 4;
    if (/\bthrice\b|\b3 ?(?:times|time|baar|bar)\b|\b(tds|tid)\b/.test(s)) return 3;
    if (/\btwice\b|\b2 ?(?:times|time|baar|bar)\b|\b(bd|bid)\b/.test(s)) return 2;
    if (/\bonce\b|\b1 ?(?:times|time|baar|bar)\b|\bod\b/.test(s)) return 1;
    const m = s.match(/\b(\d+) ?(?:times|baar|bar)\b/);
    if (m) return parseInt(m[1], 10);
    if (/\b(daily|every day|everyday|roz|rozana|har din)\b/.test(s)) return 1;
    return null;
  }

  function extractDays(s) {
    let m;
    if (/\b\d+ ?(?:to|or|-) ?\d+ ?(?:days?|din|weeks?|months?)\b/.test(s)) return null;   // a range: the doctor picks
    if ((m = s.match(/\b(\d+) ?(?:days?|din|dino|dinon)\b/))) return parseInt(m[1], 10);
    if ((m = s.match(/\b(\d+) ?\/ ?7\b/))) return parseInt(m[1], 10);          // "5/7" = 5 days
    if ((m = s.match(/\b(\d+) ?\/ ?52\b/))) return parseInt(m[1], 10) * 7;     // "2/52" = 2 weeks
    if ((m = s.match(/\b(\d+) ?(?:weeks?|hafta|hafte|haftey)\b/))) return parseInt(m[1], 10) * 7;
    if (/\b(?:a|one) (?:week|hafta|hafte)\b/.test(s)) return 7;
    if ((m = s.match(/\b(\d+) ?(?:months?|mahina|mahine)\b/))) return parseInt(m[1], 10) * 30;
    if (/\ba (?:month|mahina)\b/.test(s)) return 30;
    return null;
  }

  function extractFood(s) {
    if (RX.foodNone.test(s)) return 'none';
    const before = RX.foodBefore.test(s), after = RX.foodAfter.test(s);
    if (before && after) return '';            // contradictory — leave for the doctor
    return before ? 'before' : after ? 'after' : '';
  }

  /** Read frequency, food, days from a normalised segment. Strength is handled by the caller. */
  function extractAttributes(s) {
    const slots = { morning: false, afternoon: false, night: false };
    const asNeeded = RX.asNeeded.test(s);
    // Weekly or alternate-day schedules are NOT a daily count: keep them as words for the doctor to check.
    let instructions = '';
    const wk = s.match(RX.weekly);
    if (wk) {
      if (wk[2]) instructions = 'Every ' + wk[2].charAt(0).toUpperCase() + wk[2].slice(1);
      else if (wk[1]) instructions = ({ once: 'Once', twice: 'Twice', thrice: 'Three times' }[wk[1]] || wk[1].replace(/ times?/, ' times')) + ' a week';
      else instructions = 'Once a week';
    } else if (RX.alternate.test(s)) instructions = 'On alternate days';
    else if (/\b(single dose|stat|one time only|once only|just once)\b/.test(s)) instructions = 'Single dose';
    const lm = s.match(RX.looseMotion);
    if (lm) instructions = instructions ? instructions + '; ' + lm[0] : lm[0].charAt(0).toUpperCase() + lm[0].slice(1);
    let freqCount = instructions && !lm ? null : extractCount(s);
    const pm = s.match(RX.pattern);
    let explicit = false;
    let patternAmounts = null;
    if (pm) {
      slots.morning = pm[1] !== '0'; slots.afternoon = pm[2] !== '0'; slots.night = pm[3] !== '0';
      explicit = true;
      patternAmounts = [pm[1], pm[2], pm[3]].filter((v) => v !== '0');
      if (freqCount == null) freqCount = patternAmounts.length;
    } else {
      slots.morning = RX.morning.test(s); slots.afternoon = RX.afternoon.test(s); slots.night = RX.night.test(s);
      explicit = slots.morning || slots.afternoon || slots.night;
    }
    // "SOS, maximum 3 times a day" is a limit, not a schedule: never tick times for it.
    if (!explicit && !asNeeded && !instructions) {
      // Standard Indian prescribing convention: BD = morning + night, TDS = morning + afternoon + night.
      // "Once a day" does NOT say when, so no slot is chosen — the doctor must pick.
      if (freqCount === 2) { slots.morning = true; slots.night = true; }
      if (freqCount === 3) { slots.morning = slots.afternoon = slots.night = true; }
    }
    return {
      timesPerDay: slots,
      patternAmounts,
      freqCount,
      asNeeded,
      instructions,
      foodRelation: extractFood(s),
      days: instructions === 'Single dose' && extractDays(s) == null ? 1 : extractDays(s),
    };
  }

  /** A strength, a tablet count, a 1-0-1 pattern, or a frequency with a duration: this is a medicine line. */
  function looksLikeDosing(s) {
    if (new RegExp('\\d+(?:\\.\\d+)?\\s*(?:milligrams?|mgs|mg|micrograms?|mcg|iu)(?![a-z])').test(s)) return true;
    if (new RegExp('(?:^|\\s)' + FORM + '(?![a-z])').test(s) || RX.pattern.test(s)) return true;
    return extractCount(s) != null && extractDays(s) != null && !/\b(drink|water|walk|exercise|rest|steam|gargle|eat)\b/.test(s);
  }

  const hasAttributes = (a) => a.freqCount != null || a.days != null || a.foodRelation !== '' ||
    a.timesPerDay.morning || a.timesPerDay.afternoon || a.timesPerDay.night || a.asNeeded || !!a.instructions;

  /** How much to take each time: "2 tablets", "½ tablet", "2 puffs", "5 ml". '' when not said. */
  function extractDose(s, strengthUnit) {
    const m = s.match(/(?:^|\s)(\d+(?:\.\d+)?|half|1\/2|½)\s*(tablets?|tabs?|capsules?|caps?|puffs?|drops?|sachets?|teaspoons?|tsp|spoons?)\b/);
    if (m) {
      const half = /^(half|1\/2|½)$/.test(m[1]);
      const n = half ? 0.5 : parseFloat(m[1]);
      let unit = m[2].replace(/s$/, '');
      unit = { tab: 'tablet', cap: 'capsule', tsp: 'teaspoon', spoon: 'teaspoon' }[unit] || unit;
      return (half ? '½' : String(n)) + ' ' + unit + (n > 1 ? 's' : '');
    }
    if (strengthUnit && strengthUnit !== 'ml') {
      const ml = s.match(/(?:^|\s)(\d+(?:\.\d+)?)\s*(?:ml|millilit(?:re|er)s?)\b/);
      if (ml) return ml[1] + ' ml';
    }
    return '';
  }

  let idCounter = 0;
  function makeCard(segment, mention) {
    const lower = segment.toLowerCase();
    const s = normalize(segment);
    const attrs = extractAttributes(s);
    let strength = '', assumedStrength = '', countDose = '';
    // A strength is a number + mass/IU unit. "5 ml" only counts as strength when nothing else does (syrups).
    const sm = s.match(new RegExp('(\\d+(?:\\.\\d+)?)\\s*(' + UNIT + ')(?![a-z])'));
    if (sm) strength = sm[1] + ' ' + canonUnit(sm[2]);
    if (sm && canonUnit(sm[2]) === 'ml') {
      const mass = s.match(new RegExp('(\\d+(?:\\.\\d+)?)\\s*((?:milligrams?|mgs|mg|micrograms?|mcg|µg|ug|grams?|gm|g|international units?|iu|units?))(?![a-z])'));
      if (mass) strength = mass[1] + ' ' + canonUnit(mass[2]);
    }
    if (!sm && mention) {
      // A bare number right after the drug ("Dolo 650", "Pan 40").
      const after = normalize(lower.slice(mention.end));
      const bm = after.match(/^\s*(\d+(?:\.\d+)?)(?!\s*(?:-\s*\d|\/|days?|din|times?|baar|bar|weeks?|hours?|hrs?|hourly|tablets?|tabs?|capsules?|caps?|puffs?|drops?|sachets?|ml|teaspoons?|tsp|spoons?|litres?|liters?))/);
      // "Montair LC one at night": a small number followed by a time word is how many, not a strength.
      const spokenCount = /^\s*(one|two|half|ek|do)\b/.test(lower.slice(mention.end)) || (mention.drug && mention.drug.needsStrength === false);
      const isCount = bm && spokenCount && parseFloat(bm[1]) <= 4 && new RegExp('^\\s*' + bm[1].replace('.', '\\.') +
        '\\s+(?:at|in|every|each|daily|od|bd|bid|tds|tid|qid|hs|sos|morning|afternoon|night|twice|once|thrice|after|before|subah|raat)\\b').test(after);
      if (isCount) {
        const form = /\b(tab|tabs|tablet|tablets)\b/.test(lower) ? 'tablet' : /\b(cap|caps|capsule|capsules)\b/.test(lower) ? 'capsule' : '';
        if (form) countDose = bm[1] + ' ' + form + (parseFloat(bm[1]) > 1 ? 's' : '');
      } else if (bm) {
        const num = parseFloat(bm[1]);
        const d = mention.drug;
        // For drugs dosed in mg, a bare number within the usual range is read as mg, and flagged amber.
        if (d && d.maxMg && d.maxMg >= 1 && num > 0 && num <= d.maxMg) { strength = bm[1] + ' mg'; assumedStrength = strength; }
        else strength = bm[1];
      }
    }
    const dose = extractDose(s, (strength.split(' ')[1] || '')) || countDose;
    const checks = [];
    const masses = s.match(new RegExp('\\d+(?:\\.\\d+)?\\s*(?:milligrams?|mgs|mg|micrograms?|mcg|grams?|gm|g|iu)(?![a-z])', 'g')) || [];
    const durations = s.match(/\b\d+ ?(?:days?|din|weeks?|hafta|months?|mahina)\b|\b\d+ ?\/ ?(?:7|52)\b/g) || [];
    const range = s.match(/\b\d+ ?(?:to|or|-) ?\d+ ?(?:days?|din|weeks?|months?)\b/);
    if (range) checks.push('A range was said ("' + range[0] + '"). Type the exact number of days');
    else if (new Set(masses.map((x) => x.replace(/\s/g, ''))).size > 1 || new Set(durations).size > 1 || /\bthen\b/.test(s) && (masses.length > 1 || durations.length > 1)) {
      checks.push('This line has more than one dose or duration. Split it into separate medicines');
    }
    // "1 tablet in the morning and 2 at night", "1-0-2": different amounts can't be one Dose.
    let doseOut = dose;
    const timed = [...s.matchAll(/(?:^|\s)(\d+(?:\.\d+)?|half|½)\s+(?:tablets?|tabs?|capsules?|caps?|puffs?|drops?|ml\s+)?\s*(?:in the|at|before|after|every)\s+(?:morning|afternoon|noon|night|bedtime|breakfast|lunch|dinner|evening)\b/g)]
      .map((m) => (m[1] === 'half' ? '½' : m[1]));
    const amounts = (attrs.patternAmounts || []).concat(timed);
    if (new Set(amounts).size > 1) {
      checks.push('Different amounts at different times. Put them in "Other instructions", e.g. "1 in the morning, 2 at night"');
      doseOut = '';
    } else if (!dose && attrs.patternAmounts && attrs.patternAmounts.length && attrs.patternAmounts[0] !== '1') {
      const a = attrs.patternAmounts[0];
      const form = /\b(cap|caps|capsule|capsules)\b/.test(lower) ? 'capsule' : 'tablet';
      doseOut = a + ' ' + form + (a === '2' ? 's' : '');                // "2-0-2" -> 2 tablets, "½-0-½" -> ½ tablet
    }
    const noStrengthForm = NO_STRENGTH_FORM.test(s);
    let instructions = attrs.instructions;
    const ap = s.match(/\bapply\b(?:[^,.]*?\b(?:on|to|over)\s+(?:the\s+)?((?:affected (?:area|part)|wound|rash|skin|face|lesions?|scalp|eyes?|ears?)[a-z ]{0,20}?))?(?=\s+(?:once|twice|thrice|\d|daily|every|for|at|in|morning|night|after|before)\b|$|,)/);
    if (ap) instructions = (instructions ? instructions + '; ' : '') + (ap[1] ? 'Apply on the ' + ap[1].trim() : 'Apply');
    let drug = '', variant = '';
    if (mention && mention.drug) {
      const vm = lower.slice(mention.end).match(VARIANT);
      if (vm) variant = vm[1].toUpperCase();
      drug = displayName(mention.drug, mention.alias, variant);
    } else if (mention) drug = mention.raw.charAt(0).toUpperCase() + mention.raw.slice(1);
    if (variant) checks.push('"' + variant + '" after the brand usually means a different product. Check the exact medicine and strength');
    return {
      id: 'm' + (++idCounter) + Math.random().toString(36).slice(2, 6),
      drug,
      strength,
      assumedStrength,
      dose: doseOut,
      instructions,
      noStrengthForm,
      checks,
      timesPerDay: attrs.timesPerDay,
      freqCount: attrs.freqCount,
      asNeeded: attrs.asNeeded,
      foodRelation: attrs.foodRelation,
      days: attrs.days == null ? '' : attrs.days,
      source: segment.trim(),
      confirmed: false,
    };
  }

  /** Fill only EMPTY fields of a card from a follow-on sentence ("Take it twice a day for 5 days"). */
  function mergeInto(card, segment) {
    const a = extractAttributes(normalize(segment));
    const anySlot = card.timesPerDay.morning || card.timesPerDay.afternoon || card.timesPerDay.night;
    if (!anySlot) card.timesPerDay = a.timesPerDay;
    if (card.freqCount == null) card.freqCount = a.freqCount;
    if (!card.asNeeded) card.asNeeded = a.asNeeded;
    if (!card.foodRelation) card.foodRelation = a.foodRelation;
    if (!card.instructions) card.instructions = a.instructions;
    if (!card.dose) card.dose = extractDose(normalize(segment), (card.strength.split(' ')[1] || ''));
    if (card.days === '' && a.days != null) card.days = a.days;
    card.source += ' ' + segment.trim();
  }

  function isTooShort(text) {
    const t = String(text || '').trim();
    return t.length < 8 || t.split(/\s+/).length < 2;
  }

  /** Speech-to-text sometimes splits a drug name: "Para cetamol", "Azi thromycin". Join it back. */
  const ALIAS_SET = new Set(ALIASES.map((a) => a.alias));
  function joinSplitNames(text) {
    return text.replace(/\b([A-Za-z]{2,})\s+([A-Za-z]{2,})\b/g, (m, a, b) => {
      const joined = (a + b).toLowerCase();
      if (ALIAS_SET.has(a.toLowerCase()) || ALIAS_SET.has(b.toLowerCase()) || STOP.has(a.toLowerCase()) || STOP.has(b.toLowerCase())) return m;
      if (joined.length >= 6 && ALIAS_SET.has(joined)) return a + b.toLowerCase();
      if (joined.length >= 8 && ALIASES.some(({ alias }) => alias.length >= 8 && !alias.includes(' ') && levenshtein(joined, alias) <= 1)) return a + b.toLowerCase();
      return m;
    });
  }

  // Words that start general advice rather than a medicine instruction.
  const ADVICE_START = /(?:^|[\s,;])(drink|avoid|take rest|take proper rest|rest|gargles?|steam|eat|do not|don't|dont|sleep|walk|exercise|keep|no (?:cold|oily|spicy|fried|outside)|stay|apply ice|use (?:warm|cold))\b/i;
  const DOSING_WORDS = /\b(\d+ ?(?:times?|days?|weeks?|months?|mg|mcg|ml|iu)|once|twice|thrice|daily|morning|afternoon|night|bedtime|sos|when needed|if needed|before food|after food|every|od|bd|tds|hs)\b/;
  /** Cut advice off the end of a medicine line, but only if the line is complete without it. */
  function splitAdvice(segment, nameEnd) {
    const rest = segment.slice(nameEnd);
    const m = rest.match(ADVICE_START);
    if (!m) return null;
    const cut = nameEnd + m.index + m[0].search(/[a-z]/i);
    const head = segment.slice(0, cut).replace(/[\s,;]*(?:and)?[\s,;]*$/i, '');
    const tail = segment.slice(cut).trim();
    if (!hasAttributes(extractAttributes(normalize(head)))) return null;      // the medicine needs the rest
    if (DOSING_WORDS.test(normalize(tail))) return null;                        // the tail still says how to take it
    return { head, tail: tail.charAt(0).toUpperCase() + tail.slice(1) };
  }

  /** Main entry: dictated text -> { medicines, notes, followUp, tooShort }. */
  function parse(text) {
    const result = { medicines: [], notes: '', followUp: '', tooShort: isTooShort(text) };
    if (result.tooShort) return result;
    text = joinSplitNames(String(text));
    const notes = [], follow = [];
    let lastWasMedicine = false;

    splitSentences(text).forEach((sentence) => {
      const lower = sentence.toLowerCase();
      const mentions = findMentions(lower);
      if (mentions.length === 0) {
        const s = normalize(sentence);
        const last = result.medicines[result.medicines.length - 1];
        if (RX.followUp.test(s)) follow.push(sentence);
        else if (lastWasMedicine && last && RX.continuation.test(s) && hasAttributes(extractAttributes(s))) mergeInto(last, sentence);
        else if (looksLikeDosing(s)) {
          // Sounds like a medicine but no name was recognised: make a card so it can't be lost in the notes.
          result.medicines.push(makeCard(sentence, null));
          lastWasMedicine = true;
        } else { notes.push(sentence); lastWasMedicine = false; }
        return;
      }
      // No punctuation (speech-to-text): "... for 5 days review after 5 days". Cut the follow-up off the medicine.
      let body = sentence;
      const fu = normalize(sentence).search(RX.followUp) >= 0 ? sentence.toLowerCase().search(RX.followUp) : -1;
      if (fu > mentions[mentions.length - 1].end) { follow.push(sentence.slice(fu).trim()); body = sentence.slice(0, fu); }
      const firstCard = result.medicines.length;
      mentions.forEach((m, i) => {
        const start = i === 0 ? 0 : m.start;
        const end = i + 1 < mentions.length ? mentions[i + 1].start : body.length;
        const raw = body.slice(start, end);
        // Drop a leading "Rx:" / "1)" and a trailing "2)" of a numbered list, keeping offsets right.
        const pre = raw.match(/^\s*(?:rx\s*:?\s*)?(?:\d+\s*[).]\s*)?/i)[0].length;
        let segment = raw.slice(pre).replace(/\s*(?:\d+\s*[).]|,|and|then|aur|plus)\s*$/i, '');
        const shift = start + pre;
        // "... at night for 5 days drink plenty of water": advice after a complete medicine line goes to Notes.
        const adv = splitAdvice(segment, m.end - shift);
        if (adv) { segment = adv.head; notes.push(adv.tail); }
        result.medicines.push(makeCard(segment, { ...m, start: m.start - shift, end: m.end - shift }));
      });
      // "Ibuprofen 400 and paracetamol 500, both twice a day for 3 days": share the "both" clause.
      const both = body.toLowerCase().match(/\b(both|all of them|all three|all 3|dono|teeno|teenon)\b.*$/);
      if (both) result.medicines.slice(firstCard).forEach((c) => {
        if (!c.source.toLowerCase().includes(both[0].trim())) { const src = c.source; mergeInto(c, both[0]); c.source = src + ' (' + both[0].trim() + ')'; }
      });
      lastWasMedicine = true;
    });

    result.notes = notes.join('. ').replace(/\.\./g, '.');
    result.followUp = follow.join('. ');
    return result;
  }

  // ---------- Validation ----------
  /**
   * Returns a list of issues for one card. level "error" blocks Send until the doctor
   * fixes it or ticks "Confirm"; level "warn" is shown but does not block.
   */
  function validate(card) {
    const issues = [];
    const err = (field, msg) => issues.push({ field, level: 'error', msg });
    const warn = (field, msg) => issues.push({ field, level: 'warn', msg });
    const name = String(card.drug || '').trim();
    const drug = findDrug(name);

    if (!name) err('drug', 'Drug name missing');
    else if (!drug) {
      const s = suggestDrug(name);
      err('drug', 'Please check: "' + name + '" is not in the known drug list' + (s ? '. Did you mean ' + s + '?' : ''));
    }

    const strengthText = String(card.strength || '').trim();
    const st = parseStrength(strengthText);
    // Inhalers, drops and sachets are usually prescribed by puffs/drops/sachets, not by strength.
    const countedForm = /\b(puffs?|drops?|sachets?)\b/.test(String(card.dose || '')) || !!card.noStrengthForm;
    if (!strengthText) {
      if ((!drug || drug.needsStrength !== false) && !countedForm) err('strength', 'Strength missing');
    } else if (!st) err('strength', 'Strength not understood. Use a form like "500 mg"');
    else if (!st.unit) err('strength', 'Unit missing. Is it ' + st.num + ' ' + ((drug && drug.unit) || 'mg') + '?');
    else if (card.assumedStrength && strengthText === card.assumedStrength) warn('strength', 'Unit not said, so mg was assumed. Please check');
    else if (drug && drug.maxMg && st.mg != null && st.mg > drug.maxMg) {
      err('strength', 'Unusual dose: ' + strengthText + ' is above the usual ' + drug.maxMg + ' mg per dose for ' + drug.name);
    }

    const t = card.timesPerDay || {};
    const n = (t.morning ? 1 : 0) + (t.afternoon ? 1 : 0) + (t.night ? 1 : 0);
    const hasSchedule = !!String(card.instructions || '').trim();
    if (!card.asNeeded && !(n === 0 && hasSchedule)) {
      if (n === 0) {
        if (card.freqCount === 1) err('timesPerDay', 'Once a day: pick morning, afternoon or night');
        else if (card.freqCount > 3) err('timesPerDay', card.freqCount + ' times a day cannot be shown as morning/afternoon/night. Please check');
        else err('timesPerDay', 'How often? Not stated');
      } else if (card.freqCount && card.freqCount !== n) {
        err('timesPerDay', 'Dictation said ' + card.freqCount + ' times a day but ' + n + ' time(s) are ticked');
      }
    }

    const daysText = String(card.days == null ? '' : card.days).trim();
    if (!daysText) { if (!card.asNeeded) err('days', 'Duration missing'); }
    else if (!/^\d+$/.test(daysText) || +daysText < 1) err('days', 'Days must be a whole number');
    else if (+daysText > 365) err('days', 'Unusual duration: ' + daysText + ' days');

    (card.checks || []).forEach((msg) => err(/dose or duration|range/.test(msg) ? 'days' : /amounts/.test(msg) ? 'dose' : 'drug', msg));
    if (!card.foodRelation && !card.noStrengthForm) warn('foodRelation', 'Food timing not stated');   // not for drops, creams, inhalers
    return issues;
  }

  const isBlocked = (card) => !card.confirmed && validate(card).some((i) => i.level === 'error');

  return { DRUGS, parse, validate, isBlocked, normalize, findDrug, suggestDrug, parseStrength, isTooShort, canonUnit };
});
