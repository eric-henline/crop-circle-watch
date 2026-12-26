/* leaves.js: the materials of trees and hedges. They sway in the same gusts
   that cross the crop: the top moves downwind most, the base stays put, and
   each one flutters a little. */
import * as THREE from './three.js';
import { splice, after, SHADOW_MASK, WIND_READ } from './glsl.js';
import { leafTexture } from './foliage.js';
const CC = window.CC;

const SWAY_V = 'varying vec3 vLW; uniform float uTime, uGust, uField; uniform vec2 uWind;\n' + WIND_READ;
const SWAY = /* glsl */`
  vec3 base0 = (modelMatrix*instanceMatrix*vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 w0 = (modelMatrix*instanceMatrix*vec4(transformed, 1.0)).xyz;
  float g0 = textureLod(uWindMap, base0.xz/uField, 0.0).b*uGust;   // the gust only: a tree is too heavy for the puffs
  float hk = clamp(w0.y/9.0, 0.0, 1.0); hk *= hk;
  float fl = sin(uTime*(1.1 + 0.4*fract(base0.x*0.37)) + base0.z*0.21)*(0.12 + 0.5*g0)*uGust;
  vec2 sway = uWind*((0.15 + 1.1*g0)*uGust + fl*0.4) + vec2(-uWind.y, uWind.x)*fl*0.25;
  sway += vec2(sin(uTime*8.0 + w0.x*2.3 + w0.y*3.1), cos(uTime*7.1 + w0.z*2.7))*(0.012 + 0.05*g0);   // leaves tremble
  // move in world space, then back into the instance's frame
  mat3 toLocal = inverse(mat3(modelMatrix*instanceMatrix));
  transformed += toLocal*vec3(sway.x, -0.08*length(sway), sway.y)*hk*0.9*W_trees;
  vLW = w0;   // the leaf pattern rides with the leaves
`;
// vLW: the leaf's place in the world, before it sways
const LEAF_F = 'varying vec3 vLW;\n' + CC.glsl.noise;

const CARD_F = 'varying vec3 vLW; uniform vec3 uSunDir, uSunCol; uniform float uNight;';
// mip-mapping thins the leaves out with distance; give the cover back
const CARD_ALPHA = /* glsl */`
  vec2 lt = vMapUv*256.0; float mip = max(0.0, 0.5*log2(max(dot(dFdx(lt), dFdx(lt)), dot(dFdy(lt), dFdy(lt)))));
  diffuseColor.a *= 1.0 + mip*0.28;
  #include <alphatest_fragment>
`;
const CARD_GLOW = /* glsl */`
  // sunlight through the leaves: yellower than off them, strongest looking toward the sun
  float thr = max(dot(normalize(vLW - cameraPosition), uSunDir), 0.0);
  totalEmissiveRadiance += mix(0.12, 1.0, getShadowMask())*diffuseColor.rgb*vec3(1.25, 1.15, 0.55)*uSunCol*(0.07 + 0.36*thr*thr*thr)*(1.0 - uNight);
  // light that has bounced from leaf to leaf: the shaded side is deep green, never black
  totalEmissiveRadiance += diffuseColor.rgb*vec3(0.95, 1.05, 0.7)*uSunCol*0.055*(1.0 - uNight);
`;
const CORE_COLOR = /* glsl */`
  float lf = noise(vLW.xz*1.9 + vLW.y*1.3)*0.6 + noise(vLW.xy*4.7 + vLW.z)*0.4;
  diffuseColor.rgb *= (0.62 + 0.62*lf)*0.80;   // the core is only the dark behind the leaves
`;
const FAR_COLOR = 'diffuseColor.rgb *= 0.55 + 0.9*(noise(vLW.xz*0.9 + vLW.y*0.7)*0.6 + noise(vLW.xy*1.9 + vLW.z*0.4)*0.4);';
const BARK_COLOR = 'diffuseColor.rgb *= 0.55 + 0.9*noise(vec2(atan(vNormal.x, vNormal.z)*6.0, vLW.y*1.6));';

export function createLeafMaterials(U) {
  const make = (options, vertex, fragment) => {
    const material = new THREE.MeshStandardMaterial({ roughness: 1, ...options });
    material.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = splice(sh.vertexShader, vertex);
      sh.fragmentShader = splice(sh.fragmentShader, fragment);
    };
    material.customProgramCacheKey = () => JSON.stringify(fragment);
    return material;
  };
  const swaying = { ...after('common', SWAY_V), ...after('begin_vertex', SWAY) };
  const still = { ...after('common', 'varying vec3 vLW;'), ...after('begin_vertex', 'vLW = (modelMatrix*instanceMatrix*vec4(transformed, 1.0)).xyz;') };
  const tinted = (colour) => ({ ...after('common', LEAF_F), ...after('color_fragment', colour) });
  return {
    // the dark mass behind the leaves
    core: make({ roughness: 0.95, vertexColors: true }, swaying, tinted(CORE_COLOR)),
    cards: make({ map: leafTexture(), alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true, alphaToCoverage: true }, swaying, {
      ...after('common', CARD_F), ...SHADOW_MASK,
      // a leaf facing away is as bright as one facing us: keep the crown's own normal
      '#include <normal_fragment_begin>': 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;',
      '#include <alphatest_fragment>': CARD_ALPHA, ...after('emissivemap_fragment', CARD_GLOW) }),
    bark: make({ color: 0x4a3f33 }, swaying, tinted(BARK_COLOR)),
    far: make({ vertexColors: true }, still, tinted(FAR_COLOR)),
  };
}
