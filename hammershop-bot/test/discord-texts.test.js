'use strict';

// The Hammer Launcher server's Discord texts (BOT_PROFILE=launcher): no card, channel, ticket form, rule, hint or AI
// prompt names a launcher or Hammer Client version number – they describe what the launcher does, and the version is
// told by #aktualizacje and the live „Wersja” stat alone. And the cards follow the bot's texts by themselves: a minute
// after a start the bot redraws, in place, only the cards whose text changed (src/features/cardsync.js,
// src/builder/refresh.js refreshChanged), and a channel topic the bot wrote before gets the new one.
process.env.HS_TEST_PROFILE = 'launcher';

const { db } = require('./helpers/setup');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { textOf } = require('./helpers/fakeInteraction');
const { buildServer } = require('../src/builder/executor');
const { CATEGORIES } = require('../src/builder/layout');
const refresh = require('../src/builder/refresh');
const cardsync = require('../src/features/cardsync');
const config = require('../src/lib/config');

let guild;

test.before(async () => {
  guild = new FakeGuild({ ownerId: '1' });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
});

const channel = (key) => guild.channels.cache.get(db.channelId(guild.id, key));
const channelText = (key) => (channel(key)?.messageList ?? []).map((m) => textOf(m.body)).join('\n');

/**
 * Launcher / Hammer Client version numbers in a text: „1.0.9”, „2.0.1”, „3.0.1”, „v2.6”, „wersja 2”… Minecraft versions
 * (1.7 and up: 1.21.11, 26.4) and dates (16.12.2026) are not those.
 */
function versionNumbers(text) {
  const found = [];
  for (const m of String(text).matchAll(/(?<![\d.])(\d+)\.(\d+)\.(\d+)(?![\d.])/g)) {
    const [major, minor, patch] = [Number(m[1]), Number(m[2]), m[3]];
    if (patch.length === 4) continue; // a date
    if (major === 1 && minor >= 7) continue; // Minecraft 1.7 – 1.21.x
    found.push(m[0]);
  }
  for (const m of String(text).matchAll(/\bv\d+\.\d+|\bwersj\w*\s+v?\d|\b(?:Launcher|Client)\s+v?\d+\.\d/gi)) found.push(m[0]);
  return found;
}

test('the version check itself: launcher and client numbers count, Minecraft versions and dates do not', () => {
  assert.deepEqual(versionNumbers('Hammer Launcher 2.0.1 z Hammer Client 3.0.1, wcześniej 1.0.9'), ['2.0.1', '3.0.1', '1.0.9', 'Launcher 2.0', 'Client 3.0']);
  assert.deepEqual(versionNumbers('Minecraft 1.21.11, 1.8.9 i 26.4 · obowiązuje od 16.12.2026 · wersja beta'), []);
  assert.deepEqual(versionNumbers('Od wersji 2.13 · v2.6'), ['wersji 2', 'v2.6']);
});

test('no launcher-server Discord text names a launcher or Hammer Client version', () => {
  const texts = [];
  const stats = new Set(CATEGORIES.flatMap((cat) => cat.channels).filter((ch) => /^stat/.test(ch.key)).map((ch) => ch.key));
  // every message /zbuduj posted, with every channel name and topic (the live „🚀 Wersja” stat channel aside)
  for (const cat of CATEGORIES) {
    texts.push([`kategoria ${cat.key}`, cat.name ?? '']);
    for (const ch of cat.channels) {
      if (stats.has(ch.key)) continue;
      texts.push([`#${ch.key} (nazwa i opis)`, `${ch.name ?? ''}\n${ch.topic ?? ''}\n${channel(ch.key)?.name ?? ''}\n${channel(ch.key)?.topic ?? ''}`]);
      texts.push([`#${ch.key}`, channelText(ch.key)]);
    }
  }
  // ticket forms and panel, ready answers, chat hints, the rules file, the welcome card, /launcher's card, Hammer AI
  texts.push(['tickety', JSON.stringify({ ticketTypes: config.ticketTypes, panel: config.panel })]);
  texts.push(['gotowe odpowiedzi', JSON.stringify(config.snippets)]);
  texts.push(['podpowiedzi na czacie', JSON.stringify(config.chatHints)]);
  texts.push(['regulamin', fs.readFileSync(path.join(__dirname, '..', 'regulamin-launcher.md'), 'utf8')]);
  const member = guild.addMember('300000000000000901', []);
  texts.push(['powitanie', textOf(require('../src/features/welcome').welcomeCard(member))]);
  texts.push(['/launcher', textOf(require('../src/features/launcherinfo').card(guild))]);
  const prompt = require('../src/features/ai/prompt');
  texts.push(['asystent', prompt.SYSTEM_PROMPT]);
  texts.push(['asystent (darmowy)', `${prompt.freePrompt('support')}\n${prompt.freePrompt('reward')}`]);

  assert.ok(texts.length > 40, 'every channel was looked at');
  assert.ok(texts.find(([where]) => where === '#plus')[1].length > 1000, 'the cards were really posted');
  for (const [where, text] of texts) assert.deepEqual(versionNumbers(text), [], `${where} names a version`);
});

