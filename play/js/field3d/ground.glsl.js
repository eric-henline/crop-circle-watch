/* ground.glsl.js: the field as a height map. Heights and normals are baked on
   the CPU (ground.js); the vertex shader only lowers the standing crop inside
   the near radius, and does the smooth per-area work (gusts, broad colour)
   there rather than per pixel. */
const CC = window.CC;

export const FIELD_V = /* glsl */`
  attribute float aTop; attribute float aLaid;
  varying vec2 vW; varying float vSteep; varying float vHole; varying float vGust; varying float vSlope; varying float vBig; varying float vY; varying float vCl; varying float vSunk;
  uniform vec3 uEye; uniform float uFarR;
  // where far stalks stand, the map sinks between them and leaves the top to their ears
  float sunkAt(vec2 w){ return 1.0 - smoothstep(0.6, 1.0, distance(vec3(w.x, 1.0, w.y), uEye)/max(uFarR, 1.0)); }
  float holeAt(vec2 w){ return uNearR > 0.0 ? smoothstep(uNearR*0.55, uNearR*0.9, distance(w, uFocus)) : 1.0; }
`;
export const FIELD_NORMAL = /* glsl */`
  #include <beginnormal_vertex>
  vec2 w0 = (modelMatrix*vec4(position, 1.0)).xz;
  vSteep = 1.0 - objectNormal.y;
  vec2 wd0 = uWind, wp0 = vec2(-wd0.y, wd0.x);
  vGust = windHere(w0, vSlope);
  // a gust bends the standing crop over: the canopy surface tips downwind,
  // so it catches the light differently as the gust passes
  float sf0 = 1.0 - aLaid;
  objectNormal = normalize(objectNormal + vec3(wd0.x, 0.0, wd0.y)*(vGust*0.75 + vSlope*0.25)*sf0*W_bend + vec3(wp0.x, 0.0, wp0.y)*windSide*0.6*sf0*W_bend);
  // laid stalks rise a little toward their heads, so each part of a swirl
  // faces the sun differently: the light and dark halves of aerial photos
  if (aLaid > 0.01) { vec2 ldn = dirAt(w0); objectNormal = normalize(objectNormal + vec3(ldn.x, 0.0, ldn.y)*0.05*aLaid); }
  vCl = shadeHere(w0);
  vBig = smoothstep(0.25, 0.8, fbm3(w0*0.02)*0.6 + fbm3(w0*0.23 + 3.1)*0.4);
`;
export const FIELD_BEGIN = /* glsl */`
  vec2 w = (modelMatrix*vec4(position, 1.0)).xz;
  vW = w; vHole = holeAt(w); vSunk = sunkAt(w);
  #ifndef LIT
    float slopeD; vGust = windHere(w, slopeD); vSlope = slopeD;
  #endif
  // standing tops are uneven, not a mown lawn; the laid crop is a springy
  // mat 5-20 cm deep, lumpy along the lay where the stalks bunch
  float topN = 1.0 - 0.07*noise(w*1.3) - 0.05*noise(w*4.1);
  // (the shadow pass keeps the mat flat: lumps a few cm high would stripe
  // the floor with their own shadows at low sun)
  #ifdef LIT
    float matH = aLaid > 0.01 ? 0.07 + 0.05*lic3(w, dirAt(w), 0.9, 0.5) + 0.02*noise(w*2.7) : 0.08;   // only where laid
  #else
    float matH = 0.06;
  #endif
  vec3 transformed = vec3(position.x, mix(aTop*topN*vHole*(1.0 - 0.30*vSunk), matH, aLaid), position.z);
  // stalks bending in the gust: the canopy dips and its heads move downwind
  float lean = min(0.03 + mix(vGust*0.8*W_bend, bendOf(vGust), 0.5), 1.3);   // a sheet folds where stalks would not, so a little less than theirs
  float sf = (1.0 - aLaid)*vHole;
  transformed.y -= aTop*(1.0 - cos(lean))*sf;
  transformed.xz += uWind*aTop*sin(lean)*0.7*sf;
  vY = transformed.y;
`;

