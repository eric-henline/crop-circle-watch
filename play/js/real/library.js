/* library.js: choose a real formation, and what to do with it. Loaded after commissions.js and before app.js;
   it builds its interface once app.js has made the page. Opened from other pages by link:
   #f=<id>  presses that formation;  #f=<id>&walk  goes straight in at eye height. */
(function () {
  'use strict';
  var F = CC.formation, C = CC.FIELD / 2, MAX = 225, card, book, cur = null, added = false;
  var CROPS = { wheat: 'wheat', barley: 'barley', rape: 'oilseed rape', maize: 'maize' };
  function mk(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(text, fn, cls) { var b = mk('button', 'fc-btn' + (cls ? ' ' + cls : ''), text); b.type = 'button'; b.onclick = fn; return b; }
  function across(s) { return Math.min(MAX, s.size || 60); }
  function objectFor(s) { return { type: 'formation', src: s.id, cx: C, cy: C, r: across(s) / 2, rot: (s.rot || 0) * Math.PI / 180, spin: 1, mode: 'flatten', sym: null }; }

  F.open = function (id) {
    var s = F.get(id);
    if (!s) { CC.ui.toast('That formation has no drawing yet.'); return Promise.resolve(false); }
    CC.ui.toast('Pressing ' + s.name + '.');
    return F.load(id).then(function () {
      if (CC.walk.on) CC.walk.stop(true);
      if (CC.commission.active()) CC.commission.stop();
      cur = null; added = false;
      CC.commission.setAside();                  // your own design waits in storage; "Back to my design" or a reload returns it
      var doc = CC.newDoc(); doc.objects.push(Object.assign({ id: CC.uid() }, objectFor(s)));
      CC.set('symN', 1); CC.set('mirror', false);
      if (s.crop) CC.set('crop', s.crop);
      CC.set('day', Math.round(((s.month || 7) - 0.5) * 30.4)); CC.set('timeFlow', false); CC.set('hour', 17);
      CC.load(doc, false);
      CC.ui.setTool('select');
      cur = s; show();
      CC.actions.filter(function (a) { return a.id === 'fit'; })[0].run();
      return true;
    }, function () { CC.ui.toast('That drawing could not be loaded.'); return false; });
  };
  function show() {
    card.innerHTML = '';
    document.body.classList.toggle('has-formation', !!cur);
    if (!cur) { card.hidden = true; return; }
    card.hidden = false;
    card.append(mk('span', 'fc-brief-k', 'Real formation'), mk('b', 'fc-brief-t', cur.name), mk('p', 'fc-brief-n', cur.when + '. ' + cur.place + '.'));
    var a = across(cur);
    card.append(mk('p', 'nx-small', (cur.sized === 'map' ? a + ' m across, measured on the map.' : cur.size > MAX ? 'Reported as ' + cur.size + ' m. Shown at ' + a + ' m, to fit the field.'
      : cur.size ? a + ' m across, from the report.' : 'Size not recorded. Shown at 60 m.') + (cur.crop ? ' In ' + CROPS[cur.crop] + '.' : ' Crop not recorded.') + ' The lay is our guess from the drawing.'));
    var row = mk('div', 'nx-acts');
    row.append(btn('Walk inside', function () { CC.walk.start(); }, 'fc-primary'), btn('Trace it', trace), btn('Choose another', openBook), btn('Back to mine', leave));
    card.append(row);
    var links = mk('p', 'nx-links'), map = mk('a', 'nx-link', 'On the map'), like = mk('a', 'nx-link', 'Find similar'); links.append(map, like); card.append(links);
    map.href = '../map/index.html#' + encodeURIComponent(cur.id); like.href = '../explore/index.html#like=' + encodeURIComponent(cur.id);
    if (CC.doc.objects.length > 1) card.append(btn('Keep this as my design', keep));
  }
  function gone() { cur = null; show(); if (/[#&]f=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search); }
  function leave() { gone(); if (!CC.commission.giveBack()) CC.load(CC.newDoc(), false); CC.actions.filter(function (a) { return a.id === 'fit'; })[0].run(); }
  function keep() { CC.commission.keepThis(); gone(); CC.ui.toast('This is your design now.'); }
  function trace() {                             // hand the drawing to the commissions: taped out, scored, dropped any time
    var s = cur, id = 'real:' + s.id, J = CC.commission;
    if (!J.jobs.some(function (j) { return j.id === id; })) J.jobs.push({ id: id, name: s.name, note: 'A real formation from ' + s.year + '.', objs: [objectFor(s)] });
    if (CC.reveal3d.drawing) CC.toggle3d(false);
    gone(); CC.load(CC.newDoc(), false);
    J.start(id);
  }
  // the card goes when its formation does (undo, clear, another design)
  CC.on('doc', function () {
    if (!card || !cur) return;
    if (!CC.doc.objects.some(function (o) { return o.src === cur.id; })) {
      gone();
      setTimeout(function () { if (!cur && !CC.doc.objects.length && !CC.commission.active()) CC.commission.giveBack(); }, 0);      // cleared: your own design returns
      return;
    }
    if (CC.doc.objects.length > 1 !== added) { added = !added; show(); }
  });

  function openBook() {
    if (!book) {
      book = mk('div', 'fc-book nx-book'); book.setAttribute('role', 'dialog'); book.setAttribute('aria-label', 'Real formations');
      var c = mk('div', 'fc-book-card fc-panel'), find = mk('input'), list = mk('div', 'nx-grid'), foot = mk('div', 'fc-book-foot'), sketch = mk('a', 'fc-btn', 'Find by drawing');
      find.type = 'search'; find.placeholder = 'Name, place or year'; find.setAttribute('aria-label', 'Search formations');
      sketch.href = '../explore/index.html#draw';
      var fill = function () {
        var words = find.value.toLowerCase().split(/\s+/).filter(Boolean);
        var hits = F.list.filter(function (s) { if (s.notice) return false; var t = (s.name + ' ' + s.place + ' ' + s.year).toLowerCase(); return words.every(function (w) { return t.indexOf(w) >= 0; }); });
        list.textContent = '';
        if (!hits.length) list.append(mk('p', 'nx-small', 'Nothing by that name has a drawing.'));
        hits.slice(0, 120).forEach(function (s) {
          var b = mk('button', 'nx-cell'), i = mk('img'); b.type = 'button'; i.loading = 'lazy'; i.alt = ''; i.src = '../map/' + s.glyph.replace(/(\.\w+)$/, '_thumb$1');
          b.append(i, mk('b', null, s.name), mk('span', null, String(s.year)));
          b.onclick = function () { book.hidden = true; F.open(s.id); };
          list.append(b);
        });
        if (hits.length > 120) list.append(mk('p', 'nx-small', 'Showing 120 of ' + hits.length + '. Type to narrow it down.'));
      };
      find.oninput = fill;
      foot.append(sketch, btn('Close', function () { book.hidden = true; }));
      c.append(mk('h2', null, 'Real formations'), mk('p', 'fc-book-sub', F.list.filter(function (s) { return !s.notice; }).length + ' drawings from the field map. Pick one to see it in the field.'), find, list, foot);
      book.append(c); book.onclick = function (e) { if (e.target === book) book.hidden = true; };
      book.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); book.hidden = true; } });
      document.getElementById('ui').append(book); fill();
    }
    book.hidden = false; book.querySelector('input').focus();
  }
  F.choose = openBook;

  CC.registerAction({ id: 'real', label: 'Real formations', feature: true, run: openBook });
  CC.registerAction({ id: 'walk', label: 'Walk in the field', feature: true, run: function () { CC.walk.start(); } });

  document.addEventListener('DOMContentLoaded', function () {
    var bar = document.querySelector('.fc-bar'); if (!bar) return;   // no WebGL
    card = mk('div', 'fc-brief fc-panel nx-card'); card.hidden = true; document.getElementById('ui').append(card);
    bar.insertBefore(btn('Real formations', openBook, 'nx-top'), bar.firstChild);
    bar.insertBefore(btn('Walk', function () { CC.walk.start(); }, 'nx-top'), bar.children[1]);
    var m = /[#&]f=([^&]+)/.exec(location.hash), walk = /[#&]walk\b/.test(location.hash);
    if (m) setTimeout(function () { F.open(decodeURIComponent(m[1])).then(function (ok) { if (ok && walk) CC.walk.start(); }); }, 50);
    window.addEventListener('hashchange', function () { var h = /[#&]f=([^&]+)/.exec(location.hash); if (h && !(cur && cur.id === decodeURIComponent(h[1]))) F.open(decodeURIComponent(h[1])); });
  });
})();
