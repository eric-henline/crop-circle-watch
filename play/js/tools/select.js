/* Select / move. Click to pick, Shift-click to add, drag empty crop for a
   box. Drag to move (Alt-drag copies). Corner handle scales, top handle
   rotates. With symmetry, dragging one copy moves every copy round the
   centre; drag the magenta centre stake to move the whole set. */
(function () {
  'use strict';
  var G = CC.geom, T = CC.toolkit, cam = CC.camera;
  var drag = null, hoverId = null;

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function symActive() { return CC.settings.symN > 1 || CC.settings.mirror; }

  function hitTest(x, y) {
    var tol = T.tol(6), objs = CC.doc.objects;
    for (var i = objs.length - 1; i >= 0; i--) {
      var o = objs[i], sh = CC.shapes[o.type], mats = G.symMatrices(o.sym);
      for (var k = 0; k < mats.length; k++) {
        var inst = k === 0 ? o : sh.transform(o, mats[k]);
        if (sh.hit(inst, x, y, tol)) return { o: o, M: mats[k] };
      }
    }
    return null;
  }
  function selBox() {
    var box = null;
    CC.selected().forEach(function (o) { box = G.boxUnion(box, CC.shapes[o.type].bounds(o)); });
    return box;
  }
  // a shared symmetry centre for the whole selection, if there is one
  function selSym() {
    var sel = CC.selected(), s0 = sel.length && sel[0].sym;
    if (!s0) return null;
    for (var i = 1; i < sel.length; i++) {
      var s = sel[i].sym;
      if (!s || Math.abs(s.cx - s0.cx) > 0.01 || Math.abs(s.cy - s0.cy) > 0.01) return null;
    }
    return s0;
  }
  function handles() {
    var b = selBox();
    if (!b) return null;
    var cx = (b.x0 + b.x1) / 2;
    return {
      box: b, pivot: [cx, (b.y0 + b.y1) / 2],
      scale: [b.x1 + T.tol(4), b.y1 + T.tol(4)],
      rotate: [cx, b.y0 - T.tol(26)]
    };
  }
  function replace(o) {
    var objs = CC.doc.objects;
    for (var i = 0; i < objs.length; i++) if (objs[i].id === o.id) { objs[i] = o; return; }
  }
  // Apply M to a whole object, symmetry centre included.
  function transformWhole(o, M) {
    var t = G.transformObject(o, M);
    if (o.sym) {
      var c = G.apply(M, o.sym.cx, o.sym.cy);
      t.sym = Object.assign({}, o.sym, { cx: c[0], cy: c[1] });
    }
    return t;
  }
  function ensureCheckpoint() {
    if (!drag.checkpointed) { CC.checkpoint(); drag.checkpointed = true; }
  }

  /* ---- actions also exposed as buttons -------------------------------- */
  function targets() { return CC.selection.length ? CC.selected() : CC.doc.objects.slice(); }
  var A = {
    mirrorCopy: function (axis) {
      var src = targets();
      if (!src.length) return;
      var s = CC.settings;
      var M = axis === 'v' ? G.reflectY(s.symCy) : G.reflectX(s.symCx);
      CC.checkpoint();
      var made = src.map(function (o) {
        var t = transformWhole(o, M); t.id = CC.uid();
        CC.doc.objects.push(t); return t.id;
      });
      CC.changed(); CC.select(made);
      CC.ui.toast('Mirrored copy across the centre stake. Drag the stake to move the mirror line.');
      CC.audio.settle();
    },
    flip: function () {
      var sel = CC.selected(), b = selBox();
      if (!sel.length) return;
      var M = G.reflectX((b.x0 + b.x1) / 2);
      CC.checkpoint();
      sel.forEach(function (o) { replace(G.transformObject(o, M)); });
      CC.changed();
    },
    duplicate: function () {
      var sel = CC.selected();
      if (!sel.length) return;
      CC.checkpoint();
      var M = G.translate(4, 4);
      var made = sel.map(function (o) {
        var t = G.transformObject(o, M); t.id = CC.uid(); CC.doc.objects.push(t); return t.id;
      });
      CC.changed(); CC.select(made);
    },
    remove: function () {
      if (!CC.selection.length) return;
      CC.checkpoint();
      CC.doc.objects = CC.doc.objects.filter(function (o) { return CC.selection.indexOf(o.id) < 0; });
      CC.select([]); CC.changed();
    },
    order: function (front) {
      if (!CC.selection.length) return;
      CC.checkpoint();
      var sel = CC.doc.objects.filter(function (o) { return CC.selection.indexOf(o.id) >= 0; });
      var rest = CC.doc.objects.filter(function (o) { return CC.selection.indexOf(o.id) < 0; });
      CC.doc.objects = front ? rest.concat(sel) : sel.concat(rest);
      CC.changed();
    },
    // fold the selected crop the other way round
    flipLay: function () {
      var sel = CC.selected();
      if (!sel.length) return;
      CC.checkpoint();
      sel.forEach(function (o) {
        if (o.type === 'circle' || o.type === 'polygon') o.spin = -(o.spin || 1);
        else o.rev = !o.rev;
      });
      CC.changed();
    },
    setMode: function (mode) {
      var sel = CC.selected();
      if (!sel.length) return;
      CC.checkpoint();
      sel.forEach(function (o) { o.mode = mode; });
      CC.changed();
    }
  };
  CC.selectActions = A;
  function hasSel() { return CC.selection.length > 0; }

  var tool = {
    id: 'select', label: 'Select', key: 'v', cursor: 'default',
    title: 'Select and move (Alt-drag copies, Delete removes)',
    icon: '<path d="M5 3.5l13 7.2-5.6 1.7-2.6 5.6z" fill="currentColor" fill-opacity="0.25"/>',
    options: [
      { type: 'button', label: 'Mirror copy  L | R', run: function () { A.mirrorCopy('h'); },
        title: 'Copy the selection (or the whole design) mirrored across the centre stake' },
      { type: 'button', label: 'Mirror copy  T | B', run: function () { A.mirrorCopy('v'); },
        title: 'Copy mirrored top to bottom across the centre stake' },
      { type: 'button', label: 'Flip', run: A.flip, enabled: hasSel, title: 'Flip the selection left to right in place' },
      { type: 'sep' },
      { type: 'button', label: 'Duplicate', run: A.duplicate, enabled: hasSel, title: 'Cmd/Ctrl + D' },
      { type: 'button', label: 'To front', run: function () { A.order(true); }, enabled: hasSel, title: ']' },
      { type: 'button', label: 'To back', run: function () { A.order(false); }, enabled: hasSel, title: '[' },
      { type: 'button', label: 'Flip lay', run: A.flipLay, enabled: hasSel, title: 'X: fold the crop the other way round' },
      { type: 'button', label: 'Flatten', run: function () { A.setMode('flatten'); }, enabled: hasSel },
      { type: 'button', label: 'Replant', run: function () { A.setMode('plant'); }, enabled: hasSel },
      { type: 'button', label: 'Delete', run: A.remove, enabled: hasSel, danger: true, title: 'Delete / Backspace' }
    ],

    onDown: function (ev) {
      var x = ev.wx, y = ev.wy, tol = T.tol(9), h = handles();
      if (h) {
        if (G.dist(x, y, h.scale[0], h.scale[1]) < tol) {
          drag = { kind: 'scale', start: [x, y], pivot: h.pivot, orig: CC.selected().map(clone) }; return;
        }
        if (G.dist(x, y, h.rotate[0], h.rotate[1]) < tol) {
          drag = { kind: 'rotate', start: [x, y], pivot: h.pivot, orig: CC.selected().map(clone) }; return;
        }
        var ss = selSym();
        if (ss && G.dist(x, y, ss.cx, ss.cy) < tol) {
          drag = { kind: 'group', start: [x, y], orig: CC.selected().map(clone),
            moveStake: Math.abs(ss.cx - CC.settings.symCx) < 0.01 && Math.abs(ss.cy - CC.settings.symCy) < 0.01 };
          return;
        }
      }
      if (symActive() && G.dist(x, y, CC.settings.symCx, CC.settings.symCy) < tol) {
        drag = { kind: 'stake', start: [x, y] }; return;
      }
      var hit = hitTest(x, y);
      if (hit) {
        var id = hit.o.id, inSel = CC.selection.indexOf(id) >= 0;
        if (ev.shift) {
          CC.select(inSel ? CC.selection.filter(function (s) { return s !== id; }) : CC.selection.concat(id));
          if (inSel) return;
        } else if (!inSel) {
          CC.select([id]);
        }
        drag = { kind: 'move', start: [x, y], M: hit.M, clickedId: id, wasSel: inSel };
        if (ev.alt) {
          CC.checkpoint(); drag.checkpointed = true;
          var made = CC.selected().map(function (o) {
            var t = clone(o); t.id = CC.uid(); CC.doc.objects.push(t); return t.id;
          });
          CC.select(made);
        }
        drag.orig = CC.selected().map(clone);
        return;
      }
      if (!ev.shift) CC.select([]);
      drag = { kind: 'marquee', start: [x, y], cur: [x, y], add: ev.shift };
    },

    onMove: function (ev) {
      var x = ev.wx, y = ev.wy;
      if (!drag) {
        var hit = hitTest(x, y);
        hoverId = hit ? hit.o.id : null;
        var h = handles(), tol = T.tol(9), cur = hit ? 'move' : 'default';
        if (h && G.dist(x, y, h.scale[0], h.scale[1]) < tol) cur = 'nwse-resize';
        else if (h && G.dist(x, y, h.rotate[0], h.rotate[1]) < tol) cur = 'grab';
        else if (symActive() && G.dist(x, y, CC.settings.symCx, CC.settings.symCy) < tol) cur = 'grab';
        CC.ui.setCursor(cur);
        return;
      }
      var dx = x - drag.start[0], dy = y - drag.start[1];
      if (!drag.moved && Math.hypot(dx, dy) < T.tol(3)) return;
      drag.moved = true;
      if (drag.kind === 'marquee') { drag.cur = [x, y]; return; }
      if (drag.kind === 'stake') {
        var s = T.snapPoint(x, y);
        CC.set('symCx', G.round(s.x)); CC.set('symCy', G.round(s.y));
        return;
      }
      ensureCheckpoint();
      var M;
      if (drag.kind === 'move') {
        // move the grabbed copy under the cursor: map the drag back into the original's frame
        var inv = G.invert(drag.M), bd = G.applyVec(inv, dx, dy);
        M = G.translate(bd[0], bd[1]);
        drag.orig.forEach(function (o) { replace(G.transformObject(o, M)); });
      } else if (drag.kind === 'group') {
        M = G.translate(dx, dy);
        drag.orig.forEach(function (o) { replace(transformWhole(o, M)); });
        if (drag.moveStake) {
          var s0 = drag.orig[0].sym;
          CC.set('symCx', G.round(s0.cx + dx)); CC.set('symCy', G.round(s0.cy + dy));
        }
      } else if (drag.kind === 'scale') {
        var p = drag.pivot;
        var k = Math.max(0.05, G.dist(x, y, p[0], p[1]) / Math.max(0.01, G.dist(drag.start[0], drag.start[1], p[0], p[1])));
        if (ev.shift) k = Math.round(k * 10) / 10;
        M = G.scaleAbout(k, p[0], p[1]);
        drag.orig.forEach(function (o) { replace(G.transformObject(o, M)); });
        drag.label = Math.round(k * 100) + '%';
      } else if (drag.kind === 'rotate') {
        var q = drag.pivot;
        var a = Math.atan2(y - q[1], x - q[0]) - Math.atan2(drag.start[1] - q[1], drag.start[0] - q[0]);
        a = T.snapAngle(a, ev);
        M = G.rotateAbout(a, q[0], q[1]);
        drag.orig.forEach(function (o) { replace(G.transformObject(o, M)); });
        drag.label = Math.round(a * 180 / Math.PI) + '°';
      }
      CC.changed();
    },

    onUp: function () {
      if (!drag) return;
      var d = drag; drag = null;
      if (d.kind === 'marquee' && d.moved) {
        var box = { x0: Math.min(d.start[0], d.cur[0]), y0: Math.min(d.start[1], d.cur[1]),
          x1: Math.max(d.start[0], d.cur[0]), y1: Math.max(d.start[1], d.cur[1]) };
        var ids = d.add ? CC.selection.slice() : [];
        CC.doc.objects.forEach(function (o) {
          var sh = CC.shapes[o.type];
          var hit = G.instances(o).some(function (inst) { return G.boxHits(box, sh.bounds(inst)); });
          if (hit && ids.indexOf(o.id) < 0) ids.push(o.id);
        });
        CC.select(ids);
      } else if (d.kind === 'move' && !d.moved && d.wasSel && CC.selection.length > 1) {
        CC.select([d.clickedId]);
      }
      if (d.moved && d.kind !== 'marquee' && d.kind !== 'stake') CC.audio.settle();
    },
    onCancel: function () { drag = null; },
    dragging: function () { return !!drag; },

    onKey: function (e) {
      var mod = e.metaKey || e.ctrlKey;
      if (e.key === 'Delete' || e.key === 'Backspace') { A.remove(); return true; }
      if (e.key === 'Escape') { CC.select([]); return true; }
      if (mod && e.key.toLowerCase() === 'd') { A.duplicate(); return true; }
      if (mod && e.key.toLowerCase() === 'a') { CC.select(CC.doc.objects.map(function (o) { return o.id; })); return true; }
      if (e.key === ']') { A.order(true); return true; }
      if (e.key === '[') { A.order(false); return true; }
      var arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (arrows[e.key] && CC.selection.length) {
        var s = e.shiftKey ? 5 : 0.5, v = arrows[e.key];
        CC.checkpoint();
        CC.selected().forEach(function (o) { replace(G.transformObject(o, G.translate(v[0] * s, v[1] * s))); });
        CC.changed();
        return true;
      }
    },

    drawOverlay: function (ctx, O) {
      if (hoverId && !drag && CC.selection.indexOf(hoverId) < 0) {
        var ho = CC.find(hoverId);
        if (ho) O.outlineObject(ctx, ho, '#ffffff', 0.55);
      }
      var sel = CC.selected();
      sel.forEach(function (o) { O.outlineObject(ctx, o, O.accent, 0.95); });
      var h = handles();
      if (h && !(drag && drag.kind === 'marquee')) {
        var b = h.box;
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = O.px(1);
        ctx.setLineDash([O.px(4), O.px(4)]);
        ctx.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
        ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(h.pivot[0], b.y0); ctx.lineTo(h.rotate[0], h.rotate[1]); ctx.stroke();
        ctx.fillStyle = O.paper; ctx.strokeStyle = O.ink; ctx.lineWidth = O.px(1.5);
        var r = O.px(5.5);
        ctx.beginPath(); ctx.rect(h.scale[0] - r, h.scale[1] - r, r * 2, r * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(h.rotate[0], h.rotate[1], r, 0, 7); ctx.fill(); ctx.stroke();
        ctx.restore();
        var ss = selSym();
        if (ss) O.stake(ctx, ss.cx, ss.cy, O.signal);
        if (drag && drag.label) O.label(ctx, drag.label, h.scale[0], h.scale[1]);
        if (sel.length === 1 && !drag && CC.shapes[sel[0].type].describe) {
          O.label(ctx, CC.shapes[sel[0].type].describe(sel[0]), b.x0, b.y1, 0, 20);
        }
      }
      if (drag && drag.kind === 'marquee' && drag.moved) {
        ctx.save();
        ctx.fillStyle = 'rgba(92,225,255,0.08)'; ctx.strokeStyle = O.accent; ctx.lineWidth = O.px(1);
        var x0 = Math.min(drag.start[0], drag.cur[0]), y0 = Math.min(drag.start[1], drag.cur[1]);
        var w = Math.abs(drag.cur[0] - drag.start[0]), hh = Math.abs(drag.cur[1] - drag.start[1]);
        ctx.fillRect(x0, y0, w, hh); ctx.strokeRect(x0, y0, w, hh);
        ctx.restore();
      }
    }
  };
  CC.registerTool(tool);
})();
