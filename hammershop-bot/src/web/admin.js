'use strict';

/**
 * The admin panel's API (the page is web/public/admin.html) – /api/admin/*. Only for people signed in through Discord
 * who run the shop: the bot says who they are (h.level(userId) → 'owner' | 'admin' | null):
 *
 *   owner  the server's owner and OWNER_IDS – everything, including what reaches every player's computer or costs
 *          money: launcher releases and the Hammer+ price list
 *   admin  the bot's admins (CEO … Administrator roles) – news, the alert bar, featured servers, Hammer+ codes,
 *          orders and statistics
 *
 *   GET    me                    → { user, level }
 *   GET    overview              → numbers for the dashboard
 *   GET    here              who is online: { game { count, client, unnamed, people [{ mc, name, client, version, since }] }, launcher { count, unnamed, people } } (src/web/herenow.js)
 *   POST   stats/reset           (owner) { confirm: 'ZERUJ' } – „Wyzeruj statystyki”: downloads and launcher starts
 *                                back to 0 (store.resetStats – nothing else) → { ok, before, overview }
 *   POST   start-over            (owner, Hammer Launcher's site) { confirm: 'PREMIERA' } – „Start od zera (przed
 *                                premierą)”: a copy of data/db.json and data/web.json in data/kopia-przed-startem-…/,
 *                                then the test weeks' data goes (store.startOver, db.startOver – everybody is signed
 *                                out, the owner too) → { ok, folder, before }
 *   GET    connections           → „Połączenia”: { at, rows: [{ id, state, title, text, notes, action }], refresh } –
 *                                Discord, the launcher, Hammer AI (owner), Stripe (src/web/connections.js)
 *   POST   connections/emojis    (owner) uploads the bot's missing emojis – the sync of /zbuduj tylko:emojis →
 *                                { result, text, connections }
 *   GET    news                  POST news            PUT news/<id>          DELETE news/<id>
 *   GET    alert                 PUT alert            DELETE alert
 *   GET    season                → „Motyw sezonowy”: { mode, current, labels, by, at, discord }
 *   PUT    season                { mode: 'auto' | 'christmas' | 'normal' } → the same – the launcher (news feed), Hammer
 *                                Client (through the launcher) and the Discord server follow it (src/lib/season.js)
 *   GET    releases              → { current, list, files (in data/releases/, not published), maxMb, premiere: { locked, opened, label, ahead } }
 *   PUT    releases/file?name=   (owner) the request body is the installer / .blockmap → { name, size }
 *   DELETE releases/file?name=   (owner) an uploaded file that is not part of a release
 *   POST   releases              (owner) { version, file, blockmap?, notes?, minVersion?, signature?, discord?, premiereLock? } → { release, announceHeld, premiere } – while the premiere is locked the Discord post waits for the premiere
 *   POST   releases/current      (owner) { version | null } – switch back to an older release, or hide the download
 *   DELETE releases/<version>    (owner)
 *   GET    plus                  → { ready, publicKey, plans, grants }
 *   GET    plus/grants?q=&page=&limit=  → „Ostatnio wystawione”: a page of every Hammer+ code the bot keeps, searched by
 *                                nick – { items: [{ id, nick, exp, by, at, source, label }], total, page, pages, limit, q }
 *
 *   The lists that grow with time take ?q= (by nick, account, code – case and accents do not matter), ?page= and
 *   ?limit= (≤ 100) and answer { items, total, page, pages, limit, q } (src/web/paging.js): plus/grants, orders,
 *   referrals, shop/wallets, shop/moves, codes/gifts, codes/gifts/<id>/uses, codes/items/<id>/owners,
 *   community/gallery, community/ranking, giveaways, activity, subscriptions. Without them the old answers stay.
 *   POST   plus/grant            { nick, days } → { code, record }        POST plus/check { code }
 *   PUT    plus/plans            (owner) { plans: [{ id?, name, days, price }] }
 *   GET    offers                → „Oferty i subskrypcje” (Hammer+ tab): the offers, the subscriptions, the catalogue's
 *                                things; POST offers · PUT offers/<id> · DELETE offers/<id> · PUT offers/picture?kind=
 *                                icon|banner (raw body) · POST subscriptions/<id>/cancel { now? } · POST subscriptions/<id>/
 *                                resume – owner only (src/web/offersadmin.js)
 *   GET    featured[?q=&page=&limit=]  POST featured        DELETE featured/<id>
 *   GET    server-addresses      DELETE server-addresses/<name>   POST server-addresses/unblock { name } – names of players'
 *                                servers on this domain (src/web/serveraddress.js)
 *   GET    orders                → the newest website orders ({ orders } – the newest 100; with ?q / ?page / ?limit a
 *                                page of all of them: { orders, items, total, page, pages, limit, q })
 *   GET    referrals             → „Zaproś znajomego”: the totals and the accounts that brought the most people (top 10;
 *                                with ?q / ?page / ?limit `top` is a page of everyone – total / page / pages too)
 *   GET    announcements         → „Ogłoszenia”: { channel, role, members, bot, kinds, history, canEveryone, limits }
 *   GET    announcements/banner/<kind>  the kind's banner (the preview shows it)
 *   POST   announcements         { title, text, kind, image?, buttonLabel?, buttonUrl?, ping, banner?, confirmEveryone? }
 *                                → the card on #📢 ogłoszenia: { item, url } (ping 'everyone': owner only)
 *   DELETE announcements/<id>    takes it off Discord (the history keeps it, marked as deleted)
 *   GET    partners              → „Partnerstwa” (Hammer Launcher's site): { partners (newest first – streamers are
 *                                among them, kind 'streamer'), info (both categories, both counts) }
 *   PUT    partners/logo         the request body is the logo (PNG / JPG / WebP / GIF, ≤ 2 MB – checked by its bytes and
 *                                its size in pixels) → { upload (a token for the form), type, width, height, size }
 *   POST   partners              { name, kind, description, icon?, invite?, address?, mc?, mcTo? (a range: from–to),
 *                                loader?, pack?, tags?, streamer? (the add-on, with Discord), twitch?, youtube?, kick?,
 *                                tiktok?, special? („Serwer specjalny” – always at the top of the launcher's list, in a
 *                                golden frame), ownChannel? („Własny kanał” – else a post on the
 *                                forum), member? (a streamer's Discord account), logo?, announce? } → { partner, warning, announced } – the place, the card,
 *                                the featured server (src/features/partners.js, streamers.js); announce: a card on
 *                                #📢 ogłoszenia, no ping. kind 'streamer': a post under 🎬 MEDIA – at least one
 *                                of twitch / youtube / kick / tiktok, the invite and the Minecraft fields optional
 *   PUT    partners/<id>         the same fields (logo: a new token, null to take it off, left out to keep it)
 *   POST   partners/<id>/bump    „Bump”: their post is made anew on top of the forum (own channel: over the others), the
 *                                old one goes, one ping of 🤝 Ping partnerski → { partner, warning, pinged }
 *   POST   partners/<id>/member  { member } – a streamer's Discord account (null: nobody): the 🎬 Streamer / Media role and
 *                                the entry in „Media” come by themselves (src/features/streamermedia.js) → { partner, role }
 *   DELETE partners/<id>[?announce=1]  ends it: the channel, the featured server, the logo; announce – a goodbye card
 *   GET    pings                 (owner) → „Powiadomienia” (src/features/pingsdm.js): { roles, channels, job }
 *   POST   pings/dm              (owner) { role (id or name, "" = the verified role), again?, text?, ask? } → { job } – the
 *                                notification list by DM to every verified member with the role, slowly, once each;
 *                                ask („pingGiveaways”, „giveaway”): one notification role as a yes / no question instead
 *   POST   pings/dm/stop         (owner) → { job }
 *   POST   pings/panel           (owner) { channel (id or name), text? } → { url, channelId, channelName } – a card with
 *                                the „Wybierz powiadomienia” button (a click opens the member's own private list)
 *   GET    codes                 → „Kody” (Hammer Launcher's site – src/web/codes.js): { promos, items, plans, currency,
 *                                looks (what an item on a code can give: every thing of the launcher, also the titles
 *                                to earn – src/features/giveawayrewards.js), canPromo, support ({ percent, days } | null), gifts (only for CEO /
 *                                Co-CEO), giftPrizes (the prize picker's things), canGift }
 *   POST   codes/promos          (owner – it is money) { code, kind: 'promo' | 'creator', discountType: 'amount' | 'percent',
 *                                amount (zł) | percent, maxUses?, oncePerPerson, firstOnly, expiresAt?, plus? (works on
 *                                Hammer+), plans?, hammers? (works on packs of młotki), packs?, percents? { plans
 *                                { <plan id>: 1–90 | '' }, packs { <pack id>: 1–90 | '' } } (a product's own percent –
 *                                '' or left out: the main percent), creatorName?,
 *                                creatorDiscord? (an ID or a nick on the server), creatorDiscordName?, creatorNick? (the
 *                                creator's Minecraft nick – checked at Mojang; their młotki go there), rewardType?
 *                                ('none' | 'fixed' | 'percent'), rewardValue?, creatorTiktok?, creatorTwitch?,
 *                                creatorKick?, creatorYoutube?, note? } → { promo, dm? } – a creator code with a
 *                                Discord account: the bot DMs the creator the details (dm: delivered or not)
 *   PUT    codes/promos/<code>   (owner) the same fields, or { active } alone → { promo, dm? } (a new person or changed
 *                                terms: the creator gets the details again)     DELETE codes/promos/<code> (owner)
 *   POST   codes/promos/<code>/notify  (owner) the details DM once more → { promo, dm }
 *   GET    codes/members?q=      (owner) members for the creator's Discord picker → { members: [{ id, name, username, avatar }] }
 *   PUT    codes/picture?type=cape|skin  the request body is a PNG (cape 2:1 up to 1024×512, skin 64×64 / 64×32, ≤ 256 KB)
 *                                → { upload (a token for the form), width, height }
 *   POST   codes/items           { code, name, description?, type: 'cape' | 'skin' | 'cosmetic' | 'emote', picture (upload),
 *                                variant?, slot + ref (cosmetic), emote, og, maxPeople?, plusOnly, nicks?, expiresAt?, days? }
 *                                → { item }
 *   PUT    codes/items/<id>      the same fields (picture: a new token to change it), or { active } alone → { item }
 *   DELETE codes/items/<id>      the item and its picture go (whoever had it loses it)
 *   DELETE codes/items/<id>/owners/<mc>  takes it back from one player
 *   POST   codes/gifts           (👑 CEO / 🔱 Co-CEO – młotki and Hammer+) „Kod-prezent” (src/web/giftcodes.js) { parts
 *                                [{ type: 'hammers', amount } | { type: 'plus', days } | { type: 'thing', key }], name?, code?
 *                                (own; else HG-…), maxUses? (1), days? | expiresAt?, note?, from? ('agent') } → { gift }
 *   PUT    codes/gifts/<id>      (CEO / Co-CEO) { active } → { gift }      DELETE codes/gifts/<id> – only one nobody used
 *   GET    codes/gifts?q=&page=&limit=   (CEO / Co-CEO) every gift code, the newest first – { items (gift rows), … };
 *                                q looks in the code, its name, note, prizes and who entered it
 *   GET    codes/gifts/<id>/uses?q=&page=&limit=   (CEO / Co-CEO) „Kto wpisał”, the newest first – { items: [{ nick, at,
 *                                done, failed }], … }
 *   GET    codes/items/<id>/owners?q=&page=&limit= „Kto ma” an item on a code, the newest first – { items: [{ mc, nick,
 *                                n, at, until, holds }], … }
 *   GET    shop                  → „Sklep” (Hammer Launcher's site – src/web/shop.js): { packs, standardPacks, daily, deal,
 *                                  today, dealPick, kinds, things, stats, top, recent, currency, minimum, canEdit }
 *   …      things…               „Przedmioty”: every thing, rozdania („daj wszystkim”), titles to earn – src/web/thingsadmin.js
 *   …      seasons…              „Sezony”: the running one, the coming ones, the archive with „Dodaj do Sklepu” – src/web/seasonsadmin.js
 *   …      events…               „Wydarzenia”: random missions, the owner's events, what was before – src/web/eventsadmin.js
 *   …      boost…                „Hammer Boost”: prices, free days, codes, who bought – src/web/boostadmin.js
 *   GET    shop/wallet?nick=     → { wallet | null, account { mc, nick } } – one account's młotki, purchases and history
 *   GET    shop/wallets?q=&page=&limit=  → „Najbogatsze portfele”: every wallet, the most młotki first – { items: [{ mc,
 *                                  nick, hammers, things, spent }], total, page, pages, limit, q }
 *   GET    shop/moves?q=&page=&limit=    → „Ostatnie ruchy”: every wallet's lines, the newest first – { items: [{ at, d,
 *                                  why, text, key?, mc, nick }], … } (each wallet keeps its newest 30 lines)
 *   PUT    shop/packs            (owner – it is money) { packs: [{ hammers, price, badge? }] } → { packs } ([]: the standard ones) – edited in the Hammer+ tab
 *   PUT    shop/settings         (owner) { daily?, deal?, dealPick? { key | null (random), today }, kinds? { kind: price }
 *                                  (the panel no longer sends them), items? { key: price | 0 | null }, plus?, plusPercent?,
 *                                  reforge? { on, <extra>: price } („Przekuwanie” – src/web/reforge.js) }
 *   PUT    shop/limited          (owner) „Edycje limitowane” (src/web/limited.js): { key, from (ms | null – od zaraz), until
 *                                  (ms), outOfPlus? (take it out of the Hammer+ set) } | { key, end: true } | { key,
 *                                  clear: true } → { change, row, outOfPlus, … GET shop }; 409 with inPlus: true while it is in
 *                                  the set and outOfPlus was not said
 *   POST   shop/grant            (owner) { nick, amount (negative: take away), note? } → { amount, hammers, nick }
 *   GET    messages              → „Wiadomości”: { messages (the contact form's, newest first), unread, topics,
 *                                  mail { ready, to, from, host, port, address, last }, canDelete, canTest }
 *   GET    messages/count        → { unread, total } – the number on the tab
 *   PUT    messages/<id>         { read: true | false } → { item, unread }      POST messages/read-all → { unread: 0 }
 *   DELETE messages/<id>         (owner) → { ok, unread }
 *   POST   messages/test         (owner) a test e-mail to the contact address → { ok, to, reason } – the real result
 *   POST   messages/<id>/reply   { subject?, text } – „Odpowiedz”: the answer goes out by e-mail at once (from the site's
 *                                mail account to the sender, Reply-To the contact address, their message quoted under
 *                                it) → { ok: true, item, to } | 502 / 503 { error (the real reason), item } – every
 *                                attempt is kept on the message (replies), a sent one marks it read
 *   GET    community?state=&q=   → „Społeczność”: { overview, gallery { counts, pictures }, ranking, blocked }
 *   GET    community/summary     → { overview, counts (pictures per state), blocked } – the tab without its long lists
 *   GET    community/gallery?state=&q=&page=&limit=  → { state, counts, items (pictures), total, page, pages, limit, q }
 *   GET    community/ranking?q=&page=&limit=         → the FPS ranking, the best first – { items, total, page, pages, … }
 *   GET    community/picture/<id>  a gallery picture (any state – the panel looks at the waiting ones)
 *   PUT    community/picture/<id>  { state: 'approved' | 'rejected', note? } → the list again
 *   DELETE community/picture/<id>  → the list again (the file goes too)
 *   DELETE community/ranking/<id>  a result out of the FPS ranking
 *   GET    community/chat?q=&page=&limit=            → { overview (numbers only), reports (paged), bans } – what players reported on the
 *                                launcher's chat; nothing else of it can be read here (src/web/chat.js)
 *   PUT    community/chat/<report id>  { remove?: true, ban?: days | 0 (for good) } – the report is settled
 *   PUT    community/chatban/<mc>  { days: n | 0 | null } – a player off the chat, or back on it
 *   PUT    community/blocked/<mc>  { blocked: true | false, reason? } – shut an account out of uploads, reports and
 *                                invitations (or let it back in)
 *   GET    giveaways             → „Giveawaye na Discordzie” (Hammer Launcher's site – src/features/giveaways.js through
 *                                the bot's panelGiveaways): { connected, giveaways [{ id, prize, ended, endsAt, channel, url,
 *                                entries, winnersCount, hammers, plusDays, paysHammers, rewards [{ label, place, parts }],
 *                                winners [{ id, name, place, out, deadline, claim { …, parts } }] }], channels, roles,
 *                                standard (the giveaway channel), canHammers, maxHammers, owner, leader (👑 CEO / 🔱 Co-CEO –
 *                                only they start, end and reroll: POST giveaways… answers 403 to anyone else), prizes (the picker:
 *                                src/features/giveawayrewards.js options() – things by kind, Hammer+ plans, limits) } –
 *                                the running ones and the newest 12 ended; with ?q / ?page / ?limit `giveaways` is a page
 *                                of every one (running first; q: prize, channel, winners, claim nicks) and items / total /
 *                                page / pages come along
 *   POST   giveaways             { prize? (named after the prizes when empty), duration ('30m', '2h', '1d12h'), winners?,
 *                                description?, channel? (id – empty: the giveaway channel), requiredRole?, minInvites?,
 *                                ping?, plusDays? (0 = forever), hammers? (młotki for EACH winner), rewards? { all [part],
 *                                places [[part]] } (part: { type: 'hammers', amount } | { type: 'plus', days } | { type:
 *                                'thing', key }) } – 👑 CEO / 🔱 Co-CEO only (młotki too) → the list again + started
 *                                { id, prize, url }
 *                                (endsAt (ms) – the panel's calendar – instead of duration; premiumOnly: true – only
 *                                members whose Discord account is linked to a Minecraft account may join)
 *   PUT    giveaways/<id>        „Edytuj” on a running one: { endsAt?, prize?, description?, winners?, requiredRole? ('' =
 *                                everyone), minInvites?, rewards?, asCode?, premiumOnly? } – only what is sent changes, the card is
 *                                drawn again (giveaways.edit) → the list again + edited { id, prize, changes [key] }
 *   POST   giveaways/<id>/end    the giveaway ends now, winners drawn → the list again + winners
 *   POST   giveaways/<id>/reroll { winners? (1–20) } new winner(s) for an ended one (CEO / Co-CEO, młotki too) → the same;
 *                                { premium: true } – only the winners without a linked Minecraft account are replaced,
 *                                one new for each, and the giveaway becomes premium-only → + replaced [id]
 *   GET    contests              → „Konkursy” (Hammer Launcher's site – src/web/contests.js): { contests, places, maxDays, limits }
 *   POST   contests              { title, description, start (ms | null = now), end (ms), prizes [days 1st, 2nd, 3rd], announce? }
 *   PUT    contests/<id>         { title?, description?, start?, end?, prizes? } – not once the winners are confirmed
 *   POST   contests/<id>/close   the voting ends now
 *   POST   contests/<id>/winners { announce? } – the winners confirmed: the prizes go onto the winning entries' Minecraft
 *                                accounts as Hammer+ codes (like /hammerplus grant, the code by DM); announce: the
 *                                results posted on Discord
 *   DELETE contests/<id>/entries/<entryId>   an entry out (its votes go with it)
 *   DELETE contests/<id>          a contest that gave no prizes
 *   GET    votes                 → „Głosowanie” (/glosowanie – src/web/polls.js): every voting with its numbers, never who voted
 *   POST   votes { title, text, picks, end (ms | null), options [{ id?, icon, title, text, area }] } (owner) · PUT votes/<id> ·
 *          POST votes/<id>/close · POST votes/<id>/state { option, state: 'doing' | 'done' | null } · DELETE votes/<id>
 *
 * Every change must come from the panel itself (the Origin header is required and must be this site), and each one is
 * written to the bot's log channel with who did it (a message marked as read keeps that on itself: readBy, readAt).
 */

