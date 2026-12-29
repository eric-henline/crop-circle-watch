/* ground.js: the home field as one height map, 0.4 m between vertices.

   The lay map sets its height: standing crop at full height, laid crop a few
   centimetres off the ground, tramlines pressed in. Its walls are real
   geometry, so they cast real shadows. Drawing in 3D re-shapes only the patch
   that changed. */
import * as THREE from './three.js';
import { smooth } from './settings.js';
import { cropMaterials } from './crop-material.js';
import { FIELD_V, FIELD_NORMAL, FIELD_BEGIN, FIELD_F, FIELD_COLOR } from './ground.glsl.js';
import { FIELD_HEAD } from './glsl.js';
import { SHEAF_HEAD, SHEAF_F } from './lay.glsl.js';
const CC = window.CC;

const GN = 600, GV = GN + 1, TILES = 10;   // grid cells, vertices and tiles per side
const REACH = 0.58;   // metres: a grid square's diagonal, so no corner of a square on the outline is left behind
const COS8 = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => Math.cos(k * Math.PI / 4));   // cos; sin is the same table 6 on

/* The grid in square tiles that share its vertices, so those out of view (or
   out of the sun's shadow map) are skipped whole. */
function tiles(grid) {
  const list = [], n = GN / TILES, size = CC.FIELD / TILES, all = grid.index.array;
  for (let tj = 0; tj < TILES; tj++) for (let ti = 0; ti < TILES; ti++) {
    const index = new Uint32Array(n * n * 6);
    for (let j = 0; j < n; j++) index.set(all.subarray(((tj * n + j) * GN + ti * n) * 6, ((tj * n + j) * GN + ti * n + n) * 6), j * n * 6);
    const tile = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(grid.attributes)) if (name !== 'uv') tile.setAttribute(name, attribute);
    tile.setIndex(new THREE.BufferAttribute(index, 1));
    // room for the tallest crop leaning out of its tile in a gust
    tile.boundingSphere = new THREE.Sphere(new THREE.Vector3((ti + 0.5) * size - CC.FIELD / 2, 1.5, (tj + 0.5) * size - CC.FIELD / 2), size * 0.7072 + 4);
    list.push(tile);
  }
  return list;
}

