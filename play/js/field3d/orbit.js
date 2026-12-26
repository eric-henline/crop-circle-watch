/* orbit.js: the camera. It circles a point on the ground (view.orbit: yaw,
   pitch, dist, target), moved by the opening descent, by eased moves, or by
   hand. */
import * as THREE from './three.js';
import { HALF_VIEW, STRAIGHT_DOWN, clamp } from './settings.js';
const CC = window.CC, F = CC.FIELD;

const ease = (k) => k * k * (3 - 2 * k), mix = (a, b, k) => a + (b - a) * k;

export function createOrbit(view) {
  const { canvas, camera } = view, ray = new THREE.Raycaster(), pointer = new THREE.Vector2(), spot = new THREE.Vector3();

  // The Reveal's descent: from straight overhead down to a low, slowly turning view
  function descend(o) {
    const k = ease(clamp((o.t - 0.6) / 9, 0, 1));
    o.pitch = mix(STRAIGHT_DOWN, o.endPitch, k);
    o.dist = mix(o.startDist, o.endDist, k);
    o.yaw = -0.55 * k - Math.max(0, o.t - 9.6) * 0.025;
  }
  function move(o, dt) {
    const a = view.anim; a.t += dt;
    const k = ease(Math.min(1, a.t / a.dur));
    for (const key of ['pitch', 'dist', 'yaw']) if (a.to[key] != null) o[key] = mix(a.from[key], a.to[key], k);
    if (a.to.x != null) { o.target.x = mix(a.from.x, a.to.x, k); o.target.z = mix(a.from.z, a.to.z, k); }
    if (k >= 1) view.anim = null;
  }
  function update(dt) {
    const o = view.orbit;
    o.t += dt;
    if (!view.user) descend(o); else if (view.anim) move(o, dt);
    const flat = Math.cos(o.pitch) * o.dist;
    camera.position.set(o.target.x + Math.sin(o.yaw) * flat, o.target.y + Math.sin(o.pitch) * o.dist, o.target.z + Math.cos(o.yaw) * flat);
    camera.lookAt(o.target);
    camera.updateMatrixWorld();
    // the 2D camera's scale stands in for this view's: metres per CSS pixel at the target
    if (view.mode === 'draw') CC.camera.mpp = 2 * o.dist * HALF_VIEW / Math.max(1, canvas.clientHeight);
  }
  // an eased move to any of pitch, dist, yaw, x, z
  function glide(to, seconds) {
    const o = view.orbit;
    view.anim = { t: 0, dur: seconds, to, from: { pitch: o.pitch, dist: o.dist, yaw: o.yaw, x: o.target.x, z: o.target.z } };
  }
  function keepNear() {
    const t = view.orbit.target, m = F * 0.35;
    t.x = clamp(t.x, -m, F + m); t.z = clamp(t.z, -m, F + m);
  }

  /* While drawing in 3D the tools go on using CC.camera; this is what it hands
     over to (CC.camera.proj). */
  const projection = {
    toWorld(sx, sy) {
      ray.setFromCamera(pointer.set(sx / (canvas.clientWidth || 1) * 2 - 1, 1 - sy / (canvas.clientHeight || 1) * 2), camera);
      const { origin: o, direction: d } = ray.ray;
      if (d.y > -0.02) {   // above the horizon: the far edge of what can be reached
        const f = Math.hypot(d.x, d.z) || 1;
        return [o.x + d.x / f * 400, o.z + d.z / f * 400];
      }
      // step onto the crop's surface: a plane at canopy height, then the real height
      let y = view.U.uHeight.value * 0.9, x = 0, z = 0;
      for (let i = 0; i < 4; i++) {
        const t = (y - o.y) / d.y;
        x = o.x + d.x * t; z = o.z + d.z * t;
        y = view.ground.heightAt(x, z);
      }
      return [x, z];
    },
    toScreen(wx, wy) {
      const v = spot.set(wx, view.ground.heightAt(wx, wy), wy).project(camera);
      return v.z > 1 ? null : [(v.x + 1) / 2 * canvas.clientWidth, (1 - v.y) / 2 * canvas.clientHeight];
    },
    zoomAt(sx, sy, factor) {   // toward the point under the cursor
      view.anim = null;
      const o = view.orbit, p = projection.toWorld(sx, sy), dist = clamp(o.dist * factor, 3, 500), k = 1 - dist / o.dist;
      o.target.x += (p[0] - o.target.x) * k; o.target.z += (p[1] - o.target.z) * k;
      o.dist = dist;
      keepNear();
    },
    pan(dx, dy) {
      view.anim = null;
      const o = view.orbit, m = CC.camera.mpp, c = Math.cos(o.yaw), s = Math.sin(o.yaw), slant = dy / Math.max(0.35, Math.sin(o.pitch));
      o.target.x -= (c * dx + s * slant) * m;
      o.target.z += (s * dx - c * slant) * m;
      keepNear();
    },
    turn(radians) { view.anim = null; view.user = true; view.orbit.yaw += radians; },
    orbit(dx, dy) {
      view.anim = null;
      view.orbit.yaw -= dx * 0.006;
      view.orbit.pitch = clamp(view.orbit.pitch + dy * 0.005, 0.07, STRAIGHT_DOWN);
    },
    // a 2D view {x, y, mpp} (top-left corner, metres per pixel): look at its middle from a matching distance
    animateTo(v, ms) {
      const { w, h } = CC.camera;
      glide({ dist: Math.max(8, v.mpp * h / (2 * HALF_VIEW) * 1.1), x: v.x + w / 2 * v.mpp, z: v.y + h / 2 * v.mpp }, (ms || 900) / 1000);
    },
  };

  listen(view);
  return { update, glide, projection };
}

// Looking around during the Reveal: one finger or a drag turns the view, two
// fingers or the wheel zoom. (While drawing, app.js has the pointer.)
function listen(view) {
  const { canvas } = view, fingers = new Map();
  let drag = null, gap = 0;
  const spread = () => { const [a, b] = [...fingers.values()]; return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])); };
  const zoom = (k) => { view.user = true; view.orbit.dist = clamp(view.orbit.dist * k, 2.5, view.orbit.maxDist); };
  const lift = (e) => { fingers.delete(e.pointerId); drag = null; };

  canvas.addEventListener('pointerdown', (e) => {
    if (view.mode !== 'reveal') return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 2) gap = spread();
    drag = fingers.size === 1 ? [e.clientX, e.clientY] : null;
    if (drag) try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* the pointer has already gone */ }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 2) { const g = spread(); zoom(gap / g); gap = g; return; }
    if (!drag) return;
    view.user = true;
    view.orbit.yaw -= (e.clientX - drag[0]) * 0.005;
    view.orbit.pitch = clamp(view.orbit.pitch + (e.clientY - drag[1]) * 0.004, 0.05, 1.52);
    drag = [e.clientX, e.clientY];
  });
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('wheel', (e) => {
    if (view.mode !== 'reveal') return;
    e.preventDefault();
    zoom(Math.exp(e.deltaY * 0.0012));
  }, { passive: false });
}
