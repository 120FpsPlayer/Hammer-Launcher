'use strict';

// Downloading the launcher after a Discord sign-in, and „Zaproś znajomego” – the referral programme: a friend
// downloads the launcher from your link and signs in in it → +1 day of Hammer+ for you, for every such friend. Over real
// HTTP against a local copy of the website, with fake Discord, Stripe and Mojang.
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { textOf } = require('./helpers/fakeInteraction');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { env } = require('../src/env');
const plus = require('../src/lib/plus');
const hammerplus = require('../src/features/hammerplus');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const releases = require('../src/web/releases');
const referrals = require('../src/web/referrals');
const referralsBot = require('../src/features/referrals');
const launcherApi = require('../src/web/launcher');
const { createWebServer } = require('../src/web/server');

const DAY = 86_400;
/** A Discord ID (snowflake) of an account made `days` ago. */
const madeAgo = (days) => ((BigInt(Date.now() - days * DAY * 1000) - 1_420_070_400_000n) << 22n).toString();
const person = (id, name) => ({ id, username: name.toLowerCase(), global_name: name, avatar: null });
const OWNER = person('1', 'Szef');
const REFERRER = person('200000000000000011', 'Polecajacy');
const FRIEND = person('200000000000000012', 'Kumpel');
const OLD = person('200000000000000013', 'Stary');
const YOUNG = person(madeAgo(2), 'Nowy');
const SECOND = person('200000000000000014', 'Bezplusa');
const FRIEND2 = person('200000000000000015', 'Kolega');
const FRIEND3 = person('200000000000000016', 'Trzeci');
const FRIEND4 = person('200000000000000017', 'Czwarty');
const FRIEND5 = person('200000000000000018', 'Piaty');
const FOREVER = person('200000000000000019', 'Wieczny');
const FRIEND6 = person('200000000000000020', 'Szosty');
const FRIEND7 = person('200000000000000021', 'Siodmy');
const FRIEND_HOME = '10.9.0.1';
const MC = { Steve: '8667ba71b85a4004af54457a9734eed7', Alex: '6ab4317889fd490597f60f67d9d76fd9', Notch: '069a79f444e94726a5befca90e38aaf5', Jeb: '853c80ef3c3749fdaa49938b674adae6', Dinnerbone: '61699b2ed3274a019f1e0ea8c3f06bc6', Grumm: 'e6b5c088068044df9e1b9bf11792291b', Kumpel6: 'a1b2c3d4e5f647a8b9c0d1e2f3a4b5c6', Kumpel7: 'b1b2c3d4e5f647a8b9c0d1e2f3a4b5c7' };

let fakes;
let site;
let base;
let guild;
const sids = {};

test.before(async () => {
  fakes = await startFakes();
  guild = new FakeGuild({ ownerId: OWNER.id });
  db.guild(guild.id);
  for (const u of [REFERRER, FRIEND, OLD, SECOND, FRIEND2, FRIEND3, FRIEND4, FRIEND5, FOREVER, FRIEND6, FRIEND7]) guild.addMember(u.id);
  // Mojang's answer to a Minecraft sign-in token: tok-<nick> is that account's, anything else is refused.
  launcherApi.setProfileFetch(async (url, opts) => {
    const nick = /^Bearer tok-(\w+)$/.exec(opts?.headers?.authorization ?? '')?.[1];
    const hit = nick && Object.keys(MC).find((n) => n.toLowerCase() === nick);
    return hit ? { ok: true, status: 200, json: async () => ({ id: MC[hit], name: hit }) } : { ok: false, status: 401, json: async () => ({}) };
  });
  env.plusPrivateKey = crypto.generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  hammerplus.setFetch(async (url) => {
    const nick = decodeURIComponent(String(url).split('/').pop());
    const hit = Object.keys(MC).find((n) => n.toLowerCase() === nick.toLowerCase());
    return hit ? { ok: true, status: 200, json: async () => ({ id: MC[hit], name: hit }) } : { ok: false, status: 404, json: async () => ({}) };
  });
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  site = createWebServer({
    catalog: website.catalog, info: () => ({ invite: 'https://discord.gg/hammershop' }), onPaid: website.onPaid, onLogin: website.onLogin, isMember: website.isMember, currency: () => 'eur',
    level: website.panelLevel, log: website.panelLog, plus: website.panelPlus, featuredAdmin: website.panelFeatured, referrals: website.panelReferrals,
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  sids.owner = await signIn(OWNER);
  // A published launcher to download.
  fs.mkdirSync(releases.DIR(), { recursive: true });
  fs.writeFileSync(releases.fileOf('Hammer-Launcher-Setup-2.9.0.exe'), Buffer.concat([Buffer.from('MZ'), Buffer.alloc(4000, 7)]));
  await releases.publish({ version: '2.9.0', file: 'Hammer-Launcher-Setup-2.9.0.exe' });
  webStore.setPlusPlans([{ id: 'p30', name: 'Hammer+ na 30 dni', days: 30, price: 1500 }]);
});
test.after(() => {
  launcherApi.setProfileFetch(null);
  site?.close();
  fakes?.server.close();
});

let ip = 0;
const setCookies = (res) => (res.headers.getSetCookie?.() ?? []).map((c) => c.trim());
const cookieOf = (res, name) => setCookies(res).map((c) => c.split(';')[0]).find((c) => c.startsWith(`${name}=`)) ?? '';

/** The Discord sign-in, step by step. ref: the hs_ref cookie of a personal link. → the session cookie (signIn.landed: where it ended). */
async function signIn(user, { next = null, ref = null, start = null } = {}) {
  fakes.state.user = user;
  const first = start ?? (await fetch(`${base}/api/shop/auth/start${next ? `?next=${next}` : ''}`, { redirect: 'manual' }));
  const state = new URL(first.headers.get('location')).searchParams.get('state');
  const jar = [cookieOf(first, 'hs_oauth'), cookieOf(first, 'hs_next'), ref].filter(Boolean).join('; ');
  const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: jar }, redirect: 'manual' });
  signIn.landed = back.headers.get('location');
  signIn.cookies = setCookies(back);
  return cookieOf(back, 'hs_sid');
}

