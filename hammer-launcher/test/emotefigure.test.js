'use strict';

/* Emotki na żywo (src/renderer/js/emotefigure.js): the player's own skin doing an emote in the Sklep and on Szafa →
   „Emotki”; a duo emote with Hammer Bot.
   - the baked emotes (assets/emotes/rigs.js, written by hammer-client's EmoteBakeTest) cover every emote the launcher
     shows, for its whole length, and the points the game's side worked out agree with the numbers in the file;
   - Hammer Bot's skin is what scripts/gen-hammerbot.js draws;
   - in Chromium on the fake launcher of scripts/preview.js: the launcher's own maths gives the game's points, the
     picture is drawn and moves, a duo shows two figures, fx-hold stops the loop, less motion gives a still picture,
     closing the window lets the WebGL context go, and without WebGL the plain icon stays.
   The Chromium part needs Playwright's Chromium – without it those tests are skipped. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const RIGS = require('../src/renderer/assets/emotes/rigs.js');
const bot = require('../scripts/gen-hammerbot.js');

let chromium = null;
let mock = null;
let PAGE = null;
let available = false;
try {
  ({ chromium } = require('playwright'));
  ({ mock, PAGE } = require('../scripts/preview'));
  available = fs.existsSync(chromium.executablePath());
} catch {
  // Playwright is a development tool – a machine without it still runs every other test
}
const skip = available ? false : 'Chromium (Playwright) is not installed here – npx playwright install chromium';

const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');
/** Every frame of a baked rig: 36 whole numbers each (a joint's place × pos, a rotation × rot). */
function framesOf(rig) {
  const raw = Buffer.from(rig.d, 'base64');
  const n = rig.c.length ? raw.length / 2 / rig.c.length : 1;
  assert.equal(n, Math.floor(n), 'whole frames');
  const frames = [];
  for (let f = 0; f < n; f++) {
    const row = rig.k.slice();
    rig.c.forEach((k, i) => (row[k] = raw.readInt16LE((f * rig.c.length + i) * 2)));
    frames.push(row);
  }
  return frames;
}
/** A part's point as the game's model parts turn: its joint + Rz · Ry · Rx · the point. */
function gamePoint(row, part, [x, y, z]) {
  const [px, py, pz, rx, ry, rz] = row.slice(part * 6, part * 6 + 6).map((v, i) => v / (i < 3 ? RIGS.pos : RIGS.rot));
  const y1 = Math.cos(rx) * y - Math.sin(rx) * z;
  const z1 = Math.sin(rx) * y + Math.cos(rx) * z;
  const x2 = Math.cos(ry) * x + Math.sin(ry) * z1;
  const z2 = -Math.sin(ry) * x + Math.cos(ry) * z1;
  return [px + Math.cos(rz) * x2 - Math.sin(rz) * y1, py + Math.sin(rz) * x2 + Math.cos(rz) * y1, pz + z2];
}
const near = (a, b, eps, what) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= eps, `${what}: ${a.map((n) => n.toFixed(3))} ≠ ${b}`));

