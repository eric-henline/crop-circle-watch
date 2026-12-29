/* collections.js: the reader's own sets of formations. Kept in this browser; shared by link or file. */
(function () {
  'use strict';
  const A = window.Archive, KEY = 'ccw.collections.v1', MOST = 200, subs = [], C = A.collections = {};
  const clean = c => {                         // anything from a link, a file or storage passes through here
    if (!c || typeof c !== 'object' || !Array.isArray(c.ids)) return null;
    const ids = [...new Set(c.ids.filter(id => typeof id === 'string' && A.get(id)))].slice(0, MOST), notes = {};
    if (c.notes && typeof c.notes === 'object') ids.forEach(id => { const n = Object.prototype.hasOwnProperty.call(c.notes, id) && c.notes[id]; if (typeof n === 'string' && n) notes[id] = n.slice(0, 2000); });
    return { key: typeof c.key === 'string' && /^[\w-]{1,24}$/.test(c.key) ? c.key : fresh(), name: String(c.name || 'Collection').slice(0, 80), ids, notes };
  };
  const fresh = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  let state;
  function read() {
    const s = A.store.get(KEY, null) || {}; state = { list: (Array.isArray(s.list) ? s.list : []).map(clean).filter(Boolean), at: s.at };
    if (!state.list.length) state.list.push({ key: fresh(), name: 'My collection', ids: [], notes: {} });
    if (!state.list.some(c => c.key === state.at)) state.at = state.list[0].key;
  }
  function changed() { C.saved = A.store.set(KEY, state); subs.forEach(f => f()); A.syncActions(); }
  C.on = f => subs.push(f);
  C.list = () => state.list;
  C.now = () => state.list.find(c => c.key === state.at);
  C.use = key => { if (state.list.some(c => c.key === key)) { state.at = key; changed(); } };
  C.has = id => C.now().ids.includes(id);
  C.toggle = id => { const c = C.now(), i = c.ids.indexOf(id); if (i >= 0) c.ids.splice(i, 1); else if (c.ids.length < MOST) c.ids.push(id); changed(); return i < 0; };
  C.add = ids => { const c = C.now(), n = c.ids.length; c.ids = [...new Set(c.ids.concat(ids.filter(A.get)))].slice(0, MOST); changed(); return c.ids.length - n; };
  C.note = (id, text) => { const c = C.now(); if (text) c.notes[id] = text.slice(0, 2000); else delete c.notes[id]; C.saved = A.store.set(KEY, state); };
  C.rename = name => { C.now().name = name.trim().slice(0, 80) || 'Collection'; changed(); };
  C.make = (name, ids, notes) => { const c = clean({ name, ids: ids || [], notes }); state.list.push(c); state.at = c.key; changed(); return c; };
  C.remove = () => { const gone = C.now(), i = state.list.indexOf(gone); state.list.splice(i, 1); if (!state.list.length) state.list.push(clean({ name: 'My collection', ids: [] })); state.at = state.list[Math.max(0, i - 1)].key; changed(); return () => { state.list.splice(i, 0, gone); state.at = gone.key; changed(); }; };
  C.rows = () => C.now().ids.map(A.get);
  C.link = () => A.root('explore/index.html') + '#set=' + encodeURIComponent(JSON.stringify([C.now().name].concat(C.now().ids)));      // notes stay private
  C.fromLink = text => { try { const v = JSON.parse(text); return Array.isArray(v) ? clean({ name: v[0], ids: v.slice(1) }) : null; } catch (e) { return null; } };
  C.toFile = () => JSON.stringify({ kind: 'crop-circle-watch collection', name: C.now().name, ids: C.now().ids, notes: C.now().notes }, null, 1);
  C.fromFile = text => { try { const v = JSON.parse(text); delete v.key; return clean(v); } catch (e) { return null; } };
  addEventListener('storage', e => { if (e.key === KEY) { read(); subs.forEach(f => f()); } });     // another tab
  read();
  A.action({ id: 'collect', label: r => C.has(r.id) ? 'Collected' : 'Collect', pressed: r => C.has(r.id), run: r => C.toggle(r.id) });
})();
