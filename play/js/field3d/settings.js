/* settings.js: what the 3D view trades for speed, and small maths helpers. */

// The governor in view.js steps along this list until frames run smoothly.
// dpr: pixel ratio cap; near: radius of dense stalks (m); far: how far
// off single stalks are still drawn (m); shadow: map size.
export const QUALITY = [
  { dpr: 2, near: 11, far: 95, shadow: 4096 },
  { dpr: 1.7, near: 11, far: 95, shadow: 4096 },
  { dpr: 1.45, near: 10.5, far: 85, shadow: 4096 },
  { dpr: 1.25, near: 9.5, far: 75, shadow: 4096 },
  { dpr: 1, near: 8, far: 60, shadow: 2048 },
  { dpr: 0.9, near: 6, far: 45, shadow: 2048 },
  { dpr: 0.75, near: 4, far: 28, shadow: 2048 },
];
// a phone's screen shows less sky, and its chip has less to spare
export const SMALL = Math.min(screen.width, screen.height, innerWidth) < 700;

export const FOV = 38;   // degrees, top to bottom
export const HALF_VIEW = Math.tan(FOV / 2 * Math.PI / 180);   // half the height seen from 1 m away
export const STRAIGHT_DOWN = 1.53;   // camera pitch, a hair under 90 degrees

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Repeatable random numbers (mulberry32), so the country looks the same on every visit
export function random(seed) {
  let a = seed;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
