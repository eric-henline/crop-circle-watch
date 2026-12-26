/* pass.js: a shader painted into a texture, for things worked out once and
   read many times (the wind map, the clouds). */
import * as THREE from './three.js';
import { FULLSCREEN_V } from './glsl.js';

export const floatTarget = (w, h, options) => new THREE.WebGLRenderTarget(w, h,
  { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...options });

export function createPass({ uniforms, fragmentShader, defines }) {
  const material = new THREE.ShaderMaterial({ uniforms, defines, vertexShader: FULLSCREEN_V, fragmentShader,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending, fog: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material); quad.frustumCulled = false;
  const scene = new THREE.Scene(), camera = new THREE.Camera(); scene.add(quad);
  return {
    render(renderer, target) {
      const clear = renderer.autoClear, shadows = renderer.shadowMap.needsUpdate;
      renderer.autoClear = false; renderer.shadowMap.needsUpdate = false;   // leave a waiting shadow update for the real frame
      renderer.setRenderTarget(target); renderer.render(scene, camera); renderer.setRenderTarget(null);
      renderer.autoClear = clear; renderer.shadowMap.needsUpdate = shadows;
    },
  };
}