export const FIELD_F = /* glsl */`
  varying vec2 vW; varying float vSteep; varying float vHole; varying float vGust; varying float vSlope; varying float vBig; varying float vY; varying float vCl; varying float vSunk;
  uniform vec3 uCanopy0, uCanopy1, uHead, uLaid0, uLaid1, uStalk, uSoil;
  uniform sampler2D uGuide; uniform vec3 uGuideRect, uSunCol; uniform float uForm;
  ${CC.glsl.windNumbers}
  vec3 lin(vec3 c){ return pow(max(c, vec3(0.0)), vec3(2.2)); }
`;
export const FIELD_COLOR = /* glsl */`
  vec2 p = vW;
  float la = laidAt(p)*(1.0 - smoothstep(0.13, 0.18, vY));   // up the wall is standing crop, whatever the map says beneath it
  vec2 d = dirAt(p);
  float fp = length(fwidth(p));   // metres to a pixel
  vec3 st = uCanopy0;
  if (la < 0.996) {
    // standing canopy: broad patches, clumps, heads catching the light
    st = mix(uCanopy0, uCanopy1, vBig);
    // ears and the gaps between them, each size only while a pixel can hold it
    float e1 = noise(p*8.0) - 0.5, e2 = noise(p*21.0 + 3.0) - 0.5, e3 = noise(p*vec2(47.0, 53.0)) - 0.5;
    float spk = 0.5 + e1*0.28*(1.0 - smoothstep(0.08, 0.30, fp)) + e2*0.62*(1.0 - smoothstep(0.03, 0.12, fp)) + e3*0.95*(1.0 - smoothstep(0.012, 0.05, fp));
    st = mix(st, uHead, smoothstep(0.25, 0.95, spk)*0.4);
    st *= 1.0 - 0.20*smoothstep(0.52, 0.18, spk);   // and the dark between them
    st *= 0.94 + 0.10*noise(p*1.7);
    if (uForm < 0.5) st = mix(st, uHead*0.92, 0.26);   // it is mostly ears one sees, lit from above
    st *= 1.0 - 0.12*vSunk;   // among far stalks this is the shade between them
    if (uForm > 0.5 && uForm < 1.5) st = mix(st, vec3(0.93, 0.83, 0.12)*(0.72 + 0.5*spk), 0.45*(1.0 - smoothstep(0.2, 0.7, vSteep)));   // rape is a sheet of flowers
    st = mix(st, st*1.24 + vec3(0.07, 0.063, 0.042), clamp(vGust*0.8*W_sheen, -0.3, 1.0));   // paler stems show as it bends
    st *= max(0.3, 1.0 + (vSlope > 0.0 ? 0.75 : 0.45)*vSlope*W_sheen);   // bright crests, faint dark gaps on the backswing
    // the wall's face: stems
    // stems in rows, dark at the base where little light reaches, heads at the top
    float stems = mix(0.5, noise(p*vec2(29.0, 31.0))*0.6 + noise(p*79.0)*0.4, 1.0 - smoothstep(0.02, 0.07, fp));
    float base = smoothstep(0.0, uHeight*0.8, vY);
    vec3 wall = uStalk*(0.5 + 0.55*stems)*(0.32 + 0.68*base);
    wall = mix(wall, uHead*0.85, smoothstep(uHeight*0.72, uHeight*0.92, vY)*0.55);
    st = mix(st, wall, smoothstep(0.25, 0.75, vSteep)*0.85);
  }
  // tramline soil
  float up = vY/uHeight, tr = tram(p);
  st = mix(st, uSoil*(0.8 + 0.3*noise(p*4.0)), tr*0.85*(1.0 - 0.85*smoothstep(0.25, 0.75, vSteep))*(1.0 - smoothstep(0.2, 0.5, up)));   // not up a wall
  // inside the near radius the ground under the real stalks is shaded soil
  st = mix(uSoil*0.55, st, max(vHole, smoothstep(0.12, 0.45, up)));   // bare soil only once it has sunk that low
  // laid crop: combed along the push; the sheen turns with the view
  vec3 ld = uLaid0;
  if (la > 0.004) {
    // combed along the lay at several scales: broad laps of the board,
    // stalk bundles, single stalks (only where a pixel is small enough)
    float s0 = combed(p, d, 1.1, 0.7), s1 = fp > 0.05 ? combed(p, d, 3.4, 0.4) : s0;   // closer in, the locks take over
    ld = mix(uLaid0, uLaid1, clamp(0.5 + (s0 - 0.5)*0.8 + (s1 - 0.5)*0.9, 0.0, 1.0));
    // near enough to see them, the sheaves themselves (lay.glsl.js)
    vec3 eye = normalize(cameraPosition - vec3(p.x, 0.0, p.y));
    float near = 1.0 - smoothstep(0.05, 0.14, fp);
    if (near > 0.0) {
      Lay L = layAt(p, d, fp);
      vec3 straw = mix(uLaid0, uLaid1, clamp(L.tone + (s0 - 0.5)*0.35, 0.0, 1.2));
      straw = mix(straw, uHead*1.06, L.ear*0.8);
      ld = mix(ld, straw*L.shade, near); d = normalize(mix(d, L.dir, near));
    }
    if (uForm > 0.5 && uForm < 1.5) {   // flowers, lying where the plants fell
      vec2 g = p*46.0, id = floor(g); float h = hash(id);
      ld = mix(ld, vec3(0.95, 0.85, 0.12)*(0.7 + 0.4*hash(id + 5.0)), 0.8*mix(0.35, step(0.62, h*0.6 + 0.6*noise(p*7.0))*step(length(fract(g) - 0.5), 0.46), 1.0 - smoothstep(0.01, 0.03, fp)));
    }
    ld *= 1.0 - lapAt(p)*(0.06 + 0.22*noise(p*1.4));   // the line between two rings
    ld *= strawLight(d, eye)*STRAW;
    // the tractor's wheels had already pressed these: thinner cover, some green still in it
    ld = mix(ld, mix(uSoil, uCanopy0, 0.5)*(0.55 + 0.7*noise(p*9.0)), tr*(0.25 + 0.4*noise(p*2.3)));
  }
  vec3 col = mix(st, ld, la);
  // tool guides (3D drawing): a texture laid over the field, self-lit
  vec2 gu = (p - uGuideRect.xy)/max(uGuideRect.z, 1e-3);
  vec4 gd = uGuideRect.z > 0.0 && all(greaterThan(gu, vec2(0.0))) && all(lessThan(gu, vec2(1.0))) ? texture2D(uGuide, gu) : vec4(0.0);
  vec3 gEm = gd.rgb*gd.a*1.4;
  // standing crop glows against the light, as the near stalks do
  float thr = max(dot(normalize(vec3(p.x, 0.0, p.y) - cameraPosition).xz, normalize(uSunDir.xz + vec2(1e-5))), 0.0);
  gEm += mix(0.4, 1.0, getShadowMask())*lin(st)*uSunCol*(0.05 + 0.5*thr*thr)*(1.0 - la)*vHole*(1.0 - tr)*(1.0 - 0.8*smoothstep(0.25, 0.75, vSteep))*(1.0 - uNight)*smoothstep(0.0, 0.12, uSunDir.y);
  gEm = gd.rgb*gd.a*1.4 + (gEm - gd.rgb*gd.a*1.4)*vCl;
  vec4 diffuseColor = vec4(lin(col)*vCl*(1.0 - gd.a*0.85), 1.0);
`;
