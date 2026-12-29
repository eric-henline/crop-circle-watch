/* groups.js: drawings that look alike, sorted into families by likeness.js. */
(function () {
  'use strict';
  const X = window.Explore, A = window.Archive, { el } = A, C = A.collections;
  X.view({ id: 'groups', label: 'Look-alikes', compares: true, show(host, rows) {
    const HOW = { loose: ['Loosely alike', 0.5], usual: ['Alike', 0.6], close: ['Very alike', 0.7] }, how = HOW[X.state.opt.alike] ? X.state.opt.alike : 'usual', all = window.Likeness.families(rows, HOW[how][1]);
    host.append(el('div', { class: 'row ex-tools' }, X.pick('Group drawings that are', Object.entries(HOW).map(([k, v]) => [k, v[0].toLowerCase()]), how, v => X.go({ opt: { alike: v } }, true)),
      el('span', { class: 'dim' }, all.length ? A.plural(all.length, 'group') + ', ' + A.plural(all.reduce((t, f) => t + f.length, 0), 'drawing') + '. Sorted by shape alone, by computer, so expect some odd neighbours.' : '')));
    if (!all.length) host.append(el('p', { class: 'dim' }, 'No three of these are that much alike. Try grouping more loosely.'));
    all.forEach(f => {
      const years = f.map(r => r.year).filter(Boolean), lo = Math.min(...years), hi = Math.max(...years), hot = A.common(f).find(c => ['fold', 'area', 'month', 'crop'].includes(c.field.id) && !(c.field.id === 'fold' && !c.value)), ol = el('ol', { class: 'ex-strip' });
      const say = !hot ? '' : hot.field.text(hot.value) + (hot.field.id === 'fold' && hot.value && hot.value !== 99 ? ' symmetry' : '') + ' in ' + hot.n + ' of ' + hot.of;
      const add = el('button', { type: 'button', class: 'btn', onclick: () => { const n = C.add(f.map(r => r.id)); add.textContent = n ? 'Collected ' + n : 'Already collected'; } }, 'Collect all ' + f.length);
      f.slice(0, 40).forEach(r => ol.append(el('li', {}, el('button', { type: 'button', class: 'ex-open', title: r.name + ', ' + r.year, onclick: () => X.open(r.id) }, A.picture(r), el('span', {}, r.year || '')))));
      host.append(el('section', { class: 'ex-family' }, el('div', { class: 'row' }, el('h3', {}, A.plural(f.length, 'drawing') + ', ' + (lo === hi ? lo : lo + ' to ' + hi)), hot && el('span', { class: 'dim' }, say), add), ol));
    });
  } });
})();
