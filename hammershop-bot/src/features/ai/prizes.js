'use strict';

/**
 * Giveaway prizes for the AI assistant: which giveaways the ticket's author won and handing out the prize.
 *
 * Everything here acts on one user – the ticket's owner, taken from the ticket record by the caller, never from what
 * the model or a user wrote. A prize is handed out only when the server-side checks pass: the user is in the
 * giveaway's winners, the giveaway has ended and the prize wasn't claimed yet.
 *
 * Claims are written on the giveaway record (data/db.json → giveaways[id].claims):
 *   claims[userId] = { status: 'granted' | 'reported', at, ticket (channel ID), codeId?, nick?, days?, reason?,
 *                      hammers?, mc?, rest?, route? }
 *     granted  – a Hammer+ code was issued (the code itself is never stored – src/features/hammerplus.js) and / or
 *                `hammers` młotki were paid into the wallet of the Minecraft account `mc` / `nick`; `rest`: why the
 *                team still hands out the other part of the prize; `route: 'button'` – claimed with „Odbierz młotki”
 *                under the winners' card (src/features/giveawayprize.js), not in a ticket
 *     reported – any other prize (or a Hammer+ whose length isn't clear, or a late claim) – handed to the team
 *
 * Młotki (gw.hammers – for each winner): the winner names a Minecraft account, Mojang confirms it exists, and the
 * amount from the giveaway record goes into that account's wallet – once: the claim record above says so for both
 * routes, and the shop keeps its own note of the payment under the win's key (shop.prize), so a bot that stopped
 * between the two files still pays one time only. Late claims and unclear rerolls go to the team as before.
 *
 * Hammer+ length: gw.plusDays (the /giveaway start option, 0 = forever) – or, for older giveaways, read from the prize
 * text ("Hammer+ 30 dni", "Hammer+ na zawsze", "Hammer+ na miesiąc"). When that is not clear, nothing is guessed.
 *
 * Picked prizes (gw.rewards – src/features/giveawayrewards.js): what the winner's place gets – młotki, Hammer+, looks
 * of the Sklep, items on a code – is handed out by either route to the one Minecraft account the winner names, each
 * part once under its own key (partKey – giveaway:<guild>:<id>:<user>:<part>): młotki into the wallet (shop.prize), a
 * look owned for good as if bought (shop.prizeThing – an account that has it already gets nothing doubled), Hammer+
 * as a code written down for the account (hammerplus.grantKnown – the launcher signed in with that account fetches it
 * by itself, and the winner gets it by DM and on screen). A part that cannot be handed out (no signing key, the last
 * piece gone) is the team's: it is written in the claim (rest, parts[…].status 'team') and said in the log.
 *   claims[userId] (these giveaways) = { status: 'granted', at, ticket, nick, mc, place, parts { <part>: { type, name,
 *     status: 'granted' | 'had' | 'team', amount?, days?, codeId?, reason? } }, hammers?, codeId?, days?, rest?, route? }
 *
 * „Nagroda jako kod” (gw.asCode): no nick at all – the winner's place becomes a one-use gift code (src/web/giftcodes.js
 * forWinner, under the win's key – asked again, the same code), shown on screen / in the ticket and sent by DM; the
 * winner types it in Hammer Launcher (Szafa → „Mam kod”) and everything goes onto the account signed in there.
 *   claims[userId] = { status: 'granted', at, ticket, place, giftId, route?, dm? }
 */

const db = require('../../lib/db');
const giveaways = require('../giveaways');
const hammerplus = require('../hammerplus');
const plus = require('../../lib/plus');
const shop = require('../../web/shop');
const webStore = require('../../web/store');
const rewardsLib = require('../giveawayrewards');

const CLAIM_WINDOW_MS = 48 * 3_600_000; // the winners' card says: claim within 48 hours
const MONTH = 30;
const YEAR = 365;

/** "Hammer+ na miesiąc" → "hammer+ na miesiac" – lowercase, no Polish letters. */
const fold = (text) =>
  String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l');

const PLUS = /hammer\s*\+|hammer\s*plus|hammerplus|(?:^|[^a-z0-9])h\+/;
// Anything else in the prize text (Nitro, money, cards…) makes it a prize for the team, even next to Hammer+.
const OTHER = /nitro|paysafe|\bpsc\b|blik|\bzl\b|\bpln\b|€|\$|\busd\b|\beur\b|robux|steam|v-?bucks|gift ?card|karta|premium|vip|pieniadz|kasa|gotowk/;
const FOREVER = /na zawsze|na stale|dozywotn|lifetime|permanent|forever|bez limitu/;
const UNIT = /(\d{1,4})\s*-?\s*(dni|dzien|dnia|days?|d|tygodni\w*|tydzien|tyg\.?|weeks?|miesiac\w*|miesiec\w*|mies\.?|mc|m-c|months?|lat\w*|rok\w*|years?)(?![a-z])/g;

