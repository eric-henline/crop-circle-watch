/* kite.js: a red kite, now common over Wiltshire and the Chilterns again,
   circling high on a thermal and drifting downwind, then gliding away.
   Seen from above: rufous back, long angled wings with dark hands and a
   pale band across each upper wing, a deep forked tail that twists to steer. Its shadow sweeps across the crop.
   CC.kite.spawn() brings one now. */
(function () {
  'use strict';
  var cam = CC.camera;
  var kite = null, nextIn = 26;
  var ALT = 22, SIZE = 6.4;   // drawn larger than life: it is far closer to the camera

  function spawn() {
    var vw = cam.w * cam.mpp, vh = cam.h * cam.mpp;
    var cx = cam.x + vw / 2, cy = cam.y + vh / 2;
    var R = Math.min(60, Math.max(18, Math.min(vw, vh) * 0.3));
    var a = Math.random() * Math.PI * 2, far = Math.hypot(vw, vh) / 2 + 25;
    kite = {
      x: cx + Math.cos(a) * far, y: cy + Math.sin(a) * far,
      cx: cx + (Math.random() - 0.5) * vw * 0.3, cy: cy + (Math.random() - 0.5) * vh * 0.3,
      R: R, dir: Math.random() < 0.5 ? 1 : -1, h: a + Math.PI, v: 9, bank: 0, tail: 0,
      phase: 'in', life: 32 + Math.random() * 20, t: 0, flap: 0
    };
  }
  CC.kite = { spawn: spawn };

  function draw(ctx, k, color, alpha, pale) {
    var S = SIZE;
    ctx.save();
    ctx.translate(k.x, k.y); ctx.rotate(k.h);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    var bank = k.bank, flapK = 1 - 0.25 * Math.abs(Math.sin(k.flap));
    // wings: long, bent at the wrist, fingered tips; the lower wing in a bank
    // foreshortens slightly
    for (var s = -1; s <= 1; s += 2) {
      var span = S * 0.5 * flapK * (1 + s * bank * 0.12);
      ctx.beginPath();
      ctx.moveTo(0.06 * S, 0);
      ctx.quadraticCurveTo(0.1 * S, s * span * 0.35, 0.02 * S, s * span * 0.55);   // leading edge to wrist
      ctx.lineTo(-0.06 * S, s * span * 0.98);                                    // hand
      ctx.lineTo(-0.12 * S, s * span * 0.9);
      ctx.lineTo(-0.11 * S, s * span * 0.55);
      ctx.quadraticCurveTo(-0.13 * S, s * span * 0.25, -0.07 * S, 0);            // trailing edge
      ctx.fill();
      if (pale) {   // pale upper-wing band, then the dark hand
        ctx.save(); ctx.fillStyle = pale;
        ctx.beginPath(); ctx.ellipse(-0.02 * S, s * span * 0.38, 0.03 * S, 0.12 * S, s * 0.35, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(25,18,16,0.85)';
        ctx.beginPath(); ctx.moveTo(0.02 * S, s * span * 0.55); ctx.lineTo(-0.06 * S, s * span * 0.98);
        ctx.lineTo(-0.12 * S, s * span * 0.9); ctx.lineTo(-0.11 * S, s * span * 0.6); ctx.fill();
        ctx.restore();
      }
    }
    // body and head
    ctx.beginPath(); ctx.ellipse(0, 0, 0.16 * S, 0.035 * S, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0.16 * S, 0, 0.04 * S, 0.028 * S, 0, 0, 7); ctx.fill();
    // forked tail, twisting as it steers
    ctx.save(); ctx.translate(-0.13 * S, 0); ctx.rotate(k.tail);
    ctx.beginPath();
    ctx.moveTo(0, -0.03 * S); ctx.lineTo(-0.2 * S, -0.075 * S); ctx.lineTo(-0.15 * S, 0);
    ctx.lineTo(-0.2 * S, 0.075 * S); ctx.lineTo(0, 0.03 * S); ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  CC.registerAmbient({
    id: 'kite',
    update: function (dt) {
      if (CC.reducedMotion) return;
      var lt = CC.renderer.current;
      if (!kite) {
        nextIn -= dt;
        if (nextIn <= 0) {
          nextIn = 55 + Math.random() * 70;
          if (lt && lt.el > 4 && !CC.reveal.on && cam.mpp > 0.03) spawn();
        }
        return;
      }
      var k = kite, w = CC.renderer.windDir || [1, 0];
      k.t += dt;
      // the thermal drifts downwind
      k.cx += w[0] * 1.2 * dt; k.cy += w[1] * 1.2 * dt;
      var target;
      if (k.phase === 'in') {
        target = Math.atan2(k.cy - k.y, k.cx - k.x);
        if (Math.hypot(k.cx - k.x, k.cy - k.y) < k.R * 1.1) k.phase = 'circle';
      } else if (k.phase === 'circle') {
        // fly the tangent of the circle, steering back toward its rim
        var a = Math.atan2(k.y - k.cy, k.x - k.cx), d = Math.hypot(k.x - k.cx, k.y - k.cy);
        target = a + k.dir * (Math.PI / 2) - k.dir * (d - k.R) / k.R * 0.8;
        if (k.t > k.life) { k.phase = 'out'; k.outH = k.h; }
      } else {
        target = k.outH;
      }
      if (CC.pointer && Math.hypot(k.x - CC.pointer[0], k.y - CC.pointer[1]) < 6) target = k.h + k.dir * 1.2;
      var diff = Math.atan2(Math.sin(target - k.h), Math.cos(target - k.h));
      var turn = Math.max(-0.55, Math.min(0.55, diff * 1.4));
      k.h += turn * dt;
      k.bank += (turn - k.bank) * dt * 2;
      k.tail += (turn * 0.5 - k.tail) * dt * 3;
      // an occasional few deep wingbeats, otherwise it glides
      if (Math.random() < dt * 0.08) k.flapT = 1.2;
      if (k.flapT > 0) { k.flapT -= dt; k.flap += dt * 7; } else k.flap *= 0.9;
      k.x += Math.cos(k.h) * k.v * dt; k.y += Math.sin(k.h) * k.v * dt;
      if (k.phase === 'out') {
        var vw = cam.w * cam.mpp, vh = cam.h * cam.mpp;
        if (Math.hypot(k.x - (cam.x + vw / 2), k.y - (cam.y + vh / 2)) > Math.hypot(vw, vh) / 2 + 60) kite = null;
      }
    },
    draw: function (ctx) {
      if (!kite) return;
      var lt = CC.renderer.current || { sun: [0.4, 0.4, 0.8], night: 0 };
      var sun = lt.sun, hl = Math.hypot(sun[0], sun[1]) || 1, tanE = sun[2] / hl;
      var off = Math.min(30, ALT / Math.max(0.35, tanE));
      var sh = { x: kite.x - sun[0] / hl * off, y: kite.y - sun[1] / hl * off, h: kite.h, bank: kite.bank, tail: kite.tail, flap: kite.flap };
      draw(ctx, sh, '#000', 0.16 * (1 - lt.night), null);
      draw(ctx, kite, '#7b3d22', 1, 'rgba(214,186,150,0.7)');
    }
  });
})();
