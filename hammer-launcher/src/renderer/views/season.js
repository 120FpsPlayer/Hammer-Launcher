'use strict';
/* Sklep → „Sezon” (main: season.js; the website: hammershop-bot/src/web/seasons.js). A season is a month, or as long as the owner sets it: 30 levels
   won by playing, a free path for everybody and a golden one with Hammer+; what is taken stays for good and is never sold.

   The page is a hall (a scene of its own per season): the player's own figure on the podium wears the prize of level 30 – and
   whatever reward is under the mouse –, two more prizes float beside it, in the dock lies the track: levels in a row that is
   scrolled, level 30 always in sight. A reward that waits glows; a click takes it: a flash, the thing on the player's own
   figure, „Załóż”. „Odbierz wszystko” takes every one at once. Before Sezon 1, between two seasons (and whenever the website has
   no season yet) a countdown stands there.

     HS.seasonUi.mini(host)    the small bar for Graj → { el, stop }
     HS.seasonUi.load()        asks the website quietly        HS.seasonUi.current()   the last answer for this account
     HS.seasonUi.waiting()     rewards one can take now        HS.seasonUi.pic(reward) a reward's picture */

(() => {
  const { api, h, clear, icon, fmt, bus, state, attempt } = HS;
  const ui = () => HS.shopUi;
  const LEVELS = 30;
  const DAY = 86_400_000;
  const HOUR = 3_600_000;
  const FRESH_MS = 60_000;
  /** Sezon 1 starts on 1 January 2027 at midnight in Poland – known here too, so the countdown works without the website. */
  const FIRST = { n: 1, name: 'Kuźnia Feniksa', from: Date.UTC(2026, 11, 31, 23) };
  /** The scene of a season by its theme (assets/scenes); a month nobody made stands in the Sklep's own hall. */
  const SCENES = { phoenix: 'sezon-1', ice: 'sezon-2', abyss: 'sezon-3' };

  const signedIn = () => Boolean(state.account && !state.account.needsLogin);
  /** The last answer for the selected account – null when there is none. */
  const current = () => (state.season && signedIn() && state.season.account === state.account.id ? state.season : null);
  /** Now by the website's clock. */
  const clock = () => Date.now() + (current()?.skew ?? state.hammers?.skew ?? 0);
  const waiting = () => (current()?.season ? (current().me?.waiting ?? 0) : 0);
  /** What is still to come: the next season – or Sezon 1 while the website does not know seasons yet. */
  const upcoming = () => current()?.next ?? (clock() < FIRST.from ? FIRST : null);

  api.on?.('season:update', (st) => {
    if (!st) return;
    state.season = st;
    bus.emit('season', st);
  });
  // a level was won while playing: said once, a click opens the track
  api.on?.('season:level', (e) => {
    if (!e?.level) return;
    const left = e.waiting ? ` ${fmt.count(e.waiting, 'nagroda czeka', 'nagrody czekają', 'nagród czeka')} na Ciebie.` : '';
    HS.toast('ok', `Poziom ${e.level} sezonu wbity!${left}`, 7000, { label: 'Zobacz', onClick: () => HS.go('season') });
  });

  let asking = null;
  async function load({ force = false } = {}) {
    if (!signedIn() || !api.season) return null;
    if (!current()) {
      const kept = await api.season.state().catch(() => null);
      if (kept && signedIn() && kept.account === state.account.id) state.season = kept;
    }
    if (!force && current() && Date.now() - current().at < FRESH_MS) return current();
    asking ??= api.season.refresh().finally(() => (asking = null));
    const st = await asking;
    if (st) state.season = st;
    return st;
  }
  /** Asked quietly at the start and on another account – Graj's bar and the badge on the tab follow. */
  const quiet = (force = false) => load({ force }).then(() => bus.emit('season', current())).catch(() => {});
  bus.on('accounts', () => (current() ? bus.emit('season', current()) : quiet()));
  // (Hammer+ went on or off: the golden path opens or closes)
  bus.on('plus', () => current() && quiet(true));

  /* ───────────── rewards ───────────── */
  /** What a reward is, as the Sklep's pictures and names take it. */
  const entry = (r) => ({ kind: r.kind, id: r.id, name: r.name, key: r.key });
  /** What it looks like: the thing itself – or the one an item on a code shows („look”, season.js). */
  const lookOf = (r) => r?.look ?? r;
  const nameOf = (r) => (r.type === 'hammers' ? `${fmt.num(r.amount)} ${fmt.plural(r.amount, 'młotek', 'młotki', 'młotków')}` : r.type === 'thing' ? ui().nameText(entry(r)) : r.name);
  const kindOf = (r) => (r.type === 'hammers' ? 'Młotki' : r.type === 'thing' ? ui().kindLabel(entry(r)) : 'Przedmiot');
  /** A reward's picture: the season's own ready one, else the launcher's flat picture of the thing. */
  function pic(r, size = 64) {
    if (r.type === 'hammers') return h('span.sn-coins', ui().coin(size > 70 ? '.xl' : '.lg'), h('b', fmt.num(r.amount)));
    if (r.type === 'item' && !r.look) return r.image ? h('img.sn-img', { src: r.image, alt: '', draggable: 'false' }) : icon('gift');
    if (r.type === 'item') return h(`span.sn-flat.k-${r.look.kind}`, ui().pic({ ...r.look, name: r.name, key: `${r.look.kind}/${r.look.id}` }, size));
    const flat = () => h(`span.sn-flat.k-${r.kind}`, ui().pic(entry(r), size));
    if (!ui().seasonOf(r.key) || ['title', 'entrance'].includes(r.kind)) return flat(); // (a title is a strip of letters: its own picture is wider; in an entrance stands the player)
    const img = h('img.sn-img', { src: `assets/season/${r.kind}-${r.id}.webp`, alt: '', draggable: 'false' });
    img.addEventListener('error', () => img.replaceWith(flat()), { once: true });
    return img;
  }
  /** Can the figure show it? */
  const wearable = (r) => (r?.type === 'thing' || r?.look ? ui().figureOf(lookOf(r).kind, lookOf(r).id) : null);

  /** „18 dni”, „1 dzień 4 h”, „3 h 12 min” – how long until a moment. */
  const until = (ms) => HS.limited.words(Math.max(0, ms - clock()));
  /** „1 stycznia 2027” in Poland, wherever the player is – and the hour when it is not midnight there. */
  const polishDate = (ms) => new Date(ms).toLocaleDateString(HS.locale(), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Warsaw' });
  const polishHour = (ms) => new Date(ms).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' });
  const atMidnight = (ms) => polishHour(ms) === '00:00';
  /** The last moment of a season: its last whole day, or the day with the hour. */
  const lastDay = (ms) => (atMidnight(ms) ? polishDate(ms - 1) : `${polishDate(ms)}, ${polishHour(ms)}`);
  const daysLeft = (s) => Math.max(1, Math.ceil((s.until - clock()) / DAY));

  /** Minutes of play in words: „11 min”. */
  const toNext = (s, me) => Math.max(1, Math.round(s.minutesPerLevel - me.minutes));
  const share = (s, me) => (me.level >= LEVELS ? 1 : Math.min(1, me.minutes / s.minutesPerLevel));

  /* ───────────── the small bar for Graj ───────────── */
  function mini(host = null) {
    const el = h('button.sn-mini', { type: 'button', onclick: () => HS.go('season') });
    let tick = null;
    const draw = () => {
      const st = current();
      const s = st?.season;
      const me = st?.me;
      const soon = !s ? upcoming() : null;
      el.hidden = !signedIn() || !(s && me) && !soon;
      if (el.hidden) return;
      if (soon) {
        el.title = 'Nowy sezon – 30 poziomów za samo granie';
        clear(el, h('span.sn-mini-ico', icon('fire')), h('span.sn-mini-txt', h('b', `Sezon ${soon.n} – ${soon.name}`), h('small', h('span', 'Rusza za'), ' ', h('b', until(soon.from)))));
        return;
      }
      el.title = `Sezon ${s.n} – ${s.name}: poziom ${me.level} z ${LEVELS}`;
      el.style.setProperty('--s1', s.colors[0]);
      el.style.setProperty('--s2', s.colors[1]);
      const next = s.levels[Math.min(LEVELS, me.level + 1) - 1];
      const prize = next && (me.plus ? next.plus : (next.free ?? next.plus));
      clear(
        el,
        h('span.sn-mini-level', h('small', 'Poziom'), h('b', String(me.level))),
        h(
          'span.sn-mini-txt',
          h('span.sn-mini-line', h('b.ellipsis', s.name), h('small', me.level >= LEVELS ? h('span', 'Wszystko wbite!') : h('span', `jeszcze ${toNext(s, me)} min gry`))),
          h('span.gbar', h('i', { style: { '--w': `${(share(s, me) * 100).toFixed(1)}%` } })),
        ),
        waiting() ? h('span.sn-mini-wait', { title: 'Nagrody do odebrania' }, icon('gift'), h('b', String(waiting()))) : prize ? h('span.slot.sn-mini-prize', { title: `Poziom ${next.level}: ${nameOf(prize)}` }, pic(prize, 34)) : null,
      );
    };
    draw();
    tick = setInterval(draw, 60_000);
    const offs = [bus.calm('season', draw), bus.calm('accounts', draw)];
    if (signedIn() && !current()) quiet();
    // (the names and pictures of things come with the Sklep's lists)
    ui().loadLists().then(draw).catch(() => {});
    if (host) host.append(el);
    return {
      el,
      stop() {
        clearInterval(tick);
        offs.forEach((off) => off());
        el.remove();
      },
    };
  }

  /* ───────────── the moment a reward is taken ───────────── */
  /** What was taken, big: a thing on the player's own figure with „Załóż”, several as a row of cards that pop in one after another. */
  function reveal(got, colors) {
    HS.sound?.play?.('success');
    const things = got.filter((r) => r.type !== 'hammers');
    const coins = got.filter((r) => r.type === 'hammers').reduce((n, r) => n + r.amount, 0);
    if (!things.length) return HS.toast('ok', `+${fmt.num(coins)} ${fmt.plural(coins, 'młotek', 'młotki', 'młotków')} – są w Twoim portfelu.`);
    const one = got.length === 1 ? things[0] : null;
    const fig = one && wearable(one) && HS.figure3d?.works() ? h('div.sn-got-figure') : null;
    let view = null;
    const cards = one
      ? fig ?? h('div.sn-got-big', pic(one, 150))
      : h('div.sn-got-cards', [...(coins ? [{ type: 'hammers', amount: coins }] : []), ...things].map((r, i) => h('div.slot.gold.sn-got-card', { style: { '--i': String(i) } }, h('span.sn-got-pic', pic(r, 72)), h('b.ellipsis', { title: nameOf(r) }, nameOf(r)), h('small', kindOf(r)))));
    const wears = one && one.type === 'thing' && !['emote', 'spray'].includes(one.kind);
    const put = wears ? h('button.btn.primary', { type: 'button' }, icon('check'), 'Załóż teraz') : h('button.btn.primary', { type: 'button', onclick: () => (m.close(), one ? HS.skinUi.open(...HS.skinUi.whereOf(one.type === 'thing' ? one.kind : 'codes')) : HS.go('skin')) }, icon('shirt'), 'Zobacz w Szafie');
    if (wears)
      put.onclick = () =>
        HS.busy(put, async () => {
          const res = await attempt(() => (one.kind === 'cape' ? api.plus.setCape(one.id) : api.plus.setCosmetic(one.kind, one.id)));
          if (!res) return;
          bus.emit('looks');
          HS.toast('ok', 'Założone – zobaczysz to w Szafie i w grze.');
          m.close();
        });
    const m = HS.modal({
      title: one ? 'Nagroda odebrana!' : 'Nagrody odebrane!',
      icon: 'gift',
      wide: true,
      onClose: () => view?.stop(),
      body: h(
        'div.sn-got',
        { style: { '--s1': colors[0], '--s2': colors[1] } },
        h('span.sn-got-rays', { 'aria-hidden': 'true' }),
        h('span.sn-got-flash', { 'aria-hidden': 'true' }),
        ui().fx.embers(26, `got-${got.map((r) => r.key ?? r.amount).join()}`, 340),
        cards,
        one ? h('div.sn-got-name', h('b', nameOf(one)), h('small', kindOf(one)), h('p', 'Jest Twoje na zawsze – także bez Hammer+ i po tym sezonie.')) : h('p.sn-got-line', 'Wszystko jest Twoje na zawsze – także bez Hammer+ i po tym sezonie.'),
      ),
      foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Super!'), put],
    });
    if (fig)
      HS.shopUi.skinForPreview().then((skin) => {
        if (!fig.isConnected) return;
        const show = wearable(one);
        const at = lookOf(one).kind === 'entrance' ? { at: [0.5, 0.88], fill: 0.42 } : { at: [0.5, 0.9], fill: 0.62 };
        view = HS.figure3d.mount(fig, { skin: { src: skin.src, slim: skin.slim, fallback: ui().mannequin() }, look: show.look, yaw: show.yaw, pose: ui().ITEM_KINDS.includes(lookOf(one).kind) ? 'hero' : show.pose, drag: true, light: colors[0], ...at, tag: lookOf(one).kind === 'title' ? h('div.shop-stage-tag', ui().nameTag(lookOf(one).id, nameOf(one))) : null });
        HS.figureFx.stage(fig, show.look.entrance);
      });
    return m;
  }

  /* ───────────── the page ───────────── */
  /** The scene for what the page shows now. */
  function sceneNow() {
    const s = current()?.season;
    const name = s ? SCENES[s.theme] : SCENES.phoenix;
    return name && window.HS_SCENES?.[name] ? name : 'sklep';
  }
  let seenLast = 0; // „Sezon n – co dostałeś(-aś)” was closed

  function render(root) {
    let alive = true;
    let failed = null;
    let ticking = null;
    let view = null;
    let shownFor = '';
    let held = null; // the reward under the mouse – the figure wears it
    let at = 0; // where the track was scrolled to
    let follows = null; // the level the track came to by itself – until the player scrolls it (then: null and `moved`)
    let moved = false;
    let figureRoom = '';
    const figureBox = h('div.sn-figure');
    const left = h('div.shop-hero-text.sn-text');
    const side = h('div.shop-side');
    const prizes = h('div.sn-prizes');
    const dock = h('div.dock.glass.sn-dock');
    const page = h('div.page.stage-page.sn-page', figureBox, prizes, left, side, dock);

    /* ── the figure ── */
    function wears() {
      const s = current()?.season;
      if (held) return held;
      if (!s) return null;
      const top = s.levels[LEVELS - 1].plus;
      const show = wearable(top);
      if (!show) return null;
      // with the prize of level 30: the season's sword (or what it has instead) raised over the head
      const inHand = s.levels.flatMap((l) => [l.plus, l.free]).filter((r) => r?.type === 'thing' && ['sword', 'trident', 'axe'].includes(r.kind)).sort((a, b) => ['sword', 'trident', 'axe'].indexOf(a.kind) - ['sword', 'trident', 'axe'].indexOf(b.kind))[0];
      return { ...show, pose: inHand ? 'hero' : show.pose, look: { ...show.look, ...(inHand && { [inHand.kind]: inHand.id, hold: inHand.kind }) }, yaw: 0 };
    }
    async function drawFigure() {
      if (!signedIn() || !HS.figure3d) return;
      const room = sceneNow();
      const spot = HS.figure3d.spot(room, 'main');
      const show = wears();
      const own = show ? null : await HS.figure3d.me().catch(() => null);
      if (!alive) return;
      const look = show?.look ?? own?.look ?? {};
      const yaw = (spot?.yaw ?? 0) + (show?.yaw ?? 0);
      const said = JSON.stringify([room, look, show?.pose, yaw]);
      if (said === shownFor) return;
      shownFor = said;
      const skin = await ui().skinForPreview();
      if (!alive || said !== shownFor) return;
      const around = () => HS.figureFx.stage(figureBox, look.entrance); // (an entrance under the mouse happens round the figure)
      if (view && figureRoom === room) return void (view.set(look), view.pose(show?.pose ?? 'stand'), view.turn(yaw), around());
      view?.stop();
      figureRoom = room;
      view = HS.figure3d.mount(figureBox, {
        skin: { src: skin.src, slim: skin.slim, fallback: ui().mannequin() }, look, yaw, pose: show?.pose ?? 'stand', drag: true, open: 0.85,
        ...(spot ? { anchor: spot.anchor, light: spot.light } : { at: [0.5, 0.62], fill: 0.4 }), fallback: ({ size, look: worn }) => ui().flatFigure(skin, worn, size),
      });
      around();
    }
    /** A reward under the mouse: on the figure; null: back to the prize of level 30 (a moment later). */
    let later = 0;
    function look(r) {
      clearTimeout(later);
      later = setTimeout(() => {
        const show = r && wearable(r);
        const next = show && r.kind !== 'title' ? { ...show, yaw: show.yaw } : null;
        if (!alive || (!next && !held)) return;
        held = next;
        drawFigure();
      }, r ? 60 : 260);
    }

    /* ── two more prizes beside the figure – over the side podiums when the scene has them ── */
    function placePrizes() {
      for (const where of ['left', 'right']) {
        const el = prizes.querySelector(`.${where}`);
        const spot = el && HS.scene?.figure(sceneNow(), where);
        if (!spot || !window.HS_SCENES?.[sceneNow()]?.figures?.[where]) continue;
        const box = page.getBoundingClientRect();
        Object.assign(el.style, { left: `${Math.round(spot.x - box.left - 95)}px`, right: 'auto', bottom: 'auto', top: `${Math.round(spot.y - box.top - 196)}px` });
      }
    }
    function drawPrizes(s, me) {
      // on the left what comes next, on the right the next big thing (the pet, then the cape, then whatever is last)
      const golden = s.levels.map((l) => ({ level: l.level, r: l.plus, taken: me?.claimed.plus.includes(l.level) })).filter((x) => x.r?.type === 'thing' && x.level < LEVELS);
      const ahead = s.levels[me?.level ?? 0];
      const next = ahead && ahead.level < LEVELS ? { level: ahead.level, r: me?.plus ? ahead.plus : (ahead.free ?? ahead.plus), next: true } : null;
      const big = ['pet', 'cape'].map((k) => golden.find((x) => x.r.kind === k && !x.taken && x.level !== next?.level)).find(Boolean) ?? golden.filter((x) => x.level !== next?.level).pop() ?? null;
      const [a, b] = [next?.r ? next : (golden[0] ?? null), big];
      clear(
        prizes,
        [[a, 'left'], [b, 'right']].map(([x, where]) =>
          x
            ? h(
                `button.sn-prize.${where}`,
                { type: 'button', title: 'Pokaż na postaci', onclick: () => jump(x.level) },
                h('span.sn-prize-pic', pic(x.r, 150)),
                h('span.glass.plate', h('b', nameOf(x.r)), h('small', x.next ? `Następna – poziom ${x.level}` : `Poziom ${x.level}`)),
              )
            : null,
        ),
      );
      placePrizes();
      for (const [el, x] of [[prizes.querySelector('.left'), a], [prizes.querySelector('.right'), b]]) {
        if (!el || !x) continue;
        el.addEventListener('pointerenter', () => look(x.r));
        el.addEventListener('pointerleave', () => look(null));
      }
    }

    /* ── taking a reward ── */
    async function take(btn, what) {
      await HS.busy(btn, async () => {
        const colors = current()?.season?.colors ?? ['#ffb45e', '#ff6a2b'];
        const res = await attempt(() => api.season.claim(what));
        if (!res) return void load({ force: true }).then(draw).catch(() => {});
        if (res.state) state.season = res.state;
        page.classList.add('took');
        setTimeout(() => page.classList.remove('took'), 1200);
        for (const f of res.failed ?? []) HS.toast('warning', `${f.name}: ${f.reason || 'nie udało się teraz dać – spróbuj za chwilę.'}`, 7000);
        if (res.got.length) reveal(res.got, colors);
        bus.emit('codes'); // an open wardrobe has it at once
        ui().load({ force: true }).catch(() => {});
        draw();
      });
    }

    /* ── the track ── */
    const scroller = h('div.sn-track', { tabindex: '-1' });
    function jump(level, smooth = true) {
      const col = scroller.querySelector(`[data-level="${Math.min(LEVELS - 1, level)}"]`);
      if (col) scroller.scrollTo({ left: col.offsetLeft - scroller.clientWidth / 2 + col.clientWidth / 2, behavior: smooth ? 'smooth' : 'auto' });
    }
    function slot(l, path, me) {
      const r = l[path];
      if (!r) return h(`div.slot.sn-slot.${path}.void`, { 'aria-hidden': 'true' }, '–');
      const taken = me?.claimed[path].includes(l.level);
      const reached = Boolean(me && me.level >= l.level);
      const open = reached && !taken && (path === 'free' || me.plus);
      const locked = path === 'plus' && !me?.plus;
      const word = taken ? 'Odebrane – jest Twoje na zawsze' : open ? 'Kliknij, żeby odebrać' : locked && reached ? 'Czeka na złotej ścieżce – odbierzesz to z Hammer+' : locked ? 'Złota ścieżka – z Hammer+' : `Na poziomie ${l.level}`;
      const el = h(
        `button.slot.sn-slot.${path}${path === 'plus' ? '.gold' : ''}${taken ? '.taken' : ''}${open ? '.open' : ''}${reached ? '' : '.ahead'}${locked ? '.locked' : ''}${l.level === LEVELS ? '.last' : ''}`,
        { type: 'button', 'data-reward': `${l.level}:${path}`, title: `${nameOf(r)} – ${word}`, 'aria-label': `Poziom ${l.level}: ${nameOf(r)}. ${word}`, onclick: () => (open ? take(el, { level: l.level, path }) : info(l, path, me)) },
        h('span.sn-slot-pic', pic(r, path === 'plus' ? 48 : 40)),
        taken ? h('i.ok-dot', icon('check')) : null,
        open ? h('i.sn-take', { 'aria-hidden': 'true' }, 'Odbierz') : null,
        locked && !taken && reached ? h('i.sn-lock', icon('lock')) : null,
      );
      if (wearable(r)) {
        el.addEventListener('pointerenter', () => look(r));
        el.addEventListener('pointerleave', () => look(null));
      }
      return el;
    }
    /** A reward one cannot take yet: what it is and what it needs. */
    function info(l, path, me) {
      const r = l[path];
      const taken = me?.claimed[path].includes(l.level);
      const show = wearable(r);
      const s = current().season;
      const box = show && HS.figure3d?.works() ? h('div.sn-got-figure') : h('div.sn-got-big', pic(r, 150));
      let v = null;
      const m = HS.modal({
        title: nameOf(r),
        icon: path === 'plus' ? 'crown' : 'gift',
        wide: true,
        onClose: () => v?.stop(),
        body: h(
          'div.shop-buy',
          h('div.shop-stage.sn-info-stage', { style: { '--s1': s.colors[0], '--s2': s.colors[1] } }, h('span.shop-stage-glow', { 'aria-hidden': 'true' }), box),
          h(
            'div.shop-buy-info',
            h('h3', nameOf(r)),
            h('div.shop-buy-chips', HS.chip(kindOf(r), 'accent', 'sparkles'), HS.chip(`Poziom ${l.level}`, null, 'star'), HS.chip(path === 'plus' ? 'Złota ścieżka' : 'Dla każdego', path === 'plus' ? 'gold' : null, path === 'plus' ? 'crown' : 'check')),
            h('div.lim-box', icon('gem'), h('div', h('b', `Tylko w Sezonie ${s.n}`), h('small', `Do zdobycia do ${lastDay(s.until)}. Potem mają to tylko ci, którzy to wbili – nie da się tego kupić.`))),
            r.type === 'thing' ? h('p.hint', ui().aboutOf(entry(r))) : null,
            taken
              ? h('div.shop-buy-own', icon('check-circle'), h('div', h('b', 'Masz to'), h('small', 'Jest Twoje na zawsze – także bez Hammer+ i po tym sezonie.')))
              : h('p.sn-need', icon(me && me.level >= l.level ? 'crown' : 'play'), h('span', me && me.level >= l.level ? 'Poziom już wbity. Z Hammer+ odbierzesz to od razu.' : `Brakuje Ci ${fmt.count(l.level - (me?.level ?? 0), 'poziomu', 'poziomów', 'poziomów')} – ${s.minutesPerLevel} minut gry na każdy.${path === 'plus' && !me?.plus ? ' I aktywnego Hammer+.' : ''}`)),
          ),
        ),
        foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Zamknij'), path === 'plus' && !me?.plus && !taken ? h('button.btn.gold', { type: 'button', onclick: () => (m.close(), HS.shopUi.openPacks()) }, icon('crown'), 'Zobacz Hammer+') : null],
      });
      if (show && HS.figure3d?.works())
        ui().skinForPreview().then((skin) => {
          if (!box.isConnected) return;
          v = HS.figure3d.mount(box, { skin: { src: skin.src, slim: skin.slim, fallback: ui().mannequin() }, look: show.look, yaw: show.yaw, pose: show.pose, drag: true, light: s.colors[0], at: [0.5, 0.88], fill: show.look.entrance ? 0.42 : 0.62, tag: lookOf(r).kind === 'title' ? h('div.shop-stage-tag', ui().nameTag(lookOf(r).id, nameOf(r))) : null });
          HS.figureFx.stage(box, show.look.entrance);
        });
    }
    function drawTrack(s, me) {
      const col = (l) => h(`div.sn-col${me?.level === l.level ? '.here' : ''}${me && me.level >= l.level ? '.reached' : ''}`, { 'data-level': String(l.level) }, slot(l, 'free', me), slot(l, 'plus', me), h('b.sn-n', String(l.level)));
      clear(scroller, s.levels.slice(0, LEVELS - 1).map(col));
      const all = h('button.btn.primary.sm.sn-all', { type: 'button' }, icon('gift'), h('span', 'Odbierz wszystko'), h('b', String(me?.waiting ?? 0)));
      all.onclick = () => take(all, { all: true });
      const by = (dir) => (moved = true) && scroller.scrollBy({ left: dir * scroller.clientWidth * 0.8, behavior: 'smooth' });
      const last = me?.level >= LEVELS;
      clear(
        dock,
        h(
          'div.sn-dock-head',
          h('b.sn-level', `Poziom ${me?.level ?? 0} z ${LEVELS}`),
          h('span.gbar.sn-bar', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(LEVELS), 'aria-valuenow': String(me?.level ?? 0) }, h('i', { style: { '--w': `${((((me?.level ?? 0) + (me ? share(s, me) : 0)) / LEVELS) * 100).toFixed(1)}%` } })),
          h('span.sn-next', last ? 'Wszystkie poziomy wbite!' : me && me.today >= s.maxPerDay ? `Dziś masz już ${fmt.count(s.maxPerDay, 'poziom', 'poziomy', 'poziomów')} – jutro następne` : me ? `jeszcze ${toNext(s, me)} min gry` : ''),
          h('span.grow'),
          me?.waiting ? all : null,
          h('span.sn-legend', h('i.free'), 'dla każdego', h('i.plus'), 'z Hammer+'),
        ),
        h(
          'div.sn-rows',
          h('button.sn-arrow.left', { type: 'button', title: 'Wcześniejsze poziomy', 'aria-label': 'Wcześniejsze poziomy', onclick: () => by(-1) }, icon('chevron-left')),
          scroller,
          h('button.sn-arrow.right', { type: 'button', title: 'Dalsze poziomy', 'aria-label': 'Dalsze poziomy', onclick: () => by(1) }, icon('chevron-right')),
          h('div.sn-top', col(s.levels[LEVELS - 1])),
        ),
      );
      // (it shows the level one is on – where the player scrolled to stays)
      if (moved && follows === me?.level) scroller.scrollLeft = at;
      else {
        moved = false;
        follows = me?.level;
        jump(me?.level || 1, false);
      }
      edges();
    }
    const edges = () => {
      at = scroller.scrollLeft;
      page.classList.toggle('at-start', at < 4);
      page.classList.toggle('at-end', at > scroller.scrollWidth - scroller.clientWidth - 4);
    };
    scroller.addEventListener('scroll', edges, { passive: true });
    scroller.addEventListener('wheel', (e) => {
      if (!e.deltaY || e.deltaX) return;
      e.preventDefault();
      moved = true;
      scroller.scrollLeft += e.deltaY;
    }, { passive: false });

    /* ── before a season ── */
    /** „Sezon 1 rusza za …”: days, hours, minutes and seconds. */
    function countdown(ms) {
      const t = Math.max(0, ms - clock());
      const part = (n, one, few, many) => h('div.glass.sn-count', h('b', String(n).padStart(2, '0')), h('small', fmt.plural(n, one, few, many)));
      const [d, hh, mm, ss] = [Math.floor(t / DAY), Math.floor((t % DAY) / HOUR), Math.floor((t % HOUR) / 60_000), Math.floor((t % 60_000) / 1000)];
      return h('div.sn-counts', { 'data-until': String(ms) }, part(d, 'dzień', 'dni', 'dni'), part(hh, 'godzina', 'godziny', 'godzin'), part(mm, 'minuta', 'minuty', 'minut'), part(ss, 'sekunda', 'sekundy', 'sekund'));
    }
    function drawBefore(next) {
      page.classList.add('before');
      for (const c of ['--s1', '--s2']) page.style.removeProperty(c);
      clear(left, h('span.overline', `Sezon ${next.n} · już wkrótce`), h('h1', next.name), h('p', atMidnight(next.from) ? `Rusza ${polishDate(next.from)} o północy` : `Rusza ${polishDate(next.from)} o ${polishHour(next.from)}`), countdown(next.from));
      clear(side, lastCard(), HS.plusOn() ? null : ui().current() ? ui().plusCard() : null); // (between two seasons: what the last one gave)
      clear(prizes);
      const step = (n, title, text, ic) => h('div.glass-soft.sn-step', h('span.sn-step-ico', icon(ic)), h('div', h('b', h('i', `${n}.`), ' ', h('span', title)), h('small', text)));
      clear(
        dock,
        h('div.sn-dock-head', h('b.sn-level', 'Jak to działa?'), h('span.sn-next', 'Co miesiąc nowy sezon: 30 poziomów za samo granie.')),
        h(
          'div.sn-steps',
          step(1, 'Grasz', 'Uruchamiasz Minecrafta w Hammer Launcherze. Liczy się każda gra.', 'play'),
          step(2, 'Wbijasz poziomy', 'Czas gry zamienia się w poziomy – sam, bez żadnych zadań.', 'star'),
          step(3, 'Zbierasz nagrody', 'Dla każdego młotki i kilka rzeczy. Z Hammer+ nagroda na każdym poziomie.', 'gift'),
          step(4, 'Zostają na zawsze', 'Po sezonie nikt nowy ich już nie zdobędzie i nie kupi.', 'gem'),
        ),
      );
    }

    /** What the season before gave by itself (the rewards nobody took in time are never lost). */
    function lastCard() {
      const last = current()?.last;
      if (!last || seenLast === last.n) return null;
      return h(
        'section.glass.sn-last',
        h('button.note-close', { type: 'button', title: 'Zamknij', 'aria-label': 'Zamknij', onclick: () => ((seenLast = last.n), draw()) }, icon('close')),
        h('b', `Sezon ${last.n} – ${last.name}`),
        h('small', `Skończyłeś(-aś) na poziomie ${last.level}. Nieodebrane nagrody dostałeś(-aś) sam(a):`),
        h('div.sn-last-row', last.got.slice(0, 8).map((r) => h('span.slot.gold', { title: nameOf(r) }, pic(r, 34)))),
      );
    }

    function draw() {
      if (!alive) return;
      clearInterval(ticking);
      page.classList.remove('before', 'waiting');
      const st = current();
      const s = st?.season;
      HS.scene?.page?.('season'); // (another season: another hall)
      if (!signedIn()) {
        view?.stop();
        view = null;
        shownFor = '';
        page.classList.add('waiting');
        clear(left, h('span.overline', 'Sezon'), h('h1', upcoming()?.name ?? 'Sezon'));
        clear(side);
        clear(prizes);
        return void clear(dock, h('div.shop-missing', HS.empty('fire', 'Zaloguj się, żeby zbierać poziomy', 'Poziomy i nagrody są przypisane do Twojego konta Minecraft.', h('button.btn.primary', { onclick: () => HS.login() }, icon('user-plus'), 'Zaloguj się kontem Microsoft'))));
      }
      drawFigure();
      ticking = setInterval(() => {
        const box = page.querySelector('.sn-counts');
        if (box) {
          if (Number(box.dataset.until) <= clock()) return void load({ force: true }).then(draw).catch(() => {});
          return void box.replaceWith(countdown(Number(box.dataset.until)));
        }
        const now = current()?.season;
        if (now && now.until <= clock()) load({ force: true }).then(draw).catch(() => {});
        return undefined;
      }, 1000);
      if (!s) {
        const next = upcoming();
        if (next && (st || failed)) return void drawBefore(next);
        page.classList.add('waiting');
        clear(left, h('span.overline', 'Sezon'), h('h1', next?.name ?? 'Sezon'));
        clear(side);
        clear(prizes);
        if (!failed) return void clear(dock, h('div.sn-dock-head', h('div.skeleton', { style: { width: '100%', height: '150px' } })));
        return void clear(dock, h('div.shop-missing', HS.empty('warning', 'Sezon jest teraz niedostępny', failed, h('button.btn', { type: 'button', onclick: () => reload(true) }, icon('refresh'), 'Spróbuj ponownie'))));
      }
      const me = st.me;
      page.style.setProperty('--s1', s.colors[0]);
      page.style.setProperty('--s2', s.colors[1]);
      const n = daysLeft(s);
      clear(
        left,
        h('span.overline', h('span', `Sezon ${s.n}`), h('span', ' · '), h('span', n > 1 ? `Zostało ${fmt.count(n, 'dzień', 'dni', 'dni')}` : `Zostało ${until(s.until)}`)),
        h('h1', s.name),
        h('p', s.line || 'Grasz, wbijasz poziomy, zbierasz rzeczy na zawsze'),
        h('p.sn-how', icon('gem'), h('span', 'Grasz, wbijasz poziomy, zbierasz rzeczy na zawsze. Po sezonie nie da się ich już zdobyć.')),
      );
      const got = (me?.claimed.free.length ?? 0) + (me?.claimed.plus.length ?? 0);
      const all = s.levels.reduce((k, l) => k + (l.free ? 1 : 0) + (l.plus ? 1 : 0), 0);
      clear(
        side,
        lastCard(),
        me && !me.plus
          ? (ui().current() ? ui().plusCard(me.locked ? h('span', `${fmt.count(me.locked, 'nagroda już czeka', 'nagrody już czekają', 'nagród już czeka')}`) : null) : null)
          : me
            ? h(
                'section.glass.sn-mine',
                h('b.shop-plus-title', h('img', { src: 'assets/hammer-mark-48.png', alt: '', width: '30', height: '30' }), 'Złota ścieżka'),
                h('div.sn-mine-row', h('span', 'Odebrane nagrody'), h('b', `${got} / ${all}`)),
                h('div.sn-mine-row', h('span', 'Dziś wbite poziomy'), h('b', `${me.today} / ${s.maxPerDay}`)),
                h('small', 'Hammer+ działa – nagroda czeka na każdym poziomie.'),
              )
            : null,
      );
      drawPrizes(s, me);
      drawTrack(s, me);
      return undefined;
    }

    async function reload(force = false) {
      failed = null;
      draw();
      try {
        await Promise.all([ui().loadLists(), load({ force }), ui().load().catch(() => null)]);
      } catch (err) {
        failed = err?.message ?? String(err);
      }
      HS.afterPress(draw);
    }

    clear(root, page);
    reload();
    const offs = [
      bus.calm('season', () => draw()),
      bus.calm('hammers', () => draw()),
      bus.on('accounts', () => ((shownFor = ''), reload())),
      // (put on in the window of a reward: the figure wears the prize of level 30 again)
      bus.on('looks', () => drawFigure()),
      HS.scene?.onResize?.(placePrizes) ?? (() => {}),
    ];
    return () => {
      alive = false;
      clearInterval(ticking);
      clearTimeout(later);
      view?.stop();
      offs.forEach((off) => off());
    };
  }

  HS.views.season = { title: 'Sezon', icon: 'fire', parent: 'shop', scene: sceneNow, lively: true, render };
  HS.seasonUi = { mini, load, current, waiting, upcoming, pic, nameOf, kindOf, reveal, scene: sceneNow };
})();
