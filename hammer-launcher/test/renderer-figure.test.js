'use strict';

/* The player's figure in 3D (src/renderer/js/figure3d.js) drawn in Chromium and looked at pixel by pixel: no colours of a
   neighbour along the edges, things that hold still while their specks fly, items that lie in the hand and fit their
   window. Needs Playwright's Chromium – without it the tests are skipped. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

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

let browser = null;
/** An empty page with the figure's code and a place for it: show(opts) → { w, h, data } of the picture it drew. */
async function withFigure(walk) {
  const page = await browser.newPage({ viewport: { width: 700, height: 700 } });
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.addInitScript(mock);
    await page.goto(PAGE, { timeout: 40000 });
    await page.waitForSelector('#app:not(.booting)');
    await page.evaluate(() => {
      HS.figure3d.tune({ quality: 2, slow: false });
      document.body.replaceChildren();
      // a skin whose every pixel that belongs to no side of the body is loud pink; the second layer is empty
      window.testSkin = () => {
        const c = document.createElement('canvas');
        c.width = c.height = 64;
        const g = c.getContext('2d');
        g.fillStyle = '#ff00ff';
        g.fillRect(0, 0, 64, 64);
        // [u, v, wide, high, deep] of every box: its six sides
        const box = (u, v, w, h, d, fill) => {
          for (const [x, y, a, b] of [[u + d, v, w, d], [u + d + w, v, w, d], [u, v + d, d, h], [u + d, v + d, w, h], [u + d + w, v + d, d, h], [u + 2 * d + w, v + d, w, h]]) {
            g.clearRect(x, y, a, b);
            if (fill) ((g.fillStyle = fill), g.fillRect(x, y, a, b));
          }
        };
        for (const [u, v, w, h, d] of [[0, 0, 8, 8, 8], [16, 16, 8, 12, 4], [40, 16, 4, 12, 4], [32, 48, 4, 12, 4], [0, 16, 4, 12, 4], [16, 48, 4, 12, 4]]) box(u, v, w, h, d, '#8a6a50');
        for (const [u, v, w, h, d] of [[32, 0, 8, 8, 8], [16, 32, 8, 12, 4], [40, 32, 4, 12, 4], [48, 48, 4, 12, 4], [0, 32, 4, 12, 4], [0, 48, 4, 12, 4]]) box(u, v, w, h, d, null);
        return c.toDataURL();
      };
      window.host = (w, h) => {
        const d = document.createElement('div');
        d.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${h}px`;
        document.body.replaceChildren(d);
        return d;
      };
      const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      window.show = async (w, h, opts) => {
        const view = HS.figure3d.mount(host(w, h), { skin: { src: testSkin(), slim: false }, look: {}, follow: false, still: true, shadow: 0, ...opts });
        await view.ready;
        await frame();
        const { width, height } = view.el;
        const data = view.el.getContext('2d').getImageData(0, 0, width, height).data;
        const place = view.el.getBoundingClientRect();
        view.stop();
        return { w: width, h: height, data, place, scale: width / place.width };
      };
    });
    await walk(page);
    assert.deepEqual(errors, [], 'no errors in the page');
  } finally {
    await page.close();
  }
}

const walks = [];
const ui = (name, walk) => walks.push([name, walk]);

ui('no pixel of a neighbour along the edges of the figure, however the head is turned (the thin dark line beside it)', async () => {
  await withFigure(async (page) => {
    const loud = await page.evaluate(async () => {
      const out = [];
      for (let i = -10; i <= 10; i++) {
        const { data } = await show(420, 560, { yaw: i * 0.07, fill: 0.86 });
        let [pink, drawn] = [0, 0];
        for (let p = 0; p < data.length; p += 4) {
          if (data[p + 3] < 8) continue;
          drawn += 1;
          if (data[p] > data[p + 1] + 60 && data[p + 2] > data[p + 1] + 60) pink += 1;
        }
        out.push([pink, drawn > 5000]);
      }
      return out;
    });
    assert.ok(loud.every(([, drawn]) => drawn), 'the figure is drawn at every angle');
    assert.deepEqual(loud.map(([pink]) => pink).filter(Boolean), [], 'pixels of a neighbour');
  });
});

ui('a speck of a reforged thing starts in one place and keeps it, also when a pet blinks or a wing moves', async () => {
  await withFigure(async (page) => {
    const moved = await page.evaluate(async () => {
      const out = {};
      for (const [slot, id] of [['pet', 'cat'], ['pet', 'fox'], ['wings', 'dragon'], ['sword', 'sword_ice']]) {
        const view = HS.figure3d.mount(host(200, 260), { skin: { src: testSkin(), slim: false }, look: { [slot]: id, forge: { [slot]: { specks: 'hearts', glow: 'ff3355' } } }, still: true, follow: false });
        await view.ready;
        const seen = new Map();
        let [jumps, many] = [0, 0];
        HS.figure3d.measure(420, () => {
          for (const [i, [turn, ...at]] of (HS.figure3d.debug().specks.find((s) => s[slot])?.[slot] ?? []).entries()) {
            const key = `${i}:${turn}`;
            const was = seen.get(key);
            if (!was) seen.set(key, at);
            else if (at.some((v, k) => Math.abs(v - was[k]) > 1e-6)) jumps += 1;
            many += 1;
          }
        });
        view.stop();
        out[`${slot}/${id}`] = [jumps, many > 400 * 3];
      }
      return out;
    });
    for (const [thing, [jumps, many]] of Object.entries(moved)) assert.deepEqual([jumps, many], [0, true], thing);
  });
});

ui('two things worn together never fight for one place: a bracer on the cuff of a suit of armour, gloves on a robe, boots on trousers', async () => {
  await withFigure(async (page) => {
    // The arms sway by a hair from picture to picture. A pixel that jumps to another colour and right back (A, B, A) is a side
    // the computer guessed about – that is the flicker one sees (the owner's recording of 30 December).
    const flicker = (look, layers) =>
      page.evaluate(
        async ({ look, layers }) => {
          HS.figure3d.tune({ quality: 0, layers });
          const view = HS.figure3d.mount(host(420, 520), { skin: { src: testSkin(), slim: false }, look, follow: false, still: true, shadow: 0, yaw: 0.1 });
          await view.ready;
          for (let i = 0; i < 100 && view.el.width < 100; i++) await new Promise((done) => setTimeout(done, 30));
          const seen = [];
          HS.figure3d.measure(24, (n, read) => seen.push(read()));
          view.stop();
          HS.figure3d.tune({ quality: 2, layers: true });
          const far = (a, b, i) => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
          let jumps = 0;
          for (let f = 1; f < seen.length - 1; f++) for (let i = 0; i < seen[f].length; i += 4) if (far(seen[f], seen[f - 1], i) > 60 && far(seen[f], seen[f + 1], i) > 60 && far(seen[f - 1], seen[f + 1], i) < 20) jumps += 1;
          return { jumps, size: view.el.width };
        },
        { look, layers },
      );
    for (const [look, was] of [
      [{ shirt: 'knightarmor', hands: 'goldbracelets' }, 3000], // (what he recorded)
      [{ shirt: 'knightarmor', hands: 'ninjabracers' }, 3000],
      [{ shirt: 'wizardrobe', hands: 'dragonclaws' }, 0],
      [{ shoes: 'cyberboots', pants: 'wizardpants' }, 0],
    ]) {
      const [guessed, sure] = [await flicker(look, false), await flicker(look, true)];
      if (process.env.HAMMER_SHOW) console.log(JSON.stringify(look), 'without layers', guessed, '· with', sure);
      assert.ok(guessed.size > 100 && guessed.jumps >= was, `the test sees the flicker where there is one: ${JSON.stringify(look)} ${guessed.jumps}`);
      assert.ok(sure.jumps < 900 && sure.jumps <= guessed.jumps + 60, `${JSON.stringify(look)}: ${sure.jumps} pixels jumped (${guessed.jumps} without the layers)`); // (the rest is the edge of what moves)
    }
  });
});

ui('what lies on top is the same in the launcher and in the game', async () => {
  const java = fs.readFileSync(require('node:path').join(__dirname, '../../hammer-client/common/src/main/java/pl/hammershop/client/core/Cosmetics.java'), 'utf8');
  const table = Object.fromEntries([.../LAYER = Map\.of\(([^;]*)\);/.exec(java)[1].matchAll(/([A-Z]+), (\d)/g)].map(([, slot, n]) => [slot.toLowerCase(), Number(n)]));
  await withFigure(async (page) => assert.deepEqual(await page.evaluate(() => HS.figure3d.LAYER), table));
});

ui('a word on the wings: every letter whole on one piece, and only the side that looks at us is drawn', async () => {
  // (30 December: „KRUK” was cut where the pieces meet, and through the gaps of the mechanical wings the back of the other side's letters looked: „XRUX”)
  await withFigure(async (page) => {
    const seen = await page.evaluate(async () => {
      await HS.figure3d.load();
      const out = [];
      for (const id of ['mech', 'dragon', 'angel', 'blackwings', 'butterfly', 'galaxy']) {
        for (const text of ['KRUK', 'HammerGracz']) {
          const bits = Object.values(HS.figure3d.wingWords(HS.figure3d.itemOf('wings', id), { text, at: null }, null));
          const ends = bits[0].pic.ends.map((t) => 0.5 + bits[0].pic.part * (t - 0.5));
          const strips = (face) => bits.filter((b) => b[face]).map((b) => { const u = [3, 11, 19, 27].map((i) => b[face][i]); return [Math.min(...u), Math.max(...u)]; });
          // from behind and from the front: how many corners more than without the word
          const corners = [];
          for (const yaw of [Math.PI, 0]) for (const forge of [{ wings: { text } }, {}]) {
            const view = HS.figure3d.mount(host(200, 260), { skin: { src: testSkin(), slim: false }, look: { wings: id, forge }, follow: false, still: true, shadow: 0, yaw });
            await view.ready;
            await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
            corners.push(HS.figure3d.debug().stages[0].corners);
            view.stop();
          }
          out.push({ id, text, ends, behind: strips(1), front: strips(-1), more: [corners[0] - corners[1], corners[2] - corners[3]] });
        }
      }
      return out;
    });
    for (const { id, text, ends, behind, front, more } of seen) {
      assert.equal(ends.length, text.length + 1);
      for (const strips of [behind, front]) {
        const near = (u) => ends.some((e) => Math.abs(e - u) < 0.017);
        assert.ok(strips.every(([a, b]) => near(a) && near(b)), `${id} „${text}”: a strip begins and ends between two letters ${JSON.stringify(strips)}`);
        // (both wings: the whole word twice)
        assert.ok(Math.abs(strips.reduce((sum, [a, b]) => sum + b - a, 0) - 2 * (ends.at(-1) - ends[0])) < 0.031 * strips.length, `${id} „${text}”: nothing lost, nothing twice`);
      }
      assert.deepEqual(more, [behind.length * 6, front.length * 6], `${id} „${text}”: one side at a time`);
    }
  });
});

ui('every item lies in the hand inside its picture, and alone it fills the window „Gdzie ma być napis?” from the middle', async () => {
  await withFigure(async (page) => {
    const seen = await page.evaluate(async () => {
      const kinds = { sword: 'sword_emerald', pickaxe: 'pickaxe_fire', axe: 'axe_ice', bow: 'bow_neon', shield: 'shield_hammer', trident: 'trident_cosmic', rod: 'rod_dragon' };
      const box = ({ data, w, h }) => {
        let [l, t, r, b] = [w, h, -1, -1];
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 24) ((l = Math.min(l, x)), (r = Math.max(r, x)), (t = Math.min(t, y)), (b = Math.max(b, y)));
        return [l, t, r, b];
      };
      const drawn = ({ data }) => data.reduce((n, v, i) => n + (i % 4 === 3 && v > 24 ? 1 : 0), 0);
      const out = {};
      const bare = await show(300, 420, { fill: 0.6 });
      for (const [slot, id] of Object.entries(kinds)) {
        const poses = [];
        for (const pose of ['stand', 'hero', 'walk']) {
          const pic = await show(300, 420, { look: { [slot]: id }, pose, fill: 0.6 });
          const [l, t, r, b] = box(pic);
          poses.push({ cut: l < 1 || t < 1 || r > pic.w - 2 || b > pic.h - 2, seen: Math.abs(drawn(pic) - drawn(bare)) > 300 }); // (the whole figure gets smaller where a long item needs room)
        }
        const near = await show(520, 270, { look: { [slot]: id }, near: true });
        const [l, t, r, b] = box(near).map((v) => v / near.scale);
        const [dx, dy] = [near.place.left, near.place.top];
        out[slot] = { poses, near: { fills: Math.max((r - l) / 520, (b - t) / 270), x: dx + (l + r) / 2 - 260, y: dy + (t + b) / 2 - 135, inside: dx + l >= 0 && dy + t >= 0 && dx + r <= 520 && dy + b <= 270 } };
      }
      return out;
    });
    for (const [slot, { poses, near }] of Object.entries(seen)) {
      for (const p of poses) assert.deepEqual(p, { cut: false, seen: true }, slot);
      assert.ok(near.inside && near.fills > 0.6 && Math.abs(near.x) < 26 && Math.abs(near.y) < 20, `${slot} ${JSON.stringify(near)}`);
    }
  });
});

test.describe('the figure in Chromium', { concurrency: 2 }, () => {
  test.before(async () => {
    if (available) browser = await chromium.launch();
  });
  test.after(async () => {
    await browser?.close();
  });
  for (const [name, walk] of walks) test(name, { skip }, walk);
});
