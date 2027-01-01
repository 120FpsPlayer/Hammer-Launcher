'use strict';

/**
 * Hammer Launcher's part of the website (src/web/server.js hands these paths over). JSON under /api/launcher/:
 *
 *   GET health            { ok: true, plus } – plus: the Hammer+ signing key is configured
 *   GET featured          { servers: [{ id, name, address, description, tags, icon, mc, loader, pack, bumped }],
 *                         bumpedAt, nextBumpAt } – the servers from /featured in the order of their turns at the top,
 *                         above them the special ones (`special: true` – „Serwer specjalny” at a partner, 2.1.1)
 *                         (src/features/featured.js launcherList: every 2 hours the next one is first, `bumped: true`
 *                         on it; bumpedAt / nextBumpAt – ISO 8601 times of this turn and the next one, null with fewer
 *                         than two servers); public, cacheable for 5 minutes – never past the next turn
 *   GET news              { news: [{ id, title, body, tag, date, at, url, image, pinned }], alert: { id, level, text, url,
 *                         until } | null, release: { version, notes, date, minVersion, size, url } | null,
 *                         season: 'christmas' | null } – what the
 *                         admin panel published (src/web/admin.js): the home screen's news, the bar at the top of the
 *                         launcher and the newest installer. Public; every call counts as one start of the launcher
 *                         (only numbers per day and version are kept)
 *   GET cloud             Bearer → { updatedAt, data }; 404 when nothing is stored for the account
 *   PUT cloud             Bearer, { data: {…}, baseUpdatedAt? }, at most 256 KB → { updatedAt };
 *                         409 { error, updatedAt, data } (the stored copy) when baseUpdatedAt is older than what is stored
 *   GET capes?uuids=a,b   { capes: { "<uuid>": "<capeId>" }, looks?: { "<uuid>": { cape?, capeDesign?, wings?, halo?, haloStyle?, hat?, pet? } } } – public,
 *                         at most 100 accounts; only accounts whose Hammer+ was running when they picked the cape (and
 *                         the cosmetics) and still is. `capes` is what older Hammer Clients read: only still capes – a
 *                         moving one is answered with its still look-alike (MOVING_CAPES), a designed one with the Hammer
 *                         cape. `looks` – sent only when an account in the answer has a moving or designed cape or
 *                         cosmetics – tells newer clients everything; a designed cape is cape "design" + its capeDesign code.
 *                         A look with a reforged thing (src/web/reforge.js) also has forge: { "<slot>": { c (colour), g
 *                         (glow), s (specks), t (the engraved word) … } } (reforge.js wornBy) – only for what is worn, each left out when off.
 *                         A Hammer Client older than 2.6.0 (User-Agent) gets the still look-alike in `looks` too for a
 *                         cape it cannot draw (a design, an item cape, a moving cape newer than it) – it would draw none
 *   PUT cape              Bearer, { cape: "<capeId>" | "design" | null, design?: "<code>", cosmetics?: { wings, halo, haloStyle, hat, pet, trail,
 *                         sword, pickaxe, bow, shirt, pants, shoes, hands, neck, face, back, aura } | null } → { cape, cosmetics? } –
 *                         cosmetics (Hammer+): wings / hat / pet / trail ids, the item skins (sword / pickaxe / bow) and
 *                         the wardrobe (shirt / pants / shoes / hands / neck / face / back / aura – COSMETICS) or null, halo true /
 *                         false and which one (haloStyle; left out = the golden one); a slot left out of it = none (a
 *                         launcher older than the pets sends no `pet`); cosmetics
 *                         left out (older launchers) = no change, null = none. Or, for the capes everybody may wear (FREE_CAPES),
 *                         without Hammer+: header X-Minecraft-Token = the account's own Minecraft sign-in, checked with
 *                         Mojang (never stored) – cosmetics can only be taken off that way. cape "design" (Kreator
 *                         peleryny – Hammer+, or bought: cape/design) needs `design`: a code like "stripes-1b2a4a-ffbd78-hammer-ffd166-gold"
 *                         (capecode.js – every Hammer Client draws the same cape from it, no picture is uploaded)
 *                         A cape or cosmetic the account holds through a code („Mam kod”, src/web/codes.js) can be worn
 *                         both ways, also without Hammer+: an item cape is "item/<key>" (a picture – older Hammer Clients
 *                         are told the Hammer cape; newer ones download GET items/<key>.png), kept for as long as the item.
 *   POST items/redeem     header X-Minecraft-Token, { code } → { item, already, items, unlocked } – Szafa → „Mam kod”:
 *                         the item on that code goes to this Minecraft account (its limits: how many people, Hammer+ only,
 *                         only some nicks, until when). 10 tries a minute per address.
 *                         A gift code („Kod-prezent”, src/web/giftcodes.js) is entered in the same field and answers also
 *                         { gift: { code, name, already, hammers: { amount, balance } | null, plus: { days, until (unix s,
 *                         0 = forever), had, code? (the Hammer+ code to activate) } | null, things: [{ key, kind, id, name,
 *                         had, n?, item? }], failed: [{ name, reason }] } } – `item` is then the first item on a code it
 *                         gave (older launchers show that one). Each Minecraft account uses a gift code once.
 *                         { code, from: 'shop' } – Sklep → „Hammer+ i młotki” → „Mam kod” (launcher 2.0.4): only a gift
 *                         code that gives młotki or Hammer+ is taken; any other code is refused BEFORE anything is
 *                         given, with where it goes (404 unknown, 409 an item / looks-only gift / promo / creator code).
 *   GET items             header X-Minecraft-Token → { items: [what the account holds], unlocked: { capes, wings, halo,
 *                         hat, pet, trail, emotes, skies, sword, pickaxe, bow, … }, titles: [{ id, name, how, have, need,
 *                         done }] } – what the launcher shows on Skórka and writes for Hammer Client; titles: the ones to
 *                         earn (src/web/titles.js); gifts: [{ id, name, text, at, hammers, plus, things }] – what the owner
 *                         gave to everybody lately (src/web/drops.js), shown once by the launcher; season: { waiting } –
 *                         how many rewards of the season wait for a click (left out while no season runs). A launcher from
 *                         before the seasons is not told of their things – it has no pictures of them.
 *   GET season, POST season/play, POST season/claim, POST season/pass – „Sezon”: 30 levels a month (src/web/seasons.js – the whole API is there)
 *   GET event             „Wydarzenia”: what goes on now – a mission („zagraj 30 minut”), double XP, the owner's event – and how far the account is (src/web/events.js)
 *   GET, POST reforge     „Przekuwanie”: an own colour, glow, specks, an engraved word (src/web/reforge.js)
 *   GET, POST hud         „Układ HUD na kod” – how a player's HUD looks, under a short code: src/web/hudcodes.js
 *   GET, POST forge       „Kod projektu” – how a thing was reforged, under a short code others take over (and pay for): src/web/forgecodes.js
 *   GET, PUT, DELETE server-address – „Mój serwer” under its own name on this domain: src/web/serveraddress.js
 *   POST spray, GET sprays, POST entrance, POST trick – graffiti, the entrance to a server, a pet's tricks: src/web/ingame.js
 *   GET items/<key>.png   an item's picture (a cape or a skin) – public; a new picture is a new key, so it never changes
 *   GET accounts?names=a,b  { accounts: { "<name as asked>": "<uuid>" } } – public, at most 100 nicknames, 300 calls a
 *                         minute per address (IN_GAME_LIMITS – GET capes and PUT presence have 600 in place of the general 120): the Hammer Launcher account (32 hex digits) a nickname belongs to – any
 *                         letter case, only accounts signed in or started within ACCOUNT_DAYS (one with Hammer+ running:
 *                         always), the latest one for a name two accounts had. Hammer Client asks it on a server without Microsoft sign-in (offline mode),
 *                         where players get made-up ids (version 3), so their capes, cosmetics, emotes and the Tab badge
 *                         are found under their real account. Names nobody has are left out.
 *   PUT presence          { me: "<uuid>" | null, uuids: ["<uuid>", …], hidden? } → { players: { "<uuid>": "h" | "p" } } – public,
 *                         at most 100 accounts. `me` says "this account is playing on Hammer Client right now" (kept in
 *                         memory for five minutes, never written down; one address speaks for at most MAX_ANNOUNCED
 *                         accounts – unless the call carries that account's own launcher session in X-Hammer-Session,
 *                         as Hammer Client 2.7.2+ sends it: many players share one address). The mod draws the H / H+
 *                         badge in front of names in the player list (Tab) from the answer (badgeOf):
 *                         "p" – Hammer+ is running on the account, whatever the player plays on: another version, other mods, Forge, a game
 *                         without Hammer Client, an old launcher (the owner, 29 December: „zawsze ma być widać”);
 *                         "h" – plays on Hammer Client now, or their launcher is open. An emote started (POST emote) says
 *                         "playing" too. hidden: true with the player's own session: „Pokazuj innym, że gram na Hammer Client”
 *                         is off – no badge at all for that account until its game announces itself (`me`) again.
 *   POST emote            header X-Hammer-Session (the community session, src/web/launcherSession.js), { emote: "<id>" |
 *                         null } → { ok: true } – Emotki: the player of that account starts an emote (EMOTES) in Hammer
 *                         Client, or stops it (null). A free one (FREE_EMOTES) needs only the valid session; any other
 *                         needs the account's Hammer+ running (403 otherwise – the same check as the "p" of PUT
 *                         presence); stopping always works. 401 without a valid session, 400 for an unknown id, 429 for
 *                         a start less than EMOTE_GAP_MS after the account's last start or stop, or 120 a minute per
 *                         address. Sending one again starts it again. Kept in memory only, for EMOTE_MS – never written down.
 *   GET emotes?uuids=a,b  { now, emotes: { "<uuid>": { emote, ago } } } – public, at most 100 accounts (with or without
 *                         dashes – answered under the spelling asked for); only accounts whose emote started at most
 *                         EMOTE_MS ago, `ago` = milliseconds since it started. Hammer Client asks about once a second
 *                         while a Hammer Client player is near: not counted in the general limit, 900 a minute per
 *                         address. An older Hammer Client skips the ids it does not know. Three optional extras, each
 *                         left out when empty: an emote in a duo has `with` (the partner's account, 32 hex digits) and
 *                         `role` (0 = who invited, 1 = who accepted), and its `ago` is negative until it starts;
 *                         `reactions: { "<uuid>": { reaction, ago } }` – Reakcje shown at most REACT_MS ago; and, when
 *                         the call carries the player's own session (X-Hammer-Session), `invite: { from, emote, ago,
 *                         left }` – the duo invite waiting for that account (only its own client learns of it).
 *   POST duo              header X-Hammer-Session – Emotki w duecie (DUO_EMOTES). { invite: "<id>", to: "<uuid>" } →
 *                         { ok, expires } asks another account to play a duo emote: only the inviting account must own
 *                         it (a free one – FREE_DUO_EMOTES – needs just the session, the others Hammer+ or the emote
 *                         bought / on a code, 403 otherwise); `to` must be announced as playing on Hammer Client (404),
 *                         may hold one waiting invite (409 while another account's waits) and the inviting account
 *                         holds one too (a new one takes the earlier back; { invite: null } takes it back); one invite
 *                         per DUO_GAP_MS per account, 60 calls a minute per address. It waits DUO_INVITE_MS.
 *                         { crew: "<id>", to: ["<uuid>", …] } calls everybody around (four at most) to a crew emote; it
 *                         starts for all who joined CREW_WAIT_MS later, or as soon as everybody asked is there. Answers
 *                         { ok, crew: { from, emote, joined, asked, in } } – the same `crew` comes with GET emotes (own
 *                         session) while it waits; what plays then has `crew` (the accounts) and `role` in `emotes`.
 *                         { accept: "<uuid of who invited>" } → { ok, emote, with, role: 1, in } – only the invited
 *                         account can; the emote then starts for both accounts at the same moment, `in` ms from now
 *                         (DUO_LEAD_MS – so both and the players around learn it before it begins); 410 when no such
 *                         invite waits. When one of the two stops (POST emote null – also before it has begun) or
 *                         starts another emote, the partner's stops too. In memory only.
 *   POST react            header X-Hammer-Session, { reaction: "<id>" } → { ok } – Reakcje: one of REACTIONS pops up
 *                         above the account's player for the Hammer Clients around (GET emotes). Free for everyone;
 *                         one per REACT_GAP_MS per account, 120 a minute per address; counts as "playing" like an
 *                         emote. In memory for REACT_MS, never written down.
 *   GET release           → { version } – the launcher's newest version, or null. Launcher 2.1.2+ asks once a minute, so an update is
 *                         told to the player within a minute or two; the chat's waiting question says it at once (src/web/chat.js)
 *   PUT here              { state: 'launcher' | 'game' | 'gone', client?, version? } + X-Hammer-Session → { ok } – the launcher is open, or a game
 *                         runs (launcher 2.1.1+, every two minutes): „Kto jest teraz online” on the panel's Pulpit (src/web/herenow.js)
 *   PUT playing           { session: "<random id>", playing: true | false } → { ok } – public. A launcher (2.11.3+) says
 *                         "a game is running here" every two minutes while one runs, and false when it ends. `session`
 *                         is a random id made for that one game session – no account, no name. Kept in memory for five
 *                         minutes, never written down: the „Gra teraz” stat channel on Discord counts them – at most 3
 *                         per home (onlineNow). Only with the launcher's own User-Agent (Hammer-Launcher/<version>); a
 *                         session id belongs to the home that reported it first.
 *   POST welcome          header X-Minecraft-Token = the account's own Minecraft sign-in (checked with Mojang, never
 *                         stored) → { counted: true } | { counted: false, ticket } – a launcher (2.12+) says it right
 *                         after a Microsoft sign-in, once per account: „Zaproś znajomego” (src/web/referrals.js welcome)
 *                         – a friend who downloaded the launcher from a referral link signed in in it now. Optional
 *                         header X-Hammer-Download = the installer's file name the launcher found (a referred friend's
 *                         copy is Hammer-Launcher-Setup-<v>-hl<key>.exe) – with it, it counts from any network; optional
 *                         X-Discord-User = the Discord account of the Discord app beside the launcher (2.0.2 on).
 *                         `ticket`: nothing matched – a 2.0.2 launcher asks again later, an older one offers „Potwierdź”.
 *
 * „Czat ze znajomymi” – GET chat, GET chat/room, POST chat: see src/web/chat.js.
 * And the community – session, friends, ranking, report, gallery: see src/web/community.js. Hammer Launcher's own site
 * also has (with the same X-Hammer-Session header):
 *
 *   POST link/start       → { code, url, until } – linking the account to a Discord account on the website (the code
 *                         works once, for 10 minutes); GET link → { linked, discord? }; DELETE link; POST playtime
 *                         { minutes } – see src/web/profiles.js
 *   GET contest           { active: false } | { active: true, id, title, description, start, ends, state, prize { first,
 *                         second, third }, entries, url } – the screenshot contest that runs (or starts next) for the
 *                         launcher's banner; public, no session – see src/web/contests.js
 *
 * Hammer+ and the 💎 Hammer+ role on Discord (src/features/plusrole.js) – a launcher 1.0.3+ says what it holds:
 *
 *   GET plus              Bearer (the code the launcher holds, also an expired one) → { code, until } – a longer code of
 *                         that account (a renewal, a referral reward), or code null. Or, with no code, header
 *                         X-Minecraft-Token = the account's own Minecraft sign-in (checked with Mojang, never stored):
 *                         the account's running code – Hammer+ belongs to the account, so a launcher on another computer
 *                         gets it by itself. Both answer the very code from the DM; nothing new is issued.
 *   PUT plus/holder       Bearer (a running code), { discord: "<Discord user ID>" | null } – this code is in the launcher
 *                         and the Discord app on that computer is signed in to that account (null: no Discord app
 *                         found – the one a launcher named before stays). When the code is pasted, at start and every few hours. → { role, until } – role:
 *                         'added' | 'kept' | 'not-member' | 'none' | 'failed' | 'no-discord' | 'offline'; until: the
 *                         code's end (unix s, 0 = never). The role stays for as long as the code runs.
 *   DELETE plus           Bearer (the code, also an expired one – it still proves the account) – the code was removed
 *                         from the launcher: the account's Hammer+ gives nobody the role any more. → { removed: true }
 *
 * „Sklep” – młotki 🔨 (src/web/shop.js), all with X-Hammer-Session (the community session says whose wallet it is):
 *   GET  shop             → { shop } – shop = { hammers, plus, daily { amount, available, claimed, resetsIn }, payments,
 *                         packs [{ id, hammers, price, text, bonus }], currency, deal { key, percent, endsIn } | null,
 *                         catalogue [{ key, kind, id, name, price, owned, plus, … }], history [{ at, d, why, text }],
 *                         plans [{ id, name, days, price, text }] (Hammer+ bought here), offers [{ id, name, line, price,
 *                         text, billing 'once' | 'month', plus, hammers, things [{ key, name }], gives, icon,
 *                         iconPicture, banner, colors, badge, featured, subscribed? }] (src/web/offers.js),
 *                         subscriptions [{ id, offer, name, price, text, state 'active' | 'ending' | 'past_due' |
 *                         'ended', periodEnd, since, payments, gives, plus, hammers }], plusUntil (ms, 0 = forever,
 *                         null = none) }.
 *                         ?check=1: open card payments of the account are asked about at Stripe first (and its
 *                         running subscriptions read back).
 *   POST shop/buy         { key } → { bought { key, name, price, hammers }, shop }      402: not enough młotki, 409: the
 *                         account has it for good already (what its Hammer+ only lends can be bought – „Kup na zawsze”)
 *   GET / POST shop/wish  „Lista życzeń” – one's own things to have one day, a friend's (src/web/wishes.js)
 *   GET / POST shop/gift  „Prezent dla znajomego” – a thing of the Sklep for a friend (src/web/friendgifts.js)
 *   POST shop/claim       → { claimed, shop } – the daily młotki of an active Hammer+     403 without one, 409 twice a day
 *   POST shop/support     { code } | { stop: true } → { support, shop } – „Wspieraj twórcę”: for shop.supportDays the
 *                         creator of this code gets shop.supportPercent of every purchase with młotki (prices stay);
 *                         stop: no creator supported any more. The shop's state carries supportPercent, supportDays,
 *                         support { code, creator, since, until } | null and supportEnded { …, why: 'time' | 'off' } |
 *                         null; shop/buy's `bought` then has support { amount, creator, code }   404 / 409: not a
 *                         creator code (the reason in Polish)
 *   POST shop/promo       { code, all? } → { promo { code, label, creator, packs [{ id, price, discount, total, text,
 *                         percent? }] } } – what the packs cost with a promo / creator code (each pack with its own
 *                         percent; label: „−10%”, or „−5% do −15%” when they differ)   409: the code does not work here
 *                         all: true – the code field of the launcher's pay window („Masz kod?” in 2.0.1): also plans [] and offers [] (the
 *                         same rows); 404 when it is no promo / creator code at all (the launcher then tries it as an
 *                         item / gift code)
 *   POST shop/checkout    { pack | plan | offer, requestId, promo?, consent: true } → { url, order } – Stripe's page for a pack of
 *                         młotki, a Hammer+ plan (for this account – no Discord needed) or an offer (a monthly one opens
 *                         a subscription). 400 without consent (the box „Chcę dostać zakup od razu…”, src/web/consent.js)
 *                         – only a pack from a launcher older than 2.0.1 (User-Agent) goes without it
 *   POST shop/subscription { id, action: 'cancel' | 'resume' } → { subscription, shop } – the account's own subscription
 *                         ends with the paid month / renews again
 *   GET  offers/<16 hex>.png|jpg  an offer's icon or banner (public, immutable)
 *
 * Bearer = a Hammer+ code (src/lib/plus.js) in "Authorization: Bearer HP1.…": its signature and expiry are checked with
 * the configured key, and the account is the Minecraft UUID inside it. Without a key those endpoints answer 503.
 * Errors are { error: "<Polish message>" } with 400 / 401 / 403 / 404 / 409 / 413 / 429.
 *
 * And the page behind "join this server" links:  GET /join?server=…&name=…&mc=…&loader=…&pack=…&icon=…  opens
 * hammer://join?<the same query> in the launcher and shows a button for it.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const plus = require('../lib/plus');
const profile = require('../lib/profile');
const config = require('../lib/config');
const store = require('./store');
const { stampAssets } = require('./stamp');
const admin = require('./admin');
const releases = require('./releases');
const profiles = require('./profiles');
const contests = require('./contests');
const season = require('../lib/season');
const community = require('./community');
const launcherSession = require('./launcherSession');
const codes = require('./codes'); // „Mam kod” – items on a code (capes from a picture, skins, cosmetics, emotes)
const giftcodes = require('./giftcodes'); // „Mam kod” – gift codes: młotki, Hammer+, looks and items in one code
const serveraddress = require('./serveraddress'); // „Mój serwer” under its own name: moj-survival.hammerclient.com
const herenow = require('./herenow'); // „Kto jest teraz online” – the panel's Pulpit
const ingame = require('./ingame'); // Graffiti, wejścia z efektem, sztuczki zwierzaka (Hammer Client 3.0.3)
const chat = require('./chat'); // „Czat ze znajomymi”
const drops = require('./drops'); // „Rozdania”: things the owner gave to everybody
const events = require('./events'); // „Wydarzenia”: missions for playing, the owner's events
const friendgifts = require('./friendgifts');
const wishes = require('./wishes'); // „Prezent dla znajomego”: a thing bought for a friend
const titles = require('./titles'); // the titles to earn (a source of codes.ownedBy)
const shop = require('./shop'); // „Sklep” – młotki, the wallets, what an account bought (a source of codes.ownedBy)
const plusset = require('./plusset'); // what an active Hammer+ lends – the rest is bought in the Sklep
const seasons = require('./seasons'); // „Sezon” – 30 levels a month, won by playing
const seasonThings = require('./seasonthings'); // … and the looks each of them gives
const hudcodes = require('./hudcodes');
const forgecodes = require('./forgecodes');
const capecode = require('./capecode'); // the codes of designed capes (Kreator peleryny)
const reforge = require('./reforge'); // „Przekuwanie” – an own colour, glow, specks, an engraved word
const offers = require('./offers'); // „Oferty i subskrypcje” – their icons and banners (the rest goes through shopPay)
const consent = require('./consent'); // the box „Chcę dostać zakup od razu…” before a payment

const PREFIX = '/api/launcher/';
/**
 * The still capes that came with Hammer Client 3.0.3 („Peleryny 2”) and the first still cape a client before it is told
 * instead – it would draw none at all for one it does not know.
 */
