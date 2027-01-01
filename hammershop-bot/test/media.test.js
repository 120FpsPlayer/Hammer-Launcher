'use strict';

// 🎬 Media (the owner, 20 December: „media dostaje hammer+ i 1000 młotków miesięcznie … musi najmniej 2-3 video wysłać
// … z hashtagiem #hammerclient i tagiem @hammerlauncherclient”, then „liczą się tylko filmy, które ktoś z zespołu
// zatwierdzi … w panelu admin muszę wpisać jego dane, nicki z youtube i tiktoka, żeby linki były weryfikowane”): the role,
// #🎬 zostań-media and #📹 filmy-media, the 🎬 Media ticket, creators' accounts in the panel, every film waiting for the
// team (a card with „Zatwierdź” / „Odrzuć” on #📋 logi-serwera, the same in /admin → „Media”), only approved films
// counted per Polish month, and from the 1st at 12:00 one gift code by DM (1000 młotków + Hammer+ 31 days) for each Media
// member with 7 approved films (2–3 a week) – a reminder for the rest. Fake Discord.
process.env.HS_TEST_PROFILE = 'launcher';

const { db } = require('./helpers/setup');

const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeGuild, FakeMessage } = require('./helpers/fakeDiscord');
const { createInteraction } = require('./helpers/fakeInteraction');
const { buildServer } = require('../src/builder/executor');
const store = require('../src/web/store');
const config = require('../src/lib/config');
const hooks = require('../src/lib/hooks');
const gifts = require('../src/web/giftcodes');
const media = require('../src/features/media');
const mediaadmin = require('../src/web/mediaadmin');
const website = require('../src/features/website');

const at = (iso) => Date.parse(iso);
let guild;
const ch = (key) => guild.channels.cache.get(db.channelId(guild.id, key));
const textOf = (msg) => JSON.stringify(msg.body ?? msg);
const films = () => Object.values(db.guild(guild.id).media.films);
const filmOf = (link) => films().find((f) => f.link === link && f.status !== 'gone') ?? films().find((f) => f.link === link);
const cardOf = (film) => ch('serverLogs').messageList.find((m) => m.id === film.logMessageId);

function post(authorId, content, when = at('2026-11-10T12:00:00Z')) {
  const m = new FakeMessage(ch('mediaVideos'), { content }, authorId);
  m.member = guild.members.cache.get(authorId) ?? null;
  m.createdTimestamp = when;
  m.reactions = { cache: new Map() };
  m.react = async (e) => {
    m.reactions.cache.set(e, { users: { remove: async () => m.reactions.cache.delete(e) } });
  };
  ch('mediaVideos').messageList.push(m);
  return m;
}
const marks = (m) => [...m.reactions.cache.keys()];

test.before(async () => {
  // (a fixed day: what a season, a month or a year changes must not depend on when the tests run)
  test.mock.timers.enable({ apis: ['Date'], now: at('2026-12-10T12:00:00Z') });
  store.load();
  guild = new FakeGuild({ ownerId: '1' });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  website._setClient(guild.client);
  const role = db.roleId(guild.id, 'media');
  guild.addMember('200000000000000201', [role]);
  guild.addMember('200000000000000202', [role]);
  guild.addMember('200000000000000203', [role]);
  guild.addMember('200000000000000204', []);
  guild.addMember('200000000000000205', []); // joins through the panel
  guild.addMember('200000000000000299', [db.roleId(guild.id, 'support')]); // the team
  guild.closedDms.add('200000000000000203');
});

const A = '200000000000000201';
const B = '200000000000000202';
const C = '200000000000000203';
const STRANGER = '200000000000000204';
const NEW = '200000000000000205';
const TEAM = '200000000000000299';

