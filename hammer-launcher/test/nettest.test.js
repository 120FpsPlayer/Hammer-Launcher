'use strict';

/* „Test internetu”: what Windows and Linux print, read whatever their language (src/main/nettest.js), the measuring with stand-ins, and the judge
   (renderer/js/netjudge.js) in every situation a player can be in. */

const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const { createNetTest, pingTimes, wayOut, wifiOf, cardOf, sum, HOSTS } = require('../src/main/nettest');
const { judge, GRADE, TIPS } = require('../src/renderer/js/netjudge');

/* ── what the system prints ── (letters of the old Windows code page come out wrong here on purpose: only digits and signs are read) */
const PING_EN = `
Pinging 192.168.1.1 with 32 bytes of data:
Reply from 192.168.1.1: bytes=32 time=2ms TTL=64
Reply from 192.168.1.1: bytes=32 time<1ms TTL=64
Request timed out.
Reply from 192.168.1.14: Destination host unreachable.
Reply from 192.168.1.1: bytes=32 time=117ms TTL=64

Ping statistics for 192.168.1.1:
    Packets: Sent = 5, Received = 4, Lost = 1 (20% loss),
Approximate round trip times in milli-seconds:
    Minimum = 0ms, Maximum = 117ms, Average = 39ms
`;
const PING_PL = `
Badanie 192.168.0.1 z 32 bajtami danych:
Odpowied\x90 z 192.168.0.1: bajt\xa2w=32 czas=3ms TTL=64
Odpowied\x90 z 192.168.0.1: bajt\xa2w=32 czas<1 ms TTL=64
Up\x88yn\xa5\x88 limit czasu \xbe\xa5dania.
Odpowied\x90 z 192.168.0.1: bajt\xa2w=32 czas=41ms TTL=64

Statystyka badania ping dla 192.168.0.1:
    Pakiety: Wys\x88ane = 4, Odebrane = 3, Utracone = 1
             (25% straty),
Szacunkowy czas b\x88\xa5dzenia pakiet\xa2w w millisekundach:
    Minimum = 0 ms, Maksimum = 41 ms, Czas \x98redni = 14 ms
`;
const PING_LINUX = `PING 192.168.1.1 (192.168.1.1) 56(84) bytes of data.
64 bytes from 192.168.1.1: icmp_seq=1 ttl=64 time=0.423 ms
64 bytes from 192.168.1.1: icmp_seq=2 ttl=64 time=12.1 ms

--- 192.168.1.1 ping statistics ---
3 packets transmitted, 2 received, 33.3333% packet loss, time 2003ms
rtt min/avg/max/mdev = 0.423/6.261/12.100/5.838 ms`;
const ROUTE_PL = `===========================================================================
Lista interfejs\xa2w
 12...a4 bb 6d 11 22 33 ......Intel(R) Wi-Fi 6 AX201 160MHz
===========================================================================
Tabela tras IPv4
===========================================================================
Aktywne trasy:
Miejsce docelowe w sieci   Maska sieci      Brama          Interfejs Metryka
          0.0.0.0          0.0.0.0      192.168.1.1     192.168.1.14     35
        127.0.0.0        255.0.0.0         On-link         127.0.0.1    331
      192.168.1.0    255.255.255.0         On-link      192.168.1.14    291
===========================================================================
Trasy trwa\x88e:
  Brak
`;
const ROUTE_VPN = `Active Routes:
Network Destination        Netmask          Gateway       Interface  Metric
          0.0.0.0          0.0.0.0      192.168.1.1     192.168.1.14     35
          0.0.0.0          0.0.0.0         On-link          10.8.0.2      5
`;
const ROUTE_HALVES = `          0.0.0.0          0.0.0.0      192.168.1.1     192.168.1.14     35
          0.0.0.0        128.0.0.0         10.8.0.1         10.8.0.2      3
        128.0.0.0        128.0.0.0         10.8.0.1         10.8.0.2      3
`;
const NETSH_PL = `
W systemie jest 1 interfejs:

    Nazwa                  : Wi-Fi
    Opis                   : Intel(R) Wi-Fi 6 AX201 160MHz
    Stan                   : po\x88\xa5czono
    SSID                   : Dom Kowalskich
    BSSID                  : aa:bb:cc:dd:ee:ff
    Typ radia              : 802.11ax
    Kana\x88                  : 44
    Szybko\x98\x86 odbierania (Mb/s) : 866.7
    Sygna\x88                 : 72%
    Profil                 : Dom Kowalskich
`;
const NETSH_EN11 = `
There is 1 interface on the system:

    Name                   : Wi-Fi
    State                  : connected
    SSID                   : Home 100%
    Band                   : 2.4 GHz
    Channel                : 6
    Signal                 : 38%
`;

