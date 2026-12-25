'use strict';

/**
 * „Mój serwer” with real servers: the launcher's own code (host.js, hostfiles.js, java.js, playit.js) downloads each one,
 * starts it, looks at it over the network like the game's server list, lets a player in, says a Polish line in its
 * console, makes a copy of the world and stops it. Then the playit.gg program: downloaded, checked by its checksum, run
 * once, and playit.gg asked for a pairing page – nobody accepts it, nothing is left there.
 *
 *   node scripts/check-host.js                      what the workflow moj-serwer.yml runs on Windows
 *   node scripts/check-host.js fabric:1.21.11 …     single servers (kind:version, „newest” for the version)
 *   node scripts/check-host.js playit               only playit.gg
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const versions = require('../src/main/versions');
const { createHost, offlineUuid } = require('../src/main/host');
const { createContent } = require('../src/main/content');
const { createModrinth } = require('../src/main/modrinth');
const { ensureJava } = require('../src/main/java');
const { createProgress } = require('../src/main/progress');
const { createDispatcher } = require('../src/main/installer');
const { createPlayit, createBodies } = require('../src/main/playit');
const { ping } = require('../src/main/serverping');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hammer-host-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, fn, ms) {
  const t = Date.now();
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() - t > ms) throw new Error(`${what}: nic przez ${Math.round(ms / 1000)} s`);
    await sleep(150);
  }
}

let port = 25600;
async function checkServer(spec) {
  const [kind, wanted] = spec.split(':');
  const mine = (port += 1);
  const said = [];
  const say = (text) => (said.push(text), console.log(`[${spec}] ${text}`));
  const modrinth = createModrinth();
  const host = createHost({
    dir: path.join(root, spec.replace(':', '-')),
    content: createContent({ modrinth, fetchFn: fetch }),
    modrinth,
    versionsApi: versions,
    instances: { list: () => [], get: () => null },
    prepareJava: (component, tell) => ensureJava({ runtime: path.join(root, 'runtime', kind) }, component, { dispatcher: createDispatcher(8), progress: createProgress((e) => tell(e.label, e.done, e.total)) }),
    owner: () => ({ id: offlineUuid('Szef'), name: 'Szef' }),
  });
  const list = await host.versions(kind);
  const mc = wanted === 'newest' ? list[0] : wanted;
  if (!list.includes(mc)) throw new Error(`${kind} nie ma wersji ${mc} (${list.slice(0, 5).join(', ')}…)`);
  const { id } = await host.create({ name: 'Zażółć świat', kind, mcVersion: mc, memoryMb: 1024, eula: true, seed: 'hammer', fields: { 'online-mode': false, 'view-distance': 4 } });
  host.setSettings(id, { port: mine });
  try {
    const t = Date.now();
    await host.start(id);
    await until('start', () => (host.get(id).state === 'stopped' ? Promise.reject(new Error(host.get(id).error ?? 'zamknął się')) : host.get(id).state === 'running'), 150_000);
    say(`Minecraft ${mc}${host.get(id).beta ? ' (testowy)' : ''} działa po ${Math.round((Date.now() - t) / 1000)} s`);
    const seen = await until('lista serwerów', () => ping(`127.0.0.1:${mine}`).then((p) => (p?.online === false ? null : p), () => null), 15_000);
    if (!JSON.stringify(seen).includes('Zażółć świat')) throw new Error(`opis serwera jest inny: ${JSON.stringify(seen).slice(0, 300)}`);
    await host.person(id, 'allow', 'Kowal');
    host.command(id, 'say Zażółć gęślą jaźń');
    await until('polskie litery w konsoli', () => host.log(id).some((l) => !l.line.startsWith('> ') && l.line.includes('Zażółć gęślą jaźń')), 8000);
    // Log4Shell: a line of chat must come out as it was written or not at all (Mojang's settings for 1.7 – 1.11 drop it) –
    // a server with the hole would print its Java version
    host.command(id, 'say luka ${java:version} koniec');
    host.command(id, 'say po luce');
    const answers = () => host.log(id).filter((l) => !l.line.startsWith('> '));
    await until('sprawdzenie Log4Shell', () => answers().some((l) => l.line.includes('po luce')), 8000);
    const line = answers().find((l) => l.line.includes('luka '))?.line;
    if (line && !line.includes('luka ${java:version} koniec')) throw new Error(`LUKA Log4Shell: ${line}`);
    say(line ? 'Log4Shell: linia wypisana dosłownie – bezpiecznie' : 'Log4Shell: linia odrzucona – bezpiecznie');
    const rules = await host.rules(id);
    if (typeof rules.keepInventory !== 'boolean') throw new Error('serwer nie podał zasad gry');
    if ((await host.setRule(id, 'keepInventory', true)).keepInventory !== true) throw new Error('zasada gry się nie zmieniła');
    const copy = await host.backup(id);
    say(`opis, konsola, zasady i kopia świata (${Math.round(copy.backups[0].size / 1024)} KB) – w porządku`);
    const s = Date.now();
    if (!(await host.stop(id))) throw new Error('nie zamknął się w minutę');
    if (host.get(id).error || !host.get(id).world) throw new Error(host.get(id).error ?? 'nie zapisał świata');
    say(`zapisał świat i zamknął się po ${((Date.now() - s) / 1000).toFixed(1)} s`);
  } catch (err) {
    console.log(host.log(id).slice(-40).map((l) => `    ${l.line}`).join('\n'));
    throw err;
  } finally {
    await host.close({ ms: 10_000 }).catch(() => null);
  }
}

async function checkPlayit() {
  const say = (text) => console.log(`[playit] ${text}`);
  const dir = path.join(root, 'playit');
  const opened = [];
  const playit = createPlayit({ dir, openUrl: async (url) => opened.push(url), version: 'test' });
  if (!playit.view().supported) return say('na tym systemie nie ma programu playit.gg – pominięte');
  await playit.ensureAgent();
  const program = path.join(dir, 'playit', fs.readdirSync(path.join(dir, 'playit'))[0]);
  say(`pobrany, suma kontrolna się zgadza: ${path.basename(program)}`);
  const child = spawn(program, ['--ipc', 'stdio', '--secret-path', path.join(dir, 'nic.toml'), '--log-path', path.join(dir, 'log.txt')], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  child.stdin.write(`${JSON.stringify({ ipc_version: 3, request_id: 1, request: { type: 'subscribe' } })}\n`);
  const closed = new Promise((resolve) => child.on('exit', resolve));
  try {
    await until(`program odpowiada (${out.slice(0, 300)})`, () => out.includes('waiting_for_secret'), 20_000);
  } finally {
    child.stdin.end();
  }
  await Promise.race([closed, sleep(5000).then(() => Promise.reject(new Error('program się nie zamknął')))]);
  say('program działa i zamyka się razem z launcherem');
  const v = await playit.link();
  if (!/^https:\/\/playit\.gg\/claim\/[0-9a-f]{10}$/.test(v.claim?.url ?? '') || opened[0] !== v.claim.url) throw new Error('strona łączenia się nie otworzyła');
  await sleep(4000);
  if (!playit.view().claim) throw new Error(`playit.gg nie czeka na zgodę: ${playit.view().message}`);
  playit.cancelLink();
  say('playit.gg czeka na zgodę gracza – łączenie działa');
  await checkRequests(say);
}

/**
 * The requests about the tunnel, sent with a key that belongs to nobody: playit.gg must refuse the key, not the shape of
 * the request (on 25 December a request with old field names came back as „validation”, and nobody got an address).
 */
