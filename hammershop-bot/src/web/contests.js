'use strict';

/**
 * „Konkurs na zrzut ekranu” on Hammer Launcher's own site (/konkurs). The team opens a contest in the admin panel – a
 * title, a theme, when it starts and ends, Hammer+ days for the 1st, 2nd and 3rd place. Players enter one of THEIR OWN
 * screenshots the team already approved for the gallery (src/web/community.js) – one entry per Minecraft account – and
 * vote: one vote per Discord account, never for their own entry, changeable while the contest runs. When it is over
 * the team confirms the winners; the prizes go onto the Minecraft account each winning entry was sent with, the way
 * /hammerplus grant issues codes (src/features/profiles.js contestPrize – a new code that ends that much later).
 *
 * Who may do what – the website's Discord sign-in and the profile's linked accounts (src/web/profiles.js):
 *   enter  signed in; the picture is approved and belongs to a Minecraft account linked to you
 *   vote   signed in with at least one linked Minecraft account
 *
 *   GET    /api/contest                         → { current, past, me } – public; `me` only for a signed-in visitor
 *   POST   /api/contest/entry                   { contest, picture } → the same
 *   DELETE /api/contest/entry?contest=…&entry=…  → the same (your own entry, while the contest runs)
 *   POST   /api/contest/vote                    { contest, entry } → the same (entry null = take your vote back)
 *   GET    /api/launcher/contest                → { active: false } | { active: true, id, title, description, start,
 *                                                 ends, state ('running' | 'upcoming'), prize { first, second, third }
 *                                                 (days of Hammer+), entries, url } – for the launcher's banner; public
 *
 * A place can also win a gift code („Kod-prezent”, src/web/giftcodes.js – młotki, Hammer+, looks of the Sklep and items
 * on a code in one code): `gifts` [1st, 2nd, 3rd] (lists of prizes, [] = none). Confirming the winners makes one
 * one-use code per winning place (the same code if asked again) and sends it by DM to the Discord account the entry
 * was sent from; the panel shows it too, so the team can hand it over when the DM does not get through.
 *
 * The admin panel's „Konkursy” tab (src/web/admin.js) lists, creates, edits, closes, takes entries out and confirms
 * the winners (settle). Kept in data/web.json → community.contests (src/web/store.js):
 *
 *   [{ id, title, description, start, end (ms), prizes [1st, 2nd, 3rd] (days of Hammer+, 0 = no prize), createdBy,
 *      createdAt, closedAt, settledAt, settledBy, announced (the Discord message),
 *      entries [{ id, mc, discord, picture (gallery id), at }], votes { discordId: entryId },
 *      winners [{ place, entry, mc, name, votes, days, granted, codeId, codeDays, from, exp, dm, error,
 *                 giftId?, giftDm?, giftError? }], gifts? [[part], [part], [part]] }]
 */

const crypto = require('node:crypto');
const store = require('./store');
const community = require('./community');
const plusLib = require('../lib/plus');

const profiles = () => require('./profiles');

const PLACES = 3;
const MAX_ENTRIES = 500;
const MAX_CONTESTS = 50;
const MAX_PRIZE_DAYS = 365;
const MAX_LENGTH_MS = 60 * 86_400_000;
const MIN_LENGTH_MS = 3_600_000;
const SHOWN_PAST = 6;
const LIMITS = { title: 60, description: 300 };
const SLOW_DOWN = 'Zwolnij trochę i spróbuj ponownie.';

const problem = (status, message) => Object.assign(new Error(message), { status });
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const newId = (prefix) => `${prefix}_${crypto.randomBytes(5).toString('hex')}`;

const all = () => store.communityPart('contests', () => []);
const get = (id) => all().find((c) => c.id === String(id)) ?? null;

/** 'upcoming' | 'running' | 'ended' (voting over, the winners not confirmed yet) | 'settled'. */
function stateOf(c, now = Date.now()) {
  if (c.settledAt) return 'settled';
  if (c.closedAt || now >= c.end) return 'ended';
  if (now < c.start) return 'upcoming';
  return 'running';
}

