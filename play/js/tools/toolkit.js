/* toolkit.js: shared pieces for tools. Snapping, Flatten/Replant mode,
   and makeShapeTool(), which turns "press, drag, release" into a shape with
   a live preview pressed into the crop. A new drag-to-make tool is one call. */
(function () {
  'use strict';
  var T = CC.toolkit = {};
  var G = CC.geom, cam = CC.camera;

  T.tol = function (px) { return px * cam.mpp; };

  T.MODE_OPTION = {
    id: 'mode', type: 'segmented', label: 'Mode', value: 'flatten',
    choices: [{ value: 'flatten', label: 'Flatten' }, { value: 'plant', label: 'Replant' }],
    help: 'Hold Alt while drawing to swap'
  };
  // Which way the crop is folded: round the shape (circles, polygons) or
  // along the path (lines). X flips it.
  T.LAY_OPTION = {
    id: 'lay', type: 'segmented', label: 'Lay', value: 'cw',
    choices: [{ value: 'cw', label: 'Clockwise' }, { value: 'ccw', label: 'Reverse' }],
    help: 'X flips the lay direction'
  };
  T.LAY_LINE = {
    id: 'lay', type: 'segmented', label: 'Lay', value: 'fwd',
    choices: [{ value: 'fwd', label: 'Forward' }, { value: 'rev', label: 'Reverse' }],
    help: 'X flips the lay direction'
  };
  T.spin = function (tool) { return tool.opts.lay === 'ccw' ? -1 : 1; };
  T.mode = function (tool, ev) {
    var m = tool.opts.mode || 'flatten';
    if (ev && ev.alt) m = m === 'plant' ? 'flatten' : 'plant';
    return m;
  };

  function eachInstance(fn) {
    CC.doc.objects.forEach(function (o) {
      var sh = CC.shapes[o.type];
      CC.geom.instances(o).forEach(function (inst) { fn(inst, sh, o); });
    });
  }

  // Snap a point to the symmetry stake, the field centre, and object key points.
  T.snapPoint = function (x, y, skipId) {
    if (!CC.settings.snap) return { x: x, y: y };
    var best = null, bd = T.tol(11);
    function test(px, py, what) {
      var d = G.dist(x, y, px, py);
      if (d < bd) { bd = d; best = { x: px, y: py, snapped: true, what: what }; }
    }
    test(CC.settings.symCx, CC.settings.symCy, 'centre');
    test(CC.FIELD / 2, CC.FIELD / 2, 'field centre');
    // a commission's pegs (commissions.js)
    CC.commission.pegs().forEach(function (p) { test(p[0], p[1], 'peg'); });
    eachInstance(function (inst, sh, o) {
      if (o.id === skipId || !sh.snapPoints) return;
      sh.snapPoints(inst).forEach(function (p) { test(p[0], p[1], 'point'); });
    });
    return best || { x: x, y: y };
  };

  // Snap a radius to the edges of anything already centred on (cx, cy).
  T.snapRadius = function (cx, cy, r, ev) {
    if (ev && ev.shift) return { r: Math.max(0.5, Math.round(r * 2) / 2), snapped: true };
    if (!CC.settings.snap) return { r: r };
    var best = null, bd = T.tol(9);
    eachInstance(function (inst, sh) {
      if (!sh.snapRadii || inst.cx == null) return;
      if (G.dist(cx, cy, inst.cx, inst.cy) > 0.05) return;
      sh.snapRadii(inst).forEach(function (rr) {
        var d = Math.abs(rr - r);
        if (rr > 0 && d < bd) { bd = d; best = { r: rr, snapped: true }; }
      });
    });
    return best || { r: r };
  };

  T.snapAngle = function (a, ev) {
    if (!ev || !ev.shift) return a;
    var s = Math.PI / 12;
    return Math.round(a / s) * s;
  };

  /* makeShapeTool(def): def is a normal tool def plus
       build(start, cur, ev, tool) -> object params (without id/mode/sym) or null
       guides(ctx, O, state)       -> optional extra overlay while dragging
     state = { start:{x,y,snapped}, cur:[x,y], obj } */
  /* Rough area of one instance of an object, square metres (for sound). */
  T.area = function (o) {
    var sh = CC.shapes[o.type];
    if (sh && sh.area) return sh.area(o);
    if (o.type === 'circle') return o.ring ? 2 * Math.PI * o.r * o.thick : Math.PI * o.r * o.r;
    if (o.type === 'plank') return Math.hypot(o.x2 - o.x1, o.y2 - o.y1) * o.w;
    if (o.type === 'polygon') {
      var full = 0.5 * o.sides * o.r * o.r * Math.sin(2 * Math.PI / o.sides) * (o.star ? o.inner : 1);
      return o.outline ? 2 * o.sides * o.r * Math.sin(Math.PI / o.sides) * o.thick : full;
    }
    var b = sh.bounds(o); return (b.x1 - b.x0) * (b.y1 - b.y0) * 0.6;
  };
  T.makeShapeTool = function (def) {
    var st = null;
    def.cursor = def.cursor || 'crosshair';
    def.onDown = function (ev) {
      var s = T.snapPoint(ev.wx, ev.wy);
      st = { start: s, cur: [s.x, s.y], obj: null, turn: 0, lastAng: null };
      CC.laymap.beginPreview();
      CC.audio.thunk();
      if (CC.particles) CC.particles.burst(s.x, s.y, 6, 0.6);
    };
    def.onMove = function (ev) {
      def.hover = [ev.wx, ev.wy];
      if (!st) return;
      st.cur = [ev.wx, ev.wy];
      // which way round is the rope being walked? (sets the swirl direction)
      var ang = Math.atan2(ev.wy - st.start.y, ev.wx - st.start.x);
      if (st.lastAng != null) {
        var da = ang - st.lastAng;
        if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2;
        st.turn += da;
      }
      st.lastAng = ang;
      var o = def.build(st.start, st.cur, ev, def, st);
      if (o) {
        o.type = def.shape; o.mode = T.mode(def, ev); o.sym = CC.currentSym();
        var moved = !st.obj || G.dist(ev.wx, ev.wy, st.prevX || 0, st.prevY || 0) > T.tol(6);
        st.obj = o;
        CC.laymap.preview([o]);
        if (moved) {
          st.prevX = ev.wx; st.prevY = ev.wy;
          if (CC.particles) CC.particles.burst(ev.wx, ev.wy, 2, 0.4);
        }
        // sound follows the crop actually going down: the growth in area
        var n = Math.max(1, o.sym ? o.sym.n * (o.sym.mirror ? 2 : 1) : 1);
        var a = T.area(o) * n;
        if (a > (st.area || 0)) {
          CC.audio.press(a - (st.area || 0), o.mode);
          st.area = a;
        }
      }
    };
    // Ghost: a tool with def.ghost shows, under the cursor, the shape it
    // would make at the last size used (def.ghost is the first-use vector).
    // A click without a drag places exactly that.
    function ghostAt(x, y) {
      if (!def.ghost) return null;
      var v = def.lastVec || def.ghost;
      var o = def.build({ x: x, y: y }, [x + v[0], y + v[1]], {}, def, { turn: 0 });
      if (!o) return null;
      o.type = def.shape; o.mode = T.mode(def); o.sym = CC.currentSym();
      return o;
    }
    def.onUp = function () {
      if (!st) return;
      var o = st.obj, st0 = st;
      st = null;
      var dragged = G.dist(st0.cur[0], st0.cur[1], st0.start.x, st0.start.y) > T.tol(5);
      if (def.ghost) {
        if (!dragged) {
          o = ghostAt(st0.start.x, st0.start.y);
          if (o) { CC.laymap.preview([o]); st0.area = 0; }
        } else if (o && def.valid(o)) {
          def.lastVec = [st0.cur[0] - st0.start.x, st0.cur[1] - st0.start.y];
        }
      }
      if (o && def.valid(o)) {
        CC.addObject(o);
        if (o.mode !== 'plant') CC.audio.complete(st0.area || T.area(o), o.type === 'circle', o.spin);
        else CC.audio.settle();
      } else {
        CC.laymap.rebuild();
      }
    };
    def.onCancel = function () { if (st) { st = null; CC.laymap.rebuild(); } };
    def.dragging = function () { return !!st; };
    def.drawOverlay = function (ctx, O) {
      if (!st) {
        if (def.hover) {
          var s = T.snapPoint(def.hover[0], def.hover[1]);
          if (s.snapped) O.ring(ctx, s.x, s.y, O.px(7), O.accent, 0, 1.5);
          var g = ghostAt(s.x, s.y);
          if (g) {
            ctx.save(); ctx.setLineDash([O.px(5), O.px(4)]);
            O.outlineObject(ctx, g, 'rgba(255,248,230,0.85)', 0.75);
            ctx.restore();
            O.stake(ctx, s.x, s.y, O.paper);
            if (def.ghostLabel) O.label(ctx, def.ghostLabel(g) + (def.lastVec ? '' : '  drag to size'), s.x, s.y);
          }
        }
        return;
      }
      if (def.guides) def.guides(ctx, O, st);
      O.stake(ctx, st.start.x, st.start.y);
    };
    CC.registerTool(def);
    return def;
  };
})();
