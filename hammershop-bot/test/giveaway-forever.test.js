'use strict';

// 💎 Hammer+ forever in Discord giveaways (the owner, 17 December): a giveaway whose every prize is Hammer+ refuses a
// member who already has Hammer+ forever – it would give them nothing; from a giveaway with other prizes too (młotki, a
// look) they get the rest, never the Hammer+ part; per place they are drawn onto a place that gives more than Hammer+.
// Mojang is a fake; the wallets and the codes are the website's real store in this file's own temporary folder.
process.env.HS_TEST_PROFILE = 'launcher';

const fakes = require('./helpers/aiFakes');
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { db } = require('./helpers/setup');
const { validateMessage } = require('./helpers/fakeDiscord');
const { lastResponse, textOf } = require('./helpers/fakeInteraction');
const giveaways = require('../src/features/giveaways');
const hammerplus = require('../src/features/hammerplus');
const plusrole = require('../src/features/plusrole');
const prizes = require('../src/features/ai/prizes');
const shop = require('../src/web/shop');
const giftcodes = require('../src/web/giftcodes');
const webStore = require('../src/web/store');

const { uid, role, click } = fakes;
let guild;
const mcOf = (nick) => crypto.createHash('md5').update(nick).digest('hex');
const member = () => guild.addMember(uid(), [role('member')]);
const owner = () => guild.members.cache.get(guild.ownerId);
const ch = (key) => guild.channels.cache.get(db.channelId(guild.id, key));
const said = (i) => textOf(lastResponse(i));
test.before(() => webStore.load());

function mojang() {
  hammerplus.setFetch(async (url) => {
    const name = decodeURIComponent(String(url).split('/').pop());
    return { ok: true, status: 200, json: async () => ({ id: mcOf(name), name }) };
  });
}
/** Hammer+ forever on a Minecraft account tied to this member's Discord account (bought on the website, say). */
const forever = (who, nick) => hammerplus.grantKnown(guild.id, { mc: mcOf(nick), nick, days: 0, discordId: who.id });
/** A giveaway that ends now with these entries, drawn in their order (the first entry first). */
async function finished(options, people) {
  const { gw } = await giveaways.start(guild, owner(), { prize: '', durationMs: 3_600_000, winners: people.length, ...options });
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
  return { gw, text: textOf(body) };
}
const plusCodes = () => hammerplus.codes(guild.id).length;

test('who has Hammer+ forever: a code for their Discord, a code their launcher holds; Hammer+ with an end does not count', async () => {
  guild = await fakes.server({});
  const [a, b, c, d] = [member(), member(), member(), member()];
  forever(a, 'Wieczny');
  hammerplus.grantKnown(guild.id, { mc: mcOf('Miesieczny'), nick: 'Miesieczny', days: 30, discordId: b.id });
  hammerplus.hold(guild.id, { id: 'held-forever', mc: mcOf('Trzymany'), exp: 0 }, c.id);
  assert.deepEqual(plusrole.foreverOf(guild.id, a.id), { mc: mcOf('Wieczny'), nick: 'Wieczny' });
  assert.equal(plusrole.foreverOf(guild.id, b.id), null, '30 days – not forever');
  assert.equal(plusrole.foreverOf(guild.id, c.id).mc, mcOf('Trzymany'), 'a forever code held in their launcher');
  assert.equal(plusrole.foreverOf(guild.id, d.id), null);
});

