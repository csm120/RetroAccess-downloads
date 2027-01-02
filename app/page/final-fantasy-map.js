// Final Fantasy's maps in words: where you are, what is next to you, the places you can walk to, and the way there.
// The rules for what can be walked on follow the game's own (github.com/Entroper/FF1Disassembly, CanPlayerMoveSM and OWCanMove).
const FinalFantasyMap = (() => {
  const WORLD = 256, INSIDE = 64;
  const FOOT = 1, CANOE = 2, SHIP = 4, AIRSHIP = 8;
  const WAYS = [
    { name: 'up', x: 0, y: -1, facing: 8, key: 'ArrowUp' }, { name: 'down', x: 0, y: 1, facing: 4, key: 'ArrowDown' },
    { name: 'left', x: -1, y: 0, facing: 2, key: 'ArrowLeft' }, { name: 'right', x: 1, y: 0, facing: 1, key: 'ArrowRight' }
  ];
  // By map number.
  const MAPS = ['Coneria', 'Pravoka', 'Elfland', 'Melmond', 'Crescent Lake', 'Gaia', 'Onrac', 'Lefein', 'Coneria Castle, floor 1',
    'Elfland Castle', 'Northwest Castle', 'Castle of Ordeals, floor 1', 'Temple of Fiends', 'Earth Cave, basement 1', 'Gurgu Volcano, basement 1',
    'Ice Cave, basement 1', 'Cardia', 'Bahamut\'s cave, basement 1', 'Waterfall cave', 'Dwarf Cave', 'Matoya\'s cave', 'Sarda\'s cave',
    'Marsh Cave, basement 1', 'Mirage Tower, floor 1', 'Coneria Castle, floor 2', 'Castle of Ordeals, floor 2', 'Castle of Ordeals, floor 3',
    'Marsh Cave, basement 2', 'Marsh Cave, basement 3', 'Earth Cave, basement 2', 'Earth Cave, basement 3', 'Earth Cave, basement 4',
    'Earth Cave, basement 5', 'Gurgu Volcano, basement 2', 'Gurgu Volcano, basement 3', 'Gurgu Volcano, basement 4', 'Gurgu Volcano, basement 5',
    'Ice Cave, basement 2', 'Ice Cave, basement 3', 'Bahamut\'s cave, basement 2', 'Mirage Tower, floor 2', 'Mirage Tower, floor 3',
    'Sea Shrine, basement 5', 'Sea Shrine, basement 4', 'Sea Shrine, basement 3', 'Sea Shrine, basement 2', 'Sea Shrine, basement 1',
    'Sky Palace, floor 1', 'Sky Palace, floor 2', 'Sky Palace, floor 3', 'Sky Palace, floor 4', 'Sky Palace, floor 5',
    'Temple of Fiends in the past, floor 1', 'Temple of Fiends in the past, floor 2', 'Temple of Fiends in the past, floor 3',
    'Temple of Fiends in the past, earth floor', 'Temple of Fiends in the past, fire floor', 'Temple of Fiends in the past, water floor',
    'Temple of Fiends in the past, air floor', 'Temple of Fiends in the past, last floor', 'Titan\'s Tunnel'];
  const SHOPS = ['Weapon shop', 'Armor shop', 'White magic shop', 'Black magic shop', 'Clinic', 'Inn', 'Item shop'];
  // People with a part in the story, by object number. Everyone else is named for their picture, as a sighted player would.
  const PEOPLE = { 0x01: 'The king', 0x02: 'Garland', 0x03: 'The princess', 0x04: 'Bikke the pirate', 0x05: 'The elf doctor', 0x06: 'The elf prince', 0x07: 'The king', 0x08: 'Nerrick the dwarf',
    0x09: 'The blacksmith', 0x0A: 'Matoya', 0x0B: 'Doctor Unne', 0x0C: 'The vampire', 0x0D: 'Sarda', 0x0E: 'Bahamut', 0x10: 'The submarine engineer',
    0x12: 'The princess', 0x13: 'The fairy', 0x14: 'The titan', 0x16: 'Stone plate', 0x17: 'Stone plate', 0x57: 'Bat', 0xCA: 'Black orb' };
  const LOOKS = ['Lady', 'Woman', 'Old woman', 'Dancer', 'Orb', 'Witch', 'Man', 'Soldier', 'Scholar', 'Tough man', 'Man', 'Old man', 'Dwarf', 'Mermaid', 'Robed man', 'King',
    'Broom', 'Bat', 'Garland', 'Pirate', 'Fairy', 'Robot', 'Dragon', 'Dragon', 'Elf', 'Elf', 'Elf', 'Stone plate', 'Giant', 'Vampire'];
  const NAMED = new Set(Object.values(PEOPLE).filter(n => !/^The |^(Stone plate|Bat|Black orb)$/.test(n)));
  // Things in the scenery with a few words to read, by the number of their message. These are all there are, on all 64 maps.
  const SIGHTS = { 0xB3: 'Sample', 0xDB: 'Tomb with a name', 0xE6: 'Fountain', 0xEE: 'Tomb', 0xEF: 'Well', 0xF8: 'Inscription', 0xF9: 'Window' };
  const ORBS = { 0x18: 'Earth orb altar', 0x1A: 'Fire orb altar', 0x1C: 'Water orb altar', 0x1E: 'Air orb altar' };

  const wrap = (v, size) => (v % size + size) % size;
  const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  // The world map is stored row by row, squeezed: a byte of 80 or more is a tile to repeat, and the next byte is how many times.
  const worlds = new WeakMap();
  function world(m) {
    const first = m.rom(1, 0x8000), known = worlds.get(first.buffer);
    if (known && known.at === first.byteOffset) return known.tiles;
    const tiles = new Uint8Array(WORLD * WORLD), rom = m.rom(1, 0x8000);
    for (let y = 0; y < WORLD; y++) {
      let from = (rom[y * 2] | rom[y * 2 + 1] << 8) & 0x3FFF, x = 0;
      while (x < WORLD && rom[from] !== 0xFF) {
        const t = rom[from++];
        if (t < 0x80) { tiles[y * WORLD + x++] = t; continue; }
        for (let n = rom[from++] || 256; n > 0 && x < WORLD; n--) tiles[y * WORLD + x++] = t & 0x7F;
      }
    }
    worlds.set(first.buffer, { at: first.byteOffset, tiles });
    return tiles;
  }

  // Where the player is. inside: in a town, castle or dungeon.
  function where(m) {
    const r = m.ram, inside = (r[0x2D] & 1) === 1, size = inside ? INSIDE : WORLD;
    return {
      inside, size, map: inside ? r[0x48] : -1,
      x: wrap(r[inside ? 0x29 : 0x27] + 7, size), y: wrap(r[inside ? 0x2A : 0x28] + 7, size),
      facing: r[0x33] & 15, vehicle: inside ? FOOT : r[0x42] || FOOT, moving: r[0x34] !== 0, inRoom: inside && (r[0x0D] & 0x80) !== 0
    };
  }

  // Everything needed to answer questions about one map.
  function board(m, at = where(m)) {
    const s = m.sram, tiles = at.inside ? s.subarray(0x1000, 0x2000) : world(m);
    // Outside, the property table in RAM is the world's. Read the cartridge's copy, which is never swapped.
    const props = at.inside ? m.ram.subarray(0x400, 0x500) : m.rom(0, 0x8000);
    const people = [];
    if (at.inside) {
      for (let i = 0xF00; i < 0xFF0; i += 16) if (s[i]) people.push({ slot: i >> 4 & 15, id: s[i], flags: s[i + 1], x: s[i + 2], y: s[i + 3] });
    }
    const b = { m, at, size: at.size, people, i: (x, y) => wrap(y, at.size) * at.size + wrap(x, at.size) };
    b.tile = (x, y) => tiles[b.i(x, y)];
    b.first = (x, y) => props[b.tile(x, y) * 2];
    b.second = (x, y) => props[b.tile(x, y) * 2 + 1];
    b.personAt = (x, y) => people.find(p => p.x === x && p.y === y);
    return b;
  }
  const on = (s, at, x, y) => s[at] !== 0 && s[at + 1] === x && s[at + 2] === y;
  const bridgeOrCanal = (b, x, y) => on(b.m.sram, 0x08, x, y) || on(b.m.sram, 0x0C, x, y);
  const ITEMS = 0x20, item = (b, n) => b.m.sram[ITEMS + n] !== 0;

  // The caravan stops trading once the fairy has been let out of her bottle.
  const isCaravan = (b, x, y) => (b.first(x, y) & 0xC0) === 0x80 && !(b.m.sram[0x213] & 1);

  // Does stepping here take you somewhere else?
  function leads(b, x, y) {
    if (!b.at.inside) return (b.second(x, y) & 0x80) !== 0 || isCaravan(b, x, y);
    const a = b.first(x, y);
    return (a & 0xC0) !== 0 || ((a & 0x1E) === 2 && b.second(x, y) !== 0);
  }
  // Why an inside tile can't be stepped on, or '' when it can.
  function closed(b, x, y) {
    const a = b.first(x, y), kind = a & 0x1E;
    if (kind === 0) return a & 1 ? 'wall' : '';
    if (kind === 4) return item(b, 5) ? '' : 'locked door';
    if (kind === 8) return 'chest';
    if (kind === 0x0E) return item(b, 2) ? '' : 'sealed, needs the crown';
    if (kind === 0x10) return item(b, 14) ? '' : 'sealed, needs the cube';
    if (kind === 0x12) return [0, 1, 2, 3].every(n => item(b, 18 + n)) ? '' : 'sealed, needs all four orbs';
    return '';
  }
  // The vehicle you would be in after stepping here outside, or 0 when you can't.
  function ride(b, x, y, vehicle) {
    const a = b.first(x, y), s = b.m.sram;
    if (vehicle === AIRSHIP) return AIRSHIP;
    const walk = (!(a & FOOT) && ((a & 0xC0) !== 0x40 || item(b, 12))) || bridgeOrCanal(b, x, y), paddle = !(a & CANOE) && s[0x12] !== 0;
    if (vehicle === SHIP) {
      if (!(a & SHIP) && !on(s, 0x0C, x, y)) return SHIP;
      return paddle ? CANOE : (a & 0x21) === 0x20 ? FOOT : 0;
    }
    if (walk) return FOOT;
    if (paddle) return CANOE;
    return on(s, 0, x, y) ? SHIP : 0;
  }
  // The one desert where the airship can be raised. It looks like no other ground.
  const isDesert = (b, x, y) => !b.at.inside && (b.first(x, y) & 0xC0) === 0xC0;
  // Can the next step go here?
  const open = (b, x, y) => b.at.inside ? !closed(b, x, y) && !b.personAt(x, y) : ride(b, x, y, b.at.vehicle) !== 0;
  const hurts = (b, x, y) => {
    if (!b.at.inside) return false;
    const kind = b.first(x, y) & 0x1E;
    return kind === 0x0C || (kind === 0x0A && !(b.second(x, y) & 0x80));
  };

  // Walks outward from the player, one step at a time, so the first way found to a place is a shortest one.
  // How picky to be, tried in this order. People who walk about only block the way for a moment.
  const CAREFUL = { crowd: false, hurt: false }, CROWD = { crowd: true, hurt: false }, ANY = { crowd: true, hurt: true };
  const TRIES = [CAREFUL, CROWD, ANY];
  const STILL = 0x40;
  function explore(b, allow = CAREFUL) {
    const { at, size } = b, boats = at.inside ? 1 : 2, cells = size * size * boats;
    const steps = new Int32Array(cells).fill(-1), from = new Int32Array(cells).fill(-1);
    const layer = v => at.inside || v === FOOT || v === CANOE ? 0 : size * size;
    const start = b.i(at.x, at.y) + layer(at.vehicle), queue = new Int32Array(cells);
    let head = 0, tail = 0;
    steps[start] = 0;
    queue[tail++] = start;
    while (head < tail) {
      const cell = queue[head++], flat = cell % (size * size), x = flat % size, y = flat / size | 0;
      if (cell !== start && leads(b, x, y) && at.vehicle !== AIRSHIP) continue; // it takes you away, so nothing is reached through it
      const vehicle = cell >= size * size ? at.vehicle === AIRSHIP ? AIRSHIP : SHIP : FOOT;
      for (const w of WAYS) {
        const nx = wrap(x + w.x, size), ny = wrap(y + w.y, size);
        let next;
        if (at.inside) {
          const p = b.personAt(nx, ny);
          if (closed(b, nx, ny) || (p && (!allow.crowd || p.flags & STILL)) || (!allow.hurt && hurts(b, nx, ny))) continue;
          next = b.i(nx, ny);
        } else {
          const v = ride(b, nx, ny, vehicle);
          if (!v) continue;
          next = b.i(nx, ny) + layer(v);
        }
        if (steps[next] !== -1) continue;
        steps[next] = steps[cell] + 1;
        from[next] = cell;
        queue[tail++] = next;
      }
    }
    // The nearer of the two ways to be at a place: on foot, or still on the ship.
    const best = (x, y) => {
      const i = b.i(x, y), sea = boats === 2 ? steps[i + size * size] : -1;
      return steps[i] !== -1 && (sea === -1 || steps[i] <= sea) ? i : sea !== -1 ? i + size * size : -1;
    };
    return { b, steps, from, best, far: (x, y) => { const i = best(x, y); return i === -1 ? -1 : steps[i]; } };
  }

  // The way to a place, as directions: [{ way, steps }]. Keeps going the same way when it can, so there are fewer turns.
  function route(found, x, y) {
    const { b, steps } = found, size = b.size, legs = [];
    let cell = found.best(x, y);
    if (cell === -1) return null;
    const back = [];
    let last = -1;
    while (steps[cell] > 0) {
      const flat = cell % (size * size), cx = flat % size, cy = flat / size | 0;
      let pick = -1, was = found.from[cell];
      if (last !== -1) { // could the step before this one have been in the same direction?
        const w = WAYS[last], px = wrap(cx - w.x, size), py = wrap(cy - w.y, size), same = b.i(px, py) + (cell - flat);
        if (steps[same] === steps[cell] - 1 && !(steps[same] > 0 && leads(b, px, py))) { pick = last; was = same; }
      }
      if (pick === -1) {
        const f = was % (size * size), fx = f % size, fy = f / size | 0;
        pick = WAYS.findIndex(w => wrap(fx + w.x, size) === cx && wrap(fy + w.y, size) === cy);
      }
      back.push(pick);
      last = pick;
      cell = was;
    }
    for (const w of back.reverse()) {
      if (legs.length && legs[legs.length - 1].way === WAYS[w]) legs[legs.length - 1].steps++;
      else legs.push({ way: WAYS[w], steps: 1 });
    }
    return legs;
  }

  // Where to set the airship down for a place: the spot with the shortest walk from there. Null when there is none nearby.
  const canLand = (b, x, y) => !(b.first(x, y) & 8) && !leads(b, x, y);
  function landing(b, x, y) {
    const steps = new Map([[b.i(x, y), 0]]), queue = [[x, y]];
    for (const [cx, cy] of queue) {
      const walk = steps.get(b.i(cx, cy));
      if (canLand(b, cx, cy)) return { x: cx, y: cy, walk };
      if (queue.length > 3000) return null;
      for (const w of WAYS) {
        const nx = wrap(cx + w.x, b.size), ny = wrap(cy + w.y, b.size), i = b.i(nx, ny);
        if (steps.has(i) || leads(b, nx, ny) || (ride(b, nx, ny, FOOT) & (FOOT | CANOE)) === 0) continue;
        steps.set(i, walk + 1);
        queue.push([nx, ny]);
      }
    }
    return null;
  }

  const TOWNS = 8;
  const entranceMap = (m, n) => m.rom(0, 0xAC40)[n];
  const shopName = n => n === 70 ? 'Caravan' : SHOPS[Math.floor((n - 1) / 10)] || 'Shop';
  const personName = (m, p) => PEOPLE[p.id] || LOOKS[m.rom(0, 0xAE00)[p.id]] || 'Person';
  // "A woman", "an elf", but "Garland" and "the princess".
  function personPhrase(m, p) {
    const n = personName(m, p);
    return NAMED.has(n) || /^The /.test(n) ? n.replace(/^The /, 'the ') : `${/^[AEIO]/.test(n) ? 'an' : 'a'} ${n.toLowerCase()}`;
  }
  // Some things work only from the menu, while you stand in the right place.
  const using = (b, n, name) => item(b, n) ? `Press Enter for the menu, choose Item, and use the ${name}.` : `You need the ${name}.`;
  const chestOpen = (b, n) => (b.m.sram[0x200 + n] & 4) !== 0;

  // What an inside tile is, for the places list. Empty for floor and walls.
  const isDoor = (b, x, y) => { const a = b.first(x, y), kind = a & 0x1E; return !(a & 0xC0) && ((kind === 2 && !b.second(x, y)) || kind === 4); };
  // The rooms of this floor. The game hides what is in a room until its door opens, and hides it again outside.
  // A room is everything you can get to from its door without crossing the square in front of a door (kind 6) or another door.
  // at: which room a square is in, or whose door it is. Checked on all 64 floors: every room ends at its doors.
  const isHole = (b, x, y) => b.at.map === 37 && (b.first(x, y) & 0xC0) === 0x80 && b.second(x, y) === 18; // the Ice Cave's, fifteen of them
  let roomsOf = null;
  function rooms(b) {
    let sum = 0;
    for (let i = 0; i < INSIDE * INSIDE; i++) sum = (sum * 31 + b.tile(i % INSIDE, i >> 6)) | 0;
    const id = `${b.at.map} ${sum}`;
    if (roomsOf && roomsOf.id === id) return roomsOf;
    const cells = new Map(), shut = (x, y) => (b.first(x, y) & 0x1F) === 1 || (b.first(x, y) & 0x1E) === 6 || isDoor(b, x, y), doors = new Map();
    for (let y = 0; y < b.size; y++) for (let x = 0; x < b.size; x++) {
      if (!isDoor(b, x, y)) continue;
      for (const w of WAYS) {
        const start = b.i(x + w.x, y + w.y);
        if (shut(x + w.x, y + w.y)) continue;
        if (!cells.has(start)) {
          const todo = [[wrap(x + w.x, b.size), wrap(y + w.y, b.size)]];
          cells.set(start, start);
          while (todo.length) {
            const [cx, cy] = todo.pop();
            if (b.first(cx, cy) & 0xC0 && !isHole(b, cx, cy)) continue; // stairs are in the room, but the room doesn't go on behind them. Across a hole it does
            for (const v of WAYS) {
              const nx = wrap(cx + v.x, b.size), ny = wrap(cy + v.y, b.size), i = b.i(nx, ny);
              if (!cells.has(i) && !shut(nx, ny)) { cells.set(i, start); todo.push([nx, ny]); }
            }
          }
        }
        if (!doors.has(b.i(x, y))) doors.set(b.i(x, y), cells.get(start));
      }
    }
    roomsOf = { id, at: (x, y) => { const i = b.i(x, y); return cells.has(i) ? cells.get(i) : doors.has(i) ? doors.get(i) : -1; } };
    return roomsOf;
  }
  const opened = new Set(); // the rooms that somebody has looked into
  function enter(m) {
    const b = board(m);
    if (!b.at.inside) return;
    const room = rooms(b).at(b.at.x, b.at.y);
    if (room !== -1) opened.add(`${b.at.map} ${room}`);
  }
  // "Inside: 3 chests and an old man."
  function inWords(things) {
    const count = new Map();
    for (const t of things) count.set(t.name, /^Place to /.test(t.name) ? 1 : (count.get(t.name) || 0) + 1);
    const lower = n => n.replace(/^[A-Z](?=[a-z]+( |$|,))/, c => c.toLowerCase());
    const many = n => { const ends = [[/man$/, 'men'], [/([^aeiou])y$/, '$1ies'], [/(ch|s)$/, '$1es'], [/f$/, 'ves'], [/$/, 's']].find(([end]) => end.test(n)); return lower(n).replace(...ends); };
    const words = [...count].map(([n, c]) => things.find(t => t.name === n).kind === 'Ways out' || /^The /.test(n) || NAMED.has(n) ? n.replace(/^The /, 'the ').replace(/^(Stairs|Way|Holes)/, w => w.toLowerCase())
      : c > 1 ? `${c} ${many(n)}` : `${/^[AEIO]/.test(n) ? 'an' : 'a'} ${lower(n)}`);
    return words.length ? `Inside: ${[words.slice(0, -1).join(', '), words.at(-1)].filter(Boolean).join(' and ')}.` : 'The room is empty.';
  }
  // The door opens while the player is still on the way to it, so the room can be the one in front.
  function roomWords(m) {
    const b = board(m), at = b.at, r = rooms(b), way = WAYS.find(w => w.facing === at.facing), here = r.at(at.x, at.y);
    const room = here === -1 && way ? r.at(wrap(at.x + way.x, b.size), wrap(at.y + way.y, b.size)) : here;
    if (room === -1) return '';
    opened.add(`${at.map} ${room}`);
    // Nearest first, and then what is out of reach. Stairs with somebody standing on them can't be seen.
    const things = places(m, (x, y) => r.at(x, y) === room).filter(p => p.kind !== 'Doors' && !(p.kind === 'Ways out' && b.personAt(p.x, p.y)));
    const far = things.filter(p => p.kind === 'Chests' && !p.done && p.steps < 0).length;
    return inWords(things.sort((p, q) => (p.steps < 0) - (q.steps < 0))) + (far ? ` ${far} ${far > 1 ? 'chests are' : 'chest is'} out of reach from here.` : '');
  }
  const triedDoors = new Set();
  // Somebody has walked into this square. True when it is a locked door they can't open.
  function tryDoor(m, x, y) {
    const b = board(m, where(m));
    if (!b.at.inside || closed(b, x, y) !== 'locked door') return false;
    triedDoors.add(`${b.at.map} ${x} ${y}`);
    return true;
  }
  function inside(b, x, y) {
    const a = b.first(x, y), n = b.second(x, y), kind = a & 0x1E;
    if ((a & 0xC0) === 0xC0) return { kind: 'Ways out', name: 'Way out to the world map' };
    if ((a & 0xC0) === 0x80) {
      const to = b.m.rom(0, 0xAD80)[n];
      if (isHole(b, x, y)) return { kind: 'Ways out', to: n, name: 'Holes down to ' + MAPS[to] };
      return { kind: 'Ways out', to: n, name: to === b.at.map ? 'Teleporter' : 'Stairs to ' + (MAPS[to] || 'another floor') };
    }
    if ((a & 0xC0) === 0x40) return { kind: 'Ways out', name: b.at.map < TOWNS ? 'Way out of town' : 'Way back' };
    if (kind === 2 && n) return { kind: 'Shops', name: shopName(n) };
    if (kind === 2) return { kind: 'Doors', name: 'Door' };
    // A locked door has the same picture as any other, so it is only called locked once it has been tried.
    if (kind === 4) return { kind: 'Doors', name: 'Door', locked: !item(b, 5), note: !triedDoors.has(`${b.at.map} ${x} ${y}`) ? '' : item(b, 5) ? 'locked, and you have the key' : 'locked' };
    if (kind === 8) return { kind: 'Chests', name: chestOpen(b, n) ? 'Open chest' : 'Chest', done: chestOpen(b, n) };
    if (kind === 0x14 && b.m.sram[0x216] & 1) return { kind: 'Things', name: 'Place to use the rod', tip: using(b, 10, 'rod') };
    if (kind === 0x16 && b.m.sram[0x217] & 1) return { kind: 'Things', name: 'Place to use the lute', tip: using(b, 1, 'lute') };
    if (ORBS[kind]) return { kind: 'Things', name: ORBS[kind] };
    if (kind === 0 && n && !(a & 0xC2)) return { kind: 'Things', name: SIGHTS[n] || 'Something to look at' };
    return null;
  }

  // Everywhere you could go from here, nearest first. Each: { id, kind, name, x, y, steps, next, done }.
  // next: stand beside it, because it can't be stepped on.
  function places(m, only) { // only: just the squares it says yes to, and the things there that something is in the way of too
    const at = where(m), b = board(m, at), list = [], seen = new Map();
    const found = new Map(), tried = allow => found.get(allow) || found.set(allow, explore(b, allow)).get(allow);
    const reach = (x, y, beside) => {
      const look = f => {
        if (!beside) return { steps: f.far(x, y), x, y };
        let best = { steps: -1 };
        for (const w of WAYS) {
          const sx = wrap(x + w.x, b.size), sy = wrap(y + w.y, b.size), steps = f.far(sx, sy);
          if (steps !== -1 && (best.steps === -1 || steps < best.steps) && !(steps > 0 && leads(b, sx, sy))) best = { steps, x: sx, y: sy };
        }
        return best;
      };
      for (const allow of at.inside ? TRIES : [CAREFUL]) {
        const r = look(tried(allow));
        if (r.steps !== -1) return r;
      }
      return { steps: -1 };
    };
    // Tiles that touch and are the same thing are one place: a wide doorway, or a town drawn with many houses.
    const add = (key, x, y, what, beside) => {
      if (only && !only(x, y)) return;
      const land = at.vehicle === AIRSHIP && landing(b, x, y);
      if (at.vehicle === AIRSHIP && !land) return;
      const r = land ? reach(land.x, land.y) : reach(x, y, beside);
      if (r.steps === -1 && !only) return;
      if (!r.steps && !beside && offAndOn(b)) r.steps = 2;
      const old = seen.get(key);
      if (old && (r.steps === -1 || (old.steps !== -1 && old.steps <= r.steps))) return;
      const p = { ...(old || {}), id: key, ...what, x, y, steps: r.steps, standX: r.x, standY: r.y, next: !!beside, ...(land && { land }) };
      if (old) list[list.indexOf(old)] = p; else list.push(p);
      seen.set(key, p);
    };
    if (at.inside) {
      for (const p of b.people) add('person ' + p.slot, p.x, p.y, { kind: 'People', name: personName(m, p), person: p.slot, who: p.id }, true);
      const groups = new Map();
      for (let y = 0; y < b.size; y++) for (let x = 0; x < b.size; x++) {
        const what = inside(b, x, y);
        if (!what) continue;
        const a = b.first(x, y), same = `${what.name}${a & 4 && what.kind === 'Doors' ? ' that locks' : ''} ${b.second(x, y)}`;
        // Ways out of town are all round it, so the nearest one is enough. Other things count as one only when they touch.
        let key = (a & 0xC0) === 0x40 || (a & 0xC0) === 0xC0 || /^Holes/.test(what.name) ? same : groups.get(`${same} ${x - 1} ${y}`) || groups.get(`${same} ${x} ${y - 1}`) || `${same} ${x} ${y}`;
        groups.set(`${same} ${x} ${y}`, key);
        add(key, x, y, what, what.kind === 'Chests' || (what.kind === 'Things' && closed(b, x, y) !== '') || what.locked);
      }
    } else {
      for (let y = 0; y < WORLD; y++) for (let x = 0; x < WORLD; x++) {
        const n = b.second(x, y);
        if (n & 0x80) add('map ' + (n & 0x1F), x, y, { kind: 'Places', name: MAPS[entranceMap(m, n & 0x1F)] || 'Cave' });
        else if (isCaravan(b, x, y)) add('caravan', x, y, { kind: 'Places', name: 'Caravan' });
        else if (isDesert(b, x, y) && !m.sram[4]) add('desert', x, y, { kind: 'Places', name: 'Desert', tip: using(b, 11, 'floater') });
      }
      for (const p of list) p.name = p.name.replace(/, (floor|basement) 1$/, '');
      const s = m.sram;
      if (s[0] && at.vehicle !== SHIP) add('ship', s[1], s[2], { kind: 'Vehicles', name: 'Your ship' });
      if (s[4] && at.vehicle !== AIRSHIP) add('airship', s[5], s[6], { kind: 'Vehicles', name: 'Your airship' });
    }
    list.sort((p, q) => p.steps - q.steps || p.name.localeCompare(q.name));
    if (!at.inside) return list;
    // A room that was never opened shows only its doors, unless none of them can be reached.
    const { at: roomAt } = rooms(b), mine = roomAt(at.x, at.y);
    for (const p of list) { p.room = roomAt(p.x, p.y); p.here = mine !== -1 && p.room === mine; }
    const doors = new Set(list.filter(p => p.kind === 'Doors').map(p => p.room));
    return list.filter(p => p.room === -1 || p.here || p.kind === 'Doors' || !doors.has(p.room) || opened.has(`${at.map} ${p.room}`));
  }

  // Stairs and entrances only work when you step onto them, so from on top of one the way is off it and back.
  function offAndOn(b) {
    const { x, y } = b.at, f = explore(b), free = w => f.far(wrap(x + w.x, b.size), wrap(y + w.y, b.size)) === 1 && !leads(b, x + w.x, y + w.y);
    const off = leads(b, x, y) && WAYS.find(free);
    return off ? [{ way: off, steps: 1 }, { way: WAYS.find(w => w.x === -off.x && w.y === -off.y), steps: 1 }] : null;
  }
  // The way to a place from where you are now, or null when there is none. again: asking from the start, not on arriving.
  function way(m, place, again = false) {
    const at = where(m), b = board(m, at);
    if (place.person !== undefined) { // people walk about
      const p = b.people.find(q => q.slot === place.person);
      if (!p) return null;
      place = { ...place, x: p.x, y: p.y };
    }
    const land = at.vehicle === AIRSHIP && place.land;
    if (land) place = { ...place, ...land, next: false };
    const ends = place.next ? WAYS.map(w => ({ x: wrap(place.x - w.x, b.size), y: wrap(place.y - w.y, b.size), turn: w })) : [{ x: place.x, y: place.y }];
    for (const allow of at.inside ? TRIES : [CAREFUL]) {
      const found = explore(b, allow);
      const best = ends.map(e => ({ ...e, steps: found.far(e.x, e.y) })).filter(e => e.steps !== -1 && !(e.turn && e.steps > 0 && leads(b, e.x, e.y))).sort((p, q) => p.steps - q.steps)[0];
      const back = again && best && !best.steps && !best.turn && offAndOn(b);
      if (back) return { legs: back, steps: 2, turn: null, crowd: false, hurt: false };
      if (best) return { legs: route(found, best.x, best.y), steps: best.steps, turn: best.turn || null, crowd: allow === CROWD, hurt: allow === ANY, ...(land && { land }) };
    }
    return null;
  }
  // Is somebody on the way shut in by you, like a bat between you and the end of a passage? Then waiting never helps.
  // dir is the way the next step goes. Gives the way to the nearest spot where they could get past you, or null. People can't step on doors, stairs or you (CanMapObjMove).
  function letOut(m, dir) {
    const at = where(m), b = board(m, at), room = 12;
    if (!at.inside) return null;
    const roams = (p, wallX, wallY) => { // can they get well away, with you standing there?
      const seen = new Set([b.i(p.x, p.y)]), todo = [[p.x, p.y]];
      while (todo.length) {
        const [x, y] = todo.pop();
        if (seen.size > room) return true;
        for (const w of WAYS) {
          const nx = wrap(x + w.x, b.size), ny = wrap(y + w.y, b.size), i = b.i(nx, ny);
          if (seen.has(i) || (b.first(nx, ny) & 0xC1) || (nx === wallX && ny === wallY)) continue;
          seen.add(i);
          todo.push([nx, ny]);
        }
      }
      return false;
    };
    const stuck = b.personAt(wrap(at.x + dir.x, b.size), wrap(at.y + dir.y, b.size));
    if (!stuck || stuck.flags & STILL || roams(stuck, at.x, at.y)) return null;
    const found = explore(b), spots = [];
    found.steps.forEach((steps, i) => { if (steps > 0) spots.push([steps, i % b.size, i / b.size | 0]); });
    for (const [, x, y] of spots.sort((p, q) => p[0] - q[0]).slice(0, 200)) {
      if (!leads(b, x, y) && roams(stuck, x, y)) return route(found, x, y);
    }
    return null;
  }
  const legWords = legs => legs.map(l => `${l.steps} ${l.way.name}`).join(', ');
  function wayWords(w, name) {
    if (!w) return `There is no way to ${name} from here right now.`;
    const end = w.turn ? `then face ${w.turn.name}` : w.land ? `then land with Z and walk ${count(w.land.walk, 'step')}` : '';
    return [w.steps ? legWords(w.legs) : '', end].filter(Boolean).join(', ').replace(/^then (.)/, (_, c) => c.toUpperCase()) + '.' + (w.crowd ? ' Someone is standing in the way.' : w.hurt ? ' This way crosses ground that hurts or starts a fight.' : '');
  }

  // What the ground is. Outside, by what can cross it. Inside, only what matters.
  function ground(b, x, y) {
    const a = b.first(x, y), n = b.second(x, y);
    if (b.at.inside) {
      const p = b.personAt(x, y);
      if (p) return personPhrase(b.m, p);
      const what = inside(b, x, y);
      if (what && what.locked && what.note) return 'locked door';
      if (what) return what.name.replace(/^Holes/, 'a hole').replace(/^[A-Z](?=[a-z]+( |$))/, c => c.toLowerCase());
      return closed(b, x, y) || ((a & 0x1E) === 0x0C ? 'ground that hurts' : 'open');
    }
    if (n & 0x80) return (MAPS[entranceMap(b.m, n & 0x1F)] || 'a cave').replace(/, (floor|basement) 1$/, '');
    if (on(b.m.sram, 0x08, x, y)) return 'bridge';
    if (on(b.m.sram, 0, x, y) && b.at.vehicle !== SHIP) return 'your ship';
    if (isDesert(b, x, y)) return 'desert';
    if (a & 0x10) return 'forest';
    if (!(a & CANOE)) return 'river';
    if (!(a & SHIP)) return 'sea';
    if (a & 0x20 && !(a & 1)) return 'dock';
    if (a & 1) return 'mountains or a wall';
    return n & 0x40 ? 'open land' : 'quiet land';
  }

  // Who is right in front of the player, or undefined. Shopkeepers and some others are reached across a counter.
  function facing(m) {
    const at = where(m), w = WAYS.find(d => d.facing === at.facing);
    return at.inside && w ? board(m, at).personAt(wrap(at.x + w.x, at.size), wrap(at.y + w.y, at.size)) : undefined;
  }
  const wanders = p => !!p && !(p.flags & STILL);

  // For the picture of the world: every place there is, by how far away it is, and the steps to the ones you can get to now.
  // dx and dy count from the player. The world goes round, so nothing is more than half of it away.
  function everywhere(m) {
    const at = where(m), b = board(m, at), near = new Map(), ways = new Map(places(m).map(p => [p.id, p]));
    for (let y = 0; y < WORLD; y++) for (let x = 0; x < WORLD; x++) {
      const n = b.second(x, y), other = n & 0x80 ? '' : isCaravan(b, x, y) ? 'Caravan' : isDesert(b, x, y) && !m.sram[4] ? 'Desert' : '';
      if (!(n & 0x80) && !other) continue;
      const id = other ? other.toLowerCase() : 'map ' + (n & 0x1F), dx = wrap(x - at.x + 128, WORLD) - 128, dy = wrap(y - at.y + 128, WORLD) - 128, far = Math.abs(dx) + Math.abs(dy);
      if (near.has(id) && near.get(id).far <= far) continue;
      near.set(id, { id, kind: 'Places', name: other || (MAPS[entranceMap(m, n & 0x1F)] || 'Cave').replace(/, (floor|basement) 1$/, ''), dx, dy, far, steps: ways.has(id) ? ways.get(id).steps : -1, walk: ways.has(id) && ways.get(id).land ? ways.get(id).land.walk : 0, air: at.vehicle === AIRSHIP, fly: at.vehicle !== AIRSHIP && m.sram[4] !== 0 });
    }
    // The places you can get to come first, so none is missed among the rest.
    return [...near.values()].sort((p, q) => (p.steps < 0) - (q.steps < 0) || (p.steps < 0 ? p.far - q.far : p.steps - q.steps) || p.name.localeCompare(q.name));
  }

  const name = at => at.inside ? MAPS[at.map] || 'an unknown place' : 'the world map';
  // For the "where am I" key: the place, then how far each direction is open.
  function surroundings(m) {
    const at = where(m), b = board(m, at), parts = [];
    for (const w of at.vehicle === AIRSHIP ? [] : WAYS) {
      let n = 0;
      const can = (x, y) => open(b, x, y);
      while (n < 20 && can(wrap(at.x + w.x * (n + 1), b.size), wrap(at.y + w.y * (n + 1), b.size))) {
        n++;
        if (leads(b, wrap(at.x + w.x * n, b.size), wrap(at.y + w.y * n, b.size))) break;
      }
      const end = ground(b, wrap(at.x + w.x * (n + 1), b.size), wrap(at.y + w.y * (n + 1), b.size));
      const last = n ? ground(b, wrap(at.x + w.x * n, b.size), wrap(at.y + w.y * n, b.size)) : '';
      const stop = n && leads(b, wrap(at.x + w.x * n, b.size), wrap(at.y + w.y * n, b.size)) ? last : end;
      parts.push(`${w.name[0].toUpperCase() + w.name.slice(1)}: ${!n ? stop : n === 20 && stop === end && can(wrap(at.x + w.x * 21, b.size), wrap(at.y + w.y * 21, b.size)) ? '20 steps or more' : count(n, 'step') + ', then ' + stop}.`);
    }
    const near = at.inside ? '' : nearest(m, at);
    if (at.vehicle === AIRSHIP) return `The world map${near}. In the airship. You can${canLand(b, at.x, at.y) ? '' : '\'t'} land here.`;
    const riding = { 2: ' In the canoe.', 4: ' On the ship.' }[at.vehicle] || '';
    return `${name(at)[0].toUpperCase() + name(at).slice(1)}${near}.${riding} ${parts.join(' ')}`;
  }
  // "12 south and 3 east of Coneria": the nearest place by distance, whether or not you can walk to it.
  function nearest(m, at) {
    const b = board(m, at);
    let best = null;
    for (let y = 0; y < WORLD; y++) for (let x = 0; x < WORLD; x++) {
      const n = b.second(x, y);
      if (!(n & 0x80)) continue;
      const dx = wrap(at.x - x + 128, WORLD) - 128, dy = wrap(at.y - y + 128, WORLD) - 128, far = Math.abs(dx) + Math.abs(dy);
      if (!best || far < best.far) best = { far, dx, dy, name: (MAPS[entranceMap(m, n & 0x1F)] || 'a cave').replace(/, (floor|basement) 1$/, '') };
    }
    if (!best) return '';
    const bits = [best.dy && `${Math.abs(best.dy)} ${best.dy > 0 ? 'down' : 'up'}`, best.dx && `${Math.abs(best.dx)} ${best.dx > 0 ? 'right' : 'left'}`].filter(Boolean);
    return bits.length ? `, ${bits.join(' and ')} from ${best.name}` : `, at ${best.name}`;
  }

  return { letOut, everywhere, nearest, open, tryDoor, enter, inWords, roomWords, where, board, explore, route, places, way, wayWords, legWords, ground, surroundings, facing, wanders, name, count, WAYS, MAPS };
})();
if (typeof module !== 'undefined') module.exports = FinalFantasyMap;