test('ping in English, Polish and on Linux: only real answers count, „<1ms” is half of one', () => {
  assert.deepEqual(pingTimes(PING_EN), [2, 0.5, 117]);
  assert.deepEqual(pingTimes(PING_PL), [3, 0.5, 41]);
  assert.deepEqual(pingTimes(PING_LINUX), [0.423, 12.1]);
  assert.deepEqual(pingTimes('Ping request could not find host router. Please check the name and try again.'), []);
  assert.deepEqual(pingTimes(''), []);
  assert.deepEqual(sum([2, 3, 2, 40], 5), { ms: 2.5, jitter: 13.3, worst: 40, loss: 0.2, sent: 5 });
  assert.deepEqual(sum([], 5), { ms: null, jitter: 0, worst: null, loss: 1, sent: 5 });
});

test('the way out: the router, a VPN over it, no network at all – Windows and Linux', () => {
  assert.deepEqual(wayOut(ROUTE_PL, 'win32'), { gateway: '192.168.1.1', local: '192.168.1.14', vpn: false });
  assert.deepEqual(wayOut(ROUTE_VPN, 'win32'), { gateway: '192.168.1.1', local: '192.168.1.14', vpn: true });
  assert.equal(wayOut(ROUTE_HALVES, 'win32').vpn, true);
  assert.deepEqual(wayOut('Aktywne trasy:\n  Brak', 'win32'), { gateway: null, local: null, vpn: false });
  assert.deepEqual(wayOut('default via 192.168.1.1 dev wlp3s0 proto dhcp metric 600\n192.168.1.0/24 dev wlp3s0', 'linux'), { gateway: '192.168.1.1', local: null, dev: 'wlp3s0', vpn: false });
  assert.equal(wayOut('default dev tun0 scope link metric 50\ndefault via 192.168.1.1 dev eth0 metric 100', 'linux').vpn, true);
  assert.equal(wayOut('', 'linux').gateway, null);
});

test('Wi-Fi: its strength and band; never its name', () => {
  assert.deepEqual(wifiOf(NETSH_PL), { signal: 72, band: '5' });
  assert.deepEqual(wifiOf(NETSH_EN11), { signal: 38, band: '2.4' }, 'a network called „Home 100%” does not count as the signal');
  assert.equal(wifiOf('Network shell commands need location permission to access WLAN information.'), null);
  assert.equal(wifiOf('There is no wireless interface on the system.'), null);
  const at = (name) => ({ [name]: [{ address: '192.168.1.14' }], Loopback: [{ address: '127.0.0.1' }] });
  assert.equal(cardOf({ local: '192.168.1.14' }, at('Wi-Fi 2')), 'wifi');
  assert.equal(cardOf({ local: '192.168.1.14' }, at('Połączenie sieci bezprzewodowej')), 'wifi');
  assert.equal(cardOf({ local: '192.168.1.14' }, at('Ethernet')), 'cable');
  assert.equal(cardOf({ local: '192.168.1.14' }, at('Połączenie lokalne')), 'cable');
  assert.equal(cardOf({ local: '9.9.9.9' }, at('Ethernet')), 'unknown');
  assert.equal(cardOf({ dev: 'enp4s0' }, {}), 'cable');
});

/* ── the measuring ── */
function bench(more = {}) {
  const asked = [];
  let t = 0;
  const made = createNetTest({
    platform: 'win32',
    run: async (file, args) => {
      asked.push([file, ...args].join(' '));
      if (file === 'route.exe') return ROUTE_PL;
      if (file === 'netsh.exe') return NETSH_PL;
      throw Object.assign(new Error('exit 1'), { stdout: PING_PL });
    },
    ping: async (address) => (address === 'martwy.pl' ? { online: false } : { online: true, latency: 30 + (t += 1) % 3 }),
    fetchFn: async (url) => (asked.push(url), new Response(new ReadableStream({ async pull(c) { await new Promise((r) => setTimeout(r, 5)); if ((this.n = (this.n ?? 0) + 1) > 12) c.close(); else c.enqueue(new Uint8Array(200_000)); } }))),
    connect: async (host) => (asked.push(`connect ${host}`), 14 + (t += 1) % 2),
    resolver: () => ({ resolve4: async (h) => (asked.push(`dns ${h}`), ['1.2.3.4']) }),
    interfaces: () => ({ 'Wi-Fi': [{ address: '192.168.1.14' }] }),
    cpu: (() => { let n = 0; return () => ({ busy: (n += 1) * 25, all: n * 100 }); })(),
    memory: () => ({ free: 4 * 1024 ** 3, total: 16 * 1024 ** 3 }),
    sleep: async () => {},
    ...more,
  });
  return { made, asked };
}

