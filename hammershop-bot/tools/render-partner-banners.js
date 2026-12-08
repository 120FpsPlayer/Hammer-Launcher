'use strict';

/**
 * Banners partners put on their websites, linking to hammerclient.com – the plain (not Christmas) Hammer Launcher look:
 * the voxel hammer with a halo, embers, the HAMMER LAUNCHER wordmark and a „Pobierz za darmo” button.
 *
 *   node tools/render-partner-banners.js [out dir]   → data/partner-banners/hammer-launcher-banner-<size>[@2x].png
 *
 * Sizes: 728×90, 468×60, 300×250, 970×250, each also at 2× for sharp screens – and the universal 1600×600
 * (hammer-launcher-banner-uniwersalny-1600x600.png) for sites that crop the picture to their own card (CSS
 * object-fit: cover): everything that matters sits in the middle (SAFE), the glow and embers run to the edges, so any
 * card from 16:9 to 4:1 shows all of it; the top-right corner stays clear of text for a site's own badge. The texts are the website's own claims
 * (web/pages/start.html). It prints OVERFLOW / OVERLAP when a text leaves the banner or runs into another one.
 * Needs Playwright (Chromium) like render-promo-banner.js; the hammer is assets/brand/logo-launcher-mark.png.
 * Icons: Font Awesome Free (CC BY 4.0). Font: Montserrat (OFL).
 */

const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const FA = path.dirname(require.resolve('@fortawesome/fontawesome-free/package.json'));
const FONT = path.join(path.dirname(require.resolve('@fontsource/montserrat/package.json')), 'files');
const MARK = path.join(ROOT, 'assets', 'brand', 'logo-launcher-mark.png');
const svg = (p) => fs.readFileSync(path.join(FA, 'svgs', p), 'utf8').replace('<svg', '<svg class="ico"');
const DISCORD = svg('brands/discord.svg');
const DOWNLOAD = svg('solid/download.svg');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'data', 'partner-banners'));
fs.mkdirSync(OUT, { recursive: true });

// deterministic embers
function embers(w, h, n, seed) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  let html = '';
  for (let i = 0; i < n; i++) {
    const x = rnd() * w;
    const y = h * (0.15 + 0.85 * Math.pow(rnd(), 0.6));
    const r = 0.8 + rnd() * 2.2 * Math.max(1, h / 250);
    const o = 0.25 + rnd() * 0.7;
    html += `<i class="ember" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${(r * 2).toFixed(1)}px;height:${(r * 2).toFixed(1)}px;opacity:${o.toFixed(2)}"></i>`;
  }
  return html;
}

const fontFace = [700, 800, 900].map((wt) => `
@font-face{font-family:M;font-weight:${wt};src:url(file://${FONT}/montserrat-latin-ext-${wt}-normal.woff2) format('woff2');unicode-range:U+0100-02AF,U+1E00-1EFF,U+2020,U+20A0-20AB,U+20AD-20CF,U+2113,U+2C60-2C7F,U+A720-A7FF;}
@font-face{font-family:M;font-weight:${wt};src:url(file://${FONT}/montserrat-latin-${wt}-normal.woff2) format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+2074,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}`).join('');

