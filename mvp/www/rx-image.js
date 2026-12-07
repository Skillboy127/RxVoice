/*
 * Rx Voice MVP — draws the checked prescription as a PNG (English only for now).
 * window.RxImage.render(data) -> Promise<{ dataUrl, blob, width, height }>
 * Plain canvas, no libraries. Icons are the same SVG paths the app uses, drawn with Path2D.
 */
(function () {
  'use strict';
  const W = 1080, PAD = 64, INNER = W - PAD * 2;
  const C = {
    ink: '#13201F', muted: '#3E4F4E', line: '#DCE4E3', brand: '#0F766E', brandDark: '#0B5A54',
    tint: '#E3F1EF', offBg: '#F4F6F6', offLine: '#9AA8A7', offInk: '#56676A', white: '#FFFFFF',
  };
  const FONT = '"Noto Sans", Roboto, "Segoe UI", Arial, sans-serif';
  const ICON = {
    morning: 'M12 3v3M5 9l1.5 1.5M19 9l-1.5 1.5M2 17h20M7 17a5 5 0 0 1 10 0M8 21h8',
    afternoon: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
    night: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
    food: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 8.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7',
    days: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4',
    info: 'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20M12 16v-5M12 8h.01',
    check: 'M20 6L9 17l-5-5',
    cross: 'M18 6L6 18M6 6l12 12',
  };
  const FOOD = { before: 'Before food', after: 'After food', none: 'With or without food' };

  function font(size, weight) { return (weight || 400) + ' ' + size + 'px ' + FONT; }

  function icon(ctx, name, x, y, size, color, width) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = color; ctx.lineWidth = width || 2;   // in icon units, like SVG stroke-width
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.stroke(new Path2D(ICON[name]));
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  /** Word-wrap text to a width. Returns the lines. */
  function wrap(ctx, text, maxW) {
    const out = [];
    String(text || '').split(/\n/).forEach((para) => {
      let line = '';
      para.split(/\s+/).filter(Boolean).forEach((word) => {
        const test = line ? line + ' ' + word : word;
        if (ctx.measureText(test).width <= maxW || !line) line = test;
        else { out.push(line); line = word; }
      });
      if (line) out.push(line);
    });
    return out;
  }

  /** Draw wrapped text; returns the new y below it. */
  function text(ctx, str, x, y, maxW, size, weight, color, lineH) {
    ctx.font = font(size, weight); ctx.fillStyle = color; ctx.textBaseline = 'top';
    const lines = wrap(ctx, str, maxW);
    lines.forEach((l, i) => ctx.fillText(l, x, y + i * (lineH || size * 1.35)));
    return y + lines.length * (lineH || size * 1.35);
  }

  function frequencyLine(m) {
    const n = ['morning', 'afternoon', 'night'].filter((k) => m.timesPerDay && m.timesPerDay[k]).length;
    if (m.asNeeded && !n) return 'Only when needed' + (m.freqCount ? ', up to ' + m.freqCount + ' times a day' : '');
    if (m.asNeeded) return 'Also when needed';
    return '';
  }

  function drawMedicine(ctx, m, idx, y) {
    const x = PAD, w = INNER, pad = 30, iw = w - pad * 2;
    const top = y;
    let cy = y + pad;
    // Number badge + drug name
    ctx.fillStyle = C.brand; ctx.beginPath(); ctx.arc(x + pad + 24, cy + 26, 24, 0, Math.PI * 2); ctx.fill();
    ctx.font = font(26, 700); ctx.fillStyle = C.white; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(idx + 1), x + pad + 24, cy + 27); ctx.textAlign = 'left';
    cy = text(ctx, m.drug || '—', x + pad + 66, cy + 2, iw - 66, 40, 700, C.ink, 52);
    const sub = [m.strength, m.dose].map((s) => String(s || '').trim()).filter(Boolean).join('  ·  ');
    if (sub) cy = text(ctx, sub, x + pad + 66, cy + 2, iw - 66, 32, 600, C.ink, 42);
    cy += 18;

    // Morning / afternoon / night tiles (only for a daily schedule)
    const t = m.timesPerDay || {};
    if (t.morning || t.afternoon || t.night) {
      const gap = 16, tw = (iw - gap * 2) / 3, th = 150;
      [['morning', 'Morning'], ['afternoon', 'Afternoon'], ['night', 'Night']].forEach(([k, label], i) => {
        const tx = x + pad + i * (tw + gap), on = !!t[k];
        roundRect(ctx, tx, cy, tw, th, 20);
        ctx.fillStyle = on ? C.tint : C.offBg; ctx.fill();
        ctx.lineWidth = on ? 4 : 2; ctx.strokeStyle = on ? C.brand : C.offLine;
        ctx.setLineDash(on ? [] : [10, 8]); ctx.stroke(); ctx.setLineDash([]);
        const col = on ? C.brandDark : C.offInk;
        icon(ctx, k, tx + tw / 2 - 22, cy + 16, 44, col, 2.2);
        ctx.font = font(30, on ? 700 : 500); ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.fillText(label, tx + tw / 2, cy + 68);
        ctx.font = font(26, 700);
        ctx.fillText(on ? 'Take' : 'No', tx + tw / 2 + 16, cy + 110);
        icon(ctx, on ? 'check' : 'cross', tx + tw / 2 - (on ? 42 : 30), cy + 110, 26, col, 3);
        ctx.textAlign = 'left';
      });
      cy += th + 18;
    }

    // Detail lines
    const lines = [];
    const freq = frequencyLine(m);
    if (freq) lines.push(['info', freq]);
    if (String(m.instructions || '').trim()) lines.push(['info', m.instructions.trim()]);
    if (FOOD[m.foodRelation]) lines.push(['food', FOOD[m.foodRelation]]);
    const d = parseInt(m.days, 10);
    if (d) lines.push(['days', d === 1 ? 'For 1 day' : 'For ' + d + ' days']);
    lines.forEach(([ic, str]) => {
      ctx.strokeStyle = C.line; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x + pad, cy); ctx.lineTo(x + w - pad, cy); ctx.stroke();
      icon(ctx, ic, x + pad + 2, cy + 18, 34, C.brand, 2.2);
      cy = text(ctx, str, x + pad + 54, cy + 18, iw - 54, 31, 600, C.ink, 42) + 14;
    });
    cy += pad - 8;

    // Card border last, around everything drawn
    roundRect(ctx, x, top, w, cy - top, 24);
    ctx.lineWidth = 2; ctx.strokeStyle = C.line; ctx.stroke();
    return cy;
  }

  function draw(ctx, data) {
    const doc = data.doctor || {}, pat = data.patient || {};
    let y = PAD;
    // Header
    if (doc.clinic) y = text(ctx, doc.clinic, PAD, y, INNER, 48, 700, C.brand, 60);
    y = text(ctx, [doc.name, doc.qual].filter(Boolean).join(', ') || 'Doctor', PAD, y + 4, INNER, 34, 700, C.ink, 46);
    if (doc.reg) y = text(ctx, 'Reg. No. ' + doc.reg, PAD, y + 2, INNER, 27, 400, C.muted, 38);
    const contact = [doc.addr, doc.phone].filter(Boolean).join('  ·  ');
    if (contact) y = text(ctx, contact, PAD, y + 2, INNER, 27, 400, C.muted, 38);
    y += 24;
    ctx.fillStyle = C.brand; ctx.fillRect(PAD, y, INNER, 6); y += 34;

    // Patient + date
    ctx.font = font(30, 400); ctx.fillStyle = C.muted; ctx.textBaseline = 'top';
    const dateStr = 'Date: ' + data.date;
    const dw = ctx.measureText(dateStr).width;
    ctx.fillText(dateStr, W - PAD - dw, y + 2);
    const who = 'Patient: ' + (pat.name || '—') + (pat.age ? '  ·  Age ' + pat.age : '');
    y = text(ctx, who, PAD, y, INNER - dw - 32, 32, 700, C.ink, 44) + 22;
    ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(PAD, y); ctx.lineTo(W - PAD, y); ctx.stroke();
    y += 26;
    ctx.font = 'italic 700 56px Georgia, "Times New Roman", serif'; ctx.fillStyle = C.brand; ctx.fillText('Rx', PAD, y);
    y += 84;

    (data.medicines || []).forEach((m, i) => { y = drawMedicine(ctx, m, i, y) + 22; });

    if (String(data.notes || '').trim()) {
      y += 6;
      y = text(ctx, 'Advice', PAD, y, INNER, 30, 700, C.ink, 42);
      y = text(ctx, data.notes.trim(), PAD, y + 4, INNER, 30, 400, C.ink, 42) + 18;
    }
    if (String(data.followUp || '').trim()) {
      y = text(ctx, 'Follow-up', PAD, y + 4, INNER, 30, 700, C.ink, 42);
      y = text(ctx, data.followUp.trim(), PAD, y + 4, INNER, 30, 400, C.ink, 42) + 18;
    }

    // Doctor block, bottom right
    y += 40;
    ctx.textAlign = 'right';
    ctx.font = font(30, 700); ctx.fillStyle = C.ink; ctx.fillText(doc.name || '', W - PAD, y);
    if (doc.reg) { ctx.font = font(24, 400); ctx.fillStyle = C.muted; ctx.fillText('Reg. No. ' + doc.reg, W - PAD, y + 42); }
    ctx.textAlign = 'left';
    y += 110;
    ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(PAD, y); ctx.lineTo(W - PAD, y); ctx.stroke();
    y = text(ctx, 'If anything is unclear, ask your doctor before taking the medicine.', PAD, y + 18, INNER, 24, 400, C.muted, 34);
    return y + PAD - 10;
  }

  async function render(data) {
    try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) { /* system font is fine */ }
    // Draw once on a tall scratch canvas to learn the height, then copy the used part.
    const scratch = document.createElement('canvas');
    scratch.width = W; scratch.height = 12000;
    const sctx = scratch.getContext('2d');
    sctx.fillStyle = C.white; sctx.fillRect(0, 0, W, scratch.height);
    const h = Math.ceil(Math.min(draw(sctx, data), scratch.height));
    const out = document.createElement('canvas');
    out.width = W; out.height = h;
    out.getContext('2d').drawImage(scratch, 0, 0);
    const dataUrl = out.toDataURL('image/png');
    const blob = await new Promise((res) => out.toBlob(res, 'image/png'));
    return { dataUrl, blob, width: W, height: h };
  }

  window.RxImage = { render };
})();