export function createGround(view) {
  const U = view.U;
  const texture = new THREE.CanvasTexture(CC.laymap.canvas);
  texture.colorSpace = THREE.NoColorSpace; texture.flipY = false; texture.generateMipmaps = false; texture.minFilter = THREE.LinearFilter;
  U.uLay.value = texture;

  const geometry = new THREE.PlaneGeometry(CC.FIELD, CC.FIELD, GN, GN).rotateX(-Math.PI / 2);
  geometry.setAttribute('aTop', new THREE.BufferAttribute(new Float32Array(GV * GV), 1));
  geometry.setAttribute('aLaid', new THREE.BufferAttribute(new Float32Array(GV * GV), 1));
  const { lit, depth } = cropMaterials(U, { roughness: 0.9 }, { head: FIELD_V, begin: FIELD_BEGIN, normal: FIELD_NORMAL, fragmentHead: FIELD_HEAD + FIELD_F + SHEAF_HEAD + SHEAF_F, colour: FIELD_COLOR, glow: 'totalEmissiveRadiance += gEm;' });
  for (const tile of tiles(geometry)) {
    const mesh = new THREE.Mesh(tile, lit);
    mesh.position.set(CC.FIELD / 2, 0, CC.FIELD / 2);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.customDepthMaterial = depth;
    view.scene.add(mesh);
  }

  const heights = new Float32Array(GV * GV);
  let copy = null;   // the lay map as last seen, to find what a rebuild changed

  /* Standing top (tramlines and headland pressed in), laid amount box-blurred
     over ~0.5 m so walls are clean, and normals from the height grid, for a
     rectangle in metres. */
  function bake(mx0, my0, mx1, my1) {
    const { position: P, normal: Nm, aTop: top, aLaid: lay } = geometry.attributes, hg = heights;
    const LM = CC.laymap, N = LM.SIZE, K = N / CC.FIELD, F = CC.FIELD, H = CC.crop().height, D = F / GN;
    const i0 = Math.max(0, Math.floor(mx0 / D) - 1), i1 = Math.min(GN, Math.ceil(mx1 / D) + 1);
    const j0 = Math.max(0, Math.floor(my0 / D) - 1), j1 = Math.min(GN, Math.ceil(my1 / D) + 1);
    // the lay map pixels under the region, plus the blur reach
    const rx0 = Math.max(0, Math.floor((i0 * D - 0.8) * K)), ry0 = Math.max(0, Math.floor((j0 * D - 0.8) * K));
    const rx1 = Math.min(N, Math.ceil((i1 * D + 0.8) * K) + 1), ry1 = Math.min(N, Math.ceil((j1 * D + 0.8) * K) + 1);
    const W = rx1 - rx0, Hh = ry1 - ry0;
    const px = LM.pixels({ x0: rx0, y0: ry0, x1: rx1, y1: ry1 });
    const at = (x, y) => {   // bilinear R channel, 0..1, then the shader's smoothstep
      const fx = Math.min(W - 1.001, Math.max(0, x * K - 0.5 - rx0)), fy = Math.min(Hh - 1.001, Math.max(0, y * K - 0.5 - ry0));
      const ix = fx | 0, iy = fy | 0, ux = fx - ix, uy = fy - iy, i = (iy * W + ix) * 4;
      const v = (px[i] * (1 - ux) + px[i + 4] * ux) * (1 - uy) + (px[i + W * 4] * (1 - ux) + px[i + W * 4 + 4] * ux) * uy;
      return smooth(0.3, 0.7, v / 255);
    };
    const r = 0.42, r2 = 0.6;
    for (let j = j0; j <= j1; j++) {
      const y = j * D;
      for (let i = i0; i <= i1; i++) {
        const x = i * D, k = j * GV + i;
        const soft = (at(x, y) * 2 + at(x + r, y + r) + at(x - r, y + r) + at(x + r, y - r) + at(x - r, y - r) +
          at(x + r2, y) + at(x - r2, y) + at(x, y + r2) + at(x, y - r2)) / 10;
        const tx = ((x - 12) % 24 + 24) % 24 - 12, e = Math.min(x, F - x, y, F - y);
        const tram = (1 - smooth(0.12, 0.3, Math.abs(Math.abs(tx) - 0.9))) * smooth(6, 9, e) * U.uTram.value;
        const t = H * (1 - 0.75 * tram) * smooth(1.2, 2.8, e), l = smooth(0.1, 0.9, soft);
        top.array[k] = t; lay.array[k] = l;
        const h = t + (0.1 - t) * l;
        P.array[k * 3 + 1] = h; hg[k] = h;
        // near the edge of a lay, slide the vertex to just inside or just
        // outside the outline, so walls are sheer and follow the curve
        // instead of stepping along the grid
        let sx = 0, sy = 0;
        if (soft > 0.01 && soft < 0.99) {
          let gx = 0, gy = 0;
          for (let a = 0; a < 8; a++) { const c = COS8[a], s = COS8[(a + 6) % 8], v = at(x + c * r, y + s * r) + at(x + c * r2, y + s * r2); gx += c * v; gy += s * v; }
          const gl = Math.hypot(gx, gy);
          if (gl > 0.05) {
            gx /= gl; gy /= gl;
            const inside = at(x, y) > 0.5, dir = inside ? -1 : 1;   // walk toward the outline
            let a = 0, b = REACH;
            if ((at(x + gx * dir * b, y + gy * dir * b) > 0.5) !== inside) {
              for (let n = 0; n < 6; n++) { const m = (a + b) / 2; if ((at(x + gx * dir * m, y + gy * dir * m) > 0.5) === inside) a = m; else b = m; }
              const go = dir * (a - 0.06); sx = gx * go; sy = gy * go;
              lay.array[k] = inside ? 1 : 0;
            }
          }
        }
        P.array[k * 3] = x - F / 2 + sx; P.array[k * 3 + 2] = y - F / 2 + sy;
      }
    }
    // normals from central differences on the grid
    const na = Nm.array;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const k = j * GV + i;
        const hx = hg[j * GV + Math.min(GN, i + 1)] - hg[j * GV + Math.max(0, i - 1)];
        const hz = hg[Math.min(GN, j + 1) * GV + i] - hg[Math.max(0, j - 1) * GV + i];
        const nx = -hx, ny = 2 * D, nz = -hz, l = Math.hypot(nx, ny, nz);
        na[k * 3] = nx / l; na[k * 3 + 1] = ny / l; na[k * 3 + 2] = nz / l;
      }
    }
    const whole = i0 === 0 && j0 === 0 && i1 === GN && j1 === GN;
    [[P, 3], [Nm, 3], [top, 1], [lay, 1]].forEach(([attr, n]) => {
      attr.clearUpdateRanges();
      if (!whole) attr.addUpdateRange(j0 * GV * n, (j1 - j0 + 1) * GV * n);
      attr.needsUpdate = true;
    });
    view.shadowDirty = true;
  }
  // everything again: a new crop, or the view has just opened
  function rebuild() {
    const all = { x0: 0, y0: 0, x1: CC.laymap.SIZE, y1: CC.laymap.SIZE };
    texture.needsUpdate = true;
    bake(0, 0, CC.FIELD, CC.FIELD);
    copy = new Uint32Array(CC.laymap.pixels(all).slice().buffer);
    CC.laymap.take('3d');   // from here on, only changes
  }
  // Height of the visible surface at a field point (bilinear on the grid).
  function heightAt(x, z) {
    const D = CC.FIELD / GN;
    if (x < 0 || z < 0 || x > CC.FIELD || z > CC.FIELD) return 0;
    const fx = Math.min(GN - 1e-3, x / D), fz = Math.min(GN - 1e-3, z / D), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j;
    const h = heights, k = j * GV + i;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + GV] * (1 - u) + h[k + GV + 1] * u) * v;
  }

  /* Keep the 3D field in step with the lay map while drawing. Small changes
     (a shape being dragged) arrive as a dirty rectangle; a whole-map rebuild
     (after each committed change) is diffed against our copy, so only what
     really changed is re-uploaded and re-shaped. */
  function syncLay() {
    const LM = CC.laymap, N = LM.SIZE;
    let d = LM.take('3d');
    if (!d) return;
    if ((d.x1 - d.x0) * (d.y1 - d.y0) > N * N * 0.5) {
      const now = new Uint32Array(LM.pixels({ x0: 0, y0: 0, x1: N, y1: N }).slice().buffer), old = copy;
      let x0 = N, y0 = N, x1 = -1, y1 = -1;
      for (let y = 0; y < N; y++) {
        const row = y * N;
        for (let x = 0; x < N; x++) {
          if (now[row + x] !== old[row + x]) {
            if (x < x0) x0 = x; if (x > x1) x1 = x;
            if (y < y0) y0 = y; y1 = y;
          }
        }
      }
      copy = now;
      if (x1 < 0) return;
      d = { x0, y0, x1: x1 + 1, y1: y1 + 1 };
    } else {
      // keep our copy current for the next diff
      const sub = new Uint32Array(LM.pixels(d).slice().buffer), w = d.x1 - d.x0;
      for (let y = d.y0; y < d.y1; y++) copy.set(sub.subarray((y - d.y0) * w, (y - d.y0 + 1) * w), y * N + d.x0);
    }
    upload(d);
    const K = N / CC.FIELD;
    bake(d.x0 / K, d.y0 / K, d.x1 / K, d.y1 / K);
  }
  function upload(d) {
    const props = view.renderer.properties.get(texture), handle = props && props.__webglTexture;
    if (!handle) { texture.needsUpdate = true; return; }
    const gl = view.renderer.getContext();
    view.renderer.state.bindTexture(gl.TEXTURE_2D, handle);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, d.x0, d.y0, d.x1 - d.x0, d.y1 - d.y0, gl.RGBA, gl.UNSIGNED_BYTE, CC.laymap.pixels(d));
  }

  return { rebuild, sync: syncLay, heightAt };
}
