/* audio.js: everything is synthesised with WebAudio, no sound files.
   Starts on the first pointer press (browsers block sound before that).

   Pressing crop is driven by how much is going down right now, in square
   metres per second (tools call A.press(area) as they flatten):
     swish     a continuous band of rustle as stalks brush each other; louder
               and lower the more you push at once
     crackle   random snaps of stems and heads, a rate per square metre
     pop       green stems that snap rather than bend (oilseed rape, maize)
   Each crop (crops.js, `sound`) sets the bands, the snap rate and character:
   ripe wheat crackles dry and bright, barley hisses silkily through its awns,
   rape pops and squeaks green, maize cracks low and its big leaves rattle,
   grass only swishes. When a shape is finished, A.complete(area) plays the
   whole stand settling: a falling whoosh, a soft body thud and a tail of late
   snaps, all scaled to the area. A finished circle adds a crackle that runs
   round the ring in stereo, the way the lay sweeps round, and a soft
   two-note wooden chime, lower for bigger circles, in a little room reverb.

   The wind bed is kept quiet and soft: a faint low air, and a gentle "shh"
   of the crop that swells only when a gust is crossing the view (the
   renderer samples its own gust pattern for that) and otherwise rests. */
(function () {
  'use strict';
  var A = CC.audio = {};
  var ac = null, master, windGain, rustleGain, rustleBP, noise;
  var swishGain, swishBP, swishHi, hissGain, verb, airBP;
  var acc = 0, accPlant = 0, rate = 0, lastT = 0;

  var DEFAULT_SOUND = { swish: 2800, q: 0.8, crackF: 2400, crack: 6, crackDur: 0.05, pop: 0, thud: 120, hiss: 0.2, wind: 3200 };
  function prof() { var c = CC.crop ? CC.crop() : null; return (c && c.sound) || DEFAULT_SOUND; }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  function makeNoise(seconds) {
    var len = ac.sampleRate * seconds, buf = ac.createBuffer(1, len, ac.sampleRate);
    var d = buf.getChannelData(0), last = 0;
    for (var i = 0; i < len; i++) {
      var w = Math.random() * 2 - 1;
      last = (last + 0.04 * w) / 1.04;   // brown-ish
      d[i] = w * 0.5 + last * 3.0;
    }
    return buf;
  }
  function loop(rateMul) {
    var s = ac.createBufferSource(); s.buffer = noise; s.loop = true; s.playbackRate.value = rateMul || 1;
    s.start(0, Math.random() * 2.5);
    return s;
  }

  A.start = function () {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = CC.settings.sound ? 0.6 : 0;
    // a gentle compressor keeps big pushes from clipping
    var comp = ac.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.2;
    master.connect(comp); comp.connect(ac.destination);
    noise = makeNoise(3);
    // a small outdoor-ish reverb send: decaying noise as the impulse
    verb = ac.createGain(); verb.gain.value = 0.35;
    var conv = ac.createConvolver(), ir = ac.createBuffer(2, ac.sampleRate * 1.6, ac.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var dd = ir.getChannelData(ch);
      for (var n = 0; n < dd.length; n++) dd[n] = (Math.random() * 2 - 1) * Math.pow(1 - n / dd.length, 3.2) * 0.6;
    }
    conv.buffer = ir; verb.connect(conv); conv.connect(master);

    // wind bed: a faint low air, and a soft rustle of the crop for the gusts
    var lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 240; lp.Q.value = 0.3;
    windGain = ac.createGain(); windGain.gain.value = 0;
    loop(1).connect(lp); lp.connect(windGain); windGain.connect(master);
    airBP = ac.createBiquadFilter(); airBP.type = 'bandpass'; airBP.frequency.value = 700; airBP.Q.value = 0.35;
    rustleBP = ac.createBiquadFilter(); rustleBP.type = 'lowpass'; rustleBP.frequency.value = 2400; rustleBP.Q.value = 0.2;
    rustleGain = ac.createGain(); rustleGain.gain.value = 0;
    loop(1.37).connect(airBP); airBP.connect(rustleBP); rustleBP.connect(rustleGain); rustleGain.connect(master);

    // the push: a swish band and a silky hiss band, silent until crop goes down
    swishBP = ac.createBiquadFilter(); swishBP.type = 'bandpass'; swishBP.frequency.value = 2800; swishBP.Q.value = 0.8;
    swishGain = ac.createGain(); swishGain.gain.value = 0;
    loop(0.91).connect(swishBP); swishBP.connect(swishGain); swishGain.connect(master);
    swishHi = ac.createBiquadFilter(); swishHi.type = 'bandpass'; swishHi.frequency.value = 6500; swishHi.Q.value = 0.7;
    hissGain = ac.createGain(); hissGain.gain.value = 0;
    loop(1.13).connect(swishHi); swishHi.connect(hissGain); hissGain.connect(master);
    lastT = ac.currentTime;
  };

  A.setEnabled = function (on) {
    if (!ac) return;
    master.gain.setTargetAtTime(on ? 0.6 : 0, ac.currentTime, 0.1);
  };

  /* ---- one-shots ---- */
  function burst(freq, q, gain, dur, delay, type, pan) {
    var t = ac.currentTime + (delay || 0);
    var s = ac.createBufferSource(); s.buffer = noise;
    var f = ac.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    var g = ac.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(f); f.connect(g);
    if (pan != null && ac.createStereoPanner) {
      var pn = ac.createStereoPanner(); pn.pan.value = pan; g.connect(pn); pn.connect(master); pn.connect(verb);
    } else g.connect(master);
    s.start(t, Math.random() * 2.5, dur + 0.05);
  }
  function chirp(f0, f1, gain, dur, delay) {   // a green stem snapping
    var t = ac.currentTime + (delay || 0);
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  // one snap of a stem, in the crop's character; pf < 1 = deeper (bigger push)
  function snap(p, k, pf, delay, pan) {
    burst(p.crackF * pf * rnd(0.7, 1.4), 1.6, 0.16 * k, p.crackDur * rnd(0.7, 1.5), delay, null, pan);
    if (p.pop && Math.random() < p.pop) chirp(rnd(900, 1500) * pf, rnd(300, 500) * pf, 0.05 * k, rnd(0.03, 0.06), delay);
  }

  /* ---- pressing crop ---- */
  // area in square metres flattened (or replanted) since the last call
  A.press = function (area, mode) {
    if (!ac || !CC.settings.sound || !(area > 0)) return;
    if (mode === 'plant') accPlant += area; else acc += area;
  };

  A.update = function (gust) {
    if (!ac) return;
    var t = ac.currentTime, dt = Math.max(0.001, Math.min(0.1, t - lastT));
    lastT = t;
    var p = prof();
    // slow, breathing changes only: a gust swells over a second or two
    var gs = Math.max(0, Math.min(1, gust));
    windGain.gain.setTargetAtTime(0.012 + gs * 0.03, t, 1.2);
    airBP.frequency.setTargetAtTime(p.wind * (0.18 + 0.1 * gs), t, 1.5);
    rustleBP.frequency.setTargetAtTime(p.wind * (0.55 + 0.35 * gs), t, 1.5);
    rustleGain.gain.setTargetAtTime(0.004 + gs * gs * 0.05, t, 1.0);

    // how much crop is going down right now
    var inst = acc / dt; acc = 0;
    rate += (inst - rate) * Math.min(1, dt * 9);
    var r = Math.max(0, rate);
    var pf = Math.max(0.6, Math.min(1.25, 1.2 - 0.09 * Math.log2(1 + r)));   // bigger pushes sound deeper
    var loud = Math.min(1, Math.sqrt(r) / 9);
    swishBP.frequency.setTargetAtTime(p.swish * pf, t, 0.05);
    swishBP.Q.setTargetAtTime(p.q, t, 0.1);
    swishGain.gain.setTargetAtTime(loud * 0.24, t, 0.05);
    hissGain.gain.setTargetAtTime(loud * 0.06 * p.hiss, t, 0.06);
    // stem snaps: a rate per square metre, capped so huge sweeps stay a texture
    var n = Math.min(r * p.crack * dt, 6);
    var whole = Math.floor(n) + (Math.random() < n - Math.floor(n) ? 1 : 0);
    for (var i = 0; i < whole; i++) snap(p, 0.5 + 0.5 * Math.random(), pf, Math.random() * dt);

    // replanting: soft rising rustles, like stalks springing back up
    if (accPlant > 0) {
      var kp = Math.min(1, Math.sqrt(accPlant / dt) / 9);
      if (Math.random() < kp * 0.6) burst(p.swish * rnd(1.1, 1.5), 2.2, 0.08 * kp, 0.12);
      accPlant = 0;
    }
  };

  // the whole shape settles: area in square metres, circle = finished circle
  // (spin +1 / -1 says which way the lay runs, for the travelling crackle)
  A.complete = function (area, circle, spin) {
    if (!ac || !CC.settings.sound || !(area > 0)) return;
    var p = prof(), t = ac.currentTime;
    var size = Math.log2(1 + area / 4);                           // 0 for a footstep, ~8 for a big circle
    var pf = Math.max(0.55, 1.15 - size * 0.07);
    var dur = Math.min(1.6, 0.35 + size * 0.15), k = Math.min(1, 0.3 + size * 0.1);
    // a soft falling "fwump" as the stand goes down: lowpassed, no harsh top
    var s = ac.createBufferSource(); s.buffer = noise;
    var f = ac.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.7;
    f.frequency.setValueAtTime(p.swish * 1.1 * pf, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(180, p.swish * 0.12 * pf), t + dur);
    var g = ac.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.2 * k, t + dur * 0.22);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(f); f.connect(g); g.connect(master); g.connect(verb); s.start(t, Math.random() * 1.5, dur + 0.1);
    // the body of it landing: a warm, rounded low thump
    var land = t + dur * 0.3;
    var o = ac.createOscillator(), og = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(p.thud * pf * 1.3, land);
    o.frequency.exponentialRampToValueAtTime(p.thud * pf * 0.55, land + 0.35);
    og.gain.setValueAtTime(0, t); og.gain.setValueAtTime(0, land);
    og.gain.linearRampToValueAtTime(0.22 * k, land + 0.018);
    og.gain.exponentialRampToValueAtTime(0.0005, land + 0.45);
    o.connect(og); og.connect(master); o.start(t); o.stop(land + 0.5);
    if (circle) {
      // the last stalks give way in a crackle that runs once round the ring
      var n = Math.round(10 + size * 3 * Math.min(1, 0.4 + p.crack / 8)), dir = spin < 0 ? -1 : 1;
      for (var i = 0; i < n; i++) {
        var u = i / n, ang = dir * u * Math.PI * 2;
        snap(p, 0.3 + 0.35 * Math.random(), pf, dur * 0.1 + u * dur * 0.95 + Math.random() * 0.03, Math.sin(ang) * 0.7);
      }
      chime(area, land + 0.05);
    } else {
      var tail = Math.round(4 + size * 2.5 * Math.min(1, p.crack / 6));
      for (var j = 0; j < tail; j++) snap(p, 0.35 + 0.4 * Math.random(), pf, dur * (0.15 + 0.9 * Math.random()));
    }
  };

  // A soft wooden chime for a finished circle: two notes a fifth apart, each
  // a sine with a quiet fourth-harmonic "knock" (like a marimba bar), from a
  // pentatonic scale, lower for bigger circles, with a touch of reverb.
  var PENTA = [0, 2, 4, 7, 9];
  function bar(f0, at, gain) {
    [[f0, gain, 1.8], [f0 * 4, gain * 0.18, 0.25], [f0 * 10, gain * 0.04, 0.06]].forEach(function (h) {
      var o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = h[0];
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(h[1], at + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0004, at + h[2]);
      o.connect(g); g.connect(master); g.connect(verb); o.start(at); o.stop(at + h[2] + 0.05);
    });
  }
  function chime(area, at) {
    var r = Math.sqrt(area / Math.PI);
    var step = Math.max(0, Math.min(9, Math.round(9 - Math.log2(1 + r) * 2)));
    var semis = PENTA[step % 5] + 12 * Math.floor(step / 5);
    var f0 = 220 * Math.pow(2, semis / 12);                       // from A3 upward
    bar(f0, at, 0.07);
    bar(f0 * 1.5, at + 0.14, 0.05);
  }

  // a commission pressed: the chime rises one note per stamp earned
  A.stamp = function (n) {
    if (!ac || !CC.settings.sound) return;
    var t = ac.currentTime + 0.05, f0 = 293.66;                   // D4
    [0, 4, 7, 12].slice(0, n + 1).forEach(function (s, i) { bar(f0 * Math.pow(2, s / 12), t + i * 0.13, 0.06); });
  };

  // a stake knocked into the ground
  A.thunk = function () {
    if (!ac || !CC.settings.sound) return;
    var t = ac.currentTime;
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.16);
    g.gain.setValueAtTime(0.45, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.25);
    burst(2400, 1, 0.1, 0.03);
  };

  // a soft tick when a selection is moved and set down (no crop is pressed)
  A.settle = function () {
    if (!ac || !CC.settings.sound) return;
    burst(900, 0.7, 0.12, 0.25);
    burst(2600, 0.8, 0.05, 0.2, 0.03);
  };

  // kept for old callers: a single step's worth of crop
  A.crunch = function (k) { A.press(0.6 * (k == null ? 1 : k)); };

  // distant corvids: rooks are hoarse and low, jackdaws a short bright "tchack"
  A.caw = function (kind) {
    if (!ac || !CC.settings.sound) return;
    var jack = kind === 'jackdaw';
    var n = 1 + (Math.random() * (jack ? 3 : 2) | 0);
    for (var i = 0; i < n; i++) {
      var t = ac.currentTime + i * (jack ? 0.18 : 0.34) + Math.random() * 0.05;
      var o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
      o.type = 'sawtooth';
      var base = jack ? rnd(620, 720) : rnd(360, 440), len = jack ? 0.09 : 0.26;
      o.frequency.setValueAtTime(base * 1.25, t);
      o.frequency.exponentialRampToValueAtTime(base * 0.8, t + len);
      f.type = 'bandpass'; f.frequency.value = jack ? 1700 : 1100; f.Q.value = 2.5;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.03, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0005, t + len);
      o.connect(f); f.connect(g); g.connect(master);
      o.start(t); o.stop(t + len + 0.05);
      burst(base * 2.2, 3, 0.012, len * 0.8, t - ac.currentTime);   // the rasp
    }
  };
})();
