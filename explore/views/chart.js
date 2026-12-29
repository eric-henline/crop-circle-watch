/* chart.js: count formations by any field, split by any other. Click a bar to look at just those. */
(function () {
  'use strict';
  const X = window.Explore, A = window.Archive, { el } = A, MAIN = 5, ROWS = 18;
  // A value keeps its colour whatever the filters do: colours go to the archive's five commonest values, the rest are "Other".
  function series(f) {
    const top = A.tally(f, A.all).sort((a, b) => b[1] - a[1]).slice(0, MAIN).map(x => x[0]), order = A.tally(f, A.all).map(x => x[0]).filter(v => top.includes(v)), more = A.tally(f, A.all).length > MAIN;
    return { list: order.map((v, i) => ({ name: f.text(v), color: `var(--cat-${i + 1})`, has: r => f.get(r) === v })).concat(more ? [{ name: 'Other', color: 'var(--text-2)', has: r => f.get(r) != null && !order.includes(f.get(r)) }] : [], { name: 'Not known', color: 'var(--div-mid)', has: r => f.get(r) == null }) };
  }
  function groups(f, rows) {
    if (f.kind === 'num') return A.groups(f, rows).map(([lo, hi, label]) => ({ label, has: r => { const v = f.get(r); return v != null && v >= lo && v < hi; }, filter: [lo, hi - 1] }));
    const all = A.tally(f, rows), show = f.order ? all : all.slice(0, ROWS), left = all.slice(show.length).map(x => x[0]);
    return show.map(([v]) => ({ label: f.text(v), has: r => f.get(r) === v, filter: [v] })).concat(left.length ? [{ label: left.length + ' others', has: r => left.includes(f.get(r)), filter: left }] : []);
  }
  const nice = m => { const p = Math.pow(10, Math.floor(Math.log10(m || 1))), s = [1, 2, 5, 10].find(k => m / (k * p) <= 4) || 10; return Math.max(1, s * p); };

  X.view({ id: 'chart', label: 'Chart', show(host, rows) {
    const o = X.state.opt, f = A.fieldBy(o.x) || A.fieldBy('year'), cats = A.fields.filter(c => c.kind === 'cat' && c !== f), sp = cats.find(c => c.id === o.split), share = !!sp && o.as === 'share', set = opt => X.go({ opt }, true);
    host.append(el('div', { class: 'row ex-tools' }, X.pick('Count by', A.fields.map(c => [c.id, c.label]), f.id, v => set({ x: v })), X.pick('Split by', [['', 'Nothing']].concat(cats.map(c => [c.id, c.label])), sp ? sp.id : '', v => set({ split: v })),
      sp && X.pick('Show', [['count', 'How many'], ['share', 'Share of each bar']], share ? 'share' : 'count', v => set({ as: v }))));
    const gs = groups(f, rows).map(g => Object.assign(g, { rows: rows.filter(g.has) })), known = gs.reduce((t, g) => t + g.rows.length, 0), cols = f.kind === 'num' || f.id === 'month';
    if (!known) { host.append(el('p', { class: 'dim' }, f.label + ' is not known for any of these.')); return; }
    const parts = (sp ? series(sp).list : [{ name: 'Formations', color: 'var(--seq-3)', has: () => true }]).filter(s => rows.some(r => s.has(r) && f.get(r) != null));
    const top = Math.max(...gs.map(g => g.rows.length)), step = share ? 25 : nice(top), max = share ? 100 : Math.ceil(top / step) * step, tip = el('div', { class: 'ch-tip', hidden: true });
    if (sp) host.append(el('ul', { class: 'ch-key', 'aria-label': sp.label }, parts.map(s => el('li', {}, el('i', { style: 'background:' + s.color }), s.name))));
    const ticks = []; for (let t = 0; t <= max; t += step) ticks.push(t);
    const size = cols ? 'height' : 'width', side = cols ? 'bottom' : 'left';
    const bars = gs.map(g => {
      const n = g.rows.length, bits = parts.map(s => ({ s, n: g.rows.filter(s.has).length })).filter(b => b.n), whole = share ? (n ? 100 : 0) : n;
      const words = g.label + ': ' + A.plural(n, 'formation') + (sp && n ? '. ' + bits.map(b => b.s.name + ' ' + b.n + (share ? ' (' + Math.round(b.n / n * 100) + '%)' : '')).join(', ') : '');
      const b = el('button', { type: 'button', class: 'ch-bar', disabled: !n, 'aria-label': words + '. Show these.', onclick: () => X.go({ view: 'drawings', filters: { [f.id]: g.filter } }) },
        el('span', { class: 'ch-track' }, el('span', { class: 'ch-fill', style: `${size}:${whole / max * 100}%` }, bits.map(k => el('i', { style: `flex:${k.n};background:${k.s.color}` }))), (!cols || gs.length <= 14) && n > 0 && el('b', { style: `${side}:${whole / max * 100}%` }, n.toLocaleString('en-GB'))), el('span', { class: 'ch-name' }, g.label));
      const show = () => { tip.replaceChildren(el('b', {}, g.label + ': ' + n.toLocaleString('en-GB')), ...(sp ? bits.map(k => el('span', {}, el('i', { style: 'background:' + k.s.color }), k.s.name + ' ' + k.n + (share ? ', ' + Math.round(k.n / n * 100) + '%' : ''))) : [])); tip.hidden = false; const h = plot.getBoundingClientRect(), r = b.getBoundingClientRect(); tip.style.left = Math.max(0, Math.min(h.width - tip.offsetWidth, r.left - h.left + (cols ? r.width / 2 - tip.offsetWidth / 2 : 160))) + 'px'; tip.style.top = (cols ? -8 : r.bottom - h.top + 2) + 'px'; };
      b.addEventListener('pointerenter', show); b.addEventListener('focus', show); ['pointerleave', 'blur'].forEach(t => b.addEventListener(t, () => { tip.hidden = true; })); return b;
    });
    const plot = el('div', { class: 'ch ' + (cols ? 'ch-cols' : 'ch-rows') + (gs.length > 14 ? ' tight' : '') }, el('div', { class: 'ch-grid', 'aria-hidden': 'true' }, ticks.map(t => el('span', { style: `${side}:${t / max * 100}%` }, t.toLocaleString('en-GB') + (share ? '%' : '')))), bars, tip);
    host.append(el('h3', {}, (share ? 'Share' : 'Formations') + ' by ' + f.label.toLowerCase() + (sp ? ', split by ' + sp.label.toLowerCase() : '')), plot);
    const lost = rows.length - known;
    host.append(el('p', { class: 'dim' }, [lost && f.label + ' is not known for ' + A.plural(lost, 'formation') + ', left out here.', 'These are the ones in this archive, not every one ever reported, so some years and places are fuller than others.', (f.worked || (sp && sp.worked)) && 'Shapes are worked out from the drawings by computer, so some will be wrong.'].filter(Boolean).join(' ')));
  } });
})();
