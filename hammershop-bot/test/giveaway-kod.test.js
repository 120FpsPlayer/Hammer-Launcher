'use strict';

// 🎁 „Nagroda jako kod” in a Discord giveaway (Hammer Launcher's server): the winner gets a one-use gift code with the
// prizes of their place (src/web/giftcodes.js) – on screen and by DM, no Minecraft nick – and types it in Hammer
// Launcher (Skórka → „Mam kod”). The same code whatever route asks again (the button, the 🎁 ticket, the AI); the new
// default of /giveaway, the panel and Hammer AI, while giveaways made before keep the nick. Mojang and the AI are
// fakes; the codes and the wallets are the website's real store in this file's own temporary folder.
process.env.HS_TEST_PROFILE = 'launcher';

const fakes = require('./helpers/aiFakes');
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { db } = require('./helpers/setup');
const { validateMessage } = require('./helpers/fakeDiscord');
const { createInteraction, lastResponse, textOf, customIds } = require('./helpers/fakeInteraction');
const handle = require('../src/handlers/interactions');
const giveaways = require('../src/features/giveaways');
const prizes = require('../src/features/ai/prizes');
const shop = require('../src/web/shop');
const giftcodes = require('../src/web/giftcodes');
const webStore = require('../src/web/store');

const { uid, role, groq, say, callTools, open, botTexts, panelOf, toolMessages, click } = fakes;
let guild;
const mcOf = (nick) => crypto.createHash('md5').update(nick).digest('hex');
const member = (roles = ['member']) => guild.addMember(uid(), roles.map((k) => role(k)));
const owner = () => guild.members.cache.get(guild.ownerId);
const ch = (key) => guild.channels.cache.get(db.channelId(guild.id, key));
const logLines = () => ch('serverLogs').messageList.map((m) => textOf(m.body));
const codeIn = (text) => /HG-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}/.exec(text)?.[0] ?? null;
const command = async (who, subcommand, options) => {
  const i = createInteraction({ guild, member: who, kind: 'command', commandName: 'giveaway', subcommand, options });
  await handle(i, fakes.commands);
  return i;
};
test.before(() => webStore.load()); // the codes and the wallets live with the website

/** A giveaway that ends now – entries: the members given, the first entry wins the 1st place. */
async function finished(options, people, { winners = people.length } = {}) {
  const { gw } = await giveaways.start(guild, owner(), { prize: '', durationMs: 3_600_000, winners, ...options });
  gw.entries = people.map((p) => p.id);
  const real = crypto.randomInt;
  crypto.randomInt = () => 0;
  try {
    await giveaways.end(guild, gw);
  } finally {
    crypto.randomInt = real;
  }
  const body = ch('giveaways').messageList.at(-1).body;
  validateMessage(body, guild);
  return { gw, body, text: textOf(body) };
}