function unitDays(n, unit) {
  if (/^(dni|dzien|dnia|days?|d)$/.test(unit)) return n;
  if (/^(tydz|tyg|week)/.test(unit)) return n * 7;
  if (/^(mies|mc|m-c|month)/.test(unit)) return n * MONTH;
  if (/^(rok|lat|year)/.test(unit)) return n * YEAR;
  return null;
}

/**
 * What a prize text means → { kind: 'plus', days } (0 = forever) | { kind: 'plus-unknown' } (Hammer+, but how long is
 * not clear) | { kind: 'other' }. Several different lengths, a mixed prize or no length at all are never guessed.
 */
function parsePrize(text) {
  const t = fold(text);
  if (!PLUS.test(t)) return { kind: 'other' };
  if (OTHER.test(t)) return { kind: 'plus-unknown' };
  const found = new Set();
  if (FOREVER.test(t)) found.add(0);
  for (const m of t.matchAll(UNIT)) {
    const days = unitDays(Number(m[1]), m[2]);
    if (days !== null) found.add(days);
  }
  if (/(?:^|[^a-z0-9])(?:na )?tydzien(?![a-z])/.test(t)) found.add(7);
  if (/(?:^|[^a-z0-9])(?:na )?miesiac(?![a-z])/.test(t)) found.add(MONTH);
  if (/(?:^|[^a-z0-9])(?:na )?rok(?![a-z])/.test(t) && !/pol roku/.test(t)) found.add(YEAR);
  if (found.size !== 1) return { kind: 'plus-unknown' };
  const days = [...found][0];
  if (!(days >= 0 && days <= hammerplus.MAX_DAYS) || (days === 0 && !FOREVER.test(t))) return { kind: 'plus-unknown' };
  return { kind: 'plus', days };
}

/** The prize of a giveaway: the explicit Hammer+ length from /giveaway start wins over the prize text. */
function prizeOf(gw) {
  if (Number.isInteger(gw.plusDays) && gw.plusDays >= 0 && gw.plusDays <= hammerplus.MAX_DAYS) return { kind: 'plus', days: gw.plusDays };
  return parsePrize(gw.prize);
}

const plusLength = (days) => (days === 0 ? 'na zawsze' : `${days} ${days === 1 ? 'dzień' : 'dni'}`);

function describePrize(prize) {
  if (prize.kind === 'plus') return `Hammer+ ${plusLength(prize.days)} – bot wydaje kod od razu`;
  if (prize.kind === 'plus-unknown') return 'Hammer+, ale długość nie jest jasna – wyda zespół';
  return 'inna nagroda – wydaje zespół';
}

/**
 * What a giveaway with młotki is made of → { hammers, prize (prizeOf), plus (days of a Hammer+ the bot issues with
 * them | null), rest (why the team hands out another part: 'no-key' | 'unknown-length' | 'other' | null) }.
 * hammers: 0 – a giveaway without młotki (the rest is then not looked at: the old rules of claim() decide).
 */
function partsOf(gw) {
  const hammers = giveaways.hammersOf(gw);
  const prize = prizeOf(gw);
  if (!hammers) return { hammers: 0, prize, plus: null, rest: null };
  if (prize.kind === 'plus') return plus.ready() ? { hammers, prize, plus: prize.days, rest: null } : { hammers, prize, plus: null, rest: 'no-key' };
  if (prize.kind === 'plus-unknown') return { hammers, prize, plus: null, rest: 'unknown-length' };
  // Nitro, a gift card, money… beside the młotki: that part is the team's.
  return { hammers, prize, plus: null, rest: OTHER.test(fold(gw.prize)) ? 'other' : null };
}

/**
 * Is the whole prize something the bot hands out right now? Then the winners' card has the claim button. Older
 * giveaways: młotki only; picked prizes: whatever they are, while the wallets are there (Hammer+ alone needs none).
 */
function direct(gw) {
  if (gw.asCode) return rewardsLib.hasAny(gw.rewards) && giveaways.hammersReady(); // the codes live with the website
  if (gw.rewards) return rewardsLib.hasAny(gw.rewards) && (giveaways.hammersReady() || !rewardsLib.needsShop(rewardsLib.allParts(gw.rewards)));
  const parts = partsOf(gw);
  return Boolean(parts.hammers) && parts.plus === null && !parts.rest && giveaways.hammersReady();
}

const FOREVER_ONLY = 'tylko Hammer+, a autor ma już Hammer+ na zawsze – nic do wydania (nie zgłaszaj tego zespołowi, chyba że autor uważa to za pomyłkę)';
const WITHOUT_PLUS = ' (bez Hammer+ – autor ma go już na zawsze)';

