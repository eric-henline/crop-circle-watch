/* A pan-and-zoom window onto one photo. Used twice: in the formation card and in the enlarged view.
   Wheel or pinch zooms, drag pans. Scrolling is only taken over while it does something: with the
   whole photo showing, a scroll down (or a one-finger swipe) moves the page as usual. */
window.PhotoView = function (frame, img, opts) {
  'use strict';
  var MAX = 6, k = 1, x = 0, y = 0;           // k = zoom over the resting size; x,y = offset of the centre, px
  var rest = { w: 0, h: 0 }, ptrs = new Map(), last = null;

  function measure() {
    var fw = frame.clientWidth, fh = frame.clientHeight, nw = img.naturalWidth, nh = img.naturalHeight;
    if (!fw || !fh || !nw) return false;
    var s = (opts.fit === 'cover' ? Math.max : Math.min)(fw / nw, fh / nh);
    rest = { w: nw * s, h: nh * s };
    img.style.width = rest.w + 'px'; img.style.height = rest.h + 'px';
    return true;
  }
  function draw() {
    var mx = Math.max(0, (rest.w * k - frame.clientWidth) / 2), my = Math.max(0, (rest.h * k - frame.clientHeight) / 2);
    x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y));
    img.style.transform = 'translate(-50%,-50%) translate(' + x + 'px,' + y + 'px) scale(' + k + ')';
    frame.classList.toggle('zoomed', k > 1);
    if (opts.onChange) opts.onChange(k <= 1, k >= MAX);
  }
  function reset() { k = 1; x = y = 0; if (measure()) draw(); }
  // Zoom about a point given from the frame's centre, so what is under the pointer stays there.
  function zoomTo(nk, px, py) {
    nk = Math.max(1, Math.min(MAX, nk)); px = px || 0; py = py || 0;
    if (nk < 1.02) nk = 1;
    x = px - (px - x) * nk / k; y = py - (py - y) * nk / k; k = nk; draw();
  }
  function fromCentre(cx, cy) {
    var r = frame.getBoundingClientRect();
    return [cx - r.left - r.width / 2, cy - r.top - r.height / 2];
  }

  frame.addEventListener('wheel', function (e) {
    var out = e.deltaY > 0;
    if (out ? k <= 1 : k >= MAX) { if (e.ctrlKey || k > 1) e.preventDefault(); return; }
    if (!e.deltaY) return;
    // Scrolling back up past the photo: let the panel finish scrolling before zoom takes over.
    if (!e.ctrlKey && k <= 1 && opts.scroller && opts.scroller.scrollTop > 0) return;
    e.preventDefault();
    var d = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    d = Math.max(-120, Math.min(120, d));
    var p = fromCentre(e.clientX, e.clientY);
    zoomTo(k * Math.exp(-d * (e.ctrlKey ? 0.01 : 0.0025)), p[0], p[1]);
  }, { passive: false });

  function pinch() {
    var a = Array.from(ptrs.values());
    return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) };
  }
  frame.addEventListener('pointerdown', function (e) {
    if (e.button || e.target.closest('button')) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (frame.setPointerCapture) try { frame.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
    last = ptrs.size === 2 ? pinch() : null;
    frame.classList.add('dragging');
  });
  frame.addEventListener('pointermove', function (e) {
    var was = ptrs.get(e.pointerId); if (!was) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) { x += e.clientX - was.x; y += e.clientY - was.y; draw(); }
    else if (ptrs.size === 2 && last) {
      var n = pinch(), p = fromCentre(n.x, n.y);
      x += n.x - last.x; y += n.y - last.y;
      zoomTo(k * n.d / Math.max(1, last.d), p[0], p[1]); last = n;
    }
  });
  function up(e) { ptrs.delete(e.pointerId); last = null; if (!ptrs.size) frame.classList.remove('dragging'); }
  frame.addEventListener('pointerup', up); frame.addEventListener('pointercancel', up);

  frame.addEventListener('dblclick', function (e) {
    if (e.target.closest('button')) return;
    var p = fromCentre(e.clientX, e.clientY); if (k > 1) reset(); else zoomTo(2.5, p[0], p[1]);
  });
  frame.addEventListener('keydown', function (e) {
    if (e.target !== frame || e.metaKey || e.ctrlKey || e.altKey) return;
    var pan = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
    if (e.key === '+' || e.key === '=') zoomTo(k * 1.5);
    else if (e.key === '-') zoomTo(k / 1.5);
    else if (e.key === '0') reset();
    else if (pan && k > 1) { x += pan[0]; y += pan[1]; draw(); }
    else return;
    e.preventDefault();
  });
  img.addEventListener('load', reset);
  new ResizeObserver(function () { if (measure()) draw(); }).observe(frame);

  return { zoomBy: function (f) { zoomTo(k * f); }, reset: reset };
};