const BASE = `
${fontFace}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:transparent}
.b{position:relative;overflow:hidden;font-family:M,sans-serif;color:#fff;border-radius:var(--rad);
  background:
    radial-gradient(ellipse 55% 120% at var(--gx) 55%, rgba(255,138,30,.38), rgba(255,110,20,.10) 45%, transparent 70%),
    radial-gradient(ellipse 80% 70% at 50% 120%, rgba(255,120,30,.35), transparent 65%),
    linear-gradient(135deg,#1a0f07 0%,#0b0705 55%,#120a05 100%);
  box-shadow: inset 0 0 0 1px rgba(255,190,110,.38), inset 0 0 0 2px rgba(0,0,0,.6);}
.b::before{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none;
  background:linear-gradient(105deg,transparent 30%,rgba(255,220,160,.10) 45%,rgba(255,235,190,.22) 50%,rgba(255,220,160,.10) 55%,transparent 70%);}
.b::after{content:'';position:absolute;left:8%;right:8%;top:0;height:1px;
  background:linear-gradient(90deg,transparent,rgba(255,214,150,.95),transparent);}
.rays{position:absolute;inset:-50%;background:repeating-conic-gradient(from 0deg at var(--gx) 55%,rgba(255,170,80,.055) 0deg 6deg,transparent 6deg 15deg);
  -webkit-mask:radial-gradient(circle at var(--gx) 55%,#000 0,transparent 55%);mask:radial-gradient(circle at var(--gx) 55%,#000 0,transparent 55%)}
.ember{position:absolute;border-radius:50%;background:radial-gradient(circle,#fff3c4 0,#ffb347 40%,rgba(255,120,20,0) 72%);
  box-shadow:0 0 6px 1px rgba(255,150,40,.55)}
.halo{position:absolute;border-radius:50%;background:radial-gradient(circle,rgba(255,170,60,.55),rgba(255,120,20,.18) 45%,transparent 70%);filter:blur(2px)}
.hammer{position:absolute;filter:drop-shadow(0 0 10px rgba(255,150,40,.55)) drop-shadow(0 6px 10px rgba(0,0,0,.6))}
.wm{font-weight:900;letter-spacing:-.01em;line-height:.92;white-space:nowrap;text-shadow:0 2px 0 rgba(0,0,0,.35)}
.wm .w{color:#fff}
.wm .og{display:inline-block;filter:drop-shadow(0 0 7px rgba(255,140,40,.55)) drop-shadow(0 2px 0 rgba(0,0,0,.35))}
.wm .o{background:linear-gradient(180deg,#fff0c8 0%,#ffc878 40%,#ff9a36 75%,#ff7a1a 100%);-webkit-background-clip:text;background-clip:text;color:transparent;text-shadow:none}
.tag{font-weight:800;text-transform:uppercase;letter-spacing:.2em;color:#f2b673;white-space:nowrap}
.tag b{color:#ffd9a0;font-weight:900}
.cta{display:inline-flex;align-items:center;justify-content:center;gap:.5em;font-weight:900;text-transform:uppercase;white-space:nowrap;
  color:#2a1404;border-radius:999px;letter-spacing:.04em;
  background:linear-gradient(180deg,#ffd38a 0%,#ffa640 50%,#ff7f1f 100%);
  box-shadow:0 0 0 1px rgba(255,230,180,.7) inset,0 -2px 0 rgba(150,60,0,.35) inset,0 0 18px rgba(255,140,40,.6),0 3px 8px rgba(0,0,0,.5)}
.cta .ico{width:1em;height:1em;fill:#2a1404}
.url{font-weight:800;color:#fff;white-space:nowrap;letter-spacing:.02em}
.url span{color:#ffbe6a}
.chips{display:flex;gap:8px}
.chip{display:inline-flex;align-items:center;gap:6px;font-weight:800;white-space:nowrap;color:#ffe6c2;border-radius:999px;
  background:rgba(255,160,70,.10);box-shadow:inset 0 0 0 1px rgba(255,180,100,.35)}
.chip i{display:inline-block;width:6px;height:6px;border-radius:50%;background:#ffb04a;box-shadow:0 0 6px #ff9a2a}
.b.full{border-radius:0;box-shadow:none}
.b.full::after{display:none}
.free{position:absolute;font-weight:900;text-transform:uppercase;color:#2a1404;letter-spacing:.06em;border-radius:6px;
  background:linear-gradient(180deg,#fff0c8,#ffc46a);box-shadow:0 0 12px rgba(255,170,60,.6);transform:rotate(-6deg)}
`;

const at = (o) => Object.entries(o).map(([k, v]) => `${k}:${typeof v === 'number' ? v + 'px' : v}`).join(';');

