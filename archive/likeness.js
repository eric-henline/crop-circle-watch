/* likeness.js: how alike two drawings are, whichever way round they are turned.
   Mask -> blurred fill and blurred outline -> rings and spokes about the centre -> the size of each
   ring's Fourier terms. Turning or mirroring a design moves only the phase, which is dropped. */
(function () {
  'use strict';
  var L = window.Likeness = {}, N = L.N = 80, RINGS = 20, SPOKES = 64, TERMS = 13, TAU = Math.PI * 2;
  var COS = [], SIN = [];
  for (var k = 0; k < TERMS; k++) { COS[k] = []; SIN[k] = []; for (var s = 0; s < SPOKES; s++) { COS[k][s] = Math.cos(k * s * TAU / SPOKES); SIN[k][s] = Math.sin(k * s * TAU / SPOKES); } }
  L.unpack = function (b64) {
    var b = atob(b64), m = new Float32Array(N * N);
    for (var i = 0; i < m.length; i++) m[i] = b.charCodeAt(i >> 3) >> (7 - (i & 7)) & 1;
    return m;
  };
  function soften(a) {                // 1-2-1, both ways, twice
    for (var p = 0; p < 4; p++) {
      var t = new Float32Array(N * N), d = p % 2 ? N : 1;
      for (var i = 0; i < N * N; i++) t[i] = (a[i] * 2 + (a[i - d] || 0) + (a[i + d] || 0)) / 4;
      a = t;
    }
    return a;
  }
  function edge(m) {
    var e = new Float32Array(N * N);
    for (var y = 1; y < N - 1; y++) for (var x = 1; x < N - 1; x++) { var i = y * N + x; e[i] = m[i] !== m[i + 1] || m[i] !== m[i + N] ? 1 : 0; }
    return e;
  }
  function rings(a) {
    var out = new Float32Array(RINGS * TERMS), c = (N - 1) / 2, v = new Float32Array(SPOKES);
    for (var r = 0; r < RINGS; r++) {
      var R = (r + 0.5) / RINGS * N / 2 / 1.0;
      for (var s = 0; s < SPOKES; s++) {
        var x = c + Math.cos(s * TAU / SPOKES) * R, y = c + Math.sin(s * TAU / SPOKES) * R, ix = Math.min(N - 2, Math.max(0, Math.floor(x))), iy = Math.min(N - 2, Math.max(0, Math.floor(y))), fx = x - ix, fy = y - iy, i = iy * N + ix;
        v[s] = (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + N] * (1 - fx) + a[i + N + 1] * fx) * fy;
      }
      for (var k = 0; k < TERMS; k++) {
        var re = 0, im = 0; for (s = 0; s < SPOKES; s++) { re += v[s] * COS[k][s]; im += v[s] * SIN[k][s]; }
        // outer rings cover more ground; the turning terms carry the design, so they count for more than the average
        out[r * TERMS + k] = Math.sqrt(Math.hypot(re, im) / SPOKES) * Math.sqrt((r + 1) / RINGS) * (k ? 1.25 : 0.8);
      }
    }
    return out;
  }
  function unit(v, w) { var t = 0, i; for (i = 0; i < v.length; i++) t += v[i] * v[i]; t = w / (Math.sqrt(t) || 1); for (i = 0; i < v.length; i++) v[i] *= t; return v; }
  L.print = function (m) {
    var a = unit(rings(soften(m)), 0.8), b = unit(rings(soften(edge(m))), 0.6), v = new Float32Array(a.length * 2);
    v.set(a); v.set(b, a.length); return v;
  };
  L.alike = function (p, q) { var t = 0; for (var i = 0; i < p.length; i++) t += p[i] * q[i]; return t; };   // 1 = the same
  // Where a loaded drawing sits in its picture: middle and furthest point, as build_archive.py frames it.
  var frames = {};
  L.frame = function (im) {
    if (frames[im.src]) return frames[im.src];
    var w = im.naturalWidth, h = im.naturalHeight, c = document.createElement('canvas'), x0 = w, y0 = h, x1 = 0, y1 = 0, r = 0, x, y; c.width = w; c.height = h;
    var g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); var d = g.getImageData(0, 0, w, h).data;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 127) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) if (d[(y * w + x) * 4 + 3] > 127) r = Math.max(r, Math.hypot(x - cx, y - cy));
    return frames[im.src] = { x: cx, y: cy, r: r * 1.03 };
  };
  // a canvas of any size, cropped and centred as the archive's masks are (build_archive.py)
  L.fromCanvas = function (cv) {
    var w = cv.width, d = cv.getContext('2d').getImageData(0, 0, w, w).data, x0 = w, y0 = w, x1 = -1, y1 = -1, x, y, r = 0;
    for (y = 0; y < w; y++) for (x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 127) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 - x0 < w * 0.04 && y1 - y0 < w * 0.04) return null;
    var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) if (d[(y * w + x) * 4 + 3] > 127) r = Math.max(r, Math.hypot(x - cx, y - cy));
    r *= 1.03;
    var c = document.createElement('canvas'); c.width = c.height = N;
    var g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    g.drawImage(cv, cx - r, cy - r, 2 * r, 2 * r, 0, 0, N, N);
    var p = g.getImageData(0, 0, N, N).data, m = new Float32Array(N * N);
    for (var i = 0; i < N * N; i++) m[i] = p[i * 4 + 3] > 90 ? 1 : 0;
    return m;
  };

  /* ---- the archive's own drawings ---- */
  var prints = null, masks = null, usual = null;
  // Every drawing shares a good deal with every other. Taking the average drawing away first leaves what sets one apart.
  function own(v) { var o = new Float32Array(v.length), t = 0, i; for (i = 0; i < v.length; i++) { o[i] = v[i] - usual[i]; t += o[i] * o[i]; } t = Math.sqrt(t) || 1; for (i = 0; i < v.length; i++) o[i] /= t; return o; }
  // Everything needed to compare: resolves once every drawing has its fingerprint (a fraction of a second, once a page).
  L.ready = function () {
    return L._ready = L._ready || window.Archive.masks().then(function (m) {
      masks = m; prints = new Map(); window.Archive.drawn.forEach(function (r) { prints.set(r.id, L.print(L.unpack(m[r.id]))); });
      prints.forEach(function (v) { usual = usual || new Float32Array(v.length); for (var i = 0; i < v.length; i++) usual[i] += v[i] / prints.size; });
      prints.forEach(function (v, id) { prints.set(id, own(v)); }); return L;
    });
  };
  L.printOf = function (id) { return prints.get(id); };
  L.printFrom = function (mask) { return own(L.print(mask)); };        // a sketch, on the same footing as the archive's
  L.between = function (a, b) { return L.alike(prints.get(a), prints.get(b)); };
  // nearest first: [{r, alike}]
  L.nearest = function (print, skip) {
    return window.Archive.drawn.filter(function (r) { return r.id !== skip; }).map(function (r) { return { r: r, alike: L.alike(print, prints.get(r.id)) }; }).sort(function (a, b) { return b.alike - a.alike; });
  };
  /* Families: the drawing with most close relatives founds one and takes them; then the next, until none has two. */
  L.families = function (rows, least) {
    var ids = rows.filter(function (r) { return r.glyph; }), n = ids.length, near = ids.map(function () { return []; }), free = ids.map(function () { return true; }), out = [], i, j;
    for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) { var s = L.between(ids[i].id, ids[j].id); if (s >= least) { near[i].push([j, s]); near[j].push([i, s]); } }
    for (;;) {
      var best = -1, most = 1;
      for (i = 0; i < n; i++) if (free[i]) { var c = near[i].filter(function (p) { return free[p[0]]; }).length; if (c > most) { most = c; best = i; } }
      if (best < 0) return out;
      var kin = near[best].filter(function (p) { return free[p[0]]; }).sort(function (a, b) { return b[1] - a[1]; });
      free[best] = false; kin.forEach(function (p) { free[p[0]] = false; });
      out.push([ids[best]].concat(kin.map(function (p) { return ids[p[0]]; })));
    }
  };
  /* How to turn b so it lies best on a: {deg, flip, overlap}. As CSS: rotate(deg) scaleX(-1).
     Overlap is the shared ground over all the ground either covers. */
  function polar(m) {
    var R = 38, T = 180, out = new Float32Array(R * T), c = (N - 1) / 2;
    for (var r = 0; r < R; r++) for (var t = 0; t < T; t++) out[r * T + t] = m[Math.round(c + Math.sin(t * TAU / T) * (r + 0.5)) * N + Math.round(c + Math.cos(t * TAU / T) * (r + 0.5))];
    return out;
  }
  L.align = function (ida, idb) {
    var R = 38, T = 180, a = polar(L.unpack(masks[ida])), b = polar(L.unpack(masks[idb])), best = { overlap: -1 };
    for (var f = 0; f < 2; f++) for (var d = 0; d < T; d++) {
      var both = 0, any = 0;
      for (var r = 0; r < R; r++) for (var t = 0; t < T; t++) {
        var p = a[r * T + t], u = (f ? T * 1.5 - t + d : t - d + T) % T, q = b[r * T + u];
        if (p && q) both += r + 0.5; if (p || q) any += r + 0.5;
      }
      if (both / any > best.overlap + 1e-6) best = { deg: d * 2, flip: !!f, overlap: both / any };
    }
    return best;
  };
})();
