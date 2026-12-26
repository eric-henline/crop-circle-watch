/* glsl.js: shader code shared by the 3D materials, and the tools to add it to
   three's own materials. The noise, the wind and the farmland come from
   js/glsl/, so the top view and this one agree. */
const CC = window.CC;

/* Swap pieces of a three.js shader: splice(code, { 'text to find': 'its replacement' }).
   A piece that is missing is an error, not a silent no-op: that is how an
   update of three.js would otherwise break the look without a word. */
export function splice(code, swaps) {
  for (const [find, replacement] of Object.entries(swaps)) {
    if (!code.includes(find)) throw new Error('Shader piece not found: ' + find);
    code = code.replace(find, () => replacement);
  }
  return code;
}
// add code after one of three's #include lines
export const after = (chunk, code) => ({ ['#include <' + chunk + '>']: '#include <' + chunk + '>\n' + code });
export const DIFFUSE = 'vec4 diffuseColor = vec4( diffuse, opacity );';
// lets a fragment shader ask how much sun reaches it: getShadowMask()
export const SHADOW_MASK = after('shadowmap_pars_fragment', '#include <shadowmask_pars_fragment>');

export const FULLSCREEN_V = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

// The wind is worked out once a frame into a map of the field (field-maps.js:
// bend, puffs, gust, sideways push), with a second for cloud shadows, and everything that moves reads it there.
export const WIND_READ = CC.glsl.windNumbers + `
  uniform sampler2D uWindMap, uShadeMap; float windSide;
  float shadeHere(vec2 w){ return textureLod(uShadeMap, w/uField, 0.0).r; }   // the sun getting past the clouds
  float windHere(vec2 w, out float slope){ vec4 s = textureLod(uWindMap, w/uField, 0.0); slope = s.g; windSide = s.a; return s.r; }
`;

// Where the clouds are, seen from above: 0 clear, 1 the heart of a cloud.
// The sky and the shadows on the ground both read it, so they agree.
export const CLOUD_MAP = `
  float cloudHeap(vec2 q){
    q += (vec2(noise(q*0.0011 + 5.0), noise(q*0.0011 + 9.0)) - 0.5)*500.0;
    return noise(q*0.00072 + 3.3)*0.64 + noise(q*0.0019 + 1.7)*0.31 + noise(q*0.0047)*0.05; }
  float cloudOver(vec2 w, vec3 sun, vec2 wind, float t, float cover){   // 1 = full shade at ground point w
    vec2 q = w + sun.xz/max(sun.y, 0.16)*1150.0 - wind*t*11.0;
    return smoothstep(0.02, 0.13, cloudHeap(q) - (1.0 - cover)); }
`;

// what the field and its stalks both need to know about a spot
export const FIELD_HEAD = /* glsl */`
  uniform sampler2D uLay; uniform float uField, uHeight, uNearR, uTime, uGust, uSpacing, uTram;
  uniform vec2 uFocus, uWind; uniform vec3 uSunDir; uniform float uNight, uCover;
  ${CC.glsl.noise}
  float laidAt(vec2 w){ return smoothstep(0.3, 0.7, textureLod(uLay, w/uField, 0.0).r); }
  float lapAt(vec2 w){ return smoothstep(0.55, 1.0, (1.0 - textureLod(uLay, w/uField, 0.0).r)*8.2); }   // 1 where a ring of the lay laps the next (laymap.js)
  vec2 dirAt(vec2 w){ vec2 d = textureLod(uLay, w/uField, 0.0).gb*2.0 - 1.0; float l = length(d); return l > 0.05 ? d/l : vec2(1.0, 0.0); }
  // noise smeared along the lay: streaks that follow curved swirls
  float lic3(vec2 p, vec2 d, float f, float len){ float s = 0.0;
    for (int k = -3; k <= 3; k++) s += noise((p + d*(float(k)*len))*f);
    return clamp((s/7.0 - 0.5)*2.4 + 0.5, 0.0, 1.0); }
  float edgeD(vec2 w){ return min(min(w.x, uField - w.x), min(w.y, uField - w.y)); }
  float tram(vec2 w){ float tx = mod(w.x - 12.0, 24.0) - 12.0;
    return (1.0 - smoothstep(0.12, 0.3, abs(abs(tx) - 0.9))) * smoothstep(6.0, 9.0, edgeD(w)) * uTram; }
`;
