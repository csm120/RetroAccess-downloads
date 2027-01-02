// The playing part of Final Fantasy, on memory recorded from the real game: battles, shops, menus, talking and the map.
// test/recorded is private and not in the repository. Without it these tests are skipped, and the run says so.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ff = require('../app/page/final-fantasy.js');
const map = require('../app/page/final-fantasy-map.js');
const Player = require('../app/page/final-fantasy-player.js');
const Nes = require('../app/page/nes.js');

const DIR = path.join(__dirname, 'recorded');
const skip = fs.existsSync(path.join(DIR, 'town.json')) ? false : 'the private recordings are not on this computer';
if (skip) console.log('SKIPPED: ' + skip);

// A stand-in for the cartridge with just the names these tests need, in the same kind of tables.
const tiles = s => [...s].map(c => c === ' ' ? 0xFF : c === '~' ? 0xD6 : c >= 'a' ? 0xA4 + c.charCodeAt(0) - 97 : c >= 'A' ? 0x8A + c.charCodeAt(0) - 65 : 0x80 + +c);
const cart = new Uint8Array(0x40000);
function name(bank, table, n, text) {
  const at = bank * 0x4000 + 0x3000 + (name.next = (name.next || 0) + 16);
  cart.set([...tiles(text), 0], at);
  cart.set([at & 0xFF, (at >> 8 & 0x3F) | 0x80], bank * 0x4000 + (table & 0x3FFF) + n * 2);
}
['IMP', 'GrIMP'].forEach((n, i) => name(0xB, 0x94E0, i, n));
name(0xA, 0xB700, 0x1D, 'Small ~');
const rom = (bank, a) => cart.subarray(bank * 0x4000 + (a & 0x3FFF), (bank + 1) * 0x4000);

function memory(file) {
  const r = JSON.parse(fs.readFileSync(path.join(DIR, file + '.json'), 'utf8')), b = k => new Uint8Array(Buffer.from(r[k], 'base64'));
  return { screen: b('nt'), sprites: b('sprites'), ram: b('ram'), sram: b('sram'), rom };
}
const look = file => ff.read(memory(file));
const t = (title, fn) => test(title, { skip }, fn);

t('the map is a map, and not the screen that was there before', () => {
  for (const f of ['town', 'overworld', 'forest', 'continued']) assert.deepEqual(look(f), { screen: 'map', words: '' });
});
t('the ending, to the last picture', () => {
  assert.deepEqual(look('the-end'), { screen: 'story', text: 'The End.' });
});
t('the map is a map in every boat', () => {
  for (const f of ['canoe', 'ship', 'airship']) assert.deepEqual(look(f), { screen: 'map', words: '' }, f);
});
t('what a person says', () => assert.deepEqual(look('dialogue'), { screen: 'map', words: 'I am Arylon, the Dancer!' }));
t('a box that has closed is not read again', () => {
  const m = memory('dialogue');
  m.ram[0x1B] = 8;
  assert.equal(ff.read(m).words, '');
});
t('the weapon shop, from hello to buying', () => {
  const [hello, list, who, sure] = ['hello', 'list', 'who', 'sure'].map(n => look('shop-weapon-' + n));
  assert.equal(ff.describe(hello), 'Weapon shop. Welcome. Buy. You have 430 gold.');
  assert.equal(list.message, 'What do you want?');
  assert.match(who.message + ' ' + who.choice, /OK\? Yes/);
  assert.equal(sure.message, 'Who will take it?');
  assert.match(sure.choice, /^AAAA Fighter, 35 of 35 HP$/);
  assert.match(ff.announce(sure, look('shop-bought')), /^Thank you! What else\? 425 gold left\. Buy\.$/);
});
test('a shop does not repeat the choice when only its message changes, and its leftovers are not read', () => {
  const shop = (message, choice) => ({ screen: 'shop', shop: 'Item shop', message, choice, gold: 400 });
  assert.equal(ff.announce(shop('What do you want?', 'Heal potion, 60 gold'), shop('60 Gold OK?', 'Heal potion, 60 gold')), '60 Gold OK?');
  assert.deepEqual(round(shop('', ''), shop('Welcome', 'Buy'), ...Array(8).fill({ screen: 'boxes', boxes: ['Item', '370 G'], choice: '' })), ['Welcome. Buy.']);
});
t('the magic shop gives the level and price of a spell', () => assert.equal(look('shop-magic-list').choice, 'Cure, level 1, 100 gold'));
t('the item shop', () => assert.equal(look('shop-item-list').choice, 'Heal potion, 60 gold'));
t('the menu, and one person in it', () => assert.match(ff.describe(look('menu-main')), /^Menu\. \w+\. 430 gold\.$/));
t('a tent: what happened and which keys answer, without the table of names and numbers', () =>
  assert.equal(ff.describe(look('tent-ask')), 'HP recovered. Save? Press Z for yes, X for no.'));
t('scraps of the menu, while it is being wiped away, are not read', () => {
  const m = memory('menu-main');
  m.screen.fill(0, 17 * 32, 20 * 32); // the line with ITEM on it is gone
  assert.equal(ff.read(m), null);
});
t('the clinic lists only the fallen', () => {
  assert.match(look('clinic-dead').choice, /^BBBB, 0 of 999 HP, dead$/);
});
t('status', () => assert.equal(look('menu-status').text, 'AAAA, Fighter, level 1. Experience 7. Needed for next level 33. Strength 20, Damage 10. Agility 5, Hit percent 10. Intelligence 1, Absorb 0. Vitality 10, Evade percent 53. Luck 5.'));
t('weapons: the choice, whose it is, and what they wear', () => {
  assert.equal(ff.describe(look('weapons')), 'Weapons. Equip.');
  assert.equal(ff.announce(look('weapons'), look('weapons-equip')), 'AAAA Fighter. Small knife. All four arrow keys choose. I tells about it.');
  assert.equal(ff.announce(look('weapons-equip'), look('weapons-equipped')), 'Small knife, equipped.');
});
t('magic: the spell, its level and how many uses are left', () => {
  assert.equal(look('magic').choice, 'Fire, level 1, 2 of 2 left');
});
t('items: what the hand is on, how many, and who to use it on', () => {
  assert.equal(ff.describe(look('items')), 'Item. Heal potion, 1.');
  assert.deepEqual([0, 1, 2, 3].map(n => look('items-many-' + n).choice), ['Key', 'Adamant', 'Tent, 1', 'Heal potion, 5'], 'three to a row, one at a time');
  assert.equal(look('item-who').choice, 'AAAA, 35 of 35 HP');
});
test('the menu is not read again while it closes', () => {
  assert.deepEqual(round({ screen: 'map', words: '' }, { screen: 'menu', choice: 'Item', gold: 5 }, ...Array(8).fill({ screen: 'boxes', boxes: ['Aaaa 1 HP 35/ 35'], choice: '' })), ['Menu. Item. 5 gold. Up and down choose.']);
});
t('a battle has its enemies and team', () => {
  const b = look('battle-round');
  assert.equal(b.screen, 'battle');
  assert.match(ff.enemyWords(b.enemies), /^\d Imps?$/);
  assert.equal(b.team.length, 4);
});

t('who attacks whom is read even though the lower box covers the edge of the upper one', () => {
  const m = memory('battle-message'), b = ff.read(m);
  assert.match(b.boxes.who, /^(Aaaa|Bbbb|Cccc|Dddd|Imp)$/);
  assert.match(b.boxes.whom, /^(Aaaa|Bbbb|Cccc|Dddd|Imp)$/);
  assert.match(ff.battleNews({ boxes: {} }, b), /^(AAAA|BBBB|CCCC|DDDD|Imp) attacks (AAAA|BBBB|CCCC|DDDD|Imp)/);
});

// Battle messages, as they come and go.
const fight = (boxes, attacker, defender) => ({ screen: 'battle', boxes, attacker, defender, enemies: [{ slot: 1, name: 'Imp' }, { slot: 0, name: 'Imp' }], first: [{ slot: 1, name: 'Imp' }, { slot: 0, name: 'Imp' }], team: [{ call: 'AAAA Fighter' }, { call: 'B' }, { call: 'C' }, { call: 'D' }] });
// The game counts levels from 0 and ailments 1, 2, 3 on the map. In a fight it counts levels from 1 and gives each ailment a bit.
t('levels and ailments mean something else during a fight', () => {
  const told = (file, ail) => {
    const m = memory(file), said = [];
    m.sram[0x101] = ail;
    const p = Player.create(ff, map, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => 0 });
    for (let i = 0; i < 4; i++) p.look(m);
    p.key('t');
    return said.at(-1).split('. ')[0];
  };
  assert.match(told('town', 0), /^AAAA.*, level 1, \d+ of \d+ HP$/);
  assert.match(told('town', 1), / HP, dead$/);
  assert.match(told('town', 2), / HP, turned to stone$/);
  assert.match(told('town', 3), / HP, poisoned$/);
  assert.match(told('battle-35365', 0), /^AAAA.*, level 1, \d+ of \d+ HP$/);
  assert.match(told('battle-35365', 3), / HP, dead, turned to stone$/);
  assert.match(told('battle-35365', 4), / HP, poisoned$/);
});
t('the clinic does not offer to revive someone who is only poisoned', () => {
  const m = memory('clinic-dead');
  m.sram[0x101] = 3; // AAAA, listed first if it counted as fallen
  assert.match(ff.read(m).choice, /^BBBB, 0 of 999 HP, dead$/);
});
test('a round is told one box at a time, and never twice', () => {
  const none = fight({}), on = fight({ who: 'Aaaa', whom: 'Imp' }, 0x80, 0), hit = fight({ who: 'Aaaa', whom: 'Imp', result: '16DMG' }, 0x80, 0), dead = fight({ who: 'Aaaa', whom: 'Imp', result: '16DMG', note: 'Terminated' }, 0x80, 0);
  assert.equal(ff.battleNews(none, on), 'AAAA Fighter attacks Imp 2.');
  assert.equal(ff.battleNews(on, hit), '16 damage.');
  assert.equal(ff.battleNews(hit, dead), 'Terminated.');
  assert.equal(ff.battleNews(dead, dead), '');
  assert.equal(ff.battleNews(dead, none), '');
});
// Runs the boxes past the player, each for three looks, and returns what was said.
function round(...steps) {
  const said = [], read = ff.read;
  let now = null;
  const still = { ...map, where: () => ({ map: 0, x: 1, y: 1, facing: 0, inside: true }), enter() {}, board: () => null, ground: () => 'open' };
  const p = Player.create({ ...ff, read: () => JSON.parse(JSON.stringify(now)) }, still, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => 0 });
  for (const s of steps) { now = s; for (let i = 0; i < 3; i++) p.look({ ram: new Uint8Array(0x800) }); }
  return said.slice(1); // less "Battle. 2 Imps."
}
test('boxes that flicker while they are drawn are told once', () => {
  const who = { who: 'Aaaa', whom: 'Imp' }, f = b => fight(b, 0x80, 0);
  assert.deepEqual(round(f({}), f({ who: 'Aaaa' }), f(who), f({ ...who, result: '14DMG' }), f(who), f({ ...who, note: 'Terminated' }), f({ ...who, result: '14DMG', note: 'Terminated' }), f({ ...who, result: '14DMG' }), f({ who: 'Aaaa' }), f({})),
    ['AAAA Fighter attacks Imp 2.', '14 damage.', 'Terminated.']);
});
test('the same blow twice is told twice', () => {
  const hit = fight({ who: 'Aaaa', whom: 'Imp', result: '1DMG' }, 0x80, 0), none = fight({});
  assert.deepEqual(round(none, hit, none, hit), ['AAAA Fighter attacks Imp 2. 1 damage.', 'AAAA Fighter attacks Imp 2. 1 damage.']);
});
test('winning tells the experience and gold plainly', () => {
  const won = b => ({ ...fight(b, 0, 0), enemies: [] });
  assert.deepEqual(round(won({}), won({ note: 'Monsters perished' }), won({}), won({ who: 'Exp up' }), won({ who: 'Exp up', what: '7P' }), won({ who: 'Exp up', what: '7P', whom: 'Gold' }), won({ who: 'Exp up', what: '7P', whom: 'Gold', result: '30G' })),
    ['Monsters perished.', 'Exp up 7 points.', '30 gold.']);
});
t('a battle is not read as a menu in the moment a falling hero is not drawn', () => {
  const m = memory('battle-round');
  assert.equal(ff.read(m).screen, 'battle');
  m.sprites.fill(0xF4, 16, 40);
  assert.equal(ff.read(m), null);
});
test('a new level, in whole words', () => {
  const won = b => ({ ...fight(b, 0, 0), enemies: [] });
  const told = b => ff.battleNews(won({}), won(b));
  assert.equal(told({ who: 'Lev. up!', what: 'Aaaa L2' }), 'AAAA Fighter is now level 2.');
  assert.equal(told({ note: 'HP max 61pts.' }), 'HP max 61.');
  assert.equal(told({ note: 'Str. up' }), 'Strength up.');
  assert.equal(told({ note: 'Agi. up' }), 'Agility up.');
});
test('the end of a message is one full stop', () => {
  assert.equal(ff.battleNews(fight({}), fight({ note: 'Slain..' })), 'Slain.');
});
test('a number that does not fit the name on the screen is not used', () => {
  assert.equal(ff.battleNews(fight({}), fight({ who: 'Wolf', whom: 'Aaaa' }, 0, 0x80)), 'Wolf attacks AAAA Fighter.');
});
test('names the game had to squeeze', () => {
  for (const [from, to] of [['GrIMP', 'Gr Imp'], ['FIR2', 'Fire 2'], ['ICE', 'Ice'], ['Bl.BELT', 'Bl. Belt'], ['HP', 'HP'], ['SLP2', 'Sleep 2'], ['MudGOL', 'Mud Golem']]) assert.equal(ff.tidy(from), to);
});

// ---- The map ----
t('the list in town has the shops, and every route in it really gets there', () => {
  const m = memory('town'), places = map.places(m), at = map.where(m), b = map.board(m, at);
  const shops = places.filter(p => p.kind === 'Shops').map(p => p.name).sort();
  assert.deepEqual(shops, ['Armor shop', 'Black magic shop', 'Clinic', 'Inn', 'Item shop', 'Weapon shop', 'White magic shop']);
  let walked = 0;
  for (const p of places) {
    const w = map.way(m, p);
    let { x, y } = at;
    for (const l of w.legs) for (let i = 0; i < l.steps; i++) {
      x += l.way.x; y += l.way.y; walked++;
      assert.ok(!(b.first(x, y) & 0x1F & 1 && !(b.first(x, y) & 0x1E)), `${p.name} goes through a wall at ${x},${y}`);
    }
    if (w.turn) { x += w.turn.x; y += w.turn.y; }
    if (p.person === undefined) assert.deepEqual([x, y], [p.x, p.y], p.name);
    assert.equal(w.steps, w.legs.reduce((n, l) => n + l.steps, 0));
  }
  assert.ok(walked > 100);
  assert.deepEqual(places.map(p => p.steps), places.map(p => p.steps).sort((a, c) => a - c), 'nearest first');
});
t('a wall all round means no places, so the test above can fail', () => {
  const m = memory('town'), at = map.where(m);
  for (const w of map.WAYS) m.sram[0x1000 + (at.y + w.y) * 64 + at.x + w.x] = 0x7F;
  m.ram[0x400 + 0x7F * 2] = 1; m.ram[0x401 + 0x7F * 2] = 0;
  m.sram.fill(0, 0xF00, 0xFF0);
  assert.equal(map.places(m).length, 0);
});

t('people are named for who they are or how they look', () => {
  const m = memory('dialogue'), p = map.facing(m);
  cart[0x2E00 + p.id] = 3;
  assert.equal(map.places(m).find(q => q.who === p.id).name, 'Dancer');
  assert.match(map.surroundings(m), /a dancer/);
});
t('someone you have talked to is marked in the list', () => {
  const d = desk('dialogue');
  d.tick(6);
  assert.equal(d.said.at(-1), 'I am Arylon, the Dancer!');
  d.m.ram[0x1B] = 0;
  d.tick(6);
  d.p.key('j'); d.p.key('ArrowRight'); d.p.key('ArrowRight');
  assert.match(d.said.at(-1), /^People\. Dancer, talked to, 0 steps/);
  d.p.key('ArrowDown');
  assert.doesNotMatch(d.said.at(-1), /talked to/);
});

t('standing on stairs, the way is off them and back on', () => {
  const m = memory('town'), at = map.where(m);
  m.ram[0x400 + 0x7E * 2] = 0x80; m.ram[0x401 + 0x7E * 2] = 9; m.ram[0x48] = 1; // the stand-in cartridge sends every stairs to map 0
  m.sram[0x1000 + at.y * 64 + at.x] = 0x7E;
  const stairs = map.places(m).find(p => /^Stairs/.test(p.name)), w = map.way(m, stairs, true);
  assert.equal(stairs.steps, 2);
  assert.equal(w.legs.length, 2);
  assert.deepEqual([w.legs[0].way.x + w.legs[1].way.x, w.legs[0].way.y + w.legs[1].way.y], [0, 0]);
  assert.equal(map.way(m, stairs).steps, 0, 'but once you have walked there, you are there');
});

