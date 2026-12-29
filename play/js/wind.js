/* wind.js: the wind over the field at this moment. The top view, the 3D view,
   the birds, the kite and the sound all read it from here.

     CC.wind.dir        unit vector it blows toward (field axes)
     CC.wind.gust       strength now, about 0.2 (still) to 1.3 (gusty)
     CC.wind.local      how hard a gust is crossing the view, for the sound
     CC.wind.time       the clock the shaders run on, in seconds
     CC.wind.set(o)     change numbers from wind-settings.js while it runs
     CC.wind.send(x, y, strength)   start one gust at a spot
     CC.wind.at(x, y)   the gust at a spot */
(function () {
  'use strict';
  var N = CC.WIND, NAMES = Object.keys(N);
  var LEVELS = { calm: 0.28, breeze: 0.85, gusty: 1.3 };
  var wind = CC.wind = {
    angle: 0.55, level: null, dir: [1, 0], gust: 0.5, local: 0.2, time: 0,
    numbers: new Float32Array(NAMES.map(function (k) { return N[k]; })),   // as the shaders take them (uW)
    push: [0, 0, 1e6, 0]   // the gust sent by hand: along, across, age in seconds, strength
  };

  wind.set = function (o) {
    NAMES.forEach(function (k, i) { if (isFinite(o[k])) wind.numbers[i] = N[k] = +o[k]; });
  };
  wind.send = function (x, y, strength) {
    var a = axes(x, y); wind.push = [a[0], a[1], 0, strength];
  };
  wind.at = function (x, y) {
    var a = axes(x, y); return gustField(a[0], a[1], wind.time) * wind.gust;
  };
  /* The strength to settle at. 'auto' follows the day as real wind does over
     farmland: near calm at night and dawn (the air near the ground settles),
     rising through the morning to a peak mid-afternoon, easing off toward
     dusk; and each day is a little windier or stiller than the last. */
  wind.target = function () {
    var s = CC.settings;
    if (LEVELS[s.wind]) return LEVELS[s.wind];
    var day = 0.5 - 0.5 * Math.cos((s.hour - 3) / 24 * Math.PI * 2);   // 0 at 03:00, 1 at 15:00
    var weather = 0.8 + 0.45 * fract(Math.sin(Math.floor(s.day) * 12.9898) * 43758.5453);
    return (0.25 + 0.85 * day * day) * weather;
  };
  // once a frame, before anything is drawn
  wind.tick = function (time) {
    var dt = Math.max(0, Math.min(0.5, time - wind.time)), a = wind.angle + 0.35 * Math.sin(time * 0.006);
    wind.time = time;
    wind.dir = [Math.cos(a), Math.sin(a)];
    wind.push[2] += dt;
    // ease toward the target, so a change of setting rolls in over a few seconds
    var target = wind.target();
    wind.level = wind.level == null ? target : wind.level + (target - wind.level) * Math.min(1, dt * 0.6);
    wind.gust = wind.level * (0.8 + 0.2 * Math.sin(time * 0.07));
    wind.local = gustInView();
  };

  wind.gustAt = gustField;   // by along, across and time, for the dev checks

  function axes(x, y) { var d = wind.dir; return [x * d[0] + y * d[1], -x * d[1] + y * d[0]]; }   // field -> along and across the wind
  function fract(x) { return x - Math.floor(x); }
  function smooth(a, b, x) { var k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); }
  function hash(x, y) {   // the shaders' hash
    var a = fract(x * 0.1031), b = fract(y * 0.1031), c = a;
    var d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
    return fract((a + b + 2 * d) * (c + d));
  }
  function hash2(x, y) { return [hash(x, y), hash(x + 17.31, y + 17.31)]; }
  /* gustField() of glsl/wind.js, so the sound swells when a gust really is
     crossing the screen. Ragged fronts and streaks are left out: they cannot
     be heard. */
  function gustField(along, across, t) {
    var big = Math.max(N.gustSize, 1), cw = 110 * big, ch = 85 * big;
    var qx = along - t * 0.5, qy = across + 10 * Math.sin(along * 0.006 + t * 0.03);
    var c0x = Math.floor(qx / cw), c0y = Math.floor(qy / ch), g = 0;
    var rare = 1 - N.gustOften * (0.35 + 0.4 * Math.max(0, Math.min(1.4, wind.gust)));
    for (var j = -1; j <= 1; j++) for (var i = -1; i <= 1; i++) {
      var cx = c0x + i, cy = c0y + j, h = hash2(cx, cy), hold = (5 + 5 * h[0]) * N.gustLast;
      var per = hold + (2 + 6 * h[1]) * N.gustLull + 3.5 + 8.8 / N.gustSpeed;
      var tt = t / per + h[1] * 11, k = Math.floor(tt), sec = (tt - k) * per, spell = Math.floor(k / 4);
      var r3 = hash(cx * 3.7 + spell * 5.3, cy * 3.7 + spell * 5.3);
      if (r3 < rare) continue;
      var r = hash2(cx + spell * 17.13, cy + spell * 31.71), b = hash2(cx + k * 7.13, cy + k * 3.71);
      var dx = qx - (cx + 0.3 + 0.4 * r[0] + 0.12 * (b[0] - 0.5)) * cw, dy = qy - (cy + 0.3 + 0.4 * r[1] + 0.12 * (b[1] - 0.5)) * ch;
      g = Math.max(g, (0.6 + 0.55 * b[0]) * body(dx, dy, (0.7 + 0.7 * r[1]) * N.gustSize, sec, hold) * (1 - smooth(per - 1, per, sec)));
    }
    var P = wind.push;
    if (P[3] > 0 && P[2] < 90) g = Math.max(g, P[3] * body(along - P[0] - 40 * N.gustSize, across - P[1], N.gustSize, P[2], 6 * N.gustLast));
    return g * N.gustPush;
  }
  // one blow over one patch: dx, dy from its middle, sec since it began, hold how long it blows at a spot
  function body(dx, dy, size, sec, hold) {
    var len = size * 46, wid = size * 34, r2 = dx * dx / (len * len) + dy * dy / (wid * wid);
    var here = sec - (dx + len * 1.3) / (15 * N.gustSpeed);
    return 1.05 * Math.exp(-r2 * r2) * smooth(0, 1.3 / Math.max(N.gustEdge, 0.1), here) * (1 - smooth(hold, hold + 3.5, here));
  }
  // nine points across the view
  function gustInView() {
    var cam = CC.camera, sum = 0, top = 0;
    var w = cam.w * cam.mpp, h = cam.h * cam.mpp, x = cam.x + w / 2, y = cam.y + h / 2;
    w = Math.min(w, 400) * 0.35; h = Math.min(h, 400) * 0.35;
    for (var j = -1; j <= 1; j++) for (var i = -1; i <= 1; i++) {
      var a = axes(x + i * w, y + j * h), g = gustField(a[0], a[1], wind.time);
      sum += g; top = Math.max(top, g);
    }
    return Math.min(1, 0.5 * top + 0.5 * sum / 9 * 2.5) * wind.gust;
  }
})();
