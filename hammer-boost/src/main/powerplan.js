'use strict';

/**
 * „Pełna moc na czas gry”: a power plan of our own („Hammer Boost”) that is active only while a game runs. The player's plan is never
 * changed – it is written down, ours is put in its place, and when the game closes theirs comes back (also at the next start of the app, if it
 * was closed in the middle). „Cofnij wszystko” deletes our plan.
 *
 * Left alone: a laptop on battery, and processors with two different halves (Ryzen 9 X3D) – there Windows parks one half on purpose, and the
 * „high performance” plan makes games slower.
 */

const fs = require('node:fs');
const { readJson, writeJson } = require('./store');

const HIGH = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';
const BALANCED = '381b4222-f694-41f0-9685-ff5bb260df2e';
const NAME = 'Hammer Boost';
const GUID = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gi;
const guids = (t) => (String(t ?? '').match(GUID) ?? []).map((g) => g.toLowerCase());
const CPU = '54533251-82be-4824-96c1-47b60b740d00';
/** [group, setting, on a desktop, on a laptop] – on mains power only. (A laptop's processor and card share one cooler: no 100 % all the time.) */
const VALUES = [
  [CPU, '893dee8e-8bef-41e0-89c6-b55d0929964c', 100, 5], // the least the processor slows down to
  [CPU, 'bc5038f7-23e0-4960-96da-33abaf5935ec', 100, 100], // the most
  [CPU, '36687f9e-e3a5-4dbf-b1dc-15eb381c6863', 0, 15], // speed rather than saving
  [CPU, '0cc5b647-c1df-4637-891a-dec35c318583', 100, 100], // no sleeping cores
  ['19cbb8fa-5279-450e-9fac-8a3d5fedd0c1', '12bbebe6-58d6-4636-95bb-3217ef867c1a', 0, 0], // Wi-Fi at full strength
  ['2a737441-1930-4402-8d77-b2bebba308a3', '48e6b7a6-50f5-4782-a5d4-53bb8f07e226', 0, 0], // USB (the mouse) never sleeps
  ['501a4d13-42af-4429-9fd1-a8218c268e20', 'ee12f906-d277-404b-b6da-e5fa1a576df5', 0, 0], // the graphics card's slot neither
];

/** file: powerplan.json { plan, previous }. run: sys.run. facts(): laptop, battery, x3dTwin. */
function createPowerPlan({ file, run, facts, platform = process.platform }) {
  const ok = platform === 'win32';
  let queue = Promise.resolve();
  const inTurn = (fn) => (queue = queue.then(fn, fn));
  const cfg = async (...args) => {
    const r = await run('powercfg.exe', args, { encoding: 'latin1' });
    if (r.code !== 0) throw new Error('powercfg');
    return r.out;
  };
  const kept = () => readJson(file, {});
  const active = async () => guids(await cfg('/getactivescheme'))[0] ?? null;

  async function plan() {
    const known = kept().plan;
    const list = guids(await cfg('/list'));
    if (known && list.includes(known)) return known;
    let made = null;
    for (const base of [HIGH, BALANCED]) {
      try {
        made = guids(await cfg('/duplicatescheme', base)).find((g) => g !== base) ?? null;
      } catch {
        made = null;
      }
      if (made) break;
    }
    if (!made) throw new Error('Windows nie pozwolił zrobić planu zasilania.');
    writeJson(file, { ...kept(), plan: made });
    await cfg('/changename', made, NAME, 'Działa tylko podczas gry');
    const f = facts();
    for (const [group, what, desk, lap] of VALUES) await cfg('/setacvalueindex', made, group, what, String(f.laptop ? lap : desk)).catch(() => null); // (not every computer has every one)
    return made;
  }
  async function raise() {
    if (!ok) return { on: false, why: 'Tylko w Windowsie.' };
    const f = facts();
    if (f.battery?.discharging) return { on: false, why: 'Laptop jest na baterii.' };
    if (f.x3dTwin) return { on: false, why: 'Twój Ryzen X3D woli zwykły plan Windowsa.' };
    try {
      const before = await active();
      const ours = await plan();
      if (before === ours) return { on: true };
      writeJson(file, { ...kept(), previous: before });
      await cfg('/setactive', ours);
      return { on: true };
    } catch (err) {
      return { on: false, why: err.message === 'powercfg' ? 'Windows nie pozwolił zmienić planu zasilania.' : err.message };
    }
  }
  async function lower() {
    const k = kept();
    if (!ok || !k.previous) return { on: false };
    try {
      if ((await active()) === k.plan) await cfg('/setactive', k.previous); // (another plan picked in the meantime is the player's own choice)
      writeJson(file, { plan: k.plan });
      return { on: false };
    } catch {
      return { on: true, why: 'Nie udało się przywrócić planu – spróbuję przy następnym starcie.' };
    }
  }
  async function remove() {
    await lower();
    const k = kept();
    if (ok && k.plan) await cfg('/delete', k.plan).catch(() => null);
    fs.rmSync(file, { force: true });
    fs.rmSync(`${file}.bak`, { force: true });
  }
  return { raise: () => inTurn(raise), lower: () => inTurn(lower), remove: () => inTurn(remove), exists: () => Boolean(kept().plan), active };
}

module.exports = { createPowerPlan, guids, HIGH, BALANCED, VALUES, NAME };
