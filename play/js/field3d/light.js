/* light.js: the sun or moon, the light of the sky, and the shadows they cast. */
import * as THREE from './three.js';
import { clamp } from './settings.js';
const CC = window.CC;

const DISTANCE = 300;   // how far away the light stands from what it lights, in metres
// linear colours: by day, near sunrise and sunset, and at night
const rgb = (r, g, b) => new THREE.Color().setRGB(r, g, b);
const ZENITH = { day: rgb(0.09, 0.23, 0.58), low: rgb(0.13, 0.18, 0.42), night: rgb(0.03, 0.045, 0.10) };
const HORIZON = { day: rgb(0.50, 0.64, 0.82), low: rgb(0.95, 0.56, 0.27), night: rgb(0.07, 0.09, 0.15) };

export function createLight(view) {
  const { U, scene, renderer } = view;
  const sky = new THREE.HemisphereLight(0xffffff, 0xffffff, 1), sun = new THREE.DirectionalLight(0xffffff, 2.3);
  sky.groundColor.setRGB(0.30, 0.24, 0.16);
  sun.castShadow = true;
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
  scene.add(sky, sun, sun.target);
  let centre = [0, 0], reach = 0, last = '';

  return {
    // shadows cover a square around (x, z), out to `half` metres each way
    cover(x, z, half) {
      const cam = sun.shadow.camera;
      cam.left = cam.bottom = -half; cam.right = cam.top = half; cam.near = 1; cam.far = 600;
      cam.updateProjectionMatrix();
      centre = [x, z]; reach = half; last = '';
    },
    // the same, but only once the view has moved well away from what is covered
    follow(x, z, half) {
      if (Math.abs(half - reach) > reach * 0.15 || Math.hypot(x - centre[0], z - centre[1]) > half * 0.25) this.cover(x, z, half);
    },
    reset() { reach = 0; last = ''; },
    setShadowSize(px) {
      const { mapSize, map } = sun.shadow;
      if (mapSize.x === px) return;
      mapSize.set(px, px);
      if (map) { map.dispose(); sun.shadow.map = null; }
    },
    // true if the light has moved, so shadows need drawing again
    update() {
      const { hour, day } = CC.settings, key = hour.toFixed(2) + '|' + day;   // steps of 0.6 game minutes: a few times a second
      if (key === last) return false;
      last = key;
      const now = CC.sun.lighting(hour, day), [cx, cz] = centre;
      const [x, y, z] = now.sun;   // toward the light, in field axes (x east, y south, z up); the moon after sunset
      sun.target.position.set(cx, 0, cz);
      sun.position.set(cx + x * DISTANCE, z * DISTANCE, cz + y * DISTANCE);
      sun.color.setRGB(...now.light);
      sky.color.setRGB(...now.amb.map((a) => a * 2.4));
      const low = 1 - clamp(now.el / 25, 0, 1), warm = Math.min(1, 1.7 * low ** 3), gold = warm * (1 - now.night);
      sky.intensity = 1 + 1.4 * gold;   // the eye opens up as the light goes
      renderer.toneMappingExposure = 1.15 * (1 + 0.2 * gold);
      U.uZenith.value.copy(ZENITH.day).lerp(ZENITH.low, low * 0.7).lerp(ZENITH.night, now.night);
      U.uHorizon.value.copy(HORIZON.day).lerp(HORIZON.low, warm).lerp(HORIZON.night, now.night);
      U.uSunCol.value.setRGB(...now.light);
      U.uNight.value = now.night;
      U.uSunDir.value.set(x, z, y).normalize();
      scene.fog.color.copy(U.uHorizon.value);
      return true;
    },
  };
}
