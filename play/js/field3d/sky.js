/* sky.js: the dome overhead and the clouds in it.

   Fair-weather cumulus: flat bases at 900 m, heaped tops, ray-marched with
   light carried through them from the sun. Too dear to draw every frame, so
   it is painted into a map of the sky (azimuth across, sqrt of height up) a
   strip per frame, and the sky fades from one finished map to the next. */
import * as THREE from './three.js';
import { SMALL, random } from './settings.js';
import { CLOUD_MAP } from './glsl.js';
import { createPass, floatTarget } from './pass.js';
const CC = window.CC;

const MAP = SMALL ? { w: 1536, h: 448, strips: 64, steps: '80.0', fine: '54.0' }
  : { w: 3072, h: 768, strips: 128, steps: '130.0', fine: '34.0' };
const SKY_IN_VIEW = 0.40;   // the camera pitch above which only ground is seen

const CLOUD_F = /* glsl */`
  precision highp float; precision highp sampler3D;
  varying vec2 vUv;
  uniform vec3 uSunDir, uZenith, uHorizon, uSunCol; uniform float uNight, uBake, uCover; uniform vec2 uWind;
  uniform sampler3D uPuff;
  ${CC.glsl.noise}
  ${CLOUD_MAP}
  // r: billows (rounded cells), g: soft noise. The billows are what gives a
  // cumulus its cauliflower head; ordinary noise only ever makes smoke.
  float billow(vec3 q, float lod){
    float e = textureLod(uPuff, q*0.00052, lod).r*0.55 + textureLod(uPuff, q*0.00135 + 0.31, lod).r*0.30;
    return e; }
  float dens(vec3 p, bool fine){
    float h = (p.y - 900.0)/1150.0;
    if (h <= 0.0 || h >= 1.0) return 0.0;
    vec3 q = p; q.xz -= uWind*uBake*11.0;
    float heap = (cloudHeap(q.xz) - (1.0 - uCover))*3.6;
    // each cloud rises as high as it is thick, on a flat base
    float d = heap - h*h*1.25 - h*0.18;
    d = min(d, h*9.0);
    if (d < -0.02) return 0.0;
    q.y -= uBake*1.5; q.xz += uWind*h*140.0;   // tops lean downwind and boil slowly
    float e = billow(q, 0.0);
    if (fine) { float w = textureLod(uPuff, q*0.0036 + 0.7, 0.0).r*0.7 + textureLod(uPuff, q*0.0091 + 0.2, 0.0).r*0.3; e += mix(1.0 - w, w, clamp(h*6.0, 0.0, 1.0))*0.15; } else e += 0.12;
    d -= (1.0 - e)*mix(0.42, 0.78, clamp(h*2.5, 0.0, 1.0)) - 0.12;
    return clamp(d*(2.5 + 3.0*h), 0.0, 1.0); }
  float hg(float mu, float g){ float g2 = g*g; return (1.0 - g2)/pow(1.0 + g2 - 2.0*g*mu, 1.5); }
  void main(){
    float dy = vUv.y*vUv.y, az = (vUv.x - 0.5)*6.28318, c = sqrt(max(0.0, 1.0 - dy*dy));
    vec3 d = vec3(cos(az)*c, dy, sin(az)*c);
    gl_FragColor = vec4(0.0);
    if (dy < 0.022) return;
    float t0 = 900.0/dy, t1 = min(2050.0/dy, t0 + 6500.0), st = FINE;
    float t = t0 + st*hash(gl_FragCoord.xy + 3.1)*0.6, big = 1.0, T = 1.0, mu = dot(d, uSunDir), tSum = 0.0, wSum = 0.0001;
    float ph = mix(hg(mu, 0.55), hg(mu, -0.2), 0.55);
    vec3 sum = vec3(0.0), sun = uSunCol*(1.0 - 0.55*uNight);
    float grey = dot(uZenith, vec3(0.3, 0.5, 0.2)), g2 = dot(uHorizon, vec3(0.3, 0.5, 0.2));
    // sky light on the cloud is greyer than the sky itself, or shade reads as holes
    vec3 top = mix(vec3(mix(grey, g2, 0.6)), mix(uZenith, uHorizon, 0.6), 0.55)*0.95, low = mix(vec3(g2), uHorizon, 0.45)*0.50;
    for (float i = 0.0; i < STEPS; i++) {
      if (t > t1) break;
      vec3 p = d*t; float a = big > 0.5 ? dens(p, false) : dens(p, true);
      if (a > 0.004 && big > 0.5) { t -= st*4.0; big = 0.0; continue; }   // struck a cloud: back up and go finely
      if (a <= 0.004) big = min(1.0, big + 0.11);
      if (a > 0.004) { big = 0.0;
        float tau = 0.0, sd = 22.0, sp = 14.0;
        for (int k = 0; k < 6; k++) { tau += dens(p + uSunDir*sp, k < 2)*sd; sp += sd; sd *= 1.75; }
        // light that has scattered once, a few times, many times
        float L = exp(-tau*0.022)*ph + 0.55*exp(-tau*0.0075)*mix(1.0, ph, 0.4) + 0.26*exp(-tau*0.0022);
        L *= 1.0 - 0.45*exp(-(a*60.0 + tau)*0.05);   // thin edges have little to scatter with
        float h = clamp((p.y - 900.0)/800.0, 0.0, 1.0);
        vec3 col = sun*L*0.78 + mix(low, top, sqrt(h));
        float k2 = 1.0 - exp(-a*st*0.022);
        sum += T*k2*col; tSum += T*k2*t; wSum += T*k2; T *= 1.0 - k2;
        if (T < 0.015) break;
      }
      t += st*(big > 0.5 ? 4.0 : 1.0); }
    float A = 1.0 - T, far = 1.0 - exp(-(tSum/wSum)/15000.0), edge = smoothstep(0.022, 0.08, dy);
    sum = mix(sum, uHorizon*A, far);   // haze
    gl_FragColor = vec4(sum, A)*edge;
  }`;

