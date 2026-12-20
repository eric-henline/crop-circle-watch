/* ==========================================================================
   shared-chrome.js — behaviour every page's header needs, in one place.

   Two jobs: the "Last scan" timestamp formatter, and keeping the brand mark's
   rotation continuous across page navigations. Both exist because the site is
   four separate documents that are meant to read as one application, and both
   were previously either duplicated or simply broken by that fact.

   ---------------------------------------------------------------------------
   1. The "Last scan" timestamp.

   Every page shows this stamp in the header chip and again in the footer, and
   until now three files each formatted it themselves. Two of them called
   Intl's `.format()`, which is where the bug came from: for an en-US
   date+time skeleton, newer ICU (Safari, and Chrome from CLDR 42 on) joins the
   two halves with a literal connector — "Aug 15 at 7:06 AM PDT". Uppercased,
   that is the stray "AT" that showed on some pages and not others, depending
   only on which script happened to render that page.

   `formatToParts` is the fix and the reason this file exists: it hands back
   typed fields, so we assemble month/day/hour/minute/dayPeriod/zone ourselves
   and never copy a locale's connector literal through. Same output on every
   engine.

   Renders in the viewer's own timezone — a static site has no other option —
   but names that zone rather than silently implying the reader's own.

   Load this BEFORE app.js / research-app.js / page-chrome.js on any page that
   shows the stamp.
   ========================================================================== */
