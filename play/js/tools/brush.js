/* Freehand brushes: Stomp (flattens) and Replant (the eraser). Both make a
   'stroke' object. A lazy rope between cursor and brush smooths the line,
   and every symmetry copy is painted live as you move. */
(function () {
  'use strict';
  var G = CC.geom, T = CC.toolkit, cam = CC.camera;

  function makeBrush(cfg) {
    var st = null;
    var tool = {
      id: cfg.id, label: cfg.label, key: cfg.key, title: cfg.title, icon: cfg.icon,
      cursor: 'none', brush: true,
      options: [
        { id: 'w', type: 'range', label: 'Width', min: 0.4, max: 14, step: 0.1, value: cfg.w, unit: 'm' },
        { id: 'smooth', type: 'range', label: 'Smoothing', min: 0, max: 1, step: 0.05, value: 0.45 }
      ],
      hover: null,
      onDown: function (ev) {
        var sym = CC.currentSym();
        st = {
          pts: [[ev.wx, ev.wy]], lazy: [ev.wx, ev.wy], sym: sym, mats: G.symMatrices(sym),
          w: tool.opts.w, mode: cfg.mode, travel: 0
        };
        CC.laymap.beginPreview();
        paintSeg([ev.wx, ev.wy], [ev.wx + 0.001, ev.wy], 0);
        CC.audio.press(st.w * st.w * 0.8 * st.mats.length, cfg.mode);
      },
      onMove: function (ev) {
        tool.hover = [ev.wx, ev.wy];
        if (!st) return;
        // lazy rope: the brush only moves once the cursor pulls the rope tight
        var rope = tool.opts.smooth * 46 * cam.mpp;
        var d = G.dist(st.lazy[0], st.lazy[1], ev.wx, ev.wy);
        if (d > rope) {
          var k = (d - rope) / d;
          st.lazy = [st.lazy[0] + (ev.wx - st.lazy[0]) * k, st.lazy[1] + (ev.wy - st.lazy[1]) * k];
        }
        var last = st.pts[st.pts.length - 1];
        var step = Math.max(0.12, st.w * 0.12, cam.mpp * 1.5);
        var seg = G.dist(last[0], last[1], st.lazy[0], st.lazy[1]);
        if (seg < step) return;
        var p = st.lazy.slice();
        st.pts.push(p);
        var back = st.pts[Math.max(0, st.pts.length - 4)];
        paintSeg(last, p, Math.atan2(p[1] - back[1], p[0] - back[0]));
        st.area = (st.area || 0) + seg * st.w * st.mats.length;
        CC.audio.press(seg * st.w * st.mats.length, st.mode);
        st.travel += seg;
        if (st.travel > 0.9) {
          st.travel = 0;
          if (CC.particles) st.mats.forEach(function (M) {
            var q = G.apply(M, p[0], p[1]);
            CC.particles.burst(q[0], q[1], 2, st.w * 0.5);
          });
        }
      },
      onUp: function () {
        if (!st) return;
        var s = st; st = null;
        var pts = G.simplify(s.pts, Math.max(0.03, s.w * 0.04)).map(function (p) {
          return [G.round(p[0]), G.round(p[1])];
        });
        CC.addObject({ type: 'stroke', mode: s.mode, sym: s.sym, pts: pts, w: G.round(s.w) });
        if (s.mode !== 'plant' && s.area > 1) CC.audio.complete(s.area * 0.35, false);
      },
      onCancel: function () { if (st) { st = null; CC.laymap.rebuild(); } },
      dragging: function () { return !!st; },
      onKey: function (e) {
        if (e.key === '[' || e.key === ']') {
          var w = tool.opts.w * (e.key === ']' ? 1.15 : 1 / 1.15);
          tool.opts.w = Math.max(0.4, Math.min(14, G.round(w, 1)));
          CC.emit('options', tool);
          return true;
        }
      },
      drawOverlay: function (ctx, O) {
        var c = st ? st.lazy : tool.hover;
        if (!c) return;
        var mats = st ? st.mats : G.symMatrices(CC.currentSym());
        var r = (st ? st.w : tool.opts.w) / 2;
        mats.forEach(function (M, i) {
          var q = G.apply(M, c[0], c[1]);
          O.ring(ctx, q[0], q[1], r, i === 0 ? (cfg.mode === 'plant' ? '#9fe870' : O.accent) : 'rgba(255,255,255,0.45)', i === 0 ? 0 : 3, i === 0 ? 1.6 : 1);
        });
        if (st && tool.hover) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = O.px(1);
          ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(tool.hover[0], tool.hover[1]); ctx.stroke();
          ctx.restore();
        }
      }
    };

    function paintSeg(a, b, ang) {
      var seg = CC.shapes.stroke.segment, box = null, pad = st.w;
      st.mats.forEach(function (M) {
        var pa = G.apply(M, a[0], a[1]), pb = G.apply(M, b[0], b[1]);
        box = G.boxUnion(box, { x0: Math.min(pa[0], pb[0]) - pad, y0: Math.min(pa[1], pb[1]) - pad,
          x1: Math.max(pa[0], pb[0]) + pad, y1: Math.max(pa[1], pb[1]) + pad });
      });
      CC.laymap.drawOnTop(function (ctx, paint) {
        paint.mode = st.mode;
        st.mats.forEach(function (M) {
          seg(ctx, paint, G.apply(M, a[0], a[1]), G.apply(M, b[0], b[1]), st.w, G.mapAngle(M, ang));
        });
      }, box);
    }

    CC.registerTool(tool);
  }

  makeBrush({
    id: 'stomp', mode: 'flatten', label: 'Stomp', key: 'b', w: 2.5,
    title: 'Stomp brush: flatten crop freehand ([ and ] change the width)',
    icon: '<path d="M4 18c3-7 6-9 8-6s5 1 8-6" stroke-width="2.6"/>'
  });
  makeBrush({
    id: 'replant', mode: 'plant', label: 'Replant', key: 'e', w: 3,
    title: 'Replant brush: stand crop back up where you did not want it flattened',
    icon: '<path d="M12 21v-9"/><path d="M12 13c0-4-3-6.5-7-6.5 0 4 3 6.5 7 6.5z"/><path d="M12 10.5c0-3.4 2.6-5.5 6-5.5 0 3.4-2.6 5.5-6 5.5z"/>'
  });
})();