test('„Zaproś znajomego” reads the same everywhere: +1 dzień Hammer+, and with Hammer+ na zawsze +20 młotków instead', () => {
  const prompt = require('../src/features/ai/prompt');
  for (const [where, text] of [
    ['#hammer-plus-i-młotki', channelText('plus')],
    ['#faq', channelText('faq')],
    ['/launcher', textOf(require('../src/features/launcherinfo').card(guild))],
    ['asystent', prompt.SYSTEM_PROMPT],
  ]) {
    assert.match(text, /\+1 dzień Hammer\+/, where);
    assert.match(text, /na zawsze[\s\S]{0,80}\+20 młotków/, where);
  }
});

test('the cards follow the bot\'s texts by themselves: only changed cards are edited, in place, and a second run does nothing', async () => {
  // right after /zbuduj nothing differs
  const idle = await refresh.refreshChanged(guild);
  assert.deepEqual([idle.channels, idle.edited, idle.sent, idle.removed, idle.topics, idle.errors], [0, 0, 0, 0, 0, []]);

  // a server built before the fingerprints (or a „Wdróż” that changed every text): every card is redrawn where it is
  const posts = db.build(guild.id).posts;
  const before = Object.fromEntries(Object.keys(posts).map((key) => [key, channel(key)?.messageList.map((m) => m.id) ?? []]));
  const cards = Object.values(posts).flat().filter((p) => p.type === 'card').length;
  db.setBuild(guild.id, { ...db.build(guild.id), posts: Object.fromEntries(Object.entries(posts).map(([key, list]) => [key, list.map(({ hash, ...rest }) => rest)])) });
  const editsBefore = channel('plus').messageList.map((m) => m.edits ?? 0);
  const res = await refresh.refreshChanged(guild);
  assert.deepEqual(res.errors, []);
  assert.ok(res.channels > 10, `${res.channels} channels`);
  assert.equal(res.sent, 0, 'nothing sent anew');
  assert.equal(res.removed, 0, 'nothing removed');
  assert.ok(res.edited >= cards - 4, `${res.edited} edits for ${cards} cards`); // #📶 status, #🔥 oferty-dnia, #📅 wydarzenia and #🎮 szukam-ekipy keep their own cards
  for (const [key, ids] of Object.entries(before)) assert.deepEqual(channel(key)?.messageList.map((m) => m.id) ?? [], ids, `#${key}: the same messages`);
  assert.ok(channel('plus').messageList.every((m, i) => (m.edits ?? 0) > editsBefore[i] || m.files?.length), '#hammer-plus-i-młotki: its cards edited in place');
  const { status, offers, events, lfg, ...redrawn } = db.build(guild.id).posts;
  assert.ok(Object.values(redrawn).flat().filter((p) => p.type === 'card').every((p) => p.hash), 'every card has its fingerprint again');
  const again = await refresh.refreshChanged(guild);
  assert.deepEqual([again.channels, again.edited, again.sent], [0, 0, 0]);
});

test('a card the bot did not post before (the new „Sklep i młotki” on #hammer-plus-i-młotki) is sent at the end of its channel', async () => {
  const build = db.build(guild.id);
  const plus = build.posts.plus;
  const last = plus.at(-1);
  await channel('plus').messageList.find((m) => m.id === last.id).delete();
  db.setBuild(guild.id, { ...build, posts: { ...build.posts, plus: plus.slice(0, -1) } });
  assert.equal(channel('plus').messageList.length, plus.length - 1);
  const res = await refresh.refreshChanged(guild);
  assert.deepEqual([res.channels, res.sent], [1, 1]);
  assert.equal(channel('plus').messageList.length, plus.length);
  assert.match(textOf(channel('plus').messageList.at(-1).body), /Sklep i młotki/);
  assert.equal(db.build(guild.id).posts.plus.length, plus.length);
});

