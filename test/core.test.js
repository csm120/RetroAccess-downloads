// The part of the page script that deals with the browser: keys, focus and the emulator's memory. Everything around it is a stand-in.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const code = fs.readFileSync(path.join(__dirname, '../app/page/core.js'), 'utf8');

function page({ found = () => 0, stored = {} } = {}) {
  // Just enough of the browser's sound: who is connected to whom.
  class AudioNode { constructor(context) { this.context = context; this.to = []; } connect(n) { this.to.push(n); return n; } disconnect() { this.to = []; } }
  class AudioDestinationNode extends AudioNode {}
  const on = {}, docOn = {}, said = [], asked = [], keys = [], looks = [], state = { walking: false, stops: 0, inStep: true, connects: 0 };
  let poll = null, time = 1e6;
  class Memory { constructor(name) { this.name = name; this.buffer = new ArrayBuffer(16); this.buffer.owner = name; } }
  const box = { contains: el => el === box || el === canvas, getAttribute: () => 'application', setAttribute() {}, focus() {}, dispatchEvent() {} };
  const canvas = { closest: () => box };
  const listen = into => (type, f) => { (into[type] = into[type] || []).push(f); };
  const window = { addEventListener: listen(on), parent: { postMessage: d => { if (d.retroAccess && d.retroAccess.update) asked.push('update'); else if (d.retroAccess) said.push(d.retroAccess.say); } }, focus() {} };
  const context = {
    window, location: { host: 'www.emulatorjs.com', pathname: '/embed/game.html', origin: 'x' }, console, performance: { now: () => time },
    document: { querySelector: s => /mute/.test(s) ? { click: () => { muted.on = !muted.on; } } : canvas, hasFocus: () => true, activeElement: box, addEventListener: listen(docOn) },
    WebAssembly: { Memory, instantiate: async m => ({ instance: { exports: { m } } }), instantiateStreaming: async () => ({}) },
    Date: { now: () => time }, setInterval: f => { poll = f; }, setTimeout() {}, clearTimeout() {}, Uint8Array,
    KeyboardEvent: class {}, AudioNode, AudioDestinationNode, localStorage: { getItem: k => stored[k] || null, setItem: (k, v) => { stored[k] = String(v); } },
    FinalFantasy: { NAME: 'Final Fantasy', HELP: 'Help.', MARK: {}, locate: heap => found(heap.buffer.owner) },
    FinalFantasyMap: {}, WHATS_NEW: ['Version 9.'],
    FinalFantasyPlayer: { create: () => ({
      look: v => looks.push(v), see: v => { state.seen = v; }, stop: () => { state.stops++; }, keepsDown: () => false, walking: () => state.walking,
      help: () => said.push('Help list.'), news: lines => said.push(lines[0]), key: (k, shift) => { keys.push(shift ? 'Shift+' + k : k); return true; }, summary: () => 'Summary.', moved: () => { state.moved = (state.moved || 0) + 1; }
    }) },
    Nes: { connect: () => ({ n: ++state.connects }), view: (heap, base, parts) => ({ buffer: heap.buffer, owner: heap.buffer.owner, parts }), inStep: () => state.inStep }
  };
  vm.runInNewContext(code, context);
  const muted = { on: false }; window.EJS_emulator = { get muted() { return muted.on; } };
  const event = (key, more = {}) => ({ key, code: key, isTrusted: true, preventDefault() { this.stopped = true; }, stopImmediatePropagation() {}, ...more });
  return {
    muted, lift: key => { let stopped = false; const e = { ...event(key), stopImmediatePropagation() { stopped = true; } }; for (const f of on.keyup) f(e); return stopped; },
    said, asked, keys, looks, state, box, canvas, docOn,
    stored, sound: () => { const c = { createGain: () => Object.assign(new AudioNode(c), { gain: { value: 1 } }) }; c.destination = new AudioDestinationNode(c); const source = new AudioNode(c); source.connect(c.destination); return { c, source, out: source.to[0] }; },
    start: async name => { const m = new Memory(name); await context.WebAssembly.instantiate(m, {}); return m; },
    tick: (n = 1, ms = 50) => { for (let i = 0; i < n; i++) { time += ms; poll(); } },
    press: (key, more) => { const e = event(key, more); for (const f of on.keydown) f(e); return !!e.stopped; }
  };
}

