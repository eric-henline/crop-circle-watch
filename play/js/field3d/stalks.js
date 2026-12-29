/* stalks.js: dense, real plants close to the camera.

   They stand on a jittered lattice fixed to the ground (place, height and
   colour all come from a hash of the lattice cell), in tiles about 2 m square.
   Only tiles in view are drawn, and moving about never makes a plant swim. The
   height map sinks to the soil beneath them. Further out, far-stalks.js takes
   over. */
import * as THREE from './three.js';
import { clamp, random } from './settings.js';
import { cropMaterials } from './crop-material.js';
import { SHEAF_HEAD } from './lay.glsl.js';
import { STALK_V, STALK_BEGIN, STALK_NORMAL, STALK_F, STALK_COLOR, STALK_GLOW } from './stalks.glsl.js';
const CC = window.CC;

const SEG = 8;            // ribbon segments: 4 for the stem, 4 for the ear
const TILE = 2;           // metres to a side, near enough
const SHADOW_SHARE = 0.5; // plants that cast one; the shader makes those broader

/* A square of n x n plants, each a ribbon posed by the vertex shader. They are
   in random order, so drawing fewer of them thins the square evenly. */
export function plantSquare(segments, n, side) {
  const geometry = new THREE.InstancedBufferGeometry();
  const t = [], edge = [], idx = [], cells = [], next = random(7);
  for (let i = 0; i <= segments; i++) {
    t.push(i / segments, i / segments); edge.push(-1, 1);
    if (i < segments) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) cells.push([i, j]);
  for (let k = cells.length - 1; k > 0; k--) { const m = Math.floor(next() * (k + 1)); [cells[k], cells[m]] = [cells[m], cells[k]]; }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Array(t.length * 3).fill(0), 3));
  // worked out in the shader, but it must be listed: without it three.js quietly shades flat faces turned to the camera
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(t.length * 3).fill(0), 3));
  geometry.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1));
  geometry.setAttribute('aSide', new THREE.Float32BufferAttribute(edge, 1));
  geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(cells.flat()), 2));
  geometry.setAttribute('aRank', new THREE.InstancedBufferAttribute(new Float32Array(cells.map((c, k) => k / cells.length)), 1));
  geometry.setIndex(idx);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(side / 2, 1, side / 2), side * 0.7072 + 2);   // with room to lean
  return geometry;
}

export function createStalks(view) {
  const { lit, depth } = cropMaterials(view.U, { roughness: 0.7, side: THREE.DoubleSide }, { head: SHEAF_HEAD + STALK_V, begin: STALK_BEGIN, normal: STALK_NORMAL, fragmentHead: STALK_F, colour: STALK_COLOR, glow: STALK_GLOW });
  const pool = [], frustum = new THREE.Frustum(), toScreen = new THREE.Matrix4(), ball = new THREE.Sphere();
  let geometry = null, spacing = 0, side = TILE, plants = 0, shown = 0;

  function setSpacing(metres) {
    if (spacing === metres) return;
    spacing = metres;
    const n = Math.round(TILE / spacing);
    side = n * spacing; plants = n * n;
    geometry?.dispose();
    geometry = plantSquare(SEG, n, side);
    for (const mesh of pool) mesh.geometry = geometry;
  }
  function tile(k) {
    if (pool[k]) return pool[k];
    const mesh = new THREE.Mesh(geometry, lit);
    mesh.receiveShadow = true; mesh.customDepthMaterial = depth;
    // three.js reads the count just after these, so one geometry serves both
    mesh.onBeforeRender = () => { geometry.instanceCount = plants; };
    mesh.onBeforeShadow = () => { geometry.instanceCount = Math.ceil(plants * SHADOW_SHARE); };
    view.scene.add(mesh);
    return pool[k] = mesh;
  }

  return {
    setSpacing,
    get count() { return shown; },
    get visible() { return shown > 0; },
    // Only when the camera is low enough for them to matter, and centred just
    // ahead of it (the foreground), not on what it looks at.
    place(camera, target, radius) {
      const eye = camera.position, near = radius * (1 - clamp((eye.y - 12) / 22, 0, 1));
      const fx = target.x - eye.x, fz = target.z - eye.z, d = Math.hypot(fx, fz) || 1, ahead = Math.min(d, near * 0.65);
      const cx = eye.x + fx / d * ahead, cz = eye.z + fz / d * ahead;
      view.U.uNearR.value = near;
      view.U.uFocus.value.set(cx, cz);
      let used = 0; shown = 0;
      if (near > 0.5) {
        camera.updateMatrixWorld();
        frustum.setFromProjectionMatrix(toScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        const last = CC.FIELD / side, from = (c) => Math.max(0, Math.floor((c - near) / side)), to = (c) => Math.min(last, Math.ceil((c + near) / side));
        for (let j = from(cz); j < to(cz); j++) for (let i = from(cx); i < to(cx); i++) {
          const x = i * side, z = j * side;
          if (Math.hypot(cx - clamp(cx, x, x + side), cz - clamp(cz, z, z + side)) > near) continue;
          ball.center.set(x + side / 2, 1, z + side / 2); ball.radius = side * 0.7072 + 2.5;
          if (!frustum.intersectsSphere(ball)) continue;   // out of sight, and so is its shadow, or very nearly
          const mesh = tile(used++);
          mesh.position.set(x, 0, z); mesh.visible = mesh.castShadow = true;
          shown += plants;
        }
      }
      for (let k = used; k < pool.length; k++) pool[k].visible = false;
    },
  };
}
