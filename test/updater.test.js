// Runs the real updater against a small local server and the signed setup that build.ps1 just made.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { createUpdater, newer, signedAs } = require('../app/updater.js');

const SETUP = path.join(__dirname, '..', 'dist', 'RetroAccessSetup.exe');
const OTHER = path.join(__dirname, '..', 'dist', 'RetroAccess', 'RetroAccess.exe'); // also signed by us, but not a setup

// Serves `file` as version `version`, and gives an updater for a player who has `current`.
async function offer(t, { file = SETUP, version, current = '0.0.1', change = a => a, bytes }) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ra update & 50%off! '));
  const data = bytes || fs.readFileSync(file), log = [];
  let files = 0;
  const server = http.createServer((q, r) => {
    if (q.url === '/file') { files++; return r.end(data); }
    if (q.url === '/moved') { r.writeHead(302, { location: '/file' }); return r.end(); }
    r.end(JSON.stringify({ tag_name: 'v' + version, assets: [change({
      name: 'RetroAccessSetup.exe', size: data.length, browser_download_url: `http://127.0.0.1:${server.address().port}/moved`,
      digest: 'sha256:' + crypto.createHash('sha256').update(data).digest('hex'),
    })] }));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.close(); server.closeAllConnections(); fs.rmSync(folder, { recursive: true, force: true }); });
  const make = (now = current) => createUpdater({ current: now, folder, log: x => log.push(x), feed: `http://127.0.0.1:${server.address().port}/latest` });
  return { make, folder, downloads: () => files, feed: () => `http://127.0.0.1:${server.address().port}/latest`, left: () => fs.readdirSync(folder).filter(f => f.startsWith('RetroAccessSetup')) };
}
const real = async () => (await signedAs(SETUP)).version;

test('version numbers are compared as numbers', () => {
  assert.ok(newer('0.10.0', '0.9.9'));
  assert.ok(!newer('0.1.0', '0.1.0'));
  assert.ok(!newer('0.1.0', '0.2.0'));
});