test('where a Hammer+ code goes: every text – DMs, e-mails, the website – names the place it has now (Sklep → „Hammer+ i młotki” → „Mam kod” → „Użyj kodu”)', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.join(__dirname, '..');
  const files = ['src', 'web/pages', 'web/public'].flatMap((dir) => fs.readdirSync(path.join(root, dir), { recursive: true }).map((f) => path.join(dir, String(f)))).filter((f) => /\.(js|html)$/.test(f));
  files.push('config.launcher.json');
  assert.ok(files.length > 200);
  // the Hammer+ page of the launcher's old menu, and its old button
  const old = files.flatMap((f) => fs.readFileSync(path.join(root, f), 'utf8').split('\n').filter((l) => /Hammer\+(?:\*\*|<\/b>)? → (?:\*\*|<b[^>]*>)?„Mam kod|zakładk[ęi] (?:<b[^>]*>)?Hammer\+(?:<\/b>)?[.,]|„Aktywuj”/.test(l) && !/admin/.test(f)).map((l) => `${f}: ${l.trim().slice(0, 160)}`));
  assert.deepEqual(old, []);
});

test('a topic the bot wrote before gets the new one; a topic written by hand stays', async () => {
  const ch = (key) => CATEGORIES.flatMap((cat) => cat.channels).find((c) => c.key === key);
  channel('launcher').topic = ch('launcher').topicWas[0];
  channel('faq').topic = 'Nasz własny opis';
  const res = await refresh.refreshChanged(guild);
  assert.equal(res.topics, 1);
  assert.equal(channel('launcher').topic, ch('launcher').topic);
  assert.equal(channel('faq').topic, 'Nasz własny opis');
  assert.equal(await refresh.syncTopics(guild), 0, 'once');
});

test('cardsync: every built server, a minute after the start – a server being built right now is left alone', async () => {
  assert.equal(cardsync.START_DELAY_MS, 60_000);
  const strip = () => {
    const build = db.build(guild.id);
    db.setBuild(guild.id, { ...build, posts: { ...build.posts, faq: build.posts.faq.map(({ hash, ...rest }) => rest) } });
  };
  strip();
  const busy = require('../src/builder/session').running;
  busy.set(guild.id, { abort: false });
  try {
    assert.deepEqual(await cardsync.syncAll(guild.client), []);
  } finally {
    busy.delete(guild.id);
  }
  const done = await cardsync.syncAll(guild.client);
  assert.equal(done.length, 1);
  assert.equal(done[0].guild, guild);
  assert.equal(done[0].res.channels, 1, 'only #faq');
  assert.deepEqual(await cardsync.syncAll(guild.client), [], 'nothing left');
  // a server never built by the bot is skipped
  const other = new FakeGuild({ ownerId: '1' });
  assert.deepEqual(await cardsync.syncAll(other.client), []);
});

test('/pomoc on the launcher server: where Hammer+ and młotki are explained; /giveaway only for 👑 CEO and 🔱 Co-CEO', async () => {
  const { createInteraction, lastResponse } = require('./helpers/fakeInteraction');
  const handle = require('../src/handlers/interactions');
  const commands = require('../src/commands')();
  const help = async (member) => {
    const i = createInteraction({ guild, member, kind: 'command', commandName: 'help' });
    await handle(i, commands);
    return textOf(lastResponse(i));
  };
  const dev = guild.addMember('300000000000000902', [db.roleId(guild.id, 'member'), db.roleId(guild.id, 'developer')]); // an admin, not CEO
  const coowner = guild.addMember('300000000000000903', [db.roleId(guild.id, 'member'), db.roleId(guild.id, 'coowner')]);
  const plain = guild.addMember('300000000000000904', [db.roleId(guild.id, 'member')]);
  assert.match(await help(plain), /Hammer\+ i młotki 🔨 – co dają i jak je zdobyć: <#\d+>/);
  const devHelp = await help(dev);
  assert.match(devHelp, /ogłoszenie z banerem/, 'a 💻 Developer sees the community commands');
  assert.doesNotMatch(devHelp, /giveaway/, 'but not the giveaways');
  assert.match(await help(coowner), /giveaway[\s\S]*tylko 👑 CEO i 🔱 Co-CEO/);
});