// Plays the keys and time by hand, on a recorded town where the "game" moves one square for each key that is held.
function desk(file = 'town', game = ff, maps = map) {
  const m = memory(file), said = [], held = new Set();
  let time = 0;
  const p = Player.create(game, maps, { say: s => { if (s) said.push(s); }, press: k => held.add(k), release: k => held.delete(k), now: () => time });
  const tick = (n = 1) => { for (let i = 0; i < n; i++) { time += 50; p.look(m); } };
  const step = () => { // one square for the key that is down, if nothing is there
    const w = map.WAYS.find(d => held.has(d.key));
    if (!w) return;
    m.ram[0x33] = w.facing;
    const at = map.where(m), b = map.board(m, at), x = at.x + w.x, y = at.y + w.y;
    if ((b.first(x, y) & 0x1F) === 1 || b.personAt(x, y)) return;
    m.ram[0x29] = (x - 7) & 63; m.ram[0x2A] = (y - 7) & 63;
  };
  return { m, p, said, held, tick, step, time: () => time, at: () => map.where(m) };
}
t('the list opens, moves, changes kind and closes, and keeps its keys from the game', () => {
  const d = desk();
  d.tick(4);
  assert.match(d.said[0], /^Coneria\. Press J/);
  assert.equal(d.p.key('ArrowDown', false, false), false, 'arrows are the game\'s while the list is closed');
  assert.ok(d.p.key('j'));
  assert.match(d.said.at(-1), /^Places\. .+, \d+ steps?, .+\. 1 of \d+\.$/);
  assert.ok(d.p.key('ArrowDown'));
  assert.match(d.said.at(-1), / 2 of \d+\.$/);
  d.p.key('ArrowRight');
  assert.match(d.said.at(-1), /^Shops\. Inn, .+ 1 of 7\.$/);
  d.p.key('Enter', true);
  assert.match(d.said.at(-1), /^To Inn: \d+ (up|down|left|right)/);
  assert.equal(d.p.key('ArrowDown'), false);
});
t('Enter walks to the inn door and lets go of the keys', () => {
  const d = desk();
  d.tick(4);
  d.p.key('j'); d.p.key('ArrowRight'); d.p.key('Enter');
  const inn = map.places(d.m).find(p => p.name === 'Inn');
  let steps = 0;
  for (let i = 0; i < 80 && !(d.at().x === inn.x && d.at().y === inn.y); i++) { d.tick(2); d.step(); steps++; }
  d.tick(2);
  assert.deepEqual([d.at().x, d.at().y], [inn.x, inn.y]);
  assert.ok(steps >= inn.steps);
  assert.match(d.said.at(-1), /^Inn\. You are there\.$/);
  assert.equal(d.held.size, 0);
});
t('a person in the only way is given time to move, and then the walk stops and says so', () => {
  const d = desk();
  d.tick(4);
  const shut = place => ({ legs: [{ way: map.WAYS[0], steps: 5 }], steps: 5, turn: null, crowd: true, hurt: false });
  const p = Player.create(ff, { ...map, way: shut }, { say: s => { if (s) d.said.push(s); }, press() {}, release() {}, now: () => d.time() });
  for (let i = 0; i < 4; i++) { d.tick(); p.look(d.m); }
  p.key('j'); p.key('Enter');
  for (let i = 0; i < 120; i++) { d.tick(); p.look(d.m); } // 6 seconds
  assert.match(d.said.at(-1), /^Walking to/);
  for (let i = 0; i < 120; i++) { d.tick(); p.look(d.m); }
  assert.match(d.said.at(-1), /^Stopped\. Someone is standing in the way of /);
});
t('a person walked up to is named once', () => {
  const d = desk();
  for (let i = 0xF01; i < 0xFF0; i += 16) d.m.sram[i] |= 0x40; // they stand still, so the Z is yours
  d.tick(4);
  d.p.key('j'); d.p.key('ArrowRight'); d.p.key('ArrowRight');
  assert.match(d.said.at(-1), /^People\. /);
  d.p.key('Enter');
  for (let i = 0; i < 120 && !/in front of you/.test(d.said.at(-1)); i++) { d.tick(2); d.step(); }
  assert.match(d.said.at(-1), /, in front of you\. Press Z\.$/);
  const n = d.said.length;
  d.tick(20);
  assert.deepEqual(d.said.slice(n), []);
});
t('the king has the same name in his throne room as in the story', () => {
  const m = memory('throne');
  for (const d of map.places(m).filter(p => p.kind === 'Doors')) { m.ram[0x29] = (d.x - 7) & 63; m.ram[0x2A] = (d.y - 7) & 63; map.enter(m); }
  assert.ok(map.places(m).some(p => p.name === 'The king'));
});
t('a locked door is only a door until you try it, like its picture', () => {
  const m = memory('temple'), doors = () => map.places(m).filter(p => p.kind === 'Doors'), at = map.where(m);
  m.sram[0x25] = 0;
  const locked = doors().find(p => p.locked);
  assert.ok(locked && doors().every(p => p.name === 'Door' && !p.note));
  assert.equal(map.ground(map.board(m, at), locked.x, locked.y), 'door');
  assert.ok(map.tryDoor(m, locked.x, locked.y));
  assert.deepEqual(doors().filter(p => p.note).map(p => [p.id, p.note]), [[locked.id, 'locked']]);
  assert.equal(map.ground(map.board(m, at), locked.x, locked.y), 'locked door');
  const open = doors().find(p => !p.locked);
  if (open) assert.equal(map.tryDoor(m, open.x, open.y), false);
  m.sram[0x25] = 1;
  assert.equal(doors().find(p => p.id === locked.id).note, 'locked, and you have the key');
});
t('doors have numbers that stay the same, and say which you have been through', () => {
  const d = desk('marsh'), first = { ...map.places(d.m).find(p => p.kind === 'Chests'), kind: 'Doors', name: 'Door', note: '', locked: false };
  const here = map.where(d.m), doors = [{ ...first, id: 'a', x: 1, y: 1, steps: 3 }, { ...first, id: 'b', x: here.x, y: here.y, steps: 9 }];
  const said = [], p = Player.create(ff, { ...map, places: () => doors.map(q => ({ ...q })) }, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => 0 });
  for (let i = 0; i < 4; i++) p.look(d.m);
  p.key('j');
  assert.match(said.at(-1), /^Places\. Door 1, 3 steps/);
  p.key('ArrowDown');
  assert.match(said.at(-1), /^Door 2, been through, 9 steps/);
  p.key('j');
  doors.reverse(); // now the other one is nearer
  p.key('j');
  assert.match(said.at(-1), /^Places\. Door 2, /);
  p.key('j');
  doors.pop();
  doors[0].note = 'locked';
  p.key('j');
  assert.match(said.at(-1), /^Places\. Door 2, been through, locked, /, 'the number stays when the other is out of reach');
});
t('walking to a locked door tries it', () => {
  const m = memory('temple'), said = [];
  m.sram[0x25] = 0;
  const door = map.places(m).find(p => p.locked), stand = { up: [0, 1], down: [0, -1], left: [1, 0], right: [-1, 0] };
  const b = map.board(m, map.where(m)), way = map.WAYS.find(w => map.open(b, door.x - w.x, door.y - w.y));
  m.ram[0x29] = (door.x - way.x - 7) & 63; m.ram[0x2A] = (door.y - way.y - 7) & 63; m.ram[0x33] = way.facing;
  let time = 0;
  const p = Player.create(ff, { ...map, places: () => [{ ...door }] }, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => time });
  const tick = n => { for (let i = 0; i < n; i++) { time += 50; p.look(m); } };
  tick(4); p.key('j'); p.key('Enter'); tick(40);
  assert.match(said.at(-1), /^Door is locked\.$/);
});
t('when someone stops talking, they are not announced again', () => {
  const d = desk('dialogue'), box = open => { d.m.ram[0x1B] = open ? 0x60 : 0; d.tick(8); };
  box(false);
  assert.ok(map.facing(d.m), 'someone is in front');
  box(true);
  assert.ok(d.said.some(s => /Arylon/.test(s)));
  const n = d.said.length;
  box(false);
  assert.deepEqual(d.said.slice(n), []);
});
t('the story at the bridge, page by page', () => {
  assert.deepEqual(look('story-0'), { screen: 'story', text: look('story-0').text });
  assert.match(look('story-0').text, /^And so.+\.{4}$/);
  assert.match(ff.announce(look('story-0'), look('story-1')), /^What awaits .+\.$/);
  assert.match(ff.describe(look('story-3')), /^Come!! /);
  const last = memory('story-credits'); // recorded just after the scene, so put it back in the scene
  last.ram.set([0x56, 0xC1, 0x05, 0xC1], 0x1FC);
  assert.equal(ff.read(last).text, 'Production Of Square A-TEAM');
  for (const f of ['town', 'overworld', 'bridge', 'dialogue']) assert.equal(look(f).screen, 'map');
});
test('flying to a place in a marsh goes to the nearest spot to land, and says how far the walk is', () => {
  const SEA = 0, GRASS = 1, MARSH = 2, TOWN = 3, rom1 = new Uint8Array(0x40000);
  const props = [[11, 0], [6, 0], [14, 0], [14, 0x80]]; // stops feet, canoe, ship, landing: 1, 2, 4, 8
  props.forEach((p, t) => rom1.set(p, t * 2));
  rom1[0x2C40] = 1; // entrance 0 is Pravoka
  let at = 0x4000 + 0x200;
  for (let y = 0; y < 256; y++) {
    rom1.set([at & 0xFF, (at >> 8 & 0x3F) | 0x80], 0x4000 + y * 2);
    const line = y === 20 ? [0x80 | SEA, 20, TOWN, 0x80 | MARSH, 3, 0x80 | GRASS, 2, 0x80 | SEA, 230, 0xFF] : [0x80 | SEA, 0, 0xFF];
    rom1.set(line, at); at += line.length;
  }
  const m = { ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: (bank, a) => rom1.subarray(bank * 0x4000 + (a & 0x3FFF)) };
  m.ram[0x27] = 20 - 7; m.ram[0x28] = 10 - 7; m.ram[0x42] = 8;
  const town = map.places(m).find(p => p.name === 'Pravoka'), w = map.way(m, town);
  assert.equal(town.steps, 14, '10 down and 4 right, to the grass');
  assert.deepEqual(w.land, { x: 24, y: 20, walk: 4 });
  assert.equal(map.wayWords(w, 'Pravoka'), '10 down, 4 right, then land with Z and walk 4 steps.');
  assert.match(map.surroundings(m), /In the airship\. You can't land here\.$/);
  m.ram[0x27] = 24 - 7; m.ram[0x28] = 20 - 7;
  assert.match(map.surroundings(m), /In the airship\. You can land here\.$/);
});
t('opening a chest is told by the game, so the chest is not announced again', () => {
  const d = desk('chest-before');
  d.tick(6);
  const n = d.said.length;
  for (let i = 0; i < 256; i++) d.m.sram[0x200 + i] |= 4; // every chest is open now
  d.tick(6);
  assert.deepEqual(d.said.slice(n), []);
  d.p.key('l');
  assert.match(d.said.at(-1), /Up: open chest\./);
});
t('the arrow key is let go the moment the map is gone, before anything is said', () => {
  let n = 0;
  const d = desk('town', { ...ff, read: m => n ? { screen: 'battle', enemies: [], attacker: n++ } : ff.read(m) });
  d.tick(4);
  d.p.key('j'); d.p.key('Enter'); d.tick(2);
  assert.equal(d.held.size, 1);
  n = 1;
  d.tick();
  assert.equal(d.held.size, 0);
});
t('a walk works the way out again only when somebody moves', () => {
  let asked = 0;
  const d = desk('town', ff, { ...map, way: (...a) => { asked++; return map.way(...a); } });
  d.tick(4);
  d.p.key('j'); d.p.key('Enter');
  asked = 0;
  d.tick(10); // half a second in one spot
  assert.ok(asked >= 1 && asked <= 2, `asked ${asked} times`);
});
t('a screen that went away is not described, and its list closes', () => {
  let gone = false;
  const d = desk('town', { ...ff, read: m => gone ? null : ff.read(m) });
  d.tick(4);
  d.p.key('j');
  gone = true;
  d.tick(40); // two seconds: a place that takes long to fade in
  assert.equal(d.p.summary(), 'The screen is changing.');
  d.tick(90);
  assert.equal(d.p.summary(), 'This screen doesn\'t talk yet.');
  d.p.key('j');
  assert.equal(d.said.at(-1), 'This screen doesn\'t talk yet.');
  gone = false;
  d.tick(4);
  assert.match(d.p.summary(), /^Coneria\./);
});
t('a computer that is too busy to draw the next screen is not a screen that does not talk', () => {
  let gone = false, time = 0;
  const said = [], m = memory('town'), p = Player.create({ ...ff, read: x => gone ? null : ff.read(x) }, map, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => time });
  for (let i = 0; i < 4; i++) { time += 50; p.look(m); }
  gone = true;
  for (let i = 0; i < 10; i++) { time += 1000; p.look(m); } // ten seconds, and only ten looks
  assert.ok(!said.some(s => /talk yet/.test(s)), said.join(' | '));
  assert.equal(p.summary(), 'The screen is changing.');
});
t('a list opened while the screen fades stays open, and is about the new place', () => {
  const town = memory('town'), castle = memory('throne'), named = map.name(map.where(castle));
  let m = town, gone = false, time = 0;
  const said = [], d = Player.create({ ...ff, read: x => gone ? null : ff.read(x) }, map, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => time });
  const tick = n => { for (let i = 0; i < n; i++) { time += 50; d.look(m); } };
  const lines = () => said.filter(s => /\d+ of \d+\.$/.test(s));
  tick(4);
  // J during the fade, when the memory already has the castle
  gone = true; tick(4); m = castle; tick(4);
  d.key('j');
  const first = lines().at(-1);
  tick(40); // two more seconds of fade
  d.key('ArrowDown');
  assert.match(lines().at(-1), /2 of \d+\.$/);
  const second = lines().at(-1);
  gone = false; tick(4);
  assert.ok(said.some(s => s.toLowerCase().startsWith(named.toLowerCase() + '.')));
  assert.equal(lines().at(-1), second, 'the line you were on is said again, after the name of the place');
  assert.equal(d.key('ArrowUp'), true, 'the game does not get the arrows');
  assert.equal(lines().at(-1), first.replace(/^Places\. /, 'Top of list. ').replace('Top of list. ', ''));
  // J just before the map changes: a list of the town is no use in the castle
  d.key('Escape'); m = town; tick(4);
  d.key('j'); m = castle; tick(4);
  assert.equal(lines().at(-1).replace(/^Places\. /, ''), first.replace(/^Places\. /, ''));
});
t('no walk starts while the game is saying something', () => {
  const town = memory('town'), talk = memory('dialogue'), said = [], held = new Set();
  let m = town, time = 0;
  const p = Player.create(ff, map, { say: s => { if (s) said.push(s); }, press: k => held.add(k), release: k => held.delete(k), now: () => time });
  const tick = n => { for (let i = 0; i < n; i++) { time += 50; p.look(m); } };
  tick(4);
  p.key('j'); m = talk; tick(8); // a box opens while the list is open
  p.key('Enter'); tick(2);
  assert.equal(said.at(-1), 'Press Z first, to close the words on the screen.');
  assert.equal(said.filter(s => /^Walking/.test(s)).length, 0);
  assert.equal(held.size, 0);
});
t('Tab and the function keys are never taken by the list', () => {
  const d = desk();
  d.tick(4);
  d.p.key('j');
  for (const k of ['Tab', 'F5', 'F11']) assert.equal(d.p.key(k), false, k);
  assert.equal(d.p.key('z'), true, 'the game does not get letters while the list is open');
});
test('standing still as a battle begins is not being blocked', () => {
  const rom = new Uint8Array(0x40000), at = 0x4200;
  rom.set([6, 0, 7, 0], 0); // tile 0 is grass, tile 1 a mountain
  for (let y = 0; y < 256; y++) rom.set([at & 0xFF, 0x82], 0x4000 + y * 2);
  rom.set([0x80, 20, 1, 0x80, 235, 0xFF], at); // all grass, but for a mountain at 20 across
  const m = { ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: (bank, a) => rom.subarray(bank * 0x4000 + (a & 0x3FFF)) };
  const push = x => {
    const said = [], p = Player.create({ ...ff, read: () => ({ screen: 'map', words: '' }) }, map, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => 0 });
    m.ram[0x27] = x - 7; m.ram[0x28] = 50; m.ram[0x33] = 1;
    m.ram[0x20] = 0; for (let i = 0; i < 4; i++) p.look(m);
    m.ram[0x20] = 1; for (let i = 0; i < 6; i++) p.look(m); // Right is held, and nothing moves
    return said.filter(s => /^Blocked/.test(s));
  };
  assert.deepEqual(push(19), ['Blocked, mountains or a wall.']);
  assert.deepEqual(push(15), []);
});
test('more than one of a name that ends in y', () => {
  const of = name => ff.enemyWords([{ name }, { name }]);
  assert.deepEqual(['Mummy', 'Madpony', 'Wolf', 'Imp'].map(of), ['2 Mummies', '2 Madponies', '2 Wolves', '2 Imps']);
});
test('a long open way says it goes on, not what is twenty steps off', () => {
  const m = { ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: () => new Uint8Array(0x4000) };
  m.ram.set([0, 0, 1, 0], 0x400); // floor and wall
  m.ram[0x2D] = 1; m.ram[0x48] = 12; m.ram[0x29] = 3; m.ram[0x2A] = 3; // at 10, 10
  m.sram[0x1000 + 10 * 64 + 13] = 1;
  const words = map.surroundings(m);
  assert.match(words, /Up: 20 steps or more\./);
  assert.match(words, /Right: 2 steps, then wall\./);
});
test('indoors, only what really stops you is called blocked', () => {
  const push = front => {
    const m = { ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: () => new Uint8Array(0x4000) }, said = [];
    [[0, 0], [1, 0], [0x80, 0]].forEach((p, t) => m.ram.set(p, 0x400 + t * 2)); // floor, wall, stairs
    m.ram[0x2D] = 1; m.ram[0x48] = 12; m.ram[0x29] = 3; m.ram[0x2A] = 3; m.ram[0x33] = 1; // at 10, 10, facing right
    m.sram[0x1000 + 10 * 64 + 11] = front;
    const p = Player.create({ ...ff, read: () => ({ screen: 'map', words: '' }) }, map, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => 0 });
    for (let i = 0; i < 4; i++) p.look(m);
    m.ram[0x20] = 1; for (let i = 0; i < 6; i++) p.look(m); // Right is held, and nothing moves
    return said.filter(s => /^Blocked/.test(s));
  };
  assert.deepEqual(push(1), ['Blocked, wall.']);
  assert.deepEqual(push(2), []);
  assert.deepEqual(push(0), []);
});
test('a reward that stays on the screen is told once', () => {
  const boxes = { who: 'Lev. up!', what: 'Aaaa L2', note: 'HP max 61pts.' }, said = [];
  const won = b => ({ ...fight(b, 0, 0), enemies: [] });
  let now = won({});
  const p = Player.create({ ...ff, read: () => now, describe: () => 'Battle.' }, map, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => 0 });
  for (let i = 0; i < 4; i++) p.look({});
  now = won(boxes);
  for (let i = 0; i < 10; i++) p.look({});
  assert.equal(said.filter(s => /HP max/.test(s)).length, 1);
});
test('the way to a chest never stands on stairs', () => {
  const m = { ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: () => new Uint8Array(0x4000) };
  [[0, 0], [1, 0], [0x80, 0], [9, 1]].forEach((p, t) => m.ram.set(p, 0x400 + t * 2)); // floor, wall, stairs, chest
  m.ram[0x2D] = 1; m.ram[0x48] = 12; m.ram[0x29] = 3; m.ram[0x2A] = 3; // at 10, 10
  m.sram[0x1000 + 10 * 64 + 11] = 2;
  m.sram[0x1000 + 10 * 64 + 12] = 3;
  const chest = map.places(m).find(p => p.name === 'Chest'), w = map.way(m, chest);
  assert.equal(w.steps, chest.steps);
  assert.ok(w.steps >= 3, map.wayWords(w, 'Chest'));
});
test('looking for the game in memory is quick, even when the first sprites are empty', () => {
  const heap = new Uint8Array(4 << 20), base = 0x200000;
  for (let i = 32; i < 256; i++) heap[base + 0x830 + i] = heap[0x300000 + 0x200 + i] = (i * 7) & 0x7F;
  const began = performance.now();
  Nes.connect(heap, base, { bytes: [1, 2, 3], at: 0, size: 0x40000 });
  assert.ok(performance.now() - began < 250, `${performance.now() - began} ms`);
});
// ---- The screens that are pictures: the number puzzle, the order of the team, the map of the world ----
t('back on the map after a picture or a story, the map talks, though the old picture is still in memory', () => {
  assert.equal(look('after-puzzle').screen, 'map');
  assert.equal(look('story-credits').screen, 'map', 'this one is the first step after the bridge');
  for (const [file, screen] of [['story-0', 'story'], ['story-4', 'story'], ['the-end', 'story'], ['puzzle-0', 'puzzle'], ['world-picture', 'world'], ['order-0', 'order']]) {
    assert.equal(look(file).screen, screen);
    const m = memory(file), town = memory('town');
    m.ram.set([0xD9, 0xC0], 0x1FE); m.ram[0x2D] = 0; m.sprites.set(town.sprites); // the same old picture, with the world map running
    assert.equal(ff.read(m).screen, 'map', file + ', outside');
    const inside = { ...town, screen: memory(file).screen };
    assert.equal(ff.read(inside).screen, 'map', file + ', in town');
  }
});
t('scraps left as the story box is wiped are not read', () => {
  const m = memory('story-4');
  for (let r = 5; r < 15; r++) m.screen.fill(0xFF, r * 32 + 5, r * 32 + 21);
  m.screen[7 * 32 + 9] = 0xC2; // a dash
  assert.equal(ff.read(m).text, '');
});
t('closing the order screen does not say that anyone traded', () => {
  const s = look('order-0'), [a, b, c, e] = s.heroes;
  assert.equal(ff.announce(s, { ...s, heroes: [b, a, c, e] }), '', 'the game moves their records as it closes, with the places the same');
});
t('the number puzzle: what is where, and what can slide', () => {
  const s = look('puzzle-0');
  assert.equal(s.screen, 'puzzle');
  assert.deepEqual(s.tiles, [1, 15, 4, 12, 9, 13, 14, 8, 11, 6, 5, 3, 7, 0, 2, 10]);
  assert.match(ff.describe(s), /^Number puzzle\..* 1, row 1, column 1\.$/);
  const to = (at, was = s) => ff.announce(was, { ...was, at });
  assert.equal(to(1), '15, row 1, column 2, slides down.');
  assert.equal(to(4), '9, row 2, column 1.');
  assert.equal(to(15), '10, row 4, column 4, slides left.');
  assert.equal(to(12), '7, row 4, column 1, slides right.');
  assert.equal(ff.puzzleRows(s), 'Row 1: 1, 15, 4, 12. Row 2: 9, 13, 14, 8. Row 3: 11, 6, 5, 3. Row 4: 7, gap, 2, 10.');
});
t('a slide says which way, where you are now and where the gap is', () => {
  const was = { ...look('puzzle-0'), at: 5 };
  const now = { ...was, tiles: [1, 15, 4, 12, 9, 0, 14, 8, 11, 13, 5, 3, 7, 6, 2, 10], at: 13 };
  assert.equal(ff.announce(was, now), 'Slid down. 6, row 4, column 2, slides up. Gap, row 2, column 2.');
});
t('the puzzle says when it is solved, with the gap first or last', () => {
  const was = look('puzzle-0'), one = [...Array(16).keys()], last = [...one.slice(1), 0];
  for (const tiles of [one, last]) assert.match(ff.announce(was, { ...was, tiles, at: 3 }), /^Solved! You win 100 gold\. Press Z\.$/);
  assert.doesNotMatch(ff.announce(was, { ...was, tiles: [...last.slice(0, 13), 15, 14, 0], at: 3 }), /Solved/);
});
t('in the puzzle, L reads the rows, K finds the gap, and Z says when a number is stuck', () => {
  const d = desk('puzzle-0');
  d.tick(4);
  assert.match(d.said.at(-1), /^Number puzzle/);
  assert.ok(d.p.key('l')); assert.match(d.said.at(-1), /^Row 1: 1, 15/);
  assert.ok(d.p.key('k')); assert.equal(d.said.at(-1), 'Gap, row 4, column 2.');
  assert.match(d.p.summary(), /Row 4: 7, gap, 2, 10\. 1, row 1, column 1\.$/);
  assert.equal(d.p.key('z'), false, 'the game gets Z too');
  assert.equal(d.said.at(-1), 'Can\'t slide.');
  d.m.ram[0x62] = 1; d.tick(4);
  const before = d.said.length;
  d.p.key('z');
  assert.equal(d.said.length, before, 'a number that can slide does');
});
test('on the ship, the presses that open the puzzle are counted aloud', () => {
  const run = (vehicle, joy) => {
    const m = { ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: () => new Uint8Array(0x4000) }, said = [];
    m.ram[0x42] = vehicle; m.ram[0x20] = joy;
    const p = Player.create({ ...ff, read: () => ({ screen: 'map', words: '' }) }, map, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => 0 });
    for (let i = 0; i < 3; i++) p.look(m);
    for (let n = 1; n < 60; n += 2) { m.ram[0x25] = n; p.look(m); }
    return said.filter(s => /\d\d of 55|Too many/.test(s));
  };
  assert.deepEqual(run(4, 0xC0).slice(0, 5), ['11 of 55.', '21 of 55.', '31 of 55.', '41 of 55.', '51 of 55.']);
  assert.match(run(4, 0xC0).at(-1), /^Too many\. Press Enter to open the menu, X to close it/);
  assert.equal(run(4, 0xC0).length, 6);
  assert.deepEqual(run(1, 0xC0), [], 'on foot it means nothing');
  assert.deepEqual(run(4, 0x40), [], 'X alone means nothing');
});
t('the order of the team: where you are, who is picked up, and the trade', () => {
  const s = look('order-0');
  assert.deepEqual([s.screen, s.at, s.held], ['order', 0, -1]);
  assert.match(ff.describe(s), /^Order of the team\. 1, AAAA, Fighter\. .*Z picks/);
  assert.match(ff.announce(s, { ...s, at: 1 }), /^2, BBBB, \w+\.$/);
  assert.match(ff.announce(s, { ...s, held: 0 }), /^Picked up AAAA, Fighter\./);
  const held = { ...s, held: 0, at: 1 }, [a, b, c, e] = s.heroes;
  assert.match(ff.announce(held, { ...s, at: 0, heroes: [b, a, c, e], slots: [1, 0, 2, 3] }), /^Traded\. 1, BBBB, .+ 2, AAAA, /);
  assert.equal(ff.announce({ ...s, held: 0, at: 0 }, s), 'Put back.');
  const dead = { ...held, heroes: [a, { ...b, fallen: true }, c, e] };
  assert.match(ff.announce(dead, { ...dead, held: -1 }), /^No trade\. .*can't go first\./);
});
t('the order screen is quiet while the pictures move', () => {
  const m = memory('order-0');
  for (const mode of [1, 3, 4]) { m.ram[0x63] = mode; assert.equal(ff.read(m), null); }
  m.ram[0x63] = 2; m.ram[0x62] = 8;
  assert.equal(ff.read(m).held, 1);
});
t('the picture of the world is known from when it starts to draw', () => {
  assert.equal(look('world-picture-0').screen, 'world');
  assert.equal(look('world-picture').screen, 'world');
  assert.equal(look('overworld').screen, 'map');
});
t('the picture of the world says where you are, and lists every place with its distance', () => {
  const places = [{ id: 'map 0', kind: 'Places', name: 'Coneria', dx: 1, dy: -5, far: 6, steps: 6 }, { id: 'map 1', kind: 'Places', name: 'Pravoka', dx: 58, dy: -12, far: 70, steps: -1 }];
  const d = desk('world-picture', ff, { ...map, everywhere: () => places, nearest: () => ', 5 down and 1 left from Coneria', where: () => ({ map: -1, x: 1, y: 1, size: 256 }) });
  d.tick(4);
  assert.match(d.said[0], /^Map of the world\. You are 5 down and 1 left from Coneria\. Press J/);
  d.p.key('j');
  assert.equal(d.said.at(-1), 'Places. You can get to 1 of them, listed first. Coneria, 5 up and 1 right, 6 steps. 1 of 2.');
  d.p.key('ArrowDown');
  assert.equal(d.said.at(-1), 'Pravoka, 12 up and 58 right, no way there yet. 2 of 2.');
  d.tick(4);
  d.p.key('ArrowUp');
  assert.match(d.said.at(-1), /^Coneria/, 'the list stays open');
  d.p.key('Enter');
  assert.equal(d.held.size, 0, 'nobody walks from a picture');
  d.p.key('j');
  assert.ok(d.p.key('l'));
  assert.match(d.said.at(-1), /^You are 5 down/);
});
test('the desert where the airship can be raised is named and listed, until it is raised', () => {
  const rom = new Uint8Array(0x40000);
  rom.set([6, 0x40, 0xC6, 0x40], 0); // open land, and the desert
  for (let y = 0; y < 256; y++) rom.set([0, 0x82], 0x4000 + y * 2);
  rom.set([0x80, 20, 0x81, 3, 0x80, 233, 0xFF], 0x4200);
  const m = { ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: (bank, a) => rom.subarray(bank * 0x4000 + (a & 0x3FFF)) };
  m.ram[0x27] = 10; m.ram[0x28] = 43; m.ram[0x42] = 1; // at 17, 50
  const deserts = () => map.places(m).filter(p => p.name === 'Desert').map(p => p.steps);
  assert.deepEqual(deserts(), [3], 'the whole desert is one place');
  assert.deepEqual(map.everywhere(m).map(p => [p.name, p.dx]), [['Desert', 3]]);
  const b = map.board(m);
  assert.equal(map.ground(b, 21, 50), 'desert');
  assert.equal(map.ground(b, 19, 50), 'open land');
  m.sram[4] = 1; m.sram[5] = 90; m.sram[6] = 90;
  assert.deepEqual(deserts(), []);
});
test('a teleporter to the same floor says you were moved, ends the walk, and is remembered', () => {
  const cart = new Uint8Array(0x40000), said = [], held = new Set();
  cart[0x2D80 + 3] = 25; // teleporter 3 leads to this same floor, the Castle of Ordeals' second
  cart[0x2D80 + 4] = 26; // and number 4 to the next one
  const m = { ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: (bank, a) => cart.subarray(bank * 0x4000 + (a & 0x3FFF)) };
  [[0, 0], [1, 0], [0x80, 3], [0x80, 4]].forEach((p, t) => m.ram.set(p, 0x400 + t * 2)); // floor, wall, teleporter, stairs
  const at = (x, y) => { m.ram[0x29] = (x - 7) & 63; m.ram[0x2A] = (y - 7) & 63; };
  m.ram[0x2D] = 1; m.ram[0x48] = 25; at(10, 10);
  m.sram[0x1000 + 10 * 64 + 13] = 2; m.sram[0x1000 + 10 * 64 + 5] = 3;
  assert.deepEqual(map.places(m).map(p => p.name), ['Teleporter', 'Stairs to Castle of Ordeals, floor 3']);
  let time = 0;
  const p = Player.create({ ...ff, read: () => ({ screen: 'map', words: '' }) }, map, { say: s => { if (s) said.push(s); }, press: k => held.add(k), release: k => held.delete(k), now: () => time });
  const tick = n => { for (let i = 0; i < n; i++) { time += 50; p.look(m); } };
  tick(4); p.key('j'); p.key('Enter');
  for (const x of [11, 12]) { tick(3); at(x, 10); }
  tick(3); at(13, 10); tick(1); at(40, 30); tick(6); // onto it, and away
  assert.match(said.at(-1), /^Moved to another part of this floor\. Castle of Ordeals, floor 2\./);
  assert.equal(held.size, 0);
  assert.equal(p.walking(), false);
  p.key('j'); while (!/Teleporter/.test(said.at(-1)) && !/End of list/.test(said.at(-1))) p.key('ArrowDown');
  assert.match(said.at(-1), /Teleporter, used, /);
});
test('a teleporter that only takes you past a wall says so too, and a battle or a fade next to one does not', () => {
  const cart = new Uint8Array(0x40000), said = [];
  cart[0x2D80 + 3] = 25;
  const m = { ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: (bank, a) => cart.subarray(bank * 0x4000 + (a & 0x3FFF)) };
  [[0, 0], [1, 0], [0x80, 3]].forEach((p, t) => m.ram.set(p, 0x400 + t * 2)); // floor, wall, teleporter
  const at = (x, y) => { m.ram[0x29] = (x - 7) & 63; m.ram[0x2A] = (y - 7) & 63; };
  m.ram[0x2D] = 1; m.ram[0x48] = 25; at(12, 10);
  m.sram[0x1000 + 10 * 64 + 13] = 2; m.sram[0x1000 + 10 * 64 + 14] = 1;
  let time = 0, dark = false;
  const p = Player.create({ ...ff, read: () => dark ? null : { screen: 'map', words: '' } }, map, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => time });
  const tick = n => { for (let i = 0; i < n; i++) { time += 50; p.look(m); } };
  const fade = () => { dark = true; tick(20); dark = false; tick(6); };
  tick(4); said.length = 0;
  fade(); // beside it, and still there afterwards
  assert.deepEqual(said, []);
  at(13, 10); tick(1); fade(); // on it, and still there
  assert.ok(!said.some(s => /^Moved/.test(s)));
  dark = true; tick(10); at(15, 10); tick(10); dark = false; tick(6); // two squares on, past the wall
  assert.match(said.at(-1), /^Moved to another part of this floor\. Castle of Ordeals, floor 2\./);
  said.length = 0;
  fade();
  assert.deepEqual(said, []);
});
test('every place in the world is listed, the near side of the world first', () => {
  const rom = new Uint8Array(0x40000), plain = 0x4200, towns = 0x4210;
  rom.set([6, 0, 6, 0x80, 7, 0x81, 7, 0], 0); // grass, a town, a cave behind mountains, mountains
  for (let y = 0; y < 256; y++) rom.set([plain & 0xFF, 0x82], 0x4000 + y * 2);
  rom.set([0x80, 0, 0xFF], plain); // 256 of grass
  rom.set([(towns & 0xFF), 0x82], 0x4000 + 50 * 2);
  rom.set([0x80, 20, 1, 1, 0x80, 223, 2, 0x80, 10, 0xFF], towns); // the town at 20 and 21 across, the cave at 245
  rom.set([0, 1], 0x2C40); // both lead to maps 0 and 1
  const m = { ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: (bank, a) => rom.subarray(bank * 0x4000 + (a & 0x3FFF)) };
  m.ram[0x27] = 3; m.ram[0x28] = 43; m.ram[0x42] = 1; // at 10, 50
  const list = map.everywhere(m);
  assert.deepEqual(list.map(p => [p.name, p.dx, p.dy, p.far]), [['Coneria', 10, 0, 10], ['Pravoka', -21, 0, 21]]);
  assert.equal(list[0].steps, 10);
  // The places you can get to come first, so none is missed among the 32.
  m.ram[0x27] = (2 - 7) & 255; // at 2, where the cave nobody can get to is nearer than the town
  assert.deepEqual(map.everywhere(m).map(p => [p.name, p.far, p.steps]), [['Coneria', 18, 18], ['Pravoka', 13, -1]]);
});
t('the menu says which orbs are lit, and nothing when none are', () => {
  const m = memory('menu-main');
  m.ram[0x42] = 1;
  assert.doesNotMatch(ff.describe(ff.read(m)), /orb/i);
  m.sram[0x32] = 1; m.sram[0x35] = 1;
  assert.match(ff.describe(ff.read(m)), /Orbs lit: fire, earth\.$|Orbs lit: earth, fire\.$|Orbs lit: \w+, \w+\.$/);
});
test('F1 tells every key on every screen, Select too', () => {
  for (const where of ['map', 'battle', 'menu', 'gear', 'shop', 'world', 'order', 'puzzle', 'boxes', 'places']) {
    const all = ff.help(where).join(' ');
    for (const key of ['Arrow keys', 'Z ', 'Enter', 'J ', 'K ', 'L ', 'T ', 'E ', 'G ', 'M ', 'Right Shift', 'Minus', 'Equals', 'F7', 'F8', 'Alt F4']) assert.ok(all.includes(key), `${where}: ${key}`);
  }
});
t('any key stops the walk, and the game does not get it', () => {
  const d = desk();
  d.tick(4);
  d.p.key('j'); d.p.key('Enter'); d.tick(2);
  assert.equal(d.held.size, 1);
  assert.ok(d.p.key('x'));
  assert.equal(d.held.size, 0);
  assert.equal(d.said.at(-1), 'Stopped.');
});

