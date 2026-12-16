'use strict';

// 🔨 Młotki as a giveaway prize (Hammer Launcher's server): /giveaway start with młotki for each winner, and the
// winner taking them onto a Minecraft account – by the button under the results or in the 🎁 ticket, once whichever
// way. Mojang and the AI are fakes; the wallets are the website's real store in this file's own temporary folder.
process.env.HS_TEST_PROFILE = 'launcher';

const fakes = require('./helpers/aiFakes');
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { db } = require('./helpers/setup');
const { validateMessage } = require('./helpers/fakeDiscord');
const { createInteraction, lastResponse, textOf, customIds } = require('./helpers/fakeInteraction');
const handle = require('../src/handlers/interactions');
const config = require('../src/lib/config');
const giveaways = require('../src/features/giveaways');
const hammerplus = require('../src/features/hammerplus');
const prizes = require('../src/features/ai/prizes');
const shop = require('../src/web/shop');
const webStore = require('../src/web/store');

const { uid, role, groq, say, callTools, open, write, botTexts, panelOf, toolMessages, click } = fakes;
let guild;
const mcOf = (nick) => crypto.createHash('md5').update(nick).digest('hex');
const member = (roles = ['member']) => guild.addMember(uid(), roles.map((k) => role(k)));
const owner = () => guild.members.cache.get(guild.ownerId);
const ch = (key) => guild.channels.cache.get(db.channelId(guild.id, key));
const logLines = () => ch('serverLogs').messageList.map((m) => textOf(m.body));
const command = async (who, subcommand, options) => {
  const i = createInteraction({ guild, member: who, kind: 'command', commandName: 'giveaway', subcommand, options });
  await handle(i, fakes.commands);
  return i;
};
/** Mojang: every nick is a real account – except the ones a test names; `gate` holds an answer back. */
function mojang({ unknown = [], gate = null } = {}) {
  hammerplus.setFetch(async (url) => {
    const name = decodeURIComponent(String(url).split('/').pop());
    if (gate) await gate;
    if (unknown.includes(name)) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ id: mcOf(name), name }) };
  });
}
/** A giveaway that ended a minute ago, with młotki for each winner. */
function won(winners, { hammers = 500, prize = `${hammers} młotków`, plusDays = null, endsAt = Date.now() - 60_000 } = {}) {
  const gw = fakes.giveaway({ prize, winners, plusDays, endsAt });
  gw.hammers = hammers;
  gw.rerolledOut = [];
  gw.channelId = ch('giveaways').id;
  return gw;
}

test('the wallets are away (the website is off): no giveaway with młotki – a plain one starts as always', async () => {
  guild = await fakes.server({});
  assert.equal(webStore.isLoaded(), false);
  assert.equal(giveaways.hammersReady(), false);
  await assert.rejects(giveaways.start(guild, owner(), { prize: '1000 młotków', durationMs: 3_600_000, winners: 1, hammers: 1000 }), /Strona Hammer Launchera jest wyłączona/);
  assert.equal(Object.keys(db.guild(guild.id).giveaways).length, 0);
  // a giveaway from before the option, ended: its młotki are not there, so nothing in the shop is touched
  const author = member();
  const gw = won([author.id]);
  const r = await prizes.claim({ guildId: guild.id, userId: author.id, giveawayId: gw.id, nick: 'Steve', direct: true });
  assert.deepEqual([r.result, r.why], ['ticket', 'no-shop']);
  assert.equal(gw.claims, undefined);
  delete db.guild(guild.id).giveaways[gw.id];
  webStore.load();
  assert.equal(giveaways.hammersReady(), true);
});