/** What the prize is, for moje_wygrane (userId: whose – picked prizes can differ by place). */
function describeGiveaway(gw, userId = null) {
  if (gw.asCode) {
    const mine = giveaways.rewardsFor(gw, userId);
    if (foreverOnly(gw, userId)) return FOREVER_ONLY;
    if (!mine.length) return 'nagroda spoza listy – wyda zespół';
    return `${mine.map(rewardsLib.partWords).join(' + ')}${giveaways.plusSkipped(gw, userId) ? WITHOUT_PLUS : ''} – jako kod-prezent: bot daje go od razu (w tickecie i w wiadomości prywatnej), nick nie jest potrzebny; autor wpisuje kod w Hammer Launcherze: Szafa → „Mam kod”`;
  }
  if (gw.rewards) {
    const mine = giveaways.rewardsFor(gw, userId);
    if (foreverOnly(gw, userId)) return FOREVER_ONLY;
    if (!mine.length) return 'nagroda spoza listy – wyda zespół';
    const what = mine.map(rewardsLib.partWords).join(' + ') + (giveaways.plusSkipped(gw, userId) ? WITHOUT_PLUS : '');
    if (rewardsLib.needsShop(mine) && !giveaways.hammersReady()) return `${what} – portfele i rzeczy ze Sklepu są teraz niedostępne, wyda zespół`;
    return `${what} – bot wydaje od razu na konto Minecraft, którego nick poda autor (młotki do portfela, rzeczy na zawsze, Hammer+ jako kod)`;
  }
  if (foreverOnly(gw, userId)) return FOREVER_ONLY;
  const parts = partsOf(gw);
  if (!parts.hammers) return describePrize(parts.prize);
  if (parts.plus !== null && giveaways.foreverOf(gw.guildId, userId)) parts.plus = null;
  if (!giveaways.hammersReady()) return `${giveaways.hammersText(parts.hammers)} do Sklepu w Hammer Launcherze – portfele są teraz niedostępne, wyda zespół`;
  return (
    `${giveaways.hammersText(parts.hammers)} (waluta Sklepu w Hammer Launcherze) – bot wpłaca od razu na konto Minecraft, którego nick poda autor` +
    (parts.plus !== null ? `; do tego Hammer+ ${plusLength(parts.plus)} – kod od razu, na to samo konto` : '') +
    (parts.rest ? '; resztę nagrody wyda zespół' : '')
  );
}

const NICK = /^[A-Za-z0-9_]{1,16}$/;
/**
 * The one Minecraft account this Discord account linked on the website („Mój profil”) – offered as the nick, never
 * used without the winner saying so. null: none, several, or the website is off.
 */
function linkedNick(userId) {
  try {
    if (!giveaways.hammersReady()) return null;
    const list = require('../../web/profiles').accountsOf(userId);
    return list.length === 1 && NICK.test(list[0].name ?? '') ? list[0].name : null;
  } catch {
    return null;
  }
}

/** The shop's key of one win – the same for every route, so the młotki of a win are paid once. */
const hammersKey = (guildId, gw, userId) => `giveaway:${guildId}:${gw.id}:${userId}`;
/** When this winner won – what a limited edition is asked by: a win before its end still counts (src/web/limited.js). */
const wonAtOf = (gw, userId) => gw.wonAt?.[userId] ?? gw.endsAt ?? null;
/** The key of one part of a win with picked prizes: giveaway:<guild>:<giveaway>:<winner>:<hammers | plus | the thing's key>. */
const partKey = (guildId, gw, userId, part) => `${hammersKey(guildId, gw, userId)}:${rewardsLib.partKey(part)}`;

/** Until when this winner can claim (48 h from the draw – a reroll counts from the reroll). */
const claimDeadline = (gw, userId) => (gw.wonAt?.[userId] ?? gw.endsAt) + CLAIM_WINDOW_MS;

/**
 * Is this user one of the winners who can claim? → 'ok' | 'not-winner' | 'rerolled' (replaced by /giveaway
 * losuj-ponownie) | 'unclear' (a reroll from before rerolls were written down – the team decides).
 */
function winnerState(gw, userId) {
  if (!gw.winners.includes(userId)) return 'not-winner';
  if (Array.isArray(gw.rerolledOut)) return gw.rerolledOut.includes(userId) ? 'rerolled' : 'ok';
  if (gw.winners.length <= (gw.winnersCount ?? 1)) return 'ok'; // never rerolled
  // An old reroll: when every winner's draw time is known and the last draw replaced all of them, it is clear.
  const times = gw.winners.map((id) => gw.wonAt?.[id]);
  if (times.every(Number.isFinite)) {
    const latest = Math.max(...times);
    const lastDraw = gw.winners.filter((id) => gw.wonAt[id] >= latest - 5000);
    if (lastDraw.length === (gw.winnersCount ?? 1)) return lastDraw.includes(userId) ? 'ok' : 'rerolled';
  }
  return 'unclear';
}