// ---- Found by the second AI's check of every screen, January 1st ----
// A player on recorded memory, with the time and the speech in hand.
function listener(m) {
  const said = [];
  let time = 0;
  const p = Player.create(ff, map, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => time });
  return { p, said, look: (x = m, n = 14) => { for (let i = 0; i < n; i++) { time += 50; p.look(x); } return said.splice(0).join(' '); } };
}
t('a battle still talks when several heroes have something else where HP was', () => {
  const m = memory('battle-26341');
  for (const r of [7, 13, 19]) m.screen.set(tiles('DARK'), r * 32 + 26);
  assert.equal((ff.read(m) || {}).screen, 'battle');
});
t('battle spells above level one have their own names', () => {
  const m = memory('battle-magic'), had = ff.read(m), who = had.choice.who;
  assert.equal(had.choice.menu, 'magic');
  name(0xA, 0xB700, 0xB0 + 8, 'ICE');
  // The hand is on the first line. In a battle the game numbers spells from 1 to 64, so the first of level 5 is 33.
  name(0xA, 0xB700, 0xB0 + 32, 'FIR3');
  const at = m.sprites[0] === 0xA6 ? 4 : 0;
  m.sram[0xAF8] = 1;
  m.sram[0x300 + who * 0x40 + at * 4] = 33;
  m.sprites[3] = m.sprites[3] - 0; // column one
  assert.match(ff.read(m).choice.text, /^Fire 3, level 5/);
});
t('on the ship the map still talks with the bridge or the canal in view', () => {
  for (const more of [1, 2]) {
    const m = memory('ship'), ship = m.sprites.slice(0, 16);
    for (let i = 0; i < more; i++) m.sprites.set([0x30, 8, 3, 0x20, 0x38, 9, 3, 0x20, 0x30, 10, 3, 0x28, 0x38, 11, 3, 0x28], i * 16);
    m.sprites.set(ship, more * 16);
    assert.deepEqual(ff.read(m), { screen: 'map', words: '' });
  }
});
t('being on the ship does not make other screens the map', () => {
  for (const f of fs.readdirSync(DIR).map(n => n.replace('.json', ''))) {
    const m = memory(f), was = ff.read(m);
    if (was && was.screen === 'map') continue;
    m.ram[0x42] = 4;
    assert.deepEqual(ff.read(m), was, f);
  }
});
test('the places to use the rod and the lute are listed, with what to do there', () => {
  const m = { ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: () => new Uint8Array(0x4000) };
  [[0, 0], [1, 0], [0x14, 0], [0x16, 0]].forEach((p, i) => m.ram.set(p, 0x400 + i * 2)); // floor, wall, rod, lute
  m.ram[0x2D] = 1; m.ram[0x48] = 30; m.ram[0x29] = 3; m.ram[0x2A] = 3; // at 10, 10
  m.sram[0x1000 + 10 * 64 + 13] = 2; m.sram[0x1000 + 10 * 64 + 5] = 3;
  m.sram[0x216] = m.sram[0x217] = 1; // neither has been used
  const things = () => map.places(m).map(p => [p.name, p.tip]);
  assert.deepEqual(things(), [['Place to use the rod', 'You need the rod.'], ['Place to use the lute', 'You need the lute.']]);
  m.sram[0x2A] = m.sram[0x21] = 1;
  assert.deepEqual(things().map(x => x[1]), ['Press Enter for the menu, choose Item, and use the rod.', 'Press Enter for the menu, choose Item, and use the lute.']);
  m.sram[0x216] = m.sram[0x217] = 0;
  assert.deepEqual(things(), []);
});
t('dropping asks first, and says what would be dropped', () => {
  const m = memory('gear-drop'), list = memory('gear-drop');
  name(0xA, 0xB700, 0x1C + (m.ram[0x300 + m.ram[0x62]] & 0x7F) - 1, 'Rapier');
  for (const x of [list]) { const i = [...x.ram].findIndex((v, n) => n >= 0x1D0 && v === 0xF1 && x.ram[n + 1] === 0xBB); x.ram[i] = 0xC6; } // one step before
  const was = ff.read(list), now = ff.read(m);
  assert.equal(was.sure, undefined);
  assert.equal(ff.announce(was, now), 'Drop Rapier? Z drops it, X cancels.');
  m.sprites.fill(0xF8);
  assert.deepEqual(ff.read(m), now, 'the same with the flickering hand gone');
  assert.match(ff.describe(now), /Z drops it, X cancels/);
});
t('trading says what is held, and only the other hand is the choice', () => {
  const m = memory('gear-trade'), now = ff.read(m);
  assert.equal(now.held, 1, 'the second place, counted from 0');
  assert.equal(now.slot, 1);
  const first = { ...now, item: 'Rapier', held: -1, slot: 2 };
  assert.equal(ff.announce(first, { ...first, held: 1 }), 'Picked up Rapier. Choose what to trade it with, and press Z.');
  m.sprites.fill(0xF8);
  assert.deepEqual(ff.read(m), now);
});
t('a potion or a Cure says who is better, and how to go on', () => {
  for (const f of ['heal-result', 'cure-result']) {
    const after = memory(f), { said, look } = listener();
    const before = { ...memory('item-who'), sram: memory(f).sram };
    before.sram[0x10A] -= 30;
    look(before);
    assert.match(look(after, 20), /^AAAA, Fighter, \d+ of 999 HP\. Press Z\.$/, f);
    assert.equal(said.length, 0);
  }
});
t('F7 reads the battle message that is on the screen', () => {
  const { p, look } = listener(), m = memory('battle-message');
  look(m);
  const words = ff.battleNews({ boxes: {} }, { ...ff.read(m), first: ff.read(m).enemies });
  assert.ok(words.length > 5);
  assert.ok(p.summary().includes(words), p.summary());
});
t('the first menu going off the screen is not a new Respond Rate', () => {
  const s = { screen: 'title', item: 'Continue', rate: '1' };
  for (const gone of ['', ' ', undefined]) assert.equal(ff.announce(s, { ...s, rate: gone }), '');
  assert.equal(ff.announce({ ...s, rate: '' }, s), '', 'and coming back is not one either');
  assert.equal(ff.announce(s, { ...s, rate: '2' }), 'Respond Rate 2', 'a real change is still said');
});
t('the two fastest Respond Rates come with a warning', () => {
  const s = { screen: 'title', item: 'New Game', rate: '6' };
  assert.equal(ff.announce(s, { ...s, rate: '5' }), 'Respond Rate 5');
  assert.equal(ff.announce(s, { ...s, rate: '7' }), 'Respond Rate 7. Too fast to read every battle message.');
});
t('an orb that lights up is announced once', () => {
  const m = memory('gurgu'), { look } = listener();
  look(m);
  m.sram[0x35] = 1;
  assert.equal(look(m), 'The earth orb is lit!');
  assert.equal(look(m), '');
  const { look: fresh } = listener();
  assert.doesNotMatch(fresh(m), /orb/, 'not for one that was lit before');
});
test('stepping onto ground that hurts is said once, until you are off it', () => {
  const m = { ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: () => new Uint8Array(0x4000) }, said = [];
  [[0, 0], [1, 0], [0x0C, 0]].forEach((p, i) => m.ram.set(p, 0x400 + i * 2));
  m.ram[0x2D] = 1; m.ram[0x48] = 30;
  for (const x of [12, 13, 14]) m.sram[0x1000 + 10 * 64 + x] = 2;
  let time = 0;
  const p = Player.create({ ...ff, read: () => ({ screen: 'map', words: '' }) }, map, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => time });
  const at = x => { m.ram[0x29] = x - 7; m.ram[0x2A] = 3; m.ram[0x33] = 0; for (let i = 0; i < 4; i++) { time += 50; p.look(m); } return said.splice(0).join(' '); };
  at(11);
  assert.match(at(12), /This ground hurts/);
  assert.doesNotMatch(at(13), /hurts/);
});
t('back on the map after a battle, anybody who needs help is named', () => {
  const m = memory('gurgu'), { look } = listener();
  look(memory('battle-26341'));
  m.sram[0x101] = 3; m.sram[0x141] = 1;
  assert.match(look(m), /AAAA, Fighter is poisoned, and loses HP with every step\. BBBB, .+ is dead\./);
  m.sram[0x101] = 0;
  look(m); // cured on the way
  look(memory('battle-26341'));
  m.sram[0x101] = 3;
  assert.match(look(m), /AAAA, Fighter is poisoned/, 'again');
});
test('on the picture of the world, a place only the airship reaches says so', () => {
  const rom = new Uint8Array(0x40000);
  rom.set([6, 0x40, 6, 0x81, 15, 0], 0); // open land, a place, and mountains
  const line = (at, runs) => rom.set([...runs, 0xFF], at);
  for (let y = 0; y < 256; y++) rom.set([0, 0x82], 0x4000 + y * 2);
  line(0x4200, [0x80, 20, 0x02, 0x80, 19, 0x02, 0x80, 0]);
  rom.set([0, 0x83], 0x4000 + 50 * 2);
  line(0x4300, [0x80, 20, 0x02, 0x80, 9, 0x01, 0x80, 9, 0x02, 0x80, 0]);
  const m = { ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: (bank, a) => rom.subarray(bank * 0x4000 + (a & 0x3FFF)) };
  m.ram[0x27] = 3; m.ram[0x28] = 43; m.ram[0x42] = 1;
  const said = [];
  let time = 0;
  const p = Player.create({ ...ff, read: () => ({ screen: 'world' }) }, map, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => time });
  const list = () => { for (let i = 0; i < 6; i++) { time += 50; p.look(m); } p.key('j'); const s = said.at(-1); p.key('j'); return s; };
  assert.match(list(), /no way there yet/);
  m.sram[4] = 1; m.sram[5] = 10; m.sram[6] = 50;
  assert.match(list(), /you need to fly/);
  m.ram[0x42] = 8;
  assert.match(list(), /\d+ steps by air, then \d+ on foot/);
});
test('the caravan is gone once the fairy is out of the bottle', () => {
  const rom = new Uint8Array(0x40000);
  rom.set([6, 0x40, 0x86, 0], 0);
  for (let y = 0; y < 256; y++) rom.set([0, 0x82], 0x4000 + y * 2);
  rom.set([0x80, 20, 0x01, 0x80, 235, 0xFF], 0x4200);
  const m = { ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: (bank, a) => rom.subarray(bank * 0x4000 + (a & 0x3FFF)) };
  m.ram[0x27] = 10; m.ram[0x28] = 43; m.ram[0x42] = 1;
  const names = () => [...map.places(m), ...map.everywhere(m)].map(p => p.name);
  assert.deepEqual(names(), ['Caravan', 'Caravan']);
  m.sram[0x213] = 1;
  assert.deepEqual(names(), []);
});
t('the ship puzzle: a missed 55 is said at once, with keys that work', () => {
  const m = memory('ship'), { look } = listener();
  m.ram[0x25] = 54; m.ram[0x20] = 0xC0;
  look(m);
  m.ram[0x25] = 56;
  assert.equal(look(m), 'Too many. Press Enter to open the menu, X to close it, and start again.');
  m.ram[0x25] = 58;
  assert.equal(look(m), '');
});
t('on the order screen, X puts somebody back whoever they are, and the dead and the stone are told apart', () => {
  const m = memory('order-0'), s = ff.read(m), down = { ...s, heroes: s.heroes.map((h, i) => ({ ...h, fallen: i === 2 ? 'dead' : '' })), held: 2, at: 0 };
  const back = { ...down, held: -1, at: 2 };
  assert.match(ff.announce(down, back, '', 'z'), /^No trade\./);
  assert.equal(ff.announce(down, back, '', 'x'), 'Put back.');
  m.ram[0x308] = 2; m.sram[0x101 + (m.ram[0x309] >> 6) * 0x40] = 2;
  assert.equal(ff.read(m).heroes[1].fallen, 'turned to stone');
});
t('F7 on the finished puzzle says you have won', () => {
  const { p, look } = listener(), m = memory('puzzle-solved');
  look(m);
  assert.match(p.summary(), /Solved! You win 100 gold\. Press Z\.$/);
});
t('a box with only a dash left in it is not read', () => {
  const m = memory('menu-main');
  m.screen.fill(0xFF); m.sprites.fill(0xF8);
  m.screen.set([0xF7, 0xF8, 0xF8, 0xF8, 0xF9], 4 * 32 + 4);
  m.screen.set([0xFA, 0xC2, 0xC0, 0xFF, 0xFB], 5 * 32 + 4);
  m.screen.set([0xFC, 0xFD, 0xFD, 0xFD, 0xFE], 6 * 32 + 4);
  assert.equal(ff.read(m), null);
});

