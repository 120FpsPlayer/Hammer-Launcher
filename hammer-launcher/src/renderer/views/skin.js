'use strict';
/* Szafa (page id `skin`) – the player's wardrobe. The player themselves stand on the podium of the room, live in 3D, with
   everything they wear (js/figure3d.js); a glass panel beside them holds one kind of thing at a time, in calm tabs:
     Skórki   – the library of skins used before; a new one, the default one,
     Peleryny – the account's Mojang capes, the Hammer capes, Kreator peleryny, one's own picture and the on/off switch,
     Ubrania, Dodatki, Poświata – what Hammer Client draws on the player, one place at a time,
     Przedmioty – how the sword, the pickaxe, the bow, the shield, the axe, the trident and the fishing rod look in the hand,
     Styl     – how one walks and how one stands (worn), one's graffiti and the emotes of the wheel in the game, played by the figure itself,
     Efekty   – what one sees on one's own screen: kill and hit effects, the sword trail … (views/effects.js), and – as the owner
                asked on 29 December – the title over the nickname (some are earned, not bought) and the entrance to a server. What
                is picked there is seen on the figure or beside it: „Energia” runs round it on every tab (js/figurefx.js),
   and behind the key beside the search „Mam kod” – Przedmioty na kod: what the owner hands out with a code (codeitems.js), worn without Hammer+.
   A thing under the mouse is on the figure at once (nothing is saved); a click puts it on. The dock at the foot of the
   window: „Na sobie” – everything worn, a click opens its place, the cross takes it off –, „Zestawy” (one's own and the ready ones) and „Zapisz
   zestaw” (Hammer+: a skin with everything worn under one name). Szukaj goes over every kind; „Tylko moje” hides the rest.

   An active Hammer+ wears everything but titles, limited things and what a season gives (`inPlus` / `plusSet` from the main
   process, plusset.js) – while it runs; „Kup na zawsze” buys such a thing for good. A thing the player may not wear is
   dark with a lock and its price in młotki: a click opens the Sklep's window for it (views/shop.js). What a season gave is
   shown only to who has it. Every key is '<slot>/<id>': things of a season share an id across slots. */

