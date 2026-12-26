/* crop-material.js: three's standard material with the crop's own shape and
   colour, and the depth material that casts its shadow in the same shape. */
import * as THREE from './three.js';
import { splice, after, DIFFUSE, SHADOW_MASK, FIELD_HEAD, WIND_READ } from './glsl.js';

export function cropMaterials(uniforms, options, glsl) {
  const pose = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = splice(sh.vertexShader, { ...after('common', FIELD_HEAD + WIND_READ + glsl.head), '#include <begin_vertex>': glsl.begin });
  };
  const lit = new THREE.MeshStandardMaterial({ metalness: 0, ...options });
  lit.defines = { ...lit.defines, ...options.defines, LIT: 1 };   // so shared vertex code can tell the picture from the shadow
  lit.onBeforeCompile = (sh) => {
    pose(sh);
    sh.vertexShader = splice(sh.vertexShader, { '#include <beginnormal_vertex>': glsl.normal });
    sh.fragmentShader = splice(sh.fragmentShader, { ...after('common', glsl.fragmentHead), ...SHADOW_MASK,
      [DIFFUSE]: glsl.colour, ...after('emissivemap_fragment', glsl.glow) });
  };
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: options.side ?? THREE.FrontSide });
  depth.onBeforeCompile = pose;
  lit.customProgramCacheKey = depth.customProgramCacheKey = () => glsl.begin + Object.keys(options.defines ?? {});   // three.js would otherwise take every crop material for the same one
  return { lit, depth };
}