// ---- F1 is a list, January 1st ----
t('F1 opens a list, and what you can do here comes first', () => {
  for (const [f, first] of [['town', /^Help for walking around\. J lists/], ['battle-round', /^Help for battles\. Arrow keys/], ['menu-main', /^Help for the menu\. /], ['weapons', /^Help for weapons and armor\. /],
    ['shop-weapon-list', /^Help for shops\. /], ['puzzle-0', /^Help for the number puzzle\. /], ['world-picture', /^Help for the map of the world\. /], ['order-0', /^Help for changing the order of the team\. /],
    ['items', /^Help for this screen\. /]]) {
    const { p, said, look } = listener();
    look(memory(f));
    p.help();
    assert.match(said.at(-1), first, f);
    assert.match(said.at(-1), / 1 of \d+\.$/, f);
  }
});
t('moving through the help, one key at a time, and closing it', () => {
  const { p, said, look } = listener();
  look(memory('town'));
  p.help();
  const many = +said.at(-1).match(/of (\d+)\.$/)[1], all = [said.at(-1)];
  for (let i = 1; i < many; i++) { assert.equal(p.key('ArrowDown'), true); all.push(said.at(-1)); }
  assert.equal(new Set(all).size, many);
  assert.ok(all.every(l => l.length < 220), 'each is short: ' + all.find(l => l.length >= 220));
  p.key('ArrowDown');
  assert.match(said.at(-1), /^End of list\. /);
  p.key('Home');
  assert.match(said.at(-1), / 1 of /);
  p.key('ArrowUp');
  assert.match(said.at(-1), /^Top of list\. /);
  assert.equal(p.key('z'), true, 'the game gets nothing while help is open');
  assert.equal(p.key('x'), true);
  assert.equal(said.at(-1), 'Help closed.');
  assert.equal(p.key('z'), false, 'and then it does again');
  p.help(); p.help();
  assert.equal(said.at(-1), 'Help closed.');
});
t('help over the list of places is about the list, and the list is still there afterward', () => {
  const { p, said, look } = listener();
  look(memory('town'));
  p.key('j');
  const line = said.at(-1).replace('Places. ', '');
  p.help();
  assert.match(said.at(-1), /^Help for the list of places\. /);
  p.key('Escape');
  p.key('ArrowDown'); p.key('ArrowUp');
  assert.equal(said.at(-1), line);
});
t('the ship has its own help, and a place to sail is not told to walk', () => {
  const { p, said, look } = listener(), all = [];
  look(memory('ship'));
  p.help();
  for (let i = 0; i < 9; i++) { all.push(said.at(-1)); p.key('ArrowDown'); }
  assert.ok(all.some(l => /55 times/.test(l)));
});
t('help starts with who or what is right in front of you, or the words on the screen', () => {
  const first = m => { const { p, said, look } = listener(); look(m); p.help(); return said.at(-1); };
  assert.match(first(memory('chest-before')), /^Help for walking around\. Z opens the chest in front of you\. 1 of /);
  assert.match(first(memory('dialogue')), /^Help for walking around\. Z closes the words on the screen\. 1 of /);
  const m = memory('dialogue'); // the same, with the words closed
  m.ram[0x1B] = 8;
  assert.match(first(m), /^Help for walking around\. Z talks to a \w+, in front of you\. 1 of /);
  assert.match(first(memory('overworld')), /^Help for walking around\. J lists/);
});
t('what an item did is heard even when the item is gone and the hand moves', () => {
  const was = look('bottle-before'), now = look('bottle-open');
  assert.match(was.choice, /^Bottle/);
  assert.match(ff.announce(was, now), /fairy.* Lute\.$/is);
  assert.equal(ff.announce(now, { ...now, choice: 'Crown' }), 'Crown.', 'and only once');
});
t('a flash that shakes the map is not a teleporter', () => {
  const m = memory('gurgu'), { look } = listener();
  look(m);
  const x = m.ram[0x29];
  m.ram[0x29] = (x + 14) & 63;
  assert.equal(look(m), '');
  m.ram[0x29] = x;
  assert.equal(look(m), '');
});
t('new classes are announced, and only when they change', () => {
  const m = memory('gurgu'), { look } = listener();
  look(m);
  for (let i = 0; i < 4; i++) m.sram[0x100 + i * 0x40] = [6, 7, 10, 11][i];
  const names = [0, 1, 2, 3].map(i => ff.team(m)[i].name);
  assert.equal(look(m), `${names[0]} is now a Knight. ${names[1]} is now a Ninja. ${names[2]} is now a White Wizard. ${names[3]} is now a Black Wizard.`);
  assert.equal(look(m), '');
  const map2 = memory('gurgu'); // changing places is not a change of class
  const one = map2.sram.slice(0x100, 0x140), two = map2.sram.slice(0x140, 0x180), { look: again } = listener();
  again(map2);
  map2.sram.set(two, 0x100); map2.sram.set(one, 0x140);
  assert.equal(again(map2), '');
});
t("what's new is a list like the help, and the two take each other's place", () => {
  const d = desk();
  d.tick(4);
  d.p.news(['Version 2. First.', 'Second.']);
  assert.equal(d.said.at(-1), 'Version 2. First. 1 of 2.');
  assert.ok(d.p.key('ArrowDown'));
  assert.equal(d.said.at(-1), 'Second. 2 of 2.');
  d.p.key('ArrowDown');
  assert.equal(d.said.at(-1), 'End of list. Second. 2 of 2.');
  d.p.help();
  assert.match(d.said.at(-1), /^Help for/);
  d.p.news(['Version 2. First.']);
  assert.equal(d.said.at(-1), 'Version 2. First. 1 of 1.');
  d.p.news(['Version 2. First.']);
  assert.equal(d.said.at(-1), "What's new closed.");
  d.p.help(); d.p.help();
  assert.equal(d.said.at(-1), 'Help closed.');
});

