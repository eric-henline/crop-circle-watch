/* reveal3d.js: the Reveal, in 3D (three.js r187, vendored in lab/vendor).

   Loaded as a module, but three.js itself is only fetched the first time
   Reveal is pressed, so drawing never pays for it.

   How it stays fast (the field is 240 m across; real wheat is ~450 stalks/m2):
   - Far: the whole field is one displaced height map. The lay map sets its
     height: standing crop at full height, laid crop 10 cm off the ground,
     tramlines pressed in. Its walls are real geometry, so they cast real
     shadows, and its shader paints canopy, gusts, and laid crop streaked
     along the push direction with a sheen that turns with the view.
   - Near: real stalks only within a radius of where the camera looks.
     They sit on a world-fixed jittered lattice (positions and colours come
     from a hash of the lattice cell), ordered by distance from the centre,
     so shrinking the radius is just drawing fewer instances, and moving
     the centre never makes stalks swim. Inside that radius the height map
     drops to the soil so the stalks show; past it the height map takes over.
   - From high up there are no stalks at all.
   - A frame-time governor trades pixel ratio and stalk radius for speed.

   Everything else comes from the 2D game: the lay map, crop colours, the
   sun (sun.js) and the wind shader (renderer.js), so both views agree. */
const CC = window.CC;
const R3 = CC.reveal3d = { active: false, loading: false };
let THREE = null, S = null;

const VENDOR = new URL('../lab/vendor/three/three.module.js', import.meta.url).href;

/* ---- shader pieces ------------------------------------------------- */
const HEAD = () => /* glsl */`
  uniform sampler2D uLay; uniform float uField, uHeight, uNearR, uTime, uGust, uSpacing, uTram;
  uniform vec2 uFocus, uWind;
  ${CC.renderer.GLSL_BASE}
  float laidAt(vec2 w){ return smoothstep(0.3, 0.7, textureLod(uLay, w/uField, 0.0).r); }
  vec2 dirAt(vec2 w){ vec2 d = textureLod(uLay, w/uField, 0.0).gb*2.0 - 1.0; float l = length(d); return l > 0.05 ? d/l : vec2(1.0, 0.0); }
  // noise smeared along the lay: streaks that follow curved swirls
  float lic3(vec2 p, vec2 d, float f, float len){ float s = 0.0;
    for (int k = -3; k <= 3; k++) s += noise((p + d*(float(k)*len))*f);
    return clamp((s/7.0 - 0.5)*2.4 + 0.5, 0.0, 1.0); }
  float edgeD(vec2 w){ return min(min(w.x, uField - w.x), min(w.y, uField - w.y)); }
  float tram(vec2 w){ float tx = mod(w.x - 12.0, 24.0) - 12.0;
    return (1.0 - smoothstep(0.12, 0.3, abs(abs(tx) - 0.9))) * smoothstep(6.0, 9.0, edgeD(w)) * uTram; }
`;

// height map: vertex. Heights and normals are baked on the CPU per reveal
// (bakeField); the shader only lowers the standing crop inside the near
// radius, and does the smooth per-area work (gusts, broad colour) per
// vertex rather than per pixel.
const FIELD_V = /* glsl */`
  attribute float aTop; attribute float aLaid;
  varying vec2 vW; varying float vSteep; varying float vHole; varying float vGust; varying float vSlope; varying float vBig; varying float vY;
  float holeAt(vec2 w){ return uNearR > 0.0 ? smoothstep(uNearR*0.72, uNearR, distance(w, uFocus)) : 1.0; }
`;
const FIELD_NORMAL = /* glsl */`
  #include <beginnormal_vertex>
  vec2 w0 = (modelMatrix*vec4(position, 1.0)).xz;
  vSteep = 1.0 - objectNormal.y;
  vec2 wd0 = uWind, wp0 = vec2(-wd0.y, wd0.x);
  vGust = windAt(dot(w0, wd0), dot(w0, wp0), uTime, vSlope);
  // a gust bends the standing crop over: the canopy surface tips downwind,
  // so it catches the light differently as the gust passes
  float sf0 = 1.0 - aLaid;
  objectNormal = normalize(objectNormal + vec3(wd0.x, 0.0, wd0.y)*(vGust*0.9 + vSlope*0.35)*sf0);
  // laid stalks rise a little toward their heads, so each part of a swirl
  // faces the sun differently: the light and dark halves of aerial photos
  if (aLaid > 0.01) { vec2 ldn = dirAt(w0); objectNormal = normalize(objectNormal + vec3(ldn.x, 0.0, ldn.y)*0.05*aLaid); }
  #define FIELD_LIT
  vBig = smoothstep(0.25, 0.8, fbm3(w0*0.02)*0.6 + fbm3(w0*0.23 + 3.1)*0.4);
`;
const FIELD_BEGIN = /* glsl */`
  vec2 w = (modelMatrix*vec4(position, 1.0)).xz;
  vW = w; vHole = holeAt(w);
  #ifndef FIELD_LIT
    float slopeD; vGust = windAt(dot(w, uWind), dot(w, vec2(-uWind.y, uWind.x)), uTime, slopeD); vSlope = slopeD;
  #endif
  // standing tops are uneven, not a mown lawn; the laid crop is a springy
  // mat 5-20 cm deep, lumpy along the lay where the stalks bunch
  float topN = 1.0 - 0.07*noise(w*1.3) - 0.05*noise(w*4.1);
  // (the shadow pass keeps the mat flat: lumps a few cm high would stripe
  // the floor with their own shadows at low sun)
  #ifdef FIELD_LIT
    float matH = aLaid > 0.01 ? 0.07 + 0.05*lic3(w, dirAt(w), 0.9, 0.5) + 0.02*noise(w*2.7) : 0.08;   // only where laid
  #else
    float matH = 0.06;
  #endif
  vec3 transformed = vec3(position.x, mix(aTop*topN*vHole, matH, aLaid), position.z);
  // stalks bending in the gust: the canopy dips and its heads move downwind
  float lean = 0.04 + vGust*0.62 + vSlope*0.12 + sin(uTime*1.7 + dot(w, vec2(0.21, 0.17)))*0.02;
  float sf = (1.0 - aLaid)*vHole;
  transformed.y -= aTop*(1.0 - cos(lean))*sf;
  transformed.xz += uWind*aTop*sin(lean)*0.7*sf;
  vY = transformed.y;
`;
// height map: fragment
const FIELD_F = /* glsl */`
  varying vec2 vW; varying float vSteep; varying float vHole; varying float vGust; varying float vSlope; varying float vBig; varying float vY;
  uniform vec3 uCanopy0, uCanopy1, uHead, uLaid0, uLaid1, uStalk, uSoil;
  uniform sampler2D uGuide; uniform vec3 uGuideRect;
  vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
`;
const FIELD_COLOR = /* glsl */`
  vec2 p = vW;
  float la = laidAt(p);
  vec2 d = dirAt(p);
  // standing canopy: broad patches, clumps, heads catching the light
  vec3 st = mix(uCanopy0, uCanopy1, vBig);
  st = mix(st, uHead, smoothstep(0.3, 0.95, noise(p*6.5)*0.7 + noise(p*15.0)*0.3)*0.45);
  st *= 0.88 + 0.22*noise(p*1.7);
  st = mix(st, st*1.12 + vec3(0.05, 0.045, 0.03), vGust*0.4);   // paler stems show as it bends
  st *= 1.0 + vSlope*0.6;
  // the wall's face: stems
  // stems in rows, dark at the base where little light reaches, heads at the top
  float fp = length(fwidth(p));
  float stems = mix(0.5, noise(p*vec2(29.0, 31.0))*0.6 + noise(p*79.0)*0.4, 1.0 - smoothstep(0.02, 0.07, fp));
  float base = smoothstep(0.0, uHeight*0.8, vY);
  vec3 wall = uStalk*(0.5 + 0.55*stems)*(0.32 + 0.68*base);
  wall = mix(wall, uHead*0.85, smoothstep(uHeight*0.72, uHeight*0.92, vY)*0.55);
  st = mix(st, wall, smoothstep(0.25, 0.75, vSteep)*0.85);
  // tramline soil
  float tr = tram(p);
  st = mix(st, uSoil*(0.8 + 0.3*noise(p*4.0)), tr*0.85);
  // inside the near radius the ground under the real stalks is shaded soil
  st = mix(uSoil*0.55, st, vHole);
  // laid crop: combed along the push; the sheen turns with the view
  vec3 ld = uLaid0;
  if (la > 0.003) {
    // combed along the lay at several scales: broad laps of the board,
    // stalk bundles, single stalks (only where a pixel is small enough)
    float s0 = lic3(p, d, 0.55, 1.3), s1 = lic3(p, d, 1.6, 0.45);
    float s2 = mix(0.5, lic3(p, d, 4.0, 0.2), 1.0 - smoothstep(0.03, 0.09, fp));
    float s3 = mix(0.5, lic3(p, d, 11.0, 0.08), 1.0 - smoothstep(0.012, 0.03, fp));
    ld = mix(uLaid0, uLaid1, clamp(0.5 + (s0 - 0.5)*0.4 + (s1 - 0.5)*0.75 + (s2 - 0.5)*0.4 + (s3 - 0.5)*0.3, 0.0, 1.0));
  }
  vec2 view = normalize(cameraPosition.xz - p + vec2(1e-4));
  ld *= 1.0 + 0.22*dot(view, d);
  vec3 col = mix(st, ld, la);
  // tool guides (3D drawing): a texture laid over the field, self-lit
  vec2 gu = (p - uGuideRect.xy)/max(uGuideRect.z, 1e-3);
  vec4 gd = uGuideRect.z > 0.0 && all(greaterThan(gu, vec2(0.0))) && all(lessThan(gu, vec2(1.0))) ? texture2D(uGuide, gu) : vec4(0.0);
  vec3 gEm = gd.rgb*gd.a*1.4;
  vec4 diffuseColor = vec4(lin(col)*(1.0 - gd.a*0.85), 1.0);
`;

