'use strict';

/* „Plan zasilania na czas gry” (src/main/powerplan.js): Windows' „Wysoka wydajność” plan while a game runs on mains
   power, the player's own plan back afterwards – and nothing at all where it could do harm. powercfg is a fake here. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createPowerPlan, guidsIn, HIGH, STOCK } = require('../src/main/powerplan');
const { sanitize, DEFAULT_SETTINGS } = require('../src/main/settings');
const { tmpDir } = require('./helpers');

const [BALANCED, SAVER] = STOCK;
const OWN = '11111111-2222-3333-4444-555555555555';

/** A computer: its plans, the active one, and every powercfg call made. */
function windows({ active = BALANCED, plans = [BALANCED, HIGH, SAVER], fail = null } = {}) {
  const pc = { active, plans, calls: [], fail };
  pc.run = async (file, args) => {
    pc.calls.push([file, ...args].join(' '));
    if (pc.fail?.(args)) throw new Error('powercfg failed');
    if (args[0] === '/getactivescheme') return `Identyfikator GUID schematu zasilania: ${pc.active}  (Plan)\r\n`;
    if (args[0] === '/list') return `\r\nIstniejące schematy zasilania (* Aktywny)\r\n-----------------------------------\r\n${pc.plans.map((g) => `Identyfikator GUID schematu zasilania: ${g}  (Plan)${g === pc.active ? ' *' : ''}`).join('\r\n')}\r\n`;
    if (args[0] === '/setactive') {
      if (!pc.plans.includes(args[1])) throw new Error('no such plan');
      pc.active = args[1];
      return '';
    }
    throw new Error(`unexpected: ${args.join(' ')}`);
  };
  return pc;
}
const planFor = (pc, platform = 'win32') => {
  const file = path.join(tmpDir(), 'powerplan.json');
  return { file, plan: createPowerPlan({ file, run: pc.run, platform, now: () => 1234 }) };
};

test('settings: off by default, kept as a yes / no', () => {
  assert.equal(DEFAULT_SETTINGS.powerPlan, false);
  assert.equal(sanitize({ powerPlan: 1 }).powerPlan, true);
  assert.equal(sanitize({ memoryMb: 2048 }, { ...DEFAULT_SETTINGS, powerPlan: true }).powerPlan, true);
});

test('guidsIn: the plan ids, whatever language the system answers in', () => {
  assert.deepEqual(guidsIn('Power Scheme GUID: 381B4222-F694-41F0-9685-FF5BB260DF2E  (Balanced)'), [BALANCED]);
  assert.deepEqual(guidsIn(`Identyfikator GUID schematu zasilania: ${HIGH}  (Wysoka wydajność) *`), [HIGH]);
  assert.deepEqual(guidsIn('Nie można wykonać operacji.'), []);
  assert.deepEqual(guidsIn(null), []);
});

test('a game on mains power: „Wysoka wydajność”, the player’s plan written down first – and back when the game closes', async () => {
  const pc = windows();
  const { plan, file } = planFor(pc);
  assert.equal(plan.pending(), false);
  assert.deepEqual(await plan.raise(), { changed: true, previous: BALANCED });
  assert.equal(pc.active, HIGH);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { previous: BALANCED, at: 1234 });
  assert.equal(plan.pending(), true);
  // a second game: nothing more to do, and the plan written down stays the player's
  assert.deepEqual(await plan.raise(), { changed: false, reason: 'already' });
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).previous, BALANCED);
  assert.deepEqual(await plan.lower(), { changed: true, previous: BALANCED });
  assert.equal(pc.active, BALANCED);
  assert.ok(!fs.existsSync(file));
  assert.deepEqual(await plan.lower(), { changed: false, reason: 'none' }, 'nothing written down: nothing is touched');
  assert.ok(!pc.calls.some((c) => /delete|duplicate|change|import/i.test(c)), 'only reading and switching');
});

test('from „Oszczędzanie energii” too – and back to exactly that', async () => {
  const pc = windows({ active: SAVER });
  const { plan } = planFor(pc);
  await plan.raise();
  assert.equal(pc.active, HIGH);
  await plan.lower();
  assert.equal(pc.active, SAVER);
});

test('left alone: the player already has „Wysoka wydajność”, has a plan of their own, or the computer has no such plan', async () => {
  const already = windows({ active: HIGH });
  assert.deepEqual(await planFor(already).plan.raise(), { changed: false, reason: 'already' });
  const own = windows({ active: OWN, plans: [BALANCED, HIGH, OWN] });
  const mine = planFor(own);
  assert.deepEqual(await mine.plan.raise(), { changed: false, reason: 'own' });
  assert.equal(own.active, OWN);
  assert.ok(!fs.existsSync(mine.file));
  // a new laptop with one plan only
  const single = windows({ plans: [BALANCED] });
  const one = planFor(single);
  assert.deepEqual(await one.plan.raise(), { changed: false, reason: 'missing' });
  assert.equal(single.active, BALANCED);
  assert.ok(!fs.existsSync(one.file));
  assert.ok(!single.calls.some((c) => c.includes('/setactive')));
});

test('the player picked another plan during the game: theirs stays', async () => {
  const pc = windows({ plans: [BALANCED, HIGH, SAVER, OWN] });
  const { plan, file } = planFor(pc);
  await plan.raise();
  pc.active = OWN; // chosen in Windows while playing
  assert.deepEqual(await plan.lower(), { changed: false, reason: 'other' });
  assert.equal(pc.active, OWN);
  assert.ok(!fs.existsSync(file), 'and nothing waits to overwrite it later');
});

test('powercfg fails: nothing is lost – the plan stays written down and goes back at the next try (the launcher’s next start)', async () => {
  const pc = windows();
  const { plan, file } = planFor(pc);
  await plan.raise();
  pc.fail = () => true;
  assert.deepEqual(await plan.lower(), { changed: false, reason: 'error' });
  assert.equal(plan.pending(), true);
  pc.fail = null;
  // a new launcher: only the file is left
  const next = createPowerPlan({ file, run: pc.run, platform: 'win32' });
  assert.equal(next.pending(), true);
  assert.deepEqual(await next.lower(), { changed: true, previous: BALANCED });
  assert.equal(pc.active, BALANCED);
  // a failing powercfg at the start of a game changes nothing either
  const broken = windows({ fail: (args) => args[0] === '/setactive' });
  const b = planFor(broken);
  assert.deepEqual(await b.plan.raise(), { changed: false, reason: 'error' });
  assert.equal(broken.active, BALANCED);
});

test('a broken file is no plan; not Windows: powercfg is never called', async () => {
  const pc = windows();
  const { plan, file } = planFor(pc);
  fs.writeFileSync(file, '{"previous":"rm -rf"}');
  assert.equal(plan.pending(), false);
  assert.deepEqual(await plan.lower(), { changed: false, reason: 'none' });
  const linux = windows();
  const other = planFor(linux, 'linux');
  assert.equal(other.plan.supported, false);
  assert.deepEqual(await other.plan.raise(), { changed: false, reason: 'platform' });
  assert.deepEqual(await other.plan.lower(), { changed: false, reason: 'platform' });
  assert.deepEqual(linux.calls, []);
  assert.equal(createPowerPlan({ file, run: null, platform: 'win32' }).supported, false);
});

test('one at a time: a start and a close right after each other end with the player’s plan', async () => {
  const pc = windows();
  const { plan } = planFor(pc);
  const [up, down] = await Promise.all([plan.raise(), plan.lower()]);
  assert.equal(up.changed, true);
  assert.equal(down.changed, true);
  assert.equal(pc.active, BALANCED);
});
