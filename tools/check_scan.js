#!/usr/bin/env node
/* check_scan.js: is an unattended scan safe to publish?

   The cloud scan reads web pages nobody has looked at, and data.js runs as code
   on every visitor's page. So this reads data.js with its own small parser and
   never runs it: only plain data (text, numbers, lists, objects) gets through.
   Then it checks that the scan only did what a scan does:
     - nothing but lastScan, lastScanStatus and new stories changed
     - at most 6 new stories, each complete, with https links and no HTML
     - the rejected log only grew at the end

   Usage: node tools/check_scan.js old-data.js new-data.js old-log.md new-log.md
   Exit 0 = fine, 1 = do not publish (reasons are printed). */
'use strict';
var fs = require('fs');
var MAX_NEW = 6;

function parse(src) {
  var i = 0, out = {};
  function fail(why) { throw new Error('line ' + src.slice(0, i).split('\n').length + ': ' + why); }
  function skip() {
    for (;;) {
      if (/[\s\uFEFF]/.test(src[i] || '')) { i++; continue; }
      if (src.startsWith('//', i)) { while (i < src.length && !/[\n\r\u2028\u2029]/.test(src[i])) i++; continue; }
      if (src.startsWith('/*', i)) { var e = src.indexOf('*/', i + 2); if (e < 0) fail('comment never ends'); i = e + 2; continue; }
      return;
    }
  }
  function eat(c) { skip(); if (src[i] !== c) fail('expected ' + c); i++; }
  function word() { skip(); var m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i, i + 80)); if (!m) fail('not plain data'); i += m[0].length; return m[0]; }
  function text() {
    var q = src[i++], s = '';
    for (;;) {
      var c = src[i++];
      if (c === undefined || c === '\n' || c === '\r') fail('text never ends');
      if (c === q) return s;
      if (c !== '\\') { s += c; continue; }
      c = src[i++];
      if (c === 'u') { var h = src.substr(i, 4); if (!/^[0-9a-fA-F]{4}$/.test(h)) fail('bad \\u'); s += String.fromCharCode(parseInt(h, 16)); i += 4; }
      else if (c === 'n') s += '\n';
      else if (c === 't') s += '\t';
      else if (c === '"' || c === "'" || c === '\\' || c === '/') s += c;
      else fail('unexpected \\' + c);
    }
  }
  function value() {
    skip();
    var c = src[i];
    if (c === '"' || c === "'") return text();
    if (c === '[') {
      var a = []; i++;
      for (;;) { skip(); if (src[i] === ']') { i++; return a; } a.push(value()); skip(); if (src[i] === ',') i++; else if (src[i] !== ']') fail('expected , or ]'); }
    }
    if (c === '{') {
      var o = Object.create(null); i++;
      for (;;) {
        skip(); if (src[i] === '}') { i++; return o; }
        var k = src[i] === '"' || src[i] === "'" ? text() : word();
        if (k === '__proto__') fail('key not allowed');
        if (k in o) fail('"' + k + '" is there twice');
        eat(':'); o[k] = value(); skip();
        if (src[i] === ',') i++; else if (src[i] !== '}') fail('expected , or }');
      }
    }
    var n = /^-?\d+(\.\d+)?(?![\w.])/.exec(src.slice(i, i + 40));
    if (n) { i += n[0].length; return Number(n[0]); }
    var w = word();
    if (w === 'true') return true; if (w === 'false') return false; if (w === 'null') return null;
    fail('"' + w + '" is not plain data');
  }
  for (skip(); i < src.length; skip()) {
    if (word() !== 'window') fail('only window.NAME = data is allowed');
    eat('.'); var name = word(); eat('=');
    if (name in out) fail(name + ' is set twice');
    out[name] = value(); eat(';');
  }
  return out;
}

// Same content, whatever order the keys are in.
function same(a, b) { return canon(a) === canon(b); }
function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join() + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + canon(v[k]); }).join() + '}';
  return JSON.stringify(v);
}

