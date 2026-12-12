'use strict';
/* Skórka – the skin of the signed-in Microsoft account, a library of skins used before, Zestawy (Hammer+: a skin +
   model + cape under one name) and Peleryny: one grid with the account's Mojang capes, the Hammer capes (two for
   everybody, the rest – the moving ones too – with Hammer+: dark, with a lock) and one's own cape (Hammer+), plus the
   on/off switch. Right under it Dodatki (Hammer+): wings, a halo, a hat and a pet Hammer Client draws on and beside
   the player. Above the capes „Mam kod”: Przedmioty na kod – a cape from a picture, a skin, a Hammer+ cosmetic or emote
   the owner hands out with a code (codeitems.js); what a code gives is worn without Hammer+, OG items carry their number. */

(() => {
  const { api, h, clear, icon, fmt, bus, state, attempt } = HS;

  const MODELS = [
    { value: 'classic', label: 'Klasyczny', hint: 'szerokie ręce (Steve)' },
    { value: 'slim', label: 'Smukły', hint: 'wąskie ręce (Alex)' },
  ];
  const modelName = (v) => (v === 'slim' ? 'Smukły (wąskie ręce)' : 'Klasyczny (szerokie ręce)');
  /** On-screen pixels the two skin pictures share in a .skin-stage.wide (styles.css: the 372 px column of .skin-page). */
  const STAGE_FIT = 312;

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
    let hammer = { capes: [], selected: '', on: true, lastMojang: '', custom: null, design: '', plus: false }; // Peleryny (api.plus.capes)
    let capeNote = null; // why the picked cape is not visible to other players (yet)
    let looks = { items: [], wings: '', halo: '', hat: '', pet: '', trail: '', plus: false }; // Dodatki (api.plus.cosmetics): ids, '' = none
    let skies = { skies: [], selected: null, plus: false }; // Niebo (api.plus.skies): selected null = never picked here
    let lookNote = null; // why the cosmetics are not visible to other players (yet)
    let codes = { items: [], unlocked: { capes: [], wings: [], halo: [], hat: [], pet: [], emotes: [] } }; // „Mam kod” (api.codes)
    let run = 0;
    let alive = true;
    /** How far each column (the capes, every Dodatki slot) was scrolled – a redraw after a click keeps the place. */
    const colScroll = new Map();

    /**
     * A column that shows about two rows of tiles and scrolls the rest inside itself, so a long list never makes the
     * page longer; soft edges show where more is hidden. A redraw keeps the column where it was; the first time, a
     * worn tile further down is scrolled into sight.
     */
    function scrollCol(key, ...content) {
      const box = h('div.col-scroll', { 'data-col': key }, ...content);
      let placed = false;
      const edges = () => {
        box.classList.toggle('more-up', box.scrollTop > 2);
        box.classList.toggle('more-down', box.scrollTop + box.clientHeight < box.scrollHeight - 2);
      };
      box.addEventListener(
        'scroll',
        () => {
          if (placed) colScroll.set(key, box.scrollTop);
          edges();
        },
        { passive: true },
      );
      new ResizeObserver(() => {
        if (!placed && box.clientHeight) {
          placed = true;
          if (colScroll.has(key)) box.scrollTop = colScroll.get(key);
          else {
            const on = box.querySelector('[aria-pressed="true"]');
            if (on && on.offsetTop + on.offsetHeight > box.clientHeight) box.scrollTop = on.offsetTop - 6;
          }
        }
        edges();
      }).observe(box);
      return box;
    }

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
        h('div.skin-meta', src ? HS.chip(modelName(skin.variant), null, 'user') : null, worn() ? HS.chip(worn().name, 'gold', 'crown') : null, h('span.dim', 'przód i tył')),
        h('div.skin-acts', upload, reset),
        h('p.hint', 'Przeciągnij tutaj plik PNG 64×64 albo kliknij „Wgraj skórkę”. Zmiana trafia na konto Microsoft – widzą ją wszyscy gracze.'),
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
     * Peleryny: one grid – the account's capes from Mojang (seen in plain Minecraft too), the Hammer capes (two for
     * everybody; the rest dark with a lock until Hammer+) and one's own cape (Hammer+) – and the on/off switch.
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
      const tile = ({ key, pic, name, sub, active, locked = false, title, onClick }) => {
        const el = h(
          `button.hcape${active ? '.on' : ''}${locked ? '.locked' : ''}${on ? '' : '.off'}`,
          { type: 'button', 'aria-pressed': String(active), title, 'data-cape': key, onclick: () => onClick(el) },
          h('div.hcape-pic', pic, locked ? h('span.hcape-lock', { 'aria-hidden': 'true' }, icon('lock')) : null),
          h('b.ellipsis', name),
          active ? HS.chip('Na sobie', 'gold', 'check') : h('small', locked ? 'Hammer+' : sub),
        );
        return el;
      };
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
            key: item.cape, pic: item.image ? HS.capeView(item.image, 80) : h('div.none', icon('key')), name: item.name, sub: item.og ? ogLabel(item) : 'Z kodu', active,
            title: active ? `Nosisz pelerynę „${item.name}” z kodu` : `Załóż pelerynę „${item.name}” – masz ją z kodu`,
            onClick: (el) => !active && wearHammer(el, item.cape, `Założono pelerynę „${item.name}”.`),
          });
        }),
        ...hammer.capes.map((c) => {
          const locked = !c.free && !plus && !(hammer.owned ?? []).includes(c.id);
          const active = now?.kind === 'hammer' && now.id === c.id;
          return tile({
            key: c.id, pic: HS.capeView(`assets/capes/${c.id}.png`, 80, { frames: c.frames ?? 1, fps: c.fps ?? 10 }), name: c.name, sub: c.free ? 'Za darmo' : (hammer.owned ?? []).includes(c.id) && !plus ? 'Z kodu' : c.frames ? 'Ruchoma' : 'Załóż', locked, active,
            title: locked ? `„${c.name}” – peleryna Hammer+` : active ? `Nosisz pelerynę „${c.name}”` : `Załóż pelerynę „${c.name}”`,
            onClick: (el) => (locked ? HS.go('plus') : !active && wearHammer(el, c.id, `Założono pelerynę „${c.name}”.`)),
          });
        }),
      ];
      // Kreator peleryny: anyone can design one (and try it on the preview); wearing it needs Hammer+.
      const designActive = now?.kind === 'hammer' && now.id === 'design';
      const openDesigner = () =>
        HS.capeDesigner({
          code: hammer.design,
          plus,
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
            key: 'design', pic: HS.capeDesign.faceCanvas(hammer.design, '.tile'), name: 'Twój projekt', sub: 'Z kreatora', locked: !plus, active: designActive,
            title: !plus ? 'Twój projekt z kreatora – założysz go z Hammer+' : designActive ? 'Nosisz swój projekt z kreatora' : 'Załóż swój projekt z kreatora',
            onClick: (el) => (!plus ? HS.go('plus') : designActive ? openDesigner() : wearHammer(el, 'design', 'Założono Twój projekt z kreatora.')),
          })
        : null;
      // One's own cape (Hammer+): a PNG in the cape layout – worn at once.
      const ownActive = now?.kind === 'custom';
      const own = !plus
        ? tile({ key: 'custom', pic: h('div.none', icon('upload')), name: 'Własna', sub: 'Hammer+', locked: true, active: false, title: 'Własna peleryna z Twojego obrazka – część Hammer+', onClick: () => HS.go('plus') })
        : hammer.custom
          ? tile({ key: 'custom', pic: HS.capeView(hammer.custom, 80), name: 'Własna', sub: 'Załóż', active: ownActive, title: ownActive ? 'Nosisz własną pelerynę' : 'Załóż własną pelerynę', onClick: (el) => !ownActive && wearHammer(el, 'custom', 'Założono własną pelerynę.') })
          : tile({ key: 'custom', pic: h('div.none', icon('upload')), name: 'Własna', sub: 'Wgraj PNG', active: false, title: 'Wgraj własną pelerynę (PNG 64×32)', onClick: (el) => HS.busy(el, async () => after(await attempt(() => api.plus.pickCape()), 'Twoja peleryna jest gotowa.')) });
      const ownActs = plus && hammer.custom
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
          h('span.dim', { style: { fontSize: '12.5px' } }, on ? (now ? `Nosisz: ${now.name}` : 'Bez peleryny') : 'Wyłączona'),
          h('button.btn.sm.cdz-open', { type: 'button', title: 'Zaprojektuj własną pelerynę', onclick: openDesigner }, icon('brush'), 'Kreator'),
          h('label.cape-switch', h('span', on ? 'Wł.' : 'Wył.'), sw),
        ),
        scrollCol('capes', h('div.hcape-grid', tiles.slice(0, data.capes.length), designer, design, tiles.slice(data.capes.length), own)),
        ownActs,
        capeNote ? h('p.cloud-note', icon('info'), capeNote) : null,
        h('p.hint', { style: { marginTop: '12px' } }, 'Peleryny Hammer rysuje Hammer Client – widzisz je Ty i gracze, którzy też mają Hammer Client. Peleryny od Mojang widać też w zwykłym Minecrafcie. Ciemne z kłódką odblokujesz z Hammer+.'),
      );
    }

    /* ── Dodatki (Hammer+): wings, a halo, a hat, a pet and a trail – tiles like the capes, one choice per row ── */
    /** What is worn now: the ids of every slot. */
    const wornIds = () => [looks.wings, looks.halo, looks.hat, looks.pet, looks.trail].filter(Boolean);
    /** The flat pictures of what is worn, for one side of the skin preview: [{ src, x, y, w, h, under }]. */
    function lookFor(view) {
      const worn = wornIds();
      const out = looks.items.filter((c) => worn.includes(c.id) && c[view]).map((c) => ({ id: c.id, slot: c.slot, src: `assets/cosmetics/${c.id}-${view}.png`, ...c[view] }));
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
      const PUT_ON = { wings: 'Założono skrzydła.', halo: 'Założono aureolę.', hat: 'Założono czapkę.', pet: 'Zwierzak jest przy Tobie.', trail: 'Smuga ciągnie się za Tobą, gdy idziesz – zobaczysz ją w widoku z tyłu (F5), a inni gracze Hammer Client też ją widzą.' };
      const TAKE_OFF = { wings: 'Zdjęto skrzydła.', halo: 'Zdjęto aureolę.', hat: 'Zdjęto czapkę.', pet: 'Zwierzak odesłany.', trail: 'Zdjęto smugę.' };
      const wear = (el, slot, value) => HS.busy(el, async () => after(await attempt(() => api.plus.setCosmetic(slot, value)), value ? PUT_ON[slot] : TAKE_OFF[slot]));
      const tile = ({ key, pic, name, sub, active, locked = false, title, onClick }) => {
        const el = h(
          `button.hcos${active ? '.on' : ''}${locked ? '.locked' : ''}`,
          { type: 'button', 'aria-pressed': String(active), title, 'data-cosmetic': key, onclick: () => onClick(el) },
          h('div.hcos-frame', pic, locked ? h('span.hcos-lock', { 'aria-hidden': 'true' }, icon('lock')) : null),
          h('b.ellipsis', name),
          active ? HS.chip('Na sobie', 'gold', 'check') : h('small', locked ? 'Hammer+' : sub),
        );
        return el;
      };
      // Each slot is a column of its own: two tiles side by side, about two rows in sight, the rest scrolls inside it.
      const row = (slot, title, noneLabel, ico) => {
        const current = looks[slot] || '';
        const none = tile({ key: `${slot}:none`, pic: h('div.hcos-pic.none', icon('close')), name: noneLabel, sub: slot === 'pet' ? 'Odeślij' : 'Zdejmij', active: !current, title: noneLabel, onClick: (el) => current && wear(el, slot, '') });
        const list = looks.items.filter((c) => c.slot === slot);
        const items = list
          .map((c) => {
            const active = current === c.id;
            const byCode = (looks.owned?.[slot] ?? []).includes(c.id);
            const locked = !plus && !byCode;
            return tile({
              key: c.id, pic: h(`div.hcos-pic${slot === 'pet' ? '.pet' : slot === 'trail' ? '.trail' : ''}`, h('img', { src: `assets/cosmetics/${c.id}-${slot === 'wings' ? 'back' : 'front'}.png`, alt: '', draggable: 'false' })), name: c.name, sub: byCode && !plus ? 'Z kodu' : slot === 'pet' ? 'Przywołaj' : 'Załóż', active, locked,
              title: locked ? 'Dodatek Hammer+ – kliknij, żeby zobaczyć Hammer+' : slot === 'pet' ? (active ? 'Ten zwierzak jest przy Tobie' : 'Kliknij, żeby przywołać zwierzaka') : active ? 'Masz to na sobie' : 'Kliknij, żeby założyć',
              onClick: (el) => (locked ? HS.go('plus') : !active && wear(el, slot, c.id)),
            });
          });
        const worn = list.find((c) => c.id === current);
        return h(
          `div.hcos-row${slot === 'pet' ? '.pets' : ''}`,
          { 'data-slot': slot },
          h('div.hcos-head', h('span.hcos-ico', icon(ico)), h('h3.hcos-title.grow', title), h('span.hcos-count', { title: `${list.length} do wyboru` }, String(list.length))),
          h(`div.hcos-now.ellipsis${worn ? '.on' : ''}`, worn ? fullName(worn) : noneLabel),
          scrollCol(slot, h('div.hcos-grid', none, items)),
        );
      };
      const wornNames = looks.items.filter((c) => wornIds().includes(c.id)).map(fullName);
      return h(
        'section.card.cosmetics-card',
        h(
          'div.card-head',
          icon('sparkles'),
          h('h2.grow', 'Dodatki'),
          h('span.dim.hcos-worn', ...(wornNames.length ? wornNames.flatMap((n, i) => [i ? ' · ' : null, h('span', n)]) : ['Bez dodatków'])),
          plus ? null : HS.chip('Hammer+', 'gold', 'lock'),
        ),
        h('div.hcos-cols', row('wings', 'Skrzydła', 'Bez skrzydeł', 'feather'), row('halo', 'Aureola', 'Bez aureoli', 'ring'), row('hat', 'Czapka', 'Bez czapki', 'hat-wizard'), row('pet', 'Zwierzak', 'Bez zwierzaka', 'paw'), row('trail', 'Smuga', 'Bez smugi', 'sparkles')),
        lookNote ? h('p.cloud-note', icon('info'), lookNote) : null,
        h('p.hint', { style: { marginTop: '12px' } }, plus ? 'Skrzydła, aureolę, czapkę, zwierzaka i smugę rysuje Hammer Client – widzisz je Ty i gracze, którzy też mają Hammer Client. Skrzydła machają, Lisek chodzi za Tobą po ziemi, pozostałe zwierzaki latają przy Twojej głowie, a smuga ciągnie się za Tobą, kiedy idziesz (Hammer Client 2.7).' : 'Skrzydła, aureolę, czapkę, zwierzaka i smugę rysuje Hammer Client – widzisz je Ty i gracze, którzy też mają Hammer Client. Dodatki odblokujesz z Hammer+.'),
      );
    }

    /* ── Niebo w grze (Hammer Client 2.8): the sky the game puts on – pictures drawn by the mod's own sky code ── */
    function skyCard() {
      const plus = skies.plus;
      const pickSky = (el, id) =>
        HS.busy(el, async () => {
          const res = await attempt(() => api.plus.setSky(id));
          if (!res) return;
          skies = res;
          HS.toast('ok', id ? 'Niebo ustawione – zobaczysz je w grze. Jeśli gra już działa, zmieni się za chwilę.' : 'W grze wróci zwykłe niebo.');
          draw();
        });
      const tile = (sky) => {
        const id = sky ? sky.id : '';
        const active = skies.selected === id;
        const locked = Boolean(sky) && !sky.free && !plus;
        const el = h(
          `button.hsky${active ? '.on' : ''}${locked ? '.locked' : ''}`,
          { type: 'button', 'aria-pressed': String(active), 'data-sky': id || 'none', title: locked ? 'Niebo Hammer+ – kliknij, żeby zobaczyć Hammer+' : active ? 'To niebo jest ustawione' : 'Kliknij, żeby ustawić', onclick: () => (locked ? HS.go('plus') : !active && pickSky(el, id)) },
          h('div.hsky-pic', sky ? h('img', { src: sky.picture, alt: '', draggable: 'false', loading: 'lazy' }) : h('span.hsky-none', icon('close')), locked ? h('span.hcos-lock', { 'aria-hidden': 'true' }, icon('lock')) : null, active ? h('span.hsky-check', icon('check')) : null),
          h('b.ellipsis', sky ? sky.name : 'Zwykłe niebo'),
          h('small', locked ? 'Hammer+' : sky && !sky.free ? 'Hammer+' : 'Za darmo'),
        );
        return el;
      };
      const now = skies.skies.find((x) => x.id === skies.selected);
      return h(
        'section.card.sky-card',
        h('div.card-head', icon('cloud-sun'), h('h2.grow', 'Niebo w grze'), plus ? null : HS.chip('6 za darmo', 'gold', 'sparkles')),
        // what the game gets now – under the title, so a narrow window never squeezes the title into three lines
        h(`p.sky-now${now ? '.picked' : ''}`, icon(now ? 'check' : 'cloud-sun'), h('span.ellipsis', skies.selected == null ? 'Nie wybrano – gra zostawia swoje' : now ? now.name : 'Zwykłe niebo')),
        scrollCol('sky', h('div.hsky-grid', tile(null), skies.skies.map(tile))),
        h('p.hint', { style: { marginTop: '12px' } }, 'Niebo rysuje Hammer Client 2.8 – widzisz je tylko Ty. W grze zmienisz je też w panelu (Prawy Shift → Niebo). Shadery Iris mają własne niebo.'),
      );
    }

    /* ── „Mam kod”: Przedmioty na kod – what the owner hands out with a code (codeitems.js) ── */
    const SLOT_LABEL = { cape: 'Peleryna', wings: 'Skrzydła', halo: 'Aureola', hat: 'Czapka', pet: 'Zwierzak', trail: 'Smuga' };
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
        const cape = hammer.capes.find((c) => c.id === item.ref);
        return HS.capeView(`assets/capes/${item.ref}.png`, size, { frames: cape?.frames ?? 1, fps: cape?.fps ?? 10 });
      }
      if (item.type === 'cosmetic') return h(`div.code-cos${item.slot === 'pet' ? '.pet' : ''}`, h('img', { src: `assets/cosmetics/${item.ref}-${item.slot === 'wings' ? 'back' : 'front'}.png`, alt: '', draggable: 'false' }));
      return h('div.none.code-emote', icon('smile'));
    }
    /** What the item is: „Peleryna z obrazka”, „Skórka (smukła)”, „Dodatek: Czapka”, „Emotka”. */
    function itemKind(item) {
      if (item.type === 'cape') return 'Peleryna z obrazka';
      if (item.type === 'skin') return item.variant === 'slim' ? 'Skórka – smukła' : 'Skórka';
      if (item.type === 'cosmetic') return item.slot === 'cape' ? 'Peleryna Hammer+' : `Dodatek – ${SLOT_LABEL[item.slot] ?? ''}`.trim();
      return 'Emotka Hammer+';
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
      const res = await attempt(() => api.codes.wear(item.id));
      if (!res) return false;
      if (res.kind === 'skin') {
        HS.toast('ok', `Założono skórkę „${item.name}”.`);
        await show(res.res);
        return true;
      }
      if (res.kind === 'emote') {
        HS.toast('info', 'Emotkę użyjesz w grze – wciśnij H w Hammer Client.');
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
      const wearable = item.type !== 'emote';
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
            h('div.code-got-chips', HS.chip(itemKind(item), 'accent', item.type === 'skin' ? 'shirt' : item.type === 'emote' ? 'smile' : 'sparkles'), item.og ? HS.chip(ogLabel(item), 'gold', 'gem') : null, HS.chip(untilLabel(item), null, 'clock')),
            item.description ? h('p.code-got-desc', item.description) : null,
            h('p.hint', item.type === 'skin' ? 'Skórka trafi na Twoje konto Microsoft i do „Twoich skórek” – zobaczą ją wszyscy gracze.' : item.type === 'emote' ? 'Emotkę odpalisz w grze klawiszem H (koło emotek) – widzą ją gracze z Hammer Client.' : 'Rysuje go Hammer Client – widzisz go Ty i gracze, którzy też mają Hammer Client. Nie potrzebujesz do tego Hammer+.'),
          ),
        ),
        foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, wearable ? 'Później' : 'Super!'), wearable ? put : null],
      });
      put.onclick = () =>
        HS.busy(put, async () => {
          if (await wearItem(item)) m.close();
        });
    }

    function codesCard() {
      const input = h('input.input.code-input', { maxLength: 24, placeholder: 'np. TEST2026', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Kod na przedmiot' });
      input.addEventListener('input', () => {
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
          codes = { items: res.items, unlocked: res.unlocked };
          await reloadLooks();
          draw();
          if (res.item) gotDialog(res.item, res.already);
        });
        return undefined;
      });
      const list = codes.items;
      return h(
        'section.card.codes-card',
        h('span.codes-shine', { 'aria-hidden': 'true' }),
        h('div.card-head', icon('key'), h('h2.grow', 'Mam kod'), list.length ? h('span.dim', { style: { fontSize: '12.5px' } }, fmt.count(list.length, 'przedmiot', 'przedmioty', 'przedmiotów')) : null),
        h(
          'div.codes-body',
          h('div.codes-enter', h('p.codes-lead', 'Kod od twórcy, z konkursu albo z Discorda? Wpisz go – peleryna, skórka, dodatek albo emotka trafią prosto do Ciebie.'), form),
          list.length
          ? h(
              'div.code-items',
              list.map((item) => {
                const on = itemWorn(item);
                const act = item.type === 'emote'
                  ? h('span.code-key', { title: 'Koło emotek w grze' }, 'H')
                  : on
                    ? h('span.code-on', { title: 'Na sobie', 'aria-label': 'Na sobie' }, icon('check'))
                    : h('button.btn.sm', { type: 'button', title: `Załóż „${item.name}”`, onclick: (e) => HS.busy(e.currentTarget, () => wearItem(item)) }, 'Załóż');
                return h(
                  `div.code-item${item.og ? '.og' : ''}${on ? '.on' : ''}`,
                  { 'data-item': item.id },
                  h('div.code-pic', itemPic(item, 44)),
                  h('div.code-info', h('b.ellipsis', item.name), h('small.ellipsis', h('span', itemKind(item)), ' · ', h('span', untilLabel(item))), item.og ? h('span.og-badge', icon('gem'), ogLabel(item)) : null),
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
      const wrap = h('div.skin-page', skinCard(), h('div.grid', codesCard(), capesCard(), cosmeticsCard(), skyCard(), libraryCard(), outfitsCard()));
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
        const [res, capes, cosmetics, held, sky] = await Promise.all([api.skins.get(), api.plus.capes().catch(() => ({ capes: [], selected: '', on: true, lastMojang: '', custom: null, plus: false })), api.plus.cosmetics().catch(() => null), api.codes.state().catch(() => null), api.plus.skies().catch(() => null)]);
        if (my !== run || !alive) return undefined;
        data = { outfits: [], ...res };
        hammer = { ...hammer, ...capes };
        if (cosmetics) looks = { ...looks, ...cosmetics };
        if (held) codes = held;
        if (sky) skies = sky;
        draw();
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

    clear(
      root,
      h(
        'div.page',
        h(
          'div.page-head',
          h('div', h('h1', 'Skórka'), h('p', 'Wygląd Twojej postaci – skórka i peleryna konta Microsoft, bez wchodzenia na minecraft.net.')),
          h('div.actions', h('button.btn.icon', { title: 'Odśwież', 'aria-label': 'Odśwież skórkę', onclick: () => load() }, icon('refresh'))),
        ),
        body,
      ),
    );
    load();

    // Another account was picked, or the player signed in again → that account's skin.
    const off = bus.on('accounts', () => {
      if (accountKey() !== loadedFor) load();
    });
    return () => {
      alive = false;
      run += 1;
      off();
    };
  }

  HS.views.skin = { title: 'Skórka', icon: 'shirt', render };
})();
