'use strict';

const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');

/**
 * Tiny JSON file database (data/db.json). Everything is kept in memory and written
 * to disk at most twice per second (atomic write via a temp file).
 */

// HS_DATA_DIR moves the data folder (NOX_DATA_DIR still works for setups from before the rename).
const DATA_DIR = process.env.HS_DATA_DIR || process.env.NOX_DATA_DIR || path.join(__dirname, '..', '..', 'data');
const FILE = path.join(DATA_DIR, 'db.json');

let state = { guilds: {}, tickets: {} };
let saveTimer = null;

/** A parsed db.json must be an object – "null" or a list is a damaged file too. */
function parse(text) {
  const data = JSON.parse(text);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('to nie jest obiekt JSON');
  return data;
}

// The file as it last was when it could be read (at the start, then refreshed once an hour while saving): what load()
// falls back to when db.json is damaged – cut off by a full disk or the hosting's crash.
const SPARE = `${FILE}.bak`;
const SPARE_EVERY = 3_600_000;
let diskGood = false; // db.json on disk is known to be whole (read at the start, or written by this process)
let spareAt = 0;
function keepSpare() {
  try {
    fs.copyFileSync(FILE, SPARE);
    spareAt = Date.now();
  } catch {
    // no spare copy this time
  }
}

function load() {
  flushAtExit();
  fs.mkdirSync(DATA_DIR, { recursive: true });
  diskGood = false;
  if (fs.existsSync(FILE)) {
    try {
      state = parse(fs.readFileSync(FILE, 'utf8'));
      diskGood = true;
      keepSpare();
    } catch (err) {
      const backup = `${FILE}.broken-${Date.now()}`;
      fs.copyFileSync(FILE, backup);
      let spare = null;
      try {
        spare = parse(fs.readFileSync(SPARE, 'utf8'));
      } catch {
        // no copy from an earlier start
      }
      console.error(
        `[db] Plik data/db.json (ustawienia serwera, tickety, kody Hammer+) jest uszkodzony: ${err.message}. Jego kopia: data/${path.basename(backup)}. ` +
          (spare
            ? 'Bot startuje z ostatniej dobrej kopii (data/db.json.bak) – sprawdź, czy niczego nie brakuje z ostatniej godziny.'
            : 'Nie ma wcześniejszej kopii – bot startuje PUSTY: nie zna kanałów ani ról serwera. Zatrzymaj go i przywróć data/db.json z kopii zapasowej (kanał z kopiami na Discordzie), potem uruchom ponownie.'),
      );
      state = spare ?? {};
    }
  }
  state.guilds ??= {};
  state.tickets ??= {};
}