test('the baked emotes cover every emote the launcher shows, for its whole length', () => {
  const shop = read('src', 'renderer', 'views', 'shop.js');
  const skin = read('src', 'renderer', 'views', 'skin.js');
  const keys = (text) => [...text.matchAll(/(\w+): \[/g)].map((m) => m[1]);
  const sold = keys(/const EMOTES = \{([\s\S]*?)\n {2}\};/.exec(shop)[1]);
  const free = keys(/const FREE_EMOTES = \{([^}]*)\}/.exec(skin)[1]);
  const duo = [.../const DUO_EMOTES = new Set\(\[([^\]]*)\]\)/.exec(shop)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
  const crew = [.../const CREW_EMOTES = new Set\(\[([^\]]*)\]\)/.exec(shop)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
  assert.ok(sold.length >= 23 && free.length === 5 && duo.length === 3 && crew.length === 5, 'the lists were read');
  const all = new Set([...sold, ...free, ...duo, ...crew]);
  assert.deepEqual([...all].filter((id) => !RIGS.emotes[id]), [], 'every emote of the Sklep and of Skórka is baked');
  assert.deepEqual(Object.keys(RIGS.emotes).filter((id) => !all.has(id)), [], 'and nothing the launcher does not show');
  for (const [id, e] of Object.entries(RIGS.emotes)) {
    assert.equal(Boolean(e.duo), duo.includes(id), `${id}: played by two`);
    assert.equal(Boolean(e.crew), crew.includes(id), `${id}: played by a crew`);
    assert.equal(e.rigs.length, e.crew ? 3 : e.duo ? 2 : 1, `${id}: figures`);
    if (e.duo) assert.ok(e.apart > 16 && e.apart < 40, `${id}: how far apart the two stand`);
    assert.ok(e.still > 0 && e.still < e.ms / 1000, `${id}: the telling moment`);
    for (const rig of e.rigs) {
      const frames = framesOf(rig);
      assert.equal(frames.length, (e.ms * RIGS.fps) / 1000 + 1, `${id}: frames for the whole emote`);
      assert.deepEqual(frames[0], rig.k, `${id}: starts standing`);
      assert.deepEqual(frames.at(-1), rig.k, `${id}: ends standing`);
      // a standing player: the arms hang at the shoulders, the legs at the hips
      assert.deepEqual([rig.k[12], rig.k[13], rig.k[18], rig.k[25], rig.k[31]].map((v) => v / RIGS.pos), [-5, 2, 5, 12, 12], id);
    }
  }
});

test('the points the game worked out agree with the baked numbers', () => {
  assert.equal(RIGS.marks.length, 6);
  assert.ok(RIGS.check.length >= 5, 'a few frames to check');
  assert.ok(RIGS.check.some((c) => c.role === 1), 'also the other half of a duo emote');
  for (const c of RIGS.check) {
    const row = framesOf(RIGS.emotes[c.id].rigs[c.role])[c.frame];
    c.points.forEach((p, part) => near(gamePoint(row, part, RIGS.marks[part]), p, 0.002, `${c.id}, part ${part}`));
  }
});

test('the walks and the poses: every one the wardrobe has is baked and goes round; a pose also with something in the hands', () => {
  const MOVES = require('../src/renderer/assets/emotes/moves.js');
  const styles = JSON.parse(read('src', 'renderer', 'assets', 'styles', 'styles.json')).items.filter((i) => ['walk', 'pose'].includes(i.slot));
  assert.deepEqual(Object.keys(MOVES.moves).sort(), styles.map((i) => i.id).sort());
  assert.equal(MOVES.pos, RIGS.pos);
  assert.equal(MOVES.rot, RIGS.rot);
  for (const [id, m] of Object.entries(MOVES.moves)) {
    const walk = id.startsWith('walk_');
    assert.equal(m.rigs.length, walk ? 1 : 3, id);
    assert.ok(m.still >= 0 && m.still * 1000 <= m.ms, `${id}: the telling moment`);
    const all = m.rigs.map((rig) => framesOf(rig));
    for (const frames of all) {
      assert.ok(Math.abs(((frames.length - 1) * 1000) / m.fps - m.ms) <= 1, `${id}: frames for the whole round`);
      assert.deepEqual(frames.at(-1), frames[0], `${id}: the last frame is the first one again`);
      // the body stays over the feet: the hips and the neck within a few pixels of a standing player's (the ninja runs bent
      // far forward with the head in its place, so the hips go further back – the mod's MovesTest holds the head and the chest)
      const behind = id === 'walk_ninja' ? 5.8 : 4.2;
      for (const f of frames) {
        const [hx, hy, hz, neck] = [(f[24] + f[30]) / 2, f[25], f[26], f[1]].map((v) => v / MOVES.pos);
        assert.ok(Math.abs(hx) < 2.6 && Math.abs(hz) < behind && Math.abs(hy - 12) < 2.5 && Math.abs(neck) < 3.2, `${id}: ${[hx, hy, hz, neck]}`);
      }
    }
    // with an item the right hand is somewhere else than without one – but for who shows it
    if (!walk) assert.ok(all[0][0].some((v, k) => k >= 12 && k < 18 && Math.abs(v - all[1][0][k]) > 200), `${id}: a hand with something in it`);
  }
  const head = read('src', 'renderer', 'assets', 'emotes', 'moves.js').slice(0, 600);
  assert.match(head, /MoveBakeTest\.java/);
  assert.match(head, /HAMMER_BAKE_MOVES=1/);
  assert.ok(fs.statSync(path.join(ROOT, 'src', 'renderer', 'assets', 'emotes', 'moves.js')).size < 400 * 1024, 'well under 400 KB');
});

