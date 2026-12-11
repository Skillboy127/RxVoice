/*
 * Rx Voice MVP — draws the checked prescription as a PNG (English only for now).
 * window.RxImage.render(data) -> Promise<{ dataUrl, blob, width, height }>
 *
 * Laid out at phone width (420 units) and drawn at 2.57x, so the image is 1080 px wide and sharp,
 * but text keeps phone proportions: WhatsApp shows it full width on a phone and it stays readable.
 * Plain canvas, no libraries. Icons are the same SVG paths the app uses, drawn with Path2D.
 */
(function () {
  'use strict';
  const W = 420, SCALE = 1080 / 420, PAD = 20, INNER = W - PAD * 2;
  const C = {
    ink: '#13201F', muted: '#3E4F4E', line: '#DCE4E3', brand: '#0F766E', brandDark: '#0B5A54',
    tint: '#E3F1EF', soft: '#F2F5F5', offBg: '#F7F9F9', offLine: '#B7C2C1', offInk: '#5F6E6D', white: '#FFFFFF',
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
  };
  const FOOD = { before: 'Before food', after: 'After food', none: 'With or without food' };

  const font = (size, weight) => (weight || 400) + ' ' + size + 'px ' + FONT;

  function icon(ctx, name, x, y, size, color, width) {
    ctx.save();
    ctx.translate(x, y); ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = color; ctx.lineWidth = width || 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.stroke(new Path2D(ICON[name]));
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function wrap(ctx, str, maxW) {
    const out = [];
    String(str || '').split(/\n/).forEach((para) => {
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

  /** Wrapped text; returns the y below it. */
  function text(ctx, str, x, y, maxW, size, weight, color, lineH) {
    ctx.font = font(size, weight); ctx.fillStyle = color; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    const lh = lineH || Math.round(size * 1.35);
    const lines = wrap(ctx, str, maxW);
    lines.forEach((l, i) => ctx.fillText(l, x, y + i * lh));
    return y + lines.length * lh;
  }

  function hline(ctx, y, x1, x2) {
    ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke();
  }

  /** A rounded chip with an icon and a label, e.g. [plate] After food. Returns its width. */
  function chip(ctx, name, label, x, y) {
    ctx.font = font(15, 600);
    const w = 12 + 18 + 6 + ctx.measureText(label).width + 12, h = 30;
    roundRect(ctx, x, y, w, h, 15); ctx.fillStyle = C.soft; ctx.fill();
    icon(ctx, name, x + 11, y + 6, 18, C.brand, 2.2);
    ctx.fillStyle = C.ink; ctx.textBaseline = 'middle'; ctx.fillText(label, x + 36, y + h / 2 + 1);
    ctx.textBaseline = 'top';
    return w;
  }

  function scheduleLine(m) {
    const n = ['morning', 'afternoon', 'night'].filter((k) => m.timesPerDay && m.timesPerDay[k]).length;
    if (m.asNeeded && !n) return 'Only when needed' + (m.freqCount ? ', up to ' + m.freqCount + ' times a day' : '');
    if (m.asNeeded) return 'Also when needed';
    return '';
  }

  function drawMedicine(ctx, m, idx, y) {
    const x = PAD, w = INNER, pad = 16, iw = w - pad * 2;
    const top = y;
    let cy = y + pad;

    // Number + name, strength · dose underneath
    ctx.fillStyle = C.brand; ctx.beginPath(); ctx.arc(x + pad + 13, cy + 14, 13, 0, Math.PI * 2); ctx.fill();
    ctx.font = font(14, 700); ctx.fillStyle = C.white; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(idx + 1), x + pad + 13, cy + 15); ctx.textAlign = 'left';
    const tx = x + pad + 36, tw = iw - 36;
    cy = text(ctx, m.drug || '—', tx, cy, tw, 21, 700, C.ink, 28);
    const sub = [m.strength, m.dose].map((s) => String(s || '').trim()).filter(Boolean).join('  ·  ');
    if (sub) cy = text(ctx, sub, tx, cy + 1, tw, 17, 600, C.muted, 23);
    cy += 12;

    // Morning / afternoon / night, only for a daily schedule
    const t = m.timesPerDay || {};
    if (t.morning || t.afternoon || t.night) {
      const gap = 8, cw = (iw - gap * 2) / 3, ch = 66;
      [['morning', 'Morning'], ['afternoon', 'Afternoon'], ['night', 'Night']].forEach(([k, label], i) => {
        const cx = x + pad + i * (cw + gap), on = !!t[k];
        roundRect(ctx, cx, cy, cw, ch, 12);
        ctx.fillStyle = on ? C.tint : C.offBg; ctx.fill();
        ctx.lineWidth = on ? 2 : 1.2; ctx.strokeStyle = on ? C.brand : C.offLine;
        ctx.setLineDash(on ? [] : [5, 4]); ctx.stroke(); ctx.setLineDash([]);
        const col = on ? C.brandDark : C.offInk;
        icon(ctx, k, cx + cw / 2 - 11, cy + 9, 22, col, on ? 2.2 : 1.8);
        ctx.font = font(15, on ? 700 : 500); ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.fillText(label, cx + cw / 2, cy + 38);
        ctx.textAlign = 'left';
        if (on) {   // tick badge: the shape, not only the colour, says "take"
          ctx.fillStyle = C.brand; ctx.beginPath(); ctx.arc(cx + cw - 12, cy + 12, 8, 0, Math.PI * 2); ctx.fill();
          icon(ctx, 'check', cx + cw - 18, cy + 6, 12, C.white, 3.5);
        }
      });
      cy += ch + 10;
    }

    // Schedule words (when needed, once a week, ...)
    const sched = [scheduleLine(m), String(m.instructions || '').trim()].filter(Boolean);
    sched.forEach((str) => {
      icon(ctx, 'info', x + pad, cy + 2, 18, C.brand, 2.2);
      cy = text(ctx, str, x + pad + 26, cy, iw - 26, 16, 600, C.ink, 22) + 6;
    });

    // Food and duration as chips on one line (wraps if needed)
    const chips = [];
    if (FOOD[m.foodRelation]) chips.push(['food', FOOD[m.foodRelation]]);
    const d = parseInt(m.days, 10);
    if (d) chips.push(['days', d === 1 ? '1 day' : d >= 14 && d % 7 === 0 ? d / 7 + ' weeks' : d + ' days']);
    if (chips.length) {
      let cx = x + pad;
      chips.forEach(([ic, label]) => {
        ctx.font = font(15, 600);
        const need = 42 + ctx.measureText(label).width;
        if (cx > x + pad && cx + need > x + w - pad) { cx = x + pad; cy += 36; }
        cx += chip(ctx, ic, label, cx, cy + 2) + 8;
      });
      cy += 36;
    }
    cy += pad - 6;

    roundRect(ctx, x, top, w, cy - top, 14);
    ctx.lineWidth = 1; ctx.strokeStyle = C.line; ctx.stroke();
    return cy;
  }

  function draw(ctx, data) {
    const doc = data.doctor || {}, pat = data.patient || {};
    let y = PAD;

    // Header: clinic, doctor, registration, contact
    if (doc.clinic) y = text(ctx, doc.clinic, PAD, y, INNER, 22, 700, C.brand, 28);
    y = text(ctx, [doc.name, doc.qual].filter(Boolean).join(', ') || 'Doctor', PAD, y + 2, INNER, 16, 700, C.ink, 22);
    const meta = [doc.reg ? 'Reg. No. ' + doc.reg : '', doc.addr, doc.phone].filter(Boolean).join('  ·  ');
    if (meta) y = text(ctx, meta, PAD, y + 2, INNER, 13, 400, C.muted, 18);
    y += 12;
    ctx.fillStyle = C.brand; ctx.fillRect(PAD, y, INNER, 3); y += 14;

    // Patient and date
    ctx.font = font(14, 400); ctx.fillStyle = C.muted; ctx.textBaseline = 'top'; ctx.textAlign = 'right';
    ctx.fillText(data.date, W - PAD, y + 3); const dw = ctx.measureText(data.date).width; ctx.textAlign = 'left';
    const who = (pat.name || 'Patient') + (pat.age ? ', ' + pat.age + ' yrs' : '');
    y = text(ctx, who, PAD, y, INNER - dw - 16, 18, 700, C.ink, 24) + 10;
    hline(ctx, y, PAD, W - PAD); y += 12;
    ctx.font = 'italic 700 24px Georgia, "Times New Roman", serif'; ctx.fillStyle = C.brand; ctx.textBaseline = 'top';
    ctx.fillText('Rx', PAD, y); y += 36;

    (data.medicines || []).forEach((m, i) => { y = drawMedicine(ctx, m, i, y) + 10; });

    const block = (title, body) => {
      y = text(ctx, title, PAD, y + 4, INNER, 13, 700, C.muted, 18);
      y = text(ctx, body, PAD, y + 2, INNER, 16, 400, C.ink, 22) + 8;
    };
    if (String(data.notes || '').trim()) block('ADVICE', data.notes.trim());
    if (String(data.followUp || '').trim()) block('FOLLOW-UP', data.followUp.trim());

    // Doctor, bottom right
    y += 18;
    ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    ctx.font = font(15, 700); ctx.fillStyle = C.ink; ctx.fillText(doc.name || '', W - PAD, y);
    if (doc.reg) { ctx.font = font(12, 400); ctx.fillStyle = C.muted; ctx.fillText('Reg. No. ' + doc.reg, W - PAD, y + 20); }
    ctx.textAlign = 'left';
    y += 48;
    hline(ctx, y, PAD, W - PAD);
    y = text(ctx, 'If anything is unclear, ask your doctor before taking the medicine.', PAD, y + 8, INNER, 12, 400, C.muted, 16);
    return y + PAD - 4;
  }

  async function render(data) {
    try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) { /* system font is fine */ }
    // Draw on a tall scratch canvas to learn the height, then copy the used part.
    const maxH = 5000;
    const scratch = document.createElement('canvas');
    scratch.width = W * SCALE; scratch.height = maxH * SCALE;
    const sctx = scratch.getContext('2d');
    sctx.fillStyle = C.white; sctx.fillRect(0, 0, scratch.width, scratch.height);
    sctx.scale(SCALE, SCALE);
    const h = Math.ceil(Math.min(draw(sctx, data), maxH) * SCALE);
    const out = document.createElement('canvas');
    out.width = W * SCALE; out.height = h;
    out.getContext('2d').drawImage(scratch, 0, 0);
    const dataUrl = out.toDataURL('image/png');
    const blob = await new Promise((res) => out.toBlob(res, 'image/png'));
    return { dataUrl, blob, width: out.width, height: h };
  }

  window.RxImage = { render };
})();
