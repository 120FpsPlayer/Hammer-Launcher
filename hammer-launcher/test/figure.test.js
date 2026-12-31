'use strict';

/* The models of the 3D figure (src/renderer/assets/figure) are Hammer Client's own: what scripts/gen-figure.js makes of the
   mod's files now is what is committed. When this fails, a cosmetic, an item skin or a cape changed in hammer-client:
   run `node scripts/gen-figure.js` and commit what it wrote. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { build, OUT, MOD } = require('../scripts/gen-figure');
const { decode } = require('../src/main/png');

const HINT = 'run: node scripts/gen-figure.js';
/** A script of the folder, run in a window of its own. */
function run(name, window = {}) {
  new Function('window', fs.readFileSync(path.join(OUT, name), 'utf8'))(window); // eslint-disable-line no-new-func
  return window;
}

test('the models, the pictures and the capes are the mod\'s', { skip: fs.existsSync(MOD) ? false : 'hammer-client is not here' }, () => {
  const made = build();
  const names = [...fs.readdirSync(OUT).filter((f) => f.endsWith('.js')), ...fs.readdirSync(path.join(OUT, 'capes')).map((f) => `capes/${f}`), '../emotes/props.js'].sort(); // (what an emote holds lies with the emotes)
  assert.deepEqual(names, Object.keys(made.files).sort(), HINT);
  // (git on Windows checks a text out with its own line ends)
  for (const name of names.filter((n) => !n.startsWith('capes/'))) assert.ok(fs.readFileSync(path.join(OUT, name), 'utf8').replace(/\r\n/g, '\n') === made.files[name], `${name} – ${HINT}`);
  // (capes are packed anew – another zlib may pack them another way – so their pixels are compared)
  const capes = {};
  for (const id of Object.keys(made.capes)) run(`capes/${id}.js`, capes);
  for (const [id, cape] of Object.entries(made.capes)) {
    const now = decode(Buffer.from(capes.HS_FIGURE_CAPES[id].split(',')[1], 'base64'));
    assert.deepEqual([now.width, now.height], [cape.width, cape.height], id);
    assert.ok(Buffer.compare(now.data, cape.data) === 0, `cape ${id} – ${HINT}`);
  }
});

test('everything the wardrobe can put on has a model and its pictures', () => {
  const MOVES = require('../src/renderer/assets/emotes/moves.js');
  const w = run('textures.js', run('models.js'));
  for (const n of new Set(Object.values(w.HS_FIGURE.from))) run(`season-${n}.js`, w);
  const pic = (key) => (w.HS_FIGURE.from[key] ? w.HS_FIGURE_SEASON[w.HS_FIGURE.from[key]] : w.HS_FIGURE_PICS)[key];
  const { loadCosmetics } = require('../src/main/cosmetics');
  const { loadCapes } = require('../src/main/capes');
  const none = [];
  for (const c of loadCosmetics()) {
    if (['title', 'entrance'].includes(c.slot)) continue;
    if (['boat', 'horse'].includes(c.slot)) continue; // (not on the figure: pictures of their own, assets/rides – test/cosmetics.test.js)
    if (['walk', 'pose'].includes(c.slot)) {
      if (!MOVES.moves[c.id]) none.push(`moves.js ${c.id}`); // (the figure itself moves: test/emotefigure.test.js)
      continue;
    }
    if (c.slot === 'trail') !w.HS_FIGURE.trails[c.id] && none.push(`trail/${c.id}`);
    else if (w.HS_FIGURE.items[`${c.slot}/${c.id}`]) !pic(`c/${c.file ?? c.id}`) && none.push(`picture ${c.slot}/${c.id}`);
    else if (!(w.HS_FIGURE.skins[c.id]?.slot === c.slot && pic(`i/${c.id}`))) none.push(`${c.slot}/${c.id}`);
  }
  for (const c of loadCapes()) if (!w.HS_FIGURE.capes[c.id]) none.push(`cape/${c.id}`);
  assert.deepEqual(none, []);
});