// ---- Found while playing ----

// The game's own rule for this screen: any arrow adds one to the class, once for each press, and 5 goes back to 0.
function choosing(start = 3) {
  const names = ['Fighter', 'Thief', 'Black Belt', 'Red Mage', 'White Mage', 'Black Mage'], held = new Set(), said = [];
  let at = start, time = 0, prev = 0;
  const pressed = [];
  const p = Player.create({ ...ff, read: () => ({ screen: 'party', slot: 0, classes: [names[at], 'Thief', 'Thief', 'Thief'] }) }, map,
    { say: s => { if (s) said.push(s); }, press: k => { held.add(k); pressed.push(k); }, release: k => held.delete(k), now: () => time });
  const game = () => { const now = held.size; if (now !== prev) { prev = now; if (now) at = (at + 1) % 6; } };
  const tick = (n = 1) => { for (let i = 0; i < n; i++) { time += 50; game(); p.look({ ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000) }); } };
  tick(4);
  return { p, said, tick, pressed, held, at: () => names[at] };
}
test('Up and Left go back one class, and only the class it ends on is spoken', () => {
  for (const key of ['ArrowUp', 'ArrowLeft']) {
    const c = choosing(3);
    c.said.length = 0;
    assert.ok(c.p.key(key), 'the game does not get it');
    c.p.key(key, false, true); // held down
    c.tick(20);
    assert.equal(c.at(), 'Black Belt');
    assert.deepEqual(c.said, ['Black Belt']);
    assert.equal(c.held.size, 0);
  }
  const first = choosing(0);
  first.p.key('ArrowUp'); first.tick(20);
  assert.equal(first.at(), 'Black Mage', 'back from the first goes to the last');
});
test('Down and Right are left to the game', () => {
  const c = choosing(3);
  assert.ok(!c.p.key('ArrowDown'));
  assert.ok(!c.p.key('ArrowRight'));
  c.tick(20);
  assert.deepEqual(c.pressed, []);
});
test('quick presses while it is going back are counted, and Z waits for it', () => {
  const c = choosing(5);
  c.said.length = 0;
  c.p.key('ArrowUp'); c.tick(2); c.p.key('ArrowUp'); c.tick(1); c.p.key('ArrowUp'); c.tick(20);
  assert.equal(c.at(), 'Black Belt');
  assert.deepEqual(c.said, ['Black Belt']);
  c.p.key('ArrowUp'); c.tick(1); assert.ok(c.p.key('ArrowDown')); c.tick(20);
  assert.equal(c.at(), 'Black Belt', 'up, then down');
  c.pressed.length = 0;
  c.p.key('ArrowUp'); c.tick(1); assert.ok(c.p.key('z')); assert.ok(!c.pressed.includes('z')); c.tick(20);
  assert.equal(c.pressed.at(-1), 'z');
  assert.equal(c.held.size, 0);
});
test('I tells about the class you are on', () => {
  const c = choosing(4);
  assert.match(c.said[0], /I tells about it/);
  assert.ok(c.p.key('i'));
  assert.match(c.said.at(-1), /^White Mage\. .*heal/i);
  for (const name of ['Fighter', 'Thief', 'Black Belt', 'Red Mage', 'White Mage', 'Black Mage']) assert.ok(ff.about(name).length > 80, name);
});
test('the class facts are the ones in the game', () => { // starting HP, read from the cartridge at bank 0 $B040 on January 1st 2027
  const hp = { 'Fighter': 35, 'Thief': 30, 'Black Belt': 33, 'Red Mage': 30, 'White Mage': 28, 'Black Mage': 25 };
  for (const name in hp) assert.match(ff.about(name), new RegExp(`\\b${hp[name]} HP\\b`), name);
});
test('ground that hurts is told once on a floor, and again only after a while', () => {
  const cart = new Uint8Array(0x40000), said = [];
  const m = { ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: (bank, a) => cart.subarray(bank * 0x4000 + (a & 0x3FFF)) };
  [[0, 0], [0x0C, 0]].forEach((p, t) => m.ram.set(p, 0x400 + t * 2)); // floor, lava
  for (let x = 11; x < 60; x += 2) m.sram[0x1000 + 10 * 64 + x] = 1;
  const at = x => { m.ram[0x29] = (x - 7) & 63; m.ram[0x2A] = 3; };
  m.ram[0x2D] = 1; m.ram[0x48] = 33; at(10);
  let time = 0;
  const p = Player.create({ ...ff, read: () => ({ screen: 'map', words: '' }) }, map, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => time });
  const tick = n => { for (let i = 0; i < n; i++) { time += 50; p.look(m); } }, told = () => said.filter(s => /This ground hurts/.test(s)).length;
  tick(4);
  for (let x = 11; x < 21; x++) { at(x); tick(3); }
  assert.equal(told(), 1);
  tick(900); at(21); tick(3);
  assert.equal(told(), 2);
});

test('the elf who takes the herb can be told from the other elves', () => {
  const m = { ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: () => new Uint8Array(0x4000) };
  m.ram[0x2D] = 1; m.ram[0x29] = 3; m.ram[0x2A] = 3;
  m.sram.set([5, 0, 12, 10], 0xF00);
  assert.ok(map.places(m).some(p => p.name === 'The elf doctor'), map.places(m).map(p => p.name).join());
});
test('the finished team waits for Z and says so, but a hand that is only being drawn does not', () => {
  const classes = ['Fighter', 'Thief', 'Black Belt', 'Red Mage'], said = [];
  let time = 0, now = { screen: 'name', letter: 'a', name: 'Dave' };
  const p = Player.create({ ...ff, read: () => now }, map, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => time });
  const tick = n => { for (let i = 0; i < n; i++) { time += 50; p.look({ ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000) }); } };
  tick(4); said.length = 0;
  const ready = { screen: 'ready', classes, names: ['Anna', 'Bert', 'Cleo', 'Dave'] };
  now = ready; tick(3); now = { screen: 'party', slot: 3, classes }; tick(4);
  assert.ok(!said.some(s => /team is ready/.test(s)), 'a moment without a hand');
  now = ready; tick(15);
  assert.match(said.at(-1), /^Your team is ready\. Anna the Fighter/);
  tick(200);
  assert.ok(!said.some(s => /talk yet/.test(s)));
  assert.match(p.summary(), /Press Z to start the game/);
  const before = said.length;
  now = { screen: 'boxes', boxes: ['Fighter Anna', 'Thief Bert'], choice: '' }; tick(20); // the old picture, while the world loads
  assert.equal(said.length, before);
});
// The game ends every visit to an inn with "Hold Reset while you turn Power off!!", even after a No. It sounds as if it has saved.
t('the inn says whether the game is saved', () => {
  const stay = look('inn-stay'), m = memory('inn-leave');
  assert.equal(stay.message, 'Your game is saved, and HP and magic are restored. Press Z.');
  const ill = memory('inn-stay');
  ill.sram[0x101] = 3; ill.sram[0x141] = 1;
  assert.match(ff.read(ill).message, /restored\. AAAA.* is still poisoned\. .+ is still dead\. Press Z\.$/);
  assert.equal(ff.read(m).message, 'Your game is saved. Press Z to leave the inn.');
  m.ram[0x27] ^= 1; // the same team, at another town's inn
  assert.match(ff.read(m).message, /^Your game is not saved\./);
  m.ram[0x27] ^= 1;
  m.sram[0x1C] ^= 1; // one piece of gold more or less since then
  assert.equal(ff.read(m).message, 'Your game is not saved. To save, come back in and choose Yes twice. Press Z to leave the inn.');
  // Without 30 gold an inn doesn't save. Yes twice doesn't help without the gold.
  m.ram.set([30, 0], 0x300);
  m.sram.set([29, 0, 0], 0x1C);
  assert.equal(ff.read(m).message, 'Your game is not saved. A night here costs 30 gold and you have 29. Battles outside pay gold. Press Z to leave the inn.');
  m.sram.set([30, 0, 0], 0x1C);
  assert.match(ff.read(m).message, /choose Yes twice/, 'exactly enough is enough');
  // Without the gold the game says only this, and then you are out of the door (heard live).
  m.sram.set([12, 0, 0], 0x1C);
  assert.equal(ff.innWords(m, 'You can\'t afford that.', 'Inn'), 'You can\'t afford that. Your game is not saved. A night here costs 30 gold and you have 12. Battles outside pay gold. Press Z to leave the inn.');
  assert.equal(ff.innWords(m, 'You can\'t afford that.', 'Clinic'), 'You can\'t afford that.');
});
test('things to look at have names', () => {
  const names = { 0xE6: 'Fountain', 0xEF: 'Well', 0xEE: 'Tomb', 0xDB: 'Tomb with a name', 0xB3: 'Sample', 0xF8: 'Inscription', 0xF9: 'Window', 0x77: 'Something to look at' };
  for (const n in names) {
    const m = { ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: () => new Uint8Array(0x4000) };
    m.ram[0x2D] = 1; m.ram[0x29] = m.ram[0x2A] = 3; // standing at 10, 10
    m.ram.set([1, +n], 0x402);
    m.sram[0x1000 + 8 * 64 + 10] = 1;
    assert.deepEqual(map.places(m).filter(p => p.kind === 'Things').map(p => p.name), [names[n]]);
  }
});

// ---- I in a shop: what the chart in the game's box told players ----
// Tables like the cartridge's, with made-up numbers. A bit that is set means that class can't.
const put = (bank, at, ...bytes) => cart.set(bytes, bank * 0x4000 + (at & 0x3FFF));
put(0xE, 0xBF50 + 2 * 2, 0x00, 0x04); // weapon 2: everybody but the Thief
put(0xC, 0x8000 + 2 * 8, 3, 7);
put(0xE, 0xBF50 + 1 * 2, 0xDF, 0x0F); // weapon 1: only a Knight
put(0xE, 0xBFA0 + 1 * 2, 0xFF, 0x07); // armor 1: only a Fighter
put(0xC, 0x8140 + 1 * 4, 8, 4);
for (let c = 0; c < 12; c++) { put(0xE, 0xAD00 + c * 2, 0x18 + c * 8, 0xAD); put(0xE, 0xAD18 + c * 8, c === 4 ? 0x0F : 0xFF); }
put(0xC, 0x81E0 + 3, 16); put(0xC, 0x81E0 + 8 + 3, 1);
const onWeapon = () => ({ ...memory('shop-weapon-list'), sprites: memory('shop-item-list').sprites }); // recorded a moment before the hand came
function buyers(...classes) {
  const m = onWeapon();
  ['Anna', 'Bert', 'Cleo', 'Dave'].forEach((n, i) => m.sram.set([classes[i], 0, ...tiles(n)], 0x100 + i * 0x40));
  return m;
}
t('I tells who on the team can use a weapon, and its numbers', () => {
  assert.equal(ff.read(onWeapon()).item, 0x1E);
  assert.match(ff.aboutGoods(buyers(0, 1, 2, 4), 0x1E), /Anna, Cleo and Dave can use it\. Damage 7\. Hit chance plus 3 percent\.$/);
  assert.match(ff.aboutGoods(buyers(0, 0, 0, 0), 0x1E), /Everybody on your team can use it\./);
  assert.match(ff.aboutGoods(buyers(0, 1, 2, 4), 0x1D), /Nobody on your team can use it yet\. Anna can after a class change, later in the game\./);
  assert.match(ff.aboutGoods(buyers(1, 1, 2, 4), 0x1D), /Nobody on your team can use it\. /);
});
t('I tells about armor, spells and things from the item shop', () => {
  assert.match(ff.aboutGoods(buyers(0, 1, 2, 4), 0x45), /Anna can wear it\. Takes 4 off each hit\. Dodging minus 8 percent\.$/);
  assert.match(ff.aboutGoods(buyers(0, 1, 2, 4), 0xB0), /Heals a little, one person\. Dave can learn it\.$/);
  assert.match(ff.aboutGoods(buyers(0, 1, 2, 4), 0xB1), /Hurts the undead, all enemies\./);
  assert.match(ff.aboutGoods(buyers(0, 1, 2, 4), 0xB4), /Fire damage/); // the name of that spell is Fire too
  assert.equal(look('shop-item-list').item, 0x19);
  assert.match(ff.aboutGoods(memory('shop-item-list'), 0x19), /HP/);
});
t('I works on the goods and on Yes and No, and says what to do anywhere else in a shop', () => {
  assert.equal(look('shop-weapon-who').item, 0x1D);
  assert.equal(look('shop-weapon-hello').item, 0);
  assert.equal(look('shop-magic-after').item, 0xB0);
  const before = memory('shop-magic-hello');
  before.ram[0x30C] = 0xB0;
  assert.equal(ff.read(before).item, 0, 'somebody is being chosen, and the spell is the last one');
  const said = [], m = onWeapon();
  let time = 0;
  const p = Player.create(ff, map, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => time });
  const see = x => { for (let i = 0; i < 20; i++) { time += 50; p.look(x); } };
  see(memory('shop-weapon-hello'));
  assert.ok(p.key('i'));
  assert.equal(said.at(-1), 'Press I on something for sale to hear about it.');
  see(m);
  assert.match(said.at(-1), /I tells about it\.$/, 'said when the list opens');
  assert.ok(p.key('i'));
  assert.match(said.at(-1), /Damage 7/);
});
t('out on the world map you hear which place you are at', () => {
  const d = desk('overworld', ff, { ...map, nearest: () => ', at Coneria' }), town = desk('town', ff, { ...map, nearest: () => ', at Coneria' });
  d.tick(4); town.tick(4);
  assert.match(d.said[0], /^The world map, at Coneria\./);
  assert.match(town.said[0], /^Coneria\. Press J/, 'not inside');
});
t('a trade and a drop say what happened', () => {
  const m = memory('gear-trade'), held = { ...ff.read(m), item: 'Rapier' }, done = { ...held, held: -1, item: 'Small knife' };
  assert.equal(ff.announce(held, { ...done, all: 'changed' }), 'Traded. Small knife.');
  assert.equal(ff.announce(held, done), 'Put back. Small knife.');
  const sure = { ...ff.read(memory('gear-drop')), item: 'Rapier' }, { sure: gone, ...list } = sure;
  assert.equal(ff.announce(sure, { ...list, item: 'Empty', all: 'changed' }), 'Dropped Rapier.');
  assert.match(ff.announce(sure, list), /^Rapier/);
  m.ram[0x30F] ^= 1;
  assert.notEqual(ff.read(m).all, held.all, 'every place is compared');
});
t('the people who can get a potion are side by side, and you hear that once', () => {
  const list = look('items'), who = look('item-who');
  assert.match(ff.announce(list, who), /AAAA, 35 of 35 HP\. Left and right choose somebody\.$/);
  assert.equal(ff.announce(who, { ...who, choice: 'BBBB, 9 of 30 HP' }), 'BBBB, 9 of 30 HP.');
  assert.ok(!/Left and right/.test(ff.announce(who, list)));
});

