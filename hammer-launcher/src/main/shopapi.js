'use strict';

/**
 * The launcher's part of the HammerShop website API. Hammer+ only – the code is the Bearer token:
 *
 *   GET  <base>/cloud                      → { updatedAt, data }        404 = nothing stored yet
 *   PUT  <base>/cloud  { data, baseUpdatedAt? }  → { updatedAt }        409 → { error, updatedAt, data } (a newer copy)
 *   PUT  <base>/cape   { cape: "<id>" | null, cosmetics?: { wings, halo, hat, pet } }   → { cape, cosmetics? }
 *   GET  <base>/plus                       → { code, until }   a longer code of the account (a renewal, a referral reward)
 *   PUT  <base>/plus/holder { discord }    → { role, until }   this code is in the launcher – the 💎 Hammer+ role on Discord
 *   DELETE <base>/plus                     → { removed }        the code was removed from the launcher – the role goes
 *
 * and for everybody, without a code:
 *
 *   GET  <base>/featured                   → { servers: [{ id, name, address, description, tags, icon, mc, loader, pack, bumped }],
 *                                              bumpedAt, nextBumpAt }   (featured.js – the server on top takes turns)
 *   GET  <base>/news                       → { news: [...], alert: {...} | null, release: {...} | null }   (news.js)
 *   PUT  <base>/playing { session, playing } → { ok }   a game runs here (playing.js) – only a random id, no account
 *   POST <base>/welcome  (X-Minecraft-Token)  → { counted, ticket? }   a Minecraft sign-in, for „Zaproś znajomego” (referral.js)
 *   PUT  <base>/cape     (X-Minecraft-Token)  { cape, cosmetics? }   a free cape – or what the account holds through codes
 *   GET  <base>/items    (X-Minecraft-Token)  → { items, unlocked }   Przedmioty na kod (codeitems.js)
 *   POST <base>/items/redeem (X-Minecraft-Token) { code } → { item, already, items, unlocked }   „Mam kod” on the Skórka page
 *   GET  /api/launcher/items/<key>.png        the picture of a cape or a skin on a code
 *   GET  /api/launcher/offers/<key>.png|jpg   the icon or the banner of an offer („Hammer+ i młotki”)
 *
 * and the community (social.js) – a session for a Minecraft account, then that session in X-Hammer-Session:
 *
 *   POST <base>/session  (X-Minecraft-Token)  → { session, mc, name, until }
 *   GET|PUT|POST <base>/friends · GET|POST|DELETE <base>/ranking · POST <base>/report · GET|POST|DELETE <base>/gallery
 *
 * base = <shopApi or website from launcher.config.json>/api/launcher. Errors come as { error: "<Polish text>" }.
 * The shop may not be online (yet): no answer, a server error or a page that is not this API all end in one
 * friendly ShopError with `offline: true` – callers show its text and carry on, nothing here ever blocks a start.
 * Every request says which launcher asks: User-Agent "Hammer-Launcher/<version> (hammershop.pl)" – the shop
 * counts launcher starts per version from it.
 */

const { userAgent } = require('./net');
const { WARDROBE_SLOTS, TRAVEL_SLOTS, ITEM_SKIN_SLOTS, STYLE_SLOTS } = require('./plusset');

const OFFLINE_NOTE = 'Chmura zadziała, gdy serwer Hammer Launcher będzie dostępny.';
const MAX_BODY = 256 * 1024; // what PUT /cloud accepts
const MAX_ANSWER = 1024 * 1024; // more than any answer of this API – a bigger one is not this API

class ShopError extends Error {
  constructor(message, { offline = false, status = 0, conflict = null } = {}) {
    super(message);
    this.name = 'ShopError';
    this.offline = offline;
    this.status = status;
    this.conflict = conflict; // 409: { updatedAt, data } – the copy that is in the cloud now
  }
}

/** "<shopApi or website>/api/launcher" – '' unless it is https (plain http only for a shop on this computer). */
function apiBase(config = {}) {
  const site = String(config.shopApi || config.website || '').trim().replace(/\/+$/, '');
  return /^https:\/\/[^\s/]+/.test(site) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(site) ? `${site}/api/launcher` : '';
}

