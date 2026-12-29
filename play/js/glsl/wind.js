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
// Wind over a crop comes in separate gusts, and a gust is not a bump rolling
// past: its front sweeps over a broad patch, the wind then keeps blowing there
// for several seconds, dies away, and after a lull blows again. A patch gets
// four blows in roughly the same place, then the wind picks another. Each patch
// has its own size, strength and timing; between them the field is almost still.
float gustSide;
// One blow over one patch. d: metres from its middle, sec: since it began,
// hold: how long it blows at any one spot. side: the crop at the flanks is
// pushed outward as well as along.
float gustBody(vec2 d, float size, float sec, float hold, float seed, out float side){
  float len = size*46.0, wid = size*34.0; side = 0.0;
  if (abs(d.y) > wid*1.7 || abs(d.x) > len*2.0) return 0.0;
  float fing = noise(vec2(d.y*0.10 + seed*57.0, seed*13.0))*0.65 + noise(vec2(d.y*0.27 + seed*31.0, seed*9.0))*0.35 - 0.5;
  d.x -= fing*len*0.4*W_gustRough;   // ragged, not a straight line
  float r2 = (d.x*d.x)/(len*len) + (d.y*d.y)/(wid*wid);
  float here = sec - (d.x + len*1.3)/(15.0*W_gustSpeed);   // seconds since the front passed this spot
  float e = exp(-r2*r2)*smoothstep(0.0, 1.3/max(W_gustEdge, 0.1), here)*(1.0 - smoothstep(hold, hold + 3.5, here));
  e *= 0.85 + 0.4*noise(vec2(sec*0.45 + seed*71.0, seed*29.0));   // the whole patch eases and freshens together
  float streak = noise(vec2(d.x*0.045, d.y*0.30 + seed*83.0));
  e *= 1.0 + (streak - 0.5)*0.5*min(W_gustRough, 1.6);
  side = e*clamp(d.y/wid, -1.2, 1.2)*0.5;
  return e; }
float gustField(float along, float across, float t){
  gustSide = 0.0;
  vec2 cs = vec2(110.0, 85.0)*max(W_gustSize, 1.0);
  vec2 q = vec2(along - t*0.5, across + 10.0*sin(along*0.006 + t*0.03));
  vec2 c0 = floor(q/cs);
  float g = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){
    vec2 c = c0 + vec2(float(i), float(j));
    vec2 h = hash2(c);
    float hold = (5.0 + 5.0*h.x)*W_gustLast;
    float per = hold + (2.0 + 6.0*h.y)*W_gustLull + 3.5 + 8.8/W_gustSpeed;   // blow, die away, lull, and time for the front to cross
    float tt = t/per + h.y*11.0;
    float k = floor(tt), sec = (tt - k)*per, spell = floor(k/4.0);
    float r3 = hash(c*3.7 + spell*5.3);
    if (r3 < 1.0 - W_gustOften*(0.35 + 0.4*clamp(uGust, 0.0, 1.4))) continue;   // some patches stay calm; stronger wind, more gusts
    vec2 r = hash2(c + spell*vec2(17.13, 31.71)), b = hash2(c + k*vec2(7.13, 3.71));   // the patch, and this blow
    float str = 0.6 + 0.55*b.x;
    vec2 d = q - (c + 0.3 + 0.4*r + 0.12*(b - 0.5))*cs;
    float side, e = str*gustBody(d, (0.7 + 0.7*r.y)*W_gustSize, sec, hold, r3, side)*(1.0 - smoothstep(per - 1.0, per, sec));
    if (e > g) { g = e; gustSide = str*side; }
  }
  if (uPush.w > 0.0 && uPush.z < 90.0) {   // one blow sent from the wind lab, just downwind of a point
    float side, e = uPush.w*gustBody(vec2(along - uPush.x - 40.0*W_gustSize, across - uPush.y), W_gustSize, uPush.z, 6.0*W_gustLast, 0.37, side);
    if (e > g) { g = e; gustSide = uPush.w*side; }
  }
  return g; }
// The unevenness inside a gust: long, ragged streaks lying along the wind and
// carried by it, some crop pushed further than the rest. Never a crest across
// the wind and never a swing back: either one turns the crop into water.
float streaks(float along, float across, float t){
  float broad = noise(vec2((along - t*5.0)*0.045, across*0.15 + t*0.05));
  float fine = noise(vec2((along - t*4.0)*0.13 + 40.0, across*0.42 - t*0.12));
  return 0.12 + (broad - 0.5)*0.9 + (fine - 0.5)*0.4; }
// Puffs: travelling waves, off in the game (W_puffPush 0) because even drawn
// softly they made the whole field look like water. Kept for the wind lab. Timed on real footage of
// wheat and barley (DESIGN 15): a puff a few metres across runs downwind;
// stalks go over fast as its front arrives, swing back past upright 0.75 s
// later, and have all but settled by the next swing. The swing back is drawn
// much weaker than filmed: at full strength the light and dark crests behind
// each puff made the crop look like water. tq is the time since the front
// passed this point.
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
    if (str < 0.4) continue;
    float dy = across - (c.y + 0.15 + 0.7*r.y)*cs.y;
    float wid = 1.6 + 2.6*fract(r.y*5.7);
    float yy = (dy*dy)/(wid*wid);
    if (yy > 5.0) continue;
    // the front bows forward in the middle and sits a little askew
    float front = (c.x + 0.84*r.x)*cs.x - 0.55*yy + dy*(h0 - 0.5)*0.7;
    float tq = (front - q)/V;
    float ring = tq < 0.0 ? exp(-tq*tq*38.0) : exp(-tq*W_settle)*cos(tq*(W_springBack + 1.2*str));
    ring *= ring < 0.0 ? 0.4 : 1.0;
    s += (0.35 + 0.75*str)*ring*exp(-yy)*smoothstep(0.0, 0.2, ph)*(1.0 - smoothstep(0.6, 1.0, ph));
  }
  // small eddies riding along, quicker and out of step
  s += W_eddies*(noise(vec2((along - t*3.1)*0.75, across*0.6)) - 0.5)*0.9 + W_eddies*(noise(vec2((along - t*2.2)*1.9, across*1.5 + t*0.6)) - 0.5)*0.5;
  return clamp(s, -0.8, 1.25); }
// how far the crop bends: the steady push of the gust, uneven in
// streaks, plus any puffs (negative on their backswing). slope: the uneven part, for shading.
float windAt(float along, float across, float t, out float slope){
  float g = gustField(along, across, t)*W_gustPush; gustSide *= W_gustPush*uGust;
  float n = noise(vec2(along*0.02 - t*0.04, across*0.02));
  float w = W_puffPush <= 0.0 ? 0.0 : puffs(along, across, t)*(0.24*uGust*(0.4 + n)*W_breeze + 0.62*g)*uGust*W_puffPush;
  float u = streaks(along, across, t)*(0.07*uGust*(0.4 + n)*W_breeze + 0.42*g)*uGust*W_streaks;
  slope = w + u*0.4;
  return clamp((g*0.9 + 0.03*n*W_breeze)*uGust + w*0.62 + u, -0.25, 1.0); }
`;
