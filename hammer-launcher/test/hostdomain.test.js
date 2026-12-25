'use strict';

/* „Mój serwer” under its own name (src/main/hostdomain.js): when the website is asked, what is shown to friends and when
   – with a website, a DNS and a clock of the test's own. The website's part: hammershop-bot/test/serveraddress.test.js. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHostDomain, FIRST_LOOK_MS, TOUCH_MS } = require('../src/main/hostdomain');
const { clean } = require('../src/renderer/js/domainname');

const PLAYIT = 'happy-otter.tun.ply.gg';
const S = '_minecraft._tcp.';
const code = (c) => Object.assign(new Error(c), { code: c });

/** servers: { id: { name, domain? } }; site: what the website does; dns: name → [{ name, port }]. */
function setup({ servers = { wafelek: { name: 'Wafelek' } }, site = {}, dns = {}, fetchFn } = {}) {
  const w = {
    servers, dns: { [`${S}${PLAYIT}`]: [{ name: PLAYIT, port: 41234 }], ...dns }, asked: [], waits: [], changes: [], looked: [], time: 0, broken: null,
    site: { domain: 'hammerclient.com', max: 24, off: false, away: false, refuse: null, given: new Map(), ...site },
  };
  let sleeping = [];
  w.domains = createHostDomain({
    about: async () => {
      if (w.site.off || w.site.away) throw Object.assign(new Error('no'), { status: w.site.off ? 404 : 0 });
      return { domain: w.site.domain, max: w.site.max };
    },
    ask: async (method, body) => {
      w.asked.push([method, body]);
      if (w.site.away) throw Object.assign(new Error('away'), { code: 'offline', status: 0 });
      if (w.site.refuse) throw Object.assign(new Error(w.site.refuse[1]), { status: w.site.refuse[0] });
      if (method === 'DELETE') return w.site.given.delete(body.name), { ok: true };
      let name = clean(body.name);
      if (w.site.taken?.includes(name)) {
        if (!body.auto) throw Object.assign(new Error(`Adres ${name}.hammerclient.com jest już zajęty – wolny jest np. ${name}2.`), { status: 409 });
        name = `${name}2`;
      }
      if (body.drop) w.site.given.delete(body.drop);
      const fresh = w.site.given.get(name) !== body.target;
      w.site.given.set(name, body.target);
      return { name, address: `${name}.${w.site.domain}`, fresh };
    },
    server: (id) => {
      if (!w.servers[id]) throw new Error('gone');
      return { ...w.servers[id], id };
    },
    others: (id) => Object.entries(w.servers).filter(([x]) => x !== id).map(([x, s]) => ({ ...s, id: x })),
    save: (id, domain) => (w.servers[id].domain = domain),
    changed: (id) => w.changes.push(id),
    resolveSrv: async (host) => {
      w.looked.push(host);
      if (w.broken) throw code(w.broken);
      if (!w.dns[host]) throw code('ENOTFOUND');
      return w.dns[host];
    },
    fetchFn: fetchFn ?? (async () => Promise.reject(new Error('no net'))),
    now: () => w.time,
    sleep: (ms) => (w.waits.push(ms), new Promise((resolve) => sleeping.push({ at: w.time + ms, resolve }))),
  });
  w.settle = async () => {
    for (let i = 0; i < 40; i += 1) await new Promise((r) => setImmediate(r));
  };
  w.pass = async (ms) => {
    const end = w.time + ms;
    for (;;) {
      await w.settle();
      const next = sleeping.filter((s) => s.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      sleeping = sleeping.filter((s) => s !== next);
      w.time = Math.max(w.time, next.at);
      next.resolve();
    }
    w.time = end;
    await w.settle();
  };
  /** The record of a name appears in DNS. */
  w.appears = (name, target = PLAYIT) => (w.dns[`${S}${name}.hammerclient.com`] = w.dns[`${S}${target}`] ?? [{ name: target, port: 25565 }]);
  w.view = (id = 'wafelek', target = PLAYIT) => w.domains.view({ ...w.servers[id], id }, target);
  return w;
}

test('the name of a server as an address', () => {
  assert.deepEqual(['Wafelek', 'Serwer Kuby', 'Żółty Smok!', "Steve's world", '☠'].map(clean), ['wafelek', 'serwer-kuby', 'zolty-smok', 'steves-world', '']);
});

test('the first start: the name is taken, looked up only after a while, and shown when DNS leads to playit.gg', async () => {
  const w = setup();
  w.domains.follow('wafelek', PLAYIT);
  await w.settle();
  assert.deepEqual(w.asked, [['PUT', { name: 'wafelek', target: PLAYIT, auto: true }]]);
  assert.deepEqual(w.view(), { name: 'wafelek', address: 'wafelek.hammerclient.com', ready: false, waiting: true });
  await w.pass(FIRST_LOOK_MS - 1);
  assert.deepEqual(w.looked, [], 'an early question would be remembered as „no such name”');
  await w.pass(6000);
  assert.equal(w.view().ready, false, 'not in DNS yet: friends keep the playit.gg address');
  w.appears('wafelek');
  await w.pass(11_000);
  assert.deepEqual(w.view(), { name: 'wafelek', address: 'wafelek.hammerclient.com', ready: true, waiting: false });
  assert.ok(w.changes.length >= 2);
  // said again every twelve hours, nothing else happens
  await w.pass(TOUCH_MS);
  assert.equal(w.asked.length, 2);
  // the next day: at once
  w.domains.follow(null, null);
  assert.equal(w.view().ready, true, 'while it is off the page shows it too');
  w.domains.follow('wafelek', PLAYIT);
  await w.settle();
  assert.deepEqual([w.asked.length, w.view().ready], [3, true]);
});

test('a taken name becomes one like it; two servers of one computer never share a name', async () => {
  const w = setup({ servers: { a: { name: 'Wafelek' }, b: { name: 'Wafelek!' } }, site: { taken: ['wafelek'] } });
  w.domains.follow('a', PLAYIT);
  await w.settle();
  assert.equal(w.servers.a.domain.name, 'wafelek2');
  w.servers.a.domain.name = 'wafelek';
  w.domains.follow('b', PLAYIT);
  await w.settle();
  assert.equal(w.asked.at(-1)[1].name, 'wafelek2');
});

test('playit.gg gave another address: the name counts again only when it leads to the new one', async () => {
  const w = setup({ servers: { wafelek: { name: 'Wafelek', domain: { name: 'wafelek', address: 'wafelek.hammerclient.com', target: 'old.tun.ply.gg', ok: true } } } });
  w.appears('wafelek', 'old.tun.ply.gg');
  assert.equal(w.view().ready, false);
  w.domains.follow('wafelek', PLAYIT);
  await w.pass(FIRST_LOOK_MS + 30_000);
  assert.equal(w.view().ready, false, 'DNS still remembers the old one');
  w.appears('wafelek');
  await w.pass(60_000);
  assert.equal(w.view().ready, true);
});

test('the website: away – what worked stays; switched off or refused – the playit.gg address again, and later once more', async () => {
  const has = () => ({ wafelek: { name: 'Wafelek', domain: { name: 'wafelek', address: 'wafelek.hammerclient.com', target: PLAYIT, ok: true } } });
  let w = setup({ servers: has(), site: { away: true } });
  w.domains.follow('wafelek', PLAYIT);
  await w.pass(20 * 60_000);
  assert.deepEqual([w.asked.length, w.view().ready], [0, true]);

  w = setup({ servers: has(), site: { off: true } });
  w.domains.follow('wafelek', PLAYIT);
  await w.settle();
  assert.equal(w.view().ready, false);
  assert.equal(await w.domains.site(), null);
  w.site.off = false;
  w.appears('wafelek');
  await w.pass(3 * 60_000);
  assert.equal(w.view().ready, true, 'switched on while the server runs');

  w = setup({ servers: has(), site: { refuse: [403, 'Twoje konto nie może mieć własnego adresu serwera.'] } });
  w.domains.follow('wafelek', PLAYIT);
  await w.settle();
  assert.equal(w.view().ready, false);
  w = setup({ servers: has(), site: { refuse: [409, 'later'] } });
  w.domains.follow('wafelek', PLAYIT);
  await w.settle();
  assert.equal(w.view().ready, true, '„not now” takes nothing away');
});

test('another name typed by the player: refusals in the website\'s words, the old name goes back', async () => {
  const w = setup({ servers: { wafelek: { name: 'Wafelek', domain: { name: 'wafelek', address: 'wafelek.hammerclient.com', target: PLAYIT, ok: true } }, dom: { name: 'Dom', domain: { name: 'dom' } } }, site: { taken: ['ekipa'] } });
  w.site.given.set('wafelek', PLAYIT);
  await assert.rejects(w.domains.choose('wafelek', 'ab', PLAYIT), /co najmniej 3 znaki/);
  await assert.rejects(w.domains.choose('wafelek', 'Dom', PLAYIT), /ma już Twój serwer „Dom”/);
  await assert.rejects(w.domains.choose('wafelek', 'Ekipa', PLAYIT), /jest już zajęty – wolny jest np\. ekipa2/);
  assert.equal(w.view().ready, true, 'a refusal changes nothing');
  await w.domains.choose('wafelek', 'Nasz Świat', PLAYIT);
  assert.deepEqual(w.asked.at(-1), ['PUT', { name: 'nasz-swiat', target: PLAYIT, drop: 'wafelek' }]);
  assert.deepEqual([...w.site.given.keys()], ['nasz-swiat']);
  assert.deepEqual([w.view().address, w.view().ready, w.view().waiting], ['nasz-swiat.hammerclient.com', false, true]);
  w.appears('nasz-swiat');
  await w.pass(FIRST_LOOK_MS);
  assert.equal(w.view().ready, true);
  // before the first address from playit.gg it is only remembered – and asked for at the first start
  await w.domains.choose('dom', 'Domek', null);
  assert.deepEqual([w.servers.dom.domain, w.asked.length], [{ name: 'domek' }, 2]);
  w.domains.follow('dom', PLAYIT);
  await w.settle();
  assert.equal(w.asked.at(-1)[1].name, 'domek');
});

test('a deleted server gives its name back; DNS that does not work here is asked over https', async () => {
  const w = setup({ fetchFn: async (url) => ({ json: async () => ({ Answer: [{ type: 5, data: 'x' }, ...(/wafelek|otter/.test(url) ? [{ type: 33, data: `0 5 41234 ${PLAYIT}.` }] : [])] }) }) });
  w.broken = 'ECONNREFUSED';
  w.domains.follow('wafelek', PLAYIT);
  await w.pass(FIRST_LOOK_MS);
  assert.equal(w.view().ready, true);
  const { domain } = w.servers.wafelek;
  w.domains.follow(null, null);
  delete w.servers.wafelek;
  await w.domains.release(domain, []);
  assert.deepEqual(w.asked.at(-1), ['DELETE', { name: 'wafelek' }]);
  await w.domains.release({ name: 'x' }, []);
  assert.equal(w.asked.length, 2, 'a name never given has nothing to give back');
});

test('an answer that is not an address is not shown', async () => {
  const w = setup();
  w.site.domain = 'hammerclient.com/<script>';
  assert.equal(await w.domains.site(), null);
});
