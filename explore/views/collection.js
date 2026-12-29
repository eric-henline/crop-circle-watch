/* collection.js: the reader's own sets, side by side. Each part below is one entry in PARTS, so another way to compare is one more. */
(function () {
  'use strict';
  const X = window.Explore, A = window.Archive, { el } = A, C = A.collections, L = window.Likeness, PARTS = []; let undo = null;
  const redraw = () => { if (X.state.view === 'collection') X.draw(); }, short = r => r.name + (r.year ? ', ' + r.year : '');

  X.view({ id: 'collection', label: () => 'Collection (' + C.now().ids.length + ')', own: true, compares: true, show(host) {
    const now = C.now(), rows = C.rows(), name = el('input', { type: 'text', value: now.name, maxLength: 80, 'aria-label': 'Name of this collection', onchange: () => { C.rename(name.value); redraw(); } });
    const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => { const f = file.files[0]; if (!f || f.size > 2e6) return; f.text().then(t => { const c = C.fromFile(t); if (c && c.ids.length) { C.make(c.name, c.ids, c.notes); redraw(); } else say('That file is not a collection from this page.'); }); } });
    const note = el('p', { class: 'dim', 'aria-live': 'polite' }), say = t => { note.textContent = t; };
    const btn = (t, fn, off) => el('button', { type: 'button', class: 'btn', disabled: !!off, onclick: fn }, t);
    host.append(el('div', { class: 'row ex-tools' }, C.list().length > 1 && X.pick('Collection', C.list().map(c => [c.key, c.name + ' (' + c.ids.length + ')']), now.key, k => { C.use(k); redraw(); }), el('label', { class: 'ex-pick' }, 'Name', name), btn('New', () => { C.make('Collection ' + (C.list().length + 1)); redraw(); })),
      el('div', { class: 'row ex-tools' }, btn('Copy link', () => { A.copy(C.link()); say('Link copied. Anyone who opens it sees these formations. Your notes are not in it.'); }, !rows.length), btn('Spreadsheet', () => A.save(file_name(now) + '.csv', A.csv(rows, [['my note', r => now.notes[r.id] || '']]), 'text/csv'), !rows.length),
        btn('Save file', () => A.save(file_name(now) + '.json', C.toFile(), 'application/json'), !rows.length), btn('Open file', () => file.click()), file, btn('Delete collection', () => { undo = C.remove(); redraw(); }), undo && btn('Undo delete', () => { undo(); undo = null; redraw(); })), note);
    if (!C.saved && C.saved !== undefined) say('This browser is not saving collections (a private window, perhaps). Use Save file to keep it.');
    if (!rows.length) { host.append(el('div', { class: 'ex-empty' }, el('p', {}, 'Nothing here yet. Press Collect on any formation, or start from a group of look-alikes.'), el('div', { class: 'row' }, btn('Browse drawings', () => X.go({ view: 'drawings' })), btn('See look-alikes', () => X.go({ view: 'groups' }))))); return; }
    PARTS.filter(p => rows.length >= p.least).forEach(p => { const s = el('section', { class: 'ex-part' }, el('h3', {}, p.title)); host.append(s); p.show(s, rows, now); });
  } });
  const file_name = c => c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'collection';

  /* 1. the set itself, with room for notes */
  PARTS.push({ title: 'In this collection', least: 1, show(s, rows, now) {
    s.append(el('ol', { class: 'ex-grid' }, rows.map(r => el('li', { class: 'ex-card' }, el('button', { type: 'button', class: 'ex-open', onclick: () => X.open(r.id) }, A.picture(r), el('b', {}, r.name), el('span', {}, [r.year, r.area].filter(Boolean).join(', '))),
      el('textarea', { rows: 2, placeholder: 'Your note', 'aria-label': 'Your note on ' + r.name, value: now.notes[r.id] || '', onchange: e => C.note(r.id, e.target.value.trim()) }), el('div', { class: 'ex-do' }, el('button', { type: 'button', onclick: () => { C.toggle(r.id); redraw(); } }, 'Remove'), r.glyph && el('a', { href: A.link.walk(r) }, 'Walk inside'))))));
    const drawn = rows.filter(r => r.glyph); if (!drawn.length) return;
    s.append(el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn', onclick: () => {       // nearest to the set as a whole
      const have = new Set(rows.map(r => r.id)), score = A.drawn.filter(r => !have.has(r.id)).map(r => [r.id, drawn.reduce((t, d) => t + L.between(d.id, r.id), 0)]).sort((a, b) => b[1] - a[1]); C.add(score.slice(0, 6).map(x => x[0])); redraw();
    } }, 'Add six more like these')));
  } });

  /* 2. what they share that the rest of the archive mostly does not */
  PARTS.push({ title: 'What they have in common', least: 3, show(s, rows) {
    const got = A.common(rows).filter(c => c.share - c.base >= 0.1), pc = x => Math.round(x * 100) + '%';
    if (!got.length) { s.append(el('p', { class: 'dim' }, 'Nothing stands out: no place, month, crop or symmetry is much commoner here than in the whole archive.')); return; }
    s.append(el('table', { class: 'ex-common' }, el('thead', {}, el('tr', {}, ['', 'Most of these', 'Here', 'Whole archive'].map(t => el('th', { scope: 'col' }, t)))), el('tbody', {}, got.map(c => el('tr', {}, el('th', { scope: 'row' }, c.field.label), el('td', {}, c.field.text(c.value)), el('td', {}, c.n + ' of ' + c.of + ' (' + pc(c.share) + ')'), el('td', {}, pc(c.base)))))),
      el('p', { class: 'dim' }, 'Counted only where the fact is known.' + (rows.length < 12 ? ' With so few, a difference here can easily be chance.' : ' You chose this set, so a difference shows what you picked, not why the formations appeared.')));
  } });

  /* 3. two laid over each other, turned to fit */
  PARTS.push({ title: 'Lay one over another', least: 2, show(s, rows) {
    const d = rows.filter(r => r.glyph); if (d.length < 2) { s.append(el('p', { class: 'dim' }, 'This needs two with drawings.')); return; }
    let a = d[0], b = d[1]; const cv = el('canvas', { width: 640, height: 640, role: 'img' }), out = el('p', { 'aria-live': 'polite' }), fit = el('input', { type: 'checkbox', checked: true, onchange: () => go() }), opts = d.map(r => [r.id, short(r)]);
    const img = r => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = A.link.glyph(r); }); let job = 0;
    async function go() {
      const me = ++job, ims = await Promise.all([img(a), img(b)]); if (me !== job) return;
      const t = fit.checked ? L.align(a.id, b.id) : { deg: 0, flip: false, overlap: null }, g = cv.getContext('2d'); g.clearRect(0, 0, 640, 640);
      const lay = (im, color, deg, flip) => { const f = L.frame(im), c = el('canvas', { width: 640, height: 640 }), k = c.getContext('2d'); k.translate(320, 320); k.rotate(deg * Math.PI / 180); k.scale(flip ? -1 : 1, 1); const z = 310 / f.r; k.drawImage(im, -f.x * z, -f.y * z, im.naturalWidth * z, im.naturalHeight * z); k.setTransform(1, 0, 0, 1, 0, 0); k.globalCompositeOperation = 'source-in'; k.fillStyle = color; k.fillRect(0, 0, 640, 640); g.drawImage(c, 0, 0); };
      const css = getComputedStyle(cv); lay(ims[0], css.getPropertyValue('--one').trim(), 0, false); g.globalCompositeOperation = 'lighter'; lay(ims[1], css.getPropertyValue('--two').trim(), t.deg, t.flip); g.globalCompositeOperation = 'source-over';
      const turn = t.deg > 180 ? t.deg - 360 : t.deg, how = [turn && 'turned ' + Math.abs(turn) + '\u00b0 ' + (turn > 0 ? 'clockwise' : 'anticlockwise'), t.flip && 'mirrored'].filter(Boolean).join(' and ');
      out.textContent = t.overlap == null ? 'Both as drawn, not turned.' : Math.round(t.overlap * 100) + '% of the ground they cover is shared' + (how ? ', with the second ' + how : '') + '. Both are drawn the same width, whatever their real size.';
      cv.setAttribute('aria-label', short(a) + ' with ' + short(b) + ' over it. ' + out.textContent);
    }
    s.append(el('div', { class: 'ex-over' }, cv, el('div', { class: 'ex-over-txt' }, el('span', { class: 'ex-sw one' }, X.pick('First', opts, a.id, v => { a = A.get(v); go(); })), el('span', { class: 'ex-sw two' }, X.pick('Second', opts, b.id, v => { b = A.get(v); go(); })), el('span', { class: 'ex-sw both dim' }, 'Where both are flattened'), el('label', { class: 'row' }, fit, 'Turn the second to fit'), out)));
    go().catch(() => { out.textContent = 'Those drawings could not be loaded.'; });
  } });

  /* 4. every pair at a glance */
  PARTS.push({ title: 'How alike each pair is', least: 3, show(s, rows) {
    const d = rows.filter(r => r.glyph).slice(0, 16); if (d.length < 3) { s.append(el('p', { class: 'dim' }, 'This needs three with drawings.')); return; }
    const step = v => v >= 0.7 ? 5 : v >= 0.5 ? 4 : v >= 0.3 ? 3 : v >= 0.1 ? 2 : 1, WORD = ['', 'Not alike', 'Slightly', 'Somewhat', 'Alike', 'Very alike'], pic = r => el('img', { src: A.link.thumb(r), alt: short(r), title: short(r) });
    s.append(el('div', { class: 'ex-scroll' }, el('table', { class: 'ex-pairs' }, el('thead', {}, el('tr', {}, el('td', {}), d.map(r => el('th', { scope: 'col' }, pic(r))))), el('tbody', {}, d.map(a => el('tr', {}, el('th', { scope: 'row' }, pic(a)), d.map(b => { if (a === b) return el('td', {}); const k = step(L.between(a.id, b.id)); return el('td', { class: 's' + k, title: short(a) + ' and ' + short(b) + ': ' + WORD[k].toLowerCase() }, el('span', {}, String(k))); })))))),
      el('ul', { class: 'ch-key' }, [1, 2, 3, 4, 5].map(k => el('li', {}, el('i', { style: 'background:var(--seq-' + k + ')' }), k + ' ' + WORD[k].toLowerCase()))), rows.filter(r => r.glyph).length > 16 ? el('p', { class: 'dim' }, 'The first 16 are shown.') : '');
  } });

  /* 5. fact by fact */
  PARTS.push({ title: 'Fact by fact', least: 2, show(s, rows) {
    const few = rows.slice(0, 12), line = f => { const v = few.map(f.get), same = v.every(x => x != null && x === v[0]); return el('tr', { class: same ? 'same' : '' }, el('th', { scope: 'row' }, f.label, same && el('span', { class: 'dim' }, 'All the same')), v.map(x => el('td', {}, x == null ? '' : f.text(x)))); };
    s.append(el('div', { class: 'ex-scroll', tabindex: '0', role: 'region', 'aria-label': 'Facts compared' }, el('table', {}, el('thead', {}, el('tr', {}, el('td', {}), few.map(r => el('th', { scope: 'col' }, short(r))))), el('tbody', {}, A.fields.filter(f => f.id !== 'drawing').map(line)))), rows.length > 12 ? el('p', { class: 'dim' }, 'The first 12 are shown. The spreadsheet has them all.') : '');
  } });

  // A set that arrived by link: shown as a new collection, never mixed into the reader's own.
  X.receive = text => {
    const c = C.fromLink(text); if (!c || !c.ids.length) return;
    const same = C.list().find(o => o.name === c.name && o.ids.join() === c.ids.join()); if (same) C.use(same.key); else if (C.list().length === 1 && !C.now().ids.length) { C.rename(c.name); C.add(c.ids); } else C.make(c.name, c.ids);
    X.go({ view: 'collection' }, true);
  };
})();