test('the light shows are the game\'s own, of today, and every emote has one – and what is held has its model and pictures', () => {
  const tool = path.join(ROOT, '..', 'hammer-client', 'tools', 'scenes2js.js');
  if (fs.existsSync(tool)) {
    const { translate, OUT } = require(tool);
    assert.equal(fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n'), translate(), 'run: node hammer-client/tools/scenes2js.js');
  }
  const scenes = read('src', 'renderer', 'assets', 'emotes', 'scenes.js');
  for (const id of Object.keys(RIGS.emotes)) assert.ok(scenes.includes(`case '${id}':`), `${id}: a show of its own`);
  const window = {};
  new Function('window', read('src', 'renderer', 'assets', 'emotes', 'props.js'))(window);
  const props = window.HS_EMOTE_PROPS;
  let held = 0;
  for (const [id, e] of Object.entries(RIGS.emotes)) {
    for (const one of e.props ?? []) {
      if (!one) continue;
      held += 1;
      const item = props.items[one[0]];
      assert.ok(item, `${id}: ${one[0]} – run: node scripts/gen-figure.js`);
      for (let n = 0; n < (item.n ?? 1); n += 1) assert.ok(props.pics[`${item.f ?? one[0].split('/')[1]}${n ? `_f${n}` : ''}`], `${id}: picture ${n} of ${one[0]}`);
      assert.ok(one[1] >= 0 && one[1] < one[2] && one[2] <= e.ms / 1000, `${id}: from when to when`);
    }
  }
  assert.ok(held >= 14, `${held} things are held`);
  // the tunes: on the note block's two octaves, inside their emote; only the two that make a noise of their own are without
  for (const [id, notes] of Object.entries(RIGS.tunes)) {
    assert.equal(notes.length === 0, ['boom', 's1forging'].includes(id), id);
    for (const [t, which, pitch, loud] of notes) assert.ok(t >= 0 && t < RIGS.emotes[id].ms / 1000 && which >= 0 && which < 16 && pitch >= 0 && pitch <= 25 && loud > 0 && loud <= 1, id);
  }
});

test('rigs.js says where it comes from and how to write it again', () => {
  const head = read('src', 'renderer', 'assets', 'emotes', 'rigs.js').slice(0, 600);
  assert.match(head, /EmoteBakeTest\.java/);
  assert.match(head, /HAMMER_BAKE_EMOTES=1 \.\/gradlew :common:cleanTest :common:test --tests '\*EmoteBakeTest\*'/);
  const source = path.join(ROOT, '..', 'hammer-client', 'common', 'src', 'test', 'java', 'pl', 'hammershop', 'client', 'core', 'EmoteBakeTest.java');
  if (fs.existsSync(source)) assert.match(fs.readFileSync(source, 'utf8'), /assets", "emotes", "rigs\.js"/);
  assert.ok(fs.statSync(path.join(ROOT, 'src', 'renderer', 'assets', 'emotes', 'rigs.js')).size < 900 * 1024, 'well under 900 KB (three figures for each crew emote, and the tunes)');
});

test('Hammer Bot\'s skin is what scripts/gen-hammerbot.js draws', () => {
  const px = Buffer.from(bot.draw());
  assert.ok(Buffer.from(bot.pixelsOf(bot.OUT)).equals(px), 'hammer-bot.png – run: node scripts/gen-hammerbot.js');
  assert.ok(Buffer.from(bot.pixelsOf(bot.pngOfScript(bot.OUT_JS))).equals(px), 'hammer-bot.js – run: node scripts/gen-hammerbot.js');
  assert.match(require('../src/renderer/assets/emotes/hammer-bot.js'), /^data:image\/png;base64,/);
  // a whole skin: every side of the first layer is painted, the second layer only in places
  const alpha = (x, y) => px[(y * 64 + x) * 4 + 3];
  for (const { at, box } of Object.values(bot.PARTS)) {
    const [w, h, d] = box;
    for (let y = at[1] + d; y < at[1] + d + h; y++) for (let x = at[0]; x < at[0] + 2 * (w + d); x++) assert.equal(alpha(x, y), 255, `painted at ${x}, ${y}`);
  }
  assert.equal(alpha(40, 8 + 6), 0, 'the second layer of the face is open under the brow');
  assert.equal(alpha(40, 8 + 1), 255, 'the brow');
});

/* ───────────── in Chromium ───────────── */

let browser = null;
const walks = [];
const ui = (name, walk) => walks.push([name, walk]);

/** The launcher's window on the fake launcher; an error in the page's console fails the test. */
async function withLauncher({ patch = null, width = 1240, height = 780, context = {} } = {}, walk) {
  const ctx = await browser.newContext({ viewport: { width, height }, ...context });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  try {
    await page.addInitScript(mock);
    for (const fn of [patch].flat().filter(Boolean)) await page.addInitScript(fn);
    await page.goto(PAGE);
    await page.waitForSelector('#app:not(.booting)');
    const until = (fn, value) => page.waitForFunction(fn, value, { timeout: 30000 }).then((handle) => handle.jsonValue());
    const debug = () => page.evaluate(() => window.HS.emoteFigure.debug());
    /** The Sklep's window of an emote. */
    const openEmote = async (id) => {
      await page.evaluate(() => window.HS.shopUi.openCatalog('emote'));
      await page.locator(`.shop-item[data-key="emote/${id}"]`).click();
    };
    /** What a picture on the page shows: how many pixels are painted, and a number that changes when the picture does. */
    const look = (selector) =>
      page.evaluate((sel) => {
        const c = document.querySelector(sel);
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let painted = 0;
        let sum = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] > 200) painted += 1;
          sum = (sum * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7 + d[i + 3]) % 2147483647;
        }
        return { painted, sum, width: c.width, height: c.height };
      }, selector);
    await walk({ page, until, debug, openEmote, look });
    assert.deepEqual(errors, [], 'no errors in the page');
  } finally {
    await ctx.close();
  }
}