test('one test: every part measured, told as it comes, and nobody asked but those the window names', async () => {
  const { made, asked } = bench();
  const steps = [];
  const servers = [{ name: 'Mój', address: 'moj.pl', own: true }, { name: 'Martwy', address: 'martwy.pl', own: true }, { name: 'Polecany', address: 'POLECANY.pl', own: false }, { name: 'Mój jeszcze raz', address: 'MOJ.pl', own: false }, { name: 'B', address: 'b.pl', own: false }, { name: 'C', address: 'c.pl', own: false }];
  const [r, again] = await Promise.all([made.start({ servers, onStep: (id) => steps.push(id) }), made.start({ servers })]);
  assert.equal(r, again, 'two clicks: one test');
  assert.deepEqual(steps.sort(), ['internet', 'link', 'router', 'servers', 'speed']);
  assert.deepEqual(r.link, { vpn: false, kind: 'wifi', signal: 72, band: '5', hotspot: false, known: true }, 'no address of the player is in the answer');
  assert.deepEqual([r.router.ms, r.router.loss, r.router.sent], [3, 0.7, 10], 'ping ended with an error – what it printed counts');
  assert.ok(r.internet.ok && r.internet.loss === 0 && r.internet.ms >= 14);
  assert.deepEqual([r.dns.failed, r.dns.asked], [0, 3]);
  assert.ok(r.speed.mbps > 0);
  assert.deepEqual(r.servers.map((s) => [s.name, s.online]), [['Mój', true], ['Martwy', false], ['Polecany', true], ['B', true]], 'the same server once, two of the recommended ones');
  assert.deepEqual(r.computer, { cpu: 0.25, freeMb: 4096, totalMb: 16384 });
  assert.ok(asked.includes('ping.exe -n 10 -w 1000 192.168.1.1'));
  const names = new Set(asked.map((a) => /^(?:connect|dns) (.+)$/.exec(a)?.[1] ?? /^https:\/\/([^/]+)/.exec(a)?.[1]).filter(Boolean));
  assert.deepEqual([...names].sort(), ['1.1.1.1', ...HOSTS, 'piston-data.mojang.com'].sort());
  assert.ok(!JSON.stringify(r).includes('192.168.'), 'not in the result either');
});

test('no network, no router, a network that blocks 1.1.1.1, a broken download – every one gives an answer', async () => {
  const nothing = await bench({ run: async () => { throw new Error('ENOENT'); }, connect: async () => null, ping: async () => { throw new Error('x'); }, resolver: () => ({ resolve4: async () => { throw new Error('x'); } }), lookup: async () => { throw new Error('x'); }, interfaces: () => ({}) }).made.start({ servers: [{ name: 'A', address: 'a.pl', own: true }] });
  assert.deepEqual([nothing.router, nothing.internet.ok, nothing.dns.ms, nothing.speed, nothing.link.known, nothing.servers[0].online], [null, false, null, null, false, false]);
  assert.equal(judge(nothing).who, 'offline');
  const school = await bench({ connect: async (host) => (host === '1.1.1.1' ? null : 40) }).made.start();
  assert.deepEqual([school.internet.ok, school.internet.ms, school.internet.loss], [true, 40, 0]);
  assert.equal((await bench({ fetchFn: async () => { throw new TypeError('fetch failed'); } }).made.start()).speed, null);
  assert.equal((await bench({ fetchFn: async () => new Response('no', { status: 403 }) }).made.start()).speed, null);
});

test('a connection is really timed: one that is taken, one nobody takes', async () => {
  const server = net.createServer((s) => s.destroy()).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address();
  const { connectTime } = require('../src/main/nettest');
  assert.ok((await connectTime('127.0.0.1', port)) < 1000);
  server.close();
  await new Promise((r) => server.once('close', r));
  assert.equal(await connectTime('127.0.0.1', port), null);
});

/* ── the judge ── */
const way = (ms, jitter = 1, loss = 0) => ({ ms, jitter, loss, worst: ms + jitter * 3, sent: 10 });
const server = (name, ms, jitter = 2, loss = 0, own = true) => ({ name, address: 'x', own, online: true, ...way(ms, jitter, loss) });
const good = (more = {}) => ({ link: { kind: 'wifi', signal: 88, band: '5', vpn: false, hotspot: false, known: true, ...more.link }, router: way(2), internet: { ...way(15), ok: true }, dns: { ms: 14, failed: 0, asked: 3 }, speed: { mbps: 120, loaded: 30 }, servers: [server('Survival', 32)], computer: { cpu: 0.2, freeMb: 6000, totalMb: 16000 }, ...Object.fromEntries(Object.entries(more).filter(([k]) => k !== 'link')) });
const said = (more) => {
  const v = judge(good(more));
  assert.ok(v.title && v.text && v.tips.length >= 2 && v.tips.length <= 3 && v.tips.every(Boolean), `${v.who}: ${v.tips.length} tips`);
  return v;
};

