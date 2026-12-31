'use strict';
/* „Skaner modów” (src/main/modscan.js): the window with what is known about every mod of an instance, the question before a start with a dangerous
   file, and the word when a jar that appeared by itself is one nobody knows. Plain words: nothing here calls a file „safe”, and an unknown one is not
   called bad. */

(() => {
  const { api, h, clear, icon, attempt, state } = HS;

  const SIGNS = {
    fractureiser: 'Ma w sobie ślady wirusa „fractureiser”, który w 2023 roku rozchodził się w modach do Minecrafta.',
    hidden: 'Ukrywa w kodzie, co wczytuje i skąd – litera po literze, żeby nikt tego nie znalazł.',
    tokens: 'Zagląda tam, gdzie Discord i przeglądarka trzymają Twoje zalogowane konto.',
    session: 'Odczytuje Twoje logowanie do Minecrafta i ma adres, na który może je wysłać (webhook Discorda).',
    passwords: 'Szuka haseł i ciasteczek z przeglądarki albo portfela kryptowalut.',
    powershell: 'Pobiera programy z internetu po cichu, przez PowerShell.',
    autostart: 'Dopisuje się do programów, które startują razem z Windowsem.',
    program: 'W środku jest program albo skrypt dla Windowsa. Czasem to normalne – ale sprawdź, skąd masz ten plik.',
    webhook: 'Potrafi pisać na Discorda (webhook) – w modach na serwery to normalne.',
  };
  const VERDICT = {
    danger: ['Niebezpieczny', 'err', 'virus'],
    changed: ['Podmieniony albo z innego źródła', 'warn', 'warning'],
    unknown: ['Nieznany plik', 'unknown', 'question'],
    unchecked: ['Nie sprawdzono', 'unknown', 'cloud'],
    known: ['Sprawdzony (Modrinth)', 'ok', 'check-circle'],
    ours: ['Hammer Client', 'ok', 'check-circle'],
  };
  const why = (i) =>
    i.verdict === 'danger' ? null
      : i.verdict === 'changed' ? (i.like ? `Nazywa się jak „${i.like.title}” z Modrinth, ale takiego pliku tam nie wydano. Może być z CurseForge albo GitHuba – albo ktoś go zmienił.` : 'Podaje się za Hammer Client, ale to nie jest nasz plik. Launcher sam wkłada prawdziwy przy każdym starcie.')
        : i.verdict === 'unknown' ? 'Nie ma go na Modrinth. To nie znaczy, że jest zły – mody z CurseForge, od znajomego albo własne też tak wyglądają. Zostaw go, jeśli wiesz, skąd jest.'
          : i.verdict === 'unchecked' ? 'Bez internetu nie wiadomo, czy to znany mod. W środku nie widać nic podejrzanego.' : null;

  const mods = (n) => HS.fmt.count(n, 'mod', 'mody', 'modów');

  function open(instance = state.instance) {
    if (!instance) return;
    const body = h('div.ms');
    let run = 0;
    let all = false; // the checked ones are shown too
    const again = h('button.btn', { type: 'button', onclick: () => scan() }, icon('refresh'), 'Skanuj jeszcze raz');
    const m = HS.modal({
      title: 'Skaner modów',
      icon: 'file-check',
      wide: true,
      body,
      foot: [h('span.hint.grow', 'Porównuję „odciski” plików z Modrinth i szukam znanych śladów złodziei kont. Nic poza odciskiem nie opuszcza komputera. To nie antywirus – zupełnie nowego oszustwa nie pozna.'), again, h('button.btn.primary', { type: 'button', onclick: () => m.close() }, 'Gotowe')],
      onClose: () => (run += 1),
    });
    m.box.classList.add('ms-modal');

    const act = (btn, fn) => HS.busy(btn, async () => (await attempt(fn)) !== undefined && scan());
    function row(i) {
      const [name, kind, ic] = VERDICT[i.verdict];
      const off = i.enabled
        ? h(`button.btn.sm${i.verdict === 'danger' ? '.danger' : ''}`, { type: 'button', title: 'Plik zostaje w folderze, tylko gra go nie wczyta. Włączysz go z powrotem w Mody → Zainstalowane.', onclick: (e) => act(e.currentTarget, async () => (await api.modScan.off(instance.id, i.file), HS.toast('ok', `Wyłączono „${i.title}”. Plik nie został usunięty.`), true)) }, icon('power'), 'Wyłącz plik')
        : HS.chip('Wyłączony');
      const swap = i.verdict === 'changed' && i.like && i.enabled
        ? h('button.btn.sm.primary', { type: 'button', title: 'Pobiera prawdziwy plik i wyłącza ten', onclick: (e) => act(e.currentTarget, async () => {
            const res = await api.modScan.replace(instance.id, i.file);
            HS.toast('ok', `„${res.title}” jest teraz prosto z Modrinth. Poprzedni plik jest wyłączony.`, 7000);
            for (const w of res.warnings ?? []) HS.toast('warning', w, 8000);
            return true;
          }) }, icon('download'), 'Zamień na wersję z Modrinth')
        : null;
      const signs = i.signs.filter((x) => i.verdict === 'danger' ? x.level === 'danger' : i.verdict !== 'known' && i.verdict !== 'ours');
      const quiet = i.verdict === 'known' || i.verdict === 'ours';
      return h(`div.ms-row.${i.verdict}${i.enabled ? '' : '.off'}`, { dataset: { file: i.file } },
        h('span.ms-pic', i.icon && quiet ? h('img', { src: i.icon, alt: '', loading: 'lazy' }) : icon(ic)),
        h('div.grow',
          h('div.ms-title', HS.raw(h('b.ellipsis', i.title)), i.version ? HS.raw(h('small', i.version)) : null, quiet ? null : HS.chip(name, kind === 'unknown' ? '' : kind)),
          quiet ? null : HS.raw(h('small.ms-file', i.file)),
          signs.map((x) => h('p.ms-sign', icon(x.level === 'danger' ? 'x-circle' : 'info'), h('span', SIGNS[x.id] ?? x.id))),
          why(i) ? h('p', why(i)) : null,
          i.allowed && i.verdict === 'danger' ? h('p.hint', 'Grasz z nim mimo ostrzeżenia.') : null),
        quiet ? h('span.ms-ok', icon('check'), name) : h('div.ms-acts', swap, off));
    }

    function result(res) {
      const { counts, items } = res;
      const worry = items.filter((i) => i.verdict !== 'known' && i.verdict !== 'ours');
      const good = items.filter((i) => !worry.includes(i));
      const [kind, ic, title, text] = !items.length ? ['idle', 'puzzle', 'W tej instancji nie ma modów', 'Gdy jakieś dodasz, launcher sam je sprawdzi.']
        : counts.danger ? ['bad', 'virus', counts.danger === 1 ? 'Jeden plik wygląda na niebezpieczny' : `Niebezpieczne pliki: ${counts.danger}`, 'Wyłącz go i nie uruchamiaj z nim gry. Jeśli już z nim grałeś, zmień hasło do konta Microsoft i Discorda.']
          : counts.changed ? ['warn', 'warning', counts.changed === 1 ? 'Jeden mod nie zgadza się z Modrinth' : `Mody, które nie zgadzają się z Modrinth: ${counts.changed}`, counts.changed === 1 ? 'Najlepiej pobrać go jeszcze raz prosto z Modrinth.' : 'Najlepiej pobrać je jeszcze raz prosto z Modrinth.']
            : res.offline && counts.unchecked ? ['idle', 'cloud', 'Brak połączenia z Modrinth', 'W plikach nie widać nic podejrzanego, ale bez internetu nie wiadomo, czy to znane mody. Spróbuj jeszcze raz, gdy wróci.']
              : counts.unknown ? ['idle', 'question', counts.unknown === 1 ? 'Jednego pliku nikt nie zna' : `Pliki, których nikt nie zna: ${counts.unknown}`, 'Reszta to prawdziwe pliki z Modrinth. Nieznany plik nie musi być zły – ważne, żebyś wiedział, skąd go masz.']
                : ['ok', 'check', 'Wszystkie mody są znane', 'Każdy plik jest dokładnie taki, jaki wydano na Modrinth, i nie ma w nim znanych śladów wirusów.'];
      clear(body,
        h(`div.ms-head.${kind}`, h('span.ms-lamp', icon(ic)), h('div.grow', h('h3', title), h('p', text))),
        h('div.ms-list', worry.map(row)),
        good.length ? h('div.ms-good', h('button.ms-more', { type: 'button', 'aria-expanded': String(all), onclick: () => ((all = !all), result(res)) }, icon('check-circle'), h('b.grow', `Sprawdzone: ${mods(good.length)}`), h('span', all ? 'Ukryj' : 'Pokaż'), icon(all ? 'chevron-down' : 'chevron-right')), all ? h('div.ms-list', good.map(row)) : null) : null);
    }

    async function scan() {
      const mine = ++run;
      again.disabled = true;
      const bar = HS.taskBar('modscan');
      clear(body, h('div.ms-head.idle.busy', h('span.ms-lamp', icon('file-check')), h('div.grow', h('h3', 'Sprawdzam mody…'), HS.raw(h('p', instance.name)), bar.el)));
      const res = await attempt(() => api.modScan.scan(instance.id));
      bar.stop();
      if (mine !== run) return;
      again.disabled = false;
      if (!res) return void m.close();
      result(res);
    }
    scan();
  }

  /**
   * Before a start (js/app.js play): a dangerous file is asked about – true: the game may start. Everything else starts at once; a look that takes too long
   * or goes wrong never keeps the player from the game.
   */
  async function before(instanceId) {
    let wait;
    const risk = await Promise.race([api.modScan.before(instanceId).catch(() => []), new Promise((ok) => (wait = setTimeout(ok, 15_000, [])))]);
    clearTimeout(wait);
    if (!risk?.length) return true;
    return new Promise((resolve) => {
      let answer = false;
      const finish = (v) => ((answer = v), m.close());
      const each = async (name) => {
        for (const r of risk) await api.modScan[name](instanceId, r.file);
        return true;
      };
      const m = HS.modal({
        title: risk.length === 1 ? 'Ten mod wygląda na niebezpieczny' : 'Te mody wyglądają na niebezpieczne',
        icon: 'virus',
        body: h('div.ms.ms-ask',
          risk.map((r) => h('div.ms-row.danger', h('span.ms-pic', icon('virus')), h('div.grow', h('div.ms-title', HS.raw(h('b.ellipsis', r.title))), HS.raw(h('small.ms-file', r.file)), r.signs.map((x) => h('p.ms-sign', icon('x-circle'), h('span', SIGNS[x.id] ?? x.id)))))),
          h('p.muted', 'Takie pliki kradną konta. Wyłączenie niczego nie usuwa – plik zostaje w folderze, tylko gra go nie wczyta.')),
        foot: [
          h('button.btn.ghost', { type: 'button', 'data-act': 'anyway', onclick: (e) => HS.busy(e.currentTarget, async () => (await attempt(() => each('allow'))) && finish(true)) }, 'Graj mimo to'),
          h('span.grow'),
          h('button.btn', { type: 'button', 'data-act': 'stay', onclick: () => finish(false) }, 'Nie uruchamiaj'),
          h('button.btn.primary', { type: 'button', 'data-first': '', 'data-act': 'off', onclick: (e) => HS.busy(e.currentTarget, async () => (await attempt(() => each('off'))) && finish(true)) }, icon('power'), 'Wyłącz i graj'),
        ],
        onClose: () => resolve(answer),
      });
      m.box.classList.add('ms-modal', 'ask');
    });
  }

  // A jar nobody downloaded with the launcher has appeared: said once.
  api.on('modscan:found', ({ instanceId, items } = {}) => {
    const top = items?.[0];
    if (!top) return;
    const show = { label: 'Zobacz', onClick: () => open(state.instances.find((i) => i.id === instanceId)) };
    const more = items.length > 1 ? ` (i jeszcze ${items.length - 1})` : '';
    if (top.verdict === 'danger') HS.toast('err', `Nowy mod „${top.title}” wygląda na niebezpieczny plik${more}. Nie uruchamiaj z nim gry.`, 20_000, show);
    else if (top.verdict === 'changed') HS.toast('warning', `Nowy mod „${top.title}” nie jest plikiem z Modrinth, choć tak się nazywa${more}.`, 12_000, show);
    else HS.toast('info', `Nowy mod „${top.title}”: nie ma go na Modrinth${more}. Jeśli wiesz, skąd jest – wszystko w porządku.`, 9000, show);
  });

  /** „Skanuj mody” – for a page's toolbar. */
  const button = (instance, cls = '') => h(`button.btn${cls}`, { type: 'button', 'data-act': 'modscan', title: 'Sprawdza, czy pliki modów są znane i czy nikt ich nie podmienił', onclick: () => open(instance()) }, icon('file-check'), 'Skanuj mody');

  HS.modScanUi = { open, before, button };
})();
