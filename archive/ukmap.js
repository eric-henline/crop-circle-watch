/* ukmap.js: the site's outline of Britain as a small map. Needs basemap.js.
     const m = UkMap(host, { label, onpick: (lon, lat) => {}, points: [{lon, lat, r}], onpoint: r => {}, marks: s => [svg elements] })
     m.draw()   m.see('all' | 'south')   s.xy(lon, lat) places a mark. */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg', W = 700, VIEWS = { all: { w: -6.2, e: 2.0, s: 49.85, n: 55.3 }, south: { w: -3.1, e: 0.6, s: 50.5, n: 52.1 } };
  const TOWNS = [['London', 51.507, -0.128], ['Bristol', 51.454, -2.588], ['Avebury', 51.428, -1.854], ['Stonehenge', 51.179, -1.826], ['Oxford', 51.752, -1.258], ['Winchester', 51.063, -1.308], ['Cambridge', 52.205, 0.119], ['Birmingham', 52.48, -1.9], ['York', 53.96, -1.08], ['Exeter', 50.722, -3.53], ['Edinburgh', 55.953, -3.188]];
  window.UkMap = function (host, opt) {
    const { el } = window.Archive, S = { view: 'all' }, svg = document.createElementNS(NS, 'svg'), swap = el('button', { type: 'button', class: 'btn uk-zoom', onclick: () => S.see(S.view === 'all' ? 'south' : 'all') });
    svg.setAttribute('class', 'uk-map'); svg.setAttribute('role', opt.onpick ? 'application' : 'group'); svg.setAttribute('aria-label', opt.label || 'Map of Britain'); if (opt.onpick) svg.setAttribute('tabindex', '0');
    const box = () => VIEWS[S.view], k = () => Math.cos((box().s + box().n) / 2 * Math.PI / 180), scale = () => W / ((box().e - box().w) * k()), H = () => (box().n - box().s) * scale();
    S.svg = svg; S.box = VIEWS.all;
    S.xy = (lon, lat) => [(lon - box().w) * k() * scale(), (box().n - lat) * scale()];
    S.inside = (lon, lat) => { const p = S.xy(lon, lat); return p[0] >= 0 && p[1] >= 0 && p[0] <= W && p[1] <= H(); };
    S.el = (t, a, text) => { const e = document.createElementNS(NS, t); Object.entries(a).forEach(([n, v]) => e.setAttribute(n, v)); if (text) e.textContent = text; return e; };
    S.draw = () => {
      const t = Math.max(12, 12 * W / (svg.clientWidth || W));           // place names stay readable however small the map is
      svg.setAttribute('viewBox', `0 0 ${W} ${H().toFixed(0)}`); svg.textContent = '';
      window.BASEMAP.britain.forEach(ring => {
        if (!Array.isArray(ring[0]) || (ring.every(p => p[1] < 51.2) && ring.some(p => p[0] > 0.5))) return;      // its corner of France
        svg.append(S.el('path', { class: 'uk-land', d: 'M' + ring.map(p => S.xy(p[0], p[1]).map(v => v.toFixed(1)).join(' ')).join('L') + 'Z' }));
      });
      TOWNS.filter(n => t < 17 || S.view === 'south' || !['Winchester', 'Avebury', 'Stonehenge', 'Oxford'].includes(n[0])).forEach(n => { const p = S.xy(n[2], n[1]); if (S.inside(n[2], n[1]) && p[0] < W - 60) svg.append(S.el('circle', { class: 'uk-dot', cx: p[0], cy: p[1], r: 2.5 }), S.el('text', { class: 'uk-town', x: p[0] + 6, y: p[1] + t / 3, style: 'font-size:' + t.toFixed(1) + 'px' }, n[0])); });
      if (opt.marks) svg.append(...opt.marks(S));
      swap.textContent = S.view === 'all' ? 'Zoom to the south' : 'Show all of Britain';
    };
    S.see = v => { if (VIEWS[v]) S.view = v; S.draw(); };
    const keep = (lon, lat) => [Math.max(VIEWS.all.w, Math.min(VIEWS.all.e, lon)), Math.max(VIEWS.all.s, Math.min(VIEWS.all.n, lat))];
    if (opt.onpick) {
      svg.classList.add('picks');
      svg.addEventListener('click', e => {
        const r = svg.getBoundingClientRect(), q = Math.min(r.width / W, r.height / H()), x = (e.clientX - r.left - (r.width - W * q) / 2) / q, y = (e.clientY - r.top - (r.height - H() * q) / 2) / q;
        opt.onpick(...keep(box().w + x / (k() * scale()), box().n - y / scale()));
      });
      svg.addEventListener('keydown', e => {
        const d = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1.5, 0], ArrowRight: [1.5, 0] }[e.key]; if (!d) return; e.preventDefault();
        const s = S.view === 'all' ? 0.1 : 0.04, p = opt.at && opt.at() || [(box().w + box().e) / 2, (box().s + box().n) / 2]; opt.onpick(...keep(p[0] + d[0] * s, p[1] + d[1] * s));
      });
    }
    host.append(el('div', { class: 'uk' }, svg, swap)); S.draw();
    let wide = svg.clientWidth; new ResizeObserver(() => { if (Math.abs(svg.clientWidth - wide) > 20) { wide = svg.clientWidth; S.draw(); } }).observe(svg); return S;
  };
  window.UkMap.holds = r => { const b = VIEWS.all; return !!r.uk && r.lon > b.w && r.lon < b.e && r.lat > b.s && r.lat < b.n; };
})();
