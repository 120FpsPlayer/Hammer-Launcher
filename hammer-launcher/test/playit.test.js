'use strict';

/* The public address of „Mój serwer” (src/main/playit.js) against a fake playit.gg and a fake agent: pairing with the
   player's account, the tunnel, the agent's messages over stdio, and what the player reads when something goes wrong. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { tmpDir } = require('./helpers');
const { createPlayit, AGENT } = require('../src/main/playit');

const KEY = 'ab'.repeat(32);
const until = async (fn, ms = 3000) => {
  const t = Date.now();
  while (!fn()) {
    if (Date.now() - t > ms) throw new Error('it did not happen in time');
    await new Promise((r) => setTimeout(r, 5));
  }
};

/** playit.gg as the launcher sees it: the pairing page, the account's tunnels. */
function site({ claim = ['WaitingForUserVisit', 'WaitingForUser', 'UserAccepted'], tunnels = [], create = null, down = false, needs = ['protocol', 'endpoint'], rundata = null, learns = 0 } = {}) {
  const calls = [];
  // seen: the agent connected, so playit.gg knows its version – `learns` requests later (the owner's account, 25 December)
  const state = { claim: [...claim], tunnels: [...tunnels], down, seen: false, learns };
  const ok = (data) => ({ status: 'success', data });
  // like the real one: a request without a part it needs gets no tunnel, only a „validation” error (25 December)
  const lacks = (body) => needs.find((key) => !(key in body));
  const make = (body) => {
    if (lacks(body)) return { status: 'error', data: { type: 'validation', message: `missing field \`${lacks(body)}\`` } };
    if (!state.seen || state.learns-- > 0) return { status: 'fail', data: 'AgentVersionTooOld' };
    if (create) return create;
    state.tunnels.push({ id: 'tunel-1', tunnel_type: 'minecraft-java', origin: { type: 'agent', details: { agent_id: 'agent-1', config_data: body.origin.data.config } } });
    return ok({ id: 'tunel-1' });
  };
  const fetchFn = async (url, init) => {
    if (state.down) throw new TypeError('fetch failed');
    const route = new URL(url).pathname;
    const body = JSON.parse(init.body);
    calls.push({ route, body, auth: init.headers.authorization ?? null });
    const answer = {
      '/claim/setup': () => ok(state.claim.length > 1 ? state.claim.shift() : state.claim[0]),
      '/claim/exchange': () => ok({ secret_key: KEY }),
      '/v1/agents/rundata': () => (state.revoked ? { status: 'error', data: { type: 'auth', message: 'InvalidAgentKey' } } : (rundata ?? ok({ agent_id: 'agent-1', tunnels: [], pending: [] }))),
      '/v1/tunnels/list': () => ok({ tunnels: state.tunnels }),
      '/v1/tunnels/config': () => ok(null),
      '/v1/tunnels/create': () => make(body),
    }[route]();
    return { status: 200, ok: true, json: async () => answer };
  };
  return { fetchFn, calls, state };
}

function fakeAgent(web) {
  const children = [];
  const spawnFn = (program, args) => {
    const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), program, args, heard: '' });
    child.stdin.on('data', (d) => (child.heard += d));
    child.stdin.on('end', () => setImmediate(() => child.emit('exit', 0))); // „Closing stdin stops the daemon”
    child.kill = () => child.emit('exit', 1);
    child.life = (state, data = {}) => child.stdout.write(`${JSON.stringify({ message_kind: 'event', data: { seq: 1, event: { type: 'lifecycle', data: { state, data } } } })}\n`);
    // connected, no tunnel yet: from now on playit.gg knows its version
    child.connect = () => {
      web.state.seen = true;
      child.life('starting');
      child.life('running', { tunnels: [] });
    };
    children.push(child);
    return child;
  };
  return { spawnFn, children };
}

function setup(options = {}) {
  const dir = tmpDir('playit');
  const web = site(options);
  const agent = fakeAgent(web);
  const opened = [];
  const views = [];
  const playit = createPlayit({ dir, fetchFn: web.fetchFn, spawnFn: agent.spawnFn, openUrl: async (u) => opened.push(u), onChange: (v) => views.push(v), version: '2.0.6', agentPath: '/bin/playitd', sleep: () => new Promise((r) => setTimeout(r, 2)), ...(options.extra ?? {}) });
  return { dir, playit, web, agent, opened, views, link: () => fs.writeFileSync(path.join(dir, 'playit.toml'), `secret_key = "${KEY}"\n`) };
}
const RUNNING = { tunnels: [{ id: 'tunel-1', display_address: 'ekipa-hammer.gl.joinmc.link', destination: '127.0.0.1:25565', is_disabled: false }] };