function check(oldData, newData, oldLog, newLog, now) {
  var bad = [], a, b;
  try { a = parse(oldData); } catch (e) { return ['published data.js: ' + e.message]; }
  try { b = parse(newData); } catch (e) { return ['data.js: ' + e.message]; }

  new Set(Object.keys(a).concat(Object.keys(b))).forEach(function (k) {
    if (k !== 'STORIES' && k !== 'DASHBOARD_META' && !same(a[k] === undefined ? null : a[k], b[k] === undefined ? null : b[k])) bad.push(k + ' changed');
  });
  var ma = a.DASHBOARD_META || {}, mb = b.DASHBOARD_META || {};
  new Set(Object.keys(ma).concat(Object.keys(mb))).forEach(function (k) {
    if (k !== 'lastScan' && k !== 'lastScanStatus' && canon(ma[k]) !== canon(mb[k])) bad.push('DASHBOARD_META.' + k + ' changed');
  });
  var iso = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d-0[78]:00$/, t = Date.parse(mb.lastScan);
  if (typeof mb.lastScan !== 'string' || !iso.test(mb.lastScan) || isNaN(t)) bad.push('lastScan is not a Pacific time');
  else if (t <= Date.parse(ma.lastScan)) bad.push('lastScan is not newer than the published one');
  else if (t > now + 15 * 60000) bad.push('lastScan is in the future');
  if (['ok', 'flagged', 'error'].indexOf(mb.lastScanStatus) < 0) bad.push('lastScanStatus is not ok, flagged or error');

  if (!Array.isArray(b.STORIES)) return bad.concat('STORIES is not a list');
  var was = {}, ids = {}, kept = [], added = [];
  a.STORIES.forEach(function (s) { was[s.id] = s; (s.mergedIds || []).forEach(function (m) { ids[m] = 1; }); });
  b.STORIES.forEach(function (s) {
    var id = s && s.id;
    if (typeof id !== 'string') { bad.push('a story has no id'); return; }
    if (ids[id]) bad.push(id + ': id already used');
    ids[id] = 1;
    if (was[id]) { kept.push(id); if (!same(was[id], s)) bad.push(id + ': an existing story changed'); } else added.push(s);
  });
  if (!same(kept, a.STORIES.map(function (s) { return s.id; }))) bad.push('an existing story is gone or moved');
  if (added.length > MAX_NEW) bad.push(added.length + ' new stories at once (limit ' + MAX_NEW + ')');
  added.forEach(function (s) {
    var id = s.id, say = function (w) { bad.push(id + ': ' + w); };
    if (!/^\d{4}-\d\d-\d\d-[a-z0-9-]{2,80}$/.test(id)) say('odd id');
    if (!/^\d{4}-\d\d-\d\d$/.test(s.date) || isNaN(Date.parse(s.date)) || Date.parse(s.date) > now + 864e5) say('bad date');
    [['title', 120], ['location', 200], ['description', 900], ['sourceName', 80]].forEach(function (f) {
      var v = s[f[0]]; if (typeof v !== 'string' || !v.trim() || v.length > f[1]) say(f[0] + ' is missing or too long');
    });
    if (!Array.isArray(s.tags) || !s.tags.length || s.tags.length > 8 || s.tags.some(function (x) { return typeof x !== 'string' || x.length > 50; })) say('bad tags');
    if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[^\s"'<>\\]*)?$/i.test(s.sourceUrl)) say('bad sourceUrl');
    if (s.youtubeId !== null && !/^[\w-]{11}$/.test(s.youtubeId)) say('bad youtubeId');
    Object.keys(s).forEach(function (k) {
      if (['id', 'date', 'title', 'location', 'description', 'tags', 'sourceUrl', 'sourceName', 'youtubeId', 'aliases'].indexOf(k) < 0) say('unexpected field ' + k);
    });
    if (s.aliases !== undefined && (!Array.isArray(s.aliases) || s.aliases.some(function (x) { return typeof x !== 'string' || x.length > 120; }))) say('bad aliases');
    if (/[<>]/.test(canon(s))) say('contains < or >');
  });

  if (newLog.slice(0, oldLog.length) !== oldLog) bad.push('scan_rejected_log.md: earlier lines changed');
  else if (newLog.length - oldLog.length > 40000) bad.push('scan_rejected_log.md: grew too much');
  return bad;
}

module.exports = { parse: parse, check: check };
if (require.main === module) {
  var f = process.argv.slice(2);
  if (f.length !== 4) { console.error('usage: check_scan.js old-data new-data old-log new-log'); process.exit(1); }
  var t = f.map(function (p) { return fs.readFileSync(p, 'utf8'); });
  var bad = check(t[0], t[1], t[2], t[3], Date.now());
  bad.forEach(function (b) { console.error('NOT OK  ' + b); });
  if (!bad.length) console.log('Scan looks fine.');
  process.exit(bad.length ? 1 : 0);
}
