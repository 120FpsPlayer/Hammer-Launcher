/* /admin → „Przedmioty” (src/web/thingsadmin.js): every thing of the launcher in one place. „Daj graczom” – a thing, młotki
   or Hammer+ for everybody, for the ones who play, for chosen nicknames, also for whoever comes until a day; what was given,
   with „Cofnij”; „Prezent na start” – the switch for what every new player gets; the titles to earn and what each asks for (OG: until when one has to sign in); every thing with its price,
   its dates, Hammer+ and who has it; one player's things. Prices and dates are saved by the Sklep's own routes. Only the
   owner changes anything – the server checks it too. Uses the helpers admin.js gives (window.HSAdmin). */
(function () {
  'use strict';
  var A = window.HSAdmin;
  var $ = function (id) { return document.getElementById(id); };
  if (!A || !$('things-give')) return;
  var el = A.el;
  var T = A.things;
  var D = window.HSDates;
  var data = null;
  var give = { keys: [], shelf: '', query: '', seq: 0, timer: null };
  var all = { key: null, shelf: '', query: '', filter: '' };
  var opened = {}; // „Kto dostał” of a rozdanie: open or not
  var titleOpen = null;
  var pl = function (n) { return Number(n).toLocaleString('pl-PL'); };
  var word = function (n, one, few, many) { var last = n % 10, tens = n % 100; return n === 1 ? one : last >= 2 && last <= 4 && (tens < 12 || tens > 14) ? few : many; };
  var people = function (n) { return pl(n) + ' ' + word(n, 'osoba', 'osoby', 'osób'); };
  var moment = function (ms) {
    return new Date(ms).toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'long', year: 'numeric' }) + ', ' + new Date(ms).toLocaleTimeString('pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit' });
  };
  var day = function (ms) { return new Date(ms).toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'long', year: 'numeric' }); };
  var canEdit = function () { return Boolean(data && data.canEdit); };
  var thingOf = function (key) { return ((data && data.things) || []).find(function (t) { return t.key === key; }) || null; };
  var btn = function (text, onclick, cls) { return el('button', { class: 'btn small' + (cls ? ' ' + cls : ''), type: 'button', text: text, onclick: onclick }); };
  /** A date field with the panel's calendar, made here. */
  function dateField(label, value, opts) {
    var input = el('input', { type: 'datetime-local' });
    if (opts && opts.future) { input.setAttribute('data-dt-future', ''); input.setAttribute('data-dt-quick', ''); }
    var box = el('label', {}, [label, input, opts && opts.hint ? el('span', { class: 'hint', text: opts.hint }) : null]);
    var field = D.attach(input) || D.of(input);
    field.set(value || null);
    return { box: box, get: function () { return field.get(); }, set: function (v) { field.set(v); }, input: input };
  }
  /**
   * „Wyślij też powiadomienie na ekran”: the box, the owner's own title and words, and what the note will look like
   * (as the launcher's src/renderer/note.html draws it). value: { title, text } | null; words(): what the present holds, for the
   * note's own sentence when nothing is typed.
   */
  function noteField(value, words) {
    var on = el('input', { type: 'checkbox', class: 'things-notify-on' });
    var title = el('input', { type: 'text', class: 'things-notify-title', placeholder: 'Masz prezent!', autocomplete: 'off' });
    var text = el('input', { type: 'text', class: 'things-notify-text', placeholder: 'np. Wesołych świąt! Kliknij i odbierz.', autocomplete: 'off' });
    var t = el('b', { class: 'things-note-title' });
    var b = el('span', { class: 'things-note-body' });
    var late = el('p', { class: 'small things-why', hidden: '' });
    var more = el('div', { class: 'things-notify-more' }, [
      el('div', { class: 'fields two' }, [
        el('label', {}, ['Tytuł powiadomienia', title, el('span', { class: 'hint', text: 'Do 30 znaków. Puste = „Masz prezent!”' })]),
        el('label', {}, ['Wiadomość', text, el('span', { class: 'hint', text: 'Do 120 znaków. Puste = launcher sam napisze, co gracz dostał.' })]),
      ]),
      el('div', { class: 'things-note-stage' }, [
        el('span', { class: 'muted small', text: 'Tak to zobaczy gracz – w rogu ekranu, także nad grą:' }),
        el('div', { class: 'things-note', role: 'img' }, [el('span', { class: 'things-note-mark', 'aria-hidden': 'true', text: '🎁' }), el('span', { class: 'things-note-words' }, [el('span', { class: 'things-note-brand', text: 'Hammer Launcher' }), t, b])]),
      ]),
      el('p', { class: 'muted small', text: 'Dostanie je każdy, kto ma włączony launcher – także w tle i podczas gry. Kto ma włączonych Znajomych, zobaczy je w kilka sekund, reszta w ciągu 10 minut. Kto ma wyłączony komputer – gdy znów włączy launcher.' }),
      late,
    ]);
    var look = function () {
      var l = (data && data.limits.notify) || { title: 30, text: 120 };
      title.maxLength = l.title;
      text.maxLength = l.text;
      more.hidden = !on.checked;
      t.textContent = title.value.trim() || 'Masz prezent!';
      var list = words();
      b.textContent = text.value.trim() || (list.length ? 'Czeka na Ciebie: ' + list.slice(0, 2).join(', ') + (list.length > 2 ? ' i jeszcze ' + (list.length - 2) : '') + '. Kliknij, żeby zobaczyć.' : 'Kliknij, żeby zobaczyć, co dostałeś(-aś).');
      late.hidden = !(data && data.notifyWaits);
      late.textContent = data && data.notifyWaits ? '⚠️ Powiadomienie pokazuje dopiero Hammer Launcher ' + data.notifyFrom + ', a opublikowany jest starszy. Do tego czasu gracze zobaczą samo okienko w launcherze.' : '';
    };
    var set = function (v) { on.checked = Boolean(v); title.value = (v && v.title) || ''; text.value = (v && v.text) || ''; look(); };
    [on, title, text].forEach(function (x) { x.addEventListener('input', look); x.addEventListener('change', look); });
    var box = el('div', { class: 'stack-tight' }, [el('label', { class: 'check' }, [on, el('span', {}, [' Wyślij też powiadomienie na ekran ', el('span', { class: 'muted small', text: '– w tle i nad grą, z Twoją wiadomością' })])]), more]);
    set(value);
    return { box: box, look: look, set: set, get: function () { return on.checked ? { title: title.value.trim(), text: text.value.trim() } : null; } };
  }
  /** Everything again after a change – the answer of a change carries it whole. */
  function took(r) { data = r; draw(); return r; }
  var reload = function () { return A.reload('przedmioty'); };

  // ───────────── „Daj graczom” ─────────────
  var who = function () { var r = document.querySelector('input[name="things-who"]:checked'); return r ? r.value : 'all'; };
  var dt = function (id) { return D.of($(id)); };
  function parts() {
    var out = give.keys.map(function (key) { return { type: 'thing', key: key }; });
    var hammers = Number($('things-hammers').value);
    if (hammers > 0) out.push({ type: 'hammers', amount: hammers });
    if ($('things-plus').value !== '') out.push({ type: 'plus', days: Number($('things-plus').value) });
    return out;
  }
  /** What a set gives, in words – as the launcher will say it. */
  function wordsOf(list) {
    return list.map(function (p) {
      if (p.type === 'hammers') return '+' + pl(p.amount) + ' ' + word(p.amount, 'młotek', 'młotki', 'młotków');
      if (p.type === 'plus') return p.days ? 'Hammer+ na ' + pl(p.days) + ' ' + (p.days === 1 ? 'dzień' : 'dni') : 'Hammer+ na zawsze';
      return (thingOf(p.key) || {}).label || '';
    }).filter(Boolean);
  }
  var note = noteField(null, function () { return wordsOf(parts()); });
  $('things-notify').appendChild(note.box);
  function form() {
    var type = who();
    var w = { type: type };
    if (type === 'active') w.days = Number($('things-days').value);
    if (type === 'before') w.before = dt('things-before').get();
    if (type === 'nicks') w.nicks = $('things-nicks').value;
    return { parts: parts(), who: w, until: type === 'nicks' ? null : dt('things-until').get(), name: $('things-name').value.trim(), text: $('things-text').value.trim(), quiet: !$('things-loud').checked, notify: note.get() };
  }
  var fail = function (text) { $('things-error').textContent = text || ''; $('things-error').hidden = !text; };
  /** What is missing in the form – or null. */
  function wrong(f) {
    if (!f.parts.length) return 'Wybierz, co chcesz dać: rzecz, młotki albo Hammer+.';
    if (f.who.type === 'active' && !(f.who.days >= 1 && f.who.days <= data.limits.days)) return 'Wpisz, z ilu ostatnich dni (od 1 do ' + data.limits.days + ').';
    if (f.who.type === 'before' && !f.who.before) return 'Wybierz datę, przed którą gracz musiał się zalogować.';
    if (f.who.type === 'nicks' && !f.who.nicks.trim()) return 'Wpisz nick Minecraft.';
    return null;
  }
  function drawParts() {
    var box = $('things-parts');
    box.textContent = '';
    give.keys.forEach(function (key) {
      var t = thingOf(key);
      if (!t) return;
      box.appendChild(el('span', { class: 'things-chip' }, [T.picture(t), el('b', { text: t.label }), el('button', { type: 'button', 'aria-label': 'Usuń: ' + t.label, title: 'Usuń', text: '×', onclick: function () { give.keys = give.keys.filter(function (k) { return k !== key; }); drawParts(); drawPick(); effect(); } })]));
    });
    if (!give.keys.length) box.appendChild(el('span', { class: 'muted small', text: 'Jeszcze nic. Dodaj rzecz, wpisz młotki albo wybierz Hammer+.' }));
  }
  function drawPick() {
    if ($('things-pick').hidden) return;
    var free = data.things.filter(function (t) { return !(t.limited && t.limited.state !== 'runs') && !(t.item && (t.item.left === 0 || t.item.state === 'expired')); });
    T.shelves($('things-pick-shelves'), free, give.shelf, function (id) { give.shelf = id; drawPick(); $('things-pick-list').scrollTop = 0; });
    var box = $('things-pick-list');
    var at = box.scrollTop;
    var list = T.list(free, give.shelf, give.query);
    box.textContent = '';
    list.forEach(function (t) {
      var on = give.keys.indexOf(t.key) >= 0;
      box.appendChild(T.tile(t, on, (on ? 'Usuń: ' : 'Dodaj: ') + t.label, function () {
        if (on) give.keys = give.keys.filter(function (k) { return k !== t.key; });
        else if (give.keys.length < data.limits.parts) give.keys.push(t.key);
        else { A.toast('Najwyżej ' + data.limits.parts + ' rzeczy w jednym rozdaniu.', true); return; }
        drawParts(); drawPick(); effect();
      }));
    });
    if (!list.length) box.appendChild(T.none(give.query));
    box.scrollTop = at;
  }
  function drawWho() {
    var type = who();
    $('things-days-row').hidden = type !== 'active';
    $('things-before-row').hidden = type !== 'before';
    $('things-nicks-row').hidden = type !== 'nicks';
    $('things-until-row').hidden = type === 'nicks';
  }
  /** What will happen, said by the server before anything does – a moment after the last change. */
  function effect() {
    clearTimeout(give.timer);
    fail('');
    note.look();
    var out = $('things-effect');
    var f = form();
    if (!canEdit() || wrong(f)) { out.hidden = true; give.seq += 1; return; }
    var seq = ++give.seq;
    give.timer = setTimeout(function () {
      A.api('POST', 'things/drops/preview', f).then(function (p) {
        if (seq !== give.seq) return;
        out.textContent = '';
        var lines = [['🎁', p.people - p.had > 0 ? 'Od razu dostanie to ' + people(p.people - p.had) + ' (' + p.whoText + ').' : 'Teraz nikt nic nie dostanie' + (p.people ? ' – wszyscy już to mają.' : '.')]];
        if (p.had && p.people > p.had) lines.push(['✅', people(p.had) + ' już to ma – nic się nie zdubluje.']);
        if (p.hammers) lines.push(['🔨', 'Razem to ' + pl(p.hammers) + ' młotków.']);
        if (p.until) lines.push(['🆕', 'Do ' + moment(p.until) + ' dostanie to też każdy nowy gracz, który pasuje do wyboru.']);
        p.short.forEach(function (s) { lines.push(['⚠️', '„' + s.name + '” ma tylko ' + s.left + ' ' + word(s.left, 'sztukę', 'sztuki', 'sztuk') + ' – dostaną ją najstarsi gracze, dla reszty nie wystarczy.', 'warn']); });
        if (p.missing.length) lines.push(['⚠️', 'Nie ma takich kont Minecraft: ' + p.missing.join(', ') + '.', 'warn']);
        if (p.plus) lines.push(['💎', 'Dni Hammer+ doliczą się do tych, które ktoś już ma. Hammer+ nie zabierzesz potem przez „Cofnij”.']);
        var late = give.keys.map(thingOf).filter(function (t) { return t && t.waits; });
        if (late.length) lines.push(['🚀', 'Będzie to widać dopiero w Hammer Launcherze ' + late[0].waits + '. Na koncie zapisze się od razu.', 'warn']);
        lines.forEach(function (l) { out.appendChild(el('li', { class: l[2] || '' }, [el('span', { 'aria-hidden': 'true', text: l[0] }), el('span', { text: l[1] })])); });
        out.hidden = false;
      }, function (err) { if (seq === give.seq) { out.hidden = true; fail(err.message); } });
    }, 350);
  }
  function clear() {
    give.keys = [];
    $('things-give').reset();
    note.set(null);
    dt('things-until').set(null);
    dt('things-before').set(null);
    $('things-pick').hidden = true;
    $('things-pick-open').setAttribute('aria-expanded', 'false');
    fail('');
    drawParts(); drawWho(); effect();
  }
  /** Another part of the tab fills the form: „Daj wszystkim” at a thing, „Daj coś” at a player. */
  function fill(keys, nick) {
    clear();
    give.keys = keys;
    if (nick) {
      document.querySelector('input[name="things-who"][value="nicks"]').checked = true;
      $('things-nicks').value = nick;
    }
    drawParts(); drawWho(); effect();
    if (!keys.length) openPick(true);
    A.reveal($('things-give'), { block: 'start', behavior: 'smooth' });
  }
  function openPick(on) {
    $('things-pick').hidden = !on;
    $('things-pick-open').setAttribute('aria-expanded', String(on));
    drawPick();
  }
  $('things-pick-open').addEventListener('click', function () { openPick($('things-pick').hidden); });
  $('things-pick-search').addEventListener('input', function () { give.query = $('things-pick-search').value; drawPick(); $('things-pick-list').scrollTop = 0; });
  ['things-pick-search', 'things-search'].forEach(function (id) { $(id).addEventListener('keydown', function (event) { if (event.key === 'Enter') event.preventDefault(); }); });
  $('things-who').addEventListener('change', function () { drawWho(); effect(); });
  ['things-hammers', 'things-days', 'things-nicks'].forEach(function (id) { $(id).addEventListener('input', effect); });
  ['things-plus', 'things-until', 'things-before'].forEach(function (id) { $(id).addEventListener('change', effect); $(id).addEventListener('input', effect); });
  $('things-clear').addEventListener('click', clear);
  $('things-give').addEventListener('submit', function (event) {
    event.preventDefault();
    var f = form();
    var why = wrong(f);
    if (why) { fail(why); return; }
    fail('');
    var target = event.target;
    A.busy(target, A.api('POST', 'things/drops/preview', f).then(function (p) {
      if (p.missing.length) throw new Error('Nie ma takich kont Minecraft: ' + p.missing.join(', ') + '. Popraw nicki.');
      return A.confirmBox('Dać teraz: ' + p.words + '?', 'Dostanie to ' + people(p.people - p.had) + (p.until ? ', a do ' + moment(p.until) + ' także nowi gracze' : '') + (f.notify ? '. Kto ma włączony launcher, dostanie też powiadomienie na ekran' : '') + '. Rzeczy i młotki możesz potem zabrać przyciskiem „Cofnij”.', 'Daj teraz').then(function (yes) {
        if (!yes) return null;
        return A.api('POST', 'things/drops', f).then(function (r) {
          clear();
          took(r);
          A.toast(r.done.failed ? 'Dostało ' + people(r.done.people) + ', a u ' + r.done.failed + ' się nie udało: ' + (r.done.why || 'spróbujemy, gdy wejdą do launchera') + '.' : r.done.people ? 'Gotowe! Dostało ' + people(r.done.people) + '.' : 'Zapisane – dostaną nowi gracze.', Boolean(r.done.failed));
          $('things-drops').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        });
      });
    })).catch(function (err) { fail(err.message); });
  });

  // ───────────── What was given ─────────────
  var STATE = { done: ['Rozdane', 'ok'], open: ['Trwa', 'gold'], over: ['Zakończone', ''], undone: ['Cofnięte', 'bad'] };
  function change(d, body, said) { return A.api('PUT', 'things/drops/' + d.id, body).then(function (r) { took(r); A.toast(said); }); }
  function dropRow(d) {
    var facts = ['dostało ' + people(d.people), d.had ? people(d.had) + ' już miało' : '', d.failed ? 'nie udało się: ' + d.failed : '', d.notify ? '🔔 z powiadomieniem' : '', d.by && d.by.name ? d.by.name : '', A.when(d.at)].filter(Boolean).join(' · ');
    var rows = null;
    if (opened[d.id]) {
      var list = el('div', { class: 'stack-tight' });
      rows = el('div', { class: 'code-owners' }, [list]);
      opened[d.id].state = opened[d.id].state || { q: '', page: 1 };
      var LABEL = { given: 'dostał(a)', had: 'już miał(a)', failed: 'nie udało się', taken: 'zabrane' };
      A.pager({ box: list, size: 20, searchFrom: 21, state: opened[d.id].state, fetch: A.served('things/drops/' + d.id + '/people'), emptyClass: 'muted small', empty: 'Nikt jeszcze tego nie dostał.',
        row: function (p) { return el('div', { class: 'row' }, [el('b', { text: p.nick || p.mc.slice(0, 8) }), el('span', { class: 'grow muted small', text: LABEL[p.status] + ' · ' + A.when(p.at) + (p.why ? ' · ' + p.why : '') })]); } }).load().catch(A.oops);
    }
    var editor = null;
    if (opened[d.id + ':edit'] && canEdit()) {
      var until = dateField('Nowi gracze dostają do kiedy', d.state === 'open' ? d.until : null, { future: true, hint: 'Puste = nowi już nie dostają.' });
      var name = el('input', { type: 'text', maxlength: '60', value: d.name });
      var text = el('input', { type: 'text', maxlength: '200', value: d.text });
      var loud = el('input', { type: 'checkbox' });
      loud.checked = !d.quiet;
      var bell = noteField(d.notify, function () { return d.parts; });
      editor = el('div', { class: 'fields things-edit' }, [
        el('div', { class: 'fields two' }, [el('label', {}, ['Nazwa prezentu', name]), el('label', {}, ['Kilka słów', text])]),
        d.who.type === 'nicks' ? null : until.box,
        el('label', { class: 'check' }, [loud, el('span', { text: ' Pokazuj okienko w launcherze' })]),
        bell.box,
        el('div', { class: 'row' }, [btn('Zapisz', function () {
          var body = { name: name.value, text: text.value, quiet: !loud.checked, notify: bell.get() };
          if (d.who.type !== 'nicks') body.until = until.get();
          opened[d.id + ':edit'] = false;
          change(d, body, 'Zapisane.').catch(A.oops);
        }, 'primary'), btn('Anuluj', function () { opened[d.id + ':edit'] = false; drawDrops(); })]),
      ]);
    }
    return el('div', { class: 'item things-drop ' + d.state, 'data-id': d.id }, [
      el('div', { class: 'row' }, [el('span', { class: 'title', text: d.name }), el('span', { class: 'pill ' + STATE[d.state][1], text: STATE[d.state][0] })]),
      el('div', { class: 'things-gave' }, d.parts.map(function (p) { return el('span', { class: 'pill', text: p }); })),
      el('div', { class: 'small', text: 'Dla: ' + d.whoText + (d.state === 'open' && d.until ? ' · nowi gracze do ' + moment(d.until) + ' (' + D.until(d.until) + ')' : '') }),
      el('div', { class: 'muted small', text: facts }),
      d.why ? el('div', { class: 'small things-why', text: '⚠️ ' + d.why + ' Spróbujemy jeszcze raz, gdy gracz wejdzie do launchera.' }) : null,
      el('div', { class: 'row' }, [
        btn('Kto dostał (' + (d.people + d.had + d.failed) + ')', function () { opened[d.id] = opened[d.id] ? null : {}; drawDrops(); }),
        d.welcome && d.state === 'open' ? btn('Zmień w „Prezent na start”', function () { A.reveal($('nowi-form'), { block: 'start', behavior: 'smooth' }); }) : null,
        canEdit() && d.state !== 'undone' && !d.welcome ? btn('Edytuj', function () { opened[d.id + ':edit'] = !opened[d.id + ':edit']; drawDrops(); }) : null,
        canEdit() && d.state === 'open' && !d.welcome ? btn('Zakończ teraz', function () { change(d, { end: true }, 'Nowi gracze już tego nie dostaną.').catch(A.oops); }) : null,
        canEdit() && d.state !== 'undone' && !(d.welcome && d.state === 'open') ? btn('Cofnij', function () {
          A.confirmBox('Cofnąć „' + d.name + '”?', 'Zabierzemy to, co dało to rozdanie: ' + d.parts.join(', ') + '. ' + (d.hammers ? 'Z młotków wróci tyle, ile gracz jeszcze ma. ' : '') + (d.plus ? 'Hammer+ zostaje. ' : '') + 'Kto miał rzecz wcześniej, dalej ją ma.', 'Cofnij rozdanie').then(function (yes) {
            if (!yes) return null;
            return A.api('DELETE', 'things/drops/' + d.id).then(function (r) { took(r); A.toast('Cofnięte – zabrano od ' + r.undone.people + ' ' + (r.undone.people === 1 ? 'osoby' : 'osób') + '.'); });
          }).catch(A.oops);
        }, 'danger') : null,
      ]),
      editor, rows,
    ]);
  }
  var dropPager = A.pager({ box: $('things-drops'), size: 6, row: dropRow, placeholder: 'Szukaj rozdania…', searchFrom: 7, empty: 'Jeszcze nic nie rozdałeś.', text: function (d) { return [d.name, d.text, d.parts, d.whoText]; } });
  function drawDrops() {
    dropPager.set(data.drops);
    var open = data.drops.filter(function (d) { return d.state === 'open'; }).length;
    $('things-drops-count').textContent = data.drops.length ? 'razem ' + data.drops.length + (open ? ' · trwa: ' + open : '') : '';
  }

  // ───────────── „Prezent na start” ─────────────
  var start = { keys: [], shelf: '', query: '', was: '', shown: null };
  function startParts() {
    var out = [];
    if ($('nowi-plus').value !== '') out.push({ type: 'plus', days: Number($('nowi-plus').value) });
    var hammers = Number($('nowi-hammers').value);
    if (hammers > 0) out.push({ type: 'hammers', amount: hammers });
    return out.concat(start.keys.map(function (key) { return { type: 'thing', key: key }; }));
  }
  var startNote = noteField(null, function () { return wordsOf(startParts()); });
  $('nowi-notify').appendChild(startNote.box);
  var startBody = function () { return { on: $('nowi-on').checked, parts: startParts(), name: $('nowi-name').value.trim(), text: $('nowi-text').value.trim(), notify: startNote.get() }; };
  var startFail = function (text) { $('nowi-error').textContent = text || ''; $('nowi-error').hidden = !text; };
  /** The days in the list, and one of a set that is not there (an offer of 45 days). */
  function plusValue(select, days) {
    var v = days === null || days === undefined ? '' : String(days);
    if (![].some.call(select.options, function (o) { return o.value === v; })) select.insertBefore(el('option', { value: v, text: v + ' dni' }), select.lastChild);
    select.value = v;
  }
  function startFill(parts) {
    var one = function (type) { return parts.find(function (p) { return p.type === type; }) || null; };
    plusValue($('nowi-plus'), one('plus') ? one('plus').days : null);
    $('nowi-hammers').value = one('hammers') ? String(one('hammers').amount) : '';
    start.keys = parts.filter(function (p) { return p.type === 'thing'; }).map(function (p) { return p.key; });
  }
  function startLook() {
    var on = $('nowi-on').checked;
    $('nowi-on-text').textContent = on ? 'Włączony' : 'Wyłączony';
    var saved = Boolean(data && data.welcome.on);
    $('nowi-state').textContent = on !== saved ? (on ? 'Włączy się po zapisaniu' : 'Wyłączy się po zapisaniu') : on ? 'Działa' : 'Wyłączony';
    $('nowi-state').className = 'pill ' + (on !== saved ? 'gold' : on ? 'ok' : '');
    var box = $('nowi-parts');
    box.textContent = '';
    startParts().forEach(function (p) {
      var t = p.type === 'thing' ? thingOf(p.key) : null;
      if (p.type === 'thing' && !t) return;
      box.appendChild(el('span', { class: 'things-chip' }, [t ? T.picture(t) : el('span', { 'aria-hidden': 'true', text: p.type === 'plus' ? '💎' : '🔨' }), el('b', { text: wordsOf([p])[0] }),
        el('button', { type: 'button', 'aria-label': 'Usuń: ' + wordsOf([p])[0], title: 'Usuń', text: '×', onclick: function () {
          if (p.type === 'plus') $('nowi-plus').value = '';
          else if (p.type === 'hammers') $('nowi-hammers').value = '';
          else start.keys = start.keys.filter(function (k) { return k !== p.key; });
          startLook(); startPick();
        } })]));
    });
    if (!box.children.length) box.appendChild(el('span', { class: 'muted small', text: 'Jeszcze nic. Wybierz dni Hammer+, wpisz młotki albo dodaj rzecz.' }));
    startNote.look();
    $('nowi-dirty').hidden = JSON.stringify(startBody()) === start.was;
    $('nowi-undo').hidden = $('nowi-dirty').hidden;
    startFail('');
  }
  function startPick() {
    if ($('nowi-pick').hidden) return;
    var free = data.things.filter(function (t) { return !(t.limited && t.limited.state !== 'runs') && !(t.item && (t.item.left === 0 || t.item.state === 'expired')); });
    T.shelves($('nowi-pick-shelves'), free, start.shelf, function (id) { start.shelf = id; startPick(); $('nowi-pick-list').scrollTop = 0; });
    var box = $('nowi-pick-list');
    var at = box.scrollTop;
    var list = T.list(free, start.shelf, start.query);
    box.textContent = '';
    list.forEach(function (t) {
      var on = start.keys.indexOf(t.key) >= 0;
      box.appendChild(T.tile(t, on, (on ? 'Usuń: ' : 'Dodaj: ') + t.label, function () {
        if (on) start.keys = start.keys.filter(function (k) { return k !== t.key; });
        else if (startParts().length < data.limits.parts) start.keys.push(t.key);
        else { A.toast('Najwyżej ' + data.limits.parts + ' rzeczy w jednym prezencie.', true); return; }
        startLook(); startPick();
      }));
    });
    if (!list.length) box.appendChild(T.none(start.query));
    box.scrollTop = at;
  }
  /** The form as it is saved (again) – unless the owner is in the middle of changing it. */
  function drawStart(again) {
    var w = data.welcome;
    var ed = canEdit();
    [].forEach.call($('nowi-form').querySelectorAll('input, select, button'), function (x) { x.disabled = !ed; });
    $('nowi-count').textContent = w.people ? 'Dostało go już ' + people(w.people) + (w.last ? ', ostatnio ' + A.when(w.last) : '') + '.' + (w.on && w.now && w.now.failed ? ' ⚠️ U ' + w.now.failed + ' się nie udało: ' + w.now.why : '') : w.on ? 'Czeka na pierwszego nowego gracza.' : 'Jeszcze nikt go nie dostał.';
    var sel = $('nowi-offer');
    sel.textContent = '';
    sel.appendChild(el('option', { value: '', text: 'wybierz…' }));
    data.offers.forEach(function (o) { sel.appendChild(el('option', { value: o.id, text: o.name })); });
    $('nowi-offer-row').hidden = !data.offers.length;
    if (!again && start.shown && !$('nowi-dirty').hidden) { startPick(); return; }
    start.shown = true;
    $('nowi-on').checked = w.on;
    $('nowi-name').value = w.name === 'Prezent na start' ? '' : w.name;
    $('nowi-text').value = w.text;
    startNote.set(w.notify);
    startFill(w.parts);
    start.was = JSON.stringify(startBody());
    startLook(); startPick();
  }
  $('nowi-form').addEventListener('input', function (event) { if (event.target.id === 'nowi-pick-search') { start.query = event.target.value; startPick(); $('nowi-pick-list').scrollTop = 0; } else if (event.target.id !== 'nowi-offer') startLook(); });
  $('nowi-pick-search').addEventListener('keydown', function (event) { if (event.key === 'Enter') event.preventDefault(); });
  $('nowi-pick-open').addEventListener('click', function () { var on = $('nowi-pick').hidden; $('nowi-pick').hidden = !on; $('nowi-pick-open').setAttribute('aria-expanded', String(on)); startPick(); });
  $('nowi-offer').addEventListener('change', function () {
    var o = data.offers.find(function (x) { return x.id === $('nowi-offer').value; });
    $('nowi-offer').value = '';
    if (!o) return;
    startFill(o.parts);
    startLook(); startPick();
    A.toast('Wzięte z oferty „' + o.name + '”. Możesz jeszcze coś zmienić, potem kliknij „Zapisz”.');
  });
  $('nowi-undo').addEventListener('click', function () { drawStart(true); });
  $('nowi-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var b = startBody();
    if (b.on && !b.parts.length) { startFail('Wybierz, co dostaje nowy gracz: Hammer+, młotki albo rzecz.'); return; }
    startFail('');
    A.busy(event.target, A.api('PUT', 'things/welcome', b).then(function (r) {
      data = r;
      drawStart(true);
      draw();
      A.toast(b.on ? 'Zapisane. Każdy nowy gracz dostanie: ' + wordsOf(b.parts).join(', ') + '.' : 'Zapisane. Prezent na start jest wyłączony.');
    })).catch(function (err) { startFail(err.message); });
  });

  // ───────────── Titles to earn ─────────────
  var TITLE_STATE = { on: ['Do zdobycia', 'ok'], over: ['Czas minął', ''], off: ['Wyłączony', ''] };
  function titleForm(t) {
    var need = t.unit ? el('input', { type: 'number', min: '1', max: String(t.max), step: '1', value: String(t.need), inputmode: 'numeric' }) : null;
    var before = t.before ? dateField('Zalogowani w launcherze przed', t.before, { hint: 'Standardowo: ' + day(t.standardBefore) + '. Dostaje go każdy, kto pierwszy raz zalogował się przed tą datą.' }) : null;
    var until = dateField('Do kiedy można go zdobyć (opcjonalnie)', t.until && t.state === 'on' ? t.until : null, { future: true, hint: 'Puste = bez końca. Po tej dacie mają go tylko ci, którzy zdążyli.' });
    var off = el('input', { type: 'checkbox' });
    off.checked = t.off;
    var keep = el('input', { type: 'checkbox' });
    keep.checked = true;
    var said = el('p', { class: 'small things-said', 'aria-live': 'polite' });
    var body = function () {
      var b = { until: until.get(), off: off.checked, keep: keep.checked };
      if (need) b.need = Number(need.value);
      if (before) b.before = before.get();
      return b;
    };
    var seq = 0, timer = null;
    var look = function () {
      clearTimeout(timer);
      var mine = ++seq;
      timer = setTimeout(function () {
        A.api('POST', 'things/titles/' + t.id + '/preview', body()).then(function (r) {
          if (mine !== seq) return;
          said.textContent = 'Teraz ma go ' + people(r.had) + ', po zapisaniu: ' + people(r.after) + '.' + (r.lost ? ' Straci go ' + people(r.lost) + '!' : r.kept ? ' ' + people(r.kept) + ' nie spełnia nowego warunku, ale zatrzyma tytuł.' : '');
          said.classList.toggle('bad', Boolean(r.lost));
        }, function (err) { if (mine === seq) { said.textContent = err.message; said.classList.add('bad'); } });
      }, 300);
    };
    var f = el('form', { class: 'fields things-edit', novalidate: '' }, [
      need ? el('label', {}, ['Ile ' + t.unit, need, el('span', { class: 'hint', text: 'Standardowo: ' + pl(t.standard) })]) : null,
      before ? before.box : null, until.box,
      el('label', { class: 'check' }, [off, el('span', { text: ' Nikt nowy nie może go już zdobyć' })]),
      el('label', { class: 'check' }, [keep, el('span', { text: ' Kto już go ma, zatrzymuje go' })]),
      said,
      el('div', { class: 'row' }, [el('button', { class: 'btn small primary', type: 'submit', text: 'Zapisz' }), btn('Anuluj', function () { titleOpen = null; drawTitles(); }), t.changed ? btn('Przywróć jak było na początku', function () { send({ reset: true, keep: keep.checked }); }) : null]),
    ]);
    function send(b) {
      A.busy(f, A.api('PUT', 'things/titles/' + t.id, b)).then(function (r) { titleOpen = null; took(r); A.toast('Tytuł „' + t.name + '” zapisany – ma go ' + people(r.change.after) + '.'); }).catch(function (err) { said.textContent = err.message; said.classList.add('bad'); });
    }
    f.addEventListener('submit', function (event) { event.preventDefault(); send(body()); });
    f.addEventListener('input', look);
    f.addEventListener('change', look);
    look();
    return f;
  }
  function titleRow(t) {
    var thing = thingOf(t.key);
    return el('div', { class: 'item things-title ' + t.state, 'data-id': t.id }, [
      el('div', { class: 'partner-row' }, [
        el('span', { class: 'item-thumb look plate' }, [thing ? T.picture(thing) : el('span', { class: 'gw-pic icon', text: '🏷️' })]),
        el('div', { class: 'grow stack-tight' }, [
          el('div', { class: 'row' }, [el('span', { class: 'title', text: t.name }), el('span', { class: 'pill ' + TITLE_STATE[t.state][1], text: TITLE_STATE[t.state][0] }), t.changed ? el('span', { class: 'pill gold', text: 'zmieniony' }) : null]),
          el('div', { class: 'small', text: t.how }),
          el('div', { class: 'muted small', text: 'zdobyło ' + people(t.earned) + (t.denied ? ' · zabrany: ' + t.denied : '') }),
        ]),
      ]),
      el('div', { class: 'row' }, [
        canEdit() ? btn(titleOpen === t.id ? 'Zwiń' : 'Zmień warunek i datę', function () { titleOpen = titleOpen === t.id ? null : t.id; drawTitles(); }) : null,
        canEdit() ? btn('🎁 Daj wszystkim', function () { fill([t.key]); }) : null,
        btn('Kto ma', function () { openThing(t.key); }),
      ]),
      titleOpen === t.id && canEdit() ? titleForm(t) : null,
    ]);
  }
  function drawTitles() {
    var box = $('things-titles');
    box.textContent = '';
    data.titles.forEach(function (t) { box.appendChild(titleRow(t)); });
  }

  // ───────────── Every thing ─────────────
  var FILTERS = {
    limited: function (t) { return Boolean(t.limited); },
    plus: function (t) { return t.plus; },
    noplus: function (t) { return !t.plus && !t.item; },
    own: function (t) { return t.own; },
    off: function (t) { return !t.price; },
    none: function (t) { return !t.owners; },
  };
  function openThing(key) {
    all.key = key;
    drawAll();
    A.reveal($('things-all'), { block: 'start', behavior: 'smooth' });
  }
  var save = function (promise, said) { return promise.then(function () { return reload(); }).then(function () { A.toast(said); }); };
  /** The dates of a thing: a limited edition of the Sklep's catalogue, or an item's own „od – do”. */
  function dates(t) {
    var item = t.item || null;
    var now = Date.now();
    var win = item ? { from: item.startsAt, until: item.expiresAt } : t.limited || {};
    var from = dateField('Od kiedy (opcjonalnie)', win.from > now ? win.from : null, { future: true, hint: 'Puste = od zaraz' });
    var until = dateField('Do kiedy można ją zdobyć', win.until > now ? win.until : null, { future: true, hint: item ? 'Puste = bez końca' : 'Puste = zawsze' });
    var over = Boolean(win.until && win.until <= now);
    var out = el('input', { type: 'checkbox' });
    out.checked = true;
    var plus = !item && t.plus ? el('label', { class: 'check' }, [out, el('span', { text: ' Wyjmij z Hammer+ (rzeczy z datą Hammer+ nie pożycza – kto nosi ją dzięki Hammer+, będzie musiał ją kupić)' })]) : null;
    var put = function (body) { return item ? A.api('PUT', 'codes/items/' + item.id, body) : A.api('PUT', 'shop/limited', Object.assign({ key: t.key }, body)); };
    var set = function () {
      if (!until.get() && !item) {
        if (!t.limited) return Promise.reject(new Error('Wybierz, do kiedy można ją zdobyć.'));
        return save(put({ clear: true }), 'Bez daty – to znowu zwykła rzecz.');
      }
      return save(put(item ? { startsAt: from.get(), expiresAt: until.get() } : { from: from.get(), until: until.get(), outOfPlus: Boolean(plus && out.checked) }), 'Data zapisana.');
    };
    return el('fieldset', { class: 'stack' }, [
      el('legend', { text: 'Data' }),
      over ? el('p', { class: 'small things-why', text: '⏳ Czas minął ' + moment(win.until) + ' – mają ją tylko ci, którzy zdążyli. Nowa data otworzy ją jeszcze raz.' }) : null,
      el('div', { class: 'fields two' }, [from.box, until.box]), plus,
      el('div', { class: 'row' }, [
        btn('Zapisz datę', function () { set().catch(A.oops); }, 'primary'),
        win.until && !over ? btn('Zakończ teraz', function () {
          A.confirmBox('Zakończyć teraz „' + t.label + '”?', 'Od tej chwili nikt nowy jej nie dostanie. Kto ją ma, zatrzymuje ją.', 'Zakończ teraz').then(function (yes) { return yes ? save(put({ end: true }), 'Zakończone.') : null; }).catch(A.oops);
        }) : null,
        win.until ? btn('Usuń datę', function () { save(put(item ? { startsAt: null, expiresAt: null } : { clear: true }), 'Bez daty.').catch(A.oops); }) : null,
      ]),
    ]);
  }
  function money(t) {
    var price = el('input', { type: 'number', min: '0', step: '1', value: t.own || t.item ? String(t.price == null ? '' : t.price) : '', placeholder: t.item ? 'tylko na kod' : pl(t.price), inputmode: 'numeric' });
    var plus = el('input', { type: 'checkbox' });
    plus.checked = t.plus;
    plus.disabled = Boolean(t.plusFixed || t.plusNever || t.limited);
    return el('fieldset', { class: 'stack' }, [
      el('legend', { text: 'Sklep' }),
      el('label', {}, ['Cena w młotkach', price, el('span', { class: 'hint', text: t.item ? 'Puste = nie ma go w Sklepie, jest tylko na kod.' : 'Puste = cena standardowa, 0 = nie do kupienia.' })]),
      t.item ? null : el('label', { class: 'check' }, [plus, el('span', { text: t.plusFixed ? ' Zawsze w Hammer+' : t.plusNever ? ' Tytuł kosztuje młotki także z Hammer+' : t.limited ? ' Rzeczy z datą Hammer+ nie pożycza' : ' W Hammer+ (dopóki działa)' })]),
      el('div', { class: 'row' }, [btn('Zapisz', function () {
        var value = price.value.trim() === '' ? null : Number(price.value);
        var body = { items: {}, plus: {} };
        body.items[t.key] = value;
        if (!plus.disabled && plus.checked !== t.plus) body.plus[t.key] = plus.checked;
        save(t.item ? A.api('PUT', 'codes/items/' + t.item.id, { price: value }) : A.api('PUT', 'shop/settings', body), 'Zapisane.').catch(A.oops);
      }, 'primary')]),
    ]);
  }
  function owners(t) {
    var list = el('div', { class: 'stack-tight' });
    var box = el('fieldset', { class: 'stack' }, [el('legend', { text: 'Kto ma (' + pl(t.owners) + ')' }), list]); // (the pager puts its search and buttons around the list)
    all.pages = all.pages || {};
    all.pages[t.key] = all.pages[t.key] || { q: '', page: 1 };
    A.pager({ box: list, size: 10, searchFrom: 11, state: all.pages[t.key], fetch: A.served('things/owners?key=' + encodeURIComponent(t.key)), emptyClass: 'muted small', empty: 'Nikt jej jeszcze nie ma.',
      row: function (o) {
        var via = o.via === 'earned' ? 'zdobyty' : o.via === 'item' && !t.item ? 'z kodu ' + o.item.code : '';
        return el('div', { class: 'row' }, [el('b', { text: (o.n ? '#' + o.n + ' ' : '') + (o.nick || o.mc.slice(0, 8)) }), el('span', { class: 'grow muted small', text: [via, o.at ? A.when(o.at) : '', o.until ? 'do ' + A.when(o.until) : ''].filter(Boolean).join(' · ') }), canEdit() ? take(t.key, t.label, o.mc, o.nick, o.via === 'item' ? o.item.id : null, o.via === 'earned') : null]);
      } }).load().catch(A.oops);
    return box;
  }
  function take(key, label, mc, nick, item, earned, then) {
    return btn('Zabierz', function () {
      A.confirmBox('Zabrać „' + label + '” graczowi ' + (nick || mc.slice(0, 8)) + '?', (earned ? 'Straci tytuł i sam już go nie zdobędzie, dopóki mu go nie dasz.' : 'Zniknie z konta i z gry. Młotki za kupioną rzecz nie wracają same – możesz je oddać przez „Daj graczom”.'), 'Zabierz').then(function (yes) {
        if (!yes) return null;
        return A.api('POST', 'things/take', { key: key, mc: mc, item: item || undefined }).then(function () { A.toast('Zabrane.'); return then ? then() : reload(); });
      }).catch(A.oops);
    }, 'danger');
  }
  function drawEditor() {
    var box = $('things-editor');
    var t = thingOf(all.key);
    box.textContent = '';
    box.hidden = !t;
    if (!t) return;
    var ed = canEdit();
    var plate = t.group === 'title';
    box.appendChild(el('div', { class: 'things-head' }, [
      el('div', { class: 'things-pic' + (plate ? ' plate' : '') }, [T.picture(t)]),
      el('div', { class: 'grow stack-tight' }, [
        el('span', { class: 'muted small', text: t.item ? 'Przedmiot na kod · ' + t.item.code : t.groupName }), el('b', { class: 'things-name', text: t.name }),
        el('span', { class: 'small', text: ['ma ' + people(t.owners), t.earned ? 'nie do kupienia – trzeba go zdobyć' : t.price ? pl(t.price) + ' 🔨' : 'nie do kupienia', t.plus ? 'w Hammer+' : '', t.waits ? 'od launchera ' + t.waits : ''].filter(Boolean).join(' · ') }),
      ]),
      el('button', { class: 'btn small', type: 'button', 'aria-label': 'Zamknij', text: '×', onclick: function () { all.key = null; drawAll(); } }),
    ]));
    if (ed) {
      var nick = el('input', { type: 'text', maxlength: '16', placeholder: 'Nick Minecraft', 'aria-label': 'Nick gracza, który ma to dostać', autocomplete: 'off', spellcheck: 'false' });
      var one = el('form', { class: 'row' }, [nick, el('button', { class: 'btn small', type: 'submit', text: 'Daj temu graczowi' })]);
      one.addEventListener('submit', function (event) {
        event.preventDefault();
        if (!nick.value.trim()) { nick.focus(); return; }
        A.busy(event.target, A.api('POST', 'things/drops', { parts: [{ type: 'thing', key: t.key }], who: { type: 'nicks', nicks: nick.value } })).then(function (r) { took(r); A.toast(r.done.people ? 'Gotowe – ' + nick.value.trim() + ' ma „' + t.label + '”.' : r.done.had ? nick.value.trim() + ' już to ma.' : r.done.why || 'Nie udało się.', !r.done.people && !r.done.had); }).catch(A.oops);
      });
      box.appendChild(el('div', { class: 'row things-now' }, [
        btn('🎁 Daj wszystkim', function () { fill([t.key]); }, 'primary'),
        one,
        t.item ? btn('Edytuj wszystko (nazwa, kod, limit…)', function () { window.HSCodes.edit(t.item.id).catch(A.oops); }) : null,
        t.earned ? btn('Zmień warunek i datę', function () { titleOpen = t.key.split('/')[1]; drawTitles(); A.reveal(document.querySelector('.things-title[data-id="' + titleOpen + '"]'), { block: 'center', behavior: 'smooth' }); }) : null,
      ]));
      if (!t.earned) box.appendChild(el('div', { class: 'things-sets' }, [t.plusFixed ? null : dates(t), money(t)]));
    }
    box.appendChild(owners(t));
  }
  function drawAll() {
    var list = data.things.filter(function (t) { return !all.filter || FILTERS[all.filter](t); });
    T.shelves($('things-shelves'), list, all.shelf, function (id) { all.shelf = id; drawAll(); $('things-list').scrollTop = 0; });
    var box = $('things-list');
    var at = box.scrollTop;
    var shown = T.list(list, all.shelf, all.query);
    box.textContent = '';
    shown.forEach(function (t) {
      var tile = T.tile(t, t.key === all.key, 'Otwórz: ' + t.label, function () { all.key = t.key; drawAll(); $('things-editor').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
      tile.appendChild(el('span', { class: 'things-has', title: 'Tyle osób ma tę rzecz', text: '👤 ' + pl(t.owners) }));
      box.appendChild(tile);
    });
    if (!shown.length) box.appendChild(T.none(all.query));
    box.scrollTop = at;
    $('things-count').textContent = shown.length === data.things.length ? pl(shown.length) + ' ' + word(shown.length, 'rzecz', 'rzeczy', 'rzeczy') : pl(shown.length) + ' z ' + pl(data.things.length);
    drawEditor();
  }
  $('things-search').addEventListener('input', function () { all.query = $('things-search').value; drawAll(); $('things-list').scrollTop = 0; });
  $('things-filter').addEventListener('change', function () { all.filter = $('things-filter').value; all.shelf = ''; drawAll(); });

  // ───────────── One player ─────────────
  /** Hammer+ and młotki taken from a player (the owner, 30 December: „żebym mógł komuś zabrać Hammer+ i młotki”). */
  function takeMoney(p) {
    var who = p.account.nick;
    var again = p.subs && p.subs.length ? ' Uwaga: ma działającą subskrypcję „' + p.subs[0] + '” – następna płatność znów to odda. Anuluj ją w Hammer+ → „Oferty i subskrypcje”.' : '';
    var send = function (body, done) {
      return A.api('POST', 'things/take', Object.assign({ mc: p.account.mc, nick: who }, body)).then(function (r) { A.toast(done(r)); return check(who).then(reload); });
    };
    var amount = el('input', { type: 'number', min: '1', max: String(p.hammers), step: '1', inputmode: 'numeric', placeholder: 'ile', 'aria-label': 'Ile młotków zabrać', class: 'things-amount' });
    var hammers = p.hammers > 0 ? el('form', { class: 'row' }, [
      el('span', { class: 'small', text: 'Młotki (' + pl(p.hammers) + ' 🔨)' }), amount,
      el('button', { class: 'btn small danger', type: 'submit', text: 'Zabierz młotki' }),
      btn('Wszystkie', function () { amount.value = String(p.hammers); amount.focus(); }),
    ]) : null;
    if (hammers) hammers.addEventListener('submit', function (event) {
      event.preventDefault();
      var n = Math.min(Number(amount.value), p.hammers);
      if (!(n >= 1) || n !== Math.floor(n)) { amount.focus(); A.toast('Wpisz, ile młotków zabrać.', true); return; }
      A.confirmBox('Zabrać ' + pl(n) + ' 🔨 graczowi ' + who + '?', 'Zostanie mu ' + pl(p.hammers - n) + ' 🔨. To, co już kupił, zostaje.', 'Zabierz').then(function (yes) {
        return yes ? send({ hammers: n }, function (r) { return 'Zabrane: ' + pl(r.taken) + ' 🔨. Zostało ' + pl(r.hammers) + ' 🔨.'; }) : null;
      }).catch(A.oops);
    });
    var plus = p.plus !== null ? el('div', { class: 'row' }, [
      el('span', { class: 'small', text: p.plus === 0 ? 'Hammer+ na zawsze' : 'Hammer+ do ' + day(p.plus * 1000) }),
      btn('Zabierz Hammer+', function () {
        A.confirmBox('Zabrać Hammer+ graczowi ' + who + '?', 'Straci od razu wszystko z Hammer+ i rangę na Discordzie, a jego kod przestanie działać. Rzeczy kupione za młotki zostają. Pieniądze za kupiony Hammer+ nie wracają same.' + again, 'Zabierz Hammer+').then(function (yes) {
          return yes ? send({ plus: true }, function () { return who + ' nie ma już Hammer+.'; }) : null;
        }).catch(A.oops);
      }, 'danger'),
    ]) : null;
    return el('fieldset', { class: 'things-takes' }, [el('legend', { text: 'Zabierz' }), plus, hammers]);
  }
  /** Battle passes of one player: what they hold and where from; one for free, or one taken back. */
  function passes(p) {
    var who = p.account.nick;
    var VIA = { hammers: 'kupiony', offer: 'z oferty', sub: 'z subskrypcji', gift: 'od nas' };
    var send = function (route, body, text) { return A.api('POST', route, Object.assign({ mc: p.account.mc, nick: who }, body)).then(function () { A.toast(text); return check(who); }); };
    var rows = p.passes.map(function (x) {
      return el('div', { class: 'row' }, [
        el('span', { class: 'small', text: 'Sezon ' + x.n + ' „' + x.name + '” – ' + (VIA[x.via] || '') + (x.price ? ' za ' + pl(x.price) + ' 🔨' : x.of ? ' „' + x.of + '”' : '') + ', ' + A.when(x.at) }),
        canEdit() ? btn('Zabierz', function () {
          A.confirmBox('Zabrać battle pass Sezonu ' + x.n + ' graczowi ' + who + '?', 'Złota ścieżka tego sezonu się zamknie. Nagrody, które już odebrał, zostają, a młotki i pieniądze nie wracają same.', 'Zabierz').then(function (yes) {
            return yes ? send('things/take', { pass: x.n }, 'Zabrane.') : null;
          }).catch(A.oops);
        }, 'danger') : null,
      ]);
    });
    if (!rows.length) rows.push(el('span', { class: 'muted small', text: 'Nie ma żadnego.' }));
    var next = p.passNext;
    if (canEdit() && next && !next.full) rows.push(el('div', { class: 'row' }, [btn('🎟️ Daj za darmo: Sezon ' + next.n, function () {
      A.confirmBox('Dać battle pass graczowi ' + who + '?', 'Dostanie złotą ścieżkę Sezonu ' + next.n + ' „' + next.name + '” – bez płacenia.', 'Daj').then(function (yes) {
        return yes ? send('things/pass', {}, who + ' ma battle pass Sezonu ' + next.n + '.') : null;
      }).catch(A.oops);
    })]));
    return el('fieldset', { class: 'things-takes things-passes' }, [el('legend', { text: 'Battle pass' })].concat(rows));
  }
  function drawPlayer(p) {
    var box = $('things-player');
    box.textContent = '';
    box.hidden = false;
    var plus = p.plus === 0 ? 'Hammer+ na zawsze' : p.plus ? 'Hammer+ do ' + day(p.plus * 1000) : 'bez Hammer+';
    box.appendChild(el('div', { class: 'things-head' }, [
      el('div', { class: 'grow stack-tight' }, [
        el('b', { class: 'things-name', text: p.account.nick }),
        el('span', { class: 'small', text: [pl(p.hammers) + ' 🔨', plus, p.known ? 'w launcherze od ' + day(p.known.first) + ', ostatnio ' + A.when(p.known.seen) : 'nie logował(a) się jeszcze w launcherze'].join(' · ') }),
      ]),
      canEdit() ? btn('🎁 Daj coś temu graczowi', function () { fill([], p.account.nick); }, 'primary') : null,
    ]));
    if (canEdit() && (p.hammers > 0 || p.plus !== null)) box.appendChild(takeMoney(p));
    if (p.passes) box.appendChild(passes(p));
    var list = el('div', { class: 'things-owned' });
    p.things.forEach(function (t) {
      var VIA = { earned: 'zdobyty', item: 'z kodu', wallet: '' };
      list.appendChild(el('div', { class: 'things-own' }, [T.picture(t), el('div', { class: 'grow stack-tight' }, [el('b', { class: 'small', text: t.name + (t.n ? ' #' + t.n : '') }), el('span', { class: 'muted small', text: [VIA[t.via], t.at ? A.when(t.at) : '', t.until ? 'do ' + A.when(t.until) : ''].filter(Boolean).join(' · ') })]),
        canEdit() && !t.owner ? take(t.key, t.name, p.account.mc, p.account.nick, null, t.via === 'earned', function () { return check(p.account.nick).then(reload); }) : null]));
    });
    if (!p.things.length) list.appendChild(el('p', { class: 'empty', text: 'Nie ma jeszcze żadnej rzeczy.' }));
    box.appendChild(list);
    // what the player wrote themselves: an engraving, a pet's name – one that should not be there goes with a click
    (p.words || []).forEach(function (w) {
      list.appendChild(el('div', { class: 'things-own words' }, [el('div', { class: 'grow stack-tight' }, [el('b', { class: 'small', text: '„' + w.words + '”' }), el('span', { class: 'muted small', text: w.what + ' · ' + w.thing })]),
        canEdit() ? btn('Usuń ' + w.what, function (event) {
          A.confirmBox('Usunąć „' + w.words + '”?', 'Gracz może wpisać coś innego – dodatek zostaje opłacony.', 'Usuń').then(function (yes) {
            if (!yes) return;
            A.busy(event.target, A.api('POST', 'things/words', { mc: p.account.mc, key: w.key })).then(function () { A.toast('Usunięte.'); return check(p.account.nick); }).catch(A.oops);
          });
        }, 'small') : null]));
    });
    box.appendChild(el('ul', { class: 'things-goals' }, p.titles.filter(function (t) { return !t.done; }).map(function (t) { return el('li', { class: 'small' }, [el('b', { text: t.name }), el('span', { class: 'muted', text: ' ' + t.how + ' (' + pl(t.have) + ' z ' + pl(t.need) + ')' })]); })));
  }
  var check = function (nick) { return A.api('GET', 'things/player?nick=' + encodeURIComponent(nick)).then(drawPlayer); };
  $('things-player-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var nick = $('things-player-nick').value.trim();
    if (!nick) { $('things-player-nick').focus(); return; }
    A.busy(event.target, check(nick)).catch(function (err) { $('things-player').hidden = true; A.oops(err); });
  });

  // ───────────── The tab ─────────────
  function draw() {
    var ed = canEdit();
    $('things-owner').hidden = ed;
    $('things-give').hidden = !ed;
    var p = data.players;
    $('things-players').textContent = 'w launcherze: ' + people(p.all);
    $('things-n-all').textContent = people(p.all);
    $('things-n-active').textContent = '7 dni: ' + pl(p.week) + ' · 30 dni: ' + pl(p.month);
    $('things-n-plus').textContent = people(p.plus);
    $('things-hammers').max = String(data.limits.hammers);
    $('nowi-hammers').max = String(data.limits.hammers);
    [$('things-plus'), $('nowi-plus')].forEach(function (plus) {
      if (plus.options.length) return;
      plus.appendChild(el('option', { value: '', text: 'nie' }));
      data.plusDays.forEach(function (d) { plus.appendChild(el('option', { value: String(d), text: d + ' ' + (d === 1 ? 'dzień' : 'dni') })); });
      plus.appendChild(el('option', { value: '0', text: 'na zawsze' }));
    });
    give.keys = give.keys.filter(thingOf);
    note.look();
    drawParts(); drawPick(); drawWho(); drawDrops(); drawStart(false); drawTitles(); drawAll();
  }
  A.tab('przedmioty', function () { return A.api('GET', 'things').then(took); });
  window.HSThings = { give: fill, open: openThing };
})();
