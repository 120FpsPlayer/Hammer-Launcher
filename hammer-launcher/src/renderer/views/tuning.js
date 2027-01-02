'use strict';
/* „Dostrój do mojego komputera” (main/tuning.js, Hammer Client's Tuner): how fast the game should be and in which world – then
   the game tries its settings by itself, closes, and a window says what was, what is now and what was changed for it. */

(() => {
  const { api, h, icon, fmt, state, attempt } = HS;

  const picked = new Map(); // instance id → the world chosen last time

  const LEVERS = {
    clouds_flat: 'Chmury: płaskie',
    clouds_off: 'Chmury: wyłączone',
    shadows: 'Cienie pod postaciami: wyłączone',
    particles_fewer: 'Cząsteczki: mniej',
    particles_least: 'Cząsteczki: najmniej',
    entities_near: 'Dalekie postacie i moby: bliżej',
    entities_nearest: 'Dalekie postacie i moby: dużo bliżej',
    simulation: 'Świat liczony na 6 chunków',
    world_85: 'Świat w 85% rozdzielczości, wyostrzony',
    world_75: 'Świat w 75% rozdzielczości, wyostrzony',
    world_65: 'Świat w 65% rozdzielczości, wyostrzony',
    glass: 'Rozmycie szkła Hammer w grze: wyłączone',
  };
  const leverName = (id) => LEVERS[id] ?? (id.startsWith('m.') ? 'Ciężki efekt Hammer w grze: wyłączony' : id);
  /** How many more frames a share of the frame's time saved is: 0.2 → 25 %. */
  const more = (gain) => Math.round(100 * (1 / (1 - Math.min(0.9, gain)) - 1));

  /** The question: how fast, and where. */
  async function ask(i) {
    const info = await attempt(() => api.benchmark.info(i.id));
    if (!info) return;
    if (!info.available || !info.tunes) return void HS.toast('warning', info.note ?? 'Ta wersja Hammer Client nie umie jeszcze dostrajać gry. Zaktualizuj launcher.', 8000);
    if (!info.worlds.length) {
      const m = HS.modal({
        title: 'Dostrój do mojego komputera',
        icon: 'gauge',
        body: h('p.muted', 'W tej instancji nie ma jeszcze świata, a gra sprawdza ustawienia w Twoim świecie. Uruchom grę, utwórz świat (Tryb jednoosobowy → Utwórz nowy świat) i wróć tutaj.'),
        foot: [h('button.btn.primary', { type: 'button', onclick: () => m.close() }, 'Rozumiem')],
      });
      return;
    }
    const last = picked.get(i.id);
    let world = info.worlds.some((w) => w.folder === last) ? last : info.worlds[0].folder;
    const hz = info.screenHz;
    const goals = [
      { fps: 60, icon: 'heart', title: 'Płynna gra – 60 FPS', text: 'Zmienia jak najmniej, żeby było płynnie.' },
      ...(hz > 66 ? [{ fps: hz, icon: 'gauge', title: `Tyle, ile pokazuje ekran – ${hz} FPS`, text: 'Dla szybkiego monitora. Wygląd psuje tylko tam, gdzie trzeba.' }] : []),
      { fps: 0, icon: 'rocket', title: 'Jak najwięcej FPS', text: 'Zabiera wszystko, co kosztuje klatki – także daleki widok.' },
    ];
    const start = (goal) => {
      picked.set(i.id, world);
      box.close();
      HS.play(i.id, { world, worldName: info.worlds.find((w) => w.folder === world)?.name ?? world, benchmark: { tune: goal } });
    };
    const box = HS.modal({
      title: 'Dostrój do mojego komputera',
      icon: 'gauge',
      body: h(
        'div.tune',
        h('p.muted', 'Gra uruchomi się w Twoim świecie i przez około dwie minuty sama sprawdzi, co na tym komputerze naprawdę daje klatki. Zmieni tylko to, a reszta zostanie ładna. Potem zamknie się i zobaczysz, ile było i ile jest.'),
        h('label.field', h('span', 'Świat'), HS.select(info.worlds.map((w, n) => ({ value: w.folder, label: n === 0 ? `${w.name} (ostatnio grany)` : w.name })), world, (v) => (world = v))),
        h('div.tune-goals', goals.map((g) => h('button.tune-goal', { type: 'button', onclick: () => start(g.fps) }, h('span.tune-icon', icon(g.icon)), h('span.tune-txt', h('b', g.title), h('small', g.text)), icon('chevron-right')))),
        h('p.hint', 'Nie ruszaj gry w tym czasie i nie przełączaj się na inne okno. Wszystko da się cofnąć jednym kliknięciem.'),
      ),
      foot: [h('button.btn.ghost', { type: 'button', onclick: () => box.close() }, 'Anuluj')],
    });
  }

  /** What came of it: two measured numbers, and what was changed for them. */
  function body(t) {
    const before = Math.round(t.before[0]);
    const after = Math.round(t.after[0]);
    const changed = Object.keys(t.now).length > 0;
    const rows = t.taken.map((g) => [leverName(g.id), `+${more(g.gain)}%`]);
    if (t.now.renderDistance) rows.push([`Widok: ${t.old.renderDistance} → ${t.now.renderDistance} chunków`, '']);
    const short = t.goal > 0 && t.after[0] < t.goal * 0.97;
    return h(
      'div.tune-result',
      h('div.tune-numbers', changed ? [h('span.was', fmt.fps(before)), icon('arrow-right')] : null, h('b', fmt.fps(after)), h('small', 'FPS'), changed && before > 0 ? HS.chip(`+${Math.round((100 * after) / before - 100)}%`, 'ok', 'arrow-up') : null),
      h('p.muted', t.worldName ? `Najwolniejsze chwile: ${fmt.fps(Math.round(t.before[1]))} → ${fmt.fps(Math.round(t.after[1]))} FPS. Obie liczby są zmierzone na tym komputerze, w świecie „${t.worldName}”.` : `Najwolniejsze chwile: ${fmt.fps(Math.round(t.before[1]))} → ${fmt.fps(Math.round(t.after[1]))} FPS. Obie liczby są zmierzone na tym komputerze.`),
      rows.length ? h('ul.tune-rows', rows.map(([what, gain]) => h('li', icon('check'), h('span.grow', what), gain ? h('b', gain) : null))) : null,
      h('p.hint', short ? `Do ${t.goal} FPS zabrakło: resztę trzyma procesor, a nie grafika. Zobacz „Mody FPS” – szczególnie dodatki Turbo.` : changed ? 'Reszta ustawień została, jak była – na tym komputerze nic nie dają.' : 'Nic nie trzeba było zmieniać – na tym komputerze te ustawienia niczego nie hamują.'),
    );
  }

  /** The window after the game has closed. */
  function done(i, res) {
    if (!res.ok) {
      const m = HS.modal({ title: 'Dostrajanie nie zostało ukończone', icon: 'warning', body: h('ul.tune-fail', res.reasons.map((r) => h('li', r))), foot: [h('button.btn.primary', { type: 'button', onclick: () => m.close() }, 'Rozumiem')] });
      return;
    }
    const t = res.tuning;
    const changed = Object.keys(t.now).length > 0;
    const back = h('button.btn.ghost', { type: 'button' }, icon('undo'), 'Cofnij zmiany');
    back.onclick = () => HS.busy(back, async () => (await undo(i)) && m.close());
    const m = HS.modal({
      title: changed ? 'Gotowe – gra dostrojona do tego komputera' : 'Gotowe – tu nie ma co poprawiać',
      icon: 'gauge',
      body: body(t),
      foot: changed ? [back, h('button.btn.primary', { type: 'button', onclick: () => m.close() }, icon('check'), 'Zostaw tak')] : [h('button.btn.primary', { type: 'button', onclick: () => m.close() }, 'Super')],
    });
  }

  async function undo(i) {
    const res = await attempt(() => api.benchmark.undoTuning(i.id), 'Wróciły ustawienia sprzed dostrajania.');
    if (res) HS.bus.emit('tuned', { instanceId: i.id });
    return Boolean(res);
  }

  HS.tuneUi = { ask, done, body, undo, leverName };
})();