const date = (ms) => require('../../lib/intl').dateText(ms, 'pl-PL', { timeZone: 'Europe/Warsaw', dateStyle: 'medium', timeStyle: 'short' });

/** "1000 młotków, Peleryna: Złota (już był na koncie), Hammer+ 30 dni (wyda zespół)" – what a claim of picked prizes gave. */
const partsText = (claim) =>
  Object.values(claim.parts ?? {})
    .map((p) => `${p.type === 'hammers' && p.amount ? giveaways.hammersText(p.amount) : p.name}${p.status === 'had' ? ' (już był na koncie – nic nie dublowano)' : p.status === 'team' ? ' (wyda zespół)' : ''}`)
    .join(', ');

function claimStatus(gw, userId, now = Date.now()) {
  const claim = gw.claims?.[userId];
  if (claim?.status === 'granted' && claim.giftId) {
    const used = require('../../web/giftcodes').usedBy(claim.giftId);
    return `odebrana ${date(claim.at)} – kod-prezent wydany (jest w tickecie / na ekranie i w wiadomości prywatnej)${used?.used ? `, już wpisany na koncie Minecraft ${used.nick}` : ', jeszcze niewpisany w launcherze'}`;
  }
  if (claim?.status === 'granted' && claim.parts) return `odebrana ${date(claim.at)} na konto Minecraft ${claim.nick}: ${partsText(claim)}`;
  if (claim?.status === 'granted' && claim.hammers) {
    return `odebrana ${date(claim.at)} – ${giveaways.hammersText(claim.hammers)} wpłacone na konto Minecraft ${claim.nick}${claim.codeId ? ', kod Hammer+ dla tego konta wystawiony' : ''}${claim.rest ? '; resztę nagrody wydaje zespół' : ''}`;
  }
  if (claim?.status === 'granted') return `odebrana ${date(claim.at)} – kod Hammer+ dla konta ${claim.nick} został wystawiony`;
  if (claim?.status === 'reported') return `zgłoszona zespołowi ${date(claim.at)} – zespół wyda ją ręcznie`;
  if (now > claimDeadline(gw, userId)) return 'minął czas na odbiór (48 h) – o wydaniu decyduje zespół';
  return 'do odebrania';
}

/** The ticket owner's giveaways – what the moje_wygrane tool returns. */
function winsOverview(guildId, userId, now = Date.now()) {
  const list = giveaways.all(guildId).sort((a, b) => b.endsAt - a.endsAt);
  const won = list.filter((g) => g.ended && g.winners.includes(userId) && winnerState(g, userId) !== 'rerolled');
  // A win with młotki still to claim, and exactly one Minecraft account linked on the website: the nick is offered –
  // the winner has to say yes to it (nothing is paid to an account they did not name).
  const linked = won.some((g) => !g.asCode && (giveaways.hammersOf(g) || giveaways.rewardsFor(g, userId).length) && !g.claims?.[userId]) ? linkedNick(userId) : null;
  return {
    ...(linked && { konto_minecraft_ze_strony: `${linked} – autor połączył to konto na stronie. Zapytaj, czy nagroda ma trafić na to konto; użyj tego nicku dopiero, gdy autor to potwierdzi.` }),
    wygrane: won.map((g) => ({
      id: g.id,
      nagroda: g.prize,
      rodzaj: describeGiveaway(g, userId),
      zakonczony: date(g.endsAt),
      odbior_do: date(claimDeadline(g, userId)),
      status: claimStatus(g, userId, now),
    })),
    bierze_udzial: list.filter((g) => !g.ended && g.entries.includes(userId)).map((g) => ({ id: g.id, nagroda: g.prize, koniec: date(g.endsAt) })),
    ostatnie_bez_wygranej: list
      .filter((g) => g.ended && g.entries.includes(userId) && !g.winners.includes(userId))
      .slice(0, 5)
      .map((g) => ({ id: g.id, nagroda: g.prize, zakonczony: date(g.endsAt) })),
  };
}

const claiming = new Set(); // "giveawayId:userId" while a claim is being handed out – no double claims in parallel

function recordClaim(gw, userId, claim) {
  gw.claims = { ...(gw.claims ?? {}), [userId]: claim };
  db.save();
}

