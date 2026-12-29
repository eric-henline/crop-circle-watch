/* explore.js: the page's state, filter column and tabs.
   The address holds the state, so any search can be bookmarked, shared or stepped back through:
     #view=chart&fold=6&year=2000..2010&q=barbury     #like=<id>     #id=<id>     #set=<collection>     #draw
   A view is Explore.view({ id, label: text or () => text, show(host, rows, page), own: true if the filters do not apply }). */
(function () {
  'use strict';
  const A = window.Archive, { el } = A, L = window.Likeness, $ = id => document.getElementById(id), views = [], X = window.Explore = {};
  const S = X.state = { view: 'drawings', q: '', filters: {}, like: '', opt: {} };      // opt: whatever a view wants kept, such as the chart's axis
  X.view = v => views.push(v);
  let sketch = null, pad = null, shown = 0;

  /* ---- address <-> state ---- */
  const list = f => f.kind === 'num' ? v => { const m = /^(\d+)\.\.(\d+)$/.exec(v); return m ? [+m[1], +m[2]] : null; }
    : v => { const known = new Set(A.all.map(f.get)); const w = v.split('~').map(x => known.has(+x) && x !== '' ? +x : x).filter(x => known.has(x)); return w.length ? w : null; };
  function read() {
    const p = new URLSearchParams(location.hash.slice(1)); S.view = 'drawings'; S.q = p.get('q') || ''; S.filters = {}; S.opt = {}; S.like = A.get(p.get('like')) && A.get(p.get('like')).glyph ? p.get('like') : '';
    if (views.some(v => v.id === p.get('view'))) S.view = p.get('view');
    A.fields.forEach(f => { const v = p.get(f.id) && list(f)(p.get(f.id)); if (v) S.filters[f.id] = v; });
    p.forEach((v, k) => { if (k.startsWith('o-')) S.opt[k.slice(2)] = v; });
    return p;
  }
  function write(push) {
    const p = new URLSearchParams(); if (S.view !== 'drawings') p.set('view', S.view); if (S.q) p.set('q', S.q); if (S.like) p.set('like', S.like);
    Object.entries(S.filters).forEach(([k, v]) => p.set(k, A.fieldBy(k).kind === 'num' ? v.join('..') : v.join('~')));
    Object.entries(S.opt).forEach(([k, v]) => p.set('o-' + k, v));
    history[push ? 'pushState' : 'replaceState'](null, '', location.pathname + (p.toString() ? '#' + p : ''));
  }
  // The one way to change anything: Explore.go({ view, q, like, filters, opt }).
  X.go = (change, keep) => {
    if (change.filters) S.filters = Object.assign({}, S.filters, change.filters); if (change.opt) S.opt = Object.assign({}, S.opt, change.opt);
    ['view', 'q', 'like'].forEach(k => { if (k in change) S[k] = change[k]; });
    Object.keys(S.filters).forEach(k => { if (!S.filters[k] || (Array.isArray(S.filters[k]) && !S.filters[k].length)) delete S.filters[k]; });
    if ('like' in change && change.like) { sketch = null; if (pad) pad.clear(); }
    write(!keep); sync(); draw();
  };
  X.clear = () => { S.q = ''; S.filters = {}; S.like = ''; sketch = null; if (pad) pad.clear(); write(true); sync(); draw(); };

  /* ---- what is being looked at ---- */
  function rows() {
    const r = A.filter(A.all, Object.assign({ q: S.q }, S.filters));
    if (!S.like && !sketch) return { rows: r, sorted: false };
    const inside = new Set(r), hits = L.nearest(sketch || L.printOf(S.like), S.like).filter(h => inside.has(h.r));
    return { rows: hits.map(h => h.r), sorted: true };
  }
  function draw() {
    const v = views.find(x => x.id === S.view), me = ++shown, host = $('view');
    const needs = S.like || sketch || v.compares ? L.ready() : Promise.resolve();
    needs.then(() => {
      if (me !== shown) return; const got = rows(); X.rows = got.rows; X.sorted = got.sorted;
      const like = S.like && A.get(S.like), any = Object.keys(S.filters).length || S.q || like || sketch;
      $('summary').replaceChildren(); $('summary').hidden = !!v.own;
      if (!v.own) {
        $('summary').append(el('h2', {}, like ? 'Most like ' + like.name + (like.year ? ', ' + like.year : '') : sketch ? 'Most like your sketch' : A.plural(got.rows.length, 'formation')),
          el('div', { class: 'row' }, chips(), any && el('button', { class: 'plain', type: 'button', onclick: X.clear }, 'Clear all'),
            got.rows.length > 0 && el('button', { class: 'plain', type: 'button', onclick: () => A.save('crop-circles.csv', A.csv(got.rows), 'text/csv') }, 'Download as a spreadsheet')));
      }
      host.replaceChildren(); host.className = 'v-' + v.id; host.setAttribute('aria-labelledby', 'tab-' + v.id);
      if (!got.rows.length && !v.own) { host.append(el('p', { class: 'dim' }, 'Nothing matches all of that. Take a filter off to widen it.')); return; }
      v.show(host, got.rows, X);
    }).catch(e => { console.error(e); if (me === shown) host.replaceChildren(el('p', {}, 'Part of the archive did not load. Check the connection and reload the page.')); });
  }
  X.draw = draw;
  function chips() {
    const chip = (text, off) => el('button', { class: 'ex-chip', type: 'button', 'aria-label': 'Remove filter: ' + text, onclick: off }, text, el('span', { 'aria-hidden': 'true' }, '\u00d7'));
    return Object.entries(S.filters).map(([id, v]) => { const f = A.fieldBy(id); return chip(f.label + ': ' + (f.kind === 'num' ? v[0] === v[1] ? f.text(v[0]) : f.text(v[0]) + ' to ' + f.text(v[1]) : v.map(f.text).join(' or ')), () => X.go({ filters: { [id]: null } })); });
  }

  /* ---- the card for one formation, used by every view ---- */
  X.card = (r, extra) => el('li', { class: 'ex-card' }, el('button', { class: 'ex-open', type: 'button', onclick: () => X.open(r.id) }, A.picture(r), el('b', {}, r.name), el('span', {}, [r.year || 'Year not known', r.area].join(', '))),
    el('div', { class: 'ex-do' }, A.actionsFor(r).filter(a => a.id !== 'map').map(a => A.actionEl(a, r))), extra);
  X.cards = (host, rows, most = 60) => {        // a page at a time
    const ol = el('ol', { class: 'ex-grid' }), more = el('button', { class: 'btn', type: 'button', onclick: () => add() }); let n = 0; host.append(ol, more);
    function add() { rows.slice(n, n + most).forEach(r => ol.append(X.card(r))); n = Math.min(rows.length, n + most); more.hidden = n >= rows.length; more.textContent = 'Show more (' + (rows.length - n).toLocaleString('en-GB') + ' left)'; }
    add();
  };
  X.pick = (label, options, value, fn) => el('label', { class: 'ex-pick' }, label, el('select', { onchange: e => fn(e.target.value) }, options.map(([v, t]) => el('option', { value: v, selected: v === value }, t))));

  /* ---- filter column, built from the field list ---- */
  const boxes = [];
  function side() {
    const host = $('side'), words = el('input', { type: 'search', placeholder: 'Name, place or year', 'aria-label': 'Search by name, place or year', oninput: () => { clearTimeout(words._t); words._t = setTimeout(() => X.go({ q: words.value.trim() }, true), 160); } });
    boxes.push(() => { if (document.activeElement !== words) words.value = S.q; });
    const drawBox = el('details', { class: 'ex-f', id: 'drawBox' }, el('summary', {}, 'Search by drawing')), room = el('div', {}); drawBox.append(room);
    drawBox.addEventListener('toggle', () => {
      if (!drawBox.open || pad) return; let t = 0;
      const look = () => { clearTimeout(t); t = setTimeout(() => L.ready().then(() => { const m = pad.empty() ? null : L.fromCanvas(pad.ink); sketch = m && L.printFrom(m); S.like = ''; if (S.view === 'collection') S.view = 'drawings'; write(false); sync(); draw(); }), 130); };
      room.append(el('p', { class: 'dim' }, 'Draw what you remember. Size and direction do not matter.')); pad = window.DrawPad(room, { tools: ['brush', 'line', 'disc', 'ring', 'erase'], repeat: true, label: 'Draw a shape to find formations like it', onchange: look });
    });
    const filters = el('details', { class: 'ex-filters', open: matchMedia('(min-width: 901px)').matches }, el('summary', {}, 'Filters'));
    A.fields.filter(f => f.filter !== false).forEach(f => filters.append(f.kind === 'num' ? numbers(f) : choices(f)));
    host.append(words, drawBox, filters);
  }
  const about = f => (f.about || f.worked) && el('p', { class: 'dim ex-about' }, [f.about, f.worked && 'Worked out from the drawing by computer, so it can be wrong.'].filter(Boolean).join(' '));
  function choices(f) {
    const all = A.tally(f, A.all), body = el('div', { class: 'ex-opts' }), box = el('details', { class: 'ex-f', open: ['fold'].includes(f.id) }, el('summary', {}, f.label), about(f), body); let full = false;
    const paint = () => {
      const on = S.filters[f.id] || [], rest = Object.assign({}, S.filters); delete rest[f.id];
      const now = new Map(A.tally(f, A.filter(A.all, Object.assign({ q: S.q }, rest)))), show = full || all.length <= 9 ? all : all.filter((v, i) => i < 7 || on.includes(v[0]));
      body.replaceChildren(...show.map(([v]) => el('button', { type: 'button', class: 'ex-opt', disabled: !now.get(v) && !on.includes(v), 'aria-pressed': String(on.includes(v)), onclick: () => X.go({ filters: { [f.id]: on.includes(v) ? on.filter(x => x !== v) : on.concat(v) } }) }, el('span', {}, f.text(v)), el('span', { class: 'n' }, (now.get(v) || 0).toLocaleString('en-GB')))));
      if (show.length < all.length) body.append(el('button', { type: 'button', class: 'plain', onclick: () => { full = true; paint(); } }, 'All ' + all.length));
    };
    boxes.push(paint); return box;
  }
  function numbers(f) {
    const v = A.all.map(f.get).filter(x => x != null), lo = Math.min(...v), hi = Math.max(...v), a = el('input', { type: 'number', min: lo, max: hi, placeholder: String(lo), 'aria-label': f.label + ', from' }), b = el('input', { type: 'number', min: lo, max: hi, placeholder: String(hi), 'aria-label': f.label + ', to' });
    const set = () => { let p = a.value === '' ? lo : Math.max(0, Math.round(+a.value)), q = b.value === '' ? hi : Math.max(0, Math.round(+b.value)); if (p > q) [p, q] = [q, p]; X.go({ filters: { [f.id]: a.value === '' && b.value === '' ? null : [p, q] } }); };
    a.onchange = b.onchange = set; boxes.push(() => { const w = S.filters[f.id]; a.value = w && w[0] !== lo ? w[0] : ''; b.value = w && w[1] !== hi ? w[1] : ''; });
    return el('details', { class: 'ex-f' }, el('summary', {}, f.label), about(f), el('div', { class: 'ex-range' }, a, el('span', {}, 'to'), b, f.unit && el('span', {}, f.unit)), v.length < A.all.length && el('p', { class: 'dim ex-about' }, 'Known for ' + A.plural(v.length, 'formation') + '.'));
  }
  function sync() {
    boxes.forEach(f => f());
    $('tabs').querySelectorAll('button').forEach(b => { const v = views.find(x => x.id === b.dataset.view), on = v.id === S.view; b.textContent = typeof v.label === 'function' ? v.label() : v.label; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
  }
  X.sync = sync;

  X.boot = () => {
    side();
    views.forEach(v => $('tabs').append(el('button', { type: 'button', role: 'tab', class: 'btn', id: 'tab-' + v.id, 'aria-controls': 'view', 'data-view': v.id, onclick: () => X.go({ view: v.id }) })));
    $('tabs').addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; const i = views.findIndex(v => v.id === S.view), v = views[(i + d + views.length) % views.length]; X.go({ view: v.id }); $('tab-' + v.id).focus(); });
    const start = () => {
      const p = read(); if (S.like || p.has('set')) { sketch = null; if (pad) pad.clear(); }       // stepping back keeps a sketch: it is still on the pad
      sync(); draw();
      if (p.has('draw')) $('drawBox').open = true;
      if (p.get('set')) X.receive(p.get('set'));
      if (A.get(p.get('id'))) X.open(p.get('id'));
    };
    addEventListener('popstate', start); addEventListener('hashchange', () => { if (/[#&](id|set|draw)\b/.test(location.hash)) start(); }); A.collections.on(sync); start();
  };
})();
