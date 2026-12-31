'use strict';

/* Test FPS: real frames before and after, and what holds the game back. */
HB.pages.fps = (root, input) => {
  const { el, state, call, clear, bus, when } = HB;
  const LIMIT = { gpu: ['Ogranicza Cię karta graficzna', 'Karta pracuje na pełnych obrotach. Pomogą niższe cienie i efekty albo DLSS / FSR. Szybszy procesor nic tu nie da.'], cpu: ['Ogranicza Cię procesor', 'Karta czeka na procesor. Pomoże XMP / EXPO, zamknięcie programów w tle i mniejszy zasięg widzenia. Niższa rozdzielczość nic nie da.'], both: ['Procesor i karta pracują po równo', 'Komputer jest dobrze dobrany do tej gry.'] };
  let label = 'before';
  const games = () => state.games.filter((g) => g.exes.length);
  const pick = el('select.field', { 'aria-label': 'Gra' });
  const out = el('div');
  const fill = () => {
    const keep = pick.value || input?.game || state.session?.id || state.settings.last;
    clear(pick, games().map((g) => el('option', { value: g.id }, g.name)));
    if (games().some((g) => g.id === keep)) pick.value = keep;
  };
  const kinds = el('div.tabs', { css: { margin: '0' } });
  const drawKinds = () => clear(kinds, [['before', 'Przed zmianami'], ['after', 'Po zmianach']].map(([id, n]) => el(`button${id === label ? '.on' : ''}`, { onclick: () => ((label = id), drawKinds()) }, n)));
  const go = HB.button('.hot', 'Zmierz 30 sekund', async () => {
    if (!pick.value) throw new Error('Najpierw dodaj grę.');
    if (!(await HB.ask('Zaraz zmierzymy prawdziwe klatki', 'Uruchom grę i wejdź na mapę. Po „Start” Windows zapyta o zgodę, a Ty masz 10 sekund na powrót do gry. Graj normalnie przez pół minuty.', 'Start'))) return;
    state.fps = await call('measure', { id: pick.value, label });
    HB.sound('done');
    if (label === 'before') label = 'after';
    drawKinds();
    draw();
  });
  root.append(el('header.head', el('div', el('h1', 'Test FPS'), el('p', 'Zmierz to samo miejsce w grze przed zmianami i po nich. Wtedy widać, ile naprawdę zyskałeś.'))),
    el('section.panel', el('div.fpsgo', el('label', 'Gra', pick), kinds, go), el('p', { css: { 'margin-top': '12px', color: 'var(--dim)', 'font-size': '13px' } }, 'Liczy PresentMon od Intela, ten sam, którego używają recenzenci. Czyta raporty Windowsa i nie dotyka gry.')), out);

  function line(canvas, t) {
    requestAnimationFrame(() => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w) return;
      const r = Math.min(devicePixelRatio || 1, 2);
      canvas.width = w * r;
      canvas.height = h * r;
      const c = canvas.getContext('2d');
      c.scale(r, r);
      const top = Math.max(...t.graph) * 1.1;
      c.beginPath();
      t.graph.forEach((v, i) => c.lineTo((w * i) / (t.graph.length - 1), h - 3 - ((h - 6) * v) / top));
      c.strokeStyle = '#ffab4c';
      c.lineWidth = 1.8;
      c.stroke();
    });
  }
  function draw() {
    const list = state.fps ?? [];
    if (!list.length) return void clear(out, el('div.empty', { css: { 'margin-top': '40px' } }, el('b', 'Jeszcze nic nie zmierzyliśmy'), 'Pierwszy pomiar najlepiej zrobić przed włączeniem BOOST.'));
    const id = list[0].game;
    const a = list.find((t) => t.game === id && t.label === 'before');
    const b = list.find((t) => t.game === id && t.label === 'after' && (!a || t.at > a.at));
    const newest = list[0];
    const plus = a && b ? Math.round(((b.avg - a.avg) / a.avg) * 100) : null;
    const lim = LIMIT[newest.limit];
    clear(out, a && b && el('section.panel', { css: { 'margin-top': '16px' } }, el('h2', newest.name), el('div.vs', el('div', el('div.big', String(a.avg), el('small', 'FPS')), el('p', `Przed. Najgorsze chwile: ${a.low1} FPS`)), el(`div.plus${plus < 0 ? '.down' : ''}`, `${plus > 0 ? '+' : ''}${plus}%`), el('div', el('div.big', String(b.avg), el('small', 'FPS')), el('p', `Po. Najgorsze chwile: ${b.low1} FPS`))), Math.abs(plus) < 4 && el('div.verdict', el('p', 'Różnica do 3% to zwykły rozrzut między meczami. Ten komputer był już dobrze ustawiony.'))),
      lim && el(`div.verdict`, { css: { margin: '16px 0' } }, el('b', lim[0]), el('p', lim[1])),
      el('section.tests', { css: { 'margin-top': '16px' } }, list.map((t) => {
        const c = el('canvas');
        line(c, t);
        return el('article.panel.test', el('div', el('b', t.name), el('small', `${t.label === 'before' ? 'Przed' : t.label === 'after' ? 'Po' : ''} · ${when(t.at)}`)), el('div', el('span.n', String(t.avg)), el('small', 'średnio')), el('div', el('span.n', String(t.low1)), el('small', 'najgorszy 1%')), el('div', el('span.n', String(t.stutters)), el('small', 'przycięcia')), c, el('button.x', { 'aria-label': 'Usuń pomiar', onclick: async () => {
          state.fps = await call('fpsRemove', { id: t.id });
          draw();
        } }, '×'));
      })));
  }
  fill();
  drawKinds();
  draw();
  const off = [bus.on('games', fill)];
  return () => off.forEach((f) => f());
};