// ---- From the second check ----
t('the weapon screen talks however deep in a dungeon it is', () => {
  const m = memory('gear-trade'), now = ff.read(m), i = [...m.ram].findIndex((v, n) => n >= 0x1C4 && v === 0x0A && m.ram[n + 1] === 0xBB);
  assert.ok(i > 0 && now);
  const live = m.ram.slice(i - 8, 0x1FC), deep = memory('gear-trade'), flights = 25; // every pair of stairs leaves seven bytes on the stack
  deep.ram.fill(0, 0x100, 0x1FC);
  for (let n = 1; n <= flights; n++) deep.ram.set([0x90, 0xC9, 9, 8, 1, 20, 30], 0x1FC - n * 7);
  deep.ram.set(live, 0x1FC - flights * 7 - live.length);
  assert.deepEqual(ff.read(deep), now);
});
t('a price that has been answered is not asked again', () => {
  const ask = ff.read(memory('sell-ask')), done = ff.read(memory('sell-done'));
  assert.match(ff.describe(ask), /275 Gold OK\? Yes\./, 'while it is open, the question is read');
  assert.equal(ff.describe(done), `${done.shop}. Buy. You have ${done.gold} gold.`); // the game leaves the old question up beside Buy, Sell and Exit
  assert.equal(ff.announce(ask, done), `${done.gold} gold left. Buy.`);
});
t('I tells about a weapon or armor somebody already has', () => {
  const said = [], m = memory('weapons-equip');
  let time = 0;
  const p = Player.create(ff, map, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => time });
  const see = x => { for (let i = 0; i < 20; i++) { time += 50; p.look(x); } }, here = x => 0x300 + (x.ram[0x62] & 15);
  see(memory('weapons'));
  assert.ok(p.key('i'));
  assert.equal(said.at(-1), 'Press Z first, and then I on anything in the list.', 'still on Equip, Trade and Drop');
  see(m);
  assert.ok(p.key('i'));
  assert.equal(said.at(-1), ff.aboutGoods(m, 0x1C + (m.ram[here(m)] & 0x7F) - 1));
  assert.match(said.at(-1), /Damage \d+\./);
  const none = { ...m, ram: m.ram.slice() };
  none.ram[here(m)] = 0;
  see(none);
  assert.ok(p.key('i'));
  assert.equal(said.at(-1), 'Empty. There is nothing here to tell about.');
  const armor = memory('armor-equip');
  armor.ram[here(armor)] = 2;
  see(armor);
  assert.ok(p.key('i'));
  assert.match(said.at(-1), /Takes \d+ off each hit\./, 'armor has numbers of its own');
});
t('I says nothing about goods while the shop asks whose things to sell', () => {
  const m = memory('shop-weapon-sure'), read = text => { const s = { ...m, screen: m.screen.slice() }; for (let r = 5; r < 15; r++) s.screen.fill(0xFF, r * 32 + 2, r * 32 + 9); s.screen.set(tiles(text), 5 * 32 + 2); return ff.read(s); };
  assert.equal(read('take it').item, 0x1D);
  assert.equal(read('Whose').item, 0);
});
t('spells that only work outside of a battle say so, and a broken one promises nothing', () => {
  for (const n of [33, 40, 56]) assert.match(ff.aboutGoods(buyers(0, 1, 2, 4), 0xB0 + n), /outside of battle/);
  for (const n of [6, 23]) assert.match(ff.aboutGoods(buyers(0, 1, 2, 4), 0xB0 + n), /Meant to make/);
});
t('a key that closed a list does not reach the game while it is held', () => {
  const d = desk();
  d.tick(4);
  for (const [open, close] of [['j', 'x'], ['F1', 'Enter']]) {
    if (open === 'j') d.p.key('j'); else d.p.help();
    assert.equal(d.p.key(close, false, false), true);
    assert.equal(d.p.key(close, false, true), true, close + ' held');
    assert.equal(d.p.key(close, false, false), false, close + ' pressed again is for the game');
  }
  d.p.key('j'); d.p.key('ArrowDown');
  d.p.key('Enter', false, false);
  const n = d.said.length;
  assert.equal(d.p.key('Enter', false, true), true);
  assert.ok(d.p.walking() && !d.said.slice(n).includes('Stopped.'), 'Enter held a little long still walks');
});
t('going back to a saved spot is not an orb, a new class or somebody getting ill', () => {
  const m = memory('town'), d = desk('town');
  d.tick(4);
  d.m.sram[0x32] = 1; d.m.sram[0x100] = 6; d.m.sram[0x141] = 3;
  const n = d.said.length;
  d.p.moved(); d.tick(8);
  assert.ok(!/orb is lit|is now a|poisoned/.test(d.said.slice(n).join(' ')), d.said.slice(n).join(' | '));
});
test('help for the finished team has only keys that work there', () => {
  assert.ok(!/reads your team|gold/.test(ff.help('ready').join(' ')), ff.help('ready').join(' | '));
});
t('Warp to another spot on the same floor says so', () => {
  let now = { screen: 'map', words: '' }, time = 0;
  const said = [], m = memory('marsh'), p = Player.create({ ...ff, read: () => now }, map, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => time });
  const tick = n => { for (let i = 0; i < n; i++) { time += 50; p.look(m); } };
  tick(4);
  now = { screen: 'menu', choice: 'Item', gold: 5 }; tick(4); said.length = 0;
  now = { screen: 'map', words: '' };
  m.ram[0x29] = (m.ram[0x29] + 9) & 63;
  tick(4);
  assert.match(said.join(' '), /^Moved to another part of this floor\./);
});
t('at a door you hear which key goes through it, and which goes back', () => {
  const at = (facing, open) => {
    const m = memory('temple'), said = [], here = map.where(m), door = { id: 'Door 0 1 1', kind: 'Doors', name: 'Door', note: '', locked: false, x: here.x, y: here.y, steps: 0 };
    m.ram[0x33] = map.WAYS.find(w => w.name === facing).facing;
    let time = 0;
    const can = (b, x, y) => open.includes(map.WAYS.find(w => x === here.x + w.x && y === here.y + w.y).name);
    const p = Player.create(ff, { ...map, open: can, places: () => [{ ...door }], way: () => ({ legs: [], steps: 0 }) }, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => time });
    const tick = n => { for (let i = 0; i < n; i++) { time += 50; p.look(m); } };
    tick(4); p.key('j'); p.key('Enter'); tick(20);
    return said.at(-1);
  };
  assert.equal(at('up', ['up', 'down']), 'Door. You are in the doorway. Press Up to go through, or Down to go back.');
  assert.equal(at('down', ['up', 'down']), 'Door. You are in the doorway. Press Down to go through, or Up to go back.');
  assert.equal(at('up', ['left', 'down']), 'Door. You are in the doorway. Press Left to go through, or Down to go back.');
  assert.equal(at('up', ['down']), 'Door. You are in the doorway. Press Down to go back.');
});
test('the help on the map says how doors open', () => assert.match(ff.help('map').join(' '), /Doors open when you walk into them/));

// ---- Rooms: what is in them shows when the door opens ----
// A floor of our own: a hallway along the bottom, and two rooms. Tiles: 0 floor, 1 wall, 2 door, 3 the square in front of a door, 4 chest, 5 stairs.
let floors = 40;
function rooms() {
  const m = { ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: () => new Uint8Array(0x4000) }, number = floors++;
  const rows = ['##########', '#c.c##.s.#', '#...##...#', '##D####D##', '#.x....x.#', '##########'];
  m.ram.set([0, 0, 1, 0, 2, 0, 6, 0, 8, 1, 0x80, 2], 0x400);
  m.sram.fill(1, 0x1000, 0x2000);
  rows.forEach((row, y) => [...row].forEach((c, x) => { m.sram[0x1000 + y * 64 + x] = { '#': 1, '.': 0, D: 2, x: 3, c: 4, s: 5 }[c]; }));
  m.ram[0x2D] = 1; m.ram[0x48] = number; m.ram[0x33] = 8;
  m.go = (x, y, inRoom) => { m.ram[0x29] = (x - 7) & 63; m.ram[0x2A] = (y - 7) & 63; m.ram[0x0D] = inRoom ? 0x81 : 0; return m; };
  return m.go(1, 4, false);
}
test('from the hallway the list has doors, and nothing from rooms that were never opened', () => {
  const m = rooms(), names = () => map.places(m).map(p => p.name + (p.here ? ' here' : '')).sort();
  assert.deepEqual(names(), ['Door', 'Door']);
  m.go(2, 3, true); map.enter(m);
  assert.deepEqual(names().filter(n => / here$/.test(n)), ['Chest here', 'Chest here', 'Door here']);
  assert.ok(!names().some(n => /^Stairs/.test(n)), 'the other room is still shut');
  m.go(1, 4, false);
  assert.deepEqual(names(), ['Chest', 'Chest', 'Door', 'Door'], 'what was seen is remembered');
  assert.ok(map.places(m).find(p => p.name === 'Chest').steps > 0);
});
test('somebody in a closed room is not listed, and somebody in the hallway is', () => {
  const m = rooms(), put = (slot, id, x, y) => m.sram.set([id, 0, x, y], 0xF00 + slot * 16);
  put(0, 0x40, 2, 1); put(1, 0x41, 5, 4);
  assert.equal(map.places(m).filter(p => p.kind === 'People').length, 1);
  m.go(2, 3, true); map.enter(m);
  assert.equal(map.places(m).filter(p => p.kind === 'People').length, 2);
});
test('a room you are in without using its door is not hidden', () => {
  const m = rooms().go(6, 1, false);
  assert.ok(map.places(m).some(p => /^Stairs/.test(p.name)));
});
test('when a door opens you hear what is inside, and J starts with that room', () => {
  const m = rooms(), said = [];
  let time = 0;
  const p = Player.create({ ...ff, team: () => [], read: () => ({ screen: 'map', words: '' }) }, map, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => time });
  const tick = n => { for (let i = 0; i < n; i++) { time += 50; p.look(m); } };
  m.go(2, 4, false); tick(4); said.length = 0;
  m.go(2, 3, true); tick(4);
  assert.ok(said.includes('The door opens. Inside: 2 chests.'), said.join(' | '));
  p.key('j');
  assert.match(said.at(-1), /^This room\. Door 1, been through, 0 steps, here\. 1 of 3\.$/);
  p.key('ArrowDown');
  assert.match(said.at(-1), /^Chest, /);
  p.key('ArrowRight');
  assert.match(said.at(-1), /^Everything\. .* of 4\.$/);
  p.key('j');
  m.ram[0x33] = 4;
  m.go(2, 4, false); tick(4);
  assert.equal(said.at(-1), 'Out of the room.');
  m.go(7, 4, false); tick(4);
  m.go(7, 3, true); tick(4);
  assert.ok(said.some(s => /^The door opens\. Inside: stairs to /.test(s)), said.join(' | '));
});
test('what is in a room, in words', () => {
  const say = (...names) => map.inWords(names.map(n => ({ kind: /^Stairs/.test(n) ? 'Ways out' : 'x', name: n })));
  assert.equal(say(), 'The room is empty.');
  assert.equal(say('Chest'), 'Inside: a chest.');
  assert.equal(say('Old man', 'Lady', 'Lady', 'The king', 'Open chest'), 'Inside: an old man, 2 ladies, the king and an open chest.');
  assert.equal(say('Robed man', 'Robed man', 'Witch', 'Witch', 'Dwarf', 'Dwarf'), 'Inside: 2 robed men, 2 witches and 2 dwarves.');
  assert.equal(say('Stairs to Marsh Cave, floor 2', 'Stairs to Marsh Cave, floor 2'), 'Inside: stairs to Marsh Cave, floor 2.');
});
t('W opens the picture of the world with the two buttons it needs, and closes it', () => {
  const log = [], said = [];
  let time = 0, now = { screen: 'map', words: '' }, m = memory('overworld');
  const p = Player.create({ ...ff, read: () => now }, { ...map, nearest: () => ', at Coneria' }, { say: s => { if (s) said.push(s); }, press: k => log.push('+' + k), release: k => log.push('-' + k), now: () => time });
  const tick = n => { for (let i = 0; i < n; i++) { time += 50; p.look(m); } };
  tick(4);
  assert.ok(p.key('w', false, false));
  tick(5); now = { screen: 'world' }; tick(4);
  assert.deepEqual(log, ['+x', '+Select', '-Select', '-x'], 'X is down before and after');
  log.length = 0;
  assert.ok(p.key('w', false, false));
  tick(100);
  assert.deepEqual(log, ['+z'], 'the game looks at the buttons only when its picture is finished, seconds later');
  assert.equal(said.at(-1), 'Closing the map.');
  assert.ok(p.key('w', false, false)); tick(2);
  assert.deepEqual(log, ['+z'], 'a second press changes nothing');
  now = { screen: 'map', words: '' }; tick(1);
  assert.deepEqual(log, ['+z', '-z'], 'let go as soon as the picture is gone');
  // Z and X work the same way, and always with Z: the game still counts X as held, from when it opened the picture (heard live: X never closed it).
  for (const key of ['z', 'x']) {
    now = { screen: 'world' }; tick(4); log.length = 0;
    assert.ok(p.key(key, false, false)); tick(20);
    assert.deepEqual(log, ['+z']);
    assert.ok(p.keepsDown('z') && p.keepsDown('Z') && !p.keepsDown('x'), 'the player letting go of Z must not let go of ours');
    now = { screen: 'map', words: '' }; tick(4);
    assert.deepEqual(log, ['+z', '-z']);
    assert.ok(!p.keepsDown('z'));
  }
  now = { screen: 'world' }; tick(4); log.length = 0;
  assert.ok(p.key('w', false, false)); tick(2); p.stop();
  assert.deepEqual(log, ['+z', '-z'], 'nothing stays down when the window is left');
  log.length = 0; p.key('w', false, false); tick(400);
  assert.deepEqual(log, ['+z', '-z'], 'and it gives up in the end, so it can be tried again');
  tick(4);
  now = { screen: 'map', words: '' }; m = memory('town'); tick(6); log.length = 0;
  assert.ok(p.key('w', false, false));
  tick(12);
  assert.deepEqual([log.length, said.at(-1)], [0, 'The map of the world only works outside.']);
});
test('the help in a battle says what the choices are, and when the arrow keys choose an enemy', () => {
  const lines = ff.help('battle').lines || ff.help('battle'), all = [].concat(lines).join(' ');
  assert.match(all, /Fight, Magic, Drink, Item/);
  assert.match(all, /After Fight, the arrow keys choose an enemy\./);
});

// ---- Keys in a battle ----
// By ear it was hard to tell which command the hand is on, and a key held a little long moved it twice.
// A stand-in for the game's own menu: rows 0 to 3 and two columns, and it moves again when a key is down for 166 ms.
function duel(menu = 'command') {
  let time = 0, row = 0, col = 0, left = 4, down = {}, chosen = [];
  const names = ['Fight', 'Magic', 'Drink', 'Item'], said = [], log = [];
  const act = k => { if (k === 'ArrowDown') row = (row + 1) & 3; if (k === 'ArrowUp') row = (row + 3) & 3; if (k === 'ArrowLeft' || k === 'ArrowRight') col ^= 1; if (k === 'z' || k === 'x') chosen.push(k); };
  const read = () => ({ screen: 'battle', enemies: [], team: [{ call: 'Luke', job: 'Fighter', name: 'Luke', hp: 34, max: 35, ail: 0 }], boxes: {},
    choice: menu === 'command' ? { menu, who: 0, text: col ? 'Run' : names[row] } : { menu, who: 0, text: `Thing ${col} ${row}` } });
  const p = Player.create({ ...ff, team: () => [], read }, map, { say: s => { if (s) said.push(s); }, now: () => time,
    press: k => { log.push('+' + k); down[k] = time; act(k); }, release: k => { if (down[k] !== undefined) log.push('-' + k); delete down[k]; } });
  const tick = (ms = 400) => { for (let end = time + ms; time < end;) { time += 10; for (const k in down) if (time - down[k] >= 166) { down[k] = time - 66; act(k); } if (time % 50 === 0) p.look({ ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000) }); } };
  tick();
  return { p, said, log, chosen, tick, last: () => said.at(-1), key: (k, ms) => { assert.ok(p.key(k, false, false), k); tick(ms); } };
}
test('in a battle, one press is one move, however long the key is held', () => {
  const f = duel();
  assert.match(f.last(), /Fight, 1 of 5\.$/);
  f.key('ArrowDown', 1000); // the key stays down all this time, and the keyboard repeats it
  assert.ok(f.p.key('ArrowDown', false, true)); f.tick();
  assert.equal(f.last(), 'Magic, 2 of 5.');
  f.key('z', 1000);
  assert.deepEqual(f.chosen, ['z'], 'a long Z must not choose the enemy too');
  assert.ok(f.p.keepsDown('z'), 'the game never saw it go down');
  assert.ok(!f.p.keepsDown('z'));
});
test('any arrow goes through the battle menu, with Run at the end', () => {
  for (const [next, back] of [['ArrowDown', 'ArrowUp'], ['ArrowRight', 'ArrowLeft']]) {
    const f = duel(), heard = [];
    for (let i = 0; i < 5; i++) { f.key(next); heard.push(f.last()); }
    assert.deepEqual(heard, ['Magic, 2 of 5.', 'Drink, 3 of 5.', 'Item, 4 of 5.', 'Run, 5 of 5.', 'End of list. Run, 5 of 5.']);
    heard.length = 0;
    for (let i = 0; i < 5; i++) { f.key(back); heard.push(f.last()); }
    assert.deepEqual(heard, ['Item, 4 of 5.', 'Drink, 3 of 5.', 'Magic, 2 of 5.', 'Fight, 1 of 5.', 'Top of list. Fight, 1 of 5.']);
  }
});
test('quick presses in a battle are all counted', () => {
  const f = duel();
  for (let i = 0; i < 4; i++) { f.p.key('ArrowDown', false, false); f.tick(60); }
  f.tick(900);
  assert.equal(f.last(), 'Run, 5 of 5.');
});
test('any arrow goes through the enemies, and nothing stays down', () => {
  const f = duel('hero');
  f.key('ArrowRight'); f.key('ArrowDown'); f.key('ArrowLeft'); f.key('ArrowUp');
  assert.deepEqual(f.log.filter(k => k[0] === '+'), ['+ArrowDown', '+ArrowDown', '+ArrowUp', '+ArrowUp']);
  assert.equal(f.log.filter(k => k[0] === '-').length, 4);
  f.p.key('ArrowDown', false, false); f.p.stop();
  assert.equal(f.log.at(-1), '-ArrowDown', 'leaving the window lets go');
});
test('in the spell and item menus each arrow does its own thing, and you hear which', () => {
  const f = duel('magic');
  f.key('ArrowRight');
  assert.equal(f.log.filter(k => k[0] === '+').at(-1), '+ArrowRight');
  const s = { screen: 'battle', enemies: [], team: [{ name: 'Luke', hp: 1 }], choice: { menu: 'command', who: 0, text: 'Magic' } };
  assert.match(ff.announce(s, { ...s, choice: { menu: 'magic', who: 0, text: 'Cure, level 1, 2 left' } }), /^Cure, level 1, 2 left\. Left and right choose a spell, and up and down choose the level\.$/);
  assert.match(ff.announce(s, { ...s, choice: { menu: 'item', who: 0, text: 'Rapier' } }), /^Rapier\. Up and down choose, and left and right go between weapons and armor\.$/);
});
// Each menu says which arrow keys it uses.
t('a menu says which arrow keys it uses when it opens, and F7 does not repeat it', () => {
  const from = { screen: 'map', words: '' }, opens = (file, was = from) => ff.announce(was, look(file));
  assert.match(opens('menu-main'), /gold\. Up and down choose\.$/);
  assert.match(opens('weapons'), /^Weapons\. Equip\. Left and right choose\.$/);
  assert.match(ff.announce(look('weapons'), look('weapons-equip')), / All four arrow keys choose\. I tells about it\.$/);
  assert.match(opens('shop-weapon-hello'), / Up and down choose\.$/);
  assert.match(opens('items'), / All four arrow keys choose\.$/);
  const menu = look('menu-main'), hero = { ...menu, hero: 'Luke, level 1' };
  assert.equal(ff.announce(menu, hero), 'Luke, level 1. Arrow keys choose somebody, in two rows of two.');
  assert.equal(ff.announce(hero, { ...hero, hero: 'Mike, level 1' }), 'Mike, level 1.');
  assert.doesNotMatch(ff.describe(menu), /choose/);
});

