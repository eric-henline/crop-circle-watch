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

  function axes(x, y) { var d = wind.dir; return [x * d[0] + y * d[1], -x * d[1] + y * d[0]]; }   // field -> along and across the wind
  function fract(x) { return x - Math.floor(x); }
  function smooth(a, b, x) { var k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); }
  function hash(x, y) {   // the shaders' hash
    var a = fract(x * 0.1031), b = fract(y * 0.1031), c = a;
    var d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
    return fract((a + b + 2 * d) * (c + d));
  }
  /* gustField() of glsl/wind.js, so the sound swells when a gust really is
     crossing the screen. Ragged fronts and streaks are left out: they cannot
     be heard. */
  function gustField(along, across, t) {
    var qx = along - t * 1.5, qy = across + 10 * Math.sin(along * 0.006 + t * 0.03);
    var c0x = Math.floor(qx / 150), c0y = Math.floor(qy / 110), g = 0;
    var rare = 1 - N.gustOften * (0.14 + 0.28 * Math.max(0, Math.min(1.4, wind.gust)));
    for (var j = -1; j <= 1; j++) for (var i = -3; i <= 1; i++) {
      var cx = c0x + i, cy = c0y + j;
      var per = (16 + 22 * hash(cx, cy)) * N.gustLast, tt = t / per + hash(cx + 17.31, cy + 17.31) * 11, k = Math.floor(tt), ph = tt - k;
      var r3 = hash(cx * 3.7 + k * 5.3, cy * 3.7 + k * 5.3);
      if (r3 < rare) continue;
      var sx = cx + k * 17.13, sy = cy + k * 31.71, rx = hash(sx, sy), ry = hash(sx + 17.31, sy + 17.31);
      var run = Math.min((110 + 160 * fract(r3 * 7.3)) * N.gustSpeed * N.gustLast, 420) * ph;
      var dx = qx - ((cx + 0.05 + 0.3 * rx) * 150 + run), dy = qy - ((cy + 0.2 + 0.6 * ry) * 110 + (rx - 0.5) * 30 * ph);
      g = Math.max(g, (0.55 + 0.6 * rx) * body(dx, dy, ph, (0.7 + 0.7 * ry) * N.gustSize, true));
    }
    var P = wind.push, age = P[2] / (14 * N.gustLast);
    if (P[3] > 0 && age < 1) g = Math.max(g, P[3] * body(along - P[0] - 7 * N.gustSpeed * P[2], across - P[1], 0.12 + 0.88 * age, 0.9 * N.gustSize, false));
    return g * N.gustPush;
  }
  // one gust, dx ahead of its middle and dy to the side; ph is 0 at birth, 1 when it has died
  function body(dx, dy, ph, size, flare) {
    var len = size * (16 + 26 * ph), wid = size * (14 + 24 * ph) * (flare ? 1 + 0.3 * Math.max(-1, Math.min(1, -dx / len)) : 1);
    if (dx > 0) dx *= 2.2;   // a sudden front, a long tail
    return Math.exp(-dx * dx / (len * len) - dy * dy / (wid * wid)) * smooth(0, 0.25, ph) * (1 - smooth(0.5, 1, ph));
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
