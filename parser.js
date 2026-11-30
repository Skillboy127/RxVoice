/*
 * Rx Voice — rule-based prescription parser. No AI, no network.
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
    { name: 'Paracetamol', aliases: ['paracetamol', 'paracetamole', 'acetaminophen', 'pcm', 'dolo', 'crocin', 'calpol'], maxMg: 1000 },
    { name: 'Ibuprofen', aliases: ['ibuprofen', 'brufen'], maxMg: 800 },
    { name: 'Diclofenac', aliases: ['diclofenac', 'voveran'], maxMg: 100 },
    { name: 'Aceclofenac', aliases: ['aceclofenac'], maxMg: 200 },
    { name: 'Aspirin', aliases: ['aspirin', 'ecosprin'], maxMg: 1000 },
    { name: 'Azithromycin', aliases: ['azithromycin', 'azee', 'azithral'], maxMg: 500 },
    { name: 'Amoxicillin + Clavulanate', aliases: ['amoxicillin clavulanate', 'amoxicillin and clavulanate', 'amoxyclav', 'co-amoxiclav', 'augmentin'], maxMg: 1000 },
    { name: 'Amoxicillin', aliases: ['amoxicillin', 'amoxycillin', 'amoxil'], maxMg: 1000 },
    { name: 'Cefixime', aliases: ['cefixime', 'taxim-o'], maxMg: 400 },
    { name: 'Cefuroxime', aliases: ['cefuroxime'], maxMg: 500 },
    { name: 'Ciprofloxacin', aliases: ['ciprofloxacin', 'cipro'], maxMg: 750 },
    { name: 'Ofloxacin', aliases: ['ofloxacin'], maxMg: 400 },
    { name: 'Levofloxacin', aliases: ['levofloxacin'], maxMg: 750 },
    { name: 'Doxycycline', aliases: ['doxycycline'], maxMg: 200 },
    { name: 'Metronidazole', aliases: ['metronidazole', 'flagyl'], maxMg: 800 },
    { name: 'Albendazole', aliases: ['albendazole'], maxMg: 400 },
    { name: 'Cetirizine', aliases: ['cetirizine', 'cetrizine'], maxMg: 10 },
    { name: 'Levocetirizine', aliases: ['levocetirizine', 'levocetrizine'], maxMg: 5 },
    { name: 'Fexofenadine', aliases: ['fexofenadine', 'allegra'], maxMg: 180 },
    { name: 'Loratadine', aliases: ['loratadine'], maxMg: 10 },
    { name: 'Montelukast', aliases: ['montelukast', 'montair'], maxMg: 10 },
    { name: 'Pantoprazole', aliases: ['pantoprazole', 'pantop'], maxMg: 40 },
    { name: 'Omeprazole', aliases: ['omeprazole'], maxMg: 40 },
    { name: 'Rabeprazole', aliases: ['rabeprazole'], maxMg: 40 },
    { name: 'Esomeprazole', aliases: ['esomeprazole'], maxMg: 40 },
    { name: 'Famotidine', aliases: ['famotidine'], maxMg: 40 },
    { name: 'Domperidone', aliases: ['domperidone'], maxMg: 20 },
    { name: 'Ondansetron', aliases: ['ondansetron', 'ondem'], maxMg: 8 },
    { name: 'Dicyclomine', aliases: ['dicyclomine'], maxMg: 20 },
    { name: 'Loperamide', aliases: ['loperamide'], maxMg: 4 },
    { name: 'Metformin', aliases: ['metformin', 'glycomet'], maxMg: 1000 },
    { name: 'Glimepiride', aliases: ['glimepiride'], maxMg: 8 },
    { name: 'Amlodipine', aliases: ['amlodipine'], maxMg: 10 },
    { name: 'Telmisartan', aliases: ['telmisartan'], maxMg: 80 },
    { name: 'Losartan', aliases: ['losartan'], maxMg: 100 },
    { name: 'Atenolol', aliases: ['atenolol'], maxMg: 100 },
    { name: 'Metoprolol', aliases: ['metoprolol'], maxMg: 200 },
    { name: 'Atorvastatin', aliases: ['atorvastatin'], maxMg: 80 },
    { name: 'Rosuvastatin', aliases: ['rosuvastatin'], maxMg: 40 },
    { name: 'Levothyroxine', aliases: ['levothyroxine', 'thyroxine', 'thyronorm'], maxMg: 0.3 },
    { name: 'Prednisolone', aliases: ['prednisolone'], maxMg: 60 },
    { name: 'Salbutamol', aliases: ['salbutamol', 'asthalin'], maxMg: 8 },
    { name: 'Ambroxol', aliases: ['ambroxol'], maxMg: 75 },
    { name: 'Folic acid', aliases: ['folic acid'], maxMg: 5 },
    { name: 'ORS', aliases: ['ors', 'oral rehydration salts', 'oral rehydration solution', 'electral'], maxMg: null, needsStrength: false },
    { name: 'Vitamin D3', aliases: ['vitamin d3', 'vitamin d', 'cholecalciferol'], maxMg: null },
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
  const UNIT = '(?:mg|mcg|µg|ug|gm|g|grams?|ml|iu|units?)';
  const STOP = new Set(('take takes taking give use have the a an of and then also start continue with after before for ' +
    'dose each every daily morning night afternoon twice once thrice times time days day week weeks din baar bar subah ' +
    'shaam raat khane khana khaane one two three four five tablet tablets tab capsule syrup is it this that to in at ' +
    'mein me please only sos if when same vitamin plus drink water milk about around upto total max maximum').split(' '));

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
  function normalize(text) {
    return String(text || '').toLowerCase()
      .replace(EN_SEQ_RE, (m) => String(wordsToNumber(m)))
      .replace(HI_RE, (m) => String(HI_NUM[m]))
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
  function displayName(drug, alias) {
    const generic = drug.name.toLowerCase();
    const isBrand = alias.length > 3 && levenshtein(alias, generic) > 3 && alias !== drug.aliases[0];
    return isBrand ? drug.name + ' (' + alias.charAt(0).toUpperCase() + alias.slice(1) + ')' : drug.name;
  }

  // ---------- Strength ----------
  /** "500 mg" -> {num:500, unit:'mg', mg:500}. "650" -> {num:650, unit:''}. Junk -> null. */
  function parseStrength(str) {
    const s = normalize(str);
    if (!s) return null;
    const m = s.match(new RegExp('^(\\d+(?:\\.\\d+)?)\\s*(' + UNIT + ')?(?:\\s*(?:/|per)\\s*\\d*\\s*' + UNIT + ')?$'));
    if (!m) return null;
    const num = parseFloat(m[1]);
    let unit = (m[2] || '').replace(/^grams?$|^gm$/, 'g').replace(/^(µg|ug)$/, 'mcg').replace(/^units?$/, 'iu');
    let mg = null;
    if (unit === 'mg') mg = num;
    else if (unit === 'g') mg = num * 1000;
    else if (unit === 'mcg') mg = num / 1000;
    return { num, unit, mg };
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
      .replace(/\r/g, '');
    return cleaned.split(/(?:[.!?;।]+(?=\s|$))|\n+/).map((s) => s.trim()).filter(Boolean);
  }

  // ---------- Attribute extraction ----------
  const RX = {
    pattern: /\b([01])\s*-\s*([01])\s*-\s*([01])\b/,
    morning: /\b(morning|mornings|subah|subha|breakfast|nashta|nashte)\b/,
    afternoon: /\b(afternoon|noon|lunch|dopahar|dopehar|dopaher)\b/,
    night: /\b(night|nights|bedtime|bed time|sleeping|raat|rat ko|evening|shaam|sham|dinner)\b/,
    asNeeded: /\b(sos|s\.o\.s|as needed|when needed|if needed|if required|when required|as required|prn|zarurat|zaroorat|only if|if fever|if pain|when fever|when pain)\b/,
    foodNone: /\b(with or without food|irrespective of food|independent of food|any time of day)\b/,
    foodBefore: /\b(before (?:food|foods|meals?|eating|breakfast|lunch|dinner)|empty stomach|khali pet|khaali pet|(?:khane|khaane|khana|khaana) (?:se |ke )?(?:pehle|pahle|pehele|pahele))\b/,
    foodAfter: /\b(after (?:food|foods|meals?|eating|breakfast|lunch|dinner)|(?:khane|khaane|khana|khaana)(?: khane)? (?:ke )?(?:baad|bad))\b/,
    followUp: /\b(follow[\s-]?up|review|come back|revisit|report back|see me|dobara|wapas aana|wapas aaye|next visit)\b/,
    // Also "1 tablet to be taken ..." — a dose quantity with no drug name refers to the previous medicine.
    continuation: new RegExp('^(?:\\d+(?:\\.\\d+)? ?' + FORM + '\\b|take|takes|give|use|have|to be taken|it|this|lena|lein|le lo|lo|dena|khaye|khayein)\\b'),
  };

  function extractCount(s) {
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
    if ((m = s.match(/\b(\d+) ?(?:days?|din|dino|dinon)\b/))) return parseInt(m[1], 10);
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
    let freqCount = extractCount(s);
    const pm = s.match(RX.pattern);
    let explicit = false;
    if (pm) {
      slots.morning = pm[1] === '1'; slots.afternoon = pm[2] === '1'; slots.night = pm[3] === '1';
      explicit = true;
      if (freqCount == null) freqCount = +pm[1] + +pm[2] + +pm[3];
    } else {
      slots.morning = RX.morning.test(s); slots.afternoon = RX.afternoon.test(s); slots.night = RX.night.test(s);
      explicit = slots.morning || slots.afternoon || slots.night;
    }
    if (!explicit) {
      // Standard Indian prescribing convention: BD = morning + night, TDS = morning + afternoon + night.
      // "Once a day" does NOT say when, so no slot is chosen — the doctor must pick.
      if (freqCount === 2) { slots.morning = true; slots.night = true; }
      if (freqCount === 3) { slots.morning = slots.afternoon = slots.night = true; }
    }
    return {
      timesPerDay: slots,
      freqCount,
      asNeeded: RX.asNeeded.test(s),
      foodRelation: extractFood(s),
      days: extractDays(s),
    };
  }

  const hasAttributes = (a) => a.freqCount != null || a.days != null || a.foodRelation !== '' ||
    a.timesPerDay.morning || a.timesPerDay.afternoon || a.timesPerDay.night || a.asNeeded;

  let idCounter = 0;
  function makeCard(segment, mention) {
    const lower = segment.toLowerCase();
    const s = normalize(segment);
    const attrs = extractAttributes(s);
    let strength = '';
    const sm = s.match(new RegExp('(\\d+(?:\\.\\d+)?)\\s*(' + UNIT + ')(?![a-z])'));
    if (sm) strength = sm[1] + ' ' + sm[2];
    else if (mention) {
      // A bare number right after the drug ("Dolo 650") is kept WITHOUT inventing a unit.
      const after = normalize(lower.slice(mention.end));
      const bm = after.match(/^(\d+(?:\.\d+)?)(?!\s*(?:-|days?|din|times?|baar|bar|weeks?|\d))/);
      if (bm) strength = bm[1];
    }
    let drug = '';
    if (mention && mention.drug) drug = displayName(mention.drug, mention.alias);
    else if (mention) drug = mention.raw.charAt(0).toUpperCase() + mention.raw.slice(1);
    return {
      id: 'm' + (++idCounter) + Math.random().toString(36).slice(2, 6),
      drug,
      strength,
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
    if (card.days === '' && a.days != null) card.days = a.days;
    card.source += ' ' + segment.trim();
  }

  function isTooShort(text) {
    const t = String(text || '').trim();
    return t.length < 8 || t.split(/\s+/).length < 2;
  }

  /** Main entry: dictated text -> { medicines, notes, followUp, tooShort }. */
  function parse(text) {
    const result = { medicines: [], notes: '', followUp: '', tooShort: isTooShort(text) };
    if (result.tooShort) return result;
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
        else { notes.push(sentence); lastWasMedicine = false; }
        return;
      }
      mentions.forEach((m, i) => {
        const start = i === 0 ? 0 : m.start;
        const end = i + 1 < mentions.length ? mentions[i + 1].start : sentence.length;
        const segment = sentence.slice(start, end).replace(/\s*(?:,|and|then|aur|plus)\s*$/i, '');
        // Shift mention offsets to be relative to this segment.
        result.medicines.push(makeCard(segment, { ...m, start: m.start - start, end: m.end - start }));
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
    if (!strengthText) {
      if (!drug || drug.needsStrength !== false) err('strength', 'Strength missing');
    } else if (!st) err('strength', 'Strength not understood. Use a form like "500 mg"');
    else if (!st.unit) err('strength', 'Unit missing. Is it ' + st.num + ' mg?');
    else if (drug && drug.maxMg && st.mg != null && st.mg > drug.maxMg) {
      err('strength', 'Unusual dose: ' + strengthText + ' is above the usual ' + drug.maxMg + ' mg per dose for ' + drug.name);
    }

    const t = card.timesPerDay || {};
    const n = (t.morning ? 1 : 0) + (t.afternoon ? 1 : 0) + (t.night ? 1 : 0);
    if (!card.asNeeded) {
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

    if (!card.foodRelation) warn('foodRelation', 'Food timing not stated');
    return issues;
  }

  const isBlocked = (card) => !card.confirmed && validate(card).some((i) => i.level === 'error');

  return { DRUGS, parse, validate, isBlocked, normalize, findDrug, suggestDrug, parseStrength, isTooShort };
});