const LATER_CAPES = Object.freeze({
  redsun: 'crimson', synthwave: 'royal', nightpeaks: 'frost', mistwood: 'frost', sakura: 'crimson', planets: 'royal', dragoneye: 'ember', ace: 'gold', crest: 'royal',
  pirate: 'hammer', whitered: 'crimson', circuit: 'frost', camo: 'hammer', honey: 'gold', watermelon: 'crimson', crystal: 'royal', pixelhearts: 'crimson',
  sweater: 'crimson', paintdrip: 'royal', panda: 'hammer', pumpkin: 'ember', goldwings: 'gold', arcade: 'royal', kitty: 'royal', rose: 'crimson',
});
const CAPES = ['hammer', 'gold', 'ember', 'royal', 'frost', 'crimson', ...Object.keys(LATER_CAPES)];
const FREE_CAPES = ['hammer', 'ember']; // for everybody – the launcher's capes.json says the same
// ── Ruchome peleryny i dodatki (Hammer+) – the launcher's capes.json / cosmetics.json and the mod's cosmetics.json say the same ──
/** The moving capes that came with Hammer Client 3.0.3. */
const LATER_MOVING = Object.freeze({
  lava: 'ember', digital: 'frost', winternight: 'frost', storm: 'royal', portal: 'royal', rainbow: 'gold', neoncity: 'royal', reef: 'frost', equalizer: 'royal',
  fireworks: 'crimson',
});
/** … and with Hammer Client 3.0.5. */
const NEW_MOVING = Object.freeze({
  dragonfire: 'ember', jadedragon: 'crimson', ronin: 'royal', blackhole: 'royal', wolfmoon: 'frost', nightexpress: 'royal', clockwork: 'gold', koipond: 'frost', skyisland: 'frost', stainedglass: 'royal', crystalcave: 'royal', spellbook: 'royal',
});
/** The capes of the seasons (all moving – Hammer Client 3.0.5). One added to seasonthings.js without a line here gets the Hammer cape. */
const SEASON_CAPES = Object.freeze({ ...Object.fromEntries(seasonThings.idsOf('cape').map((id) => [id, 'hammer'])), s1phoenix: 'ember', s2aurora: 'frost', s3tide: 'royal' });
/** The moving capes and the still cape Hammer Clients older than 2.4 are told instead (they know only the still ones). */
const MOVING_CAPES = Object.freeze({ flame: 'ember', sparks: 'royal', waves: 'frost', aurora: 'frost', galaxy: 'royal', ...LATER_MOVING, ...NEW_MOVING, ...SEASON_CAPES });
/**
 * Kreator peleryny (Hammer+, or bought in the Sklep as cape/design): a designed cape is a code the mod and the launcher draw from –
 * capecode.js knows which codes there are. Older Hammer Clients are told the Hammer cape instead, those before 3.0.5 a simpler
 * design for a cape of layers.
 */
const DESIGN_CAPE = 'design';
const DESIGN_FALLBACK = 'hammer';
/**
 * The moving capes Hammer Client 2.4–2.5 knows. Those versions take the cape from `looks` once it is there and draw
 * nothing for one they do not know (a newer moving cape, a design, an item cape) – so they are told the still
 * look-alike from `capes` there too.
 */
const MOVING_BEFORE_26 = new Set(['flame', 'sparks', 'waves']);
/** The capes only Hammer Client 3.0.3 and newer can draw: the later still ones and the later moving ones. */
const SINCE_303 = new Set([...Object.keys(LATER_CAPES), ...Object.keys(LATER_MOVING)]);
/** … and only Hammer Client 3.0.5 and newer: the seasons' (it is also the first that reads `forge`). */
const SINCE_305 = new Set([...Object.keys(NEW_MOVING), ...Object.keys(SEASON_CAPES)]);
/** Is this a Hammer Client older than that version, '2.6.0' (its User-Agent: HammerClient/<version>)? Unknown – no. */
function clientBefore(userAgent, version) {
  const m = /^HammerClient\/(\d+)\.(\d+)\.(\d+)/.exec(String(userAgent ?? ''));
  if (!m) return false;
  const than = version.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) if (Number(m[i + 1]) !== than[i]) return Number(m[i + 1]) < than[i];
  return false;
}
const ALL_CAPES = [...CAPES, ...Object.keys(MOVING_CAPES), DESIGN_CAPE];
/**
 * What each slot of the cosmetics may hold. pet: the little friend that follows the player. trail: the particles
 * behind a moving player (Hammer Client 2.7; older ones ignore it). halo: true / false plus
 * which one – haloStyle (a Hammer Client before 1.0.3's launcher knows only the golden one, `halo`, and shows that).
 */
const COSMETICS = Object.freeze({
  // (one list for the whole website: codes.UNLOCKS – what a code may unlock is what may be worn)
  wings: codes.UNLOCKS.wings,
  hat: codes.UNLOCKS.hat,
  pet: codes.UNLOCKS.pet,
  trail: codes.UNLOCKS.trail,
  haloStyle: codes.UNLOCKS.halo,
  // item skins: the look of the sword, pickaxe and bow in the hand (Hammer Client 3.0.1; older ones ignore them)
  ...Object.fromEntries(codes.ITEM_SKIN_SLOTS.map((slot) => [slot, codes.UNLOCKS[slot]])),
  // the style: a title over the nickname, the entrance to a server, a way of walking and a pose (older Hammer Clients ignore those they do not know)
  // („CEO” may be worn by the one account that holds it – mayWear – and cannot be named by a code or a prize)
  ...Object.fromEntries(codes.STYLE_SLOTS.map((slot) => [slot, slot === 'title' ? Object.freeze([...codes.UNLOCKS.title, ...codes.OWNER_TITLES, ...codes.PLUS_TITLES]) : codes.UNLOCKS[slot]])),
  // the wardrobe: shirt, pants, shoes, hands, neck, face, back, aura (a Hammer Client that does not know a slot ignores it)
  ...Object.fromEntries(codes.WARDROBE_SLOTS.map((slot) => [slot, codes.UNLOCKS[slot]])),
  // „W drodze”: the elytra, the boat, the horse (Hammer Client 3.0.6)
  ...Object.fromEntries(codes.TRAVEL_SLOTS.map((slot) => [slot, codes.UNLOCKS[slot]])),
});
/** The slots that came after the first ones: a launcher that does not send one wears nothing there. */
const LATER_SLOTS = Object.freeze([...codes.ITEM_SKIN_SLOTS, ...codes.STYLE_SLOTS, ...codes.WARDROBE_SLOTS, ...codes.TRAVEL_SLOTS]);
/** The slots worn by id: everything but the halo (true / false + haloStyle). */
const LOOK_SLOTS = Object.freeze(['wings', 'hat', 'pet', 'trail', ...LATER_SLOTS]);
const MOJANG_PROFILE = 'https://api.minecraftservices.com/minecraft/profile';
const CLOUD_LIMIT = 256 * 1024;
const CAPE_LIMIT = 4 * 1024;
const DRAIN_LIMIT = 4 * 1024 * 1024; // how much of a too-big upload is still read (and thrown away) so the sender gets the answer
const MAX_UUIDS = 100;
/** Calls a minute per address for what Hammer Client asks while playing – in place of the general 120. */
const IN_GAME_LIMITS = Object.freeze({ capes: 600, presence: 600, accounts: 300 });
/** GET accounts: a nickname names a Hammer Launcher account seen (signed in or started) within this many days. */
const ACCOUNT_DAYS = 30;
const PRESENCE_LIMIT = 8 * 1024;
const PRESENCE_MS = 5 * 60_000; // how long "I play on Hammer Client" holds without being said again
const MAX_PRESENT = 200_000;
const MAX_ANNOUNCED = 8; // accounts one address may announce within PRESENCE_MS (a household, not a whole server)
const MAX_DEPTH = 64;
const SLOW_DOWN = 'Zwolnij trochę i spróbuj ponownie.';

