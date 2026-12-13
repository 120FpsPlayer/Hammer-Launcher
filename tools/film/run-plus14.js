'use strict';
// TikTok #14: the launcher's services in this harness report Hammer+ as active (PLUS=0: not active), no cosmetics worn;
// then run14.js starts the game (Minecraft 1.21.11 + Hammer Client from the prepared instance in live/).
const path = require('node:path');
const LAUNCHER = '/home/user/ironfront/hammer-launcher';
const plusMod = require(path.join(LAUNCHER, 'src', 'main', 'plus'));
const realCreate = plusMod.createPlus;
plusMod.createPlus = (opts) => {
  const p = realCreate(opts);
  if (process.env.PLUS === '0') return p;
  return new Proxy(p, { get: (t, k) => (k === 'status' ? () => ({ ...t.status(), active: true, until: 0 }) : t[k]) });
};
const hc = require(path.join(LAUNCHER, 'src', 'main', 'hammerclient'));
const realSync = hc.syncHammerClient;
hc.syncHammerClient = (args) => realSync({ ...args, cosmetics: { pet: '', halo: false, wings: '', hat: '', trail: '' } });
require('./run14.js');
