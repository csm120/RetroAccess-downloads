// Runs the page script against the real site in a hidden, muted Chrome and prints what would be spoken.
// Needs playwright-core: set PLAYWRIGHT to its folder if it is not installed here.
// Usage: node test/live.js "wait3000 Enter ArrowDown z"
// tap:ArrowDown presses and releases at once, the way JAWS passes arrow keys on.
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright-core');
const fs = require('fs');
const path = require('path');
const page = n => fs.readFileSync(path.join(__dirname, '../app/page', n), 'utf8');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] });
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const start = Date.now();
    let said = 0;
    await p.exposeFunction('reportSpeech', (origin, text) => { said++; console.log(`${((Date.now() - start) / 1000).toFixed(1)}  ${origin === 'https://www.emulatorjs.com' ? '' : 'WRONG ORIGIN ' + origin + ' '}${text}`); });
    p.on('pageerror', e => { if (/final|locate|heap|game/i.test(e.stack)) console.log('ERROR ' + e.stack.slice(0, 300)); });
    await p.addInitScript({ content: JSON.parse(page('scripts.json')).map(page).join('') });
    await p.addInitScript(() => { if (location.pathname === '/embed/content.html') addEventListener('message', e => { if (e.data && e.data.retroAccess) reportSpeech(e.origin, e.data.retroAccess.say); }); });
    await p.goto('https://www.retrogames.cc/nes-games/final-fantasy-usa.html', { waitUntil: 'domcontentloaded', timeout: 20000 });
    for (let i = 0; i < 100 && !said; i++) await p.waitForTimeout(250);
    for (const key of (process.argv[2] || '').split(' ').filter(Boolean)) {
      if (/^wait\d+$/.test(key)) { await p.waitForTimeout(+key.slice(4)); continue; }
      console.log('KEY ' + key);
      const tap = key.startsWith('tap:'), name = key.replace('tap:', '');
      await p.keyboard.down(name); if (!tap) await p.waitForTimeout(90); await p.keyboard.up(name); await p.waitForTimeout(600);
    }
    if (!said) { console.log('NOTHING SPOKEN'); process.exitCode = 1; }
  } finally { await browser.close(); }
})().catch(e => { console.error(e.message.slice(0, 400)); process.exit(1); });
