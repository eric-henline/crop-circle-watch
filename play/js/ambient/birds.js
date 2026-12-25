/* birds.js: rooks and jackdaws crossing the field now and then.

   Corvids fly in loose, ragged groups, not in a V: steady rowing wingbeats
   (about three a second) broken by short glides. From above you see the
   wing change shape through each beat: spread wide with the primaries
   fingered on the downstroke, folded at the wrist and swept back on the
   upstroke, and foreshortened at the top and bottom of the stroke.

   Shadows are the same silhouette projected along the sun onto the crop
   top: offset by height / tan(elevation), stretched along the sun's bearing
   by 1 / sin(elevation), softened by the sun's own width (about half a
   degree, so ~1 cm of blur per metre of height).

   Drawn a little larger than life (they are much nearer the camera than the
   ground is) but kept modest. They veer away from the cursor. */
(function () {
  'use strict';
  var cam = CC.camera;
  var flocks = [], nextIn = 6;
  var SPECIES = {
    // rook: glossy blue-purple black, long grey dagger bill with a bare
    // grey-white face; jackdaw: smaller, sooty, grey nape, short bill, pale eye
    rook: { span: 2.3, rate: 19, speed: 12, body: '#131217', sheen: 'rgba(105,112,170,0.28)',
      edge: 'rgba(170,180,210,0.07)', bill: 0.062, face: 'rgba(140,132,140,0.6)', eye: '#1c1a1c' },
    jackdaw: { span: 1.8, rate: 23, speed: 12.5, body: '#1c1b20', sheen: 'rgba(150,152,170,0.24)',
      edge: 'rgba(180,182,195,0.07)', bill: 0.042, nape: 'rgba(108,110,118,0.8)', eye: '#d9dde2' }
  };

  function rnd(a, b) { return a + Math.random() * (b - a); }

  function spawn() {
    var vw = cam.w * cam.mpp, vh = cam.h * cam.mpp;
    var cx = cam.x + vw / 2, cy = cam.y + vh / 2;
    var R = Math.hypot(vw, vh) / 2 + 20;
    var a = Math.random() * Math.PI * 2;
    var sx = cx + Math.cos(a) * R, sy = cy + Math.sin(a) * R;
    var head = a + Math.PI + rnd(-0.45, 0.45);
    var kind = Math.random() < 0.65 ? 'rook' : 'jackdaw';
    var n = Math.random() < 0.25 ? 1 : 2 + (Math.random() * 6 | 0);
    var sp = SPECIES[kind], birds = [];
    for (var i = 0; i < n; i++) {
      // a loose straggle: scattered along and across the line of flight
      var back = i * rnd(2, 5), lat = rnd(-1, 1) * (2 + i * 1.4);
      birds.push({
        sp: sp, x: sx - Math.cos(head) * back - Math.sin(head) * lat,
        y: sy - Math.sin(head) * back + Math.cos(head) * lat,
        h: head + rnd(-0.12, 0.12), v: sp.speed * rnd(0.92, 1.08),
        phase: Math.random() * 6.3, rate: sp.rate * rnd(0.9, 1.1), glide: 0, glideIn: rnd(1, 4),
        size: sp.span * rnd(0.92, 1.08), alt: rnd(5, 10), wob: Math.random() * 6
      });
    }
    flocks.push({ birds: birds, age: 0, R: R + 60, cx: cx, cy: cy });
    if (Math.random() < 0.55) setTimeout(function () { CC.audio.caw(kind); }, 500 + Math.random() * 1500);
  }
  CC.birds = { spawn: spawn, flocks: function () { return flocks; }, SPECIES: SPECIES };

  /* Wing pose from the beat phase. */
  function pose(b) {
    if (b.glide > 0) return { ext: 1, sweep: 0.06, vis: 0.98, finger: 0.9 };
    var down = 0.5 + 0.5 * Math.sin(b.phase);            // 1 mid-downstroke, 0 mid-upstroke
    var ext = 0.58 + 0.42 * down;                       // folds at the wrist on the way up
    var vis = 0.72 + 0.28 * Math.abs(Math.cos(b.phase)); // shortest at the top and bottom of the beat
    return { ext: ext, sweep: 0.42 * (1 - down), vis: vis, finger: down };
  }

  // One wing, from root to fingered tip, in units of the span. s = +1 / -1 side.
  // Returns the mapping so the feather detail can follow the same pose.
  function wingMap(S, s, p) {
    var half = 0.5 * S * p.ext * p.vis;
    var sw = p.sweep, c = Math.cos(sw), sn = Math.sin(sw), wy = 0.4 * half;
    return {
      half: half, S: S, s: s, spread: 0.012 * S * (0.3 + 0.7 * p.finger),
      at: function (x, y) {     // points past the wrist swing back with the sweep
        if (y <= wy) return [x, s * y];
        var dy = y - wy;
        return [x - dy * sn, s * (wy + dy * c)];
      }
    };
  }
  // trailing edge of the arm (secondaries), x at a span position y (0..0.62 half)
  function trailX(S, half, y) {
    var t = y / half;
    if (t < 0.1) return S * (-0.06 - 0.3 * t);
    if (t < 0.35) return S * (-0.09 - 0.12 * (t - 0.1));
    return S * (-0.12 + 0.074 * (t - 0.35));
  }
  function wingPath(ctx, S, s, p) {
    var m = wingMap(S, s, p), half = m.half, hand = m.at, spread = m.spread;
    var pts = [hand(0.07 * S, 0), hand(0.085 * S, 0.22 * half), hand(0.06 * S, 0.42 * half), hand(0.03 * S, 0.7 * half)];
    // primaries: separate tapered feathers ("fingers"), spread on the
    // downstroke, closed on the upstroke; the outer ones are the longest
    for (var f = 0; f < 6; f++) {
      var fx = 0.022 * S - f * (0.024 * S + spread);
      var len = 0.98 - f * 0.028 - (f === 0 ? 0.05 : 0);
      // a slender feather with a rounded tip, then the slot behind it
      pts.push(hand(fx + 0.004 * S, half * (len - 0.06)));
      pts.push(hand(fx + 0.001 * S, half * (len - 0.012)));
      pts.push(hand(fx - 0.005 * S, half * len));
      pts.push(hand(fx - 0.011 * S, half * (len - 0.014)));
      pts.push(hand(fx - 0.013 * S, half * (len - 0.05)));
      pts.push(hand(fx - 0.015 * S, half * (len - 0.13 - f * 0.01)));
    }
    // secondaries: a softly scalloped trailing edge, one bump per feather
    var n = 10;
    for (var k = 0; k <= n * 2; k++) {
      var y = 0.62 * half * (1 - k / (n * 2));
      pts.push(hand(trailX(S, half, y) - (k % 2 ? 0.009 * S : 0), y));
    }
    // keep every part wound the same way so the nonzero fill never punches holes
    if (s < 0) pts.reverse();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  }

  function bodyPath(ctx, b) {
    var S = b.size;
    // body: deep chest tapering to the tail, narrower neck
    ctx.moveTo(0.16 * S, 0.028 * S);
    ctx.bezierCurveTo(0.10 * S, 0.06 * S, -0.08 * S, 0.055 * S, -0.16 * S, 0.026 * S);
    ctx.lineTo(-0.16 * S, -0.026 * S);
    ctx.bezierCurveTo(-0.08 * S, -0.055 * S, 0.10 * S, -0.06 * S, 0.16 * S, -0.028 * S);
    ctx.closePath();
    ctx.moveTo(0.235 * S, 0);
    ctx.ellipse(0.19 * S, 0, 0.046 * S, 0.034 * S, 0, 0, Math.PI * 2);   // head
    var bl = b.sp.bill;                                                   // bill
    ctx.moveTo(0.225 * S, -0.014 * S);
    ctx.quadraticCurveTo((0.23 + bl * 0.5) * S, -0.01 * S, (0.23 + bl) * S, 0);
    ctx.quadraticCurveTo((0.23 + bl * 0.5) * S, 0.01 * S, 0.225 * S, 0.014 * S);
    ctx.closePath();
  }
  function tailPath(ctx, b) {
    var S = b.size;
    // tail: rounded wedge of twelve feathers, fanned a little in a turn
    var fan = 0.045 * S + Math.min(1, Math.abs(b.turn || 0)) * 0.04 * S;
    ctx.moveTo(-0.14 * S, 0.03 * S);
    ctx.quadraticCurveTo(-0.29 * S, fan * 1.1, -0.30 * S, 0);
    ctx.quadraticCurveTo(-0.29 * S, -fan * 1.1, -0.14 * S, -0.03 * S);
    ctx.closePath();
    return fan;
  }

  function silhouette(ctx, b, p) {
    var S = b.size;
    ctx.beginPath();
    wingPath(ctx, S, 1, p);
    wingPath(ctx, S, -1, p);
    bodyPath(ctx, b);
    tailPath(ctx, b);
  }

  /* Plumage detail, drawn only when the bird is big enough to show it:
     glossy coverts along the leading edge (the sun side catches the
     blue-purple sheen), a shaft line down each primary, the divisions
     between the secondaries and tail feathers, and the head markings
     (rook: bare grey-white face at the bill; jackdaw: grey nape, pale eye). */
  function detail(ctx, b, p, sunX, sunY, px, lk) {
    var S = b.size, sp = b.sp, k = Math.min(1, (px - 22) / 30) * lk;
    var lw = 0.9 * cam.mpp;                         // ~1 screen pixel in metres
    for (var side = -1; side <= 1; side += 2) {
      var m = wingMap(S, side, p), half = m.half, at = m.at;
      ctx.save();
      ctx.beginPath(); wingPath(ctx, S, side, p); ctx.clip();
      // coverts: a lighter glossy band along the front of the wing
      var lit = 0.4 + 0.35 * Math.max(-1, Math.min(1, sunY * side));
      ctx.globalAlpha = k * lit;
      ctx.strokeStyle = sp.sheen; ctx.lineWidth = 0.06 * S; ctx.lineJoin = 'round';
      ctx.beginPath();
      var a = at(0.07 * S, 0.02 * half), w = at(0.06 * S, 0.42 * half), e = at(0.03 * S, 0.66 * half);
      ctx.moveTo(a[0], a[1]); ctx.lineTo(w[0], w[1]); ctx.lineTo(e[0], e[1]); ctx.stroke();
      // greater-covert line, where the flight feathers start
      ctx.globalAlpha = k * 0.4;
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = lw * 1.2;
      ctx.beginPath();
      for (var t = 0; t <= 6; t++) {
        var yy = 0.66 * half * t / 6, q = at(S * (0.02 - 0.012 * Math.sin(t / 6 * Math.PI)), yy);
        if (t) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]);
      }
      ctx.stroke();
      // secondaries: faint pale divisions running back to each scallop
      ctx.strokeStyle = sp.edge; ctx.lineWidth = lw;
      ctx.beginPath();
      for (var j = 1; j < 10; j += 2) {
        var y = 0.62 * half * j / 10, r0 = at(0.012 * S, y), r1 = at(trailX(S, half, y) - 0.004 * S, y);
        ctx.moveTo(r0[0], r0[1]); ctx.lineTo(r1[0], r1[1]);
      }
      // primaries: a shaft down the middle of each finger
      for (var f = 0; f < 6; f++) {
        var fx = 0.022 * S - f * (0.024 * S + m.spread), len = 0.98 - f * 0.028 - (f === 0 ? 0.05 : 0);
        var p0 = at(fx - 0.018 * S, half * 0.66), p1 = at(fx - 0.005 * S, half * (len - 0.04));
        ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]);
      }
      ctx.stroke();
      ctx.restore();
    }
    // tail feather divisions
    ctx.save();
    ctx.beginPath(); var fan = tailPath(ctx, b); ctx.clip();
    ctx.globalAlpha = k * 0.8; ctx.strokeStyle = sp.edge; ctx.lineWidth = lw;
    ctx.beginPath();
    for (var tf = -1; tf <= 1; tf++) { ctx.moveTo(-0.15 * S, tf * 0.006 * S); ctx.lineTo(-0.31 * S, tf * fan * 0.42); }
    ctx.stroke();
    ctx.restore();
    // back: rounded body catching the light on the sun side
    ctx.globalAlpha = k;
    var g = ctx.createLinearGradient(0, -0.05 * S * sunY, 0, 0.05 * S * sunY);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, sp.sheen);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0.0, 0, 0.15 * S, 0.04 * S, 0, 0, Math.PI * 2); ctx.fill();
    // head markings
    if (sp.face) {
      ctx.fillStyle = sp.face;
      ctx.beginPath(); ctx.ellipse(0.227 * S, 0, 0.018 * S, 0.014 * S, 0, 0, Math.PI * 2); ctx.fill();
    }
    if (sp.nape) {
      ctx.fillStyle = sp.nape;
      ctx.beginPath(); ctx.ellipse(0.16 * S, 0, 0.032 * S, 0.034 * S, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#05050a';
      ctx.beginPath(); ctx.ellipse(0.205 * S, 0, 0.03 * S, 0.026 * S, 0, 0, Math.PI * 2); ctx.fill(); // black cap
    }
    if (px > 40) {           // eyes, either side of the head
      ctx.fillStyle = sp.eye;
      for (var es = -1; es <= 1; es += 2) {
        ctx.beginPath(); ctx.arc(0.2 * S, es * 0.027 * S, 0.0065 * S, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawBird(ctx, b, sunAz, lightK) {
    var p = pose(b), S = b.size;
    ctx.save();
    ctx.translate(b.x, b.y); ctx.rotate(b.h);
    ctx.fillStyle = b.sp.body;
    silhouette(ctx, b, p);
    ctx.fill('nonzero');
    var sunX = Math.cos(sunAz - b.h), sunY = Math.sin(sunAz - b.h);
    var px = S / cam.mpp;                       // wingspan on screen, pixels
    if (px > 22) {
      ctx.save(); detail(ctx, b, p, sunX, sunY, px, lightK); ctx.restore();
    } else {
      // far away: just a soft gloss on the sun side of the back
      ctx.fillStyle = b.sp.sheen;
      ctx.beginPath(); ctx.ellipse(sunX * 0.03 * S, sunY * 0.02 * S, 0.12 * S, 0.025 * S, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  CC.registerAmbient({
    id: 'birds',
    update: function (dt, t) {
      if (CC.reducedMotion) return;
      nextIn -= dt;
      if (nextIn <= 0) { spawn(); nextIn = rnd(18, 46); }
      var ptr = CC.pointer;
      flocks.forEach(function (f) {
        f.age += dt;
        f.birds.forEach(function (b) {
          var prevH = b.h;
          if (ptr) {
            var dx = b.x - ptr[0], dy = b.y - ptr[1], d = Math.hypot(dx, dy);
            if (d < 14) {
              var diff = Math.atan2(dy, dx) - b.h;
              diff = Math.atan2(Math.sin(diff), Math.cos(diff));
              b.h += diff * dt * 2.2;
              b.v = Math.min(20, b.v + dt * 10); b.glide = 0; b.glideIn = 2;
            }
          }
          b.h += Math.sin(t * 0.5 + b.wob) * 0.05 * dt;
          b.turn = (b.h - prevH) / Math.max(dt, 1e-3);
          b.x += Math.cos(b.h) * b.v * dt; b.y += Math.sin(b.h) * b.v * dt;
          // rowing flight with short glides
          if (b.glide > 0) {
            b.glide -= dt;
            if (b.glide <= 0) b.glideIn = rnd(1.5, 4.5);
          } else {
            b.phase += b.rate * dt;
            b.glideIn -= dt;
            if (b.glideIn <= 0) b.glide = rnd(0.4, 1.2);
          }
        });
      });
      flocks = flocks.filter(function (f) {
        return f.age < 4 || f.birds.some(function (b) { return Math.hypot(b.x - f.cx, b.y - f.cy) < f.R; });
      });
    },
    draw: function (ctx) {
      if (!flocks.length) return;
      var lt = CC.renderer.current || { sun: [0.4, 0.4, 0.8], night: 0, el: 40 };
      var sun = lt.sun, hl = Math.hypot(sun[0], sun[1]) || 1;
      var sinE = Math.max(0.12, sun[2]), tanE = sinE / Math.max(0.05, hl);
      var sunAz = Math.atan2(sun[1], sun[0]);
      var stretch = Math.min(2.6, 1 / sinE);
      var cropTop = CC.crop ? CC.crop().height : 0.9;
      var strength = (1 - lt.night) * Math.min(1, Math.max(0, (lt.el == null ? 30 : lt.el) / 8));
      ctx.save();
      // shadows first, projected away from the sun and softened by height
      if (strength > 0.02) {
        ctx.fillStyle = '#0c0906';
        flocks.forEach(function (f) {
          f.birds.forEach(function (b) {
            var hgt = b.alt - cropTop, off = Math.min(16, hgt / tanE);
            var blurPx = hgt * 0.0093 / cam.mpp;
            ctx.save();
            ctx.globalAlpha = 0.3 * strength * Math.max(0.35, 1 - blurPx * 0.08);
            if (blurPx > 0.6) ctx.filter = 'blur(' + Math.min(6, blurPx).toFixed(1) + 'px)';
            ctx.translate(b.x - sun[0] / hl * off, b.y - sun[1] / hl * off);
            ctx.rotate(sunAz); ctx.scale(stretch, 1); ctx.rotate(-sunAz);
            ctx.rotate(b.h);
            silhouette(ctx, b, pose(b));
            ctx.fill('nonzero');
            ctx.restore();
          });
        });
      }
      var lightK = 1 - 0.6 * lt.night;
      flocks.forEach(function (f) { f.birds.forEach(function (b) { drawBird(ctx, b, sunAz, lightK); }); });
      ctx.restore();
    }
  });
})();
