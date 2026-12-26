/* land.js: the farmland around the field, a patchwork rising into low downs. */
import * as THREE from './three.js';
import { smooth } from './settings.js';
import { splice, after, DIFFUSE, CLOUD_MAP } from './glsl.js';
const CC = window.CC;

// the fields around are flat; past them the land rises into low chalk downs
export const hill = (x, z) => {
  const dx = x - CC.FIELD / 2, dz = z - CC.FIELD / 2, r = Math.hypot(dx, dz), a = Math.atan2(dz, dx);
  const up = smooth(530, 1150, r);
  return up * (34 + 17 * Math.sin(a * 2 + 0.7) + 11 * Math.sin(a * 5 + 2.1) + 6 * Math.sin(a * 11 + r * 0.004) + 7 * Math.sin(x * 0.0071 + 1.3) * Math.sin(z * 0.0083));
};

const LAND_F = /* glsl */`
  varying vec2 vW2; uniform float uField, uTime, uCover, uNight; uniform vec2 uWind; uniform vec3 uSunDir;
  ${CC.glsl.noise}
  ${CLOUD_MAP}
  ${CC.glsl.land}
`;
const LAND_COLOR = /* glsl */`
  // the same fields as the 2D view: rows, headlands, tramlines, bales, sheep
  vec2 tile = floor(vW2/uField);
  float fpx = max(length(fwidth(vW2)), 0.01);
  vec3 c = neighbour(vW2, tile, fpx, 0.0);
  vec2 lp = vW2 - tile*uField; float eg = min(min(lp.x, uField - lp.x), min(lp.y, uField - lp.y));
  float margin = 1.0 - smoothstep(4.5, 6.0, eg + (noise(vW2*0.7) - 0.5)*1.5);
  c = mix(c, mix(vec3(0.30,0.40,0.15), vec3(0.45,0.52,0.22), noise(vW2*0.6)), margin);
  float cl = 1.0 - cloudOver(vW2, uSunDir, uWind, uTime, uCover)*0.5*(1.0 - uNight);
  vec4 diffuseColor = vec4(pow(c, vec3(2.2))*cl, 1.0);
`;

export function createLand(view) {
  const material = new THREE.MeshStandardMaterial({ roughness: 1 });
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, view.U);
    sh.vertexShader = splice(sh.vertexShader, { ...after('common', 'varying vec2 vW2;'), ...after('begin_vertex', 'vW2 = (modelMatrix*vec4(position, 1.0)).xz;') });
    sh.fragmentShader = splice(sh.fragmentShader, { ...after('common', LAND_F), [DIFFUSE]: LAND_COLOR });
  };
  const half = CC.FIELD / 2, geometry = new THREE.PlaneGeometry(CC.FIELD * 15, CC.FIELD * 15, 100, 100).rotateX(-Math.PI / 2);
  const P = geometry.attributes.position;
  for (let i = 0; i < P.count; i++) P.setY(i, hill(P.getX(i) + half, P.getZ(i) + half));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(half, -0.05, half);
  mesh.receiveShadow = true;
  view.scene.add(mesh);
}