const config = require('../lib/config');
const db = require('../lib/db');
const profile = require('../lib/profile');
const store = require('./store');
const releases = require('./releases');
const premiere = require('./premiere');
const plusLib = require('../lib/plus');
const mail = require('../lib/mail');
const season = require('../lib/season');
const community = require('./community');
const chat = require('./chat');
const serveraddress = require('./serveraddress');
const contests = require('./contests');
const contact = () => require('./contact'); // (it uses line / block from this file)
const codes = require('./codes');
const shop = require('./shop'); // „Sklep” – młotki
const reforge = require('./reforge'); // „Przekuwanie”
const limited = require('./limited'); // „Edycja limitowana”: until when a thing can be got
const giveawayRewardsLib = require('../features/giveawayrewards'); // the giveaway prize picker and its labels
const giftcodes = require('./giftcodes'); // „Kod-prezent” – młotki, Hammer+ and looks in one code
const paging = require('./paging'); // the lists that grow with time: a page at a time, searched by nick

const PREFIX = '/api/admin/';
const LEVELS = ['info', 'warning', 'critical'];
const MAX_PLANS = 8;
const MAX_PLAN_PRICE = 100_000_00; // in the smallest unit
const MAX_NOTES = 2000; // what the launcher shows of „Co nowego” (hammer-launcher src/main/selfupdate.js MAX_NOTES)
const problem = (status, message) => Object.assign(new Error(message), { status });

/** Cut to max characters – never through the middle of an emoji (half of one shows as „�” everywhere). */
const cut = (text, max) => {
  const out = text.slice(0, max);
  return /[\ud800-\udbff]$/.test(out) ? out.slice(0, -1) : out;
};
/** One line of text: control and direction characters out, spaces squeezed, cut to max. */
const line = (value, max) => cut(String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim(), max);
/** Text that may have line breaks. */
const block = (value, max) => cut(String(value ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g, ' ').replace(/\n{3,}/g, '\n\n').trim(), max);

function httpsUrl(value, what) {
  const text = line(value, 500);
  if (!text) return null;
  let url;
  try {
    url = new URL(text);
  } catch {
    throw problem(400, `${what}: to nie jest poprawny adres.`);
  }
  if (url.protocol !== 'https:' || url.username || url.password) throw problem(400, `${what}: adres musi zaczynać się od https://`);
  return url.href;
}

/** „1 zamówienie”, „3 zamówienia”, „5 zamówień” – a number with its Polish word. */
const count = (n, one, few, many) => `${n} ${n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many}`;

/** "12.11.2026" – the date as the shop's customers write it. */
const plDate = (ms) => require('../lib/intl').dateText(ms, 'pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Warsaw' });

/** A news item as the launcher and the launcher page get it. */
const publicNews = (n) => ({ id: n.id, title: n.title, body: n.body, tag: n.tag ?? null, date: plDate(n.at), at: n.at, url: n.url ?? null, image: n.image ?? null, pinned: Boolean(n.pinned) });
/** The premiere as the „Wersje launchera” form needs it: locked, the day, and whether that day is still ahead. */
function premiereOfReleases(now = Date.now()) {
  const p = store.getPremiere();
  let ahead = false;
  let label = null;
  try {
    const state = require('./pages').launchState(undefined, now);
    ahead = Boolean(state && !state.today);
    label = state?.label ?? null;
  } catch {
    ahead = false;
  }
  return { locked: p.locked, opened: Boolean(p.openedAt), label, ahead };
}
const publicAlert = (a) => (a ? { id: a.id, level: a.level, text: a.text, url: a.url ?? null, until: a.until ?? null } : null);

function newsFields(body, { partial = false } = {}) {
  const out = {};
  if (!partial || body.title !== undefined) {
    out.title = line(body.title, 120);
    if (!out.title) throw problem(400, 'Wpisz tytuł aktualności.');
  }
  if (!partial || body.body !== undefined) out.body = block(body.body, 600);
  if (!partial || body.tag !== undefined) out.tag = line(body.tag, 24) || null;
  if (!partial || body.url !== undefined) out.url = httpsUrl(body.url, 'Link');
  if (!partial || body.image !== undefined) out.image = httpsUrl(body.image, 'Obrazek');
  if (!partial || body.pinned !== undefined) out.pinned = Boolean(body.pinned);
  return out;
}

/** Stripe's smallest charge in this currency, in its smallest unit (grosze, cents) – below it Stripe refuses the payment page. */
function planMinimum(currency) {
  const { MINIMUM, DECIMALS } = require('../features/stripe');
  const cur = String(currency ?? '').toLowerCase();
  return Math.round((MINIMUM[cur] ?? 0.5) * 10 ** (DECIMALS[cur] ?? 2));
}
function planFields(raw, used, currency) {
  const name = line(raw?.name, 60);
  const days = Number(raw?.days);
  const price = Number(raw?.price);
  if (!name) throw problem(400, 'Każdy plan Hammer+ potrzebuje nazwy.');
  if (!Number.isInteger(days) || days < 0 || days > plusLib.MAX_DAYS) throw problem(400, `Plan „${name}”: liczba dni od 0 (na zawsze) do ${plusLib.MAX_DAYS}.`);
  const least = planMinimum(currency);
  if (!Number.isInteger(price) || price < least || price > MAX_PLAN_PRICE) throw problem(400, `Plan „${name}”: cena musi wynosić co najmniej ${(least / 100).toFixed(2).replace('.', ',')}${currency ? ` ${String(currency).toUpperCase()}` : ''} – niższej kwoty Stripe nie przyjmie.`);
  const wanted = /^[a-z0-9-]{1,24}$/.test(String(raw?.id ?? '')) ? String(raw.id) : `p${days || 'x'}`;
  let id = wanted;
  for (let n = 2; used.has(id); n += 1) id = `${wanted.slice(0, 20)}-${n}`;
  used.add(id);
  return { id, name, days, price };
}

// ── „Ogłoszenia”: the card the bot posts on #📢 ogłoszenia (src/features/announce.js buildPanelAnnouncement) ──
const ANN_KINDS = ['ogloszenie', 'aktualizacja', 'wydarzenie', 'wazne'];
const ANN_PINGS = ['none', 'role', 'everyone'];
const ANN_LIMITS = { title: 120, text: 3500, label: 80, url: 500 }; // a card's text may have 4000 characters in all
const ANN_PING_TEXT = { none: '', role: ' z pingiem roli 📢 Ogłoszenia', everyone: ' z pingiem `@everyone`' };

function annUrl(value, what) {
  if (String(value ?? '').trim().length > ANN_LIMITS.url) throw problem(400, `${what}: adres może mieć najwyżej ${ANN_LIMITS.url} znaków.`);
  return httpsUrl(value, what);
}

/** The form, checked: every message in Polish, every length within what Discord takes. */
function announcementFields(body, owner) {
  const title = line(body.title, 1000);
  if (!title) throw problem(400, 'Wpisz tytuł ogłoszenia.');
  if (title.length > ANN_LIMITS.title) throw problem(400, `Tytuł może mieć najwyżej ${ANN_LIMITS.title} znaków (teraz ${title.length}).`);
  const text = block(body.text, 20_000);
  if (!text) throw problem(400, 'Wpisz treść ogłoszenia.');
  if (text.length > ANN_LIMITS.text) throw problem(400, `Treść może mieć najwyżej ${ANN_LIMITS.text} znaków (teraz ${text.length}).`);
  if (!ANN_KINDS.includes(body.kind)) throw problem(400, 'Wybierz rodzaj ogłoszenia.');
  const image = annUrl(body.image, 'Obrazek');
  const label = line(body.buttonLabel, 1000);
  const url = annUrl(body.buttonUrl, 'Link w przycisku');
  if (label && !url) throw problem(400, 'Przycisk: wpisz też link (https://…) – albo usuń napis.');
  if (url && !label) throw problem(400, 'Przycisk: wpisz też napis na przycisku – albo usuń link.');
  if (label.length > ANN_LIMITS.label) throw problem(400, `Napis na przycisku może mieć najwyżej ${ANN_LIMITS.label} znaków.`);
  const ping = body.ping ?? 'none';
  if (!ANN_PINGS.includes(ping)) throw problem(400, 'Wybierz, kogo powiadomić.');
  if (ping === 'everyone' && !owner) throw problem(403, 'Ping @everyone może wysłać tylko właściciel serwera.');
  if (ping === 'everyone' && body.confirmEveryone !== true) throw problem(400, 'Potwierdź, że chcesz powiadomić wszystkich (@everyone).');
  return { title, text, kind: body.kind, image, button: url ? { label, url } : null, ping, banner: body.banner !== false };
}

/** A history row as the panel lists it. */
function announcementRow(a) {
  const user = (id) => (id ? { id, name: store._state().users[id]?.name ?? null } : null);
  return { id: a.id, title: a.title, kind: a.kind, ping: a.ping, at: a.at, by: user(a.by), url: a.url, crossposted: Boolean(a.crossposted), deletedAt: a.deletedAt ?? null, deletedBy: user(a.deletedBy) };
}

// ── „Wiadomości”: what came through the website's contact form (src/web/contact.js) ──
const PENDING_MS = 5 * 60_000; // an e-mail still "on its way" after this long never left (the bot was restarted meanwhile)
const REPLY = { text: 4000, subject: 200, kept: 20 }; // an answer's length, its subject (as mail.js sends it), the attempts kept on a message
const userRef = (id) => (id ? { id, name: store._state().users[id]?.name ?? null } : null);
/** The subject an answer starts with: „Re: Pomoc z launcherem – Hammer Launcher”. */
const replySubject = (m) => `Re: ${contact().topicLabel(m.topic)} – ${config.brand.name}`;

/** A message as the panel lists it. */
function messageRow(m, now = Date.now()) {
  const stale = m.mail === 'pending' && now - m.at > PENDING_MS;
  return {
    id: m.id, at: m.at, name: m.name, email: m.email, topic: m.topic, topicLabel: contact().topicLabel(m.topic), text: m.text,
    user: m.user ? { id: m.user.id, name: m.user.name ?? null, username: m.user.username ?? null } : null,
    read: Boolean(m.read), readAt: m.readAt ?? null, readBy: m.readBy ? { id: m.readBy, name: store._state().users[m.readBy]?.name ?? null } : null,
    mail: stale ? 'failed' : m.mail ?? 'off', mailError: stale ? 'Bot został uruchomiony ponownie, zanim e-mail wyszedł.' : m.mailError ?? null,
    replies: (m.replies ?? []).map((r) => ({ text: r.text, subject: r.subject, at: r.at, by: userRef(r.by), ok: Boolean(r.ok), error: r.error ?? null })),
    answered: (m.replies ?? []).some((r) => r.ok), replySubject: replySubject(m),
  };
}

/** Is e-mail on, where it goes and how the newest attempt went – never the password. */
function mailInfo() {
  const s = mail.status();
  return { ready: s.ready, to: s.to, from: s.from, host: s.host, port: s.port, hasPassword: s.hasPassword, address: config.contact?.email || null, last: s.last };
}

