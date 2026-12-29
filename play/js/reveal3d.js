/* reveal3d.js: the way in to the 3D view (field3d/view.js). The view and
   three.js come after the page: when someone reaches for a 3D button, or once
   the page has been quiet for a while. By the time it is wanted it is ready. */
const CC = window.CC;
let view = null, loading = null;

function load() {
  loading ??= import('./field3d/view.js').then(async (m) => { view = m.createView(); await view.prepare(); return true; }).catch((err) => {
    console.error('3D view unavailable', err);
    document.querySelectorAll('.fc-3d').forEach((c) => c.remove());   // whatever was half built
    view = null; loading = null;   // so it can be tried again
    return false;
  });
  return loading;
}

const R3 = CC.reveal3d = {
  drawing: false,
  get active() { return !!view && view.active; },
  supported: () => !!CC.glsl,

  // the Reveal
  async start() {
    if (view && view.mode === 'reveal') return true;
    if (!(await load()) || !CC.reveal || !CC.reveal.on) return false;   // stopped while loading
    view.startReveal();
    return true;
  },
  stop() { if (view && view.mode === 'reveal') view.stopReveal(); },

  // drawing in 3D: the same tools and design
  async enterDraw() {
    if (R3.drawing) return true;
    if (!(await load())) return false;
    if (!R3.drawing) view.startDraw();
    R3.drawing = true;
    return true;
  },
  exitDraw() {
    if (!R3.drawing) return;
    R3.drawing = false;
    view.stopDraw();
  },

  // the tools' guides, drawn onto the ground (app.js)
  guidesStale: () => view.guides.stale(),
  guideBegin: () => (view.mode === 'draw' ? view.guides.begin() : null),
  guideEnd: () => view.guides.end(),

  // testing
  debug: () => view,
  stats: () => view && view.stats,
  bench: (n) => view && view.bench(n),
  setQuality: (q) => view && view.setQuality(q),
};

// Not over a metered connection, nor on a phone until it is asked for
const spare = !navigator.connection?.saveData && !matchMedia('(pointer: coarse)').matches;
const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 200));
if (spare) setTimeout(() => idle(load, { timeout: 4000 }), 1500);
