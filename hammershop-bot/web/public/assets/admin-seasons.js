/* /admin → „Sezony” (src/web/seasonsadmin.js): the season that runs with its 30 levels and how many reached each, the coming
   ones (a click on a level changes its reward; a new month from scratch), „Daty” (from when to when each battle pass runs) and
   „Młotki” (every młotki reward of a season in one window) on each that is not over, and the archive of every season that is over –
   with „Dodaj do Sklepu” on the things nobody can win any more. Everybody on the panel sees it, only the owner changes
   anything – the server checks it too. Uses the helpers admin.js gives (window.HSAdmin) and the calendar (window.HSDates). */
(function () {
  'use strict';
  var A = window.HSAdmin;
  var $ = function (id) { return document.getElementById(id); };
  if (!A || !$('tab-sezony')) return;
  var el = A.el;
  var T = A.things;
  var DAY = 86400000;
  var data = null;
  var edit = null; // { n, month, isNew, running, from (the season as it is), levels [{ free, plus }] }
  var slot = null; // { level, path } the picker is open for
  var pick = { kind: 'hammers', shelf: '', query: '' };
  var openPast = {}; // the past seasons that are open: n → its whole data
  var shelving = null;
  var pl = function (n) { return Number(n).toLocaleString('pl-PL'); };
  var word = function (n, one, few, many) { var last = n % 10, tens = n % 100; return n === 1 ? one : last >= 2 && last <= 4 && (tens < 12 || tens > 14) ? few : many; };
  var players = function (n) { return pl(n) + ' ' + word(n, 'gracz', 'graczy', 'graczy'); };
  var people = function (n) { return pl(n) + ' ' + word(n, 'osoba', 'osoby', 'osób'); };
  var levelsOf = function (n) { return n + ' ' + word(n, 'poziom', 'poziomy', 'poziomów'); };
  var day = function (ms) { return new Date(ms).toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'long' }); };
  var btn = function (text, onclick, cls) { return el('button', { class: 'btn small' + (cls ? ' ' + cls : ''), type: 'button', text: text, onclick: onclick }); };
  var canEdit = function () { return Boolean(data && data.canEdit); };
  /** „za 12 dni”, „za 5 godz.” */
  function left(ms) {
    var h = Math.max(1, Math.round(ms / 3600000));
    if (h < 48) return h + ' ' + word(h, 'godzinę', 'godziny', 'godzin');
    var d = Math.round(ms / DAY);
    return d + ' ' + word(d, 'dzień', 'dni', 'dni');
  }
  /** The season's two colours for everything drawn inside this element. */
  function paint(node, colors) {
    node.style.setProperty('--sz-a', colors[0]);
    node.style.setProperty('--sz-b', colors[1]);
    return node;
  }

  // ───────────── A reward and the 30 levels ─────────────
  /** A reward as the pickers' things are drawn. */
  function pictureOf(r) {
    if (r.type === 'hammers') return el('span', { class: 'gw-pic icon sz-coin', 'aria-hidden': 'true', text: '🔨' });
    return T.picture({ picture: r.picture || null, icon: r.icon || '🎁', moving: r.moving });
  }
  var nameOf = function (r) { return r.type === 'hammers' ? pl(r.amount) + ' 🔨' : r.label || r.name; };
  /**
   * One place of a level. opts: { onclick, locked (why it cannot be changed), under [nodes] }
   */
  function place(level, path, r, opts) {
    var gold = path === 'plus';
    var label = 'Poziom ' + level + ', ' + (gold ? 'złota ścieżka' : 'za darmo') + ': ' + (r ? nameOf(r) : 'bez nagrody');
    var inside = r ? [pictureOf(r), el('span', { class: 'sz-name', text: nameOf(r) })] : [el('span', { class: 'sz-none', 'aria-hidden': 'true', text: opts.onclick ? '+' : '–' })];
    var kind = 'sz-slot ' + (gold ? 'gold' : 'free') + (r ? '' : ' vacant') + (r && r.season ? ' own' : '');
    var node = opts.onclick
      ? el('button', { class: kind, type: 'button', title: opts.locked || label, 'aria-label': label, 'data-level': String(level), 'data-path': path, onclick: opts.onclick }, inside)
      : el('div', { class: kind, title: label }, inside);
    if (opts.onclick && opts.locked) node.disabled = true;
    return el('div', { class: 'sz-place' }, [node].concat(opts.under || []));
  }
  /** The levels as a grid. make(level, path) → opts of place. foot(level) → a node under both. */
  function grid(box, levels, make, foot) {
    box.textContent = '';
    levels.forEach(function (l, i) {
      var n = i + 1;
      box.appendChild(el('div', { class: 'sz-level' + (n === 30 ? ' last' : n % 5 === 0 ? ' big' : ''), 'data-level': String(n) }, [
        el('span', { class: 'sz-n', text: String(n) }), place(n, 'free', l.free, make(n, 'free')), place(n, 'plus', l.plus, make(n, 'plus')), foot ? foot(n) : null,
      ]));
    });
    return box;
  }
  var STATE = { running: ['Trwa', 'ok'], coming: ['Nadchodzi', ''], past: ['Skończony', ''] };
  /** The lit head of a season: its name in its colours, the month, the state, what stands beside. */
  function head(s, extra) {
    return el('div', { class: 'sz-head' }, [
      el('span', { class: 'sz-badge', 'aria-hidden': 'true' }, [el('small', { text: 'SEZON' }), el('b', { text: String(s.n) })]),
      el('div', { class: 'grow' }, [
        el('div', { class: 'row sz-title' }, [el('h3', { text: s.name }), el('span', { class: 'pill ' + STATE[s.state][1], text: STATE[s.state][0] })].concat(extra || [])),
        el('p', { class: 'small', text: s.monthName + (s.line ? ' · ' + s.line : '') }),
      ]),
    ]);
  }

  // ───────────── From when to when – and how many młotki ─────────────
  var at = function (ms) { return new Date(ms).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
  var daysWord = function (n) { return pl(n) + ' ' + word(n, 'dzień', 'dni', 'dni'); };
  /** The line on every season that is not over: from – until, and the two buttons. */
  function when(s) {
    var end = function (label, ms, own) { return el('span', { class: 'sz-date' + (own ? ' own' : ''), title: own ? 'Ustawione przez Ciebie' : 'Samo – z kalendarza' }, [el('small', { text: label }), el('b', { text: at(ms) })]); };
    return el('div', { class: 'sz-when' }, [
      end(s.state === 'running' ? 'Trwa od' : 'Od', s.from, s.setFrom), el('span', { class: 'sz-arrow', 'aria-hidden': 'true', text: '→' }), end('Do', s.until, s.setUntil), el('span', { class: 'pill', text: daysWord(s.days) }),
      canEdit() ? el('span', { class: 'row sz-acts' }, [btn('📅 Zmień daty', function () { openDates(s); }), btn('🔨 Zmień młotki', function () { openCoins(s); })]) : null,
    ]);
  }
  var dated = null; // the season whose dates are open
  var field = function (id) { return window.HSDates.of($(id)); };
  /** What the two fields mean: how long, and what the next season does then. */
  function sayDates() {
    var s = dated;
    if (!s) return;
    var from = s.state === 'running' ? s.from : field('sezony-from').get();
    var until = field('sezony-until').get();
    var out = [];
    if (from && until) {
      var days = Math.round((until - from) / DAY);
      var need = Math.ceil(30 / s.maxPerDay);
      out.push(until <= from ? 'Koniec musi być po starcie.' : 'Battle pass będzie czynny ' + daysWord(days) + '.' + (days < need ? ' To za mało: 30 poziomów wbija się najszybciej w ' + daysWord(need) + '.' : ''));
      var next = data.coming.find(function (x) { return x.n === s.n + 1; });
      if (until > from && next) {
        var month = /^(\d{4})-(\d{2})$/.exec(next.month);
        var start = next.setFrom ? next.from : Math.max(until, new Date(Number(month[1]), Number(month[2]) - 1, 1).getTime());
        var who = 'Sezon ' + next.n + ' „' + next.name + '”';
        out.push(start === until ? who + ' ruszy od razu po nim.' : start > until ? who + ' ruszy ' + at(start) + ' – do tego czasu nie będzie żadnego.' : who + ' ma już ustawiony start ' + at(start) + ' – przesuń najpierw jego.');
      }
    }
    $('sezony-dates-said').textContent = out.join(' ');
  }
  function openDates(s) {
    dated = s;
    var going = s.state === 'running';
    $('sezony-dates-title').textContent = 'Sezon ' + s.n + ' „' + s.name + '” – od kiedy do kiedy?';
    field('sezony-from').set(s.from);
    field('sezony-from').disabled(going);
    $('sezony-from-hint').textContent = going ? 'Już trwa – można zmienić tylko koniec.' : 'Od tej chwili gracze wbijają poziomy.';
    field('sezony-until').set(s.until);
    $('sezony-dates-auto').hidden = !(s.setFrom || s.setUntil);
    $('sezony-dates-error').hidden = true;
    sayDates();
    $('sezony-dates').showModal();
  }
  ['sezony-from', 'sezony-until'].forEach(function (id) { ['input', 'change'].forEach(function (e) { $(id).addEventListener(e, function () { $('sezony-dates-error').hidden = true; sayDates(); }); }); });
  function sendDates(body, text) {
    var error = $('sezony-dates-error');
    error.hidden = true;
    return A.busy($('sezony-dates-form'), A.api('PUT', 'seasons/' + dated.n, body)).then(function (r) {
      $('sezony-dates').close();
      if (edit && edit.n === dated.n) stopEdit();
      A.toast(text);
      took(r);
    }).catch(function (err) { error.textContent = err.message; error.hidden = false; });
  }
  $('sezony-dates-no').addEventListener('click', function () { $('sezony-dates').close(); });
  $('sezony-dates-auto').addEventListener('click', function () { sendDates(dated.state === 'running' ? { until: null } : { from: null, until: null }, 'Sezon ' + dated.n + ' znów trwa tak, jak wychodzi z kalendarza.'); });
  $('sezony-dates-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var error = $('sezony-dates-error');
    var from = field('sezony-from').get();
    var until = field('sezony-until').get();
    if (!until || !from) { error.textContent = 'Wybierz start i koniec.'; error.hidden = false; return; }
    var body = {};
    if (dated.state !== 'running' && from !== dated.from) body.from = from;
    if (until !== dated.until) body.until = until;
    if (!Object.keys(body).length) return $('sezony-dates').close();
    sendDates(body, 'Zapisane: Sezon ' + dated.n + ' od ' + at(from) + ' do ' + at(until) + '.');
  });

  var coins = null; // { s, fields [{ level, path, input, was, least }] }
  var plain = function (r) { return !r ? null : r.type === 'hammers' ? { type: 'hammers', amount: r.amount } : { type: r.type, key: r.key }; };
  function sumCoins() {
    var sum = function (path) { return coins.fields.reduce(function (n, f) { return n + (f.path === path ? Number(f.input.value) || 0 : 0); }, 0); };
    $('sezony-coins-free').textContent = pl(sum('free')) + ' 🔨';
    $('sezony-coins-plus').textContent = pl(sum('plus')) + ' 🔨';
    coins.fields.forEach(function (f) { f.input.parentNode.classList.toggle('changed', Number(f.input.value) !== f.was); });
  }
  function openCoins(s) {
    coins = { s: s, fields: [] };
    $('sezony-coins-title').textContent = 'Sezon ' + s.n + ' „' + s.name + '” – młotki';
    $('sezony-coins-error').hidden = true;
    var some = false;
    ['free', 'plus'].forEach(function (path) {
      var box = $('sezony-coins-list-' + path);
      box.textContent = '';
      s.levels.forEach(function (l) {
        var r = l[path];
        if (!r || r.type !== 'hammers') return;
        var input = el('input', { type: 'number', min: l.editable ? '1' : String(r.amount), max: String(data.limits.hammers), step: '1', inputmode: 'numeric', 'aria-label': 'Poziom ' + l.level + ', ' + (path === 'plus' ? 'z Hammer+' : 'za darmo') + ' – ile młotków', 'data-coin': path + l.level });
        input.value = r.amount;
        input.addEventListener('input', function () { $('sezony-coins-error').hidden = true; sumCoins(); });
        some = some || !l.editable;
        coins.fields.push({ level: l.level, path: path, input: input, was: r.amount, least: l.editable ? 1 : r.amount });
        box.appendChild(el('label', { class: 'sz-coin-row' + (l.editable ? '' : ' reached') }, [el('span', { text: 'Poziom ' + l.level }), input, el('span', { 'aria-hidden': 'true', text: '🔨' })]));
      });
      if (!box.firstChild) box.appendChild(el('p', { class: 'empty', text: 'Tu nie ma młotków – same rzeczy.' }));
    });
    $('sezony-coins-note').hidden = !some;
    sumCoins();
    $('sezony-coins').showModal();
  }
  [['sezony-coins-more', 10], ['sezony-coins-less', -10]].forEach(function (b) {
    $(b[0]).addEventListener('click', function () {
      coins.fields.forEach(function (f) { f.input.value = Math.min(data.limits.hammers, Math.max(f.least, (Number(f.input.value) || 0) + b[1])); });
      sumCoins();
    });
  });
  $('sezony-coins-no').addEventListener('click', function () { $('sezony-coins').close(); });
  $('sezony-coins-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var s = coins.s;
    var fail = function (text, f) { $('sezony-coins-error').textContent = text; $('sezony-coins-error').hidden = false; if (f) f.input.focus(); };
    var levels = s.levels.map(function (l) { return { free: plain(l.free), plus: plain(l.plus) }; });
    for (var i = 0; i < coins.fields.length; i += 1) {
      var f = coins.fields[i];
      var n = Number(f.input.value);
      if (!(Number.isInteger(n) && n >= 1 && n <= data.limits.hammers)) return fail('Poziom ' + f.level + ': liczba od 1 do ' + pl(data.limits.hammers) + '.', f);
      if (n < f.least) return fail('Poziom ' + f.level + ' ktoś już wbił – można tam tylko dodać młotków (jest ' + pl(f.was) + ').', f);
      levels[f.level - 1][f.path].amount = n;
    }
    if (!coins.fields.some(function (x) { return Number(x.input.value) !== x.was; })) return $('sezony-coins').close();
    return A.busy(event.target, A.api('PUT', 'seasons/' + s.n, { levels: levels })).then(function (r) {
      $('sezony-coins').close();
      if (edit && edit.n === s.n) stopEdit();
      A.toast('Młotki w sezonie ' + s.n + ' zapisane.' + (r.topped ? ' Kto już je odebrał, dostał dopłatę (razem ' + pl(r.topped) + ' 🔨).' : ''));
      took(r);
    }).catch(function (err) { fail(err.message); });
  });

  // ───────────── What runs now ─────────────
  function stat(value, text) { return el('div', { class: 'stat' }, [el('b', { text: String(value) }), el('span', { text: text })]); }
  function drawNow() {
    var box = $('sezony-now');
    box.textContent = '';
    var s = data.running;
    if (!s) {
      var next = data.coming[0];
      box.appendChild(paint(el('div', { class: 'card stack sz-now waits' }, [
        el('div', { class: 'row' }, [el('h2', { text: '🏅 Sezony' }), el('span', { class: 'pill gold', text: 'rusza za ' + left(next.from - data.now) })]),
        head(next),
        el('p', { class: 'muted small', text: (data.archive.length ? 'Teraz nie trwa żaden sezon. Następny' : '30 poziomów, które gracze wbijają samym graniem. Pierwszy sezon') + ' zaczyna się ' + at(next.from) + ' – do tego czasu launcher pokazuje odliczanie. Daty i nagrody możesz jeszcze zmieniać poniżej.' }),
      ]), next.colors));
      return;
    }
    var part = Math.min(1, Math.max(0, (data.now - s.from) / (s.until - s.from)));
    var bar = el('div', { class: 'sz-bar', role: 'img', 'aria-label': 'Minęło ' + Math.round(part * 100) + '% sezonu' }, [el('span')]);
    bar.firstChild.style.setProperty('width', (part * 100).toFixed(1) + '%');
    var levels = el('div', { class: 'sz-levels' });
    grid(levels, s.levels, function (n, path) {
      var got = s.levels[n - 1].got[path];
      return { under: s.levels[n - 1][path] ? [el('span', { class: 'sz-got' + (got ? '' : ' zero'), title: 'Odebrało: ' + people(got), text: got ? 'odebrało ' + pl(got) : '0' })] : [el('span', { class: 'sz-got zero', text: '\u00a0' })] };
    }, function (n) { return el('span', { class: 'sz-reached', title: 'Tylu graczy ma poziom ' + n + ' albo wyższy', text: '👥 ' + pl(s.levels[n - 1].players) }); });
    box.appendChild(paint(el('div', { class: 'card stack sz-now' }, [
      el('div', { class: 'row' }, [el('h2', { text: '🏅 Teraz trwa' }), el('span', { class: 'muted small', text: 'zostało ' + left(s.until - data.now) }), canEdit() ? btn('Edytuj', function () { startEdit(s); }, 'right') : null]),
      head(s, s.auto ? [el('span', { class: 'pill', text: 'zrobił się sam' })] : []),
      when(s),
      bar,
      el('div', { class: 'stats' }, [stat(pl(s.people), word(s.people, 'gracz w tym sezonie', 'graczy w tym sezonie', 'graczy w tym sezonie')), stat(pl(s.finished), 'ma już poziom 30'), stat(pl(s.taken), 'odebranych nagród'), stat(s.minutesPerLevel + ' min', 'gry na poziom, najwyżej ' + s.maxPerDay + ' dziennie')]),
      el('div', { class: 'sz-legend small muted' }, [el('span', { class: 'free', text: 'góra: za darmo' }), el('span', { class: 'gold', text: 'dół: z Hammer+' }), el('span', { text: '👥 ilu graczy ma ten poziom' })]),
      levels,
      el('p', { class: 'muted small', text: 'Rzeczy zmienisz tylko na poziomach, których nikt jeszcze nie wbił; młotków możesz dodać na każdym. Na koniec sezonu wszystko, co gracze wbili, a nie odebrali, rozda się samo.' }),
    ]), s.colors));
  }

  // ───────────── The coming ones ─────────────
  function drawComing() {
    $('sezony-new').hidden = !canEdit() || !data.months.length;
    var box = $('sezony-coming');
    box.textContent = '';
    data.coming.forEach(function (s) {
      var show = el('div', { class: 'sz-strip', 'aria-hidden': 'true' }, [1, 5, 10, 15, 20, 25, 30].map(function (n) { return el('span', { class: 'sz-mini' + (n === 30 ? ' last' : '') }, [el('small', { text: String(n) }), pictureOf(s.levels[n - 1].plus)]); }));
      box.appendChild(paint(el('div', { class: 'sz-card', 'data-season': String(s.n) }, [
        head(s, [s.auto ? el('span', { class: 'pill', title: 'Nikt go nie przygotował – ruszy z samymi młotkami', text: 'zrobi się sam' }) : s.made ? el('span', { class: 'pill gold', text: 'Twój' }) : el('span', { class: 'pill ok', text: 'gotowy' })]),
        when(s),
        show,
        el('div', { class: 'row' }, [
          canEdit() ? btn(s.auto ? 'Przygotuj' : 'Zobacz i zmień', function () { startEdit(s); }, 'primary') : null,
          s.made && canEdit() ? btn('Cofnij zmiany', function () { undo(s); }) : null,
        ]),
      ]), s.colors));
    });
  }
  function undo(s) {
    A.confirmBox('Cofnąć zmiany w sezonie ' + s.n + '?', s.prepared ? '„' + s.name + '” będzie znów taki, jak był przygotowany na początku – także daty.' : 'Ten sezon zniknie. Jeśli nie zrobisz nowego, zrobi się sam: z datami z kalendarza i samymi młotkami.', 'Cofnij zmiany').then(function (yes) {
      if (!yes) return null;
      return A.api('DELETE', 'seasons/' + s.n).then(function (r) { A.toast('Zmiany cofnięte.'); if (edit && edit.n === s.n) stopEdit(); took(r); });
    }).catch(A.oops);
  }

  // ───────────── The form ─────────────
  function startEdit(s, isNew) {
    edit = { n: s.n, month: s.month, isNew: Boolean(isNew), running: s.state === 'running', from: s, levels: s.levels.map(function (l) { return { free: l.free, plus: l.plus }; }) };
    $('sezony-form').hidden = false;
    $('sezony-error').hidden = true;
    $('sezony-form-title').textContent = isNew ? 'Nowy sezon' : 'Sezon ' + s.n + ' „' + s.name + '” – ' + s.monthName;
    $('sezony-save').textContent = isNew ? 'Zapisz sezon' : 'Zapisz zmiany';
    var note = $('sezony-form-note');
    note.hidden = !edit.running;
    note.textContent = edit.running ? 'Ten sezon już trwa: nagrody zmienisz tylko na poziomach, których nikt nie wbił (reszta jest zablokowana; młotki na nich dodasz przyciskiem „Zmień młotki”). Zmiana długości poziomu nikomu nie zabiera poziomów.' : '';
    $('sezony-month-row').hidden = !isNew;
    var month = $('sezony-month');
    month.textContent = '';
    data.months.forEach(function (m) { month.appendChild(el('option', { value: m.month, text: 'Sezon ' + m.n + ' – ' + m.name })); });
    if (isNew) month.value = s.month;
    var theme = $('sezony-theme');
    theme.textContent = '';
    data.themes.forEach(function (t) { theme.appendChild(el('option', { value: t.id, text: t.name })); });
    theme.value = s.theme;
    $('sezony-name').value = isNew || s.auto ? '' : s.name;
    $('sezony-line').value = isNew || s.auto ? '' : s.line;
    $('sezony-color-a').value = s.colors[0];
    $('sezony-color-b').value = s.colors[1];
    $('sezony-minutes').value = s.minutesPerLevel;
    $('sezony-day').value = s.maxPerDay;
    drawForm();
    $('sezony-form').scrollIntoView({ block: 'start', behavior: 'smooth' });
    $('sezony-name').focus({ preventScroll: true });
  }
  function stopEdit() { edit = null; $('sezony-form').hidden = true; }
  $('sezony-close').addEventListener('click', stopEdit);
  $('sezony-new').addEventListener('click', function () {
    var m = data.months[0];
    startEdit({ n: m.n, month: m.month, monthName: m.name, name: 'Sezon ' + m.n, line: '', theme: 'plain', colors: ['#ffb45e', '#ff6a2b'], minutesPerLevel: data.standard.minutesPerLevel, maxPerDay: data.standard.maxPerDay, auto: true, state: 'coming', levels: data.template }, true);
  });
  $('sezony-month').addEventListener('change', function () {
    var m = data.months.find(function (x) { return x.month === $('sezony-month').value; });
    if (edit && m) { edit.n = m.n; edit.month = m.month; }
    drawPreview();
  });
  /** Which levels somebody has reached already – their rewards stand. */
  var fixed = function (n) { return edit.running && !edit.from.levels[n - 1].editable; };
  function drawPreview() {
    var box = $('sezony-preview');
    box.textContent = '';
    paint($('sezony-form'), [$('sezony-color-a').value, $('sezony-color-b').value]);
    box.className = 'sz-preview t-' + $('sezony-theme').value;
    var minutes = Number($('sezony-minutes').value) || 0;
    var perDay = Number($('sezony-day').value) || 0;
    box.appendChild(el('div', { class: 'grow' }, [el('small', { text: 'SEZON ' + edit.n }), el('b', { text: $('sezony-name').value.trim() || 'Sezon ' + edit.n }), el('span', { text: $('sezony-line').value.trim() || 'Graj i wbijaj poziomy.' })]));
    box.appendChild(pictureOf(edit.levels[29].plus));
    var hours = minutes * 30 / 60;
    $('sezony-math').textContent = minutes && perDay
      ? 'Cały sezon to ' + hours.toLocaleString('pl-PL', { maximumFractionDigits: 1 }) + ' ' + (hours % 1 ? 'godziny' : word(hours, 'godzina', 'godziny', 'godzin')) + ' gry. Przy ' + minutes * perDay + ' min dziennie da się go skończyć w ' + Math.ceil(30 / perDay) + ' ' + word(Math.ceil(30 / perDay), 'dzień', 'dni', 'dni') + '.'
      : '';
  }
  function drawForm() {
    drawPreview();
    grid($('sezony-levels'), edit.levels, function (n, path) {
      return { onclick: function () { openPicker(n, path); }, locked: fixed(n) ? 'Ktoś już wbił poziom ' + n + ' – tej nagrody nie da się zmienić' : null };
    });
    var hammers = function (path) { return edit.levels.reduce(function (sum, l) { return sum + (l[path] && l[path].type === 'hammers' ? l[path].amount : 0); }, 0); };
    var things = edit.levels.reduce(function (sum, l) { return sum + (l.free && l.free.type !== 'hammers' ? 1 : 0) + (l.plus && l.plus.type !== 'hammers' ? 1 : 0); }, 0);
    $('sezony-sum').textContent = 'za darmo ' + pl(hammers('free')) + ' 🔨 · z Hammer+ ' + pl(hammers('plus')) + ' 🔨 · ' + things + ' ' + word(things, 'rzecz', 'rzeczy', 'rzeczy');
  }
  ['sezony-name', 'sezony-line', 'sezony-theme', 'sezony-color-a', 'sezony-color-b', 'sezony-minutes', 'sezony-day'].forEach(function (id) { $(id).addEventListener('input', drawPreview); });
  $('sezony-hammers').addEventListener('click', function () {
    A.confirmBox('Wypełnić młotkami?', 'Na każdym poziomie, który da się zmienić, staną same młotki – jak w miesiącu, którego nikt nie przygotował. Zapiszesz to dopiero przyciskiem na dole.', 'Wypełnij').then(function (yes) {
      if (!yes || !edit) return;
      edit.levels = edit.levels.map(function (l, i) { return fixed(i + 1) ? l : { free: data.template[i].free, plus: data.template[i].plus }; });
      drawForm();
    });
  });
  $('sezony-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var error = $('sezony-error');
    error.hidden = true;
    var body = {
      name: $('sezony-name').value.trim(), line: $('sezony-line').value.trim(), theme: $('sezony-theme').value, colors: [$('sezony-color-a').value, $('sezony-color-b').value],
      minutesPerLevel: Number($('sezony-minutes').value), maxPerDay: Number($('sezony-day').value), levels: edit.levels.map(function (l) { return { free: plain(l.free), plus: plain(l.plus) }; }),
    };
    if (edit.isNew) body.n = edit.n;
    var fail = function (text) { error.textContent = text; error.hidden = false; error.scrollIntoView({ block: 'nearest' }); };
    if (!body.name) { $('sezony-name').focus(); return fail('Nazwij sezon – tę nazwę zobaczą gracze.'); }
    A.busy(event.target, edit.isNew ? A.api('POST', 'seasons', body) : A.api('PUT', 'seasons/' + edit.n, body)).then(function (r) {
      A.toast('Zapisane: Sezon ' + r.saved + ' „' + body.name + '”.');
      stopEdit();
      took(r);
    }).catch(function (err) { fail(err.message); });
  });

  // ───────────── The picker of one reward ─────────────
  /** Every key this season uses already (but the one of the open place). */
  function used() {
    var out = {};
    edit.levels.forEach(function (l, i) { ['free', 'plus'].forEach(function (p) { if (l[p] && l[p].key && !(slot && slot.level === i + 1 && slot.path === p)) out[l[p].key] = i + 1; }); });
    return out;
  }
  /** The season's things that can be put here: the ones nobody uses, and this season's own that were taken out. */
  function pool() {
    var own = [];
    edit.from.levels.forEach(function (l) { [l.free, l.plus].forEach(function (r) { if (r && r.season) own.push({ key: r.key, group: r.kind, groupName: r.kindName, icon: r.icon, name: r.name, label: r.label || r.name, picture: r.picture, moving: r.moving, season: r.season, price: null }); }); });
    data.pool.forEach(function (t) { if (!own.some(function (o) { return o.key === t.key; })) own.push(t); });
    return own;
  }
  var KINDS = [['hammers', '🔨 Młotki'], ['season', '🏅 Rzecz sezonu'], ['thing', '🛍️ Rzecz ze Sklepu'], ['item', '🎁 Przedmiot na kod'], ['none', 'Bez nagrody']];
  var listOf = function (kind) { return kind === 'season' ? pool() : kind === 'thing' ? data.things : kind === 'item' ? data.items : []; };
  function openPicker(level, path) {
    slot = { level: level, path: path };
    var r = edit.levels[level - 1][path];
    pick = { kind: !r || r.type === 'hammers' ? 'hammers' : r.type === 'item' ? 'item' : r.season ? 'season' : 'thing', shelf: '', query: '' };
    $('sezony-pick-title').textContent = 'Poziom ' + level + ' – ' + (path === 'plus' ? 'złota ścieżka' : 'za darmo');
    $('sezony-pick-amount').value = r && r.type === 'hammers' ? r.amount : path === 'plus' ? 40 : 20;
    $('sezony-pick-search').value = '';
    var quick = $('sezony-pick-quick');
    quick.textContent = '';
    [20, 30, 40, 50, 60, 100].forEach(function (n) { quick.appendChild(btn(n + ' 🔨', function () { choose({ type: 'hammers', amount: n }); })); });
    drawPicker();
    $('sezony-pick').showModal();
  }
  function choose(r) {
    edit.levels[slot.level - 1][slot.path] = r;
    var back = { level: slot.level, path: slot.path };
    $('sezony-pick').close();
    slot = null;
    drawForm();
    var node = $('sezony-levels').querySelector('[data-level="' + back.level + '"] [data-path="' + back.path + '"]');
    if (node) node.focus({ preventScroll: true });
  }
  function drawPicker() {
    var kinds = $('sezony-pick-kinds');
    kinds.textContent = '';
    KINDS.forEach(function (k) {
      if (k[0] === 'none' && slot.path === 'plus') return;
      var list = listOf(k[0]);
      kinds.appendChild(el('button', { class: 'btn small', type: 'button', 'data-kind': k[0], 'aria-pressed': pick.kind === k[0] ? 'true' : 'false', text: k[1] + (k[0] === 'hammers' || k[0] === 'none' ? '' : ' (' + list.length + ')'), onclick: function () {
        if (k[0] === 'none') return choose(null);
        pick.kind = k[0];
        pick.shelf = '';
        drawPicker();
      } }));
    });
    $('sezony-pick-hammers').hidden = pick.kind !== 'hammers';
    $('sezony-pick-things').hidden = pick.kind === 'hammers';
    if (pick.kind === 'hammers') return;
    var things = listOf(pick.kind);
    var taken = used();
    T.shelves($('sezony-pick-shelves'), things, pick.shelf, function (id) { pick.shelf = id; drawPicker(); });
    $('sezony-pick-shelves').hidden = pick.kind === 'item';
    var box = $('sezony-pick-list');
    box.textContent = '';
    var fits = T.list(things, pick.shelf, pick.query);
    fits.forEach(function (t) {
      var at = taken[t.key];
      var tile = T.tile(t, Boolean(at), at ? 'Jest już na poziomie ' + at : 'Wstaw: ' + t.label, function () {
        choose({ type: pick.kind === 'item' ? 'item' : 'thing', key: t.key, kind: t.group, kindName: t.groupName, name: t.name, label: t.label, picture: t.picture, icon: t.icon, moving: t.moving, season: t.season });
      });
      tile.disabled = Boolean(at);
      box.appendChild(tile);
    });
    if (!fits.length) {
      box.appendChild(pick.query.trim() || pick.shelf ? T.none(pick.query) : el('p', { class: 'empty', text: pick.kind === 'season' ? 'Wszystkie rzeczy sezonów są już w swoich sezonach. Nowe przychodzą z kolejną wersją launchera.' : 'Nie ma przedmiotu, który pasuje. Zrób go w zakładce „Kody” – bez limitu osób i na zawsze.' }));
    }
  }
  $('sezony-pick-search').addEventListener('input', function () { pick.query = this.value; drawPicker(); });
  $('sezony-pick-close').addEventListener('click', function () { $('sezony-pick').close(); });
  $('sezony-pick-hammers').addEventListener('submit', function (event) {
    event.preventDefault();
    var n = Number($('sezony-pick-amount').value);
    if (!(Number.isInteger(n) && n >= 1 && n <= data.limits.hammers)) return A.toast('Młotki: liczba od 1 do ' + pl(data.limits.hammers) + '.', true);
    choose({ type: 'hammers', amount: n });
  });

  // ───────────── The archive ─────────────
  function drawArchive() {
    var box = $('sezony-archive');
    box.textContent = '';
    $('sezony-archive-count').textContent = data.archive.length ? data.archive.length + ' ' + word(data.archive.length, 'sezon', 'sezony', 'sezonów') : '';
    if (!data.archive.length) box.appendChild(el('p', { class: 'empty', text: 'Jeszcze żaden sezon się nie skończył. Pierwszy trafi tu, gdy minie jego koniec – razem ze wszystkimi nagrodami.' }));
    data.archive.forEach(function (s) {
      var whole = openPast[s.n];
      box.appendChild(paint(el('div', { class: 'sz-card past', 'data-season': String(s.n) }, [
        head(s, [s.shelf ? el('span', { class: 'pill gold', text: 'w Sklepie: ' + s.shelf }) : null]),
        el('div', { class: 'row' }, [
          el('span', { class: 'small muted', text: 'grało ' + players(s.people) + ' · poziom 30: ' + people(s.finished) + ' · odebranych nagród: ' + pl(s.taken) }),
          btn(whole ? 'Zwiń' : 'Pokaż 30 poziomów', function () {
            if (whole) { delete openPast[s.n]; return drawArchive(); }
            return A.api('GET', 'seasons/' + s.n).then(function (r) { openPast[s.n] = r.season; drawArchive(); }).catch(A.oops);
          }, 'right'),
        ]),
        whole ? pastLevels(whole) : null,
      ]), s.colors));
    });
  }
  function pastLevels(s) {
    var levels = el('div', { class: 'sz-levels' });
    return grid(levels, s.levels, function (n, path) {
      var r = s.levels[n - 1][path];
      if (!r) return { under: [el('span', { class: 'sz-got zero', text: '\u00a0' })] };
      var got = s.levels[n - 1].got[path];
      var under = [el('span', { class: 'sz-got', title: 'Dostało w sezonie: ' + people(got) + (r.owners === undefined ? '' : ' · ma teraz: ' + people(r.owners)), text: r.owners === undefined ? 'dostało ' + pl(got) : 'ma ' + pl(r.owners) })];
      if (r.season && r.shelf) {
        under.push(el('span', { class: 'sz-shelf', title: r.shelf.until ? 'W Sklepie do ' + A.when(r.shelf.until) : 'W Sklepie, aż ją zdejmiesz', text: (r.shelf.state === 'over' ? 'koniec: ' : 'OG · ') + pl(r.shelf.price) + ' 🔨' }));
        if (canEdit()) under.push(btn('Zdejmij ze Sklepu', function () { unshelve(r); }, 'sz-act'));
      } else if (r.season && canEdit()) under.push(btn('Dodaj do Sklepu', function () { openShelf(r, s); }, 'sz-act'));
      return { under: under };
    });
  }
  function changed(r) { openPast[r.season.n] = r.season; took(r); }
  function unshelve(r) {
    A.confirmBox('Zdjąć ze Sklepu?', '„' + r.name + '” zniknie ze Sklepu. Kto ją kupił albo wbił, ma ją nadal.', 'Zdejmij').then(function (yes) {
      if (!yes) return null;
      return A.api('POST', 'seasons/shelf', { key: r.key, remove: true }).then(function (x) { A.toast('Zdjęta ze Sklepu: ' + r.name + '.'); changed(x); });
    }).catch(A.oops);
  }
  var until = function () { return window.HSDates.of($('sezony-shelf-until')); };
  function openShelf(r, s) {
    shelving = r;
    var box = $('sezony-shelf-thing');
    box.textContent = '';
    box.appendChild(pictureOf(r));
    box.appendChild(el('span', { class: 'gw-thing-text' }, [el('b', { text: r.name }), el('span', { class: 'muted small', text: 'OG · Sezon ' + s.n + ' „' + s.name + '”' })]));
    $('sezony-shelf-price').value = '';
    $('sezony-shelf-price').placeholder = r.price ? 'zwykle ' + pl(r.price) : '';
    until().set(null);
    $('sezony-shelf-error').hidden = true;
    $('sezony-shelf').showModal();
    $('sezony-shelf-price').focus();
  }
  $('sezony-shelf-price').addEventListener('input', function () { $('sezony-shelf-error').hidden = true; });
  $('sezony-shelf-no').addEventListener('click', function () { $('sezony-shelf').close(); });
  $('sezony-shelf-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var error = $('sezony-shelf-error');
    var price = Number($('sezony-shelf-price').value);
    if (!(Number.isInteger(price) && price >= 1)) { error.textContent = 'Wpisz cenę w młotkach.'; error.hidden = false; return; }
    A.busy(event.target, A.api('POST', 'seasons/shelf', { key: shelving.key, price: price, until: until().get() })).then(function (r) {
      $('sezony-shelf').close();
      A.toast('„' + shelving.name + '” jest w Sklepie za ' + pl(price) + ' 🔨 – ze znaczkiem OG.');
      changed(r);
    }).catch(function (err) { error.textContent = err.message; error.hidden = false; });
  });

  function draw() { drawNow(); drawComing(); drawArchive(); }
  function took(r) { data = r; draw(); return r; }
  A.tab('sezony', function () {
    return A.api('GET', 'seasons').then(function (r) {
      // (the open past seasons are asked for again – somebody may have bought a thing meanwhile)
      return Promise.all(Object.keys(openPast).map(function (n) { return A.api('GET', 'seasons/' + n).then(function (x) { openPast[n] = x.season; }); })).then(function () { took(r); });
    });
  });
})();