// near stalks
const STALK_V = /* glsl */`
  attribute float aT; attribute float aSide; attribute vec2 aCell;
  uniform float uStalkW, uHeadW, uHeadLen, uNod;
  varying float vT; varying float vEar; varying float vLaid; varying vec4 vRnd; varying float vH;
  vec2 vNodDir;
  vec4 hash4(vec2 c){ return vec4(hash(c), hash(c + 17.31), hash(c + 41.7), hash(c + 73.1)); }
  vec3 stalk(out vec3 tang){
    vec2 cell = floor(uFocus/uSpacing) + aCell;
    vec4 r = hash4(cell);
    vRnd = r;
    vec2 p = (cell + hash2(cell*1.37 + 5.1))*uSpacing;
    float dist = distance(p, uFocus);
    float keep = 1.0 - smoothstep(uNearR*0.97, uNearR, dist);
    // Heights differ: broad patches (soil, drilling), plant to plant, short
    // late tillers, and the odd straggler standing well above the rest
    float plot = 0.9 + 0.2*noise(p*0.12 + 3.0);
    float hv = 0.8 + 0.38*r.x;
    float r5 = hash(cell + 91.7);
    float tiller = r5 < 0.22 ? 0.72 + 0.4*r5 : 1.0;
    float strag = r5 > 0.985 ? 1.22 : 1.0;
    float H = uHeight*plot*hv*tiller*strag*keep*(1.0 - 0.85*tram(p))*smoothstep(1.2, 2.8, edgeD(p));
    vH = H/uHeight;
    float L = laidAt(p);
    // laying is not all-or-nothing: at the edge of a lay the stalks are bent
    // part way over, leaning into the swirl
    float laid = smoothstep(0.12, 0.88, L + (r.x - 0.5)*0.35);
    vLaid = laid;
    vec2 wd = uWind, wp = vec2(-wd.y, wd.x);
    float slope; float gust = windAt(dot(p, wd), dot(p, wp), uTime, slope);
    // sway: each stalk has its own rate (tall ones slower), and small waves
    // run downwind through the crop at about 1.5 m/s, stronger in a gust
    float own = sin(uTime*(2.4 + 1.8*(1.0 - vH) + r.y*1.1) + r.z*40.0);
    float wave = sin(dot(p, wd)*2.1 - uTime*3.2 + noise(p*0.6)*2.5);
    float flutter = own*(0.022 + 0.03*uGust) + wave*(0.03 + 0.12*gust)*uGust;
    vec2 jitter = vec2(r.z - 0.5, r.w - 0.5);
    vec2 leanDir = normalize(uWind*(0.15 + gust) + jitter*0.35);
    float lean = 0.03 + gust*0.6 + slope*0.12 + flutter + length(jitter)*0.32;   // stems are never quite upright
    // the standing wall: stalks just outside a lay are pushed and lean out
    // over it, more the closer they are
    vec2 lg = vec2(laidAt(p + vec2(0.3, 0.0)) - laidAt(p - vec2(0.3, 0.0)), laidAt(p + vec2(0.0, 0.3)) - laidAt(p - vec2(0.0, 0.3)));
    float wall = clamp(length(lg)*1.6, 0.0, 1.0)*(1.0 - smoothstep(0.1, 0.5, L));
    leanDir = normalize(mix(leanDir, lg/max(length(lg), 1e-4), wall));
    lean += wall*(0.25 + 0.5*r.y);
    vec3 tipS = vec3(leanDir.x*sin(lean), cos(lean), leanDir.y*sin(lean))*H;
    vec3 ctlS = vec3(0.0, H*0.55, 0.0) + vec3(leanDir.x, 0.0, leanDir.y)*H*sin(lean)*0.15;
    // laid: kinked at the first node, the rest lies along the swirl, and its
    // tip follows the swirl's curve; lower stalks lie flatter
    vec2 d = normalize(dirAt(p) + jitter*0.18);
    vec2 d2 = normalize(dirAt(p + d*H*0.7) + jitter*0.18);
    float rise = 0.04 + r.w*0.14 + flutter*0.2*(1.0 - laid);
    vec3 tipL = vec3(d2.x*cos(rise), sin(rise), d2.y*cos(rise))*H;
    vec3 ctlL = vec3(d.x*H*0.35, H*(0.06 + 0.05*r.y), d.y*H*0.35);
    vec3 P1 = mix(ctlS, ctlL, laid);
    vec3 P2 = mix(tipS, tipL, laid);
    P2 = normalize(P2)*H*(0.96 + 0.04*laid);   // a bent stalk keeps its length
    vNodDir = laid > 0.5 ? d2 : leanDir;
    float t = aT;
    tang = normalize(2.0*(1.0 - t)*P1 + 2.0*t*(P2 - P1) + vec3(0.0, 1e-4, 0.0));
    vec3 pos = vec3(p.x, 0.0, p.y) + 2.0*(1.0 - t)*t*P1 + t*t*P2;
    // ripe ears nod: the head curls over and down (barley most of all)
    float earStart = 1.0 - clamp(uHeadLen/uHeight, 0.06, 0.3);
    float e = clamp((t - earStart)/(1.0 - earStart), 0.0, 1.0);
    float nod = uNod*(0.6 + 0.8*r.z)*(1.0 - laid);
    pos += vec3(vNodDir.x, 0.0, vNodDir.y)*nod*e*e*uHeadLen*0.55 - vec3(0.0, nod*e*e*uHeadLen*0.45, 0.0);
    tang = normalize(tang + vec3(vNodDir.x, -1.2, vNodDir.y)*nod*e*1.1);
    return pos;
  }
  float widthAt(float t){
    float earStart = 1.0 - clamp(uHeadLen/uHeight, 0.06, 0.3);
    vEar = smoothstep(earStart - 0.015, earStart, t);
    float prof = sin(3.1416*clamp((t - earStart)/(1.0 - earStart), 0.0, 1.0));
    return mix(uStalkW*1.2*(1.0 - t*0.3), uHeadW*(0.35 + 0.65*prof), vEar);
  }
`;
const STALK_BEGIN = /* glsl */`
  #ifdef STALK_POSED
    vec3 tang = tg0; vec3 wp = wp0;
  #else
    vec3 tang; vec3 wp = stalk(tang);
  #endif
  vec3 sideV = normalize(cross(tang, normalize(cameraPosition - wp)) + vec3(1e-5));
  vec3 transformed = wp + sideV*aSide*0.5*widthAt(aT);
  vT = aT;
`;
// the colour pass poses each stalk once, here, and begin_vertex reuses it
const STALK_NORMAL = /* glsl */`
  vec3 tg0; vec3 wp0 = stalk(tg0);
  #define STALK_POSED
  vec3 sv0 = normalize(cross(tg0, normalize(cameraPosition - wp0)) + vec3(1e-5));
  // a canopy scatters light: normals lean to the sky, more so near the top
  vec3 objectNormal = normalize(mix(cross(sv0, tg0), vec3(0.0, 1.0, 0.0), 0.55 + 0.3*aT));
`;
const STALK_F = /* glsl */`
  varying float vT; varying float vEar; varying float vLaid; varying vec4 vRnd; varying float vH;
  uniform vec3 uCanopy0, uCanopy1, uHead, uStalk;
`;
const STALK_COLOR = /* glsl */`
  // match the height map's canopy from afar: stems pale low down, the
  // canopy colour above, ears between canopy and head colour
  vec3 canopy = mix(uCanopy0, uCanopy1, vRnd.y);
  vec3 stem = mix(uStalk*0.85, canopy, smoothstep(0.1, 0.75, vT));
  vec3 col = mix(stem, mix(canopy, uHead, 0.55)*(0.95 + 0.15*vRnd.y), vEar)*(0.9 + 0.25*vRnd.z)*1.3;
  col = mix(col, col*vec3(0.86, 1.0, 0.8), smoothstep(0.85, 0.7, vH)*0.6);   // late tillers are still greener
  col *= mix(1.0, 0.94, vLaid);
  vec4 diffuseColor = vec4(pow(col, vec3(2.2)), 1.0);
`;

