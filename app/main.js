// Background script: opens the game's page on retrogames.cc and passes its text to the speech helper.
// This is the only file that uses NW.js or Node. Web pages never get Node, because the site shows third-party ads.
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { createUpdater } = require('./updater.js');

const SITE = 'https://www.retrogames.cc/';
const GAME = SITE + 'nes-games/final-fantasy-usa.html';
const GAME_FRAME_ORIGIN = 'https://www.emulatorjs.com';
const LOG = path.join(nw.App.dataPath, 'retro-access.log');
const MOST_LOG = 1000000, MOST_PER_SECOND = 20;

fs.writeFileSync(LOG, '');
let logged = 0;
function log(text) {
  const line = `${new Date().toISOString()} ${text}\n`;
  logged += line.length;
  if (logged < MOST_LOG) fs.appendFile(LOG, line, () => {});
}

// The helper is started again if it crashes, because without it the player is in silence.
let helper = null, starts = 0, closing = false, gameWindow = null;
function startHelper() {
  starts++;
  helper = spawn(path.join(__dirname, 'speak', 'speak.exe'), { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  helper.on('error', e => { log('speech helper: ' + e.message); noSpeech(); });
  helper.stdin.on('error', e => log('speech helper input: ' + e.message));
  helper.stdout.on('data', d => log('speech helper: ' + d.toString().trim()));
  helper.on('exit', code => {
    if (closing) return nw.App.quit();
    log('speech helper stopped, code ' + code);
    if (starts < 5) setTimeout(() => { if (!closing) startHelper(); }, 500);
    else noSpeech();
  });
}
// Without the helper, the screen reader can still read an alert on the page. (A message box opened, but NVDA read only its button.)
function noSpeech() {
  if (gameWindow) gameWindow.eval(null, `(() => {
    const box = document.createElement('div');
    box.id = 'retro-access-alert';
    box.setAttribute('role', 'alert');
    document.body.append(box);
    setTimeout(() => { box.textContent = 'The game can no longer speak. Close it with Alt F4 and open it again.'; }, 200);
  })()`);
}
startHelper();

let second = 0, inSecond = 0;
function speak(text, interrupt) {
  const now = Math.floor(Date.now() / 1000);
  if (now !== second) { second = now; inSecond = 0; }
  if (++inSecond > MOST_PER_SECOND) return;
  const clean = text.slice(0, 1000).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  if (!clean) return;
  log(`${interrupt ? 'say' : 'queue'}: ${clean}`);
  if (helper.stdin.writable) helper.stdin.write(`${interrupt ? 1 : 0}\t${clean}\n`);
}

// Only the emulator's own site may ask for anything, and all it can ask for is speech and the check for updates.
function onMessage(event) {
  if (event.origin !== GAME_FRAME_ORIGIN) return;
  const m = event.data && event.data.retroAccess, text = m && m.say;
  if (typeof text === 'string') speak(text, m.interrupt !== false);
  else if (m && m.update === true) updater.check(words => speak(words, false));
}

// An ad must not send the whole window somewhere else. The window's own "navigation" event misses scripts that change
// the address, so this is done on the request. Redirecting to an empty script leaves the game where it is.
chrome.webRequest.onBeforeRequest.addListener(({ url }) => {
  if (url.startsWith(SITE)) return {};
  log('blocked leaving the site');
  return { redirectUrl: 'javascript:void(0)' };
}, { urls: ['http://*/*', 'https://*/*'], types: ['main_frame'] }, ['blocking']);

const version = nw.App.manifest.version;
const updater = createUpdater({ current: version, made: nw.App.manifest.made, folder: path.join(nw.App.dataPath, 'updates'), log });
const update = updater.atStart();
if (update === 'install') {
  speak('Installing an update. RetroAccess will open again by itself in about half a minute.', false);
  // Time to hear that before setup's window opens and the screen reader moves on to it.
  setTimeout(() => { closing = true; updater.install(process.execPath); helper.kill(); nw.App.quit(); }, 4000);
} else {
  if (update === 'updated') speak(`RetroAccess is updated to version ${version}.`, false);
  if (update === 'failed') speak('The update could not be installed. You still have the version you had. To get the new one, download RetroAccess setup and open it.', false);
  openGame();
  setTimeout(() => updater.quietly(words => speak(words, false)), 15000);
}

function openGame() {
  speak('Loading Final Fantasy.', false);
  nw.Window.open(GAME, { inject_js_start: 'page/bundle.js', title: 'Final Fantasy', width: 1280, height: 900, focus: true }, win => {
    gameWindow = win;
    if (nw.App.argv.includes('--after-setup') && helper.stdin.writable) helper.stdin.write('f\tRetroAccess\n');
    // The game frame sends its words to the frame around it, so listen there. Use this script's own addEventListener,
    // never the page's: a page could replace its own, get hold of onMessage and, through it, Node.
    win.on('document-start', frame => {
      if (frame && frame.location.href.startsWith(GAME_FRAME_ORIGIN + '/embed/content.html')) {
        window.EventTarget.prototype.addEventListener.call(frame, 'message', onMessage);
      }
    });
    win.on('new-win-policy', (frame, url, policy) => { policy.ignore(); log('blocked pop-up'); });
    win.on('closed', () => {
      closing = true;
      helper.stdin.end();
      setTimeout(() => { helper.kill(); nw.App.quit(); }, 2000);
    });
  });
}
