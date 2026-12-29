/* table.js: every known fact, one row each. Columns come from fields.js. */
(function () {
  'use strict';
  const X = window.Explore, A = window.Archive, { el } = A, PAGE = 100;
  X.view({ id: 'table', label: 'Table', show(host, rows) {
    const cols = [{ id: 'name', label: 'Formation', get: r => r.name, text: String }].concat(A.fields.filter(f => f.id !== 'drawing')), [by, way] = (X.state.opt.by || (X.sorted ? '' : 'year-down')).split('-'), c = cols.find(f => f.id === by);
    if (c) { const s = way === 'down' ? -1 : 1; rows = rows.slice().sort((a, b) => { const p = c.get(a), q = c.get(b); return p == null ? (q == null ? 0 : 1) : q == null ? -1 : (c.order ? c.order(p, q) : p < q ? -1 : p > q ? 1 : 0) * s; }); }
    const head = el('tr', {}, cols.map(f => el('th', { scope: 'col', 'aria-sort': f === c ? (way === 'down' ? 'descending' : 'ascending') : 'none', class: f.kind === 'num' ? 'num' : '' }, el('button', { type: 'button', class: 'plain', onclick: () => X.go({ opt: { by: f.id + '-' + (f === c && way === 'down' ? 'up' : f === c ? 'down' : f.kind === 'num' ? 'down' : 'up') } }, true) }, f.label, f === c && el('span', { 'aria-hidden': 'true' }, way === 'down' ? ' \u2193' : ' \u2191')))));
    const body = el('tbody', {}), more = el('button', { type: 'button', class: 'btn', onclick: () => add() }); let n = 0;
    const add = () => { rows.slice(n, n + PAGE).forEach(r => body.append(el('tr', {}, cols.map((f, i) => { if (!i) return el('th', { scope: 'row' }, el('button', { type: 'button', class: 'plain', onclick: () => X.open(r.id) }, r.name)); const v = f.get(r); return el('td', { class: f.kind === 'num' ? 'num' : '' }, v == null ? '' : f.text(v)); })))); n += PAGE; more.hidden = n >= rows.length; more.textContent = 'Show more (' + (rows.length - n) + ' left)'; };
    add(); host.append(el('div', { class: 'ex-scroll', tabindex: '0', role: 'region', 'aria-label': 'Table of formations' }, el('table', {}, el('thead', {}, head), body)), more);
  } });
})();
