/* node games/test_games.js   the daily sets and both games' scoring, without a browser. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), w = require('../archive/test_archive.js');
['games.js', 'where.js', 'half.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, f), 'utf8'), w, f));
let bad = 0; const G = w.Games, [where, half] = G.list, N = 160, ok = (n, y, t) => { if (!y) bad++; console.log((y ? '  ok  ' : '  FAIL ') + n + (t ? '  (' + t + ')' : '')); };
const days = Array.from({ length: 400 }, (_, i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10));
G.list.forEach(g => { const sets = days.map(d => G.choose(g, d)); ok(g.id + ': 400 days all have a full set', sets.every(s => s.length === g.rounds && new Set(s).size === g.rounds), g.pool().length + ' in the pool'); ok(g.id + ': a day always gives the same set', G.choose(g, days[7]).map(r => r.id).join() === sets[7].map(r => r.id).join() && sets[7] !== sets[8]); ok(g.id + ': the rules for a set hold', sets.every(s => s.every((r, i) => g.fits(r, s.slice(0, i))))); });
{ const set = G.choose(where, days[3]), s = { set: set.map(r => r.id) }; ok('a day begun keeps its set', G.resume(s).map(r => r.id).join() === s.set.join()); ok('a set with a missing formation is not kept', G.resume({ set: s.set.concat('gone') }) === null && G.resume({ set: null }) === null && G.resume({}) === null); }
const r = where.pool()[0]; ok('where: spot on is full marks', where.score(r, [r.lon, r.lat], r.year).points === 100); ok('where: far and wrong is next to nothing', where.score({ lon: -1.8, lat: 51.4, km: 1, year: 1990 }, [-4, 57], 2026).points <= 2);
const make = f => { const m = new Uint8Array(N * N); for (let y = 0; y < N; y++) for (let x = N / 2; x < N; x++) if (f(x - N / 2, y - N / 2)) m[y * N + x] = 1; return m; }, R = Math.hypot;
const design = (x, y) => Math.abs(R(x, y) - 60) < 5 || R(x - 40, y) < 14 || R(x, y) < 12, t = make(design), pt = f => half.judge(make(f), t);
ok('half: exact is 100', pt(design) === 100); ok('half: nothing is 0', pt(() => false) === 0); ok('half: colouring it all in is 0', pt((x, y) => R(x, y) < 80) === 0);
const off = pt((x, y) => design(x - 5, y - 4)), some = pt((x, y) => Math.abs(R(x, y) - 60) < 5), wrong = pt((x, y) => R(x - 20, y - 40) < 12); ok('half: a little out beats a part, which beats a wrong guess', off > some && some > wrong, [off, some, wrong].join(', '));
console.log(bad ? bad + ' FAILED' : 'All passed'); process.exit(bad ? 1 : 0);