async function checkRequests(say) {
  const ask = async (route, body) => {
    const res = await fetch(`https://api.playit.gg${route}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `Agent-Key ${'0'.repeat(64)}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    const text = await res.text();
    return { text: `${res.status} ${text.slice(0, 200)}`, shape: /"validation"|"path-not-found"/.test(text) };
  };
  const agent = '00000000-0000-4000-8000-000000000000';
  const [now, older] = createBodies(agent, 25565);
  const refused = [];
  for (const [name, route, body, must] of [
    ['kto to', '/v1/agents/rundata', {}, true],
    ['lista tuneli', '/v1/tunnels/list', {}, true],
    ['nowy tunel', '/v1/tunnels/create', now, true],
    ['nowy tunel, stare nazwy', '/v1/tunnels/create', older, false],
    ['nowy tunel, bzdura', '/v1/tunnels/create', { name: 1 }, false],
  ]) {
    const answer = await ask(route, body);
    say(`${name}: ${answer.text}`);
    if (must && answer.shape) refused.push(name);
  }
  if (refused.length) throw new Error(`playit.gg nie rozumie prośby launchera: ${refused.join(', ')}`);
}

async function main() {
  const asked = process.argv.slice(2);
  const all = asked.length ? asked : ['playit', 'paper:newest', 'paper:1.8.8', 'fabric:newest', 'paper:1.12.2', 'paper:1.16.5', 'vanilla:1.8.9'];
  const failed = [];
  const rest = [...all];
  // two at a time: a server is mostly waiting for the disk and the network
  await Promise.all(
    [1, 2].map(async () => {
      while (rest.length) {
        const spec = rest.shift();
        try {
          await (spec === 'playit' ? checkPlayit() : checkServer(spec));
        } catch (err) {
          failed.push(spec);
          console.error(`[${spec}] ✗ ${err?.stack ?? err}`);
        }
      }
    }),
  );
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  if (failed.length) {
    console.error(`„Mój serwer”: nie działa ${failed.join(', ')}`);
    process.exit(1);
  }
  console.log('„Mój serwer”: wszystko działa.');
  process.exit(0);
}
main();