test('the role, both channels with their cards, and the ticket type', () => {
  const role = guild.roles.cache.get(db.roleId(guild.id, 'media'));
  assert.ok(role, 'one role for films and streams');
  assert.equal(role.name, '🎬 Streamer / Media');
  assert.equal(guild.roles.cache.some((r) => /^🎥 Streamer$|^🎬 Media$/.test(r.name)), false);
  assert.ok(ch('media') && ch('mediaVideos'), 'both channels exist');
  const [info, streams] = ch('media').messageList.map(textOf).filter((t) => /Streamer \/ Media|Streamujesz\?/.test(t));
  for (const words of ['1000 młotków', 'Hammer+ na 31 dni', '#hammerclient', '@hammerlauncherclient', '2–3 filmy albo streamy tygodniowo', 'Streamy liczą się tak samo jak filmy', 'Mam kod', 'ticket **🎬 Streamer / Media**', '**zatwierdzi zespół**', '**zatwierdzone**']) assert.ok(info.includes(words), words);
  const videos = textOf(ch('mediaVideos').messageList.at(-1));
  assert.match(videos, /Filmy i streamy naszych twórców/);
  assert.match(streams, /na żywo/);
  for (const mark of ['⏳', '✅', '❌', '🔁']) assert.ok(videos.includes(mark), mark);
  for (const card of [info, videos]) assert.equal(/min\. 7|7 film|siedem/.test(card), false, 'only „2–3 … tygodniowo”');
  const type = config.ticketTypes.find((t) => t.id === 'media');
  assert.ok(type && type.questions.length <= 5, 'the ticket');
  assert.equal(type.label, 'Streamer / Media');
  for (const q of type.questions) assert.ok(q.label.length <= 45 && (q.placeholder ?? '').length <= 100, q.label); // (Discord's limits of a form)
  assert.ok(gifts.KINDS.includes('media'));
});

test('film links: one way of writing, only video platforms; the account a link names', () => {
  assert.equal(media.normalize('https://www.tiktok.com/@nick/video/123?is_from_webapp=1'), 'tiktok.com/@nick/video/123');
  assert.equal(media.normalize('https://youtube.com/watch?v=abc&t=3'), 'youtube.com/watch?v=abc');
  assert.equal(media.normalize('https://youtu.be/abc.'), 'youtu.be/abc');
  assert.equal(media.normalize('https://www.tiktok.com/'), null, 'a bare platform address is no film');
  assert.equal(media.normalize('https://example.com/video/1'), null);
  assert.deepEqual(media.linksOf('a https://tiktok.com/@a/video/1 b https://www.tiktok.com/@a/video/1/ c https://instagram.com/reel/X'), ['tiktok.com/@a/video/1', 'instagram.com/reel/X']);

  assert.equal(media.normalize('https://www.facebook.com/watch/?v=77&ref=x'), 'facebook.com/watch?v=77', 'two Facebook films are two');
  assert.equal(media.normalize('https://www.facebook.com/watch/'), null);

  // a link to one's own profile is welcome on the channel, only no film: nothing waits for the team
  for (const url of ['https://www.tiktok.com/@nick', 'https://tiktok.com/@nick?lang=pl', 'https://youtube.com/@nick', 'https://www.youtube.com/@nick/videos', 'https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv', 'https://instagram.com/nick/', 'https://x.com/nick', 'https://www.facebook.com/nick', 'https://www.facebook.com/profile.php?id=1']) {
    assert.deepEqual(media.linksOf(url), [], url);
  }
  for (const url of ['https://vm.tiktok.com/ZMabc/', 'https://www.tiktok.com/@nick/live', 'https://www.youtube.com/@nick/live', 'https://www.youtube.com/@nick/shorts/x', 'https://youtube.com/shorts/x', 'https://twitch.tv/nick', 'https://kick.com/nick', 'https://www.instagram.com/reel/C1/', 'https://www.instagram.com/nick/live/', 'https://x.com/nick/status/1', 'https://www.facebook.com/reel/1', 'https://fb.watch/abc/']) {
    assert.equal(media.linksOf(url).length, 1, url);
  }

  const acc = (url) => media.accountOf(media.normalize(url));
  assert.deepEqual(acc('https://www.tiktok.com/@Nick.One/video/1'), { platform: 'tiktok', nick: 'nick.one' });
  assert.deepEqual(acc('https://vm.tiktok.com/ZMabc/'), { platform: 'tiktok', nick: null }, 'a short link names nobody');
  assert.deepEqual(acc('https://www.youtube.com/@Kanal/shorts/x'), { platform: 'youtube', nick: 'kanal' });
  assert.deepEqual(acc('https://youtube.com/shorts/x'), { platform: 'youtube', nick: null });
  assert.deepEqual(acc('https://youtu.be/x'), { platform: 'youtube', nick: null });
  assert.deepEqual(acc('https://www.instagram.com/reel/C1/'), { platform: 'instagram', nick: null });
  assert.deepEqual(acc('https://www.instagram.com/nick_ig/reel/C1/'), { platform: 'instagram', nick: 'nick_ig' });
  assert.deepEqual(acc('https://x.com/NickX/status/1'), { platform: 'x', nick: 'nickx' });
  assert.deepEqual(acc('https://twitter.com/i/status/1'), { platform: 'x', nick: null });
  assert.deepEqual(acc('https://www.twitch.tv/strim/clip/Slug'), { platform: 'twitch', nick: 'strim' });
  assert.deepEqual(acc('https://twitch.tv/videos/2'), { platform: 'twitch', nick: null });
  assert.deepEqual(acc('https://kick.com/kicker/videos/1'), { platform: 'kick', nick: 'kicker' });
  assert.deepEqual(acc('https://www.facebook.com/fbnick/videos/123'), { platform: 'facebook', nick: 'fbnick' });
  assert.deepEqual(acc('https://www.facebook.com/reel/123'), { platform: 'facebook', nick: null });

  assert.equal(media.cleanNick('@Nick'), 'nick');
  assert.equal(media.cleanNick('https://www.tiktok.com/@nick?lang=pl'), 'nick');
  assert.equal(media.cleanNick('youtube.com/@Kanal'), 'kanal');
  assert.equal(media.cleanNick('https://www.youtube.com/c/Kanal'), 'kanal');
  assert.equal(media.cleanNick('dwa słowa'), null);
});