ui('the launcher\'s own maths puts every part where the game does', async () => {
  await withLauncher({}, async ({ page }) => {
    const got = await page.evaluate(async () => {
      const data = await window.HS.emoteFigure.load();
      return data.check.map((c) => data.marks.map((mark, part) => window.HS.emoteFigure.pointOf(c.id, c.role, c.frame, part, mark)));
    });
    RIGS.check.forEach((c, n) => c.points.forEach((p, part) => near(got[n][part], p, 0.003, `${c.id}, part ${part}`)));
    // between two frames a part is between the two places – never somewhere else
    const mid = await page.evaluate(() => [22, 22.5, 23].map((f) => window.HS.emoteFigure.pointOf('wave', 0, f, 2, [-1, 10, 0])));
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(mid[1][k] - (mid[0][k] + mid[2][k]) / 2) < 0.35, 'halfway between two frames');
  });
});

ui('Sklep → an emote\'s window: the player\'s skin plays it, moving, and closing the window lets the context go', async () => {
  await withLauncher({}, async ({ page, until, debug, openEmote, look }) => {
    await openEmote('jacks');
    await page.locator('.shop-stage.live .emote-canvas').waitFor();
    assert.equal(await page.locator('.shop-stage.live .emote-name').allTextContents().then((t) => t.join('|')), 'Ty');
    assert.equal(await page.locator('.shop-stage.live .emote-who').textContent(), 'Tak zagra ją Twoja postać.');
    assert.equal(await page.locator('.shop-stage .shop-emote').count(), 0, 'the plain icon made room for the figure');
    await until(() => window.HS.emoteFigure.debug().looping && window.HS.emoteFigure.debug().painted[0] > 5);
    const a = await look('.shop-stage .emote-canvas');
    assert.ok(a.painted > 2500, `the figure is drawn (${a.painted} pixels)`);
    assert.ok(a.painted < a.width * a.height * 0.6, 'on a clear background');
    // …and it moves: a moment later the picture is another one
    await until((sum) => {
      const c = document.querySelector('.shop-stage .emote-canvas');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let s = 0;
      for (let i = 0; i < d.length; i += 4) s = (s * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7 + d[i + 3]) % 2147483647;
      return s !== sum;
    }, a.sum);
    const playing = await debug();
    assert.equal(playing.context, true);
    assert.equal(playing.made - playing.freed, 1, 'one WebGL context, however many pictures');
    assert.equal(playing.stages, 1);
    // the tiles behind the window are pictures of their own, drawn by the same context
    assert.ok((await page.locator('.shop-item .shop-emote.has-fig canvas.emote-still').count()) >= 20, 'still figures on the tiles');
    await page.keyboard.press('Escape');
    await until(() => !window.HS.emoteFigure.debug().context && !window.HS.emoteFigure.debug().looping && window.HS.emoteFigure.debug().stages === 0);
    const after = await debug();
    assert.equal(after.made, after.freed, 'the context is let go');
    // the tiles keep their pictures: they are copies
    assert.ok((await look('.shop-item[data-key="emote/jacks"] canvas.emote-still')).painted > 300);
    // and the next window gets a new context
    await openEmote('dance');
    await page.locator('.shop-stage.live .emote-canvas').waitFor();
    await until(() => window.HS.emoteFigure.debug().looping && window.HS.emoteFigure.debug().context);
  });
});

