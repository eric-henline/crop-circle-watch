/* OS National Grid <-> WGS84 (Helmert, about 5 m). Same maths as analytics/fieldmap/osgb.py. */
window.GridRef = (function () {
  'use strict';
  var L = 'ABCDEFGHJKLMNOPQRSTUVWXYZ', D = Math.PI / 180, F0 = 0.9996012717, N0 = -100000, E0 = 400000;
  var AIRY = [6377563.396, 6356256.909], GRS = [6378137.0, 6356752.3141], LAT0 = 49 * D, LON0 = -2 * D;
  var T = [446.448, -125.157, 542.060], SC = -20.4894e-6, R = [0.1502, 0.2470, 0.8421].map(function (v) { return v / 3600 * D; });
  function e2of(el) { return 1 - el[1] * el[1] / (el[0] * el[0]); }
  function toXYZ(lat, lon, el) {
    var e2 = e2of(el), nu = el[0] / Math.sqrt(1 - e2 * Math.pow(Math.sin(lat), 2));
    return [nu * Math.cos(lat) * Math.cos(lon), nu * Math.cos(lat) * Math.sin(lon), (1 - e2) * nu * Math.sin(lat)];
  }
  function toLL(v, el) {
    var e2 = e2of(el), p = Math.hypot(v[0], v[1]), la = Math.atan2(v[2], p * (1 - e2));
    for (var i = 0; i < 10; i++) la = Math.atan2(v[2] + e2 * el[0] / Math.sqrt(1 - e2 * Math.pow(Math.sin(la), 2)) * Math.sin(la), p);
    return [la, Math.atan2(v[1], v[0])];
  }
  function shift(v, s) {      // s = 1: OSGB36 to WGS84, -1: back again
    var k = 1 + s * SC, x = R[0] * s, y = R[1] * s, z = R[2] * s;
    return [s * T[0] + k * v[0] - z * v[1] + y * v[2], s * T[1] + z * v[0] + k * v[1] - x * v[2], s * T[2] - y * v[0] + x * v[1] + k * v[2]];
  }
  function arc(lat) {
    var a = AIRY[0], b = AIRY[1], n = (a - b) / (a + b), n2 = n * n, n3 = n2 * n, d = lat - LAT0, s = lat + LAT0;
    return b * F0 * ((1 + n + 1.25 * n2 + 1.25 * n3) * d - (3 * n + 3 * n2 + 21 / 8 * n3) * Math.sin(d) * Math.cos(s) +
      15 / 8 * (n2 + n3) * Math.sin(2 * d) * Math.cos(2 * s) - 35 / 24 * n3 * Math.sin(3 * d) * Math.cos(3 * s));
  }
  function radii(lat) {
    var e2 = e2of(AIRY), q = 1 - e2 * Math.pow(Math.sin(lat), 2), nu = AIRY[0] * F0 / Math.sqrt(q), rho = AIRY[0] * F0 * (1 - e2) / Math.pow(q, 1.5);
    return { nu: nu, rho: rho, eta: nu / rho - 1 };
  }
  function toEN(lat, lon) {
    var g = toLL(shift(toXYZ(lat * D, lon * D, GRS), -1), AIRY), la = g[0], r = radii(la), l = g[1] - LON0;
    var s = Math.sin(la), c = Math.cos(la), t2 = Math.pow(Math.tan(la), 2), nu = r.nu, eta = r.eta;
    return [E0 + nu * c * l + nu / 6 * Math.pow(c, 3) * (nu / r.rho - t2) * Math.pow(l, 3) +
        nu / 120 * Math.pow(c, 5) * (5 - 18 * t2 + t2 * t2 + 14 * eta - 58 * t2 * eta) * Math.pow(l, 5),
      N0 + arc(la) + nu / 2 * s * c * l * l + nu / 24 * s * Math.pow(c, 3) * (5 - t2 + 9 * eta) * Math.pow(l, 4) +
        nu / 720 * s * Math.pow(c, 5) * (61 - 58 * t2 + t2 * t2) * Math.pow(l, 6)];
  }
  function fromEN(E, N) {
    var lat = LAT0, M = 0;
    for (var i = 0; i < 50 && Math.abs(N - N0 - M) >= 1e-5; i++) { lat += (N - N0 - M) / (AIRY[0] * F0); M = arc(lat); }
    var r = radii(lat), nu = r.nu, rho = r.rho, eta = r.eta, t = Math.tan(lat), t2 = t * t, s = 1 / Math.cos(lat), d = E - E0;
    var phi = lat - t / (2 * rho * nu) * d * d + t / (24 * rho * Math.pow(nu, 3)) * (5 + 3 * t2 + eta - 9 * t2 * eta) * Math.pow(d, 4) -
      t / (720 * rho * Math.pow(nu, 5)) * (61 + 90 * t2 + 45 * t2 * t2) * Math.pow(d, 6);
    var lam = LON0 + s / nu * d - s / (6 * Math.pow(nu, 3)) * (nu / rho + 2 * t2) * Math.pow(d, 3) +
      s / (120 * Math.pow(nu, 5)) * (5 + 28 * t2 + 24 * t2 * t2) * Math.pow(d, 5);
    var g = toLL(shift(toXYZ(phi, lam, AIRY), 1), GRS);
    return { lat: g[0] / D, lon: g[1] / D };
  }
  // "ST 8188 0913": 8 figures = a 10 m square, about as fine as this conversion is good for. '' outside the grid.
  function format(lat, lon) {
    var p = toEN(lat, lon), e = Math.floor(p[0] / 1e5), n = Math.floor(p[1] / 1e5);
    if (!(e >= 0 && e < 7 && n >= 0 && n < 13)) return '';
    var a = 19 - n - (19 - n) % 5 + Math.floor((e + 10) / 5), b = (19 - n) * 5 % 25 + e % 5;
    function f(v) { return ('000' + Math.floor(v % 1e5 / 10)).slice(-4); }
    return L[a] + L[b] + ' ' + f(p[0]) + ' ' + f(p[1]);
  }
  function parse(text) {
    var m = /^([A-HJ-Z])([A-HJ-Z])(\d{4,10})$/.exec(text.toUpperCase().replace(/\s+/g, ''));
    if (!m || m[3].length % 2) return null;
    var a = L.indexOf(m[1]), b = L.indexOf(m[2]), h = m[3].length / 2, k = Math.pow(10, 5 - h);
    var e = (a + 3) % 5 * 5 + b % 5, n = 19 - Math.floor(a / 5) * 5 - Math.floor(b / 5);
    if (e > 6 || n < 0 || n > 12) return null;
    return fromEN(e * 1e5 + m[3].slice(0, h) * k, n * 1e5 + m[3].slice(h) * k);
  }
  return { format: format, parse: parse };
})();