/* ---- build ----------------------------------------------------------- */
const QUALITY = [   // governor steps: pixel ratio cap, stalk radius (m), shadow map
  { dpr: 2, near: 11, shadow: 4096 },
  { dpr: 1.5, near: 9, shadow: 4096 },
  { dpr: 1.25, near: 7, shadow: 2048 },
  { dpr: 1, near: 5, shadow: 2048 },
  { dpr: 0.8, near: 3.5, shadow: 2048 },
];

function build() {
  const canvas = document.createElement('canvas');
  canvas.className = 'fc-3d';
  canvas.setAttribute('aria-label', 'The field in 3D. Drag to look around, scroll to zoom.');
  document.getElementById('field').after(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // the height map only casts new shadows when the sun moves, so the shadow
  // pass is re-rendered on demand (every frame only while stalks sway)
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xa9c6e6);
  scene.fog = new THREE.Fog(0xa9c6e6, 260, 1400);   // haze starts past the next fields, so they keep their detail
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 2000);
  const hemi = new THREE.HemisphereLight(0xc4d8ef, 0x6b5434, 0.8);
  const sun = new THREE.DirectionalLight(0xfff1d6, 3.0);
  sun.castShadow = true;
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
  scene.add(hemi, sun, sun.target);

  const layTex = new THREE.CanvasTexture(CC.laymap.canvas);
  layTex.colorSpace = THREE.NoColorSpace;
  layTex.flipY = false;
  layTex.generateMipmaps = false;
  layTex.minFilter = THREE.LinearFilter;
  const v3 = () => new THREE.Vector3();
  const U = {
    uLay: { value: layTex }, uField: { value: CC.FIELD }, uHeight: { value: 0.9 }, uNearR: { value: 0 }, uTram: { value: 1 }, uNod: { value: 0.3 },
    uTime: { value: 0 }, uGust: { value: 0.5 }, uSpacing: { value: 0.07 },
    uFocus: { value: new THREE.Vector2() }, uWind: { value: new THREE.Vector2(1, 0) },
    uStalkW: { value: 0.006 }, uHeadW: { value: 0.016 }, uHeadLen: { value: 0.09 },
    uCanopy0: { value: v3() }, uCanopy1: { value: v3() }, uHead: { value: v3() }, uLaid0: { value: v3() },
    uLaid1: { value: v3() }, uStalk: { value: v3() }, uSoil: { value: v3() },
    uGuide: { value: null }, uGuideRect: { value: new THREE.Vector3(0, 0, 0) },
  };
  // guides canvas: the tools' overlay, drawn in field metres, used as a texture
  const guideCanvas = document.createElement('canvas');
  guideCanvas.width = guideCanvas.height = 2048;
  const guideTex = new THREE.CanvasTexture(guideCanvas);
  guideTex.flipY = false; guideTex.generateMipmaps = false; guideTex.minFilter = THREE.LinearFilter;
  guideTex.colorSpace = THREE.SRGBColorSpace;
  U.uGuide.value = guideTex;
  const head = HEAD();
  const wind = CC.renderer.GLSL_WIND;

  function patchField(sh, depth) {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + head + wind + FIELD_V)
      .replace('#include <begin_vertex>', FIELD_BEGIN);
    if (depth) return;
    sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', FIELD_NORMAL);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + head + FIELD_F)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', FIELD_COLOR)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += gEm;');
  }
  function patchStalk(sh, depth) {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + head + wind + STALK_V)
      .replace('#include <begin_vertex>', STALK_BEGIN);
    if (depth) return;
    sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', STALK_NORMAL);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + STALK_F)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', STALK_COLOR);
  }

  /* far: the home field as a height map, 0.4 m a vertex */
  const fieldGeo = new THREE.PlaneGeometry(CC.FIELD, CC.FIELD, 600, 600).rotateX(-Math.PI / 2);
  const fieldMat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  fieldMat.onBeforeCompile = (sh) => patchField(sh, false);
  const fieldDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  fieldDepth.onBeforeCompile = (sh) => patchField(sh, true);
  const fieldMesh = new THREE.Mesh(fieldGeo, fieldMat);
  fieldMesh.position.set(CC.FIELD / 2, 0, CC.FIELD / 2);
  fieldMesh.castShadow = fieldMesh.receiveShadow = true;
  fieldMesh.customDepthMaterial = fieldDepth;
  fieldMesh.frustumCulled = false;
  scene.add(fieldMesh);
  const nv = fieldGeo.attributes.position.count;
  fieldGeo.setAttribute('aTop', new THREE.BufferAttribute(new Float32Array(nv), 1));
  fieldGeo.setAttribute('aLaid', new THREE.BufferAttribute(new Float32Array(nv), 1));

  /* sky: a dome with a real gradient, a glow around the sun, and thin
     high cloud (cirrus) drawn as stretched noise on a plane far overhead,
     drifting with the wind and lit warm when the sun is low */
  const SKY = {
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
    uSunCol: { value: new THREE.Color() }, uNight: { value: 0 }, uTime: U.uTime, uWind: U.uWind,
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: SKY, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir;
      void main(){ vDir = normalize(position); vec4 p = projectionMatrix*modelViewMatrix*vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `varying vec3 vDir;
      uniform vec3 uSunDir, uZenith, uHorizon, uSunCol; uniform float uNight, uTime; uniform vec2 uWind;
      ${CC.renderer.GLSL_BASE}
      void main(){
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        // gradient: pale and warm at the horizon, deeper overhead
        vec3 col = mix(uHorizon, uZenith, pow(h, 0.45));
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
          col = mix(col, cloud, c*0.8);
        }
        // below the horizon (hidden by land; matches the fog)
        col = d.y < 0.0 ? uHorizon : col;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 48, 24), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);
  scene.background = null;

  /* the farmland around it: a patchwork plane and hedgerows */
  const landMat = new THREE.MeshStandardMaterial({ roughness: 1 });
  landMat.onBeforeCompile = (sh) => {
    sh.uniforms.uField = U.uField;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW2;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW2 = (modelMatrix*vec4(position, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vW2; uniform float uField;\n' + CC.renderer.GLSL_BASE + CC.renderer.GLSL_LAND)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
        // the same fields as the 2D view: rows, headlands, tramlines, bales, sheep
        vec2 tile = floor(vW2/uField);
        float fpx = max(length(fwidth(vW2)), 0.01);
        vec3 c = neighbour(vW2, tile, fpx, 0.0);
        vec2 lp = vW2 - tile*uField; float eg = min(min(lp.x, uField - lp.x), min(lp.y, uField - lp.y));
        float margin = 1.0 - smoothstep(4.5, 6.0, eg + (noise(vW2*0.7) - 0.5)*1.5);
        c = mix(c, mix(vec3(0.30,0.40,0.15), vec3(0.45,0.52,0.22), noise(vW2*0.6)), margin);
        vec4 diffuseColor = vec4(pow(c, vec3(2.2)), 1.0);`);
  };
  const land = new THREE.Mesh(new THREE.PlaneGeometry(CC.FIELD * 15, CC.FIELD * 15).rotateX(-Math.PI / 2), landMat);
  land.position.set(CC.FIELD / 2, -0.05, CC.FIELD / 2);
  land.receiveShadow = true;
  scene.add(land);

  /* hedgerows and trees. A crown is a few lumpy, displaced spheres merged
     into one mesh with smooth normals; vertex colour darkens it inside and
     underneath, and leaf-clump noise breaks up the surface. Field maples and
     oaks stand in the hedge line on trunks; the hedge itself is a run of
     overlapping lumps, cut flat-ish on top as a flailed hedge is. */
  const rnd = mulberry(7);
  const lump = (r, det) => {
    const g = new THREE.IcosahedronGeometry(1, det), pa = g.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
      const k = 1 + 0.16 * Math.sin(3.1 * x + 1.7) * Math.sin(2.7 * y + 0.3) * Math.sin(3.3 * z + 2.1)
        + 0.07 * Math.sin(7.3 * x + 4.0) * Math.sin(6.1 * y + 1.0) * Math.sin(8.2 * z);
      pa.setXYZ(i, x * k * r, y * k * r, z * k * r);
    }
    return g;
  };
  function crown(seed, lumps, spread, squash, core = 1) {
    const R = mulberry(seed), pos = [], nor = [], colr = [], blobs = [];
    for (let n = 0; n < lumps; n++) {
      const r = 0.45 + R() * 0.35;
      const c = [(R() - 0.5) * spread, (R() - 0.35) * spread * squash, (R() - 0.5) * spread];
      blobs.push([c[0], c[1], c[2], r]);
      const g = lump(r * core, 2), pa = g.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i), l = Math.hypot(x, y, z) || 1;
        const wy = c[1] + y;
        pos.push(c[0] + x, wy, c[2] + z);
        nor.push(x / l, y / l, z / l);
        // darker low down and toward the middle of the crown
        const ao = 0.55 + 0.45 * Math.min(1, Math.max(0, (wy + 0.9) / 1.8)) * (0.75 + 0.25 * (y / l));
        colr.push(ao, ao, ao);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    g.userData.blobs = blobs;
    return g;
  }
  /* Foliage: the smooth lumps alone read as clay. Each lump becomes a dark,
     slightly shrunken core wrapped in leaf cards: small quads that carry a
     cluster of leaves (alpha-cut), set at random angles over the lump's
     surface. Their normals point out from the lump, so the crown shades as
     a soft volume while its outline and surface break into leaves and gaps. */
  const leafTex = (() => {
    const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d'), R = mulberry(91);
    g.clearRect(0, 0, N, N);
    g.strokeStyle = 'rgba(70,60,40,0.9)'; g.lineWidth = 2;
    for (let i = 0; i < 5; i++) {   // twigs
      const a = R() * 6.3; g.beginPath(); g.moveTo(N / 2, N / 2); g.lineTo(N / 2 + Math.cos(a) * N * 0.4, N / 2 + Math.sin(a) * N * 0.4); g.stroke();
    }
    for (let i = 0; i < 90; i++) {
      const a = R() * 6.3, d = Math.sqrt(R()) * N * 0.42, x = N / 2 + Math.cos(a) * d, y = N / 2 + Math.sin(a) * d;
      const l = 9 + R() * 11, w = l * (0.38 + R() * 0.2), v = Math.round(150 + R() * 105);
      g.save(); g.translate(x, y); g.rotate(R() * 6.3);
      g.fillStyle = 'rgb(' + v + ',' + v + ',' + Math.round(v * 0.92) + ')';
      g.beginPath(); g.ellipse(0, 0, l, w, 0, 0, 6.3); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.ellipse(0, w * 0.3, l * 0.9, w * 0.45, 0, 0, 6.3); g.fill();   // the shaded half
      g.restore();
    }
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  })();
  function cards(geo, perUnit, size, seed) {
    const R = mulberry(seed), pos = [], nor = [], uv = [], colr = [], idx = [];
    const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    geo.userData.blobs.forEach(([cx, cy, cz, r]) => {
      const count = Math.round(perUnit * r * r * 4);
      for (let i = 0; i < count; i++) {
        // a point on (and a little inside) the lump; more on top, where the light is
        n.set(R() * 2 - 1, R() * 2 - 0.7, R() * 2 - 1).normalize();
        const rr = r * (0.8 + 0.3 * Math.cbrt(R()));
        const c = [cx + n.x * rr, cy + n.y * rr, cz + n.z * rr];
        // card axes: random, but leaning to face outward
        v.set(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(1.4).add(n).normalize();
        a.crossVectors(v, Math.abs(v.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).normalize();
        b.crossVectors(v, a).normalize();
        const s = size * (0.75 + 0.5 * R());
        const nn = n.clone().add(new THREE.Vector3(0, 0.35, 0)).normalize();
        const ao = 0.5 + 0.5 * Math.min(1, Math.max(0, (c[1] + 0.9) / 1.8)) * (0.7 + 0.3 * n.y) * (rr / r);
        const base = pos.length / 3;
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([u, w]) => {
          pos.push(c[0] + (a.x * u + b.x * w) * s, c[1] + (a.y * u + b.y * w) * s, c[2] + (a.z * u + b.z * w) * s);
          nor.push(nn.x, nn.y, nn.z); uv.push((u + 1) / 2, (w + 1) / 2); colr.push(ao, ao, ao);
        });
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    g.setIndex(idx);
    return g;
  }
  const leafMat = new THREE.MeshStandardMaterial({ roughness: 0.95, vertexColors: true });
  const cardMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8, vertexColors: true });
  const sway = (sh) => {
    // crowns and hedges sway in the same gusts that cross the crop: the top
    // moves downwind most, the base stays put, and each one flutters a little
    sh.uniforms.uTime = U.uTime; sh.uniforms.uGust = U.uGust; sh.uniforms.uWind = U.uWind; sh.uniforms.uField = U.uField;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLW;\n' +
        'uniform float uTime, uGust, uField; uniform vec2 uWind;\n' + CC.renderer.GLSL_BASE + CC.renderer.GLSL_WIND)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 base0 = (modelMatrix*instanceMatrix*vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vec3 w0 = (modelMatrix*instanceMatrix*vec4(transformed, 1.0)).xyz;
        float sl; float g0 = windAt(dot(base0.xz, uWind), dot(base0.xz, vec2(-uWind.y, uWind.x)), uTime, sl);
        float hk = clamp(w0.y/9.0, 0.0, 1.0); hk *= hk;
        float fl = sin(uTime*(1.1 + 0.4*fract(base0.x*0.37)) + base0.z*0.21)*(0.12 + 0.5*g0)*uGust;
        vec2 sway = uWind*((0.15 + 1.1*g0)*uGust + fl*0.4) + vec2(-uWind.y, uWind.x)*fl*0.25;
        // move in world space, then back into the instance's frame
        mat3 toLocal = inverse(mat3(modelMatrix*instanceMatrix));
        transformed += toLocal*vec3(sway.x, -0.08*length(sway), sway.y)*hk*0.9;
        vLW = w0;   // the leaf pattern rides with the leaves`);
  };
  cardMat.onBeforeCompile = sway;
  leafMat.onBeforeCompile = (sh) => {
    sway(sh);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLW;\n' + CC.renderer.GLSL_BASE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float lf = noise(vLW.xz*1.9 + vLW.y*1.3)*0.6 + noise(vLW.xy*4.7 + vLW.z)*0.4;
        diffuseColor.rgb *= (0.62 + 0.62*lf)*0.62;   // the core: shade between the leaves`);
  };
  const treeKinds = [crown(11, 7, 1.5, 0.8, 0.64), crown(23, 9, 1.7, 0.7, 0.64), crown(37, 6, 1.3, 0.95, 0.64)];
  const treeCards = treeKinds.map((g, k) => cards(g, 48, 0.22, 101 + k));
  const trees = [], hedge = [];
  for (let line = -1; line <= 2; line++) {
    for (const horiz of [true, false]) {
      let next = rnd() * 30;
      for (let s = -CC.FIELD; s <= CC.FIELD * 2; s += 2.4) {
        const along = s + rnd() * 0.6, off = (rnd() - 0.5) * 0.8;
        const x = horiz ? along : line * CC.FIELD + off, z = horiz ? line * CC.FIELD + off : along;
        hedge.push([x, z, horiz]);
        if (s > next) { trees.push([x, z]); next = s + 14 + rnd() * 34; }   // (hedge lumps every 2.4 m: they are 3-4 m wide)
      }
    }
  }
  // a couple of lone oaks out in the neighbouring fields
  for (let i = 0; i < 6; i++) trees.push([(rnd() * 3 - 1) * CC.FIELD, (rnd() * 3 - 1) * CC.FIELD]);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  const green = () => col.setRGB(0.07 + rnd() * 0.05, 0.14 + rnd() * 0.07, 0.05 + rnd() * 0.03);
  // leaf cards: the texture is pale grey, so the tint is the leaf colour (sRGB-ish, some yellower, some bluer)
  const leafy = () => { const k = rnd(); return col.setRGB(0.22 + 0.1 * k + rnd() * 0.05, 0.36 + rnd() * 0.1, 0.1 + 0.06 * (1 - k)); };
  // hedge
  const hedgeGeo = crown(5, 3, 1.1, 0.5, 0.72);
  const hedges = new THREE.InstancedMesh(hedgeGeo, leafMat, hedge.length);
  const hedgeLeaves = new THREE.InstancedMesh(cards(hedgeGeo, 12, 0.32, 77), cardMat, hedge.length);
  hedge.forEach((h, i) => {
    q.setFromAxisAngle(up, rnd() * 6.3);
    const w = 2.3 + rnd() * 0.9;   // a full, uncut hedge: 3-4 m across and 2-3 m tall
    m4.compose(new THREE.Vector3(h[0], 1.4 + rnd() * 0.3, h[1]), q, new THREE.Vector3(w, 1.6 + rnd() * 0.6, w));
    hedges.setMatrixAt(i, m4); hedges.setColorAt(i, green());
    hedgeLeaves.setMatrixAt(i, m4); hedgeLeaves.setColorAt(i, leafy());
  });
  hedges.castShadow = hedges.receiveShadow = true;
  hedgeLeaves.receiveShadow = true;   // the hedge's core casts its shadow; its leaves would cost a lot for little
  scene.add(hedges, hedgeLeaves);
  // trees: crowns by kind, and trunks
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.38, 1, 7).translate(0, 0.5, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x3b3128, roughness: 1 }), trees.length);
  const per = treeKinds.map(() => []);
  trees.forEach((t, i) => {
    const size = 3.6 + rnd() * 3.0, th = 2.4 + rnd() * 1.8;
    per[i % treeKinds.length].push([t[0], t[1], size, th]);
    m4.compose(new THREE.Vector3(t[0], 0, t[1]), q.identity(), new THREE.Vector3(size * 0.28, th + size * 0.5, size * 0.28));
    trunks.setMatrixAt(i, m4);
  });
  trunks.castShadow = true;
  scene.add(trunks);
  treeKinds.forEach((geo, k) => {
    const list = per[k], mesh = new THREE.InstancedMesh(geo, leafMat, list.length);
    const leaves = new THREE.InstancedMesh(treeCards[k], cardMat, list.length);
    list.forEach((t, i) => {
      q.setFromAxisAngle(up, rnd() * 6.3);
      const sz = t[2];
      m4.compose(new THREE.Vector3(t[0], t[3] + sz * 0.95, t[1]), q, new THREE.Vector3(sz, sz * (0.85 + rnd() * 0.25), sz));
      mesh.setMatrixAt(i, m4); mesh.setColorAt(i, green());
      leaves.setMatrixAt(i, m4); leaves.setColorAt(i, leafy());
    });
    mesh.castShadow = mesh.receiveShadow = true;
    leaves.castShadow = leaves.receiveShadow = true;
    scene.add(mesh, leaves);
  });

  /* near: one ribbon per stalk, instanced on a lattice sorted by radius */
  const SEG = 9;
  const stalkGeo = new THREE.InstancedBufferGeometry();
  {
    const t = [], side = [], idx = [];
    for (let i = 0; i <= SEG; i++) {
      const k = i / SEG, tt = 1 - (1 - k) * (1 - k) * 0.6 - (1 - k) * 0.4;
      t.push(tt, tt); side.push(-1, 1);
      if (i < SEG) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    stalkGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Array(t.length * 3).fill(0), 3));
    stalkGeo.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1));
    stalkGeo.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
    stalkGeo.setIndex(idx);
  }
  const stalkMat = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0, side: THREE.DoubleSide });
  stalkMat.onBeforeCompile = (sh) => patchStalk(sh, false);
  const stalkDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  stalkDepth.onBeforeCompile = (sh) => patchStalk(sh, true);
  const stalks = new THREE.Mesh(stalkGeo, stalkMat);
  stalks.frustumCulled = false;
  stalks.castShadow = true; stalks.receiveShadow = true;
  stalks.customDepthMaterial = stalkDepth;
  scene.add(stalks);

  S = { SKY, guideCanvas, guideCtx: guideCanvas.getContext('2d'), guideTex, raycaster: new THREE.Raycaster(),
    hgrid: new Float32Array(601 * 601), fieldGeo, canvas, renderer, scene, camera, hemi, sun, U, layTex, stalks, stalkGeo, radii: null, spacing: 0,
    q: 0, ema: 1 / 60, slowFor: 0, fastFor: 0, orbit: null, drag: null, user: false, last: 0 };
  bindInput();
  addEventListener('resize', resize);
}

