/* half.js: half of a real design is on the pad; draw the other half and see how close you come. */
(function () {
  'use strict';
  const A = window.Archive, { el } = A, N = 160, S = 480, near = 4;          // judged on a 160 grid; within 4 squares (one fortieth of the width) counts as on it
  const plate = () => { const c = document.createElement('canvas'); c.width = c.height = N; return c; };
  // spread: every square within `near` of the design
  function spread(m) { const o = new Uint8Array(N * N); for (let y = 0; y < N; y++) for (let x = N / 2; x < N; x++) if (m[y * N + x]) for (let b = -near; b <= near; b++) for (let a = -near; a <= near; a++) { const X = x + a, Y = y + b; if (a * a + b * b <= near * near && X >= N / 2 && Y >= 0 && X < N && Y < N) o[Y * N + X] = 1; } return o; }
  const part = (m, inside) => { let n = 0, k = 0; for (let y = 0; y < N; y++) for (let x = N / 2; x < N; x++) if (m[y * N + x]) { n++; if (inside[y * N + x]) k++; } return n ? k / n : 0; };
  const both = (m, t, mt, tt) => { const p = part(m, tt), r = part(t, mt); return p + r ? 2 * p * r / (p + r) : 0; };
  /* How much of what you drew is in the design, and how much of the design you drew, as one figure. Colouring the whole half in
     would score something on a well-filled design, so that is taken as nought: only doing better than it earns points. */
  function judge(mine, truth) {
    const t = spread(truth), all = new Uint8Array(N * N); for (let y = 0; y < N; y++) for (let x = N / 2; x < N; x++) if (Math.hypot(x - N / 2 + 0.5, y - N / 2 + 0.5) < N / 2) all[y * N + x] = 1;
    const got = both(mine, truth, spread(mine), t), lazy = both(all, truth, all, t); return Math.max(0, Math.min(100, Math.round((got - lazy) / (1 - lazy) * 100)));
  }
  function grid(cv) { const c = plate(), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(cv, 0, 0, N, N); const d = g.getImageData(0, 0, N, N).data, m = new Uint8Array(N * N); for (let i = 0; i < N * N; i++) m[i] = d[i * 4 + 3] > 100 ? 1 : 0; return m; }
  const words = p => p >= 85 ? 'Almost exactly right.' : p >= 65 ? 'Very close.' : p >= 45 ? 'You had the right idea.' : p >= 20 ? 'You got some of it.' : 'Not this time. Have a look at the real one.';

  window.Games.add({
    id: 'half', title: 'Draw the other half', line: 'Half of this one is missing. Draw what you think was there.', rounds: 3, most: 100, judge, grid,
    needs: () => Promise.all([window.Likeness || A.script('archive/likeness.js'), window.DrawPad || A.script('archive/drawpad.js')]),
    // enough to go on, not so much that it is all flattened: and a design that repeats, or mirrors, so the missing half can be worked out
    pool: () => A.drawn.filter(r => r.fold !== 99 && (r.fold > 1 || r.mirror) && r.fold <= 8 && r.laid >= 14 && r.laid <= 68),
    fits: (r, set) => !set.some(o => o.fold === r.fold),
    round(host, r, done) {
      const im = new Image(), room = el('div', {}), side = el('div', { class: 'gm-side' }), key = el('ul', { class: 'gm-key', hidden: true }, [['both', 'You got it'], ['mine', 'Yours only'], ['miss', 'What you missed']].map(([c, t]) => el('li', { class: c }, t)));
      host.append(el('div', { class: 'gm-two half' }, room, side)); im.onerror = () => room.replaceChildren(el('p', {}, 'That drawing did not load. Reload the page to try again.'));
      im.onload = () => {
        const f = window.Likeness.frame(im), whole = el('canvas', { width: S, height: S }), g = whole.getContext('2d'), z = (S / 2) / f.r; g.drawImage(im, S / 2 - f.x * z, S / 2 - f.y * z, im.naturalWidth * z, im.naturalHeight * z);
        let answer = null;
        const pad = window.DrawPad(room, { tools: ['brush', 'line', 'disc', 'ring', 'erase'], label: 'Half a design. Draw the missing right half.', onchange: () => { go.disabled = pad.empty(); },
          clip: c => { c.beginPath(); c.rect(S / 2, 0, S / 2, S); c.clip(); },
          under: v => { v.fillStyle = 'rgba(0,0,0,.2)'; v.fillRect(S / 2, 0, S / 2, S); v.save(); v.beginPath(); v.rect(0, 0, S / 2, S); v.clip(); v.drawImage(whole, 0, 0); v.restore(); },
          over: v => { if (answer) { v.clearRect(S / 2, 0, S / 2, S); v.drawImage(answer, 0, 0); } v.strokeStyle = 'rgba(255,255,255,.45)'; v.lineWidth = 1.5; v.setLineDash([6, 6]); v.beginPath(); v.moveTo(S / 2, 0); v.lineTo(S / 2, S); v.stroke(); v.setLineDash([]); } });
        const go = el('button', { type: 'button', class: 'btn main', disabled: true, onclick: () => {
          const p = judge(grid(pad.ink), grid(whole)), css = getComputedStyle(host), tint = (src, over, how, color) => { const c = el('canvas', { width: S, height: S }), k = c.getContext('2d'); k.beginPath(); k.rect(S / 2, 0, S / 2, S); k.clip(); k.drawImage(src, 0, 0); k.globalCompositeOperation = how; k.drawImage(over, 0, 0); k.globalCompositeOperation = 'source-in'; k.fillStyle = css.getPropertyValue(color).trim(); k.fillRect(0, 0, S, S); return c; };
          answer = el('canvas', { width: S, height: S }); const a = answer.getContext('2d'); a.drawImage(tint(whole, pad.ink, 'destination-out', '--gm-miss'), 0, 0); a.drawImage(tint(pad.ink, whole, 'destination-out', '--gm-mine'), 0, 0); a.drawImage(tint(whole, pad.ink, 'destination-in', '--gm-both'), 0, 0);
          pad.lock(true); go.hidden = true; pad.bar.hidden = true; key.hidden = false; peek.hidden = false; done({ points: p, text: words(p) });
        } }, 'Show the other half');
        const peek = el('button', { type: 'button', class: 'btn', hidden: true, onclick: () => { const was = answer; if (peek.getAttribute('aria-pressed') === 'true') { peek.setAttribute('aria-pressed', 'false'); answer = peek._mine; } else { peek.setAttribute('aria-pressed', 'true'); peek._mine = was; answer = whole; } pad.show(); } }, 'See it whole');
        side.append(pad.bar, key, el('div', { class: 'row' }, go, peek)); pad.show();
      };
      im.src = A.link.glyph(r);
    }
  });
})();
