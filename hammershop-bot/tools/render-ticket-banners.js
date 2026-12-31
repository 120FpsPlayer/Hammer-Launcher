'use strict';

/**
 * The picture on top of a ticket channel of the Hammer Launcher server – one per kind of ticket (the owner, 26 December:
 * „ulepsz ten wygląd ticketa”): the kind's icon on a lit tile, its name, the voxel hammer with a halo, embers.
 *
 *   node tools/render-ticket-banners.js   → assets/banners-launcher/tickets/<type id>.jpg   (1200 × 270, ~50 KB each)
 *
 * A new kind of ticket in config.launcher.json needs a line in KINDS (test/ticket-look.test.js says so).
 * Needs Playwright (Chromium). Icons: Font Awesome Free (CC BY 4.0). Font: Montserrat (OFL).
 */

const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const FA = path.dirname(require.resolve('@fortawesome/fontawesome-free/package.json'));
const FONT = path.join(path.dirname(require.resolve('@fontsource/montserrat/package.json')), 'files');
const MARK = `data:image/png;base64,${fs.readFileSync(path.join(ROOT, 'assets', 'brand', 'logo-launcher-mark.png')).toString('base64')}`;
const OUT = path.join(ROOT, 'assets', 'banners-launcher', 'tickets');
const [W, H] = [1200, 270];

// id → title, the line under it, the icon; the colour of its light is the kind's own `color` in config.launcher.json
const KINDS = {
  support: ['POMOC', 'Razem to naprawimy', 'headset'],
  bug: ['ZGŁOŚ BŁĄD', 'Dzięki Tobie launcher jest lepszy', 'bug'],
  plus: ['HAMMER+ I PŁATNOŚCI', 'Hammer+, młotki, kody i Sklep', 'crown'],
  reward: ['ODBIERZ NAGRODĘ', 'Gratulacje – to Twoja wygrana!', 'gift'],
  partner: ['PARTNERSTWO', 'Zróbmy coś razem', 'handshake'],
  apply: ['REKRUTACJA', 'Dołącz do naszego zespołu', 'user-plus'],
  media: ['STREAMER / MEDIA', 'Nagrywasz? Streamujesz? Chodź do nas', 'clapperboard'],
  other: ['INNE', 'Pytania, pomysły i propozycje', 'comments'],
};

const TYPES = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.launcher.json'), 'utf8')).ticketTypes;
/** '#ff9a3c' → '255,154,60' */
const tintOf = (id) => TYPES.find((t) => t.id === id).color.match(/[0-9a-f]{2}/gi).map((x) => parseInt(x, 16)).join(',');

/** Embers in the same places on every run. */
function embers(seed, tint) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: 90 }, () => {
    const [x, y, r, o] = [rnd() * W, H * (0.1 + 0.9 * Math.pow(rnd(), 0.6)), 1 + rnd() * 3.4, 0.2 + rnd() * 0.7];
    const c = rnd() > 0.45 ? tint : '255,170,80';
    return `<i style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${r.toFixed(1)}px;height:${r.toFixed(1)}px;opacity:${o.toFixed(2)};background:rgb(${c});box-shadow:0 0 ${(r * 3).toFixed(1)}px rgba(${c},.9)"></i>`;
  }).join('');
}

const face = [600, 800, 900].flatMap((w) => ['latin-ext', 'latin'].map((set) =>
  `@font-face{font-family:M;font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(FONT, `montserrat-${set}-${w}-normal.woff2`)).toString('base64')}) format('woff2');unicode-range:${set === 'latin' ? 'U+0000-00FF,U+2000-206F' : 'U+0100-02AF'};}`)).join('');

