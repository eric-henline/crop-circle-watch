/* plants.js: puts the trees and hedges in the country around the field. */
import * as THREE from './three.js';
import { random } from './settings.js';
import { hill } from './land.js';
import { crown, cards, limbs, habit, HABITS } from './foliage.js';
import { createLeafMaterials } from './leaves.js';
const CC = window.CC, F = CC.FIELD;

const UP = new THREE.Vector3(0, 1, 0), spin = new THREE.Quaternion(), colour = new THREE.Color();
// where one plant stands: its middle, a turn about the vertical, and its size
const placed = (x, y, z, turn, sx, sy, sz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), spin.setFromAxisAngle(UP, turn), new THREE.Vector3(sx, sy, sz));

// many copies of one shape: matrices, and a colour for each if given
function copies(geometry, material, matrices, colours) {
  const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
  matrices.forEach((m, i) => { mesh.setMatrixAt(i, m); if (colours) mesh.setColorAt(i, colours[i]); });
  return mesh;
}

// Only the plants around our own field are ever seen close to. The rest get
// about a third of the leaves, each larger, so the crowns stay as full.
const ours = (x, z) => x > -9 && z > -9 && x < F + 9 && z < F + 9;

export function createPlants(view) {
  const materials = createLeafMaterials(view.U), rnd = random(7);
  // the leaf texture is pale grey, so its tint is the leaf colour: some yellower, some bluer
  const coreGreen = () => colour.setRGB(0.09 + rnd() * 0.03, 0.135 + rnd() * 0.03, 0.04 + rnd() * 0.015).clone();
  const leafGreen = () => { const k = rnd(); return colour.setRGB(0.19 + 0.09 * k + rnd() * 0.04, 0.31 + rnd() * 0.08, 0.09 + 0.05 * (1 - k)).clone(); };

  const { trees, hedge } = survey(rnd);
  plantHedges(hedge);
  plantTrees(trees);
  plantFarCountry(view.scene, materials);

  function plantHedges(spots) {
    const core = crown(5, 3, 1.1, 0.5, 0.34), leaves = cards(core, 74, 0.165, 77, 1), sparse = cards(core, 26, 0.27, 77, 1);
    // in stretches of about 80 m, so those out of view (or out of the sun's
    // shadow map) are skipped whole
    const runs = new Map();
    spots.forEach(({ x, z, acrossX }) => {
      const turn = rnd() * 6.3, w = 2.3 + rnd() * 0.9;   // a full, uncut hedge: 3-4 m across and 2-3 m tall
      const matrix = placed(x, 0.95 + rnd() * 0.3, z, turn, w, 1.9 + rnd() * 0.8, w);   // sits on the ground, no gap under it
      const [line, along] = acrossX ? [z, x] : [x, z], key = [acrossX, Math.round(line / F), Math.floor(along / 80)].join('|');
      if (!runs.has(key)) runs.set(key, { matrices: [], cores: [], tints: [], close: false });
      const run = runs.get(key);
      run.close ||= ours(x, z);
      run.matrices.push(matrix); run.cores.push(coreGreen()); run.tints.push(leafGreen());
    });
    runs.forEach(({ matrices, cores, tints, close }) => {
      const dark = copies(core, materials.core, matrices, cores), leafy = copies(close ? leaves : sparse, materials.cards, matrices, tints);
      dark.castShadow = dark.receiveShadow = true;
      leafy.receiveShadow = true;   // the core casts the shadow; the leaves would cost a lot for little
      view.scene.add(dark, leafy);
    });
  }

  function plantTrees(spots) {
    const kinds = HABITS.map(() => []);
    spots.forEach(([x, z], i) => kinds[i % kinds.length].push({ x, z, size: 4.2 + rnd() * rnd() * 5.0, trunk: 2.4 + rnd() * 1.8 }));
    kinds.forEach((list, k) => {
      const core = crown(11 + k * 13, 0, 0, 0, 0.38, habit(41 + k * 7, HABITS[k]));
      const stands = [true, false].map((close) => ({ close, matrices: [], cores: [], tints: [] }));
      list.forEach(({ x, z, size, trunk }) => {
        const stand = stands[ours(x, z) ? 0 : 1];
        stand.matrices.push(placed(x, trunk * 0.8 + size * HABITS[k][2] * 0.95, z, rnd() * 6.3, size, size * (0.85 + rnd() * 0.25), size));
        stand.cores.push(coreGreen()); stand.tints.push(leafGreen());
      });
      const wood = limbs(core.userData.blobs, 61 + k);
      stands.forEach(({ close, matrices, cores, tints }) => {
        const leaves = close ? cards(core, 330, 0.125, 101 + k) : cards(core, 110, 0.21, 101 + k);
        const trunks = copies(wood, materials.bark, matrices), dark = copies(core, materials.core, matrices, cores), leafy = copies(leaves, materials.cards, matrices, tints);
        dark.receiveShadow = leafy.receiveShadow = true;
        trunks.castShadow = dark.castShadow = leafy.castShadow = close;   // the others' shadows fall outside the shadow map
        view.scene.add(trunks, dark, leafy);
      });
    });
  }
}

