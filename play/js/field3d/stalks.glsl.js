/* stalks.glsl.js: one plant per instance, posed in the vertex shader.
   A plant is a ribbon bent along a curve: standing it leans with the wind, laid
   it is kinked near the ground and lies along the swirl. */

import { RAPE_WIDTH, RAPE_F } from './rape.glsl.js';

// The far stalks: how many to a metre at most, and what share of them still
// stand at a distance. The shader below repeats farShare().
export const FAR_PER_METRE = 8;
export const farShare = (d) => Math.min(1, Math.max(0.09, (15 / Math.max(d, 1)) ** 1.25));

export const STALK_V = /* glsl */`
  #define RAPE_WIDTH ${RAPE_WIDTH}
  attribute float aT; attribute float aSide; attribute vec2 aCell;
  float wide = 1.0;   // far stalks are broader, for the many they stand in for
  attribute float aRank;
  #ifdef FAR
    uniform vec3 uEye; uniform float uFarR, uFarDense;
  #endif
  uniform float uStalkW, uHeadW, uHeadLen, uNod, uAwn, uForm;   // uForm: 0 cereal or grass, 1 oilseed rape, 2 maize
  varying float vT; varying float vEar; varying float vLaid; varying vec4 vRnd; varying float vH; varying float vE; varying float vSide; varying vec3 vWp; varying float vCl; varying float vEarFoot; varying float vShine;
  vec2 vNodDir;
  vec4 hash4(vec2 c){ return vec4(hash(c), hash(c + 17.31), hash(c + 41.7), hash(c + 73.1)); }
  // half the ribbon's segments are spent on the ear, so it can curl
  float earStart(){ return 1.0 - clamp(uHeadLen/uHeight, 0.06, 0.3); }
  float tOf(float a){ float s = earStart(); return a < 0.5 ? a*2.0*s : mix(s, 1.0, a*2.0 - 1.0); }
  float earAt(float t){ float s = earStart(); return clamp((t - s)/(1.0 - s), 0.0, 1.0); }
  float strayed = 0.0;   // set by stalk(): laid, but lying across the rest
  vec3 stalk(out vec3 tang){
    #ifdef FAR
      vec2 cell = floor(modelMatrix[3].xz*${FAR_PER_METRE}.0 + 0.5) + aCell;
      vec4 r = hash4(cell);
      vec2 p = (cell + hash2(cell*1.37 + 5.1))/${FAR_PER_METRE}.0;
      float dist = distance(vec3(p.x, 1.0, p.y), uEye);
      float share = clamp(pow(15.0/max(dist, 1.0), 1.25), 0.09, 1.0)*uFarDense*(1.0 - smoothstep(0.6, 1.0, dist/uFarR)) + 1e-4;
      float keep = (1.0 - smoothstep(share*0.75, share, aRank))*step(laidAt(p), 0.5);   // laid crop this far off is painted
      if (uNearR > 0.0) keep *= smoothstep(uNearR*0.6, uNearR*0.85, distance(p, uFocus));
      wide = 1.4 + dist*0.045;
    #else
      vec2 cell = floor(modelMatrix[3].xz/uSpacing + 0.5) + aCell;
      vec4 r = hash4(cell);
      vec2 p = (cell + hash2(cell*1.37 + 5.1))*uSpacing;
      float dist = distance(p, uFocus);
      float end = uNearR*mix(0.66, 1.0, sqrt(r.w));   // they thin out, rather than stop on a line
      float keep = 1.0 - smoothstep(end*0.94, end, dist);
      #ifndef LIT
        wide = 1.7;   // half of them cast a shadow, for all
      #endif
    #endif
    vRnd = r;
    #ifdef FAR
      if (keep < 0.01) { tang = vec3(0.0, 1.0, 0.0); vH = 0.0; vLaid = 0.0; vNodDir = uWind; return vec3(p.x, -1.0, p.y); }   // not drawn: a point under the soil
    #endif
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
    float laid = step(0.5, L);   // down or standing, nothing between: edges are clean
    vLaid = laid;
    #ifndef LIT
      if (laid > 0.5) { tang = vec3(0.0, 1.0, 0.0); vNodDir = uWind; return vec3(p.x, -1.0, p.y); }   // laid stems cast none: their shade is painted (vShine), and real ones would black out the mat
    #endif
    vec2 wd = uWind, wp = vec2(-wd.y, wd.x);
    vec2 jitter = vec2(r.z - 0.5, r.w - 0.5);
    // the shared wind: a gust's steady push and the puffs in it, with their
    // backswing. Neighbours answer up to 0.3 s apart, so a crest is ragged, not a smooth wave.
    float slope; float gust = windHere(p - wd*jitter.x*1.4, slope), veer = windSide;
    float push = max(gust, 0.0);
    // each stem also springs at its own rate, 1.4 to 2.2 Hz (short ones
    // quicker), harder while the wind works it; the tip draws a thin loop
    float wv = 6.283*(1.4 + 0.45*r.y + 0.7*clamp(1.0 - vH, 0.0, 0.5))*W_stalkSpring;
    float buzz = (0.010*uGust + 0.045*push + 0.05*abs(slope))*W_shiver;
    float own = sin(uTime*wv + r.z*40.0)*buzz, side = cos(uTime*wv*0.93 + r.w*40.0)*buzz*0.7;
    // lean as a vector: the wind, plus stems never standing quite upright
    vec2 lv = wd*(0.03 + bendOf(gust)*(0.85 + 0.3*r.y) + own) + wp*(side + veer*0.7*W_bend) + jitter*0.32;
    float lean = max(length(lv), 1e-4); vec2 leanDir = lv/lean;
    lean = min(lean, 1.25);
    vec3 tipS = vec3(leanDir.x*sin(lean), cos(lean), leanDir.y*sin(lean))*H;
    vec3 ctlS = vec3(0.0, H*0.55, 0.0) + vec3(leanDir.x, 0.0, leanDir.y)*H*sin(lean)*0.15;
    // laid: kinked at the first node, the rest lies along the swirl, and its
    // tip follows the swirl's curve; lower stalks lie flatter
    float fan = layFan(floor(p/SHEAF)) + jitter.x*0.12;   // with its lock (lay.glsl.js)
    // one in seventy was missed by the board: it lies across the rest, or has half risen again
    float stray = step(0.986, r5)*laid, odd = fract(r5*917.0);
    strayed = stray; H *= 1.0 - 0.35*stray;
    fan += stray*(odd - 0.5)*0.9;
    vec2 d = turned(dirAt(p), fan), d2 = turned(dirAt(p + d*H*0.7), fan);
    if (laid > 0.5 && laidAt(p + d2*H) < 0.5) H *= 0.5;   // stop short of the standing crop
    float rise = 0.03 + 0.10*r.w*r.w*r.w + stray*0.4*r.x*r.x + (push*0.16 + own)*r.y;   // loose ones lift and tremble in a gust
    vec3 tipL = vec3(d2.x*cos(rise), sin(rise), d2.y*cos(rise))*H;
    vec3 ctlL = vec3(d.x*H*0.35, H*(0.06 + 0.05*r.y), d.y*H*0.35);
    vec3 P1 = mix(ctlS, ctlL, laid);
    vec3 P2 = mix(tipS, tipL, laid);
    P2 = normalize(P2)*H*(0.96 + 0.04*laid);   // a bent stalk keeps its length
    vNodDir = laid > 0.5 ? d2 : normalize(wd*0.25 + lv);
    float t = tOf(aT);
    tang = normalize(2.0*(1.0 - t)*P1 + 2.0*t*(P2 - P1) + vec3(0.0, 1e-4, 0.0));
    vec3 pos = vec3(p.x, laid*(0.03 + 0.09*r.w), p.y) + 2.0*(1.0 - t)*t*P1 + t*t*P2;
    // ripe ears nod: the head curls over and down (barley most of all)
    float e = earAt(t);
    float nod = (uForm > 1.5 ? 1.5*r.w : uNod)*(0.6 + 0.8*r.z)*(1.0 - laid)*(1.0 + 0.7*push - 0.5*slope);   // the heavy ear trails the stem
    pos += vec3(vNodDir.x, 0.0, vNodDir.y)*nod*e*e*uHeadLen*0.55 - vec3(0.0, nod*e*e*uHeadLen*0.45, 0.0);
    tang = normalize(tang + vec3(vNodDir.x, -1.2, vNodDir.y)*nod*e*1.1);
    return pos;
  }
  float widthAt(float a){
    float t = tOf(a), e = earAt(t);
    vEar = smoothstep(0.49, 0.51, a); vE = e; vEarFoot = earStart();
    float stem = uStalkW*1.2*(1.0 - t*0.3);
    float ear = uHeadW*(0.35 + 0.65*sin(3.1416*e));
    // barley: a short ear, then a brush of awns fanning out past it
    #ifdef LIT
      float awn = uHeadW*mix(0.8, 3.4, smoothstep(0.3, 1.0, e));
    #else
      float awn = uHeadW*0.8;   // awns throw next to no shadow
    #endif
    ear = mix(ear, e < 0.4 ? uHeadW*(0.4 + 0.6*sin(3.1416*min(e/0.45, 1.0))) + awn*0.25*e : awn, uAwn);
    if (uForm > 1.5) return mix(stem, uHeadW*1.15*pow(max(1.0 - e, 0.0), 0.7)*smoothstep(-0.25, 0.3, e), smoothstep(0.40, 0.56, a));   // a blade: broad low down, drawn out to a point
    if (uForm > 0.5) {
      #ifdef LIT
        return RAPE_WIDTH;   // the whole plant is cut out of the ribbon (rape.glsl.js)
      #else
        ear = 0.06*(1.0 - 0.5*e);
      #endif
    }
    return mix(stem, ear, vEar);
  }
`;
export const STALK_BEGIN = /* glsl */`
  #ifdef LIT
    vec3 tang = tg0; vec3 wp = wp0;
  #else
    vec3 tang; vec3 wp = stalk(tang);
  #endif
  vec3 sideV = normalize(cross(tang, normalize(cameraPosition - wp)) + vec3(1e-5));
  vec3 transformed = wp + sideV*aSide*0.5*wide*widthAt(aT) - modelMatrix[3].xyz;   // worked out in the world; three.js adds the patch's place
  vT = tOf(aT); vSide = aSide; vWp = wp;
`;
// the colour pass poses each stalk once, here, and begin_vertex reuses it
export const STALK_NORMAL = /* glsl */`
  vec3 tg0; vec3 wp0 = stalk(tg0);
  vCl = shadeHere(wp0.xz);
  vec3 sv0 = normalize(cross(tg0, normalize(cameraPosition - wp0)) + vec3(1e-5));
  // laid: the shine along the lay, and the shade of the stems lying over it
  // (further off the separate stems melt into the painted floor)
  float afar = smoothstep(2.5, 9.0, distance(cameraPosition, wp0));
  float layer = max(mix(0.66, 1.14, vRnd.w)*mix(0.86, 1.0, smoothstep(0.0, 0.45, aT)), strayed*0.95);
  vShine = vLaid > 0.5 ? max(strawLight(normalize(tg0.xz + 1e-5), normalize(cameraPosition - wp0)), strayed*0.9)*mix(layer, 1.12, afar*0.9) : 1.0;
  // a canopy scatters light: normals lean to the sky, more so near the top
  // (and turn outward toward each edge, so a flat ribbon shades as a round stem;
  // far off, a laid stem is thinner than a pixel and too fine to show it)
  vec3 objectNormal = normalize(mix(cross(sv0, tg0), vec3(0.0, 1.0, 0.0), mix(0.72 + 0.13*aT, 0.92 + 0.08*afar, vLaid)) + sv0*vec3(1.0, 1.0 - 0.8*vLaid, 1.0)*aSide*mix(0.4, 0.6 - 0.6*afar, vLaid));   // mostly the sky's share, so the crop is as bright against the sun as with it
`;
export const STALK_F = /* glsl */`
  varying float vT; varying float vEar; varying float vLaid; varying vec4 vRnd; varying float vH; varying float vE; varying float vSide; varying vec3 vWp; varying float vCl; varying float vEarFoot; varying float vShine;
  uniform vec3 uSunDir, uSunCol; uniform float uNight;
  uniform vec3 uCanopy0, uCanopy1, uHead, uStalk, uLaid0, uLaid1; uniform float uAwn, uNod, uForm, uHeight, uHeadLen;
  float cellHash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)))*43758.5453); }
  #define RAPE_WIDTH ${RAPE_WIDTH}
  ${RAPE_F}
  const vec3 STRAW = vec3(1.05, 0.96, 0.78);
`;
export const STALK_COLOR = /* glsl */`
  // a stem thinner than a pixel is sampled beside itself, where these run past
  // their ends; unclamped, that turned distant laid stems black
  float across = clamp(vSide, -1.0, 1.0), alongEar = clamp(vE, 0.0, 1.0);
  // awns: a few hairs, not a sheet
  if (uAwn > 0.5 && alongEar > 0.42) {
    float f = abs(fract(across*2.5 + 0.5) - 0.5)*2.0;   // 1 at each hair
    if (f < 0.35 + 0.45*alongEar) discard;
  }
  float rape = 0.0, rapeShade = 1.0;
  if (uForm > 0.5 && uForm < 1.5) {
    float len = uHeadLen*vH, up = vEar > 0.5 ? alongEar*len : (vT - vEarFoot)*uHeight*vH;   // metres from the foot of the flower head
    vec2 q = vec2(across*0.5*RAPE_WIDTH, up);
    rape = rapeAt(q, len, vRnd, min(fwidth(q.x), 0.02), rapeShade);
    if (rape < 0.5) discard;
  }
  // match the height map's canopy from afar: stems pale low down, the
  // canopy colour above, ears between canopy and head colour
  vec3 canopy = mix(uCanopy0, uCanopy1, vRnd.y);
  vec3 stem = mix(uStalk*0.85, canopy, smoothstep(0.1, 0.75, vT));
  vec3 col = mix(stem, mix(canopy, uHead, 0.55)*(0.95 + 0.15*vRnd.y), vEar)*(0.82 + 0.36*vRnd.z);
  col = mix(col, col*vec3(0.86, 1.0, 0.8), smoothstep(0.85, 0.7, vH)*0.6);   // late tillers are still greener
  // grains in two staggered rows up a cereal's ear
  float grainy = vEar*step(0.2, uNod)*(1.0 - step(0.42, alongEar)*uAwn);
  float g1 = abs(fract(alongEar*mix(8.0, 18.0, uAwn) + (across > 0.0 ? 0.5 : 0.0)) - 0.5)*2.0;
  col *= 1.0 + grainy*((g1 - 0.5)*0.24*smoothstep(0.0, 0.25, 1.0 - fwidth(alongEar*12.0)) - 0.12*(1.0 - abs(across)));
  #ifdef FAR
    if (uForm < 0.5) col = mix(col, uHead*(0.8 + 0.3*vRnd.z), 0.45*smoothstep(0.45, 0.8, vT));   // far off, a stalk is mostly its sunlit top
  #endif
  if (rape > 0.5) col = rapeColour(rape, vRnd)*rapeShade*(rape > 1.5 ? 1.0 : mix(0.45, 1.0, vT))*(0.88 + 0.24*vRnd.x);
  if (uForm > 1.5) {   // maize: a pale midrib, fine veins, edges that catch the light
    float rib = 1.0 - smoothstep(0.03, 0.13, abs(across)), vein = 0.5 + 0.5*cos(across*42.0);
    col *= 0.88 + 0.14*vein*(1.0 - smoothstep(0.4, 1.4, fwidth(across*42.0))) + 0.10*abs(across);
    col = mix(col, col*1.25 + vec3(0.10, 0.11, 0.05), rib*vEar*0.65);
    col = mix(col, vec3(0.50, 0.46, 0.20), smoothstep(0.82, 1.0, alongEar)*vRnd.x*0.55);   // dry tips
  }
  // laid, it is the same bleached straw as the ground beneath it
  vec3 straw = mix(uLaid0, uLaid1, vRnd.y)*(0.72 + 0.5*vRnd.z);
  float scale = grainy*((g1 - 0.5)*0.5 - 0.15*(1.0 - abs(across)));
  straw = mix(straw, uHead*(0.92 + 0.3*vRnd.x)*(1.0 + scale), uForm < 0.5 ? vEar*0.85 : 0.0)*STRAW*(1.0 - 0.42*across*across*across*across);   // round, so darker at its edges
  col = mix(col, straw, vLaid*0.92*(1.0 - step(0.5, rape)))*vShine;
  vec4 diffuseColor = vec4(pow(col, vec3(2.2))*vCl, 1.0);
`;

// dry stems and ears let the sun through: against the light the crop glows
export const STALK_GLOW = /* glsl */`
  float thr = max(dot(normalize(vWp - cameraPosition).xz, normalize(uSunDir.xz + vec2(1e-5))), 0.0);
  totalEmissiveRadiance += mix(0.4, 1.0, getShadowMask())*diffuseColor.rgb*uSunCol*(0.10 + 0.62*thr*thr)*smoothstep(0.15, 1.0, vT)*(1.0 - 0.6*vLaid)*(1.0 - uNight)*smoothstep(0.0, 0.12, uSunDir.y);
`;
