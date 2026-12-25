/* Shape: freehand path (pts in metres, width w). Laid along the direction
   of travel, like crop pushed over by walking feet. */
(function () {
  'use strict';
  var G = CC.geom;

  function segAngle(pts, i) {
    var a = pts[Math.max(0, i - 2)], b = pts[Math.min(pts.length - 1, i + 3)];
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  }

  var def = {
    type: 'stroke',
    label: 'Path',
    needs: ['w'],
    valid: function (o) {
      return Array.isArray(o.pts) && o.pts.length > 0 && o.pts.every(function (p) {
        return Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]) && typeof p[0] === 'number' && typeof p[1] === 'number';
      });
    },
    transform: function (o, M) {
      var t = Object.assign({}, o), i = G.info(M);
      t.pts = o.pts.map(function (p) { return G.apply(M, p[0], p[1]); });
      t.w = o.w * i.s;
      return t;
    },
    // one segment, used by the brush to paint as you move
    segment: function (ctx, paint, a, b, w, ang) {
      ctx.lineWidth = w;
      ctx.strokeStyle = paint.dir(ang);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    },
    rasterize: function (ctx, o, paint) {
      var pts = o.pts, n = pts.length;
      ctx.lineWidth = o.w;
      if (n === 1) {
        ctx.fillStyle = paint.dir(0);
        ctx.beginPath(); ctx.arc(pts[0][0], pts[0][1], o.w / 2, 0, Math.PI * 2); ctx.fill();
        return;
      }
      if (paint.mode === 'plant') {
        ctx.strokeStyle = paint.neutral;
        ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
        for (var j = 1; j < n; j++) ctx.lineTo(pts[j][0], pts[j][1]);
        ctx.stroke();
        return;
      }
      for (var i = 0; i < n - 1; i++) def.segment(ctx, paint, pts[i], pts[i + 1], o.w, segAngle(pts, i) + (o.rev ? Math.PI : 0));
    },
    outline: function (ctx, o) {
      ctx.beginPath(); ctx.moveTo(o.pts[0][0], o.pts[0][1]);
      for (var i = 1; i < o.pts.length; i++) ctx.lineTo(o.pts[i][0], o.pts[i][1]);
      if (o.pts.length === 1) ctx.lineTo(o.pts[0][0] + 0.01, o.pts[0][1]);
    },
    bodyWidth: function (o) { return o.w; },
    bounds: function (o) { return G.boxOfPoints(o.pts, o.w / 2); },
    hit: function (o, x, y, tol) { return G.distPolyline(x, y, o.pts, false) <= o.w / 2 + tol; },
    snapPoints: function (o) { return [o.pts[0], o.pts[o.pts.length - 1]]; },
    describe: function (o) { return 'Path ' + o.w.toFixed(1) + ' m wide'; }
  };
  CC.registerShape(def);
})();
