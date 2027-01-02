// Updates: a new setup file is downloaded while the player plays, and installed the next time RetroAccess opens.
// A download is used only if it is signed by Web Friendly Help LLC and really is the promised version of RetroAccess.
'use strict';
const { execFile, spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream/promises');

// A version already installed looks here for as long as anyone uses it. Don't move it.
// Version 0.2.0 and older look in RetroAccess-downloads, this repository's first name. GitHub sends them on, so never use that name again.
const FEED = 'https://api.github.com/repos/csm120/RetroAccess/releases/latest';
const ASSET = 'RetroAccessSetup.exe', PRODUCT = 'RetroAccess', PUBLISHER = 'CN=Web Friendly Help LLC,';
const MOST_BYTES = 500e6;

function newer(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

// Follows redirects, which GitHub uses for downloads, but never from https to http.
function get(url, redirects = 5) {
  return new Promise((done, fail) => {
    const secure = url.startsWith('https:');
    require(secure ? 'https' : 'http').get(url, { headers: { 'User-Agent': PRODUCT }, timeout: 30000 }, res => {
      const to = res.headers.location;
      if (res.statusCode >= 300 && res.statusCode < 400 && to && redirects) {
        res.resume();
        const next = new URL(to, url).href;
        return secure && !next.startsWith('https:') ? fail(new Error('redirect to http')) : get(next, redirects - 1).then(done, fail);
      }
      if (res.statusCode !== 200) { res.resume(); return fail(new Error('answer ' + res.statusCode)); }
      done(res);
    }).on('timeout', function () { this.destroy(new Error('no answer')); }).on('error', fail);
  });
}

// Windows checks the signature. The path goes in the environment, so no character in it can be read as a command.
function signedAs(file) {
  const script = '$ErrorActionPreference="Stop"; $s=Get-AuthenticodeSignature -LiteralPath $env:RA_FILE; $v=(Get-Item -LiteralPath $env:RA_FILE).VersionInfo; ' +
    '[Console]::OutputEncoding=[Text.Encoding]::UTF8; @{status="$($s.Status)";signer="$($s.SignerCertificate.Subject)";product="$($v.ProductName)".Trim();version="$($v.ProductVersion)".Trim()} | ConvertTo-Json -Compress';
  const shell = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  // An inherited PowerShell 7 module path would stop Windows PowerShell from loading its own signature command.
  const env = { ...process.env, RA_FILE: file };
  delete env.PSModulePath;
  return new Promise((done, fail) => execFile(shell, ['-NoProfile', '-NonInteractive', '-Command', script], { env, windowsHide: true, timeout: 60000 },
    (e, out) => { if (e) return fail(e); try { done(JSON.parse(out)); } catch (bad) { fail(bad); } }));
}

const hashOf = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

// made: when this copy was built, to tell two test copies of one version apart.
function createUpdater({ current, made = '', folder, log, feed = FEED }) {
  const notePath = path.join(folder, 'update.json'), setup = path.join(folder, ASSET);
  const readNote = () => { try { return JSON.parse(fs.readFileSync(notePath, 'utf8')) || {}; } catch { return {}; } };
  const writeNote = note => fs.writeFileSync(notePath, JSON.stringify(note));

  // Downloads a newer version, if there is one. Answers with its number once it is checked and ready, or ''.
  // retry: also an update that would not install before. found: told the number of a version that has to be downloaded.
  async function download({ retry = false, found = () => {} } = {}) {
    const body = [];
    for await (const part of await get(feed)) body.push(part);
    const release = JSON.parse(Buffer.concat(body));
    const version = String(release.tag_name).replace(/^v/, ''), asset = (release.assets || []).find(a => a.name === ASSET);
    if (!/^\d+\.\d+\.\d+$/.test(version) || !newer(version, current) || !asset) return '';
    const note = readNote();
    if (note.failed === version && !retry) return '';
    if (note.ready === version && fs.existsSync(setup)) return version;

    found(version);
    fs.mkdirSync(folder, { recursive: true });
    const part = setup + '.part';
    const hash = crypto.createHash('sha256');
    let size = 0;
    await pipeline(await get(asset.browser_download_url), async function* (chunks) {
      for await (const chunk of chunks) {
        size += chunk.length;
        if (size > MOST_BYTES) throw new Error('download too big');
        hash.update(chunk);
        yield chunk;
      }
    }, fs.createWriteStream(part));
    const sha256 = hash.digest('hex');
    const is = await (async () => {
      if (size !== asset.size) return 'the download is not complete';
      if (asset.digest && asset.digest !== 'sha256:' + sha256) return 'the download is damaged';
      // Windows only trusts the signature of a file with its real extension.
      fs.renameSync(part, setup);
      const s = await signedAs(setup);
      if (s.status !== 'Valid' || !s.signer.startsWith(PUBLISHER)) return `not signed by us (${s.status})`;
      // Stops an old version, or another signed program of ours, from being passed off as this update.
      if (s.product !== PRODUCT || s.version !== version) return `it is ${s.product} ${s.version}, not ${PRODUCT} ${version}`;
      return '';
    })();
    if (is) { for (const f of [part, setup]) fs.rmSync(f, { force: true }); throw new Error('update refused: ' + is); }
    writeNote({ ready: version, sha256, tries: 0 });
    log('update ready: ' + version);
    return version;
  }

  // The check that runs by itself after the game opens. It only speaks when there is something to install.
  let running = null, asked = false, coming = '';
  function quietly(say) {
    if (asked) return Promise.resolve(); // F12 came first, and it is doing the same
    running = download({ found: v => { coming = v; } }).then(ready => {
      if (ready && !asked) say('An update is ready. It installs the next time you open RetroAccess.');
    }).catch(e => log('update: ' + e.message)).finally(() => { running = null; coming = ''; });
    return running;
  }
  // F12: the same check, and it always answers. It waits for the quiet one, so nothing is downloaded twice at once.
  async function check(say) {
    const downloading = v => `Version ${v} is out. Downloading it while you play.`;
    if (asked) return say(coming ? downloading(coming) : 'Still checking.');
    asked = true;
    say(coming ? downloading(coming) : 'Checking for updates.');
    let found = '';
    try {
      await running;
      const ready = await download({ retry: true, found: v => { found = coming = v; say(downloading(v)); } });
      say(ready ? `Version ${ready} is ready. Save your game, close RetroAccess, and open it again to install it.` : `You have the newest version, ${current}${made && `, made ${made}`}.`);
    } catch (e) {
      log('update: ' + e.message);
      say(found ? "The update couldn't be downloaded. Press F12 to try again later." : "I couldn't check for updates. Make sure you are online, then press F12 again.");
    }
    asked = false;
    coming = '';
  }

  // At startup. 'install': run install() and quit. 'updated' or 'failed': tell the player. '': nothing happened.
  function atStart() {
    const note = readNote();
    if (!note.ready) return '';
    const clear = rest => { fs.rmSync(setup, { force: true }); writeNote(rest); };
    if (!newer(note.ready, current)) { clear({}); return note.tries ? 'updated' : ''; }
    if (note.tries >= 2) { clear({ failed: note.ready }); return 'failed'; }
    if (!fs.existsSync(setup) || hashOf(setup) !== note.sha256) { clear({}); return ''; }
    writeNote({ ...note, tries: note.tries + 1 });
    return 'install';
  }

  // Setup waits for RetroAccess to close, shows its progress, and opens RetroAccess again. If setup fails, this line opens it.
  // It uses "if errorlevel" because "||" does nothing after "start /wait".
  // Nothing in the line may need a console: a detached process has none, so a console program would open a window.
  function install(app) {
    const line = 'start "" /wait "%RA_SETUP%" /SILENT /SUPPRESSMSGBOXES /NORESTART /RELAUNCH=1 "/LOG=%RA_LOG%" & if errorlevel 1 start "" "%RA_APP%" --after-setup';
    const env = { ...process.env, RA_SETUP: setup, RA_LOG: path.join(folder, 'setup.log'), RA_APP: app };
    spawn(path.join(process.env.SystemRoot, 'System32', 'cmd.exe'), ['/d', '/s', '/c', `"${line}"`],
      { env, detached: true, windowsHide: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref();
  }

  return { download, quietly, check, atStart, install };
}

module.exports = { createUpdater, newer, signedAs };