test('function keys talk, and with Shift they belong to someone else', async () => {
  const p = page();
  await p.start('game'); p.tick(60);
  assert.ok(p.press('F7'));
  assert.deepEqual(p.said, ['Summary.']);
  p.press('F7', { shiftKey: true });
  assert.deepEqual(p.said, ['Summary.']);
});
test('any key stops a walk, the function keys too', async () => {
  const p = page();
  await p.start('game'); p.tick(60);
  p.state.walking = true;
  for (const k of ['F1', 'F7', 'F8']) assert.ok(p.press(k));
  assert.deepEqual(p.keys, ['F1', 'F7', 'F8']);
  assert.deepEqual(p.said, []);
});
test('moving to something else on the page stops a walk', async () => {
  const p = page();
  await p.start('game'); p.tick(60);
  const stops = p.state.stops, leave = to => p.docOn.focusout.forEach(f => f({ target: p.box, relatedTarget: to }));
  leave(p.canvas);
  assert.equal(p.state.stops, stops, 'still in the game');
  leave({});
  assert.equal(p.state.stops, stops + 1);
});
test('a key sees the memory as it is now, not as it was at the last look', async () => {
  const p = page();
  const m = await p.start('game'); p.tick(60);
  m.buffer = new ArrayBuffer(32); // what growing does
  p.press('t');
  assert.equal(p.state.seen.buffer, m.buffer);
});
test('when the game starts again in new memory, the app follows it', async () => {
  const p = page({ found: name => /game/.test(name) ? 0 : -1 });
  await p.start('game 1'); p.tick(60);
  assert.equal(p.looks.at(-1).owner, 'game 1');
  await p.start('something else'); p.tick(60);
  assert.equal(p.looks.at(-1).owner, 'game 1', 'memory without the game in it is left alone');
  const stops = p.state.stops;
  await p.start('game 2'); p.tick(60);
  assert.equal(p.looks.at(-1).owner, 'game 2');
  assert.ok(p.state.stops > stops);
});
test('the game is found when other code got memory first', async () => {
  const p = page({ found: name => /game/.test(name) ? 0 : -1 });
  await p.start('something else'); await p.start('game'); p.tick(60);
  assert.equal(p.looks.at(-1).owner, 'game');
});
test('a copy of the sprites that stops following the game is replaced', async () => {
  const p = page();
  await p.start('game'); p.tick(60);
  const n = p.state.connects;
  p.tick(300);
  assert.equal(p.state.connects, n, 'in step: nothing to look for');
  p.state.inStep = false;
  p.tick(300);
  assert.ok(p.state.connects > n && p.state.connects <= n + 3);
});

