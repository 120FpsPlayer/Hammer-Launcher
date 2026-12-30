'use strict';

// 🎁 Any prize in a Discord giveaway (Hammer Launcher's server): młotki, Hammer+ and every look of the Sklep or an item
// on a code, the same for everyone or per place, handed out by the bot to the Minecraft account the winner names –
// each part once, by the button under the results or in the 🎁 ticket. Mojang and the AI are fakes; the wallets and
// the codes are the website's real store in this file's own temporary folder.
process.env.HS_TEST_PROFILE = 'launcher';

const fakes = require('./helpers/aiFakes');
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { db } = require('./helpers/setup');
const { validateMessage } = require('./helpers/fakeDiscord');
const { createInteraction, lastResponse, textOf, customIds } = require('./helpers/fakeInteraction');
const handle = require('../src/handlers/interactions');
const { env } = require('../src/env');
const giveaways = require('../src/features/giveaways');
const rewards = require('../src/features/giveawayrewards');
const hammerplus = require('../src/features/hammerplus');
const prizes = require('../src/features/ai/prizes');
const shop = require('../src/web/shop');
const codes = require('../src/web/codes');
const webStore = require('../src/web/store');

const { uid, role, groq, say, callTools, open, botTexts, panelOf, toolMessages, click } = fakes;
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
test.before(() => webStore.load()); // the wallets and the codes live with the website

