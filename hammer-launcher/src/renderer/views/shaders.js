'use strict';
/* Shadery dopasowane do komputera – the card in Optymalizacja (src/main/shaders.js does the work). The launcher reads the
   graphics card and proposes a shader pack of a matching weight – Lekkie, Średnie or Ciężkie; one click puts Iris (with
   Sodium) and that pack into the instance and switches it on. It is a suggestion and the card says so: shaders always
   cost frames, the player can take any other pack, switch shaders off again or remove the pack. */

(() => {
  const { api, h, clear, icon, raw, bus, state, attempt } = HS;

  const TIER_ICONS = { light: 'bolt', medium: 'sun', heavy: 'sparkles' };
  const picked = new Map(); // instance id → the pack the player clicked last

  /**
   * actions: { install(btn, work) – runs the work the way the page's other install buttons do (one at a time; the
   * buttons carry data-install), busy() – one of them is running now, changed() – Iris or Sodium went in, the
   * page's mod list is drawn again }. Without them the card works on its own.
   */
  function card(actions = {}) {
    const el = h('section.card.shader-card');
    let info = null;
    let error = null;
    let round = 0;
    let alive = true;
    const inst = () => state.instance;
    const run = (btn, work) => (actions.install ? actions.install(btn, work) : HS.busy(btn, work));

    async function load() {
      const i = inst();
      const mine = ++round;
      if (!i) return;
      if (info && info.instanceId !== i.id) info = null;
      error = null;
      draw();
      try {
        const res = await api.shaders.info(i.id);
        if (mine !== round || !alive) return;
        info = { ...res, instanceId: i.id };
      } catch (err) {
        if (mine !== round || !alive) return;
        error = err.message;
      }
      draw();
    }

    const tierOf = (key) => info.tiers.find((t) => t.key === key) ?? { label: key };

    /** The pack the card has selected: the player's click, else the one in use, else the proposed one, else one of its weight. */
    function choice(i) {
      const usable = info.packs.filter((p) => p.available && !p.blocked);
      const want = [picked.get(i.id), info.current?.slug, info.suggestion.pack].map((slug) => usable.find((p) => p.slug === slug));
      return want.find(Boolean) ?? usable.find((p) => p.tier === info.suggestion.tier) ?? usable[0] ?? null;
    }

    /** „Twoja karta → Proponowana paczka”, and why. */
    function match() {
      const s = info.suggestion;
      const pack = info.packs.find((p) => p.slug === s.pack);
      return [
        h(
          'div.shader-match',
          h('div.shader-side', icon('monitor'), h('div', h('small', 'Twoja karta'), s.card ? raw(h('b', s.card)) : h('b', 'nie rozpoznano'))),
          h('span.shader-arrow', icon('chevron-right')),
          h('div.shader-side', icon(TIER_ICONS[s.tier] ?? 'sun'), h('div', h('small', 'Proponowana paczka'), raw(h('b', pack?.name ?? s.pack)), HS.chip(tierOf(s.tier).label, 'accent'))),
        ),
        h('p.muted.shader-why', s.why),
      ];
    }

    function packButton(i, p, chosen) {
      const usable = p.available && !p.blocked;
      const tier = tierOf(p.tier).label;
      const using = info.current?.slug === p.slug && info.current.enabled && info.current.present;
      const tag = using ? HS.chip('W użyciu', 'ok') : p.slug === info.suggestion.pack ? HS.chip('Proponowana', 'accent') : null;
      const status = p.blocked || (p.error ? 'Nie udało się sprawdzić' : !p.available ? `Brak dla ${i.mcVersion}` : p.installed ? `${tier} · zainstalowana` : tier);
      return h(
        `button.preset${p.slug === chosen?.slug ? '.on' : ''}${usable ? '' : '.off'}`,
        { type: 'button', disabled: !usable, onclick: () => (picked.set(i.id, p.slug), draw()) },
        h('b', icon(TIER_ICONS[p.tier] ?? 'sun'), raw(h('span', p.name)), tag),
        h('small', p.why),
        h('small.shader-status', icon('gauge'), status),
      );
    }

    /** What Iris is set to use now. */
    function now() {
      const c = info.current;
      if (!c) return h('div.shader-now.off', icon('info'), h('span.grow', 'Ta instancja nie ma jeszcze ustawionej paczki shaderów.'));
      const on = c.enabled && c.present;
      return h(
        `div.shader-now${on ? '' : '.off'}`,
        icon(on ? 'check-circle' : 'eye-off'),
        h('div.grow', { style: { minWidth: 0 } }, h('small', 'Ustawiona paczka'), raw(h('b.ellipsis', { title: c.file }, c.title))),
        HS.chip(!c.present ? 'Brak pliku' : c.enabled ? 'Włączone' : 'Wyłączone', on ? 'ok' : c.present ? null : 'warn'),
      );
    }

    /** A button of this card: it waits while the page installs something, and stays off when it has nothing to do. */
    function button(cls, ic, label, { off = false, onClick } = {}) {
      const btn = h(`button.btn${cls}`, { type: 'button', 'data-install': off ? 'none' : 'shaders', disabled: off || Boolean(actions.busy?.()) }, icon(ic), label);
      btn.onclick = () => onClick(btn);
      return btn;
    }

    function buttons(i, chosen) {
      const c = info.current;
      const running = state.running.has(i.id);
      const same = Boolean(c && chosen && c.slug === chosen.slug && c.present);
      const active = same && c.enabled;
      const reload = () => load();
      const main = button('.primary', active ? 'check' : same ? 'eye' : 'download', active ? 'Włączona' : same ? 'Włącz ponownie' : chosen?.installed ? 'Włącz tę paczkę' : 'Zainstaluj i włącz', {
        off: !chosen || running || active,
        onClick: (btn) =>
          run(btn, async () => {
            if (same) {
              if ((await attempt(() => api.shaders.enable(i.id, true), 'Shadery włączone – zobaczysz je po uruchomieniu gry.')) !== undefined) await reload();
              return;
            }
            const res = await attempt(() => api.shaders.apply(i.id, { slug: chosen.slug }));
            if (!res) return;
            HS.toast('ok', `Gotowe – paczka ${res.pack.name} jest włączona. Zobaczysz ją po uruchomieniu gry.`);
            if (res.installed?.length) HS.toast('info', `Zainstalowano: ${res.installed.join(', ')}.`);
            for (const w of res.warnings ?? []) HS.toast('warning', w, 8000);
            actions.changed?.();
            await reload();
          }),
      });
      const off = c?.enabled
        ? button('', 'eye-off', 'Wyłącz shadery', {
            off: running,
            onClick: (btn) => run(btn, async () => (await attempt(() => api.shaders.enable(i.id, false), 'Shadery wyłączone – gra uruchomi się bez nich.')) !== undefined && reload()),
          })
        : null;
      const del = c?.removable
        ? button('.ghost', 'trash', 'Usuń paczkę', {
            off: running,
            onClick: async (btn) => {
              const yes = await HS.confirmDialog({ title: 'Usunąć paczkę shaderów?', text: `Launcher usunie „${c.title}” z tej instancji i wyłączy shadery. Mod Iris zostaje – bez paczki gra wygląda jak zwykle.`, confirm: 'Usuń', danger: true });
              if (!yes) return;
              await run(btn, async () => {
                const res = await attempt(() => api.shaders.remove(i.id));
                if (!res) return;
                HS.toast('ok', `Usunięto paczkę „${res.title}”.`);
                await reload();
              });
            },
          })
        : null;
      return h('div.shader-acts', main, off, del, running ? h('span.hint.grow', 'Zamknij grę tej instancji, żeby zmienić shadery.') : null, info.iris?.installed ? HS.chip('Iris zainstalowany', 'ok') : null);
    }

    function draw() {
      const i = inst();
      if (!i) return clear(el);
      const head = h('div.card-head', icon('sun'), h('h2.grow', 'Shadery dopasowane do komputera'));
      if (error) return clear(el, head, h('p.cloud-note.warn', icon('warning'), h('span.grow', `Nie udało się sprawdzić shaderów: ${error}`), h('button.btn.sm', { type: 'button', onclick: load }, icon('refresh'), 'Spróbuj ponownie')));
      if (!info) return clear(el, head, h('div.skeleton', { style: { height: '120px' } }));
      if (!info.supported) {
        // One line: why shaders cannot be switched on here – and, for another loader, the way to change it.
        return clear(el, head, h('p.cloud-note', icon('info'), h('span.grow', info.note), info.reason === 'loader' ? h('button.btn.sm', { type: 'button', onclick: () => HS.editInstance(i) }, icon('pen'), 'Zmień loader') : null));
      }
      const chosen = choice(i);
      return clear(
        el,
        head,
        match(),
        h('p.cloud-note.warn', icon('warning'), h('span.grow', 'Shadery zawsze kosztują FPS – czasem dużo. To tylko propozycja: jeśli gra się tnie, wybierz lżejszą paczkę albo wyłącz shadery.')),
        h('div.grid.g2.shader-packs', { style: { gap: '10px' } }, info.packs.map((p) => packButton(i, p, chosen))),
        now(),
        buttons(i, chosen),
        h('p.hint', { style: { marginTop: '10px' } }, 'Launcher doda też mod Iris (i Sodium, jeśli go brakuje). Ustawienia paczki zmienisz w grze: Opcje → Ustawienia graficzne → Paczki shaderów.'),
      );
    }

    const offs = [bus.calm('game', () => info && draw())];
    return {
      el,
      load,
      stop: () => {
        alive = false;
        offs.forEach((f) => f());
      },
    };
  }

  HS.shaderUi = { card };
})();
