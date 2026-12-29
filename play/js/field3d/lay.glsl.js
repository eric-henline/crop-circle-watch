/* lay.glsl.js: flattened crop, after close-up photographs of real formations.

   A real lay looks combed. Round a circle the stems lie in concentric rings,
   a board wide, with a line where one laps the next (laymap.js); only the
   middle turns in to a whorl. They go down in long locks, each following the
   curve and lapped over the feet of the one ahead, and a lock strays only a
   few degrees from the lay. Straw shines along its length, so one side of a swirl is bright and
   the other dark, and the change of light runs smoothly round it.

   Both the ground and the real stalks near the camera use layFan() and
   strawLight(), so a stalk lies along the lock painted beneath it and shines
   with it. */
export const SHEAF_HEAD = /* glsl */`
  const float SHEAF = 0.42;   // metres between locks
  vec4 sheafHash(vec2 c){ return vec4(hash(c + 3.7), hash(c + 19.1), hash(c + 47.3), hash(c + 88.9)); }
  float layFan(vec2 c){ return (hash(c + 47.3) - 0.5)*0.16; }   // radians a lock strays from the swirl
  vec2 turned(vec2 d, float a){ float s = sin(a), c = cos(a); return vec2(d.x*c - d.y*s, d.x*s + d.y*c); }
  // straw shines along its length: brightest where the light glances across it
  // toward the eye, dull where the stems point at the sun
  float strawLight(vec2 d, vec3 view){
    vec3 T = normalize(vec3(d.x, 0.10, d.y));
    float tl = dot(T, uSunDir), th = dot(T, normalize(uSunDir + view));
    return 0.56 + 0.34*sqrt(max(0.0, 1.0 - tl*tl)) + 0.52*pow(max(0.0, 1.0 - th*th), 10.0); }
  const vec3 STRAW = vec3(1.05, 0.96, 0.78);   // bleached, but still gold
`;

export const SHEAF_F = /* glsl */`
  struct Lay { vec2 dir; float shade, tone, ear; };
  // noise drawn out along the lay, stepping round its curve: the long streaks of a swirl
  float combed(vec2 p, vec2 d, float f, float len){
    float s = noise(p*f); vec2 a = p, b = p, da = d, db = d;
    for (int k = 0; k < 3; k++) { a += da*len; b -= db*len; da = dirAt(a); db = dirAt(b); s += noise(a*f) + noise(b*f); }
    return clamp((s/7.0 - 0.5)*2.4 + 0.5, 0.0, 1.0); }
  // the uppermost lock at p. fp: metres per pixel, so no detail is drawn finer than the screen
  Lay layAt(vec2 p, vec2 swirl, float fp){
    float top = -1.0, reach = SHEAF*1.35;
    float fine = 1.0 - smoothstep(0.004, 0.014, fp), mid = 1.0 - smoothstep(0.012, 0.045, fp);
    Lay L = Lay(swirl, mix(0.80, 0.42, mid), 0.35, 0.0);   // the gaps between locks, dark close up
    vec2 c0 = floor(p/SHEAF);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 c = c0 + vec2(float(i), float(j)); float fan = layFan(c);
      for (float k = 0.0; k < 2.0; k++) {   // two to a cell
        vec4 r = sheafHash(c + k*vec2(131.0, 57.0));
        vec2 at = (c + 0.2 + 0.6*r.xy)*SHEAF, q = p - at;
        if (dot(q, q) > reach*reach*1.02 || abs(q.y*swirl.x - q.x*swirl.y) > SHEAF*0.95) continue;   // out of reach: most of them
        // half way between the lay here and there is the chord of the arc that
        // joins them, so v is 0 all along that arc: the lock bends with the swirl
        vec2 d = turned(normalize(dirAt(at) + swirl + 1e-4), fan), n = vec2(-d.y, d.x);
        float u = dot(q, d)/reach, v = dot(q, n), e = v/(SHEAF*(0.26 + 0.16*r.w)*(1.0 - 0.25*u));   // drawn in toward the tip
        if (abs(e) > 1.0 || abs(u) > 1.0) continue;
        float stem = floor(v/0.0085), sr = hash(vec2(stem, r.x*91.0)), bunch = noise(vec2(v*46.0, u*0.8 + r.y*50.0)), lock = noise(vec2(v*17.0 + r.z*40.0, u*0.9));
        float tip = 1.0 - 0.30*sr*fine - 0.30*bunch*bunch - 0.35*e*e;   // stems end raggedly
        if (u > tip || u < -1.0 + 0.25*sr*fine + 0.3*e*e) continue;
        float h = 0.35*r.w + 0.55*(u*0.5 + 0.5) + 0.14*bunch - 0.22*e*e;   // each tip lies over the next lock's feet
        if (h < top) continue;
        top = h;
        float across = fract(v/0.0085) - 0.5, round = 1.0 - 3.2*across*across;
        L.dir = turned(swirl, fan);
        L.tone = 0.5 + (r.z - 0.5)*0.22 + (lock - 0.5)*0.55 + (bunch - 0.5)*0.65*mid + (sr - 0.5)*0.75*fine;
        L.shade = mix(1.0, mix(0.60, 1.05, smoothstep(-1.0, -0.1, u))*(1.0 - 0.24*e*e), 0.2 + 0.8*mid)*mix(1.0, 0.45 + 0.62*round, fine)*mix(1.0, 0.74 + 0.42*smoothstep(0.1, 0.6, bunch), mid);
        L.shade *= 0.86 + 0.26*lock;
        // each lock, and each stem in it, is round: bright on the side toward the sun
        float toSun = dot(n, uSunDir.xz);
        L.shade *= 1.0 + toSun*(0.30*e*mid + 0.75*across*fine);
        float back = (tip - u)*reach;   // metres behind the stem's tip
        // the ears lie at the tips, overlapping like the scales of a fish
        float row = v/0.016, er = hash(vec2(floor(row), r.y*77.0)), eb = back - er*0.16, ew = 1.0 - pow(abs(fract(row) - 0.5)*2.0, 2.0);
        float body = smoothstep(0.0, 0.012, eb)*smoothstep(0.095, 0.075, eb)*smoothstep(0.1, 0.5, ew)*step(0.25, er)*step(uForm, 0.5);
        float seen = 1.0 - smoothstep(0.012, 0.040, fp);
        L.ear = body*seen*mix(1.0, 0.75 + 0.25*sin(eb*760.0 + step(0.5, fract(row))*3.14), fine);
        L.shade *= 1.0 - 0.38*seen*(1.0 - body)*smoothstep(0.11, 0.09, eb)*smoothstep(-0.03, 0.0, eb)*step(uForm, 0.5);   // and shade the stems beside them
      }
    }
    if (top < 0.0 && fine > 0.0) L.shade = mix(L.shade, 0.20 + 0.45*combed(p, swirl, 55.0, 0.02), fine);   // down between the locks: more stems, in the dark
    L.shade = mix(0.86, L.shade, 1.0 - 0.75*smoothstep(0.02, 0.09, fp));   // from further off the gaps close up
    return L; }
`;