/** A visitor's name on its way into the log channel: nothing in it works as Discord markdown, a link or a mention. */
const plainName = (name) => String(name ?? '').replace(/[\\`*_~|[\]()<>@#:/]/g, '').trim() || '—';

/** Sums for the dashboard out of the day counters: the last `days` days, oldest first. */
function series(map, days, pick = (v) => v ?? 0, now = Date.now()) {
  const out = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = store.dayOf(now - i * 86_400_000);
    out.push({ day, value: pick(map[day]) });
  }
  return out;
}

const hereCounts = (h) => {
  const p = h.people?.();
  return p ? { game: p.game.count, client: p.game.client, launcher: p.launcher.count } : null;
};
function overview(h) {
  const now = Date.now();
  const st = store.stats();
  const orders = store.allOrders().filter((o) => o.status === 'paid');
  const since = (days) => orders.filter((o) => (o.paidAt ?? o.created * 1000) > now - days * 86_400_000);
  const sum = (list) => list.reduce((s, o) => s + o.amount, 0);
  const launches = series(st.launches, 14, (v) => v?.unique ?? 0, now);
  const today = st.launches[store.dayOf(now)] ?? { total: 0, unique: 0, versions: {} };
  const state = store._state();
  return {
    release: releases.publicInfo(h.publicUrl()),
    downloads: { days: series(st.downloads, 14, undefined, now), total30: series(st.downloads, 30, undefined, now).reduce((s, d) => s + d.value, 0), total: store.downloadsTotal() }, // total: as „📥 Pobrania” on Discord
    launches: { days: launches, today: today.unique, versions: today.versions },
    playing: h.playing?.() ?? 0, // accounts in a game with Hammer Client right now
    here: hereCounts(h), // in a game / with the launcher open (GET here says who)
    orders: { paid7: since(7).length, revenue7: sum(since(7)), paid30: since(30).length, revenue30: sum(since(30)), currency: h.currency() },
    accounts: { users: Object.keys(state.users).length, cloud: Object.keys(state.cloud).length, capes: Object.keys(state.capes).length },
    plus: { ready: plusLib.ready(), active: h.plus.active(), plans: store.plusPlans().length },
    news: store.newsList().length,
    alert: publicAlert(store.getAlert(now)),
    season: season.current(store.getSeason().mode, now),
    community: community.overview(),
    // „Status usług” (src/web/status.js) – Microsoft, Mojang, Modrinth, Fabric: is anything down right now? (launcher only)
    status: profile.launcher ? require('./status').overview(now) : null,
    setup: { auth: h.authReady(), payments: h.paymentsReady(), paymentsTest: Boolean(h.paymentsReady() && h.paymentsTest?.()), webhook: h.webhookReady(), unknownProxy: h.unknownProxy?.() ?? null, publicUrl: h.publicUrl(), invitesPaused: Boolean(h.invitesPaused?.()), inviteFailing: Boolean(h.ownInviteFailing?.()) },
  };
}

/** „Społeczność” as the panel shows it – ?state= picks the gallery's list, ?q= searches the ranking. */
// ───────────── „Konkursy” ─────────────
const contestsJson = () => ({ contests: contests.adminList(), places: contests.PLACES, maxDays: contests.MAX_PRIZE_DAYS, limits: contests.LIMITS });
/** Does the contest form give any place a gift code? */
const hasGifts = (input) => Array.isArray(input.gifts) && input.gifts.some((g) => (Array.isArray(g) ? g.length : String(g ?? '').trim()));
const plDay = (ms) => {
  const p = require('../lib/intl').dateParts(ms, 'en-GB', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`;
};
const daysText = (n) => `${n} ${n === 1 ? 'dzień' : 'dni'}`;
const plNumber = (n) => Number(n).toLocaleString('pl-PL');

// ───────────── „Giveawaye na Discordzie” ─────────────
const MAX_GIVEAWAY_HAMMERS = 100_000; // = giveaways.MAX_HAMMERS = shop.MAX_PRIZE (a test keeps the three equal)
/** The panel's (and Hammer AI's) giveaway form → what giveaways.start takes. Nothing here is trusted further on. */
function giveawayFields(input) {
  const whole = (value, min, max, what) => {
    if (value === undefined || value === null || value === '') return null;
    const n = Number(value);
    if (typeof value === 'boolean' || !Number.isInteger(n) || n < min || n > max) throw problem(400, `${what}: liczba całkowita od ${min} do ${plNumber(max)}.`);
    return n;
  };
  // the panel's calendar sends the end itself (endsAt, ms); Hammer AI's card how long (duration: '1d', '2h'…)
  const endsAt = input.endsAt === undefined || input.endsAt === null || input.endsAt === '' ? null : Number(input.endsAt);
  if (endsAt !== null && !Number.isFinite(endsAt)) throw problem(400, 'Wybierz w kalendarzu, kiedy giveaway ma się skończyć.');
  const durationMs = endsAt === null ? require('../lib/utils').parseDuration(line(input.duration, 20)) : null;
  if (endsAt === null && !durationMs) {
    throw problem(400, line(input.duration, 20) ? 'Jak długo ma trwać giveaway? Np. 30m, 2h, 1d, 1w albo 1d12h.' : 'Kiedy giveaway ma się skończyć? Wybierz datę i godzinę w kalendarzu.');
  }
  return {
    prize: line(input.prize, 120),
    durationMs,
    endsAt,
    winners: whole(input.winners, 1, 20, 'Liczba zwycięzców') ?? 1,
    description: block(input.description, 600) || null,
    channel: line(input.channel, 100) || null,
    requiredRole: line(input.requiredRole, 100) || null,
    minInvites: whole(input.minInvites, 0, 100, 'Minimalna liczba zaproszeń') || null,
    ping: input.ping !== false,
    plusDays: whole(input.plusDays, 0, 3650, 'Hammer+ (dni, 0 = na zawsze)'),
    hammers: whole(input.hammers, 0, MAX_GIVEAWAY_HAMMERS, 'Młotki dla każdego zwycięzcy') || null,
    rewards: giveawayRewards(input.rewards),
    // „Nagroda jako kod” (a gift code per winner, no Minecraft nick): the form's box and the Hammer AI card are ticked
    // by default and always send it; a client that does not send it (an admin page from before) keeps the nick flow
    asCode: input.asCode === true,
    // „Tylko Minecraft premium”: only members whose Discord account is linked to a Minecraft account may join – the
    // form's box and the Hammer AI card are ticked by default and always send it
    premiumOnly: input.premiumOnly === true,
  };
}
/**
 * „Edytuj” on a running giveaway: only the keys sent change – endsAt (ms), prize, description, winners, requiredRole
 * ('' = everyone), minInvites, rewards (null = none the bot hands out), asCode. Shapes only; giveaways.edit checks.
 */
function giveawayEditFields(input) {
  const out = {};
  const sent = (key) => input[key] !== undefined;
  if (sent('endsAt')) {
    const endsAt = Number(input.endsAt);
    if (input.endsAt === null || input.endsAt === '' || !Number.isFinite(endsAt)) throw problem(400, 'Wybierz w kalendarzu, kiedy giveaway ma się skończyć.');
    out.endsAt = endsAt;
  }
  if (sent('prize')) out.prize = line(input.prize, 120);
  if (sent('description')) out.description = block(input.description, 600) || null;
  if (sent('winners')) out.winners = Number(input.winners);
  if (sent('requiredRole')) out.requiredRole = line(input.requiredRole, 100);
  if (sent('minInvites')) out.minInvites = input.minInvites === null || input.minInvites === '' ? 0 : Number(input.minInvites);
  if (sent('rewards')) out.rewards = giveawayRewards(input.rewards);
  if (sent('asCode')) out.asCode = input.asCode === true;
  if (sent('premiumOnly')) out.premiumOnly = input.premiumOnly === true;
  return out;
}
/** One change of an edited giveaway in words, for the log: „koniec: 21.12, 18:00 → 26.12, 18:00”. */
function giveawayChangeWords({ what, from, to }) {
  const say = { endsAt: 'koniec', prize: 'nazwa', description: 'opis', winnersCount: 'zwycięzców', requiredRoleId: 'kto może dołączyć', minInvites: 'min. zaproszeń', rewards: 'nagrody', asCode: 'nagroda jako kod', premiumOnly: 'tylko Minecraft premium' }[what] ?? what;
  const value = (v) => {
    if (what === 'endsAt') return plDay(v);
    if (what === 'requiredRoleId') return v ? `<@&${v}>` : 'każdy';
    if (what === 'asCode' || what === 'premiumOnly') return v ? 'tak' : 'nie';
    if (what === 'minInvites') return v ? String(v) : 'bez wymogu';
    if (what === 'description') return v ? `„${String(v).replace(/\s+/g, ' ').slice(0, 60)}${String(v).length > 60 ? '…' : ''}”` : 'bez opisu';
    if (v === null || v === undefined || v === '') return what === 'rewards' ? 'brak' : '–';
    return what === 'prize' || what === 'rewards' ? `„${v}”` : String(v);
  };
  return `${say}: ${value(from)} → ${value(to)}`;
}
/**
 * The picked prizes as they came – only their shape here (src/features/giveawayrewards.js clean() checks every value
 * and that each thing still exists): { all: [part], places: [[part]] } | null.
 */
function giveawayRewards(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) throw problem(400, 'Nagrody: nieczytelna lista – wybierz je jeszcze raz.');
  const part = (p) => {
    const { type, amount, days, key } = Object(p);
    return { type: line(type, 20), ...(amount !== undefined && { amount }), ...(days !== undefined && { days }), ...(key !== undefined && { key: line(key, 80) }) };
  };
  const set = (list) => (Array.isArray(list) ? list.slice(0, 20).map(part) : []);
  const places = Array.isArray(raw.places) ? raw.places.slice(0, 30).map(set) : [];
  return { all: set(raw.all), ...(places.length && { places }) };
}
/** A place's gift code in words („kod-prezent: 1000 młotków, Skrzydła: Smocze”) – '' without one. */
const giftWords = (c, i) => (Array.isArray(c.gifts?.[i]) && c.gifts[i].length ? `kod-prezent: ${c.gifts[i].map(giveawayRewardsLib.partWords).join(', ')}` : '');
const prizeText = (prizes, c = {}) => prizes.map((d, i) => [d ? daysText(d) : '', giftWords(c, i)].filter(Boolean).join(' + ')).map((t, i) => (t ? `${i + 1}. miejsce ${t}` : null)).filter(Boolean).join(', ') || 'bez nagród';
/** The Discord post of a new contest (Polish – players read it). */
const contestNews = (c) =>
  [
    c.description,
    `**Nagrody:** ${c.prizes.map((d, i) => [d ? `${daysText(d)} Hammer+` : '', giftWords(c, i)].filter(Boolean).join(' + ')).map((t, i) => (t ? `${i + 1}. miejsce – ${t}` : null)).filter(Boolean).join(' · ') || 'chwała i miejsce w historii'}`,
    `**Do kiedy:** ${plDay(c.end)}`,
    'Zgłoś swój zrzut z galerii graczy i głosuj na stronie konkursu. Potrzebujesz konta Minecraft połączonego z Discordem w Hammer Launcherze.',
  ].filter(Boolean).join('\n\n');
/** The Discord post of the results. */
const resultsNews = (c) =>
  [
    c.winners.map((w) => `**${w.place}. miejsce:** ${w.name || 'gracz'} – ${w.votes} ${w.votes === 1 ? 'głos' : w.votes % 10 >= 2 && w.votes % 10 <= 4 && (w.votes % 100 < 12 || w.votes % 100 > 14) ? 'głosy' : 'głosów'}${w.days ? ` · ${daysText(w.days)} Hammer+` : ''}${w.giftId ? ' · kod-prezent' : ''}`).join('\n'),
    'Gratulacje! Nagrody są już na kontach Minecraft zwycięzców. Dziękujemy wszystkim za zrzuty i głosy.',
  ].join('\n\n');

/** „Zgłoszenia z czatu”: the reported messages (the waiting ones first), who is off the chat, and numbers. */
function chatJson(url) {
  const reports = [...chat.reportList()].sort((a, b) => (a.state === 'new' ? 0 : 1) - (b.state === 'new' ? 0 : 1) || b.at - a.at);
  return { overview: chat.overview(), ...paging.pageOf(reports, paging.params(url, { limit: 10 }), { text: (r) => [r.name, r.byName, r.message.text, r.reasonText, r.group] }), bans: chat.banList() };
}
function communityJson(url) {
  const state = ['pending', 'approved', 'rejected'].includes(url.searchParams.get('state')) ? url.searchParams.get('state') : 'pending';
  return { overview: community.overview(), gallery: { state, ...community.adminGallery(state) }, ranking: community.adminRanking(url.searchParams.get('q') ?? ''), blocked: community.blockedList() };
}

/** „Motyw sezonowy” as the panel shows it. */
function seasonJson(h) {
  const saved = store.getSeason();
  return { mode: saved.mode, current: season.current(saved.mode), labels: season.LABELS, by: saved.by, at: saved.at, discord: h.seasonDiscord?.() ?? null };
}

/** A release as the panel lists it. */
const releaseJson = (r, current) => ({ version: r.version, file: r.file, blockmap: r.blockmap ?? null, size: r.size, signed: Boolean(r.signature), notes: r.notes ?? '', minVersion: r.minVersion ?? null, at: r.at, by: r.by ?? null, downloads: r.downloads ?? 0, current: r.version === current });

function orderRow(o) {
  const user = store._state().users[o.userId];
  return {
    id: o.id, kind: o.kind, status: o.status, amount: o.amount, currency: o.currency, created: o.created * 1000, paidAt: o.paidAt ?? null,
    user: user ? { id: user.id, name: user.name ?? user.username } : { id: o.userId, name: null },
    items: o.items.map((i) => ({ name: i.name, quantity: i.quantity })),
    ticketUrl: o.ticketUrl ?? null, delivered: Boolean(o.delivered), plusNick: o.plus?.nick ?? o.hammers?.nick ?? o.offer?.nick ?? null,
    email: o.email ?? null, mails: o.status === 'paid' ? { buyer: mailRow(o.mails?.buyer), owner: mailRow(o.mails?.owner) } : null,
  };
}

/** What an order can be found by in the panel's search: its number, the buyer, the Minecraft nick, the code, the e-mail. */
function orderText(o) {
  const user = store._state().users[o.userId];
  return [o.id, o.stripe_id, o.userId, user?.name, user?.username, o.plus?.nick, o.hammers?.nick, o.offer?.nick, o.promo?.code, o.email, o.items.map((i) => i.name)];
}
/**
 * „Zamówienia ze strony”: without ?q / ?page / ?limit the newest 100 (as Hammer AI and older pages read them); with
 * them a page of every order (src/web/paging.js) – { orders (= items), items, total, page, pages, limit, q }.
 */
function ordersJson(url) {
  const all = store.allOrders().filter((o) => o.stripe_id || o.status === 'paid');
  if (!paging.asked(url)) return { orders: all.slice(0, 100).map(orderRow) };
  const out = paging.pageOf(all, paging.params(url), { text: orderText, row: orderRow });
  return { orders: out.items, ...out };
}

/**
 * „Zaproś znajomego”: the totals and the 10 who brought the most people – with ?q / ?page / ?limit `top` is a page of
 * everyone who brought somebody (searched by their name or Discord ID), and total / page / pages come along.
 */
function referralsJson(url) {
  if (!paging.asked(url)) return store.referralOverview(10);
  const all = store.referralOverview(Infinity);
  const out = paging.pageOf(all.top, paging.params(url), { text: (t) => [t.name, t.id] });
  return { ...all, top: out.items, ...out };
}

/** Where a Hammer+ code came from, in the words of „Ostatnio wystawione” (what its search finds too). */
const GRANT_SOURCES = { website: 'kupiony na stronie', launcher: 'kupiony w launcherze', offer: 'z oferty / subskrypcji', referral: 'nagroda za polecenie', contest: 'nagroda w konkursie', giveaway: 'wygrana w giveawayu', gift: 'z kodu-prezentu' };
const grantLabel = (source) => GRANT_SOURCES[source] ?? 'wystawiony ręcznie';
/** „Ostatnio wystawione” a page at a time: every code the bot keeps, searched by the nick, where it came from, who gave it. */
function grantsPage(h, url) {
  return paging.pageOf(h.plus.recent(Infinity), paging.params(url), {
    text: (g) => [g.nick, grantLabel(g.source), g.by ? store._state().users[g.by]?.name : null],
    row: (g) => ({ ...g, label: grantLabel(g.source) }),
  });
}

/** What a line of a wallet is, in the words of „Ostatnie ruchy” (= MOVE_WHY in web/public/assets/admin.js). */
const MOVE_WHY = { pack: 'paczka (karta)', daily: 'prezent z Hammer+', buy: 'zakup w sklepie', gift: 'od właściciela', taken: 'korekta', creator: 'kod twórcy', support: 'wsparcie twórcy', season: 'nagroda z sezonu', reforge: 'przekuwanie', present: 'prezent dla znajomego', event: 'nagroda za misję' };

/**
 * How one of an order's e-mails went (src/features/website.js – buyerMail, purchaseMail): { state: 'sent' | 'pending'
 * | 'failed' | 'off' | 'none', to, reason, at } | null (from before e-mails were recorded). One still "on its way"
 * after a few minutes was cut off by a restart.
 */
function mailRow(m, now = Date.now()) {
  if (!m) return null;
  if (m.state === 'pending' && now - (m.at ?? 0) > 5 * 60_000) return { state: 'failed', to: m.to ?? null, reason: 'Bot został uruchomiony ponownie, zanim e-mail wyszedł.', at: m.at ?? null };
  return { state: m.state, to: m.to ?? null, reason: m.reason ?? null, at: m.at ?? null };
}

