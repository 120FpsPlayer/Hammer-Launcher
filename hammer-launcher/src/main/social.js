'use strict';

/**
 * The launcher's community on the website (hammershop-bot src/web/community.js):
 *
 *   - Znajomi: invite a friend by their Minecraft nickname, accept, see who is in the launcher or in a game – and join a
 *     world a friend opened for friends. While friends are switched on the launcher says „I am here” every minute
 *     (PUT /friends: online / playing, the game's version and loader, the server – when the player shares it – and
 *     the world they host); invisible sends nothing about the player, friends see them offline;
 *   - Ranking FPS: the result of the FPS test next to everybody else's with the same graphics card (the best result
 *     per card counts; the website shows the nickname, the card and the numbers);
 *   - Zgłoś błąd: what is wrong, the computer and – when the player agrees – the logs, without sign-in tokens. On
 *     Discord it becomes a ticket of its author;
 *   - Galeria graczy: a screenshot for the website's gallery – the team looks at it first;
 *   - Profil gracza: „Zobacz swój profil” on an account that is not linked yet gives a one-time code; the website links
 *     it to the Discord account signed in there (by itself on the same computer, else with one click) and shows the
 *     account's profile (play time, FPS, gallery). Only a linked account sends its play
 *     time after a game (whole minutes, nothing else). The screenshot contest's banner is public (GET /contest).
 *
 * Sign-in: the launcher proves once which Minecraft account it plays with – its own Minecraft sign-in, which the website
 * checks with Mojang and forgets – and gets a session for 7 days (POST /session). Only that session goes with the other
 * calls (X-Hammer-Session). It is kept in memory only (a restart signs in once more); a 401 means it ran out or the
 * website started over – one new session, one more try.
 */

const SESSION_MARGIN = 3_600_000; // a session with less than an hour left is renewed before it is used
const HEARTBEAT_MS = 60_000;
const OFFLINE = 'Ta funkcja zadziała, gdy strona Hammer Launchera będzie dostępna. Sprawdź internet i spróbuj ponownie.';
const SIGN_IN = 'Zaloguj się kontem Microsoft – znajomi, ranking i galeria działają z Twoim kontem Minecraft.';
const EXPIRED = 'Sesja konta Microsoft wygasła – zaloguj się ponownie.';
const MC = /^[0-9a-f]{32}$/;
const NAME = /^\w{3,16}$/;
const ACTIONS = ['accept', 'decline', 'remove', 'cancel'];
const VERSION = /^\d{1,2}\.\d{1,3}(?:\.\d{1,3})?$/; // a Minecraft release: 1.21.8, 26.4.1
const GAME_LOADERS = ['vanilla', 'fabric', 'quilt', 'forge', 'neoforge'];
const PLACES = ['server', 'world', 'hidden']; // where a friend in a game is ('' = not known)
const KINDS = ['bug', 'crash', 'idea', 'other'];

class SocialError extends Error {
  constructor(message, { code = null, status = 0 } = {}) {
    super(message);
    this.name = 'SocialError';
    this.code = code; // 'signin' – no account to sign in with; 'offline' – the website does not answer
    this.status = status;
  }
}

const clean = (id) => String(id ?? '').replace(/-/g, '').toLowerCase();
const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max) : '');
const line = (v, max) => text(v, max).replace(/\s+/g, ' ');

