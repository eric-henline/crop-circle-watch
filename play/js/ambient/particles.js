/* Chaff: bits of straw that flick up where crop is pressed down, and,
   when a gust is crossing the view, loose bits of chaff and awn the wind
   lifts off the crop and carries downwind. */
(function () {
  'use strict';
  var parts = [], MAX = 400;

  CC.particles = {
    count: function () { var a = 0; parts.forEach(function (p) { if (p.air) a++; }); return { all: parts.length, air: a }; },
    burst: function (x, y, n, spread) {
      if (CC.reducedMotion) return;
      for (var i = 0; i < n && parts.length < MAX; i++) {
        var a = Math.random() * Math.PI * 2, sp = 0.6 + Math.random() * 2.2;
        parts.push({
          x: x + (Math.random() - 0.5) * (spread || 0.5), y: y + (Math.random() - 0.5) * (spread || 0.5),
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, z: 0.2, vz: 1.5 + Math.random() * 2.5,
          rot: Math.random() * 6.3, vr: (Math.random() - 0.5) * 14, len: 0.12 + Math.random() * 0.22,
          life: 0, max: 0.5 + Math.random() * 0.6, tone: Math.random()
        });
      }
    }
  };

  // airborne chaff: spawned over the visible field while a gust is crossing it
  var owed = 0, airCount = 0;
  function blow(dt, w) {
    var R = CC.renderer, cam = CC.camera, F = CC.FIELD;
    if (CC.reducedMotion || cam.proj || (CC.reveal3d && CC.reveal3d.active)) return;
    if (cam.mpp > 0.3) return;   // too far out to see a bit of straw
    var g = Math.max(0, (R.gustLocal || 0) - 0.12);
    owed += dt * g * 110;
    airCount = 0; for (var i = 0; i < parts.length; i++) if (parts[i].air) airCount++;
    while (owed >= 1) {
      owed -= 1;
      if (airCount >= 140 || parts.length >= MAX) { owed = 0; break; }
      var x = cam.x + Math.random() * cam.w * cam.mpp, y = cam.y + Math.random() * cam.h * cam.mpp;
      if (x < 0 || y < 0 || x > F || y > F) continue;
      var sp = 3 + Math.random() * 4;
      parts.push({ air: true, x: x, y: y, vx: w[0] * sp * 0.5, vy: w[1] * sp * 0.5, z: 0.5 + Math.random() * 0.6, vz: 0.6 + Math.random() * 0.8,
        sp: sp, rot: Math.random() * 6.3, vr: (Math.random() - 0.5) * 9, len: 0.06 + Math.random() * 0.1,
        life: 0, max: 1.2 + Math.random() * 1.6, tone: Math.random() });
      airCount++;
    }
  }

  CC.registerAmbient({
    id: 'particles',
    update: function (dt) {
      var w = CC.renderer.windDir || [1, 0];
      blow(dt, w);
      for (var i = parts.length - 1; i >= 0; i--) {
        var p = parts[i];
        p.life += dt;
        if (p.life > p.max) { parts.splice(i, 1); continue; }
        if (p.air) {   // light: it floats on the gust and tumbles, then settles
          p.vz += (Math.sin(p.life * 5 + p.tone * 9) * 1.2 - 0.5) * dt;
          p.vx += (w[0] * p.sp - p.vx) * dt * 1.5; p.vy += (w[1] * p.sp - p.vy) * dt * 1.5;
        } else {
          p.vz -= 9.8 * dt;
          p.vx += w[0] * 1.5 * dt; p.vy += w[1] * 1.5 * dt;
        }
        p.z = Math.max(0, p.z + p.vz * dt);
        p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        if (p.z === 0) { p.vx *= 0.8; p.vy *= 0.8; p.vr *= 0.8; }
      }
    },
    draw: function (ctx, O) {
      if (!parts.length) return;
      var lt = CC.renderer.current || { sun: [0.5, 0.5, 0.7] };
      var c = CC.crop().stalk, k = 255 * (0.7 + 0.3 * (1 - lt.night));
      ctx.save();
      ctx.lineCap = 'round';
      parts.forEach(function (p) {
        var fade = (1 - p.life / p.max) * (p.air ? Math.min(1, p.life * 4) * 0.8 : 1), h = p.z * 0.6;
        var len = p.air ? Math.max(p.len, O.px(3.5)) : p.len;
        var dx = Math.cos(p.rot) * len, dy = Math.sin(p.rot) * len;
        // shadow on the crop, then the straw lifted toward the camera
        ctx.strokeStyle = 'rgba(0,0,0,' + (0.25 * fade) + ')';
        ctx.lineWidth = Math.max(0.04, O.px(1.2));
        ctx.beginPath(); ctx.moveTo(p.x - dx + h, p.y - dy + h); ctx.lineTo(p.x + dx + h, p.y + dy + h); ctx.stroke();
        var t = 0.85 + 0.25 * p.tone;
        if (p.air) t = 1.25 + 0.2 * p.tone;   // loose chaff catches the light: paler than the crop under it
        ctx.strokeStyle = 'rgba(' + Math.min(255, Math.round(c[0] * k * t)) + ',' + Math.min(255, Math.round(c[1] * k * t)) + ',' + Math.min(255, Math.round(c[2] * k * t * 0.95)) + ',' + fade + ')';
        ctx.beginPath(); ctx.moveTo(p.x - dx, p.y - dy); ctx.lineTo(p.x + dx, p.y + dy); ctx.stroke();
      });
      ctx.restore();
    }
  });
})();