ui('a crew emote shows three: the player and two Hammer Bots in a circle', async () => {
  await withLauncher({}, async ({ page, until, openEmote, look }) => {
    await openEmote('teamdance');
    await page.locator('.shop-stage.live .emote-stage .emote-canvas').waitFor();
    assert.deepEqual(await page.locator('.shop-stage.live .emote-name').allTextContents(), ['Ty i Twoja ekipa']);
    assert.match(await page.locator('.shop-stage.live .emote-who').textContent(), /dwa Hammer Boty/);
    assert.equal((await page.locator('.shop-stage.live > .duo-mark').textContent()).trim(), 'w ekipie');
    await until(() => window.HS.emoteFigure.debug().painted[0] > 3);
    assert.ok((await look('.shop-stage .emote-canvas')).painted > 5000);
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  });
});

ui('a duo emote shows two figures: the player and Hammer Bot', async () => {
  await withLauncher({}, async ({ page, until, openEmote, look }) => {
    await openEmote('duodance');
    await page.locator('.shop-stage.live .emote-stage.duo .emote-canvas').waitFor();
    assert.deepEqual(await page.locator('.shop-stage.live .emote-name').allTextContents(), ['Ty', 'Hammer Bot']);
    assert.equal(await page.locator('.shop-stage.live .emote-who').textContent(), 'Ty i Hammer Bot – w grze drugą połowę gra inny gracz.');
    assert.equal(await page.locator('.shop-stage.live > .duo-mark').count(), 1, 'the duo mark stays');
    await until(() => window.HS.emoteFigure.debug().painted[0] > 3);
    assert.ok((await look('.shop-stage .emote-canvas')).painted > 3500);
    // the names stand under the two figures: the player on the left, the robot on the right
    const [me, robot] = await page.locator('.shop-stage.live .emote-name').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().left + el.getBoundingClientRect().width / 2));
    assert.ok(robot - me > 50, `two places (${me}, ${robot})`);
    // standing, before the emote starts, the two are apart: two groups of painted columns with air between
    const groups = await page.evaluate(async () => {
      const skin = { src: window.HS.shopUi.mannequin(), slim: false };
      const pic = await window.HS.emoteFigure.still('highfive', { skin, width: 260, height: 170, at: 0, whole: true });
      const d = pic.getContext('2d').getImageData(0, 0, pic.width, pic.height).data;
      const cols = [];
      for (let x = 0; x < pic.width; x++) {
        let n = 0;
        for (let y = 0; y < Math.floor(pic.height * 0.8); y++) if (d[(y * pic.width + x) * 4 + 3] > 200) n += 1;
        cols.push(n > 0);
      }
      return cols.reduce((n, on, i) => n + (on && !cols[i - 1] ? 1 : 0), 0);
    });
    assert.equal(groups, 2, 'two figures side by side');
    // slim arms are drawn narrower than wide ones, and Hammer Bot has a look of its own
    const sums = await page.evaluate(async () => {
      const sum = (pic) => pic.getContext('2d').getImageData(0, 0, pic.width, pic.height).data.reduce((s, v) => (s * 31 + v) % 2147483647, 0);
      const src = window.HS.shopUi.mannequin();
      const a = await window.HS.emoteFigure.still('tpose', { skin: { src, slim: false }, width: 200, height: 200 });
      const b = await window.HS.emoteFigure.still('tpose', { skin: { src, slim: true }, width: 200, height: 200 });
      const c = await window.HS.emoteFigure.still('tpose', { skin: { src: window.HS_HAMMER_BOT, slim: false }, width: 200, height: 200 });
      return [sum(a), sum(b), sum(c)];
    });
    assert.equal(new Set(sums).size, 3);
  });
});