/**
 * Hands out the prize of giveaway `giveawayId` to `userId` (the ticket owner). Never throws for the user's mistakes.
 * → { result, ... } where result is:
 *   'not-found' | 'not-ended' | 'not-winner' | 'rerolled' | 'already' (with claim) | 'busy' | 'need-nick' | 'bad-nick'
 *   'granted'  – { code, record, days, gw } – a Hammer+ code was issued (the caller posts it and syncs the role);
 *                a giveaway with młotki: { gw, hammers, balance, nick, mc, again, rest, code?, record?, days? } – the
 *                młotki are in the wallet (again: they were paid before – nothing was added now), with the Hammer+
 *                code of the same account when the prize has one, and `rest` when the team hands out another part
 *   'reported' – { gw, why: 'other' | 'unknown-length' | 'late' | 'no-key' | 'rerolled-unclear' | 'no-shop' } – the team
 *                hands it out
 *   'ticket'   – { gw, why } – only with `direct` (the button under the winners' card, no ticket to call the team
 *                to): this prize needs a ticket; nothing was handed out and nothing written
 * botId: who issued the code (the bot's own user ID – /hammerplus list shows it).
 */
/**
 * The checks of claim() without handing anything out – for the claim buttons of the no-AI mode.
 * → { result: 'ok', gw, needsNick } (needsNick: a Hammer+ or młotki the bot hands out itself, so the nick is asked first)
 *   | { result: 'not-found' | 'not-ended' | 'not-winner' | 'already' | 'busy', gw?, claim? }
 *   | { result: 'no-premium', gw, away } (a premium-only giveaway and no Minecraft account linked; away: the website
 *     that knows the links is off right now)
 */
/** Is this winner's whole prize Hammer+ while they already have Hammer+ forever (src/features/giveaways.js foreverOf)? */
function foreverOnly(gw, userId) {
  const onlyPlus = gw.rewards ? rewardsLib.onlyPlus(giveaways.placeRewards(gw, userId)) : !giveaways.hammersOf(gw) && prizeOf(gw).kind === 'plus';
  return onlyPlus && Boolean(giveaways.foreverOf(gw.guildId, userId));
}

function precheck({ guildId, userId, giveawayId, now = Date.now() }) {
  const id = String(giveawayId ?? '').trim();
  const gw = id ? giveaways.find(guildId, id) : null;
  if (!gw) return { result: 'not-found' };
  if (!gw.ended) return { result: 'not-ended', gw };
  if (!gw.winners.includes(userId)) return { result: 'not-winner', gw };
  if (gw.claims?.[userId]) return { result: 'already', gw, claim: gw.claims[userId] };
  const state = winnerState(gw, userId);
  if (state === 'rerolled') return { result: 'rerolled', gw };
  if (claiming.has(`${gw.id}:${userId}`)) return { result: 'busy', gw };
  if (state === 'unclear') return { result: 'ok', gw, needsNick: false, unclear: true };
  // „Tylko Minecraft premium”: the prize goes only to a winner whose Discord account has a Minecraft account linked
  // (a giveaway switched to premium-only after its draw, or a link taken off since) – nothing is written, so the
  // winner can link the account and click again within the claim time.
  if (gw.premiumOnly && !giveaways.hasPremium(userId)) return { result: 'no-premium', gw, away: !giveaways.premiumReady() };
  // Hammer+ forever and a prize that is nothing but Hammer+: nothing to hand out (the draw avoids it – it happens when
  // the winner got Hammer+ forever after the draw).
  if (foreverOnly(gw, userId)) return { result: 'forever', gw };
  if (gw.asCode) return { result: 'ok', gw, needsNick: false, asCode: true, hammers: 0, rewards: giveaways.rewardsFor(gw, userId) }; // a gift code – no nick
  const hammers = giveaways.hammersOf(gw);
  if (gw.rewards) {
    const mine = giveaways.rewardsFor(gw, userId);
    const ready = mine.length > 0 && (!rewardsLib.needsShop(mine) || giveaways.hammersReady());
    return { result: 'ok', gw, needsNick: now <= claimDeadline(gw, userId) && ready, hammers, rewards: mine };
  }
  const needsNick = now <= claimDeadline(gw, userId) && (hammers ? giveaways.hammersReady() : prizeOf(gw).kind === 'plus' && plus.ready());
  return { result: 'ok', gw, needsNick, hammers };
}

/** The user's won, ended giveaways whose prize nobody claimed yet – newest first (the no-AI claim buttons). */
const claimable = (guildId, userId) =>
  giveaways
    .all(guildId)
    .filter((g) => g.ended && g.winners.includes(userId) && !g.claims?.[userId] && winnerState(g, userId) !== 'rerolled' && !foreverOnly(g, userId))
    .sort((a, b) => b.endsAt - a.endsAt);

/**
 * The Hammer+ of a win: added to the time the account still has, like a purchase, a gift code or a contest prize –
 * counted from today, a winner whose Hammer+ ran longer got nothing at all. Once per win (`key`), whatever route asks.
 * → { code, record } | null (the account has Hammer+ forever: nothing to add)
 */