test('creators in the panel: Discord account, Minecraft nick and at least one account; the role follows', async () => {
  assert.throws(() => media.saveCreator(guild.id, { discord: 'nick', accounts: { tiktok: 'a' } }), /konto Discord/);
  assert.throws(() => media.saveCreator(guild.id, { discord: A, accounts: {} }), /przynajmniej jedno konto/);
  assert.throws(() => media.saveCreator(guild.id, { discord: A, mc: 'a b', accounts: { tiktok: 'a' } }), /Nick Minecraft/);
  assert.throws(() => media.saveCreator(guild.id, { discord: A, accounts: { tiktok: 'dwa słowa' } }), /Konto TikTok/);

  const saved = await website.panelMedia.save({ discord: A, mc: 'GraczA', accounts: { tiktok: 'https://www.tiktok.com/@kanalA', youtube: '@KanalA' }, note: 'z ticketu' }, TEAM);
  assert.equal(saved.added, true);
  assert.equal(saved.role, 'had', 'already had the role');
  assert.deepEqual(media.creatorOf(guild.id, A).accounts, { tiktok: 'kanala', youtube: 'kanala' });
  await website.panelMedia.save({ discord: C, accounts: { kick: 'ccc' } }, TEAM);

  // a new creator gets the role from the panel – and loses it on removal
  const roleId = db.roleId(guild.id, 'media');
  const fresh = await website.panelMedia.save({ discord: NEW, accounts: { x: '@nowy' } }, TEAM);
  assert.equal(fresh.role, 'given');
  assert.ok(guild.members.cache.get(NEW).roles.cache.has(roleId));
  const gone = await website.panelMedia.remove(NEW, { role: true });
  assert.equal(gone.role, 'taken');
  assert.equal(guild.members.cache.get(NEW).roles.cache.has(roleId), false);
  assert.equal(media.creatorOf(guild.id, NEW), null);
});

