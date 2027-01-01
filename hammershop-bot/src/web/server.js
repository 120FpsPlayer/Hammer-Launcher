'use strict';

/**
 * The store website, served by the bot (src/features/website.js starts it). The page (web/public/index.html) talks
 * to this API under /api/shop/:
 *
 *   GET  store            products (the bot's shop), what's switched on, the Discord invite, the currency
 *   GET  session          the signed-in Discord user (signing in is all it takes to buy – there is no access fee)
 *   GET  auth/start       → Discord sign-in;  auth/callback  ← back from Discord (sets the session cookie; the bot adds
 *                         the user to the HammerShop server with the Member role – onLogin)
 *   POST logout
 *   POST checkout         { kind: 'products', requestId, items: [{ id, quantity }] } → { url } (Stripe Checkout)
 *   POST verify           { sessionId } – after Stripe sends the buyer back: is it paid?
 *   GET  orders           the user's website orders (newest first)
 *   POST stripe/webhook   Stripe → paid / expired (signature checked)
 *   GET  image/:id        a product's own picture
 *   GET  contact          the Kontakt page: { email, topics, mail }      POST contact  { name, email, topic, message }
 *                         – no sign-in needed (src/web/contact.js)
 *
 * Prices always come from the bot's catalog – never from the browser. A paid order is handed to the bot
 * (onPaid): an order ticket opens on Discord and the product is delivered like any other paid order. The order then
 * carries its ticket (number + link) and whether it was delivered – the page's receipt and My orders show them.
 *
 * Hammer Launcher has its own corner here: /api/launcher/* (featured servers, news, Hammer+ cloud sync and capes) and
 * the /join page – see src/web/launcher.js. Its pages (src/web/pages.js, the sources in web/pages/) are the whole site
 * on Hammer Launcher's own site and live under /launcher on HammerShop's: the download button (GET /download → the
 * installer in /updates/, which is also where the launcher's own updater looks – see src/web/releases.js), the news,
 * and Hammer+ bought by card:
 *
 *   GET  plus             { ready, plans [{ id, name, days, price }], currency } – the price list from the admin panel
 *   POST checkout         { kind: 'plus', plan, nick, requestId, promo? } → { url } – the nick is checked at Mojang first;
 *                         once paid, the bot issues the code for that Minecraft account (onPaid) and the order shows it
 *   POST plus/promo       { code, plan } → { code, label, discount, total, creator?, note? } – a promo / creator code's
 *                         new price for the window (src/web/codes.js); checkout charges the same. A code may give
 *                         each plan its own percent: label, discount and total are the chosen plan's
 *
 * Młotki 🔨 – the currency of the launcher's „Sklep” (src/web/shop.js) – are bought from the launcher itself: its
 * session says which Minecraft account, so nobody signs in on the site (POST /api/launcher/shop/checkout →
 * checkoutHammers; the order's kind is 'hammers' and its userId 'mc:<account>'). Stripe sends the buyer back to /mlotki:
 *
 *   GET  hammers          { ready, packs [{ id, hammers, price, text, bonus }], currency, daily, plusPercent } – the price list
 *   POST hammers/verify   { sessionId } → { paid, status, kind, hammers, nick, what?, monthly? } – a launcher order (a pack, Hammer+, an offer); Stripe's session id is the proof; no sign-in
 *
 * Downloading the launcher from the website needs a Discord sign-in, like buying Hammer+: /download without a session
 * goes through Discord and back to the start page with ?download=1, where the page starts the download itself (the
 * sign-in never ends on a file – the browser would stay on Discord's page). Where sign-in is not set up, /download
 * just downloads.
 * /updates/* – the launcher's own updater – never asks for anything. „Zaproś znajomego” (/r/<code>, GET referrals,
 * POST referrals/claim, POST referrals/confirm, the launcher's POST welcome) is in src/web/referrals.js.
 *
 * The admin panel is /admin (web/public/admin.html) with its API under /api/admin/ – see src/web/admin.js. The partners'
 * logos it uploads (Hammer Launcher's site) are served from /partnerzy/logo/<name> (src/lib/partnerLogo.js).
 *
 * GET /api/status (Hammer Launcher's site): „Status usług” – are Microsoft's sign-in, Mojang's downloads, Modrinth and
 * Fabric working, with 7 days of history; the /status page draws it (src/web/status.js).
 */

const http = require('node:http');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { env } = require('../env');
const store = require('./store');
const stripe = require('./stripe');
const discord = require('./discord');
const launcher = require('./launcher');
const community = require('./community');
const admin = require('./admin');
const agentPanel = require('./agentpanel');
const activity = require('./activity'); // „Dziennik zmian” – the panel and Hammer AI refresh each other
const premiere = require('./premiere');
const releases = require('./releases');
const referrals = require('./referrals');
const contact = require('./contact');
const pages = require('./pages');
const profiles = require('./profiles');
const contests = require('./contests');
const polls = require('./polls');
const serviceStatus = require('./status');
const codes = require('./codes'); // „Kody” – promo / creator codes and items on a code
const shop = require('./shop'); // „Sklep” – młotki 🔨: the wallets, the packs, what was bought
const seasons = require('./seasons'); // „Sezon” – money paid gives some XP in it
const boostPayLib = require('./boostpay'); // Hammer Boost: access bought in the app (hammer-boost/)
const offerPayLib = require('./offerpay'); // Hammer+ and the owner's offers / subscriptions bought in the launcher
const consent = require('./consent'); // „Chcę dostać zakup od razu…” – the box before every payment of a digital product
const plusLib = require('../lib/plus');
const profile = require('../lib/profile');
const config = require('../lib/config');
const mail = require('../lib/mail');
const partnerLogo = require('../lib/partnerLogo');

const PUBLIC = path.join(__dirname, '..', '..', 'web', 'public');
const { stampAssets, unstamp, ASSET_REF } = require('./stamp');
const STRIPE_MIN = 50; // Stripe's smallest charge in EUR cents
const MAX_QTY = 10;
const web = () => env.web;
const secure = () => web().publicUrl.startsWith('https://');
const authReady = () => Boolean(discord.clientId() && web().clientSecret && web().publicUrl);
const paymentsReady = () => Boolean(env.stripeKey && web().publicUrl);
const webhookReady = () => Boolean(web().stripeWebhookSecret);
/** Stripe's test key (sk_test_…, rk_test_…): the payment page takes only test cards – nobody pays for real. */
const paymentsTest = () => /^[sr]k_test_/.test(env.stripeKey);
const plusOnSale = () => plusLib.ready() && paymentsReady() && authReady() && store.plusPlans().length > 0;

// ───────────── Products ─────────────
/** Set by createWebServer: { catalog, info, onPaid, receipt, onLogin, isMember, currency, featured, level, announce, log, plus, featuredAdmin, announcements }. */
/** The bot's own "the user did something wrong" errors (lib/utils.js UserError) – their text is written for Discord. */
const isUserError = (err) => err?.constructor?.name === 'UserError';
const plainMessage = (err) => String(err.message).replace(/\*\*|__|`/g, '');
const notConnected = async () => {
  throw Object.assign(new Error('Bot nie jest jeszcze połączony z Discordem – spróbuj ponownie za chwilę.'), { status: 503 });
};
let hooks = {
  catalog: () => [], info: () => ({}), onPaid: async () => null, receipt: async () => null, onLogin: async () => null, isMember: () => null, currency: () => 'eur', featured: () => [],
  // The admin panel and Hammer+ sales (src/features/website.js fills these in):
  level: async () => null, // (userId) → 'owner' | 'admin' | null
  announce: async () => null, // ({ kind, title, body, url, image, tag, version }) → { url } – posted on Discord
  log: async () => null, // (text) → the bot's log channel
  plus: { lookup: notConnected, grant: notConnected, recent: () => [], inspect: () => ({ valid: false, message: 'Bot nie jest połączony.' }), active: () => 0 },
  featuredAdmin: { list: () => [], bump: () => null, add: notConnected, remove: notConnected },
  // (user, nick) → { code, nick, until, days } | { hammers, nick, days } – the referral balance as a code (młotki on an
  // account with Hammer+ forever); reward(referrerId, friendId, { mc, name }) – a friend's launcher sign-in counted: +1
  // day of Hammer+ for the referrer, 20 młotki with Hammer+ forever (src/features/referrals.js onLauncherSignIn);
  // forever(userId) – that Discord account has Hammer+ forever on a Minecraft account (the page then speaks of młotki).
  referrals: { claim: notConnected, reward: async () => null, forever: () => false },
  contact: async () => null, // (message) → a card for the team on Discord (src/features/website.js contactCard)
  // The panel's „Ogłoszenia” tab: cards on #📢 ogłoszenia (src/features/website.js panelAnnouncements).
  announcements: { info: () => ({ channel: null, role: null, members: null, brand: null, bot: null, kinds: [] }), bannerFile: () => null, post: notConnected, remove: notConnected },
  // The panel's „Partnerstwa” tab and the „Partnerzy” page (src/features/website.js panelPartners → src/features/partners.js).
  partners: { info: () => null, list: () => [], publicList: () => [], add: notConnected, update: notConnected, row: (p) => p, announce: notConnected, remove: notConnected, dropLogo: () => null },
  // 🎬 Creator codes (src/features/website.js panelCreators → src/features/creatorCodes.js): search(query) → members
  // for the panel's picker, resolve(nick | id) → { id, name, onServer } | { error }, details(promo, change) and
  // purchase(promo, order) → a DM to the creator, true when it was delivered.
  creators: { search: async () => [], resolve: async (value) => (/^\d{17,20}$/.test(String(value ?? '').trim()) ? { id: String(value).trim(), name: null, onServer: false } : { error: 'Bot nie jest połączony z Discordem – wklej ID konta twórcy.' }), details: async () => false, purchase: async () => false },
  // „Powiadomienia” from Hammer AI (src/features/website.js panelPings → src/features/pingsdm.js): the notification
  // list by DM to a role, a card with the „Wybierz powiadomienia” button on a channel.
  pings: { roles: async () => [], channels: () => [], findRole: () => null, findChannel: () => null, preview: async () => null, status: () => null, start: notConnected, stop: notConnected, post: notConnected },
  // The panel's „Połączenia” card (src/features/website.js panelDiscord → src/features/serverhealth.js): status() – the
  // bot on its server and what the server is missing; syncEmojis(by) – the sync of /zbuduj tylko:emojis.
  discord: { status: () => ({ connected: false, name: null, members: null, built: false, busy: false, emojis: null, missing: { roles: [], categories: [], channels: [] }, commands: {} }), syncEmojis: notConnected },
  // „Giveawaye na Discordzie” for the panel and Hammer AI (src/features/website.js panelGiveaways → src/features/giveaways.js)
  giveaways: { info: async () => ({ connected: false, giveaways: [], channels: [], roles: [], canHammers: false, maxHammers: 0, standard: null }), find: () => null, findChannel: () => null, findRole: () => null, start: notConnected, edit: notConnected, end: notConnected, reroll: notConnected },
  // Player profiles and the screenshot contest (src/features/profiles.js): changed(discordIds) – links changed, the 💎
  // Hammer+ role follows; prize({ mc, name, days, discordId, contest, place }) → { codeId, codeDays, from, exp, dm }.
  profiles: { changed: async () => null, prize: notConnected, gift: async () => false },
  // /admin → „Media” (src/features/website.js panelMedia → src/features/media.js): the creators of the 🎬 Media programme
  // and their films waiting for the team.
  media: { overview: async () => ({ connected: false, creators: [], pending: [], recent: [], platforms: [], waiting: null }), search: async () => [], save: notConnected, remove: notConnected, decide: notConnected },
};
const products = () => hooks.catalog();
const publicProduct = (p) => ({ id: p.id, name: p.name, category: p.category, description: p.description, price: p.price, art: p.art, image: p.image ?? null, eta: p.eta ?? null, instant: Boolean(p.instant), published: true });

// ───────────── HTTP helpers ─────────────
const HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

function send(res, status, body, headers = {}) {
  const json = typeof body !== 'string' && !Buffer.isBuffer(body);
  res.writeHead(status, { ...HEADERS, ...(json && { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }), ...headers });
  res.end(json ? JSON.stringify(body) : body);
}
const fail = (res, status, error) => send(res, status, { error });
const redirect = (res, to, cookies = []) => send(res, 302, '', { location: to, 'set-cookie': cookies, 'cache-control': 'no-store' });
/** An address that has moved for good (/wyglad → /funkcje#wyglad): 301, so search engines let go of the old one. Browsers do not keep it. */
const movedTo = (res, to) => send(res, 301, '', { location: to, 'cache-control': 'no-store' });

function cookies(req) {
  return Object.fromEntries(
    String(req.headers.cookie ?? '')
      .split(';')
      .map((c) => c.trim().split('='))
      .filter(([k, v]) => k && v !== undefined)
      .map(([k, ...v]) => {
        // One broken cookie of some other page on this domain ("x=100%") must not break every request.
        try {
          return [k, decodeURIComponent(v.join('='))];
        } catch {
          return null;
        }
      })
      .filter(Boolean),
  );
}
const cookie = (name, value, maxAge) => `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure() ? '; Secure' : ''}`;

function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error('Za duże zapytanie.'), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function jsonBody(req) {
  if (!String(req.headers['content-type'] ?? '').includes('application/json')) throw Object.assign(new Error('Wyślij dane w formacie JSON.'), { status: 415 });
  const raw = await readBody(req);
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    throw Object.assign(new Error('Nieprawidłowy JSON.'), { status: 400 });
  }
}

/** POSTs from other sites are refused (the session cookie is SameSite=Lax too). */
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  const allowed = [web().publicUrl, `http://${req.headers.host}`, `https://${req.headers.host}`].filter(Boolean);
  return allowed.includes(origin);
}