function winPlus(guildId, key, args) {
  const got = hammerplus.grantOnce(guildId, { ...args, source: 'giveaway', ref: `${key}:plus` });
  if (got.had) return null;
  if (!got.code) throw new Error('Kod był już wystawiony wcześniej – launcher pobierze go sam.');
  return got;
}

/** The paid młotki onto the disk at once – the wallet first, the claim record after (see hammersKey). */
function flushShop() {
  try {
    webStore.flush();
  } catch (err) {
    console.warn('[giveaway] zapis portfela po wypłacie nagrody:', err.message);
    webStore.saveShop(); // the timed write tries again
  }
}

/** claim() for a giveaway with młotki – after the checks every prize shares (a winner, ended, not claimed, in time). */
async function claimHammers({ gw, guildId, userId, nick, botId, channelId, now, direct: button, report }) {
  const hammers = giveaways.hammersOf(gw);
  if (!giveaways.hammersReady()) return report('no-shop');
  let parts = partsOf(gw);
  // Hammer+ forever: the Hammer+ beside the młotki is left out – it would give them nothing (no code, nothing for the team).
  let plusSkipped = ['plus', 'plus-unknown'].includes(parts.prize.kind) && Boolean(giveaways.foreverOf(guildId, userId));
  if (plusSkipped) parts = { ...parts, plus: null, rest: null };
  // The button under the winners' card pays młotki only – a code or the team's part needs the ticket.
  if (button && (parts.plus !== null || parts.rest)) return { result: 'ticket', gw, why: 'more' };
  const name = String(nick ?? '').trim();
  if (!name) return { result: 'need-nick', gw };
  let account;
  try {
    account = await hammerplus.lookup(name); // Mojang – the nick must be a real Java Edition account
  } catch (err) {
    return { result: 'bad-nick', gw, error: err.message };
  }
  // Mojang took a moment – a reroll, or the other route, may have come first.
  if (giveaways.find(guildId, gw.id) !== gw) return { result: 'not-found' };
  if (gw.claims?.[userId]) return { result: 'already', gw, claim: gw.claims[userId] };
  const state = winnerState(gw, userId);
  if (state === 'not-winner' || state === 'rerolled') return { result: state, gw };
  if (state === 'unclear') return report('rerolled-unclear');
  if (!giveaways.hammersReady()) return report('no-shop');
  let paid;
  try {
    // The amount is the giveaway's own number – nothing the winner (or the model) wrote can change it.
    paid = shop.prize(hammersKey(guildId, gw, userId), { mc: account.mc, name: account.nick }, hammers, { note: `Wygrana w giveawayu: ${gw.prize}`, now });
  } catch (err) {
    console.error(`[giveaway] młotki z ${gw.id} dla ${userId}:`, err.message);
    return report('no-shop');
  }
  flushShop();
  // Paid before (the bot stopped before the claim was written): the account that got them then is the one that counts.
  const got = { mc: paid.mc, nick: paid.nick || account.nick };
  let issued = null;
  let rest = parts.rest;
  if (parts.plus !== null) {
    try {
      issued = winPlus(guildId, hammersKey(guildId, gw, userId), { ...got, days: parts.plus, by: botId, discordId: userId, now });
      if (!issued) plusSkipped = true; // the account they named has Hammer+ forever
    } catch (err) {
      console.error(`[giveaway] Hammer+ z ${gw.id} dla ${userId}:`, err.message);
      rest = 'no-key'; // the młotki are in – the code is the team's now
    }
  }
  recordClaim(gw, userId, {
    status: 'granted', at: now, ticket: channelId, hammers: paid.amount, nick: got.nick, mc: got.mc,
    ...(issued && { codeId: issued.record.id, days: parts.plus }),
    ...(rest && { rest }),
    ...(plusSkipped && { plusSkipped: true }),
    ...(button && { route: 'button' }),
  });
  return { result: 'granted', gw, hammers: paid.amount, balance: paid.hammers, nick: got.nick, mc: got.mc, again: paid.already, rest, ...(plusSkipped && { plusSkipped: true }), ...(issued && { code: issued.code, record: issued.record, days: parts.plus }) };
}

/**
 * claim() for a giveaway with picked prizes – after the checks every prize shares. Every part of the winner's place
 * goes to the one account named: the shop's parts first (each once under its own key; written to the disk before the
 * claim, like the młotki above), then Hammer+, then the claim record. A part that cannot be handed out is the team's.
 */
