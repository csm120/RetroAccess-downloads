// Runs in every frame before the site's own code. Only the emulator's frame does anything.
// It never changes the game's memory. It reads it, presses keys only to walk somewhere the player chose, and sends words to the frame around it, where main.js listens.
// Not to window.top: in NW.js that is the frame around the game, but in Chrome it is the whole page.
(() => {
  // Everything around the game is menus, an article and ads. Inert leaves it on screen, but screen readers and the
  // Tab key skip it, so NVDA does not read the article aloud while the game loads.
  function keepOnly(frameId) {
    const tidy = () => {
      for (let el = document.getElementById(frameId); el && el !== document.body; el = el.parentElement) {
        for (const other of el.parentElement.children) if (other !== el && !other.inert && other.id !== 'retro-access-alert') other.inert = true;
      }
    };
    new MutationObserver(tidy).observe(document, { childList: true, subtree: true });
  }
  if (location.host === 'www.retrogames.cc') keepOnly(location.pathname.startsWith('/embed/') ? 'ejs-content-frame' : 'gameFrame');
  if (location.host !== 'www.emulatorjs.com') return;

  // The frame around the game has the "Play Now" link that the site waits for. Click it until the game says it began.
  if (location.pathname === '/embed/content.html') {
    keepOnly('game-frame');
    let seconds = 0;
    const starter = setInterval(() => {
      const link = document.getElementById('ejs-start-game');
      if (++seconds < 30) { if (link) link.click(); return; }
      clearInterval(starter);
      window.postMessage({ retroAccess: { say: 'The game did not start. Close this window and try again.' } }, location.origin);
    }, 1000);
    window.addEventListener('message', e => { if (e.origin === location.origin && e.data === 'retroAccess started') clearInterval(starter); });
    return;
  }
  if (location.pathname !== '/embed/game.html') return;

  const game = FinalFantasy;

  // ---- How loud the game is ----
  // Whatever the emulator plays goes through a volume control of ours on its way to the speakers. Speech is not part of it.
  const SOUND = 'RetroAccess sound', controls = new Map();
  let level = 10, silent = false;
  try { [level, silent] = JSON.parse(localStorage.getItem(SOUND)) || [10, false]; } catch { /* the first time, or not allowed */ }
  if (!(level >= 1 && level <= 10)) level = 10;
  const loudness = () => silent ? 0 : (level / 10) ** 2; // even steps to the ear
  const connect = AudioNode.prototype.connect, disconnect = AudioNode.prototype.disconnect;
  AudioNode.prototype.connect = function (to, ...rest) {
    if (!(to instanceof AudioDestinationNode)) return connect.call(this, to, ...rest);
    if (!controls.has(to)) {
      const control = this.context.createGain();
      control.gain.value = loudness();
      connect.call(control, to);
      controls.set(to, control);
    }
    connect.call(this, controls.get(to), ...rest);
    return to;
  };
  AudioNode.prototype.disconnect = function (to, ...rest) {
    return to === undefined ? disconnect.call(this) : disconnect.call(this, controls.get(to) || to, ...rest);
  };
  // The emulator has a mute of its own, which F9 or the button on the page turns on, and the site remembers it.
  // Both are one switch here, so the sound is never off without a word.
  const remember = () => { try { localStorage.setItem(SOUND, JSON.stringify([level, silent])); } catch { /* it still works until the game closes */ } };
  function takeMute() {
    const button = document.querySelector('button[data-btn=mute]');
    if (!window.EJS_emulator || !window.EJS_emulator.muted || !button) return;
    button.click();
    silent = true;
    for (const c of controls.values()) c.gain.value = loudness();
    remember();
  }
  function setSound(step) {
    takeMute();
    const was = silent, to = Math.max(1, Math.min(10, level + step));
    silent = step ? false : !silent;
    const stuck = !was && step && to === level;
    if (!was) level = to;
    for (const c of controls.values()) c.gain.value = loudness();
    remember();
    say(silent ? 'Game sound off.' : `Game sound ${was ? 'on, ' : ''}${level * 10} percent${!stuck ? '' : step > 0 ? ', the loudest' : ', the quietest. M turns it off'}.`);
  }
  let memory = null, memoryAt = 0, base = -1, parts = null, nextSearch = 0, nextParts = 0, nextFocus = 0, outOfStep = 0;
  const others = []; // memory that other code made, or that the game made when it started again. The one with the game in it is used.
  let quietUntil = 0, lastSaid = '', toldLost = false, toldSilent = false;

  const keep = (instance, imports) => {
    const found = [...Object.values(instance.exports), ...Object.values(imports || {}).flatMap(m => Object.values(m))].find(v => v instanceof WebAssembly.Memory);
    if (!found || found === memory || others.some(o => o.memory === found)) return;
    if (memory) { others.push({ memory: found, until: Date.now() + 120000 }); return; }
    memory = found;
    memoryAt = Date.now();
    window.parent.postMessage('retroAccess started', location.origin);
  };
  for (const name of ['instantiate', 'instantiateStreaming']) {
    const original = WebAssembly[name];
    WebAssembly[name] = async function (source, imports) {
      const result = await original.call(this, source, imports);
      keep(result.instance || result, imports);
      return result;
    };
  }

  function say(text, interrupt = true) {
    if (!text) return;
    lastSaid = text;
    window.parent.postMessage({ retroAccess: { say: text, interrupt } }, location.origin);
  }

  // Walking presses the same keys the player would.
  const CODES = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, z: 90, x: 88, Select: 16 };
  const NAMES = { z: 'KeyZ', x: 'KeyX', Select: 'ShiftRight' };
  function send(type, key) {
    const canvas = document.querySelector('canvas'), to = (canvas && canvas.closest('[tabindex]')) || document;
    to.dispatchEvent(new KeyboardEvent(type, { key: key === 'Select' ? 'Shift' : key, code: NAMES[key] || key, location: key === 'Select' ? 2 : 0, keyCode: CODES[key], which: CODES[key], bubbles: true, cancelable: true }));
  }
  const player = FinalFantasyPlayer.create(game, FinalFantasyMap, { say, press: k => send('keydown', k), release: k => send('keyup', k), now: () => Date.now() });
  window.addEventListener('blur', player.stop);
  document.addEventListener('focusout', e => {
    const canvas = document.querySelector('canvas'), box = canvas && canvas.closest('[tabindex]');
    if (box && e.relatedTarget && !box.contains(e.relatedTarget)) player.stop();
  });

  // Application role: NVDA and JAWS pass the arrow keys and letters to the game instead of using them to read the page.
  function prepareFocus() {
    const canvas = document.querySelector('canvas');
    const box = canvas && canvas.closest('[tabindex]');
    if (!box || Date.now() < nextFocus) return;
    nextFocus = Date.now() + 500;
    if (box.getAttribute('role') !== 'application') {
      box.setAttribute('role', 'application');
      box.setAttribute('aria-label', game.NAME + '. F1 for help.');
    } else if (box.contains(document.activeElement) && document.hasFocus()) {
      nextFocus = Infinity;
      return;
    } else if (Date.now() - memoryAt > 10000) {
      return;
    }
    window.focus();
    box.focus();
    // The screen reader announces the game area now. Wait for that, or it would cut off our first line.
    quietUntil = Date.now() + 1500;
  }

  // Is the game in memory that came later? Then that is the one being played.
  function lookElsewhere() {
    while (others.length && Date.now() > others[0].until) others.shift();
    for (const o of others) {
      const at = game.locate(new Uint8Array(o.memory.buffer));
      if (at < 0) continue;
      player.stop();
      memory = o.memory;
      base = at;
      parts = null;
      nextParts = outOfStep = 0;
      others.splice(0, others.indexOf(o) + 1);
      return;
    }
  }
  const current = () => Nes.view(new Uint8Array(memory.buffer), base, parts);

  function watch() {
    if (!memory) return;
    prepareFocus();
    if (others.length && Date.now() >= nextSearch) { nextSearch = Date.now() + 500; lookElsewhere(); if (base < 0) nextSearch = 0; }
    const heap = new Uint8Array(memory.buffer);
    if (base < 0) {
      if (Date.now() < nextSearch) return;
      base = game.locate(heap);
      nextSearch = Date.now() + 500;
      if (base < 0 && !toldLost && Date.now() - memoryAt > 45000) { toldLost = true; say('I can\'t find the game\'s text. The site may have changed its version of the game.'); }
      if (base < 0) return;
      takeMute();
      if (silent && !toldSilent) { toldSilent = true; say('Game sound is off. M turns it on.'); }
    }
    if (Date.now() < quietUntil) return;
    // The screen is enough for the opening menus. The rest needs the game's own memory, found once its sprites are up.
    if (!parts && Date.now() >= nextParts) { parts = Nes.connect(heap, base, game.MARK); nextParts = Date.now() + 500; }
    // If what we read hasn't matched the picture once in ten seconds, it may be an old copy. Look again, and keep this one if there is no other.
    if (parts) outOfStep = Nes.inStep(heap, base, parts) ? 0 : outOfStep + 1;
    if (outOfStep > 200) { outOfStep = 0; parts = Nes.connect(heap, base, game.MARK) || parts; }
    player.look(current());
  }
  setInterval(watch, 50);

  // The emulator saves with F2, loads with F4 and mutes with F9, all when the key comes up, and says nothing.
  // It gets F2 and F4 only when there is something to do, and never F9, which is the same as M.
  let saved = false, passed = '';
  const emulatorKey = key => {
    if (base < 0) return;
    if (key === 'F4' && !saved) return say('Nothing saved yet. F2 saves your spot.');
    passed = key;
  };
  window.addEventListener('keyup', e => {
    if (e.isTrusted && player.keepsDown(e.key)) return e.stopImmediatePropagation(); // we are still holding it down
    if (!e.isTrusted || e.shiftKey || !/^F[249]$/.test(e.key)) return;
    const go = passed === e.key;
    passed = '';
    if (!go) return e.stopImmediatePropagation();
    if (e.key === 'F2') { saved = true; return say('Spot saved. F4 comes back here, until you close RetroAccess.'); }
    say('Back at your saved spot.');
    player.moved();
    quietUntil = Date.now() + 600; // it takes a moment
  }, true);

  // JAWS catches the arrow keys and passes them on with no time between press and release. The game checks its
  // buttons 60 times a second and would miss them, so a release that comes too soon is held back.
  const HOLD = 80, pressedAt = {}, releases = {};
  window.addEventListener('keydown', e => {
    if (!e.isTrusted) return;
    clearTimeout(releases[e.code]);
    pressedAt[e.code] = performance.now();
  }, true);
  window.addEventListener('keyup', e => {
    const early = HOLD - (performance.now() - pressedAt[e.code]);
    if (!e.isTrusted || !(early > 0)) return;
    e.stopImmediatePropagation();
    const { target, key, code, keyCode, location } = e;
    releases[code] = setTimeout(() => target.dispatchEvent(new KeyboardEvent('keyup', { key, code, keyCode, which: keyCode, location, bubbles: true, cancelable: true })), early);
  }, true);

  window.addEventListener('keydown', e => {
    const news = e.key === 'F12' && e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey;
    if (!e.isTrusted || ((e.ctrlKey || e.altKey || e.metaKey) && !news)) return;
    const act = news ? () => player.news(WHATS_NEW) : {
      F1: player.help,
      F2: () => emulatorKey('F2'),
      F4: () => emulatorKey('F4'),
      F7: () => say(player.summary()),
      F8: () => say(lastSaid || 'Nothing to repeat.'),
      F12: () => window.parent.postMessage({ retroAccess: { update: true } }, location.origin)
    }[e.key];
    if (act && e.shiftKey) return;
    const sound = { m: 0, M: 0, F9: 0, '-': -1, _: -1, '=': 1, '+': 1 }[e.key];
    if (sound !== undefined && base >= 0 && !player.walking()) {
      if (sound || !e.repeat) setSound(sound);
      e.preventDefault();
      return e.stopImmediatePropagation();
    }
    if (base >= 0) player.see(current()); // the memory can have moved since the last look
    if (act && !player.walking()) { if (!e.repeat) act(); } else if (!player.key(e.key, e.shiftKey, e.repeat)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
})();