(function () {
  'use strict';

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function formatScanStamp(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return iso;

    try {
      var parts = new Intl.DateTimeFormat(undefined, {
        month: 'short', day: 'numeric',
        hour: 'numeric', minute: '2-digit',
        timeZoneName: 'short'
      }).formatToParts(d);
      var f = {};
      parts.forEach(function (p) { f[p.type] = p.value; });
      if (f.month && f.day && f.hour && f.minute) {
        return f.month.toUpperCase() + ' ' + f.day + ', ' +
               f.hour + ':' + f.minute +
               (f.dayPeriod ? ' ' + f.dayPeriod : '') +
               (f.timeZoneName ? ' ' + f.timeZoneName : '');
      }
    } catch (e) { /* fall through */ }

    // No Intl: same shape, no zone name (there is no way to get one here).
    var hh = d.getHours(), mm = d.getMinutes();
    var ampm = hh >= 12 ? 'PM' : 'AM';
    var hh12 = hh % 12 || 12;
    return MONTHS[d.getMonth()].toUpperCase() + ' ' + d.getDate() + ', ' +
           hh12 + ':' + (mm < 10 ? '0' : '') + mm + ' ' + ampm;
  }

  // Writes the stamp into the header chip and the footer block, which is what
  // all three callers did with it anyway.
  function paintScanStamp(iso) {
    var stamp = formatScanStamp(iso);
    ['statScan', 'footerUpdated'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.textContent = stamp;
    });
    return stamp;
  }

  // -------------------------------------------------------------------------
  // 2. Brand-mark spin continuity.
  //
  // The logo is a 13s infinite rotation. Every nav click is a full document
  // load, so the animation restarted from 0deg each time and the mark visibly
  // snapped back — the one piece of the header that made the site feel like
  // four documents instead of one.
  //
  // Fix: remember when the spin conceptually began, and give the element a
  // NEGATIVE animation-delay equal to however far into the current cycle we
  // are. CSS then starts it mid-cycle and the rotation looks unbroken from
  // page to page. sessionStorage rather than localStorage: the continuity
  // should last a visit, not reach back to one last week.
  var SPIN_SECONDS = 13;

  function resumeBrandSpin() {
    var mark = document.querySelector('.brand-mark');
    if (!mark) return;
    // A reader who asked for less motion gets none; do not hand them a
    // mid-cycle offset for an animation the stylesheet kills (styles.css,
    // reduced-motion block near the top; until 2026-12-14 it did not).
    if (window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    var started;
    try {
      started = parseFloat(sessionStorage.getItem('ccwSpinStart'));
      if (!started || isNaN(started)) {
        started = Date.now();
        sessionStorage.setItem('ccwSpinStart', String(started));
      }
    } catch (e) {
      // Private mode / storage disabled: no continuity, but no error either.
      return;
    }
    var elapsed = (Date.now() - started) / 1000;
    mark.style.animationDelay = '-' + (elapsed % SPIN_SECONDS).toFixed(3) + 's';
  }

  // Paint the stamp here rather than leaving it to each page script. It is
  // header furniture that every page carries, and making it a page-script job
  // is how timeline.html shipped with an em-dash placeholder in the header:
  // app.js only painted it as a side effect of renderStats(), which that page
  // has no markup for. Page scripts may still refine it afterwards (index.html
  // appends a staleness note to the footer copy).
  // -- compact header on scroll ----------------------------------------------
  // Lives here, not in app.js, so every page shrinks its header the same way.
  // It used to run only where app.js loaded (Dashboard, Timeline), so Research,
  // Resources and About kept the full-height bar while scrolling.
  //
  // Driven off scrollY with hysteresis, never an IntersectionObserver near the
  // boundary: compacting changes the header height, which shifts the content,
  // which can flip an observer straight back. A 240px gap between ON and OFF is
  // far wider than that height change, so the state only flips on real scrolls.
  var COMPACT_ON_AT = 320;
  var COMPACT_OFF_AT = 80;

  // Publishes the header's live height as --header-h, so anything else that
  // sticks (Research tabs, Timeline rail) can sit just under it instead of
  // behind it. The height changes with compact mode and with wrapping, so a
  // fixed number in CSS is wrong at most widths.
  function trackHeaderHeight(header) {
    function set() {
      document.documentElement.style.setProperty(
        '--header-h', Math.round(header.getBoundingClientRect().height) + 'px');
    }
    set();
    if (window.ResizeObserver) new ResizeObserver(set).observe(header);
    else window.addEventListener('resize', set);
  }

  function setupCompactHeader() {
    var header = document.querySelector('.site-header');
    if (!header) return;
    trackHeaderHeight(header);
    // Called straight from the scroll event, not via a requestAnimationFrame
    // throttle: it is one scrollY read and one class check, and a rAF-gated
    // flag sticks "busy" forever if a frame is ever withheld (a background
    // tab, a hidden webview), after which the header never compacts again.
    function apply() {
      var y = window.scrollY || window.pageYOffset || 0;
      var on = document.body.classList.contains('compact');
      if (!on && y > COMPACT_ON_AT) document.body.classList.add('compact');
      else if (on && y < COMPACT_OFF_AT) document.body.classList.remove('compact');
    }
    window.addEventListener('scroll', apply, { passive: true });
    apply();
  }

  // ---------------------------------------------------------------------------
  // 4. Micro-interactions (styles at the end of styles.css). Chosen on the
  //    "Make it pop" review page, 2026-12-20. All skipped for reduced motion;
  //    the tilt and the hover replay only run for a real mouse.
  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var FINE = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var RIPPLE_SEL = '.jump-btn, .chip, .search-launch, .res-link, .scope-btn';

  // Ripple from the press point (from the centre for a keyboard press).
  function ripple(el, x, y) {
    var r = el.getBoundingClientRect();
    var d = Math.max(r.width, r.height) * 2.2;
    var s = document.createElement('span');
    s.className = 'ccw-ripple';
    s.setAttribute('aria-hidden', 'true');
    s.style.cssText = 'width:' + d + 'px;height:' + d + 'px;left:' + ((x == null ? r.width / 2 : x - r.left) - d / 2) +
      'px;top:' + ((y == null ? r.height / 2 : y - r.top) - d / 2) + 'px';
    el.appendChild(s);
    setTimeout(function () { s.remove(); }, 650);
  }
  function setupRipple() {
    document.addEventListener('pointerdown', function (e) {
      var el = e.target.closest && e.target.closest(RIPPLE_SEL);
      if (el && e.button === 0) ripple(el, e.clientX, e.clientY);
    }, { passive: true });
    document.addEventListener('click', function (e) {
      var el = e.detail === 0 && e.target.closest && e.target.closest(RIPPLE_SEL);
      if (el) ripple(el);
    });
  }

  // 3D tilt on formation cards: up to 5 degrees toward the pointer.
  function setupTilt() {
    var card = null, raf = 0, px = 0, py = 0;
    function reset(c) { c.style.transform = ''; c.classList.remove('is-tilting'); }
    function paint() {
      raf = 0;
      if (!card) return;
      var r = card.getBoundingClientRect();
      var x = (px - r.left) / r.width, y = (py - r.top) / r.height;
      card.style.transform = 'perspective(900px) rotateX(' + ((0.5 - y) * 10).toFixed(2) +
        'deg) rotateY(' + ((x - 0.5) * 10).toFixed(2) + 'deg) translateY(-2px)';
      card.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
      card.style.setProperty('--my', (y * 100).toFixed(1) + '%');
    }
    document.addEventListener('pointermove', function (e) {
      var c = e.target.closest && e.target.closest('.story-card');
      if (c && c.classList.contains('is-expanded')) c = null;
      if (card && card !== c) reset(card);
      card = c;
      if (!c) return;
      c.classList.add('is-tilting');
      px = e.clientX; py = e.clientY;
      if (!raf) raf = requestAnimationFrame(paint);
    }, { passive: true });
    document.addEventListener('pointerleave', function () { if (card) { reset(card); card = null; } });
  }

  // Decode: letters scramble, then settle left to right. The real text stays
  // in aria-label so screen readers never hear the noise. Only text-only
  // elements are touched (the heading icons elsewhere would be wiped).
  var GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*';
  function decode(el) {
    if (el.children.length) return;
    var text = el.dataset.decodeText || (el.dataset.decodeText = el.textContent);
    el.setAttribute('aria-label', text);
    clearInterval(el._decode);
    var f = 0;
    el._decode = setInterval(function () {
      var out = '';
      for (var i = 0; i < text.length; i++) {
        var c = text.charAt(i);
        out += (c === ' ' || i < f / 3) ? c : GLYPHS.charAt(Math.random() * GLYPHS.length | 0);
      }
      el.textContent = out;
      if (++f > text.length * 3) { clearInterval(el._decode); el.textContent = text; }
    }, 28);
  }
  function setupDecode() {
    var mark = document.querySelector('.brand-text h1, .brand-text .brand-name');
    if (mark) {
      // Once per visit, not on every page change.
      var seen = false;
      try { seen = sessionStorage.getItem('ccwDecoded') === '1'; sessionStorage.setItem('ccwDecoded', '1'); } catch (e) { /* private mode */ }
      if (!seen) decode(mark);
      if (FINE) mark.addEventListener('pointerenter', function () { decode(mark); });
    }
    var labels = document.querySelectorAll('.lf-label');
    if (labels.length && 'IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (en) { if (en.isIntersecting) { decode(en.target); io.unobserve(en.target); } });
      }, { threshold: 0.6 });
      Array.prototype.forEach.call(labels, function (l) { io.observe(l); });
    }
  }

  function start() {
    var meta = window.DASHBOARD_META || {};
    if (meta.lastScan) paintScanStamp(meta.lastScan);
    resumeBrandSpin();
    setupCompactHeader();
    if (!REDUCED) {
      setupRipple();
      setupDecode();
      if (FINE) setupTilt();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

  window.CCW = window.CCW || {};
  window.CCW.formatScanStamp = formatScanStamp;
  window.CCW.paintScanStamp = paintScanStamp;
})();
