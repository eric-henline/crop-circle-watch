/* The list panel: what is on the map right now, with search, filters, groups and sorting.
   map.js gives it the items and the visible part of the map; it calls back when one is picked or the
   filters change (so the markers can follow). */
window.SiteList = function (o) {
  'use strict';
  var map = o.map, items = o.items, $ = function (id) { return document.getElementById(id); };
  var ol = $('siteList'), box = $('filters'), query = null, scope = 'view', drawn = '', currentId = '';
  var DEF = { group: 'year', sort: 'best' }, f = { group: DEF.group, sort: DEF.sort, where: {}, land: {}, era: {}, has: {}, size: {} };
  var COUNTIES = ['Wiltshire', 'Hampshire', 'Dorset', 'Somerset', 'Oxfordshire', 'Berkshire', 'Cambridgeshire', 'Essex', 'Surrey', 'Hertfordshire',
    'Buckinghamshire', 'Worcestershire', 'Gloucestershire', 'Staffordshire', 'Warwickshire', 'Bedfordshire', 'Kent', 'Sussex', 'Devon', 'Scotland'];
  function el(tag, cls, s) { var e = document.createElement(tag); if (cls) e.className = cls; if (s) e.textContent = s; return e; }
  items.forEach(function (x) {
    x.land = x.country ? 'abroad' : 'uk';
    x.county = x.country || COUNTIES.filter(function (c) { return x.place.indexOf(c) >= 0; }).pop() || 'Elsewhere in the UK';
    x.era = !x.year ? '' : x.year >= 2020 ? '2020s' : x.year >= 2010 ? '2010s' : x.year >= 2000 ? '2000s' : x.year >= 1990 ? '1990s' : 'older';
    x.band = !x.size ? '' : x.size < 50 ? 's' : x.size <= 100 ? 'm' : 'l';
    x.find = [x.name, x.place, x.country, x.when, x.year || ''].join(' ');
  });

  // ---- which ones
  function any(set) { return Object.keys(set).some(function (k) { return set[k]; }); }
  function passes(x) {
    return (!any(f.where) || f.where[x.type]) && (!any(f.land) || f.land[x.land]) && (!any(f.era) || f.era[x.era]) && (!any(f.size) || f.size[x.band]) &&
           (!f.has.glyph || x.glyph) && (!f.has.photo || x.photo);
  }
  function km(a, c) {
    var k = Math.cos(c.lat * Math.PI / 180), dx = (a.lon - c.lng) * 111.32 * k, dy = (a.lat - c.lat) * 111.32;
    return Math.sqrt(dx * dx + dy * dy);
  }
  function inView(x, v) { var p = map.project([x.lon, x.lat]); return p.x >= v.left && p.x <= v.right && p.y >= v.top && p.y <= v.bottom; }

  // ---- order and groups
  function worth(x) { return x.type !== 'report' ? 0 : x.glyph ? 1 : x.photo ? 2 : 3; }      // most to look at first
  var SORT = {
    best: function (a, b) { return worth(a) - worth(b); },
    'new': function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; },
    old: function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; },
    name: function (a, b) { return a.name.localeCompare(b.name); },
    size: function (a, b) { return (b.size || 0) - (a.size || 0); },
    near: function (a, b) { return a.km - b.km; }
  };
  var SURE = { site: ['Exact field', 0], report: ['General location', 1], monument: ['Monument', 2] };
  function groupOf(x) {
    if (f.group === 'sure') return SURE[x.type];
    if (f.group === 'county') return [x.county, x.county === 'Elsewhere in the UK' ? '~' : (x.country ? '}' : '') + x.county];
    if (f.group === 'year') return x.type === 'monument' ? ['Monument', 9999] : [String(x.year || 'Year unknown'), f.sort === 'old' ? x.year : -x.year];
    return ['', 0];
  }
  function row(x, far) {
    var li = el('li'), b = el('button', 'fm-item'), pic = el('span', 'fm-pic ' + x.type + (x.thumb ? '' : ' none')), t = el('span');
    b.type = 'button'; b.dataset.id = x.id; if (x.id === currentId) b.setAttribute('aria-current', 'true');
    if (x.thumb) { var im = el('img', x.glyph ? '' : 'photo'); im.alt = ''; im.loading = 'lazy'; im.src = x.thumb; pic.appendChild(im); }
    t.appendChild(el('span', 't', x.name));
    var bits = [f.group === 'year' && x.type === 'report' && x.when === String(x.year) ? '' : x.when, x.size ? x.size + '\u00a0m' : '', x.type === 'report' ? 'general location' : x.type === 'monument' ? 'not a crop circle' : ''];
    if (far || f.sort === 'near') bits.push((x.km < 10 ? x.km.toFixed(1) : Math.round(x.km)) + '\u00a0km away');
    t.appendChild(el('span', 's', bits.filter(Boolean).join(' · ')));
    b.appendChild(pic); b.appendChild(t); li.appendChild(b); return li;
  }
  function heading(s, n) { var h = el('li', 'fm-year', s); if (n) h.appendChild(el('span', 'n', String(n))); return h; }

  function draw(force) {
    var c = map.getCenter(), v = o.view(), pass = items.filter(passes);
    items.forEach(function (x) { x.km = km(x, c); });
    var here = pass.filter(function (x) { return inView(x, v); });
    var hits = query ? pass.filter(query) : scope === 'view' ? here : pass, near = [];
    if (!query && scope === 'view' && here.length < 4) {        // zoomed right in: offer the neighbours instead of an empty list
      near = pass.filter(function (x) { return here.indexOf(x) < 0; }).sort(SORT.near).slice(0, 6);
    }
    $('scopeView').lastElementChild.textContent = here.length; $('scopeAll').lastElementChild.textContent = pass.length;
    $('scopeView').setAttribute('aria-pressed', String(scope === 'view' && !query)); $('scopeAll').setAttribute('aria-pressed', String(scope === 'all' || !!query));
    hits = hits.slice().sort(SORT['new']).sort(SORT[f.sort]);
    // Do nothing if the answer is the same, so a small pan never moves the list under the pointer.
    var key = [f.group, f.sort, !!query].concat(hits.map(function (x) { return x.id; }), '|', near.map(function (x) { return x.id; })).join();
    if (key === drawn && !force) return hits.length;
    drawn = key; ol.textContent = '';
    var groups = {}, order = [];
    hits.forEach(function (x) { var g = groupOf(x); if (!groups[g[0]]) { groups[g[0]] = { k: g[1], rows: [] }; order.push(g[0]); } groups[g[0]].rows.push(x); });
    order.sort(function (a, b) { a = groups[a].k; b = groups[b].k; return a < b ? -1 : a > b ? 1 : 0; });
    order.forEach(function (g) { if (g) ol.appendChild(heading(g, groups[g].rows.length)); groups[g].rows.forEach(function (x) { ol.appendChild(row(x)); }); });
    if (!hits.length && !query) ol.appendChild(el('li', 'fm-none', pass.length ? 'None in this part of the map.' : 'Nothing matches these filters.'));
    if (near.length) { ol.appendChild(heading('Nearest to here')); near.forEach(function (x) { ol.appendChild(row(x, true)); }); }
    return hits.length;
  }
  ol.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) o.pick(b.dataset.id); });

  // ---- controls
  $('scopeView').addEventListener('click', function () { scope = 'view'; if (query && o.clearSearch) o.clearSearch(); draw(); $('panelBody').scrollTop = 0; });
  $('scopeAll').addEventListener('click', function () { scope = 'all'; draw(); $('panelBody').scrollTop = 0; });
  $('filterToggle').addEventListener('click', function () {
    if ($('panel').classList.contains('closed')) { o.openPanel(); box.hidden = false; } else box.hidden = !box.hidden;
    this.setAttribute('aria-expanded', String(!box.hidden)); if (!box.hidden) $('panelBody').scrollTop = 0; });
  function sync() {
    var n = ['where', 'land', 'era', 'has', 'size'].reduce(function (t, k) { return t + Object.keys(f[k]).filter(function (v) { return f[k][v]; }).length; }, 0);
    box.querySelectorAll('[data-f]').forEach(function (b) { b.setAttribute('aria-pressed', String(!!f[b.dataset.f][b.dataset.v])); });
    $('filterCount').textContent = n || ''; $('filterCount').hidden = !n; $('filterReset').disabled = !n && f.group === DEF.group && f.sort === DEF.sort;
    $('groupBy').value = f.group; $('sortBy').value = f.sort;
    draw(); o.onFilter(n ? passes : null);
  }
  box.addEventListener('click', function (e) {
    var b = e.target.closest('[data-f]'); if (!b) return;
    f[b.dataset.f][b.dataset.v] = !f[b.dataset.f][b.dataset.v]; sync();
  });
  $('groupBy').addEventListener('change', function () { f.group = this.value; sync(); });
  $('sortBy').addEventListener('change', function () {
    f.sort = this.value;
    if (/name|size|near/.test(f.sort)) f.group = 'none'; else if (f.group === 'none') f.group = 'year';     // a ranking reads best as one list
    sync();
  });
  $('filterReset').addEventListener('click', function () { f = { group: DEF.group, sort: DEF.sort, where: {}, land: {}, era: {}, has: {}, size: {} }; sync(); });
  map.on('moveend', function () { draw(); });

  return {
    draw: draw, ready: sync,
    search: function (hit, grid) {                                // null shows the map's own list again
      query = hit && function (x) { return hit(x.find) || (grid.length > 2 && x.grid && x.grid.indexOf(grid) === 0); };
      return draw();
    },
    mark: function (id) {
      currentId = id;
      ol.querySelectorAll('button').forEach(function (b) { if (b.dataset.id === id) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    }
  };
};
