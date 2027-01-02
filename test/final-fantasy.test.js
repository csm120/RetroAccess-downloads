// Run with: node --test test
// screens.json has memory recorded from the real game. Keep it private: it contains the game's text.
const nodeTest = require('node:test');
const assert = require('node:assert');
const ff = require('../app/page/final-fantasy.js');
const Nes = require('../app/page/nes.js');
const here = require('fs').existsSync(require('path').join(__dirname, 'screens.json'));
const screens = here ? require('./screens.json') : {};
const test = (name, run) => nodeTest(name, { skip: here ? false : 'the private recordings are not on this computer' }, run);

// Puts a recorded screen where the emulator would, with a decoy "CONTINUE" in front like the cartridge copy.
const BASE = 5000;
function heapOf(name) {
  const heap = new Uint8Array(9000);
  [...'CONTINUE'].forEach((c, i) => { heap[600 + i] = 0x8A + c.charCodeAt(0) - 65; });
  heap.set(Buffer.from(screens[name].nt, 'base64'), BASE);
  heap.set(Buffer.from(screens[name].spr, 'base64'), BASE + 0x830);
  return heap;
}
const read = name => ff.read(Nes.view(heapOf(name), BASE, null));

test('finds the live screen, not the decoy', () => {
  assert.equal(ff.locate(heapOf('title')), BASE);
  assert.equal(ff.locate(heapOf('intro')), BASE);
});
test('does not claim to find the screen when it is not there', () => {
  const heap = heapOf('title');
  heap.fill(0, BASE);
  assert.equal(ff.locate(heap), -1);
});
test('intro', () => {
  const intro = read('intro').text;
  assert.match(intro, /^The world is veiled/);
  assert.match(intro, /each holding an ORB\.$/);
  assert.equal(intro.split('. ').length, 5, 'every line once');
});
test('title menu', () => {
  assert.deepEqual(read('title'), { screen: 'title', item: 'Continue', rate: '1' });
  assert.equal(ff.announce(read('title'), read('rate')), 'Respond Rate 2');
  assert.equal(ff.announce(read('rate'), read('newgame')), 'New Game');
  assert.match(ff.describe(read('title')), /Respond Rate 1\. That is how fast the messages in battles go by, and 1 is the slowest\./);
  assert.equal(ff.announce(read('title'), read('title')), '');
});
test('party: every class has its full name', () => {
  const said = ['party1', 'party_r1', 'party_r2', 'party_r3', 'party_r4', 'party_r5'].map(n => read(n).classes[0]);
  assert.deepEqual(said, ['Fighter', 'Thief', 'Black Belt', 'Red Mage', 'White Mage', 'Black Mage']);
  assert.equal(read('party1').slot, 0);
  assert.equal(ff.announce(read('party1'), read('party_r1')), 'Thief');
});
test('name entry', () => {
  assert.deepEqual(['name0', 'name1', 'name2', 'nameWrap'].map(n => read(n).letter), ['A', 'B', 'L', 'v']);
  assert.equal(ff.announce(read('party1'), read('name0'), 'Fighter'), 'Name your Fighter, 4 letters. On cap A.');
  assert.equal(ff.announce(read('name2'), read('name3')), 'cap L.');
  assert.equal(ff.announce(read('nameWrap'), read('afterName')), 'cap L, v, v, v. Press Z to accept, or X to erase.');
  assert.equal(ff.announce(read('two'), read('afterB')), 'Erased. cap A.');
  assert.equal(ff.announce(read('afterB'), read('afterBB')), 'Erased. Name is empty.');
});
test('the map is not mistaken for a menu', () => assert.equal(read('later'), null));
// After the fourth name the game shows the whole team, with no hand, and waits for one more button. A player was stuck there.
const teamDone = names => {
  const heap = heapOf('party1');
  heap.fill(0xF8, BASE + 0x830, BASE + 0x930); // no hand
  names.forEach((name, i) => [...name].forEach((c, k) => { heap[BASE + (i < 2 ? 12 : 24) * 32 + (i % 2 ? 20 : 7) + k] = /[a-z]/.test(c) ? 0xA4 + c.charCodeAt(0) - 97 : 0x8A + c.charCodeAt(0) - 65; }));
  return ff.read(Nes.view(heap, BASE, null));
};
test('the finished team is read, with what Z and X do', () => {
  const s = teamDone(['Anna', 'Bert', 'Cleo', 'Dave']);
  assert.equal(s.screen, 'ready');
  assert.match(ff.describe(s), /^Your team is ready\. Anna the Fighter, Bert the .*, Cleo the .*, Dave the .*\. Press Z to start the game, or X to go back to Dave\.$/);
  assert.equal(ff.announce({ screen: 'name', name: 'Dave', letter: 'e' }, s), ff.describe(s));
  assert.match(ff.describe(teamDone([])), /^Your team is ready\. Fighter, .*or X to go back to the last character\.$/);
});
