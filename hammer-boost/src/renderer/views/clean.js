'use strict';

/* Porządki: what starts with Windows, what runs now, and files nobody needs. */
HB.pages.clean = (root, input) => {
  const { el, state, call, clear, size, num, count } = HB;
  let tab = input?.tab ?? 'startup';
  const TABS = [['startup', 'Start z Windowsem'], ['programs', 'Działa teraz'], ['files', 'Zbędne pliki']];
  const tabs = el('div.tabs', { role: 'tablist' });
  const body = el('section.panel');
  root.append(el('header.head', el('div', el('h1', 'Porządki'), el('p', 'Mniej programów w tle to więcej procesora i pamięci dla gry.'))), tabs, body);
  let turn = 0;
  let alive = () => true; // is the tab that drew this still the open one?
  const load = (what, job) => {
    const mine = ++turn;
    alive = () => mine === turn;
    clear(body, el('div.empty', el('b', what)));
    job().then((r) => mine === turn && r(), (err) => mine === turn && clear(body, el('div.empty', el('b', 'Nie udało się tego odczytać'), err.message)));
  };
  const ADVICE = { off: ['span.tag.warn', 'Możesz wyłączyć'], keep: ['span.tag', 'Zostaw'] };

  const views = {
    startup: () => load('Sprawdzam, co startuje z Windowsem…', async () => {
      const here = alive;
      let list = await call('startupList');
      const draw = () => {
        if (!here()) return;
        const on = list.filter((x) => x.on).length;
        clear(body, el('h2', `${count(on, 'program startuje', 'programy startują', 'programów startuje')} razem z Windowsem`), el('p', 'Wyłączony program dalej działa. Po prostu otworzysz go sam, kiedy będzie potrzebny.'), el('div.things', { css: { 'margin-top': '14px' } }, list.map((x) => el(`div.thing${x.on ? '' : '.dim'}`, el('span'), el('div', el('b', x.name.replace(/\.(lnk|exe)$/i, '')), el('p', x.note || x.exe)), x.on && ADVICE[x.advice] ? el(ADVICE[x.advice][0], ADVICE[x.advice][1]) : el('span'), HB.toggle(x.on, x.name, async (want) => {
          list = await call('startupSet', { id: x.id, on: want });
          setTimeout(draw, 260);
          return list.find((y) => y.id === x.id)?.on;
        })))), !list.length && el('div.empty', el('b', 'Pusto'), 'Nic nie startuje razem z Windowsem.'));
      };
      return draw;
    }),
    programs: () => load('Liczę pamięć i procesor…', async () => {
      const here = alive;
      let list = await call('programs');
      const draw = () => {
        if (!here()) return;
        const auto = new Set(state.settings.closeApps);
        clear(body, el('h2', 'Co działa w tle'), el('p', 'Zaznacz to, co Boost ma grzecznie zamykać, gdy zaczynasz grać. Niczego nie zamykamy na siłę.'), el('div.things', { css: { 'margin-top': '14px' } }, list.map((x) => {
          const t = el('button.tick', { role: 'checkbox', 'aria-checked': String(auto.has(x.id)), 'aria-label': `Zamykaj ${x.name} przed grą` });
          t.addEventListener('click', async () => {
            auto.has(x.id) ? auto.delete(x.id) : auto.add(x.id);
            t.setAttribute('aria-checked', String(auto.has(x.id)));
            HB.sound('tick');
            state.settings = await call('closeApps', { list: [...auto] });
          });
          return el('div.thing', t, el('div', el('b', x.name), x.note && el('p', x.note)), el('div.num', size(x.mb * 1048576), el('small', x.cpu >= 0.5 ? `procesor ${num(x.cpu, 1)}%` : 'procesor 0%')), HB.button('.sm.quiet', 'Zamknij', async () => {
            const before = list.length;
            list = await call('closeProgram', { id: x.id });
            draw();
            if (list.length >= before && list.some((y) => y.id === x.id)) HB.toast(`${x.name} dalej działa`, 'Program nie chciał się zamknąć. Zamknij go z ikony przy zegarze.');
          }));
        })), !list.length && el('div.empty', el('b', 'Czysto'), 'Nic dużego nie działa w tle.'), el('div.row', el('div'), HB.button('.quiet.sm', 'Odśwież', async () => {
          list = await call('programs');
          draw();
        })));
      };
      return draw;
    }),
    files: () => load('Liczę zbędne pliki…', async () => {
      const here = alive;
      let list = await call('cleanScan');
      const chosen = new Set(list.filter((p) => p.base && p.bytes).map((p) => p.id));
      const draw = () => {
        if (!here()) return;
        const sum = list.filter((p) => chosen.has(p.id)).reduce((n, p) => n + p.bytes, 0);
        clear(body, el('h2', 'Zbędne pliki'), el('p', 'Zajęte pliki zostają. Zdjęć, zapisów gier i pobranych rzeczy nie dotykamy.'), el('div.things', { css: { 'margin-top': '14px' } }, list.map((p) => {
          const t = el('button.tick', { role: 'checkbox', 'aria-checked': String(chosen.has(p.id)), 'aria-label': p.name });
          t.addEventListener('click', () => {
            chosen.has(p.id) ? chosen.delete(p.id) : chosen.add(p.id);
            HB.sound('tick');
            draw();
          });
          return el('div.thing', t, el('div', el('b', p.name), el('p', p.what)), el('div.num', size(p.bytes), el('small', count(p.count, 'plik', 'pliki', 'plików'))), el('span'));
        })), el('div.row', el('div'), (() => {
          const b = HB.button('.hot', sum ? `Usuń ${size(sum)}` : 'Nie ma czego usuwać', async () => {
            if (!(await HB.ask(`Usunąć ${size(sum)}?`, 'Tych plików nie da się przywrócić, ale nikomu nie są potrzebne.', 'Usuń'))) return;
            const r = await call('cleanRun', { ids: [...chosen] });
            list = r.places;
            draw();
            HB.toast(`Zwolniono ${size(r.bytes)}`, r.held ? `${count(r.held, 'plik był', 'pliki były', 'plików było')} w użyciu i został${r.held === 1 ? '' : 'o'}.` : '', 'good');
          });
          b.disabled = !sum;
          return b;
        })()));
      };
      return draw;
    }),
  };
  function show(t) {
    tab = t;
    clear(tabs, TABS.map(([id, name]) => el(`button${id === tab ? '.on' : ''}`, { role: 'tab', 'aria-selected': String(id === tab), onclick: () => show(id) }, name)));
    views[tab]();
  }
  show(tab);
  return () => (turn += 1);
};
