'use strict';
/* Sklep → „Przekuwanie” (main: reforge.js; the website: hammershop-bot/src/web/reforge.js): an own colour, a glow, specks and an
   engraved word on a look one has for good. Each extra is paid once per thing, then changed as often as one likes; the game draws
   it for the player and for everybody with Hammer Client.

   The page is the forge: the player's own figure twice – „Przed” with the thing as everybody has it, „Po” with what is being
   picked right now, live –, the anvil between them, the four extras in the dock. Trying costs nothing, on any thing of the
   Sklep; only „Przekuj” pays, and only on one's own. The words of an engraving are put where one likes in a window with the item
   up close („Ustaw miejsce”: along it, across it, how big – never off the thing). „Przywróć wygląd” takes everything off again:
   the młotki do not come back, but what was paid for stays paid. What came with a code is not for the forge (`locked`).
   HS.reforgeUi.open('wings/dragon') opens it on a thing. */

(() => {
  const { api, h, clear, icon, fmt, bus, state, attempt } = HS;
  const FORGE = window.HS_FORGE;
  const ui = () => HS.shopUi;
  const SCENE = 'przekuwanie';
  const TRY = 'wings/dragon'; // what one looks at first with nothing of one's own

  /** Ready colours for the dye and the glow: [hex, name]. */
  const COLORS = [['ff3b46', 'Czerwony'], ['ff7a1f', 'Pomarańczowy'], ['ffc83a', 'Złoty'], ['3ae07a', 'Zielony'], ['38b6ff', 'Błękitny'], ['5a6bff', 'Niebieski'], ['a86bff', 'Fioletowy'], ['ff5cc8', 'Różowy'], ['f4f6fb', 'Biały']];
  /** The specks round a thing: name, icon. */
  const SPECKS = { sparks: ['Iskry', icon('sparkles')], snow: ['Śnieg', HS.line('snow')], hearts: ['Serca', icon('heart')], stars: ['Gwiazdy', HS.line('star')], bubbles: ['Bąble', HS.line('bubble')], leaves: ['Liście', HS.line('leaf')], notes: ['Nuty', icon('music')], embers: ['Żar', HS.line('flame')] };
  const EXTRAS = {
    color: ['Kolor', 'dowolny, zmieniasz potem ile chcesz', 'drop'],
    glow: ['Blask', 'rzecz świeci w Twoim kolorze', 'star'],
    specks: ['Cząsteczki', 'lecą wokół rzeczy', 'flame'],
    text: ['Napis', 'nick albo słowo na przedmiocie', 'sword'],
    name: ['Imię', 'napis nad zwierzakiem', 'paw'],
  };


  let picked = null; // the thing on the anvil, '<kind>/<id>'
  api.on?.('reforge:update', (st) => bus.emit('reforge', st));

  function render(root) {
    let alive = true;
    let failed = null;
    let forge = null; // { on, prices, things }
    let held = null; // what the account has for good, by list (codes.state().unlocked)
    let draft = {}; // what is picked now { color, glow, specks, text, at, name, tint }
    let choosing = false; // the list of things is open
    let words = '';
    let others = false; // …with things that are not one's own
    let placing = false; // the window where the engraving is moved is open
    const views = { left: null, right: null, near: null };
    const boxes = { left: h('div.rf-figure.left'), right: h('div.rf-figure.right') };
    const plates = { left: h('div.glass.plate.rf-plate.left'), right: h('div.glass.plate.rf-plate.right.on') };
    boxes.left.append(plates.left);
    boxes.right.append(plates.right);
    const head = h('div.shop-hero-text.rf-text');
    const list = h('section.glass.rf-list', { hidden: true });
    const near = h('section.glass.rf-place', { hidden: true, 'aria-label': 'Miejsce napisu' });
    const dock = h('div.dock.glass.rf-dock');
    const strike = h('span.rf-strike', { 'aria-hidden': 'true' });
    const page = h('div.page.stage-page.rf-page', boxes.left, boxes.right, strike, head, list, near, dock);

    const split = (key) => (key ? key.split('/') : [null, null]);
    const LIST_OF = { cape: 'capes' };
    const owned = (key) => {
      const [kind, id] = split(key);
      return Boolean(held && (held[LIST_OF[kind] ?? kind] ?? []).includes(id));
    };
    /** May this account reforge it: its own for good – or with „Hammer+ na zawsze” whatever Hammer+ gives. */
    /** It came with a code: it stays as it was made. */
    const coded = (key) => Boolean(forge?.locked?.includes(key));
    const mayForge = (key) => !coded(key) && (owned(key) || (ui().current()?.plusUntil === 0 && Boolean(ui().entryOf(key)?.plus)));
    /** A pet that a running Hammer+ lends may have a name too (nothing of the pet itself changes – the website allows it). */
    const lentPet = (key) => split(key)[0] === 'pet' && !coded(key) && !mayForge(key) && Boolean(ui().current()?.plus && ui().entryOf(key)?.plus);
    /** May what is picked now be saved? On a lent pet only its name. */
    const maySave = () => mayForge(picked) || (lentPet(picked) && extras().every((k) => k === 'name' || (draft[k] ?? null) === (saved()[k] ?? null)));
    const entryOf = (key) => {
      const [kind, id] = split(key);
      return ui().entryOf(key) ?? { key, kind, id, name: id };
    };
    const nameOf = (key) => ui().nameText(entryOf(key));
    /** Every thing that can be reforged: one's own first, then the rest of the Sklep; `code`: what came with a code and cannot. */
    function things() {
      const mine = [];
      for (const kind of FORGE.KINDS) for (const id of held?.[LIST_OF[kind] ?? kind] ?? []) if (!(kind === 'cape' && (/^item\//.test(id) || ['design', 'custom'].includes(id)))) mine.push(`${kind}/${id}`);
      const code = mine.filter(coded);
      for (const key of code) mine.splice(mine.indexOf(key), 1);
      const lent = ui().current()?.plusUntil === 0;
      const rest = (ui().current()?.catalogue ?? []).filter((e) => FORGE.KINDS.includes(e.kind) && !['cape/design', 'cape/custom'].includes(e.key) && !mine.includes(e.key) && !coded(e.key)).map((e) => e.key);
      const named = rest.filter(lentPet);
      return { mine: lent ? [...mine, ...rest.filter(mayForge)] : mine, rest: (lent ? rest.filter((k) => !mayForge(k)) : rest).filter((k) => !named.includes(k)), code, named };
    }
    const saved = () => forge?.things[picked] ?? { has: [], color: null, glow: null, specks: null, text: null };
    const extras = () => FORGE.extrasOf(split(picked)[0]);
    const toPay = () => extras().filter((k) => draft[k] && !saved().has.includes(k));
    const cost = () => toPay().reduce((n, k) => n + (forge?.prices[k] ?? 0), 0);
    const sameAt = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    const moved = () => Boolean(draft.text) && !sameAt(draft.at, saved().at);
    const dyed = () => Boolean(draft.name) && (draft.tint ?? null) !== (saved().tint ?? null);
    const changed = () => moved() || dyed() || extras().some((k) => (draft[k] ?? null) !== (saved()[k] ?? null));
    /** Is anything on it now that could be taken off? */
    const worked = () => FORGE.shows(saved());

    function choose(key) {
      picked = key;
      const s = saved();
      draft = { ...Object.fromEntries(extras().map((k) => [k, s[k] ?? null])), at: s.at ?? null, tint: s.tint ?? null };
      choosing = false;
      placing = false;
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
      const after = Object.fromEntries(Object.entries(draft).filter(([, v]) => v));
      page.classList.toggle('for-pet', kind === 'pet');
      for (const [where, names, look] of [['left', ['left', 'a'], show.look], ['right', ['right', 'b'], { ...show.look, forge: { [kind]: Object.keys(after).length ? after : null } }]]) {
        const spot = HS.figure3d?.spot(SCENE, ...names);
        const behind = kind === 'cape' || kind === 'back';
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
        const look = { [kind]: id, hold: kind, forge: { [kind]: after } };
        if (views.near) views.near.set(look);
        else views.near = HS.figure3d.mount(window2, { skin: { src: skinNow.src, slim: skinNow.slim, fallback: ui().mannequin() }, look, yaw: 0, drag: true, near: true, shadow: 0, follow: false, light: HS.figure3d.spot?.(SCENE, 'right', 'b')?.light, fallback: ({ size }) => h('div.rf-flat', ui().pic(entryOf(picked), Math.min(180, size))) });
      }
      const bits = extras().filter((k) => draft[k]);
      const WORDS = { color: 'kolor', glow: 'blask', specks: 'cząsteczki', text: 'napis', name: 'imię' };
      clear(plates.left, h('b', 'Przed'), h('small', h('span', nameOf(picked)), h('span', ' – jak u każdego')));
      clear(plates.right, h('b', 'Po'), h('small', bits.length ? h('span', `Twoje: ${bits.map((k) => WORDS[k]).join(', ')}`) : h('span', 'Wybierz coś poniżej')));
      page.style.setProperty('--rf', draft.glow ? `#${draft.glow}` : draft.color ? `#${draft.color}` : '#8fd3ff');
    }

    /* ── where the engraving stands ── */
    const WAYS = { shield: ['W bok', 'Góra – dół'], trident: ['Góra – dół', 'W bok'] };
    function drawPlace() {
      const [kind] = split(picked);
      const open = placing && Boolean(draft.text) && extras().includes('text');
      near.hidden = !open;
      page.classList.toggle('placing', open);
      if (!open) {
        views.near?.stop();
        views.near = null;
        return clear(near);
      }
      const usual = FORGE.usual(kind);
      const now = () => draft.at ?? usual;
      const stage = h('div.rf-place-view');
      const show = () => {
        drawFigures();
        foot();
        back.disabled = !draft.at;
      };
      const ways = WAYS[kind] ?? ['Wzdłuż', 'W poprzek'];
      const rows = [...ways, 'Wielkość'].map((name, i) => {
        const [min, max, step] = i === 2 ? [...FORGE.SIZE, 5] : [-100, 100, 5];
        const out = h('output', i === 2 ? `${now()[i]}%` : '');
        const input = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(now()[i]), 'aria-label': `Napis: ${name}` });
        input.addEventListener('input', () => {
          const next = [...now()];
          next[i] = Number(input.value);
          draft = { ...draft, at: sameAt(next, usual) ? null : next };
          if (i === 2) out.textContent = `${next[2]}%`;
          show();
        });
        return { i, input, out, el: h('label.rf-slide', h('span', name), i === 2 ? out : h('i'), input) };
      });
      const back = h('button.btn.sm', {
        type: 'button',
        disabled: !draft.at,
        onclick: () => {
          draft = { ...draft, at: null };
          for (const r of rows) ((r.input.value = String(usual[r.i])), (r.out.textContent = r.i === 2 ? `${usual[2]}%` : ''));
          show();
        },
      }, icon('undo'), 'Na zwykłe miejsce');
      clear(
        near,
        h('header', h('div.grow', h('b', 'Gdzie ma być napis?'), h('small', 'Przesuń go tam, gdzie chcesz – zawsze zostaje na przedmiocie.')), h('button.btn.ghost.icon', { type: 'button', title: 'Zamknij', 'aria-label': 'Zamknij', onclick: closePlace }, icon('close'))),
        stage,
        h('div.rf-slides', rows.map((r) => r.el)),
        h('footer', back, h('button.btn.sm.primary', { type: 'button', onclick: closePlace }, icon('check'), 'Gotowe')),
      );
      views.near?.stop();
      views.near = null;
      drawFigures();
      rows[0].input.focus({ preventScroll: true });
      return undefined;
    }
    const closePlace = () => {
      placing = false;
      drawPlace();
      drawDock();
    };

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
      const named = all.named.filter(fits);
      const rest = others || find || !mine.length ? all.rest.filter(fits).slice(0, 120) : [];
      const tile = (key) => {
        const [kind] = split(key);
        const f = forge?.things[key];
        return h(
          `button.wd-tile.slot.k-${ui().ITEM_KINDS.includes(kind) ? 'item' : kind}${key === picked ? '.on.gold' : ''}${coded(key) ? '.coded' : ''}`,
          { type: 'button', 'data-thing': key, onclick: () => choose(key) },
          h('span.wd-pic', ui().pic(entryOf(key), 72)),
          h('b.ellipsis', { title: nameOf(key) }, nameOf(key)),
          h('small', f?.has.length ? h('span.rf-done', icon('hammer'), h('span', 'Przekute')) : ui().kindLabel(entryOf(key))),
          key === picked ? h('i.ok-dot', icon('check')) : null,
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
          mine.length ? h('div.wd-grid', mine.map(tile)) : h('p.wd-note', icon('info'), h('span', find ? 'Nie masz rzeczy o takiej nazwie.' : 'Przekuwasz rzeczy, które masz na zawsze – kupione, z kodu albo z sezonu. Na razie przymierz kolory na dowolnej rzeczy ze Sklepu.')),
          named.length ? [h('h3.wd-group', h('span', 'Zwierzaki z Hammer+ – możesz dać im imię')), h('div.wd-grid', named.map(tile))] : null,
          code.length ? [h('h3.wd-group', h('span', 'Z kodu – nie do przekucia')), h('div.wd-grid', code.map(tile))] : null,
          rest.length ? [h('h3.wd-group', h('span', 'Ze Sklepu – na próbę')), h('div.wd-grid', rest.map(tile))] : null,
        ),
      );
      list.querySelector('.wd-scroll').scrollTop = old;
      if (typing) field.focus();
    }

    /* ── the four extras ── */
    function swatches(k) {
      const now = draft[k];
      const own = now && !COLORS.some(([c]) => c === now);
      const set = (c, quick = false) => {
        draft = { ...draft, [k]: c };
        if (quick) return void (drawFigures(), foot());
        drawDock();
        drawFigures();
        return undefined;
      };
      const input = h('input', { type: 'color', value: `#${now ?? 'ff7a1f'}`, 'aria-label': `${EXTRAS[k][0]}: własny kolor` });
      const custom = h(`label.swatch.custom${own ? '.on' : ''}`, { title: 'Własny kolor', style: own ? { '--c': `#${now}` } : null }, icon(own ? 'check' : 'plus'), input);
      // (live while the colour is being picked: only the figure and the price follow, the picker stays open)
      input.addEventListener('input', () => {
        set(FORGE.hex(input.value), true);
        custom.style.setProperty('--c', input.value);
        custom.classList.add('on');
      });
      input.addEventListener('change', () => set(FORGE.hex(input.value)));
      return h(
        'div.swatches.rf-swatches',
        h(`button.swatch.none${now ? '' : '.on'}`, { type: 'button', title: 'Bez', 'aria-label': `${EXTRAS[k][0]}: bez`, 'aria-pressed': String(!now), onclick: () => set(null) }, icon('close')),
        COLORS.map(([c, name]) => h(`button.swatch${now === c ? '.on' : ''}`, { type: 'button', title: name, 'aria-label': `${EXTRAS[k][0]}: ${name}`, 'aria-pressed': String(now === c), 'data-color': c, style: { '--c': `#${c}` }, onclick: () => set(c) }, now === c ? icon('check') : null)),
        custom,
      );
    }
    function specks() {
      const set = (id) => {
        draft = { ...draft, specks: id };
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
      const input = h('input.input.rf-word', { maxLength: 12, value: draft.text ?? '', placeholder: 'np. GG', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Napis – od 1 do 12 znaków' });
      const set = (v) => {
        const word = FORGE.text(v);
        input.classList.toggle('bad', Boolean(v.trim()) && !word);
        draft = { ...draft, text: word };
        where.disabled = !word;
        if (!word && placing) closePlace();
        drawFigures();
        foot();
      };
      input.addEventListener('input', () => set(input.value));
      const nick = FORGE.text(String(state.account?.name ?? '').replace(/_/g, '_').slice(0, 12));
      const where = h(`button.btn.sm.rf-where${placing ? '.on' : ''}`, { type: 'button', disabled: !draft.text, title: 'Ustaw, gdzie na przedmiocie stoi napis i jaki jest duży', onclick: () => ((placing = !placing), drawPlace(), drawDock()) }, HS.line('move'), h('span', 'Ustaw miejsce'));
      return h('div.rf-engrave', input, where, nick && draft.text !== nick ? h('button.btn.sm', { type: 'button', title: 'Wstaw swój nick', onclick: () => ((input.value = nick), set(nick)) }, 'Mój nick') : null);
    }
    /** A pet's own name and its colour. */
    function naming() {
      const input = h('input.input.rf-word', { maxLength: FORGE.NAME_MAX, value: draft.name ?? '', placeholder: 'np. Reksio', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Imię zwierzaka – od 1 do 16 znaków' });
      input.addEventListener('input', () => {
        const word = FORGE.name(input.value);
        input.classList.toggle('bad', Boolean(input.value.trim()) && !word);
        draft = { ...draft, name: word };
        drawFigures();
        foot();
      });
      const dot = (c, title) =>
        h(`button.swatch${(draft.tint ?? null) === c ? '.on' : ''}`, {
          type: 'button', title, 'aria-label': `Kolor imienia: ${title}`, 'aria-pressed': String((draft.tint ?? null) === c), 'data-tint': c ?? '', style: { '--c': `#${c ?? 'ffffff'}` },
          onclick: () => ((draft = { ...draft, tint: c }), drawDock(), drawFigures()),
        }, (draft.tint ?? null) === c ? icon('check') : null);
      return h('div.rf-name', input, h('div.swatches.rf-swatches', dot(null, 'Biały'), COLORS.filter(([c]) => c !== 'f4f6fb').map(([c, title]) => dot(c, title))));
    }
    const payBox = h('div.rf-pay');
    /** The line under the extras: what it costs now and the button. */
    function foot() {
      const st = ui().current();
      const sum = cost();
      const mine = maySave();
      const short = Math.max(0, sum - (st?.hammers ?? 0));
      const n = toPay().length;
      const go = h('button.go.rf-go', { type: 'button', disabled: forge?.on === false || (mine && !changed()) }, icon('hammer'));
      if (coded(picked)) {
        go.disabled = true;
        go.append(h('span', 'Rzecz z kodu'));
      } else if (!mine) {
        const e = ui().entryOf(picked);
        go.disabled = !e || e.owned;
        go.append(h('span', 'Najpierw kup tę rzecz'), e ? ui().coins(e.price) : '');
        go.onclick = () => ui().itemDialog(picked, { onDone: () => refreshHeld().then(draw) });
      } else if (short) {
        go.disabled = false;
        go.append(h('span', 'Brakuje Ci'), ui().coins(short));
        go.onclick = () => ui().openPacks();
      } else {
        go.append(h('span', n ? 'Przekuj za' : 'Zapisz'), n ? ui().coins(sum) : '');
        go.onclick = () => apply(go);
      }
      const undo = worked() ? h('button.btn.rf-undo', { type: 'button', title: 'Zdejmij z tej rzeczy wszystko, co przekute', onclick: (e) => restore(e.currentTarget) }, icon('undo'), h('span', 'Przywróć wygląd')) : null;
      clear(payBox, h('p', icon('info'), h('span', coded(picked) ? 'Tę rzecz masz z kodu – takich rzeczy nie da się przekuć.' : lentPet(picked) ? 'Tego zwierzaka masz z Hammer+: możesz dać mu imię. Kolor, blask i cząsteczki – gdy kupisz go na zawsze.' : forge?.on === false ? 'Kuźnia jest teraz zamknięta – spróbuj później.' : ui().ITEM_KINDS.includes(split(picked)[0]) ? 'Płacisz raz, widzą to inni gracze z Hammer Client. W grze ta rzecz czeka w „Kuźni stylów” (prawy Shift) – tam dołożysz jej styl tylko dla siebie.' : 'Płacisz raz za każdy dodatek. Zostaje na zawsze i widzą go inni gracze z Hammer Client.')), undo, go);
    }
    function drawDock() {
      if (!picked) return;
      const has = saved().has;
      const body = { color: () => swatches('color'), glow: () => swatches('glow'), specks, text: engraving, name: naming };
      const may = extras();
      clear(
        dock,
        h(
          'div.rf-extras',
          Object.entries(EXTRAS).filter(([k]) => k !== (may.includes('name') ? 'text' : 'name')).map(([k, [name, hint, ic]]) => {
            const can = may.includes(k);
            return h(
              `div.glass-soft.rf-extra.x-${k}${draft[k] ? '.picked' : ''}${can ? '' : '.off'}`,
              { 'data-extra': k },
              h('div.rf-extra-head', h('span.rf-extra-ico', { style: draft[k] && ['color', 'glow'].includes(k) ? { '--c': `#${draft[k]}` } : null }, HS.line(ic)), h('div.grow', h('b', name), h('small', can ? hint : 'tylko na przedmiotach w ręce')), !can ? null : has.includes(k) ? HS.chip('Opłacone', 'ok', 'check') : ui().coins(forge?.prices[k] ?? 0)),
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
          ? h('button.glass-btn.rf-pick', { type: 'button', 'aria-expanded': String(choosing), title: 'Wybierz inną rzecz', onclick: () => ((choosing = !choosing), drawList(), choosing && setTimeout(() => field.focus(), 40)) }, h('span.rf-pick-pic', ui().pic(entryOf(picked), 40)), h('span.rf-pick-txt', h('b.ellipsis', nameOf(picked)), h('small', coded(picked) ? 'Z kodu – nie do przekucia' : lentPet(picked) ? 'Z Hammer+ – możesz dać imię' : mayForge(picked) ? ui().kindLabel(entryOf(picked)) : 'Na próbę – jeszcze nie Twoja')), icon('chevron-down'))
          : null,
      );
    }

    /** Everything off this thing again: it looks as it did. No młotki come back – and what was paid for can be switched on again for nothing. */
    async function restore(btn) {
      if (!(await HS.confirmDialog({ title: 'Przywrócić zwykły wygląd?', text: `„${nameOf(picked)}” będzie wyglądać jak przed przekuciem. Młotki nie wracają, ale opłacone dodatki zostają Twoje – włączysz je znowu za darmo.`, confirm: 'Przywróć wygląd' }))) return;
      await HS.busy(btn, async () => {
        const key = picked;
        const res = await attempt(() => api.reforge.apply(key, { buy: [], set: { ...Object.fromEntries(FORGE.extrasOf(split(key)[0]).map((k) => [k, null])), at: null, tint: null } }), 'Przywrócono zwykły wygląd.');
        if (!res) return;
        if (res.state) forge = res.state;
        bus.emit('looks');
        if (key === picked) choose(key);
      });
    }
    async function apply(btn) {
      const buy = toPay();
      const set = Object.fromEntries(extras().filter((k) => (draft[k] ?? null) !== (saved()[k] ?? null)).map((k) => [k, draft[k] ?? null]));
      if (moved() || ('text' in set && draft.at)) set.at = draft.at ?? null;
      if (dyed() || (set.name && draft.tint)) set.tint = draft.tint ?? null;
      await HS.busy(btn, async () => {
        const res = await attempt(() => api.reforge.apply(picked, { buy, set }));
        if (!res) return;
        if (res.state) forge = res.state;
        // the hammer falls: a flash on the anvil, sparks, the page trembles
        page.classList.remove('struck');
        void page.offsetWidth;
        page.classList.add('struck');
        clear(strike, ui().fx.embers(34, `strike${Date.now()}`, 260));
        setTimeout(() => page.classList.remove('struck'), 1300);
        HS.sound?.play?.('success');
        HS.toast('ok', buy.length ? 'Przekute! Od teraz ta rzecz wygląda tak tylko u Ciebie.' : 'Zapisane.');
        HS.seasonUi.gained(res.season);
        bus.emit('looks');
        ui().load({ force: true }).catch(() => {});
        draw();
      });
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
          const { mine } = things();
          // what is worn and one's own first, else the newest of one's own, else something to try on
          picked = mine.find((key) => worn?.[split(key)[0]] === split(key)[1]) ?? mine[0] ?? (ui().entryOf(TRY) ? TRY : things().rest[0] ?? null);
        }
        // (what was picked or typed in the first moment, before all of this had come, stays)
        const early = { ...draft };
        if (picked && !Object.keys(early).length) choose(picked);
        else if (picked) {
          const s = saved();
          draft = { ...Object.fromEntries(extras().map((k) => [k, s[k] ?? null])), at: s.at ?? null, tint: s.tint ?? null, ...early };
          follow();
        }
        const fresh = await api.reforge.refresh();
        if (!alive) return;
        const same = !changed();
        const was = JSON.stringify(saved());
        forge = fresh;
        // (a field somebody has just clicked into stays the same one – unless the website knows something else about this thing)
        const typing = dock.contains(document.activeElement?.closest?.('input') ?? null);
        if (picked && same && !(typing && JSON.stringify(saved()) === was)) choose(picked);
        else follow();
      } catch (err) {
        failed = err?.message ?? String(err);
        draw();
      }
    }
    clear(root, page);
    load();
    const onKey = (e) => {
      if (e.key === 'Escape' && placing && !choosing && !document.getElementById('modal-root')?.lastElementChild) return closePlace();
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
      bus.on('accounts', () => ((skinNow = null), (picked = null), (forge = null), load())),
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
    open(key) {
      if (key) picked = key;
      if (HS.nav?.current() === 'reforge') HS.refreshView();
      else HS.go('reforge');
    },
    SPECKS,
  };
})();
