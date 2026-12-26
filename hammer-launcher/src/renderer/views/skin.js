'use strict';
/* Skórka – the player's wardrobe. On the left the figure with everything it wears and „Na sobie” (one row per place –
   a click opens where it is changed); on the right one thing at a time, in tabs:
     Skórki   – the library of skins used before and Zestawy (Hammer+: a skin + model + cape under one name),
     Peleryny – one grid: the account's Mojang capes, the Hammer capes (two for everybody, Hammer+'s set with Hammer+,
                the rest – the moving ones too – bought), the designer, one's own cape (Hammer+) and the on/off switch,
     Dodatki  – what Hammer Client draws on the player, in three groups – Ubrania (a shirt, trousers, shoes), Dodatki
                (a hat, a thing on the face and on the back, wings, a pet) and Poświata (a halo, an aura, a trail): one place at a time,
     Przedmioty – how the sword, the pickaxe, the bow, the shield, the axe and the trident look in the hand: one at a time too,
     Styl     – what others notice first (Hammer Client 3.0.3): the title over the nickname (some are earned, not
                bought), the entrance to a server, and the graffiti one has (picked in the game),
     Efekty   – what one sees on one's own screen: kill and hit effects, the sword trail … (views/effects.js),
     Emotki   – the emotes of the wheel in the game (a few free, Hammer+'s set with Hammer+, the rest bought),
     Mam kod  – Przedmioty na kod: what the owner hands out with a code (codeitems.js), worn without Hammer+.
   An active Hammer+ gives only its set (the website's switches „W Hammer+” – `inPlus` / `plusSet` from the main
   process, plusset.js). A thing the player does not have is dark with a lock and its price in młotki: a click opens
   the Sklep's window for it (views/shop.js) – bought, it is the player's for good; without the Sklep it leads to
   Hammer+. */