/** The entry's picture as the pages show it – null once it is no longer in the gallery (removed, rejected, blocked). */
function pictureOf(entry) {
  const p = community.getPicture(entry.picture);
  if (!p || p.state !== 'approved' || p.mc !== entry.mc || community.blocked(entry.mc)) return null;
  return { id: p.id, title: p.title, world: p.world, width: p.width, height: p.height, url: community.pictureUrl(p) };
}

/** The entries that still count, with their votes – the most votes first, a tie goes to the earlier entry. */
function standings(c) {
  const votes = new Map();
  for (const entryId of Object.values(c.votes ?? {})) votes.set(entryId, (votes.get(entryId) ?? 0) + 1);
  return c.entries
    .map((e) => ({ ...e, votes: votes.get(e.id) ?? 0, picture: pictureOf(e) }))
    .filter((e) => e.picture)
    .sort((a, b) => b.votes - a.votes || a.at - b.at);
}

/** The contest the page shows: the one running, else the next one, else the last one waiting for its winners. */
function current(now = Date.now()) {
  const list = all();
  const pick = (state, by) => list.filter((c) => stateOf(c, now) === state).sort(by)[0] ?? null;
  return pick('running', (a, b) => a.end - b.end) ?? pick('upcoming', (a, b) => a.start - b.start) ?? pick('ended', (a, b) => b.end - a.end);
}

const giftsOf = (c) => Array.from({ length: PLACES }, (_, i) => (Array.isArray(c.gifts?.[i]) ? c.gifts[i] : []));
const rewardsLib = () => require('../features/giveawayrewards');
/** The places' prizes: days of Hammer+ and, beside them, what each place's gift code carries (labels – „1000 🔨”). */
const prizeJson = (c) => ({
  first: c.prizes[0] ?? 0, second: c.prizes[1] ?? 0, third: c.prizes[2] ?? 0,
  ...(giftsOf(c).some((set) => set.length) && { gifts: giftsOf(c).map((set) => set.map((p) => rewardsLib().partLabel(p))) }),
});
const nameOf = (mc) => profiles().nameOf(mc);

/** What a signed-in visitor may do: their linked accounts (not shut out of the community). */
function viewer(user) {
  if (!user) return null;
  const accounts = profiles().accountsOf(user.id).filter((a) => !community.blocked(a.mc));
  return { id: String(user.id), accounts, mcs: new Set(accounts.map((a) => a.mc)) };
}
const isOwnEntry = (entry, v) => Boolean(v) && (entry.discord === v.id || v.mcs.has(entry.mc));

/** A contest as the public page gets it (`v`: the signed-in visitor, for „mine” and „your vote”). */
function contestJson(c, v, now = Date.now()) {
  const state = stateOf(c, now);
  const list = state === 'upcoming' ? [] : standings(c);
  const myVote = v ? c.votes?.[v.id] ?? null : null;
  return {
    id: c.id,
    title: c.title,
    description: c.description,
    start: c.start,
    end: c.closedAt && c.closedAt < c.end ? c.closedAt : c.end,
    state,
    prize: prizeJson(c),
    entries: list.map((e) => ({ id: e.id, name: nameOf(e.mc) || 'gracz', title: e.picture.title, url: e.picture.url, width: e.picture.width, height: e.picture.height, votes: e.votes, mine: isOwnEntry(e, v), voted: myVote === e.id })),
    winners: state === 'settled' ? winnersJson(c) : [],
  };
}
const winnersJson = (c) => (c.winners ?? []).map((w) => {
  const entry = c.entries.find((e) => e.id === w.entry);
  const picture = entry ? pictureOf(entry) : null;
  return { place: w.place, name: w.name || nameOf(w.mc) || 'gracz', votes: w.votes ?? 0, days: w.days, title: picture?.title ?? null, url: picture?.url ?? null };
});