/** A friends list as the window gets it – every field checked (the website's answer is not trusted blindly). */
function cleanList(body) {
  const person = (p) => (p && typeof p === 'object' && MC.test(String(p.mc)) ? { mc: p.mc, name: /^\w{1,16}$/.test(String(p.name)) ? p.name : '' } : null);
  const hosting = (h) => {
    if (!h || typeof h !== 'object') return null;
    const domain = line(h.domain, 120).toLowerCase();
    if (!/^[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})+$/.test(domain)) return null;
    return { domain, mc: /^\d{1,2}\.\d{1,3}(?:\.\d{1,3})?$/.test(String(h.mc)) ? String(h.mc) : '', loader: line(h.loader, 16), name: line(h.name, 60) };
  };
  const time = (v) => (Number.isFinite(v) && v > 0 ? v : null);
  // The game a friend plays (a website older than this sends none of it: '' = not known)
  const game = (f) => ({
    version: typeof f.version === 'string' && VERSION.test(f.version) ? f.version : '',
    loader: GAME_LOADERS.includes(f.loader) ? f.loader : '',
    place: PLACES.includes(f.place) ? f.place : '',
  });
  const friends = (Array.isArray(body?.friends) ? body.friends : [])
    .map((f) => {
      const p = person(f);
      if (!p) return null;
      const status = ['online', 'playing'].includes(f.status) ? f.status : 'offline';
      const playing = status === 'playing';
      return { ...p, status, server: playing ? line(f.server, 120) : '', hosting: playing ? hosting(f.hosting) : null, ...(playing ? game(f) : { version: '', loader: '', place: '' }), since: time(f.since), seen: time(f.seen) };
    })
    .filter(Boolean)
    .slice(0, 200);
  const pending = (list) => (Array.isArray(list) ? list : []).map((p) => (person(p) ? { ...person(p), at: time(p.at) } : null)).filter(Boolean).slice(0, 100);
  return { me: person(body?.me), friends, incoming: pending(body?.incoming), outgoing: pending(body?.outgoing) };
}

/**
 * shop: the shop API (shopapi.js – communitySession, community) · accounts: { launchAuth(id) → { accessToken } } ·
 * account(): the account the launcher plays with ({ id, name } | null) · settings: the launcher's settings (friendsOn,
 * friendsVisible, friendsShareServer) · activity(): { playing, server, hosting, version, loader, place } of this computer right now ·
 * emit(channel, payload): to the window ('friends:update').
 */