test('shop.prize pays a win once: the same key again – another click, another account – moves nothing', async () => {
  guild = await fakes.server({});
  const key = 'giveaway:1:abcd:42';
  const first = shop.prize(key, { mc: mcOf('Steve'), name: 'Steve' }, 300, { note: 'Wygrana w giveawayu: 300 młotków', now: 1000 });
  assert.deepEqual(first, { amount: 300, mc: mcOf('Steve'), nick: 'Steve', at: 1000, hammers: 300, already: false });
  const again = shop.prize(key, { mc: mcOf('Steve'), name: 'Steve' }, 300);
  assert.deepEqual([again.already, again.amount, again.hammers], [true, 300, 300]);
  const other = shop.prize(key, { mc: mcOf('Alex'), name: 'Alex' }, 99_999);
  assert.deepEqual([other.already, other.mc, other.amount], [true, mcOf('Steve'), 300], 'the first payment is what comes back');
  assert.equal(shop.balanceOf(mcOf('Steve')), 300);
  assert.equal(shop.balanceOf(mcOf('Alex')), 0);
  assert.deepEqual(shop.walletOf(mcOf('Steve')).ledger.map((l) => [l.d, l.why, l.text]), [[300, 'gift', 'Wygrana w giveawayu: 300 młotków']], 'a line the launcher shows (why: gift)');
  for (const bad of [0, -5, 1.5, 100_001, '12a', null]) assert.throws(() => shop.prize('giveaway:1:x:1', { mc: mcOf('Steve'), name: 'Steve' }, bad), /liczba całkowita od 1 do 100000/);
  assert.throws(() => shop.prize('giveaway:1:x:1', { mc: 'nope', name: 'Steve' }, 10), /konta Minecraft/);
  assert.throws(() => shop.prize('', { mc: mcOf('Steve'), name: 'Steve' }, 10), /bez klucza/);
  // …and it is still paid after the site restarts
  webStore.flush();
  webStore.load();
  assert.equal(shop.prize(key, { mc: mcOf('Alex'), name: 'Alex' }, 300).already, true);
  assert.equal(shop.balanceOf(mcOf('Steve')), 300);
  assert.deepEqual(shop.prizePaid(key), { amount: 300, mc: mcOf('Steve'), nick: 'Steve', at: 1000 });
  assert.equal(shop.prizePaid('giveaway:1:other:42'), null);
});

