'use strict';

/**
 * Puts PresentMon (Intel, MIT licence) into resources/tools – the exact version of src/catalog/presentmon.json, checked by its SHA-256. It
 * goes into the installer unchanged; „Test FPS” starts it only when the checksum is still right.
 *   node scripts/get-presentmon.js            the pinned one
 *   node scripts/get-presentmon.js --newest   shows the newest release with its checksum (to pin it by hand)
 */

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const PIN = path.join(__dirname, '..', 'src', 'catalog', 'presentmon.json');
const TO = path.join(__dirname, '..', 'resources', 'tools');
const sha = (b) => createHash('sha256').update(b).digest('hex');

(async () => {
  const headers = { 'user-agent': 'build-script', ...(process.env.GH_TOKEN ? { authorization: `Bearer ${process.env.GH_TOKEN}` } : {}) };
  if (process.argv.includes('--newest')) {
    const list = await (await fetch('https://api.github.com/repos/GameTechDev/PresentMon/releases?per_page=6', { headers })).json();
    for (const r of list) for (const a of r.assets) console.log(r.tag_name, a.name, a.size, a.digest ?? '', a.browser_download_url);
    const a = list.flatMap((r) => r.assets).find((x) => /^PresentMon-[\d.]+-x64\.exe$/.test(x.name));
    const b = Buffer.from(await (await fetch(a.browser_download_url)).arrayBuffer());
    console.log('PIN', JSON.stringify({ version: /-([\d.]+)-x64/.exec(a.name)[1], sha256: sha(b), url: a.browser_download_url }));
    fs.mkdirSync(TO, { recursive: true });
    fs.writeFileSync(path.join(TO, 'PresentMon.exe'), b);
    return;
  }
  const pin = JSON.parse(fs.readFileSync(PIN, 'utf8'));
  if (!pin.sha256) throw new Error('src/catalog/presentmon.json is empty: run with --newest and pin it.');
  const b = Buffer.from(await (await fetch(pin.url)).arrayBuffer());
  if (sha(b) !== pin.sha256) throw new Error(`PresentMon: another file than the pinned one (${sha(b)})`);
  fs.mkdirSync(TO, { recursive: true });
  fs.writeFileSync(path.join(TO, 'PresentMon.exe'), b);
  console.log(`PresentMon ${pin.version}, ${b.length} bytes, checksum right`);
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