async function claimRewards({ gw, guildId, userId, nick, botId, channelId, now, direct: button, report }) {
  const place = giveaways.placeOf(gw, userId);
  const mine = giveaways.rewardsFor(gw, userId);
  if (!mine.length) return report('other'); // nothing the bot gives for this place (a reroll past the listed places)
  const shopParts = mine.filter((p) => p.type !== 'plus');
  if (shopParts.length && !giveaways.hammersReady()) return report('no-shop');
  const name = String(nick ?? '').trim();
  if (!name) return { result: 'need-nick', gw };
  let account;
  try {
    account = await hammerplus.lookup(name); // Mojang – the nick must be a real Java Edition account
  } catch (err) {
    return { result: 'bad-nick', gw, error: err.message };
  }
  // Mojang took a moment – a reroll, or the other route, may have come first.
  if (giveaways.find(guildId, gw.id) !== gw) return { result: 'not-found' };
  if (gw.claims?.[userId]) return { result: 'already', gw, claim: gw.claims[userId] };
  const state = winnerState(gw, userId);
  if (state === 'not-winner' || state === 'rerolled') return { result: state, gw };
  if (state === 'unclear') return report('rerolled-unclear');
  if (shopParts.length && !giveaways.hammersReady()) return report('no-shop');
  // Handed out before (the bot stopped before the claim was written): the account that got them then is the one.
  const earlier = shopParts.map((p) => shop.prizePaid(partKey(guildId, gw, userId, p))).find(Boolean);
  const got = earlier ? { mc: earlier.mc, nick: earlier.nick || account.nick } : { mc: account.mc, nick: account.nick };
  const who = { mc: got.mc, name: got.nick };
  const note = `Wygrana w giveawayu: ${gw.prize}`;
  const done = [];
  for (const part of shopParts) {
    const key = partKey(guildId, gw, userId, part);
    const row = { key: rewardsLib.partKey(part), type: part.type, name: rewardsLib.partWords(part) };
    try {
      if (part.type === 'hammers') {
        // The amount is the giveaway's own number – nothing the winner (or the model) wrote can change it.
        const paid = shop.prize(key, who, part.amount, { note, now });
        done.push({ ...row, status: 'granted', amount: paid.amount, balance: paid.hammers, again: paid.already });
      } else {
        const given = shop.prizeThing(key, who, part.key, { now, wonAt: wonAtOf(gw, userId) });
        done.push({ ...row, name: given.name || part.name, thing: part.key, status: given.had ? 'had' : 'granted', again: given.already, ...(given.n && { n: given.n }) });
      }
    } catch (err) {
      console.error(`[giveaway] ${row.name} z ${gw.id} dla ${userId}:`, err.message);
      done.push({ ...row, status: 'team', reason: err.message });
    }
  }
  if (shopParts.length) flushShop();
  let issued = null;
  for (const part of mine.filter((p) => p.type === 'plus')) {
    const row = { key: 'plus', type: 'plus', name: rewardsLib.partWords(part), days: part.days };
    if (!plus.ready()) {
      done.push({ ...row, status: 'team', reason: 'Bot nie może teraz wystawiać kodów Hammer+ (brak klucza).' });
      continue;
    }
    try {
      issued = winPlus(guildId, hammersKey(guildId, gw, userId), { ...got, days: part.days, by: botId, discordId: userId, now });
      done.push(issued ? { ...row, status: 'granted', codeId: issued.record.id } : { ...row, status: 'had' });
    } catch (err) {
      console.error(`[giveaway] Hammer+ z ${gw.id} dla ${userId}:`, err.message);
      done.push({ ...row, status: 'team', reason: err.message });
    }
  }
  const coins = done.find((p) => p.type === 'hammers' && p.status === 'granted');
  const team = done.filter((p) => p.status === 'team');
  recordClaim(gw, userId, {
    status: 'granted', at: now, ticket: channelId, nick: got.nick, mc: got.mc, place,
    parts: Object.fromEntries(done.map((p) => [p.key, { type: p.type, name: p.name, status: p.status, ...(p.amount && { amount: p.amount }), ...(p.days != null && { days: p.days }), ...(p.codeId && { codeId: p.codeId }), ...(p.reason && { reason: p.reason }) }])),
    ...(coins && { hammers: coins.amount }),
    ...(issued && { codeId: issued.record.id, days: done.find((p) => p.type === 'plus').days }),
    ...(team.length && { rest: 'parts' }),
    ...(giveaways.plusSkipped(gw, userId) && { plusSkipped: true }),
    ...(button && { route: 'button' }),
  });
  return {
    result: 'granted', gw, nick: got.nick, mc: got.mc, place, parts: done, team,
    hammers: coins?.amount ?? 0, balance: coins?.balance ?? null, again: done.every((p) => p.again || p.status === 'team' || p.type === 'plus') && done.some((p) => p.again),
    rest: team.length ? 'parts' : null,
    ...(giveaways.plusSkipped(gw, userId) && { plusSkipped: true }),
    ...(issued && { code: issued.code, record: issued.record, days: done.find((p) => p.type === 'plus').days }),
  };
}

