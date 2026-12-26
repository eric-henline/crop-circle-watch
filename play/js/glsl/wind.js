/* wind.js: gusts and the puffs inside them. Both views use this code, and
   js/wind.js repeats gustField() in JavaScript for the sound, so a change to
   the shape of a gust belongs in both.
   Each number in wind-settings.js is W_<its name> in the shaders. */
window.CC.glsl = window.CC.glsl || {};
(function () {
  var names = Object.keys(CC.WIND);
  // the settings, and one gust sent by hand (along, across, age, strength)
  CC.glsl.windNumbers = 'uniform float uW[' + names.length + ']; uniform vec4 uPush;\n' +
    names.map(function (k, i) { return '#define W_' + k + ' uW[' + i + ']\n'; }).join('') +
    // the angle (radians) a stalk is pushed over: gentle wind barely moves it, a strong gust lays into it
    'float bendOf(float gust){ return (gust*0.8 + 0.38*W_strongPush*smoothstep(0.25, 0.85, gust))*W_bend; }\n';
})();
CC.glsl.wind = CC.glsl.windNumbers + `
// Wind over a crop arrives as separate gusts: a broad patch of stronger
// air (tens of metres across) sweeps over one part of the field at near
// wind speed, swells and dies, and the next one turns up somewhere else
// after a quiet spell. Each has its own size, strength, path and timing.
// Inside a gust, puffs a few metres across knock the stalks over (below);
// between gusts the field is almost still.
// One gust. The air spills forward in fingers, hits hardest just behind
// its front, runs in long streaks, and spreads: at the flanks the crop is
// pushed outward as well as along. ph: 0 at birth, 1 when it has died.
float gustSide;
float gustBody(vec2 d, float size, float ph, float seed, out float side){
  float len = size*(16.0 + 26.0*ph), wid = size*(14.0 + 24.0*ph); side = 0.0;
  if (abs(d.y) > wid*2.6 || d.x > len*1.6 || d.x < -len*2.8) return 0.0;
  float fing = noise(vec2(d.y*0.10 + seed*57.0, ph*5.0 + seed*13.0))*0.65 + noise(vec2(d.y*0.27 + seed*31.0, ph*9.0))*0.35 - 0.5;
  d.x -= fing*len*0.75*W_gustRough;
  wid *= 1.0 + 0.3*clamp(-d.x/len, -1.0, 1.0);
  float lx = d.x > 0.0 ? d.x*2.2*W_gustEdge : d.x;   // sharp leading edge, long fading tail
  float e = exp(-(lx*lx)/(len*len) - (d.y*d.y)/(wid*wid));
  float hit = (d.x + len*0.18)/(len*0.34);
  e *= 0.86 + 0.34*exp(-hit*hit);
  float streak = noise(vec2(d.x*0.045 + ph*3.0, d.y*0.30 + seed*83.0));
  e *= 1.0 + (streak - 0.5)*0.75*min(W_gustRough, 1.6);
  e *= smoothstep(0.0, 0.25, ph) * (1.0 - smoothstep(0.5, 1.0, ph));
  side = e*clamp(d.y/wid, -1.2, 1.2)*0.5;
  return e; }
float gustField(float along, float across, float t){
  gustSide = 0.0;
  vec2 cs = vec2(150.0, 110.0);
  vec2 q = vec2(along - t*1.5, across + 10.0*sin(along*0.006 + t*0.03));
  vec2 c0 = floor(q/cs);
  float g = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -3; i <= 1; i++){
    vec2 c = c0 + vec2(float(i), float(j));
    vec2 h = hash2(c);
    float per = (16.0 + 22.0*h.x)*W_gustLast;
    float tt = t/per + h.y*11.0;
    float k = floor(tt), ph = fract(tt);
    vec2 r = hash2(c + k*vec2(17.13, 31.71));
    float r3 = hash(c*3.7 + k*5.3);
    if (r3 < 1.0 - W_gustOften*(0.14 + 0.28*clamp(uGust, 0.0, 1.4))) continue;   // most cells stay calm; stronger wind, more gusts
    float str = 0.55 + 0.6*r.x;
    float size = (0.7 + 0.7*r.y)*W_gustSize;
    float run = min((110.0 + 160.0*fract(r3*7.3))*W_gustSpeed*W_gustLast, 420.0)*ph;   // sweeps 110-270 m while it lasts
    vec2 ctr = (c + vec2(0.05 + 0.3*r.x, 0.2 + 0.6*r.y))*cs + vec2(run, (r.x - 0.5)*30.0*ph);
    vec2 d = q - ctr;
    float side, e = str*gustBody(d, size, ph, r3, side);
    if (e > g) { g = e; gustSide = str*side; }
  }
  if (uPush.w > 0.0) {   // sent from the wind lab: starts at a point and runs downwind
    float ph = uPush.z/(14.0*W_gustLast), side;
    if (ph < 1.0) { float e = uPush.w*gustBody(vec2(along - uPush.x - 7.0*W_gustSpeed*uPush.z, across - uPush.y), 0.9*W_gustSize, 0.12 + 0.88*ph, 0.37, side);
      if (e > g) { g = e; gustSide = uPush.w*side; } }
  }
  return g; }
// Puffs: what the eye reads as waves in a crop. Timed on real footage of
// wheat and barley (DESIGN 15): a puff a few metres across runs downwind;
// stalks go over fast as its front arrives, swing back past upright 0.75 s
// later, and have all but settled by the next swing. So each puff trails a
// short train of light and dark crests, a few metres apart, that is gone
// in a second or two. tq is the time since the front passed this point.
float puffs(float along, float across, float t){
  vec2 cs = vec2(12.0, 6.5);
  along /= W_puffSize; across /= W_puffSize; float V = W_puffSpeed/W_puffSize;
  float q = along - t*V, s = 0.0;
  q += (noise(vec2(across*0.85, along*0.3 - t*0.5)) - 0.5)*1.6;   // ragged fronts
  vec2 c0 = floor(vec2(q, across)/cs);
  for (int j = -1; j <= 1; j++) for (int i = 0; i <= 1; i++){
    vec2 c = c0 + vec2(float(i), float(j));
    float h0 = hash(c + 3.7);
    float tt = t/(2.4 + 2.2*h0) + h0*17.0, k = floor(tt), ph = tt - k;   // each lives 2-5 s, then another is born elsewhere
    vec2 r = hash2(c*1.31 + k*vec2(7.7, 3.1));
    float str = fract(r.x*7.3 + r.y*3.1);
    if (str < 0.25) continue;
    float dy = across - (c.y + 0.15 + 0.7*r.y)*cs.y;
    float wid = 1.6 + 2.6*fract(r.y*5.7);
    float yy = (dy*dy)/(wid*wid);
    if (yy > 5.0) continue;
    // the front bows forward in the middle and sits a little askew
    float front = (c.x + 0.84*r.x)*cs.x - 0.55*yy + dy*(h0 - 0.5)*0.7;
    float tq = (front - q)/V;
    float ring = tq < 0.0 ? exp(-tq*tq*38.0) : exp(-tq*W_settle)*cos(tq*(W_springBack + 1.2*str));
    s += (0.35 + 0.75*str)*ring*exp(-yy)*smoothstep(0.0, 0.2, ph)*(1.0 - smoothstep(0.6, 1.0, ph));
  }
  // small eddies riding along, quicker and out of step
  s += W_eddies*(noise(vec2((along - t*3.1)*0.75, across*0.6)) - 0.5)*0.9 + W_eddies*(noise(vec2((along - t*2.2)*1.9, across*1.5 + t*0.6)) - 0.5)*0.5;
  return clamp(s, -0.8, 1.25); }
// how far the crop bends: the steady push of the gust plus the puffs in it.
// Slightly negative on the backswing. slope: the puffs alone, for shading.
float windAt(float along, float across, float t, out float slope){
  float g = gustField(along, across, t)*W_gustPush; gustSide *= W_gustPush*uGust;
  float n = noise(vec2(along*0.02 - t*0.04, across*0.02));
  float w = puffs(along, across, t)*(0.24*uGust*(0.4 + n)*W_breeze + 0.62*g)*uGust*W_puffPush;
  slope = w;
  return clamp((g*0.62 + 0.03*n*W_breeze)*uGust + w*0.62, -0.25, 1.0); }
`;