test('a giveaway of Hammer+ only: Hammer+ forever cannot enter, is told why, and is never drawn', async () => {
  guild = await fakes.server({});
  const [wieczny, zwykly] = [member(), member()];
  forever(wieczny, 'Wieczny');
  const { gw } = await giveaways.start(guild, owner(), { prize: '', durationMs: 3_600_000, winners: 1, rewards: { all: [{ type: 'plus', days: 30 }] } });

  const no = await click(wieczny, ch('giveaways'), `gw:enter:${gw.id}`);
  assert.match(said(no), /Masz już \*\*Hammer\+ na zawsze\*\* \(konto `Wieczny`\) – a w tym giveawayu do wygrania jest tylko Hammer\+, więc nie możesz do niego dołączyć/);
  assert.match(said(no), /W giveawayu, w którym są też inne nagrody \(np\. młotki\), możesz brać udział/);
  assert.deepEqual(gw.entries, []);
  const yes = await click(zwykly, ch('giveaways'), `gw:enter:${gw.id}`);
  assert.match(said(yes), /Bierzesz udział!/);
  assert.doesNotMatch(said(yes), /na zawsze/);
  assert.deepEqual(gw.entries, [zwykly.id]);

  // got Hammer+ forever after entering: skipped at the draw
  const later = member();
  gw.entries.unshift(later.id);
  forever(later, 'Pozniej');
  const real = crypto.randomInt;
  crypto.randomInt = () => 0;
  try {
    assert.deepEqual(await giveaways.end(guild, gw), [zwykly.id]);
  } finally {
    crypto.randomInt = real;
  }

  // the older field too: Hammer+ days alone (forever here) – and a giveaway of młotki stays open to everyone
  const { gw: old } = await giveaways.start(guild, owner(), { prize: 'Hammer+ na zawsze', durationMs: 3_600_000, winners: 1, plusDays: 0 });
  assert.match(said(await click(wieczny, ch('giveaways'), `gw:enter:${old.id}`)), /nie możesz do niego dołączyć/);
  const { gw: coins } = await giveaways.start(guild, owner(), { prize: '', durationMs: 3_600_000, winners: 1, rewards: { all: [{ type: 'hammers', amount: 500 }] } });
  const entered = await click(wieczny, ch('giveaways'), `gw:enter:${coins.id}`);
  assert.match(said(entered), /Bierzesz udział!/);
  assert.doesNotMatch(said(entered), /Hammer\+/, 'no Hammer+ in it – nothing to say');
});

test('Hammer+ and młotki: Hammer+ forever enters and wins the młotki only – no code, said on the card and at the claim', async () => {
  guild = await fakes.server({});
  mojang();
  const [wieczny, zwykly] = [member(), member()];
  forever(wieczny, 'Wieczny');
  const spec = { all: [{ type: 'plus', days: 30 }, { type: 'hammers', amount: 500 }] };
  const { gw: open } = await giveaways.start(guild, owner(), { prize: '', durationMs: 3_600_000, winners: 2, rewards: spec });
  const entered = await click(wieczny, ch('giveaways'), `gw:enter:${open.id}`);
  assert.match(said(entered), /Bierzesz udział![\s\S]*Masz już Hammer\+ na zawsze – jeśli wygrasz, dostaniesz resztę nagrody \(np\. młotki\), bez Hammer\+\./);

  const { gw, text } = await finished({ rewards: spec }, [wieczny, zwykly]);
  assert.match(text, /Każdy zwycięzca dostaje: \*\*Hammer\+ 30 dni · 500/);
  assert.match(text, new RegExp(`💎 <@${wieczny.id}> ma już Hammer\\+ na zawsze – dostaje resztę nagrody, bez Hammer\\+\\.`));
  assert.deepEqual(giveaways.rewardsFor(gw, wieczny.id).map((p) => p.type), ['hammers']);
  assert.deepEqual(giveaways.rewardsFor(gw, zwykly.id).map((p) => p.type), ['plus', 'hammers']);

  const codes = plusCodes();
  const r = await click(wieczny, ch('giveaways'), `gwc:nick:${gw.id}`, { kind: 'modal', fields: { nick: 'Wieczny' } });
  assert.match(said(r), /\*\*\+500 młotków\*\*/);
  assert.match(said(r), /💎 Hammer\+ z tej nagrody pomijamy – masz go już \*\*na zawsze\*\*/);
  assert.doesNotMatch(said(r), /kod jest przypisany/);
  assert.equal(plusCodes(), codes, 'no Hammer+ code issued');
  assert.equal(shop.balanceOf(mcOf('Wieczny')), 500);
  assert.equal(gw.claims[wieczny.id].plusSkipped, true);
  assert.equal(gw.claims[wieczny.id].parts.plus, undefined);

  // the other winner gets both
  const other = await click(zwykly, ch('giveaways'), `gwc:nick:${gw.id}`, { kind: 'modal', fields: { nick: 'Zwykly' } });
  assert.match(said(other), /💎 \*\*Hammer\+ 30 dni\*\* – kod jest przypisany/);
  assert.equal(plusCodes(), codes + 1);
});

