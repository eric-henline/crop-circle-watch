/* formation.js: a real formation's drawing as a Fieldcraft shape.
   The object only names its drawing (`src`), so designs stay small. The picture
   is studied once (study), then painted at any size and angle (picture).
   Lay direction is worked out, not recorded: round areas get the game's
   concentric rings, the rest lies along its nearest edge. */
(function () {
  'use strict';
  var F = CC.formation = {}, byId = {}, studies = {}, TAU = Math.PI * 2, PAD = 1.03;
  F.list = (window.ARCHIVE_INDEX || []).filter(function (r) { return r.glyph; });      // ../archive/data/index.js
  F.list.forEach(function (s) { byId[s.id] = s; });
  F.get = function (id) { return Object.prototype.hasOwnProperty.call(byId, id) ? byId[id] : null; };

  /* ---- studying a drawing ---- */
  // squared distance to the nearest zero, one row or column (Felzenszwalb and Huttenlocher)
  function edt1(f, n, d, v, z) {
    var k = 0, q, s; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
    for (q = 1; q < n; q++) {
      do { s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); } while (s <= z[k] && --k > -1);
      k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
    }
    for (q = 0, k = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
  }
  function distance(a, S) {
    var g = new Float32Array(S * S), f = new Float64Array(S), d = new Float64Array(S), v = new Int32Array(S), z = new Float64Array(S + 1), x, y;
    for (var i = 0; i < S * S; i++) g[i] = a[i] > 0.5 ? 1e9 : 0;
    for (x = 0; x < S; x++) { for (y = 0; y < S; y++) f[y] = g[y * S + x]; edt1(f, S, d, v, z); for (y = 0; y < S; y++) g[y * S + x] = d[y]; }
    for (y = 0; y < S; y++) { for (x = 0; x < S; x++) f[x] = g[y * S + x]; edt1(f, S, d, v, z); for (x = 0; x < S; x++) g[y * S + x] = Math.sqrt(d[x]); }
    return g;
  }
  function blur(a, S, r) {           // box blur, twice, both ways
    var t = new Float32Array(S * S), w = 2 * r + 1;
    for (var pass = 0; pass < 4; pass++) {
      var sx = pass % 2 ? S : 1, sy = pass % 2 ? 1 : S;
      for (var j = 0; j < S; j++) {
        var sum = 0, o = j * sy;
        for (var k = -r; k <= r; k++) sum += a[o + Math.max(0, Math.min(S - 1, k)) * sx];
        for (var i = 0; i < S; i++) {
          t[o + i * sx] = sum / w;
          sum += a[o + Math.min(S - 1, i + r + 1) * sx] - a[o + Math.max(0, i - r) * sx];
        }
      }
      var q = a; a = t; t = q;
    }
    return a;
  }
  // the largest circles that fit and are really round: mostly standing crop just outside them
  function findDiscs(a, d, S) {
    var peaks = [], min = S * 0.012, out = [], x, y;
    for (y = 2; y < S - 2; y++) for (x = 2; x < S - 2; x++) {
      var i = y * S + x, v = d[i];
      if (v > min && v >= d[i - 1] && v >= d[i + 1] && v >= d[i - S] && v >= d[i + S]) peaks.push([v, x, y]);
    }
    peaks.sort(function (p, q) { return q[0] - p[0]; });
    for (var n = 0; n < peaks.length && out.length < 150; n++) {
      var p = peaks[n], R = p[0];
      if (out.some(function (o) { return Math.hypot(o.x - p[1], o.y - p[2]) < o.r + R * 0.5; })) continue;
      var laid = 0;
      for (var k = 0; k < 48; k++) {
        var px = Math.round(p[1] + Math.cos(k * TAU / 48) * (R * 1.12 + 1.5)), py = Math.round(p[2] + Math.sin(k * TAU / 48) * (R * 1.12 + 1.5));
        if (px >= 0 && py >= 0 && px < S && py < S && a[py * S + px] > 0.5) laid++;
      }
      if (laid <= 13) out.push({ x: p[1], y: p[2], r: R });
    }
    return out;
  }
  // outlines, by marching squares on every third pixel; for the tape when tracing
  function findOutlines(a, S) {
    var st = 3, n = Math.floor(S / st), next = {}, lines = [];
    function v(i, j) { return i < 0 || j < 0 || i >= n || j >= n ? 0 : a[j * st * S + i * st]; }
    function cut(i, j, i2, j2) { var p = v(i, j), q = v(i2, j2), t = (0.5 - p) / (q - p); return [(i + (i2 - i) * t) * st, (j + (j2 - j) * t) * st]; }
    var CASES = { 1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 5: [[3, 0], [1, 2]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]], 9: [[2, 0]], 10: [[0, 1], [2, 3]], 11: [[2, 1]], 12: [[1, 3]], 13: [[1, 0]], 14: [[0, 3]] };
    for (var j = -1; j < n; j++) for (var i = -1; i < n; i++) {
      var c = (v(i, j) > 0.5 ? 1 : 0) | (v(i + 1, j) > 0.5 ? 2 : 0) | (v(i + 1, j + 1) > 0.5 ? 4 : 0) | (v(i, j + 1) > 0.5 ? 8 : 0);
      (CASES[c] || []).forEach(function (e) {
        var ends = e.map(function (s) {
          return s === 0 ? ['h' + i + ',' + j, cut(i, j, i + 1, j)] : s === 1 ? ['v' + (i + 1) + ',' + j, cut(i + 1, j, i + 1, j + 1)]
            : s === 2 ? ['h' + i + ',' + (j + 1), cut(i, j + 1, i + 1, j + 1)] : ['v' + i + ',' + j, cut(i, j, i, j + 1)];
        });
        next[ends[0][0]] = { to: ends[1][0], p: ends[0][1] };
      });
    }
    Object.keys(next).forEach(function (k) {
      if (!next[k]) return;
      var pts = [], at = k;
      while (next[at]) { pts.push(next[at].p); var t = next[at].to; next[at] = null; at = t; }
      if (pts.length > 5) lines.push(pts);
    });
    return lines;
  }

  function study(img) {
    var w = img.naturalWidth, h = img.naturalHeight, c = document.createElement('canvas'), x, y, i;
    c.width = w; c.height = h;
    var g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    var p = g.getImageData(0, 0, w, h).data, x0 = w, y0 = h, x1 = 0, y1 = 0, r = 0;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) if (p[(y * w + x) * 4 + 3] > 127) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) if (p[(y * w + x) * 4 + 3] > 127) r = Math.max(r, Math.hypot(x - cx, y - cy));
    var S = w >= 1000 ? 1024 : 768, k = S / (2 * r * PAD);
    c.width = c.height = S; g.imageSmoothingQuality = 'high';
    g.setTransform(k, 0, 0, k, S / 2 - cx * k, S / 2 - cy * k); g.drawImage(img, 0, 0);
    p = g.getImageData(0, 0, S, S).data;
    var a = new Float32Array(S * S), laid = 0;
    for (i = 0; i < S * S; i++) { a[i] = p[i * 4 + 3] / 255; if (a[i] > 0.5) laid++; }
    var d = distance(a, S), xx = new Float32Array(S * S), xy = new Float32Array(S * S), yy = new Float32Array(S * S);
    for (y = 1; y < S - 1; y++) for (x = 1; x < S - 1; x++) {
      i = y * S + x; if (!d[i]) continue;
      var gx = d[i + 1] - d[i - 1], gy = d[i + S] - d[i - S];
      xx[i] = gx * gx; xy[i] = gx * gy; yy[i] = gy * gy;
    }
    // across a path the two edges pull opposite ways; squared, they agree on its direction
    var br = Math.round(S * 0.007); xx = blur(xx, S, br); xy = blur(xy, S, br); yy = blur(yy, S, br);
    var ang = new Float32Array(S * S);
    for (y = 0; y < S; y++) for (x = 0; x < S; x++) {
      i = y * S + x;
      var t = 0.5 * Math.atan2(2 * xy[i], xx[i] - yy[i]) + Math.PI / 2, ux = x - S / 2, uy = y - S / 2;
      // one way round the centre; a spoke runs outward
      if (Math.cos(t) * (-uy + 0.4 * ux) + Math.sin(t) * (ux + 0.4 * uy) < 0) t += Math.PI;
      ang[i] = t;
    }
    return { S: S, a: a, ang: ang, discs: findDiscs(a, d, S), outlines: findOutlines(a, S), laid: laid };
  }

  /* ---- loading ---- */
  // A studied drawing takes about 8 MB. Keep the last few and any that lie in the field; the rest are studied again if asked for.
  var recent = [], HOLD = 5;
  function forget(id) {
    recent = [id].concat(recent.filter(function (r) { return r !== id; }));
    var used = {}; ((CC.doc && CC.doc.objects) || []).forEach(function (o) { if (o.src) used[o.src] = 1; });
    recent = recent.filter(function (r, i) { if (i < HOLD || used[r]) return true; delete studies[r]; delete F.ready[r]; return false; });
  }
  F.load = function (id) {
    var s = F.get(id);
    if (!s) return Promise.reject(new Error('no such formation'));
    forget(id);
    return studies[id] = studies[id] || new Promise(function (ok, no) {
      var im = new Image();
      im.onload = function () { try { ok(F.ready[id] = study(im)); } catch (e) { no(e); } };
      im.onerror = function () { delete studies[id]; no(new Error('drawing not found')); };
      im.src = '../map/' + s.glyph;
    });
  };
  F.ready = {};

  /* ---- painting ---- */
  var cache = [], KEEP = 16;
  function picture(o, st) {
    var K = CC.laymap.K, key = [o.src, o.r.toFixed(2), o.rot.toFixed(3), o.flip, o.spin].join();
    for (var n = 0; n < cache.length; n++) if (cache[n].key === key) return cache[n].c;
    var S = st.S, half = o.r * PAD, N = Math.max(8, Math.ceil(2 * half * K)), c = document.createElement('canvas');
    c.width = c.height = N;
    var g = c.getContext('2d'), im = g.createImageData(N, N), D = im.data, cs = Math.cos(o.rot), sn = Math.sin(o.rot), f = o.flip ? -1 : 1, m = S / N;
    for (var y = 0, q = 0; y < N; y++) for (var x = 0; x < N; x++, q += 4) {
      var u = x + 0.5 - N / 2, v = y + 0.5 - N / 2, sx = f * (u * cs + v * sn) * m + S / 2 - 0.5, sy = (-u * sn + v * cs) * m + S / 2 - 0.5;
      var ix = Math.floor(sx), iy = Math.floor(sy);
      if (ix < 0 || iy < 0 || ix >= S - 1 || iy >= S - 1) continue;
      var fx = sx - ix, fy = sy - iy, i = iy * S + ix, a = st.a;
      var al = (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + S] * (1 - fx) + a[i + S + 1] * fx) * fy;
      al = Math.max(0, Math.min(1, (al - 0.5) * 2.5 * Math.max(1, 1 / m) + 0.5));   // a small drawing, enlarged, keeps a crisp edge
      if (!al) continue;
      var t = st.ang[i]; if (f < 0) t = Math.PI - t; t += o.rot; if (o.spin * f < 0) t += Math.PI;
      D[q] = 255; D[q + 1] = 128 + 127 * Math.cos(t); D[q + 2] = 128 + 127 * Math.sin(t); D[q + 3] = al * 255;
    }
    g.putImageData(im, 0, 0);
    var P = CC.laymap.paint, was = P.mode; P.mode = 'flatten';
    g.setTransform(K, 0, 0, K, 0, 0);
    F.discs(o).forEach(function (d) {
      g.beginPath(); g.arc(d.x - o.cx + half, d.y - o.cy + half, d.r * 0.99, 0, TAU);
      P.rings(g, d.x - o.cx + half, d.y - o.cy + half, o.spin, d.r, true);
    });
    P.mode = was;
    cache.unshift({ key: key, c: c }); cache.length = Math.min(cache.length, KEEP);
    return c;
  }
  function tint(c, col) {
    var t = document.createElement('canvas'); t.width = t.height = c.width;
    var g = t.getContext('2d'); g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, c.width, c.width);
    return t;
  }
  // from the drawing's own pixels to the field, in metres
  function placer(o, st) {
    var k = 2 * o.r * PAD / st.S, c = Math.cos(o.rot), s = Math.sin(o.rot), f = o.flip ? -1 : 1;
    return function (x, y) { var u = (x - st.S / 2) * k * f, v = (y - st.S / 2) * k; return [o.cx + u * c - v * s, o.cy + u * s + v * c]; };
  }
  F.discs = function (o) {
    var st = F.ready[o.src]; if (!st) return [];
    var at = placer(o, st), k = 2 * o.r * PAD / st.S;
    return st.discs.map(function (d) { var p = at(d.x, d.y); return { x: p[0], y: p[1], r: d.r * k }; });
  };
  F.area = function (o) { var st = F.ready[o.src]; return st ? st.laid * Math.pow(2 * o.r * PAD / st.S, 2) : 0; };

  CC.registerShape({
    type: 'formation', label: 'Real formation',
    needs: ['cx', 'cy', 'r'], defaults: { rot: 0, spin: 1 },
    valid: function (o) { return typeof o.src === 'string' && !!F.get(o.src) && o.r > 0.5 && o.r <= 160; },
    transform: function (o, M) {
      var c = CC.geom.apply(M, o.cx, o.cy), i = CC.geom.info(M), t = Object.assign({}, o);
      t.cx = c[0]; t.cy = c[1]; t.r = Math.min(160, o.r * i.s); t.rot = CC.geom.mapAngle(M, o.rot);
      if (i.flip) { t.flip = !o.flip; t.rot += Math.PI; t.spin = -(o.spin || 1); }
      return t;
    },
    rasterize: function (ctx, o, paint) {
      var st = F.ready[o.src], half = o.r * PAD;
      if (!st) { F.load(o.src).then(function () { CC.laymap.rebuild(); CC.emit('formation-ready', o.src); }, function () {}); return; }
      var c = picture(o, st);
      if (paint !== CC.laymap.paint) c = tint(c, paint.dir(0));          // a flat mask, for commissions
      else if (paint.mode === 'plant') c = tint(c, paint.neutral);
      ctx.drawImage(c, o.cx - half, o.cy - half, 2 * half, 2 * half);
    },
    outline: function (ctx, o) {
      ctx.beginPath();
      var st = F.ready[o.src]; if (!st) { ctx.arc(o.cx, o.cy, o.r, 0, TAU); return; }
      var at = placer(o, st);
      st.outlines.forEach(function (l) { l.forEach(function (p, i) { var q = at(p[0], p[1]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath(); });
    },
    bounds: function (o) { return { x0: o.cx - o.r, y0: o.cy - o.r, x1: o.cx + o.r, y1: o.cy + o.r }; },
    hit: function (o, x, y, tol) { return CC.geom.dist(x, y, o.cx, o.cy) <= o.r + tol; },
    snapPoints: function (o) { return [[o.cx, o.cy]].concat(F.discs(o).slice(0, 24).map(function (d) { return [d.x, d.y]; })); },
    snapRadii: function (o) { return [o.r]; },
    describe: function (o) { return F.get(o.src).name + ' ' + (o.r * 2).toFixed(0) + ' m across'; }
  });
})();