test('playit: pairing – the page opens, the player accepts, the key stays on this computer and never reaches the window', async () => {
  const { dir, playit, web, opened, views } = setup();
  assert.deepEqual([playit.view().supported, playit.view().linked, playit.view().phase], [true, false, 'off']);
  const v = await playit.link();
  assert.match(v.claim.url, /^https:\/\/playit\.gg\/claim\/[0-9a-f]{10}$/);
  assert.deepEqual(opened, [v.claim.url]);
  await until(() => playit.view().linked);
  assert.ok(views.some((x) => x.claim?.opened), 'the window says when the page is open');
  assert.equal(playit.view().claim, null);
  assert.equal(fs.readFileSync(path.join(dir, 'playit.toml'), 'utf8'), `secret_key = "${KEY}"\n`, 'the file the agent reads');
  assert.ok(!JSON.stringify(views).includes(KEY));
  assert.ok(web.calls.filter((c) => c.route.startsWith('/claim')).every((c) => c.auth === null));
  await playit.unlink();
  assert.deepEqual([playit.view().linked, fs.existsSync(path.join(dir, 'playit.toml'))], [false, false]);
});

test('playit: declined, expired or given up – said plainly, and it can be tried again', async () => {
  const no = setup({ claim: ['WaitingForUserVisit', 'UserRejected'] });
  await no.playit.link();
  await until(() => no.playit.view().message);
  assert.match(no.playit.view().message, /odrzucone na stronie playit\.gg/);
  assert.equal(no.playit.view().claim, null);

  let clock = 0;
  const late = setup({ claim: ['WaitingForUserVisit'], extra: { now: () => (clock += 5 * 60_000) } });
  await late.playit.link();
  await until(() => late.playit.view().message);
  assert.match(late.playit.view().message, /15 minut/);

  const off = setup({ claim: ['WaitingForUserVisit'] });
  await off.playit.link();
  assert.equal(off.playit.cancelLink().claim, null);
  const net = setup({ down: true });
  await assert.rejects(net.playit.link(), /sprawdź internet/);
  assert.equal(net.opened.length, 0, 'a page that knows nothing of the code is not opened');
});

test('playit: a server that starts gets its tunnel and address; stopping ends the agent, the address stays known', async () => {
  const { dir, playit, web, agent, link } = setup();
  link();
  await playit.start(25565);
  const child = agent.children[0];
  child.stdout.write('to nie jest wiadomość\n');
  child.life('starting');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(web.calls.length, 0, 'nothing is asked before the agent is connected – playit.gg does not know its version yet');
  child.connect();
  await until(() => web.calls.some((c) => c.route === '/v1/tunnels/create'));
  const create = web.calls.find((c) => c.route === '/v1/tunnels/create');
  assert.equal(create.auth, `Agent-Key ${KEY}`);
  // the names of playit's own plugin, which makes such tunnels every day
  assert.deepEqual(create.body.protocol, { type: 'tunnel-type', details: 'minecraft-java' });
  assert.deepEqual(create.body.endpoint, { type: 'region', details: { region: 'global', port: null } });
  assert.equal(web.calls.filter((c) => c.route === '/v1/tunnels/create').length, 1, 'asked once');
  assert.equal(create.body.origin.data.agent_id, 'agent-1');
  assert.match(JSON.stringify(create.body.origin.data.config), /25565/);
  assert.deepEqual(child.args.slice(0, 4), ['--ipc', 'stdio', '--secret-path', path.join(dir, 'playit.toml')]);
  assert.ok(!child.args.join(' ').includes(KEY), 'the key is never in the command line');
  await until(() => child.heard.includes('subscribe'));
  assert.equal(playit.view().phase, 'starting');
  child.life('running', RUNNING);
  await until(() => playit.view().phase === 'online');
  assert.equal(playit.view().address, 'ekipa-hammer.gl.joinmc.link');
  await playit.stop();
  assert.deepEqual([playit.view().phase, playit.view().address], ['off', 'ekipa-hammer.gl.joinmc.link']);

  // the next start finds the same tunnel, on another port it is pointed there
  web.calls.length = 0;
  await playit.start(25570);
  agent.children[1].life('running', RUNNING);
  await until(() => web.calls.some((c) => c.route === '/v1/tunnels/config'));
  assert.ok(!web.calls.some((c) => c.route === '/v1/tunnels/create'), 'never a second tunnel');
  assert.match(JSON.stringify(web.calls.find((c) => c.route === '/v1/tunnels/config').body), /25570/);
  await playit.stop();
});

test('playit: trouble at playit.gg is told in plain words', async () => {
  const mail = setup({ create: { status: 'fail', data: 'RequiresVerifiedAccount' } });
  mail.link();
  await mail.playit.start(25565);
  mail.agent.children[0].connect();
  await until(() => mail.playit.view().phase === 'error');
  assert.ok(mail.playit.view().message && mail.playit.view().help.startsWith('https://playit.gg'));

  const gone = setup();
  gone.link();
  gone.web.state.revoked = true;
  await gone.playit.start(25565);
  gone.agent.children[0].connect();
  await until(() => gone.playit.view().phase === 'error');
  assert.equal(gone.playit.view().linked, false, 'a key playit.gg does not know any more is thrown away');
  assert.match(gone.playit.view().message, /Połącz launcher z playit\.gg jeszcze raz/);

  const bad = setup();
  bad.link();
  await bad.playit.start(25565);
  bad.agent.children[0].life('running', { tunnels: [{ ...RUNNING.tunnels[0], is_disabled: true }] });
  await until(() => bad.playit.view().phase === 'error');
  assert.match(bad.playit.view().message, /wyłączony na Twoim koncie/);
  await bad.playit.stop();

  const net = setup({ down: true });
  net.link();
  await net.playit.start(25565);
  net.agent.children[0].connect();
  await until(() => /sprawdź internet/.test(net.playit.view().message));
  net.web.state.down = false;
  await until(() => net.web.state.tunnels.length === 1); // tried again by itself
  assert.equal(net.agent.children.length, 1);
  await net.playit.stop();
});

