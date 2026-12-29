/* archive.js: every formation we hold, for any page that wants them. Needs data/index.js first.
   The rest of the shared base hangs off window.Archive:
     fields.js       what is known about a formation (filters, charts and tables are built from this list)
     likeness.js     how alike two drawings are
     collections.js  the reader's own sets, kept in this browser
     drawpad.js      a pad to draw on        ukmap.js  a small map of Britain
   See DESIGN_archive-tools_2026-12-27.md for how to add a field, a view, an action or a game. */
(function () {
  'use strict';
  const A = window.Archive = {}, ROOT = new URL('..', document.currentScript.src).href, byId = new Map(), actions = [], loading = {};
  A.all = window.ARCHIVE_INDEX || [];
  A.all.forEach(r => byId.set(r.id, r));
  A.drawn = A.all.filter(r => r.glyph);
  A.get = id => byId.get(id) || null;
  A.root = path => ROOT + path;

  A.script = src => loading[src] = loading[src] || new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = ROOT + src; s.onload = ok;
    s.onerror = () => { delete loading[src]; s.remove(); no(new Error('could not load ' + src)); };
    document.head.append(s);
  });
  // the two heavier parts, fetched only by pages that use them
  A.masks = () => window.ARCHIVE_MASKS ? Promise.resolve(window.ARCHIVE_MASKS) : A.script('archive/data/masks.js').then(() => window.ARCHIVE_MASKS);
  A.notes = () => window.ARCHIVE_NOTES ? Promise.resolve(window.ARCHIVE_NOTES) : A.script('archive/data/notes.js').then(() => window.ARCHIVE_NOTES);

  /* ---- links ---- */
  const enc = encodeURIComponent;
  A.link = {
    glyph: r => ROOT + 'map/' + r.glyph,
    thumb: r => ROOT + 'map/' + r.glyph.replace(/(\.\w+)$/, '_thumb$1'),
    map: r => ROOT + 'map/index.html#' + enc(r.id),
    walk: r => ROOT + 'play/index.html#f=' + enc(r.id) + '&walk',
    open: r => ROOT + 'explore/index.html#id=' + enc(r.id),
    like: r => ROOT + 'explore/index.html#like=' + enc(r.id)
  };
  // What can be done with a formation. Every card shows these, so a new ability needs one line here or in its own file.
  A.action = a => { actions.push(a); return a; };
  A.actionsFor = r => actions.filter(a => !a.when || a.when(r));
  A.action({ id: 'walk', label: 'Walk inside', when: r => r.glyph, href: r => A.link.walk(r) });
  A.action({ id: 'map', label: 'On the map', href: r => A.link.map(r) });

  /* ---- small helpers the pages share ---- */
  A.el = (tag, props, ...kids) => {
    const e = document.createElement(tag);
    Object.entries(props || {}).forEach(([k, v]) => {
      if (v == null || v === false) return;
      if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k in e && k !== 'list' && !k.startsWith('aria')) e[k] = v; else e.setAttribute(k, v);
    });
    e.append(...kids.flat().filter(k => k != null && k !== false)); return e;
  };
  A.picture = (r, big) => r.glyph
    ? A.el('img', { class: 'ar-pic', src: big ? A.link.glyph(r) : A.link.thumb(r), alt: 'Drawing of ' + r.name, loading: big ? 'eager' : 'lazy', decoding: 'async', draggable: false })
    : A.el('div', { class: 'ar-pic ar-nopic' }, 'No drawing yet');
  A.actionEl = (a, r) => {
    if (a.href) return A.el('a', { href: a.href(r) }, a.label);
    const b = A.el('button', { type: 'button', onclick: () => { a.run(r); A.syncActions(); } }); b._sync = () => { b.textContent = typeof a.label === 'function' ? a.label(r) : a.label; if (a.pressed) b.setAttribute('aria-pressed', String(a.pressed(r))); };
    b.setAttribute('data-act', a.id); b._sync(); return b;
  };
  A.syncActions = () => document.querySelectorAll('[data-act]').forEach(b => b._sync && b._sync());
  A.plural = (n, one, many) => n.toLocaleString('en-GB') + ' ' + (n === 1 ? one : many || one + 's');
  A.copy = text => (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).catch(() => { window.prompt('Copy this', text); });
  A.save = (name, text, type) => {
    const a = A.el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  A.store = {                                  // localStorage, or nothing at all in private windows
    get(key, or) { try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? or : v; } catch (e) { return or; } },
    set(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch (e) { return false; } }
  };
  A.km = (a, b) => {                           // [lon, lat]
    const r = Math.PI / 180, h = Math.sin((b[1] - a[1]) * r / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin((b[0] - a[0]) * r / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(h));
  };
  A.seeded = text => {                         // the same text gives the same run of numbers, everywhere
    let h = 2166136261; for (const c of text) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    return () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  };
})();
