'use strict';
/* Sklep → „Przekuwanie” (main: reforge.js; the website: hammershop-bot/src/web/reforge.js): an own colour, a glow, specks and an
   engraved word on a look one has for good. Each extra is paid once per thing, then changed as often as one likes; the game draws
   it for the player and for everybody with Hammer Client.

   The page is the forge: the player's own figure twice – „Przed” with the thing as everybody has it, „Po” with what is being
   picked right now, live –, the anvil between them, the four extras in the dock. Trying costs nothing, on any thing of the
   Sklep; only „Przekuj” pays, and only on one's own. The words of an engraving are put where one likes in a window with the item
   up close („Wygląd napisu”: the letters, their colour, along it, across it, how big – never off the thing); a second and a third
   engraving stand beside the first. „Projekty”: ready designs to try on, and one's own under a short code (KU-…) that others type in here – they
   see it on their own thing and pay for the extras like anybody. „Cofnij” takes the last change of what is being picked back. What came with a code is not for the forge (`locked`).
   Styles (the owner, 30 December): a thing may have several, each paid for and kept for good; the row beside its name has the original, all of them
   and „Nowy styl” – a click wears one, for nothing. „Co przekuwasz?” starts with all of one's styles; Szafa has the same row (stylesRow).
   HS.reforgeUi.open('wings/dragon') opens it on a thing. */

