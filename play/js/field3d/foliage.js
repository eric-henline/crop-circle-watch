/* foliage.js: the shapes trees and hedges are made of.

   Smooth lumps alone read as clay. Each lump becomes a dark, slightly shrunken
   core wrapped in leaf cards: small quads that carry a cluster of leaves
   (alpha-cut). Their normals point out from the lump, so a crown shades as a
   soft volume while its outline and surface break into leaves and gaps. */
import * as THREE from './three.js';
import { random } from './settings.js';

const lump = (r, det) => {
  const g = new THREE.IcosahedronGeometry(1, det), pa = g.attributes.position;
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
    const k = 1 + 0.16 * Math.sin(3.1 * x + 1.7) * Math.sin(2.7 * y + 0.3) * Math.sin(3.3 * z + 2.1)
      + 0.07 * Math.sin(7.3 * x + 4.0) * Math.sin(6.1 * y + 1.0) * Math.sin(8.2 * z);
    pa.setXYZ(i, x * k * r, y * k * r, z * k * r);
  }
  return g;
};
// A crown core: lumps merged into one mesh, darker inside and underneath
export function crown(seed, lumps, spread, squash, core = 1, given = null, detail = 1) {   // cores are coarse: the leaf cards hide them
  const R = random(seed), pos = [], nor = [], colr = [], blobs = [];
  for (let n = 0; n < (given ? given.length : lumps); n++) {
    const r = given ? given[n][3] : 0.45 + R() * 0.35;
    const c = given ? given[n] : [(R() - 0.5) * spread, (R() - 0.35) * spread * squash, (R() - 0.5) * spread];
    blobs.push([c[0], c[1], c[2], r]);
    const g = lump(r * core, detail), pa = g.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i), l = Math.hypot(x, y, z) || 1;
      const wy = c[1] + y;
      pos.push(c[0] + x, wy, c[2] + z);
      nor.push(x / l, y / l, z / l);
      // darker low down and toward the middle of the crown
      const ao = 0.55 + 0.45 * Math.min(1, Math.max(0, (wy + 0.9) / 1.8)) * (0.75 + 0.25 * (y / l));
      colr.push(ao, ao, ao);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.userData.blobs = blobs;
  return g;
}
export function leafTexture() {   // a spray of small leaves on forking twigs, pale so the tint sets the colour
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), R = random(91), tips = [];
  const twig = (x, y, a, len, w, lvl) => {
    const x1 = x + Math.cos(a) * len, y1 = y + Math.sin(a) * len;
    g.strokeStyle = 'rgb(96,84,62)'; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x1, y1); g.stroke();
    const n = lvl ? 7 : 5;
    for (let i = 1; i <= n; i++) tips.push([x + (x1 - x) * i / n, y + (y1 - y) * i / n, a]);
    if (lvl) for (const d of [-0.75, 0.1, 0.8]) twig(x1, y1, a + d + (R() - 0.5) * 0.5, len * (0.5 + R() * 0.25), w * 0.6, lvl - 1);
  };
  for (let i = 0; i < 6; i++) twig(N / 2, N / 2, i * 1.047 + R() * 0.7, N * 0.17, 2.4, 1);
  tips.sort(() => R() - 0.5);
  tips.forEach(([x, y, a], i) => {
    for (const sd of [-1, 1]) {
      const l = 7 + R() * 6, w = l * 0.42, v = Math.round(118 + 137 * (i / tips.length) * (0.7 + 0.3 * R()));   // later leaves lie on top, in the light
      g.save(); g.translate(x, y); g.rotate(a + sd * (0.7 + R() * 0.8)); g.translate(l, 0);
      g.fillStyle = 'rgb(' + v + ',' + v + ',' + Math.round(v * 0.86) + ')';
      g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(0, -w * 1.5, l, 0); g.quadraticCurveTo(0, w * 1.5, -l, 0); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.16)'; g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(0, w * 1.5, l, 0); g.closePath(); g.fill();   // the half beyond the midrib
      g.restore();
    }
  });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/* Leaves gather in tufts at the ends of twigs, not evenly over a ball. So a
   bough carries a dozen tufts, each with its own lit top and dark underside;
   the shade between tufts is what makes a crown look deep. */