function html([title, line, icon], tint, i, label = 'TICKET') {
  const svg = fs.readFileSync(path.join(FA, 'svgs', 'solid', `${icon}.svg`), 'utf8');
  return `<!doctype html><meta charset="utf-8"><style>${face}
*{box-sizing:border-box;margin:0}body{width:${W}px;height:${H}px;overflow:hidden;font-family:M;color:#fff;position:relative;
background:radial-gradient(ellipse 46% 130% at 13% 50%,rgba(${tint},.42),rgba(${tint},.10) 52%,transparent 74%),radial-gradient(ellipse 34% 120% at 88% 46%,rgba(255,140,40,.40),transparent 70%),radial-gradient(ellipse 80% 60% at 50% 118%,rgba(255,120,30,.34),transparent 66%),linear-gradient(120deg,#170d07,#0a0605 56%,#160c06)}
.grid{position:absolute;inset:0;background:linear-gradient(rgba(255,190,120,.05) 1px,transparent 1px) 0 0/100% 38px,linear-gradient(90deg,rgba(255,190,120,.05) 1px,transparent 1px) 0 0/38px 100%;-webkit-mask:radial-gradient(ellipse 70% 100% at 50% 50%,#000,transparent)}
.rays{position:absolute;inset:-60%;background:repeating-conic-gradient(from 4deg at 88.5% 49%,rgba(255,180,90,.07) 0 5deg,transparent 5deg 14deg);-webkit-mask:radial-gradient(circle at 88.5% 49%,#000,transparent 26%)}
i{position:absolute;border-radius:50%}
.edge{position:absolute;left:0;right:0;height:3px}.edge.b{bottom:0;background:linear-gradient(90deg,transparent,rgba(${tint},.95) 18%,#ffb45c 60%,transparent)}
.tile{position:absolute;left:56px;top:55px;width:160px;height:160px;border-radius:40px;display:grid;place-items:center;background:linear-gradient(160deg,rgba(${tint},.95),rgba(${tint},.55) 60%,rgba(${tint},.38));box-shadow:0 0 0 2px rgba(255,255,255,.22) inset,0 -14px 26px rgba(0,0,0,.28) inset,0 0 60px rgba(${tint},.62),0 14px 30px rgba(0,0,0,.55)}
.tile::before{content:"";position:absolute;inset:3px 3px 52%;border-radius:37px 37px 60px 60px;background:linear-gradient(rgba(255,255,255,.42),rgba(255,255,255,.04))}
.tile svg{position:relative;width:86px;height:86px;fill:#fff;filter:drop-shadow(0 5px 7px rgba(0,0,0,.42))}
.t{position:absolute;left:256px;top:0;height:100%;display:flex;flex-direction:column;justify-content:center;gap:13px;white-space:nowrap}
.k{align-self:flex-start;font-weight:800;font-size:16px;letter-spacing:.3em;color:rgb(${tint});padding:7px 10px 7px 15px;border-radius:99px;background:rgba(${tint},.13);box-shadow:inset 0 0 0 1.5px rgba(${tint},.45)}
h1{font-weight:900;font-size:${title.length > 14 ? 50 : 72}px;line-height:1.06;letter-spacing:-.01em;padding-bottom:.16em;margin-bottom:-.16em;background:linear-gradient(#fff 32%,#ffdcb4);-webkit-background-clip:text;color:transparent;filter:drop-shadow(0 4px 12px rgba(0,0,0,.6))}
p{font-weight:600;font-size:23px;color:#f3d9bf}
.h{position:absolute;right:30px;top:16px;width:236px;height:236px;object-fit:contain;filter:drop-shadow(0 0 26px rgba(255,150,40,.62)) drop-shadow(0 12px 18px rgba(0,0,0,.65))}
</style><div class="grid"></div><div class="rays"></div>${embers(7919 * (i + 3), tint)}<div class="tile">${svg}</div>
<div class="t"><span class="k">${label}</span><h1>${title}</h1><p>${line}</p></div><img class="h" src="${MARK}" alt=""><div class="edge b"></div>`;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  let i = 0;
  for (const [id, kind] of Object.entries(KINDS)) {
    await page.setContent(html(kind, tintOf(id), i++));
    await page.evaluate(() => document.fonts.ready.then(() => Promise.all([...document.images].map((m) => m.decode()))));
    const right = await page.evaluate(() => Math.max(...['h1', 'p'].map((q) => { const r = document.createRange(); r.selectNodeContents(document.querySelector(q)); return r.getBoundingClientRect().right; })));
    if (right > W - 260) throw new Error(`${id}: the text runs into the hammer (${Math.round(right)} px)`);
    await page.screenshot({ path: path.join(OUT, `${id}.jpg`), type: 'jpeg', quality: 88 });
    console.log('ok', id, Math.round(fs.statSync(path.join(OUT, `${id}.jpg`)).size / 1024), 'KB');
  }
  await browser.close();
}
if (require.main === module) main();
module.exports = { KINDS, W, H, html };
