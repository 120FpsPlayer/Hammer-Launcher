'use strict';
/* Szafa → „Efekty”: what Hammer Client shows on the player's own screen – kill and hit effects, the sword trail,
   „Energia”, the jump ring, the dissolve and the colour of the enchantment glint. One effect at a time: moving tiles to
   pick from (strips of frames drawn by the game's own code, assets/effects) and under them every option the module has
   in the game. The list and the options come from the main process (gameeffects.js) – the same settings as in the game's
   panel (right Shift): changed there, they change here, and the other way round. HS.effectsUi.card(…) is drawn by
   views/skin.js. At the end of the row stand „Tytuł” and „Wejście” (the owner, 29 December: „tytuł i wejście dodaj do zakładki
   efekty”): they are worn like a hat, others see them, and views/skin.js draws their tiles.
   What is picked is seen on the big figure beside the panel too (around, show; js/figurefx.js) – and what is under the mouse. */

(() => {
  const { api, h, clear, icon, attempt, bus } = HS;

  /** The effects in the page's order: [id, short name, „without” label, icon (search), what it does and where it is in the game]. */
  const PLACES = [
    ['killfx', 'Zabójstwo', 'Bez efektu', 'skull', 'Odpala się tam, gdzie padł mob albo gracz, którego pokonał Twój cios.', 'Wygląd'],
    ['hitfx', 'Trafienie', 'Bez efektu', 'star', 'Leci z miejsca, w które trafiasz. Przy krytyku jest go dużo więcej.', 'Wygląd'],
    ['swordtrail', 'Ślad miecza', 'Bez śladu', 'wind', 'Świecący łuk zostaje za każdym Twoim machnięciem.', 'Wygląd'],
    ['aura', 'Energia', 'Bez energii', 'fire', 'Światła, pierścienie albo krąg wokół Ciebie – najlepiej widać je w widoku F5.', 'Wygląd'],
    ['jumpring', 'Krąg skoku', 'Bez kręgu', 'ring', 'Gdy skaczesz, na ziemi zostaje świecący krąg.', 'Świat'],
    ['dissolve', 'Rozpad', 'Bez rozpadu', 'sparkles', 'Pokonany mob rozpada się na drobinki w swoich kolorach.', 'Świat'],
    ['glintcolor', 'Połysk', 'Jak w grze', 'magic', 'Zaklęte przedmioty i zbroja błyszczą w Twoim kolorze zamiast fioletu.', 'Wygląd'],
  ];
  /** The places of the row that are worn, not switched on: [slot, title]. Their tiles are views/skin.js's. */
  const WORN = [['title', 'Tytuł'], ['entrance', 'Wejście']];
  const isWorn = (id) => WORN.some(([w]) => w === id);
  /** Ready colours (RGB) for every colour option – and the tiles of „Połysk”: [colour, name]. */
  const COLORS = [[0xffc83a, 'Złoty'], [0xff7a1f, 'Pomarańczowy'], [0xff3b46, 'Czerwony'], [0xff5cc8, 'Różowy'], [0xa86bff, 'Fioletowy'], [0x38d8ff, 'Błękitny'], [0x3ae07a, 'Zielony'], [0xffffff, 'Biały']];
  const RAINBOW = 'Tęcza';
  const ARGB = 0xff000000;
  const hex = (n) => `#${(n % 0x1000000).toString(16).padStart(6, '0')}`;

  let open = 'killfx';
  let data = null; // { effects, pictures, picked, plus } as last heard
  /** The main process told about a change made in the game (or another window of the page asked): the open page draws itself again. */
  // An item skin put on in the game's „Kuźnia stylów”: the Szafa and the figure on every page wear it at once.
  api.on?.('look:changed', () => {
    HS.bus.emit('looks');
    HS.bus.emit('codes');
  });
  api.on?.('effects:changed', (state) => {
    if (!Array.isArray(state?.effects)) return;
    data = state;
    bus.emit('effects', state);
  });

  async function load() {
    const state = await api.effects?.state?.().catch(() => null);
    if (Array.isArray(state?.effects)) data = state;
    return data;
  }

  const placeOf = (id) => PLACES.find(([p]) => p === id) ?? PLACES[0];
  const effectOf = (id) => data?.effects.find((e) => e.id === id) ?? null;
  const pickedOf = (id) => data?.picked?.[id] ?? { on: false, set: {} };
  const plusOnly = (effect) => effect.settings.every((s) => s.plus);
  /** The option that is picked with the tiles: the first one with choices. */
  const styleOf = (effect) => effect.settings.find((s) => s.type === 'choice') ?? null;
  const valueOf = (effect, s, key = s.key) => pickedOf(effect.id).set[key] ?? (key === s.key ? s.def : false);
  const colorName = (rgb) => COLORS.find(([c]) => c === rgb)?.[1] ?? 'Własny kolor';

  /** What an effect is set to, in a word – null when it is off. */
  function nameOf(id) {
    const effect = effectOf(id);
    if (!effect || !pickedOf(id).on) return null;
    if (plusOnly(effect) && !data.plus) return null; // (a Hammer+ option without Hammer+ does nothing)
    const s = styleOf(effect);
    if (s) return s.options.find((o) => o.id === valueOf(effect, s))?.name ?? null;
    const c = effect.settings.find((x) => x.type === 'color');
    return valueOf(effect, c, `${c.key}.chroma`) ? RAINBOW : colorName(valueOf(effect, c) % 0x1000000);
  }

  /** The moving picture of an option: a strip of frames that slides by whole frames (a transform – nothing is painted again). */
  function picture(option, cls = '') {
    const p = data?.pictures?.[option];
    if (!p) return h('span.fxp.none', icon('sparkles'));
    // (what is round the player comes in two layers, with their own skin between them)
    const film = p.figure ? HS.figureFx.strip(option, p) : h('i', { style: { backgroundImage: `url("assets/effects/${option}.webp")` } });
    return h(`span.fxp${cls}`, { 'aria-hidden': 'true', style: { '--frames': String(p.frames), '--dur': `${p.frames * p.ms}ms`, '--best': String(p.best) } }, film);
  }
  /** „Połysk”: our sword with a shine of this colour running over it ('' = the game's violet, 'rainbow'). */
  const glint = (rgb, cls = '') => h(`span.fxg${rgb === 'rainbow' ? '.rainbow' : ''}${cls}`, { 'aria-hidden': 'true', style: { '--c': typeof rgb === 'number' ? hex(rgb) : '#a45cff' } }, h('img', { src: 'assets/itemskins/sword_hammer.png', alt: '', draggable: 'false' }), h('i'));

  /** „Na sobie” → Efekty: how many are on and which. */
  function summary() {
    const names = PLACES.filter(([id]) => nameOf(id)).map(([, name]) => name);
    return { ready: Boolean(data?.effects.length), names };
  }

  /** The open place – one that is there: without the list of effects the two worn ones are left. */
  function now() {
    if (!isWorn(open) && !effectOf(open)) open = data?.effects.length ? data.effects[0].id : 'title';
    return open;
  }
  /**
   * The row over the tiles – the same as over „Przedmioty” or „Ubrania”: one effect at a time, a green dot on what is switched
   * on. go(id): the page opens a place; worn: { title, entrance } – the names of what one has on.
   */
  function places(go, worn = {}) {
    const at = now();
    const place = (id, title, name, none, dot) => h(`button.wd-place${at === id ? '.on' : ''}${name ? '.worn' : ''}`, { type: 'button', role: 'tab', 'aria-selected': String(at === id), 'data-slot': id, title: name ?? none, onclick: () => go(id) }, h('span', title), name ? h('i.wd-dot', { title: dot }) : null);
    return h(
      'div.wd-places.many',
      { role: 'tablist' },
      PLACES.filter(([id]) => effectOf(id)).map(([id, title, none]) => place(id, title, nameOf(id), none, 'Włączone')),
      WORN.map(([id, title]) => place(id, title, worn[id] || null, null, 'Na sobie')),
    );
  }
  /** Beside the row: what the open effect costs. (A title and an entrance have their price on the tile – there „Tylko moje” stands.) */
  function price() {
    const effect = effectOf(now());
    if (!effect) return null;
    return plusOnly(effect) ? HS.chip('Hammer+', 'gold', 'crown') : HS.chip('Za darmo', 'ok', 'check');
  }

  /** Every option of an effect as it is set now – or as the tile under the mouse would set it (over: { on, set }). null: it is off. */
  function valuesOf(id, over = null) {
    const effect = effectOf(id);
    if (!effect || (plusOnly(effect) && !data.plus && !over)) return null;
    const picked = pickedOf(id);
    if (!(over ? over.on : picked.on)) return null;
    const out = {};
    for (const s of effect.settings) {
      out[s.key] = over?.set?.[s.key] ?? picked.set[s.key] ?? s.def;
      if (s.rainbow) out[`${s.key}.chroma`] = over?.set?.[`${s.key}.chroma`] ?? picked.set[`${s.key}.chroma`] ?? false;
    }
    return out;
  }
  const rgb = (argb) => argb % 0x1000000;
  /**
   * What runs round the big figure (js/figurefx.js layer().set): „Energia” whatever tab is open, the jump ring while its place
   * is. tried: { id, on, set } – the tile under the mouse.
   */
  function around({ ring = false, tried = null } = {}) {
    const a = valuesOf('aura', tried?.id === 'aura' ? tried : null);
    const j = ring ? valuesOf('jumpring', tried?.id === 'jumpring' ? tried : null) : null;
    return {
      energy: a && { style: a.aura_style, color: rgb(a.aura_color), color2: rgb(a.aura_color2), chroma: a['aura_color.chroma'], amount: a.aura_amount },
      ring: j && { style: j.ring_style, color: rgb(j.ring_color), color2: rgb(j.ring_color2), chroma: j['ring_color.chroma'], size: j.ring_size, sparks: j.ring_sparks, land: j.ring_land },
    };
  }
  /** The moving picture of the open effect that happens to somebody else or to a thing (a kill, a hit, a cut, the glint), for the scene: { key, feet (how far down in it the ground is), el() } – null: nothing to show. */
  function show(tried = null) {
    const id = tried?.id ?? now();
    if (['aura', 'jumpring'].includes(id) || isWorn(id)) return null;
    const v = valuesOf(id, tried);
    if (!v) return null;
    if (id === 'glintcolor') {
      const shine = effectOf(id).settings.find((s) => s.type === 'color');
      const color = v[`${shine.key}.chroma`] ? 'rainbow' : rgb(v[shine.key]);
      return { key: `${id}:${color}`, feet: 0.92, el: () => glint(color, '.big') };
    }
    const option = v[styleOf(effectOf(id)).key];
    const pic = data.pictures?.[option];
    return pic ? { key: option, feet: pic.feet ?? 0.82, el: () => picture(option, '.big') } : null;
  }

  /** The tiles of the tab and the options under them. redraw: the page draws itself again (also „Na sobie” on the left); tryOn: the tile under the mouse – { id, on, set }, null. */
  function card(redraw, tryOn = () => {}) {
    if (!data?.effects.length) return h('section.card.cosmetics-card.effects-card', HS.empty('sparkles', 'Efekty nie są dostępne', 'Nie udało się wczytać listy efektów. Uruchom launcher ponownie.'));
    const effect = effectOf(now());
    const picked = pickedOf(open);
    const [, , noneLabel, , about, gameTab] = placeOf(open);
    const gold = plusOnly(effect);
    const locked = gold && !data.plus;

    const change = async (patch, okText = null) => {
      const res = await attempt(() => api.effects.set(open, patch), okText ?? undefined);
      if (res) data = res;
      HS.afterPress(redraw); // (the answer may come while the next tile or button is already pressed – its click would be lost)
    };

    const tile = ({ key, pic, name, sub, active, set, lock = false }) => {
      const id = open;
      const el = h(
        `button.wd-tile.slot.fxt${active ? '.on.gold' : ''}${lock ? '.locked' : ''}`,
        { type: 'button', 'aria-pressed': String(active), 'data-effect': key, title: lock ? 'Funkcja Hammer+ – kliknij, żeby zobaczyć' : active ? 'To jest teraz wybrane' : 'Kliknij, żeby wybrać', onclick: () => (lock ? HS.go('plus') : !active && HS.busy(el, () => change(set))) },
        h('span.wd-pic', pic, lock ? h('i.wd-lock', { 'aria-hidden': 'true' }, icon('lock')) : null),
        h('b.ellipsis', { title: name }, name),
        h('small', lock ? 'Hammer+' : sub),
        active ? h('i.ok-dot', { title: 'Wybrane' }, icon('check')) : null,
      );
      el.addEventListener('pointerenter', () => tryOn({ id, on: true, ...set }));
      el.addEventListener('pointerleave', () => tryOn(null));
      return el;
    };

    const style = styleOf(effect);
    const tiles = [tile({ key: `${open}:none`, pic: open === 'glintcolor' ? glint('') : icon('close'), name: noneLabel, sub: 'Wyłącz', active: !picked.on || locked, set: { on: false } })];
    const shine = effect.settings.find((s) => s.type === 'color');
    if (style) {
      for (const o of style.options) {
        tiles.push(tile({ key: o.id, pic: picture(o.id), name: o.name, sub: gold ? 'Hammer+' : 'Za darmo', active: picked.on && valueOf(effect, style) === o.id, lock: locked, set: { on: true, set: { [style.key]: o.id } } }));
      }
    } else {
      const rainbow = valueOf(effect, shine, `${shine.key}.chroma`);
      const color = rgb(valueOf(effect, shine));
      for (const [c, name] of COLORS) tiles.push(tile({ key: `${open}:${hex(c)}`, pic: glint(c), name, sub: gold ? 'Hammer+' : 'Za darmo', active: !locked && picked.on && !rainbow && color === c, lock: locked, set: { on: true, set: { [shine.key]: ARGB + c, [`${shine.key}.chroma`]: false } } }));
      if (shine.rainbow) tiles.push(tile({ key: `${open}:rainbow`, pic: glint('rainbow'), name: RAINBOW, sub: gold ? 'Hammer+' : 'Za darmo', active: !locked && picked.on && rainbow, lock: locked, set: { on: true, set: { [`${shine.key}.chroma`]: true } } }));
    }

    return h(
      'section.effects-card',
      { 'data-effect-card': open },
      h('div.wd-grid.effects', { 'data-slot': open }, tiles),
      picked.on && !locked ? options(effect, style, change) : null,
      h(
        'p.hint',
        { style: { marginTop: '12px' } },
        h('span', about),
        ' ',
        h('span', 'Widzisz to tylko Ty.'),
        ' ',
        h('span', gameTab === 'Świat' ? 'To samo zmienisz w grze: prawy Shift → Świat.' : 'To samo zmienisz w grze: prawy Shift → Wygląd.'),
      ),
    );
  }

  /** Every other option of an effect that is on, as the game's panel has them. */
  function options(effect, style, change) {
    const shown = (s) => !s.when || s.when.in.includes(valueOf(effect, effect.settings.find((x) => x.key === s.when.key)));
    const list = effect.settings.filter((s) => s !== style && shown(s) && !(effect.settings.length === 1 && s.type !== 'color'));
    const changed = list.some((s) => pickedOf(effect.id).set[s.key] !== undefined && pickedOf(effect.id).set[s.key] !== s.def) || list.some((s) => s.type === 'color' && valueOf(effect, s, `${s.key}.chroma`));
    const reset = h('button.btn.sm.ghost', { type: 'button', disabled: !changed }, icon('undo'), 'Przywróć domyślne');
    reset.onclick = () => HS.busy(reset, () => change({ set: Object.fromEntries(effect.settings.filter((s) => s !== style).flatMap((s) => [[s.key, s.def], ...(s.rainbow ? [[`${s.key}.chroma`, false]] : [])])) }));
    return h(
      'div.fxo',
      h('div.fxo-head', icon('sliders'), h('b.grow', 'Ustawienia efektu'), effect.settings.length > 1 ? reset : null),
      h('div.fxo-rows', list.map((s) => row(effect, s, change))),
    );
  }

  function row(effect, s, change) {
    const v = valueOf(effect, s);
    // („Kto się liczy: Moby”, „Dźwięk trafienia” – the heading of the game's panel says what a short name belongs to)
    const label = s.section && s.type !== 'choice' && s.section !== s.name ? h('span.fxo-name', h('span', s.name), h('small', s.section)) : h('span.fxo-name', h('span', s.type === 'choice' && s.section ? s.section : s.name));
    if (s.type === 'switch') return h('label.fxo-row', { 'data-option': s.key }, label, HS.toggle(v, (x) => change({ set: { [s.key]: x } })));
    if (s.type === 'choice') return h('div.fxo-row', { 'data-option': s.key }, label, HS.select(s.options.map((o) => ({ value: o.id, label: o.name })), v, (x) => change({ set: { [s.key]: x } })));
    if (s.type === 'slider') {
      const text = (n) => (s.step >= 1 ? String(Math.round(n)) : s.suffix === '%' ? String(Math.round(n * 100)) : n.toFixed(2).replace(/0$/, '')) + s.suffix;
      const out = h('output', text(v));
      const input = HS.range(h('input', { type: 'range', min: s.min, max: s.max, step: s.step, value: v, 'aria-label': s.name }));
      input.addEventListener('input', () => (out.textContent = text(Number(input.value))));
      input.addEventListener('change', () => change({ set: { [s.key]: Number(input.value) } }));
      return h('div.fxo-row', { 'data-option': s.key }, label, h('span.fxo-range', input, out));
    }
    const rainbow = s.rainbow && valueOf(effect, s, `${s.key}.chroma`);
    const color = rgb(v);
    const own = !rainbow && !COLORS.some(([c]) => c === color);
    const set = (c) => change({ set: { [s.key]: ARGB + c, ...(s.rainbow && { [`${s.key}.chroma`]: false }) } });
    const picker = h('input', { type: 'color', value: hex(color), 'aria-label': 'Własny kolor' });
    picker.addEventListener('change', () => set(parseInt(picker.value.slice(1), 16)));
    return h(
      'div.fxo-row.wide',
      { 'data-option': s.key },
      label,
      h(
        'span.swatches.fxo-colors',
        COLORS.map(([c, name]) => h(`button.swatch${!rainbow && c === color ? '.on' : ''}`, { type: 'button', title: name, 'aria-label': name, 'aria-pressed': String(!rainbow && c === color), style: { '--c': hex(c) }, onclick: () => set(c) }, !rainbow && c === color ? icon('check') : null)),
        s.rainbow ? h(`button.swatch.rainbow${rainbow ? '.on' : ''}`, { type: 'button', title: RAINBOW, 'aria-label': RAINBOW, 'aria-pressed': String(rainbow), onclick: () => change({ set: { [`${s.key}.chroma`]: true } }) }, rainbow ? icon('check') : null) : null,
        h(`label.swatch.custom${own ? '.on' : ''}`, { title: 'Własny kolor', style: own ? { '--c': hex(color) } : null }, icon(own ? 'check' : 'plus'), picker),
      ),
    );
  }

  const known = (id) => isWorn(id) || PLACES.some(([p]) => p === id);
  HS.effectsUi = { load, places, price, card, summary, picture, now, isWorn, known, around, show, open: (id) => (open = known(id) ? id : open), /** (the first effect that is on) */ first: () => PLACES.find(([id]) => nameOf(id))?.[0] ?? null, PLACES, WORN };
})();
