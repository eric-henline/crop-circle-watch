/* The strip of drawings along the bottom, and the 30-second tour. One tap = one formation.
   map.js passes in the chosen formations and what to do when one is picked. */
window.FormationStrip = function (o) {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var ol = $('stripList'), btn = $('tour'), shown = o.items, current = '', reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function el(tag, cls, s) { var e = document.createElement(tag); if (cls) e.className = cls; if (s) e.textContent = s; return e; }

  function draw() {
    ol.textContent = '';
    shown.forEach(function (x) {
      var li = el('li'), b = el('button'), pic = el('span', 'fm-pic ' + x.type), im = el('img');
      b.type = 'button'; b.dataset.id = x.id; b.title = x.name + (x.year ? ', ' + x.year : '');
      im.alt = ''; im.src = x.thumb; pic.appendChild(im);
      b.appendChild(pic); b.appendChild(el('span', 't', x.name.replace(/(,\s*[^,]*)?[ ,]+\d{4}$/, ''))); b.appendChild(el('span', 's', x.year ? String(x.year) : 'Monument'));
      li.appendChild(b); ol.appendChild(li);
    });
    mark(current);
  }
  function mark(id) {
    current = id;
    ol.querySelectorAll('button').forEach(function (b) {
      if (b.dataset.id !== id) { b.removeAttribute('aria-current'); return; }
      b.setAttribute('aria-current', 'true');
      // not scrollIntoView: that can scroll the page as well
      ol.scrollTo({ left: b.offsetLeft - (ol.clientWidth - b.offsetWidth) / 2, behavior: reduce ? 'auto' : 'smooth' });
    });
    ends();
  }
  function ends() {
    $('stripPrev').disabled = ol.scrollLeft < 4; $('stripNext').disabled = ol.scrollLeft > ol.scrollWidth - ol.clientWidth - 4;
  }
  function page(d) { ol.scrollBy({ left: d * ol.clientWidth * 0.8, behavior: reduce ? 'auto' : 'smooth' }); }
  $('stripPrev').addEventListener('click', function () { page(-1); });
  $('stripNext').addEventListener('click', function () { page(1); });
  ol.addEventListener('scroll', ends, { passive: true });
  new ResizeObserver(function () { mark(current); }).observe(ol);      // the card opening narrows the strip: keep the picked one in sight
  // A mouse wheel only turns one way; let it move the strip sideways.
  ol.addEventListener('wheel', function (e) {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { ol.scrollLeft += e.deltaY; e.preventDefault(); }
  }, { passive: false });
  ol.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) o.pick(b.dataset.id); });

  // ---- the tour: the first few of the strip, about six seconds each. A bar on the button fills up until the
  // next one. Touching anything hands the map back.
  var STOP_MS = 5800, at = -1, timer = null, tour = o.items.slice(0, o.stops), bar = btn.querySelector('.bar i'), run = null;
  function label() {
    var on = at >= 0;
    btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', String(on));
    btn.querySelector('.long').textContent = on ? 'Stop tour' : '30-second tour';
    btn.querySelector('.short').textContent = on ? 'Stop' : 'Tour';
    if (run) run.cancel(); run = null;
    if (on) run = bar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: STOP_MS, fill: 'forwards' });
  }
  function next() {
    at++;
    if (at >= tour.length) { stop(); o.tourEnd(); return; }
    label(); o.pick(tour[at].id); timer = setTimeout(next, STOP_MS);
  }
  function stop() { clearTimeout(timer); if (at < 0) return false; at = -1; label(); return true; }
  btn.addEventListener('click', function () { if (!stop()) next(); });
  function handBack(e) { if (at >= 0 && !btn.contains(e.target)) stop(); }
  document.addEventListener('pointerdown', handBack, true);
  document.addEventListener('wheel', handBack, { capture: true, passive: true });
  document.addEventListener('keydown', handBack, true);

  draw(); label();
  return {
    mark: mark, stop: stop,
    has: function (id) { return shown.some(function (x) { return x.id === id; }); },
    filter: function (ok) { shown = ok ? o.items.filter(ok) : o.items; draw(); document.getElementById('strip').hidden = !shown.length; },
    // The one before or after, going round at the ends.
    beside: function (id, d) {
      if (!shown.length) return id;
      var i = shown.findIndex(function (x) { return x.id === id; });
      return shown[i < 0 ? 0 : (i + d + shown.length) % shown.length].id;
    }
  };
};
