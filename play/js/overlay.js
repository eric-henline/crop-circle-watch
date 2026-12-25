/* overlay.js: the 2D canvas over the field. Previews, guides, selection,
   birds and particles all draw here. Helpers work in world metres. */
(function () {
  'use strict';
  var O = CC.overlay = {};
  var cam = CC.camera;

  O.init = function (canvas) {
    O.canvas = canvas;
    O.ctx = canvas.getContext('2d');
    var cs = getComputedStyle(document.documentElement);
    // guides sit on the crop, not on the paper cards, so they keep their own
    // fixed colours rather than the card tokens (which flip at night)
    O.accent = '#f0cf7e';
    O.signal = '#e2603f';
    O.ink = '#1c150e';
    O.paper = '#f6eedd';
    O.mono = (cs.getPropertyValue('--f-ui') || 'sans-serif').trim();
  };

  // ctx: target context, scale: device px per CSS px
  O.world = function (ctx, scale) {
    var k = scale / cam.mpp;
    ctx.setTransform(k, 0, 0, k, -cam.x * k, -cam.y * k);
  };
  O.screen = function (ctx, scale) { ctx.setTransform(scale, 0, 0, scale, 0, 0); };
  O.px = function (n) { return n * cam.mpp; }; // CSS px -> metres

  /* ---- helpers (world transform must be set) ---------------------- */
  O.stake = function (ctx, x, y, color) {
    var r = O.px(5);
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.arc(x + O.px(2), y + O.px(2), r, 0, 7); ctx.fill();
    ctx.fillStyle = color || O.accent;
    ctx.strokeStyle = O.ink; ctx.lineWidth = O.px(1.5);
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.restore();
  };
  // A surveyor's tape: two-tone dashes with a soft shadow.
  O.rope = function (ctx, ax, ay, bx, by) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = O.px(3);
    ctx.beginPath(); ctx.moveTo(ax + O.px(2), ay + O.px(2)); ctx.lineTo(bx + O.px(2), by + O.px(2)); ctx.stroke();
    ctx.strokeStyle = '#f4efe2'; ctx.lineWidth = O.px(2.2);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.strokeStyle = '#d2482f'; ctx.setLineDash([O.px(6), O.px(6)]);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.restore();
  };
  O.ring = function (ctx, x, y, r, color, dash, width) {
    ctx.save();
    ctx.strokeStyle = color || O.accent; ctx.lineWidth = O.px(width || 1.25);
    if (dash) ctx.setLineDash([O.px(dash), O.px(dash)]);
    ctx.beginPath(); ctx.arc(x, y, Math.max(r, O.px(1)), 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  };
  // Text label at a world point, in screen pixels.
  // In 3D the guides are drawn into a ground texture, so labels go to
  // O.labelCtx, the screen overlay, instead.
  O.label = function (ctx, text, x, y, dx, dy) {
    if (O.labelCtx) ctx = O.labelCtx;
    var s = cam.toScreen(x, y), sc = O.scale || 1;
    if (!s) return;
    ctx.save();
    O.screen(ctx, sc);
    ctx.font = '600 12.5px ' + O.mono;
    var w = ctx.measureText(text).width + 12;
    var lx = s[0] + (dx == null ? 14 : dx), ly = s[1] + (dy == null ? -14 : dy);
    ctx.fillStyle = 'rgba(8,6,15,0.78)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(lx, ly - 11, w, 22, 6); else ctx.rect(lx, ly - 11, w, 22);
    ctx.fill();
    ctx.fillStyle = O.paper; ctx.textBaseline = 'middle';
    ctx.fillText(text, lx + 6, ly + 0.5);
    ctx.restore();
  };
  // Outline every instance of an object (selection, hover).
  O.outlineObject = function (ctx, o, color, alpha) {
    var sh = CC.shapes[o.type];
    ctx.save();
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.strokeStyle = color || O.accent;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    CC.geom.instances(o).forEach(function (inst) {
      sh.outline(ctx, inst);
      var bw = sh.bodyWidth ? sh.bodyWidth(inst) : 0;
      if (bw) {
        ctx.save(); ctx.globalAlpha *= 0.22; ctx.lineWidth = bw; ctx.stroke(); ctx.restore();
      }
      ctx.lineWidth = O.px(1.5);
      ctx.stroke();
    });
    ctx.restore();
  };
})();
