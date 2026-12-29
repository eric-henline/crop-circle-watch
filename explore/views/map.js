/* map.js: where the ones being looked at were found, in Britain. */
(function () {
  'use strict';
  const X = window.Explore, A = window.Archive, { el } = A;
  X.view({ id: 'map', label: 'Places', show(host, rows) {
    const uk = rows.filter(window.UkMap.holds), spots = new Map(), tip = el('p', { class: 'dim ex-tip', 'aria-live': 'polite' }), list = el('div', {});
    uk.forEach(r => { const k = r.lat.toFixed(2) + ',' + r.lon.toFixed(2); if (!spots.has(k)) spots.set(k, []); spots.get(k).push(r); });
    const rest = () => { tip.textContent = A.plural(uk.length, 'formation') + ' in Britain at ' + A.plural(spots.size, 'place') + (rows.length > uk.length ? ', and ' + (rows.length - uk.length) + ' elsewhere, not shown here' : '') + '. Bigger dots hold more.'; };
    const say = at => { const y = at.map(r => r.year).filter(Boolean); return at[0].place + ': ' + A.plural(at.length, 'formation') + (y.length ? ', ' + (Math.min(...y) === Math.max(...y) ? y[0] : Math.min(...y) + ' to ' + Math.max(...y)) : ''); };
    const open = at => { list.replaceChildren(el('h3', {}, say(at))); X.cards(list, at, 24); list.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
    const wrap = el('div', { class: 'ex-map' }); host.append(tip, wrap, list); rest();
    const m = window.UkMap(wrap, { label: 'Places in Britain where these formations were found', marks: s => [...spots.values()].filter(at => s.inside(at[0].lon, at[0].lat)).sort((a, b) => b.length - a.length).map(at => {
      const p = s.xy(at[0].lon, at[0].lat), c = s.el('circle', { class: 'ex-spot', cx: p[0], cy: p[1], r: Math.max(4.5, 3.5 * Math.sqrt(at.length)), tabindex: 0, role: 'button', 'aria-label': say(at) });
      c.addEventListener('pointerenter', () => { tip.textContent = say(at); }); c.addEventListener('focus', () => { tip.textContent = say(at); }); c.addEventListener('pointerleave', rest);
      c.addEventListener('click', () => open(at)); c.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(at); } }); return c;
    }) });
    if (uk.length && uk.filter(r => r.lat < 52.1 && r.lat > 50.5 && r.lon > -3.1).length / uk.length > 0.8) m.see('south');
  } });
})();
