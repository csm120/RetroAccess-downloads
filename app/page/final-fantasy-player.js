// What Final Fantasy says and when, and the extra keys: the list of places, directions and walking there.
// core.js calls look() about 20 times a second, and key() for each key press. Everything spoken goes out through say().
const FinalFantasyPlayer = (() => {
  const KINDS = ['Everything', 'Shops', 'People', 'Chests', 'Things', 'Ways out', 'Doors', 'Places', 'Vehicles', 'This room'];

  // tools: say(text, interrupt), press(key) and release(key) for walking, now() for the time.
  function create(game, map, tools) {
    const { say, press, release, now: clock } = tools;
    let last = null, pending = '', times = 0, hero = '', gone = 0, looked = 0, seen = 0, told = false, view = null;
    let blow = {};                 // the battle messages said about this blow so far
    let first = null;              // the enemies when this battle began, so each keeps its number
    let spot = null, ground = '', bumped = '', ahead = '', met = false, spoke = '', faced = null; // spoke: whoever has a name and is talking to you; faced: who is in front of you, and where you stood
    let goal = null, aimed = -1, leg = '', walking = null, shutIn = null; // shutIn: where you were going when somebody you had shut in was in the way
    let list = null, listed = null, kind = 0, at = 0, all = []; // listed: the map the list is about

    // Cuts off the line before only when a key was pressed since. Otherwise the game is saying one thing after another.
    let fresh = true, pressed = '';
    const talked = new Set();
    const tell = text => { if (text) { say(text, fresh); fresh = false; } };
    const upper = s => s[0].toUpperCase() + s.slice(1);

    const placeOf = w => `${w.map} ${w.x} ${w.y}`;

    // ---- The list of places ----
    const numbers = new Map(), through = new Set(); // the doors and the shops of a kind on each floor, and the squares of those that were used
    const doorWords = p => p.kind !== 'Doors' ? '' : (through.has(`${map.where(view).map} ${p.x} ${p.y}`) ? ', been through' : '') + (p.note ? ', ' + p.note : '');
    const shown = () => kind === 0 ? all : all.filter(p => KINDS[kind] === 'This room' ? p.here : p.kind === KINDS[kind]);
    function offsetWords(p) {
      const w = map.where(view), half = w.size / 2, near = d => ((d + half) % w.size + w.size) % w.size - half;
      const dx = p.dx !== undefined ? p.dx : near(p.x - w.x), dy = p.dy !== undefined ? p.dy : near(p.y - w.y);
      return [dy && `${Math.abs(dy)} ${dy > 0 ? 'down' : 'up'}`, dx && `${Math.abs(dx)} ${dx > 0 ? 'right' : 'left'}`].filter(Boolean).join(' and ') || 'here';
    }
    const farWords = p => p.steps < 0 ? (p.fly ? 'you need to fly' : 'no way there yet') : map.count(p.steps, 'step') + (p.air ? ` by air${p.walk ? `, then ${p.walk} on foot` : ''}` : '');
    // On the picture of the world, how far it is comes first, and many places can't be reached yet.
    const line = p => p.far !== undefined ? `${p.name}, ${offsetWords(p)}, ${farWords(p)}. ${at + 1} of ${list.length}.` : `${p.name}${talked.has(`${map.where(view).map} ${p.who}`) ? ', talked to' : p.name === 'Teleporter' && talked.has(`${map.where(view).map} to ${p.to}`) ? ', used' : ''}${doorWords(p)}, ${map.count(p.steps, 'step')}, ${offsetWords(p)}. ${at + 1} of ${list.length}.`;
    function fill() {
      all = last.screen === 'world' ? map.everywhere(view) : map.places(view);
      listed = map.where(view).map;
      // Many doors look alike, and a town can have two shops of a kind that sell different things, so each has a number.
      // It is given the first time the door or shop is listed, and it stays.
      const alike = new Map();
      for (const p of all) if (p.kind === 'Doors' || p.kind === 'Shops') {
        const call = `${listed} ${p.kind === 'Doors' ? '' : p.name}`;
        alike.set(call, [...(alike.get(call) || []), p]);
      }
      for (const [call, same] of alike) {
        const known = numbers.get(call) || numbers.set(call, []).get(call);
        for (const p of same) if (!known.includes(p.id)) known.push(p.id);
        if (known.length > 1) for (const p of same) p.name += ` ${known.indexOf(p.id) + 1}`;
      }
      kind = all.some(p => p.here) ? KINDS.length - 1 : 0;
      at = 0;
      list = shown();
    }
    function openList() {
      if (!last || !/^(map|world)$/.test(last.screen)) return say('The list of places works on the map.');
      if (last.words) return say('Press Z first, to close the words on the screen.');
      if (closing) return say('The map is still closing.');
      stopWalking('');
      fill();
      if (!list.length) { list = null; return say('There is nowhere to walk to from here.'); }
      const reach = last.screen === 'world' ? list.filter(p => p.steps >= 0).length : -1;
      say(`${kind ? KINDS[kind] : 'Places'}. ${reach < 0 ? '' : reach ? `You can get to ${reach} of them, listed first. ` : 'There is no way to any of them yet. '}${line(list[0])}`);
    }
    function listKey(key, shift) {
      const move = to => { at = Math.max(0, Math.min(list.length - 1, to)); say(line(list[at])); };
      if (key === 'ArrowDown') return at === list.length - 1 ? say(`${KINDS[kind] === 'This room' && all.length > list.length ? 'End of this room. Right Arrow goes to everything on this floor.' : 'End of list.'} ${line(list[at])}`) : move(at + 1);
      if (key === 'ArrowUp') return at === 0 ? say(`Top of list. ${line(list[at])}`) : move(at - 1);
      if (key === 'Home') return move(0);
      if (key === 'End') return move(list.length - 1);
      if (key === 'ArrowRight' || key === 'ArrowLeft') {
        const step = key === 'ArrowRight' ? 1 : -1;
        do kind = (kind + step + KINDS.length) % KINDS.length; while (!shown().length);
        list = shown();
        at = 0;
        return say(`${KINDS[kind]}. ${line(list[0])}`);
      }
      if (key === 'Enter') {
        const p = list[at];
        if (p.far !== undefined) return say(p.steps < 0 ? line(p) : `${line(p)} To go there, close the list with J and the map with Z, then press J again.`);
        list = null;
        return shift ? guideTo(p) : walkTo(p);
      }
      if (/^(j|Backspace|Escape|x)$/i.test(key)) { list = null; say('List closed.'); }
    }

    // ---- Directions, and walking ----
    function guideTo(p) {
      goal = p;
      aimed = map.where(view).map;
      const w = map.way(view, p, true);
      leg = w && w.legs.length ? w.legs[0].way.name : '';
      say(w && !w.steps ? arrive(w) : `To ${p.name}: ${map.wayWords(w, p.name)}`);
    }
    const landWords = w => `You can land here for ${goal.name}. Press Z to land, then it is ${map.count(w.land.walk, 'step')} on foot.`;
    function arrive(w) {
      const words = w.land ? landWords(w) : `${goal.name}.` + (w.turn && goal.locked ? ` It is ${w.turn.name} from you.` : w.turn ? ` It is ${w.turn.name} from you. Face ${w.turn.name} and press Z.` : thereWords(map.where(view))) + (goal.tip ? ` ${goal.tip}` : '');
      goal = null;
      return words;
    }
    function walkTo(p) {
      if (last.words) return say('Press Z first, to close the words on the screen.'); // a box can open while the list is open
      goal = p;
      aimed = map.where(view).map;
      shutIn = null;
      const w = map.way(view, p, true);
      if (!w) { goal = null; return say(map.wayWords(w, p.name)); }
      walking = { key: '', moved: clock(), spot: '', turned: false, from: placeOf(map.where(view)) };
      say(`${w.land ? 'Flying' : 'Walking'} to ${p.name}. Press any key to stop.`);
    }
    // Doors open by themselves when somebody steps into them, and the room is further on.
    function thereWords(w) {
      if (goal.kind !== 'Doors') return ' You are there.';
      const b = map.board(view, w), came = map.WAYS.find(d => d.facing === w.facing);
      const ways = map.WAYS.filter(d => map.open(b, (w.x + d.x + w.size) % w.size, (w.y + d.y + w.size) % w.size));
      const back = came && ways.find(d => d.x === -came.x && d.y === -came.y), on = ways.filter(d => d !== back).sort((p, q) => (q === came) - (p === came));
      const words = [on.length && `${on.map(d => upper(d.name)).join(' or ')} to go through`, back && `${upper(back.name)} to go back`].filter(Boolean);
      return ' You are in the doorway.' + (words.length ? ` Press ${words.join(', or ')}.` : '');
    }
    function stopWalking(why, soft) {
      if (!walking) return;
      if (walking.key) release(walking.key);
      walking = null;
      if (why) say(why, !soft);
    }
    function walkOn(w) {
      const here = placeOf(w), t = clock();
      if (here !== walking.spot) { walking.spot = here; walking.moved = t; }
      if (here !== walking.from) walking.from = '';
      // Working out a way takes a while on the world map, so do it again only when somebody has moved, or twice a second.
      const scene = [here, !!walking.from, ...map.board(view, w).people.map(p => `${p.slot} ${p.x} ${p.y}`)].join();
      if (scene !== walking.scene || t - walking.asked > 500) Object.assign(walking, { scene, asked: t, way: map.way(view, goal, !!walking.from) });
      const way = walking.way;
      if (!way) return stopWalking(`Stopped. ${map.wayWords(way, goal.name)}`);
      if (w.moving) { // let go a step early, so a turn is never overshot
        const next = way.legs[0];
        if (walking.key && (!next || next.way.key !== walking.key || next.steps <= 2)) { release(walking.key); walking.key = ''; }
        return;
      }
      if (!way.steps) {
        if (way.turn && w.facing !== way.turn.facing && !walking.turned) { // a short press turns to face it
          if (walking.key) release(walking.key);
          walking.key = '';
          walking.turned = true;
          press(way.turn.key);
          walking.key = way.turn.key;
          return;
        }
        if (way.turn && w.facing !== way.turn.facing && t - walking.moved < 1000) return;
        const shut = way.turn && goal.locked && map.tryDoor(view, goal.x, goal.y);
        // Somebody who wanders is gone again in about two seconds, less than it takes to hear this and press Z. So talk to them now.
        // Whoever stands still waits for your Z: some of those start a fight.
        const greet = way.turn && !shut && map.wanders(map.facing(view));
        const words = shut ? `${goal.name} is locked.` : way.land ? landWords(way) : greet ? `${goal.name}.` : way.turn ? `${goal.name}, in front of you. Press Z.` : `${goal.name}.${thereWords(w)}${goal.tip ? ` ${goal.tip}` : ''}`;
        if (way.turn) {
          ahead = inFront(w, map.board(view, w), way.turn); // it has just been named
          faced = map.facing(view) ? { from: `${placeOf(w)} ${w.facing}`, call: ahead, slot: map.facing(view).slot } : null;
        }
        const soft = goal.kind === 'Doors' || clock() - doorAt < 4000; // after what is in the room
        goal = null;
        stopWalking(words, soft);
        if (greet) { lift = 'z'; press('z'); }
        return;
      }
      const room = way.crowd && !w.moving && t - walking.moved > 3000 && map.letOut(view, way.legs[0].way);
      if (room) {
        const who = inFront(w, map.board(view, w), way.legs[0].way);
        shutIn = { goal, map: w.map, asked: clock() };
        return stopWalking(`Stopped. ${who[0].toUpperCase()}${who.slice(1)} is ${/^Way /.test(goal.name) ? `blocking the w${goal.name.slice(1)}` : `in the way of ${goal.name}`} and can't get past you. To make room, go ${map.legWords(room)}, and wait there.`);
      }
      if (t - walking.moved > (way.crowd ? 10000 : 3000)) return stopWalking(`Stopped. ${way.crowd ? 'Someone is standing' : 'Something is'} in the way of ${goal.name}.`);
      const key = way.legs[0].way.key;
      if (key === walking.key) return;
      if (walking.key) release(walking.key);
      press(key);
      walking.key = key;
    }
    // Says the next direction when the last one is used up, or when the player has gone another way.
    function guide() {
      const w = map.way(view, goal);
      if (!w) return;
      if (!w.steps) { leg = ''; return say(arrive(w)); }
      const next = w.legs[0];
      if (next.way.name === leg) return;
      leg = next.way.name;
      say(`${next.steps} ${next.way.name}.`, false);
    }

    // ---- The map ----
    let lit = null, stood = '', roomed = false, doorAt = -1e9, sore = false, unwell = '', health = [];
    // An orb lights up when you step onto its altar. The game shows that with flashing colors.
    function orbs() {
      if (!view.sram) return;
      const now = game.ORBS.filter((_, i) => view.sram[0x32 + i]), fresh = lit && now.filter(o => !lit.includes(o));
      lit = now;
      if (fresh && fresh.length === 1) say(`The ${fresh[0]} orb is lit!`, false);
    }
    // Bahamut gives everyone a new class. The game only changes their pictures.
    let jobs = null;
    function classes() {
      if (!view.sram) return;
      const now = game.team(view), before = jobs;
      jobs = now.map(h => h.job);
      const grown = now.filter((h, i) => before && h.job !== before[i] && view.sram[0x100 + i * 0x40] > 5 && !before.includes(h.job));
      if (grown.length) say(grown.map(h => `${h.name} is now a ${h.job}.`).join(' '), false);
    }
    const illness = () => view.sram ? game.team(view).filter(h => h.ail).map(h => `${game.fullCall(h)} is ${{ 1: 'dead', 2: 'turned to stone', 4: 'poisoned, and loses HP with every step' }[h.ail]}.`).join(' ') : '';
    // Who came out of a battle worse off than they went in.
    function needHelp() {
      const words = illness(), news = words !== unwell ? words : '';
      unwell = words;
      return news && ' ' + news;
    }
    let soreAt = 0, soreOn = -1; // told once on each floor, and again after half a minute
    function hurting(w, b) {
      const now = w.inside && map.ground(b, w.x, w.y) === 'ground that hurts';
      if (now && !sore && (soreOn !== w.map || clock() - soreAt > 30000)) { soreOn = w.map; soreAt = clock(); say('This ground hurts.', false); }
      sore = now;
    }
    // Further than anybody walks between two looks, with the map the same. The floors go round at the edges.
    // Some teleporters only go two squares, past a wall. The screen goes dark for those, and nobody can walk in the dark.
    let dark = 0;
    function jumped(w) {
      const far = (p, q) => { const d = Math.abs(p - q); return Math.min(d, w.size - d); };
      const gap = far(w.x, spot.x) + far(w.y, spot.y), wait = dark;
      dark = 0;
      return w.inside && spot.map === w.map && (gap > 4 || (gap > 1 && wait > 500));
    }
    const inFront = (w, b, way) => map.ground(b, (w.x + way.x + w.size) % w.size, (w.y + way.y + w.size) % w.size);
    function onMap(was, now) {
      const w = map.where(view), b = map.board(view, w), here = placeOf(w), came = !was || was.screen !== 'map';
      if (w.inside && here !== stood) { stood = here; through.add(here); map.enter(view); } // of the squares, only the ones with a door are ever asked about
      if (came) spoke = '';
      if (now.words && faced && !/^an? /.test(faced.call)) spoke = faced.call;
      if (now.words || came) faced = null; // some people are gone once they have said their piece, and that is no surprise
      if (now.words) {
        stopWalking('');
        if (came || was.words !== now.words) {
          tell(now.words);
          const p = map.facing(view);
          if (p) talked.add(`${w.map} ${p.id}`);
        }
        const way = map.WAYS.find(d => d.facing === w.facing);
        if (way) ahead = inFront(w, b, way); // so the person in front is not announced again when the words close
        return;
      }
      if (spoke) { // on the screen you see them step back while they talk
        const near = b.people.filter(p => Math.abs(p.x - w.x) < 8 && Math.abs(p.y - w.y) < 7 && map.ground(b, p.x, p.y) === spoke);
        if (spot && spot.map === w.map && near.length === 1 && Math.abs(near[0].x - w.x) + Math.abs(near[0].y - w.y) > 1) say(`${upper(spoke)}, ${offsetWords(near[0])}.`, false);
        spoke = '';
      }
      if (!spot || spot.map !== w.map) { // a new place
        roomed = w.inRoom;
        if (!goal || aimed !== w.map) { stopWalking(''); goal = null; } // it can be picked from the list before the place is named
        spot = w;
        ground = map.ground(b, w.x, w.y);
        bumped = ahead = '';
        const hint = met ? '' : ' Press J for a list of places, L for where you are, or F1 for all the keys.';
        met = true;
        const name = map.name(w);
        tell(upper(name) + (w.inside ? '' : map.nearest(view, w)) + '.' + (was && was.screen === 'battle' ? needHelp() : '') + hint);
        orbs();
        classes();
        hurting(w, b);
        // J can be pressed while one place fades into the next. Keep the list, or make it again if it is about the old place.
        if (list && listed !== w.map) fill();
        if (list && !list.length) list = null;
        if (list) say(line(list[at]), false);
        return;
      }
      if (jumped(w)) { // a teleporter to another part of the same floor
        const b0 = map.board(view, spot), near = [spot, ...map.WAYS.map(d => ({ x: (spot.x + d.x + w.size) % w.size, y: (spot.y + d.y + w.size) % w.size }))];
        const from = near.find(s => (b0.first(s.x, s.y) & 0xC0) === 0x80);
        if (!from && !came) { spot = w; return; } // the picture shakes when something happens, like a ceremony
        if (from) talked.add(`${w.map} to ${b0.second(from.x, from.y)}`); // otherwise it was the spell
        stopWalking('');
        goal = null;
        spot = w;
        bumped = ahead = '';
        if (list) fill();
        if (list && !list.length) list = null;
        return tell(`Moved to another part of this floor. ${map.surroundings(view)}`);
      }
      if (came) { bumped = ''; tell(was.screen === 'battle' ? 'Back on the map.' + needHelp() : upper(map.name(w)) + '.'); }
      else unwell = illness();
      orbs();
      classes();
      hurting(w, b);
      if (w.inRoom !== roomed) { // a door opened, and the game shows what is behind it
        roomed = w.inRoom;
        if (roomed) { doorAt = clock(); say(`The door opens. ${map.roomWords(view)}`, false); }
        else if (!walking) say('Out of the room.', false);
      }
      if (walking) {
        if (here !== placeOf(spot)) spot = w;
        return walkOn(w);
      }
      if (shutIn && shutIn.map !== w.map) shutIn = null;
      if (shutIn && clock() - shutIn.asked > 500) { // have they come out?
        shutIn.asked = clock();
        const clear = map.way(view, shutIn.goal);
        if (clear && !clear.crowd) { say(`The ${/^Way /.test(shutIn.goal.name) ? 'w' + shutIn.goal.name.slice(1) : 'way to ' + shutIn.goal.name} is clear now.`, false); shutIn = null; }
      }
      if (here !== placeOf(spot)) {
        spot = w;
        bumped = '';
        ahead = '';
        const g = map.ground(b, w.x, w.y);
        if (!w.inside && g !== ground) say(upper(g) + '.');
        ground = g;
        if (goal) guide();
      } else if (!w.moving) {
        const way = map.WAYS.find(d => d.facing === w.facing), held = view.ram[0x20] & 15;
        if (!way) return;
        const front = inFront(w, b, way), from = `${here} ${w.facing}`, there = w.inside && map.facing(view);
        if (faced && faced.from === from && !there) {
          const now = b.people.find(p => p.slot === faced.slot);
          if (now) say(`${upper(faced.call.replace(/^an? /, 'the '))} walked away, ${offsetWords(now)}.`, false); // who is not on the floor at all vanished, and their words tell that
        }
        faced = there ? { from, call: front, slot: there.slot } : null;
        if (held && held === w.facing) { // pushing this way and not going anywhere. A battle about to begin does that too.
          if (map.open(b, (w.x + way.x + w.size) % w.size, (w.y + way.y + w.size) % w.size)) return;
          if (bumped !== way.name + here) {
            if (bumped === 'maybe ' + way.name + here) {
              const shut = map.tryDoor(view, (w.x + way.x + w.size) % w.size, (w.y + way.y + w.size) % w.size);
              bumped = way.name + here;
              ahead = shut ? 'locked door' : front;
              say(ahead === 'open' ? 'Blocked.' : `Blocked, ${ahead}.`, clock() - doorAt > 4000); // after what is in the room
            }
            else bumped = 'maybe ' + way.name + here;
          }
        } else if (w.inside && front !== ahead) {
          const opened = ahead === 'chest' && front === 'open chest'; // the game tells what was in it
          ahead = front;
          if (!opened && !/^(open|wall)$/.test(front)) say(`${upper(front)}, ${way.name}.`, false);
        }
      }
    }

    // ---- Battles ----
    function onBattle(was, now) {
      if (!was || was.screen !== 'battle') {
        for (const key of [...Object.keys(STEP), 'z', 'x']) if (key !== tapping) release(key); // a key from walking would move the hand, or choose
        first = now.enemies;
        blow = {};
        stopWalking('');
        list = null;
      }
      if (now.enemies.length > first.length) first = now.enemies;
      now.first = first;
      if (!was || was.screen !== 'battle') return tell(game.describe(now));
      // The first menu after a round waits for the last message of the round.
      if (now.choice) return say(game.announce(was, now), fresh && !!was.choice);
      // Boxes flicker as they are drawn and erased. What has been said stays said until its person's box is gone.
      const b = now.boxes;
      say(game.battleNews({ boxes: blow }, now), false);
      blow = !b.who ? { ...b } : !b.whom ? { who: b.who, what: b.what || blow.what, result: b.result, note: b.note } : { ...blow, ...b };
    }

    // The picture of the world, in words.
    const whereWords = () => `You are${map.nearest(view, map.where(view)).replace(/^, /, ' ')}.`;
    const worldWords = () => `Map of the world. ${whereWords()} Press J for every town and cave and how far away it is. Z closes the map.`;

    // The puzzle on the ship opens when X has been pressed 55 times with Z held down. The game counts, but never says so.
    let presses = 0;
    function countPresses() {
      const n = view.ram[0x25], held = view.ram[0x42] === 4 && (view.ram[0x20] & 0xC0) === 0xC0;
      if (held && n > presses) {
        if (n > 55) { if (presses <= 55) say('Too many. Press Enter to open the menu, X to close it, and start again.'); }
        else if (n < 55 && Math.floor(n / 10) > Math.floor(presses / 10)) say(`${n} of 55.`);
      }
      if (held || n < presses) presses = n;
    }

    // m: the memory now. Acts only on a state seen twice in a row, so a half-drawn screen is never spoken.
    // While the team is chosen, every arrow goes forward in the game, even Up. So going back is five quick steps
    // forward, and only the last one is told.
    let going = null, lift = '';
    // W: the picture of the world. The game wants X held down while Right Shift is pressed.
    // It looks at the buttons only between steps, so they stay down until the picture starts.
    let chord = 0, away = 0;
    function endChord() {
      if (chord > 1) release('Select');
      if (chord) release('x');
      chord = away = 0;
    }
    function holdChord(now) {
      if (!chord) return;
      if (++chord === 2) return press('Select');
      away = now && now.screen === 'map' ? 0 : away + 1;
      if (away > 1 || (now && now.screen === 'world')) return endChord();
      if (chord > 40) { endChord(); say('The map of the world did not open. Press W again.'); }
    }
    function worldMap() {
      if (last.screen === 'world') return closeWorld();
      if (last.screen !== 'map' || last.words || map.where(view).inside) return say('The map of the world only works outside.');
      if (chord) return;
      chord = 1;
      press('x');
    }
    // The game looks at the buttons only when its picture is finished, which takes seconds. So the button stays down until the picture is gone.
    // Always Z: the game still counts X as held, from when it opened the picture.
    let closing = 0;
    const letGo = () => { if (closing) release('z'); closing = 0; };
    function closeWorld() {
      if (closing) return;
      closing = clock();
      press('z');
      say('Closing the map.');
    }
    // In a battle the game repeats a key that is held for a sixth of a second. On the screen you see the hand slide on and let go,
    // but by ear it is one press that moves twice, or a Z that chooses Fight and then the first enemy. So the game gets a short press of ours.
    const STEP = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
    const ours = new Set(); // keys that are down and that the game was not given
    let tapping = '', tapped = -1000, taps = [], hope = -1; // hope: where the presses on their way will have moved the hand
    function tap(key) {
      if (tapping || taps.length || clock() - tapped < 50) { if (taps.length < 6) taps.push(key); return; }
      tapping = key;
      tapped = clock();
      press(key);
    }
    const endTap = () => { if (tapping) release(tapping); tapping = ''; tapped = clock(); };
    function nextTap() {
      if (taps.length && last && last.screen !== 'battle') taps = [];
      if (tapping) { if (clock() - tapped >= 60) endTap(); return; }
      if (clock() - tapped < 50) return;
      if (taps.length) { const key = taps.shift(); tapped = -1000; const rest = taps; taps = []; tap(key); taps = rest; } else if (clock() - tapped > 400) hope = -1;
    }
    function battleKey(name, repeat) { // true when the key was ours
      const step = STEP[name], c = last.choice, button = /^[zx]$/i.test(name) && name.toLowerCase();
      if (!step && !button) return false;
      if (button && !c && first.length && !last.enemies.length) return false; // the fight is won, and holding Z goes through the messages
      if (repeat) return true;
      ours.add(name.toLowerCase());
      if (button) hope = -1;
      if (button || (c && /^(magic|item)$/.test(c.menu))) { tap(button || name); return true; }
      if (!c || c.menu !== 'command') { tap(step > 0 ? 'ArrowDown' : 'ArrowUp'); return true; }
      const list = game.TURN, from = hope >= 0 ? hope : list.indexOf(c.text), to = from + step, end = list.length - 1;
      if (to < 0 || to > end) { say(`${step < 0 ? 'Top' : 'End'} of list. ${game.place(list[from])}`); return true; }
      hope = to;
      tap(to === end ? 'ArrowRight' : from === end ? 'ArrowLeft' : step > 0 ? 'ArrowDown' : 'ArrowUp');
      return true;
    }
    // A key has come up. True when the game must not see that: it never saw the key go down, or we are holding it.
    function keepsDown(name) {
      const key = name.toLowerCase();
      return ours.delete(key) || (!!closing && key === 'z') || tapping.toLowerCase() === key;
    }
    const letGoAll = () => { letGo(); endChord(); taps = []; if (tapping) endTap(); };
    function goOn(now) {
      last = now;
      if (going.down) { going.down = false; return release('ArrowDown'); }
      if (going.left) { going.left--; going.still = 0; going.down = true; return press('ArrowDown'); }
      if (++going.still < 3) return;
      hero = now.classes[now.slot];
      tell(hero);
      if (going.z) { lift = 'z'; press('z'); }
      going = null;
    }
    function onParty(name, repeat) { // true when the key was ours
      const step = { ArrowUp: 5, ArrowLeft: 5, ArrowDown: 1, ArrowRight: 1 }[name];
      if (/^i$/i.test(name)) { if (!repeat) say(game.about(last.classes[last.slot])); return true; }
      if (!going && step !== 5) return false;
      if (repeat) return true;
      going = going || { left: 0, down: false, still: 0, z: false };
      if (step) going.left = (going.left + step) % 6;
      else if (/^z$/i.test(name)) going.z = true;
      return true;
    }
    // The game was put back to an earlier spot. Start over, so the next look tells where that is.
    function moved() {
      stopWalking('');
      letGoAll();
      list = helping = goal = last = spot = lit = jobs = null;
      unwell = illness();
      pending = bumped = ahead = '';
    }
    function look(m) {
      view = m;
      const now = game.read(m);
      if (lift) { release(lift); lift = ''; }
      nextTap();
      holdChord(now);
      if (closing && (!now || now.screen !== 'world' || clock() - closing > 15000)) letGo();
      if (going && now && now.screen === 'party') return goOn(now);
      if (going && now && now.screen === 'ready') return; // the hand is being drawn again
      if (going && now) { if (going.down) release('ArrowDown'); going = null; }
      // Let go at once when the map is covered. Speech waits for a second look, but a held key goes on walking, or chooses something.
      if (walking && walking.key && (!now || now.screen !== 'map' || now.words)) { release(walking.key); walking.key = ''; }
      if (!now) {
        pending = '';
        if (!gone) { gone = clock(); looked = 0; } else looked += Math.min(100, clock() - seen);
        seen = clock();
        if (walking && clock() - gone > 300) stopWalking('');
        // Screens fade for a second or so. Much longer than that is a screen we don't read, or a computer so busy that the game stands still.
        // So only the time that we could look counts.
        if (last && !told && looked > 6000) { told = true; list = null; say('This screen doesn\'t talk yet.', false); }
        return;
      }
      if (gone) dark = Math.max(dark, clock() - gone);
      gone = 0;
      told = false;
      const key = JSON.stringify(now);
      if (key !== pending) { pending = key; times = 1; return; }
      // People's words are written out a few letters at a time, and a menu being drawn has no hand yet, so give those longer.
      if (++times < ((now.screen === 'map' && now.words) || now.screen === 'story' ? 4 : now.screen === 'boxes' && !now.choice ? 12 : now.screen === 'healed' ? 6 : now.screen === 'ready' ? 10 : 2)) return;
      // While a place loads, pieces of an old menu can be in memory with no hand. Nothing real starts that way.
      if (now.screen === 'boxes' && !now.choice && last && (/^(map|battle|name|ready|shop)$/.test(last.screen) || (last.screen === 'menu' && /\bHP\b/.test(now.boxes.join(' '))))) return;
      if (now.screen === 'party') hero = now.classes[now.slot];
      if (now.screen !== 'map') { if (now.screen !== 'world' || !last || last.screen !== 'world') list = null; stopWalking(''); }
      if (now.screen === 'shop') goal = null;
      const was = last, before = health;
      last = now;
      if (was && was.screen === 'world' && now.screen === 'map') list = null; // it was about the whole world
      if (was && was.screen === 'battle' && now.screen !== 'battle') for (const key in STEP) { // one that is still down walks again
        ours.delete(key.toLowerCase());
        if (taken === key) taken = '';
      }
      if (view.sram) health = game.team(view).map(h => `${h.hp} ${h.ail}`);
      if (now.screen === 'healed') { // who is better? When nobody is, the last one chosen
        const better = game.team(view).filter((h, i) => was && was.screen !== 'healed' && before[i] !== health[i]);
        return was && was.screen === 'healed' ? undefined : tell(better.map(h => `${game.fullCall(h)}, ${h.hp} of ${h.max} HP.`).concat('Press Z.').join(' '));
      }
      if (now.screen === 'map') { countPresses(); return onMap(was, now); }
      if (now.screen === 'world') { if (!was || was.screen !== 'world') tell(worldWords()); return; }
      if (now.screen === 'battle') return onBattle(was, now);
      if (/^(intro|title|party|ready|name)$/.test(now.screen)) { spot = null; goal = null; }
      tell(game.announce(was, now, hero, pressed));
    }

    // The screen that was here is gone, and it is not just fading into the next one.
    const lost = () => gone > 0 && clock() - gone > 1500;
    function summary() {
      if (last && lost() && looked < 6000) return 'The screen is changing.';
      if (!last || lost()) return 'This screen doesn\'t talk yet.';
      if (last.screen === 'map') return last.words || map.surroundings(view);
      if (last.screen === 'world') return worldWords();
      if (last.screen === 'puzzle') return `${game.puzzleRows(last)} ${game.describe(last) === game.SOLVED ? game.SOLVED : game.describe(last).match(/[^.]+\.$/)[0].trim()}`;
      if (last.screen === 'battle' && !last.choice) return [game.describe(last, hero), game.battleNews({ boxes: {} }, last)].filter(Boolean).join(' ');
      if (last.screen === 'order') return `${game.describe(last)} ${game.allInOrder(last)}`;
      return game.describe(last, hero);
    }

    // F1: the keys, one at a time, starting with what you can do here. Until it closes, the game gets no keys.
    // Control+F12 opens what's new the same way.
    let helping = null, line1 = 0, called = '';
    function openLines(name, lines) {
      stopWalking('');
      helping = lines;
      called = name;
      line1 = 0;
      say(helpLine());
    }
    function closeLines() { helping = null; say(called + ' closed.'); }
    const news = lines => helping && called === "What's new" ? closeLines() : openLines("What's new", lines);
    const helpLine = () => `${helping[line1]} ${line1 + 1} of ${helping.length}.`;
    function help() {
      if (helping && called === 'Help') return closeLines();
      const where = list ? 'places' : !last || lost() ? 'other' : last.screen;
      let first = '';
      if (where === 'map') {
        const w = map.where(view), way = map.WAYS.find(d => d.facing === w.facing), front = w.inside && way ? inFront(w, map.board(view, w), way) : '';
        first = last.words ? 'Z closes the words on the screen.' : map.facing(view) ? `Z talks to ${front}, in front of you.` : front === 'chest' ? 'Z opens the chest in front of you.' : '';
      }
      openLines('Help', game.help(where, view && view.ram && !(view.ram[0x2D] & 1) ? view.ram[0x42] : 0, first));
    }
    function helpKey(key) {
      const to = { ArrowDown: line1 + 1, ArrowUp: line1 - 1, Home: 0, End: helping.length - 1 }[key];
      if (/^(Escape|Backspace|x|Enter)$/i.test(key)) return closeLines();
      if (to === undefined) return;
      const edge = to < 0 ? 'Top of list. ' : to === helping.length ? 'End of list. ' : '';
      if (!edge) line1 = to;
      say(edge + helpLine());
    }

    // Returns true when the key was ours, so the game doesn't get it.
    // A key that was ours stays ours until it comes up, so closing a list with a long press doesn't press it in the game too.
    let taken = '';
    function key(name, shift, repeat) {
      if (repeat && taken === name && walking) return true;
      const acted = act(name, shift, repeat);
      if (!repeat) taken = acted ? name : '';
      const mine = acted || (!!repeat && taken === name);
      if (!mine) ours.delete(name.toLowerCase()); // the game sees it go down, so it has to see it come up
      return mine;
    }
    function act(name, shift, repeat) {
      fresh = true;
      pressed = name;
      const inGame = last && !/^(intro|title|party|ready|name)$/.test(last.screen);
      if (/^(Tab|F\d+)$/.test(name) && !walking) return false;
      if (helping) { if (!repeat || /^Arrow/.test(name)) helpKey(name); return true; }
      if (list) { if (!repeat || /^Arrow/.test(name)) listKey(name, shift); return true; }
      if (last && last.screen === 'party' && !lost()) return onParty(name, repeat);
      if (walking && !/^(Shift|Control|Alt|Meta)$/.test(name)) { stopWalking('Stopped.'); return true; }
      if (last && last.screen === 'world' && /^[zx]$/i.test(name) && !lost()) { if (!repeat) closeWorld(); return true; }
      if (last && last.screen === 'battle' && battleKey(name, repeat)) return true;
      const puzzle = last && last.screen === 'puzzle' && !lost();
      if (puzzle && /^z$/i.test(name) && !repeat && last.at !== undefined && !game.slides(last) && !/^Solved/.test(game.describe(last))) say('Can\'t slide.');
      const does = {
        j: () => lost() ? say(summary()) : openList(),
        k: () => lost() ? say(summary()) : puzzle ? say(game.gapWords(last)) : goal && last.screen === 'map' ? guideTo(goal) : say('No directions set. Press J, choose a place, and press Shift Enter.'),
        l: () => say(lost() ? summary() : puzzle ? game.puzzleRows(last) : last.screen === 'world' ? whereWords() : last.screen === 'order' ? game.allInOrder(last) : last.screen === 'map' ? map.surroundings(view) : 'You are not on the map.'),
        t: () => say(game.teamWords(view, !!last && last.screen === 'battle' && last.enemies.length > 0)),
        g: () => say(`${game.gold(view)} gold.`),
        w: () => lost() ? say(summary()) : worldMap(),
        i: () => say(lost() ? summary() : last.screen === 'gear' ? (last.mode ? 'Press Z first, and then I on anything in the list.' : last.thing ? game.aboutGoods(view, last.thing) : 'Empty. There is nothing here to tell about.')
          : last.screen !== 'shop' ? 'I tells about things for sale in a shop, and about your weapons and armor in the menu.' : last.item ? game.aboutGoods(view, last.item) : 'Press I on something for sale to hear about it.'),
        e: () => say(lost() ? summary() : last.screen === 'battle' ? `${game.enemyWords(last.enemies)}.` : 'You are not in a battle.')
      }[name.toLowerCase()];
      if (!does || !inGame || !view.ram) return false;
      if (!repeat) does();
      return true;
    }
    return { look, key, help, news, moved, summary, see: m => { view = m; }, walking: () => !!walking, keepsDown, stop: () => { letGoAll(); stopWalking(''); } };
  }
  return { create };
})();
if (typeof module !== 'undefined') module.exports = FinalFantasyPlayer;
