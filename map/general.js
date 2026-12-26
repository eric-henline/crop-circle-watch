/* The "general location" view, for reports we cannot put on a field: greys and softens the map, rings
   the area it was reported from, and shows the drawing (or photo) in the middle. Not to scale.
   Where all we know is the country, the "area" is that country (countries.js), drawn lit over the softened map. */
window.GeneralArea = function (map) {
  'use strict';
  var COUNTRIES = window.MAP_COUNTRIES || {}, NS = 'http://www.w3.org/2000/svg';
  var root = map.getContainer(), before = root.querySelector('.fm-vignette'), r = null;
  function div(cls, parent) { var e = document.createElement('div'); e.className = cls; (parent || root).appendChild(e); return e; }
  var veil = div('fm-veil'), area = div('fm-area');
  root.insertBefore(veil, before); root.insertBefore(area, before);
  var svg = document.createElementNS(NS, 'svg'), shape = document.createElementNS(NS, 'path'), land = null, side = 160, most = 230, off = [0, 0];
  svg.setAttribute('class', 'fm-land'); svg.appendChild(shape); root.insertBefore(svg, area);
  var pin = div('fm-area-pin', area), ring = div('fm-area-ring', area), art = div('fm-area-art', area), label = div('fm-area-label', area);
  var img = document.createElement('img'); img.alt = ''; art.appendChild(img);
  veil.hidden = area.hidden = true; svg.style.display = 'none';

  // The country's outline follows the map: turned into web-map units once, then only moved and scaled.
  function merc(lon, lat) { return [(lon + 180) / 360, (1 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI) / 2]; }
  function outline(c) {
    if (c.d) return c;
    c.o = merc((c.box[0] + c.box[2]) / 2, (c.box[1] + c.box[3]) / 2);
    c.d = c.rings.map(function (g) {
      return 'M' + g.map(function (p) { var m = merc(p[0], p[1]); return ((m[0] - c.o[0]) * 1e4).toFixed(1) + ' ' + ((m[1] - c.o[1]) * 1e4).toFixed(1); }).join('L') + 'Z';
    }).join('');
    return c;
  }
  function whole(x) { return x.km > 100 && COUNTRIES[x.iso] || null; }
  // Satellite tiles for one place abroad at a time (tiles/near). The box must match bake_abroad.py: it only bakes these.
  function nearBox(x) {
    var town = x.km <= 10, dx = (town ? 38 : 260) / (111.32 * Math.cos(x.lat * Math.PI / 180)), dy = (town ? 22 : 150) / 111.32;
    return [x.lon - dx, x.lat - dy, x.lon + dx, x.lat + dy];
  }
  var nearId = '';
  function ground(x) {
    if (!x.iso || whole(x) || nearId === x.lat + ',' + x.lon) return;
    if (!map.isStyleLoaded() && !map.getLayer('s2')) { map.once('style.load', function () { if (r === x) ground(x); }); return; }
    if (nearId) { map.removeLayer('near'); map.removeSource('near'); }
    nearId = x.lat + ',' + x.lon; var town = x.km <= 10;
    map.addSource('near', { type: 'raster', tiles: ['tiles/near/{z}/{x}/{y}.jpg?v=1'], tileSize: 256, minzoom: town ? 9 : 5, maxzoom: town ? 10 : 7, bounds: nearBox(x) });
    map.addLayer({ id: 'near', type: 'raster', source: 'near', paint: { 'raster-fade-duration': 200 } }, 's2');
  }
  function mpp(lat, z) { return 40075016.7 * Math.cos(lat * Math.PI / 180) / (512 * Math.pow(2, z)); }
  function place() {
    if (!r) return;
    if (land) {
      var q = map.project([(land.box[0] + land.box[2]) / 2, (land.box[1] + land.box[3]) / 2]), k = 512 * Math.pow(2, map.getZoom()) / 1e4;
      shape.setAttribute('transform', 'translate(' + q.x.toFixed(1) + ' ' + q.y.toFixed(1) + ') rotate(' + -map.getBearing() + ') scale(' + k + ')');
    }
    var p = map.project([r.lon, r.lat]), rad = r.km * 1000 / mpp(r.lat, map.getZoom());
    area.style.transform = 'translate(' + p.x + 'px,' + p.y + 'px)';
    ring.hidden = !!land || rad > 4000; if (!ring.hidden) ring.style.width = ring.style.height = 2 * rad + 'px';
    var s = land ? side : Math.round(Math.min(most, Math.max(72, rad * 1.25)));
    art.style.width = art.style.height = s + 'px'; var far = land && !art.hidden, dx = far ? off[0] : 0, dy = far ? off[1] : 0;
    pin.hidden = !land || (far && Math.hypot(dx, dy) < s / 2);      // not on top of the picture
    art.style.left = label.style.left = dx + 'px'; art.style.top = dy + 'px';
    label.style.top = dy + (art.hidden ? (land ? 12 : -14) : s / 2 + 8) + 'px';
  }
  map.on('move', place); map.on('resize', place);
  return {
    // The view that shows a whole country in a w x h px window: { lon, lat, zoom }. Null when we know more than the country.
    country: function (x, w, h) {
      var c = whole(x); if (!c) return null;
      var a = merc(c.box[0], c.box[3]), b = merc(c.box[2], c.box[1]), y = (a[1] + b[1]) / 2;
      var zoom = Math.max(map.getMinZoom(), Math.min(7.5, Math.log2(0.86 * Math.min(w / (b[0] - a[0]), h / (b[1] - a[1])) / 512))), k = 512 * Math.pow(2, zoom), m = merc(x.lon, x.lat);
      // The picture sits over the place, nudged so that it and its label stay in the open part of the map.
      side = Math.round(Math.max(72, Math.min(130, 0.26 * Math.min(w, h))));
      var px = (m[0] - (a[0] + b[0]) / 2) * k, py = (m[1] - y) * k, mx = Math.max(0, w / 2 - Math.max(side / 2, 120) - 8), my = h / 2 - side / 2 - 8;
      off = [Math.max(-mx, Math.min(mx, px)) - px, Math.max(-Math.max(0, my), Math.min(Math.max(0, my - 48), py)) - py];
      return { lon: (c.box[0] + c.box[2]) / 2, lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI, zoom: zoom };
    },
    // Zoom at which the whole ring fits in a w x h px window.
    zoomFor: function (x, w, h) {
      return Math.max(4, Math.min(x.grid ? 14.4 : x.iso ? 10.6 : 13.5, Math.log2(mpp(x.lat, 0) / (2 * x.km * 1000 / (0.78 * Math.max(160, Math.min(w, h)))))));
    },
    show: function (x) {
      r = x; var c = whole(x); land = c ? outline(c) : null; ground(x); svg.style.display = land ? '' : 'none'; if (land) shape.setAttribute('d', land.d);
      veil.classList.toggle('far', !!land); root.classList.toggle('far', !!land); root.classList.add('area'); var src = x.glyph || x.thumb;
      if (src) img.src = src + '?v=' + (x.gv || 3); else img.removeAttribute('src');
      art.hidden = !src; art.classList.toggle('photo', !x.glyph);
      label.textContent = (x.km > 10 ? 'Somewhere in ' : /\bnear\b/.test(x.place) ? 'Around ' : 'Somewhere near ') + x.place;
      veil.hidden = area.hidden = false; place();
    },
    // Is a point of the map on the drawing (or, without one, on the label)?
    hit: function (p) {
      if (!r) return false;
      var o = root.getBoundingClientRect(), x = p.x + o.left, y = p.y + o.top;
      return [art, label].some(function (e) { var b = e.getBoundingClientRect(); return b.width > 0 && x >= b.left && x <= b.right && y >= b.top && y <= b.bottom; });
    },
    // The drawing never outgrows the open part of the map, h px high. With very little of it, the name would
    // not fit either; the card has it anyway.
    space: function (h, unnamed) { label.hidden = unnamed; most = Math.max(56, Math.min(230, h - (unnamed ? 6 : 58))); place(); },
    far: function () { return !!land; },
    hide: function () { r = land = null; svg.style.display = 'none'; root.classList.remove('far', 'area'); veil.hidden = area.hidden = true; }
  };
};
