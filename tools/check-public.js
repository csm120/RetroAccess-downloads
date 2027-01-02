// Checks what the public gets, without signing in: the website, the download link, and a real update. release.ps1 runs it last.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { createUpdater, signedAs } = require('../app/updater.js');
const version = require('../app/package.json').version;
const SITE = 'https://csm120.github.io/RetroAccess/';
const LINK = 'https://github.com/csm120/RetroAccess/releases/latest/download/RetroAccessSetup.exe';
let bad = 0;

async function check(name, run) {
  try { console.log(`ok: ${name}${await run() || ''}`); } catch (e) { bad++; console.log(`FAILED: ${name}: ${e.message}`); }
}
function expect(got, wanted) { if (got !== wanted) throw new Error(`got "${got}", wanted "${wanted}"`); }

(async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ra-public-'));
  // The website can take a minute or two to change after a push, so it is given three.
  await check('website shows this version', async () => {
    for (let i = 0; ; i++) {
      const r = await fetch(SITE + 'changelog.html', { cache: 'no-store' });
      if (r.ok && (await r.text()).includes(`Version ${version}<`)) return;
      if (i === 18 || r.status === 404) throw new Error(r.ok ? 'still an older version' : 'answer ' + r.status);
      await new Promise(w => setTimeout(w, 10000));
    }
  });
  for (const page of ['', 'tips.html', 'games.html', 'accessibility.html']) await check('page ' + (page || 'index.html'), async () => expect((await fetch(SITE + page)).status, 200));
  await check('download link', async () => {
    const r = await fetch(LINK), file = path.join(work, 'RetroAccessSetup.exe');
    expect(r.status, 200);
    fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    const s = await signedAs(file);
    expect(s.status, 'Valid'); expect(s.version, version);
  });
  const offered = async current => createUpdater({ current, folder: fs.mkdtempSync(path.join(work, 'copy-')), log() {} }).download();
  await check('an older copy is offered the update', async () => expect(await offered('0.0.1'), version));
  await check('a current copy is offered nothing', async () => expect(await offered(version), ''));
  fs.rmSync(work, { recursive: true, force: true });
  process.exit(bad ? 1 : 0);
})();