/* Heights from the lay map: standing top (tramlines and headland pressed
   in), laid amount box-blurred over ~0.5 m so walls are clean, and normals
   from the height grid. bakeRegion() redoes only a rectangle (metres), so
   drawing in 3D re-shapes just the patch that changed. */
const GN = 600, GV = GN + 1;   // grid cells / vertices per side (0.4 m)
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function bakeRegion(mx0, my0, mx1, my1) {
  const geo = S.fieldGeo, P = geo.attributes.position, Nm = geo.attributes.normal;
  const top = geo.attributes.aTop, lay = geo.attributes.aLaid, hg = S.hgrid;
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
    return ss(0.3, 0.7, v / 255);
  };
  const r = 0.42, r2 = 0.6;
  for (let j = j0; j <= j1; j++) {
    const y = j * D;
    for (let i = i0; i <= i1; i++) {
      const x = i * D, k = j * GV + i;
      const soft = (at(x, y) * 2 + at(x + r, y + r) + at(x - r, y + r) + at(x + r, y - r) + at(x - r, y - r) +
        at(x + r2, y) + at(x - r2, y) + at(x, y + r2) + at(x, y - r2)) / 10;
      const tx = ((x - 12) % 24 + 24) % 24 - 12, e = Math.min(x, F - x, y, F - y);
      const tram = (1 - ss(0.12, 0.3, Math.abs(Math.abs(tx) - 0.9))) * ss(6, 9, e) * S.U.uTram.value;
      const t = H * (1 - 0.75 * tram) * ss(1.2, 2.8, e), l = ss(0.1, 0.9, soft);
      top.array[k] = t; lay.array[k] = l;
      const h = t + (0.1 - t) * l;
      P.array[k * 3 + 1] = h; hg[k] = h;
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
  S.shadowDirty = true;
}
function bakeField() {
  bakeRegion(0, 0, CC.FIELD, CC.FIELD);
  S.layCopy = new Uint32Array(CC.laymap.pixels({ x0: 0, y0: 0, x1: CC.laymap.SIZE, y1: CC.laymap.SIZE }).slice().buffer);
}
// Height of the visible surface at a field point (bilinear on the grid).
function heightAt(x, z) {
  const D = CC.FIELD / GN;
  if (x < 0 || z < 0 || x > CC.FIELD || z > CC.FIELD) return 0;
  const fx = Math.min(GN - 1e-3, x / D), fz = Math.min(GN - 1e-3, z / D), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j;
  const h = S.hgrid, k = j * GV + i;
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
    const now = new Uint32Array(LM.pixels({ x0: 0, y0: 0, x1: N, y1: N }).slice().buffer), old = S.layCopy;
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
    S.layCopy = now;
    if (x1 < 0) return;
    d = { x0, y0, x1: x1 + 1, y1: y1 + 1 };
  } else {
    // keep our copy current for the next diff
    const sub = new Uint32Array(LM.pixels(d).slice().buffer), w = d.x1 - d.x0;
    for (let y = d.y0; y < d.y1; y++) S.layCopy.set(sub.subarray((y - d.y0) * w, (y - d.y0 + 1) * w), y * N + d.x0);
  }
  uploadLay(d);
  const K = N / CC.FIELD;
  bakeRegion(d.x0 / K, d.y0 / K, d.x1 / K, d.y1 / K);
}
function uploadLay(d) {
  const props = S.renderer.properties.get(S.layTex), handle = props && props.__webglTexture;
  if (!handle) { S.layTex.needsUpdate = true; return; }
  const gl = S.renderer.getContext();
  S.renderer.state.bindTexture(gl.TEXTURE_2D, handle);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, d.x0, d.y0, d.x1 - d.x0, d.y1 - d.y0, gl.RGBA, gl.UNSIGNED_BYTE, CC.laymap.pixels(d));
}

