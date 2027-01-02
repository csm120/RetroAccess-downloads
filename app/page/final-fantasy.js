// Final Fantasy (NES, USA): turns the screen and the game's memory into words.
// read, describe and announce are pure functions of memory, so test/final-fantasy.test.js can run them on recorded screens.
// The names of enemies, items and spells are read from the running game. None of the game's text is in this file.
const FinalFantasy = (() => {
  const NAME = 'Final Fantasy';
  // The help for F1: one key to a line. What works on the screen you are on comes first, then what always works, then the rest.
  const ALWAYS = ['T reads your team.', 'G says your gold.', 'F7 reads the screen again.', 'F8 repeats the last message.', 'F2 saves your spot, anywhere in the game, until you close RetroAccess.', 'F4 goes back to the spot you saved.', 'M or F9 turns the game sound off or on.', 'Minus makes the game sound quieter.', 'Equals makes the game sound louder.', 'F12 checks for a new version of RetroAccess.', 'Control F12 tells what is new in RetroAccess.', 'Alt F4 closes the game.'];
  const WALKING = ['J lists the places you can go.', 'Arrow keys walk.', 'Doors open when you walk into them.', 'Z talks to whoever is in front of you, opens chests, and closes their words.', 'Enter opens the menu.', 'L says where you are.', 'K repeats the directions you asked for.', 'Right Shift changes the order of your team.'];
  const OUTSIDE = 'Outside, W opens a map of the world, and W closes it.';
  const FIGHTING = ['Arrow keys choose what this person does: Fight, Magic, Drink, Item or Run. Any arrow works.', 'Z confirms.', 'After Fight, the arrow keys choose an enemy.', 'Drink is for potions.', 'X goes back.', 'E reads the enemies.'];
  const KEYS = {
    intro: ['the opening story', 'Enter opens the first menu.'],
    title: ['the first menu', 'Up and down choose Continue or New Game.', 'Z confirms.', 'Left and right change the Respond Rate, which is how fast the messages in battles go by. 1 is the slowest, and 8 is the fastest.'],
    party: ['choosing your team', 'Down goes to the next class.', 'Up goes back to the class before.', 'I tells about the class you are on.', 'Arrow keys left and right do the same as up and down.', 'Z confirms it.', 'X goes back to the character before.'],
    ready: ['the finished team', 'Z starts the game.', 'X goes back to the last character.'],
    name: ['typing a name', 'Arrow keys move through the letters.', 'Z types the letter you are on.', 'X erases a letter.'],
    map: ['walking around', ...WALKING],
    places: ['the list of places', 'Up and down move through the list.', 'Left and right change the kind of place, like shops or chests. In a room, the list starts with what is in there.', 'Enter walks there for you, and any key stops. If it is somebody who wanders around, it talks to them too.', 'Shift Enter gives you directions instead.', 'J or X closes the list.'],
    battle: ['battles', ...FIGHTING],
    menu: ['the menu', 'Arrow keys move through the choices.', 'Z opens what you are on.', 'X closes the menu.'],
    gear: ['weapons and armor', 'Arrow keys move through the choices.', 'I tells about the one you are on: who can use it and how good it is.', 'On Equip, Z puts something on or takes it off.', 'On Trade, Z picks something up, and Z again trades it.', 'On Drop, Z throws something away. The game asks first.', 'X goes back.'],
    shop: ['shops', 'Up and down move through the choices.', 'I tells about something for sale: who can use it and how good it is.', 'Z confirms.', 'X goes back, and leaves the shop.'],
    puzzle: ['the number puzzle', 'Arrow keys choose a number.', 'Z slides it toward the gap.', 'L reads the four rows.', 'K finds the gap.', 'X gives up.'],
    order: ['changing the order of the team', 'Up and down choose somebody.', 'Z picks them up, and Z on somebody else trades their places.', 'L reads the whole order.', 'X puts them back, or closes this screen.'],
    world: ['the map of the world', 'J lists every town and cave, and how far away it is.', 'L says where you are.', 'Z closes the map.'],
    other: ['this screen', 'Arrow keys move through the choices.', 'Z confirms, or goes on.', 'X goes back.']
  };
  const VEHICLES = { 4: ['the ship', 'J lists the places you can sail to.', 'Arrow keys sail. Sail into a dock to get off.', 'Hold Z and press X 55 times, and a number puzzle opens. It counts aloud.'],
    8: ['the airship', 'J lists the places you can fly to.', 'Arrow keys fly.', 'Z lands.'] };
  // where: a name from KEYS, or the screen. vehicle: what you are riding outside.
  function help(where, vehicle = 0, first = '') { // first: something to do right now
    const [title, ...here] = (where === 'map' && VEHICLES[vehicle]) || KEYS[where] || KEYS.other;
    const mine = where === 'map' && VEHICLES[vehicle] ? [...here, ...WALKING.slice(4)] : here;
    const starting = /^(intro|title|party|ready|name)$/.test(where);
    const rest = starting ? ALWAYS.slice(2) : [...(where === 'map' ? [OUTSIDE] : []), ...ALWAYS, ...(where === 'map' ? [] : [...WALKING, OUTSIDE].map(k => `On the map: ${k}`)), ...(where === 'battle' ? [] : ['In a battle: E reads the enemies.'])];
    const lines = [...(first ? [first] : []), ...mine, ...rest];
    lines[0] = `Help for ${title}. ${lines[0]}`;
    return lines;
  }
  // A run of bytes that is in the cartridge once: where the hand points in the battle menu. nes.js finds the cartridge by it.
  const MARK = { bytes: [0x60, 0x9E, 0x60, 0xAE, 0x60, 0xBE, 0x60, 0xCE, 0x90, 0x9E, 0x90, 0x9E, 0x90, 0x9E, 0x90, 0x9E, 0xA0, 0x34], at: 0x31F75, size: 0x40000 };

  const ROW = 32, BLANK = 0xFF, HAND = 0xF0;
  const CLASSES = ['Fighter', 'Thief', 'Black Belt', 'Red Mage', 'White Mage', 'Black Mage', 'Knight', 'Ninja', 'Master', 'Red Wizard', 'White Wizard', 'Black Wizard'];
  // What the printed manual told players, checked against the numbers in the game.
  const ABOUT = {
    'Fighter': 'The strongest at the start, and the one who can take the most hits, with 35 HP. Uses most of the swords, axes and hammers, and the heaviest armor. No magic. A good choice for the front of the team, where the enemies hit the most.',
    'Thief': 'Quick and very lucky, with 30 HP. Good at running away from battles. Uses light swords, knives and light armor, so the hits are weaker than the Fighter\'s at first. No magic.',
    'Black Belt': 'A fighter who needs no weapon, with 33 HP. Bare hands get twice as many hits and grow stronger with every level, so this one costs little to dress. Uses very little armor. No magic.',
    'Red Mage': 'A little of everything, with 30 HP. Learns many of the white and black spells, but not the strongest ones, and uses many of the swords and some armor. Not the best at any one thing.',
    'White Mage': 'The healer, with 28 HP. White magic heals the team, protects it, and hurts the undead. Uses hammers and only the lightest armor, so the back of the team is the safest place.',
    'Black Mage': 'The attacker by magic, with 25 HP, the fewest of all. Black magic burns, freezes and shocks the enemies, often all of them at once. Uses knives and the lightest armor, so the back of the team is the safest place.'
  };
  const about = name => ABOUT[name] ? `${name}. ${ABOUT[name]}` : '';
  const CLASS_ON_SCREEN = {
    'FIGHTER': 'Fighter', 'THIEF': 'Thief', 'Bl.BELT': 'Black Belt',
    'RedMAGE': 'Red Mage', 'Wh.MAGE': 'White Mage', 'Bl.MAGE': 'Black Mage'
  };
  const PUNCTUATION = { "'": 'apostrophe', ',': 'comma', '.': 'period', '-': 'dash', '..': 'dot dot', '!': 'exclamation point', '?': 'question mark', ' ': 'space' };
  // Small pictures that are part of a name on the screen.
  const PICTURES = { 0xD4: 'sword', 0xD5: 'hammer', 0xD6: 'knife', 0xD7: 'axe', 0xD8: 'staff', 0xD9: 'nunchucks', 0xDA: 'armor', 0xDB: 'shield',
    0xDC: 'helmet', 0xDD: 'gauntlet', 0xDE: 'bracelet', 0xDF: 'shirt', 0xE1: 'potion' };
  // Names the game had to shorten, or that run together.
  const WHOLE = { SLEP: 'Sleep', LIT: 'Lightning', ALIT: 'Anti-lightning', INVS: 'Invisible', TMPR: 'Temper', HRM: 'Harm', CUR: 'Cure', AFIR: 'Anti-fire', FIR: 'Fire',
    LOK: 'Lock', AICE: 'Anti-ice', AMUT: 'Anti-mute', SLP: 'Sleep', CONF: 'Confuse', HEL: 'Heal', SLO: 'Slow', INV: 'Invisible', QAKE: 'Quake', ARUB: 'Anti-rub', BRAK: 'Break',
    SABR: 'Saber', BLND: 'Blind', LIF: 'Life', XFER: 'Transfer', WMAGIC: 'White magic', BMAGIC: 'Black magic', Wz: 'Wizard', Fr: 'Frost', Wr: 'Were', 'R.': 'Red',
    GOL: 'Golem', ZombieD: 'Zombie Dragon', HP: 'HP', MP: 'MP', TNT: 'TNT', 'OK?': 'OK?' };

  const isBorder = t => t >= 0xF7 && t <= 0xFE;
  function tileText(t) {
    if (t >= 0x80 && t <= 0x89) return String(t - 0x80);
    if (t >= 0x8A && t <= 0xA3) return String.fromCharCode(65 + t - 0x8A);
    if (t >= 0xA4 && t <= 0xBD) return String.fromCharCode(97 + t - 0xA4);
    return { 0x7A: '/', 0xBE: "'", 0xBF: ',', 0xC0: '.', 0xC2: '-', 0xC3: '..', 0xC4: '!', 0xC5: '?', 0xE0: '%' }[t] || ' ';
  }
  const tilesOf = s => [...s].map(c => {
    const n = c.charCodeAt(0);
    return c === ' ' ? BLANK : c >= 'a' ? 0xA4 + n - 97 : c >= 'A' ? 0x8A + n - 65 : 0x80 + n - 48;
  });
  const squeeze = s => s.replace(/\s+/g, ' ').trim();
  const join = (...parts) => parts.filter(Boolean).join(' ');

  const row = (nt, r) => nt.subarray(r * ROW, (r + 1) * ROW);
  const rowText = (nt, r) => squeeze(Array.from(row(nt, r), tileText).join(''));
  const cells = (nt, r, from, to) => Array.from(row(nt, r).subarray(from, to));
  // The text in each box that crosses a row, left to right.
  function boxes(nt, r) {
    const out = [];
    let part = '';
    for (const t of row(nt, r)) {
      if (isBorder(t)) { if (part.trim()) out.push(part.trim()); part = ''; } else part += tileText(t);
    }
    if (part.trim()) out.push(part.trim());
    return out;
  }
  function hand(sprites) {
    for (let i = 0; i < 256; i += 4) {
      if (sprites[i + 1] === HAND && sprites[i + 5] === HAND + 2 && sprites[i + 9] === HAND + 1 && sprites[i] < 0xEF) return { x: sprites[i + 3], y: sprites[i] };
      if (sprites[i + 1] === HAND && sprites[i + 5] === HAND + 1 && sprites[i + 9] === HAND + 2 && sprites[i] < 0xEF) return { x: sprites[i + 3], y: sprites[i] };
    }
    return null;
  }

  // "GrIMP" to "Gr Imp", "Iron  (sword)" to "Iron sword", "FIR2" to "Fire 2".
  function spoken(tiles) {
    let s = '';
    for (const t of tiles) s += PICTURES[t] ? ` ${PICTURES[t]} ` : tileText(t);
    return tidy(s);
  }
  function tidy(s) {
    s = squeeze(s).replace(/([a-z.])([A-Z]{2,})/g, '$1 $2').replace(/([A-Z]{2,})(\d)/g, '$1 $2');
    return s.split(' ').map(w => WHOLE[w] || (/^[A-Z]{2,}[!.,?]*$/.test(w) ? w[0] + w.slice(1).toLowerCase() : w)).join(' ');
  }
  // A name from one of the cartridge's tables: a list of two-byte addresses, each of text that ends at a zero.
  function named(m, bank, table, n) {
    const p = m.rom(bank, table + n * 2), text = m.rom(bank, p[0] | p[1] << 8);
    return spoken(text.subarray(0, Math.max(0, text.subarray(0, 16).indexOf(0))));
  }
  const itemName = (m, n) => named(m, 0xA, 0xB700, n);
  const enemyName = (m, n) => named(m, 0xB, 0x94E0, n).replace(/ D$/, ' Dragon').replace(/ W$/, ' Worm').replace(/ T$/, ' Tiger');
  const WEAPONS = 0x1C, ARMOR = 0x44, SPELLS = 0xB0;

  const two = (a, at) => a[at] | a[at + 1] << 8;
  // What each spell does, eight to a level: four white, four black. The chart in the game's box told players this much.
  const SPELL_WORDS = [
    'Heals a little', 'Hurts the undead', 'Raises defense', 'Makes dodging easier', 'Fire damage', 'Puts to sleep', 'Meant to make an enemy easier to hit', 'Lightning damage',
    'Cures blindness', 'Silences magic', 'Protects from lightning', 'Makes dodging easier', 'Ice damage', 'Blinds', 'Makes weapons stronger', 'Slows, for fewer hits',
    'Heals more', 'Hurts the undead more', 'Protects from fire', 'Heals a little', 'Stronger fire damage', 'Paralyzes', 'Stronger lightning damage', 'Meant to make enemies easier to hit',
    'Cures poison', 'Scares enemies away', 'Protects from ice', 'Cures silence', 'Puts to sleep', 'Gives more hits', 'Confuses', 'Stronger ice damage',
    'Heals a lot', 'Brings back somebody who has fallen, outside of battle', 'Hurts the undead a lot', 'Heals more', 'The strongest fire damage', 'Poison smoke', 'Goes back one floor in a dungeon', 'Slows, for fewer hits',
    'Cures being turned to stone, outside of battle', 'Leaves a dungeon', 'Raises defense', 'Makes dodging easier', 'The strongest lightning damage', 'Erases', 'Earthquake', 'Paralyzes',
    'Heals completely', 'Hurts the undead the most', 'Protects from magic', 'Heals a lot', 'The strongest ice damage', 'Shatters', 'Makes weapons stronger', 'Blinds',
    'Brings back somebody who has fallen, with all their HP, outside of battle', 'Strong against evil', 'Protects from everything', 'Takes away protection', 'Tremendous heat', 'Paralyzes', 'Sends away to another dimension', 'Erases'
  ];
  const ON = { 1: 'all enemies', 2: 'one enemy', 4: 'the one who casts it', 8: 'the whole team', 16: 'one person' };
  const ITEM_WORDS = { 0x16: 'Gives the team some HP and saves the game. Use it outside, on the world map.', 0x17: 'Gives the team more HP than a Tent and saves the game. Use it outside, on the world map.',
    0x18: 'Gives the team a lot of HP, saves the game, and then gives their magic back. Use it outside, on the world map.', 0x19: 'Gives one person some HP.', 0x1A: 'Cures poison.', 0x1B: 'Cures somebody who was turned to stone.' };
  // can: whether a class, by number, can. A new class is six further on.
  function whoCan(m, can, verb) {
    const t = team(m), cls = i => m.sram[0x100 + i * 0x40], now = t.filter((_, i) => can(cls(i))), later = t.filter((_, i) => cls(i) < 6 && !can(cls(i)) && can(cls(i) + 6));
    const list = l => l.map(h => h.call).join(', ').replace(/, ([^,]*)$/, ' and $1');
    const first = now.length === 4 ? `Everybody on your team can ${verb}.` : now.length ? `${list(now)} can ${verb}.` : `Nobody on your team can ${verb}${later.length ? ' yet' : ''}.`;
    return join(first, !now.length && later.length && `${list(later)} can after a class change, later in the game.`);
  }
  // Something for sale, by its number: who can use it and how good it is. All of it comes from the cartridge.
  function aboutGoods(m, n) {
    const name = itemName(m, n), start = name ? name + '.' : '';
    const allowed = table => c => !(two(m.rom(0xE, table), 0) & (0x800 >> c));
    if (n >= WEAPONS && n < ARMOR) {
      const d = m.rom(0xC, 0x8000 + (n - WEAPONS) * 8);
      return join(start, whoCan(m, allowed(0xBF50 + (n - WEAPONS) * 2), 'use it'), `Damage ${d[1]}.`, d[0] && `Hit chance plus ${d[0]} percent.`);
    }
    if (n >= ARMOR && n < ARMOR + 40) {
      const d = m.rom(0xC, 0x8140 + (n - ARMOR) * 4);
      return join(start, whoCan(m, allowed(0xBFA0 + (n - ARMOR) * 2), 'wear it'), `Takes ${d[1]} off each hit.`, d[0] && `Dodging minus ${d[0]} percent.`);
    }
    if (n >= SPELLS && n < SPELLS + 64) {
      const s = n - SPELLS, on = ON[m.rom(0xC, 0x81E0 + s * 8)[3]], can = c => !(m.rom(0xE, two(m.rom(0xE, 0xAD00 + c * 2), 0))[s >> 3] & (0x80 >> (s & 7)));
      return join(start, SPELL_WORDS[s] + (on && !/dungeon/.test(SPELL_WORDS[s]) ? `, ${on}.` : '.'), whoCan(m, can, 'learn it'));
    }
    return join(start, ITEM_WORDS[n] || 'There is nothing more to tell about it here.');
  }
  const gold = m => two(m.sram, 0x1C) | m.sram[0x1E] << 16;
  const AILMENTS = [[1, 'dead'], [2, 'turned to stone'], [4, 'poisoned'], [8, 'blind'], [16, 'paralyzed'], [32, 'asleep'], [64, 'silenced'], [128, 'confused']];
  const ailments = a => AILMENTS.filter(([bit]) => a & bit).map(([, word]) => word).join(', ');
  // The game keeps levels and ailments one way on the map and another way during a fight.
  function team(m, fighting = false) {
    const list = [0, 1, 2, 3].map(i => {
      const at = 0x100 + i * 0x40, s = m.sram;
      return { name: squeeze(Array.from(s.subarray(at + 2, at + 6), tileText).join('')), job: CLASSES[s[at]] || '', ail: fighting ? s[at + 1] : [0, 1, 2, 4][s[at + 1] & 3], hp: two(s, at + 10), max: two(s, at + 12), level: s[at + 0x26] + (fighting ? 0 : 1) };
    });
    // Two heroes can have the same name. Then the class says which one, and then the place in line.
    for (const h of list) {
      const same = list.filter(o => o.name === h.name);
      h.call = same.length < 2 ? h.name : same.filter(o => o.job === h.job).length < 2 ? `${h.name} ${h.job}` : `${h.name} ${h.job} ${list.indexOf(h) + 1}`;
    }
    return list;
  }
  const fullCall = h => h.call === h.name ? `${h.name}, ${h.job}` : h.call;
  const health = h => `${h.hp} of ${h.max} HP` + (h.ail ? ', ' + ailments(h.ail) : '');
  const teamWords = (m, fighting) => team(m, fighting).map(h => `${fullCall(h)}, level ${h.level}, ${health(h)}.`).join(' ');

  // Finds the NES screen in the emulator's memory. Only the live screen has both lines this far apart.
  const ANCHORS = [
    { at: [3, 5], text: 'The world is veiled', also: { at: [25, 6], text: 'each holding an ORB' } },
    { at: [12, 12], text: 'CONTINUE', also: { at: [17, 12], text: 'NEW GAME' } }
  ];
  const offset = a => a.at[0] * ROW + a.at[1];
  const matches = (h, at, tiles) => tiles.every((t, i) => h[at + i] === t);
  function locate(heap) {
    for (const a of ANCHORS) {
      const first = tilesOf(a.text), second = tilesOf(a.also.text);
      for (let i = heap.indexOf(first[0]); i !== -1; i = heap.indexOf(first[0], i + 1)) {
        const base = i - offset(a);
        if (base >= 0 && matches(heap, i, first) && matches(heap, base + offset(a.also), second)) return base;
      }
    }
    return -1;
  }

  // The words to the right of the hand, up to the edge of the box or a wide gap.
  function atHand(nt, h, most = 20) {
    const r = Math.round(h.y / 8), out = [];
    let c = (h.x >> 3) + 2, blanks = 0;
    while (c < ROW && (nt[r * ROW + c] === BLANK || isBorder(nt[r * ROW + c])) && c < (h.x >> 3) + 6) c++;
    for (; c < ROW && out.length < most; c++) {
      const t = nt[r * ROW + c];
      if (isBorder(t) || (blanks = t === BLANK ? blanks + 1 : 0) > 2) break;
      out.push(t);
    }
    return spoken(out);
  }
  // Every complete box with words in it: { r, c, text }.
  function allBoxes(nt, top = 0, bottom = 30) {
    const out = [], at = (r, c) => nt[r * ROW + c];
    for (let r = top; r < bottom; r++) for (let c = 0; c < ROW; c++) {
      if (at(r, c) !== 0xF7) continue;
      let w = c + 1, h = r + 1;
      while (w < ROW && at(r, w) === 0xF8) w++;
      while (h < 30 && at(h, c) === 0xFA) h++;
      if (w >= ROW || at(r, w) !== 0xF9 || (at(h, c) !== 0xFC && at(h, c) !== 0xF7)) continue; // F7: the next box covers this one's bottom edge
      const lines = [];
      for (let k = r + 1; k < h; k++) lines.push(spoken(cells(nt, k, c + 1, w)));
      const text = lines.filter(Boolean).join(' ');
      if (/[a-z\d]/i.test(text)) out.push({ r, c, text }); // not a dot left in a box that is being wiped
    }
    return out;
  }

  // ---- Battles ----
  // The old battle screen stays in memory afterward, so a battle is known by the four heroes' pictures down the right side.
  const SEATS = [[4, 0x30], [10, 0x48], [16, 0x60], [22, 0x78]];
  function isBattle(m) {
    const s = m.sprites;
    return SEATS.every(([slot, y]) => (s[slot * 4] === y || s[slot * 4] === y + 8) && s[slot * 4 + 3] >= 0x70 && s[slot * 4 + 3] <= 0xC0) && sidePanels(m);
  }
  // Each hero has a small box there. What is in it changes: HP, or what is wrong with them.
  const sidePanels = m => [9, 15, 21, 27].filter(r => m.screen[r * ROW + 25] === 0xFC && m.screen[r * ROW + 30] === 0xFE).length >= 3;
  const COMMANDS = ['Fight', 'Magic', 'Drink', 'Item'];
  // Enemies in the order the game's hand goes through them, for each kind of line-up.
  const LINEUPS = [[1, 0, 2, 4, 3, 5, 7, 6, 8], [0, 1, 2, 3], [0, 1, 3, 2, 4, 6, 5, 7], [0], [0]];
  function enemies(m) {
    const ids = m.sram.subarray(0xBB7, 0xBC0), order = LINEUPS[m.sram[0xC92]] || LINEUPS[0];
    return order.map(slot => ({ slot, id: ids[slot] })).filter(e => e.id !== 0xFF).map(e => ({ ...e, name: enemyName(m, e.id) }));
  }
  // What the hand is on, from where it points: every battle menu has places of its own.
  function battleChoice(m, h) {
    const s = m.sram, who = s[0xB7A] & 3, heroes = team(m, true);
    if (h.y >= 0x9C && (h.x === 0x60 || h.x === 0x90)) return { menu: 'command', who, text: h.x === 0x90 ? 'Run' : COMMANDS[(h.y - 0x9E) >> 4] };
    if (h.y >= 0xA0) {
      const line = (h.y - 0xA6) >> 4;
      if (h.x === 0x18) return { menu: 'drink', who, text: `${line ? 'Pure' : 'Heal'} potion, ${s[line ? 0xBB0 : 0xBAF]} left` };
      if (h.x === 0x10 || h.x === 0x58) {
        const armor = h.x === 0x58, n = s[0x118 + who * 0x40 + (armor ? 4 : 0) + line] & 0x7F;
        return { menu: 'item', who, text: n ? itemName(m, (armor ? ARMOR : WEAPONS) + n - 1) : 'Empty' };
      }
      const col = [0x20, 0x48, 0x70].indexOf(h.x);
      if (col >= 0) {
        // In a battle a spell's number counts through all the levels, 1 to 64.
        const level = (s[0xAF8] & 1) * 4 + line, spell = s[0x300 + who * 0x40 + level * 4 + col], left = s[0x320 + who * 0x40 + level];
        const none = !s.subarray(0x300 + who * 0x40, 0x320 + who * 0x40).some(Boolean);
        return { menu: 'magic', who, text: `${spell ? itemName(m, SPELLS + spell - 1) : 'Empty'}, level ${level + 1}, ${left} left`, ...(none ? { none } : {}) };
      }
      return null;
    }
    if (h.x >= 0x80) {
      const i = [0x34, 0x4C, 0x64, 0x7C].indexOf(h.y);
      return i < 0 ? null : { menu: 'hero', who, text: `${heroes[i].call}, ${health(heroes[i])}` };
    }
    return { menu: 'enemy', who, slot: s[0xB7B] };
  }
  // The boxes that say what is happening, by where they are: who, with what, to whom, how much, and anything else.
  function battleBoxes(nt) {
    const out = {};
    for (const b of allBoxes(nt, 17, 30)) {
      if (b.c >= 25) continue;
      const key = b.r <= 20 ? (b.c < 8 ? 'who' : 'what') : b.r <= 23 ? (b.c < 8 ? 'whom' : 'result') : 'note';
      out[key] = join(out[key], b.text);
    }
    return out;
  }
  function readBattle(m) {
    const h = hand(m.sprites), s = m.sram;
    const left = enemies(m); // with nobody left the fight is over, and the game has put the team back to the way it is on the map
    const now = { screen: 'battle', enemies: left, team: team(m, left.length > 0).map(({ call, job, name, hp, max, ail }) => ({ call, job, name, hp, max, ail })) };
    const choice = h && battleChoice(m, h);
    if (choice) return { ...now, choice };
    // The hand leaves the menus while the round plays out. Then the lower boxes are messages, unless the menu is still drawn there.
    const menu = /\bITEM\b/.test([...Array(12)].map((_, i) => rowText(m.screen, 18 + i)).join(' '));
    return { ...now, boxes: menu ? {} : battleBoxes(m.screen), attacker: s[0xC89], defender: s[0xC8A] };
  }

  // ---- Walking about ----
  // On the map the player is always drawn first, in the middle of the screen. In a forest the lower half is hidden at F4.
  // On the ship, a bridge and a canal in view are drawn before the player.
  function isMap(m) {
    const s = m.sprites, top = m.ram[0x42] === 2 ? 0x70 : 0x60; // the canoe has the highest tiles
    const player = i => s[i + 1] < top && s[i + 3] === 0x70 && s[i + 11] === 0x78 && s[i] >= 0x40 && s[i] <= 0x70 && s[i + 8] === s[i] && (s[i + 4] === s[i] + 8 || s[i + 4] === 0xF4);
    return player(0) || (m.ram[0x42] === 4 && !(m.ram[0x2D] & 1) && [16, 32].some(i => s[i + 1] >= 0x20 && s[i + 1] < 0x30 && player(i)));
  }
  // Old pictures stay in screen memory, out of view, after the map is back. What the game is running settles which one is real:
  // the first things on the processor's stack are the places in the main loop that each part was called from.
  const called = (m, ...froms) => froms.every((a, i) => two(m.ram, 0x1FE - i * 2) === a);
  const FROM_MAP = 0xC105;
  // In a town, castle or cave. Every flight of stairs leaves five numbers and the place it was called from.
  const indoors = (m, ...froms) => {
    if (!called(m, FROM_MAP, 0xC211)) return false;
    let at = 0x1FA;
    while (at > 0x110 && two(m.ram, at) !== froms[0] && two(m.ram, at - 5) === 0xC990) at -= 7;
    return froms.every((a, i) => two(m.ram, at - i * 2) === a);
  };
  const running = {
    bridge: m => called(m, FROM_MAP, 0xC156),
    puzzle: m => called(m, 0xC108, 0xC28C),
    world: m => called(m, FROM_MAP, 0xC1B3),
    shop: m => called(m, FROM_MAP, 0xC172) || indoors(m, 0xC911), // the first one is the caravan
    menu: m => called(m, FROM_MAP, 0xC196) || indoors(m, 0xC8F4, 0xCA43),
    ending: m => m.ram[0x2D] & 1 && m.ram[0x48] === 59 && m.ram[0x57] === 0xD // the last floor, and the part of the cartridge with the story
  };
  // The story at the bridge, and the ending, are told in one box that is always in the same place. The pictures of the
  // people from the map are still in memory then, so this is asked before isMap.
  const isStory = nt => [[4, 4, 0xF7], [4, 21, 0xF9], [15, 4, 0xFC], [15, 21, 0xFE]].every(([r, c, tile]) => nt[r * ROW + c] === tile);
  // The credits have capitals of their own, from tile 20.
  // The last picture is drawn with a hundred tiles in order, the same numbers as the letters.
  const isTheEnd = nt => [...Array(10)].every((_, i) => nt[5 * ROW + 8 + i] === 0x80 + i && nt[6 * ROW + 8 + i] === 0x8A + i);
  const story = nt => isTheEnd(nt) ? 'The End.' : [...Array(10)].map((_, i) => spoken(cells(nt, 5 + i, 5, 21).map(t => t >= 0x20 && t <= 0x39 ? t + 0x6A : t))).filter(Boolean).join(' ').replace(/^[^A-Za-z]*$/, '');
  // People's words are drawn on the half of screen memory that is out of view, and then slid open over the map.
  // They stay there after the box closes, so this looks at how far open it is. The map scrolls, so they can start anywhere.
  function dialogue(m) {
    const r0 = m.ram, OPEN = 0x60;
    if (r0[0x1B] !== OPEN || r0[0x1A] !== (r0[0xFF] ^ 1)) return '';
    const flat = new Uint8Array(30 * ROW), left = ((r0[0x29] ^ 16) & 31) * 2, top = r0[0x2F] * 2;
    for (let r = 0; r < 16; r++) for (let c = 0; c < ROW; c++) {
      const x = (left + c) & 63;
      flat[r * ROW + c] = m.screen[(x >> 5) * 0x400 + (top + r) % 30 * ROW + (x & 31)];
    }
    return allBoxes(flat, 0, 12).filter(b => b.r < 4).map(b => b.text).join(' ');
  }

  // ---- Screens that are pictures ----
  // The number puzzle on the ship: fifteen numbers in four rows of four, and a gap. It is in the box the story is told in,
  // with a smaller box inside.
  const isPuzzle = nt => isStory(nt) && [[5, 8, 0xF7], [5, 17, 0xF9], [14, 8, 0xFC], [14, 17, 0xFE]].every(([r, c, tile]) => nt[r * ROW + c] === tile);
  function readPuzzle(m) {
    const tiles = Array.from(m.ram.subarray(0x300, 0x310));
    return new Set(tiles).size === 16 && Math.max(...tiles) === 15 ? { screen: 'puzzle', tiles, at: m.ram[0x62] & 15 } : null;
  }
  const square = i => `row ${(i >> 2) + 1}, column ${(i & 3) + 1}`;
  const gapWords = s => `Gap, ${square(s.tiles.indexOf(0))}.`;
  // Which way the number at a place would go: toward the gap, when they are in the same row or column.
  function slides(s, i = s.at) {
    const gap = s.tiles.indexOf(0);
    return gap === i ? '' : (gap & 3) === (i & 3) ? (gap > i ? 'down' : 'up') : gap >> 2 === i >> 2 ? (gap > i ? 'right' : 'left') : '';
  }
  const pieceWords = s => `${s.tiles[s.at] || 'Gap'}, ${square(s.at)}${slides(s) ? `, slides ${slides(s)}` : ''}.`;
  const puzzleRows = s => [0, 1, 2, 3].map(r => `Row ${r + 1}: ${s.tiles.slice(r * 4, r * 4 + 4).map(n => n || 'gap').join(', ')}.`).join(' ');
  // The game's own test: each number is one more than the one before. The gap counts as 0, so it can be first or last.
  const solved = s => s.tiles.slice(1, 15).every((n, i) => n === s.tiles[i] + 1);
  const SOLVED = 'Solved! You win 100 gold. Press Z.';

  // Select: the four heroes in a tall box, to change their order.
  const isOrder = nt => [[5, 10, 0xF7], [5, 23, 0xF9], [23, 10, 0xFC], [23, 23, 0xFE]].every(([r, c, tile]) => nt[r * ROW + c] === tile);
  function readOrder(m) {
    const r = m.ram, mode = r[0x63], slots = [0, 1, 2, 3].map(i => r[0x301 + i * 8] >> 6), heroes = team(m);
    if ((mode !== 0 && mode !== 2) || new Set(slots).size !== 4) return null; // the pictures are changing places
    return { screen: 'order', slots, heroes: slots.map((n, i) => ({ call: fullCall(heroes[n]), fallen: r[0x300 + i * 8] ? ailments(heroes[n].ail & 3) || 'fallen' : '' })), at: r[0x61] >> 3 & 3, held: mode ? r[0x62] >> 3 & 3 : -1 };
  }
  const inOrder = (s, i) => `${i + 1}, ${s.heroes[i].call}${s.heroes[i].fallen ? `, ${s.heroes[i].fallen}` : ''}.`;
  const allInOrder = s => s.heroes.map((_, i) => inOrder(s, i)).join(' ');

  // X and Select: a picture of the whole world. It is known by its title, which is there before the land is drawn.
  const isWorld = nt => [0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x60, 0x61].every((t, i) => nt[3 * ROW + 12 + i] === t) && nt[2 * ROW + 2] === 1;

  // ---- Everything drawn as boxes: the menu, shops and so on ----
  const ORBS = ['fire', 'water', 'air', 'earth'];
  const orbs = m => ORBS.filter((_, i) => m.sram[0x32 + i]);
  const MENU = ['Item', 'Magic', 'Weapon', 'Armor', 'Status'];
  // Which part of the weapon or armor screen is waiting for a key, from the place in the game that it was called from.
  // The hands there flicker, and are gone half the time when two are drawn or when the game asks if you are sure.
  function gearPart(m) {
    const word = i => m.ram[i] << 8 | m.ram[i - 1];
    for (let i = 0x1FF; i > 0x103; i--) { // every pair of stairs leaves something on the stack, so this can be far down
      if (word(i) === 0xBAF9) return 'mode';
      if (word(i) === 0xBB0A) return { 0xBB8A: 'equip', 0xBB39: 'trade', 0xBB55: 'with', 0xBBC6: 'drop', 0xBBF1: 'sure' }[word(i - 2)] || '';
    }
    return '';
  }
  const SHOPS = { Weapon: 'Weapon shop', Armor: 'Armor shop', 'White magic': 'White magic shop', 'Black magic': 'Black magic shop', Clinic: 'Clinic', Inn: 'Inn', Item: 'Item shop' };
  function shopNumber(m) {
    const n = m.ram[0x51];
    return n === 70 ? 'Caravan' : Object.values(SHOPS)[Math.floor((n - 1) / 10)] || 'Shop';
  }
  // Shopkeepers' words are broken to fit a narrow box: "Some-" on one line and "thing" on the next.
  const mend = lines => lines.join(' ').replace(/- /g, '');
  // The inn's last words are about the buttons of the old console, and the game says them even to somebody who didn't stay.
  // What it saved is a copy, 1024 bytes further on, all but three check bytes, 253 to 255.
  function innWords(m, said, shop) {
    const price = m.ram[0x300] | m.ram[0x301] << 8, have = gold(m);
    const short = `Your game is not saved. A night here costs ${price} gold and you have ${have}. Battles outside pay gold. Press Z to leave the inn.`;
    const poor = shop === 'Inn' && /^You can.t afford/.test(said);
    if (/^Don't forget/.test(said)) return join('Your game is saved, and HP and magic are restored.', ...team(m).filter(h => h.ail).map(h => `${fullCall(h)} is still ${ailments(h.ail)}.`), 'Press Z.');
    if (!poor && !/^Hold Reset/.test(said)) return said;
    let same = [0, 1].every(i => m.ram[0x27 + i] === m.sram[0x410 + i]); // where you are in the world
    for (let i = 0; same && i < 0x400; i++) if ((i < 0xFD || i > 0xFF) && m.sram[i] !== m.sram[0x400 + i]) same = false;
    if (same) return join(poor && said, 'Your game is saved. Press Z to leave the inn.');
    return poor ? join(said, short) : have < price ? short : 'Your game is not saved. To save, come back in and choose Yes twice. Press Z to leave the inn.';
  }
  function readMenu(m, h) {
    const nt = m.screen;
    if (sidePanels(m)) return null; // a battle, in a moment when somebody isn't drawn
    const shopping = running.shop(m);
    if (!shopping && !running.menu(m)) return null; // the picture of one that is being left
    if (/ITEM/.test(rowText(nt, 18)) && / G\b/.test(rowText(nt, 12))) {
      if (!h) return null;
      if (h.x === 0x10) return { screen: 'menu', choice: MENU[(h.y - 0x90) >> 4] || '', gold: gold(m), orbs: orbs(m) };
      const t = team(m)[(h.x >= 0x80 ? 1 : 0) + (h.y >= 0x60 ? 2 : 0)];
      return { screen: 'menu', hero: `${fullCall(t)}, level ${t.level}, ${health(t)}`, gold: gold(m) };
    }
    if (/EQUIP.*TRADE.*DROP/.test(rowText(nt, 3))) {
      const armor = m.ram[0x66] === 0x1C, gear = { screen: 'gear', armor }, part = gearPart(m);
      if (!part) return null;
      if (part === 'mode') return { ...gear, mode: ['Equip', 'Trade', 'Drop'][m.ram[0x64]] };
      const at = m.ram[0x62] & 15, t = team(m)[at >> 2], n = m.ram[0x300 + at]; // this screen works on a copy, and puts it back when you leave
      return { ...gear, hero: t.call, slot: (at & 3) + 1, thing: n & 0x7F && (armor ? ARMOR : WEAPONS) + (n & 0x7F) - 1, all: [...m.ram.subarray(0x300, 0x310)].join(), item: n & 0x7F ? itemName(m, (armor ? ARMOR : WEAPONS) + (n & 0x7F) - 1) : 'Empty', worn: (n & 0x80) !== 0,
        ...(part === 'sure' && { sure: true }), held: part === 'with' ? m.ram[0x63] & 15 : -1 };
    }
    if (/EXP\.POINTS/.test(rowText(nt, 10))) return { screen: 'status', text: statusWords(nt, team(m)) };
    if (nt[4 * ROW + 1] === 0xF7 && nt[24 * ROW + 18] === 0xF7 && nt[2 * ROW + 12] === 0xF7) {
      if (!shopping) return null;
      const lines = [];
      for (let r = 5; r < 15; r++) lines.push(spoken(cells(nt, r, 2, 9)));
      const title = spoken(cells(nt, 4, 13, 19)), shop = { screen: 'shop', shop: SHOPS[title] || shopNumber(m), message: innWords(m, mend(lines.filter(Boolean)), SHOPS[title] || shopNumber(m)), gold: gold(m) };
      if (!h) return { ...shop, choice: '', item: 0 };
      let choice = atHand(nt, h, 8), person = false;
      const onGoods = h.x >= 0x98;
      if (h.x >= 0x98) { // the list of goods has each price under its name
        const price = spoken(cells(nt, Math.round(h.y / 8) + 2, 23, 31)), [, level, cost] = price.match(/^(?:L ?)?(\d )?(\d+)$/) || [];
        choice = cost ? `${choice}, ${level ? `level ${level.trim()}, ` : ''}${cost} gold` : join(choice, price);
      } else if (team(m).some(t => t.name && tidy(t.name) === choice)) {
        const t = team(m).filter(h => shop.shop !== 'Clinic' || h.ail & 1)[(Math.round(h.y / 8) - 20) >> 1]; // the clinic lists only the fallen
        if (t) choice = `${t.call}, ${health(t)}`;
        person = true;
      }
      // What is for sale: the one at the hand, or the one that was picked, while the game asks about it.
      const goods = [...m.ram.subarray(0x300, 0x305)], picked = m.ram[0x30C];
      const asked = /^(Yes|No)$/.test(choice) || (person && /take it/.test(shop.message));
      const item = /^(Inn|Clinic)$/.test(shop.shop) ? 0 : onGoods ? goods[m.ram[0x62]] || 0 : asked && goods.includes(picked) ? picked : 0;
      return { ...shop, choice, item, ...(onGoods && { onGoods }) };
    }
    if (shopping) return null; // only part of it is there
    const first = tidy((team(m)[0] || {}).name || ''), all = allBoxes(nt);
    if (first && all.some(b => b.text.startsWith(first) && /^ \d+ HP\b/.test(b.text.slice(first.length)))) return null; // part of the menu, coming or going
    // The row of everyone's names and HP says nothing that T and choosing a person don't say better.
    const list = all.filter(b => !(first && b.text.startsWith(first) && /(\/ *\d+ *){2}/.test(b.text)));
    // Only the team left on the screen, and no hand: a potion or a spell has worked, and the game waits for a button.
    if (!list.length) return all.length && !h ? { screen: 'healed' } : null;
    const packed = /^ITEM\b/.test(rowText(nt, 3)); // items are three to a row, close together
    let choice = h ? atHand(nt, h, packed ? 8 : 20).replace(/ (\d+)$/, ', $1') : '';
    const level = h && /L1 \d\/\d/.test(rowText(nt, 5)) && rowText(nt, Math.round(h.y / 8)).match(/L(\d) (\d)\/(\d)/);
    if (level) choice = `${choice || 'Empty'}, level ${level[1]}, ${level[2]} of ${level[3]} left`;
    const t = h && team(m)[Math.floor((h.x >> 3) / 7)]; // who to use it on: four names in a row
    const levels = [...Array(8)].map((_, i) => rowText(nt, 5 + i * 2));
    if (/^L1 \d\/\d/.test(levels[0])) { // the spells of one person
      const who = list.find(b => team(m).some(t => t.name && tidy(t.name) === b.text)), call = who && team(m).find(t => t.name && tidy(t.name) === who.text).call;
      if (who) who.text = call;
      const counts = levels.map(l => l.match(/^L(\d) (\d)\/\d$/)), can = counts.filter(c => c && c[2] > 0).map(c => `${c[2]} at level ${c[1]}`);
      if (who && !h && counts.every(Boolean)) return { screen: 'boxes', boxes: [`${call} knows no spells.${can.length ? ` Can cast ${can.join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : ''} X goes back`], choice: '' };
    }
    if (t && t.name && choice === tidy(t.name)) choice = `${t.call}, ${health(t)}`;
    return { screen: 'boxes', boxes: list.map(b => b.text.replace(/Push A\W*Yes Push B\W*No/i, 'Press Z for yes, X for no').replace(/\bHp\b/g, 'HP')), choice };
  }
  const STATUS = [[/\bLev\b(?! Up)/, 'level'], [/Exp\. Points/, 'Experience'], [/For Lev Up/, 'Needed for next level'], [/Str\./, 'Strength'], [/Agl\./, 'Agility'],
    [/Int\./, 'Intelligence'], [/Vit\./, 'Vitality'], [/%/g, 'percent']];
  function statusWords(nt, heroes) {
    const out = [];
    for (let r = 4; r < 28; r++) {
      const line = boxes(nt, r).map(tidy).join(', ');
      if (/\w/.test(line)) out.push(line);
    }
    const text = STATUS.reduce((s, [from, to]) => s.replace(from, to), out.join('. ') + '.'), h = heroes.find(t => t.name && text.startsWith(tidy(t.name)));
    return h ? h.name + text.slice(tidy(h.name).length) : text;
  }

  // m: the memory, from Nes.view. Before the game's own memory is found it has only screen and sprites.
  // Returns what is on screen, or null while the screen is changing or is one we don't know.
  function read(m) {
    const nt = m.screen, h = hand(m.sprites);
    // First, because the title menu and other old screens can still be in memory behind the map.
    if (m.ram) {
      if (isBattle(m)) return readBattle(m);
      if (running.puzzle(m) && isPuzzle(nt)) return readPuzzle(m);
      if ((running.bridge(m) || running.ending(m)) && isStory(nt)) return { screen: 'story', text: story(m.screen) };
      if (isMap(m)) return { screen: 'map', words: dialogue(m) };
      if (running.world(m) && isWorld(nt)) return { screen: 'world' };
      if (isOrder(nt)) return h && h.x === 0x58 ? readOrder(m) : null;
    }
    if (rowText(nt, 3).startsWith('The world is veiled')) {
      const lines = [];
      for (let r = 0; r < 30; r++) if (rowText(nt, r)) lines.push(rowText(nt, r));
      return { screen: 'intro', text: lines.join(' ').replace(/'/g, '').replace(/\s*\.{2,}/g, '.') };
    }
    if (rowText(nt, 12) === 'CONTINUE' && rowText(nt, 17) === 'NEW GAME') {
      if (!h) return null;
      const rate = (rowText(nt, 22).match(/\d+$/) || [''])[0];
      return { screen: 'title', item: h.y < 0x70 ? 'Continue' : 'New Game', rate };
    }
    if (/^A B C D/.test(rowText(nt, 10)) && /SELECT NAME/.test(rowText(nt, 26))) {
      if (!h) return null;
      const t = nt[(h.y >> 3) * ROW + ((h.x + 16) >> 3)];
      return { screen: 'name', letter: tileText(t), name: boxes(nt, 4)[0] || '' };
    }
    if (row(nt, 0).every(t => t === row(nt, 0)[0]) && row(nt, 1).every(t => t === row(nt, 0)[0])) {
      const classes = [...boxes(nt, 6), ...boxes(nt, 18)].map(c => CLASS_ON_SCREEN[c]);
      if (classes.length === 4 && classes.every(Boolean)) {
        if (!h) { // the whole team is done, and the game waits for one more button. Each name is a few rows under its class.
          const names = [7, 19].flatMap(from => [...Array(9)].map((_, i) => boxes(nt, from + i)).find(b => b.length) || []);
          return { screen: 'ready', classes, names: names.length === 4 ? names : [] };
        }
        return { screen: 'party', slot: (h.x >= 0x80 ? 1 : 0) + (h.y >= 0x80 ? 2 : 0), classes };
      }
    }
    return m.ram ? readMenu(m, h) : null;
  }

  const letter = c => PUNCTUATION[c] || (/[A-Z]/.test(c) ? 'cap ' + c : c);
  const spell = name => [...name].map(letter).join(', ');
  const full = name => name.length >= 4 ? 'Press Z to accept, or X to erase.' : '';
  // Ends a sentence, where the game left a comma or nothing because the next line comes later.
  const ended = s => s && (/[.!?]$/.test(s) ? s : s.replace(/,$/, '') + '.');

  const plural = (n, name) => n === 1 ? `1 ${name}` : `${n} ${/Wolf$/.test(name) ? name.replace(/f$/, 'ves') : /[^aeiou]y$/.test(name) ? name.replace(/y$/, 'ies') : name + (/(s|sh|ch|x)$/.test(name) ? 'es' : 's')}`;
  function enemyWords(list) {
    const counts = new Map();
    for (const e of list) counts.set(e.name, (counts.get(e.name) || 0) + 1);
    return [...counts].map(([name, n]) => plural(n, name)).join(', ') || 'No enemies left';
  }
  // "Imp 2" when there are several. The number is its place in the line-up at the start, so it stays the same when others fall.
  function enemyCall(list, slot, first) {
    const all = first || list, e = all.find(x => x.slot === slot) || list.find(x => x.slot === slot);
    if (!e) return '';
    const same = all.filter(x => x.name === e.name);
    return same.length > 1 ? `${e.name} ${same.indexOf(e) + 1}` : e.name;
  }
  function choiceWords(s, was) {
    const c = s.choice, before = was && was.choice;
    if (!c) return '';
    if (c.menu === 'enemy') return join(before && before.menu === 'enemy' ? '' : 'Which enemy?', enemyCall(s.enemies, c.slot, s.first) + '.');
    if (c.menu === 'hero') return join(before && before.menu === 'hero' ? '' : 'On whom?', c.text + '.');
    const h = s.team[c.who], turn = c.menu === 'command' && (!before || before.who !== c.who) ? `${fullCall(h)}, ${h.hp} HP.` : '';
    if (c.menu === 'command') return join(turn, place(c.text));
    if (c.none && !(before && before.menu === c.menu)) return join(turn, `${h.call} knows no spells. X goes back.`);
    const ways = before && before.menu === c.menu ? '' : { magic: 'Left and right choose a spell, and up and down choose the level.', item: 'Up and down choose, and left and right go between weapons and armor.' }[c.menu];
    return join(turn, c.text + '.', ways);
  }
  // The battle menu as one list. In the game, Run is beside the other four.
  const TURN = [...COMMANDS, 'Run'], place = text => `${text}, ${TURN.indexOf(text) + 1} of ${TURN.length}.`;
  const result = t => ended(t.replace(/(\d+)\s*DMG/i, '$1 damage').replace(/(\d+)\s*Hits!?/i, '$1 hits').replace(/\.{2}$/, '.'));
  const PERSON = / of \d+ HP/;
  function gearWords(s, was) {
    if (s.mode) return s.mode + '.';
    if (s.sure) return `Drop ${s.item}? Z drops it, X cancels.`;
    if (was && !was.mode && was.held < 0 && s.held >= 0) return `Picked up ${s.item}. Choose what to trade it with, and press Z.`;
    const changed = was && was.all !== undefined && was.all !== s.all;
    if (changed && was.sure) return `Dropped ${was.item}.`;
    if (was && was.held >= 0 && s.held < 0) return `${changed ? 'Traded' : 'Put back'}. ${s.item}.`;
    return join(was && was.hero === s.hero ? '' : s.hero + '.', `${s.item}${s.worn ? ', equipped' : ''}.`);
  }

  // Which arrow keys a menu uses, said when it opens.
  function ways(s) {
    if (s.screen === 'menu') return s.hero ? 'Arrow keys choose somebody, in two rows of two.' : 'Up and down choose.';
    if (s.screen === 'gear') return s.mode ? 'Left and right choose.' : 'All four arrow keys choose. I tells about it.';
    if (s.screen === 'shop') return s.choice ? 'Up and down choose.' : '';
    return s.screen === 'boxes' && s.choice && !PERSON.test(s.choice) ? 'All four arrow keys choose.' : '';
  }

  // Everything about a screen, for arriving on it and for F7. hero: the class chosen for the character being named.
  function describe(s, hero) {
    switch (s.screen) {
      case 'intro': return join(s.text, 'Press Enter for the menu.');
      case 'title': return `${s.item}. Up and down choose Continue or New Game. Respond Rate ${s.rate}. That is how fast the messages in battles go by, and 1 is the slowest. Left and right change it.`;
      case 'party': return `Character ${s.slot + 1} of 4. ${s.classes[s.slot]}. Down goes to the next class, Up goes back, I tells about it, and Z confirms it.`;
      case 'ready': return `Your team is ready. ${s.classes.map((c, i) => s.names[i] ? `${s.names[i]} the ${c}` : c).join(', ')}. Press Z to start the game, or X to go back to ${s.names[3] || 'the last character'}.`;
      case 'name': return join(`Name your ${hero || 'character'}, 4 letters.`, s.name && `So far: ${spell(s.name)}.`, `On ${letter(s.letter)}.`, full(s.name));
      case 'battle': return join(`Battle. ${enemyWords(s.enemies)}.`, choiceWords(s));
      case 'menu': return s.hero ? s.hero + '.' : join(`Menu. ${s.choice}. ${s.gold} gold.`, s.orbs && s.orbs.length && `Orbs lit: ${s.orbs.join(', ')}.`);
      case 'puzzle': return solved(s) ? SOLVED : 'Number puzzle. Slide the numbers into order, 1 to 15, with the gap first or last. Arrow keys choose a number, Z slides it toward the gap, and X gives up. ' +
        `L reads the rows, and K finds the gap. ${pieceWords(s)}`;
      case 'order': return s.held < 0 ? `Order of the team. ${inOrder(s, s.at)} Up and down choose somebody, Z picks them up, and X goes back.` : `${s.heroes[s.held].call} is picked up. On ${inOrder(s, s.at)}`;
      case 'gear': return join(s.armor ? 'Armor.' : 'Weapons.', gearWords(s));
      case 'story': case 'status': return s.text;
      case 'shop': { // after a sale, the game leaves the answered question up beside Buy, Sell and Exit
        const answered = /OK\?$/.test(s.message) && /^(Buy|Sell|Exit)$/.test(s.choice);
        return join(`${s.shop}.`, answered ? '' : ended(s.message), ended(s.choice), `You have ${s.gold} gold.`);
      }
      case 'boxes': return join(ended(s.boxes.join('. ')), s.choice && s.choice + '.');
      case 'map': return s.words;
      case 'healed': return 'Press Z.';
    }
    return '';
  }

  // What to say when the screen goes from one state to the next. Empty when nothing changed.
  // pressed: the last key, because the game puts a hero back the same way after X and after a trade it won't make.
  function announce(was, now, hero, pressed = '') {
    if (!was || was.screen !== now.screen) return join(describe(now, hero), ways(now));
    switch (now.screen) {
      case 'title':
        if (was.item !== now.item) return now.item;
        // the number leaves the screen before the words do
        return was.rate > 0 && now.rate > 0 && was.rate !== now.rate ? `Respond Rate ${now.rate}${now.rate > 6 ? '. Too fast to read every battle message.' : ''}` : '';
      case 'party':
        if (was.slot !== now.slot) return describe(now);
        return was.classes[was.slot] !== now.classes[now.slot] ? now.classes[now.slot] : '';
      case 'name':
        if (now.name.length > was.name.length) return join(`${spell(now.name)}.`, full(now.name));
        if (now.name !== was.name) return now.name ? `Erased. ${spell(now.name)}.` : 'Erased. Name is empty.';
        return was.letter !== now.letter ? letter(now.letter) : '';
      case 'battle':
        return JSON.stringify(was.choice) !== JSON.stringify(now.choice) ? choiceWords(now, was) : '';
      case 'menu':
        if (now.hero) return was.hero !== now.hero ? join(now.hero + '.', was.hero ? '' : ways(now)) : '';
        return was.choice !== now.choice || was.hero ? now.choice + '.' : '';
      case 'gear':
        return JSON.stringify(was) !== JSON.stringify(now) ? join(gearWords(now, was), was.mode && !now.mode ? ways(now) : '') : '';
      case 'story': case 'status': return was.text !== now.text ? now.text : '';
      case 'shop': {
        const news = now.message !== was.message ? ended(now.message) : '', spent = was.gold !== now.gold ? `${now.gold} gold left.` : '';
        return join(news, spent, now.choice && now.choice !== was.choice ? now.choice + '.' : '', now.onGoods && !was.onGoods && now.item ? 'I tells about it.' : '');
      }
      case 'boxes': {
        const moved = now.choice && now.choice !== was.choice, news = now.boxes.filter(b => !was.boxes.includes(b));
        // A key item that is used up leaves the list, and the hand moves while the words about it are still there.
        const more = moved && now.boxes.length > was.boxes.length ? news.filter(b => / /.test(b) && !b.includes(now.choice.replace(/,.*/, ''))) : [];
        return join(news.length && !moved ? ended(news.join('. ')) : ended(more.join('. ')), moved ? now.choice + '.' : '', moved && PERSON.test(now.choice) && !PERSON.test(was.choice) ? 'Left and right choose somebody.' : '');
      }
      case 'puzzle':
        if (now.tiles.join() !== was.tiles.join()) return solved(now) ? SOLVED : join(slides(was) && `Slid ${slides(was)}.`, pieceWords(now), gapWords(now));
        return now.at !== was.at && !solved(now) ? pieceWords(now) : '';
      case 'order': {
        if (now.slots.join() !== was.slots.join()) return `Traded. ${allInOrder(now)}`;
        if (was.held < 0 && now.held >= 0) return `Picked up ${now.heroes[now.held].call}. Choose who to trade places with, and press Z.`;
        if (was.held >= 0 && now.held < 0) { // somebody who has fallen can't be first
          const a = was.at, b = was.held, no = !/^x$/i.test(pressed) && a !== b && ((a === 0 && was.heroes[b].fallen) || (b === 0 && was.heroes[a].fallen));
          return no ? 'No trade. Someone who is dead or turned to stone can\'t go first.' : 'Put back.';
        }
        return now.at !== was.at ? inOrder(now, now.at) : '';
      }
      case 'map': return now.words !== was.words ? now.words : '';
    }
    return '';
  }

  // What the battle messages say as they appear. Each box is said once, when it is complete.
  const sameName = (call, name) => !!call && !!name && call.toLowerCase().startsWith(name.toLowerCase());
  const GROWTH = [[/(\d+) ?pts\b/, '$1'], [/\bStr\./, 'Strength'], [/\bAgi\./, 'Agility'], [/\bInt\./, 'Intelligence'], [/\bVit\./, 'Vitality']];
  function battleNews(was, now) {
    const a = was.boxes || {}, b = now.boxes || {}, out = [];
    // The number in memory says which Imp it is. Trust it only when it fits the name on the screen.
    const who = (n, shown) => {
      const call = n & 0x80 ? now.team[n & 3].call : enemyCall(now.enemies, n, now.first);
      return sameName(call, shown) ? call : shown;
    };
    if (!now.enemies.length) { // the fight is won: experience, gold and new levels
      const amount = s => (s || '').replace(/^(\d+) ?P$/, '$1 points').replace(/^(\d+) ?G$/, '$1 gold');
      const top = b.what ? `${b.who} ${amount(b.what)}` : '', low = b.result ? (b.whom === 'Gold' ? amount(b.result) : join(b.whom, amount(b.result))) : '';
      const text = [[a.what !== b.what, top], [a.result !== b.result, low], [a.note !== b.note, b.note]].filter(([fresh, s]) => fresh && s).map(([, s]) => ended(s)).join(' ');
      return GROWTH.reduce((s, [from, to]) => s.replace(from, to), text)
        .replace(/Lev\. up! (.+?) L(\d+)/, (_, shown, level) => `${(now.team.find(t => sameName(t.call, shown)) || { call: shown }).call} is now level ${level}`);
    }
    const plain = !b.what || /hits/i.test(b.what);
    if (b.who && b.whom && !a.whom) {
      const actor = who(now.attacker, b.who), target = who(now.defender, b.whom);
      out.push(plain ? `${actor} attacks ${target}${b.what ? ', ' + result(b.what) : '.'}` : `${a.what === b.what ? '' : `${actor}, ${b.what}, `}on ${target}.`);
    } else if (b.who && !plain && a.what !== b.what) out.push(`${who(now.attacker, b.who)}, ${b.what}.`);
    if (b.result && a.result !== b.result) out.push(result(b.result));
    if (b.note && a.note !== b.note) out.push(result(b.note));
    return out.join(' ');
  }

  return { NAME, team, fullCall, innWords, TURN, place, ORBS, SOLVED, help, about, aboutGoods, MARK, locate, read, describe, announce, battleNews, enemyWords, teamWords, gold, tidy, puzzleRows, gapWords, slides, allInOrder };
})();
if (typeof module !== 'undefined') module.exports = FinalFantasy;
