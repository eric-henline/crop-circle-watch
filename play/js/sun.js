/* sun.js: where the sun is over a Wiltshire field for a given date and time,
   and what the light looks like there.

   Standard solar-position formulas (declination + hour angle) at 51.35 N,
   the latitude of the Avebury / Pewsey Vale formations. Time is local solar
   time, so 12:00 is always the sun due south. Map north is up the screen. */
(function () {
  'use strict';
  var S = CC.sun = {};
  var LAT = 51.35 * Math.PI / 180, D2R = Math.PI / 180;

  S.MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MDAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  // day of year (1-365) -> "21 Jun"
  S.dateName = function (day) {
    var d = Math.round(day), m = 0;
    while (m < 11 && d > MDAYS[m]) { d -= MDAYS[m]; m++; }
    return Math.max(1, d) + ' ' + S.MONTHS[m];
  };
  S.timeName = function (hour) {
    var h = Math.floor(hour), mn = Math.round((hour - h) * 60);
    if (mn === 60) { h++; mn = 0; }
    return (h < 10 ? '0' : '') + h + ':' + (mn < 10 ? '0' : '') + mn;
  };

  // elevation and azimuth (degrees; azimuth from north, clockwise)
  S.position = function (hour, day) {
    var decl = 23.44 * D2R * Math.sin(2 * Math.PI * (284 + day) / 365);
    var H = (hour - 12) * 15 * D2R;
    var sinEl = Math.sin(LAT) * Math.sin(decl) + Math.cos(LAT) * Math.cos(decl) * Math.cos(H);
    var el = Math.asin(sinEl);
    var az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(LAT) - Math.tan(decl) * Math.cos(LAT)) + Math.PI;
    return { el: el / D2R, az: (az / D2R + 360) % 360 };
  };
  // hour of sunrise on a day (sun centre at 0 degrees)
  S.sunrise = function (day) {
    var decl = 23.44 * D2R * Math.sin(2 * Math.PI * (284 + day) / 365);
    var c = -Math.tan(LAT) * Math.tan(decl);
    return 12 - Math.acos(Math.max(-1, Math.min(1, c))) / (15 * D2R);
  };
  S.sunset = function (day) { return 24 - S.sunrise(day); };

  S.compass = function (az) {
    var names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    return names[Math.round(az / 45) % 8];
  };

  // light keyed by sun elevation (night kept bright moonlight, so the
  // pattern stays readable): [elev, direct light rgb, sky ambient rgb, night amount]
  var KEYS = [
    [-12, [0.36, 0.45, 0.70], [0.13, 0.16, 0.27], 1.0],
    [-6, [0.34, 0.40, 0.64], [0.15, 0.17, 0.29], 0.85],
    [-2, [0.44, 0.40, 0.56], [0.19, 0.18, 0.31], 0.45],
    [0, [0.85, 0.44, 0.32], [0.20, 0.18, 0.30], 0.12],
    [3, [1.15, 0.64, 0.40], [0.23, 0.21, 0.33], 0.0],
    [8, [1.32, 0.86, 0.52], [0.24, 0.23, 0.34], 0.0],
    [15, [1.32, 1.02, 0.74], [0.26, 0.27, 0.37], 0.0],
    [30, [1.30, 1.16, 0.96], [0.28, 0.30, 0.39], 0.0],
    [62, [1.28, 1.23, 1.12], [0.30, 0.33, 0.40], 0.0]
  ];
  function lerp(a, b, k) { return a + (b - a) * k; }
  function lerp3(a, b, k) { return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]; }
  function dirFrom(elDeg, azDeg) {
    var el = elDeg * D2R, az = azDeg * D2R;
    return [Math.cos(el) * Math.sin(az), -Math.cos(el) * Math.cos(az), Math.sin(el)];
  }
  var MOON = dirFrom(32, 200);

  // Everything the renderer and the wildlife need about the light right now.
  S.lighting = function (hour, day) {
    var p = S.position(hour, day), e = p.el;
    var i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1][0] < e) i++;
    var a = KEYS[i], b = KEYS[i + 1];
    var k = Math.max(0, Math.min(1, (e - a[0]) / (b[0] - a[0])));
    k = k * k * (3 - 2 * k);
    var night = lerp(a[3], b[3], k);
    // shadows come from the sun while it is up, from the moon once it is gone
    var sd = dirFrom(Math.max(e, 1.5), p.az);
    var m = Math.max(0, Math.min(1, (-e - 1) / 5));
    var dir = [lerp(sd[0], MOON[0], m), lerp(sd[1], MOON[1], m), lerp(sd[2], MOON[2], m)];
    var L = Math.hypot(dir[0], dir[1], dir[2]);
    return {
      sun: [dir[0] / L, dir[1] / L, dir[2] / L],
      light: lerp3(a[1], b[1], k), amb: lerp3(a[2], b[2], k), night: night,
      el: e, az: p.az
    };
  };
})();
