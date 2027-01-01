'use strict';

/* Ping: one server live, second by second, and three tests that say where a lag comes from. */
HB.pages.ping = (root, input) => {
  const { el, state, call, clear, bus, num, icon } = HB;
  const LEN = 90;
  let times = [];
  let target = null;
  const all = () => {
    const mine = state.games.filter((g) => g.servers.length).map((g) => ({ id: g.id, name: g.name, servers: g.servers }));
    return mine.length ? mine : state.catalog.games.filter((g) => ['fortnite', 'cs2', 'valorant', 'lol', 'apex'].includes(g.id));
  };
  const list = all();
  const g0 = list.find((g) => g.id === (input?.game ?? state.settings.last)) ?? list[0];
  target = g0 ? { game: g0.id, server: g0.servers.find((s) => s.id === input?.server)?.id ?? g0.servers[0].id } : null;

  const ms = el('div.ms', '–');
  const jitter = el('dd', '–');
  const loss = el('dd', '–');
  const worst = el('dd', '–');
  const graph = el('canvas', { role: 'img', 'aria-label': 'Wykres pingu' });
  const pick = el('select.field', { 'aria-label': 'Serwer' }, list.map((g) => el('optgroup', { label: g.name }, g.servers.map((s) => el('option', { value: `${g.id}|${s.id}` }, `${g.name} – ${s.name}`)))));
  if (target) pick.value = `${target.game}|${target.server}`;
  pick.addEventListener('change', () => {
    const [game, server] = pick.value.split('|');
    target = { game, server };
    begin();
  });
  const live = el('section.panel.live', el('div.now', pick, ms, el('dl.nums', el('div', el('dt', 'Skoki'), jitter), el('div', el('dt', 'Zgubione'), loss), el('div', el('dt', 'Najgorszy'), worst))), graph);

  /* where is the lag */
  const STOPS = [['home', 'Ty', null], ['wifi', 'Router', 'router'], ['route', 'Dostawca', 'provider'], ['globe', 'Internet', 'internet'], ['server', 'Serwer gry', 'server']];
  const path = el('ul.waypath');
  const verdict = el('div');
  const seen = {};
  function drawPath(running = false) {
    clear(path, STOPS.map(([ic, name, id]) => {
      const r = seen[id];
      const bad = r && (r.loss >= 7 || r.jitter > 8 || r.spikes >= 3);
      return el(`li${id === null ? '' : r === undefined ? (running ? '.run' : '') : r === null ? '' : bad ? '.bad' : '.ok'}`, el('span.at.soft', icon(ic)), name, el('b', id === null ? '' : r === undefined ? (running ? '…' : '') : r === null ? 'milczy' : `${num(r.ms)} ms`), r && (r.loss > 0 || r.jitter > 3) && el('small', r.loss > 0 ? `zgubione ${r.loss}%` : `skoki ${num(r.jitter)} ms`));
    }));
  }
  drawPath();
  const where = el('section.panel.full', el('div.phead', icon('route'), el('div', el('h2', 'Gdzie jest lag?'), el('p', 'Przez 30 sekund pytamy naraz router, dostawcę, internet i serwer wybrany wyżej.')), el('div.right', HB.button('', 'Sprawdź', async () => {
    for (const k of Object.keys(seen)) delete seen[k];
    clear(verdict);
    drawPath(true);
    const r = await call('where', { target });
    drawPath();
    const v = r.verdict;
    clear(verdict, el(`div.verdict.${v.level === 'ok' ? 'ok' : v.level === 'bad' ? 'bad' : 'far'}`, el('b', v.title), el('p', v.text)));
  }))), path, verdict);

  /* the line full */
  const full = el('div');
  const GRADE = { 'A+': 'Idealnie. Pobieranie nie psuje Ci pingu.', A: 'Bardzo dobrze. Ledwo to poczujesz.', B: 'W porządku, ale przy dużym pobieraniu ping lekko rośnie.', C: 'Gdy ktoś w domu coś pobiera albo ogląda, poczujesz to w meczu.', D: 'Jeden film w domu potrafi zepsuć Ci mecz.', F: 'Każde pobieranie kładzie grę.' };
  const loadTest = el('section.panel', el('div.phead', icon('fps'), el('div', el('h2', 'Ping, gdy ktoś pobiera'), el('p', 'Na 10 sekund zapychamy łącze i patrzymy, co się stanie z pingiem. Przy szybkim łączu pobierze to nawet 1 GB.')), el('div.right', HB.button('', 'Sprawdź', async () => {
    const line = el('p', 'Najpierw spokojne łącze…');
    clear(full, line);
    const off = bus.on('load', (s) => (line.textContent = s.phase === 'calm' ? `Spokojne łącze: ${num(s.ms)} ms` : `Pełne łącze: ${num(s.ms)} ms${s.mbps ? ` · ${num(s.mbps)} Mb/s` : ''}`));
    try {
      const r = await call('load');
      const poor = ['C', 'D', 'F'].includes(r.grade);
      clear(full, el('div.grade', el('b', r.grade), el('div', el('p', GRADE[r.grade]), el('p', `Spokojnie ${num(r.calm.ms)} ms, przy pobieraniu ${num(r.full.ms)} ms. Szybkość ${num(r.mbps)} Mb/s.`))), poor && el('div.verdict', el('b', 'Co z tym zrobić'), el('p', 'W ustawieniach routera poszukaj „QoS”, „Smart Queue” albo „Bufferbloat” i włącz. Jeśli tego nie ma, ustaw w Steamie i Epicu limit pobierania na 80% swojej szybkości.')));
    } catch (err) {
      clear(full);
      throw err;
    } finally {
      off();
    }
  }))), full);

  /* names */
  const dns = el('ul.dns');
  const names = el('section.panel', el('div.phead', icon('globe'), el('div', el('h2', 'DNS'), el('p', 'Nie zmienia pingu w meczu, ale szybciej otwiera strony, sklepy i lobby.')), el('div.right', HB.button('', 'Porównaj', async () => {
    clear(dns, el('li', 'Pytam każdy o te same strony…'));
    showDns(await call('dnsTest'));
  }))), dns);
  let last = null;
  function showDns(r) {
    last = r;
    const now = state.facts?.nic?.dns?.[0];
    clear(dns, r.map((d, i) => {
      const mine = d.servers.includes(now);
      return el('li', el('div', el('b', d.name), el('small', d.note)), el('span.num', d.ms === null ? 'brak' : `${num(d.ms)} ms`), mine ? el('span.tag.good', 'Używasz') : d.id === 'current' ? el('span') : HB.button(i === 0 ? '.sm' : '.sm.quiet', 'Ustaw', async () => {
        state.facts = (await call('dnsSet', { id: d.id })).facts;
        HB.toast(`DNS: ${d.name}`, 'Poprzednie ustawienie zapisaliśmy. Przywrócisz je tutaj albo w „Cofnij”.', 'good');
        showDns(last);
      }));
    }), state.facts?.nic?.dnsOurs && el('li', el('div', el('small', 'Wróć do tego, co było, zanim zmieniliśmy DNS.')), el('span'), HB.button('.sm.quiet', 'Przywróć', async () => {
      const r = await call('dnsSet', { id: null });
      state.facts = r.facts;
      if (r.theirs) HB.toast('Zostawiliśmy nowszy DNS', 'Ktoś zmienił go po nas.');
      else HB.toast('Poprzedni DNS wrócił', '', 'good');
      showDns(last);
    })));
  }

  root.append(HB.head('ping', 'Ping', 'Odległości od serwera nie skrócimy. Za to pokażemy, co psuje ping po drodze, i naprawimy to, co leży po Twojej stronie.', el('button.btn', { onclick: () => HB.go('tweaks', { cat: 'net' }) }, icon('tweaks'), 'Tweaki internetu')), live, el('div.tools', where, loadTest, names));

  function draw() {
    const w = graph.clientWidth;
    const h = graph.clientHeight;
    const r = Math.min(devicePixelRatio || 1, 2);
    if (!w) return;
    if (graph.width !== Math.round(w * r)) {
      graph.width = Math.round(w * r);
      graph.height = Math.round(h * r);
    }
    const c = graph.getContext('2d');
    c.setTransform(r, 0, 0, r, 0, 0);
    c.clearRect(0, 0, w, h);
    const got = times.filter((t) => t !== null);
    const top = Math.max(60, Math.ceil((Math.max(0, ...got) * 1.25) / 20) * 20);
    const X = (i) => 44 + ((w - 58) * i) / (LEN - 1);
    const Y = (v) => h - 18 - ((h - 34) * Math.min(v, top)) / top;
    c.font = '600 11px Montserrat';
    c.textAlign = 'right';
    for (let i = 0; i <= 4; i += 1) {
      const v = (top / 4) * i;
      c.fillStyle = 'rgba(255,228,190,.6)';
      c.fillText(String(Math.round(v)), 34, Y(v) + 4);
      c.fillStyle = 'rgba(255,228,190,.12)';
      c.fillRect(44, Y(v), w - 58, 1);
    }
    const off = LEN - times.length;
    c.lineJoin = 'round';
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ff7a7a');
    g.addColorStop(0.5, '#ffb45c');
    g.addColorStop(1, '#5ee08d');
    // each stretch without a lost one is a shape of its own
    const runs = [];
    times.forEach((t, i) => (t === null ? runs.push([]) : (runs.length ? runs : (runs.push([]), runs)).at(-1).push([X(i + off), Y(t)])));
    for (const r of runs.filter((x) => x.length > 1)) {
      const line = () => {
        c.beginPath();
        r.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      };
      line();
      c.lineTo(r.at(-1)[0], h - 18);
      c.lineTo(r[0][0], h - 18);
      c.closePath();
      c.globalAlpha = 0.2;
      c.fillStyle = g;
      c.fill();
      c.globalAlpha = 1;
      line();
      c.strokeStyle = g;
      c.lineWidth = 2.6;
      c.shadowColor = 'rgba(255,130,40,.7)';
      c.shadowBlur = 12;
      c.stroke();
      c.shadowBlur = 0;
    }
    times.forEach((t, i) => {
      if (t !== null) return;
      c.fillStyle = 'rgba(255,90,60,.55)';
      c.fillRect(X(i + off) - 2, 16, 4, h - 34);
    });
  }
  function add(v) {
    times.push(v);
    if (times.length > LEN) times.shift();
    const got = times.filter((t) => t !== null);
    clear(ms, v === null ? 'brak' : num(v), v !== null && el('small', 'ms'));
    ms.className = `ms ${HB.pingClass(v)}`;
    const steps = got.slice(1).map((t, i) => Math.abs(t - got[i]));
    jitter.textContent = steps.length ? `${num(steps.reduce((a, b) => a + b, 0) / steps.length, 1)} ms` : '–';
    loss.textContent = `${Math.round(((times.length - got.length) / times.length) * 100)}%`;
    worst.textContent = got.length ? `${num(Math.max(...got))} ms` : '–';
    draw();
  }
  async function begin() {
    times = [];
    clear(ms, '…');
    ms.className = 'ms';
    draw();
    if (!target) return;
    try {
      await call('watch', { target });
    } catch (err) {
      clear(ms, 'brak');
      HB.oops(err);
    }
  }
  const watchSize = new ResizeObserver(draw);
  watchSize.observe(graph);
  const offs = [bus.on('ping', add), bus.on('where', ({ id, r }) => id !== 'way' && ((seen[id] = r), drawPath(true)))];
  begin();
  return () => {
    offs.forEach((f) => f());
    watchSize.disconnect();
    call('unwatch');
  };
};
