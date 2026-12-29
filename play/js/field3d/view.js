/* view.js: the 3D view as a whole. It builds the parts, runs the frame loop,
   and moves between its two modes: 'reveal' (a descent onto the finished
   design) and 'draw' (the tools, seen from a camera you can turn).

   How it stays fast (the field is 240 m across; real wheat is ~450 stalks/m2):
   - The field is one height map in tiles (ground.js), and only the tiles in
     view are drawn. Real plants stand on it: dense ones near the camera
     (stalks.js), then fewer and broader ones (far-stalks.js), and from high
     up none at all.
   - The wind (field-maps.js) and the clouds (sky.js) are worked out once into
     maps that everything else reads.
   - Shadows are drawn again only when something that casts them has moved.
   - The governor trades sharpness and plants for speed (settings.js).

   `view` is what the parts share: { canvas, renderer, scene, camera, U
   (uniforms), orbit, anim, user, mode, shadowDirty }. */
import * as THREE from './three.js';
import { QUALITY, FOV, HALF_VIEW, STRAIGHT_DOWN, clamp } from './settings.js';
import { createUniforms } from './uniforms.js';
import { createFieldMaps } from './field-maps.js';
import { createSky } from './sky.js';
import { createLight } from './light.js';
import { createLand } from './land.js';
import { createPlants } from './plants.js';
import { createGround } from './ground.js';
import { createStalks } from './stalks.js';
import { createFarStalks } from './far-stalks.js';
import { FAR_PER_METRE } from './stalks.glsl.js';
import { createGuides } from './guides.js';
import { createOrbit } from './orbit.js';
import { createMeter } from './meter.js';
const CC = window.CC;