/** GET /api/contest – the current contest, the last settled ones, and what the signed-in visitor may do. */
function publicJson(user, now = Date.now()) {
  const v = viewer(user);
  const c = current(now);
  const past = all()
    .filter((x) => x.settledAt && x !== c)
    .sort((a, b) => b.settledAt - a.settledAt)
    .slice(0, SHOWN_PAST)
    .map((x) => ({ id: x.id, title: x.title, end: x.closedAt && x.closedAt < x.end ? x.closedAt : x.end, winners: winnersJson(x) }));
  let me = null;
  if (user) {
    const entered = new Set(c ? c.entries.map((e) => e.mc) : []);
    me = {
      linked: v.accounts.length,
      canVote: v.accounts.length > 0,
      vote: c ? c.votes?.[v.id] ?? null : null,
      // own approved pictures, for the „Zgłoś zrzut” list – of the accounts that have not entered this contest yet
      pictures: v.accounts.flatMap((a) => (entered.has(a.mc) ? [] : community.picturesOf(a.mc).slice(0, 30).map((p) => ({ id: p.id, title: p.title, url: p.url, name: a.name })))),
      entered: v.accounts.filter((a) => entered.has(a.mc)).map((a) => a.name),
    };
  }
  return { current: c ? contestJson(c, v, now) : null, past, me };
}

/** Contest wins of a Minecraft account (for its profile) → [{ contest, title, place, days, at }]. */
function winsOf(mc) {
  return all().flatMap((c) => (c.settledAt ? (c.winners ?? []).filter((w) => w.mc === mc).map((w) => ({ contest: c.id, title: c.title, place: w.place, days: w.days, at: c.settledAt })) : []));
}

/**
 * Prizes won with these Minecraft accounts (the owner's own profile) → [{ title, place, days, name, code, until }] –
 * the code is signed again from what was issued (the same one the DM had), only while it still runs.
 */
function prizesOf(mcs, now = Date.now()) {
  const mine = new Set(mcs);
  return all().flatMap((c) =>
    (c.winners ?? [])
      .filter((w) => mine.has(w.mc) && w.days > 0)
      .map((w) => {
        let code = null;
        const running = w.granted && (w.exp === 0 || w.exp * 1000 > now);
        if (running && w.codeId && plusLib.ready()) {
          try {
            code = plusLib.issue({ mc: w.mc, days: w.codeDays, now: w.from, id: w.codeId });
            if (plusLib.verify(code, { now }).exp !== w.exp) code = null; // never show a code that is not the one issued
          } catch {
            code = null;
          }
        }
        return { title: c.title, place: w.place, days: w.days, name: w.name || nameOf(w.mc), granted: Boolean(w.granted), code, until: w.granted ? (w.exp === 0 ? 0 : w.exp * 1000) : null };
      }),
  );
}

// ───────────── What players do ─────────────
function runningContest(id, now) {
  const c = get(id);
  if (!c) throw problem(404, 'Nie ma takiego konkursu.');
  const state = stateOf(c, now);
  if (state === 'upcoming') throw problem(409, 'Ten konkurs jeszcze się nie zaczął.');
  if (state !== 'running') throw problem(409, 'Ten konkurs już się zakończył.');
  return c;
}

/** One of your own approved gallery pictures into a running contest – one entry per Minecraft account. */
function enter(user, contestId, pictureId, now = Date.now()) {
  const c = runningContest(contestId, now);
  const v = viewer(user);
  if (!v.accounts.length) throw problem(403, 'Najpierw połącz swoje konto Minecraft z Discordem – w Hammer Launcherze.');
  const p = community.getPicture(String(pictureId ?? ''));
  if (!p || !v.mcs.has(p.mc)) throw problem(404, 'Możesz zgłosić tylko swój zrzut z galerii graczy – wysłany z połączonego konta.');
  if (p.state !== 'approved') throw problem(409, 'Ten zrzut nie jest jeszcze zatwierdzony do galerii – poczekaj, aż zespół go obejrzy.');
  if (c.entries.some((e) => e.mc === p.mc)) throw problem(409, `Konto ${nameOf(p.mc) || 'Minecraft'} ma już zgłoszenie w tym konkursie – jedno konto, jeden zrzut.`);
  if (c.entries.length >= MAX_ENTRIES) throw problem(409, 'W tym konkursie jest już komplet zgłoszeń.');
  c.entries.push({ id: newId('e'), mc: p.mc, discord: v.id, picture: p.id, at: now });
  store.communitySave();
}

