/* Rx Voice — patient page. Plain JS. Depends on window.RxTranslations. */
(function () {
  'use strict';
  const { LANGS, t } = window.RxTranslations;
  const $ = (id) => document.getElementById(id);
  const id = decodeURIComponent(location.pathname.split('/').filter(Boolean).pop() || '');
  // Line icons (static markup, no user data).
  const svg = (size, paths) => '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
  const SLOTS = [
    ['morning', svg(30, '<path d="M12 3v3M5 9l1.5 1.5M19 9l-1.5 1.5M2 17h20M7 17a5 5 0 0 1 10 0M8 21h8"/>')],
    ['afternoon', svg(30, '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>')],
    ['night', svg(30, '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>')],
  ];
  const LINE_ICONS = {
    freq: svg(26, '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>'),
    food: svg(26, '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/>'),
    days: svg(26, '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  };

  let rx = null, lang = null, voices = [];

  function show(which) {
    ['loading', 'loadError', 'chooser', 'rx'].forEach((k) => $(k).classList.toggle('hidden', k !== which));
  }

  // ---------- Loading (with a slow-connection message and retry) ----------
  async function load() {
    show('loading');
    $('loadingText').textContent = 'Loading your prescription…';
    const slow = setTimeout(() => { $('loadingText').textContent = 'Still loading… the connection seems slow.'; }, 4000);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25000);
    try {
      const res = await fetch('/api/prescriptions/' + encodeURIComponent(id), { signal: ctrl.signal });
      if (res.status === 404) {
        return fail('Prescription not found', 'This link may be mistyped or the prescription may have been removed. Please ask your doctor or clinic to send the link again.', false);
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      rx = await res.json();
      show('chooser');
    } catch (e) {
      fail('Could not load', e.name === 'AbortError'
        ? 'The connection is too slow right now. Please check your internet and try again.'
        : 'Something went wrong while loading. Please check your internet and try again.', true);
    } finally {
      clearTimeout(slow); clearTimeout(timer);
    }
  }

  function fail(title, text, canRetry) {
    $('loadErrorTitle').textContent = title;
    $('loadErrorText').textContent = text;
    $('retry').classList.toggle('hidden', !canRetry);
    show('loadError');
  }
  $('retry').addEventListener('click', load);

  // ---------- Rendering ----------
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  function slotCount(m) { return SLOTS.filter(([k]) => m.timesPerDay[k]).length; }

  function foodText(m) {
    return m.foodRelation === 'before' ? t(lang, 'beforeFood')
      : m.foodRelation === 'after' ? t(lang, 'afterFood')
      : m.foodRelation === 'none' ? t(lang, 'anyTimeFood') : t(lang, 'notStated');
  }
  function daysText(m) {
    if (m.days === '' || m.days == null) return t(lang, 'notStated');
    return +m.days === 1 ? t(lang, 'oneDay') : t(lang, 'days', { n: m.days });
  }
  function freqText(m) {
    if (m.asNeeded) return t(lang, 'onlyWhenNeeded');
    const n = slotCount(m);
    if (n === 0) return t(lang, 'notStated');
    return n === 1 ? t(lang, 'onceADay') : t(lang, 'timesADay', { n });
  }

  function line(icon, text) {
    const row = el('div', 'p-line');
    const ico = el('span', 'icon');
    ico.innerHTML = icon;
    row.append(ico, el('span', null, text));
    return row;
  }

  function noteCard(titleKey, text) {
    const card = el('div', 'card');
    card.append(el('h2', null, t(lang, titleKey)), el('span', 'orig-label', t(lang, 'doctorNoteOriginal')));
    const body = el('p', 'orig', text);
    body.setAttribute('dir', 'auto');
    card.append(body);
    return card;
  }

  function render() {
    document.documentElement.lang = lang;
    $('rxTitle').textContent = t(lang, 'yourPrescription');
    $('rxFor').textContent = rx.patientName ? t(lang, 'forPatient', { name: rx.patientName }) : '';
    document.querySelectorAll('#langSwitch [data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
    $('footer').textContent = t(lang, 'onlyWhatDoctorWrote');

    const meds = $('meds');
    meds.innerHTML = '';
    rx.medicines.forEach((m, i) => {
      const card = el('article', 'card p-med');
      card.append(el('div', 'num', t(lang, 'medicine', { n: i + 1 })));
      const drug = el('p', 'drug', m.drug);
      drug.lang = 'en';                                   // drug names always stay in English
      card.append(drug);
      if (m.strength) { const s = el('p', 'strength', m.strength); s.lang = 'en'; card.append(s); }

      const slots = el('div', 'p-slots');
      SLOTS.forEach(([key, icon]) => {
        const on = !!m.timesPerDay[key];
        const box = el('div', 'p-slot ' + (on ? 'on' : 'off'));
        const ico = el('span', 'icon');
        ico.innerHTML = icon;
        box.append(ico, el('span', null, t(lang, key)), el('span', 'mark', on ? '✓' : '✗'));
        box.setAttribute('aria-label', t(lang, key) + (on ? ' ✓' : ' ✗'));
        slots.append(box);
      });
      card.append(slots);
      card.append(line(LINE_ICONS.freq, freqText(m)));
      card.append(line(LINE_ICONS.food, foodText(m)));
      card.append(line(LINE_ICONS.days, daysText(m)));
      meds.append(card);
    });

    const extra = $('extra');
    extra.innerHTML = '';
    if (rx.notes) extra.append(noteCard('notes', rx.notes));
    if (rx.followUp) extra.append(noteCard('followUp', rx.followUp));
    setupAudio();
  }

  document.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => {
    lang = b.dataset.lang;
    render();
    show('rx');
    window.scrollTo(0, 0);
  }));

  // ---------- Audio (browser speechSynthesis) ----------
  const synth = window.speechSynthesis;
  function loadVoices() {
    return new Promise((resolve) => {
      if (!synth) return resolve([]);
      const now = synth.getVoices();
      if (now.length) return resolve(now);
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(synth.getVoices()); } };
      synth.addEventListener && synth.addEventListener('voiceschanged', finish, { once: true });
      setTimeout(finish, 1500);
    });
  }

  function voiceFor(code) {
    const want = LANGS[code].speechLang.toLowerCase();
    const norm = (v) => v.lang.replace('_', '-').toLowerCase();
    return voices.find((v) => norm(v) === want) || voices.find((v) => norm(v).split('-')[0] === code) || null;
  }

  async function setupAudio() {
    stopSpeech();
    const play = $('play'), msg = $('noAudio');
    play.classList.add('hidden'); msg.classList.add('hidden');
    if (!voices.length) voices = await loadVoices();
    const v = synth && voiceFor(lang);
    if (!v) {
      msg.textContent = t(lang, 'audioUnavailable');
      msg.classList.remove('hidden');
      return;
    }
    setPlayUI(false);
    play.classList.remove('hidden');
  }

  function speechLines() {
    const lines = [t(lang, 'yourPrescription') + '.'];
    rx.medicines.forEach((m, i) => {
      const when = SLOTS.filter(([k]) => m.timesPerDay[k]).map(([k]) => t(lang, k)).join(', ');
      lines.push(t(lang, 'medicine', { n: i + 1 }) + '. ' + m.drug + (m.strength ? ' ' + m.strength : '') + '.');
      lines.push(freqText(m) + (when && !m.asNeeded ? ': ' + when : '') + '. ' + foodText(m) + '. ' + daysText(m) + '.');
    });
    if (rx.notes) lines.push(t(lang, 'notes') + '. ' + rx.notes);
    if (rx.followUp) lines.push(t(lang, 'followUp') + '. ' + rx.followUp);
    return lines;
  }

  let speaking = false, session = 0;
  function stopSpeech() {
    session++;                       // ignore late events from cancelled utterances
    if (synth) synth.cancel();
    speaking = false;
    if (lang) setPlayUI(false);
  }

  function setPlayUI(on) {
    $('play').classList.toggle('speaking', on);
    $('playLabel').textContent = t(lang, on ? 'stop' : 'play');
  }

  $('play').addEventListener('click', () => {
    if (speaking) return stopSpeech();
    const voice = voiceFor(lang);
    if (!voice) return;
    synth.cancel();
    const mine = ++session;
    const lines = speechLines();
    // Short utterances one after another: long ones get cut off in some browsers.
    lines.forEach((text, i) => {
      const u = new SpeechSynthesisUtterance(text);
      u.voice = voice; u.lang = voice.lang; u.rate = 0.9;
      const done = () => { if (i === lines.length - 1 && mine === session) stopSpeech(); };
      u.onend = done; u.onerror = done;
      synth.speak(u);
    });
    speaking = true;
    setPlayUI(true);
  });

  if (!id) fail('Prescription not found', 'This link is incomplete. Please ask your doctor or clinic to send it again.', false);
  else load();
})();
