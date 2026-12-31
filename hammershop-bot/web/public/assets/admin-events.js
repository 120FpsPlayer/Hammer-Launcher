/* /admin → „Wydarzenia”: what runs now, the random missions (on / off, how many a week, what each gives), the plan drawn for this week and
   the next one, the owner's own events and what was before. Everybody of the team sees it; only the owner changes anything – the server
   checks it too. Uses the helpers admin.js gives (window.HSAdmin) and the calendar (window.HSDates); the routes are src/web/eventsadmin.js. */
(function () {
  'use strict';
  var A = window.HSAdmin;
  if (!A || !document.getElementById('tab-wydarzenia')) return;
  var $ = function (id) { return document.getElementById(id); };
  var el = A.el;
  var state = { data: null, editing: null, moving: null };
  var plural = function (n, one, few, many) {
    var t = n % 10, h = n % 100;
    return n === 1 ? one : t >= 2 && t <= 4 && (h < 12 || h > 14) ? few : many;
  };
  var people = function (n) { return n + ' ' + plural(n, 'osoba', 'osoby', 'osób'); };
  var TIME = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  var HOUR = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit' });
  var dates = function (id) { return window.HSDates.of($(id)); };
  var ICON = { play: '🎯', double: '⚡', info: '📣' };

  /** An answer of the server: everything is drawn again. */
  function took(d) { state.data = d; draw(); return d; }
  function send(node, method, route, body, said) {
    return A.busy(node, A.api(method, route, body)).then(function (d) { took(d); if (said) A.toast(typeof said === 'function' ? said(d) : said); return d; });
  }

  // ── One event as a row ──
  function item(e, buttons, more) {
    return el('div', { class: 'item ev-item k-' + e.kind }, [
      el('div', { class: 'row ev-top' }, [
        el('span', { class: 'ev-icon', 'aria-hidden': 'true', text: ICON[e.kind] || '📅' }),
        el('div', { class: 'grow' }, [
          el('div', { class: 'title', text: e.title }),
          el('div', { class: 'muted small', text: [TIME.format(e.from) + ' – ' + (e.until - e.from < 86400000 ? HOUR.format(e.until) : TIME.format(e.until)), e.kind === 'play' && e.source === 'owner' ? 'zagraj ' + e.minutes + ' min' : '', e.rewardText].filter(Boolean).join(' · ') }),
        ]),
        e.source === 'random' && e.state === 'running' ? el('span', { class: 'pill', text: 'losowa' }) : null,
      ]),
      e.source === 'owner' && e.text && e.kind === 'info' ? el('div', { class: 'body', text: e.text }) : null,
      more || null,
      buttons && buttons.length ? el('div', { class: 'row' }, buttons) : null,
    ]);
  }
  function button(text, fn, kind) { return el('button', { class: 'btn small' + (kind ? ' ' + kind : ''), type: 'button', text: text, onclick: fn }); }
  function list(id, items, empty) {
    var box = $(id);
    box.textContent = '';
    items.forEach(function (n) { box.appendChild(n); });
    if (!items.length) box.appendChild(el('p', { class: 'empty', text: empty }));
  }

  // ── What runs now ──
  function drawNow(d) {
    list('ev-now', d.running.map(function (e) {
      var words = e.kind === 'play' ? 'Gra już ' + people(e.people) + ', nagrodę ma ' + people(e.done) + ' (razem ' + e.given + ' 🔨).' : '';
      return item(e, d.canEdit ? [e.source === 'owner' ? button('✏️ Edytuj', function () { edit(e); }) : null, button('Zakończ teraz', function (event) {
        A.confirmBox('Zakończyć „' + e.title + '”?', e.kind === 'play' ? 'Kto już zrobił misję, zatrzymuje nagrodę. Nikt nowy jej nie dostanie.' : 'Zniknie z kalendarza i z karty na Discordzie.', 'Zakończ').then(function (yes) { if (yes) send(event.target, 'DELETE', 'events/' + e.id, undefined, 'Zakończone.').catch(A.oops); });
      }, 'danger')].filter(Boolean) : [], words ? el('div', { class: 'small', text: words + ' Koniec ' + window.HSDates.until(e.until).replace(/\.$/, '') + '.' }) : null);
    }), 'Teraz nic nie trwa.');
    $('ev-week').textContent = 'W tym tygodniu: ' + d.week.sum + ' z ' + d.week.max + ' 🔨 na osobę';
  }

  // ── The random missions ──
  function fill(d) {
    var s = d.settings;
    $('ev-on').checked = s.on;
    $('ev-week-count').value = String(s.perWeek);
    [].forEach.call($('ev-plays').querySelectorAll('[data-minutes]'), function (tr) {
      var p = s.plays[tr.getAttribute('data-minutes')];
      tr.querySelector('[data-f="on"]').checked = p.on;
      tr.querySelector('[data-f="hammers"]').value = p.hammers;
      tr.querySelector('[data-f="xp"]').value = p.xp;
    });
    $('ev-double-on').checked = s.double.on;
    $('ev-double-hours').value = s.double.hours;
    dim();
  }
  /** What is switched off reads so. */
  function dim() {
    var on = $('ev-on').checked;
    $('ev-week-count').disabled = !on || !owner();
    [].forEach.call($('ev-plays').rows, function (tr) {
      var box = tr.querySelector('input[type="checkbox"]');
      tr.classList.toggle('off', !on || !box.checked);
      [].forEach.call(tr.querySelectorAll('input'), function (n) { n.disabled = !owner() || !on || (n !== box && !box.checked); });
    });
  }
  function owner() { return Boolean(state.data && state.data.canEdit); }
  $('ev-settings').addEventListener('change', dim);
  $('ev-settings').addEventListener('submit', function (event) {
    event.preventDefault();
    var plays = {};
    [].forEach.call($('ev-plays').querySelectorAll('[data-minutes]'), function (tr) {
      plays[tr.getAttribute('data-minutes')] = { on: tr.querySelector('[data-f="on"]').checked, hammers: Number(tr.querySelector('[data-f="hammers"]').value || 0), xp: Number(tr.querySelector('[data-f="xp"]').value || 0) };
    });
    $('ev-settings-error').hidden = true;
    send($('ev-settings-save'), 'PUT', 'events/settings', { on: $('ev-on').checked, perWeek: Number($('ev-week-count').value), plays: plays, double: { on: $('ev-double-on').checked, hours: Number($('ev-double-hours').value || 0) } }, function (d) {
      fill(d);
      return d.settings.on ? 'Zapisane – plan wylosowany od nowa.' : 'Losowe misje są wyłączone.';
    }).catch(function (err) { $('ev-settings-error').textContent = err.message; $('ev-settings-error').hidden = false; });
  });
  $('ev-random').addEventListener('click', function (event) {
    var button = event.currentTarget;
    A.confirmBox('Wylosować misję teraz?', 'Zacznie się od razu: karta na #wydarzenia, ping roli 📅 Ping wydarzenia i kalendarz. Misja zaplanowana na dziś ustąpi jej miejsca.', '🎲 Losuj').then(function (yes) {
      if (yes) send(button, 'POST', 'events/random', {}, function (d) { return 'Ruszyło: ' + d.made.title + ' – ' + d.made.rewardText + '.'; }).catch(A.oops);
    });
  });
  function drawPlan(d) {
    list('ev-plan', d.plan.map(function (e) {
      if (state.moving === e.id) {
        var input = el('input', { type: 'datetime-local', 'data-dt-future': '', 'aria-label': 'Nowa godzina startu' });
        var box = el('div', { class: 'row ev-move' }, [input, button('Zapisz', function (event) {
          send(event.target, 'PUT', 'events/' + e.id, { from: window.HSDates.of(input).get() }, 'Godzina zmieniona.').catch(A.oops);
          state.moving = null;
        }, 'primary'), button('Anuluj', function () { state.moving = null; drawPlan(state.data); })]);
        var row = item(e, [], box);
        setTimeout(function () { window.HSDates.attach(input); window.HSDates.of(input).set(e.from); }, 0);
        return row;
      }
      return item(e, d.canEdit ? [button('Zmień godzinę', function () { state.moving = e.id; drawPlan(state.data); }), button('Usuń', function (event) { send(event.target, 'DELETE', 'events/' + e.id, undefined, 'Usunięte z planu.').catch(A.oops); }, 'danger')] : []);
    }), d.waits ? 'Plan pojawi się po opublikowaniu launchera ' + d.waits + '.' : d.settings.on && d.settings.perWeek ? 'Na te dni nic już nie zostało – następny plan w poniedziałek.' : 'Losowe misje są wyłączone.');
  }

  // ── The owner's own event ──
  function reset() {
    state.editing = null;
    $('ev-form-title').textContent = 'Twoje wydarzenie';
    $('ev-save').textContent = 'Dodaj wydarzenie';
    $('ev-cancel').hidden = true;
    $('ev-error').hidden = true;
    $('ev-title').value = $('ev-text').value = '';
    dates('ev-from').set(null);
    dates('ev-until').set(null);
    $('ev-task').checked = false;
    $('ev-minutes').value = '30';
    $('ev-hammers').value = '50';
    $('ev-xp').value = '0';
    $('ev-ping').checked = true;
    locks(null);
  }
  /** Of an event that runs only its words and its end can change. */
  function locks(e) {
    var runs = Boolean(e && e.state === 'running');
    ['ev-from', 'ev-task', 'ev-minutes', 'ev-hammers', 'ev-xp', 'ev-ping'].forEach(function (id) { $(id).disabled = runs || !owner(); });
    $('ev-task-box').hidden = !$('ev-task').checked;
  }
  function edit(e) {
    state.editing = e.id;
    $('ev-form-title').textContent = 'Zmień: ' + e.title;
    $('ev-save').textContent = 'Zapisz zmiany';
    $('ev-cancel').hidden = false;
    $('ev-error').hidden = true;
    $('ev-title').value = e.title;
    $('ev-text').value = e.kind === 'info' ? e.text : /^Zagraj .* – nagroda \(/.test(e.text) ? '' : e.text;
    dates('ev-from').set(e.from);
    dates('ev-until').set(e.until);
    $('ev-task').checked = e.kind === 'play';
    if (e.kind === 'play') {
      $('ev-minutes').value = e.minutes;
      $('ev-hammers').value = e.hammers;
      $('ev-xp').value = e.xp;
    }
    $('ev-ping').checked = e.ping;
    locks(e);
    $('ev-form').scrollIntoView({ block: 'start', behavior: 'smooth' });
    $('ev-title').focus({ preventScroll: true });
  }
  $('ev-task').addEventListener('change', function () { $('ev-task-box').hidden = !$('ev-task').checked; });
  $('ev-cancel').addEventListener('click', reset);
  $('ev-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var task = $('ev-task').checked;
    var body = { title: $('ev-title').value, text: $('ev-text').value, from: dates('ev-from').get() || undefined, until: dates('ev-until').get(), ping: $('ev-ping').checked, minutes: task ? Number($('ev-minutes').value || 0) || '' : null, hammers: task ? Number($('ev-hammers').value || 0) : 0, xp: task ? Number($('ev-xp').value || 0) : 0 };
    if (task && !body.minutes) { $('ev-error').textContent = 'Wpisz, ile minut trzeba zagrać.'; $('ev-error').hidden = false; return; }
    var editing = state.editing;
    $('ev-error').hidden = true;
    send($('ev-save'), editing ? 'PUT' : 'POST', editing ? 'events/' + editing : 'events', body, editing ? 'Zapisane – Discord już to pokazuje.' : 'Dodane – jest na kanale i w kalendarzu.').then(reset, function (err) { $('ev-error').textContent = err.message; $('ev-error').hidden = false; });
  });

  // ── What was before ──
  var historyPager = A.pager({
    box: $('ev-history'), size: 10, cols: 5, searchFrom: 11, placeholder: 'Szukaj po nazwie…', empty: 'Jeszcze nic się nie odbyło.', text: function (e) { return [e.title, e.rewardText]; },
    row: function (e) {
      return el('tr', {}, [
        el('td', { class: 'nowrap muted small', text: TIME.format(e.from) }),
        el('td', {}, [(ICON[e.kind] || '') + ' ' + e.title, el('div', { class: 'muted small', text: [e.rewardText, e.source === 'random' ? 'losowa' : 'Twoje', e.stopped ? 'zakończone przed czasem' : ''].filter(Boolean).join(' · ') })]),
        el('td', { text: e.kind === 'play' ? String(e.people) : '—' }),
        el('td', { text: e.kind === 'play' ? String(e.done) : '—' }),
        el('td', { class: 'nowrap', text: e.kind === 'play' ? e.given + ' 🔨' : '—' }),
      ]);
    },
  });

  function draw() {
    var d = state.data;
    $('ev-waits').hidden = !d.waits;
    if (d.waits) $('ev-waits').textContent = 'Misje liczy dopiero launcher ' + d.waits + ' – losowe ruszą same, gdy go opublikujesz.';
    $('ev-readonly').hidden = d.canEdit;
    drawNow(d);
    drawPlan(d);
    list('ev-coming', d.coming.map(function (e) {
      return item(e, d.canEdit ? [button('✏️ Edytuj', function () { edit(e); }), button('Usuń', function (event) {
        A.confirmBox('Usunąć „' + e.title + '”?', 'Zniknie z kalendarza i z karty na Discordzie.', 'Usuń').then(function (yes) { if (yes) { if (state.editing === e.id) reset(); send(event.target, 'DELETE', 'events/' + e.id, undefined, 'Usunięte.').catch(A.oops); } });
      }, 'danger')] : []);
    }), 'Nic nie jest zaplanowane – dodaj swoje wydarzenie obok.');
    historyPager.set(d.history);
    [].forEach.call(document.querySelectorAll('#ev-settings input, #ev-settings select, #ev-settings button, #ev-form input, #ev-form textarea, #ev-form button'), function (n) { if (!d.canEdit) n.disabled = true; });
  }
  A.tab('wydarzenia', function () {
    return A.api('GET', 'events').then(function (d) {
      var first = !state.data;
      took(d);
      fill(d);
      if (first) reset();
    });
  });
})();
