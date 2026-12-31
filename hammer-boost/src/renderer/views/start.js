'use strict';

/* Start: the core, one sentence on how this computer stands, one button, and what holds it back. */
HB.pages.start = (root) => {
  const { el, state, icon, clear, count, bus, call, num, time } = HB;
  root.className = 'page start';
  const say = el('section.say');
  const canvas = el('canvas', { 'aria-hidden': 'true' });
  const press = el('button', { 'aria-label': 'Włącz BOOST' });
  const cap = el('div.cap');
  const core = el('div.core', canvas, press, cap);
  const side = el('aside.side');
  const finds = el('section.finds', { 'aria-label': 'Co trzyma ten komputer' });
  root.append(say, core, side, finds);
  const turbine = HB.turbine.create(canvas);
  let busy = null; // { title, i, of }

  const favourite = () => state.games.find((g) => g.id === state.settings.last) ?? [...state.games].sort((a, b) => (state.played[b.id]?.seconds ?? 0) - (state.played[a.id]?.seconds ?? 0))[0] ?? null;

  async function boost() {
    if (busy || state.session) return;
    if (!HB.todo().length) return void (favourite() ? play() : HB.go('games'));
    try {
      const r = await HB.boost((s) => {
        busy = { ...s, title: state.tweaks.find((t) => t.id === s.id)?.title };
        draw();
      });
      if (r) turbine.set({ heat: 1.15, speed: 300 });
    } catch (err) {
      HB.oops(err);
    }
    busy = null;
    setTimeout(draw, 900);
  }
  async function play() {
    const g = favourite();
    try {
      await call('play', { id: g.id });
      HB.toast(`Uruchamiam: ${g.name}`, 'Boost włączy się sam, kiedy gra się pokaże.');
    } catch (err) {
      HB.oops(err);
    }
  }
  press.addEventListener('click', boost);

  function words() {
    const todo = HB.todo().length;
    const s = state.session;
    if (s) {
      const list = el('ul.doing', s.done.map((d) => el(`li${d.ok ? '' : '.no'}`, d.text)));
      return [el('h1', el('em', s.name), ' ma teraz całą moc'), el('p', 'Gdy zamkniesz grę, wszystko samo wróci do normy.'), list];
    }
    if (busy) return [el('h1', 'Rozpędzam komputer'), el('p', busy.admin ? 'Windows pyta o zgodę. Kliknij „Tak” w jego oknie.' : `${busy.title}…`), el('div.meter', { css: { '--w': `${Math.round(((busy.i + 1) / busy.of) * 100)}%` } }, el('i'))];
    if (state.failed) return [el('h1', 'Nie udało się sprawdzić komputera'), el('p', state.failed), el('div.acts', HB.button('.hot.big', 'Spróbuj ponownie', () => HB.look()))];
    if (!state.known || !state.tweaks) return [el('h1', 'Sprawdzam Twój komputer'), el('p', 'Procesor, kartę, pamięć, monitor, internet i gry. To potrwa kilka sekund.')];
    if (todo) {
      return [el('h1', el('em', String(todo)), ` ${HB.forms(todo, 'ustawienie czeka', 'ustawienia czekają', 'ustawień czeka')} na włączenie`), el('p', 'Dobrane do Twojego sprzętu. Najpierw zobaczysz listę, a każdą zmianę możesz cofnąć.'),
        el('div.acts', el('button.btn.hot.big', { onclick: boost }, 'BOOST'), el('button.btn.quiet', { onclick: () => HB.go('tweaks') }, 'Wybiorę sam'))];
    }
    const g = favourite();
    return [el('h1', 'Gotowy ', el('em', 'do gry')), el('p', 'Wszystko, co pomaga na Twoim komputerze, jest włączone. Teraz po prostu graj.'),
      el('div.acts', g ? el('button.btn.hot.big', { onclick: play }, `Graj w ${g.name.length > 18 ? `${g.name.slice(0, 17)}…` : g.name}`) : el('button.btn.hot.big', { onclick: () => HB.go('games') }, 'Dodaj grę'), el('button.btn.quiet', { onclick: () => HB.go('fps') }, 'Zmierz FPS'))];
  }
  const line = (k, v) => v && el('div', el('dt', k), el('dd', { title: v }, v));
  function panels() {
    const f = state.facts ?? {};
    const main = f.screens?.find((s) => s.main) ?? f.screens?.[0];
    const played = Object.values(state.played).reduce((n, p) => n + p.seconds, 0);
    const n = f.nic;
    return [
      el('section.panel', el('div.phead', icon('monitor'), el('h2', f.laptop ? 'Twój laptop' : 'Twój komputer')), el('dl',
        line('Karta', f.gpu?.name), line('Procesor', f.cpu?.name),
        line('Pamięć', f.ramGb ? `${f.ramGb} GB${f.ram?.now ? ` · ${f.ram.now} MHz` : ''}` : null),
        line('Monitor', main ? `${main.w}×${main.h} · ${main.hz} Hz` : null), line('System', f.os?.name))),
      el('section.panel', el('div.phead', icon(n?.kind === 'wifi' ? 'wifi' : 'net'), el('h2', 'Internet')), el('dl',
        line('Połączenie', n ? { wifi: 'Wi-Fi', cable: 'Kabel', other: 'Inne' }[n.kind] : 'Brak'), line('Łącze karty', n?.mbps ? `${num(n.mbps)} Mb/s` : null),
        line('DNS', n?.dns?.[0] ? state.catalog.dns.find((d) => d.servers.includes(n.dns[0]))?.name ?? 'Od dostawcy' : null))),
      el('section.panel', el('div.phead', icon('games'), el('h2', 'Gry')), el('dl', line('Znalezione', String(state.games.length)), line('Zagrane z Boostem', played ? time(played) : 'jeszcze nic'))),
    ];
  }
  function draw() {
    const list = HB.tweaks().filter((t) => t.advised);
    const on = list.filter((t) => t.on).length;
    const loading = !state.known || !state.tweaks;
    clear(say, words());
    clear(side, state.known ? panels() : []);
    clear(cap, state.failed ? 'Brak danych' : loading ? 'Sprawdzam…' : [el('b', `${on} / ${list.length}`), HB.forms(list.length, 'ustawienie', 'ustawienia', 'ustawień')]);
    press.setAttribute('aria-label', HB.todo().length ? 'Włącz BOOST' : 'Graj');
    const bad = state.known ? state.findings : [];
    clear(finds, bad.map((f) => el(`article.panel.find${f.level === 'big' ? '.big' : ''}`, icon({ ram: 'ram', gpu: 'gpu', net: 'net', wifi: 'wifi', disk: 'disk', monitor: 'monitor', battery: 'battery', shield: 'shield', power: 'power' }[f.icon] ?? 'warning'), el('b', f.title), el('p', { title: f.text }, f.text), HB.fixButton(f))));
    finds.hidden = !bad.length;
    if (busy) turbine.set({ heat: 1.1, speed: 420, run: false, part: (on + (busy.i ?? 0)) / Math.max(1, list.length) });
    else if (state.session) turbine.set({ heat: 1, speed: 140, run: false, part: 1 });
    else if (loading) turbine.set(state.failed ? { heat: 0.1, speed: 3, run: false, part: 0 } : { heat: 0.2, speed: 40, run: true });
    else turbine.set({ heat: list.length && on === list.length ? 0.72 : 0.2 + 0.4 * (on / Math.max(1, list.length)), speed: on === list.length ? 16 : 7, run: false, part: list.length ? on / list.length : 0 });
  }
  finds.addEventListener('wheel', (e) => {
    if (finds.scrollWidth > finds.clientWidth && !e.deltaX) finds.scrollLeft += e.deltaY;
  }, { passive: true });
  const offs = ['facts', 'tweaks', 'games', 'session', 'played'].map((n) => bus.on(n, draw));
  draw();
  return () => {
    offs.forEach((f) => f());
    turbine.stop();
  };
};