function mojang({ gate = null } = {}) {
  hammerplus.setFetch(async (url) => {
    const name = decodeURIComponent(String(url).split('/').pop());
    if (gate) await gate;
    return { ok: true, status: 200, json: async () => ({ id: mcOf(name), name }) };
  });
}
/** A giveaway with picked prizes that ends now – entries: the members given; returns the giveaway and its results card. */
async function finished(spec, people, { winners = people.length, prize = '' } = {}) {
  const { gw } = await giveaways.start(guild, owner(), { prize, durationMs: 3_600_000, winners, rewards: spec });
  gw.entries = people.map((p) => p.id);
  // a fixed draw order: the first entry is the 1st place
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
/** An item on a code, made like the panel's „Kody” makes it. */
function item(fields) {
  return codes.addItem({ type: 'cosmetic', slot: 'hat', ref: 'crown', name: 'Korona OG', og: true, ...fields }, guild.ownerId);
}

test('the list is built from the catalogue each time: every look of the Sklep, the items on a code, a new kind by itself', async () => {
  guild = await fakes.server({});
  const list = rewards.things();
  assert.deepEqual(list.filter((t) => t.group !== 'item' && !t.earned).map((t) => t.key), shop.FOR_SALE.map((e) => e.key), 'every thing of the Sklep, in its order');
  assert.deepEqual(list.filter((t) => t.earned).map((t) => t.key), codes.EARNED_TITLES.map((id) => `title/${id}`), 'and the titles nobody sells – a prize may give one');
  assert.ok(!list.some((t) => t.key.startsWith('sky/')), 'skies are not sold – Hammer+ gives them');
  assert.ok(list.find((t) => t.key === 'cape/gold').picture.startsWith('/assets/launcher/cape-gold.png'), 'a picture where the website has one');
  assert.equal(list.find((t) => t.key === 'cape/galaxy').moving, true);
  const groups = rewards.groups(list).map((g) => g.id);
  assert.deepEqual(groups, [...new Set(shop.FOR_SALE.map((e) => e.kind))]);

  // an item made in „Kody” is there at once; a sold-out one is not
  const crown = item({ code: 'KORONA1', maxPeople: 2 });
  const gone = item({ code: 'KORONA2', name: 'Pusta', maxPeople: 1 });
  gone.owners.push({ mc: mcOf('Ktos'), nick: 'Ktos', at: 1, n: 1, until: null });
  const now = rewards.things();
  assert.deepEqual(now.find((t) => t.key === `item/${crown.id}`).item, { type: 'cosmetic', typeName: 'Czapka', code: 'KORONA1', og: true, left: 2, active: true });
  assert.equal(now.find((t) => t.key === `item/${gone.id}`), undefined, 'sold out – not offered');
  assert.equal(rewards.groups(now).at(-1).name, 'Przedmioty na kod');

  // a kind the shop gets later (another helper adds item skins): it is on the list without a change here
  const saved = { FOR_SALE: shop.FOR_SALE, KINDS: shop.KINDS, labelOf: shop.labelOf, basePrice: shop.basePrice };
  try {
    shop.KINDS = { ...saved.KINDS, itemskin: { name: 'Skórka przedmiotu', price: 250 } };
    shop.FOR_SALE = [...saved.FOR_SALE, { key: 'itemskin/fire_sword', kind: 'itemskin', id: 'fire_sword', name: 'Ognisty miecz', priceKind: 'itemskin', sale: true }];
    shop.labelOf = (e) => (e.kind === 'itemskin' ? `Skórka przedmiotu: ${e.name}` : saved.labelOf(e));
    shop.basePrice = (e) => (e.kind === 'itemskin' ? 250 : saved.basePrice(e));
    const later = rewards.things();
    const sword = later.find((t) => t.key === 'itemskin/fire_sword');
    assert.deepEqual([sword.groupName, sword.label, sword.price, sword.icon], ['Skórka przedmiotu', 'Skórka przedmiotu: Ognisty miecz', 250, '🎁']);
    assert.ok(rewards.groups(later).some((g) => g.id === 'itemskin'));
    assert.deepEqual(rewards.resolve('ognisty miecz', later).part, { type: 'thing', key: 'itemskin/fire_sword', name: 'Skórka przedmiotu: Ognisty miecz' });
  } finally {
    Object.assign(shop, saved);
  }
  for (const i of [crown, gone]) codes.removeItem(i.id);
});

test('checking a prize list: combined, per place, and every mistake said in Polish', async () => {
  guild = await fakes.server({});
  const clean = (spec, winners = 3) => rewards.clean(spec, { winners });
  assert.equal(clean(null), null);
  assert.equal(clean({ all: [] }), null, 'no prize the bot gives – a giveaway as before');
  const mixed = clean({ all: [{ type: 'thing', key: 'cape/gold' }, { type: 'hammers', amount: '1000' }, { type: 'plus', days: 30 }] });
  assert.deepEqual(mixed.all, [{ type: 'plus', days: 30 }, { type: 'hammers', amount: 1000 }, { type: 'thing', key: 'cape/gold', name: 'Peleryna: Złota' }], 'Hammer+, młotki, then the looks');
  assert.equal(rewards.nameOf(mixed), 'Hammer+ 30 dni + 1000 młotków + Peleryna: Złota');
  assert.equal(rewards.summary(mixed, 3), 'Każdy zwycięzca: Hammer+ 30 dni + 1000 🔨 + Peleryna: Złota');
  assert.equal(rewards.hammersTotal(mixed, 3), 3000);

  const places = clean({ places: [[{ type: 'plus', days: 0 }, { type: 'hammers', amount: 5000 }], [{ type: 'thing', key: 'wings/angel' }]], all: [{ type: 'hammers', amount: 500 }] }, 4);
  assert.deepEqual(rewards.lines(places, 4).map((l) => [l.label, l.parts.map(rewards.partLabel).join(' + ')]), [
    ['1. miejsce', 'Hammer+ na zawsze + 5000 🔨'], ['2. miejsce', 'Skrzydła: Anielskie'], ['Pozostali', '500 🔨'],
  ]);
  assert.deepEqual([rewards.forPlace(places, 1).length, rewards.forPlace(places, 2)[0].key, rewards.forPlace(places, 3)[0].amount, rewards.forPlace(places, 9)[0].amount], [2, 'wings/angel', 500, 500]);
  assert.equal(rewards.hammersTotal(places, 4), 6000);
  assert.equal(rewards.nameOf(places), 'Hammer+ na zawsze + 5000 młotków i więcej');
  assert.equal(rewards.onlyHammers(places), false);
  assert.equal(rewards.onlyHammers(clean({ places: [[{ type: 'hammers', amount: 9 }]], all: [{ type: 'hammers', amount: 1 }] })), true);

  for (const [spec, winners, re] of [
    [{ all: [{ type: 'hammers', amount: 0 }] }, 1, /Nagroda: młotki – liczba całkowita od 1 do 100[\s\u00a0]000/],
    [{ all: [{ type: 'hammers', amount: 100_001 }] }, 1, /od 1 do 100[\s\u00a0]000/],
    [{ all: [{ type: 'plus', days: 3651 }] }, 1, /Hammer\+ – od 0 \(na zawsze\) do 3650 dni/],
    [{ all: [{ type: 'thing', key: 'cape/nie-ma' }] }, 1, /tego nie ma już w Sklepie/],
    [{ all: [{ type: 'smok' }] }, 1, /nieznany rodzaj nagrody/],
    [{ all: [{ type: 'hammers', amount: 1 }, { type: 'hammers', amount: 2 }] }, 1, /młotki są dwa razy/],
    [{ all: [{ type: 'thing', key: 'cape/gold' }, { type: 'thing', key: 'cape/gold' }] }, 1, /„Peleryna: Złota” jest dwa razy/],
    [{ all: Array.from({ length: 6 }, (_, i) => ({ type: 'thing', key: shop.BUILT_IN[i].key })) }, 1, /najwyżej 5 nagród/],
    [{ places: [[{ type: 'hammers', amount: 1 }], [{ type: 'hammers', amount: 1 }]] }, 1, /dla 2 miejsc, a zwycięzców jest 1/],
    [{ places: [[{ type: 'hammers', amount: 1 }], []] }, 3, /2\. miejsce nie ma nagrody/],
    [{ places: [[{ type: 'hammers', amount: 1 }]] }, 3, /Zwycięzcy od 2\. miejsca nie dostaliby niczego/],
    [{ places: Array.from({ length: 11 }, () => [{ type: 'hammers', amount: 1 }]) }, 20, /najwyżej 10 miejsc/],
    [{ all: 'cape/gold' }, 1, /nieczytelna/],
  ]) assert.throws(() => clean(spec, winners), re, JSON.stringify(spec));

  // a numbered item: enough pieces for every winner who would get it?
  const og = item({ code: 'OGTRZY', maxPeople: 2 });
  assert.throws(() => clean({ all: [{ type: 'thing', key: `item/${og.id}` }] }, 3), /„Korona OG”: zostało 2 sztuki, a dostać mają go 3 zwycięzców/);
  assert.ok(clean({ places: [[{ type: 'thing', key: `item/${og.id}` }]], all: [{ type: 'hammers', amount: 5 }] }, 3));
  codes.removeItem(og.id);

  // by name – Hammer AI and /giveaway
  const r = (text) => rewards.resolve(text).part;
  assert.deepEqual(r('1 000 młotków'), { type: 'hammers', amount: 1000 });
  assert.deepEqual(r('mlotki:250'), { type: 'hammers', amount: 250 });
  assert.deepEqual(r('Hammer+ na zawsze'), { type: 'plus', days: 0 });
  assert.deepEqual(r('hammer+ 2 miesiące'), { type: 'plus', days: 60 });
  assert.deepEqual(r('plus:7'), { type: 'plus', days: 7 });
  assert.deepEqual(r('cape/gold'), { type: 'thing', key: 'cape/gold', name: 'Peleryna: Złota' });
  assert.deepEqual(r('anielskie skrzydła'), { type: 'thing', key: 'wings/angel', name: 'Skrzydła: Anielskie' });
  assert.match(rewards.resolve('złota').error, /pasuje do kilku rzeczy/);
  assert.ok(rewards.resolve('złota').candidates.some((c) => /Aureola: Złota \(halo\/halo\)/.test(c)));
  assert.match(rewards.resolve('betonowa poduszka').error, /Nie znam nagrody „betonowa poduszka”/);
  assert.deepEqual(rewards.resolveList('Hammer+ 30 dni + 1000 młotków, Peleryna: Złota').parts.map(rewards.partKey), ['plus', 'hammers', 'cape/gold']);
  const p = rewards.resolvePlaces('1: Hammer+ na zawsze + 5000 młotków; 2. miejsce: Skrzydła: Anielskie');
  assert.deepEqual(p.places.map((s) => s.map(rewards.partKey)), [['plus', 'hammers'], ['wings/angel']]);
  assert.match(rewards.resolvePlaces('1: cape/gold; 3: cape/royal').error, /Brakuje 2\. miejsca/);
});

test('the cards: what each winner gets on the giveaway card and the results card – „Odbierz nagrodę”, or „Odbierz młotki” for młotki only', async () => {
  guild = await fakes.server({});
  const spec = { all: [{ type: 'plus', days: 30 }, { type: 'hammers', amount: 1000 }, { type: 'thing', key: 'cape/gold' }] };
  const { gw } = await giveaways.start(guild, owner(), { prize: '', durationMs: 3_600_000, winners: 2, rewards: spec });
  assert.deepEqual([gw.prize, gw.hammers, gw.plusDays, gw.winnersCount], ['Hammer+ 30 dni + 1000 młotków + Peleryna: Złota', null, null, 2]);
  const card = ch('giveaways').messageList.at(-1).body;
  validateMessage(card, guild);
  assert.match(textOf(card), /# .+ Hammer\+ 30 dni \+ 1000 młotków \+ Peleryna: Złota\n🎁 \*\*Każdy zwycięzca dostaje:\*\* Hammer\+ 30 dni · 1000 (?:🔨|<:hs_mlotek:\d+>) · Peleryna: Złota\n-# Bot wyda nagrodę sam – na konto Minecraft, które poda zwycięzca\./);
  delete db.guild(guild.id).giveaways[gw.id];

  const [a, b, c] = [member(), member(), member()];
  const perPlace = await finished({ places: [[{ type: 'plus', days: 0 }, { type: 'hammers', amount: 5000 }], [{ type: 'thing', key: 'wings/angel' }]], all: [{ type: 'hammers', amount: 500 }] }, [a, b, c], { prize: 'Wielki finał' });
  assert.match(perPlace.text, /🥇 \*\*1\. miejsce:\*\* <@\d+> – Hammer\+ na zawsze · 5000 (?:🔨|<:hs_mlotek:\d+>)\n🥈 \*\*2\. miejsce:\*\* <@\d+> – Skrzydła: Anielskie\n🎁 \*\*Pozostały:\*\* <@\d+> – 500 (?:🔨|<:hs_mlotek:\d+>)/);
  assert.match(perPlace.text, /Kliknij \*\*Odbierz nagrodę\*\* i podaj swój nick Minecraft \(Java Edition\)[\s\S]*48 godzin/);
  assert.deepEqual(customIds(perPlace.body), [`gwc:claim:${perPlace.gw.id}`], 'the same custom id as the cards posted before');
  assert.match(JSON.stringify(perPlace.body), /"label":"Odbierz nagrodę"/);
  assert.deepEqual(Object.values(perPlace.gw.place).sort(), [1, 2, 3]);

  const coins = await finished({ places: [[{ type: 'hammers', amount: 900 }]], all: [{ type: 'hammers', amount: 100 }] }, [member(), member()]);
  assert.match(JSON.stringify(coins.body), /"label":"Odbierz młotki"/);
  assert.match(coins.text, /Kliknij \*\*Odbierz młotki\*\*/);

  // the most that fits: 10 places of 5 prizes each and 20 winners still make cards Discord takes
  const five = shop.BUILT_IN.slice(0, 5).map((e) => ({ type: 'thing', key: e.key }));
  const crowd = Array.from({ length: 20 }, () => member());
  const big = await finished({ places: Array.from({ length: 10 }, () => five), all: five }, crowd, { prize: 'Maksimum' });
  assert.ok(big.text.length <= 4000);
  const running = await giveaways.start(guild, owner(), { prize: 'Maksimum', durationMs: 3_600_000, winners: 20, rewards: { places: Array.from({ length: 10 }, () => five), all: five }, description: 'x'.repeat(600) });
  validateMessage(ch('giveaways').messageList.at(-1).body, guild);
  delete db.guild(guild.id).giveaways[running.gw.id];
});

test('the button hands out everything for the place once – młotki, a look, an item on a code, Hammer+ – the launcher sees it', async () => {
  guild = await fakes.server({});
  mojang();
  const og = item({ code: 'KORONAOG', maxPeople: 5, active: false });
  const spec = { all: [{ type: 'hammers', amount: 1200 }, { type: 'thing', key: 'cape/gold' }, { type: 'thing', key: 'trail/rainbow' }, { type: 'thing', key: `item/${og.id}` }, { type: 'plus', days: 30 }] };
  const winner = member();
  const loser = member();
  const { gw, text } = await finished(spec, [winner]);
  assert.match(text, /Zwycięzca dostaje: \*\*Hammer\+ 30 dni · 1200 (?:🔨|<:hs_mlotek:\d+>) · Peleryna: Złota · Smuga: Tęcza · Korona OG\*\*/);
  const before = logLines().length;

  const no = await click(loser, ch('giveaways'), `gwc:claim:${gw.id}`);
  assert.match(textOf(lastResponse(no)), /dla zwycięzców tego giveawayu/);
  const forged = await click(loser, ch('giveaways'), `gwc:nick:${gw.id}`, { kind: 'modal', fields: { nick: 'Zlodziej' } });
  assert.match(textOf(lastResponse(forged)), /dla zwycięzców tego giveawayu/);
  assert.equal(shop.walletOf(mcOf('Zlodziej')), null);

  const button = await click(winner, ch('giveaways'), `gwc:claim:${gw.id}`);
  assert.match(JSON.stringify(button.state.modals[0]), /🎁 Odbierz nagrodę[\s\S]*Cała nagroda trafi na to konto/);
  const done = await click(winner, ch('giveaways'), `gwc:nick:${gw.id}`, { kind: 'modal', fields: { nick: 'Wygrany' } });
  const said = textOf(lastResponse(done));
  assert.match(said, /Nagroda odebrana/);
  assert.match(said, /💎 \*\*Hammer\+ 30 dni\*\* – kod jest przypisany do tego konta[\s\S]*```\n[\w.-]+\n```\nHammer Launcher pobierze go sam/);
  assert.match(said, /\*\*\+1200 młotków\*\* – masz ich teraz \*\*1200\*\*/);
  assert.match(said, /🎁 \*\*Peleryna: Złota\*\* – jest Twoja na zawsze/);
  assert.match(said, /🎁 \*\*Korona OG\*\* \(sztuka #1\)/);
  assert.match(said, /Wszystko trafiło na konto Minecraft `Wygrany`/);
  assert.match(said, /wysłaliśmy Ci też w wiadomości prywatnej/);

  // owned exactly as if bought: the wallet, the launcher's catalogue, the mod's unlocked list, the item's owners
  const mc = mcOf('Wygrany');
  assert.equal(shop.balanceOf(mc), 1200);
  assert.ok(shop.walletOf(mc).owned['cape/gold'] && shop.walletOf(mc).owned['trail/rainbow']);
  const state = shop.stateFor({ mc, name: 'Wygrany' });
  assert.equal(state.catalogue.find((x) => x.key === 'cape/gold').owned, true);
  const unlocked = codes.unlocked(mc);
  assert.ok(unlocked.capes.includes('gold') && unlocked.trail.includes('rainbow') && unlocked.hat.includes('crown'));
  assert.deepEqual(og.owners.map((o) => [o.mc, o.n, o.until]), [[mc, 1, null]], 'an item whose code is off still goes to the winner – with its piece number');
  // Hammer+: written for the account – the launcher signed in with it fetches the very code by itself
  const claim = gw.claims[winner.id];
  const record = hammerplus.codes(guild.id).find((c) => c.id === claim.codeId);
  assert.deepEqual([record.mc, record.discordId, record.source], [mc, winner.id, 'giveaway']);
  assert.ok(hammerplus.freshCode(guild.id, mc, null).code, 'the launcher gets the code back with the account’s sign-in');
  assert.deepEqual([claim.status, claim.nick, claim.mc, claim.place, claim.route, claim.hammers, claim.days], ['granted', 'Wygrany', mc, 1, 'button', 1200, 30]);
  assert.deepEqual(Object.entries(claim.parts).map(([k, p]) => [k, p.status]), [['hammers', 'granted'], ['cape/gold', 'granted'], ['trail/rainbow', 'granted'], [`item/${og.id}`, 'granted'], ['plus', 'granted']]);
  assert.deepEqual(Object.keys(webStore.shop().prizes).filter((k) => k.includes(gw.id)).sort(), [`item/${og.id}`, 'cape/gold', 'hammers', 'trail/rainbow'].map((k) => `giveaway:${guild.id}:${gw.id}:${winner.id}:${k}`).sort());
  const lines = logLines().slice(before);
  assert.equal(lines.length, 1);
  assert.match(lines[0], new RegExp(`nagroda wydana[\\s\\S]*<@${winner.id}> odebrał\\(a\\) wygraną z giveawayu .* na konto Minecraft \`Wygrany\`: 1200 (?:🔨|<:hs_mlotek:\\d+>), Peleryna: Złota, Smuga: Tęcza, Korona OG #1, Hammer\\+ 30 dni \\(kod \`[0-9a-f]{16}\`\\) · przycisk pod wynikami`));

  // never twice: the button, another nick, the 🎁 ticket – nothing more moves
  const again = await click(winner, ch('giveaways'), `gwc:claim:${gw.id}`);
  assert.equal(again.state.modals.length, 0);
  assert.match(textOf(lastResponse(again)), /już odebrana – na konto Minecraft `Wygrany` trafiło: 1200 młotków, Peleryna: Złota, Smuga: Tęcza, Korona OG, Hammer\+ 30 dni/);
  await click(winner, ch('giveaways'), `gwc:nick:${gw.id}`, { kind: 'modal', fields: { nick: 'Drugie' } });
  assert.equal(shop.walletOf(mcOf('Drugie')), null);
  const { channel } = await open('reward', [['Który giveaway wygrałeś/aś?', 'ten duży']], winner);
  assert.match(textOf(panelOf(channel).body), /Nie znalazłem Twojej wygranej/);
  const inTicket = await click(winner, channel, `ai:claim:${gw.id}`);
  assert.match(textOf(lastResponse(inTicket)), /została już odebrana – na konto Minecraft `Wygrany` trafiło/);
  assert.equal(shop.balanceOf(mc), 1200);
  assert.equal(hammerplus.codes(guild.id).filter((c) => c.mc === mc).length, 1, 'one Hammer+ code');
  assert.equal(og.owners.length, 1);
  assert.equal(logLines().length, before + 1);
  codes.removeItem(og.id);
});

test('per place: each winner gets their own set; a reroll gives the freed place to the new winner', async () => {
  guild = await fakes.server({});
  mojang();
  const [a, b, c, d] = [member(), member(), member(), member()];
  const spec = { places: [[{ type: 'hammers', amount: 3000 }, { type: 'thing', key: 'pet/fox' }], [{ type: 'hammers', amount: 2000 }]], all: [{ type: 'thing', key: 'trail/hearts' }] };
  const { gw } = await finished(spec, [a, b, c]);
  assert.deepEqual([gw.place[a.id], gw.place[b.id], gw.place[c.id]], [1, 2, 3]);
  await click(b, ch('giveaways'), `gwc:nick:${gw.id}`, { kind: 'modal', fields: { nick: 'Drugi' } });
  assert.equal(shop.balanceOf(mcOf('Drugi')), 2000);
  assert.equal(shop.walletOf(mcOf('Drugi')).owned['pet/fox'], undefined, 'the 2nd place gets the 2nd place’s set');
  await click(c, ch('giveaways'), `gwc:nick:${gw.id}`, { kind: 'modal', fields: { nick: 'Trzeci' } });
  assert.deepEqual([shop.balanceOf(mcOf('Trzeci')), Boolean(shop.walletOf(mcOf('Trzeci')).owned['trail/hearts'])], [0, true]);

  // the 1st place did not claim: a reroll replaces them and the new winner takes the 1st place
  gw.entries.push(d.id);
  const fresh = await giveaways.end(guild, gw, { reroll: true, count: 1 });
  assert.deepEqual(fresh, [d.id]);
  assert.equal(gw.place[d.id], 1);
  assert.match(textOf(ch('giveaways').messageList.at(-1).body), new RegExp(`Nowy zwycięzca[\\s\\S]*🥇 \\*\\*1\\. miejsce:\\*\\* <@${d.id}> – 3000 (?:🔨|<:hs_mlotek:\\d+>) · Zwierzak: Lisek`));
  const out = await click(a, ch('giveaways'), `gwc:claim:${gw.id}`);
  assert.match(textOf(lastResponse(out)), /przeszła na inną osobę/);
  await click(d, ch('giveaways'), `gwc:nick:${gw.id}`, { kind: 'modal', fields: { nick: 'Nowy1' } });
  assert.deepEqual([shop.balanceOf(mcOf('Nowy1')), Boolean(shop.walletOf(mcOf('Nowy1')).owned['pet/fox'])], [3000, true]);
  const card = ch('giveaways').messageList.find((m) => m.id === gw.messageId).body;
  assert.match(textOf(card), new RegExp(`🥇 <@${d.id}> · 🥈 <@${b.id}> · 🎁 <@${c.id}>`), 'the giveaway card lists the winners by place');

  // nobody left to replace: one more winner gets the next number – „Pozostali”
  const e = member();
  gw.entries.push(e.id);
  await giveaways.end(guild, gw, { reroll: true, count: 1 });
  assert.equal(gw.place[e.id], 4);
  assert.equal(giveaways.rewardsFor(gw, e.id)[0].key, 'trail/hearts');
});

test('a look the account already has: said kindly, nothing doubled, nothing paid instead', async () => {
  guild = await fakes.server({});
  mojang();
  const mc = mcOf('Kolekcjoner');
  shop.grant({ mc, name: 'Kolekcjoner' }, 1000);
  shop.buy({ mc, name: 'Kolekcjoner' }, 'cape/royal');
  const balance = shop.balanceOf(mc);
  const bought = shop.walletOf(mc).owned['cape/royal'];
  const winner = member();
  const { gw } = await finished({ all: [{ type: 'thing', key: 'cape/royal' }, { type: 'thing', key: 'hat/crown' }] }, [winner]);
  const r = await click(winner, ch('giveaways'), `gwc:nick:${gw.id}`, { kind: 'modal', fields: { nick: 'Kolekcjoner' } });
  assert.match(textOf(lastResponse(r)), /✅ \*\*Peleryna: Królewska\*\* – to już masz na tym koncie na zawsze, więc nic nie dublujemy\.[\s\S]*🎁 \*\*Czapka: Korona\*\* – jest Twoja na zawsze/);
  assert.equal(shop.balanceOf(mc), balance, 'no młotki instead');
  assert.equal(shop.walletOf(mc).owned['cape/royal'], bought, 'the purchase stays as it was');
  assert.deepEqual(Object.values(gw.claims[winner.id].parts).map((p) => p.status), ['had', 'granted']);
  assert.match(prizes.claimStatus(gw, winner.id), /Peleryna: Królewska \(już był na koncie – nic nie dublowano\), Czapka: Korona$/);
  assert.match(logLines().at(-1), /Peleryna: Królewska \(już miał\(a\) – nic nie dodano\)/);

  // a cape a code gave for 7 days only is not „for good”: the prize makes it the account's for good
  const week = item({ code: 'TYDZIEN7', name: 'Tydzień złota', slot: 'cape', ref: 'gold', days: 7, og: false });
  codes.redeem('TYDZIEN7', { mc: mcOf('Tygodniowy'), name: 'Tygodniowy' });
  const w2 = member();
  const second = await finished({ all: [{ type: 'thing', key: 'cape/gold' }] }, [w2]);
  await click(w2, ch('giveaways'), `gwc:nick:${second.gw.id}`, { kind: 'modal', fields: { nick: 'Tygodniowy' } });
  assert.equal(second.gw.claims[w2.id].parts['cape/gold'].status, 'granted');
  assert.ok(shop.walletOf(mcOf('Tygodniowy')).owned['cape/gold']);
  codes.removeItem(week.id);
});

test('Hammer+ won by somebody whose Hammer+ still runs: the days go on top of it – in every kind of giveaway; forever stays forever', async () => {
  guild = await fakes.server({});
  mojang();
  const DAY_S = 86_400;
  const running = (nick) => hammerplus.runningUntil(guild.id, mcOf(nick));
  const start = async (options) => {
    const w = member();
    const { gw } = await giveaways.start(guild, owner(), { durationMs: 3_600_000, winners: 1, ...options });
    gw.entries = [w.id];
    await giveaways.end(guild, gw);
    return { gw, w };
  };
  // picked prizes · młotki with Hammer+ days (the ticket) · the oldest kind: Hammer+ days alone (the ticket)
  const kinds = [
    ['Wybrana', { prize: 'Miesiąc dla wygranego', rewards: { all: [{ type: 'plus', days: 30 }] } }, true],
    ['Zmlotkami', { prize: 'Hammer+ 30 dni i 100 młotków', hammers: 100, plusDays: 30 }, false],
    ['Najstarsza', { prize: 'Miesiąc Hammer+', plusDays: 30 }, false],
  ];
  for (const [nick, options, direct] of kinds) {
    hammerplus.grantKnown(guild.id, { mc: mcOf(nick), nick, days: 60 });
    const before = running(nick);
    const { gw, w } = await start(options);
    const r = await prizes.claim({ guildId: guild.id, userId: w.id, giveawayId: gw.id, nick, direct });
    assert.equal(r.result, 'granted', nick);
    assert.ok(r.code.startsWith('HP1.'));
    assert.equal(running(nick) - before, 30 * DAY_S, `${nick}: 60 days left + 30 won`);
    assert.equal(r.record.exp, running(nick));
  }
  // The account they name has Hammer+ forever (the Discord account was not known to): nothing to add, said kindly.
  hammerplus.grantKnown(guild.id, { mc: mcOf('Wieczny'), nick: 'Wieczny', days: 0 });
  const mixed = await start({ prize: '', rewards: { all: [{ type: 'plus', days: 30 }, { type: 'hammers', amount: 70 }] } });
  const answer = await click(mixed.w, ch('giveaways'), `gwc:nick:${mixed.gw.id}`, { kind: 'modal', fields: { nick: 'Wieczny' } });
  assert.match(textOf(lastResponse(answer)), /\+70 młotków[\s\S]*✅ \*\*Hammer\+ 30 dni\*\* – to konto Minecraft ma już Hammer\+ na zawsze/);
  assert.equal(running('Wieczny'), 0);
  assert.equal(shop.balanceOf(mcOf('Wieczny')), 70);
  // Only Hammer+ was won: nothing is written, so the winner may name another account of theirs.
  const only = await start({ prize: 'Miesiąc Hammer+', plusDays: 30 });
  assert.equal((await prizes.claim({ guildId: guild.id, userId: only.w.id, giveawayId: only.gw.id, nick: 'Wieczny' })).result, 'forever');
  assert.equal(only.gw.claims?.[only.w.id], undefined);
  assert.equal((await prizes.claim({ guildId: guild.id, userId: only.w.id, giveawayId: only.gw.id, nick: 'Drugie' })).result, 'granted');
});

test('the bot stopped between parts: the next try hands out only what is missing, to the first account', async () => {
  guild = await fakes.server({});
  mojang();
  const winner = member();
  const { gw } = await finished({ all: [{ type: 'hammers', amount: 400 }, { type: 'thing', key: 'emote/dance' }, { type: 'plus', days: 7 }] }, [winner]);
  // the młotki were paid and the look given to „Pierwszy” – then the bot stopped before the claim was written
  shop.prize(prizes.partKey(guild.id, gw, winner.id, { type: 'hammers' }), { mc: mcOf('Pierwszy'), name: 'Pierwszy' }, 400);
  shop.prizeThing(prizes.partKey(guild.id, gw, winner.id, { type: 'thing', key: 'emote/dance' }), { mc: mcOf('Pierwszy'), name: 'Pierwszy' }, 'emote/dance');
  assert.equal(gw.claims, undefined);
  const r = await prizes.claim({ guildId: guild.id, userId: winner.id, giveawayId: gw.id, nick: 'Inny', direct: true });
  assert.equal(r.result, 'granted');
  assert.deepEqual([r.nick, r.mc], ['Pierwszy', mcOf('Pierwszy')], 'the account that got the first parts counts');
  assert.deepEqual(r.parts.map((p) => [p.key, p.status, Boolean(p.again)]), [['hammers', 'granted', true], ['emote/dance', 'granted', true], ['plus', 'granted', false]]);
  assert.equal(shop.balanceOf(mcOf('Pierwszy')), 400, 'paid once');
  assert.equal(shop.walletOf(mcOf('Inny')), null);
  assert.equal(hammerplus.codes(guild.id).filter((c) => c.mc === mcOf('Pierwszy')).length, 1);

  // two at once: one hands out, the other waits
  let release;
  mojang({ gate: new Promise((resolve) => (release = resolve)) });
  const w2 = member();
  const second = await finished({ all: [{ type: 'hammers', amount: 50 }] }, [w2]);
  const one = prizes.claim({ guildId: guild.id, userId: w2.id, giveawayId: second.gw.id, nick: 'Rownolegly', direct: true });
  const two = await prizes.claim({ guildId: guild.id, userId: w2.id, giveawayId: second.gw.id, nick: 'Rownolegly', channelId: '7' });
  assert.equal(two.result, 'busy');
  release();
  assert.equal((await one).result, 'granted');
  assert.equal(shop.balanceOf(mcOf('Rownolegly')), 50);
});

test('what the bot cannot hand out goes to the team: no Hammer+ key, the last piece gone – the rest is given, the log says it', async () => {
  guild = await fakes.server({});
  mojang();
  const og = item({ code: 'JEDNA1', maxPeople: 1, name: 'Jedyna' });
  const winner = member();
  const { gw } = await finished({ all: [{ type: 'plus', days: 0 }, { type: 'hammers', amount: 10 }, { type: 'thing', key: `item/${og.id}` }] }, [winner]);
  og.owners.push({ mc: mcOf('Szybszy'), nick: 'Szybszy', at: 1, n: 1, until: null }); // someone redeemed the last piece meanwhile
  const key = env.plusPrivateKey;
  env.plusPrivateKey = '';
  try {
    const r = await click(winner, ch('giveaways'), `gwc:nick:${gw.id}`, { kind: 'modal', fields: { nick: 'Pechowy' } });
    const said = textOf(lastResponse(r));
    assert.match(said, /⚠️ \*\*Hammer\+ na zawsze\*\* – tę część wyda zespół \(Bot nie może teraz wystawiać kodów Hammer\+/);
    assert.match(said, /⚠️ \*\*Jedyna\*\* – tę część wyda zespół \(Wszystkie sztuki są już rozdane/);
    assert.match(said, /\+10 młotków/);
    assert.match(said, /Zespół widzi, co zostało do wydania/);
  } finally {
    env.plusPrivateKey = key;
  }
  assert.equal(shop.balanceOf(mcOf('Pechowy')), 10);
  assert.equal(gw.claims[winner.id].rest, 'parts');
  assert.match(logLines().at(-1), /⚠️ \*\*Do wydania ręcznie:\*\* Jedyna – Wszystkie sztuki są już rozdane \(1 z 1\); Hammer\+ na zawsze – Bot nie może teraz wystawiać kodów Hammer\+ \(brak klucza\)$/);
  codes.removeItem(og.id);
});

test('the 🎁 ticket: the buttons and the AI hand out picked prizes the same way – once, with the code by DM', async () => {
  guild = await fakes.server({});
  mojang();
  const winner = member();
  const { gw } = await finished({ all: [{ type: 'plus', days: 14 }, { type: 'thing', key: 'halo/halofire' }] }, [winner]);
  const { channel } = await open('reward', [['Który giveaway wygrałeś/aś?', 'aureola'], ['Twój nick w Minecraft', 'Aniol']], winner);
  const panel = panelOf(channel);
  assert.match(textOf(panel.body), /Hammer\+ 14 dni \+ Aureola: Ognista od razu/);
  const ask = await click(winner, channel, `ai:claim:${gw.id}`, { message: panel });
  assert.match(JSON.stringify(ask.state.modals[0]), /Odbierz nagrodę[\s\S]*Cała nagroda trafi na to konto[\s\S]*"value":"Aniol"/);
  const done = await click(winner, channel, `ai:nick:${gw.id}`, { kind: 'modal', fields: { nick: 'Aniol' }, message: panel });
  assert.match(textOf(lastResponse(done)), /Gotowe! Nagroda trafiła na konto `Aniol`[\s\S]*Kod Hammer\+ jest w tickecie/);
  const notice = botTexts(channel).find((t) => t.startsWith('## 🎁 Twoja nagroda\n'));
  assert.match(notice, /🎁 \*\*Aureola: Ognista\*\* – jest Twoja na zawsze[\s\S]*💎 \*\*Hammer\+ 14 dni\*\* – kod jest przypisany do tego konta[\s\S]*Wszystko trafiło na konto Minecraft `Aniol`/);
  assert.doesNotMatch(notice, /```/, 'the code itself comes in its own message, as before');
  assert.ok(botTexts(channel).some((t) => /Twoja nagroda: Hammer\+ 14 dni[\s\S]*```/.test(t)), 'the code in the ticket, as before');
  assert.ok(shop.walletOf(mcOf('Aniol')).owned['halo/halofire']);
  assert.deepEqual([gw.claims[winner.id].ticket, gw.claims[winner.id].route], [channel.id, undefined]);
  const button = await click(winner, ch('giveaways'), `gwc:claim:${gw.id}`);
  assert.match(textOf(lastResponse(button)), /już odebrana/);

});

test('the AI in the 🎁 ticket hands out picked prizes too – the model names neither the prize nor the amount', async () => {
  guild = await fakes.server();
  mojang();
  const w2 = member();
  const second = await finished({ places: [[{ type: 'thing', key: 'pet/bee' }, { type: 'hammers', amount: 75 }]] }, [w2], { prize: 'Pszczółka' });
  const calls = groq(
    callTools(['moje_wygrane', {}, 'c1']),
    callTools(['odbierz_nagrode', { giveawayId: second.gw.id, minecraftNick: 'Pszczelarz', hammers: '99999' }, 'c2']),
    callTools(['odbierz_nagrode', { giveawayId: second.gw.id, minecraftNick: 'Pszczelarz' }, 'c3']),
    say('Gotowe – pszczółka i młotki są na koncie Pszczelarz.'),
  );
  const t2 = await open('reward', [['Który giveaway wygrałeś/aś?', 'Pszczółka']], w2);
  await fakes.write(t2.channel, w2, 'Wygrałem pszczółkę, mój nick to Pszczelarz');
  const wins = JSON.parse(toolMessages(calls[1])[0].content);
  assert.match(wins.wygrane[0].rodzaj, /^75 młotków \+ Zwierzak: Pszczółka – bot wydaje od razu na konto Minecraft/);
  assert.match(JSON.parse(toolMessages(calls[2]).at(-1).content).blad, /Nieznane pole: hammers/);
  const out = JSON.parse(toolMessages(calls[3]).at(-1).content);
  assert.match(out.wydano, /^Na konto Minecraft Pszczelarz: \+75 młotków \(w portfelu 75\); Zwierzak: Pszczółka – jest teraz na koncie na zawsze\. Bot napisał to w tickecie\.$/);
  assert.equal(shop.balanceOf(mcOf('Pszczelarz')), 75);
  assert.ok(shop.walletOf(mcOf('Pszczelarz')).owned['pet/bee']);
});

test('older giveaways keep working: młotki only and Hammer+ days only are what they were', async () => {
  guild = await fakes.server({});
  mojang();
  const { gw } = await giveaways.start(guild, owner(), { prize: '300 młotków', durationMs: 3_600_000, winners: 1, hammers: 300 });
  assert.deepEqual([gw.hammers, gw.rewards], [300, undefined]);
  const w = member();
  gw.entries = [w.id];
  await giveaways.end(guild, gw);
  const body = ch('giveaways').messageList.at(-1).body;
  assert.match(textOf(body), /Zwycięzca dostaje \*\*300 młotków\*\* do wydania w Sklepie Hammer Launchera\.\nKliknij \*\*Odbierz młotki\*\*/);
  const r = await click(w, ch('giveaways'), `gwc:nick:${gw.id}`, { kind: 'modal', fields: { nick: 'Staryklient' } });
  assert.match(textOf(lastResponse(r)), /\+300 młotków\*\* – masz ich teraz \*\*300\*\*/);
  assert.equal(gw.claims[w.id].parts, undefined, 'the old claim record');
  assert.ok(webStore.shop().prizes[prizes.hammersKey(guild.id, gw, w.id)], 'paid under the old key');
  assert.equal(giveaways.paysHammers(gw), true);

  // /giveaway start with the old options, no „nagroda” and „jako-kod: nie” is the old giveaway (a code is the default now)
  const plus = await command(owner(), 'start', { prize: 'Hammer+ 30 dni', duration: '1h', plus_days: 30, as_code: false });
  assert.match(textOf(lastResponse(plus)), /wystartował/);
  const old = Object.values(db.guild(guild.id).giveaways).find((g) => g.prize === 'Hammer+ 30 dni');
  assert.deepEqual([old.plusDays, old.rewards], [30, undefined]);
});

test('/giveaway start nagroda-bota: three prizes from the suggestions – młotki only for the owner, the rest for 👑 CEO and 🔱 Co-CEO', async () => {
  guild = await fakes.server({});
  const { localizeCommand } = require('../src/lib/commandsPl');
  const json = localizeCommand(require('../src/commands/giveaway').data.toJSON());
  const start = json.options.find((o) => o.name === 'start');
  assert.ok(start.options.length <= 25, `${start.options.length} options – Discord takes 25`);
  const picks = start.options.filter((o) => /^nagroda-bota/.test(o.name));
  assert.deepEqual(picks.map((o) => [o.name, o.autocomplete, o.required ?? false, o.max_length]), [['nagroda-bota', true, false, 100], ['nagroda-bota-2', true, false, 100], ['nagroda-bota-3', true, false, 100]]);
  assert.ok(picks.every((o) => o.description.length <= 100));

  // the launcher server has no Moderator role (its whole team is admins) – a server that has one: a mod who is not an admin
  const roles = db.guild(guild.id).build.roles;
  roles.moderator ??= guild.roles.cache.get(roles.support).id; // any role the fake server has stands in for it
  const mod = member(['member', 'moderator']);
  const admin = member(['member', 'coowner']);
  const suggest = async (who, focused, focusedOption = 'reward') => {
    const i = createInteraction({ guild, member: who, kind: 'autocomplete', commandName: 'giveaway', subcommand: 'start', focusedOption, focused });
    await handle(i, fakes.commands);
    return i.state.responded;
  };
  const empty = await suggest(owner(), '');
  assert.equal(empty.length, 25, 'the fake checks the 25 limit and each name and value ≤ 100');
  assert.deepEqual(empty.slice(0, 9).map((c) => c.value), ['plus:7', 'plus:30', 'plus:90', 'plus:365', 'plus:0', 'mlotki:1000', 'mlotki:2500', 'mlotki:5000', 'cape/gold']);
  assert.ok(!(await suggest(mod, '')).some((c) => c.value.startsWith('mlotki:')), 'a mod is not offered młotki');
  assert.deepEqual((await suggest(owner(), '1500', 'reward_3')).map((c) => [c.name, c.value]), [['🔨 1500 młotków (dla każdego zwycięzcy)', 'mlotki:1500'], ['💎 Hammer+ 1500 dni', 'plus:1500']]);
  assert.deepEqual((await suggest(owner(), 'zlota')).map((c) => c.value).slice(0, 2), ['cape/gold', 'halo/halo'], 'without Polish letters too');
  assert.match((await suggest(owner(), 'anielskie skrzy'))[0].name, /^🦋 Skrzydła: Anielskie · 700 🔨 w Sklepie$/);
  const og = item({ code: 'SLASHOG', maxPeople: 4 });
  assert.deepEqual((await suggest(admin, 'slashog')).map((c) => [c.name, c.value]), [['🎁 Korona OG · Czapka · OG · zostało 4', `item/${og.id}`]]);
  // the giveaway picked in /giveaway end is still the giveaway list
  const ends = await suggest(owner(), '', 'giveaway');
  assert.ok(Array.isArray(ends));

  // the owner: a look + młotki from the list + Hammer+ days the old way – one set for each winner
  const ok = await command(owner(), 'start', { prize: 'Gwiazdka', duration: '1d', winners: 2, reward: 'cape/gold', reward_2: 'mlotki:500', plus_days: 7 });
  assert.match(textOf(lastResponse(ok)), /wystartował[\s\S]*🎁 Bot wyda sam – jako kod-prezent do wpisania w launcherze \(Szafa → „Mam kod”\): Każdy zwycięzca: Hammer\+ 7 dni \+ 500 (?:🔨|<:hs_mlotek:\d+>) \+ Peleryna: Złota \(razem najwyżej 1000 młotków\)\./);
  const gw = Object.values(db.guild(guild.id).giveaways).find((g) => g.prize === 'Gwiazdka');
  assert.deepEqual(gw.rewards.all.map(rewards.partKey), ['plus', 'hammers', 'cape/gold']);
  assert.deepEqual([gw.hammers, gw.plusDays], [null, null]);
  // a typed name works as well – „złota” alone is two things: said, nothing started
  const typed = await command(owner(), 'start', { prize: 'Wpisane', duration: '1h', reward: 'Hammer+ na zawsze', reward_2: 'korona og' });
  assert.match(textOf(lastResponse(typed)), /wystartował/);
  const unclear = await command(owner(), 'start', { prize: 'Niejasne', duration: '1h', reward: 'złota' });
  assert.match(textOf(lastResponse(unclear)), /„złota” pasuje do kilku rzeczy[\s\S]*Może chodzi o: Peleryna: Złota \(cape\/gold\), Aureola: Złota \(halo\/halo\)/);
  assert.equal(Object.values(db.guild(guild.id).giveaways).some((g) => g.prize === 'Niejasne'), false);

  // rights: every prize, młotki too – 👑 CEO and 🔱 Co-CEO; a moderator or another admin runs no giveaway
  const developer = member(['member', 'developer']);
  assert.match(textOf(lastResponse(await command(admin, 'start', { prize: 'A', duration: '1h', reward: 'mlotki:100' }))), /wystartował/);
  assert.match(textOf(lastResponse(await command(developer, 'start', { prize: 'F', duration: '1h', reward: 'mlotki:100' }))), /Giveawaye mogą prowadzić tylko 👑 CEO i 🔱 Co-CEO/);
  assert.match(textOf(lastResponse(await command(mod, 'start', { prize: 'B', duration: '1h', reward: 'plus:30' }))), /Giveawaye mogą prowadzić tylko 👑 CEO i 🔱 Co-CEO/);
  assert.match(textOf(lastResponse(await command(developer, 'start', { prize: 'E', duration: '1h', reward: 'cape/gold' }))), /Giveawaye mogą prowadzić tylko 👑 CEO i 🔱 Co-CEO/);
  assert.match(textOf(lastResponse(await command(admin, 'start', { prize: 'C', duration: '1h', reward: `item/${og.id}` }))), /wystartował/);
  assert.match(textOf(lastResponse(await command(admin, 'start', { prize: 'D', duration: '1h', reward: 'plus:30' }))), /wystartował/);
  assert.equal(Object.values(db.guild(guild.id).giveaways).filter((g) => ['B', 'E', 'F'].includes(g.prize)).length, 0);

  // a reroll of a giveaway whose prizes pay młotki – CEO and Co-CEO alike
  // (/giveaway starts „tylko Minecraft premium” by default – the entrants have a Minecraft account linked)
  assert.equal(gw.premiumOnly, true);
  const profiles = require('../src/web/profiles');
  const linked = (nick) => {
    const who = member();
    profiles.useCode({ id: who.id }, profiles.issueCode({ mc: mcOf(nick), name: nick }).code);
    return who.id;
  };
  gw.entries = [linked('Losowany1')];
  await giveaways.end(guild, gw);
  gw.entries.push(linked('Losowany2'), linked('Losowany3'));
  assert.match(textOf(lastResponse(await command(developer, 'reroll', { giveaway: gw.id }))), /Giveawaye mogą prowadzić tylko 👑 CEO i 🔱 Co-CEO/);
  assert.match(textOf(lastResponse(await command(admin, 'reroll', { giveaway: gw.id }))), /Zwycięzca: <@\d+>/);
  assert.match(textOf(lastResponse(await command(owner(), 'reroll', { giveaway: gw.id }))), /Zwycięzca: <@\d+>/);
  for (const g of Object.values(db.guild(guild.id).giveaways)) delete db.guild(guild.id).giveaways[g.id];
  codes.removeItem(og.id);
  delete roles.moderator;
});

test('a limited edition as a prize: drawn before its end at the latest – a win in time is claimed after the end too, ended by hand before the draw it is the team\'s', async () => {
  guild = await fakes.server({});
  mojang();
  const key = 'wings/galaxy';
  const HOUR = 3_600_000;
  const spec = { all: [{ type: 'thing', key }, { type: 'hammers', amount: 50 }] };
  const start = (durationMs, more = {}) => giveaways.start(guild, owner(), { prize: '', durationMs, winners: 1, rewards: spec, ...more });
  shop.setLimited({ outOfPlus: true, key, until: Date.now() + 2 * HOUR });
  await assert.rejects(start(3 * HOUR), /edycja limitowana do .+, a giveaway losuje zwycięzców później/);
  const { gw } = await start(HOUR);
  await assert.rejects(giveaways.edit(guild, gw, { endsAt: Date.now() + 4 * HOUR }), /edycja limitowana do .+, a giveaway losuje zwycięzców później/);
  assert.equal((await giveaways.edit(guild, gw, { endsAt: Date.now() + 1.5 * HOUR })).changes.length, 1);

  // won while it ran, claimed 20 hours later: the winner was in time
  const [a, b] = [member(), member()];
  const won = await finished(spec, [a], { winners: 1 });
  const claim = (g, who, nick, now) => prizes.claim({ guildId: guild.id, userId: who.id, giveawayId: g.id, nick, now });
  const late = await claim(won.gw, a, 'Zdazyl', Date.now() + 20 * HOUR);
  assert.deepEqual([late.result, late.parts.map((p) => p.status)], ['granted', ['granted', 'granted']]);
  assert.ok(codes.unlocked(mcOf('Zdazyl')).wings.includes('galaxy'));

  // the owner ends the edition by hand while a giveaway still runs: the młotki are paid, the wings are the team's
  const { gw: second } = await start(HOUR);
  second.entries = [b.id];
  shop.setLimited({ key, end: true });
  await new Promise((r) => setTimeout(r, 5));
  await giveaways.end(guild, second);
  const after = await claim(second, b, 'Spozniony', Date.now() + HOUR);
  assert.deepEqual(after.parts.map((p) => [p.type, p.status]).sort(), [['hammers', 'granted'], ['thing', 'team']]);
  assert.match(after.team[0].reason, /edycja limitowana – można ją było zdobyć do/);
  assert.ok(!codes.unlocked(mcOf('Spozniony')).wings.includes('galaxy'));

  // „Nagroda jako kod”: the winner's code says until when to type it; nothing but an ended edition → the team
  shop.setLimited({ outOfPlus: true, key, until: Date.now() + 2 * HOUR });
  const { gw: coded } = await start(HOUR, { asCode: true });
  const only = (await start(HOUR, { asCode: true, rewards: { all: [{ type: 'thing', key }] } })).gw;
  coded.entries = [a.id];
  only.entries = [b.id];
  const until = shop.editionOf(key).until;
  await giveaways.end(guild, coded);
  const given = await claim(coded, a);
  assert.equal(given.gift.typeBy, until + 7 * 24 * HOUR);
  assert.match(require('../src/features/giveawayprize').giftText(guild, given), /edycja limitowana\*\* – wpisz go najpóźniej <t:\d+:f>/);
  shop.setLimited({ key, end: true });
  await new Promise((r) => setTimeout(r, 5));
  await giveaways.end(guild, only);
  const dead = await claim(only, b);
  assert.deepEqual([dead.result, dead.why], ['reported', 'limited']);
  shop.setLimited({ key, clear: true });
});
