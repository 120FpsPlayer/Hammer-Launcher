'use strict';
/* Sklep – the shop inside the launcher (main: hammers.js; the website: hammershop-bot/src/web/shop.js). The currency is
   młotki 🔨, kept by the website per Minecraft account. Here: the wallet, „Okazja dnia”, the daily młotki of Hammer+,
   the catalogue in tabs (a thing bought singly stays for good; an active Hammer+ gives a starter set of them for free –
   `plus` on an entry – and the rest for less: `plusPercent`, the price before it in `was`, `plusPrice` for a player
   without it; „Tylko w Sklepie” are things Hammer+ has no part in), the window of one thing with a preview on the
   player's own skin, and „Młotki”: the packs paid by card in the browser (with a field for a creator / promo code –
   the packs then show their lower price) and the wallet's history. HS.shopUi is what the other tabs use: the counter
   in the title bar, the price on a locked tile of the Skórka page and the same buying window. */

(() => {
  const { api, h, clear, icon, fmt, bus, state, attempt } = HS;

  /** The kinds of things: [label of one, tab title, icon]. */
  const KINDS = {
    exclusive: ['Tylko w Sklepie', 'Tylko w Sklepie', 'gem'],
    cape: ['Peleryna', 'Peleryny', 'crown'],
    wings: ['Skrzydła', 'Skrzydła', 'feather'],
    halo: ['Aureola', 'Aureole', 'ring'],
    hat: ['Czapka', 'Czapki', 'hat-wizard'],
    pet: ['Zwierzak', 'Zwierzaki', 'paw'],
    trail: ['Smuga', 'Smugi', 'wind'],
    emote: ['Emotka', 'Emotki', 'smile'],
    sky: ['Niebo', 'Niebo', 'cloud-sun'],
    // Skórki przedmiotów: three kinds of the website's catalogue, one shelf here („items”)
    items: ['Skórka przedmiotu', 'Przedmioty', 'hammer'],
    sword: ['Skórka miecza', 'Przedmioty', 'hammer'],
    pickaxe: ['Skórka kilofa', 'Przedmioty', 'hammer'],
    bow: ['Skórka łuku', 'Przedmioty', 'hammer'],
  };
  const ORDER = ['exclusive', 'cape', 'wings', 'halo', 'hat', 'pet', 'trail', 'items', 'emote', 'sky'];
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
  const FRESH_MS = 60_000;

  /* ── Skórki przedmiotów (Hammer Client 2.9): the sword, the pickaxe and the bow in the hand ── */
  const ITEM_KINDS = ['sword', 'pickaxe', 'bow'];
  /** The shelf of a kind: the three item skins share „Przedmioty”. */
  const shelfOf = (kind) => (ITEM_KINDS.includes(kind) ? 'items' : kind);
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
  /** The small pixel sword that marks „Przedmioty” in the tabs. */
  const itemMark = () => h('img.isk-mark', { src: 'assets/itemskins/sword_hammer.png', alt: '', draggable: 'false' });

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
    return lists;
  }
  const capeInfo = (id) => lists?.capes.find((c) => c.id === id) ?? null;
  const cosInfo = (slot, id) => lists?.cosmetics.find((c) => c.slot === slot && c.id === id) ?? null;
  /** What a thing is, without its name: „Peleryna”, „Ruchoma peleryna”, „Dodatek – Czapka” … */
  function kindLabel(e) {
    if (e.kind === 'emote' && DUO_EMOTES.has(e.id)) return 'Emotka w duecie';
    if (e.kind !== 'exclusive') return e.kind === 'cape' && e.moving ? 'Ruchoma peleryna' : KINDS[e.kind][0];
    if (e.type === 'cape') return 'Peleryna z obrazka';
    if (e.type === 'skin') return 'Skórka';
    if (e.type === 'emote') return 'Emotka';
    if (e.type === 'sky') return 'Niebo';
    return e.slot === 'cape' ? 'Peleryna' : (KINDS[e.slot]?.[0] ?? 'Dodatek');
  }
  /** The slot and id a thing is worn with: { slot, id } for a cape or a cosmetic – null for what is not worn here. */
  function wearOf(e) {
    if (e.kind === 'exclusive') return e.type === 'cosmetic' ? { slot: e.slot, id: e.ref } : null;
    return ['cape', 'wings', 'halo', 'hat', 'pet', 'trail', ...ITEM_KINDS].includes(e.kind) ? { slot: e.kind, id: e.id } : null;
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
      if (e.type === 'emote') return h('div.shop-emote', icon(EMOTES[e.emote]?.[1] ?? 'smile'));
      if (e.type === 'sky') return h('img.shop-sky', { src: `assets/skies/${String(e.sky).replace(/^sky_/, '')}.png`, alt: '', draggable: 'false' });
      if (e.slot === 'cape') return HS.capeView(`assets/capes/${e.ref}.png`, size, { frames: capeInfo(e.ref)?.frames ?? 1, fps: capeInfo(e.ref)?.fps ?? 10 });
      if (ITEM_KINDS.includes(e.slot)) return itemSkinPic(cosInfo(e.slot, e.ref) ?? { id: e.ref });
      return h(`div.shop-cos.${e.slot}`, h('img', { src: `assets/cosmetics/${e.ref}-${e.slot === 'wings' ? 'back' : 'front'}.png`, alt: '', draggable: 'false' }));
    }
    if (e.kind === 'cape') return HS.capeView(`assets/capes/${e.id}.png`, size, { frames: capeInfo(e.id)?.frames ?? (e.moving ? 16 : 1), fps: capeInfo(e.id)?.fps ?? 10 });
    if (e.kind === 'emote') return h('div.shop-emote', icon(EMOTES[e.id]?.[1] ?? 'smile'), DUO_EMOTES.has(e.id) ? duoMark() : null);
    if (e.kind === 'sky') return h('img.shop-sky', { src: `assets/skies/${e.id.replace(/^sky_/, '')}.png`, alt: '', draggable: 'false' });
    if (ITEM_KINDS.includes(e.kind)) return itemSkinPic(cosInfo(e.kind, e.id) ?? { id: e.id });
    return h(`div.shop-cos.${e.kind}`, h('img', { src: `assets/cosmetics/${e.id}-${e.kind === 'wings' ? 'back' : 'front'}.png`, alt: '', draggable: 'false' }));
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
  /** How long until a moment the state named (endsIn / resetsIn counted from when it was answered): „7 h 12 min”. */
  function left(ms) {
    const rest = Math.max(0, ms - (Date.now() - (current()?.at ?? Date.now())));
    const m = Math.ceil(rest / 60000);
    return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.max(1, m)} min`;
  }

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
  async function wear(e) {
    const w = wearOf(e);
    if (e.kind === 'exclusive' && !w) {
      if (e.type === 'emote') return HS.toast('info', 'Emotkę użyjesz w grze – wciśnij H w Hammer Client.');
      if (e.type === 'sky') return HS.toast('info', 'Niebo wybierzesz w grze: Hammer Client → Świat → Niebo.');
      const res = await attempt(() => api.codes.wear(e.id));
      if (res) HS.toast('ok', e.type === 'skin' ? 'Skórka jest założona.' : 'Peleryna jest założona.');
      return res;
    }
    if (!w) return HS.toast('info', e.kind === 'emote' ? 'Emotkę użyjesz w grze – wciśnij H w Hammer Client.' : 'Niebo wybierzesz w grze: Hammer Client → Świat → Niebo.');
    const res = await attempt(() => (w.slot === 'cape' ? api.plus.setCape(w.id) : api.plus.setCosmetic(w.slot, w.id)));
    if (res) HS.toast('ok', w.slot === 'pet' ? 'Zwierzak jest przy Tobie.' : 'Założone – zobaczysz to na stronie Skórka i w grze.');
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

  /** The big preview of a thing: on the player's own skin where it is worn, the picture itself otherwise. */
  function stageOf(e) {
    const box = h(`div.shop-stage.k-${e.kind === 'exclusive' ? (e.type === 'cosmetic' ? e.slot : e.type) : e.kind}`, h('span.shop-stage-glow', { 'aria-hidden': 'true' }), pic(e, 132));
    const w = wearOf(e);
    const capeSrc = e.kind === 'cape' ? `assets/capes/${e.id}.png` : e.kind === 'exclusive' && e.type === 'cape' ? e.image : e.kind === 'exclusive' && e.slot === 'cape' ? `assets/capes/${e.ref}.png` : null;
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
    if (kind === 'emote' && DUO_EMOTES.has(e.kind === 'exclusive' ? e.emote : e.id)) return 'Gracie ją we dwoje: w grze przytrzymaj H, stań przy graczu z Hammer Client, spójrz na niego i wybierz ją na stronie „W duecie” – on przyjmuje klawiszem U.';
    if (kind === 'emote') return 'Odpalasz ją w grze klawiszem H (koło emotek). Widzą ją gracze, którzy też mają Hammer Client.';
    if (kind === 'sky') return 'Wybierasz je w grze: Hammer Client → Świat → Niebo. Widzisz je tylko Ty – potrzebny jest Hammer Client 2.9 albo nowszy.';
    if (kind === 'skin') return 'Skórka trafia na Twoje konto Microsoft i do „Twoich skórek” – widzą ją wszyscy gracze.';
    if (kind === 'pet') return 'Chodzi albo lata przy Tobie w grze. Widzisz go Ty i gracze, którzy też mają Hammer Client.';
    if (kind === 'trail') return 'Ciągnie się za Tobą, kiedy idziesz. Widzisz ją Ty (w widoku F5) i gracze, którzy też mają Hammer Client.';
    if (kind === 'sword') return 'Tak wygląda każdy miecz w Twojej ręce – drewniany, żelazny, diamentowy… Na pasku i w ekwipunku zostaje zwykły. Widzisz to Ty i gracze, którzy też mają Hammer Client 2.9 albo nowszy.';
    if (kind === 'pickaxe') return 'Tak wygląda każdy kilof w Twojej ręce – drewniany, żelazny, diamentowy… Na pasku i w ekwipunku zostaje zwykły. Widzisz to Ty i gracze, którzy też mają Hammer Client 2.9 albo nowszy.';
    if (kind === 'bow') return 'Tak wygląda łuk w Twojej ręce – także naciągnięty. Na pasku i w ekwipunku zostaje zwykły. Widzisz to Ty i gracze, którzy też mają Hammer Client 2.9 albo nowszy.';
    return 'Rysuje to Hammer Client – widzisz to Ty i gracze, którzy też mają Hammer Client.';
  }

  /** „Kup młotki”: straight to the packs. */
  function openPacks() {
    tab = 'hammers';
    HS.go('shop');
  }

  /**
   * The window of one thing: a preview, what it is, the price against the wallet and „Kup”. onDone(): after a
   * purchase or after it was put on – the tab that opened the window draws itself again.
   */
  function itemDialog(key, { onDone = () => {} } = {}) {
    let e = entryOf(key);
    if (!e) return HS.toast('warning', 'Tej rzeczy nie ma już w Sklepie – odśwież Sklep.');
    const body = h('div.shop-buy');
    const foot = h('div.shop-buy-foot');
    const m = HS.modal({ title: nameText(e), icon: KINDS[e.kind][2], body, foot, wide: true });
    const draw = (bought = null) => {
      e = entryOf(key) ?? e;
      const st = current();
      const have = st?.hammers ?? 0;
      const short = Math.max(0, e.price - have);
      const inPlus = e.plus && st?.plus && !e.owned;
      const chips = [
        HS.chip(kindLabel(e), 'accent', KINDS[e.kind][2]),
        HS.chip('Na zawsze', null, 'check'),
        e.deal ? HS.chip('Okazja dnia', 'gold', 'percent') : null,
        e.og ? HS.chip(e.total ? `Edycja OG · ${e.total} szt.` : 'Edycja OG', 'gold', 'gem') : null,
        e.left != null && !e.owned ? HS.chip(e.left ? `Zostało ${e.left}` : 'Wyprzedane', e.left ? 'warn' : 'err', 'clock') : null,
      ];
      const price = e.owned
        ? h('div.shop-buy-own', icon('check-circle'), h('div', h('b', bought ? 'Kupione!' : 'Masz to'), h('small', bought ? 'Jest Twoje na zawsze – także bez Hammer+.' : 'Jest Twoje na zawsze – także bez Hammer+.')))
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
          e.kind === 'exclusive' && e.description ? HS.raw(h('p.shop-buy-desc', e.description)) : null,
          h('p.hint', aboutOf(e)),
          price,
          e.locked && !e.owned ? HS.raw(h('p.cloud-note', icon('info'), e.locked)) : null,
          inPlus ? h('p.shop-buy-note', icon('crown'), h('span', 'Masz to teraz w Hammer+. Kupując, zatrzymasz tę rzecz na zawsze – także gdy Hammer+ się skończy.')) : null,
          st?.plus && !e.plus && !e.owned && e.plusOff ? h('p.shop-buy-note', icon('crown'), h('span', 'Tego nie ma w zestawie Hammer+, ale z Hammer+ płacisz mniej.')) : null,
          e.plus && !st?.plus && !e.owned ? h('button.shop-buy-plus', { type: 'button', onclick: () => (m.close(), HS.go('plus')) }, icon('crown'), h('span', 'Albo Hammer+ – to jest w jego zestawie'), icon('chevron-right')) : null,
          !e.plus && !st?.plus && !e.owned && e.plusPrice ? h('button.shop-buy-plus', { type: 'button', onclick: () => (m.close(), HS.go('plus')) }, icon('crown'), h('span', 'Z Hammer+ kupisz to taniej'), icon('chevron-right')) : null,
        ),
      );
      const buy = h('button.btn.primary', { type: 'button', disabled: Boolean(e.locked) }, h('span', 'Kup za'), coins(e.price));
      buy.onclick = () =>
        HS.busy(buy, async () => {
          const res = await attempt(() => api.hammers.buy(key));
          if (!res) return;
          HS.sound?.play?.('success');
          draw(true);
          onDone();
        });
      const put = h('button.btn.primary', { type: 'button' }, icon('check'), e.kind === 'pet' || e.slot === 'pet' ? 'Przywołaj' : 'Załóż teraz');
      put.onclick = () =>
        HS.busy(put, async () => {
          if (await wear(e)) {
            m.close();
            onDone();
          }
        });
      const wearable = Boolean(wearOf(e)) || (e.kind === 'exclusive' && (e.type === 'cape' || e.type === 'skin'));
      clear(
        foot,
        h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, e.owned ? 'Zamknij' : 'Anuluj'),
        e.owned ? (wearable ? put : null) : short ? h('button.btn.primary', { type: 'button', onclick: () => (m.close(), openPacks()) }, coin(), h('span', 'Kup młotki')) : buy,
      );
    };
    loadLists().then(() => {
      if (!m.box.isConnected) return;
      m.box.querySelector('.modal-head h2').textContent = nameText(e); // (opened from another tab: the launcher's own name once the lists are there)
      draw();
    });
    draw();
    return m;
  }

  /* ── a pack paid in the browser: the window that waits for Stripe ── */
  function payDialog(pack, onPaid) {
    const before = current()?.hammers ?? 0;
    let closed = false;
    let timer = null;
    const note = h('p.shop-pay-note', 'Czekamy na potwierdzenie płatności…');
    const check = h('button.btn', { type: 'button' }, icon('refresh'), 'Sprawdź teraz');
    const m = HS.modal({
      title: 'Dokończ płatność w przeglądarce',
      icon: 'card',
      body: h(
        'div.shop-pay',
        h('div.shop-pay-coin', coin('.xl'), h('span.spinner')),
        h('div', h('b', h('span', 'Paczka:'), ' ', fmt.count(pack.hammers, 'młotek', 'młotki', 'młotków')), h('p.muted', 'Otworzyliśmy stronę płatności Stripe w Twojej przeglądarce. Gdy zapłacisz, młotki pojawią się tutaj same – nie zamykaj launchera.'), note),
      ),
      foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Zamknij'), check],
      onClose: () => {
        closed = true;
        clearTimeout(timer);
      },
    });
    const look = async (byHand) => {
      const st = await load({ check: true }).catch(() => null);
      if (closed) return;
      if (st && st.hammers > before) {
        m.close();
        HS.sound?.play?.('success');
        HS.toast('ok', 'Młotki są już na Twoim koncie. Dziękujemy!', 7000);
        onPaid();
        return;
      }
      if (byHand) note.textContent = 'Płatność jeszcze do nas nie dotarła. Zaraz sprawdzimy ponownie.';
      timer = setTimeout(look, 5000);
    };
    check.onclick = () => (clearTimeout(timer), HS.busy(check, () => look(true)));
    timer = setTimeout(look, 6000);
    return m;
  }

  /* ── the page ── */
  let tab = 'featured';
  let missingOnly = false;
  /** The creator / promo code typed on „Młotki”: { code, label, creator, packs [{ id, price, total, text, percent? }], account }. */
  let promo = null;
  /**
   * What the code takes off, for the pill beside it: „−10%” when every pack gets the same, the range „−5% do −15%”
   * when packs have percents of their own; without percents (a fixed amount, an older website) the website's label.
   */
  function promoOff(p) {
    const all = p.packs.map((x) => x.percent);
    if (!all.every(Boolean)) return p.label ? HS.raw(h('span.shop-code-off', p.label)) : null;
    const [low, high] = [Math.min(...all), Math.max(...all)];
    return low === high ? HS.raw(h('span.shop-code-off', `−${low}%`)) : h('span.shop-code-off', `−${low}% do −${high}%`);
  }

  function render(root) {
    const body = h('div');
    let alive = true;
    let failed = null;
    let ticking = null;

    const needLogin = () => h('div.card', HS.empty('store', 'Zaloguj się, żeby wejść do Sklepu', 'Młotki i zakupy są przypisane do Twojego konta Minecraft – po zalogowaniu masz je na każdym komputerze.', h('button.btn.primary', { onclick: () => HS.login() }, icon('user-plus'), 'Zaloguj się kontem Microsoft')));

    /* one thing in the grid */
    function tile(e) {
      const st = current();
      const inPlus = e.plus && st.plus && !e.owned;
      const badges = [
        e.deal ? h('span.shop-badge.deal', `−${st.deal?.percent ?? 0}%`) : null,
        // in the set: free while Hammer+ runs („Hammer+” on the picture, with or without it)
        e.plus && !e.owned ? h('span.shop-badge.plus', { title: st.plus ? 'Masz to teraz w Hammer+' : 'W zestawie Hammer+' }, icon('crown'), 'Hammer+') : null,
        e.og ? h('span.shop-badge.og', icon('gem'), 'OG') : null,
        e.moving || (cosInfo(e.kind, e.id)?.frames ?? 1) > 1 ? h('span.shop-badge.move', 'Ruchoma') : null,
        e.left != null && !e.owned && e.left <= 20 ? h('span.shop-badge.left', e.left ? `Zostało ${e.left}` : 'Wyprzedane') : null,
      ];
      const foot = e.owned
        ? HS.chip('Masz', 'ok', 'check')
        : h('span.shop-price', e.was ? h('s', fmt.num(e.was)) : null, coins(e.price), inPlus ? h('span.shop-inplus', { title: 'Masz to teraz w Hammer+' }, icon('crown')) : null);
      // without Hammer+: what a thing outside the set would cost with it („175 🔨 z Hammer+”) – one in the set comes with it
      const withPlus = !e.owned && !st.plus && !e.plus && e.plusPrice ? h('span.shop-plusprice', { title: 'Tyle zapłacisz z aktywnym Hammer+' }, coins(e.plusPrice), h('span', 'z Hammer+')) : null;
      return h(
        `button.shop-item.k-${e.kind === 'exclusive' ? (e.type === 'cosmetic' ? e.slot : e.type) : e.kind}${e.owned ? '.owned' : ''}${e.deal ? '.deal' : ''}${e.kind === 'exclusive' ? '.excl' : ''}`,
        { type: 'button', 'data-key': e.key, title: e.owned ? 'Masz to – kliknij, żeby zobaczyć' : 'Kliknij, żeby zobaczyć i kupić', onclick: () => itemDialog(e.key, { onDone: draw }) },
        h('div.shop-item-pic', h('span.shop-item-glow', { 'aria-hidden': 'true' }), pic(e), h('div.shop-badges', badges)),
        nameEl(e, 'b.ellipsis'),
        h('small', kindLabel(e)),
        foot,
        withPlus,
      );
    }

    /* „Okazja dnia” */
    function dealCard() {
      const st = current();
      const e = st.deal && st.catalogue.find((x) => x.key === st.deal.key);
      if (!e) return null;
      return h(
        `button.shop-deal${e.owned ? '.owned' : ''}`,
        { type: 'button', 'data-key': e.key, onclick: () => itemDialog(e.key, { onDone: draw }) },
        h('span.shop-deal-rays', { 'aria-hidden': 'true' }),
        h('div.shop-deal-pic', pic(e, 118)),
        h(
          'div.shop-deal-txt',
          h('span.shop-eyebrow', icon('percent'), h('span', 'Okazja dnia'), h('em', `−${st.deal.percent}%`)),
          nameEl(e, 'b'),
          h('small', kindLabel(e)),
          e.owned ? HS.chip('Masz', 'ok', 'check') : h('span.shop-price.big', h('s', fmt.num(e.was)), coins(e.price, '.big')),
          h('span.shop-deal-left', icon('clock'), h('span', 'Jeszcze'), h('b', { 'data-left': 'deal' }, left(st.deal.endsIn))),
          e.owned ? null : h('span.shop-deal-go', h('span', 'Zobacz okazję'), icon('chevron-right')),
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

    /* the top of the page: the deal as a showcase, the daily młotki and Hammer+ beside it */
    function hero() {
      const cards = [dealCard(), dailyCard(), plusCard()].filter(Boolean);
      return cards.length ? h(`div.shop-hero${cards.length === 3 ? '.three' : ''}`, cards) : null;
    }

    /* „Polecane”: the shop-only things, the day's deal and a couple of each kind the player does not have yet */
    function featured() {
      const st = current();
      const out = st.catalogue.filter((e) => e.kind === 'exclusive' && !e.owned);
      const deal = st.deal && st.catalogue.find((e) => e.key === st.deal.key);
      if (deal && !deal.owned) out.push(deal);
      for (const kind of ['pet', 'wings', 'cape', 'items', 'hat', 'halo', 'trail', 'emote', 'sky']) out.push(...st.catalogue.filter((e) => shelfOf(e.kind) === kind && !e.owned && !out.includes(e)).sort((a, b) => Number(Boolean(b.moving)) - Number(Boolean(a.moving))).slice(0, 2));
      return out.slice(0, 18);
    }

    /* „Młotki”: the packs and the wallet's history */
    /* The field for a creator / promo code: the website says what it does, the packs show their new price. */
    function codeBox() {
      const st = current();
      if (promo && promo.account !== st.account.id) promo = null;
      if (promo) {
        const off = h('button.btn.small.ghost', { type: 'button', onclick: () => ((promo = null), draw()) }, icon('close'), 'Usuń kod');
        return h(
          'div.shop-code.on',
          h('span.shop-code-ico', icon('check')),
          h(
            'div.grow',
            h('b', h('span', 'Kod działa:'), ' ', HS.raw(h('span.shop-code-name', promo.code)), promoOff(promo)),
            promo.creator ? h('small', h('span', 'Wspierasz twórcę:'), ' ', HS.raw(h('b', promo.creator))) : h('small', 'Niższą cenę widzisz na paczkach powyżej.'),
          ),
          off,
        );
      }
      const input = h('input.input.code-input', { maxLength: 24, placeholder: 'np. STREAM10', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Kod twórcy albo promocyjny' });
      input.addEventListener('input', () => {
        const at = input.selectionStart;
        input.value = input.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        input.setSelectionRange(at, at);
        said.hidden = true;
      });
      const go = h('button.btn', { type: 'submit' }, icon('check'), 'Zastosuj');
      const said = h('p.shop-code-error', { hidden: true, role: 'alert' });
      const form = h('form.shop-code-form', input, go);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!input.value.trim()) return input.focus();
        HS.busy(go, async () => {
          try {
            const res = await api.hammers.promo(input.value);
            promo = { ...res, account: st.account.id };
            HS.sound?.play?.('success');
            draw();
          } catch (err) {
            // the website's own sentence, under the field – the player reads it where they typed
            said.textContent = err?.message ?? String(err);
            said.hidden = false;
            input.focus();
          }
        });
      });
      return h('div.shop-code', h('span.shop-code-ico', icon('tag')), h('div.grow', h('b', 'Masz kod twórcy albo promocyjny?'), h('small', 'Wpisz go, a paczki pokażą niższą cenę.'), form, said));
    }

    /* „Młotki”: the packs and the wallet's history */
    function hammersTab() {
      const st = current();
      if (promo && promo.account !== st.account.id) promo = null;
      const best = st.packs.reduce((a, p) => (p.bonus > (a?.bonus ?? 0) ? p : a), null);
      const packs = st.packs.map((p, i) => {
        const cut = promo?.packs.find((x) => x.id === p.id && x.price === p.price) ?? null;
        const buy = h('button.btn.primary', { type: 'button', disabled: !st.payments }, icon('card'), 'Kup');
        buy.onclick = () =>
          HS.busy(buy, async () => {
            const res = await attempt(() => api.hammers.checkout(p.id, cut ? promo.code : ''));
            if (res)
              payDialog(p, () => {
                promo = null; // a code is usually for one purchase – the next one asks again
                draw();
              });
          });
        return h(
          `div.shop-pack${p === best ? '.best' : ''}${i === 1 && st.packs.length === 3 ? '.mid' : ''}${cut ? '.cut' : ''}`,
          { 'data-pack': p.id },
          p === best ? h('span.shop-pack-flag', 'Najlepsza cena') : i === 1 && st.packs.length === 3 ? h('span.shop-pack-flag.mid', 'Najczęściej wybierana') : null,
          h('div.shop-pack-coins', { 'data-size': String(Math.min(3, i + 1)) }, coin('.xl'), coin('.xl'), coin('.xl')),
          h('b.shop-pack-amount', fmt.num(p.hammers)),
          h('span.shop-pack-unit', fmt.plural(p.hammers, 'młotek', 'młotki', 'młotków')),
          p.bonus ? h('span.shop-pack-bonus', h('b', `+${p.bonus}%`), ' ', h('span', 'młotków gratis')) : h('span.shop-pack-bonus.none', 'Na start'),
          cut ? HS.raw(h('span.shop-pack-price', h('s', p.text), ' ', h('b', cut.text))) : HS.raw(h('span.shop-pack-price', p.text)),
          // with the code: the pack's own percent and the code (a narrow card has no room for more words); a fixed amount has no percent
          !promo ? null : !cut ? h('span.shop-pack-code.none', 'Kod tu nie działa') : cut.percent ? h('span.shop-pack-code', HS.raw(h('b.shop-pack-off', `−${cut.percent}%`)), HS.raw(h('b', promo.code))) : h('span.shop-pack-code', h('span', 'z kodem'), ' ', HS.raw(h('b', promo.code))),
          buy,
        );
      });
      const WHY = { pack: ['card', 'Paczka młotków'], daily: ['gift', 'Codzienne młotki z Hammer+'], buy: ['bag', null], gift: ['gift', null], taken: ['undo', null], creator: ['star', 'Nagroda za Twój kod twórcy'] };
      const row = (l) => {
        const e = l.key ? st.catalogue.find((x) => x.key === l.key) : null;
        const label = WHY[l.why]?.[1];
        // „Kod twórcy STREAM10” → the code goes on the small line, before the time (a long code never pushes the amount away)
        const code = l.why === 'creator' ? /([A-Z0-9_-]{4,24})$/.exec(l.text)?.[1] : null;
        const when = l.at ? fmt.ago(l.at) : '';
        return h(
          `div.shop-hist-row${l.d > 0 ? '.in' : '.out'}`,
          h('span.shop-hist-ico', icon(WHY[l.why]?.[0] ?? 'receipt')),
          h('div.grow', e ? nameEl(e, 'b.ellipsis') : label ? h('b.ellipsis', label) : HS.raw(h('b.ellipsis', l.text)), code ? h('small.ellipsis', HS.raw(h('span.shop-hist-code', code)), when ? h('span.shop-hist-when', when) : null) : h('small', when)),
          h('span.shop-hist-amt', l.d > 0 ? '+' : '−', coins(Math.abs(l.d))),
        );
      };
      return h(
        'div.shop-hammers',
        h(
          'section.card.shop-packs-card',
          h('div.card-head', icon('coins'), h('h2.grow', 'Kup młotki'), h('span.dim.shop-packs-who', h('span', 'Trafią na konto'), ' ', HS.raw(h('b', st.account.name)))),
          st.packs.length ? h('div.shop-packs', packs) : h('p.muted', 'Paczki młotków są teraz niedostępne.'),
          st.payments ? null : h('p.cloud-note', icon('info'), 'Płatności są teraz wyłączone – spróbuj później.'),
          st.packs.length && st.payments ? codeBox() : null,
          h(
            'ul.shop-facts',
            h('li', icon('card'), h('span', 'Płacisz kartą, Apple Pay albo Google Pay na stronie Stripe – otworzy się w przeglądarce.')),
            h('li', icon('bolt'), h('span', 'Młotki są na koncie po kilku sekundach i zostają na zawsze. Masz je na każdym komputerze.')),
            h('li', icon('shield'), h('span', 'To jednorazowy zakup – nic nie odnawia się samo. Za młotki kupujesz tylko wygląd, nigdy przewagę w grze.')),
          ),
          h('button.link-btn', { type: 'button', onclick: () => HS.open(`${state.info?.config?.website ?? 'https://hammerclient.com'}/regulamin#mlotki`) }, 'Zasady młotków i Sklepu', icon('external')),
        ),
        h(
          'section.card.shop-hist-card',
          h('div.card-head', icon('receipt'), h('h2.grow', 'Historia portfela'), coins(st.hammers)),
          st.history.length ? h('div.shop-hist', st.history.map(row)) : h('p.muted', 'Tu zobaczysz każdy zakup, paczkę i odebrane młotki.'),
        ),
      );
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
      const kinds = ORDER.filter((k) => st.catalogue.some((e) => shelfOf(e.kind) === k));
      const tabs = [['featured', 'Polecane', 'star'], ...kinds.map((k) => [k, KINDS[k][1], KINDS[k][2]]), ['hammers', 'Młotki', 'coins']];
      if (!tabs.some((t) => t[0] === tab)) tab = 'featured';
      const list = tab === 'hammers' ? [] : (tab === 'featured' ? featured() : st.catalogue.filter((e) => shelfOf(e.kind) === tab)).filter((e) => !missingOnly || !e.owned || tab === 'featured');
      const owned = st.catalogue.filter((e) => e.owned).length;
      const filter = h('label.shop-filter', HS.toggle(missingOnly, (v) => ((missingOnly = v), draw())), h('span', 'Ukryj kupione'));
      clear(
        body,
        hero(),
        h(
          'div.shop-bar',
          h(
            'div.shop-tabs',
            { role: 'tablist' },
            tabs.map(([id, label, ic]) => {
              const count = id === 'featured' || id === 'hammers' ? null : st.catalogue.filter((e) => shelfOf(e.kind) === id).length;
              return h(`button.shop-tab${tab === id ? '.on' : ''}${id === 'hammers' ? '.coins' : ''}`, { type: 'button', role: 'tab', 'aria-selected': String(tab === id), 'data-tab': id, onclick: () => ((tab = id), draw()) }, id === 'hammers' ? coin() : id === 'items' ? itemMark() : icon(ic), h('span', label), count ? h('i', String(count)) : null);
            }),
          ),
          tab === 'hammers' || tab === 'featured' ? null : filter,
        ),
        tab === 'hammers'
          ? hammersTab()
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
      draw();
    }

    const walletBtn = h('button.shop-wallet', { type: 'button', title: 'Twoje młotki – kliknij, żeby zobaczyć historię i paczki', onclick: () => ((tab = 'hammers'), draw()) });
    const drawWallet = () => {
      const st = current();
      walletBtn.hidden = !st;
      if (st) clear(walletBtn, coin('.lg'), h('div', h('b', fmt.num(st.hammers)), h('small', fmt.plural(st.hammers, 'młotek', 'młotki', 'młotków'))), h('span.shop-wallet-add', icon('plus')));
    };
    clear(
      root,
      h(
        'div.page.shop-page',
        h(
          'div.page-head',
          h('div', h('h1', HS.pageMark('store'), 'Sklep'), h('p', 'Wygląd dla Twojej postaci – kupujesz za młotki, po jednej rzeczy i na zawsze.')),
          h('div.actions', walletBtn, h('button.btn.icon', { title: 'Odśwież', 'aria-label': 'Odśwież Sklep', onclick: () => reload(true) }, icon('refresh'))),
        ),
        body,
      ),
    );
    drawWallet();
    reload();

    const offs = [
      bus.on('hammers', () => (drawWallet(), draw())),
      bus.on('accounts', () => (drawWallet(), draw())), // (app.js asks the website for the new account's wallet)
    ];
    return () => {
      alive = false;
      clearInterval(ticking);
      offs.forEach((off) => off());
    };
  }

  HS.views.shop = { title: 'Sklep', icon: 'store', render };
  HS.shopUi = { coin, coins, load, current, entryOf, itemDialog, openPacks, drawPill, nameText, kindLabel, EMOTES, SKIES, ITEM_KINDS, itemSkinPic, itemMark, DUO_EMOTES, duoMark };
})();
