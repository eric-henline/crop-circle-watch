/* crops.js: the crops a formation can be pressed into. One registerCrop()
   call per crop; the renderer, the picker and the particles all read these.

   Which crops, from the archive's own formation index (index/formations.json):
   wheat is named most, then barley, grass, oilseed rape; maize and oats are
   rare. The season opens in oilseed rape in April, peaks in barley and wheat
   in June-July, and maize carries it into August-September.

   kind (shader branch): 0 wheat ear, 1 barley ear with awns, 2 rape flowers,
   3 maize leaf rosettes, 4 grass blades and seed heads. Sizes in metres.

   canopy0/1  shadowed depths / mid canopy, seen from far away
   head       ears, flowers or leaves on top
   laid0/1    flattened crop, dark and light
   stalk      colour of a single flattened stem, close up
   sound      how it sounds pressed down (audio.js): rustle band, snap band and
              rate per m2, green-stem pops, the thud of it landing */
(function () {
  'use strict';
  CC.crops = {};
  CC.cropOrder = [];
  CC.registerCrop = function (def) {
    CC.crops[def.id] = def;
    if (CC.cropOrder.indexOf(def.id) < 0) CC.cropOrder.push(def.id);
  };

  var SOIL = [0.40, 0.31, 0.21];

  CC.registerCrop({
    id: 'wheat', kind: 0, label: 'Wheat', swatch: '#d4ad62',
    note: 'Ripe and golden. The most common crop for formations.', when: 'June to August', season: [150, 240, 196],
    sound: { swish: 3000, q: 0.8, crackF: 3200, crack: 9, crackDur: 0.04, pop: 0, thud: 120, hiss: 0.35, wind: 3400 },   // dry, bright crackle of ripe ears
    height: 0.85, spacing: 0.05, headLen: 0.085, headW: 0.020, stalkW: 0.0065,
    canopy0: [0.40, 0.29, 0.13], canopy1: [0.74, 0.58, 0.31], head: [0.90, 0.75, 0.46],
    laid0: [0.62, 0.53, 0.33], laid1: [0.87, 0.80, 0.60], stalk: [0.95, 0.86, 0.62], soil: SOIL
  });
  CC.registerCrop({
    id: 'barley', kind: 1, label: 'Barley', swatch: '#e3d3a2',
    note: 'Paler than wheat, with long silky awns.', when: 'May to July', season: [130, 205, 170],
    sound: { swish: 4200, q: 0.6, crackF: 3800, crack: 4, crackDur: 0.03, pop: 0, thud: 110, hiss: 1.0, wind: 4600 },   // silky hiss through the awns
    height: 0.75, spacing: 0.05, headLen: 0.065, headW: 0.016, stalkW: 0.0055,
    canopy0: [0.52, 0.45, 0.27], canopy1: [0.83, 0.76, 0.53], head: [0.95, 0.90, 0.73],
    laid0: [0.66, 0.60, 0.43], laid1: [0.88, 0.85, 0.72], stalk: [0.97, 0.93, 0.76], soil: SOIL
  });
  CC.registerCrop({
    id: 'rape', kind: 2, label: 'Oilseed rape', swatch: '#e9cf2a',
    note: 'Yellow flowers. The first crop of the season.', when: 'April to May', season: [95, 150, 125],
    sound: { swish: 1700, q: 1.1, crackF: 1300, crack: 7, crackDur: 0.06, pop: 0.6, thud: 95, hiss: 0.1, wind: 2200 },   // green, juicy snaps and squeaks
    height: 1.4, spacing: 0.12, headLen: 0.06, headW: 0.016, stalkW: 0.012,
    canopy0: [0.18, 0.27, 0.07], canopy1: [0.80, 0.73, 0.12], head: [1.00, 0.88, 0.16],
    laid0: [0.24, 0.36, 0.11], laid1: [0.50, 0.60, 0.25], stalk: [0.50, 0.63, 0.27], soil: SOIL
  });
  CC.registerCrop({
    id: 'maize', kind: 3, label: 'Maize (corn)', swatch: '#4f7a2c',
    note: 'Over two metres tall, sown in wide rows.', when: 'August to September', season: [205, 275, 240],
    sound: { swish: 1500, q: 0.5, crackF: 650, crack: 3, crackDur: 0.09, pop: 0.35, thud: 70, hiss: 0.25, wind: 2000 },   // woody cracks, papery leaves
    height: 2.2, spacing: 0.17, headLen: 0.7, headW: 0.09, stalkW: 0.03,
    canopy0: [0.06, 0.13, 0.04], canopy1: [0.22, 0.37, 0.12], head: [0.42, 0.58, 0.22],
    laid0: [0.26, 0.38, 0.13], laid1: [0.52, 0.62, 0.28], stalk: [0.62, 0.66, 0.36], soil: SOIL
  });
  CC.registerCrop({
    id: 'grass', kind: 4, label: 'Tall grass', swatch: '#7d944a',
    note: 'Meadow and hay grass. Rare, low and soft.', when: 'May to July', season: [130, 215, 165],
    sound: { swish: 2400, q: 0.9, crackF: 2000, crack: 0.6, crackDur: 0.03, pop: 0, thud: 100, hiss: 0.2, wind: 2800 },   // soft swish, almost no snaps
    height: 0.6, spacing: 0.032, headLen: 0.05, headW: 0.010, stalkW: 0.0035,
    canopy0: [0.16, 0.25, 0.07], canopy1: [0.40, 0.51, 0.18], head: [0.66, 0.60, 0.46],
    laid0: [0.40, 0.50, 0.20], laid1: [0.68, 0.74, 0.40], stalk: [0.62, 0.70, 0.36], soil: SOIL
  });

  CC.crop = function () { return CC.crops[CC.settings.crop] || CC.crops.wheat; };
})();
