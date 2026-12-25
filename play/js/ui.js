/* ui.js: toolbar, option bar (built from each tool's declared options),
   top controls, menu, hints, toasts, scale bar, shortcuts sheet.
   Tools never touch the DOM; they declare options and this builds them. */
(function () {
  'use strict';
  var UI = CC.ui = {};
  var els = {}, overlayCanvas = null;

  function el(tag, cls, html, attrs) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    return e;
  }
  function icon(paths) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" ' +
      'stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>';
  }
  UI.icon = icon;

  var ICONS = {
    back: '<path d="M15 5l-7 7 7 7"/>',
    undo: '<path d="M9 7H4v5"/><path d="M4.5 11.5A8 8 0 1 1 7 18"/>',
    redo: '<path d="M15 7h5v5"/><path d="M19.5 11.5A8 8 0 1 0 17 18"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    minus: '<path d="M6 12h12"/>', plus: '<path d="M12 6v12M6 12h12"/>',
    fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    clear: '<path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="M6.5 7l1 13h9l1-13"/><path d="M10 11v5.5M14 11v5.5"/>',
    pause: '<path d="M9 6v12M15 6v12"/>', play: '<path d="M8 5.5v13l10.5-6.5z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'
  };

  UI.build = function (root, canvas) {
    overlayCanvas = canvas;

    /* ---- brand, top left ---- */
    var brand = el('div', 'fc-brand fc-panel');
    brand.innerHTML = '<a class="fc-back" href="../index.html" title="Back to Crop Circle Watch">' + icon(ICONS.back) +
      '<span>Crop Circle Watch</span></a><span class="fc-title">Fieldcraft</span>';
    root.appendChild(brand);

    /* ---- undo / redo dock, always in reach ---- */
    var hist = el('div', 'fc-history fc-panel', null, { role: 'group', 'aria-label': 'History' });
    els.undo = el('button', 'fc-btn fc-hist-btn', icon(ICONS.undo) + '<span>Undo</span>', { type: 'button', title: 'Undo (Cmd/Ctrl + Z)', 'aria-label': 'Undo' });
    els.redo = el('button', 'fc-btn fc-hist-btn', icon(ICONS.redo) + '<span>Redo</span>', { type: 'button', title: 'Redo (Shift + Cmd/Ctrl + Z)', 'aria-label': 'Redo' });
    els.undo.onclick = function () { CC.undo(); flash(els.undo); };
    els.redo.onclick = function () { CC.redo(); flash(els.redo); };
    // field actions sit with undo: Fit the view, Clear the field (undoable)
    els.fit = el('button', 'fc-btn fc-hist-btn', icon(ICONS.fit) + '<span>Fit</span>', { type: 'button', title: 'Fit the design in view (F)', 'aria-label': 'Fit' });
    els.clear = el('button', 'fc-btn fc-hist-btn', icon(ICONS.clear) + '<span>Clear</span>', { type: 'button', title: 'Clear the field (Undo brings it back)', 'aria-label': 'Clear' });
    var act = function (id) { return function () { var a = CC.actions.filter(function (x) { return x.id === id; })[0]; if (a) a.run(); }; };
    els.fit.onclick = act('fit'); els.clear.onclick = act('new');
    hist.appendChild(els.undo); hist.appendChild(els.redo);
    hist.appendChild(el('span', 'fc-hist-sep'));
    hist.appendChild(els.fit); hist.appendChild(els.clear);
    root.appendChild(hist);

    /* ---- top right: reveal and menu ---- */
    var bar = el('div', 'fc-bar fc-panel');
    var reveal = el('button', 'fc-btn fc-primary', 'Reveal', { type: 'button', title: 'Watch it appear at first light (R)' });
    reveal.onclick = function () { CC.reveal.start(); };
    els.menuBtn = el('button', 'fc-btn fc-icon-btn', icon(ICONS.menu) + '<span>Menu</span>', { type: 'button', 'aria-expanded': 'false', 'aria-haspopup': 'menu' });
    els.menuBtn.onclick = function (e) { e.stopPropagation(); UI.toggleMenu(); };
    els.view3d = el('button', 'fc-btn fc-3dbtn', '3D', { type: 'button', title: 'Draw in 3D (D)', 'aria-pressed': 'false' });
    els.view3d.onclick = function () { CC.toggle3d(); };
    CC.on('view3d', function (on) {
      els.view3d.classList.toggle('is-on', !!on);
      els.view3d.setAttribute('aria-pressed', String(!!on));
      els.view3d.textContent = on ? 'Top view' : '3D';
      els.view3d.title = on ? 'Back to the top-down view (D)' : 'Draw in 3D (D)';
    });
    bar.appendChild(els.view3d); bar.appendChild(reveal); bar.appendChild(els.menuBtn);
    root.appendChild(bar);

    /* ---- field panel, right: crop, pattern, sun ---- */
    var side = els.side = el('aside', 'fc-side fc-panel', null, { 'aria-label': 'Field settings' });
    function section(id, label) {
      var sec = el('section', 'fc-sec', null, { 'data-sec': id });
      var h = el('button', 'fc-sec-h', '<span class="fc-glabel">' + label + '</span><span class="fc-sec-sum"></span>' +
        icon('<path d="M7 10l5 5 5-5"/>'), { type: 'button', 'aria-expanded': 'true' });
      var body = el('div', 'fc-sec-b');
      h.onclick = function () { UI.toggleSection(id); };
      sec.appendChild(h); sec.appendChild(body); side.appendChild(sec);
      els['sum_' + id] = h.querySelector('.fc-sec-sum');
      return body;
    }

    // Crop
    var cropB = section('crop', 'Crop');
    els.crops = el('div', 'fc-crops', null, { role: 'radiogroup', 'aria-label': 'Crop' });
    CC.cropOrder.forEach(function (id) {
      var c = CC.crops[id];
      var b = el('button', 'fc-crop', '<i style="background:' + c.swatch + '"></i><span>' + c.label + '</span>',
        { type: 'button', role: 'radio', 'data-crop': id, title: c.note });
      b.onclick = function () { UI.pickCrop(id); };
      els.crops.appendChild(b);
    });
    cropB.appendChild(els.crops);
    els.cropNote = el('p', 'fc-note');
    cropB.appendChild(els.cropNote);
    var tramRow = el('div', 'fc-row', '<span class="fc-lbl">Tractor lines</span>');
    els.tram = el('button', 'fc-btn fc-toggle', 'Shown', { type: 'button', title: 'The wheel tracks the farmer drives along (T)' });
    els.tram.onclick = function () { CC.set('tramlines', !CC.settings.tramlines); };
    tramRow.appendChild(els.tram);
    cropB.appendChild(tramRow);

    // Pattern
    var patB = section('pattern', 'Pattern');
    var sym = el('div', 'fc-row', '<span class="fc-lbl">Symmetry</span>', { title: 'Symmetry folds: keys 1 to 9' });
    var minus = el('button', 'fc-btn fc-step', icon(ICONS.minus), { type: 'button', 'aria-label': 'Fewer folds' });
    els.symVal = el('output', 'fc-val', 'Off');
    var plus = el('button', 'fc-btn fc-step', icon(ICONS.plus), { type: 'button', 'aria-label': 'More folds' });
    minus.onclick = function () { CC.set('symN', Math.max(1, CC.settings.symN - 1)); };
    plus.onclick = function () { CC.set('symN', Math.min(16, CC.settings.symN + 1)); };
    sym.appendChild(minus); sym.appendChild(els.symVal); sym.appendChild(plus);
    var toggles = el('div', 'fc-row');
    els.mirror = el('button', 'fc-btn fc-toggle', 'Mirror', { type: 'button', title: 'Mirror every stroke across the stake (M)' });
    els.mirror.onclick = function () { CC.set('mirror', !CC.settings.mirror); };
    els.snap = el('button', 'fc-btn fc-toggle', 'Snap', { type: 'button', title: 'Snap to centres and edges (G)' });
    els.snap.onclick = function () { CC.set('snap', !CC.settings.snap); };
    toggles.appendChild(els.mirror); toggles.appendChild(els.snap);
    patB.appendChild(sym); patB.appendChild(toggles);

    // Sun: a dial (map seen from above, north up) plus time and date
    var sunB = section('sun', 'Sun');
    var dialRow = el('div', 'fc-sunrow');
    els.dial = el('div', 'fc-dial', null, { 'aria-hidden': 'true' });
    els.dial.innerHTML = '<svg viewBox="-50 -50 100 100">' +
      '<circle r="44" class="d-rim"/><circle r="29" class="d-ring"/><circle r="14" class="d-ring"/>' +
      '<text y="-35" class="d-n">N</text>' +
      '<path class="d-arc"/><line class="d-shadow" x1="0" y1="0"/><circle r="2.6" class="d-stake"/>' +
      '<circle r="6" class="d-sun"/></svg>';
    els.sunRead = el('div', 'fc-sunread');
    dialRow.appendChild(els.dial); dialRow.appendChild(els.sunRead);
    sunB.appendChild(dialRow);
    // Time and date: a slim track that is itself the information (daylight
    // for the chosen date; the crop's season), with a few ticks under it.
    function slider(label, attrs, ticks, onInput) {
      var w = el('div', 'fc-slide', '<span class="fc-glabel">' + label + '</span>');
      var out = el('output', 'fc-val fc-val-r');
      var r = el('input', 'fc-track', null, attrs);
      r.oninput = function () { CC.clock.hold(2500); onInput(parseFloat(r.value)); };
      r.addEventListener('pointerdown', function () { r.held = true; CC.clock.hold(60000); });
      r.addEventListener('pointerup', function () { r.held = false; CC.clock.holdUntil = 0; CC.clock.hold(2500); });
      var tk = el('div', 'fc-ticks', ticks.map(function (t) { return '<span>' + t + '</span>'; }).join(''));
      w.appendChild(out); w.appendChild(r); w.appendChild(tk);
      sunB.appendChild(w);
      return { input: r, out: out, row: w };
    }
    els.hour = slider('Time', { type: 'range', min: '0', max: '24', step: '0.0833', 'aria-label': 'Time of day' },
      ['00', '06', '12', '18', '24'], function (v) { CC.set('hour', v); });
    els.day = slider('Date', { type: 'range', min: '1', max: '365', step: '1', 'aria-label': 'Day of the year' },
      ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'], function (v) { CC.set('day', v); });
    // Freeze: stop the clock and calendar where they are
    els.freeze = el('button', 'fc-btn fc-freeze', '', { type: 'button', 'aria-pressed': 'false' });
    els.freeze.onclick = function () { CC.set('timeFlow', !CC.settings.timeFlow); };
    sunB.insertBefore(els.freeze, els.hour.row);
    var presets = el('div', 'fc-presets');
    [['Sunrise', function (d) { return CC.sun.sunrise(d) + 0.25; }],
     ['Noon', function () { return 12; }],
     ['Golden', function (d) { return CC.sun.sunset(d) - 1.2; }],
     ['Dusk', function (d) { return CC.sun.sunset(d) + 0.3; }]].forEach(function (p) {
      var b = el('button', 'fc-btn fc-chip', p[0], { type: 'button' });
      b.onclick = function () { UI.animateHour(p[1](CC.settings.day)); };
      presets.appendChild(b);
    });
    sunB.appendChild(presets);
    // Wind: Auto follows the time of day (still at night, breeziest mid-afternoon)
    var windRow = el('div', 'fc-wind', '<span class="fc-lbl">Wind</span>');
    els.wind = el('div', 'fc-seg', null, { role: 'radiogroup', 'aria-label': 'Wind' });
    [['auto', 'Auto', 'Follows the time of day: still at night, breeziest in the afternoon'], ['calm', 'Calm', 'Barely a breath'],
     ['breeze', 'Breeze', 'A steady breeze with gusts'], ['gusty', 'Gusty', 'Strong, frequent gusts']].forEach(function (w) {
      var b = el('button', 'fc-btn', w[1], { type: 'button', role: 'radio', 'data-wind': w[0], title: w[2] });
      b.onclick = function () { CC.set('wind', w[0]); };
      els.wind.appendChild(b);
    });
    windRow.appendChild(els.wind);
    sunB.appendChild(windRow);
    root.appendChild(side);
    UI.layoutSide();
    window.addEventListener('resize', UI.layoutSide);

    /* ---- menu ---- */
    els.menu = el('div', 'fc-menu fc-panel', null, { role: 'menu', hidden: '' });
    root.appendChild(els.menu);
    document.addEventListener('pointerdown', function (e) {
      if (!els.menu.hidden && !els.menu.contains(e.target) && e.target !== els.menuBtn) UI.toggleMenu(false);
    });

    /* ---- toolbar ---- */
    els.tools = el('nav', 'fc-tools fc-panel', null, { 'aria-label': 'Tools' });
    // toolbar order: Select, then the shapes, then the brushes; tools not
    // listed here keep their registration order at the end
    var ORDER = ['select', 'circle', 'polygon', 'plank', 'stomp', 'replant'];
    var rank = function (t) { var i = ORDER.indexOf(t.id); return i < 0 ? ORDER.length + CC.tools.indexOf(t) : i; };
    CC.tools.sort(function (a, b) { return rank(a) - rank(b); });
    var lastGroup = null;
    CC.tools.forEach(function (t) {
      var g = t.group || (t.shape ? 'shape' : t.id === 'select' ? 'pick' : 'paint');
      if (lastGroup && g !== lastGroup) els.tools.appendChild(el('span', 'fc-tool-sep', null, { 'aria-hidden': 'true' }));
      lastGroup = g;
      var b = el('button', 'fc-tool', icon(t.icon) + '<span class="fc-tool-label">' + t.label + '</span>' +
        (t.key ? '<kbd>' + t.key.toUpperCase() + '</kbd>' : ''), { type: 'button', title: t.title || t.label, 'data-tool': t.id });
      b.onclick = function () { UI.setTool(t.id); };
      b.setAttribute('aria-label', t.label + (t.key ? ' (' + t.key.toUpperCase() + ')' : ''));
      els.tools.appendChild(b);
    });
    root.appendChild(els.tools);

    /* ---- options, hint, toast, scale ---- */
    els.options = el('div', 'fc-options fc-panel');
    root.appendChild(els.options);
    els.hint = el('div', 'fc-hint fc-panel', null, { hidden: '', role: 'status' });
    root.appendChild(els.hint);
    els.toast = el('div', 'fc-toast', null, { role: 'status', 'aria-live': 'polite' });
    root.appendChild(els.toast);
    els.scale = el('div', 'fc-scale', '<i></i><span></span>', { 'aria-hidden': 'true' });
    root.appendChild(els.scale);
    els.caption = el('div', 'fc-caption', null, { 'aria-live': 'polite' });
    root.appendChild(els.caption);
    // shown only in the 3D reveal
    var r3 = el('div', 'fc-r3d fc-panel');
    r3.innerHTML = '<span>Drag to look around, ' + (window.matchMedia && window.matchMedia('(pointer: coarse)').matches ? 'pinch' : 'scroll') + ' to zoom</span>';
    var back = el('button', 'fc-btn', 'Back to drawing', { type: 'button', title: 'Esc' });
    back.onclick = function () { CC.reveal.stop(); };
    r3.appendChild(back);
    root.appendChild(r3);

    /* ---- shortcuts sheet ---- */
    els.help = el('div', 'fc-help', null, { hidden: '', role: 'dialog', 'aria-label': 'Keyboard shortcuts' });
    var rows = CC.tools.map(function (t) { return [t.key ? t.key.toUpperCase() : '', t.label]; }).concat([
      ['1 - 9', 'Symmetry folds (1 = off)'], ['M', 'Mirror while drawing'], ['G', 'Snap on/off'], ['T', 'Tractor lines on/off'],
      ['Alt + drag', 'Swap Flatten / Replant'], ['Shift', 'Snap angle / whole metres'],
      ['[ and ]', 'Brush width (Select: order)'], ['Space + drag', 'Pan (or right-drag)'],
      ['Scroll / pinch', 'Zoom'], ['F', 'Fit the design'], ['R', 'Reveal at first light'], ['D', 'Draw in 3D / top view'], ['X', 'Flip the lay direction'], ['Right-drag (3D)', 'Turn the view'],
      ['Cmd/Ctrl + Z', 'Undo (Shift for redo)'], ['Cmd/Ctrl + D', 'Duplicate selection'], ['?', 'This sheet']
    ]);
    els.help.innerHTML = '<div class="fc-help-card fc-panel"><h2>Shortcuts</h2><dl>' +
      rows.map(function (r) { return '<dt><kbd>' + r[0] + '</kbd></dt><dd>' + r[1] + '</dd>'; }).join('') +
      '</dl><button type="button" class="fc-btn">Close</button></div>';
    els.help.querySelector('button').onclick = function () { UI.toggleHelp(false); };
    els.help.onclick = function (e) { if (e.target === els.help) UI.toggleHelp(false); };
    root.appendChild(els.help);

    CC.on('settings', UI.syncSettings);
    CC.on('history', UI.syncHistory); CC.on('doc', UI.syncHistory);
    CC.on('selection', UI.syncEnabled);
    CC.on('options', function (t) { if (t === CC.tool) UI.buildOptions(); });
    UI.syncSettings(); UI.syncHistory();
  };

  // Close the menu or an open drop-down panel; true if one was open.
  UI.dismissPopups = function () {
    var any = false;
    if (!els.menu.hidden) { UI.toggleMenu(false); any = true; }
    if (compact && openSec) { UI.toggleSection(openSec); any = true; }
    if (!els.help.hidden) { UI.toggleHelp(false); any = true; }
    var bk = document.querySelector('.fc-book');
    if (bk && !bk.hidden) { CC.commission.closeBook(); any = true; }
    return any;
  };
  UI.toggleMenu = function (force) {
    var open = force != null ? force : els.menu.hidden;
    if (open) UI.buildMenu();
    els.menu.hidden = !open;
    els.menuBtn.setAttribute('aria-expanded', String(open));
  };
  UI.buildMenu = function () {
    var m = els.menu;
    m.innerHTML = '';
    CC.actions.forEach(function (a) {
      if (a.sep) { m.appendChild(el('hr')); return; }
      if (a.dock) return;   // these live next to Undo
      var b = el('button', 'fc-menu-item' + (a.feature ? ' is-feature' : ''), '<span>' + a.label + '</span>' + (a.hint ? '<kbd>' + a.hint + '</kbd>' : ''),
        { type: 'button', role: 'menuitem' });
      b.onclick = function () { UI.toggleMenu(false); a.run(); };
      m.appendChild(b);
    });
    m.appendChild(el('hr'));
    var snd = el('button', 'fc-menu-item', '<span>Sound</span><kbd>' + (CC.settings.sound ? 'On' : 'Off') + '</kbd>', { type: 'button' });
    snd.onclick = function () { CC.set('sound', !CC.settings.sound); UI.buildMenu(); };
    m.appendChild(snd);
  };
  UI.toggleHelp = function (force) {
    var open = force != null ? force : els.help.hidden;
    els.help.hidden = !open;
    if (open) els.help.querySelector('button').focus();
  };

  UI.setTool = function (id) {
    var t = CC.toolById[id];
    if (!t || t === CC.tool) return;
    if (CC.tool && CC.tool.onCancel) CC.tool.onCancel();
    CC.tool = t;
    Array.prototype.forEach.call(els.tools.children, function (b) {
      var on = b.getAttribute('data-tool') === id;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    UI.setCursor(t.cursor || 'crosshair');
    UI.buildOptions();
    CC.emit('tool', t);
  };
  UI.setCursor = function (c) { if (overlayCanvas) overlayCanvas.style.cursor = c; };

  /* Build the option bar from the current tool's declared options. */
  UI.buildOptions = function () {
    var t = CC.tool, box = els.options;
    box.innerHTML = '';
    box.appendChild(el('div', 'fc-opt-title', t.label));
    var grid = el('div', 'fc-opt-grid'), btns = null;
    box.appendChild(grid);
    // Options that do not apply right now stay in place, dimmed, so the bar
    // never changes shape while you work.
    (t.options || []).forEach(function (o) {
      var off = o.visible && !o.visible(t.opts);
      var wrap;
      if (o.type === 'sep') { if (btns) btns.appendChild(el('span', 'fc-sep')); return; }
      if (o.type === 'button') {
        if (!btns) { btns = el('div', 'fc-opt-btns'); grid.appendChild(btns); }
        var bb = el('button', 'fc-btn' + (o.danger ? ' fc-danger' : ''), o.label, { type: 'button', title: o.title || '' });
        bb.onclick = function () { o.run(); };
        if (o.enabled) bb._enabled = o.enabled;
        btns.appendChild(bb);
        return;
      }
      wrap = el('div', 'fc-opt' + (off ? ' is-off' : ''));
      wrap.appendChild(el('span', 'fc-opt-label', o.label));
      if (o.type === 'range') {
        var r = el('input', 'fc-range', null, { type: 'range', min: o.min, max: o.max, step: o.step, 'aria-label': o.label });
        r.value = t.opts[o.id]; r.disabled = off;
        var out = el('output', 'fc-val', fmt(t.opts[o.id], o));
        r.oninput = function () { t.opts[o.id] = parseFloat(r.value); out.textContent = fmt(t.opts[o.id], o); };
        wrap.appendChild(r); wrap.appendChild(out);
      } else if (o.type === 'segmented' || o.type === 'toggle') {
        var choices = o.choices || [{ value: false, label: 'Off' }, { value: true, label: 'On' }];
        var seg = el('div', 'fc-seg', null, { role: 'group', 'aria-label': o.label, title: o.help || '' });
        choices.forEach(function (c) {
          var on = t.opts[o.id] === c.value || (o.type === 'toggle' && !!t.opts[o.id] === c.value);
          var b = el('button', 'fc-btn' + (on ? ' is-on' : ''), c.label, { type: 'button', 'aria-pressed': String(on) });
          b.disabled = off;
          b.onclick = function () { t.opts[o.id] = c.value; UI.buildOptions(); };
          seg.appendChild(b);
        });
        wrap.appendChild(seg);
      }
      grid.appendChild(wrap);
    });
    UI.syncEnabled();
  };
  function fmt(v, o) {
    var s = o.step >= 1 ? String(Math.round(v)) : Number(v).toFixed(o.step < 0.05 ? 2 : 1);
    return o.unit ? s + ' ' + o.unit : s;
  }
  UI.syncEnabled = function () {
    Array.prototype.forEach.call(els.options.querySelectorAll('button'), function (b) {
      if (b._enabled) b.disabled = !b._enabled();
    });
  };

  UI.syncSettings = function () {
    var s = CC.settings;
    els.symVal.textContent = s.symN <= 1 ? 'Off' : s.symN + '-fold';
    els.mirror.classList.toggle('is-on', !!s.mirror);
    els.mirror.setAttribute('aria-pressed', String(!!s.mirror));
    els.snap.classList.toggle('is-on', !!s.snap);
    els.snap.setAttribute('aria-pressed', String(!!s.snap));
    els.tram.classList.toggle('is-on', !!s.tramlines);
    els.tram.setAttribute('aria-pressed', String(!!s.tramlines));
    els.tram.textContent = s.tramlines ? 'Shown' : 'Hidden';
    [].forEach.call(els.wind.children, function (b) {
      var on = b.getAttribute('data-wind') === (s.wind || 'auto');
      b.classList.toggle('is-on', on); b.setAttribute('aria-checked', String(on));
    });
    // crop
    var crop = CC.crop();
    Array.prototype.forEach.call(els.crops.children, function (b) {
      var on = b.getAttribute('data-crop') === crop.id;
      b.classList.toggle('is-on', on); b.setAttribute('aria-checked', String(on));
    });
    els.cropNote.innerHTML = crop.note + ' <span>In the field ' + crop.when + '.</span>';
    els.sum_crop.textContent = crop.label;
    els.sum_pattern.textContent = (s.symN > 1 ? s.symN + '-fold' : 'Free') + (s.mirror ? ', mirror' : '');
    // sun
    if (!els.hour.input.held) els.hour.input.value = s.hour;
    if (!els.day.input.held) els.day.input.value = s.day;
    els.freeze.classList.toggle('is-on', !s.timeFlow);
    els.freeze.setAttribute('aria-pressed', String(!s.timeFlow));
    els.freeze.innerHTML = icon(s.timeFlow ? ICONS.pause : ICONS.play) + '<span>' + (s.timeFlow ? 'Freeze time' : 'Time frozen: tap to resume') + '</span>';
    els.freeze.title = s.timeFlow ? 'Stop time where it is' : 'Let time flow again';
    var lt = CC.sun.lighting(s.hour, s.day);
    els.hour.out.textContent = CC.sun.timeName(s.hour);
    els.day.out.textContent = CC.sun.dateName(s.day);
    els.sum_sun.textContent = CC.sun.timeName(s.hour) + ', ' + CC.sun.dateName(s.day);
    UI.drawDial(lt, crop);
    // after dark the paper cards turn to lamp-lit dark paper (play.css)
    document.body.classList.toggle('is-night', lt.night > 0.6);
  };

  /* The dial is the field from above: north up, the sun on the rim at its
     compass bearing, nearer the centre the higher it stands, and the stake's
     shadow pointing away from it. */
  UI.drawDial = function (lt, crop) {
    var svg = els.dial.querySelector('svg'), s = CC.settings;
    var up = lt.el > -0.5;
    var az = lt.az * Math.PI / 180;
    var r = up ? 44 * (1 - Math.max(0, lt.el) / 90) : 44;
    var sx = Math.sin(az) * r, sy = -Math.cos(az) * r;
    var sun = svg.querySelector('.d-sun');
    sun.setAttribute('cx', sx.toFixed(1)); sun.setAttribute('cy', sy.toFixed(1));
    sun.classList.toggle('is-down', !up);
    // today's path across the sky
    var pts = [];
    for (var h = 0; h <= 24; h += 0.5) {
      var p = CC.sun.position(h, s.day);
      if (p.el < 0) continue;
      var rr = 44 * (1 - p.el / 90), a = p.az * Math.PI / 180;
      pts.push((Math.sin(a) * rr).toFixed(1) + ',' + (-Math.cos(a) * rr).toFixed(1));
    }
    svg.querySelector('.d-arc').setAttribute('d', pts.length ? 'M' + pts.join('L') : '');
    // tracks: night/day for this date, and the crop's season
    var key = s.day + '|' + crop.label;
    if (key !== els.trackKey) {
      els.trackKey = key;
      var sr = CC.sun.sunrise(s.day) / 24 * 100, ss = CC.sun.sunset(s.day) / 24 * 100;
      var night = '#3b4157', gold = '#c98a45', day = '#e8cf86';
      els.hour.input.style.setProperty('--track', 'linear-gradient(90deg,' + night + ' ' + (sr - 3).toFixed(1) + '%,' +
        gold + ' ' + (sr + 1.5).toFixed(1) + '%,' + day + ' ' + (sr + 9).toFixed(1) + '%,' + day + ' ' + (ss - 9).toFixed(1) + '%,' +
        gold + ' ' + (ss - 1.5).toFixed(1) + '%,' + night + ' ' + (ss + 3).toFixed(1) + '%)');
      var base = 'var(--paper-2)', se = crop.season || [1, 365];
      var a = (se[0] / 365 * 100).toFixed(1), b = (se[1] / 365 * 100).toFixed(1);
      els.day.input.style.setProperty('--track', 'linear-gradient(90deg,' + base + ' ' + a + '%,' +
        'color-mix(in srgb, var(--accent) 70%, transparent) ' + a + '%,color-mix(in srgb, var(--accent) 70%, transparent) ' + b + '%,' +
        base + ' ' + b + '%)');
      els.day.input.title = crop.label + ' stands ' + crop.when;
    }
    // shadow of the standing crop, scaled so 10 m fills the dial
    var sh = svg.querySelector('.d-shadow');
    var len = up ? Math.min(crop.height / Math.tan(Math.max(lt.el, 1) * Math.PI / 180), 10) : 0;
    sh.setAttribute('x2', (-Math.sin(az) * len * 4.2).toFixed(1));
    sh.setAttribute('y2', (Math.cos(az) * len * 4.2).toFixed(1));
    if (up) {
      els.sunRead.innerHTML = '<b>' + Math.round(lt.el) + '&deg;</b> high, ' + CC.sun.compass(lt.az) +
        '<br><span>Shadows ' + (len >= 10 ? '10+' : len.toFixed(1)) + ' m from ' + crop.height.toFixed(1) + ' m crop</span>';
    } else {
      els.sunRead.innerHTML = '<b>Night</b><br><span>Sunrise ' + CC.sun.timeName(CC.sun.sunrise(s.day)) + '</span>';
    }
  };

  // Pick a crop; if it is out of season on the chosen date, move the date to
  // when that crop stands in the field, and say so.
  UI.pickCrop = function (id) {
    var c = CC.crops[id], d = CC.settings.day;
    CC.set('crop', id);
    if (c.season && (d < c.season[0] || d > c.season[1])) {
      CC.set('day', c.season[2]);
      UI.toast(c.label + ' is in season ' + c.when + '. Date set to ' + CC.sun.dateName(c.season[2]) + '.');
    }
  };

  var hourAnim = 0;
  UI.animateHour = function (target) {
    cancelAnimationFrame(hourAnim);
    var from = CC.settings.hour, t0 = performance.now(), dur = CC.reducedMotion ? 0 : 900;
    CC.clock.hold(dur + 2500);
    (function step(now) {
      var k = dur ? Math.min(1, (now - t0) / dur) : 1;
      k = k * k * (3 - 2 * k);
      CC.set('hour', from + (target - from) * k);
      if (k < 1) hourAnim = requestAnimationFrame(step);
    })(t0);
  };

  /* Sections: on a wide screen they stack and fold; on a phone the headers
     become tabs and one section at a time drops down. */
  var compact = null, openSec = null;
  UI.layoutSide = function () {
    var c = window.matchMedia('(max-width: 600px)').matches;
    if (c === compact) return;
    compact = c;
    els.side.classList.toggle('is-compact', c);
    openSec = null;
    Array.prototype.forEach.call(els.side.children, function (sec) {
      sec.classList.remove('is-closed', 'is-open');
      sec.firstChild.setAttribute('aria-expanded', String(!c));
    });
  };
  UI.toggleSection = function (id) {
    Array.prototype.forEach.call(els.side.children, function (sec) {
      var me = sec.getAttribute('data-sec') === id, h = sec.firstChild;
      if (compact) {
        var open = me && openSec !== id;
        sec.classList.toggle('is-open', open);
        h.setAttribute('aria-expanded', String(open));
      } else if (me) {
        var closed = sec.classList.toggle('is-closed');
        h.setAttribute('aria-expanded', String(!closed));
      }
    });
    if (compact) openSec = openSec === id ? null : id;
  };
  function flash(b) { b.classList.remove('is-flash'); void b.offsetWidth; b.classList.add('is-flash'); }
  UI.syncHistory = function () {
    els.undo.disabled = !CC.canUndo();
    els.redo.disabled = !CC.canRedo();
    if (els.clear) els.clear.disabled = !CC.doc.objects.length;
    if (els.fit) els.fit.disabled = !CC.doc.objects.length;
  };

  var toastTimer = 0;
  UI.toast = function (msg, ms) {
    els.toast.textContent = msg;
    // on a phone, show it just under an open drop-down rather than over it
    var open = compact && els.side.querySelector('.fc-sec.is-open .fc-sec-b');
    els.toast.style.top = open ? Math.round(open.getBoundingClientRect().bottom + 10) + 'px' : '';
    els.toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove('is-on'); }, ms || 3200);
  };
  UI.caption = function (msg) {
    els.caption.textContent = msg || '';
    els.caption.classList.toggle('is-on', !!msg);
  };

  UI.hint = function (html) {
    if (!html) { els.hint.hidden = true; return; }
    els.hint.innerHTML = '<p>' + html + '</p><button type="button" class="fc-btn fc-hint-x">Hide tips</button>';
    els.hint.querySelector('button').onclick = function () { CC.emit('hints-off'); els.hint.hidden = true; };
    els.hint.hidden = false;
  };

  // Scale bar: a round number of metres about 110 px long.
  var lastMpp = 0;
  UI.tick = function () {
    var mpp = CC.camera.mpp;
    if (mpp === lastMpp) return;
    lastMpp = mpp;
    var target = mpp * 110, steps = [1, 2, 5, 10, 20, 25, 50, 100, 200], m = steps[0];
    steps.forEach(function (s) { if (s <= target) m = s; });
    els.scale.querySelector('i').style.width = (m / mpp) + 'px';
    els.scale.querySelector('span').textContent = m + ' m';
  };
})();
