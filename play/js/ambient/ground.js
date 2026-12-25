/* ground.js: animals on the ground, seen from above. Rare and unhurried.

   Roe deer walk in from out of view, graze for a while, look up, and walk
   on; get the cursor close and they bound away. Brown hares lope across in
   bursts, stop, sit up, and lope on. Both cast shadows from the sun.

   They only come when the view is close enough to see them, and never at
   full night. CC.wildlife.spawn('deer' | 'hare') brings one now. */
(function () {
  'use strict';
  var cam = CC.camera;
  var animals = [];
  var timers = { deer: 14, hare: 38 };
  var GAP = { deer: [70, 150], hare: [55, 120] };
  var MAX = { deer: 2, hare: 1 };

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function view() {
    var vw = cam.w * cam.mpp, vh = cam.h * cam.mpp;
    return { x: cam.x, y: cam.y, w: vw, h: vh, cx: cam.x + vw / 2, cy: cam.y + vh / 2 };
  }
  function inView(a, pad) {
    var v = view();
    return a.x > v.x - pad && a.x < v.x + v.w + pad && a.y > v.y - pad && a.y < v.y + v.h + pad;
  }
  // a point just outside the view, and a heading that carries it across
  function entry() {
    var v = view(), side = Math.random() * 4 | 0, m = 4;
    var x = side === 0 ? v.x - m : side === 1 ? v.x + v.w + m : rnd(v.x, v.x + v.w);
    var y = side === 2 ? v.y - m : side === 3 ? v.y + v.h + m : rnd(v.y, v.y + v.h);
    var tx = v.cx + rnd(-0.25, 0.25) * v.w, ty = v.cy + rnd(-0.25, 0.25) * v.h;
    return { x: x, y: y, h: Math.atan2(ty - y, tx - x) };
  }

  function spawn(kind) {
    var e = entry();
    if (kind === 'deer') {
      var n = Math.random() < 0.4 ? 2 : 1;   // roe are often in pairs
      for (var i = 0; i < n; i++) {
        animals.push({
          kind: 'deer', x: e.x - Math.cos(e.h) * i * 3 + rnd(-1, 1), y: e.y - Math.sin(e.h) * i * 3 + rnd(-1, 1),
          h: e.h, v: 0, state: 'walk', t: rnd(4, 7), head: 0, phase: Math.random() * 6, size: i ? 0.92 : 1,
          tone: rnd(-0.05, 0.05), leave: rnd(26, 40)
        });
      }
    } else {
      animals.push({ kind: 'hare', x: e.x, y: e.y, h: e.h, v: 0, state: 'run', t: rnd(1.5, 3), phase: 0, sit: 0, size: 1 });
    }
  }
  CC.wildlife = { spawn: spawn, animals: animals };

  function turnToward(a, target, rate, dt) {
    var d = Math.atan2(Math.sin(target - a.h), Math.cos(target - a.h));
    a.h += Math.max(-rate * dt, Math.min(rate * dt, d));
  }

  function updateDeer(a, dt, ptr) {
    a.phase += dt;
    if (ptr && a.state !== 'flee') {
      var d = Math.hypot(a.x - ptr[0], a.y - ptr[1]);
      if (d < 9) { a.state = 'flee'; a.fleeH = Math.atan2(a.y - ptr[1], a.x - ptr[0]); }
      else if (d < 18 && a.state === 'graze') { a.state = 'alert'; a.t = rnd(1.5, 3); }
    }
    a.leave -= dt;
    switch (a.state) {
      case 'walk':
        a.v += (1.1 - a.v) * dt * 2; a.head += (0 - a.head) * dt * 3;
        a.h += Math.sin(a.phase * 0.7) * 0.15 * dt;
        if ((a.t -= dt) <= 0) { a.state = a.leave > 0 ? 'graze' : 'walk'; a.t = a.leave > 0 ? rnd(5, 11) : 99; }
        break;
      case 'graze':
        a.v += (0 - a.v) * dt * 3; a.head += (1 - a.head) * dt * 2;
        if ((a.t -= dt) <= 0) {
          if (Math.random() < 0.45) { a.state = 'alert'; a.t = rnd(1.5, 3.5); }
          else { a.state = 'walk'; a.t = rnd(1.5, 3); a.h += rnd(-0.9, 0.9); }
        }
        break;
      case 'alert':   // head up, still, looking about
        a.v += (0 - a.v) * dt * 4; a.head += (-0.25 - a.head) * dt * 4;
        a.look = Math.sin(a.phase * 1.3) * 0.5;
        if ((a.t -= dt) <= 0) { a.state = 'graze'; a.t = rnd(4, 9); a.look = 0; }
        break;
      case 'flee':
        turnToward(a, a.fleeH, 4, dt);
        a.v += (11 - a.v) * dt * 3; a.head += (-0.3 - a.head) * dt * 5;
        a.phase += dt * 2;
        break;
    }
    if (a.leave <= 0 && a.state === 'graze') { a.state = 'walk'; a.t = 99; }
    a.x += Math.cos(a.h) * a.v * dt; a.y += Math.sin(a.h) * a.v * dt;
  }

  function updateHare(a, dt, ptr) {
    if (ptr && a.state !== 'flee' && Math.hypot(a.x - ptr[0], a.y - ptr[1]) < 7) {
      a.state = 'flee'; a.h = Math.atan2(a.y - ptr[1], a.x - ptr[0]);
    }
    switch (a.state) {
      case 'run':
        a.v += (5.5 - a.v) * dt * 4; a.sit += (0 - a.sit) * dt * 8; a.phase += dt * 9;
        a.h += Math.sin(a.phase * 0.13) * 0.4 * dt;
        if ((a.t -= dt) <= 0) { a.state = 'sit'; a.t = rnd(1.5, 4); }
        break;
      case 'sit':
        a.v += (0 - a.v) * dt * 10; a.sit += (1 - a.sit) * dt * 5;
        if ((a.t -= dt) <= 0) { a.state = 'run'; a.t = rnd(1.5, 3.5); a.h += rnd(-0.7, 0.7); }
        break;
      case 'flee':
        a.v += (13 - a.v) * dt * 5; a.sit += (0 - a.sit) * dt * 10; a.phase += dt * 14;
        break;
    }
    a.x += Math.cos(a.h) * a.v * dt; a.y += Math.sin(a.h) * a.v * dt;
  }

  /* ---- drawing, in world metres with +x along the animal's heading ---- */
  function ell(ctx, x, y, rx, ry, rot) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot || 0, 0, 7); ctx.fill(); }

  function deerShape(ctx, a, shadow, lit) {
    var S = a.size, bound = a.state === 'flee' ? 0.5 + 0.5 * Math.sin(a.phase * 9) : 0;
    var L = 0.56 * S * (1 + bound * 0.12), W = 0.19 * S * (1 - bound * 0.08);
    var hx = (0.62 + 0.18 * a.head) * S, look = a.look || 0;
    var hy = look * 0.12 * S;
    var body = shadow ? '#000' : 'rgb(' + Math.round(150 * lit * (1 + a.tone)) + ',' + Math.round(86 * lit) + ',' + Math.round(44 * lit) + ')';
    var dark = shadow ? '#000' : 'rgb(' + Math.round(95 * lit) + ',' + Math.round(55 * lit) + ',' + Math.round(30 * lit) + ')';
    ctx.fillStyle = body;
    ell(ctx, 0, 0, L, W);                                   // body
    ell(ctx, 0.42 * S, hy * 0.4, 0.2 * S, 0.075 * S, look * 0.3);   // neck
    ctx.fillStyle = dark;
    if (!shadow) ell(ctx, 0.05 * S, 0, L * 0.8, W * 0.32);   // darker line of the back
    ctx.fillStyle = body;
    ell(ctx, hx, hy, 0.13 * S * (1 - 0.25 * a.head), 0.07 * S, look * 0.6);   // head
    ctx.fillStyle = dark;
    ell(ctx, hx + 0.12 * S * (1 - 0.25 * a.head), hy, 0.035 * S, 0.03 * S);   // muzzle
    if (a.head < 0.6) {                                    // ears, up when the head is up
      ell(ctx, hx - 0.06 * S, hy - 0.07 * S, 0.05 * S, 0.025 * S, -0.7);
      ell(ctx, hx - 0.06 * S, hy + 0.07 * S, 0.05 * S, 0.025 * S, 0.7);
    }
    if (!shadow) { ctx.fillStyle = 'rgba(236,224,200,' + (0.85 * lit) + ')'; ell(ctx, -L * 0.88, 0, 0.07 * S, 0.11 * S); } // rump
  }

  function hareShape(ctx, a, shadow, lit) {
    var S = a.size, gait = a.state === 'sit' ? 0 : Math.sin(a.phase);
    var L = 0.26 * S * (1 - a.sit * 0.3) * (1 + gait * 0.12), W = 0.1 * S * (1 + a.sit * 0.15);
    var body = shadow ? '#000' : 'rgb(' + Math.round(140 * lit) + ',' + Math.round(108 * lit) + ',' + Math.round(70 * lit) + ')';
    ctx.fillStyle = body;
    ell(ctx, 0, 0, L, W);
    var hx = L * 0.95;
    ell(ctx, hx, 0, 0.075 * S, 0.055 * S);
    // long ears: laid back while running, raised and spread when sitting
    var spread = 0.12 + a.sit * 0.35, back = 1 - a.sit * 0.5;
    for (var s = -1; s <= 1; s += 2) {
      ctx.save(); ctx.translate(hx - 0.04 * S, s * 0.03 * S); ctx.rotate(Math.PI + s * spread);
      ctx.fillStyle = body; ell(ctx, 0.08 * S * back, 0, 0.09 * S * back, 0.022 * S);
      if (!shadow) { ctx.fillStyle = 'rgb(30,24,20)'; ell(ctx, 0.16 * S * back, 0, 0.022 * S, 0.018 * S); }
      ctx.restore();
    }
    if (!shadow && a.state !== 'sit') { ctx.fillStyle = 'rgba(240,236,228,0.9)'; ell(ctx, -L * 0.95, 0, 0.035 * S, 0.04 * S); }
  }

  CC.registerAmbient({
    id: 'ground',
    update: function (dt) {
      if (CC.reducedMotion) return;
      var lt = CC.renderer.current, dark = !lt || lt.night > 0.6;
      var close = cam.mpp < 0.45;   // a deer is 1.2 m; any further out and it is a speck
      Object.keys(timers).forEach(function (k) {
        timers[k] -= dt;
        if (timers[k] > 0) return;
        timers[k] = rnd(GAP[k][0], GAP[k][1]);
        var count = animals.filter(function (a) { return a.kind === k; }).length;
        if (close && !dark && !CC.reveal.on && count < MAX[k]) spawn(k);
      });
      var ptr = CC.pointer;
      animals.forEach(function (a) {
        a.age = (a.age || 0) + dt;
        if (a.kind === 'deer') updateDeer(a, dt, ptr); else updateHare(a, dt, ptr);
      });
      for (var i = animals.length - 1; i >= 0; i--) {
        var a = animals[i];
        if (a.age > 6 && !inView(a, 40)) animals.splice(i, 1);
        else if (a.age > 240) animals.splice(i, 1);
      }
    },
    draw: function (ctx) {
      if (!animals.length) return;
      var lt = CC.renderer.current || { sun: [0.4, 0.4, 0.8], night: 0, light: [1, 1, 1] };
      var sun = lt.sun, hl = Math.hypot(sun[0], sun[1]) || 1, tanE = sun[2] / hl;
      var lit = Math.min(1.15, 0.35 + 0.55 * (lt.light[0] + lt.light[1]) / 2) * (1 - lt.night * 0.6);
      var crop = CC.crop();
      animals.forEach(function (a) {
        var tall = a.kind === 'deer' ? 0.75 : 0.3;
        // in tall maize or rape they are half hidden: drawn softer
        var hide = Math.max(0, Math.min(0.6, (crop.height - tall) / 2.5));
        var off = Math.min(6, tall * 0.8 / Math.max(0.12, tanE));
        ctx.save();
        ctx.globalAlpha = 0.3 * (1 - lt.night) * (1 - hide * 0.6);
        ctx.translate(a.x - sun[0] / hl * off, a.y - sun[1] / hl * off); ctx.rotate(a.h);
        (a.kind === 'deer' ? deerShape : hareShape)(ctx, a, true, 1);
        ctx.restore();
        ctx.save();
        ctx.globalAlpha = 1 - hide;
        ctx.translate(a.x, a.y); ctx.rotate(a.h);
        (a.kind === 'deer' ? deerShape : hareShape)(ctx, a, false, lit);
        ctx.restore();
      });
    }
  });
})();
