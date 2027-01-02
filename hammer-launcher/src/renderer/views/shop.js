'use strict';
/* Sklep – the shop inside the launcher (main: hammers.js; the website: hammershop-bot/src/web/shop.js). The currency is
   młotki 🔨, kept by the website per Minecraft account. The Sklep has four tabs over its pages:
     Sezon               views/season.js   – the month's 30 levels,
     Witryna (`shop`)    here              – a hall with three podiums: „Okazja dnia” on the player's own figure in the middle,
                                             two more things beside it (what is limited comes first), the owner's offers and a few
                                             things of the day in the dock; behind one button „Cały katalog” (`catalog`): every shelf,
                                             a search, one's own hidden or not,
     Hammer+ i młotki (`money`)  views/shopplus.js – plans, offers, packs, subscriptions, codes, „Zaproś znajomego”, the history,
     Przekuwanie         views/reforge.js  – an own colour, a glow, specks and a word on one's things.
   A thing bought singly stays for good. An active Hammer+ wears nearly everything while it runs (`inPlus` on an entry) – such a
   thing can still be bought: „Kup na zawsze”, for less (`plusOff`); titles always cost. `was` is the price before a discount,
   `plusPrice` the one with Hammer+ for a player without it. „Tylko w Sklepie” are things Hammer+ has no part in; an `og` entry with a
   `season` came from a season that is over. HS.shopUi is what the other pages use: the counter in the title bar, the pictures, the
   price on a locked tile of the Szafa and the same buying window. */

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
    // Skórki przedmiotów: seven kinds of the website's catalogue, one shelf here („items”)
    items: ['Skórka przedmiotu', 'Przedmioty', 'hammer'],
    sword: ['Skórka miecza', 'Przedmioty', 'hammer'],
    pickaxe: ['Skórka kilofa', 'Przedmioty', 'hammer'],
    bow: ['Skórka łuku', 'Przedmioty', 'hammer'],
    shield: ['Skórka tarczy', 'Przedmioty', 'hammer'],
    axe: ['Skórka siekiery', 'Przedmioty', 'hammer'],
    trident: ['Skórka trójzębu', 'Przedmioty', 'hammer'],
    rod: ['Skórka wędki', 'Przedmioty', 'hammer'],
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
    // W drodze (Hammer Client 3.0.6): how the elytra looks, what stands round one's boat and on one's horse
    travel: ['Na drogę', 'W drodze', 'route'],
    elytra: ['Elytra', 'W drodze', 'elytra'],
    boat: ['Na łódkę', 'W drodze', 'boat'],
    horse: ['Na konia', 'W drodze', 'horse'],
    // Styl (Hammer Client 3.0.3): what others notice first – a title over the nickname, an entrance to a server, graffiti
    title: ['Tytuł nad nickiem', 'Tytuły', 'medal'],
    entrance: ['Wejście z efektem', 'Wejścia', 'bolt'],
    spray: ['Graffiti', 'Graffiti', 'brush'],
    // how one walks and how one stands (launcher 2.1.1): two kinds, one shelf
    moves: ['Chód i poza', 'Chód i pozy', 'walk'],
    walk: ['Chód', 'Chód i pozy', 'walk'],
    pose: ['Poza', 'Chód i pozy', 'person'],
  };
  // no shelf for skies: they are part of Hammer Client, not cosmetics – and free for everybody (the owner, 30 December);
  // `sky` above stays for a sky owned from before or given on a code
  const ORDER = ['exclusive', 'clothes', 'cape', 'wings', 'hat', 'gear', 'pet', 'travel', 'halo', 'aura', 'trail', 'title', 'entrance', 'moves', 'spray', 'items', 'emote'];
  /** The emotes of Hammer Client's wheel: [name, icon]. */
  const EMOTES = {
    wave: ['Machanie', 'hand'], dance: ['Taniec', 'music'], clap: ['Oklaski', 'clap'], cheer: ['Radość', 'cheers'], bow: ['Ukłon', 'pray'], facepalm: ['Facepalm', 'meh'],
    point: ['Tam!', 'point'], dab: ['Dab', 'bolt'], floss: ['Floss', 'walk'], robot: ['Robot', 'robot'], guitar: ['Gitara', 'guitar'], zombie: ['Zombie', 'ghost'],
    salute: ['Salut', 'medal'], tpose: ['T-pose', 'person'], laugh: ['Beka', 'laugh'], cry: ['Płacz', 'cry'], kick: ['Kopniak', 'ball'], think: ['Hmm…', 'bulb'],
    boxing: ['Boks', 'fist'], jacks: ['Pajacyki', 'reach'], chicken: ['Kurczak', 'bird'],
    backflip: ['Salto w tył', 'refresh'], breakdance: ['Breakdance', 'music'], hero: ['Superbohater', 'bolt'], meditate: ['Medytacja', 'moon'], dj: ['DJ', 'volume'],
    rich: ['Deszcz monet', 'coins'], trophy: ['Zwycięstwo', 'crown'], boom: ['Wybuch', 'fire'], magic: ['Magik', 'hat-wizard'],
    hug: ['Przytulas', 'heart'], duodance: ['Taniec we dwoje', 'music'],
    teamwave: ['Fala ekipy', 'users'], teamdance: ['Taniec ekipy', 'music'], teamband: ['Kapela', 'music'], teamcamp: ['Ognisko', 'fire'],
    trumpet: ['Trąbka', 'music'], drums: ['Perkusja', 'music'],
    // of a season („Sezon”): won, not sold
    s1forging: ['Kucie', 'hammer'], s2skate: ['Jazda na lodzie', 'run'], s3swim: ['Pływanie', 'person'],
  };
  /** The emotes played by two (the wheel's page „W duecie”): Piątka is free, the other two are bought (or in Hammer+'s set when the owner puts them there). */
  const DUO_EMOTES = new Set(['highfive', 'hug', 'duodance']);
  /** Played by up to five (Emotes.CREW in the mod); „Ręce na środek” is free. */
  const CREW_EMOTES = new Set(['teamhands', 'teamwave', 'teamdance', 'teamband', 'teamcamp']);
  const emoteKind = (id) => (CREW_EMOTES.has(id) ? 'Emotka dla ekipy' : DUO_EMOTES.has(id) ? 'Emotka w duecie' : 'Emotka');
  /** The mark of an emote played with others – null for the ones played alone. */
  const duoMark = (id) => (CREW_EMOTES.has(id)
    ? h('span.duo-mark', { title: 'Gracie ją w ekipie, do 5 osób – każdy potrzebuje Hammer Client' }, icon('users'), 'w ekipie')
    : DUO_EMOTES.has(id) ? h('span.duo-mark', { title: 'Gracie ją we dwoje – drugi gracz też potrzebuje Hammer Client' }, icon('users'), 'w duecie') : null);
  /** The skies a code could unlock before every one was free, of the „Niebo” module (Hammer Client → Świat). */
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
    spray_samurai: 'Samuraj', spray_dragonring: 'Smoczy krąg', spray_shark: 'Rekin ze ściany', spray_fireskull: 'Płonąca czaszka', spray_astronaut: 'Kosmiczne słodycze', spray_robot: 'Zbuntowany robot', spray_stormwolf: 'Burzowy wilk', spray_can: 'Szalona puszka', spray_dagger: 'Róża i sztylet', spray_tntcube: 'Zaraz wybuchnie', spray_mushking: 'Król grzybów', spray_catmask: 'Zamaskowany kot', spray_diamondhand: 'Diamentowa dłoń', spray_wow: 'WOW', spray_koi: 'Karp koi',
    spray_s1phoenix: 'Feniks w ogniu', spray_s1forge: 'Herb kuźni', spray_s2heart: 'Serce w lodzie', spray_s2wolf: 'Biały wilk', spray_s3kraken: 'Kraken', spray_s3shell: 'Perła w muszli',
  };
  const FRESH_MS = 60_000;
  const SHELF = 6; // things on the shelf „Limitowane” at the top – the rest on its tab

  /* ── Skórki przedmiotów: the sword, the pickaxe, the bow, the shield, the axe, the trident and the fishing rod in the hand ── */
  const ITEM_KINDS = ['sword', 'pickaxe', 'bow', 'shield', 'axe', 'trident', 'rod'];
  /** „Chód” and „Poza”: how the figure itself moves – shown by the player's own skin (js/emotefigure.js). */
  const MOVE_KINDS = ['walk', 'pose'];
  /** Styl: worn like a cosmetic, but no model on the figure – the title over the nickname, the entrance to a server, the walk and the pose. */
  const STYLE_KINDS = ['title', 'entrance', ...MOVE_KINDS];
  const KINDS_OF_STYLE = [...STYLE_KINDS, 'spray'];
  /** The wardrobe's kinds (worn like a hat – one per place), and the shelf each stands on. */
  const WORN_KINDS = ['shirt', 'pants', 'shoes', 'hands', 'neck', 'face', 'back', 'aura'];
  const WORN_SHELF = { shirt: 'clothes', pants: 'clothes', shoes: 'clothes', hands: 'clothes', neck: 'gear', face: 'gear', back: 'gear' };
  /** „W drodze”: worn like a hat, one of each – the elytra on the back, the other two round a boat and on a horse. */
  const TRAVEL_KINDS = ['elytra', 'boat', 'horse'];
  /** The kinds whose picture shows the thing from behind – it is worn on the back. */
  const BACK_PICS = ['wings', 'back'];
  /** The flat picture of a cosmetic: { id, slot, file? } of the launcher's list (`file`: an id of a season is shared by several slots). */
  const cosPic = (c, view = BACK_PICS.includes(c.slot) ? 'back' : 'front') =>
    c.slot === 'elytra' ? `assets/elytra/${c.id}.webp` : TRAVEL_KINDS.includes(c.slot) ? `assets/rides/${c.id}${view === 'back' ? '-back' : ''}.webp` : `assets/cosmetics/${c.file ?? c.id}-${view}.png`;
  /** Both wings of an elytra's look, half open; its frames run when the mouse is on it (assets/elytra: <id>.webp one frame, <id>-film.webp all of them side by side). */
  function elytraPic(c, cls = '') {
    const frames = Math.max(1, c?.frames ?? 1);
    return h(`span.ely-pic${cls}`, { 'aria-hidden': 'true', style: { '--still': `url("assets/elytra/${c.id}.webp")`, '--film': `url("assets/elytra/${c.id}-film.webp")`, '--frames': String(frames), '--dur': `${frames * (c?.frameMs ?? 100)}ms` } });
  }
  /** What stands round a boat or on a horse, on the very boat or horse – from the front, or from behind. */
  const ridePic = (id, view = 'front', cls = '') => h(`span.ride-pic${cls}`, h('img', { src: cosPic({ slot: 'boat', id }, view), alt: '', draggable: 'false' }));
  /** The season a thing was won in (its number) – null for every other thing. */
  const seasonOf = (key) => {
    const [kind, id] = String(key).split('/');
    if (kind === 'emote' || kind === 'spray') return Number(/^(?:spray_)?s(\d+)[a-z]/.exec(id)?.[1]) || null;
    return (kind === 'cape' ? capeInfo(id) : cosInfo(kind, id))?.season ?? null;
  };
  /** The shelf of a kind: the item skins share „Przedmioty”, the clothes „Ubrania”, face and back „Akcesoria”. */
  const shelfOf = (kind) => (ITEM_KINDS.includes(kind) ? 'items' : MOVE_KINDS.includes(kind) ? 'moves' : TRAVEL_KINDS.includes(kind) ? 'travel' : (WORN_SHELF[kind] ?? kind));
  /** Each skin's own light behind its picture („r,g,b”), by the last part of its id (sword_fire → fire). */
  const ITEM_TONES = { hammer: '255,190,92', fire: '255,118,46', ice: '125,196,255', neon: '255,92,214', emerald: '72,222,138', cosmic: '160,112,255', vampire: '236,64,72', sakura: '255,150,198', dragon: '255,184,72', bone: '160,230,84', phoenix: '255,130,40', frostheart: '120,214,255', abyss: '54,206,200' };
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
   * The picture of a title (its plate as the game draws it over the nickname, in the player's language), of an
   * entrance (its best moment) and of a graffiti (on a wall of blocks). big: in the window of the thing.
   */
  function titlePic(id, name = '') {
    const img = h('img.ttl-img', { src: `assets/titles/${id}${window.HS_I18N?.lang === 'en' ? '-en' : ''}.png`, alt: name, draggable: 'false' });
    img.addEventListener('error', () => img.replaceWith(h('span.ttl-word', name)), { once: true }); // (no picture → the words)
    return h('span.ttl-pic', img);
  }
  /** A nickname as the game shows it over a player, with a title above it – the player's own nickname. */
  const nameTag = (id, name = '') => h('span.ttl-tag', titlePic(id, name), HS.raw(h('span.ttl-nick', state.account?.name || 'Hammer')));
  /** … with the player's own skin in the middle of it (js/figurefx.js; the owner, 29 December: „tutaj ma być … mój [skin]”). */
  const entrancePic = (id) => HS.figureFx.entrance(id);
  const sprayPic = (id, cls = '') => h(`span.spr-pic${cls}`, h('img', { src: `assets/sprays/${id}.png`, alt: '', draggable: 'false' }));
  /** The player's own skin in the middle of a step, or in the pose – the plain icon until it is drawn, and for good without WebGL. */
  function movePic(kind, id, size = 76) {
    const el = h('div.shop-emote', icon(KINDS[kind][2]));
    HS.emoteFigure?.into(el, id, { skin: figureSkin, width: size > 100 ? 150 : 112, height: size > 100 ? 146 : 112, ...(size > 100 ? {} : { tall: 0.8, over: 0.16 }) });
    return el;
  }
  /** The picture of a title, an entrance, a walk, a pose or a graffiti by its place – null for any other kind. */
  const stylePic = (kind, id, name = '', size = 76) => (kind === 'title' ? nameTag(id, name) : kind === 'entrance' ? entrancePic(id) : kind === 'spray' ? sprayPic(id) : MOVE_KINDS.includes(kind) ? movePic(kind, id, size) : null);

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
    if (e.kind === 'emote' && (DUO_EMOTES.has(e.id) || CREW_EMOTES.has(e.id))) return emoteKind(e.id);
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
    return ['cape', 'wings', 'halo', 'hat', 'pet', 'trail', ...WORN_KINDS, ...TRAVEL_KINDS, ...ITEM_KINDS, ...STYLE_KINDS].includes(e.kind) ? { slot: e.kind, id: e.id } : null;
  }
  /** On a tile the kind stands under the name, so a cape goes by its own name alone – „Czerwone słońce” fits, „Peleryna Czerwone słońce” does not. */
  function tileName(e) {
    const short = e.kind === 'cape' ? (e.id === 'custom' ? 'Własny obrazek' : (capeInfo(e.id)?.name ?? null)) : null;
    const small = (short || nameText(e)).length > 17 ? '.longer' : '';
    return short ? h(`b.ellipsis${small}`, { title: nameText(e) }, short) : nameEl(e, `b.ellipsis${small}`);
  }
  /** … and where there is little room every thing goes by it: „Anielskie”, not „Anielskie skrzydła” (the title says the whole). */
  function miniName(e) {
    const c = e.kind === 'exclusive' ? null : cosInfo(e.kind, e.id);
    return c ? h('b.ellipsis', { title: nameText(e) }, c.name) : tileName(e);
  }
  /** The name as an element: the launcher's own name (translated in English) – the website's text stays as it is. */
  function nameEl(e, tag = 'b') {
    const own = ownName(e);
    return own ? h(tag, own) : HS.raw(h(tag, { title: e.name }, e.name));
  }
  /** Wings and halos named by whose or what they are – „Skrzydła wróżki”, not „Wróżki skrzydła”. */
  const WHOLE = {
    batwings: 'Skrzydła nietoperza', fairy: 'Skrzydła wróżki', dragonfly: 'Skrzydła ważki', seraphwings: 'Skrzydła serafina', isiswings: 'Skrzydła Izydy', steamwings: 'Skrzydła wynalazcy',
    haloblackhole: 'Aureola z czarną dziurą', halosakura: 'Aureola z kwiatów wiśni',
  };
  /** A thing's whole name: „Anielskie skrzydła”, „Smuga: Ogień”, „Peleryna Mróz” – a season's thing already has it („Skrzydła Feniksa”). */
  function fullName(kind, c) {
    if (c.season) return c.full ?? c.name;
    if (WHOLE[c.id] && (kind === 'wings' || kind === 'halo')) return WHOLE[c.id];
    return kind === 'cape' ? `Peleryna ${c.name}` : kind === 'wings' ? `${c.name} skrzydła` : kind === 'halo' ? `${c.name} aureola` : kind === 'trail' ? `Smuga: ${c.name}` : (c.full ?? c.name);
  }
  function ownName(e) {
    if (e.kind === 'exclusive') return null;
    if (e.kind === 'emote') return EMOTES[e.id]?.[0] ?? null;
    if (e.kind === 'sky') return SKIES[e.id] ?? null;
    if (e.kind === 'spray') return FREE_SPRAYS[e.id] ?? SPRAYS[e.id] ?? null;
    if (isMaker(e)) return MAKERS[e.id];
    if (e.kind === 'cape') return capeInfo(e.id) ? fullName('cape', capeInfo(e.id)) : null;
    const c = cosInfo(e.kind, e.id);
    return c ? fullName(e.kind, c) : null; // („Ognisty miecz” of an item skin is its `full`)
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
      if (KINDS_OF_STYLE.includes(e.slot)) return stylePic(e.slot, e.ref, nameText(e), size);
      if (e.slot === 'elytra') return elytraPic(cosInfo('elytra', e.ref) ?? { id: e.ref });
      return h(`div.shop-cos.${e.slot}`, h('img', { src: cosPic(cosInfo(e.slot, e.ref) ?? { slot: e.slot, id: e.ref }), alt: '', draggable: 'false' }));
    }
    if (isMaker(e)) return HS.capeDesign.makerPic(e.id, size, mine?.[e.id]);
    if (e.kind === 'cape') return HS.capeView(`assets/capes/${e.id}.png`, size, { frames: capeInfo(e.id)?.frames ?? (e.moving ? 0 : 1), fps: capeInfo(e.id)?.fps ?? 10 });
    if (e.kind === 'emote') return emotePic(e.id, size);
    if (e.kind === 'sky') return h('img.shop-sky', { src: `assets/skies/${e.id.replace(/^sky_/, '')}.png`, alt: '', draggable: 'false' });
    if (ITEM_KINDS.includes(e.kind)) return itemSkinPic(cosInfo(e.kind, e.id) ?? { id: e.id });
    if (KINDS_OF_STYLE.includes(e.kind)) return stylePic(e.kind, e.id, nameText(e), size);
    if (e.kind === 'elytra') return elytraPic(cosInfo('elytra', e.id) ?? { id: e.id });
    return h(`div.shop-cos.${e.kind}`, h('img', { src: cosPic(cosInfo(e.kind, e.id) ?? { slot: e.kind, id: e.id }), alt: '', draggable: 'false' }));
  }

  /**
   * An emote's picture: a still, telling frame of it on the player's own skin (js/emotefigure.js) – the plain icon
   * until it is drawn, and for good on a computer without WebGL. The icon stays as a small mark in the corner.
   */
  function emotePic(id, size = 76) {
    const el = h('div.shop-emote', icon(EMOTES[id]?.[1] ?? 'smile'), duoMark(id));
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
  /** Before młotki go for a thing Hammer+ lends anyway (the owner, 29 December: „masz ten produkt w Hammer+, jesteś pewny, że chcesz go kupić?”). → true to buy */
  const sureOf = (e, price, st = current()) =>
    HS.confirmDialog({
      title: 'Kupić na zawsze?',
      icon: 'crown',
      body: h(
        'div.shop-sure',
        h('div.shop-sure-pic', pic(e)),
        h(
          'div',
          h('b', 'Masz ten produkt w Hammer+'),
          h('p', st?.plusUntil === 0 ? 'Twój Hammer+ działa na zawsze, więc nie musisz go kupować.' : 'Używasz go za darmo, dopóki działa Hammer+. Kupiony zostaje Twój na zawsze.'),
          h('p.shop-sure-ask', 'Na pewno chcesz go kupić?'),
        ),
      ),
      wary: true, // (Enter pressed twice buys nothing)
      cancel: 'Nie, wróć',
      confirm: [h('span', 'Tak, kup za'), coins(price)],
    });
  /** The account's running Hammer+ lends this thing now: it is worn without buying – and may still be bought („Kup na zawsze”). */
  const inPlusOf = (e, st = current()) => Boolean(e && !e.owned && (e.inPlus || (e.plus && st?.plus)));
  /** Bought for good or lent by the running Hammer+ – either way it can be put on. */
  const hasIt = (e, st = current()) => Boolean(e?.owned || inPlusOf(e, st));
  /** „Twoje” on a thing one has for good, the crown on one Hammer+ lends. */
  const haveChip = (e, st = current()) => (inPlusOf(e, st) ? HS.chip('Posiadasz z Hammer+', 'gold', 'crown') : HS.chip('Twoje', 'ok', 'check'));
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
  bus.calm('hammers', drawPill);

  /* ── putting a bought thing on ── */
  const SPRAY_HOW = 'Graffiti malujesz w grze: spójrz na ścianę albo pod siebie i wciśnij V albo H → „Graffiti”.';
  const WORN_SAYS = { elytra: 'Gotowe – tak wygląda Twoja elytra. Zobaczysz ją w grze w widoku F5.', boat: 'Gotowe – zobaczysz to, gdy wsiądziesz do łódki.', horse: 'Gotowe – zobaczysz to, gdy wsiądziesz na konia.', pet: 'Zwierzak jest przy Tobie.', title: 'Tytuł jest nad Twoim nickiem – zobaczysz go w grze w widoku F5.', entrance: 'Gotowe – odpali się, gdy wejdziesz na serwer.', walk: 'Gotowe – tak chodzisz w grze. Siebie zobaczysz w widoku F5.', pose: 'Gotowe – tak stoisz w grze. Siebie zobaczysz w widoku F5.' };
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
      if (e.type === 'emote') return HS.toast('info', 'Emotki użyjesz w grze – wciśnij H w Hammer Client.');
      if (e.slot === 'spray') return HS.toast('info', SPRAY_HOW);
      if (e.type === 'sky') return HS.toast('info', 'Niebo wybierzesz w grze: Hammer Client → Świat → Niebo.');
      const res = await attempt(() => api.codes.wear(e.id));
      if (res) HS.toast('ok', e.type === 'skin' ? 'Skórka jest założona.' : 'Peleryna jest założona.');
      return res;
    }
    if (e.kind === 'spray') return HS.toast('info', SPRAY_HOW);
    if (!w) return HS.toast('info', e.kind === 'emote' ? 'Emotki użyjesz w grze – wciśnij H w Hammer Client.' : 'Niebo wybierzesz w grze: Hammer Client → Świat → Niebo.');
    const res = await attempt(() => (w.slot === 'cape' ? api.plus.setCape(w.id) : api.plus.setCosmetic(w.slot, w.id)));
    if (res) bus.emit('looks');
    if (res) HS.toast('ok', WORN_SAYS[w.slot] ?? 'Założone – zobaczysz to w Szafie i w grze.');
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
    const who = CREW_EMOTES.has(id) ? 'Ty i dwa Hammer Boty – w grze resztę ekipy grają inni gracze.' : DUO_EMOTES.has(id) ? 'Ty i Hammer Bot – w grze drugą połowę gra inny gracz.' : 'Tak zagra ją Twoja postać.';
    const glow = () => h('span.shop-stage-glow', { 'aria-hidden': 'true' });
    const box = h('div.shop-stage.k-emote', glow(), h('div.shop-emote', icon(EMOTES[id]?.[1] ?? 'smile'), duoMark(id)));
    figureSkin(true)
      .then((skin) => (box.isConnected ? HS.emoteFigure?.stage(id, { skin }) : null))
      .then((el) => {
        if (!el || !box.isConnected) return;
        box.classList.add('live');
        clear(box, glow(), el, duoMark(id), h('p.emote-who', who));
      })
      .catch(() => {});
    return box;
  }

  /**
   * The preview of a title over the player's own figure, of an entrance with the player in it, of a graffiti on a wall of
   * blocks – for a computer without WebGL (liveStage shows the rest).
   */
  function styleStage(kind, id, name = '') {
    if (kind === 'spray') return h('div.shop-stage.k-spray.sty-wall', sprayPic(id, '.big'));
    if (kind === 'entrance') return h('div.shop-stage.k-entrance.sty-sky', entrancePic(id));
    if (MOVE_KINDS.includes(kind)) return h('div.shop-stage.k-emote', h('span.shop-stage-glow', { 'aria-hidden': 'true' }), movePic(kind, id, 132));
    const box = h(`div.shop-stage.k-${kind}.sty-sky`, h('div.sty-figure', nameTag(id, name)));
    skinForPreview().then((skin) => {
      if (box.isConnected) box.querySelector('.sty-figure').append(HS.skinView(skin.src, { slim: skin.slim, height: 170 }));
    });
    return box;
  }

  /**
   * What a figure wears to show a thing: { look, yaw, pose, play? } – null for what is not seen on one (an entrance, a graffiti, an
   * emote, a sky). play: what it does all the time (a way of walking). kind, id: the thing's; src: a cape's own picture.
   */
  function figureOf(kind, id, src = null) {
    if (kind === 'cape') return { look: { cape: src ? { src } : id }, yaw: Math.PI - 0.5, pose: 'stand' };
    if (ITEM_KINDS.includes(kind)) return { look: { [kind]: id, hold: kind }, yaw: 0.25, pose: 'show' };
    if (kind === 'title') return { look: {}, yaw: 0.2, pose: 'stand' };
    if (kind === 'walk') return { look: {}, yaw: 0.6, pose: 'stand', play: id };
    if (kind === 'pose') return { look: { pose: id }, yaw: 0.34, pose: 'stand' };
    if (['boat', 'horse'].includes(kind) || !wearOf({ kind, id })) return null; // (what stands round a boat or on a horse has pictures of its own)
    return { look: { [kind]: id }, yaw: kind === 'back' || kind === 'elytra' ? Math.PI - 0.6 : 0.28, pose: 'stand' };
  }
  /** The order things are painted on the flat figure: clothes lie on the skin, the rest goes over them. */
  const PAINT_ORDER = ['pants', 'shoes', 'shirt', 'hands', 'neck', 'aura', 'trail', 'back', 'wings', 'face', 'hat', 'halo', 'pet'];
  /** The flat figure of a computer without WebGL with the flat pictures of what it wears (look as js/figure3d.js takes it). */
  function flatFigure(skin, look = {}, height = 200, view = 'front') {
    const out = (lists?.cosmetics ?? [])
      .filter((c) => look[c.slot] === c.id && c[view])
      .map((c) => ({ id: c.id, slot: c.slot, src: cosPic(c, view), ...c[view] }))
      .sort((a, b) => PAINT_ORDER.indexOf(a.slot) - PAINT_ORDER.indexOf(b.slot));
    const hat = out.find((o) => o.slot === 'hat');
    const halo = out.find((o) => o.slot === 'halo');
    if (hat && halo) halo.y = Math.min(halo.y, hat.y - 0.5 - halo.h * 0.75); // (the halo floats above the hat)
    const c = typeof look.cape === 'string' ? capeInfo(look.cape) : null;
    const cape = view === 'back' ? (c ? `assets/capes/${c.id}.png` : (look.cape?.src ?? null)) : null;
    const held = look.hold ?? ITEM_KINDS.find((k) => look[k]);
    const figure = HS.skinView(skin.src, { slim: skin.slim, back: view === 'back', height, look: out, ...(view === 'back' && { cape, capeFrames: c?.frames ?? 1, capeFps: c?.fps ?? 10 }) });
    return held && look[held] && view === 'front' ? h('div.flat-held', figure, itemSkinPic(cosInfo(held, look[held]) ?? { id: look[held] })) : figure;
  }
  /** A thing on the player's own figure, live and turned with the mouse, in the window of the thing (flat() without WebGL). */
  function liveStage(e, kind, id, src, flat) {
    const show = figureOf(kind, id, src);
    if (!show || !HS.figure3d?.works()) return null;
    const box = h(`div.shop-stage.live3d.k-${kind}`, h('span.shop-stage-glow', { 'aria-hidden': 'true' }), h('span.shop-stage-ring', { 'aria-hidden': 'true' }), h('p.shop-stage-hint', icon('refresh'), 'Obróć myszką'));
    skinForPreview().then((skin) => {
      if (!box.isConnected) return;
      const view = HS.figure3d.mount(box, {
        skin: { src: skin.src, slim: skin.slim, fallback: mannequin() }, look: show.look, yaw: show.yaw, pose: show.pose, drag: true, at: [kind === 'pet' ? 0.42 : 0.5, 0.86], fill: kind === 'entrance' ? 0.44 : 0.62, open: 0.7,
        tag: kind === 'title' ? h('div.shop-stage-tag', nameTag(id, nameText(e))) : null, fallback: () => (HS.figureFx.stage(box), box.classList.remove('live3d'), flat()),
      });
      if (kind === 'entrance') HS.figureFx.stage(box, id); // (it is smaller there: an entrance is wide)
      if (show.play) view.emote(show.play);
      leaves(box, view.stop);
    });
    return box;
  }
  /** A whole outfit on the player's own figure, live and turned with the mouse („Gotowe zestawy”) – the flat figure without WebGL. */
  function outfitStage(look, yaw = 0.35) {
    const glow = [h('span.shop-stage-glow', { 'aria-hidden': 'true' }), h('span.shop-stage-ring', { 'aria-hidden': 'true' })];
    if (!HS.figure3d?.works()) {
      const box = h('div.shop-stage', glow);
      skinForPreview().then((skin) => box.append(flatFigure({ src: skin.src, slim: skin.slim }, look, 210)));
      return box;
    }
    const box = h('div.shop-stage.live3d.k-outfit', glow, h('p.shop-stage-hint', icon('refresh'), 'Obróć myszką'));
    skinForPreview().then((skin) => {
      if (!box.isConnected) return;
      const view = HS.figure3d.mount(box, { skin: { src: skin.src, slim: skin.slim, fallback: mannequin() }, look, yaw, pose: 'show', drag: true, at: [0.5, 0.88], fill: 0.56, open: 0.7, fallback: () => (box.classList.remove('live3d'), flatFigure({ src: skin.src, slim: skin.slim }, look, 210)) });
      leaves(box, view.stop);
    });
    return box;
  }
  /** Calls fn once `el` has left the page (a window was closed, a card drawn anew). */
  function leaves(el, fn) {
    const t = setInterval(() => {
      if (el.isConnected) return;
      clearInterval(t);
      fn();
    }, 700);
  }

  /** The big preview of a thing: on the player's own figure where it is worn, the picture itself otherwise. */
  function stageOf(e) {
    const kind = e.kind === 'exclusive' ? (e.type === 'cosmetic' ? e.slot : e.type) : e.kind;
    const id = e.kind === 'exclusive' ? (e.ref ?? '') : e.id;
    const src = isMaker(e) ? HS.capeDesign.makerUrl(e.id, mine?.[e.id]) : e.kind === 'exclusive' && e.type === 'cape' ? e.image : null;
    return liveStage(e, kind, id, src, () => flatStageOf(e)) ?? flatStageOf(e);
  }
  function flatStageOf(e) {
    const emote = e.kind === 'emote' ? e.id : e.kind === 'exclusive' && e.type === 'emote' ? e.emote : null;
    if (emote) return emoteStage(emote);
    const style = e.kind === 'exclusive' ? (e.type === 'cosmetic' ? e.slot : null) : e.kind;
    if (KINDS_OF_STYLE.includes(style)) return styleStage(style, e.kind === 'exclusive' ? e.ref : e.id, nameText(e));
    // on the very boat or horse, from the front and from behind; an elytra with its wings half open
    if (['boat', 'horse'].includes(style)) return h(`div.shop-stage.k-ride.k-${style}`, h('span.shop-stage-glow', { 'aria-hidden': 'true' }), ridePic(e.kind === 'exclusive' ? e.ref : e.id), ridePic(e.kind === 'exclusive' ? e.ref : e.id, 'back', '.small'));
    if (style === 'elytra') return h('div.shop-stage.k-elytra', h('span.shop-stage-glow', { 'aria-hidden': 'true' }), pic(e, 132));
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
      const look = (view) => (c[view] ? [{ id: c.id, slot: c.slot, src: cosPic(c, view), ...c[view] }] : []);
      // A pet is small beside the player: one view with it at its true size, and its picture big next to it.
      if (w.slot === 'pet') return clear(box, h('span.shop-stage-glow', { 'aria-hidden': 'true' }), HS.skinView(skin.src, { slim: skin.slim, height: 186, look: look('front') }), h('div.shop-stage-pet', pic(e, 96)));
      return clear(box, h('span.shop-stage-glow', { 'aria-hidden': 'true' }), HS.skinView(skin.src, { slim: skin.slim, height: 186, look: look('front') }), HS.skinView(skin.src, { slim: skin.slim, back: true, height: 186, look: look('back') }));
    });
    return box;
  }

  /** The kind of a thing, whatever it was made of. */
  const kindOf = (e) => (e.kind === 'exclusive' ? (e.type === 'cosmetic' ? e.slot : e.type) : e.kind);
  /** What the player gets, in one sentence per kind. */
  function aboutOf(e) {
    const kind = kindOf(e);
    if (isMaker(e) && e.id === 'design') return 'Sam projektujesz pelerynę: wzór, dowolne kolory, znak i obszycie. Kupujesz raz, a projekt zmieniasz, ile razy chcesz. Widzisz ją Ty i gracze, którzy też mają Hammer Client.';
    if (isMaker(e)) return 'Wgrywasz własny obrazek (PNG 64×32 albo większy) i nosisz go jako pelerynę. Kupujesz raz, a obrazek zmieniasz, ile razy chcesz. Widzisz ją tylko Ty – inni gracze nie widzą obrazków z cudzych komputerów.';
    if (kind === 'emote' && CREW_EMOTES.has(e.kind === 'exclusive' ? e.emote : e.id)) return 'Gracie ją całą ekipą, do 5 osób: w grze przytrzymaj H i wybierz ją na stronie „W ekipie” – wszyscy obok z Hammer Client dostają zaproszenie i dołączają klawiszem U.';
    if (kind === 'emote' && DUO_EMOTES.has(e.kind === 'exclusive' ? e.emote : e.id)) return 'Gracie ją we dwoje: w grze przytrzymaj H, stań przy graczu z Hammer Client, spójrz na niego i wybierz ją na stronie „W duecie” – on przyjmuje klawiszem U.';
    if (kind === 'emote') return 'Odpalasz ją w grze klawiszem H (koło emotek). Widzą ją gracze, którzy też mają Hammer Client.';
    if (kind === 'sky') return 'Wybierasz je w grze: Hammer Client → Świat → Niebo. Widzisz je tylko Ty – potrzebny jest Hammer Client.';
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
    if (kind === 'sword') return 'Tak wygląda każdy miecz w Twojej ręce – drewniany, żelazny, diamentowy… Na pasku i w ekwipunku zostaje zwykły. Widzisz to Ty i gracze, którzy też mają Hammer Client.';
    if (kind === 'pickaxe') return 'Tak wygląda każdy kilof w Twojej ręce – drewniany, żelazny, diamentowy… Na pasku i w ekwipunku zostaje zwykły. Widzisz to Ty i gracze, którzy też mają Hammer Client.';
    if (kind === 'axe') return 'Tak wygląda każda siekiera w Twojej ręce – drewniana, żelazna, diamentowa… Na pasku i w ekwipunku zostaje zwykła. Widzisz to Ty i gracze, którzy też mają Hammer Client.';
    if (kind === 'shield') return 'Tak wygląda tarcza w Twojej ręce – także gdy się zasłaniasz. Tarcza z własnym wzorem z krosna zostaje bez zmian. Widzisz to Ty i gracze, którzy też mają Hammer Client.';
    if (kind === 'trident') return 'Tak wygląda trójząb w Twojej ręce – także przed rzutem. Na pasku i w ekwipunku zostaje zwykły. Widzisz to Ty i gracze, którzy też mają Hammer Client.';
    if (kind === 'rod') return 'Tak wygląda wędka w Twojej ręce – także zarzucona. Na pasku i w ekwipunku zostaje zwykła. Widzisz to Ty i gracze, którzy też mają Hammer Client.';
    if (kind === 'elytra') return 'Tak wygląda Twoja elytra – złożona na plecach i rozłożona w locie. W grze zakładasz zwykłą elytrę. Widzisz to Ty (w widoku F5) i gracze, którzy też mają Hammer Client.';
    if (kind === 'boat') return 'Stoi wokół każdej łódki i tratwy, w której wiosłujesz – zwykłej i ze skrzynią. To tylko wygląd: łódka pływa jak zawsze. Widzisz to Ty i gracze, którzy też mają Hammer Client.';
    if (kind === 'horse') return 'Leży na koniu, ośle albo mule, kiedy na nim jedziesz. To tylko wygląd: koń biega i skacze jak zawsze. Widzisz to Ty i gracze, którzy też mają Hammer Client.';
    if (kind === 'title') return 'Stoi nad Twoim nickiem. Widzisz go Ty (w widoku F5) i gracze, którzy też mają Hammer Client.';
    if (kind === 'entrance') return 'Odpala się tam, gdzie stoisz, kiedy wchodzisz na serwer. Widzisz je Ty i gracze obok, którzy też mają Hammer Client.';
    if (kind === 'walk') return 'Tak chodzi i biega Twoja postać w grze. To tylko wygląd – prędkość i hitbox się nie zmieniają, a cios, łuk i tarcza wyglądają jak zawsze. Widzisz to Ty (w widoku F5) i gracze, którzy też mają Hammer Client.';
    if (kind === 'pose') return 'Tak stoi Twoja postać, kiedy nic nie robisz – z pierwszym krokiem albo ciosem poza znika. Widzisz ją Ty (w widoku F5) i gracze, którzy też mają Hammer Client.';
    if (kind === 'spray') return 'Malujesz je w grze: spójrz na ścianę albo pod siebie i wciśnij V albo wybierz wzór z koła emotek (H, strona „Graffiti”). Widzisz je Ty i gracze, którzy też mają Hammer Client – bloki na serwerze się nie zmieniają.';
    if (kind === 'bow') return 'Tak wygląda łuk w Twojej ręce – także naciągnięty. Na pasku i w ekwipunku zostaje zwykły. Widzisz to Ty i gracze, którzy też mają Hammer Client.';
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
    HS.go('money');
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
    const offs = [bus.calm('limited', () => again()), bus.calm('hammers', () => again())];
    const m = HS.modal({ title: nameText(e), icon: KINDS[e.kind][2], body, foot, wide: true, onClose: () => offs.forEach((off) => off()) });
    let drawn = null; // where the edition stood when the window was drawn – it is drawn again only when that changed
    let buying = false;
    let before = null; // the price that stood here until it changed under the player's eyes
    const again = () => {
      if (!m.box.isConnected || buying) return;
      const now = entryOf(key);
      // midnight ended „Okazja dnia”, Hammer+ ran out, the owner changed it: what stands beside „Kup” is always what it costs
      const moved = Boolean(now && !now.owned && !e.owned && now.price !== e.price);
      if (moved) before = e.price;
      if (moved || (e.limited && drawn !== `${editionState(now ?? e)}|${Boolean(now)}`)) draw();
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
        inPlus ? HS.chip('Posiadasz z Hammer+', 'gold', 'crown') : HS.chip('Na zawsze', null, 'check'),
        e.deal ? HS.chip('Okazja dnia', 'gold', 'percent') : null,
        e.season ? HS.chip(`OG · Sezon ${e.season}`, 'gold', 'gem') : e.og ? HS.chip(e.total ? `Edycja OG · ${e.total} szt.` : 'Edycja OG', 'gold', 'gem') : null,
        e.left != null && !e.owned ? HS.chip(e.left ? `Zostało ${e.left}` : 'Wyprzedane', e.left ? 'warn' : 'err', 'clock') : null,
      ];
      const price = e.owned
        ? h('div.shop-buy-own', icon('check-circle'), h('div', h('b', bought ? 'Kupione!' : 'Masz to'), h('small', bought ? 'Jest Twoje na zawsze – także bez Hammer+.' : 'Jest Twoje na zawsze – także bez Hammer+.')))
        : h(
            'div.shop-buy-price',
            // Hammer+ wears it now; bought once it stays also without Hammer+
            inPlus ? h('div.shop-buy-lent', icon('crown'), h('div', h('b', 'Posiadasz to z Hammer+'), h('small', st.plusUntil === 0 ? 'Twój Hammer+ działa na zawsze, więc nie musisz tego kupować.' : 'Dopóki działa. Kup raz, a zostanie Twoje także bez Hammer+.'))) : null,
            before != null && before !== e.price ? h('div.shop-buy-line.moved', { role: 'status' }, h('span', icon('info'), h('span', 'Cena się zmieniła')), h('div.shop-buy-val', h('s', fmt.num(before)), icon('arrow-right'), coins(e.price))) : null,
            h('div.shop-buy-line', h('span', inPlus ? 'Kup na zawsze' : 'Cena'), h('div.shop-buy-val', e.was ? h('s', fmt.num(e.was)) : null, coins(e.price, '.big'))),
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
          e.season ? h('p.shop-buy-note.og', icon('gem'), h('span', h('span', 'To nagroda z sezonu'), ' ', h('b', `„${e.seasonName || e.season}”`), h('span', ' – wróciła do Sklepu. Kto grał w tym sezonie, ma ją od początku.'))) : null,
          e.kind === 'exclusive' && e.description ? HS.raw(h('p.shop-buy-desc', e.description)) : null,
          h('p.hint', aboutOf(e)),
          price,
          e.locked && !e.owned ? HS.raw(h('p.cloud-note', icon('info'), e.locked)) : null,
          st?.plus && !e.plus && !e.owned && e.plusOff ? h('p.shop-buy-note', icon('crown'), h('span', kindOf(e) === 'title' ? 'Tytuły kupuje się osobno – z Hammer+ płacisz mniej.' : 'To kupuje się osobno – z Hammer+ płacisz mniej.')) : null,
          e.plus && !st?.plus && !e.owned ? h('button.shop-buy-plus', { type: 'button', onclick: () => (m.close(), HS.go('plus')) }, icon('crown'), h('span', isMaker(e) ? 'Albo Hammer+ – z nim masz to za darmo' : 'Albo Hammer+ – z nim nosisz to od razu'), icon('chevron-right')) : null,
          !e.plus && !st?.plus && !e.owned && e.plusPrice ? h('button.shop-buy-plus', { type: 'button', onclick: () => (m.close(), HS.go('plus')) }, icon('crown'), h('span', 'Z Hammer+ kupisz to taniej'), icon('chevron-right')) : null,
        ),
      );
      const buy = h('button.btn.primary', { type: 'button', disabled: Boolean(e.locked) }, h('span', inPlus ? 'Kup na zawsze' : 'Kup za'), coins(e.price));
      buy.onclick = async () => {
        const price = e.price; // (the price that stands on this very button: never more is taken than the player saw)
        if (inPlus && !(await sureOf(e, price, st))) return undefined;
        if (!m.box.isConnected) return undefined;
        return HS.busy(buy, async () => {
          buying = true;
          const res = await attempt(() => api.hammers.buy(key, price));
          buying = false;
          // (refused because the edition has just ended: the shelves are asked again, the window says it is over; because the
          // price is another one now: the launcher has loaded the Sklep anew already, and the window shows the new price)
          if (!res) return e.limited ? void load({ force: true }).catch(() => {}) : again();
          HS.sound?.play?.('success');
          const given = res.bought?.support;
          if (given?.amount) HS.toast('ok', `Twój zakup wsparł ${given.creator}: +${fmt.num(given.amount)} ${fmt.plural(given.amount, 'młotek', 'młotki', 'młotków')} dla twórcy.`, 5000);
          HS.seasonUi.gained(res.bought?.season);
          draw(true);
          onDone();
          return undefined;
        });
      };
      const maker = isMaker(e);
      const put = h('button.btn.primary', { type: 'button' }, icon(maker ? (e.id === 'design' ? 'brush' : 'upload') : 'check'), maker ? (within ? 'Wróć do projektu' : e.id === 'design' ? 'Otwórz Kreator' : 'Wgraj obrazek') : e.kind === 'pet' || e.slot === 'pet' ? 'Przywołaj' : ['boat', 'horse'].includes(kindOf(e)) ? 'Wybierz teraz' : 'Załóż teraz');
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
        within ? null : heart(e, { wide: true, onDone: () => (again(), onDone()) }),
        HS.giftUi.canGive(e) && !e.locked && !within ? h('button.btn.gf-open', { type: 'button', title: 'Kup to komuś ze znajomych', onclick: () => (m.close(), HS.giftUi.open(key, { onDone })) }, icon('gift'), 'Podaruj') : null,
        // (lent by Hammer+: it can be put on at once, and bought for good)
        (e.owned || inPlus) && wearable ? (inPlus ? (put.classList.remove('primary'), put) : put) : null,
        e.owned ? null : short ? h('button.btn.primary', { type: 'button', onclick: () => (m.close(), openPacks()) }, coin(), h('span', 'Kup młotki')) : buy,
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

  /* ── the pages: „Witryna” and „Cały katalog” ── */
  const SCENE = 'sklep';
  /** Today in Poland („2026-12-27”) by the website's clock – the few things of the day change with it, as „Okazja dnia” does. */
  const polishDay = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date(lim.clock()));
  /** What is limited now, the nearest end first, the player's own last. */
  const limitedNow = () => shelves().filter((e) => editionState(e) === 'runs').sort((a, b) => Number(Boolean(a.owned)) - Number(Boolean(b.owned)) || a.limited.until - b.limited.until);
  /** The website did not answer / nobody is signed in: what the page says instead – null when there is something to show. */
  function missing(failed, again) {
    if (!signedIn()) return h('div.glass.shop-missing', HS.empty('store', 'Zaloguj się, żeby wejść do Sklepu', 'Młotki i zakupy są przypisane do Twojego konta Minecraft – po zalogowaniu masz je na każdym komputerze.', h('button.btn.primary', { onclick: () => HS.login() }, icon('user-plus'), 'Zaloguj się kontem Microsoft')));
    if (current()) return null;
    if (failed) return h('div.glass.shop-missing', HS.empty('warning', 'Sklep jest teraz niedostępny', failed, h('button.btn', { onclick: again }, icon('refresh'), 'Spróbuj ponownie')));
    return h('div.glass.shop-missing', h('div.skeleton', { style: { height: '220px' } }));
  }
  /** „was” crossed out and the price now. */
  const priceEl = (e, cls = '') => h('span.shop-price', e.was ? h('s', fmt.num(e.was)) : null, coins(e.price, cls));
  /** What the running Hammer+ lends says so in words, and what its price is for (the owner, 29 December: „napisz, że posiadasz z Hammer+”). */
  const lentEl = () => h('span.shop-lent', icon('crown'), h('span', 'Posiadasz z Hammer+'));
  const keepEl = (e, cls = '') => h('span.shop-keep', h('span', 'Kup na zawsze'), priceEl(e, cls));
  /**
   * The few things of the day: `n` of them, other kinds each, the same for everybody that day and nothing the player has bought.
   * The kinds that show best on a figure come first – they stand on the podiums.
   */
  function todays(n, not = []) {
    const st = current();
    const r = seeded(`witryna ${polishDay()}`);
    const free = shelves(st).filter((e) => e.kind !== 'exclusive' && !e.owned && !editionState(e) && !isMaker(e) && !not.includes(e.key));
    const kinds = [['wings', 'cape', 'back'], ['shirt', 'hat', 'halo'], ['pet', 'aura'], ['sword', 'axe', 'bow', 'trident', 'shield', 'pickaxe', 'rod', 'elytra'], ['title', 'entrance', 'walk', 'pose'], ['emote', 'spray'], ['pants', 'shoes', 'hands'], ['face', 'neck', 'trail']];
    const out = [];
    for (const group of kinds) {
      const kind = group[Math.floor(r() * group.length)];
      const list = free.filter((e) => e.kind === kind);
      const at = Math.floor(r() * 10_000);
      if (list.length) out.push(list[at % list.length]);
    }
    return out.slice(0, n);
  }

  /* „Wspieraj twórcę” ended (its days are over, or the code stopped working): one line, typed again with one click */
  function supportEnded(onDone) {
    const st = current();
    const ended = st?.supportPercent && !st.support ? st.supportEnded : null;
    if (!ended) return null;
    const again = h('button.btn.sm.gold', { type: 'button', onclick: () => supportDialog({ onDone, code: ended.why === 'off' ? '' : ended.code }) }, icon('heart'), ended.why === 'off' ? 'Wpisz inny kod' : 'Wspieraj dalej');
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

  /** The daily młotki of Hammer+ – to take, taken, or what one would get. */
  function dailyCard(onDone) {
    const st = current();
    if (!st.daily.amount || !st.plus) return null;
    const amount = st.daily.amount;
    const take = h('button.btn.primary.sm', { type: 'button' }, h('span', 'Odbierz'), coins(amount));
    take.onclick = () =>
      HS.busy(take, async () => {
        const res = await attempt(() => api.hammers.claim());
        if (!res) return;
        HS.sound?.play?.('success');
        HS.toast('ok', 'Młotki odebrane. Wróć jutro po kolejne!');
        onDone();
      });
    return h(
      `div.shop-daily${st.daily.available ? '.ready' : '.done'}`,
      h('div.shop-daily-coin', coin('.xl'), h('em', `+${amount}`)),
      h(
        'div.shop-daily-txt',
        h('b', 'Codzienne młotki z Hammer+'),
        st.daily.available ? h('small', 'Twoje młotki na dziś czekają.') : h('small', h('span', 'Następne za'), ' ', h('b', { 'data-left': 'daily' }, left(st.daily.resetsIn))),
      ),
      st.daily.available ? take : HS.chip('Odebrane', 'ok', 'check'),
    );
  }
  /** „Hammer+”: what it gives and from how much – beside the podiums and in the season, for who has none. */
  function plusCard(note = null) {
    const st = current();
    const cheapest = (st?.plans ?? []).reduce((a, p) => (!a || p.price < a.price ? p : a), null);
    return h(
      'section.glass.shop-plus-card',
      h('b.shop-plus-title', h('img', { src: 'assets/hammer-mark-48.png', alt: '', width: '30', height: '30' }), 'Hammer+'),
      h('ul', ['Cała szafa od razu', 'Złota ścieżka sezonu', 'Rzeczy z sezonu na zawsze'].map((x) => h('li', icon('check'), h('span', x))), note ? h('li.note', icon('gift'), note) : null),
      h('button.go.shop-plus-go', { type: 'button', onclick: openPacks }, cheapest && st.payments ? h('span', `Od ${cheapest.text.replace(/,00(?=\s)/, '')}`) : h('span', 'Zobacz Hammer+')),
    );
  }

  /** The page „Witryna”. */
  function render(root) {
    let alive = true;
    let failed = null;
    let ticking = null;
    const figures = new Map(); // place → { key, view, box }
    const head = h('div.shop-hero-text');
    const side = h('div.shop-side');
    const stage = h('div.shop-podiums');
    const dock = h('div.dock.glass.shop-dock');
    const page = h('div.page.stage-page.shop-hall', stage, head, side, dock);

    /** The plate of a podium: what stands there and for how much. */
    function plate(where, e, st) {
      const deal = e.deal && st.deal;
      const have = Boolean(e.owned);
      return h(
        `button.glass.plate.shop-plate.${where}${where === 'main' ? '.on' : ''}`,
        { type: 'button', 'data-key': e.key, title: 'Kliknij, żeby zobaczyć', onclick: () => itemDialog(e.key, { onDone: draw }) },
        deal ? h('span.overline', h('span', 'Okazja dnia'), h('em', `−${st.deal.percent}%`), have ? null : h('b', { 'data-left': 'deal', title: 'Tyle jeszcze trwa' }, left(st.deal.endsIn))) : editionState(e) ? h('span.overline', 'Limitowana') : null,
        nameEl(e, 'b'),
        !have && inPlusOf(e, st) ? lentEl() : null,
        have ? haveChip(e, st) : inPlusOf(e, st) ? keepEl(e, where === 'main' ? '.big' : '') : priceEl(e, where === 'main' ? '.big' : ''),
        editionState(e) === 'runs' && !have ? h('small', h('span', 'Jeszcze'), ' ', lim.number(e.limited.until)) : null,
      );
    }
    /** What stands on the podiums: the deal in the middle; limited things, then things of the day beside it. */
    function podiums() {
      const st = current();
      const on = (e) => e && figureOf(kindOf(e), e.kind === 'exclusive' ? e.ref : e.id, e.image);
      const deal = st.deal && shelves(st).find((x) => x.key === st.deal.key);
      const sides = [...limitedNow().filter((e) => !e.owned), ...todays(8, [deal?.key])].filter((e) => on(e) && e !== deal);
      const main = deal && on(deal) ? deal : sides.shift();
      return { main, left: sides[0], right: sides.find((e, i) => i > 0 && kindOf(e) !== kindOf(sides[0])) ?? sides[1] };
    }
    function drawStage() {
      const st = current();
      const now = st ? podiums() : {};
      const names = { main: ['main'], left: ['left', 'a'], right: ['right', 'b'] };
      for (const where of ['main', 'left', 'right']) {
        const e = now[where];
        const old = figures.get(where);
        const said = e ? `${e.key}|${e.price}|${e.owned}|${e.was ?? ''}|${editionState(e)}|${inPlusOf(e, st)}` : '';
        if (old?.said === said) continue;
        if (!e) {
          old?.view?.stop();
          old?.box.remove();
          figures.delete(where);
          continue;
        }
        const spot = HS.figure3d?.spot(SCENE, ...names[where]);
        const kind = kindOf(e);
        const show = figureOf(kind, e.kind === 'exclusive' ? e.ref : e.id, e.image);
        const box = old?.box ?? h(`div.shop-podium.${where}`);
        old?.plate.remove();
        const own = { said, box, plate: plate(where, e, st), view: old?.view ?? null };
        box.append(own.plate);
        if (!old) stage.append(box);
        figures.set(where, own);
        skinForPreview().then((skin) => {
          if (!alive || figures.get(where) !== own) return;
          const look = { ...show.look };
          const around = () => HS.figureFx.stage(box, kind === 'entrance' ? (e.kind === 'exclusive' ? e.ref : e.id) : null);
          const yaw = (kind === 'cape' || kind === 'back' ? Math.PI : 0) + (spot?.yaw ?? (where === 'left' ? 0.35 : where === 'right' ? -0.35 : 0));
          if (own.view) return void (own.view.set(look), own.view.turn(yaw), own.view.pose(where === 'main' && kind !== 'cape' ? 'show' : show.pose), own.view.emote(show.play ?? null), around());
          const mounted = HS.figure3d.mount(box, {
            skin: { src: skin.src, slim: skin.slim, fallback: mannequin() }, look, yaw, pose: show.pose, drag: true,
            ...(spot ? { anchor: spot.anchor, light: spot.light } : { at: [where === 'main' ? 0.5 : where === 'left' ? 0.16 : 0.84, 0.66], fill: 0.34 }),
            fallback: ({ size, look: worn }) => flatFigure(skin, worn, size, worn.cape || worn.back ? 'back' : 'front'),
          });
          own.view = mounted;
          around();
          if (show.play) mounted.emote(show.play);
          return undefined;
        });
      }
    }

    function drawHead(st) {
      clear(
        head,
        h('span.overline', 'Sklep · dzisiaj'),
        h('h1', 'Witryna'),
        h('p', 'Codziennie coś innego. Co kupisz za młotki, zostaje na zawsze.'),
        h('div.shop-hero-acts', supportButton(draw)),
      );
      clear(side, st.plus ? h('section.glass.shop-daily-card', dailyCard(draw)) : plusCard(), supportEnded(draw));
    }
    /** The dock: the owner's offers, the few things of the day, „Cały katalog”. */
    function drawDock(st) {
      const shown = [...figures.values()].map((f) => f.said.split('|')[0]);
      const daily = todays(12, shown).slice(0, 5);
      const n = shelves(st).length;
      const banner = HS.shopPlus.banner({ draw, tabGo: openPacks });
      clear(
        dock,
        banner ? h('div.shop-dock-offers', banner) : null,
        h(
          'div.shop-dock-today',
          h('div.shop-dock-head', h('b', 'Dziś w Witrynie'), h('small', h('span', 'Zmienia się o północy – za'), ' ', h('b', { 'data-left': 'daily' }, left(st.daily.resetsIn)))),
          h('div.shop-dock-items', daily.map((e) => h(
            `button.slot.shop-mini.k-${kindOf(e)}`,
            { type: 'button', 'data-key': e.key, title: `${nameText(e)} – ${kindLabel(e)}`, onclick: () => itemDialog(e.key, { onDone: draw }) },
            h('span.shop-mini-pic', pic(e, 44)), miniName(e), coins(e.price),
          ))),
        ),
        h('button.go.shop-all', { type: 'button', onclick: () => HS.go('catalog') }, h('span', 'Cały katalog'), h('small', fmt.count(n, 'rzecz', 'rzeczy', 'rzeczy'))),
      );
    }

    function draw() {
      if (!alive) return;
      clearInterval(ticking);
      const instead = missing(failed, () => reload(true));
      page.classList.toggle('waiting', Boolean(instead));
      if (instead) {
        for (const f of figures.values()) (f.view?.stop(), f.box.remove());
        figures.clear();
        HS.shopPlus.stop();
        clear(head, h('span.overline', 'Sklep'), h('h1', 'Witryna'));
        clear(side);
        clear(dock, instead);
        return;
      }
      const st = current();
      drawStage();
      drawHead(st);
      drawDock(st);
      ticking = countdowns(page);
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
    clear(root, page);
    // a plate under a figure never goes behind the dock, however low the window is
    const dockTop = new ResizeObserver(() => page.style.setProperty('--dock-top', `${Math.round(dock.getBoundingClientRect().top)}px`));
    [dock, page].forEach((el) => dockTop.observe(el));
    reload();
    const offs = [
      () => dockTop.disconnect(),
      bus.calm('hammers', draw),
      bus.calm('limited', draw), // an edition has just started or ended
      bus.calm('accounts', () => ((mySkin = null), draw())), // (app.js asks the website for the new account's wallet)
    ];
    return () => {
      alive = false;
      clearInterval(ticking);
      for (const f of figures.values()) f.view?.stop();
      HS.shopPlus.stop(); // the banner stops turning
      offs.forEach((off) => off());
    };
  }
  /** The countdowns of a page move by themselves. */
  const countdowns = (page) =>
    setInterval(() => {
      const now = current();
      if (!now) return;
      for (const el of page.querySelectorAll('[data-left]')) el.textContent = left(el.dataset.left === 'deal' ? (now.deal?.endsIn ?? 0) : now.daily.resetsIn);
    }, 30_000);

  /** What the catalogue shows – kept while the launcher runs. */
  let tab = 'all';
  let query = '';
  let missingOnly = false;

  /* ── „Lista życzeń”: a heart on a thing one does not have yet. Friends see the list when they give a present. ── */
  const wishesOf = () => current()?.wishes ?? null;
  const wished = (key) => Boolean(wishesOf()?.keys.includes(key));
  const canWish = (e) => Boolean(wishesOf()) && !e.owned && e.kind !== 'petName';
  async function setWish(e, on) {
    const st = await attempt(() => api.hammers.wish(e.key, on));
    if (!st) return false;
    HS.sound?.play?.('click');
    if (on && !wishSaid) HS.toast('ok', 'Na liście życzeń. Dam znać, gdy będzie taniej – a znajomi zobaczą, co Ci podarować.', 4500);
    wishSaid ||= on;
    return true;
  }
  let wishSaid = false; // (said once while the launcher runs: the heart itself shows the rest)
  /** The heart: `wide` – with words, for a thing's window. */
  function heart(e, { wide = false, onDone = () => {} } = {}) {
    if (!canWish(e)) return null;
    const on = wished(e.key);
    const says = on ? 'Zdejmij z listy życzeń' : 'Na listę życzeń';
    const click = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      el.classList.toggle('on', !on);
      setWish(e, !on).then((ok) => (ok ? onDone() : el.classList.toggle('on', on)));
    };
    // (on a tile it stands in a button, so it is no button itself)
    const el = wide
      ? h(`button.btn.wish-wide${on ? '.on' : ''}`, { type: 'button', title: says, onclick: click }, icon('heart'), on ? 'Na liście życzeń' : 'Na listę życzeń')
      : HS.raw(h(`span.wish-heart${on ? '.on' : ''}`, { role: 'button', tabindex: '0', title: HS.t(says), 'aria-label': `${HS.t(says)}: ${HS.t(nameText(e))}`, 'aria-pressed': String(on), onclick: click, onkeydown: (ev) => (ev.key === 'Enter' || ev.key === ' ') && click(ev) }, icon('heart')), 'attrs'); // (its words are translated here: a name the owner gave an item stays as it is)
    return el;
  }

  /** One thing in the grid of „Cały katalog”. */
  function tile(e, onDone) {
    const st = current();
    const lent = inPlusOf(e, st);
    const badges = [
      e.deal ? h('span.shop-badge.deal.fx-beat', `−${st.deal?.percent ?? 0}%`) : null,
      editionState(e) ? lim.badge() : HS.fresh.is(e.key) ? h('span.shop-badge.new', 'Nowe') : null,
      e.season ? h('span.shop-badge.og', { title: `Nagroda z sezonu „${e.seasonName ?? e.season}”` }, icon('gem'), `OG · Sezon ${e.season}`) : e.og ? h('span.shop-badge.og', icon('gem'), 'OG') : null,
      e.moving || (e.kind !== 'elytra' && (cosInfo(e.kind, e.id)?.frames ?? 1) > 1) ? h('span.shop-badge.move', 'Ruchoma') : null,
      e.left != null && !e.owned && e.left <= 20 ? h('span.shop-badge.left', e.left ? `Zostało ${e.left}` : 'Wyprzedane') : null,
    ];
    // without Hammer+: what a thing it does not give would cost with it („100 🔨 z Hammer+”)
    const withPlus = !e.owned && !st.plus && !e.plus && e.plusPrice ? h('span.shop-plusprice', { title: 'Tyle zapłacisz z aktywnym Hammer+' }, coins(e.plusPrice), h('span', 'z Hammer+')) : null;
    return h(
      `button.shop-item.slot.k-${kindOf(e)}${editionState(e) ? '.lim' : ''}${e.owned ? '.owned' : ''}${lent ? '.inplus' : ''}${e.deal ? '.deal' : ''}${e.kind === 'exclusive' ? '.excl' : ''}`,
      { type: 'button', 'data-key': e.key, title: e.owned ? 'Masz to – kliknij, żeby zobaczyć' : lent ? 'Posiadasz to z Hammer+ – kliknij, żeby kupić na zawsze' : 'Kliknij, żeby zobaczyć i kupić', onclick: () => itemDialog(e.key, { onDone }) },
      h('div.shop-item-pic', h('span.shop-item-glow', { 'aria-hidden': 'true' }), pic(e), h('div.shop-badges', badges), heart(e, { onDone })),
      tileName(e),
      h('small', kindLabel(e)),
      lent ? lentEl() : null,
      e.owned ? haveChip(e, st) : lent ? keepEl(e) : priceEl(e),
      withPlus,
      editionState(e) === 'runs' && !e.owned ? lim.countdown(e.limited.until) : null,
    );
  }

  /** „Cały katalog”: every shelf in calm tabs, a search over all of them, one's own hidden or not. */
  function renderCatalog(root) {
    let alive = true;
    let failed = null;
    const panel = h('section.glass.shop-panel');
    const page = h('div.page.stage-page.shop-catalog', panel);
    const field = h('input.wd-search-input', { type: 'search', placeholder: 'Szukaj w katalogu…', 'aria-label': 'Szukaj w katalogu', autocomplete: 'off', spellcheck: 'false', value: query });
    field.addEventListener('input', HS.debounce(() => ((query = field.value.trim()), draw()), 140));
    field.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !field.value) return;
      e.stopPropagation();
      field.value = '';
      query = '';
      draw();
    });
    const search = h('label.wd-search', HS.line('search'), field);
    const scroll = h('div.wd-scroll.shop-scroll');
    let shown = 0;

    function draw() {
      if (!alive) return;
      const back = h('button.glass-btn.shop-back', { type: 'button', onclick: () => HS.go('shop') }, icon('chevron-left'), h('span', 'Witryna'));
      const instead = missing(failed, () => reload(true));
      if (instead) return void clear(panel, h('header.wd-head', back, h('h1', 'Katalog')), h('div.wd-scroll', instead));
      const st = current();
      const all = shelves(st);
      const kinds = ORDER.filter((k) => all.some((e) => shelfOf(e.kind) === k));
      const og = all.filter((e) => e.season);
      const mine = wishesOf();
      const tabs = [['all', 'Wszystko', 'store'], ...(mine?.keys.length || tab === 'wish' ? [['wish', 'Lista życzeń', 'heart']] : []), ...(all.some((e) => HS.fresh.is(e.key)) ? [['new', 'Nowe rzeczy', 'sparkles']] : []), ...(limitedNow().length ? [['limited', KINDS.limited[1], 'clock']] : []), ...(og.length ? [['og', 'OG z sezonów', 'gem']] : []), ...kinds.map((k) => [k, KINDS[k][1], KINDS[k][2]])];
      if (!tabs.some((t) => t[0] === tab)) tab = 'all';
      const onTab = (e, id) => (id === 'all' ? true : id === 'wish' ? wished(e.key) : id === 'new' ? HS.fresh.is(e.key) : id === 'limited' ? editionState(e) === 'runs' : id === 'og' ? Boolean(e.season) : shelfOf(e.kind) === id);
      const words = HS.plain(query);
      const list = (words ? all.filter((e) => HS.plain(`${nameText(e)} ${kindLabel(e)}`).includes(words)) : tab === 'limited' ? limitedNow() : all.filter((e) => onTab(e, tab)))
        .filter((e) => !missingOnly || !e.owned)
        .sort((a, b) => (tab === 'cape' ? Number(isMaker(b)) - Number(isMaker(a)) : 0) || Number(HS.fresh.is(b.key)) - Number(HS.fresh.is(a.key)));
      const at = panel.dataset.tab === `${tab}|${words}` ? scroll.scrollTop : 0;
      if (!at) shown = 60;
      panel.dataset.tab = `${tab}|${words}`;
      const typing = document.activeElement === field;
      const wishing = tab === 'wish' && !words;
      const filter = wishing && mine ? h('label.wd-mine.shop-filter', HS.toggle(!mine.hidden, (v) => attempt(() => api.hammers.wishesHidden(!v))), h('span', 'Znajomi ją widzą')) : h('label.wd-mine.shop-filter', HS.toggle(missingOnly, (v) => ((missingOnly = v), draw())), h('span', 'Ukryj kupione'));
      const more = () => {
        const rest = list.slice(shown, shown + 60);
        shown += rest.length;
        grid.append(...rest.map((e) => tile(e, draw)));
      };
      const grid = h('div.shop-items', list.slice(0, shown).map((e) => tile(e, draw)));
      scroll.onscroll = () => shown < list.length && scroll.scrollTop + scroll.clientHeight > scroll.scrollHeight - 500 && more();
      clear(scroll, list.length ? grid : wishing ? HS.empty('heart', 'Lista życzeń jest pusta', 'Kliknij serduszko na rzeczy w Sklepie. Dostaniesz znać, gdy będzie taniej, a znajomi zobaczą, co Ci podarować.') : HS.empty(words ? 'search' : 'check-circle', words ? 'Nie ma takiej rzeczy' : 'Masz już wszystko z tej półki', words ? 'Spróbuj innej nazwy albo rodzaju, np. „skrzydła”.' : 'Zajrzyj do innych kategorii – albo wróć jutro po nową okazję dnia.'));
      const wallet = h('button.pill.glass-soft.shop-wallet', { type: 'button', title: 'Twoje młotki – kliknij, żeby zobaczyć historię i paczki', onclick: openPacks }, coins(st.hammers), icon('plus'));
      clear(
        panel,
        h('header.wd-head', back, h('h1', 'Katalog'), st.plus ? h('span.wd-status.on', h('img', { src: 'assets/hammer-mark-24.png', alt: '', width: '18', height: '18' }), h('span', `Z Hammer+ płacisz ${st.plusPercent}% mniej`)) : h('span.wd-status'), search, wallet),
        h(
          'div.wd-tabs.shop-tabs',
          { role: 'tablist' },
          tabs.map(([id, label, ic]) =>
            h(`button.wd-tab.shop-tab${tab === id && !words ? '.on' : ''}`, { type: 'button', role: 'tab', 'aria-selected': String(tab === id), 'data-tab': id, onclick: () => ((tab = id), (query = field.value = ''), draw()) }, id === 'items' ? itemMark() : icon(ic), h('span', label), h('i', String(all.filter((e) => onTab(e, id)).length)))),
        ),
        h('div.wd-bar', h('span.wd-now', words ? h('span', `Szukasz: „${query}”`) : h('span', tabs.find((t) => t[0] === tab)[1]), ' ', h('b', String(list.length))), h('span.grow'), h('small.dim', wishing ? 'Dostaniesz znać, gdy coś z listy będzie taniej.' : 'Kupione rzeczy zostają na Twoim koncie na zawsze.'), filter),
        scroll,
      );
      scroll.scrollTop = at;
      if (typing) field.focus();
    }
    async function reload(force = false) {
      failed = null;
      draw();
      try {
        await Promise.all([loadLists(), load({ force })]);
      } catch (err) {
        failed = err.message;
      }
      HS.afterPress(draw);
    }
    clear(root, page);
    reload();
    const offs = [bus.calm('hammers', draw), bus.calm('limited', draw), bus.calm('accounts', draw)];
    return () => {
      alive = false;
      offs.forEach((off) => off());
    };
  }

  HS.views.shop = {
    title: 'Sklep', icon: 'store', scene: SCENE, lively: true, render,
    /** Which tab the rail's „Sklep” opens: the season – unless today's młotki wait here. */
    front: () => (current()?.plus && current().daily.available && !HS.seasonUi.waiting() ? 'shop' : HS.seasonUi.current()?.season || HS.seasonUi.upcoming() ? 'season' : 'shop'),
  };
  HS.views.catalog = { title: 'Katalog', icon: 'store', parent: 'shop', scene: SCENE, lively: false, render: renderCatalog };
  /** „Cały katalog” on a shelf: HS.shopUi.openCatalog('clothes') – a kind works too ('shirt' → „Ubrania”). */
  function openCatalog(to = 'all', words = '') {
    tab = to === 'wish' ? 'wish' : shelfOf(to);
    query = words;
    HS.go('catalog');
  }
  HS.shopUi = {
    outfitStage, elytraPic, ridePic, TRAVEL_KINDS, CREW_EMOTES, emoteKind, KINDS, ORDER, shelfOf, fullName, coin, coins, load, current, entryOf, editionOf, onShelf, hasIt, itemDialog, openPacks, openCatalog, plusCard, pic, cosPic, aboutOf, seasonOf, kindOf, figureOf, flatFigure, leaves, loadLists, skinForPreview, figureSkin, drawPill, nameText, kindLabel, EMOTES, SKIES, SPRAYS, FREE_SPRAYS, ITEM_KINDS, WORN_KINDS, KINDS_OF_STYLE, stylePic, titlePic, nameTag, entrancePic, sprayPic, styleStage, SPRAY_HOW, BACK_PICS, itemSkinPic, itemMark, MOVE_KINDS, DUO_EMOTES, duoMark, fx, supportDialog, supportButton, supportEnded, supportOf, emoteStage, emoteAbout, mannequin };
})();
