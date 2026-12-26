/* Map tools: zoom, compass, full screen, layers, ruler, right-click menu and search.
   map.js owns the map and the formations; it passes in what these need and asks busy() before
   treating a click on the map as "open this formation". */
window.MapTools = function (o) {
  'use strict';
  var map = o.map, $ = function (id) { return document.getElementById(id); };
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function text(tag, s, cls) { var e = document.createElement(tag); e.textContent = s; if (cls) e.className = cls; return e; }

  // ---- zoom, compass, whole country, full screen
  $('zoomIn').addEventListener('click', function () { map.zoomTo(map.getZoom() + 1, { duration: reduce ? 0 : 250 }); });
  $('zoomOut').addEventListener('click', function () { map.zoomTo(map.getZoom() - 1, { duration: reduce ? 0 : 250 }); });
  function syncZoom() {
    $('zoomIn').disabled = map.getZoom() >= map.getMaxZoom() - 0.01;
    $('zoomOut').disabled = map.getZoom() <= map.getMinZoom() + 0.01;
  }
  map.on('zoom', syncZoom); syncZoom();
  $('north').addEventListener('click', function () { map.easeTo({ bearing: 0, pitch: 0, duration: reduce ? 0 : 300 }); });
  // Like other maps: the compass is only there while north is not up.
  function syncNorth() { $('north').hidden = Math.abs(map.getBearing()) < 0.5; }
  map.on('rotate', syncNorth); map.on('moveend', syncNorth); syncNorth();
  map.on('rotate', function () { $('needle').style.transform = 'rotate(' + -map.getBearing() + 'deg)'; });
  var root = document.documentElement;
  if (!document.fullscreenEnabled) $('fullMap').hidden = true;       // iPhones only allow it for video
  $('fullMap').addEventListener('click', function () {
    var p = document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen();
    if (p && p.catch) p.catch(function () { /* the browser said no: nothing to undo */ });
  });
  document.addEventListener('fullscreenchange', function () {
    var on = !!document.fullscreenElement, b = $('fullMap');
    b.classList.toggle('on', on); b.title = on ? 'Leave full screen' : 'Full screen'; b.setAttribute('aria-label', b.title);
  });

  // ---- layers
  function showLayers(on) { $('layersMenu').hidden = !on; $('layers').setAttribute('aria-expanded', String(on)); }
  $('layers').addEventListener('click', function () { showLayers($('layersMenu').hidden); });
  $('layersMenu').querySelectorAll('input[data-layer]').forEach(function (box) {
    box.checked = true;                                               // some browsers restore old ticks on reload
    box.addEventListener('change', function () { o.setLayer(box.dataset.layer, box.checked); });
  });

  // ---- ruler
  var pts = [], hover = null, measuring = false;
  function dist(m) {
    var ft = m * 3.28084;
    return m < 1000 ? (m < 100 ? m.toFixed(1) : Math.round(m)) + ' m · ' + Math.round(ft).toLocaleString('en-GB') + ' ft'
                    : (m / 1000).toFixed(2) + ' km · ' + (ft / 5280).toFixed(2) + ' mi';
  }
  function drawRuler() {
    var all = measuring && hover && pts.length ? pts.concat([hover]) : pts, total = 0;
    var line = all.map(function (p, i) { if (i) total += p.distanceTo(all[i - 1]); return [p.lng, p.lat]; });
    var f = pts.map(function (p) { return { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } }; });
    if (line.length > 1) f.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line } });
    var src = map.getSource('ruler'); if (src) src.setData({ type: 'FeatureCollection', features: f });
    $('rulerText').textContent = all.length > 1 ? dist(total) : pts.length ? 'Now pick the next point' : 'Pick a point on the map';
    $('rulerUndo').disabled = !pts.length;
  }
  function measure(on, from) {
    measuring = on; pts = from ? [from] : []; hover = null;
    $('ruler').hidden = !on; $('measure').setAttribute('aria-pressed', String(on));
    map.getContainer().classList.toggle('measuring', on);
    map.doubleClickZoom[on ? 'disable' : 'enable']();
    drawRuler();
  }
  $('measure').addEventListener('click', function () { measure(!measuring); });
  $('rulerUndo').addEventListener('click', function () { pts.pop(); hover = null; drawRuler(); });
  $('rulerDone').addEventListener('click', function () { measure(false); });
  map.on('mousemove', function (e) { if (measuring && pts.length) { hover = e.lngLat; drawRuler(); } });
  map.on('mouseout', function () { if (hover) { hover = null; drawRuler(); } });

  // ---- right-click (or press and hold) menu for the spot under the pointer
  var menu = $('spot'), at = null, held = 0, hold = null;
  function closeSpot() { menu.hidden = true; }
  function openSpot(e) {
    at = e.lngLat;
    $('spotLL').textContent = at.lat.toFixed(5) + ', ' + at.lng.toFixed(5);
    var g = GridRef.format(at.lat, at.lng); $('spotGrid').hidden = !g; $('spotGrid').textContent = g;
    $('spotMaps').href = gmaps(at.lat, at.lng);
    menu.hidden = false;
    menu.style.left = Math.max(8, Math.min(e.point.x, window.innerWidth - menu.offsetWidth - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(e.point.y, window.innerHeight - menu.offsetHeight - 8)) + 'px';
  }
  function gmaps(lat, lon) { return 'https://www.google.com/maps/search/?api=1&query=' + lat.toFixed(6) + '%2C' + lon.toFixed(6); }
  function copy(btn, s) {
    var was = btn.dataset.label || btn.textContent; btn.dataset.label = was;
    function say(t) { btn.textContent = t; setTimeout(function () { btn.textContent = was; delete btn.dataset.label; if (btn.closest('#spot')) closeSpot(); }, 1100); }
    function old() {                                                   // for browsers that refuse the clipboard API
      var t = document.createElement('textarea'), ok = false; t.value = s; t.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(t); t.select(); try { ok = document.execCommand('copy'); } catch (err) { /* not allowed either */ }
      t.remove(); say(ok ? 'Copied' : 'Copy not allowed');
    }
    if (navigator.clipboard) navigator.clipboard.writeText(s).then(function () { say('Copied'); }, old); else old();
  }
  ['spotLL', 'spotGrid'].forEach(function (id) { $(id).addEventListener('click', function () { copy(this, this.dataset.label || this.textContent); }); });
  $('spotMeasure').addEventListener('click', function () { closeSpot(); measure(true, at); });
  $('spotCentre').addEventListener('click', function () { closeSpot(); map.easeTo({ center: at, duration: reduce ? 0 : 400 }); });
  $('spotMaps').addEventListener('click', closeSpot);
  map.on('contextmenu', openSpot);
  map.on('touchstart', function (e) {
    clearTimeout(hold); closeSpot();
    if (e.originalEvent.touches.length === 1) hold = setTimeout(function () { held = Date.now(); openSpot(e); }, 550);
  });
  ['touchmove', 'touchend', 'touchcancel'].forEach(function (t) {
    map.on(t, function () { clearTimeout(hold); if (t === 'touchend' && held) held = Date.now(); });
  });
  map.on('movestart', closeSpot);
  document.addEventListener('pointerdown', function (e) { if (!menu.contains(e.target) && !map.getCanvas().contains(e.target)) closeSpot(); });
  function justHeld() { return Date.now() - held < 500; }             // the lift after a long press is not a click

  map.on('click', function (e) {
    if (justHeld()) return;
    closeSpot(); showLayers(false);
    if (measuring) { pts.push(e.lngLat); hover = null; drawRuler(); }
  });

  // ---- search: formations filter the list; places, reports, coordinates and grid refs show under it
  var box = $('search'), more = $('searchMore'), pin = null;
  function coords(q) {
    var m = /^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/.exec(q), p = m ? { lat: +m[1], lon: +m[2] } : GridRef.parse(q);
    return p && p.lat > 49 && p.lat < 61.5 && p.lon > -9 && p.lon < 2.5 ? p : null;
  }
  function dropPin(p) {
    if (pin) pin.remove();
    pin = p ? new maplibregl.Marker({ color: '#ff5c5c' }).setLngLat([p.lon, p.lat]).addTo(map) : null;
  }
  function group(title, rows) {
    if (!rows.length) return;
    more.appendChild(text('li', title, 'fm-year'));
    rows.slice(0, 8).forEach(function (r) {
      var li = document.createElement('li'), b = document.createElement('button');
      b.type = 'button'; b.className = 'plain';
      b.appendChild(text('span', r.name, 't')); if (r.sub) b.appendChild(text('span', r.sub, 's'));
      b.addEventListener('click', r.go); li.appendChild(b); more.appendChild(li);
    });
    if (rows.length > 8) more.appendChild(text('li', (rows.length - 8) + ' more: keep typing to narrow it', 'fm-none'));
  }
  function search() {
    var q = box.value.trim(), words = q.toLowerCase().split(/\s+/).filter(Boolean);
    function hit(s) { s = s.toLowerCase(); return words.every(function (w) { return s.indexOf(w) >= 0; }); }
    $('searchClear').hidden = !q; more.textContent = ''; $('panel').classList.toggle('searching', !!q);
    if (!q) dropPin(null); else if (o.openPanel) o.openPanel();
    var n = o.filterList(q ? hit : null, q.toUpperCase().replace(/\s+/g, ''));
    if (!q) return;
    var p = coords(q);
    if (p) group('Go to', [{ name: q, sub: 'the spot at these coordinates', go: function () { o.goTo(p.lon, p.lat, 15.5); dropPin(p); } }]);
    if (q.length > 1) {
      group('Places', o.places.filter(function (l) { return hit(l.name); }).map(function (l) {
        return { name: l.name, go: function () { dropPin(null); o.goTo(l.lon, l.lat, l.zoom); } };
      }));
    }
    if (!n && !more.children.length) more.appendChild(text('li', 'Nothing found. Try a place, a year or a grid ref.', 'fm-none'));
  }
  function clear() { box.value = ''; search(); }
  box.value = ''; box.addEventListener('input', search);
  box.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && box.value) { e.stopPropagation(); clear(); }
    if (e.key === 'Enter') { var b = Array.from($('panelBody').querySelectorAll('ol button')).find(function (x) { return x.offsetParent; }); if (b && box.value.trim()) b.click(); }
  });
  $('searchClear').addEventListener('click', function () { clear(); box.focus(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === '/' && !$('big').open && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); if (o.openPanel) o.openPanel(); box.focus(); }
  });

  return {
    busy: function () { return measuring || justHeld(); },
    copy: copy, gmaps: gmaps, clearSearch: clear,
    // Escape closes the topmost thing; true if there was one.
    escape: function () {
      if (!menu.hidden) closeSpot(); else if (!$('layersMenu').hidden) showLayers(false); else if (measuring) measure(false); else return false;
      return true;
    }
  };
};