// Hedges along the edges of the nine nearest fields, with trees standing in
// them, and a few lone oaks out in the open
function survey(rnd) {
  const trees = [], hedge = [];
  for (let line = -1; line <= 2; line++) for (const acrossX of [true, false]) {
    let next = rnd() * 30;
    for (let s = -F; s <= F * 2; s += 2.4) {   // hedge lumps are 3-4 m wide, so they overlap
      const along = s + rnd() * 0.6, off = line * F + (rnd() - 0.5) * 0.8;
      const [x, z] = acrossX ? [along, off] : [off, along];
      hedge.push({ x, z, acrossX });
      if (s > next) { trees.push([x, z]); next = s + 14 + rnd() * 34; }
    }
  }
  for (let i = 0; i < 6; i++) trees.push([(rnd() * 3 - 1) * F, (rnd() * 3 - 1) * F]);
  return { trees, hedge };
}

/* The far country: hedges along the field edges out to the downs, trees in
   them, and copses on the slopes. One cheap lumpy shape, thousands of times;
   at these distances haze and outline do the rest. */
function plantFarCountry(scene, materials) {
  const R = random(77), list = [];
  const add = (x, z, w, h, turn, long = 1) => list.push({ matrix: placed(x, hill(x, z) + h * 0.32, z, turn, w * long, h, w), tall: h > 5.5, x, z, shade: 0.75 + R() * 0.5 });
  for (let line = -4; line <= 5; line++) for (const acrossX of [true, false]) for (let t = -4 * F; t < 5 * F; t += 13) {
    const near = line >= -1 && line <= 2 && t >= -F - 5 && t <= 2 * F;   // planted in detail already
    if (near || R() < 0.12) continue;
    const [x, z] = acrossX ? [t, line * F] : [line * F, t];
    add(x, z, 2.2 + R(), 2.2 + R() * 1.6, acrossX ? 0 : Math.PI / 2, 3.6);
    if (R() < 0.2) add(x + R() * 5, z + R() * 5, 4 + R() * 3.5, 6 + R() * 4, R() * 6);
  }
  for (let c = 0; c < 22; c++) {   // copses and hangers
    const a = R() * 6.283, r = 560 + R() * 560, cx = F / 2 + Math.cos(a) * r, cz = F / 2 + Math.sin(a) * r, n = 14 + R() * 46, size = 22 + R() * 40;
    for (let i = 0; i < n; i++) { const u = R() * 6.283, d = Math.sqrt(R()) * size; add(cx + Math.cos(u) * d * 1.7, cz + Math.sin(u) * d, 5 + R() * 3.5, 8 + R() * 5, R() * 6); }
  }
  const core = crown(3, 4, 0.9, 0.7, 0.86, null, 0), leaves = cards(core, 26, 0.24, 55);
  // in slices like a cake's, so those out of view are skipped
  const SLICES = 12, sliceOf = (o) => Math.floor((Math.atan2(o.z - F / 2, o.x - F / 2) / (2 * Math.PI) + 0.5) * SLICES) % SLICES;
  for (let k = 0; k < SLICES; k++) {
    const slice = list.filter((o) => sliceOf(o) === k), tall = slice.filter((o) => o.tall);
    const tint = (from, r, g, b) => from.map((o) => new THREE.Color().setRGB(r * o.shade, g * o.shade, b));
    scene.add(copies(core, materials.far, slice.map((o) => o.matrix), tint(slice, 0.085, 0.15, 0.05)),
      copies(leaves, materials.cards, tall.map((o) => o.matrix), tint(tall, 0.20, 0.32, 0.11)));   // trees only: a ragged outline against the sky
  }
}
