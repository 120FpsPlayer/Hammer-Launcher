'use strict';

/**
 * Draws the młotek – Hammer's own currency sign: the launcher's voxel hammer (the logo, hammer-client/tools/brand/
 * mark.svg) on a gold coin – instead of the system's hammer emoji, which looks different on every device and is
 * nobody's own. Everything but the logo's hammer is drawn here.
 *
 *   node scripts/gen-mlotek.js            writes the pictures below
 *   node scripts/gen-mlotek.js --check    fails when a written picture differs from what this script draws
 *   node scripts/gen-mlotek.js --layers   prints the flat coin as layers of polygons (JSON) – what
 *                                         scripts/gen-mlotek-font.py builds the colour font from
 *
 * Written pictures (the same for the launcher and for the website / panel – test/mlotek.test.js keeps them equal):
 *   src/renderer/assets/mlotek.svg, mlotek-s.svg                  the launcher
 *   ../hammershop-bot/web/public/assets/mlotek.svg, mlotek-s.svg  the website, /admin, Hammer AI
 *   ../hammershop-bot/assets/emojis-launcher/mlotek.svg           what the Discord emoji :mlotek: is rendered from
 *                                                                 (hammershop-bot/tools/render-assets.js)
 *
 * mlotek.svg is the detailed coin (voxel lines, a milled edge, sparks) for 28 px and more; mlotek-s.svg is the same
 * coin with fewer, bolder shapes for small sizes (12–24 px), where thin lines only blur. The colour font
 * (assets/fonts/mlotek.woff2, one glyph on U+1F528) is the small coin in flat colours: with it first in a page's font
 * list, every hammer emoji in a text is our coin – also where no picture fits (a select's option, a title, a toast).
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MARK = path.join(__dirname, '..', '..', 'hammer-client', 'tools', 'brand', 'mark.svg');
/** The dark edge round the hammer, so the amber stands off the gold. */
const OUTLINE = '#2a1205';

/**
 * The logo's hammer as flat voxel faces, back to front: [{ points: [[x, y]…], fill, line }] – centred on 0,0 and
 * scaled so its longer side is 1 (y points down, as in SVG). `line` is the face's own darker edge colour.
 */
function hammerFaces() {
  const svg = fs.readFileSync(MARK, 'utf8');
  const faces = [];
  for (const m of svg.matchAll(/<path\s([^>]*)\/>/g)) {
    const a = Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((x) => [x[1], x[2]]));
    const nums = a.d.match(/-?\d+(?:\.\d+)?/g).map(Number);
    const points = [];
    for (let i = 0; i < nums.length; i += 2) points.push([nums[i], nums[i + 1]]);
    faces.push({ points, fill: a.fill.toLowerCase(), line: a.stroke.toLowerCase() });
  }
  if (faces.length < 50) throw new Error('mark.svg: the hammer\'s faces were not found');
  const xs = faces.flatMap((f) => f.points.map((p) => p[0]));
  const ys = faces.flatMap((f) => f.points.map((p) => p[1]));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const size = Math.max(x1 - x0, y1 - y0);
  for (const f of faces) f.points = f.points.map(([x, y]) => [(x - (x0 + x1) / 2) / size, (y - (y0 + y1) / 2) / size]);
  return faces;
}

const n2 = (v) => String(Math.round(v * 100) / 100);
const place = (points, k, cx, cy) => points.map(([x, y]) => [cx + x * k, cy + y * k]);
const quads = (faces) => faces.map((f) => `M${f.map(([x, y]) => `${n2(x)} ${n2(y)}`).join('L')}Z`).join('');
/** The faces by colour, in the order the colours first appear (the faces never overlap, so the order is free). */
function byColour(faces) {
  const out = new Map();
  for (const f of faces) {
    if (!out.has(f.fill)) out.set(f.fill, { fill: f.fill, line: f.line, faces: [] });
    out.get(f.fill).faces.push(f.points);
  }
  return [...out.values()];
}