function mulberry(a) {
  return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// Lattice offsets within the largest radius, nearest first.
function setLattice(spacing) {
  if (S.spacing === spacing) return;
  S.spacing = spacing;
  const rMax = QUALITY[0].near, n = Math.ceil(rMax / spacing), cells = [];
  for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
    const r = Math.hypot(i, j) * spacing;
    if (r <= rMax + spacing) cells.push([r, i, j]);
  }
  cells.sort((a, b) => a[0] - b[0]);
  const arr = new Float32Array(cells.length * 2);
  S.radii = new Float32Array(cells.length);
  cells.forEach((c, k) => { arr[k * 2] = c[1]; arr[k * 2 + 1] = c[2]; S.radii[k] = c[0]; });
  S.stalkGeo.setAttribute('aCell', new THREE.InstancedBufferAttribute(arr, 2));
  S.stalkGeo.instanceCount = 0;
}
function countWithin(r) {
  const a = S.radii; let lo = 0, hi = a.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= r + S.spacing) lo = m + 1; else hi = m; }
  return lo;
}

/* ---- per-start setup ---------------------------------------------------- */
function applyCrop() {
  const c = CC.crop(), U = S.U;
  ['canopy0', 'canopy1', 'head', 'laid0', 'laid1', 'stalk', 'soil'].forEach((k) => {
    const name = 'u' + k[0].toUpperCase() + k.slice(1);
    U[name].value.set(c[k][0], c[k][1], c[k][2]);
  });
  U.uHeight.value = c.height;
  U.uTram.value = CC.settings.tramlines === false ? 0 : 1;
  U.uNod.value = [0.35, 0.75, 0.05, 0.0, 0.5][c.kind] || 0.3;   // wheat, barley (hangs right over), rape, maize, grass
  U.uHeadLen.value = c.headLen; U.uHeadW.value = Math.max(c.headW, 0.012); U.uStalkW.value = Math.max(c.stalkW, 0.005);
  // real crops are denser than this; wider ribbons make up the cover
  const sp = Math.min(0.2, Math.max(0.06, c.spacing * 1.25));
  U.uSpacing.value = sp;
  setLattice(sp);
}

