/* /admin → „Głosowanie”: what comes next, chosen by the players on /glosowanie. The form (title, end, ideas), the
   votings with their results, „Robimy” / „Już jest” on an idea. Nobody sees who voted for what – the panel neither.
   Uses the helpers admin.js gives (window.HSAdmin) and the calendar (window.HSDates); the routes are src/web/polls.js. */
(function () {
  'use strict';
  var A = window.HSAdmin;
  if (!A || !document.getElementById('tab-glosowanie')) return;
  var $ = function (id) { return document.getElementById(id); };
  var el = A.el;
  var state = { data: null, editing: null, rows: [] };
  var AREAS = [['', 'Gdzie?'], ['client', 'W grze'], ['launcher', 'W launcherze'], ['site', 'Na stronie'], ['discord', 'Na Discordzie']];
  /** Ideas to start from: only things Hammer does not have yet. A click copies one into the form – nothing is public before „Zacznij głosowanie”. */
  var READY = [
    { icon: '🎯', title: 'Zadania dnia za młotki', text: 'Trzy proste zadania dziennie w grze i kilka młotków w nagrodę.', area: 'client' },
    { icon: '📸', title: 'Auto-album', text: 'Gra sama robi zdjęcie w ważnym momencie: pierwszy diament, boss, śmierć.', area: 'client' },
    { icon: '🪽', title: 'Kreator skrzydeł i aureoli', text: 'Zaprojektuj własne skrzydła i aureolę, tak jak pelerynę.', area: 'launcher' },
    { icon: '⏳', title: 'Ekran ładowania z poradami', text: 'Własny ekran ładowania świata w stylu Hammer i krótkie porady.', area: 'client' },
    { icon: '💃', title: 'Więcej emotek', text: 'Nowe tańce i emotki w duecie.', area: 'client' },
    { icon: '🐉', title: 'Więcej zwierzaków', text: 'Nowe zwierzaki, które chodzą za Tobą po świecie.', area: 'client' },
    { icon: '🌌', title: 'Więcej nieb', text: 'Kolejne nieba do zakładki „Świat”.', area: 'client' },
    { icon: '🎨', title: 'Nowe motywy launchera', text: 'Kolejne tła i kolory całego launchera.', area: 'launcher' },
  ];
  var plural = function (n, one, few, many) {
    var t = n % 10, h = n % 100;
    return n === 1 ? one : t >= 2 && t <= 4 && (h < 12 || h > 14) ? few : many;
  };
  var owner = function () { var me = A.me(); return Boolean(me && me.level === 'owner'); };

  // ── The form ──
  function blank() { return { id: null, icon: '', title: '', text: '', area: '' }; }
  function read() {
    state.rows = [].map.call($('votes-rows').children, function (row) {
      var v = function (name) { return row.querySelector('[data-f="' + name + '"]').value; };
      return { id: row.getAttribute('data-id') || null, icon: v('icon'), title: v('title'), text: v('text'), area: v('area') };
    });
  }
  function drawRows(focus) {
    var box = $('votes-rows');
    box.textContent = '';
    state.rows.forEach(function (o, i) {
      var select = el('select', { 'data-f': 'area', 'aria-label': 'Gdzie – pomysł ' + (i + 1) }, AREAS.map(function (a) { return el('option', { value: a[0], text: a[1] }); }));
      select.value = o.area || '';
      var input = function (f, max, hint, label) { var n = el('input', { type: 'text', 'data-f': f, maxlength: String(max), placeholder: hint, 'aria-label': label + ' – pomysł ' + (i + 1), autocomplete: 'off' }); n.value = o[f] || ''; return n; };
      var row = el('div', { class: 'votes-row' }, [
        input('icon', 16, '✨', 'Emotka'),
        input('title', 60, 'Nazwa pomysłu', 'Nazwa'),
        select,
        el('button', { class: 'btn small danger', type: 'button', 'aria-label': 'Usuń pomysł ' + (i + 1), text: '✕', onclick: function () { read(); state.rows.splice(i, 1); if (!state.rows.length) state.rows.push(blank()); drawRows(); } }),
        input('text', 160, 'Jedno zdanie: co to da graczowi (opcjonalnie)', 'Opis'),
      ]);
      if (o.id) row.setAttribute('data-id', o.id);
      box.appendChild(row);
    });
    if (focus && box.lastChild) box.lastChild.querySelector('[data-f="title"]').focus();
    count();
  }
  function count() {
    var n = [].filter.call($('votes-rows').querySelectorAll('[data-f="title"]'), function (x) { return x.value.trim(); }).length;
    $('votes-count').textContent = n + ' z 10';
    $('votes-add').disabled = $('votes-rows').children.length >= 10;
    var used = [].map.call($('votes-rows').querySelectorAll('[data-f="title"]'), function (x) { return x.value.trim().toLowerCase(); });
    [].forEach.call($('votes-ready').children, function (b, i) { b.disabled = used.indexOf(READY[i].title.toLowerCase()) >= 0; });
  }
  READY.forEach(function (o) {
    $('votes-ready').appendChild(el('button', { class: 'btn small', type: 'button', text: o.icon + ' ' + o.title, onclick: function () {
      read();
      var free = state.rows.findIndex(function (r) { return !r.title.trim() && !r.id; });
      var fresh = { id: null, icon: o.icon, title: o.title, text: o.text, area: o.area };
      if (free >= 0) state.rows[free] = fresh;
      else if (state.rows.length < 10) state.rows.push(fresh);
      else return A.toast('W jednym głosowaniu może być najwyżej 10 pomysłów.', true);
      drawRows();
    } }));
  });
  $('votes-add').addEventListener('click', function () { read(); state.rows.push(blank()); drawRows(true); });
  $('votes-rows').addEventListener('input', count);

  function setEnd(ms) {
    var field = window.HSDates && window.HSDates.of($('votes-end'));
    if (field) field.set(ms || null);
    else $('votes-end').value = '';
  }
  function reset() {
    state.editing = null;
    $('votes-form-title').textContent = 'Nowe głosowanie';
    $('votes-save').textContent = 'Zacznij głosowanie';
    $('votes-cancel').hidden = true;
    $('votes-error').hidden = true;
    $('votes-title').value = '';
    $('votes-text').value = '';
    $('votes-picks').value = '3';
    setEnd(null);
    state.rows = [blank(), blank(), blank(), blank()];
    drawRows();
  }
  function edit(p) {
    state.editing = p.id;
    $('votes-form-title').textContent = 'Zmień głosowanie';
    $('votes-save').textContent = 'Zapisz zmiany';
    $('votes-cancel').hidden = false;
    $('votes-error').hidden = true;
    $('votes-title').value = p.title;
    $('votes-text').value = p.text;
    $('votes-picks').value = String(p.picks);
    setEnd(p.end);
    state.rows = p.options.slice().sort(function (a, b) { return a.order - b.order; }).map(function (o) { return { id: o.id, icon: o.icon, title: o.title, text: o.text, area: o.area || '' }; });
    drawRows();
    draw(state.data);
    $('votes-form').scrollIntoView({ block: 'start', behavior: 'smooth' });
    $('votes-title').focus({ preventScroll: true });
  }
  $('votes-cancel').addEventListener('click', function () { reset(); draw(state.data); });
  $('votes-form').addEventListener('submit', function (event) {
    event.preventDefault();
    read();
    var end = window.HSDates && window.HSDates.of($('votes-end')) ? window.HSDates.of($('votes-end')).get() : Date.parse($('votes-end').value);
    var body = { title: $('votes-title').value, text: $('votes-text').value, picks: Number($('votes-picks').value), end: end || null, options: state.rows };
    var editing = state.editing;
    $('votes-error').hidden = true;
    A.busy(this, A.api(editing ? 'PUT' : 'POST', editing ? 'votes/' + editing : 'votes', body)).then(function (d) {
      reset();
      A.toast(editing ? 'Głosowanie zmienione.' : 'Głosowanie ruszyło – jest już na stronie.');
      draw(d);
    }, function (err) {
      count();
      $('votes-error').textContent = err.message;
      $('votes-error').hidden = false;
    });
  });

  // ── The votings ──
  function act(method, route, body, said) {
    return A.api(method, route, body).then(function (d) { if (said) A.toast(said); draw(d); }, A.oops);
  }
  function voting(p) {
    var most = p.options[0] ? p.options[0].votes : 0;
    var list = el('div', { class: 'votes-results' }, p.options.map(function (o) {
      var bar = el('div', { class: 'progress votes-bar', role: 'img', 'aria-label': o.votes + ' ' + plural(o.votes, 'głos', 'głosy', 'głosów') }, [el('div'), el('span', { text: o.votes + ' ' + plural(o.votes, 'głos', 'głosy', 'głosów') })]);
      bar.firstChild.style.setProperty('width', (p.people ? Math.round((o.votes / p.people) * 100) : 0) + '%');
      if (p.over && most && o.votes === most) bar.classList.add('done');
      var states = !owner() ? (o.state ? [el('span', { class: 'pill ' + (o.state === 'done' ? 'ok' : 'warn'), text: o.state === 'done' ? 'Już jest' : 'Robimy' })] : []) : [['doing', 'Robimy'], ['done', 'Już jest']].map(function (s) {
        return el('button', { class: 'btn small' + (o.state === s[0] ? ' primary' : ''), type: 'button', 'aria-pressed': String(o.state === s[0]), text: s[1], onclick: function () { act('POST', 'votes/' + p.id + '/state', { option: o.id, state: o.state === s[0] ? null : s[0] }); } });
      });
      return el('div', { class: 'votes-result' }, [el('span', { class: 'votes-name', text: o.icon + ' ' + o.title }), el('span', { class: 'row votes-states' }, states), bar]);
    }));
    var when = p.over ? 'skończone ' + A.when(p.endedAt) : p.end ? 'do ' + A.when(p.end) : 'aż je zakończysz';
    var buttons = !owner() ? [] : [
      p.over ? null : el('button', { class: 'btn small', type: 'button', text: '✏️ Edytuj', onclick: function () { edit(p); } }),
      p.over ? null : el('button', { class: 'btn small', type: 'button', text: 'Zakończ teraz', onclick: function () {
        A.confirmBox('Zakończyć głosowanie?', 'Gracze nie będą już mogli głosować, a wyniki zostaną na stronie.', 'Zakończ').then(function (yes) { if (yes) act('POST', 'votes/' + p.id + '/close', {}, 'Głosowanie zakończone.'); });
      } }),
      el('button', { class: 'btn small danger', type: 'button', text: 'Usuń', onclick: function () {
        A.confirmBox('Usunąć głosowanie?', '„' + p.title + '” zniknie ze strony razem z głosami. Tego nie da się cofnąć.', 'Usuń').then(function (yes) { if (yes) { if (state.editing === p.id) reset(); act('DELETE', 'votes/' + p.id, undefined, 'Głosowanie usunięte.'); } });
      } }),
    ];
    return el('div', { class: 'item votes-item' + (state.editing === p.id ? ' plan-editing' : '') }, [
      el('div', { class: 'row' }, [el('span', { class: 'title', text: p.title }), el('span', { class: 'pill ' + (p.over ? '' : 'ok'), text: p.over ? 'Zakończone' : 'Trwa' })]),
      el('div', { class: 'muted small', text: p.people + ' ' + plural(p.people, 'osoba', 'osoby', 'osób') + ' · ' + when + ' · do ' + p.picks + ' ' + plural(p.picks, 'wyboru', 'wyborów', 'wyborów') }),
      list,
      el('div', { class: 'row' }, buttons),
    ]);
  }
  function draw(d) {
    state.data = d;
    var box = $('votes-list');
    box.textContent = '';
    if (!d.polls.length) box.appendChild(el('p', { class: 'empty', text: 'Nie ma jeszcze żadnego głosowania. Ułóż pierwsze w formularzu obok.' }));
    d.polls.forEach(function (p) { box.appendChild(voting(p)); });
    $('votes-readonly').hidden = owner();
    [].forEach.call($('votes-form').elements, function (x) { if (!owner()) x.disabled = true; });
    var other = d.running && state.editing !== d.running;
    if (owner()) $('votes-save').disabled = Boolean(other);
    $('votes-save').title = other ? 'Jedno głosowanie już trwa – zakończ je albo zmień.' : '';
  }
  A.tab('glosowanie', function () { return A.api('GET', 'votes').then(draw); });
  reset();
})();
