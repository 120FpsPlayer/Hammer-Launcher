'use strict';

/**
 * „Serwer specjalny” (featured.js – a box at a partner in the website's panel) also goes on the server list inside the
 * game: right before an instance starts it is added to that instance's servers.dat – ONCE. From then on the entry is the
 * player's own: they may rename, move or delete it. Deleted anywhere, it never comes back in any instance; a server they
 * have on the list already is left alone. The switch „Serwer specjalny na liście” in Ustawienia turns it off.
 *
 * Kept in <launcher folder>/special-servers.json: { v: 1, added: { "<address>": [instance ids] }, refused: [addresses] }.
 * Nothing here ever stands in the way of a start – a list that cannot be read or written now is tried at the next one.
 * No Electron here.
 */

const fs = require('node:fs');
const path = require('node:path');

const FILE = 'special-servers.json';
const MAX_ADDRESSES = 50; // of the past ones: the oldest go first
const MAX_INSTANCES = 500;

const key = (address) => String(address).toLowerCase();

/** `serverList` is servers.js; `root` the launcher's folder. */
function createSpecialServers({ root, serverList, on = () => true }) {
  const file = path.join(root, FILE);

  function read() {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      const added = Object.entries(Object(raw.added)).filter(([, ids]) => Array.isArray(ids)).map(([a, ids]) => [key(a), ids.filter((id) => typeof id === 'string')]);
      return { added: Object.fromEntries(added), refused: (Array.isArray(raw.refused) ? raw.refused : []).filter((a) => typeof a === 'string').map(key) };
    } catch {
      return { added: {}, refused: [] };
    }
  }
  function write(state) {
    const added = Object.fromEntries(Object.entries(state.added).slice(-MAX_ADDRESSES).map(([a, ids]) => [a, ids.slice(-MAX_INSTANCES)]));
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify({ v: 1, added, refused: state.refused.slice(-MAX_ADDRESSES) }, null, 2));
    fs.renameSync(`${file}.tmp`, file);
  }

  /** Before `instance` starts: the special ones of `servers` (featured.list()) it has never been given → the names added now. */
  function before(instance, servers) {
    const special = (Array.isArray(servers) ? servers : []).filter((s) => s?.special === true && s.address);
    if (!special.length || !on()) return [];
    const state = read();
    const names = [];
    let changed = false;
    for (const s of special) {
      const at = key(s.address);
      if (state.refused.includes(at)) continue;
      const has = serverList.list(instance).some((x) => key(x.address) === at);
      const given = state.added[at] ?? [];
      if (given.includes(instance.id)) {
        if (!has) {
          state.refused.push(at); // it was there and the player deleted it: a no for every instance
          changed = true;
        }
        continue;
      }
      if (!has) {
        serverList.add(instance, { name: s.name, address: s.address });
        names.push(s.name);
      }
      // (one they had already counts as given too: deleting it is the same no)
      state.added[at] = [...given, instance.id];
      changed = true;
    }
    if (changed) write(state);
    return names;
  }

  return { before };
}

module.exports = { createSpecialServers, FILE };