test('/giveaway start mlotki: CEO and Co-CEO, 1–100 000 for each winner – the card says how many and for whom', async () => {
  guild = await fakes.server({});
  // a developer: an admin, but not CEO – no giveaways at all, młotki neither
  const dev = member(['member', 'developer']);
  assert.match(textOf(lastResponse(await command(dev, 'start', { prize: 'Nitro', duration: '1h' }))), /Giveawaye mogą prowadzić tylko 👑 CEO i 🔱 Co-CEO/);
  const refused = await command(dev, 'start', { prize: '1000 młotków', duration: '1h', hammers: 1000 });
  assert.match(textOf(lastResponse(refused)), /Giveawaye mogą prowadzić tylko 👑 CEO i 🔱 Co-CEO/);
  assert.equal(Object.keys(db.guild(guild.id).giveaways).length, 0, 'nothing started');
  await assert.rejects(giveaways.start(guild, owner(), { prize: 'x', durationMs: 3_600_000, hammers: 100_001 }), /od 1 do 100[\s\u00a0]000/);
  await assert.rejects(giveaways.start(guild, owner(), { prize: 'x', durationMs: 3_600_000, hammers: 2.5 }), /liczba całkowita/);

  // a Co-CEO gives młotki too (the owner, 16 December: „Co-CEO też młotki”)
  const mod = member(['member', 'coowner']);
  // „jako-kod: nie” – młotki paid to the account the winner names (a gift code is the default now: test/giveaway-kod.test.js)
  const start = await command(mod, 'start', { prize: '1000 młotków do Sklepu', duration: '1h', winners: 3, hammers: 1000, as_code: false });
  assert.match(textOf(lastResponse(start)), /wystartował[\s\S]*Każdy zwycięzca dostanie \*\*1000 młotków\*\*[\s\S]*razem najwyżej 3000 młotków/);
  const gw = Object.values(db.guild(guild.id).giveaways)[0];
  assert.deepEqual([gw.hammers, gw.winnersCount, gw.plusDays], [1000, 3, null]);
  const card = ch('giveaways').messageList.at(-1).body;
  validateMessage(card, guild);
  assert.match(textOf(card), /# .+ 1000 młotków do Sklepu\n(?:🔨|<:hs_mlotek:\d+>) \*\*1000 młotków\*\* do wydania w Sklepie Hammer Launchera – dla \*\*każdego\*\* zwycięzcy\n/);

  // a mod's giveaway without młotki is what it always was
  const plain = await command(mod, 'start', { prize: 'Discord Nitro', duration: '1h' });
  assert.match(textOf(lastResponse(plain)), /wystartował/);
  assert.doesNotMatch(textOf(lastResponse(plain)), /młot/);
  const old = Object.values(db.guild(guild.id).giveaways).find((g) => g.prize === 'Discord Nitro');
  assert.equal(old.hammers, null);
  assert.doesNotMatch(textOf(ch('giveaways').messageList.at(-1).body), /młot|Sklep/);
  const slash = require('../src/commands/giveaway').data.toJSON().options.find((o) => o.name === 'start').options.find((o) => o.name === 'hammers');
  assert.deepEqual([slash.min_value, slash.max_value], [1, 100_000]);
  for (const g of [gw, old]) delete db.guild(guild.id).giveaways[g.id];
});

test('the results: „Odbierz młotki” when the whole prize is młotki – the 🎁 ticket when there is more to it', async () => {
  guild = await fakes.server({});
  const reward = config.getType('reward');
  const cardOf = async (opts) => {
    const { gw } = await giveaways.start(guild, owner(), { durationMs: 3_600_000, winners: 1, ...opts });
    const a = member();
    gw.entries = [a.id];
    await giveaways.end(guild, gw);
    const body = ch('giveaways').messageList.at(-1).body;
    validateMessage(body, guild);
    return { gw, body, text: textOf(body) };
  };
  const coins = await cardOf({ prize: '750 młotków', hammers: 750 });
  assert.match(coins.text, /(?:🔨|<:hs_mlotek:\d+>) Zwycięzca dostaje \*\*750 młotków\*\* do wydania w Sklepie Hammer Launchera\.\nKliknij \*\*Odbierz młotki\*\* i podaj swój nick Minecraft/);
  assert.match(coins.text, /48 godzin/);
  assert.deepEqual(customIds(coins.body), [`gwc:claim:${coins.gw.id}`]);

  const both = await cardOf({ prize: 'Hammer+ 30 dni + 500 młotków', hammers: 500, plusDays: 30 });
  assert.deepEqual(customIds(both.body), [`ticket:open:${reward.id}`], 'a code comes with it – the ticket');
  assert.match(both.text, /Zwycięzca dostaje \*\*500 młotków\*\*[\s\S]*otwórz ticket[\s\S]*Podasz tam nick Minecraft, a młotki trafią na konto od razu\./);

  const nitro = await cardOf({ prize: 'Discord Nitro + 500 młotków', hammers: 500 });
  assert.deepEqual(customIds(nitro.body), [`ticket:open:${reward.id}`], 'the Nitro is the team’s part – the ticket');
  assert.deepEqual(prizes.partsOf(nitro.gw).rest, 'other');

  const plain = await cardOf({ prize: 'Discord Nitro' });
  assert.deepEqual(customIds(plain.body), [`ticket:open:${reward.id}`]);
  assert.doesNotMatch(plain.text, /młot/);
  assert.match(plain.text, /Odbierz nagrodę w ciągu \*\*48 godzin\*\* – otwórz ticket \*\*.+\*\*\.$/m, 'word for word as before');
  for (const g of [coins.gw, both.gw, nitro.gw, plain.gw]) delete db.guild(guild.id).giveaways[g.id];
});

test('„Odbierz młotki”: only a winner, the nick checked at Mojang, paid once – the wallet, its history, the claim, the log', async () => {
  guild = await fakes.server({});
  mojang({ unknown: ['NieMaTakiego'] });
  const [winner, loser, stranger] = [member(), member(), member()];
  const gw = won([winner.id], { hammers: 1250, prize: '1250 młotków' });
  gw.entries = [winner.id, loser.id];
  const channel = ch('giveaways');
  const before = logLines().length;

  // whoever did not win never gets as far as the window – and Mojang is not asked for them
  for (const who of [loser, stranger]) {
    const no = await click(who, channel, `gwc:claim:${gw.id}`);
    assert.equal(no.state.modals.length, 0);
    assert.match(textOf(lastResponse(no)), /dla zwycięzców tego giveawayu/);
    const forged = await click(who, channel, `gwc:nick:${gw.id}`, { kind: 'modal', fields: { nick: 'Steve' } });
    assert.match(textOf(lastResponse(forged)), /dla zwycięzców tego giveawayu/);
  }
  assert.equal(shop.balanceOf(mcOf('Steve')), 300, 'only what the test above paid');

  const button = await click(winner, channel, `gwc:claim:${gw.id}`);
  const form = button.state.modals[0];
  assert.equal(form.custom_id, `gwc:nick:${gw.id}`);
  assert.match(JSON.stringify(form), /Odbierz młotki/);
  assert.doesNotMatch(JSON.stringify(form), /"value"/, 'no account linked on the website – nothing is filled in');

  for (const bad of ['za długi nick xxxxxxxxx', 'zły!']) {
    const r = await click(winner, channel, `gwc:nick:${gw.id}`, { kind: 'modal', fields: { nick: bad } });
    assert.match(textOf(lastResponse(r)), /najwyżej 16 znaków/);
  }
  const unknown = await click(winner, channel, `gwc:nick:${gw.id}`, { kind: 'modal', fields: { nick: 'NieMaTakiego' } });
  assert.match(textOf(lastResponse(unknown)), /NieMaTakiego[\s\S]*nic nie zostało wypłacone/);
  assert.equal(gw.claims, undefined, 'an unknown nick: nothing paid, nothing written');
  assert.equal(shop.walletOf(mcOf('NieMaTakiego')), null);

  const paid = await click(winner, channel, `gwc:nick:${gw.id}`, { kind: 'modal', fields: { nick: 'Notch' } });
  const answer = lastResponse(paid);
  assert.equal(paid.state.deferredAs, 'reply');
  assert.match(textOf(answer), /Nagroda odebrana[\s\S]*(?:🔨|<:hs_mlotek:\d+>) \*\*\+1250 młotków\*\* – masz ich teraz \*\*1250\*\*\.\nSą w portfelu konta Minecraft `Notch`\. Wydasz je w \*\*Hammer Launcherze → Sklep\*\*/);
  assert.equal(shop.balanceOf(mcOf('Notch')), 1250);
  assert.deepEqual(shop.walletOf(mcOf('Notch')).ledger.map((l) => [l.d, l.why, l.text]), [[1250, 'gift', 'Wygrana w giveawayu: 1250 młotków']]);
  const claim = gw.claims[winner.id];
  assert.deepEqual([claim.status, claim.hammers, claim.nick, claim.mc, claim.route, claim.ticket], ['granted', 1250, 'Notch', mcOf('Notch'), 'button', null]);
  assert.deepEqual(shop.prizePaid(prizes.hammersKey(guild.id, gw, winner.id)).amount, 1250);
  const lines = logLines().slice(before);
  assert.equal(lines.length, 1, 'one line in the log');
  assert.match(lines[0], new RegExp(`Giveaway – młotki wypłacone[\\s\\S]*<@${winner.id}> odebrał\\(a\\) wygraną z giveawayu \\*\\*1250 młotków\\*\\* \\(\`${gw.id}\`\\): \\*\\*1250 (?:🔨|<:hs_mlotek:\\d+>)\\*\\* na konto Minecraft \`Notch\``));

  // never twice: the button, the window with another nick, the same request sent again
  const again = await click(winner, channel, `gwc:claim:${gw.id}`);
  assert.equal(again.state.modals.length, 0);
  assert.match(textOf(lastResponse(again)), /już odebrana – \*\*1250 młotków\*\* trafiło na konto Minecraft `Notch`/);
  const other = await click(winner, channel, `gwc:nick:${gw.id}`, { kind: 'modal', fields: { nick: 'Alex' } });
  assert.match(textOf(lastResponse(other)), /już odebrana/);
  assert.equal(shop.balanceOf(mcOf('Notch')), 1250);
  assert.equal(shop.walletOf(mcOf('Alex')), null);
  assert.equal(logLines().length, before + 1);
  mojang();
});

test('never by two routes: after the button the 🎁 ticket says „already”, and after the ticket the button does', async () => {
  guild = await fakes.server({});
  mojang();
  const first = member();
  const a = won([first.id], { hammers: 400, prize: '400 młotków' });
  await click(first, ch('giveaways'), `gwc:nick:${a.id}`, { kind: 'modal', fields: { nick: 'Ala' } });
  assert.equal(shop.balanceOf(mcOf('Ala')), 400);
  const { channel } = await open('reward', [['Który giveaway wygrałeś/aś?', '400 młotków']], first);
  assert.match(textOf(panelOf(channel).body), /Nie znalazłem Twojej wygranej/, 'nothing left to claim');
  const inTicket = await click(first, channel, `ai:claim:${a.id}`);
  assert.match(textOf(lastResponse(inTicket)), /została już odebrana – 400 młotków trafiło na konto Minecraft `Ala`/);
  const form = await click(first, channel, `ai:nick:${a.id}`, { kind: 'modal', fields: { nick: 'Inny' } });
  assert.match(textOf(lastResponse(form)), /została już odebrana/);
  assert.equal(shop.balanceOf(mcOf('Ala')), 400);
  assert.equal(shop.walletOf(mcOf('Inny')), null);

  // the other way round: the ticket first
  const second = member();
  const b = won([second.id], { hammers: 600, prize: '600 młotków' });
  const before = logLines().length;
  const ticket = await open('reward', [['Który giveaway wygrałeś/aś?', '600 młotków'], ['Twój nick w Minecraft', 'Bolek']], second);
  const panel = panelOf(ticket.channel);
  assert.match(textOf(panel.body), /\*\*600 młotków\*\* · 600 młotków od razu[\s\S]*Hammer\+ i młotki wydajemy od razu/);
  const ask = await click(second, ticket.channel, `ai:claim:${b.id}`, { message: panel });
  assert.equal(ask.state.modals[0].custom_id, `ai:nick:${b.id}`);
  assert.match(JSON.stringify(ask.state.modals[0]), /Odbierz młotki[\s\S]*"value":"Bolek"/, 'the nick from the ticket form is filled in');
  const done = await click(second, ticket.channel, `ai:nick:${b.id}`, { kind: 'modal', fields: { nick: 'Bolek' }, message: panel });
  assert.match(textOf(lastResponse(done)), /Gotowe! 600 młotków trafiło na konto `Bolek`/);
  assert.equal(shop.balanceOf(mcOf('Bolek')), 600);
  assert.deepEqual([b.claims[second.id].status, b.claims[second.id].hammers, b.claims[second.id].ticket, b.claims[second.id].route], ['granted', 600, ticket.channel.id, undefined]);
  assert.ok(botTexts(ticket.channel).some((t) => /Twoja nagroda: 600 młotków[\s\S]*\*\*\+600 młotków\*\* – masz ich teraz \*\*600\*\*[\s\S]*Hammer Launcherze → Sklep/.test(t)), 'the ticket says it');
  assert.match(textOf(panelOf(ticket.channel).body), /Nagrody odebrane/);
  assert.equal(logLines().length, before + 1, 'one log line for the ticket route too');
  assert.match(logLines().at(-1), /młotki wypłacone[\s\S]*na konto Minecraft `Bolek`[\s\S]*ticket/);
  const button = await click(second, ch('giveaways'), `gwc:claim:${b.id}`);
  assert.equal(button.state.modals.length, 0);
  assert.match(textOf(lastResponse(button)), /już odebrana/);
  const forged = await click(second, ch('giveaways'), `gwc:nick:${b.id}`, { kind: 'modal', fields: { nick: 'Bolek' } });
  assert.match(textOf(lastResponse(forged)), /już odebrana/);
  assert.equal(shop.balanceOf(mcOf('Bolek')), 600);
});

test('both routes at the same moment: one pays, the other waits – and a reroll during the Mojang check takes the prize away', async () => {
  guild = await fakes.server({});
  let release;
  mojang({ gate: new Promise((resolve) => (release = resolve)) });
  const winner = member();
  const gw = won([winner.id], { hammers: 900, prize: '900 młotków' });
  const one = prizes.claim({ guildId: guild.id, userId: winner.id, giveawayId: gw.id, nick: 'Cela', direct: true });
  const two = await prizes.claim({ guildId: guild.id, userId: winner.id, giveawayId: gw.id, nick: 'Cela', channelId: '123' });
  assert.equal(two.result, 'busy', 'the second one is told to wait – nothing is paid twice');
  release();
  assert.equal((await one).result, 'granted');
  assert.equal(shop.balanceOf(mcOf('Cela')), 900);

  // rerolled while Mojang was answering: the old winner gets nothing, the new one can claim
  mojang({ gate: new Promise((resolve) => (release = resolve)) });
  const [old, next] = [member(), member()];
  const rerolled = won([old.id], { hammers: 700, prize: '700 młotków' });
  rerolled.entries = [old.id, next.id];
  const pending = prizes.claim({ guildId: guild.id, userId: old.id, giveawayId: rerolled.id, nick: 'Dawny', direct: true });
  await giveaways.end(guild, rerolled, { reroll: true, count: 1 });
  assert.deepEqual(rerolled.rerolledOut, [old.id]);
  release();
  assert.equal((await pending).result, 'rerolled');
  assert.equal(shop.walletOf(mcOf('Dawny')), null, 'nothing was paid to the replaced winner');
  assert.equal(rerolled.claims, undefined);
  mojang();
  const late = await click(old, ch('giveaways'), `gwc:claim:${rerolled.id}`);
  assert.match(textOf(lastResponse(late)), /przeszła na inną osobę/);
  const fresh = await click(next, ch('giveaways'), `gwc:nick:${rerolled.id}`, { kind: 'modal', fields: { nick: 'Nowy' } });
  assert.match(textOf(lastResponse(fresh)), /\+700 młotków/);
  assert.equal(shop.balanceOf(mcOf('Nowy')), 700);
  // …and a reroll after a claim keeps the one who claimed
  const third = member();
  rerolled.entries.push(third.id);
  await giveaways.end(guild, rerolled, { reroll: true, count: 1 });
  assert.equal(prizes.winnerState(rerolled, next.id), 'ok');
});

test('not yet, too late, not sure: a running giveaway, after 48 hours and an unclear reroll pay nothing – the team decides', async () => {
  guild = await fakes.server({});
  mojang();
  const winner = member();
  const { gw: running } = await giveaways.start(guild, owner(), { prize: '100 młotków', durationMs: 3_600_000, winners: 1, hammers: 100 });
  running.entries = [winner.id];
  const early = await click(winner, ch('giveaways'), `gwc:nick:${running.id}`, { kind: 'modal', fields: { nick: 'Wczesny' } });
  assert.match(textOf(lastResponse(early)), /jeszcze trwa/);
  assert.equal(shop.walletOf(mcOf('Wczesny')), null);
  delete db.guild(guild.id).giveaways[running.id];

  const late = won([winner.id], { hammers: 100, prize: '100 młotków', endsAt: Date.now() - 49 * 3_600_000 });
  const button = await click(winner, ch('giveaways'), `gwc:claim:${late.id}`);
  assert.equal(button.state.modals.length, 0);
  assert.match(textOf(lastResponse(button)), /Minęło \*\*48 godzin\*\*[\s\S]*Otwórz ticket/);
  assert.deepEqual(customIds(lastResponse(button)), [`ticket:open:${config.getType('reward').id}`]);
  const forged = await click(winner, ch('giveaways'), `gwc:nick:${late.id}`, { kind: 'modal', fields: { nick: 'Spozniony' } });
  assert.match(textOf(lastResponse(forged)), /Minęło \*\*48 godzin\*\*/);
  assert.equal(late.claims, undefined, 'the button writes nothing – the ticket does');
  const r = await prizes.claim({ guildId: guild.id, userId: winner.id, giveawayId: late.id, nick: 'Spozniony', channelId: '5' });
  assert.deepEqual([r.result, r.why, late.claims[winner.id].status], ['reported', 'late', 'reported']);
  assert.equal(shop.walletOf(mcOf('Spozniony')), null);

  // an old reroll nobody wrote down: three winners of a one-winner giveaway
  const unclear = won([winner.id, member().id, member().id], { hammers: 100, prize: '100 młotków' });
  unclear.winnersCount = 1;
  delete unclear.rerolledOut;
  const u = await prizes.claim({ guildId: guild.id, userId: winner.id, giveawayId: unclear.id, nick: 'Niejasny', direct: true });
  assert.deepEqual([u.result, u.why], ['ticket', 'rerolled-unclear']);
  assert.equal(shop.walletOf(mcOf('Niejasny')), null);
});

test('the bot stopped between the wallet and the claim record: the next try pays nothing more and names the first account', async () => {
  guild = await fakes.server({});
  mojang();
  const winner = member();
  const gw = won([winner.id], { hammers: 350, prize: '350 młotków' });
  const first = await prizes.claim({ guildId: guild.id, userId: winner.id, giveawayId: gw.id, nick: 'Pierwszy', direct: true });
  assert.equal(first.result, 'granted');
  delete gw.claims; // db.json was not written before the stop – web.json was
  const again = await prizes.claim({ guildId: guild.id, userId: winner.id, giveawayId: gw.id, nick: 'Drugi', direct: true });
  assert.deepEqual([again.result, again.again, again.hammers, again.nick, again.balance], ['granted', true, 350, 'Pierwszy', 350]);
  assert.equal(shop.balanceOf(mcOf('Pierwszy')), 350);
  assert.equal(shop.walletOf(mcOf('Drugi')), null);
  assert.deepEqual([gw.claims[winner.id].nick, gw.claims[winner.id].mc], ['Pierwszy', mcOf('Pierwszy')]);
  const { wonText } = require('../src/features/giveawayprize');
  assert.match(wonText(guild, again), /są już na koncie Minecraft `Pierwszy` – drugi raz ich nie dodajemy/);
});

test('the account linked on the website is offered, never taken for granted – the winner sends it or types another', async () => {
  guild = await fakes.server({});
  mojang();
  const winner = member();
  webStore.communityPart('accounts', () => ({}))[mcOf('Polaczony')] = { discord: winner.id, name: 'Polaczony', at: 1 };
  assert.equal(prizes.linkedNick(winner.id), 'Polaczony');
  const gw = won([winner.id], { hammers: 200, prize: '200 młotków' });
  const button = await click(winner, ch('giveaways'), `gwc:claim:${gw.id}`);
  assert.match(JSON.stringify(button.state.modals[0]), /"value":"Polaczony"/);
  assert.match(JSON.stringify(button.state.modals[0]), /połączono na stronie/);
  assert.equal(gw.claims, undefined, 'showing the window pays nothing');
  assert.match(prizes.winsOverview(guild.id, winner.id).konto_minecraft_ze_strony, /^Polaczony – [\s\S]*dopiero, gdy autor to potwierdzi/);
  const paid = await click(winner, ch('giveaways'), `gwc:nick:${gw.id}`, { kind: 'modal', fields: { nick: 'InneKonto' } });
  assert.match(textOf(lastResponse(paid)), /konta Minecraft `InneKonto`/);
  assert.equal(shop.balanceOf(mcOf('InneKonto')), 200);
  assert.equal(shop.walletOf(mcOf('Polaczony')), null);
  assert.equal(prizes.winsOverview(guild.id, winner.id).konto_minecraft_ze_strony, undefined, 'nothing left to claim – no hint');
  // two accounts: none is offered
  webStore.communityPart('accounts', () => ({}))[mcOf('Drugie')] = { discord: winner.id, name: 'Drugie', at: 2 };
  assert.equal(prizes.linkedNick(winner.id), null);
  // a win without młotki: the overview is what it was
  const plain = member();
  fakes.giveaway({ prize: 'Hammer+ 30 dni', winners: [plain.id], plusDays: 30 });
  assert.deepEqual(Object.keys(prizes.winsOverview(guild.id, plain.id)), ['wygrane', 'bierze_udzial', 'ostatnie_bez_wygranej']);
  assert.match(prizes.winsOverview(guild.id, plain.id).wygrane[0].rodzaj, /^Hammer\+ 30 dni – bot wydaje kod od razu$/);
});

test('the AI in the 🎁 ticket: no nick → it asks; with the nick the bot pays and says so – the model never sets the amount', async () => {
  guild = await fakes.server();
  mojang();
  const author = member();
  const gw = won([author.id], { hammers: 1500, prize: '1500 młotków' });
  const calls = groq(
    callTools(['moje_wygrane', {}, 'c1']),
    callTools(['odbierz_nagrode', { giveawayId: gw.id }, 'c2']),
    say('Podaj proszę nick Minecraft, na który mają trafić młotki.'),
    callTools(['odbierz_nagrode', { giveawayId: gw.id, minecraftNick: 'Gracz', hammers: '999999' }, 'c3']),
    callTools(['odbierz_nagrode', { giveawayId: gw.id, minecraftNick: 'Gracz' }, 'c4']),
    say('Gotowe! Młotki są na koncie Gracz – wydasz je w Hammer Launcherze → Sklep.'),
  );
  const { channel } = await open('reward', [['Który giveaway wygrałeś/aś?', '1500 młotków']], author);
  await write(channel, author, 'chcę odebrać nagrodę');
  const overview = JSON.parse(toolMessages(calls[1]).at(-1).content);
  assert.match(overview.wygrane[0].rodzaj, /^1500 młotków \(waluta Sklepu w Hammer Launcherze\) – bot wpłaca od razu na konto Minecraft, którego nick poda autor$/);
  assert.equal(overview.wygrane[0].status, 'do odebrania');
  assert.match(toolMessages(calls[2]).at(-1).content, /Nagrodą są młotki – potrzebny jest nick Minecraft/);
  assert.equal(gw.claims, undefined);

  await write(channel, author, 'Gracz');
  assert.match(toolMessages(calls[4]).at(-1).content, /Nieznane pole: hammers/, 'an amount from the model is refused outright');
  const granted = JSON.parse(toolMessages(calls[5]).at(-1).content);
  assert.equal(granted.ok, true);
  assert.match(granted.mlotki, /^\+1500 młotków na konto Minecraft Gracz – ma ich teraz 1500\./);
  assert.match(granted.dalej, /Hammer Launcherze → Sklep/);
  assert.equal(shop.balanceOf(mcOf('Gracz')), 1500);
  assert.deepEqual([gw.claims[author.id].status, gw.claims[author.id].hammers, gw.claims[author.id].nick], ['granted', 1500, 'Gracz']);
  assert.equal(botTexts(channel).filter((t) => /Twoja nagroda: 1500 młotków/.test(t)).length, 1);
  assert.match(prizes.winsOverview(guild.id, author.id).wygrane[0].status, /^odebrana .+ – 1500 młotków wpłacone na konto Minecraft Gracz$/);
});

test('Hammer+ and młotki in one prize: the ticket hands out both for the same account – the button under the results does not', async () => {
  guild = await fakes.server({});
  mojang();
  const winner = member();
  const gw = won([winner.id], { hammers: 500, prize: 'Hammer+ 30 dni + 500 młotków', plusDays: 30 });
  assert.equal(prizes.direct(gw), false);
  const forged = await click(winner, ch('giveaways'), `gwc:nick:${gw.id}`, { kind: 'modal', fields: { nick: 'Oba' } });
  assert.match(textOf(lastResponse(forged)), /nie tylko młotki – odbiera się ją w tickecie/);
  assert.equal(gw.claims, undefined);
  assert.equal(shop.walletOf(mcOf('Oba')), null);

  const { channel } = await open('reward', [['Który giveaway wygrałeś/aś?', 'Hammer+ i młotki']], winner);
  const panel = panelOf(channel);
  assert.match(textOf(panel.body), /500 młotków od razu \+ kod Hammer\+ \(30 dni\)/);
  const ask = await click(winner, channel, `ai:claim:${gw.id}`, { message: panel });
  assert.match(JSON.stringify(ask.state.modals[0]), /Odbierz nagrodę[\s\S]*Młotki i kod Hammer\+ trafią na to konto/);
  const done = await click(winner, channel, `ai:nick:${gw.id}`, { kind: 'modal', fields: { nick: 'Oba' }, message: panel });
  assert.match(textOf(lastResponse(done)), /Gotowe! 500 młotków trafiło na konto `Oba`[\s\S]*Kod Hammer\+ jest w tickecie/);
  assert.equal(shop.balanceOf(mcOf('Oba')), 500);
  const claim = gw.claims[winner.id];
  assert.deepEqual([claim.status, claim.hammers, claim.days, claim.mc, typeof claim.codeId], ['granted', 500, 30, mcOf('Oba'), 'string']);
  const code = hammerplus.codes(guild.id).find((c) => c.id === claim.codeId);
  assert.deepEqual([code.mc, code.discordId, code.source], [mcOf('Oba'), winner.id, 'giveaway']);
  assert.ok(botTexts(channel).some((t) => /Twoja nagroda: Hammer\+ 30 dni/.test(t)) && botTexts(channel).some((t) => /Twoja nagroda: 500 młotków/.test(t)));

  // the team's part beside the młotki: paid at once, the team called for the rest
  const mixed = member();
  const nitro = won([mixed.id], { hammers: 300, prize: 'Discord Nitro + 300 młotków' });
  const t2 = await open('reward', [['Który giveaway wygrałeś/aś?', 'Nitro']], mixed);
  const r = await click(mixed, t2.channel, `ai:nick:${nitro.id}`, { kind: 'modal', fields: { nick: 'Mieszany' } });
  assert.match(textOf(lastResponse(r)), /300 młotków trafiło[\s\S]*Resztę nagrody wyda zespół/);
  assert.equal(shop.balanceOf(mcOf('Mieszany')), 300);
  assert.deepEqual([nitro.claims[mixed.id].status, nitro.claims[mixed.id].rest], ['granted', 'other']);
  assert.ok(botTexts(t2.channel).some((t) => /Wołam zespół[\s\S]*Reszta nagrody do wydania ręcznie[\s\S]*Młotki \(300\) bot już wpłacił/.test(t)));
});

test('a reroll of a giveaway with młotki: a Co-CEO may do it, a developer may not', async () => {
  guild = await fakes.server({});
  const mod = member(['member', 'coowner']);
  const dev = member(['member', 'developer']);
  const [a, b, c] = [member(), member(), member()];
  const gw = won([a.id], { hammers: 100, prize: '100 młotków' });
  gw.entries = [a.id, b.id];
  const refused = await command(dev, 'reroll', { giveaway: gw.id });
  assert.match(textOf(lastResponse(refused)), /Giveawaye mogą prowadzić tylko 👑 CEO i 🔱 Co-CEO/);
  assert.deepEqual(gw.winners, [a.id]);
  const done = await command(mod, 'reroll', { giveaway: gw.id });
  assert.match(textOf(lastResponse(done)), new RegExp(`<@${b.id}>`));
  const plain = fakes.giveaway({ prize: 'Nitro', winners: [a.id], entries: [a.id, c.id] });
  plain.channelId = ch('giveaways').id;
  assert.match(textOf(lastResponse(await command(owner(), 'reroll', { giveaway: plain.id }))), new RegExp(`<@${c.id}>`));
});
