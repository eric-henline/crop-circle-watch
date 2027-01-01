/* detail.js: everything about one formation, over the page. Explore.open(id). */
(function () {
  'use strict';
  const X = window.Explore, A = window.Archive, { el } = A, box = document.getElementById('one'); let now = '';
  function address(id) { const p = new URLSearchParams(location.hash.slice(1)); if (id) p.set('id', id); else p.delete('id'); history.replaceState(null, '', location.pathname + (p.toString() ? '#' + p : '')); }
  X.open = id => {
    const r = A.get(id); if (!r) return; now = id;
    const words = el('div', {}), like = el('div', { class: 'ex-like' }), facts = A.fields.filter(f => f.id !== 'drawing' && f.get(r) != null);
    box.replaceChildren(el('div', { class: 'ex-one-in' },
      el('button', { type: 'button', class: 'btn ex-x', onclick: () => box.close() }, 'Close'),
      el('div', { class: 'ex-one-pic' }, A.picture(r, true), el('div', { class: 'ex-do' }, A.actionsFor(r).map(a => A.actionEl(a, r)))),
      el('div', { class: 'ex-one-txt' }, el('h2', {}, r.name), el('p', { class: 'dim' }, [r.when, r.place].filter(Boolean).join('. ') + '.'),
        el('dl', {}, facts.map(f => el('div', {}, el('dt', {}, f.label + (f.worked ? '*' : '')), el('dd', {}, f.text(f.get(r)))))), r.notice && el('p', {}, r.notice), facts.some(f => f.worked) && el('p', { class: 'dim' }, '* Worked out from the drawing by computer.'), words), like));
    if (!box.open) box.showModal(); box.scrollTop = 0; address(id);
    A.notes().then(n => { const note = n[id]; if (now !== id || !note) return; if (note[0]) words.append(el('h3', {}, 'From the record'), el('p', {}, note[0])); if (/^https?:\/\//.test(note[1])) words.append(el('p', {}, el('a', { href: note[1], target: '_blank', rel: 'noopener noreferrer' }, 'Original report'))); }).catch(() => {});
    if (r.glyph) window.Likeness.ready().then(L => {
      if (now !== id) return; const near = L.nearest(L.printOf(id), id).slice(0, 8);
      like.append(el('div', { class: 'row' }, el('h3', {}, 'Most like it'), el('button', { type: 'button', class: 'btn', onclick: () => { box.close(); X.go({ view: 'drawings', like: id, q: '', filters: {} }); X.sync(); } }, 'See them all'), el('button', { type: 'button', class: 'btn', onclick: e => { const n = A.collections.add([id].concat(near.map(h => h.r.id))); e.currentTarget.textContent = n ? 'Collected ' + n : 'Already collected'; } }, 'Collect these to compare')),
        el('ol', { class: 'ex-strip' }, near.map(h => el('li', {}, el('button', { type: 'button', class: 'ex-open', title: h.r.name, onclick: () => X.open(h.r.id) }, A.picture(h.r), el('span', {}, h.r.name + ', ' + h.r.year))))));
    }).catch(() => {});
  };
  box.addEventListener('close', () => { now = ''; address(''); }); box.addEventListener('click', e => { if (e.target === box) box.close(); });
  A.action({ id: 'like', label: 'Find similar', when: r => r.glyph, run: r => { if (box.open) box.close(); X.go({ view: 'drawings', like: r.id, q: '', filters: {} }); scrollTo(0, 0); } });
})();