/**
 * The cosmetics part of a PUT /cape: { wings, halo, hat, pet, trail } (ids, '' = none) → { cosmetics } – null takes them
 * off, undefined leaves them out. The halo: on / off (what the server always understood) and which one (haloStyle – a
 * server before it ignores it); trail: a server before trails ignores it.
 */
function lookBody(cosmetics) {
  if (cosmetics === undefined) return {};
  if (!cosmetics) return { cosmetics: null };
  const halo = cosmetics.halo === true ? 'halo' : typeof cosmetics.halo === 'string' ? cosmetics.halo : '';
  // the item skins, the title, the entrance and the wardrobe (shirt … aura): a server before them ignores them
  // (only what is worn: for the server a slot left out is an empty one, and a look without clothes stays as it was sent before)
  const later = Object.fromEntries([...ITEM_SKIN_SLOTS.slice(3), ...STYLE_SLOTS, ...WARDROBE_SLOTS, ...TRAVEL_SLOTS].filter((slot) => cosmetics[slot]).map((slot) => [slot, cosmetics[slot]]));
  return { cosmetics: { wings: cosmetics.wings || null, halo: Boolean(halo), haloStyle: halo || null, hat: cosmetics.hat || null, pet: cosmetics.pet || null, trail: cosmetics.trail || null, sword: cosmetics.sword || null, pickaxe: cosmetics.pickaxe || null, bow: cosmetics.bow || null, ...later } };
}

