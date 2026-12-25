/* The drag-to-make tools: stake and rope (circle/ring), plank (straight
   path), polygon/star. Each is a makeShapeTool() call. */
(function () {
  'use strict';
  var T = CC.toolkit, G = CC.geom;

  /* ---- Stake and rope ------------------------------------------------ */
  T.makeShapeTool({
    id: 'circle', shape: 'circle', label: 'Circle', key: 'c',
    title: 'Stake and rope: press at the centre, drag out the radius',
    icon: '<circle cx="12" cy="12" r="8"/><path d="M12 12h8"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>',
    options: [
      { id: 'style', type: 'segmented', label: 'Shape', value: 'disc',
        choices: [{ value: 'disc', label: 'Disc' }, { value: 'ring', label: 'Ring' }] },
      { id: 'thick', type: 'range', label: 'Ring width', min: 0.4, max: 14, step: 0.1, value: 3, unit: 'm',
        visible: function (o) { return o.style === 'ring'; } },
      T.LAY_OPTION,
      T.MODE_OPTION
    ],
    build: function (s, cur, ev, tool, st) {
      var r = G.dist(s.x, s.y, cur[0], cur[1]);
      r = T.snapRadius(s.x, s.y, r, ev).r;
      st.r = r;
      var ring = tool.opts.style === 'ring';
      var thick = Math.min(tool.opts.thick, r * 2);
      return { cx: s.x, cy: s.y, r: r, ring: ring, thick: ring ? thick : 0, spin: T.spin(tool) };
    },
    valid: function (o) { return o.r >= 0.3; },
    ghost: [8, 0],
    ghostLabel: function (o) { return (o.ring ? 'ring ' : 'r ') + o.r.toFixed(1) + ' m'; },
    guides: function (ctx, O, st) {
      if (!st.obj) return;
      var a = Math.atan2(st.cur[1] - st.start.y, st.cur[0] - st.start.x);
      var ex = st.start.x + Math.cos(a) * st.r, ey = st.start.y + Math.sin(a) * st.r;
      O.ring(ctx, st.start.x, st.start.y, st.r, 'rgba(255,255,255,0.55)', 5, 1);
      O.rope(ctx, st.start.x, st.start.y, ex, ey);
      O.label(ctx, (st.obj.ring ? 'ring ' : 'r ') + st.r.toFixed(1) + ' m', ex, ey);
    }
  });

  /* ---- Plank (straight path) ------------------------------------------ */
  T.makeShapeTool({
    id: 'plank', shape: 'plank', label: 'Line', key: 'l',
    title: 'Plank: drag a straight path (Shift snaps the angle)',
    icon: '<path d="M4 18L20 6" stroke-width="3.2"/><path d="M3 15l3 4M18 3l3 4"/>',
    options: [
      { id: 'w', type: 'range', label: 'Width', min: 0.4, max: 12, step: 0.1, value: 2, unit: 'm' },
      T.LAY_LINE,
      T.MODE_OPTION
    ],
    build: function (s, cur, ev, tool) {
      var dx = cur[0] - s.x, dy = cur[1] - s.y, L = Math.hypot(dx, dy);
      var a = T.snapAngle(Math.atan2(dy, dx), ev);
      var e = T.snapPoint(s.x + Math.cos(a) * L, s.y + Math.sin(a) * L);
      if (ev.shift) e = { x: s.x + Math.cos(a) * L, y: s.y + Math.sin(a) * L };
      return { x1: s.x, y1: s.y, x2: e.x, y2: e.y, w: tool.opts.w, rev: tool.opts.lay === 'rev' };
    },
    valid: function (o) { return G.dist(o.x1, o.y1, o.x2, o.y2) >= 0.3; },
    guides: function (ctx, O, st) {
      if (!st.obj) return;
      var o = st.obj;
      O.rope(ctx, o.x1, o.y1, o.x2, o.y2);
      O.stake(ctx, o.x2, o.y2, O.paper);
      O.label(ctx, G.dist(o.x1, o.y1, o.x2, o.y2).toFixed(1) + ' m', o.x2, o.y2);
    }
  });

  /* ---- Polygon / star --------------------------------------------- */
  T.makeShapeTool({
    id: 'polygon', shape: 'polygon', label: 'Polygon', key: 'p',
    title: 'Polygon or star: press at the centre, drag to a corner',
    icon: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
    options: [
      { id: 'star', type: 'segmented', label: 'Shape', value: true,
        choices: [{ value: false, label: 'Polygon' }, { value: true, label: 'Star' }] },
      { id: 'sides', type: 'range', label: 'Points', min: 3, max: 12, step: 1, value: 5 },
      { id: 'inner', type: 'range', label: 'Star depth', min: 0.15, max: 0.9, step: 0.01, value: 0.45,
        visible: function (o) { return o.star; } },
      { id: 'fill', type: 'segmented', label: 'Style', value: 'filled',
        choices: [{ value: 'filled', label: 'Filled' }, { value: 'outline', label: 'Outline' }] },
      { id: 'thick', type: 'range', label: 'Path width', min: 0.4, max: 8, step: 0.1, value: 1.6, unit: 'm',
        visible: function (o) { return o.fill === 'outline'; } },
      T.LAY_OPTION,
      T.MODE_OPTION
    ],
    build: function (s, cur, ev, tool, st) {
      var dx = cur[0] - s.x, dy = cur[1] - s.y;
      var r = T.snapRadius(s.x, s.y, Math.hypot(dx, dy), ev.shift ? null : ev).r;
      st.r = r;
      return {
        cx: s.x, cy: s.y, r: r, rot: T.snapAngle(Math.atan2(dy, dx), ev),
        sides: tool.opts.sides | 0, star: !!tool.opts.star, inner: tool.opts.inner,
        outline: tool.opts.fill === 'outline', thick: tool.opts.thick, spin: T.spin(tool)
      };
    },
    valid: function (o) { return o.r >= 0.4; },
    ghost: [0, -8],
    ghostLabel: function (o) { return (o.r * 2).toFixed(1) + ' m across'; },
    guides: function (ctx, O, st) {
      if (!st.obj) return;
      var o = st.obj, ex = o.cx + Math.cos(o.rot) * o.r, ey = o.cy + Math.sin(o.rot) * o.r;
      O.rope(ctx, o.cx, o.cy, ex, ey);
      O.label(ctx, (o.r * 2).toFixed(1) + ' m', ex, ey);
    }
  });
})();
