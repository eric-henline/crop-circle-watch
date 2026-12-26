/* stalks.js: real plants close to the camera.

   They sit on a jittered lattice fixed to the ground (place, height and colour
   all come from a hash of the lattice cell), ordered by distance from the
   centre: a smaller radius just draws fewer instances, and moving the centre
   never makes them swim. The height map sinks to the soil beneath them.
   Further out, far-stalks.js takes over. */
import * as THREE from './three.js';
import { QUALITY, clamp } from './settings.js';
import { cropMaterials } from './crop-material.js';
import { SHEAF_HEAD } from './lay.glsl.js';
import { STALK_V, STALK_BEGIN, STALK_NORMAL, STALK_F, STALK_COLOR, STALK_GLOW } from './stalks.glsl.js';

const SEG = 8;   // ribbon segments: 4 for the stem, 4 for the ear

export function ribbon(segments) {
  const geometry = new THREE.InstancedBufferGeometry();
  const t = [], side = [], idx = [];
  for (let i = 0; i <= segments; i++) {
    t.push(i / segments, i / segments); side.push(-1, 1);
    if (i < segments) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Array(t.length * 3).fill(0), 3));
  geometry.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1));
  geometry.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
  geometry.setIndex(idx);
  return geometry;
}

export function createStalks(view) {
  const geometry = ribbon(SEG);
  const { lit, depth } = cropMaterials(view.U, { roughness: 0.7, side: THREE.DoubleSide }, { head: SHEAF_HEAD + STALK_V, begin: STALK_BEGIN, normal: STALK_NORMAL, fragmentHead: STALK_F, colour: STALK_COLOR, glow: STALK_GLOW });
  const mesh = new THREE.Mesh(geometry, lit);
  mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.customDepthMaterial = depth;
  view.scene.add(mesh);
  let radii = null, spacing = 0;

  // Lattice offsets within the largest radius, nearest first.
  function setSpacing(metres) {
    if (spacing === metres) return;
    spacing = metres;
    const rMax = QUALITY[0].near, n = Math.ceil(rMax / spacing), cells = [];
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      const r = Math.hypot(i, j) * spacing;
      if (r <= rMax + spacing) cells.push([r, i, j]);
    }
    cells.sort((a, b) => a[0] - b[0]);
    const arr = new Float32Array(cells.length * 2);
    radii = new Float32Array(cells.length);
    cells.forEach((c, k) => { arr[k * 2] = c[1]; arr[k * 2 + 1] = c[2]; radii[k] = c[0]; });
    geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(arr, 2));
    geometry.instanceCount = 0;
  }
  function countWithin(r) {
    const a = radii; let lo = 0, hi = a.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= r + spacing) lo = m + 1; else hi = m; }
    return lo;
  }

  return {
    setSpacing,
    get count() { return geometry.instanceCount; },
    get visible() { return mesh.visible; },
    // Only when the camera is low enough for them to matter, and centred just
    // ahead of it (the foreground), not on what it looks at.
    place(camera, target, radius) {
      const near = radius * (1 - clamp((camera.y - 12) / 22, 0, 1));
      const fx = target.x - camera.x, fz = target.z - camera.z, d = Math.hypot(fx, fz) || 1, ahead = Math.min(d, near * 0.65);
      view.U.uNearR.value = near;
      view.U.uFocus.value.set(camera.x + fx / d * ahead, camera.z + fz / d * ahead);
      mesh.visible = near > 0.5;
      geometry.instanceCount = mesh.visible ? countWithin(near) : 0;
    },
  };
}