test('M turns the game sound off and on, and minus and equals change how loud it is', async () => {
  const p = page();
  const { c, out } = p.sound();
  assert.equal(out.to[0], c.destination, 'our volume control is between the game and the speakers');
  assert.equal(out.gain.value, 1);
  await p.start('game'); p.tick(60);
  const press = k => { p.said.length = 0; assert.ok(p.press(k), k); return p.said.join(' '); };
  assert.equal(press('m'), 'Game sound off.');
  assert.equal(out.gain.value, 0);
  assert.equal(press('m'), 'Game sound on, 100 percent.');
  assert.equal(press('-'), 'Game sound 90 percent.');
  assert.ok(out.gain.value > 0 && out.gain.value < 1);
  assert.equal(press('='), 'Game sound 100 percent.');
  assert.equal(press('='), 'Game sound 100 percent, the loudest.');
  for (let i = 0; i < 9; i++) press('-');
  assert.equal(press('-'), 'Game sound 10 percent, the quietest. M turns it off.');
  assert.deepEqual(p.keys, [], 'the game gets none of these');
  press('m');
  assert.equal(press('-'), 'Game sound on, 10 percent.', 'changing it turns it on');
});
test('the game sound is remembered, and a game that starts silent says why', async () => {
  const stored = {}, p = page({ stored });
  p.sound(); await p.start('game'); p.tick(60);
  p.press('-'); p.press('-'); p.press('m');
  const q = page({ stored }), { out } = q.sound();
  assert.equal(out.gain.value, 0);
  await q.start('game'); q.tick(60);
  assert.deepEqual(q.said, ['Game sound is off. M turns it on.']);
  q.press('m');
  assert.equal(q.said.at(-1), 'Game sound on, 80 percent.');
});
test('sound keys work while the help or a list is open, and with a modifier they belong to someone else', async () => {
  const p = page();
  p.sound(); await p.start('game'); p.tick(60);
  assert.ok(!p.press('m', { ctrlKey: true }));
  p.press('F1');
  assert.deepEqual(p.said, ['Help list.']);
});
test('F12 asks for an update check, Control+F12 tells what is new, and other keys with Control are left alone', async () => {
  const p = page();
  await p.start('game'); p.tick(60);
  assert.ok(p.press('F12'));
  assert.deepEqual([p.asked, p.said], [['update'], []]);
  p.press('F12', { repeat: true });
  assert.equal(p.asked.length, 1);
  assert.ok(p.press('F12', { ctrlKey: true }));
  assert.deepEqual([p.asked.length, p.said], [1, ['Version 9.']]);
  for (const more of [{ ctrlKey: true, shiftKey: true }, { ctrlKey: true, altKey: true }, { shiftKey: true }]) assert.ok(!p.press('F12', more));
  assert.ok(!p.press('F1', { ctrlKey: true }));
  assert.deepEqual([p.asked.length, p.said.length], [1, 1]);
});

// The emulator has three keys of its own, and acts on them when they come up: F2 and F4 save and load, F9 mutes.
test('F2 saves the spot, F4 goes back to it, and F4 with nothing saved says so', async () => {
  const p = page();
  await p.start('game'); p.tick(60);
  const tap = k => { p.said.length = 0; const ours = p.press(k); p.tick(3); return [ours, p.lift(k), p.said.join(' ')]; };
  assert.deepEqual(tap('F4'), [true, true, 'Nothing saved yet. F2 saves your spot.'], 'the emulator does not get it');
  assert.deepEqual(tap('F2'), [true, false, 'Spot saved. F4 comes back here, until you close RetroAccess.']);
  assert.deepEqual(tap('F4'), [true, false, 'Back at your saved spot.']);
  assert.equal(p.state.moved, 1, 'the reader starts over, so it tells where you are');
  p.press('F2', { shiftKey: true });
  assert.equal(p.said.length, 1);
});
test('F9 and M are one switch', async () => {
  const p = page(), { out } = p.sound();
  await p.start('game'); p.tick(60);
  assert.ok(p.press('F9'));
  assert.ok(p.lift('F9'), 'the emulator does not mute by itself');
  assert.equal(p.said.at(-1), 'Game sound off.');
  assert.equal(out.gain.value, 0);
  p.press('m');
  assert.equal(p.said.at(-1), 'Game sound on, 100 percent.');
});
test('a game the emulator muted before says so, and M brings the sound back', async () => {
  const p = page(), { out } = p.sound();
  p.muted.on = true;
  await p.start('game'); p.tick(60);
  assert.deepEqual(p.said, ['Game sound is off. M turns it on.']);
  assert.match(Object.values(p.stored).join(), /true/, 'still off the next time');
  p.press('m');
  assert.equal(p.muted.on, false);
  assert.equal(out.gain.value, 1);
  p.muted.on = true; // the button on the page
  p.press('m');
  assert.deepEqual([p.muted.on, out.gain.value, p.said.at(-1)], [false, 1, 'Game sound on, 100 percent.']);
});