test('the judge: whose fault it is, in every situation', () => {
  const cases = [
    ['all well', {}, 'none', 'ok'],
    ['weak Wi-Fi that loses', { link: { signal: 41, band: '2.4' }, router: way(9, 31, 0.2), internet: { ...way(38, 36, 0.1), ok: true } }, 'wifi', 'bad'],
    ['strong Wi-Fi that jumps', { router: way(12, 40), internet: { ...way(40, 40), ok: true } }, 'wifi', 'bad'],
    ['a bad cable', { link: { kind: 'cable', signal: null, band: null }, router: way(1, 1, 0.3) }, 'router', 'bad'],
    ['the provider', { internet: { ...way(60, 45, 0.2), ok: true } }, 'internet', 'bad'],
    ['radio internet: slow but steady', { internet: { ...way(190, 4), ok: true } }, 'internet', 'bad'],
    ['the server', { servers: [server('Hypixel', 90, 80, 0.4)] }, 'server', 'bad'],
    ['a server far away', { servers: [server('Hypixel', 180, 3)] }, 'far', 'warn'],
    ['the computer', { computer: { cpu: 0.98, freeMb: 5000, totalMb: 16000 } }, 'computer', 'bad'],
    ['no memory left', { computer: { cpu: 0.4, freeMb: 300, totalMb: 8000 } }, 'computer', 'bad'],
    ['offline, the router answers', { internet: { ...way(null), ok: false }, speed: null, dns: { ms: null, failed: 3, asked: 3 } }, 'offline', 'bad'],
    ['offline, nothing answers', { router: null, internet: { ...way(null), ok: false }, speed: null, link: { kind: 'unknown', signal: null, known: false } }, 'offline', 'bad'],
    ['a VPN, no answer of the router', { router: null, link: { vpn: true, kind: 'cable', signal: null }, internet: { ...way(110, 6), ok: true } }, 'vpn', 'warn'],
    ['a router that never answers a ping is no fault', { router: null }, 'none', 'ok'],
    ['a silent router, weak Wi-Fi, a bad line', { router: null, link: { signal: 35 }, internet: { ...way(70, 50, 0.2), ok: true } }, 'wifi', 'bad'],
    ['a phone’s hotspot', { link: { hotspot: true }, internet: { ...way(70, 48, 0.1), ok: true } }, 'phone', 'bad'],
    ['slow DNS', { dns: { ms: 900, failed: 0, asked: 3 } }, 'dns', 'warn'],
    ['somebody downloads', { speed: { mbps: 40, loaded: 340 } }, 'busy', 'warn'],
    ['a slow line that is good enough to play', { speed: { mbps: 1.8, loaded: 40 } }, 'slow', 'warn'],
    ['good now, but the signal is at its edge', { link: { signal: 31 } }, 'wifi', 'warn'],
    ['somebody else’s recommended server is no reason to worry', { servers: [server('Survival', 30), server('Polecany', 400, 90, 0.4, false)] }, 'none', 'ok'],
    ['a server that is off is no lag', { servers: [server('Survival', 30), { ...server('Stary', null), online: false }] }, 'none', 'ok'],
  ];
  for (const [what, more, who, kind] of cases) {
    const v = said(more);
    assert.deepEqual([v.who, v.kind], [who, kind], `${what} → ${v.title}`);
  }
});

test('the judge: the sentences say who and what to do', () => {
  assert.equal(said({ link: { signal: 41, band: '2.4' }, router: way(9, 31, 0.2) }).title, 'Laguje Twoje Wi-Fi');
  assert.deepEqual(said({ link: { signal: 41, band: '2.4' }, router: way(9, 31, 0.2) }).tips, [TIPS.closer, TIPS.cable, TIPS.band5]);
  assert.ok(!said({ router: way(12, 40) }).tips.includes(TIPS.band5), 'on 5 GHz nobody is sent to 5 GHz');
  const v = said({ servers: [server('Dobry', 20), server('Hypixel', 90, 80, 0.4), server('Drugi', 130, 4)] });
  assert.deepEqual([v.title, v.server, v.grades.servers], ['Laguje serwer „Hypixel”', 'Hypixel', ['ok', 'bad', 'warn']]);
  assert.match(said({ servers: [server('Hypixel', 180.4, 3)] }).text, /180 ms/);
  assert.match(said({ computer: { cpu: 0.98, freeMb: 5000, totalMb: 16000 } }).text, /^Internet działa dobrze\. Procesor/);
  assert.match(said({ internet: { ...way(60, 45, 0.2), ok: true } }).text, /Wi-Fi i komputer są w porządku/);
  assert.equal(said({ link: { kind: 'cable', signal: null, band: null } }).text, 'Router, internet i komputer są w porządku.');
  assert.deepEqual([GRADE.router(null), GRADE.speed(null), GRADE.server({ online: false })], ['none', 'none', 'none']);
});
