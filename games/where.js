/* where.js: see a drawing, mark where in Britain it was found and set the year. */
(function () {
  'use strict';
  const A = window.Archive, { el } = A, PLACE = 60, YEAR = 40, wilts = r => r.area === 'Wiltshire';
  // Being inside the report's own doubt counts as spot on. After that the points halve every 40 km, and every 4 years.
  const score = (r, at, year) => { const far = A.km(at, [r.lon, r.lat]), off = Math.abs(year - r.year); return { far, off, points: Math.round(PLACE * Math.pow(0.5, Math.max(0, far - Math.max(5, r.km)) / 40)) + Math.round(YEAR * Math.pow(0.5, off / 4)) }; };
  window.Games.add({
    id: 'where', title: 'Where was it found?', line: 'Mark the map where you think this one appeared, and set the year.', rounds: 5, most: PLACE + YEAR, score,
    needs: () => window.BASEMAP ? null : A.script('basemap.js'),
    pool: () => A.drawn.filter(r => r.uk && r.year >= 1990 && r.km <= 5),
    fits: (r, set) => !set.some(o => o.year === r.year) && !(wilts(r) && set.filter(wilts).length >= 3),       // Wiltshire is two thirds of the archive
    round(host, r, done) {
      let pin = null, over = false; const last = new Date().getFullYear(), out = el('output', {}, '2008'), year = el('input', { type: 'range', min: 1990, max: last, value: 2008, 'aria-label': 'Year', oninput: () => { out.textContent = year.value; } });
      const go = el('button', { type: 'button', class: 'btn main', disabled: true, onclick: () => {
        const s = score(r, pin, +year.value); over = true; year.disabled = true; go.hidden = true; if (!map.inside(r.lon, r.lat)) map.see('all'); else map.draw();
        done({ points: s.points, text: (s.far <= Math.max(5, r.km) ? 'Right place' : Math.round(s.far) + ' km away') + ', ' + (s.off ? A.plural(s.off, 'year') + ' out' : 'right year') + '.' });
      } }, 'Mark the map first');
      const spot = el('div', { class: 'gm-spot' }); host.append(el('div', { class: 'gm-two' }, el('div', { class: 'gm-side' }, el('img', { class: 'ar-pic', src: A.link.glyph(r), alt: 'The drawing to place', draggable: false }), el('label', { class: 'gm-year' }, el('span', { class: 'dim' }, 'Year'), out, year), go), spot));
      const map = window.UkMap(spot, { label: 'Map of Britain. Click, or use the arrow keys, to mark your guess.', at: () => pin, onpick: (lon, lat) => { if (over) return; pin = [lon, lat]; go.disabled = false; go.textContent = 'Lock it in'; map.draw(); },
        marks: s => { if (!pin) return []; const a = s.xy(...pin), b = s.xy(r.lon, r.lat), me = s.el('circle', { class: 'gm-guess', cx: a[0], cy: a[1], r: 8 }); return over ? [s.el('line', { class: 'gm-line', x1: a[0], y1: a[1], x2: b[0], y2: b[1] }), s.el('circle', { class: 'gm-truth', cx: b[0], cy: b[1], r: 10 }), me] : [me]; } });
    }
  });
})();
