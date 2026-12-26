/* The small dots: one per formation, drawn on a canvas over the map. Where they would overlap they pack into
   a small round cluster; zooming in splits the clusters and the dots glide to their own places.
   Straw = we have a drawing, blue = no drawing yet, violet = Stonehenge.
   Pointing at (or tapping) a cluster opens it as bubbles, one per formation, with the drawing in it.
     o.items            { id, lat, lon, glyph, type, thumb, held, year, name, when, place }
     o.shown(x, z)      is this one a dot at this zoom?
     o.pictures(z)      { list, r }: placed formations drawn at this zoom, and the radius of their pictures, px
     o.free()           the part of the map nothing covers, px
     o.pick(id), o.zoom(items)                                                                            */
window.FormationDots = function (map, o) {
  'use strict';
  var BLUE = '#45d9ff', STRAW = '#f8e7a6', STONE = '#cf9bff', EDGE = 'rgba(4,20,30,.85)';
  var CAP = 37, GONE = 14.5;                    // most dots (or bubbles) in one cluster; no dots from this zoom on
  var still = window.matchMedia('(prefers-reduced-motion: reduce)');
  var holder = map.getCanvasContainer(), cv = document.createElement('canvas'), g = cv.getContext('2d');
  cv.className = 'fm-dots'; cv.setAttribute('aria-hidden', 'true'); holder.insertBefore(cv, map.getCanvas().nextSibling);

  // n places packed round a middle, one unit apart, the inner ones first: rings for a few, then a honeycomb.
  var lattice = [], packs = {};
  for (var q = -5; q <= 5; q++) for (var s = -5; s <= 5; s++) lattice.push([q + s / 2, s * Math.sqrt(3) / 2]);
  lattice.sort(function (a, b) { var d = Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]); return Math.abs(d) > 1e-6 ? d : Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]); });
  function pack(n) {
    if (packs[n]) return packs[n];
    var at = [], i;
    if (n > 1 && n < 6) for (i = 0; i < n; i++) at.push([Math.sin(2 * Math.PI * i / n) / (2 * Math.sin(Math.PI / n)), -Math.cos(2 * Math.PI * i / n) / (2 * Math.sin(Math.PI / n))]);
    else at = lattice.slice(0, n);
    var mx = 0, my = 0; at.forEach(function (p) { mx += p[0] / n; my += p[1] / n; });
    at = at.map(function (p) { return [p[0] - mx, p[1] - my]; });
    at.r = Math.max.apply(null, at.map(function (p) { return Math.hypot(p[0], p[1]); }));
    return packs[n] = at;
  }

  var dots = o.items.map(function (x) {
    return { x: x, mx: (x.lon + 180) / 360, my: (1 - Math.asinh(Math.tan(x.lat * Math.PI / 180)) / Math.PI) / 2,
             color: x.type === 'monument' ? STONE : x.glyph ? STRAW : BLUE, c: null, ox: 0, oy: 0, dx: 0, dy: 0, a: 0, on: false };
  });
  function size(z) { return z < 9 ? 3.4 + Math.max(0, z - 4) * 0.04 : Math.min(5, 3.6 + (z - 9) * 0.5); }      // one dot's radius
  function many(n) { return n <= 12 ? n : Math.min(CAP, Math.round(12 + 5 * Math.log2(n / 12))); }           // dots standing for n

  // Clusters for one zoom: join whatever would touch, until nothing does.
  var level = null, made = {}, groups = [];
  function build(z) {
    var W = 512 * Math.pow(2, z), r = size(z), list = [], spots = {};
    dots.forEach(function (d) {
      if (!o.shown(d.x, z)) return;
      var k = d.mx + ',' + d.my, c = spots[k];
      if (c) c.in.push(d); else list.push(spots[k] = { x: d.mx * W, y: d.my * W, in: [d] });
    });
    function reach(c) { var n = many(c.in.length); c.r = pack(n).r * (2 * r + 1) + r + (n === 1 ? 1 : 0); }
    list.forEach(reach);
    for (var joined = true; joined;) {
      joined = false; list.sort(function (a, b) { return b.in.length - a.in.length; });
      for (var i = 0; i < list.length; i++) {
        var a = list[i]; if (!a) continue;
        for (var j = i + 1; j < list.length; j++) {
          var b = list[j]; if (!b || Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r + 2) continue;
          var n = a.in.length, m = b.in.length; a.x = (a.x * n + b.x * m) / (n + m); a.y = (a.y * n + b.y * m) / (n + m);
          a.in = a.in.concat(b.in); reach(a); list[j] = null; joined = true;
        }
      }
      list = list.filter(Boolean);
    }
    // Step aside for the pictures of the placed formations, and then for each other.
    var big = o.pictures(z), pics = big.list.map(function (x) {
      return { x: (x.lon + 180) / 360 * W, y: (1 - Math.asinh(Math.tan(x.lat * Math.PI / 180)) / Math.PI) / 2 * W, r: big.r };
    });
    function part(c, b, share) {
      var dx = c.x - b.x, dy = c.y - b.y, need = b.r + c.r + 2; if (Math.abs(dx) >= need || Math.abs(dy) >= need) return;
      var d = Math.hypot(dx, dy), by = need - d; if (by <= 0.05) return; if (d < 0.01) { dx = 0; dy = d = 1; }
      c.x += dx / d * by * share; c.y += dy / d * by * share; b.x -= dx / d * by * (1 - share); b.y -= dy / d * by * (1 - share); moved = true;
    }
    for (var turn = 0, moved = pics.length > 0; moved && turn < 60; turn++) {
      moved = false;
      list.forEach(function (c, m) { for (var n = m + 1; n < list.length; n++) part(c, list[n], list[n].r / (c.r + list[n].r)); });
      list.forEach(function (c) { pics.forEach(function (b) { part(c, b, 1); }); });
    }
    return list.map(function (c) {
      var n = many(c.in.length), have = c.in.filter(function (d) { return d.x.glyph; }), none = c.in.filter(function (d) { return !d.x.glyph; });
      var k = Math.round(n * have.length / c.in.length); k = Math.max(have.length ? 1 : 0, Math.min(k, n - (none.length ? 1 : 0)));
      if (n === 1) k = have.length;
      return { lon: c.x / W * 360 - 180, lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * c.y / W))) * 180 / Math.PI, r: c.r, all: c.in,
               face: have.slice(0, k).concat(none.slice(0, n - k)), at: pack(n) };
    });
  }
  function regroup() {
    var z = map.getZoom(), lv = z >= GONE ? 'none' : (z < 7 ? Math.min(6.5, Math.round(z * 2) / 2) : Math.round(z * 2) / 2); if (lv === level) return;
    var first = level === null, was = new Map(); level = lv;
    groups.forEach(function (c) { was.set(c, map.project([c.lon, c.lat])); });
    groups = lv === 'none' ? [] : made[lv] || (made[lv] = build(lv));
    dots.forEach(function (d) { d.on = false; d.old = d.c; d.c = null; });
    groups.forEach(function (c) {
      var p = map.project([c.lon, c.lat]), gap = 2 * size(lv) + 1;
      c.all.forEach(function (d) { d.c = c; d.nx = d.ny = 0; });
      c.face.forEach(function (d, i) { d.on = true; d.nx = c.at[i][0] * gap; d.ny = c.at[i][1] * gap; });
      c.all.forEach(function (d) {
        var o1 = d.old && was.get(d.old);
        if (o1 && !first && !still.matches) { d.dx += o1.x + d.ox - p.x - d.nx; d.dy += o1.y + d.oy - p.y - d.ny; if (Math.hypot(d.dx, d.dy) > 400) d.dx = d.dy = 0; } else d.dx = d.dy = 0;
        d.ox = d.nx; d.oy = d.ny; if (first || still.matches) d.a = d.on ? 1 : 0;
      });
    });
  }

  var last = 0, queued = false;
  function later() { if (!queued) { queued = true; requestAnimationFrame(function () { queued = false; draw(); }); } }
  function draw() {
    regroup();
    var now = performance.now(), dt = Math.min(50, now - last), move = Math.exp(-dt / 80), fade = dt / 160, z = map.getZoom(), busy = false; last = now;
    var w = holder.clientWidth || window.innerWidth, h = map.getContainer().clientHeight, k = window.devicePixelRatio || 1; w = map.getContainer().clientWidth;
    if (cv.width !== Math.round(w * k) || cv.height !== Math.round(h * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k); cv.style.width = w + 'px'; cv.style.height = h + 'px'; }
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h); g.lineWidth = 1; g.strokeStyle = EDGE;
    var all = Math.max(0, Math.min(1, (GONE - z) * 2)), r = size(z);
    groups.forEach(function (c) {
      // Far out the world repeats sideways.
      c.px = (z < 4 ? [-360, 0, 360] : [0]).map(function (t) { return map.project([c.lon + t, c.lat]); })
        .filter(function (p) { return p.x > -90 && p.x < w + 90 && p.y > -90 && p.y < h + 90; });
      var rr = c.all.length === 1 ? r + 1 : r;
      c.all.forEach(function (d) {
        if (Math.abs(d.dx) + Math.abs(d.dy) > 0.3) { d.dx *= move; d.dy *= move; busy = true; } else d.dx = d.dy = 0;
        if (d.on ? d.a < 1 : d.a > 0) { d.a = Math.max(0, Math.min(1, d.a + (d.on ? fade : -fade))); busy = true; }
        if (!d.a || !c.px.length) return;
        g.globalAlpha = d.a * all; g.fillStyle = d.color;
        c.px.forEach(function (p) { g.beginPath(); g.arc(p.x + d.ox + d.dx, p.y + d.oy + d.dy, rr, 0, 7); g.fill(); g.stroke(); });
      });
    });
    if (busy) later();
  }
  map.on('render', draw); map.on('resize', later);

  // The cluster under a point, if any: reach is how far outside its edge still counts.
  function at(p, reach) {
    var best = null;
    groups.forEach(function (c) { (c.px || []).forEach(function (q) {
      var d = Math.hypot(q.x - p.x, q.y - p.y) - c.r, m = typeof reach === 'function' ? reach(c.all[0].x) : reach;
      if (d <= m && (!best || d < best.d)) best = { d: d, x: q.x, y: q.y, group: c, ids: c.all.map(function (e) { return e.x.id; }) };
    }); });
    return best;
  }

  // ---- the bubbles
  var box = null, of = null;
  function el(tag, cls, s) { var e = document.createElement(tag); if (cls) e.className = cls; if (s) e.textContent = s; return e; }
  // Leaving: the bubbles shrink back into the cluster, a little faster than they came.
  function hide() {
    var b = box; box = of = null; if (!b) return;
    if (still.matches) { b.remove(); return; }
    b.classList.add('going'); setTimeout(function () { b.remove(); }, 130);
  }
  function show(hit) {
    if (of === hit.group && box) return; hide(); of = hit.group;
    var xs = of.all.map(function (d) { return d.x; }).sort(function (a, b) { return !!b.glyph - !!a.glyph || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0); });
    var more = xs.length > CAP ? xs.length - CAP + 1 : 0, n = Math.min(CAP, xs.length), places = pack(n), f = o.free();
    var room = Math.min(f.right - f.left, f.bottom - f.top - 34), d = Math.max(26, Math.min(n === 1 ? 58 : n < 8 ? 50 : n < 20 ? 44 : 38, (room - 8) / (2 * places.r + 1.15) - 4)), gap = d + 4, R = places.r * gap + d / 2 + 6;
    box = el('div', 'fm-bubbles'); box.setAttribute('role', 'group');
    var near = xs[0].place.replace(/^(near|nr) /, '').split(',')[0], together = xs.every(function (x) { return x.place.indexOf(near) >= 0; });
    var title = xs.length === 1 ? nameOf(xs[0]) + why(xs[0]) : xs.length + ' formations' + (together ? ' near ' + near : ''), cap = el('span', 'fm-bubble-name', title);
    box.setAttribute('aria-label', title);
    xs.slice(0, more ? CAP - 1 : CAP).forEach(function (x, i) { add(x, i); });
    if (more) add(null, CAP - 1);
    function add(x, i) {
      var b = el('button', 'fm-bubble' + (!x ? ' more' : x.type === 'monument' ? ' stone' : x.glyph ? '' : x.thumb ? ' photo' : ' blank'), !x ? '+' + more : x.thumb ? '' : 'No Image'), say = x ? nameOf(x) + why(x) : 'Zoom in to see the other ' + more;
      b.type = 'button'; b.setAttribute('aria-label', say); b.style.cssText = 'width:' + d + 'px;height:' + d + 'px;left:' + (R + places[i][0] * gap - d / 2) + 'px;top:' + (R + places[i][1] * gap - d / 2) + 'px;font-size:' + (x && !x.thumb ? Math.max(8, d * 0.21) : Math.round(d * 0.3)) + 'px';
      if (x && x.thumb) { var im = el('img'); im.alt = ''; im.src = x.thumb; b.appendChild(im); }
      ['pointerenter', 'focus'].forEach(function (t) { b.addEventListener(t, function () { cap.textContent = say; }); });
      ['pointerleave', 'blur'].forEach(function (t) { b.addEventListener(t, function () { cap.textContent = title; }); });
      b.addEventListener('click', function () { var g0 = of; hide(); if (x) o.pick(x.id); else o.zoom(g0.all.map(function (e) { return e.x; })); });
      box.appendChild(b);
    }
    box.appendChild(cap);
    box.addEventListener('click', function (e) { e.stopPropagation(); }); box.addEventListener('dblclick', function (e) { e.stopPropagation(); });
    // Over the cluster, nudged to stay in the open part of the map.
    function keep(v, lo, hi) { return hi < lo ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)); }
    box.style.cssText = 'width:' + 2 * R + 'px;height:' + 2 * R + 'px;left:' + (keep(hit.x, f.left + R, f.right - R) - R) + 'px;top:' + (keep(hit.y, f.top + R, f.bottom - R - 30) - R) + 'px';
    box.style.transformOrigin = hit.x - parseFloat(box.style.left) + 'px ' + (hit.y - parseFloat(box.style.top)) + 'px';      // grows out of the cluster, and back into it
    holder.appendChild(box);
  }
  function why(x) { return x.thumb ? '' : x.held ? ' (photo not ours to show)' : ' (no photo found yet)'; }
  function nameOf(x) { return x.name + (x.year && x.name.indexOf(x.year) < 0 ? ', ' + x.year : ''); }
  map.on('movestart', hide);

  return {
    at: at, show: show, hide: hide,
    isOpen: function () { return !!box; },
    holds: function (t) { return !!box && box.contains(t); },
    refresh: function () { hide(); made = {}; level = null; later(); }
  };
};
