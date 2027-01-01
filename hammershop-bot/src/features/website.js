'use strict';

/**
 * The store website, run by the bot – one program, one server (src/web/*, the page in web/public/).
 *
 * The bot starts it on WEB_PORT (or the port a hosting panel gives: SERVER_PORT / PORT) and keeps it in sync:
 *   - products   the website sells the bot's shop (the server in WEB_GUILD_ID / GUILD_ID, or the one server the bot
 *                is in): numeric prices, flash sales included, every option of a product as its own entry, sold-out
 *                products hidden, product pictures shown. /product add | edit | stock shows on the website at once.
 *   - sign-in    "Continue with Discord" uses the bot's own application (DISCORD_CLIENT_SECRET in .env). Signing in is
 *                all it takes to buy. Someone who isn't on the server yet is added right away (OAuth2 guilds.join) with
 *                the Member role – the same role verification gives – and a member without it gets it.
 *   - paid order the buyer's order ticket opens on Discord (paid with "Website", nothing to pay there), and the product
 *                is delivered right away when it has files or text (/product delivery) – in the ticket and by DM –
 *                exactly like a paid Discord order. Buyers who aren't on the server yet get it as soon as they join.
 *                Every payment is logged in the log channel.
 *   - invite     the Support / community buttons use DISCORD_INVITE_URL, or a permanent invite the bot makes itself.
 *   - launcher   Hammer Launcher reads the featured servers of the same server (/featured, src/features/featured.js) from
 *                /api/launcher/featured; Hammer+ cloud sync and capes are the website's own (src/web/launcher.js).
 *   - Hammer+    bought on the website's launcher page (Stripe): once paid, the code for the buyer's Minecraft account is
 *                issued here (like /hammerplus grant, added after a Hammer+ that is still running) and sent by DM; the
 *                order on the website shows it too.
 *   - admin      the admin panel (/admin, src/web/admin.js) asks the bot who may use it (the server's owner and
 *                OWNER_IDS – everything; the bot's admins – the rest), posts news and new launcher versions on Discord
 *                and announcements on #📢 ogłoszenia („Ogłoszenia” tab) and writes every change to the log channel.
 *   - contact    a message from the website's contact form (src/web/contact.js) becomes a card on the team's chat –
 *                nobody is pinged (contactCard).
 *   - e-mail     with e-mail set up (MAIL_PASS – src/lib/mail.js) the buyer of every paid website order gets a
 *                confirmation at the address they typed on Stripe's page – for Hammer+ with the code (buyerMail) – and
 *                the contact address hears about the order, with the code and the buyer's address (purchaseMail); a
 *                claimed referral reward is e-mailed there too. Each goes out once per order, the order remembers how
 *                it went (order.mails – the admin panel's „Zamówienia” shows it), and mail being down never touches a
 *                purchase.
 *
 * Bot side: ticket.order.paidWith = 'website', order.web = { orderId, stripe }.
 * Website side (data/web.json): order.handedOver, ticketChannelId, ticketNumber, ticketUrl, waitingForMember, delivered,
 * delivery (the text in My orders and on the receipt).
 */

const { ChannelType, PermissionFlagsBits, escapeMarkdown } = require('discord.js');
const { env } = require('../env');
const config = require('../lib/config');
const db = require('../lib/db');
const hooks = require('../lib/hooks');
const images = require('../lib/productImages');
const tickets = require('../tickets/tickets');
const webStore = require('../web/store');
const webAuth = require('../web/discord');
const { createWebServer, authReady, paymentsReady, paymentsTest } = require('../web/server');
const { currencyCode, DECIMALS } = require('../lib/currency');
const { cartTitle } = require('../lib/orderItems');
const { COLORS } = require('../lib/theme');
const { logEmbed, money, pad, parseAmount, sendLog, truncate, ts } = require('../lib/utils');
const { notice, container, header, text, divider, linkBtn, row, v2, channelUrl } = require('../lib/v2');
const { e, ce, mlotki } = require('../lib/theme');
const { isSafeSelfRole } = require('../lib/guards');
const permissions = require('../lib/permissions');
const panels = require('../lib/panels');
const plusLib = require('../lib/plus');
const { banner, hasBanner } = require('../lib/theme');
const { gallery } = require('../lib/v2');
const mail = require('../lib/mail');

const shop = () => require('./shop');
const delivery = () => require('./delivery');
const METHOD = 'Strona internetowa';
const TABS = ['Games', 'Discord Bots', 'Discord Servers']; // the page's filter tabs
let client = null;
let server = null;
const handing = new Set();

// ───────────── Which server, which products ─────────────
function guildOf() {
  if (!client) return null;
  const id = env.web.guildId || env.guildId;
  if (id) return client.guilds.cache.get(id) ?? null;
  const built = [...client.guilds.cache.values()].filter((g) => db.build(g.id));
  return (built.length ? built : [...client.guilds.cache.values()])[0] ?? null;
}

/**
 * The id of that server – also while the bot is not connected to Discord (its outage at the start, src/index.js): every
 * issued Hammer+ code is in db.json under it, so who has Hammer+ and handing a paid one out need no Discord at all. The
 * configured server; without GUILD_ID the one server built here (of several: the one with codes). null: not known yet.
 */
function guildIdOf() {
  const id = guildOf()?.id ?? (env.web.guildId || env.guildId);
  if (id) return id;
  const built = db.allGuildIds().filter((g) => db.build(g));
  if (built.length < 2) return built[0] ?? null;
  const used = built.filter((g) => db.guild(g).plusCodes.length);
  return used.length === 1 ? used[0] : null;
}

const currency = () => currencyCode() ?? 'eur';
const unit = () => 10 ** (DECIMALS[currency()] ?? 2);

/** The page's tabs are Games / Discord Bots / Discord Servers – the shop's categories are matched to them. */
function tabOf(p) {
  const raw = String(p.category ?? '').replace(/^[^\p{L}\p{N}]+/u, '').trim();
  const exact = TABS.find((t) => t.toLowerCase() === raw.toLowerCase());
  if (exact) return exact;
  const text = `${raw} ${p.name}`.toLowerCase();
  if (/\bbot[sy]?\b/.test(text)) return 'Discord Bots'; // bots, boty
  if (/\bservers?\b|\bserwer[y]?\b/.test(text)) return 'Discord Servers'; // serwery
  if (/game|gry|gra\b|steam|spiel/.test(text)) return 'Games';
  return raw || 'Other';
}
function artOf(p, tab) {
  if (tab === 'Discord Bots') return 'bot';
  if (tab === 'Discord Servers') return 'server';
  return /bundle|combo|pack/i.test(`${p.name} ${p.category ?? ''}`) ? 'bundle' : 'games';
}

/**
 * What the product card says about delivery: the delivery time picked in /product add | edit, or "Dostawa natychmiastowa"
 * when the product has files or text to send (a website order is paid by card, so it goes out right away).
 */
function etaOf(p) {
  const label = shop().DELIVERY_TIMES[p.deliveryTime];
  if (label) return { instant: p.deliveryTime === 'instant', eta: label.replace(/^[^\p{L}]+/u, '') };
  return require('./delivery').hasDelivery(p) ? { instant: true, eta: 'Dostawa natychmiastowa' } : { instant: false, eta: null };
}

/** The bot's shop as website products – prices in cents, every option its own entry. */
function catalog() {
  const guild = guildOf();
  if (!guild) return [];
  const s = shop();
  const out = [];
  for (const p of s.products(guild.id)) {
    if (p.stock === 'out') continue;
    const sale = s.activeSale(p);
    const cents = (raw) => {
      const n = parseAmount(raw);
      if (n == null) return null;
      return Math.round((sale ? s.salePrice(n, sale.percent) : n) * unit());
    };
    const tab = tabOf(p);
    const imagePath = images.file(p);
    const base = { category: tab, description: plain(p.description), art: artOf(p, tab), imagePath, productId: p.id, ...etaOf(p) };
    const variants = s.variantsOf(p);
    const entries = variants.length
      ? variants.map((v) => ({ ...base, id: `${p.id}~${v.id}`, name: plain(`${p.name} – ${v.name}`), price: cents(v.price), variant: v.name }))
      : [{ ...base, id: p.id, name: plain(p.name), price: cents(p.price), variant: null }];
    for (const e of entries) if (e.price > 0) out.push({ ...e, image: imagePath ? `/api/shop/image/${encodeURIComponent(e.id)}` : null });
  }
  return out;
}

/**
 * Shop texts are written for Discord: custom emojis (<:hs_wallet:123…>), **bold**, -# small text… The website can't
 * show Discord's custom emojis, so they are left out there (normal emojis like 🎮 stay) and the markdown is removed.
 */
