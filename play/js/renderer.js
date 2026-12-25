/* renderer.js: the living field, drawn by one WebGL2 fragment shader.

   Everything is procedural and in world metres, so it holds up at any zoom:
   standing crop (layered noise, drill rows, heads), wind gusts that roll
   pale waves across it, tramlines, laid crop (paler, streaked along the lay
   direction, brighter where the lay lines up with the sun), wall shadows
   cast by the standing crop toward the laid floor, hedgerows with shadows,
   neighbouring fields, drifting cloud shadows, and a time-of-day grade.

   Close up, each crop gets real geometry instead of texture: wheat ears with
   spikelets, barley ears with fanned awns, rape flowers, maize leaf rosettes
   with tassels, grass blades and seed heads, and flattened stalks drawn as
   shaded cylinders lying along the lay. Far away it fades to the statistical
   texture, so there is no shimmer at any zoom.

   Inputs: the lay map (laymap.js), the crop (crops.js), the sun (sun.js). */
(function () {
  'use strict';
  var R = CC.renderer = {};

  var VS = '#version 300 es\n' +
    'in vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }';

  var FS = [
    '#version 300 es',
    'precision highp float;',
    'uniform sampler2D uLay;',
    'uniform vec2 uRes, uOrigin, uWind;',
    'uniform float uMpp, uTime, uField, uGust, uNight;',
    'uniform vec3 uSun, uLight, uAmb;',
    'uniform vec3 uCanopy0, uCanopy1, uHead, uLaid0, uLaid1, uStalk, uSoil;',
    'uniform float uKind, uHeight, uSpacing, uHeadLen, uHeadW, uStalkW, uTram;',
    'out vec4 frag;',

    'float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }',
    'float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);',
    '  return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y); }',
    'vec2 hash2(vec2 p){ return vec2(hash(p), hash(p + 17.31)); }',
    'vec2 segH(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba)/dot(ba, ba), 0.0, 1.0); return vec2(length(pa - ba*h), h); }',
    'const mat2 ROT = mat2(0.8, 0.6, -0.6, 0.8);',
    'float fbm3(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++){ s += a*noise(p); p = ROT*p*2.03 + 17.1; a *= 0.5; } return s/0.875; }',
    'float fbm5(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += a*noise(p); p = ROT*p*2.03 + 17.1; a *= 0.5; } return s/0.96875; }',

    // lay map lookup; outside the home field nothing is laid
    'vec4 lay(vec2 p){ vec2 uv = p / uField;',
    '  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec4(0.0, 0.5, 0.5, 1.0);',
    '  return texture(uLay, uv); }',
    'float laid(vec2 p){ return smoothstep(0.3, 0.7, lay(p).r); }',

    // distance to the nearest field edge (every field is uField square)
    'float edgeDist(vec2 p){ vec2 lp = mod(p, uField); return min(min(lp.x, uField-lp.x), min(lp.y, uField-lp.y)); }',

    // ---- far: statistical canopy texture, every crop ----
    'vec3 canopyFar(vec2 p, float fp, float gust){',
    '  vec2 q = p + uWind*gust*0.35;',
    '  float big = fbm3(q*0.018), mid = fbm3(q*0.21 + 3.1);',
    // heads lean with the prevailing wind, so the clumping is stretched along it
    '  vec2 wq = vec2(dot(q, uWind), dot(q, vec2(-uWind.y, uWind.x)));',
    '  float clump = (noise(wq*vec2(1.3, 2.2)) + 0.6*noise(wq*vec2(2.9, 4.6) + 9.0)) / 1.6;',
    '  float fine = (noise(q*6.5) - 0.5) * (1.0 - smoothstep(0.025, 0.06, fp));',
    '  float v = big*0.55 + mid*0.3 + clump*0.15;',
    '  vec3 col = mix(mix(uCanopy1, uCanopy0, 0.6), uCanopy1, smoothstep(0.15, 0.85, v));',
    '  float headAmt = uKind == 2.0 ? 0.8 : (uKind == 3.0 ? 0.3 : 0.35);',
    '  col = mix(col, uHead, smoothstep(0.5, 0.95, mid*0.7 + clump*0.4) * headAmt);',
    // rape: green shows through the yellow in patches
    '  if (uKind == 2.0) col = mix(col, uCanopy0*1.4, smoothstep(0.55, 0.85, noise(q*0.9 + 4.0))*0.4);',
    // maize: dark gaps between the 75 cm rows
    '  if (uKind == 3.0) { float rw = abs(fract(p.x/0.75) - 0.5)*2.0;',
    '    col *= 1.0 - 0.32*smoothstep(0.5, 0.95, 1.0 - rw)*(1.0 - smoothstep(0.08, 0.22, fp)); }',
    // drill rows, 12.5 cm, for the small grains
    '  if (uKind < 2.0 || uKind == 4.0) col *= 1.0 - 0.06*(0.5 + 0.5*sin(q.x*50.27))*(1.0 - smoothstep(0.012, 0.04, fp));',
    '  col *= 0.93 + 0.09*clump + 0.22*fine;',
    // ears at whatever scale is on screen: two octaves tied to the pixel
    // size and cross-faded, so mid zooms keep a fine, still texture
    '  if (fp > 0.02 && fp < 0.25) {',
    '    float lvl = log2(0.3/fp), o0 = floor(lvl), fr = lvl - o0, f0 = exp2(o0);',
    '    float ear = mix(noise(q*f0*1.6), noise(q*f0*3.2 + 5.3), fr);',
    '    col *= 1.0 + 0.2*(ear - 0.5)*smoothstep(0.02, 0.035, fp)*(1.0 - smoothstep(0.15, 0.25, fp));',
    '  }',
    // a gust bends the stalks over: paler stems and undersides show
    '  col = mix(col, col*1.2 + vec3(0.075, 0.07, 0.05), gust*0.85);',
    '  return col; }',

    // ---- near: real geometry. Each returns premultiplied colour + coverage and
    // the shadow its parts throw on the canopy below. ----
    'void over(inout vec4 acc, inout float topZ, vec3 col, float cov, float z){',
    '  if (z > topZ) { acc.rgb = col*cov + acc.rgb*(1.0 - cov); acc.a = cov + acc.a*(1.0 - cov); topZ = z; }',
    '  else { acc.rgb += col*cov*(1.0 - acc.a); acc.a += cov*(1.0 - acc.a); } }',

    // wheat (kind 0) and barley (kind 1) ears
    'vec4 ears(vec2 p, float fp, float gust, vec2 sunAz, float tanE, out float shade){',
    '  float s = uSpacing; vec2 g = floor(p/s);',
    '  vec4 acc = vec4(0.0); float topZ = -1.0; shade = 0.0;',
    '  float lean = atan(uWind.y, uWind.x);',
    '  vec2 sOff = sunAz * min(0.05/max(tanE, 0.1), 0.25);',
    '  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {',
    '    vec2 c = g + vec2(float(i), float(j));',
    '    vec2 h = hash2(c); float z = hash(c + 5.1);',
    '    vec2 ctr = (c + 0.5 + (h - 0.5)*0.85)*s + uWind*(gust*0.04 + 0.008*sin(uTime*2.3 + h.y*31.0));',
    '    float ang = lean + (h.x - 0.5)*2.6;',
    '    vec2 dir = vec2(cos(ang), sin(ang));',
    '    float L = uHeadLen*(0.75 + 0.5*h.y);',
    '    vec2 a = ctr - dir*L*0.5, b = ctr + dir*L*0.5;',
    '    vec2 ds = segH(p + sOff, a, b);',
    '    shade = max(shade, smoothstep(fp, -fp, ds.x - uHeadW*0.5)*0.32);',
    '    vec2 dh = segH(p, a, b);',
    '    float prof = uKind == 1.0 ? 0.55 + 0.45*sin(dh.y*3.1416) : 0.45 + 0.55*sqrt(sin(dh.y*3.1416));',
    '    float w = uHeadW*0.5*prof;',
    '    float cov = smoothstep(fp, -fp, dh.x - w);',
    '    if (cov > 0.001) {',
    '      vec2 nrm = vec2(-dir.y, dir.x);',
    '      float side = clamp(dot(p - mix(a, b, dh.y), nrm)/max(w, 1e-4), -1.0, 1.0);',
    '      float lit = 0.8 + 0.32*side*dot(nrm, sunAz) + 0.12*(1.0 - abs(side));',
    // spikelets: the grain rows along the ear
    '      float spk = 0.86 + 0.14*sin(dh.y*L/0.0062 + side*1.2);',
    '      over(acc, topZ, uHead*lit*spk*(0.86 + 0.26*h.x)*(0.85 + 0.15*z), cov, z);',
    '    }',
    '    if (uKind == 1.0) {',  // barley: long awns fanning from the ear
    '      for (int k = -1; k <= 1; k++) {',
    '        float aa = ang + float(k)*0.2 + (h.y - 0.5)*0.25;',
    '        vec2 da = segH(p, b - dir*L*0.3, b + vec2(cos(aa), sin(aa))*L*1.7);',
    '        float ac = smoothstep(fp, -fp, da.x - 0.0011)*(1.0 - da.y*0.55)*0.8;',
    '        if (ac > 0.001) over(acc, topZ, uHead*1.06*(0.9 + 0.12*z), ac, z - 0.01);',
    '      }',
    '    }',
    '  }',
    '  return acc; }',

    // oilseed rape (kind 2): clusters of four-petalled flowers
    'vec4 flowers(vec2 p, float fp, float gust, vec2 sunAz, float tanE, out float shade){',
    '  float s = uSpacing; vec2 g = floor(p/s);',
    '  vec4 acc = vec4(0.0); float topZ = -1.0; shade = 0.0;',
    '  vec2 sOff = sunAz * min(0.04/max(tanE, 0.1), 0.2);',
    '  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {',
    '    vec2 c = g + vec2(float(i), float(j));',
    '    vec2 h = hash2(c);',
    '    vec2 ctr = (c + 0.5 + (h - 0.5)*0.7)*s + uWind*(gust*0.05 + 0.01*sin(uTime*1.7 + h.x*20.0));',
    '    for (int k = 0; k < 7; k++) {',
    '      vec2 hk = hash2(c*7.3 + float(k));',
    '      vec2 fpos = ctr + (hk - 0.5)*0.12;',
    '      float r = 0.014 + 0.010*hk.x;',
    '      vec2 v = p - fpos;',
    '      shade = max(shade, smoothstep(fp, -fp, length(v + sOff) - r)*0.45);',
    '      float th = atan(v.y, v.x) + hk.y*6.283;',
    '      float rr = r*(0.78 + 0.22*cos(th*4.0));',
    '      float cov = smoothstep(fp, -fp, length(v) - rr);',
    '      if (cov > 0.001) {',
    '        float lit = 0.86 + 0.24*dot(v/max(length(v), 1e-5), sunAz)*(length(v)/r);',
    '        vec3 col = uHead*lit*(0.9 + 0.15*hk.y);',
    '        col = mix(col, uHead*vec3(0.92, 0.7, 0.3), smoothstep(r*0.35, 0.0, length(v)));',
    '        over(acc, topZ, col, cov, hk.x + float(k)*0.01);',
    '      }',
    '    }',
    '  }',
    '  return acc; }',

    // maize (kind 3): two-ranked leaves arching out of each plant, tassel on top
    'vec4 maize(vec2 p, float fp, float gust, vec2 sunAz, out float shade){',
    '  shade = 0.0;',
    '  float rs = 0.75, ps = uSpacing;',
    '  float r0 = floor(p.x/rs + 0.5), k0 = floor(p.y/ps);',
    '  vec4 acc = vec4(0.0); float topZ = -1.0;',
    '  for (int dr = -1; dr <= 1; dr++) {',
    '    float rx = (r0 + float(dr))*rs;',
    '    for (int dk = -4; dk <= 4; dk++) {',
    '      float kk = k0 + float(dk);',
    '      vec2 h = hash2(vec2(rx, kk));',
    '      vec2 c = vec2(rx + (h.x - 0.5)*0.06, (kk + 0.5)*ps + (h.y - 0.5)*0.06);',
    '      vec2 v = p - c;',
    '      float r = length(v);',
    '      if (r > 0.85) continue;',
    '      for (int l = 0; l < 5; l++) {',
    '        float fl = float(l);',
    '        vec2 hl = hash2(vec2(kk*3.1 + fl, rx + 0.37));',
    '        float ang = 1.5708*0.15 + mod(fl, 2.0)*3.1416 + (hl.x - 0.5)*1.4 + h.x*6.283;',
    '        vec2 ld = normalize(vec2(cos(ang), sin(ang)) + uWind*(gust*0.3 + 0.03*sin(uTime*1.3 + hl.y*9.0)));',
    '        float len = 0.42 + 0.38*hl.y;',
    '        float along = dot(v, ld);',
    '        if (along < 0.0 || along > len) continue;',
    '        float t = along/len;',
    '        float lat = dot(v, vec2(-ld.y, ld.x)) - 0.07*t*t*(hl.x - 0.5)*4.0;',
    '        float w = 0.046*sin(3.1416*min(t*1.12, 1.0))*(0.8 + 0.3*hl.y) + 0.003;',
    '        float cov = smoothstep(fp, -fp, abs(lat) - w);',
    '        if (cov <= 0.001) continue;',
    '        float side = clamp(lat/w, -1.0, 1.0);',
    '        float lit = 0.72 + 0.3*side*dot(vec2(-ld.y, ld.x), sunAz) + 0.28*(1.0 - t);',
    '        float rib = smoothstep(0.22, 0.0, abs(side))*0.16;',
    '        vec3 col = mix(uCanopy1, uHead, 0.3 + 0.55*(1.0 - t))*(lit + rib)*(0.88 + 0.22*hl.x);',
    '        over(acc, topZ, col, cov, (1.0 - t*0.75)*(0.85 + 0.15*h.y));',
    '      }',
    '      float tc = smoothstep(fp, -fp, r - 0.045)*(0.55 + 0.45*noise(v*120.0));',
    '      if (tc > 0.001) over(acc, topZ, vec3(0.80, 0.72, 0.48)*(0.9 + 0.2*h.y), tc, 2.0);',
    '    }',
    '  }',
    '  return acc; }',

    // tall grass (kind 4): blades and feathery seed heads
    'vec4 grassTop(vec2 p, float fp, float gust, vec2 sunAz, out float shade){',
    '  float s = uSpacing; vec2 g = floor(p/s);',
    '  vec4 acc = vec4(0.0); float topZ = -1.0; shade = 0.0;',
    '  float lean = atan(uWind.y, uWind.x);',
    '  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {',
    '    vec2 c = g + vec2(float(i), float(j));',
    '    vec2 h = hash2(c); float z = hash(c + 2.7);',
    '    vec2 ctr = (c + 0.5 + (h - 0.5)*0.9)*s + uWind*(gust*0.03 + 0.006*sin(uTime*3.1 + h.x*40.0));',
    '    float ang = lean + (h.y - 0.5)*3.0;',
    '    vec2 dir = vec2(cos(ang), sin(ang));',
    '    float L = 0.06 + 0.05*h.x;',
    '    vec2 dh = segH(p, ctr - dir*L*0.5, ctr + dir*L*0.5);',
    '    float cov = smoothstep(fp, -fp, dh.x - 0.0024*(1.0 - dh.y*0.7));',
    '    if (cov > 0.001) over(acc, topZ, uCanopy1*(1.05 + 0.3*h.y)*(0.9 + 0.2*dh.y), cov, z);',
    '    if (hash(c + 9.0) > 0.62) {',
    '      vec2 tip = ctr + dir*L*0.5;',
    '      vec2 dd = segH(p, tip - dir*0.005, tip + dir*0.04);',
    '      float hc = smoothstep(fp, -fp, dd.x - 0.006*sin(3.1416*dd.y))*(0.6 + 0.4*noise(p*400.0));',
    '      if (hc > 0.001) over(acc, topZ, uHead*(0.85 + 0.25*h.y), hc, z + 0.5);',
    '    }',
    '  }',
    '  return acc; }',

    // the close-up crop canopy: dark depths, then whatever sits on top
    'vec3 canopyNear(vec2 p, float fp, float gust, vec2 sunAz, float tanE){',
    '  float shade = 0.0; vec4 top;',
    '  if (uKind == 2.0) top = flowers(p, fp, gust, sunAz, tanE, shade);',
    '  else if (uKind == 3.0) top = maize(p, fp, gust, sunAz, shade);',
    '  else if (uKind == 4.0) top = grassTop(p, fp, gust, sunAz, shade);',
    '  else top = ears(p, fp, gust, sunAz, tanE, shade);',
    '  vec3 depth = mix(uCanopy0, uCanopy1*0.85, 0.35 + 0.4*noise(p*14.0));',
    '  if (uKind == 2.0) depth = mix(uCanopy0*1.3, uHead*0.62, 0.3 + 0.5*noise(p*9.0));',
    '  return depth*(1.0 - shade)*(1.0 - top.a) + top.rgb; }',

    // laid crop albedo: noise smeared along the local lay direction d (a tiny
    // line-integral convolution), so streaks follow curves as well as lines
    'float lic(vec2 p, vec2 d, float f, float len){ float s = 0.0;',
    '  for (int k = -3; k <= 3; k++) s += noise((p + d*(float(k)*len))*f);',
    '  return clamp((s/7.0 - 0.5)*2.4 + 0.5, 0.0, 1.0); }',
    // Light on a lying stalk (Kajiya-Kay hair shading). A flattened stalk is
    // a thin cylinder along the lay, raised a little toward its head. Its
    // brightness depends on the angle between the stalk and the sun, which is
    // why the halves of a swirl read light and dark in aerial photographs.
    'vec2 strawLight(vec2 d, float tilt){',
    '  vec3 a = normalize(vec3(d*cos(tilt), sin(tilt)));',
    '  vec3 l = uSun, h = normalize(l + vec3(0.0, 0.0, 1.0));',
    '  float tl = dot(a, l), th = dot(a, h);',
    '  float diff = sqrt(max(0.0, 1.0 - tl*tl));',
    '  float spec = pow(sqrt(max(0.0, 1.0 - th*th)), 24.0);',
    '  return vec2(diff, spec); }',

    'vec3 laidFar(vec2 p, vec2 d, float fp, vec2 sunAz){',
    '  float s1 = lic(p, d, 1.6, 0.45);',
    // stalk bundles: the streaks you see in an aerial photo, following the lay
    '  float s2 = mix(0.5, lic(p, d, 4.0, 0.2), 1.0 - smoothstep(0.03, 0.09, fp));',
    '  float s3 = mix(0.5, lic(p, d, 11.0, 0.08), 1.0 - smoothstep(0.012, 0.03, fp));',
    // combed lines at whatever scale is on screen: noise smeared along the
    // lay at a frequency tied to the pixel size, two octaves blended so the
    // pattern holds still while zooming
    '  float s4 = 0.5;',
    '  if (fp > 0.003 && fp < 0.2) {',
    '    float lvl = log2(0.28/fp), o0 = floor(lvl), fr = lvl - o0;',
    '    float f0 = exp2(o0), f1 = f0*2.0;',
    '    s4 = mix(lic(p, d, f0, 2.4/f0), lic(p, d, f1, 2.4/f1), fr);',
    '  }',
    '  float s = s1*0.3 + s2*0.25 + s3*0.15 + s4*0.3;',
    '  vec2 sl = strawLight(d, 0.18);',
    '  float k = mix(1.5, 0.75, smoothstep(0.02, 0.15, fp));',   // streaks read stronger up close
    '  float tone = clamp(0.32 + (s - 0.5)*k + (sl.x - 0.55)*0.9 + sl.y*0.35, 0.0, 1.0);',
    '  vec3 col = mix(uLaid0, uLaid1, tone);',
    '  return col * (0.94 + 0.08*noise(p*0.15)); }',

    // Close up: individual stalks, each lying along the lay from its base to
    // its head, in three overlapping layers. Each layer is cut into rows
    // across the lay; every row holds a run of stalks of random length that
    // end in an ear (wheat, barley, grass), pods and flowers (rape) or a leaf
    // tip (maize). The stalk frame is taken relative to a nearby anchor so it
    // follows curved lays; two staggered anchor grids are cross-faded.
    'vec4 stalkLayer(vec2 p, vec2 d, vec2 anchor, float w, float seed, float fp){',
    '  vec2 n = vec2(-d.y, d.x), q = p - anchor;',
    '  float u = dot(q, d), v = dot(q, n);',
    '  float row = floor(v/w), hr = hash(vec2(row, seed));',
    '  float len = (uKind == 3.0 ? 1.4 : uHeight*0.75)*(0.55 + 0.6*hr);',
    '  float uu = u + hr*13.7, seg = floor(uu/len), fu = fract(uu/len);',
    '  float hs = hash(vec2(row*1.7 + seg, seed));',
    // heads tremble in the wind, more toward the tip
    '  float sway = sin(uTime*(5.0 + 3.0*hs) + row*1.3)*uGust*0.25*fu*fu;',
    '  float fv = fract(v/w) - 0.5 + sway;',
    '  float headL = uKind == 3.0 ? 0.0 : uHeadLen/len;',
    '  float inHead = smoothstep(1.0 - headL - 0.02, 1.0 - headL, fu);',
    '  float halfW = mix(0.36, 0.5*uHeadW/w, inHead);',
    '  if (uKind == 3.0) halfW = 0.46*(1.0 - smoothstep(0.7, 1.0, fu)*0.8);',
    // the head swells and tapers; the stalk is a cylinder
    '  float prof = inHead > 0.0 ? sin(3.1416*clamp((fu - (1.0 - headL))/max(headL, 1e-3), 0.0, 1.0)) : 1.0;',
    '  halfW *= mix(1.0, 0.35 + 0.65*prof, inHead);',
    '  float aaw = fp/w;',
    '  float cov = smoothstep(halfW + aaw, halfW - aaw, abs(fv)) * smoothstep(0.0, 0.03, fu) * step(0.18, hs);',
    '  float side = clamp(fv/max(halfW, 1e-3), -1.0, 1.0);',
    '  float body = sqrt(max(0.0, 1.0 - side*side));',
    '  vec2 sl = strawLight(normalize(d + n*(hs - 0.5)*0.12), 0.12 + 0.2*fu);',
    '  float lit = 0.35 + 0.65*sl.x*(0.55 + 0.45*body) + 0.4*sl.y*body + 0.12*side*dot(n, normalize(uSun.xy + 1e-5));',
    '  vec3 col = uStalk*(0.85 + 0.3*hs);',
    '  if (uKind == 2.0) col = mix(col, uHead*0.95, inHead*step(0.55, hash(vec2(seg, row))));',
    '  else col = mix(col, uHead, inHead);',
    '  if (uKind == 0.0 || uKind == 1.0) col *= mix(1.0, 0.86 + 0.14*sin(fu*len/0.0062), inHead);',
    '  return vec4(col*lit, cov); }',

    'vec3 laidNear(vec2 p, vec2 d, float fp, vec2 sunAz){',
    '  float w = uKind == 3.0 ? 0.06 : uStalkW*2.2, T = 1.2;',
    '  vec2 A = (floor(p/T) + 0.5)*T, B = floor(p/T + 0.5)*T;',
    '  vec2 fa = abs(p - A)/(0.5*T), fb = abs(p - B)/(0.5*T);',
    '  float wa = 1.0 - max(fa.x, fa.y), wb = 1.0 - max(fb.x, fb.y);',
    '  float ka = wa/(wa + wb + 1e-4);',
    '  vec2 n = vec2(-d.y, d.x);',
    // under the stalks: shadowed straw and a little soil
    '  vec3 col = mix(uLaid0*0.42, uSoil*0.7, 0.3*noise(p*30.0));',
    '  for (int L = 0; L < 3; L++) {',
    '    float fl = float(L);',
    '    vec2 dl = normalize(d + n*(fl - 1.0)*0.07);',
    '    vec4 a = stalkLayer(p, dl, A, w, fl*3.1 + 1.0, fp);',
    '    vec4 b = stalkLayer(p, dl, B, w, fl*3.1 + 2.0, fp);',
    '    vec4 s = mix(b, a, ka);',
    '    float shade = 0.72 + 0.14*fl;',   // lower layers sit in the shade of the upper ones
    '    col = mix(col*(1.0 - 0.25*s.a), s.rgb*shade, s.a);',
    '  }',
    '  return col; }',

    '// ---- the farmland around the home field (both views) ----',
    '// stripes that fade to their mean once they are finer than a pixel or two',
    'float stripeAA(float x, float period, float fp){',
    '  float f = 0.5 + 0.5*cos(x*6.2832/period);',
    '  return mix(f, 0.5, smoothstep(period*0.18, period*0.45, fp)); }',
    '// a thin line every \'period\' (e.g. tramlines, windrows): 1 on the line',
    'float lineAA(float x, float period, float halfW, float fp){',
    '  float d = abs(fract(x/period + 0.5) - 0.5)*period;',
    '  float w = max(halfW, fp*0.7);',
    '  return (1.0 - smoothstep(w - fp, w + fp, d)) * min(1.0, halfW/w); }',
    'vec3 neighbour(vec2 p, vec2 tile, float fp, float gust){',
    '  float F = uField;',
    '  vec2 lp = p - tile*F;',
    '  float h0 = hash(tile + 3.7), h1 = hash(tile + 11.3), h2 = hash(tile + 27.9);',
    '  float kind = floor(h0*5.0);',
    '  // rows run along x or y; within ~12 m of the hedge the tractor turned, so the',
    '  // headland rows run around the field, parallel to the nearest edge',
    '  bool ax = h1 > 0.5;',
    '  float ex = min(lp.x, F - lp.x), ey = min(lp.y, F - lp.y), eh = min(ex, ey);',
    '  float HW = 12.0 + 6.0*h2;',
    '  float head = 1.0 - smoothstep(HW - 0.6, HW + 0.6, eh);',
    '  float across = mix(ax ? lp.x : lp.y, eh, head);',
    '  float along = mix(ax ? lp.y : lp.x, ex < ey ? lp.y : lp.x, head);',
    '  // broad patches: soil and moisture differ across a field',
    '  float big = fbm3(p*0.011 + h2*40.0), mid = noise(p*0.08);',
    '  vec3 c;',
    '  if (kind < 1.0) {',
    '    // pasture: grazed grass, darker tussocks, sheep tracks, a few sheep',
    '    c = mix(vec3(0.21,0.30,0.10), vec3(0.34,0.44,0.16), big*0.7 + mid*0.3);',
    '    c *= 0.86 + 0.24*noise(p*0.9);',
    '    float tus = smoothstep(0.6, 0.85, noise(p*0.55 + 3.1));',
    '    c = mix(c, c*vec3(0.78, 0.86, 0.7), tus*0.6);',
    '    float track = 1.0 - smoothstep(0.004, 0.012 + fp*0.004, abs(noise(p*0.018 + h1*9.0) - 0.5));',
    '    c = mix(c, vec3(0.40,0.42,0.24), track*0.45);',
    '    vec2 sc = floor(p/7.0), sj = hash2(sc + h0*13.0);',
    '    if (sj.x > 0.93) { vec2 sp = (sc + 0.25 + 0.5*sj)*7.0; float r = length((p - sp)*vec2(1.0, 1.5));',
    '      float body = 1.0 - smoothstep(0.42 - fp, 0.42 + fp, r);',
    '      float sh = 1.0 - smoothstep(0.42 - fp, 0.42 + fp, length((p - sp - vec2(0.35, 0.25))*vec2(1.0, 1.5)));',
    '      c *= 1.0 - 0.35*sh*(1.0 - body); c = mix(c, vec3(0.80,0.78,0.70), body); }',
    '    c = mix(c, c*1.12 + vec3(0.03), gust*0.5);',
    '  } else if (kind < 2.0) {',
    '    // hay meadow, freshly mown: light and dark bands where the mower went up',
    '    // and back, and the cut grass raked into windrows',
    '    float band = step(0.5, fract(across/(2.6*2.0)));',
    '    c = mix(vec3(0.33,0.43,0.16), vec3(0.45,0.52,0.22), big*0.6 + mid*0.4);',
    '    c *= mix(0.92, 1.08, mix(band, 0.5, smoothstep(0.6, 1.6, fp)));',
    '    float wr = lineAA(across, 7.5, 0.55, fp);',
    '    c = mix(c, vec3(0.55,0.54,0.30)*(0.9 + 0.2*noise(p*vec2(3.0, 0.5))), wr*(1.0 - head)*step(0.5, h2));',
    '  } else if (kind < 3.0) {',
    '    // ploughed or drilled soil: furrows, wider plough lands, damp hollows',
    '    c = mix(vec3(0.28,0.21,0.14), vec3(0.44,0.34,0.23), big);',
    '    c *= 0.88 + 0.22*mid;',
    '    c *= 0.84 + 0.3*stripeAA(across + (noise(p*0.2) - 0.5)*0.4, 0.34, fp);',
    '    c *= 0.94 + 0.1*stripeAA(across, 28.0, fp);',
    '    // drilled: a green haze in rows, and tramlines',
    '    float drilled = step(0.55, h2);',
    '    float rows = stripeAA(across, 0.125, fp);',
    '    c = mix(c, mix(c, vec3(0.30,0.38,0.14), 0.45 + 0.3*rows), drilled*(0.35 + 0.4*big));',
    '    float tr = lineAA(across - 0.9, 24.0, 0.22, fp) + lineAA(across + 0.9, 24.0, 0.22, fp);',
    '    c = mix(c, vec3(0.30,0.23,0.15), min(tr, 1.0)*drilled*(1.0 - head)*0.8);',
    '  } else if (kind < 4.0) {',
    '    // stubble after harvest: pale straw rows, straw swaths, round bales',
    '    c = mix(vec3(0.62,0.54,0.36), vec3(0.78,0.70,0.50), big*0.7 + mid*0.3);',
    '    c *= 0.9 + 0.12*stripeAA(across, 0.125, fp);',
    '    c = mix(c, c*vec3(0.85,0.95,0.75), smoothstep(0.55, 0.8, noise(p*0.05 + 7.0))*0.35);   // green regrowth',
    '    float swathX = across/6.5;',
    '    float sw = lineAA(across, 6.5, 0.7, fp);',
    '    float baled = step(0.5, h1*2.0 - floor(h1*2.0));',
    '    c = mix(c, vec3(0.86,0.78,0.55)*(0.9 + 0.15*noise(p*vec2(2.0, 0.3))), sw*(1.0 - head)*(1.0 - baled)*0.8);',
    '    // bales sit along the old swath lines',
    '    float row = floor(swathX + 0.5), cell = floor(along/34.0);',
    '    vec2 bh = hash2(vec2(row, cell) + h0*7.0);',
    '    if (baled > 0.5 && bh.x > 0.45 && head < 0.5) {',
    '      float bAlong = (cell + 0.2 + 0.6*bh.y)*34.0, bAcross = row*6.5;',
    '      vec2 d = vec2(along - bAlong, across - bAcross);',
    '      float r = length(d), b = 1.0 - smoothstep(0.75 - fp, 0.75 + fp, r);',
    '      float s = 1.0 - smoothstep(0.75 - fp, 0.75 + fp, length(d - vec2(0.6)));',
    '      c *= 1.0 - 0.35*s*(1.0 - b);',
    '      c = mix(c, vec3(0.80,0.70,0.45)*(0.85 + 0.25*clamp(-d.x - d.y, -1.0, 1.0)), b);',
    '    }',
    '  } else {',
    '    // ripening cereal next door: drill rows, tramlines, the wind\'s sheen',
    '    c = mix(vec3(0.66,0.56,0.30), vec3(0.80,0.70,0.42), big*0.6 + mid*0.4);',
    '    c = mix(c, vec3(0.52,0.52,0.26), smoothstep(0.6, 0.85, fbm3(p*0.02 + 5.0))*0.4);   // later, greener patches',
    '    c *= 0.92 + 0.1*stripeAA(across, 0.125, fp);',
    '    float tr = lineAA(across - 0.9, 24.0, 0.2, fp) + lineAA(across + 0.9, 24.0, 0.2, fp);',
    '    c = mix(c, vec3(0.40,0.33,0.21), min(tr, 1.0)*(1.0 - head)*0.7);',
    '    c = mix(c, c*1.18 + vec3(0.05,0.045,0.03), gust*0.75);',
    '  }',
    '  return c; }',
    '',
    '// ---- hedgerows: rows of round bushes with trees standing in them ----',
    '// One hedge line: s runs along it, u across it (0 on the field boundary).',
    '// Returns height, the height\'s slope along s and across u, and a clump id.',
    'vec2 nGrad(vec2 q){ return vec2(noise(q + vec2(0.15, 0.0)) - noise(q - vec2(0.15, 0.0)), noise(q + vec2(0.0, 0.15)) - noise(q - vec2(0.0, 0.15)))/0.3; }',
    'vec4 hedgeLine(float s, float u, float line){',
    '  vec4 best = vec4(0.0);',
    '  float c0 = floor(s/2.6);',
    '  for (int i = -1; i <= 1; i++) {',
    '    float c = c0 + float(i); vec2 h = hash2(vec2(c, line));',
    '    if (h.x < 0.05) continue;                                // the odd gap',
    '    float sc = (c + 0.5)*2.6 + (h.y - 0.5)*1.2, uc = (h.x - 0.5)*1.8;',
    '    float r = 1.9 + 1.1*h.y, H = 2.6 + 1.2*h.x;',
    '    vec2 d = vec2(s - sc, u - uc); r *= 0.8 + 0.4*noise(vec2(s, u)*1.1 + c*3.1); float q = dot(d, d)/(r*r);',
    '    if (q < 1.0) { float k = sqrt(1.0 - q), hh = H*k;',
    '      if (hh > best.x) best = vec4(hh, -H*d/(r*r*max(k, 0.2)), h.x + c*0.37); }',
    '  }',
    '  float t0 = floor(s/20.0);',
    '  for (int i = -1; i <= 1; i++) {',
    '    float c = t0 + float(i); vec2 h = hash2(vec2(c, line + 41.0));',
    '    if (h.x > 0.6) continue;                                 // a tree in about 6 of 10 stretches',
    '    float sc = (c + 0.5)*20.0 + (h.y - 0.5)*10.0, uc = (h.y - 0.5)*3.0;',
    '    float r = 4.5 + 3.5*h.y, H = 8.0 + 6.0*h.x;',
    '    vec2 d = vec2(s - sc, u - uc); r *= 0.82 + 0.3*noise(vec2(s, u)*0.45 + c*5.7) + 0.1*noise(vec2(s, u)*1.6); float q = dot(d, d)/(r*r);',
    '    if (q < 1.0) { float k = sqrt(1.0 - q), hh = H*k;',
    '      if (hh > best.x) best = vec4(hh, -H*d/(r*r*max(k, 0.2)), 10.0 + h.y + c*0.53); }',
    '  }',
    '  return best; }',
    '// height of hedge or tree at p (0 off the hedge), slope in world x/y, clump id',
    'vec4 hedgeAt(vec2 p){',
    '  float X = floor(p.x/uField + 0.5)*uField, Y = floor(p.y/uField + 0.5)*uField;',
    '  vec4 a = vec4(0.0), b = vec4(0.0);',
    '  if (abs(p.x - X) < 11.0) { vec4 v = hedgeLine(p.y, p.x - X, X*0.013 + 1.7); a = vec4(v.x, v.z, v.y, v.w); }',
    '  if (abs(p.y - Y) < 11.0) { vec4 v = hedgeLine(p.x, p.y - Y, Y*0.017 + 5.3); b = v; }',
    '  return a.x > b.x ? a : b; }',

    // Wind over a crop arrives as separate gusts: a broad patch of stronger
    // air (tens of metres across) sweeps over one part of the field at near
    // wind speed, swells and dies, and the next one turns up somewhere else
    // after a quiet spell. Each has its own size, strength, path and timing.
    // Inside a gust the stalks bow and shimmer in a broken, patchy texture;
    // between gusts the field is almost still.
    'float gustField(float along, float across, float t){',
    '  vec2 cs = vec2(150.0, 110.0);',
    '  vec2 q = vec2(along - t*1.5, across + 10.0*sin(along*0.006 + t*0.03));',
    '  vec2 c0 = floor(q/cs);',
    '  float g = 0.0;',
    '  for (int j = -1; j <= 1; j++) for (int i = -3; i <= 1; i++){',
    '    vec2 c = c0 + vec2(float(i), float(j));',
    '    vec2 h = hash2(c);',
    '    float per = 16.0 + 22.0*h.x;',
    '    float tt = t/per + h.y*11.0;',
    '    float k = floor(tt), ph = fract(tt);',
    '    vec2 r = hash2(c + k*vec2(17.13, 31.71));',
    '    float r3 = hash(c*3.7 + k*5.3);',
    '    if (r3 < 0.86 - 0.28*clamp(uGust, 0.0, 1.4)) continue;',   // most cells stay calm; stronger wind, more gusts
    '    float str = 0.55 + 0.6*r.x;',
    '    float size = 0.7 + 0.7*r.y;',
    '    float run = (110.0 + 160.0*fract(r3*7.3))*ph;',  // sweeps 110-270 m while it lasts
    '    vec2 ctr = (c + vec2(0.05 + 0.3*r.x, 0.2 + 0.6*r.y))*cs + vec2(run, (r.x - 0.5)*30.0*ph);',
    '    vec2 d = q - ctr;',
    '    float len = size*(16.0 + 26.0*ph);',
    '    float wid = size*(14.0 + 24.0*ph) * (1.0 + 0.3*clamp(-d.x/len, -1.0, 1.0));',
    '    float lx = d.x > 0.0 ? d.x*2.2 : d.x;',            // sharp leading edge, long fading tail
    '    float e = exp(-(lx*lx)/(len*len) - (d.y*d.y)/(wid*wid));',
    '    float life = smoothstep(0.0, 0.25, ph) * (1.0 - smoothstep(0.5, 1.0, ph));',
    '    g = max(g, str*life*e);',
    '  }',
    '  return g; }',
    // the broken shimmer inside a gust: patchy, not rolling bands
    'float ripple(float along, float across, float t){',
    '  float w = across + 4.0*noise(vec2(along*0.04, across*0.04 + 4.1));',
    '  float a = noise(vec2(along*0.22 - t*2.6, w*0.22));',
    '  float b = noise(vec2(along*0.9 - t*5.0, w*0.7 + 9.1));',
    '  return smoothstep(0.3, 0.8, a)*0.55 + b*0.45; }',
    'float windAt(float along, float across, float t, out float slope){',
    '  float g = gustField(along, across, t);',
    '  float n = noise(vec2(along*0.02 - t*0.04, across*0.02));',
    '  float r0 = ripple(along, across, t), r1 = ripple(along - 1.5, across, t);',
    '  float amp = 0.025 + 0.035*n + g;',
    '  slope = amp*(r0 - r1)*0.5;',
    '  return clamp((g*(0.6 + 0.4*r0) + amp*r0*0.2)*uGust*1.3, 0.0, 1.0); }',

    'void main(){',
    '  vec2 sp = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);',
    '  vec2 p = uOrigin + sp*uMpp;',
    '  float fp = uMpp;',
    '  vec2 sunAz = normalize(uSun.xy + vec2(1e-5));',
    '  float tanE = uSun.z / max(length(uSun.xy), 1e-3);',
    '  float t = uTime;',

    // wind: rolling waves of bent stalks, travelling downwind
    '  vec2 wd = uWind, wp = vec2(-wd.y, wd.x);',
    '  float along = dot(p, wd), across = dot(p, wp);',
    // the face of each ripple tips toward or away from the sun
    '  float slope; float gust = windAt(along, across, t, slope);',

    '  vec2 tile = floor(p / uField);',
    '  vec2 lp = p - tile*uField;',
    '  float e = edgeDist(p);',
    '  bool home = tile.x == 0.0 && tile.y == 0.0;',
    '  vec3 albedo; float direct = 1.0, occl = 1.0;',

    '  if (home) {',
    '    vec2 jit = (vec2(noise(p*3.1), noise(p*3.1 + 7.7)) - 0.5) * 0.14;',
    '    vec4 L = lay(p + jit);',
    '    float la = smoothstep(0.3, 0.7, L.r);',
    '    vec2 d = L.gb*2.0 - 1.0; float dl = length(d); d = dl > 0.05 ? d/dl : vec2(1.0, 0.0);',
    '    vec3 st = canopyFar(p, fp, gust);',
    '    st *= 1.0 + slope*dot(wd, sunAz)*0.5;',
    '    float dW = 1.0 - smoothstep(uHeadW*0.35, uHeadW, fp);',
    '    if (dW > 0.0 && la < 0.99) st = mix(st, canopyNear(p, fp, gust, sunAz, tanE), dW);',
    // tramlines: pairs of wheel tracks 1.8 m apart, every 24 m
    '    float tx = mod(lp.x - 12.0, 24.0) - 12.0;',
    '    float hw = 0.2 + fp*0.5;',
    '    float tr = (1.0 - smoothstep(hw - fp, hw + fp, abs(abs(tx) - 0.9))) * smoothstep(6.0, 9.0, e) * uTram;',
    '    tr *= 0.75 + 0.25*noise(p*vec2(0.5, 2.0));',
    '    vec3 soil = uSoil * (0.85 + 0.25*noise(p*4.0));',
    '    st = mix(st, soil, tr*0.85);',
    '    vec3 ld = laidFar(p, d, fp, sunAz);',
    '    float dL = 1.0 - smoothstep(uStalkW*0.5, uStalkW*1.4, fp);',
    '    if (dL > 0.0 && la > 0.01) ld = mix(ld, laidNear(p, d, fp, sunAz), dL);',
    '    ld = mix(ld, soil*1.25, tr*0.2);',
    // the standing wall: lit face toward the sun, darker face away from it
    '    float toward = laid(p + sunAz*0.5), away = laid(p - sunAz*0.5);',
    '    st *= 1.0 + (0.20*toward - 0.16*away) * (1.0 - la);',
    // shadow cast by standing crop (0.95 m tall) onto the laid floor
    '    float sh = 0.0;',
    '    if (la > 0.01) {',
    '      float Ls = min(uHeight / max(tanE, 0.07), 16.0);',
    '      for (int i = 1; i <= 7; i++) { float f = float(i)/7.0;',
    '        sh = max(sh, (1.0 - laid(p + sunAz*Ls*f)) * (1.0 - f*0.35)); }',
    '      float ao = 0.0;',
    '      ao += 1.0 - laid(p + vec2(0.8, 0.0)); ao += 1.0 - laid(p - vec2(0.8, 0.0));',
    '      ao += 1.0 - laid(p + vec2(0.0, 0.8)); ao += 1.0 - laid(p - vec2(0.0, 0.8));',
    '      occl = mix(1.0, 1.0 - ao*0.09, la);',
    '    }',
    '    direct = mix(1.0, 1.0 - sh*0.62, la);',
    '    albedo = mix(st, ld, la);',
    '  } else {',
    '    albedo = neighbour(p, tile, fp, gust);',
    '  }',

    // grass margin, then the hedge on top
    '  float margin = 1.0 - smoothstep(4.5, 6.0, e + (noise(p*0.7) - 0.5)*1.5);',
    '  vec3 grass = mix(vec3(0.30,0.40,0.15), vec3(0.45,0.52,0.22), noise(p*0.6)) * (0.9 + 0.2*noise(p*3.0));',
    '  albedo = mix(albedo, grass, margin);',
    '  vec4 Hd = hedgeAt(p);',
    '  float hm = smoothstep(0.0, 0.35, Hd.x);',
    '  vec3 L3 = normalize(uSun);',
    '  if (hm > 0.0) {',
    // each bush and crown is a lit dome; leaf clumps break up its surface
    '    float tree = step(10.0, Hd.w);',
    '    vec2 bump = nGrad(p*mix(1.1, 0.7, tree))*mix(0.9, 1.3, tree) + nGrad(p*3.1 + 5.0)*0.55 + nGrad(p*7.3 + 1.0)*0.3;',   // leaf clumps as lit bumps
    '    vec3 n = normalize(vec3(-Hd.yz + bump, 1.0));',
    '    float ndl = max(dot(n, L3), 0.0) / max(L3.z, 0.25);',
    '    float leaf = fbm3(p*0.9 + Hd.w);',
    '    float hue = fract(Hd.w*7.13);',
    '    vec3 dark = mix(vec3(0.07,0.11,0.04), vec3(0.10,0.12,0.06), hue);',
    '    vec3 lite = mix(vec3(0.25,0.34,0.10), vec3(0.32,0.36,0.14), hue);',
    '    lite = mix(lite, vec3(0.20,0.30,0.11), tree*0.5);',
    '    albedo = mix(albedo, mix(dark, lite, 0.55 + 0.45*leaf), hm);',
    '    direct = mix(direct, clamp(ndl, 0.06, 1.6), hm);',
    '    occl = mix(occl, 0.55 + 0.45*clamp(Hd.x/mix(2.5, 6.0, tree), 0.0, 1.0), hm);',
    '  }',
    // shadows of hedges and trees: march toward the sun over their heights
    '  float Lmax = min(14.0 / max(tanE, 0.07), 55.0);',
    '  if (e < Lmax + 11.0 && uSun.z > 0.0) {',
    // evenly spaced steps (about 4 m, under a bush's width), jittered per
    // pixel so far shadows come out whole rather than as repeated stamps
    '    float hs = 0.0, jit = hash(gl_FragCoord.xy);',
    '    for (int i = 0; i < 14; i++) { float d = (float(i) + jit)/14.0*Lmax + 0.3;',
    '      hs = max(hs, smoothstep(0.0, 0.6 + d*0.03, hedgeAt(p + sunAz*d).x - Hd.x - d*tanE)); }',
    '    direct *= 1.0 - hs*0.8;',
    '  }',

    // cloud shadows drifting over
    '  float cl = fbm5(p*0.0055 + vec2(t*0.012, t*0.0042));',
    '  direct *= 1.0 - smoothstep(0.5, 0.7, cl)*0.55;',

    '  vec3 col = albedo * (uLight * direct * (0.55 + 0.45*uSun.z) + uAmb) * occl;',
    // moonlight: desaturate toward blue
    '  float lum = dot(col, vec3(0.3, 0.59, 0.11));',
    '  col = mix(col, vec3(lum)*vec3(0.62, 0.78, 1.15), uNight*0.5);',
    // filmic shoulder, mild warm grade, vignette, grain
    // softer shoulder so pale laid crop at noon keeps its streaks; applied
    // mostly to brightness, so bright wheat stays gold instead of olive
    '  float lumT = dot(col, vec3(0.3, 0.59, 0.11));',
    '  vec3 perC = col / (1.0 + col*0.45) * 1.274;',
    '  vec3 byLum = col * (1.274 / (1.0 + lumT*0.45));',
    '  col = mix(perC, byLum, 0.7);',
    '  col = pow(col, vec3(0.97, 0.99, 1.04));',
    '  vec2 uv = gl_FragCoord.xy / uRes;',
    '  col *= 1.0 - 0.3*pow(length(uv - 0.5)*1.3, 2.4);',
    '  col += (hash(gl_FragCoord.xy + fract(t)*97.0) - 0.5) * 0.018;',
    '  frag = vec4(col, 1.0);',
    '}'
  ].join('\n');
  // Shared with the 3D reveal (reveal3d.js), so both views have the same
  // noise and the same gusts.
  R.GLSL_BASE = FS.slice(FS.indexOf('float hash(vec2 p)'), FS.indexOf('vec4 lay(vec2 p)'));
  R.GLSL_WIND = FS.slice(FS.indexOf('float gustField('), FS.indexOf('void main(){'));
  R.GLSL_LAND = FS.slice(FS.indexOf('float stripeAA('), FS.indexOf('float gustField('));

  var gl, prog, tex, U = {}, uploaded = -1;

  function compile(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  R.init = function (canvas) {
    R.canvas = canvas;
    gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, alpha: false });
    if (!gl) return false;
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    ['uLay', 'uRes', 'uOrigin', 'uWind', 'uMpp', 'uTime', 'uField', 'uGust', 'uNight', 'uSun', 'uLight', 'uAmb',
      'uCanopy0', 'uCanopy1', 'uHead', 'uLaid0', 'uLaid1', 'uStalk', 'uSoil',
      'uKind', 'uHeight', 'uSpacing', 'uHeadLen', 'uHeadW', 'uStalkW', 'uTram'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, CC.laymap.SIZE, CC.laymap.SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.uniform1i(U.uLay, 0);
    return true;
  };

  R.wind = { angle: 0.55, strength: 0.85, level: null, lastT: 0 };
  // Wind strength. 'auto' follows the day as real wind does over farmland:
  // near calm at night and dawn (the air near the ground settles), rising
  // through the morning to a peak mid-afternoon, easing off toward dusk; and
  // each day of the year is a little windier or stiller than the last.
  var WIND_LEVELS = { calm: 0.28, breeze: 0.85, gusty: 1.3 };
  R.windTarget = function () {
    var s = CC.settings, fixed = WIND_LEVELS[s.wind];
    if (fixed) return fixed;
    var h = s.hour, day = 0.5 - 0.5 * Math.cos((h - 3) / 24 * Math.PI * 2);   // 0 at 03:00, 1 at 15:00
    var weather = 0.8 + 0.45 * fr(Math.sin(Math.floor(s.day) * 12.9898) * 43758.5453);
    return (0.25 + 0.85 * day * day) * weather;
  };
  // wind direction and strength for this moment (also used by the 3D view)
  R.tick = function (time) {
    var wa = R.wind.angle + 0.35 * Math.sin(time * 0.013);
    R.windDir = [Math.cos(wa), Math.sin(wa)];
    // the level eases toward its target, so a change of setting rolls in over a few seconds
    var dt = Math.max(0, Math.min(0.5, time - R.wind.lastT)); R.wind.lastT = time;
    var target = R.windTarget();
    R.wind.level = R.wind.level == null ? target : R.wind.level + (target - R.wind.level) * Math.min(1, dt * 0.6);
    R.wind.strength = R.wind.level;
    R.gust = R.wind.strength * (0.8 + 0.2 * Math.sin(time * 0.07));
    R.gustLocal = gustInView(time);
  };

  /* The shader's gust pattern (gustField) evaluated on the CPU at a few
     points of the view, so the sound of the wind swells when a gust is
     actually crossing the screen. Same hashes, so the timing matches. */
  function fr(x) { return x - Math.floor(x); }
  function hash(x, y) {
    var a = fr(x * 0.1031), b = fr(y * 0.1031), c = fr(x * 0.1031);
    var d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
    a += d; b += d; c += d;
    return fr((a + b) * c);
  }
  function gustField(along, across, t) {
    var qx = along - t * 1.5, qy = across + 10 * Math.sin(along * 0.006 + t * 0.03);
    var c0x = Math.floor(qx / 150), c0y = Math.floor(qy / 110), g = 0;
    for (var j = -1; j <= 1; j++) for (var i = -3; i <= 1; i++) {
      var cx = c0x + i, cy = c0y + j;
      var hx = hash(cx, cy), hy = hash(cx + 17.31, cy + 17.31);
      var per = 16 + 22 * hx, tt = t / per + hy * 11, k = Math.floor(tt), ph = tt - k;
      var rx = hash(cx + k * 17.13, cy + k * 31.71), ry = hash(cx + k * 17.13 + 17.31, cy + k * 31.71 + 17.31);
      var r3 = hash(cx * 3.7 + k * 5.3, cy * 3.7 + k * 5.3);
      if (r3 < 0.86 - 0.28 * Math.max(0, Math.min(1.4, R.gust))) continue;
      var str = 0.55 + 0.6 * rx, size = 0.7 + 0.7 * ry, run = (110 + 160 * fr(r3 * 7.3)) * ph;
      var dx = qx - ((cx + 0.05 + 0.3 * rx) * 150 + run), dy = qy - ((cy + 0.2 + 0.6 * ry) * 110 + (rx - 0.5) * 30 * ph);
      var len = size * (16 + 26 * ph), wid = size * (14 + 24 * ph) * (1 + 0.3 * Math.max(-1, Math.min(1, -dx / len)));
      var lx = dx > 0 ? dx * 2.2 : dx;
      var e = Math.exp(-(lx * lx) / (len * len) - (dy * dy) / (wid * wid));
      var life = sstep(0, 0.25, ph) * (1 - sstep(0.5, 1, ph));
      g = Math.max(g, str * life * e);
    }
    return g;
  }
  function sstep(a, b, x) { var k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); }
  function gustInView(t) {
    var cam = CC.camera, wd = R.windDir, sum = 0, top = 0;
    var vw = Math.min(cam.w * cam.mpp, 400), vh = Math.min(cam.h * cam.mpp, 400);
    var x0 = cam.x + cam.w * cam.mpp / 2, y0 = cam.y + cam.h * cam.mpp / 2;
    for (var j = -1; j <= 1; j++) for (var i = -1; i <= 1; i++) {
      var px = x0 + i * vw * 0.35, py = y0 + j * vh * 0.35;
      var g = gustField(px * wd[0] + py * wd[1], -px * wd[1] + py * wd[0], t);
      sum += g; top = Math.max(top, g);
    }
    return Math.min(1, 0.5 * top + 0.5 * sum / 9 * 2.5) * R.gust;
  }

  R.draw = function (time) {
    var cam = CC.camera, cv = R.canvas;
    var scale = cv.width / cam.w;
    if (uploaded !== CC.laymap.version) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      // only the rectangle that changed since the last frame
      var d = CC.laymap.take('2d');
      if (d) gl.texSubImage2D(gl.TEXTURE_2D, 0, d.x0, d.y0, d.x1 - d.x0, d.y1 - d.y0, gl.RGBA, gl.UNSIGNED_BYTE, CC.laymap.pixels(d));
      uploaded = CC.laymap.version;
    }
    gl.viewport(0, 0, cv.width, cv.height);
    var c = CC.crop();
    var lt = CC.sun.lighting(CC.settings.hour, CC.settings.day);
    R.current = lt;
    R.tick(time);
    gl.uniform2f(U.uRes, cv.width, cv.height);
    gl.uniform2f(U.uOrigin, cam.x, cam.y);
    gl.uniform1f(U.uMpp, cam.mpp / scale);
    gl.uniform1f(U.uTime, time);
    gl.uniform1f(U.uField, CC.FIELD);
    gl.uniform2f(U.uWind, R.windDir[0], R.windDir[1]);
    gl.uniform1f(U.uGust, R.gust);
    gl.uniform1f(U.uNight, lt.night);
    gl.uniform3fv(U.uSun, lt.sun);
    gl.uniform3fv(U.uLight, lt.light);
    gl.uniform3fv(U.uAmb, lt.amb);
    gl.uniform3fv(U.uCanopy0, c.canopy0); gl.uniform3fv(U.uCanopy1, c.canopy1); gl.uniform3fv(U.uHead, c.head);
    gl.uniform3fv(U.uLaid0, c.laid0); gl.uniform3fv(U.uLaid1, c.laid1); gl.uniform3fv(U.uStalk, c.stalk);
    gl.uniform3fv(U.uSoil, c.soil);
    gl.uniform1f(U.uKind, c.kind); gl.uniform1f(U.uHeight, c.height); gl.uniform1f(U.uSpacing, c.spacing);
    gl.uniform1f(U.uHeadLen, c.headLen); gl.uniform1f(U.uHeadW, c.headW); gl.uniform1f(U.uStalkW, c.stalkW);
    gl.uniform1f(U.uTram, CC.settings.tramlines === false ? 0 : 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
})();
