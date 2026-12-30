'use strict';

// The partner ping (the owner, 27 December: „usuń tę funkcję ping partnerski każdego dnia o 18 … raz odrazu po dodaniu i
// tyle”): one ping in the new partner's or streamer's place the moment they are added – for the 🤝 Ping partnerski role
// only, never @everyone – and never again: not the next day, not after an edit, a move or a new post. The Discord server
// is the fake one.
process.env.HS_TEST_PROFILE = 'launcher';

const { db } = require('./helpers/setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeGuild, addRemoteInvite } = require('./helpers/fakeDiscord');
const { buildServer } = require('../src/builder/executor');
const partners = require('../src/features/partners');
const pings = require('../src/features/partnerpings');

const OWNER = '1';
const BRAND = require('../src/lib/config').brand.name;

async function server() {
  const guild = new FakeGuild({ ownerId: OWNER, community: true });
  await buildServer({ guild, mode: 'add', invokerId: OWNER });
  return guild;
}
const place = (guild, p) => guild.channels.cache.get(p.discord.channelId);
const role = (guild) => db.roleId(guild.id, 'pingPartners');
const discordPartner = (over = {}) => {
  const name = over.name ?? 'Kraina *Craftu*';
  return { name, kind: 'discord', description: 'Przyjazny serwer survival.', invite: addRemoteInvite({ name, members: 1250 }).url, ...over };
};
const streamer = (over = {}) => ({ name: 'Streamik', kind: 'streamer', description: 'Streamuje survival.', twitch: 'streamik', ...over });
const minecraft = (over = {}) => ({ name: 'Tylko MC', kind: 'minecraft', description: 'Sam serwer.', address: 'mc.tylko.pl', ...over });
/** The pings in a partner's place (their card is the other message). */
const pingsIn = (channel) => channel.messageList.filter((m) => /^<@&\d+>/.test(m.body.content ?? ''));

test('a new partner: one ping under the card, right away – the role only, never everyone', async () => {
  const guild = await server();
  const { partner, warning } = await partners.add(guild, discordPartner(), OWNER);
  assert.equal(warning, null);
  const post = place(guild, partner);
  assert.equal(post.messageList.length, 2, 'the card and the ping');
  const ping = post.messageList[1];
  const [line, note] = ping.body.content.split('\n');
  assert.equal(line, `<@&${role(guild)}> 🤝 Nowy partner ${BRAND} – **Kraina \\*Craftu\\***! Zaproszenie na ich serwer znajdziesz na karcie wyżej.`);
  assert.equal(note, `-# Nie chcesz tych pingów? Zdejmij rolę na <#${db.channelId(guild.id, 'roles')}>.`);
  assert.doesNotMatch(ping.body.content, /@everyone|@here/);
  assert.deepEqual(ping.body.allowedMentions, { roles: [role(guild)] }, 'only the role is notified');
  assert.ok(Math.abs(partner.pinged - Date.now()) < 5000);
});

test('a new streamer – with or without a server of their own – and one with „Własny kanał”: one ping, in their own words', async () => {
  const guild = await server();
  const solo = (await partners.add(guild, streamer(), OWNER)).partner;
  const own = (await partners.add(guild, streamer({ name: 'Ekipa', twitch: 'ekipa', invite: addRemoteInvite({ name: 'Ekipa', members: 12 }).url, ownChannel: true }), OWNER)).partner;
  for (const [p, name] of [[solo, 'Streamik'], [own, 'Ekipa']]) {
    const [ping, ...more] = pingsIn(place(guild, p));
    assert.equal(more.length, 0);
    assert.equal(ping.body.content.split('\n')[0], `<@&${role(guild)}> 🎥 Nowy streamer ${BRAND} – **${name}**! Linki do streamów znajdziesz na karcie wyżej.`);
  }
});

test('never again: no edit, move, change of kind, new post or refresh round pings a second time – and nothing pings by the clock', async () => {
  const guild = await server();
  const { partner: p } = await partners.add(guild, discordPartner({ name: 'Wioska' }), OWNER);
  const invite = p.discord.invite;
  const at = p.pinged;
  const save = (body) => partners.update(guild, p.id, body, OWNER);
  await save(discordPartner({ name: 'Wioska', invite, description: 'Inny opis.' }));
  assert.equal(pingsIn(place(guild, p)).length, 1, 'an edit');
  await save(discordPartner({ name: 'Wioska', invite, ownChannel: true }));
  assert.equal(pingsIn(place(guild, p)).length, 0, 'a new place: the card alone');
  await save(streamer({ name: 'Wioska' }));
  assert.equal(pingsIn(place(guild, p)).length, 0, 'now a streamer');
  await save(minecraft({ name: 'Wioska' }));
  assert.equal(p.discord, null);
  await save(discordPartner({ name: 'Wioska', invite }));
  assert.equal(pingsIn(place(guild, p)).length, 0, 'Discord taken off and given back');
  await place(guild, p).delete(); // the post deleted by hand: the next save makes it again
  await save(discordPartner({ name: 'Wioska', invite }));
  assert.equal(pingsIn(place(guild, p)).length, 0, 'the post made again');
  await partners.refreshCounts(guild);
  await partners.moveToForums(guild);
  assert.equal(pingsIn(place(guild, p)).length, 0);
  assert.equal(p.pinged, at);
  // the evening round is gone for good
  assert.deepEqual(Object.keys(pings).sort(), ['ROLE_KEY', 'bump', 'pingBody', 'welcome']);
  assert.doesNotMatch(require('node:fs').readFileSync(require.resolve('../src/features/partnerpings'), 'utf8'), /setInterval|setTimeout|hooks\.on/);
});

test('partners from before: whoever had the evening pings gets none after „Wdróż”, also when they are edited', async () => {
  const guild = await server();
  const { partner: p } = await partners.add(guild, discordPartner({ name: 'Stara Gwardia' }), OWNER);
  // as the evening round left it
  delete p.pinged;
  p.discord.ping = { messageId: pingsIn(place(guild, p))[0].id, slot: '2026-12-26' };
  const save = (body) => partners.update(guild, p.id, body, OWNER);
  await save(discordPartner({ name: 'Stara Gwardia', invite: p.discord.invite, description: 'Nowy opis.' }));
  assert.equal(pingsIn(place(guild, p)).length, 1, 'only the one from before');
  assert.equal(p.pinged, p.addedAt);
});

test('a Minecraft server alone has no place on Discord and no ping – the ping comes once, when they get a post', async () => {
  const guild = await server();
  const { partner: p, warning } = await partners.add(guild, minecraft(), OWNER);
  assert.deepEqual([p.discord, p.pinged, warning], [null, null, null]);
  await partners.update(guild, p.id, minecraft({ kind: 'both', invite: addRemoteInvite({ name: 'Tylko MC', members: 40 }).url }), OWNER);
  assert.equal(pingsIn(place(guild, p)).length, 1);
  await partners.update(guild, p.id, minecraft({ kind: 'both', invite: p.discord.invite, description: 'Jeszcze raz.' }), OWNER);
  assert.equal(pingsIn(place(guild, p)).length, 1);
});

test('Discord does not take the ping: the partner is added all the same, the panel says so, and the next save sends it – once', async () => {
  const guild = await server();
  const Post = place(guild, (await partners.add(guild, discordPartner({ name: 'Szczęściarz' }), OWNER)).partner).constructor;
  const send = Post.prototype.send; // (the card is the post's own first message – only the ping is sent)
  Post.prototype.send = async () => { throw Object.assign(new Error('Service Unavailable'), { status: 503 }); };
  const { partner: p, warning } = await partners.add(guild, discordPartner({ name: 'Pechowiec' }), OWNER).finally(() => (Post.prototype.send = send));
  assert.match(warning, /^Ping partnerski nie doszedł – .*zapisz jeszcze raz/);
  assert.equal(partners.find(guild.id, p.id), p, 'added');
  const post = place(guild, p);
  assert.deepEqual([pingsIn(post).length, p.pinged], [0, null]);
  const body = discordPartner({ name: 'Pechowiec', invite: p.discord.invite });
  assert.equal((await partners.update(guild, p.id, body, OWNER)).warning, null);
  assert.equal(pingsIn(post).length, 1);
  await partners.update(guild, p.id, body, OWNER);
  assert.equal(pingsIn(post).length, 1);
});

test('no 🤝 Ping partnerski role on the server: no ping at all – never @everyone instead', async () => {
  const guild = await server();
  const build = db.build(guild.id);
  db.setBuild(guild.id, { ...build, roles: { ...build.roles, pingPartners: '424242' } }); // deleted by hand
  const { partner: p, warning } = await partners.add(guild, discordPartner({ name: 'Bez Roli' }), OWNER);
  assert.equal(warning, null);
  assert.equal(place(guild, p).messageList.length, 1, 'the card alone');
});
