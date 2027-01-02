// Keeps the pages in step with the app. build.ps1 stops if one of them has fallen behind.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r/g, '');

test('the newest entry in CHANGELOG.md is the version being built, with the right weekday', () => {
  const top = read('CHANGELOG.md').match(/^## (\w+) (\w+) (\d+)(st|nd|rd|th) (\d{4})\n\nVersion (\S+)$/m);
  assert.ok(top, 'the newest entry must start like "## Friday January 1st 2027", then "Version 0.1.0"');
  assert.equal(top[6], JSON.parse(read('app/package.json')).version, 'add this version to CHANGELOG.md first');
  const day = new Date(`${top[2]} ${top[3]}, ${top[5]}`).toLocaleDateString('en-US', { weekday: 'long' });
  assert.equal(top[1], day);
});

test('every game with a reader is in GAMES.md, README.md and ACCESSIBILITY.md', () => {
  const games = fs.readdirSync(path.join(__dirname, '../app/page')).filter(f => f.endsWith('.js') && f !== 'bundle.js')
    .map(f => (read('app/page/' + f).match(/const NAME = '(.+?)'/) || [])[1]).filter(Boolean);
  assert.ok(games.length);
  for (const g of games) for (const page of ['GAMES.md', 'README.md', 'ACCESSIBILITY.md']) assert.ok(read(page).includes(g), `${page} does not mention ${g}`);
});

test('every key RetroAccess adds is in GETTING-STARTED.md', () => {
  const keys = read('app/page/core.js').match(/^\s+F\d+(?=: )/gm).map(k => k.trim());
  assert.ok(keys.length >= 3);
  const letters = read('app/page/final-fantasy-player.js').match(/^\s+[a-z](?=: (\(\) =>|openList))/gm).map(k => k.trim().toUpperCase());
  assert.ok(letters.length >= 7);
  const help = ['map', 'battle', 'shop'].flatMap(w => require('../app/page/final-fantasy.js').help(w)).join(' ');
  for (const k of ['M or F9', 'Minus and Equals', 'Control+F12']) assert.ok(read('GETTING-STARTED.md').includes(`- ${k}:`), `${k} is missing`);
  for (const k of [...keys, ...letters]) {
    assert.ok(read('GETTING-STARTED.md').includes(`- ${k}:`), `${k} is missing`);
    assert.match(help + (k === 'F1' ? ' F1' : ''), new RegExp(`\\b${k}\\b`), `F1 does not say ${k}`);
  }
});

test('what RetroAccess says about updates is on the page', () => {
  assert.match(read('app/updater.js'), /An update is ready\./);
  assert.match(read('GETTING-STARTED.md'), /you hear that the update is ready/);
});

test("what's new in the app is the same as the page", () => {
  const lines = [];
  let version = '';
  for (const line of read('CHANGELOG.md').split('\n')) {
    const v = line.match(/^Version (\S+)$/);
    if (v) version = `Version ${v[1]}. `;
    else if (line.trim() && !line.startsWith('#')) { lines.push(version + line.replace(/^- /, '')); version = ''; }
  }
  assert.ok(lines.length > 10);
  const app = new Function(read('app/page/whats-new.js') + '; return WHATS_NEW;')();
  assert.deepEqual(app, lines, 'run tools/build_pages.py');
  const scripts = JSON.parse(read('app/page/scripts.json'));
  assert.ok(scripts.indexOf('whats-new.js') >= 0 && scripts.indexOf('whats-new.js') < scripts.indexOf('core.js'));
});