function designBox() {
  let box = null;
  CC.doc.objects.forEach((o) => {
    if (o.mode === 'plant') return;
    const sh = CC.shapes[o.type];
    CC.geom.instances(o).forEach((inst) => { box = CC.geom.boxUnion(box, sh.bounds(inst)); });
  });
  return box;
}

function fitShadow(cx, cz, half) {
  const sc = S.sun.shadow.camera;
  sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half;
  sc.near = 1; sc.far = 600;
  sc.updateProjectionMatrix();
  S.shadowCentre = [cx, cz];
}

function placeSun() {
  const st = CC.settings;
  const lt = CC.sun.lighting(st.hour, st.day);
  const key = st.hour.toFixed(2) + '|' + st.day;   // ~0.6 min steps: the flowing clock re-renders shadows a few times a second, not every frame
  if (key === S.sunKey) return false;
  S.sunKey = key;
  // lt.sun is the light direction in field coords (x east, y south, z up);
  // after sunset it is the moon's
  const [cx, cz] = S.shadowCentre;
  S.sun.target.position.set(cx, 0, cz);
  S.sun.position.set(cx + lt.sun[0] * 300, lt.sun[2] * 300, cz + lt.sun[1] * 300);
  // the 2D renderer's light keys are linear multipliers already
  const L = lt.light, A = lt.amb;
  S.sun.color.setRGB(L[0], L[1], L[2]);
  S.sun.intensity = 2.3;
  S.hemi.color.setRGB(A[0] * 2.4, A[1] * 2.4, A[2] * 2.4);
  S.hemi.groundColor.setRGB(0.30, 0.24, 0.16);
  S.hemi.intensity = 1.0;
  // sky colours, linear: blue overhead, paler at the horizon, warm near
  // sunrise and sunset, deep blue at night
  const low = 1 - Math.min(1, Math.max(0, lt.el) / 25);
  const K = S.SKY;
  K.uZenith.value.setRGB(0.16, 0.33, 0.68).lerp(new THREE.Color(0.22, 0.27, 0.48), low * 0.6).lerp(new THREE.Color(0.03, 0.045, 0.10), lt.night);
  K.uHorizon.value.setRGB(0.62, 0.72, 0.84).lerp(new THREE.Color(0.95, 0.66, 0.42), low * low * 0.8).lerp(new THREE.Color(0.07, 0.09, 0.15), lt.night);
  K.uSunCol.value.setRGB(L[0], L[1], L[2]);
  K.uNight.value = lt.night;
  K.uSunDir.value.set(lt.sun[0], lt.sun[2], lt.sun[1]).normalize();
  S.scene.fog.color.copy(K.uHorizon.value);
  return true;
}

