/* /admin → „Media”: the creators of the 🎬 Media programme (Discord account, Minecraft nick, accounts on video
   platforms) and their films waiting for the team – approve / reject, the same as the cards on #📋 logi-serwera.
   Uses the helpers admin.js gives (window.HSAdmin); the routes are src/web/mediaadmin.js. */
(function () {
  'use strict';
  var A = window.HSAdmin;
  if (!A || !document.getElementById('tab-media')) return;
  var $ = function (id) { return document.getElementById(id); };
  var el = A.el;
  var PLATFORMS = ['tiktok', 'youtube', 'instagram', 'x', 'twitch', 'kick', 'facebook'];
  var NO_AVATAR = 'https://cdn.discordapp.com/embed/avatars/0.png';
  var state = { data: null, pick: null, editing: null, hits: [], on: -1, asked: 0, timer: null, touched: false };

  var plural = function (n, one, few, many) {
    var t = n % 10, h = n % 100;
    return n === 1 ? one : t >= 2 && t <= 4 && (h < 12 || h > 14) ? few : many;
  };
  function avatar(url) {
    var img = el('img', { class: 'creator-avatar', alt: '', width: '28', height: '28', referrerpolicy: 'no-referrer' });
    img.src = url || NO_AVATAR;
    img.addEventListener('error', function () { img.src = NO_AVATAR; }, { once: true });
    return img;
  }
  function empty(text) { return el('p', { class: 'empty', text: text }); }
  var MATCH = { yes: 'ok', no: 'bad', unknown: 'warn', noaccount: 'warn', unregistered: 'warn' };

  // ── Loading ──
  function load() {
    return A.api('GET', 'media').then(draw);
  }
  A.tab('media', load);

  function draw(d) {
    state.data = d;
    var count = $('media-count');
    var pending = (d.pending || []).length;
    count.hidden = !pending;
    count.textContent = String(pending);
    $('media-setup').hidden = d.connected && d.roleReady;
    $('media-setup').textContent = !d.connected ? 'Bot nie jest połączony z Discordem – lista pokaże się, gdy wróci.' : 'Na serwerze nie ma jeszcze rangi 🎬 Media – bot zrobi ją sam przy następnym starcie po „Wdróż”.';
    $('media-waiting').hidden = !d.waiting;
    if (d.waiting) $('media-waiting').textContent = 'Nagrody za ' + d.waiting.monthName + ' czekają, aż sprawdzicie jeszcze ' + d.waiting.pending + ' ' + plural(d.waiting.pending, 'film', 'filmy', 'filmów') + ' z tego miesiąca. Najpóźniej ' + d.waiting.day + '. dnia o ' + d.waiting.hour + ':00 bot rozda nagrody bez nich.';
    $('media-pending-count').textContent = pending ? pending + ' ' + plural(pending, 'czeka', 'czekają', 'czeka') : '';
    drawList($('media-pending'), d.pending, filmItem, 'Nic nie czeka – każdy film z #📹 filmy-media jest sprawdzony.');
    $('media-month-title').textContent = 'Twórcy – ' + (d.monthName || 'ten miesiąc');
    $('media-month-note').textContent = d.connected ? 'Do nagrody (Hammer+ na ' + d.plusDays + ' dni i ' + d.hammers + ' młotków) trzeba ' + d.min + ' zatwierdzonych filmów w miesiącu – twórcom piszemy tylko „' + d.weekly + ' filmy tygodniowo”. Nagrody za ' + (d.previous ? d.previous.monthName : 'poprzedni miesiąc') + (d.previous && d.previous.paid ? ' są już rozdane.' : ' bot rozda 1. dnia o 12:00, gdy wszystko będzie sprawdzone.') : '';
    var creators = d.creators || [];
    $('media-creators-count').textContent = creators.length ? creators.length + ' ' + plural(creators.length, 'twórca', 'twórców', 'twórców') : '';
    drawList($('media-creators'), creators, creatorItem, 'Nie ma jeszcze twórców Media. Dodaj pierwszego w formularzu wyżej – po tickecie 🎬 Media.');
    drawList($('media-recent'), d.recent, filmItem, 'Jeszcze nic nie sprawdzono.');
  }
  function drawList(box, items, row, none) {
    box.textContent = '';
    if (!items || !items.length) { box.appendChild(empty(none)); return; }
    items.forEach(function (x) { box.appendChild(row(x)); });
  }

  // ── A film ──
  var STATUS = { pending: ['warn', '⏳ czeka'], ok: ['ok', '✅ zatwierdzony'], no: ['bad', '❌ odrzucony'], gone: ['', '🗑️ post usunięty'] };
  function filmItem(f) {
    var st = STATUS[f.status] || STATUS.pending;
    var head = el('div', { class: 'media-film-head' }, [
      avatar(f.avatar),
      el('span', { class: 'creator-who' }, [el('b', { text: f.name || f.user }), el('span', { class: 'muted small', text: (f.mc ? 'Minecraft: ' + f.mc + ' · ' : '') + (f.at ? A.when(f.at) : f.monthName) })]),
      el('span', { class: 'pill ' + st[0], text: st[1] }),
    ]);
    var link = el('a', { class: 'media-link', href: f.url, target: '_blank', rel: 'noopener noreferrer' }, [
      el('span', { class: 'creator-label st-' + (f.platform || 'none'), text: f.platformName || 'Film' }),
      el('span', { class: 'media-url', text: f.link }),
    ]);
    var match = el('div', { class: 'media-match ' + (MATCH[f.match.result] || 'warn'), text: f.match.text });
    var who = f.status === 'ok' || f.status === 'no' ? el('div', { class: 'muted small', text: (f.status === 'ok' ? 'Zatwierdził(a) ' : 'Odrzucił(a) ') + (f.byName || 'zespół') + (f.decidedAt ? ' · ' + A.when(f.decidedAt) : '') }) : null;
    var buttons = [];
    if (!f.locked && f.status === 'pending') {
      buttons.push(el('button', { class: 'btn small primary', type: 'button', text: '✅ Zatwierdź', onclick: function (e) { decide(f, 'ok', e.currentTarget); } }));
      buttons.push(el('button', { class: 'btn small danger', type: 'button', text: '❌ Odrzuć', onclick: function (e) { decide(f, 'no', e.currentTarget); } }));
    } else if (!f.locked && f.status === 'ok') {
      buttons.push(el('button', { class: 'btn small', type: 'button', text: 'Jednak odrzuć', onclick: function (e) { decide(f, 'no', e.currentTarget); } }));
    } else if (!f.locked && f.status === 'no') {
      buttons.push(el('button', { class: 'btn small', type: 'button', text: 'Jednak zatwierdź', onclick: function (e) { decide(f, 'ok', e.currentTarget); } }));
    }
    if (f.status !== 'gone') buttons.push(el('a', { class: 'btn small', href: f.url, target: '_blank', rel: 'noopener noreferrer', text: 'Otwórz film ↗' }));
    if (f.locked && f.status !== 'gone') buttons.push(el('span', { class: 'muted small', text: 'Miesiąc rozliczony' }));
    return el('div', { class: 'item media-film st-' + f.status }, [head, link, match, who, buttons.length ? el('div', { class: 'row' }, buttons) : null]);
  }
  function decide(f, status, button) {
    var box = button.closest('.item');
    box.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
    A.api('POST', 'media/films/' + f.id, { status: status }).then(function (d) {
      A.toast(status === 'ok' ? 'Film zatwierdzony – liczy się do nagrody.' : 'Film odrzucony – nie liczy się.');
      draw(d);
    }).catch(function (err) {
      box.querySelectorAll('button').forEach(function (b) { b.disabled = false; });
      A.oops(err);
    });
  }

  // ── A creator ──
  function creatorItem(c) {
    var min = (state.data && state.data.min) || 7;
    var ok = c.month.ok;
    var bar = el('div', { class: 'progress media-progress', role: 'img', 'aria-label': ok + ' z ' + min + ' zatwierdzonych filmów' }, [el('div'), el('span', { text: ok + ' / ' + min + ' zatwierdzonych' + (c.month.pending ? ' · ' + c.month.pending + ' czeka' : '') + (c.month.no ? ' · ' + c.month.no + ' odrzuconych' : '') })]);
    bar.firstChild.style.setProperty('width', Math.min(100, Math.round((ok / min) * 100)) + '%');
    if (ok >= min) bar.classList.add('done');
    var accounts = Object.keys(c.accounts || {}).map(function (k) {
      return el('span', { class: 'pill media-acc-pill' }, [el('span', { class: 'creator-label st-' + k, text: platformName(k) }), ' @' + c.accounts[k]]);
    });
    var flags = [];
    if (!c.registered) flags.push(el('span', { class: 'pill warn', title: 'Ma rangę 🎬 Media, ale nie wpisano jego kont – bot nie sprawdzi linków. Kliknij „Wpisz konta”.', text: 'brak kont w panelu' }));
    if (c.registered && !c.hasRole) flags.push(el('span', { class: 'pill warn', title: c.onServer ? 'Nie ma rangi 🎬 Media – nie może wrzucać filmów ani dostać nagrody. „Edytuj” → „Zapisz” da ją z powrotem.' : 'Tej osoby nie ma na serwerze.', text: c.onServer ? 'bez rangi 🎬 Media' : 'nie ma go na serwerze' }));
    var prev = c.previous || {};
    var prevText = state.data && state.data.previous ? state.data.previous.monthName + ': ' + prev.ok + ' zatw.' + (prev.paid === 'sent' ? ' · kod wysłany' : prev.paid === 'closed' ? ' · zamknięte priv – kod w Kody-prezenty' : prev.paid === 'reminded' ? ' · bez nagrody' : '') : '';
    return el('div', { class: 'item media-creator' + (state.editing === c.id ? ' plan-editing' : '') }, [
      el('div', { class: 'media-film-head' }, [
        avatar(c.avatar),
        el('span', { class: 'creator-who' }, [el('b', { text: c.name || c.id }), el('span', { class: 'muted small', text: (c.mc ? 'Minecraft: ' + c.mc : 'bez nicku Minecraft') + (c.note ? ' · ' + c.note : '') })]),
      ].concat(flags)),
      bar,
      accounts.length ? el('div', { class: 'row media-accs' }, accounts) : null,
      el('div', { class: 'row' }, [
        el('button', { class: 'btn small', type: 'button', text: c.registered ? 'Edytuj' : 'Wpisz konta', onclick: function () { edit(c); } }),
        c.registered ? el('button', { class: 'btn small danger', type: 'button', text: 'Usuń z Media', onclick: function () { remove(c); } }) : null,
        prevText ? el('span', { class: 'muted small right', text: prevText }) : null,
      ]),
    ]);
  }
  function platformName(k) {
    var p = ((state.data && state.data.platforms) || []).filter(function (x) { return x.key === k; })[0];
    return p ? p.name : k;
  }
  function remove(c) {
    A.confirmBox('Usunąć ' + (c.name || 'twórcę') + ' z Media?', 'Jego konta znikną z panelu, a bot zabierze mu rangę 🎬 Media (kanał z filmami i nagroda). Zatwierdzone filmy zostają w historii.', 'Usuń z Media').then(function (yes) {
      if (!yes) return;
      return A.api('DELETE', 'media/creators/' + c.id + '?role=1').then(function (d) {
        A.toast(d.role === 'taken' ? 'Usunięto – ranga 🎬 Media zabrana.' : 'Usunięto z Media.');
        if (state.editing === c.id) reset();
        draw(d);
      });
    }).catch(A.oops);
  }

  // ── The form ──
  function pick(m) {
    state.pick = m;
    $('media-chosen').hidden = !m;
    $('media-searchbox').hidden = Boolean(m);
    results(null);
    if (!m) { $('media-search').value = ''; return; }
    $('media-chosen-name').textContent = m.name || m.id;
    $('media-chosen-user').textContent = m.username ? '@' + m.username : 'ID ' + m.id;
    var img = $('media-chosen-avatar');
    img.src = m.avatar || NO_AVATAR;
  }
  function results(list, query) {
    var box = $('media-results');
    box.textContent = '';
    state.hits = list || [];
    state.on = -1;
    $('media-search').setAttribute('aria-expanded', list ? 'true' : 'false');
    box.hidden = !list;
    if (!list) return;
    if (!list.length) { box.appendChild(el('div', { class: 'creator-empty', text: 'Nikogo o nicku „' + query + '” na serwerze. Sprawdź pisownię – albo wklej ID konta.' })); return; }
    list.forEach(function (m, i) {
      box.appendChild(el('button', { class: 'creator-hit', type: 'button', role: 'option', id: 'media-hit-' + i, onclick: function () { pick(m); } }, [
        avatar(m.avatar), el('span', { class: 'creator-who' }, [el('b', { text: m.name || m.id }), el('span', { class: 'muted small', text: m.username ? '@' + m.username : 'ID ' + m.id })]),
      ]));
    });
  }
  function move(step) {
    var hits = $('media-results').querySelectorAll('.creator-hit');
    if (!hits.length) return;
    state.on = (state.on + step + hits.length) % hits.length;
    hits.forEach(function (h, i) { h.classList.toggle('on', i === state.on); });
    $('media-search').setAttribute('aria-activedescendant', hits[state.on].id);
  }
  $('media-search').addEventListener('input', function () {
    var q = $('media-search').value.trim().replace(/^@/, '');
    clearTimeout(state.timer);
    if (q.length < 2) { results(null); return; }
    state.timer = setTimeout(function () {
      var asked = ++state.asked;
      A.api('GET', 'media/members?q=' + encodeURIComponent(q)).then(function (r) {
        if (asked === state.asked && $('media-search').value.trim().replace(/^@/, '') === q) results(r.members || [], q);
      }).catch(function (err) { if (asked === state.asked) { results(null); A.toast(err.message, true); } });
    }, 220);
  });
  $('media-search').addEventListener('keydown', function (event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); move(event.key === 'ArrowDown' ? 1 : -1); }
    else if (event.key === 'Enter' && !$('media-results').hidden && state.hits.length) { event.preventDefault(); pick(state.hits[Math.max(0, state.on)]); }
    else if (event.key === 'Escape') results(null);
  });
  $('media-search').addEventListener('blur', function () { setTimeout(function () { if (!document.activeElement || !document.activeElement.classList.contains('creator-hit')) results(null); }, 150); });
  $('media-chosen-clear').addEventListener('click', function () { pick(null); $('media-search').focus(); });

  function edit(c) {
    state.editing = c.id;
    pick({ id: c.id, name: c.name, username: null, avatar: c.avatar });
    $('media-chosen-clear').hidden = true; // the account of a creator being edited stays (remove and add again to move it)
    $('media-mc').value = c.mc || '';
    $('media-note').value = c.note || '';
    PLATFORMS.forEach(function (k) { $('media-acc-' + k).value = c.accounts && c.accounts[k] ? '@' + c.accounts[k] : ''; });
    $('media-role').checked = true;
    $('media-form-title').textContent = c.registered ? 'Edytuj twórcę – ' + (c.name || c.id) : 'Wpisz konta – ' + (c.name || c.id);
    $('media-save').textContent = 'Zapisz zmiany';
    $('media-cancel').hidden = false;
    $('media-error').hidden = true;
    if (state.data) draw(state.data);
    $('media-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('media-acc-tiktok').focus({ preventScroll: true });
  }
  function reset() {
    state.editing = null;
    $('media-form').reset();
    $('media-role').checked = true;
    pick(null);
    $('media-chosen-clear').hidden = false;
    $('media-form-title').textContent = 'Nowy twórca Media';
    $('media-save').textContent = 'Zapisz twórcę';
    $('media-cancel').hidden = true;
    $('media-error').hidden = true;
  }
  $('media-cancel').addEventListener('click', function () { reset(); if (state.data) draw(state.data); });
  $('media-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var err = $('media-error');
    err.hidden = true;
    if (!state.pick) { err.textContent = 'Wybierz konto Discord twórcy – wpisz jego nick i kliknij go na liście.'; err.hidden = false; $('media-search').focus(); return; }
    var accounts = {};
    PLATFORMS.forEach(function (k) { var v = $('media-acc-' + k).value.trim(); if (v) accounts[k] = v; });
    var body = { discord: state.pick.id, mc: $('media-mc').value.trim(), accounts: accounts, note: $('media-note').value.trim(), role: $('media-role').checked };
    A.busy($('media-form'), A.api('POST', 'media/creators', body)).then(function (d) {
      var role = { given: ' Dostał(a) rangę 🎬 Media.', missing: ' Rangi 🎬 Media jeszcze nie ma na serwerze.', none: ' Tej osoby nie ma na serwerze – rangi nie dało się dać.', failed: ' Nie udało się dać rangi 🎬 Media – sprawdź uprawnienia bota.' }[d.role] || '';
      A.toast((d.added ? 'Twórca dodany.' : 'Zapisano zmiany.') + role, d.role === 'failed' || d.role === 'none');
      reset();
      draw(d);
    }).catch(function (e) { err.textContent = e.message; err.hidden = false; });
  });

  // Decisions made on Discord show up here too: the open tab asks again every 30 s (lists only – the form stays).
  setInterval(function () {
    if (A.current() !== 'media' || document.hidden || document.querySelector('dialog[open]')) return;
    load().catch(function () { /* the next round tries again */ });
  }, 30000);
})();
