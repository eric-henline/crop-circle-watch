/* ==========================================================================
   core.js: the CC namespace. Registries, event bus, settings, the document
   and its undo history. Knows nothing about any specific tool or shape.

   Load order (index.html): core, geom, laymap, camera, crops, sun, wind,
   glsl/*, renderer, overlay, audio, shapes/*, tools/*, ambient/*, ui, app.
   reveal3d is a module, and fetches field3d/* only when 3D is first wanted.
   ========================================================================== */
(function () {
  'use strict';
  var CC = window.CC = window.CC || {};

  CC.FIELD = 240;            // field side, metres
  CC.DOC_VERSION = 1;

  /* ---- registries --------------------------------------------------- */
  CC.shapes = {};            // type -> shape def
  CC.tools = [];             // tool defs in toolbar order
  CC.toolById = {};
  CC.ambients = [];          // birds, particles, ...
  CC.actions = [];           // menu actions

  CC.registerShape = function (def) { CC.shapes[def.type] = def; };
  CC.registerTool = function (def) {
    def.opts = {};
    (def.options || []).forEach(function (o) { if (o.id) def.opts[o.id] = o.value; });
    CC.tools.push(def);
    CC.toolById[def.id] = def;
  };
  CC.registerAmbient = function (def) { CC.ambients.push(def); };
  CC.registerAction = function (def) { CC.actions.push(def); };

  /* ---- event bus ---------------------------------------------------- */
  var handlers = {};
  CC.on = function (ev, fn) { (handlers[ev] = handlers[ev] || []).push(fn); };
  CC.emit = function (ev, data) {
    (handlers[ev] || []).forEach(function (fn) { fn(data); });
  };

  /* ---- settings (per visitor, not part of the design) --------------- */
  CC.settings = {
    symN: 1, mirror: false, snap: true,
    symCx: CC.FIELD / 2, symCy: CC.FIELD / 2,
    hour: 17.5, day: 196, sound: true, crop: 'wheat',   // 196 = 15 July
    tramlines: true,    // tractor wheel tracks across the field
    wind: 'auto',       // auto (follows the time of day), calm, breeze, gusty
    timeFlow: true      // the clock and calendar move on by themselves
  };
  CC.set = function (key, value) {
    CC.settings[key] = value;
    CC.emit('settings', key);
  };
  CC.currentSym = function () {
    var s = CC.settings;
    if (s.symN <= 1 && !s.mirror) return null;
    return { n: Math.max(1, s.symN), mirror: !!s.mirror, cx: s.symCx, cy: s.symCy };
  };

  /* ---- the document -------------------------------------------------- */
  CC.newDoc = function () {
    return { v: CC.DOC_VERSION, field: { size: CC.FIELD }, objects: [] };
  };
  CC.doc = CC.newDoc();
  CC.selection = [];          // ids

  CC.uid = function () {
    return 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  };

  // Bring any older saved document up to the current shape. Add a case per
  // version bump; never break an old share link.
  CC.migrate = function (doc) {
    if (!doc || !Array.isArray(doc.objects)) return CC.newDoc();
    doc.v = CC.DOC_VERSION;
    doc.field = doc.field || { size: CC.FIELD };
    doc.objects = doc.objects.slice(0, MAX_OBJECTS).filter(cleanObject);
    return doc;
  };
  CC.isDoc = function (doc) { return !!doc && Array.isArray(doc.objects); };

  /* Designs also arrive from share links and files, so nothing in them is
     trusted. A shape lists the numbers it cannot be drawn without (`needs`)
     and safe stand-ins for the rest (`defaults`); an object that fails is
     dropped, because one bad shape would stop the whole field from drawing. */
  var MAX_OBJECTS = 5000, MAX_FAR = 1e5;
  function num(v) { return typeof v === 'number' && Math.abs(v) <= MAX_FAR; }   // also false for NaN
  function cleanObject(o) {
    if (!o || typeof o.type !== 'string' || !Object.prototype.hasOwnProperty.call(CC.shapes, o.type)) return false;
    var def = CC.shapes[o.type], d = def.defaults || {};
    if (!(def.needs || []).every(function (k) { return num(o[k]); })) return false;
    ['r', 'w'].forEach(function (k) { if (o[k] < 0) o[k] = 0; });
    Object.keys(d).forEach(function (k) { if (!num(o[k])) o[k] = d[k]; });
    if (def.valid && !def.valid(o)) return false;
    if (o.sym) {
      if (!num(o.sym.cx) || !num(o.sym.cy)) o.sym = null;
      else o.sym.n = Math.max(1, Math.min(16, o.sym.n | 0));
    }
    if (typeof o.id !== 'string' || !o.id) o.id = CC.uid();
    if (o.mode !== 'plant') o.mode = 'flatten';
    return true;
  }

  CC.find = function (id) {
    for (var i = 0; i < CC.doc.objects.length; i++) if (CC.doc.objects[i].id === id) return CC.doc.objects[i];
    return null;
  };
  CC.selected = function () {
    return CC.selection.map(CC.find).filter(Boolean);
  };
  CC.select = function (ids) {
    CC.selection = ids.slice();
    CC.emit('selection');
  };

  /* ---- undo: snapshot stack ------------------------------------------
     Call CC.checkpoint() BEFORE mutating CC.doc, CC.changed() after. */
  var undoStack = [], redoStack = [], LIMIT = 200;
  CC.checkpoint = function () {
    undoStack.push(JSON.stringify(CC.doc));
    if (undoStack.length > LIMIT) undoStack.shift();
    redoStack.length = 0;
    CC.emit('history');
  };
  CC.changed = function () { CC.emit('doc'); };
  CC.canUndo = function () { return undoStack.length > 0; };
  CC.canRedo = function () { return redoStack.length > 0; };
  function restore(json) {
    CC.doc = CC.migrate(JSON.parse(json));
    CC.selection = CC.selection.filter(function (id) { return CC.find(id); });
    CC.changed(); CC.emit('selection'); CC.emit('history');
  }
  CC.undo = function () {
    if (!undoStack.length) return;
    redoStack.push(JSON.stringify(CC.doc));
    restore(undoStack.pop());
  };
  CC.redo = function () {
    if (!redoStack.length) return;
    undoStack.push(JSON.stringify(CC.doc));
    restore(redoStack.pop());
  };
  CC.load = function (doc, keepHistory) {
    if (keepHistory) CC.checkpoint();
    else { undoStack.length = 0; redoStack.length = 0; }
    CC.doc = CC.migrate(doc);
    CC.selection = [];
    CC.changed(); CC.emit('selection'); CC.emit('history');
  };
  CC.addObject = function (o) {
    if (!o.id) o.id = CC.uid();
    CC.checkpoint();
    CC.doc.objects.push(o);
    CC.changed();
    CC.emit('created', o);
    return o;
  };

  CC.reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
})();
