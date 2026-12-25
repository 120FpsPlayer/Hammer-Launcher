'use strict';

/**
 * A stand-in playit.gg on this computer for check-host.js: enough of its API and of its control channel (UDP, port 5525)
 * that playit's real program connects. Like the real one it learns an agent's version only when that program registers
 * (/proto/register) and refuses a tunnel until then – the way a launcher that asks too early got no address
 * (25 December). The messages are laid out as in playit's own source (packages/agent_proto, BSD 2-Clause).
 */

const http = require('node:http');
const dgram = require('node:dgram');

const AGENT = '11111111-1111-4111-8111-111111111111';
const TUNNEL = '22222222-2222-4222-8222-222222222222';
const ADDRESS = 'hammer-test.gl.joinmc.link';
const CONTROL_PORT = 5525; // fixed in playit's program
const SESSION_MS = 90_000;

const u32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};
const u64 = (n) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64BE(BigInt(n));
  return b;
};
const socketAddress = (ip, port) => Buffer.from([4, ...ip.split('.').map(Number), port >> 8, port & 255]);

/** → { api, state: { version, tunnels, asked }, close() }. `key`: the only secret it knows. */
async function fakePlayit({ key }) {
  const state = { version: null, tunnels: [], asked: [] };
  const ok = (data) => ({ status: 'success', data });
  const permissions = { is_self_managed: true, has_premium: false, account_status: 'verified' };
  const routes = {
    '/v1/agents/rundata': () =>
      ok({
        agent_id: AGENT,
        tunnels: state.tunnels.map((t) => ({ id: t.id, internal_id: 7, name: 'Test', display_address: ADDRESS, port_type: 'tcp', port_count: 1, tunnel_type: 'minecraft-java', tunnel_type_display: 'Minecraft Java', agent_config: t.config, disabled_reason: null })),
        pending: [],
        notices: [],
        permissions,
      }),
    '/v1/tunnels/list': () => ok({ tunnels: state.tunnels.map((t) => ({ id: t.id, tunnel_type: 'minecraft-java', origin: { type: 'agent', details: { agent_id: AGENT, config_data: t.config } } })) }),
    '/v1/tunnels/create': (body) => {
      if (!state.version) return { status: 'fail', data: 'AgentVersionTooOld' };
      const lacks = ['name', 'protocol', 'origin', 'endpoint', 'enabled'].find((k) => !(k in body));
      if (lacks) return { status: 'error', data: { type: 'validation', message: `missing field \`${lacks}\`` } };
      state.tunnels.push({ id: TUNNEL, config: body.origin.data.config });
      return ok({ id: TUNNEL });
    },
    '/v1/tunnels/config': (body) => {
      state.tunnels.find((t) => t.id === body.tunnel_id).config = body.new_config;
      return ok(null);
    },
    '/agents/routing/get': () => ok({ agent_id: AGENT, targets4: ['127.0.0.1'], targets6: [], disable_ip6: true }),
    '/proto/register': (body) => {
      const v = body.version;
      state.version = `${v.version_major}.${v.version_minor}.${v.version_patch}`;
      return ok({ key: 'deadbeef' }); // the program sends these bytes back over UDP as its registration
    },
  };
  const web = http.createServer((req, res) => {
    let text = '';
    req.on('data', (d) => (text += d));
    req.on('end', () => {
      const known = String(req.headers.authorization).toLowerCase() === `agent-key ${key}`;
      const route = routes[req.url];
      const answer = !known ? { status: 'error', data: { type: 'auth', message: 'InvalidAgentKey' } } : route ? route(text ? JSON.parse(text) : {}) : { status: 'error', data: { type: 'path-not-found', message: { path: req.url } } };
      state.asked.push(`${req.url} ${typeof answer.data === 'string' ? answer.data : answer.status}`);
      res.writeHead(known ? 200 : 401, { 'content-type': 'application/json' });
      res.end(JSON.stringify(answer));
    });
  });

  const control = dgram.createSocket('udp4');
  let registered = false;
  control.on('message', (msg, from) => {
    if (msg.length < 12) return; // the data channel's own packets
    const id = msg.subarray(0, 8);
    const kind = msg.readUInt32BE(8);
    const answer = (code, ...parts) => control.send(Buffer.concat([u32(1), id, u32(code), ...parts]), from.port, from.address);
    const until = u64(Date.now() + SESSION_MS);
    if (kind === 6) {
      // Ping → Pong
      answer(1, msg.subarray(12, 20), u64(Date.now()), u64(1), u32(1), socketAddress(from.address, from.port), socketAddress('127.0.0.1', CONTROL_PORT), registered ? Buffer.concat([Buffer.from([1]), until]) : Buffer.from([0]));
    } else if (kind === 0xdeadbeef || kind === 3) {
      // the registration, later „keep alive” → AgentRegistered { session, account, agent, expires }
      registered = true;
      answer(6, u64(1), u64(2), u64(3), until);
    } else if (kind === 4) {
      // SetupUdpChannel → its address and a token
      answer(8, socketAddress('127.0.0.1', CONTROL_PORT), u64(4), Buffer.from('test'));
    }
  });
  await new Promise((resolve, reject) => {
    control.once('error', reject);
    control.bind(CONTROL_PORT, '127.0.0.1', resolve);
  });
  await new Promise((resolve) => web.listen(0, '127.0.0.1', resolve));
  return {
    api: `http://127.0.0.1:${web.address().port}`,
    state,
    async close() {
      control.close();
      web.closeAllConnections?.();
      await new Promise((resolve) => web.close(resolve));
    },
  };
}

module.exports = { fakePlayit, ADDRESS };
