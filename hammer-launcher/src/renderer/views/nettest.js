'use strict';
/* „Test internetu”: the window that finds out what lags – the way from the computer through the router and the internet to the servers lights up while it is
   measured (src/main/nettest.js), then one sentence, what to do, and the numbers. The judging is in js/netjudge.js. */

(() => {
  const { api, h, clear, icon, attempt, state, fmt } = HS;
  const SECONDS = 15; // about as long as it takes: only for the bar

  const dec = (v) => (HS.locale().startsWith('en') ? String(v) : String(v).replace('.', ','));
  const ms = (v) => `${v < 10 ? dec(Math.round(v * 10) / 10) : Math.round(v)} ms`;
  const lost = (v) => `${Math.round(v * 100)}%`;
  const way = (x) => `${ms(x.ms)} · skoki ${ms(x.jitter)} · zgubione ${lost(x.loss)}`;
  const linkName = (l) => (l.hotspot ? 'Internet z telefonu' : l.kind === 'wifi' ? (l.band ? `Wi-Fi ${dec(l.band)} GHz` : 'Wi-Fi') : l.kind === 'cable' ? 'Kabel' : 'Sieć');

  function open() {
    const instance = state.instance;
    const nodes = {};
    const node = (id, ic, name) => (nodes[id] = h('div.nt-node', { dataset: { node: id } }, h('span.nt-dot', icon(ic)), h('b', name), h('small', '')));
    const wire = (id) => (nodes[id] = h('i.nt-wire', { dataset: { node: id } }, h('i')));
    const route = h('div.nt-route', node('computer', 'monitor', 'Komputer'), wire('w1'), node('router', 'router', 'Router'), wire('w2'), node('internet', 'globe', 'Internet'), wire('w3'), node('servers', 'server', 'Serwery'));
    const body = h('div.nt-body');
    const again = h('button.btn', { type: 'button', onclick: () => run() }, icon('refresh'), 'Sprawdź jeszcze raz');
    const copy = h('button.btn', { type: 'button', hidden: true, onclick: () => HS.copyText(copied, 'Skopiowano wynik testu.') }, icon('copy'), 'Kopiuj wynik');
    let copied = '';
    let mine = 0;
    const m = HS.modal({
      title: 'Test internetu',
      icon: 'wifi',
      wide: true,
      body: h('div.nt', route, body),
      foot: [h('span.hint.grow', 'Nic nie jest nigdzie wysyłane. Sprawdzam Twój router, 1.1.1.1 (Cloudflare), Modrinth, Mojang, hammerclient.com i serwery z Twojej listy.'), copy, again, h('button.btn.primary', { type: 'button', onclick: () => m.close() }, 'Gotowe')],
      onClose: () => ((mine += 1), off(), clearInterval(timer)),
    });
    m.box.classList.add('ms-modal', 'nt-modal');
    let timer = null;
    const paint = (id, cls, text = null) => {
      nodes[id].className = `${id[0] === 'w' ? 'nt-wire' : 'nt-node'} ${cls}`;
      if (text !== null && nodes[id].querySelector('small')) nodes[id].querySelector('small').textContent = text;
    };
    const G = window.HS_NETJUDGE.GRADE;
    const say = h('p');
    const off = api.on('nettest:step', ({ step, result } = {}) => {
      if (!busy) return;
      if (step === 'link') {
        paint('computer', 'ok', linkName(result));
        nodes.w1.classList.add('on');
        say.textContent = 'Sprawdzam drogę do routera i do internetu…';
      } else if (step === 'router') {
        paint('router', result ? G.router(result) : 'none', result ? ms(result.ms) : '–');
        nodes.w2.classList.add('on');
      } else if (step === 'internet') {
        paint('internet', G.internet(result), result.ok ? ms(result.ms) : 'brak');
        nodes.w3.classList.add('on');
        say.textContent = 'Sprawdzam szybkość pobierania…';
      } else if (step === 'servers') {
        const live = result.filter((s) => s.online);
        paint('servers', live.length ? 'ok' : 'none', live.length ? ms(Math.min(...live.map((s) => s.ms))) : '–');
      }
    });
    let busy = false;

    async function run() {
      const run = ++mine;
      busy = true;
      again.disabled = true;
      copy.hidden = true;
      for (const id of Object.keys(nodes)) paint(id, id[0] === 'w' ? '' : 'wait', '');
      say.textContent = 'Szukam routera…';
      const fill = h('i');
      const began = Date.now();
      clearInterval(timer);
      timer = setInterval(() => fill.style.setProperty('--w', `${Math.min(97, ((Date.now() - began) / 1000 / SECONDS) * 100)}%`), 200);
      clear(body, h('div.ms-head.nt-head.idle.busy', h('span.ms-lamp', icon('wifi')), h('div.grow', h('h3', 'Mierzę…'), say, h('div.progress', fill))), h('p.hint', 'Najlepiej zrób test wtedy, kiedy laguje. Gra może być włączona.'));
      const res = await attempt(() => api.netTest.start(instance?.id));
      clearInterval(timer);
      if (run !== mine) return;
      busy = false;
      again.disabled = false;
      if (!res) return void m.close();
      result(res);
    }

    function result(r) {
      const v = window.HS_NETJUDGE.judge(r);
      const g = v.grades;
      const servers = r.servers.map((s, i) => ({ ...s, g: g.servers[i] }));
      const guilty = { wifi: ['computer', 'w1'], phone: ['computer', 'w1'], router: ['router', 'w1'], computer: ['computer'], vpn: ['w2'], internet: ['internet', 'w2'], offline: ['internet', 'w2'], dns: ['internet'], busy: ['w2'], slow: ['internet'], server: ['servers', 'w3'], far: ['w3'] }[v.who] ?? [];
      paint('computer', g.computer, linkName(r.link));
      paint('router', r.router ? g.router : 'none', r.router ? ms(r.router.ms) : r.link.known ? 'milczy' : '–');
      paint('internet', g.internet, r.internet.ok ? ms(r.internet.ms) : 'brak');
      const live = servers.filter((s) => s.online);
      paint('servers', live.length ? (v.who === 'server' || v.who === 'far' ? v.kind : 'ok') : 'none', live.length ? ms(Math.min(...live.map((s) => s.ms))) : '–');
      for (const w of ['w1', 'w2', 'w3']) paint(w, `on ${r.internet.ok || w === 'w1' ? 'ok' : 'bad'}`);
      for (const id of guilty) paint(id, `${id[0] === 'w' ? 'on ' : ''}${v.kind}`);

      const rows = [];
      const row = (ic, name, value, grade, raw = false) => {
        rows.push([name, value, raw]);
        return h(`div.nt-row.${grade}`, h('span.nt-ic', icon(ic)), raw ? HS.raw(h('span.nt-name.ellipsis', name)) : h('span.nt-name', name), h('span.nt-value', value), h('i.nt-lamp', { title: { ok: 'Dobrze', warn: 'Średnio', bad: 'Źle', none: 'Nie wiadomo' }[grade] }));
      };
      const l = r.link;
      const table = h('div.nt-table',
        row(l.kind === 'wifi' ? 'wifi' : 'cable', 'Połączenie', [linkName(l), l.signal !== null && l.signal !== undefined ? `sygnał ${l.signal}%` : null, l.vpn ? 'przez VPN' : null].filter(Boolean).join(' · '), g.link === 'none' ? (l.vpn ? 'warn' : 'none') : g.link),
        row('router', 'Do routera', r.router ? way(r.router) : 'Router nie odpowiada na ping – tak bywa, to nic złego', g.router),
        row('globe', 'Do internetu', r.internet.ok ? way(r.internet) : 'Brak połączenia', g.internet),
        row('search', 'Szukanie adresów (DNS)', r.dns.ms === null ? 'Nie działa' : ms(r.dns.ms), g.dns),
        r.speed ? row('download', 'Pobieranie', `${dec(r.speed.mbps < 10 ? r.speed.mbps : Math.round(r.speed.mbps))} Mb/s${r.speed.loaded ? ` · internet w trakcie: ${ms(r.speed.loaded)}` : ''}`, g.speed) : null,
        row('cpu', 'Komputer', `Procesor ${r.computer.cpu === null ? '–' : lost(r.computer.cpu)} · wolna pamięć ${fmt.size(r.computer.freeMb * 1048576)}`, g.computer),
        servers.map((s) => row(s.own ? 'server' : 'star', s.name, s.online ? way(s) : 'Nie odpowiada', s.g, true)));
      copied = [`${HS.t('Test internetu')}: ${HS.t(v.title)}`, ...rows.map(([name, value, raw]) => `${raw ? name : HS.t(name)}: ${HS.t(value)}`)].join('\n');
      copy.hidden = false;
      clear(body,
        h(`div.ms-head.nt-head.${v.kind}`, h('span.ms-lamp', icon(v.kind === 'ok' ? 'check' : { wifi: 'wifi', phone: 'wifi', router: 'router', computer: 'cpu', server: 'server', far: 'server' }[v.who] ?? 'warning')), h('div.grow', h('h3', v.title), h('p', v.text))),
        h('div.nt-cols',
          h('div.nt-tips', h('div.ce-label', v.kind === 'ok' ? 'Dobra rada' : 'Co zrobić'), v.tips.map((t, i) => h('div.nt-tip', h('span', String(i + 1)), h('p', t)))),
          h('div', h('div.ce-label', 'Liczby'), table)));
    }
    run();
  }

  const button = (cls = '', words = 'Test internetu') => h(`button.btn${cls}`, { type: 'button', 'data-act': 'nettest', title: 'Sprawdza, co laguje: Wi-Fi, internet, serwer czy komputer', 'aria-label': 'Test internetu', onclick: () => open() }, icon('wifi'), words ? h('span.wide', words) : null);
  /** For Więcej FPS: lag with good FPS is not a matter of graphics. */
  const card = () => h('section.card.nt-card', h('div.card-head', icon('wifi'), h('h2.grow', 'Laguje mimo dobrych FPS?'), h('button.btn.primary', { type: 'button', 'data-act': 'nettest', onclick: () => open() }, icon('wifi'), 'Test internetu')), h('p.muted', 'Cofa Cię, bloki wracają, a licznik FPS pokazuje dużo? To nie grafika. Test w 15 sekund powie, czy laguje Wi-Fi, internet, serwer czy komputer.'));

  HS.netTestUi = { open, button, card };
})();
