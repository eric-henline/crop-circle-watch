/* camera.js: top-down camera. (x, y) = world point at the screen's top-left,
   mpp = metres per CSS pixel. */
(function () {
  'use strict';
  var F = CC.FIELD;
  var cam = CC.camera = { x: 0, y: 0, mpp: 0.2, w: 1, h: 1, dpr: 1, MIN: 0.025, MAX: 0.9 };
  var anim = null;
  /* cam.proj: while the 3D view is up it sets this to its own camera, and
     every call below that maps screen <-> world or moves the view goes there
     instead. Tools never know which view they are drawing in. While it is
     set, cam.mpp is kept at the 3D view's metres per pixel near the target. */
  cam.proj = null;

  cam.toWorld = function (sx, sy) { return cam.proj ? cam.proj.toWorld(sx, sy) : [cam.x + sx * cam.mpp, cam.y + sy * cam.mpp]; };
  cam.toScreen = function (wx, wy) { return cam.proj ? cam.proj.toScreen(wx, wy) : [(wx - cam.x) / cam.mpp, (wy - cam.y) / cam.mpp]; };

  cam.resize = function (w, h, dpr) {
    if (cam.proj) { cam.w = w; cam.h = h; cam.dpr = dpr; return; }
    var c = cam.toWorld(cam.w / 2, cam.h / 2);
    cam.w = w; cam.h = h; cam.dpr = dpr;
    cam.centerOn(c[0], c[1]);
  };
  cam.centerOn = function (wx, wy) {
    cam.x = wx - cam.w / 2 * cam.mpp;
    cam.y = wy - cam.h / 2 * cam.mpp;
    cam.clamp();
  };
  cam.zoomAt = function (sx, sy, factor) {
    if (cam.proj) return cam.proj.zoomAt(sx, sy, factor);
    anim = null;
    var p = cam.toWorld(sx, sy);
    cam.mpp = Math.min(cam.MAX, Math.max(cam.MIN, cam.mpp * factor));
    cam.x = p[0] - sx * cam.mpp;
    cam.y = p[1] - sy * cam.mpp;
    cam.clamp();
  };
  cam.pan = function (dsx, dsy) {
    if (cam.proj) return cam.proj.pan(dsx, dsy);
    anim = null;
    cam.x -= dsx * cam.mpp; cam.y -= dsy * cam.mpp;
    cam.clamp();
  };
  // Keep the view centre over the field or close to it.
  cam.clamp = function () {
    var cx = cam.x + cam.w / 2 * cam.mpp, cy = cam.y + cam.h / 2 * cam.mpp;
    var m = F * 0.35;
    var ncx = Math.min(F + m, Math.max(-m, cx)), ncy = Math.min(F + m, Math.max(-m, cy));
    cam.x += ncx - cx; cam.y += ncy - cy;
  };
  // View that frames a world box with a margin (fraction of the box).
  cam.viewFor = function (box, margin) {
    var bw = box.x1 - box.x0, bh = box.y1 - box.y0, m = 1 + (margin || 0.2) * 2;
    var mpp = Math.min(cam.MAX, Math.max(cam.MIN, Math.max(bw * m / cam.w, bh * m / cam.h)));
    var cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
    return { x: cx - cam.w / 2 * mpp, y: cy - cam.h / 2 * mpp, mpp: mpp };
  };
  cam.home = function () {
    var v = cam.viewFor({ x0: F / 2 - 70, y0: F / 2 - 70, x1: F / 2 + 70, y1: F / 2 + 70 }, 0);
    cam.x = v.x; cam.y = v.y; cam.mpp = v.mpp;
  };
  cam.animateTo = function (v, ms) {
    if (cam.proj) return cam.proj.animateTo(v, ms);
    anim = { from: { x: cam.x, y: cam.y, mpp: cam.mpp }, to: v, t: 0, dur: ms || 900 };
  };
  cam.update = function (dt) {
    if (!anim || cam.proj) return;
    anim.t += dt * 1000;
    var k = Math.min(1, anim.t / anim.dur);
    var e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    // interpolate zoom in log space so it feels even
    var lm = Math.log(anim.from.mpp) + (Math.log(anim.to.mpp) - Math.log(anim.from.mpp)) * e;
    var mpp = Math.exp(lm);
    // interpolate the centre, not the corner
    var fc = [anim.from.x + cam.w / 2 * anim.from.mpp, anim.from.y + cam.h / 2 * anim.from.mpp];
    var tc = [anim.to.x + cam.w / 2 * anim.to.mpp, anim.to.y + cam.h / 2 * anim.to.mpp];
    cam.mpp = mpp;
    cam.x = fc[0] + (tc[0] - fc[0]) * e - cam.w / 2 * mpp;
    cam.y = fc[1] + (tc[1] - fc[1]) * e - cam.h / 2 * mpp;
    if (k >= 1) anim = null;
  };
})();
