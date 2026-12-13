'use strict';
// Live test only: the launcher in this harness reports Hammer+ as active and wears the pet in $PET, then run.js runs.
const path = require('node:path');
const LAUNCHER = '/home/user/ironfront/hammer-launcher';
const plusMod = require(path.join(LAUNCHER, 'src', 'main', 'plus'));
const realCreate = plusMod.createPlus;
plusMod.createPlus = (opts) => {
  const p = realCreate(opts);
  return new Proxy(p, { get: (t, k) => (k === 'status' ? () => ({ ...t.status(), active: true, until: 0 }) : t[k]) });
};
const hc = require(path.join(LAUNCHER, 'src', 'main', 'hammerclient'));
const realSync = hc.syncHammerClient;
hc.syncHammerClient = (args) => realSync({ ...args, cosmetics: { pet: process.env.PET || '', halo: process.env.HALO === '1', wings: process.env.WINGS || '', hat: process.env.HAT || '', trail: process.env.TRAIL || '' } });
require('./run15.js');
