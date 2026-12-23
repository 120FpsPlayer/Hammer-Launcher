'use strict';

/**
 * „Panel twórcy” on /profil (Hammer Launcher's own site; the owner, 23 December: „streamer sam widzi, ile osób użyło
 * jego kodu i ile zarobił młotków … ten panel twórcy dodaj po prostu do profilu”): what a creator / streamer sees about
 * their own code without asking the team. GET /api/profile/me carries it as `creator` (src/web/profiles.js meJson) –
 * null for everybody who has no creator code, so the page shows no empty panel.
 *
 * Whose panel it is: the Discord account the code was made for (promo.creator.discordId), or a Discord account whose
 * linked Minecraft account is the one the młotki go to (promo.creator.mc – a link only the launcher can make).
 *
 * What it says: purchases with the code, how many different people, the młotki earned (from purchases and from
 * „Wspieraj twórcę”), who supports the code now (a number), the last 30 days as bars and the newest purchases.
 * What it never says: who bought, and for how much money – the same rule as the DM after a purchase
 * (src/features/creatorCodes.js); the money is the owner's own (/admin → „Kody”).
 */

const codes = require('./codes');

const DAYS = 30;
const RECENT = 8;
const MAX_CODES = 5;

const shop = () => require('./shop');
const shareUrl = (site, code) => `${String(site || '').replace(/\/+$/, '')}/hammer-plus?kod=${encodeURIComponent(code)}`;

/** The creator codes of this player: theirs by Discord, or by a linked Minecraft account (mcs). */
function codesOf(discordId, mcs = []) {
  const id = String(discordId ?? '');
  const mine = new Set(mcs);
  return codes.promos().filter((p) => p.kind === 'creator' && p.creator && ((id && p.creator.discordId === id) || (p.creator.mc && mine.has(p.creator.mc))));
}

const WHAT = { plus: 'Hammer+', hammers: 'Paczka młotków', offer: 'Oferta' };
const STATES = { on: 'działa', off: 'wyłączony', expired: 'wygasł', used: 'wykorzystany' };

/** The last DAYS Polish days, oldest first: [{ day: 'YYYY-MM-DD', buys, hammers }] – purchases with the code and with „Wspieraj twórcę”. */
function byDay(p, now) {
  const dayOf = shop().dayOf;
  const days = new Map();
  for (let i = DAYS - 1; i >= 0; i--) days.set(dayOf(now - i * 86_400_000), { buys: 0, hammers: 0 });
  // (a clock change can name one day twice – the newest DAYS stay)
  for (const u of p.uses) {
    const d = days.get(dayOf(u.at));
    if (d) (d.buys += 1), (d.hammers += u.reward ?? 0);
  }
  for (const [day, s] of Object.entries(p.support?.days ?? {})) {
    const d = days.get(day);
    if (d) (d.buys += s.buys ?? 0), (d.hammers += s.hammers ?? 0);
  }
  return [...days].map(([day, d]) => ({ day, ...d })).slice(-DAYS);
}

/** One code as its creator sees it. */
function codeJson(p, { site = '', currency, now = Date.now() } = {}) {
  const row = codes.promoRow(p, { now, currency });
  const terms = p.creator.mc ? shop().supportTerms() : null;
  const earned = p.uses.reduce((s, u) => s + (u.reward ?? 0), 0);
  const fromSupport = p.support?.hammers ?? 0;
  return {
    code: p.code,
    state: row.state,
    stateName: STATES[row.state] ?? '',
    link: shareUrl(site, p.code),
    label: row.label,
    // each product's own percent – only when they differ
    discounts: row.mixed ? row.discounts.map((d) => ({ name: d.name, label: d.label })) : [],
    reward: row.rewardLabel,
    expiresAt: p.expiresAt ?? null,
    left: p.maxUses != null ? Math.max(0, p.maxUses - p.uses.length) : null,
    buys: p.uses.length,
    people: new Set(p.uses.map((u) => String(u.userId))).size,
    earned: earned + fromSupport,
    fromCode: earned,
    fromSupport,
    support: terms ? { percent: terms.percent, days: terms.days, now: row.support?.now ?? 0, buys: p.support?.buys ?? 0 } : null,
    days: byDay(p, now),
    // the newest purchases: what and when, never who and never the money
    recent: [...p.uses].reverse().sort((a, b) => b.at - a.at).slice(0, RECENT).map((u) => ({ at: u.at, what: WHAT[u.what] ?? WHAT.plus, hammers: u.reward ?? 0 })),
  };
}

/** The panel → { name, account { nick, hammers } | null, codes [codeJson] } | null (no creator code). */
function panelOf(discordId, mcs = [], { site = '', currency, now = Date.now() } = {}) {
  const mine = codesOf(discordId, mcs);
  if (!mine.length) return null;
  // the working ones first, then the newest
  const list = mine.map((p) => ({ p, row: codeJson(p, { site, currency, now }) })).sort((a, b) => Number(b.row.state === 'on') - Number(a.row.state === 'on') || (b.p.createdAt ?? 0) - (a.p.createdAt ?? 0));
  const paid = list.find(({ p }) => p.creator.mc)?.p ?? null;
  return {
    name: mine[0].creator.name || null,
    // where the młotki land – the wallet everybody sees in the launcher's Sklep
    account: paid ? { nick: paid.creator.nick || null, hammers: shop().balanceOf(paid.creator.mc) } : null,
    codes: list.slice(0, MAX_CODES).map(({ row }) => row),
  };
}

module.exports = { DAYS, codesOf, byDay, codeJson, panelOf };
