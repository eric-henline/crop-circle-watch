/* app.js: boot. Wires the canvases, input, the frame loop, autosave, share
   links, menu actions, the first-run tips and the dawn reveal. */
(function () {
  'use strict';
  var G = CC.geom, cam = CC.camera, R = CC.renderer, O = CC.overlay;
  var SAVE_KEY = 'fieldcraft.doc.v1', SET_KEY = 'fieldcraft.settings.v1', TIP_KEY = 'fieldcraft.tips.v1';

  var stage = document.getElementById('stage');
  var glc = document.getElementById('field');
  var ovc = document.getElementById('overlay');
  var ui = document.getElementById('ui');

  /* ---- storage --------------------------------------------------------- */
  function readJSON(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
  function writeJSON(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  var saveTimer = 0;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { writeJSON(SAVE_KEY, CC.doc); }, 400);
  }
  var KEEP = ['symN', 'mirror', 'snap', 'symCx', 'symCy', 'hour', 'day', 'sound', 'crop', 'timeFlow', 'tramlines', 'wind'];
  function saveSettings() {
    var s = {}; KEEP.forEach(function (k) { s[k] = CC.settings[k]; });
    s.tool = CC.tool && CC.tool.id;
    writeJSON(SET_KEY, s);
  }

  /* ---- share links: the design packed into the URL hash --------------- */
  function b64url(bytes) {
    var s = ''; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64url(str) {
    str = str.replace(/-/g, '+').replace(/_/g, '/');
    var s = atob(str), out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function pack(doc) {
    var bytes = new TextEncoder().encode(JSON.stringify(doc));
    if (!window.CompressionStream) return Promise.resolve('j' + b64url(bytes));
    var stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Response(stream).arrayBuffer().then(function (buf) { return 'z' + b64url(new Uint8Array(buf)); });
  }
  function unpack(str) {
    var kind = str[0], bytes = unb64url(str.slice(1));
    if (kind === 'j') return Promise.resolve(JSON.parse(new TextDecoder().decode(bytes)));
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(stream).text().then(JSON.parse);
  }

  /* ---- design bounds (for fit and reveal) ----------------------------- */
  function designBox() {
    var box = null;
    CC.doc.objects.forEach(function (o) {
      if (o.mode === 'plant') return;
      var sh = CC.shapes[o.type];
      G.instances(o).forEach(function (inst) { box = G.boxUnion(box, sh.bounds(inst)); });
    });
    return box;
  }
  function fitView(ms) {
    var b = designBox();
    if (!b) { var c = CC.FIELD / 2; b = { x0: c - 70, y0: c - 70, x1: c + 70, y1: c + 70 }; }
    cam.animateTo(cam.viewFor(b, 0.22), ms || 800);
  }

  /* ---- export ------------------------------------------------------- */
  function download(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  function exportPNG() {
    R.draw(simTime);
    var out = document.createElement('canvas');
    out.width = glc.width; out.height = glc.height;
    var ctx = out.getContext('2d');
    ctx.drawImage(glc, 0, 0);
    var scale = glc.width / cam.w;
    O.world(ctx, scale);
    CC.ambients.forEach(function (a) { a.draw(ctx, O); });
    out.toBlob(function (b) { download(b, 'fieldcraft-' + new Date().toISOString().slice(0, 10) + '.png'); }, 'image/png');
    CC.ui.toast('Saved a picture of the field.');
  }

  /* ---- menu actions (CC.registerAction adds more) ------------------- */
  CC.registerAction({ id: 'new', label: 'Clear', dock: true, run: function () {
    if (!CC.doc.objects.length) return;
    CC.checkpoint(); CC.doc = CC.newDoc(); CC.select([]); CC.changed();
    CC.ui.toast('Field cleared. Undo brings your design back.');
  } });
  CC.registerAction({ id: 'fit', label: 'Fit', dock: true, hint: 'F', run: function () { fitView(); } });
  CC.registerAction({ id: 'png', label: 'Save picture (PNG)', run: exportPNG });
  CC.registerAction({ id: 'share', label: 'Copy share link', run: function () {
    pack(CC.doc).then(function (p) {
      var url = location.href.split('#')[0] + '#d=' + p;
      var done = function () { CC.ui.toast('Link copied. Anyone who opens it sees this design.'); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { prompt('Copy this link', url); });
      else prompt('Copy this link', url);
    });
  } });
  CC.registerAction({ id: 'savefile', label: 'Save design file', run: function () {
    download(new Blob([JSON.stringify(CC.doc)], { type: 'application/json' }), 'fieldcraft-design.json');
  } });
  CC.registerAction({ id: 'openfile', label: 'Open design file', run: function () {
    var inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = function () {
      var f = inp.files[0]; if (!f) return;
      f.text().then(function (t) {
        try { var d = JSON.parse(t); if (!CC.isDoc(d)) throw new Error('not a design'); CC.load(d, true); fitView(); CC.ui.toast('Design opened.'); }
        catch (e) { CC.ui.toast('That file is not a Fieldcraft design.'); }
      });
    };
    inp.click();
  } });
  CC.registerAction({ id: 'help', label: 'Keyboard shortcuts', hint: '?', run: function () { CC.ui.toggleHelp(true); } });

  /* ---- the dawn reveal ------------------------------------------------- */
  var reveal = CC.reveal = { on: false };
  reveal.start = function () {
    if (reveal.on) return reveal.stop();
    reveal.on = true; reveal.t = 0; reveal.prev = CC.settings.hour;
    reveal.rise = CC.sun.sunrise(CC.settings.day);
    if (CC.tool && CC.tool.onCancel) CC.tool.onCancel();
    CC.select([]);
    document.body.classList.add('is-revealing');
    CC.settings.hour = reveal.rise - 1.4; CC.emit('settings', 'hour');
    var b = designBox();
    if (b && !cam.proj) cam.animateTo(cam.viewFor(b, 0.38), 5200);
    CC.ui.caption('');
    CC.emit('reveal');
    // In 3D when the browser can (three.js loads on first use); the 2D
    // reveal above carries on underneath if it cannot.
    if (CC.reveal3d && CC.reveal3d.supported()) {
      CC.reveal3d.start().then(function (ok) { reveal.in3d = !!ok; });
    }
  };
  reveal.stop = function () {
    if (!reveal.on) return;
    reveal.on = false;
    reveal.in3d = false;
    if (CC.reveal3d) CC.reveal3d.stop();
    document.body.classList.remove('is-revealing');
    CC.ui.caption('');
    CC.set('hour', reveal.prev);
  };
  reveal.update = function (dt) {
    if (!reveal.on) return;
    reveal.t += dt;
    var t = reveal.t;
    // hold at night, then sunrise into morning light
    var k = Math.max(0, Math.min(1, (t - 1.2) / 7.5));
    k = k * k * (3 - 2 * k);
    // in 3D the morning runs on until the sun is ~20 degrees up, high enough
    // for the walls to throw clean shadows across the lay
    CC.settings.hour = reveal.rise - 1.4 + (reveal.in3d ? 4.2 : 3.0) * k;
    CC.ui.syncSettings();
    if (t > 4.5 && !reveal.birds) { reveal.birds = true; if (CC.birds) CC.birds.spawn(); }
    if (t > 8.6 && !reveal.captioned) {
      reveal.captioned = true;
      var n = CC.doc.objects.length;
      CC.ui.caption(n ? 'Your crop circle at sunrise.' : 'Nothing here yet. Draw something first.');
    }
  };

  /* ---- first-run tips ------------------------------------------------ */
  var tips = readJSON(TIP_KEY) || { step: 0, off: false };
  var TOUCH = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;   // no keys to mention
  var TIPS = TOUCH ? [
    'Pick <b>Circle</b>, press where the stake goes, and drag the rope out to flatten a circle.',
    'Now tap <b>Pattern</b>, set Symmetry to 6, and paint with the <b>Stomp</b> brush.',
    'Flattened too much? The <b>Replant</b> brush stands crop back up, and the undo arrow is at the top.',
    '<b>Select</b> drags shapes around; two fingers move and zoom the field. Then press <b>Reveal</b>.'
  ] : [
    'Pick <b>Circle</b> (C), press where the stake goes, and drag the rope out to flatten a circle.',
    'Now press <b>6</b> for six-fold symmetry and paint with the <b>Stomp</b> brush (B).',
    'Flattened too much? The <b>Replant</b> brush (E) stands crop back up, and Cmd/Ctrl-Z undoes.',
    '<b>Select</b> (V) drags shapes around; <b>Mirror copy</b> reflects the design. Then press <b>Reveal</b>.'
  ];
  function showTip() {
    if (tips.off || tips.step >= TIPS.length) { CC.ui.hint(null); return; }
    CC.ui.hint(TIPS[tips.step]);
  }
  function advance(to) {
    if (tips.off || tips.step >= to) return;
    tips.step = to; writeJSON(TIP_KEY, tips); showTip();
  }
  CC.on('hints-off', function () { tips.off = true; writeJSON(TIP_KEY, tips); });
  CC.on('created', function (o) {
    if (tips.step === 0 && o.type === 'circle') advance(1);
    else if (tips.step === 1 && o.sym) advance(2);
    else if (tips.step === 2 && o.mode === 'plant') advance(3);
  });
  CC.on('history', function () { if (tips.step === 2 && CC.canRedo()) advance(3); });
  CC.on('reveal', function () { if (tips.step === 3) advance(4); });

  /* ---- sizing ---------------------------------------------------------- */
  var dpr = 1, ovScale = 1;
  function resize() {
    var w = stage.clientWidth, h = stage.clientHeight;
    var d = window.devicePixelRatio || 1;
    dpr = Math.min(d, CC.renderer.dprCap || 2);   // field shader resolution (lowered if frames run slow)
    ovScale = Math.min(d, 2);         // overlay stays crisp
    glc.width = Math.round(w * dpr); glc.height = Math.round(h * dpr);
    ovc.width = Math.round(w * ovScale); ovc.height = Math.round(h * ovScale);
    cam.resize(w, h, dpr);
  }

  /* ---- input ----------------------------------------------------------- */
  var spaceDown = false, panning = null, orbiting = null, pointers = new Map(), pinch = null, swallowed = new Set();
  function evInfo(e) {
    var r = ovc.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    var w = cam.toWorld(sx, sy);
    return { sx: sx, sy: sy, wx: w[0], wy: w[1], shift: e.shiftKey, alt: e.altKey, meta: e.metaKey || e.ctrlKey, button: e.button };
  }
  ovc.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  ovc.addEventListener('pointerdown', function (e) {
    CC.audio.start();
    if (reveal.on) { reveal.stop(); return; }
    // a tap on the field while a menu or panel is open just closes it
    if (CC.ui.dismissPopups()) { swallowed.add(e.pointerId); return; }
    try { ovc.setPointerCapture(e.pointerId); } catch (err) { /* synthetic or already-ended pointer */ }
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) {                 // two fingers: pinch and pan
      if (CC.tool.onCancel) CC.tool.onCancel();
      var p = Array.from(pointers.values());
      pinch = { d: Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]), c: [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2], a: Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]) };
      return;
    }
    // in 3D: right-drag turns the view; middle-drag or Space-drag moves it
    if (cam.proj && e.button === 2) {
      orbiting = [e.clientX, e.clientY]; ovc.style.cursor = 'grabbing'; return;
    }
    if (e.button === 1 || e.button === 2 || spaceDown) {
      panning = [e.clientX, e.clientY]; ovc.style.cursor = 'grabbing'; return;
    }
    if (e.button !== 0) return;
    CC.tool.onDown(evInfo(e));
  });
  ovc.addEventListener('pointermove', function (e) {
    var info = evInfo(e);
    CC.pointer = [info.wx, info.wy];
    if (swallowed.has(e.pointerId)) return;
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && pointers.size === 2) {
      var p = Array.from(pointers.values());
      var d = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]), c = [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2];
      var r = ovc.getBoundingClientRect();
      cam.pan(c[0] - pinch.c[0], c[1] - pinch.c[1]);
      cam.zoomAt(c[0] - r.left, c[1] - r.top, pinch.d / d);
      var a = Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]), turn = a - pinch.a;
      if (cam.proj) cam.proj.turn(Math.atan2(Math.sin(turn), Math.cos(turn)));   // in 3D a twist turns the view
      pinch = { d: d, c: c, a: a };
      return;
    }
    if (orbiting) {
      if (cam.proj) cam.proj.orbit(e.clientX - orbiting[0], e.clientY - orbiting[1]);
      orbiting = [e.clientX, e.clientY];
      return;
    }
    if (panning) {
      cam.pan(e.clientX - panning[0], e.clientY - panning[1]);
      panning = [e.clientX, e.clientY];
      return;
    }
    CC.tool.onMove(info);
  });
  function endPointer(e) {
    if (swallowed.delete(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (pinch) { if (pointers.size < 2) pinch = null; return; }
    if (panning || orbiting) { panning = orbiting = null; CC.ui.setCursor(spaceDown ? 'grab' : (CC.tool.cursor || 'crosshair')); return; }
    CC.tool.onUp(evInfo(e));
  }
  ovc.addEventListener('pointerup', endPointer);
  ovc.addEventListener('pointercancel', function (e) {
    if (swallowed.delete(e.pointerId)) return;
    pointers.delete(e.pointerId); pinch = null; panning = null; orbiting = null;
    if (CC.tool.onCancel) CC.tool.onCancel();
  });
  ovc.addEventListener('pointerleave', function () { if (!CC.tool.dragging || !CC.tool.dragging()) { CC.pointer = null; CC.tool.hover = null; } });

  // Trackpad two-finger scroll pans, pinch (ctrl+wheel) zooms; a mouse wheel zooms.
  ovc.addEventListener('wheel', function (e) {
    e.preventDefault();
    var r = ovc.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    var mouseWheel = e.deltaMode === 1 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY));
    if (e.ctrlKey || mouseWheel) {
      var dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      cam.zoomAt(sx, sy, Math.exp(dy * (e.ctrlKey ? 0.01 : 0.0018)));
    } else if (cam.proj) {
      cam.proj.orbit(-e.deltaX, -e.deltaY);   // in 3D a two-finger scroll turns the view
    } else {
      cam.pan(-e.deltaX, -e.deltaY);
    }
  }, { passive: false });

  function typing(e) {
    var t = e.target;
    return t && (t.tagName === 'INPUT' && t.type !== 'range' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  }
  document.addEventListener('keydown', function (e) {
    if (typing(e)) return;
    if (reveal.on) {
      // in 3D only Escape (or R again) leaves, so the view can be enjoyed
      if (!reveal.in3d || e.key === 'Escape' || e.key.toLowerCase() === 'r') { e.preventDefault(); reveal.stop(); }
      return;
    }
    var mod = e.metaKey || e.ctrlKey, k = e.key;
    if (mod && k.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) CC.redo(); else CC.undo(); return; }
    if (mod && k.toLowerCase() === 'y') { e.preventDefault(); CC.redo(); return; }
    if (k === 'Escape' && CC.ui.dismissPopups()) return;
    if (CC.tool.onKey && CC.tool.onKey(e)) { e.preventDefault(); return; }
    if (mod) return;
    if (k === ' ') { if (!spaceDown) { spaceDown = true; CC.ui.setCursor('grab'); } e.preventDefault(); return; }
    if (/^[1-9]$/.test(k)) { CC.set('symN', parseInt(k, 10)); return; }
    var lk = k.toLowerCase();
    if (lk === 'm') { CC.set('mirror', !CC.settings.mirror); return; }
    if (lk === 'g') { CC.set('snap', !CC.settings.snap); CC.ui.toast('Snap ' + (CC.settings.snap ? 'on' : 'off')); return; }
    if (lk === 't') { CC.set('tramlines', !CC.settings.tramlines); CC.ui.toast('Tractor lines ' + (CC.settings.tramlines ? 'shown' : 'hidden')); return; }
    if (lk === 'f') { fitView(); return; }
    if (lk === 'r') { reveal.start(); return; }
    if (lk === 'd') { CC.toggle3d(); return; }
    if (lk === 'x') {   // flip the lay direction: of the selection, or of the tool
      if (CC.tool.id === 'select') { CC.selectActions.flipLay(); return; }
      var lay = (CC.tool.options || []).filter(function (o) { return o.id === 'lay'; })[0];
      if (!lay) return;
      var i = lay.choices.findIndex(function (c) { return c.value === CC.tool.opts.lay; });
      var next = lay.choices[(i + 1) % lay.choices.length];
      CC.tool.opts.lay = next.value;
      CC.emit('options', CC.tool);
      CC.ui.toast('Lay: ' + next.label.toLowerCase());
      return;
    }
    if (k === '?') { CC.ui.toggleHelp(); return; }
    var t = CC.tools.filter(function (x) { return x.key === lk; })[0];
    if (t) CC.ui.setTool(t.id);
  });
  document.addEventListener('keyup', function (e) {
    if (e.key === ' ') { spaceDown = false; CC.ui.setCursor(CC.tool.cursor || 'crosshair'); }
  });

  /* ---- frame loop -------------------------------------------------------- */
  var simTime = 37, last = performance.now() / 1000;
  function drawOverlay() {
    if (in3dDraw() && !reveal.on && !CC.reveal3d.guidesStale()) return;
    var ctx = O.ctx;
    O.scale = ovScale;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ovc.width, ovc.height);
    // In 3D the guides go into a texture laid on the field; labels stay here.
    var g3 = in3dDraw() ? CC.reveal3d.guideBegin() : null;
    O.labelCtx = g3 ? ctx : null;
    if (g3) ctx = g3;
    else {
      O.world(ctx, ovScale);
      CC.ambients.forEach(function (a) { a.draw(ctx, O); });
    }
    if (reveal.on) return;
    // symmetry guides from the centre stake
    var s = CC.settings;
    if (s.symN > 1 || s.mirror) {
      var L = Math.max(cam.w, cam.h) * cam.mpp * 1.5, n = Math.max(1, s.symN);
      ctx.save();
      ctx.lineWidth = O.px(1);
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.setLineDash([O.px(3), O.px(7)]);
      for (var i = 0; i < n; i++) {
        var a = -Math.PI / 2 + i * Math.PI * 2 / n;
        ctx.beginPath(); ctx.moveTo(s.symCx, s.symCy); ctx.lineTo(s.symCx + Math.cos(a) * L, s.symCy + Math.sin(a) * L); ctx.stroke();
      }
      if (s.mirror) {
        ctx.strokeStyle = 'rgba(255,92,240,0.45)';
        ctx.beginPath(); ctx.moveTo(s.symCx, s.symCy - L); ctx.lineTo(s.symCx, s.symCy + L); ctx.stroke();
      }
      ctx.restore();
      O.stake(ctx, s.symCx, s.symCy);
    }
    CC.commission.drawGuide(ctx, O);
    if (CC.tool.drawOverlay) CC.tool.drawOverlay(ctx, O);
    if (g3) CC.reveal3d.guideEnd();
  }
  function in3dDraw() { return !!(CC.reveal3d && CC.reveal3d.drawing); }

  /* ---- 3D drawing: same tools, same document, seen in 3D ---------------- */
  CC.toggle3d = function (on) {
    if (!CC.reveal3d) return;
    if (on == null) on = !CC.reveal3d.drawing;
    if (reveal.on) reveal.stop();
    if (on) {
      CC.reveal3d.enterDraw().then(function (ok) {
        if (!ok) CC.ui.toast('3D needs WebGL 2 and could not start here.');
        else if (!readJSON(TIP3D_KEY)) {
          writeJSON(TIP3D_KEY, 1);
          CC.ui.toast(TOUCH ? 'Draw as usual with one finger. Two fingers move, zoom and twist the view.' : 'Draw as usual. Right-drag or two-finger scroll turns the view; scroll wheel zooms; Space-drag moves.', 6500);
        }
        CC.emit('view3d', ok);
      });
    } else {
      CC.reveal3d.exitDraw();
      CC.emit('view3d', false);
    }
  };
  var TIP3D_KEY = 'fieldcraft.tip3d.v1';
  // Adaptive resolution: the close-up crop is heavy, so if frames run slow
  // for a couple of seconds the field renders at a lower pixel ratio, and
  // climbs back when there is headroom. The UI overlay always stays sharp.
  var ema = 1 / 60, slowFor = 0, fastFor = 0, CAPS = [2, 1.5, 1.15, 0.85];
  R.dprCap = CAPS[0];
  function adapt(raw) {
    ema += (raw - ema) * 0.05;
    slowFor = ema > 0.026 ? slowFor + raw : 0;
    fastFor = ema < 0.0185 ? fastFor + raw : 0;
    var i = CAPS.indexOf(R.dprCap);
    if (slowFor > 1.5 && i < CAPS.length - 1) { R.dprCap = CAPS[i + 1]; slowFor = 0; resize(); }
    else if (fastFor > 8 && i > 0 && (window.devicePixelRatio || 1) > R.dprCap) { R.dprCap = CAPS[i - 1]; fastFor = 0; resize(); }
  }
  /* ---- the clock: time of day and the date move on by themselves ------
     Daylight passes slowly (about 40 s a game hour). As the sun goes down
     the clock speeds up with the square of how deep into dusk it is (up to
     ~90x), so a whole night passes in 5-10 s, then slows again as the sky
     lightens. The date creeps
     on separately (a day every 2.5 minutes), so the seasons drift. Freeze
     stops both; touching the sliders or a preset holds the clock briefly. */
  var clock = CC.clock = { holdUntil: 0, tick: 0, dayF: null };
  clock.hold = function (ms) { clock.holdUntil = Math.max(clock.holdUntil, performance.now() + (ms || 1500)); };
  clock.rate = function (hour, day) {           // game hours per real second
    var el = CC.sun.position(hour, day).el;
    var n = Math.min(1, Math.max(0, (4 - el) / 12));
    return (1 / 40) * (1 + 90 * n * n);
  };
  function advanceClock(dt) {
    var s = CC.settings;
    if (!s.timeFlow || reveal.on || performance.now() < clock.holdUntil) { clock.dayF = null; return; }
    if (clock.dayF == null || Math.abs(clock.dayF - s.day) > 1) clock.dayF = s.day;
    s.hour = (s.hour + clock.rate(s.hour, s.day) * dt) % 24;
    clock.dayF += dt / 150;
    if (clock.dayF >= 366) clock.dayF -= 365;
    var d = Math.floor(clock.dayF);
    clock.tick += dt;
    if (d !== s.day) { s.day = d; CC.emit('settings', 'day'); }
    // the panel and saved settings follow a few times a second
    if (clock.tick > 0.2) { clock.tick = 0; CC.emit('settings', 'hour'); }
  }

  function frame(nowMs) {
    var now = nowMs / 1000, raw = now - last, dt = Math.min(0.05, raw);
    last = now;
    if (raw > 0 && raw < 0.5 && !document.hidden) adapt(raw);
    simTime += dt * (CC.reducedMotion ? 0.2 : 1) * (CC.timeScale == null ? 1 : CC.timeScale);
    cam.update(dt);
    reveal.update(dt);
    advanceClock(dt);
    CC.ambients.forEach(function (a) { a.update(dt, simTime); });
    // while the 3D reveal is up it owns the GPU; the 2D field rests
    if (!(CC.reveal3d && CC.reveal3d.active)) {
      R.draw(simTime);
      drawOverlay();
    } else if (in3dDraw()) {
      CC.wind.tick(simTime);        // keep the wind moving for the 3D view and the sound
      drawOverlay();
    }
    CC.audio.update(CC.wind.local);
    CC.ui.tick();
    requestAnimationFrame(frame);
  }

  /* ---- boot ------------------------------------------------------------ */
  function boot() {
    O.init(ovc);
    var ok = false;
    try { ok = R.init(glc); } catch (err) { console.error(err); }
    if (!ok) {
      document.getElementById('nogl').hidden = false;
      return;
    }
    var saved = readJSON(SET_KEY);
    if (saved) KEEP.forEach(function (k) { if (saved[k] != null) CC.settings[k] = saved[k]; });
    if (!CC.crops[CC.settings.crop]) CC.settings.crop = 'wheat';
    if (typeof CC.settings.hour !== 'number' || CC.settings.hour < 0 || CC.settings.hour > 24) CC.settings.hour = 17.5;
    if (typeof CC.settings.day !== 'number' || CC.settings.day < 1 || CC.settings.day > 365) CC.settings.day = 196;

    CC.ui.build(ui, ovc);
    CC.commission.init(ui);
    CC.ui.setTool(saved && saved.tool && CC.toolById[saved.tool] ? saved.tool : 'circle');
    resize();
    cam.home();
    window.addEventListener('resize', resize);

    CC.on('doc', function () { CC.laymap.rebuild(); scheduleSave(); });
    CC.on('settings', function (k) { if (k === 'sound') CC.audio.setEnabled(CC.settings.sound); if (!reveal.on) saveSettings(); });
    CC.on('tool', saveSettings);

    var own = readJSON(SAVE_KEY);
    if (own) CC.load(own);
    CC.laymap.rebuild();

    // A share link opens on top of the visitor's own design, which stays one Undo away.
    var m = /#d=([A-Za-z0-9_-]+)/.exec(location.hash);
    var loaded = m ? unpack(m[1]).then(function (doc) {
      if (!CC.isDoc(doc)) throw new Error('not a design');
      CC.load(doc, CC.doc.objects.length > 0);
      history.replaceState(null, '', location.pathname + location.search);
      CC.ui.toast(CC.canUndo() ? 'Opened a shared design. Undo returns to your own.' : 'Opened a shared design.');
      fitView(10);
    }).catch(function () { CC.ui.toast('That share link could not be read.'); }) : Promise.resolve();
    loaded.then(showTip);
    requestAnimationFrame(frame);
  }
  boot();
})();