test('as a gift code: the code of a Hammer+ forever winner holds the rest only', async () => {
  guild = await fakes.server({});
  const wieczny = member();
  forever(wieczny, 'Wieczny');
  const { gw } = await finished({ rewards: { all: [{ type: 'plus', days: 0 }, { type: 'hammers', amount: 750 }] }, asCode: true }, [wieczny]);
  const r = await click(wieczny, ch('giveaways'), `gwc:claim:${gw.id}`);
  assert.match(said(r), /kod-prezent/);
  assert.match(said(r), /Co w nim jest:\*\* 750 młotków\.\n💎 Hammer\+ z tej nagrody pomijamy/);
  const gift = giftcodes.usedBy(gw.claims[wieczny.id].giftId, { code: true });
  assert.ok(gift.code);
  assert.equal(gw.claims[wieczny.id].plusSkipped, true);
});

test('per place: Hammer+ forever goes onto a place with more than Hammer+; with no such place left they are not drawn', async () => {
  guild = await fakes.server({});
  const [f1, f2, n1] = [member(), member(), member()];
  forever(f1, 'Wieczny1');
  forever(f2, 'Wieczny2');
  const spec = { places: [[{ type: 'plus', days: 0 }], [{ type: 'hammers', amount: 1000 }]] };

  // drawn first, but the 1st place is Hammer+ only: the places are swapped with the other winner
  const { gw, text } = await finished({ rewards: spec }, [f1, n1]);
  assert.deepEqual([gw.place[f1.id], gw.place[n1.id]], [2, 1]);
  assert.match(text, new RegExp(`🥇 \\*\\*1\\. miejsce:\\*\\* <@${n1.id}> – Hammer\\+ na zawsze`));
  assert.match(text, new RegExp(`🥈 \\*\\*2\\. miejsce:\\*\\* <@${f1.id}> – 1000`));
  assert.doesNotMatch(text, /ma już Hammer\+ na zawsze/, 'nothing of theirs is left out');

  // two with Hammer+ forever and one place with młotki: only one of them can win
  const { gw: two } = await finished({ rewards: spec, winners: 2 }, [f1, f2, n1]);
  assert.deepEqual(two.winners, [f1.id, n1.id]);
  assert.deepEqual([two.place[f1.id], two.place[n1.id]], [2, 1]);
});

test('a Hammer+-only prize and Hammer+ forever after the draw: nothing to claim, said kindly; no button panel for it', async () => {
  guild = await fakes.server({});
  mojang();
  const w = member();
  const { gw } = await finished({ rewards: { all: [{ type: 'plus', days: 30 }] } }, [w]);
  forever(w, 'Pozniej');
  const codes = plusCodes();
  const r = await click(w, ch('giveaways'), `gwc:claim:${gw.id}`);
  assert.match(said(r), /Masz już \*\*Hammer\+ na zawsze\*\*, a nagrodą za Twoje miejsce w tym giveawayu był tylko Hammer\+ – nic by Ci nie dał/);
  assert.equal(plusCodes(), codes);
  assert.equal(gw.claims?.[w.id], undefined, 'nothing written – the team can reroll');
  assert.deepEqual(prizes.claimable(guild.id, w.id), []);
  assert.match(prizes.describeGiveaway(gw, w.id), /autor ma już Hammer\+ na zawsze – nic do wydania/);
});

test('older giveaways: młotki with Hammer+ days – Hammer+ forever gets the młotki, no code, nothing for the team', async () => {
  guild = await fakes.server({});
  mojang();
  const w = member();
  forever(w, 'Wieczny');
  const { gw } = await giveaways.start(guild, owner(), { prize: '300 młotków + Hammer+ 30 dni', durationMs: 3_600_000, winners: 1, hammers: 300, plusDays: 30 });
  assert.deepEqual([gw.hammers, gw.plusDays, gw.rewards], [300, 30, undefined]);
  gw.entries = [w.id];
  await giveaways.end(guild, gw);
  const codes = plusCodes();
  const r = await prizes.claim({ guildId: guild.id, userId: w.id, giveawayId: gw.id, nick: 'Wieczny' });
  assert.equal(r.result, 'granted');
  assert.deepEqual([r.hammers, r.rest, r.code, r.plusSkipped], [300, null, undefined, true]);
  assert.equal(plusCodes(), codes);
  assert.equal(gw.claims[w.id].plusSkipped, true);
  assert.match(require('../src/features/giveawayprize').wonText(guild, r), /Hammer\+ z tej nagrody pomijamy/);
});