(() => {
  const { api, h, clear, icon, fmt, bus, state, attempt } = HS;

  const MODELS = [
    { value: 'classic', label: 'Klasyczny', hint: 'szerokie ręce (Steve)' },
    { value: 'slim', label: 'Smukły', hint: 'wąskie ręce (Alex)' },
  ];
  const modelName = (v) => (v === 'slim' ? 'Smukły (wąskie ręce)' : 'Klasyczny (szerokie ręce)');
  /** On-screen pixels the two skin pictures share in a .skin-stage.wide (styles.css: the 372 px column of .skin-page). */
  const STAGE_FIT = 312;
  /** The wardrobe's tabs: [id, label, icon]. */
  const TABS = [['skins', 'Skórki', 'shirt'], ['capes', 'Peleryny', 'crown'], ['extras', 'Dodatki', 'sparkles'], ['items', 'Przedmioty', 'hammer'], ['styles', 'Styl', 'medal'], ['effects', 'Efekty', 'fire'], ['emotes', 'Emotki', 'smile'], ['codes', 'Mam kod', 'key']];
  /** Dodatki, one place on the figure each: [slot, title, „without” label, icon, group]. */
  const SLOTS = [
    ['shirt', 'Koszulka', 'Bez koszulki', 'shirt', 'clothes'], ['pants', 'Spodnie', 'Bez spodni', 'walk', 'clothes'], ['shoes', 'Buty', 'Bez butów', 'run', 'clothes'],
    ['hands', 'Na dłonie', 'Nic na dłoniach', 'hand', 'clothes'],
    ['hat', 'Czapka', 'Bez czapki', 'hat-wizard', 'extras'], ['face', 'Na twarz', 'Nic na twarzy', 'eye', 'extras'], ['neck', 'Na szyję', 'Nic na szyi', 'medal', 'extras'], ['back', 'Na plecy', 'Nic na plecach', 'bag', 'extras'],
    ['wings', 'Skrzydła', 'Bez skrzydeł', 'feather', 'extras'], ['pet', 'Zwierzak', 'Bez zwierzaka', 'paw', 'extras'],
    ['halo', 'Aureola', 'Bez aureoli', 'ring', 'effects'], ['aura', 'Aura', 'Bez aury', 'sun', 'effects'], ['trail', 'Smuga', 'Bez smugi', 'wind', 'effects'],
  ];
  /** What the titles to earn ask for – the website's own words (hammershop-bot/src/web/titles.js), for a launcher that did not reach it yet. */
  const HOW_TITLE = {
    title_og: 'Zaloguj się w Hammer Launcherze przed 2027 rokiem', title_regular: 'Zagraj 10 godzin z Hammer Launcherem', title_veteran: 'Zagraj 100 godzin z Hammer Launcherem', title_nolife: 'Zagraj 500 godzin z Hammer Launcherem',
    title_recruiter: 'Zaproś 5 znajomych – liczy się znajomy, który zagra', title_photographer: 'Miej 3 zrzuty ekranu w galerii na stronie', title_champion: 'Wygraj konkurs na zrzut ekranu', title_creator: 'Miej własny kod twórcy',
  };
  /** The groups the places are sorted into: [id, title, icon, what is in it]. */
  const GROUPS = [
    ['clothes', 'Ubrania', 'shirt', 'Koszulki i bluzy, spodnie, buty, rękawiczki'],
    ['extras', 'Dodatki', 'hat-wizard', 'Czapki, okulary i maski, szaliki i łańcuchy, plecaki, skrzydła, zwierzaki'],
    ['effects', 'Poświata', 'sparkles', 'Aureole, aury i smugi'],
  ];
  const groupOf = (id) => SLOTS.find(([s]) => s === id)?.[4] ?? 'clothes';
  /** The order things are painted on the skin preview: clothes lie on the skin, the rest goes over them. */
  const PAINT_ORDER = ['pants', 'shoes', 'shirt', 'hands', 'neck', 'aura', 'trail', 'back', 'wings', 'face', 'hat', 'halo', 'pet'];
  /** The places whose tile shows the thing from behind (it is worn on the back), and the wardrobe's places (their pictures are cut to the figure). */
  const BACK_PICS = ['wings', 'back'];
  const WORN_PICS = ['shirt', 'pants', 'shoes', 'hands', 'neck', 'face', 'back', 'aura'];
  /** The three emotes everybody has: [name, icon] (the Hammer+ ones are in views/shop.js). */
  const FREE_EMOTES = { nod: ['Tak', 'check'], headshake: ['Nie', 'close'], shrug: ['Nie wiem', 'meh'], highfive: ['Piątka', 'hand'] };
  /** The open tab and the open place of Dodatki – kept while the launcher runs, so coming back lands where one left. */
  let tab = 'skins';
  let slot = 'shirt';
  /** Przedmioty, one item in the hand each: [slot, title, „plain” label, what the skin covers]; and the open one. */
  const ITEM_SLOTS = [
    ['sword', 'Miecz', 'Zwykły miecz', 'Działa na każdy miecz: drewniany, kamienny, żelazny, złoty, diamentowy i netherytowy.'],
    ['pickaxe', 'Kilof', 'Zwykły kilof', 'Działa na każdy kilof: drewniany, kamienny, żelazny, złoty, diamentowy i netherytowy.'],
    ['bow', 'Łuk', 'Zwykły łuk', 'Łuk wygląda tak również wtedy, gdy go naciągasz.'],
    ['shield', 'Tarcza', 'Zwykła tarcza', 'Tarcza wygląda tak również wtedy, gdy się zasłaniasz. Tarcza z własnym wzorem z krosna zostaje bez zmian.'],
    ['axe', 'Siekiera', 'Zwykła siekiera', 'Działa na każdą siekierę: drewnianą, kamienną, żelazną, złotą, diamentową i netherytową.'],
    ['trident', 'Trójząb', 'Zwykły trójząb', 'Trójząb wygląda tak w Twojej ręce – także przed rzutem.'],
  ];
  let itemSlot = 'sword';
  /** Styl: [place, title, „without” label, icon, what it does]. Graffiti is picked in the game – here one sees what one has. */
  const STYLE_SLOTS = [
    ['title', 'Tytuł', 'Bez tytułu', 'medal', 'Tytuł stoi nad Twoim nickiem. U siebie zobaczysz go w widoku F5.'],
    ['entrance', 'Wejście', 'Zwykłe wejście', 'bolt', 'Efekt odpala się tam, gdzie stoisz, sekundę po wejściu na serwer.'],
    ['spray', 'Graffiti', '', 'brush', 'W grze spójrz na ścianę albo pod siebie i wciśnij V albo otwórz koło emotek (H) i wejdź na stronę „Graffiti”.'],
  ];
  let styleSlot = 'title';

  /** Loads a picture and says whether it can be a skin: 64×64, or 64×32 in the old format. */
  function loadSkin(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        if (img.naturalWidth !== 64 || (img.naturalHeight !== 64 && img.naturalHeight !== 32)) reject(new Error(`Skórka musi mieć 64×64 pikseli (albo 64×32 w starym formacie) – ten obrazek ma ${img.naturalWidth}×${img.naturalHeight}.`));
        else resolve(img);
      };
      img.onerror = () => reject(new Error('To nie jest plik PNG. Skórka musi być obrazkiem PNG 64×64 pikseli.'));
      img.src = dataUrl;
    });
  }

  const readFile = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Nie udało się odczytać pliku.'));
      reader.readAsDataURL(file);
    });

  /** The window before a skin goes to the account: a preview, a name for the library and the arm model. */
  async function uploadDialog(picked, onDone) {
    let img;
    try {
      img = await loadSkin(picked.dataUrl);
    } catch (err) {
      return HS.toast('err', err.message, 7000);
    }
    const legacy = img.naturalHeight === 32;
    let model = !legacy && HS.looksSlim(img) ? 'slim' : 'classic';
    const name = h('input.input', { value: picked.name ?? '', maxLength: 40, placeholder: 'np. Rycerz w zbroi' });
    const stage = h('div.skin-stage.sm');
    const drawStage = () => clear(stage, HS.skinView(picked.dataUrl, { slim: model === 'slim', height: 204 }), HS.skinView(picked.dataUrl, { slim: model === 'slim', back: true, height: 204 }));
    drawStage();
    const save = h('button.btn.primary', { type: 'button' }, icon('check'), 'Ustaw skórkę');
    const m = HS.modal({
      title: 'Nowa skórka',
      icon: 'shirt',
      body: h(
        'div.skin-upload',
        stage,
        h(
          'div.form',
          HS.field('Nazwa w bibliotece', name, 'Pod tą nazwą znajdziesz skórkę w „Twoich skórkach”.'),
          h(
            'div.field',
            h('span', 'Model postaci'),
            legacy ? h('div.hint', 'To skórka w starym formacie 64×32 – zawsze ma szerokie ręce.') : HS.seg(MODELS.map((x) => ({ value: x.value, label: x.label })), model, (v) => ((model = v), drawStage())),
            legacy ? null : h('div.hint', 'Klasyczny ma ręce szerokie na 4 piksele (Steve), smukły na 3 (Alex). Wybierz ten, na którym rękawy wyglądają dobrze.'),
          ),
          h('p.hint', 'Skórkę zobaczą wszyscy gracze. Na serwerze pojawi się po ponownym wejściu.'),
        ),
      ),
      foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj'), save],
    });
    save.onclick = () =>
      HS.busy(save, async () => {
        const res = await attempt(() => api.skins.upload({ png: picked.dataUrl, variant: model, name: name.value }), 'Gotowe – masz nową skórkę!');
        if (!res) return;
        m.close();
        onDone(res);
      });
    return undefined;
  }

  /** The window for a new outfit: a name, a skin of the library, the arm model and a cape of the account. */
  function outfitDialog(data, onDone) {
    const worn = data.library.find((s) => s.active) ?? data.library[0];
    let skin = worn;
    let model = data.skin?.libraryId === worn.id ? data.skin.variant : worn.variant;
    const name = h('input.input', { maxLength: 40, placeholder: 'np. Na PvP' });
    const stage = h('div.skin-stage.sm');
    const drawStage = () => clear(stage, HS.skinView(skin.dataUrl, { slim: model === 'slim', height: 170 }), HS.skinView(skin.dataUrl, { slim: model === 'slim', back: true, height: 170 }));
    drawStage();
    const modelBox = h('div');
    const drawModel = () => clear(modelBox, HS.seg(MODELS.map((x) => ({ value: x.value, label: x.label })), model, (v) => ((model = v), drawStage())));
    drawModel();
    const skinPick = HS.select(data.library.map((s) => ({ value: s.id, label: s.name })), skin.id, (id) => {
      skin = data.library.find((s) => s.id === id);
      model = skin.variant;
      drawModel();
      drawStage();
    });
    const capePick = HS.select([{ value: '', label: 'Bez peleryny' }, ...data.capes.map((c) => ({ value: c.id, label: c.name }))], data.capes.find((c) => c.active)?.id ?? '', () => {});
    const save = h('button.btn.primary', { type: 'button' }, icon('check'), 'Zapisz zestaw');
    const m = HS.modal({
      title: 'Nowy zestaw',
      icon: 'outfit',
      body: h(
        'div.skin-upload',
        stage,
        h(
          'div.form',
          HS.field('Nazwa zestawu', name),
          HS.field('Skórka', skinPick, 'Z Twojej biblioteki skórek.'),
          h('div.field', h('span', 'Model postaci'), modelBox),
          HS.field('Peleryna', capePick, data.capes.length ? 'Jedna z peleryn Twojego konta Minecraft.' : 'To konto nie ma jeszcze peleryn od Mojang.'),
        ),
      ),
      foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj'), save],
    });
    save.onclick = () =>
      HS.busy(save, async () => {
        const cape = data.capes.find((c) => c.id === capePick.value);
        const list = await attempt(() => api.skins.saveOutfit({ name: name.value, skin: skin.id, variant: model, cape: cape?.id ?? null, capeName: cape?.name ?? '' }), 'Zestaw zapisany.');
        if (!list) return;
        m.close();
        onDone(list);
      });
    name.addEventListener('keydown', (e) => e.key === 'Enter' && save.click());
  }

  function render(root) {
    const body = h('div');
    let data = null;
    let shopBtn = null; // the way to the Sklep in the page's head: shows the wallet once the Sklep answered
    let hammer = { capes: [], selected: '', on: true, lastMojang: '', custom: null, design: '', plus: false }; // Peleryny (api.plus.capes)
    let capeNote = null; // why the picked cape is not visible to other players (yet)
    let looks = { items: [], wings: '', halo: '', hat: '', pet: '', trail: '', shirt: '', pants: '', shoes: '', hands: '', neck: '', face: '', back: '', aura: '', title: '', entrance: '', plus: false }; // Dodatki (api.plus.cosmetics): ids, '' = none
    let lookNote = null; // why the cosmetics are not visible to other players (yet)
    let codes = { items: [], unlocked: { capes: [], wings: [], halo: [], hat: [], pet: [], trail: [], emotes: [], skies: [] }, plusSet: null, titles: [] }; // what the account holds: codes and the Sklep (api.codes); plusSet: what Hammer+ gives; titles: the ones to earn
    let run = 0;
    let alive = true;

    /* ── the Sklep behind the locks ── */
    /** The Sklep's entry of a thing the player does not have yet – null when the Sklep is not loaded or does not sell it. */
    const shopEntry = (key) => {
      const e = HS.shopUi.entryOf(key);
      return e && !e.owned ? e : null;
    };
    /** A thing whose limited edition is over or still to come: 'over' | 'waits' – null: it can be got (or was never limited). */
    const closedEdition = (key) => {
      const edition = key ? HS.shopUi.editionOf(key) : null;
      return edition && edition.state !== 'runs' ? edition.state : null;
    };
    /** Under a locked tile: its price in młotki when the Sklep sells it, „Hammer+” otherwise – no price on what nobody can get now. */
    const lockedSub = (key) => {
      const closed = closedEdition(key);
      if (closed) return h(`small.lim-closed.${closed}`, closed === 'over' ? 'Już niedostępna' : 'Wkrótce');
      return shopEntry(key) ? HS.shopUi.coins(shopEntry(key).price, '.tile') : h('small', 'Hammer+');
    };
    /** A click on a locked tile: the Sklep's window for that thing (bought, it stays for good) – or the Hammer+ page. */
    const openLocked = (key) => (shopEntry(key) || closedEdition(key) ? HS.shopUi.itemDialog(key, { onDone: afterShop }) : HS.go('plus'));
    /* „Edycja limitowana” in the wardrobe (js/limited.js): the player's own – a mark and since when; one still to be had – how long */
    /** What the account holds of a limited thing: the item with its edition and `at` (when it was got) – null. */
    const myEdition = (key) => codes.items.find((i) => i.limited && (i.type === 'cosmetic' ? `${i.slot}/${i.ref}` : i.type === 'emote' ? `emote/${i.emote}` : i.cape) === key) ?? null;
    /** The mark on a tile's picture: „Limitowana” on the player's own, „⏳ 2 dni” on one that can still be got. */
    function editionMark(key, locked) {
      if (!key) return null;
      if (!locked) return myEdition(key) ? h('span.lim-mark.own', { title: ownEdition(myEdition(key)) }, icon('clock'), h('span', 'Limitowana')) : null;
      const edition = HS.shopUi.editionOf(key);
      return edition?.state === 'runs' ? HS.limited.mark(edition.until) : null;
    }
    /** „Edycja limitowana – masz ją od 24 grudnia 2026” */
    const ownEdition = (item) => (item.at ? `Edycja limitowana – masz ją od ${fmt.date(item.at)}` : 'Edycja limitowana');
    /** The line under the player's own limited thing: since when it is theirs (instead of „Kupione” / „Z kodu”). */
    const ownSub = (key, sub) => {
      const mine = key ? myEdition(key) : null;
      // (a cape from a picture keeps its number under it: „OG #7 z 50” – the mark's title has the day)
      return mine?.at && !(mine.og && mine.type === 'cape') ? h('small.lim-since', { title: ownEdition(mine) }, `Od ${fmt.day(mine.at)}`) : h('small', sub);
    };
    const editionOfTile = (key, own) => editionTitle(key, !own, null);
    /** The title of a tile: a limited thing says so first. */
    const editionTitle = (key, locked, title) => {
      if (!key) return title;
      if (!locked) return myEdition(key) ? ownEdition(myEdition(key)) : title;
      const edition = HS.shopUi.editionOf(key);
      if (!edition) return title;
      const when = HS.limited.moment(edition.until);
      return edition.state === 'over' ? `Edycja limitowana – była do zdobycia do ${when}` : edition.state === 'waits' ? `Edycja limitowana – do zdobycia od ${HS.limited.moment(edition.from)}` : `Edycja limitowana – do zdobycia do ${when}`;
    };
    /** Something was bought (or put on) in the Sklep's window: what the account holds and wears is read again. */
    async function afterShop() {
      const held = await api.codes.state().catch(() => null);
      if (held) codes = held;
      await reloadLooks();
      if (alive) draw();
    }
    /** Was this thing bought in the Sklep (true) or does it come from a code (false)? */
    const bought = (slotId, id) => codes.items.some((i) => i.shop && i.type === 'cosmetic' && i.slot === slotId && i.ref === id);
    /**
     * Does an active Hammer+ give this thing (its set – the website's switches)? list: the ids of its kind the main
     * process named (inPlus / plusSet) – none named: every one, as before the set.
     */
    const inSet = (list, id) => !Array.isArray(list) || list.includes(id);
    /** Under the tiles while something is still locked: both ways to get it. */
    const unlockBar = () =>
      h(
        'div.wr-unlock',
        h('span.wr-unlock-ico', icon('lock')),
        h('p.grow', HS.shopUi.current() ? 'Rzeczy z kłódką kupisz pojedynczo za młotki – zostają na zawsze. Część z nich daje Hammer+, a resztę kupujesz z nim taniej.' : 'Rzeczy z kłódką kupisz w Sklepie za młotki – część z nich daje Hammer+.'),
        HS.shopUi.current() ? h('button.btn.sm', { type: 'button', onclick: () => HS.go('shop') }, HS.shopUi.coin(), 'Sklep') : null,
        h('button.btn.sm.gold', { type: 'button', onclick: () => HS.go('plus') }, icon('crown'), 'Hammer+'),
      );

    const needLogin = (title, text) =>
      clear(body, h('div.card', HS.empty('shirt', title, text, h('button.btn.primary', { onclick: () => HS.login() }, icon('user-plus'), 'Zaloguj się kontem Microsoft'))));

    /** The new state after a change: redraw, and let the sidebar show the new head. */
    async function show(res) {
      if (!alive) return;
      data = { outfits: [], ...res };
      draw();
      await state.refreshAccounts().catch(() => {});
    }

    async function pick() {
      const picked = await attempt(() => api.skins.pick());
      if (picked) uploadDialog(picked, show);
    }

    function skinCard() {
      const skin = data.skin;
      const src = skin?.dataUrl ?? skin?.url;
      const slim = skin?.variant === 'slim';
      const upload = h('button.btn.primary', { onclick: pick }, icon('upload'), 'Wgraj skórkę');
      const reset = h('button.btn', { disabled: !src, title: src ? 'Zdejmij skórkę z konta' : 'Masz już domyślną skórkę' }, icon('undo'), 'Przywróć domyślną');
      reset.onclick = async () => {
        if (!(await HS.confirmDialog({ title: 'Przywrócić domyślną skórkę?', text: 'Twoja postać dostanie jedną z domyślnych skórek Minecrafta (np. Steve albo Alex). Obecna skórka zostanie w „Twoich skórkach” – wrócisz do niej jednym kliknięciem.', confirm: 'Przywróć domyślną' }))) return;
        HS.busy(reset, async () => {
          const res = await attempt(() => api.skins.reset(), 'Przywrócono domyślną skórkę.');
          if (res) show(res);
        });
      };
      const front = lookFor('front');
      const back = lookFor('back');
      // A pet goes beside the figure (the fox by its foot, a flyer by its shoulder) – left of it from the front, right
      // of it from behind – so both pictures get wider: the figures are drawn a little smaller (in whole skin pixels,
      // still sharp) to keep the pair in the card.
      const cols = [front, back].map(HS.lookRoom).reduce((n, room) => n + 18 + room.left + room.right, 0);
      const wide = cols > 36;
      const unit = wide ? Math.max(4, Math.min(8, Math.floor(STAGE_FIT / cols))) : 8;
      return h(
        'section.card.skin-card',
        h('div.card-head', icon('shirt'), h('h2.grow', 'Twoja skórka'), HS.raw(HS.chip(data.account.name, 'accent', 'user'))),
        src
          ? h(`div.skin-stage${wide ? '.wide' : ''}`, HS.skinView(src, { slim, height: unit * 34, look: front }), HS.skinView(src, { slim, back: true, height: unit * 34, cape: worn()?.src ?? null, capeFrames: worn()?.frames ?? 1, capeFps: worn()?.fps ?? 10, look: back }))
          : h('div.skin-stage.none', icon('user'), h('p', 'Masz domyślną skórkę Minecrafta.')),
        wornTitle(),
        h('div.skin-meta', src ? HS.chip(modelName(skin.variant), null, 'user') : null, h('span.dim', 'przód i tył')),
        wornList(),
        h('div.skin-acts', upload, reset),
        h('p.hint', 'Przeciągnij tutaj plik PNG 64×64 albo kliknij „Wgraj skórkę”. Zmiana trafia na konto Microsoft – widzą ją wszyscy gracze.'),
      );
    }

    /** The title one wears, over one's nickname as the game draws it – nothing without a title. */
    function wornTitle() {
      const t = looks.items.find((c) => c.slot === 'title' && c.id === looks.title);
      return t ? h('button.skin-title', { type: 'button', title: 'Twój tytuł nad nickiem – kliknij, żeby zmienić', onclick: () => ((tab = 'styles'), (styleSlot = 'title'), draw()) }, HS.shopUi.nameTag(t.id, t.name)) : null;
    }

    /**
     * „Na sobie”: one line per group (Ubrania, Dodatki, Poświata) – its name, how many places are taken, what is worn, and
     * one small button per place (lit when something is worn there); a click opens the place where it is changed.
     */
    function wornList() {
      const cape = worn();
      const spot = (key, ico, label, name, open) =>
        h(
          `button.worn-row.mini${name ? '.on' : ''}${(key === 'cape' ? tab === 'capes' : tab === 'extras' && slot === key) ? '.open' : ''}`,
          { type: 'button', 'data-worn': key, title: `${label} · ${name || 'Brak'}`, 'aria-label': `${label} · ${name || 'Brak'}`, onclick: open },
          h('span.worn-ico', icon(ico)),
        );
      const nameOf = (place) => looks.items.find((c) => c.slot === place && c.id === looks[place])?.name ?? '';
      const line = ([id, title]) => {
        const places = SLOTS.filter((x) => x[4] === id);
        // the cape hangs with the Dodatki (it has a tab of its own)
        const spots = [...(id === 'extras' ? [['cape', 'crown', 'Peleryna', cape?.name ?? '', () => ((tab = 'capes'), draw())]] : []), ...places.map(([place, label, , ico]) => [place, ico, label, nameOf(place), () => ((tab = 'extras'), (slot = place), draw())])];
        const names = spots.map((x) => x[3]).filter(Boolean);
        return h(
          `div.worn-line${names.length ? '.on' : ''}`,
          { 'data-group': id },
          h('div.worn-cap', h('span.worn-cap-top', h('b', title), h('i', { title: 'Ile miejsc jest zajętych' }, `${names.length} / ${spots.length}`)), names.length ? h('small', names.flatMap((n, i) => [i ? ' · ' : null, h('span', n)])) : h('small.none', 'Nic na sobie')),
          h(`div.worn-spots${spots.length > 6 ? '.many' : ''}`, spots.map((x) => spot(...x))),
        );
      };
      return h('div.worn-list.grouped', { 'aria-label': 'Na sobie' }, GROUPS.map(line), heldRow(), styleRow(), effectRow());
    }
    /** „Na sobie” → Przedmioty: one row for the items in the hand – their small pictures on the right. */
    function heldRow() {
      const held = ITEM_SLOTS.map(([id]) => looks.items.find((c) => c.slot === id && c.id === looks[id]) ?? null);
      const names = held.filter(Boolean).map((c) => c.full ?? c.name);
      return h(
        `button.worn-row.worn-items${names.length ? '.on' : ''}${tab === 'items' ? '.open' : ''}`,
        { type: 'button', 'data-worn': 'items', title: 'Kliknij, żeby zmienić', onclick: () => ((tab = 'items'), draw()) },
        h('span.worn-ico', HS.shopUi.itemMark()),
        h('span.worn-txt', h('small', 'Przedmioty'), names.length ? h('b.ellipsis', names.flatMap((n, i) => [i ? ' · ' : null, h('span', n)])) : h('b.ellipsis.none', 'Zwykłe')),
        h('span.worn-trio', held.map((c, i) => HS.shopUi.itemSkinPic(c ?? { id: `${ITEM_SLOTS[i][0]}_hammer` }, c ? '' : '.ghost'))),
      );
    }

    /** „Na sobie” → Styl: the title and the entrance. */
    function styleRow() {
      const on = ['title', 'entrance'].map((id) => looks.items.find((c) => c.slot === id && c.id === looks[id]) ?? null);
      const names = on.filter(Boolean).map((c) => c.name);
      return h(
        `button.worn-row.worn-items.worn-styles${names.length ? '.on' : ''}${tab === 'styles' ? '.open' : ''}`,
        { type: 'button', 'data-worn': 'styles', title: 'Kliknij, żeby zmienić', onclick: () => ((tab = 'styles'), draw()) },
        h('span.worn-ico', icon('medal')),
        h('span.worn-txt', h('small', 'Styl'), names.length ? h('b.ellipsis', names.flatMap((n, i) => [i ? ' · ' : null, h('span', n)])) : h('b.ellipsis.none', 'Bez tytułu i efektu')),
        on[1] ? HS.shopUi.entrancePic(on[1].id) : null,
      );
    }

    /** „Na sobie” → Efekty: which of the effects on one's own screen are on (views/effects.js). */
    function effectRow() {
      const { ready, names } = HS.effectsUi.summary();
      if (!ready) return null;
      return h(
        `button.worn-row.worn-items.worn-effects${names.length ? '.on' : ''}${tab === 'effects' ? '.open' : ''}`,
        { type: 'button', 'data-worn': 'effects', title: 'Kliknij, żeby zmienić', onclick: () => ((tab = 'effects'), draw()) },
        h('span.worn-ico', icon('fire')),
        h('span.worn-txt', h('small', 'Efekty'), names.length ? h('b.ellipsis', names.flatMap((n, i) => [i ? ' · ' : null, h('span', n)])) : h('b.ellipsis.none', 'Bez efektów')),
      );
    }

    function libraryCard() {
      const list = data.library;
      const limit = data.limit ?? 24;
      return h(
        'section.card',
        h(
          'div.card-head',
          icon('history'),
          h('h2.grow', 'Twoje skórki'),
          h('span.dim', { style: { fontSize: '12.5px' }, title: `Launcher pamięta ${limit} ostatnio noszonych skórek` }, list.length ? `${list.length} z ${limit}` : ''),
          HS.plusOn() ? null : HS.plusUi.lockChip('200 w Hammer+'),
        ),
        list.length
          ? h(
              'div.skin-grid',
              list.map((s) => {
                const wear = h('button.btn.sm.primary', { title: `Załóż skórkę „${s.name}”` }, 'Załóż');
                wear.onclick = () =>
                  HS.busy(wear, async () => {
                    const res = await attempt(() => api.skins.use(s.id), `Założono skórkę „${s.name}”.`);
                    if (res) show(res);
                  });
                return h(
                  `div.skin-tile${s.active ? '.on' : ''}`,
                  HS.skinView(s.dataUrl, { slim: s.variant === 'slim', height: 112 }),
                  HS.raw(h('b.ellipsis', { title: s.name }, s.name)),
                  h('small', s.variant === 'slim' ? 'smukły' : 'klasyczny'),
                  h(
                    'div.row',
                    s.active ? HS.chip('Na sobie', 'ok', 'check') : wear,
                    h(
                      'button.btn.ghost.sm.icon.danger',
                      {
                        title: 'Usuń z biblioteki',
                        'aria-label': `Usuń z biblioteki: ${s.name}`,
                        onclick: async () => {
                          const used = data.outfits.filter((o) => o.skin === s.id).length;
                          if (!(await HS.confirmDialog({ title: 'Usunąć skórkę z biblioteki?', text: `„${s.name}” zniknie z launchera.${s.active ? ' Na koncie zostanie – nadal będziesz ją nosić.' : ''}${used ? ` Razem z nią ${used === 1 ? 'zniknie zestaw, w którym jest' : 'znikną zestawy, w których jest'}.` : ''}`, confirm: 'Usuń', danger: true }))) return;
                          if ((await attempt(() => api.skins.forget(s.id))) === undefined) return;
                          data.library = data.library.filter((x) => x.id !== s.id);
                          data.outfits = data.outfits.filter((o) => o.skin !== s.id);
                          draw();
                        },
                      },
                      icon('trash'),
                    ),
                  ),
                );
              }),
            )
          : h('p.muted', { style: { fontSize: '13px' } }, 'Tu pojawi się każda skórka, którą założysz – żeby łatwo do niej wrócić.'),
      );
    }

    /** Zestawy (Hammer+): looks saved under a name – put on with one click. */
    function outfitsCard() {
      const on = HS.plusOn();
      const list = data.outfits;
      const add = h('button.btn.sm', { type: 'button', disabled: !data.library.length, title: data.library.length ? 'Zapisz skórkę, model i pelerynę pod jedną nazwą' : 'Najpierw załóż jakąś skórkę', onclick: () => outfitDialog(data, (outfits) => ((data.outfits = outfits), draw())) }, icon('plus'), 'Nowy zestaw');
      const tile = (o) => {
        const wear = h('button.btn.sm.primary', { type: 'button', title: `Załóż zestaw „${o.name}”` }, 'Załóż');
        wear.onclick = () =>
          HS.busy(wear, async () => {
            const res = await attempt(() => api.skins.applyOutfit(o.id));
            if (!res) return;
            HS.toast(res.warning ? 'warning' : 'ok', res.warning ?? `Założono zestaw „${o.name}”.`, res.warning ? 9000 : 4200);
            show(res);
          });
        const worn = data.skin?.libraryId === o.skin && data.skin.variant === o.variant && (data.capes.find((c) => c.active)?.id ?? null) === o.cape;
        return h(
          `div.outfit-tile${worn ? '.on' : ''}`,
          HS.skinView(o.dataUrl, { slim: o.variant === 'slim', height: 112 }),
          HS.raw(h('b.ellipsis', { title: o.name }, o.name)),
          h('small.ellipsis', { title: o.skinName }, `${o.variant === 'slim' ? 'smukły' : 'klasyczny'} · ${o.cape ? o.capeName : 'bez peleryny'}`),
          h(
            'div.row',
            worn ? HS.chip('Na sobie', 'ok', 'check') : HS.plusUi.locked(wear),
            h(
              'button.btn.ghost.sm.icon.danger',
              {
                type: 'button',
                title: 'Usuń zestaw',
                'aria-label': `Usuń zestaw: ${o.name}`,
                onclick: async () => {
                  if (!(await HS.confirmDialog({ title: 'Usunąć zestaw?', text: `Zestaw „${o.name}” zniknie. Skórka zostaje w bibliotece.`, confirm: 'Usuń', danger: true }))) return;
                  const left = await attempt(() => api.skins.removeOutfit(o.id));
                  if (left) ((data.outfits = left), draw());
                },
              },
              icon('trash'),
            ),
          ),
        );
      };
      return h(
        'section.card',
        h('div.card-head', icon('outfit'), h('h2.grow', 'Zestawy'), list.length ? h('span.dim', { style: { fontSize: '12.5px' } }, fmt.count(list.length, 'zestaw', 'zestawy', 'zestawów')) : null, on ? add : HS.plusUi.lockChip()),
        list.length
          ? h('div.skin-grid', list.map(tile))
          : h('p.muted', { style: { fontSize: '13px' } }, on ? 'Zestaw to skórka, model postaci i peleryna pod jedną nazwą, np. „Na PvP” albo „Na budowanie”. Kliknij „Nowy zestaw”, a potem zakładaj wszystko jednym kliknięciem.' : 'Zestaw to skórka, model postaci i peleryna pod jedną nazwą – zakładasz wszystko jednym kliknięciem. Zestawy są częścią Hammer+.'),
      );
    }

    /** The cape the player wears now: { kind: 'custom' | 'hammer' | 'mojang', src, name } or null (switched off / none). */
    function worn() {
      if (!data || !hammer.on) return null;
      if (hammer.selected === 'custom' && hammer.custom) return { kind: 'custom', src: hammer.custom, name: 'Własna peleryna' };
      if (hammer.selected === 'design' && hammer.design) return { kind: 'hammer', id: 'design', src: HS.capeDesign.designUrl(hammer.design), name: 'Twój projekt' };
      const own = hammer.selected && hammer.capes.find((c) => c.id === hammer.selected);
      if (own) return { kind: 'hammer', id: own.id, src: `assets/capes/${own.id}.png`, name: own.name, frames: own.frames ?? 1, fps: own.fps ?? 10 };
      const item = hammer.selected && (hammer.items ?? []).find((i) => i.cape === hammer.selected);
      if (item) return { kind: 'hammer', id: item.cape, src: item.image, name: item.name };
      const mojang = data.capes.find((c) => c.active);
      return mojang ? { kind: 'mojang', id: mojang.id, src: mojang.url, name: mojang.name } : null;
    }

    /**
     * Peleryny, in groups: one's own (Kreator peleryny, a picture – Hammer+ or bought once each), the account's capes
     * from Mojang (seen in plain Minecraft too) and on a code, the Hammer capes (two for everybody; Hammer+'s set with
     * Hammer+; the rest dark with a lock until bought), the moving ones – and the on/off switch.
     */
    function capesCard() {
      const on = hammer.on;
      const plus = hammer.plus;
      const now = worn();
      const after = (res, okText) => {
        if (!res) return;
        hammer = { ...hammer, ...res };
        capeNote = res.note ?? null;
        if (okText) HS.toast('ok', okText);
        draw();
      };
      const mojangActive = () => data.capes.find((c) => c.active)?.id ?? '';
      // A Hammer cape (or one's own): Hammer Client draws it over a Mojang cape, which plain Minecraft still shows.
      const wearHammer = (el, id, okText) => HS.busy(el, async () => after(await attempt(() => api.plus.setCape(id)), okText));
      // A Mojang cape: the Hammer cape comes off, so everybody sees the same one.
      const wearMojang = (el, cape) =>
        HS.busy(el, async () => {
          if (hammer.selected) after(await attempt(() => api.plus.setCape(null)));
          if (!hammer.on) after(await attempt(() => api.plus.setCapeOn(true, '')));
          const res = await attempt(() => api.skins.cape(cape.id), `Założono pelerynę „${cape.name}”.`);
          if (res) show(res);
        });
      const sw = HS.toggle(on, async (value) => {
        if (!value) {
          const was = mojangActive();
          if (was) {
            const res = await attempt(() => api.skins.cape(null));
            if (res) data = { outfits: [], ...res };
          }
          after(await attempt(() => api.plus.setCapeOn(false, was)), 'Peleryna wyłączona.');
          return;
        }
        const res = await attempt(() => api.plus.setCapeOn(true));
        after(res, 'Peleryna włączona.');
        if (res && !res.selected && res.lastMojang && data.capes.some((c) => c.id === res.lastMojang)) {
          const back = await attempt(() => api.skins.cape(res.lastMojang));
          if (back) show(back);
        }
      });
      sw.title = on ? 'Wyłącz pelerynę' : 'Włącz pelerynę';
      // One's own cape – Kreator peleryny and a picture: with Hammer+, or each bought once in the Sklep.
      const mayDesign = hammer.mayDesign ?? plus;
      const mayCustom = hammer.mayCustom ?? plus;
      const group = (title, note = null) => h('h3.hcape-group', h('span', title), note ? h('small', note) : null);
      const tile = ({ key, pic, name, sub, active, locked = false, shop = null, title, onClick }) => {
        const el = h(
          `button.hcape${active ? '.on' : ''}${locked ? '.locked' : ''}${locked && closedEdition(shop) ? '.closed' : ''}${on ? '' : '.off'}`,
          { type: 'button', 'aria-pressed': String(active), title: editionTitle(shop, locked, title), 'data-cape': key, onclick: () => onClick(el) },
          h('div.hcape-pic', pic, locked ? h('span.hcape-lock', { 'aria-hidden': 'true' }, icon('lock')) : null),
          h('b.ellipsis', name),
          active ? HS.chip('Na sobie', 'gold', 'check') : locked ? (shop ? lockedSub(shop) : h('small', 'Hammer+')) : ownSub(shop, sub),
          editionMark(shop, locked),
        );
        return el;
      };
      let anyLocked = false;
      const tiles = [
        ...data.capes.map((c) =>
          tile({
            key: `mojang:${c.id}`, pic: c.url ? HS.capeView(c.url, 80) : h('div.none', icon('crown')), name: c.name, sub: 'Mojang', title: `Peleryna „${c.name}” od Mojang – widać ją też w zwykłym Minecrafcie`,
            active: now?.kind === 'mojang' && now.id === c.id,
            onClick: (el) => !(now?.kind === 'mojang' && now.id === c.id) && wearMojang(el, c),
          }),
        ),
        // Przedmioty na kod: the capes from pictures this account holds – worn without Hammer+
        ...(hammer.items ?? []).map((item) => {
          const active = now?.kind === 'hammer' && now.id === item.cape;
          return tile({
            key: item.cape, pic: item.image ? HS.capeView(item.image, 80) : h('div.none', icon('key')), name: item.name, sub: item.og ? ogLabel(item) : item.shop ? 'Ze Sklepu' : 'Z kodu', active, shop: item.cape,
            title: active ? `Nosisz pelerynę „${item.name}”` : `Załóż pelerynę „${item.name}”`,
            onClick: (el) => !active && wearHammer(el, item.cape, `Założono pelerynę „${item.name}”.`),
          });
        }),
      ];
      const hammerTiles = hammer.capes.map((c) => {
        const held = (hammer.owned ?? []).includes(c.id);
        const viaPlus = plus && inSet(hammer.inPlus, c.id);
        const locked = !c.free && !viaPlus && !held;
        anyLocked ||= locked;
        const active = now?.kind === 'hammer' && now.id === c.id;
        return tile({
          key: c.id, pic: HS.capeView(`assets/capes/${c.id}.png`, 80, { frames: c.frames ?? 1, fps: c.fps ?? 10 }), name: c.name, sub: c.free ? 'Za darmo' : held && !viaPlus ? (bought('cape', c.id) ? 'Kupiona' : 'Z kodu') : c.frames ? 'Ruchoma' : 'Załóż', locked, active, shop: `cape/${c.id}`,
          title: locked ? (inSet(hammer.inPlus, c.id) ? `„${c.name}” – peleryna Hammer+` : `„${c.name}” – kupisz ją w Sklepie`) : active ? `Nosisz pelerynę „${c.name}”` : `Załóż pelerynę „${c.name}”`,
          onClick: (el) => (locked ? openLocked(`cape/${c.id}`) : !active && wearHammer(el, c.id, `Założono pelerynę „${c.name}”.`)),
        });
      });
      const still = hammerTiles.filter((_, i) => !hammer.capes[i].frames);
      const moving = hammerTiles.filter((_, i) => hammer.capes[i].frames);
      // Kreator peleryny: anyone can design one (and try it on the preview); wearing it needs Hammer+ or its purchase.
      const designActive = now?.kind === 'hammer' && now.id === 'design';
      const openDesigner = () =>
        HS.capeDesigner({
          code: hammer.design,
          may: mayDesign,
          onDone: afterShop,
          skin: data.skin?.dataUrl ?? data.skin?.url ?? null,
          slim: data.skin?.variant === 'slim',
          onSave: async (code) => {
            const res = await attempt(() => api.plus.saveDesign(code));
            if (res) after(res, 'Twoja peleryna z kreatora jest założona.');
            return Boolean(res);
          },
        });
      const designer = tile({ key: 'designer', pic: h('div.none.cdz-new', icon('brush'), h('span.cdz-spark', { 'aria-hidden': 'true' })), name: 'Kreator', sub: 'Zaprojektuj', active: false, title: 'Zaprojektuj własną pelerynę – wzór, kolory, znak i obszycie', onClick: openDesigner });
      const design = hammer.design
        ? tile({
            key: 'design', pic: HS.capeDesign.faceCanvas(hammer.design, '.tile'), name: 'Twój projekt', sub: 'Z kreatora', locked: !mayDesign, active: designActive, shop: 'cape/design',
            title: !mayDesign ? 'Twój projekt z kreatora – założysz go z Hammer+ albo po zakupie za młotki' : designActive ? 'Nosisz swój projekt z kreatora' : 'Załóż swój projekt z kreatora',
            onClick: (el) => (!mayDesign ? openLocked('cape/design') : designActive ? openDesigner() : wearHammer(el, 'design', 'Założono Twój projekt z kreatora.')),
          })
        : null;
      // One's own cape (Hammer+ or bought): a PNG in the cape layout – worn at once.
      const ownActive = now?.kind === 'custom';
      const own = !mayCustom
        ? tile({ key: 'custom', pic: HS.capeView(HS.capeDesign.makerUrl('custom', hammer.custom), 80), name: 'Własna', sub: 'Hammer+', locked: true, active: false, shop: 'cape/custom', title: 'Własna peleryna z Twojego obrazka – z Hammer+ albo po zakupie za młotki', onClick: () => openLocked('cape/custom') })
        : hammer.custom
          ? tile({ key: 'custom', pic: HS.capeView(hammer.custom, 80), name: 'Własna', sub: 'Załóż', active: ownActive, title: ownActive ? 'Nosisz własną pelerynę' : 'Załóż własną pelerynę', onClick: (el) => !ownActive && wearHammer(el, 'custom', 'Założono własną pelerynę.') })
          : tile({ key: 'custom', pic: h('div.none', icon('upload')), name: 'Własna', sub: 'Wgraj PNG', active: false, title: 'Wgraj własną pelerynę (PNG 64×32)', onClick: (el) => HS.busy(el, async () => after(await attempt(() => api.plus.pickCape()), 'Twoja peleryna jest gotowa.')) });
      const ownActs = mayCustom && hammer.custom
        ? h(
            'div.row.cape-own-acts',
            h('button.btn.sm', { type: 'button', onclick: (e) => HS.busy(e.currentTarget, async () => after(await attempt(() => api.plus.pickCape()), 'Twoja peleryna jest zmieniona.')) }, icon('upload'), 'Zmień własną'),
            h('button.btn.sm.ghost.danger', { type: 'button', onclick: async (e) => {
              const btn = e.currentTarget;
              if (!(await HS.confirmDialog({ title: 'Usunąć własną pelerynę?', text: 'Obrazek peleryny zniknie z launchera. Zawsze możesz wgrać go ponownie.', confirm: 'Usuń', danger: true }))) return;
              HS.busy(btn, async () => after(await attempt(() => api.plus.removeCape()), 'Usunięto własną pelerynę.'));
            } }, icon('trash'), 'Usuń'),
          )
        : null;
      return h(
        'section.card.capes-card',
        h(
          'div.card-head',
          icon('crown'),
          h('h2.grow', 'Peleryny'),
          h('span.dim.cape-now', on ? (now ? `Nosisz: ${now.name}` : 'Bez peleryny') : 'Wyłączona'),
          h('button.btn.sm.cdz-open', { type: 'button', title: 'Zaprojektuj własną pelerynę', onclick: openDesigner }, icon('brush'), 'Kreator'),
          h('label.cape-switch', h('span', on ? 'Wł.' : 'Wył.'), sw),
        ),
        group('Twoja własna', mayDesign && mayCustom ? null : HS.shopUi.current() ? 'z Hammer+ albo raz za młotki' : 'z Hammer+'),
        h('div.hcape-grid', designer, design, own),
        ownActs,
        tiles.length ? [group(data.capes.length === tiles.length ? 'Od Mojang' : data.capes.length ? 'Od Mojang i z kodów' : 'Z kodów'), h('div.hcape-grid', tiles)] : null,
        group('Peleryny Hammer', String(still.length)),
        h('div.hcape-grid', still),
        moving.length ? [group('Ruchome', String(moving.length)), h('div.hcape-grid', moving)] : null,
        capeNote ? h('p.cloud-note', icon('info'), capeNote) : null,
        anyLocked || !plus ? unlockBar() : null,
        h('p.hint', { style: { marginTop: '12px' } }, 'Peleryny Hammer rysuje Hammer Client – widzisz je Ty i gracze, którzy też mają Hammer Client. Peleryny od Mojang widać też w zwykłym Minecrafcie.'),
      );
    }

    /* ── Dodatki (Hammer+'s set, or bought): clothes, a hat, wings, a pet, a halo, a trail… – tiles like the capes, one choice per place ── */
    /** What is worn now: the ids of every slot. */
    const wornIds = () => SLOTS.map(([id]) => looks[id]).filter(Boolean);
    /** The flat pictures of what is worn, for one side of the skin preview: [{ src, x, y, w, h, under }]. */
    function lookFor(view) {
      const worn = wornIds();
      const out = looks.items
        .filter((c) => worn.includes(c.id) && looks[c.slot] === c.id && c[view])
        .map((c) => ({ id: c.id, slot: c.slot, src: `assets/cosmetics/${c.id}-${view}.png`, ...c[view] }))
        .sort((a, b) => PAINT_ORDER.indexOf(a.slot) - PAINT_ORDER.indexOf(b.slot));
      // Like in the game, the halo floats above the hat (its ring is the middle of its picture).
      const hat = out.find((o) => o.slot === 'hat');
      const halo = out.find((o) => o.slot === 'halo');
      if (hat && halo) halo.y = Math.min(halo.y, hat.y - 0.5 - halo.h * 0.75);
      return out;
    }
    /** What a cosmetic is called on its own: wings, halos and trails get their noun („Anielskie skrzydła”, „Lodowa aureola”, „Smuga: Tęcza”); a hat or a pet is just its name. */
    const fullName = (c) => (c.slot === 'wings' ? `${c.name} skrzydła` : c.slot === 'halo' ? `${c.name} aureola` : c.slot === 'trail' ? `Smuga: ${c.name}` : c.name);

    function cosmeticsCard() {
      const plus = looks.plus;
      const after = (res, okText) => {
        if (!res) return;
        looks = { ...looks, ...res };
        lookNote = res.note ?? null;
        if (okText) HS.toast('ok', okText);
        draw();
      };
      const PUT_ON = {
        wings: 'Założono skrzydła.', halo: 'Założono aureolę.', hat: 'Założono czapkę.', pet: 'Zwierzak jest przy Tobie.', trail: 'Smuga ciągnie się za Tobą, gdy idziesz – zobaczysz ją w widoku z tyłu (F5), a inni gracze Hammer Client też ją widzą.',
        shirt: 'Ubrano – zobaczysz to w grze w widoku z tyłu (F5).', pants: 'Założono spodnie.', shoes: 'Założono buty.', hands: 'Założono – masz to na dłoniach.', neck: 'Założono – masz to na szyi.', face: 'Założono – masz to na twarzy.', back: 'Założono – masz to na plecach.', aura: 'Aura jest wokół Ciebie – zobaczysz ją w widoku z tyłu (F5).',
      };
      const TAKE_OFF = {
        wings: 'Zdjęto skrzydła.', halo: 'Zdjęto aureolę.', hat: 'Zdjęto czapkę.', pet: 'Zwierzak odesłany.', trail: 'Zdjęto smugę.',
        shirt: 'Zdjęto koszulkę.', pants: 'Zdjęto spodnie.', shoes: 'Zdjęto buty.', hands: 'Zdjęto to, co było na dłoniach.', neck: 'Zdjęto to, co było na szyi.', face: 'Zdjęto to, co było na twarzy.', back: 'Zdjęto to, co było na plecach.', aura: 'Zdjęto aurę.',
      };
      const wear = (el, place, value) => HS.busy(el, async () => after(await attempt(() => api.plus.setCosmetic(place, value)), value ? PUT_ON[place] : TAKE_OFF[place]));
      const tile = ({ key, pic, name, sub, active, locked = false, shop = null, title, onClick }) => {
        const el = h(
          `button.hcos${active ? '.on' : ''}${locked ? '.locked' : ''}${locked && closedEdition(shop) ? '.closed' : ''}`,
          { type: 'button', 'aria-pressed': String(active), title: editionTitle(shop, locked, title), 'data-cosmetic': key, onclick: () => onClick(el) },
          h('div.hcos-frame', pic, locked ? h('span.hcos-lock', { 'aria-hidden': 'true' }, icon('lock')) : null),
          h('b.ellipsis', name),
          active ? HS.chip('Na sobie', 'gold', 'check') : locked ? (shop ? lockedSub(shop) : h('small', 'Hammer+')) : ownSub(shop, sub),
          editionMark(shop, locked),
        );
        return el;
      };
      if (!SLOTS.some(([id]) => id === slot)) slot = 'shirt';
      // Three groups (Ubrania, Dodatki, Efekty): each remembers nothing – it opens on its first place, or on the open one.
      const open = groupOf(slot);
      const groups = GROUPS.map(([id, title, ico, about]) => {
        const places = SLOTS.filter((x) => x[4] === id);
        const on = places.filter(([place]) => looks[place]).length;
        return h(
          `button.hcos-group${open === id ? '.on' : ''}${on ? '.worn' : ''}`,
          { type: 'button', role: 'tab', 'aria-selected': String(open === id), 'data-group': id, 'data-slots': places.map(([place]) => place).join(' '), title: about, onclick: () => open !== id && ((slot = places[0][0]), draw()) },
          h('span.hcos-group-ico', icon(ico)),
          h('span.hcos-group-txt', h('b', title), h('small.ellipsis', about)),
          h('i', { title: 'Ile miejsc jest zajętych' }, `${on} / ${places.length}`),
        );
      });
      // One place at a time: the chips pick it (each says what is worn there), the tiles under them are its choices.
      const chips = SLOTS.filter((x) => x[4] === open).map(([id, title, noneLabel, ico]) => {
        const list = looks.items.filter((c) => c.slot === id);
        const on = list.find((c) => c.id === looks[id]);
        return h(
          `button.hcos-slot${slot === id ? '.on' : ''}${on ? '.worn' : ''}`,
          { type: 'button', role: 'tab', 'aria-selected': String(slot === id), 'data-slot': id, onclick: () => ((slot = id), draw()) },
          h('span.hcos-ico', icon(ico)),
          h('span.hcos-slot-txt', h('b', title), h('small.ellipsis', on ? on.name : noneLabel)),
          h('i', { title: `${list.length} do wyboru` }, String(list.length)),
        );
      });
      const [, , noneLabel] = SLOTS.find(([id]) => id === slot);
      const current = looks[slot] || '';
      const none = tile({ key: `${slot}:none`, pic: h('div.hcos-pic.none', icon('close')), name: noneLabel, sub: slot === 'pet' ? 'Odeślij' : slot === 'aura' ? 'Wyłącz' : 'Zdejmij', active: !current, title: noneLabel, onClick: (el) => current && wear(el, slot, '') });
      const list = looks.items.filter((c) => c.slot === slot);
      let anyLocked = false;
      const items = list.map((c) => {
        const active = current === c.id;
        const byCode = (looks.owned?.[slot] ?? []).includes(c.id);
        const viaPlus = plus && inSet(looks.inPlus?.[slot], c.id);
        const locked = !viaPlus && !byCode;
        anyLocked ||= locked;
        return tile({
          key: c.id, pic: h(`div.hcos-pic${slot === 'pet' ? '.pet' : slot === 'trail' ? '.trail' : WORN_PICS.includes(slot) ? `.worn.${slot}` : ''}`, h('img', { src: `assets/cosmetics/${c.id}-${BACK_PICS.includes(slot) ? 'back' : 'front'}.png`, alt: '', draggable: 'false' })), name: c.name, sub: byCode && !viaPlus ? (bought(slot, c.id) ? 'Kupione' : 'Z kodu') : slot === 'pet' ? 'Przywołaj' : slot === 'aura' ? 'Włącz' : 'Załóż', active, locked, shop: `${slot}/${c.id}`,
          title: locked ? (inSet(looks.inPlus?.[slot], c.id) ? 'Dodatek Hammer+ – kliknij, żeby zobaczyć' : 'Dodatek ze Sklepu – kliknij, żeby zobaczyć') : slot === 'pet' ? (active ? 'Ten zwierzak jest przy Tobie' : 'Kliknij, żeby przywołać zwierzaka') : active ? 'Masz to na sobie' : 'Kliknij, żeby założyć',
          onClick: (el) => (locked ? openLocked(`${slot}/${c.id}`) : !active && wear(el, slot, c.id)),
        });
      });
      const ABOUT = {
        wings: 'Skrzydła machają na plecach – widać je też, kiedy lecisz na elytrze.',
        halo: 'Aureola unosi się nad głową – nad czapką też.',
        hat: 'Czapka siedzi na głowie Twojej skórki.',
        pet: 'Lisek chodzi za Tobą po ziemi, pozostałe zwierzaki latają przy Twojej głowie.',
        trail: 'Smuga ciągnie się za Tobą, kiedy idziesz – najlepiej widać ją w widoku z tyłu (F5).',
        shirt: 'Koszulki, bluzy i kurtki leżą na tułowiu i rękach Twojej skórki – pasują do szerokich i wąskich rąk, a zbroja zakłada się na wierzch.',
        pants: 'Spodnie leżą na nogach Twojej skórki – ruszają się razem z nimi, także w emotkach.',
        shoes: 'Buty siedzą na stopach Twojej skórki – pod butami ze zbroi ich nie widać.',
        hands: 'Rękawiczki, bransolety i zegarki siedzą na dłoniach i nadgarstkach – pasują do szerokich i wąskich rąk, także na rękawie bluzy.',
        neck: 'Szaliki, łańcuchy i krawaty wiszą na szyi, na wierzchu koszulki – pod napierśnikiem ich nie widać.',
        face: 'Okulary i maski siedzą na twarzy – pod hełmem ich nie widać.',
        back: 'Plecak, miecz albo gitara wiszą na plecach – z elytrą ich nie widać.',
        aura: 'Aura krąży wokół Ciebie – najlepiej widać ją w widoku z tyłu (F5).',
      };
      const wornNames = looks.items.filter((c) => wornIds().includes(c.id)).map(fullName);
      return h(
        'section.card.cosmetics-card',
        h(
          'div.card-head',
          icon('sparkles'),
          h('h2.grow', 'Ubrania i dodatki'),
          // (with more than two things on, their names are in „Na sobie” on the left – here only how many)
          h('span.dim.hcos-worn', ...(wornNames.length > 2 ? [h('span', 'Na sobie:'), ' ', h('b', String(wornNames.length))] : wornNames.length ? wornNames.flatMap((n, i) => [i ? ' · ' : null, h('span', n)]) : ['Bez dodatków'])),
          plus ? null : HS.chip('Hammer+', 'gold', 'lock'),
        ),
        h('div.hcos-groups', { role: 'tablist', 'aria-label': 'Grupy' }, groups),
        h(`div.hcos-slots.n${chips.length}`, { role: 'tablist' }, chips),
        h(`div.hcos-grid${slot === 'pet' ? '.pets' : ''}`, { 'data-slot': slot }, none, items),
        lookNote ? h('p.cloud-note', icon('info'), lookNote) : null,
        anyLocked ? unlockBar() : null,
        h('p.hint', { style: { marginTop: '12px' } }, h('span', ABOUT[slot]), ' ', h('span', 'Dodatki rysuje Hammer Client – widzisz je Ty i gracze, którzy też mają Hammer Client.')),
      );
    }

    /*
     * ── Przedmioty (Hammer+'s set, or bought one by one): how the six items look in the hand – one item at a time, like Dodatki; worn with api.plus.setCosmetic like a cosmetic (settings: cosmeticSword …) ──
     */
    function itemsCard() {
      const plus = looks.plus;
      if (!ITEM_SLOTS.some(([id]) => id === itemSlot)) itemSlot = 'sword';
      const [, , plainLabel, about] = ITEM_SLOTS.find(([id]) => id === itemSlot);
      const wear = (el, value, okText) =>
        HS.busy(el, async () => {
          const res = await attempt(() => api.plus.setCosmetic(itemSlot, value));
          if (!res) return;
          looks = { ...looks, ...res };
          lookNote = res.note ?? null;
          HS.toast('ok', okText);
          draw();
        });
      const tile = ({ key, pic, name, sub, active, locked = false, shop = null, title, onClick }) => {
        const el = h(
          `button.hcos.isk${active ? '.on' : ''}${locked ? '.locked' : ''}${locked && closedEdition(shop) ? '.closed' : ''}`,
          { type: 'button', 'aria-pressed': String(active), title: editionTitle(shop, locked, title), 'data-cosmetic': key, onclick: () => onClick(el) },
          h('div.hcos-frame', pic, locked ? h('span.hcos-lock', { 'aria-hidden': 'true' }, icon('lock')) : null),
          h('b.ellipsis', name),
          active ? HS.chip('W ręce', 'gold', 'check') : locked ? (shop ? lockedSub(shop) : h('small', 'Hammer+')) : ownSub(shop, sub),
          editionMark(shop, locked),
        );
        return el;
      };
      // the chips: one per item – the picture of what is in the hand, or the plain item greyed out
      const chips = ITEM_SLOTS.map(([id, title, plain]) => {
        const list = looks.items.filter((c) => c.slot === id);
        const on = list.find((c) => c.id === looks[id]);
        return h(
          `button.hcos-slot${itemSlot === id ? '.on' : ''}${on ? '.worn' : ''}`,
          { type: 'button', role: 'tab', 'aria-selected': String(itemSlot === id), 'data-slot': id, onclick: () => ((itemSlot = id), draw()) },
          HS.shopUi.itemSkinPic(on ?? { id: `${id}_hammer` }, on ? '' : '.ghost'),
          h('span.hcos-slot-txt', h('b', title), h('small.ellipsis', on ? on.name : plain)),
          h('i', { title: `${list.length} do wyboru` }, String(list.length)),
        );
      });
      const current = looks[itemSlot] || '';
      const none = tile({ key: `${itemSlot}:none`, pic: h('div.hcos-pic.none', icon('close')), name: plainLabel, sub: 'Zdejmij', active: !current, title: plainLabel, onClick: (el) => current && wear(el, '', 'W ręce masz znowu zwykły przedmiot.') });
      let anyLocked = false;
      const tiles = looks.items
        .filter((c) => c.slot === itemSlot)
        .map((c) => {
          const active = current === c.id;
          const byCode = (looks.owned?.[itemSlot] ?? []).includes(c.id);
          const viaPlus = plus && inSet(looks.inPlus?.[itemSlot], c.id);
          const locked = !viaPlus && !byCode;
          anyLocked ||= locked;
          return tile({
            key: c.id, pic: HS.shopUi.itemSkinPic(c), name: c.name, sub: byCode && !viaPlus ? (bought(itemSlot, c.id) ? 'Kupione' : 'Z kodu') : c.frames > 1 ? 'Ruchoma' : 'Załóż', active, locked, shop: `${itemSlot}/${c.id}`,
            title: locked ? (inSet(looks.inPlus?.[itemSlot], c.id) ? 'Skórka Hammer+ – kliknij, żeby zobaczyć' : 'Skórka ze Sklepu – kliknij, żeby zobaczyć') : active ? 'Masz to w ręce' : 'Kliknij, żeby wziąć do ręki',
            onClick: (el) => (locked ? openLocked(`${itemSlot}/${c.id}`) : !active && wear(el, c.id, `${c.full ?? c.name} jest w Twojej ręce – zobaczysz to w grze z Hammer Client.`)),
          });
        });
      const held = ITEM_SLOTS.map(([id]) => looks.items.find((c) => c.slot === id && c.id === looks[id])).filter(Boolean);
      return h(
        'section.card.cosmetics-card.items-card',
        h(
          'div.card-head',
          HS.shopUi.itemMark(),
          h('h2.grow', 'Przedmioty'),
          h('span.dim.hcos-worn', ...(held.length ? held.flatMap((c, i) => [i ? ' · ' : null, h('span', c.full ?? c.name)]) : ['Zwykłe przedmioty'])),
          plus ? null : HS.chip('Hammer+', 'gold', 'lock'),
        ),
        h('div.hcos-slots.isk-slots', { role: 'tablist' }, chips),
        h('div.hcos-grid', { 'data-slot': itemSlot }, none, tiles),
        lookNote ? h('p.cloud-note', icon('info'), lookNote) : null,
        anyLocked ? unlockBar() : null,
        h(
          'p.hint',
          { style: { marginTop: '12px' } },
          h('span', 'Skórka zmienia wygląd przedmiotu w Twojej ręce – w pierwszej osobie i w widoku z tyłu (F5). Na pasku i w ekwipunku przedmiot zostaje zwykły.'),
          ' ',
          h('span', about),
          ' ',
          h('span', 'Rysuje je Hammer Client – widzisz je Ty i gracze, którzy też mają Hammer Client.'),
        ),
      );
    }

    /*
     * ── Styl: the title over the nickname (bought, with Hammer+'s set, or earned – the website counts), the entrance to a
     *    server and the graffiti one has. A title and an entrance are worn like a cosmetic (api.plus.setCosmetic) ──
     */
    function stylesCard() {
      const plus = looks.plus;
      if (!STYLE_SLOTS.some(([id]) => id === styleSlot)) styleSlot = 'title';
      const [, , noneLabel, , about] = STYLE_SLOTS.find(([id]) => id === styleSlot);
      const wear = (el, value) =>
        HS.busy(el, async () => {
          const res = await attempt(() => api.plus.setCosmetic(styleSlot, value));
          if (!res) return;
          looks = { ...looks, ...res };
          lookNote = res.note ?? null;
          HS.toast('ok', value ? (styleSlot === 'title' ? 'Tytuł jest nad Twoim nickiem – zobaczysz go w grze w widoku F5.' : 'Gotowe – odpali się, gdy wejdziesz na serwer.') : styleSlot === 'title' ? 'Zdjęto tytuł.' : 'Wchodzisz znowu bez efektu.');
          draw();
        });
      const owns = (place, id) => (looks.owned?.[place] ?? codes.unlocked?.[place] ?? []).includes(id);
      const mySprays = codes.unlocked?.spray ?? [];
      const sprayOpen = (id) => Object.hasOwn(HS.shopUi.FREE_SPRAYS, id) || mySprays.includes(id) || (plus && inSet(codes.plusSet?.spray, id));
      const allSprays = [...Object.keys(HS.shopUi.FREE_SPRAYS), ...Object.keys(HS.shopUi.SPRAYS)];
      const chips = STYLE_SLOTS.map(([id, title, none, ico]) => {
        const list = id === 'spray' ? allSprays : looks.items.filter((c) => c.slot === id && (!c.owner || owns(id, c.id)));
        const on = id === 'spray' ? null : list.find((c) => c.id === looks[id]);
        const sub = id === 'spray' ? h('small.ellipsis', h('span', 'Masz'), ` ${allSprays.filter(sprayOpen).length} / ${allSprays.length}`) : h('small.ellipsis', on ? on.name : none);
        return h(
          `button.hcos-slot${styleSlot === id ? '.on' : ''}${on ? '.worn' : ''}`,
          { type: 'button', role: 'tab', 'aria-selected': String(styleSlot === id), 'data-slot': id, onclick: () => ((styleSlot = id), draw()) },
          h('span.hcos-ico', icon(ico)),
          h('span.hcos-slot-txt', h('b', title), sub),
          h('i', { title: `${list.length} do wyboru` }, String(list.length)),
        );
      });
      let anyLocked = false;
      const tile = ({ key, pic, name, sub, active = false, locked = false, shop = null, title, onClick, cls = '' }) => {
        anyLocked ||= locked;
        const el = h(
          `button.hcos.sty${cls}${active ? '.on' : ''}${locked ? '.locked' : ''}${locked && closedEdition(shop) ? '.closed' : ''}`,
          { type: 'button', 'aria-pressed': String(active), title: editionTitle(shop, locked, title), 'data-cosmetic': key, onclick: () => onClick(el) },
          h('div.hcos-frame', pic, locked ? h('span.hcos-lock', { 'aria-hidden': 'true' }, icon('lock')) : null),
          h('b.ellipsis', name),
          active ? HS.chip('Wybrane', 'gold', 'check') : locked ? (shop ? lockedSub(shop) : h('small', 'Hammer+')) : ownSub(shop, sub),
          editionMark(shop, locked),
        );
        return el;
      };

      let grid;
      let earned = null;
      if (styleSlot === 'spray') {
        grid = h(
          'div.hcos-grid.sprays',
          { 'data-slot': 'spray' },
          allSprays.map((id) => {
            const free = Object.hasOwn(HS.shopUi.FREE_SPRAYS, id);
            const locked = !sprayOpen(id);
            return tile({
              key: id, cls: '.spr', pic: HS.shopUi.sprayPic(id), name: HS.shopUi.FREE_SPRAYS[id] ?? HS.shopUi.SPRAYS[id], sub: free ? 'Za darmo' : mySprays.includes(id) ? (bought('spray', id) ? 'Kupione' : 'Z kodu') : 'Hammer+', locked, shop: `spray/${id}`,
              title: locked ? (inSet(codes.plusSet?.spray, id) ? 'Graffiti Hammer+ – kliknij, żeby zobaczyć' : 'Graffiti ze Sklepu – kliknij, żeby zobaczyć') : 'Masz to graffiti – malujesz je w grze klawiszem V albo z koła emotek (H)',
              onClick: () => (locked ? openLocked(`spray/${id}`) : HS.toast('info', HS.shopUi.SPRAY_HOW)),
            });
          }),
        );
      } else {
        const current = looks[styleSlot] || '';
        // („CEO” is the launcher owner's alone: nobody else's list has it)
        const mine = looks.items.filter((c) => c.slot === styleSlot && c.owner && owns(styleSlot, c.id));
        const list = [...mine, ...looks.items.filter((c) => c.slot === styleSlot && !c.earned)];
        const pic = (c) => (styleSlot === 'title' ? HS.shopUi.titlePic(c.id, c.name) : HS.shopUi.entrancePic(c.id));
        const cls = styleSlot === 'title' ? '.ttl' : '.ent';
        const none = tile({ key: `${styleSlot}:none`, cls, pic: h('div.hcos-pic.none', icon('close')), name: noneLabel, sub: styleSlot === 'title' ? 'Zdejmij' : 'Wyłącz', active: !current, title: noneLabel, onClick: (el) => current && wear(el, '') });
        grid = h(
          `div.hcos-grid${styleSlot === 'title' ? '.titles' : '.entrances'}`,
          { 'data-slot': styleSlot },
          none,
          list.map((c) => {
            const active = current === c.id;
            const own = owns(styleSlot, c.id);
            const viaPlus = plus && inSet(looks.inPlus?.[styleSlot], c.id);
            const locked = !own && !viaPlus;
            return tile({
              key: c.id, cls, pic: pic(c), name: c.name, sub: c.owner ? 'Tylko Twój' : own && !viaPlus ? (bought(styleSlot, c.id) ? 'Kupione' : 'Z kodu') : 'Załóż', active, locked, shop: `${styleSlot}/${c.id}`,
              title: locked ? (inSet(looks.inPlus?.[styleSlot], c.id) ? 'W Hammer+ – kliknij, żeby zobaczyć' : 'Ze Sklepu – kliknij, żeby zobaczyć') : active ? 'To jest teraz wybrane' : 'Kliknij, żeby wybrać',
              onClick: (el) => (locked ? openLocked(`${styleSlot}/${c.id}`) : !active && wear(el, c.id)),
            });
          }),
        );
        if (styleSlot === 'title') earned = earnedTitles(current, wear, owns);
      }
      const chosen = ['title', 'entrance'].map((id) => looks.items.find((c) => c.slot === id && c.id === looks[id])).filter(Boolean);
      return h(
        'section.card.cosmetics-card.styles-card',
        h(
          'div.card-head',
          icon('medal'),
          h('h2.grow', 'Styl'),
          h('span.dim.hcos-worn', ...(chosen.length ? chosen.flatMap((c, i) => [i ? ' · ' : null, h('span', c.name)]) : ['Tytuł, wejście i graffiti'])),
          plus ? null : HS.chip('Hammer+', 'gold', 'lock'),
        ),
        h('div.hcos-slots.n3', { role: 'tablist' }, chips),
        grid,
        earned,
        styleSlot !== 'spray' && lookNote ? h('p.cloud-note', icon('info'), lookNote) : null,
        anyLocked ? unlockBar() : null,
        h('p.hint', { style: { marginTop: '12px' } }, h('span', about), ' ', h('span', 'Rysuje to Hammer Client – widzisz to Ty i gracze, którzy też mają Hammer Client.')),
      );
    }
    /** „Do zdobycia”: the titles nobody can buy, each with what it asks for and how far one is (codeitems.js titles). */
    function earnedTitles(current, wear, owns) {
      const list = looks.items.filter((c) => c.slot === 'title' && c.earned && !c.owner);
      if (!list.length) return null;
      const known = new Map((codes.titles ?? []).map((t) => [t.id, t]));
      const got = list.filter((c) => owns('title', c.id)).length;
      return h(
        'div.ttl-earn',
        h('div.ttl-earn-head', icon('gift'), h('b.grow', 'Do zdobycia'), h('small', h('span', 'Tych nie da się kupić – dostajesz je za to, co robisz.'), ' ', h('b', `${got} / ${list.length}`))),
        h(
          'div.ttl-earn-grid',
          list.map((c) => {
            const t = known.get(c.id);
            const own = owns('title', c.id);
            const active = current === c.id;
            const part = own ? 1 : t ? t.have / t.need : 0;
            const el = h(
              `button.ttl-goal${own ? '.done' : ''}${active ? '.on' : ''}`,
              { type: 'button', 'data-cosmetic': c.id, disabled: !own, 'aria-pressed': String(active), title: own ? (active ? 'To jest teraz wybrane' : 'Zdobyty – kliknij, żeby założyć') : 'Jeszcze nie zdobyty', onclick: () => own && !active && wear(el, c.id) },
              HS.shopUi.titlePic(c.id, c.name),
              h('span.ttl-how', t?.how || HOW_TITLE[c.id] || ''),
              h('span.ttl-bar', { 'aria-hidden': 'true' }, h('i', { style: { '--part': part.toFixed(3) } })),
              active ? HS.chip('Wybrane', 'gold', 'check') : own ? h('small.ok', icon('check'), h('span', 'Zdobyty – załóż')) : h('small', t ? (t.need > 1 ? `${fmt.num(t.have)} / ${fmt.num(t.need)}` : h('span', 'Jeszcze nie')) : h('span', 'Jeszcze nie')),
            );
            return el;
          }),
        ),
      );
    }

    /* ── Emotki: the wheel of the game (H) – a few for everybody, Hammer+'s set with Hammer+, the rest bought one by one ── */
    /**
     * The window of an emote: the player's own skin playing it (a duo emote with Hammer Bot) and how it is played in
     * the game. A locked emote that the Sklep sells opens the Sklep's window instead (the same stage, with the price).
     */
    function emoteDialog(id, name, own, how) {
      const duo = HS.shopUi.DUO_EMOTES.has(id);
      const close = h('button.btn', { type: 'button' }, 'Zamknij');
      const plusBtn = own ? null : h('button.btn.primary', { type: 'button' }, icon('crown'), 'Zobacz Hammer+');
      const m = HS.modal({
        title: name,
        icon: 'smile',
        wide: true,
        body: h(
          'div.shop-buy.emote-view',
          HS.shopUi.emoteStage(id),
          h(
            'div.shop-buy-info',
            h('h3', name),
            h('div.shop-buy-chips', HS.chip(duo ? 'Emotka w duecie' : 'Emotka', 'accent', 'smile'), HS.chip(how, own ? null : 'gold', own ? 'check' : 'crown')),
            h('p.hint', HS.shopUi.emoteAbout(id)),
            own
              ? h('div.shop-buy-own', icon('check-circle'), h('div', h('b', 'Masz ją'), h('small', 'Zagrasz ją w grze – klawisz H')))
              : h('div.shop-buy-own.plus', icon('crown'), h('div', h('b', 'Emotka Hammer+'), h('small', 'Dostajesz ją razem z Hammer+.'))),
          ),
        ),
        foot: h('div.shop-buy-foot', close, plusBtn),
      });
      close.onclick = () => m.close();
      if (plusBtn) plusBtn.onclick = () => (m.close(), HS.go('plus'));
    }

    function emotesCard() {
      const plus = HS.plusOn();
      const mine = codes.unlocked?.emotes ?? [];
      // the figures on the tiles wear the skin this page already shows (the Sklep's plain figure when there is none)
      const plain = HS.shopUi.mannequin();
      const figSkin = { src: data.skin?.dataUrl ?? data.skin?.url ?? plain, slim: Boolean(data.skin) && data.skin.variant === 'slim', fallback: plain };
      let have = 0;
      const tile = (id, [name, ico], free) => {
        const viaPlus = plus && inSet(codes.plusSet?.emotes, id);
        const own = free || viaPlus || mine.includes(id);
        if (own) have += 1;
        const key = `emote/${id}`;
        const how = free ? 'Za darmo' : mine.includes(id) ? (codes.items.some((i) => i.shop && i.type === 'emote' && i.emote === id) ? 'Kupiona' : 'Z kodu') : 'Hammer+';
        const ico2 = h('span.hemote-ico', icon(ico), own ? null : h('span.hcos-lock', { 'aria-hidden': 'true' }, icon('lock')));
        HS.emoteFigure?.into(ico2, id, { skin: figSkin, width: 92, height: 80 });
        return h(
          `button.hemote${own ? '' : '.locked'}${!own && closedEdition(key) ? '.closed' : ''}${free ? '.free' : ''}`,
          { type: 'button', 'data-emote': id, title: editionOfTile(key, own) ?? (own ? 'Kliknij, żeby zobaczyć, jak ją grasz' : inSet(codes.plusSet?.emotes, id) ? 'Emotka Hammer+ – kliknij, żeby zobaczyć' : 'Emotka ze Sklepu – kliknij, żeby zobaczyć'), onclick: () => (own || !(shopEntry(key) || closedEdition(key)) ? emoteDialog(id, name, own, how) : openLocked(key)) },
          ico2,
          h('b.ellipsis', name),
          HS.shopUi.DUO_EMOTES.has(id) ? HS.shopUi.duoMark() : null,
          own ? ownSub(key, how) : lockedSub(key),
          editionMark(key, !own),
        );
      };
      const tiles = [...Object.entries(FREE_EMOTES).map(([id, e]) => tile(id, e, true)), ...Object.entries(HS.shopUi.EMOTES).map(([id, e]) => tile(id, e, false))];
      return h(
        'section.card.emotes-card',
        h('div.card-head', icon('smile'), h('h2.grow', 'Emotki'), h('span.dim', { style: { fontSize: '12.5px' } }, h('span', 'Masz'), ` ${have} / ${tiles.length}`), h('span.code-key', { title: 'Koło emotek w grze' }, 'H')),
        h('div.hemote-grid', tiles),
        have < tiles.length ? unlockBar() : null,
        h('p.hint', { style: { marginTop: '12px' } }, h('span', 'Kliknij emotkę, żeby zobaczyć, jak gra ją Twoja postać.'), ' ', h('span', 'Emotki odpalasz w grze: przytrzymaj H i wybierz z koła (Hammer Client). Widzą je gracze, którzy też mają Hammer Client – z gitarą, rękawicami i efektami.')),
        h('p.hint', h('span', 'Emotki w duecie gracie we dwoje: stań przy graczu z Hammer Client, spójrz na niego i wybierz emotkę na stronie „W duecie” – on przyjmuje klawiszem U.'), ' ', h('span', 'Piątka jest za darmo dla wszystkich.')),
      );
    }

    /* ── „Mam kod”: Przedmioty na kod – what the owner hands out with a code (codeitems.js) ── */
    /** „OG #3 z 50” – the number the account got (and of how many) of an OG item. */
    function ogLabel(item) {
      return item.n ? (item.total ? `OG #${item.n} z ${item.total}` : `OG #${item.n}`) : 'OG';
    }
    const untilLabel = (item) => (item.until ? `do ${fmt.date(item.until)}` : 'na zawsze');
    /** A small picture of an item: the cape's face, the skin, the cosmetic's tile picture, a smile for an emote. */
    function itemPic(item, size = 56) {
      if (item.type === 'cape') return item.image ? HS.capeView(item.image, size) : h('div.none', icon('crown'));
      if (item.type === 'skin') return item.image ? HS.skinView(item.image, { slim: item.variant === 'slim', height: size }) : h('div.none', icon('shirt'));
      if (item.type === 'cosmetic' && item.slot === 'cape') {
        if (HS.capeDesign.isMaker(item.ref)) return HS.capeDesign.makerPic(item.ref, size - 6);
        const cape = hammer.capes.find((c) => c.id === item.ref);
        return HS.capeView(`assets/capes/${item.ref}.png`, size, { frames: cape?.frames ?? 1, fps: cape?.fps ?? 10 });
      }
      if (item.type === 'cosmetic' && HS.shopUi.ITEM_KINDS.includes(item.slot)) return HS.shopUi.itemSkinPic(looks.items.find((c) => c.slot === item.slot && c.id === item.ref) ?? { id: item.ref });
      if (item.type === 'cosmetic' && HS.shopUi.KINDS_OF_STYLE.includes(item.slot)) return item.slot === 'title' ? HS.shopUi.titlePic(item.ref, item.name) : HS.shopUi.stylePic(item.slot, item.ref);
      if (item.type === 'cosmetic') return h(`div.code-cos${item.slot === 'pet' ? '.pet' : ''}`, h('img', { src: `assets/cosmetics/${item.ref}-${BACK_PICS.includes(item.slot) ? 'back' : 'front'}.png`, alt: '', draggable: 'false' }));
      if (item.type === 'sky') return h('div.none.code-emote', icon('cloud-sun'));
      return h('div.none.code-emote', icon(HS.shopUi.EMOTES[item.emote]?.[1] ?? 'smile'));
    }
    /** What the item is: „Peleryna z obrazka”, „Skórka – smukła”, „Tytuł nad nickiem”, „Koszulka / bluza”, „Emotka”. */
    function itemKind(item) {
      if (item.type === 'cape') return 'Peleryna z obrazka';
      if (item.type === 'skin') return item.variant === 'slim' ? 'Skórka – smukła' : 'Skórka';
      if (item.type === 'cosmetic' && item.slot === 'cape') return HS.capeDesign.isMaker(item.ref) ? 'Twoja własna peleryna' : 'Peleryna Hammer+';
      if (item.type === 'cosmetic') return HS.shopUi.kindLabel({ kind: item.slot }); // the Sklep's own names, one for every place
      return item.type === 'sky' ? 'Niebo Hammer+' : 'Emotka Hammer+';
    }
    /** Is it on the player now? (A skin cannot be told apart once it is on the account – it always offers „Załóż”.) */
    function itemWorn(item) {
      if (item.type === 'cape') return hammer.on && hammer.selected === item.cape;
      if (item.type === 'cosmetic' && item.slot === 'cape') return hammer.on && hammer.selected === item.ref;
      if (item.type === 'cosmetic') return looks[item.slot] === item.ref;
      return false;
    }
    /** Capes and cosmetics again – what a code gives changes both. */
    async function reloadLooks() {
      const [capes, cosmetics] = await Promise.all([api.plus.capes().catch(() => null), api.plus.cosmetics().catch(() => null)]);
      if (capes) hammer = { ...hammer, ...capes };
      if (cosmetics) looks = { ...looks, ...cosmetics };
    }
    /** Puts an item on: a cape, a cosmetic or a skin (onto the account – the page loads again). */
    async function wearItem(item) {
      // Kreator peleryny and one's own picture have nothing to put on until there is a design / a picture
      if (item.type === 'cosmetic' && item.slot === 'cape' && item.ref === 'design' && !hammer.design) return Boolean(await HS.openCapeDesigner({ onDone: afterShop }));
      if (item.type === 'cosmetic' && item.slot === 'cape' && item.ref === 'custom' && !hammer.custom) {
        const picked = await attempt(() => api.plus.pickCape(), 'Twoja peleryna jest gotowa.');
        if (picked) await afterShop();
        return Boolean(picked);
      }
      const res = await attempt(() => api.codes.wear(item.id));
      if (!res) return false;
      if (res.kind === 'skin') {
        HS.toast('ok', `Założono skórkę „${item.name}”.`);
        await show(res.res);
        return true;
      }
      if (res.kind === 'spray') {
        HS.toast('info', HS.shopUi.SPRAY_HOW);
        return true;
      }
      if (res.kind === 'emote') {
        HS.toast('info', item.type === 'sky' ? 'Niebo wybierzesz w grze: Hammer Client → Świat → Niebo.' : 'Emotkę użyjesz w grze – wciśnij H w Hammer Client.');
        return true;
      }
      if (res.kind === 'cape') capeNote = res.res?.note ?? null;
      if (res.kind === 'cosmetic') lookNote = res.res?.note ?? null;
      await reloadLooks();
      HS.toast('ok', `Założono „${item.name}”.`);
      draw();
      return true;
    }
    /** The window after a code worked: the item, big, with its OG number – and „Załóż teraz”. */
    function gotDialog(item, already) {
      const wearable = item.type !== 'emote' && item.type !== 'sky' && item.slot !== 'spray';
      const put = h('button.btn.primary', { type: 'button' }, icon(item.type === 'skin' ? 'shirt' : 'check'), item.type === 'skin' ? 'Załóż skórkę' : 'Załóż teraz');
      const m = HS.modal({
        title: already ? 'Ten przedmiot już masz' : 'Masz nowy przedmiot!',
        icon: 'key',
        body: h(
          'div.code-got',
          h(`div.code-got-pic${item.og ? '.og' : ''}`, h('span.code-got-glow', { 'aria-hidden': 'true' }), itemPic(item, item.type === 'skin' ? 136 : 112)),
          h(
            'div.code-got-text',
            h('b.code-got-name', item.name),
            h('div.code-got-chips', HS.chip(itemKind(item), 'accent', item.type === 'skin' ? 'shirt' : item.type === 'emote' ? 'smile' : 'sparkles'), item.og ? HS.chip(ogLabel(item), 'gold', 'gem') : null, item.limited ? HS.chip('Edycja limitowana', 'gold', 'clock') : null, HS.chip(untilLabel(item), null, 'clock')),
            item.description ? h('p.code-got-desc', item.description) : null,
            h('p.hint', item.type === 'skin' ? 'Skórka trafi na Twoje konto Microsoft i do „Twoich skórek” – zobaczą ją wszyscy gracze.' : item.type === 'sky' ? 'Niebo wybierzesz w grze: Hammer Client → Świat → Niebo. Widzisz je tylko Ty.' : item.slot === 'spray' ? HS.shopUi.SPRAY_HOW : item.type === 'emote' ? 'Emotkę odpalisz w grze klawiszem H (koło emotek) – widzą ją gracze z Hammer Client.' : 'Rysuje go Hammer Client – widzisz go Ty i gracze, którzy też mają Hammer Client. Nie potrzebujesz do tego Hammer+.'),
          ),
        ),
        foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, wearable ? 'Później' : 'Super!'), wearable ? put : null],
      });
      put.onclick = () =>
        HS.busy(put, async () => {
          if (await wearItem(item)) m.close();
        });
    }

    /** The wardrobe's tab of a thing from a gift code. */
    const giftTab = (t) => (t?.kind === 'cape' ? 'capes' : t?.kind === 'emote' ? 'emotes' : HS.shopUi.ITEM_KINDS.includes(t?.kind) ? 'items' : HS.shopUi.KINDS_OF_STYLE.includes(t?.kind) ? 'styles' : SLOTS.some(([id]) => id === t?.kind) ? 'extras' : 'codes');
    /** A gift code's item on a code, drawn like the „Mam kod” list draws it (its picture is stored by now). */
    function giftPicture(t) {
      if (t.kind !== 'item') return null;
      const item = codes.items.find((i) => i.id === t.id);
      return item ? itemPic(item, 52) : null;
    }

    function codesCard() {
      const input = h('input.input.code-input', { maxLength: 24, placeholder: 'np. TEST2026', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Kod na przedmiot' });
      input.addEventListener('input', () => {
        // a Hammer+ code (HP1.…) goes in the Sklep's own „Mam kod” (views/shopplus.js – the owner, 19 December)
        if (/^hp1\./i.test(input.value)) {
          input.value = '';
          HS.toast('info', 'To kod Hammer+ – wpisz go w Sklep → „Hammer+ i młotki” → „Mam kod”.', 9000);
          return;
        }
        const at = input.selectionStart;
        input.value = input.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        input.setSelectionRange(at, at);
      });
      const go = h('button.btn.primary', { type: 'submit' }, icon('key'), 'Odbierz');
      const form = h('form.code-redeem', input, go);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!input.value.trim()) return input.focus();
        HS.busy(go, async () => {
          const res = await attempt(() => api.codes.redeem(input.value));
          if (!res) return;
          codes = { ...codes, items: res.items, unlocked: res.unlocked, titles: res.titles ?? codes.titles, plusSet: res.plusSet ?? codes.plusSet, plusPercent: res.plusPercent ?? codes.plusPercent };
          await reloadLooks();
          draw();
          // a gift code („Kod-prezent”): młotki, Hammer+ and looks in one window; items on a code with their own pictures.
          // (Hammer+ switched on by it draws this page anew meanwhile – „Do szafy” opens the page that is shown now.)
          if (res.gift) HS.codeGift.show(res.gift, { picture: giftPicture, onWardrobe: (t) => HS.skinUi.open(giftTab(t)) });
          else if (res.item) gotDialog(res.item, res.already);
        });
        return undefined;
      });
      const list = codes.items.filter((i) => !i.shop && !i.earned); // (what was bought in the Sklep, or earned, shows as open tiles in its own tab)
      return h(
        'section.card.codes-card',
        h('span.codes-shine', { 'aria-hidden': 'true' }),
        h('div.card-head', icon('key'), h('h2.grow', 'Mam kod'), list.length ? h('span.dim', { style: { fontSize: '12.5px' } }, fmt.count(list.length, 'przedmiot', 'przedmioty', 'przedmiotów')) : null),
        h(
          'div.codes-body',
          h('div.codes-enter', h('p.codes-lead', 'Kod od twórcy, z konkursu albo z Discorda? Wpisz go – tytuł, wejście, graffiti, ubranie, peleryna, skórka albo emotka trafią prosto do Ciebie. Kod-prezent daje też młotki i Hammer+.'), form),
          list.length
          ? h(
              'div.code-items',
              list.map((item) => {
                const on = itemWorn(item);
                const act = item.type === 'emote'
                  ? h('span.code-key', { title: 'Koło emotek w grze' }, 'H')
                  : item.slot === 'spray'
                    ? h('span.code-key', { title: 'Malujesz w grze – spójrz na ścianę albo pod siebie i wciśnij V albo H → „Graffiti”' }, 'V')
                  : item.type === 'sky'
                    ? h('span.code-key', { title: 'Wybierasz w grze: Hammer Client → Świat → Niebo' }, icon('cloud-sun'))
                  : on
                    ? h('span.code-on', { title: 'Na sobie', 'aria-label': 'Na sobie' }, icon('check'))
                    : h('button.btn.sm', { type: 'button', title: `Załóż „${item.name}”`, onclick: (e) => HS.busy(e.currentTarget, () => wearItem(item)) }, 'Załóż');
                return h(
                  `div.code-item${item.og ? '.og' : ''}${on ? '.on' : ''}`,
                  { 'data-item': item.id },
                  h('div.code-pic', itemPic(item, 44)),
                  h('div.code-info', h('b.ellipsis', item.name), h('small.ellipsis', h('span', itemKind(item)), ' · ', h('span', untilLabel(item))), item.limited ? h('small.lim-line', { title: ownEdition(item) }, icon('clock'), h('span', 'Edycja limitowana'), item.at ? h('span', `od ${fmt.day(item.at)}`) : null) : null, item.og ? h('span.og-badge', icon('gem'), ogLabel(item)) : null),
                  act,
                );
              }),
            )
          : h('p.hint.codes-empty', 'Tu pojawią się przedmioty z kodów. Działają bez Hammer+ – część z nich to edycje OG z numerem.'),
        ),
      );
    }

    function draw() {
      if (!data) return;
      if (!TABS.some(([id]) => id === tab)) tab = 'skins';
      const wallet = HS.shopUi.current();
      const held = codes.items.filter((i) => !i.shop && !i.earned).length;
      const bar = h(
        'div.wr-bar',
        h(
          'div.wr-tabs',
          { role: 'tablist', 'aria-label': 'Szafa' },
          TABS.map(([id, label, ic]) => h(`button.wr-tab${tab === id ? '.on' : ''}`, { type: 'button', role: 'tab', 'aria-selected': String(tab === id), 'data-tab': id, onclick: () => ((tab = id), draw()) }, id === 'items' ? HS.shopUi.itemMark() : icon(ic), h('span', label), id === 'codes' && held ? h('i', String(held)) : null)),
        ),
      );
      // The way to the Sklep (with the wallet) sits in the page's head, next to „Odśwież”.
      if (shopBtn) clear(shopBtn, icon('store'), h('span', 'Sklep'), wallet ? HS.shopUi.coins(wallet.hammers) : null, icon('chevron-right'));
      const pane = tab === 'capes' ? [capesCard()] : tab === 'extras' ? [cosmeticsCard()] : tab === 'items' ? [itemsCard()] : tab === 'styles' ? [stylesCard()] : tab === 'effects' ? [HS.effectsUi.card(() => alive && draw())] : tab === 'emotes' ? [emotesCard()] : tab === 'codes' ? [codesCard()] : [libraryCard(), outfitsCard()];
      const wrap = h('div.skin-page', skinCard(), h('div.wardrobe', bar, h('div.grid.wr-pane', { 'data-pane': tab }, pane)));
      // A skin file dropped anywhere on the page.
      let depth = 0;
      wrap.addEventListener('dragenter', (e) => (e.preventDefault(), depth++, wrap.classList.add('dragging')));
      wrap.addEventListener('dragover', (e) => e.preventDefault());
      wrap.addEventListener('dragleave', () => --depth <= 0 && ((depth = 0), wrap.classList.remove('dragging')));
      wrap.addEventListener('drop', async (e) => {
        e.preventDefault();
        depth = 0;
        wrap.classList.remove('dragging');
        const file = e.dataTransfer?.files?.[0];
        if (!file) return;
        if (!/\.png$/i.test(file.name) || file.size > 1024 * 1024) return HS.toast('warning', 'Upuść plik PNG ze skórką (64×64 pikseli).');
        const dataUrl = await attempt(() => readFile(file));
        if (dataUrl) uploadDialog({ name: file.name.replace(/\.png$/i, '').slice(0, 40), dataUrl }, show);
        return undefined;
      });
      clear(body, wrap);
    }

    // Which account (and whether it is signed in) the page was loaded for – it loads again only when that changes.
    const accountKey = () => `${state.account?.id ?? ''}|${state.account?.needsLogin ? 'expired' : 'ok'}`;
    let loadedFor = null;
    async function load() {
      const account = state.account;
      const my = ++run;
      loadedFor = accountKey();
      data = null;
      if (!account) return needLogin('Zaloguj się, żeby zmienić skórkę', 'Skórka należy do konta Microsoft – po zalogowaniu zobaczysz ją tutaj i zmienisz jednym kliknięciem.');
      if (account.needsLogin) return needLogin('Sesja wygasła', `Zaloguj się ponownie na konto ${account.name}, żeby zobaczyć i zmienić skórkę.`);
      clear(body, h('div.skin-page', h('div.skeleton', { style: { height: '470px' } }), h('div.grid', h('div.skeleton', { style: { height: '250px' } }), h('div.skeleton', { style: { height: '140px' } }))));
      try {
        const [res, capes, cosmetics, held] = await Promise.all([api.skins.get(), api.plus.capes().catch(() => ({ capes: [], selected: '', on: true, lastMojang: '', custom: null, plus: false })), api.plus.cosmetics().catch(() => null), api.codes.state().catch(() => null), HS.effectsUi.load()]);
        if (my !== run || !alive) return undefined;
        data = { outfits: [], ...res };
        hammer = { ...hammer, ...capes };
        if (cosmetics) looks = { ...looks, ...cosmetics };
        if (held) codes = held;
        draw();
        HS.shopUi.load().catch(() => {}); // the prices behind the locks (quiet: without the Sklep the locks lead to Hammer+)
        // What the account holds through codes, asked again in the background (an item the owner took back, a new picture).
        api.codes
          .refresh()
          .then(async (fresh) => {
            if (my !== run || !alive || !fresh || JSON.stringify(fresh) === JSON.stringify(codes)) return;
            codes = fresh;
            await reloadLooks();
            if (my === run && alive) draw();
          })
          .catch(() => {});
        // The head in the sidebar follows a skin changed somewhere else (minecraft.net, the official launcher).
        if ((account.skinUrl ?? null) !== (res.skin?.url ?? null)) state.refreshAccounts().catch(() => {});
      } catch (err) {
        if (my !== run || !alive) return undefined;
        clear(body, h('div.card', HS.empty('warning', 'Nie udało się wczytać skórki', err.message, h('div.row', h('button.btn', { onclick: load }, icon('refresh'), 'Spróbuj ponownie'), /zaloguj/i.test(err.message) ? h('button.btn.primary', { onclick: () => HS.login() }, icon('user-plus'), 'Zaloguj się') : null))));
        if (/zaloguj/i.test(err.message)) state.refreshAccounts().catch(() => {});
      }
      return undefined;
    }

    shopBtn = h('button.wr-shop', { type: 'button', title: 'Sklep – nowe rzeczy za młotki', onclick: () => HS.go('shop') }, icon('store'), h('span', 'Sklep'), icon('chevron-right'));
    clear(
      root,
      h(
        'div.page',
        h(
          'div.page-head',
          h('div', h('h1', HS.pageMark('shirt'), 'Skórka'), h('p', 'Skórka, peleryna, dodatki, przedmioty, styl, efekty i emotki Twojej postaci – wszystko w jednym miejscu.')),
          h('div.actions', shopBtn, h('button.btn.icon', { title: 'Odśwież', 'aria-label': 'Odśwież skórkę', onclick: () => load() }, icon('refresh'))),
        ),
        body,
      ),
    );
    load();

    // Another account was picked, or the player signed in again → that account's skin.
    const off = bus.on('accounts', () => {
      if (accountKey() !== loadedFor) load();
    });
    // The Sklep answered (the prices, the wallet): drawn again – but never under a code that is being typed.
    const offShop = bus.on('hammers', () => {
      if (data && !body.contains(document.activeElement?.closest?.('input, textarea') ?? null)) draw();
    });
    // „Prezent dla Ciebie!” (views/codegift.js): what the team gave is on the shelves at once.
    const offCodes = bus.on('codes', async () => {
      const held = data && (await api.codes.state().catch(() => null));
      if (!held || !alive) return;
      codes = held;
      await reloadLooks();
      if (alive) draw();
    });
    // A limited edition has just started or ended (js/limited.js): its tile says so at once.
    const offLimited = bus.on('limited', () => {
      if (data && !body.contains(document.activeElement?.closest?.('input, textarea') ?? null)) draw();
    });
    // An effect changed in the game's own panel while this page is open.
    const offEffects = bus.on('effects', () => data && draw());
    return () => {
      alive = false;
      run += 1;
      off();
      offEffects();
      offShop();
      offLimited();
      offCodes();
    };
  }

  HS.views.skin = { title: 'Skórka', icon: 'shirt', render };
  /** Opens the wardrobe on a tab (and a place of Dodatki, or an item of Przedmioty): HS.skinUi.open('extras', 'pet'), open('items', 'bow'). */
  HS.skinUi = { open: (to, place) => ((tab = to), to === 'items' ? (itemSlot = place ?? itemSlot) : to === 'styles' ? (styleSlot = place ?? styleSlot) : to === 'effects' ? HS.effectsUi.open(place) : (slot = place ?? slot), HS.go('skin')) };
})();