test('the button under the results gives each winner their own code – no nick, on screen and by DM, the same code when asked again', async () => {
  guild = await fakes.server({});
  const [first, second, loser] = [member(), member(), member()];
  const spec = { places: [[{ type: 'hammers', amount: 1000 }, { type: 'thing', key: 'wings/dragon' }]], all: [{ type: 'plus', days: 30 }] };
  const { gw, body, text } = await finished({ rewards: spec, asCode: true }, [first, second]);
  assert.equal(gw.asCode, true);
  assert.match(textOf(giveaways.card(guild, gw)), /Zwycięzca dostanie kod-prezent – wpisze go w Hammer Launcherze: Skórka → „Mam kod”/);
  assert.match(text, /🥇 \*\*1\. miejsce:\*\* <@\d+> – 1000 (?:🔨|<:hs_mlotek:\d+>) · Skrzydła: Smocze/);
  assert.match(text, /Kliknij \*\*Odbierz nagrodę\*\* – dostaniesz \*\*kod-prezent\*\*[\s\S]*Nick nie jest potrzebny/);
  assert.ok(customIds(body).includes(`gwc:claim:${gw.id}`));
  const before = logLines().length;

  const no = await click(loser, ch('giveaways'), `gwc:claim:${gw.id}`);
  assert.match(textOf(lastResponse(no)), /dla zwycięzców tego giveawayu/);

  const dms = guild.dms.length;
  const got = await click(first, ch('giveaways'), `gwc:claim:${gw.id}`);
  assert.equal(got.state.modals.length, 0, 'no window asking for a nick');
  const said = textOf(lastResponse(got));
  assert.match(said, /Nagroda odebrana[\s\S]*Twój \*\*kod-prezent\*\*:\n```\nHG-/);
  assert.match(said, /\*\*Co w nim jest:\*\* 1000 młotków, Skrzydła: Smocze\./);
  assert.match(said, /Skórka → „Mam kod”[\s\S]*Kod działa raz, na jednym koncie/);
  assert.match(said, /wysłaliśmy Ci też w wiadomości prywatnej/);
  const code = codeIn(said);
  assert.ok(code);
  const dm = guild.dms.slice(dms).find((d) => d.to === first.id);
  assert.ok(JSON.stringify(dm.payload).includes(code), 'the same code by DM');
  // nothing was given to any account yet – the code does it
  const claim = gw.claims[first.id];
  assert.deepEqual([claim.status, claim.place, claim.route, claim.dm, Boolean(claim.giftId), claim.nick], ['granted', 1, 'button', true, true, undefined]);
  const gift = giftcodes.byId(claim.giftId);
  assert.deepEqual([gift.code, gift.maxUses, gift.source.kind], [code, 1, 'giveaway']);
  const line = logLines().slice(before).join('\n');
  assert.match(line, /kod-prezent wydany[\s\S]*jako \*\*kod-prezent\*\*: 1000 młotków, Skrzydła: Smocze · przycisk pod wynikami/);
  assert.equal(line.includes(code), false, 'never the code in the log');

  // the 2nd winner: „Pozostali” – their own code with their own prize
  const other = textOf(lastResponse(await click(second, ch('giveaways'), `gwc:claim:${gw.id}`)));
  assert.match(other, /\*\*Co w nim jest:\*\* Hammer\+ 30 dni\./);
  assert.notEqual(codeIn(other), code);

  // asked again: the same code, nothing new made
  const again = textOf(lastResponse(await click(first, ch('giveaways'), `gwc:claim:${gw.id}`)));
  assert.match(again, new RegExp(`już odebrana – Twój kod-prezent:\\n\`\`\`\\n${code}`));
  assert.equal(giftcodes.list().filter((g) => g.source?.key?.includes(gw.id)).length, 2);

  // typed in the launcher on any account: everything lands there; the winner's status says so
  const used = await giftcodes.redeem(code, { mc: mcOf('Smok'), name: 'Smok' });
  assert.equal(used.result.hammers.amount, 1000);
  assert.ok(shop.walletOf(mcOf('Smok')).owned['wings/dragon']);
  assert.match(textOf(lastResponse(await click(first, ch('giveaways'), `gwc:claim:${gw.id}`))), new RegExp(`kod-prezent \`${code}\` został wpisany na koncie Minecraft \`Smok\``));
  assert.match(prizes.claimStatus(gw, first.id), /kod-prezent wydany[\s\S]*już wpisany na koncie Minecraft Smok/);
  const listed = (await giveaways.overview(guild)).find((g) => g.id === gw.id);
  assert.equal(listed.asCode, true);
  assert.deepEqual(listed.winners.find((w) => w.id === first.id).claim.gift, { used: true, nick: 'Smok', at: used.use.at, done: true });
  assert.equal(JSON.stringify(listed).includes(code), false, 'the panel list leaves the code out');
});