(() => {
  const { api, h, clear, icon, fmt, bus, state, attempt } = HS;
  const FORGE = window.HS_FORGE;
  const ui = () => HS.shopUi;
  const SCENE = 'przekuwanie';
  const TRY = 'wings/dragon'; // what one looks at first with nothing of one's own

  /** Ready colours for the dye and the glow: [hex, name]. */
  const COLORS = [['ff3b46', 'Czerwony'], ['ff7a1f', 'Pomarańczowy'], ['ffc83a', 'Złoty'], ['3ae07a', 'Zielony'], ['38b6ff', 'Błękitny'], ['5a6bff', 'Niebieski'], ['a86bff', 'Fioletowy'], ['ff5cc8', 'Różowy'], ['f4f6fb', 'Biały']];
  /** … and more of them for the thing itself: deeper and softer ones. */
  const SHADES = [['8c1c2b', 'Burgundowy'], ['7a4a1c', 'Brązowy'], ['b8c23a', 'Oliwkowy'], ['1f7a4d', 'Butelkowy'], ['2fd6c4', 'Turkusowy'], ['1f2f7a', 'Granatowy'], ['5b2a9d', 'Śliwkowy'], ['ffb3d1', 'Pudrowy'], ['2b2b33', 'Grafitowy']];
  /** The specks round a thing: name, icon. */
  const SPECKS = {
    sparks: ['Iskry', icon('sparkles')], snow: ['Śnieg', HS.line('snow')], hearts: ['Serca', icon('heart')], stars: ['Gwiazdy', HS.line('star')], bubbles: ['Bąble', HS.line('bubble')], leaves: ['Liście', HS.line('leaf')], notes: ['Nuty', icon('music')],
    embers: ['Żar', HS.line('flame')], petals: ['Płatki', HS.line('petal')], bolts: ['Błyskawice', HS.line('bolt')], skulls: ['Czaszki', HS.line('skull')], crowns: ['Korony', HS.line('crown')], hammers: ['Młotki', icon('hammer')], souls: ['Dusze', HS.line('ghost')],
  };
  /** What a glow may do: [id, name]. */
  const PULSES = [[null, 'Stały'], ['breath', 'Oddech'], ['rainbow', 'Tęcza'], ['flash', 'Błysk']];
  /** The letters of an engraving: [id, name] – each button is written in its own. */
  const FONTS = [[null, 'Zwykły'], ['pixel', 'Piksele'], ['gothic', 'Gotycki'], ['comic', 'Komiks'], ['script', 'Pismo'], ['future', 'Neon'], ['army', 'Wojsko'], ['rock', 'Rock'], ['glitch', 'Glitch']];
  const fontStyle = (font) => (font ? { 'font-family': `'Hammer Forge ${font}', Montserrat, sans-serif` } : null);
  /** Ready designs to try on: name and what they are made of. */
  const DESIGNS = [
    ['Lawa', { color: 'ff5a1f', glow: 'ff9a2a', pulse: 'breath', specks: 'embers' }], ['Lodowiec', { color: '9fdcff', glow: '6fd0ff', specks: 'snow' }], ['Toksyczny', { color: '5fd62a', glow: 'a6ff3a', pulse: 'flash', specks: 'bubbles' }],
    ['Królewski', { color: 'ffc83a', glow: 'ffe08a', specks: 'crowns' }], ['Burza', { color: '3a62c8', glow: '7fc4ff', pulse: 'flash', specks: 'bolts' }], ['Sakura', { color: 'ff9ccb', glow: 'ffd0e6', specks: 'petals' }],
    ['Krwawy księżyc', { color: 'a31621', glow: 'ff3b46', pulse: 'breath', specks: 'skulls' }], ['Zaświaty', { color: '2fa9a0', glow: '5cf0e0', pulse: 'breath', specks: 'souls' }], ['Galaktyka', { color: '6a3bd6', glow: 'c08bff', specks: 'stars' }],
    ['Tęcza', { color: 'f4f6fb', glow: 'ff5cc8', pulse: 'rainbow', specks: 'sparks' }], ['Złoty liść', { color: 'c98a2a', glow: 'ffd77a', specks: 'leaves' }], ['Kuźnia', { color: 'ff7a1f', glow: 'ffb35c', specks: 'hammers' }],
  ];
  /** The four boxes of the dock. */
  const EXTRAS = {
    color: ['Kolor', 'zmieniasz, ile chcesz', 'drop'],
    glow: ['Blask', 'rzecz świeci w Twoim kolorze', 'star'],
    specks: ['Cząsteczki', 'lecą wokół rzeczy', 'flame'],
    text: ['Napis', 'nick albo słowo na przedmiocie', 'sword'],
    name: ['Imię', 'napis nad zwierzakiem', 'paw'],
  };
  /** What belongs to an extra and costs nothing: [name, the extra]. */
  const BELONGS = [['at', 'text'], ['at2', 'text2'], ['at3', 'text3'], ['ink', 'text'], ['tint', 'name']];

  /* ── styles: what one has made already ── */
  /**
   * A picture in the colours of a style: a filter over it (the picture's own file may not be read pixel by pixel in the window). The
   * brightness stays the picture's, the colour is the style's – close to what the figure and the game show. el → el.
   */
  function dressed(el, f) {
    if (!el || !f) return el;
    const all = [];
    if (f.color) {
      const id = `rf-dye-${f.color}`;
      if (!document.getElementById(id)) {
        const of = [0, 2, 4].map((i) => parseInt(f.color.slice(i, i + 2), 16) / 255);
        const top = Math.max(...of, 0.01);
        const NS = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(NS, 'svg');
        svg.setAttribute('class', 'rf-dyes');
        svg.setAttribute('aria-hidden', 'true');
        const filter = document.createElementNS(NS, 'filter');
        filter.id = id;
        filter.setAttribute('color-interpolation-filters', 'sRGB');
        const matrix = document.createElementNS(NS, 'feColorMatrix');
        matrix.setAttribute('type', 'matrix');
        const row = (v) => [0.42, 0.72, 0.3].map((k) => (k * (0.12 + 0.88 * (v / top)) * (0.55 + 0.45 * top)).toFixed(4)).join(' ');
        matrix.setAttribute('values', `${of.map((v) => `${row(v)} 0 0`).join(' ')} 0 0 0 1 0`);
        filter.append(matrix);
        svg.append(filter);
        document.body.append(svg);
      }
      all.push(`url(#${id})`);
    }
    if (f.glow) all.push(`drop-shadow(0 0 5px #${f.glow})`);
    if (all.length) el.style.filter = all.join(' ');
    return el;
  }
  /**
   * The row of a thing's styles: the original, every style, „Nowy styl”. locked: they wait for Hammer+. styles: { on, list } (reforge.js state().styles); now: the one that is lit
   * ('new' for a new one – left out: the one that is worn); pick(id | 0): a click; fresh(): „Nowy styl” – left out: no such button.
   */
  function stylesRow(styles, { now = styles.on, pick, fresh = null, locked = false }) {
    const one = (id, name, f) =>
      h(
        `button.rf-style${now === id ? '.on' : ''}${styles.on === id && !locked ? '.worn' : ''}`,
        { type: 'button', 'data-style': String(id), 'aria-pressed': String(styles.on === id), title: locked ? 'Zablokowany, dopóki nie masz Hammer+ albo tej rzeczy na zawsze' : styles.on === id ? 'Ten wygląd nosisz' : 'Kliknij, żeby nosić ten wygląd', style: f ? { '--c': `#${f.color ?? f.glow ?? 'cfd3dc'}`, '--g': f.glow ? `#${f.glow}` : 'transparent' } : null, onclick: (e) => pick(id, e.currentTarget) },
        h('i', { 'aria-hidden': 'true' }),
        h('span', name),
        locked && id ? icon('lock') : styles.on === id && !locked ? icon('check') : null,
      );
    return h(
      'div.rf-styles',
      { role: 'group', 'aria-label': 'Styl tej rzeczy' },
      one(0, 'Oryginał', null),
      styles.list.map((f, i) => one(f.id, `Styl ${i + 1}`, f)),
      fresh ? h(`button.rf-style.new${now === 'new' ? '.on' : ''}`, { type: 'button', 'data-style': 'new', title: 'Zrób kolejny styl – poprzednie i oryginał zostają', onclick: fresh }, icon('plus'), h('span', 'Nowy styl')) : null,
    );
  }

  let picked = null; // the thing on the anvil, '<kind>/<id>'
  let wanted = null; // which style of it is to be opened: a number, 'new' – null: the one that is worn
  api.on?.('reforge:update', (st) => bus.emit('reforge', st));

  function render(root) {
    let alive = true;
    let failed = null;
    let forge = null; // { on, prices, things }
    let held = null; // what the account has for good, by list (codes.state().unlocked)
    let style = 'new'; // which style is on the anvil: its number, or a new one
    const drafts = new Map(); // what was being picked on another style and not paid yet: '<key>|<style>' → draft
    let draft = {}; // what is picked now: every extra and what belongs to it, null = off
    let past = []; // what it was before the last changes („Cofnij”)
    let said = 'text'; // the engraving that is being written: text, text2, text3
    let choosing = false; // the list of things is open
    let words = '';
    let others = false; // …with things that are not one's own
    let placing = false; // the window with the letters and the place of an engraving is open
    let designs = false; // … the one with ready designs and codes
    let shared = ''; // the code of the design as it is now, once it was asked for
    let typed = ''; // somebody else's code, as far as it is typed
    const views = { left: null, right: null, near: null };
    const boxes = { left: h('div.rf-figure.left'), right: h('div.rf-figure.right') };
    const plates = { left: h('div.glass.plate.rf-plate.left'), right: h('div.glass.plate.rf-plate.right.on') };
    boxes.left.append(plates.left);
    boxes.right.append(plates.right);
    const head = h('div.shop-hero-text.rf-text');
    const list = h('section.glass.rf-list', { hidden: true });
    const near = h('section.glass.rf-place', { hidden: true, 'aria-label': 'Wygląd napisu' });
    const book = h('section.glass.rf-place.rf-designs', { hidden: true, 'aria-label': 'Projekty' });
    const dock = h('div.dock.glass.rf-dock');
    const strike = h('span.rf-strike', { 'aria-hidden': 'true' });
    const page = h('div.page.stage-page.rf-page', boxes.left, boxes.right, strike, head, list, near, book, dock);

    const split = (key) => (key ? key.split('/') : [null, null]);
    const LIST_OF = { cape: 'capes' };
    const owned = (key) => {
      const [kind, id] = split(key);
      return Boolean(held && (held[LIST_OF[kind] ?? kind] ?? []).includes(id));
    };
    /** It came with a code: it stays as it was made. */
    const coded = (key) => Boolean(forge?.locked?.includes(key));
    /** A running Hammer+ lends it: it is worn and reforged like one's own – while Hammer+ runs (the owner, 30 December). */
    const lent = (key) => !owned(key) && !coded(key) && Boolean(ui().current()?.plus && ui().entryOf(key)?.plus);
    const mayForge = (key) => !coded(key) && (owned(key) || lent(key));
    /** Reforged with Hammer+ that has ended: the styles wait – for Hammer+, or for the thing to be bought for good. */
    const waits = (key) => Boolean(stylesOf(key)) && !coded(key) && !mayForge(key);
    const entryOf = (key) => {
      const [kind, id] = split(key);
      return ui().entryOf(key) ?? { key, kind, id, name: id };
    };
    const nameOf = (key) => ui().nameText(entryOf(key));
    /** Every thing that can be reforged: one's own, what Hammer+ lends (`plus`), then the rest of the Sklep; `code`: what came with a code and cannot. */
    function things() {
      const mine = [];
      for (const kind of FORGE.KINDS) for (const id of held?.[LIST_OF[kind] ?? kind] ?? []) if (!(kind === 'cape' && (/^item\//.test(id) || ['design', 'custom'].includes(id)))) mine.push(`${kind}/${id}`);
      const code = mine.filter(coded);
      for (const key of code) mine.splice(mine.indexOf(key), 1);
      const rest = (ui().current()?.catalogue ?? []).filter((e) => FORGE.KINDS.includes(e.kind) && !['cape/design', 'cape/custom'].includes(e.key) && !mine.includes(e.key) && !coded(e.key)).map((e) => e.key);
      return { mine, plus: rest.filter(lent), rest: rest.filter((k) => !lent(k)), code };
    }
    const stylesOf = (key = picked) => forge?.styles?.[key] ?? null;
    /** May another style be made? A thing has at most three beside the original (the owner, 30 December). */
    const roomFor = (key) => (stylesOf(key)?.list.length ?? 0) < (forge?.maxStyles ?? 3);
    /** The style on the anvil as it is saved; a new one has nothing yet – but a pet keeps its name. */
    function saved() {
      const mine = stylesOf()?.list.find((f) => f.id === style);
      if (mine) return mine;
      const now = forge?.things[picked];
      const ofPet = split(picked)[0] === 'pet' && now ? { has: now.has.filter((k) => k === 'name' || k === 'font'), name: now.name ?? null, font: now.font ?? null, tint: now.tint ?? null } : { has: [] };
      return { color: null, glow: null, specks: null, text: null, ...ofPet };
    }
    const extras = () => FORGE.extrasOf(split(picked)[0]);
    const has = (k) => saved().has.includes(k);
    /**
     * The draft as it can be paid for and saved: a second engraving without a first one stands in its place, what only goes with something else (the
     * glow's effect, the letters) is left out while that is missing – unless it has been paid for already.
     */
    function tidy() {
      const d = { ...draft };
      const may = extras();
      if (FORGE.WORDS.some(([k]) => d[k] && !has(k))) {
        const words = FORGE.words(d);
        FORGE.WORDS.forEach(([k, place], i) => {
          if (!may.includes(k)) return;
          const same = d[k] && words[i]?.text === d[k];
          d[k] = words[i]?.text ?? null;
          if (!same) d[place] = words[i]?.at ?? null;
        });
      }
      if (!d.glow && !has('pulse')) d.pulse = null;
      if (!d.text && !d.name && !has('font')) d.font = null;
      for (const [k, extra] of BELONGS) if (!d[extra]) d[k] = null;
      return d;
    }
    const toPay = (d = tidy()) => extras().filter((k) => d[k] && !has(k));
    const cost = () => toPay().reduce((n, k) => n + (forge?.prices[k] ?? 0), 0);
    const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    /** What would be sent: only what is another than it was. */
    function changes() {
      const d = tidy();
      const s = saved();
      const set = {};
      for (const k of extras()) if (!same(d[k], s[k])) set[k] = d[k] ?? null;
      for (const [k, extra] of BELONGS) if (extras().includes(extra) && d[extra] && !same(d[k], s[k])) set[k] = d[k] ?? null;
      return set;
    }
    const changed = () => Object.keys(changes()).length > 0;
    /** Three styles already and the original on the anvil: only what belongs to a pet itself (its name) can still be changed there. */
    const noRoom = () => style === 'new' && !roomFor(picked) && !(split(picked)[0] === 'pet' && Object.keys(changes()).every((k) => ['name', 'tint', 'font'].includes(k)));
    const drafted = (s) => ({ ...Object.fromEntries(extras().map((k) => [k, s[k] ?? null])), ...Object.fromEntries(BELONGS.map(([k]) => [k, s[k] ?? null])) });
    /** Something else is picked: the draft before it can be had back. what: changes of the same thing one after another (a slider, typing) count as one. */
    let last = { what: '', at: 0 };
    function change(next, what = '') {
      const now = Date.now();
      if (!what || last.what !== what || now - last.at > 1200) past = [...past.slice(-39), draft];
      last = { what, at: now };
      draft = { ...draft, ...next };
      shared = '';
    }
    /**
     * A thing on the anvil – with one of its styles, or a new one (left out: the style that is worn). again: nobody picked it – the website's
     * answer came: the list or the window one has opened meanwhile stays open.
     */
    function choose(key, id = null, again = false) {
      if (picked && forge && changed()) drafts.set(`${picked}|${style}`, draft);
      picked = key;
      const st = stylesOf(key);
      style = st?.list.some((f) => f.id === (id ?? st.on)) ? (id ?? st.on) : 'new';
      draft = drafts.get(`${key}|${style}`) ?? drafted(saved());
      past = [];
      shared = '';
      said = 'text';
      if (!again) choosing = placing = false;
      draw();
    }

    /* ── the two figures ── */
    let skinNow = null;
    async function drawFigures() {
      if (!picked) return;
      skinNow ??= await ui().skinForPreview();
      if (!alive) return;
      const [kind, id] = split(picked);
      const show = ui().figureOf(kind, id);
      if (!show) return;
      const after = Object.fromEntries(Object.entries(draft).filter(([k, v]) => v && (k !== 'ink' || FORGE.words(draft).length)));
      page.classList.toggle('for-pet', kind === 'pet');
      page.classList.toggle('for-wings', kind === 'wings');
      for (const [where, names, look] of [['left', ['left', 'a'], show.look], ['right', ['right', 'b'], { ...show.look, forge: { [kind]: Object.keys(after).length ? after : null } }]]) {
        const spot = HS.figure3d?.spot(SCENE, ...names);
        const behind = ['cape', 'back', 'wings'].includes(kind);
        const yaw = (spot?.yaw ?? (where === 'left' ? 0.25 : -0.25)) + (behind ? Math.PI : 0);
        const pose = ui().ITEM_KINDS.includes(kind) ? 'hero' : 'stand';
        // (in a small window the raised thing would go under the menu and the title: both figures are then a little smaller,
        // the left one stands further in)
        const anchor = spot && (() => {
          const at = spot.anchor();
          const pic = HS.figure3d.pictureBox();
          if (!pic || !ui().ITEM_KINDS.includes(split(picked)[0])) return at;
          const h = at.h * (innerHeight < 700 ? 0.8 : 0.92);
          return { ...at, h, ...(where === 'left' && { x: Math.max(at.x, (104 + h * pic.h * 0.62 - pic.x) / pic.w) }) };
        });
        if (views[where]) (views[where].set(look), views[where].turn(yaw), views[where].pose(pose));
        else
          views[where] = HS.figure3d.mount(boxes[where], {
            skin: { src: skinNow.src, slim: skinNow.slim, fallback: ui().mannequin() }, look, yaw, pose, drag: true, open: 0.75,
            ...(where === 'right' && { pet: { x: -15, z: 2, yaw: -0.35 } }), // (inside the window, also in a small one)
            ...(spot ? { anchor, light: spot.light } : { at: [where === 'left' ? 0.17 : 0.85, 0.68], fill: 0.34 }),
            // (no WebGL: the flat figure; the picked colours only as a light round it – the game shows the rest)
            fallback: ({ size, look: worn }) => h('div.rf-flat', ui().flatFigure(skinNow, worn, size, worn.cape || worn.back ? 'back' : 'front')),
          });
      }
      // the item up close, while its engraving is being moved
      const window2 = near.querySelector('.rf-place-view');
      if (window2 && placing) {
        const look = { [kind]: id, ...(kind !== 'wings' && { hold: kind }), forge: { [kind]: after } };
        if (views.near) views.near.set(look);
        else views.near = HS.figure3d.mount(window2, { skin: { src: skinNow.src, slim: skinNow.slim, fallback: ui().mannequin() }, look, yaw: kind === 'wings' ? Math.PI : 0, drag: true, near: kind !== 'wings', ...(kind === 'wings' && { at: [0.5, 0.96], fill: 0.62, pose: 'stand' }), shadow: 0, follow: false, light: HS.figure3d.spot?.(SCENE, 'right', 'b')?.light, fallback: ({ size }) => h('div.rf-flat', ui().pic(entryOf(picked), Math.min(180, size))) });
      }
      const many = FORGE.words(draft).length;
      const bits = [draft.color && 'kolor', draft.glow && 'blask', draft.specks && 'cząsteczki', many && (many > 1 ? `${many} napisy` : 'napis'), draft.name && 'imię'].filter(Boolean);
      clear(plates.left, h('b', 'Przed'), h('small', ...(page.classList.contains('for-wings') ? [h('span', 'jak u każdego')] : [h('span', nameOf(picked)), h('span', ' – jak u każdego')])));
      clear(plates.right, h('b', 'Po'), h('small', bits.length ? h('span', `Twoje: ${bits.join(', ')}`) : h('span', 'Wybierz coś poniżej')));
      page.style.setProperty('--rf', draft.glow ? `#${draft.glow}` : draft.color ? `#${draft.color}` : '#8fd3ff');
    }

    /* ── where the engraving stands ── */
    const placeOf = () => FORGE.WORDS.find(([k]) => k === said)[1];
    const WAYS = { shield: ['W bok', 'Góra – dół'], trident: ['Góra – dół', 'W bok'], wings: ['Bliżej – dalej', 'Góra – dół'] };
    /** One row of colours: `now` the picked one, `none` what stands for „no colour of its own”. */
    function dots(now, set, { label, none, attr, more = [] }) {
      const own = now && ![...COLORS, ...more].some(([c]) => c === now);
      const input = h('input', { type: 'color', value: `#${now ?? 'ff7a1f'}`, 'aria-label': `${label}: własny kolor` });
      const custom = h(`label.swatch.custom${own ? '.on' : ''}`, { title: 'Własny kolor', style: own ? { '--c': `#${now}` } : null }, icon(own ? 'check' : 'plus'), input);
      // (live while the colour is being picked: only the figure and the price follow, the picker stays open)
      input.addEventListener('input', () => {
        set(FORGE.hex(input.value), true);
        custom.style.setProperty('--c', input.value);
        custom.classList.add('on');
      });
      input.addEventListener('change', () => set(FORGE.hex(input.value)));
      const dot = (c, title) => h(`button.swatch${now === c ? '.on' : ''}`, { type: 'button', title, 'aria-label': `${label}: ${title}`, 'aria-pressed': String(now === c), [attr]: c, style: { '--c': `#${c}` }, onclick: () => set(c) }, now === c ? icon('check') : null);
      return h('div.swatches.rf-swatches', h(`button.swatch.none${now ? '' : '.on'}`, { type: 'button', title: none, 'aria-label': `${label}: ${none}`, 'aria-pressed': String(!now), onclick: () => set(null) }, icon('close')), COLORS.map(([c, name]) => dot(c, name)), more.length ? [h('i'), more.map(([c, name]) => dot(c, name))] : null, custom);
    }
    /** What an extra costs – or that it is paid for. */
    const tag = (k) => (has(k) ? HS.chip('Opłacone', 'ok', 'check') : ui().coins(forge?.prices[k] ?? 0));
    /** The buttons with the letters, each written in its own; `small`: only „Aa”. */
    const fonts = (after, small = false) =>
      h(`div.rf-fonts${small ? '.small' : ''}`, FONTS.map(([id, name]) => h(`button.rf-font${(draft.font ?? null) === id ? '.on' : ''}`, { type: 'button', 'data-font': id ?? '', title: name, 'aria-label': `Krój pisma: ${name}`, 'aria-pressed': String((draft.font ?? null) === id), style: fontStyle(id), onclick: () => (change({ font: id }), after()) }, small ? 'Aa' : name)));
    /** 1 2 3: which of the engravings is being written. */
    function tabs(after) {
      const kind = split(picked)[0];
      return h('div.rf-says', { role: 'group', 'aria-label': 'Który napis' }, FORGE.WORDS.map(([k], i) => {
        const before = FORGE.WORDS[i - 1]?.[0];
        const free = !before || draft[before] || draft[k] || has(k);
        return h(`button.rf-say${said === k ? '.on' : ''}${draft[k] ? '.set' : ''}`, {
          type: 'button', 'data-say': k, disabled: !free, 'aria-pressed': String(said === k), title: free ? (draft[k] ?? ['Dodaj pierwszy napis', 'Dodaj drugi napis', 'Dodaj trzeci napis'][i]) : 'Najpierw wpisz poprzedni napis',
          onclick: () => ((said = k), draft[k] || placing === false || (placing = false), after(kind)),
        }, draft[k] || i === 0 ? String(i + 1) : icon('plus'));
      }));
    }
    function drawPlace() {
      const [kind] = split(picked);
      const open = placing && Boolean(draft[said]) && extras().includes(said);
      near.hidden = !open;
      book.hidden = open || !designs;
      page.classList.toggle('placing', open || designs);
      if (!open) {
        views.near?.stop();
        views.near = null;
        clear(near);
        return designs ? drawDesigns() : clear(book);
      }
      const at = placeOf();
      const usual = FORGE.next(kind, said) ?? FORGE.usual(kind);
      const now = () => draft[at] ?? FORGE.usual(kind);
      const stage = h('div.rf-place-view');
      const moved = () => !same(draft[at], said === 'text' ? null : usual);
      const show = () => {
        drawFigures();
        foot();
        back.disabled = !moved();
      };
      const ways = WAYS[kind] ?? ['Wzdłuż', 'W poprzek'];
      const rows = [...ways, 'Wielkość'].map((name, i) => {
        const [min, max, step] = i === 2 ? [...FORGE.SIZE, 5] : [-100, 100, 5];
        const out = h('output', i === 2 ? `${now()[i]}%` : '');
        const input = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(now()[i]), 'aria-label': `Napis: ${name}` });
        const filled = () => input.style.setProperty('--p', `${((input.value - min) / (max - min)) * 100}%`);
        filled();
        input.addEventListener('input', () => {
          filled();
          const next = [...now()];
          next[i] = Number(input.value);
          change({ [at]: said === 'text' && same(next, usual) ? null : next }, `place${i}`);
          if (i === 2) out.textContent = `${next[2]}%`;
          show();
        });
        return { i, input, out, filled, el: h('label.rf-slide', h('span', name), i === 2 ? out : h('i'), input) };
      });
      const back = h('button.btn.sm', {
        type: 'button',
        disabled: !moved(),
        onclick: () => {
          change({ [at]: said === 'text' ? null : usual });
          for (const r of rows) ((r.input.value = String(usual[r.i])), (r.out.textContent = r.i === 2 ? `${usual[2]}%` : ''), r.filled());
          show();
        },
      }, icon('undo'), 'Na zwykłe miejsce');
      const again = () => (drawPlace(), drawDock());
      const ink = dots(draft.ink ?? null, (c, quick) => {
        change({ ink: c }, quick ? 'ink' : '');
        return quick ? (drawFigures(), foot()) : again();
      }, { label: 'Kolor liter', none: 'Jak blask albo kolor rzeczy', attr: 'data-ink' });
      clear(
        near,
        h('header', h('div.grow', h('b', 'Wygląd napisu'), h('small', 'Krój, kolor i miejsce – od razu widać, jak wyjdzie. Napis zawsze zostaje na przedmiocie.')), FORGE.words(draft).length > 1 ? tabs(() => (drawPlace(), drawDock())) : null, h('button.btn.ghost.icon', { type: 'button', title: 'Zamknij', 'aria-label': 'Zamknij', onclick: closePlace }, icon('close'))),
        h(
          'div.rf-place-body',
          stage,
          h(
            'div.rf-place-side',
            h('h4', h('span', 'Krój pisma'), tag('font')), fonts(again),
            h('h4', h('span', 'Kolor liter'), HS.chip('Za darmo', 'ok')), ink,
            h('div.rf-slides', rows.map((r) => r.el)),
          ),
        ),
        h('footer', back, h('button.btn.sm.primary', { type: 'button', onclick: closePlace }, icon('check'), 'Gotowe')),
      );
      views.near?.stop();
      views.near = null;
      drawFigures();
      if (!near.contains(document.activeElement)) rows[0].input.focus({ preventScroll: true });
      return undefined;
    }
    const closePlace = () => {
      placing = false;
      designs = false;
      drawPlace();
      drawDock();
    };

    /* ── „Projekty”: ready ones, and a design under a code ── */
    /** Puts a design on this thing, to try on. from: the kind it was made for – the places of its words only fit the same one. */
    function wear(design, from = null) {
      const [kind] = split(picked);
      const may = extras();
      const next = {};
      for (const k of may) if (k !== 'name') next[k] = design[k] ?? null;
      if (may.includes('text')) {
        next.ink = design.ink ?? null;
        for (const [k, at] of FORGE.WORDS) next[at] = design[k] ? (from === kind ? (design[at] ?? null) : FORGE.next(kind, k)) : null;
      }
      const left = [['glow', 'blask'], ['specks', 'cząsteczki'], ['text', 'napis']].filter(([k]) => design[k] && !may.includes(k)).map(([, name]) => name);
      change(next);
      said = 'text';
      drawPlace();
      drawDock();
      drawFigures();
      if (left.length) HS.toast('info', `Na tej rzeczy nie ma miejsca na: ${left.join(', ')}.`);
    }
    /** A new look by chance: a colour, a glow that goes with it, specks. The words stay as they are. */
    function chance() {
      const one = (list) => list[Math.floor(Math.random() * list.length)];
      const hue = Math.random() * 6;
      const hexOf = (rgb) => rgb.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
      const color = hexOf(FORGE.rgb(hue, 0.45 + Math.random() * 0.5, 0.7 + Math.random() * 0.3));
      const glow = hexOf(FORGE.rgb((hue + one([0, 0.4, 5.6, 3])) % 6, 0.4 + Math.random() * 0.45, 1));
      const all = { color, glow, pulse: one([null, ...FORGE.PULSES]), specks: one(FORGE.SPECKS), ...(FORGE.words(draft).length && { font: one(FONTS)[0] }) };
      change(Object.fromEntries(Object.entries(all).filter(([k]) => extras().includes(k))));
      drawPlace();
      drawDock();
      drawFigures();
    }
    const asDesign = () => {
      const d = tidy();
      return { v: 1, kind: split(picked)[0], ...Object.fromEntries([...extras().filter((k) => k !== 'name'), 'at', 'at2', 'at3', 'ink'].filter((k) => d[k]).map((k) => [k, d[k]])) };
    };
    function drawDesigns() {
      const may = extras();
      const empty = Object.keys(asDesign()).length < 3;
      const field = h('input.input.rf-code', { value: typed, maxLength: 24, placeholder: 'KU-0000-0000', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Kod projektu' });
      field.addEventListener('input', () => ((typed = field.value), (look.disabled = !typed.trim())));
      const look = h('button.btn.sm', { type: 'button', disabled: !typed.trim(), onclick: (e) => HS.busy(e.currentTarget, async () => {
        const res = await attempt(() => api.reforge.find(typed));
        if (!res || !alive) return;
        typed = '';
        wear(res.design, res.design.kind);
        HS.toast('ok', 'Projekt na Twojej rzeczy – na próbę. Podoba się? Kliknij „Przekuj”.');
      }) }, icon('eye'), 'Pokaż na mojej rzeczy');
      field.addEventListener('keydown', (e) => e.key === 'Enter' && !look.disabled && look.click());
      const make = shared
        ? h('div.rf-made', h('code', shared), h('button.btn.sm.primary', { type: 'button', onclick: () => HS.copyText(shared, 'Skopiowano kod projektu.') }, icon('copy'), 'Kopiuj'))
        : h('button.btn.sm.primary', { type: 'button', disabled: empty, onclick: (e) => HS.busy(e.currentTarget, async () => {
          const res = await attempt(() => api.reforge.share(asDesign()));
          if (!res || !alive) return;
          shared = res.code;
          drawDesigns();
        }) }, HS.line('grid'), 'Zrób kod');
      clear(
        book,
        h('header', h('div.grow', h('b', 'Projekty'), h('small', 'Przymierzanie nic nie kosztuje – płacisz dopiero za „Przekuj”.')), h('button.btn.ghost.icon', { type: 'button', title: 'Zamknij', 'aria-label': 'Zamknij', onclick: closePlace }, icon('close'))),
        h(
          'div.rf-place-body',
          h('div.rf-ready', DESIGNS.map(([name, d]) => {
            const on = Object.keys(d).every((k) => !may.includes(k) || draft[k] === d[k]);
            return h(`button.rf-design${on ? '.on' : ''}`, { type: 'button', 'data-design': name, 'aria-pressed': String(on), style: { '--c': `#${d.color}`, '--g': `#${d.glow}` }, onclick: () => wear({ ...d, ...Object.fromEntries([...FORGE.WORDS.flat(), 'font', 'ink'].map((k) => [k, draft[k] ?? null])) }, split(picked)[0]) }, h('i', SPECKS[d.specks][1].cloneNode(true)), h('span', name));
          })),
          h(
            'div.rf-place-side',
            h('h4', h('span', 'Twój projekt na kod')), h('p', empty ? 'Wybierz najpierw kolor, blask, cząsteczki albo napis.' : 'Wyślij go znajomym – kto wpisze kod, ma u siebie taki sam wygląd i płaci młotkami tylko za dodatki, których nie ma.'), make,
            h('h4', h('span', 'Masz kod projektu?')), h('div.rf-typed', field, look),
          ),
        ),
      );
    }

    /** Another style is worn, or the original: for nothing – and it is the one on the anvil. */
    let saving = null; // what is being saved right now: another style is put on after it, never before
    async function wearStyle(key, id, el) {
      await saving?.catch?.(() => null);
      if (!alive) return;
      if (stylesOf(key)?.on !== id) {
        const res = await HS.busy(el, () => attempt(() => api.reforge.wear(key, id)));
        if (!res || !alive) return;
        if (res.state) forge = res.state;
        bus.emit('looks');
      }
      choose(key, id || null);
    }

    /* ── picking the thing ── */
    const field = h('input.wd-search-input', { type: 'search', placeholder: 'Szukaj rzeczy…', 'aria-label': 'Szukaj rzeczy do przekucia', autocomplete: 'off', spellcheck: 'false' });
    field.addEventListener('input', HS.debounce(() => ((words = field.value.trim()), drawList()), 120));
    const search = h('label.wd-search', HS.line('search'), field);
    function drawList() {
      list.hidden = !choosing;
      page.classList.toggle('choosing', choosing);
      if (!choosing) return;
      const all = things();
      const find = HS.plain(words);
      const fits = (key) => !find || HS.plain(`${nameOf(key)} ${ui().kindLabel(entryOf(key))}`).includes(find);
      const mine = all.mine.filter(fits);
      const code = all.code.filter(fits);
      const lentNow = all.plus.filter(fits);
      const rest = others || find || !(mine.length || lentNow.length) ? all.rest.filter(fits).slice(0, 120) : [];
      // everything one has made already, the newest of each thing first
      const made = [...all.mine, ...all.code, ...all.plus, ...all.rest].filter(fits).flatMap((key) => (stylesOf(key)?.list ?? []).map((f, i) => [key, f, i + 1]).reverse());
      const madeTile = ([key, f, n]) => {
        const [kind] = split(key);
        const locked = waits(key);
        const worn = stylesOf(key).on === f.id && !locked;
        return h(
          `button.wd-tile.slot.rf-mine${locked ? '.locked' : ''}.k-${ui().ITEM_KINDS.includes(kind) ? 'item' : kind}${key === picked && style === f.id ? '.on.gold' : ''}`,
          { type: 'button', 'data-made': `${key}#${f.id}`, title: locked ? 'Zablokowany, dopóki nie masz Hammer+ albo tej rzeczy na zawsze' : 'Kliknij, żeby nosić ten wygląd', onclick: (e) => (coded(key) || locked ? choose(key, f.id) : wearStyle(key, f.id, e.currentTarget)) },
          h('span.wd-pic', dressed(ui().pic(entryOf(key), 72), f), locked ? h('i.wd-lock', { 'aria-hidden': 'true' }, icon('lock')) : null),
          h('b.ellipsis', { title: nameOf(key) }, nameOf(key)),
          h('small', h('span.rf-done', icon('hammer'), h('span', `Styl ${n}`), FORGE.words(f).length ? HS.raw(h('span.ellipsis', `„${FORGE.words(f)[0].text}”`)) : null)),
          worn ? h('i.ok-dot', { title: 'Ten wygląd nosisz' }, icon('check')) : null,
        );
      };
      const tile = (key) => {
        const [kind] = split(key);
        const f = forge?.things[key];
        return h(
          `button.wd-tile.slot.k-${ui().ITEM_KINDS.includes(kind) ? 'item' : kind}${key === picked && !(stylesOf(key) && style !== 'new') ? '.on.gold' : ''}${coded(key) ? '.coded' : ''}`,
          { type: 'button', 'data-thing': key, onclick: () => choose(key, stylesOf(key) && roomFor(key) ? 'new' : null) },
          h('span.wd-pic', ui().pic(entryOf(key), 72)),
          h('b.ellipsis', { title: nameOf(key) }, nameOf(key)),
          h('small', stylesOf(key) || f?.has.length ? h('span.rf-done', icon('hammer'), h('span', stylesOf(key) ? `${stylesOf(key).list.length} ${fmt.plural(stylesOf(key).list.length, 'styl', 'style', 'stylów')}` : 'Ma imię')) : ui().kindLabel(entryOf(key))),
          key === picked && !(stylesOf(key) && style !== 'new') ? h('i.ok-dot', icon('check')) : null,
        );
      };
      const typing = document.activeElement === field;
      const old = list.querySelector('.wd-scroll')?.scrollTop ?? 0;
      clear(
        list,
        h('header.wd-head', h('h1', 'Co przekuwasz?'), search, h('button.btn.ghost.icon', { type: 'button', title: 'Zamknij', 'aria-label': 'Zamknij', onclick: () => ((choosing = false), drawList(), drawDock()) }, icon('close'))),
        h('div.wd-bar', h('span.wd-now', h('span', 'Twoje na zawsze'), ' ', h('b', String(mine.length))), h('span.grow'), h('label.wd-mine', HS.toggle(others, (v) => ((others = v), drawList())), h('span', 'Pokaż też inne – przymierzanie nic nie kosztuje'))),
        h(
          'div.wd-scroll',
          made.length ? [h('h3.wd-group.rf-made-head', h('span', 'Twoje style z Kuźni'), ' ', h('b', String(made.length))), h('div.wd-grid', made.map(madeTile)), h('h3.wd-group', h('span', 'Zrób nowy styl'))] : null,
          mine.length ? h('div.wd-grid', mine.map(tile)) : h('p.wd-note', icon('info'), h('span', find ? 'Nie masz rzeczy o takiej nazwie.' : lentNow.length ? 'Nie masz jeszcze rzeczy na zawsze – ale te z Hammer+ też możesz przekuć.' : 'Przekuwasz to, co masz: rzeczy kupione, z sezonu i te z Hammer+. Na razie przymierz kolory na dowolnej rzeczy ze Sklepu.')),
          lentNow.length ? [h('h3.wd-group', h('span', 'Masz z Hammer+ – style działają, dopóki masz Hammer+')), h('div.wd-grid', lentNow.map(tile))] : null,
          code.length ? [h('h3.wd-group', h('span', 'Z kodu – nie do przekucia')), h('div.wd-grid', code.map(tile))] : null,
          rest.length ? [h('h3.wd-group', h('span', 'Ze Sklepu – na próbę')), h('div.wd-grid', rest.map(tile))] : null,
        ),
      );
      list.querySelector('.wd-scroll').scrollTop = old;
      if (typing) field.focus();
    }

    /* ── the four extras ── */
    function swatches(k) {
      return dots(draft[k] ?? null, (c, quick) => {
        change({ [k]: c }, quick ? k : '');
        if (quick) return void (drawFigures(), foot());
        drawDock();
        drawFigures();
        return undefined;
      }, { label: EXTRAS[k][0], none: 'Bez', attr: 'data-color', more: k === 'color' ? SHADES : [] });
    }
    /** The glow: its colour and what it does. */
    function shining() {
      const set = (id) => (change({ pulse: id }), drawDock(), drawFigures());
      return [
        swatches('glow'),
        h('div.rf-modes', { role: 'group', 'aria-label': 'Efekt blasku' }, PULSES.map(([id, name]) => h(`button.rf-mode${(draft.pulse ?? null) === id ? '.on' : ''}`, { type: 'button', 'data-pulse': id ?? '', disabled: Boolean(id) && !draft.glow, 'aria-pressed': String((draft.pulse ?? null) === id), title: id && !draft.glow ? 'Najpierw wybierz kolor blasku' : `Efekt blasku: ${name}`, onclick: () => set(id) }, name)), h('span.rf-mode-cost', tag('pulse'))),
      ];
    }
    function specks() {
      const set = (id) => {
        change({ specks: id });
        drawDock();
        drawFigures();
      };
      return h(
        'div.rf-specks',
        h(`button.rf-speck${draft.specks ? '' : '.on'}`, { type: 'button', title: 'Bez cząsteczek', 'aria-label': 'Bez cząsteczek', 'aria-pressed': String(!draft.specks), onclick: () => set(null) }, icon('close')),
        FORGE.SPECKS.map((id) => h(`button.rf-speck.s-${id}${draft.specks === id ? '.on' : ''}`, { type: 'button', 'data-speck': id, title: SPECKS[id][0], 'aria-label': SPECKS[id][0], 'aria-pressed': String(draft.specks === id), onclick: () => set(id) }, SPECKS[id][1].cloneNode(true))),
      );
    }
    function engraving() {
      const input = h('input.input.rf-word', { maxLength: 12, value: draft[said] ?? '', placeholder: said === 'text' ? 'np. GG' : 'np. PRO', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Napis – od 1 do 12 znaków', style: fontStyle(draft.font) });
      const nick = FORGE.text(String(state.account?.name ?? '').slice(0, 12));
      const box = h('div.rf-engrave');
      const set = (v) => {
        const word = FORGE.text(v);
        input.classList.toggle('bad', Boolean(v.trim()) && !word);
        const at = placeOf();
        change({ [said]: word, ...(word && !draft[said] && !draft[at] && { [at]: FORGE.next(split(picked)[0], said) }) }, said);
        where.disabled = !word;
        if (!word && placing) closePlace();
        // (the field somebody types into stays the same one: only the buttons round it follow)
        box.querySelector('.rf-says').replaceWith(switches());
        drawFigures();
        foot();
      };
      input.addEventListener('input', () => set(input.value));
      const switches = () => tabs(() => {
        placing = false;
        drawPlace();
        drawDock();
        dock.querySelector('.rf-word')?.focus();
      });
      const where = h(`button.btn.sm.rf-where${placing ? '.on' : ''}`, { type: 'button', disabled: !draft[said], title: 'Krój i kolor liter, miejsce na przedmiocie i wielkość', onclick: () => ((placing = !placing), (designs = false), drawPlace(), drawDock()) }, HS.line('move'), h('span', 'Wygląd napisu'));
      clear(box, h('div.rf-line', switches(), input), where, nick && draft[said] !== nick ? h('button.btn.sm', { type: 'button', title: 'Wstaw swój nick', onclick: () => ((input.value = nick), set(nick)) }, 'Mój nick') : null);
      return box;
    }
    /** A pet's own name and its colour. */
    function naming() {
      const input = h('input.input.rf-word', { maxLength: FORGE.NAME_MAX, value: draft.name ?? '', placeholder: 'np. Reksio', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Imię zwierzaka – od 1 do 16 znaków', style: fontStyle(draft.font) });
      input.addEventListener('input', () => {
        const word = FORGE.name(input.value);
        input.classList.toggle('bad', Boolean(input.value.trim()) && !word);
        change({ name: word }, 'name');
        drawFigures();
        foot();
      });
      const dot = (c, title) =>
        h(`button.swatch${(draft.tint ?? null) === c ? '.on' : ''}`, {
          type: 'button', title, 'aria-label': `Kolor imienia: ${title}`, 'aria-pressed': String((draft.tint ?? null) === c), 'data-tint': c ?? '', style: { '--c': `#${c ?? 'ffffff'}` },
          onclick: () => (change({ tint: c }), drawDock(), drawFigures()),
        }, (draft.tint ?? null) === c ? icon('check') : null);
      return h('div.rf-name', input, h('div.swatches.rf-swatches', dot(null, 'Biały'), COLORS.filter(([c]) => c !== 'f4f6fb').map(([c, title]) => dot(c, title))), h('div.rf-line', fonts(() => (drawDock(), drawFigures()), true), h('span.rf-mode-cost', tag('font'))));
    }
    const payBox = h('div.rf-pay');
    /** The line under the extras: what it costs now and the button. */
    function foot() {
      const st = ui().current();
      const sum = cost();
      const mine = mayForge(picked);
      const short = Math.max(0, sum - (st?.hammers ?? 0));
      const n = toPay().length;
      const go = h('button.go.rf-go', { type: 'button', disabled: forge?.on === false || (mine && !changed()) }, icon('hammer'));
      if (coded(picked)) {
        go.disabled = true;
        go.append(h('span', 'Rzecz z kodu'));
      } else if (!mine) {
        const e = ui().entryOf(picked);
        go.disabled = !e || e.owned;
        if (waits(picked)) go.replaceChildren(icon('lock'));
        go.append(h('span', waits(picked) ? 'Kup na zawsze' : 'Najpierw kup tę rzecz'), e ? ui().coins(e.price) : '');
        go.onclick = () => ui().itemDialog(picked, { onDone: () => refreshHeld().then(draw) });
      } else if (noRoom()) {
        go.disabled = true;
        go.append(h('span', 'Masz już 3 style'));
      } else if (short) {
        go.disabled = false;
        go.append(h('span', 'Brakuje Ci'), ui().coins(short));
        go.onclick = () => ui().openPacks();
      } else {
        go.append(h('span', n ? 'Przekuj za' : 'Zapisz'), n ? ui().coins(sum) : '');
        go.onclick = () => apply(go);
      }
      const back = h('button.btn.icon.rf-back', { type: 'button', disabled: !past.length, title: 'Cofnij ostatnią zmianę', 'aria-label': 'Cofnij ostatnią zmianę', onclick: () => ((draft = past.pop()), (shared = ''), (last = { what: '', at: 0 }), draft[said] || (said = 'text'), drawPlace(), drawDock(), drawFigures()) }, icon('undo'));
      const more = coded(picked) ? null : [h(`button.btn.rf-book${designs ? '.on' : ''}`, { type: 'button', title: 'Gotowe projekty i kody', onclick: () => ((designs = !designs), (placing = false), drawPlace(), drawDock()) }, HS.line('grid'), h('span', 'Projekty')), h('button.btn.rf-luck', { type: 'button', title: 'Wylosuj wygląd – na próbę, za darmo', onclick: chance }, HS.line('dice'), h('span', 'Losuj'))];
      clear(payBox, h('p', icon('info'), h('span', coded(picked) ? 'Tę rzecz masz z kodu – takich rzeczy nie da się przekuć.' : waits(picked) ? 'Twoje style są zapisane, ale zablokowane: Hammer+ się skończył. Wrócą, gdy znowu masz Hammer+ albo kupisz tę rzecz na zawsze.' : noRoom() ? 'Ta rzecz ma już 3 style – więcej się nie zmieści. Wybierz jeden u góry, żeby go zmienić.' : lent(picked) ? 'Masz tę rzecz z Hammer+. Styl zostaje zapisany, a nosisz go, dopóki działa Hammer+ – albo zawsze, gdy kupisz rzecz na zawsze.' : forge?.on === false ? 'Kuźnia jest teraz zamknięta – spróbuj później.' : ui().ITEM_KINDS.includes(split(picked)[0]) ? 'Każdy styl masz na zawsze, a oryginał zostaje. W grze ta rzecz czeka w „Kuźni stylów” (prawy Shift) – tam dołożysz jej wygląd tylko dla siebie.' : 'Każdy styl płacisz raz i masz go na zawsze, a oryginał zostaje. Widzą go inni gracze z Hammer Client.')), back, more, go);
    }
    function drawDock() {
      if (!picked) return;
      const body = { color: () => swatches('color'), glow: shining, specks, text: engraving, name: naming };
      const may = extras();
      clear(
        dock,
        h(
          'div.rf-extras',
          Object.entries(EXTRAS).filter(([k]) => k !== (may.includes('name') ? 'text' : 'name')).map(([k, [name, hint, ic]]) => {
            const can = may.includes(k);
            return h(
              `div.glass-soft.rf-extra.x-${k}${draft[k] || (k === 'text' && FORGE.words(draft).length) ? '.picked' : ''}${can ? '' : '.off'}`,
              { 'data-extra': k },
              h('div.rf-extra-head', h('span.rf-extra-ico', { style: draft[k] && ['color', 'glow'].includes(k) ? { '--c': `#${draft[k]}` } : null }, HS.line(ic)), h('div.grow', h('b', name), h('small', can ? hint : 'na skrzydłach i przedmiotach w ręce')), can ? tag(k === 'text' ? said : k) : null),
              can ? body[k]() : null,
            );
          }),
        ),
        payBox,
      );
      foot();
      page.style.setProperty('--rf-dock', `${dock.offsetHeight}px`);
    }
    function drawHead() {
      clear(
        head,
        h('h1', 'Przekuwanie'),
        h('p', 'Ta sama rzecz, ale tylko Twoja'),
        picked
          ? h('div.rf-row', h('button.glass-btn.rf-pick', { type: 'button', 'aria-expanded': String(choosing), title: 'Wybierz inną rzecz', onclick: () => ((choosing = !choosing), drawList(), choosing && setTimeout(() => field.focus(), 40)) }, h('span.rf-pick-pic', ui().pic(entryOf(picked), 40)), h('span.rf-pick-txt', h('b.ellipsis', nameOf(picked)), h('small', coded(picked) ? 'Z kodu – nie do przekucia' : waits(picked) ? 'Zablokowane – potrzebny Hammer+' : lent(picked) ? 'Masz z Hammer+' : mayForge(picked) ? ui().kindLabel(entryOf(picked)) : 'Na próbę – jeszcze nie Twoja')), icon('chevron-down')), stylesOf() ? stylesRow(stylesOf(), { now: style === 'new' && stylesOf().on === 0 && !changed() ? 0 : style, locked: waits(picked), pick: (id, el) => (waits(picked) ? choose(picked, id || 'new') : wearStyle(picked, id, el)), fresh: mayForge(picked) && roomFor(picked) ? () => choose(picked, 'new') : null }) : null)
          : null,
      );
    }

    async function apply(btn) {
      const buy = toPay();
      const set = changes();
      const sent = draft;
      saving = HS.busy(btn, async () => {
        const res = await attempt(() => api.reforge.apply(picked, { style, buy, set }));
        if (!res) return;
        if (res.state) forge = res.state;
        drafts.delete(`${picked}|${style}`);
        if (res.styles?.on) style = res.styles.on; // (a new one has its number now)
        // (what somebody has already picked anew while the website was answering stays)
        const meanwhile = draft !== sent;
        if (!meanwhile) ((draft = drafted(saved())), (past = []));
        // the hammer falls: a flash on the anvil, sparks, the page trembles
        page.classList.remove('struck');
        void page.offsetWidth;
        page.classList.add('struck');
        clear(strike, ui().fx.embers(34, `strike${Date.now()}`, 260));
        setTimeout(() => page.classList.remove('struck'), 1300);
        HS.sound?.play?.('success');
        HS.toast('ok', buy.length ? 'Przekute! Styl jest zapisany na zawsze – oryginał też zostaje.' : 'Zapisane.');
        HS.seasonUi.gained(res.season);
        bus.emit('looks');
        ui().load({ force: true }).catch(() => {});
        if (meanwhile) follow();
        else draw();
      });
      await saving;
    }

    function draw() {
      if (!alive) return;
      const st = ui().current();
      const waiting = !picked || !forge || !st;
      page.classList.toggle('waiting', waiting);
      if (waiting) {
        clear(head, h('h1', 'Przekuwanie'), h('p', 'Ta sama rzecz, ale tylko Twoja'));
        const signed = state.account && !state.account.needsLogin;
        return void clear(
          dock,
          !signed
            ? h('div.shop-missing', HS.empty('hammer', 'Zaloguj się, żeby przekuwać', 'Przekute rzeczy są przypisane do Twojego konta Minecraft.', h('button.btn.primary', { onclick: () => HS.login() }, icon('user-plus'), 'Zaloguj się kontem Microsoft')))
            : failed
              ? h('div.shop-missing', HS.empty('warning', 'Kuźnia jest teraz niedostępna', failed, h('button.btn', { type: 'button', onclick: () => load() }, icon('refresh'), 'Spróbuj ponownie')))
              : h('div.skeleton', { style: { height: '150px', width: '100%' } }),
        );
      }
      drawHead();
      drawList();
      drawDock();
      drawPlace();
      drawFigures();
      return undefined;
    }

    async function refreshHeld() {
      held = (await api.codes.state().catch(() => null))?.unlocked ?? held ?? {};
    }
    /** Everything drawn again – but the field a word is being typed into stays the same one (only the line with the price follows). */
    function follow() {
      if (!dock.contains(document.activeElement?.closest?.('input') ?? null)) return draw();
      drawHead();
      drawList();
      drawFigures();
      return foot();
    }
    async function load() {
      failed = null;
      draw();
      try {
        const [kept, worn] = await Promise.all([api.reforge.state().catch(() => null), api.plus.cosmetics().catch(() => null), refreshHeld(), ui().loadLists(), ui().load()]);
        forge = kept ?? forge;
        if (!alive) return;
        if (!picked) {
          const { mine: own, plus } = things();
          const mine = [...own, ...plus];
          // what is worn and one's own first, else the newest of one's own, else something to try on
          picked = mine.find((key) => worn?.[split(key)[0]] === split(key)[1]) ?? mine[0] ?? (ui().entryOf(TRY) ? TRY : things().rest[0] ?? null);
        }
        // (what was picked or typed in the first moment, before all of this had come, stays)
        const early = { ...draft };
        const which = wanted;
        wanted = null;
        if (picked && !Object.keys(early).length) choose(picked, which, true);
        else if (picked) {
          draft = { ...drafted(saved()), ...early };
          follow();
        }
        const fresh = await api.reforge.refresh();
        if (!alive) return;
        const still = !changed();
        const was = JSON.stringify(saved());
        forge = fresh;
        // (a field somebody has just clicked into stays the same one – unless the website knows something else about this thing)
        const typing = dock.contains(document.activeElement?.closest?.('input') ?? null);
        if (picked && still && !(typing && JSON.stringify(saved()) === was)) choose(picked, which ?? (stylesOf()?.list.some((f) => f.id === style) ? style : null), true);
        else follow();
      } catch (err) {
        failed = err?.message ?? String(err);
        draw();
      }
    }
    clear(root, page);
    load();
    const onKey = (e) => {
      if (e.key === 'Escape' && (placing || designs) && !choosing && !document.getElementById('modal-root')?.lastElementChild) return closePlace();
      if (e.key !== 'Escape' || !choosing || document.getElementById('modal-root')?.lastElementChild) return;
      choosing = false;
      drawList();
    };
    document.addEventListener('keydown', onKey);
    const offs = [
      // (never while a word is being typed: only the line with the price follows)
      bus.calm('hammers', () => (dock.contains(document.activeElement?.closest?.('input') ?? null) ? foot() : draw())),
      bus.on('codes', () => refreshHeld().then(() => alive && drawHead())),
      // the website's own answer came (a price, a thing that is not for the forge): what is being set stays as it is
      bus.calm('reforge', (st) => {
        if (!st || !forge || !picked) return;
        forge = st;
        drawHead();
        drawList();
        if (dock.contains(document.activeElement?.closest?.('input') ?? null)) foot();
        else drawDock();
      }),
      bus.on('accounts', () => ((skinNow = null), (picked = null), (forge = null), (draft = {}), (style = 'new'), drafts.clear(), load())),
    ];
    return () => {
      alive = false;
      document.removeEventListener('keydown', onKey);
      for (const v of Object.values(views)) v?.stop();
      offs.forEach((off) => off());
    };
  }

  HS.views.reforge = { title: 'Przekuwanie', icon: 'hammer', parent: 'shop', scene: SCENE, lively: true, render };
  HS.reforgeUi = {
    /** style: which one of the thing's styles – a number, 'new'; left out: the one that is worn. */
    open(key, style = null) {
      if (key) picked = key;
      wanted = style;
      if (HS.nav?.current() === 'reforge') HS.refreshView();
      else HS.go('reforge');
    },
    SPECKS, stylesRow, dressed,
  };
})();