/** Your own entry out of a running contest – its votes go with it. */
function withdraw(user, contestId, entryId, now = Date.now()) {
  const c = runningContest(contestId, now);
  const v = viewer(user);
  const entry = c.entries.find((e) => e.id === String(entryId ?? ''));
  if (!entry || !(entry.discord === v.id || v.mcs.has(entry.mc))) throw problem(404, 'Nie masz takiego zgłoszenia.');
  c.entries = c.entries.filter((e) => e !== entry);
  for (const [who, id] of Object.entries(c.votes)) if (id === entry.id) delete c.votes[who];
  store.communitySave();
}

/** One vote per Discord account per contest, never for your own entry; entry null takes the vote back. */
function vote(user, contestId, entryId, now = Date.now()) {
  const c = runningContest(contestId, now);
  const v = viewer(user);
  if (!v.accounts.length) throw problem(403, 'Głosować mogą gracze z połączonym kontem Minecraft – połącz je w Hammer Launcherze.');
  if (entryId === null) {
    delete c.votes[v.id];
    store.communitySave();
    return;
  }
  const entry = c.entries.find((e) => e.id === String(entryId ?? ''));
  if (!entry || !pictureOf(entry)) throw problem(404, 'Tego zgłoszenia już nie ma.');
  if (isOwnEntry(entry, v)) throw problem(409, 'Nie możesz głosować na swój własny zrzut.');
  c.votes[v.id] = entry.id;
  store.communitySave();
}

// ───────────── The admin panel ─────────────
const line = (value, max) => community.line(value, max);
const time = (value, what) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < Date.UTC(2024, 0, 1) || n > Date.UTC(2100, 0, 1)) throw problem(400, `${what}: wybierz datę i godzinę.`);
  return Math.round(n);
};

