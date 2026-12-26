/* land.js: the neighbouring farmland: other crops, pasture, bales and sheep.
   Needs noise.js, and uField declared by the shader that includes it. */
window.CC.glsl = window.CC.glsl || {};
CC.glsl.land = `
// ---- the farmland around the home field (both views) ----
// stripes that fade to their mean once they are finer than a pixel or two
float stripeAA(float x, float period, float fp){
  float f = 0.5 + 0.5*cos(x*6.2832/period);
  return mix(f, 0.5, smoothstep(period*0.18, period*0.45, fp)); }
// a thin line every 'period' (e.g. tramlines, windrows): 1 on the line
float lineAA(float x, float period, float halfW, float fp){
  float d = abs(fract(x/period + 0.5) - 0.5)*period;
  float w = max(halfW, fp*0.7);
  return (1.0 - smoothstep(w - fp, w + fp, d)) * min(1.0, halfW/w); }
vec3 neighbour(vec2 p, vec2 tile, float fp, float gust){
  float F = uField;
  vec2 lp = p - tile*F;
  float h0 = hash(tile + 3.7), h1 = hash(tile + 11.3), h2 = hash(tile + 27.9);
  float kind = floor(h0*5.0);
  // rows run along x or y; within ~12 m of the hedge the tractor turned, so the
  // headland rows run around the field, parallel to the nearest edge
  bool ax = h1 > 0.5;
  float ex = min(lp.x, F - lp.x), ey = min(lp.y, F - lp.y), eh = min(ex, ey);
  float HW = 12.0 + 6.0*h2;
  float head = 1.0 - smoothstep(HW - 0.6, HW + 0.6, eh);
  float across = mix(ax ? lp.x : lp.y, eh, head);
  float along = mix(ax ? lp.y : lp.x, ex < ey ? lp.y : lp.x, head);
  // broad patches: soil and moisture differ across a field
  float big = fbm3(p*0.011 + h2*40.0), mid = noise(p*0.08);
  vec3 c;
  if (kind < 1.0) {
    // pasture: grazed grass, darker tussocks, sheep tracks, a few sheep
    c = mix(vec3(0.21,0.30,0.10), vec3(0.34,0.44,0.16), big*0.7 + mid*0.3);
    c *= 0.86 + 0.24*noise(p*0.9);
    float tus = smoothstep(0.6, 0.85, noise(p*0.55 + 3.1));
    c = mix(c, c*vec3(0.78, 0.86, 0.7), tus*0.6);
    float track = 1.0 - smoothstep(0.004, 0.012 + fp*0.004, abs(noise(p*0.018 + h1*9.0) - 0.5));
    c = mix(c, vec3(0.40,0.42,0.24), track*0.45);
    vec2 sc = floor(p/7.0), sj = hash2(sc + h0*13.0);
    if (sj.x > 0.93) { vec2 sp = (sc + 0.25 + 0.5*sj)*7.0; float r = length((p - sp)*vec2(1.0, 1.5));
      float body = 1.0 - smoothstep(0.42 - fp, 0.42 + fp, r);
      float sh = 1.0 - smoothstep(0.42 - fp, 0.42 + fp, length((p - sp - vec2(0.35, 0.25))*vec2(1.0, 1.5)));
      c *= 1.0 - 0.35*sh*(1.0 - body); c = mix(c, vec3(0.80,0.78,0.70), body); }
    c = mix(c, c*1.12 + vec3(0.03), gust*0.5);
  } else if (kind < 2.0) {
    // hay meadow, freshly mown: light and dark bands where the mower went up
    // and back, and the cut grass raked into windrows
    float band = step(0.5, fract(across/(2.6*2.0)));
    c = mix(vec3(0.33,0.43,0.16), vec3(0.45,0.52,0.22), big*0.6 + mid*0.4);
    c *= mix(0.92, 1.08, mix(band, 0.5, smoothstep(0.6, 1.6, fp)));
    float wr = lineAA(across, 7.5, 0.55, fp);
    c = mix(c, vec3(0.55,0.54,0.30)*(0.9 + 0.2*noise(p*vec2(3.0, 0.5))), wr*(1.0 - head)*step(0.5, h2));
  } else if (kind < 3.0) {
    // ploughed or drilled soil: furrows, wider plough lands, damp hollows
    c = mix(vec3(0.28,0.21,0.14), vec3(0.44,0.34,0.23), big);
    c *= 0.88 + 0.22*mid;
    c *= 0.84 + 0.3*stripeAA(across + (noise(p*0.2) - 0.5)*0.4, 0.34, fp);
    c *= 0.94 + 0.1*stripeAA(across, 28.0, fp);
    // drilled: a green haze in rows, and tramlines
    float drilled = step(0.55, h2);
    float rows = stripeAA(across, 0.125, fp);
    c = mix(c, mix(c, vec3(0.30,0.38,0.14), 0.45 + 0.3*rows), drilled*(0.35 + 0.4*big));
    float tr = lineAA(across - 0.9, 24.0, 0.22, fp) + lineAA(across + 0.9, 24.0, 0.22, fp);
    c = mix(c, vec3(0.30,0.23,0.15), min(tr, 1.0)*drilled*(1.0 - head)*0.8);
  } else if (kind < 4.0) {
    // stubble after harvest: pale straw rows, straw swaths, round bales
    c = mix(vec3(0.62,0.54,0.36), vec3(0.78,0.70,0.50), big*0.7 + mid*0.3);
    c *= 0.9 + 0.12*stripeAA(across, 0.125, fp);
    c = mix(c, c*vec3(0.85,0.95,0.75), smoothstep(0.55, 0.8, noise(p*0.05 + 7.0))*0.35);   // green regrowth
    float swathX = across/6.5;
    float sw = lineAA(across, 6.5, 0.7, fp);
    float baled = step(0.5, h1*2.0 - floor(h1*2.0));
    c = mix(c, vec3(0.86,0.78,0.55)*(0.9 + 0.15*noise(p*vec2(2.0, 0.3))), sw*(1.0 - head)*(1.0 - baled)*0.8);
    // bales sit along the old swath lines
    float row = floor(swathX + 0.5), cell = floor(along/34.0);
    vec2 bh = hash2(vec2(row, cell) + h0*7.0);
    if (baled > 0.5 && bh.x > 0.45 && head < 0.5) {
      float bAlong = (cell + 0.2 + 0.6*bh.y)*34.0, bAcross = row*6.5;
      vec2 d = vec2(along - bAlong, across - bAcross);
      float r = length(d), b = 1.0 - smoothstep(0.75 - fp, 0.75 + fp, r);
      float s = 1.0 - smoothstep(0.75 - fp, 0.75 + fp, length(d - vec2(0.6)));
      c *= 1.0 - 0.35*s*(1.0 - b);
      c = mix(c, vec3(0.80,0.70,0.45)*(0.85 + 0.25*clamp(-d.x - d.y, -1.0, 1.0)), b);
    }
  } else {
    // ripening cereal next door: drill rows, tramlines, the wind's sheen
    c = mix(vec3(0.66,0.56,0.30), vec3(0.80,0.70,0.42), big*0.6 + mid*0.4);
    c = mix(c, vec3(0.52,0.52,0.26), smoothstep(0.6, 0.85, fbm3(p*0.02 + 5.0))*0.4);   // later, greener patches
    c *= 0.92 + 0.1*stripeAA(across, 0.125, fp);
    float tr = lineAA(across - 0.9, 24.0, 0.2, fp) + lineAA(across + 0.9, 24.0, 0.2, fp);
    c = mix(c, vec3(0.40,0.33,0.21), min(tr, 1.0)*(1.0 - head)*0.7);
    c = mix(c, c*1.18 + vec3(0.05,0.045,0.03), gust*0.75);
  }
  return c; }

// ---- hedgerows: rows of round bushes with trees standing in them ----
// One hedge line: s runs along it, u across it (0 on the field boundary).
// Returns height, the height's slope along s and across u, and a clump id.
vec2 nGrad(vec2 q){ return vec2(noise(q + vec2(0.15, 0.0)) - noise(q - vec2(0.15, 0.0)), noise(q + vec2(0.0, 0.15)) - noise(q - vec2(0.0, 0.15)))/0.3; }
vec4 hedgeLine(float s, float u, float line){
  vec4 best = vec4(0.0);
  float c0 = floor(s/2.6);
  for (int i = -1; i <= 1; i++) {
    float c = c0 + float(i); vec2 h = hash2(vec2(c, line));
    if (h.x < 0.05) continue;                                // the odd gap
    float sc = (c + 0.5)*2.6 + (h.y - 0.5)*1.2, uc = (h.x - 0.5)*1.8;
    float r = 1.9 + 1.1*h.y, H = 2.6 + 1.2*h.x;
    vec2 d = vec2(s - sc, u - uc); r *= 0.8 + 0.4*noise(vec2(s, u)*1.1 + c*3.1); float q = dot(d, d)/(r*r);
    if (q < 1.0) { float k = sqrt(1.0 - q), hh = H*k;
      if (hh > best.x) best = vec4(hh, -H*d/(r*r*max(k, 0.2)), h.x + c*0.37); }
  }
  float t0 = floor(s/20.0);
  for (int i = -1; i <= 1; i++) {
    float c = t0 + float(i); vec2 h = hash2(vec2(c, line + 41.0));
    if (h.x > 0.6) continue;                                 // a tree in about 6 of 10 stretches
    float sc = (c + 0.5)*20.0 + (h.y - 0.5)*10.0, uc = (h.y - 0.5)*3.0;
    float r = 4.5 + 3.5*h.y, H = 8.0 + 6.0*h.x;
    vec2 d = vec2(s - sc, u - uc); r *= 0.82 + 0.3*noise(vec2(s, u)*0.45 + c*5.7) + 0.1*noise(vec2(s, u)*1.6); float q = dot(d, d)/(r*r);
    if (q < 1.0) { float k = sqrt(1.0 - q), hh = H*k;
      if (hh > best.x) best = vec4(hh, -H*d/(r*r*max(k, 0.2)), 10.0 + h.y + c*0.53); }
  }
  return best; }
// height of hedge or tree at p (0 off the hedge), slope in world x/y, clump id
vec4 hedgeAt(vec2 p){
  float X = floor(p.x/uField + 0.5)*uField, Y = floor(p.y/uField + 0.5)*uField;
  vec4 a = vec4(0.0), b = vec4(0.0);
  if (abs(p.x - X) < 11.0) { vec4 v = hedgeLine(p.y, p.x - X, X*0.013 + 1.7); a = vec4(v.x, v.z, v.y, v.w); }
  if (abs(p.y - Y) < 11.0) { vec4 v = hedgeLine(p.x, p.y - Y, Y*0.017 + 5.3); b = v; }
  return a.x > b.x ? a : b; }
`;