ui('while a game runs (fx-hold) nothing moves and the context is let go; afterwards the emote plays again', async () => {
  await withLauncher({}, async ({ page, until, debug, openEmote, look }) => {
    await openEmote('wave');
    await page.locator('.shop-stage.live .emote-canvas').waitFor();
    await until(() => window.HS.emoteFigure.debug().painted[0] > 5);
    await page.evaluate(() => document.documentElement.classList.add('fx-hold'));
    await until(() => !window.HS.emoteFigure.debug().looping && !window.HS.emoteFigure.debug().context);
    const held = await debug();
    assert.equal(held.held, true);
    assert.equal(held.stages, 1, 'the picture is still on the page');
    const frames = held.frames;
    await page.waitForTimeout(500);
    assert.equal((await debug()).frames, frames, 'not one frame is drawn while it is held');
    assert.ok((await look('.shop-stage .emote-canvas')).painted > 2500, 'the last picture stays');
    // a window opened while a game runs shows a still picture
    await page.keyboard.press('Escape');
    await page.locator('.shop-item[data-key="emote/dance"]').click();
    await page.locator('.shop-stage.live .emote-canvas').waitFor();
    await until(() => window.HS.emoteFigure.debug().stages === 1 && !window.HS.emoteFigure.debug().context);
    assert.equal((await debug()).looping, false);
    assert.ok((await look('.shop-stage .emote-canvas')).painted > 2500);
    const still = (await debug()).frames;
    await page.evaluate(() => document.documentElement.classList.remove('fx-hold'));
    await until((n) => window.HS.emoteFigure.debug().looping && window.HS.emoteFigure.debug().frames > n + 5, still);
  });
});

