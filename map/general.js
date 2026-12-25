/* The "general location" view, for reports we cannot put on a field: greys and softens the map, rings
   the area it was reported from, and shows the drawing (or photo) in the middle. Not to scale. */
window.GeneralArea = function (map) {
  'use strict';
  var root = map.getContainer(), before = root.querySelector('.fm-vignette'), r = null;
  function div(cls, parent) { var e = document.createElement('div'); e.className = cls; (parent || root).appendChild(e); return e; }
  var veil = div('fm-veil'), area = div('fm-area');
  root.insertBefore(veil, before); root.insertBefore(area, before);
  var ring = div('fm-area-ring', area), art = div('fm-area-art', area), label = div('fm-area-label', area);
  var img = document.createElement('img'); img.alt = ''; art.appendChild(img);
  veil.hidden = area.hidden = true;

  function mpp(lat, z) { return 40075016.7 * Math.cos(lat * Math.PI / 180) / (512 * Math.pow(2, z)); }
  function place() {
    if (!r) return;
    var p = map.project([r.lon, r.lat]), rad = r.km * 1000 / mpp(r.lat, map.getZoom());
    area.style.transform = 'translate(' + p.x + 'px,' + p.y + 'px)';
    ring.hidden = rad > 4000; if (!ring.hidden) ring.style.width = ring.style.height = 2 * rad + 'px';
    var s = Math.round(Math.max(72, Math.min(230, rad * 1.25)));
    art.style.width = art.style.height = s + 'px'; label.style.top = (img.src ? s / 2 + 8 : -14) + 'px';
  }
  map.on('move', place); map.on('resize', place);
  return {
    // Zoom at which the whole ring fits in a w x h px window.
    zoomFor: function (x, w, h) {
      return Math.max(4, Math.min(x.grid ? 14.4 : 13.5, Math.log2(mpp(x.lat, 0) / (2 * x.km * 1000 / (0.78 * Math.max(160, Math.min(w, h)))))));
    },
    show: function (x) {
      r = x; var src = x.glyph || x.thumb;
      if (src) img.src = src + '?v=3'; else img.removeAttribute('src');
      art.hidden = !src; art.classList.toggle('photo', !x.glyph);
      label.textContent = (x.km > 10 ? 'Somewhere in ' : 'Somewhere near ') + x.place;
      veil.hidden = area.hidden = false; place();
    },
    hide: function () { r = null; veil.hidden = area.hidden = true; }
  };
};
