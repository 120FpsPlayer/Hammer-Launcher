/* /admin → „Sklep” → „Edycje limitowane” (src/web/limited.js): a thing of the Sklep that can be got only until a date –
   after it only who made it in time has it. The list of editions with their state and how many people have the thing, and
   one form: the thing (the panel's own picker), „Od kiedy”, „Do kiedy” (the panel's calendar) and, before saving, in
   words what will happen. The price list opens the same form with its ⏳ (window.HSLimited.open). Uses the helpers admin.js
   gives (window.HSAdmin); PUT shop/limited answers with the whole „Sklep” again. */
(function () {
  'use strict';
  var A = window.HSAdmin;
  var $ = function (id) { return document.getElementById(id); };
  if (!A || !$('limited-card')) return;
  var el = A.el;
  var T = A.things;
  var state = { shop: null, key: null, row: null, shelf: '', query: '' };
  var pl = function (n) { return Number(n).toLocaleString('pl-PL'); };
  /** „31 grudnia 2026, 18:00” in Polish time – as players read it, whatever computer the panel is opened on. */
  var moment = function (ms) {
    return new Date(ms).toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'long', year: 'numeric' }) + ', ' + new Date(ms).toLocaleTimeString('pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit' });
  };
  var people = function (n) { var last = n % 10, tens = n % 100; return pl(n) + ' ' + (n === 1 ? 'osoba' : last >= 2 && last <= 4 && (tens < 12 || tens > 14) ? 'osoby' : 'osób'); };
  var canEdit = function () { return Boolean(state.shop && state.shop.canEdit); };
  var looks = function () { return (state.shop && state.shop.looks) || []; };
  var lookOf = function (key) { return looks().find(function (t) { return t.key === key; }) || null; };
  var thingOf = function (key) { return ((state.shop && state.shop.things) || []).find(function (t) { return t.key === key; }) || null; };
  var rowOf = function (key) { return ((state.shop && state.shop.limited) || []).find(function (r) { return r.key === key; }) || null; };
  var dates = function (id) { return window.HSDates.of($(id)); };
  var fail = function (text) { $('limited-error').textContent = text || ''; $('limited-error').hidden = !text; };

  // ── The form ──
  function open(key, row) {
    if (!canEdit()) return;
    state.key = key || null;
    state.row = row || (key ? rowOf(key) : null);
    var now = Date.now();
    $('limited-form').hidden = false;
    $('limited-form-title').textContent = !state.row ? 'Nowa edycja limitowana' : state.row.state === 'over' ? 'Otwórz tę edycję jeszcze raz' : 'Zmień edycję';
    dates('limited-from').set(state.row && state.row.from > now ? state.row.from : null);
    dates('limited-until').set(state.row && state.row.until > now ? state.row.until : null);
    $('limited-plus').checked = true;
    $('limited-search').value = state.query = '';
    state.shelf = '';
    fail('');
    draw();
    $('limited-form').scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  function close() {
    $('limited-form').hidden = true;
    state.key = null;
    state.row = null;
  }
  function draw() {
    var t = lookOf(state.key);
    var picked = $('limited-picked');
    picked.textContent = '';
    picked.className = 'item-picked' + (t ? ' on' : '');
    if (t) {
      picked.appendChild(T.picture(t));
      picked.appendChild(el('span', { class: 'gw-thing-text' }, [el('span', { class: 'muted small', text: t.groupName + (t.price ? ' · ' + pl(t.price) + ' 🔨' : ' · cena 0') }), el('b', { text: t.name })]));
    } else picked.appendChild(el('span', { class: 'muted small', text: 'Kliknij na liście rzecz, która ma być limitowana.' }));
    // an edition that is being changed keeps its thing – another one gets an edition of its own
    $('limited-pick').hidden = Boolean(state.row);
    if (!state.row) {
      var free = looks().filter(function (x) { return !x.limited && !(thingOf(x.key) || {}).plusFixed; });
      T.shelves($('limited-shelves'), free, state.shelf, function (id) { state.shelf = id; draw(); $('limited-things').scrollTop = 0; });
      var box = $('limited-things');
      var at = box.scrollTop;
      var list = T.list(free, state.shelf, state.query);
      box.textContent = '';
      list.forEach(function (x) { box.appendChild(T.tile(x, x.key === state.key, 'Limitowana: ' + x.label, function () { state.key = x.key; fail(''); draw(); })); });
      if (!list.length) box.appendChild(T.none(state.query));
      box.scrollTop = at;
    }
    effect();
  }
  /** What will happen, in words – before anything is saved. */
  function effect() {
    var t = lookOf(state.key);
    var from = dates('limited-from').get();
    var until = dates('limited-until').get();
    var inPlus = Boolean(t && (thingOf(t.key) || {}).plus);
    $('limited-plus-row').hidden = !inPlus;
    var out = $('limited-effect');
    out.textContent = '';
    out.hidden = !t;
    if (!t) return;
    var now = Date.now();
    var starts = from && from > now ? from : null;
    var owners = state.row ? state.row.owners : null;
    var lines = [];
    if (starts) lines.push(['⏸️', 'Do ' + moment(starts) + ' nikt jej nie dostanie' + (t.price ? ' – do tego czasu znika ze Sklepu.' : '.')]);
    lines.push(['🛒', until ? (starts ? 'Potem, do ' : 'Do ') + moment(until) + (t.price ? ' każdy może ją kupić w Sklepie za ' + pl(t.price) + ' 🔨, dostać na kod albo wygrać.' : ' można ją dostać tylko na kod albo wygrać – cena to 0, więc nie stoi w Sklepie.') : 'Wybierz, do kiedy można ją zdobyć.']);
    if (until) lines.push(['🔒', 'Po tej dacie nikt nowy jej nie dostanie: ani w Sklepie, ani w okazji dnia, ani na kod, w kodzie-prezencie, w ofercie czy w giveawayu.']);
    lines.push(['🎒', (owners ? 'Ma ją już ' + people(owners) + '. ' : '') + 'Kto ją ma albo zdąży dostać, zatrzymuje ją na zawsze – zmiana daty nikomu niczego nie zabiera.']);
    if (inPlus) lines.push(['💎', 'Jest teraz w Hammer+. Limitowanej rzeczy Hammer+ nie pożycza: kto nosi ją dzięki Hammer+, przestanie ją mieć i musi ją kupić. Gdy usuniesz limit, wróci do Hammer+ sama.', 'warn']);
    if (t.waits) lines.push(['🚀', 'Tę rzecz ma dopiero Hammer Launcher ' + t.waits + ' – gracze zobaczą ją w Sklepie, gdy go opublikujesz. Ustaw datę tak, żeby zdążyli.', 'warn']);
    if (state.row && state.row.state === 'over') lines.push(['⚠️', 'Ta edycja już się skończyła. Otwierasz ją jeszcze raz – ci, którzy zdążyli, mogą liczyć na to, że nikt więcej jej nie dostanie.', 'warn']);
    if (t.price && !t.waits) lines.push(['📣', 'Bot sam napisze o niej na #oferty-dnia: gdy edycja się zacznie i w jej ostatni dzień (bez pingów).']);
    lines.forEach(function (l) { out.appendChild(el('li', { class: l[2] || '' }, [el('span', { 'aria-hidden': 'true', text: l[0] }), el('span', { text: l[1] })])); });
  }
  ['limited-from', 'limited-until'].forEach(function (id) { $(id).addEventListener('input', effect); $(id).addEventListener('change', effect); });
  $('limited-search').addEventListener('input', function () { state.query = $('limited-search').value; draw(); $('limited-things').scrollTop = 0; });
  $('limited-search').addEventListener('keydown', function (event) { if (event.key === 'Enter') event.preventDefault(); });
  $('limited-new').addEventListener('click', function () { open(null, null); });
  $('limited-cancel').addEventListener('click', close);

  function send(body, said) {
    return A.api('PUT', 'shop/limited', body).then(function (r) {
      A.toast(said(r));
      close();
      return A.reload('sklep');
    });
  }
  $('limited-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var t = lookOf(state.key);
    var from = dates('limited-from').get();
    var until = dates('limited-until').get();
    var wrong = !t ? ['Kliknij na liście rzecz, która ma być limitowana.', 'limited-search']
      : !until ? ['Wybierz, do kiedy można ją zdobyć.', 'limited-until']
        : until <= Date.now() ? ['Koniec musi być w przyszłości. Żeby zakończyć edycję od razu, kliknij „Zakończ teraz” na liście.', 'limited-until']
          : from && from >= until ? ['Koniec musi być po początku.', 'limited-until']
            : !$('limited-plus-row').hidden && !$('limited-plus').checked ? ['Ta rzecz jest w Hammer+ – zaznacz, że ma z niego wyjść, albo wybierz inną.', 'limited-plus'] : null;
    if (wrong) { fail(wrong[0]); $(wrong[1]).focus(); return; }
    fail('');
    A.busy(event.target, send({ key: t.key, from: from, until: until, outOfPlus: !$('limited-plus-row').hidden && $('limited-plus').checked }, function (r) {
      return '„' + r.row.name + '” ' + (r.row.state === 'waits' ? 'będzie do zdobycia od ' + moment(r.row.from) : 'jest do zdobycia') + ' do ' + moment(r.row.until) + '.' + (r.outOfPlus ? ' Do końca limitu nie ma jej w Hammer+.' : '');
    })).catch(function (err) { fail(err.message); });
  });

  // ── The list ──
  var STATE = { runs: ['Trwa', 'ok'], waits: ['Czeka', 'warn'], over: ['Zakończona', ''] };
  function item(r) {
    var t = lookOf(r.key);
    var when = r.state === 'waits' ? 'od ' + moment(r.from) + ' do ' + moment(r.until) : r.state === 'runs' ? 'do ' + moment(r.until) + ' (' + window.HSDates.until(r.until) + ')' : 'skończyła się ' + moment(r.until);
    var facts = [r.price ? pl(r.price) + ' 🔨' : 'cena 0 – tylko na kod', r.owners ? 'ma ją ' + people(r.owners) : 'nikt jej jeszcze nie ma', r.waits ? 'od launchera ' + r.waits : ''].filter(Boolean).join(' · ');
    var actions = !canEdit() ? null : el('div', { class: 'row limited-actions' }, [
      el('button', { class: 'btn small', type: 'button', text: r.state === 'over' ? 'Otwórz jeszcze raz' : 'Zmień datę', onclick: function () { open(r.key, r); } }),
      r.state === 'over' ? null : el('button', { class: 'btn small', type: 'button', text: 'Zakończ teraz', onclick: function () {
        A.confirmBox('Zakończyć teraz „' + r.name + '”?', 'Od tej chwili nikt nowy jej nie dostanie – ani w Sklepie, ani na kod. ' + (r.owners ? 'Ma ją ' + people(r.owners) + ' i zatrzymuje ją na zawsze.' : 'Nikt jej jeszcze nie ma, więc nie będzie miał jej nikt.'), 'Zakończ teraz').then(function (yes) {
          if (yes) return send({ key: r.key, end: true }, function () { return 'Edycja zakończona – mają ją już tylko ci, którzy zdążyli.'; });
          return null;
        }).catch(A.oops);
      } }),
      el('button', { class: 'btn small danger', type: 'button', text: 'Usuń limit', onclick: function () {
        A.confirmBox('Usunąć limit z „' + r.name + '”?', 'To znowu będzie zwykła rzecz ze Sklepu – kupi ją każdy, bez daty.' + (r.owners ? ' Ma ją ' + people(r.owners) + ' – dostali ją jako limitowaną, więc mogą być zawiedzeni. Niczego nie stracą.' : ''), 'Usuń limit').then(function (yes) {
          if (yes) return send({ key: r.key, clear: true }, function () { return 'Limit usunięty – „' + r.name + '” to znowu zwykła rzecz.'; });
          return null;
        }).catch(A.oops);
      } }),
    ]);
    return el('div', { class: 'item limited-row ' + r.state, 'data-key': r.key }, [
      el('div', { class: 'partner-row' }, [
        el('span', { class: 'item-thumb look' }, [t ? T.picture(t) : el('span', { class: 'gw-pic icon', 'aria-hidden': 'true', text: '⏳' })]),
        el('div', { class: 'grow stack-tight' }, [
          el('div', { class: 'row' }, [el('span', { class: 'title', text: r.name }), el('span', { class: 'pill ' + STATE[r.state][1], text: STATE[r.state][0] })]),
          el('div', { class: 'small limited-when', text: when }),
          el('div', { class: 'muted small', text: facts }),
        ]),
      ]),
      actions,
    ]);
  }
  A.on('sklep', function (shop) {
    state.shop = shop;
    var rows = shop.limited || [];
    var box = $('limited-list');
    box.textContent = '';
    rows.forEach(function (r) { box.appendChild(item(r)); });
    if (!rows.length) box.appendChild(el('p', { class: 'empty', text: 'Nie ma jeszcze edycji limitowanych.' + (canEdit() ? ' Kliknij „Dodaj edycję limitowaną” albo ⏳ przy rzeczy w cenniku niżej.' : '') }));
    var running = rows.filter(function (r) { return r.state === 'runs'; }).length;
    $('limited-count').textContent = rows.length ? (running ? 'trwa: ' + running : 'żadna nie trwa') + ' · razem ' + rows.length : '';
    $('limited-new').hidden = !canEdit();
    if (!$('limited-form').hidden && !canEdit()) close();
    if (!$('limited-form').hidden) draw();
  });
  window.HSLimited = { open: function (key) { open(key, null); }, moment: moment };
})();