const LAYOUTS = {
  // 728×90 leaderboard
  '728x90': (w, h) => `
    <div class="halo" style="${at({ left: 2, top: -14, width: 118, height: 118 })}"></div>
    <img class="hammer" src="file://${MARK}" style="${at({ left: 6, top: -8, width: 106, height: 106 })}">
    <div style="${at({ position: 'absolute', left: 118, top: 20 })}">
      <div class="wm" style="font-size:29px"><span class="w">HAMMER </span><span class="og"><span class="o">LAUNCHER</span></span></div>
      <div class="tag" style="font-size:9.5px;margin-top:9px;letter-spacing:.14em">Za darmo · <b>1000+ modów</b> · FPS boost</div>
    </div>
    <div style="${at({ position: 'absolute', right: 18, top: 0, height: h, display: 'flex', 'flex-direction': 'column', 'align-items': 'center', 'justify-content': 'center', gap: '7px' })}">
      <div class="cta" style="font-size:13px;height:34px;padding:0 18px">${DOWNLOAD}Pobierz za darmo</div>
      <div class="url" style="font-size:11px">hammer<span>client</span>.com</div>
    </div>`,
  // 468×60 banner
  '468x60': (w, h) => `
    <div class="halo" style="${at({ left: 0, top: -10, width: 80, height: 80 })}"></div>
    <img class="hammer" src="file://${MARK}" style="${at({ left: 4, top: -5, width: 70, height: 70 })}">
    <div style="${at({ position: 'absolute', left: 76, top: 11 })}">
      <div class="wm" style="font-size:22px"><span class="w">HAMMER </span><span class="og"><span class="o">LAUNCHER</span></span></div>
      <div class="url" style="font-size:10.5px;margin-top:6px">hammer<span>client</span>.com <span style="color:#d9a066;font-weight:700">· za darmo</span></div>
    </div>
    <div class="cta" style="${at({ position: 'absolute', right: 12, top: 15, height: 30, padding: '0 14px', 'font-size': '12px' })}">${DOWNLOAD}Pobierz</div>`,
  // 300×250 medium rectangle
  '300x250': (w, h) => `
    <div class="halo" style="${at({ left: 60, top: -10, width: 180, height: 150 })}"></div>
    <img class="hammer" src="file://${MARK}" style="${at({ left: 82, top: -6, width: 136, height: 136 })}">
    <div class="free" style="${at({ right: 16, top: 18, 'font-size': '11px', padding: '5px 8px' })}">Za darmo</div>
    <div style="${at({ position: 'absolute', left: 0, right: 0, top: 118, 'text-align': 'center' })}">
      <div class="wm" style="font-size:31px"><span class="w">HAMMER</span><br><span class="og"><span class="o">LAUNCHER</span></span></div>
      <div class="tag" style="font-size:8.5px;margin-top:9px;letter-spacing:.1em">1000+ modów · FPS boost · Hammer Client</div>
    </div>
    <div style="${at({ position: 'absolute', left: 0, right: 0, top: 198, display: 'flex', 'flex-direction': 'column', 'align-items': 'center', gap: '6px' })}">
      <div class="cta" style="font-size:13px;height:30px;padding:0 18px">${DOWNLOAD}Pobierz za darmo</div>
      <div class="url" style="font-size:10.5px">hammer<span>client</span>.com</div>
    </div>`,
  // 970×250 billboard
  '970x250': (w, h) => `
    <div class="halo" style="${at({ left: 8, top: 15, width: 210, height: 210 })}"></div>
    <img class="hammer" src="file://${MARK}" style="${at({ left: 12, top: 12, width: 204, height: 204 })}">
    <div style="${at({ position: 'absolute', left: 228, top: 40, width: 480 })}">
      <div class="tag" style="font-size:11px;letter-spacing:.24em;margin-bottom:9px">Darmowy launcher Minecrafta</div>
      <div class="wm" style="font-size:42px"><span class="w">HAMMER</span> <span class="og"><span class="o">LAUNCHER</span></span></div>
      <div style="font-weight:800;font-size:17px;color:#ffe6c2;margin-top:10px;white-space:nowrap">Graj więcej. Kombinuj mniej.</div>
    </div>
    <div class="chips" style="${at({ position: 'absolute', left: 228, top: 170 })}">
      <span class="chip" style="font-size:12px;padding:7px 12px"><i></i>1000+ modów z Modrinth</span>
      <span class="chip" style="font-size:12px;padding:7px 12px"><i></i>FPS boost jednym kliknięciem</span>
      <span class="chip" style="font-size:12px;padding:7px 12px"><i></i>Hammer Client w grze</span>
    </div>
    <div style="${at({ position: 'absolute', right: 30, top: 52, width: 214, display: 'flex', 'flex-direction': 'column', 'align-items': 'center', gap: '11px' })}">
      <div class="cta" style="font-size:15px;height:48px;padding:0 22px">${DOWNLOAD}Pobierz za darmo</div>
      <div class="url" style="font-size:15px">hammer<span>client</span>.com</div>
      <div style="font-weight:700;font-size:10.5px;color:#c99a6a;letter-spacing:.08em">WINDOWS 10 I 11</div>
    </div>`,
  // 1600×600 universal: the content in SAFE (x 267–1333, y 100–500), the card crops the rest
  '1600x600': (w, h) => `
    <div class="halo" style="${at({ left: 285, top: 110, width: 380, height: 380 })}"></div>
    <img class="hammer" src="file://${MARK}" style="${at({ left: 290, top: 112, width: 370, height: 370 })}">
    <div style="${at({ position: 'absolute', left: 676, top: 124 })}">
      <div class="tag" style="font-size:19px;letter-spacing:.26em;margin-bottom:22px">Darmowy launcher Minecrafta</div>
      <div class="wm" style="font-size:104px;line-height:.9"><span class="w">HAMMER</span><br><span class="og"><span class="o">LAUNCHER</span></span></div>
      <div style="display:flex;align-items:center;gap:18px;margin-top:24px">
        <div class="cta" style="font-size:22px;height:58px;padding:0 28px">${DOWNLOAD}Pobierz za darmo</div>
        <div class="url" style="font-size:24px">hammer<span>client</span>.com</div>
      </div>
    </div>`,
};