// The dome: a gradient, a glow around the sun, thin high cirrus drawn as
// stretched noise far overhead, and the cumulus from the map.
const DOME_V = `varying vec3 vDir;
  void main(){ vDir = normalize(position); vec4 p = projectionMatrix*modelViewMatrix*vec4(position, 1.0); gl_Position = p.xyww; }`;
const DOME_F = /* glsl */`varying vec3 vDir;
  uniform vec3 uSunDir, uZenith, uHorizon, uSunCol; uniform float uNight, uTime, uCloudK; uniform vec2 uWind;
  uniform sampler2D uCloudA, uCloudB; uniform vec2 uAge;
  // a small blur: the map is coarser than the screen, and its cells must not show
  vec4 soft(sampler2D m, vec2 u){ vec2 e = 0.6/vec2(textureSize(m, 0));
    return texture2D(m, u)*0.32 + 0.17*(texture2D(m, u + vec2(e.x, e.y*0.5)) + texture2D(m, u + vec2(-e.x, -e.y*0.5)) + texture2D(m, u + vec2(-e.x*0.5, e.y)) + texture2D(m, u + vec2(e.x*0.5, -e.y))); }
  // where the cloud now in direction d stood when the map was painted
  vec2 cloudUV(vec3 d, float age){ vec3 e = vec3(d.x, 0.0, d.z)*(1200.0/max(d.y, 0.01)) - vec3(uWind.x, 0.0, uWind.y)*11.0*age; e.y = 1200.0; e = normalize(e); return vec2(atan(e.z, e.x)/6.28318 + 0.5, sqrt(e.y)); }
  ${CC.glsl.noise}
  void main(){
    vec3 d = normalize(vDir);
    float h = max(d.y, 0.0);
    // gradient: pale and warm at the horizon, deeper overhead
    vec3 col = mix(uHorizon, uZenith, pow(h, 0.52));
    float mu = max(dot(d, uSunDir), 0.0);
    col += uSunCol*(pow(mu, 8.0)*0.25 + pow(mu, 900.0)*6.0)*(1.0 - uNight);
    // cirrus: a plane 3 km up, streaked along the wind
    if (d.y > 0.02) {
      vec2 uv = d.xz/d.y*0.9;
      vec2 w = uWind, n = vec2(-w.y, w.x);
      vec2 q = vec2(dot(uv, w), dot(uv, n)) + vec2(uTime*0.004, 0.0);
      float c = fbm5(vec2(q.x*0.55, q.y*2.6));
      c = smoothstep(0.52, 0.85, c + 0.18*fbm3(q*1.7 + 5.0) - 0.09);
      float hook = fbm3(vec2(q.x*1.9, q.y*7.0) + 11.0);
      c *= 0.55 + 0.6*hook;
      c *= smoothstep(0.02, 0.25, d.y);           // thin out toward the horizon
      vec3 cloud = mix(vec3(1.0), uSunCol*1.15 + 0.2, 0.35 + 0.4*(1.0 - smoothstep(0.0, 0.35, uSunDir.y)));
      cloud = mix(cloud, uHorizon*0.6, uNight*0.8);
      col = mix(col, cloud, c*0.32);
    }
    // cumulus, from the map CLOUD_F paints
    if (d.y > 0.0) {
      vec4 cu = mix(soft(uCloudA, cloudUV(d, uAge.x)), soft(uCloudB, cloudUV(d, uAge.y)), uCloudK);
      col = col*(1.0 - cu.a) + cu.rgb;
    }
    // below the horizon (hidden by land; matches the fog)
    col = d.y < 0.0 ? uHorizon : col;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// Billows: distance to the nearest of a scatter of points, wrapped so it tiles
function puffTexture() {
  const N = 64, C = 7, R = random(5), pt = Array.from({ length: C * C * C }, () => [R(), R(), R()]), data = new Uint8Array(N * N * N);
  let o = 0;
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const px = x / N * C, py = y / N * C, pz = z / N * C, ix = px | 0, iy = py | 0, iz = pz | 0;
    let best = 9;
    for (let c = -1; c < 2; c++) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
      const q = pt[((iz + c + C) % C) * C * C + ((iy + b + C) % C) * C + (ix + a + C) % C];
      const dx = ix + a + q[0] - px, dy = iy + b + q[1] - py, dz = iz + c + q[2] - pz, d = dx * dx + dy * dy + dz * dz;
      if (d < best) best = d;
    }
    data[o++] = 255 * Math.max(0, 1 - best * 1.05);
  }
  const t = new THREE.Data3DTexture(data, N, N, N);
  t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

export function createSky(view) {
  const U = view.U, renderer = view.renderer;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1500, 48, 24),
    new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: DOME_V, fragmentShader: DOME_F }));
  dome.frustumCulled = false; dome.renderOrder = -1;
  view.scene.add(dome);

  const pass = createPass({ uniforms: Object.assign({ uPuff: { value: puffTexture() } }, U), fragmentShader: CLOUD_F, defines: { STEPS: MAP.steps, FINE: MAP.fine } });
  // three maps in turn: fading out, fading in, being painted
  const maps = [0, 1, 2].map(() => ({ target: floatTarget(MAP.w, MAP.h, { wrapS: THREE.RepeatWrapping }), at: 0 }));
  let strip = 0, fresh = false;

  function paint(strips) {
    const { target } = maps[2], w = MAP.w / MAP.strips;
    if (strip === 0) maps[2].at = U.uBake.value = U.uTime.value;   // the whole map is painted as of one moment
    target.scissorTest = true; target.scissor.set(strip * w, 0, w * strips, MAP.h);
    pass.render(renderer, target);
    strip += strips;
    if (strip >= MAP.strips) { strip = 0; maps.push(maps.shift()); }
  }

  return {
    mapWidth: MAP.w,
    repaint() { fresh = false; strip = 0; },
    step() {
      // some days are cloudier than others, and it builds up through the afternoon
      const { day, hour } = CC.settings, n = Math.sin(Math.floor(day) * 78.233) * 43758.5453;
      U.uCover.value = 0.33 + 0.12 * (n - Math.floor(n)) + 0.04 * Math.max(0, Math.sin((hour - 8) / 12 * Math.PI));
      if (view.orbit.pitch > SKY_IN_VIEW) fresh = false;
      else if (!fresh) { strip = 0; paint(MAP.strips); paint(MAP.strips); fresh = true; }
      else paint(1);
      U.uCloudA.value = maps[0].target.texture; U.uCloudB.value = maps[1].target.texture;
      U.uCloudK.value = strip / MAP.strips;
      U.uAge.value.set(U.uTime.value - maps[0].at, U.uTime.value - maps[1].at);
    },
  };
}