const problem = (status, message) => Object.assign(new Error(message), { status });
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** body.cape: one of ALL_CAPES, an item cape on a code ("item/<key>") or null – anything else is a 400. */
function capeBody(cape) {
  if (codes.isItemCape(cape)) {
    if (!codes.itemCapeExists(cape)) throw problem(410, 'Tej peleryny z kodu już nie ma – wybierz inną.');
    return cape;
  }
  if (cape !== null && !ALL_CAPES.includes(cape)) throw problem(400, `Nieznana peleryna. Do wyboru: ${ALL_CAPES.join(', ')} – albo null, żeby ją zdjąć.`);
  return cape;
}
/** ms (0 = for good) → the store's exp in seconds (0 = for good). */
const expOf = (until) => (until === 0 ? 0 : Math.floor(until / 1000));
/** What a look wears: [[slot, id]] – the halo by its style. */
const wornOf = (look) => [...LOOK_SLOTS.map((slot) => [slot, look[slot]]), ['halo', look.halo ? look.haloStyle ?? 'halo' : null]].filter(([, id]) => id);
/** The slots of a look the account holds through codes: { slot: until } – null when one of them is not held. */
function lookThroughCodes(mc, look) {
  const untils = wornOf(look).map(([slot, id]) => codes.cosmeticUntil(mc, slot, id));
  if (untils.some((u) => u === null)) return null;
  const ends = untils.filter((u) => u !== 0);
  return ends.length ? Math.min(...ends) : 0;
}
/**
 * May the account wear this thing of a slot? Hammer+ (plus: it runs) lends its set (src/web/plusset.js – everything but
 * titles, limited editions and a season's things); anything else only who holds it – bought, on a code, a prize, a season.
 */
const mayWear = (mc, slot, id, plus) => (plus && plusset.coversSlot(slot, id)) || codes.cosmeticUntil(mc, slot, id) !== null;
/** The first thing of a look the account may not wear: [slot, id] | null. */
const notWearable = (mc, look, plus) => (look ? wornOf(look).find(([slot, id]) => !mayWear(mc, slot, id, plus)) ?? null : null);
/** Why not, for the 403 – a Polish sentence naming the thing. */
const refusalOf = ([slot, id], plus) => plusset.refusal(`${slot}/${id}`, codes.NAMES[slot]?.[id], plus);
/** A cape Hammer+ itself gives: the free ones, the designed one (Kreator peleryny – else bought) and the capes of its set. */
const plusCape = (cape) => FREE_CAPES.includes(cape) || cape === DESIGN_CAPE || plusset.coversSlot('cape', cape);
/**
 * A launcher from before 2.1.1 may still put on a title its Hammer+ no longer lends (the owner, 27 December: titles are
 * bought by everybody) – it goes without that title instead of being refused with the whole look.
 */
function withoutLentTitle(mc, look, launcher) {
  if (!look?.title || (launcher && !shop.olderThan(launcher, seasonThings.LAUNCHER)) || mayWear(mc, 'title', look.title, true)) return look;
  return { ...look, title: null };
}
/**
 * A stored look as others may see it now: the slots no longer held are left out. plus: stored with Hammer+ – a slot
 * of its set counts without a code (the store keeps such a look only while that Hammer+ runs).
 */
function heldLook(mc, look, { plus = false } = {}) {
  if (!look) return null;
  const out = { ...look };
  for (const slot of LOOK_SLOTS) if (out[slot] && !mayWear(mc, slot, out[slot], plus)) delete out[slot];
  if (out.halo && !mayWear(mc, 'halo', out.haloStyle ?? 'halo', plus)) {
    delete out.halo;
    delete out.haloStyle;
  }
  return Object.keys(out).length ? out : null;
}

/** body.design: the code of a designed cape – needed (and only allowed) with cape "design". */
function designBody(cape, design) {
  if (cape !== DESIGN_CAPE) return null;
  if (!capecode.valid(design)) throw problem(400, 'Peleryna z kreatora potrzebuje poprawnego projektu (pole „design”) – zapisz ją ponownie w Hammer Launcherze.');
  return design;
}

/**
 * body.cosmetics → { wings, halo, haloStyle, hat, pet, trail, sword, pickaxe, bow, shirt, pants, shoes, hands, neck, face, back,
 * aura } (null / false = none); undefined when it was not sent (older launchers).
 */
function cosmeticsBody(value) {
  if (value === undefined) return undefined;
  if (value === null) return { wings: null, halo: false, haloStyle: null, hat: null, pet: null, trail: null, ...Object.fromEntries(LATER_SLOTS.map((s) => [s, null])) };
  if (!isObject(value)) throw problem(400, 'Pole „cosmetics” musi być obiektem { wings, halo, hat, pet } – albo null, żeby zdjąć dodatki.');
  const slot = (name) => {
    const id = value[name] ?? null;
    if (id === null || id === '') return null;
    if (!COSMETICS[name].includes(id)) throw problem(400, `Nieznany dodatek (${name}). Do wyboru: ${COSMETICS[name].filter((x) => !codes.OWNER_TITLES.includes(x)).join(', ')} – albo null.`);
    return id;
  };
  const halo = value.halo ?? false;
  if (typeof halo !== 'boolean') throw problem(400, 'Pole „halo” to true albo false.');
  // which halo: launchers before 1.0.3 send none – the golden one
  const style = slot('haloStyle');
  return { wings: slot('wings'), halo, haloStyle: halo ? style ?? 'halo' : null, hat: slot('hat'), pet: slot('pet'), trail: slot('trail'), ...Object.fromEntries(LATER_SLOTS.map((s) => [s, slot(s)])) };
}
const wearsCosmetics = (look) => Boolean(look && (look.halo || LOOK_SLOTS.some((slot) => look[slot])));

/** Nested deeper than the database can write back (a 256 KB body of "[[[[…" parses, but can't be saved). */
function tooDeep(value, max = MAX_DEPTH) {
  const todo = [[value, 1]];
  while (todo.length) {
    const [v, depth] = todo.pop();
    if (!v || typeof v !== 'object') continue;
    if (depth > max) return true;
    for (const child of Array.isArray(v) ? v : Object.values(v)) if (child && typeof child === 'object') todo.push([child, depth + 1]);
  }
  return false;
}

/**
 * The request body, at most limit bytes – more → 413. A too-big upload is answered right away and the rest of it is
 * read and dropped (up to DRAIN_LIMIT), so the launcher sees the 413 instead of a broken connection.
 */
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const tooBig = () => problem(413, `Za dużo danych – najwyżej ${Math.round(limit / 1024)} KB.`);
    let size = 0;
    let over = Number(req.headers['content-length']) > limit;
    const chunks = [];
    if (over) reject(tooBig());
    req.on('data', (c) => {
      size += c.length;
      if (!over && size > limit) {
        over = true;
        chunks.length = 0;
        reject(tooBig());
      }
      if (!over) chunks.push(c);
      else if (size > DRAIN_LIMIT) req.destroy();
    });
    req.on('end', () => {
      if (!over) resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', (err) => {
      if (!over) reject(err);
    });
  });
}

/** The body as a JSON object (the launcher isn't a browser form – the content type doesn't matter). */
async function jsonBody(req, limit) {
  const raw = await readBody(req, limit);
  let body = null;
  try {
    body = JSON.parse(raw);
  } catch {
    throw problem(400, 'Nieprawidłowy JSON.');
  }
  if (!isObject(body)) throw problem(400, 'Wyślij dane jako obiekt JSON.');
  return body;
}

/** The Hammer+ account behind the request → the code's payload { id, mc, exp, iat }. Throws 503 / 401. */
function account(req, res) {
  if (!plus.ready()) throw problem(503, `Hammer+ nie jest jeszcze uruchomiony po stronie ${config.brand.name}. Spróbuj ponownie później.`);
  const unauthorized = (message) => {
    res.setHeader('www-authenticate', 'Bearer');
    return problem(401, message);
  };
  const m = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization ?? '').trim());
  if (!m) throw unauthorized('Brak kodu Hammer+. Wpisz swój kod w Hammer Launcherze: Sklep → „Hammer+ i młotki” → „Mam kod”.');
  let payload;
  try {
    payload = plus.verify(m[1]);
  } catch (err) {
    throw err instanceof plus.PlusError ? unauthorized(err.message) : err;
  }
  store.seenPlus(payload.mc, payload.exp); // a renewed code keeps the account's cape visible
  return payload;
}

/**
 * GET plus – "is there a longer code for my account?" The launcher sends the code it holds (also an expired one: it still
 * proves which account it is) and gets the code that runs longest for that Minecraft account – a renewal bought on the
 * website or a referral reward, issued after the code in the launcher. The answer is the very code the bot sent in the
 * DM (codes are rebuilt from what was written down, see hammerplus.freshCode), so nothing new is issued here.
 * → { code: "HP1.…" | null, until (unix seconds, 0 = never, null = none running), taken?: true – the owner took Hammer+ from
 * the account (hammerplus.takeAway): the code that was sent is worth nothing, the launcher deletes it }
 */
function plusRefresh(req, res, { send, fail, limited, freshCode }) {
  if (limited(req, 'launcher-plus', 30)) return fail(res, 429, SLOW_DOWN);
  if (!plus.ready()) return fail(res, 503, `Hammer+ nie jest jeszcze uruchomiony po stronie ${config.brand.name}. Spróbuj ponownie później.`);
  const m = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization ?? '').trim());
  if (!m) return fail(res, 401, 'Brak kodu Hammer+.');
  let payload;
  let running = true;
  let taken = false;
  try {
    payload = plus.verify(m[1]);
  } catch (err) {
    if (!(err instanceof plus.PlusError)) throw err;
    if (!['expired', 'taken'].includes(err.reason) || !err.payload) return fail(res, 401, err.message);
    payload = err.payload; // expired (or taken back by the owner), but genuine
    running = false;
    taken = err.reason === 'taken'; // the launcher deletes this code; Hammer+ given again since comes along
  }
  const fresh = freshCode(payload.mc, taken ? null : payload.exp);
  if (fresh?.code) store.seenPlus(payload.mc, fresh.exp); // the account's cape and cosmetics are shown again at once
  // The code typed in by hand is the newest one already (a renewal pasted from the e-mail): the cape stays visible for as long as it runs.
  else if (running) store.seenPlus(payload.mc, payload.exp);
  return send(res, 200, { code: fresh?.code ?? null, until: fresh?.until ?? null, ...(taken && { taken: true }) }, { 'cache-control': 'no-store' });
}

/**
 * GET plus with X-Minecraft-Token (no code) – "this account has Hammer+, but this launcher holds no code": Hammer+ belongs
 * to the Minecraft account, so a launcher on another computer signed in with it gets the account's running code by
 * itself. The account's own sign-in, checked with Mojang (never stored), proves whose it is; the answer is the code that
 * runs longest for it, rebuilt from what was written down (hammerplus.freshCode) – the very code from the DM, nothing new
 * is issued. → { code: "HP1.…" | null, until (unix seconds, 0 = never, null = none running) }
 */
async function accountPlus(req, res, minecraftToken, { send, fail, limited, freshCode }) {
  if (limited(req, 'launcher-plus-account', 20)) return fail(res, 429, SLOW_DOWN);
  if (!plus.ready()) return fail(res, 503, `Hammer+ nie jest jeszcze uruchomiony po stronie ${config.brand.name}. Spróbuj ponownie później.`);
  if (minecraftToken.length > 4096) return fail(res, 400, 'Nieprawidłowe logowanie Minecraft.');
  const mc = await minecraftAccount(minecraftToken);
  const fresh = freshCode(mc, null);
  if (fresh?.code) store.seenPlus(mc, fresh.exp); // the account's cape and cosmetics are shown again at once
  return send(res, 200, { code: fresh?.code ?? null, until: fresh?.until ?? null }, { 'cache-control': 'no-store' });
}

const DISCORD_USER = /^\d{17,20}$/;
const HOLDER_LIMIT = 1024;
/**
 * PUT plus/holder and DELETE plus – the code the launcher holds, for the 💎 Hammer+ role (see the list at the top).
 * hold(payload, discord) → the role's state; release(payload) → anything (src/features/plusrole.js held / released).
 */
async function plusHolder(req, res, method, { send, fail, limited, hold, release }) {
  if (limited(req, 'launcher-plus-holder', 20)) return fail(res, 429, SLOW_DOWN);
  if (!plus.ready()) return fail(res, 503, `Hammer+ nie jest jeszcze uruchomiony po stronie ${config.brand.name}. Spróbuj ponownie później.`);
  const m = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization ?? '').trim());
  if (!m) return fail(res, 401, 'Brak kodu Hammer+.');
  let payload;
  let running = true;
  try {
    payload = plus.verify(m[1]);
  } catch (err) {
    if (!(err instanceof plus.PlusError)) throw err;
    if (!['expired', 'taken'].includes(err.reason) || !err.payload) return fail(res, 401, err.message);
    payload = err.payload; // expired or taken back, but genuine: it may still be removed
    running = false;
  }
  if (method === 'DELETE') {
    await release?.(payload);
    return send(res, 200, { removed: true }, { 'cache-control': 'no-store' });
  }
  if (!running) return fail(res, 403, 'Ten kod Hammer+ wygasł – ranga 💎 Hammer+ jest tylko dla działającego Hammer+.');
  const body = await jsonBody(req, HOLDER_LIMIT);
  const discord = body?.discord == null ? null : String(body.discord);
  if (discord !== null && !DISCORD_USER.test(discord)) return fail(res, 400, 'Nieprawidłowe konto Discord.');
  const role = hold ? await hold(payload, discord) : 'offline';
  return send(res, 200, { role: typeof role === 'string' ? role : 'failed', until: payload.exp }, { 'cache-control': 'no-store' });
}