/** The form's fields → { title, description, start, end, prizes } (partial: only what was sent, for an edit). */
function fields(body, { partial = false, now = Date.now(), before = null } = {}) {
  const out = {};
  if (!partial || body.title !== undefined) {
    out.title = line(body.title, LIMITS.title);
    if (out.title.length < 3) throw problem(400, 'Wpisz tytuł konkursu (co najmniej 3 znaki).');
  }
  if (!partial || body.description !== undefined) out.description = community.block(body.description ?? '', LIMITS.description);
  if (!partial || body.start !== undefined) out.start = body.start === null || body.start === '' ? now : time(body.start, 'Początek');
  if (!partial || body.end !== undefined) out.end = time(body.end, 'Koniec');
  if (!partial || body.prizes !== undefined) {
    if (!Array.isArray(body.prizes) || body.prizes.length > PLACES) throw problem(400, `Nagrody: dni Hammer+ dla ${PLACES} pierwszych miejsc.`);
    out.prizes = Array.from({ length: PLACES }, (_, i) => {
      const d = body.prizes[i] ?? 0;
      if (!Number.isInteger(d) || d < 0 || d > MAX_PRIZE_DAYS) throw problem(400, `Nagroda za ${i + 1}. miejsce: od 0 do ${MAX_PRIZE_DAYS} dni Hammer+.`);
      return d;
    });
  }
  // A gift code per place: the prizes by name („1000 młotków, Skrzydła: Smocze”) or as the picker's list.
  if (body.gifts !== undefined && body.gifts !== null) {
    if (!Array.isArray(body.gifts) || body.gifts.length > PLACES) throw problem(400, `Kody-prezenty: dla ${PLACES} pierwszych miejsc.`);
    out.gifts = Array.from({ length: PLACES }, (_, i) => {
      const raw = body.gifts[i];
      if (raw === undefined || raw === null || raw === '' || (Array.isArray(raw) && !raw.length)) return [];
      let parts = raw;
      if (typeof raw === 'string') {
        const found = rewardsLib().resolveList(raw);
        if (found.error) throw problem(400, `Kod-prezent za ${i + 1}. miejsce: ${found.error}${found.candidates?.length ? ` Może chodzi o: ${found.candidates.slice(0, 6).join(', ')}.` : ''}`);
        parts = found.parts;
      }
      try {
        return require('./giftcodes').cleanParts(parts);
      } catch (err) {
        throw problem(400, `Kod-prezent za ${i + 1}. miejsce: ${err.message}`);
      }
    });
  }
  const start = out.start ?? before?.start;
  const end = out.end ?? before?.end;
  if (end - start < MIN_LENGTH_MS) throw problem(400, 'Konkurs musi trwać co najmniej godzinę – koniec musi być po początku.');
  if (end - start > MAX_LENGTH_MS) throw problem(400, 'Konkurs może trwać najwyżej 60 dni.');
  if ((out.end !== undefined || !partial) && end <= now) throw problem(400, 'Koniec konkursu musi być w przyszłości.');
  // a limited edition as a prize has to run until the contest is over (nobody could win it in time otherwise)
  if (out.gifts !== undefined || out.end !== undefined) {
    try {
      rewardsLib().checkEnds((out.gifts ?? before?.gifts ?? []).flat(), end, 'konkurs kończy się');
    } catch (err) {
      throw problem(400, err.message);
    }
  }
  return out;
}

/** The panel's list: every contest, newest first, with its entries, votes and winners. */
function adminList(now = Date.now()) {
  const userName = (id) => store._state().users?.[id]?.name ?? null;
  return [...all()]
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((c) => {
      const counted = new Map(standings(c).map((e) => [e.id, e.votes]));
      return {
        id: c.id, title: c.title, description: c.description, start: c.start, end: c.end, prizes: c.prizes, state: stateOf(c, now),
        closedAt: c.closedAt ?? null, settledAt: c.settledAt ?? null, announced: c.announced ?? null,
        voters: Object.keys(c.votes ?? {}).length,
        entries: c.entries
          .map((e) => {
            const p = community.getPicture(e.picture);
            return { id: e.id, name: nameOf(e.mc) || '?', who: userName(e.discord), at: e.at, votes: counted.get(e.id) ?? 0, counts: counted.has(e.id), picture: p ? { id: p.id, title: p.title, state: p.state } : null };
          })
          .sort((a, b) => Number(b.counts) - Number(a.counts) || b.votes - a.votes || a.at - b.at),
        winners: (c.winners ?? []).map((w) => ({
          place: w.place, name: w.name, votes: w.votes ?? 0, days: w.days, granted: Boolean(w.granted), exp: w.exp ?? null, dm: w.dm ?? null, error: w.error ?? null,
          // the place's gift code – shown here so the team can hand it over when the DM did not get through
          gift: w.giftId ? { ...require('./giftcodes').usedBy(w.giftId, { code: true }), dm: w.giftDm ?? null } : null, giftError: w.giftError ?? null,
        })),
        gifts: giftsOf(c).map((set) => set.map((p) => rewardsLib().partLabel(p))),
        giftWords: giftsOf(c).map((set) => set.map((p) => rewardsLib().partWords(p)).join(', ')),
      };
    });
}

function create(body, by, now = Date.now()) {
  const f = fields(Object(body), { now });
  const busy = all().find((c) => ['upcoming', 'running'].includes(stateOf(c, now)));
  if (busy) throw problem(409, `Trwa już konkurs „${busy.title}” (albo czeka na start) – zakończ go, zanim ogłosisz następny.`);
  const c = { id: newId('k'), ...f, createdBy: by ?? null, createdAt: now, entries: [], votes: {}, winners: [] };
  const list = all();
  list.unshift(c);
  // over the limit the oldest settled contests go
  while (list.length > MAX_CONTESTS) {
    const i = list.map((x) => Boolean(x.settledAt)).lastIndexOf(true);
    if (i === -1) break;
    list.splice(i, 1);
  }
  store.communitySave();
  return c;
}