export function createView() {
  const canvas = document.createElement('canvas');
  canvas.className = 'fc-3d';
  canvas.hidden = true;   // it is made ahead of time, and would cover the flat view
  canvas.setAttribute('aria-label', 'The field in 3D. Drag to look around, scroll to zoom.');
  document.getElementById('field').after(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;   // step() asks for them
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xa9c6e6, 260, 1400);   // haze starts past the next fields, so they keep their detail
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 2000);

  const view = { canvas, renderer, scene, camera, U: createUniforms(), active: false, mode: null,
    orbit: null, anim: null, user: false,   // user: someone has taken the camera
    shadowDirty: true, q: 0, qMin: 0, warm: 0, tick: 0, stats: null };
  const U = view.U;
  view.ground = createGround(view);
  view.sky = createSky(view);
  view.light = createLight(view);
  createLand(view);
  createPlants(view);
  view.stalks = createStalks(view);
  view.farStalks = createFarStalks(view);
  view.maps = createFieldMaps(U);
  view.guides = createGuides(view);
  const orbit = createOrbit(view);

  /* ---- the frame ------------------------------------------------------- */
  const meter = createMeter(renderer.getContext());
  let last = 0, ema = 1 / 60, slowFor = 0, fastFor = 0, patience = 6, sinceRise = 1e9, before = null;
  const reach = { near: 0, far: 0 };   // how far stalks stand now; they grow and shrink into a new quality

  function frame(ms) {
    const now = ms / 1000, raw = last ? now - last : 1 / 60, dt = Math.min(0.05, raw);
    if (last && raw < 1 / 80) return;   // a fast screen: an even 60 a second looks smoother than 120 with gaps
    last = now;
    if (raw > 0 && raw < 0.5 && view.warm > 0.6 && !document.hidden && !view.governOff) govern(raw);
    view.warm += dt;
    meter.begin();
    step(dt);
    renderer.render(scene, camera);
    meter.end();
    view.stats = { fps: Math.round(1 / ema), ms: meter.ms && +meter.ms.toFixed(1), q: view.q, stalks: view.stalks.count, near: +U.uNearR.value.toFixed(1) };
  }
  function step(dt) {
    const o = view.orbit;
    if (view.mode === 'draw') {
      view.ground.sync();
      view.light.follow(o.target.x, o.target.z, clamp(o.dist * 1.1, 25, 130));
    }
    orbit.update(dt);
    // while drawing, keep the 2D view's clock, so the sound swells with the gust you see
    const wind = CC.wind;
    U.uTime.value = view.mode === 'draw' && !view.freeClock && wind.time ? wind.time : U.uTime.value + dt * (CC.timeScale ?? 1);
    U.uWind.value.fromArray(wind.dir); U.uGust.value = wind.gust; U.uPush.value = wind.push;
    const want = QUALITY[view.q];
    reach.near += clamp(want.near - reach.near, -1.5 * dt, 1.5 * dt); reach.far += clamp(want.far - reach.far, -12 * dt, 12 * dt);
    view.stalks.place(camera, o.target, reach.near);
    view.farStalks.place(camera, reach.far);
    const sunMoved = view.light.update();
    view.sky.step();
    view.maps.paint(renderer);
    // swaying shadows at half rate: nobody sees the difference, and they cost a third of the frame
    const swaying = view.stalks.visible && ++view.tick % 2;
    if (sunMoved || swaying || view.shadowDirty) { renderer.shadowMap.needsUpdate = true; view.shadowDirty = false; }
  }
  /* Down a step when drawing takes too long, up a step only if the next one
     is sure to fit. If a rise had to be undone, the next waits four times as
     long: a gust or a turn of the camera must not set the picture hopping. */
  const BUDGET = 14.5, ROOM = 11;   // ms of a 60th of a second (16.7): too long, and comfortable
  const costOf = (q) => Math.pow(sharpness(q) / sharpness(view.q), 1.3);   // against the present step; part of the cost is not in the pixels
  function govern(raw) {
    ema += (raw - ema) * 0.06; sinceRise += raw;
    let slow, room;
    if (meter.works) {
      if (meter.ms === null) return;
      slow = meter.ms > BUDGET; room = view.q > 0 && meter.ms * costOf(view.q - 1) < ROOM;
    } else {
      if (!document.hasFocus()) { slowFor = fastFor = 0; return; }   // frames are rationed out of focus
      slow = ema > 1 / 50; room = ema < 1 / 57;
    }
    slowFor = slow ? slowFor + raw : 0; fastFor = room ? fastFor + raw : 0;
    if (slowFor > 1 && view.q < QUALITY.length - 1) {
      if (sinceRise < 20) patience = Math.min(600, patience * 4);
      sinceRise = 1e9; change(view.q + 1);
    } else if (fastFor > patience && view.q > view.qMin) { sinceRise = 0; change(view.q - 1); }
  }
  function change(q) {
    meter.expect(costOf(q)); slowFor = fastFor = 0;
    view.q = q; applyQuality();
  }
  const sharpness = (q) => Math.min(window.devicePixelRatio || 1, QUALITY[q].dpr);
  function applyQuality() {
    const { shadow } = QUALITY[view.q];
    renderer.setPixelRatio(sharpness(view.q));
    view.light.setShadowSize(shadow);
    view.shadowDirty = true;
    resize();
  }
  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  /* ---- the crop --------------------------------------------------------- */
  function applyCrop() {
    const c = CC.crop(), [WHEAT, BARLEY, RAPE, MAIZE] = [0, 1, 2, 3];
    for (const k of ['canopy0', 'canopy1', 'head', 'laid0', 'laid1', 'stalk', 'soil']) U['u' + k[0].toUpperCase() + k.slice(1)].value.fromArray(c[k]);
    U.uHeight.value = c.height;
    U.uTram.value = CC.settings.tramlines === false ? 0 : 1;
    U.uNod.value = [0.35, 0.75, 0.05, 0.0, 0.5][c.kind] ?? 0.3;   // wheat, barley (hangs right over), rape, maize, grass
    U.uAwn.value = c.kind === BARLEY ? 1 : 0;
    U.uForm.value = c.kind === RAPE ? 1 : c.kind === MAIZE ? 2 : 0;
    U.uHeadLen.value = c.kind === RAPE ? 0.26 : c.kind === BARLEY ? 0.17 : c.headLen;   // barley: the ear and its awns
    U.uHeadW.value = c.kind === WHEAT || c.kind === BARLEY ? 0.0135 : Math.max(c.headW, 0.012);   // a cereal's ear is slim
    U.uStalkW.value = Math.max(c.stalkW, 0.005);
    // real crops are denser than this; wider ribbons make up the cover
    U.uSpacing.value = clamp(c.spacing * 1.25, 0.06, 0.2);
    view.stalks.setSpacing(U.uSpacing.value);
    U.uFarDense.value = (c.kind === RAPE ? 0.45 : 1) * Math.min(1, 0.8 / (U.uSpacing.value * FAR_PER_METRE) ** 2);   // never more than stand close by; a rape plant is broad, and slow to draw
  }
  // the ground is shaped anew for a new crop; otherwise only where the design has changed
  let shaped = '';
  function shapeGround() {
    const key = CC.crop().id + '|' + U.uTram.value;
    if (key === shaped) { view.ground.sync(); return; }
    shaped = key; view.ground.rebuild();
  }
  CC.on('settings', (k) => {
    if (view.active && (k === 'crop' || k === 'tramlines')) { applyCrop(); shapeGround(); }
  });

  /* ---- coming and going -------------------------------------------------- */
  /* Get everything ready while it is still hidden: shaders compiled, maps on
     the graphics chip, one frame drawn. Then the view opens without a hitch. */
  let ready = null;
  view.prepare = () => ready ??= (async () => {
    const mid = CC.FIELD / 2;
    applyCrop(); applyQuality(); shapeGround();
    view.orbit = { t: 0, yaw: 0, pitch: 0.3, dist: 30, maxDist: 500, target: new THREE.Vector3(mid, 0, mid) };
    view.light.cover(mid, mid, 40); Object.assign(reach, { near: 4, far: 20 });
    step(1 / 60);
    await renderer.compileAsync(scene, camera);
    if (view.active) return;
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
  })();
  function show() {
    applyCrop();
    shapeGround();
    view.warm = 0; last = 0; view.light.reset(); view.shadowDirty = true;
    if (!view.active) { view.qMin = 0; view.q = clamp(view.q, 1, 2); Object.assign(reach, { near: QUALITY[view.q].near, far: QUALITY[view.q].far }); applyQuality(); }
    document.body.classList.add('is-3d');
    canvas.hidden = false;
    resize();
    view.active = true;
    renderer.setAnimationLoop(frame);
  }
  function hide() {
    view.active = false; view.mode = null;
    renderer.setAnimationLoop(null);
    canvas.hidden = true;
    view.guides.hide();
    document.body.classList.remove('is-3d');
  }
  addEventListener('resize', () => { if (view.active) resize(); });

  // A scripted descent onto the design. From the drawing view it plays in
  // place and hands the view back afterwards.
  view.startReveal = () => {
    before = view.mode === 'draw' ? view.orbit : null;
    view.mode = 'reveal'; view.user = false; view.anim = null;
    CC.camera.proj = null;
    if (!view.active) show();
    view.guides.hide();
    const mid = CC.FIELD / 2, box = designBox() || { x0: mid - 15, y0: mid - 15, x1: mid + 15, y1: mid + 15 };
    const x = (box.x0 + box.x1) / 2, z = (box.y0 + box.y1) / 2, size = Math.max(box.x1 - box.x0, box.y1 - box.y0, 16);
    view.light.cover(x, z, Math.min(140, size / 2 + 25));
    const fit = size * 0.62 / HALF_VIEW;
    view.orbit = { t: 0, yaw: 0, pitch: STRAIGHT_DOWN, dist: fit, startDist: fit, endDist: Math.max(18, size * 1.35 + 8),
      endPitch: 0.55, maxDist: 600, target: new THREE.Vector3(x, 0, z) };
  };
  view.stopReveal = () => {
    if (!before) { hide(); return; }
    view.orbit = before; before = null;   // back to drawing, where we were
    view.mode = 'draw'; view.user = true;
    CC.camera.proj = orbit.projection;
    view.light.reset();
  };
  view.startDraw = () => {
    const cam = CC.camera, [x, z] = cam.toWorld(cam.w / 2, cam.h / 2), dist = Math.max(8, cam.h * cam.mpp / (2 * HALF_VIEW));
    // start straight down, exactly the top view, then tilt into 3D
    view.orbit = { t: 0, yaw: 0, pitch: STRAIGHT_DOWN, dist, maxDist: 500, target: new THREE.Vector3(x, 0, z) };
    view.user = true; view.mode = 'draw';
    orbit.glide({ pitch: 0.9, dist: dist * 0.85, yaw: -0.35 }, 1.1);
    show();
    cam.proj = orbit.projection;
  };
  view.stopDraw = () => {
    const cam = CC.camera, o = view.orbit;
    cam.proj = null;
    // leave the top view over what the 3D view was looking at
    cam.mpp = clamp(2 * o.dist * HALF_VIEW / Math.max(1, cam.h), cam.MIN, cam.MAX);
    cam.centerOn(o.target.x, o.target.z);
    hide();
  };

  /* ---- for testing -------------------------------------------------------- */
  view.setQuality = (q) => { view.q = view.qMin = q; Object.assign(reach, { near: QUALITY[q].near, far: QUALITY[q].far }); applyQuality(); };
  // Milliseconds a frame takes to draw, measured with a blocking read so it is
  // honest even when the tab is in the background
  view.bench = (n = 20) => {
    const gl = renderer.getContext(), px = new Uint8Array(4), t0 = performance.now();
    for (let i = 0; i < n; i++) { step(1 / 60); renderer.render(scene, camera); }
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return +((performance.now() - t0) / n).toFixed(2);
  };
  return view;
}

// the box around everything pressed into the field, or null
function designBox() {
  let box = null;
  for (const o of CC.doc.objects) {
    if (o.mode === 'plant') continue;
    for (const inst of CC.geom.instances(o)) box = CC.geom.boxUnion(box, CC.shapes[o.type].bounds(inst));
  }
  return box;
}