/**
 * The hammer as SVG, `size` across its longer side, centred on cx, cy. `outline`: the width of the dark edge round
 * it; `lines`: the width of the voxel lines (0 – flat faces); `shadow`: [dx, dy] of a flat shadow under it. `id`
 * names the hammer's outline inside the picture (it is drawn twice: the shadow and the edge).
 */
function hammerSvg({ cx, cy, size, outline, lines = 0, shadow, id = 'h' }) {
  const faces = hammerFaces().map((f) => ({ ...f, points: place(f.points, size, cx, cy) }));
  const whole = `<path id="${id}" d="${quads(faces.map((f) => f.points))}" stroke-width="${n2(outline * 2)}" stroke-linejoin="round"/>`;
  const under = shadow ? `<use href="#${id}" transform="translate(${n2(shadow[0])} ${n2(shadow[1])})" fill="#5a3203" stroke="#5a3203" opacity=".34"/>` : '';
  const edge = `<use href="#${id}" fill="${OUTLINE}" stroke="${OUTLINE}"/>`;
  // (flat faces get a hair of their own colour as a stroke – no see-through seams between the voxels)
  const body = `<g stroke-linejoin="round" stroke-width="${n2(lines || 0.45)}">${byColour(faces).map((c) => `<path d="${quads(c.faces)}" fill="${c.fill}" stroke="${lines ? c.line : c.fill}"/>`).join('')}</g>`;
  return { defs: whole, svg: `${under}${edge}${body}` };
}

/** Where the hammer sits on the 100 × 100 coin, and how thick its edge is. */
const ON_COIN = { small: { cx: 50.5, cy: 50.5, size: 57, outline: 3.1, shadow: [1.4, 2.6] }, detailed: { cx: 50.5, cy: 50.5, size: 55, outline: 2.3, lines: 0.42, shadow: [1.6, 2.8] } };
const FACE_R = { small: 38, detailed: 40 };

