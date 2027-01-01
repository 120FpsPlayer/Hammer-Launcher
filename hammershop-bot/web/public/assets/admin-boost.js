/* /admin → „Hammer+ i płatności” → „Hammer Boost”: what access costs, the free days, the codes the owner hands out and everybody who bought.
   Everybody of the team sees it; only the owner changes anything – the server checks it too (src/web/boostadmin.js). Uses window.HSAdmin
   (admin.js) and the calendar (window.HSDates). */
(function () {
  'use strict';
  var A = window.HSAdmin;
  if (!A || !document.getElementById('tab-boost')) return;
  var $ = function (id) { return document.getElementById(id); };
  var el = A.el;
  var state = { data: null, filled: false };
  var DAY = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'long', year: 'numeric' });
  var SHORT = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', year: 'numeric' });
  var zl = function (n) { return (Number(n) / 100).toFixed(2).replace('.', ','); };
  /** „14,99” / „14.99” / „15” → grosze | NaN */
  var grosze = function (text) {
    var m = /^\s*(\d{1,5})(?:[.,](\d{1,2}))?\s*$/.exec(String(text));
    return m ? Number(m[1]) * 100 + Number(((m[2] || '') + '00').slice(0, 2)) : NaN;
  };
  var plural = function (n, one, few, many) { var t = n % 10, h = n % 100; return n === 1 ? one : t >= 2 && t <= 4 && (h < 12 || h > 14) ? few : many; };
  var daysText = function (n) { return n === 0 ? 'na zawsze' : 'na ' + n + ' ' + plural(n, 'dzień', 'dni', 'dni'); };
  var owner = function () { return Boolean(state.data && state.data.canEdit); };
  function said(id, text) { $(id).textContent = text || ''; $(id).hidden = !text; }
  function copy(text, done) { navigator.clipboard.writeText(text).then(function () { A.toast(done || 'Kod skopiowany.'); }, function () { A.toast('Zaznacz kod i skopiuj go ręcznie.', true); }); }
  function button(text, fn, kind) { return el('button', { class: 'btn small' + (kind ? ' ' + kind : ''), type: 'button', text: text, onclick: fn }); }

  // ── The numbers, the prices ──
  function took(d) { state.data = Object.assign({}, state.data, d); draw(); return d; }
  function draw() {
    var d = state.data, s = d.stats;
    $('hb-readonly').hidden = d.canEdit;
    var pay = !d.ready ? 'Płatności nie są jeszcze uruchomione (brak klucza Stripe) – w aplikacji działa tylko darmowa próba i kody.' : d.test ? 'Stripe działa w trybie testowym – nikt nie zapłaci naprawdę.' : !d.settings.on ? 'Sprzedaż jest wstrzymana. Darmowa próba i kody działają dalej.' : '';
    said('hb-pay', pay);
    var box = $('hb-stats');
    box.textContent = '';
    [[s.sub, 'subskrypcje', 'odnawiają się co miesiąc'], [s.bought, 'kupione', 'miesiąc albo rok'], [s.gift, 'z Twojego kodu', 'mają teraz dostęp'], [s.trial, 'na próbie', 'darmowe dni trwają'], [s.over, 'po czasie', 'próba albo dostęp się skończyły']].forEach(function (x) {
      box.appendChild(el('div', { class: 'stat' }, [el('b', { text: String(x[0]) }), el('span', { text: x[1] }), el('small', { text: x[2] })]));
    });
    [].forEach.call(document.querySelectorAll('#hb-settings input, #hb-settings button, #hb-form input, #hb-form select, #hb-form button'), function (n) { n.disabled = !d.canEdit; });
  }
  function fill() {
    var s = state.data.settings;
    ['month', 'sub', 'year'].forEach(function (k) { $('hb-' + k).value = zl(s.prices[k]); });
    $('hb-trial').value = s.trialDays;
    $('hb-on').checked = s.on;
  }
  $('hb-settings').addEventListener('submit', function (event) {
    event.preventDefault();
    var prices = {}, bad = '';
    [['month', '1 miesiąc'], ['sub', 'Subskrypcja'], ['year', '1 rok']].forEach(function (p) { prices[p[0]] = grosze($('hb-' + p[0]).value); if (isNaN(prices[p[0]])) bad = bad || p[1]; });
    said('hb-settings-error', bad ? 'Wpisz cenę „' + bad + '” w złotych, np. 14,99.' : '');
    if (bad) return;
    A.busy($('hb-settings-save'), A.api('PUT', 'boost/settings', { prices: prices, trialDays: Number($('hb-trial').value), on: $('hb-on').checked })).then(function (d) { took(d); fill(); A.toast('Zapisane – aplikacja już to pokazuje.'); }, function (err) { said('hb-settings-error', err.message); });
  });

  // ── A new code ──
  $('hb-days').addEventListener('change', function () { $('hb-own-box').hidden = $('hb-days').value !== 'own'; });
  $('hb-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var days = $('hb-days').value === 'own' ? Number($('hb-own').value) : Number($('hb-days').value);
    if ($('hb-days').value === 'own' && !(days >= 1)) return said('hb-error', 'Wpisz, na ile dni.');
    said('hb-error', '');
    var body = { code: $('hb-code').value.trim(), days: days, people: Number($('hb-people').value || 1), expiresAt: window.HSDates.of($('hb-until')).get(), note: $('hb-note').value, count: Number($('hb-count').value || 1) };
    A.busy($('hb-make'), A.api('POST', 'boost/keys', body)).then(function (d) {
      took(d);
      var made = $('hb-made');
      made.textContent = '';
      made.hidden = false;
      made.appendChild(el('b', { text: d.made.length > 1 ? 'Gotowe – ' + d.made.length + ' kodów:' : 'Gotowe – wyślij ten kod:' }));
      made.appendChild(el('div', { class: 'hb-codes' }, d.made.map(function (k) { return el('code', { class: 'code-big', text: k.code }); })));
      made.appendChild(el('div', { class: 'row' }, [button(d.made.length > 1 ? 'Kopiuj wszystkie' : 'Kopiuj kod', function () { copy(d.made.map(function (k) { return k.code; }).join('\n'), d.made.length > 1 ? 'Kody skopiowane.' : ''); }, 'primary')]));
      $('hb-code').value = $('hb-note').value = '';
      $('hb-count').value = '1';
      gifts.load();
    }, function (err) { said('hb-error', err.message); });
  });

  // ── The lists ──
  function change(node, code, body, done) {
    return A.busy(node, A.api('PUT', 'boost/keys/' + encodeURIComponent(code), body)).then(function (d) { took(d); A.toast(done); return Promise.all([gifts.load(), bought.load()]); }).catch(A.oops);
  }
  function stateOf(k) {
    if (k.blocked) return ['zablokowany', 'bad'];
    if (k.kind === 'bought') return k.sub && k.sub.state === 'active' ? ['subskrypcja', 'ok'] : k.sub && k.sub.state === 'past_due' ? ['płatność nie przeszła', 'bad'] : k.sub && k.sub.state === 'ending' ? ['anulowana', 'gold'] : k.running ? ['działa', 'ok'] : ['skończył się', ''];
    if (k.people > 1) return k.off ? ['wyłączony', ''] : k.used >= k.people ? ['wykorzystany', ''] : k.late ? ['po terminie', ''] : ['czeka na kolejnych', 'ok'];
    return k.until === null ? (k.off ? ['wyłączony', ''] : k.late ? ['po terminie', ''] : ['nikt jeszcze nie wpisał', 'gold']) : k.running ? ['działa', 'ok'] : ['skończył się', ''];
  }
  function facts(k) {
    var out = [];
    if (k.kind === 'gift') out.push(k.days === null ? '' : daysText(k.days), k.people > 1 ? 'wpisało ' + k.used + ' z ' + k.people : '');
    else out.push({ month: '1 miesiąc', year: '1 rok', sub: 'subskrypcja' }[k.plan] || '');
    if (k.until === 0) out.push('dostęp na zawsze');
    else if (k.until) out.push((k.running ? 'do ' : 'skończył się ') + DAY.format(k.until));
    if (k.sub) out.push(k.sub.text + ' / mies., opłacone miesiące: ' + k.sub.payments + ' (razem ' + k.sub.paid + ')');
    if (k.people === 1 || k.kind === 'bought') out.push(k.used ? 'komputery: ' + k.used : '');
    if (k.expiresAt && k.until === null) out.push('do wpisania do ' + DAY.format(k.expiresAt));
    if (k.seen) out.push('ostatnio ' + SHORT.format(k.seen));
    if (k.orders.length) out.push('zamówienie ' + k.orders.join(', '));
    return out.filter(Boolean).join(' · ');
  }
  function item(k) {
    var s = stateOf(k), one = k.kind === 'bought' || k.people === 1;
    var box = el('div', { class: 'row hb-days', hidden: '' }, []);
    var days = el('input', { type: 'number', min: '1', max: '3650', value: '31', inputmode: 'numeric', 'aria-label': 'Ile dni dopisać' });
    box.append(el('span', { class: 'small', text: 'Dopisz dni:' }), days, button('Dopisz', function (e) { change(e.target, k.code, { addDays: Number(days.value) }, 'Dni dopisane.'); }, 'primary'), button('Na zawsze', function (e) {
      A.confirmBox('Dać dostęp na zawsze?', 'Kod ' + k.code + ' nie skończy się już nigdy.', 'Daj na zawsze').then(function (yes) { if (yes) change(e.target, k.code, { forever: true }, 'Dostęp na zawsze.'); });
    }));
    var buttons = [button('Kopiuj', function () { copy(k.code); })];
    if (owner()) {
      if (one && k.until !== 0 && k.days !== 0 && !k.blocked) buttons.push(button('Dopisz dni', function () { box.hidden = !box.hidden; }));
      if (one && k.used) buttons.push(button('Odłącz komputery', function (e) {
        A.confirmBox('Odłączyć komputery?', 'Kod ' + k.code + ' przestanie działać tam, gdzie działa teraz, i będzie można wpisać go od nowa.', 'Odłącz').then(function (yes) { if (yes) change(e.target, k.code, { freePlaces: true }, 'Komputery odłączone.'); });
      }));
      if (k.sub && k.sub.state === 'active') buttons.push(button('Anuluj subskrypcję', function (e) {
        A.confirmBox('Anulować subskrypcję?', 'Stripe nic więcej nie pobierze. Dostęp działa do końca opłaconego miesiąca.', 'Anuluj subskrypcję').then(function (yes) { if (yes) change(e.target, k.code, { cancelSub: true }, 'Subskrypcja anulowana.'); });
      }));
      if (k.kind === 'gift' && !(one && k.until !== null)) buttons.push(button(k.off ? 'Włącz' : 'Wyłącz', function (e) { change(e.target, k.code, { off: !k.off }, k.off ? 'Kod znowu działa.' : 'Nikt nowy już go nie wpisze.'); }));
      if (k.used || k.blocked) buttons.push(button(k.blocked ? 'Odblokuj' : 'Zablokuj', function (e) {
        if (k.blocked) return change(e.target, k.code, { blocked: false }, 'Odblokowany.');
        return A.confirmBox('Zablokować ten kod?', 'Kto ma dostęp z tego kodu, straci go od razu.' + (k.sub && k.sub.state === 'active' ? ' Subskrypcję anuluj osobno, inaczej Stripe dalej będzie pobierać pieniądze.' : ''), 'Zablokuj').then(function (yes) { if (yes) change(e.target, k.code, { blocked: true }, 'Zablokowany.'); });
      }, k.blocked ? '' : 'danger'));
      if (k.kind === 'gift') buttons.push(button('Usuń', function (e) {
        A.confirmBox('Usunąć kod ' + k.code + '?', k.used ? 'Kto ma z niego dostęp, straci go od razu.' : 'Nikt go jeszcze nie wpisał.', 'Usuń').then(function (yes) {
          if (yes) A.busy(e.target, A.api('DELETE', 'boost/keys/' + encodeURIComponent(k.code))).then(function (d) { took(d); A.toast('Usunięty.'); return gifts.load(); }).catch(A.oops);
        });
      }, 'danger'));
    }
    return el('div', { class: 'item code-item' + (s[1] === '' || k.blocked ? ' code-dim' : '') }, [
      el('div', { class: 'row' }, [el('code', { class: 'code-big', text: k.code }), el('span', { class: 'pill' + (s[1] ? ' ' + s[1] : ''), text: s[0] }), k.note ? el('span', { class: 'small', text: k.note }) : null]),
      el('div', { class: 'muted small', text: facts(k) }),
      el('div', { class: 'row' }, buttons), box,
    ]);
  }
  var list = function (id, route, empty, hint) {
    return A.pager({ box: $(id), size: 12, searchFrom: 6, placeholder: hint, empty: empty, fetch: A.served('boost/' + route), row: item });
  };
  var gifts = list('hb-gifts', 'gifts', 'Nie masz jeszcze żadnego kodu – zrób pierwszy powyżej.', 'Szukaj po kodzie albo notatce…');
  var bought = list('hb-bought', 'bought', 'Nikt jeszcze nie kupił dostępu.', 'Szukaj po kodzie albo numerze zamówienia…');

  A.tab('boost', function () {
    return A.api('GET', 'boost').then(function (d) { took(d); fill(); return Promise.all([gifts.load(), bought.load()]); });
  });
})();