const GLOW_X = { '728x90': '9%', '468x60': '8%', '300x250': '50%', '970x250': '17%', '1600x600': '30%' };
const RAD = { '728x90': 10, '468x60': 8, '300x250': 14, '970x250': 16, '1600x600': 0 };
/** The universal banner: what any card from 16:9 to 4:1 keeps (CSS object-fit: cover), and a corner left for a site's badge. */
const SAFE = { '1600x600': { left: 267, right: 1333, top: 100, bottom: 500, corner: { left: 1240, bottom: 200 } } };
const fileName = (name) => (SAFE[name] ? `hammer-launcher-banner-uniwersalny-${name}` : `hammer-launcher-banner-${name}`);

(async () => {
  const browser = await chromium.launch();
  for (const [name, layout] of Object.entries(LAYOUTS)) {
    const [w, h] = name.split('x').map(Number);
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>${BASE}</style></head><body>
      <div class="b${SAFE[name] ? ' full' : ''}" style="width:${w}px;height:${h}px;--gx:${GLOW_X[name]};--rad:${RAD[name]}px">
        <div class="rays"></div>${embers(w, h, Math.min(Math.round((w * h) / 900) + 12, 320), w * 7 + h)}${layout(w, h)}
      </div></body></html>`;
    const file = path.join(OUT, `page-${name}.html`);
    fs.writeFileSync(file, html);
    for (const scale of SAFE[name] ? [1] : [1, 2]) {
      const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
      await page.goto('file://' + file);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(150);
      // nothing may stick out of the banner
      const over = await page.evaluate(() => [...document.querySelectorAll('.wm,.tag,.cta,.url,.chip')].filter((e) => { const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(); return r.right > innerWidth - 2 || r.bottom > innerHeight - 1 || r.left < 0 || r.top < 0; }).map((e) => e.className + ':' + e.textContent.trim().slice(0, 30)));
      if (over.length) console.log(name, 'OVERFLOW', over);
      const hits = await page.evaluate(() => { const els = [...document.querySelectorAll('.wm,.tag,.cta,.url,.chip,.free')]; const box = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); }; const out = []; for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { if (els[i].contains(els[j]) || els[j].contains(els[i])) continue; const a = box(els[i]), b = box(els[j]); if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) out.push(els[i].textContent.trim().slice(0, 18) + ' × ' + els[j].textContent.trim().slice(0, 18)); } return out; });
      if (hits.length) console.log(name, 'OVERLAP', hits);
      if (SAFE[name]) {
        const out = await page.evaluate((safe) => [...document.querySelectorAll('.wm,.tag,.cta,.url,img.hammer')].map((e) => {
          const g = document.createRange();
          g.selectNodeContents(e);
          // a text: each of its lines on its own (the wide second line may pass under the corner, the first may not)
          const rects = e.tagName === 'IMG' ? [e.getBoundingClientRect()] : [...g.getClientRects()].filter((r) => r.width > 1);
          const bad = rects.find((r) => r.left < safe.left || r.right > safe.right || r.top < safe.top || r.bottom > safe.bottom || (e.tagName !== 'IMG' && r.right > safe.corner.left && r.top < safe.corner.bottom));
          return bad ? `${(e.textContent || 'młotek').trim().slice(0, 20)} ${Math.round(bad.left)},${Math.round(bad.top)}–${Math.round(bad.right)},${Math.round(bad.bottom)}` : null;
        }).filter(Boolean), SAFE[name]);
        if (out.length) console.log(name, 'OUTSIDE SAFE', out);
      }
      await page.locator('.b').screenshot({ path: path.join(OUT, `${fileName(name)}${scale === 2 ? '@2x' : ''}.png`), omitBackground: true });
      await page.close();
    }
    fs.rmSync(file);
    console.log('ok', name);
  }
  await browser.close();
})();
