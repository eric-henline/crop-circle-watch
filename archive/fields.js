/* fields.js: what we know about a formation, described once.
   Each entry becomes a filter, a chart axis, a table column, a line in comparisons and a CSV column.

   Archive.field({
     id, label,
     kind:  'cat' (one of a few values) or 'num' (a number),
     get:   r => value, or null when it is not known,
     text:  v => how to write the value,
     order: (a, b) => sort for categories; the default is commonest first,
     bins:  for numbers, the edges a chart groups by,
     filter: false to keep it out of the filter column,
     worked: true when it is computed from the drawing, not reported. The pages say so.
   }) */
(function () {
  'use strict';
  const A = window.Archive, list = A.fields = [], num = (a, b) => a - b;
  A.field = f => { f.text = f.text || String; list.push(f); return f; };
  A.fieldBy = id => list.find(f => f.id === id);
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const FOLD = { 0: 'None found', 99: 'Round' }, drawn = (r, v) => r.glyph ? v : null;

  A.field({ id: 'year', label: 'Year', kind: 'num', get: r => r.year || null, bins: [1590, 1980, 1985, 1990, 1995, 2000, 2005, 2010, 2015, 2020, 2025, 2030], plain: true });
  A.field({ id: 'fold', label: 'Symmetry', kind: 'cat', get: r => drawn(r, r.fold), text: v => FOLD[v] || v + '-fold', order: (a, b) => (a || 98) - (b || 98), worked: true,
    about: 'How many times the design repeats as it is turned once round. \u201cNone found\u201d includes designs too rough to tell.' });
  A.field({ id: 'mirror', label: 'Mirror image', kind: 'cat', get: r => drawn(r, r.mirror), text: v => v ? 'Yes' : 'No', order: (a, b) => b - a, worked: true, about: 'Whether one half of the drawing mirrors the other.' });
  A.field({ id: 'area', label: 'County or country', kind: 'cat', get: r => r.area });
  A.field({ id: 'month', label: 'Month', kind: 'cat', get: r => r.month || null, text: v => MONTHS[v - 1], order: num });
  A.field({ id: 'crop', label: 'Crop', kind: 'cat', get: r => r.crop || null, text: v => ({ rape: 'Oilseed rape' })[v] || v[0].toUpperCase() + v.slice(1) });
  A.field({ id: 'size', label: 'Width', unit: 'm', kind: 'num', get: r => r.size || null, text: v => v + ' m', bins: [0, 25, 50, 75, 100, 150, 200, 301] });
  A.field({ id: 'pieces', label: 'Separate pieces', kind: 'num', get: r => drawn(r, r.pieces), bins: [0, 1, 2, 3, 5, 10, 20, 50, 1000], worked: true, about: 'Flattened areas that do not touch each other.' });
  A.field({ id: 'laid', label: 'Share flattened', unit: '%', kind: 'num', get: r => drawn(r, r.laid), text: v => v + '%', bins: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 101], worked: true, about: 'How much of the circle around the design is flattened.' });
  A.field({ id: 'placed', label: 'Location', kind: 'cat', get: r => r.sized === 'map' ? 'field' : 'area', text: v => v === 'field' ? 'Exact field' : 'General area' });
  A.field({ id: 'drawing', label: 'Drawing', kind: 'cat', get: r => r.glyph ? 1 : 0, text: v => v ? 'Has one' : 'Not yet', order: (a, b) => b - a });

  // Values a category takes, in its own order, with how many formations have each.
  A.tally = (f, rows) => {
    const m = new Map(); rows.forEach(r => { const v = f.get(r); if (v != null) m.set(v, (m.get(v) || 0) + 1); });
    return [...m].sort((a, b) => f.order ? f.order(a[0], b[0]) : b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  };
  // A number's groups as [low, high just below, label], cut to the ones in use.
  A.groups = (f, rows) => {
    const v = rows.map(f.get).filter(x => x != null); if (!v.length) return [];
    const lo = v.reduce((a, b) => Math.min(a, b)), hi = v.reduce((a, b) => Math.max(a, b));
    if (f.plain && hi - lo <= 24) return Array.from({ length: hi - lo + 1 }, (_, i) => [lo + i, lo + i + 1, String(lo + i)]);
    return f.bins.slice(0, -1).map((b, i) => [b, f.bins[i + 1]]).filter(b => b[1] > lo && b[0] <= hi)
      .map((b, i) => [b[0], b[1], f.plain && !i && b[1] - b[0] > 50 ? 'Before ' + b[1] : b[1] - b[0] === 1 ? String(b[0]) : b[1] > 300 && !f.plain ? b[0] + ' or more' : b[0] + ' to ' + (b[1] - 1)]);
  };
  /* filters: { q: 'words', fold: [6], year: [2000, 2010] }. Categories take a list, numbers a [from, to]. */
  A.filter = (rows, filters) => {
    const words = (filters.q || '').toLowerCase().split(/\s+/).filter(Boolean), on = list.filter(f => filters[f.id]);
    return rows.filter(r => {
      if (words.length) { const t = (r.name + ' ' + r.place + ' ' + r.area + ' ' + r.when + ' ' + (r.year || '')).toLowerCase(); if (!words.every(w => t.includes(w))) return false; }
      return on.every(f => { const v = f.get(r), w = filters[f.id]; return v != null && (f.kind === 'num' ? v >= w[0] && v <= w[1] : w.includes(v)); });
    });
  };
  // What a set shares that the rest of the archive mostly does not.
  A.common = rows => list.filter(f => f.kind === 'cat' && f.id !== 'drawing' && f.id !== 'placed').map(f => {
    const known = rows.filter(r => f.get(r) != null), top = A.tally(f, known).sort((a, b) => b[1] - a[1])[0]; if (!top || known.length < 3) return null;
    const all = A.all.filter(r => f.get(r) != null), base = all.filter(r => f.get(r) === top[0]).length / all.length;
    return { field: f, value: top[0], n: top[1], of: known.length, share: top[1] / known.length, base };
  }).filter(c => c && c.share >= 0.5).sort((a, b) => (b.share - b.base) - (a.share - a.base));

  const cell = v => { v = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(v) && isNaN(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };   // a leading = would run as a formula in a spreadsheet
  A.csv = (rows, extra) => {
    const cols = [['id', r => r.id], ['name', r => r.name], ['date', r => r.when], ['place', r => r.place]].concat(list.map(f => [f.label + (f.unit ? ' (' + f.unit + ')' : '') + (f.worked ? ' [from the drawing]' : ''), r => { const v = f.get(r); return v == null ? '' : f.kind === 'num' ? v : f.text(v); }]),
      [['latitude', r => r.lat], ['longitude', r => r.lon], ['location accurate to (km)', r => r.km]], extra || []);
    return '\ufeff' + [cols.map(c => cell(c[0]))].concat(rows.map(r => cols.map(c => cell(c[1](r))))).map(l => l.join(',')).join('\r\n');
  };
})();
