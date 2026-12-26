/* rape.glsl.js: an oilseed rape plant, cut out of its ribbon by the fragment
   shader. From the top: a knob of buds, a dome of small four-petalled flowers,
   thin pods where flowers have finished, then a bare stem with broad leaves. */
export const RAPE_WIDTH = '0.17';   // metres; the ribbon has to hold the flowers and the leaves

export const RAPE_F = /* glsl */`
  const float NOTHING = 0.0, GREEN = 1.0, PETAL = 2.0, BUD = 3.0;
  float capsule(vec2 p, vec2 a, vec2 b, float ra, float rb){   // tapering, below 0 inside
    vec2 d = b - a; float h = clamp(dot(p - a, d)/dot(d, d), 0.0, 1.0); return length(p - a - d*h) - mix(ra, rb, h); }
  // q: metres across from the stem, and up from the foot of the flower head. px: metres to a pixel
  float rapeAt(vec2 q, float len, vec4 r, float px, out float shade){
    float kind = NOTHING, slack = px*0.5; shade = 1.0;
    if (abs(q.x) < 0.0026 + slack && q.y < len*0.93) { kind = GREEN; shade = 0.95 - 90.0*abs(q.x); }
    if (q.y < -0.10) {   // leaves, alternately left and right
      float row = floor(q.y/0.17);
      for (float k = 0.0; k < 2.0; k++) {
        float n = row - k, h = cellHash(vec2(n, r.x*61.0)), side = mod(n, 2.0) < 0.5 ? -1.0 : 1.0;
        vec2 a = vec2(0.0, (n + 0.15 + 0.4*h)*0.17), b = a + vec2(side*(0.055 + 0.022*h), 0.045 - 0.07*r.y*h), m = q - a, d = normalize(b - a);
        float u = dot(m, d)/length(b - a), v = dot(m, vec2(-d.y, d.x));
        float w = 0.030*sqrt(max(0.0, u*(1.02 - u)))*(1.5 - 0.5*u)*(1.0 + 0.16*sin(u*26.0 + h*9.0));   // wavy edge
        if (a.y < -0.10 && u > 0.0 && u < 1.0 && abs(v) < w + slack*0.5) { kind = GREEN; shade = 0.74 + 0.30*h + 0.12*sign(v)*side + 0.25*(1.0 - smoothstep(0.0, 0.0022, abs(v))); }
      }
      return kind;
    }
    float up = q.y/len, row = floor(q.y/0.024);
    if (up < 0.46) {   // pods, reaching up and out
      for (float k = 0.0; k < 3.0; k++) { float n = row - k; if (n < -4.0) continue;
        for (float side = -1.0; side < 2.0; side += 2.0) {
          float h = cellHash(vec2(n*2.0 + side, r.y*47.0)), out1 = side*(0.022 + 0.030*h); vec2 a = vec2(0.0, (n + h)*0.024), b = a + vec2(out1, 0.020 + 0.016*h);
          if (min(capsule(q, a, a + (b - a)*0.45, 0.0007, 0.0007), capsule(q, a + (b - a)*0.42, b, 0.0021, 0.0008)) < slack*0.6) { kind = GREEN; shade = 0.95 + 0.25*h; }
        } }
    }
    if (up > 0.24 && up < 1.0) {   // flowers: the nearest to us wins
      float front = -1.0, fr = floor(q.y/0.0155);
      for (float k = -1.0; k < 2.0; k++) for (float s = 0.0; s < 4.0; s++) {
        float n = fr + k; vec2 id = vec2(n*4.0 + s, r.z*83.0);
        float h = cellHash(id), g = cellHash(id + 7.7), fy = (n + 0.5 + 0.7*(h - 0.5))*0.0155, f = fy/len;
        if (f < 0.30 || f > 0.90) continue;
        float turn = 6.283*fract(n*0.382 + s*0.25 + r.w + 0.55*g), dome = (0.036 + 0.022*g)*sqrt(1.0 - (f - 0.30)*(f - 0.30)*2.3)*mix(1.0, 0.55, smoothstep(0.6, 0.9, f));
        float near = cos(turn);
        if (near < front) continue;
        vec2 c = q - vec2(sin(turn)*dome, fy + 0.006*near); c.y /= 0.62 + 0.38*abs(near)*g; c.x /= 0.55 + 0.45*max(near, 0.25);   // seen side-on at the flanks
        float size = 0.0135*(1.0 - 0.3*f) + slack*0.8, rad = length(c)/size, ang = atan(c.y, c.x) + g*1.57;
        if (rad > 0.66 + 0.34*abs(cos(ang*2.0))) continue;   // four petals
        front = near; kind = PETAL;
        shade = (0.80 + 0.20*near + 0.16*g)*(0.86 + 0.22*rad)*(rad < 0.2 ? 0.72 : 1.0);
      }
      if (up > 0.84) {   // unopened buds
        vec2 g = vec2(q.x, q.y)/0.0062, id = floor(g); float h = cellHash(id + r.xy*31.0), wide = 0.015*sqrt(max(0.0, 1.0 - (up - 0.84)/0.16)) + 0.001;
        if (abs(q.x) < wide && length(fract(g) - 0.5) < 0.52 + slack*80.0) { kind = BUD; shade = 0.75 + 0.4*h; }
      }
    }
    return kind; }
  vec3 rapeColour(float kind, vec4 r){
    return kind > 2.5 ? vec3(0.62, 0.68, 0.20) : kind > 1.5 ? vec3(1.0, 0.90, 0.08) : mix(vec3(0.33, 0.44, 0.24), vec3(0.42, 0.52, 0.24), r.y); }
`;