/* ---- camera: scripted descent, then free orbit ---------------------- */
function bindInput() {
  const cv = S.canvas;
  const fingers = new Map();   // touches down now: one turns the view, two zoom it
  const spread = () => { const [a, b] = [...fingers.values()]; return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])); };
  const zoom = (k) => { S.user = true; S.orbit.dist = Math.min(S.orbit.maxDist, Math.max(2.5, S.orbit.dist * k)); };
  let gap = 0;
  cv.addEventListener('pointerdown', (e) => {
    if (S.mode !== 'reveal') return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 2) { S.drag = null; gap = spread(); return; }
    if (fingers.size > 2) return;
    S.drag = { x: e.clientX, y: e.clientY, moved: 0 };
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  cv.addEventListener('pointermove', (e) => {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 2) { const g = spread(); zoom(gap / g); gap = g; return; }
    if (!S.drag) return;
    const dx = e.clientX - S.drag.x, dy = e.clientY - S.drag.y;
    S.drag.moved += Math.abs(dx) + Math.abs(dy);
    S.drag.x = e.clientX; S.drag.y = e.clientY;
    S.user = true;
    S.orbit.yaw -= dx * 0.005;
    S.orbit.pitch = Math.min(1.52, Math.max(0.05, S.orbit.pitch + dy * 0.004));
  });
  const lift = (e) => { fingers.delete(e.pointerId); S.drag = null; };
  cv.addEventListener('pointerup', lift);
  cv.addEventListener('pointercancel', lift);
  cv.addEventListener('wheel', (e) => {
    if (S.mode !== 'reveal') return;
    e.preventDefault();
    zoom(Math.exp(e.deltaY * 0.0012));
  }, { passive: false });
}

const ease = (k) => k * k * (3 - 2 * k);
function updateCamera(dt) {
  const o = S.orbit;
  o.t += dt;
  if (!S.user) {
    const k = ease(Math.min(1, Math.max(0, (o.t - 0.6) / 9)));
    o.pitch = 1.53 + (o.endPitch - 1.53) * k;
    o.dist = o.startDist + (o.endDist - o.startDist) * k;
    o.yaw = -0.55 * k - Math.max(0, o.t - 9.6) * 0.025;
  } else if (S.anim) {
    // eased moves in draw mode (entering 3D, fit, zoom to a view)
    const a = S.anim; a.t += dt;
    const k = ease(Math.min(1, a.t / a.dur));
    for (const key of ['pitch', 'dist', 'yaw']) if (a.to[key] != null) o[key] = a.from[key] + (a.to[key] - a.from[key]) * k;
    if (a.to.tx != null) { o.target.x = a.from.tx + (a.to.tx - a.from.tx) * k; o.target.z = a.from.tz + (a.to.tz - a.from.tz) * k; }
    if (k >= 1) S.anim = null;
  }
  const { yaw, pitch, dist, target } = o;
  S.camera.position.set(
    target.x + Math.sin(yaw) * Math.cos(pitch) * dist,
    target.y + Math.sin(pitch) * dist,
    target.z + Math.cos(yaw) * Math.cos(pitch) * dist);
  S.camera.lookAt(target);
  S.camera.updateMatrixWorld();
  // the 2D camera's scale stands in for this view's: metres per CSS pixel at the target
  if (S.mode === 'draw') CC.camera.mpp = 2 * dist * Math.tan(19 * Math.PI / 180) / Math.max(1, S.canvas.clientHeight);
}

/* ---- frame governor -------------------------------------------------- */
function govern(raw) {
  S.ema += (raw - S.ema) * 0.06;
  S.slowFor = S.ema > 1 / 45 ? S.slowFor + raw : 0;
  S.fastFor = S.ema < 1 / 57 ? S.fastFor + raw : 0;
  if (S.slowFor > 0.8 && S.q < QUALITY.length - 1) { S.q++; S.slowFor = 0; S.fastFor = 0; applyQuality(); }
  else if (S.fastFor > 4 && S.q > S.qMin) { S.q--; S.fastFor = 0; applyQuality(); }
}
function applyQuality() {
  const Q = QUALITY[S.q];
  S.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.dpr));
  const sz = S.sun.shadow.mapSize;
  if (sz.x !== Q.shadow) {
    sz.set(Q.shadow, Q.shadow);
    if (S.sun.shadow.map) { S.sun.shadow.map.dispose(); S.sun.shadow.map = null; }
  }
  S.shadowDirty = true;
  resize();
}
function resize() {
  if (!S) return;
  const w = S.canvas.clientWidth || innerWidth, h = S.canvas.clientHeight || innerHeight;
  S.renderer.setSize(w, h, false);
  S.camera.aspect = w / h; S.camera.updateProjectionMatrix();
}

function frame(now) {
  const t = now / 1000, raw = S.last ? t - S.last : 1 / 60, dt = Math.min(0.05, raw);
  S.last = t;
  if (raw > 0 && raw < 0.5 && S.warm > 0.6 && !document.hidden && !S.governOff) govern(raw);
  S.warm += dt;
  step(dt);
  S.renderer.render(S.scene, S.camera);
  S.stats = { fps: Math.round(1 / S.ema), q: S.q, stalks: S.stalkGeo.instanceCount, near: +S.U.uNearR.value.toFixed(1) };
}
function step(dt) {
  if (S.mode === 'draw') {
    syncLay();
    // shadows cover the area around the view, refitted as it moves
    const o = S.orbit, half = Math.min(130, Math.max(25, o.dist * 1.1));
    const sc = S.shadowCentre;
    if (!sc || Math.abs(half - S.shadowHalf) > S.shadowHalf * 0.15 || Math.hypot(o.target.x - sc[0], o.target.z - sc[1]) > half * 0.25) {
      fitShadow(o.target.x, o.target.z, half); S.shadowHalf = half; S.sunKey = '';
    }
  }
  updateCamera(dt);
  const U = S.U, R = CC.renderer;
  U.uTime.value += dt;
  if (R.windDir) U.uWind.value.set(R.windDir[0], R.windDir[1]);
  U.uGust.value = R.gust || 0.5;
  // Real stalks only when the camera is low enough for them to matter,
  // centred just ahead of the camera (the foreground), not on the target.
  const cp = S.camera.position, tg = S.orbit.target;
  const near = QUALITY[S.q].near * (1 - Math.min(1, Math.max(0, (cp.y - 12) / 22)));
  const fx = tg.x - cp.x, fz = tg.z - cp.z, hd = Math.hypot(fx, fz) || 1;
  const ahead = Math.min(hd, near * 0.65);
  U.uNearR.value = near;
  U.uFocus.value.set(cp.x + fx / hd * ahead, cp.z + fz / hd * ahead);
  S.stalks.visible = near > 0.5;
  S.stalkGeo.instanceCount = near > 0.5 ? countWithin(near) : 0;
  const sunMoved = placeSun();
  if (sunMoved || S.stalks.visible || S.shadowDirty) { S.renderer.shadowMap.needsUpdate = true; S.shadowDirty = false; }
}