function createSocial({ shop, accounts, account, settings, activity = () => ({ playing: false }), emit = () => {}, now = () => Date.now(), heartbeatMs = HEARTBEAT_MS }) {
  const sessions = new Map(); // account id → { session, mc, name, until }
  const signingIn = new Map(); // account id → the sign-in in flight
  let last = null; // { account, list, at } – the newest friends list
  let timer = null;
  let beating = null;

  function who() {
    const a = account();
    if (!a?.id) throw new SocialError(SIGN_IN, { code: 'signin' });
    return a;
  }

  /** The website's „not online” and refusals → one SocialError with the text to show. */
  function explain(err) {
    if (err instanceof SocialError) return err;
    if (err?.offline) return new SocialError(OFFLINE, { code: 'offline', status: err.status ?? 0 });
    return new SocialError(err?.message || OFFLINE, { status: err?.status ?? 0 });
  }

  /** The session of the playing account (or of account `as`) – a new one when there is none, it ends within the hour, or `force`. */
  async function session(force = false, as = null) {
    const a = as ? { id: as } : who();
    const key = clean(a.id);
    const known = sessions.get(key);
    if (!force && known && known.until - now() > SESSION_MARGIN) return known;
    if (!signingIn.has(key)) {
      signingIn.set(
        key,
        (async () => {
          const auth = await accounts.launchAuth(a.id).catch(() => null);
          if (!auth?.accessToken || (as && auth.id && clean(auth.id) !== key)) throw new SocialError(EXPIRED, { code: 'signin' });
          const s = await shop.communitySession(auth.accessToken);
          sessions.set(key, s);
          return s;
        })().finally(() => signingIn.delete(key)),
      );
    }
    return signingIn.get(key);
  }

  /** One call with the session → the answer's body. A 401: a new session and one more try. `as`: for this account, whoever is picked now. */
  async function call(method, pathname, json, { as = null, ...opts } = {}) {
    try {
      let s = await session(false, as);
      let res = await shop.community(method, pathname, s.session, json, opts);
      if (res.status === 401) {
        s = await session(true, as);
        res = await shop.community(method, pathname, s.session, json, opts);
      }
      if (res.status !== 200) throw shop.communityError(res.status, res.body);
      return res.body;
    } catch (err) {
      throw explain(err);
    }
  }

  /* ── Znajomi ── */
  /**
   * What friends may see of this launcher right now – null = invisible. In a game: the Minecraft version and loader
   * (always – so a friend can pick the right version) and where the game is: `place` 'server' | 'world' | '' (not
   * known), with the server's address – both only with „Pokazuj serwer” on; off, `place` is 'hidden'. A world opened
   * for friends (`hosting`) goes either way: opening it is the player's own invitation.
   */
  function me() {
    const s = settings.get();
    if (s.friendsVisible === false) return null;
    const a = activity() ?? {};
    if (!a.playing) return { state: 'online' };
    const share = s.friendsShareServer !== false;
    return {
      state: 'playing',
      server: share && a.server ? String(a.server).slice(0, 120) : '',
      hosting: a.hosting ?? null,
      version: typeof a.version === 'string' && VERSION.test(a.version) ? a.version : '',
      loader: GAME_LOADERS.includes(a.loader) ? a.loader : '',
      place: share ? (PLACES.includes(a.place) ? a.place : '') : 'hidden',
    };
  }
  const incoming = () => last?.list.incoming.length ?? 0;
  function remember(list) {
    const a = account();
    last = { account: clean(a?.id), list, at: now() };
    emit('friends:update', { list, incoming: list.incoming.length, at: last.at });
    return list;
  }

  /** The list – with a heartbeat while friends are on (the one call says „I am here” and gets the list back). */
  async function list() {
    const on = settings.get().friendsOn === true;
    const body = on ? await call('PUT', '/friends', { me: me() }) : await call('GET', '/friends');
    return remember(cleanList(body));
  }

  /** The player opened Znajomi for the first time (or switched them on): heartbeats from now on. */
  async function enable() {
    who();
    if (settings.get().friendsOn !== true) settings.set({ friendsOn: true });
    start();
    return list();
  }

  /** An invitation by Minecraft nickname → { state: 'sent' | 'friends' | 'already', name, list }. */
  async function invite(name) {
    const nick = String(name ?? '').trim().replace(/^@/, '');
    if (!NAME.test(nick)) throw new SocialError('Wpisz nick Minecraft znajomego (3–16 liter, cyfr albo _).');
    const res = await call('POST', '/friends', { name: nick });
    const fresh = await list().catch(() => last?.list ?? null);
    return { state: ['sent', 'friends', 'already'].includes(res.state) ? res.state : 'sent', name: /^\w{1,16}$/.test(String(res.name)) ? res.name : nick, list: fresh };
  }

  /** accept / decline an invitation, cancel one's own, remove a friend → the list. */
  async function act(action, mc) {
    if (!ACTIONS.includes(action) || !MC.test(clean(mc))) throw new SocialError('Nieprawidłowa akcja.');
    return remember(cleanList(await call('POST', '/friends', { action, mc: clean(mc) })));
  }

  /** „Widoczny dla znajomych” and „Pokazuj serwer” – the next heartbeat already follows them. */
  function privacy({ visible, shareServer } = {}) {
    const patch = {};
    if (typeof visible === 'boolean') patch.friendsVisible = visible;
    if (typeof shareServer === 'boolean') patch.friendsShareServer = shareServer;
    const s = Object.keys(patch).length ? settings.set(patch) : settings.get();
    beat();
    return { visible: s.friendsVisible !== false, shareServer: s.friendsShareServer !== false };
  }

  /**
   * One heartbeat now (one at a time; nothing when friends are off or nobody is signed in). Never throws. A beat
   * asked while one is on its way follows it – the one on its way was made before the change (a world opened…).
   */
  let again = false;
  function beat() {
    if (settings.get().friendsOn !== true || !account()?.id) return Promise.resolve(null);
    if (beating) {
      again = true;
      return beating;
    }
    beating = list()
      .catch(() => null)
      .finally(() => {
        beating = null;
        if (again) {
          again = false;
          beat();
        }
      });
    return beating;
  }
  function start() {
    if (timer || settings.get().friendsOn !== true) return;
    timer = setInterval(beat, heartbeatMs);
    timer.unref?.();
    beat();
  }
  function stop() {
    clearInterval(timer);
    timer = null;
  }

  /* ── Ranking FPS ── */
  /** How a card does among the players (public, no sign-in) → the website's comparison, or null without one. */
  async function compare(gpu) {
    if (!String(gpu ?? '').trim()) return null;
    try {
      const res = await shop.communityPublic(`/ranking?gpu=${encodeURIComponent(String(gpu).slice(0, 80))}`);
      return res;
    } catch (err) {
      throw explain(err);
    }
  }
  /** Sends a result (avg, low1, seconds, gpu, cpu, ramGb, version, loader, renderDistance, preset) → { saved, best, compare }. */
  async function submit(result) {
    if (!result || !(result.avg > 0)) throw new SocialError('Najpierw zrób test FPS.');
    if (!String(result.gpu ?? '').trim()) throw new SocialError('Launcher nie rozpoznał Twojej karty graficznej – bez niej wynik nie trafi do rankingu.');
    return call('POST', '/ranking', result);
  }
  /** Takes every result of this account out of the ranking → { removed }. */
  const removeRanking = () => call('DELETE', '/ranking');

  /* ── Zgłoś błąd ── */
  /** { text, kind, discord, version, game, system, logs } → { id, state: 'ticket' | 'confirm' | 'staff' | 'saved', url }. */
  async function report(input = {}) {
    const body = {
      text: text(input.text, 2000),
      kind: KINDS.includes(input.kind) ? input.kind : 'bug',
      discord: line(input.discord, 40).replace(/^@/, ''),
      version: line(input.version, 40),
      game: line(input.game, 80),
      system: input.system && typeof input.system === 'object' ? input.system : {},
      ...(input.logs && (input.logs.launcher || input.logs.game) ? { logs: { launcher: String(input.logs.launcher ?? ''), game: String(input.logs.game ?? '') } } : {}),
    };
    if (body.text.length < 10) throw new SocialError('Opisz problem w kilku słowach (co najmniej 10 znaków).');
    const res = await call('POST', '/report', body, { timeoutMs: 30_000 });
    return { id: /^HL-\d{4}[0-9A-F]{2}$/.test(String(res.id)) ? res.id : null, state: ['ticket', 'confirm', 'staff'].includes(res.state) ? res.state : 'saved', url: /^https:\/\/(?:\w+\.)?discord\.com\/channels\/[\d/]+$/.test(String(res.url)) ? res.url : null };
  }

  /* ── Galeria graczy ── */
  const PICTURE = (p) =>
    p && typeof p === 'object' && /^g_[0-9a-f]{12}$/.test(String(p.id))
      ? { id: p.id, title: line(p.title, 80), world: line(p.world, 60), state: ['pending', 'approved', 'rejected'].includes(p.state) ? p.state : 'pending', at: Number.isFinite(p.at) ? p.at : null, url: typeof p.url === 'string' && p.url.startsWith('/galeria/img/') ? p.url : null, note: line(p.note, 200) || null }
      : null;
  /** JPEG/PNG bytes + a title → { id, state: 'pending' }. */
  async function upload(bytes, { title, world } = {}) {
    const name = line(title, 80);
    if (name.length < 2) throw new SocialError('Nadaj zrzutowi krótki tytuł.');
    if (!Buffer.isBuffer(bytes) || !bytes.length) throw new SocialError('Nie udało się wczytać tego zrzutu ekranu.');
    if (bytes.length > 4 * 1024 * 1024) throw new SocialError('Ten zrzut jest za duży (limit to 4 MB).');
    const res = await call('POST', '/gallery', { image: bytes.toString('base64'), title: name, world: line(world, 60) }, { timeoutMs: 90_000 });
    return { id: /^g_[0-9a-f]{12}$/.test(String(res.id)) ? res.id : null, state: 'pending' };
  }
  const mine = async () => (await call('GET', '/gallery')).pictures?.map(PICTURE).filter(Boolean) ?? [];
  const removePicture = async (id) => {
    if (!/^g_[0-9a-f]{12}$/.test(String(id))) throw new SocialError('Nie ma takiego zrzutu.');
    return call('DELETE', `/gallery?id=${id}`);
  };

  /* ── Profil gracza (połączenie z Discordem) ── */
  const linked = new Map(); // account id → { linked, at } – known link state, so a game's end asks once at most
  const LINK_TTL = 10 * 60_000;
  const site = () => shop.base().replace(/\/api\/launcher$/, '');
  /** The website's answer about the link, every field checked → { linked, discord: { name, avatar } | null }. */
  function cleanLink(body) {
    if (body?.linked !== true) return { linked: false, discord: null };
    const avatar = typeof body.discord?.avatar === 'string' && body.discord.avatar.startsWith(`${site()}/api/profile/avatar/`) ? body.discord.avatar.slice(0, 300) : null;
    return { linked: true, discord: { name: line(body.discord?.name, 40) || 'Discord', avatar } };
  }
  function rememberLink(state) {
    const a = account();
    if (a?.id) linked.set(clean(a.id), { linked: state.linked, at: now() });
    return state;
  }
  /** Is this account linked to a Discord account → { linked, discord }. */
  const linkState = async () => rememberLink(cleanLink(await call('GET', '/link')));
  /** A one-time code for the website (10 minutes) → { url, until } – the url opens the website's confirmation page. */
  async function linkStart() {
    const res = await call('POST', '/link/start');
    const url = String(res.url ?? '');
    if (!url.startsWith(`${site()}/profil/polacz?kod=`) || url.length > 300) throw new SocialError('Strona Hammer Launchera dała nieprawidłowy link. Spróbuj ponownie za chwilę.');
    linked.delete(clean(account()?.id)); // asked again after the player comes back
    return { url, until: Number.isFinite(res.until) ? res.until : now() + 10 * 60_000 };
  }
  /** This account off its Discord account → { linked: false, discord: null }. */
  const unlink = async () => rememberLink(cleanLink(await call('DELETE', '/link')));

  /**
   * A game session ended: its whole minutes onto the profile – only when this account is linked (the website shows
   * play time on linked profiles only). Never throws; nothing for less than a minute. `as`: the account that game was
   * started with – another one may be picked by now.
   */
  async function playtime(playedMs, { as = account()?.id } = {}) {
    const minutes = Math.min(720, Math.floor(Number(playedMs) / 60_000));
    if (!(minutes >= 1) || !as) return null;
    try {
      const known = linked.get(clean(as));
      let isLinked = known?.linked;
      if (!known || now() - known.at >= LINK_TTL) {
        isLinked = cleanLink(await call('GET', '/link', undefined, { as })).linked;
        linked.set(clean(as), { linked: isLinked, at: now() });
      }
      if (!isLinked) return null;
      const res = await call('POST', '/playtime', { minutes }, { as });
      return { added: Number.isInteger(res.added) ? res.added : 0, total: Number.isInteger(res.total) ? res.total : null };
    } catch {
      return null; // play time is a nicety – a game's end never waits on the website
    }
  }

  /* ── Konkurs na zrzut ekranu ── */
  let contestCache = null; // { at, value }
  /** The running or upcoming contest for the banner (public, cached 5 minutes) → { title, … } | null. Never throws. */
  async function contest() {
    if (contestCache && now() - contestCache.at < 5 * 60_000) return contestCache.value;
    let value = null;
    try {
      const c = await shop.communityPublic('/contest');
      if (c?.active === true && ['upcoming', 'running'].includes(c.state) && Number.isFinite(c.ends) && c.ends > now()) {
        const days = (v) => (Number.isInteger(v) && v > 0 && v <= 3650 ? v : 0);
        value = {
          id: line(c.id, 40),
          title: line(c.title, 80) || 'Konkurs na zrzut ekranu',
          description: line(c.description, 300),
          state: c.state,
          start: Number.isFinite(c.start) ? c.start : null,
          ends: c.ends,
          prize: { first: days(c.prize?.first), second: days(c.prize?.second), third: days(c.prize?.third) },
          entries: Number.isInteger(c.entries) && c.entries >= 0 ? c.entries : 0,
          url: typeof c.url === 'string' && c.url.startsWith(`${site()}/`) && c.url.length <= 300 ? c.url : `${site()}/konkurs`,
        };
      }
    } catch {
      return contestCache?.value ?? null; // the website does not answer: the last known banner, or none
    }
    contestCache = { at: now(), value };
    return value;
  }

  /** What the window needs to know before it asks anything. */
  function status() {
    const s = settings.get();
    const a = account();
    return { signedIn: Boolean(a?.id), account: a ? { id: a.id, name: a.name } : null, friendsOn: s.friendsOn === true, visible: s.friendsVisible !== false, shareServer: s.friendsShareServer !== false, incoming: last && last.account === clean(a?.id) ? incoming() : 0, reportDiscord: s.reportDiscord || '' };
  }

  return {
    status,
    friends: { list, enable, invite, act, privacy, beat, start, stop, last: () => last },
    ranking: { compare, submit, remove: removeRanking },
    report,
    gallery: { upload, mine, remove: removePicture },
    profile: { state: linkState, start: linkStart, unlink, playtime },
    contest,
    /** One call with the playing account's session – Sklep i młotki (hammers.js) asks the website through it. */
    call,
    _session: session,
  };
}

module.exports = { createSocial, cleanList, SocialError, OFFLINE, HEARTBEAT_MS };