(() => {
  const { api, h, clear, icon, fmt, bus, state, attempt } = HS;

  const MODELS = [
    { value: 'classic', label: 'Klasyczny', hint: 'szerokie ręce (Steve)' },
    { value: 'slim', label: 'Smukły', hint: 'wąskie ręce (Alex)' },
  ];
  /** The wardrobe's tabs: [id, label, icon]. */
  const TABS = [['skins', 'Skórki', 'user'], ['capes', 'Peleryny', 'crown'], ['clothes', 'Ubrania', 'shirt'], ['extras', 'Dodatki', 'feather'], ['glow', 'Poświata', 'sparkles'], ['items', 'Przedmioty', 'hammer'], ['styles', 'Styl', 'brush'], ['effects', 'Efekty', 'fire']];
  /** The places on the figure: [slot, title, „without” label, icon, tab]. */
  const SLOTS = [
    ['shirt', 'Koszulka', 'Bez koszulki', 'shirt', 'clothes'], ['pants', 'Spodnie', 'Bez spodni', 'walk', 'clothes'], ['shoes', 'Buty', 'Bez butów', 'run', 'clothes'],
    ['hands', 'Na dłonie', 'Nic na dłoniach', 'hand', 'clothes'],
    ['wings', 'Skrzydła', 'Bez skrzydeł', 'feather', 'extras'], ['hat', 'Czapka', 'Bez czapki', 'hat-wizard', 'extras'], ['face', 'Na twarz', 'Nic na twarzy', 'eye', 'extras'], ['neck', 'Na szyję', 'Nic na szyi', 'medal', 'extras'], ['back', 'Na plecy', 'Nic na plecach', 'bag', 'extras'],
    ['pet', 'Zwierzak', 'Bez zwierzaka', 'paw', 'extras'],
    // „W drodze” (2.1.2, the owner: „elytra, koń, łódka”): seen when one flies, sails and rides
    ['elytra', 'Elytra', 'Zwykła elytra', 'elytra', 'extras'], ['boat', 'Łódka', 'Zwykła łódka', 'boat', 'extras'], ['horse', 'Koń', 'Zwykły koń', 'horse', 'extras'],
    ['halo', 'Aureola', 'Bez aureoli', 'ring', 'glow'], ['aura', 'Aura', 'Bez aury', 'sun', 'glow'], ['trail', 'Smuga', 'Bez smugi', 'wind', 'glow'],
  ];
  /** Przedmioty, one item in the hand each: [slot, title, „plain” label, what the skin covers]. */
  const ITEM_SLOTS = [
    ['sword', 'Miecz', 'Zwykły miecz', 'Działa na każdy miecz: drewniany, kamienny, żelazny, złoty, diamentowy i netherytowy.'],
    ['pickaxe', 'Kilof', 'Zwykły kilof', 'Działa na każdy kilof: drewniany, kamienny, żelazny, złoty, diamentowy i netherytowy.'],
    ['axe', 'Siekiera', 'Zwykła siekiera', 'Działa na każdą siekierę: drewnianą, kamienną, żelazną, złotą, diamentową i netherytową.'],
    ['bow', 'Łuk', 'Zwykły łuk', 'Łuk wygląda tak również wtedy, gdy go naciągasz.'],
    ['shield', 'Tarcza', 'Zwykła tarcza', 'Tarcza wygląda tak również wtedy, gdy się zasłaniasz. Tarcza z własnym wzorem z krosna zostaje bez zmian.'],
    ['trident', 'Trójząb', 'Zwykły trójząb', 'Trójząb wygląda tak w Twojej ręce – także przed rzutem.'],
    ['rod', 'Wędka', 'Zwykła wędka', 'Wędka wygląda tak również wtedy, gdy ją zarzucisz.'],
  ];
  /** Styl: [place, title, the key in the game, what that key is]. The walk and the pose are worn; the other two are played in the game – here one sees what one has. */
  const STYLE_SLOTS = [
    ['walk', 'Chód'],
    ['pose', 'Poza'],
    ['spray', 'Graffiti', 'V', 'Graffiti w grze'],
    ['emote', 'Emotki', 'H', 'Koło emotek w grze'],
  ];
  /** The worn places of „Styl”: slot → [„without” label, what it does]. */
  const MOVE_SLOTS = {
    walk: ['Zwykły chód', 'Tak chodzi i biega Twoja postać. To tylko wygląd: prędkość i hitbox zostają takie same, a cios, łuk, tarcza i jedzenie zawsze wyglądają jak w grze.'],
    pose: ['Zwykła postawa', 'Tak stoi Twoja postać, kiedy nic nie robisz. Z pierwszym krokiem, ciosem albo trafieniem poza od razu znika.'],
  };
  /** The two places of „Efekty” that are worn: slot → [„without” label, what it does]. */
  const LOOK_SLOTS = {
    title: ['Bez tytułu', 'Tytuł stoi nad Twoim nickiem. U siebie zobaczysz go w widoku F5.'],
    entrance: ['Zwykłe wejście', 'Efekt odpala się tam, gdzie stoisz, sekundę po wejściu na serwer.'],
  };
  /** What the titles to earn ask for – the website's own words (hammershop-bot/src/web/titles.js), for a launcher that did not reach it yet. */
  const HOW_TITLE = {
    title_og: 'Zaloguj się w Hammer Launcherze przed 2027 rokiem', title_regular: 'Zagraj 10 godzin z Hammer Launcherem', title_veteran: 'Zagraj 100 godzin z Hammer Launcherem', title_nolife: 'Zagraj 500 godzin z Hammer Launcherem',
    title_recruiter: 'Zaproś 5 znajomych – liczy się znajomy, który zagra', title_photographer: 'Miej 3 zrzuty ekranu w galerii na stronie', title_champion: 'Wygraj konkurs na zrzut ekranu', title_creator: 'Miej własny kod twórcy',
  };
  /** One line about a place, under its things. */
  const ABOUT = {
    wings: 'Skrzydła machają na plecach – widać je też, kiedy lecisz na elytrze.',
    halo: 'Aureola unosi się nad głową – nad czapką też.',
    hat: 'Czapka siedzi na głowie Twojej skórki.',
    pet: 'Jedne zwierzaki chodzą za Tobą po ziemi, drugie latają przy Twojej głowie.',
    trail: 'Smuga ciągnie się za Tobą, kiedy idziesz – najlepiej widać ją w widoku z tyłu (F5).',
    shirt: 'Koszulki, bluzy i kurtki leżą na tułowiu i rękach Twojej skórki – pasują do szerokich i wąskich rąk, a zbroja zakłada się na wierzch.',
    pants: 'Spodnie leżą na nogach Twojej skórki – ruszają się razem z nimi, także w emotkach.',
    shoes: 'Buty siedzą na stopach Twojej skórki – pod butami ze zbroi ich nie widać.',
    hands: 'Rękawiczki, bransolety i zegarki siedzą na dłoniach i nadgarstkach – pasują do szerokich i wąskich rąk, także na rękawie bluzy.',
    neck: 'Szaliki, łańcuchy i krawaty wiszą na szyi, na wierzchu koszulki – pod napierśnikiem ich nie widać.',
    face: 'Okulary i maski siedzą na twarzy – pod hełmem ich nie widać.',
    back: 'Plecak, miecz albo gitara wiszą na plecach – z elytrą ich nie widać.',
    aura: 'Aura krąży wokół Ciebie – najlepiej widać ją w widoku z tyłu (F5).',
    elytra: 'Tak wygląda Twoja elytra – złożona na plecach i rozłożona w locie. Zakładasz w grze zwykłą elytrę, a z nią widać to zamiast elytry Twojej peleryny.',
    boat: 'Stoi wokół łódki, tratwy i łódki ze skrzynią, kiedy to Ty wiosłujesz. To tylko wygląd: łódka pływa jak zawsze i niczego Ci nie zasłania.',
    horse: 'Leży na koniu, ośle, mule i koniu szkielecie, kiedy na nim jedziesz. To tylko wygląd: koń biega i skacze jak zawsze.',
  };
  const PUT_ON = {
    elytra: 'Gotowe – tak wygląda Twoja elytra. Zobaczysz ją w grze w widoku F5.', boat: 'Gotowe – zobaczysz to, gdy wsiądziesz do łódki.', horse: 'Gotowe – zobaczysz to, gdy wsiądziesz na konia.',
    wings: 'Założono skrzydła.', halo: 'Założono aureolę.', hat: 'Założono czapkę.', pet: 'Zwierzak jest przy Tobie.', trail: 'Smuga ciągnie się za Tobą, gdy idziesz – zobaczysz ją w widoku z tyłu (F5), a inni gracze Hammer Client też ją widzą.',
    shirt: 'Ubrano – zobaczysz to w grze w widoku z tyłu (F5).', pants: 'Założono spodnie.', shoes: 'Założono buty.', hands: 'Założono – masz to na dłoniach.', neck: 'Założono – masz to na szyi.', face: 'Założono – masz to na twarzy.', back: 'Założono – masz to na plecach.', aura: 'Aura jest wokół Ciebie – zobaczysz ją w widoku z tyłu (F5).',
    title: 'Tytuł jest nad Twoim nickiem – zobaczysz go w grze w widoku F5.', entrance: 'Gotowe – odpali się, gdy wejdziesz na serwer.',
    walk: 'Gotowe – tak chodzisz w grze. Siebie zobaczysz w widoku F5.', pose: 'Gotowe – tak stoisz w grze. Siebie zobaczysz w widoku F5.',
  };
  const TAKE_OFF = {
    elytra: 'Elytra wygląda znowu zwyczajnie.', boat: 'Łódka wygląda znowu zwyczajnie.', horse: 'Koń wygląda znowu zwyczajnie.',
    wings: 'Zdjęto skrzydła.', halo: 'Zdjęto aureolę.', hat: 'Zdjęto czapkę.', pet: 'Zwierzak odesłany.', trail: 'Zdjęto smugę.',
    shirt: 'Zdjęto koszulkę.', pants: 'Zdjęto spodnie.', shoes: 'Zdjęto buty.', hands: 'Zdjęto to, co było na dłoniach.', neck: 'Zdjęto to, co było na szyi.', face: 'Zdjęto to, co było na twarzy.', back: 'Zdjęto to, co było na plecach.', aura: 'Zdjęto aurę.',
    title: 'Zdjęto tytuł.', entrance: 'Wchodzisz znowu bez efektu.', walk: 'Chodzisz znowu zwyczajnie.', pose: 'Stoisz znowu zwyczajnie.',
  };
  /** The three emotes everybody has: [name, icon] (the Hammer+ ones are in views/shop.js). */
  const FREE_EMOTES = { nod: ['Tak', 'check'], headshake: ['Nie', 'close'], shrug: ['Nie wiem', 'meh'], highfive: ['Piątka', 'hand'], teamhands: ['Ręce na środek', 'hand'] };
  /** Where the moving picture of an effect stands in the room (shares of its picture): on the ledge behind the platform. */
  const LEDGE = { x: 0.42, y: 0.49 };
  /** … and where a boat or a horse stands: on the platform itself, beside the figure. */
  const SHORE = { x: 0.445, y: 0.665 };
  /** The places one sees from behind: the figure turns round for them. */
  const FROM_BEHIND = ['back', 'elytra'];
  /** The places nobody sees on the figure itself: a picture of the thing stands beside it. */
  const RIDES = ['boat', 'horse'];
  const tabOfSlot = (id) => SLOTS.find(([s]) => s === id)?.[4] ?? (ITEM_SLOTS.some(([s]) => s === id) ? 'items' : STYLE_SLOTS.some(([s]) => s === id) ? 'styles' : Object.hasOwn(LOOK_SLOTS, id) ? 'effects' : id === 'cape' ? 'capes' : 'extras');
  /**
   * Where something is asked for by a tab and a place: a place that belongs to one tab leads there whatever tab was named („Styl” →
   * „Tytuł” was moved, „Emotki” were a tab), but „Aura” of „Poświata” and „Energia” of „Efekty” (its id in the game is `aura`) are two things.
   */
  function whither(to, slot = null) {
    if (to === 'emotes') return ['styles', 'emote'];
    if (!slot || (to === 'effects' && HS.effectsUi.known(slot))) return [to, slot];
    const known = [...SLOTS, ...ITEM_SLOTS, ...STYLE_SLOTS].some(([s]) => s === slot) || Object.hasOwn(LOOK_SLOTS, slot);
    return [known ? tabOfSlot(slot) : to, slot];
  }
  /** The open tab and the open place of each – kept while the launcher runs, so coming back lands where one left. */
  let tab = 'extras';
  const place = {
    clothes: 'shirt', extras: 'wings', glow: 'halo', items: 'sword', styles: 'walk',
    // („Efekty” keeps its own: views/effects.js)
    get effects() {
      return HS.effectsUi.now();
    },
    set effects(id) {
      HS.effectsUi.open(id);
    },
  };
  let query = '';
  let mineOnly = false;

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

  /** „Zapisz zestaw”: a name for the skin with everything that is worn now. */
  function outfitDialog(data, picture, onDone) {
    const worn = data.library.find((s) => s.active);
    const cape = data.capes.find((c) => c.active);
    const name = h('input.input', { maxLength: 40, placeholder: 'np. Na PvP' });
    const save = h('button.btn.primary', { type: 'button' }, icon('check'), 'Zapisz zestaw');
    const m = HS.modal({
      title: 'Nowy zestaw',
      icon: 'outfit',
      body: h(
        'div.wd-save',
        h('div.wd-save-pic', picture),
        h('div.form', HS.field('Nazwa zestawu', name), h('p.hint', 'Zapisuje się wszystko, co masz teraz na sobie: skórka, model postaci, peleryna, ubrania, dodatki, przedmioty, tytuł i wejście. Potem zakładasz całość jednym kliknięciem.')),
      ),
      foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj'), save],
    });
    save.onclick = () =>
      HS.busy(save, async () => {
        const list = await attempt(() => api.skins.saveOutfit({ name: name.value, skin: worn.id, variant: data.skin?.variant ?? worn.variant, cape: cape?.id ?? null, capeName: cape?.name ?? '', whole: true }), 'Zestaw zapisany.');
        if (!list) return;
        m.close();
        onDone(list);
      });
    name.addEventListener('keydown', (e) => e.key === 'Enter' && save.click());
    setTimeout(() => name.focus(), 30);
  }

  function render(root) {
    const figureBox = h('div.wd-figure');
    const nameBox = h('div.wd-name');
    const panel = h('section.glass.wd-panel');
    const dock = h('div.dock.glass.wd-dock');
    const page = h('div.page.stage-page.wd-page', figureBox, nameBox, panel, dock);
    let data = null;
    let hammer = { capes: [], selected: '', on: true, lastMojang: '', custom: null, design: '', plus: false }; // Peleryny (api.plus.capes)
    let looks = { items: [], plus: false, owned: {}, inPlus: {} }; // what Hammer Client draws (api.plus.cosmetics): the ids by slot
    let codes = { items: [], unlocked: {}, plusSet: null, titles: [] }; // what the account holds: codes, the Sklep, seasons; plusSet: what Hammer+ gives
    let note = null; // why the picked look is not visible to other players (yet)
    let figure = null; // the 3D view – null on a computer without WebGL
    let forged = null; // what is reforged of what is worn, by slot
    let maxStyles = 3; // how many a thing may have
    let styles = {}; // the styles from the Kuźnia: { '<kind>/<id>': { on, list } } (reforge.js)
    let run = 0;
    let alive = true;

    /* ───────────── the Sklep behind the locks ───────────── */
    /** The Sklep's entry of a thing the player has not bought – null when the Sklep is not loaded or does not sell it. */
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
    /** What the account holds of a thing: the item (a purchase, a code, a season's) – null. */
    const heldItem = (key) => codes.items.find((i) => (i.type === 'cosmetic' ? `${i.slot}/${i.ref}` : i.type === 'emote' ? `emote/${i.emote}` : i.cape) === key) ?? null;
    /* „Edycja limitowana” (js/limited.js): the player's own – a mark and since when; one still to be had – how long */
    const ownEdition = (item) => (item.at ? `Edycja limitowana – masz ją od ${fmt.date(item.at)}` : 'Edycja limitowana');
    function editionMark(key, locked) {
      if (!locked) {
        const item = heldItem(key);
        if (item?.season) return h('span.wd-season', { title: `Z sezonu ${item.season} – nie da się jej już zdobyć` }, icon('gem'), `Sezon ${item.season}`);
        return item?.limited ? h('span.lim-mark.own', { title: ownEdition(item) }, icon('clock'), h('span', 'Limitowana')) : null;
      }
      const edition = HS.shopUi.editionOf(key);
      return edition?.state === 'runs' ? HS.limited.mark(edition.until) : null;
    }
    function editionTitle(key, locked, title) {
      if (!locked) return heldItem(key)?.limited ? ownEdition(heldItem(key)) : title;
      const edition = HS.shopUi.editionOf(key);
      if (!edition) return title;
      const when = HS.limited.moment(edition.until);
      return edition.state === 'over' ? `Edycja limitowana – była do zdobycia do ${when}` : edition.state === 'waits' ? `Edycja limitowana – do zdobycia od ${HS.limited.moment(edition.from)}` : `Edycja limitowana – do zdobycia do ${when}`;
    }
    /** Something was bought (or put on) in the Sklep's window: what the account holds and wears is read again. */
    async function afterShop() {
      const held = await api.codes.state().catch(() => null);
      if (held) codes = held;
      await reloadLooks();
      if (alive) draw();
    }
    /** Does an active Hammer+ give this thing? list: the ids of its kind the main process named – none named: every one. */
    const inSet = (list, id) => !Array.isArray(list) || list.includes(id);

    /* ───────────── one thing of the wardrobe ───────────── */
    /**
     * Every tile is made of one of these: { key '<kind>/<id>', kind, id, name, kindName, own (for good), lent (Hammer+
     * wears it now), free, locked, active, pic(), wear(el), sub?, title? }. The place's „without” tile has id ''.
     */
    const cosName = (c) => HS.shopUi.fullName(c.slot, c);
    const owns = (slot, id) => (looks.owned?.[slot] ?? codes.unlocked?.[slot] ?? []).includes(id);
    function put(el, slot, value) {
      return HS.busy(el, async () => {
        const res = await attempt(() => api.plus.setCosmetic(slot, value));
        if (!res) return;
        looks = { ...looks, ...res };
        note = res.note ?? null;
        const item = ITEM_SLOTS.some(([s]) => s === slot);
        const c = value && looks.items.find((x) => x.slot === slot && x.id === value);
        HS.toast('ok', item ? (c ? `${c.full ?? c.name} jest w Twojej ręce – zobaczysz to w grze z Hammer Client.` : 'W ręce masz znowu zwykły przedmiot.') : value ? PUT_ON[slot] : TAKE_OFF[slot]);
        dressed();
        if (slot === 'walk' && value) stroll();
      });
    }
    function cosmeticThing(c) {
      const slot = c.slot;
      const own = owns(slot, c.id);
      const lent = !own && looks.plus && inSet(looks.inPlus?.[slot], c.id);
      const item = ITEM_SLOTS.some(([s]) => s === slot);
      const moves = Object.hasOwn(MOVE_SLOTS, slot);
      return {
        key: `${slot}/${c.id}`, kind: slot, id: c.id, name: c.name, full: cosName(c), kindName: HS.shopUi.kindLabel({ kind: slot }), own, lent, locked: !own && !lent, active: looks[slot] === c.id,
        cls: item ? 'k-item' : slot === 'title' ? 'k-title' : slot === 'entrance' ? 'k-entrance' : moves ? 'k-emote' : `k-${slot}`,
        pic: () => (item ? HS.shopUi.itemSkinPic(c) : slot === 'title' ? HS.shopUi.titlePic(c.id, c.name) : slot === 'entrance' ? HS.shopUi.entrancePic(c.id) : moves ? movePic(slot, c.id) : slot === 'elytra' ? HS.shopUi.elytraPic(c) : h(`div.wd-cos.${slot}`, h('img', { src: HS.shopUi.cosPic(c), alt: '', draggable: 'false' }))),
        wear: (el) => put(el, slot, c.id),
        sub: c.owner ? 'Tylko Twój' : c.plus ? 'Tylko z Hammer+' : null,
        title: moves ? 'Najedź, żeby zobaczyć to na sobie – kliknij, żeby wybrać' : item ? 'Kliknij, żeby wziąć do ręki' : slot === 'pet' ? 'Kliknij, żeby przywołać zwierzaka' : RIDES.includes(slot) ? 'Kliknij, żeby wybrać' : 'Kliknij, żeby założyć',
      };
    }
    /** The own skin in the middle of a step, or in the pose. */
    function movePic(slot, id) {
      const el = h('span.hemote-ico', icon(slot === 'walk' ? 'walk' : 'person'));
      HS.emoteFigure?.into(el, id, { skin: flatSkin(), width: 104, height: 84 });
      return el;
    }
    function capeThing(c) {
      const own = (hammer.owned ?? []).includes(c.id);
      const lent = !own && !c.free && hammer.plus && inSet(hammer.inPlus, c.id);
      return {
        key: `cape/${c.id}`, kind: 'cape', id: c.id, name: c.name, full: HS.shopUi.fullName('cape', c), kindName: c.frames ? 'Ruchoma peleryna' : 'Peleryna', own, lent, free: c.free, locked: !own && !lent && !c.free, active: worn()?.kind === 'hammer' && worn().id === c.id, cls: 'k-cape', look: c.id,
        pic: () => HS.capeView(`assets/capes/${c.id}.png`, 72, { frames: c.frames ?? 1, fps: c.fps ?? 10 }), wear: (el) => wearHammer(el, c.id, `Założono pelerynę „${c.name}”.`), moving: Boolean(c.frames), title: `Załóż pelerynę „${c.name}”`,
      };
    }
    function emoteThing(id, [name, ico], free) {
      const own = (codes.unlocked?.emotes ?? []).includes(id);
      const lent = !own && !free && looks.plus && inSet(codes.plusSet?.emotes, id);
      return {
        key: `emote/${id}`, kind: 'emote', id, name, full: name, kindName: HS.shopUi.emoteKind(id), own, lent, free, locked: !own && !lent && !free, active: false, cls: 'k-emote', duo: HS.shopUi.DUO_EMOTES.has(id), crew: HS.shopUi.CREW_EMOTES.has(id),
        pic: () => {
          const el = h('span.hemote-ico', icon(ico));
          HS.emoteFigure?.into(el, id, { skin: flatSkin(), width: 104, height: 84 });
          return el;
        },
        wear: () => emoteDialog(id, name, true, free ? 'Za darmo' : own ? ownWord(`emote/${id}`) : 'Hammer+'),
        title: 'Najedź, żeby zobaczyć ją na sobie – kliknij, żeby zobaczyć, jak ją grać',
      };
    }
    function sprayThing(id, name, free) {
      const own = (codes.unlocked?.spray ?? []).includes(id);
      const lent = !own && !free && looks.plus && inSet(codes.plusSet?.spray, id);
      return { key: `spray/${id}`, kind: 'spray', id, name, full: name, kindName: 'Graffiti', own, lent, free, locked: !own && !lent && !free, active: false, cls: 'k-spray', pic: () => HS.shopUi.sprayPic(id), wear: () => HS.toast('info', HS.shopUi.SPRAY_HOW), title: 'Masz to graffiti – malujesz je w grze klawiszem V albo z koła emotek (H)' };
    }
    /** Where the player has a thing from, in one word: „Kupione”, „Z kodu”, „Sezon 1”. */
    function ownWord(key) {
      const item = heldItem(key);
      return !item ? 'Masz' : item.season ? `Sezon ${item.season}` : item.earned ? 'Zdobyte' : item.shop ? 'Kupione' : 'Z kodu';
    }
    /** (a season's thing is nobody's to see but its owner's; „CEO” is one player's alone; earned titles have a place of their own) */
    const visible = (c) => (!c.season || owns(c.slot, c.id)) && (!c.owner || owns(c.slot, c.id)) && !(c.earned && !c.owner);
    const thingsOf = (slot) =>
      slot === 'cape'
        ? hammer.capes.filter((c) => !c.season || (hammer.owned ?? []).includes(c.id)).map(capeThing)
        : slot === 'emote'
          ? [...Object.entries(FREE_EMOTES).map(([id, e]) => emoteThing(id, e, true)), ...Object.entries(HS.shopUi.EMOTES).filter(([id]) => !HS.shopUi.seasonOf(`emote/${id}`) || (codes.unlocked?.emotes ?? []).includes(id)).map(([id, e]) => emoteThing(id, e, false))]
          : slot === 'spray'
            ? [...Object.entries(HS.shopUi.FREE_SPRAYS).map(([id, name]) => sprayThing(id, name, true)), ...Object.entries(HS.shopUi.SPRAYS).filter(([id]) => !HS.shopUi.seasonOf(`spray/${id}`) || (codes.unlocked?.spray ?? []).includes(id)).map(([id, name]) => sprayThing(id, name, false))]
            : looks.items.filter((c) => c.slot === slot && visible(c)).map(cosmeticThing);

    /** The line under a name: a price on a locked thing, where one's own comes from – nothing on what Hammer+ lends (the head says it). */
    function subOf(t) {
      if (t.locked) return lockedSub(t.key);
      if (t.sub) return h('small', t.sub);
      const item = t.own ? heldItem(t.key) : null;
      if (item?.limited && item.at && !(item.og && item.type === 'cape')) return h('small.lim-since', { title: ownEdition(item) }, `Od ${fmt.day(item.at)}`);
      if (t.own) return h('small', ownWord(t.key));
      if (t.free) return h('small', 'Za darmo');
      return t.moving ? h('small', 'Ruchoma') : null;
    }
    /** One thing as a tile. Under the mouse it is on the figure; a click puts it on – or opens the Sklep for a locked one. */
    function tile(t, { kind = false } = {}) {
      const closed = t.locked && closedEdition(t.key);
      const el = h(
        `button.wd-tile.slot.${t.cls}${t.active ? '.on.gold' : ''}${t.locked ? '.locked' : ''}${closed ? '.closed' : ''}`,
        { type: 'button', 'data-thing': t.key, 'aria-pressed': String(Boolean(t.active)), title: t.active ? 'Masz to na sobie' : editionTitle(t.key, t.locked, t.locked ? 'Kliknij, żeby zobaczyć i kupić' : t.title), onclick: () => (t.kind === 'entrance' && happen(t.id), t.locked ? openLocked(t.key) : t.active && t.kind !== 'emote' ? showStrip(t) : t.wear(el)) },
        h('span.wd-pic', picOf(t), t.locked ? h('i.wd-lock', { 'aria-hidden': 'true' }, icon('lock')) : null, t.duo || t.crew ? h('i.wd-duo', { title: t.crew ? 'Gracie ją w ekipie – do 5 osób' : 'Gracie ją we dwoje' }, icon('users')) : null),
        h(`b.ellipsis${t.name.length > 16 ? '.longer' : t.name.length > 14 ? '.long' : ''}`, { title: t.full }, t.name),
        kind ? h('small.wd-kind', t.kindName) : subOf(t),
        t.active ? h('i.ok-dot', { title: 'Na sobie' }, icon('check')) : null,
        editionMark(t.key, t.locked) ?? (styles[t.key] && !t.locked ? h('i.wd-forged', { title: 'Ma style z Kuźni' }, icon('hammer')) : HS.fresh.is(t.key) ? h('i.new-mark', 'Nowe') : null),
      );
      el.addEventListener('pointerenter', () => preview(t));
      el.addEventListener('pointerleave', () => preview(null));
      el.addEventListener('focus', () => el.matches(':focus-visible') && preview(t));
      el.addEventListener('blur', () => preview(null));
      return el;
    }
    /** „Bez skrzydeł”: the first tile of a place. */
    const noneTile = (slot, label, active, take) => {
      const el = h(`button.wd-tile.slot.none${active ? '.on.gold' : ''}`, { type: 'button', 'data-thing': `${slot}/`, 'aria-pressed': String(active), onclick: () => !active && take(el) }, h('span.wd-pic', icon('close')), h('b.ellipsis', label), h('small', slot === 'pet' ? 'Odeślij' : slot === 'aura' || slot === 'entrance' || slot === 'elytra' || RIDES.includes(slot) ? 'Wyłącz' : 'Zdejmij'), active ? h('i.ok-dot', icon('check')) : null);
      el.addEventListener('pointerenter', () => preview({ kind: slot, id: '' }));
      el.addEventListener('pointerleave', () => preview(null));
      return el;
    };
    /** A small button of its own (Kreator, a picture of one's own, a Mojang cape …) that looks like a tile. */
    function ownTile({ key, pic, name, sub, active = false, locked = false, title, onClick, look = undefined }) {
      const el = h(
        `button.wd-tile.slot.k-cape${active ? '.on.gold' : ''}${locked ? '.locked' : ''}`,
        { type: 'button', 'data-thing': key, 'aria-pressed': String(active), title, onclick: () => onClick(el) },
        h('span.wd-pic', pic, locked ? h('i.wd-lock', { 'aria-hidden': 'true' }, icon('lock')) : null),
        h('b.ellipsis', name),
        sub,
        active ? h('i.ok-dot', { title: 'Na sobie' }, icon('check')) : null,
      );
      if (look !== undefined) {
        el.addEventListener('pointerenter', () => preview({ kind: 'cape', look }));
        el.addEventListener('pointerleave', () => preview(null));
      }
      return el;
    }

    /* ───────────── the figure ───────────── */
    const spot = HS.figure3d.spot('szafa', 'main');
    /** The skin of the figures: the account's own; the plain one for a default skin. */
    const flatSkin = () => {
      const plain = HS.shopUi.mannequin();
      return { src: data?.skin?.dataUrl ?? data?.skin?.url ?? plain, slim: Boolean(data?.skin) && data.skin.variant === 'slim', fallback: plain };
    };
    /** What is worn now, for the figure. */
    const baseLook = () => HS.figure3d.lookFrom({ capes: hammer, worn: looks, mojang: data?.capes ?? [], forge: forged });
    let shown = null; // the thing under the mouse
    let waiting = 0;
    /** A thing on the figure without wearing it; null: back to what is worn (a moment later – the mouse goes from tile to tile). */
    function preview(t) {
      clearTimeout(waiting);
      waiting = setTimeout(() => {
        if (!alive || shown === t) return;
        shown = t;
        pose();
      }, t ? 30 : 140);
    }
    /** The figure as it should be now: what is worn, or with the thing under the mouse; turned the way it shows best. */
    function pose() {
      const look = baseLook();
      const t = shown;
      const slot = t?.kind ?? (tab === 'capes' ? 'cape' : tab === 'effects' ? null : (place[tab] ?? null));
      if (t && t.kind === 'cape') look.cape = t.look !== undefined ? t.look : t.id || null;
      else if (t && t.kind === 'outfit') for (const s of BODY) look[s] = t.wears[s] ?? null;
      else if (t && t.kind !== 'emote' && t.kind !== 'spray' && t.kind !== 'title' && t.kind !== 'entrance') look[t.kind] = t.id || null;
      // (a thing one looks at is seen best on a figure with its arms down – but for a walk and the poses themselves)
      if (t && !['pose', 'walk', 'emote', 'spray', 'title', 'entrance'].includes(t.kind)) look.pose = null;
      if (ITEM_SLOTS.some(([s]) => s === slot)) look.hold = look[slot] ? slot : undefined;
      // (its own elytra only while one looks at that place: it lies over the cape and the wings)
      if (slot === 'elytra' && !t) look.elytra = looks.elytra || null;
      // (a boat or a horse is what one looks at: big wings, what is on the back and the pet would hide it or stand in its place –
      // they make room, only here)
      if (rideNow()) look.wings = look.back = look.pet = null;
      // (a cape the same: from behind, the roots of big wings lie over the upper half of it)
      if (slot === 'cape') look.wings = look.back = null;
      if (t) look.forge = { ...look.forge, [t.kind]: null };
      drawName(t?.kind === 'title' ? t : null);
      if (!figure) return drawFlat(look);
      showEffects();
      figure.set(look);
      const walks = t?.kind === 'walk' && t.id ? t.id : null;
      figure.emote(t?.kind === 'emote' ? t.id : walks);
      // (a cape and what is on the back are seen from behind)
      const behind = slot === 'cape' || FROM_BEHIND.includes(slot) || Boolean(t?.wears?.back);
      // (a walk from the side)
      figure.turn(behind ? Math.PI - 0.4 : (spot?.yaw ?? 0.2) + (walks || Date.now() < walksTill ? 0.55 : 0));
      return undefined;
    }
    /** The walk just picked, for a few steps – then the figure stands again. */
    const STROLL_MS = 4600;
    let walksTill = 0;
    function stroll() {
      if (!figure) return;
      walksTill = Date.now() + STROLL_MS;
      figure.stroll(STROLL_MS);
      pose();
      setTimeout(() => alive && pose(), STROLL_MS + 60);
    }
    /** The nickname over the figure as the game shows it, with the title one wears (or looks at). */
    function drawName(title = null) {
      const id = title ? title.id : looks.title;
      const c = id && looks.items.find((x) => x.slot === 'title' && x.id === id);
      clear(nameBox, c ? h('button.wd-title', { type: 'button', title: 'Twój tytuł nad nickiem – kliknij, żeby zmienić', onclick: () => open('effects', 'title') }, HS.shopUi.titlePic(c.id, c.name)) : null, HS.raw(h('b', state.account?.name ?? '')));
    }
    /** The flat figure of a computer without WebGL: the front and the back with the flat pictures of what is worn. */
    function drawFlat(look) {
      const skin = flatSkin();
      clear(figureBox, h('div.wd-flat', HS.shopUi.flatFigure(skin, look, 272), HS.shopUi.flatFigure(skin, look, 272, 'back')));
    }
    /* ── what „Efekty” does, on the figure (the owner, 29 December: „zrób, aby te rzeczy też były tu widoczne”) ── */
    let tried = null; // the tile of an effect under the mouse: { id, on, set }
    let resting = 0;
    const around = HS.figureFx.layer(); // „Energia” and the jump ring, in the figure's own frame
    const beside = h('div.wd-show', { 'aria-hidden': 'true', hidden: true }); // a kill, a hit, a cut, the glint: their moving picture on the platform
    function tryEffect(t) {
      clearTimeout(resting);
      resting = setTimeout(() => {
        if (!alive || JSON.stringify(t) === JSON.stringify(tried)) return;
        tried = t;
        showEffects();
      }, t ? 40 : 160);
    }
    /** An entrance happens at once, from its beginning. */
    const happen = (id) => figure && HS.figureFx.stage(figureBox, id, { restart: true });
    /** The entrance to be seen round the figure: the one under the mouse, else the one that is worn while „Wejście” is open. */
    const entranceNow = () => (shown?.kind === 'entrance' ? shown.id : !query && tab === 'effects' && place.effects === 'entrance' ? looks.entrance : '') || null;
    function showEffects() {
      if (!figure) return;
      const here = tab === 'effects' && !query;
      if (around.set(HS.effectsUi.around({ ring: here && place.effects === 'jumpring', tried: here ? tried : null }))) figure.fx(around.on ? around : null);
      HS.figureFx.stage(figureBox, entranceNow());
      const what = here ? HS.effectsUi.show(tried) : rideNow();
      if (beside.dataset.what !== (what?.key ?? '')) {
        beside.dataset.what = what?.key ?? '';
        beside.dataset.feet = String(what?.feet ?? 0.82);
        beside.classList.toggle('ride', Boolean(what?.ride));
        clear(beside, what?.el());
      }
      // (an effect behind the figure: whatever is big on the player's back stays whole; a boat or a horse in front of it – it is what one came for)
      if (what?.ride ? beside !== figureBox.lastElementChild : beside !== figureBox.firstElementChild) what?.ride ? figureBox.append(beside) : figureBox.prepend(beside);
      placeBeside();
    }
    /** A boat's or a horse's thing beside the figure: the one under the mouse, else what one has while its place is open. */
    function rideNow() {
      const slot = shown?.kind ?? (tab === 'extras' && !query ? place.extras : null);
      const id = RIDES.includes(slot) ? (shown ? shown.id : looks[slot]) : null;
      return id ? { key: `${slot}/${id}`, feet: 0.8, ride: true, el: () => HS.shopUi.ridePic(id) } : null;
    }
    /** On the ledge behind the pet's place, between the figure and the panel – where there is no room for it, it is left out. */
    function placeBeside() {
      const px = (name) => parseFloat(figureBox.style.getPropertyValue(name));
      const pic = HS.figure3d.pictureBox();
      const [x, s] = [px('--fig-x'), px('--fig-s')];
      if (!pic || !(s > 0)) return void (beside.hidden = true);
      const ride = beside.classList.contains('ride');
      const room = [x + (ride ? 8 : 12) * s, panel.getBoundingClientRect().left - 14]; // (the room drifts a few points after the mouse, and this with it)
      const size = Math.min(room[1] - room[0], (ride ? 32 : 25) * s, ride ? 440 : 330);
      beside.hidden = !beside.dataset.what || size < 112;
      if (beside.hidden) return;
      const stands = ride ? SHORE : LEDGE;
      const at = Math.min(room[1] - size / 2, Math.max(room[0] + size / 2, pic.x + stands.x * pic.w));
      Object.assign(beside.style, { left: `${Math.round(at - size / 2)}px`, top: `${Math.round(pic.y + stands.y * pic.h - size * Number(beside.dataset.feet))}px`, width: `${Math.round(size)}px` });
    }
    // A tall hat with a halo over it would stand in the nickname: the figure is then a little smaller.
    let squeeze = 1;
    figureBox.addEventListener('figure:head', () => {
      placeBeside();
      const px = (name) => parseFloat(figureBox.style.getPropertyValue(name));
      const [feet, head] = [px('--fig-y'), px('--fig-head')];
      if (!(feet > head)) return;
      const under = nameBox.getBoundingClientRect().bottom - figureBox.getBoundingClientRect().top + 6;
      const next = Math.min(1, Math.max(0.78, ((feet - under) * squeeze) / (feet - head)));
      if (Math.abs(next - squeeze) < 0.01) return;
      squeeze = next;
      figure?.layout();
    });
    const anchor = spot && (() => {
      const at = spot.anchor();
      return { ...at, h: at.h * squeeze };
    });
    function drawFigure() {
      if (!figure && HS.figure3d.works()) {
        figure = HS.figure3d.mount(figureBox, { skin: flatSkin(), look: baseLook(), pose: 'show', drag: true, open: 0.85, ...(spot ? { anchor, yaw: spot.yaw, light: spot.light, pet: spot.pet } : { at: [0.24, 0.82], fill: 0.5, yaw: 0.2 }), fallback: () => null });
        if (around.on) figure.fx(around);
      } else figure?.skin(flatSkin());
      HS.figureFx.skin(flatSkin()); // the player in the pictures of the entrances and of „Energia”
      pose();
    }

    /* ───────────── what is worn ───────────── */
    /** The cape the player wears now: { kind: 'custom' | 'hammer' | 'mojang', id, name, src } or null (switched off / none). */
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
    /** Something about the look changed: the figure, the dock and the open tab follow; Graj's figure hears it too. */
    function dressed() {
      refreshForge();
      bus.emit('looks');
      draw();
      pose();
    }
    const refreshForge = () =>
      Promise.resolve()
        .then(() => api.reforge?.worn())
        .then(async (f) => {
          const all = await api.reforge?.state();
          const now = all?.styles ?? {};
          maxStyles = all?.maxStyles ?? 3;
          if (!alive) return;
          if (JSON.stringify(now) !== JSON.stringify(styles)) {
            styles = now;
            if (data) HS.afterPress(() => alive && !typingNow() && draw());
          }
          if (JSON.stringify(f ?? null) === JSON.stringify(forged)) return;
          forged = f ?? null;
          pose();
        })
        .catch(() => {});
    /** The style a thing is worn in – null: the original. */
    const styleNow = (key) => styles[key]?.list.find((f) => f.id === styles[key].on) ?? null;
    /** The thing's picture in the colours of the style it is worn in. */
    const picOf = (t) => HS.reforgeUi.dressed(t.pic(), styleNow(t.key));
    /** The new state after a change of the skin: redraw, and let the title bar show the new head. */
    async function show(res) {
      if (!alive) return;
      data = { outfits: [], ...res };
      drawFigure();
      bus.emit('looks');
      draw();
      await state.refreshAccounts().catch(() => {});
    }
    // A Hammer cape (or one's own): Hammer Client draws it over a Mojang cape, which plain Minecraft still shows.
    const afterCape = (res, okText) => {
      if (!res) return;
      hammer = { ...hammer, ...res };
      note = res.note ?? null;
      if (okText) HS.toast('ok', okText);
      dressed();
    };
    const wearHammer = (el, id, okText) => HS.busy(el, async () => afterCape(await attempt(() => api.plus.setCape(id)), okText));
    // A Mojang cape: the Hammer cape comes off, so everybody sees the same one.
    const wearMojang = (el, cape) =>
      HS.busy(el, async () => {
        if (hammer.selected) afterCape(await attempt(() => api.plus.setCape(null)));
        if (!hammer.on) afterCape(await attempt(() => api.plus.setCapeOn(true, '')));
        const res = await attempt(() => api.skins.cape(cape.id), `Założono pelerynę „${cape.name}”.`);
        if (res) show(res);
      });
    async function takeCapeOff() {
      if (hammer.selected) afterCape(await attempt(() => api.plus.setCape(null)), 'Zdjęto pelerynę.');
      if (data.capes.some((c) => c.active) && worn()?.kind === 'mojang') {
        const res = await attempt(() => api.skins.cape(null), 'Zdjęto pelerynę.');
        if (res) show(res);
      }
    }

    /** „Na sobie”: everything worn as small slots – a click opens its place, the cross takes it off. */
    function wornSlots() {
      const list = [];
      const cape = worn();
      if (cape) list.push({ slot: 'cape', label: 'Peleryna', name: cape.name, pic: cape.src ? HS.capeView(cape.src, 40, { frames: cape.frames ?? 1, fps: cape.fps ?? 10 }) : icon('crown'), off: takeCapeOff });
      const order = ['wings', 'halo', 'hat', 'face', 'neck', 'shirt', 'pants', 'shoes', 'hands', 'back', 'aura', 'trail', 'pet', 'elytra', 'boat', 'horse', ...ITEM_SLOTS.map(([s]) => s), 'title', 'entrance', 'walk', 'pose'];
      for (const slot of order) {
        const c = looks[slot] && looks.items.find((x) => x.slot === slot && x.id === looks[slot]);
        if (!c) continue;
        const t = cosmeticThing(c);
        list.push({ slot, label: t.kindName, name: t.full, pic: picOf(t), off: (el) => put(el, slot, '') });
      }
      return list;
    }
    function drawDock() {
      const list = wornSlots();
      const effects = HS.effectsUi.summary();
      const slotEl = (w) =>
        h(
          `div.wd-worn.slot${(w.slot === 'cape' ? tab === 'capes' : place[tab] === w.slot && tabOfSlot(w.slot) === tab) ? '.gold' : ''}`,
          { 'data-worn': w.slot, title: `${w.label} · ${w.name}` },
          h('button.wd-worn-pic', { type: 'button', 'aria-label': `${w.label} · ${w.name}`, onclick: () => open(tabOfSlot(w.slot), w.slot) }, w.pic),
          h('button.wd-worn-off', { type: 'button', title: 'Zdejmij', 'aria-label': `Zdejmij: ${w.name}`, onclick: (e) => w.off(e.currentTarget) }, icon('close')),
        );
      const save = h('button.go.wd-save-btn', { type: 'button', title: 'Zapisz wszystko, co masz na sobie, pod jedną nazwą' }, 'Zapisz zestaw');
      save.onclick = () => {
        if (!HS.plusOn()) return HS.go('plus');
        if (!data.library.some((s) => s.active)) return HS.toast('info', 'Najpierw wgraj skórkę – zestaw zapisuje się razem z nią.');
        const pic = h('div.wd-mini');
        outfitDialog(data, pic, (outfits) => ((data.outfits = outfits), open('outfits')));
        miniFigure(pic, baseLook());
        return undefined;
      };
      clear(
        dock,
        h('b.wd-dock-title', 'Na sobie'),
        h('div.wd-worn-list', list.map(slotEl), effects.ready && effects.names.length ? h('div.wd-worn.slot', { 'data-worn': 'effects', title: `Efekty · ${effects.names.join(', ')}` }, h('button.wd-worn-pic', { type: 'button', 'aria-label': 'Efekty', onclick: () => open('effects', HS.effectsUi.first()) }, icon('fire'))) : null, h('button.wd-worn.slot.add', { type: 'button', title: list.length ? 'Dodaj coś jeszcze' : 'Nic na sobie – wybierz coś', 'aria-label': 'Dodaj coś jeszcze', onclick: () => open(...emptyPlace()) }, HS.line('plus'))),
        h('button.glass-btn.wd-sets', { type: 'button', 'aria-pressed': String(tab === 'outfits'), onclick: () => open(tab === 'outfits' ? 'extras' : 'outfits') }, icon('outfit'), h('span', 'Zestawy'), data.outfits.length ? h('i', String(data.outfits.length)) : null),
        HS.plusOn() ? save : HS.plusUi.locked(save),
      );
    }
    /** The first place that is still empty: [tab, slot]. */
    function emptyPlace() {
      if (!worn()) return ['capes'];
      const s = SLOTS.find(([slot]) => !looks[slot]);
      return s ? [s[4], s[0]] : ['items', ITEM_SLOTS.find(([slot]) => !looks[slot])?.[0] ?? 'sword'];
    }
    /** A small standing figure in a box (a saved outfit) – the skin alone on a computer without WebGL. */
    function miniFigure(box, look, skin = flatSkin(), yaw = 0.3) {
      if (!HS.figure3d.works()) return void clear(box, HS.skinView(skin.src, { slim: skin.slim, height: 120 }));
      HS.figure3d.mount(box, { skin, look, pose: 'show', still: true, yaw, fill: 0.7, at: [0.5, 0.9], shadow: 0.6, fallback: () => HS.skinView(skin.src, { slim: skin.slim, height: 120 }) });
    }

    /* ───────────── the panel ───────────── */
    function open(to, what = null) {
      const [next, slot] = whither(to, what);
      const moved = next !== tab || (slot && place[next] !== slot);
      tab = next;
      if (slot && next in place) place[next] = slot;
      query = '';
      if (moved) shown = tried = null;
      draw();
      pose();
      panel.querySelector('.wd-scroll')?.scrollTo?.({ top: 0 });
    }
    /** The strip at the foot of the panel for the thing one has on: whose it is, „Kup na zawsze”, „Przekuj”. */
    let strip = null;
    function showStrip(t) {
      strip = t.key;
      draw();
    }
    function stripOf(t) {
      if (!t || t.locked || t.free || t.kind === 'emote' || t.kind === 'spray') return null;
      const e = t.lent ? shopEntry(t.key) : null;
      // (one's own, and what Hammer+ lends while it runs)
      const forge = HS_FORGE_KINDS.includes(t.kind) ? h('button.btn.sm', { type: 'button', title: t.kind === 'pet' ? 'Własny kolor, blask, cząsteczki i imię nad zwierzakiem' : 'Własny kolor, blask, cząsteczki i napis', onclick: () => HS.reforgeUi.open(t.key) }, icon('hammer'), 'Przekuj') : null;
      // the styles made in the Kuźnia: which one is worn, or the original – and another one (the owner, 30 December)
      const mine = styles[t.key];
      const row = mine
        ? h('div.wd-strip-styles', { 'data-strip-styles': t.key }, HS.reforgeUi.stylesRow(mine, {
          pick: (id, el) => id !== mine.on && HS.busy(el, async () => {
            const res = await attempt(() => api.reforge.wear(t.key, id));
            if (!res || !alive) return;
            styles = res.state?.styles ?? styles;
            dressed();
          }),
          fresh: forge && mine.list.length < maxStyles ? () => HS.reforgeUi.open(t.key, 'new') : null,
        }))
        : null;
      return [row, h(
        'div.wd-strip',
        { 'data-strip': t.key },
        h('span.wd-strip-pic', picOf(t)),
        h('div.grow', h('b.ellipsis', t.full), h('small', t.own ? 'Jest Twoje na zawsze' : 'Masz to, dopóki działa Hammer+')),
        e ? h('button.btn.sm.gold', { type: 'button', title: 'Kup raz – zostaje także bez Hammer+', onclick: () => HS.shopUi.itemDialog(t.key, { onDone: afterShop }) }, 'Kup na zawsze', HS.shopUi.coins(e.price)) : null,
        forge,
      )];
    }
    const HS_FORGE_KINDS = window.HS_FORGE.KINDS;

    /** The row of places of a tab: small pills, each says how many things it has; lit when something is worn there. */
    const places = (list) =>
      h(`div.wd-places${list.length > 7 ? '.many' : ''}`, { role: 'tablist' }, list.map(([slot, title]) => h(`button.wd-place${place[tab] === slot ? '.on' : ''}${looks[slot] ? '.worn' : ''}`, { type: 'button', role: 'tab', 'aria-selected': String(place[tab] === slot), 'data-slot': slot, onclick: () => open(tab, slot) }, h('span', title), looks[slot] ? h('i.wd-dot', { title: 'Na sobie' }) : null)));
    /** The tiles of a place: only one's own, or all – what came with this launcher first. */
    const keepMine = (list) => HS.fresh.first(mineOnly ? list.filter((t) => !t.locked) : list);
    /** What is worn first, then one's own, what Hammer+ lends, the rest – each in the list's own order. */
    const grid = (tiles, cls = '') => h(`div.wd-grid${cls}`, tiles);
    const aboutLine = (...lines) => h('p.wd-note', icon('info'), h('span', lines.flatMap((l, i) => [i ? ' ' : null, h('span', l)])));
    const shareNote = () => (note ? h('p.cloud-note', icon('info'), note) : null);
    const DRAWN = 'Rysuje to Hammer Client – widzisz to Ty i gracze, którzy też mają Hammer Client.';

    /** Ubrania, Dodatki, Poświata, Przedmioty: one place at a time. */
    function cosmeticsPane(list) {
      const slot = place[tab];
      const row = list.find(([s]) => s === slot) ?? list[0];
      place[tab] = row[0];
      const things = thingsOf(row[0]);
      const tiles = keepMine(things);
      const item = tab === 'items';
      return {
        places: places(list),
        body: [grid([noneTile(row[0], row[2], !looks[row[0]], (el) => put(el, row[0], '')), ...tiles.map((t) => tile(t))], item ? '.items' : row[0] === 'pet' ? '.pets' : ''), shareNote(), item ? aboutLine(row[3], 'Na pasku i w ekwipunku przedmiot zostaje zwykły.', DRAWN) : aboutLine(ABOUT[row[0]], DRAWN)],
        now: things.find((t) => t.active),
      };
    }

    /** Peleryny: one's own (Kreator peleryny, a picture), the account's from Mojang and codes, the Hammer capes. */
    function capesPane() {
      const now = worn();
      const mayDesign = hammer.mayDesign ?? hammer.plus;
      const mayCustom = hammer.mayCustom ?? hammer.plus;
      const mojangActive = () => data.capes.find((c) => c.active)?.id ?? '';
      const sw = HS.toggle(hammer.on, async (value) => {
        if (!value) {
          const was = mojangActive();
          if (was) {
            const res = await attempt(() => api.skins.cape(null));
            if (res) data = { outfits: [], ...res };
          }
          afterCape(await attempt(() => api.plus.setCapeOn(false, was)), 'Peleryna wyłączona.');
          return;
        }
        const res = await attempt(() => api.plus.setCapeOn(true));
        afterCape(res, 'Peleryna włączona.');
        if (res && !res.selected && res.lastMojang && data.capes.some((c) => c.id === res.lastMojang)) {
          const back = await attempt(() => api.skins.cape(res.lastMojang));
          if (back) show(back);
        }
      });
      sw.title = hammer.on ? 'Wyłącz pelerynę' : 'Włącz pelerynę';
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
            if (res) afterCape(res, 'Twoja peleryna z kreatora jest założona.');
            return Boolean(res);
          },
        });
      const small = (text) => h('small', text);
      const own = [
        ownTile({ key: 'designer', pic: h('div.none.cdz-new', icon('brush'), h('span.cdz-spark', { 'aria-hidden': 'true' })), name: 'Kreator', sub: small('Zaprojektuj'), title: 'Zaprojektuj własną pelerynę – układasz ją z kształtów, każdy tam, gdzie chcesz', onClick: openDesigner }),
        hammer.design
          ? ownTile({ key: 'design', pic: HS.capeDesign.faceCanvas(hammer.design, '.tile'), name: 'Twój projekt', sub: mayDesign ? small('Z kreatora') : lockedSub('cape/design'), locked: !mayDesign, active: designActive, look: { src: HS.capeDesign.designUrl(hammer.design) }, title: !mayDesign ? 'Twój projekt z kreatora – założysz go z Hammer+ albo po zakupie za młotki' : designActive ? 'Nosisz swój projekt z kreatora' : 'Załóż swój projekt z kreatora', onClick: (el) => (!mayDesign ? openLocked('cape/design') : designActive ? openDesigner() : wearHammer(el, 'design', 'Założono Twój projekt z kreatora.')) })
          : null,
        !mayCustom
          ? ownTile({ key: 'custom', pic: HS.capeView(HS.capeDesign.makerUrl('custom', hammer.custom), 72), name: 'Własna', sub: lockedSub('cape/custom'), locked: true, title: 'Własna peleryna z Twojego obrazka – z Hammer+ albo po zakupie za młotki', onClick: () => openLocked('cape/custom') })
          : hammer.custom
            ? ownTile({ key: 'custom', pic: HS.capeView(hammer.custom, 72), name: 'Własna', sub: small('Z obrazka'), active: now?.kind === 'custom', look: { src: hammer.custom }, title: now?.kind === 'custom' ? 'Nosisz własną pelerynę' : 'Załóż własną pelerynę', onClick: (el) => now?.kind !== 'custom' && wearHammer(el, 'custom', 'Założono własną pelerynę.') })
            : ownTile({ key: 'custom', pic: h('div.none', icon('upload')), name: 'Własna', sub: small('Wgraj PNG'), title: 'Wgraj własną pelerynę (PNG 64×32)', onClick: (el) => HS.busy(el, async () => afterCape(await attempt(() => api.plus.pickCape()), 'Twoja peleryna jest gotowa.')) }),
        ...data.capes.map((c) => ownTile({ key: `mojang:${c.id}`, pic: c.url ? HS.capeView(c.url, 72) : h('div.none', icon('crown')), name: c.name, sub: small('Mojang'), active: now?.kind === 'mojang' && now.id === c.id, look: c.url ? { src: c.url } : undefined, title: `Peleryna „${c.name}” od Mojang – widać ją też w zwykłym Minecrafcie`, onClick: (el) => !(now?.kind === 'mojang' && now.id === c.id) && wearMojang(el, c) })),
        // Przedmioty na kod: the capes from pictures this account holds – worn without Hammer+
        ...(hammer.items ?? []).map((item) => {
          const active = now?.kind === 'hammer' && now.id === item.cape;
          return ownTile({ key: item.cape, pic: item.image ? HS.capeView(item.image, 72) : h('div.none', icon('key')), name: item.name, sub: small(item.og ? ogLabel(item) : item.season ? `Sezon ${item.season}` : item.shop ? 'Ze Sklepu' : 'Z kodu'), active, look: item.image ? { src: item.image } : undefined, title: active ? `Nosisz pelerynę „${item.name}”` : `Załóż pelerynę „${item.name}”`, onClick: (el) => !active && wearHammer(el, item.cape, `Założono pelerynę „${item.name}”.`) });
        }),
      ].filter(Boolean);
      const things = thingsOf('cape');
      const list = keepMine(things);
      const ownActs = mayCustom && hammer.custom
        ? h(
            'div.row.cape-own-acts',
            h('button.btn.sm', { type: 'button', onclick: (e) => HS.busy(e.currentTarget, async () => afterCape(await attempt(() => api.plus.pickCape()), 'Twoja peleryna jest zmieniona.')) }, icon('upload'), 'Zmień własną'),
            h('button.btn.sm.ghost.danger', { type: 'button', onclick: async (e) => {
              const btn = e.currentTarget;
              if (!(await HS.confirmDialog({ title: 'Usunąć własną pelerynę?', text: 'Obrazek peleryny zniknie z launchera. Zawsze możesz wgrać go ponownie.', confirm: 'Usuń', danger: true }))) return;
              HS.busy(btn, async () => afterCape(await attempt(() => api.plus.removeCape()), 'Usunięto własną pelerynę.'));
            } }, icon('trash'), 'Usuń'),
          )
        : null;
      const group = (title, n = null) => h('h3.wd-group', h('span', title), n ? h('small', n) : null);
      return {
        places: h('div.wd-places', h('span.wd-now', hammer.on ? (now ? `Nosisz: ${now.name}` : 'Bez peleryny') : 'Wyłączona'), h('label.cape-switch', h('span', hammer.on ? 'Wł.' : 'Wył.'), sw)),
        body: [
          group('Twoje i od Mojang'),
          grid(own, hammer.on ? '' : '.off'),
          ownActs,
          list.some((t) => t.moving) ? [group('Ruchome', String(list.filter((t) => t.moving).length)), grid(list.filter((t) => t.moving).map((t) => tile(t)), hammer.on ? '' : '.off')] : null,
          group('Peleryny Hammer', String(list.filter((t) => !t.moving).length)),
          grid(list.filter((t) => !t.moving).map((t) => tile(t)), hammer.on ? '' : '.off'),
          shareNote(),
          aboutLine('Peleryny Hammer rysuje Hammer Client – widzisz je Ty i gracze, którzy też mają Hammer Client. Peleryny od Mojang widać też w zwykłym Minecrafcie.'),
        ],
        now: things.find((t) => t.active),
      };
    }

    /** Skórki: the library, a new one, the default one, the arm model. */
    function skinsPane() {
      const list = data.library;
      const limit = data.limit ?? 24;
      const src = data.skin?.dataUrl ?? data.skin?.url;
      const reset = h('button.btn.sm', { type: 'button', disabled: !src, title: src ? 'Zdejmij skórkę z konta' : 'Masz już domyślną skórkę' }, icon('undo'), 'Przywróć domyślną');
      reset.onclick = async () => {
        if (!(await HS.confirmDialog({ title: 'Przywrócić domyślną skórkę?', text: 'Twoja postać dostanie jedną z domyślnych skórek Minecrafta (np. Steve albo Alex). Obecna skórka zostanie w „Twoich skórkach” – wrócisz do niej jednym kliknięciem.', confirm: 'Przywróć domyślną' }))) return;
        HS.busy(reset, async () => {
          const res = await attempt(() => api.skins.reset(), 'Przywrócono domyślną skórkę.');
          if (res) show(res);
        });
      };
      const one = (s) => {
        const wear = () =>
          HS.busy(el, async () => {
            const res = await attempt(() => api.skins.use(s.id), `Założono skórkę „${s.name}”.`);
            if (res) show(res);
          });
        const el = h(
          `div.wd-tile.slot.k-skin${s.active ? '.on.gold' : ''}`,
          { 'data-skin': s.id },
          h('button.wd-skin', { type: 'button', title: s.active ? 'Masz ją na sobie' : `Załóż skórkę „${s.name}”`, onclick: () => !s.active && wear() }, h('span.wd-pic', HS.skinView(s.dataUrl, { slim: s.variant === 'slim', height: 104 })), HS.raw(h('b.ellipsis', { title: s.name }, s.name)), h('small', s.variant === 'slim' ? 'smukły' : 'klasyczny')),
          s.active ? h('i.ok-dot', { title: 'Na sobie' }, icon('check')) : null,
          h(
            'button.wd-del',
            {
              type: 'button', title: 'Usuń z biblioteki', 'aria-label': `Usuń z biblioteki: ${s.name}`,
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
        );
        el.addEventListener('pointerenter', () => figure?.skin({ src: s.dataUrl, slim: s.variant === 'slim' }));
        el.addEventListener('pointerleave', () => figure?.skin(flatSkin()));
        return el;
      };
      return {
        places: h('div.wd-places', h('span.wd-now', list.length ? `${list.length} z ${limit}` : ''), HS.plusOn() ? null : HS.plusUi.lockChip('200 w Hammer+'), h('span.grow'), reset, h('button.btn.sm.primary', { type: 'button', onclick: pick }, icon('upload'), 'Wgraj skórkę')),
        body: [
          list.length ? grid(list.map(one), '.skins') : h('div.wd-empty', HS.empty('shirt', src ? 'Tu pojawi się każda skórka, którą założysz' : 'Masz domyślną skórkę Minecrafta', 'Launcher pamięta ostatnio noszone skórki – wracasz do nich jednym kliknięciem.', h('button.btn.primary', { type: 'button', onclick: pick }, icon('upload'), 'Wgraj skórkę'))),
          aboutLine('Przeciągnij tutaj plik PNG 64×64 albo kliknij „Wgraj skórkę”. Zmiana trafia na konto Microsoft – widzą ją wszyscy gracze.'),
        ],
        now: null,
      };
    }

    /* ── „Gotowe zestawy” (js/readysets.js): outfits put together by us. Everybody may look at them; one wears what one has of it, the rest says what it costs ── */
    const { SETS: READY, BODY } = window.HS_SETS;
    const partsOf = (s) => Object.entries(s.wears).map(([slot, id]) => looks.items.find((c) => c.slot === slot && c.id === id)).filter(Boolean).map(cosmeticThing);
    const wearsAll = (s) => BODY.every((slot) => (looks[slot] || '') === (s.wears[slot] ?? ''));
    /** From behind where the biggest thing of it stands on the back. */
    const yawOf = (s) => (s.wears.back ? Math.PI - 0.5 : 0.3);
    /** Puts it on – what one has of it; the message has the way back to what was worn before. */
    function wearReady(el, s) {
      const go = (wanted, say) => async () => {
        const before = Object.fromEntries(BODY.map((slot) => [slot, looks[slot] || '']));
        const res = await attempt(() => api.plus.wearMany(wanted));
        if (!res) return;
        looks = { ...looks, ...res };
        note = res.note ?? null;
        say(before, res.missing ?? []);
        dressed();
      };
      const all = Object.fromEntries(BODY.map((slot) => [slot, s.wears[slot] ?? '']));
      return HS.busy(el, go(all, (before, missing) => HS.toast('ok', missing.length ? `Założono „${s.name}” – bez: ${missing.join(', ')}.` : `Masz na sobie zestaw „${s.name}”.`, 9000, { label: 'Cofnij', onClick: go(before, () => HS.toast('ok', 'Masz na sobie to, co wcześniej.')) })));
    }
    /** The window of an outfit: the own figure in it, every thing with whose it is or what it costs, and „Załóż”. */
    function readyDialog(s) {
      preview(null);
      const parts = partsOf(s);
      const have = parts.filter((t) => !t.locked);
      const lack = parts.filter((t) => t.locked);
      const prices = lack.map((t) => shopEntry(t.key)?.price ?? null);
      const wear = h('button.btn.primary', { type: 'button', disabled: !have.length || wearsAll(s) }, icon('check'), wearsAll(s) ? 'Masz go na sobie' : lack.length ? `Załóż to, co masz (${have.length} z ${parts.length})` : 'Załóż cały zestaw');
      const row = (t) =>
        h(
          `div.set-thing${t.locked ? '.locked' : ''}`,
          { 'data-part': t.key },
          h('span.set-thing-pic', picOf(t)),
          h('div.grow', h('b.ellipsis', t.full), h('small', t.kindName)),
          t.locked
            ? shopEntry(t.key)
              ? h('button.btn.sm', { type: 'button', title: 'Zobacz w Sklepie', onclick: () => (m.close(), HS.shopUi.itemDialog(t.key, { onDone: async () => (await afterShop(), readyDialog(s)) })) }, HS.shopUi.coins(shopEntry(t.key).price))
              : lockedSub(t.key)
            : h(`span.set-mark${t.own ? '.own' : ''}`, { title: t.own ? 'Jest Twoje na zawsze' : 'Masz to, dopóki działa Hammer+' }, icon(t.own ? 'check' : 'crown')),
        );
      const m = HS.modal({
        title: s.name,
        icon: 'outfit',
        wide: true,
        body: h(
          'div.shop-buy.set-view',
          HS.shopUi.outfitStage(s.wears, yawOf(s)),
          h(
            'div.shop-buy-info',
            h('p.shop-buy-desc', 'Te rzeczy pasują do siebie. Skórka, peleryna, smuga i przedmioty zostają Twoje.'),
            h('div.set-things', parts.map(row)),
            lack.length && prices.every((p) => p != null) ? h('div.shop-buy-line.set-sum', h('span', `Brakuje: ${fmt.count(lack.length, 'rzecz', 'rzeczy', 'rzeczy')}`), HS.shopUi.coins(prices.reduce((a, b) => a + b, 0))) : null,
            lack.length && !looks.plus ? h('p.hint', 'Z aktywnym Hammer+ nosisz wszystkie te rzeczy od razu.') : null,
          ),
        ),
        foot: h('div.shop-buy-foot', h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Zamknij'), wear),
      });
      wear.onclick = async () => {
        await wearReady(wear, s);
        m.close();
      };
    }
    function readyTile(s) {
      const parts = partsOf(s);
      const have = parts.filter((t) => !t.locked).length;
      const isOn = wearsAll(s);
      const box = h('span.wd-mini');
      const btn = isOn ? HS.chip('Na sobie', 'ok', 'check') : h('button.btn.sm.primary', { type: 'button', title: have === parts.length ? `Załóż gotowy zestaw „${s.name}”` : `Zobacz zestaw „${s.name}”` }, have === parts.length ? 'Załóż' : 'Zobacz');
      if (!isOn) btn.onclick = (e) => (e.stopPropagation(), have === parts.length ? wearReady(btn, s) : readyDialog(s));
      const t = { key: `outfit/${s.id}`, kind: 'outfit', id: s.id, wears: s.wears };
      const el = h(
        `div.wd-tile.slot.k-outfit.ready${isOn ? '.on.gold' : ''}`,
        { 'data-ready': s.id, title: 'Kliknij, żeby zobaczyć, co w nim jest', onclick: () => readyDialog(s), onmouseenter: () => preview(t), onmouseleave: () => preview(null) },
        h('span.wd-pic', box),
        h('b.ellipsis', s.name),
        h('small.ellipsis', have === parts.length ? fmt.count(parts.length, 'rzecz', 'rzeczy', 'rzeczy') : `Masz ${have} z ${parts.length}`),
        h('div.row', btn),
      );
      setTimeout(() => box.isConnected && miniFigure(box, s.wears, flatSkin(), yawOf(s)), 0);
      return el;
    }

    /** Zestawy: one's own (Hammer+ – the skin with everything worn, under a name, put on with one click) and the ready ones. */
    function outfitsPane() {
      const on = HS.plusOn();
      const list = data.outfits;
      const one = (o) => {
        const box = h('span.wd-mini');
        const wear = h('button.btn.sm.primary', { type: 'button', title: `Załóż zestaw „${o.name}”` }, 'Załóż');
        wear.onclick = () =>
          HS.busy(wear, async () => {
            const res = await attempt(() => api.skins.applyOutfit(o.id));
            if (!res) return;
            HS.toast(res.warning ? 'warning' : 'ok', res.warning ?? `Założono zestaw „${o.name}”.`, res.warning ? 9000 : 4200);
            await reloadLooks();
            show(res);
          });
        const look = { ...o.look?.cosmetics, ...(o.look?.cape && (o.look.cape === 'design' ? { cape: { src: HS.capeDesign.designUrl(o.look.design) } } : !/^(custom|item\/)/.test(o.look.cape) ? { cape: o.look.cape } : {})) };
        const isOn = data.skin?.libraryId === o.skin && data.skin.variant === o.variant && (data.capes.find((c) => c.active)?.id ?? null) === o.cape && (!o.look || Object.entries(o.look.cosmetics ?? {}).every(([slot, id]) => looks[slot] === id));
        const parts = Object.keys(o.look?.cosmetics ?? {}).length + (o.look?.cape ? 1 : 0);
        const el = h(
          `div.wd-tile.slot.k-outfit${isOn ? '.on.gold' : ''}`,
          { 'data-outfit': o.id },
          h('span.wd-pic', box),
          HS.raw(h('b.ellipsis', { title: o.name }, o.name)),
          h('small.ellipsis', { title: o.skinName }, parts ? fmt.count(parts + 1, 'rzecz', 'rzeczy', 'rzeczy') : `${o.variant === 'slim' ? 'smukły' : 'klasyczny'} · ${o.cape ? o.capeName : 'bez peleryny'}`),
          h(
            'div.row',
            isOn ? HS.chip('Na sobie', 'ok', 'check') : on ? wear : HS.plusUi.locked(wear),
            h(
              'button.btn.ghost.sm.icon.danger',
              {
                type: 'button', title: 'Usuń zestaw', 'aria-label': `Usuń zestaw: ${o.name}`,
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
        setTimeout(() => box.isConnected && miniFigure(box, look, { src: o.dataUrl, slim: o.variant === 'slim' }), 0);
        return el;
      };
      return {
        places: h('div.wd-places', h('span.wd-now', 'Zestawy'), list.length ? h('span.dim', fmt.count(list.length, 'zestaw', 'zestawy', 'zestawów')) : null, on ? null : HS.plusUi.lockChip()),
        body: [
          list.length ? [h('h3.wd-sub', 'Twoje'), grid(list.map(one), '.outfits')] : null,
          h('h3.wd-sub', 'Gotowe zestawy', h('small', 'Rzeczy, które do siebie pasują – jednym kliknięciem')),
          grid(READY.map(readyTile), '.outfits'),
          list.length
            ? null
            : h('div.wd-empty', HS.empty('outfit', 'Nie masz jeszcze zestawów', on ? 'Zestaw to skórka ze wszystkim, co masz na sobie, pod jedną nazwą – np. „Na PvP”. Ubierz się i kliknij „Zapisz zestaw”.' : 'Zestaw to skórka ze wszystkim, co masz na sobie, pod jedną nazwą – zakładasz całość jednym kliknięciem. Zestawy są częścią Hammer+.')),
        ],
        now: null,
      };
    }

    /** Styl: the walk and the pose, worn like a hat; one's graffiti and the emotes – under the mouse the figure plays one, a click says how it is played in the game. */
    function stylesPane() {
      const slot = place.styles;
      if (Object.hasOwn(MOVE_SLOTS, slot)) return movesPane(slot);
      const [, , key, keyIs] = STYLE_SLOTS.find(([s]) => s === slot) ?? STYLE_SLOTS[0];
      const things = thingsOf(slot);
      const row = places(STYLE_SLOTS);
      row.append(h('span.grow'), h('span.wd-now', h('span', 'Masz'), ` ${things.filter((t) => !t.locked).length} / ${things.length}`), h('span.code-key', { title: keyIs }, key));
      return {
        places: row,
        body: [
          grid(keepMine(things).map((t) => tile(t)), slot === 'emote' ? '.emotes' : '.sprays'),
          slot === 'emote'
            ? aboutLine('Emotki odpalasz w grze: przytrzymaj H i wybierz z koła (Hammer Client). Widzą je gracze, którzy też mają Hammer Client – z gitarą, rękawicami i efektami.', 'Emotki w duecie gracie we dwoje: stań przy graczu z Hammer Client, spójrz na niego i wybierz emotkę na stronie „W duecie” – on przyjmuje klawiszem U.')
            : aboutLine('W grze spójrz na ścianę albo pod siebie i wciśnij V albo otwórz koło emotek (H) i wejdź na stronę „Graffiti”.', DRAWN),
        ],
        now: null,
      };
    }
    /** Chód, Poza: the own skin in the middle of each – under the mouse the big figure does it at once. */
    function movesPane(slot) {
      const [none, about] = MOVE_SLOTS[slot];
      const things = thingsOf(slot);
      return {
        places: places(STYLE_SLOTS),
        body: [grid([noneTile(slot, none, !looks[slot], (el) => put(el, slot, '')), ...keepMine(things).map((t) => tile(t))], '.emotes'), shareNote(), aboutLine(about, DRAWN)],
        now: things.find((t) => t.active),
      };
    }
    /** Efekty: the row of effects (views/effects.js), and at its end the title over the nickname and the entrance to a server. */
    function effectsPane() {
      const nameOn = (slot) => looks[slot] && looks.items.find((c) => c.slot === slot && c.id === looks[slot])?.name;
      const row = HS.effectsUi.places((id) => open('effects', id), { title: nameOn('title'), entrance: nameOn('entrance') });
      const slot = place.effects;
      if (!HS.effectsUi.isWorn(slot)) return { places: row, side: HS.effectsUi.price(), body: [HS.effectsUi.card(() => alive && ((tried = null), draw()), tryEffect)], now: null };
      const [none, about] = LOOK_SLOTS[slot];
      const things = thingsOf(slot);
      return {
        places: row,
        body: [
          grid([noneTile(slot, none, !looks[slot], (el) => put(el, slot, '')), ...keepMine(things).map((t) => tile(t))], slot === 'title' ? '.titles' : '.entrances'),
          slot === 'title' ? earnedTitles() : null,
          shareNote(),
          aboutLine(about, DRAWN),
        ],
        now: things.find((t) => t.active),
      };
    }
    /** „Do zdobycia”: the titles nobody can buy, each with what it asks for and how far one is (codeitems.js titles). */
    function earnedTitles() {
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
            const active = looks.title === c.id;
            const part = own ? 1 : t ? t.have / t.need : 0;
            const el = h(
              `button.ttl-goal${own ? '.done' : ''}${active ? '.on' : ''}`,
              { type: 'button', 'data-thing': `title/${c.id}`, disabled: !own, 'aria-pressed': String(active), title: own ? (active ? 'To jest teraz wybrane' : 'Zdobyty – kliknij, żeby założyć') : 'Jeszcze nie zdobyty', onclick: () => own && !active && put(el, 'title', c.id) },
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

    /** The window of an emote: the player's own skin playing it (a duo emote with Hammer Bot) and how it is played in the game. */
    function emoteDialog(id, name, own, how) {
      const close = h('button.btn', { type: 'button' }, 'Zamknij');
      const key = `emote/${id}`;
      const e = !(codes.unlocked?.emotes ?? []).includes(id) ? shopEntry(key) : null;
      const keepIt = own && e ? h('button.btn.gold', { type: 'button', title: 'Kup raz – zostaje także bez Hammer+' }, 'Kup na zawsze', HS.shopUi.coins(e.price)) : null;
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
            h('div.shop-buy-chips', HS.chip(HS.shopUi.emoteKind(id), 'accent', 'smile'), HS.chip(how, null, 'check')),
            h('p.hint', HS.shopUi.emoteAbout(id)),
            h('div.shop-buy-own', icon('check-circle'), h('div', h('b', 'Masz ją'), h('small', 'Zagrasz ją w grze – klawisz H'))),
          ),
        ),
        foot: h('div.shop-buy-foot', close, keepIt),
      });
      close.onclick = () => m.close();
      if (keepIt) keepIt.onclick = () => (m.close(), HS.shopUi.itemDialog(key, { onDone: afterShop }));
    }

    /* ───────────── „Mam kod”: Przedmioty na kod – what the owner hands out with a code (codeitems.js) ───────────── */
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
      if (item.type === 'cosmetic') return h(`div.code-cos${item.slot === 'pet' ? '.pet' : ''}`, h('img', { src: HS.shopUi.cosPic(looks.items.find((c) => c.slot === item.slot && c.id === item.ref) ?? { slot: item.slot, id: item.ref }), alt: '', draggable: 'false' }));
      if (item.type === 'sky') return h('div.none.code-emote', icon('cloud-sun'));
      return h('div.none.code-emote', icon(HS.shopUi.EMOTES[item.emote]?.[1] ?? 'smile'));
    }
    /** What the item is: „Peleryna z obrazka”, „Skórka – smukła”, „Tytuł nad nickiem”, „Koszulka / bluza”, „Emotka”. */
    function itemKind(item) {
      if (item.type === 'cape') return 'Peleryna z obrazka';
      if (item.type === 'skin') return item.variant === 'slim' ? 'Skórka – smukła' : 'Skórka';
      if (item.type === 'cosmetic' && item.slot === 'cape') return HS.capeDesign.isMaker(item.ref) ? 'Twoja własna peleryna' : 'Peleryna Hammer+';
      if (item.type === 'cosmetic') return HS.shopUi.kindLabel({ kind: item.slot }); // the Sklep's own names, one for every place
      return item.type === 'sky' ? 'Niebo' : 'Emotka Hammer+';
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
        HS.toast('info', item.type === 'sky' ? 'Niebo wybierzesz w grze: Hammer Client → Świat → Niebo.' : 'Emotki użyjesz w grze – wciśnij H w Hammer Client.');
        return true;
      }
      if (res.kind === 'cape' || res.kind === 'cosmetic') note = res.res?.note ?? null;
      await reloadLooks();
      HS.toast('ok', `Założono „${item.name}”.`);
      dressed();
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

    /** A gift code's item on a code, drawn like the „Mam kod” list draws it (its picture is stored by now). */
    function giftPicture(t) {
      if (t.kind !== 'item') return null;
      const item = codes.items.find((i) => i.id === t.id);
      return item ? itemPic(item, 52) : null;
    }

    function codesPane() {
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
          if (res.gift) HS.codeGift.show(res.gift, { picture: giftPicture, onWardrobe: (t) => (t?.kind === 'item' ? HS.skinUi.open('codes') : HS.skinUi.open(...HS.skinUi.whereOf(t.kind))) });
          else if (res.item) gotDialog(res.item, res.already);
        });
        return undefined;
      });
      const list = codes.items.filter((i) => !i.shop && !i.earned && !i.season); // (what was bought, earned or won in a season shows as open tiles in its own tab)
      return {
        places: null,
        now: null,
        body: h(
        'section.codes-card',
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
        ),
      };
    }

    /* ───────────── Szukaj: every kind at once ───────────── */
    function searchPane() {
      const words = HS.plain(query);
      const all = ['cape', ...SLOTS.map(([s]) => s), ...ITEM_SLOTS.map(([s]) => s), 'title', 'entrance', 'walk', 'pose', 'spray', 'emote'].flatMap(thingsOf);
      const found = keepMine(all).filter((t) => HS.plain(`${t.full} ${t.kindName}`).includes(words)).slice(0, 80);
      return { places: h('div.wd-places', h('span.wd-now', found.length ? fmt.count(found.length, 'rzecz', 'rzeczy', 'rzeczy') : 'Nic nie znaleziono')), body: [found.length ? grid(found.map((t) => tile(t, { kind: true }))) : h('div.wd-empty', HS.empty('search', 'Nie ma takiej rzeczy', mineOnly ? 'Szukasz tylko wśród swoich – wyłącz „Tylko moje”, żeby zobaczyć wszystkie.' : 'Spróbuj innej nazwy albo rodzaju, np. „skrzydła”.'))], now: null };
    }

    /** The line beside the title: what Hammer+ means here. */
    function status() {
      if (HS.plusOn()) return h('span.wd-status.on', { title: 'Wszystko poza tytułami, edycjami limitowanymi i rzeczami z sezonów' }, h('img', { src: 'assets/hammer-mark-24.png', alt: '', width: '18', height: '18' }), h('span', 'Hammer+ aktywny – nosisz wszystko'));
      return h('button.wd-status', { type: 'button', title: 'Z Hammer+ nosisz całą szafę, dopóki działa', onclick: () => HS.go('plus') }, icon('crown'), h('span', 'Z Hammer+ nosisz całą szafę'));
    }
    const searchField = h('input.wd-search-input', { type: 'search', placeholder: 'Szukaj w szafie…', 'aria-label': 'Szukaj w szafie', autocomplete: 'off', spellcheck: 'false' });
    searchField.addEventListener('input', HS.debounce(() => ((query = searchField.value.trim()), alive && draw()), 140));
    searchField.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !searchField.value) return;
      e.stopPropagation();
      searchField.value = '';
      query = '';
      draw();
    });
    const search = h('label.wd-search', HS.line('search') , searchField);

    function draw() {
      if (!data || !alive) return;
      if (![...TABS.map(([id]) => id), 'outfits', 'codes'].includes(tab)) tab = 'extras';
      const held = codes.items.filter((i) => !i.shop && !i.earned && !i.season).length;
      const pane = query
        ? searchPane()
        : { skins: skinsPane, capes: capesPane, clothes: () => cosmeticsPane(SLOTS.filter((s) => s[4] === 'clothes')), extras: () => cosmeticsPane(SLOTS.filter((s) => s[4] === 'extras')), glow: () => cosmeticsPane(SLOTS.filter((s) => s[4] === 'glow')), items: () => cosmeticsPane(ITEM_SLOTS), styles: stylesPane, effects: effectsPane, codes: codesPane, outfits: outfitsPane }[tab]();
      const fresh = panel.dataset.pane !== (query ? 'search' : `${tab}:${place[tab] ?? ''}`);
      const at = panel.dataset.pane === (query ? 'search' : `${tab}:${place[tab] ?? ''}`) ? panel.querySelector('.wd-scroll')?.scrollTop : 0;
      panel.dataset.pane = query ? 'search' : `${tab}:${place[tab] ?? ''}`;
      const typing = document.activeElement === searchField;
      if (searchField.value !== query && !typing) searchField.value = query;
      const mine = h('label.wd-mine', { title: 'Tylko to, co możesz teraz założyć' }, HS.toggle(mineOnly, (v) => ((mineOnly = v), draw())), h('span', 'Tylko moje'));
      const filterable = !(['skins', 'codes', 'outfits'].includes(tab) || (tab === 'effects' && !HS.effectsUi.isWorn(place.effects))) || query;
      clear(
        panel,
        h('header.wd-head', h('h1', 'Szafa'), status(), h(`button.wd-tab.wd-code${tab === 'codes' && !query ? '.on' : ''}`, { type: 'button', 'data-tab': 'codes', 'aria-pressed': String(tab === 'codes'), title: 'Masz kod na rzecz? Wpisz go tutaj', onclick: () => open(tab === 'codes' ? 'extras' : 'codes') }, icon('key'), h('span', 'Mam kod'), held ? h('i', String(held)) : null), search),
        h(
          'div.wd-tabs',
          { role: 'tablist', 'aria-label': 'Szafa' },
          TABS.map(([id, label, ic]) => h(`button.wd-tab${tab === id && !query ? '.on' : ''}`, { type: 'button', role: 'tab', 'aria-selected': String(tab === id), 'data-tab': id, title: label, onclick: () => open(id) }, id === 'items' ? HS.shopUi.itemMark() : icon(ic), h('span', label))),
        ),
        pane.places || filterable ? h('div.wd-bar', pane.places ?? h('span.grow'), pane.side ?? null, filterable ? mine : null) : null,
        h('div.wd-scroll', { tabindex: '-1' }, pane.body),
        stripOf(pane.now),
      );
      const scroll = panel.querySelector('.wd-scroll');
      if (at) scroll.scrollTop = at;
      else if (fresh && tab !== 'capes') {
        // (a place opened: what is worn there is in sight)
        const on = scroll.querySelector('.wd-tile.on');
        if (on) scroll.scrollTop = Math.max(0, on.offsetTop - scroll.offsetTop - scroll.clientHeight / 2 + on.clientHeight / 2);
      }
      if (typing) searchField.focus();
      drawDock();
      showEffects();
    }

    async function pick() {
      const picked = await attempt(() => api.skins.pick());
      if (picked) uploadDialog(picked, show);
    }
    // A skin file dropped anywhere on the page.
    let depth = 0;
    page.addEventListener('dragenter', (e) => (e.preventDefault(), depth++, page.classList.add('dragging')));
    page.addEventListener('dragover', (e) => e.preventDefault());
    page.addEventListener('dragleave', () => --depth <= 0 && ((depth = 0), page.classList.remove('dragging')));
    page.addEventListener('drop', async (e) => {
      e.preventDefault();
      depth = 0;
      page.classList.remove('dragging');
      const file = e.dataTransfer?.files?.[0];
      if (!file || !data) return;
      if (!/\.png$/i.test(file.name) || file.size > 1024 * 1024) return HS.toast('warning', 'Upuść plik PNG ze skórką (64×64 pikseli).');
      const dataUrl = await attempt(() => readFile(file));
      if (dataUrl) uploadDialog({ name: file.name.replace(/\.png$/i, '').slice(0, 40), dataUrl }, show);
      return undefined;
    });

    /* ───────────── loading ───────────── */
    // Which account (and whether it is signed in) the page was loaded for – it loads again only when that changes.
    const accountKey = () => `${state.account?.id ?? ''}|${state.account?.needsLogin ? 'expired' : 'ok'}`;
    let loadedFor = null;
    const message = (...what) => {
      dock.hidden = true;
      clear(panel, h('header.wd-head', h('h1', 'Szafa')), h('div.wd-scroll', h('div.wd-empty', what)));
    };
    const needLogin = (title, text) => message(HS.empty('shirt', title, text, h('button.btn.primary', { onclick: () => HS.login() }, icon('user-plus'), 'Zaloguj się kontem Microsoft')));
    async function load() {
      const account = state.account;
      const my = ++run;
      loadedFor = accountKey();
      data = null;
      if (!account || account.needsLogin) {
        figure?.stop();
        figure = null;
        clear(figureBox);
        clear(nameBox);
      }
      if (!account) return needLogin('Zaloguj się, żeby zmienić skórkę', 'Skórka należy do konta Microsoft – po zalogowaniu zobaczysz ją tutaj i zmienisz jednym kliknięciem.');
      if (account.needsLogin) return needLogin('Sesja wygasła', `Zaloguj się ponownie na konto ${account.name}, żeby zobaczyć i zmienić skórkę.`);
      dock.hidden = true;
      clear(panel, h('header.wd-head', h('h1', 'Szafa')), h('div.wd-scroll', h('div.wd-grid', Array.from({ length: 12 }, () => h('div.skeleton.wd-tile')))));
      try {
        const [res, capes, cosmetics, held, forge] = await Promise.all([api.skins.get(), api.plus.capes().catch(() => ({ capes: [], selected: '', on: true, lastMojang: '', custom: null, plus: false })), api.plus.cosmetics().catch(() => null), api.codes.state().catch(() => null), Promise.resolve(api.reforge?.worn()).catch(() => null), HS.effectsUi.load()]);
        if (my !== run || !alive) return undefined;
        data = { outfits: [], ...res };
        hammer = { ...hammer, ...capes };
        if (cosmetics) looks = { ...looks, ...cosmetics };
        if (held) codes = held;
        forged = forge ?? null;
        dock.hidden = false;
        drawFigure();
        draw();
        refreshForge(); // (reforged while all of this was being asked for: its event came before there was a figure)
        HS.shopUi.load().catch(() => {}); // the prices behind the locks (quiet: without the Sklep the locks lead to Hammer+)
        // What the account holds through codes, asked again in the background (an item the owner took back, a new picture).
        api.codes
          .refresh()
          .then(async (fresh) => {
            if (my !== run || !alive || !fresh || JSON.stringify(fresh) === JSON.stringify(codes)) return;
            codes = fresh;
            await reloadLooks();
            if (my === run && alive) (draw(), pose());
          })
          .catch(() => {});
        // The head in the title bar follows a skin changed somewhere else (minecraft.net, the official launcher).
        if ((account.skinUrl ?? null) !== (res.skin?.url ?? null)) state.refreshAccounts().catch(() => {});
      } catch (err) {
        if (my !== run || !alive) return undefined;
        message(HS.empty('warning', 'Nie udało się wczytać skórki', err.message, h('div.row', h('button.btn', { onclick: load }, icon('refresh'), 'Spróbuj ponownie'), /zaloguj/i.test(err.message) ? h('button.btn.primary', { onclick: () => HS.login() }, icon('user-plus'), 'Zaloguj się') : null)));
        if (/zaloguj/i.test(err.message)) state.refreshAccounts().catch(() => {});
      }
      return undefined;
    }

    clear(root, page);
    const goTo = (e) => alive && open(e.tab, e.slot);
    load();
    window.addEventListener('resize', placeBeside);

    const typingNow = () => Boolean(panel.contains(document.activeElement?.closest?.('input, textarea') ?? null)) && document.activeElement !== searchField;
    const offs = [
      bus.on('wardrobe', goTo),
      // Another account was picked, or the player signed in again → that account's skin.
      bus.on('accounts', () => accountKey() !== loadedFor && load()),
      // The Sklep answered (the prices, the wallet): drawn again – but never under a code that is being typed.
      bus.calm('hammers', () => data && !typingNow() && draw()),
      // „Prezent dla Ciebie!” (views/codegift.js), a season's reward: what came is on the shelves at once.
      bus.on('codes', async () => {
        const held = data && (await api.codes.state().catch(() => null));
        if (!held || !alive) return;
        codes = held;
        await reloadLooks();
        HS.afterPress(() => alive && (draw(), pose()));
      }),
      // A limited edition has just started or ended (js/limited.js): its tile says so at once.
      bus.calm('limited', () => data && !typingNow() && draw()),
      // An effect changed in the game's own panel while this page is open.
      // reforged a moment ago (or in the game): the figure follows also when the page was opened before the website answered
      bus.calm('reforge', () => data && refreshForge()),
      bus.calm('effects', () => data && draw()),
    ];
    return () => {
      alive = false;
      run += 1;
      clearTimeout(waiting);
      clearTimeout(resting);
      window.removeEventListener('resize', placeBeside);
      figure?.stop();
      offs.forEach((off) => off());
    };
  }

  HS.views.skin = { title: 'Szafa', icon: 'shirt', render };
  /** Opens the wardrobe on a tab (and a place): HS.skinUi.open('extras', 'pet'), open('items', 'bow'), open('styles', 'emote'), open('effects', 'title'). */
  HS.skinUi = {
    open(to, what = null) {
      const [next, slot] = whither(to, what);
      tab = next;
      query = '';
      if (slot && next in place) place[next] = slot;
      HS.go('skin');
    },
    /** The wardrobe's tab and place of a thing by its kind. */
    whereOf: (kind) => [tabOfSlot(kind), kind],
  };
})();