test('a post waits for the team: ⏳, a card on #logi-serwera with the account check; nothing counts yet', async () => {
  const first = post(A, 'Mój film https://www.tiktok.com/@kanalA/video/1');
  assert.deepEqual(await media.onMessage(first), ['tiktok.com/@kanalA/video/1']);
  assert.deepEqual(marks(first), ['⏳']);
  const film = filmOf('tiktok.com/@kanalA/video/1');
  assert.equal(film.status, 'pending');
  const card = textOf(cardOf(film));
  assert.match(card, /## 🎬 Film do sprawdzenia/);
  assert.match(card, /zgadza się z panelem – TikTok \*\*@kanala\*\*/);
  assert.match(card, new RegExp(`media:ok:${film.id}`));
  assert.match(card, new RegExp(`media:no:${film.id}`));
  assert.match(card, /Otwórz film/);
  assert.equal(media.countOf(guild.id, '2026-11', A), 0, 'only approved films count');

  // someone else's account, a link without a nick, a creator not in the panel
  await media.onMessage(post(A, 'https://www.tiktok.com/@ktos_inny/video/2 https://youtube.com/shorts/abc'));
  assert.match(textOf(cardOf(filmOf('tiktok.com/@ktos_inny/video/2'))), /W linku jest \*\*@ktos_inny\*\*, a w panelu TikTok \*\*@kanala\*\*/);
  assert.match(textOf(cardOf(filmOf('youtube.com/shorts/abc'))), /nie widać konta – otwórz film i sprawdź, czy to YouTube \*\*@kanala\*\*/);
  await media.onMessage(post(B, 'https://youtu.be/one'));
  assert.match(textOf(cardOf(filmOf('youtu.be/one'))), /Tego twórcy nie ma w panelu/);
  await media.onMessage(post(A, 'https://www.instagram.com/reel/AbC/'));
  assert.match(textOf(cardOf(filmOf('instagram.com/reel/AbC'))), /W panelu nie ma jego konta Instagram/);

  // the same film again (by anyone) → 🔁 and nothing new; no role or no link → nothing
  const again = post(B, 'https://www.tiktok.com/@kanalA/video/1');
  assert.deepEqual(await media.onMessage(again), []);
  assert.deepEqual(marks(again), ['🔁']);
  assert.deepEqual(await media.onMessage(post(STRANGER, 'https://tiktok.com/@b/video/9')), [], 'no Media role');
  assert.deepEqual(await media.onMessage(post(B, 'bez linku')), []);
  assert.equal(films().length, 5);
});

test('„Zatwierdź” / „Odrzuć” on Discord: only the team; the card, the reaction and the count follow', async () => {
  const film = filmOf('tiktok.com/@kanalA/video/1');
  const logs = ch('serverLogs');
  const route = hooks.routeFor('media');
  const outsider = createInteraction({ guild, member: guild.members.cache.get(B), kind: 'button', customId: `media:ok:${film.id}`, channel: logs, message: cardOf(film) });
  await assert.rejects(route.button(outsider, 'ok', [film.id]), /tylko zespół/);
  assert.equal(film.status, 'pending');

  const ok = createInteraction({ guild, member: guild.members.cache.get(TEAM), kind: 'button', customId: `media:ok:${film.id}`, channel: logs, message: cardOf(film) });
  await route.button(ok, 'ok', [film.id]);
  assert.equal(film.status, 'ok');
  assert.equal(film.by, TEAM);
  const drawn = JSON.stringify(ok.state.updates.at(-1));
  assert.match(drawn, /Film zatwierdzony/);
  assert.match(drawn, /Jednak odrzuć/);
  assert.equal(drawn.includes(`media:ok:${film.id}`), false);
  assert.equal(media.countOf(guild.id, '2026-11', A), 1);
  const original = ch('mediaVideos').messageList.find((m) => m.id === film.messageId);
  assert.deepEqual(marks(original), ['✅'], '⏳ → ✅ under the post');

  const wrong = filmOf('tiktok.com/@ktos_inny/video/2');
  const no = createInteraction({ guild, member: guild.members.cache.get(TEAM), kind: 'button', customId: `media:no:${wrong.id}`, channel: logs, message: cardOf(wrong) });
  await route.button(no, 'no', [wrong.id]);
  assert.equal(wrong.status, 'no');
  assert.match(JSON.stringify(no.state.updates.at(-1)), /Jednak zatwierdź/);
  // the same post still has a film waiting (the Short) → ⏳ stays
  assert.deepEqual(marks(ch('mediaVideos').messageList.find((m) => m.id === wrong.messageId)), ['⏳']);
  assert.equal(media.countOf(guild.id, '2026-11', A), 1);
});

test('/admin → „Media”: the overview, approve in the panel (the card follows), a deleted post', async () => {
  const sent = [];
  const h = {
    media: website.panelMedia,
    send: (res, status, body) => sent.push({ status, body }),
    limited: () => false,
    jsonBody: async (req) => req.body,
  };
  const call = (method, arg, body, query = '') => mediaadmin.handle({ body }, {}, new URL(`http://x/api/admin/media${arg ? `/${arg}` : ''}${query}`), h, { head: 'media', arg, method, log: async () => null, user: { id: TEAM } }).then(() => sent.at(-1));

  const view = (await call('GET', null)).body;
  assert.equal(view.connected, true);
  assert.equal(view.min, 7);
  assert.equal(view.platforms.length, 7);
  assert.ok(view.pending.length >= 3);
  const a = view.creators.find((c) => c.id === A);
  assert.equal(a.registered, true);
  assert.equal(a.hasRole, true);
  assert.equal(a.mc, 'GraczA');
  assert.equal((await media.overview(guild, { now: at('2026-12-10T12:00:00Z') })).creators.find((c) => c.id === A).previous.ok, 1, 'November is the month before (the panel shows this month and the one before)');
  assert.deepEqual(media.tally(guild.id, '2026-11', A), { ok: 1, pending: 2, no: 1 });
  assert.deepEqual((await media.overview(guild, { now: at('2026-11-20T12:00:00Z') })).creators.find((c) => c.id === A).month, { ok: 1, pending: 2, no: 1 });
  const b = view.creators.find((c) => c.id === B);
  assert.equal(b.registered, false, 'a role holder without accounts is listed too');
  const short = view.pending.find((f) => f.link === 'youtube.com/shorts/abc');
  assert.equal(short.match.result, 'unknown');
  assert.equal(short.platformName, 'YouTube');
  assert.equal(short.match.text.includes('**'), false, 'plain text for the panel');

  const film = filmOf('youtube.com/shorts/abc');
  const card = cardOf(film);
  const edits = card.edits ?? 0;
  const answer = (await call('POST', `films/${film.id}`, { status: 'ok' })).body;
  assert.equal(answer.film.status, 'ok');
  assert.equal(film.by, TEAM);
  assert.equal(card.edits, edits + 1, 'the card on #logi-serwera is drawn again');
  assert.match(textOf(card), /Film zatwierdzony/);
  assert.equal(media.countOf(guild.id, '2026-11', A), 2);
  await assert.rejects(call('POST', `films/${film.id}`, { status: 'maybe' }), /Nieznana decyzja/);
  await assert.rejects(call('POST', 'films/ffffffffff', { status: 'ok' }), /nie ma na liście/);

  // members for the picker, and a creator saved through the route
  assert.ok((await call('GET', 'members', null, '?q=user')).body.members);
  const saved = (await call('POST', 'creators', { discord: B, accounts: { youtube: '@kanalB' } })).body;
  assert.equal(saved.added, true);
  assert.equal(saved.creators.find((c) => c.id === B).registered, true);

  // a deleted post stops counting, its card says so and the buttons are gone
  const post1 = ch('mediaVideos').messageList.find((m) => m.id === filmOf('youtu.be/one').messageId);
  assert.equal(await media.onDelete(post1), 1);
  const gone = filmOf('youtu.be/one');
  assert.equal(gone.status, 'gone');
  assert.match(textOf(cardOf(gone)), /usunięty z kanału/);
  assert.equal(textOf(cardOf(gone)).includes('media:ok:'), false);
  await assert.rejects(media.decide(guild, gone.id, 'ok'), /usunięto/);
  // … and the same film may be posted again
  assert.deepEqual(await media.onMessage(post(B, 'https://youtu.be/one')), ['youtu.be/one']);
});

test('the 1st at 12:00 Polish time pays the month before – after the team checked every film; approved films only', async () => {
  assert.equal(media.dueMonth(at('2026-12-01T10:59:00Z')), null, 'not before 12:00 on the 1st');
  assert.equal(media.dueMonth(at('2026-12-01T11:00:00Z')), '2026-11');
  assert.equal(media.dueMonth(at('2026-12-14T09:00:00Z')), '2026-11', 'a bot down on the 1st catches up');
  assert.equal(media.dueMonth(at('2027-01-01T11:30:00Z')), '2026-12');

  // A: 7 approved films (2–3 a week) → a code; C (closed DMs): 7 approved → the code waits for the team; B: 1 → a reminder
  const approve = (link) => media.decide(guild, filmOf(link).id, 'ok', { by: TEAM });
  for (let i = 1; i <= 5; i += 1) {
    await media.onMessage(post(A, `https://www.tiktok.com/@kanalA/video/10${i}`));
    if (i <= 4) await approve(`tiktok.com/@kanalA/video/10${i}`);
  }
  await media.onMessage(post(C, Array.from({ length: 7 }, (_, i) => `https://kick.com/ccc/videos/${i}`).join(' ')));
  for (let i = 0; i < 7; i += 1) await approve(`kick.com/ccc/videos/${i}`);
  await approve('youtu.be/one');
  assert.equal(media.countOf(guild.id, '2026-11', A), 6);

  for (const id of [A, B, C]) media.creatorOf(guild.id, id).addedAt = at('2026-10-20T12:00:00Z'); // in the programme for the whole month

  // films still waiting hold the payout (one note in the log) …
  const client = { guilds: { cache: new Map([[guild.id, guild]]) } };
  guild.dms.length = 0;
  assert.deepEqual(await media.tick(client, { now: at('2026-12-01T11:05:00Z'), gap: 0 }), []);
  assert.match(ch('serverLogs').messageList.at(-1).content, /czekają – zespół musi jeszcze sprawdzić \*\*2\*\* filmów/);
  assert.equal(guild.dms.length, 0);
  await media.tick(client, { now: at('2026-12-01T12:05:00Z'), gap: 0 });
  assert.equal(ch('serverLogs').messageList.filter((m) => /czekają – zespół/.test(m.content ?? '')).length, 1, 'said once');

  // … until they are checked
  await approve('tiktok.com/@kanalA/video/105');
  await media.decide(guild, filmOf('instagram.com/reel/AbC').id, 'no', { by: TEAM });
  assert.equal(media.countOf(guild.id, '2026-11', A), 7);
  const done = await media.tick(client, { now: at('2026-12-01T12:10:00Z'), gap: 0 });
  assert.deepEqual(done.map(({ month, sent, closed, reminded, total }) => ({ month, sent, closed, reminded, total })), [{ month: '2026-11', sent: 1, closed: 1, reminded: 1, total: 3 }]);
  const toA = guild.dms.filter((d) => d.to === A);
  assert.equal(toA.length, 1);
  const code = /`([A-Z0-9-]+)`/.exec(toA[0].payload.content)[1];
  const gift = gifts.byCode(code);
  assert.deepEqual(gift.parts.find((x) => x.type === 'hammers'), { type: 'hammers', amount: 1000 });
  assert.deepEqual(gift.parts.find((x) => x.type === 'plus'), { type: 'plus', days: 31 });
  assert.equal(gift.parts.length, 2);
  assert.equal(gift.maxUses, 1);
  assert.equal(gift.source.kind, 'media');
  assert.match(toA[0].payload.content, /Sklep → „Hammer\+ i młotki” → „Mam kod”/);
  assert.match(guild.dms.find((d) => d.to === B).payload.content, /do nagrody trzeba ich \*\*2–3 tygodniowo\*\*/, 'one film → a reminder');
  assert.equal(guild.dms.some((d) => d.to === STRANGER), false, 'no role → nothing');
  assert.ok(gifts.bySource(`media:${guild.id}:${C}:2026-11`), 'closed DMs still have their code for the team');
  const log = ch('serverLogs').messageList.at(-1).content;
  assert.match(log, /Program Media za listopad 2026/);
  assert.equal(log.includes(code), false, 'never a code in the log');
  for (const d of guild.dms) assert.equal(/w miesiącu|min\. 7|co najmniej \*\*7/.test(d.payload.content), false, 'only „2–3 filmy tygodniowo”');

  assert.deepEqual(await media.tick(client, { now: at('2026-12-01T12:15:00Z'), gap: 0 }), [], 'paid once');
  assert.equal(guild.dms.filter((d) => d.to === A).length, 1);
  // a paid month is closed: no decision changes it, its cards have no buttons
  await assert.rejects(media.decide(guild, filmOf('kick.com/ccc/videos/0').id, 'no', { by: TEAM }), /już rozdane/);
  const card = media.filmCard(guild, filmOf('kick.com/ccc/videos/0'));
  assert.equal(JSON.stringify(card).includes('media:no:'), false);
  assert.match(JSON.stringify(card), /już rozliczony/);
});

test('waiting films hold the payout only until the 3rd at 12:00', async () => {
  // a December film nobody checked
  await media.onMessage(post(A, 'https://www.tiktok.com/@kanalA/video/900', at('2026-12-20T12:00:00Z')));
  const client = { guilds: { cache: new Map([[guild.id, guild]]) } };
  assert.deepEqual(await media.tick(client, { now: at('2027-01-03T10:59:00Z'), gap: 0 }), [], 'still waiting on the 3rd before 12:00');
  const done = await media.tick(client, { now: at('2027-01-03T11:01:00Z'), gap: 0 });
  assert.equal(done[0]?.month, '2026-12', 'then paid without it');
});

// ── A reward of one's own (the owner, 30 December: „mam gościa, który ma Hammer+ … chcę mu młotki dawać za filmiki, streamy …
// żebym mógł wybrać, co dostaje, ile filmików”) ──
test('a film or a stream: by the link; a channel\'s link is another stream on another day', () => {
  for (const l of ['twitch.tv/nick', 'twitch.tv/videos/123', 'kick.com/nick', 'kick.com/nick/videos/9', 'youtube.com/live/abc', 'youtube.com/@nick/live', 'instagram.com/nick/live', 'tiktok.com/@nick/live']) assert.equal(media.kindOf(l), 'stream', l);
  for (const l of ['clips.twitch.tv/Abc', 'twitch.tv/nick/clip/Abc', 'kick.com/nick/clips/9', 'youtube.com/shorts/abc', 'youtu.be/abc', 'tiktok.com/@nick/video/1', 'instagram.com/reel/x', 'x.com/nick/status/1']) assert.equal(media.kindOf(l), 'film', l);
  assert.equal(media.isChannel('twitch.tv/nick'), true);
  assert.equal(media.isChannel('twitch.tv/videos/123'), false);
});

test('own terms: only sensible ones, in plain words, and what they bring', () => {
  assert.equal(media.cleanTerms(null), null);
  assert.throws(() => media.cleanTerms({ hammers: 0, plusDays: 0 }), /Ustaw, co ta osoba dostaje/);
  assert.throws(() => media.cleanTerms({ hammers: 500, min: 0 }), /ile filmów w miesiącu/);
  assert.throws(() => media.cleanTerms({ hammers: -5, min: 3 }), /od 0 do/);
  assert.throws(() => media.cleanTerms({ perFilm: 1.5 }), /całą liczbę/);
  const t = media.cleanTerms({ hammers: '800', plusDays: 0, min: '4', streams: true, perFilm: 50, perStream: 120 });
  assert.deepEqual(t, { hammers: 800, plusDays: 0, min: 4, streams: true, perFilm: 50, perStream: 120 });
  assert.deepEqual(media.termsLines(t), ['800 młotków – za co najmniej 4 filmy (streamy też się liczą) w miesiącu', '50 młotków za każdy zatwierdzony film', '120 młotków za każdy zatwierdzony stream']);
  assert.deepEqual(media.rewardOf(t, { films: 2, streams: 1, counted: 3 }), { hammers: 220, plusDays: 0, month: false }, 'too few for the month: each one is still paid');
  assert.deepEqual(media.rewardOf(t, { films: 3, streams: 1, counted: 4 }), { hammers: 1070, plusDays: 0, month: true });
  assert.deepEqual(media.cleanTerms({ perFilm: 100, min: 5, streams: false, perStream: 70 }), { hammers: 0, plusDays: 0, min: 0, streams: false, perFilm: 100, perStream: 0 }, 'streams that do not count are not paid');
  assert.deepEqual(media.rewardOf(media.DEFAULT_TERMS, { films: 7, streams: 0, counted: 7 }), { hammers: 1000, plusDays: 31, month: true });
});

test('through the panel: only 👑 CEO and 🔱 Co-CEO set it, the creator hears it by DM, and the code holds exactly that', async () => {
  const call = async (method, arg, body, leads) => {
    let out = null;
    const logs = [];
    const h = { media: website.panelMedia, send: (_res, _status, x) => (out = x), jsonBody: async () => structuredClone(body), limited: () => false };
    await mediaadmin.handle({}, {}, new URL('http://x/'), h, { head: 'media', arg, method, log: async (m) => logs.push(m), user: { id: TEAM }, leader: async () => leads });
    return { out, logs };
  };
  const form = { discord: B, mc: 'Bbb', accounts: { twitch: 'bbb', tiktok: 'bbb' }, terms: { hammers: 0, plusDays: 0, min: 0, streams: true, perFilm: 100, perStream: 250 } };
  await assert.rejects(call('POST', 'creators', form, false), /tylko 👑 CEO i 🔱 Co-CEO/);
  guild.dms.length = 0;
  const { out, logs } = await call('POST', 'creators', { ...form, tell: true }, true);
  assert.equal(out.leader, true);
  assert.equal(out.told, 'sent');
  assert.deepEqual(media.creatorOf(guild.id, B).terms, { hammers: 0, plusDays: 0, min: 0, streams: true, perFilm: 100, perStream: 250 });
  assert.match(logs[0], /🎁 Nagroda: 100 młotków za każdy zatwierdzony film · 250 młotków za każdy zatwierdzony stream · wysłano na priv/);
  assert.match(guild.dms[0].payload.content, /Twoja nagroda – Streamer \/ Media[\s\S]*100 młotków za każdy zatwierdzony film/);
  // the rest of the team still edits the accounts – the reward they see goes back unchanged
  const { out: kept } = await call('POST', 'creators', { ...form, note: 'nowy ticket' }, false);
  assert.equal(kept.leader, false);
  assert.equal(media.creatorOf(guild.id, B).terms.perStream, 250);
  assert.equal(kept.creators.find((c) => c.id === B).termsText.length, 2);

  // January: two films, the same Twitch channel on two days (and twice on one), a video that was a stream
  const jan = (d) => at(`2027-01-${d}T18:00:00Z`);
  await media.onMessage(post(B, 'https://www.tiktok.com/@bbb/video/801 https://www.tiktok.com/@bbb/video/802', jan('05')));
  assert.deepEqual(await media.onMessage(post(B, 'https://www.twitch.tv/bbb', jan('06'))), ['twitch.tv/bbb']);
  assert.deepEqual(await media.onMessage(post(B, 'https://www.twitch.tv/bbb', jan('06') + 3_600_000)), [], 'the same day again');
  assert.deepEqual(await media.onMessage(post(B, 'https://www.twitch.tv/bbb', jan('09'))), ['twitch.tv/bbb']);
  await media.onMessage(post(B, 'https://www.tiktok.com/@bbb/video/803', jan('12')));
  for (const f of films().filter((x) => x.user === B && x.month === '2027-01')) await media.decide(guild, f.id, 'ok', { by: TEAM });
  assert.deepEqual(media.score(guild.id, '2027-01', B), { films: 3, streams: 2, counted: 5 });
  const third = filmOf('tiktok.com/@bbb/video/803');
  await call('POST', `films/${third.id}`, { kind: 'stream' }, false);
  assert.deepEqual(media.score(guild.id, '2027-01', B), { films: 2, streams: 3, counted: 5 });
  assert.match(textOf(cardOf(third)), /Własna nagroda/);

  guild.dms.length = 0;
  await media.payMonth(guild, '2027-01', { now: at('2027-02-01T11:05:00Z'), gap: 0 });
  const dm = guild.dms.find((d) => d.to === B).payload.content;
  assert.match(dm, /zatwierdził: \*\*2 filmy i 3 streamy\*\*/);
  assert.equal(/Hammer\+ na/.test(dm), false, 'no Hammer+ for this one');
  const gift = gifts.byCode(/`([A-Z0-9-]+)`/.exec(dm)[1]);
  assert.deepEqual(gift.parts, [{ type: 'hammers', amount: 950 }]);

  // back to what everybody gets
  await call('POST', 'creators', { ...form, terms: null }, true);
  assert.equal(media.creatorOf(guild.id, B).terms, undefined);
});
