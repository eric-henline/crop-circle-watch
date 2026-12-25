/* Shape: straight path, as pressed by a plank walked along a tape line. */
(function () {
  'use strict';
  var G = CC.geom;

  CC.registerShape({
    type: 'plank',
    label: 'Straight path',
    needs: ['x1', 'y1', 'x2', 'y2', 'w'],
    transform: function (o, M) {
      var t = Object.assign({}, o), i = G.info(M);
      var a = G.apply(M, o.x1, o.y1), b = G.apply(M, o.x2, o.y2);
      t.x1 = a[0]; t.y1 = a[1]; t.x2 = b[0]; t.y2 = b[1]; t.w = o.w * i.s;
      return t;
    },
    rasterize: function (ctx, o, paint) {
      ctx.lineWidth = o.w;
      ctx.strokeStyle = paint.dir(Math.atan2(o.y2 - o.y1, o.x2 - o.x1) + (o.rev ? Math.PI : 0));
      ctx.beginPath(); ctx.moveTo(o.x1, o.y1); ctx.lineTo(o.x2, o.y2); ctx.stroke();
    },
    outline: function (ctx, o) { ctx.beginPath(); ctx.moveTo(o.x1, o.y1); ctx.lineTo(o.x2, o.y2); },
    bodyWidth: function (o) { return o.w; },
    bounds: function (o) { return G.boxOfPoints([[o.x1, o.y1], [o.x2, o.y2]], o.w / 2); },
    hit: function (o, x, y, tol) { return G.distSeg(x, y, o.x1, o.y1, o.x2, o.y2) <= o.w / 2 + tol; },
    snapPoints: function (o) { return [[o.x1, o.y1], [o.x2, o.y2], [(o.x1 + o.x2) / 2, (o.y1 + o.y2) / 2]]; },
    describe: function (o) { return 'Path ' + G.dist(o.x1, o.y1, o.x2, o.y2).toFixed(1) + ' m long'; }
  });
})();
