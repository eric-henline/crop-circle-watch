/* meter.js: how long the graphics chip really takes over a frame.

   The time between frames is no guide: a browser hands out fewer of them to a
   window that is not in front, and that says nothing about how hard the scene
   is to draw. Where the browser has no such clock, ms stays null. */
export function createMeter(gl) {
  const clock = gl.getExtension('EXT_disjoint_timer_query_webgl2'), EVERY = 7;   // an odd number, so it sees frames with and without shadows
  let frame = 0, open = false, waiting = null, ms = null;

  function collect() {
    if (!waiting || !gl.getQueryParameter(waiting, gl.QUERY_RESULT_AVAILABLE)) return;
    const took = gl.getQueryParameter(waiting, gl.QUERY_RESULT) / 1e6;
    if (!gl.getParameter(clock.GPU_DISJOINT_EXT) && took > 0) ms = ms === null ? took : ms + (Math.min(took, 60) - ms) * 0.2;
    gl.deleteQuery(waiting); waiting = null;
  }
  return {
    get ms() { return ms; },
    works: !!clock,
    begin() {
      if (!clock) return;
      collect();
      if (waiting || ++frame % EVERY) return;
      waiting = gl.createQuery(); gl.beginQuery(clock.TIME_ELAPSED_EXT, waiting); open = true;
    },
    end() { if (open) { gl.endQuery(clock.TIME_ELAPSED_EXT); open = false; } },
    expect(factor) { if (ms !== null) ms *= factor; },   // the picture has changed size: a first guess at what it costs now
  };
}