/** The coin, 100 × 100. `small`: the picture for small sizes – a thicker rim and edge, flat faces, no milled edge. */
function coinSvg({ small = false } = {}) {
  const id = small ? 's' : 'd';
  const inner = FACE_R[small ? 'small' : 'detailed'];
  const hammer = hammerSvg({ ...ON_COIN[small ? 'small' : 'detailed'], id: `h-${id}` });
  const defs = [
    `<linearGradient id="rim-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1b8"/><stop offset=".42" stop-color="#f7b92a"/><stop offset="1" stop-color="#9a5c07"/></linearGradient>`,
    `<radialGradient id="face-${id}" cx=".36" cy=".28" r=".85"><stop offset="0" stop-color="#fff4c8"/><stop offset=".42" stop-color="#ffcf4a"/><stop offset=".82" stop-color="#f0a51a"/><stop offset="1" stop-color="#c97c0a"/></radialGradient>`,
    `<linearGradient id="shine-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>`,
    `<clipPath id="in-${id}"><circle cx="50" cy="50" r="${inner}"/></clipPath>`,
    hammer.defs,
  ].join('');
  const parts = [
    // the rim with its dark edge, then the face set a little into it
    '<circle cx="50" cy="50" r="48.5" fill="#6b3d04"/>',
    `<circle cx="50" cy="50" r="47" fill="url(#rim-${id})"/>`,
    small ? '' : '<circle cx="50" cy="50" r="43.6" fill="none" stroke="#7a4806" stroke-opacity=".55" stroke-width="5.4" stroke-dasharray="1.15 2.28"/>',
    `<circle cx="50" cy="50" r="${inner + 1.3}" fill="#8f5606"/>`,
    `<circle cx="50" cy="50" r="${inner}" fill="url(#face-${id})"/>`,
    // a gloss across the upper left of the face and a dark crescent at its lower right – the coin is not flat
    `<g clip-path="url(#in-${id})"><ellipse cx="33" cy="26" rx="40" ry="24" fill="url(#shine-${id})" opacity=".55" transform="rotate(-28 33 26)"/><circle cx="50" cy="50" r="${inner}" fill="none" stroke="#a15f06" stroke-opacity=".5" stroke-width="5" transform="translate(-1.6 -1.9)"/></g>`,
    hammer.svg,
    // sparks by the head, as on the logo
    small ? '' : '<g fill="#fff8dc"><rect x="70" y="18.5" width="4.6" height="4.6" rx=".6"/><rect x="78" y="27.5" width="3.2" height="3.2" rx=".5" opacity=".85"/><rect x="63.5" y="14.6" width="2.6" height="2.6" rx=".4" opacity=".7"/></g>',
    // the light on the rim's upper left
    `<path d="M 13.2 33.5 A 40.5 40.5 0 0 1 44 9.9" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="${small ? 3.2 : 2.2}" stroke-linecap="round"/>`,
  ].join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>${defs}</defs>${parts}</svg>\n`;
}

// ── The flat coin as layers of polygons – for the colour font, which has no gradients and no strokes ──

const ring = (cx, cy, r, steps = 72) => Array.from({ length: steps }, (_, i) => [cx + r * Math.cos((2 * Math.PI * i) / steps), cy + r * Math.sin((2 * Math.PI * i) / steps)]);
/** A band along an arc (degrees, clockwise on the screen from the right), between two radii. */
function arcBand(cx, cy, r0, r1, from, to, steps = 24) {
  const at = (r, t) => [cx + r * Math.cos((t * Math.PI) / 180), cy + r * Math.sin((t * Math.PI) / 180)];
  const out = [];
  for (let i = 0; i <= steps; i++) out.push(at(r1, from + ((to - from) * i) / steps));
  for (let i = steps; i >= 0; i--) out.push(at(r0, from + ((to - from) * i) / steps));
  return out;
}
/**
 * The faces grown by `by` on every side, as overlapping contours (the font fills their union): the faces themselves,
 * a bar along every outer edge and a disc on every outer corner. An edge two faces share lies inside – it needs none.
 */
function grown(faces, by) {
  const key = (p) => `${Math.round(p[0] * 50)},${Math.round(p[1] * 50)}`;
  const seen = new Map();
  for (const f of faces) {
    f.forEach((p, i) => {
      const q = f[(i + 1) % f.length];
      const k = [key(p), key(q)].sort().join('|');
      seen.set(k, { p, q, n: (seen.get(k)?.n || 0) + 1 });
    });
  }
  const out = faces.map((f) => f.slice());
  const corners = new Map();
  for (const { p, q, n } of seen.values()) {
    if (n !== 1) continue;
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const [nx, ny] = [(-(q[1] - p[1]) / len) * by, ((q[0] - p[0]) / len) * by];
    out.push([[p[0] + nx, p[1] + ny], [q[0] + nx, q[1] + ny], [q[0] - nx, q[1] - ny], [p[0] - nx, p[1] - ny]]);
    corners.set(key(p), p);
    corners.set(key(q), q);
  }
  for (const p of corners.values()) out.push(ring(p[0], p[1], by, 12));
  return out;
}
/** A face made a hair bigger about its middle – flat layers side by side would show a seam otherwise. */
function swollen(points, by) {
  const [mx, my] = [points.reduce((s, p) => s + p[0], 0) / points.length, points.reduce((s, p) => s + p[1], 0) / points.length];
  return points.map(([x, y]) => { const d = Math.hypot(x - mx, y - my) || 1; return [x + ((x - mx) / d) * by, y + ((y - my) / d) * by]; });
}

/**
 * The small coin in flat colours, bottom layer first: [{ color: '#rrggbb', alpha, contours: [[[x, y]…]…] }] in the
 * coin's 100 × 100 box (y down).
 */
function flatLayers() {
  const { cx, cy, size, outline, shadow } = ON_COIN.small;
  const faces = hammerFaces().map((f) => ({ ...f, points: place(f.points, size, cx, cy) }));
  const body = grown(faces.map((f) => f.points), outline);
  const r = FACE_R.small;
  const round = (contours) => contours.map((c) => c.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]));
  return [
    { color: '#6b3d04', alpha: 1, contours: [ring(50, 50, 48.5)] },
    { color: '#f3b22c', alpha: 1, contours: [ring(50, 50, 47)] },
    { color: '#c98a12', alpha: 1, contours: [arcBand(50, 50, r + 1.3, 47, 20, 140)] }, // the rim's shaded lower right
    { color: '#ffe9a8', alpha: 1, contours: [arcBand(50, 50, 43.3, 46.2, 198, 262)] }, // the light on its upper left
    { color: '#8f5606', alpha: 1, contours: [ring(50, 50, r + 1.3)] },
    { color: '#ffc93e', alpha: 1, contours: [ring(50, 50, r)] },
    { color: '#ffdd78', alpha: 1, contours: [ring(44.5, 43.5, 29.5)] }, // the face is lighter towards the upper left
    { color: '#5a3203', alpha: 0.34, contours: body.map((c) => c.map(([x, y]) => [x + shadow[0], y + shadow[1]])) },
    { color: OUTLINE, alpha: 1, contours: body },
    ...byColour(faces).map((c) => ({ color: c.fill, alpha: 1, contours: c.faces.map((f) => swollen(f, 0.14)) })),
  ].map((l) => ({ ...l, contours: round(l.contours) }));
}

/** What the font is built from, as text – its hash is kept beside the font (scripts/mlotek-font.lock). */
const layersJson = () => JSON.stringify({ box: 100, codepoint: 0x1f528, layers: flatLayers() });
const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');

const LAUNCHER_ASSETS = path.join(__dirname, '..', 'src', 'renderer', 'assets');
const BOT = path.join(__dirname, '..', '..', 'hammershop-bot');
const WEB_ASSETS = path.join(BOT, 'web', 'public', 'assets');
/** Every picture this script writes: path → content. */
const FILES = () => {
  const [coin, small] = [coinSvg(), coinSvg({ small: true })];
  return {
    [path.join(LAUNCHER_ASSETS, 'mlotek.svg')]: coin,
    [path.join(LAUNCHER_ASSETS, 'mlotek-s.svg')]: small,
    [path.join(WEB_ASSETS, 'mlotek.svg')]: coin,
    [path.join(WEB_ASSETS, 'mlotek-s.svg')]: small,
    [path.join(BOT, 'assets', 'emojis-launcher', 'mlotek.svg')]: coin,
  };
};
/** The colour font: the launcher's copy, the website's copy and the note of what it was built from. */
const FONT = {
  launcher: path.join(LAUNCHER_ASSETS, 'fonts', 'mlotek.woff2'),
  web: path.join(WEB_ASSETS, 'fonts', 'mlotek.woff2'),
  lock: path.join(__dirname, 'mlotek-font.lock'),
};

if (require.main === module) {
  if (process.argv.includes('--layers')) {
    process.stdout.write(layersJson());
  } else {
    const check = process.argv.includes('--check');
    let wrong = 0;
    for (const [file, text] of Object.entries(FILES())) {
      if (check) {
        const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : null;
        if (now !== text) { wrong += 1; console.error(`✗ ${path.relative(process.cwd(), file)} – inny niż rysuje scripts/gen-mlotek.js`); }
      } else {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, text);
        console.log(`${path.relative(process.cwd(), file)} (${(text.length / 1024).toFixed(1)} KB)`);
      }
    }
    if (check) { if (wrong) process.exit(1); console.log('młotek: pliki zgodne z rysunkiem'); }
  }
}

module.exports = { coinSvg, hammerSvg, hammerFaces, flatLayers, layersJson, sha, FILES, FONT, OUTLINE };
