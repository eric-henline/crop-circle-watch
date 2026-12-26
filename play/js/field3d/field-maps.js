/* field-maps.js: the wind and the cloud shadows over the whole field, worked
   out once a frame into two small maps that every plant and tree reads. */
import { createPass, floatTarget } from './pass.js';
import { CLOUD_MAP } from './glsl.js';
const CC = window.CC;

const HEAD = `
  varying vec2 vUv; uniform float uField, uTime, uGust, uCover, uNight; uniform vec2 uWind; uniform vec3 uSunDir;
  ${CC.glsl.noise}`;
// r: how far the crop bends, g: the puffs alone, b: the gust, a: sideways push
const WIND_F = HEAD + CC.glsl.wind + `
  void main(){
    vec2 w = vUv*uField, a = vec2(dot(w, uWind), dot(w, vec2(-uWind.y, uWind.x)));
    float slope, bend = windAt(a.x, a.y, uTime, slope);
    gl_FragColor = vec4(bend, slope, gustField(a.x, a.y, uTime), gustSide*W_gustPush*uGust);
  }`;
// r: 1 in full sun, 0.5 under the heart of a cloud
const SHADE_F = HEAD + CLOUD_MAP + `
  void main(){ gl_FragColor = vec4(1.0 - cloudOver(vUv*uField, uSunDir, uWind, uTime, uCover)*0.5*(1.0 - uNight)); }`;

export function createFieldMaps(uniforms) {
  const wind = floatTarget(512, 512), shade = floatTarget(128, 128);   // clouds are far broader than puffs of wind
  uniforms.uWindMap.value = wind.texture; uniforms.uShadeMap.value = shade.texture;
  const windPass = createPass({ uniforms, fragmentShader: WIND_F }), shadePass = createPass({ uniforms, fragmentShader: SHADE_F });
  return { paint(renderer) { windPass.render(renderer, wind); shadePass.render(renderer, shade); } };
}