export function cards(geo, perUnit, size, seed, skirt = 0) {   // skirt: 1 leaves it as full at the foot as on top
  const R = random(seed), pos = [], nor = [], uv = [], colr = [], idx = [];
  const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(1, 0, 0);
  const blobs = geo.userData.blobs;
  let mid = 0; blobs.forEach((o) => { mid += o[1] / blobs.length; });
  blobs.forEach(([cx, cy, cz, r], bi) => {
    const count = Math.round(perUnit * r * r * 4), warm = R() * 2 - 1, tufts = [], many = Math.max(6, Math.round(count / 12));   // each bough a little yellower or bluer
    for (let i = 0; i < many; i++) {   // spread evenly over the bough (a golden spiral), then shaken
      const y = 1 - 2 * (i + 0.5) / many, h = Math.sqrt(1 - y * y), w = i * 2.4 + bi;
      n.set(Math.cos(w) * h + (R() - 0.5) * 0.5, y + (R() - 0.5) * 0.5 + 0.12 * (1 - skirt), Math.sin(w) * h + (R() - 0.5) * 0.5).normalize();
      const rr = r * (0.66 + 0.42 * R());
      const x0 = cx + n.x * rr, y0 = cy + n.y * rr, z0 = cz + n.z * rr;
      // how buried is it in the neighbouring boughs? buried tufts get little sky
      let bury = 0; blobs.forEach((o, k) => { if (k !== bi) bury = Math.max(bury, 1 - Math.hypot(x0 - o[0], y0 - o[1], z0 - o[2]) / o[3]); });
      tufts.push([x0, y0, z0, r * (0.26 + 0.16 * R()), n.x, n.y, n.z, bury, warm * 0.7 + (R() - 0.5)]);
    }
    for (let i = 0; i < count; i++) {
      const f = tufts[i % many];
      t.set(R() * 2 - 1, R() * 2 - 0.75, R() * 2 - 1).normalize();
      const rr = f[3] * (0.35 + 0.65 * Math.cbrt(R()));
      const c = [f[0] + t.x * rr, f[1] + t.y * rr * 0.75, f[2] + t.z * rr];
      n.set(f[4], f[5], f[6]);
      // sprays lie flattish and droop outward, with plenty of disorder
      v.set(R() - 0.5, R() - 0.4, R() - 0.5).multiplyScalar(3.2).addScaledVector(t, 0.6).add(n).normalize();
      a.crossVectors(v, Math.abs(v.y) > 0.9 ? side : up).normalize();
      b.crossVectors(v, a).normalize();
      const s = size * (0.6 + 0.8 * R()), sp = R() * 6.283, ca = Math.cos(sp), sa = Math.sin(sp);
      const nn = n.clone().multiplyScalar(0.8).addScaledVector(t, 0.75).add(up.clone().multiplyScalar(0.3)).normalize();
      const high = Math.min(1, Math.max(0, 0.55 + (c[1] - mid) * 0.5));
      const ao = (0.42 + 0.14 * skirt + 0.58 * high) * (0.62 + 0.38 * (t.y * 0.5 + 0.5) * 1.3) * (1 - 0.75 * Math.max(0, f[7]));
      const base = pos.length / 3, k = f[8], tr = 1 + 0.15 * k, tg = 1 + 0.03 * k, tb = 1 - 0.16 * k;
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([u0, w0]) => {
        const u = u0 * ca - w0 * sa, w = u0 * sa + w0 * ca;
        pos.push(c[0] + (a.x * u + b.x * w) * s, c[1] + (a.y * u + b.y * w) * s, c[2] + (a.z * u + b.z * w) * s);
        nor.push(nn.x, nn.y, nn.z); uv.push((u0 + 1) / 2, (w0 + 1) / 2); colr.push(ao * tr, ao * tg, ao * tb);
      });
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setIndex(idx);
  return g;
}
/* Trunk and limbs, in the crown's own frame: a bole that forks on the way
   up, and a curved limb out to every bough, seen through the gaps. */
export function limbs(blobs, seed) {
  const R = random(seed), pos = [], nor = [], idx = [];
  const tube = (p0, p1, p2, r0, r1, sides) => {   // along a bent line p0-p1-p2
    const N = 5, base = pos.length / 3, d = new THREE.Vector3(), e = new THREE.Vector3(), f = new THREE.Vector3();
    for (let i = 0; i <= N; i++) {
      const t = i / N, c = [0, 1, 2].map((k) => (1 - t) * (1 - t) * p0[k] + 2 * t * (1 - t) * p1[k] + t * t * p2[k]);
      d.set(...[0, 1, 2].map((k) => (1 - t) * (p1[k] - p0[k]) + t * (p2[k] - p1[k]))).normalize();
      e.crossVectors(d, Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize(); f.crossVectors(d, e);
      const r = r0 + (r1 - r0) * t;
      for (let j = 0; j < sides; j++) {
        const w = j / sides * 6.283, x = Math.cos(w), y = Math.sin(w), n = e.clone().multiplyScalar(x).addScaledVector(f, y);
        pos.push(c[0] + n.x * r, c[1] + n.y * r, c[2] + n.z * r); nor.push(n.x, n.y, n.z);
        if (i < N) { const j1 = (j + 1) % sides, q0 = base + i * sides; idx.push(q0 + j, q0 + j1, q0 + sides + j, q0 + j1, q0 + sides + j1, q0 + sides + j); }
      }
    }
  };
  const ys = blobs.map((o) => o[1]), lo = Math.min(...ys), hi = Math.max(...ys), lean = (R() - 0.5) * 0.16;
  const at = (y) => { const k = (y - lo + 1) / (hi - lo + 1); return [lean * k + 0.03 * Math.sin(y * 5), y, 0.04 * Math.sin(y * 4 + 1)]; };
  const fork = lo - 0.1;
  tube([0, -3.2, 0], at((fork - 3.2) / 2), at(fork), 0.105, 0.075, 8);
  tube(at(fork), at((fork + hi) / 2), at(hi), 0.075, 0.012, 6);
  blobs.forEach((o) => {
    const from = Math.max(fork, Math.min(hi - 0.15, o[1] - 0.28 - 0.3 * Math.hypot(o[0], o[2]))), p = at(from);
    tube(p, [(p[0] + o[0]) * 0.5, (p[1] + o[1]) / 2 - 0.05, (p[2] + o[2]) * 0.5], [o[0], o[1] + o[3] * 0.2, o[2]], 0.038, 0.009, 5);
    for (let i = 0; i < 3; i++) {
      const w = R() * 6.283, l = o[3] * 0.85;
      tube([o[0], o[1], o[2]], [o[0] + Math.cos(w) * l * 0.4, o[1] + 0.12 * l, o[2] + Math.sin(w) * l * 0.4], [o[0] + Math.cos(w) * l, o[1] + (R() - 0.2) * l, o[2] + Math.sin(w) * l], 0.013, 0.004, 4);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}
// Tree shapes by habit: [boughs, how wide, how tall, waist (height of the widest part), smallest and largest bough]
export const HABITS = [
  [15, 1.05, 0.62, 0.35, 0.30, 0.50],   // oak: broad, low, billowing
  [13, 0.80, 0.95, 0.40, 0.26, 0.42],   // ash, maple: rounded, taller than wide
  [16, 0.66, 1.10, 0.38, 0.27, 0.40],   // lime: tall, full-skirted
  [9, 0.95, 0.50, 0.25, 0.28, 0.46],    // hawthorn: a wide, wind-cut dome
];
export function habit(seed, [n, wide, tall, waist, r0, r1]) {
  const R = random(seed), blobs = [];
  for (let i = 0; i < n; i++) {
    // up the crown in a spiral; each level is as wide as the outline there
    const h = (i + 0.5) / n, u = h < waist ? h / waist : 1 - (h - waist) / (1 - waist);
    const out = Math.sqrt(Math.max(0, u)) * wide * (0.62 + 0.38 * R()) * (i % 4 === 3 ? 0.35 : 1), a = i * 2.4 + R() * 0.9;
    blobs.push([Math.cos(a) * out, (h - 0.42) * 2 * tall, Math.sin(a) * out, r0 + (r1 - r0) * (0.4 + 0.6 * R()) * (1.15 - 0.45 * h)]);
  }
  return blobs;
}