/**
 * claim() for „Nagroda jako kod” – after the checks every prize shares. The winner's place becomes a one-use gift code
 * (the same code when asked again – its key is the win's), written to the disk before the claim. Nothing is given to
 * any account here: the code does that once it is typed in the launcher.
 * → { result: 'granted', gw, place, gift: { id, code, parts } }
 */
function claimAsCode({ gw, guildId, userId, botId, channelId, now, direct: button, report }) {
  const place = giveaways.placeOf(gw, userId);
  const mine = giveaways.rewardsFor(gw, userId);
  if (!mine.length) return report('other'); // nothing the bot gives for this place (a reroll past the listed places)
  if (!giveaways.hammersReady()) return report('no-shop');
  // a limited edition the owner ended before the draw: nothing the code could give – the team talks to the winner
  if (mine.every((p) => rewardsLib.overAt(p, wonAtOf(gw, userId)))) return report('limited');
  const giftcodes = require('../../web/giftcodes');
  let gift;
  try {
    gift = giftcodes.forWinner({
      key: hammersKey(guildId, gw, userId), parts: mine, name: `Giveaway: ${gw.prize}`.slice(0, 60), kind: 'giveaway', by: botId, now, wonAt: wonAtOf(gw, userId),
      label: `giveaway „${gw.prize}”${gw.rewards?.places?.length ? `, ${place}. miejsce` : ''}`,
    });
  } catch (err) {
    console.error(`[giveaway] kod-prezent z ${gw.id} dla ${userId}:`, err.message);
    return report('gift');
  }
  flushShop();
  const plusSkipped = giveaways.plusSkipped(gw, userId);
  recordClaim(gw, userId, { status: 'granted', at: now, ticket: channelId, place, giftId: gift.id, ...(plusSkipped && { plusSkipped: true }), ...(button && { route: 'button' }) });
  return { result: 'granted', gw, place, gift: { id: gift.id, code: gift.code, parts: gift.parts, ...(giftcodes.typeBy(gift) && { typeBy: giftcodes.typeBy(gift) }) }, ...(plusSkipped && { plusSkipped: true }) };
}

async function claim({ guildId, userId, giveawayId, nick, botId = null, channelId = null, now = Date.now(), direct: button = false }) {
  const check = precheck({ guildId, userId, giveawayId, now });
  if (check.result !== 'ok') return check;
  const { gw } = check;
  const key = `${gw.id}:${userId}`;
  claiming.add(key);
  try {
    const report = (why) => {
      if (button) return { result: 'ticket', gw, why }; // no ticket here to call the team to – nothing is written
      recordClaim(gw, userId, { status: 'reported', at: now, ticket: channelId, reason: why });
      return { result: 'reported', gw, why };
    };
    if (check.unclear) return report('rerolled-unclear');
    if (now > claimDeadline(gw, userId)) return report('late');
    if (gw.asCode) return claimAsCode({ gw, guildId, userId, botId, channelId, now, direct: button, report });
    if (gw.rewards) return await claimRewards({ gw, guildId, userId, nick, botId, channelId, now, direct: button, report });
    if (giveaways.hammersOf(gw)) return await claimHammers({ gw, guildId, userId, nick, botId, channelId, now, direct: button, report });
    if (button) return { result: 'ticket', gw, why: 'more' };
    const prize = prizeOf(gw);
    if (prize.kind === 'other') return report('other');
    if (prize.kind === 'plus-unknown') return report('unknown-length');
    if (!plus.ready()) return report('no-key');
    const name = String(nick ?? '').trim();
    if (!name) return { result: 'need-nick', gw };
    let account;
    try {
      account = await hammerplus.lookup(name); // Mojang – the nick must be a real Java Edition account
    } catch (err) {
      return { result: 'bad-nick', gw, error: err.message };
    }
    if (gw.claims?.[userId]) return { result: 'already', gw, claim: gw.claims[userId] }; // claimed in the meantime
    const issued = winPlus(guildId, hammersKey(guildId, gw, userId), { ...account, days: prize.days, by: botId, discordId: userId, now });
    if (!issued) return { result: 'forever', gw }; // the account they named has Hammer+ forever – another nick may be given
    const { code, record } = issued;
    recordClaim(gw, userId, { status: 'granted', at: now, ticket: channelId, codeId: record.id, nick: record.nick, days: prize.days });
    return { result: 'granted', gw, code, record, days: prize.days };
  } finally {
    claiming.delete(key);
  }
}

module.exports = { parsePrize, prizeOf, partsOf, foreverOnly, direct, linkedNick, hammersKey, partKey, partsText, plusLength, describePrize, describeGiveaway, claimDeadline, claimStatus, winsOverview, winnerState, precheck, claimable, claim, CLAIM_WINDOW_MS };