// What a player who presses F12 hears.
test('asked for, the check says there is nothing newer', async t => {
  const o = await offer(t, { version: '1.2.3', current: '1.2.3', bytes: Buffer.from('x') }), said = [];
  await o.make().check(x => said.push(x));
  assert.deepEqual(said, ['Checking for updates.', 'You have the newest version, 1.2.3.']);
  said.length = 0;
  await createUpdater({ current: '1.2.3', made: 'January 1st at 11:05 AM', folder: o.folder, log() {}, feed: o.feed() }).check(x => said.push(x));
  assert.equal(said[1], 'You have the newest version, 1.2.3, made January 1st at 11:05 AM.');
});
test('asked for while offline, the check says it did not work', async () => {
  const said = [], u = createUpdater({ current: '0.0.1', folder: os.tmpdir(), log() {}, feed: 'http://127.0.0.1:9/latest' });
  await u.check(x => said.push(x));
  assert.deepEqual(said, ['Checking for updates.', "I couldn't check for updates. Make sure you are online, then press F12 again."]);
});
test('asked for, a download we did not sign is refused out loud', async t => {
  const o = await offer(t, { version: '9.9.9', bytes: Buffer.from('not a setup') }), said = [];
  await o.make().check(x => said.push(x));
  assert.deepEqual(said, ['Checking for updates.', 'Version 9.9.9 is out. Downloading it while you play.', "The update couldn't be downloaded. Press F12 to try again later."]);
  assert.deepEqual(o.left(), []);
});
test('asked for, a new version is downloaded, and a second press says where things are', async t => {
  const version = await real(), o = await offer(t, { version }), said = [], u = o.make();
  const first = u.check(x => said.push(x));
  await u.check(x => said.push('again: ' + x));
  await first;
  const ready = `Version ${version} is ready. Save your game, close RetroAccess, and open it again to install it.`;
  assert.deepEqual(said, ['Checking for updates.', 'again: Still checking.', `Version ${version} is out. Downloading it while you play.`, ready]);
  said.length = 0;
  await u.check(x => said.push(x)); // already downloaded
  assert.deepEqual(said, ['Checking for updates.', ready]);
});
test('asking during the quiet check that runs at the start tells it once', async t => {
  const version = await real(), o = await offer(t, { version }), said = [], u = o.make();
  const quiet = u.quietly(x => said.push('quiet: ' + x));
  await Promise.all([quiet, u.check(x => said.push(x))]);
  assert.equal(said.filter(x => /ready/.test(x)).length, 1);
  said.length = 0;
  await o.make().quietly(x => said.push(x));
  assert.deepEqual(said, ['An update is ready. It installs the next time you open RetroAccess.']);
});
test('the quiet check leaves it to F12 when F12 came first', async t => {
  const version = await real(), o = await offer(t, { version }), said = [], u = o.make();
  await Promise.all([u.check(x => said.push(x)), u.quietly(x => said.push('quiet: ' + x))]);
  assert.match(said.at(-1), /is ready/);
  assert.ok(!said.some(x => /quiet|couldn't/.test(x)), said.join(' | '));
  assert.equal(o.downloads(), 1);
});
test('asking again gives an update that would not install another try', async t => {
  const version = await real(), o = await offer(t, { version }), said = [];
  await o.make().download();
  for (let i = 0; i < 3; i++) o.make().atStart(); // the last one says it failed
  await o.make().quietly(x => said.push(x));
  assert.deepEqual(said, []);
  await o.make().check(x => said.push(x));
  assert.match(said.at(-1), /is ready/);
});

test('a good update is downloaded, installed at the next start, then reported', async t => {
  const version = await real(), o = await offer(t, { version });
  assert.equal(await o.make().download(), version);
  assert.equal(o.make().atStart(), 'install');
  assert.equal(o.make(version).atStart(), 'updated');
  assert.deepEqual(o.left(), []);
  assert.equal(o.make(version).atStart(), '');
});

test('an update that will not install is tried twice, reported once, and not offered again', async t => {
  const version = await real(), o = await offer(t, { version });
  await o.make().download();
  assert.deepEqual([1, 2, 3, 4].map(() => o.make().atStart()), ['install', 'install', 'failed', '']);
  assert.equal(await o.make().download(), '');
});

test('the same or an older version is ignored', async t => {
  const version = await real(), o = await offer(t, { version, current: version });
  assert.equal(await o.make().download(), '');
});

const refused = (name, options, why) => test('refused: ' + name, async t => {
  const o = await offer(t, { version: await real(), ...options });
  await assert.rejects(o.make().download(), why);
  assert.deepEqual(o.left(), []);
  assert.equal(o.make().atStart(), '');
});
refused('not signed', { bytes: fs.readFileSync(process.execPath).subarray(0, 2e6) }, /not signed by us/);
refused('signed by someone else', { file: process.execPath }, /not signed by us/);
refused('another program of ours', { file: OTHER }, /it is .*, not RetroAccess/);
refused('an old setup passed off as a new one', { version: '9.9.9' }, /not RetroAccess 9\.9\.9/);
refused('a cut-off download', { change: a => ({ ...a, size: a.size + 1 }) }, /not complete/);
refused('a damaged download', { change: a => ({ ...a, digest: 'sha256:00' }) }, /damaged/);
refused('a setup changed after signing', { bytes: (() => { const b = Buffer.from(fs.readFileSync(SETUP)); b[b.length >> 1] ^= 1; return b; })() }, /not signed by us/);

test('a setup changed on disk after the check is not run', async t => {
  const o = await offer(t, { version: await real() });
  await o.make().download();
  fs.appendFileSync(path.join(o.folder, 'RetroAccessSetup.exe'), 'x');
  assert.equal(o.make().atStart(), '');
});

// A stand-in program, used as both the setup and RetroAccess: it writes its options in a file, then ends with FAKE_EXIT.
const { execFileSync } = require('child_process');
for (const [exit, name, opened] of [['3', 'when setup fails, RetroAccess is opened again', true], ['0', 'when setup works, only setup opens it', false]]) {
  test(name, async t => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ra install & 50%off! ')), app = path.join(folder, 'App.exe');
    t.after(() => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 }));
    fs.writeFileSync(path.join(folder, 'a.cs'), 'class A { static int Main(string[] a) { string p = System.Reflection.Assembly.GetExecutingAssembly().Location; ' +
      'System.IO.File.WriteAllText(p + ".ran", string.Join("|", a)); return int.Parse(System.Environment.GetEnvironmentVariable("FAKE_EXIT")); } }');
    execFileSync(process.env.WINDIR + '\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/target:winexe', '/out:App.exe', 'a.cs'], { cwd: folder });
    fs.copyFileSync(app, path.join(folder, 'RetroAccessSetup.exe'));
    process.env.FAKE_EXIT = exit;
    createUpdater({ current: '0.0.1', folder, log() {} }).install(app);
    await new Promise(r => setTimeout(r, 3000));
    const ran = f => { try { return fs.readFileSync(path.join(folder, f + '.ran'), 'utf8'); } catch { return null; } };
    assert.match(ran('RetroAccessSetup.exe'), /\/SILENT.*\/RELAUNCH=1/);
    assert.equal(ran('App.exe'), opened ? '--after-setup' : null);
  });
}