/** A change made in the admin panel must come from the panel: the browser's Origin header is required and must be this site. */
function originOk(req) {
  const origin = req.headers.origin;
  return Boolean(origin) && [web().publicUrl, `http://${req.headers.host}`, `https://${req.headers.host}`].filter(Boolean).includes(origin);
}

/**
 * Who may say who the visitor is: Cloudflare (its published ranges – cloudflare.com/ips) and this machine's own network
 * (127.x, 10.x, 172.16–31.x, 192.168.x, the hosting's container network, a Caddy / nginx on the same server). Anybody
 * else talks to the server's port directly – past Cloudflare – and could put any address into CF-Connecting-IP to dodge
 * every limit; for them the connection's own address counts.
 */
const PROXIES = new net.BlockList();
for (const range of ['173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '127.0.0.0/8', '100.64.0.0/10', '169.254.0.0/16']) PROXIES.addSubnet(range.split('/')[0], Number(range.split('/')[1]), 'ipv4');
for (const range of ['2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32', '::1/128', 'fc00::/7', 'fe80::/10']) PROXIES.addSubnet(range.split('/')[0], Number(range.split('/')[1]), 'ipv6');
// TRUSTED_PROXIES in .env: the hosting's own proxy when it connects from a public address (an address or a range
// with /bits, several separated by commas) – without it every visitor behind that proxy counts as one for the limits.
for (const entry of web().trustedProxies ?? []) {
  const [address, bits] = entry.split('/');
  const family = net.isIP(address);
  if (!family) {
    console.warn(`[web] TRUSTED_PROXIES: „${entry}” nie jest adresem IP ani zakresem (np. 203.0.113.7 albo 203.0.113.0/24) – pomijam.`);
    continue;
  }
  try {
    PROXIES.addSubnet(address, bits === undefined ? (family === 6 ? 128 : 32) : Number(bits), family === 6 ? 'ipv6' : 'ipv4');
  } catch {
    console.warn(`[web] TRUSTED_PROXIES: „${entry}” ma zły zakres – pomijam.`);
  }
}
/** "::ffff:1.2.3.4" (an IPv4 connection on a dual-stack socket) → "1.2.3.4". */
const plainIp = (address) => String(address ?? '').replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '');
const fromProxy = (address) => {
  const family = net.isIP(address);
  return family !== 0 && PROXIES.check(address, family === 6 ? 'ipv6' : 'ipv4');
};
let bypassSaid = false;
const bypass = { peer: null, count: 0 }; // requests with Cloudflare's header from an address that is not Cloudflare's
/** The address most of those came from, once there are many: the hosting's own proxy the site does not know yet (the panel says so). */
const unknownProxy = () => (bypass.count >= 50 ? bypass.peer : null);

/**
 * Who is asking – for the per-address limits and counters. Behind Cloudflare it says so itself (CF-Connecting-IP).
 * Otherwise the last X-Forwarded-For entry is the one the own proxy (Caddy, nginx) added: the first one is whatever the
 * client wrote there, so it could dodge every limit with a made-up address. Both only when the connection comes from
 * Cloudflare or this machine's own network (PROXIES).
 */
const clientIp = (req) => {
  const peer = plainIp(req.socket?.remoteAddress);
  const cf = String(req.headers['cf-connecting-ip'] ?? '').trim();
  if (peer && !fromProxy(peer)) {
    if (cf) {
      if (bypass.peer !== peer) Object.assign(bypass, { peer, count: 0 });
      bypass.count += 1;
    }
    if (cf && !bypassSaid) {
      bypassSaid = true;
      console.warn(`[web] Zapytanie z nagłówkiem CF-Connecting-IP przyszło spoza Cloudflare (${peer}) – ktoś łączy się z portem strony z pominięciem Cloudflare. Limity liczę wtedy po adresie połączenia. Jeśli ${peer} to serwer pośredniczący Twojego hostingu (wszyscy odwiedzający przychodzą przez niego), dopisz w .env: TRUSTED_PROXIES=${peer}`);
    }
    return peer;
  }
  if (cf && cf.length <= 64) return cf;
  const hops = String(req.headers['x-forwarded-for'] ?? '')
    .split(',')
    .map((h) => h.trim())
    .filter(Boolean);
  return hops.at(-1) || peer || '?';
};

// Simple per-IP limits: { key → { times: [timestamps], windowMs } }
const hits = new Map();
let hitsSwept = Date.now();
function limited(req, bucket, max, windowMs = 60_000) {
  const ip = clientIp(req);
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const times = (hits.get(key)?.times ?? []).filter((t) => now - t < windowMs);
  // A refused request is not counted: many players share one address (a mobile network, a school) – counting what was
  // refused too kept the whole address out for as long as they kept asking, instead of only what was over the limit.
  const over = times.length >= max;
  if (!over) times.push(now);
  hits.set(key, { times, windowMs });
  // Addresses whose window has passed are forgotten once a minute – and at once when there are a great many. Never
  // everyone's counters at one go: that would lift every limit at the busiest moment.
  if (now - hitsSwept > 60_000 || hits.size > 100_000) {
    hitsSwept = now;
    for (const [k, hit] of hits) if (now - hit.times.at(-1) > hit.windowMs) hits.delete(k);
    for (const k of hits.keys()) {
      if (hits.size <= 80_000) break;
      hits.delete(k); // still too many (an attack from very many addresses): the ones that came first go
    }
  }
  return over;
}

/** A file → the answer. A download the visitor broke off closes the file (it would stay open until the restart). */
function sendFile(res, file, options) {
  const stream = fs.createReadStream(file, options);
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  return stream.pipe(res);
}

const userOf = (req) => store.sessionUser(cookies(req).hs_sid);
const sessionJson = (user) => ({
  user: user ? { id: user.id, name: user.name, username: user.username, avatar: user.avatar ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128` : null } : null,
  access: Boolean(user), // signed in = can buy
  member: user ? hooks.isMember(user.id) : null, // on the HammerShop Discord (null = unknown)
});

// ───────────── Orders ─────────────
function orderJson(order) {
  const paid = order.status === 'paid';
  return {
    id: order.id,
    kind: order.kind,
    items: order.items.map((i) => ({ id: i.id, name: i.name, price: i.price, quantity: i.quantity })),
    amount: order.amount,
    currency: order.currency,
    status: order.status,
    created: order.created,
    stripe_id: order.stripe_id,
    delivery: paid ? order.delivery ?? null : null,
    ticketNumber: paid ? order.ticketNumber ?? null : null,
    ticketUrl: paid ? order.ticketUrl ?? null : null,
    delivered: paid && Boolean(order.delivered),
    waiting: paid && Boolean(order.waitingForMember && !order.handedOver),
    receipt: paid ? receiptJson(order) : null,
    ...(order.kind === 'plus' && { plus: plusJson(order) }),
    ...(order.kind === 'hammers' && { hammers: { amount: order.hammers?.amount ?? 0, nick: order.hammers?.nick ?? '' } }),
  };
}

/**
 * The buyer's confirmation e-mail as the thank-you screen tells it: where it went (masked – the page is the buyer's
 * own, but a screenshot of it is not) and whether it left. dm: the code also reached their Discord DMs (Hammer+).
 */
function receiptJson(order) {
  const b = order.mails?.buyer;
  const state = b?.state === 'sent' ? 'sent' : b?.state === 'pending' ? 'sending' : b ? 'not-sent' : null;
  return { email: state === 'sent' || state === 'sending' ? mail.mask(b.to ?? order.email) : null, state, dm: typeof order.dm === 'boolean' ? order.dm : null };
}

/**
 * A Hammer+ order: whose it is, how long it runs and – once paid – the code. The code itself is never stored: it is
 * signed again from what the order holds (the same account, the same end date), so the database has nothing in it
 * that works as a code. expired: its time is over – such a code opens nothing any more, so it is not signed again and
 * the launcher's page leaves the order out of „Twoje kody” (many short plans would otherwise pile up there).
 */
function plusJson(order, now = Date.now()) {
  const p = order.plus ?? {};
  const expired = order.status === 'paid' && Boolean(p.exp) && p.exp * 1000 <= now; // exp 0 = forever
  let code = null;
  if (order.status === 'paid' && p.grantedAt && plusLib.ready() && !expired) {
    try {
      code = plusLib.issue({ mc: p.mc, days: p.grantDays ?? p.days, now: p.grantedAt, id: p.codeId ?? null }); // the code from the DM
    } catch {
      code = null;
    }
  }
  // Not on the Discord server: the invite to it, where the 💎 Hammer+ role comes on joining.
  const member = order.status === 'paid' ? hooks.isMember?.(order.userId) : null;
  const invite = member === false ? hooks.info?.()?.invite ?? null : null;
  const plan = String(order.items?.[0]?.name ?? 'Hammer+').replace(` – ${p.nick}`, ''); // "Hammer+ na 30 dni – Steve" → the plan
  return { nick: p.nick ?? null, days: p.days ?? null, plan, until: p.exp == null ? null : p.exp * 1000, expired, code, member: member ?? null, invite };
}

/** The address the buyer typed on Stripe's page (customer_details.email; customer_email when the session was made with one). */
const sessionEmail = (session) => [session?.customer_details?.email, session?.customer_email].map((v) => String(v ?? '').trim()).find((v) => mail.isAddress(v)) ?? null;

/**
 * Where the buyer's confirmation goes. A session object without the address (a webhook sent with a trimmed payload)
 * is read once more from Stripe – the buyer's e-mail depends on it. fresh: the session was just read from Stripe.
 */
async function buyerEmail(order, session, fresh) {
  const found = sessionEmail(session);
  if (found || fresh || order.email || !session.id || !paymentsReady()) return found ?? order.email ?? null;
  const full = await stripe.getCheckout(session.id).catch((err) => {
    console.warn(`[web] ${order.id}: adres e-mail kupującego ze Stripe:`, err.message);
    return null;
  });
  return sessionEmail(full);
}

/**
 * Waits for `work` at most `ms`: a visitor's answer never hangs on Discord (a member being added, roles, a DM, a log
 * message – all of them queue up behind Discord's rate limits when many people come at once). The work itself goes on.
 * → its result, or undefined when it took longer
 */
function atMost(work, ms) {
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(resolve, ms);
    timer.unref?.();
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}
const LOGIN_WAIT_MS = 2500;
const PAID_WAIT_MS = 6000;

/**
 * What the website does by itself (a payment that came in, a creator's reward): the same line for the team's log channel
 * on Discord and for the shared „Dziennik zmian”, where it reads „Bot” – so the Pulpit and Hammer AI show it too.
 */
const botLog = (text, opts) => (activity.record(text, { source: 'bot' }), hooks.log(text, opts));
/**
 * A paid order in the „Dziennik zmian” only: the bot's own card for the log channel (src/features/website.js – the nick,
 * the code, the role) is sent once the order is handed over, so nothing goes to Discord from here.
 */
function journalPaid(paid) {
  if (paid.kind === 'offer' || paid.kind === 'boost') return; // src/web/offerpay.js / boostpay.js write the line once it is handed out
  const sum = codes.money(paid.amount, paid.currency);
  const plan = store.plusPlans().find((x) => x.id === paid.plus?.plan)?.name;
  const text =
    paid.kind === 'hammers'
      ? `🔨 Paczka **${paid.hammers?.amount ?? '?'} młotków** kupiona w launcherze za ${sum} (konto \`${paid.hammers?.nick ?? '?'}\`)`
      : paid.kind === 'plus'
        ? `💎 Hammer+ kupiony ${fromLauncher(paid) ? 'w launcherze' : 'na stronie'}${plan ? ` – **${plan}**` : ''} za ${sum} (konto \`${paid.plus?.nick ?? '?'}\`)`
        : `🛒 Opłacone zamówienie ze strony \`${paid.id}\` – ${sum}`;
  activity.record(text, { source: 'bot' });
}

/** Money paid for a Minecraft account – Hammer+, an offer, a pack of młotki, a month of a subscription: XP in the season that runs. */
function paidXp(account, grosze) {
  if (!profile.launcher || !account?.mc || !(grosze > 0)) return;
  try {
    const until = hooks.plus.until?.(account.mc) ?? null;
    seasons.bought({ mc: account.mc, name: account.nick }, { grosze }, { plus: until === 0 || until * 1000 > Date.now() });
  } catch (err) {
    console.warn('[web] XP sezonu za zakup:', err.message); // (what was paid for is never held up by it)
  }
}

/** Bought in the launcher's Sklep: the buyer is the Minecraft account ('mc:<uuid>'), not a Discord account. */
const fromLauncher = (order) => String(order?.userId ?? '').startsWith('mc:');
/** Who paid, for the team's log lines: the Minecraft account for the launcher's orders, the Discord mention otherwise. */
function buyerText(order) {
  if (order.kind === 'boost') return 'kogoś w Hammer Boost';
  const nick = order.kind === 'hammers' ? order.hammers?.nick : order.kind === 'offer' ? order.offer?.nick : order.plus?.nick;
  return fromLauncher(order) ? `konto \`${nick ?? '?'}\`` : `<@${order.userId}>`;
}
/** What was bought, for the creator code's log line. */
function boughtText(order) {
  if (order.kind === 'hammers') return `zakup paczki ${order.hammers?.amount ?? '?'} młotków`;
  if (order.kind === 'offer') return `${order.offer?.monthly ? 'subskrypcja' : 'zakup oferty'} ${order.offer?.name ?? '?'}`;
  const plan = store.plusPlans().find((x) => x.id === order.plus?.plan)?.name;
  return `zakup Hammer+${plan ? ` (${plan})` : ''}${fromLauncher(order) ? ' w launcherze' : ''}`;
}

/**
 * Stripe says paid (verify or webhook) → the order is paid once; the team is told once. The order keeps the buyer's
 * e-mail address from the session (order.email) – their confirmation with the code goes there (src/features/website.js).
 */
async function settle(order, session, { fresh = false } = {}) {
  if (!order || !session) return order;
  if (session.payment_status === 'paid') {
    // Paid in the buyer's own currency (Stripe's Adaptive Pricing): the session then carries what it was in ours.
    const conv = session.currency_conversion;
    const amountOk =
      (session.amount_total === order.amount && String(session.currency).toLowerCase() === order.currency) ||
      Boolean(conv && conv.amount_total === order.amount && String(conv.source_currency).toLowerCase() === order.currency);
    if (!amountOk) {
      console.warn(`[web] ${order.id}: kwota w Stripe ${session.amount_total} ${session.currency} ≠ zamówienie ${order.amount} ${order.currency} – nie oznaczono jako opłacone`);
      // The buyer's money is with Stripe and they get nothing from the site: the team has to hear about it (once).
      if (order.note !== 'amount mismatch') {
        const money = (amount, currency) => `${(Number(amount) / 100).toFixed(2)} ${String(currency).toUpperCase()}`;
        Promise.resolve()
          .then(() => botLog(`⚠️ **Płatność do sprawdzenia** – zamówienie \`${order.id}\` (${order.kind === 'hammers' ? `młotki dla konta \`${order.hammers?.nick ?? '?'}\`` : buyerText(order)}): Stripe pobrał **${money(session.amount_total, session.currency)}**, a zamówienie było na **${money(order.amount, order.currency)}**. Strona nie oznaczyła go jako opłacone i nic nie wydała. Sprawdź płatność w panelu Stripe (\`${session.id ?? order.stripe_id}\`) i wydaj zamówienie ręcznie albo zwróć pieniądze. Najczęstsza przyczyna: włączone „Adaptive Pricing” (płatność w walucie kupującego) – wyłącz je w Stripe: Settings → Payments → Adaptive Pricing.`))
          .catch(() => null);
      }
      return store.updateOrder(order.id, { status: 'failed', note: 'amount mismatch' });
    }
    const email = order.status === 'paid' && order.email ? order.email : await buyerEmail(order, session, fresh);
    const { order: paid, first } = store.markPaid(order.id, { payment_intent: session.payment_intent ?? null, email });
    if (!first && email && !paid.email) {
      // Paid already through the other path, which had no address: the buyer's confirmation goes out now.
      store.updateOrder(paid.id, { email });
      await Promise.resolve(hooks.receipt(paid)).catch(() => null);
    }
    if (first) {
      console.log(`[web] zamówienie ${paid.id} opłacone – ${paid.kind} – ${(paid.amount / 100).toFixed(2)} ${paid.currency}`);
      journalPaid(paid);
      // A pack of młotki: in the wallet at once – needs nothing from Discord (the bot's part is the log line and the e-mails).
      if (paid.kind === 'hammers') shop.creditOrder(paid);
      // An offer: handed out at once too (młotki, things, Hammer+ as a code the launcher picks up); a subscription is
      // written down and its first month credited (src/web/offerpay.js – once per invoice).
      // (a subscription: with each of its paid months – src/web/offerpay.js)
      if (!paid.offer?.monthly) paidXp(paid.kind === 'hammers' ? paid.hammers : paid.kind === 'offer' ? paid.offer : paid.plus, paid.amount);
      if (paid.kind === 'offer') await offerPay.afterPaid(paid, session).catch((err) => console.warn(`[web] oferta ${paid.id}:`, err.message));
      if (paid.kind === 'boost') await boostPay.afterPaid(paid, session).catch((err) => console.warn(`[web] Hammer Boost ${paid.id}:`, err.message));
      if (paid.promo) {
        const used = codes.recordUse(paid);
        // A creator code: the creator's młotki go into their wallet at once (needs nothing from Discord), they hear
        // about the purchase by DM (never who bought), and the log line says it all.
        if (used?.kind === 'creator') {
          const reward = shop.rewardCreator(used, paid);
          Promise.resolve()
            .then(async () => {
              const told = used.creator?.discordId ? await hooks.creators.purchase(used, paid, reward).catch(() => false) : null;
              const who = `${used.creator?.name ?? '?'}${used.creator?.discordId ? ` <@${used.creator.discordId}>` : ''}`;
              const what = boughtText(paid);
              const buyer = buyerText(paid);
              const count = `to już ${used.uses.length}. zakup${used.maxUses ? ` z ${used.maxUses}` : ''}`;
              const got = reward ? ` · 🔨 twórca dostał **${reward.amount}** młotków (konto \`${reward.nick || '?'}\`)` : used.reward && !used.creator?.mc ? ' · ⚠️ nagroda nie poszła – kod nie ma konta Minecraft twórcy' : '';
              const dm = told === true ? ' · 📩 twórca dostał wiadomość' : told === false ? ' · ⚠️ wiadomość do twórcy nie doszła (zamknięte DM?)' : '';
              await botLog(`🎬 Kod twórcy **${used.code}** (${who}) – ${what} za ${codes.money(paid.amount, paid.currency)} przez ${buyer} · ${count}${got}${dm}`, { coin: true });
            })
            .catch(() => null);
        }
      }
      // The code of a Hammer+ order is ready before the bot's first Discord call; the role, the DM and the log line may take longer.
      const handed = Promise.resolve().then(() => hooks.onPaid(paid, store._state().users[paid.userId])).catch((err) => console.warn(`[web] przekazanie ${paid.id} do bota:`, err.message));
      await atMost(handed, hooks.waits?.paid ?? PAID_WAIT_MS);
    }
    return paid;
  }
  if (session.status === 'expired' && order.status === 'pending') return store.updateOrder(order.id, { status: 'expired' });
  return order;
}

/**
 * One code – one payment page of a buyer: before a new page is opened with a code, the buyer's own unpaid pages that hold
 * the same code are closed at Stripe (they came back and started again). One that was paid meanwhile is settled, so the
 * code counts as used; one that cannot be closed now (being paid, being opened, Stripe does not answer) goes on holding
 * the code, and codes.quote({ buying }) refuses the second page.
 */
const OPENING_MS = 60_000; // an order without a payment page after this long never got one (Stripe is asked for 15 s at most)
async function freeCode(userId, codeRaw, now = Date.now()) {
  const code = codes.normalize(codeRaw);
  if (!code || !codes.isLimited(codes.findPromo(code))) return; // a code without any limit may stand on several pages at once
  for (const { orderId } of codes.heldBy(code, now).filter((h) => h.userId === userId)) {
    const order = store.getOrder(orderId);
    if (!order.stripe_id) {
      if (now - order.created * 1000 > OPENING_MS) store.updateOrder(orderId, { status: 'failed', note: 'payment page never opened' });
      continue;
    }
    // (refused: it is not open any more – paid, or its hour is over; reading it back says which)
    const session = await stripe.expireCheckout(order.stripe_id).catch(() => stripe.getCheckout(order.stripe_id).catch(() => null));
    if (session) await settle(store.getOrder(orderId), session, { fresh: true });
  }
}

async function checkout(req, res, user) {
  if (!paymentsReady()) return fail(res, 503, 'Płatności nie są jeszcze uruchomione. Nic nie zostało pobrane.');
  if (limited(req, 'checkout', 10)) return fail(res, 429, 'Zbyt wiele prób – odczekaj minutę i spróbuj ponownie.');
  const body = await jsonBody(req);
  if (body.kind === 'access') return fail(res, 409, 'Wystarczy zalogować się przez Discord – nie ma opłaty za dostęp.');
  if (body.kind !== 'products' && body.kind !== 'plus') return fail(res, 400, 'Nieznany rodzaj zamówienia.');
  // Hammer+ is a digital product delivered at once: the window's box „Chcę dostać zakup od razu…” must be ticked
  // (src/web/consent.js) – checked here, before anything is opened at Stripe.
  if (body.kind === 'plus' && body.consent !== true) return fail(res, 400, consent.REFUSED);
  const kind = 'products';
  const requestId = String(body.requestId ?? '').slice(0, 100) || crypto.randomUUID();

  // The same click twice (double click, back button) → the same payment page.
  const again = store.orderByRequest(user.id, requestId);
  if (again?.status === 'pending' && again.url) return send(res, 200, { url: again.url, order: again.id });
  if (body.kind === 'plus') return checkoutPlus(res, user, body, requestId);

  const list = products();
  const wanted = new Map();
  for (const it of Array.isArray(body.items) ? body.items.slice(0, 50) : []) {
    const qty = Number(it?.quantity);
    if (!Number.isInteger(qty) || qty < 1) continue;
    wanted.set(String(it.id), Math.min(MAX_QTY, (wanted.get(String(it.id)) ?? 0) + qty));
  }
  const items = [];
  for (const [id, quantity] of wanted) {
    const p = list.find((x) => x.id === id);
    if (!p) return fail(res, 400, 'Coś z Twojego koszyka nie jest już dostępne. Usuń to i spróbuj ponownie.');
    items.push({ id: p.id, name: p.name, price: p.price, quantity: Math.min(MAX_QTY, quantity), productId: p.productId ?? null, variant: p.variant ?? null, eta: p.eta ?? null });
  }
  if (!items.length) return fail(res, 400, 'Twój koszyk jest pusty.');
  const lines = items.map((i) => ({ name: i.name, amount: i.price, quantity: i.quantity, description: i.eta ? `${i.eta} · na Discordzie` : 'Dostawa na Discordzie' }));
  const amount = items.reduce((s, i) => s + i.price * i.quantity, 0);
  if (amount < STRIPE_MIN) return fail(res, 400, 'Kwota jest niższa niż najmniejsza płatność kartą (0.50 €).');

  const currency = hooks.currency();
  const order = store.createOrder({ userId: user.id, kind, items, amount, currency, requestId });
  try {
    const session = await stripe.createCheckout({ order, user, lines, currency, idempotencyKey: `hs-${order.id}` });
    store.updateOrder(order.id, { stripe_id: session.id, url: session.url });
    return send(res, 200, { url: session.url, order: order.id });
  } catch (err) {
    store.updateOrder(order.id, { status: 'failed', note: err.message });
    console.warn(`[web] płatność ${order.id}:`, err.message);
    return fail(res, 502, err.status === 401 ? `Płatności nie są jeszcze poprawnie skonfigurowane – skontaktuj się z ${config.brand.name}.` : 'Nie udało się otworzyć strony płatności. Spróbuj ponownie.');
  }
}

/** Hammer+ for one Minecraft account: the plan's price from the admin panel, the nick checked at Mojang before anyone pays. */
async function checkoutPlus(res, user, body, requestId) {
  if (!plusOnSale()) return fail(res, 503, 'Hammer+ nie jest jeszcze w sprzedaży na stronie. Nic nie zostało pobrane.');
  const plan = store.plusPlans().find((p) => p.id === String(body.plan ?? ''));
  if (!plan) return fail(res, 400, 'Nie ma już takiego planu Hammer+ – odśwież stronę i wybierz ponownie.');
  let account;
  try {
    account = await hooks.plus.lookup(String(body.nick ?? ''));
  } catch (err) {
    if (!isUserError(err) && !err.status) throw err;
    return fail(res, err.status ?? 400, plainMessage(err));
  }
  // Hammer+ forever already: another plan would add nothing – nobody pays for that.
  if (hooks.plus.until?.(account.mc) === 0) return fail(res, 409, `Konto ${account.nick} ma już Hammer+ na zawsze – nie musisz go kupować ponownie. Nic nie zostało pobrane.`);
  const currency = hooks.currency();
  // A promo / creator code: checked again here (the window's price is only a preview) – the same rules as plus/promo.
  let promo = null;
  if (String(body.promo ?? '').trim()) {
    await freeCode(user.id, body.promo);
    const q = codes.quote(body.promo, plan, user.id, { currency, mc: account.mc, buying: true });
    if (q.error) return fail(res, 409, `${q.error} Nic nie zostało pobrane.`);
    promo = { code: q.code, discount: q.discount, kind: q.promo.kind, label: q.label, ...(q.creator && { creator: q.creator }) };
  }
  const amount = plan.price - (promo?.discount ?? 0);
  // What Stripe's page shows above and under the price – config.launcher.json → checkout (plusName, plusDescription), with
  // {plan} (the plan's name from the admin panel), {nick}, {time} („30 dni” / „na zawsze”) and {days}.
  const fill = (template, fallback) => {
    const time = plan.days ? `${plan.days} dni` : 'na zawsze';
    const text = String(template ?? '').replace(/\{(plan|nick|time|days)\}/g, (_, k) => ({ plan: plan.name, nick: account.nick, time, days: String(plan.days ?? '') })[k]).replace(/\s+/g, ' ').trim();
    return text || fallback;
  };
  const name = fill(config.checkout?.plusName, `${plan.name} – ${account.nick}`).slice(0, 200);
  const description = fill(config.checkout?.plusDescription, '').slice(0, 500);
  const items = [{ id: `plus:${plan.id}`, name, price: amount, quantity: 1, productId: null, variant: null, eta: 'Kod od razu po płatności' }];
  const order = store.createOrder({ userId: user.id, kind: 'plus', items, amount, currency, requestId, plus: { plan: plan.id, days: plan.days, mc: account.mc, nick: account.nick }, promo, consentAt: Date.now() });
  const promoLine = promo ? `Kod ${promo.code}: ${promo.label} (cena bez kodu ${codes.money(plan.price, currency)})` : '';
  try {
    const session = await stripe.createCheckout({
      order, user, currency, idempotencyKey: `hs-${order.id}`, returnPath: pages.pathOf('hammer-plus'),
      lines: [{ name, amount, quantity: 1, ...((description || promoLine) && { description: [promoLine, description].filter(Boolean).join(' · ').slice(0, 500) }) }],
      // The line under Stripe's Pay button: the digital note (no refunds, regulamin §8), then config.launcher.json →
      // checkout.plusMessage (Stripe takes up to 1200 characters).
      message: consent.withNote(config.checkout?.plusMessage),
    });
    store.updateOrder(order.id, { stripe_id: session.id, url: session.url });
    return send(res, 200, { url: session.url, order: order.id });
  } catch (err) {
    store.updateOrder(order.id, { status: 'failed', note: err.message });
    console.warn(`[web] płatność ${order.id}:`, err.message);
    return fail(res, 502, err.status === 401 ? `Płatności nie są jeszcze poprawnie skonfigurowane – skontaktuj się z ${config.brand.name}.` : 'Nie udało się otworzyć strony płatności. Spróbuj ponownie.');
  }
}

/**
 * A pack of młotki for the account signed in to the launcher (src/web/launcher.js → shop/checkout): who = { mc, name }
 * from the launcher's session. → { url, order } – problems are thrown with a status and a Polish sentence.
 */
async function checkoutHammers(who, body = {}) {
  const userId = `mc:${who.mc}`;
  const requestId = String(body.requestId ?? '').slice(0, 100) || crypto.randomUUID();
  // The same click twice → the same payment page.
  const again = store.orderByRequest(userId, requestId);
  if (again?.status === 'pending' && again.url) return { url: again.url, order: again.id };
  const currency = hooks.currency();
  // A promo / creator code typed in the launcher: checked again here – the same rules as shop/promo.
  await freeCode(userId, body.promo);
  const { pack, hammers, promo, amount } = shop.packOrder(body.pack, who, { promoCode: body.promo, currency });
  const name = `${pack.hammers} młotków – ${hammers.nick}`;
  const items = [{ id: `hammers:${pack.id}`, name, price: amount, quantity: 1, productId: null, variant: null, eta: 'Od razu po płatności' }];
  // consentAt: the launcher's box (src/web/launcher.js checks it; a launcher older than 2.0.1 has none – no consentAt)
  const order = store.createOrder({ userId, kind: 'hammers', items, amount, currency, requestId, hammers, promo, consentAt: body.consentAt });
  const promoLine = promo ? `Kod ${promo.code}: ${promo.label} (cena bez kodu ${codes.money(pack.price, currency)}) · ` : '';
  try {
    const session = await stripe.createCheckout({
      order, user: { id: userId }, currency, idempotencyKey: `hs-${order.id}`, returnPath: pages.pathOf('mlotki'),
      lines: [{ name, amount, quantity: 1, description: `${promoLine}Młotki do Sklepu w Hammer Launcherze dla konta ${hammers.nick} – na koncie od razu po płatności.`.slice(0, 500) }],
      message: consent.withNote('Młotki trafią na Twoje konto w Hammer Launcherze od razu po płatności.'),
    });
    store.updateOrder(order.id, { stripe_id: session.id, url: session.url });
    return { url: session.url, order: order.id };
  } catch (err) {
    store.updateOrder(order.id, { status: 'failed', note: err.message });
    console.warn(`[web] płatność ${order.id}:`, err.message);
    throw Object.assign(new Error(err.status === 401 ? `Płatności nie są jeszcze poprawnie skonfigurowane – skontaktuj się z ${config.brand.name}.` : 'Nie udało się otworzyć strony płatności. Spróbuj ponownie.'), { status: 409 }); // (not a 5xx: src/web/offerpay.js payFailed)
  }
}

/**
 * The launcher asks after a payment page was opened: the account's open orders of the last hour (packs, Hammer+,
 * offers) are checked at Stripe, and its running subscriptions are read back (a month paid meanwhile is credited).
 */
async function recheckHammers(mc, now = Date.now()) {
  if (!paymentsReady()) return 0;
  // (the newest first – orders opened within the same second too: reversed before the stable sort)
  const open = store.ordersOf(`mc:${mc}`).filter((o) => LAUNCHER_KINDS.includes(o.kind) && o.status === 'pending' && o.stripe_id && now - o.created * 1000 <= 3600_000).reverse().sort((a, b) => b.created - a.created).slice(0, 3);
  let paid = 0;
  for (const order of open) {
    const session = await stripe.getCheckout(order.stripe_id).catch(() => null);
    if (session && (await settle(store.getOrder(order.id), session, { fresh: true }))?.status === 'paid') paid += 1;
  }
  return paid + (await offerPay.checkAccount(mc, now).catch(() => 0));
}
const LAUNCHER_KINDS = ['hammers', 'plus', 'offer'];

/** Back from Stripe on /mlotki: is this payment through? The session id (only the buyer's browser has it) is the proof. */
async function verifyHammers(req, res) {
  if (limited(req, 'verify', 30)) return fail(res, 429, 'Zbyt wiele prób – odczekaj minutę i spróbuj ponownie.');
  const { sessionId } = await jsonBody(req);
  const order = typeof sessionId === 'string' && sessionId ? store.orderByStripe(sessionId.slice(0, 200)) : null;
  // (the launcher's orders only: a pack, Hammer+ or an offer bought in its Sklep – the page says what came)
  if (!order || !fromLauncher(order) || !LAUNCHER_KINDS.includes(order.kind)) return fail(res, 404, 'Nie znaleziono tej płatności.');
  const answer = (o) =>
    send(res, 200, {
      paid: o.status === 'paid', status: o.status, hammers: o.hammers?.amount ?? 0, nick: o.hammers?.nick ?? o.plus?.nick ?? o.offer?.nick ?? '',
      // (a pack keeps the answer it always had; Hammer+ and offers say what they are)
      ...(o.kind !== 'hammers' && { kind: o.kind, what: o.kind === 'offer' ? o.offer?.name ?? '' : store.plusPlans().find((x) => x.id === o.plus?.plan)?.name ?? 'Hammer+', monthly: Boolean(o.offer?.monthly) }),
    });
  if (order.status === 'paid') return answer(order);
  if (!paymentsReady()) return fail(res, 503, 'Płatności są teraz niedostępne.');
  const session = await stripe.getCheckout(order.stripe_id).catch((err) => {
    console.warn(`[web] sprawdzanie ${order.id}:`, err.message);
    return null;
  });
  if (!session) return fail(res, 502, 'Brak połączenia ze Stripe. Spróbuj ponownie za chwilę.');
  return answer(await settle(order, session, { fresh: true }));
}

/** What the launcher's shop needs from the website's payments (src/web/launcher.js – shopRoute). */
const offerPay = offerPayLib.create({
  currency: () => hooks.currency(),
  paymentsReady,
  // Hammer+ in the launcher needs no Discord sign-in (the buyer is the Minecraft account signed in there).
  plansOnSale: () => plusLib.ready() && paymentsReady() && store.plusPlans().length > 0,
  settle: (order, session, opts) => settle(order, session, opts),
  freeCode: (userId, code) => freeCode(userId, code),
  plus: () => hooks.plus,
  log: (text, opts) => botLog(text, opts),
  paidXp,
  returnPath: () => pages.pathOf('mlotki'),
});
/** Hammer Boost (src/web/boostpay.js): the same Stripe account, the access itself in src/web/boost.js. */
const boostPay = boostPayLib.create({
  currency: () => hooks.currency(),
  paymentsReady,
  settle: (order, session, opts) => settle(order, session, opts),
  log: (text) => botLog(text),
  returnPath: () => pages.pathOf('boost'),
});
const shopPay = {
  ready: () => paymentsReady(),
  currency: () => hooks.currency(),
  // { pack } a pack of młotki · { plan } Hammer+ · { offer } an offer (one payment or a monthly subscription)
  checkout: (who, body) => (body?.plan || body?.offer ? offerPay.checkout(who, body) : checkoutHammers(who, body)),
  // `all`: the code field of the launcher's pay window („Masz kod?” in 2.0.1) (packs, plans and offers; not a promo code → 404 { redeem: true });
  // without it the packs only, as older launchers ask
  promo: (who, code, body = {}) => (body.all ? offerPay.promo(who, code) : shop.promoFor(code, who, { currency: hooks.currency() })),
  check: (mc) => recheckHammers(mc),
  bought: (who, bought) => hooks.shopBought?.(who, bought), // (bought.to: a present for a friend – src/web/friendgifts.js)
  extra: (who) => offerPay.extra(who),
  subscription: (who, body) => offerPay.subscription(who, body),
};

/** The Hammer+ window's „Kod promocyjny”: the new price for one plan, with that plan's own percent (the same rules checkout uses). */
async function plusPromo(req, res, user) {
  if (limited(req, 'promo', 20)) return fail(res, 429, 'Zbyt wiele prób – odczekaj minutę i spróbuj ponownie.');
  const body = await jsonBody(req);
  const plan = store.plusPlans().find((p) => p.id === String(body.plan ?? ''));
  if (!plan) return fail(res, 400, 'Nie ma już takiego planu Hammer+ – odśwież stronę i wybierz ponownie.');
  const q = codes.quote(body.code, plan, user.id, { currency: hooks.currency() });
  if (q.error) return fail(res, 409, q.error);
  return send(res, 200, { code: q.code, label: q.label, price: plan.price, discount: q.discount, total: q.total, creator: q.creator, ...(q.note && { note: q.note }) });
}

async function verify(req, res, user) {
  if (limited(req, 'verify', 30)) return fail(res, 429, 'Zbyt wiele prób – odczekaj minutę i spróbuj ponownie.');
  const { sessionId } = await jsonBody(req);
  const order = sessionId ? store.orderByStripe(String(sessionId)) : null;
  if (!order || order.userId !== user.id) return fail(res, 404, 'Nie znaleziono tej płatności na Twoim koncie.');
  if (order.status === 'paid') return send(res, 200, { paid: true, status: 'paid', order: order.id });
  if (!paymentsReady()) return fail(res, 503, 'Płatności są teraz niedostępne.');
  const session = await stripe.getCheckout(order.stripe_id).catch((err) => {
    console.warn(`[web] sprawdzanie ${order.id}:`, err.message);
    return null;
  });
  if (!session) return fail(res, 502, 'Brak połączenia ze Stripe. Spróbuj ponownie za chwilę.');
  const updated = await settle(order, session, { fresh: true });
  return send(res, 200, { paid: updated.status === 'paid', status: updated.status, order: updated.id });
}

async function webhook(req, res) {
  const raw = await readBody(req, 512 * 1024);
  let event;
  try {
    event = stripe.verifyWebhook(raw, req.headers['stripe-signature']);
  } catch (err) {
    return fail(res, 400, `Webhook: ${err.message}`);
  }
  // A subscription's month (invoice.*) or its change (customer.subscription.*) – src/web/offerpay.js. A failure answers
  // 500, so Stripe sends the notice again (each invoice is credited once whichever way it comes).
  try {
    if ((await boostPay.onEvent(event)) || (await offerPay.onEvent(event))) return send(res, 200, { received: true });
  } catch (err) {
    console.warn(`[web] webhook ${event.type}:`, err.message);
    return fail(res, 500, 'Nie udało się teraz obsłużyć powiadomienia.');
  }
  const s = event.data?.object ?? {};
  const order = (s.metadata?.order_id && store.getOrder(s.metadata.order_id)) || (s.id && store.orderByStripe(s.id));
  if (order && ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.expired'].includes(event.type)) {
    await settle(order, s);
  } else if (order && event.type === 'checkout.session.async_payment_failed' && order.status === 'pending') {
    store.updateOrder(order.id, { status: 'failed' });
  }
  return send(res, 200, { received: true });
}

/**
 * Paid orders nobody told the site about: the webhook did not come (no STRIPE_WEBHOOK_SECRET, the test-mode secret left
 * next to live keys, a proxy that stopped Stripe) and the buyer closed the tab before Stripe sent them back – a phone
 * switching to the bank's app for BLIK does that easily. Every few minutes the open payment pages are read back from
 * Stripe: a paid one is settled exactly like on the buyer's return (the code, the DM, the e-mails), an expired one is
 * marked so. A payment page lives an hour (expires_at), so an order is asked about for a little longer and then never
 * again. → how many orders became paid
 */
const RECHECK_MS = 5 * 60_000;
const RECHECK_FROM_MS = 60_000; // the buyer is most likely still on Stripe's page – their return or the webhook comes first
const RECHECK_UNTIL_MS = 3 * 3600_000;
async function recheckPending(now = Date.now()) {
  if (!paymentsReady()) return 0;
  const open = store.allOrders().filter((o) => o.status === 'pending' && o.stripe_id && now - o.created * 1000 >= RECHECK_FROM_MS && now - o.created * 1000 <= RECHECK_UNTIL_MS);
  let paid = 0;
  for (const order of open) {
    const session = await stripe.getCheckout(order.stripe_id).catch((err) => {
      console.warn(`[web] sprawdzanie ${order.id}:`, err.message);
      return null;
    });
    if (!session) continue;
    const after = await settle(store.getOrder(order.id), session, { fresh: true });
    if (after?.status === 'paid') {
      paid += 1;
      console.log(`[web] ${order.id}: płatność potwierdzona przy sprawdzaniu otwartych zamówień (bez powiadomienia ze Stripe – sprawdź webhook)`);
    }
  }
  return paid;
}

// ───────────── Discord sign-in ─────────────
/**
 * Where sign-in may send people back to (?next=<name>) – only pages of this site, by name, never an address: the
 * admin panel and the launcher's pages, each under its own id (hammer-plus, polecaj, kontakt …), so the visitor lands
 * on the page the button was on. launcher: the start page; download: the start page, which then starts the download.
 */
const NEXT = { admin: '/admin', ...(profile.launcher && { agent: '/agent' }), ...pages.signInTargets() };
/** "/polecaj#karta" + "connected=1" → "/polecaj?connected=1#karta" (and & when there is a query already). */
function withQuery(target, query) {
  const [pathAndQuery, hash] = target.split('#');
  return `${pathAndQuery}${pathAndQuery.includes('?') ? '&' : '?'}${query}${hash ? `#${hash}` : ''}`;
}

/** /profil/polacz?kod=<one-time code> – the only sign-in target with a query of its own (the code is checked, not copied). */
const CONNECT_BACK = /^\/profil\/polacz\?kod=[a-hjkmnp-z2-9]{12}$/;

function authStart(req, res, url) {
  const name = url.searchParams.get('next') ?? '';
  let next = Object.hasOwn(NEXT, name) ? NEXT[name] : null; // (not "constructor" and the like, which every object has)
  // Linking a Minecraft account (src/web/profiles.js): back to the page with the launcher's code.
  const kod = String(url.searchParams.get('kod') ?? '').toLowerCase();
  if (name === 'polacz' && next && profiles.isCode(kod)) next = `${next}?kod=${kod}`;
  if (!authReady()) return redirect(res, withQuery(next ?? '/', 'auth=unavailable'));
  const state = crypto.randomBytes(16).toString('base64url');
  return redirect(res, discord.authorizeUrl(state), [cookie('hs_oauth', state, 600), cookie('hs_next', next ?? '', next ? 600 : 0)]);
}

async function authCallback(req, res, url) {
  const asked = cookies(req).hs_next;
  const back = Object.values(NEXT).includes(asked) || (profile.launcher && CONNECT_BACK.test(String(asked ?? ''))) ? asked : '/';
  const clear = [cookie('hs_oauth', '', 0), cookie('hs_next', '', 0)];
  if (url.searchParams.get('error')) return redirect(res, withQuery(back, 'auth=cancelled'), clear);
  const state = url.searchParams.get('state');
  const expected = cookies(req).hs_oauth;
  if (!state || !expected || state.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(state), Buffer.from(expected))) {
    return redirect(res, withQuery(back, 'auth=failed'), clear);
  }
  try {
    const { me, accessToken } = await discord.userFromCode(String(url.searchParams.get('code') ?? ''));
    // „Zaproś znajomego”: a friend's link counts only at the very first sign-in on the site (src/web/referrals.js).
    const firstTime = !store.siteUserExists(me.id);
    const refCode = cookies(req)[referrals.COOKIE];
    if (refCode) clear.push(cookie(referrals.COOKIE, '', 0));
    const user = store.upsertUser(me);
    if (firstTime && refCode) referrals.onFirstSignIn(user, refCode);
    // Not on the HammerShop Discord yet → the bot adds them (Member role included). Signing in never fails because of it.
    // It goes on in the background when Discord is slow: the visitor is signed in either way.
    const joining = Promise.resolve().then(() => hooks.onLogin(user, accessToken)).catch((err) => {
      console.warn(`[web] dodawanie ${user.id} do serwera:`, err.message);
      return null;
    });
    const joined = await atMost(joining, hooks.waits?.login ?? LOGIN_WAIT_MS);
    const token = store.createSession(user.id);
    return redirect(res, withQuery(back, `connected=1${joined?.added ? '&joined=1' : ''}`), [...clear, cookie('hs_sid', token, 30 * 86_400)]);
  } catch (err) {
    console.warn('[web] logowanie:', err.message);
    // Discord itself is not answering (down, too slow, limiting us) and the visitor only wanted the installer: they get it.
    const outage = !err.status || err.status === 429 || err.status >= 500;
    if (outage && back === NEXT.download) return redirect(res, withQuery(back, 'auth=skipped'), [...clear, cookie('hs_dl', downloadPass(), DOWNLOAD_PASS_S)]);
    return redirect(res, withQuery(back, 'auth=failed'), clear);
  }
}

/** A friend's launcher sign-in counted: the referrer's reward goes on in the background (DMs, a new code) – never fails the answer. */
function rewardReferrer(referrer, friend, account) {
  return Promise.resolve()
    .then(() => hooks.referrals.reward?.(referrer, friend, account))
    .catch((err) => console.warn(`[web] nagroda za polecenie dla ${referrer}:`, err.message));
}

/** POST /api/launcher/welcome (src/web/launcher.js): a Minecraft sign-in in the launcher → { counted, ticket? } (src/web/referrals.js). */
function launcherWelcome(account, ip, download = null, discord = null) {
  const result = referrals.welcome(account, ip, Date.now(), download, discord);
  if (result.referrer) rewardReferrer(result.referrer, result.friend, account);
  return result.counted ? { counted: true } : { counted: false, ticket: result.ticket };
}

/**
 * A pass for the installer without the Discord sign-in – given only when the sign-in failed on Discord's side (above),
 * for ten minutes. Kept in memory: a restart takes them away, and the next try asks Discord again.
 */
const DOWNLOAD_PASS_S = 600;
const passes = new Map(); // pass → when it ends (ms)
function downloadPass(now = Date.now()) {
  for (const [pass, until] of passes) if (until <= now || passes.size > 5000) passes.delete(pass);
  const pass = crypto.randomBytes(18).toString('base64url');
  passes.set(pass, now + DOWNLOAD_PASS_S * 1000);
  return pass;
}
const hasDownloadPass = (req) => (passes.get(cookies(req).hs_dl) ?? 0) > Date.now();

/**
 * The download button. Signed in (or no Discord sign-in set up on this server) → the installer, counted – also for the
 * signed-in account (the referral card shows how many of your friends downloaded it). Not signed in → Discord first.
 */
/**
 * „Premiera” locked: may this request have the installer before everybody else? The team (the owner and the admins,
 * signed in on this site) – they test the real installer – and installed Hammer Launchers' own updater (it says who it
 * is in its User-Agent; before the premiere only the team has a launcher at all).
 */
async function earlyAccess(req) {
  if (/^Hammer-Launcher\//.test(String(req.headers['user-agent'] ?? ''))) return true;
  const user = userOf(req);
  return Boolean(user) && !premiere.blocks(await hooks.level(user.id));
}

async function download(req, res) {
  const release = store.currentRelease();
  if (!release) return redirect(res, `${pages.HOME}?download=none`);
  const user = userOf(req);
  const locked = store.getPremiere().locked;
  // „Premiera”: until the owner opens it, the button waits for the premiere – the team (owner, admins) still downloads.
  if (locked && premiere.blocks(user ? await hooks.level(user.id) : null)) return redirect(res, `${pages.HOME}?download=soon`);
  if (!user && authReady() && !hasDownloadPass(req)) return authStart(req, res, new URL('/?next=download', 'http://local'));
  if (req.method === 'GET' && !limited(req, 'download', 20)) {
    store.countDownload(release.version);
    if (user) {
      store.countUserDownload(user.id);
      referrals.onDownload(user, clientIp(req)); // a referred friend: their launcher sign-in from here will count
    }
  }
  // Before the premiere the team gets the plain address (never kept by Cloudflare – nobody else may have the file yet);
  // from the premiere on, the address Cloudflare may keep (src/web/releases.js)
  const target = locked ? `/updates/${encodeURIComponent(release.file)}` : releases.downloadPath(release);
  // A referred friend: their installer's name carries their download key, so their first sign-in in the launcher counts
  // by itself, from any network (src/web/referrals.js fileName)
  const { key } = referrals.fileName(user, release.file);
  return redirect(res, key ? `${target}?k=${key}` : target);
}

// ───────────── Pages and static files ─────────────
const TYPES = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.webm': 'video/webm', '.mp4': 'video/mp4', '.css': 'text/css', '.js': 'text/javascript', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8' };
/** The launcher's pages and the admin panel load nothing but their own files (and pictures over https). */
const PAGE_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' https: data: blob:; media-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
/** The admin panel – also under its file name: never the raw file, which has both sites' parts and no CSP. */
const ADMIN = ['/admin', '/admin.html'];
/** Hammer AI, the owner's page (Hammer Launcher's site only – src/web/agentpanel.js). */
const AGENT_PAGE = ['/agent', '/agent.html'];
const INDEX = path.join(PUBLIC, 'index.html'); // the shop's own page
/**
 * The admin panel's page as this site shows it. The same file serves both sites: what is between <!--shop--> …
 * <!--/shop--> is only for HammerShop's site, <!--launcher--> … <!--/launcher--> only for Hammer Launcher's own
 * (BOT_PROFILE=launcher). The launcher's pages are put together the same way in src/web/pages.js.
 */
function pageHtml(file) {
  return pages.forProfile(fs.readFileSync(path.join(PUBLIC, file), 'utf8')).replace(ASSET_REF, (url) => stampAssets(url));
}
function sendPage(req, res, status, html, extra = {}) {
  res.writeHead(status, { ...HEADERS, 'content-type': TYPES['.html'], 'cache-control': 'no-cache', 'content-security-policy': PAGE_CSP, ...extra });
  return res.end(req.method === 'HEAD' ? undefined : html);
}
/** The „Partnerzy” page's cards – the bot's list; none (the friendly empty card) when the bot cannot say. */
function partnersOnPage() {
  try {
    return hooks.partners.publicList() ?? [];
  } catch (err) {
    console.warn('[web] lista partnerów:', err.message);
    return [];
  }
}
/** The site's whole address for robots.txt and the sitemap: PUBLIC_URL, or – without one – the host this server was asked as. */
function siteOrigin(req) {
  if (web().publicUrl) return web().publicUrl;
  const host = String(req.headers.host ?? '');
  return /^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(host) ? `http://${host}` : '';
}

function serveStatic(req, res, pathname) {
  const versioned = pathname !== unstamp(pathname); // asked for under its stamp – every page names its files that way
  pathname = unstamp(pathname); // /assets/_v/<stamp>/… is the same file – the stamp only makes a changed file a new address
  if (ADMIN.includes(pathname.replace(/\/+$/, ''))) return sendPage(req, res, 200, pageHtml('admin.html'), { 'x-robots-tag': 'noindex' });
  if (profile.launcher && AGENT_PAGE.includes(pathname.replace(/\/+$/, ''))) return sendPage(req, res, 200, pageHtml('agent.html'), { 'x-robots-tag': 'noindex' });
  // Hammer Launcher's own site tells search engines which pages it has – and that the panel and the API are not for them.
  if (profile.launcher && (pathname === '/robots.txt' || pathname === '/sitemap.xml')) {
    const ext = path.extname(pathname);
    return send(res, 200, ext === '.txt' ? pages.robots(siteOrigin(req)) : pages.sitemap(siteOrigin(req)), { 'content-type': TYPES[ext], 'cache-control': 'public, max-age=3600' });
  }
  // The launcher's pages (src/web/pages.js). On its own site they are the whole site; an address that is nothing gets
  // a real 404. The addresses of the one long page it used to be lead to the page that has that part now.
  const hit = pages.resolve(pathname);
  const query = new URL(req.url, 'http://local').search;
  if (hit?.redirect) return movedTo(res, hit.redirect + query + (hit.hash ? `#${hit.hash}` : '')); // (/wyglad → /funkcje#wyglad)
  if (hit?.player) {
    // /u/<nick>: a player's public profile (src/web/profiles.js) – a plain 404 when there is none (private, not linked …)
    if (limited(req, 'profile-page', 120)) return fail(res, 429, 'Zwolnij trochę i spróbuj ponownie.');
    const shown = profiles.playerPage(hit.player, { plusUntil });
    if (!shown) return sendPage(req, res, 404, pages.render(pages.NOT_FOUND, web().publicUrl), { 'x-robots-tag': 'noindex' });
    return sendPage(req, res, 200, pages.render(shown.page, web().publicUrl, { card: shown.card }), { 'x-robots-tag': 'noindex' });
  }
  if (hit?.page?.personal) return sendPage(req, res, 200, pages.render(hit.page, web().publicUrl), { 'x-robots-tag': 'noindex' });
  if (hit && !hit.page.missing) {
    // Back from Stripe to an address made before Hammer+ had its own page (a payment page stays open for an hour).
    if (hit.page.id === 'start' && /[?&]payment=/.test(query)) return redirect(res, pages.pathOf('hammer-plus') + query);
    return sendPage(req, res, 200, pages.render(hit.page, web().publicUrl, { partners: hit.page.id === 'partnerzy' ? partnersOnPage() : [] }));
  }
  const file = pathname === '/' || pathname === '/index.html' ? INDEX : path.join(PUBLIC, path.normalize(pathname).replace(/^([/\\])+/, ''));
  // (a page is never served as a plain file: the panel and the launcher's pages are answered above)
  if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile() || (path.extname(file) === '.html' && file !== INDEX)) {
    if (hit) return sendPage(req, res, 404, pages.render(hit.page, web().publicUrl), { 'x-robots-tag': 'noindex' });
    // Unknown paths show the store (single page) – but not for missing assets.
    if (pathname.startsWith('/assets/')) return fail(res, 404, 'Nie znaleziono');
    return serveStatic(req, res, '/');
  }
  const ext = path.extname(file);
  // Pages are always fresh, pictures keep. The pages' code and styles keep too when asked for under their stamp: that
  // address changes with the file, so browsers and Cloudflare need not fetch 160 KB again on every page view. A
  // stylesheet only for an hour – it names pictures by their stamps, and one of those can change while its own text does not.
  const kept = { '.js': 'public, max-age=31536000, immutable', '.css': 'public, max-age=3600' };
  const cache = ext === '.html' || (!versioned && kept[ext]) ? 'no-cache' : (kept[ext] ?? 'public, max-age=604800, immutable');
  if (ext === '.css' || ext === '.html') {
    // A stylesheet (url(/assets/…)) or a plain page names pictures and fonts – they get their stamps like on the pages.
    res.writeHead(200, { ...HEADERS, 'content-type': TYPES[ext], 'cache-control': cache });
    return res.end(req.method === 'HEAD' ? undefined : stampAssets(fs.readFileSync(file, 'utf8')));
  }
  const head = { ...HEADERS, 'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': cache, 'accept-ranges': 'bytes' };
  // The page's short clips (.webm/.mp4): browsers ask for parts of a video (Safari only plays a video it can ask that way).
  const size = fs.statSync(file).size;
  const range = releases.parseRange(req.headers.range, size);
  if (range === false) return send(res, 416, '', { ...head, 'content-range': `bytes */${size}` });
  if (range) {
    res.writeHead(206, { ...head, 'content-range': `bytes ${range.start}-${range.end}/${size}`, 'content-length': range.end - range.start + 1 });
    if (req.method === 'HEAD') return res.end();
    return sendFile(res, file, { start: range.start, end: range.end });
  }
  res.writeHead(200, { ...head, 'content-length': size });
  if (req.method === 'HEAD') return res.end();
  sendFile(res, file);
}

// ───────────── Router ─────────────
/**
 * The site lives on PUBLIC_URL's domain only: asked under another name – the hosting's own subdomain, the bare
 * IP:port, www. – it answers with a redirect there (308 keeps the method, so a POST stays a POST). The server itself
 * (localhost), a plain-http PUBLIC_URL and WEB_ANY_HOST=1 are left alone.
 */
function elsewhere(req) {
  const pub = web().publicUrl;
  if (web().anyHost || !/^https:\/\//i.test(pub ?? '')) return null;
  let home;
  try {
    home = new URL(pub);
  } catch {
    return null;
  }
  const host = String(req.headers.host ?? '').trim().toLowerCase();
  if (!host) return null;
  const name = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.replace(/:\d+$/, '');
  if (name === home.hostname.toLowerCase() || ['localhost', '127.0.0.1', '[::1]'].includes(name)) return null;
  return `${home.origin}${String(req.url ?? '/').startsWith('/') ? req.url : '/'}`;
}

/** When an account's Hammer+ ends: unix seconds, 0 = never, null = none running (the bot's codes – src/features/hammerplus.js). */
const plusUntil = (mc) => hooks.plus?.until?.(mc) ?? null;
/** Links changed: the 💎 Hammer+ role of these Discord accounts follows – in the background, never failing the answer. */
const profileChanged = (ids) =>
  Promise.resolve()
    .then(() => hooks.profiles?.changed?.([...new Set(ids.filter(Boolean).map(String))]))
    .catch((err) => console.warn('[web] rola Hammer+ po zmianie połączeń:', err.message));

async function handle(req, res) {
  const url = new URL(req.url, 'http://local');
  const away = elsewhere(req);
  if (away) {
    res.writeHead(308, { location: away, 'cache-control': 'public, max-age=3600', 'content-type': 'text/plain; charset=utf-8' });
    return res.end(`Hammer Launcher jest pod ${away}`);
  }
  const p = url.pathname;
  // Hammer Launcher: featured servers, Hammer+ cloud sync and capes (src/web/launcher.js).
  if (p.startsWith(launcher.PREFIX)) return launcher.api(req, res, url, { send, fail, limited, featured: (asked) => hooks.featured(asked), publicUrl: () => web().publicUrl, ip: clientIp, plusOf: (mc) => Boolean(hooks.plus?.running?.(mc)), plusHolders: () => hooks.plus?.holders?.() ?? new Map(), plusTaken: (mc) => hooks.plus?.takenAt?.(mc) ?? null, plusUntil, freshCode: (mc, exp) => hooks.plus?.freshCode?.(mc, exp) ?? null, plusHold: (payload, discord) => hooks.plus?.hold?.(payload, discord) ?? 'offline', plusRelease: (payload) => hooks.plus?.release?.(payload), plusSeen: (mc, discord) => hooks.plus?.seen?.(mc, discord), welcome: launcherWelcome, shopPay, bugReport: (report, file) => hooks.bugReport?.(report, file) ?? null, galleryAdded: (picture) => hooks.galleryAdded?.(picture), chatReported: (entry) => hooks.chatReported?.(entry), profileChanged,
    // „Kod-prezent” (src/web/giftcodes.js): its Hammer+ from the bot's server, and one line for the log and the „Dziennik zmian”.
    giftPlus: (args) => (hooks.plus?.gift ? hooks.plus.gift(args) : null), giftUsed: (text) => botLog(text, { coin: true }),
    serverNamed: (text) => botLog(text) }); // „Mój serwer” got its name (src/web/serveraddress.js)
  // Hammer Boost, the app for every game (hammer-boost/): its free days, codes and payments (src/web/boostpay.js).
  if (profile.launcher && p.startsWith(boostPayLib.PREFIX)) return boostPay.api(req, res, url, { send, fail, jsonBody, limited });
  // The admin panel (src/web/admin.js).
  if (p.startsWith(admin.PREFIX)) {
    return admin.api(req, res, url, {
      send, fail, jsonBody, userOf, limited, originOk,
      level: (id) => hooks.level(id), announce: (a) => hooks.announce(a), log: (t, o) => (activity.record(t, { source: 'panel', req }), hooks.log(t, o)),
      plus: hooks.plus, featured: hooks.featuredAdmin, currency: () => hooks.currency(), announcements: hooks.announcements, partners: hooks.partners, creators: hooks.creators, pings: hooks.pings,
      discord: hooks.discord, // „Połączenia” on the Pulpit
      giveaways: hooks.giveaways,
      media: hooks.media, // „Media” – creators and their films (src/web/mediaadmin.js)
      publicUrl: () => web().publicUrl, authReady, paymentsReady, webhookReady, paymentsTest, unknownProxy, playing: () => launcher.onlineNow(), people: () => launcher.onlinePeople(), namedPeople: () => launcher.namedPeople(), invitesPaused: () => Boolean(hooks.invitesPaused?.()), ownInviteFailing: () => Boolean(hooks.ownInviteFailing?.()),
      statsReset: () => hooks.statsReset?.(), startOver: (what) => hooks.startOver?.(what), invite: () => hooks.info().invite || null,
      seasonChanged: () => hooks.seasonChanged?.(), seasonDiscord: () => hooks.seasonDiscord?.() ?? null,
      contestPrize: (prize) => hooks.profiles.prize(prize),
      contestGift: (gift) => (hooks.profiles.gift ? hooks.profiles.gift(gift) : false), // a contest place's gift code by DM
      boostPay, // „Hammer Boost” (src/web/boostadmin.js): a subscription cancelled from the panel
      offerPay, // „Oferty i subskrypcje” in the Hammer+ tab (src/web/offersadmin.js): cancel / resume a subscription
    });
  }
  // Hammer AI – the owner's /agent page, and its Claude agent's inbox and reports (src/web/agentpanel.js, src/web/agent.js).
  if (profile.launcher && p.startsWith(agentPanel.PREFIX)) {
    return agentPanel.api(req, res, url, {
      send, fail, jsonBody, userOf, limited, originOk, headers: HEADERS,
      level: (id) => hooks.level(id), log: (t, o) => (activity.record(t, { source: 'agent', req }), hooks.log(t, o)), publicUrl: () => web().publicUrl, playing: () => launcher.onlineNow(), people: () => launcher.onlinePeople(), namedPeople: () => launcher.namedPeople(), plusActive: () => hooks.plus?.active?.() ?? null, authReady, paymentsReady, paymentsTest, webhookReady, unknownProxy, invitesPaused: () => Boolean(hooks.invitesPaused?.()), announcements: hooks.announcements, currency: () => hooks.currency(),
      featured: hooks.featuredAdmin, partners: hooks.partners, pings: hooks.pings,
      discord: hooks.discord, // „Połączenia” – the same rows as the panel's Pulpit
      giveaways: hooks.giveaways,
    });
  }
  // Player profiles and the screenshot contest (src/web/profiles.js, src/web/contests.js) – Hammer Launcher's own site.
  if (profile.launcher && p.startsWith(profiles.PREFIX)) {
    return profiles.api(req, res, url, { send, fail, jsonBody, userOf, limited, originOk, plusUntil, changed: profileChanged, ip: clientIp, site: web().publicUrl, currency: hooks.currency() });
  }
  // „Głosowanie” (src/web/polls.js): players choose what comes next.
  if (profile.launcher && (p === polls.PREFIX || p.startsWith(`${polls.PREFIX}/`))) return polls.api(req, res, url, { send, fail, jsonBody, userOf, limited, originOk });
  // „Sezon”: how far the signed-in player is (src/web/seasonpage.js – the page itself is drawn on the server).
  if (profile.launcher && p === '/api/season/me') {
    if (req.method !== 'GET') return fail(res, 405, 'Niedozwolona metoda');
    if (limited(req, 'season-me', 120)) return fail(res, 429, 'Zwolnij trochę i spróbuj ponownie.');
    return send(res, 200, require('./seasonpage').me(userOf(req), { plusOf: (mc) => Boolean(hooks.plus?.running?.(mc)) }), { 'cache-control': 'no-store' });
  }
  if (profile.launcher && (p === '/api/contest' || p.startsWith('/api/contest/'))) return contests.api(req, res, url, { send, fail, jsonBody, userOf, limited, originOk });
  if (!p.startsWith('/api/shop/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'Niedozwolona metoda');
    if (p === '/join' || p === '/join/') return launcher.join(req, res, url, { send }); // "join this server" links → the launcher
    // The launcher's community on the website: the FPS ranking and the gallery (src/web/community.js) – public.
    if (p === '/api/community/ranking' || p === '/api/community/gallery') {
      if (limited(req, 'community', 120)) return fail(res, 429, 'Zwolnij trochę i spróbuj ponownie.');
      const body = p.endsWith('ranking') ? community.publicRanking(url.searchParams.get('gpu') ?? '') : community.publicGallery(url.searchParams.get('before'));
      return send(res, 200, body, { 'cache-control': 'public, max-age=60' });
    }
    if (p.startsWith('/galeria/img/')) {
      const file = community.publicPictureFile(p.slice('/galeria/img/'.length));
      if (!file) return fail(res, 404, 'Nie znaleziono');
      res.writeHead(200, { ...HEADERS, 'content-type': TYPES[path.extname(file)], 'cache-control': 'public, max-age=86400', 'content-length': fs.statSync(file).size, 'content-security-policy': "default-src 'none'" });
      if (req.method === 'HEAD') return res.end();
      return sendFile(res, file);
    }
    // „Status usług”: what Hammer Launcher depends on (src/web/status.js) – the /status page asks here. Its own site only.
    if (profile.launcher && (p === '/api/status' || p === '/api/status/')) return serviceStatus.api(req, res, { send, fail, limited });
    // Hammer Launcher's installer: the download button, and the feed its own updater reads (src/web/releases.js).
    if (p === '/download' || p === '/download/') return download(req, res);
    // „Zaproś znajomego”: a personal link (src/web/referrals.js).
    const ref = /^\/r\/([A-Za-z0-9]{1,32})\/?$/.exec(p);
    if (ref) {
      if (limited(req, 'referral-link', 60)) return fail(res, 429, 'Zwolnij trochę i spróbuj ponownie.');
      return referrals.visit(res, ref[1], { redirect, cookie });
    }
    // A partner's logo from the admin panel (src/lib/partnerLogo.js): its name has its content's hash, so it is kept for good.
    if (profile.launcher && p.startsWith(partnerLogo.PREFIX)) {
      const file = partnerLogo.file(p.slice(partnerLogo.PREFIX.length));
      if (!file) return fail(res, 404, 'Nie znaleziono');
      res.writeHead(200, { ...HEADERS, 'content-type': partnerLogo.contentType(file), 'cache-control': 'public, max-age=31536000, immutable', 'content-length': fs.statSync(file).size, 'content-security-policy': "default-src 'none'" });
      if (req.method === 'HEAD') return res.end();
      return sendFile(res, file);
    }
    if (p.startsWith('/updates/')) {
      if (limited(req, 'updates', 600)) return fail(res, 429, 'Zwolnij trochę i spróbuj ponownie.');
      let name = null;
      try {
        name = decodeURIComponent(p.slice('/updates/'.length));
      } catch {
        return fail(res, 404, 'Nie znaleziono'); // a broken %-escape is not a file name
      }
      // „Premiera” locked: the installer itself only for the team and installed launchers – a link passed around (the file's
      // name is in latest.yml) leads to the start page, which says when; nothing is kept by Cloudflare until then
      const locked = store.getPremiere().locked && /\.exe$/i.test(name);
      if (locked && !(await earlyAccess(req))) return redirect(res, `${pages.HOME}?download=soon`);
      // ?k=<download key>: a referred friend's own copy – the key goes into the file's name (src/web/referrals.js)
      const key = /\.exe$/i.test(name) ? referrals.keyOf(url.searchParams.get('k')) : null;
      const downloadKey = key && store.friendOfDownloadKey(key) ? key : null;
      return releases.serve(req, res, name, { send, fail, headers: HEADERS, private: locked, downloadKey });
    }
    return serveStatic(req, res, p);
  }
  const route = p.slice('/api/shop/'.length);
  if (limited(req, 'api', 120)) return fail(res, 429, 'Zwolnij trochę i spróbuj ponownie.');

  if (req.method === 'GET') {
    if (route === 'health') return send(res, 200, { ok: true });
    if (route === 'store') {
      const live = authReady() && paymentsReady();
      return send(res, 200, {
        products: products().map(publicProduct),
        // Without Discord sign-in and Stripe the page shows its clearly marked offline preview (demo account).
        preview: !live,
        authReady: authReady(),
        paymentsReady: paymentsReady(),
        accessPrice: null, // no access fee – signing in with Discord is enough
        discordUrl: hooks.info().invite || null,
        currency: hooks.currency(), // prices are in the smallest unit (cents / grosze)
      });
    }
    if (route === 'session') {
      const user = userOf(req);
      // „Premiera” locked: the team's start page offers the real download (everybody else sees the premiere's hour)
      const team = Boolean(user) && store.getPremiere().locked && !premiere.blocks(await hooks.level(user.id));
      return send(res, 200, { ...sessionJson(user), premiereTeam: team });
    }
    if (route === 'plus') return send(res, 200, { ready: plusOnSale(), plans: plusOnSale() ? store.plusPlans() : [], currency: hooks.currency(), authReady: authReady() });
    if (route === 'hammers') return send(res, 200, { ready: paymentsReady(), packs: shop.packsJson(hooks.currency()), currency: hooks.currency(), daily: shop.dailyOf('', {}).amount, plusPercent: shop.plusPercent() }, { 'cache-control': 'public, max-age=60' });
    if (route === 'referrals') {
      const who = userOf(req);
      const forever = who ? Boolean(await Promise.resolve().then(() => hooks.referrals.forever?.(who.id)).catch(() => false)) : false;
      return send(res, 200, { ...referrals.pageJson(who, web().publicUrl, Date.now(), { forever }), authReady: authReady() });
    }
    if (route === 'contact') return contact.get(res, { send });
    if (route === 'auth/start') return authStart(req, res, url);
    if (route === 'auth/callback') return authCallback(req, res, url);
    if (route.startsWith('image/')) {
      const p = products().find((x) => x.id === decodeURIComponent(route.slice(6)));
      if (!p?.imagePath || !fs.existsSync(p.imagePath)) return fail(res, 404, 'Nie znaleziono');
      res.writeHead(200, { ...HEADERS, 'content-type': TYPES[path.extname(p.imagePath)] ?? 'image/png', 'cache-control': 'public, max-age=300' });
      return sendFile(res, p.imagePath);
    }
    if (route === 'orders') {
      const user = userOf(req);
      if (!user) return fail(res, 401, 'Zaloguj się przez Discord, aby zobaczyć swoje zamówienia.');
      return send(res, 200, { orders: store.ordersOf(user.id).filter((o) => o.stripe_id || o.status === 'paid').map(orderJson) });
    }
    return fail(res, 404, 'Nie znaleziono');
  }

  if (req.method === 'POST') {
    if (route === 'stripe/webhook') return webhook(req, res);
    if (!sameOrigin(req)) return fail(res, 403, 'Żądanie odrzucone.');
    if (route === 'logout') {
      store.endSession(cookies(req).hs_sid);
      return send(res, 200, { ok: true }, { 'set-cookie': cookie('hs_sid', '', 0) });
    }
    // The contact form is for everybody – signed in or not (the Discord account is attached when there is one).
    if (route === 'contact') return contact.post(req, res, { send, fail, jsonBody, limited, user: userOf(req), notify: (message) => hooks.contact(message) });
    // Back from Stripe after buying młotki in the launcher: nobody is signed in on the site – the session id is the proof.
    if (route === 'hammers/verify') return verifyHammers(req, res);
    const user = userOf(req);
    if (!user) return fail(res, 401, 'Najpierw zaloguj się przez Discord.');
    if (route === 'checkout') return checkout(req, res, user);
    if (route === 'plus/promo') return plusPromo(req, res, user);
    if (route === 'verify') return verify(req, res, user);
    if (route === 'referrals/claim') return referrals.claim(req, res, user, { send, fail, jsonBody, limited, claim: (u, nick) => hooks.referrals.claim(u, nick) });
    if (route === 'referrals/confirm') return referrals.confirm(req, res, user, { send, fail, jsonBody, limited, reward: rewardReferrer });
    return fail(res, 404, 'Nie znaleziono');
  }
  return fail(res, 405, 'Niedozwolona metoda');
}

/**
 * The website server. h: { catalog() → products, info() → { invite }, onPaid(order, user),
 * onLogin(user, accessToken) → { added, member }, isMember(userId) → true | false | null, currency() → 'eur',
 * featured() → the servers Hammer Launcher recommends }.
 */
function createWebServer(h = {}) {
  hooks = { ...hooks, ...h };
  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      const status = err.status ?? (isUserError(err) ? 400 : null); // a wrong nick, address, version… – said plainly
      if (!status) console.error('[web]', err);
      if (!res.headersSent) fail(res, status ?? 500, status ? plainMessage(err) : 'Coś poszło nie tak po naszej stronie. Spróbuj ponownie.');
      else res.end();
    });
  });
  // Cloudflare and reverse proxies keep their connections to this server open and reuse them. Node's own 5 seconds would
  // close one just as the proxy sends the next request on it – an occasional 502 for a visitor, also on a payment.
  server.keepAliveTimeout = 125_000;
  server.headersTimeout = 130_000;
  let checking = false;
  const timer = setInterval(() => {
    if (checking) return;
    checking = true;
    recheckPending()
      .catch((err) => console.warn('[web] sprawdzanie otwartych zamówień:', err.message))
      .then(() => boostPay.recheck())
      .then(() => offerPay.recheck()) // the subscriptions whose month ended – also without any webhook
      .catch((err) => console.warn('[web] sprawdzanie subskrypcji:', err.message))
      .finally(() => (checking = false));
  }, RECHECK_MS);
  timer.unref?.();
  server.on('close', () => clearInterval(timer));
  return server;
}

module.exports = { createWebServer, authReady, paymentsReady, webhookReady, paymentsTest, plusOnSale, recheckPending, recheckOffers: (now) => offerPay.recheck(now), recheckBoost: (now) => boostPay.recheck(now), clientIp };
