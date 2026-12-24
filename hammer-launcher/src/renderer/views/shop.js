'use strict';
/* Sklep – the shop inside the launcher (main: hammers.js; the website: hammershop-bot/src/web/shop.js). The currency is
   młotki 🔨, kept by the website per Minecraft account. Here: the wallet, „Okazja dnia”, the daily młotki of Hammer+,
   the catalogue in tabs (a thing bought singly stays for good; an active Hammer+ gives a starter set of them for free –
   `plus` on an entry – and the rest for less: `plusPercent`, the price before it in `was`, `plusPrice` for a player
   without it; „Tylko w Sklepie” are things Hammer+ has no part in), the window of one thing with a preview on the
   player's own skin – and, from views/shopplus.js, the offers' banner at the top and „Hammer+ i młotki”: Hammer+, the
   owner's offers and subscriptions and the packs, paid by card in the browser (a creator / promo code goes in the
   window before paying), „Zaproś znajomego” and the wallet's history. „Limitowane” (js/limited.js): things that can be got only
   until a date – their own shelf at the top while something runs, a badge and a countdown. HS.shopUi is what the other tabs use: the counter in the title bar, the price on a locked tile of
   the Skórka page and the same buying window. */

(() => {
  const { api, h, clear, icon, fmt, bus, state, attempt } = HS;

  /** The kinds of things: [label of one, tab title, icon]. */
  const KINDS = {
    limited: ['Edycja limitowana', 'Limitowane', 'clock'], // a shelf across the kinds – what can be got only until a date
    exclusive: ['Tylko w Sklepie', 'Tylko w Sklepie', 'gem'],
    cape: ['Peleryna', 'Peleryny', 'crown'],
    wings: ['Skrzydła', 'Skrzydła', 'feather'],
    halo: ['Aureola', 'Aureole', 'ring'],
    hat: ['Czapka', 'Czapki', 'hat-wizard'],
    pet: ['Zwierzak', 'Zwierzaki', 'paw'],
    trail: ['Smuga', 'Smugi', 'wind'],
    emote: ['Emotka', 'Emotki', 'smile'],
    sky: ['Niebo', 'Niebo', 'cloud-sun'],
    // Skórki przedmiotów: six kinds of the website's catalogue, one shelf here („items”)
    items: ['Skórka przedmiotu', 'Przedmioty', 'hammer'],
    sword: ['Skórka miecza', 'Przedmioty', 'hammer'],
    pickaxe: ['Skórka kilofa', 'Przedmioty', 'hammer'],
    bow: ['Skórka łuku', 'Przedmioty', 'hammer'],
    shield: ['Skórka tarczy', 'Przedmioty', 'hammer'],
    axe: ['Skórka siekiery', 'Przedmioty', 'hammer'],
    trident: ['Skórka trójzębu', 'Przedmioty', 'hammer'],
    // The wardrobe (Hammer Client 3.0.3): six kinds of the website's catalogue on three shelves here –
    // „Ubrania” (shirt, pants, shoes), „Akcesoria” (face, back) and „Aury”
    clothes: ['Ubranie', 'Ubrania', 'shirt'],
    shirt: ['Koszulka / bluza', 'Ubrania', 'shirt'],
    pants: ['Spodnie', 'Ubrania', 'walk'],
    shoes: ['Buty', 'Ubrania', 'run'],
    hands: ['Na dłonie', 'Ubrania', 'hand'],
    gear: ['Akcesorium', 'Akcesoria', 'bag'],
    face: ['Na twarz', 'Akcesoria', 'eye'],
    neck: ['Na szyję', 'Akcesoria', 'medal'],
    back: ['Na plecy', 'Akcesoria', 'bag'],
    aura: ['Aura', 'Aury', 'sun'],
    // Styl (Hammer Client 3.0.3): what others notice first – a title over the nickname, an entrance to a server, graffiti
    title: ['Tytuł nad nickiem', 'Tytuły', 'medal'],
    entrance: ['Wejście z efektem', 'Wejścia', 'bolt'],
    spray: ['Graffiti', 'Graffiti', 'brush'],
  };
  // no shelf for skies: they are part of Hammer Client, not cosmetics – Hammer+ gives every one (the owner, 18 December);
  // `sky` above stays for a sky owned from before or given on a code
  const ORDER = ['exclusive', 'clothes', 'cape', 'wings', 'hat', 'gear', 'pet', 'halo', 'aura', 'trail', 'title', 'entrance', 'spray', 'items', 'emote'];
  /** The emotes of Hammer Client's wheel: [name, icon]. */
  const EMOTES = {
    wave: ['Machanie', 'hand'], dance: ['Taniec', 'music'], clap: ['Oklaski', 'clap'], cheer: ['Radość', 'cheers'], bow: ['Ukłon', 'pray'], facepalm: ['Facepalm', 'meh'],
    point: ['Tam!', 'point'], dab: ['Dab', 'bolt'], floss: ['Floss', 'walk'], robot: ['Robot', 'robot'], guitar: ['Gitara', 'guitar'], zombie: ['Zombie', 'ghost'],
    salute: ['Salut', 'medal'], tpose: ['T-pose', 'person'], laugh: ['Beka', 'laugh'], cry: ['Płacz', 'cry'], kick: ['Kopniak', 'ball'], think: ['Hmm…', 'bulb'],
    boxing: ['Boks', 'fist'], jacks: ['Pajacyki', 'reach'], chicken: ['Kurczak', 'bird'],
    hug: ['Przytulas', 'heart'], duodance: ['Taniec we dwoje', 'music'],
  };
  /** The emotes played by two (the wheel's page „W duecie”): Piątka is free, the other two are bought (or in Hammer+'s set when the owner puts them there). */
  const DUO_EMOTES = new Set(['highfive', 'hug', 'duodance']);
  const duoMark = () => h('span.duo-mark', { title: 'Gracie ją we dwoje – drugi gracz też potrzebuje Hammer Client' }, icon('users'), 'w duecie');
  /** The Hammer+ skies of the „Niebo” module (Hammer Client → Świat). */
  const SKIES = {
    sky_space: 'Kosmos', sky_blackhole: 'Czarna dziura', sky_eclipse: 'Zaćmienie', sky_retro: 'Retro', sky_nebula: 'Mgławica', sky_bloodmoon: 'Krwawy księżyc',
    sky_golden: 'Złota godzina', sky_dawn: 'Świt', sky_pastel: 'Pastele', sky_icy: 'Lodowe niebo', sky_storm: 'Burza', sky_toxic: 'Toksyczne niebo', sky_ocean: 'Głębia oceanu',
    sky_alien: 'Obca planeta', sky_rainbow: 'Tęczowe niebo', sky_cherry: 'Wiśniowe niebo', sky_amethyst: 'Ametyst', sky_neon: 'Neon',
    sky_ringworld: 'Planeta pierścieni', sky_moonrise: 'Wschód księżyca', sky_comet: 'Kometa', sky_violet: 'Fioletowa zorza',
  };
  /** The graffiti of Hammer Client (key V), sprayed on walls: 4 for everybody, the rest bought or with Hammer+'s set (assets/styles/styles.json). */
  const FREE_SPRAYS = { spray_hammer: 'Młotek', spray_gg: 'GG', spray_smile: 'Uśmiech', spray_arrow: 'Strzałka' };
  const SPRAYS = {
    spray_crown: 'Korona', spray_flame: 'Płomień', spray_skull: 'Czaszka', spray_dragon: 'Smok', spray_heart: 'Serce', spray_bolt: 'Błyskawica', spray_swords: 'Skrzyżowane miecze',
    spray_ghost: 'Duch', spray_alien: 'Kosmita', spray_rocket: 'Rakieta', spray_pizza: 'Pizza', spray_rose: 'Róża', spray_eye: 'Oko', spray_bigwave: 'Wielka fala', spray_wolf: 'Wilk',
    spray_kitty: 'Kotek', spray_duck: 'Kaczka', spray_lol: 'LOL', spray_rip: 'RIP', spray_boom: 'BUM!',
  };
  const FRESH_MS = 60_000;
  const SHELF = 6; // things on the shelf „Limitowane” at the top – the rest on its tab

  /* ── Skórki przedmiotów: the sword, the pickaxe, the bow, the shield, the axe and the trident in the hand ── */
  const ITEM_KINDS = ['sword', 'pickaxe', 'bow', 'shield', 'axe', 'trident'];
  /** Styl: worn like a cosmetic, but nothing on the figure – the title over the nickname and the entrance to a server. */
  const STYLE_KINDS = ['title', 'entrance'];
  const KINDS_OF_STYLE = [...STYLE_KINDS, 'spray'];
  /** The wardrobe's kinds (worn like a hat – one per place), and the shelf each stands on. */
  const WORN_KINDS = ['shirt', 'pants', 'shoes', 'hands', 'neck', 'face', 'back', 'aura'];
  const WORN_SHELF = { shirt: 'clothes', pants: 'clothes', shoes: 'clothes', hands: 'clothes', neck: 'gear', face: 'gear', back: 'gear' };
  /** The kinds whose picture shows the thing from behind – it is worn on the back. */
  const BACK_PICS = ['wings', 'back'];
  /** The shelf of a kind: the item skins share „Przedmioty”, the clothes „Ubrania”, face and back „Akcesoria”. */
  const shelfOf = (kind) => (ITEM_KINDS.includes(kind) ? 'items' : (WORN_SHELF[kind] ?? kind));
  /** Each skin's own light behind its picture („r,g,b”), by the last part of its id (sword_fire → fire). */
  const ITEM_TONES = { hammer: '255,190,92', fire: '255,118,46', ice: '125,196,255', neon: '255,92,214', emerald: '72,222,138', cosmic: '160,112,255' };
  /**
   * The picture of an item skin: { id, frames, frameMs } of the launcher's list (assets/itemskins: the 16×16 item
   * drawn 8×; a moving one is a strip of its frames side by side, played here like in the game) on its own light.
   */
  function itemSkinPic(info, cls = '') {
    const id = String(info?.id ?? '');
    const frames = Math.max(1, info?.frames ?? 1);
    return h(
      `span.isk-pic${frames > 1 ? '.moving' : ''}${cls}`,
      { 'aria-hidden': 'true', style: { '--isk': ITEM_TONES[id.split('_').pop()] ?? ITEM_TONES.hammer, '--frames': String(frames), '--dur': `${frames * (info?.frameMs ?? 200)}ms` } },
      h('span.isk-art', { style: { backgroundImage: `url("assets/itemskins/${id}.png")` } }),
    );
  }
  /**
   * Styl: the picture of a title (its plate as the game draws it over the nickname, in the player's language), of an
   * entrance (its best moment) and of a graffiti (on a wall of blocks). big: in the window of the thing.
   */
  function titlePic(id, name = '') {
    const img = h('img.ttl-img', { src: `assets/titles/${id}${window.HS_I18N?.lang === 'en' ? '-en' : ''}.png`, alt: name, draggable: 'false' });
    img.addEventListener('error', () => img.replaceWith(h('span.ttl-word', name)), { once: true }); // (no picture → the words)
    return h('span.ttl-pic', img);
  }
  /** A nickname as the game shows it over a player, with a title above it – the player's own nickname. */
  const nameTag = (id, name = '') => h('span.ttl-tag', titlePic(id, name), HS.raw(h('span.ttl-nick', state.account?.name || 'Hammer')));
  const entrancePic = (id) => h('span.ent-pic', h('img', { src: `assets/entrances/${id}.png`, alt: '', draggable: 'false' }));
  const sprayPic = (id, cls = '') => h(`span.spr-pic${cls}`, h('img', { src: `assets/sprays/${id}.png`, alt: '', draggable: 'false' }));
  /** The picture of a thing of „Styl” by its place – null for any other kind. */
  const stylePic = (kind, id, name = '') => (kind === 'title' ? nameTag(id, name) : kind === 'entrance' ? entrancePic(id) : kind === 'spray' ? sprayPic(id) : null);

  /** The small pixel sword that marks „Przedmioty” in the tabs. */
  const itemMark = () => h('img.isk-mark', { src: 'assets/itemskins/sword_hammer.png', alt: '', draggable: 'false' });

  /*
   * ── the living details: sparks rising through a card, a slow aurora behind it, a light running round its edge ──
   * Plain elements with CSS animations on transform and opacity only (styles.css .fx-*): no canvas, nothing for the
   * processor to draw by hand. They stand still while nobody looks (the window hidden or away, a game running –
   * core.js fxHold → :root.fx-hold) and are left out when the system asks for less motion.
   */
  /** A repeatable random series from a text: the same card gets the same sparks every time it is drawn. */
  function seeded(text) {
    let x = [...String(text)].reduce((a, ch) => Math.imul(a ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261);
    return () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296;
  }
  const fx = {
    /** n sparks rising `rise` px through the card, each with its own place, size, speed, sway and brightness. */
    embers(n, seed = 'hammer', rise = 180) {
      const r = seeded(seed);
      return h(
        'span.fx-embers',
        { 'aria-hidden': 'true', style: { '--rise': `-${rise}px` } },
        Array.from({ length: n }, () => {
          const d = 5 + r() * 6;
          return h('i', { style: { '--x': `${(r() * 100).toFixed(1)}%`, '--s': `${(2 + r() * 3.5).toFixed(1)}px`, '--d': `${d.toFixed(2)}s`, '--t': `${(-r() * d).toFixed(2)}s`, '--dx': `${Math.round((r() - 0.5) * 70)}px`, '--o': (0.45 + r() * 0.5).toFixed(2) } });
        }),
      );
    },
    /** A slow gold-and-ember aurora drifting behind the card. */
    aurora: (cls = '') => h(`span.fx-aurora${cls}`, { 'aria-hidden': 'true' }),
    /** A light running round the card's edge (the card needs position and a border radius). */
    ring: (cls = '') => h(`span.fx-ring${cls}`, { 'aria-hidden': 'true' }, h('i')),
  };
  const DAY_MS = 86_400_000;

  /* ── the currency ── */
  /** The młotek coin – our own picture: the logo's hammer on a gold coin (assets/mlotek*.svg, scripts/gen-mlotek.js). */
  const coin = (cls = '') => h(`span.hm${cls}`, { 'aria-hidden': 'true' });
  /** The coin and „1 650” – an amount of młotki. */
  const coins = (n, cls = '') => h(`span.hm-amt${cls}`, { title: `${fmt.num(n)} ${fmt.plural(n, 'młotek', 'młotki', 'młotków')}` }, coin(), h('b', fmt.num(n)));

  /* ── what the launcher itself knows about the things (names in the player's language, pictures) ── */
  let lists = null; // { capes: [{ id, name, frames, fps }], cosmetics: [{ id, slot, name, front, back }] }
  let mySkin = null; // { key, at, src, slim } – the player's skin for the previews
  async function loadLists() {
    if (lists) return lists;
    const [capes, cosmetics] = await Promise.all([api.plus.capes().catch(() => null), api.plus.cosmetics().catch(() => null)]);
    lists = { capes: capes?.capes ?? [], cosmetics: cosmetics?.items ?? [] };
    mine = { design: capes?.design ?? '', custom: capes?.custom ?? null };
    return lists;
  }
  const capeInfo = (id) => lists?.capes.find((c) => c.id === id) ?? null;
  const cosInfo = (slot, id) => lists?.cosmetics.find((c) => c.slot === slot && c.id === id) ?? null;
  /**
   * „Twoja własna peleryna” – two things of the Sklep that are no ready cape: Kreator peleryny (cape/design) and a cape
   * from one's own picture (cape/custom). Bought once (or with Hammer+) they open the designer / the file picker.
   */
  const MAKERS = { design: 'Kreator peleryny', custom: 'Własna peleryna z obrazka' };
  const isMaker = (e) => e.kind === 'cape' && Object.hasOwn(MAKERS, e.id);
  let mine = null; // the player's own design and picture – { design, custom } from the last loadLists
  /** What a thing is, without its name: „Peleryna”, „Ruchoma peleryna”, „Dodatek – Czapka” … */
  function kindLabel(e) {
    if (e.kind === 'emote' && DUO_EMOTES.has(e.id)) return 'Emotka w duecie';
    if (isMaker(e)) return 'Twoja własna peleryna';
    if (e.kind !== 'exclusive') return e.kind === 'cape' && e.moving ? 'Ruchoma peleryna' : KINDS[e.kind][0];
    if (e.type === 'cape') return 'Peleryna z obrazka';
    if (e.type === 'skin') return 'Skórka';
    if (e.type === 'emote') return 'Emotka';
    if (e.type === 'sky') return 'Niebo';
    return e.slot === 'cape' ? 'Peleryna' : (KINDS[e.slot]?.[0] ?? 'Dodatek');
  }
  /** The slot and id a thing is worn with: { slot, id } for a cape or a cosmetic – null for what is not worn here. */
  function wearOf(e) {
    if (e.kind === 'exclusive') return e.type === 'cosmetic' && e.slot !== 'spray' ? { slot: e.slot, id: e.ref } : null;
    return ['cape', 'wings', 'halo', 'hat', 'pet', 'trail', ...WORN_KINDS, ...ITEM_KINDS, ...STYLE_KINDS].includes(e.kind) ? { slot: e.kind, id: e.id } : null;
  }
  /** On a tile the kind stands under the name, so a cape goes by its own name alone – „Czerwone słońce” fits, „Peleryna Czerwone słońce” does not. */
  function tileName(e) {
    const short = e.kind === 'cape' ? (e.id === 'custom' ? 'Własny obrazek' : (capeInfo(e.id)?.name ?? null)) : null;
    return short ? h('b.ellipsis', { title: nameText(e) }, short) : nameEl(e, 'b.ellipsis');
  }
  /** The name as an element: the launcher's own name (translated in English) – the website's text stays as it is. */
  function nameEl(e, tag = 'b') {
    const own = ownName(e);
    return own ? h(tag, own) : HS.raw(h(tag, { title: e.name }, e.name));
  }
  function ownName(e) {
    if (e.kind === 'exclusive') return null;
    if (e.kind === 'emote') return EMOTES[e.id]?.[0] ?? null;
    if (e.kind === 'sky') return SKIES[e.id] ?? null;
    if (e.kind === 'spray') return FREE_SPRAYS[e.id] ?? SPRAYS[e.id] ?? null;
    if (isMaker(e)) return MAKERS[e.id];
    if (e.kind === 'cape') return capeInfo(e.id) ? `Peleryna ${capeInfo(e.id).name}` : null;
    const c = cosInfo(e.kind, e.id);
    if (!c) return null;
    if (ITEM_KINDS.includes(e.kind)) return c.full ?? c.name; // „Ognisty miecz”
    return e.kind === 'wings' ? `${c.name} skrzydła` : e.kind === 'halo' ? `${c.name} aureola` : e.kind === 'trail' ? `Smuga: ${c.name}` : c.name;
  }
  /** The plain text of a name – for a toast or a title. */
  const nameText = (e) => ownName(e) ?? e.name;

  /** The picture of a thing for a tile. */
  function pic(e, size = 76) {
    if (e.kind === 'exclusive') {
      if (e.type === 'cape') return e.image ? HS.capeView(e.image, size) : h('div.shop-none', icon('crown'));
      if (e.type === 'skin') return e.image ? HS.skinView(e.image, { slim: e.variant === 'slim', height: size + 14 }) : h('div.shop-none', icon('shirt'));
      if (e.type === 'emote') return emotePic(e.emote, size);
      if (e.type === 'sky') return h('img.shop-sky', { src: `assets/skies/${String(e.sky).replace(/^sky_/, '')}.png`, alt: '', draggable: 'false' });
      if (e.slot === 'cape') return HS.capeView(`assets/capes/${e.ref}.png`, size, { frames: capeInfo(e.ref)?.frames ?? 1, fps: capeInfo(e.ref)?.fps ?? 10 });
      if (ITEM_KINDS.includes(e.slot)) return itemSkinPic(cosInfo(e.slot, e.ref) ?? { id: e.ref });
      if (KINDS_OF_STYLE.includes(e.slot)) return stylePic(e.slot, e.ref, nameText(e));
      return h(`div.shop-cos.${e.slot}`, h('img', { src: `assets/cosmetics/${e.ref}-${BACK_PICS.includes(e.slot) ? 'back' : 'front'}.png`, alt: '', draggable: 'false' }));
    }
    if (isMaker(e)) return HS.capeDesign.makerPic(e.id, size, mine?.[e.id]);
    if (e.kind === 'cape') return HS.capeView(`assets/capes/${e.id}.png`, size, { frames: capeInfo(e.id)?.frames ?? (e.moving ? 0 : 1), fps: capeInfo(e.id)?.fps ?? 10 });
    if (e.kind === 'emote') return emotePic(e.id, size);
    if (e.kind === 'sky') return h('img.shop-sky', { src: `assets/skies/${e.id.replace(/^sky_/, '')}.png`, alt: '', draggable: 'false' });
    if (ITEM_KINDS.includes(e.kind)) return itemSkinPic(cosInfo(e.kind, e.id) ?? { id: e.id });
    if (KINDS_OF_STYLE.includes(e.kind)) return stylePic(e.kind, e.id, nameText(e));
    return h(`div.shop-cos.${e.kind}`, h('img', { src: `assets/cosmetics/${e.id}-${BACK_PICS.includes(e.kind) ? 'back' : 'front'}.png`, alt: '', draggable: 'false' }));
  }

  /**
   * An emote's picture: a still, telling frame of it on the player's own skin (js/emotefigure.js) – the plain icon
   * until it is drawn, and for good on a computer without WebGL. The icon stays as a small mark in the corner.
   */
  function emotePic(id, size = 76) {
    const el = h('div.shop-emote', icon(EMOTES[id]?.[1] ?? 'smile'), DUO_EMOTES.has(id) ? duoMark() : null);
    // on a tile the head stays under the badges in the corner
    HS.emoteFigure?.into(el, id, { skin: figureSkin, width: size > 100 ? 150 : 112, height: size > 100 ? 146 : 112, ...(size > 100 ? {} : { tall: 0.76, over: 0.21 }) });
    return el;
  }

  /* ── the wallet's state: the website's last answer, shared by every tab ── */
  state.hammers = null;
  api.on?.('hammers:update', (st) => {
    state.hammers = st;
    bus.emit('hammers', st);
  });
  const signedIn = () => Boolean(state.account && !state.account.needsLogin);
  /** The state of the account that is selected now – null when the last answer was for another one. */
  const current = () => (state.hammers && signedIn() && state.hammers.account?.id === state.account.id ? state.hammers : null);
  let asking = null;
  /** Asks the website (at most once a minute unless forced). check: look at Stripe for a pack that was just paid. Throws the website's own text. */
  async function load({ force = false, check = false } = {}) {
    if (!signedIn()) return null;
    const known = current();
    if (!force && !check && known && Date.now() - known.at < FRESH_MS) return known;
    asking ??= api.hammers.refresh({ check }).finally(() => (asking = null));
    return asking;
  }
  const entryOf = (key) => current()?.catalogue.find((e) => e.key === key) ?? null;
  /** Edycje limitowane: where a thing's edition stands now – by the website's clock, so a page left open past the end knows. */
  const lim = HS.limited;
  const editionState = (e) => lim.stateOf(e?.limited);
  /** Can the thing still be got (or has the player got it)? What is over leaves the shelves the very moment it ends. */
  const onShelf = (e) => Boolean(e.owned || lim.open(e.limited));
  /** What stands on the shelves now. */
  const shelves = (st = current()) => (st?.catalogue ?? []).filter(onShelf);
  /** The edition of a catalogue thing by its key, also of one the Sklep no longer sells: { until, from?, state } – null without one. */
  function editionOf(key) {
    const edition = entryOf(key)?.limited ?? current()?.limited?.[key] ?? null;
    return edition ? { ...edition, state: lim.stateOf(edition) } : null;
  }
  /** A thing the player cannot get now, as the window shows it: no price, only what it is and until when it could be got. */
  function goneEntry(key) {
    const edition = current()?.limited?.[key];
    const [kind, id] = String(key).split('/');
    return edition && Object.hasOwn(KINDS, kind) ? { key, kind, id, name: id, price: 0, owned: false, plus: false, limited: edition } : null;
  }
  /**
   * The account's running Hammer+ gives this thing now: it has it and there is nothing to buy (the owner, 19 December:
   * „jak już masz te rzeczy, to żeby pisało, że posiadasz już”). inPlus from a newer bot, else worked out the same way.
   */
  const inPlusOf = (e, st = current()) => Boolean(e && !e.owned && (e.inPlus || (e.plus && st?.plus)));
  /** Bought for good or given by the running Hammer+ – either way the player has it. */
  const hasIt = (e, st = current()) => Boolean(e?.owned || inPlusOf(e, st));
  /** „Masz” on a thing the player has – with the crown when Hammer+ gives it. */
  const haveChip = (e, st = current()) => (inPlusOf(e, st) ? HS.chip('Masz w Hammer+', 'ok', 'crown') : HS.chip('Masz', 'ok', 'check'));
  /** The time still left of a moment the state named (endsIn / resetsIn counted from when it was answered), in ms. */
  const restOf = (ms) => Math.max(0, ms - (Date.now() - (current()?.at ?? Date.now())));
  /** How long until a moment the state named: „7 h 12 min”. */
  function left(ms) {
    const m = Math.ceil(restOf(ms) / 60000);
    return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.max(1, m)} min`;
  }
  /** The part of the day the deal still has (its bar): 1 just after midnight, 0 at the next one. */
  const dayLeft = (ms) => Math.min(1, restOf(ms) / DAY_MS).toFixed(4);

  /* ── the counter in the title bar ── */
  function drawPill() {
    const pill = document.getElementById('tb-hammers');
    if (!pill) return;
    const st = current();
    pill.hidden = !st;
    if (!st) return;
    const waiting = st.plus && st.daily.available;
    pill.classList.toggle('gift', waiting);
    pill.title = waiting ? 'Twoje codzienne młotki z Hammer+ czekają – kliknij, żeby je odebrać' : 'Twoje młotki – kliknij, żeby otworzyć Sklep';
    pill.setAttribute('aria-label', pill.title);
    clear(pill, coin(), h('b', fmt.num(st.hammers)), waiting ? h('i.tb-hammers-dot', { 'aria-hidden': 'true' }) : null);
  }
  bus.on('hammers', drawPill);

  /* ── putting a bought thing on ── */
  const SPRAY_HOW = 'Graffiti malujesz w grze: spójrz na ścianę albo pod siebie i wciśnij V albo H → „Graffiti”.';
  const WORN_SAYS = { pet: 'Zwierzak jest przy Tobie.', title: 'Tytuł jest nad Twoim nickiem – zobaczysz go w grze w widoku F5.', entrance: 'Gotowe – odpali się, gdy wejdziesz na serwer.' };
  /** onDone(): the look changed later – in the designer that „Otwórz Kreator” opens. */
  async function wear(e, onDone = () => {}) {
    const w = wearOf(e);
    if (e.kind === 'cape' && e.id === 'design') return Boolean(await HS.openCapeDesigner({ onDone: () => ((lists = null), onDone()) }));
    if (e.kind === 'cape' && e.id === 'custom') {
      const res = await attempt(() => api.plus.pickCape());
      lists = null; // (the picture in the tile is the player's own from now on)
      if (res) HS.toast('ok', 'Twoja peleryna jest gotowa i założona.');
      return res;
    }
    if (e.kind === 'exclusive' && !w) {
      if (e.type === 'emote') return HS.toast('info', 'Emotkę użyjesz w grze – wciśnij H w Hammer Client.');
      if (e.slot === 'spray') return HS.toast('info', SPRAY_HOW);
      if (e.type === 'sky') return HS.toast('info', 'Niebo wybierzesz w grze: Hammer Client → Świat → Niebo.');
      const res = await attempt(() => api.codes.wear(e.id));
      if (res) HS.toast('ok', e.type === 'skin' ? 'Skórka jest założona.' : 'Peleryna jest założona.');
      return res;
    }
    if (e.kind === 'spray') return HS.toast('info', SPRAY_HOW);
    if (!w) return HS.toast('info', e.kind === 'emote' ? 'Emotkę użyjesz w grze – wciśnij H w Hammer Client.' : 'Niebo wybierzesz w grze: Hammer Client → Świat → Niebo.');
    const res = await attempt(() => (w.slot === 'cape' ? api.plus.setCape(w.id) : api.plus.setCosmetic(w.slot, w.id)));
    if (res) HS.toast('ok', WORN_SAYS[w.slot] ?? 'Założone – zobaczysz to na stronie Skórka i w grze.');
    return res;
  }

  /**
   * A plain figure for the previews of a player who wears a default skin (the launcher has no picture of those):
   * a 64×64 skin painted here – warm clay with a face, so wings, hats and capes still show on somebody.
   */
  let figure = null;
  function mannequin() {
    if (figure) return figure;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d');
    const fill = (color, ...boxes) => {
      g.fillStyle = color;
      for (const [x, y, w, hh] of boxes) g.fillRect(x, y, w, hh);
    };
    fill('#c9a184', [0, 0, 32, 16]); // head
    fill('#b78d70', [0, 8, 8, 8], [16, 8, 16, 8]); // its sides and back, a shade darker
    fill('#6b4a35', [8, 0, 8, 8], [8, 8, 8, 2], [0, 8, 8, 3], [16, 8, 16, 3]); // hair
    fill('#2c1d14', [9, 12, 2, 1], [13, 12, 2, 1]); // eyes
    fill('#a8765c', [11, 14, 2, 1]); // mouth
    fill('#e08a2e', [16, 16, 24, 16]); // shirt
    fill('#c9761f', [16, 20, 4, 12], [28, 20, 12, 12]);
    fill('#e08a2e', [40, 16, 16, 8], [32, 48, 16, 8]); // sleeves
    fill('#c9a184', [40, 24, 16, 8], [32, 56, 16, 8]); // arms
    fill('#3d4a6b', [0, 16, 16, 16], [16, 48, 16, 16]); // trousers
    fill('#2b3247', [0, 29, 16, 3], [16, 61, 16, 3]); // shoes
    figure = c.toDataURL('image/png');
    return figure;
  }
  /** The skin the previews are drawn on: the player's own, or the plain figure – { src, slim } (asked again after a moment, the skin may have changed). */
  async function skinForPreview() {
    const key = state.account?.id ?? '';
    if (!(mySkin?.key === key && Date.now() - mySkin.at < 10_000)) {
      const res = await api.skins.get().catch(() => null);
      mySkin = { key, at: Date.now(), src: res?.skin?.dataUrl ?? res?.skin?.url ?? null, slim: res?.skin?.variant === 'slim' };
    }
    return mySkin.src ? mySkin : { src: mannequin(), slim: false };
  }

  /**
   * The skin the emote figures wear: the player's own (kept a few minutes for the tiles – every ask goes to Mojang;
   * `fresh` asks like the other previews do), the plain figure when there is none or its picture cannot be drawn.
   */
  let skinAsked = null;
  function figureSkin(fresh = false) {
    const kept = mySkin?.key === (state.account?.id ?? '') && Date.now() - mySkin.at < 300_000;
    if (kept && !fresh) return Promise.resolve({ ...(mySkin.src ? mySkin : { src: mannequin(), slim: false }), fallback: mannequin() });
    skinAsked ??= skinForPreview()
      .then((skin) => ({ ...skin, fallback: mannequin() }))
      .finally(() => (skinAsked = null));
    return skinAsked;
  }

  /**
   * The stage of an emote: the player's own skin really doing it, in a loop – a duo emote together with Hammer Bot,
   * the launcher's robot. Until it is drawn (and for good on a computer without WebGL) the plain icon stands there.
   */
  function emoteStage(id) {
    const duo = DUO_EMOTES.has(id);
    const glow = () => h('span.shop-stage-glow', { 'aria-hidden': 'true' });
    const box = h('div.shop-stage.k-emote', glow(), h('div.shop-emote', icon(EMOTES[id]?.[1] ?? 'smile'), duo ? duoMark() : null));
    figureSkin(true)
      .then((skin) => (box.isConnected ? HS.emoteFigure?.stage(id, { skin }) : null))
      .then((el) => {
        if (!el || !box.isConnected) return;
        box.classList.add('live');
        clear(box, glow(), h('span.emote-light', { 'aria-hidden': 'true' }), el, duo ? duoMark() : null, h('p.emote-who', duo ? 'Ty i Hammer Bot – w grze drugą połowę gra inny gracz.' : 'Tak zagra ją Twoja postać.'));
      })
      .catch(() => {});
    return box;
  }

  /**
   * The preview of a thing of „Styl”: the title over the player's own figure, the entrance around it, the graffiti on a
   * wall of blocks. half: the figure to the waist (Skórka → Styl), else the whole of it.
   */
  function styleStage(kind, id, name = '') {
    if (kind === 'spray') return h('div.shop-stage.k-spray.sty-wall', sprayPic(id, '.big'));
    const box = h(`div.shop-stage.k-${kind}.sty-sky`, kind === 'entrance' ? entrancePic(id) : null, h('div.sty-figure', kind === 'title' ? nameTag(id, name) : null));
    skinForPreview().then((skin) => {
      if (box.isConnected) box.querySelector('.sty-figure').append(HS.skinView(skin.src, { slim: skin.slim, height: kind === 'title' ? 170 : 136 }));
    });
    return box;
  }

  /** The big preview of a thing: on the player's own skin where it is worn, the picture itself otherwise. */
  function stageOf(e) {
    const emote = e.kind === 'emote' ? e.id : e.kind === 'exclusive' && e.type === 'emote' ? e.emote : null;
    if (emote) return emoteStage(emote);
    const style = e.kind === 'exclusive' ? (e.type === 'cosmetic' ? e.slot : null) : e.kind;
    if (KINDS_OF_STYLE.includes(style)) return styleStage(style, e.kind === 'exclusive' ? e.ref : e.id, nameText(e));
    const box = h(`div.shop-stage.k-${e.kind === 'exclusive' ? (e.type === 'cosmetic' ? e.slot : e.type) : e.kind}`, h('span.shop-stage-glow', { 'aria-hidden': 'true' }), pic(e, 132));
    const w = wearOf(e);
    const capeSrc = isMaker(e) ? HS.capeDesign.makerUrl(e.id, mine?.[e.id]) : e.kind === 'cape' ? `assets/capes/${e.id}.png` : e.kind === 'exclusive' && e.type === 'cape' ? e.image : e.kind === 'exclusive' && e.slot === 'cape' ? `assets/capes/${e.ref}.png` : null;
    if ((!w && !capeSrc) || ITEM_KINDS.includes(w?.slot)) return box; // (an item skin: big on its own light – it is held, not worn on the figure)
    skinForPreview().then((skin) => {
      if (!box.isConnected) return;
      if (capeSrc) {
        const info = capeInfo(w?.id ?? '');
        return clear(box, h('span.shop-stage-glow', { 'aria-hidden': 'true' }), HS.skinView(skin.src, { slim: skin.slim, back: true, height: 204, cape: capeSrc, capeFrames: info?.frames ?? 1, capeFps: info?.fps ?? 10 }), pic(e, 96));
      }
      const c = cosInfo(w.slot, w.id);
      if (!c) return undefined;
      const look = (view) => (c[view] ? [{ id: c.id, slot: c.slot, src: `assets/cosmetics/${c.id}-${view}.png`, ...c[view] }] : []);
      // A pet is small beside the player: one view with it at its true size, and its picture big next to it.
      if (w.slot === 'pet') return clear(box, h('span.shop-stage-glow', { 'aria-hidden': 'true' }), HS.skinView(skin.src, { slim: skin.slim, height: 186, look: look('front') }), h('div.shop-stage-pet', pic(e, 96)));
      return clear(box, h('span.shop-stage-glow', { 'aria-hidden': 'true' }), HS.skinView(skin.src, { slim: skin.slim, height: 186, look: look('front') }), HS.skinView(skin.src, { slim: skin.slim, back: true, height: 186, look: look('back') }));
    });
    return box;
  }

  /** What the player gets, in one sentence per kind. */
  function aboutOf(e) {
    const kind = e.kind === 'exclusive' ? (e.type === 'cosmetic' ? e.slot : e.type) : e.kind;
    if (isMaker(e) && e.id === 'design') return 'Sam projektujesz pelerynę: wzór, dowolne kolory, znak i obszycie. Kupujesz raz, a projekt zmieniasz, ile razy chcesz. Widzisz ją Ty i gracze, którzy też mają Hammer Client.';
    if (isMaker(e)) return 'Wgrywasz własny obrazek (PNG 64×32 albo większy) i nosisz go jako pelerynę. Kupujesz raz, a obrazek zmieniasz, ile razy chcesz. Widzisz ją tylko Ty – inni gracze nie widzą obrazków z cudzych komputerów.';
    if (kind === 'emote' && DUO_EMOTES.has(e.kind === 'exclusive' ? e.emote : e.id)) return 'Gracie ją we dwoje: w grze przytrzymaj H, stań przy graczu z Hammer Client, spójrz na niego i wybierz ją na stronie „W duecie” – on przyjmuje klawiszem U.';
    if (kind === 'emote') return 'Odpalasz ją w grze klawiszem H (koło emotek). Widzą ją gracze, którzy też mają Hammer Client.';
    if (kind === 'sky') return 'Wybierasz je w grze: Hammer Client → Świat → Niebo. Widzisz je tylko Ty – potrzebny jest Hammer Client 2.9 albo nowszy.';
    if (kind === 'skin') return 'Skórka trafia na Twoje konto Microsoft i do „Twoich skórek” – widzą ją wszyscy gracze.';
    if (kind === 'pet') return 'Chodzi albo lata przy Tobie w grze. Widzisz go Ty i gracze, którzy też mają Hammer Client.';
    if (kind === 'trail') return 'Ciągnie się za Tobą, kiedy idziesz. Widzisz ją Ty (w widoku F5) i gracze, którzy też mają Hammer Client.';
    if (kind === 'shirt') return 'Leży na tułowiu i rękach Twojej skórki – pasuje do szerokich i wąskich rąk, zbroja zakłada się na wierzch. Widzisz to Ty (w widoku F5) i gracze, którzy też mają Hammer Client.';
    if (kind === 'pants') return 'Leżą na nogach Twojej skórki i ruszają się razem z nimi. Widzisz je Ty (w widoku F5) i gracze, którzy też mają Hammer Client.';
    if (kind === 'shoes') return 'Siedzą na stopach Twojej skórki. Widzisz je Ty (w widoku F5) i gracze, którzy też mają Hammer Client.';
    if (kind === 'hands') return 'Siedzi na dłoniach i nadgarstkach Twojej skórki – pasuje do szerokich i wąskich rąk, także na rękawie bluzy. Widzisz to Ty (w widoku F5) i gracze, którzy też mają Hammer Client.';
    if (kind === 'neck') return 'Wisi na szyi Twojej skórki, na wierzchu koszulki – pod napierśnikiem tego nie widać. Widzisz to Ty (w widoku F5) i gracze, którzy też mają Hammer Client.';
    if (kind === 'face') return 'Siedzi na twarzy Twojej skórki – pod hełmem tego nie widać. Widzisz to Ty (w widoku F5) i gracze, którzy też mają Hammer Client.';
    if (kind === 'back') return 'Wisi na plecach Twojej skórki – z elytrą tego nie widać. Widzisz to Ty (w widoku F5) i gracze, którzy też mają Hammer Client.';
    if (kind === 'aura') return 'Krąży wokół Ciebie w grze. Widzisz ją Ty (w widoku F5) i gracze, którzy też mają Hammer Client.';
    if (kind === 'sword') return 'Tak wygląda każdy miecz w Twojej ręce – drewniany, żelazny, diamentowy… Na pasku i w ekwipunku zostaje zwykły. Widzisz to Ty i gracze, którzy też mają Hammer Client 2.9 albo nowszy.';
    if (kind === 'pickaxe') return 'Tak wygląda każdy kilof w Twojej ręce – drewniany, żelazny, diamentowy… Na pasku i w ekwipunku zostaje zwykły. Widzisz to Ty i gracze, którzy też mają Hammer Client 2.9 albo nowszy.';
    if (kind === 'axe') return 'Tak wygląda każda siekiera w Twojej ręce – drewniana, żelazna, diamentowa… Na pasku i w ekwipunku zostaje zwykła. Widzisz to Ty i gracze, którzy też mają Hammer Client 3.0.3 albo nowszy.';
    if (kind === 'shield') return 'Tak wygląda tarcza w Twojej ręce – także gdy się zasłaniasz. Tarcza z własnym wzorem z krosna zostaje bez zmian. Widzisz to Ty i gracze, którzy też mają Hammer Client 3.0.3 albo nowszy.';
    if (kind === 'trident') return 'Tak wygląda trójząb w Twojej ręce – także przed rzutem. Na pasku i w ekwipunku zostaje zwykły. Widzisz to Ty i gracze, którzy też mają Hammer Client 3.0.3 albo nowszy.';
    if (kind === 'title') return 'Stoi nad Twoim nickiem. Widzisz go Ty (w widoku F5) i gracze, którzy też mają Hammer Client 3.0.3 albo nowszy.';
    if (kind === 'entrance') return 'Odpala się tam, gdzie stoisz, kiedy wchodzisz na serwer. Widzisz je Ty i gracze obok, którzy też mają Hammer Client 3.0.3 albo nowszy.';
    if (kind === 'spray') return 'Malujesz je w grze: spójrz na ścianę albo pod siebie i wciśnij V albo wybierz wzór z koła emotek (H, strona „Graffiti”). Widzisz je Ty i gracze, którzy też mają Hammer Client 3.0.3 albo nowszy – bloki na serwerze się nie zmieniają.';
    if (kind === 'bow') return 'Tak wygląda łuk w Twojej ręce – także naciągnięty. Na pasku i w ekwipunku zostaje zwykły. Widzisz to Ty i gracze, którzy też mają Hammer Client 2.9 albo nowszy.';
    return 'Rysuje to Hammer Client – widzisz to Ty i gracze, którzy też mają Hammer Client.';
  }

  /** How an emote is played in the game – the same words as in its Sklep window. */
  const emoteAbout = (id) => aboutOf({ kind: 'emote', id });

  /**
   * The dates of a limited edition, said plainly in the window of the thing: until when it can be bought and what happens
   * then; over: that nobody new gets it; the player's own: since when it is theirs.
   */
  function editionBox(e, edition) {
    const { from, until } = e.limited;
    const small = (...text) => h('small', ...text);
    if (e.owned) {
      return h(
        'div.lim-box.own',
        icon('check-circle'),
        h(
          'div',
          h('b', e.got ? `Twoja od ${fmt.date(e.got)}` : 'Jest Twoja na zawsze'),
          edition === 'over' ? small(`Edycja skończyła się ${lim.moment(until)}. Nikt nowy już jej nie dostanie.`) : small(`Do zdobycia do ${lim.moment(until)} – potem mają ją tylko ci, którzy zdążyli.`),
        ),
      );
    }
    if (edition === 'over') return h('div.lim-box.over', icon('lock'), h('div', h('b', 'Już niedostępna'), small(`Była do zdobycia do ${lim.moment(until)}. Mają ją tylko ci, którzy zdążyli.`)));
    if (edition === 'waits') return h('div.lim-box.waits', icon('clock'), h('div', h('b', `Wkrótce – od ${lim.moment(from)}`), small(`Do zdobycia do ${lim.moment(until)} – potem mają ją tylko ci, którzy zdążyli.`)));
    const heat = lim.heat(until - lim.clock());
    return h(
      `div.lim-box${heat ? `.${heat}` : ''}`,
      icon('clock'),
      h('div', h('b', `Do kupienia do ${lim.moment(until)}`), small('Potem mają ją tylko ci, którzy zdążyli.')),
      h('div.lim-box-left', h('small', 'Jeszcze'), lim.number(until)),
    );
  }

  /** „Kup młotki”: straight to the packs. */
  function openPacks() {
    tab = 'hammers';
    HS.go('shop');
  }

  /**
   * The window of one thing: a preview, what it is, the price against the wallet and „Kup”. onDone(): after a
   * purchase or after it was put on – the tab that opened the window draws itself again. within: opened over the cape
   * designer – after the purchase „Wróć do projektu” leads back to it.
   */
  function itemDialog(key, { onDone = () => {}, within = false } = {}) {
    let e = entryOf(key) ?? goneEntry(key);
    if (!e) return HS.toast('warning', 'Tej rzeczy nie ma już w Sklepie – odśwież Sklep.');
    const body = h('div.shop-buy');
    const foot = h('div.shop-buy-foot');
    const offs = [bus.on('limited', () => again()), bus.on('hammers', () => again())];
    const m = HS.modal({ title: nameText(e), icon: KINDS[e.kind][2], body, foot, wide: true, onClose: () => offs.forEach((off) => off()) });
    let drawn = null; // where the edition stood when the window was drawn – it is drawn again only when that changed
    const again = () => {
      const now = `${editionState(entryOf(key) ?? e)}|${Boolean(entryOf(key))}`;
      if (m.box.isConnected && e.limited && drawn !== now) draw();
    };
    const draw = (bought = null) => {
      e = entryOf(key) ?? (e.limited ? { ...e, limited: current()?.limited?.[key] ?? e.limited } : e);
      const edition = editionState(e);
      drawn = `${edition}|${Boolean(entryOf(key))}`;
      if (edition && edition !== 'runs' && !e.owned) return drawGone(edition);
      const st = current();
      const have = st?.hammers ?? 0;
      const short = Math.max(0, e.price - have);
      const inPlus = inPlusOf(e, st);
      const chips = [
        HS.chip(kindLabel(e), 'accent', KINDS[e.kind][2]),
        edition ? HS.chip('Edycja limitowana', 'gold', 'clock') : null,
        inPlus ? HS.chip('W Twoim Hammer+', 'gold', 'crown') : HS.chip('Na zawsze', null, 'check'),
        e.deal ? HS.chip('Okazja dnia', 'gold', 'percent') : null,
        e.og ? HS.chip(e.total ? `Edycja OG · ${e.total} szt.` : 'Edycja OG', 'gold', 'gem') : null,
        e.left != null && !e.owned ? HS.chip(e.left ? `Zostało ${e.left}` : 'Wyprzedane', e.left ? 'warn' : 'err', 'clock') : null,
      ];
      const price = e.owned
        ? h('div.shop-buy-own', icon('check-circle'), h('div', h('b', bought ? 'Kupione!' : 'Masz to'), h('small', bought ? 'Jest Twoje na zawsze – także bez Hammer+.' : 'Jest Twoje na zawsze – także bez Hammer+.')))
        : inPlus
          ? h('div.shop-buy-own.plus', icon('crown'), h('div', h('b', 'Masz to już w Hammer+'), h('small', 'Nie musisz tego kupować – działa, dopóki masz Hammer+.')))
          : h(
            'div.shop-buy-price',
            h('div.shop-buy-line', h('span', 'Cena'), h('div.shop-buy-val', e.was ? h('s', fmt.num(e.was)) : null, coins(e.price, '.big'))),
            // every discount in the price, said plainly: the day's deal and Hammer+'s own (they add up)
            e.deal && st?.deal ? h('div.shop-buy-line.off', h('span', 'Okazja dnia'), h('b', `−${st.deal.percent}%`)) : null,
            e.plusOff ? h('div.shop-buy-line.off', h('span', 'Zniżka z Hammer+'), h('b', `−${e.plusOff}%`)) : null,
            e.plusPrice && !st?.plus ? h('div.shop-buy-line.plus', h('span', 'Z Hammer+'), coins(e.plusPrice)) : null,
            h('div.shop-buy-line', h('span', 'Masz'), coins(have)),
            short ? h('div.shop-buy-line.short', h('span', 'Brakuje Ci'), coins(short)) : h('div.shop-buy-line.after', h('span', 'Po zakupie zostanie'), coins(have - e.price)),
          );
      clear(
        body,
        stageOf(e),
        h(
          'div.shop-buy-info',
          nameEl(e, 'h3'),
          h('div.shop-buy-chips', chips),
          edition ? editionBox(e, edition) : null,
          e.kind === 'exclusive' && e.description ? HS.raw(h('p.shop-buy-desc', e.description)) : null,
          h('p.hint', aboutOf(e)),
          price,
          e.locked && !e.owned ? HS.raw(h('p.cloud-note', icon('info'), e.locked)) : null,
          st?.plus && !e.plus && !e.owned && e.plusOff ? h('p.shop-buy-note', icon('crown'), h('span', 'Tego nie ma w zestawie Hammer+, ale z Hammer+ płacisz mniej.')) : null,
          e.plus && !st?.plus && !e.owned ? h('button.shop-buy-plus', { type: 'button', onclick: () => (m.close(), HS.go('plus')) }, icon('crown'), h('span', isMaker(e) ? 'Albo Hammer+ – z nim masz to za darmo' : 'Albo Hammer+ – to jest w jego zestawie'), icon('chevron-right')) : null,
          !e.plus && !st?.plus && !e.owned && e.plusPrice ? h('button.shop-buy-plus', { type: 'button', onclick: () => (m.close(), HS.go('plus')) }, icon('crown'), h('span', 'Z Hammer+ kupisz to taniej'), icon('chevron-right')) : null,
        ),
      );
      const buy = h('button.btn.primary', { type: 'button', disabled: Boolean(e.locked) }, h('span', 'Kup za'), coins(e.price));
      buy.onclick = () =>
        HS.busy(buy, async () => {
          const res = await attempt(() => api.hammers.buy(key));
          // (refused because the edition has just ended: the shelves are asked again, the window says it is over)
          if (!res) return e.limited ? void load({ force: true }).catch(() => {}) : undefined;
          HS.sound?.play?.('success');
          const given = res.bought?.support;
          if (given?.amount) HS.toast('ok', `Twój zakup wsparł ${given.creator}: +${fmt.num(given.amount)} ${fmt.plural(given.amount, 'młotek', 'młotki', 'młotków')} dla twórcy.`, 5000);
          draw(true);
          onDone();
          return undefined;
        });
      const maker = isMaker(e);
      const put = h('button.btn.primary', { type: 'button' }, icon(maker ? (e.id === 'design' ? 'brush' : 'upload') : 'check'), maker ? (within ? 'Wróć do projektu' : e.id === 'design' ? 'Otwórz Kreator' : 'Wgraj obrazek') : e.kind === 'pet' || e.slot === 'pet' ? 'Przywołaj' : 'Załóż teraz');
      put.onclick = () =>
        HS.busy(put, async () => {
          if (within) return m.close();
          if (await wear(e, onDone)) {
            m.close();
            onDone();
          }
          return undefined;
        });
      // designing costs nothing – the player sees what they would buy
      const tryIt = maker && e.id === 'design' && !within && !e.owned && !inPlus ? h('button.btn', { type: 'button', onclick: () => (m.close(), HS.openCapeDesigner({ onDone })) }, icon('brush'), 'Wypróbuj za darmo') : null;
      const wearable = Boolean(wearOf(e)) || (e.kind === 'exclusive' && (e.type === 'cape' || e.type === 'skin'));
      clear(
        foot,
        h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, e.owned || inPlus ? 'Zamknij' : 'Anuluj'),
        tryIt,
        e.owned || inPlus ? (wearable ? put : null) : short ? h('button.btn.primary', { type: 'button', onclick: () => (m.close(), openPacks()) }, coin(), h('span', 'Kup młotki')) : buy,
      );
    };
    /** A thing nobody new can get (the edition is over) or not yet: what it is, the dates – no price and no „Kup”. */
    function drawGone(edition) {
      clear(
        body,
        stageOf(e),
        h(
          'div.shop-buy-info.gone',
          nameEl(e, 'h3'),
          h('div.shop-buy-chips', HS.chip(kindLabel(e), 'accent', KINDS[e.kind][2]), HS.chip('Edycja limitowana', 'gold', 'clock'), e.og ? HS.chip(e.total ? `Edycja OG · ${e.total} szt.` : 'Edycja OG', 'gold', 'gem') : null),
          editionBox(e, edition),
          h('p.hint', aboutOf(e)),
        ),
      );
      clear(foot, h('button.btn.primary', { type: 'button', onclick: () => m.close() }, 'Zamknij'));
    }
    loadLists().then(() => {
      if (!m.box.isConnected) return;
      m.box.querySelector('.modal-head h2').textContent = nameText(e); // (opened from another tab: the launcher's own name once the lists are there)
      draw();
    });
    draw();
    return m;
  }

  /*
   * ── „Wspieraj twórcę” – like a creator code in a big game: typed once, prices stay the same, and the creator gets
   * a part (supportPercent) of every purchase with młotki for supportDays days; then the player types it again ──
   */
  const daysLeft = (s) => Math.max(1, Math.ceil((s.until - Date.now()) / DAY_MS));
  /** The player's support now: { code, creator, since, until } – null when none runs (or the website has none). */
  const supportOf = (st = current()) => (st?.supportPercent ? st.support : null);
  /** A code as a creator code is typed: capitals, digits, „-” and „_”. */
  const codeOnly = (text) => String(text ?? '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);

  function supportDialog({ onDone = () => {}, code: first = '' } = {}) {
    const body = h('div.support-dlg');
    const foot = h('div.support-foot');
    const m = HS.modal({ title: 'Wspieraj twórcę', icon: 'heart', body, foot });
    let changing = false;
    const done = () => {
      try {
        onDone();
      } catch {
        // (the page draws itself again on the next state anyway)
      }
    };
    const draw = () => {
      const st = current();
      if (!st?.supportPercent) return m.close();
      const s = supportOf(st);
      const percent = st.supportPercent;
      const days = st.supportDays || 14;
      const facts = h(
        'div.support-facts',
        h('div.support-fact', icon('tag'), h('b', 'Ta sama cena'), h('small', 'Płacisz tyle, ile zawsze')),
        h('div.support-fact.gold', icon('heart'), h('b', `${percent}% dla twórcy`), h('small', 'z każdego zakupu za młotki')),
        h('div.support-fact', icon('clock'), h('b', fmt.count(days, 'dzień', 'dni', 'dni')), h('small', 'potem wpisujesz kod jeszcze raz')),
      );
      if (s && !changing) {
        const total = Math.max(1, s.until - s.since);
        const rest = Math.max(0, Math.min(1, (s.until - Date.now()) / total));
        const n = daysLeft(s);
        clear(
          body,
          h(
            'div.support-now',
            fx.embers(7, `support-${s.code}`, 120),
            h('span.support-heart', icon('heart')),
            h('div.grow', h('small', 'Wspierasz'), HS.raw(h('b.support-name', s.creator)), h('span.support-code', h('span', 'kod'), ' ', HS.raw(h('b', s.code)))),
            h('div.support-days', h('b', String(n)), h('small', `${fmt.plural(n, 'dzień', 'dni', 'dni')} jeszcze`)),
          ),
          h('div.support-bar', { role: 'progressbar', 'aria-label': 'Ile dni wsparcia zostało', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(rest * 100)) }, h('i', { style: { '--left': rest.toFixed(3) } })),
          h('p.support-text', h('span', 'Ceny się nie zmieniają –'), ' ', HS.raw(h('b', s.creator)), ' ', h('span', `dostaje od nas ${percent}% z każdego Twojego zakupu za młotki.`), ' ', h('span', `Wsparcie działa do ${fmt.date(s.until)}.`)),
          facts,
        );
        const change = h('button.btn.ghost', { type: 'button', onclick: () => ((changing = true), draw()) }, icon('undo'), 'Zmień kod');
        const stop = h('button.btn.ghost.danger', { type: 'button' }, icon('close'), 'Przestań wspierać');
        stop.onclick = () =>
          HS.busy(stop, async () => {
            const res = await attempt(() => api.hammers.support({ stop: true }));
            if (!res) return;
            HS.toast('info', 'Już nie wspierasz twórcy. Kod możesz wpisać jeszcze raz w każdej chwili.');
            draw();
            done();
          });
        clear(foot, stop, h('span.grow'), change, h('button.btn.primary', { type: 'button', onclick: () => m.close() }, 'Gotowe'));
        return undefined;
      }
      const ended = !s && st.supportEnded;
      const input = h('input.input.code-input.support-input', { maxLength: 24, placeholder: 'np. KODTWORCY', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Wpisz kod twórcy', value: codeOnly(first || (ended ? ended.code : '')) });
      const said = h('p.shop-code-error', { hidden: true, role: 'alert' });
      input.addEventListener('input', () => {
        const at = input.selectionStart;
        input.value = codeOnly(input.value);
        input.setSelectionRange(at, at);
        said.hidden = true;
      });
      const go = h('button.btn.primary.support-go', { type: 'submit' }, icon('heart'), 'Wspieraj');
      const form = h('form.support-form', h('label.support-label', { for: 'support-code' }, 'Wpisz kod twórcy'), h('div.support-row', Object.assign(input, { id: 'support-code' }), go), said);
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const typed = codeOnly(input.value);
        if (!typed) return input.focus();
        said.hidden = true;
        return HS.busy(go, async () => {
          try {
            const res = await api.hammers.support(typed);
            changing = false;
            HS.sound?.play?.('success');
            HS.toast('ok', `Wspierasz ${res.support.creator}! Ceny się nie zmieniają, a twórca dostaje ${percent}% z Twoich zakupów przez ${fmt.count(days, 'dzień', 'dni', 'dni')}.`, 6000);
            draw();
            done();
          } catch (err) {
            // the website's own sentence, under the field – where the player typed
            Object.assign(said, { textContent: err?.message ?? String(err), hidden: false });
            input.focus();
          }
        });
      });
      clear(
        body,
        h(
          'div.support-hero',
          fx.aurora('.support-aurora'),
          h('span.support-heart.big', icon('heart')),
          h('div', h('b', 'Wspieraj ulubionego twórcę'), h('p', h('span', 'Wpisz kod twórcy, którego oglądasz. Ceny w Sklepie'), ' ', h('b', 'się nie zmieniają'), h('span', ', a twórca dostaje od nas'), ' ', h('b', `${percent}%`), ' ', h('span', 'wartości każdego Twojego zakupu za młotki.'))),
        ),
        facts,
        ended ? h('div.support-ended', icon('info'), h('p', h('span', ended.why === 'off' ? 'Kod od' : 'Twoje wsparcie dla'), ' ', HS.raw(h('b', ended.creator)), ' ', h('span', ended.why === 'off' ? 'już nie działa – wpisz inny kod.' : `skończyło się po ${fmt.count(days, 'dniu', 'dniach', 'dniach')} – wpisz kod jeszcze raz, żeby dalej wspierać.`))) : null,
        form,
        h('p.hint.support-small', icon('info'), h('span', 'Tutaj ceny się nie zmieniają. Ten sam kod daje rabat na Hammer+, paczki młotków i oferty – w zakładce „Hammer+ i młotki” wpisze się sam. Twórca nie widzi, kto go wspiera.')),
      );
      clear(foot, h('button.btn.ghost', { type: 'button', onclick: () => (s && changing ? ((changing = false), draw()) : m.close()) }, s && changing ? 'Wróć' : 'Anuluj'));
      return undefined;
    };
    draw();
    return m;
  }

  /** The head's button: „Wspieraj twórcę”, or whom the player supports now and for how long. */
  function supportButton(onDone) {
    const st = current();
    if (!st?.supportPercent) return null;
    const s = supportOf(st);
    const open = () => supportDialog({ onDone });
    if (!s) return h(`button.btn.support-btn${st.supportEnded ? '.ended' : ''}`, { type: 'button', title: 'Wpisz kod twórcy – ceny się nie zmieniają, a twórca dostaje część Twoich zakupów', onclick: open }, icon('heart'), h('span', 'Wspieraj twórcę'), st.supportEnded ? h('i.support-dot', { 'aria-label': 'Wsparcie się skończyło' }) : null);
    const n = daysLeft(s);
    return h('button.btn.support-btn.on', { type: 'button', title: `Wspierasz ${s.creator} jeszcze ${n} ${fmt.plural(n, 'dzień', 'dni', 'dni')} – kliknij, żeby zmienić`, onclick: open }, icon('heart'), h('span.support-who', h('small', 'Wspierasz'), HS.raw(h('b', s.creator))));
  }

  /* ── the page ── */
  let tab = 'featured';
  let missingOnly = false;

  function render(root) {
    const body = h('div');
    let alive = true;
    let failed = null;
    let ticking = null;

    const needLogin = () => h('div.card', HS.empty('store', 'Zaloguj się, żeby wejść do Sklepu', 'Młotki i zakupy są przypisane do Twojego konta Minecraft – po zalogowaniu masz je na każdym komputerze.', h('button.btn.primary', { onclick: () => HS.login() }, icon('user-plus'), 'Zaloguj się kontem Microsoft')));

    /* one thing in the grid */
    function tile(e) {
      const st = current();
      const have = hasIt(e, st);
      const badges = [
        e.deal ? h('span.shop-badge.deal.fx-beat', `−${st.deal?.percent ?? 0}%`) : null,
        editionState(e) ? lim.badge() : null,
        // in the set: free while Hammer+ runs („Hammer+” on the picture, with or without it)
        e.plus && !e.owned ? h('span.shop-badge.plus', { title: st.plus ? 'Masz to teraz w Hammer+' : 'W zestawie Hammer+' }, icon('crown'), 'Hammer+') : null,
        e.og ? h('span.shop-badge.og', icon('gem'), 'OG') : null,
        e.moving || (cosInfo(e.kind, e.id)?.frames ?? 1) > 1 ? h('span.shop-badge.move', 'Ruchoma') : null,
        e.left != null && !e.owned && e.left <= 20 ? h('span.shop-badge.left', e.left ? `Zostało ${e.left}` : 'Wyprzedane') : null,
      ];
      const foot = have ? haveChip(e, st) : h('span.shop-price', e.was ? h('s', fmt.num(e.was)) : null, coins(e.price));
      // without Hammer+: what a thing outside the set would cost with it („175 🔨 z Hammer+”) – one in the set comes with it
      const withPlus = !e.owned && !st.plus && !e.plus && e.plusPrice ? h('span.shop-plusprice', { title: 'Tyle zapłacisz z aktywnym Hammer+' }, coins(e.plusPrice), h('span', 'z Hammer+')) : null;
      return h(
        `button.shop-item.k-${e.kind === 'exclusive' ? (e.type === 'cosmetic' ? e.slot : e.type) : e.kind}${editionState(e) ? '.lim' : ''}${have ? '.owned' : ''}${inPlusOf(e, st) ? '.inplus' : ''}${e.deal ? '.deal' : ''}${e.kind === 'exclusive' ? '.excl' : ''}`,
        { type: 'button', 'data-key': e.key, title: have ? 'Masz to – kliknij, żeby zobaczyć' : 'Kliknij, żeby zobaczyć i kupić', onclick: () => itemDialog(e.key, { onDone: draw }) },
        h('div.shop-item-pic', h('span.shop-item-glow', { 'aria-hidden': 'true' }), pic(e), h('div.shop-badges', badges)),
        tileName(e),
        h('small', kindLabel(e)),
        foot,
        withPlus,
        editionState(e) === 'runs' && !have ? lim.countdown(e.limited.until) : null,
      );
    }

    /* „Limitowane”: what can be got only until a date, the nearest end first – at the top while there is something to catch */
    const limitedNow = () => shelves().filter((e) => editionState(e) === 'runs').sort((a, b) => Number(hasIt(a)) - Number(hasIt(b)) || a.limited.until - b.limited.until);
    function limitedShelf() {
      const list = limitedNow();
      const st = current();
      if (tab === 'limited' || !list.some((e) => !hasIt(e, st))) return null; // (the player has them all: the tab still shows them)
      const next = Math.min(...list.map((e) => e.limited.until));
      return h(
        'section.shop-limited',
        fx.aurora('.limited'),
        fx.embers(12, `limited-${next}`, 260),
        h(
          'div.shop-limited-head',
          h('span.shop-limited-ico', icon('clock')),
          h('div.grow', h('b', 'Limitowane'), h('small', 'Do zdobycia tylko do wyznaczonego dnia – potem mają je tylko ci, którzy zdążyli.')),
          list.length > 1 ? h('span.shop-limited-next', h('small', 'Pierwsza znika za'), lim.number(next)) : null,
          list.length > SHELF ? h('button.btn.sm', { type: 'button', onclick: () => ((tab = 'limited'), draw()) }, h('span', 'Zobacz wszystkie'), h('b', String(list.length)), icon('chevron-right')) : null,
        ),
        h('div.shop-items', list.slice(0, SHELF).map(tile)),
      );
    }

    /* „Okazja dnia” */
    function dealCard() {
      const st = current();
      const e = st.deal && shelves(st).find((x) => x.key === st.deal.key);
      if (!e) return null;
      const have = hasIt(e, st);
      return h(
        `button.shop-deal${have ? '.owned' : ''}`,
        { type: 'button', 'data-key': e.key, onclick: () => itemDialog(e.key, { onDone: draw }) },
        h('span.shop-deal-rays', { 'aria-hidden': 'true' }),
        fx.aurora('.deal'),
        have ? null : fx.embers(14, e.key, 230),
        h('div.shop-deal-pic', pic(e, 118)),
        h(
          'div.shop-deal-txt',
          h('span.shop-eyebrow', icon('percent'), h('span', 'Okazja dnia'), h('em.fx-beat', `−${st.deal.percent}%`)),
          nameEl(e, 'b'),
          h('small', kindLabel(e)),
          have ? haveChip(e, st) : h('span.shop-price.big.fx-sheen', h('s', fmt.num(e.was)), coins(e.price, '.big')),
          h('span.shop-deal-left', icon('clock'), h('span', 'Jeszcze'), h('b', { 'data-left': 'deal' }, left(st.deal.endsIn))),
          // what is left of the Polish day: the bar empties towards midnight, when the next deal comes
          h('span.shop-deal-day', { title: 'Okazja kończy się o północy – potem przychodzi następna', 'aria-hidden': 'true' }, h('i', { 'data-day': 'deal', style: { '--left': dayLeft(st.deal.endsIn) } })),
          have ? null : h('span.shop-deal-go', h('span', 'Zobacz okazję'), icon('chevron-right')),
        ),
      );
    }

    /* the daily młotki of Hammer+ */
    function dailyCard() {
      const st = current();
      if (!st.daily.amount) return null;
      const amount = st.daily.amount;
      if (!st.plus) {
        return h(
          'div.shop-daily.locked',
          h('div.shop-daily-coin', coin('.xl'), h('em', `+${amount}`)),
          h('div.shop-daily-txt', h('span.shop-eyebrow', icon('gift'), h('span', 'Codzienne młotki')), h('b', h('span', 'Z Hammer+ dostajesz'), coins(amount), h('span', 'dziennie')), h('small', 'Odbierasz je tutaj jednym kliknięciem – codziennie, dopóki Hammer+ działa.')),
          h('button.btn.sm.gold', { type: 'button', onclick: () => HS.go('plus') }, icon('crown'), 'Zobacz Hammer+'),
        );
      }
      const take = h('button.btn.primary', { type: 'button' }, h('span', 'Odbierz'), coins(amount));
      take.onclick = () =>
        HS.busy(take, async () => {
          const res = await attempt(() => api.hammers.claim());
          if (!res) return;
          HS.sound?.play?.('success');
          HS.toast('ok', 'Młotki odebrane. Wróć jutro po kolejne!');
          draw();
        });
      return h(
        `div.shop-daily${st.daily.available ? '.ready' : '.done'}`,
        h('div.shop-daily-coin', coin('.xl'), h('em', `+${amount}`)),
        h(
          'div.shop-daily-txt',
          h('span.shop-eyebrow', icon('gift'), h('span', 'Codzienne młotki z Hammer+')),
          st.daily.available ? h('b', 'Twoje młotki na dziś czekają') : h('b', 'Dzisiejsze młotki odebrane'),
          st.daily.available ? h('small', 'Odbierz je – jutro będą następne.') : h('small', h('span', 'Następne za'), ' ', h('b', { 'data-left': 'daily' }, left(st.daily.resetsIn))),
        ),
        st.daily.available ? take : HS.chip('Odebrane', 'ok', 'check'),
      );
    }

    /* Hammer+ against single things: its set for free, the rest of the shelves for less */
    function plusCard() {
      const st = current();
      const things = st.catalogue.filter((e) => e.plus);
      const percent = st.plusPercent;
      if (!things.length && !percent) return null;
      const all = things.reduce((n, e) => n + (e.was ?? e.price), 0);
      const count = h('b', fmt.count(things.length, 'rzecz', 'rzeczy', 'rzeczy'));
      const rest = percent ? [' ', h('span', 'Resztę Sklepu kupujesz'), ' ', h('b', `${percent}% taniej`), h('span', '.')] : [];
      return h(
        `div.shop-plus${st.plus ? '.on' : ''}`,
        h('span.shop-plus-mark', icon('crown')),
        h(
          'div.shop-plus-txt',
          h('span.shop-eyebrow.gold', h('span', 'Hammer+')),
          st.plus ? h('b', 'Twój zestaw Hammer+') : h('b', 'Zestaw Hammer+ i niższe ceny'),
          st.plus
            ? h('small', count, ' ', h('span', 'z tej listy masz w Hammer+.'), ...rest)
            : h('small', h('span', 'Hammer+ daje'), ' ', count, ' ', h('span', 'z tej listy (pojedynczo'), ' ', coins(all), h('span', ').'), ...rest),
        ),
        st.plus ? null : h('button.btn.sm.gold', { type: 'button', onclick: () => HS.go('plus') }, icon('crown'), 'Zobacz Hammer+'),
      );
    }

    /* „Wspieraj twórcę” ended (its days are over, or the code stopped working): one line, typed again with one click */
    function supportEnded() {
      const st = current();
      const ended = st?.supportPercent && !st.support ? st.supportEnded : null;
      if (!ended) return null;
      const again = h('button.btn.sm.gold', { type: 'button', onclick: () => supportDialog({ onDone: () => (drawWallet(), draw()), code: ended.why === 'off' ? '' : ended.code }) }, icon('heart'), ended.why === 'off' ? 'Wpisz inny kod' : 'Wspieraj dalej');
      const forget = h('button.btn.sm.ghost.icon', { type: 'button', title: 'Nie, dziękuję', 'aria-label': 'Nie wspieraj dalej' }, icon('close'));
      forget.onclick = () => HS.busy(forget, async () => void (await attempt(() => api.hammers.support({ stop: true }))));
      return h(
        'div.support-strip',
        h('span.support-heart', icon('heart')),
        h('div.grow', h('b', ended.why === 'off' ? 'Kod twórcy już nie działa' : 'Wsparcie twórcy się skończyło'), h('small', h('span', ended.why === 'off' ? 'Kod' : 'Twój kod'), ' ', HS.raw(h('b', ended.code)), ' ', h('span', '·'), ' ', HS.raw(h('span', ended.creator)), ' ', h('span', ended.why === 'off' ? '– wpisz kod innego twórcy, jeśli chcesz.' : `– po ${fmt.count(st.supportDays || 14, 'dniu', 'dniach', 'dniach')} wpisuje się go jeszcze raz.`))),
        again,
        forget,
      );
    }

    /* the top of the page: the deal as a showcase, the daily młotki and Hammer+ beside it */
    function hero() {
      const cards = [dealCard(), dailyCard(), plusCard()].filter(Boolean);
      return cards.length ? h(`div.shop-hero${cards.length === 3 ? '.three' : ''}`, cards) : null;
    }

    /* „Polecane”: the shop-only things, the day's deal and a couple of each kind the player does not have yet */
    function featured() {
      const st = current();
      const all = shelves(st);
      const out = all.filter((e) => e.kind === 'exclusive' && !e.owned);
      const deal = st.deal && all.find((e) => e.key === st.deal.key);
      if (deal && !hasIt(deal, st)) out.push(deal);
      for (const kind of ['entrance', 'title', 'spray', 'clothes', 'pet', 'wings', 'gear', 'aura', 'cape', 'items', 'hat', 'halo', 'trail', 'emote']) {
        // (a limited thing stands on its own shelf above – here once more only among the shop-only things)
        const left = all.filter((e) => shelfOf(e.kind) === kind && !hasIt(e, st) && !out.includes(e) && !editionState(e));
        if (kind === 'cape') out.push(...left.filter((e) => e.id === 'design')); // Kreator peleryny beside the moving capes
        out.push(...left.filter((e) => !isMaker(e)).sort((a, b) => Number(Boolean(b.moving)) - Number(Boolean(a.moving))).slice(0, 2));
      }
      return out.slice(0, 30);
    }

    function draw() {
      if (!alive) return;
      clearInterval(ticking);
      if (!signedIn()) return clear(body, needLogin());
      const st = current();
      if (!st) {
        if (failed) return clear(body, h('div.card', HS.empty('warning', 'Sklep jest teraz niedostępny', failed, h('button.btn', { onclick: () => reload(true) }, icon('refresh'), 'Spróbuj ponownie'))));
        return clear(body, h('div.shop-hero', h('div.skeleton', { style: { height: '212px' } }), h('div.skeleton', { style: { height: '212px' } })), h('div.skeleton', { style: { height: '320px', marginTop: '14px' } }));
      }
      const all = shelves(st);
      const kinds = ORDER.filter((k) => all.some((e) => shelfOf(e.kind) === k));
      if (limitedNow().length) kinds.unshift('limited');
      const onTab = (e, id) => (id === 'limited' ? editionState(e) === 'runs' : shelfOf(e.kind) === id);
      // „Hammer+ i młotki” (views/shopplus.js) stands right after „Polecane”, in gold
      const tabs = [['featured', 'Polecane', 'star'], ['hammers', 'Hammer+ i młotki', 'crown'], ...kinds.map((k) => [k, KINDS[k][1], KINDS[k][2]])];
      if (!tabs.some((t) => t[0] === tab)) tab = 'featured';
      const list = tab === 'hammers' ? [] : (tab === 'featured' ? featured() : tab === 'limited' ? limitedNow() : all.filter((e) => onTab(e, tab)).sort((a, b) => Number(isMaker(b)) - Number(isMaker(a)))).filter((e) => !missingOnly || !hasIt(e, st) || tab === 'featured');
      const owned = st.catalogue.filter((e) => e.owned).length;
      const filter = h('label.shop-filter', HS.toggle(missingOnly, (v) => ((missingOnly = v), draw())), h('span', st.plus ? 'Ukryj to, co masz' : 'Ukryj kupione'));
      clear(
        body,
        supportEnded(),
        HS.shopPlus.banner({ draw, tabGo: () => ((tab = 'hammers'), draw(), body.querySelector('.shop-bar')?.scrollIntoView({ block: 'start', behavior: 'smooth' })) }),
        limitedShelf(),
        hero(),
        h(
          'div.shop-bar',
          h(
            'div.shop-tabs',
            { role: 'tablist' },
            tabs.map(([id, label, ic]) => {
              const count = id === 'featured' || id === 'hammers' ? null : all.filter((e) => onTab(e, id)).length;
              return h(`button.shop-tab${tab === id ? '.on' : ''}${id === 'hammers' ? '.coins.money' : ''}`, { type: 'button', role: 'tab', 'aria-selected': String(tab === id), 'data-tab': id, onclick: () => ((tab = id), draw()) }, id === 'hammers' ? h('span.shop-tab-duo', icon('crown'), coin()) : id === 'items' ? itemMark() : icon(ic), h('span', label), count ? h('i', String(count)) : null);
            }),
          ),
          tab === 'hammers' || tab === 'featured' ? null : filter,
        ),
        tab === 'hammers'
          ? HS.shopPlus.tab({ draw })
          : list.length
            ? h('div.shop-items', list.map(tile))
            : h('div.card', HS.empty('check-circle', 'Masz już wszystko z tej półki', 'Zajrzyj do innych kategorii – albo wróć jutro po nową okazję dnia.')),
        tab === 'hammers' ? null : h('p.hint.shop-foot', icon('info'), h('span', 'Kupione rzeczy zostają na Twoim koncie Minecraft na zawsze i działają bez Hammer+.'), owned ? h('span', { class: 'dim' }, ' · ', h('span', 'Masz już:'), ' ', h('b', String(owned))) : null),
      );
      // the countdowns move by themselves
      ticking = setInterval(() => {
        const now = current();
        if (!now) return;
        for (const el of body.querySelectorAll('[data-left]')) el.textContent = left(el.dataset.left === 'deal' ? (now.deal?.endsIn ?? 0) : now.daily.resetsIn);
        for (const el of body.querySelectorAll('[data-day]')) el.style.setProperty('--left', dayLeft(now.deal?.endsIn ?? 0));
      }, 30_000);
      return undefined;
    }

    async function reload(force = false) {
      failed = null;
      draw();
      try {
        await Promise.all([loadLists(), load({ force })]);
      } catch (err) {
        failed = err.message;
        if (force && current() && alive) HS.toast('warning', err.message, 6000); // (the last known state stays on the page)
      }
      HS.afterPress(draw);
    }

    const walletBtn = h('button.shop-wallet', { type: 'button', title: 'Twoje młotki – kliknij, żeby zobaczyć historię i paczki', onclick: () => ((tab = 'hammers'), draw()) });
    const supportBox = h('span.support-slot');
    const drawWallet = () => {
      const st = current();
      walletBtn.hidden = !st;
      if (st) clear(walletBtn, coin('.lg'), h('div', h('b', fmt.num(st.hammers)), h('small', fmt.plural(st.hammers, 'młotek', 'młotki', 'młotków'))), h('span.shop-wallet-add', icon('plus')));
      clear(supportBox, st ? supportButton(() => (drawWallet(), draw())) : null);
    };
    clear(
      root,
      h(
        'div.page.shop-page',
        h(
          'div.page-head',
          h('div', h('h1', HS.pageMark('store'), 'Sklep'), h('p', 'Wygląd dla Twojej postaci – kupujesz za młotki, po jednej rzeczy i na zawsze.')),
          h('div.actions', supportBox, walletBtn, h('button.btn.icon', { title: 'Odśwież', 'aria-label': 'Odśwież Sklep', onclick: () => reload(true) }, icon('refresh'))),
        ),
        body,
      ),
    );
    drawWallet();
    reload();

    const offs = [
      bus.on('hammers', () => (drawWallet(), draw())),
      bus.on('limited', draw), // an edition has just started or ended
      bus.on('accounts', () => (drawWallet(), draw())), // (app.js asks the website for the new account's wallet)
    ];
    return () => {
      alive = false;
      clearInterval(ticking);
      HS.shopPlus.stop(); // the banner stops turning
      offs.forEach((off) => off());
    };
  }

  HS.views.shop = { title: 'Sklep', icon: 'store', render };
  HS.shopUi = { coin, coins, load, current, entryOf, editionOf, onShelf, itemDialog, openPacks, drawPill, nameText, kindLabel, EMOTES, SKIES, SPRAYS, FREE_SPRAYS, ITEM_KINDS, WORN_KINDS, KINDS_OF_STYLE, stylePic, titlePic, nameTag, entrancePic, sprayPic, styleStage, SPRAY_HOW, BACK_PICS, itemSkinPic, itemMark, DUO_EMOTES, duoMark, fx, supportDialog, supportOf, emoteStage, emoteAbout, mannequin };
})();
