/* The admin panel: news, Discord announcements, the alert bar, launcher releases, Hammer+, codes (promo / creator codes, items on a code, gift codes), featured servers, partnerships, the launcher's community, the screenshot contests, orders, contact messages, the resets – over /api/admin/. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, props, children) {
    var node = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === 'class') node.className = props[k];
      else if (k === 'text') node.textContent = props[k];
      else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), props[k]); // (as an attribute the page's CSP would block it)
      else node.setAttribute(k, props[k]);
    });
    (children || []).forEach(function (c) { if (c) node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return node;
  }
  // One control room with Hammer AI (/agent): every request says which browser tab sent it – the shared „Dziennik zmian”
  // (src/web/activity.js) then knows this tab made the change and does not refresh it twice.
  var TAB = 'p' + Math.random().toString(36).slice(2, 12);
  function api(method, route, body) {
    var options = { method: method, credentials: 'same-origin', headers: { accept: 'application/json', 'x-hs-tab': TAB, 'x-hs-from': 'panel' } };
    if (body !== undefined) { options.headers['content-type'] = 'application/json'; options.body = JSON.stringify(body); }
    return fetch('/api/admin/' + route, options).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.status === 401) signedOut();
        if (!res.ok) throw Object.assign(new Error(data.error || 'Coś poszło nie tak. Spróbuj ponownie.'), { status: res.status, data: data });
        if (method !== 'GET' && typeof dirty === 'object') dirty[current] = false; // saved – what was typed is on the server now
        return data;
      });
    });
  }
  /**
   * Signed out while the panel is open (the session ended; „Start od zera” signs everybody out): back to the sign-in
   * instead of errors. folder: after „Start od zera” – where the copy of the data is.
   */
  function signedOut(folder) {
    if ($('panel').hidden && !folder) return; // the sign-in is showing already (the reset's own answer still says where the copy is)
    $('panel').hidden = true;
    $('who').textContent = '';
    $('gate').hidden = false;
    $('gate-login').hidden = false;
    $('gate-title').textContent = folder ? 'Gotowe – start od zera' : 'Zaloguj się ponownie';
    $('gate-text').textContent = folder ? 'Wszyscy zostali wylogowani – także Ty. Zaloguj się ponownie przez Discord.' : 'Twoja sesja się skończyła. Zaloguj się przez Discord, żeby wrócić do panelu.';
    var done = $('gate-done');
    done.textContent = '';
    done.hidden = !folder;
    if (folder) {
      done.appendChild(document.createTextNode('Dane z testów są usunięte. Kopia sprzed resetu jest na serwerze w folderze '));
      done.appendChild(el('code', { text: 'data/' + folder }));
      done.appendChild(document.createTextNode(' – żeby wszystko cofnąć, przy wyłączonym bocie skopiuj z niej oba pliki (db.json i web.json) z powrotem do folderu data.'));
    }
    window.scrollTo(0, 0);
  }
  /* ── Things to give (src/features/giveawayrewards.js looks / things): one way to pick them in „Przedmiot na kod”,
     „Kod-prezent” and the giveaways – shelves named like the launcher's own tabs, a search, small pictures ── */
  var SHELVES = [
    { id: 'title', icon: '🏷️', name: 'Tytuły', kinds: ['title'] },
    { id: 'entrance', icon: '⚡', name: 'Wejścia', kinds: ['entrance'] },
    { id: 'moves', icon: '🚶', name: 'Chód i pozy', kinds: ['walk', 'pose'] },
    { id: 'spray', icon: '🎨', name: 'Graffiti', kinds: ['spray'] },
    { id: 'cape', icon: '🧣', name: 'Peleryny', kinds: ['cape'] },
    { id: 'clothes', icon: '👕', name: 'Ubrania', kinds: ['shirt', 'pants', 'shoes', 'hands'] },
    { id: 'extras', icon: '🎩', name: 'Dodatki', kinds: ['wings', 'hat', 'pet', 'face', 'neck', 'back'] },
    { id: 'glow', icon: '✨', name: 'Poświata', kinds: ['halo', 'aura', 'trail'] },
    { id: 'items', icon: '🗡️', name: 'Skórki przedmiotów', kinds: ['sword', 'pickaxe', 'bow', 'shield', 'axe', 'trident', 'rod'] },
    { id: 'travel', icon: '🐎', name: 'W drodze', kinds: ['elytra', 'boat', 'horse'] },
    { id: 'emote', icon: '💃', name: 'Emotki', kinds: ['emote'] },
    { id: 'other', icon: '🎁', name: 'Inne', kinds: [] }, // a kind added later, until it gets its shelf
    { id: 'item', icon: '🎁', name: 'Przedmioty na kod', kinds: ['item'] },
  ];
  var shelfOf = function (t) { return SHELVES.find(function (s) { return s.kinds.indexOf(t.group) >= 0; }) || SHELVES.find(function (s) { return s.id === 'other'; }); };
  /** The shelves that have something, as buttons with their numbers. */
  function thingShelves(box, things, chosen, pick) {
    box.textContent = '';
    [{ id: '', icon: '', name: 'Wszystko' }].concat(SHELVES).forEach(function (s) {
      var count = s.id ? things.filter(function (t) { return shelfOf(t) === s; }).length : things.length;
      if (count) box.appendChild(el('button', { class: 'btn small', type: 'button', 'data-shelf': s.id, 'aria-pressed': chosen === s.id ? 'true' : 'false', text: (s.icon ? s.icon + ' ' : '') + s.name + ' (' + count + ')', onclick: function () { pick(s.id); } }));
    });
  }
  /** What fits the shelf and every word typed, shelf by shelf. */
  function thingList(things, chosen, query) {
    var words = fold(query).trim().split(/\s+/).filter(Boolean);
    var fits = things.filter(function (t) {
      if (chosen && shelfOf(t).id !== chosen) return false;
      var text = fold([t.label, t.groupName, shelfOf(t).name, t.key, t.earned ? 'zdobywa sie' : '', t.item && t.item.code, t.item && t.item.og ? 'og' : '', t.limited ? 'limitowane' : ''].join(' '));
      return words.every(function (w) { return text.indexOf(w) >= 0; });
    });
    return SHELVES.reduce(function (out, s) { return out.concat(fits.filter(function (t) { return shelfOf(t) === s; })); }, []);
  }
  /** The picture of a thing – a title as its plate, a moving cape by its first frame; its icon when there is none. */
  function thingPicture(t) {
    if (!t.picture) return el('span', { class: 'gw-pic icon', 'aria-hidden': 'true', text: t.icon });
    var plate = t.picture.indexOf('/styl/title_') >= 0;
    var pixels = /\/cape-|\/items\//.test(t.picture);
    return el('img', { class: 'gw-pic' + (plate ? ' plate' : '') + (pixels ? '' : ' smooth') + (t.moving ? ' strip' : ''), src: t.picture, alt: '', loading: 'lazy', width: plate ? '104' : '44', height: '44' });
  }
  function thingMeta(t) {
    if (t.item) return [t.item.typeName, t.item.og ? 'OG' : null, t.item.left !== null ? 'zostało ' + t.item.left : null, t.item.code, limitedText(t)].filter(Boolean).join(' · ');
    // (a title's plate says what it is – beside it only what is not on the plate)
    return [t.group === 'title' ? null : t.groupName, t.moving ? 'ruchoma' : null, t.earned ? 'nie do kupienia' : null, t.price ? Number(t.price).toLocaleString('pl-PL') + ' 🔨' : null, t.waits ? 'od launchera ' + t.waits : null, limitedText(t)].filter(Boolean).join(' · ');
  }
  /** „⏳ do 31.12.2026, 18:00” on a thing with a limited edition (src/web/limited.js) – null without one. */
  function limitedText(t) {
    if (!t.limited) return null;
    var at = function (ms) { return new Date(ms).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
    return t.limited.state === 'over' ? '⏳ edycja zakończona' : '⏳ ' + (t.limited.state === 'waits' ? 'od ' + at(t.limited.from) + ' ' : '') + 'do ' + at(t.limited.until);
  }
  /** One thing to click. on: chosen already. */
  function thingTile(t, on, title, onclick) {
    return el('button', { class: 'gw-thing' + (t.group === 'title' ? ' plated' : '') + (on ? ' on' : ''), type: 'button', 'data-key': t.key, 'aria-pressed': on ? 'true' : 'false', title: title, onclick: onclick }, [
      thingPicture(t), el('span', { class: 'gw-thing-text' }, [el('b', { text: t.name }), el('span', { class: 'muted small', text: thingMeta(t) })]),
    ]);
  }
  function thingNone(query) { return el('p', { class: 'empty', text: query.trim() ? 'Nic nie pasuje do „' + query.trim() + '”.' : 'Brak rzeczy tego rodzaju.' }); }

  var toastTimer = null;
  function toast(text, bad) {
    var t = $('toast');
    t.textContent = text;
    t.className = 'toast' + (bad ? ' bad' : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, bad ? 8000 : 4000);
  }
  var oops = function (err) { toast(err.message, true); };
  function confirmBox(title, text, yes) {
    return new Promise(function (resolve) {
      $('confirm-title').textContent = title;
      $('confirm-text').textContent = text;
      $('confirm-yes').textContent = yes || 'Usuń';
      var box = $('confirm');
      var done = function (answer) { box.close(); $('confirm-yes').onclick = null; $('confirm-no').onclick = null; resolve(answer); };
      $('confirm-yes').onclick = function () { done(true); };
      $('confirm-no').onclick = function () { done(false); };
      box.showModal();
    });
  }
  /** While the request runs the form's button is off (no double clicks). */
  function busy(form, promise) {
    var buttons = form.querySelectorAll('button');
    buttons.forEach(function (b) { b.disabled = true; });
    return promise.then(function (v) { buttons.forEach(function (b) { b.disabled = false; }); return v; }, function (err) { buttons.forEach(function (b) { b.disabled = false; }); throw err; });
  }
  var money = function (amount, currency) {
    try { return new Intl.NumberFormat('pl-PL', { style: 'currency', currency: String(currency || 'eur').toUpperCase() }).format(amount / 100); } catch (e) { return (amount / 100).toFixed(2) + ' ' + currency; }
  };
  var when = function (ms) { return new Date(ms).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
  var megabytes = function (bytes) { return (bytes / 1024 / 1024).toFixed(bytes > 10485760 ? 0 : 1) + ' MB'; };
  var validity = function (exp) { return exp === 0 ? 'na zawsze' : (exp * 1000 < Date.now() ? 'wygasł ' : 'do ') + new Date(exp * 1000).toLocaleDateString('pl-PL'); };
  var me = { level: null };
  var currency = 'eur';

  // ── Pages and search: every list here that grows with time shows one page (the newest first) and can be searched by
  // nick – years of history never make a tab endless. A list the server sends whole is paged here (set); the long ones
  // are paged by the server itself (fetch – src/web/paging.js), so the oldest entries can be found too. ──
  /** Lower case without accents: „lukasz” finds „Łukasz” (= src/web/paging.js fold). */
  function fold(text) { return String(text == null ? '' : text).toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function few(n) { var last = n % 10, tens = n % 100; return n !== 1 && last >= 2 && last <= 4 && (tens < 12 || tens > 14); }
  /** „Strona 2 z 9 · 173 wpisy” – with a search: „· 12 wpisów pasuje”; one page of a search: only „3 wpisy pasują”. */
  function pageInfo(r, searching) {
    var n = r.total;
    var count = n + ' ' + (n === 1 ? 'wpis' : few(n) ? 'wpisy' : 'wpisów') + (searching ? (few(n) ? ' pasują' : ' pasuje') : '');
    return r.pages > 1 ? 'Strona ' + r.page + ' z ' + r.pages + ' · ' + count : count;
  }
  /** ?q=&page=&limit= for a route the server pages. */
  function pageQuery(q, page, size) { return 'q=' + encodeURIComponent(q) + '&page=' + page + '&limit=' + size; }
  /** A route the server pages (it answers { items, total, page, pages }) as a pager's fetch. */
  function served(route) {
    return function (q, page, size) { return api('GET', route + (route.indexOf('?') < 0 ? '?' : '&') + pageQuery(q, page, size)); };
  }
  /**
   * One list in pages, with its search field above it and „← Nowsze” / „Starsze →” below. opts:
   *   box          the <tbody> or the list element the rows go into (the field and the buttons go around it – around
   *                its .table-wrap for a table)
   *   row(item)    → the row's element (or a list of them – a table row and its notes)
   *   size         rows on a page (25 in a table, 20 in a list, fewer for big cards)
   *   cols         a table's columns – the empty row spans them
   *   empty        the sentence when there is nothing at all (or a function → it); emptyClass: its class ('empty')
   *   placeholder  the search field's hint – „Szukaj po nicku…” by default
   *   newest       false: „← Poprzednia” / „Następna →” (a list that is not by time)
   *   text(item)   → what the search looks in – a list given whole: set(items)
   *   fetch(q, page, size) → a promise of { items, total, page, pages } – a list the server pages: load()
   *   state        { q, page } kept by the caller – a list drawn again inside another one keeps its page and search
   *   searchFrom   the search field shows from this many entries on (1 – a list inside a card: more than a page)
   * → { set(items), load(), redraw() (the same page again, as it came), state }
   */
  function pager(opts) {
    var state = opts.state || { q: '', page: 1 };
    if (!opts.box) return { state: state, load: function () { return Promise.resolve(null); }, set: function () { return null; }, redraw: function () { return Promise.resolve(null); } }; // (a tab this site has not got)
    var size = opts.size || 20;
    var whole = []; // set(): the list as it came
    var seq = 0; // the newest request – an older answer that comes later is dropped
    var timer = null;
    var anchor = opts.box.closest('.table-wrap') || opts.box;
    var input = el('input', { type: 'search', class: 'pager-q', placeholder: opts.placeholder || 'Szukaj po nicku…', 'aria-label': opts.placeholder || 'Szukaj po nicku', maxlength: '60', autocomplete: 'off', spellcheck: 'false' });
    input.value = state.q;
    var bar = el('div', { class: 'pager-bar' }, [el('div', { class: 'pager-search' }, [input])]);
    var prev = el('button', { class: 'btn small', type: 'button', text: opts.newest === false ? '← Poprzednia' : '← Nowsze' });
    var next = el('button', { class: 'btn small', type: 'button', text: opts.newest === false ? 'Następna →' : 'Starsze →' });
    var info = el('span', { class: 'pager-info small', 'aria-live': 'polite' });
    var nav = el('div', { class: 'pager-nav', role: 'group', 'aria-label': 'Strony listy' }, [prev, info, next]);
    bar.hidden = true;
    nav.hidden = true;
    anchor.parentNode.insertBefore(bar, anchor);
    anchor.parentNode.insertBefore(nav, anchor.nextSibling);
    function emptyRow(text) {
      if (opts.box.tagName === 'TBODY') return el('tr', {}, [el('td', { colspan: String(opts.cols || 1), class: 'empty', text: text })]);
      return el(/^[OU]L$/.test(opts.box.tagName) ? 'li' : 'p', { class: opts.emptyClass || 'empty', text: text });
    }
    var last = null; // the page drawn last – redraw() draws it again (a row opened or closed) without asking the server
    function draw(r) {
      last = r;
      state.page = r.page;
      opts.box.textContent = '';
      r.items.forEach(function (item) {
        [].concat(opts.row(item)).forEach(function (node) { if (node) opts.box.appendChild(node); });
      });
      if (!r.items.length) opts.box.appendChild(emptyRow(state.q ? 'Nic nie pasuje do „' + state.q + '”.' : typeof opts.empty === 'function' ? opts.empty() : opts.empty || 'Pusto.'));
      bar.hidden = !state.q && r.total < (opts.searchFrom || 1); // nothing to search in yet (a short inner list: only past a page)
      nav.hidden = r.pages <= 1 && !(state.q && r.total); // a search that found something says how much, even on one page
      prev.hidden = next.hidden = r.pages <= 1;
      prev.disabled = r.page <= 1;
      next.disabled = r.page >= r.pages;
      info.textContent = pageInfo(r, Boolean(state.q));
      return r;
    }
    /** set(): this page of the list it has. */
    function local() {
      var words = fold(state.q).split(/\s+/).filter(Boolean);
      var found = !words.length ? whole : whole.filter(function (item) {
        var hay = fold([].concat(opts.text(item)).filter(function (x) { return x != null && x !== ''; }).join(' '));
        return words.every(function (w) { return hay.indexOf(w) !== -1; });
      });
      var pages = Math.max(1, Math.ceil(found.length / size));
      var page = Math.min(Math.max(1, state.page), pages);
      return draw({ items: found.slice((page - 1) * size, page * size), total: found.length, page: page, pages: pages });
    }
    function load() {
      if (!opts.fetch) return Promise.resolve(local());
      var mine = ++seq;
      opts.box.classList.add('pager-busy');
      return opts.fetch(state.q, state.page, size).then(function (r) {
        if (mine !== seq) return r;
        opts.box.classList.remove('pager-busy');
        return draw(r);
      }, function (err) {
        if (mine === seq) opts.box.classList.remove('pager-busy');
        throw err;
      });
    }
    /** After „Starsze →” at the bottom of a long page: back up to the new page's first row. */
    function inView() {
      var top = bar.hidden ? anchor.getBoundingClientRect().top : bar.getBoundingClientRect().top;
      if (top < 72) window.scrollBy(0, top - 84); // (the sticky header is 64 px tall)
    }
    function go(page) {
      state.page = page;
      load().then(inView).catch(oops);
    }
    prev.addEventListener('click', function () { go(state.page - 1); });
    next.addEventListener('click', function () { go(state.page + 1); });
    input.addEventListener('input', function (event) {
      event.stopPropagation(); // a search is not a form being filled in – a change elsewhere still refreshes the tab
      clearTimeout(timer);
      timer = setTimeout(function () {
        var q = input.value.trim();
        if (q === state.q) return;
        state.q = q;
        state.page = 1;
        load().catch(oops);
      }, opts.fetch ? 300 : 120);
    });
    input.addEventListener('keydown', function (event) { if (event.key === 'Enter') event.preventDefault(); });
    return {
      state: state,
      load: load,
      set: function (items) { whole = items || []; return local(); },
      redraw: function () { return opts.fetch && last ? Promise.resolve(draw(last)) : load(); },
    };
  }

  // ── The way through the panel: parts (Launcher, Sklep, Gracze …), the tabs of the open part, a search ──
  // A tab is a section of its own (#tab-<name>) or a few cards of one (data-in: which; the cards say data-view) – a section is
  // loaded once for all its tabs, so a form keeps what is typed while one looks at the tab beside it.
  var loaders = {};
  var extraLoaders = { plus: [] }; // more parts of a tab, from another file (admin-offers.js) – window.HSAdmin.on(tab, fn)
  var current = ''; // the open section
  var view = ''; // the open tab
  var dirty = {}; // a section whose form someone is filling in – a change made elsewhere does not wipe it, it asks first
  var loaded = {}; // the sections whose data has come
  var visited = {}; // the tab last open in each part: the part opens there again
  var nav = $('nav');
  /** What a tab needs is on this page (HammerShop's panel has fewer parts). */
  var tabs = [].slice.call(nav.querySelectorAll('[data-tab]')).filter(function (b) {
    var section = $('tab-' + (b.dataset.in || b.dataset.tab));
    var there = section && (!b.dataset.in || section.querySelector('[data-view="' + b.dataset.tab + '"]'));
    if (!there) b.remove();
    return there;
  });
  function tabOf(name) { return tabs.find(function (b) { return b.dataset.tab === name; }) || null; }
  function sectionOf(name) { var b = tabOf(name); return b ? b.dataset.in || name : name; }
  function partOf(name) { var b = tabOf(name); return b ? b.closest('.nav-sub').dataset.of : ''; }
  function tabsIn(part) { return tabs.filter(function (b) { return b.closest('.nav-sub').dataset.of === part; }); }
  /** A row that scrolls sideways on a phone: the lit one moves to its middle (the row only, never the page). */
  function middle(row, chosen) {
    if (chosen && row.scrollWidth > row.clientWidth) row.scrollLeft += chosen.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - chosen.offsetWidth) / 2;
  }
  function show(name) {
    var section = sectionOf(name);
    var again = section !== current || name === view; // (the tab beside it in the same section: nothing is loaded again)
    if (section !== current) dirty[section] = false;
    current = section;
    view = name;
    $('changed').hidden = true;
    var part = partOf(name);
    visited[part] = name;
    tabs.forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.tab === name)); });
    nav.querySelectorAll('[data-group]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.group === part)); });
    nav.querySelectorAll('.nav-sub').forEach(function (row) { row.hidden = row.dataset.of !== part || tabsIn(part).length < 2; });
    middle($('nav-groups'), nav.querySelector('[data-group="' + part + '"]'));
    var row = nav.querySelector('.nav-sub[data-of="' + part + '"]');
    if (row) middle(row, tabOf(name));
    document.querySelectorAll('.tab').forEach(function (s) { s.hidden = s.id !== 'tab-' + section; });
    var open = $('tab-' + section);
    if (open) open.querySelectorAll('[data-view]').forEach(function (card) { card.classList.toggle('off-view', card.dataset.view !== name); });
    try { history.replaceState(null, '', '#' + name); } catch (e) { /* fine */ }
    nothing();
    if (again && loaders[section]) loaders[section]().then(function () { loaded[section] = true; nothing(); }, oops);
  }
  /** Every card of the open tab is put away for this person (gift codes: only the CEO and the Co-CEO) – then it says so. */
  function nothing() {
    var cards = [].slice.call(document.querySelectorAll('#tab-' + current + ' [data-view="' + view + '"]'));
    $('nav-nothing').hidden = !loaded[current] || !cards.length || cards.some(function (c) { return !c.hidden; });
  }
  /** Something on another tab is to be seen (a form that opens, a list): its tab first, then there. → the node */
  function reveal(node, how) {
    var card = node && node.closest('[data-view]');
    var section = node && node.closest('.tab');
    if (card && card.dataset.view !== view) show(card.dataset.view);
    else if (!card && section && section.id !== 'tab-' + current) show(section.id.slice(4));
    if (node && how) node.scrollIntoView(how);
    return node;
  }
  tabs.forEach(function (b) { b.addEventListener('click', function () { show(b.dataset.tab); }); });
  nav.querySelectorAll('[data-group]').forEach(function (b) {
    var mine = tabsIn(b.dataset.group);
    if (!mine.length) { b.remove(); return; }
    b.addEventListener('click', function () { show(visited[b.dataset.group] || mine[0].dataset.tab); });
  });
  /** A number on a tab (films to check, messages) shows on its part too, so it is seen from everywhere. */
  function countParts() {
    nav.querySelectorAll('[data-group]').forEach(function (b) {
      var sum = tabsIn(b.dataset.group).reduce(function (n, t) { var c = t.querySelector('.count'); return n + (c && !c.hidden ? parseInt(c.textContent, 10) || 0 : 0); }, 0);
      var badge = b.querySelector('.count');
      if (!badge) { if (!sum) return; badge = b.appendChild(el('span', { class: 'count' })); }
      badge.hidden = !sum;
      badge.textContent = sum > 99 ? '99+' : String(sum);
    });
  }
  tabs.forEach(function (b) { var c = b.querySelector('.count'); if (c) new MutationObserver(countParts).observe(c, { attributes: true, childList: true, characterData: true, subtree: true }); });

  /** What stands on a tab, in words: its name, its part, the headings of its cards – for the search and the map on the Pulpit. */
  function headingsOf(name) {
    var section = $('tab-' + sectionOf(name));
    if (!section) return [];
    return [].slice.call(section.querySelectorAll('h2, h3, legend')).filter(function (n) { var card = n.closest('[data-view]'); return !card || card.dataset.view === name; }).map(function (n) { return n.textContent.trim(); }).filter(Boolean);
  }
  function nameOf(b) { return [].slice.call(b.childNodes).filter(function (n) { return n.nodeType === 3; }).map(function (n) { return n.textContent; }).join('').trim(); }
  function partName(part) { var b = nav.querySelector('[data-group="' + part + '"]'); return b ? nameOf(b) : ''; }
  (function search() {
    var field = $('nav-find');
    var hits = $('nav-hits');
    var at = 0;
    function find() {
      var words = fold(field.value).trim().split(/\s+/).filter(Boolean);
      if (!words.length) return [];
      return tabs.map(function (b) {
        var name = nameOf(b);
        var heads = headingsOf(b.dataset.tab);
        var own = fold(name + ' ' + partName(partOf(b.dataset.tab)));
        var all = own + ' ' + fold(heads.join(' '));
        if (!words.every(function (w) { return all.indexOf(w) >= 0; })) return null;
        var head = words.every(function (w) { return own.indexOf(w) >= 0; }) ? '' : heads.find(function (t) { return words.some(function (w) { return fold(t).indexOf(w) >= 0; }); }) || '';
        return { tab: b.dataset.tab, name: name, head: head, rank: fold(name).indexOf(words[0]) === 0 ? 0 : head ? 2 : 1 };
      }).filter(Boolean).sort(function (a, b) { return a.rank - b.rank; }).slice(0, 8);
    }
    function go(tab) { field.value = ''; draw(); field.blur(); show(tab); }
    function draw() {
      var list = find();
      at = Math.min(at, Math.max(0, list.length - 1));
      hits.textContent = '';
      hits.hidden = !field.value.trim();
      list.forEach(function (h, i) {
        hits.appendChild(el('button', { type: 'button', class: i === at ? 'on' : '', 'data-go': h.tab, onmousedown: function (event) { event.preventDefault(); }, onclick: function () { go(h.tab); } }, [
          el('b', { text: h.name }), el('span', { class: 'muted small', text: [partName(partOf(h.tab)), h.head].filter(Boolean).join(' · ') }),
        ]));
      });
      if (!list.length) hits.appendChild(el('p', { class: 'muted small', text: 'Nie ma tego w panelu.' }));
      return list;
    }
    field.addEventListener('input', function () { at = 0; draw(); });
    field.addEventListener('blur', function () { hits.hidden = true; });
    field.addEventListener('focus', function () { if (field.value.trim()) draw(); });
    field.addEventListener('keydown', function (event) {
      var list = find();
      if (event.key === 'Escape') { field.value = ''; draw(); } else if (event.key === 'Enter' && list[at]) { event.preventDefault(); go(list[at].tab); } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        at = (at + (event.key === 'ArrowDown' ? 1 : list.length - 1)) % Math.max(1, list.length);
        draw();
      }
    });
  })();
  /** „Co gdzie jest” on the Pulpit: every part with its tabs, all at once. */
  (function map() {
    var box = $('nav-map');
    if (!box) return;
    nav.querySelectorAll('[data-group]').forEach(function (g) {
      if (g.dataset.group === 'start') return;
      box.appendChild(el('div', { class: 'nav-map-part' }, [el('b', {}, [el('i', { 'aria-hidden': 'true', text: g.querySelector('i').textContent }), partName(g.dataset.group)]), el('div', {}, tabsIn(g.dataset.group).map(function (t) { return el('button', { type: 'button', class: 'link', 'data-go': t.dataset.tab, text: nameOf(t), onclick: function () { show(t.dataset.tab); window.scrollTo({ top: 0 }); } }); }))]));
    });
  })();
  document.querySelectorAll('.tab').forEach(function (section) {
    section.addEventListener('input', function () { dirty[section.id.slice(4)] = true; });
  });

  // ── „Dziennik zmian”: the panel and Hammer AI are one – a change made elsewhere (Hammer AI, another admin, Claude Code)
  // shows up here within seconds: a short note, the list on the Pulpit, and the open tab it touched loads again ──
  function hereOr(tab, other) { return tabOf(tab) ? tab : other; }
  var SOURCE_LABEL = { panel: 'Panel', agent: 'Hammer AI', claude: 'Claude Code', bot: 'Bot' };
  var AREA_TAB = { things: hereOr('daj', 'przedmioty'), seasons: 'sezony', events: 'wydarzenia', codes: 'kody', shop: 'sklep', offers: hereOr('oferty', 'plus'), boost: hereOr('boost', 'plus'), orders: 'zamowienia', discord: 'pulpit', news: 'aktualnosci', alert: 'komunikat', season: 'motyw', releases: 'wersje', plus: 'plus', announcements: 'ogloszenia', messages: 'wiadomosci', partners: 'partnerstwa', media: 'media', featured: 'serwery', community: 'spolecznosc', contests: 'konkursy', votes: 'glosowanie', stats: 'pulpit', premiere: 'pulpit', bot: 'pulpit', tasks: 'pulpit' };
  // Where a line that lives in Hammer AI leads (the owner's page, Hammer Launcher's site): its part of /agent.
  var AREA_AGENT = { tasks: 'claude', bot: 'bot', pings: 'panel' };
  /** Hammer AI is there for this person: the owner, on Hammer Launcher's site. */
  function hasAgent() { return Boolean($('agent-link')) && me && me.level === 'owner'; }
  var journalRev = null;
  function bold(text, parent) {
    String(text).split(/(\*\*[^*]+\*\*)/g).forEach(function (part) {
      if (/^\*\*[^*]+\*\*$/.test(part)) parent.appendChild(el('b', { text: part.slice(2, -2) }));
      else if (part) parent.appendChild(document.createTextNode(part));
    });
    return parent;
  }
  function journalRow(i) {
    var tab = AREA_TAB[i.area];
    var deck = AREA_AGENT[i.area];
    var go = deck ? (hasAgent() ? el('a', { class: 'small', href: '/agent#' + deck, text: 'Hammer AI →' }) : null) : tab && tab !== 'pulpit' && tabOf(tab) ? el('button', { class: 'link small', type: 'button', text: 'otwórz →', onclick: function () { show(tab); } }) : null;
    // the kind of change (shop, codes, streamers…) as a small lit tile, then who made it: the panel, Hammer AI, Claude Code or the bot itself
    return el('li', { class: 'j-' + i.source + ' k-' + i.area }, [
      el('span', { class: 'j-kind', title: i.label || '', 'aria-hidden': 'true', text: i.icon || '•' }),
      el('div', { class: 'j-body' }, [
        bold(i.text, el('div', { class: 'j-text' })),
        el('div', { class: 'j-meta' }, [
          el('span', { class: 'src src-' + i.source, text: SOURCE_LABEL[i.source] || i.source }),
          i.label ? el('span', { class: 'j-label', text: i.label }) : null,
          el('span', { class: 'muted small', text: [i.by && i.by.name, when(i.at)].filter(Boolean).join(' · ') }),
        ]),
      ]),
      go,
    ]);
  }
  // The newest 20 changes; older ones (the journal keeps 200) a page at a time, searched by nick or by what changed.
  var journalPager = $('journal') ? pager({
    box: $('journal'), size: 20, fetch: served('activity'), row: journalRow, emptyClass: 'muted small empty', placeholder: 'Szukaj po nicku albo zmianie…',
    empty: function () { return 'Jeszcze nic się nie zmieniło – tu pojawi się każda zmiana z panelu' + ($('agent-link') ? ', z Hammer AI' : '') + ' i to, co bot zrobił sam.'; },
  }) : null;
  /** The newest changes came: the first page (no search) shows them at once – a page further back stays as it is. */
  function renderJournal() {
    if (journalPager && journalPager.state.page === 1 && !journalPager.state.q) journalPager.load().catch(function () { /* the next tick tries again */ });
  }
  /** A change made elsewhere touched the open tab: load it again – unless someone is typing there, then ask. */
  function touched(name, item) {
    var tab = sectionOf(name);
    if (tab !== current || !loaders[tab]) return;
    var section = $('tab-' + tab);
    // (a list's search field is not a form: the list loads again around what is typed there)
    var typing = dirty[tab] || (section && section.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && !document.activeElement.classList.contains('pager-q'));
    if (typing || document.querySelector('dialog[open]')) {
      $('changed-text').textContent = (SOURCE_LABEL[item.source] || 'Ktoś') + (item.by && item.by.name ? ' (' + item.by.name + ')' : '') + ': nowa zmiana w tej zakładce. Twoje wpisane dane zostały – odśwież, gdy skończysz.';
      $('changed').hidden = false;
      return;
    }
    loaders[tab]().catch(oops);
  }
  function watchJournal() {
    // (the first ask only learns the revision – the list itself is the pager's: a page at a time)
    api('GET', 'activity' + (journalRev === null ? '?limit=1' : '?since=' + journalRev + '&limit=20')).then(function (a) {
      var first = journalRev === null;
      journalRev = a.rev;
      if (first || a.reset) {
        renderJournal();
        return;
      }
      if (!a.items.length) return;
      renderJournal();
      var fresh = a.items.filter(function (i) { return i.tab !== TAB; });
      if (!fresh.length) return;
      toast((SOURCE_LABEL[fresh[0].source] || 'Panel') + (fresh[0].by && fresh[0].by.name ? ' (' + fresh[0].by.name + ')' : '') + ': ' + fresh[0].text.replace(/\*\*/g, ''));
      var tabs = {};
      fresh.forEach(function (i) { if (AREA_TAB[i.area]) tabs[AREA_TAB[i.area]] = i; });
      Object.keys(tabs).forEach(function (tab) { touched(tab, tabs[tab]); });
      if (tabs.messages || tabs.wiadomosci || fresh.some(function (i) { return i.area === 'messages' || i.area === 'community'; })) pollUnread();
    }).catch(function () { /* the next tick tries again */ });
  }
  $('changed-reload').addEventListener('click', function () {
    $('changed').hidden = true;
    dirty[current] = false;
    if (loaders[current]) loaders[current]().catch(oops);
  });

  // ── Pulpit ──
  function chart(id, days) {
    var box = $(id);
    box.textContent = '';
    var max = Math.max.apply(null, days.map(function (d) { return d.value; }).concat([1]));
    days.forEach(function (d) {
      var bar = el('i');
      bar.style.height = Math.round((d.value / max) * 100) + '%';
      box.appendChild(el('div', { class: 'bar', title: d.day + ': ' + d.value }, [el('em', { text: d.value ? String(d.value) : '' }), el('div', { class: 'col' }, [bar]), el('span', { text: d.day.slice(8) })]));
    });
  }
  // „Premiera” (owner, Hammer Launcher's site): the switch and the launch checklist – the start itself is in Hammer AI.
  function premierePulpit() {
    var card = $('premiere-pulpit');
    if (!card || !me || me.level !== 'owner') return;
    fetch('/api/agent/premiere', { credentials: 'same-origin', headers: { accept: 'application/json' } })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (v) {
        if (!v || !v.premiere) return;
        var p = v.premiere;
        // after „Startujemy” the premiere is history: no card, and no „Start od zera” – it would wipe real data now
        var startBox = $('start-box');
        if (startBox) startBox.hidden = Boolean(p.finished);
        if (p.finished) { card.hidden = true; return; }
        card.hidden = false;
        card.classList.toggle('locked', Boolean(p.locked));
        $('pp-badge').className = 'pill ' + (p.locked ? 'warn' : p.openedAt ? 'ok' : '');
        $('pp-badge').textContent = p.locked ? 'pobieranie czeka na start' : p.openedAt ? 'wystartowało' : 'pobieranie otwarte';
        $('pp-title').textContent = p.label ? 'Premiera: ' + p.label + (p.locked ? ' – powiedz Hammer AI „startujemy”, a pobieranie ruszy dla wszystkich.' : p.openedAt ? ' – pobieranie otwarte od ' + new Date(p.openedAt).toLocaleString('pl-PL') + '.' : '') : 'Data premiery nie jest ustawiona.';
        $('pp-go').textContent = p.locked ? 'Start w Hammer AI' : 'Otwórz Hammer AI';
        var list = $('pp-list');
        list.textContent = '';
        (v.checklist || []).forEach(function (c) {
          list.appendChild(el('li', { class: 'pp-' + String(c.ok) }, [el('span', { class: 'pp-mark', text: c.ok === true ? '✓' : c.ok === false ? '✕' : '•' }), el('span', { text: c.label })]));
        });
      })
      .catch(function () { /* the card just stays hidden */ });
  }
  // „Hammer AI” on the Pulpit (owner, Hammer Launcher's site): the bot, Claude Code's tasks, players' reports – one look
  function aiPulpit() {
    var card = $('ai-pulpit');
    if (!card || !me || me.level !== 'owner') return;
    fetch('/api/agent/live', { credentials: 'same-origin', headers: { accept: 'application/json' } })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (v) {
        if (!v) return;
        card.hidden = false;
        var tasks = v.tasks || [];
        var proposals = tasks.filter(function (t) { return t.state === 'proposal'; });
        var open = tasks.filter(function (t) { return ['queued', 'working', 'proposal', 'approved'].indexOf(t.state) >= 0; });
        var r = v.reports || {};
        var bot = v.bot || {};
        $('ai-badge').className = 'pill ' + (proposals.length ? 'warn' : 'ok');
        $('ai-badge').textContent = proposals.length ? proposals.length + ' czeka na Twoją zgodę' : 'nic nie czeka';
        var list = $('ai-facts');
        list.textContent = '';
        var fact = function (label, value, href, state) {
          list.appendChild(el('li', { class: state ? 'f-' + state : '' }, [el('span', { text: label }), el('b', { text: value }), href ? el('a', { class: 'small', href: href, text: '→' }) : el('span')]));
        };
        fact('Bot na serwerze', bot.current ? bot.current.short + ' – ' + bot.current.message : 'wersja nieznana (wgrana z ZIP-a)', '/agent#bot', '');
        fact('Claude Code', open.length ? open.length + ' otwarte · ' + proposals.length + ' z planem do zatwierdzenia' : 'brak otwartych zadań', '/agent#claude', proposals.length ? 'warn' : '');
        proposals.slice(0, 3).forEach(function (t) { fact('  ' + t.id, t.text.split('\n')[0].slice(0, 90), '/agent#claude', 'warn'); });
        fact('Zgłoszenia graczy (24 h)', (r.total || 0) + (r.alerts && r.alerts.length ? ' · ⚠ ' + r.alerts.length + ' alarm(y)' : '') + (r.topics && r.topics[0] ? ' · najczęściej: ' + r.topics[0].label : ''), '/agent#gracze', r.alerts && r.alerts.length ? 'warn' : '');
        var svc = (v.services && v.services.list) || [];
        var down = svc.filter(function (x) { return x.state === 'down' || x.state === 'degraded'; });
        var known = svc.some(function (x) { return x.state === 'ok' || x.state === 'down' || x.state === 'degraded'; });
        fact('Usługi', down.length ? down.map(function (x) { return x.label; }).join(', ') : known ? 'działają' : 'pierwsze sprawdzenie za chwilę', '/status', down.length ? 'bad' : known ? 'ok' : '');
      })
      .catch(function () { /* the card stays hidden */ });
  }
  // „Połączenia” on the Pulpit: Discord, the launcher, Hammer AI and Stripe – a state dot, one sentence, and the one
  // thing to click when something is wrong (src/web/connections.js).
  var LINK_STATE = { ok: 'działa', warn: 'do zrobienia', bad: 'nie działa', off: 'nieużywane' };
  function linkAction(a) {
    if (!a) return null;
    if (a.command) {
      // too big for a button on a web page: the command to type on Discord, one click copies it
      var copy = el('button', { class: 'btn small', type: 'button', text: 'Kopiuj', onclick: function () {
        var done = function () { copy.textContent = 'Skopiowano'; setTimeout(function () { copy.textContent = 'Kopiuj'; }, 2000); };
        try { navigator.clipboard.writeText(a.command).then(done, function () { toast('Zaznacz komendę i skopiuj ją ręcznie.', true); }); } catch (e) { toast('Zaznacz komendę i skopiuj ją ręcznie.', true); }
      } });
      return el('div', { class: 'link-act cmd' }, [el('span', { class: 'muted small', text: a.label || 'Wpisz na Discordzie' }), el('code', { class: 'mono', text: a.command }), copy]);
    }
    if (a.tab) return el('div', { class: 'link-act' }, [el('button', { class: 'btn small primary', type: 'button', text: a.label, onclick: function () { show(a.tab); } })]);
    if (a.href) return el('div', { class: 'link-act' }, [el('a', { class: 'btn small primary', href: a.href, text: a.label })]);
    if (a.post) {
      var go = el('button', { class: 'btn small primary', type: 'button', text: a.label, onclick: function () {
        var c = a.confirm || {};
        confirmBox(c.title || a.label + '?', c.text || '', c.yes || 'Tak').then(function (yes) {
          if (!yes) return;
          go.disabled = true;
          go.textContent = 'Robię to…';
          api('POST', a.post, {}).then(function (r) {
            toast(r.text ? 'Gotowe – ' + r.text.replace(/`/g, '') : 'Gotowe.');
            if (r.connections) renderLinks(r.connections); else linksPulpit();
          }).catch(function (err) { oops(err); linksPulpit(); });
        });
      } });
      return el('div', { class: 'link-act' }, [go]);
    }
    return null;
  }
  function renderLinks(c) {
    var card = $('links-card');
    if (!card || !c || !c.rows) return;
    card.hidden = false;
    var wrong = c.rows.filter(function (r) { return r.state === 'warn' || r.state === 'bad'; });
    var bad = c.rows.some(function (r) { return r.state === 'bad'; });
    $('links-badge').className = 'pill ' + (bad ? 'bad' : wrong.length ? 'warn' : 'ok');
    $('links-badge').textContent = wrong.length ? wrong.length + ' do sprawdzenia' : 'wszystko działa';
    var list = $('links');
    list.textContent = '';
    c.rows.forEach(function (r) {
      list.appendChild(el('li', { class: 'link-row s-' + r.state, 'data-id': r.id }, [
        el('span', { class: 'dot', 'aria-hidden': 'true' }),
        el('div', { class: 'link-body' }, [
          el('div', { class: 'link-head' }, [el('b', { text: r.title }), el('span', { class: 'link-state', text: LINK_STATE[r.state] || '' })]),
          el('p', { class: 'link-text', text: r.text }),
          r.notes && r.notes.length ? el('ul', { class: 'link-notes' }, r.notes.map(function (n) { return el('li', { text: n }); })) : null,
        ]),
        linkAction(r.action),
      ]));
    });
  }
  function linksPulpit() {
    return api('GET', 'connections').then(renderLinks).catch(function () { /* the card stays as it was – the next look tries again */ });
  }
  if ($('links-refresh')) $('links-refresh').addEventListener('click', function () {
    var b = $('links-refresh');
    b.disabled = true;
    linksPulpit().then(function () { b.disabled = false; });
  });
  /* „Kto jest teraz online” (src/web/herenow.js): two lists of nicknames – in a game, and with only the launcher open */
  function forHow(since) {
    var min = Math.floor((Date.now() - since) / 60000);
    return min < 1 ? 'od chwili' : min < 60 ? 'od ' + min + ' min' : 'od ' + Math.floor(min / 60) + ' h ' + (min % 60) + ' min';
  }
  function hereSide(id, part, none) {
    var box = $(id);
    box.querySelector('.pill').textContent = String(part.count);
    var list = box.querySelector('.here-list');
    list.textContent = '';
    part.people.forEach(function (p) {
      var more = [p.client ? 'Hammer Client' : null, p.version ? 'Minecraft ' + p.version : null, p.launcher ? 'launcher ' + p.launcher : null, p.since ? forHow(p.since) : null].filter(Boolean).join(' · ');
      list.appendChild(el('button', {
        class: 'here-who' + (p.client ? ' client' : ''), type: 'button', title: p.unknown ? 'Mojang nie podał jeszcze nicka tego konta' : 'Zobacz gracza ' + p.name,
        onclick: function () {
          if (p.unknown) return;
          reveal($('things-player-form'));
          $('things-player-nick').value = p.name;
          $('things-player-form').requestSubmit();
        },
      }, [el('b', { text: p.unknown ? 'konto ' + p.name + '…' : p.name }), more ? el('small', { text: more }) : null]));
    });
    if (!part.people.length) list.appendChild(el('p', { class: 'muted small', text: part.count ? 'Grają ze starszego launchera, który nie mówi, kto gra (' + part.count + ').' : none }));
    var under = box.querySelector('section > p');
    under.hidden = !(part.unnamed && part.people.length);
    under.textContent = part.unnamed ? 'I jeszcze ' + part.unnamed + ' bez nicka – ze starszego launchera, który nie mówi, kto gra. Po aktualizacji też się tu pokażą.' : '';
  }
  function herePulpit() {
    if (!$('here')) return Promise.resolve();
    return api('GET', 'here').then(function (h) {
      hereSide('here-game', h.game, 'Teraz nikt nie gra.');
      hereSide('here-launcher', h.launcher, 'Teraz nikt nie ma otwartego samego launchera.');
      $('here').hidden = false;
    }).catch(function () { /* the lists stay – the next look tries again */ });
  }
  if ($('here-refresh')) {
    $('here-refresh').addEventListener('click', function () {
      var b = $('here-refresh');
      b.disabled = true;
      herePulpit().then(function () { b.disabled = false; });
    });
    setInterval(function () { if (view === 'pulpit' && !document.hidden && !$('panel').hidden) herePulpit(); }, 30000);
  }
  loaders.pulpit = function () {
    herePulpit();
    premierePulpit();
    aiPulpit();
    linksPulpit();
    return api('GET', 'overview').then(function (o) {
      currency = o.orders.currency;
      var stats = $('stats');
      stats.textContent = '';
      var stat = function (value, label, note) { stats.appendChild(el('div', { class: 'stat' }, [el('b', { text: String(value) }), el('span', { text: label }), note ? el('small', { text: note }) : null])); };
      stat(o.launches.today, 'launcherów dzisiaj', 'różne komputery, które dziś go uruchomiły');
      if (o.here) {
        stat(o.here.game, 'gra teraz w Minecrafta', 'z Hammer Client: ' + o.here.client + ' · nicki niżej');
        stat(o.here.launcher, 'ma otwarty launcher', 'jeszcze bez włączonej gry · nicki niżej');
      } else stat(o.playing || 0, 'gra teraz na Hammer Client', 'gracze na serwerach, z ostatnich 5 minut');
      stat(o.downloads.total30, 'pobrań w 30 dni', 'razem: ' + (o.downloads.total || 0) + ' · ' + (o.release ? 'aktualna wersja ' + o.release.version : 'brak opublikowanej wersji'));
      stat(o.plus.active, 'aktywnych kont Hammer+', o.plus.plans ? 'planów w sprzedaży: ' + o.plus.plans : 'sprzedaż na stronie wyłączona');
      stat(money(o.orders.revenue30, currency), 'ze strony w 30 dni', o.orders.paid30 + ' zamówień · 7 dni: ' + money(o.orders.revenue7, currency));
      stat(o.accounts.users, 'kont na stronie', 'chmura: ' + o.accounts.cloud + ' · peleryny: ' + o.accounts.capes);
      stat(o.news, 'aktualności', (o.alert ? 'komunikat: włączony' : 'komunikat: brak') + (o.season === 'christmas' ? ' · 🎄 motyw świąteczny' : ''));
      // „Status usług” (Hammer Launcher only): what the launcher depends on – the same as the site's /status page.
      if (o.status) {
        var broken = o.status.down.length ? o.status.down : o.status.degraded;
        var statusWord = !o.status.updatedAt ? '…' : o.status.overall === 'down' ? '🔴 awaria' : o.status.overall === 'degraded' ? '🟡 wolno' : '🟢 działa';
        stat(statusWord, 'status usług', !o.status.updatedAt ? 'pierwsze sprawdzenie za chwilę' : broken.length ? broken.join(', ') : 'Microsoft, Mojang, Modrinth i Fabric – szczegóły na /status');
      }
      chart('chart-launches', o.launches.days);
      chart('chart-downloads', o.downloads.days);
      var versions = $('versions');
      versions.textContent = '';
      var names = Object.keys(o.launches.versions).sort().reverse();
      names.forEach(function (v) { versions.appendChild(el('span', { class: 'pill' + (o.release && v === o.release.version ? ' ok' : ''), text: v + ' · ' + o.launches.versions[v] })); });
      if (!names.length) versions.appendChild(el('span', { class: 'muted small', text: 'Dzisiaj nikt jeszcze nie uruchomił launchera.' }));
      var missing = [];
      if (!o.setup.publicUrl) missing.push('PUBLIC_URL (adres strony)');
      if (!o.setup.auth) missing.push('DISCORD_CLIENT_SECRET (logowanie przez Discorda)');
      if (!o.setup.payments) missing.push('STRIPE_SECRET_KEY (płatności)');
      else if (!o.setup.webhook) missing.push('STRIPE_WEBHOOK_SECRET (potwierdzanie płatności także wtedy, gdy kupujący zamknie kartę)');
      if (!o.plus.ready) missing.push('HAMMER_PLUS_PRIVATE_KEY (kody Hammer+)');
      var problems = [];
      if (o.setup.invitesPaused) problems.push('Zaproszenia na serwer Discord są wstrzymane – nikt nie może dołączyć, a karta Discorda na stronie i w launcherze nie działa. Wznów je w Discordzie: Ustawienia serwera → Zaproszenia → „Wznów zaproszenia”.');
      else if (o.setup.inviteFailing) problems.push('Zaproszenie z DISCORD_INVITE_URL w pliku .env nie działa – Discord mówi, że wygasło albo zostało usunięte. Utwórz nowe (Wygasa po: Nigdy) i wpisz je w .env – albo usuń tę linię, a bot sam utworzy stałe zaproszenie.');
      if (o.setup.unknownProxy) problems.push('Odwiedzający przychodzą przez serwer pośredniczący hostingu (' + o.setup.unknownProxy + '), którego strona nie zna – limity liczą wtedy wszystkich jako jedną osobę i przy większym ruchu ludzie zobaczą „Zbyt wiele prób”. Dopisz w pliku .env linię TRUSTED_PROXIES=' + o.setup.unknownProxy + ' i uruchom bota ponownie.');
      if (o.setup.paymentsTest) problems.push('PŁATNOŚCI W TRYBIE TESTOWYM: w pliku .env jest testowy klucz Stripe (sk_test_…) – strona płatności przyjmuje tylko karty testowe i nikt nie zapłaci naprawdę. Przed startem wpisz klucz produkcyjny (sk_live_…) i STRIPE_WEBHOOK_SECRET z trybu produkcyjnego, potem uruchom bota ponownie.');
      if (missing.length) problems.push('Do uzupełnienia w pliku .env na serwerze: ' + missing.join(' · '));
      $('setup').hidden = !problems.length;
      $('setup').textContent = problems.join(' ');
      $('reset-card').hidden = me.level !== 'owner';
    });
  };

  // ── „Wyzeruj statystyki” (owner): the button only opens the question – the counters go to 0 once ZERUJ is typed ──
  (function () {
    var dialog = $('reset-dialog');
    var input = $('reset-confirm');
    var yes = $('reset-yes');
    var error = $('reset-error');
    var typed = function () { return input.value.trim().toUpperCase() === 'ZERUJ'; };
    input.addEventListener('input', function () { yes.disabled = !typed(); error.hidden = true; });
    $('reset-open').addEventListener('click', function () {
      $('reset-form').reset();
      yes.disabled = true;
      error.hidden = true;
      dialog.showModal();
      input.focus();
    });
    $('reset-cancel').addEventListener('click', function () { dialog.close(); });
    $('reset-form').addEventListener('submit', function (event) {
      event.preventDefault();
      if (!typed()) return;
      yes.disabled = true;
      yes.textContent = 'Zeruję…';
      api('POST', 'stats/reset', { confirm: input.value.trim() }).then(function () {
        dialog.close();
        toast('Statystyki wyzerowane – pobrania i uruchomienia liczą się od nowa.');
        return loaders.pulpit();
      }).catch(function (err) {
        error.textContent = err.message;
        error.hidden = false;
      }).then(function () {
        yes.textContent = 'Wyzeruj';
        yes.disabled = !typed();
      });
    });
  })();

  // ── „Start od zera (przed premierą)” (owner, Hammer Launcher's site only): the dialog lists what goes and what stays –
  // the data goes once PREMIERA is typed; everybody is signed out then, so the panel shows the sign-in and the copy's folder ──
  (function () {
    var dialog = $('start-dialog');
    if (!dialog) return;
    var input = $('start-confirm');
    var yes = $('start-yes');
    var no = $('start-cancel');
    var error = $('start-error');
    var label = yes.textContent;
    var typed = function () { return input.value.trim().toUpperCase() === 'PREMIERA'; };
    input.addEventListener('input', function () { yes.disabled = !typed(); error.hidden = true; });
    $('start-open').addEventListener('click', function () {
      $('start-form').reset();
      yes.disabled = true;
      error.hidden = true;
      dialog.showModal();
      dialog.scrollTop = 0;
      $('start-title').focus(); // the lists first – on a phone the keyboard would cover them
    });
    no.addEventListener('click', function () { dialog.close(); });
    $('start-form').addEventListener('submit', function (event) {
      event.preventDefault();
      if (!typed()) return;
      yes.disabled = true;
      no.disabled = true;
      yes.textContent = 'Usuwam…';
      api('POST', 'start-over', { confirm: input.value.trim() }).then(function (r) {
        dialog.close();
        signedOut(r.folder);
      }).catch(function (err) {
        error.textContent = err.message;
        error.hidden = false;
      }).then(function () {
        yes.textContent = label;
        yes.disabled = !typed();
        no.disabled = false;
      });
    });
  })();

  // ── Aktualności ──
  var editing = null;
  function resetNews() {
    editing = null;
    $('news-form').reset();
    $('news-count').textContent = '0';
    $('news-form-title').textContent = 'Nowa aktualność';
    $('news-save').textContent = 'Opublikuj';
    $('news-cancel').hidden = true;
    $('news-discord-row').hidden = false;
  }
  $('news-cancel').addEventListener('click', resetNews);
  $('news-body').addEventListener('input', function () { $('news-count').textContent = String($('news-body').value.length); });
  var newsPager = pager({
    box: $('news-list'), size: 20, row: newsItem, placeholder: 'Szukaj w aktualnościach…',
    text: function (n) { return [n.title, n.body, n.tag, n.date]; },
    empty: 'Nie ma jeszcze żadnej aktualności – launcher pokazuje wbudowane porady.',
  });
  function newsItem(n) {
    return el('div', { class: 'item' }, [
      el('div', { class: 'row' }, [n.pinned ? el('span', { class: 'pill gold', text: 'Przypięte' }) : null, n.tag ? el('span', { class: 'pill', text: n.tag }) : null, el('span', { class: 'muted small right', text: n.date })]),
      el('div', { class: 'title', text: n.title }),
      n.body ? el('div', { class: 'body', text: n.body }) : null,
      el('div', { class: 'row' }, [
        el('button', { class: 'btn small', type: 'button', text: 'Edytuj', onclick: function () {
          editing = n.id;
          $('news-title').value = n.title; $('news-body').value = n.body; $('news-tag').value = n.tag || ''; $('news-url').value = n.url || ''; $('news-image').value = n.image || ''; $('news-pinned').checked = n.pinned;
          $('news-count').textContent = String(n.body.length);
          $('news-form-title').textContent = 'Edycja aktualności'; $('news-save').textContent = 'Zapisz zmiany'; $('news-cancel').hidden = false; $('news-discord-row').hidden = true;
          $('news-title').focus();
        } }),
        el('button', { class: 'btn small', type: 'button', text: n.pinned ? 'Odepnij' : 'Przypnij', onclick: function () { api('PUT', 'news/' + n.id, { pinned: !n.pinned }).then(loaders.aktualnosci).catch(oops); } }),
        el('button', { class: 'btn small danger', type: 'button', text: 'Usuń', onclick: function () {
          confirmBox('Usunąć aktualność?', '„' + n.title + '” zniknie z launchera i ze strony.').then(function (yes) { if (yes) api('DELETE', 'news/' + n.id).then(function () { toast('Usunięto.'); if (editing === n.id) resetNews(); return loaders.aktualnosci(); }).catch(oops); });
        } }),
        n.discord ? el('a', { class: 'small right', href: n.discord, target: '_blank', rel: 'noopener', text: 'Wiadomość na Discordzie' }) : null,
      ]),
    ]);
  }
  loaders.aktualnosci = function () {
    return api('GET', 'news').then(function (r) { newsPager.set(r.news); });
  };
  $('news-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var fields = { title: $('news-title').value, body: $('news-body').value, tag: $('news-tag').value, url: $('news-url').value, image: $('news-image').value, pinned: $('news-pinned').checked };
    var request = editing ? api('PUT', 'news/' + editing, fields) : api('POST', 'news', Object.assign(fields, { discord: $('news-discord').checked }));
    busy(event.target, request).then(function (r) {
      toast(editing ? 'Zapisano.' : r.discord ? 'Opublikowano w launcherze i na Discordzie.' : 'Opublikowano w launcherze.');
      resetNews();
      return loaders.aktualnosci();
    }).catch(oops);
  });

  // ── Komunikat ──
  var LEVEL = { info: 'Informacja', warning: 'Ostrzeżenie', critical: 'Ważne' };
  loaders.komunikat = function () {
    api('GET', 'season').then(showSeason).catch(oops);
    return api('GET', 'alert').then(function (r) {
      var box = $('alert-now');
      box.textContent = '';
      if (!r.alert) { box.appendChild(el('p', { class: 'empty', text: 'Brak komunikatu.' })); return; }
      box.appendChild(el('div', { class: 'alert-preview ' + r.alert.level, text: r.alert.text }));
      box.appendChild(el('p', { class: 'muted small', text: LEVEL[r.alert.level] + ' · ' + (r.alert.until ? 'do ' + when(r.alert.until) : 'do odwołania') + (r.alert.url ? ' · link: ' + r.alert.url : '') }));
    });
  };
  $('alert-form').addEventListener('submit', function (event) {
    event.preventDefault();
    busy(event.target, api('PUT', 'alert', { text: $('alert-text').value, level: $('alert-level').value, hours: $('alert-hours').value, url: $('alert-url').value }))
      .then(function () { toast('Komunikat jest w launcherze (u graczy najpóźniej po 10 minutach).'); return loaders.komunikat(); }).catch(oops);
  });
  // „Motyw sezonowy”: the launcher, Hammer Client and the Discord server follow it.
  function showSeason(r) {
    $('season-mode').value = r.mode;
    var box = $('season-now');
    box.textContent = '';
    box.appendChild(el('b', { text: r.current === 'christmas' ? '🎄 Świąteczny' : 'Zwykły' }));
    var notes = [r.labels[r.mode] || r.mode];
    if (r.discord) notes.push(r.discord.festive ? 'Discord: świąteczna ikona i nazwa' : r.current === 'christmas' ? 'Discord: zmieni się w ciągu kilku minut' : 'Discord: zwykły wygląd');
    if (r.discord && !r.discord.icon) notes.push('brak świątecznej ikony dla tego logo – zmieni się tylko nazwa');
    if (r.at) notes.push('zmienione ' + when(r.at));
    box.appendChild(el('p', { class: 'muted small', text: notes.join(' · ') }));
  }
  $('season-form').addEventListener('submit', function (event) {
    event.preventDefault();
    busy(event.target, api('PUT', 'season', { mode: $('season-mode').value }))
      .then(function (r) { showSeason(r); toast(r.current === 'christmas' ? 'Świąteczny wygląd włączony (launchery – najpóźniej po 10 minutach).' : 'Zwykły wygląd – launchery wrócą do niego najpóźniej po 10 minutach.'); }).catch(oops);
  });
  $('alert-off').addEventListener('click', function () { api('DELETE', 'alert').then(function () { toast('Komunikat wyłączony.'); return loaders.komunikat(); }).catch(oops); });

  // ── Wersje launchera ──
  function option(value, label) { return el('option', { value: value, text: label }); }
  // The premiere on the release form: before the day, offer to lock the downloads with this publish; while locked, say that
  // the version reaches the team and installed launchers now and the Discord post waits for the start.
  function releasePremiere(p) {
    var row = $('release-premiere-row');
    var note = $('release-premiere-note');
    if (!row || !note) return;
    var offer = Boolean(p && !p.locked && !p.opened && p.ahead);
    row.hidden = !offer;
    if (offer) $('release-premiere-text').textContent = 'Zablokuj pobieranie do premiery' + (p.label ? ' (' + p.label + ')' : '') + ' – zespół pobiera od razu, wszyscy po „Startujemy” w Hammer AI';
    note.hidden = !(p && p.locked);
    note.textContent = p && p.locked ? '🔒 Pobieranie czeka na premierę' + (p.label ? ' (' + p.label + ')' : '') + ': nowa wersja trafi od razu do zespołu i zainstalowanych launcherów, a ogłoszenie na Discordzie wyjdzie dopiero razem ze startem.' : '';
  }
  loaders.wersje = function () {
    return api('GET', 'releases').then(function (r) {
      releasePremiere(r.premiere);
      $('releases-readonly').hidden = r.canEdit;
      $('releases-edit').hidden = !r.canEdit;
      $('max-mb').textContent = String(r.maxMb);
      diskFree = typeof r.diskFree === 'number' ? r.diskFree : null;
      $('disk-free').textContent = diskFree === null ? '' : ' Wolne miejsce na serwerze: ' + sizeText(diskFree) + '.';
      var files = $('files-list');
      var exe = $('release-file');
      var map = $('release-blockmap');
      var keepExe = exe.value;
      files.textContent = ''; exe.textContent = ''; map.textContent = '';
      map.appendChild(option('', '— brak —'));
      r.files.forEach(function (f) {
        files.appendChild(el('div', { class: 'item' }, [el('div', { class: 'row' }, [
          el('span', { class: 'mono small grow', text: f.name }), el('span', { class: 'muted small', text: megabytes(f.size) }),
          el('button', { class: 'btn small danger', type: 'button', text: 'Usuń plik', onclick: function () { confirmBox('Usunąć plik?', f.name + ' zniknie z serwera – trzeba będzie wgrać go od nowa.', 'Usuń').then(function (yes) { if (yes) api('DELETE', 'releases/file?name=' + encodeURIComponent(f.name)).then(loaders.wersje).catch(oops); }); } }),
        ])]));
        if (/\.exe$/.test(f.name)) exe.appendChild(option(f.name, f.name));
        else map.appendChild(option(f.name, f.name));
      });
      if (!exe.children.length) exe.appendChild(option('', '— najpierw wgraj plik .exe —'));
      if (keepExe) exe.value = keepExe;
      if (exe.selectedIndex < 0) exe.selectedIndex = 0; // the file that was chosen is published now – it left the list
      guessVersion();
      releasesCanEdit = r.canEdit;
      releasesPager.set(r.list);
      if (r.canEdit) ghBox();
    });
  };
  var releasesCanEdit = false;
  var releasesPager = pager({
    box: $('releases-list'), cols: 6, size: 25, row: releaseRows, placeholder: 'Szukaj wersji…', text: function (rel) { return [rel.version, rel.file, rel.notes]; },
    empty: 'Nie opublikowano jeszcze żadnej wersji – przycisk „Pobierz” na stronie jest wyłączony.',
  });
  /** A published version: its row, and its notes in a row of their own under it. */
  function releaseRows(rel) {
    var r = { canEdit: releasesCanEdit };
    var actions = el('td', { class: 'nowrap' });
    if (r.canEdit && !rel.current) actions.appendChild(el('button', { class: 'btn small', type: 'button', text: 'Ustaw jako aktualną', onclick: function () {
      confirmBox('Ustawić ' + rel.version + ' jako aktualną?', 'Strona zacznie dawać do pobrania wersję ' + rel.version + '. Launchery z nowszą wersją nie cofną się same.', 'Ustaw').then(function (yes) { if (yes) api('POST', 'releases/current', { version: rel.version }).then(loaders.wersje).catch(oops); });
    } }));
    if (r.canEdit && rel.current) actions.appendChild(el('button', { class: 'btn small', type: 'button', text: 'Ukryj pobieranie', onclick: function () {
      confirmBox('Ukryć pobieranie?', 'Strona przestanie dawać launcher do pobrania, a aktualizacje się zatrzymają – do czasu ustawienia aktualnej wersji.', 'Ukryj').then(function (yes) { if (yes) api('POST', 'releases/current', { version: null }).then(loaders.wersje).catch(oops); });
    } }));
    if (r.canEdit) actions.appendChild(el('button', { class: 'btn small danger', type: 'button', text: 'Usuń', onclick: function () {
      // The current one: the site stops giving the launcher and updates stop (the server sets no other version by itself).
      confirmBox('Usunąć wersję ' + rel.version + '?', 'Instalator tej wersji zostanie skasowany z serwera.' + (rel.current ? ' To jest aktualna wersja – strona przestanie dawać launcher do pobrania, a aktualizacje się zatrzymają, dopóki nie ustawisz innej wersji jako aktualnej.' : '')).then(function (yes) { if (yes) api('DELETE', 'releases/' + encodeURIComponent(rel.version)).then(function () { toast('Usunięto.'); return loaders.wersje(); }).catch(oops); });
    } }));
    return [el('tr', {}, [
      el('td', {}, [el('b', { text: rel.version }), rel.current ? el('span', { class: 'pill ok', text: 'aktualna' }) : null, rel.signed ? el('span', { class: 'pill gold', text: 'podpisana' }) : null, rel.minVersion ? el('div', { class: 'muted small', text: 'wymaga co najmniej ' + rel.minVersion }) : null]),
      el('td', { class: 'mono small' }, [rel.file, rel.blockmap ? el('div', { class: 'muted', text: '+ blockmap' }) : null]),
      el('td', { class: 'nowrap', text: megabytes(rel.size) }), el('td', { text: String(rel.downloads) }), el('td', { class: 'nowrap', text: when(rel.at) }), actions,
    ]), rel.notes ? el('tr', {}, [el('td', { colspan: '6', class: 'muted small' }, [el('div', { class: 'body', text: rel.notes })])]) : null];
  }
  // ── „Z GitHuba” (owner, Hammer Launcher's site): the installer GitHub Actions built goes straight onto the server –
  // the same job as Hammer AI's „Instalator z GitHuba” (/api/agent/bot/installer), the panel only shows how far it is ──
  function agentApi(method, route, body) {
    var options = { method: method, credentials: 'same-origin', headers: { accept: 'application/json', 'x-hs-tab': TAB, 'x-hs-from': 'panel' } };
    if (body !== undefined) { options.headers['content-type'] = 'application/json'; options.body = JSON.stringify(body); }
    return fetch('/api/agent/' + route, options).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data.error || 'Błąd ' + res.status);
        return data;
      });
    });
  }
  var ghBuilt = null;
  var ghBusy = false;
  function ghBox() {
    var box = $('gh-box');
    if (!box || !me || me.level !== 'owner' || ghBusy) return;
    agentApi('GET', 'bot').then(function (b) {
      box.hidden = false;
      ghBuilt = b.built && !b.built.error ? b.built : null;
      var info = $('gh-info');
      if (!b.installer) info.textContent = 'wymaga GITHUB_TOKEN w .env bota (token tylko do odczytu „Contents” i „Actions”) – do tego czasu wgraj plik z komputera.';
      else if (b.built && b.built.error) info.textContent = 'GitHub: ' + b.built.error;
      else if (ghBuilt) info.textContent = 'zbudowany instalator: commit ' + ghBuilt.sha + ' · ' + when(ghBuilt.at) + (ghBuilt.size ? ' · ' + megabytes(ghBuilt.size) : '') + (b.release ? ' · na stronie: ' + b.release.version : '');
      else info.textContent = 'GitHub nie ma jeszcze instalatora dla tej gałęzi (albo wygasł po 90 dniach).';
      $('gh-fetch').hidden = !ghBuilt;
      if (b.installerJob && b.installerJob.state === 'running') follow(); // started in Hammer AI or another tab
    }).catch(function () { box.hidden = true; });
  }
  function follow() {
    ghBusy = true;
    $('gh-fetch').disabled = true;
    var step = $('gh-step');
    step.hidden = false;
    var tick = function () {
      agentApi('GET', 'bot/job').then(function (j) {
        var job = j.installer;
        if (job && job.state === 'running') { step.textContent = '⏳ ' + job.step; return setTimeout(tick, 1500); }
        ghBusy = false;
        $('gh-fetch').disabled = false;
        if (!job || job.state !== 'done') { step.textContent = '✗ ' + ((job && job.error) || 'Nie udało się.'); return; }
        var exe = (job.result.files || []).filter(function (f) { return /\.exe$/.test(f); })[0];
        step.textContent = '✓ Na serwerze: ' + job.result.files.join(', ') + ' – wybierz go niżej w „2. Opublikuj wersję”.';
        loaders.wersje().then(function () {
          if (exe) { $('release-file').value = exe; $('release-version').value = ''; guessVersion(); }
          ghBox();
        }).catch(oops);
      }).catch(function () { setTimeout(tick, 3000); });
    };
    setTimeout(tick, 800);
  }
  if ($('gh-fetch')) $('gh-fetch').addEventListener('click', function () { // (the shop's site has no such box)
    if (!ghBuilt || ghBusy) return;
    agentApi('POST', 'bot/installer', { id: ghBuilt.id }).then(follow).catch(oops);
  });
  function guessVersion() {
    var m = /(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+?)?)\.exe$/.exec($('release-file').value || '');
    if (m && !$('release-version').value) $('release-version').value = m[1];
    var map = $('release-file').value + '.blockmap';
    Array.prototype.forEach.call($('release-blockmap').options, function (o) { if (o.value === map) $('release-blockmap').value = map; });
  }
  $('release-file').addEventListener('change', function () { $('release-version').value = ''; guessVersion(); });
  // ── Uploading an installer ──
  // A file goes up in pieces, each its own request: a proxy in front of the site never sees the whole installer
  // (Cloudflare refuses a request over 100 MB – and the browser then just stops, with no error), and a broken
  // connection costs one piece. The pieces fit the line: they start small, grow while they go through quickly and
  // shrink when one is slow or fails. A piece that stalls is sent again; the server says where it really is. An upload
  // that broke off for good goes on from that place when the same file is chosen again.
  var FIRST_PIECE = 1024 * 1024;
  var MIN_PIECE = 256 * 1024;
  var MAX_PIECE = 8 * 1024 * 1024;
  var STALL_MS = 45000; // nothing leaves the browser for this long → the piece is given up on
  var ANSWER_MS = 60000; // the piece is out, the server has this long to say it has it
  var TRIES = 8;
  var diskFree = null;
  function sizeText(bytes) { return bytes >= 2048 * 1048576 ? (bytes / 1073741824).toFixed(1).replace('.', ',') + ' GB' : megabytes(bytes); }
  function speedText(perSecond) { return perSecond >= 1048576 ? (perSecond / 1048576).toFixed(1).replace('.', ',') + ' MB/s' : Math.max(1, Math.round(perSecond / 1024)) + ' KB/s'; }
  function leftText(seconds) { return seconds < 90 ? 'jeszcze ok. ' + Math.max(1, Math.round(seconds)) + ' s' : 'jeszcze ok. ' + Math.round(seconds / 60) + ' min'; }
  function uploadNote(text) { $('upload-note').textContent = text || ''; $('upload-note').hidden = !text; }
  function uploadError(text) { $('upload-error').textContent = text || ''; $('upload-error').hidden = !text; }

  function sendPiece(file, offset, length, key, onProgress) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      var watchdog = null;
      var sent = false;
      var over = false;
      var loaded = 0;
      var moved = Date.now();
      // Once a second the bar is told how long nothing has moved – and whether the browser or the server is waited for.
      var ticker = setInterval(function () { onProgress(offset + loaded, Math.floor((Date.now() - moved) / 1000), sent); }, 1000);
      function watch(ms) { clearTimeout(watchdog); watchdog = setTimeout(function () { xhr.abort(); }, ms); }
      function fail(message, status, serverOffset) {
        if (over) return;
        over = true;
        clearTimeout(watchdog);
        clearInterval(ticker);
        var err = new Error(message);
        err.status = status || 0;
        err.offset = serverOffset;
        reject(err);
      }
      xhr.open('PUT', '/api/admin/releases/file?name=' + encodeURIComponent(file.name) + '&offset=' + offset + '&total=' + file.size + '&key=' + encodeURIComponent(key));
      xhr.setRequestHeader('content-type', 'application/octet-stream');
      xhr.upload.onprogress = function (e) { if (!sent) watch(STALL_MS); loaded = e.loaded; moved = Date.now(); onProgress(offset + loaded, 0, sent); };
      xhr.upload.onload = function () { sent = true; moved = Date.now(); watch(ANSWER_MS); };
      xhr.onload = function () {
        var body = {};
        try { body = JSON.parse(xhr.responseText); } catch (e) { /* not JSON: a proxy's own error page */ }
        if (xhr.status >= 200 && xhr.status < 300 && (body.done || typeof body.offset === 'number')) { over = true; clearTimeout(watchdog); clearInterval(ticker); return resolve(body); }
        return fail(body.error || (xhr.status === 413 ? 'Serwer albo proxy przed nim nie przyjmuje nawet małych kawałków pliku (limit rozmiaru wysyłki).' : 'Serwer odpowiedział błędem ' + xhr.status + '.'), xhr.status || 500, body.offset);
      };
      xhr.onerror = function () { fail('Połączenie zostało zerwane w trakcie wysyłania.'); };
      xhr.onabort = function () {
        fail(sent ? 'Kawałek wyszedł z przeglądarki, ale serwer nie potwierdził go przez ' + ANSWER_MS / 1000 + ' s.' : 'Przez ' + STALL_MS / 1000 + ' s żadne dane nie wyszły z przeglądarki – połączenie stoi.');
      };
      watch(STALL_MS);
      xhr.send(file.slice(offset, offset + length));
    });
  }

  function upload(file) {
    if (!file.size) return Promise.reject(new Error('Plik jest pusty.'));
    var key = file.size + '-' + (file.lastModified || 0);
    var offset = 0;
    var piece = FIRST_PIECE;
    var failures = 0;
    var marks = []; // [time, bytes on their way or there] – the speed is read off the last ten seconds
    function show(bytes, idle, sent) {
      var now = Date.now();
      marks.push([now, bytes]);
      while (marks.length > 2 && now - marks[0][0] > 10000) marks.shift();
      var span = (now - marks[0][0]) / 1000;
      var speed = span >= 1 && bytes > marks[0][1] ? (bytes - marks[0][1]) / span : 0;
      var pct = Math.min(100, Math.floor((bytes / file.size) * 100));
      $('upload-bar').style.width = pct + '%';
      var more = '';
      if (idle >= 4) more = ' · ' + (sent ? 'czekam na potwierdzenie serwera' : 'dane nie wychodzą z przeglądarki') + ' (' + idle + ' s)';
      else if (speed && bytes < file.size) more = ' · ' + speedText(speed) + ' · ' + leftText((file.size - bytes) / speed);
      $('upload-text').textContent = file.name + ' – ' + pct + '% (' + megabytes(bytes) + ' z ' + megabytes(file.size) + ')' + more;
    }
    function next() {
      var length = Math.min(piece, file.size - offset);
      var started = Date.now();
      show(offset);
      return sendPiece(file, offset, length, key, show).then(function (r) {
        var took = Date.now() - started;
        if (failures) uploadNote('');
        failures = 0;
        if (took < 4000) piece = Math.min(piece * 2, MAX_PIECE);
        else if (took > 20000) piece = Math.max(Math.floor(piece / 2), MIN_PIECE);
        if (r.done) { show(file.size); return r; }
        offset = r.offset;
        return next();
      }, function (err) {
        // Worth another try: no answer at all, a server or proxy hiccup, or the server being somewhere else in the file.
        var again = !err.status || (err.status >= 500 && err.status !== 507) || err.status === 408 || err.status === 429 || (err.status === 409 && typeof err.offset === 'number');
        failures += 1;
        if (typeof err.offset === 'number') offset = Math.min(err.offset, file.size);
        if (!again || failures >= TRIES) { err.at = offset; throw err; }
        piece = Math.max(Math.floor(piece / 2), MIN_PIECE);
        marks = [];
        uploadNote(err.message + ' Ponawiam mniejszym kawałkiem – próba ' + (failures + 1) + ' z ' + TRIES + '…');
        return new Promise(function (go) { setTimeout(go, Math.min(1000 * Math.pow(2, failures - 1), 15000)); }).then(next);
      });
    }
    // The same file chosen again after an upload that broke off: the server still has its beginning.
    return api('GET', 'releases/file?name=' + encodeURIComponent(file.name) + '&total=' + file.size + '&key=' + encodeURIComponent(key))
      .catch(function () { return { offset: 0 }; })
      .then(function (r) {
        offset = Math.min(Number(r.offset) || 0, file.size);
        if (offset) uploadNote('Serwer ma już ' + megabytes(offset) + ' tego pliku z poprzedniej próby – wysyłam resztę.');
        return next();
      });
  }

  $('release-files').addEventListener('change', function () {
    var files = Array.prototype.slice.call($('release-files').files);
    if (!files.length) return;
    uploadError('');
    uploadNote('');
    var all = files.reduce(function (sum, f) { return sum + f.size; }, 0);
    if (diskFree !== null && all > diskFree) {
      uploadError('Na dysku serwera jest za mało miejsca: wolne ' + sizeText(diskFree) + ', a wybrane pliki mają ' + sizeText(all) + '. Usuń stare pliki albo zwiększ dysk.');
      $('release-files').value = '';
      return;
    }
    $('upload-progress').hidden = false;
    $('release-files').disabled = true;
    files.reduce(function (chain, file) {
      return chain.then(function () {
        $('upload-bar').style.width = '0';
        return upload(file).catch(function (err) { err.file = file; throw err; });
      });
    }, Promise.resolve())
      .then(function () { uploadNote(''); toast(files.length > 1 ? 'Pliki wgrane.' : 'Plik wgrany.'); })
      .catch(function (err) {
        // What went wrong stays on the screen (a toast is gone in a few seconds) – with where it stopped and why.
        var file = err.file || files[0];
        uploadNote('');
        uploadError('Nie udało się wgrać pliku ' + file.name + ' – stanęło na ' + megabytes(err.at || 0) + ' z ' + megabytes(file.size) + '. ' + err.message + (err.status && err.message.indexOf(String(err.status)) < 0 ? ' (kod ' + err.status + ')' : '')
          + (err.at ? ' Wybierz ten sam plik jeszcze raz – wysyłanie ruszy od miejsca, w którym stanęło.' : ''));
        toast('Wgrywanie nie powiodło się – szczegóły pod paskiem.', true);
      })
      .then(function () { $('upload-progress').hidden = true; $('release-files').disabled = false; $('release-files').value = ''; return loaders.wersje(); });
  });
  $('release-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var version = $('release-version').value.trim();
    confirmBox('Opublikować wersję ' + version + '?', 'Wszystkie zainstalowane launchery pobiorą ten plik i zaktualizują się do niego. Upewnij się, że to właściwy, przetestowany instalator.', 'Opublikuj').then(function (yes) {
      if (!yes) return null;
      return busy(event.target, api('POST', 'releases', {
        version: version, file: $('release-file').value, blockmap: $('release-blockmap').value, notes: $('release-notes').value,
        minVersion: $('release-min').value.trim(), signature: $('release-signature').value.trim(), discord: $('release-discord').checked,
        premiereLock: !$('release-premiere-row').hidden && $('release-premiere').checked,
      })).then(function (r) { toast('Wersja ' + version + ' jest opublikowana' + (r && r.announceHeld ? ' – ogłoszenie na Discordzie poczeka na premierę.' : '.')); event.target.reset(); return loaders.wersje(); });
    }).catch(oops);
  });

  // ── Hammer+ ──
  function planRow(plan) {
    var row = el('div', { class: 'plan-row' }, [
      el('label', {}, ['Nazwa', el('input', { type: 'text', maxlength: '60', required: '', value: plan.name || '', 'data-k': 'name', placeholder: 'np. Hammer+ na 30 dni' })]),
      el('label', {}, ['Dni (0 = na zawsze)', el('input', { type: 'number', min: '0', max: '3650', step: '1', required: '', value: String(plan.days == null ? 30 : plan.days), 'data-k': 'days' })]),
      el('label', {}, ['Cena (' + currency.toUpperCase() + ')', el('input', { type: 'number', min: '0.5', step: '0.01', required: '', value: plan.price ? (plan.price / 100).toFixed(2) : '', 'data-k': 'price', placeholder: '15.00' })]),
      el('button', { class: 'btn small danger', type: 'button', text: 'Usuń', onclick: function () { row.remove(); } }),
    ]);
    row.dataset.id = plan.id || '';
    return row;
  }
  loaders.plus = function () {
    return api('GET', 'plus').then(function (r) {
      currency = r.currency;
      $('plus-setup').hidden = r.ready;
      $('plus-setup').textContent = r.ready ? '' : 'Hammer+ nie jest jeszcze skonfigurowany: na serwerze uruchom „npm run plus-key”, wklej wypisaną linię HAMMER_PLUS_PRIVATE_KEY=… do pliku .env i uruchom bota ponownie.';
      var rows = $('plans-rows');
      rows.textContent = '';
      r.plans.forEach(function (p) { rows.appendChild(planRow(p)); });
      $('plans-form').querySelectorAll('input,button').forEach(function (n) { n.disabled = !r.canEdit; });
      $('plans-note').textContent = r.canEdit ? (r.plans.length ? '' : 'Sprzedaż na stronie jest wyłączona – dodaj pierwszy plan.') : 'Cennik zmienia tylko właściciel serwera.';
      // the codes themselves (every one the bot keeps – a page at a time), „Zaproś znajomego”, and the packs of młotki,
      // the offers and the subscriptions of the same tab (web/public/assets/admin-offers.js)
      return Promise.all([grantsPager.load(), refPager.load()].concat(extraLoaders.plus.map(function (fn) { return fn(); })));
    });
  };
  // „Ostatnio wystawione”: every Hammer+ code – bought, won in a giveaway or a contest, from a referral, given by hand.
  var grantsPager = pager({
    box: $('grants-list'), size: 25, cols: 4, fetch: served('plus/grants'), empty: 'Nie wystawiono jeszcze żadnego kodu.',
    row: function (g) {
      return el('tr', {}, [el('td', { class: 'mono', text: g.nick }), el('td', { text: g.takenAt ? 'zabrany ' + when(g.takenAt) : validity(g.exp) }), el('td', { class: 'muted', text: g.label || 'wystawiony ręcznie' }), el('td', { class: 'nowrap muted', text: when(g.at) })]);
    },
  });
  // „Zaproś znajomego”: the totals, then everyone who brought somebody – the most first, a page at a time.
  var refPager = pager({
    box: $('ref-top'), size: 25, cols: 7, placeholder: 'Szukaj po nicku albo ID Discorda…', empty: 'Nikt jeszcze nie przyszedł z linku polecającego.',
    fetch: function (q, page, size) {
      return api('GET', 'referrals?' + pageQuery(q, page, size)).then(function (r) {
        var totals = $('ref-totals');
        totals.textContent = '';
        [[r.links, 'linków polecających'], [r.invited, 'poleconych osób'], [r.downloaded, 'z nich pobrało launcher'], [r.joined, 'zalogowało się w launcherze'], [r.earned, 'dni Hammer+ w nagrodach', r.balance ? 'czeka na odebranie: ' + r.balance : null], [r.hammers || 0, 'młotków 🔨 w nagrodach', 'dla graczy z Hammer+ na zawsze']].forEach(function (x) {
          totals.appendChild(el('div', { class: 'stat' }, [el('b', { text: String(x[0]) }), el('span', { text: x[1] }), x[2] ? el('small', { text: x[2] }) : null]));
        });
        return { items: r.top, total: r.total, page: r.page, pages: r.pages };
      });
    },
    row: function (t) {
      return el('tr', {}, [el('td', {}, [t.name || '—', el('div', { class: 'muted small mono', text: t.id })]), el('td', { text: String(t.invited) }), el('td', { text: String(t.downloaded) }), el('td', { text: String(t.joined) }), el('td', { text: String(t.earned) }), el('td', { text: String(t.balance) }), el('td', { text: String(t.hammers || 0) })]);
    },
  });
  $('plan-add').addEventListener('click', function () { $('plans-rows').appendChild(planRow({})); });
  $('plans-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var plans = Array.prototype.map.call($('plans-rows').children, function (row) {
      var get = function (k) { return row.querySelector('[data-k="' + k + '"]').value; };
      return { id: row.dataset.id || undefined, name: get('name'), days: Number(get('days')), price: Math.round(Number(get('price').replace(',', '.')) * 100) };
    });
    busy(event.target, api('PUT', 'plus/plans', { plans: plans })).then(function () { toast(plans.length ? 'Cennik zapisany – plany są na stronie launchera.' : 'Sprzedaż Hammer+ na stronie wyłączona.'); return loaders.plus(); }).catch(oops);
  });
  $('grant-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var box = $('grant-result');
    box.hidden = true;
    busy(event.target, api('POST', 'plus/grant', { nick: $('grant-nick').value.trim(), days: Number($('grant-days').value) })).then(function (r) {
      box.textContent = '';
      box.appendChild(el('p', { class: 'notice ok', text: 'Kod dla konta ' + r.record.nick + ' – ważny ' + validity(r.record.exp) + '. Wyślij go graczowi: wpisuje się go w launcherze, Sklep → „Hammer+ i młotki” → „Mam kod”.' }));
      box.appendChild(el('code', { class: 'code', text: r.code }));
      box.appendChild(el('div', { class: 'row' }, [el('button', { class: 'btn small', type: 'button', text: 'Kopiuj kod', onclick: function () { navigator.clipboard.writeText(r.code).then(function () { toast('Skopiowano.'); }, function () { toast('Zaznacz kod i skopiuj ręcznie.', true); }); } })]));
      box.hidden = false;
      return loaders.plus();
    }).catch(oops);
  });
  $('check-form').addEventListener('submit', function (event) {
    event.preventDefault();
    busy(event.target, api('POST', 'plus/check', { code: $('check-code').value })).then(function (r) {
      var box = $('check-result');
      box.textContent = '';
      box.appendChild(el('p', { class: 'notice ' + (r.valid ? 'ok' : 'bad'), text: r.valid ? 'Kod działa' + (r.nick ? ' – konto ' + r.nick : '') + ', ważny ' + validity(r.exp) + '.' : (r.message || 'Ten kod nie działa.') + (r.nick ? ' (konto ' + r.nick + ')' : '') }));
      box.hidden = false;
    }).catch(oops);
  });

  // ── Adresy serwerów graczy („Mój serwer” in the launcher – src/web/serveraddress.js) ──
  var addressPager = pager({
    box: $('addresses-list'), size: 15, placeholder: 'Szukaj po adresie albo nicku…', empty: 'Nikt nie ma jeszcze własnego adresu – pojawi się tutaj, gdy ktoś uruchomi swój serwer.',
    fetch: function (q, page, size) {
      return served('server-addresses')(q, page, size).then(function (r) { addressState(r); return r; });
    },
    row: function (a) {
      return el('div', { class: 'item' }, [el('div', { class: 'row' }, [
        el('span', { class: 'title mono', text: a.address }),
        el('span', { class: 'grow small soft', text: (a.nick || 'bez nicku') + ' · ostatnio ' + new Date(a.seen).toLocaleDateString('pl-PL') }),
        el('button', { class: 'btn small danger', type: 'button', text: 'Zabierz', onclick: function () {
          confirmBox('Zabrać ten adres?', a.address + ' przestanie działać i nikt go już nie zajmie. Serwer gracza dostanie inny albo zostanie przy adresie z playit.gg.', 'Zabierz').then(function (yes) { if (yes) api('DELETE', 'server-addresses/' + encodeURIComponent(a.name)).then(function () { toast('Adres zabrany.'); return addressPager.load(); }).catch(oops); });
        } }),
      ])]);
    },
  });
  /** Above the list: why it does not work (no key, a refused one) – and the names taken away for good. */
  function addressState(r) {
    var note = $('addresses-state');
    var bad = r.hasToken && r.ok === false;
    note.hidden = r.ready && !bad;
    note.className = 'notice' + (bad ? ' warn' : '');
    if (!r.hasToken) note.textContent = 'Wyłączone – serwery graczy mają adresy z playit.gg. Włączy je klucz Cloudflare w pliku .env na serwerze bota (linia CLOUDFLARE_DNS_TOKEN).';
    else if (bad) note.textContent = r.text;
    else if (!r.domain) note.textContent = 'Bot nie zna domeny – wpisz w pliku .env linię SERVER_DOMAIN.';
    var box = $('addresses-blocked');
    box.textContent = '';
    box.hidden = !r.blocked.length;
    if (r.blocked.length) box.appendChild(el('span', { class: 'muted small', text: 'Zablokowane:' }));
    r.blocked.forEach(function (name) {
      box.appendChild(el('button', { class: 'btn small', type: 'button', text: name + ' – odblokuj', onclick: function () {
        confirmBox('Odblokować adres?', name + ' będzie można znowu zająć.', 'Odblokuj').then(function (yes) { if (yes) api('POST', 'server-addresses/unblock', { name: name }).then(function () { return addressPager.load(); }).catch(oops); });
      } }));
    });
  }

  // ── Polecane serwery ──
  loaders.serwery = function () {
    addressPager.load().catch(oops);
    return serverPager.load();
  };
  var serverPager = pager({
    box: $('servers-list'), size: 20, newest: false, searchFrom: 8, placeholder: 'Szukaj po nazwie, adresie albo tagu…', empty: 'Lista jest pusta – w launcherze nie ma karty „Polecane serwery”.',
    fetch: function (q, page, size) {
      return served('featured')(q, page, size).then(function (r) { serversState(r); return r; });
    },
    row: function (s) {
      return el('div', { class: 'item' }, [
        el('div', { class: 'row' }, [el('span', { class: 'title grow', text: s.name }), el('span', { class: 'mono small soft', text: s.address })]),
        el('div', { class: 'body', text: s.description }),
        el('div', { class: 'row' }, [].concat(
          [s.special ? el('span', { class: 'pill gold', title: 'Ustawiasz to w „Partnerstwa” → „Edytuj”', text: '👑 specjalny – zawsze na górze' }) : null, s.mc ? el('span', { class: 'pill', text: s.mc }) : null, s.loader ? el('span', { class: 'pill', text: s.loader }) : null],
          (s.tags || []).map(function (t) { return el('span', { class: 'pill', text: t }); }),
          [el('button', { class: 'btn small danger right', type: 'button', text: 'Usuń', onclick: function () {
            confirmBox('Usunąć serwer z polecanych?', s.name + ' (' + s.address + ') zniknie z launchera.').then(function (yes) { if (yes) api('DELETE', 'featured/' + encodeURIComponent(s.id)).then(loaders.serwery).catch(oops); });
          } })]
        )),
      ]);
    },
  });
  /** Above the list: how many there are, and who stands on top now – the servers take turns (src/features/featured.js – bump). */
  function serversState(r) {
    $('servers-count').textContent = r.count ? r.count + ' z ' + r.max : '';
    var bump = r.bump;
    var note = $('servers-bump');
    note.hidden = !bump;
    if (bump) {
      note.textContent = 'Kolejność zmienia się ' + bump.every + (r.special ? ' – teraz pierwszy pod specjalnymi: ' : ' – teraz na górze: ') + bump.name + ' (do ' + new Date(bump.next).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' }) + ')';
    }
  }
  $('server-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var v = function (id) { return $(id).value.trim(); };
    busy(event.target, api('POST', 'featured', { name: v('server-name'), address: v('server-address'), description: v('server-description'), mc: v('server-mc'), loader: v('server-loader'), tags: v('server-tags'), icon: v('server-icon'), pack: v('server-pack') }))
      .then(function () { toast('Serwer dodany do polecanych.'); event.target.reset(); return loaders.serwery(); }).catch(oops);
  });

  /**
   * A Discord account picked by nick – the elements <prefix>-searchbox / -search / -results and <prefix>-chosen / -chosen-name /
   * -chosen-user / -chosen-avatar / -chosen-clear. → { get, set(member | null), lock(on: the account stays) }
   */
  function memberPicker(prefix, onPick) {
    var NO_AVATAR = 'https://cdn.discordapp.com/embed/avatars/0.png';
    var p = function (id) { return $(prefix + '-' + id); };
    var now = null, hits = [], on = -1, asked = 0, timer = null;
    var typed = function () { return p('search').value.trim().replace(/^@/, ''); };
    var tag = function (m) { return m.username ? '@' + m.username : 'ID ' + m.id; };
    function face(img, url) {
      img.src = url || NO_AVATAR;
      img.addEventListener('error', function () { img.src = NO_AVATAR; }, { once: true });
      return img;
    }
    function set(m) {
      now = m || null;
      p('chosen').hidden = !now;
      p('searchbox').hidden = Boolean(now);
      results(null);
      if (!now) { p('search').value = ''; return; }
      p('chosen-name').textContent = now.name || now.id;
      p('chosen-user').textContent = tag(now);
      face(p('chosen-avatar'), now.avatar);
    }
    function pick(m) { set(m); if (onPick) onPick(m); }
    function results(list, query) {
      var box = p('results');
      box.textContent = '';
      hits = list || [];
      on = -1;
      p('search').setAttribute('aria-expanded', list ? 'true' : 'false');
      p('search').removeAttribute('aria-activedescendant');
      box.hidden = !list;
      if (!list) return;
      if (!list.length) { box.appendChild(el('div', { class: 'creator-empty', text: 'Nikogo o nicku „' + query + '” na serwerze. Sprawdź pisownię – albo wklej ID konta.' })); return; }
      list.forEach(function (m, i) {
        box.appendChild(el('button', { class: 'creator-hit', type: 'button', role: 'option', id: prefix + '-hit-' + i, onclick: function () { pick(m); } }, [
          face(el('img', { class: 'creator-avatar', alt: '', width: '28', height: '28', referrerpolicy: 'no-referrer' }), m.avatar),
          el('span', { class: 'creator-who' }, [el('b', { text: m.name || m.id }), el('span', { class: 'muted small', text: tag(m) })]),
        ]));
      });
    }
    function move(step) {
      var all = p('results').querySelectorAll('.creator-hit');
      if (!all.length) return;
      on = (on + step + all.length) % all.length;
      all.forEach(function (h, i) { h.classList.toggle('on', i === on); });
      p('search').setAttribute('aria-activedescendant', all[on].id);
    }
    p('search').addEventListener('input', function () {
      var q = typed();
      clearTimeout(timer);
      if (q.length < 2) { results(null); return; }
      timer = setTimeout(function () {
        var mine = ++asked;
        api('GET', 'media/members?q=' + encodeURIComponent(q)).then(function (r) {
          if (mine === asked && typed() === q) results(r.members || [], q);
        }).catch(function (err) { if (mine === asked) { results(null); toast(err.message, true); } });
      }, 220);
    });
    p('search').addEventListener('keydown', function (event) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); move(event.key === 'ArrowDown' ? 1 : -1); }
      else if (event.key === 'Enter' && !p('results').hidden && hits.length) { event.preventDefault(); pick(hits[Math.max(0, on)]); }
      else if (event.key === 'Escape') results(null);
    });
    p('search').addEventListener('blur', function () { setTimeout(function () { if (!document.activeElement || !document.activeElement.classList.contains('creator-hit')) results(null); }, 150); });
    p('chosen-clear').addEventListener('click', function () { pick(null); p('search').focus(); });
    return { get: function () { return now; }, set: set, focus: function () { p('search').focus(); }, lock: function (locked) { p('chosen-clear').hidden = Boolean(locked); } };
  }

  var editPartner = function () {}; // (set where the partners' form is – „Inne konto…” in „Media”)
  /**
   * „Kto to na Discordzie?” – a streamer nobody has linked with a Discord account yet: who it probably is, one click each
   * (the role and the entry in „Media” come by themselves). done: what to load again.
   */
  function whoIsIt(streamer, done) {
    var set = function (m) {
      return function (event) {
        busy(event.currentTarget.closest('.who-is') || event.currentTarget, api('POST', 'partners/' + encodeURIComponent(streamer.id) + '/member', { member: m.id })).then(function (r) {
          toast(streamer.name + ' to ' + (m.name || m.id) + ' – jest już w Media' + (r.role === 'given' ? ', z rangą Streamer / Media.' : '.'));
          return done();
        }).catch(oops);
      };
    };
    var guesses = streamer.guesses || [];
    return el('div', { class: 'who-is' }, [
      el('span', { class: 'small', text: guesses.length ? 'Kto to na Discordzie?' : 'Nie wiem, kto to na Discordzie.' }),
    ].concat(guesses.map(function (m) { return el('button', { class: 'btn small', type: 'button', title: m.username ? '@' + m.username : '', text: 'To ' + (m.name || m.id), onclick: set(m) }); })));
  }

  // ── Partnerstwa (the launcher's site only): a partner's Discord server gets a post on the forum (or „Własny kanał”), its
  // Minecraft server goes to the launcher's „Polecane serwery”. The kind „Streamer / Media” gets a post under 🎬 MEDIA:
  // the stream channels are the required part, the Discord server and the Minecraft server optional – and with their
  // Discord account chosen they are in „Media” by themselves (src/features/streamermedia.js). A logo goes up as
  // soon as it is chosen (checked by the server) and waits there under a token the form sends with the partner. ──
  (function () {
    if (!$('tab-partnerstwa')) return;
    var LOGO_MAX = 2 * 1024 * 1024;
    var LOGO_HINT = $('partner-logo-hint').textContent;
    var KIND_PILL = { discord: 'kind-discord', minecraft: 'kind-minecraft', both: 'kind-both', streamer: 'kind-streamer' };
    // What the form says for a partner (the page's own words) and for a streamer – the same fields, other labels.
    var LABELS = ['name-label', 'discord-legend', 'invite-label', 'invite-hint', 'streams-legend', 'streams-hint', 'minecraft-legend', 'address-label', 'tags-hint', 'announce-label'];
    var TEXT = { partner: { title: 'Nowe partnerstwo', save: 'Dodaj partnera', name: 'np. Kraina Craftu', description: $('partner-description').placeholder }, streamer: { title: 'Nowy streamer / media', save: 'Dodaj streamera', name: 'np. Streamik', description: 'Kim jest streamer, w co gra i kiedy streamuje. Możesz pisać w kilku linijkach.' } };
    LABELS.forEach(function (id) { TEXT.partner[id] = $('partner-' + id).textContent; });
    TEXT.streamer['name-label'] = 'Nazwa streamera';
    // (the Discord and Minecraft blocks show only when „Discord” / „Minecraft” under the kind is clicked – then they are filled in)
    TEXT.streamer['discord-legend'] = 'Discord streamera';
    TEXT.streamer['invite-label'] = 'Link zaproszenia na jego serwer';
    TEXT.streamer['invite-hint'] = 'Zaproszenie bez terminu ważności („Wygasa po: Nigdy”) – bot sprawdzi je w Discordzie, a na karcie streamera będzie przycisk „Dołącz do serwera”. Nie ma własnego serwera? Odznacz „Discord” wyżej.';
    TEXT.streamer['streams-legend'] = '🎥 Kanały streamera (przynajmniej jeden)';
    TEXT.streamer['streams-hint'] = 'Wpisz tylko te, które streamer ma – wystarczy jeden. Każdy będzie przyciskiem na jego karcie i na stronie, a gdy zacznie stream, bot da znać w jego poście. Z tych samych kont bot liczy mu filmy i streamy w „Media”.';
    TEXT.streamer['minecraft-legend'] = 'Serwer Minecraft streamera';
    TEXT.streamer['address-label'] = 'Adres serwera';
    TEXT.streamer['tags-hint'] = 'Do 5 – tag „streamer” bot dodaje sam.';
    TEXT.streamer['announce-label'] = 'Ogłoś nowego streamera na #📢 ogłoszenia (bez pingu)';
    // logo: 'keep' (the partner's own, or none), 'new' (upload holds the token), 'remove' (take the saved one off);
    // legacy: the partner being edited still has the old „Streamer” add-on (no new ones – a streamer is its own kind)
    var member = memberPicker('partner-member');
    var part = { list: [], info: null, editing: null, logo: 'keep', upload: null, uploading: false, saved: null, legacy: false, place: null };
    var kind = function () { var c = document.querySelector('input[name="partner-kind"]:checked'); return c ? c.value : 'discord'; };
    var v = function (id) { return $(id).value.trim(); };
    function partError(text) { $('partner-error').textContent = text || ''; $('partner-error').hidden = !text; }
    function partWarning(text) { $('partner-warning').textContent = text || ''; $('partner-warning').hidden = !text; }
    function counts() { $('partner-name-count').textContent = String($('partner-name').value.length); $('partner-description-count').textContent = String($('partner-description').value.length); }
    var STREAMS = ['twitch', 'youtube', 'kick', 'tiktok'];
    function blocks() {
      var k = kind();
      var own = k === 'streamer';
      // A streamer: the „Discord” / „Minecraft” buttons under the kind show the server fields – both optional.
      $('partner-has').hidden = !own;
      $('partner-who').hidden = !own;
      $('partner-discord').hidden = own ? !$('partner-has-discord').checked : k === 'minecraft';
      $('partner-minecraft').hidden = own ? !$('partner-has-mc').checked : k === 'discord';
      $('partner-streamer-row').hidden = own || !part.legacy || k === 'minecraft'; // only to keep or take off an old add-on
      $('partner-own-row').hidden = k === 'minecraft'; // (a Minecraft server alone has no place on Discord)
      ownHint();
      $('partner-streams').hidden = !own && (k === 'minecraft' || !part.legacy || !$('partner-streamer').checked);
      // A streamer's channels are the required part and come first; as an add-on they stay under the Discord block.
      var before = own ? $('partner-discord') : $('partner-minecraft');
      if ($('partner-streams').nextElementSibling !== before) $('partner-form').insertBefore($('partner-streams'), before);
      var t = own ? TEXT.streamer : TEXT.partner;
      LABELS.forEach(function (id) { $('partner-' + id).textContent = t[id]; });
      $('partner-name').placeholder = t.name;
      $('partner-description').placeholder = t.description;
      if (!part.editing) { $('partner-form-title').textContent = t.title; $('partner-save').textContent = t.save; }
    }
    /** A partner being edited who changes place: what goes and what comes, before „Zapisz zmiany”. */
    function ownHint() {
      var wants = $('partner-own').checked;
      var text = !part.place || wants === !part.place.post ? '' : wants ? 'Po zapisaniu bot zrobi kanał, a post na forum zniknie.' : 'Po zapisaniu bot zrobi post na forum, a kanał #' + part.place.name + ' zniknie – razem ze wszystkim, co na nim napisano.';
      $('partner-own-hint').textContent = text;
      $('partner-own-hint').hidden = !text;
    }
    /** Under the streamer's fields: which platforms the bot follows by itself, and what .env still needs. */
    function streamStatus() {
      var box = $('partner-stream-status');
      box.textContent = '';
      var st = (part.info && part.info.streams) || {};
      STREAMS.forEach(function (key) {
        var x = st[key];
        if (!x) return;
        var text = x.followed && x.trouble ? x.label + ' – teraz nie odpowiada botowi (' + x.trouble.message + '). Spróbuje sam ponownie.'
          : x.followed ? x.label + ' – bot sam sprawdza live co 2 minuty' + (key === 'tiktok' ? ' (nieoficjalnie – TikTok może to czasem zablokować)' : '')
            : x.label + ' – przycisk z linkiem; żeby bot sam ogłaszał live, dodaj w .env bota: ' + x.missing.join(', ');
        box.appendChild(el('li', { class: x.followed && !x.trouble ? 'ok' : 'warn', text: text }));
      });
    }
    /** The square preview: the new file, the saved logo, or the icon address – else the word „Logo”. */
    function preview(src) {
      var img = $('partner-logo-img');
      if (!src) { img.hidden = true; img.removeAttribute('src'); $('partner-logo-empty').hidden = false; return; }
      img.src = src;
      img.hidden = false;
      $('partner-logo-empty').hidden = true;
    }
    function iconPreview() {
      if (part.logo === 'new' || (part.logo === 'keep' && part.saved)) return;
      var icon = v('partner-icon');
      preview(/^https:\/\/\S+\.\S+$/.test(icon) ? icon : null);
    }
    function logoButtons() { $('partner-logo-remove').hidden = !(part.logo === 'new' || (part.logo === 'keep' && part.saved)); }
    function reset() {
      part.editing = null;
      part.logo = 'keep';
      part.upload = null;
      part.saved = null;
      part.legacy = false;
      part.place = null;
      $('partner-form').reset();
      $('partner-form-title').textContent = 'Nowe partnerstwo';
      $('partner-save').textContent = 'Dodaj partnera';
      $('partner-cancel').hidden = true;
      $('partner-announce-row').hidden = false;
      member.set(null);
      $('partner-logo-hint').textContent = LOGO_HINT;
      preview(null);
      logoButtons();
      blocks();
      counts();
      partError('');
    }
    function edit(p) {
      reset();
      part.editing = p.id;
      part.saved = p.logo;
      document.querySelector('input[name="partner-kind"][value="' + p.kind + '"]').checked = true;
      $('partner-name').value = p.name;
      $('partner-description').value = p.description;
      $('partner-icon').value = p.icon || '';
      $('partner-invite').value = (p.discord && p.discord.invite) || ''; // (a streamer's channel without a server of their own has none)
      var mc = p.minecraft || {};
      $('partner-address').value = mc.address || '';
      $('partner-mc').value = mc.mc || '';
      $('partner-mc-to').value = mc.mcTo || '';
      var st = p.streamer || {};
      part.legacy = p.kind !== 'streamer' && Boolean(p.streamer);
      $('partner-streamer').checked = Boolean(p.streamer);
      part.place = (p.discord && p.discord.channel) || null;
      $('partner-own').checked = Boolean(p.ownChannel);
      $('partner-has-discord').checked = p.kind === 'streamer' && Boolean(p.discord && p.discord.invite);
      $('partner-has-mc').checked = p.kind === 'streamer' && Boolean(mc.address);
      STREAMS.forEach(function (key) { $('partner-' + key).value = st[key] || ''; });
      member.set(p.member || null);
      $('partner-loader').value = mc.loader || '';
      $('partner-tags').value = (mc.tags || []).join(', ');
      $('partner-pack').value = mc.pack || '';
      $('partner-special').checked = mc.special === true;
      $('partner-form-title').textContent = 'Edycja: ' + p.name;
      $('partner-save').textContent = 'Zapisz zmiany';
      $('partner-cancel').hidden = false;
      $('partner-announce-row').hidden = true;
      preview(p.logo || p.image);
      logoButtons();
      blocks();
      counts();
      $('partner-form').scrollIntoView({ block: 'start', behavior: 'smooth' });
      $('partner-name').focus({ preventScroll: true });
    }

    // The logo: checked here (type, size) for a quick answer, then by the server (what the file really is, its pixels).
    $('partner-logo-file').addEventListener('change', function () {
      var file = $('partner-logo-file').files[0];
      if (!file) return;
      partError('');
      var fail = function (text) { partError(text); $('partner-logo-file').value = ''; };
      if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type) && !/\.(png|jpe?g|webp|gif)$/i.test(file.name)) return fail('Logo musi być obrazkiem PNG, JPG, WebP albo GIF.');
      if (file.size > LOGO_MAX) return fail('Ten plik ma ' + (Math.ceil(file.size / 104857.6) / 10).toFixed(1).replace('.', ',') + ' MB – logo może mieć najwyżej 2 MB. Zmniejsz je (np. na squoosh.app) i spróbuj ponownie.');
      part.uploading = true;
      $('partner-save').disabled = true;
      $('partner-logo-hint').textContent = 'Wgrywam logo…';
      fetch('/api/admin/partners/logo', { method: 'PUT', credentials: 'same-origin', headers: { accept: 'application/json', 'content-type': file.type || 'application/octet-stream' }, body: file }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (res.status === 401) signedOut();
          if (!res.ok) throw new Error(data.error || 'Nie udało się wgrać logo. Spróbuj ponownie.');
          return data;
        });
      }).then(function (r) {
        part.logo = 'new';
        part.upload = r.upload;
        // The preview straight from the file (a data: address – the page's rules allow no blob:).
        var reader = new FileReader();
        reader.onload = function () { preview(reader.result); };
        reader.readAsDataURL(file);
        $('partner-logo-hint').textContent = 'Logo gotowe (' + r.width + '×' + r.height + ' px) – zapisze się razem z partnerem.';
        logoButtons();
      }).catch(function (err) {
        fail(err.message);
        $('partner-logo-hint').textContent = LOGO_HINT;
      }).then(function () { part.uploading = false; $('partner-save').disabled = false; });
    });
    $('partner-logo-remove').addEventListener('click', function () {
      part.logo = part.saved ? 'remove' : 'keep';
      part.upload = null;
      $('partner-logo-file').value = '';
      $('partner-logo-hint').textContent = part.saved ? 'Logo zostanie usunięte, gdy zapiszesz zmiany.' : LOGO_HINT;
      if (part.saved) part.saved = null;
      preview(null);
      iconPreview();
      logoButtons();
    });
    $('partner-icon').addEventListener('input', iconPreview);
    $('partner-name').addEventListener('input', counts);
    $('partner-description').addEventListener('input', counts);
    $('partner-kinds').addEventListener('change', function () { blocks(); partError(''); });
    $('partner-own').addEventListener('change', ownHint);
    $('partner-streamer').addEventListener('change', function () { blocks(); partError(''); if ($('partner-streamer').checked && !$('partner-streams').hidden) $('partner-twitch').focus(); });
    $('partner-has').addEventListener('change', function (event) {
      blocks();
      partError('');
      if (event.target.checked) $(event.target.id === 'partner-has-discord' ? 'partner-invite' : 'partner-address').focus();
    });
    $('partner-cancel').addEventListener('click', function () { reset(); draw(); });
    /** From „Media”: this streamer's form, to choose another account. */
    editPartner = function (id) {
      show('partnerstwa');
      loaders.partnerstwa().then(function () {
        var p = part.list.filter(function (one) { return one.id === id; })[0];
        if (!p) return;
        edit(p);
        draw();
        member.focus();
      }).catch(oops);
    };

    function badge(p) { return el('span', { class: 'pill partner-kind ' + KIND_PILL[p.kind], text: p.kindLabel }); }
    /** One partner or streamer: logo, kind, the post or channel and its links, edit / end. */
    function partnerItem(p) {
      var logo = p.image ? el('img', { class: 'partner-thumb', src: p.image, alt: '', referrerpolicy: 'no-referrer' }) : el('span', { class: 'partner-thumb none', text: (p.name[0] || '?').toUpperCase() });
      var links = [];
      var own = p.kind === 'streamer';
      if (p.discord) {
        // Our post and its forum, or their own channel and its category; the invite only when they have a server.
        var at = p.discord.channel;
        links.push(at ? el('a', { class: 'btn small', href: at.url, target: '_blank', rel: 'noopener', title: at.category ? (at.post ? 'Post na forum ' : 'Własny kanał w kategorii ') + at.category : '', text: at.post ? 'Post na forum' : '#' + at.name }) : el('span', { class: 'pill warn', title: 'Ktoś usunął ' + (p.ownChannel ? 'kanał' : 'post') + ' na Discordzie – kliknij „Edytuj” i „Zapisz zmiany”, a bot zrobi go od nowa.', text: (p.ownChannel ? 'kanał' : 'post') + ' usunięty' }));
        if (at && !at.post) links.push(el('span', { class: 'pill', text: 'własny kanał' }));
        if (at && at.category) links.push(el('span', { class: 'muted small partner-where', text: (at.post ? '#' : 'w ') + at.category }));
        if (p.discord.invite) links.push(el('a', { class: 'small', href: p.discord.invite, target: '_blank', rel: 'noopener', text: p.discord.invite.replace(/^https:\/\//, '') }));
      }
      if (p.streamer) {
        (p.streamer.links || []).forEach(function (l) {
          var on = (p.streamer.live || []).indexOf(l.platform) !== -1;
          links.push(el('a', { class: 'small' + (on ? ' partner-live' : ''), href: l.url, target: '_blank', rel: 'noopener', title: on ? 'Teraz na żywo – informacja jest na Discordzie u ' + (own ? 'streamera' : 'partnera') : '', text: (on ? '🔴 ' : '') + l.label }));
        });
      }
      if (p.minecraft) {
        links.push(el('code', { class: 'partner-ip', text: p.minecraft.address + (p.minecraft.version ? ' · ' + p.minecraft.version : '') }));
        if (p.minecraft.special) links.push(el('span', { class: 'pill gold', title: 'Zawsze na górze „Polecanych serwerów” w launcherze, w złotej ramce', text: '👑 serwer specjalny' }));
        if (!p.minecraft.featured) links.push(el('span', { class: 'pill warn', title: 'Ktoś usunął go z „Polecanych serwerów” – „Edytuj” i „Zapisz zmiany” doda go z powrotem.', text: 'nie ma go w polecanych' }));
      }
      var facts = [p.discord && p.discord.memberCount ? people(p.discord.memberCount) + ' na Discordzie' : '', 'dodany ' + when(p.addedAt) + (p.addedBy ? ' · ' + (p.addedBy.name || p.addedBy.id) : ''), p.bumpedAt ? 'bump ' + when(p.bumpedAt) : ''].filter(Boolean).join(' · ');
      return el('div', { class: 'item partner-item' + (part.editing === p.id ? ' plan-editing' : '') }, [
        el('div', { class: 'partner-row' }, [logo, el('div', { class: 'grow' }, [el('div', { class: 'row' }, [el('span', { class: 'title', text: p.name }), badge(p)]), el('div', { class: 'muted small', text: facts })])]),
        el('div', { class: 'body', text: p.description }),
        links.length ? el('div', { class: 'row partner-links' }, links) : null,
        own && p.member ? el('div', { class: 'row small' }, [el('span', { class: 'pill', title: 'Ma rangę 🎬 Streamer / Media, a bot liczy jego filmy i streamy', text: '🎬 w Media jako ' + (p.member.name || p.member.id) }), p.member.onServer ? null : el('span', { class: 'pill warn', text: 'nie ma go na serwerze' })].filter(Boolean)) : null,
        own && !p.member && (p.guesses || []).length ? whoIsIt(p, function () { return loaders.partnerstwa(); }) : null,
        own && !p.member && !(p.guesses || []).length ? el('div', { class: 'row small' }, [el('span', { class: 'pill warn', title: 'Bez konta Discord bot nie da mu rangi i nie policzy jego filmów. Kliknij „Edytuj” i wybierz konto.', text: 'bez konta Discord – nie ma go w Media' })]) : null,
        el('div', { class: 'row' }, [
          p.discord ? el('button', { class: 'btn small partner-bump', type: 'button', title: 'Nowy post na samej górze, z pingiem', text: '⬆ Bump', onclick: function () { askBump(p); } }) : null,
          el('button', { class: 'btn small', type: 'button', text: 'Edytuj', onclick: function () { edit(p); draw(); } }),
          el('button', { class: 'btn small danger', type: 'button', text: own ? 'Usuń' : 'Zakończ', onclick: function () { askDelete(p); } }),
        ]),
      ]);
    }
    var partnerPager = pager({
      box: $('partner-list'), size: 20, row: partnerItem, placeholder: 'Szukaj po nazwie, nicku albo IP…',
      empty: 'Nie ma jeszcze partnerów ani streamerów. Dodaj pierwszego w formularzu obok (streamera – rodzaj „Streamer / Media”) – do tego czasu strona „Partnerzy” zachęca do współpracy.',
      text: function (p) { return [p.name, p.kindLabel, p.description, p.minecraft && p.minecraft.address, p.member && [p.member.name, p.member.username], p.discord && p.discord.channel && p.discord.channel.name, p.ownChannel && 'własny kanał', p.streamer && (p.streamer.links || []).map(function (l) { return [l.label, l.url]; })]; },
    });
    function draw() {
      partnerPager.set(part.list);
      var info = part.info || {};
      var st = info.streamers || {};
      var owns = part.list.filter(function (p) { return p.kind === 'streamer'; }).length;
      var channels = part.list.filter(function (p) { return p.ownChannel; }).length;
      $('partner-count').textContent = info.max ? 'partnerzy: ' + (part.list.length - owns) + (st.max ? ' · streamerzy: ' + owns : '') + (channels ? ' · własny kanał: ' + channels : '') : '';
    }

    /** „Bump”: the post goes and comes back as the newest, with a ping for 🤝 Ping partnerski – said first, one click = one ping. */
    function askBump(p) {
      var post = !(p.discord.channel && !p.discord.channel.post) && !p.ownChannel;
      confirmBox('Podbić ' + p.name + ' na samą górę?', 'Bot usunie obecny ' + (post ? 'post (razem z tym, co ktoś pod nim napisał), zrobi nowy na samej górze forum' : 'kanał (razem z tym, co ktoś na nim napisał), zrobi nowy nad kanałami innych') + ' i wyśle w nim jeden ping roli 🤝 Ping partnerski.' + (p.bumpedAt ? ' Ostatni bump: ' + when(p.bumpedAt) + '.' : ''), '⬆ Bump').then(function (yes) {
        if (!yes) return null;
        toast('Robię bump: ' + p.name + '…');
        return api('POST', 'partners/' + encodeURIComponent(p.id) + '/bump', {}).then(function (r) {
          toast(r.warning || p.name + ' jest na samej górze – ping wysłany.', Boolean(r.warning));
          return loaders.partnerstwa();
        });
      }).catch(oops);
    }

    /** „Zakończ”: what goes, and the goodbye on #📢 ogłoszenia (ticked by default). */
    function askDelete(p) {
      var dialog = $('partner-delete');
      var own = p.kind === 'streamer';
      var what = [];
      if (p.discord) what.push(!p.discord.channel ? 'jego ' + (p.ownChannel ? 'kanał' : 'post') + ' z Discorda (jeśli jeszcze jest)' : p.discord.channel.post ? 'post z forum na Discordzie' : 'kanał #' + p.discord.channel.name + ' z Discorda');
      if (p.minecraft) what.push('serwer ' + p.minecraft.address + ' z polecanych w launcherze');
      $('partner-delete-title').textContent = own ? 'Usunąć streamera ' + p.name + '?' : 'Zakończyć partnerstwo z ' + p.name + '?';
      $('partner-delete-yes').textContent = own ? 'Usuń streamera' : 'Zakończ partnerstwo';
      $('partner-delete-text').textContent = 'Bot usunie ' + (what.length ? what.join(' i ') + ', ' : '') + 'kartę ze strony „Partnerzy”' + (p.logo ? ' i logo' : '') + '.' + (p.member ? ' Zniknie też z Media, a bot zabierze mu rangę 🎬 Streamer / Media – chyba że ktoś zmieniał jego wpis w „Media”, wtedy zostaje tam.' : '') + ' Tego nie da się cofnąć.';
      var announce = $('partner-delete-announce');
      var canAnnounce = Boolean(part.info && part.info.announcements);
      announce.checked = canAnnounce;
      announce.disabled = !canAnnounce;
      announce.parentNode.title = canAnnounce ? '' : 'Na serwerze nie ma kanału #📢 ogłoszenia.';
      $('partner-delete-error').hidden = true;
      $('partner-delete-yes').disabled = false;
      $('partner-delete-no').onclick = function () { dialog.close(); };
      $('partner-delete-form').onsubmit = function (event) {
        event.preventDefault();
        $('partner-delete-yes').disabled = true;
        api('DELETE', 'partners/' + encodeURIComponent(p.id) + '?announce=' + (announce.checked ? '1' : '0')).then(function (r) {
          dialog.close();
          if (part.editing === p.id) reset();
          var done = own ? 'Streamer usunięty' : 'Partnerstwo zakończone';
          if (r.announced && !r.announced.ok) toast(done + ', ale ogłoszenie nie wyszło: ' + r.announced.error, true);
          else toast(r.announced ? done + ' – pożegnanie jest na #ogłoszenia.' : done + '.');
          return loaders.partnerstwa();
        }).catch(function (err) {
          $('partner-delete-error').textContent = err.message;
          $('partner-delete-error').hidden = false;
          $('partner-delete-yes').disabled = false;
        });
      };
      dialog.showModal();
    }

    loaders.partnerstwa = function () {
      return api('GET', 'partners').then(function (r) {
        part.list = r.partners;
        part.info = r.info;
        var info = r.info || {};
        var missing = [];
        if (!info.category) missing.push('Na Discordzie nie ma jeszcze kategorii 🤝 PARTNERSTWA – bot zrobi ją sam przy pierwszym partnerze z Discordem (albo dodaj ją komendą /zbuduj tylko:update).');
        if (info.streamers && !info.streamers.category) missing.push('Na Discordzie nie ma jeszcze kategorii 🎬 MEDIA – bot zrobi ją sam przy pierwszym streamerze (albo dodaj ją komendą /zbuduj tylko:update).');
        var problem = !info.built ? 'Bot nie widzi jeszcze zbudowanego serwera Discord – partnerów dodasz, gdy będzie połączony (serwer buduje komenda /zbuduj).' : missing.join(' ');
        $('partner-setup').textContent = problem;
        $('partner-setup').hidden = !problem;
        var announce = $('partner-announce');
        announce.disabled = !info.announcements;
        $('partner-announce-row').title = info.announcements ? '' : 'Na serwerze nie ma kanału #📢 ogłoszenia.';
        if (!info.announcements) announce.checked = false;
        streamStatus();
        draw();
      });
    };

    $('partner-form').addEventListener('submit', function (event) {
      event.preventDefault();
      var k = kind();
      var own = k === 'streamer'; // a streamer of their own: the channels required, Discord and Minecraft only when clicked
      var discord = own ? $('partner-has-discord').checked : k !== 'minecraft';
      var minecraft = own ? $('partner-has-mc').checked : k !== 'discord';
      var streamer = own || (discord && part.legacy && $('partner-streamer').checked);
      var f = { name: v('partner-name'), kind: k, description: v('partner-description'), icon: v('partner-icon'), invite: discord ? v('partner-invite') : '', address: minecraft ? v('partner-address') : '', mc: minecraft ? v('partner-mc') : '', mcTo: minecraft ? v('partner-mc-to') : '', loader: minecraft ? $('partner-loader').value : '', tags: minecraft ? v('partner-tags') : '', pack: minecraft ? v('partner-pack') : '', special: minecraft && $('partner-special').checked, streamer: streamer, ownChannel: k !== 'minecraft' && $('partner-own').checked };
      STREAMS.forEach(function (key) { f[key] = streamer ? v('partner-' + key) : ''; });
      if (own) f.member = member.get() ? member.get().id : '';
      var noChannel = streamer && !STREAMS.some(function (key) { return f[key]; }) ? ['Wpisz przynajmniej jeden kanał streamera: Twitch, YouTube, Kick albo TikTok.', 'partner-twitch'] : null;
      var wrong = !f.name ? ['Wpisz nazwę ' + (own ? 'streamera' : 'partnera') + '.', 'partner-name'] : !f.description ? ['Napisz kilka słów o ' + (own ? 'streamerze' : 'partnerze') + ' – opis pokaże się na karcie.', 'partner-description']
        : f.icon && !/^https:\/\//i.test(f.icon) ? ['Ikona musi być adresem obrazka zaczynającym się od https://', 'partner-icon']
          : own && noChannel ? noChannel
            : discord && !f.invite ? [own ? 'Wklej link zaproszenia na serwer Discord streamera – albo odznacz „Discord”, jeśli nie ma własnego serwera.' : 'Wklej link zaproszenia na serwer Discord partnera, np. https://discord.gg/abc123.', 'partner-invite']
              : minecraft && !f.address ? [own ? 'Wpisz adres serwera Minecraft streamera – albo odznacz „Minecraft”, jeśli nie ma własnego serwera.' : 'Wpisz adres serwera Minecraft partnera, np. mc.partner.pl.', 'partner-address']
                : minecraft && f.mcTo && !f.mc ? ['Wpisz też wersję „od”, np. od 1.21.4 do 26.3. Gdy serwer ma jedną wersję, wpisz ją tylko w „od”.', 'partner-mc']
                    : noChannel;
      if (wrong) { partError(wrong[0]); $(wrong[1]).focus(); return; }
      if (part.uploading) return;
      partError('');
      partWarning('');
      if (part.logo === 'new') f.logo = part.upload;
      else if (part.logo === 'remove') f.logo = null;
      var editing = part.editing;
      if (!editing) f.announce = $('partner-announce').checked;
      var label = $('partner-save').textContent;
      $('partner-save').textContent = editing ? 'Zapisuję…' : 'Dodaję…';
      busy(event.target, editing ? api('PUT', 'partners/' + encodeURIComponent(editing), f) : api('POST', 'partners', f)).then(function (r) {
        var news = r.announced;
        var who = own ? 'Streamer' : 'Partner';
        toast(editing ? 'Zapisano – Discord, launcher i strona są już zmienione.' : news && news.ok ? who + ' dodany i ogłoszony na Discordzie.' : who + ' dodany.');
        reset();
        var notes = [r.warning, news && !news.ok ? who + ' jest zapisany, ale ogłoszenie nie wyszło: ' + news.error : ''].filter(Boolean).join(' ');
        partWarning(notes);
        return loaders.partnerstwa();
      }, function (err) {
        $('partner-save').textContent = label;
        partError(err.message); // the form keeps everything typed
      }).catch(oops);
    });
    reset();
  })();

  // ── Kody: promo / creator codes for Hammer+ on the website, items on a code in the launcher (src/web/codes.js) ──
  (function () {
    if (!$('tab-kody')) return;
    var k = { data: null, promoEditing: null, itemEditing: null, upload: null, uploading: false, source: null, open: {}, pages: {} }; // pages: an opened inner list's page and search
    var v = function (id) { return $(id).value.trim(); };
    var num = function (id) { var x = v(id).replace(',', '.'); return x === '' ? '' : Number(x); };
    var checked = function (name) { var c = document.querySelector('input[name="' + name + '"]:checked'); return c ? c.value : null; };
    var pick = function (name, value) { var c = document.querySelector('input[name="' + name + '"][value="' + value + '"]'); if (c) c.checked = true; };
    function say(id, text) { $(id).textContent = text || ''; $(id).hidden = !text; }
    /** ms → the value of <input type="datetime-local"> (local time) and back. */
    function localInput(ms) {
      if (!ms) return '';
      var d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000);
      return d.toISOString().slice(0, 16);
    }
    var fromInput = function (id) { var x = $(id).value; return x ? new Date(x).getTime() : ''; };
    var ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I – easy to read out on a stream
    function randomCode(prefix) {
      var out = prefix || '';
      var bytes = new Uint8Array(12);
      crypto.getRandomValues(bytes);
      for (var i = 0; out.length < (prefix ? prefix.length + 4 : 8); i++) out += ALPHABET[bytes[i] % ALPHABET.length];
      return out;
    }
    var codeOnly = function (text) { return String(text || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24); };
    function copy(text, done) {
      navigator.clipboard.writeText(text).then(function () { toast(done || 'Skopiowano.'); }, function () { toast('Nie udało się skopiować – zaznacz i skopiuj ręcznie: ' + text, true); });
    }
    function plural(n, one, few, many) { var last = n % 10, tens = n % 100; return n + ' ' + (n === 1 ? one : last >= 2 && last <= 4 && (tens < 12 || tens > 14) ? few : many); }
    var day = function (ms) { return new Date(ms).toLocaleDateString('pl-PL'); };
    var STATE = { on: ['Działa', 'ok'], off: ['Wyłączony', ''], expired: ['Zakończony', 'warn'], waits: ['Czeka na start', 'warn'], used: ['Wykorzystany', 'warn'], gone: ['Rozdane', 'warn'] };
    var statePill = function (state) { return el('span', { class: 'pill ' + (STATE[state] || ['', ''])[1], text: (STATE[state] || [state])[0] }); };

    // ── Kody z rabatem ──
    function promoKind() { return checked('promo-kind') || 'promo'; }
    function promoBlocks() {
      var creator = promoKind() === 'creator';
      var was = $('promo-scope').classList.contains('all');
      $('promo-creator').hidden = !creator;
      // back from a creator code (which had everything ticked) to a promo code: its usual start, Hammer+ only
      if (was && !creator && !k.promoEditing) { $('promo-on-hammers').checked = false; $('promo-on-offers').checked = false; }
      promoScope();
    }
    var PERCENT_HINT = 'Procent zniżki od ceny planu albo paczki – od 1 do 90. Każdy produkt może mieć własny – pola „%” niżej.';
    var ticked = function (id) { return Array.prototype.map.call($(id).querySelectorAll('input:checked'), function (i) { return i.value; }); };
    /** One plan / pack in „Na co działa kod”: its tick box and the small „%” field of its own percent (empty = the main one). */
    function productRow(id, name, price, on, own) {
      var box = el('input', { type: 'checkbox', value: id });
      box.checked = on;
      var field = el('input', { type: 'number', class: 'code-own-input', min: '1', max: '90', step: '1', inputmode: 'numeric', 'data-own': id, 'data-name': name, 'aria-label': 'Własny rabat w procentach – ' + name });
      field.value = own == null ? '' : String(own);
      return el('div', { class: 'code-product' }, [
        el('label', { class: 'check' }, [box, el('span', { text: name + ' – ' + money(price, k.data.currency) })]),
        el('span', { class: 'code-own', title: 'Własny rabat tylko dla: ' + name + ' (puste = rabat z góry)' }, [field, el('span', { class: 'promo-unit', 'aria-hidden': 'true', text: '%' })]),
      ]);
    }
    /** What is typed in the „%” fields of one box: { id: text } – kept when the lists are drawn again. */
    function ownTyped(id) {
      var out = {};
      Array.prototype.forEach.call($(id).querySelectorAll('.code-own-input'), function (i) { if (i.value.trim() !== '') out[i.getAttribute('data-own')] = i.value.trim(); });
      return out;
    }
    /** The own percents the form sends: { id: n } – only products the code works on (a greyed field is not sent). */
    function ownSent(id) {
      var out = {};
      Array.prototype.forEach.call($(id).querySelectorAll('.code-own-input'), function (i) { if (!i.disabled && i.value.trim() !== '') out[i.getAttribute('data-own')] = Number(i.value.trim().replace(',', '.')); });
      return out;
    }
    function promoPlans(selected, own) {
      var box = $('promo-plans');
      box.textContent = '';
      var plans = (k.data && k.data.plans) || [];
      plans.forEach(function (p) { box.appendChild(productRow(p.id, p.name, p.price, (selected || []).indexOf(p.id) !== -1, (own || {})[p.id])); });
      if (!plans.length) box.appendChild(el('span', { class: 'muted small', text: 'Nie ma planów w cenniku – dodaj je w zakładce Hammer+.' }));
    }
    function promoOffers(selected, own) {
      var box = $('promo-offers');
      box.textContent = '';
      var offers = (k.data && k.data.offers) || [];
      offers.forEach(function (o) { box.appendChild(productRow(o.id, o.name + (o.billing === 'month' ? ' (co miesiąc)' : '') + (o.active ? '' : ' – nie w sprzedaży'), o.price, (selected || []).indexOf(o.id) !== -1, (own || {})[o.id])); });
      if (!offers.length) box.appendChild(el('span', { class: 'muted small', text: 'Nie ma jeszcze ofert – dodaj je w zakładce Hammer+ → „Oferty i subskrypcje”.' }));
    }
    function promoPacks(selected, own) {
      var box = $('promo-packs');
      box.textContent = '';
      var packs = (k.data && k.data.packs) || [];
      packs.forEach(function (p) { box.appendChild(productRow(p.id, hammersText(p.hammers), p.price, (selected || []).indexOf(p.id) !== -1, (own || {})[p.id])); });
      if (!packs.length) box.appendChild(el('span', { class: 'muted small', text: 'Nie ma paczek młotków – dodaj je w zakładce Hammer+.' }));
    }
    var hammersText = function (n) { return plural(n, 'młotek', 'młotki', 'młotków'); };
    /** The code's main percent as typed – null while it is not a whole number from 1 to 90. */
    function mainPercent() {
      var n = Number($('promo-value').value);
      return $('promo-value').value.trim() !== '' && Number.isInteger(n) && n >= 1 && n <= 90 ? n : null;
    }
    /**
     * The „%” fields follow the form: the main percent is their placeholder, and once some plans (or packs) are ticked
     * the code works only on those – the fields of the others are greyed.
     */
    function promoOwn() {
      var main = mainPercent();
      ['promo-plans', 'promo-packs', 'promo-offers'].forEach(function (id) {
        var some = ticked(id).length > 0;
        Array.prototype.forEach.call($(id).querySelectorAll('.code-product'), function (row) {
          var field = row.querySelector('.code-own-input');
          var off = (some && !row.querySelector('input[type="checkbox"]').checked) || !(k.data && k.data.canPromo);
          field.disabled = off;
          field.placeholder = main != null ? String(main) : '';
          row.classList.toggle('off', off);
          row.classList.toggle('own', !off && field.value.trim() !== '');
          if (k.data && !k.data.canPromo) row.querySelector('input[type="checkbox"]').disabled = true;
        });
      });
    }
    /**
     * „Na co działa kod”: the plans and the packs show under the thing that is ticked; then the example is counted again.
     * A creator code always works on everything (codes.js): all three are ticked and fixed, no product is picked – only
     * the „%” fields stay, for a product's own percent.
     */
    function promoScope() {
      var all = promoKind() === 'creator';
      var can = !k.data || k.data.canPromo;
      $('promo-scope').classList.toggle('all', all);
      $('promo-scope-title').textContent = all ? '🛒 Na co działa kod – na wszystko' : '🛒 Na co działa kod';
      $('promo-all-note').hidden = !all;
      var terms = k.data && k.data.support;
      $('promo-all-support').textContent = terms ? 'W Sklepie z kosmetykami widzowie wpisują go w „Wspieraj twórcę”: nie mają tam rabatu, ceny się nie zmieniają, a twórca dostaje ' + terms.percent + '% z ich zakupów w młotkach (przez ' + plural(terms.days, 'dzień', 'dni', 'dni') + ').' : '';
      $('promo-all-support').hidden = !terms;
      ['promo-on-plus', 'promo-on-hammers', 'promo-on-offers'].forEach(function (id) {
        if (all) $(id).checked = true;
        $(id).disabled = all || !can;
      });
      if (all) ['promo-plans', 'promo-packs', 'promo-offers'].forEach(function (id) { Array.prototype.forEach.call($(id).querySelectorAll('input[type="checkbox"]'), function (box) { box.checked = false; }); });
      $('promo-plans-box').hidden = !$('promo-on-plus').checked;
      $('promo-packs-box').hidden = !$('promo-on-hammers').checked;
      $('promo-offers-box').hidden = !$('promo-on-offers').checked;
      promoReward();
    }
    /** How many młotki the creator gets for a purchase paid with `paid` (grosze) – the same sum as codes.rewardOf on the server. */
    function rewardOf(type, value, paid) {
      if (type === 'none' || !(value >= 1) || !(paid > 0)) return 0;
      return Math.max(0, Math.min(type === 'percent' ? Math.round(paid * value / 100) : value, paid));
    }
    /** The reward's hint and the example under the form: what the buyer pays and what the creator gets, on real prices. */
    function promoReward() {
      var creator = promoKind() === 'creator';
      var type = creator ? $('promo-reward-type').value : 'none';
      var value = Number($('promo-reward-value').value);
      $('promo-reward-value').disabled = type === 'none' || $('promo-reward-type').disabled;
      $('promo-reward-value').max = type === 'percent' ? '100' : String((k.data && k.data.maxReward) || 100000);
      $('promo-reward-value').placeholder = type === 'percent' ? 'np. 10' : 'np. 100';
      $('promo-reward-hint').textContent = type === 'fixed' ? 'Tyle młotków twórca dostaje za każdy opłacony zakup z kodem (od 1 do ' + ((k.data && k.data.maxReward) || 100000) + ').'
        : type === 'percent' ? 'Taka część zapłaconej kwoty wraca do twórcy w młotkach (1 zł = 100 🔨) – od 1 do 100%.'
          : 'Twórca nic nie dostaje – kod tylko daje rabat jego widzom.';
      promoOwn();
      var box = $('promo-example');
      var main = mainPercent();
      var cur = k.data ? k.data.currency : 'pln';
      var least = (k.data && k.data.minimum) || 0;
      var lines = [];
      // Each plan and pack is counted with its own percent when it has one – else with the main percent (or, on a
      // code from before the percentages, with its old fixed amount).
      var sample = function (name, price, own) {
        var percent = Number.isInteger(own) && own >= 1 && own <= 90 ? own : main;
        var off = percent != null ? Math.round(price * percent / 100) : $('promo-value').value.trim() === '' && k.promoOldAmount != null ? Math.min(k.promoOldAmount, price) : null;
        if (off == null) return;
        var total = Math.max(least, price - off);
        var got = rewardOf(type, value, total);
        lines.push(name + (percent != null ? ' −' + percent + '%' : '') + ': kupujący płaci ' + money(total, cur) + ' zamiast ' + money(price, cur) + (type !== 'none' && got ? ', twórca dostaje ' + hammersText(got) + ' 🔨' : ''));
      };
      if (k.data) {
        if ($('promo-on-plus').checked) { var plans = ticked('promo-plans'); var ownPlans = ownSent('promo-plans'); k.data.plans.filter(function (p) { return !plans.length || plans.indexOf(p.id) !== -1; }).forEach(function (p) { sample(p.name, p.price, ownPlans[p.id]); }); }
        if ($('promo-on-hammers').checked) { var packs = ticked('promo-packs'); var ownPacks = ownSent('promo-packs'); (k.data.packs || []).filter(function (p) { return !packs.length || packs.indexOf(p.id) !== -1; }).forEach(function (p) { sample('Paczka ' + hammersText(p.hammers), p.price, ownPacks[p.id]); }); }
        if ($('promo-on-offers').checked) { var offers = ticked('promo-offers'); var ownOffers = ownSent('promo-offers'); (k.data.offers || []).filter(function (o) { return !offers.length || offers.indexOf(o.id) !== -1; }).forEach(function (o) { sample(o.name + (o.billing === 'month' ? ' (co miesiąc)' : ''), o.price, ownOffers[o.id]); }); }
      }
      box.textContent = '';
      box.hidden = !lines.length;
      if (!lines.length) return;
      box.appendChild(el('b', { text: 'Tak to wyjdzie:' }));
      lines.slice(0, 8).forEach(function (text) { box.appendChild(el('div', { text: text })); });
      if (type === 'fixed' && value >= 1) box.appendChild(el('div', { class: 'muted', text: 'Twórca nigdy nie dostaje więcej młotków, niż kupujący zapłacił (1 zł = 100 🔨) – żeby nie opłacało się kupować od samego siebie.' }));
    }
    // 🎬 the creator's Discord account, picked by nick from the server's members
    var CREATOR_PLATFORMS = ['tiktok', 'twitch', 'kick', 'youtube'];
    var creatorTimer = null;
    var creatorAsked = 0;
    // A Discord avatar that does not load (or none at all) leaves the round placeholder, not a broken picture.
    var NO_AVATAR = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    function creatorAvatar(img, url) {
      img.addEventListener('error', function () { if (img.getAttribute('src') !== NO_AVATAR) img.src = NO_AVATAR; });
      img.src = url || NO_AVATAR;
      return img;
    }
    function creatorPick(m) {
      k.creatorPick = m;
      $('promo-creator-chosen').hidden = !m;
      $('promo-creator-searchbox').hidden = Boolean(m);
      creatorResults(null);
      if (!m) { $('promo-creator-search').value = ''; return; }
      $('promo-creator-chosen-name').textContent = m.name || m.id;
      $('promo-creator-chosen-user').textContent = m.username ? '@' + m.username : 'ID ' + m.id;
      creatorAvatar($('promo-creator-avatar'), m.avatar);
    }
    function creatorResults(list, query) {
      var box = $('promo-creator-results');
      box.textContent = '';
      k.creatorHits = list || [];
      k.creatorOn = -1;
      $('promo-creator-search').setAttribute('aria-expanded', list ? 'true' : 'false');
      box.hidden = !list;
      if (!list) return;
      if (!list.length) { box.appendChild(el('div', { class: 'creator-empty', text: 'Nikogo o nicku „' + query + '” na serwerze. Sprawdź pisownię – albo wklej ID konta.' })); return; }
      list.forEach(function (m, i) {
        var avatar = creatorAvatar(el('img', { class: 'creator-avatar', alt: '', width: '28', height: '28', referrerpolicy: 'no-referrer' }), m.avatar);
        box.appendChild(el('button', { class: 'creator-hit', type: 'button', role: 'option', id: 'creator-hit-' + i, onclick: function () { creatorPick(m); } }, [
          avatar, el('span', { class: 'creator-who' }, [el('b', { text: m.name || m.id }), el('span', { class: 'muted small', text: m.username ? '@' + m.username : 'ID ' + m.id })]),
        ]));
      });
    }
    function creatorMove(step) {
      var hits = $('promo-creator-results').querySelectorAll('.creator-hit');
      if (!hits.length) return;
      k.creatorOn = (k.creatorOn + step + hits.length) % hits.length;
      hits.forEach(function (h, i) { h.classList.toggle('on', i === k.creatorOn); });
      $('promo-creator-search').setAttribute('aria-activedescendant', hits[k.creatorOn].id);
    }
    $('promo-creator-search').addEventListener('input', function () {
      var q = $('promo-creator-search').value.trim().replace(/^@/, '');
      clearTimeout(creatorTimer);
      if (q.length < 2) { creatorResults(null); return; }
      creatorTimer = setTimeout(function () {
        var asked = ++creatorAsked;
        api('GET', 'codes/members?q=' + encodeURIComponent(q)).then(function (r) {
          if (asked === creatorAsked && $('promo-creator-search').value.trim().replace(/^@/, '') === q) creatorResults(r.members || [], q);
        }).catch(function (err) { if (asked === creatorAsked) { creatorResults(null); toast(err.message, true); } });
      }, 220);
    });
    $('promo-creator-search').addEventListener('keydown', function (event) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); creatorMove(event.key === 'ArrowDown' ? 1 : -1); }
      else if (event.key === 'Enter' && !$('promo-creator-results').hidden && k.creatorHits && k.creatorHits.length) { event.preventDefault(); creatorPick(k.creatorHits[Math.max(0, k.creatorOn)]); }
      else if (event.key === 'Escape') creatorResults(null);
    });
    $('promo-creator-search').addEventListener('blur', function () { setTimeout(function () { if (!document.activeElement || !document.activeElement.classList.contains('creator-hit')) creatorResults(null); }, 150); });
    $('promo-creator-clear').addEventListener('click', function () { creatorPick(null); $('promo-creator-search').focus(); });

    function promoReset() {
      k.promoEditing = null;
      k.promoOldAmount = null;
      $('promo-form').reset();
      $('promo-value-hint').textContent = PERCENT_HINT;
      pick('promo-kind', 'promo');
      $('promo-code').disabled = false;
      $('promo-form-title').textContent = 'Kod promocyjny albo kod twórcy';
      $('promo-save').textContent = 'Dodaj kod';
      $('promo-cancel').hidden = true;
      promoPlans([]);
      promoPacks([]);
      promoOffers([]);
      $('promo-on-plus').checked = true;
      $('promo-on-hammers').checked = false;
      $('promo-on-offers').checked = false;
      $('promo-reward-type').value = 'none';
      creatorPick(null);
      promoBlocks();
      say('promo-error', '');
    }
    function promoEdit(p) {
      promoReset();
      k.promoEditing = p.code;
      pick('promo-kind', p.kind);
      $('promo-code').value = p.code;
      $('promo-code').disabled = true;
      // A code made before the discounts went percent-only keeps its fixed amount unless a percentage is typed in.
      k.promoOldAmount = p.percent == null && p.amount != null ? p.amount : null;
      $('promo-value').value = p.percent != null ? String(p.percent) : '';
      $('promo-value-hint').textContent = k.promoOldAmount != null ? 'Ten kod ma stary rabat −' + money(p.amount, k.data.currency) + ' – zostaw puste, żeby tak został, albo wpisz procent (1–90).' : PERCENT_HINT;
      $('promo-max').value = p.maxUses || '';
      $('promo-until').value = localInput(p.expiresAt);
      $('promo-once').checked = p.oncePerPerson;
      $('promo-first').checked = p.firstOnly;
      $('promo-note').value = p.note || '';
      $('promo-creator-name').value = p.creator ? p.creator.name : '';
      creatorPick(p.creator && p.creator.discordId ? { id: p.creator.discordId, name: p.creator.discordName || '', username: null, avatar: null } : null);
      CREATOR_PLATFORMS.forEach(function (x) { $('promo-creator-' + x).value = (p.creator && p.creator.streams && p.creator.streams[x]) ? (x === 'tiktok' ? '@' : '') + p.creator.streams[x] : ''; });
      promoPlans(p.plans, p.percents && p.percents.plans);
      promoPacks(p.packs, p.percents && p.percents.packs);
      promoOffers(p.offerIds, p.percents && p.percents.offers);
      $('promo-on-plus').checked = p.plus !== false;
      $('promo-on-hammers').checked = p.hammers === true;
      $('promo-on-offers').checked = p.offers === true;
      $('promo-creator-nick').value = (p.creator && p.creator.nick) || '';
      $('promo-reward-type').value = p.reward ? p.reward.type : 'none';
      $('promo-reward-value').value = p.reward ? String(p.reward.value) : '';
      $('promo-form-title').textContent = 'Edycja kodu ' + p.code;
      $('promo-save').textContent = 'Zapisz zmiany';
      $('promo-cancel').hidden = false;
      promoBlocks();
      drawPromos();
      $('promo-form').scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
    var shareLink = function (code) { return (k.data.site || location.origin) + '/hammer-plus?kod=' + encodeURIComponent(code); };
    /** One promo / creator code: its discount, the creator, what it brought, what can be done with it. */
    function promoItem(p) {
      var cur = k.data.currency;
      var can = k.data.canPromo;
      var title = el('div', { class: 'row' }, [
        el('code', { class: 'code-big', text: p.code }),
        el('span', { class: 'pill code-kind ' + (p.kind === 'creator' ? 'kind-both' : 'kind-discord'), text: p.kind === 'creator' ? '🎬 Kod twórcy' : '🏷️ Kod promocyjny' }),
        el('span', { class: 'pill gold', text: p.label || (p.percent != null ? '−' + p.percent + '%' : '−' + money(p.amount, cur)) }),
        p.reward ? el('span', { class: 'pill gold code-reward-pill', title: 'Młotki dla twórcy: ' + p.rewardLabel, text: '🔨 ' + (p.reward.type === 'percent' ? p.reward.value + '% kwoty' : p.reward.value + ' za zakup') }) : null,
        statePill(p.state),
      ]);
      var used = (p.maxUses ? p.uses + ' z ' + p.maxUses : String(p.uses)) + (p.uses === 1 ? ' zakup' : ' zakupów');
      var facts = [used, p.usesHammers ? 'w tym paczki młotków: ' + p.usesHammers : '', p.held ? 'czeka na płatność: ' + p.held : '', p.uses ? 'zarobione ' + money(p.revenue, cur) : '', p.uses ? 'rabaty ' + money(p.given, cur) : ''].filter(Boolean).join(' · ');
      var planNames = (p.plans || []).map(function (id) { var plan = k.data.plans.filter(function (x) { return x.id === id; })[0]; return plan ? plan.name : id; });
      var packNames = (p.packs || []).map(function (id) { var pack = (k.data.packs || []).filter(function (x) { return x.id === id; })[0]; return pack ? pack.hammers + ' 🔨' : id; });
      var scope = [p.plus !== false ? 'Hammer+: ' + (planNames.length ? planNames.join(', ') : 'każdy plan') : '', p.hammers ? 'młotki: ' + (packNames.length ? packNames.join(', ') : 'każda paczka') : ''].filter(Boolean).join(' · ');
      var rules = [p.oncePerPerson ? 'raz na osobę' : 'wiele razy na osobę', p.firstOnly ? 'tylko pierwszy zakup' : '', scope, p.expiresAt ? 'do ' + when(p.expiresAt) : ''].filter(Boolean).join(' · ');
      var actions = [el('button', { class: 'btn small', type: 'button', text: 'Kopiuj link', title: shareLink(p.code), onclick: function () { copy(shareLink(p.code), 'Skopiowano link – kod wpisze się sam w okienku zakupu.'); } })];
      if (can) {
        actions.push(el('button', { class: 'btn small', type: 'button', text: 'Edytuj', onclick: function () { promoEdit(p); } }));
        if (p.creator && p.creator.discordId) actions.push(el('button', { class: 'btn small', type: 'button', text: 'Wyślij detale na priv', onclick: function (event) {
          busy(event.target.parentNode, api('POST', 'codes/promos/' + encodeURIComponent(p.code) + '/notify', {})).then(function (r) { toast(r.dm ? 'Wysłano – ' + p.creator.name + ' ma szczegóły kodu na priv.' : 'Wiadomość nie doszła – pewnie ma zamknięte DM. Wyślij mu link sam.', !r.dm); return loaders.kody(); }).catch(oops);
        } }));
        actions.push(el('button', { class: 'btn small', type: 'button', text: p.active ? 'Wyłącz' : 'Włącz', onclick: function () {
          api('PUT', 'codes/promos/' + encodeURIComponent(p.code), { active: !p.active }).then(function () { toast(p.active ? 'Kod wyłączony.' : 'Kod znowu działa.'); return loaders.kody(); }).catch(oops);
        } }));
        actions.push(el('button', { class: 'btn small danger', type: 'button', text: 'Usuń', onclick: function () {
          confirmBox('Usunąć kod ' + p.code + '?', 'Kod przestanie działać od razu. Zakupy, które już z nim były, zostają' + (p.uses ? ', ale znikną jego liczby z tej listy' : '') + '.').then(function (yes) {
            if (!yes) return;
            api('DELETE', 'codes/promos/' + encodeURIComponent(p.code)).then(function () { toast('Kod usunięty.'); if (k.promoEditing === p.code) promoReset(); return loaders.kody(); }).catch(oops);
          });
        } }));
      }
      return el('div', { class: 'item code-item' + (k.promoEditing === p.code ? ' plan-editing' : '') + (p.state !== 'on' ? ' code-dim' : '') }, [
        title,
        p.creator ? el('div', { class: 'small code-creator', text: '🎬 ' + p.creator.name + (p.creator.discordId ? ' · Discord: ' + (p.creator.discordName ? '@' + p.creator.discordName : 'ID ' + p.creator.discordId) : ' · bez konta Discord') }) : null,
        p.creator && p.creator.links && p.creator.links.length ? el('div', { class: 'code-creator-links' }, p.creator.links.map(function (l) { return el('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer', class: 'creator-label st-' + l.platform, text: l.label }); })) : null,
        p.creator && p.creator.discordId ? el('div', { class: 'code-told ' + (p.creator.told ? (p.creator.told.ok ? 'ok' : 'bad') : ''), text: p.creator.told ? (p.creator.told.ok ? '📩 Szczegóły wysłane na priv ' + when(p.creator.told.at) : '⚠️ Wiadomość nie doszła (' + when(p.creator.told.at) + ') – pewnie ma zamknięte DM albo wyszedł z serwera') : 'Szczegóły jeszcze nie wysłane' }) : null,
        // each product's discount – only when the code gives them different percents (an own percent is lit)
        p.mixed ? el('div', { class: 'code-percents' }, (p.discounts || []).map(function (d) { return el('span', { class: 'code-percent' + (d.own ? ' own' : ''), text: d.name + ' ' + d.label }); })) : null,
        p.reward ? el('div', { class: 'small code-reward', text: '🔨 Twórca dostaje: ' + p.rewardLabel + (p.creator && p.creator.nick ? ' · konto Minecraft: ' + p.creator.nick : '') + (p.rewarded ? ' · do tej pory ' + hammersText(p.rewarded) : '') }) : null,
        // „Wspieraj twórcę” in the launcher's Sklep – players who typed this code give its creator a part of what they spend
        p.support && (p.support.buys || p.support.now) ? el('div', { class: 'small code-reward', text: '💛 Wspieraj twórcę: ' + plural(p.support.buys, 'zakup', 'zakupy', 'zakupów') + ' w Sklepie · ' + hammersText(p.support.hammers) + ' dla twórcy · wspiera teraz ' + plural(p.support.now, 'gracz', 'graczy', 'graczy') + (p.support.last ? ' · ostatnio ' + when(p.support.last) : '') }) : null,
        el('div', { class: 'small', text: facts }),
        el('div', { class: 'muted small', text: rules + (p.note ? ' · ' + p.note : '') }),
        el('div', { class: 'row' }, actions),
      ]);
    }
    var promoPager = pager({
      box: $('promo-list'), size: 20, row: promoItem, placeholder: 'Szukaj po kodzie albo twórcy…',
      empty: function () { return k.data && k.data.canPromo ? 'Nie ma jeszcze kodów. Dodaj pierwszy w formularzu obok – np. ZIMA10 na −10% albo kod dla twórcy.' : 'Nie ma jeszcze kodów z rabatem.'; },
      text: function (p) { return [p.code, p.note, p.creator && [p.creator.name, p.creator.nick, p.creator.discordName]]; },
    });
    function drawPromos() {
      var list = k.data.promos;
      var cur = k.data.currency;
      promoPager.set(list);
      $('promo-count').textContent = list.length ? plural(list.length, 'kod', 'kody', 'kodów') : '';
      var buys = list.reduce(function (s, p) { return s + p.uses; }, 0);
      var totals = $('promo-totals');
      totals.textContent = '';
      [[String(buys), 'zakupów z kodem'], [money(list.reduce(function (s, p) { return s + p.revenue; }, 0), cur), 'zarobione z kodami'], [money(list.reduce(function (s, p) { return s + p.given; }, 0), cur), 'oddane w rabatach'], [String(list.filter(function (p) { return p.kind === 'creator'; }).length), 'kodów twórców'], [String(list.reduce(function (s, p) { return s + (p.rewarded || 0) + (p.support ? p.support.hammers : 0); }, 0)) + ' 🔨', 'młotków dla twórców']].forEach(function (s) {
        totals.appendChild(el('div', { class: 'stat' }, [el('b', { text: s[0] }), el('span', { text: s[1] })]));
      });
      totals.hidden = !list.length;
    }
    ['promo-kind'].forEach(function (name) { document.querySelectorAll('input[name="' + name + '"]').forEach(function (r) { r.addEventListener('change', promoBlocks); }); });
    ['promo-on-plus', 'promo-on-hammers', 'promo-on-offers', 'promo-plans', 'promo-packs', 'promo-offers'].forEach(function (id) { $(id).addEventListener('change', promoScope); });
    ['promo-reward-type', 'promo-reward-value', 'promo-value', 'promo-plans', 'promo-packs', 'promo-offers'].forEach(function (id) { $(id).addEventListener('input', promoReward); });
    $('promo-code').addEventListener('input', function () { var c = codeOnly($('promo-code').value); if (c !== $('promo-code').value) $('promo-code').value = c; });
    $('promo-random').addEventListener('click', function () {
      var name = codeOnly($('promo-creator-name').value).replace(/[-_]/g, '').slice(0, 12);
      $('promo-code').value = promoKind() === 'creator' && name.length >= 3 ? name : randomCode();
    });
    $('promo-cancel').addEventListener('click', function () { promoReset(); drawPromos(); });
    // What the form complained about goes away once the person corrects the form – it is said again on the next save.
    $('promo-form').addEventListener('input', function () { say('promo-error', ''); });
    $('promo-form').addEventListener('submit', function (event) {
      event.preventDefault();
      var f = {
        code: v('promo-code'), kind: promoKind(), discountType: 'percent', maxUses: num('promo-max'), expiresAt: fromInput('promo-until'),
        plus: $('promo-on-plus').checked, plans: ticked('promo-plans'), hammers: $('promo-on-hammers').checked, packs: ticked('promo-packs'), offers: $('promo-on-offers').checked, offerIds: ticked('promo-offers'),
        oncePerPerson: $('promo-once').checked, firstOnly: $('promo-first').checked, note: v('promo-note'),
        creatorName: v('promo-creator-name'), creatorDiscord: k.creatorPick ? k.creatorPick.id : v('promo-creator-search').replace(/^@/, ''), creatorDiscordName: k.creatorPick ? k.creatorPick.name : '',
        creatorNick: v('promo-creator-nick'), rewardType: $('promo-reward-type').value, rewardValue: num('promo-reward-value'),
      };
      CREATOR_PLATFORMS.forEach(function (x) { f['creator' + x[0].toUpperCase() + x.slice(1)] = v('promo-creator-' + x); });
      f.percent = num('promo-value');
      if (f.percent === '' && k.promoEditing && k.promoOldAmount != null) { delete f.percent; delete f.discountType; }
      // A product's own percent: what is typed beside the plans and packs the code works on (empty = the main percent).
      f.percents = { plans: f.plus ? ownSent('promo-plans') : {}, packs: f.hammers ? ownSent('promo-packs') : {}, offers: f.offers ? ownSent('promo-offers') : {} };
      var badOwn = Array.prototype.filter.call($('promo-scope').querySelectorAll('.code-own-input'), function (i) {
        var n = Number(i.value.trim().replace(',', '.'));
        return !i.disabled && !i.closest('[hidden]') && i.value.trim() !== '' && !(Number.isInteger(n) && n >= 1 && n <= 90);
      })[0];
      var wrong = !/^[A-Z0-9_-]{4,24}$/.test(f.code) ? ['Kod: od 4 do 24 znaków – litery, cyfry, „-” i „_”. Możesz kliknąć „Losuj”.', 'promo-code']
        : f.percent === '' ? ['Wpisz rabat w procentach (1–90).', 'promo-value']
          : f.percent !== undefined && !(Number.isInteger(Number(f.percent)) && Number(f.percent) >= 1 && Number(f.percent) <= 90) ? ['Rabat w procentach: liczba całkowita od 1 do 90.', 'promo-value']
          : badOwn ? ['Własny rabat (' + badOwn.getAttribute('data-name') + '): liczba całkowita od 1 do 90 – albo puste pole, wtedy działa rabat z góry.', badOwn]
          : f.kind === 'creator' && !f.creatorName ? ['Kod twórcy potrzebuje nazwy twórcy.', 'promo-creator-name']
            : f.kind !== 'creator' && !f.plus && !f.hammers && !f.offers ? ['Zaznacz, na co działa kod: Hammer+, paczki młotków, oferty – albo kilka naraz.', 'promo-on-plus']
              : f.kind === 'creator' && f.creatorNick && !/^\w{3,16}$/.test(f.creatorNick) ? ['Nick w Minecrafcie: od 3 do 16 znaków – litery, cyfry i „_”.', 'promo-creator-nick']
                : f.kind === 'creator' && f.rewardType !== 'none' && !(Number.isInteger(Number(f.rewardValue)) && Number(f.rewardValue) >= 1 && Number(f.rewardValue) <= (f.rewardType === 'percent' ? 100 : k.data.maxReward || 100000)) ? [f.rewardType === 'percent' ? 'Młotki dla twórcy w procentach: liczba całkowita od 1 do 100.' : 'Młotki dla twórcy za zakup: liczba całkowita od 1 do ' + (k.data.maxReward || 100000) + '.', 'promo-reward-value']
                  : f.kind === 'creator' && f.rewardType !== 'none' && !f.creatorNick ? ['Żeby twórca dostawał młotki, wpisz jego nick z Minecrafta – tam trafiają.', 'promo-creator-nick'] : null;
      if (wrong) { say('promo-error', wrong[0]); (typeof wrong[1] === 'string' ? $(wrong[1]) : wrong[1]).focus(); return; }
      say('promo-error', '');
      var editing = k.promoEditing;
      busy(event.target, editing ? api('PUT', 'codes/promos/' + encodeURIComponent(editing), f) : api('POST', 'codes/promos', f)).then(function (r) {
        var told = r.dm === true ? ' Szczegóły poszły do ' + ((r.promo.creator && r.promo.creator.name) || 'twórcy') + ' na priv.' : r.dm === false ? ' Wiadomość do twórcy nie doszła – pewnie ma zamknięte DM. Wyślij mu link sam.' : '';
        var inLauncher = r.promo.hammers || r.promo.offers;
        var where = r.promo.plus !== false && inLauncher ? 'w okienku zakupu Hammer+ albo w launcherze (Sklep → Hammer+ i młotki)' : inLauncher ? 'w launcherze: Sklep → Hammer+ i młotki' : 'w okienku zakupu Hammer+ (na stronie albo w launcherze)';
        toast((editing ? 'Zapisano kod ' + r.promo.code + '.' : 'Kod ' + r.promo.code + ' działa – kupujący wpisze go ' + where + '.') + told, r.dm === false);
        promoReset();
        return loaders.kody();
      }, function (err) { say('promo-error', err.message); }).catch(oops);
    });

    // ── Przedmioty na kod ──
    var TYPE_LABEL = { cape: 'Peleryna z obrazka', skin: 'Skin', cosmetic: 'Rzecz z launchera', emote: 'Emotka' };
    var look = { key: null, shelf: '', query: '', name: '' }; // the thing the code gives, picked from everything the launcher has
    var looks = function () { return (k.data && k.data.looks) || []; };
    var lookAt = function (key) { return looks().find(function (t) { return t.key === key; }) || null; };
    /** The catalogue's key of what an item on a code gives (null: it has a picture of its own). */
    var keyOfItem = function (i) { return i.ref ? i.ref.slot + '/' + i.ref.id : i.emote ? 'emote/' + i.emote : null; };
    function itemType() { return checked('item-type') || 'thing'; }
    /** The name players see, until the owner writes another: „Tytuł: Król PvP”, „Skrzydła: Anielskie”. */
    function lookName(t) { return (t.group === 'title' ? 'Tytuł: ' + t.name : t.label).slice(0, 40); }
    function pickLook(t) {
      look.key = t.key;
      if (!v('item-name') || v('item-name') === look.name) $('item-name').value = lookName(t);
      look.name = lookName(t);
      say('item-error', '');
      drawLooks();
    }
    function drawPicked() {
      var box = $('item-picked');
      var t = lookAt(look.key);
      box.textContent = '';
      box.className = 'item-picked' + (t ? ' on' : '');
      if (!t) return void box.appendChild(el('span', { class: 'muted small', text: 'Kliknij rzecz na liście – jedną. Kilka naraz (albo z młotkami i Hammer+) daje „Kod-prezent” niżej.' }));
      box.appendChild(thingPicture(t));
      box.appendChild(el('span', { class: 'gw-thing-text' }, [el('span', { class: 'muted small', text: 'Kod daje: ' + t.groupName }), el('b', { text: t.name })]));
      if (t.waits) box.appendChild(el('span', { class: 'notice warn small item-waits', text: 'Tę rzecz ma dopiero Hammer Launcher ' + t.waits + ', a on nie jest jeszcze opublikowany. Opublikuj go, zanim rozdasz kod – w starszym launcherze gracz zobaczy, że musi go zaktualizować.' }));
    }
    function drawLooks() {
      drawPicked();
      itemWindow();
      thingShelves($('item-shelves'), looks(), look.shelf, function (id) { look.shelf = id; drawLooks(); $('item-things').scrollTop = 0; });
      var box = $('item-things');
      var at = box.scrollTop;
      // (a limited edition that is over cannot go on a new code – only the one picked already is still shown)
      var list = thingList(looks().filter(function (t) { return !t.limited || t.limited.state !== 'over' || t.key === look.key; }), look.shelf, look.query);
      box.textContent = '';
      list.forEach(function (t) { box.appendChild(thingTile(t, t.key === look.key, 'Kod da: ' + t.label, function () { pickLook(t); })); });
      if (!list.length) box.appendChild(thingNone(look.query));
      box.scrollTop = at;
    }
    /** What the date means for this very item, in words under the dates – before it is saved. */
    function itemWindow() {
      var until = fromInput('item-until');
      var t = itemType() === 'thing' ? lookAt(look.key) : null;
      var alone = itemType() !== 'thing' || $('item-og').checked || v('item-price') !== ''; // nobody else sells it: its own picture, an OG piece, „Tylko w Sklepie”
      var own = t && t.limited;
      say('item-window', [
        !until ? '' : alone ? '⏳ Po tej dacie nikt nowy go nie dostanie – ani kodem, ani w Sklepie. Mają go już tylko ci, którzy zdążyli. W launcherze ma znaczek „LIMITOWANA” i odliczanie.'
          : 'Po tej dacie kod przestanie działać, a kto zdążył, zatrzymuje rzecz.' + (own || (t && t.earned) ? '' : ' Sama rzecz dalej jest w Sklepie – żeby też była limitowana, ustaw jej datę w zakładce Sklep → „Edycje limitowane”.'),
        own && t.limited.state !== 'over' ? '⏳ „' + t.name + '” ma edycję limitowaną do ' + window.HSLimited.moment(t.limited.until) + ' – po tej dacie kod nic już nie da.' : '',
      ].filter(Boolean).join(' '));
    }
    ['item-until', 'item-from', 'item-price', 'item-og'].forEach(function (id) { $(id).addEventListener('input', itemWindow); $(id).addEventListener('change', itemWindow); });
    function itemBlocks() {
      itemWindow();
      var t = itemType();
      var picture = t === 'cape' || t === 'skin';
      $('item-picture-block').hidden = !picture;
      $('item-ref-block').hidden = t !== 'thing';
      $('item-picture-legend').textContent = t === 'skin' ? 'Skin' : 'Obrazek peleryny';
      $('item-file-label').textContent = t === 'skin' ? 'Plik skina (PNG 64×64)' : 'Obrazek z komputera';
      $('item-file-hint').textContent = t === 'skin' ? 'Skin z Minecrafta: PNG 64×64 (albo stary 64×32). Gracz dostanie go do swojej biblioteki skinów w launcherze.' : 'Dowolne zdjęcie albo grafika – panel sam zrobi z niego teksturę peleryny: przód z obrazka, środek przyciemniony, brzegi w jego kolorze. Skrzydła (elytra) też dostaną ten obrazek.';
      $('item-ready-row').hidden = t !== 'cape';
      $('item-quality-row').hidden = t !== 'cape' || $('item-ready').checked;
      $('item-variant-row').hidden = t !== 'skin';
      $('item-file').accept = t === 'skin' ? 'image/png' : 'image/png,image/jpeg,image/webp,image/gif';
    }
    function itemReset() {
      k.itemEditing = null;
      k.upload = null;
      k.source = null;
      k.sourceFile = null;
      var kind = itemType(); // the next one is usually of the same kind
      $('item-form').reset();
      pick('item-type', kind);
      document.querySelectorAll('input[name="item-type"]').forEach(function (r) { r.disabled = false; });
      $('item-form-title').textContent = 'Przedmiot na kod';
      $('item-save').textContent = 'Dodaj przedmiot';
      $('item-cancel').hidden = true;
      look.key = null;
      look.name = '';
      look.query = '';
      drawLooks();
      clearPreview();
      itemBlocks();
      say('item-error', '');
    }
    function itemEdit(i) {
      itemReset();
      k.itemEditing = i.id;
      pick('item-type', keyOfItem(i) ? 'thing' : i.type);
      document.querySelectorAll('input[name="item-type"]').forEach(function (r) { r.disabled = true; });
      $('item-name').value = i.name;
      $('item-code').value = i.code;
      $('item-description').value = i.description || '';
      look.key = keyOfItem(i);
      if (lookAt(look.key)) look.name = lookName(lookAt(look.key)); // the name follows a new choice only when it was the thing's own
      drawLooks();
      if (i.variant) $('item-variant').value = i.variant;
      $('item-max').value = i.maxPeople || '';
      $('item-from').value = localInput(i.startsAt);
      $('item-until').value = localInput(i.expiresAt);
      $('item-days').value = i.days || '';
      $('item-price').value = i.price || '';
      $('item-og').checked = i.og;
      $('item-plus').checked = i.plusOnly;
      $('item-nicks').value = (i.nicks || []).join(', ');
      if (i.picture) {
        $('item-ready').checked = true;
        loadImage(i.picture).then(function (img) { showTexture(img, i.type); }).catch(function () { /* no preview */ });
        $('item-file-hint').textContent = 'Zostaje obecny obrazek. Wybierz nowy plik, żeby go zmienić – gracze, którzy go mają, zobaczą nowy.';
      }
      $('item-form-title').textContent = 'Edycja: ' + i.name;
      $('item-save').textContent = 'Zapisz zmiany';
      $('item-cancel').hidden = false;
      itemBlocks();
      drawItems();
      $('item-form').scrollIntoView({ block: 'start', behavior: 'smooth' });
    }

    // The picture: any image → a cape texture (canvas), or a skin / ready texture as it is; then PUT codes/picture.
    function loadImage(src) {
      return new Promise(function (resolve, reject) {
        var img = new Image();
        img.onload = function () { resolve(img); };
        img.onerror = function () { reject(new Error('Tego pliku nie da się otworzyć jako obrazka.')); };
        img.src = src;
      });
    }
    function clearPreview() {
      var canvas = $('item-canvas');
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
      $('item-preview-empty').hidden = false;
      $('item-texture').hidden = true;
      $('item-texture').removeAttribute('src');
    }
    /** The average colour of a picture – the cape's edges. */
    function average(img) {
      var c = document.createElement('canvas');
      c.width = 8; c.height = 8;
      var g = c.getContext('2d');
      g.drawImage(img, 0, 0, 8, 8);
      var d = g.getImageData(0, 0, 8, 8).data;
      var r = 0, gr = 0, b = 0;
      for (var i = 0; i < d.length; i += 4) { r += d[i]; gr += d[i + 1]; b += d[i + 2]; }
      var n = d.length / 4;
      return 'rgb(' + Math.round(r / n) + ',' + Math.round(gr / n) + ',' + Math.round(b / n) + ')';
    }
    /** Draws img to cover the rectangle (cut to its proportions, centred). */
    function cover(g, img, x, y, w, h) {
      var ratio = w / h;
      var sw = img.naturalWidth, sh = img.naturalHeight;
      var cw = sw, ch = sw / ratio;
      if (ch > sh) { ch = sh; cw = sh * ratio; }
      g.drawImage(img, (sw - cw) / 2, (sh - ch) / 2, cw, ch, x, y, w, h);
    }
    /** A cape texture (64×32 units × s) made from any picture. */
    function capeFrom(img, s) {
      var c = document.createElement('canvas');
      c.width = 64 * s; c.height = 32 * s;
      var g = c.getContext('2d');
      g.imageSmoothingEnabled = s > 1;
      g.imageSmoothingQuality = 'high';
      var edge = average(img);
      g.fillStyle = edge;
      g.fillRect(0, 0, 23 * s, 17 * s); // top, bottom and the sides in the picture's colour
      cover(g, img, 1 * s, 1 * s, 10 * s, 16 * s); // the outside – what others see
      g.save(); // the inside (against the back): the same picture, mirrored and darker
      g.translate(22 * s, 0);
      g.scale(-1, 1);
      cover(g, img, 0, 1 * s, 10 * s, 16 * s);
      g.restore();
      g.fillStyle = 'rgba(0,0,0,.45)';
      g.fillRect(12 * s, 1 * s, 10 * s, 16 * s);
      cover(g, img, 22 * s, 0, 24 * s, 22 * s); // the elytra
      return c;
    }
    /** The preview: a cape's outside (big, pixel-sharp) or a skin's front – and the whole texture under it. */
    function showTexture(texture, type) {
      var canvas = $('item-canvas');
      var g = canvas.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, canvas.width, canvas.height);
      var unit = texture.width / 64;
      if (type === 'skin') {
        var u = texture.width / 64;
        var old = texture.height === texture.width / 2;
        var s = canvas.height / 32; // 16 units wide × 32 high
        var part = function (sx, sy, sw, sh, dx, dy, mirror) {
          g.save();
          if (mirror) { g.translate((dx + sw) * s + (canvas.width - 16 * s) / 2, dy * s); g.scale(-1, 1); g.drawImage(texture, sx * u, sy * u, sw * u, sh * u, 0, 0, sw * s, sh * s); }
          else g.drawImage(texture, sx * u, sy * u, sw * u, sh * u, dx * s + (canvas.width - 16 * s) / 2, dy * s, sw * s, sh * s);
          g.restore();
        };
        part(8, 8, 8, 8, 4, 0); // head
        part(40, 8, 8, 8, 4, 0); // hat layer
        part(20, 20, 8, 12, 4, 8); // body
        part(44, 20, 4, 12, 0, 8); // right arm
        if (old) part(44, 20, 4, 12, 12, 8, true); else part(36, 52, 4, 12, 12, 8); // left arm
        part(4, 20, 4, 12, 4, 20); // right leg
        if (old) part(4, 20, 4, 12, 8, 20, true); else part(20, 52, 4, 12, 8, 20); // left leg
      } else {
        g.drawImage(texture, 1 * unit, 1 * unit, 10 * unit, 16 * unit, 0, 0, canvas.width, canvas.height);
      }
      $('item-preview-empty').hidden = true;
      var url = texture.toDataURL ? texture.toDataURL('image/png') : texture.src;
      $('item-texture').src = url;
      $('item-texture').hidden = false;
    }
    function toPng(canvas) { return new Promise(function (resolve) { canvas.toBlob(resolve, 'image/png'); }); }
    function asCanvas(img) {
      var c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0);
      return c;
    }
    var PICTURE_LIMIT = 256 * 1024; // what the server takes (src/web/codes.js – PICTURE_LIMIT)
    /**
     * A ready texture (a cape texture or a skin) within the limit: the browser's own PNG of it first (it drops what the
     * file carried besides the picture); when that is bigger than the file itself – the browser packs PNGs looser than
     * most programs – the file as it is; a cape still too big goes at a smaller size with the same layout (512×256 …),
     * so it is never refused. → { blob, canvas, shrunk }
     */
    function readyTexture(t) {
      var canvas = asCanvas(k.source);
      return toPng(canvas).then(function (blob) {
        if (blob.size <= PICTURE_LIMIT) return { blob: blob, canvas: canvas };
        var file = k.sourceFile;
        if (file && file.size <= PICTURE_LIMIT && file.type === 'image/png') return { blob: file, canvas: canvas };
        return t === 'cape' ? smaller(canvas) : { blob: blob, canvas: canvas }; // a skin is 64×64 – the server says what is wrong
      });
      function smaller(src) {
        var w = [512, 256, 128, 64].filter(function (x) { return x < src.width; })[0];
        if (!w) return toPng(src).then(function (b) { return { blob: b, canvas: src, shrunk: true }; });
        var c = document.createElement('canvas');
        c.width = w; c.height = w / 2;
        var g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(src, 0, 0, c.width, c.height);
        return toPng(c).then(function (b) { return b.size <= PICTURE_LIMIT || w <= 64 ? { blob: b, canvas: c, shrunk: true } : smaller(c); });
      }
    }
    function sendPicture(t, blob) {
      return fetch('/api/admin/codes/picture?type=' + t, { method: 'PUT', credentials: 'same-origin', headers: { accept: 'application/json', 'content-type': 'image/png', 'x-hs-tab': TAB, 'x-hs-from': 'panel' }, body: blob }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (res.status === 401) signedOut();
          if (!res.ok) throw new Error(data.error || 'Nie udało się wgrać obrazka.');
          k.upload = data.upload;
          return data;
        });
      });
    }
    /** Makes the texture from the chosen file (and the quality) and sends it; k.upload holds the server's token. */
    function prepare() {
      if (!k.source) return Promise.resolve();
      var t = itemType();
      var ready = t === 'skin' || $('item-ready').checked;
      k.uploading = true;
      $('item-save').disabled = true;
      say('item-error', '');
      var tries = [Number($('item-quality').value), 256, 128, 64].filter(function (q, i, a) { return a.indexOf(q) === i && q <= Number($('item-quality').value); });
      function attempt(i) {
        var canvas = capeFrom(k.source, tries[i] / 64);
        showTexture(canvas, t);
        return toPng(canvas).then(function (blob) {
          if (blob.size > PICTURE_LIMIT && i + 1 < tries.length) return attempt(i + 1); // too detailed for 256 KB – a smaller texture
          return sendPicture(t, blob).then(function (data) {
            if (tries[i] !== Number($('item-quality').value)) toast('Obrazek ma dużo szczegółów – tekstura jest ' + data.width + '×' + data.height + ', żeby zmieściła się w 256 KB.');
          });
        });
      }
      var job = ready
        ? readyTexture(t).then(function (r) {
          showTexture(r.canvas, t);
          return sendPicture(t, r.blob).then(function (data) {
            if (r.shrunk) toast('Tekstura ma dużo szczegółów – wgrana jako ' + data.width + '×' + data.height + ', żeby zmieściła się w 256 KB.');
          });
        })
        : attempt(0);
      return job.then(function () { k.uploading = false; $('item-save').disabled = false; }, function (err) {
        k.uploading = false;
        $('item-save').disabled = false;
        k.upload = null;
        say('item-error', err.message);
      });
    }
    $('item-file').addEventListener('change', function () {
      var file = $('item-file').files[0];
      if (!file) return;
      if (file.size > 20 * 1024 * 1024) { say('item-error', 'Ten plik jest za duży (ponad 20 MB) – wybierz mniejszy obrazek.'); $('item-file').value = ''; return; }
      // read as a data: address – the page's rules (CSP) allow pictures from data:, not from blob:
      var reader = new FileReader();
      reader.onload = function () {
        loadImage(reader.result).then(function (img) { k.source = img; k.sourceFile = file; return prepare(); }, function (err) { say('item-error', err.message); $('item-file').value = ''; });
      };
      reader.onerror = function () { say('item-error', 'Nie udało się odczytać pliku – spróbuj jeszcze raz.'); };
      reader.readAsDataURL(file);
    });
    $('item-quality').addEventListener('change', function () { prepare(); });
    $('item-ready').addEventListener('change', function () { itemBlocks(); prepare(); });
    document.querySelectorAll('input[name="item-type"]').forEach(function (r) { r.addEventListener('change', function () { k.upload = null; k.source = null; k.sourceFile = null; $('item-file').value = ''; clearPreview(); itemBlocks(); }); });
    $('item-search').addEventListener('input', function () { look.query = $('item-search').value; drawLooks(); $('item-things').scrollTop = 0; });
    $('item-search').addEventListener('keydown', function (event) { if (event.key === 'Enter') event.preventDefault(); });
    $('item-code').addEventListener('input', function () { var c = codeOnly($('item-code').value); if (c !== $('item-code').value) $('item-code').value = c; });
    $('item-random').addEventListener('click', function () { $('item-code').value = randomCode(); });
    $('item-cancel').addEventListener('click', function () { itemReset(); drawItems(); });
    /** „Przedmioty” opens an item's own form here (assets/admin-things.js). */
    window.HSCodes = { edit: function (id) {
      show('kody-przedmioty');
      return loaders.kody().then(function () { var i = k.data.items.find(function (x) { return x.id === id; }); if (i) itemEdit(i); });
    } };

    function thumb(i) {
      if (i.picture) {
        var c = el('canvas', { class: 'item-thumb pixel', width: i.type === 'skin' ? '64' : '40', height: '64', 'aria-hidden': 'true' });
        loadImage(i.picture).then(function (img) {
          var g = c.getContext('2d');
          g.imageSmoothingEnabled = false;
          var u = img.naturalWidth / 64;
          if (i.type === 'skin') { g.drawImage(img, 8 * u, 8 * u, 8 * u, 8 * u, 0, 0, 64, 64); g.drawImage(img, 40 * u, 8 * u, 8 * u, 8 * u, 0, 0, 64, 64); }
          else g.drawImage(img, u, u, 10 * u, 16 * u, 0, 0, 40, 64);
        }).catch(function () { /* the list still reads */ });
        return c;
      }
      var t = lookAt(keyOfItem(i));
      return t ? el('span', { class: 'item-thumb look' }, [thingPicture(t)]) : el('span', { class: 'item-thumb icon', 'aria-hidden': 'true', text: '🎁' });
    }
    /** Until when the item can be got: „⏳ edycja limitowana do …”, over: only who made it has it; a plain code only stops working. */
    function windowText(i) {
      if (!i.window) return '';
      var from = i.state === 'waits' && i.window.from ? 'od ' + when(i.window.from) + ' ' : '';
      if (!i.window.until) return from ? 'do zdobycia ' + from.trim() : '';
      if (i.window.until <= Date.now()) return i.edition ? '⏳ edycja skończyła się ' + when(i.window.until) + ' – mają go tylko ci, którzy zdążyli' : 'kod działał do ' + when(i.window.until);
      return i.edition ? '⏳ edycja limitowana ' + from + 'do ' + when(i.window.until) + ' – potem mają go tylko ci, którzy zdążyli' : 'kod ' + from + 'do ' + when(i.window.until);
    }
    /** One item on a code: what it is, who may take it, who has it (opened: a page of them), what can be done. */
    function itemItem(i) {
      var title = el('div', { class: 'row' }, [el('span', { class: 'title', text: i.name }), i.og ? el('b', { class: 'og-badge', text: 'OG' }) : null, el('span', { class: 'pill', text: i.refName || TYPE_LABEL[i.type] }), statePill(i.state)]);
      var facts = [
        (i.maxPeople ? i.owners + ' z ' + i.maxPeople : String(i.owners)) + ' ' + (i.owners === 1 ? 'osoba ma' : 'osób ma'),
        i.days ? 'na ' + plural(i.days, 'dzień', 'dni', 'dni') : 'na zawsze',
        windowText(i),
        i.plusOnly ? 'tylko Hammer+' : '',
        i.nicks && i.nicks.length ? 'tylko: ' + i.nicks.join(', ') : '',
        i.size ? 'tekstura ' + i.size : '',
      ].filter(Boolean).join(' · ');
      // „Kto ma”: everyone who has it, the newest first – a page of 20 from the server, searched by nick
      var owners = null;
      if (k.open[i.id]) {
        var ownerRows = el('div', { class: 'stack-tight' });
        owners = el('div', { class: 'code-owners' }, [ownerRows]);
        k.pages['item:' + i.id] = k.pages['item:' + i.id] || { q: '', page: 1 };
        pager({
          box: ownerRows, size: 20, searchFrom: 21, state: k.pages['item:' + i.id], fetch: served('codes/items/' + encodeURIComponent(i.id) + '/owners'), emptyClass: 'muted small', empty: 'Nikt go jeszcze nie ma.',
          row: function (o) {
            return el('div', { class: 'row' }, [
              el('b', { text: '#' + o.n }), el('span', { class: 'grow', text: (o.nick || o.mc.slice(0, 8)) + ' · ' + day(o.at) + (o.until ? (o.holds ? ' · do ' : ' · wygasło ') + day(o.until) : '') }),
              o.holds ? el('button', { class: 'btn small danger', type: 'button', text: 'Zabierz', onclick: function () {
                confirmBox('Zabrać „' + i.name + '” graczowi ' + (o.nick || o.mc) + '?', 'Przedmiot zniknie z jego konta i z gry. Jedna sztuka wróci do puli.', 'Zabierz').then(function (yes) {
                  if (!yes) return;
                  api('DELETE', 'codes/items/' + i.id + '/owners/' + o.mc).then(function () { toast('Zabrano.'); return loaders.kody(); }).catch(oops);
                });
              } }) : null,
            ]);
          },
        }).load().catch(oops);
      }
      return el('div', { class: 'item code-item' + (k.itemEditing === i.id ? ' plan-editing' : '') + (i.state !== 'on' && i.state !== 'waits' ? ' code-dim' : '') }, [
        el('div', { class: 'partner-row' }, [thumb(i), el('div', { class: 'grow stack-tight' }, [title, el('div', { class: 'row' }, [el('code', { class: 'code-big', text: i.code })]), el('div', { class: 'muted small', text: facts }), i.description ? el('div', { class: 'small', text: i.description }) : null])]),
        el('div', { class: 'row' }, [
          el('button', { class: 'btn small', type: 'button', text: 'Kopiuj kod', onclick: function () { copy(i.code); } }),
          el('button', { class: 'btn small', type: 'button', text: 'Kto ma (' + i.owners + ')', 'aria-expanded': String(Boolean(k.open[i.id])), onclick: function () { k.open[i.id] = !k.open[i.id]; drawItems(); } }),
          el('button', { class: 'btn small', type: 'button', text: 'Edytuj', onclick: function () { itemEdit(i); } }),
          i.active && i.expiresAt && (i.state === 'on' || i.state === 'waits') ? el('button', { class: 'btn small', type: 'button', text: 'Zakończ teraz', onclick: function () {
            confirmBox('Zakończyć teraz „' + i.name + '”?', 'Od tej chwili nikt nowy go nie dostanie – ani kodem, ani w Sklepie. ' + (i.owners ? 'Kto go ma (' + plural(i.owners, 'osoba', 'osoby', 'osób') + '), ten go zachowuje.' : 'Nikt go jeszcze nie ma.'), 'Zakończ teraz').then(function (yes) {
              if (!yes) return null;
              return api('PUT', 'codes/items/' + i.id, { end: true }).then(function () { toast('Zakończone – mają go już tylko ci, którzy zdążyli.'); return loaders.kody(); });
            }).catch(oops);
          } }) : null,
          el('button', { class: 'btn small', type: 'button', text: i.active ? 'Wyłącz kod' : 'Włącz kod', onclick: function () {
            api('PUT', 'codes/items/' + i.id, { active: !i.active }).then(function () { toast(i.active ? 'Kod wyłączony – kto już ma przedmiot, ten go zachowa.' : 'Kod znowu działa.'); return loaders.kody(); }).catch(oops);
          } }),
          el('button', { class: 'btn small danger', type: 'button', text: 'Usuń', onclick: function () {
            confirmBox('Usunąć „' + i.name + '”?', 'Kod przestanie działać, a ' + (i.owners ? plural(i.owners, 'osoba straci', 'osoby stracą', 'osób straci') + ' ten przedmiot' : 'nikt go jeszcze nie ma') + '. Tego nie da się cofnąć.').then(function (yes) {
              if (!yes) return;
              api('DELETE', 'codes/items/' + i.id).then(function () { toast('Przedmiot usunięty.'); if (k.itemEditing === i.id) itemReset(); return loaders.kody(); }).catch(oops);
            });
          } }),
        ]),
        owners,
      ]);
    }
    var itemPager = pager({
      box: $('item-list'), size: 20, row: itemItem, placeholder: 'Szukaj po nazwie albo kodzie…', empty: 'Nie ma jeszcze przedmiotów na kod. Dodaj pierwszy – np. pelerynę z obrazka na kod TEST2026.',
      text: function (i) { return [i.name, i.code, i.refName, i.description, i.nicks]; },
    });
    function drawItems() {
      var list = k.data.items;
      itemPager.set(list);
      $('item-count').textContent = list.length ? plural(list.length, 'przedmiot', 'przedmioty', 'przedmiotów') : '';
    }
    $('item-form').addEventListener('submit', function (event) {
      event.preventDefault();
      if (k.uploading) return;
      var t = itemType();
      var chosen = lookAt(look.key);
      var f = {
        type: t !== 'thing' ? t : chosen && chosen.group === 'emote' ? 'emote' : 'cosmetic', name: v('item-name'), code: v('item-code'), description: v('item-description'),
        maxPeople: num('item-max'), startsAt: fromInput('item-from'), expiresAt: fromInput('item-until'), days: num('item-days'), price: num('item-price'),
        og: $('item-og').checked, plusOnly: $('item-plus').checked, nicks: v('item-nicks'),
      };
      if (t === 'skin') f.variant = $('item-variant').value;
      if (t === 'thing' && chosen) {
        var id = chosen.key.split('/')[1];
        if (f.type === 'emote') f.emote = id;
        else { f.slot = chosen.group; f.ref = id; }
      }
      if (k.upload) f.picture = k.upload;
      var needs = (t === 'cape' || t === 'skin') && !k.itemEditing && !k.upload;
      var wrong = t === 'thing' && !chosen ? ['Wybierz z listy rzecz, którą ma dawać kod – kliknij ją.', 'item-search']
        : !f.name ? ['Nazwij przedmiot – tak zobaczą go gracze w launcherze.', 'item-name']
        : !/^[A-Z0-9_-]{4,24}$/.test(f.code) ? ['Kod: od 4 do 24 znaków – litery, cyfry, „-” i „_”. Możesz kliknąć „Losuj”.', 'item-code']
          : needs ? [t === 'skin' ? 'Wybierz plik skina (PNG 64×64).' : 'Wybierz obrazek peleryny.', 'item-file'] : null;
      if (wrong) { say('item-error', wrong[0]); $(wrong[1]).focus(); return; }
      say('item-error', '');
      var editing = k.itemEditing;
      busy(event.target, editing ? api('PUT', 'codes/items/' + editing, f) : api('POST', 'codes/items', f)).then(function (r) {
        toast(editing ? 'Zapisano „' + r.item.name + '”.' : 'Gotowe – kod ' + r.item.code + ' działa w launcherze: Szafa → „Mam kod”.');
        itemReset();
        return loaders.kody();
      }, function (err) { say('item-error', err.message); }).catch(oops);
    });

    // ── Kody-prezenty: one code with a whole set – młotki, Hammer+, Sklep things, items on a code (src/web/giftcodes.js) ──
    var gift = { parts: [], kind: '', query: '', made: null };
    var giftPrizes = function () { return (k.data && k.data.giftPrizes) || { things: [], groups: [], plans: [], maxParts: 12, maxUses: 10000, maxHammers: 100000, maxDays: 3650 }; };
    var giftThing = function (key) { return giftPrizes().things.find(function (t) { return t.key === key; }) || null; };
    var giftCoins = function (n) { var last = n % 10, tens = n % 100; return Number(n).toLocaleString('pl-PL') + ' ' + (n === 1 ? 'młotek' : last >= 2 && last <= 4 && (tens < 12 || tens > 14) ? 'młotki' : 'młotków'); };
    var giftPlus = function (d) { return 'Hammer+ ' + (d === 0 ? 'na zawsze' : 'na ' + plural(d, 'dzień', 'dni', 'dni')); };
    function giftPartText(p) {
      if (p.type === 'hammers') return giftCoins(p.amount);
      if (p.type === 'plus') return giftPlus(p.days);
      var t = giftThing(p.key);
      return t ? t.label : p.key + ' (już nie ma)';
    }
    var giftIcon = function (p) { return p.type === 'hammers' ? '🔨' : p.type === 'plus' ? '💎' : (giftThing(p.key) || {}).icon || '🎁'; };
    /** Puts a part into the code – młotki and Hammer+ replace their own kind, a thing comes once. */
    function giftAdd(part) {
      var at = gift.parts.findIndex(function (p) { return p.type === part.type && (p.type !== 'thing' || p.key === part.key); });
      if (at >= 0 && part.type === 'thing') return toast('„' + giftPartText(part) + '” już jest w kodzie.', true);
      if (at >= 0) gift.parts[at] = part;
      else if (gift.parts.length >= giftPrizes().maxParts) return toast('Najwyżej ' + giftPrizes().maxParts + ' nagród w jednym kodzie.', true);
      else gift.parts.push(part);
      giftDraw();
    }
    function giftDrawSet() {
      var box = $('gift-set');
      box.textContent = '';
      var chips = el('div', { class: 'gw-chips' }, gift.parts.length ? gift.parts.map(function (p, i) {
        return el('span', { class: 'gw-chip' + (p.type === 'thing' && !giftThing(p.key) ? ' gone' : '') }, [
          el('span', { 'aria-hidden': 'true', text: giftIcon(p) }), el('span', { text: giftPartText(p) }),
          el('button', { type: 'button', class: 'gw-chip-x', 'aria-label': 'Usuń: ' + giftPartText(p), title: 'Usuń', text: '✕', onclick: function () { gift.parts.splice(i, 1); giftDraw(); } }),
        ]);
      }) : [el('span', { class: 'muted small', text: 'Nic jeszcze – dodaj młotki, Hammer+ albo kliknij rzecz niżej.' })]);
      box.appendChild(el('div', { class: 'gw-set on' }, [el('div', { class: 'gw-set-head' }, [el('b', { text: '🎁 W kodzie' }), el('span', { class: 'muted small', text: gift.parts.length + ' z ' + giftPrizes().maxParts })]), chips]));
    }
    function giftDrawThings() {
      var box = $('gift-things');
      var list = thingList(giftPrizes().things, gift.kind, gift.query);
      box.textContent = '';
      list.forEach(function (t) {
        var inSet = gift.parts.some(function (p) { return p.type === 'thing' && p.key === t.key; });
        box.appendChild(thingTile(t, inSet, inSet ? 'Już jest w kodzie' : 'Dodaj do kodu', function () { giftAdd({ type: 'thing', key: t.key }); }));
      });
      if (!list.length) box.appendChild(thingNone(gift.query));
    }
    function giftDrawKinds() {
      thingShelves($('gift-kinds'), giftPrizes().things, gift.kind, function (id) { gift.kind = id; giftDrawKinds(); giftDrawThings(); });
    }
    function giftDrawPlans() {
      var select = $('gift-plus');
      var keep = select.value;
      var seen = {};
      var options = [];
      giftPrizes().plans.forEach(function (p) { if (!seen[p.days]) { seen[p.days] = true; options.push([String(p.days), giftPlus(p.days) + ' – jak plan „' + p.name + '”']); } });
      [7, 14, 30, 90, 365, 0].forEach(function (d) { if (!seen[d]) { seen[d] = true; options.push([String(d), giftPlus(d)]); } });
      options.sort(function (a, b) { return (Number(a[0]) || 1e9) - (Number(b[0]) || 1e9); });
      options.push(['custom', 'Inna liczba dni…']);
      select.textContent = '';
      options.forEach(function (o) { select.appendChild(el('option', { value: o[0], text: o[1] })); });
      select.value = options.some(function (o) { return o[0] === keep; }) ? keep : '30';
      $('gift-days-box').hidden = select.value !== 'custom';
    }
    function giftTotal() {
      var people = Math.max(1, Number($('gift-max').value) || 1);
      var coinsAll = gift.parts.reduce(function (sum, p) { return sum + (p.type === 'hammers' ? p.amount : 0); }, 0) * people;
      $('gift-total').textContent = !gift.parts.length ? 'Dodaj przynajmniej jedną nagrodę.'
        : 'Każda osoba (najwyżej ' + plural(people, 'osoba', 'osoby', 'osób') + ') dostaje całość raz, na swoje konto Minecraft. Rzecz, którą konto już ma, nie dubluje się.' + (coinsAll ? ' Razem najwyżej ' + giftCoins(coinsAll) + '.' : '');
    }
    /** A limited edition in the code: until when it still gives it (everything else in it works on). */
    function giftLimited() {
      var ends = gift.parts.map(function (p) { return p.type === 'thing' ? giftThing(p.key) : null; }).filter(function (t) { return t && t.limited; });
      say('gift-limited', ends.map(function (t) { return '⏳ „' + t.name + '” to edycja limitowana – ' + (t.limited.state === 'waits' ? 'kod da ją od ' + window.HSLimited.moment(t.limited.from) + ' do ' : 'kod da ją tylko do ') + window.HSLimited.moment(t.limited.until) + '.'; }).concat(ends.length ? ['Reszta kodu działa dalej.'] : []).join(' '));
    }
    function giftDraw() { giftDrawSet(); giftDrawThings(); giftLimited(); giftTotal(); }
    /** The code just made, big, with „Kopiuj” – to hand over right away. */
    function giftShowMade() {
      var box = $('gift-made');
      box.textContent = '';
      box.hidden = !gift.made;
      if (!gift.made) return;
      var g = gift.made;
      box.appendChild(el('p', { class: 'small', text: 'Gotowe – nowy kod-prezent „' + g.name + '”:' }));
      box.appendChild(el('div', { class: 'row' }, [el('code', { class: 'code-big', text: g.code }), el('button', { class: 'btn small primary', type: 'button', text: 'Kopiuj kod', onclick: function () { copy(g.code, 'Kod skopiowany.'); } })]));
      box.appendChild(el('p', { class: 'muted small', text: 'Gracz wpisuje go w Hammer Launcherze: Szafa → „Mam kod”.' }));
    }
    var GIFT_STATE = { active: 'on', off: 'off', expired: 'expired', used: 'used' };
    function drawGifts() {
      var r = k.data;
      $('gift-box').hidden = !r.canGift;
      if (!r.canGift) return null;
      giftDrawPlans();
      giftDrawKinds();
      giftDraw();
      giftShowMade();
      $('gift-hammers').max = String(giftPrizes().maxHammers);
      $('gift-max').max = String(giftPrizes().maxUses);
      return giftPager.load().then(function (page) {
        if (page && !giftPager.state.q) $('gift-count').textContent = page.total ? plural(page.total, 'kod', 'kody', 'kodów') : '';
      });
    }
    /** One gift code: what it gives, how many used it, who (opened: a page of them), on / off. */
    function giftItem(g) {
      var state = GIFT_STATE[g.state] || g.state;
      var title = el('div', { class: 'row' }, [el('span', { class: 'title', text: g.name }), el('span', { class: 'pill', text: g.source.label || g.source.name }), statePill(state)]);
      var facts = [
        'wpisało ' + g.used + ' z ' + g.maxUses,
        g.expiresAt ? 'ważny do ' + when(g.expiresAt) : 'bez daty końca',
        'zrobiony ' + day(g.createdAt),
      ].join(' · ');
      // „Kto wpisał”: everyone who entered it, the newest first – a page of 20 from the server, searched by nick
      var uses = null;
      if (k.open['gift:' + g.id]) {
        var useRows = el('div', { class: 'stack-tight' });
        uses = el('div', { class: 'code-owners' }, [useRows]);
        k.pages['gift:' + g.id] = k.pages['gift:' + g.id] || { q: '', page: 1 };
        pager({
          box: useRows, size: 20, searchFrom: 21, state: k.pages['gift:' + g.id], fetch: served('codes/gifts/' + encodeURIComponent(g.id) + '/uses'), emptyClass: 'muted small', empty: 'Nikt go jeszcze nie wpisał.',
          row: function (u) { return el('div', { class: 'row' }, [el('span', { class: 'grow', text: u.nick + ' · ' + when(u.at) + (u.done ? ' · ✓ wszystko wydane' : u.failed.length ? ' · ⚠ nie wydano: ' + u.failed.join(', ') + ' (bot spróbuje jeszcze raz, gdy gracz wpisze kod ponownie)' : ' · w trakcie') })]); },
        }).load().catch(oops);
      }
      return el('div', { class: 'item code-item' + (state !== 'on' ? ' code-dim' : '') }, [
        el('div', { class: 'stack-tight' }, [
          title,
          el('div', { class: 'row' }, [el('code', { class: 'code-big', text: g.code })]),
          el('div', { class: 'small', text: '🎁 ' + g.parts.join(' · ') }),
          el('div', { class: 'muted small', text: facts }),
          g.note ? el('div', { class: 'muted small', text: '📝 ' + g.note }) : null,
        ]),
        el('div', { class: 'row' }, [
          el('button', { class: 'btn small', type: 'button', text: 'Kopiuj kod', onclick: function () { copy(g.code, 'Kod skopiowany.'); } }),
          el('button', { class: 'btn small', type: 'button', text: 'Kto wpisał (' + g.used + ')', 'aria-expanded': String(Boolean(k.open['gift:' + g.id])), onclick: function () { k.open['gift:' + g.id] = !k.open['gift:' + g.id]; giftPager.redraw().catch(oops); } }),
          el('button', { class: 'btn small', type: 'button', text: g.active ? 'Wyłącz kod' : 'Włącz kod', onclick: function () {
            api('PUT', 'codes/gifts/' + g.id, { active: !g.active }).then(function () { toast(g.active ? 'Kod wyłączony – kto już go wpisał, zachowuje nagrody.' : 'Kod znowu działa.'); return loaders.kody(); }).catch(oops);
          } }),
          g.used ? null : el('button', { class: 'btn small danger', type: 'button', text: 'Usuń', onclick: function () {
            confirmBox('Usunąć kod-prezent „' + g.name + '”?', 'Nikt go jeszcze nie wpisał – kod po prostu przestanie istnieć.').then(function (yes) {
              if (!yes) return;
              api('DELETE', 'codes/gifts/' + g.id).then(function () { toast('Kod-prezent usunięty.'); if (gift.made && gift.made.id === g.id) gift.made = null; return loaders.kody(); }).catch(oops);
            });
          } }),
        ]),
        uses,
      ]);
    }
    // Every gift code, the newest first – a page at a time from the server, searched by code, name, prize or nick.
    var giftPager = pager({
      box: $('gift-list'), size: 20, row: giftItem, fetch: served('codes/gifts'), placeholder: 'Szukaj po kodzie, nagrodzie albo nicku…',
      empty: 'Nie ma jeszcze kodów-prezentów. Zrób pierwszy – np. 500 młotków i Hammer+ na 30 dni dla zwycięzcy turnieju.',
    });
    $('gift-add-hammers').addEventListener('click', function () {
      var n = Number($('gift-hammers').value);
      var max = giftPrizes().maxHammers;
      if (!Number.isInteger(n) || n < 1 || n > max) return toast('Młotki: liczba całkowita od 1 do ' + Number(max).toLocaleString('pl-PL') + '.', true);
      giftAdd({ type: 'hammers', amount: n });
      $('gift-hammers').value = '';
    });
    $('gift-plus').addEventListener('change', function () { $('gift-days-box').hidden = $('gift-plus').value !== 'custom'; if (!$('gift-days-box').hidden) $('gift-plus-days').focus(); });
    $('gift-add-plus').addEventListener('click', function () {
      var custom = $('gift-plus').value === 'custom';
      var days = Number(custom ? $('gift-plus-days').value : $('gift-plus').value);
      if (!Number.isInteger(days) || days < (custom ? 1 : 0) || days > 3650) return toast('Hammer+: liczba dni od 1 do 3650 (albo „na zawsze”).', true);
      giftAdd({ type: 'plus', days: days });
    });
    $('gift-hammers').addEventListener('keydown', function (event) { if (event.key === 'Enter') { event.preventDefault(); $('gift-add-hammers').click(); } });
    $('gift-plus-days').addEventListener('keydown', function (event) { if (event.key === 'Enter') { event.preventDefault(); $('gift-add-plus').click(); } });
    $('gift-search').addEventListener('input', function () { gift.query = $('gift-search').value; giftDrawThings(); });
    $('gift-search').addEventListener('keydown', function (event) { if (event.key === 'Enter') event.preventDefault(); });
    $('gift-max').addEventListener('input', giftTotal);
    // a long code nobody guesses, like the bot's own (HG-XXXX-XXXX-XXXX)
    $('gift-random').addEventListener('click', function () { $('gift-code').value = ['HG', randomCode().slice(0, 4), randomCode().slice(0, 4), randomCode().slice(0, 4)].join('-'); });
    $('gift-code').addEventListener('input', function () { var x = codeOnly($('gift-code').value); if (x !== $('gift-code').value) $('gift-code').value = x; });
    $('gift-form').addEventListener('submit', function (event) {
      event.preventDefault();
      if (!gift.parts.length) { say('gift-error', 'Dodaj przynajmniej jedną nagrodę – młotki, Hammer+ albo rzecz.'); return; }
      var code = v('gift-code');
      if (code && !/^[A-Z0-9_-]{4,24}$/.test(code)) { say('gift-error', 'Kod: od 4 do 24 znaków – litery, cyfry, „-” i „_”. Puste = bot wylosuje.'); $('gift-code').focus(); return; }
      say('gift-error', '');
      var body = { parts: gift.parts.slice(), name: v('gift-name'), code: code, maxUses: num('gift-max'), expiresAt: fromInput('gift-until'), note: v('gift-note') };
      var coinsAll = gift.parts.reduce(function (sum, p) { return sum + (p.type === 'hammers' ? p.amount : 0); }, 0) * (Number(body.maxUses) || 1);
      var go = function () {
        busy(event.target, api('POST', 'codes/gifts', body)).then(function (r) {
          gift.made = r.gift;
          gift.parts = [];
          ['gift-name', 'gift-code', 'gift-until', 'gift-note', 'gift-hammers', 'gift-plus-days', 'gift-search'].forEach(function (id) { $(id).value = ''; });
          $('gift-max').value = '1';
          gift.query = '';
          toast('Gotowe – kod ' + r.gift.code + ' działa w launcherze: Szafa → „Mam kod”.');
          return loaders.kody();
        }, function (err) { say('gift-error', err.message); }).catch(oops);
      };
      // młotki are money: said once more before they are promised
      if (coinsAll > 0) confirmBox('Kod z młotkami?', 'Ten kod może dać razem najwyżej ' + giftCoins(coinsAll) + ' (' + plural(Number(body.maxUses) || 1, 'osoba', 'osoby', 'osób') + '). Bot wypłaci je sam, gdy ktoś go wpisze.', 'Zrób kod').then(function (yes) { if (yes) go(); });
      else go();
    });

    loaders.kody = function () {
      return api('GET', 'codes').then(function (r) {
        var first = !k.data;
        k.data = r;
        $('promo-owner').hidden = r.canPromo;
        Array.prototype.forEach.call($('promo-form').elements, function (input) { if (!r.canPromo) input.disabled = true; });
        if (first) { promoReset(); itemReset(); }
        else if (!k.promoEditing) { promoPlans(ticked('promo-plans'), ownTyped('promo-plans')); promoPacks(ticked('promo-packs'), ownTyped('promo-packs')); promoOffers(ticked('promo-offers'), ownTyped('promo-offers')); promoScope(); }
        drawPromos();
        drawItems();
        return drawGifts();
      });
    };
  })();

  // ── Zamówienia ──
  var STATUS = { paid: ['Opłacone', 'ok'], pending: ['Czeka na płatność', 'warn'], expired: ['Wygasło', ''], failed: ['Nieudane', 'bad'] };
  /** One of the order's e-mails: sent (to whom), on its way, or not sent – and why, in a few words (the whole reason on hover). */
  function mailLine(who, m) {
    if (!m) return null;
    var short = function (t) { t = String(t || 'nieznany błąd'); return t.length > 140 ? t.slice(0, 139) + '…' : t; };
    var text = m.state === 'sent' ? 'wysłany' + (who === 'buyer' && m.to ? ' na ' + m.to : '')
      : m.state === 'pending' ? 'w drodze…'
      : m.state === 'off' ? 'nie wysłano – e-mail nie jest włączony' + (/MAIL_PASS/.test(m.reason || '') ? ' (brak MAIL_PASS w pliku .env)' : '')
      : m.state === 'none' ? 'nie wysłano – Stripe nie podał adresu'
      : 'nie wysłano – błąd: ' + short(m.reason);
    var cls = m.state === 'sent' ? 'ok' : m.state === 'pending' ? '' : 'bad';
    return el('div', { class: 'mail-line small ' + cls, title: m.reason || '', text: (who === 'buyer' ? 'e-mail do kupującego: ' : 'e-mail do Ciebie: ') + text });
  }
  // ── Społeczność: the launcher's gallery (approve / reject the waiting pictures), the FPS ranking, blocked accounts ──
  (function () {
    if (!$('tab-spolecznosc')) return;
    var view = { state: 'pending' };
    var when = function (at) { return new Date(at).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' }); };
    var block = function (mc, name, on) {
      var go = function () { return api('PUT', 'community/blocked/' + mc, { blocked: on }).then(refresh).then(function () { toast(on ? 'Konto zablokowane.' : 'Konto odblokowane.'); }).catch(oops); };
      if (!on) return go();
      confirmBox('Zablokować ' + (name || 'to konto') + '?', 'Nie wyśle już zrzutu, zgłoszenia ani zaproszenia, a jego wyniki i zrzuty znikną ze strony. Możesz to cofnąć.').then(function (yes) { if (yes) go(); });
    };
    /** How many pictures wait / are on the site / were rejected – on the tab and on the three buttons. */
    function counts(c) {
      var count = $('community-count');
      var waiting = (c.pending || 0) + reportsNew; // pictures and reported messages
      count.textContent = String(waiting || '');
      count.hidden = !waiting;
      Array.prototype.forEach.call(document.querySelectorAll('#gallery-states button'), function (b) {
        var n = c[b.getAttribute('data-state')] || 0;
        b.setAttribute('aria-pressed', String(b.getAttribute('data-state') === view.state));
        b.textContent = b.textContent.replace(/ \(\d+\)$/, '') + ' (' + n + ')';
      });
    }
    function summary(r) {
      var stats = $('community-stats');
      stats.textContent = '';
      var o = r.overview;
      [['Graczy w społeczności', o.players], ['Teraz w launcherze', o.online], ['Par znajomych', o.friendships], ['Wyników w rankingu', o.ranking], ['Zgłoszeń błędów', o.reports]].forEach(function (x) {
        stats.appendChild(el('span', { class: 'pill' }, [x[0] + ': ', el('b', { text: String(x[1]) })]));
      });
      reportsNew = r.chat ? r.chat.reports : 0;
      counts(r.counts);
      blockedPager.set(r.blocked);
    }
    // „Zgłoszenia z czatu”: what players reported on the launcher's chat – the message with the few before it, and a decision
    var reportsNew = 0;
    var REPORT_BANS = [['Na 1 dzień', 1], ['Na 7 dni', 7], ['Na 30 dni', 30], ['Na zawsze', 0]];
    function chatTook(r) {
      var o = r.overview;
      $('chat-stats').textContent = 'rozmów: ' + o.talks + ' · grup: ' + o.groups + ' · aktywnych dziś: ' + o.active;
      $('chat-bans-box').hidden = !r.bans.length;
      $('chat-bans').textContent = '';
      r.bans.forEach(function (b) {
        $('chat-bans').appendChild(el('div', { class: 'item' }, [el('div', { class: 'row' }, [
          el('span', { class: 'title grow', text: b.name || b.mc }), el('span', { class: 'small soft', text: (b.until ? 'do ' + when(b.until) : 'na zawsze') + (b.reason ? ' · ' + b.reason : '') }),
          el('button', { class: 'btn small', type: 'button', text: 'Pozwól pisać', onclick: function () { api('PUT', 'community/chatban/' + b.mc, { days: null }).then(refresh).then(function () { toast('Może znowu pisać.'); }).catch(oops); } }),
        ])]));
      });
      return r;
    }
    var chatPager = $('chat-reports') && pager({
      box: $('chat-reports'), size: 10, placeholder: 'Szukaj po nicku albo treści…', empty: 'Nikt nic nie zgłosił.', searchFrom: 11,
      fetch: function (q, page, size) { return api('GET', 'community/chat?' + pageQuery(q, page, size)).then(chatTook); },
      row: function (r) {
        var said = function (m, cls) { return el('p', { class: 'chat-said ' + (cls || '') }, [el('b', { text: (m.name || '?') + ' ' }), el('span', { class: 'small soft', text: when(m.at) }), el('span', { class: 'chat-text', text: m.deleted ? '(usunięta)' : m.text || (m.join ? 'Zaproszenie do gry: ' + m.join : '') })]); };
        var settle = function (body, text) { return api('PUT', 'community/chat/' + r.id, body).then(refresh).then(function () { toast(text); }).catch(oops); };
        var who = r.name || r.message.name || 'ten gracz';
        var remove = el('input', { type: 'checkbox' });
        remove.checked = true;
        var done = r.state !== 'new';
        return el('div', { class: 'item chat-report' + (done ? ' done' : '') }, [
          el('div', { class: 'row' }, [el('span', { class: 'title grow', text: r.reasonText + ' · ' + who }), done ? el('span', { class: 'pill ok', text: 'załatwione' }) : el('span', { class: 'pill warn', text: 'czeka' })]),
          el('div', { class: 'small soft', text: (r.kind === 'group' ? 'grupa „' + r.group + '”' : 'rozmowa dwóch osób') + ' · zgłasza ' + (r.byName || '?') + ' · ' + when(r.at) }),
          el('div', { class: 'chat-lines' }, r.before.map(function (m) { return said(m); }).concat([said(r.message, 'reported')])),
          r.note ? el('p', { class: 'small', text: 'Dopisek: ' + r.note }) : null,
          done ? el('div', { class: 'small soft', text: [r.removed ? 'wiadomość usunięta' : '', r.banned === null || r.banned === undefined ? 'bez blokady' : r.banned ? 'blokada na ' + r.banned + ' dni' : 'blokada na zawsze'].filter(Boolean).join(' · ') }) : el('div', { class: 'row' }, [
            el('label', { class: 'check' }, [remove, el('span', { text: ' Usuń wiadomość' })]),
          ].concat(REPORT_BANS.map(function (b) {
            return el('button', { class: 'btn small' + (b[1] === 0 ? ' danger' : ''), type: 'button', text: b[0], title: 'Zablokuj pisanie: ' + who, onclick: function () {
              confirmBox('Zablokować pisanie: ' + who + '?', (b[1] ? 'Przez ' + b[1] + (b[1] === 1 ? ' dzień' : ' dni') : 'Na zawsze') + ' nie wyśle żadnej wiadomości na czacie. Możesz to cofnąć.', 'Zablokuj').then(function (yes) { if (yes) settle({ remove: remove.checked, ban: b[1] }, 'Zablokowane.'); });
            } });
          })).concat([el('button', { class: 'btn small', type: 'button', text: 'Bez kary', onclick: function () { settle({ remove: remove.checked }, 'Zgłoszenie załatwione.'); } })])),
        ]);
      },
    });
    /** The whole tab again – after a change, each list stays on its page and keeps its search. */
    function refresh() { return Promise.all([api('GET', 'community/summary').then(summary), galleryPager.load(), rankingPager.load(), chatPager && chatPager.load()]); }
    var galleryPager = pager({
      box: $('gallery-list'), size: 12, placeholder: 'Szukaj po nicku albo tytule…',
      empty: function () { return view.state === 'pending' ? 'Nic nie czeka na sprawdzenie.' : 'Pusto.'; },
      fetch: function (q, page, size) {
        return api('GET', 'community/gallery?state=' + view.state + '&' + pageQuery(q, page, size)).then(function (r) { counts(r.counts); return r; });
      },
      row: function (p) {
        var decide = function (state) { return function () { api('PUT', 'community/picture/' + p.id, { state: state }).then(refresh).then(function () { toast(state === 'approved' ? 'Zrzut jest na stronie.' : 'Zrzut odrzucony.'); }).catch(oops); }; };
        var img = el('img', { src: '/api/admin/community/picture/' + p.id, alt: p.title, loading: 'lazy' });
        return el('figure', { class: 'picture' }, [
          el('a', { href: '/api/admin/community/picture/' + p.id, target: '_blank', rel: 'noopener' }, [img]),
          el('figcaption', {}, [
            el('b', { text: p.title }),
            el('span', { class: 'small soft', text: (p.name || '?') + (p.world ? ' · ' + p.world : '') + ' · ' + p.width + '×' + p.height + ' · ' + when(p.at) }),
            p.blocked ? el('span', { class: 'pill', text: 'konto zablokowane' }) : null,
            el('div', { class: 'row' }, [
              p.state !== 'approved' ? el('button', { class: 'btn small primary', type: 'button', text: 'Zatwierdź', onclick: decide('approved') }) : null,
              p.state !== 'rejected' ? el('button', { class: 'btn small', type: 'button', text: 'Odrzuć', onclick: decide('rejected') }) : null,
              el('button', { class: 'btn small danger', type: 'button', text: 'Usuń', onclick: function () {
                confirmBox('Usunąć ten zrzut?', '„' + p.title + '” zniknie na dobre – razem z plikiem.').then(function (yes) { if (yes) api('DELETE', 'community/picture/' + p.id).then(refresh).catch(oops); });
              } }),
              p.blocked ? null : el('button', { class: 'btn small danger', type: 'button', text: 'Zablokuj konto', onclick: function () { block(p.mc, p.name, true); } }),
            ]),
          ]),
        ]);
      },
    });
    // the best result of each account on each card, the fastest first – searched by nick or card („rtx 3060”)
    var rankingPager = pager({
      box: $('ranking-list'), size: 20, fetch: served('community/ranking'), newest: false, placeholder: 'Nick albo karta (np. rtx 3060)…', empty: 'Nikt jeszcze nie wysłał wyniku.',
      row: function (e) {
        return el('div', { class: 'item' }, [
          el('div', { class: 'row' }, [el('span', { class: 'title grow', text: (e.name || '?') + ' · ' + e.avg + ' FPS' }), el('span', { class: 'small soft', text: '1% low ' + e.low1 })]),
          el('div', { class: 'body', text: e.gpu + (e.version ? ' · Minecraft ' + e.version : '') + (e.renderDistance ? ' · render ' + e.renderDistance : '') + ' · ' + when(e.at) }),
          el('div', { class: 'row' }, [
            el('button', { class: 'btn small danger', type: 'button', text: 'Usuń wynik', onclick: function () { api('DELETE', 'community/ranking/' + encodeURIComponent(e.id)).then(refresh).catch(oops); } }),
            e.blocked ? null : el('button', { class: 'btn small', type: 'button', text: 'Zablokuj konto', onclick: function () { block(e.mc, e.name, true); } }),
          ]),
        ]);
      },
    });
    var blockedPager = pager({
      box: $('blocked-list'), size: 20, empty: 'Nikt nie jest zablokowany.', text: function (b) { return [b.name, b.mc, b.reason]; },
      row: function (b) {
        return el('div', { class: 'item' }, [
          el('div', { class: 'row' }, [el('span', { class: 'title grow', text: b.name || b.mc }), el('span', { class: 'small soft', text: when(b.at) })]),
          b.reason ? el('div', { class: 'body', text: b.reason }) : null,
          el('div', { class: 'row' }, [el('button', { class: 'btn small', type: 'button', text: 'Odblokuj', onclick: function () { block(b.mc, b.name, false); } })]),
        ]);
      },
    });
    loaders.spolecznosc = refresh;
    Array.prototype.forEach.call(document.querySelectorAll('#gallery-states button'), function (b) {
      b.addEventListener('click', function () {
        view.state = b.getAttribute('data-state');
        galleryPager.state.page = 1;
        galleryPager.load().catch(oops);
      });
    });
  })();

  // ── Konkursy: the screenshot contest on /konkurs – create, edit, close, entries and votes, confirm the winners ──
  (function () {
    if (!$('tab-konkursy')) return;
    var editing = null; // the contest being edited (its id) – null: a new one
    var original = null; // …and what it was (only the dates that were changed are sent)
    var STATE = { upcoming: ['czeka na start', ''], running: ['trwa', 'ok'], ended: ['głosowanie zakończone – zatwierdź zwycięzców', 'warn'], settled: ['rozstrzygnięty', 'gold'] };
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    /** ms → the value of <input type="datetime-local"> (local time). */
    var localValue = function (ms) { var d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
    var fromLocal = function (value) { if (!value) return null; var t = new Date(value).getTime(); return isNaN(t) ? NaN : t; };
    var daysText = function (n) { return n + ' ' + (n === 1 ? 'dzień' : 'dni'); };
    var votesText = function (n) { return n + ' ' + (n === 1 ? 'głos' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'głosy' : 'głosów'); };
    function resetForm() {
      editing = null;
      original = null;
      $('contest-form').reset();
      $('contest-form-title').textContent = 'Nowy konkurs na zrzut ekranu';
      $('contest-save').textContent = 'Ogłoś konkurs';
      $('contest-cancel').hidden = true;
      $('contest-announce-row').hidden = false;
      $('contest-error').hidden = true;
      var end = new Date(Date.now() + 7 * 86400000);
      end.setHours(20, 0, 0, 0);
      $('contest-end').value = localValue(end.getTime());
    }
    function edit(c) {
      editing = c.id;
      original = c;
      $('contest-form-title').textContent = 'Zmień konkurs';
      $('contest-save').textContent = 'Zapisz zmiany';
      $('contest-cancel').hidden = false;
      $('contest-announce-row').hidden = true;
      $('contest-error').hidden = true;
      $('contest-title').value = c.title;
      $('contest-description').value = c.description || '';
      $('contest-start').value = localValue(c.start);
      $('contest-end').value = localValue(c.end);
      [1, 2, 3].forEach(function (i) { $('contest-prize-' + i).value = String(c.prizes[i - 1] || 0); });
      [1, 2, 3].forEach(function (i) { $('contest-gift-' + i).value = (c.giftWords || [])[i - 1] || ''; });
      $('contest-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    var openEntries = {}; // contest id → its „Zgłoszenia” are open
    var entryStates = {}; // contest id → the entries' page and search
    /** One contest: dates, prizes, winners (with their gift codes), the entries, what can be done now. */
    function contestItem(c) {
      var state = STATE[c.state] || [c.state, ''];
      var act = function (label, cls, run) { return el('button', { class: 'btn small' + (cls ? ' ' + cls : ''), type: 'button', text: label, onclick: run }); };
      var item = el('div', { class: 'item' }, [
        el('div', { class: 'row' }, [el('span', { class: 'title grow', text: c.title }), el('span', { class: 'pill ' + state[1], text: state[0] })]),
        el('div', { class: 'body', text: when(c.start) + ' – ' + when(c.closedAt && c.closedAt < c.end ? c.closedAt : c.end) + ' · nagrody: ' + (c.prizes.map(function (d, i) { var gift = (c.gifts || [])[i] || []; var t = [d ? daysText(d) : '', gift.length ? '🎁 ' + gift.join(' + ') : ''].filter(Boolean).join(' + '); return t ? (i + 1) + '. ' + t : null; }).filter(Boolean).join(', ') || 'brak') + ' · ' + c.entries.length + ' zgłoszeń · głosujących: ' + c.voters }),
      ]);
      if (c.winners.length) {
        item.appendChild(el('div', { class: 'body' }, c.winners.map(function (w) {
          var line = el('div', { class: 'small ' + (w.error || w.giftError ? 'bad' : ''), text: w.place + '. ' + (w.name || '?') + ' – ' + votesText(w.votes) + (w.days ? (w.granted ? ' · +' + daysText(w.days) + ' Hammer+ wydane' + (w.exp === 0 ? ' (ma Hammer+ na zawsze)' : '') + (w.dm === false ? ' · wiadomość prywatna nie doszła (kod jest w „Mój profil”)' : '') : ' · NAGRODA NIE WYDANA: ' + (w.error || '?')) : '') + (w.giftError ? ' · KOD-PREZENT NIE ZROBIONY: ' + w.giftError : '') });
          if (!w.gift) return line;
          // the place's gift code: here to hand over, and whether it reached the winner by DM / was entered
          var g = w.gift;
          return el('div', { class: 'stack-tight' }, [line, el('div', { class: 'contest-gift' }, [
            el('code', { class: 'code-big', text: g.code }),
            el('span', { class: 'muted small', text: (g.used ? '✓ wpisany na koncie ' + (g.nick || '?') + ' · ' + when(g.at) : 'jeszcze niewpisany w launcherze') + ' · ' + (g.dm === true ? 'wysłany na priv' : g.dm === false ? '⚠ wiadomość prywatna nie doszła – przekaż kod sam' : 'na priv: —') }),
            el('div', { class: 'row' }, [el('button', { class: 'btn small', type: 'button', text: 'Kopiuj kod', onclick: function () {
              navigator.clipboard.writeText(g.code).then(function () { toast('Kod skopiowany.'); }, function () { toast('Zaznacz kod i skopiuj go ręcznie.', true); });
            } })]),
          ])]);
        })));
      } else if (c.state === 'settled') item.appendChild(el('div', { class: 'body small soft', text: 'Nikt nie dostał głosu – bez zwycięzców.' }));
      // the entries, with their votes
      // (a page of 20 at a time, searched by nick – a contest can have hundreds; open / page / search stay on a redraw)
      if (c.entries.length) {
        var entries = el('details', { class: 'contest-entries' }, [el('summary', { text: 'Zgłoszenia (' + c.entries.length + ')' })]);
        var rows = el('div', { class: 'stack-tight' });
        entries.appendChild(rows);
        entries.open = Boolean(openEntries[c.id]);
        entries.addEventListener('toggle', function () { openEntries[c.id] = entries.open; });
        entryStates[c.id] = entryStates[c.id] || { q: '', page: 1 };
        pager({
          box: rows, size: 20, searchFrom: 21, state: entryStates[c.id], newest: false, placeholder: 'Szukaj zgłoszenia po nicku…', empty: 'Brak zgłoszeń.',
          text: function (e) { return [e.name, e.who, e.picture && e.picture.title]; },
          row: function (e) {
            return el('div', { class: 'row small' }, [
              e.picture ? el('a', { href: '/api/admin/community/picture/' + e.picture.id, target: '_blank', rel: 'noopener', text: '„' + e.picture.title + '”' }) : el('span', { class: 'soft', text: 'zrzut usunięty z galerii' }),
              el('span', { class: 'grow soft', text: (e.name || '?') + (e.who ? ' (Discord: ' + e.who + ')' : '') + ' · ' + votesText(e.votes) + (e.counts ? '' : ' · nie liczy się – zrzutu nie ma już w galerii') }),
              c.state === 'settled' ? null : act('Usuń', 'danger', function () {
                confirmBox('Usunąć to zgłoszenie?', '„' + (e.picture ? e.picture.title : 'zrzut') + '” (' + (e.name || '?') + ') wypadnie z konkursu razem z głosami.').then(function (yes) { if (yes) api('DELETE', 'contests/' + c.id + '/entries/' + e.id).then(draw).then(function () { toast('Zgłoszenie usunięte.'); }).catch(oops); });
              }),
            ]);
          },
        }).set(c.entries);
        item.appendChild(entries);
      }
      var buttons = el('div', { class: 'row' });
      if (c.state !== 'settled') buttons.appendChild(act('Zmień', '', function () { edit(c); }));
      if (c.state === 'running' || c.state === 'upcoming') {
        buttons.appendChild(act('Zakończ głosowanie', '', function () {
          confirmBox('Zakończyć głosowanie teraz?', 'Konkurs „' + c.title + '” przestanie przyjmować zgłoszenia i głosy. Zwycięzców zatwierdzisz osobno.', 'Zakończ').then(function (yes) { if (yes) api('POST', 'contests/' + c.id + '/close', {}).then(draw).then(function () { toast('Głosowanie zakończone.'); }).catch(oops); });
        }));
      }
      if (c.state === 'ended') {
        var announceBox = el('input', { type: 'checkbox', checked: 'checked' });
        buttons.appendChild(act('Zatwierdź zwycięzców', 'primary', function () {
          var announce = announceBox.checked;
          confirmBox('Zatwierdzić zwycięzców?', 'Trzy zgłoszenia z największą liczbą głosów (co najmniej 1 głos) wygrywają. Nagrody Hammer+ od razu trafią na ich konta Minecraft' + ((c.gifts || []).some(function (x) { return x && x.length; }) ? ', a kody-prezenty pójdą do nich na priv (zobaczysz je też tutaj)' : '') + ' – tego nie da się cofnąć.', 'Zatwierdź').then(function (yes) {
            if (yes) api('POST', 'contests/' + c.id + '/winners', { announce: announce }).then(draw).then(function () { toast('Zwycięzcy zatwierdzeni.'); }).catch(oops);
          });
        }));
        buttons.appendChild(el('label', { class: 'check small' }, [announceBox, ' Ogłoś wyniki na Discordzie']));
      }
      if (!c.winners.some(function (w) { return w.granted; })) {
        buttons.appendChild(act('Usuń konkurs', 'danger', function () {
          confirmBox('Usunąć konkurs?', '„' + c.title + '” zniknie razem ze zgłoszeniami i głosami.').then(function (yes) { if (yes) api('DELETE', 'contests/' + c.id).then(draw).then(function () { if (editing === c.id) resetForm(); toast('Konkurs usunięty.'); }).catch(oops); });
        }));
      }
      if (c.announced) buttons.appendChild(el('a', { class: 'small right', href: c.announced, target: '_blank', rel: 'noopener', text: 'Post na Discordzie' }));
      item.appendChild(buttons);
      return item;
    }
    var contestPager = pager({
      box: $('contest-list'), size: 20, row: contestItem, placeholder: 'Szukaj po tytule albo nicku…', empty: 'Nie było jeszcze żadnego konkursu.',
      text: function (c) { return [c.title, c.winners.map(function (w) { return w.name; }), c.entries.map(function (e) { return [e.name, e.who]; })]; },
    });
    function draw(r) {
      contestPager.set(r.contests);
      return r;
    }
    loaders.konkursy = function () { return api('GET', 'contests').then(draw); };
    $('contest-cancel').addEventListener('click', resetForm);
    $('contest-form').addEventListener('submit', function (event) {
      event.preventDefault();
      var error = $('contest-error');
      error.hidden = true;
      var start = fromLocal($('contest-start').value);
      var end = fromLocal($('contest-end').value);
      var body = {
        title: $('contest-title').value,
        description: $('contest-description').value,
        start: start,
        end: end,
        prizes: [1, 2, 3].map(function (i) { return Number($('contest-prize-' + i).value || 0); }),
        gifts: [1, 2, 3].map(function (i) { return $('contest-gift-' + i).value.trim(); }),
      };
      if (!editing) body.announce = $('contest-announce').checked;
      // an edit sends the dates only when they were changed (a contest that has ended can still get a better title)
      if (editing && original && $('contest-start').value === localValue(original.start)) delete body.start;
      if (editing && original && $('contest-end').value === localValue(original.end)) delete body.end;
      var request = editing ? api('PUT', 'contests/' + editing, body) : api('POST', 'contests', body);
      busy(event.target, request).then(draw).then(function () {
        toast(editing ? 'Zapisano zmiany.' : 'Konkurs ogłoszony – jest na stronie /konkurs.');
        resetForm();
      }).catch(function (err) { error.textContent = err.message; error.hidden = false; });
    });
    resetForm();
  })();

  // ── Konkursy → „Giveawaye na Discordzie”: start with any prize the bot hands out itself, end early, reroll ──
  (function () {
    if (!$('gw-form')) return;
    var data = null; // the last answer of GET giveaways
    // „Edytuj” (the owner, 20 December: „żebym mógł zmienić, edytować giveaway, datę itd.”): the running giveaway the
    // form now changes – { g, ends (its end as the field shows it), coins (młotki in its set) } – or null: a new one
    var editing = null;
    // the end: a calendar with the hour (admin-dates.js) – a new giveaway ends tomorrow on a full hour
    var ends = window.HSDates ? window.HSDates.of($('gw-ends')) : null;
    var defaultEnd = function () { return window.HSDates ? window.HSDates.fullHour(24) : Date.now() + 86400000; };
    var setEnd = function (ms) { if (ends) ends.set(ms); else $('gw-ends').value = new Date(ms - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
    var endOf = function () { return window.HSDates ? window.HSDates.parse($('gw-ends').value) : (Date.parse($('gw-ends').value) || null); };
    setEnd(defaultEnd());
    var lists = ''; // the channels and roles the two selects were filled from
    var pl = function (n) { return Number(n).toLocaleString('pl-PL'); };
    var few = function (n) { return n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14); };
    var coins = function (n) { return pl(n) + ' ' + (n === 1 ? 'młotek' : few(n) ? 'młotki' : 'młotków'); };
    var entriesText = function (n) { return n + ' ' + (n === 1 ? 'zgłoszenie' : few(n) ? 'zgłoszenia' : 'zgłoszeń'); };
    var plusText = function (d) { return 'Hammer+ ' + (d === 0 ? 'na zawsze' : d + ' ' + (d === 1 ? 'dzień' : 'dni')); };
    var fold = function (t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l'); };
    var MEDALS = ['🥇', '🥈', '🥉'];
    var medal = function (place) { return place ? MEDALS[place - 1] || '🏅' : '🎁'; };
    function fill(select, options, keep) {
      select.textContent = '';
      options.forEach(function (o) { select.appendChild(el('option', { value: o[0], text: o[1] })); });
      if (options.some(function (o) { return o[0] === keep; })) select.value = keep;
    }

    // ── The prize picker: sets of parts – everyone's, or one per place (+ „Pozostali”) – and the one being filled ──
    // part: { type: 'hammers', amount } | { type: 'plus', days } | { type: 'thing', key }
    var pick = { perPlace: false, all: [], places: [[], []], target: 'all', kind: '', query: '' };
    var prizes = function () { return (data && data.prizes) || { things: [], groups: [], plans: [], limits: { places: 10, parts: 5, hammers: 100000, plusDays: 3650 } }; };
    var thingOf = function (key) { return prizes().things.find(function (t) { return t.key === key; }) || null; };
    var winners = function () { return Math.max(1, Math.min(20, Number($('gw-winners').value) || 1)); };
    var restShown = function () { return !pick.perPlace || winners() > pick.places.length; };
    var setOf = function (target) { return target === 'all' ? pick.all : pick.places[target]; };
    var setName = function (target) {
      if (target !== 'all') return medal(target + 1) + ' ' + (target + 1) + '. miejsce';
      return pick.perPlace ? '🎁 Pozostali' : winners() === 1 ? '🎁 Zwycięzca' : '🎁 Każdy zwycięzca';
    };
    function partText(p) {
      if (p.type === 'hammers') return pl(p.amount) + ' 🔨';
      if (p.type === 'plus') return plusText(p.days);
      var t = thingOf(p.key);
      return t ? t.label : p.key + ' (już nie ma)';
    }
    var partIcon = function (p) { return p.type === 'hammers' ? '🔨' : p.type === 'plus' ? '💎' : (thingOf(p.key) || {}).icon || '🎁'; };
    var sameSlot = function (a, b) { return a.type === b.type && (a.type !== 'thing' || a.key === b.key); };
    function say(text, bad) { toast(text, bad); }
    /** Puts a part into the set being filled – młotki and Hammer+ replace their own kind, a thing comes once. */
    function add(part) {
      var set = setOf(pick.target);
      var at = set.findIndex(function (p) { return sameSlot(p, part); });
      if (at >= 0 && part.type === 'thing') return say('„' + partText(part) + '” już jest w: ' + setName(pick.target) + '.', true);
      if (at >= 0) set[at] = part;
      else if (set.length >= prizes().limits.parts) return say('Najwyżej ' + prizes().limits.parts + ' nagród w jednym zestawie.', true);
      else set.push(part);
      drawPicker();
    }
    function drawSets() {
      var box = $('gw-sets');
      box.textContent = '';
      var targets = (pick.perPlace ? pick.places.map(function (_, i) { return i; }) : []).concat(restShown() ? ['all'] : []);
      if (targets.indexOf(pick.target) < 0) pick.target = targets[0];
      targets.forEach(function (target) {
        var set = setOf(target);
        var chosen = pick.target === target;
        var head = el('div', { class: 'gw-set-head' }, [
          el('b', { text: setName(target) }),
          el('span', { class: 'muted small', text: chosen ? '← tu dodajesz' : '' }),
        ]);
        if (target !== 'all' && target === pick.places.length - 1 && pick.places.length > 1) {
          head.appendChild(el('button', { class: 'btn small ghost right', type: 'button', text: 'Usuń miejsce', onclick: function (event) { event.stopPropagation(); pick.places.pop(); drawPicker(); } }));
        }
        var chips = el('div', { class: 'gw-chips' }, set.length ? set.map(function (p, i) {
          return el('span', { class: 'gw-chip' + (p.type === 'thing' && !thingOf(p.key) ? ' gone' : '') }, [
            el('span', { 'aria-hidden': 'true', text: partIcon(p) }), el('span', { text: p.type === 'hammers' ? coins(p.amount) : partText(p) }),
            el('button', { type: 'button', class: 'gw-chip-x', 'aria-label': 'Usuń: ' + partText(p), title: 'Usuń', text: '✕', onclick: function (event) { event.stopPropagation(); set.splice(i, 1); drawPicker(); } }),
          ]);
        }) : [el('span', { class: 'muted small', text: 'Nic jeszcze – dodaj młotki, Hammer+ albo kliknij rzecz niżej.' })]);
        var node = el('div', { class: 'gw-set' + (chosen ? ' on' : ''), role: 'button', tabindex: '0', 'aria-pressed': chosen ? 'true' : 'false', 'aria-label': setName(target) + ' – dodawaj tutaj' }, [head, chips]);
        var choose = function () { if (pick.target !== target) { pick.target = target; drawPicker(); } };
        node.addEventListener('click', choose);
        node.addEventListener('keydown', function (event) { if (event.target === node && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); choose(); } });
        box.appendChild(node);
      });
      if (pick.perPlace) {
        var max = Math.min(prizes().limits.places, winners());
        var more = el('button', { class: 'btn small', type: 'button', text: '+ ' + (pick.places.length + 1) + '. miejsce', onclick: function () { pick.places.push([]); pick.target = pick.places.length - 1; drawPicker(); } });
        if (pick.places.length >= max) more.disabled = true;
        box.appendChild(el('div', { class: 'row gw-places-row' }, [more, el('span', { class: 'muted small', text: pick.places.length >= max ? (max === winners() ? 'Tyle miejsc, ilu zwycięzców – „Ilu zwycięzców” wyżej daje więcej.' : 'Najwyżej ' + max + ' miejsc.') : 'Miejsca: ' + pick.places.length + ' z ' + max + ' możliwych.' })]));
      }
      $('gw-target').textContent = 'Dodajesz do: ' + setName(pick.target).replace(/^\S+ /, '') + (pick.perPlace ? ' – kliknij inny zestaw, żeby dodawać tam.' : '');
    }
    function drawThings() {
      var box = $('gw-things');
      var shopOff = data && data.canHammers === false;
      var list = thingList(prizes().things, pick.kind, pick.query);
      box.textContent = '';
      list.forEach(function (t) {
        var inSet = setOf(pick.target).some(function (p) { return p.type === 'thing' && p.key === t.key; });
        var tile = thingTile(t, inSet, inSet ? 'Już jest w tym zestawie' : 'Dodaj do: ' + setName(pick.target), function () { add({ type: 'thing', key: t.key }); });
        if (shopOff) tile.disabled = true;
        box.appendChild(tile);
      });
      if (!list.length) box.appendChild(thingNone(pick.query));
    }
    function drawKinds() {
      thingShelves($('gw-kinds'), prizes().things, pick.kind, function (id) { pick.kind = id; drawKinds(); drawThings(); });
    }
    function drawPlans() {
      var keep = $('gw-plus').value;
      var seen = {};
      var options = [];
      prizes().plans.forEach(function (p) { if (!seen[p.days]) { seen[p.days] = true; options.push([String(p.days), plusText(p.days) + ' – jak plan „' + p.name + '”']); } });
      [7, 14, 30, 90, 365, 0].forEach(function (d) { if (!seen[d]) { seen[d] = true; options.push([String(d), plusText(d)]); } });
      options.sort(function (a, b) { return (Number(a[0]) || 1e9) - (Number(b[0]) || 1e9); });
      options.push(['custom', 'Inna liczba dni…']);
      fill($('gw-plus'), options, keep || '30');
      $('gw-days-box').hidden = $('gw-plus').value !== 'custom';
    }
    /** The sets as the server takes them – only what is shown: no „Pozostali” when every winner has a place. */
    function rewardsBody() {
      var body = { all: restShown() ? pick.all.slice() : [] };
      if (pick.perPlace) body.places = pick.places.map(function (s) { return s.slice(); });
      var any = body.all.length || (body.places || []).some(function (s) { return s.length; });
      return any ? body : null;
    }
    function hammersAll(body) {
      if (!body) return 0;
      var w = winners();
      var places = body.places || [];
      var sum = 0;
      for (var i = 0; i < w; i += 1) {
        var set = i < places.length ? places[i] : body.all;
        set.forEach(function (p) { if (p.type === 'hammers') sum += p.amount; });
      }
      return sum;
    }
    /** What the sets add up to – said before anything is started. */
    function total() {
      var body = rewardsBody();
      var notes = [];
      if (!body) notes.push('Nic nie wybrano: nagrodę wyda zespół w tickecie „Odbierz nagrodę” – wpisz wtedy jej nazwę wyżej.');
      else {
        var w = winners();
        var places = body.places || [];
        if (places.length > w) notes.push('⚠️ Miejsc jest więcej niż zwycięzców (' + w + ') – usuń miejsce albo zwiększ „Ilu zwycięzców”.');
        if (places.some(function (s) { return !s.length; })) notes.push('⚠️ Któreś miejsce nie ma nagrody.');
        if (pick.perPlace && w > places.length && !body.all.length) notes.push('⚠️ Zwycięzcy od ' + (places.length + 1) + '. miejsca nie dostaliby niczego – dodaj coś do „Pozostali”.');
        var coinsAll = hammersAll(body);
        if (coinsAll) notes.push('Razem najwyżej ' + coins(coinsAll) + ' 🔨 dla ' + w + ' ' + (w === 1 ? 'zwycięzcy' : 'zwycięzców') + '.');
        notes.push($('gw-as-code').checked
          ? 'Każdy zwycięzca dostanie swój kod-prezent z tym zestawem – bez nicku, wpisze go w launcherze (Szafa → „Mam kod”). Rzecz, którą konto już ma, nie dubluje się.'
          : 'Bot wyda każdą część raz, na konto Minecraft, które poda zwycięzca. Rzecz, którą konto już ma, nie dubluje się.');
      }
      $('gw-total').textContent = notes.join(' ');
    }
    function drawPicker() {
      var r = data || {};
      var coinsOk = Boolean(r.leader !== false && r.canHammers !== false);
      $('gw-hammers').disabled = !coinsOk;
      $('gw-add-hammers').disabled = !coinsOk;
      $('gw-hammers').title = coinsOk ? '' : r.leader !== false ? 'Strona z portfelami jest wyłączona.' : 'Giveawaye prowadzą tylko CEO i Co-CEO.';
      $('gw-hammers').max = String(r.maxHammers || 100000);
      $('gw-per-place').checked = pick.perPlace;
      // młotki that cannot be given now (no wallets) are taken out of the sets
      if (!coinsOk) [pick.all].concat(pick.places).forEach(function (set) { for (var i = set.length - 1; i >= 0; i -= 1) if (set[i].type === 'hammers') set.splice(i, 1); });
      drawSets();
      drawThings();
      total();
    }
    $('gw-per-place').addEventListener('change', function () {
      pick.perPlace = $('gw-per-place').checked;
      if (pick.perPlace) {
        pick.places = pick.places.slice(0, Math.max(1, Math.min(winners(), prizes().limits.places)));
        while (pick.places.length < Math.min(2, winners())) pick.places.push([]);
        // what everyone was getting becomes the 1st place's set to start from
        if (pick.all.length && !pick.places[0].length) { pick.places[0] = pick.all; pick.all = []; }
        pick.target = 0;
      } else {
        if (!pick.all.length && pick.places[0] && pick.places[0].length) pick.all = pick.places[0];
        pick.places = [[], []];
        pick.target = 'all';
      }
      drawPicker();
    });
    $('gw-add-hammers').addEventListener('click', function () {
      var n = Number($('gw-hammers').value);
      var max = Number($('gw-hammers').max) || 100000;
      if (!Number.isInteger(n) || n < 1 || n > max) return say('Młotki: liczba całkowita od 1 do ' + pl(max) + '.', true);
      add({ type: 'hammers', amount: n });
      $('gw-hammers').value = '';
    });
    $('gw-plus').addEventListener('change', function () { $('gw-days-box').hidden = $('gw-plus').value !== 'custom'; if (!$('gw-days-box').hidden) $('gw-plus-days').focus(); });
    $('gw-add-plus').addEventListener('click', function () {
      var custom = $('gw-plus').value === 'custom';
      var days = Number(custom ? $('gw-plus-days').value : $('gw-plus').value);
      if (!Number.isInteger(days) || days < (custom ? 1 : 0) || days > prizes().limits.plusDays) return say('Hammer+: liczba dni od 1 do ' + pl(prizes().limits.plusDays) + ' (albo „na zawsze”).', true);
      add({ type: 'plus', days: days });
    });
    $('gw-hammers').addEventListener('keydown', function (event) { if (event.key === 'Enter') { event.preventDefault(); $('gw-add-hammers').click(); } });
    $('gw-plus-days').addEventListener('keydown', function (event) { if (event.key === 'Enter') { event.preventDefault(); $('gw-add-plus').click(); } });
    $('gw-search').addEventListener('input', function () { pick.query = $('gw-search').value; drawThings(); });
    $('gw-search').addEventListener('keydown', function (event) { if (event.key === 'Enter') event.preventDefault(); });
    $('gw-winners').addEventListener('input', function () { drawPicker(); });
    $('gw-as-code').addEventListener('change', total);

    /** One winner's line: place, who, and what happened to each part of the prize. */
    function winnerRow(g, w) {
      var c = w.claim;
      var cls = 'gw-winner';
      var text;
      if (w.out) { cls += ' gone'; text = 'wymieniony w ponownym losowaniu'; }
      else if (c && c.status === 'granted') {
        cls += ' paid';
        var got;
        if (c.parts) {
          got = c.parts.map(function (p) { return p.name + (p.status === 'had' ? ' (już miał)' : p.status === 'team' ? ' (⚠ wyda zespół)' : ''); }).join(', ');
        } else got = [c.hammers ? coins(c.hammers) + ' 🔨' : null, c.code ? 'kod Hammer+' : null].filter(Boolean).join(' + ') || 'nagrodę';
        // „Nagroda jako kod”: the code is out – entered yet, and on which account (the code itself is not shown here)
        if (c.gift) got = 'kod-prezent' + (c.gift.used ? ' – wpisany na koncie ' + (c.gift.nick || '?') + (c.gift.done ? '' : ' (część czeka)') : ' – jeszcze niewpisany w launcherze');
        text = '✓ odebrano: ' + got + (c.nick ? ' → konto ' + c.nick : '') + ' · ' + when(c.at) + (c.route === 'button' ? ' · przyciskiem pod wynikami' : ' · w tickecie') + (c.rest ? ' · resztę wydaje zespół' : '');
      } else if (c) { cls += ' waits'; text = 'zgłoszone zespołowi – do wydania ręcznie (' + when(c.at) + ')'; }
      else if (Date.now() > w.deadline) { cls += ' waits'; text = 'nie odebrano w 48 godzin – o wydaniu decyduje zespół'; }
      else text = 'czeka na odbiór – do ' + when(w.deadline);
      var places = (g.rewards || []).filter(function (l) { return l.place; }).length;
      var who = (w.place && places ? medal(w.place <= places ? w.place : null) + ' ' : '') + (w.name || 'ID ' + w.id);
      // a winner who has not claimed and has no Minecraft account linked: cannot take a prize of a premium-only giveaway
      var noPremium = w.premium === false && !w.out && !c ? el('span', { class: 'gw-nopremium', text: '🎮 bez Minecraft premium', title: 'To konto Discord nie ma połączonego konta Minecraft.' }) : null;
      return el('div', { class: cls }, [el('b', { text: who }), noPremium, el('span', { class: 'gw-state', text: text })]);
    }
    /** The form around the list: the channels and roles to pick, who may start one, the prize picker. */
    function draw(r) {
      data = r;
      var signature = JSON.stringify([r.channels, r.roles, r.standard]);
      if (signature !== lists) {
        lists = signature;
        fill($('gw-channel'), r.channels.map(function (c) { return [c.id, '#' + c.name + (c.category ? ' (' + c.category + ')' : '')]; }), $('gw-channel').value || r.standard || '');
        fill($('gw-role'), [['', 'każdy']].concat(r.roles.map(function (x) { return [x.id, 'tylko rola: ' + x.name]; })), $('gw-role').value);
      }
      $('gw-offline').hidden = r.connected;
      // „Tylko Minecraft premium” needs the website's linked accounts: greyed (and off for a new one) while they are away
      var canPremium = r.premium !== false;
      $('gw-premium-off').hidden = canPremium;
      if ($('gw-premium').disabled === canPremium) {
        $('gw-premium').disabled = !canPremium;
        if (!editing) $('gw-premium').checked = canPremium;
      }
      // only 👑 CEO and 🔱 Co-CEO run giveaways – other admins see the list and who claimed, nothing to click
      var leader = r.leader !== false;
      $('gw-form').hidden = !leader;
      $('gw-leaders').hidden = leader;
      $('gw-start').disabled = !r.connected || !leader;
      $('gw-invites').disabled = r.invites === false;
      $('gw-ping').disabled = r.pingRole === false;
      drawPlans();
      drawKinds();
      drawPicker();
      return r;
    }
    /** One giveaway: what it gives, its winners and their claims, end / reroll. */
    function giveawayItem(g) {
      var act = function (label, cls, run) { return el('button', { class: 'btn small' + (cls ? ' ' + cls : ''), type: 'button', text: label, onclick: run }); };
      var facts = [(g.ended ? 'zakończony ' : 'koniec ') + when(g.endsAt), g.channel ? '#' + g.channel : null, entriesText(g.entries), 'zwycięzców: ' + g.winnersCount,
        !g.rewards && g.hammers ? coins(g.hammers) + ' 🔨 dla każdego' : null, !g.rewards && g.plusDays !== null ? plusText(g.plusDays) : null,
        g.requiredRole ? 'rola: ' + g.requiredRole : null, g.minInvites ? 'min. zaproszeń: ' + g.minInvites : null, g.asCode ? '🎁 jako kod-prezent' : null, g.premiumOnly ? '🎮 tylko Minecraft premium' : 'dla wszystkich (także bez premium)',
        g.editedAt && !g.ended ? '✏️ zmieniony ' + when(g.editedAt) : null].filter(Boolean);
      var item = el('div', { class: 'item' }, [
        el('div', { class: 'row' }, [el('span', { class: 'title grow', text: g.prize }), el('span', { class: 'pill ' + (g.ended ? '' : 'ok'), text: g.ended ? 'zakończony' : 'trwa' })]),
        el('div', { class: 'body', text: facts.join(' · ') }),
      ]);
      if (g.rewards && g.rewards.length) {
        item.appendChild(el('div', { class: 'body gw-gets' }, g.rewards.map(function (l) {
          return el('div', {}, [el('b', { text: medal(l.place) + ' ' + l.label + ': ' }), document.createTextNode(l.parts.join(' · '))]);
        })));
      }
      if (g.ended && g.winners.length) item.appendChild(el('div', { class: 'body' }, g.winners.map(function (w) { return winnerRow(g, w); })));
      else if (g.ended) item.appendChild(el('div', { class: 'body small soft', text: 'Bez ważnych zgłoszeń – nikt nie wygrał.' }));
      var buttons = el('div', { class: 'row' });
      var coinsNote = g.rewards ? (g.paysHammers ? ' Bot wyda nagrody od razu, także młotki.' : '') : g.hammers ? ' Każdy zwycięzca dostanie ' + coins(g.hammers) + '.' : '';
      if (!g.ended) {
        buttons.appendChild(act('✏️ Edytuj', editing && editing.g.id === g.id ? 'primary' : '', function () { startEdit(g); }));
        buttons.appendChild(act('Zakończ teraz', '', function () {
          confirmBox('Zakończyć giveaway teraz?', 'Bot od razu wylosuje zwycięzców w giveawayu „' + g.prize + '” (' + entriesText(g.entries) + ') i ogłosi wyniki na kanale.' + coinsNote, 'Zakończ').then(function (yes) {
            if (yes) api('POST', 'giveaways/' + g.id + '/end', {}).then(listed).then(function (x) { toast(x.winners.length ? 'Giveaway zakończony – zwycięzców: ' + x.winners.length + '.' : 'Giveaway zakończony – bez ważnych zgłoszeń.'); }).catch(oops);
          });
        }));
      } else {
        // a reroll replaces every winner who has not claimed yet – so as many new people are drawn as there are of them
        var open = g.winners.filter(function (w) { return !w.out && !w.claim; }).length;
        var fresh = Math.max(1, open);
        var freshText = fresh === 1 ? 'jedną nową osobę' : fresh + ' ' + (few(fresh) ? 'nowe osoby' : 'nowych osób');
        buttons.appendChild(act('Losuj ponownie', '', function () {
          confirmBox('Losować ponownie?', 'W giveawayu „' + g.prize + '” bot wylosuje ' + freshText + (open ? ' – na miejsce tych, którzy nie odebrali nagrody (tracą do niej prawo, nowa osoba bierze ich miejsce)' : '') + '. Kto już odebrał nagrodę, zachowuje ją.' + (g.rewards ? '' : g.hammers ? ' Każda nowa osoba też dostanie ' + coins(g.hammers) + '.' : ''), 'Losuj').then(function (yes) {
            if (yes) api('POST', 'giveaways/' + g.id + '/reroll', { winners: fresh }).then(listed).then(function (x) { toast(x.winners.length ? 'Wylosowano: ' + x.winners.length + '.' : 'Nikogo nie udało się wylosować – nie ma już ważnych zgłoszeń.', !x.winners.length); }).catch(oops);
          });
        }));
      }
      if (g.ended && g.noPremium) {
        // winners who cannot take the prize: no Minecraft account linked – one new winner for each of them
        var lost = g.noPremium === 1 ? 'jedną osobę' : g.noPremium + ' ' + (few(g.noPremium) ? 'osoby' : 'osób');
        buttons.appendChild(act('🎮 Losuj za osoby bez premium (' + g.noPremium + ')', 'primary', function () {
          confirmBox('Losować za osoby bez Minecraft premium?', 'W giveawayu „' + g.prize + '” bot zabierze wygraną zwycięzcom bez konta Minecraft połączonego z Discordem (' + lost + ') i wylosuje za każdą z nich nową osobę z połączonym kontem. Kto ma połączone konto albo już odebrał nagrodę, zostaje. Od teraz ten giveaway jest „tylko Minecraft premium”. Bot ogłosi to na kanale giveawayu.', 'Losuj').then(function (yes) {
            if (yes) api('POST', 'giveaways/' + g.id + '/reroll', { premium: true }).then(listed).then(function (x) { toast(x.winners.length ? 'Wymieniono: ' + (x.replaced || []).length + ', nowych zwycięzców: ' + x.winners.length + '.' : 'Zabrano wygraną osobom bez premium, ale nikogo z połączonym kontem nie udało się wylosować.', !x.winners.length); }).catch(oops);
          });
        }));
      }
      if (data && data.leader === false) buttons.textContent = ''; // ending and rerolling: 👑 CEO and 🔱 Co-CEO only
      if (g.url) buttons.appendChild(el('a', { class: 'small right', href: g.url, target: '_blank', rel: 'noopener', text: 'Karta na Discordzie' }));
      item.appendChild(buttons);
      return item;
    }
    var clonePart = function (p) { return p.type === 'hammers' ? { type: p.type, amount: p.amount } : p.type === 'plus' ? { type: p.type, days: p.days } : { type: p.type, key: p.key }; };
    /** The form back to a new giveaway: empty fields, tomorrow's end, no prizes picked. */
    function resetForm(all) {
      ['gw-prize', 'gw-hammers', 'gw-description', 'gw-invites', 'gw-search', 'gw-plus-days'].forEach(function (id) { $(id).value = ''; });
      $('gw-as-code').checked = true;
      $('gw-premium').checked = !(data && data.premium === false);
      setEnd(defaultEnd());
      if (all) {
        $('gw-winners').value = '1';
        $('gw-role').value = '';
        if (data && data.standard) $('gw-channel').value = data.standard;
      }
      pick.all = []; pick.places = [[], []]; pick.query = ''; pick.perPlace = false; pick.target = 'all';
      drawPicker();
    }
    /** „Edytuj”: the running giveaway's values go into the form, which then saves instead of starting a new one. */
    function startEdit(g) {
      if (g.ended) return toast('Ten giveaway już się zakończył – zmienić można tylko trwający.', true);
      var spec = g.spec || { all: [] };
      pick.all = (spec.all || []).map(clonePart);
      pick.perPlace = Boolean(spec.places && spec.places.length);
      pick.places = pick.perPlace ? spec.places.map(function (set) { return set.map(clonePart); }) : [[], []];
      pick.target = pick.perPlace ? 0 : 'all';
      pick.query = '';
      $('gw-search').value = '';
      $('gw-prize').value = g.prize;
      $('gw-winners').value = String(g.winnersCount);
      $('gw-description').value = g.description || '';
      $('gw-role').value = g.requiredRoleId || '';
      if ($('gw-role').value !== (g.requiredRoleId || '')) $('gw-role').value = '';
      $('gw-invites').value = g.minInvites ? String(g.minInvites) : '';
      $('gw-as-code').checked = Boolean(g.asCode);
      $('gw-premium').checked = Boolean(g.premiumOnly);
      $('gw-channel').value = g.channelId;
      setEnd(g.endsAt);
      editing = { g: g, ends: $('gw-ends').value, coins: 0 };
      editing.coins = hammersAll(rewardsBody());
      $('gw-form').classList.add('editing');
      $('gw-form-title').textContent = '✏️ Edytujesz giveaway';
      $('gw-editing-text').textContent = 'Zmieniasz trwający giveaway „' + g.prize + '” (' + entriesText(g.entries) + '). Kto już dołączył, zostaje – wymagania bot sprawdzi przy losowaniu. Kanału nie da się zmienić, a karta na Discordzie zmieni się sama.';
      $('gw-editing').hidden = false;
      $('gw-channel').disabled = true;
      $('gw-ping').closest('label').hidden = true;
      $('gw-start').textContent = 'Zapisz zmiany';
      $('gw-error').hidden = true;
      drawPicker();
      gwPager.redraw && gwPager.redraw();
      $('gw-form').scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      $('gw-prize').focus({ preventScroll: true });
    }
    /** Back to „Zacznij giveaway”. */
    function stopEdit() {
      if (!editing) return;
      editing = null;
      $('gw-form').classList.remove('editing');
      $('gw-form-title').textContent = 'Giveaway na Discordzie';
      $('gw-editing').hidden = true;
      $('gw-channel').disabled = false;
      $('gw-ping').closest('label').hidden = false;
      $('gw-start').textContent = 'Zacznij giveaway';
      $('gw-error').hidden = true;
      resetForm(true);
    }
    $('gw-cancel').addEventListener('click', function () { stopEdit(); toast('Edycja anulowana – nic się nie zmieniło.'); });
    // Every giveaway – the running ones first, then the ended ones, the newest first – a page at a time; the search
    // looks in the prize, the channel, the winners and the Minecraft nicks their claims named.
    var gwPager = pager({
      box: $('gw-list'), size: 10, row: giveawayItem, placeholder: 'Szukaj po nagrodzie albo nicku…',
      empty: function () { return data && data.connected === false ? 'Bot nie jest połączony z Discordem.' : 'Nie było jeszcze żadnego giveawayu.'; },
      fetch: function (q, page, size) {
        return api('GET', 'giveaways?' + pageQuery(q, page, size)).then(function (r) {
          draw(r);
          return { items: r.giveaways, total: r.total, page: r.page, pages: r.pages };
        });
      },
    });
    /** A start, an end or a reroll answered: the form follows it, the list loads its page again (it stays where it was). */
    function listed(r) {
      draw(r);
      return gwPager.load().then(function () { return r; }, function () { return r; });
    }
    function load() { return gwPager.load(); }
    // the tab's loader (the contests above) brings the giveaways along
    var contestsLoader = loaders.konkursy;
    loaders.konkursy = function () { return Promise.all([contestsLoader ? contestsLoader() : null, load()]); };
    $('gw-refresh').addEventListener('click', function () { load().then(function () { toast('Odświeżono.'); }).catch(oops); });
    $('gw-form').addEventListener('submit', function (event) {
      event.preventDefault();
      var error = $('gw-error');
      error.hidden = true;
      var number = function (id) { return $(id).value === '' ? null : Number($(id).value); };
      var stop = function (text) { error.textContent = text; error.hidden = false; $('gw-ends').focus(); };
      var rewards = rewardsBody();
      var endsAt = endOf();
      var endsChanged = !editing || $('gw-ends').value !== editing.ends;
      if (endsAt === null) return stop('Wybierz w kalendarzu, kiedy giveaway ma się skończyć.');
      if (endsChanged && endsAt < Date.now() + 60000) return stop('Koniec giveawayu musi być w przyszłości – co najmniej minutę od teraz.');
      if (endsChanged && endsAt > Date.now() + 60 * 86400000) return stop('Giveaway może się skończyć najpóźniej za 60 dni.');
      var body = {
        prize: $('gw-prize').value, rewards: rewards, endsAt: endsAt, winners: winners(),
        channel: $('gw-channel').value, requiredRole: $('gw-role').value, minInvites: number('gw-invites'), description: $('gw-description').value, ping: $('gw-ping').checked,
        asCode: $('gw-as-code').checked,
        premiumOnly: $('gw-premium').checked && !$('gw-premium').disabled,
      };
      var go = function () {
        return busy(event.target, api('POST', 'giveaways', body)).then(listed).then(function (r) {
          toast('Giveaway „' + r.started.prize + '” wystartował – karta jest na Discordzie.');
          resetForm(false);
        }).catch(function (err) { error.textContent = err.message; error.hidden = false; });
      };
      if (editing) {
        // only what the form holds; the end only when it was moved (the field shows whole minutes)
        var id = editing.g.id;
        var changes = { prize: body.prize, rewards: rewards, winners: body.winners, requiredRole: body.requiredRole, minInvites: body.minInvites || 0, description: body.description, asCode: body.asCode };
        // (sent only when it can be checked or is being switched off – a giveaway is never switched by a greyed box)
        if (!$('gw-premium').disabled || !body.premiumOnly) changes.premiumOnly = $('gw-premium').checked;
        if (endsChanged) changes.endsAt = endsAt;
        go = function () {
          return busy(event.target, api('PUT', 'giveaways/' + id, changes)).then(function (r) { stopEdit(); return listed(r); }).then(function (r) {
            toast(r.edited.changes.length ? 'Zapisano – karta giveawayu „' + r.edited.prize + '” na Discordzie już się zmieniła.' : 'Zapisano – nic się nie zmieniło.');
          }).catch(function (err) { error.textContent = err.message; error.hidden = false; });
        };
      }
      // młotki are money: said once more before they are promised (when editing: only when there are more of them)
      var sum = hammersAll(rewards);
      if (sum > 0 && (!editing || sum > editing.coins)) {
        confirmBox('Giveaway z młotkami?', 'Zwycięzcy (' + body.winners + ') dostaną razem najwyżej ' + coins(sum) + '. ' + (body.asCode ? 'Bot wypłaci je sam, gdy zwycięzca wpisze swój kod-prezent w launcherze.' : 'Bot wypłaci je sam, gdy zwycięzca poda nick Minecraft.'), editing ? 'Zapisz' : 'Zacznij').then(function (yes) { if (yes) go(); });
      } else go();
    });
    drawPlans();
    drawKinds();
    drawPicker();
  })();

  // ── Sklep: młotki – the launcher's currency (src/web/shop.js) ──
  (function () {
    if (!$('tab-sklep')) return;
    var shop = { data: null };
    var pl = function (n) { return Number(n).toLocaleString('pl-PL'); };
    var WHY = { pack: 'paczka (karta)', daily: 'prezent z Hammer+', buy: 'zakup w sklepie', gift: 'od właściciela', taken: 'korekta', creator: 'kod twórcy', support: 'wsparcie twórcy', season: 'nagroda z sezonu', reforge: 'przekuwanie', present: 'prezent dla znajomego', event: 'nagroda za misję' }; // (= MOVE_WHY in src/web/admin.js)
    function ledgerRow(l, withNick) {
      return el('tr', {}, [
        el('td', { class: 'nowrap muted small', text: when(l.at) }),
        withNick ? el('td', { class: 'mono', text: l.nick || '—' }) : null,
        el('td', { class: 'nowrap ' + (l.d > 0 ? 'shop-plus' : 'shop-minus'), text: (l.d > 0 ? '+' : '−') + pl(Math.abs(l.d)) + ' 🔨' }),
        el('td', {}, [l.text || '—', el('div', { class: 'muted small', text: WHY[l.why] || l.why })]),
      ]);
    }
    function ledgerRows(box, list, withNick) {
      box.textContent = '';
      list.forEach(function (l) { box.appendChild(ledgerRow(l, withNick)); });
      if (!list.length) box.appendChild(el('tr', {}, [el('td', { colspan: withNick ? '4' : '3', class: 'empty', text: 'Nic się jeszcze nie wydarzyło.' })]));
    }
    // „Najbogatsze portfele” and „Ostatnie ruchy”: every wallet and every wallet's lines, a page at a time, by nick.
    var walletsPager = pager({
      box: $('shop-top'), size: 25, cols: 4, fetch: served('shop/wallets'), empty: 'Nikt nie ma jeszcze młotków.',
      row: function (t) { return el('tr', {}, [el('td', { class: 'mono', text: t.nick || '—' }), el('td', { class: 'nowrap', text: pl(t.hammers) + ' 🔨' }), el('td', { text: String(t.things) }), el('td', { class: 'nowrap', text: pl(t.spent) + ' 🔨' })]); },
    });
    var movesPager = pager({
      box: $('shop-recent'), size: 25, cols: 4, fetch: served('shop/moves'), placeholder: 'Szukaj po nicku albo rzeczy…', empty: 'Nic się jeszcze nie wydarzyło.',
      row: function (l) { return ledgerRow(l, true); },
    });
    function showWallet(r) {
      var box = $('shop-wallet');
      box.textContent = '';
      box.hidden = false;
      if (!r.wallet) { box.appendChild(el('p', { class: 'notice small', text: r.account.nick + ' nie ma jeszcze portfela – nic nie kupił i nic nie dostał.' })); return; }
      var w = r.wallet;
      box.appendChild(el('p', { class: 'notice ok small', text: r.account.nick + ': ' + pl(w.hammers) + ' 🔨 · dostał łącznie ' + pl(w.got) + ' · wydał ' + pl(w.spent) + (w.owned.length ? ' · kupione: ' + w.owned.map(function (o) { return o.name; }).join(', ') : '') }));
      var body = el('tbody');
      ledgerRows(body, w.ledger, false);
      box.appendChild(el('div', { class: 'table-wrap' }, [el('table', {}, [el('thead', {}, [el('tr', {}, [el('th', { text: 'Kiedy' }), el('th', { text: 'Młotki' }), el('th', { text: 'Co' })])]), body])]));
    }
    loaders.sklep = function () {
      return api('GET', 'shop').then(function (r) {
        shop.data = r;
        $('shop-owner').hidden = r.canEdit;
        var stats = $('shop-stats');
        stats.textContent = '';
        [[r.stats.wallets, 'portfeli graczy'], [pl(r.stats.hammers), 'młotków w portfelach'], [pl(r.stats.got), 'młotków trafiło do graczy'], [pl(r.stats.spent), 'młotków wydanych w sklepie'], [r.stats.things, 'kupionych rzeczy']].forEach(function (x) {
          stats.appendChild(el('div', { class: 'stat' }, [el('b', { text: String(x[0]) }), el('span', { text: x[1] })]));
        });
        $('shop-daily').value = r.daily;
        $('shop-deal').value = r.deal;
        $('shop-plus-percent').value = r.plusPercent;
        $('shop-plus-percent-hint').textContent = '0 = bez zniżki · standardowo ' + r.plusStandard + '%';
        $('shop-support-percent').value = r.supportPercent;
        $('shop-support-days').value = r.supportDays;
        if (r.supportStandard) {
          $('shop-support-percent-hint').textContent = '0 = wyłączone · standardowo ' + r.supportStandard.percent + '%';
          $('shop-support-days-hint').textContent = 'potem wpisuje go jeszcze raz · standardowo ' + r.supportStandard.days;
        }
        $('shop-gift-plus').checked = r.giftPlus === true;
        shopDeal(r);
        if (r.reforge) {
          $('reforge-on').checked = r.reforge.on;
          REFORGE.forEach(function (k) {
            var field = $('reforge-' + k);
            field.value = r.reforge[k] === r.reforgeStandard[k] ? '' : r.reforge[k];
            field.placeholder = String(r.reforgeStandard[k]);
          });
        }
        pricesDraw(r);
        document.querySelectorAll('#tab-sklep form input, #tab-sklep form button, #tab-sklep form select').forEach(function (n) { n.disabled = n.hasAttribute('data-fixed') || (!r.canEdit && n.id !== 'shop-things-find' && n.id !== 'shop-things-kind' && !n.closest('.prices-cats, .prices-subs')); });
        (extraLoaders.sklep || []).forEach(function (fn) { fn(r); });
        shopDealFor();
        return Promise.all([walletsPager.load(), movesPager.load()]);
      });
    };
    /* „Okazja dnia”: which thing (random each day or the owner's pick) and for how long, with what it is today */
    function shopDeal(r) {
      var pick = $('shop-deal-pick');
      pick.textContent = '';
      pick.appendChild(el('option', { value: '', text: 'Losowa – co dzień inna' }));
      r.kinds.forEach(function (k) {
        var list = r.things.filter(function (t) { return t.kind === k.id && t.price > 0; });
        if (!list.length) return;
        pick.appendChild(el('optgroup', { label: k.name }, list.map(function (t) { return el('option', { value: t.key, text: t.name + ' – ' + t.price + ' 🔨' }); })));
      });
      var chosen = r.dealPick && pick.querySelector('option[value="' + r.dealPick.key + '"]') ? r.dealPick.key : '';
      pick.value = chosen;
      $('shop-deal-for').value = r.dealPick && r.dealPick.today ? 'today' : 'always';
      shopDealFor();
      var today = r.today ? 'Dzisiejsza okazja: ' + r.today.name + ' za ' + r.today.price + ' 🔨 zamiast ' + r.today.was + ' 🔨' + (r.today.picked ? ' – wybrana przez Ciebie' + (r.dealPick.today ? ', tylko dziś.' : ', aż zmienisz.') : ' – losowa.') : 'Okazja dnia jest wyłączona (zniżka 0%).';
      if (r.dealPick && !r.dealPick.holds && r.deal > 0) today += ' Wybrana rzecz („' + r.dealPick.name + '”) ' + (r.dealPick.today ? 'była okazją tylko w swoim dniu' : 'nie jest teraz w sprzedaży') + ' – dziś jest losowa.';
      $('shop-today').textContent = today;
    }
    function shopDealFor() { $('shop-deal-for').disabled = !$('shop-deal-pick').value || !(shop.data && shop.data.canEdit); }
    $('shop-deal-pick').addEventListener('change', shopDealFor);
    $('shop-gift-form').addEventListener('submit', function (event) {
      event.preventDefault();
      var key = $('shop-deal-pick').value;
      var body = { daily: Number($('shop-daily').value), deal: Number($('shop-deal').value), plusPercent: Number($('shop-plus-percent').value), supportPercent: Number($('shop-support-percent').value), supportDays: Number($('shop-support-days').value), giftPlus: $('shop-gift-plus').checked, dealPick: { key: key || null, today: Boolean(key) && $('shop-deal-for').value === 'today' } };
      busy(event.target, api('PUT', 'shop/settings', body)).then(function () { toast('Zapisane – launcher pokaże to przy następnym odświeżeniu Sklepu.'); return loaders.sklep(); }).catch(oops);
    });
    /* ── „Ceny rzeczy” (the owner, 30 December: „trzeba scrollować i za duża strona … w kategoriach”): nearly five hundred things, so one
       kind is on the screen at a time – a category (Dodatki), then a kind of it (Czapki). A search or „ze zmienioną ceną” looks through all.
       Every row stays in the page, only hidden, so „Zapisz ceny” sends what was changed anywhere. ── */
    var CATS = [
      { id: 'clothes', icon: '👕', name: 'Ubrania', kinds: ['shirt', 'pants', 'shoes', 'hands'] },
      { id: 'extras', icon: '🎩', name: 'Dodatki', kinds: ['wings', 'hat', 'face', 'neck', 'back', 'pet'] },
      { id: 'cape', icon: '🧣', name: 'Peleryny', kinds: ['cape', 'capeMoving', 'capeMaker'] },
      { id: 'glow', icon: '✨', name: 'Poświata', kinds: ['halo', 'aura', 'trail'] },
      { id: 'items', icon: '🗡️', name: 'Przedmioty', kinds: ['sword', 'pickaxe', 'axe', 'bow', 'shield', 'trident', 'rod'] },
      { id: 'travel', icon: '🐎', name: 'W drodze', kinds: ['elytra', 'boat', 'horse'] },
      { id: 'style', icon: '💃', name: 'Emotki i styl', kinds: ['emote', 'walk', 'pose', 'spray', 'title', 'entrance'] },
      { id: 'other', icon: '🎁', name: 'Inne', kinds: [] }, // a kind added later, until it gets its place
    ];
    var KIND_NAME = { shirt: 'Koszulki i bluzy', pants: 'Spodnie', shoes: 'Buty', hands: 'Na dłonie', wings: 'Skrzydła', hat: 'Czapki', face: 'Na twarz', neck: 'Na szyję', back: 'Na plecy', pet: 'Zwierzaki', cape: 'Zwykłe', capeMoving: 'Ruchome', capeMaker: 'Własna peleryna', halo: 'Aureole', aura: 'Aury', trail: 'Smugi', sword: 'Miecz', pickaxe: 'Kilof', axe: 'Siekiera', bow: 'Łuk', shield: 'Tarcza', trident: 'Trójząb', rod: 'Wędka', elytra: 'Elytra', boat: 'Łódka', horse: 'Koń', emote: 'Emotki', walk: 'Chód', pose: 'Pozy', spray: 'Graffiti', title: 'Tytuły', entrance: 'Wejścia' };
    var prices = { cat: 'clothes', kind: '', rows: [] };
    /** The kind a thing is listed under: the price's own, for the skins of items the item. */
    function kindIn(t) { return t.kind === 'itemSkin' ? t.key.split('/')[0] : t.kind; }
    function catOf(kind) { return CATS.find(function (c) { return c.kinds.indexOf(kind) >= 0; }) || CATS[CATS.length - 1]; }
    function pricesDraw(r) {
      var box = $('shop-things');
      var standard = {};
      r.kinds.forEach(function (k) { standard[k.id] = k; });
      var pictures = {};
      (r.looks || []).forEach(function (t) { pictures[t.key] = t; });
      var pick = $('shop-things-kind');
      var was = pick.value;
      pick.textContent = '';
      var limitedCount = r.things.filter(function (t) { return t.limited; }).length;
      [['', 'Pokaż wszystkie'], ['own', 'Ze zmienioną ceną'], ['noplus', 'Poza Hammer+'], ['off', 'Nie do kupienia (0)']].concat(limitedCount ? [['limited', '⏳ Limitowane (' + limitedCount + ')']] : []).forEach(function (o) { pick.appendChild(el('option', { value: o[0], text: o[1] })); });
      if (was && pick.querySelector('option[value="' + was + '"]')) pick.value = was;
      box.textContent = '';
      prices.rows = r.things.map(function (t) {
        var k = standard[t.kind];
        // one thing: its picture and name, the switch „W Hammer+” (worn for free with it) and its price
        var plus = el('input', { type: 'checkbox', 'data-plus': t.key, 'data-default': t.plusDefault ? '1' : '' });
        plus.checked = t.plus;
        if (t.plusFixed || t.plusNever || t.limited) plus.setAttribute('data-fixed', '1'); // always in Hammer+ (Kreator peleryny, własna peleryna) – or never: a title, a limited edition
        var price = el('input', { type: 'number', min: '0', max: '1000000', step: '1', value: t.own ? String(t.price) : '', placeholder: String(k.price), 'data-key': t.key, 'aria-label': 'Cena: ' + t.name });
        var edition = t.limited ? limitedText(t) : '';
        var row = el('div', { class: 'shop-thing' + (t.limited ? ' limited ' + t.limited.state : ''), 'data-limited': t.limited ? t.limited.state : '' }, [
          thingPicture(pictures[t.key] || { icon: catOf(kindIn(t)).icon }),
          // (the kind stands over the list – „Emotka: Machanie” reads „Machanie” here)
          el('span', { class: 'shop-thing-name', title: t.name }, [t.name.indexOf(': ') > 0 ? t.name.slice(t.name.indexOf(': ') + 2) : t.name, edition ? el('small', { class: 'shop-thing-limited', text: edition }) : null]),
          t.plusFixed ? el('span', { class: 'shop-limit-none' }) : el('button', { class: 'shop-limit' + (t.limited ? ' on' : ''), type: 'button', title: t.limited ? 'Edycja limitowana – kliknij, żeby zmienić datę' : 'Zrób z tego edycję limitowaną (tylko do wybranej daty)', 'aria-label': 'Edycja limitowana: ' + t.name, text: '⏳', onclick: function () { if (window.HSLimited) window.HSLimited.open(t.key); } }),
          el('label', { class: 'shop-inplus', title: t.limited ? 'Limitowanej rzeczy Hammer+ nie pożycza' : t.plusNever ? 'Tytuły zawsze kosztują młotki – także z Hammer+' : t.plusFixed ? 'Zawsze w Hammer+ – tego przełącznika nie da się wyłączyć' : 'Gracz z aktywnym Hammer+ nosi to, dopóki Hammer+ działa' }, [plus, el('span', { text: 'H+', 'aria-label': 'W Hammer+' })]),
          price,
        ]);
        var item = { t: t, row: row, plus: plus, price: price, kind: kindIn(t), text: fold(t.name + ' ' + k.name + ' ' + (KIND_NAME[kindIn(t)] || '') + ' ' + t.key), had: { price: price.value, plus: t.plus } };
        var changed = function () { mark(item); pricesCount(); };
        plus.addEventListener('change', changed);
        price.addEventListener('input', changed);
        mark(item);
        return item;
      });
      // the rows, kind by kind in the order of the categories; every kind says its standard price once
      CATS.forEach(function (c) {
        var kinds = c.id === 'other' ? prices.rows.map(function (i) { return i.kind; }).filter(function (k, n, all) { return all.indexOf(k) === n && catOf(k) === c; }) : c.kinds;
        kinds.forEach(function (kind) {
          var list = prices.rows.filter(function (i) { return i.kind === kind; });
          if (!list.length) return;
          var k = standard[list[0].t.kind];
          var all = el('input', { type: 'number', min: '0', max: '1000000', step: '1', inputmode: 'numeric', placeholder: 'cena', 'aria-label': 'Jedna cena dla wszystkich: ' + (KIND_NAME[kind] || k.name) });
          box.appendChild(el('section', { class: 'shop-kind', 'data-kind': kind }, [
            el('div', { class: 'row shop-kind-head' }, [
              el('h3', { text: c.name === KIND_NAME[kind] ? c.name : c.name + ' – ' + (KIND_NAME[kind] || k.name) }),
              el('span', { class: 'muted small grow', text: list.length + ' · standardowo ' + k.price + ' 🔨 (ok. ' + money(k.price, r.currency) + ')' }),
              el('span', { class: 'row shop-kind-all' }, [all, el('button', { class: 'btn small', type: 'button', text: 'Wpisz wszystkim', title: 'Ta cena przy każdej rzeczy tego rodzaju – puste pole: cena standardowa', onclick: function () {
                list.forEach(function (i) { i.price.value = all.value.trim(); mark(i); });
                pricesCount();
              } })]),
            ]),
            el('div', { class: 'shop-things-grid' }, list.map(function (i) { return i.row; })),
          ]));
        });
      });
      pricesShow();
      pricesCount();
    }
    /** How a row looks as it stands now: changed and not saved yet, another „W Hammer+” than usual, not for sale. */
    function mark(i) {
      i.changed = i.price.value.trim() !== i.had.price || i.plus.checked !== i.had.plus;
      i.row.classList.toggle('changed', i.changed);
      i.row.classList.toggle('moved', !i.t.limited && i.plus.checked !== i.t.plusDefault);
      i.row.classList.toggle('off', i.price.value.trim() === '0');
      i.row.classList.toggle('own', i.price.value.trim() !== '');
    }
    /** What is on the screen: one kind of the open category – with a search or a filter whatever fits, of every kind. */
    function pricesShow() {
      var words = fold($('shop-things-find').value).trim().split(/\s+/).filter(Boolean);
      var only = $('shop-things-kind').value;
      var everywhere = Boolean(words.length || only);
      var has = function (kind) { return prices.rows.some(function (i) { return i.kind === kind; }); };
      var kinds = (prices.cat === 'other' ? prices.rows.map(function (i) { return i.kind; }).filter(function (k, n, all) { return all.indexOf(k) === n && catOf(k).id === 'other'; }) : CATS.find(function (c) { return c.id === prices.cat; }).kinds).filter(has);
      if (kinds.indexOf(prices.kind) < 0) prices.kind = kinds[0] || '';
      var shown = 0;
      prices.rows.forEach(function (i) {
        var fits = everywhere
          ? words.every(function (w) { return i.text.indexOf(w) >= 0; }) && (!only || (only === 'own' ? i.price.value.trim() !== '' : only === 'noplus' ? !i.plus.checked : only === 'off' ? i.price.value.trim() === '0' : Boolean(i.t.limited)))
          : i.kind === prices.kind;
        i.row.hidden = !fits;
        if (fits) shown += 1;
      });
      document.querySelectorAll('#shop-things .shop-kind').forEach(function (box) { box.hidden = !box.querySelector('.shop-thing:not([hidden])'); });
      $('shop-things').dataset.empty = shown ? '' : words.length ? 'Nic nie pasuje do „' + $('shop-things-find').value.trim() + '”.' : 'Nie ma takich rzeczy.';
      $('shop-things').classList.toggle('found', everywhere);
      var button = function (id, on, children, go) { return el('button', { type: 'button', 'data-id': id, 'aria-pressed': String(on), onclick: go }, children); };
      var number = function (list) { return el('span', { class: 'n', text: String(list.length) }); };
      var dot = function (list) { return list.some(function (i) { return i.changed; }) ? el('i', { class: 'dot', title: 'Tu są niezapisane zmiany' }) : null; };
      var cats = $('prices-cats');
      cats.textContent = '';
      CATS.forEach(function (c) {
        var list = prices.rows.filter(function (i) { return catOf(i.kind) === c; });
        if (list.length) cats.appendChild(button(c.id, !everywhere && c.id === prices.cat, [el('span', { class: 'e', 'aria-hidden': 'true', text: c.icon }), el('b', { text: c.name }), number(list), dot(list)], function () { $('shop-things-find').value = ''; $('shop-things-kind').value = ''; prices.cat = c.id; prices.kind = ''; pricesShow(); }));
      });
      var subs = $('prices-subs');
      subs.textContent = '';
      subs.hidden = everywhere || kinds.length < 2;
      kinds.forEach(function (kind) {
        var list = prices.rows.filter(function (i) { return i.kind === kind; });
        subs.appendChild(button(kind, kind === prices.kind, [el('b', { text: KIND_NAME[kind] || list[0].t.kind }), number(list), dot(list)], function () { prices.kind = kind; pricesShow(); }));
      });
    }
    /** The line beside „Zapisz ceny”: what waits to be saved, and what a player with Hammer+ wears – as the switches stand now. */
    function pricesCount() {
      var waiting = prices.rows.filter(function (i) { return i.changed; }).length;
      var own = prices.rows.filter(function (i) { return i.price.value.trim() !== ''; }).length;
      var count = $('shop-things-count');
      count.textContent = waiting ? 'Do zapisania: ' + waiting : own ? own + ' z własną ceną' : 'wszystkie w cenie standardowej';
      count.classList.toggle('waits', waiting > 0);
      $('shop-prices-form').classList.toggle('unsaved', waiting > 0);
      var on = prices.rows.filter(function (i) { return i.plus.checked; }).length;
      $('shop-plus-sum').textContent = 'Z Hammer+ gracz nosi ' + on + ' z ' + prices.rows.length + ' rzeczy, a na zawsze kupuje ' + ($('shop-plus-percent').value > 0 ? 'o ' + $('shop-plus-percent').value + '% taniej.' : 'w normalnej cenie.');
      ['prices-cats', 'prices-subs'].forEach(function (id) {
        $(id).querySelectorAll('button').forEach(function (b) {
          var has = prices.rows.some(function (i) { return i.changed && (id === 'prices-cats' ? catOf(i.kind).id : i.kind) === b.dataset.id; });
          var dot = b.querySelector('.dot');
          if (has && !dot) b.appendChild(el('i', { class: 'dot', title: 'Tu są niezapisane zmiany' }));
          else if (!has && dot) dot.remove();
        });
      });
    }
    $('shop-things-find').addEventListener('input', pricesShow);
    $('shop-things-find').addEventListener('keydown', function (event) { if (event.key === 'Enter') event.preventDefault(); }); // (a search, not „Zapisz ceny”)
    $('shop-things-kind').addEventListener('change', pricesShow);
    $('shop-plus-default').addEventListener('click', function () {
      prices.rows.forEach(function (i) { if (i.plus.hasAttribute('data-fixed')) return; i.plus.checked = i.t.plusDefault; mark(i); });
      pricesCount();
    });
    /* „Przekuwanie”: switched on, and the price of each extra (src/web/reforge.js) – an empty field is the standard price */
    var REFORGE = ['color', 'glow', 'pulse', 'specks', 'text', 'font', 'text2', 'text3', 'name'];
    $('shop-reforge-form').addEventListener('submit', function (event) {
      event.preventDefault();
      var body = { on: $('reforge-on').checked };
      REFORGE.forEach(function (k) { body[k] = $('reforge-' + k).value.trim() === '' ? null : Number($('reforge-' + k).value); });
      busy(event.target, api('PUT', 'shop/settings', { reforge: body })).then(function () { toast('Ceny przekuwania zapisane – launcher pokaże je przy następnym otwarciu kuźni.'); return loaders.sklep(); }).catch(oops);
    });
    $('shop-prices-form').addEventListener('submit', function (event) {
      event.preventDefault();
      var items = {};
      var plus = {};
      document.querySelectorAll('#shop-things input[data-key]').forEach(function (n) { items[n.dataset.key] = n.value.trim() === '' ? null : Number(n.value); });
      document.querySelectorAll('#shop-things input[data-plus]').forEach(function (n) { plus[n.dataset.plus] = n.checked; });
      busy(event.target, api('PUT', 'shop/settings', { items: items, plus: plus })).then(function () { toast('Ceny zapisane – launcher pokaże je od razu.'); return loaders.sklep(); }).catch(oops);
    });
    $('shop-grant-form').addEventListener('submit', function (event) {
      event.preventDefault();
      var nick = $('shop-grant-nick').value.trim();
      var amount = Number($('shop-grant-amount').value);
      confirmBox(amount < 0 ? 'Zabrać młotki?' : 'Dać młotki?', (amount < 0 ? 'Z konta ' + nick + ' zniknie ' + pl(-amount) : nick + ' dostanie ' + pl(amount)) + ' 🔨.', amount < 0 ? 'Zabierz' : 'Daj młotki').then(function (yes) {
        if (!yes) return null;
        return busy(event.target, api('POST', 'shop/grant', { nick: nick, amount: amount, note: $('shop-grant-note').value.trim() })).then(function (r) {
          toast(r.amount > 0 ? r.nick + ' dostał ' + pl(r.amount) + ' 🔨.' : 'Zabrano ' + pl(-r.amount) + ' 🔨 z konta ' + r.nick + '.');
          $('shop-grant-amount').value = '';
          return loaders.sklep().then(function () { showWallet({ account: { nick: r.nick }, wallet: r.wallet }); });
        });
      }).catch(oops);
    });
    $('shop-wallet-check').addEventListener('click', function () {
      var nick = $('shop-grant-nick').value.trim();
      if (!nick) { toast('Wpisz nick Minecraft.', true); return; }
      api('GET', 'shop/wallet?nick=' + encodeURIComponent(nick)).then(showWallet).catch(oops);
    });
  })();

  // Every order, a page at a time – searched by the buyer, the Minecraft nick, the order's number, the code or the e-mail.
  var ordersPager = pager({
    box: $('orders-list'), size: 25, cols: 7, fetch: served('orders'), placeholder: 'Szukaj po nicku, numerze albo kodzie…', empty: 'Nie ma jeszcze zamówień ze strony.',
    row: function (o) {
      var st = STATUS[o.status] || [o.status, ''];
      return el('tr', {}, [
        el('td', { class: 'mono small', text: o.id }),
        el('td', {}, o.kind === 'hammers' || o.kind === 'offer' ? [o.plusNick || '—', el('div', { class: 'muted small', text: 'konto Minecraft · launcher' })] : [o.user.name || '—', el('div', { class: 'muted small mono', text: o.user.id })]),
        el('td', {}, o.items.map(function (i) { return el('div', { text: (i.quantity > 1 ? i.quantity + '× ' : '') + i.name }); })),
        el('td', { class: 'nowrap', text: money(o.amount, o.currency) }),
        el('td', { class: 'order-status' }, [el('span', { class: 'pill ' + st[1], text: st[0] }), o.status === 'paid' ? el('div', { class: 'muted small', text: o.delivered ? 'dostarczone' : 'czeka na dostawę' }) : null, o.mails ? mailLine('buyer', o.mails.buyer) : null, o.mails ? mailLine('owner', o.mails.owner) : null]),
        el('td', { class: 'nowrap muted small', text: when(o.paidAt || o.created) }),
        el('td', {}, [o.ticketUrl ? el('a', { class: 'btn small', href: o.ticketUrl, target: '_blank', rel: 'noopener', text: 'Ticket' }) : null]),
      ]);
    },
  });
  loaders.zamowienia = function () { return ordersPager.load(); };

  // ── Ogłoszenia: a card on #📢 ogłoszenia, with a preview that looks like Discord ──
  var ann = { info: null, limits: { title: 120, text: 3500, label: 80, url: 500 }, imageTimer: null, brand: $('ann-bot').textContent };
  var annKind = function (id) { return ((ann.info && ann.info.kinds) || []).filter(function (k) { return k.id === id; })[0] || null; };
  var annPing = function () { var c = document.querySelector('input[name="ann-ping"]:checked'); return c ? c.value : 'none'; };
  var annChosenKind = function () { var c = document.querySelector('input[name="ann-kind"]:checked'); return c ? c.value : 'ogloszenie'; };
  var isHttps = function (v) { return /^https:\/\/[^\s/]+\.[^\s]+$/i.test(v); };
  function people(n) { var last = n % 10, tens = n % 100; return n + ' ' + (n === 1 ? 'osoba' : last >= 2 && last <= 4 && (tens < 12 || tens > 14) ? 'osoby' : 'osób'); }

  // Discord's markdown, as much as an announcement uses – built as elements, the text never becomes HTML.
  // (_kursywa_ needs no letter right before it – matched as a group, not a lookbehind, which older Safari can't parse)
  var INLINE = /(`+)([^`][\s\S]*?)\1|\|\|([\s\S]+?)\|\||\*\*([\s\S]+?)\*\*(?!\*)|__([\s\S]+?)__(?!_)|\*(?=\S)([\s\S]*?\S)\*(?!\*)|(^|[^A-Za-z0-9_])_(?=[^\s_])([\s\S]*?\S)_(?![A-Za-z0-9_])|~~([\s\S]+?)~~|\[([^\]\n]+)\]\(<?(https?:\/\/[^\s<>()]+)>?\)|(https?:\/\/[^\s<]+[^\s<.,:;"')\]!?])/;
  function inline(text, parent) {
    while (text) {
      var m = INLINE.exec(text);
      if (!m) { parent.appendChild(document.createTextNode(text)); return; }
      var before = text.slice(0, m.index) + (m[8] != null ? m[7] : '');
      if (before) parent.appendChild(document.createTextNode(before));
      var node;
      var link = function (href) { return el('a', { href: href, target: '_blank', rel: 'noopener noreferrer' }); };
      if (m[1]) node = el('code', { class: 'dc-code', text: m[2] });
      else if (m[3] != null) { node = el('span', { class: 'dc-spoiler' }); inline(m[3], node); }
      else if (m[4] != null) { node = el('strong'); inline(m[4], node); }
      else if (m[5] != null) { node = el('u'); inline(m[5], node); }
      else if (m[6] != null || m[8] != null) { node = el('em'); inline(m[6] != null ? m[6] : m[8], node); }
      else if (m[9] != null) { node = el('s'); inline(m[9], node); }
      else if (m[10] != null) { node = link(m[11]); inline(m[10], node); }
      else { node = link(m[12]); node.textContent = m[12]; }
      parent.appendChild(node);
      text = text.slice(m.index + m[0].length);
    }
  }
  /** One line: a heading, small text, a list item or plain text – into box (lists continue across lines). */
  function mdLine(line, box, state) {
    var h = /^(#{1,3}) +(\S.*)$/.exec(line);
    var item = /^( *)(?:[-*]|(\d{1,3})\.) +(\S.*)$/.exec(line);
    if (!item) state.list = null;
    if (h) { var head = el('h' + h[1].length); inline(h[2], head); box.appendChild(head); return; }
    if (/^-# +\S/.test(line)) { var sub = el('div', { class: 'dc-sub' }); inline(line.replace(/^-# +/, ''), sub); box.appendChild(sub); return; }
    if (item) {
      var tag = item[2] ? 'ol' : 'ul';
      if (!state.list || state.list.tagName.toLowerCase() !== tag || state.list.parentNode !== box) {
        state.list = el(tag, item[2] && item[2] !== '1' ? { start: item[2] } : {});
        box.appendChild(state.list);
      }
      var li = el('li', { class: item[1].length >= 2 ? 'dc-li2' : '' });
      inline(item[3], li);
      state.list.appendChild(li);
      return;
    }
    if (!line.trim()) { box.appendChild(el('div', { class: 'dc-blank' })); return; }
    var p = el('div', { class: 'dc-line' });
    inline(line, p);
    box.appendChild(p);
  }
  function markdown(text, box) {
    var lines = text.split('\n');
    var state = { list: null };
    var quote = null;
    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i];
      if (/^```/.test(line)) {
        var code = [];
        for (i += 1; i < lines.length && !/^```/.test(lines[i]); i += 1) code.push(lines[i]);
        box.appendChild(el('pre', { class: 'dc-pre' }, [el('code', { text: code.join('\n') })]));
        state.list = null; quote = null;
        continue;
      }
      if (/^>>> /.test(line)) { // the rest of the message is quoted
        quote = el('blockquote');
        box.appendChild(quote);
        var rest = [line.slice(4)].concat(lines.slice(i + 1));
        rest.forEach(function (l) { mdLine(l, quote, state); });
        return;
      }
      var q = /^> (.*)$/.exec(line) || (line === '>' ? [line, ''] : null);
      if (q) {
        if (!quote) { quote = el('blockquote'); box.appendChild(quote); state.list = null; }
        mdLine(q[1], quote, state);
        continue;
      }
      quote = null;
      mdLine(line, box, state);
    }
  }
  function mention(text) { return el('span', { class: 'dc-mention', text: text }); }

  function annPreview() {
    var kind = annKind(annChosenKind());
    var title = $('ann-title').value.trim();
    var text = $('ann-text').value.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    var ping = annPing();
    $('ann-title-count').textContent = String($('ann-title').value.length);
    $('ann-text-count').textContent = String($('ann-text').value.length);
    $('ann-card').style.setProperty('--accent-c', kind ? kind.color : '#ff9f43');
    // Banner on top, then the title and the text.
    var banner = $('ann-banner-img');
    var bannerSrc = $('ann-banner').checked && kind && kind.banner ? '/api/admin/announcements/banner/' + kind.id : '';
    if (!bannerSrc) banner.hidden = true;
    else if (banner.getAttribute('src') !== bannerSrc) { banner.hidden = false; banner.src = bannerSrc; }
    else banner.hidden = banner.dataset.bad === bannerSrc;
    var md = $('ann-md');
    md.textContent = '';
    var h1 = el('h1', { class: title ? '' : 'dc-ghost' });
    inline(title || 'Tytuł ogłoszenia', h1);
    md.appendChild(h1);
    if (text) markdown(text, md);
    else md.appendChild(el('div', { class: 'dc-line dc-ghost', text: 'Tu pojawi się treść ogłoszenia…' }));
    // The picture under the text – loaded a moment after typing stops.
    var image = $('ann-image').value.trim();
    clearTimeout(ann.imageTimer);
    if (!isHttps(image)) {
      $('ann-image-img').hidden = true;
      $('ann-image-bad').textContent = 'Link do obrazka musi zaczynać się od https://';
      $('ann-image-bad').hidden = !image || 'https://'.indexOf(image.toLowerCase()) === 0 || /^https:\/\/\S*$/i.test(image); // empty, or still being typed
    } else ann.imageTimer = setTimeout(function () {
      var img = $('ann-image-img');
      $('ann-image-bad').hidden = true;
      if (img.getAttribute('src') !== image) { img.hidden = true; img.src = image; } else img.hidden = false;
    }, 350);
    // The footer: the kind, who sent it, the brand – and the ping.
    var footer = $('ann-footer');
    footer.textContent = '';
    footer.appendChild(document.createTextNode((kind ? kind.emoji + ' ' + kind.label : '📢 Ogłoszenie') + ' · '));
    footer.appendChild(mention('@' + ((me.user && me.user.name) || 'Ty')));
    footer.appendChild(document.createTextNode(' · ' + ((ann.info && ann.info.brand) || ann.brand)));
    if (ping !== 'none') {
      footer.appendChild(document.createTextNode(' · '));
      footer.appendChild(mention(ping === 'everyone' ? '@everyone' : '@' + (ann.info && ann.info.role ? ann.info.role.name : '📢 Ogłoszenia')));
    }
    $('ann-msg').classList.toggle('dc-ping', ping !== 'none');
    var label = $('ann-btn-label').value.trim();
    $('ann-buttons').hidden = !label;
    $('ann-btn-text').textContent = label;
    $('ann-time').textContent = 'Dzisiaj o ' + new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
  }
  $('ann-banner-img').addEventListener('error', function () { this.dataset.bad = this.getAttribute('src'); this.hidden = true; });
  $('ann-image-img').addEventListener('load', function () { this.hidden = false; $('ann-image-bad').hidden = true; });
  $('ann-image-img').addEventListener('error', function () { this.hidden = true; $('ann-image-bad').textContent = 'Nie da się wczytać obrazka – sprawdź link.'; $('ann-image-bad').hidden = false; });
  $('ann-avatar').addEventListener('error', function () { if (this.dataset.fallback) { this.src = this.dataset.fallback; delete this.dataset.fallback; } });
  $('ann-form').addEventListener('input', function () { annError(''); annPreview(); }); // what was wrong is being fixed
  $('ann-form').addEventListener('change', annPreview);

  // Formatting buttons: around the selected text, or at the start of the selected lines.
  function annWrap(before, after, sample) {
    var t = $('ann-text');
    var s = t.selectionStart, e = t.selectionEnd, v = t.value;
    var chosen = v.slice(s, e) || sample;
    t.value = v.slice(0, s) + before + chosen + after + v.slice(e);
    t.focus();
    t.setSelectionRange(s + before.length, s + before.length + chosen.length);
    annPreview();
  }
  function annPrefix(prefix, sample) {
    var t = $('ann-text');
    var v = t.value;
    var s = v.lastIndexOf('\n', t.selectionStart - 1) + 1;
    var e = v.indexOf('\n', t.selectionEnd);
    if (e < 0) e = v.length;
    var out = (v.slice(s, e) || sample).split('\n').map(function (l) { return prefix + l; }).join('\n');
    t.value = v.slice(0, s) + out + v.slice(e);
    t.focus();
    t.setSelectionRange(s, s + out.length);
    annPreview();
  }
  var TOOLS = { bold: ['**', '**', 'pogrubienie'], italic: ['*', '*', 'kursywa'], underline: ['__', '__', 'podkreślenie'], strike: ['~~', '~~', 'przekreślenie'], link: ['[', '](https://)', 'tekst linku'] };
  document.querySelectorAll('[data-md]').forEach(function (b) {
    b.addEventListener('click', function () {
      var k = b.dataset.md;
      if (TOOLS[k]) annWrap(TOOLS[k][0], TOOLS[k][1], TOOLS[k][2]);
      else if (k === 'list') annPrefix('- ', 'punkt listy');
      else if (k === 'heading') annPrefix('## ', 'Nagłówek');
    });
  });

  function annError(text) { $('ann-error').textContent = text; $('ann-error').hidden = !text; }
  function annFields() {
    return {
      kind: annChosenKind(), title: $('ann-title').value.trim(), text: $('ann-text').value, image: $('ann-image').value.trim(),
      buttonLabel: $('ann-btn-label').value.trim(), buttonUrl: $('ann-btn-url').value.trim(), ping: annPing(), banner: $('ann-banner').checked,
    };
  }
  /** The same checks as the server, said before anything is sent → [message, field] or null. */
  function annCheck(f) {
    var L = ann.limits;
    if (!f.title) return ['Wpisz tytuł ogłoszenia.', 'ann-title'];
    if (f.title.length > L.title) return ['Tytuł może mieć najwyżej ' + L.title + ' znaków.', 'ann-title'];
    if (!f.text.trim()) return ['Wpisz treść ogłoszenia.', 'ann-text'];
    if (f.text.trim().length > L.text) return ['Treść może mieć najwyżej ' + L.text + ' znaków.', 'ann-text'];
    if (f.image && !isHttps(f.image)) return ['Obrazek: adres musi zaczynać się od https://', 'ann-image'];
    if (f.buttonLabel && !f.buttonUrl) return ['Przycisk: wpisz też link (https://…) – albo usuń napis.', 'ann-btn-url'];
    if (f.buttonUrl && !f.buttonLabel) return ['Przycisk: wpisz też napis na przycisku – albo usuń link.', 'ann-btn-label'];
    if (f.buttonUrl && !isHttps(f.buttonUrl)) return ['Link w przycisku: adres musi zaczynać się od https://', 'ann-btn-url'];
    return null;
  }
  function annReset(all) {
    ['ann-title', 'ann-text', 'ann-image', 'ann-btn-label', 'ann-btn-url'].forEach(function (id) { $(id).value = ''; });
    document.querySelector('input[name="ann-ping"][value="none"]').checked = true;
    if (all) $('ann-result').hidden = true;
    annError('');
    annPreview();
  }
  $('ann-clear').addEventListener('click', function () { annReset(true); $('ann-title').focus(); });

  /** One announcement the panel sent: its kind, title, author, the link to it, „Usuń z Discorda”. */
  function annItem(a) {
    var kind = annKind(a.kind);
    var dot = el('i', { class: 'ann-dot' });
    dot.style.setProperty('--c', kind ? kind.color : '#ffa94d');
    // Two lines: the kind and the title – then who, when, and what can be done with it.
    return el('div', { class: 'item ann-item' + (a.deletedAt ? ' ann-gone' : '') }, [
      el('div', { class: 'row' }, [
        el('span', { class: 'pill ann-pill' }, [dot, kind ? kind.label : a.kind]),
        a.ping === 'everyone' ? el('span', { class: 'pill warn', text: '@everyone' }) : a.ping === 'role' ? el('span', { class: 'pill', text: 'ping roli' }) : null,
        a.deletedAt ? el('span', { class: 'pill bad', text: 'usunięte' }) : null,
        el('span', { class: 'title grow', text: a.title }),
      ]),
      el('div', { class: 'row' }, [
        el('span', { class: 'muted small grow', text: 'Autor: ' + ((a.by && a.by.name) || (a.by && a.by.id) || '—') + ' · ' + when(a.at) + (a.deletedAt ? ' · usunięte z Discorda ' + when(a.deletedAt) + (a.deletedBy && a.deletedBy.name ? ' (' + a.deletedBy.name + ')' : '') : '') }),
        a.deletedAt ? null : el('a', { class: 'btn small', href: a.url, target: '_blank', rel: 'noopener', text: 'Zobacz na Discordzie' }),
        a.deletedAt ? null : el('button', { class: 'btn small danger', type: 'button', text: 'Usuń z Discorda', onclick: function () {
          confirmBox('Usunąć ogłoszenie z Discorda?', '„' + a.title + '” zniknie z kanału ogłoszeń. Tego nie da się cofnąć (u serwerów, które obserwują kanał, kopia może zostać).').then(function (yes) {
            if (yes) api('DELETE', 'announcements/' + encodeURIComponent(a.id)).then(function (r) { toast(r.gone ? 'Tej wiadomości już nie było na Discordzie.' : 'Usunięto z Discorda.'); return loaders.ogloszenia(); }).catch(oops);
          });
        } }),
      ]),
    ]);
  }
  // (the bot keeps the newest 20 – one page, searched by title or author)
  var annPager = pager({
    box: $('ann-history'), size: 20, row: annItem, placeholder: 'Szukaj po tytule albo autorze…', empty: 'Nie wysłano jeszcze żadnego ogłoszenia z panelu.',
    text: function (a) { var kind = annKind(a.kind); return [a.title, kind && kind.label, a.by && a.by.name, a.deletedBy && a.deletedBy.name]; },
  });
  function annHistory(list) { annPager.set(list); }

  loaders.ogloszenia = function () {
    return api('GET', 'announcements').then(function (r) {
      ann.info = r;
      if (r.limits) ann.limits = r.limits;
      // The kinds: a colored chip each (the card's accent on Discord).
      var chosen = annChosenKind();
      var chips = $('ann-kinds');
      chips.textContent = '';
      r.kinds.forEach(function (k) {
        var input = el('input', { type: 'radio', name: 'ann-kind', value: k.id });
        input.checked = k.id === chosen;
        var chip = el('label', { class: 'ann-kind' }, [input, el('i', { class: 'ann-dot' }), k.emoji + ' ' + k.label]);
        chip.style.setProperty('--c', k.color);
        chips.appendChild(chip);
      });
      if (r.kinds.length && !document.querySelector('input[name="ann-kind"]:checked')) chips.querySelector('input').checked = true;
      $('ann-channel').textContent = r.channel ? '#' + r.channel.name : '#📢 ogłoszenia';
      var problem = !r.kinds.length ? 'Bot nie jest teraz połączony z Discordem – ogłoszenie wyślesz, gdy wróci.'
        : !r.channel ? 'Na serwerze nie ma kanału #📢 ogłoszenia – dodaj go na Discordzie komendą /zbuduj tylko:update.' : '';
      $('ann-setup').textContent = problem;
      $('ann-setup').hidden = !problem;
      // Pings: the role only where the server has it, @everyone only for the owner.
      var roleInput = document.querySelector('input[name="ann-ping"][value="role"]');
      var everyoneInput = document.querySelector('input[name="ann-ping"][value="everyone"]');
      roleInput.disabled = !r.role;
      everyoneInput.disabled = !r.canEveryone;
      $('ann-ping-role').classList.toggle('off', !r.role);
      $('ann-ping-role').title = r.role ? '' : 'Na serwerze nie ma roli 📢 Ogłoszenia.';
      $('ann-ping-everyone').classList.toggle('off', !r.canEveryone);
      $('ann-ping-everyone').title = r.canEveryone ? '' : 'Ping @everyone może wysłać tylko właściciel serwera.';
      if ((roleInput.checked && roleInput.disabled) || (everyoneInput.checked && everyoneInput.disabled)) document.querySelector('input[name="ann-ping"][value="none"]').checked = true;
      if (r.bot) {
        $('ann-bot').textContent = r.bot.name;
        if (r.bot.avatar && $('ann-avatar').getAttribute('src') !== r.bot.avatar) { $('ann-avatar').dataset.fallback = $('ann-avatar').getAttribute('src'); $('ann-avatar').src = r.bot.avatar; }
      }
      annHistory(r.history);
      annPreview();
    });
  };
  $('ann-form').addEventListener('submit', function (event) {
    event.preventDefault();
    var f = annFields();
    var wrong = annCheck(f);
    if (wrong) { annError(wrong[0]); $(wrong[1]).focus(); return; }
    annError('');
    var where = ann.info && ann.info.channel ? '#' + ann.info.channel.name : '#📢 ogłoszenia';
    var everyone = f.ping === 'everyone';
    var members = ann.info && ann.info.members;
    confirmBox(
      everyone ? 'Wysłać z pingiem @everyone?' : 'Wysłać ogłoszenie?',
      everyone ? 'Powiadomienie dostanie każdy na serwerze' + (members ? ' (' + people(members) + ')' : '') + '. Używaj tego tylko do naprawdę ważnych ogłoszeń.'
        : '„' + f.title + '” pojawi się na ' + where + (f.ping === 'role' ? ' z pingiem roli 📢 Ogłoszenia.' : ' bez pingu.'),
      everyone ? 'Tak, powiadom wszystkich' : 'Wyślij'
    ).then(function (yes) {
      if (!yes) return null;
      if (everyone) f.confirmEveryone = true;
      return busy(event.target, api('POST', 'announcements', f)).then(function (r) {
        toast('Ogłoszenie jest na Discordzie.');
        var box = $('ann-result');
        box.textContent = '';
        box.appendChild(el('p', { class: 'notice ok' }, ['Wysłane na ' + where + ' – „' + r.item.title + '”. ', el('a', { href: r.url, target: '_blank', rel: 'noopener', text: 'Zobacz na Discordzie' })]));
        annReset(false);
        box.hidden = false;
        return loaders.ogloszenia();
      });
    }).catch(function (err) { annError(err.message); oops(err); });
  });

  // ── Wiadomości: what people wrote in the website's contact form – and whether it also goes out by e-mail ──
  // drafts: the answers being written, by message – the list is drawn again (a new message, the check every minute,
  // a failed send) and an open form comes back with its text and its error.
  var msg = { unread: 0, total: null, tested: false, drafts: {}, info: null };
  var REPLY_MAX = 4000;
  function setUnread(n) {
    msg.unread = n;
    $('msg-count').textContent = n > 99 ? '99+' : String(n);
    $('msg-count').hidden = !n;
  }
  function mailStatus(r) {
    var m = r.mail;
    var failed = m.ready && m.last && m.last.ok === false; // set up, but the newest e-mail did not go out
    $('msg-mail-pill').className = 'pill ' + (failed ? 'bad' : m.ready ? 'ok' : 'warn');
    $('msg-mail-pill').textContent = failed ? 'nie działa' : m.ready ? 'włączony' : 'wyłączony';
    var works = 'Formularz kontaktowy działa i bez e-maila: wiadomości są tutaj i na czacie zespołu na Discordzie. ';
    $('msg-mail-text').textContent = m.ready
      ? 'Wiadomości z formularza i powiadomienia o zakupach przychodzą na ' + m.to + (m.from && m.from !== m.to ? ' (wysyła je konto ' + m.from + ')' : '') + '. Serwer poczty: ' + m.host + ', port ' + m.port + '.'
      : !m.to || !m.from
        ? works + 'E-maile są wyłączone, bo strona nie ma adresu kontaktowego – wpisz go w pliku config.json („contact” → „email”) i uruchom bota ponownie.'
        : works + 'Żeby przychodziły też na ' + m.to + ' (razem z powiadomieniami o zakupach): 1. włącz weryfikację dwuetapową na tym koncie Google, 2. na stronie myaccount.google.com/apppasswords utwórz „hasło do aplikacji”, 3. wklej je w pliku .env na serwerze w linii MAIL_PASS=, 4. uruchom bota ponownie i kliknij „Wyślij testowy e-mail”.';
    $('msg-mail-last').hidden = !failed;
    $('msg-mail-last').textContent = failed ? 'Ostatni e-mail (' + when(m.last.at) + ') nie wyszedł. ' + m.last.reason : '';
    $('msg-test').hidden = !r.canTest;
    if (!msg.tested) $('msg-test-result').hidden = true; // an older test's answer: the line above is the newer truth
  }
  /** The answers sent so far (and the attempts that did not go out – with why). */
  function replyHistory(m) {
    if (!m.replies.length) return null;
    return el('div', { class: 'msg-replies' }, m.replies.map(function (reply) {
      var head = el('div', { class: 'msg-reply-head small' }, [
        el('b', { text: reply.ok ? 'Wysłana odpowiedź' : 'Nie wyszła' }),
        ' · ' + when(reply.at) + (reply.by ? ' · ' + (reply.by.name || reply.by.id) : '') + ' · „' + reply.subject + '”',
      ]);
      var text = el('div', { class: 'msg-reply-text', text: reply.text });
      // An attempt that did not go out: why, first – its text folded away (it is still in the form, or can be copied from here).
      if (!reply.ok) return el('div', { class: 'msg-reply failed' }, [head, el('div', { class: 'msg-reply-error small', text: reply.error || 'Nieznany błąd.' }), el('details', {}, [el('summary', { class: 'small', text: 'Pokaż treść' }), text])]);
      return el('div', { class: 'msg-reply' }, [head, text]);
    }));
  }
  /** „Odpowiedz”: the form on the message's own card – the subject ready, the text counted, sent by the server. */
  function replyForm(m, draft) {
    var subject = el('input', { type: 'text', maxlength: '200', autocomplete: 'off', 'aria-label': 'Temat odpowiedzi' });
    subject.value = draft.subject;
    var text = el('textarea', { rows: '7', maxlength: String(REPLY_MAX), placeholder: 'Cześć ' + m.name + ',\n\n…', 'aria-label': 'Treść odpowiedzi' });
    text.value = draft.text;
    var counter = el('span', { text: String(draft.text.length) });
    var error = el('p', { class: 'notice bad small', role: 'alert', text: draft.error || '' });
    error.hidden = !draft.error;
    var send = el('button', { class: 'btn primary', type: 'submit', text: 'Wyślij' });
    var info = msg.info || {};
    var form = el('form', { class: 'msg-reply-form fields', novalidate: '' }, [
      el('h3', { text: 'Odpowiedź e-mailem' }),
      el('label', {}, ['Temat', subject]),
      el('label', {}, ['Odpowiedź', text, el('span', { class: 'hint' }, [counter, '/' + REPLY_MAX])]),
      el('p', { class: 'muted small', text: 'Do: ' + m.name + ' (' + m.email + '). Wyjdzie z adresu strony' + (info.from ? ' (' + info.from + ')' : '') + (info.address ? ', a gdy ta osoba kliknie „Odpowiedz”, trafi to na ' + info.address : '') + '. Pod spodem dołączymy jej wiadomość.' }),
      info.ready ? null : el('p', { class: 'notice warn small', text: 'E-mail nie jest jeszcze włączony (zobacz kartę „E-mail” wyżej) – odpowiedź nie wyjdzie, dopóki go nie ustawisz. Możesz też odpisać przez „Otwórz w poczcie”.' }),
      error,
      el('div', { class: 'row' }, [send, el('button', { class: 'btn', type: 'button', text: 'Anuluj', onclick: function () {
        var close = function () { delete msg.drafts[m.id]; form.remove(); var b = document.querySelector('[data-reply="' + m.id + '"]'); if (b) { b.hidden = false; b.focus(); } };
        if (!text.value.trim()) return close();
        confirmBox('Odrzucić odpowiedź?', 'Tekst, który wpisałeś(-aś), zniknie.', 'Odrzuć').then(function (yes) { if (yes) close(); });
      } })]),
    ]);
    subject.addEventListener('input', function () { draft.subject = subject.value; });
    text.addEventListener('input', function () { draft.text = text.value; counter.textContent = String(text.value.length); });
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (!text.value.trim()) { error.textContent = 'Wpisz treść odpowiedzi.'; error.hidden = false; text.focus(); return; }
      error.hidden = true;
      draft.error = '';
      send.textContent = 'Wysyłam…';
      busy(form, api('POST', 'messages/' + encodeURIComponent(m.id) + '/reply', { subject: subject.value.trim(), text: text.value })).then(function (r) {
        delete msg.drafts[m.id];
        toast('Odpowiedź wysłana na ' + r.to + '.');
        return loaders.wiadomosci();
      }, function (err) {
        // Nothing typed is lost: the form comes back with the same text and the reason under it.
        draft.error = err.message;
        send.textContent = 'Wyślij';
        error.textContent = err.message;
        error.hidden = false;
        if (err.data && err.data.item) return loaders.wiadomosci().then(function () { var t = document.querySelector('[data-reply-form="' + m.id + '"] textarea'); if (t) t.focus(); });
        return null;
      }).catch(oops);
    });
    form.setAttribute('data-reply-form', m.id);
    return form;
  }
  function messageItem(m, r) {
    var mailto = 'mailto:' + m.email + '?subject=' + encodeURIComponent(m.replySubject);
    var mailNote = m.mail === 'sent' ? 'e-mail wysłany' : m.mail === 'failed' ? 'e-mail nie wyszedł' : m.mail === 'pending' ? 'e-mail w drodze…' : '';
    var note = [mailNote, m.read && m.readBy ? 'przeczytane: ' + (m.readBy.name || m.readBy.id) : ''].filter(Boolean).join(' · ');
    var draft = msg.drafts[m.id];
    var card = el('div', { class: 'item msg-item' + (m.read ? '' : ' unread') });
    var replyButton = el('button', { class: 'btn small primary', type: 'button', text: 'Odpowiedz', 'data-reply': m.id, onclick: function () {
      draft = msg.drafts[m.id] = msg.drafts[m.id] || { subject: m.replySubject, text: '', error: '' };
      replyButton.hidden = true;
      var form = replyForm(m, draft);
      card.insertBefore(form, actions);
      form.querySelector('textarea').focus();
    } });
    replyButton.hidden = Boolean(draft);
    var actions = el('div', { class: 'row' }, [
      replyButton,
      el('a', { class: 'small msg-mailto', href: mailto, title: 'Otwiera program pocztowy na tym komputerze (jeśli jest ustawiony)', text: 'Otwórz w poczcie' }),
      el('button', { class: 'btn small', type: 'button', text: m.read ? 'Oznacz jako nieprzeczytaną' : 'Przeczytane', onclick: function () { api('PUT', 'messages/' + encodeURIComponent(m.id), { read: !m.read }).then(loaders.wiadomosci).catch(oops); } }),
      r.canDelete ? el('button', { class: 'btn small danger', type: 'button', text: 'Usuń', onclick: function () {
        confirmBox('Usunąć wiadomość?', 'Wiadomość od „' + m.name + '” zniknie z panelu na dobre.' + (m.mail === 'sent' ? ' Jej kopia zostaje w skrzynce e-mail.' : '')).then(function (yes) { if (yes) api('DELETE', 'messages/' + encodeURIComponent(m.id)).then(function () { delete msg.drafts[m.id]; toast('Usunięto.'); return loaders.wiadomosci(); }).catch(oops); });
      } }) : null,
      note ? el('span', { class: 'muted small right', text: note, title: m.mailError || '' }) : null,
    ]);
    [
      el('div', { class: 'row' }, [
        m.read ? null : el('span', { class: 'pill gold', text: 'Nowa' }),
        m.answered ? el('span', { class: 'pill ok msg-answered', text: '✅ Odpowiedziano' }) : null,
        el('span', { class: 'pill', text: m.topicLabel }),
        el('span', { class: 'title grow', text: m.name }),
        el('span', { class: 'muted small nowrap', text: when(m.at) }),
      ]),
      el('div', { class: 'msg-from' }, [
        el('span', { class: 'msg-email', text: m.email }),
        m.user ? ' · Discord: ' + (m.user.name || m.user.username || '—') + (m.user.username ? ' (@' + m.user.username + ')' : '') + ' · ID ' + m.user.id : ' · bez konta Discord',
      ]),
      el('div', { class: 'text', text: m.text }),
      replyHistory(m),
      draft ? replyForm(m, draft) : null,
      actions,
    ].forEach(function (part) { if (part) card.appendChild(part); });
    return card;
  }
  // (the bot keeps the newest 300 – a page of 20, searched by the sender's name, e-mail, Discord, topic or words)
  var msgPager = pager({
    box: $('msg-list'), size: 20, placeholder: 'Szukaj po nicku, e-mailu albo treści…', empty: 'Nie ma jeszcze żadnej wiadomości. Gdy ktoś napisze przez formularz „Kontakt” na stronie, pojawi się tutaj.',
    row: function (m) { return messageItem(m, msg.last); },
    text: function (m) { return [m.name, m.email, m.topicLabel, m.text, m.user && [m.user.name, m.user.username, m.user.id]]; },
  });
  loaders.wiadomosci = function () {
    return api('GET', 'messages').then(function (r) {
      msg.total = r.messages.length;
      msg.info = r.mail;
      Object.keys(msg.drafts).forEach(function (id) { if (!r.messages.some(function (m) { return m.id === id; })) delete msg.drafts[id]; });
      setUnread(r.unread);
      mailStatus(r);
      msg.last = r;
      msgPager.set(r.messages);
      $('msg-summary').textContent = r.messages.length ? r.messages.length + (r.messages.length === 1 ? ' wiadomość' : ' wiadomości') + ' · nieprzeczytane: ' + r.unread + ' · w panelu zostaje ostatnich ' + r.max : '';
      $('msg-read-all').hidden = !r.unread;
    });
  };
  $('msg-read-all').addEventListener('click', function () { api('POST', 'messages/read-all', {}).then(loaders.wiadomosci).catch(oops); });
  $('msg-test').addEventListener('click', function () {
    var button = $('msg-test');
    var box = $('msg-test-result');
    button.disabled = true;
    button.textContent = 'Wysyłam…';
    box.hidden = true;
    api('POST', 'messages/test', {}).then(function (r) {
      box.className = 'notice small ' + (r.ok ? 'ok' : 'bad');
      box.textContent = r.ok ? 'Wysłano. Zajrzyj do skrzynki ' + r.to + ' – wiadomość „Test – e-mail ze strony…” powinna tam być w ciągu minuty (sprawdź też folder Spam).' : 'Nie udało się wysłać. ' + r.reason;
      box.hidden = false;
      msg.tested = true;
      return loaders.wiadomosci().then(function () { if (!r.ok) $('msg-mail-last').hidden = true; }); // (the same cause is right below it)
    }).catch(oops).then(function () { msg.tested = false; button.disabled = false; button.textContent = 'Wyślij testowy e-mail'; });
  });
  /** The number on the tab – also while another tab is open. */
  function pollUnread() {
    api('GET', 'messages/count').then(function (r) {
      var changed = msg.total !== null && (r.total !== msg.total || r.unread !== msg.unread);
      setUnread(r.unread);
      if (changed && !$('tab-wiadomosci').hidden) loaders.wiadomosci().catch(function () { /* the next round shows it */ });
    }).catch(function () { /* signed out or offline: the number just stays */ });
  }

  // ── One control room: from every tab a way to Hammer AI, already on that subject (/agent?temat=<tab>) ──
  /** A tab this site has (the shop's panel has no „Kody”, „Sklep”, „Partnerstwa”, „Konkursy”). */
  function tabExists(tab) { return Boolean(tab && tabOf(tab) && loaders[sectionOf(tab)]); }
  // [what Hammer AI can do in this area, the link's words] – „Zrób to z Hammer AI” where it has a tool that prepares
  // the change, „Zapytaj Hammer AI” where it knows the state and the change itself stays a click in this tab.
  var AI_TAB = {
    aktualnosci: ['Hammer AI napisze aktualność – dostaniesz kartę do poprawienia, publikuje dopiero Twoje kliknięcie.', 'Zrób to z Hammer AI'],
    ogloszenia: ['Hammer AI przygotuje ogłoszenie na Discorda: tytuł, treść i ping – wysyłasz Ty.', 'Zrób to z Hammer AI'],
    komunikat: ['Hammer AI ustawi albo wyłączy komunikat i zmieni motyw sezonowy.', 'Zrób to z Hammer AI'],
    wersje: ['Hammer AI pobierze instalator z GitHuba i przygotuje publikację wersji.', 'Zrób to z Hammer AI'],
    plus: ['Hammer AI zmieni cennik Hammer+ i wystawi kod dla gracza.', 'Zrób to z Hammer AI'],
    kody: ['Hammer AI zrobi kod rabatowy, kod twórcy z nagrodą i przedmiot na kod.', 'Zrób to z Hammer AI'],
    sklep: ['Hammer AI da albo zabierze młotki graczowi i powie, jak idzie Sklep. Ceny zmieniasz tutaj.', 'Zrób to z Hammer AI'],
    serwery: ['Hammer AI doda albo usunie polecany serwer.', 'Zrób to z Hammer AI'],
    partnerstwa: ['Hammer AI zna partnerów i streamerów. Dodajesz i zmieniasz ich tutaj – tu wgrywa się logo.', 'Zapytaj Hammer AI'],
    spolecznosc: ['Hammer AI zna galerię i zgłoszenia graczy. Zdjęcia zatwierdzasz tutaj.', 'Zapytaj Hammer AI'],
    konkursy: ['Hammer AI zna trwające konkursy i giveawaye. Tworzysz je i rozstrzygasz tutaj.', 'Zapytaj Hammer AI'],
    zamowienia: ['Hammer AI policzy wpłaty z tygodnia i miesiąca.', 'Zapytaj Hammer AI'],
    wiadomosci: ['Hammer AI powie, ile wiadomości czeka. Odpowiadasz na nie tutaj.', 'Zapytaj Hammer AI'],
  };
  function aiStrips() {
    if (!hasAgent()) return;
    Object.keys(AI_TAB).forEach(function (tab) {
      var section = $('tab-' + tab);
      if (!section || section.querySelector(':scope > .ai-strip')) return;
      section.insertBefore(el('div', { class: 'ai-strip', 'data-ai': tab }, [
        el('span', { class: 'ai-strip-mark', 'aria-hidden': 'true', text: '🤖' }),
        el('span', { class: 'ai-strip-text', text: AI_TAB[tab][0] }),
        el('a', { class: 'btn small', href: '/agent?temat=' + tab, text: AI_TAB[tab][1] + ' →' }),
      ]), section.firstChild);
    });
  }
  // ── What the launcher gets, and when: beside the save button of everything the launcher shows (the times are the
  // launcher's own – src/web/connections.js LAUNCHER_REFRESH) ──
  var NOTE_AT = { news: ['news-form'], alert: ['alert-form'], season: ['season-form'], featured: ['server-form'], releases: ['release-form'], shop: ['shop-packs-form', 'shop-gift-form', 'shop-prices-form'], contest: ['contest-form'], things: ['things-give'] };
  function launcherNotes(notes) {
    if (!notes) return;
    Object.keys(NOTE_AT).forEach(function (key) {
      NOTE_AT[key].forEach(function (id) {
        var form = notes[key] && $(id);
        var save = form && form.querySelector('button[type="submit"]');
        var row = save && save.closest('.row');
        if (!row || form.querySelector('.launcher-eta')) return;
        row.parentNode.insertBefore(el('p', { class: 'launcher-eta small', 'data-eta': key }, [el('span', { class: 'eta-dot', 'aria-hidden': 'true' }), el('span', { text: notes[key] })]), row.nextSibling);
      });
    });
  }

  // Helpers for the panel's other files (admin-offers.js – the packs, the offers and the subscriptions in „Hammer+”).
  window.HSAdmin = {
    memberPicker: memberPicker, whoIsIt: whoIsIt, editPartner: function (id) { editPartner(id); },
    api: api, el: el, toast: toast, oops: oops, confirmBox: confirmBox, busy: busy, money: money, when: when,
    me: function () { return me; },
    show: function (tab) { show(tab); },
    /** The tab of this node is opened first, then it is scrolled to. */
    reveal: reveal,
    current: function () { return current; },
    /** The tab's data again, as when it is opened. */
    reload: function (tab) { return loaders[tab] ? loaders[tab]() : Promise.resolve(); },
    /** The picker of things: shelves, the list that fits a shelf and a search, a tile, a picture, „nothing fits”. */
    things: { shelves: thingShelves, list: thingList, tile: thingTile, picture: thingPicture, none: thingNone },
    on: function (tab, fn) { (extraLoaders[tab] = extraLoaders[tab] || []).push(fn); },
    /** A whole tab drawn by another file (admin-media.js): its loader, run each time the tab opens. */
    tab: function (tab, fn) { loaders[tab] = fn; },
    /** A list in pages with its search (see pager above), and a route the server pages as its fetch. */
    pager: pager, served: served,
    /** A file as the request's body (a picture): PUT /api/admin/<route> → the JSON answer. */
    upload: function (route, blob, type) {
      return fetch('/api/admin/' + route, { method: 'PUT', credentials: 'same-origin', headers: { accept: 'application/json', 'content-type': type, 'x-hs-tab': TAB, 'x-hs-from': 'panel' }, body: blob }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (res.status === 401) signedOut();
          if (!res.ok) throw Object.assign(new Error(data.error || 'Nie udało się wgrać obrazka. Spróbuj ponownie.'), { status: res.status });
          return data;
        });
      });
    },
  };

  // ── Start: who is this? ──
  api('GET', 'me').then(function (r) {
    me = r;
    var who = $('who');
    if (r.user.avatar) who.appendChild(el('img', { src: r.user.avatar, alt: '', referrerpolicy: 'no-referrer' }));
    who.appendChild(el('span', { text: r.user.name }));
    who.appendChild(el('span', { class: 'pill ' + (r.level === 'owner' ? 'gold' : ''), text: r.level === 'owner' ? 'Właściciel' : 'Administrator' }));
    // The name is also the way out (no extra button: the bar is full on a phone) – the panel must not stay open for a
    // month on a computer that is not one's own.
    var signOut = function () {
      confirmBox('Wylogować się?', 'Panel zamknie się na tym urządzeniu – wrócisz do niego po zalogowaniu przez Discord.', 'Wyloguj').then(function (yes) {
        if (!yes) return;
        fetch('/api/shop/logout', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: '{}' })
          .then(function (res) { if (!res.ok) throw new Error('Nie udało się wylogować. Spróbuj ponownie.'); location.reload(); })
          .catch(oops);
      });
    };
    who.setAttribute('role', 'button');
    who.setAttribute('tabindex', '0');
    who.setAttribute('title', 'Kliknij, aby się wylogować');
    who.style.cursor = 'pointer';
    who.addEventListener('click', signOut);
    who.addEventListener('keydown', function (event) { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); signOut(); } });
    // Hammer AI (/agent) – the owner's own page on Hammer Launcher's site.
    if ($('agent-link') && r.level === 'owner') $('agent-link').hidden = false;
    aiStrips();
    launcherNotes(r.launcher);
    $('gate').hidden = true;
    $('panel').hidden = false;
    var wanted = location.hash.slice(1);
    show(tabExists(wanted) ? wanted : 'pulpit');
    // A link from Hammer AI („Otwórz w panelu” → /admin#kody) into a panel that is already open in this browser tab.
    window.addEventListener('hashchange', function () {
      var tab = location.hash.slice(1);
      if (tabExists(tab) && tab !== view && !$('panel').hidden) show(tab);
    });
    pollUnread();
    setInterval(pollUnread, 60000);
    watchJournal();
    setInterval(function () { if (!document.hidden) watchJournal(); }, 6000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) watchJournal(); });
  }).catch(function (err) {
    $('gate-text').textContent = err.status === 401 ? 'Zaloguj się kontem Discord, które jest właścicielem albo administratorem naszego serwera Discord.' : err.message;
    $('gate-login').hidden = err.status !== 401;
    if (new URLSearchParams(location.search).get('auth') === 'unavailable') $('gate-text').textContent = 'Logowanie przez Discorda nie jest jeszcze uruchomione: ustaw PUBLIC_URL i DISCORD_CLIENT_SECRET w pliku .env.';
  });
})();
