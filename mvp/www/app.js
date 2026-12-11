/*
 * Rx Voice MVP — dictate, check, share the prescription as an image. No server.
 * Runs as an Android app (Capacitor) or in a browser. Depends on window.RxParser and window.RxImage.
 */
(function () {
  'use strict';
  const P = window.RxParser;
  const $ = (id) => document.getElementById(id);

  // ---------- Native bridge (Capacitor). Absent in a normal browser. ----------
  const Cap = window.Capacitor;
  const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  const pluginCache = {};
  const plugin = (name) => {
    if (!isNative) return null;
    if (!(name in pluginCache)) pluginCache[name] = (Cap.registerPlugin && Cap.registerPlugin(name)) || (Cap.Plugins && Cap.Plugins[name]) || null;
    return pluginCache[name];
  };

  const SAMPLES = [
    'Tab Dolo 650 one tablet three times a day after food for 3 days. Cetirizine 10 mg at night for 5 days. ' +
      'Drink plenty of warm water and take rest. Review after 5 days.',
    'Azithromycin 500 mg once a day in the morning before food for 3 days. Pantoprazole 40 mg before breakfast for 5 days. ' +
      'ORS after every loose motion. Follow up if the fever continues after 3 days.',
    'Augmentin 625 twice a day after food for 5 days. Vitamin D3 60000 IU once a week for 8 weeks. ' +
      'Ibuprofen 400 mg SOS for pain, maximum three times a day. Zolvimax 20 mg morning and night.',
  ];
  let sampleIndex = 0;

  const state = { medicines: [], image: null };
  const els = {
    text: $('dictation'), mic: $('mic'), micStatus: $('micStatus'), live: $('live'),
    unsupported: $('unsupported'), hearError: $('hearError'), review: $('review'), cards: $('cards'),
    notes: $('notes'), followUp: $('followUp'), send: $('send'), sendHint: $('sendHint'),
    result: $('result'), preview: $('previewImg'), shareMsg: $('shareMsg'),
    setup: $('setup'), compose: $('compose'),
  };

  // ---------- Screens: one at a time ----------
  const SCREENS = ['setup', 'compose', 'review', 'result'];
  let current = null;
  // Forward screens slide in from the right, going back slides in from the left.
  const ORDER = { setup: 0, compose: 1, review: 2, result: 3 };
  function show(id, opts) {
    const back = current != null && ORDER[id] < ORDER[current];
    SCREENS.forEach((s) => $(s).classList.toggle('hidden', s !== id));
    const el = $(id);
    el.classList.remove('screen-fwd', 'screen-back'); void el.offsetWidth;
    el.classList.add(back ? 'screen-back' : 'screen-fwd');
    current = id;
    if (!opts || opts.top !== false) window.scrollTo({ top: 0, behavior: 'instant' });
    onScroll();
  }
  // The header melts into the page; a soft shadow appears only once the page scrolls under it.
  const topbar = document.querySelector('.topbar');
  function onScroll() { topbar.classList.toggle('scrolled', window.scrollY > 4); }
  window.addEventListener('scroll', onScroll, { passive: true });
  let toastTimer = null;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }
  if (window.RX_VERSION) $('appVersion').textContent = 'App version ' + window.RX_VERSION;

  // ---------- Doctor details (saved on this device only) ----------
  const DOC_KEY = 'rxvoice.doctor';
  const DOC_FIELDS = { name: 'dName', qual: 'dQual', reg: 'dReg', clinic: 'dClinic', addr: 'dAddr', phone: 'dPhone' };
  function loadDoctor() { try { return JSON.parse(localStorage.getItem(DOC_KEY)) || null; } catch (e) { return null; } }
  function showSetup(editing) {
    const d = loadDoctor() || {};
    Object.entries(DOC_FIELDS).forEach(([k, id]) => { $(id).value = d[k] || ''; });
    $('cancelSetup').classList.toggle('hidden', !editing);
    show('setup');
  }
  let returnTo = 'compose';
  function showCompose() { show(returnTo === 'setup' ? 'compose' : returnTo); }
  $('setupForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const d = {};
    Object.entries(DOC_FIELDS).forEach(([k, id]) => { d[k] = $(id).value.trim(); });
    try { localStorage.setItem(DOC_KEY, JSON.stringify(d)); } catch (err) { /* private mode: keep for this session */ }
    state.doctor = d;
    showCompose();
    toast('Doctor details saved');
  });
  $('cancelSetup').addEventListener('click', showCompose);
  $('openSetup').addEventListener('click', () => { if (current !== 'setup') returnTo = current || 'compose'; showSetup(true); });
  if (loadDoctor()) showCompose(); else showSetup(false);

  // ---------- Dictation ----------
  function insertAtCursor(text) {
    const ta = els.text;
    const start = ta.selectionStart ?? ta.value.length, end = ta.selectionEnd ?? ta.value.length;
    const before = ta.value.slice(0, start), after = ta.value.slice(end);
    // Just a space: a pause in speech is not the end of a medicine. The parser copes with no punctuation.
    const pad = before && !/\s$/.test(before) ? ' ' : '';
    ta.value = before + pad + text + after;
    const pos = (before + pad + text).length;
    ta.setSelectionRange(pos, pos);
  }

  let recording = false;
  function setRecordingUI(on, msg) {
    recording = on;
    els.mic.classList.toggle('recording', on);
    els.mic.setAttribute('aria-label', on ? 'Stop recording' : 'Start recording');
    els.micStatus.textContent = msg || (on ? 'Listening…' : 'Tap the mic to dictate (English, India).');
    els.live.classList.toggle('hidden', !on);
    if (on) els.live.textContent = 'Listening…';
  }

  const NativeSR = plugin('SpeechRecognition');
  const WebSR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let webRec = null, heardThisSession = '';

  async function startNative() {
    try {
      const avail = await NativeSR.available();
      if (!avail || !avail.available) { els.unsupported.classList.remove('hidden'); return; }
      const perm = await NativeSR.requestPermissions();
      if (perm && perm.speechRecognition && perm.speechRecognition !== 'granted') {
        els.micStatus.textContent = 'Microphone permission was denied. Allow it in Settings, or type instead.';
        return;
      }
      setRecordingUI(true, 'Speak now. It stops when you pause.');
      // Google's own voice popup: reliable on any Android phone with the Google app.
      const res = await NativeSR.start({ language: 'en-IN', maxResults: 1, prompt: 'Speak the prescription', partialResults: false, popup: true });
      const heard = res && res.matches && res.matches[0] ? res.matches[0].trim() : '';
      setRecordingUI(false, heard ? 'Added. Tap the mic again to add more.' : '');
      if (heard) insertAtCursor(heard);
      else els.hearError.classList.remove('hidden');
    } catch (err) {
      setRecordingUI(false, /cancel|no match|didn't understand/i.test(String(err && err.message)) ? 'Nothing heard. Tap the mic and try again.' : 'Mic error: ' + (err && err.message || err));
    }
  }

  function startWeb() {
    els.hearError.classList.add('hidden');
    heardThisSession = '';
    webRec = new WebSR();
    webRec.lang = 'en-IN';
    webRec.continuous = true;
    webRec.interimResults = true;
    webRec.onresult = (e) => {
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
    webRec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') els.micStatus.textContent = 'Microphone permission was blocked. Allow it, or type instead.';
      else if (e.error === 'network') els.micStatus.textContent = 'Speech service unreachable. Check the connection, or type instead.';
    };
    webRec.onend = () => {
      const blocked = /blocked|unreachable/.test(els.micStatus.textContent);
      setRecordingUI(false, blocked ? els.micStatus.textContent : '');
      if (!blocked && P.isTooShort(heardThisSession)) els.hearError.classList.remove('hidden');
    };
    try { webRec.start(); setRecordingUI(true, 'Listening… tap ■ to stop.'); } catch (err) { els.micStatus.textContent = 'Could not start the mic: ' + err.message; }
  }

  if (!NativeSR && !WebSR) {
    els.unsupported.classList.remove('hidden');
    els.mic.disabled = true;
    els.micStatus.textContent = 'Use your keyboard\'s mic, or type.';
  }
  els.mic.addEventListener('click', () => {
    els.hearError.classList.add('hidden');
    if (NativeSR) { if (!recording) startNative(); else { NativeSR.stop().catch(() => {}); setRecordingUI(false); } return; }
    if (recording && webRec) webRec.stop(); else if (WebSR) startWeb();
  });
  $('rerecord').addEventListener('click', () => { els.hearError.classList.add('hidden'); els.mic.click(); });

  $('sample').addEventListener('click', () => {
    els.text.value = SAMPLES[sampleIndex];
    sampleIndex = (sampleIndex + 1) % SAMPLES.length;
    $('sampleLabel').textContent = 'Load sample prescription (' + (sampleIndex + 1) + ' of ' + SAMPLES.length + ' next)';
    els.hearError.classList.add('hidden');
  });

  // ---------- Make prescription ----------
  $('make').addEventListener('click', () => {
    const parsed = P.parse(els.text.value);
    if (parsed.tooShort) { els.hearError.classList.remove('hidden'); els.review.classList.add('hidden'); return; }
    els.hearError.classList.add('hidden');
    state.medicines = parsed.medicines;
    els.notes.value = parsed.notes;
    els.followUp.value = parsed.followUp;
    if (state.medicines.length === 0) state.medicines.push(blankCard());
    renderCards();
    show('review');
  });
  $('backToCompose').addEventListener('click', () => show('compose'));

  function blankCard() {
    return { id: 'n' + Date.now().toString(36), drug: '', strength: '', assumedStrength: '', dose: '', instructions: '', checks: [],
      timesPerDay: { morning: false, afternoon: false, night: false }, freqCount: null, asNeeded: false, foodRelation: '', days: '', source: '', confirmed: false };
  }

  $('addMed').addEventListener('click', () => {
    state.medicines.push(blankCard());
    renderCards();
    const inputs = els.cards.querySelectorAll('input[name=drug]');
    const last = inputs[inputs.length - 1];
    last.closest('.med').scrollIntoView({ behavior: 'smooth', block: 'center' });
    last.focus({ preventScroll: true });
  });

  // ---------- Cards ----------
  const tpl = $('cardTpl');
  const svg = (paths) => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
  const ICONS = {
    ok: svg('<circle cx="12" cy="12" r="10"/><path d="M8 12.5l2.7 2.7L16 9.8"/>'),
    note: svg('<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>'),
    bad: svg('<path d="M7.9 2h8.2L22 7.9v8.2L16.1 22H7.9L2 16.1V7.9z"/><path d="M15 9l-6 6M9 9l6 6"/>'),
    confirmed: svg('<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>'),
    checked: svg('<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>'),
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
      ['drug', 'strength', 'dose', 'instructions'].forEach((k) => { q(k).value = card[k] || ''; });
      ['morning', 'afternoon', 'night'].forEach((s) => { q(s).checked = !!card.timesPerDay[s]; });
      q('asNeeded').checked = !!card.asNeeded;
      q('foodRelation').value = card.foodRelation || '';
      q('days').value = card.days;
      q('confirmed').checked = !!card.confirmed;
      node.querySelector('.source').textContent = card.source ? 'Heard: “' + card.source + '”' : '';

      node.addEventListener('input', (e) => onCardEdit(card, node, e.target));
      node.addEventListener('change', (e) => onCardEdit(card, node, e.target));
      node.querySelector('.remove').addEventListener('click', () => {
        const name = card.drug || 'Medicine';
        state.medicines = state.medicines.filter((m) => m !== card);
        renderCards();
        toast(name + ' removed');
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
      // Once the doctor edits the line, the parser's own warnings about the dictation no longer apply.
      if (name === 'strength' || name === 'days' || name === 'drug') card.checks = [];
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
        fix.addEventListener('click', () => { const input = node.querySelector('[name=drug]'); input.value = m[1]; onCardEdit(card, node, input); });
        li.append(' ', fix);
      }
      list.appendChild(li);
    });
    node.querySelectorAll('.field').forEach((f) => {
      const field = f.dataset.field;
      f.classList.toggle('has-error', errors.some((i) => i.field === field));
      f.classList.toggle('has-warn', issues.some((i) => i.field === field && i.level === 'warn'));
    });
    // Every card needs the doctor's tick. On a red card the tick means "use it as it is".
    node.querySelector('.confirm-text').textContent = errors.length ? 'I have checked this. Use it as it is.' : 'I have checked this medicine';
    const chip = node.querySelector('.chip');
    const hasNote = issues.some((i) => i.level === 'warn');
    const status = card.confirmed ? (errors.length ? 'confirmed' : 'checked') : errors.length ? 'bad' : hasNote ? 'note' : 'ok';
    const LABELS = { ok: 'Looks complete', note: 'Has a note', bad: 'Please check', confirmed: 'Confirmed by doctor', checked: 'Checked by doctor' };
    ['ok', 'note', 'bad', 'confirmed', 'checked'].forEach((s) => node.classList.toggle('state-' + s, s === status));
    chip.className = 'chip ' + status;
    chip.innerHTML = ICONS[status];
    chip.append(LABELS[status]);
  }

  const unchecked = () => state.medicines.filter((m) => !m.confirmed);
  function updateSendState() {
    const left = unchecked().length;
    const none = state.medicines.length === 0;
    const locked = none || left > 0;
    // Not disabled: a tap on the locked button takes the doctor to the next card to tick.
    els.send.classList.toggle('locked', locked);
    els.send.setAttribute('aria-disabled', String(locked));
    els.sendHint.classList.toggle('ready', !locked);
    els.sendHint.textContent = none ? 'Add at least one medicine.'
      : left === 0 ? 'All medicines checked.'
      : left + (left === 1 ? ' medicine' : ' medicines') + ' left to tick';
  }

  function goToFirstUnchecked() {
    const card = unchecked()[0];
    if (!card) return;
    const node = els.cards.querySelector('[data-id="' + card.id + '"]');
    if (!node) return;
    const box = node.querySelector('.confirm');
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });   // the tick box itself, clear of the bottom bar
    box.classList.remove('nudge'); void box.offsetWidth; box.classList.add('nudge');
  }

  // ---------- Image ----------
  const today = () => new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const fileName = () => {
    const who = ($('pname').value.trim() || 'patient').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'patient';
    return 'Prescription-' + who + '-' + new Date().toISOString().slice(0, 10) + '.png';
  };

  els.send.addEventListener('click', async () => {
    if (state.medicines.length === 0) { $('addMed').click(); return; }
    if (els.send.classList.contains('locked')) { goToFirstUnchecked(); return; }
    if (els.send.disabled) return;
    els.send.disabled = true;
    const label = els.send.textContent;
    els.send.textContent = 'Creating…';
    try {
      state.image = await window.RxImage.render({
        doctor: state.doctor || loadDoctor() || {},
        patient: { name: $('pname').value.trim(), age: $('page').value.trim() },
        date: today(),
        medicines: state.medicines,
        notes: els.notes.value,
        followUp: els.followUp.value,
      });
      els.preview.src = state.image.dataUrl;
      els.shareMsg.textContent = '';
      show('result');
    } catch (err) {
      els.sendHint.textContent = 'Could not create the image: ' + (err && err.message || err);
    }
    els.send.textContent = label;
    els.send.disabled = false;
  });

  async function writeNative(dir) {
    const Filesystem = plugin('Filesystem');
    const res = await Filesystem.writeFile({ path: fileName(), data: state.image.dataUrl.split(',')[1], directory: dir, recursive: true });
    return res.uri;
  }

  $('share').addEventListener('click', async () => {
    if (!state.image) return;
    const name = $('pname').value.trim();
    const caption = 'Prescription' + (name ? ' for ' + name : '') + ' — ' + today();
    els.shareMsg.textContent = '';
    try {
      if (isNative) {
        const uri = await writeNative('CACHE');
        await plugin('Share').share({ title: 'Prescription', text: caption, files: [uri], dialogTitle: 'Share prescription' });
        return;
      }
      const file = new File([state.image.blob], fileName(), { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: caption }); return; }
      download();
      els.shareMsg.textContent = 'Sharing isn\'t available in this browser, so the image was saved instead. Send it from WhatsApp.';
    } catch (err) {
      if (/cancel|abort/i.test(String(err && (err.message || err.name)))) return;   // closed the share sheet
      els.shareMsg.textContent = 'Could not share: ' + (err && err.message || err);
    }
  });

  function download() {
    const a = document.createElement('a');
    a.href = state.image.dataUrl; a.download = fileName();
    document.body.appendChild(a); a.click(); a.remove();
  }

  $('download').addEventListener('click', async () => {
    if (!state.image) return;
    if (!isNative) { download(); els.shareMsg.textContent = 'Saved to your downloads.'; return; }
    try {
      await writeNative('DOCUMENTS');
      toast('Saved to Documents');
      els.shareMsg.textContent = 'Saved to Documents as ' + fileName() + '.';
    } catch (err) {
      els.shareMsg.textContent = 'Could not save here. Use Share and pick "Save" or Files instead.';
    }
  });

  $('backToEdit').addEventListener('click', () => show('review'));

  $('newRx').addEventListener('click', () => {
    state.medicines = []; state.image = null;
    ['pname', 'page'].forEach((id) => { $(id).value = ''; });
    els.text.value = ''; els.notes.value = ''; els.followUp.value = '';
    show('compose');
  });

  // Android back button: from the image go back to editing instead of closing the app.
  const App = plugin('App');
  if (App && App.addListener) App.addListener('backButton', () => {
    if (current === 'result') show('review');
    else if (current === 'review') show('compose');
    else if (current === 'setup' && loadDoctor()) showCompose();
    else App.exitApp();
  });
})();