function createShopApi({ config = {}, fetchFn = (...a) => fetch(...a), timeoutMs = 8000, version }) {
  const base = () => apiBase(config);
  const agent = userAgent(version); // `version` is the running launcher's (app.getVersion()); without it: package.json
  const offline = (status = 0) => new ShopError(OFFLINE_NOTE, { offline: true, status });

  /**
   * One request: { status, body } – body is the JSON object of the answer. A server error, a missing route and a
   * page that does not speak this API (a parked domain, a placeholder site) all count as "not online".
   * `missing` is what a 404 with a JSON body means for this call: true = "nothing there yet", a normal answer.
   * `open` marks a public route: it is asked without a code (and no code is ever sent to it).
   */
  async function call(method, pathname, code, json, { missing = false, open = false, headers = {}, timeout = timeoutMs } = {}) {
    const root = base();
    if (!root || (!code && !open)) throw offline();
    let res;
    let body = null;
    try {
      res = await fetchFn(root + pathname, {
        method,
        headers: { ...(open ? {} : { authorization: `Bearer ${code}` }), accept: 'application/json', 'user-agent': agent, ...(json ? { 'content-type': 'application/json' } : {}), ...headers },
        body: json ? JSON.stringify(json) : undefined,
        signal: AbortSignal.timeout(timeout),
      });
      const text = await res.text();
      const parsed = text.length <= MAX_ANSWER ? JSON.parse(text) : null;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) body = parsed;
    } catch {
      if (!res) throw offline(); // no connection, no such host, no answer in time
    }
    if (res.status >= 500 || !body || (res.status === 404 && !missing)) throw offline(res.status);
    return { status: res.status, body };
  }

  /** What the shop says about a refusal – its own Polish text when it sent one. */
  function refusal(status, body, fallback) {
    const said = typeof body?.error === 'string' && body.error.trim() ? body.error.trim().replace(/\s+/g, ' ').slice(0, 240) : null;
    if (said) return new ShopError(said, { status });
    if (status === 401 || status === 403) return new ShopError('Sklep nie przyjął Twojego kodu Hammer+. Jeśli kod jest aktualny, napisz do nas na Discordzie.', { status });
    if (status === 413) return new ShopError('Ta kopia jest za duża dla chmury (limit to 256 KB).', { status });
    if (status === 429) return new ShopError('Za dużo prób w krótkim czasie – odczekaj chwilę i spróbuj ponownie.', { status });
    return new ShopError(`${fallback} (błąd ${status}).`, { status });
  }

  /** The copy stored for this account: { updatedAt, data } – null when nothing was sent yet. */
  async function getCloud(code) {
    const { status, body } = await call('GET', '/cloud', code, null, { missing: true });
    if (status === 404) return null;
    if (status !== 200) throw refusal(status, body, 'Nie udało się pobrać kopii z chmury');
    if (body.updatedAt == null || !body.data || typeof body.data !== 'object') throw offline(status);
    return { updatedAt: body.updatedAt, data: body.data };
  }

  /**
   * Stores a copy: { updatedAt }. `baseUpdatedAt` is the copy this one is based on; when the cloud holds a newer
   * one the shop answers 409 and the error carries it in `conflict`.
   */
  async function putCloud(code, { data, baseUpdatedAt }) {
    const payload = { data, ...(baseUpdatedAt != null ? { baseUpdatedAt } : {}) };
    if (Buffer.byteLength(JSON.stringify(payload)) > MAX_BODY) throw new ShopError('Ta kopia jest za duża dla chmury (limit to 256 KB).', { status: 413 });
    const { status, body } = await call('PUT', '/cloud', code, payload);
    if (status === 409) throw new ShopError(typeof body.error === 'string' ? body.error : 'W chmurze jest nowsza kopia.', { status, conflict: { updatedAt: body.updatedAt ?? null, data: body.data && typeof body.data === 'object' ? body.data : null } });
    if (status !== 200 && status !== 201) throw refusal(status, body, 'Nie udało się wysłać kopii do chmury');
    if (body.updatedAt == null) throw offline(status);
    return { updatedAt: body.updatedAt };
  }

  /**
   * Tells the shop which Hammer+ cape the player wears (null = none), so other players' games can show it – and,
   * when given, the cosmetics (Dodatki na postać: { wings, halo, hat, pet }, ids or null; null = none). A designed cape
   * (Kreator peleryny) is cape 'design' with its code in `design`.
   */
  async function putCape(code, cape, cosmetics, design) {
    const { status, body } = await call('PUT', '/cape', code, { cape: cape || null, ...(cape === 'design' && { design }), ...lookBody(cosmetics) });
    if (status !== 200 && status !== 201) throw refusal(status, body, 'Nie udało się zapisać peleryny w sklepie');
    return { cape: typeof body.cape === 'string' ? body.cape : null };
  }

  /**
   * The same for a free cape, without Hammer+: the account proves who it is with its own Minecraft sign-in (the
   * shop asks Mojang whose token it is and forgets the token right away).
   */
  async function putFreeCape(minecraftToken, cape, cosmetics, design) {
    const { status, body } = await call('PUT', '/cape', null, { cape: cape || null, ...(cape === 'design' && { design }), ...lookBody(cosmetics) }, { open: true, headers: { 'x-minecraft-token': String(minecraftToken ?? '') } });
    if (status !== 200 && status !== 201) throw refusal(status, body, 'Nie udało się zapisać peleryny w sklepie');
    return { cape: typeof body.cape === 'string' ? body.cape : null };
  }

  /**
   * Przedmioty na kod („Mam kod” on the Skórka page): what the account holds through codes, proven with its own
   * Minecraft sign-in – { items: [raw], unlocked: {…} } (codeitems.js checks every field). `code` redeems one first:
   * the answer carries it in `item` (and `already` when the account had it). A refusal comes with the shop's own text
   * (no such code, used up, Hammer+ only, …). from 'shop': typed in Sklep → „Hammer+ i młotki” → „Mam kod” – the shop
   * takes only a code that gives młotki or Hammer+ there and says where any other one goes, before using it.
   */
  async function codeItems(minecraftToken, code = null, { from = null } = {}) {
    const redeem = code != null;
    const body0 = redeem ? { code: String(code), ...(from === 'shop' && { from: 'shop' }) } : null;
    const { status, body } = await call(redeem ? 'POST' : 'GET', redeem ? '/items/redeem' : '/items', null, body0, { open: true, missing: redeem, headers: { 'x-minecraft-token': String(minecraftToken ?? '') } });
    if (status !== 200) throw refusal(status, body, redeem ? 'Nie udało się użyć kodu' : 'Nie udało się sprawdzić przedmiotów z kodów');
    if (!Array.isArray(body.items)) throw offline(status);
    return body;
  }

  /**
   * The picture of an item on a code (a cape or a skin – PNG) or of an offer in „Hammer+ i młotki” (its icon or banner
   * – PNG or JPEG, a banner up to 1.5 MB): its bytes – null when it cannot be fetched.
   */
  async function itemPicture(pathname) {
    const root = base();
    const item = /^\/api\/launcher\/items\/[0-9a-f]{16}\.png$/.test(String(pathname));
    if (!root || (!item && !/^\/api\/launcher\/offers\/[0-9a-f]{16}\.(?:png|jpg)$/.test(String(pathname)))) return null;
    try {
      const res = await fetchFn(root.replace(/\/api\/launcher$/, '') + pathname, { headers: { 'user-agent': agent }, signal: AbortSignal.timeout(timeoutMs) });
      if (res.status !== 200) return null;
      const bytes = Buffer.from(await res.arrayBuffer());
      return bytes.length && bytes.length <= (item ? 512 : 1536) * 1024 ? bytes : null;
    } catch {
      return null;
    }
  }

  /**
   * The servers the shop recommends – the raw answer { servers, bumpedAt, nextBumpAt } (featured.js checks every field
   * of it; a website from before the bumps has no times). Public: asked without a code. Throws the "not online"
   * ShopError when the shop does not answer with a list.
   */
  async function getFeatured() {
    const { status, body } = await call('GET', '/featured', null, null, { open: true });
    if (status !== 200 || !Array.isArray(body.servers)) throw offline(status);
    return { servers: body.servers, bumpedAt: body.bumpedAt ?? null, nextBumpAt: body.nextBumpAt ?? null };
  }

  /**
   * Aktualności, the message bar and the newest launcher version – the raw answer (news.js checks every field).
   * Public: asked without a code. Throws the "not online" ShopError when the shop does not answer with this API.
   */
  async function getNews() {
    const { status, body } = await call('GET', '/news', null, null, { open: true });
    if (status !== 200) throw offline(status);
    return body;
  }

  /**
   * A longer Hammer+ code for the account of `code` – a renewal bought on the website or a referral reward, issued
   * after the code the launcher holds. The shop answers with the very code from the bot's DM, or null when there is
   * none. An expired code still counts: it proves which account it is. taken: the owner took Hammer+ from the account – the
   * code that was sent is worth nothing any more. → { code, until, taken? } | null (refused).
   */
  async function freshPlus(code) {
    const { status, body } = await call('GET', '/plus', code, null, { missing: true });
    if (status !== 200) return null;
    return { code: typeof body.code === 'string' ? body.code.slice(0, 1000) : null, until: Number.isInteger(body.until) ? body.until : null, ...(body.taken === true && { taken: true }) };
  }

  /**
   * The account's Hammer+ for a launcher that holds no code for it (another computer, a fresh install): the account
   * proves itself with its own Minecraft sign-in, and the shop answers with the code that runs longest for it – the very
   * code from the bot's DM – or null when the account has no Hammer+. → { code, until } | null (refused).
   */
  async function accountPlus(minecraftToken) {
    const { status, body } = await call('GET', '/plus', null, null, { open: true, missing: true, headers: { 'x-minecraft-token': String(minecraftToken ?? '') } });
    if (status === 401 && /^Brak kodu/.test(String(body.error ?? ''))) throw offline(status); // a shop from before this route
    if (status !== 200) throw refusal(status, body, 'Nie udało się sprawdzić Hammer+ na koncie');
    return { code: typeof body.code === 'string' ? body.code.slice(0, 1000) : null, until: Number.isInteger(body.until) ? body.until : null };
  }

  /**
   * The 💎 Hammer+ role on our Discord: this running code is in the launcher, and `discord` (a user ID, or null) is the
   * account of the Discord app on this computer. → { role: 'added' | 'kept' | 'not-member' | 'none' | 'failed' |
   * 'no-discord' | 'offline', until } | null (refused: an old shop without the route, a code it does not take).
   */
  async function plusHolder(code, discord) {
    const { status, body } = await call('PUT', '/plus/holder', code, { discord: discord ?? null }, { missing: true });
    if (status !== 200 || typeof body.role !== 'string') return null;
    return { role: body.role.slice(0, 20), until: Number.isInteger(body.until) ? body.until : null };
  }

  /** The code was removed from the launcher: the role goes. → true when the shop took it. */
  async function plusRelease(code) {
    const { status, body } = await call('DELETE', '/plus', code, null, { missing: true });
    return status === 200 && body.removed === true;
  }

  /**
   * „Gra teraz” on the Discord server: a game runs here (playing true, every two minutes) or it has ended (false).
   * `session` is a random id made for this one game session – nothing about the player goes with it.
   */
  async function putPlaying(session, playing) {
    const { status } = await call('PUT', '/playing', null, { session, playing: Boolean(playing) }, { open: true });
    if (status !== 200) throw offline(status);
    return true;
  }

  /**
   * „Zaproś znajomego”: this launcher has just been signed in with a Minecraft account – its own sign-in proves which
   * (the shop asks Mojang and forgets the token). downloadKey: the 12-character key from the installer's name (a
   * referred friend's copy); discordId: the Discord app's account on this computer – with either, it counts from any
   * network. → { counted, ticket } – ticket: only older launchers used it (referral.js asks again by itself).
   */
  async function welcome(minecraftToken, downloadKey = null, discordId = null) {
    const key = /^[a-z0-9]{12}$/.test(String(downloadKey ?? '')) ? { 'x-hammer-download': downloadKey } : {};
    const discord = /^\d{15,22}$/.test(String(discordId ?? '')) ? { 'x-discord-user': String(discordId) } : {};
    const { status, body } = await call('POST', '/welcome', null, {}, { open: true, headers: { 'x-minecraft-token': String(minecraftToken ?? ''), ...key, ...discord } });
    if (status !== 200) throw refusal(status, body, 'Nie udało się powiadomić strony o logowaniu');
    return { counted: body.counted === true, ticket: typeof body.ticket === 'string' && body.ticket.length <= 600 ? body.ticket : null };
  }

  /**
   * The community's session for a Minecraft account – its own sign-in proves which (the website asks Mojang and
   * forgets the token). → { session, mc, name, until }.
   */
  async function communitySession(minecraftToken) {
    const { status, body } = await call('POST', '/session', null, {}, { open: true, headers: { 'x-minecraft-token': String(minecraftToken ?? '') } });
    if (status !== 200 || typeof body.session !== 'string' || !/^HL1\.[\w-]+\.[\w-]+$/.test(body.session)) throw refusal(status, body, 'Nie udało się zalogować do społeczności Hammer Launchera');
    return { session: body.session.slice(0, 1000), mc: String(body.mc ?? ''), name: typeof body.name === 'string' ? body.name.slice(0, 16) : '', until: Number.isFinite(body.until) ? body.until : 0 };
  }

  /**
   * One community call with its session → { status, body } – a refusal (4xx with the website's text) is the
   * caller's to explain with communityError; a 401 means: a new session. `timeoutMs` for the longer uploads.
   */
  async function community(method, pathname, session, json, { timeoutMs: timeout } = {}) {
    return call(method, pathname, null, json ?? null, { open: true, missing: true, headers: { 'x-hammer-session': String(session ?? '') }, ...(timeout ? { timeout } : {}) });
  }

  /** A public community call (the ranking's comparison) → the answer's body. */
  async function communityPublic(pathname) {
    const { status, body } = await call('GET', pathname, null, null, { open: true });
    if (status !== 200) throw refusal(status, body, 'Strona nie odpowiedziała');
    return body;
  }

  /** A refused community call as the error to show – the website's own text when it sent one. */
  const communityError = (status, body) => refusal(status, body, 'Strona Hammer Launchera nie przyjęła tego');

  return { base, getCloud, putCloud, putCape, putFreeCape, codeItems, itemPicture, getFeatured, getNews, freshPlus, accountPlus, plusHolder, plusRelease, putPlaying, welcome, communitySession, community, communityPublic, communityError };
}

module.exports = { createShopApi, apiBase, ShopError, OFFLINE_NOTE, MAX_BODY };
