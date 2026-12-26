/* far-stalks.js: the crop from where the dense stalks (stalks.js) stop, out to
   some 90 m. The same plants, fewer and broader the further off they stand, so
   the field keeps its ears and its ragged top all the way back. The height map
   sinks between them (ground.glsl.js) and fills the gaps.

   They stand in square patches that share one geometry. Within it the plants
   are in random order, so drawing fewer thins a patch evenly; the shader works
   out the same thinning plant by plant, so none pops in or out. */
import * as THREE from './three.js';
import { clamp, random } from './settings.js';
import { cropMaterials } from './crop-material.js';
import { SHEAF_HEAD } from './lay.glsl.js';
import { STALK_V, STALK_BEGIN, STALK_NORMAL, STALK_F, STALK_COLOR, STALK_GLOW, FAR_PER_METRE, farShare } from './stalks.glsl.js';
import { ribbon } from './stalks.js';
const CC = window.CC;

const PATCH = 8, SEG = 4;   // metres to a side; ribbon segments, half of them the ear
const N = PATCH * FAR_PER_METRE;

function plants() {
  const geometry = ribbon(SEG), next = random(7), cells = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) cells.push([i, j]);
  for (let k = cells.length - 1; k > 0; k--) { const m = Math.floor(next() * (k + 1)); [cells[k], cells[m]] = [cells[m], cells[k]]; }
  geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(cells.flat()), 2));
  geometry.setAttribute('aRank', new THREE.InstancedBufferAttribute(new Float32Array(cells.map((c, k) => k / cells.length)), 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(PATCH / 2, 1, PATCH / 2), PATCH * 0.7072 + 2);
  return geometry;
}

export function createFarStalks(view) {
  const U = view.U, geometry = plants();
  const { lit } = cropMaterials(U, { roughness: 0.7, side: THREE.DoubleSide, defines: { FAR: 1 } },
    { head: SHEAF_HEAD + STALK_V, begin: STALK_BEGIN, normal: STALK_NORMAL, fragmentHead: STALK_F, colour: STALK_COLOR, glow: STALK_GLOW });
  const patches = [];
  for (let z = 0; z < CC.FIELD; z += PATCH) for (let x = 0; x < CC.FIELD; x += PATCH) {
    const mesh = new THREE.Mesh(geometry, lit);
    mesh.position.set(x, 0, z);
    mesh.receiveShadow = true;
    // three.js reads the count just after this, so one geometry serves every patch
    mesh.onBeforeRender = () => { geometry.instanceCount = mesh.userData.count; };
    view.scene.add(mesh);
    patches.push(mesh);
  }
  let shown = 0;
  return {
    get count() { return shown; },
    place(camera, radius) {
      U.uFarR.value = radius; U.uEye.value.copy(camera.position);
      const focus = U.uFocus.value, inner = U.uNearR.value * 0.55;
      shown = 0;
      for (const mesh of patches) {
        const { x, z } = mesh.position, half = PATCH / 2;
        const dx = Math.max(0, Math.abs(camera.position.x - x - half) - half), dz = Math.max(0, Math.abs(camera.position.z - z - half) - half);
        const nearest = Math.hypot(dx, dz, Math.max(0, camera.position.y - 1));
        const covered = Math.hypot(Math.abs(focus.x - x - half) + half, Math.abs(focus.y - z - half) + half) < inner;   // all among the dense stalks
        mesh.visible = nearest < radius && !covered;
        mesh.userData.count = Math.ceil(N * N * clamp(farShare(nearest) * U.uFarDense.value, 0, 1));
        if (mesh.visible) shown += mesh.userData.count;
      }
    },
  };
}
