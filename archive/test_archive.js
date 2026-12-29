/* node archive/test_archive.js   checks the shared base without a browser. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), D = __dirname;
const store = {}, w = { atob, URL, console, Math, Date, JSON, Promise, Map, Set, Float32Array, localStorage: { getItem: k => k in store ? store[k] : null, setItem: (k, v) => { store[k] = String(v); } }, addEventListener() {},
  document: { currentScript: { src: 'https://x.test/site/archive/archive.js' }, querySelectorAll: () => [] } };
w.window = w; vm.createContext(w);
['data/index.js', 'data/masks.js', 'data/notes.js', 'archive.js', 'fields.js', 'likeness.js', 'collections.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(D, f), 'utf8'), w, f));
module.exports = w;
if (require.main !== module) return;
let bad = 0; const A = w.Archive, L = w.Likeness, C = A.collections, N = L.N;
const ok = (name, yes, note) => { if (!yes) bad++; console.log((yes ? '  ok  ' : '  FAIL ') + name + (note ? '  (' + note + ')' : '')); };
function turned(m, deg, flip) {
  const o = new Float32Array(N * N), c = (N - 1) / 2, a = deg * Math.PI / 180;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let u = x - c, v = y - c; if (flip) u = -u; const X = Math.round(u * Math.cos(a) + v * Math.sin(a) + c), Y = Math.round(-u * Math.sin(a) + v * Math.cos(a) + c); if (X >= 0 && Y >= 0 && X < N && Y < N) o[y * N + x] = m[Y * N + X]; }
  return o;
}
// what CSS rotate(deg) scaleX(-1) shows
function shown(m, deg, flip) {
  const o = new Float32Array(N * N), c = (N - 1) / 2, a = deg * Math.PI / 180;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x - c, v = y - c; let X = u * Math.cos(a) + v * Math.sin(a), Y = -u * Math.sin(a) + v * Math.cos(a); if (flip) X = -X; X = Math.round(X + c); Y = Math.round(Y + c); if (X >= 0 && Y >= 0 && X < N && Y < N) o[y * N + x] = m[Y * N + X]; }
  return o;
}
L.ready().then(() => {
  const M = w.ARCHIVE_MASKS;
  ok('every drawing file exists', A.drawn.every(r => fs.existsSync(path.join(D, '../map', r.glyph))));
  ok('every drawing has a mask', A.drawn.every(r => M[r.id]), A.drawn.length + ' drawings');
  let first = 0; A.drawn.forEach((r, i) => { if (L.nearest(L.printFrom(turned(L.unpack(M[r.id]), 17 + i * 29 % 300, i % 2)))[0].r === r) first++; });
  ok('found first when turned or mirrored', first / A.drawn.length > 0.97, first + ' of ' + A.drawn.length);
  // line-up: a turned copy must be turned back onto the original
  const pack = m => { let s = ''; for (let i = 0; i < m.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) b = b << 1 | (m[i + j] ? 1 : 0); s += String.fromCharCode(b); } return Buffer.from(s, 'latin1').toString('base64'); };
  const odd = A.drawn.filter(r => r.fold === 0 && !r.mirror && r.laid > 15 && r.laid < 70).slice(0, 12); let lined = 0, least = 1;
  odd.forEach((r, i) => { const deg = 20 + i * 26, m = L.unpack(M[r.id]); M['_t'] = pack(turned(m, deg, i % 2)); const a = L.align(r.id, '_t'), back = shown(L.unpack(M['_t']), a.deg, a.flip); let both = 0, any = 0; for (let k = 0; k < m.length; k++) { if (m[k] && back[k]) both++; if (m[k] || back[k]) any++; } if (both / any > 0.6) lined++; least = Math.min(least, both / any); }); delete M['_t'];
  ok('a turned copy lines up again', lined === odd.length, lined + ' of ' + odd.length + ', least overlap ' + least.toFixed(2));
  // fields and filters
  ok('no field throws or gives NaN', A.fields.every(f => A.all.every(r => { const v = f.get(r); return v == null || (v === v && typeof f.text(v) === 'string'); })));
  ok('chart groups hold every known value once', A.fields.filter(f => f.kind === 'num').every(f => { const g = A.groups(f, A.all); return A.all.every(r => { const v = f.get(r); return v == null || g.filter(b => v >= b[0] && v < b[1]).length === 1; }); }));
  const six = A.filter(A.all, { fold: [6], year: [2000, 2010] }); ok('filters combine', six.length > 5 && six.every(r => r.fold === 6 && r.year >= 2000 && r.year <= 2010), six.length + ' found');
  ok('search words are plain text', A.filter(A.all, { q: '(.*[' }).length === 0);
  const rows = A.csv(A.all).split('\r\n'); ok('CSV has a line for each', rows.length === A.all.length + 1);
  ok('CSV cells cannot run as formulas', A.csv([Object.assign({}, A.all[0], { name: '=HYPERLINK("x")' })]).includes(`"'=HYPERLINK`));
  // collections
  const [a, b] = A.drawn; C.toggle(a.id); C.toggle(b.id); C.note(a.id, 'hello'); ok('collects', C.rows().length === 2);
  const back = C.fromLink(decodeURIComponent(C.link().split('#set=')[1])); ok('link brings the set back, without notes', back.ids.length === 2 && !Object.keys(back.notes).length);
  ok('file brings the notes back', C.fromFile(C.toFile()).notes[a.id] === 'hello');
  ok('unknown or hostile entries are dropped', C.fromLink('["x","__proto__","<img>","' + a.id + '"]').ids.length === 1 && C.fromLink('nonsense') === null && C.fromFile('[]') === null && C.fromFile('null') === null);
  const undo = C.remove(); ok('a removed set can be put back', C.rows().length === 0 && (undo(), C.rows().length === 2));
  console.log(bad ? bad + ' FAILED' : 'All passed'); process.exit(bad ? 1 : 0);
});