async function call(method, pathname, { sid = '', body, origin = base, headers = {} } = {}) {
  const res = await fetch(base + pathname, {
    method,
    redirect: 'manual',
    headers: {
      'x-forwarded-for': `10.7.${Math.floor(++ip / 250)}.${ip % 250}`,
      ...(sid && { cookie: sid }),
      ...(origin && method !== 'GET' && { origin }),
      ...(body !== undefined && { 'content-type': 'application/json' }),
      ...headers,
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let parsed = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // a page or an empty answer
  }
  return { status: res.status, body: parsed, headers: res.headers };
}
const page = async (sid) => (await call('GET', '/api/shop/referrals', { sid })).body;
/** The launcher's POST welcome right after a Microsoft sign-in, from the address `from`. */
const welcome = (token, from) => call('POST', '/api/launcher/welcome', { origin: '', headers: { 'x-forwarded-for': from, 'user-agent': 'Hammer-Launcher/2.12.0', ...(token && { 'x-minecraft-token': token }) } });
/** Waits (up to 3 s) for what happens in the background after an answer: a reward, its DM. */
async function until(check) {
  for (let i = 0; i < 150 && !check(); i++) await new Promise((r) => setTimeout(r, 20));
  assert.ok(check(), 'it happened in time');
}
const dmsTo = (id) => guild.dms.filter((d) => d.to === id).map((d) => textOf(d.payload));

async function buyPlus(sid, nick) {
  const res = await call('POST', '/api/shop/checkout', { sid, body: { kind: 'plus', consent: true, plan: 'p30', nick, requestId: crypto.randomUUID() } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  fakes.pay(res.body.url.split('/').pop());
  const verified = await call('POST', '/api/shop/verify', { sid, body: { sessionId: res.body.url.split('/').pop() } });
  assert.equal(verified.body.paid, true);
  return res.body.order;
}

test('downloading from the website needs a Discord sign-in – the sign-in ends on the page, which starts the download', async () => {
  // Not signed in: straight to Discord (nothing counted yet).
  const out = await call('GET', '/download');
  assert.equal(out.status, 302);
  assert.match(out.headers.get('location'), /\/discord\/authorize\?/);
  assert.equal(webStore.currentRelease().downloads, 0);
  // Back from Discord: the launcher page with ?download=1 – never the file itself (the browser would stay on Discord).
  const fakeOut = { headers: out.headers };
  const sid = await signIn(OLD, { start: fakeOut });
  assert.equal(signIn.landed, '/launcher?download=1&connected=1');
  const dl = await call('GET', '/download', { sid });
  assert.deepEqual([dl.status, dl.headers.get('location')], [302, releases.downloadPath(webStore.currentRelease())]); // the installer's pinned address
  assert.equal(webStore.currentRelease().downloads, 1);
  assert.equal(webStore.referralOf(OLD.id).downloads, 1, 'counted for the account too');
  // Cancelled at Discord: back on the page, which then just says so.
  const again = await call('GET', '/download');
  const state = new URL(again.headers.get('location')).searchParams.get('state');
  const cancelled = await fetch(`${base}/api/shop/auth/callback?error=access_denied&state=${state}`, { headers: { cookie: [cookieOf(again, 'hs_oauth'), cookieOf(again, 'hs_next')].join('; ') }, redirect: 'manual' });
  assert.equal(cancelled.headers.get('location'), '/launcher?download=1&auth=cancelled');
  // The launcher's own updater never needs a session.
  assert.equal((await call('GET', '/updates/latest.yml')).status, 200);
  assert.equal((await call('GET', '/updates/Hammer-Launcher-Setup-2.9.0.exe')).status, 200);
  // Sign-in not set up on this server: nobody is locked out – the download works without it.
  const secret = env.web.clientSecret;
  env.web.clientSecret = '';
  try {
    const open = await call('GET', '/download');
    assert.deepEqual([open.status, open.headers.get('location')], [302, releases.downloadPath(webStore.currentRelease())]);
    assert.equal(webStore.currentRelease().downloads, 2);
    assert.equal((await call('GET', '/api/shop/auth/start?next=polecaj')).headers.get('location'), '/launcher/polecaj?auth=unavailable');
  } finally {
    env.web.clientSecret = secret;
  }
  // The referral page's sign-in comes back to that page.
  await signIn(OLD, { next: 'polecaj' });
  assert.equal(signIn.landed, '/launcher/polecaj?connected=1');
});

test('a personal link: stable per account, remembered for 30 days, counted only at a friend\'s very first sign-in', async () => {
  assert.deepEqual(await page(''), { signedIn: false, rewardDays: 1, rewardHammers: 20, authReady: true });
  sids.referrer = await signIn(REFERRER);
  const mine = await page(sids.referrer);
  assert.equal(mine.signedIn, true);
  const code = /\/r\/([a-z2-9]{8})$/.exec(mine.link)?.[1];
  assert.ok(code, mine.link);
  assert.equal(mine.link, `${base}/r/${code}`);
  assert.equal((await page(sids.referrer)).link, mine.link, 'always the same link');
  assert.deepEqual(mine.stats, { invited: 0, downloaded: 0, joined: 0, earned: 0, balance: 0, hammers: 0 });

  // The link: a 30-day cookie and the launcher page.
  const visit = await call('GET', `/r/${code}`);
  assert.deepEqual([visit.status, visit.headers.get('location')], [302, '/launcher?invited=1']);
  const set = setCookies(visit).find((c) => c.startsWith('hs_ref='));
  assert.match(set, new RegExp(`^hs_ref=${code}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`));
  assert.equal((await call('GET', `/r/${code.toUpperCase()}`)).headers.get('location'), '/launcher?invited=1', 'typed in capitals');
  // A link that is no one's: just the page, nothing remembered.
  const unknown = await call('GET', '/r/zzzzzzzz');
  assert.deepEqual([unknown.headers.get('location'), cookieOf(unknown, 'hs_ref')], ['/launcher', '']);
  const ref = `hs_ref=${code}`;

  // A friend's first sign-in with the link remembered → recorded, for good; the cookie is cleared.
  sids.friend = await signIn(FRIEND, { ref });
  assert.equal(webStore.referralOf(FRIEND.id).by, REFERRER.id);
  assert.ok(signIn.cookies.some((c) => /^hs_ref=; .*Max-Age=0/.test(c)), 'the cookie is cleared');
  // Somebody who signed in before cannot be claimed later.
  await signIn(OLD, { ref });
  assert.equal(webStore.referralOf(OLD.id).by, null);
  // A Discord account younger than 30 days does not count – also one of 29 days.
  await signIn(YOUNG, { ref });
  assert.equal(webStore.referralOf(YOUNG.id)?.by ?? null, null);
  assert.equal(referrals.onFirstSignIn(person(madeAgo(29), 'Prawie'), code), 'young');
  assert.equal(webStore.referralOf(YOUNG.id)?.by ?? null, null);
  // Not yourself (the rule itself – your own link only exists once you have signed in).
  assert.equal(referrals.onFirstSignIn(REFERRER, code), 'self');
  // One referrer per friend: another link later changes nothing.
  sids.second = await signIn(SECOND);
  const otherCode = /\/r\/(\w+)$/.exec((await page(sids.second)).link)[1];
  await signIn(FRIEND, { ref: `hs_ref=${otherCode}` });
  assert.equal(referrals.onFirstSignIn(FRIEND, otherCode), 'taken');
  assert.equal(webStore.referralOf(FRIEND.id).by, REFERRER.id);

  // The friend downloads the launcher → the referrer's card shows it; the address waits for the launcher sign-in.
  await call('GET', '/download', { sid: sids.friend, headers: { 'x-forwarded-for': FRIEND_HOME } });
  assert.deepEqual((await page(sids.referrer)).stats, { invited: 1, downloaded: 1, joined: 0, earned: 0, balance: 0, hammers: 0 });
  assert.equal(JSON.stringify(webStore._state().referrals).includes(FRIEND_HOME), false, 'the address itself is never stored');
});

test('the friend signs in in the launcher from where they downloaded it → +1 day on the referrer\'s running Hammer+, exactly', async () => {
  await buyPlus(sids.referrer, 'Steve');
  const before = hammerplus.runningUntil(guild.id, MC.Steve);
  assert.ok(before > Date.now() / 1000 + 29 * DAY);
  const roleOf = () => guild.roles.cache.find((r) => r.name === '💎 Hammer+');
  const dmsBefore = dmsTo(REFERRER.id).length;

  // The launcher, right after the Microsoft sign-in: the Minecraft sign-in is checked at Mojang (never stored).
  assert.equal((await welcome('', FRIEND_HOME)).status, 400, 'no Minecraft sign-in, no answer');
  assert.equal((await welcome('tok-zly', FRIEND_HOME)).status, 401, 'Mojang said no');
  const hi = await welcome('tok-alex', FRIEND_HOME);
  assert.deepEqual([hi.status, hi.body], [200, { counted: true }]);
  // The time reaches the launcher like a second purchase: a new code for the same account, ending exactly a day later.
  await until(() => hammerplus.runningUntil(guild.id, MC.Steve) !== before);
  const after = hammerplus.runningUntil(guild.id, MC.Steve);
  assert.equal(after, before + DAY, 'exactly one day more – no rounding up');
  const record = hammerplus.codes(guild.id).at(-1);
  assert.deepEqual([record.mc, record.source, record.discordId, record.by], [MC.Steve, 'referral', REFERRER.id, null]);
  await until(() => dmsTo(REFERRER.id).length > dmsBefore);
  const dm = dmsTo(REFERRER.id).slice(dmsBefore).join('\n');
  assert.match(dm, /Twój znajomy zalogował się w Hammer Launcherze – dostajesz \+1 dzień Hammer\+!/);
  assert.match(dm, /ma już doliczony 1 dzień/);
  assert.match(dm, /Zastąpi poprzedni kod/);
  const code = /HP1\.[\w-]+\.[\w-]+/.exec(dm)[0];
  assert.deepEqual([plus.verify(code).mc, plus.verify(code).exp], [MC.Steve, after]);
  assert.ok(guild.members.cache.get(REFERRER.id).roles.cache.has(roleOf().id), 'the 💎 Hammer+ role stays');
  // The card: one friend who signed in, 1 day earned, nothing to claim – and the same code again.
  const card = await page(sids.referrer);
  assert.deepEqual(card.stats, { invited: 1, downloaded: 1, joined: 1, earned: 1, balance: 0, hammers: 0 });
  assert.deepEqual([card.forever, card.rewardDays, card.rewardHammers], [false, 1, 20], 'a running Hammer+ with an end: the reward is a day');
  assert.deepEqual([card.latest.code, card.latest.nick, card.latest.until], [code, 'Steve', after * 1000]);
  assert.doesNotMatch(JSON.stringify(webStore._state()), /HP1\.|tok-alex/, 'no code and no sign-in token is stored');

  // Once per friend and once per Minecraft account: the same sign-in again, another account from that address.
  assert.deepEqual((await welcome('tok-alex', FRIEND_HOME)).body, { counted: true });
  const other = await welcome('tok-notch', FRIEND_HOME);
  assert.equal(other.body.counted, false);
  assert.match(other.body.ticket, /^[\w-]+\.[\w-]{43}$/);
  // A purchase earns nothing any more – only counted for the admin panel.
  await buyPlus(sids.friend, 'Alex');
  await new Promise((r) => setTimeout(r, 50));
  assert.equal((await page(sids.referrer)).stats.earned, 1);
  assert.equal(hammerplus.runningUntil(guild.id, MC.Steve), after);
  assert.ok(webStore.referralOf(FRIEND.id).boughtAt);
  // Every reward adds exactly one day, also hours later – the time already counted is never given back.
  await referralsBot.onLauncherSignIn(REFERRER.id, '200000000000000099', { mc: MC.Jeb, name: 'Jeb' }, Date.now() + 10 * 3600_000);
  assert.equal(hammerplus.runningUntil(guild.id, MC.Steve), after + DAY);
  // One of the referrer's own Minecraft accounts earns nothing.
  assert.equal(await referralsBot.onLauncherSignIn(REFERRER.id, '200000000000000098', { mc: MC.Steve, name: 'Steve' }), 'own');
  assert.equal(hammerplus.runningUntil(guild.id, MC.Steve), after + DAY);
  webStore.addReferralDays(REFERRER.id, -1); // (the extra day of this check is not a friend's)
});

test('another address: the launcher gets a ticket, the friend confirms on the page – the days wait as a balance and are claimed with a nick', async () => {
  const ref = `hs_ref=${/\/r\/(\w+)$/.exec((await page(sids.second)).link)[1]}`;
  sids.friend2 = await signIn(FRIEND2, { ref });
  sids.friend3 = await signIn(FRIEND3, { ref });
  await call('GET', '/download', { sid: sids.friend2, headers: { 'x-forwarded-for': '10.20.0.5' } });
  // Signed in in the launcher on another network: nothing counts yet – a ticket for the friend's „Potwierdź”.
  const hi = await welcome('tok-jeb', '10.30.0.9');
  assert.equal(hi.body.counted, false);
  const ticket = hi.body.ticket;
  assert.deepEqual(referrals.readTicket(ticket), { mc: MC.Jeb, name: 'Jeb' });
  assert.equal(referrals.readTicket(ticket, Date.now() + 8 * DAY * 1000), null, 'a week, then it is gone');
  assert.equal(referrals.readTicket(ticket.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'))), null, 'a changed ticket');
  assert.equal(referrals.readTicket(`${Buffer.from(JSON.stringify({ mc: MC.Notch, n: 'Notch', e: 9e9 })).toString('base64url')}.${ticket.split('.')[1]}`), null, 'a made-up one');

  // Signed in, from this site only, a ticket made here, a referred friend who downloaded the launcher.
  const confirm = (sid, body, origin) => call('POST', '/api/shop/referrals/confirm', { sid, body, ...(origin && { origin }) });
  assert.equal((await confirm('', { ticket })).status, 401);
  assert.equal((await confirm(sids.friend2, { ticket }, 'https://evil.example')).status, 403);
  const bad = await confirm(sids.friend2, { ticket: 'zly.bilet' });
  assert.deepEqual([bad.status, /nieprawidłowy albo wygasł/.test(bad.body.error)], [400, true]);
  const stranger = await confirm(sids.owner, { ticket });
  assert.deepEqual([stranger.status, /nie ma zaproszenia od znajomego/.test(stranger.body.error)], [409, true]);
  const notYet = await confirm(sids.friend3, { ticket });
  assert.deepEqual([notYet.status, /Najpierw pobierz Hammer Launchera/.test(notYet.body.error)], [409, true]);
  const counted = await confirm(sids.friend2, { ticket });
  assert.deepEqual([counted.status, counted.body], [200, { ok: true, nick: 'Jeb', rewardDays: 1, rewardHammers: 20 }]);
  await until(() => (webStore.referralOf(SECOND.id)?.balance ?? 0) === 1);
  const twice = await confirm(sids.friend2, { ticket });
  assert.deepEqual([twice.status, /już się liczy/.test(twice.body.error)], [409, true]);
  // The Minecraft account counted now: the friend's next launcher sign-in with it says so.
  assert.deepEqual((await welcome('tok-jeb', '10.30.0.9')).body, { counted: true });
  // A third friend who downloads later cannot use a Minecraft account that counted already.
  await call('GET', '/download', { sid: sids.friend3, headers: { 'x-forwarded-for': '10.20.0.6' } });
  const used = await confirm(sids.friend3, { ticket });
  assert.deepEqual([used.status, /To konto Minecraft już raz liczyło się/.test(used.body.error)], [409, true]);

  // SECOND has no Hammer+: the day waits as a balance.
  let card = await page(sids.second);
  assert.deepEqual(card.stats, { invited: 2, downloaded: 2, joined: 1, earned: 1, balance: 1, hammers: 0 });
  assert.equal(card.latest, null);
  await until(() => dmsTo(SECOND.id).length > 0);
  assert.match(dmsTo(SECOND.id).join('\n'), /dostajesz \+1 dzień Hammer\+![\s\S]*Masz \*\*1 dzień Hammer\+\*\* do odebrania/);

  // Claimed on the page: signed in, from this site only, a real nick (an account with Hammer+ forever: see the młotki test).
  assert.equal((await call('POST', '/api/shop/referrals/claim', { body: { nick: 'Steve' } })).status, 401);
  assert.equal((await call('POST', '/api/shop/referrals/claim', { sid: sids.second, origin: 'https://evil.example', body: { nick: 'Steve' } })).status, 403);
  const wrong = await call('POST', '/api/shop/referrals/claim', { sid: sids.second, body: { nick: 'NikogoTakiego' } });
  assert.equal(wrong.status, 400);
  assert.match(wrong.body.error, /Nie ma konta Minecraft o nicku NikogoTakiego/);
  assert.equal((await page(sids.second)).stats.balance, 1, 'nothing was taken');

  // Alex has Hammer+ (bought by the friend above): the day is added after it, in one new code – exactly a day later.
  const alexUntil = hammerplus.runningUntil(guild.id, MC.Alex);
  const claimed = await call('POST', '/api/shop/referrals/claim', { sid: sids.second, body: { nick: 'alex' } });
  assert.equal(claimed.status, 200, JSON.stringify(claimed.body));
  assert.deepEqual([claimed.body.nick, claimed.body.days, claimed.body.stats.balance], ['Alex', 1, 0]);
  const payload = plus.verify(claimed.body.code);
  assert.equal(payload.mc, MC.Alex);
  assert.equal(payload.exp, alexUntil + DAY);
  assert.equal(claimed.body.until, payload.exp * 1000);
  assert.match(dmsTo(SECOND.id).at(-1), /Odebrano 1 dzień Hammer\+[\s\S]*HP1\./);
  assert.equal(/HP1\.[\w-]+\.[\w-]+/.exec(dmsTo(SECOND.id).at(-1))[0], claimed.body.code, 'the DM and the page show one code');
  assert.ok(guild.members.cache.get(SECOND.id).roles.cache.has(guild.roles.cache.find((r) => r.name === '💎 Hammer+').id), 'the 💎 Hammer+ role');
  card = await page(sids.second);
  assert.deepEqual([card.stats.balance, card.latest.code], [0, claimed.body.code]);
  const again = await call('POST', '/api/shop/referrals/claim', { sid: sids.second, body: { nick: 'Alex' } });
  assert.equal(again.status, 409);
  // The next reward of somebody whose Hammer+ now runs on a Discord-tied account goes straight onto it.
  assert.equal(referralsBot.accountOf(guild.id, SECOND.id).mc, MC.Alex);
});

test('Hammer+ forever: +20 młotki on that account for each friend instead of a day – once per friend; claimed days become młotki', async () => {
  const shop = require('../src/web/shop');
  const now = Date.now();
  // Forever on Dinnerbone, and a newer Hammer+ with an end on Jeb – forever wins: a day would add nothing to it.
  hammerplus.grantKnown(guild.id, { mc: MC.Dinnerbone, nick: 'Dinnerbone', days: 0, discordId: FOREVER.id, now: now - 60_000 });
  hammerplus.grantKnown(guild.id, { mc: MC.Jeb, nick: 'Jeb', days: 30, discordId: FOREVER.id, now: now - 1000 });
  assert.equal(referralsBot.accountOf(guild.id, FOREVER.id).mc, MC.Jeb);
  assert.deepEqual(referralsBot.foreverOf(guild.id, FOREVER.id), { mc: MC.Dinnerbone, nick: 'Dinnerbone' });
  const jebUntil = hammerplus.runningUntil(guild.id, MC.Jeb);
  const wallet = shop.balanceOf(MC.Dinnerbone);
  const dmsBefore = dmsTo(FOREVER.id).length;

  assert.equal(await referralsBot.onLauncherSignIn(FOREVER.id, '200000000000000097', { mc: MC.Notch, name: 'Notch' }), 'hammers');
  assert.equal(shop.balanceOf(MC.Dinnerbone), wallet + 20, '+20 młotki on the forever account');
  assert.equal(hammerplus.runningUntil(guild.id, MC.Jeb), jebUntil, 'no day on the other account');
  assert.equal(hammerplus.runningUntil(guild.id, MC.Dinnerbone), 0, 'still forever');
  assert.deepEqual(webStore.referralStats(FOREVER.id), { invited: 0, downloaded: 0, joined: 0, earned: 0, balance: 0, hammers: 20 });
  await until(() => dmsTo(FOREVER.id).length > dmsBefore);
  const dm = dmsTo(FOREVER.id).slice(dmsBefore).join('\n');
  assert.match(dm, /Twój znajomy zalogował się w Hammer Launcherze – dostajesz \+20 młotków/);
  assert.match(dm, /Konto Minecraft:\*\* `Dinnerbone` · \*\*Masz teraz:\*\* 20 /);
  assert.doesNotMatch(dm, /HP1\./, 'no code – nothing changed on the Hammer+');

  // Once per friend – asked again, nothing more, no second DM; a second friend: another 20.
  assert.equal(await referralsBot.onLauncherSignIn(FOREVER.id, '200000000000000097', { mc: MC.Notch, name: 'Notch' }), 'hammers');
  assert.equal(shop.balanceOf(MC.Dinnerbone), wallet + 20);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(dmsTo(FOREVER.id).length, dmsBefore + 1);
  assert.equal(await referralsBot.onLauncherSignIn(FOREVER.id, '200000000000000096', { mc: MC.Grumm, name: 'Grumm' }), 'hammers');
  assert.equal(shop.balanceOf(MC.Dinnerbone), wallet + 40);
  // Its own forever account earns nothing.
  assert.equal(await referralsBot.onLauncherSignIn(FOREVER.id, '200000000000000095', { mc: MC.Dinnerbone, name: 'Dinnerbone' }), 'own');

  // The page knows: the card speaks of młotki.
  sids.forever = await signIn(FOREVER);
  let card = await page(sids.forever);
  assert.deepEqual([card.forever, card.rewardHammers, card.stats.hammers, card.stats.earned], [true, 20, 40, 0]);
  assert.equal((await page(sids.second)).forever, false);

  // Days waiting as a balance, claimed onto an account with Hammer+ forever: młotki instead, 20 a day.
  webStore.addReferralDays(FOREVER.id, 2, { earned: false, balance: true });
  const claimed = await call('POST', '/api/shop/referrals/claim', { sid: sids.forever, body: { nick: 'dinnerbone' } });
  assert.equal(claimed.status, 200, JSON.stringify(claimed.body));
  assert.deepEqual([claimed.body.hammers, claimed.body.balance, claimed.body.nick, claimed.body.days, claimed.body.until, claimed.body.code], [40, wallet + 80, 'Dinnerbone', 2, 0, undefined]);
  assert.deepEqual([claimed.body.stats.balance, claimed.body.stats.hammers], [0, 80]);
  assert.equal(shop.balanceOf(MC.Dinnerbone), wallet + 80);
  assert.equal(hammerplus.runningUntil(guild.id, MC.Dinnerbone), 0);
  await until(() => /Odebrano 2 dni jako 40 młotków/.test(dmsTo(FOREVER.id).at(-1)));
  const again = await call('POST', '/api/shop/referrals/claim', { sid: sids.forever, body: { nick: 'Dinnerbone' } });
  assert.equal(again.status, 409);
  card = await page(sids.forever);
  assert.deepEqual([card.stats.balance, card.stats.hammers], [0, 80]);
});

test('the admin panel: the programme\'s totals and the accounts that brought the most people', async () => {
  const overview = await call('GET', '/api/admin/referrals', { sid: sids.owner });
  assert.equal(overview.status, 200);
  assert.deepEqual([overview.body.invited, overview.body.downloaded, overview.body.joined, overview.body.bought, overview.body.earned, overview.body.balance], [3, 3, 2, 1, 2, 0]);
  assert.deepEqual(overview.body.top.map((t) => [t.name, t.invited, t.joined, t.earned]), [['Bezplusa', 2, 1, 1], ['Polecajacy', 1, 1, 1]]);
  assert.equal(overview.body.hammers, 80, 'młotki given instead of days (Hammer+ forever)');
  assert.equal((await call('GET', '/api/admin/referrals', { sid: sids.friend })).status, 403);
  // Everything survives a restart (data/web.json) – also a download still waiting for its launcher sign-in.
  webStore.flush();
  webStore.load();
  assert.equal(webStore.referralOf(FRIEND.id).by, REFERRER.id);
  assert.equal(webStore.referrerOf(webStore.referralCode(REFERRER.id)), REFERRER.id);
  assert.deepEqual(webStore.referralStats(SECOND.id), { invited: 2, downloaded: 2, joined: 1, earned: 1, balance: 0, hammers: 0 });
  assert.deepEqual((await welcome('tok-steve', '10.20.0.6')).body, { counted: true }, 'FRIEND3\'s download from before the restart');
  // Zeroing the statistics keeps what the programme works from: a friend who downloaded can still confirm.
  webStore.resetStats();
  assert.equal(webStore.hasDownloaded(FRIEND2.id), true);
  // /hammerplus list says where a reward code came from.
  assert.match(hammerplus.line(hammerplus.recent(guild.id, 5).find((r) => r.source === 'referral')), /nagroda za polecenie dla <@\d+>/);
});

test('a Discord account\'s age comes from its ID', () => {
  assert.equal(referrals.accountCreatedAt('1'), null, 'too short to be a real ID');
  assert.equal(referrals.accountCreatedAt('175928847299117063'), Date.UTC(2016, 3, 30, 11, 18, 25, 796)); // Discord's own example
  assert.ok(Math.abs(referrals.accountCreatedAt(madeAgo(3)) - (Date.now() - 3 * DAY * 1000)) < 5000);
  assert.equal(referrals.accountCreatedAt('abc'), null);
});

function playwright() {
  for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright', '/usr/local/lib/node_modules/playwright', '/usr/lib/node_modules/playwright']) {
    try {
      return require(p);
    } catch {
      // next
    }
  }
  return null;
}
const pw = playwright();

test('the real page: signed out it asks for Discord to download; signed in it downloads and shows the referral card', { skip: !pw && 'Playwright is not installed' }, async () => {
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  const shots = process.env.HS_SHOTS;
  try {
    for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
      const context = await browser.newContext({ viewport, acceptDownloads: true });
      const tab = await context.newPage();
      const problems = [];
      tab.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
      tab.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
      const w = viewport.width;
      // Signed out, coming from a friend's link.
      await tab.goto(`${base}/r/${webStore.referralCode(REFERRER.id)}`);
      await tab.locator('#invited').waitFor();
      assert.equal(new URL(tab.url()).pathname + new URL(tab.url()).search, '/launcher');
      const download = tab.locator('#download');
      await tab.waitForFunction(() => document.getElementById('download').textContent === 'Zaloguj przez Discord i pobierz');
      assert.equal(await download.getAttribute('href'), '/download');
      assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scrolling');
      if (shots) await tab.screenshot({ path: `${shots}/strona-wylogowany-${w}.png` });
      // „Zaproś znajomego” has its own page: signed out it asks for Discord.
      await tab.goto(`${base}/launcher/polecaj`);
      await tab.locator('#ref-login').waitFor();
      assert.equal(await tab.locator('#ref-in').isHidden(), true);
      assert.equal(await tab.locator('#ref-login').getAttribute('href'), '/api/shop/auth/start?next=polecaj');
      if (shots) await tab.screenshot({ path: `${shots}/polecaj-wylogowany-${w}.png` });
      // The button: Discord, then back on the start page, which downloads by itself and says so.
      await tab.goto(`${base}/launcher`);
      await tab.waitForFunction(() => document.getElementById('download').textContent === 'Zaloguj przez Discord i pobierz');
      fakes.state.user = OLD;
      const [file] = await Promise.all([tab.waitForEvent('download', { timeout: 15_000 }), download.click()]);
      assert.equal(file.suggestedFilename(), 'Hammer-Launcher-Setup-2.9.0.exe');
      await file.cancel().catch(() => null);
      await tab.locator('#download-started').waitFor();
      assert.equal(new URL(tab.url()).search, '', 'the address is clean again – a refresh does not download twice');
      assert.equal(await download.textContent(), 'Pobierz na Windows');
      if (shots) {
        await tab.evaluate(() => window.scrollTo(0, 0));
        await tab.screenshot({ path: `${shots}/pobieranie-ruszylo-${w}.png` });
      }
      // Signed in as somebody with friends, a reward code and days to claim: the card.
      webStore.addReferralDays(REFERRER.id, 7, { earned: false, balance: true });
      // (and opened from the launcher's „Potwierdź” with a ticket that does not work: the page says so, the address is clean)
      fakes.state.user = REFERRER;
      await tab.goto(`${base}/api/shop/auth/start?next=polecaj`);
      await tab.locator('#ref-in').waitFor();
      assert.equal(new URL(tab.url()).pathname + new URL(tab.url()).search, '/launcher/polecaj', 'back on the referral page, the address clean');
      assert.match(await tab.locator('#ref-link').inputValue(), new RegExp(`^${base}/r/[a-z2-9]{8}$`));
      assert.equal(await tab.locator('#ref-joined').textContent(), '1');
      assert.equal(await tab.locator('#ref-joined-l').textContent(), 'zalogowała się w launcherze');
      assert.equal(await tab.locator('#ref-invited-l').textContent(), 'osoba z Twojego linku');
      assert.equal(await tab.locator('#ref-earned-l').textContent(), 'dzień zdobyty');
      await tab.locator('#ref-claim').waitFor();
      assert.match(await tab.locator('#ref-balance').textContent(), /Masz 7 dni Hammer\+ do odebrania/);
      assert.equal(await tab.locator('#ref-result .code').count(), 1, 'the reward code is shown again');
      assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scrolling');
      if (shots) {
        await tab.waitForTimeout(300);
        await tab.screenshot({ path: `${shots}/polecaj-zalogowany-${w}.png` });
      }
      // Claimed on the page: the code right there.
      await tab.locator('#ref-nick').fill('Jeb');
      await tab.locator('#ref-claim-btn').click();
      await tab.locator('#ref-result .pill', { hasText: 'Odebrane z poleceń' }).waitFor();
      await tab.locator('#ref-claim').waitFor({ state: 'hidden' }); // the card is asked again after the claim – nothing left to claim
      assert.equal(plus.verify(await tab.locator('#ref-result .code').textContent()).mc, MC.Jeb);
      if (shots) await tab.screenshot({ path: `${shots}/polecaj-odebrane-${w}.png` });
      assert.deepEqual(problems, []);
      await context.close();
    }
    // „Potwierdź” from the launcher, opened signed out: the page asks for Discord, keeps the ticket through the sign-in
    // and confirms right after it.
    sids.friend4 = await signIn(FRIEND4, { ref: `hs_ref=${webStore.referralCode(REFERRER.id)}` });
    await call('GET', '/download', { sid: sids.friend4 });
    const ticket = referrals.makeTicket({ mc: MC.Dinnerbone, name: 'Dinnerbone' });
    const confirmTab = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    const confirmProblems = [];
    confirmTab.on('pageerror', (e) => confirmProblems.push(`pageerror: ${e.message}`));
    confirmTab.on('console', (m) => m.type() === 'error' && confirmProblems.push(`console: ${m.text()}`));
    await confirmTab.goto(`${base}/launcher/polecaj?potwierdz=${encodeURIComponent(ticket)}`);
    await confirmTab.locator('#ref-confirm', { hasText: 'Zaloguj się przez Discord' }).waitFor();
    assert.equal(new URL(confirmTab.url()).search, '', 'the ticket is not left in the address');
    fakes.state.user = FRIEND4;
    await confirmTab.locator('#ref-login').click();
    await confirmTab.locator('#ref-confirm.ok').waitFor();
    assert.match(await confirmTab.locator('#ref-confirm').textContent(), /Gotowe! Twoje logowanie w Hammer Launcherze \(konto Dinnerbone\) się liczy – znajomy, który Cię zaprosił, dostał swoją nagrodę za polecenie/);
    assert.ok(webStore.referralOf(FRIEND4.id).launcherAt, 'counted');
    if (shots) await confirmTab.screenshot({ path: `${shots}/polecaj-potwierdzone-390.png` });
    await confirmTab.reload();
    await confirmTab.locator('#ref-in').waitFor();
    assert.equal(await confirmTab.locator('#ref-confirm').isHidden(), true, 'said once – a refresh does not send it again');
    assert.deepEqual(confirmProblems, []);
    // Somebody with Hammer+ forever: the card speaks of młotki and counts them.
    for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
      const tab = await (await browser.newContext({ viewport })).newPage();
      const problems = [];
      tab.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
      tab.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
      fakes.state.user = FOREVER;
      await tab.goto(`${base}/api/shop/auth/start?next=polecaj`);
      await tab.locator('#ref-in').waitFor();
      await tab.locator('#ref-forever').waitFor();
      assert.match(await tab.locator('#ref-forever').textContent(), /Masz Hammer\+ na zawsze – za każdego znajomego dostajesz \+20 młotków/);
      assert.equal(await tab.locator('#ref-earned').textContent(), '80');
      assert.equal(await tab.locator('#ref-earned-l').textContent(), 'młotków zdobytych 🔨');
      assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scrolling');
      if (shots) {
        await tab.waitForTimeout(300);
        await tab.screenshot({ path: `${shots}/polecaj-na-zawsze-${viewport.width}.png`, fullPage: viewport.width < 600 });
      }
      assert.deepEqual(problems, []);
      await tab.context().close();
    }
    // The admin panel: Gracze → „Zaproś znajomego” – the programme in numbers.
    const panel = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
    fakes.state.user = OWNER;
    await panel.goto(`${base}/api/shop/auth/start?next=admin`);
    await panel.goto(`${base}/admin#polecenia`);
    await panel.locator('#ref-top tr', { hasText: 'Polecajacy' }).waitFor();
    assert.equal(await panel.locator('#ref-totals .stat').count(), 6);
    if (shots) {
      await panel.locator('#ref-top').scrollIntoViewIfNeeded();
      await panel.screenshot({ path: `${shots}/panel-polecenia.png` });
    }
  } finally {
    await browser.close();
  }
});

test('on its own: a referred friend\'s installer carries a download key in its name – the launcher\'s first sign-in counts from any network', async () => {
  sids.friend5 = await signIn(FRIEND5, { ref: `hs_ref=${webStore.referralCode(REFERRER.id)}` });
  const dl = await call('GET', '/download', { sid: sids.friend5, headers: { 'x-forwarded-for': '10.40.0.1' } });
  assert.equal(dl.status, 302);
  const where = dl.headers.get('location');
  const key = /\?k=([a-z0-9]{12})$/.exec(where)?.[1];
  assert.ok(key, `a download key in ${where}`);
  // The same key on every download until it counts.
  assert.equal((await call('GET', '/download', { sid: sids.friend5 })).headers.get('location'), where);
  // The installer is saved under a name with the key – and as a name for one person, no cache keeps it.
  const file = await call('GET', where);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-disposition'), `attachment; filename="Hammer-Launcher-Setup-2.9.0-hl${key}.exe"`);
  assert.equal(file.headers.get('cache-control'), 'private, no-store');
  // A made-up key, or none: the release's own name, the address Cloudflare may keep.
  for (const other of [where.replace(/\?k=.*$/, '?k=zzzzzzzzzzzz'), where.replace(/\?k=.*$/, '?k=<script>'), where.replace(/\?k=.*$/, '')]) {
    const plain = await call('GET', other);
    assert.equal(plain.headers.get('content-disposition'), 'attachment; filename="Hammer-Launcher-Setup-2.9.0.exe"', other);
    assert.match(plain.headers.get('cache-control'), /immutable/);
  }
  // Somebody nobody invited gets the plain address.
  assert.doesNotMatch((await call('GET', '/download', { sid: sids.owner })).headers.get('location'), /\?k=/);

  // The launcher sends the name of the installer it found (a second copy: „ (1)”), from a network the download never
  // came from – it counts right away, no „Potwierdź”.
  const earned = webStore.referralStats(REFERRER.id).earned;
  const hi = await call('POST', '/api/launcher/welcome', { origin: '', headers: { 'x-forwarded-for': '172.16.5.5', 'user-agent': 'Hammer-Launcher/2.13.0', 'x-minecraft-token': 'tok-grumm', 'x-hammer-download': `Hammer-Launcher-Setup-2.9.0-hl${key} (1).exe` } });
  assert.deepEqual([hi.status, hi.body], [200, { counted: true }]);
  assert.equal(webStore.referralOf(FRIEND5.id).launcherMc, MC.Grumm);
  await until(() => webStore.referralStats(REFERRER.id).earned === earned + 1);
  // Used: the key is gone – no new name, no second count with another account.
  assert.equal(webStore.friendOfDownloadKey(key), null);
  assert.doesNotMatch((await call('GET', '/download', { sid: sids.friend5 })).headers.get('location'), /\?k=/);
  const again = await call('POST', '/api/launcher/welcome', { origin: '', headers: { 'x-forwarded-for': '172.16.5.6', 'x-minecraft-token': 'tok-notch', 'x-hammer-download': key } });
  assert.equal(again.body.counted, false);
  // Reading the key: the file's name, a copy's name, the bare key – nothing else.
  assert.deepEqual(['Hammer-Launcher-Setup-1.0.1-hlabcdefabcdef.exe', 'Hammer-Launcher-Setup-1.0.1-hlabcdefabcdef (2).exe', 'ABCDEFABCDEF', 'Hammer-Launcher-Setup-1.0.1.exe', 'hl../../etc', ''].map(referrals.keyOf), ['abcdefabcdef', 'abcdefabcdef', 'abcdefabcdef', null, null, null]);
});

test('on its own, without „Potwierdź”: the Discord app beside the launcher names a referred friend who downloaded – it counts from any network', async () => {
  const ref = { ref: `hs_ref=${webStore.referralCode(REFERRER.id)}` };
  sids.friend6 = await signIn(FRIEND6, ref);
  sids.friend7 = await signIn(FRIEND7, ref);
  await call('GET', '/download', { sid: sids.friend6, headers: { 'x-forwarded-for': '10.60.0.1' } });
  const hello = (token, discord) => call('POST', '/api/launcher/welcome', { origin: '', headers: { 'x-forwarded-for': '172.16.9.9', 'user-agent': 'Hammer-Launcher/2.0.2', 'x-minecraft-token': token, ...(discord && { 'x-discord-user': discord }) } });
  const earned = webStore.referralStats(REFERRER.id).earned;
  // Another network, no installer key: a Discord account that is no referred friend, or not a Discord ID – nothing.
  for (const discord of [null, OLD.id, 'nie-id', `${FRIEND6.id}x`]) assert.equal((await hello('tok-kumpel6', discord)).body.counted, false, String(discord));
  // A referred friend who has not downloaded the launcher (signed in on the website only) – nothing either.
  assert.equal((await hello('tok-kumpel7', FRIEND7.id)).body.counted, false);
  assert.equal(referrals.discordFriend(FRIEND7.id), null);
  // The friend's own Discord app: it counts at once, for that Minecraft account.
  assert.equal(referrals.discordFriend(FRIEND6.id), FRIEND6.id);
  const hi = await hello('tok-kumpel6', FRIEND6.id);
  assert.deepEqual([hi.status, hi.body], [200, { counted: true }]);
  assert.equal(webStore.referralOf(FRIEND6.id).launcherMc, MC.Kumpel6);
  await until(() => webStore.referralStats(REFERRER.id).earned === earned + 1);
  // Once per friend: the same Discord app with another Minecraft account earns nothing more.
  assert.equal(referrals.discordFriend(FRIEND6.id), null);
  assert.equal((await hello('tok-kumpel7', FRIEND6.id)).body.counted, false);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(webStore.referralStats(REFERRER.id).earned, earned + 1);

  // Hammer+ on trial („Prezent na start”): the sign-in said whose Discord it is, so the 💎 role comes with the present – with
  // Discord closed by then, without a click, without a linked profile (the owner, 31 December).
  const drops = require('../src/web/drops');
  const roleOf = () => guild.roles.cache.find((r) => r.name === '💎 Hammer+');
  const has = () => Boolean(roleOf() && guild.members.cache.get(FRIEND7.id)?.roles.cache.has(roleOf().id));
  if (!guild.members.cache.has(FRIEND7.id)) guild.addMember(FRIEND7.id);
  assert.equal(hammerplus.runningUntil(guild.id, MC.Kumpel7), null);
  assert.equal(has(), false);
  drops.setWelcome({ on: true, parts: [{ type: 'plus', days: 3 }] }, { by: 'test' });
  try {
    await hello('tok-kumpel7', FRIEND7.id);
    const items = await call('GET', '/api/launcher/items', { origin: '', headers: { 'x-forwarded-for': '172.16.9.9', 'user-agent': 'Hammer-Launcher/2.1.1', 'x-minecraft-token': 'tok-kumpel7' } });
    assert.equal(items.status, 200);
    assert.ok(hammerplus.runningUntil(guild.id, MC.Kumpel7) > 0, 'three days of Hammer+');
    await until(has);
  } finally {
    drops.setWelcome({ on: false }, { by: 'test' });
  }
});