// ── „Partnerstwa”: a logo is uploaded on its own (the request body is the picture) and waits here, under a token the
// form sends with the partner – so a partner is saved, its card posted and its announcement sent in one go ──
const LOGO_TTL_MS = 60 * 60_000;
const LOGO_WAITING = 12;
const logoUploads = new Map(); // token → { buffer, type, at }

function stageLogo(buffer, type) {
  const now = Date.now();
  for (const [token, item] of logoUploads) if (now - item.at > LOGO_TTL_MS) logoUploads.delete(token);
  while (logoUploads.size >= LOGO_WAITING) logoUploads.delete(logoUploads.keys().next().value);
  const token = require('node:crypto').randomBytes(12).toString('hex');
  logoUploads.set(token, { buffer, type, at: now });
  return token;
}

/** The form's logo field → undefined (keep it), null (take it off) or { buffer, type } (a new picture). */
function logoOf(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const item = typeof value === 'string' ? logoUploads.get(value) : null;
  if (!item) throw problem(400, 'Wybierz plik z logo jeszcze raz – od jego wgrania minęło za dużo czasu (albo bot był w międzyczasie uruchamiany ponownie).');
  return { buffer: item.buffer, type: item.type };
}

/** The request body as bytes – at most `limit` (413 with a Polish sentence when it is more). */
function readBytes(req, limit, tooBig) {
  return new Promise((resolve, reject) => {
    if (Number(req.headers['content-length']) > limit) {
      req.resume();
      return reject(problem(413, tooBig));
    }
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(problem(413, tooBig));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/** „Kody” as the panel shows them. */
/** The gift-code maker's picker: the same things as a giveaway's (Sklep looks, items on a code), their groups, the limits. */
function giftPrizes() {
  const things = giveawayRewardsLib.things();
  return { things, groups: giveawayRewardsLib.groups(things), plans: giveawayRewardsLib.plans(), maxParts: giftcodes.MAX_PARTS, maxUses: giftcodes.MAX_USES, maxHammers: giveawayRewardsLib.MAX_HAMMERS, maxDays: giftcodes.MAX_DAYS };
}
/** „Sklep” as the panel shows it – with the pictures of its things for the picker of „Edycje limitowane”. */
const shopJson = (h, owner) => ({ ...shop.adminJson(h.currency()), looks: giveawayRewardsLib.looks().filter((t) => !t.earned), canEdit: owner });
function codesJson(h, owner, canGift = owner) {
  const named = (id) => (id ? { id, name: store._state().users[id]?.name ?? null } : null);
  return {
    promos: codes.promos().map((p) => ({ ...codes.promoRow(p, { currency: h.currency() }), createdBy: named(p.createdBy) })),
    items: codes.items().map((i) => ({ ...codes.itemRow(i), createdBy: named(i.createdBy) })),
    plans: store.plusPlans(),
    packs: shop.packsJson(h.currency()),
    offers: require('./offers').list().map((o) => ({ id: o.id, name: o.name, price: o.price, billing: o.billing, active: o.active })), // „Oferty i subskrypcje” a code can work on
    maxReward: codes.MAX_REWARD,
    support: shop.supportTerms(), // „Wspieraj twórcę”: { percent, days } | null – said beside a creator code
    currency: h.currency(),
    minimum: codes.minimum(h.currency()),
    looks: giveawayRewardsLib.looks(), // everything the launcher has that an item on a code can give, with pictures
    site: h.publicUrl?.() || '',
    canPromo: owner,
    // „Kody-prezenty” – real młotki and Hammer+: listed for the ones who may make them (as giveaways: CEO and Co-CEO)
    gifts: canGift ? giftcodes.rows() : [],
    giftPrizes: canGift ? giftPrizes() : null,
    canGift,
  };
}

// ───────────── 🎬 Kody twórców ─────────────
/**
 * The creator's Discord field as the panel (or Hammer AI) sent it: a nick becomes the member's ID and name
 * (h.creators.resolve); an ID stays. Nobody fits the nick → a 400 that says what to do.
 */
async function creatorAccount(h, body, existing) {
  const creator = body.kind === 'creator' || (body.kind === undefined && existing?.kind === 'creator');
  if (!creator) return body;
  const out = await creatorMinecraft(h, body, existing);
  const raw = String(out.creatorDiscord ?? '').trim();
  if (!raw || (raw === existing?.creator?.discordId && !out.creatorDiscordName)) return out;
  const who = await h.creators.resolve(raw);
  if (!who) return { ...out, creatorDiscord: '' };
  if (who.error) throw problem(400, who.error);
  return { ...out, creatorDiscord: who.id, creatorDiscordName: who.name ?? out.creatorDiscordName ?? '' };
}

/**
 * The creator's Minecraft nick (the wallet their młotki go to) checked at Mojang: creatorNick → creatorMc and the nick
 * as Mojang spells it. The same nick as before asks nobody; an empty field takes the account off the code.
 */
async function creatorMinecraft(h, body, existing) {
  // (the account is never taken from the request itself – only from Mojang's answer about the nick)
  const { creatorMc: _sent, ...rest } = body;
  if (body.creatorNick === undefined) return rest;
  const nick = line(body.creatorNick, 20);
  if (!nick) return { ...body, creatorNick: '', creatorMc: '' };
  const before = existing?.creator;
  if (before?.mc && String(before.nick ?? '').toLowerCase() === nick.toLowerCase()) return { ...body, creatorNick: before.nick, creatorMc: before.mc };
  const account = await h.plus.lookup(nick);
  return { ...body, creatorNick: account.nick, creatorMc: account.mc };
}

/** What the creator is told about – a change here sends them the card again (also a product's own percent). */
const ownPercents = (map) => Object.entries(map ?? {}).sort(([a], [b]) => a.localeCompare(b));
const promoTerms = (p) =>
  JSON.stringify([p.code, p.percent, p.amount, p.maxUses, p.expiresAt, p.plans, p.oncePerPerson, p.firstOnly, p.active, p.plus !== false, p.hammers === true, p.packs ?? [], p.reward ?? null, p.creator?.mc ?? null, ownPercents(p.percents?.plans), ownPercents(p.percents?.packs), ...(p.offers === true ? [p.offerIds ?? [], ownPercents(p.percents?.offers)] : [])]);

/** The details DM (change: 'new' | 'changed' | 'again') → true / false, written on the code for the panel. */
async function tellCreator(h, p, change) {
  if (!p?.creator?.discordId) return null;
  const ok = await Promise.resolve(h.creators.details(p, change)).catch(() => false);
  codes.told(p.code, ok === true);
  return ok === true;
}

const dmNote = (dm) => (dm === true ? ' · 📩 szczegóły wysłane twórcy na priv' : dm === false ? ' · ⚠️ wiadomość do twórcy nie doszła (zamknięte DM albo nie ma go na serwerze)' : '');

/** „Hammer+”, „młotki”, „Hammer+ i młotki”, „Hammer+, młotki i oferty” – what the code works on. */
const promoThings = (p) => {
  const all = [p.plus !== false ? 'Hammer+' : null, p.hammers === true ? 'młotki' : null, p.offers === true ? 'oferty' : null].filter(Boolean);
  return all.length > 2 ? `${all.slice(0, -1).join(', ')} i ${all.at(-1)}` : all.join(' i ');
};

/**
 * „−10% na Hammer+” – and when the products get different percents, each of them: „−5% do −25% na Hammer+ i młotki
 * (Hammer+ na 30 dni −10%, Hammer+ na zawsze −25%, paczka 1000 −5%)”.
 */
function promoOffer(p, currency) {
  const each = codes.discountList(p, currency);
  return `${codes.promoLabel(p, currency)} na ${promoThings(p)}${each ? ` (${each})` : ''}`;
}

/** „Nick (@Nick na Discordzie) · −10% na Hammer+ · twórca dostaje 100 🔨 za każdy zakup (konto `Nick`) · limit 100 · do 31.12.2026 · TikTok, Twitch” for the log channel. */
function creatorLine(p, currency) {
  const c = p.creator ?? {};
  const channels = require('../features/streamers').links(c.streams).map((l) => l.label);
  return [
    `${c.name ?? '?'}${c.discordId ? ` (<@${c.discordId}>)` : ''}`,
    promoOffer(p, currency),
    p.reward ? `twórca dostaje ${codes.rewardLabel(p)}${c.nick ? ` (konto \`${c.nick}\`)` : ''}` : null,
    p.maxUses ? `limit ${p.maxUses}` : null,
    p.expiresAt ? `do ${new Date(p.expiresAt).toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw' })}` : null,
    channels.length ? channels.join(', ') : null,
  ].filter(Boolean).join(' · ');
}

/** A partner as the panel lists it: who added it, by name. */
const partnerRow = (p) => (p ? { ...p, addedBy: userRef(p.addedBy) } : p);

/** name → when the console last said how far that upload is (one line every few seconds, not one per piece). */
const uploadSaid = new Map();

/**
 * /api/admin/… – h: the website's helpers { send, fail, jsonBody, userOf, limited, originOk } and the bot's side
 * { level, announce, log, plus { grant, recent, inspect, active }, featured { list, add, remove },
 *   announcements { info, bannerFile, post, remove }, partners { info, list, add, update, row,
 *   announce, remove, dropLogo }, currency, publicUrl, authReady,
 *   paymentsReady, webhookReady, statsReset, startOver({ closedChannels }), invite (the Discord invite | null) }.
 */
async function api(req, res, url, h) {
  const route = url.pathname.slice(PREFIX.length).replace(/\/+$/, '');
  const method = req.method === 'HEAD' ? 'GET' : req.method;
  if (h.limited(req, 'admin', 240)) return h.fail(res, 429, 'Zwolnij trochę i spróbuj ponownie.');
  const user = h.userOf(req);
  if (!user) return h.fail(res, 401, 'Zaloguj się przez Discord.');
  const level = await h.level(user.id);
  if (!level) return h.fail(res, 403, `To konto nie ma dostępu do panelu. Panel jest dla właściciela i administratorów serwera ${config.brand.name}.`);
  const owner = level === 'owner';
  const ownerOnly = () => {
    if (!owner) throw problem(403, 'To może zrobić tylko właściciel serwera.');
  };
  // 👑 CEO / 🔱 Co-CEO – the only ones who run giveaways (h.giveaways.allowed); the owner's level always counts
  const giveawayLeader = async (who) => owner || Boolean(await h.giveaways?.allowed?.(who.id));
  if (method !== 'GET' && !h.originOk(req)) return h.fail(res, 403, 'Żądanie odrzucone.');
  const who = `<@${user.id}>`;
  // opts.coin: a line about the launcher's „Sklep” – every 🔨 in it is the currency (the log draws the server's own coin)
  const log = (text, opts) => Promise.resolve(h.log(`${text} · ${who}`, opts)).catch(() => null);
  const [head, ...rest] = route.split('/');
  let arg = null;
  try {
    arg = rest.length ? decodeURIComponent(rest.join('/')) : null;
  } catch {
    return h.fail(res, 404, 'Nie znaleziono'); // a broken %-escape names nothing
  }

  if (method === 'GET') {
    // (launcher: beside each save button the panel says when a running launcher shows the change – src/web/connections.js)
    if (route === 'me') return h.send(res, 200, { user: { id: user.id, name: user.name ?? user.username, avatar: user.avatar ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=64` : null }, level, launcher: require('./connections').refreshNotes() });
    // „Połączenia” on the Pulpit: Discord, the launcher, Hammer AI, Stripe – one row each (src/web/connections.js)
    if (route === 'connections') return h.send(res, 200, require('./connections').overview(h, { owner }), { 'cache-control': 'no-store' });
    if (route === 'here') return h.send(res, 200, (await h.namedPeople?.()) ?? { game: { count: 0, client: 0, unnamed: 0, people: [] }, launcher: { count: 0, unnamed: 0, people: [] } }, { 'cache-control': 'no-store' });
    if (route === 'overview') return h.send(res, 200, overview(h));
    if (route === 'news') return h.send(res, 200, { news: store.newsList().map((n) => ({ ...publicNews(n), by: n.by ?? null, discord: n.discord ?? null })) });
    if (route === 'alert') return h.send(res, 200, { alert: publicAlert(store.getAlert()) });
    if (route === 'season') return h.send(res, 200, seasonJson(h));
    if (route === 'releases') {
      const current = store.currentRelease()?.version ?? null;
      const list = store.releases();
      const used = new Set(list.flatMap((r) => [r.file, r.blockmap]).filter(Boolean));
      return h.send(res, 200, { current, list: list.map((r) => releaseJson(r, current)), files: releases.filesOnDisk().filter((f) => !used.has(f.name)).map((f) => ({ name: f.name, size: f.size })), maxMb: Number(process.env.RELEASE_MAX_MB) || 700, diskFree: releases.diskFree(), canEdit: owner, premiere: premiereOfReleases() });
    }
    // Where an upload that broke off goes on (the same file chosen again in the panel).
    if (route === 'releases/file') {
      ownerOnly();
      return h.send(res, 200, { offset: releases.resumeAt(url.searchParams.get('name') ?? '', Number(url.searchParams.get('total')), url.searchParams.get('key')) });
    }
    if (route === 'plus') return h.send(res, 200, { ready: plusLib.ready(), publicKey: plusLib.ready() ? plusLib.publicKey() : null, plans: store.plusPlans(), grants: h.plus.recent(), currency: h.currency(), canEdit: owner });
    if (route === 'featured') {
      const servers = h.featured.list();
      const bump = h.featured.bump?.() ?? null;
      if (!paging.asked(url)) return h.send(res, 200, { servers, bump });
      const { MAX_SERVERS } = require('../features/featured');
      return h.send(res, 200, { ...paging.pageOf(servers, paging.params(url, { limit: 20 }), { text: (s) => [s.name, s.address, s.description, s.tags, s.mc] }), bump, special: servers.some((s) => s.special), count: servers.length, max: MAX_SERVERS });
    }
    // „Mój serwer” under its own name (src/web/serveraddress.js): the players' names on this domain, the taken-away ones
    if (route === 'server-addresses' && profile.launcher) return h.send(res, 200, { ...serveraddress.state(), ...paging.pageOf(serveraddress.list(), paging.params(url, { limit: 15 }), { text: (a) => [a.name, a.nick, a.target] }) }, { 'cache-control': 'no-store' });
    if (route === 'orders') return h.send(res, 200, ordersJson(url));
    if (route === 'referrals') return h.send(res, 200, referralsJson(url));
    // ── The lists that grow with time, a page at a time and searched by nick (src/web/paging.js: ?q=&page=&limit= →
    // { items, total, page, pages, limit, q }) – the panel's „← Nowsze” / „Starsze →” reach the oldest entries too ──
    if (route === 'plus/grants') return h.send(res, 200, grantsPage(h, url), { 'cache-control': 'no-store' });
    if (route === 'shop/wallets' && profile.launcher) return h.send(res, 200, paging.pageOf(shop.walletRows(), paging.params(url), { text: (w) => [w.nick, w.mc] }));
    if (route === 'shop/moves' && profile.launcher) return h.send(res, 200, paging.pageOf(shop.moveRows(), paging.params(url), { text: (l) => [l.nick, l.mc, l.text, MOVE_WHY[l.why]] }));
    if (route === 'codes/gifts' && profile.launcher) {
      if (!(await giveawayLeader(user))) return h.fail(res, 403, 'Kody-prezenty robią tylko 👑 CEO i 🔱 Co-CEO.');
      const text = (g) => [g.code, g.name, g.note, g.source?.label, giftcodes.SOURCE_NAMES[g.source?.kind ?? 'panel'], giftcodes.partsWords(g.parts), g.uses.map((u) => u.nick)];
      return h.send(res, 200, paging.pageOf(giftcodes.list(), paging.params(url, { limit: 20 }), { text, row: (g) => giftcodes.row(g) }));
    }
    const giftUses = /^codes\/gifts\/([\w-]{1,40})\/uses$/.exec(route);
    if (giftUses && profile.launcher) {
      if (!(await giveawayLeader(user))) return h.fail(res, 403, 'Kody-prezenty robią tylko 👑 CEO i 🔱 Co-CEO.');
      const g = giftcodes.byId(giftUses[1]);
      if (!g) return h.fail(res, 404, 'Nie ma takiego kodu-prezentu.');
      return h.send(res, 200, paging.pageOf([...g.uses].reverse(), paging.params(url, { limit: 20 }), { text: (u) => [u.nick, u.mc], row: giftcodes.useRow }));
    }
    const itemOwners = /^codes\/items\/([\w-]{1,40})\/owners$/.exec(route);
    if (itemOwners && profile.launcher) {
      const item = codes.findItem(itemOwners[1]);
      if (!item) return h.fail(res, 404, 'Nie ma takiego przedmiotu.');
      const now = Date.now();
      return h.send(res, 200, paging.pageOf([...item.owners].reverse(), paging.params(url, { limit: 20 }), { text: (o) => [o.nick, o.mc, `#${o.n}`], row: (o) => codes.ownerRow(o, now) }));
    }
    if (route === 'community/summary') return h.send(res, 200, { overview: community.overview(), counts: community.adminGallery('pending', 0).counts, blocked: community.blockedList(), chat: chat.overview() });
    if (route === 'community/chat') return h.send(res, 200, chatJson(url));
    if (route === 'community/gallery') {
      const state = ['pending', 'approved', 'rejected'].includes(url.searchParams.get('state')) ? url.searchParams.get('state') : 'pending';
      const { counts, pictures } = community.adminGallery(state, Infinity);
      return h.send(res, 200, { state, counts, ...paging.pageOf(pictures, paging.params(url, { limit: 12 }), { text: (p) => [p.name, p.title, p.world, p.mc] }) });
    }
    if (route === 'community/ranking') return h.send(res, 200, paging.pageOf(community.adminRanking('', Infinity), paging.params(url, { limit: 20 }), { text: (e) => [e.name, e.gpu, e.version, e.mc] }));
    if (route === 'announcements') return h.send(res, 200, { ...h.announcements.info(), history: store.announcementList().map(announcementRow), canEveryone: owner, limits: ANN_LIMITS });
    if (route === 'messages') return h.send(res, 200, { messages: store.messageList().map((m) => messageRow(m)), unread: store.unreadMessages(), topics: contact().TOPICS, mail: mailInfo(), max: store.MAX_MESSAGES, canDelete: owner, canTest: owner });
    if (route === 'messages/count') return h.send(res, 200, { unread: store.unreadMessages(), total: store.messageList().length });
    if (route === 'partners' && profile.launcher) return h.send(res, 200, { partners: h.partners.list().map(partnerRow), info: h.partners.info() });
    if (route === 'codes' && profile.launcher) return h.send(res, 200, codesJson(h, owner, await giveawayLeader(user)));
    if (route === 'shop' && profile.launcher) return h.send(res, 200, shopJson(h, owner));
    if (route === 'shop/wallet' && profile.launcher) {
      const account = await h.plus.lookup(line(url.searchParams.get('nick'), 20));
      return h.send(res, 200, { account, wallet: shop.walletRow(account.mc) });
    }
    // The creator code's Discord account, picked by nick: members of the server whose name matches what is typed.
    if (route === 'codes/members' && profile.launcher) {
      ownerOnly();
      if (h.limited(req, 'code-members', 90)) return h.fail(res, 429, 'Za dużo wyszukiwań naraz – odczekaj chwilę.');
      return h.send(res, 200, { members: await h.creators.search(url.searchParams.get('q') ?? '') }, { 'cache-control': 'no-store' });
    }
    if (route === 'pings') {
      ownerOnly();
      return h.send(res, 200, { roles: await h.pings.roles(), channels: h.pings.channels(), job: h.pings.status() }, { 'cache-control': 'no-store' });
    }
    if (route === 'community') return h.send(res, 200, communityJson(url));
    if (route === 'contests' && profile.launcher) return h.send(res, 200, contestsJson());
    // (with ?q / ?page / ?limit: `giveaways` is a page of every giveaway, running first – items / total / page / pages too)
    if (route === 'giveaways' && profile.launcher) return h.send(res, 200, { ...(await h.giveaways.info(paging.asked(url) ? paging.params(url, { limit: 10 }) : null)), owner, leader: await giveawayLeader(user), prizes: giveawayRewardsLib.options() }, { 'cache-control': 'no-store' });
    // „Dziennik zmian” (src/web/activity.js): what changed since the page's revision – the panel and Hammer AI poll it;
    // with ?q or ?page: the Pulpit's list a page at a time, searched
    if (route === 'activity' && (url.searchParams.has('q') || url.searchParams.has('page'))) return h.send(res, 200, require('./activity').page(paging.params(url, { limit: 20 }), { owner }), { 'cache-control': 'no-store' });
    if (route === 'activity') return h.send(res, 200, require('./activity').since(url.searchParams.get('since'), { owner, limit: Number(url.searchParams.get('limit')) || 50 }), { 'cache-control': 'no-store' });
    const pictureOf = /^community\/picture\/(g_[0-9a-f]{12})$/.exec(route);
    if (pictureOf) {
      const file = community.pictureFile(pictureOf[1]);
      if (!file) return h.fail(res, 404, 'Nie znaleziono');
      return h.send(res, 200, require('node:fs').readFileSync(file), { 'content-type': file.endsWith('.png') ? 'image/png' : 'image/jpeg', 'cache-control': 'private, max-age=3600' });
    }
    const bannerOf = /^announcements\/banner\/([a-z]{1,24})$/.exec(route);
    if (bannerOf) {
      const file = h.announcements.bannerFile(bannerOf[1]);
      if (!file || !require('node:fs').existsSync(file)) return h.fail(res, 404, 'Nie znaleziono');
      return h.send(res, 200, require('node:fs').readFileSync(file), { 'content-type': 'image/png', 'cache-control': 'private, max-age=3600' });
    }
    if ((route === 'offers' || route === 'subscriptions') && profile.launcher) return require('./offersadmin').handle(req, res, url, h, { head: route, arg: null, method, owner, ownerOnly, log, user, readBytes });
    // „Media” – creators of the 🎬 Media programme and their films for the team (src/web/mediaadmin.js)
    if (head === 'votes' && profile.launcher) return require('./polls').admin(req, res, h, { arg, method });
    // „Przedmioty”: every thing of the launcher, rozdania, titles to earn, one player (src/web/thingsadmin.js)
    if (head === 'things' && profile.launcher) return require('./thingsadmin').handle(req, res, url, h, { arg, method, owner, log, user });
    if (head === 'seasons' && profile.launcher) return require('./seasonsadmin').handle(req, res, h, { arg, method, owner, log, user }); // „Sezony”
    if (head === 'events' && profile.launcher) return require('./eventsadmin').handle(req, res, h, { arg, method, owner, log, user }); // „Wydarzenia”
    if (head === 'boost' && profile.launcher) return require('./boostadmin').handle(req, res, url, h, { arg, method, owner, log, user, pay: h.boostPay }); // „Hammer Boost”
    if (head === 'media' && profile.launcher) return require('./mediaadmin').handle(req, res, url, h, { head, arg, method, owner, log, user, leader: () => giveawayLeader(user) });
    return h.fail(res, 404, 'Nie znaleziono');
  }

  // ── Uploads: the body is the file itself ──
  if (head === 'releases' && arg === 'file') {
    ownerOnly();
    const name = url.searchParams.get('name') ?? '';
    if (method === 'PUT') {
      // ?offset=&total= – one piece of the file (the panel sends big installers a few MB at a time).
      const piece = url.searchParams.has('offset') || url.searchParams.has('total') ? { offset: Number(url.searchParams.get('offset') ?? NaN), total: Number(url.searchParams.get('total') ?? NaN), key: url.searchParams.get('key') } : null;
      // The server's console tells the story of an upload: when it started, how far it is, why it stopped.
      const say = releases.isFileName(name) ? (text, warn = false) => console[warn ? 'warn' : 'log'](`[web] wgrywanie ${name}: ${text}`) : () => {};
      const mb = (n) => `${Math.round(n / 1024 / 1024)} MB`;
      if (piece?.offset === 0) say(`start (${mb(piece.total)})`);
      let saved;
      try {
        saved = await releases.receive(req, name, piece);
      } catch (err) {
        say(`${err.message}${piece ? ` (przy ${mb(piece.offset)})` : ''}`, true);
        if (err.offset === undefined) throw err;
        return h.send(res, 409, { error: err.message, offset: err.offset }); // the panel goes on from where the server is
      }
      if (saved.done === false) {
        if (Date.now() - (uploadSaid.get(name) ?? 0) > 5000) {
          uploadSaid.set(name, Date.now());
          say(`${mb(saved.offset)} z ${mb(piece.total)}`);
        }
        return h.send(res, 200, saved);
      }
      // The last piece sent twice (its first answer got lost): the file was announced already.
      if (saved.repeated) return h.send(res, 200, { name: saved.name, size: saved.size, done: true, republished: null });
      uploadSaid.delete(name);
      say(`gotowe (${mb(saved.size)})`);
      // A .sig GitHub made for an earlier build of this name does not fit the uploaded one.
      if (saved.name.endsWith('.exe')) require('node:fs').rmSync(releases.fileOf(`${saved.name}.sig`), { force: true });
      // A new build under the name of a published release: its record follows the file (an old signature no longer fits).
      const stale = store.releases().find((r) => r.file === saved.name);
      if (stale) await releases.publish({ ...stale, signature: null, makeCurrent: false });
      await log(`📦 Wgrano plik launchera \`${saved.name}\` (${Math.round(saved.size / 1024 / 1024)} MB)`);
      return h.send(res, 200, { ...saved, republished: stale?.version ?? null });
    }
    if (method === 'DELETE') {
      if (!releases.isFileName(name)) return h.fail(res, 400, 'Nieprawidłowa nazwa pliku.');
      if (store.releases().some((r) => r.file === name || r.blockmap === name)) return h.fail(res, 409, 'Ten plik należy do opublikowanej wersji – usuń wersję.');
      releases.removeFile(name);
      return h.send(res, 200, { ok: true });
    }
    return h.fail(res, 405, 'Niedozwolona metoda');
  }

  // A partner's logo: the body is the picture – checked by what it really is before it waits for the form.
  if (route === 'partners/logo') {
    if (!profile.launcher) return h.fail(res, 404, 'Nie znaleziono');
    if (method !== 'PUT') return h.fail(res, 405, 'Niedozwolona metoda');
    if (h.limited(req, 'partner-logo', 12)) return h.fail(res, 429, 'Za dużo plików naraz – odczekaj minutę.');
    const logos = require('../lib/partnerLogo');
    const buffer = await readBytes(req, logos.MAX_BYTES, 'Ten plik ma więcej niż 2 MB – logo może mieć najwyżej 2 MB. Zmniejsz je (np. na squoosh.app) i spróbuj ponownie.');
    const found = logos.check(buffer); // a UserError → 400 with its sentence
    return h.send(res, 200, { upload: stageLogo(buffer, found.type), type: found.type, width: found.width, height: found.height, size: found.size });
  }

  // A picture for an item on a code: the body is the PNG – checked before it waits for the form.
  if (route === 'codes/picture') {
    if (!profile.launcher) return h.fail(res, 404, 'Nie znaleziono');
    if (method !== 'PUT') return h.fail(res, 405, 'Niedozwolona metoda');
    if (h.limited(req, 'code-picture', 20)) return h.fail(res, 429, 'Za dużo plików naraz – odczekaj minutę.');
    const buffer = await readBytes(req, codes.PICTURE_LIMIT, 'Obrazek może mieć najwyżej 256 KB – panel sam go zmniejsza, wybierz go jeszcze raz.');
    return h.send(res, 200, codes.stagePicture(buffer, url.searchParams.get('type')));
  }

  // „Oferty i subskrypcje” in the Hammer+ tab (src/web/offersadmin.js) – a picture is the raw body, so before jsonBody.
  if ((head === 'offers' || head === 'subscriptions') && profile.launcher) {
    return require('./offersadmin').handle(req, res, url, h, { head, arg, method, owner, ownerOnly, log, user, readBytes });
  }

  if (head === 'media' && profile.launcher) return require('./mediaadmin').handle(req, res, url, h, { head, arg, method, owner, log, user, leader: () => giveawayLeader(user) });
  if (head === 'things' && profile.launcher) return require('./thingsadmin').handle(req, res, url, h, { arg, method, owner, log, user });
  if (head === 'seasons' && profile.launcher) return require('./seasonsadmin').handle(req, res, h, { arg, method, owner, log, user });
  // „Wydarzenia”: the random missions, the owner's events (src/web/eventsadmin.js)
  if (head === 'events' && profile.launcher) return require('./eventsadmin').handle(req, res, h, { arg, method, owner, log, user });
  if (head === 'boost' && profile.launcher) return require('./boostadmin').handle(req, res, url, h, { arg, method, owner, log, user, pay: h.boostPay });

  const body = method === 'DELETE' ? {} : await h.jsonBody(req);

  // ── „Wyzeruj statystyki” (owner): only counters – the owner types ZERUJ, so a stray click cannot do it ──
  if (route === 'stats/reset' && method === 'POST') {
    ownerOnly();
    if (line(Object(body).confirm, 20).toUpperCase() !== 'ZERUJ') return h.fail(res, 400, 'Wpisz ZERUJ w polu potwierdzenia – bez tego statystyki zostają.');
    const before = store.resetStats();
    console.log(`[web] Statystyki wyzerowane z panelu admina przez ${user.id}: było ${before.downloads} pobrań (90 dni), ${before.releases} pobrań wersji, ${before.launches} uruchomień launchera, ${before.people} kont z pobraniem.`);
    await log(`🧹 Wyzerowano statystyki strony (pobrania i uruchomienia launchera; było ${before.downloads} pobrań z 90 dni i ${before.releases} na liczniku wersji)`);
    Promise.resolve(h.statsReset?.()).catch(() => null); // the Discord „📥 Pobrania” channel – renames can wait, the answer does not
    return h.send(res, 200, { ok: true, before, overview: overview(h) });
  }

  // ── „Start od zera (przed premierą)” (owner, Hammer Launcher's site): everything the test weeks left – on the website
  // and in the bot – goes, after a copy of both databases. The owner types PREMIERA. ──
  if (route === 'start-over' && method === 'POST') {
    if (!profile.launcher) return h.fail(res, 404, 'Nie znaleziono'); // the shop's site has real customers – no such button there
    ownerOnly();
    if (line(Object(body).confirm, 20).toUpperCase() !== 'PREMIERA') return h.fail(res, 400, 'Wpisz PREMIERA w polu potwierdzenia – bez tego nic nie zostanie usunięte.');
    let folder;
    try {
      folder = store.backupBeforeStart();
    } catch (err) {
      console.warn(`[web] Start od zera przerwany – nie udało się zrobić kopii danych: ${err.code ?? ''} ${err.message}`);
      return h.fail(res, 500, `Nie udało się zrobić kopii danych (${err.code === 'ENOSPC' ? 'na dysku serwera zabrakło miejsca' : err.code ?? err.message}) – nic nie zostało usunięte. Spróbuj ponownie.`);
    }
    const web = store.startOver();
    const { closedChannels, ...bot } = db.startOver();
    // The spare copies (web.json.bak, db.json.bak – what a damaged file falls back to) must not bring the tests back.
    store.freshSpare();
    db.freshSpare();
    const before = { ...web, ...bot };
    const orders = count(before.orders, 'zamówienie', 'zamówienia', 'zamówień');
    const accounts = `${count(before.users, 'konto', 'konta', 'kont')} na stronie`;
    const tickets = count(before.tickets, 'zamknięty ticket', 'zamknięte tickety', 'zamkniętych ticketów');
    console.log(`[web] Start od zera z panelu admina przez ${user.id} – kopia danych: data/${folder}. Usunięto: ${orders}, ${accounts}, ${count(before.referrals, 'wpis', 'wpisy', 'wpisów')} poleceń, ${count(before.messages, 'wiadomość', 'wiadomości', 'wiadomości')}, ${count(before.downloads, 'pobranie', 'pobrania', 'pobrań')} (90 dni), ${count(before.launches, 'uruchomienie', 'uruchomienia', 'uruchomień')} launchera, ${tickets}, ${count(before.invites, 'zaproszenie', 'zaproszenia', 'zaproszeń')}, ${count(before.plusCodes, 'wpis', 'wpisy', 'wpisów')} kodów Hammer+, ${count(before.giveaways, 'zakończony giveaway', 'zakończone giveawaye', 'zakończonych giveawayów')}.`);
    await log(`🧹 **Start od zera (przed premierą)**: usunięto dane z testów – statystyki, ${orders}, ${accounts}, polecenia, wiadomości, ${tickets}, zaproszenia, listę kodów Hammer+ i zakończone giveawaye. Kopia sprzed resetu: \`data/${folder}\``);
    Promise.resolve(h.startOver?.({ closedChannels })).catch(() => null); // Discord: „📥 Pobrania”, #ranking, closed tickets' channels, 💎 Hammer+
    return h.send(res, 200, { ok: true, folder, before });
  }

  // ── News ──
  if (head === 'news') {
    if (method === 'POST' && !arg) {
      const item = store.addNews({ ...newsFields(body), by: user.id });
      if (body.discord) {
        const posted = await Promise.resolve(h.announce({ kind: 'news', title: item.title, body: item.body, url: item.url, image: item.image, tag: item.tag })).catch(() => null);
        if (posted?.url) store.updateNews(item.id, { discord: posted.url });
      }
      await log(`📰 Nowa aktualność w launcherze: **${item.title}**`);
      return h.send(res, 200, { item: publicNews(store.getNews(item.id)), discord: store.getNews(item.id).discord ?? null });
    }
    if (method === 'PUT' && arg) {
      const item = store.updateNews(arg, newsFields(body, { partial: true }));
      if (!item) return h.fail(res, 404, 'Nie ma takiej aktualności.');
      await log(`📰 Zmieniono aktualność: **${item.title}**`);
      return h.send(res, 200, { item: publicNews(item) });
    }
    if (method === 'DELETE' && arg) {
      const item = store.getNews(arg);
      if (!item || !store.removeNews(arg)) return h.fail(res, 404, 'Nie ma takiej aktualności.');
      await log(`📰 Usunięto aktualność: **${item.title}**`);
      return h.send(res, 200, { ok: true });
    }
  }

  // ── The alert bar ──
  if (route === 'alert') {
    if (method === 'DELETE') {
      store.setAlert(null);
      await log('🔔 Wyłączono komunikat w launcherze');
      return h.send(res, 200, { alert: null });
    }
    if (method === 'PUT') {
      const text = line(body.text, 240);
      if (!text) return h.fail(res, 400, 'Wpisz treść komunikatu.');
      if (!LEVELS.includes(body.level)) return h.fail(res, 400, 'Wybierz rodzaj komunikatu: informacja, ostrzeżenie albo ważne.');
      const hours = body.hours == null || body.hours === '' ? null : Number(body.hours);
      if (hours !== null && !(Number.isFinite(hours) && hours > 0 && hours <= 24 * 60)) return h.fail(res, 400, 'Czas wyświetlania: od 1 godziny do 60 dni – albo puste pole (do odwołania).');
      const alert = store.setAlert({ level: body.level, text, url: httpsUrl(body.url, 'Link'), until: hours ? Date.now() + Math.round(hours * 3_600_000) : null, by: user.id });
      await log(`🔔 Komunikat w launcherze (${alert.level}): ${alert.text}`);
      return h.send(res, 200, { alert: publicAlert(alert) });
    }
  }

  // ── „Motyw sezonowy” ──
  // „Społeczność”: the gallery's pictures, the FPS ranking, accounts shut out (src/web/community.js).
  if (head === 'community') {
    const [kind, id] = String(arg ?? '').split('/');
    const input = Object(body); // read above
    if (kind === 'picture' && /^g_[0-9a-f]{12}$/.test(String(id))) {
      const picture = community.getPicture(id);
      if (!picture) return h.fail(res, 404, 'Nie ma takiego zrzutu.');
      if (method === 'DELETE') {
        community.removePicture(id);
        await log(`🖼️ Usunięto zrzut z galerii: „${picture.title}” (${picture.name || '?'})`);
      } else if (method === 'PUT' && ['approved', 'rejected'].includes(input.state)) {
        community.setPictureState(id, input.state, { by: user.id, note: input.note });
        await log(`🖼️ Galeria: „${picture.title}” (${picture.name || '?'}) – ${input.state === 'approved' ? 'zatwierdzony, widać go na stronie' : 'odrzucony'}`);
      } else return h.fail(res, 400, 'Wybierz: zatwierdź albo odrzuć.');
      return h.send(res, 200, communityJson(url));
    }
    if (kind === 'ranking' && id && method === 'DELETE') {
      if (!community.removeRanking(id)) return h.fail(res, 404, 'Tego wyniku już nie ma.');
      await log(`📊 Usunięto wynik z rankingu FPS (${id.split(':').slice(1).join(':') || id})`);
      return h.send(res, 200, communityJson(url));
    }
    if (kind === 'chat' && /^[0-9a-f]{10}$/.test(String(id)) && method === 'PUT') {
      const ban = input.ban === undefined || input.ban === null ? null : Number(input.ban);
      if (ban !== null && !(Number.isInteger(ban) && ban >= 0 && ban <= 365)) return h.fail(res, 400, 'Blokada może trwać od 1 do 365 dni albo na zawsze.');
      const r = chat.settle(id, { remove: input.remove === true, ban, by: user.id });
      await log(`🚩 Czat: zgłoszenie na \`${r.message.name || '?'}\` – ${[input.remove === true ? 'wiadomość usunięta' : '', ban === null ? '' : ban ? `blokada pisania na ${ban} dni` : 'blokada pisania na zawsze'].filter(Boolean).join(', ') || 'bez kary'}`);
      return h.send(res, 200, chatJson(url));
    }
    if (kind === 'chatban' && /^[0-9a-f]{32}$/.test(String(id)) && method === 'PUT') {
      const days = input.days === null ? null : Number(input.days);
      if (days !== null && !(Number.isInteger(days) && days >= 0 && days <= 365)) return h.fail(res, 400, 'Blokada może trwać od 1 do 365 dni albo na zawsze.');
      chat.setBan(id, days, { by: user.id });
      await log(`${days === null ? '✅ Czat: może znowu pisać' : '🚩 Czat: blokada pisania'} – \`${chat.banList().find((b) => b.mc === id)?.name || community.friendsList(id).me.name || id}\``);
      return h.send(res, 200, chatJson(url));
    }
    if (kind === 'blocked' && /^[0-9a-f]{32}$/.test(String(id)) && method === 'PUT') {
      community.setBlocked(id, input.blocked === true, { by: user.id, reason: input.reason });
      await log(`${input.blocked === true ? '⛔ Zablokowano' : '✅ Odblokowano'} konto w społeczności launchera: ${id}`);
      return h.send(res, 200, communityJson(url));
    }
    return h.fail(res, 404, 'Nie znaleziono');
  }

  // „Giveawaye na Discordzie”: start, end early, reroll – what /giveaway does, from the panel and Hammer AI.
  // Only 👑 CEO and 🔱 Co-CEO run giveaways (the owner's rule, 16 December) – with any prize, młotki included;
  // other admins only see the list.
  if (head === 'giveaways' && profile.launcher && method === 'POST') {
    if (!(await giveawayLeader(user))) return h.fail(res, 403, 'Giveawaye prowadzą tylko 👑 CEO i 🔱 Co-CEO.');
    const [id, action] = String(arg ?? '').split('/');
    const input = Object(body);
    const again = async (extra) => h.send(res, 200, { ...(await h.giveaways.info()), owner, leader: true, ...extra });
    const names = (ids) => (ids.length ? ids.map((w) => `<@${w}>`).join(', ') : null);
    if (!id) {
      if (h.limited(req, 'giveaway-start', 6)) return h.fail(res, 429, 'Za dużo prób naraz – odczekaj minutę.');
      const fields = giveawayFields(input);
      const { gw, url } = await h.giveaways.start({ ...fields, by: user.id });
      const prizes = gw.rewards
        ? [`${giveawayRewardsLib.summary(gw.rewards, gw.winnersCount)}${giveawayRewardsLib.paysHammers(gw.rewards) ? ` (razem do ${plNumber(giveawayRewardsLib.hammersTotal(gw.rewards, gw.winnersCount))} 🔨)` : ''}`]
        : [gw.hammers ? `${plNumber(gw.hammers)} 🔨 dla każdego (razem do ${plNumber(gw.hammers * gw.winnersCount)} 🔨)` : null, Number.isInteger(gw.plusDays) ? `Hammer+ ${gw.plusDays ? daysText(gw.plusDays) : 'na zawsze'}` : null].filter(Boolean);
      await log(`🎉 Giveaway **${gw.prize}** wystartował na <#${gw.channelId}> – zwycięzców: ${gw.winnersCount}, koniec ${plDay(gw.endsAt)}${prizes.length ? `, bot wyda sam: ${prizes.join(' + ')}` : ''}${url ? ` – ${url}` : ''}`);
      return again({ started: { id: gw.id, prize: gw.prize, url } });
    }
    if (action === 'end') {
      const { gw, winners } = await h.giveaways.end(id);
      await log(`🎉 Giveaway **${gw.prize}** zakończony z panelu – ${names(winners) ? `zwycięzcy: ${names(winners)}` : 'bez ważnych zgłoszeń, nikt nie wygrał'}`);
      return again({ winners });
    }
    if (action === 'reroll' && input.premium === true) {
      // „Losuj za osoby bez premium”: winners without a linked Minecraft account lose the win, new ones are drawn for them
      const { gw, winners, replaced } = await h.giveaways.reroll(id, { premium: true });
      await log(`🎮 Giveaway **${gw.prize}**: ponowne losowanie za osoby bez Minecraft premium (${names(replaced)}) – ${names(winners) ? `nowi zwycięzcy: ${names(winners)}` : 'nikogo z połączonym kontem nie udało się wylosować'}`);
      return again({ winners, replaced });
    }
    if (action === 'reroll') {
      const count = input.winners === undefined || input.winners === null || input.winners === '' ? 1 : Number(input.winners);
      if (!Number.isInteger(count) || count < 1 || count > 20) return h.fail(res, 400, 'Ilu nowych zwycięzców: liczba od 1 do 20.');
      const { gw, winners } = await h.giveaways.reroll(id, { winners: count });
      await log(`🎉 Ponowne losowanie w giveawayu **${gw.prize}** – ${names(winners) ? `nowi zwycięzcy: ${names(winners)}` : 'nikogo nie udało się wylosować'}`);
      return again({ winners });
    }
  }

  // „Edytuj” on a running giveaway (the owner, 20 December: „żebym mógł zmienić, edytować giveaway, datę itd.”) –
  // the same people as start / end / reroll.
  if (head === 'giveaways' && profile.launcher && method === 'PUT') {
    if (!(await giveawayLeader(user))) return h.fail(res, 403, 'Giveawaye prowadzą tylko 👑 CEO i 🔱 Co-CEO.');
    const id = String(arg ?? '').split('/')[0];
    if (!id || !h.giveaways.edit) return h.fail(res, 404, 'Nie ma takiego giveawayu – odśwież listę.');
    if (h.limited(req, 'giveaway-edit', 20)) return h.fail(res, 429, 'Za dużo zmian naraz – odczekaj minutę.');
    const { gw, changes } = await h.giveaways.edit(id, giveawayEditFields(Object(body)), user.id);
    if (changes.length) await log(`🎉 Giveaway **${gw.prize}** zmieniony z panelu – ${changes.map(giveawayChangeWords).join(' · ')}`);
    return h.send(res, 200, { ...(await h.giveaways.info()), owner, leader: true, edited: { id: gw.id, prize: gw.prize, changes: changes.map((c) => c.what) } });
  }

  // „Głosowanie”: what comes next, chosen by the players on /glosowanie (src/web/polls.js).
  if (head === 'votes' && profile.launcher) return require('./polls').admin(req, res, h, { arg, method, body, ownerOnly, log, user });

  // „Konkursy”: the screenshot contest on /konkurs (src/web/contests.js).
  if (head === 'contests' && profile.launcher) {
    const [id, action, entryId] = String(arg ?? '').split('/');
    const input = Object(body);
    if (!id && method === 'POST') {
      // a gift code is real młotki / Hammer+ – the ones who run giveaways (CEO, Co-CEO) set it
      if (hasGifts(input) && !(await giveawayLeader(user))) return h.fail(res, 403, 'Kody-prezenty w nagrodach ustawiają tylko 👑 CEO i 🔱 Co-CEO.');
      const c = contests.create(input, user.id);
      await log(`🏆 Nowy konkurs na zrzut ekranu: **${c.title}** (${plDay(c.start)} – ${plDay(c.end)}, nagrody: ${prizeText(c.prizes, c)})`, { coin: true });
      if (input.announce === true) {
        const posted = await Promise.resolve(h.announce({ kind: 'news', title: `Konkurs na zrzut ekranu: ${c.title}`, body: contestNews(c), url: `${h.publicUrl()}/konkurs` })).catch(() => null);
        if (posted?.url) {
          c.announced = posted.url;
          store.communitySave();
        }
      }
      return h.send(res, 200, contestsJson());
    }
    const c = id ? contests.get(id) : null;
    if (!c) return h.fail(res, 404, 'Nie ma takiego konkursu.');
    if (!action && method === 'PUT') {
      if (input.gifts !== undefined && JSON.stringify(input.gifts) !== JSON.stringify(contests.adminList().find((x) => x.id === id)?.giftWords ?? []) && hasGifts(input) && !(await giveawayLeader(user))) {
        return h.fail(res, 403, 'Kody-prezenty w nagrodach ustawiają tylko 👑 CEO i 🔱 Co-CEO.');
      }
      contests.update(id, input);
      await log(`🏆 Zmieniono konkurs: **${c.title}**`);
      return h.send(res, 200, contestsJson());
    }
    if (!action && method === 'DELETE') {
      contests.remove(id);
      await log(`🏆 Usunięto konkurs: **${c.title}**`);
      return h.send(res, 200, contestsJson());
    }
    if (action === 'close' && method === 'POST') {
      contests.close(id);
      await log(`🏆 Zakończono głosowanie w konkursie **${c.title}**`);
      return h.send(res, 200, contestsJson());
    }
    if (action === 'entries' && entryId && method === 'DELETE') {
      const entry = contests.removeEntry(id, entryId);
      await log(`🏆 Usunięto zgłoszenie z konkursu **${c.title}** (${require('./profiles').nameOf(entry.mc) || '?'})`);
      return h.send(res, 200, contestsJson());
    }
    if (action === 'winners' && method === 'POST') {
      const settled = await contests.settle(id, { by: user.id, grant: (prize) => h.contestPrize(prize), giftDm: (gift) => h.contestGift?.(gift) ?? false });
      const lines = settled.winners.map(
        (w) =>
          `${w.place}. ${w.name || '?'} – ${w.votes} gł.${w.days ? (w.granted ? `, +${w.days} dni Hammer+` : `, nagroda NIE wydana: ${w.error ?? 'błąd'}`) : ''}` +
          (w.giftId ? `, kod-prezent ${w.giftDm ? 'wysłany na priv' : '– ⚠️ priv nie doszedł, kod jest w panelu'}` : w.giftError ? `, kod-prezent NIE zrobiony: ${w.giftError}` : ''),
      );
      await log(`🏆 Wyniki konkursu **${settled.title}**${lines.length ? `:\n${lines.join('\n')}` : ': nikt nie dostał głosu'}`);
      if (input.announce === true && settled.winners.length) {
        const posted = await Promise.resolve(h.announce({ kind: 'news', title: `Wyniki konkursu: ${settled.title}`, body: resultsNews(settled), url: `${h.publicUrl()}/konkurs` })).catch(() => null);
        if (posted?.url) {
          settled.announced = posted.url;
          store.communitySave();
        }
      }
      return h.send(res, 200, contestsJson());
    }
    return h.fail(res, 404, 'Nie znaleziono');
  }

  if (route === 'season' && method === 'PUT') {
    if (!season.MODES.includes(body.mode)) return h.fail(res, 400, 'Wybierz: automatycznie, świąteczny albo zwykły.');
    const before = season.current(store.getSeason().mode);
    store.setSeason(body.mode, user.id);
    const now = season.current(body.mode);
    await log(`🎄 Motyw sezonowy: ${season.LABELS[body.mode]}${now === before ? '' : now ? ' – świąteczny wygląd włączony' : ' – zwykły wygląd wrócił'}`);
    await Promise.resolve(h.seasonChanged?.()).catch(() => null); // the Discord server's icon and name (nothing happens when they already fit)
    return h.send(res, 200, seasonJson(h));
  }

  // ── Launcher releases (owner) ──
  if (head === 'releases') {
    ownerOnly();
    if (method === 'POST' && !arg) {
      const notes = block(body.notes, 20_000);
      if (notes.length > MAX_NOTES) return h.fail(res, 400, `„Co nowego” może mieć najwyżej ${MAX_NOTES} znaków – tyle pokaże launcher (teraz ${notes.length}).`);
      const release = await releases.publish({
        version: line(body.version, 40), file: line(body.file, 160), blockmap: line(body.blockmap, 160) || null, notes,
        // no signature typed in: the one GitHub Actions made for this installer (brought by „Pobierz instalator z GitHuba”)
        minVersion: line(body.minVersion, 40) || null, signature: line(body.signature, 120) || releases.signatureOf(line(body.file, 160)) || null, by: user.id,
      });
      // „Zablokuj do premiery” ticked on the form: the website's button waits from this very publish (the team still downloads)
      if (body.premiereLock && !store.getPremiere().locked) {
        premiere.lock(user.id);
        await log('🔒 Premiera: pobieranie launchera czeka na start (zespół nadal pobiera) – zablokowane razem z publikacją');
      }
      // While the premiere is locked, „already downloadable” on Discord would be a day early – the premiere's own
      // announcement goes out when the downloads open (Hammer AI „Startujemy”).
      const announceHeld = Boolean(body.discord) && store.getPremiere().locked;
      if (body.discord && !announceHeld) {
        await Promise.resolve(h.announce({ kind: 'release', title: `Hammer Launcher ${release.version}`, body: release.notes, url: `${h.publicUrl()}/launcher`, version: release.version })).catch(() => null);
      }
      await log(`🚀 Opublikowano Hammer Launcher **${release.version}** (\`${release.file}\`${release.signature ? ', podpisany' : ''}${release.minVersion ? `, wymagana co najmniej ${release.minVersion}` : ''})${announceHeld ? ' – ogłoszenie na Discordzie poczeka na premierę' : ''}`);
      return h.send(res, 200, { release: releaseJson(release, store.currentRelease()?.version ?? null), announceHeld, premiere: premiereOfReleases() });
    }
    if (method === 'POST' && arg === 'current') {
      const version = body.version == null ? null : line(body.version, 40);
      if (version !== null && !store.getRelease(version)) return h.fail(res, 404, 'Nie ma takiej wersji.');
      releases.makeCurrentRelease(version);
      await log(version ? `🚀 Aktualną wersją launchera jest teraz **${version}**` : '🚀 Ukryto pobieranie launchera (brak aktualnej wersji)');
      return h.send(res, 200, { current: version });
    }
    if (method === 'DELETE' && arg) {
      if (!releases.remove(arg)) return h.fail(res, 404, 'Nie ma takiej wersji.');
      await log(`🚀 Usunięto wersję launchera **${arg}**`);
      return h.send(res, 200, { ok: true });
    }
  }

  // ── Hammer+ ──
  if (head === 'plus') {
    if (method === 'POST' && arg === 'grant') {
      const days = Number(body.days);
      const { code, record } = await h.plus.grant({ nick: line(body.nick, 20), days, by: user.id });
      await log(`🔨 Kod Hammer+ dla \`${record.nick}\` (${days ? `${days} dni` : 'na zawsze'}) wystawiony w panelu`);
      return h.send(res, 200, { code, record });
    }
    if (method === 'POST' && arg === 'check') return h.send(res, 200, h.plus.inspect(line(body.code, 600)));
    if (method === 'PUT' && arg === 'plans') {
      ownerOnly();
      const list = Array.isArray(body.plans) ? body.plans : null;
      if (!list || list.length > MAX_PLANS) return h.fail(res, 400, `Najwyżej ${MAX_PLANS} planów.`);
      const used = new Set();
      const plans = store.setPlusPlans(list.map((p) => planFields(p, used, h.currency())));
      await log(`🔨 Cennik Hammer+ na stronie: ${plans.length ? plans.map((p) => `${p.name} – ${(p.price / 100).toFixed(2)}`).join(' · ') : 'sprzedaż wyłączona'}`);
      return h.send(res, 200, { plans });
    }
  }

  // ── „Ogłoszenia”: announcements on #📢 ogłoszenia ──
  if (head === 'announcements') {
    if (method === 'POST' && !arg) {
      if (h.limited(req, 'announce', 6)) return h.fail(res, 429, 'Za dużo ogłoszeń naraz – odczekaj minutę.');
      const fields = announcementFields(Object(body), owner); // (a JSON null is an empty form, not a crash)
      const posted = await h.announcements.post({ ...fields, by: user.id });
      const item = store.addAnnouncement({ title: fields.title, kind: fields.kind, ping: fields.ping, by: user.id, url: posted.url, channelId: posted.channelId, messageId: posted.messageId, crossposted: Boolean(posted.crossposted) });
      const kind = h.announcements.info().kinds.find((k) => k.id === fields.kind);
      await log(`📢 Ogłoszenie na Discordzie${kind ? ` (${kind.label})` : ''}: **${fields.title}**${ANN_PING_TEXT[fields.ping]} – ${posted.url}`);
      return h.send(res, 200, { item: announcementRow(item), url: posted.url });
    }
    if (method === 'DELETE' && arg) {
      const item = store.getAnnouncement(arg);
      if (!item) return h.fail(res, 404, 'Nie ma takiego ogłoszenia.');
      if (item.deletedAt) return h.fail(res, 409, 'To ogłoszenie zostało już usunięte z Discorda.');
      const removed = await h.announcements.remove({ channelId: item.channelId, messageId: item.messageId });
      store.updateAnnouncement(item.id, { deletedAt: Date.now(), deletedBy: user.id });
      await log(`🗑️ Usunięto ogłoszenie z Discorda: **${item.title}**${removed ? '' : ' (wiadomości już tam nie było)'}`);
      return h.send(res, 200, { item: announcementRow(store.getAnnouncement(item.id)), gone: !removed });
    }
  }

  // ── „Powiadomienia”: the notification list by DM to a role, the „Wybierz powiadomienia” card on a channel ──
  if (head === 'pings') {
    ownerOnly();
    if (method === 'POST' && arg === 'dm') {
      if (h.limited(req, 'pings-dm', 4)) return h.fail(res, 429, 'Za dużo prób naraz – odczekaj minutę.');
      // ask: one notification role as a yes / no question („pingGiveaways” or a word – src/features/pingsdm.js findPing)
      const job = await h.pings.start({ role: line(body?.role, 100), again: body?.again === true, text: block(body?.text, 500), ask: line(body?.ask, 40), by: user.id });
      const people = `${job.total} ${job.total === 1 ? 'osoby' : 'osób'}`;
      if (job.ask) await log(`🔔 Pytanie o rolę „${job.askLabel}” na priv dla roli **${job.roleName}** – do ${people}${job.again ? ' (także do tych, którzy już je dostali)' : ''}`);
      else await log(`🔔 Lista „Powiadomienia” na priv dla roli **${job.roleName}** – do ${people}${job.again ? ' (także do tych, którzy już ją dostali)' : ''}`);
      return h.send(res, 200, { job });
    }
    if (method === 'POST' && arg === 'dm/stop') {
      const job = h.pings.stop();
      await log('🔔 Zatrzymano wysyłkę listy „Powiadomienia” na priv');
      return h.send(res, 200, { job });
    }
    if (method === 'POST' && arg === 'panel') {
      if (h.limited(req, 'pings-panel', 6)) return h.fail(res, 429, 'Za dużo prób naraz – odczekaj minutę.');
      const posted = await h.pings.post({ channel: line(body?.channel, 100), text: block(body?.text, 500) });
      await log(`🔔 Przycisk „Wybierz powiadomienia” na kanale <#${posted.channelId}>${posted.url ? ` – ${posted.url}` : ''}`);
      return h.send(res, 200, posted);
    }
  }

  // ── „Wiadomości”: the contact form's messages, and the e-mail they also go to ──
  if (head === 'messages') {
    if (method === 'POST' && arg === 'test') {
      ownerOnly();
      if (h.limited(req, 'mail-test', 5)) return h.fail(res, 429, 'Za dużo prób naraz – odczekaj minutę.');
      const sent = await mail.send({
        subject: `Test – e-mail ze strony ${config.brand.name} działa`,
        text: `To jest testowa wiadomość wysłana z panelu admina (${h.publicUrl() || 'strona'}).\n\nSkoro ją czytasz, wszystko jest ustawione dobrze: na ten adres będą przychodzić wiadomości z formularza kontaktowego i powiadomienia o zakupach.`,
        retry: false, // the owner waits for the answer – the real reason right away, not after another minute of trying
      });
      await log(sent.ok ? '✉️ Testowy e-mail wysłany z panelu' : '✉️ Testowy e-mail z panelu nie wyszedł – przyczynę widać w panelu (Wiadomości)');
      return h.send(res, 200, { ok: sent.ok, to: mailInfo().to, reason: sent.ok ? null : sent.reason });
    }
    // „Odpowiedz”: sent right away and only once (no second try in the background) – the owner sees the real result,
    // and the text stays in the panel's form whatever happens.
    const replyTo = /^([^/]+)\/reply$/.exec(String(arg ?? ''));
    if (method === 'POST' && replyTo) {
      const item = store.getMessage(replyTo[1]);
      if (!item) return h.fail(res, 404, 'Nie ma takiej wiadomości – może ktoś ją właśnie usunął. Odśwież stronę.');
      const text = block(Object(body).text, 20_000);
      if (!text) return h.fail(res, 400, 'Wpisz treść odpowiedzi.');
      if (text.length > REPLY.text) return h.fail(res, 400, `Odpowiedź może mieć najwyżej ${REPLY.text} znaków (teraz ${text.length}).`);
      const subject = line(Object(body).subject, 1000) || replySubject(item);
      if (subject.length > REPLY.subject) return h.fail(res, 400, `Temat może mieć najwyżej ${REPLY.subject} znaków (teraz ${subject.length}).`);
      if (h.limited(req, 'mail-reply', 10) || h.limited(req, 'mail-reply-hour', 60, 3_600_000)) return h.fail(res, 429, 'Za dużo odpowiedzi w krótkim czasie – odczekaj chwilę i wyślij ponownie.');
      if (!mail.ready()) return h.send(res, 503, { error: `Odpowiedź nie wyszła. ${mail.whyOff()} Potem uruchom bota ponownie i kliknij „Wyślij” jeszcze raz.`, item: messageRow(item) });
      const letter = require('../lib/receiptMail').contactReply({
        brand: config.brand.name, subject, text,
        original: { at: item.at, topic: contact().topicLabel(item.topic), text: item.text },
        help: { discord: h.invite?.() ?? null },
      });
      const sent = await mail.send({ ...letter, to: item.email, replyTo: config.contact?.email || null, retry: false });
      const reply = { text, subject, at: Date.now(), by: user.id, ok: sent.ok, ...(!sent.ok && { error: sent.reason }) };
      store.updateMessage(item.id, {
        replies: [...(item.replies ?? []), reply].slice(-REPLY.kept),
        ...(sent.ok && !item.read && { read: true, readAt: Date.now(), readBy: user.id }),
      });
      const who_ = `**${plainName(item.name)}** (${contact().topicLabel(item.topic)})`;
      await log(sent.ok ? `✉️ Wysłano odpowiedź na wiadomość ze strony od ${who_}` : `✉️ Odpowiedź na wiadomość od ${who_} nie wyszła – przyczynę widać w panelu (Wiadomości)`);
      if (!sent.ok) return h.send(res, 502, { error: `Odpowiedź nie wyszła. ${sent.reason}`, item: messageRow(store.getMessage(item.id)) });
      return h.send(res, 200, { ok: true, to: item.email, item: messageRow(store.getMessage(item.id)), unread: store.unreadMessages() });
    }
    if (method === 'POST' && arg === 'read-all') {
      for (const m of store.messageList()) if (!m.read) store.updateMessage(m.id, { read: true, readAt: Date.now(), readBy: user.id });
      return h.send(res, 200, { unread: 0 });
    }
    if (method === 'PUT' && arg) {
      const item = store.updateMessage(arg, Object(body).read === false ? { read: false, readAt: null, readBy: null } : { read: true, readAt: Date.now(), readBy: user.id });
      if (!item) return h.fail(res, 404, 'Nie ma takiej wiadomości.');
      return h.send(res, 200, { item: messageRow(item), unread: store.unreadMessages() });
    }
    if (method === 'DELETE' && arg) {
      ownerOnly();
      const item = store.removeMessage(arg);
      if (!item) return h.fail(res, 404, 'Nie ma takiej wiadomości.');
      await log(`🗑️ Usunięto wiadomość ze strony od **${plainName(item.name)}** (${contact().topicLabel(item.topic)})`);
      return h.send(res, 200, { ok: true, unread: store.unreadMessages() });
    }
  }

  // ── „Partnerstwa” (Hammer Launcher's site): a post on the Discord forum (or „Własny kanał”), a featured server in
  // the launcher, or both – and streamers (kind 'streamer': their own forum); the log lines say which of the two it is ──
  if (head === 'partners') {
    if (!profile.launcher) return h.fail(res, 404, 'Nie znaleziono');
    if (h.limited(req, 'partners', 20)) return h.fail(res, 429, 'Za dużo zmian naraz – odczekaj minutę.');
    const fields = (b) => ({
      name: line(b.name, 200), kind: b.kind, description: block(b.description, 4000), icon: line(b.icon, 1000) || null, invite: line(b.invite, 1000) || null,
      address: line(b.address, 200) || null, mc: line(b.mc, 40) || null, mcTo: line(b.mcTo, 40) || null, loader: line(b.loader, 40) || null, pack: line(b.pack, 300) || null, tags: line(b.tags, 300) || null,
      streamer: b.streamer === true, twitch: line(b.twitch, 200) || null, youtube: line(b.youtube, 200) || null, kick: line(b.kick, 200) || null, tiktok: line(b.tiktok, 200) || null,
      ownChannel: typeof b.ownChannel === 'boolean' ? b.ownChannel : undefined, // „Własny kanał” – left out: as it was
      special: typeof b.special === 'boolean' ? b.special : undefined, // „Serwer specjalny” – left out: as it was
      member: b.member === undefined ? undefined : line(b.member, 40) || '', // a streamer's Discord account – left out: as it was
    });
    /** A card on #📢 ogłoszenia (kept in the „Ogłoszenia” tab's history) → { ok, url } | { ok: false, error } – never fails the change itself. */
    const announced = async (partner, what) => {
      try {
        const posted = await h.partners.announce(partner, what, user.id);
        store.addAnnouncement({ title: posted.title, kind: 'ogloszenie', ping: 'none', by: user.id, url: posted.url, channelId: posted.channelId, messageId: posted.messageId, crossposted: Boolean(posted.crossposted) });
        return { ok: true, url: posted.url };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    };
    if (method === 'POST' && !arg) {
      const b = Object(body); // (a JSON null is an empty form, not a crash)
      const { partner, warning } = await h.partners.add(fields(b), user.id, logoOf(b.logo) ?? undefined);
      const news = b.announce === true ? await announced(partner, 'start') : null;
      const row = partnerRow(h.partners.row(partner));
      await log(`${row.kind === 'streamer' ? `🎥 Nowy streamer: **${plainName(row.name)}**${row.member ? ` (<@${row.member.id}>) – jest też w Media` : ''}` : `🤝 Nowe partnerstwo: **${plainName(row.name)}** (${row.kindLabel})`}${news?.ok ? ' – ogłoszone na Discordzie' : ''}`);
      return h.send(res, 200, { partner: row, warning, announced: news });
    }
    const bumped = method === 'POST' && /^([^/]+)\/bump$/.exec(arg)?.[1];
    if (bumped) {
      const r = await h.partners.bump(bumped);
      if (!r) return h.fail(res, 404, 'Nie ma takiego partnera – może ktoś go właśnie usunął. Odśwież stronę.');
      await log(`⬆️ Bump: **${plainName(r.partner.name)}** ma nowy post na samej górze${r.pinged ? ', z pingiem 🤝 Ping partnerski' : ' (bez pingu)'}`);
      return h.send(res, 200, { partner: partnerRow(h.partners.row(r.partner)), warning: r.warning, pinged: r.pinged });
    }
    // „To ta osoba”: a streamer's Discord account in one click – the role and the Media entry come by themselves
    const whose = method === 'POST' && /^([^/]+)\/member$/.exec(arg)?.[1];
    if (whose) {
      const r = await h.partners.member(whose, Object(body).member ?? null, user.id);
      if (!r) return h.fail(res, 404, 'Nie ma takiego streamera – może ktoś go właśnie usunął. Odśwież stronę.');
      const row = partnerRow(h.partners.row(r.partner));
      await log(row.member ? `🎥 Zmieniono streamera: **${plainName(row.name)}** to <@${row.member.id}> – jest też w Media${r.role === 'given' ? ', z rangą 🎬 Streamer / Media' : ''}` : `🎥 Zmieniono streamera: **${plainName(row.name)}** – bez konta Discord`);
      return h.send(res, 200, { partner: row, role: r.role });
    }
    if (!arg || arg.includes('/')) return h.fail(res, 404, 'Nie znaleziono');
    if (method === 'PUT') {
      const b = Object(body);
      const { partner, warning } = await h.partners.update(arg, fields(b), user.id, logoOf(b.logo));
      const row = partnerRow(h.partners.row(partner));
      await log(row.kind === 'streamer' ? `🎥 Zmieniono streamera: **${plainName(row.name)}**` : `🤝 Zmieniono partnerstwo: **${plainName(row.name)}** (${row.kindLabel})`);
      return h.send(res, 200, { partner: row, warning });
    }
    if (method === 'DELETE') {
      // Ended first (a channel Discord will not delete stops it here, before any goodbye), the logo file kept until
      // the goodbye has shown it.
      const partner = await h.partners.remove(arg, { keepLogo: true });
      if (!partner) return h.fail(res, 404, 'Nie ma takiego partnera – może ktoś go właśnie usunął. Odśwież stronę.');
      const news = url.searchParams.get('announce') === '1' ? await announced(partner, 'end') : null;
      h.partners.dropLogo(partner.logo);
      await log(`${partner.kind === 'streamer' ? `🎥 Usunięto streamera **${plainName(partner.name)}**${partner.media?.removed ? ' – także z Media' : partner.media ? ' (w Media zostaje – jego wpis był zmieniany ręcznie)' : ''}` : `🤝 Zakończono partnerstwo z **${plainName(partner.name)}**`}${news?.ok ? ' – ogłoszone na Discordzie' : ''}`);
      return h.send(res, 200, { ok: true, announced: news, ...(partner.media && { media: partner.media }) });
    }
  }

  // ── „Sklep”: młotki – the packs, the prices, the daily gift, „Daj młotki” (src/web/shop.js) ──
  if (head === 'shop' && profile.launcher) {
    ownerOnly(); // prices and młotki are money
    const pl = (n) => Number(n).toLocaleString('pl-PL');
    if (method === 'PUT' && arg === 'packs') {
      const packs = shop.setPacks(body.packs, { currency: h.currency() });
      await log(`🔨 Paczki młotków: ${packs.map((p) => `${pl(p.hammers)} 🔨 – ${p.text}`).join(' · ')}`, { coin: true });
      return h.send(res, 200, { packs });
    }
    if (method === 'PUT' && arg === 'settings') {
      const saved = shop.setSettings(body);
      const parts = [
        body.daily !== undefined ? `${saved.daily} 🔨 dziennie z Hammer+` : null,
        body.deal !== undefined ? (saved.deal ? `okazja dnia −${saved.deal}%` : 'okazja dnia wyłączona') : null,
        body.dealPick !== undefined ? (saved.dealPick ? `okazja dnia: ${saved.dealPick.name}${saved.dealPick.today ? ' (tylko dziś)' : ' (aż do zmiany)'}` : 'okazja dnia: losowa rzecz') : null,
        body.kinds && Object.keys(body.kinds).length ? `ceny: ${Object.keys(body.kinds).map((k) => `${shop.KINDS[k].name} ${saved.kinds.find((x) => x.id === k).price} 🔨`).join(', ')}` : null,
        body.items && Object.keys(body.items).length ? `ceny rzeczy: ${saved.things.filter((t) => t.own).length} z własną ceną` : null,
        body.plusPercent !== undefined ? (saved.plusPercent ? `z Hammer+ −${saved.plusPercent}%` : 'bez zniżki z Hammer+') : null,
        body.supportPercent !== undefined || body.supportDays !== undefined ? (saved.supportPercent ? `Wspieraj twórcę: ${saved.supportPercent}% dla twórcy przez ${saved.supportDays} dni` : 'Wspieraj twórcę wyłączone') : null,
        body.giftPlus !== undefined ? `prezenty dla znajomych: ${saved.giftPlus ? 'ze zniżką z Hammer+' : 'pełna cena'}` : null,
        body.plus && Object.keys(body.plus).length ? `w Hammer+: ${saved.things.filter((t) => t.plus).length} z ${saved.things.length} rzeczy` : null,
        body.reforge !== undefined ? (saved.reforge.on ? `przekuwanie: ${reforge.pricesLine(saved.reforge, ' 🔨')}` : 'przekuwanie wyłączone') : null,
      ].filter(Boolean);
      await log(`🔨 Sklep launchera – ${parts.join(' · ') || 'ustawienia zapisane'}`, { coin: true });
      return h.send(res, 200, saved);
    }
    if (method === 'PUT' && arg === 'limited') {
      let done;
      try {
        done = shop.setLimited(body, { by: user.id });
      } catch (err) {
        if (err.inPlus) return h.send(res, 409, { error: err.message, inPlus: true });
        throw err;
      }
      const dates = done.row ? `${done.row.from ? `od ${limited.moment(done.row.from)} ` : ''}do ${limited.moment(done.row.until)}` : '';
      const said = { set: `ustawiona – ${dates}`, changed: `zmieniona – ${dates}`, ended: 'zakończona z panelu – kto ją ma, ten ją zachowuje', cleared: 'limit usunięty – to znowu zwykła rzecz ze Sklepu' }[done.change];
      await log(`⏳ Edycja limitowana **${done.name}**: ${said}${done.outOfPlus ? ' · do końca limitu nie ma jej w Hammer+' : ''}`);
      return h.send(res, 200, { change: done.change, row: done.row, outOfPlus: done.outOfPlus, ...shopJson(h, true) });
    }
    if (method === 'POST' && arg === 'grant') {
      const account = await h.plus.lookup(line(body.nick, 20));
      const done = shop.grant({ mc: account.mc, name: account.nick }, body.amount, { note: line(body.note, 80) });
      await log(done.amount > 0 ? `🔨 **${pl(done.amount)} młotków** dla \`${account.nick}\` (ma teraz ${pl(done.hammers)} 🔨)` : `🔨 Zabrano **${pl(-done.amount)} młotków** z konta \`${account.nick}\` (zostało ${pl(done.hammers)} 🔨)`, { coin: true });
      return h.send(res, 200, { ...done, nick: account.nick, wallet: shop.walletRow(account.mc) });
    }
  }

  // ── „Kody”: promo / creator codes for Hammer+ on the website and items on a code in the launcher ──
  if (head === 'codes' && profile.launcher) {
    const [kind, key, sub, mc] = String(arg ?? '').split('/');
    const ctx = { currency: h.currency() };
    if (kind === 'promos') {
      ownerOnly(); // a discount is the shop's money – like the Hammer+ price list
      if (method === 'POST' && !key) {
        const p = codes.addPromo(await creatorAccount(h, body, null), user.id, ctx);
        if (p.kind !== 'creator') {
          await log(`🏷️ Kod promocyjny **${p.code}**: ${promoOffer(p, ctx.currency)}${p.maxUses ? ` · limit ${p.maxUses}` : ''}`);
          return h.send(res, 200, { promo: codes.promoRow(p, ctx) });
        }
        const dm = await tellCreator(h, p, 'new');
        await log(`🎬 Kod twórcy **${p.code}** – ${creatorLine(p, ctx.currency)}${dmNote(dm)}`);
        return h.send(res, 200, { promo: codes.promoRow(p, ctx), dm });
      }
      if (method === 'POST' && key && sub === 'notify') {
        const p = codes.findPromo(key);
        if (!p) return h.fail(res, 404, 'Nie ma takiego kodu – odśwież stronę.');
        if (!p.creator?.discordId) return h.fail(res, 400, 'Ten kod nie ma przypisanego konta Discord twórcy – dodaj je w edycji kodu.');
        const dm = await tellCreator(h, p, 'again');
        await log(`🎬 Kod twórcy **${p.code}**: szczegóły wysłane ponownie do ${p.creator.name} <@${p.creator.discordId}>${dmNote(dm)}`);
        return h.send(res, 200, { promo: codes.promoRow(p, ctx), dm });
      }
      if (method === 'PUT' && key) {
        const before = codes.findPromo(key);
        const toggle = Object.keys(body).length === 1 && body.active !== undefined;
        const was = before ? { terms: promoTerms(before), person: before.creator?.discordId ?? null } : null;
        const p = codes.updatePromo(key, toggle ? body : await creatorAccount(h, body, before), ctx);
        // The creator hears about a change that matters to them: a new person gets the whole card, changed terms too.
        const person = p.kind === 'creator' ? p.creator?.discordId ?? null : null;
        const change = toggle || !person || !was ? null : person !== was.person ? 'new' : promoTerms(p) !== was.terms ? 'changed' : null;
        const dm = change ? await tellCreator(h, p, change) : null;
        const what = toggle ? (p.active ? 'włączony' : 'wyłączony') : 'zmieniony';
        // (a changed promo code says its discount again – a product's own percent may be what changed)
        await log(p.kind === 'creator' ? `🎬 Kod twórcy **${p.code}** ${what} – ${creatorLine(p, ctx.currency)}${dmNote(dm)}` : `🏷️ Kod **${p.code}**: ${what}${toggle ? '' : ` – ${promoOffer(p, ctx.currency)}`}`);
        return h.send(res, 200, { promo: codes.promoRow(p, ctx), dm });
      }
      if (method === 'DELETE' && key) {
        if (!codes.removePromo(key)) return h.fail(res, 404, 'Nie ma takiego kodu – odśwież stronę.');
        await log(`🏷️ Usunięto kod **${codes.normalize(key)}**`);
        return h.send(res, 200, { ok: true });
      }
    }
    if (kind === 'gifts') {
      // Real młotki and Hammer+ in one code – the ones who run giveaways (👑 CEO, 🔱 Co-CEO) make them.
      if (!(await giveawayLeader(user))) return h.fail(res, 403, 'Kody-prezenty robią tylko 👑 CEO i 🔱 Co-CEO.');
      if (method === 'POST' && !key) {
        if (h.limited(req, 'gift-make', 30)) return h.fail(res, 429, 'Za dużo kodów naraz – odczekaj minutę.');
        const g = giftcodes.create(body, { by: user.id, kind: body.from === 'agent' ? 'agent' : 'panel' });
        await log(`🎁 Kod-prezent **${g.code}** (${g.name}): ${giftcodes.partsWords(g.parts)} · ${g.maxUses === 1 ? 'dla 1 osoby' : `dla ${plNumber(g.maxUses)} osób`}${g.expiresAt ? ` · ważny do ${plDate(g.expiresAt)}` : ''}`, { coin: true });
        return h.send(res, 200, { gift: giftcodes.row(g) });
      }
      if (method === 'PUT' && key && !sub) {
        const g = giftcodes.setActive(key, body.active === true);
        await log(`🎁 Kod-prezent \`${g.code}\`: ${g.active ? 'włączony' : 'wyłączony'}`);
        return h.send(res, 200, { gift: giftcodes.row(g) });
      }
      if (method === 'DELETE' && key && !sub) {
        const g = giftcodes.remove(key);
        await log(`🎁 Usunięto kod-prezent \`${g.code}\` (${g.name})`);
        return h.send(res, 200, { ok: true });
      }
    }
    if (kind === 'items') {
      if (method === 'POST' && !key) {
        const item = codes.addItem(body, user.id);
        await log(`🎁 Przedmiot na kod **${item.code}**: ${item.name} (${codes.kindName(item)}${item.og ? ', OG' : ''}${item.maxPeople ? `, ${item.maxPeople} szt.` : ''})${item.expiresAt ? ` · do ${limited.moment(item.expiresAt)}` : ''}`);
        return h.send(res, 200, { item: codes.itemRow(item) });
      }
      if (method === 'DELETE' && key && sub === 'owners' && mc) {
        if (!codes.takeBack(key, mc)) return h.fail(res, 404, 'Ten gracz już go nie ma.');
        await log(`🎁 Zabrano przedmiot **${codes.findItem(key).name}** jednemu graczowi`);
        return h.send(res, 200, { item: codes.itemRow(codes.findItem(key)) });
      }
      if (method === 'PUT' && key && !sub) {
        const item = codes.updateItem(key, body);
        await log(`🎁 Przedmiot **${item.name}** (\`${item.code}\`): ${Object.keys(body).length === 1 && body.active !== undefined ? (item.active ? 'kod włączony' : 'kod wyłączony') : body.end === true ? 'edycja zakończona z panelu – kto go ma, ten go zachowuje' : 'zmieniony'}`);
        return h.send(res, 200, { item: codes.itemRow(item) });
      }
      if (method === 'DELETE' && key && !sub) {
        const item = codes.removeItem(key);
        if (!item) return h.fail(res, 404, 'Nie ma takiego przedmiotu – odśwież stronę.');
        await log(`🎁 Usunięto przedmiot **${item.name}** (\`${item.code}\`)`);
        return h.send(res, 200, { ok: true });
      }
    }
  }

  // ── „Połączenia”: the one thing the card can do itself – upload the bot's missing emojis (the sync of /zbuduj tylko:emojis) ──
  if (route === 'connections/emojis' && method === 'POST') {
    ownerOnly();
    if (h.limited(req, 'emoji-sync', 4)) return h.fail(res, 429, 'Emotki były wgrywane przed chwilą – odczekaj minutę i spróbuj ponownie.');
    const done = await h.discord.syncEmojis(who);
    await log(`😀 Emotki serwera z panelu: ${done.text}`);
    return h.send(res, 200, { result: done.result, text: done.text, connections: require('./connections').overview(h, { owner }) });
  }

  // ── Featured servers ──
  if (head === 'featured') {
    if (method === 'POST' && !arg) {
      const server = await h.featured.add({ name: line(body.name, 60), address: line(body.address, 100), description: line(body.description, 200), tags: line(body.tags, 120) || null, icon: line(body.icon, 300) || null, mc: line(body.mc, 12) || null, loader: line(body.loader, 12) || null, pack: line(body.pack, 120) || null }, user.id);
      await log(`⭐ Polecany serwer w launcherze: **${server.name}** (\`${server.address}\`)`);
      return h.send(res, 200, { server });
    }
    if (method === 'DELETE' && arg) {
      const removed = await h.featured.remove(arg);
      if (!removed) return h.fail(res, 404, 'Nie ma takiego serwera na liście.');
      await log(`⭐ Usunięto polecany serwer: **${removed.name}**`);
      return h.send(res, 200, { ok: true });
    }
  }

  // ── Names of players' servers on this domain ──
  if (head === 'server-addresses' && profile.launcher) {
    if (method === 'DELETE' && arg) {
      const gone = await serveraddress.remove(arg);
      if (!gone) return h.fail(res, 404, 'Nie ma takiego adresu.');
      await log(`🏰 Zabrany adres serwera: \`${gone.address}\` (gracz **${gone.nick || 'bez nicku'}**)`);
      return h.send(res, 200, { ok: true });
    }
    if (route === 'server-addresses/unblock' && method === 'POST') {
      const name = line(body.name, 40);
      if (!serveraddress.unblock(name)) return h.fail(res, 404, 'Ten adres nie jest zablokowany.');
      await log(`🏰 Adres serwera \`${name}\` można znowu zająć`);
      return h.send(res, 200, { ok: true });
    }
  }

  return h.fail(res, 404, 'Nie znaleziono');
}

module.exports = {
  series, api, PREFIX, publicNews, publicAlert, plDate, line, block, httpsUrl, announcementFields, announcementRow, ANN_PING_TEXT };