function flush() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${FILE}.tmp`;
  // Onto the disk for real before it takes the old file's place: after the hosting's crash a file that was only "written"
  // can come back empty or cut off.
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeFileSync(fd, JSON.stringify(state, null, 2));
    try {
      fs.fsyncSync(fd);
    } catch {
      // a file system without fsync – the write itself is done
    }
  } finally {
    fs.closeSync(fd);
  }
  if (diskGood && Date.now() - spareAt > SPARE_EVERY) keepSpare(); // the whole file that is being replaced
  fs.renameSync(tmp, FILE);
  diskGood = true;
}

const RETRY_MS = 15_000;
function save(ms = 500) {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      flush();
    } catch (err) {
      console.error('[db] Nie udało się zapisać danych:', err.message);
      save(RETRY_MS); // a full disk may have room again – not only once somebody changes something
    }
  }, ms);
  saveTimer.unref?.();
}

/**
 * The process ends without the usual shutdown (src/index.js): „Wdróż” that restarts by ending it, the retry after Discord
 * did not answer, a crash. A change still waiting for its write goes onto the disk now – else a Hammer+ code or a claim
 * would be gone while the website's own file (which does the same) says it was handed out.
 */
let watching = false;
function flushAtExit() {
  if (watching) return;
  watching = true;
  process.once('exit', () => {
    if (!saveTimer || !fs.existsSync(DATA_DIR)) return;
    try {
      flush();
    } catch (err) {
      console.error('[db] Nie udało się zapisać danych przy zamykaniu:', err.message);
    }
  });
}

function defaultSettings() {
  const d = config.defaults;
  return {
    staffRoleIds: [],
    categoryId: null,
    closedCategoryId: null,
    logChannelId: null,
    transcriptChannelId: null,
    maxOpenTicketsPerUser: d.maxOpenTicketsPerUser ?? 2,
    autoCloseHours: d.autoCloseHours ?? 48,
    autoCloseWarningHours: d.autoCloseWarningHours ?? 24,
    pingStaffOnOpen: true,
  };
}

/** The raw guild record (created on first use). */
function guild(guildId) {
  if (!state.guilds[guildId]) {
    state.guilds[guildId] = { settings: defaultSettings(), counter: 0, blacklist: [] };
    save();
  }
  const g = state.guilds[guildId];
  g.settings = { ...defaultSettings(), ...g.settings };
  g.blacklist ??= [];
  g.panels ??= [];
  g.build ??= null;
  g.emojis ??= {};
  g.emojiArt ??= {}; // emoji name → hash of the picture it was uploaded with (a new picture replaces it)
  g.products ??= []; // see PRODUCT below
  g.vouches ??= []; // { n, userId, rating, product, productId, review, at, messageId } – productId on newer vouches
  g.orders ??= {};
  g.giveaways ??= {};
  g.activity ??= { total: {}, weekKey: null, week: {} };
  g.stats ??= {};
  g.vouchCooldowns ??= {};
  g.promos ??= []; // discount codes – see src/features/promos.js
  g.sales ??= []; // completed orders – see SALE below
  g.notes ??= {}; // staff notes per user: { [userId]: [{ id, by, text, at }] }
  g.invites ??= { members: {}, inviters: {}, rewarded: {} }; // invite tracking
  g.notify ??= {}; // "Notify me" on sold-out products: { [productId]: [userId] }
  g.shopStatus ??= { mode: 'auto' }; // 'auto' (working hours) | 'open' | 'closed'
  g.security ??= {}; // lockdown state, ignored impersonation alerts
  g.reminders ??= {}; // vouch reminders: { [ticketChannelId]: { userId, dueAt, sent } }
  g.balances ??= {}; // store balance: { [userId]: { amount, history: [{ at, change, reason, by, ref }] } } – src/features/balance.js
  g.affiliates ??= []; // creator codes: [{ code, userId, discount, commission, createdAt, earned, paidOut }] – src/features/affiliates.js
  g.carts ??= {}; // shopping carts: { [userId]: { items: [{ productId, variantId, quantity }], updatedAt } } – src/features/cart.js
  g.usedTxs ??= {}; // crypto transactions already used for an order: { [txid]: ticketChannelId } – src/features/cryptoverify.js
  g.disabledMethods ??= {}; // payment methods switched off with /disable: { [name]: { by, at, reason } } – src/lib/paymentState.js
  g.deals ??= {}; // the deal of the week: { week, days: [dayKeys], current: { productId, percent, endsAt } } – src/features/deals.js
  g.abandoned ??= {}; // abandoned-order codes sent: { [ticketChannelId]: { userId, sentAt, code } } – src/features/abandoned.js
  g.plusCodes ??= []; // Hammer+ codes issued with /hammerplus: [{ id, mc, nick, exp, by, at }] – never the code itself – src/features/hammerplus.js
  g.plusHeld ??= {}; // codes a launcher reported it holds, with the Discord account for the 💎 Hammer+ role – src/features/hammerplus.js
  g.plusTaken ??= {}; // accounts the owner took Hammer+ from: { <Minecraft UUID>: when (ms) } – every code from before that moment is refused – src/features/hammerplus.js
  g.featuredServers ??= []; // servers featured in Hammer Launcher: [{ id, name, address, description, tags, icon, mc, loader, pack, addedBy, addedAt }] – src/features/featured.js
  g.featuredBump ??= null; // which featured server is on top of the launcher's list now: { id, addedAt, slot } – src/features/featured.js (bump)
  g.partners ??= []; // partnerships and streamers (Hammer Launcher server): [{ id, name, kind, description, icon, logo, discord, minecraft, streamer, addedBy, addedAt, updatedBy, updatedAt }] – src/features/partners.js
  g.knowledge ??= { seq: 0, entries: [] }; // the AI assistant's questions and answers added with /wiedza: { seq, entries: [{ id, questions, answer, by, at, editedBy, editedAt, uses, usedAt }] } – src/features/ai/knowledge.js
  return g;
}

module.exports = {
  /** Folder of db.json (data/ or $HS_DATA_DIR) – other bot files (e.g. product images) go here too. */
  dataDir: DATA_DIR,
  load,
  flush,
  save: () => save(),
  /** db.json as it is on the disk now → db.json.bak (after „Start od zera”: the spare copy without the tests' data). */
  freshSpare: keepSpare,
  guild,
  allGuildIds: () => Object.keys(state.guilds),
  /** For tests. */
  _reset() {
    state = { guilds: {}, tickets: {} };
  },

  // ───────────── Ticket settings ─────────────
  settings(guildId) {
    const { env } = require('../env');
    const s = guild(guildId).settings;
    return {
      ...s,
      categoryId: s.categoryId ?? env.ids('TICKET_CATEGORY_ID')[0] ?? null,
      closedCategoryId: s.closedCategoryId ?? env.ids('CLOSED_CATEGORY_ID')[0] ?? null,
      logChannelId: s.logChannelId ?? env.ids('LOG_CHANNEL_ID')[0] ?? null,
      transcriptChannelId: s.transcriptChannelId ?? env.ids('TRANSCRIPT_CHANNEL_ID')[0] ?? null,
    };
  },
  updateSettings(guildId, patch) {
    const g = guild(guildId);
    Object.assign(g.settings, patch);
    save();
    return g.settings;
  },
  nextTicketNumber(guildId) {
    const g = guild(guildId);
    g.counter += 1;
    save();
    return g.counter;
  },

  // ───────────── Live panels (tickets, shop, vouches, leaderboard) ─────────────
  panels: (guildId, kind = null) => guild(guildId).panels.filter((p) => !kind || (p.kind ?? 'tickets') === kind),
  addPanel(guildId, panel) {
    const g = guild(guildId);
    g.panels = [...g.panels.filter((p) => p.messageId !== panel.messageId), { kind: 'tickets', ...panel }].slice(-30);
    save();
  },
  removePanel(guildId, messageId) {
    const g = guild(guildId);
    g.panels = g.panels.filter((p) => p.messageId !== messageId);
    save();
  },

  // ───────────── Built server (role / channel IDs created by /build) ─────────────
  build: (guildId) => guild(guildId).build,
  setBuild(guildId, build) {
    guild(guildId).build = build;
    save();
  },
  /** When a tracked /build message is re-sent (e.g. the sticky vouch panel), point to the new copy. */
  replacePostId(guildId, oldId, newId) {
    const posts = guild(guildId).build?.posts;
    if (!posts) return;
    for (const list of Object.values(posts)) {
      for (const entry of list) if (entry.id === oldId) entry.id = newId;
    }
    save();
  },
  roleId: (guildId, key) => guild(guildId).build?.roles?.[key] ?? null,
  channelId: (guildId, key) => guild(guildId).build?.channels?.[key] ?? null,
  emojiIds: (guildId) => guild(guildId).emojis,
  setEmoji(guildId, name, id, art) {
    const g = guild(guildId);
    if (id) g.emojis[name] = id;
    else delete g.emojis[name];
    if (art) g.emojiArt[name] = art;
    else if (!id || art === null) delete g.emojiArt[name];
    save();
  },
  emojiArt: (guildId) => guild(guildId).emojiArt,

  // ───────────── Products ─────────────
  /**
   * PRODUCT – one product in the shop (src/features/shop.js):
   * { id, name, price, description, emoji, category, stock ('in' | 'low' | 'out'), image, createdAt, updatedAt,
   *   variants:   [{ id, name, price }] – options with their own price (e.g. 1 / 3 / 12 months); empty = one price
   *   stockCount: number | null – how many are left; null = not counted (only the stock status). Completed
   *               orders count it down; 0 → Sold out
   *   sale:       { percent, endsAt, startedBy, startedAt } | null – a flash sale (/sale start)
   *   delivery:   { files: [{ name, size }], text, updatedAt } | null – what the buyer gets (src/features/delivery.js) }
   *
   * ORDER – ticket.order of an order ticket placed in the shop:
   * { productId, product, variant, unitPrice, quantity, method, methodIndex, promo, discount, subtotal, total,
   *   salePercent, listPrice, status, statusAt, statusBy, history, payment }
   *   variant – the variant's name (product = "Name — variant"); salePercent – the flash sale it was bought in,
   *             listPrice – the unit price before that sale (both only when a sale applied)
   *   status  – see src/lib/orderStatus.js; history – the last 20 changes
   *   payment – what "Pay" sent: { at, method, note, pins, files: [{ name, url }], messageId } (src/features/payments.js)
   *   items   – a cart order: [{ productId, product, variant, quantity, unitPrice }] (product / productId of the order
   *             then describe the whole cart: product = "Netflix × 1, Nitro × 2", productId = null) – src/features/cart.js
   *   giftTo  – a gift: the user ID who gets the product (src/features/gifts.js)
   *   paidWith – 'balance' when paid with store balance (src/features/balance.js); topUp – { amount } for a balance top-up
   *   affiliate – the creator code used: { code, userId, commission } (src/features/affiliates.js)
   *   crypto  – automatic crypto check: { coin, txid, amount, status ('checking' | 'confirmed' | 'short' | 'failed'),
   *             confirmations, checkedAt } (src/features/cryptoverify.js)
   *
   * Order and other tickets also keep unclaimedAt (when staff last unclaimed it) and unclaimedRemindedAt (the last
   * "nobody has claimed this" reminder in the staff chat – src/features/staffreminders.js).
   */

  // ───────────── Sales ─────────────
  /**
   * SALE – one completed order:
   * { id, ticketNumber, channelId, userId, sellerId, productId, product, variant, quantity, amount, currency,
   *   method, promo, discount, createdAt, completedAt }
   * amount = total paid (number, in config.shop.currency) or null when unknown; discount = amount saved.
   */
  sales: (guildId) => guild(guildId).sales,
  addSale(guildId, sale) {
    guild(guildId).sales.push(sale);
    save();
    return sale;
  },

  // ───────────── Blacklist ─────────────
  isBlacklisted: (guildId, userId) => guild(guildId).blacklist.some((b) => b.userId === userId),
  blacklist: (guildId) => guild(guildId).blacklist,
  addBlacklist(guildId, entry) {
    const g = guild(guildId);
    g.blacklist = g.blacklist.filter((b) => b.userId !== entry.userId);
    g.blacklist.push(entry);
    save();
  },
  removeBlacklist(guildId, userId) {
    const g = guild(guildId);
    const before = g.blacklist.length;
    g.blacklist = g.blacklist.filter((b) => b.userId !== userId);
    save();
    return before !== g.blacklist.length;
  },

  // ───────────── Tickets ─────────────
  createTicket(ticket) {
    state.tickets[ticket.channelId] = ticket;
    save();
    return ticket;
  },
  getTicket: (channelId) => state.tickets[channelId] ?? null,
  updateTicket(channelId, patch) {
    const t = state.tickets[channelId];
    if (!t) return null;
    Object.assign(t, patch);
    save();
    return t;
  },
  tickets(filter = () => true) {
    return Object.values(state.tickets).filter(filter);
  },

  /**
   * „Start od zera (przed premierą)” (the admin panel – src/web/admin.js): the test weeks' activity goes, on every
   * server in this file – closed tickets (the open ones stay) and the ticket counter (set to the highest open number,
   * so the next ticket never repeats one; none open → the next is #0001), invite tracking, the list of Hammer+ codes
   * issued (the codes keep working – they are signed), ended giveaways (running ones stay) and the message counters
   * (#ranking). What the team set up stays: the built server and its panels, settings, blacklist, staff notes,
   * /wiedza, featured servers – and everything of the shop's (products, sales, vouches, balances…). Written at once.
   * → { tickets, closedChannels: [{ guildId, channelId }] (closed tickets whose channel may still be there), invites,
   *     plusCodes, giveaways, activity } – what went.
   */
  startOver() {
    const out = { tickets: 0, closedChannels: [], invites: 0, plusCodes: 0, giveaways: 0, activity: 0 };
    for (const [channelId, t] of Object.entries(state.tickets)) {
      if (t.status === 'open') continue;
      if (t.status === 'closed') out.closedChannels.push({ guildId: t.guildId, channelId });
      delete state.tickets[channelId];
      out.tickets += 1;
    }
    for (const guildId of Object.keys(state.guilds)) {
      const g = guild(guildId);
      g.counter = Math.max(0, ...Object.values(state.tickets).filter((t) => t.guildId === guildId).map((t) => Number(t.number) || 0));
      out.invites += Object.keys(g.invites.members ?? {}).length;
      g.invites = { members: {}, inviters: {}, rewarded: {} };
      out.plusCodes += g.plusCodes.length;
      g.plusCodes = [];
      for (const [id, gw] of Object.entries(g.giveaways)) {
        if (!gw?.ended) continue;
        delete g.giveaways[id];
        out.giveaways += 1;
      }
      out.activity += Object.keys(g.activity.total ?? {}).length;
      g.activity = { total: {}, weekKey: null, week: {} };
    }
    try {
      flush();
    } catch (err) {
      console.error('[db] Nie udało się zapisać danych:', err.message);
      save(); // tried again in a moment
    }
    return out;
  },
};
