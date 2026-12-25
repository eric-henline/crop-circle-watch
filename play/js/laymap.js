/* laymap.js: rasterises the document into the lay map the field shader reads.

   One 2048x2048 canvas covers the whole field (11.7 cm per pixel).
     R      0 = standing crop, 255 = flattened
     G, B   lay direction: 128 + 127*cos(a), 128 + 127*sin(a)
   The background is rgb(0,128,128): standing, zero direction vector, so an
   anti-aliased edge fades the direction toward zero instead of skewing it.
   Objects are drawn in document order, so later objects win. */
(function () {
  'use strict';
  var LM = CC.laymap = {};
  var SIZE = LM.SIZE = 2048;
  var K = SIZE / CC.FIELD;
  var NEUTRAL = LM.NEUTRAL = 'rgb(0,128,128)';

  var canvas = LM.canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  // willReadFrequently keeps the map in CPU memory, so reading back the small
  // changed rectangle each frame is cheap (no GPU readback stall).
  var ctx = canvas.getContext('2d', { willReadFrequently: true });
  var base = document.createElement('canvas');
  base.width = base.height = SIZE;
  var bctx = base.getContext('2d', { willReadFrequently: true });
  LM.version = 0;

  /* Dirty rectangle, in map pixels, of everything changed since a consumer
     last took it. While drawing, only this rectangle is restored from the
     snapshot and re-uploaded to the GPU, not the whole 16 MB map. */
  var dirty = null, lastPrev = null;
  function addDirty(r) {
    if (!r) return;
    if (!dirty) dirty = { x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1 };
    else {
      dirty.x0 = Math.min(dirty.x0, r.x0); dirty.y0 = Math.min(dirty.y0, r.y0);
      dirty.x1 = Math.max(dirty.x1, r.x1); dirty.y1 = Math.max(dirty.y1, r.y1);
    }
  }
  var FULL = { x0: 0, y0: 0, x1: SIZE, y1: SIZE };
  // metres box -> clamped integer pixel box, padded for anti-aliasing
  function pxBox(b) {
    if (!b) return null;
    var x0 = Math.max(0, Math.floor(b.x0 * K) - 3), y0 = Math.max(0, Math.floor(b.y0 * K) - 3);
    var x1 = Math.min(SIZE, Math.ceil(b.x1 * K) + 3), y1 = Math.min(SIZE, Math.ceil(b.y1 * K) + 3);
    return x1 > x0 && y1 > y0 ? { x0: x0, y0: y0, x1: x1, y1: y1 } : null;
  }
  function objBox(objs) {
    var box = null;
    objs.forEach(function (o) {
      var sh = CC.shapes[o.type];
      if (!sh || !sh.bounds) { box = { x0: 0, y0: 0, x1: CC.FIELD, y1: CC.FIELD }; return; }
      CC.geom.instances(o).forEach(function (inst) { box = CC.geom.boxUnion(box, sh.bounds(inst)); });
    });
    return box;
  }
  /* Hand the dirty rectangle to a consumer and start a new one. Several
     consumers (the 2D field, the 3D view) each call take() with their own key. */
  var pending = {};
  LM.take = function (key) {
    Object.keys(pending).forEach(function (k) {
      if (!dirty) return;
      var p = pending[k];
      pending[k] = p ? { x0: Math.min(p.x0, dirty.x0), y0: Math.min(p.y0, dirty.y0),
        x1: Math.max(p.x1, dirty.x1), y1: Math.max(p.y1, dirty.y1) } : { x0: dirty.x0, y0: dirty.y0, x1: dirty.x1, y1: dirty.y1 };
    });
    dirty = null;
    if (!(key in pending)) { pending[key] = null; return FULL; }
    var r = pending[key]; pending[key] = null;
    return r;
  };
  // Pixels of a rectangle, for texSubImage2D.
  LM.pixels = function (r) {
    return ctx.getImageData(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0).data;
  };

  function dirColor(a) {
    return 'rgb(255,' + Math.round(128 + 127 * Math.cos(a)) + ',' + Math.round(128 + 127 * Math.sin(a)) + ')';
  }

  // Passed to every shape's rasterize(): it decides colours, the shape decides geometry.
  var paint = LM.paint = {
    mode: 'flatten',
    neutral: NEUTRAL,
    // flat colour for a lay direction (radians)
    dir: function (a) { return this.mode === 'plant' ? NEUTRAL : dirColor(a); },
    // tangential swirl around (cx, cy); spin +1 clockwise, -1 anticlockwise
    swirl: function (c, cx, cy, spin) {
      if (this.mode === 'plant') return NEUTRAL;
      var g = c.createConicGradient(0, cx, cy), N = 48;
      var off = (spin < 0 ? -1 : 1) * (Math.PI / 2 + 0.22); // slight inward spiral
      for (var i = 0; i <= N; i++) g.addColorStop(i / N, dirColor(i / N * Math.PI * 2 + off));
      return g;
    }
  };

  function drawObject(c, o) {
    var sh = CC.shapes[o.type];
    if (!sh) return;
    paint.mode = o.mode === 'plant' ? 'plant' : 'flatten';
    CC.geom.instances(o).forEach(function (inst) { sh.rasterize(c, inst, paint); });
  }
  LM.drawObject = drawObject;

  function worldTransform(c) { c.setTransform(K, 0, 0, K, 0, 0); }

  LM.rebuild = function () {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = NEUTRAL;
    ctx.fillRect(0, 0, SIZE, SIZE);
    worldTransform(ctx);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    CC.doc.objects.forEach(function (o) { drawObject(ctx, o); });
    addDirty(FULL);
    LM.version++;
  };

  /* Live previews while a tool drags: snapshot the committed field once,
     then each frame = snapshot + the object being made. */
  LM.beginPreview = function () {
    LM.rebuild();
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.drawImage(canvas, 0, 0);
    lastPrev = null;
  };
  // Each call: put back the snapshot under the previous preview only, then
  // draw the new one. Work scales with the shape's size, not the field's.
  LM.preview = function (objs) {
    var now = pxBox(objBox(objs));
    var r = lastPrev && now ? { x0: Math.min(lastPrev.x0, now.x0), y0: Math.min(lastPrev.y0, now.y0),
      x1: Math.max(lastPrev.x1, now.x1), y1: Math.max(lastPrev.y1, now.y1) } : (lastPrev || now || FULL);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(base, r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0, r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
    worldTransform(ctx);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    objs.forEach(function (o) { drawObject(ctx, o); });
    addDirty(r);
    lastPrev = now;
    LM.version++;
  };
  // Paint straight onto the current map (the brush: new segments are always
  // on top). box: metres bounds of what fn draws (whole map if left out).
  LM.drawOnTop = function (fn, box) {
    worldTransform(ctx);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    fn(ctx, paint);
    addDirty(box ? pxBox(box) : FULL);
    LM.version++;
  };

  // Laid amount at a world point, read from the committed document by geometry
  // (cheap enough for UI checks; the shader uses the texture).
  LM.K = K;
})();
