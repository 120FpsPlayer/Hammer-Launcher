'use strict';

/**
 * „Test internetu” – the judge: from what was measured (src/main/nettest.js) to one sentence a twelve-year-old understands, two or three things to do,
 * and a colour for every row. Only arithmetic and words; the tests go through every situation.
 *
 *   judge(result) → { kind: 'ok' | 'warn' | 'bad', who, title, text, tips: [text], grades: { link, router, internet, dns, speed, computer, servers: [] }, server? }
 */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.HS_NETJUDGE = make();
})(typeof self === 'undefined' ? this : self, () => {
  const worst = (...g) => (g.includes('bad') ? 'bad' : g.includes('warn') ? 'warn' : g.includes('ok') ? 'ok' : 'none');
  const by = (v, warn, bad) => (v === null || v === undefined ? 'none' : v >= bad ? 'bad' : v >= warn ? 'warn' : 'ok');

  const GRADE = {
    link: (l) => (l.kind === 'cable' ? 'ok' : l.kind !== 'wifi' || l.signal === null || l.signal === undefined ? 'none' : l.signal < 40 ? 'bad' : l.signal < 60 ? 'warn' : 'ok'),
    // one lost answer of ten can happen; to one's own router nothing else may
    router: (r) => (r ? worst(by(r.ms, 15, 50), by(r.jitter, 8, 25), by(r.loss, 0.05, 0.15)) : 'none'),
    internet: (i) => (!i.ok ? 'bad' : worst(by(i.ms, 80, 160), by(i.jitter, 15, 40), by(i.loss, 0.05, 0.15))),
    dns: (d) => (d.ms === null ? 'bad' : worst(by(d.ms, 150, 500), by(d.failed, 1, 2))),
    speed: (s) => (s ? (s.mbps < 3 ? 'bad' : s.mbps < 10 ? 'warn' : 'ok') : 'none'),
    server: (s) => (s.online ? worst(by(s.ms, 120, 250), by(s.jitter, 25, 60), by(s.loss, 0.05, 0.35)) : 'none'),
    computer: (c) => worst(by(c.cpu, 0.8, 0.93), c.freeMb < 600 ? 'bad' : c.freeMb < 1200 ? 'warn' : 'ok'),
  };

  const TIPS = {
    closer: 'Podejdź bliżej routera albo odsłoń go – ściany, szafki i telewizor zabierają sygnał.',
    cable: 'Jeśli możesz, podłącz komputer kablem. To najpewniejszy sposób na lagi.',
    band5: 'Przełącz się na sieć 5 GHz – zwykle ma w nazwie „5G”. Mniej się zatyka niż 2,4 GHz.',
    router: 'Wyłącz router z prądu na pół minuty i włącz go z powrotem.',
    wire: 'Sprawdź kabel: wyjmij go i włóż jeszcze raz z obu stron, a najlepiej spróbuj innego.',
    others: 'Zobacz, czy ktoś w domu nie pobiera gier albo nie ogląda filmów – poproś o chwilę przerwy.',
    provider: 'Jeśli tak jest co wieczór, zadzwoń do operatora internetu i powiedz, że masz straty pakietów.',
    vpn: 'Wyłącz VPN na czas gry.',
    phone: 'Internet z telefonu zawsze trochę skacze. Połóż telefon przy oknie, blisko komputera, i podłącz go do ładowarki.',
    close: 'Zamknij przeglądarkę, inne gry i programy, które coś nagrywają.',
    weak: 'Włącz „Słaby komp / laptop” w zakładce Więcej FPS.',
    ram: 'Zamknij karty w przeglądarce – brakuje pamięci RAM.',
    server: 'Nic nie musisz zmieniać u siebie. Wejdź później albo wybierz inny serwer.',
    near: 'Wybierz serwer bliżej Polski – najlepiej z Polski albo z Niemiec.',
    pvp: 'Na survivalu prawie tego nie czuć – najgorzej jest w PvP.',
    dns: 'Ustaw w Windowsie DNS 1.1.1.1 – wtedy serwery i strony szybciej się znajdą.',
    plug: 'Sprawdź, czy inne urządzenia w domu mają internet.',
    wifiOn: 'Sprawdź, czy Wi-Fi jest włączone i czy kabel jest w gnieździe.',
    fpsNote: 'Jeśli gra i tak przycina, to pewnie FPS, a nie internet – zajrzyj do Więcej FPS.',
    again: 'Gdy znów zacznie lagować, zrób test jeszcze raz – wtedy, kiedy laguje.',
  };

  function judge(r) {
    const g = { link: GRADE.link(r.link), router: GRADE.router(r.router), internet: GRADE.internet(r.internet), dns: GRADE.dns(r.dns), speed: GRADE.speed(r.speed), computer: GRADE.computer(r.computer), servers: r.servers.map(GRADE.server) };
    const say = (kind, who, title, text, tips, more = {}) => ({ kind, who, title, text, tips: [...new Set(tips.filter(Boolean))].slice(0, 3).map((t) => TIPS[t]), grades: g, ...more });
    const { link } = r;
    const wifi = link.kind === 'wifi';
    const weakSignal = wifi && link.signal !== null && link.signal !== undefined && link.signal < 60;
    const wifiTips = [weakSignal && 'closer', 'cable', link.band === '2.4' && 'band5', !weakSignal && 'closer', 'router'];

    // 1. no internet at all – whatever else was measured
    if (!r.internet.ok) {
      if (r.router) return say('bad', 'offline', 'Nie masz internetu', 'Router odpowiada, ale za nim nic nie ma. To router albo operator, nie Twój komputer.', ['router', 'plug', 'provider']);
      return say('bad', 'offline', 'Nie masz internetu', 'Komputer nie może się z niczym połączyć.', ['wifiOn', 'router', 'plug']);
    }
    // 2. the first step is the worst place to be bad: everything behind it lags with it
    if (g.router === 'bad' || (g.router === 'warn' && g.internet !== 'ok')) {
      const kind = g.router;
      if (link.hotspot) return say(kind, 'phone', 'Laguje internet z telefonu', 'Połączenie z telefonem raz jest szybkie, a raz wolne.', ['phone', wifi && 'closer', 'others']);
      if (wifi) return say(kind, 'wifi', 'Laguje Twoje Wi-Fi', weakSignal ? 'Sygnał jest słaby i już po drodze do routera coś ginie. Internet i komputer nie są winne.' : 'Już po drodze do routera coś ginie albo się spóźnia. Internet i komputer nie są winne.', wifiTips);
      return say(kind, 'router', 'Laguje połączenie z routerem', 'To router albo kabel do niego – nie serwer i nie komputer.', [link.kind === 'cable' && 'wire', 'router', 'others']);
    }
    // 3. a computer out of breath makes every other number worse, too
    if (g.computer === 'bad') {
      const ram = r.computer.freeMb < 600;
      return say('bad', 'computer', 'To komputer nie wyrabia', g.internet === 'ok' ? `Internet działa dobrze. ${ram ? 'Kończy się pamięć RAM.' : 'Procesor pracuje na pełnych obrotach.'}` : ram ? 'Kończy się pamięć RAM, więc wszystko się spóźnia – także internet.' : 'Procesor pracuje na pełnych obrotach, więc wszystko się spóźnia – także internet.', [ram ? 'ram' : 'close', 'weak', ram && 'close']);
    }
    // 4. behind the router
    if (g.internet !== 'ok') {
      const kind = g.internet;
      if (link.vpn) return say(kind, 'vpn', 'Grasz przez VPN – to on spowalnia', 'Wszystko, co robisz w grze, leci najpierw przez inny kraj.', ['vpn', 'again']);
      if (link.hotspot) return say(kind, 'phone', 'Laguje internet z telefonu', 'Sieć komórkowa raz jest szybka, a raz wolna.', ['phone', 'others']);
      // a router that does not answer a ping: then the Wi-Fi is judged by its signal
      if (!r.router && weakSignal) return say(kind, 'wifi', 'Najpewniej laguje Twoje Wi-Fi', 'Sygnał jest słaby, a odpowiedzi z internetu się spóźniają.', wifiTips);
      const steady = r.internet.jitter < 15 && r.internet.loss < 0.05;
      if (steady) return say(kind, 'internet', 'Masz daleko do internetu', 'Połączenie jest równe, tylko wolno odpowiada. Tak bywa z internetem radiowym i satelitarnym.', ['others', 'near', 'provider']);
      return say(kind, 'internet', 'Laguje internet od operatora', r.router ? `${wifi ? 'Wi-Fi' : 'Router'} i komputer są w porządku – dane giną dopiero dalej.` : 'Dane giną albo się spóźniają po drodze.', ['others', 'router', 'provider', !r.router && wifi && 'cable']);
    }
    // 5. all of one's own is well: the servers
    const bad = r.servers.map((s, i) => ({ s, g: g.servers[i] })).filter((x) => x.s.own && (x.g === 'bad' || x.g === 'warn')).sort((a, b) => (a.g === 'bad' ? 0 : 1) - (b.g === 'bad' ? 0 : 1) || b.s.ms - a.s.ms);
    if (bad.length) {
      const { s, g: how } = bad[0];
      const far = s.jitter < 25 && s.loss < 0.05;
      return say(how, far ? 'far' : 'server', far ? `Serwer „${s.name}” jest daleko` : `Laguje serwer „${s.name}”`, far ? `Internet działa dobrze, ale każdy Twój ruch leci do niego ${Math.round(s.ms)} ms.` : 'Internet działa dobrze. To serwer odpowiada raz szybko, a raz wolno.', far ? [link.vpn && 'vpn', 'near', 'pvp'] : ['server', 'again'], { server: s.name });
    }
    if (g.dns === 'bad') return say('warn', 'dns', 'Internet jest szybki, ale wolno szuka adresów', 'W samej grze tego nie czuć – za to długo łączy się z serwerem i długo otwierają się strony.', ['dns', 'router']);
    const full = r.speed?.loaded ? r.speed.loaded - r.internet.ms : 0;
    if (full > 120) return say('warn', 'busy', 'Lagi wracają, gdy ktoś coś pobiera', 'Sam internet jest w porządku, ale przy pobieraniu wszystko czeka w kolejce.', ['others', 'cable', 'router']);
    if (g.speed === 'bad') return say('warn', 'slow', 'Internet jest wolny, ale do gry wystarczy', 'Serwery odpowiadają szybko. Pobieranie gier i modów potrwa długo.', ['others', wifi && 'cable']);
    if (g.router === 'warn' || g.link === 'bad') return wifi ? say('warn', 'wifi', 'Teraz jest dobrze, ale Wi-Fi jest słabe', 'Gra działa, jednak sygnał jest na granicy – lagi mogą wracać.', wifiTips) : say('warn', 'router', 'Prawie dobrze – router czasem się spóźnia', 'W grze możesz tego nawet nie zauważyć.', ['router', 'others']);
    if (g.computer === 'warn') return say('warn', 'computer', 'Internet działa dobrze, komputer ledwo nadąża', 'Gdy uruchomisz grę, może zacząć przycinać.', ['close', 'weak']);
    return say('ok', 'none', 'Wszystko gra', wifi ? 'Wi-Fi, internet i komputer są w porządku.' : 'Router, internet i komputer są w porządku.', ['fpsNote', 'again']);
  }

  return { judge, GRADE, TIPS };
});