function plain(text) {
  return String(text ?? '')
    .replace(/<a?:\w{1,32}:\d{15,25}>/g, '')
    .replace(/:\w{1,32}:/g, (m) => (/^:[a-z0-9_]+:$/i.test(m) && !/^:\d/.test(m) ? '' : m))
    .replace(/<(#|@&?|@!?)\d{15,25}>/g, '')
    .replace(/^\s*-#\s+/gm, '')
    .replace(/^\s*#{1,3}\s+/gm, '')
    .replace(/\*\*|__|~~|\|\||`/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +\n/g, '\n')
    .trim();
}

/** The servers Hammer Launcher recommends – the /featured list of the server the website belongs to. */
function featuredServers() {
  const guild = guildOf();
  return guild ? require('./featured').publicList(guild.id) : [];
}

/** The same list as the launcher gets it: in the order of the turns at the top, with the one on top now (featured.launcherList). */
function featuredForLauncher(asked) {
  const guild = guildOf();
  return guild ? require('./featured').launcherList(guild.id, Date.now(), asked) : { servers: [], bumpedAt: null, nextBumpAt: null };
}

/** The server on top of the launcher's list now, for the panel and Hammer AI: { id, name, address, at, next, hours, every } | null. */
function featuredBump() {
  const guild = guildOf();
  const featured = require('./featured');
  const top = guild ? featured.bump(guild.id) : null;
  return top ? { id: top.server.id, name: top.server.name, address: top.server.address, at: top.at, next: top.next, hours: featured.BUMP_HOURS, every: featured.BUMP_EVERY } : null;
}

const inviteOf = () => env.web.invite || (guildOf() && db.guild(guildOf().id).webInvite?.url) || null;

/** A permanent invite for the website's Support / community buttons (once; DISCORD_INVITE_URL wins). */
async function ensureInvite(guild) {
  if (!guild || env.web.invite || db.guild(guild.id).webInvite?.url) return;
  const keys = ['rules', 'welcome', 'announcements', 'chat'];
  const candidates = [...keys.map((k) => guild.channels.cache.get(db.channelId(guild.id, k))), ...guild.channels.cache.values()].filter(
    (c) => c && c.type === ChannelType.GuildText && c.permissionsFor(guild.members.me)?.has(PermissionFlagsBits.CreateInstantInvite),
  );
  for (const channel of candidates) {
    const invite = await channel.createInvite({ maxAge: 0, maxUses: 0, unique: false, reason: `Strona ${config.brand.name} – przycisk Pomoc / społeczność` }).catch(() => null);
    if (invite) {
      db.guild(guild.id).webInvite = { code: invite.code, url: `https://discord.gg/${invite.code}` };
      db.save();
      console.log(`🌐 Zaproszenie na Discorda dla strony i launchera: discord.gg/${invite.code}`);
      return;
    }
  }
}

/**
 * Whether Discord still takes an invite: false when it is gone or has run out (Discord answers 404 – "Unknown Invite"
 * or "Invite is expired"), or leads to another server; null when Discord could not be asked (no verdict).
 */
async function inviteWorks(guild, code) {
  try {
    const invite = await guild.client.fetchInvite(code);
    if (invite?.guild?.id && invite.guild.id !== guild.id) return false;
    if (invite?.expiresTimestamp && invite.expiresTimestamp <= Date.now()) return false;
    return true;
  } catch (err) {
    return err?.status === 404 || err?.code === 10006 || err?.code === 50270 ? false : null;
  }
}

const INVITE_CHECK_MS = 30 * 60_000;
let inviteChecked = 0;
let pauseWarned = false;
let ownInviteBroken = false; // DISCORD_INVITE_URL is not taken by Discord (shown in the admin panel too)

/**
 * Nobody can join right now: the server's invites are paused – Server settings → Invites → „Pause invites”, or a
 * security action (for up to a day). Every invite, however permanent, then answers „Invite is expired”.
 */
/** The invite from DISCORD_INVITE_URL was refused by Discord at the last check (and invites are not paused). */
const ownInviteFailing = () => ownInviteBroken && !invitesPaused();

function invitesPaused(guild = guildOf()) {
  if (!guild) return false;
  if (guild.features?.includes?.('INVITES_DISABLED')) return true;
  const until = guild.incidentsData?.invitesDisabledUntil;
  return Boolean(until && new Date(until).getTime() > Date.now());
}

/**
 * The invite the website and Hammer Launcher hand out must keep working. A channel deleted by a rebuild takes its
 * invites with it – and Discord says nothing about that – so the stored one is checked now and then and replaced
 * when Discord no longer takes it. DISCORD_INVITE_URL from .env is the owner's own and is never replaced.
 */
async function checkInvite(guild, { force = false } = {}) {
  if (!guild) return;
  if (!force && Date.now() - inviteChecked < INVITE_CHECK_MS) return;
  inviteChecked = Date.now();
  // Paused invites: a new invite would not work either – the owner has to resume them in Discord.
  if (invitesPaused(guild)) {
    if (!pauseWarned) console.warn(`🌐 Zaproszenia na serwer „${guild.name}” są WSTRZYMANE w Discordzie – nikt nie może dołączyć, a karta Discorda na stronie i w Hammer Launcherze nie działa. Wznów je: Ustawienia serwera → Zaproszenia → „Wznów zaproszenia” (albo menu serwera → Działania bezpieczeństwa).`);
    pauseWarned = true;
    return;
  }
  pauseWarned = false;
  if (env.web.invite) {
    const code = /([\w-]{2,64})\/?$/.exec(env.web.invite)?.[1];
    const works = code ? await inviteWorks(guild, code) : null;
    if (works !== null) ownInviteBroken = works === false;
    if (works === false) console.warn(`🌐 Zaproszenie z DISCORD_INVITE_URL (${env.web.invite}) nie działa – Discord mówi, że wygasło albo zostało usunięte. Wpisz w .env nowe, bezterminowe zaproszenie.`);
    return;
  }
  const stored = db.guild(guild.id).webInvite;
  if (stored?.code && (await inviteWorks(guild, stored.code)) === false) {
    console.warn(`🌐 Zaproszenie strony discord.gg/${stored.code} przestało działać – tworzę nowe.`);
    delete db.guild(guild.id).webInvite;
    db.save();
  }
  await ensureInvite(guild);
}

// ───────────── Sign-in → on the server, with the Member role ─────────────
/**
 * Website sign-in → the user is on the HammerShop Discord with the Member role. Not a member yet: the bot adds them with the
 * OAuth2 token (scope guilds.join) and the role in one step. Already a member without the role: it's given.
 * Returns { added, member } – never throws for Discord errors (banned, server full, missing permissions…).
 */
/**
 * Is this Discord account younger than the verification asks for (config.json → verification.minAccountAgeDays)?
 * Its age is in its ID. The rule on #weryfikacja holds for the website's sign-in too: such an account is let onto the
 * server, but gets the Member role by verifying there once it is old enough – not around the rule, through the site.
 */
function tooYoung(userId, now = Date.now()) {
  const minDays = Number(config.verification?.minAccountAgeDays) || 0;
  if (minDays <= 0) return false;
  try {
    return now - Number((BigInt(userId) >> 22n) + 1420070400000n) < minDays * 86_400_000;
  } catch {
    return false;
  }
}

async function onLogin(user, accessToken) {
  const guild = guildOf();
  if (!guild || !user?.id) return { added: false, member: null };
  const role = require('./verification').memberRole(guild);
  const roleOk = role && isSafeSelfRole(role) && !tooYoung(user.id);
  let member = await guild.members.fetch(user.id).catch(() => null);
  if (member) {
    if (roleOk && !member.roles.cache.has(role.id)) {
      await member.roles.add(role, `Logowanie na stronie ${config.brand.name}`);
      await hooks.emit('verified', member);
    }
    await require('./plusrole').sync(guild, user.id).catch(() => null); // 💎 Hammer+ role, when theirs is running
    return { added: false, member: true };
  }
  if (!accessToken) return { added: false, member: false };
  try {
    member = await guild.members.add(user.id, { accessToken, ...(roleOk && { roles: [role.id] }) });
  } catch (err) {
    console.warn(`[website] nie udało się dodać ${user.username ?? user.id} do serwera:`, err.message);
    return { added: false, member: false };
  }
  member ??= await guild.members.fetch(user.id).catch(() => null);
  if (!member) return { added: false, member: false };
  if (roleOk && !member.roles.cache.has(role.id)) await member.roles.add(role, `Logowanie na stronie ${config.brand.name}`).catch(() => null);
  await sendLog(guild, { embeds: [logEmbed(COLORS.success, '🌐 Dołączenie przez stronę', guild.client.user).setDescription(`<@${user.id}>${user.username ? ` (${user.username})` : ''} loguje się na stronie i trafia na serwer${roleOk ? ` z rolą ${role}` : ''}.`)] }).catch(() => null);
  if (roleOk) await hooks.emit('verified', member);
  await require('./plusrole').sync(guild, user.id).catch(() => null);
  return { added: true, member: true };
}

const isMember = (userId) => {
  const guild = guildOf();
  return guild ? guild.members.cache.has(userId) : null;
};

// ───────────── A paid website order → the bot ─────────────
/** The order the ticket holds, in the same shape as a cart / single order placed on Discord – already paid. */
function ticketOrder(order, guildId) {
  const now = Date.now();
  const items = order.items.map((i) => {
    const base = (i.productId && shop().findProduct(guildId, i.productId)?.name) || i.name;
    return { productId: i.productId ?? null, product: i.variant ? `${base} — ${i.variant}` : base, variant: i.variant ?? null, quantity: i.quantity, unitPrice: i.price / unit() };
  });
  const total = order.amount / unit();
  const paid = { method: METHOD, methodIndex: null, paidWith: 'website', status: 'paid', statusAt: now, statusBy: null, history: [{ status: 'paid', at: now, by: null }] };
  const web = { web: { orderId: order.id, stripe: order.stripe_id } };
  if (items.length === 1) {
    const [i] = items;
    return { productId: i.productId, product: i.product, ...(i.variant && { variant: i.variant }), unitPrice: i.unitPrice, quantity: i.quantity, promo: null, discount: 0, subtotal: total, total, ...paid, ...web };
  }
  return { productId: null, product: cartTitle(items), items, unitPrice: null, quantity: 1, promo: null, discount: 0, subtotal: total, total, ...paid, ...web };
}

function ticketAnswers(order) {
  const lines = order.items.map((i) => `${i.name} × ${i.quantity} — ${money((i.price * i.quantity) / unit())}`);
  return [
    { label: order.items.length > 1 ? 'Produkty' : 'Produkt', value: lines.join('\n') },
    { label: 'Metoda płatności', value: 'Strona internetowa – płatność online' },
    { label: 'Cena', value: `**Opłacone: ${money(order.amount / unit())}** ✅ · zamówienie ze strony \`${order.id}\`` },
  ];
}

const setDelivery = (order, patch) => webStore.updateOrder(order.id, patch);

/** The buyer's order confirmation by DM – the same order reference, items and total as the receipt on the website. */
function receiptDm(guild, order, ticket, channel) {
  const c = container(COLORS.success);
  const instant = delivery().deliverable(guild.id, ticket);
  const items = order.items.map((i) => `\`${i.quantity}×\` ${i.name} — **${money((i.price * i.quantity) / unit())}**`).join('\n');
  header(c, `## ${e(guild, 'check')} Zamówienie potwierdzone – dziękujemy!\nTwoja płatność na stronie **HammerShop** przeszła pomyślnie. Oto potwierdzenie zakupu:`, guild.iconURL?.({ size: 128 }));
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(`${items}\n\n**Zapłacono razem: ${money(order.amount / unit())}** · płatność online\n-# Numer zamówienia \`${order.id}\` · ${ts(order.paidAt ?? Date.now(), 'f')}`),
  );
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(instant ? `📦 Twoje zamówienie czeka w tickecie **#${pad(ticket.number)}** – produkt od razu trafi tam i do tej wiadomości.` : `🎫 Twoje zamówienie czeka w tickecie **#${pad(ticket.number)}** – sprzedawca dostarczy je tam. Dostaniesz powiadomienie.`),
  );
  const buttons = [linkBtn(channelUrl(guild.id, channel.id), `Otwórz ticket #${pad(ticket.number)}`, ce(guild, 'ticket'))];
  if (env.web.publicUrl) buttons.push(linkBtn(`${env.web.publicUrl}/?view=orders`, 'Moje zamówienia', ce(guild, 'cart')));
  c.addActionRowComponents(row(...buttons));
  return v2(c);
}

/** Opens the buyer's (paid) order ticket – or waits until they join the server. Never throws. */
async function handOver(order) {
  if (order.kind !== 'products' || order.status !== 'paid' || order.handedOver || handing.has(order.id)) return;
  handing.add(order.id);
  try {
    const guild = guildOf();
    if (!guild) {
      setDelivery(order, { delivery: `Zespół HammerShop dostarczy Twoje zamówienie na Discordzie – zachowaj numer zamówienia ${order.id}.` });
      return;
    }
    const member = await guild.members.fetch(order.userId).catch(() => null);
    if (!member) {
      setDelivery(order, {
        waitingForMember: true,
        delivery: `Dołącz do serwera HammerShop na Discordzie z kontem, którym logujesz się na stronie – Twoje zamówienie otworzy się tam automatycznie (numer ${order.id}).`,
      });
      await sendLog(guild, { embeds: [logEmbed(COLORS.warning, '🌐 Zamówienie ze strony czeka', guild.client.user).setDescription(`Zamówienie \`${order.id}\` (${money(order.amount / unit())}) jest opłacone – <@${order.userId}> nie ma jeszcze na serwerze. Ticket otworzy się, gdy tylko dołączy.`)] }).catch(() => null);
      return;
    }
    let channel;
    try {
      channel = await tickets.openTicket(member, config.getType('order'), ticketAnswers(order), { order: ticketOrder(order, guild.id) }, { force: true });
    } catch (err) {
      console.warn(`[website] ticket dla ${order.id}:`, err.message);
      setDelivery(order, { delivery: `Zespół HammerShop skontaktuje się z Tobą na Discordzie, aby je dostarczyć (numer ${order.id}).` });
      await sendLog(guild, { embeds: [logEmbed(COLORS.danger ?? COLORS.warning, '🌐 Zamówienie ze strony – brak ticketu', guild.client.user).setDescription(`Zamówienie \`${order.id}\` od <@${order.userId}> jest **opłacone** (${money(order.amount / unit())}), ale nie udało się otworzyć ticketu: ${truncate(err.message, 300)}\nDostarcz je ręcznie.`)] }).catch(() => null);
      return;
    }
    const ticket = db.getTicket(channel.id);
    setDelivery(order, {
      handedOver: true,
      waitingForMember: false,
      ticketChannelId: channel.id,
      ticketNumber: pad(ticket.number),
      ticketUrl: `https://discord.com/channels/${guild.id}/${channel.id}`,
      delivery: `Twoje zamówienie czeka w tickecie #${pad(ticket.number)} na Discordzie HammerShop – sprzedawca dostarczy je tam.`,
    });
    await member.send(receiptDm(guild, webStore.getOrder(order.id) ?? order, ticket, channel)).catch(() => null);
    await hooks.emit('orderPlaced', { guild, channel, ticket, member });
  } finally {
    handing.delete(order.id);
  }
}

/** Website → bot: a paid order (once per order). */
async function onPaid(order) {
  const current = webStore.getOrder(order.id) ?? order;
  try {
    if (current.kind === 'plus') {
      await deliverPlus(current);
      if (!launcherBuyer(current)) await require('./referrals').onPurchase(webStore.getOrder(order.id) ?? current); // „Zaproś znajomego”: the friend's first Hammer+, for the panel's numbers
    } else if (current.kind === 'hammers') await deliverHammers(current);
    else if (current.kind === 'offer') deliverOffer(current);
    else if (current.kind === 'boost') deliverBoost(current);
    else await handOver(current);
  } finally {
    // Whatever happened above: the buyer gets the confirmation, then the owner hears about the money. Not awaited – the
    // buyer's answer on the page never waits for a mail server. (A Hammer+ that still waits: with the code, once it is there.)
    if (!webStore.getOrder(order.id)?.plus?.waiting) orderMails(order.id);
  }
}

// ───────────── Młotki 🔨 – the launcher's „Sklep” (src/web/shop.js) ─────────────
/**
 * A paid pack of młotki: the wallet has them already (the website credits it the moment Stripe says „paid” – nothing
 * here can lose them); the order gets its delivery line and the team's log channel hears about the money. Never throws.
 */
async function deliverHammers(order) {
  if (order.kind !== 'hammers' || order.status !== 'paid' || order.delivered) return;
  const h = order.hammers ?? {};
  const shop = require('../web/shop');
  shop.creditOrder(webStore.getOrder(order.id) ?? order); // (a no-op when the website did it – once per order)
  setDelivery(order, { delivered: true, delivery: `${h.amount} młotków jest już na koncie ${h.nick} w Hammer Launcherze – otwórz Sklep.` });
  const guild = guildOf();
  if (!guild) return;
  await sendLog(guild, {
    embeds: [
      logEmbed(COLORS.success, '🔨 Młotki kupione w launcherze', guild.client.user).addFields(
        { name: 'Konto Minecraft', value: `\`${h.nick}\``, inline: true },
        { name: 'Paczka', value: `${h.amount} ${e(guild, 'mlotek')}`, inline: true },
        { name: 'Kwota', value: money(order.amount / unit()), inline: true },
        { name: 'W portfelu', value: `${shop.balanceOf(h.mc)} ${e(guild, 'mlotek')}`, inline: true },
        { name: 'Zamówienie', value: `\`${order.id}\``, inline: true },
      ),
    ],
  }).catch(() => null);
}

/**
 * A paid offer from the launcher's Sklep (src/web/offers.js): the web server hands it out the moment Stripe says „paid”
 * (src/web/offerpay.js afterPaid – młotki, things, Hammer+ as a code the launcher picks up by itself) and writes the
 * team's log line; here the order only gets its delivery line for the buyer's e-mail. No ticket, no Discord needed.
 */
function deliverOffer(order) {
  if (order.kind !== 'offer' || order.status !== 'paid' || order.delivered) return;
  const o = order.offer ?? {};
  setDelivery(order, {
    delivered: true,
    delivery: `${o.name ?? 'Oferta'} – wszystko jest już na koncie ${o.nick ?? ''} w Hammer Launcherze (Sklep → Hammer+ i młotki).${o.monthly ? ' Subskrypcja odnawia się co miesiąc – anulujesz ją tam w każdej chwili.' : ''}`,
  });
}

/** Access to Hammer Boost (src/web/boostpay.js made it and wrote the team's line): the order gets its line for the buyer's e-mail – with the code. */
function deliverBoost(order) {
  if (order.kind !== 'boost' || order.status !== 'paid' || order.delivered) return;
  const code = order.boost?.code;
  setDelivery(order, {
    delivered: true,
    delivery: `Hammer Boost odblokował się na Twoim komputerze sam. ${code ? `Twój kod dostępu: ${code} – zachowaj go. Wpiszesz go w Hammer Boost („Mam kod”) po zmianie systemu albo na drugim komputerze.` : 'Kod dostępu znajdziesz w aplikacji: Ustawienia → Dostęp.'}${order.boost?.monthly ? ' Subskrypcja odnawia się co miesiąc – anulujesz ją w aplikacji w każdej chwili.' : ''}`,
  });
}

/** Something bought with młotki in the launcher's shop: a line for the team's log channel (no money moved – no e-mail). */
async function shopBought(who, bought) {
  const guild = guildOf();
  if (!guild || !bought) return;
  // „Wspieraj twórcę”: the creator's part of this purchase (the buyer paid the same)
  const support = bought.support?.amount ? ` 💛 Wspiera twórcę **${escapeMarkdown(String(bought.support.creator))}** (kod \`${bought.support.code}\`) – twórca dostaje **${bought.support.amount} ${e(guild, 'mlotek')}**.` : '';
  await sendLog(guild, { embeds: [logEmbed(COLORS.info ?? COLORS.success, '🔨 Zakup w Sklepie launchera', guild.client.user).setDescription(`\`${who.name}\` kupuje **${bought.name}**${bought.to ? ` w prezencie dla \`${bought.to.name}\`` : ''} za **${bought.price} ${e(guild, 'mlotek')}** (zostało ${bought.hammers} ${e(guild, 'mlotek')}).${support}`)] }).catch(() => null);
}

// ───────────── E-mail to the contact address (src/lib/mail.js) ─────────────
const plDateTime = (ms) => require('../web/contact').plDateTime(ms);
/** "14,99 PLN" */
const amountText = (order) => {
  const decimals = DECIMALS[order.currency] ?? 2;
  return `${(order.amount / 10 ** decimals).toFixed(decimals).replace('.', ',')} ${String(order.currency).toUpperCase()}`;
};
/** Bought in Hammer Launcher's Sklep (the buyer is the Minecraft account 'mc:<uuid>', no Discord account). */
const launcherBuyer = (order) => String(order?.userId ?? '').startsWith('mc:');
/** "Kuba (@kuba123) · Discord ID 123…" – the account that signed in on the site. */
function accountText(userId) {
  if (String(userId).startsWith('boost:')) return 'komputer z Hammer Boost (bez logowania)';
  if (String(userId).startsWith('mc:')) return 'konto Minecraft z Hammer Launchera (bez logowania przez Discord)'; // bought in the launcher's Sklep
  const user = webStore._state().users[userId];
  return `${user?.name ?? user?.username ?? 'nieznane konto'}${user?.username ? ` (@${user.username})` : ''} · Discord ID ${userId}`;
}
const panelLink = (tab) => (env.web.publicUrl ? ['', `Panel admina: ${env.web.publicUrl}/admin#${tab}`] : []);

/**
 * The code of a paid Hammer+ order, signed again from what the order keeps (like the website's „Twoje kody”, the
 * same code as in the DM) – null before it was issued or without the key.
 */
function plusCode(order) {
  const p = order?.plus ?? {};
  if (order?.status !== 'paid' || !p.grantedAt || !plusLib.ready()) return null;
  try {
    return plusLib.issue({ mc: p.mc, days: p.grantDays ?? p.days, now: p.grantedAt, id: p.codeId ?? null });
  } catch {
    return null;
  }
}
/** "Hammer+ na 30 dni – Steve" (the order's line) → "Hammer+ na 30 dni". */
const planName = (order) => String(order.items?.[0]?.name ?? 'Hammer+').replace(` – ${order.plus?.nick}`, '');
const untilText = (exp) => (exp === 0 ? 'na zawsze' : exp ? `do ${plDateTime(exp * 1000)}` : null);

// ── Once per order: what went out is written on the order (order.mails.buyer / .owner) ──
const PENDING_MS = 5 * 60_000;
const sendingMail = new Map(); // `${orderId}:${who}` → the send in flight – asked again meanwhile, the same promise
function noteMail(orderId, who, note) {
  const order = webStore.getOrder(orderId);
  if (order) webStore.updateOrder(orderId, { mails: { ...(order.mails ?? {}), [who]: { ...note, at: Date.now() } } });
}
/**
 * Sends `message` once for this order and records how it went: 'pending' → 'sent' | 'failed' (with the reason). One
 * that was sent is never sent again (→ null); one that failed, or was cut off by a restart, may be tried again when
 * asked. → the send's promise ({ ok } | { ok: false, reason }), or null when nothing is sent.
 */
function sendOnce(order, who, message) {
  const key = `${order.id}:${who}`;
  if (sendingMail.has(key)) return sendingMail.get(key);
  if (webStore.getOrder(order.id)?.mails?.[who]?.state === 'sent') return null;
  noteMail(order.id, who, { state: 'pending', to: message.to ?? null });
  const sending = mail.send(message).then((result) => {
    noteMail(order.id, who, result.ok ? { state: 'sent', to: message.to ?? null } : { state: 'failed', to: message.to ?? null, reason: result.reason ?? 'nieznany błąd' });
    return result;
  }).finally(() => sendingMail.delete(key));
  sendingMail.set(key, sending);
  return sending;
}
/** Not sent, and why (e-mail switched off, no address) – recorded so the panel can say it. → null */
function skipMail(order, who, state, reason) {
  if (webStore.getOrder(order.id)?.mails?.[who]?.state !== 'sent') noteMail(order.id, who, { state, reason });
  return null;
}

/** The buyer's confirmation first (the one the buyer waits for), then the owner's – one after the other. Never rejects. */
async function orderMails(orderId) {
  try {
    await buyerMail(webStore.getOrder(orderId));
  } catch (err) {
    console.warn(`[website] e-mail do kupującego ${orderId}:`, err.message);
  }
  try {
    return await purchaseMail(webStore.getOrder(orderId));
  } catch (err) {
    console.warn(`[website] e-mail o zamówieniu ${orderId}:`, err.message);
    return null;
  }
}

/** Where buyers get help: the Hammer+ ticket type (or the first one), the Discord invite, the contact address. */
function helpFor(kind) {
  const types = config.ticketTypes ?? [];
  const type = (kind === 'plus' && types.find((t) => t.id === 'plus')) || types.find((t) => t.id === 'order') || types[0];
  return { ticket: type?.label ?? 'Pomoc', discord: inviteOf(), email: mail.isAddress(config.contact?.email) ? config.contact.email : null };
}

/**
 * A paid website order → the confirmation for the buyer, at the address they typed on Stripe's page (order.email):
 * for Hammer+ the code, the plan, the account, until when, how to activate it; for the shop what was bought and where
 * it is delivered. HTML and plain text (src/lib/receiptMail.js). Once per order, never throws, nothing waits for it.
 * → the send's promise, or null when nothing is sent (e-mail off, no address – recorded on the order).
 */
function buyerMail(order) {
  try {
    if (order?.status !== 'paid') return null;
    if (!mail.ready()) return skipMail(order, 'buyer', 'off', mail.whyOff());
    if (!mail.isAddress(order.email)) return skipMail(order, 'buyer', 'none', 'Stripe nie podał adresu e-mail kupującego (albo adres jest nietypowy) – kupujący ma wszystko na stronie i na Discordzie.');
    const receipts = require('../lib/receiptMail');
    const common = { brand: config.brand.name, orderId: order.id, amount: amountText(order), paidAt: order.paidAt, help: helpFor(order.kind) };
    const content = order.kind === 'plus'
      ? receipts.plusReceipt({ ...common, plan: planName(order), nick: order.plus?.nick ?? '', until: untilText(order.plus?.exp), code: plusCode(order), problem: order.plus?.grantedAt ? null : order.delivery ?? null, pageUrl: plusPage() ? require('./launcherinfo').page('hammer-plus') : null })
      : receipts.shopReceipt({ ...common, items: order.items ?? [], delivery: order.delivery ?? (order.kind === 'hammers' ? `Młotki są na koncie ${order.hammers?.nick ?? ''} w Hammer Launcherze – otwórz Sklep.` : null), ticketUrl: order.ticketUrl ?? null });
    return sendOnce(order, 'buyer', { ...content, to: order.email, replyTo: config.contact?.email });
  } catch (err) {
    console.warn(`[website] e-mail do kupującego ${order?.id}:`, err.message);
    return null;
  }
}

/** The owner's lines about the buyer's e-mail: the address from Stripe and whether the confirmation went out. */
function buyerLines(order) {
  const b = webStore.getOrder(order.id)?.mails?.buyer ?? order.mails?.buyer;
  const address = mail.isAddress(order.email) ? order.email : null;
  const state = !b ? null
    : b.state === 'sent' ? `wysłane na ${b.to ?? address}`
    : b.state === 'pending' ? `w drodze na ${b.to ?? address}`
    : b.state === 'none' ? 'nie wysłane – Stripe nie podał adresu e-mail'
    : `NIE wysłane – ${b.reason ?? 'nieznany błąd'}`;
  return [`E-mail kupującego: ${address ? `${address} (podany przy płatności w Stripe)` : 'brak – Stripe go nie podał'}`, state ? `Potwierdzenie do kupującego: ${state}` : null];
}

/**
 * A paid website order → an e-mail to the contact address: the order's number, what was bought, for how much, who
 * bought it and when, the buyer's e-mail address – and for Hammer+ the code itself (the owner asked for it: he can
 * pass it on when a buyer writes that it never came). Only when e-mail is set up. Once per order, never throws and
 * nothing waits for it – a purchase is a purchase whether or not the mail server answers. → the send's promise, or
 * null when nothing is sent.
 */
function purchaseMail(order) {
  try {
    if (order?.status !== 'paid') return null;
    if (!mail.ready()) return skipMail(order, 'owner', 'off', mail.whyOff());
    const who = [`Kwota: ${amountText(order)} (płatność online na stronie)`, `Kupujący: ${accountText(order.userId)}`, ...buyerLines(order), `Kiedy: ${plDateTime(order.paidAt ?? Date.now())}`];
    if (order.kind === 'plus') {
      const p = order.plus ?? {};
      const time = p.days ? `${p.days} dni` : 'na zawsze';
      const until = !p.grantedAt ? null : untilText(p.exp); // (with the time the account still had)
      const code = plusCode(order);
      return sendOnce(order, 'owner', {
        subject: `[Zakup] Hammer+ ${time} – ${p.nick} – ${amountText(order)}`,
        text: [
          `Nowy zakup na stronie ${config.brand.name}: Hammer+.`,
          '',
          `Zamówienie: ${order.id}`,
          `Co: ${order.items?.[0]?.name ?? 'Hammer+'}`,
          `Konto Minecraft: ${p.nick}`,
          `Kupiony czas: ${time}`,
          until ? `Hammer+ na tym koncie: ${until}` : null,
          ...who,
          p.grantedAt ? (launcherBuyer(order) ? 'Kod: wystawiony – kupiony w Hammer Launcherze, launcher włączy go sam.' : 'Kod: wystawiony – kupujący ma go na stronie i w wiadomości prywatnej na Discordzie.') : `Kod: NIE ZOSTAŁ WYSTAWIONY – wystaw go ręcznie na Discordzie: /hammerplus nadaj nick:${p.nick} dni:${p.days}`,
          ...(code ? ['', 'Kod Hammer+ (gdyby kupujący napisał, że go nie ma):', code] : []),
          ...panelLink('zamowienia'),
        ].filter((l) => l !== null).join('\n'),
      });
    }
    if (order.kind === 'hammers') {
      const h = order.hammers ?? {};
      return sendOnce(order, 'owner', {
        subject: `[Zakup] ${h.amount} młotków – ${h.nick} – ${amountText(order)}`,
        text: [
          `Nowy zakup w Hammer Launcherze: paczka młotków.`,
          '',
          `Zamówienie: ${order.id}`,
          `Co: ${h.amount} młotków (Sklep w launcherze)`,
          `Konto Minecraft: ${h.nick}`,
          ...who,
          h.creditedAt ? 'Młotki: są już w portfelu tego konta.' : `Młotki: NIE ZOSTAŁY DOPISANE – dopisz je ręcznie: panel admina → Sklep → „Daj młotki” (${h.nick}, ${h.amount}).`,
          ...panelLink('sklep'),
        ].filter((l) => l !== null).join('\n'),
      });
    }
    if (order.kind === 'offer') {
      const o = order.offer ?? {};
      return sendOnce(order, 'owner', {
        subject: `[Zakup] ${o.monthly ? 'Subskrypcja' : 'Oferta'} ${o.name ?? '?'} – ${o.nick ?? '?'} – ${amountText(order)}`,
        text: [
          `Nowy zakup w Hammer Launcherze: ${o.monthly ? 'subskrypcja (co miesiąc)' : 'oferta'}.`,
          '',
          `Zamówienie: ${order.id}`,
          `Co: ${o.name ?? '?'} – ${require('../web/offers').givesText(o.gives ?? {})}`,
          `Konto Minecraft: ${o.nick ?? '?'}`,
          ...who,
          o.monthly ? 'Odnawia się co miesiąc, dopóki kupujący jej nie anuluje (w launcherze albo w panelu admina → Hammer+).' : null,
          ...panelLink('plus'),
        ].filter((l) => l !== null).join('\n'),
      });
    }
    if (order.kind === 'boost') {
      return sendOnce(order, 'owner', {
        subject: `[Zakup] ${order.items?.[0]?.name ?? 'Hammer Boost'} – ${amountText(order)}`,
        text: [
          'Nowy zakup w aplikacji Hammer Boost.',
          '',
          `Zamówienie: ${order.id}`,
          `Co: ${order.items?.[0]?.name ?? 'Hammer Boost'}`,
          `Kod dostępu: ${order.boost?.code ?? 'NIE POWSTAŁ – zrób go ręcznie: panel admina → Hammer+ i płatności → Hammer Boost'}`,
          ...who,
          order.boost?.monthly ? 'Odnawia się co miesiąc, dopóki kupujący jej nie anuluje (w aplikacji).' : null,
          ...panelLink('boost'),
        ].filter((l) => l !== null).join('\n'),
      });
    }
    const items = (order.items ?? []).map((i) => `${i.quantity}× ${i.name}`);
    return sendOnce(order, 'owner', {
      subject: `[Zakup] ${items.length === 1 ? items[0] : `${items.length} produkty`} – ${amountText(order)}`,
      text: [
        `Nowy zakup na stronie ${config.brand.name}.`,
        '',
        `Zamówienie: ${order.id}`,
        ...items.map((line, n) => `${n ? '    ' : 'Co: '}${line}`),
        ...who,
        order.ticketUrl ? `Ticket: #${order.ticketNumber} – ${order.ticketUrl}` : order.waitingForMember ? 'Ticket: otworzy się, gdy kupujący dołączy na serwer Discord.' : 'Ticket: nie otworzył się – dostarcz zamówienie ręcznie.',
        ...panelLink('zamowienia'),
      ].filter((l) => l !== null).join('\n'),
    });
  } catch (err) {
    console.warn(`[website] e-mail o zamówieniu ${order?.id}:`, err.message);
    return null;
  }
}

// ───────────── Hammer+ bought on the website ─────────────
const DAY_MS = 86_400_000;
const plusPage = () => require('./launcherinfo').page();

/**
 * The DM with the code: whose it is, how long it runs, where to type it in – and the 💎 Hammer+ role: given already
 * (on the server), or an invite to the server, where the role comes the moment they join.
 */
function plusDm(guild, order, code, record, roleState = null) {
  const hp = require('./hammerplus');
  const c = container(COLORS.success);
  header(c, `## ${e(guild, 'check')} Hammer+ kupiony – dziękujemy!\nTwoja płatność na stronie **${config.brand.name}** przeszła pomyślnie. Oto Twój kod do **Hammer Launchera**:`, guild?.iconURL?.({ size: 128 }));
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(text(`\`\`\`\n${code}\n\`\`\``));
  c.addTextDisplayComponents(
    text(
      `**Konto Minecraft:** \`${record.nick}\` · **Ważny:** ${hp.validity(record.exp)}\n` +
        '**Jak go użyć:** otwórz Hammer Launcher → **Sklep → „Hammer+ i młotki” → „Mam kod”** → wklej kod → **Użyj kodu**. Działa tylko na tym koncie Minecraft.\n' +
        `-# Numer zamówienia \`${order.id}\` · zapłacono ${money(order.amount / unit())} · płatność online (Stripe). Kod znajdziesz też na stronie launchera po zalogowaniu.`,
    ),
  );
  const invite = roleState === 'not-member' ? inviteOf() : null;
  if (roleState === 'added' || roleState === 'kept') c.addTextDisplayComponents(text(`${e(guild, 'check')} Masz też rangę **💎 Hammer+** na naszym serwerze Discord – będzie Twoja, dopóki działa Hammer+.`));
  else if (invite) c.addTextDisplayComponents(text(`**💎 Ranga Hammer+:** dołącz do naszego serwera Discord – zaraz po wejściu dostaniesz ją automatycznie.`));
  const buttons = [invite && linkBtn(invite, 'Dołącz do serwera', ce(guild, 'group')), plusPage() && linkBtn(require('./launcherinfo').page('hammer-plus'), 'Strona launchera', ce(guild, 'cart'))].filter(Boolean); // the Hammer+ page: „Twoje kody” are there
  if (buttons.length) c.addActionRowComponents(row(...buttons));
  return v2(c);
}

/**
 * A paid Hammer+ order → the code for the buyer's Minecraft account. Time is added after a Hammer+ that is still
 * running on that account. The order keeps what the code was signed from (never the code), so the website can show
 * it again. Without Discord the code is issued and written down all the same – only the role, the DM and the log line
 * need it (the role comes with the next round of src/features/plusrole.js). While the bot does not even know its server
 * the order waits (plus.waiting) and deliverWaiting tries again: a code nobody wrote down never reached the launcher.
 * Never throws.
 */
async function deliverPlus(order) {
  if (order.kind !== 'plus' || order.status !== 'paid' || order.plus?.grantedAt || handing.has(order.id)) return;
  handing.add(order.id);
  try {
    const hp = require('./hammerplus');
    const guild = guildOf();
    const guildId = guildIdOf();
    const { waiting, ...p } = order.plus;
    if (!guildId) {
      if (!waiting) setDelivery(order, { plus: { ...p, waiting: true }, delivery: `Płatność przeszła – Hammer+ dla konta ${p.nick} przyjdzie samo za kilka minut.` });
      console.warn(`[website] Hammer+ dla ${order.id}: bot nie zna jeszcze swojego serwera Discord – wydam go, gdy się połączy.`);
      return;
    }
    const now = order.paidAt ?? Date.now();
    // Bought in the launcher's Sklep: the buyer is the Minecraft account ('mc:<uuid>') – no Discord account, so no DM and
    // no role; the launcher picks the code up by itself (GET /api/launcher/plus with the account's Minecraft sign-in).
    const fromLauncher = launcherBuyer(order);
    const buyer = fromLauncher ? `Hammer Launcher (konto \`${p.nick}\`)` : `<@${order.userId}>`;
    const until = hp.runningUntil(guildId, p.mc, now); // seconds | 0 (forever) | null
    const extra = until ? Math.ceil((until * 1000 - now) / DAY_MS) : 0;
    const days = p.days === 0 || until === 0 ? 0 : Math.min(hp.MAX_DAYS, p.days + extra);
    let granted;
    try {
      granted = hp.grantKnown(guildId, { mc: p.mc, nick: p.nick, days, by: order.userId, now, source: fromLauncher ? 'launcher' : 'website', discordId: fromLauncher ? null : order.userId });
    } catch (err) {
      console.warn(`[website] Hammer+ dla ${order.id}:`, err.message);
      setDelivery(order, { plus: p, delivery: `Płatność przeszła – kod Hammer+ dla konta ${p.nick} wystawi zespół ${config.brand.name}. Napisz do nas na Discordzie i podaj numer zamówienia ${order.id}.` });
      if (guild) await sendLog(guild, { embeds: [logEmbed(COLORS.danger ?? COLORS.warning, fromLauncher ? '🔨 Hammer+ z launchera – brak kodu' : '🌐 Hammer+ ze strony – brak kodu', guild.client.user).setDescription(`Zamówienie \`${order.id}\` od ${buyer} jest **opłacone** (${money(order.amount / unit())}), ale kod dla \`${p.nick}\` nie został wystawiony: ${truncate(err.message, 300)}\nWystaw go ręcznie: \`/hammerplus nadaj nick:${p.nick} dni:${p.days}\`.`)] }).catch(() => null);
      return;
    }
    const { code, record } = granted;
    setDelivery(order, {
      plus: { ...p, grantDays: days, grantedAt: now, exp: record.exp, codeId: record.id }, // the website shows this same code again
      delivered: true,
      delivery: fromLauncher
        ? `Hammer+ dla konta ${record.nick} jest gotowy – Hammer Launcher włączy go sam w ciągu chwili (na tym koncie Minecraft).`
        : `Kod Hammer+ dla konta ${record.nick} jest gotowy – znajdziesz go na stronie launchera (strona Hammer+) i w wiadomości prywatnej na Discordzie. Wpisz go w Hammer Launcherze: Sklep → „Hammer+ i młotki” → „Mam kod”.`,
    });
    if (fromLauncher) require('./plusrole').given(p.mc).catch(() => null);
    const roleState = guild && !fromLauncher ? await require('./plusrole').sync(guild, order.userId).catch(() => 'failed') : null; // 💎 Hammer+ role
    const user = fromLauncher ? null : await client?.users?.fetch?.(order.userId).catch(() => null);
    const sent = fromLauncher ? null : await Promise.resolve()
      .then(() => user.send(plusDm(guild, order, code, record, roleState)))
      .then(() => true, () => false); // closed DMs, or not on the server: the website still shows the code
    setDelivery(order, { dm: sent }); // the thank-you screen says where else the code went
    if (guild) {
      await sendLog(guild, {
        embeds: [
          logEmbed(COLORS.success, fromLauncher ? '🔨 Hammer+ kupiony w launcherze' : '🌐 Hammer+ kupiony na stronie', guild.client.user).addFields(
            { name: 'Klient', value: buyer, inline: true },
            { name: 'Konto Minecraft', value: `\`${record.nick}\``, inline: true },
            { name: 'Ważny', value: hp.validity(record.exp), inline: true },
            { name: 'Kwota', value: money(order.amount / unit()), inline: true },
            { name: 'Zamówienie', value: `\`${order.id}\``, inline: true },
            fromLauncher
              ? { name: 'Kod', value: 'launcher włączy go sam (bez Discorda)', inline: true }
              : { name: 'Kod na DM', value: sent ? 'wysłany' : 'nie doszedł (zamknięte DM) – klient widzi go na stronie', inline: true },
            ...(fromLauncher ? [] : [{ name: 'Ranga 💎 Hammer+', value: { added: 'nadana', kept: 'już ją miał', 'not-member': 'nie jest na serwerze – dostanie ją po dołączeniu', failed: 'nie udało się nadać – sprawdź uprawnienia bota (Zarządzanie rolami)' }[roleState] ?? '—', inline: true }]),
          ),
        ],
      }).catch(() => null);
    }
  } finally {
    handing.delete(order.id);
  }
}

/** The Hammer+ orders that waited for the bot to know its server (deliverPlus) – handed out like a payment that came just now. */
async function deliverWaiting() {
  if (!webStore.isLoaded() || !guildIdOf()) return 0;
  const waiting = webStore.allOrders().filter((o) => o.kind === 'plus' && o.status === 'paid' && o.plus?.waiting && !o.plus.grantedAt);
  for (const order of waiting) await onPaid(order).catch((err) => console.warn(`[website] Hammer+ dla ${order.id}:`, err.message));
  return waiting.length;
}
hooks.every('plusWaiting', 5 * 60_000, () => deliverWaiting(), 10_000);

// ───────────── The admin panel (/admin) ─────────────
const levels = new Map(); // userId → { level, at } – asked on every request, so remembered for a moment

/** Who is this on the panel: 'owner' (the server's owner, OWNER_IDS), 'admin' (the bot's admins) or null. */
async function panelLevel(userId) {
  if (!userId) return null;
  if (env.ownerIds.includes(userId)) return 'owner';
  const guild = guildOf();
  if (!guild) return null;
  const known = levels.get(userId);
  if (known && Date.now() - known.at < 30_000) return known.level;
  const member = guild.members.cache.get(userId) ?? (await guild.members.fetch(userId).catch(() => null));
  const level = !member ? null : permissions.isOwner(member) ? 'owner' : permissions.isAdmin(member) ? 'admin' : null;
  if (levels.size > 500) levels.clear();
  levels.set(userId, { level, at: Date.now() });
  return level;
}

/**
 * The channel a post about the launcher goes to. On the Hammer Launcher server new versions have #aktualizacje and
 * news #aktualności; on the shop server both go under the launcher's card (#launcher), or to the announcements.
 */
function launcherChannel(guild, kind = 'news') {
  for (const key of [kind === 'release' ? 'updates' : 'news', 'launcher', 'announcements']) {
    const channel = guild.channels.cache.get(db.channelId(guild.id, key));
    if (channel?.isTextBased?.()) return channel;
  }
  return null;
}

/**
 * The admin panel publishes on Discord too: a news item, or a new version of the launcher (with the opt-in
 * announcements ping). → { url } of the message, or null when there is nowhere to post.
 */
async function announce({ kind, title, body, url, image }) {
  const guild = guildOf();
  const channel = guild && launcherChannel(guild, kind);
  if (!channel) return null;
  const release = kind === 'release';
  const c = container(COLORS.brand);
  const files = [];
  const key = release ? 'updates' : 'whats-new';
  if (image) c.addMediaGalleryComponents(gallery(image));
  else if (hasBanner(key)) {
    const file = banner(key);
    files.push(file);
    c.addMediaGalleryComponents(gallery(`attachment://${file.name}`));
  }
  const lead = release ? 'Nowa wersja jest już do pobrania. Zainstalowany launcher zaktualizuje się sam.' : '';
  c.addTextDisplayComponents(text(truncate(`# ${release ? '🚀 ' : ''}${title}\n${[lead, body].filter(Boolean).join('\n\n')}`, 3800)));
  c.addSeparatorComponents(divider());
  const roleId = release ? db.roleId(guild.id, 'pingUpdates') ?? db.roleId(guild.id, 'pingAnnouncements') : null; // 🚀 Aktualizacje where the server has it
  c.addTextDisplayComponents(text(`-# 🔨 Hammer Launcher · ${config.brand.name}${roleId ? ` · <@&${roleId}>` : ''}`));
  const link = url || plusPage();
  if (link) c.addActionRowComponents(row(linkBtn(link, release ? 'Pobierz launcher' : 'Otwórz', '🔗')));
  const sent = await channel.send(v2(c, { mentions: roleId ? { roles: [roleId] } : { parse: [] }, files }));
  if (channel.type === ChannelType.GuildAnnouncement) await sent.crosspost().catch(() => null);
  return { url: sent.url };
}

/** What happened in the panel → the log channel. */
/**
 * A line for the log channel. Młotki are written with the server's own coin emoji: a 🔨 after a number („150 🔨”)
 * always, every 🔨 of the line with `coin` (a line about the launcher's „Sklep” – elsewhere a 🔨 may stand for Hammer+).
 */
async function panelLog(textLine, { coin = false } = {}) {
  const guild = guildOf();
  if (guild) await sendLog(guild, { embeds: [logEmbed(COLORS.brand, '🌐 Panel admina', guild.client.user).setDescription(truncate(mlotki(guild, textLine, { amounts: !coin }), 1500))] }).catch(() => null);
}

const needGuild = () => {
  const guild = guildOf();
  if (!guild) throw Object.assign(new Error('Bot nie jest jeszcze na serwerze Discord.'), { status: 503 });
  return guild;
};

/** The same for what is kept in db.json only (Hammer+ codes): Discord itself does not have to be there. */
const needGuildId = () => guildIdOf() ?? needGuild().id;

/** Hammer+ for the panel and the checkout – the same functions /hammerplus uses. */
const panelPlus = {
  /** Codes can be issued and read now (the bot knows its server) – src/web/offerpay.js waits with what is paid until then. */
  ready: () => Boolean(guildIdOf()),
  lookup: (nick) => require('./hammerplus').lookup(nick),
  grant: ({ nick, days, by }) => require('./hammerplus').grant(needGuildId(), { nick, days, by }),
  /** The newest issued codes (limit: Infinity – every one kept, for the panel's pages and search). */
  recent: (limit = 50) => {
    const id = guildIdOf();
    return id ? require('./hammerplus').recent(id, limit).map((r) => ({ id: r.id, nick: r.nick, exp: r.exp, by: r.by ?? null, at: r.at, source: r.source ?? null, ...(r.takenAt && { takenAt: r.takenAt }) })) : [];
  },
  inspect: (code) => {
    const r = require('./hammerplus').inspect(needGuildId(), code);
    return { valid: r.valid, message: r.message, nick: r.record?.nick ?? null, mc: r.payload?.mc ?? null, exp: r.payload?.exp ?? null };
  },
  active: () => {
    const id = guildIdOf();
    return id ? require('./hammerplus').activeAccounts(id) : 0;
  },
  /** The account (UUID, 32 hex digits) has Hammer+ running – it gets the H+ badge in the game's player list. */
  running: (mc) => {
    const id = guildIdOf();
    return Boolean(id) && require('./hammerplus').runningUntil(id, mc) !== null;
  },
  /** Everybody whose Hammer+ runs now: Map(account → nickname | null) – for the badge that is seen whatever they play on. */
  holders: () => {
    const id = guildIdOf();
    return id ? require('./hammerplus').holders(id) : new Map();
  },
  /** When the account's Hammer+ ends: unix seconds, 0 = never, null = none running. */
  until: (mc) => {
    const id = guildIdOf();
    return id ? require('./hammerplus').runningUntil(id, mc) : null;
  },
  /** A code that runs longer than `exp` for the account (the launcher picks it up by itself) → { code, exp, until } | null. */
  freshCode: (mc, exp) => {
    const id = guildIdOf();
    return id ? require('./hammerplus').freshCode(id, mc, exp) : null;
  },
  /**
   * Hammer+ from an offer bought in the launcher (src/web/offers.js): { mc, nick, days } stacks on the account's running
   * Hammer+ like a purchase (days 0 = forever); { mc, nick, until } (ms) makes it reach at least that moment – a
   * subscription's paid month. → { code, record, until } | { covered: true, until } (it runs that long already); until
   * in ms, 0 = forever.
   */
  give: ({ mc, nick, days = null, until = null, source = 'offer', by = 'offer' }) => {
    const hp = require('./hammerplus');
    const guildId = needGuildId();
    const now = Date.now();
    const running = hp.runningUntil(guildId, mc, now); // seconds | 0 (forever) | null
    if (running === 0) return { covered: true, until: 0 };
    let grant;
    if (until != null) {
      if (running && running * 1000 >= until) return { covered: true, until: running * 1000 };
      grant = Math.min(hp.MAX_DAYS, Math.max(1, Math.ceil((until - now) / DAY_MS)));
    } else {
      const extra = running ? Math.ceil((running * 1000 - now) / DAY_MS) : 0;
      grant = days === 0 ? 0 : Math.min(hp.MAX_DAYS, days + extra);
    }
    const got = hp.grantKnown(guildId, { mc, nick, days: grant, by, now, source });
    require('./plusrole').given(mc).catch(() => null); // 💎 Hammer+ on Discord
    return { ...got, until: got.record.exp ? got.record.exp * 1000 : 0 };
  },
  /** A launcher holds this code, with this Discord account on its computer → the 💎 Hammer+ role's state (plusrole.held). */
  hold: (payload, discord) => require('./plusrole').held(payload, discord),
  /** The account's code was removed from a launcher: the role goes (plusrole.released). */
  release: (payload) => require('./plusrole').released(payload),
  /** Hammer+ taken from an account by the owner → { until: what it had } | null (it has none). */
  take: (mc) => require('./plusrole').taken(needGuildId(), mc),
  /** When it was taken from the account last (ms) | null – its launcher then asks about the code it holds. */
  takenAt: (mc) => {
    const id = guildIdOf();
    return id ? require('./hammerplus').takenAt(id, mc) : null;
  },
  /** Hammer+ from a gift code (src/web/giftcodes.js) – once per use, added to the time the account still has. */
  gift: ({ mc, nick, days, ref, now }) => {
    const got = require('./hammerplus').grantOnce(needGuildId(), { mc, nick, days, ref, now, source: 'gift' });
    if (!got.again && !got.had) require('./plusrole').given(mc).catch(() => null); // 💎 Hammer+ on Discord
    return got;
  },
  /** A launcher signed in to this Minecraft account named the Discord app beside it (plusrole.seen). */
  seen: (mc, discord) => require('./plusrole').seen(mc, discord),
};

/**
 * „Zaproś znajomego” on the website: the days kept as a balance become a code (src/features/referrals.js) – and the
 * contact address hears about it, like about a purchase (never the code itself).
 */
const panelReferrals = {
  /** A referred friend signed in in Hammer Launcher: +1 day of Hammer+ for whoever referred them (20 młotki with Hammer+ forever). */
  reward: (referrerId, friendId, account) => require('./referrals').onLauncherSignIn(referrerId, friendId, account),
  /** This Discord account has Hammer+ forever – the page speaks of młotki. */
  forever: (userId) => require('./referrals').hasForever(userId),
  claim: async (user, nick) => {
    const granted = await require('./referrals').claim(user, nick);
    if (mail.ready()) {
      mail.send({
        subject: granted.hammers ? `[Polecenia] Odebrano ${granted.days} dni jako ${granted.hammers} młotków – ${granted.nick}` : `[Polecenia] Odebrano ${granted.days} dni Hammer+ – ${granted.nick}`,
        text: [`Ktoś odebrał nagrodę z programu „Zaproś znajomego” na stronie ${config.brand.name}.`, '', `Konto Minecraft: ${granted.nick}`, `Odebrane dni: ${granted.days}`, ...(granted.hammers ? [`Konto ma Hammer+ na zawsze – zamiast dni: ${granted.hammers} młotków (w portfelu teraz ${granted.balance})`] : [`Hammer+ na tym koncie: ${granted.until ? `do ${plDateTime(granted.until)}` : 'na zawsze'}`]), `Kto: ${accountText(user.id)}`, `Kiedy: ${plDateTime(Date.now())}`, ...panelLink('plus')].join('\n'),
      });
    }
    return granted;
  },
};

/** Player profiles and the screenshot contest on Hammer Launcher's site (src/features/profiles.js). */
const panelProfiles = {
  changed: (ids) => require('./profiles').changed(ids),
  prize: (prize) => require('./profiles').contestPrize(prize),
  gift: (gift) => require('./profiles').contestGift(gift),
};

/** „Wyzeruj statystyki” in the admin panel: the Discord „📥 Pobrania” channel shows the 0 right away, not at the next round. */
const statsReset = () => (client ? require('./stats').updateStatChannels(client, { keys: ['statDownloads'] }) : null);
/** „Motyw sezonowy” changed in the panel: the Discord server's icon and name follow at once (src/features/season.js). */
// „Zgłoś błąd” and the gallery from the launcher (src/web/community.js) → Discord (src/features/bugreports.js).
const bugReport = (report, file) => require('./bugreports').deliver(guildOf(), report, file);
const galleryAdded = (picture) => require('./bugreports').galleryNotice(guildOf(), picture);
const chatReported = (entry) => require('./bugreports').chatNotice(guildOf(), entry);
const seasonChanged = () => (guildOf() ? require('./season').syncAndLog(guildOf()) : null);
const seasonDiscord = () => require('./season').discordInfo(guildOf());

/**
 * „Start od zera (przed premierą)” in the admin panel (the data is gone already – src/web/admin.js): Discord shows it
 * right away – the „📥 Pobrania” channel, the #ranking card, no closed ticket left with its buttons but without its
 * record (their transcripts stay where they were posted), and the 💎 Hammer+ role off those whose codes were on the
 * list (the codes themselves keep working in the launcher).
 */
async function startOver({ closedChannels = [] } = {}) {
  if (!client) return;
  await statsReset()?.catch(() => null);
  for (const guild of client.guilds.cache.values()) await panels.refresh(guild, 'leaderboard').catch(() => null);
  for (const { guildId, channelId } of closedChannels) {
    const channel = client.guilds.cache.get(guildId)?.channels.cache.get(channelId);
    if (channel && !db.getTicket(channelId)) await channel.delete('Start od zera – zamknięty ticket z testów').catch(() => null);
  }
  const guild = guildOf();
  if (guild) await require('./plusrole').syncAll(guild).catch(() => null);
}

// ───────────── The website's contact form → the team ─────────────
/**
 * A message from the Kontakt page (src/web/contact.js) → a card on the team's chat (#💼 czat-zespołu), or in the
 * server log where there is no such channel. Nobody is pinged, and what the visitor typed is shown as plain text:
 * no markdown, no hidden links.
 */
async function contactCard(message) {
  const guild = guildOf();
  if (!guild) return null;
  const safe = (value, max) => escapeMarkdown(truncate(String(value ?? ''), max), { maskedLink: true, heading: true, bulletedList: true, numberedList: true });
  const account = message.user ? `<@${message.user.id}> (${safe(message.user.username ?? message.user.name, 40)})` : 'niezalogowany';
  const quoted = safe(message.text, 1200).split('\n').map((l) => `> ${l}`).join('\n');
  const c = container(COLORS.brand);
  c.addTextDisplayComponents(text(`## ${e(guild, 'mail')} Nowa wiadomość ze strony\n**Temat:** ${require('../web/contact').topicLabel(message.topic)}\n**Od:** ${safe(message.name, 60)} · \`${message.email}\`\n**Discord:** ${account}`));
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(text(truncate(quoted, 3200)));
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(text('-# Odpisz na adres nadawcy – cała wiadomość i przycisk „Odpowiedz” są w panelu admina, w zakładce Wiadomości.'));
  if (/^https?:\/\//.test(env.web.publicUrl)) c.addActionRowComponents(row(linkBtn(`${env.web.publicUrl}/admin#wiadomosci`, 'Otwórz w panelu', ce(guild, 'mail'))));
  const payload = v2(c); // (v2: no mention in it notifies anybody)
  const chat = guild.channels.cache.get(db.channelId(guild.id, 'staffChat') ?? '');
  const sent = chat?.isTextBased?.() ? await chat.send(payload).catch(() => null) : null;
  return sent ?? sendLog(guild, payload);
}

// ───────────── The panel's „Ogłoszenia” tab: announcements on #📢 ogłoszenia ─────────────
const panelProblem = (status, message) => Object.assign(new Error(message), { status });
/** #📢 ogłoszenia (the channel key /build gives it) – null when the server has none. */
function announcementsChannel(guild) {
  const channel = guild?.channels.cache.get(db.channelId(guild.id, 'announcements') ?? '');
  return channel?.isTextBased?.() ? channel : null;
}
/** The 📢 Ogłoszenia role people pick to get pinged about announcements. */
const announcementsRole = (guild) => (guild ? guild.roles.cache.get(db.roleId(guild.id, 'pingAnnouncements') ?? '') ?? null : null);

/** The same card as /ogloszenie (src/features/announce.js buildPanelAnnouncement), posted and crossposted by the bot. */
const panelAnnouncements = {
  /** For the tab: where it goes, the ping role, how many people @everyone reaches, the bot (the preview) and the kinds. */
  info: () => {
    const guild = guildOf();
    const channel = announcementsChannel(guild);
    const role = announcementsRole(guild);
    const me = guild?.client?.user;
    return {
      channel: channel ? { id: channel.id, name: channel.name, url: channel.url, announcement: channel.type === ChannelType.GuildAnnouncement } : null,
      role: role ? { id: role.id, name: role.name } : null,
      members: guild?.memberCount ?? null,
      brand: config.brand.name, // the card's footer
      bot: me ? { name: guild.members?.me?.displayName ?? me.username ?? config.brand.name, avatar: me.displayAvatarURL?.({ extension: 'png', size: 64 }) ?? null } : null,
      kinds: require('./announce').panelKinds(),
    };
  },
  /** The banner picture of a kind – the panel's preview shows it. */
  bannerFile: (kind) => {
    const key = require('./announce').panelKind(kind) && require('./announce').kindBanner(kind);
    return key ? require('../lib/theme').bannerPath(key) : null;
  },
  /** → { url, channelId, messageId, crossposted } */
  post: async ({ title, text: message, kind, image, button, ping, banner: withBanner, by }) => {
    const guild = needGuild();
    const channel = announcementsChannel(guild);
    if (!channel) throw panelProblem(409, 'Na serwerze nie ma kanału #📢 ogłoszenia – dodaj go na Discordzie komendą /zbuduj tylko:update.');
    if (ping === 'role' && !announcementsRole(guild)) throw panelProblem(409, 'Na serwerze nie ma roli 📢 Ogłoszenia – wybierz inny ping albo dodaj ją komendą /zbuduj tylko:update.');
    const payload = require('./announce').buildPanelAnnouncement(guild, `<@${by}>`, { title, text: message, kind, image, button, ping, banner: withBanner });
    const sent = await channel.send(payload).catch((err) => {
      throw panelProblem(502, `Discord nie przyjął ogłoszenia: ${truncate(err.message, 200)}`);
    });
    // An announcement channel: published to the servers that follow it too.
    const crossposted = channel.type === ChannelType.GuildAnnouncement ? Boolean(await sent.crosspost().catch(() => null)) : false;
    return { url: sent.url, channelId: channel.id, messageId: sent.id, crossposted };
  },
  /** Takes the message off Discord → false when it was gone already. */
  remove: async ({ channelId, messageId }) => {
    const guild = needGuild();
    const channel = guild.channels.cache.get(channelId);
    const message = channel?.messages ? await channel.messages.fetch(messageId).catch(() => null) : null;
    if (!message) return false;
    await message.delete().catch((err) => {
      throw panelProblem(502, `Nie udało się usunąć wiadomości z Discorda: ${truncate(err.message, 200)}`);
    });
    return true;
  },
};

/** The featured servers for the panel – the same list /featured edits. */
const panelFeatured = {
  list: () => featuredServers(),
  bump: () => featuredBump(),
  add: (fields, by) => require('./featured').add(needGuild().id, { ...fields, addedBy: by }),
  remove: (id) => require('./featured').remove(needGuild().id, id),
};

/**
 * The panel's „Partnerstwa” tab and the website's „Partnerzy” page (src/features/partners.js) – the Hammer Launcher
 * server only. logo: { buffer, type } from the panel's upload, null to take it off, undefined to keep it.
 */
const panelPartners = {
  info: () => require('./partners').status(guildOf()),
  list: () => (guildOf() ? require('./partners').panelList(guildOf()) : []),
  publicList: () => (guildOf() ? require('./partners').publicList(guildOf().id) : []),
  add: (fields, by, logo) => require('./partners').add(needGuild(), fields, by, { logo }),
  update: (id, fields, by, logo) => require('./partners').update(needGuild(), id, fields, by, { logo }),
  /** A partner's row as the panel lists it. */
  row: (partner) => require('./partners').panelRow(guildOf(), partner),
  /** 'start' | 'end' → the card on #📢 ogłoszenia (no ping) → { url, channelId, messageId, crossposted, title } */
  announce: (partner, what, by) => require('./partners').announce(needGuild(), partner, what, by),
  /** „Bump”: a new post on top with one ping → { partner, warning, pinged } | null (no such partner) */
  bump: (id) => require('./partners').bump(needGuild(), id),
  /** A streamer's Discord account (null: nobody) → { partner, role, name } | null (no such streamer) */
  member: (id, member, by) => require('./partners').member(needGuild(), id, member, by),
  remove: (id, opts) => require('./partners').remove(needGuild(), id, opts),
  dropLogo: (name) => require('./partners').dropLogo(name),
};

/**
 * 🎬 Kody twórców (the panel's „Kody” tab, src/features/creatorCodes.js): the creator's Discord account picked by nick,
 * the DM with the code's details, the note after each purchase. The DMs answer true / false (delivered or not).
 */
const panelCreators = {
  search: (query) => require('./creatorCodes').search(guildOf(), query),
  resolve: (value) => require('./creatorCodes').resolve(guildOf(), value),
  details: (promo, change) => require('./creatorCodes').details(guildOf(), promo, { currency: currency(), site: env.web.publicUrl, plans: webStore.plusPlans(), packs: require('../web/shop').packs(), change }),
  purchase: (promo, order, reward) => require('./creatorCodes').purchase(guildOf(), promo, order, { plans: webStore.plusPlans(), reward }),
};

/**
 * /admin → „Media” (src/web/mediaadmin.js → src/features/media.js): the 🎬 Media creators with their accounts on video
 * platforms, the films waiting for the team, approve / reject.
 */
const panelMedia = {
  overview: async () => (guildOf() ? require('./media').overview(guildOf()) : { connected: false, creators: [], pending: [], recent: [], platforms: [], waiting: null }),
  search: (query) => require('./creatorCodes').search(guildOf(), query),
  save: (body, by) => require('./media').panelSave(needGuild(), body, { by }),
  remove: (id, opts) => require('./media').panelRemove(needGuild(), id, opts),
  decide: (id, status, by) => require('./media').decide(needGuild(), id, status, { by }),
  kind: (id, kind) => require('./media').setKind(needGuild(), id, kind),
  terms: (id) => require('./media').creatorOf(needGuild().id, id)?.terms ?? null,
  cleanTerms: (raw) => require('./media').cleanTerms(raw),
};

/**
 * „Powiadomienia” from Hammer AI (src/features/pingsdm.js): the list by DM to every member with a role (slowly, once per
 * person) and a card with the „Wybierz powiadomienia” button on a channel.
 */
const panelPings = {
  roles: async () => (guildOf() ? require('./pingsdm').roles(guildOf()) : []),
  channels: () => (guildOf() ? require('./pingsdm').channels(guildOf()) : []),
  findRole: (wanted) => (guildOf() ? require('./pingsdm').findRole(guildOf(), wanted) : null),
  findChannel: (wanted) => (guildOf() ? require('./pingsdm').findChannel(guildOf(), wanted) : null),
  preview: async (wanted, opts) => (guildOf() ? require('./pingsdm').preview(guildOf(), wanted, opts) : null),
  status: () => (guildOf() ? require('./pingsdm').status(guildOf()) : null),
  start: (fields) => require('./pingsdm').start(needGuild(), fields),
  stop: () => require('./pingsdm').stop(needGuild()),
  post: (fields) => require('./pingsdm').post(needGuild(), fields),
};

/**
 * The panel's „Połączenia” card (src/web/connections.js → src/features/serverhealth.js): is the bot on its server, what
 * the server is missing (emojis, roles, channels), and the „Wgraj brakujące emotki” button – the sync of
 * `/zbuduj tylko:emojis`.
 */
const panelDiscord = {
  status: () => require('./serverhealth').status(guildOf()),
  syncEmojis: (by) => require('./serverhealth').syncEmojis(needGuild(), by),
};

/**
 * „Giveawaye na Discordzie” for the panel and Hammer AI – the very functions /giveaway uses (src/features/giveaways.js).
 * The HTTP side (src/web/admin.js) has checked who asks and cleaned the fields; channels and roles come as ids or names.
 */
const panelGiveaways = {
  /**
   * wanted: { q, page, limit } – the panel's list a page at a time (giveaways.overviewPage: every ended giveaway can be
   * found); then `giveaways` is that page and items / total / page / pages come along. Left out (Hammer AI): the running
   * ones and the newest 12 ended, as always.
   */
  info: async (wanted = null) => {
    const guild = guildOf();
    const nothing = wanted ? { items: [], total: 0, page: 1, pages: 1, limit: wanted.limit, q: wanted.q } : {};
    if (!guild) return { connected: false, giveaways: [], channels: [], roles: [], canHammers: false, maxHammers: 0, standard: null, ...nothing };
    const giveaways = require('./giveaways');
    const pingsdm = require('./pingsdm');
    const standard = db.channelId(guild.id, 'giveaways');
    const listed = wanted ? await giveaways.overviewPage(guild, wanted) : null;
    return {
      connected: true,
      giveaways: listed ? listed.items : await giveaways.overview(guild),
      ...listed,
      channels: pingsdm.channels(guild),
      roles: [...guild.roles.cache.values()].filter((r) => r.id !== guild.id && !r.managed && !/^━/.test(r.name)).sort((a, b) => (b.position ?? 0) - (a.position ?? 0)).map((r) => ({ id: r.id, name: r.name })),
      standard: standard && guild.channels.cache.has(standard) ? standard : null,
      canHammers: giveaways.hammersReady(),
      maxHammers: giveaways.MAX_HAMMERS,
      // „Tylko Minecraft premium” can be checked: the linked accounts live with the website
      premium: giveaways.premiumReady(),
      invites: config.invites.enabled !== false,
      pingRole: Boolean(db.roleId(guild.id, 'pingGiveaways')),
    };
  },
  /** May this person run giveaways – 👑 CEO or 🔱 Co-CEO (the server's owner and OWNER_IDS count as CEO)? */
  allowed: async (userId) => {
    if (!userId) return false;
    if (env.ownerIds.includes(userId)) return true;
    const guild = guildOf();
    if (!guild) return false;
    const member = guild.members.cache.get(userId) ?? (await guild.members.fetch(userId).catch(() => null));
    return permissions.isLeader(member);
  },
  find: (query) => (guildOf() ? require('./giveaways').find(guildOf().id, query) : null),
  findChannel: (wanted) => (guildOf() ? require('./pingsdm').findChannel(guildOf(), wanted) : null),
  findRole: (wanted) => (guildOf() && String(wanted ?? '').trim() ? require('./pingsdm').findRole(guildOf(), wanted) : null),
  start: async ({ prize, durationMs, endsAt = null, winners, description, channel, requiredRole, minInvites, ping, plusDays, hammers, rewards = null, asCode = false, premiumOnly = false, by }) => {
    const guild = needGuild();
    const giveaways = require('./giveaways');
    const bad = (message) => Object.assign(new Error(message), { status: 400 });
    const target = channel ? guild.channels.cache.get(require('./pingsdm').findChannel(guild, channel)?.id) : null;
    if (channel && !target) throw bad('Nie ma takiego kanału albo bot nie może na nim pisać – wybierz kanał z listy.');
    const role = requiredRole ? guild.roles.cache.get(require('./pingsdm').findRole(guild, requiredRole)?.id) : null;
    if (requiredRole && !role) throw bad('Nie ma takiej roli – wybierz rolę z listy.');
    // Picked prizes: giveaways.start checks them and names the giveaway after them when the name is empty.
    const name = prize || (rewards ? '' : giveaways.prizeName({ hammers, plusDays }));
    if (!name && !rewards) throw bad('Wpisz, co można wygrać – albo podaj młotki lub Hammer+, wtedy nagroda nazwie się sama.');
    const { gw, message } = await giveaways.start(guild, { id: by }, { prize: name, durationMs, endsAt, winners, description, channel: target, requiredRole: role, minInvites, ping, plusDays, hammers, rewards, asCode, premiumOnly });
    return { gw, url: message?.url ?? null };
  },
  /**
   * „Edytuj” on a running giveaway: only the keys given change (giveaways.edit checks them); requiredRole '' = everyone
   * may join, a name or id = that role. → { gw, changes }
   */
  edit: async (id, { requiredRole, ...wanted } = {}, by = null) => {
    const guild = needGuild();
    const giveaways = require('./giveaways');
    const gw = giveaways.find(guild.id, id);
    if (!gw) throw Object.assign(new Error('Nie ma takiego giveawayu – odśwież listę.'), { status: 404 });
    if (requiredRole !== undefined) {
      const role = requiredRole ? guild.roles.cache.get(require('./pingsdm').findRole(guild, requiredRole)?.id) : null;
      if (requiredRole && !role) throw Object.assign(new Error('Nie ma takiej roli – wybierz rolę z listy.'), { status: 400 });
      wanted.requiredRole = role;
    }
    return giveaways.edit(guild, gw, wanted, { by });
  },
  end: async (id) => {
    const guild = needGuild();
    const giveaways = require('./giveaways');
    const gw = giveaways.pick(guild.id, id);
    return { gw, winners: await giveaways.end(guild, gw) };
  },
  reroll: async (id, { winners = 1, premium = false } = {}) => {
    const guild = needGuild();
    const giveaways = require('./giveaways');
    const gw = giveaways.pick(guild.id, id, { reroll: true });
    // „Losuj za osoby bez premium”: only the winners without a linked Minecraft account are replaced
    if (premium) return { gw, ...(await giveaways.rerollPremium(guild, gw)) };
    return { gw, winners: await giveaways.end(guild, gw, { reroll: true, count: winners }) };
  },
};

/** The opened ticket: the "paid on the website" notice, then instant delivery – like an order paid with store balance. */
async function onOrderPlaced({ guild, channel, ticket }) {
  if (!channel || ticket?.order?.paidWith !== 'website') return;
  const delivery = require('./delivery');
  const autopay = require('./autopay');
  const order = ticket.order;
  const instant = delivery.deliverable(guild.id, ticket);
  const pings = instant ? { users: [], roles: [] } : autopay.pingsFor(guild, ticket);
  const who = [...pings.users.map((id) => `<@${id}>`), ...pings.roles.map((id) => `<@&${id}>`)].join(' ');
  const ask = instant ? ' 📦 Produkt zostanie dostarczony automatycznie.' : who ? ` ${who} – prosimy o dostawę.` : '';
  await channel.send(notice(COLORS.success, `🌐 **Opłacone na stronie – ${money(order.total)}** (płatność online) za zamówienie \`#${pad(ticket.number)}\` · \`${order.web?.orderId ?? '—'}\`.${ask}`, { mentions: pings })).catch(() => null);
  await sendLog(guild, {
    embeds: [
      logEmbed(COLORS.success, '🌐 Opłacone na stronie', guild.client.user).addFields(
        { name: 'Ticket', value: `${channel} (\`#${pad(ticket.number)}\`)`, inline: true },
        { name: 'Klient', value: `<@${ticket.ownerId}>`, inline: true },
        { name: 'Kwota', value: money(order.total), inline: true },
        { name: 'Stripe', value: `\`${truncate(order.web?.stripe ?? '—', 100)}\``, inline: true },
      ),
    ],
  }).catch(() => null);
  if (!instant) return;
  const done = await delivery.deliverPaid(channel, db.getTicket(channel.id), { amount: order.total }).catch((err) => {
    console.warn('[website] dostawa:', err.message);
    return false;
  });
  if (done && order.web?.orderId) {
    webStore.updateOrder(order.web.orderId, { delivered: true, delivery: `Dostarczone! Twój produkt czeka w tickecie #${pad(ticket.number)} na Discordzie HammerShop i w Twoich wiadomościach prywatnych.` });
  }
  if (!done) {
    const team = autopay.pingsFor(guild, ticket);
    const mention = [...team.users.map((id) => `<@${id}>`), ...team.roles.map((id) => `<@&${id}>`)].join(' ');
    await channel.send(notice(COLORS.warning, `⚠️ Nie udało się dostarczyć produktu automatycznie${mention ? ` – ${mention}, prosimy o ręczną dostawę` : ' – sprzedawca dostarczy go ręcznie'}.`, { mentions: team })).catch(() => null);
  }
}

/** Someone who paid on the website before joining: their order opens now. */
async function onMemberAdd(member) {
  if (guildOf()?.id !== member.guild.id) return;
  for (const order of webStore.ordersOf(member.id)) if (order.waitingForMember && !order.handedOver) await handOver(order);
}

// ───────────── Start ─────────────
let inviteTimer = null;
/**
 * Starts the website. Normally once Discord is ready; when Discord cannot be reached at the start (src/index.js) –
 * without it: pages, news, updates and the installer do not need Discord, and what does (the admin panel, adding
 * members, the Hammer+ role) answers "not connected yet" until the bot is in. Called again once Discord is ready.
 */
function start(c) {
  client = c;
  if (!env.web.enabled) return;
  const appId = c?.application?.id ?? c?.user?.id ?? null;
  if (appId) webAuth.setClientId(appId);
  if (appId && !inviteTimer) {
    checkInvite(guildOf(), { force: true }).catch(() => null);
    inviteTimer = setInterval(() => checkInvite(guildOf()).catch(() => null), INVITE_CHECK_MS);
    inviteTimer.unref?.();
  }
  if (server) return;
  webStore.load();
  if (require('../lib/profile').launcher) require('../web/chat').start(); // „Czat ze znajomymi”: messages older than 30 days go, every hour
  process.once('exit', () => {
    try {
      webStore.flush();
    } catch (err) {
      console.warn('💾 Nie udało się zapisać bazy strony przy zamykaniu:', err.message);
    }
  });
  server = createWebServer({ catalog, info: () => ({ invite: inviteOf() }), invitesPaused: () => invitesPaused(), ownInviteFailing, onPaid, receipt: buyerMail, onLogin, isMember, currency, featured: featuredForLauncher, level: panelLevel, announce, log: panelLog, plus: panelPlus, featuredAdmin: panelFeatured, referrals: panelReferrals, profiles: panelProfiles, announcements: panelAnnouncements, partners: panelPartners, creators: panelCreators, pings: panelPings, media: panelMedia, discord: panelDiscord,
    giveaways: panelGiveaways, contact: contactCard, statsReset, startOver, seasonChanged, seasonDiscord, bugReport, galleryAdded, chatReported, shopBought });
  server.on('error', (err) => {
    console.warn(`🌐 Strona: nie można użyć portu ${env.web.port} (${err.code ?? err.message}) – bot działa dalej bez niej.`);
    server = null;
  });
  // „Status usług” (src/web/status.js): Hammer Launcher's site checks Microsoft, Mojang, Modrinth and Fabric every 2–3
  // minutes for its /status page and the Discord alarm (src/features/statusalarm.js). Started here and nowhere else:
  // only now is web.json loaded – a round before that would save an empty status over the stored week. It stops with
  // the server (a test that closes the site leaves no timer behind; the timers never keep the process alive anyway).
  if (require('../lib/profile').launcher) {
    const serviceStatus = require('../web/status');
    serviceStatus.start();
    server.on('close', () => serviceStatus.stop());
    // names of players' servers (src/web/serveraddress.js): the forgotten ones go back, the panel learns whether the key works
    const addresses = require('../web/serveraddress');
    const look = () => addresses.sweep().catch((err) => console.warn('[adresy]', err.message));
    const soon = setTimeout(look, 20_000);
    const often = setInterval(look, 6 * 3_600_000);
    soon.unref?.();
    often.unref?.();
    server.on('close', () => (clearTimeout(soon), clearInterval(often)));
    // the old „TikTok” tab of Hammer AI: its token goes, its films stay with a list (src/web/tiktokretired.js)
    try {
      const left = require('../web/tiktokretired').retireTikTok(db.dataDir);
      if (left) console.log(`🎵 TikTok: zakładka usunięta – stary token skasowany${left.films ? `, ${left.films} filmów zostaje w data/tiktok/ (lista: filmy.json)` : ''}.`);
    } catch (err) {
      console.warn('🎵 TikTok: nie udało się posprzątać po starej zakładce:', err.message);
    }
  }
  server.listen(env.web.port, '0.0.0.0', () => {
    console.log(`🌐 Strona na porcie ${env.web.port}${env.web.publicUrl ? ` – ${env.web.publicUrl}` : ''}`);
    if (!env.web.publicUrl) console.warn('🌐 Strona: ustaw PUBLIC_URL w .env (adres, który otwierają ludzie) – bez niego logowanie przez Discord i płatności są wyłączone.');
    else if (!authReady()) console.warn('🌐 Strona: logowanie przez Discord jest wyłączone – ustaw DISCORD_CLIENT_SECRET (Developer Portal → OAuth2) i dodaj przekierowanie …/api/shop/auth/callback.');
    if (env.web.publicUrl && !paymentsReady()) console.warn('🌐 Strona: płatności są wyłączone – ustaw STRIPE_SECRET_KEY.');
    else if (paymentsTest()) console.warn('🌐 Strona: płatności działają w TRYBIE TESTOWYM Stripe (klucz sk_test_…) – nikt nie zapłaci naprawdę. Przed startem wpisz w .env klucz sk_live_… i STRIPE_WEBHOOK_SECRET z trybu produkcyjnego.');
  });
}

// First of all: the other features' start may take minutes (24 December: every partner moved to the forum) – the site, the
// launcher's backend and the numbers read from web.json must not wait for them.
hooks.on('ready', start, { first: true });
// The Cloudflare key was pasted into .env: tried at once, and the team's log says whether players get their names now.
hooks.on('envReload', async ({ applied = [] } = {}) => {
  if (!server || !require('../lib/profile').launcher || !applied.some((key) => /^(CLOUDFLARE_|SERVER_DOMAIN$)/.test(key))) return;
  const addresses = require('../web/serveraddress');
  await addresses.sweep().catch(() => null);
  const a = addresses.state();
  if (a.ready) await panelLog(a.ok ? `🏰 Klucz Cloudflare działa – serwery graczy dostają teraz adresy \`nazwa.${a.domain}\`` : `⚠️ Adresy serwerów graczy: ${a.text}`).catch(() => null);
});
hooks.on('discordLate', start); // Discord is not answering at the start – the site does not wait for it (src/index.js)
hooks.on('orderPlaced', onOrderPlaced);
hooks.on('memberAdd', (member) => onMemberAdd(member).catch((err) => console.warn('[website] dołączenie członka:', err.message)));
hooks.on('inviteDelete', (invite) => {
  const g = invite.guild && db.guild(invite.guild.id);
  if (g?.webInvite?.code === invite.code) {
    delete g.webInvite;
    db.save();
    ensureInvite(invite.guild).catch(() => null);
  }
});

module.exports = {
  catalog, featuredServers, featuredForLauncher, featuredBump, plain, tabOf, artOf, guildOf, ticketOrder, handOver, onPaid, onLogin, tooYoung, isMember, start, stop: () => server?.close(), _setClient: (c) => (client = c), _server: () => server,
  guildIdOf, deliverPlus, deliverWaiting, plusDm, panelLevel, announce, panelLog, panelPlus, panelFeatured, panelReferrals, panelProfiles, launcherChannel, checkInvite, inviteOf, invitesPaused, ownInviteFailing,
  panelAnnouncements, contactCard, purchaseMail, buyerMail, orderMails, plusCode, statsReset, startOver, panelPartners, panelCreators, panelPings, panelMedia, panelDiscord, seasonChanged, seasonDiscord, bugReport, galleryAdded,
  panelGiveaways,
};