/* ---- the 3D camera as seen by the tools (CC.camera.proj) ------------- */
const PROJ = {
  toWorld(sx, sy) {
    const w = S.canvas.clientWidth || 1, h = S.canvas.clientHeight || 1;
    S.raycaster.setFromCamera(new THREE.Vector2(sx / w * 2 - 1, 1 - sy / h * 2), S.camera);
    const o = S.raycaster.ray.origin, d = S.raycaster.ray.direction;
    if (d.y > -0.02) {   // above the horizon: the far edge of what can be reached
      const f = Math.hypot(d.x, d.z) || 1;
      return [o.x + d.x / f * 400, o.z + d.z / f * 400];
    }
    // march onto the crop surface: plane at canopy height, then the real height
    let y = S.U.uHeight.value * 0.9, x = 0, z = 0;
    for (let i = 0; i < 4; i++) {
      const t = (y - o.y) / d.y;
      x = o.x + d.x * t; z = o.z + d.z * t;
      y = heightAt(x, z);
    }
    return [x, z];
  },
  toScreen(wx, wy) {
    const v = new THREE.Vector3(wx, heightAt(wx, wy), wy).project(S.camera);
    if (v.z > 1) return null;
    return [(v.x + 1) / 2 * S.canvas.clientWidth, (1 - v.y) / 2 * S.canvas.clientHeight];
  },
  zoomAt(sx, sy, f) {
    S.anim = null;
    const o = S.orbit, p = PROJ.toWorld(sx, sy);
    const nd = Math.min(500, Math.max(3, o.dist * f)), k = 1 - nd / o.dist;
    // zoom toward the point under the cursor
    o.target.x += (p[0] - o.target.x) * k; o.target.z += (p[1] - o.target.z) * k;
    o.dist = nd;
    clampTarget();
  },
  pan(dx, dy) {
    S.anim = null;
    const o = S.orbit, m = CC.camera.mpp;
    const rx = Math.cos(o.yaw), rz = -Math.sin(o.yaw), fx = -Math.sin(o.yaw), fz = -Math.cos(o.yaw);
    const sp = 1 / Math.max(0.35, Math.sin(o.pitch));
    o.target.x += (-rx * dx + fx * dy * sp) * m;
    o.target.z += (-rz * dx + fz * dy * sp) * m;
    clampTarget();
  },
  turn(rad) { S.anim = null; S.user = true; S.orbit.yaw += rad; },
  orbit(dx, dy) {
    S.anim = null;
    S.orbit.yaw -= dx * 0.006;
    S.orbit.pitch = Math.min(1.53, Math.max(0.07, S.orbit.pitch + dy * 0.005));
  },
  // a 2D view {x, y, mpp} (top-left corner, metres per pixel) -> look at its centre from a matching distance
  animateTo(v, ms) {
    const cam = CC.camera, o = S.orbit;
    const cx = v.x + cam.w / 2 * v.mpp, cy = v.y + cam.h / 2 * v.mpp;
    const dist = Math.max(8, v.mpp * cam.h / (2 * Math.tan(19 * Math.PI / 180)) * 1.1);
    S.anim = { t: 0, dur: (ms || 900) / 1000, from: { pitch: o.pitch, dist: o.dist, yaw: o.yaw, tx: o.target.x, tz: o.target.z },
      to: { dist, tx: cx, tz: cy } };
  },
};
function clampTarget() {
  const t = S.orbit.target, F = CC.FIELD, m = F * 0.35;
  t.x = Math.min(F + m, Math.max(-m, t.x)); t.z = Math.min(F + m, Math.max(-m, t.z));
}

/* ---- tool guides ----------------------------------------------------- */
R3.guideBegin = function () {
  if (!S || S.mode !== 'draw') return null;
  const cam = CC.camera, ctx = S.guideCtx, G = S.guideCanvas.width;
  const ws = Math.min(260, Math.max(24, cam.mpp * 1800));
  const c = CC.pointer || [S.orbit.target.x, S.orbit.target.z];
  const x0 = c[0] - ws / 2, y0 = c[1] - ws / 2, k = G / ws;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, G, G);
  ctx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
  S.U.uGuideRect.value.set(x0, y0, ws);
  return ctx;
};
R3.guideEnd = function () { if (S) S.guideTex.needsUpdate = true; };

/* ---- public ------------------------------------------------------------ */
R3.supported = () => !!CC.renderer.GLSL_WIND;
R3.drawing = false;

async function ensure() {
  if (S) return true;
  if (R3.loading) return false;
  R3.loading = true;
  try {
    if (!THREE) THREE = await import(VENDOR);
    build();
  } catch (err) {
    console.error('3D view unavailable', err);
    return false;
  } finally {
    R3.loading = false;
  }
  CC.on('settings', (k) => {
    if (!S || !R3.active) return;
    if (k === 'crop' || k === 'tramlines') { applyCrop(); bakeField(); }
  });
  return true;
}
function show() {
  applyCrop();
  S.layTex.needsUpdate = true;
  bakeField();
  CC.laymap.take('3d');            // from here on, only changes
  S.warm = 0; S.last = 0; S.sunKey = ''; S.shadowDirty = true;
  if (!R3.active) {
    S.qMin = 0; S.q = Math.min(S.q || 1, 1);
    applyQuality();
  }
  document.body.classList.add('is-3d');
  S.canvas.hidden = false;
  resize();
  R3.active = true;
  S.renderer.setAnimationLoop(frame);
}
function hide() {
  R3.active = false;
  S.renderer.setAnimationLoop(null);
  S.canvas.hidden = true;
  S.U.uGuideRect.value.set(0, 0, 0);
  document.body.classList.remove('is-3d');
}

// The Reveal: a scripted descent onto the design. From the 3D drawing view
// it plays in place and hands the view back afterwards.
R3.start = async function () {
  if ((R3.active && S.mode === 'reveal') || !(await ensure())) return R3.active;
  if (!CC.reveal || !CC.reveal.on) return false;   // cancelled while loading
  S.back = S.mode === 'draw' ? { orbit: { ...S.orbit, target: S.orbit.target.clone() } } : null;
  S.mode = 'reveal';
  CC.camera.proj = null;
  if (!R3.active) show();
  const box = designBox() || { x0: CC.FIELD / 2 - 15, y0: CC.FIELD / 2 - 15, x1: CC.FIELD / 2 + 15, y1: CC.FIELD / 2 + 15 };
  const cx = (box.x0 + box.x1) / 2, cz = (box.y0 + box.y1) / 2;
  const size = Math.max(box.x1 - box.x0, box.y1 - box.y0, 16);
  fitShadow(cx, cz, Math.min(140, size / 2 + 25)); S.sunKey = '';
  const fit = size * 0.62 / Math.tan(19 * Math.PI / 180);
  S.orbit = { t: 0, yaw: 0, pitch: 1.53, dist: fit, startDist: fit, endDist: Math.max(18, size * 1.35 + 8),
    endPitch: 0.55, maxDist: 600, target: new THREE.Vector3(cx, 0, cz) };
  S.user = false; S.anim = null;
  S.U.uGuideRect.value.set(0, 0, 0);
  return true;
};
R3.stop = function () {
  if (!S || !R3.active || S.mode !== 'reveal') return;
  if (S.back) {   // back to drawing in 3D, where we were
    S.orbit = S.back.orbit; S.back = null;
    S.mode = 'draw'; S.user = true;
    CC.camera.proj = PROJ;
    S.sunKey = ''; S.shadowHalf = 0;
    return;
  }
  S.mode = null;
  hide();
};

// Drawing in 3D: same tools and document, seen from a camera you can turn.
R3.enterDraw = async function () {
  if (R3.drawing) return true;
  if (!(await ensure())) return false;
  const cam = CC.camera;
  const c = cam.toWorld(cam.w / 2, cam.h / 2);
  const vis = cam.h * cam.mpp;
  const dist = Math.max(8, vis / (2 * Math.tan(19 * Math.PI / 180)));
  S.saved2d = { x: cam.x, y: cam.y, mpp: cam.mpp };
  S.orbit = { t: 0, yaw: 0, pitch: 1.53, dist, maxDist: 500, target: new THREE.Vector3(c[0], 0, c[1]) };
  S.user = true;
  // start straight down, exactly the 2D view, then tilt into 3D
  S.anim = { t: 0, dur: 1.1, from: { pitch: 1.53, dist, yaw: 0 }, to: { pitch: 0.9, dist: dist * 0.85, yaw: -0.35 } };
  S.mode = 'draw'; S.shadowHalf = 0; S.shadowCentre = null;
  show();
  cam.proj = PROJ;
  R3.drawing = true;
  return true;
};
R3.exitDraw = function () {
  if (!R3.drawing) return;
  R3.drawing = false;
  const cam = CC.camera, o = S.orbit;
  cam.proj = null;
  // leave the top-down view over what the 3D view was looking at
  cam.mpp = Math.min(cam.MAX, Math.max(cam.MIN, 2 * o.dist * Math.tan(19 * Math.PI / 180) / Math.max(1, cam.h)));
  cam.centerOn(o.target.x, o.target.z);
  S.mode = null;
  hide();
};

R3.stats = () => (S ? S.stats : null);
// Benchmark: GPU time per frame for the current view, measured with a
// blocking readback so it is honest even when the tab is in the background.
R3.bench = function (n = 20) {
  if (!S) return null;
  const gl = S.renderer.getContext(), px = new Uint8Array(4);
  const t0 = performance.now();
  for (let i = 0; i < n; i++) { step(1 / 60); S.renderer.render(S.scene, S.camera); }
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return +((performance.now() - t0) / n).toFixed(2);
};
R3.debug = () => S;
R3.setQuality = function (q) { if (!S) return; S.q = S.qMin = q; applyQuality(); };
