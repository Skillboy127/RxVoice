/* Rx Voice — doctor screen. Plain JS, no framework. Depends on window.RxParser. */
(function () {
  'use strict';
  const P = window.RxParser;
  const $ = (id) => document.getElementById(id);

  const SAMPLES = [
    'Paracetamol 650 mg twice a day after food for 3 days. Cetirizine 10 mg once a day at night for 5 days. ' +
      'Drink plenty of warm water and take rest. Follow up after one week if the fever continues.',
    'Azithromycin 500 mg ek baar khane se pehle teen din. Pantoprazole 40 mg subah khali pet paanch din. ' +
      'ORS din mein teen baar for 3 days. Halka khana khaye aur aaram karein. Follow up after 5 days.',
    'Tab. Paracetamol 1500 mg three times a day after food for 5 days. Tab Zolvimax 20 mg morning and night. ' +
      'Metformin 500 mg after food. Review sugar reports after two weeks.',
  ];
  let sampleIndex = 0;

  const state = { medicines: [] };
  const els = {
    text: $('dictation'), mic: $('mic'), micStatus: $('micStatus'), live: $('live'),
    unsupported: $('unsupported'), hearError: $('hearError'), review: $('review'), cards: $('cards'),
    notes: $('notes'), followUp: $('followUp'), send: $('send'), sendHint: $('sendHint'),
    result: $('result'), link: $('link'), open: $('open'), copyMsg: $('copyMsg'),
  };

  // ---------- Speech recognition (browser built-in, en-IN) ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, recording = false, heardThisSession = '';

  if (!SR) {
    els.unsupported.classList.remove('hidden');
    els.mic.disabled = true;
    els.micStatus.textContent = 'Mic not available here.';
  }

  function insertAtCursor(text) {
    const ta = els.text;
    const start = ta.selectionStart ?? ta.value.length, end = ta.selectionEnd ?? ta.value.length;
    const before = ta.value.slice(0, start), after = ta.value.slice(end);
    const pad = before && !/\s$/.test(before) ? ' ' : '';
    ta.value = before + pad + text + after;
    const pos = (before + pad + text).length;
    ta.setSelectionRange(pos, pos);
  }

  function setRecordingUI(on) {
    recording = on;
    els.mic.classList.toggle('recording', on);
    els.mic.setAttribute('aria-label', on ? 'Stop recording' : 'Start recording');
    els.micStatus.textContent = on ? 'Listening… tap ■ to stop.' : 'Tap the mic to dictate (English, India).';
    els.live.classList.toggle('hidden', !on);
    if (on) els.live.textContent = 'Listening…';
  }

  function startRecording() {
    if (!SR || recording) return;
    els.hearError.classList.add('hidden');
    heardThisSession = '';
    rec = new SR();
    rec.lang = 'en-IN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) {
          const finalText = r[0].transcript.trim();
          if (finalText) { insertAtCursor(finalText); heardThisSession += ' ' + finalText; }
        } else interim += r[0].transcript;
      }
      els.live.textContent = interim || heardThisSession.trim() || 'Listening…';
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        els.micStatus.textContent = 'Microphone permission was blocked. Allow it in the browser, or type instead.';
      } else if (e.error === 'network') {
        els.micStatus.textContent = 'Speech service unreachable. Check the connection, or type instead.';
      }
    };
    rec.onend = () => {
      const blocked = /blocked|unreachable/.test(els.micStatus.textContent);
      setRecordingUI(false);
      if (blocked) return;
      if (P.isTooShort(heardThisSession)) els.hearError.classList.remove('hidden');
    };
    try { rec.start(); setRecordingUI(true); } catch (err) { els.micStatus.textContent = 'Could not start the mic: ' + err.message; }
  }

  els.mic.addEventListener('click', () => (recording ? rec.stop() : startRecording()));
  $('rerecord').addEventListener('click', () => {
    els.hearError.classList.add('hidden');
    els.text.focus();
    if (SR) startRecording();
  });

  $('sample').addEventListener('click', () => {
    els.text.value = SAMPLES[sampleIndex];
    sampleIndex = (sampleIndex + 1) % SAMPLES.length;
    $('sampleLabel').textContent = 'Load sample prescription (' + (sampleIndex + 1) + ' of ' + SAMPLES.length + ' next)';
    els.hearError.classList.add('hidden');
  });

  // ---------- Make prescription ----------
  $('make').addEventListener('click', () => {
    const parsed = P.parse(els.text.value);
    if (parsed.tooShort) {
      els.hearError.classList.remove('hidden');
      els.review.classList.add('hidden');
      return;
    }
    els.hearError.classList.add('hidden');
    state.medicines = parsed.medicines;
    els.notes.value = parsed.notes;
    els.followUp.value = parsed.followUp;
    if (state.medicines.length === 0) state.medicines.push(blankCard());
    renderCards();
    els.result.classList.add('hidden');
    els.review.classList.remove('hidden');
    els.review.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  function blankCard() {
    return { id: 'n' + Date.now().toString(36), drug: '', strength: '', timesPerDay: { morning: false, afternoon: false, night: false },
      freqCount: null, asNeeded: false, foodRelation: '', days: '', source: '', confirmed: false };
  }

  $('addMed').addEventListener('click', () => {
    state.medicines.push(blankCard());
    renderCards();
    const inputs = els.cards.querySelectorAll('input[name=drug]');
    inputs[inputs.length - 1].focus();
  });

  // ---------- Cards ----------
  const tpl = $('cardTpl');

  // Status icons: each state has its own shape as well as its own colour and label.
  const svg = (paths) => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
  const ICONS = {
    ok: svg('<circle cx="12" cy="12" r="10"/><path d="M8 12.5l2.7 2.7L16 9.8"/>'),
    note: svg('<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>'),
    bad: svg('<path d="M7.9 2h8.2L22 7.9v8.2L16.1 22H7.9L2 16.1V7.9z"/><path d="M15 9l-6 6M9 9l6 6"/>'),
    confirmed: svg('<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>'),
  };

  function renderCards() {
    els.cards.innerHTML = '';
    state.medicines.forEach((card, idx) => {
      const node = tpl.content.firstElementChild.cloneNode(true);
      node.dataset.id = card.id;
      node.querySelector('.title').textContent = 'Medicine ' + (idx + 1);
      node.querySelectorAll('.field').forEach((f) => {
        const input = f.querySelector('input:not([type=checkbox]), select');
        if (input) { input.id = card.id + '-' + input.name; f.querySelector('label').htmlFor = input.id; }
      });
      const q = (n) => node.querySelector('[name=' + n + ']');
      q('drug').value = card.drug;
      q('strength').value = card.strength;
      ['morning', 'afternoon', 'night'].forEach((s) => { q(s).checked = !!card.timesPerDay[s]; });
      q('asNeeded').checked = !!card.asNeeded;
      q('foodRelation').value = card.foodRelation || '';
      q('days').value = card.days;
      q('confirmed').checked = !!card.confirmed;
      node.querySelector('.source').textContent = card.source ? 'Heard: “' + card.source + '”' : '';

      node.addEventListener('input', (e) => onCardEdit(card, node, e.target));
      node.addEventListener('change', (e) => onCardEdit(card, node, e.target));
      node.querySelector('.remove').addEventListener('click', () => {
        state.medicines = state.medicines.filter((m) => m !== card);
        renderCards();
      });
      els.cards.appendChild(node);
      updateCardStatus(card, node);
    });
    updateSendState();
  }

  function onCardEdit(card, node, target) {
    const name = target.name;
    if (!name) return;
    if (name === 'confirmed') card.confirmed = target.checked;
    else {
      if (['morning', 'afternoon', 'night'].includes(name)) {
        card.timesPerDay[name] = target.checked;
        card.freqCount = null;                    // the doctor's ticks now decide the frequency
      } else if (name === 'asNeeded') card.asNeeded = target.checked;
      else if (name === 'days') card.days = target.value.trim() === '' ? '' : target.value.trim();
      else card[name] = target.value;
      if (card.confirmed) { card.confirmed = false; node.querySelector('[name=confirmed]').checked = false; }
    }
    updateCardStatus(card, node);
    updateSendState();
  }

  function updateCardStatus(card, node) {
    const issues = P.validate(card);
    const errors = issues.filter((i) => i.level === 'error');
    const list = node.querySelector('.issues');
    list.innerHTML = '';
    issues.forEach((i) => {
      const li = document.createElement('li');
      li.className = i.level;
      li.textContent = (i.level === 'error' ? '✕ ' : '! ') + i.msg;
      const m = i.msg.match(/Did you mean (.+)\?$/);
      if (m) {
        const fix = document.createElement('button');
        fix.type = 'button'; fix.className = 'link'; fix.textContent = 'Use ' + m[1];
        fix.addEventListener('click', () => {
          const input = node.querySelector('[name=drug]');
          input.value = m[1];
          onCardEdit(card, node, input);
        });
        li.append(' ', fix);
      }
      list.appendChild(li);
    });
    node.querySelectorAll('.field').forEach((f) => {
      const field = f.dataset.field;
      f.classList.toggle('has-error', errors.some((i) => i.field === field));
      f.classList.toggle('has-warn', issues.some((i) => i.field === field && i.level === 'warn'));
    });
    const confirmBox = node.querySelector('.confirm');
    confirmBox.classList.toggle('hidden', errors.length === 0);
    if (errors.length === 0 && card.confirmed) card.confirmed = false;
    const chip = node.querySelector('.chip');
    const hasNote = issues.some((i) => i.level === 'warn');
    const status = errors.length > 0 ? (card.confirmed ? 'confirmed' : 'bad') : hasNote ? 'note' : 'ok';
    const LABELS = { ok: 'Looks complete', note: 'Has a note', bad: 'Please check', confirmed: 'Confirmed by doctor' };
    ['ok', 'note', 'bad', 'confirmed'].forEach((s) => node.classList.toggle('state-' + s, s === status));
    chip.className = 'chip ' + status;
    chip.innerHTML = ICONS[status];
    chip.append(LABELS[status]);
  }

  function updateSendState() {
    const blocked = state.medicines.filter(P.isBlocked).length;
    const none = state.medicines.length === 0;
    els.send.disabled = blocked > 0 || none;
    els.sendHint.classList.toggle('hidden', !(blocked || none));
    els.sendHint.textContent = none ? 'Add at least one medicine.'
      : blocked === 1 ? '1 card needs checking before you can send.'
      : blocked + ' cards need checking before you can send.';
  }

  // ---------- Send ----------
  els.send.addEventListener('click', async () => {
    if (els.send.disabled) return;
    els.send.disabled = true;
    const label = els.send.textContent;
    els.send.textContent = 'Sending…';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    let failMsg = '';
    try {
      const res = await fetch('/api/prescriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          patient: { name: $('pname').value, phone: $('pphone').value },
          medicines: state.medicines,
          notes: els.notes.value,
          followUp: els.followUp.value,
          transcript: els.text.value,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Server error (' + res.status + ')');
      els.link.value = window.location.origin + data.path;
      els.open.href = data.path;
      els.copyMsg.textContent = '';
      els.review.classList.add('hidden');
      els.result.classList.remove('hidden');
      els.result.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      failMsg = err.name === 'AbortError'
        ? 'The connection is slow and the send timed out. Please try again.'
        : 'Not sent: ' + err.message;
    }
    clearTimeout(timer);
    els.send.textContent = label;
    updateSendState();
    if (failMsg) { els.sendHint.classList.remove('hidden'); els.sendHint.textContent = failMsg; }
  });

  $('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(els.link.value);
      els.copyMsg.textContent = 'Link copied.';
    } catch (e) {
      els.link.select();
      els.copyMsg.textContent = document.execCommand && document.execCommand('copy') ? 'Link copied.' : 'Select the link and copy it.';
    }
  });

  $('newRx').addEventListener('click', () => {
    state.medicines = [];
    ['pname', 'pphone'].forEach((id) => { $(id).value = ''; });
    els.text.value = ''; els.notes.value = ''; els.followUp.value = '';
    els.result.classList.add('hidden');
    els.review.classList.add('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    els.text.focus();
  });
})();
