/* Shape: circle (filled disc) or ring (band of width `thick` centred on r).
   Laid as a tangential swirl, the way a stake-and-rope circle is walked. */
(function () {
  'use strict';
  var G = CC.geom, TAU = Math.PI * 2;

  function path(ctx, o) {
    ctx.beginPath();
    if (o.ring) {
      var ro = o.r + o.thick / 2, ri = o.r - o.thick / 2;
      ctx.arc(o.cx, o.cy, ro, 0, TAU);
      if (ri > 0.01) { ctx.moveTo(o.cx + ri, o.cy); ctx.arc(o.cx, o.cy, ri, 0, TAU, true); }
    } else {
      ctx.arc(o.cx, o.cy, Math.max(0.01, o.r), 0, TAU);
    }
  }
  function outer(o) { return o.ring ? o.r + o.thick / 2 : o.r; }

  CC.registerShape({
    type: 'circle',
    label: 'Circle',
    needs: ['cx', 'cy', 'r'], defaults: { thick: 0, spin: 1 },
    transform: function (o, M) {
      var c = G.apply(M, o.cx, o.cy), i = G.info(M);
      var t = Object.assign({}, o);
      t.cx = c[0]; t.cy = c[1]; t.r = o.r * i.s; t.thick = (o.thick || 0) * i.s;
      t.spin = (o.spin || 1) * (i.flip ? -1 : 1);
      return t;
    },
    rasterize: function (ctx, o, paint) {
      path(ctx, o);
      ctx.fillStyle = paint.swirl(ctx, o.cx, o.cy, o.spin || 1);
      ctx.fill('evenodd');
    },
    outline: path,
    bounds: function (o) {
      var R = outer(o);
      return { x0: o.cx - R, y0: o.cy - R, x1: o.cx + R, y1: o.cy + R };
    },
    hit: function (o, x, y, tol) {
      var d = G.dist(x, y, o.cx, o.cy);
      return o.ring ? Math.abs(d - o.r) <= o.thick / 2 + tol : d <= o.r + tol;
    },
    snapPoints: function (o) { return [[o.cx, o.cy]]; },
    snapRadii: function (o) {
      return o.ring ? [o.r - o.thick / 2, o.r, o.r + o.thick / 2] : [o.r];
    },
    describe: function (o) {
      return (o.ring ? 'Ring ' : 'Circle ') + (outer(o) * 2).toFixed(1) + ' m across';
    }
  });
})();
