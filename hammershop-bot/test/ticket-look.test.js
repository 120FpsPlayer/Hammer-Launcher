'use strict';

// The ticket panel with a dropdown and the new look of a ticket channel on the Hammer Launcher server (the owner, 26
// December: „chce aby był taki dropdown, że wybierasz, jaki ticket chcesz otworzyć … i ulepsz ten wygląd ticketa jakby
// kanał”) – config.launcher.json panel.style „select”, src/tickets/ui.js, tools/render-ticket-banners.js.
process.env.HS_TEST_PROFILE = 'launcher';
const { db } = require('./helpers/setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { FakeGuild, validateMessage } = require('./helpers/fakeDiscord');
const { createInteraction, lastResponse, textOf, customIds } = require('./helpers/fakeInteraction');
const { buildServer } = require('../src/builder/executor');
const config = require('../src/lib/config');
const panels = require('../src/lib/panels');
const ui = require('../src/tickets/ui');
const tickets = require('../src/tickets/tickets');
const { KINDS } = require('../tools/render-ticket-banners');
const handle = require('../src/handlers/interactions');
const commands = require('../src/commands')();

const json = (payload) => JSON.stringify(payload.components.map((c) => (c.toJSON ? c.toJSON() : c)));
const selectOf = (payload) => payload.components[0].toJSON().components.flatMap((c) => c.components ?? []).find((c) => c.custom_id === 'ticket:open');
let guild;
test.before(async () => {
  guild = new FakeGuild();
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
});

test('the panel: one dropdown with every kind of ticket instead of a button for each – also a panel posted before', () => {
  // what stands on Discord now was posted with buttons – the next refresh turns it into the dropdown by itself
  const old = db.panels(guild.id, 'tickets')[0];
  assert.equal(old.style, 'buttons');
  const payload = panels.render('tickets', guild, old);
  validateMessage(payload);
  const select = selectOf(payload);
  assert.deepEqual(select.options.map((o) => o.value), ['support', 'bug', 'plus', 'reward', 'partner', 'apply', 'media', 'other'], 'no „Zakup” – this server has no shop');
  assert.ok(select.options.every((o) => o.description && o.emoji), 'each says what it is for');
  assert.match(select.options.find((o) => o.value === 'apply').label, /Rekrutacja \(wyłączona\)/);
  assert.equal(select.placeholder, config.panel.placeholder);
  assert.doesNotMatch(json(payload), /ticket:open:/, 'no buttons any more');
  const text = textOf(payload);
  assert.match(text, /Jak to działa[\s\S]*① \*\*Wybierz z listy\*\*[\s\S]*③ \*\*Pisz z nami\*\*/);
  assert.match(text, /Dołącz log: w launcherze Ustawienia → Konsola/);
});

test('picking from the list opens the form of that kind; the form opens the channel with the kind’s picture', async () => {
  const member = guild.addMember('300000000000000201');
  const pick = createInteraction({ guild, member, kind: 'select', customId: 'ticket:open', values: ['bug'] });
  await handle(pick, commands);
  assert.equal(pick.state.modals.length, 1, 'the form is there');
  // one that is switched off says so
  const off = createInteraction({ guild, member, kind: 'select', customId: 'ticket:open', values: ['apply'] });
  await handle(off, commands);
  assert.match(textOf(lastResponse(off)), /Rekrutacja jest teraz wyłączona/);

  const channel = await tickets.openTicket(member, config.getType('bug'), [{ label: 'Co nie działa?', value: 'Edytor HUD' }]);
  assert.match(channel.name, /^🐛┃.+-\d{4}$/u, 'the kind is seen in the list of channels');
  const ticket = db.getTicket(channel.id);
  const card = await channel.messages.fetch(ticket.controlMessageId);
  const text = textOf(card.body);
  assert.match(text, /Ten kanał widzisz tylko Ty i nasz zespół/);
  assert.match(text, /💡 Krótki film albo zrzut ekranu/);
  assert.match(text, /### 📝 Twoje zgłoszenie\n\*\*Co nie działa\?\*\*\n> Edytor HUD/);
  assert.match(text, /🟢 \*\*Otwarty\*\* {2}➜ {2}🟡 \*\*Czeka na kogoś z zespołu\*\* {2}➜ {2}⚪ Załatwione/);
  // the author's two buttons first, the team's tools under their own line
  assert.deepEqual(customIds(card.body), ['ticket:ping', 'ticket:close', 'ticket:claim', 'ticket:transcript', 'ticket:manage', 'ticket:adduser']);
  assert.ok(text.indexOf('Dla zespołu') > text.indexOf('Otwarty'));

  const staff = guild.members.cache.get(guild.ownerId) ?? guild.addMember(guild.ownerId);
  await tickets.claimTicket(channel, staff);
  assert.match(textOf((await channel.messages.fetch(ticket.controlMessageId)).body), new RegExp(`Zajmuje się tym\\*\\* <@${staff.id}>`));
  await tickets.closeTicket(channel, staff, 'Naprawione');
  const closed = await channel.messages.fetch(ticket.controlMessageId);
  assert.match(textOf(closed.body), /🔴 \*\*Zamknięty\*\*/);
  assert.deepEqual(customIds(closed.body), []);
});

test('every kind has its picture, its colour and a hint – within Discord’s limits with the longest answers', () => {
  const kinds = config.ticketTypes.filter((t) => !t.shopOnly);
  assert.deepEqual(Object.keys(KINDS).sort(), kinds.map((t) => t.id).sort(), 'tools/render-ticket-banners.js: a kind is missing');
  for (const type of kinds) {
    assert.match(type.color, /^#[0-9A-F]{6}$/i, type.id);
    assert.ok(type.hint, type.id);
    const banner = ui.ticketBanner(type);
    assert.ok(banner, `${type.id}: no picture – node tools/render-ticket-banners.js`);
    assert.ok(fs.statSync(path.join(__dirname, '..', 'assets', 'banners-launcher', 'tickets', `${type.id}.jpg`)).size < 120_000);
    const ticket = {
      number: 9999, ownerId: '1', typeId: type.id, priority: 'normal', status: 'open', claimedBy: '2', createdAt: Date.now(), completedAt: null,
      participants: Array.from({ length: 20 }, (_, i) => String(100000000000000000 + i)), answers: type.questions.map((q) => ({ label: q.label, value: 'x'.repeat(q.maxLength ?? 1000) })),
    };
    const user = { createdAt: new Date(), displayAvatarURL: () => 'https://cdn.discordapp.com/embed/avatars/0.png' };
    const card = (extra) => ui.ticketCard({ ...ticket, ...extra }, type, { guild, ownerUser: user, ownerMember: { joinedAt: new Date() }, pingRoles: ['5', '6', '7'], previousCount: 3 });
    const payload = card();
    validateMessage(payload);
    const c = payload.components[0].toJSON();
    assert.equal(c.accent_color, parseInt(type.color.slice(1), 16));
    assert.equal(c.components[0].items[0].media.url, `attachment://ticket-${type.id}.jpg`);
    assert.equal(payload.files[0].name, `ticket-${type.id}.jpg`);
    assert.equal(card({ priority: 'urgent' }).components[0].toJSON().accent_color, 0xed4245, 'an urgent one is red whatever its kind');
  }
});

test('tickets that were open before get the new card in place once – nothing new is posted', async () => {
  const member = guild.addMember('300000000000000202');
  const channel = await tickets.openTicket(member, config.getType('other'), []);
  db.updateTicket(channel.id, { look: undefined });
  const card = await channel.messages.fetch(db.getTicket(channel.id).controlMessageId);
  const count = channel.messageList.length;
  let edits = 0;
  const edit = card.edit.bind(card);
  card.edit = (p) => ((edits += 1), edit(p));
  assert.equal(await tickets.redrawOpenTickets(guild, { wait: 0 }), 1);
  assert.equal(await tickets.redrawOpenTickets(guild, { wait: 0 }), 0, 'only once');
  assert.deepEqual([edits, channel.messageList.length], [1, count]);
});
