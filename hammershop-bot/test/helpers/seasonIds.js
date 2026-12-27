'use strict';

// The things of the seasons (src/web/seasonthings.js) stand at the end of the website's lists; the mod and the launcher
// get their models and pictures from another hand. A list of theirs is compared without them – and when it has some, it
// has to have exactly ours.
const assert = require('node:assert/strict');
const seasonThings = require('../../src/web/seasonthings');

const isSeason = (kind, id) => seasonThings.seasonOf(`${kind}/${id}`) !== null;
/** Our own ids of a kind without the seasons'. */
const plain = (kind, ids) => ids.filter((id) => !isSeason(kind, id));
/** The mod's or the launcher's ids of a kind without the seasons' – which are all there, or none yet. */
function theirs(kind, ids, what = kind) {
  const season = ids.filter((id) => isSeason(kind, id));
  if (season.length) assert.deepEqual([...season].sort(), [...seasonThings.idsOf(kind)].sort(), `${what}: the seasons' things`);
  return plain(kind, ids);
}

module.exports = { isSeason, plain, theirs };
