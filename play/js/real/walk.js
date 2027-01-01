/* walk.js: stand in the crop. Puts the 3D view's orbit camera at eye height, so the 3D code is untouched:
   the orbit target sits 6 m ahead of the walker and its distance is those same 6 m. */
(function () {
  'use strict';
  var W = CC.walk = { on: false }, EYE = 1.68, AHEAD = 6, F = CC.FIELD, me, keys = {}, el, map, look = null, view, before;

  function build() {
    el = document.createElement('div'); el.className = 'nx-walk'; el.hidden = true; el.tabIndex = -1;
    el.innerHTML = '<div class="nx-walk-bar fc-panel"><span class="nx-where" aria-live="off"></span>' +
      '<button type="button" class="fc-btn" data-do="up">See it from above</button><button type="button" class="fc-btn" data-do="out">Stop walking</button></div>' +
      '<div class="nx-mini fc-panel"><canvas width="320" height="320" role="img" aria-label="Where you are in the design"></canvas></div>' +
      '<p class="nx-keys fc-panel">' + (matchMedia('(pointer: coarse)').matches ? 'Drag to look around.' : 'Drag to look. W A S D or arrow keys to walk, Shift to go faster.') + '</p>' +
      '<button type="button" class="nx-go fc-btn fc-panel" data-do="go">Hold to walk</button>';
    document.getElementById('ui').appendChild(el);
    map = el.querySelector('canvas');
    el.querySelector('[data-do=up]').onclick = function () { W.stop(true); };
    el.querySelector('[data-do=out]').onclick = function () { W.stop(false); };
    var go = el.querySelector('[data-do=go]');
    go.addEventListener('pointerdown', function (e) { e.stopPropagation(); keys.w = true; });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) { go.addEventListener(t, function () { keys.w = false; }); });
    el.addEventListener('pointerdown', function (e) { if (e.target.closest('button')) return; look = [e.clientX, e.clientY]; try { el.setPointerCapture(e.pointerId); } catch (err) { /* gone already */ } });
    el.addEventListener('pointermove', function (e) {
      if (!look) return;
      me.yaw -= (e.clientX - look[0]) * 0.0045; me.tilt = Math.max(-0.5, Math.min(1.1, me.tilt - (e.clientY - look[1]) * 0.0035));
      look = [e.clientX, e.clientY];
    });
    ['pointerup', 'pointercancel'].forEach(function (t) { el.addEventListener(t, function () { look = null; }); });
  }
  var NAMES = { arrowup: 'w', arrowdown: 's', arrowleft: 'a', arrowright: 'd', w: 'w', a: 'a', s: 's', d: 'd', shift: 'shift' };
  window.addEventListener('keydown', function (e) {
    if (!W.on) return;
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); W.stop(false); return; }
    var k = NAMES[e.key.toLowerCase()];
    if (k) { keys[k] = true; e.preventDefault(); }
    if (e.key !== 'Tab' && e.key !== 'Enter' && e.key !== ' ') e.stopPropagation();   // the drawing shortcuts rest while walking
  }, true);
  window.addEventListener('keyup', function (e) { var k = NAMES[e.key.toLowerCase()]; if (k) keys[k] = false; }, true);
  window.addEventListener('blur', function () { keys = {}; });

  function laidAt(x, z) {
    var K = CC.laymap.K, px = Math.floor(x * K), py = Math.floor(z * K);
    return px >= 0 && py >= 0 && px < CC.laymap.SIZE && py < CC.laymap.SIZE && CC.laymap.pixels({ x0: px, y0: py, x1: px + 1, y1: py + 1 })[0] > 127;
  }
  function box() {
    var b = null;
    CC.doc.objects.forEach(function (o) { if (o.mode !== 'plant') CC.geom.instances(o).forEach(function (i) { b = CC.geom.boxUnion(b, CC.shapes[o.type].bounds(i)); }); });
    return b || { x0: F / 2 - 20, y0: F / 2 - 20, x1: F / 2 + 20, y1: F / 2 + 20 };
  }
  // somewhere already flattened, toward the south edge, facing the middle
  function start(b) {
    var cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, R = Math.max(b.x1 - b.x0, b.y1 - b.y0) / 2;
    for (var q = 0.85; q > 0.05; q -= 0.05) for (var i = 0; i < 24; i++) {
      var a = Math.PI / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 12, x = cx + Math.cos(a) * R * q, z = cy + Math.sin(a) * R * q;
      if (laidAt(x, z)) return { x: x, z: z, yaw: Math.atan2(x - cx, z - cy), tilt: 0.12, cx: cx, cy: cy, R: R, bob: 0 };
    }
    return { x: cx, z: cy, yaw: 0, tilt: 0.12, cx: cx, cy: cy, R: R, bob: 0 };
  }

  var plan = document.createElement('canvas'); plan.width = plan.height = 320;
  function drawPlan() {               // the design as a small plan: laid crop pale, standing crop dark
    var K = CC.laymap.K, side = me.R * 2.3, c = document.createElement('canvas'), n = 160; c.width = c.height = n;
    var g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = 'rgb(0,128,128)'; g.fillRect(0, 0, n, n);
    g.drawImage(CC.laymap.canvas, (me.cx - side / 2) * K, (me.cy - side / 2) * K, side * K, side * K, 0, 0, n, n);
    var im = g.getImageData(0, 0, n, n), d = im.data;
    for (var i = 0; i < d.length; i += 4) { var k = Math.min(1, d[i] / 224); d[i] = 92 + 151 * k; d[i + 1] = 74 + 154 * k; d[i + 2] = 40 + 144 * k; }
    g.putImageData(im, 0, 0);
    var p = plan.getContext('2d'); p.imageSmoothingQuality = 'high'; p.drawImage(c, 0, 0, 320, 320);
  }
  function drawMini() {
    var g = map.getContext('2d'), side = me.R * 2.3, x = (me.x - me.cx) / side * 320 + 160, y = (me.z - me.cy) / side * 320 + 160;
    x = Math.max(8, Math.min(312, x)); y = Math.max(8, Math.min(312, y));
    g.drawImage(plan, 0, 0);
    g.save(); g.translate(x, y); g.rotate(-me.yaw);
    g.fillStyle = 'rgba(180,72,47,0.35)'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 52, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); g.closePath(); g.fill();
    g.fillStyle = '#b4482f'; g.strokeStyle = '#fff4e6'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 8, 0, 7); g.fill(); g.stroke(); g.restore();
  }

  var said = 0;
  function place(dt) {
    var f = (keys.w ? 1 : 0) - (keys.s ? 1 : 0), r = (keys.d ? 1 : 0) - (keys.a ? 1 : 0), v = (keys.shift ? 7 : 2.6) * dt, L = Math.hypot(f, r) || 1;
    me.x = Math.max(2, Math.min(F - 2, me.x + (-Math.sin(me.yaw) * f + Math.cos(me.yaw) * r) / L * v));
    me.z = Math.max(2, Math.min(F - 2, me.z + (-Math.cos(me.yaw) * f - Math.sin(me.yaw) * r) / L * v));
    if (f || r) me.bob += dt * (keys.shift ? 13 : 8);
    var o = view.orbit, flat = Math.cos(me.tilt) * AHEAD, bob = CC.reducedMotion ? 0 : Math.sin(me.bob) * 0.025;
    view.anim = null; view.user = true;
    o.yaw = me.yaw; o.pitch = me.tilt; o.dist = AHEAD;
    o.target.set(me.x - Math.sin(me.yaw) * flat, EYE + bob - Math.sin(me.tilt) * AHEAD, me.z - Math.cos(me.yaw) * flat);
    drawMini();
    said += dt;
    if (said > 0.25) {
      said = 0;
      var away = Math.hypot(me.x - me.cx, me.z - me.cy);
      el.querySelector('.nx-where').textContent = (away < 2 ? 'At the centre' : Math.round(away) + ' m from the centre') + ', facing ' + CC.sun.compass((360 - me.yaw * 180 / Math.PI % 360 + 360) % 360) + (laidAt(me.x, me.z) ? '. On flattened crop.' : '. In standing crop.');
    }
  }
  CC.registerAmbient({ id: 'walk', update: function (dt) { if (W.on) place(dt); }, draw: function () {} });

  W.start = function () {
    if (W.on) return Promise.resolve(true);
    if (!el) build();
    if (CC.reveal.on) CC.reveal.stop();
    before = CC.reveal3d.drawing;
    CC.ui.toast('Opening the field.', 900);
    return CC.reveal3d.enterDraw().then(function (ok) {
      if (!ok) { CC.ui.toast('Walking needs WebGL 2, which could not start here.'); return false; }
      CC.emit('view3d', true);
      view = CC.reveal3d.debug(); me = start(box()); keys = {};
      CC.pointer = null; CC.tool.hover = null; CC.select([]);
      drawPlan();
      document.body.classList.add('is-walking'); el.hidden = false; W.on = true; said = 1;
      place(0); el.focus();
      return true;
    });
  };
  // up: rise to look down on it, still in 3D. Otherwise back to however you were drawing.
  W.stop = function (up) {
    if (!W.on) return;
    W.on = false; el.hidden = true; document.body.classList.remove('is-walking');
    var o = view.orbit; o.target.y = 0; o.pitch = 0.3;
    if (up || before) {
      var c = CC.camera, m = me.R * 2.9 / Math.min(c.w, c.h);
      c.proj.animateTo({ x: me.cx - c.w / 2 * m, y: me.cy - c.h / 2 * m, mpp: m }, 2600);
      view.anim.to.pitch = 0.95;
    } else CC.toggle3d(false);
    CC.emit('walk-end');
  };
  W.debug = function () { return me; };
})();
