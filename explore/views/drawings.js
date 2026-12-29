/* drawings.js: the archive as pictures. */
(function () {
  'use strict';
  const X = window.Explore, A = window.Archive, SORT = { new: ['Newest first', (a, b) => (b.year || 0) - (a.year || 0) || (b.month || 0) - (a.month || 0)], old: ['Oldest first', (a, b) => (a.year || 9999) - (b.year || 9999) || (a.month || 13) - (b.month || 13)], wide: ['Widest first', (a, b) => (b.size || 0) - (a.size || 0)], name: ['Name', (a, b) => a.name.localeCompare(b.name)] };
  X.view({ id: 'drawings', label: 'Drawings', show(host, rows) {
    const drawn = rows.filter(r => r.glyph), by = SORT[X.state.opt.sort] ? X.state.opt.sort : 'new';
    if (!X.sorted) {
      host.append(A.el('div', { class: 'row ex-tools' }, X.pick('Sort by', Object.entries(SORT).map(([k, v]) => [k, v[0]]), by, v => X.go({ opt: { sort: v } }, true)), drawn.length < rows.length && A.el('span', { class: 'dim' }, A.plural(drawn.length, 'has a drawing', 'have a drawing') + '; the rest are in the table.')));
      drawn.sort(SORT[by][1]);
    }
    if (drawn.length) X.cards(host, drawn); else host.append(A.el('p', { class: 'dim' }, 'None of these has a drawing yet. The table lists them.'));
  } });
})();
