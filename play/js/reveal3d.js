/* reveal3d.js: the way in to the 3D view (field3d/view.js). Loaded with the
   page, but the view and three.js are fetched only the first time they are
   wanted, so drawing never pays for them. */
const CC = window.CC;
let view = null, loading = null;

function load() {
  loading ??= import('./field3d/view.js').then((m) => { view = m.createView(); return true; }).catch((err) => {
    console.error('3D view unavailable', err);
    document.querySelectorAll('.fc-3d').forEach((c) => c.remove());   // whatever was half built
    loading = null;   // so it can be tried again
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