function update(id, body, now = Date.now()) {
  const c = get(id);
  if (!c) throw problem(404, 'Nie ma takiego konkursu.');
  if (stateOf(c, now) === 'settled') throw problem(409, 'Ten konkurs jest już rozstrzygnięty – nie można go zmienić.');
  Object.assign(c, fields(Object(body), { partial: true, now, before: c }));
  if (c.closedAt && c.end > now) delete c.closedAt; // a later end opens a closed contest again
  store.communitySave();
  return c;
}

/** Ends the voting now (the winners are confirmed separately). */
function close(id, now = Date.now()) {
  const c = get(id);
  if (!c) throw problem(404, 'Nie ma takiego konkursu.');
  const state = stateOf(c, now);
  if (state === 'settled' || state === 'ended') throw problem(409, 'Ten konkurs już się zakończył.');
  c.closedAt = now;
  if (state === 'upcoming') c.start = now; // closed before it started: nothing to vote on
  store.communitySave();
  return c;
}

function removeEntry(id, entryId) {
  const c = get(id);
  if (!c) throw problem(404, 'Nie ma takiego konkursu.');
  if (c.settledAt) throw problem(409, 'Ten konkurs jest już rozstrzygnięty.');
  const entry = c.entries.find((e) => e.id === String(entryId));
  if (!entry) throw problem(404, 'Tego zgłoszenia już nie ma.');
  c.entries = c.entries.filter((e) => e !== entry);
  for (const [who, voted] of Object.entries(c.votes)) if (voted === entry.id) delete c.votes[who];
  store.communitySave();
  return entry;
}

function remove(id) {
  const c = get(id);
  if (!c) throw problem(404, 'Nie ma takiego konkursu.');
  if ((c.winners ?? []).some((w) => w.granted || w.giftId)) throw problem(409, 'Ten konkurs ma już przyznane nagrody – zostaje w historii.');
  all().splice(all().indexOf(c), 1);
  store.communitySave();
  return c;
}

const settling = new Set();
/**
 * The winners confirmed: the top PLACES entries with at least one vote win; each prize goes out through `grant`
 * ({ mc, name, days, discordId, contest, place } → { codeId, codeDays, from, exp, dm } – the bot issues the code like
 * /hammerplus grant and sends it by DM). A prize that fails is written down with its reason; the rest go on.
 * A place with a gift code gets its one-use code (src/web/giftcodes.js), sent through `giftDm` ({ discordId, code,
 * parts, contest, place } → DM delivered).
 */