// ---- From the second look by another AI, 2027-01-01 ----
function roomPlayer(m) {
  const said = [], log = [];
  let time = 0;
  const p = Player.create({ ...ff, team: () => [], read: () => ({ screen: 'map', words: '' }) }, map, { say: (s, now = true) => { if (s) said.push((now ? '' : '+ ') + s); }, press: k => log.push('+' + k), release: k => log.push('-' + k), now: () => time });
  return { p, said, log, tick: n => { for (let i = 0; i < n; i++) { time += 50; p.look(m); } } };
}
test('a door is told as it opens, even when the key stays down, and what blocks you waits its turn', () => {
  const m = rooms(), put = (slot, id, x, y) => m.sram.set([id, 0, x, y], 0xF00 + slot * 16), { said, tick } = roomPlayer(m);
  put(0, 0x02, 2, 2); // Garland, right behind the door
  m.ram[0x33] = 8; m.ram[0x20] = 8;
  m.go(2, 4, false); tick(4); said.length = 0;
  m.ram[0x34] = 1; m.ram[0x0D] = 1; tick(2); m.ram[0x0D] = 0x81; tick(2); // on the way into the doorway, the room shows
  assert.deepEqual(said, ['+ The door opens. Inside: Garland and 2 chests.']);
  m.ram[0x34] = 0; m.go(2, 3, true); tick(4);
  assert.deepEqual(said.slice(1), ['+ Blocked, Garland.']);
});
test('what is in a room is told even when something is in the way of it', () => {
  const m = rooms(), put = (slot, id, x, y) => m.sram.set([id, 0, x, y], 0xF00 + slot * 16);
  put(0, 0x02, 2, 2); put(1, 0x03, 3, 1);
  m.sram[0x1000 + 1 * 64 + 2] = 1; m.sram[0x1000 + 2 * 64 + 1] = 1; m.sram[0x1000 + 2 * 64 + 3] = 1; // walls: only Garland's square leads on
  m.go(2, 3, true);
  assert.match(map.roomWords(m), /Garland/);
  const all = rooms(); put.call(null, 0, 0, 0, 0);
  all.sram.set([0x02, 0, 2, 2], 0xF00); all.sram.set([0x03, 0, 9, 9], 0xF10);
  all.go(2, 3, true);
  assert.equal(map.roomWords(all), 'Inside: Garland and 2 chests.', 'somebody outside the room is not in it');
});
t('in the Temple of Fiends you hear of the princess too, behind Garland', () => {
  const m = memory('temple'), door = map.places(m).filter(p => p.kind === 'Doors');
  const heard = door.map(d => { m.ram[0x29] = (d.x - 7) & 63; m.ram[0x2A] = (d.y - 7) & 63; m.ram[0x0D] = 0x81; return map.roomWords(m); });
  assert.ok(heard.some(w => /Garland/.test(w) && /the princess/.test(w) && /5 /.test(w) && /a black orb/.test(w)), heard.join(' | '));
});
test('people with names have no a or an', () => {
  const say = (...names) => map.inWords(names.map(n => ({ kind: 'People', name: n })));
  assert.equal(say('Matoya', 'Sarda', 'Bahamut'), 'Inside: Matoya, Sarda and Bahamut.');
  assert.equal(say('Doctor Unne', 'Bikke the pirate', 'Nerrick the dwarf'), 'Inside: Doctor Unne, Bikke the pirate and Nerrick the dwarf.');
  assert.equal(say('Bat', 'Stone plate', 'Black orb'), 'Inside: a bat, a stone plate and a black orb.');
  assert.equal(map.inWords(Array(6).fill({ kind: 'Things', name: 'Place to use the lute' })), 'Inside: a place to use the lute.');
});
t('W waits for the game to see it, and F4 and leaving the window let go of everything', () => {
  const log = [], said = [];
  let time = 0, now = { screen: 'map', words: '' };
  const m = memory('overworld'), p = Player.create({ ...ff, read: () => now }, map, { say: s => { if (s) said.push(s); }, press: k => log.push('+' + k), release: k => log.push('-' + k), now: () => time });
  const tick = n => { for (let i = 0; i < n; i++) { time += 50; p.look(m); } };
  tick(4);
  p.key('w', false, false); tick(14);
  assert.deepEqual(log, ['+x', '+Select'], 'the game can be in the middle of a step');
  now = null; tick(3);
  assert.deepEqual(log, ['+x', '+Select', '-Select', '-x']);
  now = { screen: 'map', words: '' }; tick(10); log.length = 0;
  p.key('w', false, false); tick(60);
  assert.deepEqual(log, ['+x', '+Select', '-Select', '-x'], 'not for ever');
  assert.match(said.at(-1), /did not open/);
  log.length = 0; p.key('w', false, false); tick(4); p.moved();
  assert.deepEqual(log, ['+x', '+Select', '-Select', '-x'], 'F4');
  tick(4); now = { screen: 'world' }; tick(4); log.length = 0;
  p.key('z', false, false); p.moved();
  assert.deepEqual(log, ['+z', '-z'], 'F4 while the map closes');
});
t('J while the map of the world is closing waits, and its list does not stay', () => {
  const said = [];
  let time = 0, now = { screen: 'world' };
  const m = memory('overworld'), p = Player.create({ ...ff, read: () => now }, map, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => time });
  const tick = n => { for (let i = 0; i < n; i++) { time += 50; p.look(m); } };
  tick(4);
  p.key('j', false, false); p.key('j', false, false); // open and closed
  p.key('z', false, false); p.key('j', false, false);
  assert.equal(said.at(-1), 'The map is still closing.');
  now = { screen: 'map', words: '' }; tick(6);
  p.key('j', false, false);
  assert.match(said.at(-1), /^There is nowhere to walk to from here/, 'the stand-in cartridge has no world, so this is the list for walking');
});
t('the inn does not say your game is not saved when it is', () => {
  const m = memory('inn-leave');
  m.ram.set([30, 0], 0x300);
  m.sram.set([10, 0, 0], 0x1C); m.sram.set([10, 0, 0], 0x41C); // stayed, and came back in with 10 gold
  assert.equal(ff.innWords(m, 'You can\'t afford that.', 'Inn'), 'You can\'t afford that. Your game is saved. Press Z to leave the inn.');
});

test('arriving at a chest just inside a door waits for what is in the room', () => {
  const m = rooms(), { p, said, log, tick } = roomPlayer(m);
  m.ram[0x33] = 8;
  m.go(2, 3, true); map.enter(m); // the room was opened before, so its chests are in the list
  m.go(2, 4, false); tick(4);
  p.key('j', false, false);
  for (let i = 0; i < 8 && !/^Chest/.test(said.at(-1).replace(/^Places\. /, '')); i++) p.key('ArrowDown', false, false);
  assert.match(said.at(-1), /Chest/);
  p.key('Enter', false, false);
  // The player goes where the keys that are down say.
  const ways = { ArrowUp: [0, -1, 8], ArrowDown: [0, 1, 4], ArrowLeft: [-1, 0, 2], ArrowRight: [1, 0, 1] }, down = new Set();
  let x = 2, y = 4, seen = 0;
  for (let i = 0; i < 20 && !said.some(s => /in front of you/.test(s)); i++) {
    tick(1);
    for (; seen < log.length; seen++) if (log[seen][0] === '+') down.add(log[seen].slice(1)); else down.delete(log[seen].slice(1));
    const way = ways[[...down].at(-1)];
    if (!way) continue;
    m.ram[0x33] = way[2];
    if ([0, 2, 3].includes(m.sram[0x1000 + (y + way[1]) * 64 + x + way[0]])) { x += way[0]; y += way[1]; m.go(x, y, y < 4); }
  }
  const door = said.findIndex(s => /The door opens/.test(s)), chest = said.findIndex(s => /Chest.*in front of you/.test(s));
  assert.ok(door >= 0 && chest > door, said.join(' | '));
  assert.match(said[chest], /^\+ /, 'it is queued, not cutting the door off');
});
test('stairs that somebody stands on are not told, because nobody can see them', () => {
  const m = rooms();
  m.go(7, 3, true);
  assert.match(map.roomWords(m), /stairs/);
  const at = [...Array(4096).keys()].find(i => m.sram[0x1000 + i] === 5);
  m.sram.set([0x02, 0, at & 63, at >> 6], 0xF00);
  assert.equal(map.roomWords(m), 'Inside: Garland.');
});

// ---- The third look, 2027-01-01 ----
test('a room with a way back in it is not called empty because another one cannot be reached', () => {
  const m = rooms();
  m.ram.set([0x40, 0], 0x40C); // tile 6 leads back to the floor before
  for (const i of [1 * 64 + 1, 1 * 64 + 3]) m.sram[0x1000 + i] = 0;
  m.sram[0x1000 + 1 * 64 + 2] = 6; m.sram[0x1000 + 30 * 64 + 30] = 6; // one in the first room, and one walled in far away
  m.go(2, 3, true);
  assert.equal(map.roomWords(m), 'Inside: way back.');
});
function battle(now) {
  const log = [], said = [];
  let time = 0;
  const state = { now }, p = Player.create({ ...ff, team: () => [], read: () => state.now }, { ...map, nearest: () => '' }, { say: s => { if (s) said.push(s); }, press: k => log.push('+' + k), release: k => log.push('-' + k), now: () => time });
  return { p, log, said, state, tick: n => { for (let i = 0; i < n; i++) { time += 50; p.look({ ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: () => new Uint8Array(0x4000) }); } } };
}
const IMP = { slot: 0, id: 0, name: 'Imp' }, LUKE = [{ call: 'Luke', job: 'Fighter', name: 'Luke', hp: 34, max: 35, ail: 0 }];
const menuOf = text => ({ screen: 'battle', enemies: [IMP], team: LUKE, boxes: {}, choice: { menu: 'command', who: 0, text } });
const between = (enemies = [IMP]) => ({ screen: 'battle', enemies, team: LUKE, boxes: {} });
test('a key we took in a battle does not come up in the game, even when its press is still waiting', () => {
  const b = battle(menuOf('Fight'));
  b.tick(4);
  b.p.key('ArrowDown', false, false); b.p.key('ArrowDown', false, false); // the second one waits
  assert.ok(b.p.keepsDown('ArrowDown'), 'the first coming up');
  b.p.key('ArrowDown', false, false); b.tick(20);
  assert.ok(b.p.keepsDown('ArrowDown'), 'long after the press is over');
  assert.ok(!b.p.keepsDown('ArrowDown'), 'once for each');
});
test('left and right before the menu is seen do not go to Run', () => {
  const b = battle(between());
  b.tick(4); b.log.length = 0;
  b.p.key('ArrowRight', false, false); b.tick(6); b.p.key('ArrowLeft', false, false); b.tick(6);
  assert.deepEqual(b.log.filter(k => k[0] === '+'), ['+ArrowDown', '+ArrowUp']);
});
test('after the last enemy falls, Z is the game\'s own, so holding it goes through the messages', () => {
  const b = battle(between());
  b.tick(4); b.state.now = between([]); b.tick(4);
  assert.equal(b.p.key('z', false, false), false);
  assert.equal(b.p.key('z', false, true), false);
  assert.ok(!b.p.keepsDown('z'));
  const c = battle(between()); c.tick(4);
  assert.ok(c.p.key('z', false, false), 'but not while there are enemies');
});
test('an arrow held through the end of a battle walks', () => {
  const b = battle(between([]));
  b.tick(4);
  assert.ok(b.p.key('ArrowUp', false, false));
  assert.ok(b.p.key('ArrowUp', false, true));
  b.state.now = { screen: 'map', words: '' }; b.tick(6);
  assert.equal(b.p.key('ArrowUp', false, true), false, 'the next repeat is for the game');
  assert.ok(!b.p.keepsDown('ArrowUp'), 'and so is letting go');
});
test('a Z from before the battle is let go when it starts', () => {
  const b = battle({ screen: 'map', words: '' });
  b.tick(4); b.log.length = 0;
  b.state.now = between(); b.tick(4);
  assert.ok(b.log.includes('-z') && b.log.includes('-x') && b.log.includes('-ArrowUp'));
});
test('a battle whose enemies are not there yet is not a won one', () => {
  const b = battle(between([]));
  b.tick(4);
  assert.ok(b.p.key('z', false, false));
});
test('a key that came up while another window was in front does not stick later', () => {
  const b = battle(between());
  b.tick(4);
  b.p.key('z', false, false); b.p.stop(); // Alt+Tab, and Z comes up over there
  b.state.now = { screen: 'map', words: '' }; b.tick(6);
  assert.equal(b.p.key('z', false, false), false, 'the game sees this one go down');
  assert.ok(!b.p.keepsDown('z'), 'so it has to see it come up');
});

// ---- Found by playing the story in order, 2027-01-01 ----
test('at the end of the list of a room you hear how to get the rest of the floor', () => {
  const m = rooms(), { p, said, tick } = roomPlayer(m);
  m.go(2, 3, true); map.enter(m); tick(4);
  p.key('j', false, false);
  assert.match(said.at(-1), /^This room[.] /);
  for (let i = 0; i < 6; i++) p.key('ArrowDown', false, false);
  assert.match(said.at(-1), /^End of this room[.] Right Arrow goes to everything on this floor[.] /);
  p.key('ArrowRight', false, false);
  assert.match(said.at(-1), /^Everything[.] /);
  for (let i = 0; i < 20; i++) p.key('ArrowDown', false, false);
  assert.match(said.at(-1), /^End of list[.] /);
});

