/* commissions.js: optional goals. A short book of formations to press, each
   pegged out on the field as dashed surveyor's tape, with a live match score.

   Toy builders stay pleasant with no fail state; a little optional structure
   reassures players without taking the toy away (see
   PLAN_ui-and-play_2026-12-19.md). So: no timer, no losing, drop it any time,
   and free drawing stays the default.

   Score: intersection over union of the target area and the flattened crop,
   sampled on a 128 x 128 grid over the target's box (padded, so crop pressed
   outside the lines counts against you). 75 % presses it (one stamp), 85 %
   two, 93 % three. Best scores are kept in localStorage.

   Targets are ordinary document objects (circle, plank, polygon, with the
   same symmetry field), so every shape the game can draw can be a target and
   the shapes draw their own masks and outlines. */
(function () {
  'use strict';
  var C = CC.FIELD / 2, KEY = 'fieldcraft.commissions.v1', N = 128;
  var LEVELS = [0.75, 0.85, 0.93];
  var TAPE = 'rgba(255, 128, 64, 0.95)';

  function sym(n) { return n > 1 ? { n: n, mirror: false, cx: C, cy: C } : null; }
  function disc(x, y, r, n) { return { type: 'circle', cx: C + x, cy: C + y, r: r, ring: false, thick: 0, spin: 1, mode: 'flatten', sym: sym(n) }; }
  function ring(r, t) { return { type: 'circle', cx: C, cy: C, r: r, ring: true, thick: t, spin: 1, mode: 'flatten', sym: null }; }
  function path(x1, y1, x2, y2, w) { return { type: 'plank', x1: C + x1, y1: C + y1, x2: C + x2, y2: C + y2, w: w, rev: false, mode: 'flatten', sym: null }; }
  function star(r, sides, inner) {
    return { type: 'polygon', cx: C, cy: C, r: r, rot: -Math.PI / 2, sides: sides, star: true, inner: inner,
      outline: false, thick: 1.6, spin: 1, mode: 'flatten', sym: null };
  }

  var JOBS = [
    { id: 'ring', name: 'The first circle', note: 'One flattened disc, walked round from a stake. Where every summer starts.',
      objs: [disc(0, 0, 14)] },
    { id: 'ringed', name: 'Ringed disc', note: 'A centre disc, a band left standing, then a ring around it.',
      objs: [disc(0, 0, 9), ring(17, 3)] },
    { id: 'triplet', name: 'Triplet', note: 'Three discs on a triangle, the way the early nineties did it.',
      objs: [disc(0, -18, 7, 3)] },
    { id: 'quintuplet', name: 'Quintuplet', note: 'A big disc with four small ones at the compass points.',
      objs: [disc(0, 0, 10), disc(0, -24, 5, 4)] },
    { id: 'dumbbell', name: 'Dumbbell', note: 'Two circles joined by a straight path.',
      objs: [disc(-22, 0, 9), disc(22, 0, 9), path(-14, 0, 14, 0, 3)] },
    { id: 'starring', name: 'Star in a ring', note: 'A six-pointed star inside a thin ring.',
      objs: [star(16, 6, 0.5), ring(22, 2.5)] },
    { id: 'necklace', name: 'Necklace', note: 'A ring threaded with six discs, and one in the middle.',
      objs: [disc(0, 0, 7), ring(22, 2), disc(0, -22, 6, 6)] },
    { id: 'pictogram', name: 'Pictogram', note: 'Disc, ring and a long path out to a smaller disc.',
      objs: [disc(0, 0, 8), ring(14, 2.5), path(0, 16, 0, 42, 2.5), disc(0, 48, 6)] }
  ];

  var J = CC.commission = { jobs: JOBS };
  var cur = null, els = {}, best = load(), lastVersion = -1, since = 0;

  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(best)); } catch (e) { /* private mode */ } }
  function el(tag, cls, html, attrs) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    return e;
  }
  function each(job, fn) {
    job.objs.forEach(function (o) {
      var sh = CC.shapes[o.type];
      CC.geom.instances(o).forEach(function (inst) { fn(inst, sh, o); });
    });
  }
  function boxOf(job) {
    var box = null;
    each(job, function (inst, sh) { box = CC.geom.boxUnion(box, sh.bounds(inst)); });
    return box;
  }
  function stars(score) { var n = 0; LEVELS.forEach(function (l) { if (score >= l) n++; }); return n; }
  function starsHTML(n) {
    return '<span class="fc-stars" aria-label="' + n + ' of 3 stamps">' +
      [0, 1, 2].map(function (i) { return '<i class="' + (i < n ? 'is-on' : '') + '"></i>'; }).join('') + '</span>';
  }

  // the shapes fill with flat colour instead of lay directions
  function flatPaint(col) {
    return { mode: 'flatten', neutral: '#000', dir: function () { return col; }, swirl: function () { return col; },
      rings: function (c) { c.fillStyle = col; c.fill('evenodd'); } };   // every method of CC.laymap.paint, or shapes throw
  }

  function draw(job, ctx, size, box, col) {
    var k = size / box.side;
    ctx.setTransform(k, 0, 0, k, -box.x0 * k, -box.y0 * k);
    var p = flatPaint(col);
    each(job, function (inst, sh) { sh.rasterize(ctx, inst, p); });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  function squareBox(job, padK) {
    var b = boxOf(job), w = b.x1 - b.x0, h = b.y1 - b.y0, side = Math.max(w, h) * (1 + 2 * padK) + 6;
    return { x0: (b.x0 + b.x1) / 2 - side / 2, y0: (b.y0 + b.y1) / 2 - side / 2, side: side, tight: b };
  }

  function prepare(job) {
    var box = squareBox(job, 0.15);
    var c = document.createElement('canvas'); c.width = c.height = N;
    var ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, N, N);
    draw(job, ctx, N, box, '#fff');
    var d = ctx.getImageData(0, 0, N, N).data, mask = new Uint8Array(N * N);
    for (var i = 0; i < N * N; i++) mask[i] = d[i * 4] > 127 ? 1 : 0;
    return { job: job, box: box, mask: mask, score: 0, shown: 0 };
  }

  // how well the flattened crop matches the target, 0..1
  function score() {
    var LM = CC.laymap, K = LM.SIZE / CC.FIELD, b = cur.box;
    var x0 = Math.max(0, Math.floor(b.x0 * K)), y0 = Math.max(0, Math.floor(b.y0 * K));
    var x1 = Math.min(LM.SIZE, Math.ceil((b.x0 + b.side) * K)), y1 = Math.min(LM.SIZE, Math.ceil((b.y0 + b.side) * K));
    var w = x1 - x0, d = LM.pixels({ x0: x0, y0: y0, x1: x1, y1: y1 }), inter = 0, uni = 0, cell = b.side / N;
    for (var j = 0; j < N; j++) {
      var py = Math.floor((b.y0 + (j + 0.5) * cell) * K) - y0;
      for (var i = 0; i < N; i++) {
        var px = Math.floor((b.x0 + (i + 0.5) * cell) * K) - x0;
        var laid = px >= 0 && py >= 0 && px < w && py < y1 - y0 ? d[(py * w + px) * 4] > 127 : false;
        var t = cur.mask[j * N + i] === 1;
        if (t && laid) inter++;
        if (t || laid) uni++;
      }
    }
    return uni ? inter / uni : 0;
  }

  function refresh(fromDoc) {
    if (!cur) return;
    cur.score = score();
    var pct = Math.round(cur.score * 100), n = stars(cur.score);
    els.fill.style.width = Math.min(100, pct) + '%';
    els.pct.textContent = pct + '% match';
    els.stars.innerHTML = starsHTML(n);
    if (!fromDoc) return;
    var id = cur.job.id;
    if (cur.score > (best[id] || 0)) { best[id] = cur.score; save(); }
    if (n > cur.shown) {
      cur.shown = n;
      stamp(n, pct);
      els.drop.textContent = 'Done';
    }
  }

  function stamp(n, pct) {
    var words = ['', 'Pressed', 'Well pressed', 'Perfectly pressed'][n];
    els.stamp.innerHTML = words + '<small>' + pct + '% match, ' + n + (n === 1 ? ' stamp' : ' stamps') + '</small>';
    els.stamp.classList.remove('is-on'); void els.stamp.offsetWidth; els.stamp.classList.add('is-on');
    if (CC.audio.stamp) CC.audio.stamp(n);
  }

  J.start = function (id) {
    var job = JOBS.filter(function (j) { return j.id === id; })[0];
    if (!job) return;
    J.closeBook();
    // Your own design is set aside in saved storage, not just in the undo
    // history (which a reload loses), and comes back when you leave.
    if (J.setAside() && CC.doc.objects.length) CC.ui.toast('Your design is set aside. It comes back when you leave the commission.');
    if (CC.doc.objects.length) { CC.checkpoint(); CC.doc = CC.newDoc(); CC.select([]); CC.changed(); }
    if (!CC.settings.snap) CC.set('snap', true);
    if (CC.settings.symN > 1 || CC.settings.mirror) { CC.set('symN', 1); CC.set('mirror', false); }
    cur = prepare(job);
    var i = JOBS.indexOf(job);
    els.kicker.textContent = 'Commission ' + (i + 1) + ' of ' + JOBS.length;
    els.title.textContent = job.name;
    els.note.textContent = job.note + ' Snap catches the pegs; judge the sizes by the tape.';
    els.drop.textContent = 'Drop';
    els.brief.hidden = false;
    lastVersion = -1;
    var t = cur.box.tight, cam = CC.camera;
    cam.animateTo(cam.viewFor({ x0: t.x0, y0: t.y0, x1: t.x1, y1: t.y1 }, 0.45), 900);
    if (CC.toolById.circle && CC.tool.id !== 'circle') CC.ui.setTool('circle');
    refresh(false);
  };
  J.stop = function () {
    cur = null; els.brief.hidden = true;
    restoreStash(true);
  };
  var STASH = 'fieldcraft.stash.v1';
  function readStash() { try { return JSON.parse(localStorage.getItem(STASH)); } catch (e) { return null; } }
  function writeStash(v) { try { localStorage.setItem(STASH, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  // Shared with real/library.js: whatever borrows the field sets your design aside first, and only the first one does.
  J.setAside = function () {
    if (readStash()) return false;
    var s = CC.settings;
    writeStash({ doc: CC.doc, symN: s.symN, mirror: s.mirror, crop: s.crop, day: s.day, hour: s.hour, timeFlow: s.timeFlow });
    return !!readStash();
  };
  J.held = function () { return !!readStash(); };
  J.giveBack = function () { return restoreStash(false); };
  J.keepThis = function () { try { localStorage.removeItem(STASH); } catch (e) { /* ignore */ } };
  function restoreStash(keepHistory) {
    var st = readStash();
    if (!st || !st.doc) return false;
    ['crop', 'day', 'hour', 'timeFlow'].forEach(function (k) { if (st[k] != null) CC.set(k, st[k]); });
    CC.load(st.doc, keepHistory && CC.doc.objects.length > 0);
    if (st.symN != null) CC.set('symN', st.symN);
    if (st.mirror != null) CC.set('mirror', st.mirror);
    try { localStorage.removeItem(STASH); } catch (e) { /* ignore */ }
    if (st.doc.objects && st.doc.objects.length) CC.ui.toast(keepHistory && CC.canUndo() ? 'Your design is back. Undo shows the commission again.' : 'Your design is back.');
    return true;
  }
  J.active = function () { return !!cur; };

  // pegs and radii the snapping in toolkit.js also offers while a commission is up
  J.pegs = function () {
    if (!cur) return [];
    var out = [];
    each(cur.job, function (inst) {
      if (inst.cx != null) out.push([inst.cx, inst.cy]);
      if (inst.x1 != null) { out.push([inst.x1, inst.y1]); out.push([inst.x2, inst.y2]); }
    });
    return out;
  };
  // (not used for snapping: the size is judged by eye against the tape, or the
  // stamps would be free; kept for a future "easy" setting)
  J.radii = function (cx, cy) {
    if (!cur) return [];
    var out = [];
    each(cur.job, function (inst) {
      if (inst.cx == null || Math.hypot(inst.cx - cx, inst.cy - cy) > 0.05) return;
      out.push(inst.r);
      if (inst.ring) { out.push(inst.r + inst.thick / 2); out.push(inst.r - inst.thick / 2); }
    });
    return out;
  };

  // the dashed surveyor's tape and pegs, drawn by app.js with the other guides
  J.drawGuide = function (ctx, O) {
    if (!cur) return;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)'; ctx.lineWidth = O.px(4);
    ctx.setLineDash([O.px(8), O.px(6)]);
    each(cur.job, function (inst, sh) { sh.outline(ctx, inst); ctx.stroke(); });
    ctx.strokeStyle = TAPE; ctx.lineWidth = O.px(2.2);
    each(cur.job, function (inst, sh) { sh.outline(ctx, inst); ctx.stroke(); });
    ctx.setLineDash([]);
    ctx.fillStyle = TAPE;
    J.pegs().forEach(function (p) { ctx.beginPath(); ctx.arc(p[0], p[1], O.px(3), 0, Math.PI * 2); ctx.fill(); });
    ctx.restore();
  };

  /* ---- the book ---- */
  function thumb(job) {
    var c = document.createElement('canvas'), S = 220;
    c.width = c.height = S;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#c9ad6e'; ctx.fillRect(0, 0, S, S);
    var box = squareBox(job, 0.12);
    draw(job, ctx, S, box, '#f3e4b8');
    var k = S / box.side;
    ctx.setTransform(k, 0, 0, k, -box.x0 * k, -box.y0 * k);
    ctx.strokeStyle = 'rgba(70, 50, 20, 0.55)'; ctx.lineWidth = 1.2 / k;
    each(job, function (inst, sh) { sh.outline(ctx, inst); ctx.stroke(); });
    return c;
  }
  J.openBook = function () {
    CC.ui.dismissPopups && CC.ui.dismissPopups();
    var list = els.list;
    list.innerHTML = '';
    JOBS.forEach(function (job) {
      var b = el('button', 'fc-job', null, { type: 'button' });
      b.appendChild(thumb(job));
      var sc = best[job.id] || 0;
      b.appendChild(el('b', null, job.name));
      b.appendChild(el('span', null, job.note));
      b.appendChild(el('span', 'fc-job-best', (sc ? 'Best ' + Math.round(sc * 100) + '%' : 'Not tried') + starsHTML(stars(sc))));
      b.onclick = function () { J.start(job.id); };
      list.appendChild(b);
    });
    var done = JOBS.filter(function (j) { return stars(best[j.id] || 0) > 0; }).length;
    els.sub.textContent = done ? done + ' of ' + JOBS.length + ' pressed. Pick one to peg it out on the field.' :
      'Formations to press, pegged out on the field for you. No clock and no losing; drop one any time.';
    els.book.hidden = false;
    var first = list.querySelector('button'); if (first) first.focus();
  };
  J.closeBook = function () { if (els.book) els.book.hidden = true; };

  /* ---- build, called by app.js after the main UI ---- */
  J.init = function (root) {
    var brief = els.brief = el('div', 'fc-brief fc-panel', null, { hidden: '', role: 'region', 'aria-label': 'Commission' });
    els.kicker = el('span', 'fc-brief-k'); els.title = el('b', 'fc-brief-t'); els.note = el('p', 'fc-brief-n');
    var meter = el('div', 'fc-meter', '<i></i>' + LEVELS.map(function (l) { return '<b style="left:' + (l * 100) + '%"></b>'; }).join(''),
      { role: 'img', 'aria-label': 'Match' });
    els.fill = meter.querySelector('i');
    var row = el('div', 'fc-brief-s'); els.pct = el('span', null, '0% match'); els.stars = el('span');
    row.appendChild(els.pct); row.appendChild(els.stars);
    var btns = el('div', 'fc-brief-btns');
    var bookBtn = el('button', 'fc-btn', 'Book', { type: 'button', title: 'All commissions' });
    els.drop = el('button', 'fc-btn', 'Drop', { type: 'button', title: 'Back to free drawing' });
    bookBtn.onclick = J.openBook; els.drop.onclick = J.stop;
    btns.appendChild(bookBtn); btns.appendChild(els.drop);
    [els.kicker, els.title, els.note, meter, row, btns].forEach(function (e) { brief.appendChild(e); });
    root.appendChild(brief);

    els.book = el('div', 'fc-book', null, { hidden: '', role: 'dialog', 'aria-label': 'Commissions' });
    var card = el('div', 'fc-book-card fc-panel');
    card.appendChild(el('h2', null, 'Commissions'));
    els.sub = el('p', 'fc-book-sub');
    els.list = el('div', 'fc-book-list');
    var foot = el('div', 'fc-book-foot');
    var close = el('button', 'fc-btn', 'Keep drawing freely', { type: 'button' });
    close.onclick = J.closeBook;
    foot.appendChild(close);
    card.appendChild(els.sub); card.appendChild(els.list); card.appendChild(foot);
    els.book.appendChild(card);
    els.book.onclick = function (e) { if (e.target === els.book) J.closeBook(); };
    els.book.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); J.closeBook(); } });
    root.appendChild(els.book);

    els.stamp = el('div', 'fc-stamp', null, { 'aria-live': 'polite' });
    root.appendChild(els.stamp);

    // a button for it in the top bar, before 3D
    var bar = root.querySelector('.fc-bar');
    if (bar) {
      var open = el('button', 'fc-btn fc-icon-btn fc-bookbtn', CC.ui.icon('<path d="M5 4.5h9.5a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h9.5"/><path d="M9 8h5"/>') +
        '<span>Commissions</span>', { type: 'button', title: 'Commissions: formations to press' });
      open.onclick = J.openBook;
      bar.insertBefore(open, bar.firstChild);
    }
    CC.on('doc', function () { if (cur) setTimeout(function () { refresh(true); }, 0); });
    // reloaded in the middle of a commission: the commission is not kept, so
    // put the set-aside design back once app.js has loaded the saved one
    setTimeout(function () { restoreStash(false); }, 0);
  };

  // menu entry
  CC.registerAction({ id: 'commissions', label: 'Commissions', feature: true, run: function () { J.openBook(); } });

  // live score while drawing (the lay map changes before the document does)
  CC.registerAmbient({
    id: 'commission-score',
    update: function (dt) {
      if (!cur) return;
      since += dt;
      if (since < 0.25 || CC.laymap.version === lastVersion) return;
      since = 0; lastVersion = CC.laymap.version;
      refresh(false);
    },
    draw: function () {}
  });
})();