async function settle(id, { by = null, grant, giftDm = async () => false, now = Date.now() } = {}) {
  const c = get(id);
  if (!c) throw problem(404, 'Nie ma takiego konkursu.');
  const state = stateOf(c, now);
  if (state === 'settled') throw problem(409, 'Zwycięzcy tego konkursu są już zatwierdzeni.');
  if (state !== 'ended') throw problem(409, 'Konkurs jeszcze trwa – najpierw go zakończ.');
  if (settling.has(c.id)) throw problem(409, 'Zwycięzcy są właśnie zatwierdzani.');
  settling.add(c.id);
  try {
    const top = standings(c).filter((e) => e.votes > 0).slice(0, PLACES);
    c.winners = top.map((e, i) => ({ place: i + 1, entry: e.id, mc: e.mc, discord: e.discord, name: nameOf(e.mc), votes: e.votes, days: c.prizes[i] ?? 0, granted: false }));
    Object.assign(c, { settledAt: now, settledBy: by });
    store.communitySave();
    const gifts = giftsOf(c);
    for (const w of c.winners) {
      const parts = gifts[w.place - 1];
      if (parts.length) {
        try {
          const g = require('./giftcodes').forWinner({ key: `contest:${c.id}:${w.place}`, parts, name: `Konkurs: ${c.title}`.slice(0, 60), kind: 'contest', label: `konkurs „${c.title}”, ${w.place}. miejsce`, by, wonAt: Math.min(now, c.closedAt ?? c.end, c.end), now });
          w.giftId = g.id;
          store.communitySave();
          w.giftDm = Boolean(await Promise.resolve(giftDm({ discordId: w.discord, code: g.code, parts: g.parts, contest: c.title, place: w.place })).catch(() => false));
        } catch (err) {
          w.giftError = String(err?.message ?? err).replace(/\*\*|__|`/g, '').slice(0, 300);
        }
        store.communitySave();
      }
      if (!w.days) continue;
      try {
        const r = await grant({ mc: w.mc, name: w.name, days: w.days, discordId: w.discord, contest: c.title, place: w.place });
        Object.assign(w, { granted: true, codeId: r.codeId, codeDays: r.codeDays, from: r.from, exp: r.exp, dm: r.dm ?? null });
      } catch (err) {
        w.error = String(err?.message ?? err).replace(/\*\*|__|`/g, '').slice(0, 300);
      }
      store.communitySave();
    }
    return c;
  } finally {
    settling.delete(c.id);
  }
}

/** The launcher's banner: the contest that runs (or starts next) → its summary | null. */
function launcherSummary(publicUrl = '', now = Date.now()) {
  const c = current(now);
  const state = c && stateOf(c, now);
  if (!c || !['running', 'upcoming'].includes(state)) return null;
  return { id: c.id, title: c.title, description: c.description, start: c.start, ends: c.end, state, prize: prizeJson(c), entries: state === 'running' ? standings(c).length : 0, url: `${publicUrl}/konkurs` };
}

// ───────────── The website's API: /api/contest… ─────────────
/** ctx: { send, fail, jsonBody, userOf, limited, originOk }. */
async function api(req, res, url, ctx) {
  const route = url.pathname.replace(/^\/api\/contest\/?/, '').replace(/\/+$/, '');
  const method = req.method === 'HEAD' ? 'GET' : req.method;
  if (ctx.limited(req, 'contest', 120)) return ctx.fail(res, 429, SLOW_DOWN);
  const user = ctx.userOf(req);
  const answer = () => ctx.send(res, 200, publicJson(user), { 'cache-control': 'no-store' });
  if (route === '') return method === 'GET' ? answer() : ctx.fail(res, 405, 'Niedozwolona metoda');
  if (!['entry', 'vote'].includes(route)) return ctx.fail(res, 404, 'Nie znaleziono');
  if (method !== 'GET' && !ctx.originOk(req)) return ctx.fail(res, 403, 'Żądanie odrzucone.');
  if (!user) return ctx.fail(res, 401, 'Najpierw zaloguj się przez Discord.');
  if (ctx.limited(req, 'contest-write', 20)) return ctx.fail(res, 429, SLOW_DOWN);
  if (route === 'entry' && method === 'DELETE') {
    withdraw(user, url.searchParams.get('contest'), url.searchParams.get('entry'));
    return answer();
  }
  if (method !== 'POST') return ctx.fail(res, 405, 'Niedozwolona metoda');
  const body = await ctx.jsonBody(req);
  if (!isObject(body)) return ctx.fail(res, 400, 'Wyślij dane jako obiekt JSON.');
  if (route === 'entry') enter(user, body.contest, body.picture);
  else vote(user, body.contest, body.entry === null ? null : body.entry);
  return answer();
}

module.exports = {
  PLACES, LIMITS, MAX_PRIZE_DAYS, api, all, get, stateOf, standings, current, publicJson, contestJson, winsOf, prizesOf, enter, withdraw, vote,
  adminList, create, update, close, removeEntry, remove, settle, launcherSummary,
};