// A dead end one person wide, with the door at its top. S is an open floor to step aside on.
function passage() {
  const m = { ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: () => new Uint8Array(0x4000) }, number = floors++;
  const rows = ['#######', '###D###', '###.###', '###.###', '###.###', '#.....#', '#.....#', '#.....#', '#######'];
  m.ram.set([0, 0, 1, 0, 2, 0, 3, 0], 0x400);
  m.sram.fill(2, 0x1000, 0x2000);
  m.ram.set([1, 0], 0x404);
  rows.forEach((row, y) => [...row].forEach((c, x) => { m.sram[0x1000 + y * 64 + x] = { '#': 1, '.': 0, D: 3 }[c]; }));
  m.ram[0x2D] = 1; m.ram[0x48] = number; m.ram[0x33] = 8;
  m.put = (slot, id, x, y, flags = 0) => m.sram.set([id, flags, x, y], 0xF00 + slot * 16);
  m.go = (x, y) => { m.ram[0x29] = (x - 7) & 63; m.ram[0x2A] = (y - 7) & 63; return m; };
  return m.go(3, 4);
}
const toDoor = m => { const { p, said, tick } = roomPlayer(m); tick(4); p.key('j', false, false); for (let i = 0; i < 9 && !/Door/.test(said.at(-1)); i++) p.key('ArrowDown', false, false); assert.match(said.at(-1), /Door/); p.key('Enter', false, false); return { said, tick }; };
test('somebody you have shut in a dead end is named as such, with the way to let them out', () => {
  const m = passage(); m.put(0, 0x57, 3, 3); // a bat between you and the door
  const { said, tick } = toDoor(m);
  tick(90); // four and a half seconds: waiting longer would never help
  assert.match(said.at(-1), /^Stopped[.] A bat is in the way of Door( 1)? and can't get past you[.] To make room, go 1 down, 1 (left|right), and wait there[.]$/);
});
test('somebody who can walk away is still waited for, and gets no such advice', () => {
  const m = passage(); m.put(0, 0x57, 3, 3);
  m.sram[0x1000 + 3 * 64 + 2] = 0; for (let y = 1; y < 6; y++) m.sram[0x1000 + y * 64 + 1] = 0; m.sram[0x1000 + 3 * 64 + 1] = 0; // a second way out of the passage
  const { said, tick } = toDoor(m);
  tick(90);
  assert.ok(!/^Stopped/.test(said.at(-1)), said.at(-1));
  tick(130);
  assert.match(said.at(-1), /^Stopped[.] Someone is standing in the way of /);
});
test('somebody who is waiting further up a passage is not shut in before you get there', () => {
  const m = passage(); m.put(0, 0x57, 3, 2); m.go(1, 7);
  assert.equal(map.letOut(m, map.WAYS[0]), null);
  m.go(3, 3);
  assert.ok(map.letOut(m, map.WAYS[0]), 'and is, once you stand right below');
  m.put(0, 0x57, 3, 2, 0x40);
  assert.equal(map.letOut(m, map.WAYS[0]), null, 'somebody who never walks is no use making room for');
});

test('a bat in front of you is "a bat", like anybody else without a name', () => {
  const m = passage(); m.put(0, 0x57, 3, 3); m.put(1, 0x16, 3, 5);
  const b = map.board(m);
  assert.equal(map.ground(b, 3, 3), 'a bat');
  assert.equal(map.ground(b, 3, 5), 'a stone plate');
  m.put(0, 0x02, 3, 3); m.put(1, 0x01, 3, 5);
  assert.equal(map.ground(map.board(m), 3, 3), 'Garland');
  assert.equal(map.ground(map.board(m), 3, 5), 'the king');
});

test('once the one you shut in has come out, you hear that the way is clear, one time', () => {
  const m = passage(); m.put(0, 0x57, 3, 3);
  const { said, tick } = toDoor(m);
  tick(90);
  assert.match(said.at(-1), /^Stopped[.] A bat is in the way of Door/);
  m.go(2, 5); tick(40);
  const heard = said.length;
  m.put(0, 0x57, 3, 2); tick(40);
  assert.ok(!said.slice(heard).some(s => /clear/.test(s)), 'it is still in there');
  m.put(0, 0x57, 4, 7); tick(40);
  const told = said.slice(heard).filter(s => /clear/.test(s));
  assert.equal(told.length, 1, said.slice(heard).join(' | '));
  assert.match(told[0], /^[+] The way to Door( 1)? is clear now[.]$/);
  m.put(0, 0x57, 3, 3); tick(40); m.put(0, 0x57, 4, 7); tick(40);
  assert.equal(said.filter(s => /clear/.test(s)).length, 1, 'only the first time');
});
test('leaving the floor forgets who was in the way', () => {
  const m = passage(); m.put(0, 0x57, 3, 3);
  const { said, tick } = toDoor(m);
  tick(90);
  m.ram[0x48] = floors++; m.go(2, 5); m.put(0, 0x57, 4, 7); tick(60);
  assert.ok(!said.some(s => /clear/.test(s)));
});

// The Ice Cave's holes: many squares of one kind that all drop to the floor below, with chests among them, and real stairs too.
function holes(island) {
  const rom = new Uint8Array(0x4000); rom[0x2D80 + 18] = 38; rom[0x2D80 + 16] = 38;
  const m = { ram: new Uint8Array(0x800), sram: new Uint8Array(0x2000), rom: (bank, at) => rom.subarray(at - 0x8000) };
  const rows = island || ['#########', '#.OO.O..#', '#.C.O..S#', '#.......#', '#########'];
  m.ram.set([0, 0, 1, 0, 0x80, 18, 8, 1, 0x80, 16, 3, 0], 0x400);
  m.sram.fill(1, 0x1000, 0x2000);
  rows.forEach((row, y) => [...row].forEach((c, x) => { m.sram[0x1000 + y * 64 + x] = { '#': 1, '.': 0, O: 2, C: 3, S: 4, D: 5 }[c]; }));
  m.ram[0x2D] = 1; m.ram[0x48] = 37; m.ram[0x33] = 8;
  m.go = (x, y) => { m.ram[0x29] = (x - 7) & 63; m.ram[0x2A] = (y - 7) & 63; return m; };
  return m.go(4, 3);
}
test('the holes in the Ice Cave are one entry, named as holes, and the stairs are still stairs', () => {
  const m = holes(), ways = map.places(m).filter(p => p.kind === 'Ways out');
  assert.deepEqual(ways.map(p => p.name).sort(), ['Holes down to Ice Cave, basement 3', 'Stairs to Ice Cave, basement 3']);
  const hole = ways.find(p => /^Holes/.test(p.name));
  assert.deepEqual([hole.x, hole.y, hole.steps], [4, 2, 1], 'the nearest one');
  const b = map.board(m);
  assert.equal(map.ground(b, 4, 2), 'a hole down to Ice Cave, basement 3');
  assert.equal(map.inWords(ways), 'Inside: holes down to Ice Cave, basement 3 and stairs to Ice Cave, basement 3.');
});
test('walking past the holes never falls in', () => {
  const m = holes().go(1, 1), chest = map.places(m).find(p => p.kind === 'Chests'), way = map.way(m, chest);
  let x = 1, y = 1;
  for (const l of way.legs) for (let i = 0; i < l.steps; i++) { x += l.way.x; y += l.way.y; assert.notEqual(m.sram[0x1000 + y * 64 + x], 2, `a hole at ${x},${y}`); }
});
test('a chest across the holes is in the same room, and you hear that it is out of reach', () => {
  const m = holes(['#########', '#.C.OC.O#', '#...OOOO#', '#.......#', '###D#####', '#########']).go(3, 4);
  map.enter(m);
  assert.equal(map.roomWords(m), 'Inside: 2 chests and holes down to Ice Cave, basement 3. 1 chest is out of reach from here.');
  assert.equal(map.places(m).filter(p => p.kind === 'Chests').length, 1, 'the list still has only what can be walked to');
  m.go(6, 1);
  assert.deepEqual(map.places(m).filter(p => p.kind === 'Chests').map(p => [p.x, p.steps]), [[5, 0]], 'from the island it is the other one');
});

// The last shop's picture stays in memory until the next place is drawn, so leaving a town said that you were in the inn.
t('the picture of an inn you have left is not an inn', () => {
  const shop = froms => { const m = memory('inn-stay'); m.ram.set(froms.flatMap(a => a < 0x100 ? [a] : [a & 255, a >> 8]), 0x200 - froms.reduce((n, a) => n + (a < 0x100 ? 1 : 2), 0)); return ff.read(m); };
  assert.equal(shop([0xC911, 0xC211, 0xC105]).shop, 'Inn', 'really in it');
  assert.equal(shop([0xC911, 0xC990, 9, 8, 1, 20, 30, 0xC211, 0xC105]).shop, 'Inn', 'in a town you came to by stairs');
  assert.equal(shop([0xC172, 0xC105]).shop, 'Inn', 'entered from the world map, like the caravan');
  assert.equal(shop([0xC8B8, 0xC211, 0xC105]), null, 'on the way around town');
  assert.equal(shop([0xC911, 0xC8B8, 0xC211, 0xC105]), null, 'an old address further down does not count');
  assert.equal(shop([0xC911, 0xC0D9]), null, 'on the world map');
  assert.equal(shop([0xC911, 0xC0A0, 0xC105]), null, 'going from one to the other');
});

test('when the one in front of you walks off, you hear it, and only then', () => {
  const m = passage(); m.put(0, 0x57, 3, 3); m.go(3, 4);
  const { said, tick } = roomPlayer(m), left = () => said.filter(s => /walked away/.test(s));
  m.ram[0x33] = 8; tick(20);
  assert.ok(said.some(s => /A bat, up/.test(s)), said.join(' | '));
  m.put(0, 0x57, 3, 2); tick(20);
  assert.deepEqual(left(), ['+ The bat walked away, 2 up.']);
  m.put(0, 0x57, 3, 3); tick(20);
  assert.match(said.at(-1), /^[+] A bat, up/, 'and when it comes back');
  m.ram[0x33] = 4; tick(20);
  assert.equal(left().length, 1, 'turning away is not the bat leaving');
  m.ram[0x33] = 8; tick(20); m.go(3, 5); tick(20);
  assert.equal(left().length, 1, 'neither is stepping back');
});

// While the town is drawn over a shop, what is left of the price list looked like a menu, and was read from end to end.
t('what is left of a shop, or of a menu, is not a menu', () => {
  const erased = memory('shop-magic-list');
  erased.screen[24 * 32 + 18] = 0; // the corner of one box is gone already
  assert.equal(ff.read(erased), null, 'a shop that is half gone, or half drawn');
  for (const file of ['menu-main', 'items', 'magic', 'weapons', 'menu-status', 'item-who', 'heal-result', 'tent-ask']) {
    const m = memory(file);
    assert.ok(ff.read(m), file);
    m.ram.fill(0, 0x1C0, 0x1FA); m.ram.set([0xB8, 0xC8, 0x11, 0xC2, 0x05, 0xC1], 0x1FA);
    assert.equal(ff.read(m), null, `${file}, with the town running`);
  }
});

// For somebody who knows no spells, the screen has the name and how many spells each level allows, and only the name was read.
t('the spell screen of somebody without spells says so, and how many they could cast', () => {
  const bare = (...counts) => {
    const m = memory('magic');
    m.sprites.fill(0xF8);
    for (let n = 0; n < 8; n++) m.screen.fill(0xFF, (5 + n * 2) * 32 + 9, (5 + n * 2) * 32 + 30);
    for (let n = 0; n < 8; n++) m.screen.set(tiles(`${counts[n] || 0}`), (5 + n * 2) * 32 + 6) , m.screen.set(tiles(`${counts[n] || 0}`), (5 + n * 2) * 32 + 8);
    return ff.announce({ screen: 'menu', choice: 'Magic' }, ff.read(m));
  };
  assert.equal(bare(), 'DDDD knows no spells. X goes back.');
  assert.equal(bare(4, 2), 'DDDD knows no spells. Can cast 4 at level 1 and 2 at level 2. X goes back.');
  assert.equal(bare(4), 'DDDD knows no spells. Can cast 4 at level 1. X goes back.');
  const first = ff.announce({ screen: 'menu', choice: 'Magic' }, look('magic'));
  assert.match(first, /^DDDD\. Fire, level 1, 2 of 2 left\./, 'and the name is said the way it is everywhere else');
  const drawing = memory('magic'); drawing.sprites.fill(0xF8);
  assert.ok(!/knows no/.test(JSON.stringify(ff.read(drawing))), 'somebody with a spell, before the hand is there');
});

// Each person's HP has "HP" over it, or something else for the poisoned, and the row was only skipped when it had HP twice.
t('the row of names and HP is skipped with poisoned people in it too', () => {
  for (const file of ['item-who', 'cure-result']) {
    const well = ff.announce({ screen: 'map' }, look(file)), m = memory(file), HP = tiles('HP'), at = [];
    for (let i = 15 * 32; i < 16 * 32; i++) if (m.screen[i] === HP[0] && m.screen[i + 1] === HP[1]) at.push(i);
    assert.equal(at.length, 4, file);
    for (const sick of [[0], [0, 1], [1, 2], [0, 1, 2, 3]]) {
      const s = memory(file);
      for (const n of sick) s.screen.set(tiles('Po'), at[n]);
      assert.equal(ff.announce({ screen: 'map' }, ff.read(s)), well, `${file} ${sick}`);
    }
  }
});
t('HP is always said as HP', () => {
  for (const file of ['item-who', 'heal-result', 'cure-result', 'items', 'magic-use', 'tent-ask', 'house-ask', 'cabin-ask']) assert.ok(!/Hp/.test(ff.announce({ screen: 'map' }, look(file)) || ''), file);
});

test('the one who walks off is followed, not somebody else of the same kind', () => {
  const m = passage(); m.put(0, 0x57, 1, 5); m.put(1, 0x57, 2, 6); m.go(3, 6); m.ram[0x33] = 2;
  const { said, tick } = roomPlayer(m), left = () => said.filter(s => /walked away|is gone/.test(s));
  tick(20);
  m.put(1, 0x57, 2, 7); tick(20);
  assert.deepEqual(left(), ['+ The bat walked away, 1 down and 1 left.']);
  m.put(1, 0x57, 2, 6); tick(20); said.length = 0; m.put(1, 0, 0, 0); tick(20);
  assert.deepEqual(left(), [], 'people only vanish because of what you said to them, and their words tell that');
});

test('a way out that somebody blocks is said like a person would say it', () => {
  const m = passage(); m.put(0, 0x57, 3, 3);
  const named = { ...map, places: (...a) => map.places(...a).map(p => /^Door/.test(p.name) ? { ...p, name: 'Way out of town' } : p) };
  const said = []; let time = 0;
  const p = Player.create({ ...ff, read: () => ({ screen: 'map', words: '' }) }, named, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => time });
  const tick = n => { for (let i = 0; i < n; i++) { time += 50; p.look(m); } };
  tick(4); p.key('j', false, false); for (let i = 0; i < 9 && !/Way out/.test(said.at(-1)); i++) p.key('ArrowDown', false, false);
  p.key('Enter', false, false); tick(90);
  assert.match(said.at(-1), /^Stopped[.] A bat is blocking the way out of town and can't get past you[.]/);
  m.put(0, 0x57, 1, 7); m.go(3, 5); tick(40);
  assert.ok(said.includes('The way out of town is clear now.'), said.slice(-4).join(' | '));
});

test('Enter talks to somebody who wanders, and leaves the Z to you for somebody who stands still', () => {
  for (const [flags, talks] of [[0, true], [0x40, false]]) {
    const m = passage(); m.put(0, 0xBB, 2, 6, flags); m.go(2, 7);
    const { p, said, log, tick } = roomPlayer(m);
    tick(4); p.key('j', false, false); for (let i = 0; i < 9 && !/0 steps, 1 up/.test(said.at(-1)); i++) p.key('ArrowDown', false, false);
    assert.match(said.at(-1), /0 steps, 1 up/);
    log.length = 0; p.key('Enter', false, false); tick(20);
    assert.deepEqual(log.filter(k => /z/.test(k)), talks ? ['+z', '-z'] : [], `flags ${flags}: ${said.join(' | ')}`);
    assert.match(said.at(-1), talks ? /^(?!.*Press Z).+[.]$/ : /, in front of you[.] Press Z[.]$/);
    tick(40);
    assert.equal(log.filter(k => k === '+z').length, talks ? 1 : 0, 'never more than one Z');
  }
});

test('a place picked while a floor fades in is still walked to, or told, once the floor is named', () => {
  for (const shift of [false, true]) {
    const m = passage(), said = [], log = []; let time = 0, dark = false;
    const p = Player.create({ ...ff, team: () => [], read: () => dark ? null : { screen: 'map', words: '' } }, map, { say: (s, now = true) => { if (s) said.push((now ? '' : '+ ') + s); }, press: k => log.push('+' + k), release: k => log.push('-' + k), now: () => time });
    const tick = n => { for (let i = 0; i < n; i++) { time += 50; p.look(m); } };
    m.go(3, 7); tick(4);
    const other = passage(); m.ram[0x48] = other.ram[0x48]; dark = true; tick(1); // the next floor, still dark
    p.key('j', false, false); for (let i = 0; i < 9 && !/Door/.test(said.at(-1)); i++) p.key('ArrowDown', false, false);
    assert.match(said.at(-1), /Door/);
    p.key('Enter', shift, false); log.length = 0; dark = false; tick(6);
    assert.ok(said.some(s => /^(\+ )?An unknown place/.test(s)), 'the floor is named');
    if (shift) { said.length = 0; p.key('k', false, false); assert.match(said.at(-1), /^To Door/); }
    else { assert.equal(log[0], '+ArrowUp', said.join(' | ')); }
    m.ram[0x48] = passage().ram[0x48]; log.length = 0; said.length = 0; tick(6); // but not onto another floor
    assert.ok(!log.some(k => k[0] === '+'), log.join());
    p.key('k', false, false); assert.match(said.at(-1), /^No directions set/);
  }
});

t('somebody without spells who chooses Magic in a battle hears that, and the way back', () => {
  const m = memory('battle-magic'), had = ff.read(m), who = had.choice.who, call = had.team[who].call;
  const command = { ...had, choice: { menu: 'command', who, text: 'Magic' } };
  assert.doesNotMatch(ff.announce(command, had), /knows no spells/);
  m.sram.fill(0, 0x300 + who * 0x40, 0x320 + who * 0x40);
  const none = ff.read(m);
  assert.equal(ff.announce(command, none), `${call} knows no spells. X goes back.`);
  assert.match(ff.announce(none, { ...none, choice: { ...none.choice, text: 'Empty, level 2, 0 left' } }), /^Empty, level 2, 0 left[.]$/, 'moving around in there still talks');
  m.sram[0x300 + who * 0x40 + 9] = 9; // one spell, on another level
  assert.doesNotMatch(ff.announce(command, ff.read(m)), /knows no spells/);
});

test('two shops with one name in a town get numbers that stay, and a shop that is alone does not', () => {
  const m = passage(), said = []; let time = 0;
  const shop = (id, name, steps) => ({ kind: 'Shops', name, id, x: +id.split(' ')[1], y: +id.split(' ')[2], steps });
  let here = [shop('9 1 1', 'Black magic shop', 4), shop('9 2 1', 'Inn', 5), shop('9 5 1', 'Black magic shop', 9)];
  const towns = { ...map, places: () => here.map(p => ({ ...p })) };
  const p = Player.create({ ...ff, team: () => [], read: () => ({ screen: 'map', words: '' }) }, towns, { say: s => { if (s) said.push(s); }, press() {}, release() {}, now: () => time });
  for (let i = 0; i < 4; i++) { time += 50; p.look(m); }
  const names = () => { said.length = 0; p.key('j', false, false); p.key('ArrowDown', false, false); p.key('ArrowDown', false, false); p.key('j', false, false); return said.slice(0, 3).map(s => s.replace(/^Places[.] /, '').split(',')[0]); };
  assert.deepEqual(names(), ['Black magic shop 1', 'Inn', 'Black magic shop 2']);
  here = [here[2], here[1], here[0]]; // now the other one is nearer
  assert.deepEqual(names(), ['Black magic shop 2', 'Inn', 'Black magic shop 1']);
});

test('somebody with a name who steps back while they talk is told when their words close, and nobody else is', () => {
  const run = (id, then) => {
    const m = passage(), said = []; let time = 0, words = '';
    const p = Player.create({ ...ff, team: () => [], read: () => ({ screen: 'map', words }) }, map, { say: (s, now = true) => { if (s) said.push((now ? '' : '+ ') + s); }, press() {}, release() {}, now: () => time });
    const tick = n => { for (let i = 0; i < n; i++) { time += 50; p.look(m); } };
    m.put(0, id, 3, 6, 0x40); m.go(3, 7); tick(10);
    then(m); words = 'Remember me?'; tick(10); words = ''; said.length = 0; tick(20);
    return said;
  };
  const back = m => { m.put(0, 0, 0, 0); m.put(1, 0x02, 3, 5, 0x40); };
  assert.deepEqual(run(0x02, back), ['+ Garland, 2 up.']);
  assert.deepEqual(run(0x02, () => {}), [], 'still in front of you');
  assert.deepEqual(run(0x02, m => m.put(0, 0, 0, 0)), [], 'gone for good');
  assert.deepEqual(run(0x57, m => { m.put(0, 0, 0, 0); m.put(1, 0x57, 3, 5); }), [], 'any bat could be another one');
});
