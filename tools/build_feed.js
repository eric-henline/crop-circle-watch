#!/usr/bin/env node
/* ==========================================================================
   build_feed.js: writes feed.xml (Atom) from data.js STORIES.

   Lets people follow new formations in any feed reader, email digest or chat
   integration, without an account anywhere. Run by scan_dashboard.sh (push
   mode) before it pushes, so the feed is never more than a morning behind.

   Deterministic on purpose: <updated> is the newest ENTRY's date, not the time
   of the run, so feed.xml only changes (and only gets committed) when a
   formation is added or edited. A run-time stamp would make a daily no-op
   commit and tell readers "updated" when nothing was.

   Usage: node tools/build_feed.js [--check]
     --check  exit 1 if feed.xml is out of date, write nothing
   ========================================================================== */
'use strict';
var fs = require('fs');
var path = require('path');
var vm = require('vm');

var ROOT = path.join(__dirname, '..');
var SITE = 'https://eric-henline.github.io/crop-circle-watch/';
var MAX_ENTRIES = 30;

function load() {
  var file = path.join(ROOT, 'data.js');
  var sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
  return Array.isArray(sandbox.window.STORIES) ? sandbox.window.STORIES : [];
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Dates in data.js are calendar days (YYYY-MM-DD). Noon UTC keeps the day the
// same in every reader's timezone.
function stamp(ymd) { return /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? ymd + 'T12:00:00Z' : null; }

function isPublicUrl(u) { return typeof u === 'string' && /^https:\/\//.test(u); }

function build(stories) {
  var items = stories
    .filter(function (s) { return s && s.id && s.title && stamp(s.date); })
    .slice()
    .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; })
    .slice(0, MAX_ENTRIES);
  var updated = items.length ? stamp(items[0].date) : '2026-01-01T00:00:00Z';

  var out = [];
  out.push('<?xml version="1.0" encoding="utf-8"?>');
  out.push('<feed xmlns="http://www.w3.org/2005/Atom">');
  out.push('  <title>Crop Circle Watch</title>');
  out.push('  <subtitle>Newly reported crop circle formations, with sources.</subtitle>');
  out.push('  <link rel="alternate" type="text/html" href="' + SITE + 'timeline.html"/>');
  out.push('  <link rel="self" type="application/atom+xml" href="' + SITE + 'feed.xml"/>');
  out.push('  <id>' + SITE + '</id>');
  out.push('  <updated>' + updated + '</updated>');
  out.push('  <author><name>Crop Circle Watch</name></author>');
  out.push('  <icon>' + SITE + 'logo.svg</icon>');
  items.forEach(function (s) {
    var link = SITE + 'timeline.html#card-' + encodeURIComponent(s.id);
    var summary = (s.location ? s.location + '. ' : '') + (s.description || '');
    out.push('  <entry>');
    out.push('    <title>' + esc(s.title) + '</title>');
    out.push('    <link rel="alternate" type="text/html" href="' + esc(link) + '"/>');
    if (isPublicUrl(s.sourceUrl)) {
      out.push('    <link rel="related" type="text/html" href="' + esc(s.sourceUrl) + '"' +
               (s.sourceName ? ' title="' + esc(s.sourceName) + '"' : '') + '/>');
    }
    out.push('    <id>' + esc(link) + '</id>');
    out.push('    <updated>' + stamp(s.date) + '</updated>');
    out.push('    <published>' + stamp(s.date) + '</published>');
    out.push('    <summary>' + esc(summary) + '</summary>');
    (s.tags || []).forEach(function (t) { out.push('    <category term="' + esc(t) + '"/>'); });
    out.push('  </entry>');
  });
  out.push('</feed>');
  return out.join('\n') + '\n';
}

var xml = build(load());
var target = path.join(ROOT, 'feed.xml');
var current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
if (process.argv.indexOf('--check') !== -1) {
  if (current !== xml) { console.error('feed.xml is out of date: run node tools/build_feed.js'); process.exit(1); }
  console.log('feed.xml is current');
} else if (current !== xml) {
  fs.writeFileSync(target, xml);
  console.log('feed.xml written (' + (xml.match(/<entry>/g) || []).length + ' entries)');
} else {
  console.log('feed.xml unchanged');
}
