/* Shape: regular polygon or star, filled (swirled) or as an outline path. */
(function () {
  'use strict';
  var G = CC.geom;

  function verts(o) {
    var out = [], n = Math.max(3, o.sides | 0);
    if (o.star) {
      for (var i = 0; i < n * 2; i++) {
        var a = o.rot + i * Math.PI / n, r = i % 2 ? o.r * o.inner : o.r;
        out.push([o.cx + r * Math.cos(a), o.cy + r * Math.sin(a)]);
      }
    } else {
      for (var j = 0; j < n; j++) {
        var b = o.rot + j * 2 * Math.PI / n;
        out.push([o.cx + o.r * Math.cos(b), o.cy + o.r * Math.sin(b)]);
      }
    }
    return out;
  }
  function path(ctx, o) {
    var v = verts(o);
    ctx.beginPath(); ctx.moveTo(v[0][0], v[0][1]);
    for (var i = 1; i < v.length; i++) ctx.lineTo(v[i][0], v[i][1]);
    ctx.closePath();
  }

  CC.registerShape({
    type: 'polygon',
    label: 'Polygon',
    needs: ['cx', 'cy', 'r', 'sides'], defaults: { rot: 0, inner: 0.45, thick: 0, spin: 1 },
    valid: function (o) { return o.sides <= 64; },
    verts: verts,
    transform: function (o, M) {
      var t = Object.assign({}, o), c = G.apply(M, o.cx, o.cy), i = G.info(M);
      t.cx = c[0]; t.cy = c[1]; t.r = o.r * i.s; t.thick = (o.thick || 0) * i.s;
      t.rot = G.mapAngle(M, o.rot);
      t.spin = (o.spin || 1) * (i.flip ? -1 : 1);
      return t;
    },
    rasterize: function (ctx, o, paint) {
      if (!o.outline) {
        if (paint.mode === 'plant') { path(ctx, o); ctx.fillStyle = paint.neutral; ctx.fill(); return; }
        // The crop is folded along the shape: each wedge from the centre to an
        // edge lies parallel to that edge, all turning the same way round, so
        // the lay follows the outline and seams run into the corners. A small
        // swirl sits at the centre where the laying started.
        var vv = verts(o), sp = o.spin || 1, inr = Infinity;
        ctx.lineWidth = Math.max(0.04, o.r * 0.004);
        for (var e = 0; e < vv.length; e++) {
          var p = vv[e], q = vv[(e + 1) % vv.length];
          var mx = (p[0] + q[0]) / 2 - o.cx, my = (p[1] + q[1]) / 2 - o.cy;
          inr = Math.min(inr, Math.hypot(mx, my));
          var ea = Math.atan2(q[1] - p[1], q[0] - p[0]);
          // turn the edge so it runs round the centre in the chosen sense
          var tx = -my * sp, ty = mx * sp;
          if (Math.cos(ea) * tx + Math.sin(ea) * ty < 0) ea += Math.PI;
          ctx.fillStyle = ctx.strokeStyle = paint.dir(ea + sp * 0.12);
          ctx.beginPath(); ctx.moveTo(o.cx, o.cy); ctx.lineTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.closePath();
          ctx.fill(); ctx.stroke();
        }
        ctx.beginPath(); ctx.arc(o.cx, o.cy, inr * 0.32, 0, Math.PI * 2);
        paint.rings(ctx, o.cx, o.cy, sp, Math.max(0.01, inr * 0.32), true);
        return;
      }
      var v = verts(o);
      ctx.lineWidth = o.thick;
      for (var i = 0; i < v.length; i++) {
        var a = v[i], b = v[(i + 1) % v.length];
        ctx.strokeStyle = paint.dir(Math.atan2(b[1] - a[1], b[0] - a[0]) + ((o.spin || 1) < 0 ? Math.PI : 0));
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
    },
    outline: path,
    bodyWidth: function (o) { return o.outline ? o.thick : 0; },
    bounds: function (o) { return G.boxOfPoints(verts(o), o.outline ? o.thick / 2 : 0); },
    hit: function (o, x, y, tol) {
      var v = verts(o), d = G.distPolyline(x, y, v, true);
      return o.outline ? d <= o.thick / 2 + tol : (G.pointInPoly(x, y, v) || d <= tol);
    },
    snapPoints: function (o) { return [[o.cx, o.cy]].concat(verts(o)); },
    snapRadii: function (o) { return o.star ? [o.r, o.r * o.inner] : [o.r]; },
    describe: function (o) {
      return (o.star ? o.sides + '-point star ' : o.sides + '-sided ') + (o.r * 2).toFixed(1) + ' m';
    }
  });
})();
