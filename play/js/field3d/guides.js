/* guides.js: the tools' guides (ropes, outlines, symmetry lines), drawn on a
   canvas in field metres and laid over the ground as a texture. */
import * as THREE from './three.js';
import { clamp } from './settings.js';
const CC = window.CC;

const SIZE = 2048, REFRESH = 250;   // redraw at least this often (ms), whatever the key says

export function createGuides(view) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d'), texture = new THREE.CanvasTexture(canvas), rect = view.U.uGuideRect.value;
  texture.flipY = false; texture.generateMipmaps = false; texture.minFilter = THREE.LinearFilter; texture.colorSpace = THREE.SRGBColorSpace;
  view.U.uGuide.value = texture;
  let key = '', drawn = 0;

  return {
    /* Sending the canvas to the graphics chip is dear, so the overlay is drawn
       again only when the view, the pointer or the design has moved. */
    stale() {
      const c = view.camera.matrixWorld.elements, p = CC.pointer, now = performance.now();
      const k = [c[8], c[9], c[12], c[13], c[14], p && p[0], p && p[1], CC.laymap.version, CC.tool && CC.tool.id].join();
      if (k === key && now - drawn < REFRESH) return false;
      key = k; drawn = now;
      return true;
    },
    // a context in field metres, over a patch of ground around the pointer
    begin() {
      const width = clamp(CC.camera.mpp * 1800, 24, 260), { target } = view.orbit, c = CC.pointer || [target.x, target.z], k = SIZE / width;
      rect.set(c[0] - width / 2, c[1] - width / 2, width);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.setTransform(k, 0, 0, k, -rect.x * k, -rect.y * k);
      return ctx;
    },
    end() { texture.needsUpdate = true; },
    hide() { rect.set(0, 0, 0); key = ''; },
  };
}