test('playit: the agent runs first; its version may reach the site a moment later, only a minute of „too old” is an answer', async () => {
  const slow = setup({ learns: 3 });
  slow.link();
  await slow.playit.start(25565);
  slow.agent.children[0].connect();
  await until(() => slow.web.state.tunnels.length === 1);
  assert.equal(slow.web.calls.filter((c) => c.route === '/v1/tunnels/create').length, 4);
  assert.ok(slow.views.every((v) => v.phase !== 'error'), 'the player sees no trouble meanwhile');
  slow.agent.children[0].life('running', RUNNING);
  await until(() => slow.playit.view().phase === 'online');
  await slow.playit.stop();

  const old = setup({ learns: 1000 });
  old.link();
  await old.playit.start(25565);
  old.agent.children[0].connect();
  await until(() => old.playit.view().phase === 'error');
  assert.match(old.playit.view().message, /nowszej wersji swojego programu/);
  assert.equal(old.playit.view().detail, 'tunnels/create: fail – AgentVersionTooOld');
  await old.playit.stop();
});

test('playit: a request playit.gg does not take is told with its own words – and the other names of the parts are tried', async () => {
  const back = setup({ needs: ['ports', 'alloc'] });
  back.link();
  await back.playit.start(25565);
  back.agent.children[0].connect();
  await until(() => back.web.state.tunnels.length === 1); // the older names still make the tunnel
  await back.playit.stop();

  const odd = setup({ needs: ['something_new'] });
  odd.link();
  await odd.playit.start(25565);
  odd.agent.children[0].connect();
  await until(() => odd.playit.view().phase === 'error');
  const v = odd.playit.view();
  assert.equal(v.linked, true, 'the pairing stays');
  assert.equal(v.detail, 'tunnels/create: validation – missing field `something_new`');
  assert.match(v.message, /Zrób go na ich stronie: .*„Minecraft Java”, port 25565/, 'and how to make it by hand');
  assert.equal(v.help, 'https://playit.gg/account/tunnels');
  odd.agent.children[0].life('running', { tunnels: [] });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(odd.playit.view().phase, 'error', 'the note stays while there is no address');
  // made by hand on the site: the agent is connected and sees it, nothing to click
  odd.agent.children[0].life('running', { tunnels: [{ ...RUNNING.tunnels[0], id: 'reczny' }] });
  await until(() => odd.playit.view().phase === 'online');
  await odd.playit.stop();

  const mail = setup({ rundata: { status: 'error', data: { type: 'auth', message: 'EmailMustBeVerified' } } });
  mail.link();
  await mail.playit.start(25565);
  mail.agent.children[0].connect();
  await until(() => /potwierdzić adres e-mail/.test(mail.playit.view().message));
  assert.equal(mail.playit.view().linked, true);

  const loud = setup({ rundata: { status: 'error', data: { type: 'internal', message: { trace_id: KEY } } } });
  loud.link();
  await loud.playit.start(25565);
  loud.agent.children[0].connect();
  await until(() => loud.playit.view().phase === 'error');
  assert.ok(!JSON.stringify(loud.playit.view()).includes(KEY.slice(0, 16)), 'nothing long and secret-looking is shown');
});

test('playit: the program is the official signed one, only for Windows, and a changed file never runs', async () => {
  assert.deepEqual(Object.keys(AGENT.files), ['win32-x64', 'win32-ia32']);
  for (const f of Object.values(AGENT.files)) {
    assert.match(f.file, /^playitd-windows-x86(_64)?-signed\.exe$/);
    assert.match(f.sha256, /^[0-9a-f]{64}$/);
  }
  const linux = createPlayit({ dir: tmpDir('playit'), platform: 'linux', arch: 'x64' });
  assert.equal(linux.view().supported, false);
  await assert.rejects(linux.link(), /tylko w Windowsie/);

  const dir = tmpDir('playit');
  const urls = [];
  const fetchFn = async (url) => (urls.push(String(url)), new Response('podmieniony', { headers: { 'content-length': '11' } }));
  const win = createPlayit({ dir, platform: 'win32', arch: 'x64', fetchFn });
  await assert.rejects(win.ensureAgent());
  assert.equal(urls[0], `https://github.com/playit-cloud/playit-agent/releases/download/v${AGENT.version}/playitd-windows-x86_64-signed.exe`);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'playit')).filter((f) => f.endsWith('.exe')), []);
});
