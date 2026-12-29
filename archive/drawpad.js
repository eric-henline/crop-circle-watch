/* drawpad.js: a pad to draw a design on, with its own row of tools.
     const pad = DrawPad(host, { tools: ['brush','disc','ring','erase'], repeat: true, under: g => {}, clip: g => {}, onchange: () => {} })
     pad.ink      the drawing alone, on a clear canvas       pad.clear()   pad.lock(true)   pad.empty()
   To add a tool: DrawPad.tools.name = { label, drag: true for centre-and-edge, paint(g, mark) }. */
(function () {
  'use strict';
  const SIZE = 480, MID = SIZE / 2, el = (...a) => window.Archive.el(...a);
  const span = m => { const a = m.p[0], b = m.p[m.p.length - 1]; return [a, Math.hypot(b[0] - a[0], b[1] - a[1])]; };
  const line = (g, m) => { g.beginPath(); g.moveTo(m.p[0][0], m.p[0][1]); m.p.forEach(p => g.lineTo(p[0] + 0.01, p[1])); g.stroke(); };
  const T = {
    brush: { label: 'Brush', paint: line },
    line: { label: 'Line', drag: true, paint(g, m) { line(g, { p: [m.p[0], m.p[m.p.length - 1]] }); } },
    disc: { label: 'Disc', drag: true, centre: true, paint(g, m) { const [c, r] = span(m); g.beginPath(); g.arc(c[0], c[1], r, 0, 7); g.fill(); } },
    ring: { label: 'Ring', drag: true, centre: true, paint(g, m) { const [c, r] = span(m); g.beginPath(); g.arc(c[0], c[1], r, 0, 7); g.stroke(); } },
    erase: { label: 'Erase', paint(g, m) { g.globalCompositeOperation = 'destination-out'; line(g, m); } }
  };
  window.DrawPad = function (host, opt) {
    const view = el('canvas', { class: 'pad-view', width: SIZE, height: SIZE, 'aria-label': opt.label || 'Drawing pad' }), ink = el('canvas', { width: SIZE, height: SIZE });
    const v = view.getContext('2d'), g = ink.getContext('2d', { willReadFrequently: true });
    let tool = opt.tools[0], fold = 1, width = 18, marks = [], redo = [], live = null, locked = false;
    function draw(m) {
      for (let k = 0; k < m.fold; k++) {
        g.save(); if (opt.clip) opt.clip(g);
        g.translate(MID, MID); g.rotate(k * Math.PI * 2 / m.fold); g.translate(-MID, -MID);
        g.strokeStyle = g.fillStyle = '#e9d6a0'; g.lineWidth = m.w; g.lineCap = g.lineJoin = 'round'; T[m.tool].paint(g, m); g.restore();
      }
    }
    function show() {
      g.clearRect(0, 0, SIZE, SIZE); marks.concat(live ? [live] : []).forEach(draw);
      v.clearRect(0, 0, SIZE, SIZE); if (opt.under) opt.under(v); v.drawImage(ink, 0, 0); if (opt.over) opt.over(v);
      undo.disabled = locked || !marks.length; again.disabled = locked || !redo.length; wipe.disabled = locked || !marks.length;
    }
    const at = e => { const r = view.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * SIZE, (e.clientY - r.top) / r.height * SIZE]; };
    view.addEventListener('pointerdown', e => {
      if (e.button || locked || live) return; e.preventDefault(); try { view.setPointerCapture(e.pointerId); } catch (x) { /* already gone */ }
      let p = at(e); if (T[tool].centre && Math.hypot(p[0] - MID, p[1] - MID) < 16) p = [MID, MID];           // circles catch the middle
      live = { id: e.pointerId, tool, fold, w: width, p: [p] }; show();
    });
    view.addEventListener('pointermove', e => { if (!live || e.pointerId !== live.id) return; live.p.push(at(e)); show(); if (opt.onmove) opt.onmove(); });
    const end = e => {
      if (!live || e.pointerId !== live.id) return; const m = live; live = null;
      if (e.type === 'pointerup' && (!T[m.tool].drag || span(m)[1] > 2)) { marks.push(m); redo = []; }
      show(); if (opt.onchange) opt.onchange();
    };
    view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end);
    const step = (from, to) => () => { const m = from().pop(); if (m) to().push(m); show(); if (opt.onchange) opt.onchange(); };
    const btn = (text, fn) => el('button', { type: 'button', class: 'btn', onclick: fn }, text);
    const undo = btn('Undo', step(() => marks, () => redo)), again = btn('Redo', step(() => redo, () => marks)), wipe = btn('Clear', () => { redo = []; marks = []; show(); if (opt.onchange) opt.onchange(); });
    const picks = opt.tools.map(t => el('button', { type: 'button', class: 'btn', 'aria-pressed': String(t === tool), onclick: e => { tool = t; picks.forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); } }, T[t].label));
    const wide = el('input', { type: 'range', min: 3, max: 70, value: width, oninput: e => { width = +e.target.value; } });
    const out = el('output', {}, 'Off'), round = el('input', { type: 'range', min: 1, max: 12, value: 1, oninput: e => { fold = +e.target.value; out.textContent = fold === 1 ? 'Off' : fold + ' times'; } });
    const bar = el('div', { class: 'pad-tools' }, el('div', { class: 'row', role: 'group', 'aria-label': 'Drawing tool' }, picks), el('label', {}, 'Width', wide),
      opt.repeat && el('label', {}, 'Repeat round the middle', round, out), el('div', { class: 'row' }, undo, again, wipe));
    host.append(view, bar); show();
    return { view, ink, bar, SIZE, show, empty: () => !marks.length, clear() { marks = []; redo = []; show(); },
      lock(on) { locked = on; bar.querySelectorAll('button, input').forEach(b => { b.disabled = on; }); view.classList.toggle('locked', on); show(); } };
  };
  window.DrawPad.tools = T;
})();
