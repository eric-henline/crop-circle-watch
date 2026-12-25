/* geom.js: 2x3 affine matrices [a,b,c,d,e,f] (canvas order: x' = a x + c y + e,
   y' = b x + d y + f), symmetry instances, distance and hit helpers.
   World units are metres, y points down (same as the screen). */
(function () {
  'use strict';
  var G = CC.geom = {};
  var TAU = Math.PI * 2;
  G.TAU = TAU;

  G.I = [1, 0, 0, 1, 0, 0];
  G.mul = function (A, B) { // apply B, then A
    return [
      A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1],
      A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3],
      A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]
    ];
  };
  G.apply = function (M, x, y) { return [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]]; };
  G.applyVec = function (M, x, y) { return [M[0] * x + M[2] * y, M[1] * x + M[3] * y]; };
  G.translate = function (dx, dy) { return [1, 0, 0, 1, dx, dy]; };
  G.rotateAbout = function (a, cx, cy) {
    var c = Math.cos(a), s = Math.sin(a);
    return [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
  };
  G.scaleAbout = function (k, cx, cy) { return [k, 0, 0, k, cx - k * cx, cy - k * cy]; };
  G.reflectX = function (cx) { return [-1, 0, 0, 1, 2 * cx, 0]; }; // across the vertical line x = cx
  G.reflectY = function (cy) { return [1, 0, 0, -1, 0, 2 * cy]; }; // across the horizontal line y = cy
  G.invert = function (M) {
    var a = M[0], b = M[1], c = M[2], d = M[3], e = M[4], f = M[5];
    var det = a * d - b * c;
    return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
  };
  // Scale, rotation angle and handedness of a similarity matrix.
  // An angle phi maps to  ang + (flip ? -phi : phi).
  G.info = function (M) {
    var det = M[0] * M[3] - M[1] * M[2];
    return { s: Math.sqrt(Math.abs(det)), ang: Math.atan2(M[1], M[0]), flip: det < 0 };
  };
  G.mapAngle = function (M, phi) {
    var i = G.info(M);
    return i.ang + (i.flip ? -phi : phi);
  };

  /* ---- symmetry ------------------------------------------------------ */
  G.symMatrices = function (sym) {
    if (!sym) return [G.I];
    var n = Math.max(1, sym.n | 0), out = [];
    for (var k = 0; k < n; k++) {
      var R = G.rotateAbout(TAU * k / n, sym.cx, sym.cy);
      out.push(R);
      if (sym.mirror) out.push(G.mul(R, G.reflectX(sym.cx)));
    }
    return out;
  };
  // Every visible copy of an object, as plain param objects in world space.
  G.instances = function (o) {
    var sh = CC.shapes[o.type];
    return G.symMatrices(o.sym).map(function (M, i) { return i === 0 ? o : sh.transform(o, M); });
  };
  // Apply M to an object's own params (symmetry settings are kept).
  G.transformObject = function (o, M) {
    var t = CC.shapes[o.type].transform(o, M);
    t.id = o.id; t.sym = o.sym; t.mode = o.mode;
    return t;
  };

  /* ---- distances, boxes ------------------------------------------------ */
  G.dist = function (ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); };
  G.distSeg = function (px, py, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    var t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  };
  G.distPolyline = function (px, py, pts, closed) {
    var best = Infinity, n = pts.length;
    if (n === 1) return G.dist(px, py, pts[0][0], pts[0][1]);
    var last = closed ? n : n - 1;
    for (var i = 0; i < last; i++) {
      var a = pts[i], b = pts[(i + 1) % n];
      var d = G.distSeg(px, py, a[0], a[1], b[0], b[1]);
      if (d < best) best = d;
    }
    return best;
  };
  G.pointInPoly = function (px, py, pts) {
    var inside = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
      if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  };
  G.boxOfPoints = function (pts, pad) {
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    pts.forEach(function (p) {
      if (p[0] < x0) x0 = p[0]; if (p[1] < y0) y0 = p[1];
      if (p[0] > x1) x1 = p[0]; if (p[1] > y1) y1 = p[1];
    });
    pad = pad || 0;
    return { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
  };
  G.boxUnion = function (a, b) {
    if (!a) return b; if (!b) return a;
    return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
  };
  G.boxHits = function (a, b) { return a.x0 <= b.x1 && a.x1 >= b.x0 && a.y0 <= b.y1 && a.y1 >= b.y0; };

  // Ramer-Douglas-Peucker
  G.simplify = function (pts, tol) {
    if (pts.length < 3) return pts.slice();
    var keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    var stack = [[0, pts.length - 1]];
    while (stack.length) {
      var r = stack.pop(), a = pts[r[0]], b = pts[r[1]], idx = -1, md = tol;
      for (var i = r[0] + 1; i < r[1]; i++) {
        var d = G.distSeg(pts[i][0], pts[i][1], a[0], a[1], b[0], b[1]);
        if (d > md) { md = d; idx = i; }
      }
      if (idx > 0) { keep[idx] = 1; stack.push([r[0], idx], [idx, r[1]]); }
    }
    return pts.filter(function (_, i) { return keep[i]; });
  };

  G.round = function (v, k) { var m = Math.pow(10, k || 2); return Math.round(v * m) / m; };
})();