// ── Free capes without Hammer+, „Zaproś znajomego”: whose Minecraft sign-in is it? Asked at Mojang; only a hash of the token is kept, for a while. ──
const signedIn = new Map(); // sha256(token) → { mc, name, until }
let profileFetch = (...a) => fetch(...a);
const setProfileFetch = (fn) => (profileFetch = fn ?? ((...a) => fetch(...a)));
const minecraftAccount = async (token) => (await minecraftProfile(token)).mc;
/** The Minecraft account behind a sign-in token → { mc, name }. Throws 401 (Mojang said no) / 503 (could not ask). */
async function minecraftProfile(token) {
  const key = crypto.createHash('sha256').update(token).digest('hex');
  const known = signedIn.get(key);
  if (known && known.until > Date.now()) return { mc: known.mc, name: known.name };
  let res;
  try {
    res = await profileFetch(MOJANG_PROFILE, { headers: { authorization: `Bearer ${token}`, accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
  } catch {
    throw problem(503, 'Nie udało się sprawdzić konta Minecraft – spróbuj ponownie za chwilę.');
  }
  if (res.status === 401 || res.status === 403) throw problem(401, 'Mojang nie przyjął logowania tego konta – zaloguj się ponownie w launcherze.');
  const body = await res.json().catch(() => null);
  const mc = res.ok ? plus.normalizeUuid(body?.id) : null;
  if (!mc) throw problem(503, 'Nie udało się sprawdzić konta Minecraft – spróbuj ponownie za chwilę.');
  const name = typeof body?.name === 'string' && /^\w{1,16}$/.test(body.name) ? body.name : '';
  if (signedIn.size > 5000) signedIn.clear();
  signedIn.set(key, { mc, name, until: Date.now() + 10 * 60_000 });
  return { mc, name };
}

/** Which methods each path under /api/launcher/ takes. */
/**
 * Sklep → „Hammer+ i młotki” → „Mam kod” takes only codes that give młotki or Hammer+ (the owner, 19 December: „w tym
 * można tylko wpisać kod do Hammer+ lub na młotki”; a Hammer+ code HP1.… is checked by the launcher itself and never
 * comes here). → [status, the Polish sentence with where the code goes] when it belongs elsewhere, else null – asked
 * before anything is redeemed, so a code typed in the wrong field stays whole.
 */
function notForShop(codeRaw) {
  const gift = giftcodes.byCode(codeRaw);
  if (gift) return giftcodes.givesMoney(gift) ? null : [409, 'Ten kod daje wygląd, a nie młotki ani Hammer+ – wpisz go w Szafa → „Mam kod”.'];
  if (codes.itemByCode(codeRaw)) return [409, 'To kod na przedmiot – wpisz go w Szafa → „Mam kod”.'];
  const promo = codes.findPromo(codeRaw);
  if (promo?.kind === 'creator') return [409, 'To kod twórcy – wpisz go w okienku przed płatnością albo w „Wspieraj twórcę” na górze Sklepu.'];
  if (promo) return [409, 'To kod promocyjny – wpisz go w okienku przed płatnością, gdy kupujesz Hammer+, młotki albo ofertę.'];
  return [404, 'Nie ma takiego kodu – sprawdź pisownię.'];
}

const ROUTES = { health: ['GET'], featured: ['GET'], news: ['GET'], capes: ['GET'], accounts: ['GET'], presence: ['PUT'], playing: ['PUT'], here: ['PUT'], cloud: ['GET', 'PUT'], cape: ['PUT'], plus: ['GET', 'DELETE'], 'plus/holder': ['PUT'], welcome: ['POST'], emote: ['POST'], emotes: ['GET'], duo: ['POST'], react: ['POST'], items: ['GET'], 'items/redeem': ['POST'] };

// ── Who plays on Hammer Client right now: account → { until, home }. Only in memory – gone with a restart, back within a minute. ──
const present = new Map();
const announced = new Map(); // home → Map(account → until): one home cannot mark a crowd as Hammer players
let presenceSwept = 0;

/**
 * One home: an IPv4 address, or an IPv6 /64 network (a computer makes new IPv6 addresses inside it by itself, so one
 * computer must not look like many), salted – never the address itself.
 */
const homeOf = (address) => visitorKey(require('./referrals').network(address) || String(address ?? ''));

function sweepPresence(now) {
  if (now - presenceSwept < 60_000 && present.size < MAX_PRESENT) return;
  presenceSwept = now;
  for (const [mc, p] of present) if (p.until <= now) present.delete(mc);
  for (const [key, list] of announced) {
    for (const [mc, until] of list) if (until <= now) list.delete(mc);
    if (!list.size) announced.delete(key);
  }
  if (present.size >= MAX_PRESENT) present.clear(); // flooded: forget, real players are back with their next call
}

/**
 * Marks the account as playing now; false when this home already speaks for too many accounts. proven: the call came
 * with that account's own launcher session – it counts whatever the address: many players share one address (mobile
 * networks and many home connections hand one public IPv4 to hundreds of people), and the limit is only against one
 * address marking strangers as Hammer players.
 */
function announce(mc, address, { proven = false } = {}, now = Date.now()) {
  sweepPresence(now);
  const key = homeOf(address);
  if (proven) {
    present.set(mc, { until: now + PRESENCE_MS, home: key });
    return true;
  }
  const mine = announced.get(key) ?? new Map();
  for (const [other, until] of mine) if (until <= now) mine.delete(other);
  if (!mine.has(mc) && mine.size >= MAX_ANNOUNCED) return false;
  mine.set(mc, now + PRESENCE_MS);
  announced.set(key, mine);
  present.set(mc, { until: now + PRESENCE_MS, home: key });
  return true;
}

const isPresent = (mc, now = Date.now()) => (present.get(mc)?.until ?? 0) > now;

// ── The badge itself: it follows the account, not the game. ──
/** Accounts that want no badge ({ mc: since when }): said by their own Hammer Client with their own session, written down until it is taken back. */
const unseen = () => store.communityPart('noBadge', () => ({}));
function hideBadge(mc, hide) {
  const list = unseen();
  if (Object.hasOwn(list, mc) === hide) return;
  if (hide) list[mc] = Date.now();
  else delete list[mc];
  store.communitySaveLater();
}
/** The badge of an account: 'p' (Hammer+ runs on it), 'h' (plays on Hammer Client, or its launcher is open) or null. holders: Map of accounts with Hammer+. */
function badgeOf(mc, { holders, plusOf, now = Date.now() }) {
  if (Object.hasOwn(unseen(), mc)) return null;
  if (holders.has(mc)) return 'p';
  if (isPresent(mc, now)) return plusOf(mc) ? 'p' : 'h';
  return community.active(mc, now) ? 'h' : null;
}

// ── Emotki: the emote each account's player shows right now – account → { emote, at }. Only in memory. ──
/** The emotes every Hammer Client player may start – no Hammer+ needed (Emotes.FREE in the mod says the same). */
const FREE_EMOTES = Object.freeze(['nod', 'headshake', 'shrug']);
/**
 * Every emote Hammer Client has, in the order of its wheel (Emotes.IDS in the mod): the free ones, the first eight of
 * Hammer+ (all an older Hammer Client knows), then the newer Hammer+ ones.
 */
const EMOTES = Object.freeze([
  ...FREE_EMOTES,
  'wave', 'dance', 'clap', 'cheer', 'bow', 'facepalm', 'point', 'dab',
  'floss', 'robot', 'guitar', 'zombie', 'salute', 'tpose', 'laugh', 'cry', 'kick', 'think', 'boxing', 'jacks', 'chicken',
  'backflip', 'breakdance', 'hero', 'meditate', 'dj', 'rich', 'trophy', 'boom', 'magic', 'trumpet', 'drums',
  ...seasonThings.idsOf('emote'), // the seasons' (Hammer Client 3.0.5)
]);
const EMOTE_MS = 10_000; // an emote is shown to others for at most this long after it started
const EMOTE_GAP_MS = 1200; // an account starts one this long after its last start or stop
const EMOTE_LIMIT = 1024;
const MAX_EMOTING = 100_000;
const emoting = new Map(); // mc → { emote: id | null (stopped – kept for EMOTE_GAP_MS), at }
let emotesSwept = 0;

/** Forgets what is over – every half a minute, and at once when the map is full. */
function sweepEmotes(now) {
  if (now - emotesSwept < 30_000 && emoting.size < MAX_EMOTING) return;
  emotesSwept = now;
  for (const [mc, e] of emoting) if (now - e.at > (e.emote ? EMOTE_MS : EMOTE_GAP_MS)) emoting.delete(mc);
  if (emoting.size >= MAX_EMOTING) emoting.clear(); // flooded: forget, an emote lasts seconds anyway
}

/**
 * The account's player starts an emote (null: stops it). false when it started one less than EMOTE_GAP_MS after its last
 * change. A stop is always taken: refused, everybody around would see the player dance on until the emote's end while
 * they walk (and the partner of a duo would hug the air) – a stop alone makes nobody anything to look at.
 */
function setEmote(mc, emote, now = Date.now()) {
  sweepEmotes(now);
  const before = emoting.get(mc);
  const soon = Boolean(before) && now - before.at < EMOTE_GAP_MS;
  if (soon && emote !== null) return false;
  // In a duo: when one of the two stops or starts something else, the partner's half ends with it.
  if (before?.with && emoting.get(before.with)?.with === mc) emoting.delete(before.with);
  if (emote || (before?.emote && now - before.at < EMOTE_MS)) emoting.set(mc, { emote, at: now });
  else if (!soon) emoting.delete(mc); // stopping what is over already changes nothing (just stopped: the gap stays)
  return true;
}

/**
 * { emote, ago } of an account whose emote started at most EMOTE_MS ago – null otherwise. One in a duo also says
 * `with` (the partner's account) and `role`, one of a crew `crew` (everybody's accounts, `role` = the place in that list);
 * both are told a moment before they start (`ago` below zero).
 */
function emoteOf(mc, now = Date.now()) {
  const e = emoting.get(mc);
  const ago = e ? now - e.at : Infinity;
  if (!e?.emote || ago > EMOTE_MS || ago < (e.with || e.crew ? -DUO_LEAD_MS : 0)) return null;
  if (e.crew) return { emote: e.emote, ago, crew: e.crew, role: e.role };
  return e.with ? { emote: e.emote, ago, with: e.with, role: e.role } : { emote: e.emote, ago };
}

// ── Emotki w duecie: one account invites another; once that one accepts, the same emote starts for both. Only in memory. ──
/** The duo emotes every Hammer Client player may invite to (Emotes.FREE_DUO in the mod says the same). */
const FREE_DUO_EMOTES = Object.freeze(['highfive']);
/** Every duo emote Hammer Client has (Emotes.DUO in the mod): only who invites must own it. */
const DUO_EMOTES = Object.freeze([...FREE_DUO_EMOTES, ...codes.DUO_EMOTES]);
const DUO_INVITE_MS = 15_000; // an invite waits this long
const DUO_GAP_MS = 4000; // one invite per account this often
const DUO_LEAD_MS = 1200; // an accepted duo starts this much later, so everyone around starts it on the same frame
const MAX_INVITES = 20_000;
const invites = new Map(); // the invited account → { from, emote, at }: one waiting invite per invited account
const inviting = new Map(); // the inviting account → { to, at }: one waiting invite per inviting account, and the gap
let invitesSwept = 0;

function sweepInvites(now) {
  if (now - invitesSwept < 30_000 && invites.size < MAX_INVITES && inviting.size < MAX_INVITES) return;
  invitesSwept = now;
  for (const [mc, i] of invites) if (now - i.at > DUO_INVITE_MS) invites.delete(mc);
  for (const [mc, i] of inviting) if (now - i.at > DUO_INVITE_MS) inviting.delete(mc);
  if (invites.size >= MAX_INVITES || inviting.size >= MAX_INVITES) {
    invites.clear(); // flooded: forget, an invite lasts seconds anyway
    inviting.clear();
  }
}

/** How long an invite waits: one to a crew only until the crew is told to start. */
const inviteMs = (i) => (i.crew ? CREW_WAIT_MS - DUO_LEAD_MS : DUO_INVITE_MS);

/** The invite that waits for an account right now: { from, emote, at } – null when none (or it ran out). */
function inviteFor(mc, now = Date.now()) {
  const i = invites.get(mc);
  return i && now - i.at >= 0 && now - i.at <= inviteMs(i) ? i : null;
}

// ── Emotki dla ekipy: one invites everybody around (three to five play), all who joined start together. Only in memory. ──
/** The crew emotes everyone may start (Emotes.FREE_CREW in the mod says the same). */
const FREE_CREW_EMOTES = Object.freeze(['teamhands']);
/** Every crew emote (Emotes.CREW in the mod): only who starts it must own it. */
const CREW_EMOTES = Object.freeze([...FREE_CREW_EMOTES, ...codes.CREW_EMOTES]);
const CREW_MOST = 5; // who starts it and four more
const CREW_WAIT_MS = 10_000; // it starts this long after the invitation – or as soon as everybody asked has joined
const gathering = new Map(); // who invited → { from, emote, at, startAt, asked: [mc], joined: [mc, who invited first] }

/** Starts what is due: a crew whose time has come plays – with two and more; nobody joined → nothing happens. */
function settleCrews(now) {
  for (const [from, g] of gathering) {
    if (now < g.startAt - DUO_LEAD_MS) continue;
    gathering.delete(from);
    for (const mc of g.asked) if (invites.get(mc)?.from === from) invites.delete(mc);
    if (g.joined.length < 2 || now - g.startAt > EMOTE_MS) continue;
    g.joined.forEach((mc, role) => {
      const before = emoting.get(mc);
      if (before?.with && emoting.get(before.with)?.with === mc) emoting.delete(before.with);
      emoting.set(mc, { emote: g.emote, at: g.startAt, crew: g.joined, role });
    });
  }
}

/** The crew an account has joined (or called) and that still waits: what its own Hammer Client shows. */
function crewOf(mc, now) {
  for (const g of gathering.values()) if (g.joined.includes(mc)) return { from: g.from, emote: g.emote, joined: g.joined.length, asked: g.asked.length + 1, in: Math.max(0, g.startAt - now) };
  return null;
}

/** One leaves a crew that is being gathered (called off by who invited: it is gone). */
function leaveCrew(mc) {
  const own = gathering.get(mc);
  if (own) {
    gathering.delete(mc);
    for (const to of own.asked) if (invites.get(to)?.from === mc) invites.delete(to);
  }
  for (const g of gathering.values()) if (g.from !== mc && g.joined.includes(mc)) g.joined = g.joined.filter((x) => x !== mc);
}

// ── Reakcje: the reaction that pops up above an account's player – account → { reaction, at }. Only in memory. ──
/** Every reaction Hammer Client has, in the order of its bar (Reactions.IDS in the mod). All of them are free. */
const REACTIONS = Object.freeze(['gg', 'heart', 'laugh', 'thumbsup', 'wow', 'sad', 'fire', 'hammer']);
const REACT_MS = 4000; // a reaction is told to others for this long after it was sent (it shows for about three seconds)
const REACT_GAP_MS = 1500; // one reaction per account this often
const MAX_REACTING = 100_000;
const reacting = new Map(); // mc → { reaction, at }
let reactionsSwept = 0;

function sweepReactions(now) {
  if (now - reactionsSwept < 30_000 && reacting.size < MAX_REACTING) return;
  reactionsSwept = now;
  for (const [mc, r] of reacting) if (now - r.at > REACT_MS) reacting.delete(mc);
  if (reacting.size >= MAX_REACTING) reacting.clear(); // flooded: forget, a reaction lasts seconds anyway
}

/** POST duo (an invite, taking it back, accepting one) and POST react – the session says who calls. */
async function socialRoute(route, req, res, { send, fail, limited, plusOf, ip }) {
  if (limited(req, `launcher-${route}`, route === 'duo' ? 60 : 120)) return fail(res, 429, SLOW_DOWN);
  const who = launcherSession.verify(req.headers[community.SESSION_HEADER]);
  if (!who) return fail(res, 401, 'Sesja launchera wygasła – zaloguj się ponownie.');
  const body = await jsonBody(req, EMOTE_LIMIT);
  const now = Date.now();
  const ok = (extra = {}) => send(res, 200, { ok: true, ...extra }, { 'cache-control': 'no-store' });
  if (route === 'react') {
    if (!REACTIONS.includes(body.reaction)) return fail(res, 400, `Nieznana reakcja. Do wyboru: ${REACTIONS.join(', ')}.`);
    sweepReactions(now);
    const before = reacting.get(who.mc);
    if (before && now - before.at < REACT_GAP_MS) return fail(res, 429, SLOW_DOWN);
    reacting.set(who.mc, { reaction: body.reaction, at: now });
    announce(who.mc, ip(req), { proven: true }); // showing a reaction is playing on Hammer Client, like an emote
    return ok();
  }
  sweepInvites(now);
  settleCrews(now);
  if (Object.hasOwn(body, 'crew')) return crewCall(body, who, now, { req, res, fail, ok, plusOf, ip });
  if (Object.hasOwn(body, 'accept')) {
    const from = typeof body.accept === 'string' ? plus.normalizeUuid(body.accept) : null;
    const invite = inviteFor(who.mc, now);
    if (!from || invite?.from !== from) return fail(res, 410, 'To zaproszenie już wygasło.');
    invites.delete(who.mc);
    if (invite.crew) {
      const g = gathering.get(from);
      if (!g) return fail(res, 410, 'To zaproszenie już wygasło.');
      leaveCrew(who.mc); // (one crew at a time)
      g.joined = [...g.joined, who.mc];
      if (g.joined.length === g.asked.length + 1) g.startAt = Math.min(g.startAt, now + DUO_LEAD_MS); // everybody is here
      announce(who.mc, ip(req), { proven: true });
      const crew = crewOf(who.mc, now);
      settleCrews(now);
      return ok({ crew });
    }
    // Whatever either of them played (also another duo) ends: its partner's half too.
    for (const mc of [from, who.mc]) {
      const before = emoting.get(mc);
      if (before?.with && emoting.get(before.with)?.with === mc) emoting.delete(before.with);
    }
    sweepEmotes(now);
    const at = now + DUO_LEAD_MS;
    emoting.set(from, { emote: invite.emote, at, with: who.mc, role: 0 });
    emoting.set(who.mc, { emote: invite.emote, at, with: from, role: 1 });
    announce(who.mc, ip(req), { proven: true });
    return ok({ emote: invite.emote, with: from, role: 1, in: DUO_LEAD_MS });
  }
  if (!Object.hasOwn(body, 'invite')) return fail(res, 400, 'Brakuje pola „invite” (id emotki w duecie albo null) albo „accept” (konto, które zaprasza).');
  const mine = inviting.get(who.mc);
  const takeBack = () => {
    if (mine?.to && invites.get(mine.to)?.from === who.mc) invites.delete(mine.to);
  };
  if (body.invite === null) {
    takeBack();
    if (mine) inviting.set(who.mc, { to: null, at: mine.at }); // the gap still counts from the invite itself
    return ok();
  }
  const emote = body.invite;
  if (!DUO_EMOTES.includes(emote)) return fail(res, 400, `Nieznana emotka w duecie. Do wyboru: ${DUO_EMOTES.join(', ')} – albo null, żeby cofnąć zaproszenie.`);
  const to = typeof body.to === 'string' ? plus.normalizeUuid(body.to) : null;
  if (!to || to === who.mc) return fail(res, 400, 'Brakuje pola „to” – konta gracza, którego zapraszasz.');
  // Only who invites must own it: the invited player needs just Hammer Client.
  if (!FREE_DUO_EMOTES.includes(emote) && !mayEmote(who.mc, emote, plusOf)) return fail(res, 403, plusset.refusal(`emote/${emote}`, codes.NAMES.emote[emote], Boolean(plusOf(who.mc))));
  if (mine && now - mine.at < DUO_GAP_MS) return fail(res, 429, SLOW_DOWN);
  if (!isPresent(to, now)) return fail(res, 404, 'Ten gracz nie gra teraz na Hammer Client.');
  const waiting = inviteFor(to, now);
  if (waiting && waiting.from !== who.mc) return fail(res, 409, 'Ten gracz ma już zaproszenie – spróbuj za chwilę.');
  takeBack();
  invites.set(to, { from: who.mc, emote, at: now });
  inviting.set(who.mc, { to, at: now });
  announce(who.mc, ip(req), { proven: true });
  return ok({ expires: DUO_INVITE_MS });
}

/** POST duo { crew: "<id>", to: ["<uuid>", …] } – calls everybody around to one emote; { crew: null } – calls it off, or leaves one. */
function crewCall(body, who, now, { req, res, fail, ok, plusOf, ip }) {
  if (body.crew === null) {
    leaveCrew(who.mc);
    return ok();
  }
  const emote = body.crew;
  if (!CREW_EMOTES.includes(emote)) return fail(res, 400, `Nieznana emotka dla ekipy. Do wyboru: ${CREW_EMOTES.join(', ')} – albo null, żeby ją odwołać.`);
  const to = [...new Set((Array.isArray(body.to) ? body.to : []).slice(0, 12).map((u) => (typeof u === 'string' ? plus.normalizeUuid(u) : null)))].filter((mc) => mc && mc !== who.mc);
  if (to.length === 0) return fail(res, 400, 'Brakuje pola „to” – kont graczy, których zapraszasz.');
  if (!FREE_CREW_EMOTES.includes(emote) && !mayEmote(who.mc, emote, plusOf)) return fail(res, 403, plusset.refusal(`emote/${emote}`, codes.NAMES.emote[emote], Boolean(plusOf(who.mc))));
  const mine = inviting.get(who.mc);
  if (mine && now - mine.at < DUO_GAP_MS) return fail(res, 429, SLOW_DOWN);
  const here = to.filter((mc) => isPresent(mc, now));
  if (here.length === 0) return fail(res, 404, 'Nikt obok nie gra teraz na Hammer Client.');
  leaveCrew(who.mc);
  if (mine?.to && invites.get(mine.to)?.from === who.mc) invites.delete(mine.to);
  const asked = here.filter((mc) => { const w = inviteFor(mc, now); return !w || w.from === who.mc; }).slice(0, CREW_MOST - 1);
  if (asked.length === 0) return fail(res, 409, 'Wszyscy obok mają już zaproszenie – spróbuj za chwilę.');
  if (gathering.size >= MAX_INVITES) gathering.clear(); // flooded: forget, it lasts seconds anyway
  gathering.set(who.mc, { from: who.mc, emote, at: now, startAt: now + CREW_WAIT_MS, asked, joined: [who.mc] });
  for (const mc of asked) invites.set(mc, { from: who.mc, emote, at: now, crew: true });
  inviting.set(who.mc, { to: null, at: now });
  announce(who.mc, ip(req), { proven: true });
  return ok({ crew: crewOf(who.mc, now) });
}

/** May the account play this (not free) emote: one of Hammer+'s set with Hammer+ running, or one it holds. */
const mayEmote = (mc, emote, plusOf) => codes.emoteUntil(mc, emote) !== null || (plusset.coversSlot('emote', emote) && Boolean(plusOf(mc)));

/**
 * POST emote / GET emotes. Before the general per-address limit: Hammer Client asks about once a second while a
 * Hammer Client player is near, and two players at home share an address – these two have their own limits.
 */
async function emoteRoute(route, req, res, url, method, { send, fail, limited, plusOf, ip = () => null }) {
  if (!ROUTES[route].includes(method)) return fail(res, 405, 'Niedozwolona metoda');
  if (route === 'emotes') {
    if (limited(req, 'launcher-emotes', 900)) return fail(res, 429, SLOW_DOWN);
    const asked = String(url.searchParams.get('uuids') ?? '').split(',').map((u) => u.trim()).filter(Boolean);
    if (asked.length > MAX_UUIDS) return fail(res, 400, `Najwyżej ${MAX_UUIDS} kont w jednym zapytaniu.`);
    const now = Date.now();
    sweepEmotes(now);
    settleCrews(now);
    const emotes = {};
    const reactions = {};
    const entrances = {};
    const tricks = {};
    for (const uuid of asked) {
      // Answered under the spelling that was asked for (with or without dashes), like GET capes.
      const mc = plus.normalizeUuid(uuid);
      const e = mc && emoteOf(mc, now);
      if (e) emotes[uuid] = e;
      const r = mc && reacting.get(mc);
      if (r && now - r.at >= 0 && now - r.at <= REACT_MS) reactions[uuid] = { reaction: r.reaction, ago: now - r.at };
      const entrance = mc && ingame.entranceOf(mc, now);
      if (entrance) entrances[uuid] = entrance;
      const trick = mc && ingame.trickOf(mc, now);
      if (trick) tricks[uuid] = trick;
    }
    // The duo invite that waits for the asking player – only with that account's own session (a poll without one, as
    // older Hammer Clients send it, gets the answer it always got).
    const own = req.headers[community.SESSION_HEADER] ? launcherSession.verify(req.headers[community.SESSION_HEADER]) : null;
    const invite = own ? inviteFor(own.mc, now) : null;
    const crew = own ? crewOf(own.mc, now) : null;
    return send(res, 200, {
      now, emotes,
      ...(Object.keys(reactions).length > 0 && { reactions }),
      ...(Object.keys(entrances).length > 0 && { entrances }),
      ...(Object.keys(tricks).length > 0 && { tricks }),
      ...(invite && { invite: { from: invite.from, emote: invite.emote, ago: now - invite.at, left: inviteMs(invite) - (now - invite.at) } }),
      ...(crew && { crew }),
    }, { 'cache-control': 'no-store' });
  }
  if (route === 'duo' || route === 'react') return socialRoute(route, req, res, { send, fail, limited, plusOf, ip });
  if (limited(req, 'launcher-emote', 120)) return fail(res, 429, SLOW_DOWN);
  const who = launcherSession.verify(req.headers[community.SESSION_HEADER]);
  if (!who) return fail(res, 401, 'Sesja launchera wygasła – zaloguj się ponownie.');
  const body = await jsonBody(req, EMOTE_LIMIT);
  if (!Object.hasOwn(body, 'emote')) return fail(res, 400, 'Brakuje pola „emote” – id emotki albo null, żeby ją zatrzymać.');
  const emote = body.emote;
  if (emote !== null && !EMOTES.includes(emote)) return fail(res, 400, `Nieznana emotka. Do wyboru: ${EMOTES.join(', ')} – albo null, żeby ją zatrzymać.`);
  // Stopping is always allowed (Hammer+ may have run out in the middle of one); a free emote needs only the session,
  // one of Hammer+'s set Hammer+ running, any other one the account holding it (bought, a code, a prize).
  if (emote !== null && !FREE_EMOTES.includes(emote) && !mayEmote(who.mc, emote, plusOf)) return fail(res, 403, plusset.refusal(`emote/${emote}`, codes.NAMES.emote[emote], Boolean(plusOf(who.mc))));
  if (!setEmote(who.mc, emote)) return fail(res, 429, SLOW_DOWN);
  // Playing an emote is showing it to others: the player counts as playing on Hammer Client (PUT presence), so the
  // players around ask for it – also when their own Hammer Client never says so (the Tab badge module switched off).
  if (emote !== null) announce(who.mc, ip(req), { proven: true });
  return send(res, 200, { ok: true }, { 'cache-control': 'no-store' });
}

/** „Prezent dla Ciebie!”: from the team and from friends, the newest first – the launcher shows each once. */
const giftsFor = (mc, launcher) => [...drops.forAccount(mc, Date.now(), { launcher }), ...friendgifts.forAccount(mc, Date.now(), { launcher }), ...events.forAccount(mc, Date.now(), { launcher })].sort((a, b) => b.at - a.at);

// ── „Sklep”: młotki 🔨 – the wallet of the account behind the launcher's session (src/web/shop.js) ──
const SHOP_ROUTES = { shop: 'GET', 'shop/buy': 'POST', 'shop/gift': ['GET', 'POST'], 'shop/wish': ['GET', 'POST'], 'shop/claim': 'POST', 'shop/support': 'POST', 'shop/promo': 'POST', 'shop/checkout': 'POST', 'shop/subscription': 'POST' };
/**
 * pay: the website's side of card payments (src/web/server.js) – { ready(), currency(), checkout(who, body) → { url,
 * order }, promo(who, code, body) – the prices with a code, check(mc) – asks Stripe about the account's open payments,
 * bought(who, bought) – a line for the team's log, extra(who) – plans, offers, subscriptions, plusUntil for the shop's
 * state (src/web/offerpay.js), subscription(who, body) – cancel / resume }.
 */
async function shopRoute(route, req, res, url, method, { send, fail, limited, plusOf, pay }) {
  if (!Object.hasOwn(SHOP_ROUTES, route)) return fail(res, 404, 'Nie znaleziono');
  if (![SHOP_ROUTES[route]].flat().includes(method)) return fail(res, 405, 'Niedozwolona metoda');
  const session = launcherSession.verify(req.headers[community.SESSION_HEADER]);
  if (!session) return fail(res, 401, 'Sesja launchera wygasła – zaloguj się ponownie.');
  const who = { mc: session.mc, name: session.name };
  const state = () => {
    const base = shop.stateFor(who, { plus: plusOf(who.mc), currency: pay.currency?.() ?? 'pln', payments: Boolean(pay.ready?.()), launcher: launcherVersion(req.headers['user-agent']) });
    let more = {};
    try {
      more = pay.extra?.(who) ?? {};
    } catch (err) {
      console.warn('[launcher] oferty w Sklepie:', err.message); // the wallet still answers
    }
    return { ...base, wishes: wishes.stateFor(who.mc, { plus: plusOf(who.mc) }), ...more };
  };
  const answer = (extra = {}) => send(res, 200, { ...extra, shop: state() }, { 'cache-control': 'no-store' });
  if (route === 'shop') {
    // The launcher after it opened a payment page: has the money arrived? (Stripe's own notice usually says so first.)
    if (url.searchParams.get('check') === '1' && pay.check && !limited(req, 'launcher-shop-check', 20)) await Promise.resolve(pay.check(who.mc)).catch(() => null);
    return answer();
  }
  if (route === 'shop/gift' && method === 'GET') {
    // „Prezent dla znajomego”: the price and who has it already
    if (limited(req, 'launcher-shop-gift', 30)) return fail(res, 429, SLOW_DOWN);
    return send(res, 200, { gift: friendgifts.offer(who, url.searchParams.get('key'), { plus: plusOf(who.mc) }) }, { 'cache-control': 'no-store' });
  }
  if (route === 'shop/wish') {
    if (limited(req, 'launcher-shop-wish', 60)) return fail(res, 429, SLOW_DOWN);
    if (method === 'GET') return send(res, 200, { wishes: wishes.ofFriend(who, plus.normalizeUuid(url.searchParams.get('of') ?? ''), { plus: plusOf(who.mc) && friendgifts.plusCounts() }) }, { 'cache-control': 'no-store' });
    wishes.change(who, await jsonBody(req, EMOTE_LIMIT));
    return answer();
  }
  if (limited(req, 'launcher-shop', 30)) return fail(res, 429, SLOW_DOWN);
  const body = await jsonBody(req, CAPE_LIMIT);
  if (route === 'shop/gift') {
    const given = friendgifts.give(who, body, { plus: plusOf(who.mc), friendPlus: plusOf(String(body.to ?? '')) });
    chat.nudge([given.to.mc]); // the friend's launcher hears of it now, when it runs
    if (!given.already) Promise.resolve().then(() => pay.bought?.(who, given)).catch(() => null);
    return answer({ given });
  }
  if (route === 'shop/buy') {
    const bought = shop.buy(who, body.key, { plus: plusOf(who.mc), seen: body.price });
    Promise.resolve().then(() => pay.bought?.(who, bought)).catch(() => null);
    return answer({ bought });
  }
  if (route === 'shop/claim') return answer({ claimed: shop.claim(who, { plus: plusOf(who.mc) }).amount });
  if (route === 'shop/support') {
    if (body.stop === true) {
      shop.stopSupport(who);
      return answer({ support: null });
    }
    if (limited(req, 'launcher-shop-support', 20)) return fail(res, 429, 'Zbyt wiele prób – odczekaj minutę i spróbuj ponownie.');
    return answer({ support: shop.support(who, body.code) });
  }
  if (route === 'shop/promo') {
    if (limited(req, 'launcher-shop-promo', 20)) return fail(res, 429, 'Zbyt wiele prób – odczekaj minutę i spróbuj ponownie.');
    const promo = pay.promo ? pay.promo(who, body.code, body) : shop.promoFor(body.code, who, { currency: pay.currency?.() ?? 'pln' });
    return send(res, 200, { promo }, { 'cache-control': 'no-store' });
  }
  if (route === 'shop/subscription') {
    // (a launcher reads any 5xx as „the website is not there – check your internet”: what the site itself says comes as a 409)
    if (!pay.subscription) return fail(res, 409, 'Subskrypcje są teraz niedostępne.');
    if (limited(req, 'launcher-shop-sub', 10)) return fail(res, 429, 'Zbyt wiele prób – odczekaj minutę i spróbuj ponownie.');
    return answer({ subscription: await pay.subscription(who, body) });
  }
  if (!pay.ready?.() || !pay.checkout) return fail(res, 409, 'Płatności nie są jeszcze uruchomione. Nic nie zostało pobrane.');
  if (limited(req, 'launcher-shop-pay', 8)) return fail(res, 429, 'Zbyt wiele prób – odczekaj minutę i spróbuj ponownie.');
  // The box „Chcę dostać zakup od razu…” (src/web/consent.js): needed for every payment. Only a pack of młotki from a
  // launcher that names itself older than 2.0.1 in its User-Agent (it has no box) is still opened – without consentAt.
  const given = body.consent === true;
  const legacy = !given && !body.plan && !body.offer && consent.olderThanBox(launcherVersion(req.headers['user-agent']));
  if (!given && !legacy) return fail(res, 400, consent.REFUSED);
  return send(res, 200, await pay.checkout(who, { ...body, consentAt: given ? Date.now() : null }), { 'cache-control': 'no-store' });
}

// ── Games running through the launcher right now: session id → { until, home } (PUT playing). Only in memory. ──
const sessions = new Map();
const sessionsOf = new Map(); // home → Set(session): one home cannot report a crowd
const SESSION_ID = /^[A-Za-z0-9_-]{16,64}$/;
const MAX_SESSIONS = 200_000;
// One game session longer than this stops counting: launchers up to 1.0.1 kept saying „a game runs” after a game that
// never started, for as long as the launcher sat in the tray – days, sometimes.
const SESSION_MAX_MS = 12 * 60 * 60_000;

/** A launcher says a game runs (or ended) there. false when the id is no session id or the home reports too many. */
function reportPlaying(id, playing, address, now = Date.now()) {
  if (typeof id !== 'string' || !SESSION_ID.test(id)) return false;
  const key = homeOf(address);
  const mine = sessionsOf.get(key) ?? new Set();
  for (const other of mine) if ((sessions.get(other)?.until ?? 0) <= now) mine.delete(other);
  if (!playing) {
    // only the home that reported a game may end it (a guessed id from elsewhere changes nothing)
    if (sessions.get(id)?.home === key) sessions.delete(id);
    mine.delete(id);
    if (mine.size) sessionsOf.set(key, mine);
    else sessionsOf.delete(key);
    return true;
  }
  const known = sessions.get(id);
  if (known && known.until > now && known.home !== key) return false; // somebody else's session id
  const since = known && known.until > now ? known.since : now;
  if (now - since > SESSION_MAX_MS) return true; // heard, but no longer counted (see SESSION_MAX_MS)
  if (!mine.has(id) && mine.size >= MAX_ANNOUNCED) return false;
  if (sessions.size >= MAX_SESSIONS) {
    for (const [other, p] of sessions) if (p.until <= now) sessions.delete(other);
    if (sessions.size >= MAX_SESSIONS) sessions.clear(); // flooded: forget, real launchers are back within two minutes
  }
  mine.add(id);
  sessionsOf.set(key, mine);
  sessions.set(id, { until: now + PRESENCE_MS, home: key, since });
  return true;
}

/** Live entries per home: Map(home → count). */
function perHome(map, now) {
  const homes = new Map();
  for (const p of map.values()) if (p.until > now) homes.set(p.home, (homes.get(p.home) ?? 0) + 1);
  return homes;
}

/**
 * How many people play right now, home by home: the games its launchers report (PUT playing) or – while older
 * launchers that don't report yet are still around – its Hammer Client players on servers (PUT presence), whichever
 * is more (the two can't be added up: a Hammer Client player is also a launcher session), and at most HOUSEHOLD from
 * one home. So one computer – or somebody sending made-up reports – adds a few at most, never a crowd: the endpoints
 * are public, the number on Discord has to stay true. For the admin panel and the „Gra teraz” channel.
 */
const HOUSEHOLD = 3;
function onlineNow(now = Date.now()) {
  const games = perHome(sessions, now);
  const clients = perHome(present, now);
  let n = 0;
  for (const home of new Set([...games.keys(), ...clients.keys()])) n += Math.min(HOUSEHOLD, Math.max(games.get(home) ?? 0, clients.get(home) ?? 0));
  return n;
}
/** Who has the launcher open and who is in a game, by nickname – for the panel (src/web/herenow.js). */
function onlinePeople(now = Date.now()) {
  return herenow.snapshot(
    {
      present: [...present].filter(([, p]) => p.until > now).map(([mc, p]) => [mc, p.until - PRESENCE_MS]),
      activity: [...community._activity].filter(([, a]) => a.until > now).map(([mc, a]) => [mc, { state: a.state, version: a.version, at: a.until - community.ACTIVITY_MS }]),
      games: onlineNow(now),
      nameOf: community.nameOf,
    },
    now,
  );
}
/** The same for the lists themselves: nicknames nobody told the website yet are asked from Mojang first. */
async function namedPeople() {
  const first = onlinePeople();
  const unknown = [...first.game.people, ...first.launcher.people].filter((p) => p.unknown).map((p) => p.mc);
  if (!unknown.length) return first;
  await herenow.lookUp(unknown);
  return onlinePeople();
}
const MAX_NEWS = 12;
// Who started the launcher today is only ever kept as a salted hash, in memory, until midnight – enough to count
// "launchers today" without storing a single address.
const SALT = crypto.randomBytes(16);
const visitorKey = (ip) => crypto.createHash('sha256').update(SALT).update(String(ip ?? '')).digest('base64').slice(0, 16);
/** "Hammer-Launcher/2.6.0 (…)" → "2.6.0"; anything else → null. */
const SPECIAL_SINCE = '2.1.1'; // the first launcher that draws „Serwer specjalny”
const launcherVersion = (ua) => /^Hammer-?Launcher\/(\d{1,4}\.\d{1,4}\.\d{1,4})\b/i.exec(String(ua ?? ''))?.[1] ?? null;

/** What GET news answers. */
function feed(publicUrl, now = Date.now()) {
  return {
    news: store.newsList().slice(0, MAX_NEWS).map(admin.publicNews),
    alert: admin.publicAlert(store.getAlert(now)),
    release: releases.publicInfo(publicUrl),
    season: season.current(store.getSeason().mode, now), // 'christmas' | null – the panel's „Motyw sezonowy”
    premiere: require('./premiere').publicInfo(), // { locked, label } – the download button waits for the premiere
    gifts: Math.max(drops.newestAt() ?? 0, profile.launcher ? events.newestAt() ?? 0 : 0) || null, // when something was last given to players („Daj teraz”, a mission) – a launcher then asks for its items at once
  };
}

/**
 * /api/launcher/… – h: { send, fail, limited } (the website's own helpers: security headers, per-IP limits) and
 * featured() → the featured servers: { servers, bumpedAt, nextBumpAt } (featured.launcherList), or a plain list.
 */
async function api(req, res, url, { send, fail, limited, featured, publicUrl = () => '', ip = () => null, plusOf = () => false, plusHolders = () => new Map(), plusTaken = () => null, plusUntil = () => null, freshCode = () => null, plusHold = null, plusRelease = null, plusSeen = null, welcome = () => ({ counted: false }), bugReport = null, galleryAdded = null, chatReported = null, shopPay = null, profileChanged = () => null, giftPlus = null, giftUsed = () => null, serverNamed = () => null }) {
  const route = url.pathname.slice(PREFIX.length);
  const method = req.method === 'HEAD' ? 'GET' : req.method;
  // The launcher calls from its own window, not from a page of this site – and never with a cookie: the code is in a header.
  res.setHeader('access-control-allow-origin', '*');
  if (method === 'OPTIONS') {
    return send(res, 204, '', { 'access-control-allow-methods': 'GET, PUT, POST, DELETE, OPTIONS', 'access-control-allow-headers': 'authorization, content-type, x-minecraft-token, x-hammer-session, x-hammer-download', 'access-control-max-age': '86400' });
  }
  // „Kto jest teraz online”: whoever calls with an account's own session is there – Hammer Client out of a game, an older launcher open
  if (profile.launcher && req.headers[community.SESSION_HEADER]) {
    const ua = String(req.headers['user-agent'] ?? '');
    const client = /^HammerClient\/\d/.test(ua);
    const by = launcherVersion(ua);
    const caller = client || by ? launcherSession.verify(req.headers[community.SESSION_HEADER]) : null;
    if (caller) herenow.hear(caller.mc, { client, launcher: by });
  }
  // Emotki: their own limits instead of the general one (see emoteRoute).
  if (route === 'emote' || route === 'emotes' || route === 'duo' || route === 'react') return emoteRoute(route, req, res, url, method, { send, fail, limited, plusOf, ip });
  // Graffiti, the entrance to a server, a pet's tricks – their own limits too (src/web/ingame.js).
  if (Object.hasOwn(ingame.ROUTES, route)) {
    return ingame.api(route, req, res, url, method, {
      send, fail, limited, jsonBody, plusOf,
      who: (r) => launcherSession.verify(r.headers[community.SESSION_HEADER]),
      playing: (mc) => announce(mc, ip(req), { proven: true }),
    });
  }
  // „Kto jest teraz online”: every open launcher says it every two minutes, and many share one address.
  if (route === 'here' && profile.launcher) {
    if (method !== 'PUT') return fail(res, 405, 'Niedozwolona metoda');
    if (limited(req, 'launcher-here', 600)) return fail(res, 429, SLOW_DOWN);
    const who = launcherSession.verify(req.headers[community.SESSION_HEADER]);
    if (!who) return fail(res, 401, 'Zaloguj się w launcherze.');
    const body = await jsonBody(req, 1024);
    if (!herenow.say(who.mc, body, launcherVersion(req.headers['user-agent']))) return fail(res, 400, 'Nieprawidłowe zgłoszenie.');
    return send(res, 200, { ok: true }, { 'cache-control': 'no-store' });
  }
  // The newest launcher, asked by every open launcher once a minute – a word, nothing counted or written down.
  if (route === 'release' && profile.launcher) {
    if (method !== 'GET') return fail(res, 405, 'Niedozwolona metoda');
    if (limited(req, 'launcher-release', 1200)) return fail(res, 429, SLOW_DOWN);
    return send(res, 200, { version: store.currentRelease()?.version ?? null }, { 'cache-control': 'public, max-age=10' });
  }
  // „Sezon” and „Przekuwanie” – a launcher says „still playing” every five minutes, and many share one address (src/web/seasons.js).
  const sessionOf = (r) => launcherSession.verify(r.headers[community.SESSION_HEADER]);
  if (Object.hasOwn(seasons.ROUTES, route) && profile.launcher) {
    return seasons.api(route, req, res, url, method, { send, fail, limited, jsonBody, plusOf, who: sessionOf, session: (r) => Boolean(r.headers[community.SESSION_HEADER]), bought: (who, bought) => shopPay?.bought?.(who, bought) });
  }
  // „Wydarzenia”: the mission or the owner's event that runs now (src/web/events.js).
  if (route === 'event' && profile.launcher) return events.api(req, res, method, { send, fail, limited, who: sessionOf, session: (r) => Boolean(r.headers[community.SESSION_HEADER]) });
  if (route === 'reforge' && profile.launcher) return reforge.api(req, res, method, { send, fail, limited, jsonBody, who: sessionOf, plusUntil });
  // „Układ HUD na kod” – copied and typed in the game's HUD editor (src/web/hudcodes.js).
  if (route === 'hud' && profile.launcher) return hudcodes.api(req, res, url, method, { send, fail, limited, jsonBody, who: sessionOf });
  // „Kod projektu” of „Przekuwanie” (src/web/forgecodes.js).
  if (route === 'forge' && profile.launcher) return forgecodes.api(req, res, url, method, { send, fail, limited, jsonBody, who: sessionOf });
  // „Czat ze znajomymi” – its own limits, and answers that wait for something new (src/web/chat.js).
  if (Object.hasOwn(chat.ROUTES, route) && profile.launcher) {
    return chat.api(route, req, res, url, method, { send, fail, limited, jsonBody, who: (r) => launcherSession.verify(r.headers[community.SESSION_HEADER]), reported: chatReported });
  }
  // What Hammer Client asks while playing (others' looks, the Tab badges, nicknames on non-premium servers): their own,
  // larger limits instead of the general one – many players can share one address (a mobile network, a school).
  if (Object.hasOwn(IN_GAME_LIMITS, route) ? limited(req, `launcher-${route}`, IN_GAME_LIMITS[route]) : limited(req, 'launcher', 120)) return fail(res, 429, SLOW_DOWN);
  if (route === 'server-address' && profile.launcher) {
    return serveraddress.api(req, res, method, { send, fail, limited, jsonBody, who: (r) => launcherSession.verify(r.headers[community.SESSION_HEADER]), blocked: community.blocked, log: serverNamed });
  }
  // Friends, the FPS ranking, „Zgłoś błąd” and the gallery – with the launcher's session (src/web/community.js).
  if (await community.api(route, req, res, url, method, { send, fail, limited, jsonBody, minecraftProfile, bugReport, galleryAdded })) return;
  // Linking to Discord, play time and the screenshot contest (Hammer Launcher's own site – src/web/profiles.js, contests.js).
  if (profile.launcher) {
    if (await profiles.launcherApi(route, req, res, url, method, { send, fail, limited, jsonBody, publicUrl, profileChanged, ip })) return;
    if (route === 'contest') {
      if (method !== 'GET') return fail(res, 405, 'Niedozwolona metoda');
      const contest = contests.launcherSummary(publicUrl());
      return send(res, 200, contest ? { active: true, ...contest } : { active: false }, { 'cache-control': 'public, max-age=60' });
    }
  }
  // An item's picture (a cape or a skin on a code): public, and a new picture always gets a new address.
  const picture = /^items\/([0-9a-f]{16})\.png$/.exec(route);
  if (picture) {
    if (method !== 'GET') return fail(res, 405, 'Niedozwolona metoda');
    const file = codes.pictureFile(picture[1]);
    if (!file) return fail(res, 404, 'Nie znaleziono');
    return send(res, 200, fs.readFileSync(file), { 'content-type': 'image/png', 'cache-control': 'public, max-age=31536000, immutable' });
  }
  // An offer's icon or banner (src/web/offers.js): public, and a new picture always gets a new address.
  const offerPicture = /^offers\/([0-9a-f]{16}\.(png|jpg))$/.exec(route);
  if (offerPicture) {
    if (method !== 'GET') return fail(res, 405, 'Niedozwolona metoda');
    const file = offers.pictureFile(offerPicture[1]);
    if (!file) return fail(res, 404, 'Nie znaleziono');
    return send(res, 200, fs.readFileSync(file), { 'content-type': offerPicture[2] === 'png' ? 'image/png' : 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable' });
  }
  // „Sklep” – młotki (src/web/shop.js): the launcher's session says whose wallet it is.
  if (route === 'shop' || route.startsWith('shop/')) return shopRoute(route, req, res, url, method, { send, fail, limited, plusOf, pay: shopPay ?? {} });
  if (!Object.hasOwn(ROUTES, route)) return fail(res, 404, 'Nie znaleziono');
  if (!ROUTES[route].includes(method)) return fail(res, 405, 'Niedozwolona metoda');

  if (route === 'health') return send(res, 200, { ok: true, plus: plus.ready() });
  if (route === 'featured') {
    // (a launcher from before „Serwer specjalny” puts the bumped server first by itself – featured.launcherList)
    const by = launcherVersion(req.headers['user-agent']);
    const answer = featured({ knowsSpecial: !by || !shop.olderThan(by, SPECIAL_SINCE) });
    const body = Array.isArray(answer) ? { servers: answer } : { servers: answer?.servers ?? [], bumpedAt: answer?.bumpedAt ?? null, nextBumpAt: answer?.nextBumpAt ?? null };
    // Kept by a cache for 5 minutes at most – and never past the next bump, so the new server on top shows right away.
    const turn = body.nextBumpAt ? Math.ceil((Date.parse(body.nextBumpAt) - Date.now()) / 1000) : Infinity;
    return send(res, 200, body, { 'cache-control': `public, max-age=${Math.max(1, Math.min(300, turn))}`, vary: 'User-Agent' });
  }
  if (route === 'news') {
    const version = launcherVersion(req.headers['user-agent']);
    if (version) store.countLaunch(version, visitorKey(ip(req))); // browsers looking at the launcher page are not launchers
    return send(res, 200, feed(publicUrl()), { 'cache-control': 'no-cache' });
  }

  if (route === 'capes') {
    const asked = String(url.searchParams.get('uuids') ?? '').split(',').map((u) => u.trim()).filter(Boolean);
    if (asked.length > MAX_UUIDS) return fail(res, 400, `Najwyżej ${MAX_UUIDS} kont w jednym zapytaniu.`);
    const capes = {};
    const looks = {};
    const before26 = clientBefore(req.headers['user-agent'], '2.6.0');
    const before303 = clientBefore(req.headers['user-agent'], '3.0.3');
    const before305 = clientBefore(req.headers['user-agent'], '3.0.5');
    for (const uuid of asked) {
      // Answered under the spelling that was asked for (with or without dashes); anything that isn't a UUID has no cape.
      const mc = plus.normalizeUuid(uuid);
      if (!mc) continue;
      // Worn through codes: only what the account still holds (an item can be taken back or run out).
      const through = store.wornThroughCodes(mc);
      let cape = store.capeOf(mc);
      if (cape && through.cape && codes.capeUntil(mc, cape) === null) cape = null;
      // Worn with Hammer+: a cape its set no longer has counts only while the account holds it (src/web/plusset.js).
      if (cape && !through.cape && !plusCape(cape) && codes.capeUntil(mc, cape) === null) cape = null;
      if (codes.isItemCape(cape)) cape = codes.currentCape(cape); // a new picture of the same item
      const look = heldLook(mc, store.cosmeticsOf(mc), { plus: !through.look });
      // (alike: the still cape every Hammer Client knows, for a moving or a later cape)
      const alike = (cape && (MOVING_CAPES[cape] ?? LATER_CAPES[cape])) || null;
      const design = cape === DESIGN_CAPE ? store.capeDesignOf(mc) : null;
      const picture = codes.isItemCape(cape);
      if (cape === DESIGN_CAPE && !design) continue; // (a design that went missing: no cape)
      const special = Boolean(alike || design || picture); // more than an older Hammer Client can be told in `capes`
      // „Przekuwanie”: the extras of what is worn (a Hammer Client before 3.0.5 knows nothing of them)
      const forge = before305 ? null : reforge.wornBy(mc, [...(cape ? [['cape', cape]] : []), ...(look ? wornOf(look) : [])]);
      if (cape) capes[uuid] = alike ?? (design || picture ? DESIGN_FALLBACK : cape);
      if ((before26 && (design || picture || (alike && !MOVING_BEFORE_26.has(cape)))) || (before303 && SINCE_303.has(cape)) || (before305 && SINCE_305.has(cape))) {
        // an older Hammer Client cannot draw it: the still look-alike, so the player still has a cape there
        looks[uuid] = { cape: capes[uuid], ...look };
        continue;
      }
      if (special || look || forge) looks[uuid] = { ...(cape && { cape }), ...(design && { capeDesign: before305 ? capecode.forOlder(design) : design }), ...look, ...(forge && { forge }) };
    }
    return send(res, 200, Object.keys(looks).length ? { capes, looks } : { capes });
  }

  if (route === 'accounts') {
    const asked = String(url.searchParams.get('names') ?? '').split(',').map((n) => n.trim()).filter(Boolean);
    if (asked.length > MAX_UUIDS) return fail(res, 400, `Najwyżej ${MAX_UUIDS} nicków w jednym zapytaniu.`);
    return send(res, 200, { accounts: launcherSession.accountsByName(asked, { days: ACCOUNT_DAYS, always: plusHolders() }) }, { 'cache-control': 'no-store' });
  }

  if (route === 'presence') {
    const body = await jsonBody(req, PRESENCE_LIMIT);
    const asked = Array.isArray(body.uuids) ? body.uuids.filter((u) => typeof u === 'string') : [];
    if (asked.length > MAX_UUIDS) return fail(res, 400, `Najwyżej ${MAX_UUIDS} kont w jednym zapytaniu.`);
    // Only real (online-mode) accounts play on Hammer Launcher: their ids are version 4.
    const me = body.me == null ? null : plus.normalizeUuid(body.me);
    // „I am playing” counts only from Hammer Client itself (it names itself in the User-Agent)
    const itself = /^HammerClient\/\d/.test(String(req.headers['user-agent'] ?? ''));
    const who = itself && req.headers[community.SESSION_HEADER] ? launcherSession.verify(req.headers[community.SESSION_HEADER]) : null;
    if (me && me[12] === '4' && itself) {
      // with the player's own launcher session (Hammer Client 2.7.2+) it counts whatever the address – see announce
      announce(me, ip(req), { proven: who?.mc === me });
      if (who?.mc === me) hideBadge(me, false);
    } else if (who && body.hidden === true) {
      present.delete(who.mc);
      hideBadge(who.mc, true);
    }
    const players = {};
    const holders = asked.length ? plusHolders() : null;
    for (const uuid of asked) {
      const mc = plus.normalizeUuid(uuid);
      const badge = mc ? badgeOf(mc, { holders, plusOf }) : null;
      if (badge) players[uuid] = badge;
    }
    return send(res, 200, { players }, { 'cache-control': 'no-store' });
  }

  if (route === 'playing') {
    if (limited(req, 'launcher-playing', 20)) return fail(res, 429, SLOW_DOWN);
    // only Hammer Launcher reports games (it names itself and its version in the User-Agent)
    if (!launcherVersion(req.headers['user-agent'])) return fail(res, 400, 'Nieprawidłowe zgłoszenie gry.');
    const body = await jsonBody(req, PRESENCE_LIMIT);
    if (!reportPlaying(body.session, body.playing !== false, ip(req))) return fail(res, 400, 'Nieprawidłowe zgłoszenie gry.');
    return send(res, 200, { ok: true }, { 'cache-control': 'no-store' });
  }

  // A free cape without Hammer+: the account's own Minecraft sign-in proves whose cape it is.
  const minecraftToken = String(req.headers['x-minecraft-token'] ?? '').trim();

  // „Zaproś znajomego”: the launcher signed in with this Minecraft account (src/web/referrals.js).
  if (route === 'welcome') {
    if (limited(req, 'launcher-welcome', 10)) return fail(res, 429, SLOW_DOWN);
    if (!minecraftToken || minecraftToken.length > 4096) return fail(res, 400, 'Brakuje logowania Minecraft (nagłówek X-Minecraft-Token).');
    const account = await minecraftProfile(minecraftToken);
    // the installer's file name (or just its download key) the launcher found – a friend's sign-in counts from any network
    const download = String(req.headers['x-hammer-download'] ?? '').trim().slice(0, 200);
    // the Discord app running beside the launcher (2.0.2 on) – a referred friend counts without „Potwierdź”
    const discord = String(req.headers['x-discord-user'] ?? '').trim();
    const who = /^\d{15,22}$/.test(discord) ? discord : null;
    if (who) Promise.resolve().then(() => plusSeen?.(account.mc, who)).catch(() => null); // … and the 💎 Hammer+ role knows whose it is
    return send(res, 200, await welcome(account, ip(req), download || null, who), { 'cache-control': 'no-store' });
  }
  if (route === 'cape' && minecraftToken && !req.headers.authorization) {
    if (limited(req, 'launcher-write', 30)) return fail(res, 429, SLOW_DOWN);
    if (minecraftToken.length > 4096) return fail(res, 400, 'Nieprawidłowe logowanie Minecraft.');
    const body = await jsonBody(req, CAPE_LIMIT);
    const cape = capeBody(body.cape);
    const look = cosmeticsBody(body.cosmetics);
    const design = designBody(cape, body.design);
    // The free capes – and whatever this account holds: bought in the Sklep (a designed cape: „Kreator peleryny”) or on a code.
    const needsCode = (cape !== null && !FREE_CAPES.includes(cape)) || wearsCosmetics(look);
    const mc = needsCode ? await minecraftAccount(minecraftToken) : null;
    const capeUntil = cape !== null && !FREE_CAPES.includes(cape) ? codes.capeUntil(mc, cape) : null;
    if (cape !== null && !FREE_CAPES.includes(cape) && capeUntil === null) return fail(res, 403, codes.isItemCape(cape) ? 'Tę pelerynę dostaje się kodem – wpisz go na stronie Szafa → „Mam kod”.' : refusalOf(['cape', cape], false));
    const lookUntil = wearsCosmetics(look) ? lookThroughCodes(mc, look) : null;
    if (wearsCosmetics(look) && lookUntil === null) return fail(res, 403, refusalOf(notWearable(mc, look, false), false));
    const owner = mc ?? (await minecraftAccount(minecraftToken));
    const saved = capeUntil !== null ? store.setCape(owner, cape, expOf(capeUntil), { item: true, design }) : store.setCape(owner, cape, 0, { free: true });
    const worn = look && (lookUntil !== null ? store.setCosmetics(owner, look, expOf(lookUntil), { item: true }) : store.setCosmetics(owner, null, 0));
    return send(res, 200, { cape: saved, ...(design && { design }), ...(look && { cosmetics: worn }) });
  }

  // „Mam kod” on the Skórka page: items on a code (src/web/codes.js) – the account's own Minecraft sign-in says whose.
  if (route === 'items' || route === 'items/redeem') {
    if (!minecraftToken || minecraftToken.length > 4096) return fail(res, 401, 'Zaloguj się kontem Minecraft w launcherze, żeby wpisać kod.');
    if (route === 'items/redeem' && limited(req, 'launcher-redeem', 10)) return fail(res, 429, 'Za dużo prób – odczekaj minutę i spróbuj ponownie.');
    const body = route === 'items/redeem' ? await jsonBody(req, CAPE_LIMIT) : null;
    if (body && hudcodes.looksLike(body.code)) return fail(res, 409, 'To kod układu HUD – wklej go w grze: Edytor HUD → „Kod”.');
    if (body && forgecodes.looksLike(body.code)) return fail(res, 409, 'To kod projektu z Kuźni – wklej go w Sklep → Przekuwanie → „Projekty”.');
    const elsewhere = body?.from === 'shop' ? notForShop(body.code) : null;
    if (elsewhere) return fail(res, elsewhere[0], elsewhere[1]);
    const who = await minecraftProfile(minecraftToken);
    // A gift code first (młotki, Hammer+, looks and items in one code – src/web/giftcodes.js), else an item on a code.
    const gift = body ? await giftcodes.redeem(body.code, who, { grantPlus: giftPlus }) : null;
    if (gift && (gift.fresh || gift.first)) Promise.resolve(giftUsed(giftcodes.usedLine(gift.gift, gift.use, gift.result))).catch(() => null);
    // a thing this launcher does not have yet (a title in launcher 2.0.5): said before anything is taken
    const wanted = body && !gift ? codes.itemByCode(body.code) : null;
    // (a limited edition that is over says so instead – a newer launcher would not bring it back)
    const newer = wanted && codes.lateFor(wanted) ? null : shop.needsLauncher(wanted, launcherVersion(req.headers['user-agent']));
    if (newer) return fail(res, 409, `„${wanted.name}” działa od Hammer Launchera ${newer} – zaktualizuj launcher i wpisz ten kod jeszcze raz. Kod nie został zużyty.`);
    const result = body && !gift ? codes.redeem(body.code, who, { plus: plusOf(who.mc) }) : null;
    // „Rozdania” that are for whoever comes until a day (src/web/drops.js) – and what could not be given the last time
    await drops.onPlayer(who, { grantPlus: giftPlus, plusOf }).catch((err) => console.warn('[rozdania]', err.message));
    // (a launcher that has no pictures of a season's things – and its Hammer Client no models – is not told of them)
    const version = launcherVersion(req.headers['user-agent']);
    const old = Boolean(version) && shop.olderThan(version, seasonThings.LAUNCHER);
    const items = codes.ownedBy(who.mc).filter(({ item }) => !(old && item.season)).map(({ item, owner }) => codes.publicItem(item, owner));
    const waiting = seasons.waitingFor(who.mc, { plus: Boolean(plusOf(who.mc)) });
    const giftItem = gift?.result.things.find((t) => t.item)?.item ?? null; // what older launchers show
    return send(
      res,
      200,
      // plusSet: what an active Hammer+ gives for free now (the launcher writes it into the game's file with `plus`)
      {
        ...(gift && { gift: gift.result, already: gift.result.already, ...(giftItem && { item: giftItem }) }),
        ...(result && { item: codes.publicItem(result.item, result.owner), already: result.already }),
        items,
        unlocked: codes.unlocked(who.mc, Date.now(), { season: !old }),
        plusSet: shop.plusUnlocked(),
        plusPercent: plusset.percent(),
        titles: titles.progress(who.mc), // how far the account is with the titles to earn
        ...(waiting && { season: waiting }), // the rewards of the season that wait for a click
        ...(plusTaken(who.mc) && { plusTaken: plusTaken(who.mc) }), // when the owner took Hammer+ from it: the launcher asks about the code it holds
        gifts: giftsFor(who.mc, launcherVersion(req.headers['user-agent'])), // what the owner gave („Prezent dla Ciebie!” – the launcher shows each once)
      },
      { 'cache-control': 'no-store' },
    );
  }

  // The launcher asks for a longer code of its account (a renewal or a referral reward was issued since) – see plusRefresh.
  // A launcher without a code asks for its account's Hammer+ (another computer, the same account) – see accountPlus.
  if (route === 'plus' && method === 'GET' && minecraftToken && !req.headers.authorization) return accountPlus(req, res, minecraftToken, { send, fail, limited, freshCode });
  if (route === 'plus' && method === 'GET') return plusRefresh(req, res, { send, fail, limited, freshCode });
  // The code the launcher holds (or just removed) – the 💎 Hammer+ role on Discord follows it.
  if (route === 'plus' || route === 'plus/holder') return plusHolder(req, res, method, { send, fail, limited, hold: plusHold, release: plusRelease });

  // Everything below belongs to one Hammer+ account.
  const who = account(req, res);

  if (method === 'GET') {
    const stored = store.cloudOf(who.mc);
    if (!stored) return fail(res, 404, 'Nie masz jeszcze nic zapisanego w chmurze.');
    return send(res, 200, { updatedAt: stored.updatedAt, data: stored.data });
  }

  if (limited(req, 'launcher-write', 30)) return fail(res, 429, SLOW_DOWN);

  if (route === 'cape') {
    const body = await jsonBody(req, CAPE_LIMIT);
    const cape = capeBody(body.cape);
    const design = designBody(cape, body.design);
    const look = withoutLentTitle(who.mc, cosmeticsBody(body.cosmetics), launcherVersion(req.headers['user-agent'])); // checked before anything is stored
    // An item cape (a picture on a code) is not part of Hammer+: only who holds it, for as long as they hold it.
    const itemUntil = codes.isItemCape(cape) ? codes.capeUntil(who.mc, cape) : null;
    if (codes.isItemCape(cape) && itemUntil === null) return fail(res, 403, 'Tę pelerynę dostaje się kodem – wpisz go na stronie Szafa → „Mam kod”.');
    // Hammer+ lends its set (src/web/plusset.js): any other cape or cosmetic only who holds it – bought, a code, a prize.
    const ownUntil = cape !== null && !codes.isItemCape(cape) && !plusCape(cape) ? codes.capeUntil(who.mc, cape) : null;
    if (cape !== null && !codes.isItemCape(cape) && !plusCape(cape) && ownUntil === null) return fail(res, 403, refusalOf(['cape', cape], true));
    const missing = notWearable(who.mc, look, true);
    if (missing) return fail(res, 403, refusalOf(missing, true));
    // (what is the account's for good stays with it, also once Hammer+ ends)
    const forGood = cape !== null && !FREE_CAPES.includes(cape) && codes.capeUntil(who.mc, cape) === 0 ? 0 : null;
    const heldUntil = itemUntil ?? ownUntil ?? forGood;
    const saved = heldUntil !== null ? store.setCape(who.mc, cape, expOf(heldUntil), { item: true, design }) : store.setCape(who.mc, cape, who.exp, { free: FREE_CAPES.includes(cape), design });
    // a look held whole through codes stays with them, also once Hammer+ ends; any other one goes with Hammer+
    const lookUntil = wearsCosmetics(look) ? lookThroughCodes(who.mc, look) : null;
    const worn = look && (lookUntil !== null ? store.setCosmetics(who.mc, look, expOf(lookUntil), { item: true }) : store.setCosmetics(who.mc, look, who.exp));
    return send(res, 200, { cape: saved, ...(design && { design }), ...(look && { cosmetics: worn }) });
  }

  const body = await jsonBody(req, CLOUD_LIMIT);
  if (!isObject(body.data)) return fail(res, 400, 'Brakuje pola „data” – to musi być obiekt JSON z danymi launchera.');
  if (tooDeep(body.data)) return fail(res, 400, 'Dane są zbyt głęboko zagnieżdżone.');
  const base = body.baseUpdatedAt ?? null;
  if (base !== null && !(typeof base === 'number' && Number.isFinite(base) && base >= 0)) return fail(res, 400, 'Pole „baseUpdatedAt” musi być liczbą – czasem w milisekundach.');
  const stored = store.cloudOf(who.mc);
  if (base !== null && stored && base < stored.updatedAt) {
    return send(res, 409, { error: 'W chmurze jest już nowsza wersja Twoich danych – najpierw je pobierz.', updatedAt: stored.updatedAt, data: stored.data });
  }
  return send(res, 200, { updatedAt: store.saveCloud(who.mc, body.data).updatedAt });
}

// ───────────── /join – "open this server in Hammer Launcher" ─────────────
const esc = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** A query parameter as one line of plain text (control and text-direction characters out, cut to max). */
const param = (url, name, max) => (url.searchParams.get(name) ?? '').replace(/[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

const LOADER_NAMES = { fabric: 'Fabric', quilt: 'Quilt', forge: 'Forge', neoforge: 'NeoForge', vanilla: 'Vanilla' };
const MC_VERSION = /^\d{1,2}\.\d{1,3}(?:\.\d{1,3})?$/;

// The look of the store page (web/public/index.html): dark, light orange, the hammer logo.
const JOIN_STYLE = [
  '*{box-sizing:border-box;margin:0;padding:0}',
  ':root{--bg:#0e0b09;--line:#ffffff10;--muted:#9d9086;color-scheme:dark}',
  'body{background:var(--bg) radial-gradient(60rem 30rem at 50% -10%,#fa9c5222,#0000 70%) no-repeat;color:#fcf5f0;-webkit-font-smoothing:antialiased;font:14px Inter,Segoe UI,Arial,sans-serif;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:24px 16px}',
  '.card{background:#1a1410;border:1px solid #e8ba9237;border-radius:15px;width:min(460px,100%);padding:36px 30px 28px;text-align:center;box-shadow:0 30px 100px #000b}',
  '.logo{display:inline-flex;align-items:center;font-size:24px;font-weight:900;letter-spacing:-1.2px;line-height:1;color:inherit;text-decoration:none}',
  '.logo i{width:1.15em;height:1.15em;margin-right:.3em;background:url(/assets/hammershop-mark.svg) center/contain no-repeat;filter:drop-shadow(0 0 10px #ff8a2b55)}',
  '.logo b{font-weight:900;color:#ffa94d}',
  // Hammer Launcher's own site (BOT_PROFILE=launcher): the launcher's voxel hammer instead of the shop's hammer.
  '.logo.h i{width:1.3em;height:1.3em;background-image:url(/assets/launcher-mark.png);filter:drop-shadow(0 0 10px #ff9a3c44)}',
  '.eyebrow{margin-top:26px;letter-spacing:2px;color:#d2b69f;font-size:10px;font-weight:500}',
  'h1{margin-top:10px;font-size:24px;line-height:1.25;font-weight:700;letter-spacing:-.4px;overflow-wrap:anywhere}',
  'h1 span{color:#ffa94d}',
  '.address{margin-top:12px}',
  'code{display:inline-block;max-width:100%;overflow-wrap:anywhere;padding:7px 12px;border:1px solid var(--line);border-radius:7px;background:#ffffff08;color:#f6be94;font:13px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}',
  '.chips{margin-top:12px;display:flex;flex-wrap:wrap;justify-content:center;gap:6px}',
  '.chips span{padding:4px 10px;border:1px solid var(--line);border-radius:999px;color:#d2b69f;font-size:11px}',
  '.status{margin-top:22px;color:var(--muted);font-size:12px;min-height:1.5em}',
  '.button{margin-top:12px;display:inline-flex;align-items:center;justify-content:center;width:100%;min-height:46px;padding:10px 22px;border-radius:5px;font-size:13px;font-weight:600;text-decoration:none;transition:transform .15s,box-shadow .15s}',
  '.primary{color:#fff;background:linear-gradient(110deg,#ec944f,#c87b3f);border:1px solid #eeb48670;box-shadow:inset 0 1px #ffdaba22,0 6px 27px #ce87501d}',
  '.primary:hover{background:linear-gradient(110deg,#f6a565,#d98c4f);transform:translateY(-1px);box-shadow:0 7px 27px #e3a26e2f}',
  'a:focus-visible{outline:2px solid #ffa94d;outline-offset:3px}',
  '.note{margin:14px auto 0;max-width:34em;color:var(--muted);font-size:13px;line-height:1.55}',
  '.hint{margin-top:18px;color:var(--muted);font-size:12px}',
  '.hint a{color:#f6be94;text-decoration:underline;text-underline-offset:3px}',
  '@media (prefers-reduced-motion:reduce){.button{transition:none}}',
].join('');

// Nothing from the address ends up in this script – it reads the link from the button.
const JOIN_SCRIPT =
  '(function(){var a=document.getElementById("open"),s=document.getElementById("status");if(!a)return;' +
  'setTimeout(function(){window.location.href=a.getAttribute("href")},300);' +
  'setTimeout(function(){if(s)s.textContent="Launcher się nie otworzył? Kliknij przycisk poniżej."},3000)})();';

const sha256 = (text) => `'sha256-${crypto.createHash('sha256').update(text, 'utf8').digest('base64')}'`;
/** Only this page's own style and script run, whatever a link puts in the address. */
/** The style carries the stamps of the pictures it names (src/web/stamp.js), so its hash is taken from the stamped text. */
const joinStyle = () => stampAssets(JOIN_STYLE);
const joinCsp = () => `default-src 'none'; img-src 'self'; style-src ${sha256(joinStyle())}; script-src ${sha256(JOIN_SCRIPT)}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;

/** The page's HTML for this address – everything taken from the query is escaped. */
function joinHtml(url) {
  const link = `hammer://join${url.search}`;
  const name = param(url, 'name', 60);
  const address = param(url, 'server', 100);
  const mc = param(url, 'mc', 12);
  const loader = LOADER_NAMES[param(url, 'loader', 12).toLowerCase()];
  const chips = [MC_VERSION.test(mc) && `Minecraft ${mc}`, loader].filter(Boolean);
  // A world a friend opened with „Graj ze znajomymi” (e4mc) is not a server: it is there while the friend plays.
  const world = /\.e4mc\.link$/i.test(address.replace(/:\d+$/, ''));
  const what = world ? 'świata' : 'serwera';
  const heading = name ? `Dołącz do ${what} <span>${esc(name)}</span>` : address ? `Dołącz do ${what}` : 'Otwórz Hammer Launcher';
  const own = profile.launcher; // Hammer Launcher's own site: its name and its voxel-hammer mark, no shop
  const title = name || address ? `Dołącz do ${what} ${name || address} – Hammer Launcher` : own ? 'Hammer Launcher' : 'Hammer Launcher – HammerShop';
  return (
    '<!doctype html>\n<html lang="pl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="robots" content="noindex"><meta name="theme-color" content="#0e0b09"><meta name="color-scheme" content="dark">' +
    // The launcher's tab icon: hand-drawn pixel art at 16 and 32 px (sharp in a browser tab), the 256 px icon for the rest.
    `<title>${esc(title)}</title>${stampAssets(own ? '<link rel="icon" href="/assets/launcher/favicon-32.png" sizes="32x32"><link rel="icon" href="/assets/launcher/favicon-16.png" sizes="16x16"><link rel="icon" href="/assets/launcher-icon.png" sizes="256x256">' : '<link rel="icon" href="/assets/hammershop-icon.png">')}<style>${joinStyle()}</style></head>` +
    '<body><main class="card">' +
    (own ? '<a class="logo h" href="/" aria-label="Hammer Launcher – strona główna"><i aria-hidden="true"></i>Hammer<b>Launcher</b></a>' : '<a class="logo" href="/" aria-label="HammerShop – strona główna"><i aria-hidden="true"></i>Hammer<b>Shop</b></a>') +
    '<p class="eyebrow">HAMMER LAUNCHER</p>' +
    `<h1>${heading}</h1>` +
    (address ? `<p class="address"><code>${esc(address)}</code></p>` : '') +
    (chips.length ? `<p class="chips">${chips.map((c) => `<span>${esc(c)}</span>`).join('')}</p>` : '') +
    (world ? '<p class="note">Świat działa, dopóki znajomy ma otwartą grę. Potrzebna jest ta sama wersja Minecrafta – a w świecie z modami te same mody (launcher przygotuje instancję).</p>' : '') +
    '<p class="status" id="status" role="status">Otwieramy Hammer Launcher…</p>' +
    `<a class="button primary" id="open" href="${esc(link)}">Otwórz w Hammer Launcherze</a>` +
    (own ? '<p class="hint">Nie masz launchera? <a href="/">Pobierz go za darmo</a></p>' : '<p class="hint">Nie masz launchera? <a href="/">Przejdź na stronę HammerShop</a></p>') +
    `</main><script>${JOIN_SCRIPT}</script></body></html>\n`
  );
}

/** GET /join – h: { send } (adds the website's security headers). */
function join(req, res, url, { send }) {
  return send(res, 200, joinHtml(url), { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': joinCsp() });
}

module.exports = { api, join, joinHtml, feed, launcherVersion, onlineNow, onlinePeople, namedPeople, setProfileFetch, CAPES, FREE_CAPES, MOVING_CAPES, COSMETICS, EMOTES, FREE_EMOTES, EMOTE_MS, EMOTE_GAP_MS, DUO_EMOTES, FREE_DUO_EMOTES, CREW_EMOTES, FREE_CREW_EMOTES, CREW_WAIT_MS, CREW_MOST, DUO_INVITE_MS, DUO_GAP_MS, DUO_LEAD_MS, REACTIONS, REACT_MS, REACT_GAP_MS, CLOUD_LIMIT, MAX_UUIDS, PRESENCE_MS, PREFIX };