test('the 🎁 ticket gives the same code – no nick, in the ticket and by DM', async () => {
  guild = await fakes.server({});
  const winner = member();
  const { gw } = await finished({ rewards: { all: [{ type: 'thing', key: 'halo/halofire' }] }, hammers: 50, asCode: true }, [winner]);
  assert.deepEqual(gw.rewards.all.map((p) => p.type), ['hammers', 'thing'], 'młotki given beside the list join it');
  const { channel } = await open('reward', [['Który giveaway wygrałeś/aś?', 'aureola']], winner);
  const panel = panelOf(channel);
  assert.match(textOf(panel.body), /kod-prezent od razu \(50 młotków \+ Aureola: Ognista\)/);
  const done = await click(winner, channel, `ai:claim:${gw.id}`, { message: panel });
  assert.equal(done.state.modals.length, 0, 'no nick');
  assert.match(textOf(lastResponse(done)), /Gotowe! Twój kod-prezent jest w tickecie i w Twoich wiadomościach prywatnych/);
  const notice = botTexts(channel).find((t) => t.startsWith('## 🎁 Twoja nagroda\n'));
  const code = codeIn(notice);
  assert.ok(code, 'the code in the ticket');
  assert.equal(gw.claims[winner.id].ticket, channel.id);
  // the button under the results says the same
  assert.match(textOf(lastResponse(await click(winner, ch('giveaways'), `gwc:claim:${gw.id}`))), new RegExp(code));

});

test('the AI in the 🎁 ticket: odbierz_nagrode without a nick gives the code – the model gets only words', async () => {
  guild = await fakes.server();
  const w2 = member();
  const second = await finished({ rewards: { all: [{ type: 'hammers', amount: 75 }] }, asCode: true }, [w2]);
  const calls = groq(callTools(['moje_wygrane', {}, 'c1']), callTools(['odbierz_nagrode', { giveawayId: second.gw.id }, 'c2']), say('Gotowe – kod jest wyżej.'));
  const t2 = await open('reward', [['Który giveaway wygrałeś/aś?', 'młotki']], w2);
  await fakes.write(t2.channel, w2, 'Wygrałem młotki');
  const wins = JSON.parse(toolMessages(calls[1])[0].content);
  assert.match(wins.wygrane[0].rodzaj, /^75 młotków – jako kod-prezent: bot daje go od razu[\s\S]*nick nie jest potrzebny/);
  const answer = JSON.parse(toolMessages(calls[2]).at(-1).content);
  assert.match(answer.wydano, /Kod-prezent \(75 młotków\) – bot wysłał go w tickecie/);
  assert.equal(JSON.stringify(answer).includes('HG-'), false, 'the model never gets the code');
  assert.ok(codeIn(botTexts(t2.channel).find((t) => t.startsWith('## 🎁 Twoja nagroda\n'))));
});

test('„Nagroda jako kod” is the new default of /giveaway – as_code: false keeps the nick; older giveaways keep it too', async () => {
  guild = await fakes.server({});
  const started = await command(owner(), 'start', { prize: 'Paczka', duration: '1h', hammers: 300 });
  assert.match(textOf(lastResponse(started)), /Bot wyda sam – jako kod-prezent do wpisania w launcherze/);
  const of = (prize) => giveaways.all(guild.id).find((g) => g.prize === prize); // (by the name: both can be made in one millisecond)
  const gw = of('Paczka');
  assert.deepEqual([gw.asCode, gw.hammers, gw.rewards.all], [true, null, [{ type: 'hammers', amount: 300 }]]);

  await command(owner(), 'start', { prize: 'Stare zasady', duration: '1h', hammers: 300, as_code: false });
  const plain = of('Stare zasady');
  assert.deepEqual([plain.asCode, plain.hammers], [undefined, 300], 'the nick, as before');

  // a giveaway made before (no asCode): the winner still names the account
  const winner = member();
  const { gw: old } = await finished({ rewards: { all: [{ type: 'hammers', amount: 20 }] } }, [winner]);
  const button = await click(winner, ch('giveaways'), `gwc:claim:${old.id}`);
  assert.equal(button.state.modals.length, 1, 'the nick window');

  // a giveaway with no prize the bot gives: nothing to make a code of – the team, as before
  const { gw: nitro } = await finished({ prize: 'Discord Nitro', asCode: true }, [member()]);
  assert.equal(nitro.asCode, undefined);
});