ui('with less motion asked for by the system: one telling frame, no loop', async () => {
  await withLauncher({ context: { reducedMotion: 'reduce' } }, async ({ page, until, debug, openEmote, look }) => {
    await openEmote('jacks');
    await page.locator('.shop-stage.live .emote-stage.still .emote-canvas').waitFor();
    await until(() => !window.HS.emoteFigure.debug().looping && !window.HS.emoteFigure.debug().context);
    const a = await look('.shop-stage .emote-canvas');
    assert.ok(a.painted > 2500, 'the picture is there');
    const frames = (await debug()).frames;
    await page.waitForTimeout(600);
    assert.equal((await debug()).frames, frames);
    assert.equal((await look('.shop-stage .emote-canvas')).sum, a.sum, 'and it stands still');
  });
});

ui('Szafa → „Emotki”: every emote has its figure and opens its window – a free one and a locked one', async () => {
  await withLauncher({}, async ({ page, until }) => {
    await page.evaluate(() => window.HS.skinUi.open('emotes'));
    await page.locator('.wd-tile.k-emote').first().waitFor();
    const tiles = await page.locator('.wd-tile.k-emote').count();
    // (what a season gives is here only once it is won)
    assert.equal(tiles, await page.evaluate((ids) => ids.filter((id) => !window.HS.shopUi.seasonOf(`emote/${id}`)).length, Object.keys(RIGS.emotes)), 'every emote is on the page');
    await until((n) => document.querySelectorAll('.wd-tile .hemote-ico.has-fig canvas.emote-still').length === n, tiles);
    // a free one: the window with the figure and how to play it
    await page.locator('.wd-tile[data-thing="emote/nod"]').click();
    await page.locator('.emote-view .shop-stage.live .emote-canvas').waitFor();
    assert.equal(await page.locator('.emote-view .shop-buy-own b').textContent(), 'Masz ją');
    await until(() => window.HS.emoteFigure.debug().looping);
    await page.keyboard.press('Escape');
    // the free duo emote: with Hammer Bot
    await page.locator('.wd-tile[data-thing="emote/highfive"]').click();
    await page.locator('.emote-view .shop-stage.live .emote-stage.duo').waitFor();
    await page.keyboard.press('Escape');
    // a locked one: the Sklep's window, the same stage and the price
    await page.locator('.wd-tile.locked[data-thing="emote/jacks"]').click();
    await page.locator('.shop-buy .shop-stage.live .emote-canvas').waitFor();
    await page.locator('.shop-buy-price').waitFor();
  });
});

ui('without WebGL the plain icon stays – on the tiles and in the window', async () => {
  const noWebgl = () => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function getContext(type, ...rest) {
      return /webgl/.test(type) ? null : real.call(this, type, ...rest);
    };
  };
  await withLauncher({ patch: noWebgl }, async ({ page, debug, openEmote }) => {
    await openEmote('jacks');
    await page.locator('.shop-stage .shop-emote svg.i').waitFor();
    await page.waitForTimeout(700);
    assert.equal(await page.locator('.shop-stage.live').count(), 0);
    assert.equal(await page.locator('.shop-emote.has-fig').count(), 0);
    assert.equal(await page.locator('.shop-stage .shop-emote svg.i').count(), 1);
    assert.equal((await debug()).context, false);
  });
});

/* One Chromium for the whole file; every test has a window (and a fake launcher) of its own. */
test.describe('Emotki na żywo, in Chromium', { concurrency: 2 }, () => {
  test.before(async () => {
    if (available) browser = await chromium.launch();
  });
  test.after(async () => {
    await browser?.close();
  });
  for (const [name, walk] of walks) test(name, { skip }, walk);
});
