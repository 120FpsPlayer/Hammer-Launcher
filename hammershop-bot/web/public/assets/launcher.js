/* One script for all the launcher's pages (web/pages/, put together by src/web/pages.js). Every part starts only when
   the page has its elements: the header (who is signed in, the menu on small screens), the download buttons (after a
   Discord sign-in), the news, Hammer+ bought by card and „Twoje kody”, „Zaproś znajomego”, the contact form, the
   partners' „Kopiuj IP”, the FPS ranking, the players' gallery, „Status usług” (/status), the player profiles (/profil,
   /profil/polacz), the season's page (/sezon) and the screenshot contest (/konkurs). At the end: the look (scroll reveal, the feature tabs and clips, the three parts of the
   Funkcje page, 3D, the theme deck). */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var all = function (selector) { return Array.prototype.slice.call(document.querySelectorAll(selector)); };
  var el = function (tag, props, children) {
    var node = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === 'class') node.className = props[k];
      else if (k === 'text') node.textContent = props[k];
      else node.setAttribute(k, props[k]);
    });
    (children || []).forEach(function (c) { if (c) node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return node;
  };
  var api = function (path, options) {
    return fetch(path, Object.assign({ credentials: 'same-origin', headers: { accept: 'application/json' } }, options || {})).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        if (!res.ok) throw Object.assign(new Error(body.error || 'Coś poszło nie tak. Spróbuj ponownie.'), { status: res.status });
        return body;
      });
    }, function () {
      throw new Error('Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.'); // the browser's own text is English
    });
  };
  var post = function (path, body) { return api(path, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) }); };
  var toastTimer = null;
  function toast(text, bad) {
    var t = $('toast');
    t.textContent = text;
    t.className = 'toast' + (bad ? ' bad' : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 5000);
  }
  var money = function (amount, currency) {
    try { return new Intl.NumberFormat('pl-PL', { style: 'currency', currency: String(currency || 'eur').toUpperCase() }).format(amount / 100); } catch (e) { return (amount / 100).toFixed(2) + ' ' + currency; }
  };
  var megabytes = function (bytes) { return Math.round(bytes / 1024 / 1024) + ' MB'; };
  var httpsOnly = function (url) { return typeof url === 'string' && /^https:\/\//.test(url) ? url : null; };
  /** Copies a text; `byHand` runs where the browser has no clipboard (an old one, a page that is not https) or refuses. */
  var copyText = function (text, done, byHand) {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, byHand);
    else byHand();
  };
  // A phone or a tablet: the launcher is a Windows program – the installer is of no use there (an iPad calls itself a Mac).
  var ua = navigator.userAgent || '';
  var phone = /Android|iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  /** Polish plural: 1 osoba, 2 osoby, 5 osób. */
  var pl = function (n, one, few, many) { return n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many; };
  var dayWord = function (n) { return n === 1 ? 'dzień' : 'dni'; };

  // Which page this is ('hammer-plus', 'kontakt' …) – the server writes it on <html>; a sign-in started here comes back here.
  var root = document.documentElement;
  var PAGE = root.getAttribute('data-page') || '';
  var params = new URLSearchParams(location.search);
  /** The address without what has been dealt with (?connected=1, ?invited=1 …) – a refresh does not repeat it. */
  function cleanAddress(names) {
    var left = new URLSearchParams(location.search);
    names.forEach(function (n) { left.delete(n); });
    var query = left.toString();
    history.replaceState(null, '', location.pathname + (query ? '?' + query : '') + location.hash);
  }

  /**
   * What rarely changes is asked once in a while, not on every page: somebody clicking through the pages makes a few
   * calls, not a few per page (the server counts calls per address, and a whole school can sit behind one).
   */
  function remembered(key, minutes, load) {
    try {
      var hit = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (hit && Date.now() - hit.at < minutes * 60000) return Promise.resolve(hit.value);
    } catch (e) { /* private mode, a broken entry: just ask */ }
    return load().then(function (value) {
      try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), value: value })); } catch (e) { /* private mode */ }
      return value;
    });
  }

  var session = { user: null };
  var signedKnown = false; // the session has been asked
  var site = { discord: null, authReady: false }; // the Discord invite; is the Discord sign-in set up here
  var plus = { ready: false, plans: [], currency: 'eur', authReady: false };
  var chosen = null;
  var release; // the current installer: undefined until the feed answers, null when there is none yet
  var premiere = null; // „Premiera”: { locked, label } – while locked, the button waits for the premiere day

  // ── The download buttons ──
  // Downloading from the website needs a Discord sign-in (where the site has it set up) – the buttons say so; the
  // server sends a signed-out click through Discord and back to the start page with ?download=1, and that page starts
  // the download. #download is the start page's own button; [data-download] are the ones on the other pages.
  var mainDownload = $('download');
  var downloads = (mainDownload ? [mainDownload] : []).concat(all('[data-download]'));
  var feedFailed = false; // the feed did not answer: nobody knows which version there is – downloading still works
  var showVerify = null; // „Sprawdź plik sam” (set where the block is): asks for the checksum once a release is known
  var onPhone = function () { return phone && Boolean(release || feedFailed); };
  function showRelease() {
    if (release === undefined && !feedFailed) return;
    var meta = $('download-meta');
    if (meta) meta.hidden = false;
    // „Premiera” locked and not signed in: the team's way to the real installer (owner, admins) – after the Discord
    // sign-in the download starts by itself; a player who signs in is told when, as before
    if ($('team-sign')) $('team-sign').hidden = !(release && premiere && premiere.locked && signedKnown && !session.user && site.authReady && !onPhone());
    if (onPhone()) {
      // A phone: the button hands the link over to the computer instead of fetching a Windows installer.
      downloads.forEach(function (b) { b.removeAttribute('aria-disabled'); b.textContent = navigator.share ? 'Wyślij link na komputer' : 'Skopiuj link na komputer'; });
      if (meta) meta.textContent = 'Hammer Launcher działa na komputerach z Windows 10 i 11. Otwórz ' + location.host + ' na komputerze, żeby go pobrać.';
      if (!release) return;
    } else if (feedFailed) {
      // One call that failed (a weak connection, a busy server) must not switch downloading off: the link works, and
      // the server decides at the click – the sign-in, the file, or „not yet”.
      downloads.forEach(function (b) { b.removeAttribute('aria-disabled'); b.textContent = 'Pobierz na Windows'; });
      if (meta) meta.textContent = 'Nie udało się sprawdzić najnowszej wersji – kliknij, aby pobrać launcher.';
      return;
    } else if (!release) {
      downloads.forEach(function (b) { b.textContent = 'Już wkrótce'; b.setAttribute('aria-disabled', 'true'); });
      if (meta) meta.textContent = 'Launcher jest w przygotowaniu – pojawi się tutaj. Zajrzyj na naszego Discorda, damy znać.';
      return;
    } else if (premiere && premiere.locked && session.premiereTeam) {
      // The team (owner, admins – signed in) tests the real installer before the premiere; everybody else sees the hour.
      downloads.forEach(function (b) { b.removeAttribute('aria-disabled'); b.textContent = 'Pobierz – dla zespołu'; });
      if (meta) meta.textContent = 'Wersja ' + release.version + ' · ' + megabytes(release.size) + ' · przed premierą tylko dla zespołu – gracze pobiorą ' + (premiere.when || 'w dniu premiery') + '.';
    } else if (premiere && premiere.locked) {
      // The installer is ready, the premiere is not: the button says when (the team still downloads through it).
      var at = premiere.time ? ' o ' + premiere.time : '';
      var soon = premiere.when && /^dziś/.test(premiere.when) ? 'Dziś' + at : premiere.label ? 'Do pobrania od ' + premiere.label.replace(/ \d{4}$/, '') + (premiere.time ? ', ' + premiere.time : '') : 'Już wkrótce';
      downloads.forEach(function (b) { b.removeAttribute('aria-disabled'); b.textContent = premiere.today ? 'Już dziś – za chwilę!' : soon; });
      // No line under the button until the premiere: the button itself says when.
      if (meta) { meta.textContent = ''; meta.hidden = true; }
    } else {
      var label = signedKnown && !session.user && site.authReady ? 'Zaloguj przez Discord i pobierz' : 'Pobierz na Windows';
      downloads.forEach(function (b) { b.removeAttribute('aria-disabled'); b.textContent = label; });
      if (meta) meta.textContent = 'Wersja ' + release.version + ' · ' + megabytes(release.size) + ' · ' + new Date(release.date).toLocaleDateString('pl-PL');
    }
    // The version in the hero's badge and in the facts strip – both stay hidden while there is no release.
    if ($('hero-version')) { $('hero-version').textContent = 'wersja ' + release.version; $('hero-version').hidden = false; }
    if ($('fact-version')) { $('fact-version-v').textContent = release.version; $('fact-version').hidden = false; }
    if ($('go-news')) $('go-news').textContent = 'Wersja ' + release.version + ' – zobacz, co nowego.';
  }
  var downloadsNow = function () { return Boolean(release && (!(premiere && premiere.locked) || session.premiereTeam) && signedKnown && (session.user || !site.authReady)); };
  /** A phone: the address goes to the share sheet (or the clipboard), so it can be opened on the computer. */
  function sendToComputer() {
    var url = location.origin + '/';
    var byHand = function () { toast('Otwórz ' + location.host + ' na komputerze z Windows, żeby pobrać launcher.'); };
    if (navigator.share) {
      navigator.share({ title: 'Hammer Launcher', text: 'Hammer Launcher – pobierz na komputerze z Windows', url: url }).catch(function () { /* closed without sharing */ });
      return;
    }
    copyText(url, function () { toast('Link skopiowany – wyślij go sobie i otwórz na komputerze z Windows.'); }, byHand);
  }
  // Signed in (or no sign-in on this site): the click downloads right away – the page says it started.
  downloads.forEach(function (b) {
    b.addEventListener('click', function (event) {
      if (phone) {
        event.preventDefault();
        sendToComputer();
        return;
      }
      if (!downloadsNow()) return;
      if (b === mainDownload) $('download-started').hidden = false;
      else toast('Pobieranie się zaczęło… Nic się nie dzieje? Kliknij jeszcze raz.');
    });
  });
  /** Back from the Discord sign-in the download button asked for (the start page): the download starts by itself. */
  var downloadHandled = false;
  function downloadAfterSignIn() {
    if (!mainDownload || downloadHandled || params.get('download') !== '1' || release === undefined || !signedKnown) return;
    downloadHandled = true;
    var clean = function () { cleanAddress(['download', 'connected', 'joined', 'auth']); };
    // 'skipped': Discord's sign-in is not answering – the server lets this browser download without it for ten minutes.
    var skipped = params.get('auth') === 'skipped';
    if (params.get('auth') && !skipped) {
      if (params.get('auth') === 'cancelled') toast('Logowanie anulowane – launcher pobierzesz ze strony po zalogowaniu przez Discord.', true);
      return clean();
    }
    if (!release || (!skipped && !session.user && site.authReady)) return clean();
    if (phone) {
      toast((skipped ? '' : 'Zalogowano. ') + 'Launcher pobierzesz na komputerze z Windows – otwórz tam ' + location.host + '.');
      return clean();
    }
    if (skipped) toast('Discord ma teraz kłopot z logowaniem – pobieranie rusza bez niego.');
    $('download-started').hidden = false;
    clean();
    location.href = '/download';
  }

  // ── „Oficjalny start” (the start page): the server draws it; a page left open moves on by itself – „jutro” the next
  // day, „Startujemy dziś!” on the day (from its hour, when one is set), gone the day after. Polish time, the server's clock. ──
  (function () {
    var strip = $('launch');
    if (!strip) return;
    var date = strip.getAttribute('data-date');
    var time = strip.getAttribute('data-time') || '';
    var skew = (Number(strip.getAttribute('data-now')) || Date.now()) - Date.now();
    function polishNow() {
      var p = {};
      new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(new Date(Date.now() + skew)).forEach(function (x) { p[x.type] = x.value; });
      return { day: p.year + '-' + p.month + '-' + p.day, time: p.hour + ':' + p.minute };
    }
    var timer = setInterval(function () {
      var now = polishNow();
      var days = Math.round((Date.parse(date + 'T00:00Z') - Date.parse(now.day + 'T00:00Z')) / 86400000);
      if (days < 0) { strip.hidden = true; clearInterval(timer); return; }
      if (days === 0 && (!time || now.time >= time)) {
        if (strip.className === 'launch today') return;
        strip.className = 'launch today';
        strip.textContent = '';
        strip.appendChild(el('span', { class: 'launch-ico', 'aria-hidden': 'true', text: '🚀' }));
        strip.appendChild(el('span', { class: 'launch-text' }, [el('b', { text: 'Startujemy dziś!' })]));
        return;
      }
      var hour = time ? ' o ' + time : '';
      var when = strip.querySelector('.launch-when');
      if (when) when.textContent = days === 0 ? 'dziś' + hour : days === 1 ? 'jutro' + hour : 'za ' + days + ' dni';
    }, 60000);
  })();

  // ── „Sezon” (/sezon – drawn by the server, src/web/seasonpage.js): the season's own colours, the countdown by the server's clock (at its
  // end the page is asked for anew: the season has started), how much is left, and the signed-in player's level. ──
  function seasonPage() {
    all('.ss-page').forEach(function (page) {
      ['c1', 'c2'].forEach(function (k) {
        var c = page.getAttribute('data-' + k);
        if (/^#[0-9a-f]{6}$/i.test(c || '')) page.style.setProperty('--' + k, c);
      });
    });
    var clock = $('season-clock');
    var left = $('season-left');
    var timed = clock || left;
    if (timed) {
      var to = Number(timed.getAttribute('data-to'));
      var skew = (Number(timed.getAttribute('data-now')) || Date.now()) - Date.now();
      var over = false;
      var two = function (n) { return (n < 10 ? '0' : '') + n; };
      var put = function (key, value, word) {
        var number = clock.querySelector('[data-u="' + key + '"]');
        if (number.textContent !== value) number.textContent = value;
        if (word) clock.querySelector('[data-w="' + key + '"]').textContent = word;
      };
      var tick = function () {
        var ms = to - (Date.now() + skew);
        if (ms <= 0) {
          // once, and not everybody in the same second
          if (!over) { over = true; setTimeout(function () { location.reload(); }, 1500 + Math.random() * 4000); }
          ms = 0;
        }
        var s = Math.floor(ms / 1000);
        if (clock) {
          var d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24;
          put('d', String(d), dayWord(d));
          put('h', two(h), pl(h, 'godzina', 'godziny', 'godzin'));
          put('m', two(Math.floor(s / 60) % 60));
          put('s', two(s % 60));
        } else if (s > 0) {
          var days = Math.ceil(ms / 86400000), hours = Math.max(1, Math.ceil(ms / 3600000));
          left.textContent = ms >= 86400000 ? (days === 1 ? 'został 1 dzień' : 'zostało ' + days + ' dni') : hours === 1 ? 'została ostatnia godzina' : pl(hours, 'została', 'zostały', 'zostało') + ' ' + hours + ' ' + pl(hours, 'godzina', 'godziny', 'godzin');
        }
      };
      tick();
      setInterval(tick, clock ? 1000 : 60000);
    }
  }
  seasonPage();
  function seasonLevel() {
    var box = $('season-me');
    if (!box || !session.user) return;
    api('/api/season/me').then(function (d) {
      if (!d.season) return;
      box.textContent = '';
      if (!d.linked) {
        box.appendChild(el('span', {}, ['Chcesz widzieć tu swój poziom? Połącz konto Minecraft: w launcherze Ustawienia → Konta Microsoft → „Zobacz swój profil”.']));
      } else {
        d.players.slice(0, 3).forEach(function (p) {
          box.appendChild(el('div', { class: 'ss-me-row' }, [
            el('b', { text: String(p.level), title: 'Poziom sezonu' }),
            el('span', { class: 'who-nick', text: p.name }),
            el('span', { text: p.level >= 30 ? 'Wszystkie poziomy wbite – gratulacje!' : 'Twój poziom: ' + p.level + ' z 30' + (p.plus ? ' · złota ścieżka' : '') }),
          ]));
        });
        var best = d.players[0] ? d.players[0].level : 0;
        all('.ss-level').forEach(function (li) { li.classList.toggle('got', Number(li.getAttribute('data-level')) <= best); });
      }
      box.hidden = false;
    }).catch(function () { /* the page is whole without it */ });
  }

  // ── Aktualności: the current version and what the admin panel published ──
  function showNews(feed) {
    var box = $('news');
    if (!box) return;
    var card = $('release-card');
    if (feed.release) {
      $('release-title').textContent = 'Hammer Launcher ' + feed.release.version;
      $('release-date').textContent = new Date(feed.release.date).toLocaleDateString('pl-PL') + ' · ' + megabytes(feed.release.size);
      $('release-notes').textContent = feed.release.notes || '';
      $('release-notes').hidden = !feed.release.notes;
    }
    card.hidden = !feed.release;
    box.textContent = '';
    (feed.news || []).forEach(function (n) {
      var link = httpsOnly(n.url);
      var image = httpsOnly(n.image);
      box.appendChild(el('article', { class: 'card' + (n.pinned ? ' pinned' : '') }, [
        image ? el('img', { src: image, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : null,
        el('div', { class: 'row' }, [n.tag ? el('span', { class: 'pill', text: n.tag }) : null, n.pinned ? el('span', { class: 'pill gold', text: 'Przypięte' }) : null, el('span', { class: 'when right', text: n.date || '' })]),
        el('h2', { text: n.title }),
        n.body ? el('p', { text: n.body }) : null,
        link ? el('a', { href: link, target: '_blank', rel: 'noopener noreferrer', text: 'Czytaj więcej →' }) : null,
      ]));
    });
    box.hidden = !box.children.length;
    $('news-empty').hidden = box.children.length > 0; // nothing published yet: the page says so instead of standing empty
  }

  // ── Hammer+ ──
  var signInHere = '/api/shop/auth/start?next=' + encodeURIComponent(PAGE);
  function showPlans() {
    var box = $('plans');
    box.textContent = '';
    if (!plus.ready) {
      box.appendChild(el('p', { class: 'notice', text: 'Hammer+ nie jest jeszcze w sprzedaży na stronie. Kod możesz dostać od naszego zespołu na Discordzie.' }));
      return;
    }
    plus.plans.forEach(function (plan) {
      // Buying needs a Discord sign-in (the code comes by DM, the 💎 Hammer+ role on the server) – the button says so.
      var buy = el('button', { class: 'btn gold', type: 'button', text: session.user ? 'Kup' : 'Zaloguj i kup', title: session.user ? '' : 'Najpierw zalogujesz się przez Discord' });
      buy.addEventListener('click', function () { choose(plan); });
      box.appendChild(el('div', { class: 'plan' }, [
        el('div', {}, [el('b', { text: plan.name }), el('div', { class: 'sub', text: plan.days ? plan.days + ' ' + dayWord(plan.days) + ' od zakupu' : 'Bez limitu czasu' })]),
        el('span', { class: 'price', text: money(plan.price, plus.currency) }),
        buy,
      ]));
    });
  }
  function choose(plan) {
    if (!session.user) {
      try { sessionStorage.setItem('hs_plan', plan.id); } catch (e) { /* private mode */ }
      location.href = signInHere;
      return;
    }
    chosen = plan;
    $('nick-plan').textContent = plan.name + ' – ' + money(plan.price, plus.currency);
    $('nick-error').hidden = true;
    if ($('consent')) { $('consent').checked = false; $('consent').parentNode.classList.remove('missing'); } // asked again for every purchase
    payReady();
    $('nick-dialog').showModal();
    $('nick').focus();
    // A code from a creator's link (?kod=…) or typed before: the price for this plan is worked out again.
    var code = promoInput() ? promoInput().value.trim() : '';
    promoClear();
    if (code) applyPromo(code);
  }
  // ── „Kod promocyjny” in the Hammer+ window: the server says what is left to pay; checkout charges the same ──
  var promo = null; // { code, label, price, discount, total, creator, note } – the code that works for the chosen plan
  var promoInput = function () { return $('promo'); };
  function promoMessage(text, ok) {
    var msg = $('promo-msg');
    if (!msg) return;
    msg.textContent = text || '';
    msg.className = 'promo-msg' + (ok ? ' ok' : '');
    msg.hidden = !text;
  }
  function promoClear() {
    promo = null;
    if (!$('promo-sum')) return;
    $('promo-sum').hidden = true;
    promoInput().parentNode.classList.remove('applied');
    $('promo-apply').textContent = 'Użyj';
    promoMessage('');
  }
  function applyPromo(code) {
    if (!chosen) return;
    var button = $('promo-apply');
    button.disabled = true;
    post('/api/shop/plus/promo', { code: code, plan: chosen.id })
      .then(function (r) {
        promo = r;
        promoInput().value = r.code;
        promoInput().parentNode.classList.add('applied');
        button.textContent = 'Usuń';
        $('promo-was').textContent = money(r.price, plus.currency);
        $('promo-what').textContent = 'Kod ' + r.code + (/%$/.test(r.label || '') ? ' (' + r.label + ')' : '');
        $('promo-off').textContent = '−' + money(r.discount, plus.currency);
        $('promo-total').textContent = money(r.total, plus.currency);
        $('promo-sum').hidden = false;
        promoMessage(r.note || (r.creator ? 'Kod twórcy ' + r.creator + ' – dzięki, że go wspierasz!' : 'Kod działa – rabat jest już w cenie.'), true);
      })
      .catch(function (err) {
        promo = null;
        $('promo-sum').hidden = true;
        promoInput().parentNode.classList.remove('applied');
        button.textContent = 'Użyj';
        promoMessage(err.message);
      })
      .then(function () { button.disabled = false; });
  }
  function promoForm() {
    var input = promoInput();
    if (!input) return;
    // ?kod=TWÓRCA in the address (a creator's link): kept until the purchase, also through the Discord sign-in.
    var fromLink = (params.get('kod') || params.get('code') || '').trim().toUpperCase().slice(0, 24);
    try {
      if (fromLink) sessionStorage.setItem('hs_promo', fromLink);
      input.value = fromLink || sessionStorage.getItem('hs_promo') || '';
    } catch (e) { input.value = fromLink; }
    $('promo-apply').addEventListener('click', function () {
      if (promo) {
        promoClear();
        input.value = '';
        try { sessionStorage.removeItem('hs_promo'); } catch (e) { /* private mode */ }
        input.focus();
        return;
      }
      var code = input.value.trim();
      if (!code) { promoMessage('Wpisz kod promocyjny.'); input.focus(); return; }
      applyPromo(code);
    });
    input.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter') return;
      event.preventDefault(); // Enter here checks the code – it does not go to the payment yet
      if (!promo) $('promo-apply').click();
    });
    input.addEventListener('input', function () {
      try { sessionStorage.setItem('hs_promo', input.value.trim().toUpperCase()); } catch (e) { /* private mode */ }
      if (promo && input.value.trim().toUpperCase() !== promo.code) promoClear();
    });
  }
  /**
   * The pay button as it starts: a page that comes back from Stripe with „Wstecz” must not keep „Sprawdzam nick…”.
   * It waits for the box „Chcę dostać zakup od razu…” – never ticked in advance (the server checks it too).
   */
  function payReady() {
    var pay = $('nick-pay');
    if (!pay) return;
    var box = $('consent');
    pay.disabled = !(box && box.checked);
    pay.textContent = 'Przejdź do płatności';
  }
  window.addEventListener('pageshow', function (event) { if (event.persisted) payReady(); });
  function plusForm() {
    promoForm();
    $('nick-cancel').addEventListener('click', function () { $('nick-dialog').close(); });
    var box = $('consent');
    if (box) box.addEventListener('change', function () {
      box.parentNode.classList.remove('missing');
      if ($('nick-pay').textContent === 'Przejdź do płatności') $('nick-pay').disabled = !box.checked;
    });
    $('nick-form').addEventListener('submit', function (event) {
      event.preventDefault();
      if (!chosen) return;
      var pay = $('nick-pay');
      var error = $('nick-error');
      var agreed = $('consent');
      if (agreed && !agreed.checked) {
        agreed.parentNode.classList.add('missing');
        agreed.focus();
        return;
      }
      pay.disabled = true;
      pay.textContent = 'Sprawdzam nick…';
      error.hidden = true;
      var requestId = (window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
      // A code typed but not checked yet goes along too: the server checks it and says plainly if it does not work.
      var code = promo ? promo.code : (promoInput() ? promoInput().value.trim() : '');
      post('/api/shop/checkout', { kind: 'plus', plan: chosen.id, nick: $('nick').value.trim(), requestId: requestId, promo: code || undefined, consent: true })
        .then(function (r) { location.href = r.url; })
        .catch(function (err) {
          error.textContent = err.message;
          error.hidden = false;
          payReady();
        });
    });
  }

  // ── Partnerzy: a long description folded to six lines, „Pokaż cały opis” opens it (without the script it is all there) ──
  all('.partner-desc.long').forEach(function (desc) {
    var more = desc.nextElementSibling;
    if (!more || !more.classList.contains('partner-more')) return;
    desc.classList.add('clamped');
    if (desc.scrollHeight <= desc.clientHeight + 2) { desc.classList.remove('clamped'); return; } // fits in six lines after all
    more.hidden = false;
    more.addEventListener('click', function () {
      var open = desc.classList.toggle('clamped') === false;
      more.textContent = open ? 'Zwiń opis' : 'Pokaż cały opis';
      more.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  });

  // ── Partnerzy: „Kopiuj IP” next to a partner's Minecraft address ──
  all('[data-copy]').forEach(function (button) {
    var label = button.textContent;
    var timer = null;
    button.addEventListener('click', function () {
      var value = button.getAttribute('data-copy');
      var done = function () {
        button.textContent = 'Skopiowano!';
        button.classList.add('copied');
        toast('Adres ' + value + ' skopiowany – wklej go w Minecrafcie: Tryb wieloosobowy → Dodaj serwer.');
        clearTimeout(timer);
        timer = setTimeout(function () { button.textContent = label; button.classList.remove('copied'); }, 2500);
      };
      var byHand = function () {
        // No clipboard (an old browser, a page that is not https): the address gets selected – Ctrl+C does the rest.
        var code = button.parentNode.querySelector('code');
        if (code && window.getSelection) { var range = document.createRange(); range.selectNodeContents(code); var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range); }
        toast('Zaznaczyliśmy adres – skopiuj go (Ctrl+C).', true);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(value).then(done, byHand);
      else byHand();
    });
  });

  function codeCard(order, fresh) {
    var p = order.plus || {};
    var until = p.until === 0 ? 'na zawsze' : p.until ? 'do ' + new Date(p.until).toLocaleDateString('pl-PL') : '';
    var copy = el('button', { class: 'btn small', type: 'button', text: 'Kopiuj kod' });
    copy.addEventListener('click', function () {
      copyText(p.code, function () { toast('Kod skopiowany. Wklej go w launcherze: Sklep → „Hammer+ i młotki” → „Mam kod”.'); }, function () { toast('Zaznacz kod i skopiuj go ręcznie (Ctrl+C).', true); });
    });
    return el('div', { class: 'code-card' }, [
      el('div', { class: 'row' }, [el('b', { text: (fresh ? 'Gotowe! ' : '') + 'Konto ' + (p.nick || '') }), until ? el('span', { class: 'pill gold', text: until }) : null, p.code ? copy : null]),
      p.code ? el('code', { class: 'code', text: p.code }) : el('p', { class: 'muted small', text: order.delivery || 'Kod wystawi nasz zespół – napisz do nas na Discordzie.' }),
      fresh ? el('p', { class: 'small soft', text: 'Otwórz Hammer Launcher → Sklep → „Hammer+ i młotki” → „Mam kod” i wklej kod. Wysłaliśmy go też w wiadomości prywatnej na Discordzie.' }) : null,
      p.member === true && fresh ? el('p', { class: 'small soft', text: 'Na naszym Discordzie masz już rangę 💎 Hammer+.' }) : null,
      p.invite ? el('div', { class: 'row' }, [el('span', { class: 'small soft grow', text: 'Dołącz do naszego Discorda – po wejściu od razu dostaniesz rangę 💎 Hammer+.' }), el('a', { class: 'btn small', href: p.invite, target: '_blank', rel: 'noopener', text: 'Dołącz do Discorda' })]) : null,
    ]);
  }
  /**
   * „Twoje kody”: only the codes that still run – the one that runs the longest first (forever, then the latest end
   * date), because that is the one worth typing in. A code whose time is over opens nothing in the launcher – the
   * server marks such an order (expired) and it is not listed at all, so buying short plans does not make the page
   * longer and longer. More than a few: the rest waits behind „Pokaż wszystkie”.
   */
  var CODES_SHOWN = 3;
  function showCodes(freshId) {
    if (!session.user || !$('my-codes')) return Promise.resolve();
    return api('/api/shop/orders').then(function (r) {
      var mine = (r.orders || []).filter(function (o) { return o.kind === 'plus' && o.status === 'paid'; });
      var running = mine.filter(function (o) {
        var p = o.plus || {};
        return o.id !== freshId && !p.expired && !(p.until && p.until <= Date.now());
      });
      var ends = function (o) { var until = (o.plus || {}).until; return until === 0 ? Infinity : until || 0; }; // 0 = forever
      running.sort(function (a, b) { return ends(a) === ends(b) ? 0 : ends(b) > ends(a) ? 1 : -1; }); // equal ends keep the server's order: newest first
      var list = $('my-codes-list');
      var more = $('my-codes-more');
      list.textContent = '';
      running.forEach(function (o, i) {
        var card = codeCard(o, false);
        card.hidden = i >= CODES_SHOWN;
        list.appendChild(card);
      });
      var folded = running.length > CODES_SHOWN;
      more.hidden = !folded;
      more.textContent = 'Pokaż wszystkie (' + running.length + ')';
      more.setAttribute('aria-expanded', 'false');
      $('my-codes').hidden = !running.length;
      var fresh = mine.filter(function (o) { return o.id === freshId; })[0];
      if (fresh) {
        var box = $('plus-result');
        box.textContent = '';
        box.appendChild(codeCard(fresh, true));
        box.hidden = false;
        thanksPaid(fresh);
      }
      return fresh || null;
    }).catch(function () { return null; /* the list is a convenience */ });
  }
  function codesFold() {
    var more = $('my-codes-more');
    more.addEventListener('click', function () {
      var open = more.getAttribute('aria-expanded') !== 'true';
      var cards = Array.prototype.slice.call($('my-codes-list').children);
      cards.forEach(function (card, i) { card.hidden = !open && i >= CODES_SHOWN; });
      more.setAttribute('aria-expanded', String(open));
      more.textContent = open ? 'Pokaż mniej' : 'Pokaż wszystkie (' + cards.length + ')';
    });
  }

  // ── „Dziękujemy za zakup!”: the screen Stripe sends the buyer back to – paid (the code, big, with a copy button),
  // still being processed, cancelled or failed. One <dialog> (Esc, the ×, a click beside it close it); the moving
  // parts are CSS only and stand still with prefers-reduced-motion.
  var thanksBox = $('thanks');
  var svgIcon = function (name) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    var use = document.createElementNS(ns, 'use');
    svg.setAttribute('class', 'ico');
    svg.setAttribute('aria-hidden', 'true');
    use.setAttribute('href', '#i-' + name);
    svg.appendChild(use);
    return svg;
  };
  /** The round mark on top: a tick, a clock, or a cross (drawn in CSS). */
  var thanksBadge = function (name) { return el('div', { class: 'thanks-badge' + (name ? '' : ' x'), 'aria-hidden': 'true' }, [name ? svgIcon(name) : null]); };
  function thanksShow(kind, children) {
    if (!thanksBox) return;
    thanksBox.className = 'thanks ' + kind;
    var body = $('thanks-body');
    body.textContent = '';
    children.forEach(function (c) { if (c) body.appendChild(c); });
    body.scrollTop = 0;
    if (!thanksBox.open) thanksBox.showModal();
    var first = body.querySelector('[data-focus]');
    if (first) first.focus();
  }
  function thanksClose() { if (thanksBox && thanksBox.open) thanksBox.close(); }
  /** Closes the screen and takes the visitor to a part of the page. */
  function thanksGo(id) {
    thanksClose();
    var target = $(id);
    if (target) target.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  }
  var thanksActions = function (buttons) { return el('div', { class: 'thanks-actions' }, buttons); };
  var thanksButton = function (cls, label, onClick, focus) {
    var b = el('button', { class: 'btn ' + cls, type: 'button', text: label });
    if (focus) b.setAttribute('data-focus', '');
    b.addEventListener('click', onClick);
    return b;
  };
  if (thanksBox) {
    $('thanks-close').addEventListener('click', thanksClose);
    // A click on the dim background (the dialog's own box, outside its content) closes it too.
    thanksBox.addEventListener('click', function (event) {
      if (event.target !== thanksBox) return;
      var r = thanksBox.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) thanksClose();
    });
  }

  function thanksWaiting() {
    thanksShow('waiting', [
      el('div', { class: 'thanks-spin', 'aria-hidden': 'true' }),
      el('h2', { id: 'thanks-h', text: 'Płatność się przetwarza…' }),
      el('p', { id: 'thanks-lead', class: 'soft', text: 'Stripe potwierdza Twoją płatność – zwykle trwa to kilka sekund. Nie zamykaj tej strony, kod pokaże się tutaj.' }),
    ]);
  }
  function thanksPending(retry) {
    thanksShow('pending', [
      thanksBadge('history'),
      el('h2', { id: 'thanks-h', text: 'Płatność jeszcze się przetwarza' }),
      el('p', { id: 'thanks-lead', class: 'soft', text: 'Stripe nie potwierdził jej od razu – czasem trwa to kilka minut. Gdy tylko przejdzie, kod pokaże się na tej stronie w „Twoje kody” i przyjdzie w wiadomości prywatnej na Discordzie.' }),
      thanksActions([thanksButton('primary', 'Sprawdź ponownie', retry, true), thanksButton('ghost', 'Zamknij', thanksClose)]),
    ]);
  }
  function thanksCancelled() {
    thanksShow('cancelled', [
      thanksBadge(null),
      el('h2', { id: 'thanks-h', text: 'Płatność anulowana' }),
      el('p', { id: 'thanks-lead', class: 'soft', text: 'Nic nie zostało pobrane. Plan możesz wybrać ponownie w każdej chwili.' }),
      thanksActions([thanksButton('gold', 'Wybierz plan', function () { thanksGo('plans'); }, true), thanksButton('ghost', 'Zamknij', thanksClose)]),
    ]);
  }
  function thanksFailed(message) {
    thanksShow('failed', [
      thanksBadge(null),
      el('h2', { id: 'thanks-h', text: message ? 'Nie udało się sprawdzić płatności' : 'Płatność nie przeszła' }),
      el('p', { id: 'thanks-lead', class: 'soft', text: message ? message + ' Jeśli zapłaciłeś, kod pojawi się w „Twoje kody” i w wiadomości prywatnej na Discordzie.' : 'Nic nie zostało pobrane. Spróbuj jeszcze raz – inną kartą albo przez Apple Pay lub Google Pay.' }),
      el('p', { class: 'muted small', text: 'Pieniądze zeszły z konta, a kodu nie ma? Otwórz ticket „Hammer+ i płatności” na naszym Discordzie.' }),
      thanksActions([thanksButton('gold', 'Wybierz plan', function () { thanksGo('plans'); }, true), thanksButton('ghost', 'Zamknij', thanksClose)]),
    ]);
  }
  /** Paid, but the order could not be read back just now – the code is on its way to „Twoje kody” and Discord. */
  function thanksPaidLater() {
    thanksShow('paid', [
      thanksBadge('check'),
      el('h2', { id: 'thanks-h', text: 'Dziękujemy za zakup!' }),
      el('p', { id: 'thanks-lead', class: 'soft', text: 'Płatność przeszła. Twój kod przyszedł w wiadomości prywatnej na Discordzie – odśwież stronę, a pokaże się też tutaj, w „Twoje kody”.' }),
      thanksActions([thanksButton('primary', 'Odśwież stronę', function () { location.reload(); }, true), thanksButton('ghost', 'Zamknij', thanksClose)]),
    ]);
  }

  /** Where else the code went: Discord DMs, the e-mail from the payment (masked) – a sentence (the address kept on one line), or []. */
  function thanksWhere(order) {
    var r = order.receipt || {};
    var dm = r.dm === true;
    var address = r.email ? el('span', { class: 'nowrap', text: r.email }) : null;
    if (address && r.state === 'sent') return ['Kod wysłaliśmy też ' + (dm ? 'w wiadomości prywatnej na Discordzie i ' : '') + 'na e\u2011mail ', address, '.'];
    if (address && r.state === 'sending') return [dm ? 'Kod wysłaliśmy też w wiadomości prywatnej na Discordzie, a e\u2011mail z kodem jest w drodze na ' : 'E\u2011mail z kodem jest już w drodze na ', address, '.'];
    if (dm) return ['Kod wysłaliśmy też w wiadomości prywatnej na Discordzie.'];
    if (r.dm === false) return ['Nie mogliśmy napisać do Ciebie na Discordzie (zamknięte wiadomości prywatne) – kod jest zawsze tutaj, w „Twoje kody”.'];
    return [];
  }

  function thanksPaid(order) {
    var p = order.plus || {};
    var until = p.until === 0 ? 'na zawsze' : p.until ? 'do ' + new Date(p.until).toLocaleDateString('pl-PL') : '—';
    var fact = function (k, v) { return el('div', {}, [el('dt', { text: k }), el('dd', { text: v })]); };
    var status = el('p', { class: 'thanks-status small', role: 'status' });
    var code = p.code ? el('code', { class: 'thanks-code', id: 'thanks-code', text: p.code }) : null;
    var copy = null;
    if (code) {
      copy = el('button', { class: 'btn primary big thanks-copy', type: 'button', 'data-focus': '' });
      var label = function (done) {
        copy.textContent = '';
        if (done) copy.appendChild(svgIcon('check'));
        copy.appendChild(document.createTextNode(done ? 'Skopiowano!' : 'Kopiuj kod'));
        copy.classList.toggle('copied', done);
      };
      var timer = null;
      var copied = function () {
        label(true);
        status.textContent = 'Kod skopiowany – wklej go w launcherze.';
        clearTimeout(timer);
        timer = setTimeout(function () { label(false); }, 2500);
      };
      // No clipboard (an old browser, a page that is not https): the code gets selected – Ctrl+C does the rest.
      var byHand = function () {
        var range = document.createRange();
        range.selectNodeContents(code);
        var selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        if (ok) copied();
        else status.textContent = 'Kod jest zaznaczony – skopiuj go skrótem Ctrl+C (na telefonie: przytrzymaj i wybierz Kopiuj).';
      };
      copy.addEventListener('click', function () {
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(p.code).then(copied, byHand);
        else byHand();
      });
      label(false);
    }
    var where = thanksWhere(order);
    var mine = thanksButton('', 'Moje kody', function () { thanksGo('plus-result'); }, !code);
    var download = release ? el('a', { class: 'btn ghost', href: '/download', title: 'Nie masz jeszcze Hammer Launchera? Pobierz go za darmo.' }, [svgIcon('download'), 'Pobierz launcher']) : null;
    if (download) download.addEventListener('click', function () { status.textContent = 'Pobieranie się zaczęło… Nic się nie dzieje? Kliknij jeszcze raz.'; });
    thanksShow('paid', [
      thanksBadge('check'),
      el('h2', { id: 'thanks-h', text: 'Dziękujemy za zakup!' }),
      el('p', { id: 'thanks-lead', class: 'soft', text: code ? 'Hammer+ jest Twój. Oto kod do Hammer Launchera:' : 'Płatność przeszła. ' + (order.delivery || 'Kod wystawi nasz zespół – napisz do nas na Discordzie.') }),
      el('dl', { class: 'thanks-facts' }, [fact('Plan', p.plan || 'Hammer+'), fact('Konto Minecraft', p.nick || '—'), fact('Ważny', until)]),
      code ? el('div', { class: 'thanks-codebox' }, [code, copy]) : null,
      status,
      code ? el('ol', { class: 'thanks-steps' }, [
        el('li', {}, [el('span', {}, ['Otwórz ', el('b', { text: 'Hammer Launcher' }), ' → ', el('b', { text: 'Sklep' }), ' → ', el('b', { text: '„Hammer+ i młotki”' })])]),
        el('li', {}, [el('span', {}, ['Wklej kod w polu ', el('b', { text: '„Mam kod”' })])]),
        el('li', {}, [el('span', {}, ['Kliknij ', el('b', { text: '„Użyj kodu”' }), ' – gotowe!'])]),
      ]) : null,
      el('p', { class: 'thanks-note small' }, [code ? 'Kod działa tylko na koncie ' + (p.nick || '') + '. ' : ''].concat(where, [
        p.invite ? el('a', { href: p.invite, target: '_blank', rel: 'noopener', text: ' Dołącz do naszego Discorda – dostaniesz rangę 💎 Hammer+.' }) : null,
      ])),
      thanksActions([mine, download]),
    ]);
  }

  /**
   * Back from Stripe: is it paid? (Stripe can take a moment – asked a few times.) → true while a payment is being
   * checked: „Twoje kody” then comes with the answer, so the fresh code is never listed twice.
   */
  function afterPayment() {
    var sessionId = params.get('payment') === 'return' ? params.get('session_id') : null;
    // A payment the bank had not confirmed yet is remembered for this tab: a refresh („odśwież stronę za chwilę”) asks again.
    var waiting = {
      get: function () { try { return sessionStorage.getItem('hs_pay'); } catch (e) { return null; } },
      set: function (id) { try { if (id) sessionStorage.setItem('hs_pay', id); else sessionStorage.removeItem('hs_pay'); } catch (e) { /* private mode */ } },
    };
    if (params.get('payment') === 'cancelled') {
      thanksCancelled();
      waiting.set(null);
      cleanAddress(['payment']);
    }
    if (!sessionId) sessionId = waiting.get();
    if (!sessionId) return false;
    waiting.set(sessionId);
    var box = $('plus-result');
    box.textContent = '';
    box.appendChild(el('p', { class: 'notice', text: 'Sprawdzam płatność…' }));
    box.hidden = false;
    thanksWaiting();
    var tries = 0;
    var check = function () {
      post('/api/shop/verify', { sessionId: sessionId }).then(function (r) {
        if (r.paid) { waiting.set(null); return showCodes(r.order).then(function (fresh) { if (!fresh) thanksPaidLater(); }); }
        if (r.status === 'pending' && ++tries < 8) return setTimeout(check, 2000);
        box.textContent = '';
        if (r.status !== 'pending') waiting.set(null);
        if (r.status === 'pending') {
          box.appendChild(el('p', { class: 'notice warn', text: 'Płatność nie została jeszcze potwierdzona. Jeśli zapłaciłeś, odśwież stronę za chwilę – kod pojawi się tutaj i na Discordzie.' }));
          thanksPending(function () { tries = 0; thanksWaiting(); check(); });
        } else {
          box.appendChild(el('p', { class: 'notice bad', text: 'Płatność nie przeszła – nic nie zostało pobrane. Możesz spróbować ponownie.' }));
          thanksFailed(null);
        }
        return showCodes(null);
      }).catch(function (err) {
        // (a session that is not this visitor's, or is unknown: asking again after a refresh would only repeat the error)
        waiting.set(null);
        box.textContent = '';
        box.appendChild(el('p', { class: 'notice bad', text: err.message }));
        thanksFailed(err.message);
        return showCodes(null);
      });
    };
    check();
    cleanAddress(['payment', 'session_id']);
    return true;
  }

  // ── Młotki: the price list of the launcher's shop, and the way back from Stripe (bought in the launcher – nobody is signed in here) ──
  function hammersPage() {
    var box = $('hammer-packs');
    var number = function (n) { return Number(n).toLocaleString('pl-PL'); };
    api('/api/shop/hammers').then(function (r) {
      box.textContent = '';
      if ($('hammers-daily')) $('hammers-daily').textContent = String(r.daily);
      // what Hammer+ takes off the Sklep (the owner's number) – the line goes when it takes nothing
      if ($('hammers-plus') && typeof r.plusPercent === 'number') {
        $('hammers-plus').textContent = String(r.plusPercent);
        if (!r.plusPercent) $('hammers-plus-line').hidden = true;
      }
      r.packs.forEach(function (p) {
        box.appendChild(el('div', { class: 'plan pack' }, [
          el('div', {}, [el('b', { class: 'pack-name' }, [el('span', { class: 'mlotek', 'aria-hidden': 'true' }), number(p.hammers) + ' młotków']), el('div', { class: 'sub', text: p.bonus ? '+' + p.bonus + '% młotków w tej paczce' : 'Na start' })]),
          el('span', { class: 'price', text: p.text }),
          el('span', { class: 'pack-where', text: 'w launcherze' }),
        ]));
      });
      if (!r.ready) box.appendChild(el('p', { class: 'notice', text: 'Paczki nie są jeszcze w sprzedaży – już wkrótce.' }));
    }).catch(function () { box.textContent = ''; box.appendChild(el('p', { class: 'notice', text: 'Nie udało się wczytać paczek. Odśwież stronę.' })); });

    var done = function (kind, badge, title, lead) {
      thanksShow(kind, [badge, el('h2', { id: 'thanks-h', text: title }), el('p', { id: 'thanks-lead', class: 'soft', text: lead }), thanksActions([thanksButton('primary', 'OK', thanksClose, true)])]);
    };
    if (params.get('payment') === 'cancelled') {
      done('cancelled', thanksBadge(null), 'Płatność anulowana', 'Nic nie zostało pobrane. Możesz wybrać ponownie w launcherze: Sklep → Hammer+ i młotki.');
      cleanAddress(['payment']);
      return;
    }
    var sessionId = params.get('payment') === 'return' ? params.get('session_id') : null;
    if (!sessionId) return;
    cleanAddress(['payment', 'session_id']);
    thanksShow('waiting', [el('div', { class: 'thanks-spin', 'aria-hidden': 'true' }), el('h2', { id: 'thanks-h', text: 'Płatność się przetwarza…' }), el('p', { id: 'thanks-lead', class: 'soft', text: 'Stripe potwierdza Twoją płatność – zwykle trwa to kilka sekund.' })]);
    var tries = 0;
    var check = function () {
      post('/api/shop/hammers/verify', { sessionId: sessionId }).then(function (r) {
        // (a pack of młotki, Hammer+ or an offer from the launcher's Sklep – r.kind, r.what)
        var got = r.kind === 'plus' ? r.what + ' dla konta ' + r.nick + ' jest gotowy – Hammer Launcher włączy go sam w ciągu chwili.'
          : r.kind === 'offer' ? (r.monthly ? 'Subskrypcja „' + r.what + '” działa' : '„' + r.what + '” jest już Twoje') + ' – wszystko trafiło na konto ' + r.nick + '. Wróć do Hammer Launchera: Sklep → Hammer+ i młotki.'
          : number(r.hammers) + ' młotków jest już na koncie ' + r.nick + '. Wróć do Hammer Launchera – Sklep pokaże je od razu.';
        if (r.paid) return done('paid', thanksBadge('check'), 'Dziękujemy za zakup!', got);
        if (r.status === 'pending' && ++tries < 8) return setTimeout(check, 2000);
        if (r.status === 'pending') return done('pending', thanksBadge('history'), 'Płatność jeszcze się przetwarza', 'Stripe nie potwierdził jej od razu – czasem trwa to kilka minut. Gdy tylko przejdzie, wszystko samo pojawi się w launcherze.');
        return done('failed', thanksBadge(null), 'Płatność nie przeszła', 'Nic nie zostało pobrane. Możesz spróbować ponownie w launcherze: Sklep → Hammer+ i młotki.');
      }).catch(function (err) { done('failed', thanksBadge(null), 'Nie udało się sprawdzić płatności', err.message + ' Jeśli zapłaciłeś, wszystko pojawi się w launcherze samo.'); });
    };
    check();
  }

  // ── „Zaproś znajomego”: the personal link, the numbers, the days to claim ──
  function rewardCard(reward, fresh) {
    var card = codeCard({ plus: { nick: reward.nick, until: reward.until, code: reward.code } }, fresh);
    card.insertBefore(el('span', { class: 'pill gold', text: fresh ? 'Odebrane z poleceń' : 'Kod z nagrody za polecenie' }), card.firstChild);
    return card;
  }
  function showReferrals(fresh) {
    return api('/api/shop/referrals').then(function (r) {
      $('ref-out').hidden = r.signedIn;
      $('ref-in').hidden = !r.signedIn;
      if (!r.signedIn) {
        $('ref-login').hidden = !r.authReady;
        if (!r.authReady) $('ref-out-text').textContent = 'Logowanie przez Discord nie jest jeszcze uruchomione – link polecający pojawi się tutaj wkrótce.';
        return;
      }
      $('ref-link').value = new URL(r.link, location.origin).href;
      var st = r.stats;
      // Hammer+ forever: the rewards are młotki (rewardHammers a friend) – the fourth number counts them instead of days.
      var hammers = r.forever || (st.hammers > 0 && !st.earned);
      [['invited', pl(st.invited, 'osoba', 'osoby', 'osób') + ' z Twojego linku'], ['downloaded', pl(st.downloaded, 'pobrała', 'pobrały', 'pobrało') + ' launcher'], ['joined', pl(st.joined, 'zalogowała', 'zalogowały', 'zalogowało') + ' się w launcherze'], hammers ? ['earned', pl(st.hammers || 0, 'młotek zdobyty 🔨', 'młotki zdobyte 🔨', 'młotków zdobytych 🔨'), st.hammers || 0] : ['earned', pl(st.earned, 'dzień zdobyty', 'dni zdobyte', 'dni zdobytych')]].forEach(function (x) {
        $('ref-' + x[0]).textContent = String(x.length > 2 ? x[2] : st[x[0]]);
        $('ref-' + x[0] + '-l').textContent = x[1];
      });
      $('ref-forever').hidden = !r.forever;
      $('ref-claim').hidden = !(st.balance > 0 && (r.claimReady || r.forever));
      $('ref-balance').textContent = 'Masz ' + st.balance + ' ' + dayWord(st.balance) + ' Hammer+ do odebrania! Wpisz swój nick z Minecrafta – kod zadziała na tym koncie. Konto z Hammer+ na zawsze dostanie za nie młotki (' + (r.rewardHammers || 20) + ' za dzień).';
      var box = $('ref-result');
      if (fresh) return;
      box.textContent = '';
      if (r.latest && r.latest.code) box.appendChild(rewardCard(r.latest, false));
      box.hidden = !box.children.length;
    }).catch(function () { /* the card stays as it is */ });
  }
  /*
   * „Potwierdź” from Hammer Launcher: /polecaj?potwierdz=<ticket> – the friend says the launcher is theirs, so their
   * sign-in in it counts for whoever invited them. The ticket waits in the tab (sessionStorage) through a Discord sign-in.
   */
  var CONFIRM_KEY = 'hs_ref_confirm';
  function confirmTicket() {
    try {
      var fromLink = params.get('potwierdz');
      if (fromLink) sessionStorage.setItem(CONFIRM_KEY, fromLink);
      return sessionStorage.getItem(CONFIRM_KEY);
    } catch (e) {
      return params.get('potwierdz'); // private mode: only while the address still has it
    }
  }
  function confirmLauncher(signedIn) {
    var ticket = confirmTicket();
    var box = $('ref-confirm');
    if (!ticket || !box) return null;
    var say = function (kind, text) { box.className = 'notice ' + kind; box.textContent = text; box.hidden = false; };
    if (!signedIn) {
      say('', 'Zaloguj się przez Discord tym samym kontem, którym pobrałeś launcher – wtedy potwierdzimy, że to Twój Hammer Launcher, a znajomy dostanie swoją nagrodę za polecenie.');
      return null;
    }
    say('', 'Potwierdzam…');
    var done = function () { try { sessionStorage.removeItem(CONFIRM_KEY); } catch (e) { /* private mode */ } };
    return post('/api/shop/referrals/confirm', { ticket: ticket })
      .then(function (r) {
        done();
        say('ok', 'Gotowe! Twoje logowanie w Hammer Launcherze' + (r.nick ? ' (konto ' + r.nick + ')' : '') + ' się liczy – znajomy, który Cię zaprosił, dostał swoją nagrodę za polecenie. Dzięki!');
      })
      .catch(function (err) {
        if (err.status !== 429) done();
        say('bad', err.message);
      });
  }
  function referralForm() {
    $('ref-copy').addEventListener('click', function () {
      var link = $('ref-link').value;
      copyText(link, function () { toast('Link skopiowany – wyślij go znajomemu.'); }, function () { $('ref-link').select(); toast('Zaznaczyliśmy link – skopiuj go (Ctrl+C).', true); });
    });
    $('ref-claim').addEventListener('submit', function (event) {
      event.preventDefault();
      var button = $('ref-claim-btn');
      var error = $('ref-error');
      button.disabled = true;
      button.textContent = 'Sprawdzam nick…';
      error.hidden = true;
      post('/api/shop/referrals/claim', { nick: $('ref-nick').value.trim() })
        .then(function (r) {
          var box = $('ref-result');
          box.textContent = '';
          if (r.hammers) {
            // An account with Hammer+ forever: the days became młotki in its wallet – no code.
            box.appendChild(el('p', { class: 'notice ok', text: 'Konto ' + r.nick + ' ma Hammer+ na zawsze, więc zamiast ' + r.days + ' ' + dayWord(r.days) + ' dostajesz ' + r.hammers + ' ' + pl(r.hammers, 'młotek', 'młotki', 'młotków') + ' 🔨. Masz ich teraz ' + r.balance + ' – wydasz je w launcherze, w Sklepie.' }));
            toast('Gotowe! +' + r.hammers + ' młotków na konto ' + r.nick + '.');
          } else {
            box.appendChild(rewardCard(r, true));
            toast('Gotowe! Kod Hammer+ dla konta ' + r.nick + ' jest poniżej i na Discordzie.');
          }
          box.hidden = false;
          $('ref-nick').value = '';
          return showReferrals(true);
        })
        .catch(function (err) { error.textContent = err.message; error.hidden = false; })
        .then(function () { button.disabled = false; button.textContent = 'Odbierz'; });
    });
  }

  // ── Kontakt: the form goes to POST /api/shop/contact; the address and the topics come from GET /api/shop/contact ──
  function contactForm() {
    var form = $('contact-form');
    var done = $('contact-done');
    var error = $('contact-error');
    var button = $('contact-send');
    var field = { name: $('contact-name'), email: $('contact-email'), topic: $('contact-topic'), message: $('contact-message') };
    var sending = false;
    var pickTopic = function (id) { if (id && all('#contact-topic option').some(function (o) { return o.value === id; })) field.topic.value = id; };
    pickTopic(params.get('temat')); // links like /kontakt?temat=bug open the form on that topic
    api('/api/shop/contact').then(function (info) {
      if (info.email) {
        $('contact-mail').href = 'mailto:' + info.email;
        $('contact-mail-text').textContent = info.email;
        $('contact-mail').hidden = false;
      }
      if (!Array.isArray(info.topics) || !info.topics.length) return;
      var current = field.topic.value;
      field.topic.textContent = '';
      info.topics.forEach(function (t) { field.topic.appendChild(el('option', { value: String(t.id), text: String(t.label) })); });
      pickTopic(current);
    }).catch(function () { /* the form works with the topics it came with */ });

    var count = function () { $('contact-count').textContent = String(field.message.value.length); };
    field.message.addEventListener('input', count);
    count();
    /** The message under a field (in its label) – empty text takes it away. */
    function mark(input, text) {
      var label = input.closest('label');
      var note = label.querySelector('.field-error');
      if (!text) {
        if (note) note.remove();
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-describedby');
        return;
      }
      if (!note) note = input.insertAdjacentElement('afterend', el('span', { class: 'field-error', id: input.id + '-error' })); // right under the field
      note.textContent = text;
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', note.id);
    }
    Object.keys(field).forEach(function (k) { field[k].addEventListener('input', function () { mark(field[k], ''); }); });
    /** What is wrong with each field – the same limits the server has (it checks again anyway). */
    function problems() {
      var name = field.name.value.trim();
      var email = field.email.value.trim();
      var message = field.message.value.trim();
      return {
        name: name.length < 2 ? 'Podaj imię albo nick – co najmniej 2 znaki.' : name.length > 60 ? 'Imię albo nick może mieć najwyżej 60 znaków.' : '',
        email: !email ? 'Podaj swój e-mail – na niego odpiszemy.' : email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? 'Ten adres e-mail wygląda na niepoprawny – sprawdź go.' : '',
        topic: field.topic.value ? '' : 'Wybierz temat wiadomości.',
        message: message.length < 10 ? 'Napisz trochę więcej – co najmniej 10 znaków.' : message.length > 2000 ? 'Wiadomość może mieć najwyżej 2000 znaków.' : '',
      };
    }
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (sending) return; // one message per click, however fast the clicks are
      var wrong = problems();
      var first = null;
      Object.keys(field).forEach(function (k) {
        mark(field[k], wrong[k]);
        if (wrong[k] && !first) first = field[k];
      });
      error.hidden = true;
      if (first) return first.focus();
      sending = true;
      button.disabled = true;
      button.querySelector('span').textContent = 'Wysyłam…';
      var email = field.email.value.trim();
      post('/api/shop/contact', { name: field.name.value.trim(), email: email, topic: field.topic.value, message: field.message.value.trim(), website: $('contact-website').value })
        .then(function () {
          $('contact-done-mail').textContent = email;
          form.hidden = true;
          done.hidden = false;
          done.focus();
        })
        .catch(function (err) { error.textContent = err.message; error.hidden = false; }) // the server's own sentence, as it is
        .then(function () {
          sending = false;
          button.disabled = false;
          button.querySelector('span').textContent = 'Wyślij wiadomość';
        });
    });
    $('contact-again').addEventListener('click', function () {
      field.message.value = '';
      count();
      done.hidden = true;
      form.hidden = false;
      field.message.focus();
    });
  }
  /** Signed in: the form starts with the Discord name (the visitor can change it). */
  function contactName() {
    var input = $('contact-name');
    if (input && session.user && !input.value) input.value = String(session.user.name || session.user.username || '').slice(0, 60);
  }

  // ── Status usług: GET /api/status (src/web/status.js – the server checks Microsoft, Mojang, Modrinth and Fabric every
  // 2–3 minutes). The overall state on top, one card per service with its last 7 days hour by hour, the recent
  // outages under them. Asked again every minute while the tab is in front – and right away when it comes back. ──
  var HOUR_MS = 3600000;
  var STATE_TEXT = { ok: 'Działa', degraded: 'Wolno', down: 'Nie działa', unknown: 'Brak danych' };
  var clock = function (ms, withDay) {
    var options = withDay ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit' };
    try { return new Intl.DateTimeFormat('pl-PL', options).format(new Date(ms)); } catch (e) { return new Date(ms).toLocaleString(); }
  };
  var sameDay = function (a, b) { return new Date(a).toDateString() === new Date(b).toDateString(); };
  /** 3 min · 1 godz. 35 min · 2 dni 4 godz. */
  var lasted = function (ms) {
    var minutes = Math.max(1, Math.round(ms / 60000));
    var days = Math.floor(minutes / 1440);
    var hours = Math.floor((minutes % 1440) / 60);
    var rest = minutes % 60;
    if (days) return days + ' ' + dayWord(days) + (hours ? ' ' + hours + ' godz.' : '');
    if (hours) return hours + ' godz.' + (rest ? ' ' + rest + ' min' : '');
    return rest + ' min';
  };
  var percent = function (value) {
    if (typeof value !== 'number') return '–';
    try { return value.toLocaleString('pl-PL', { maximumFractionDigits: 2 }) + '%'; } catch (e) { return value + '%'; }
  };
  /** One hour of the bar: what it was like and its colour (no data, ok, slow, short breaks, outage). */
  function hourCell(b) {
    var checks = b ? b.ok + b.fail : 0;
    if (!checks) return { cls: '', text: 'brak danych' };
    if (b.fail * 2 >= checks) return { cls: 'bad', text: 'awaria (' + b.fail + ' z ' + checks + ' sprawdzeń bez odpowiedzi)' };
    if (b.fail) return { cls: 'part', text: 'krótkie przerwy (' + b.fail + ' z ' + checks + ' sprawdzeń bez odpowiedzi)' };
    if (b.slow >= 2) return { cls: 'slow', text: 'działało wolniej niż zwykle' };
    return { cls: 'ok', text: 'działało' };
  }
  function statusItem(c, now) {
    var state = STATE_TEXT[c.state] ? c.state : 'unknown';
    var byHour = {};
    (Array.isArray(c.history) ? c.history : []).forEach(function (b) { byHour[Math.floor(b.t / HOUR_MS)] = b; });
    var last = Math.floor(now / HOUR_MS);
    var bar = el('div', { class: 'uptime', role: 'img', 'aria-label': 'Ostatnie 7 dni: ' + (typeof c.uptime7d === 'number' ? percent(c.uptime7d) + ' sprawdzeń bez awarii' : 'brak danych') });
    for (var h = last - 167; h <= last; h++) {
      var cell = hourCell(byHour[h]);
      var props = { title: clock(h * HOUR_MS, true) + ' – ' + cell.text };
      if (cell.cls) props.class = cell.cls;
      bar.appendChild(el('i', props));
    }
    var pill = STATE_TEXT[state] + (state === 'down' && c.since ? ' od ' + (sameDay(c.since, now) ? clock(c.since) : clock(c.since, true)) : '');
    return el('article', { class: 'status-item', 'data-state': state }, [
      el('div', { class: 'status-item-head' }, [
        el('div', { class: 'status-item-text' }, [el('h3', { text: String(c.label || '') }), el('p', { text: String(c.about || '') + (c.owner ? ' · ' + c.owner : '') })]),
        el('span', { class: 'status-pill', text: pill }),
      ]),
      bar,
      el('div', { class: 'uptime-foot' }, [
        el('span', { class: 'wide', text: '7 dni temu' }),
        el('span', { class: 'narrow', text: '3 dni temu' }),
        el('span', { class: 'uptime-pct', text: '24 h: ' + percent(c.uptime24h) + ' · 7 dni: ' + percent(c.uptime7d) }),
        el('span', { text: 'teraz' }),
      ]),
    ]);
  }
  function showStatus(s) {
    var box = $('status-now');
    var now = Math.max(Date.now(), s.updatedAt || 0); // (a computer whose clock is behind still sees the last hour)
    var components = Array.isArray(s.components) ? s.components : [];
    var named = function (state) { return components.filter(function (c) { return c.state === state; }).map(function (c) { return c.label; }); };
    var checked = s.updatedAt ? 'Ostatnie sprawdzenie: ' + clock(s.updatedAt) + ' (' + (now - s.updatedAt < 90000 ? 'przed chwilą' : lasted(now - s.updatedAt) + ' temu') + ').' : '';
    var stale = s.updatedAt && now - s.updatedAt > 3 * (s.everyMs || 150000);
    var state = !s.updatedAt ? 'unknown' : STATE_TEXT[s.overall] ? s.overall : 'ok';
    var title = { ok: 'Wszystko działa', degraded: 'Niektóre usługi działają wolniej', down: 'Awaria: ' + named('down').join(', '), unknown: 'Jeszcze nie mamy danych' }[state];
    var note = {
      ok: 'Logowanie, pobieranie Minecrafta i Javy, mody i Fabric działają normalnie. ' + checked,
      degraded: named('degraded').join(', ') + ' – odpowiada wolniej niż zwykle, pobieranie może potrwać dłużej. ' + checked,
      down: 'To awaria po stronie ' + (named('down').length === 1 ? 'tej usługi' : 'tych usług') + ', nie Twojego komputera – nie reinstaluj launchera, tylko poczekaj, aż zadziała. ' + checked,
      unknown: 'Pierwsze sprawdzenie zaraz się odbędzie – zajrzyj tu za kilka minut.',
    }[state];
    if (stale) note = 'Nie mamy świeżych danych – ostatnie sprawdzenie było ' + lasted(now - s.updatedAt) + ' temu, więc stan poniżej może być nieaktualny.';
    box.setAttribute('data-state', stale ? 'unknown' : state);
    $('status-title').textContent = title;
    $('status-note').textContent = note;

    var list = $('status-list');
    list.textContent = '';
    components.forEach(function (c) { list.appendChild(statusItem(c, now)); });

    var incidents = Array.isArray(s.incidents) ? s.incidents : [];
    var ol = $('status-incidents');
    ol.textContent = '';
    incidents.forEach(function (i) {
      var span = i.ongoing
        ? 'od ' + clock(i.start, true) + ' · trwa ' + lasted(i.durationMs)
        : clock(i.start, true) + ' – ' + (sameDay(i.start, i.end) ? clock(i.end) : clock(i.end, true)) + ' · ' + lasted(i.durationMs);
      ol.appendChild(el('li', { class: 'incident' + (i.ongoing ? ' ongoing' : '') }, [
        el('span', { class: 'status-pill', text: i.ongoing ? 'Trwa' : 'Naprawione' }),
        el('b', { text: String(i.label || '') }),
        el('span', { class: 'incident-when', text: span }),
      ]));
    });
    ol.hidden = !incidents.length;
    $('status-no-incidents').hidden = Boolean(incidents.length);
  }
  function statusPage() {
    var shown = false;
    var asked = 0;
    var load = function () {
      asked = Date.now();
      api('/api/status').then(function (s) {
        shown = true;
        showStatus(s);
      }, function (err) {
        if (shown) return; // (what is on the screen stays – the next minute asks again)
        $('status-now').setAttribute('data-state', 'error');
        $('status-title').textContent = 'Nie udało się sprawdzić stanu usług';
        $('status-note').textContent = err.status === 429 ? 'Za dużo odświeżeń naraz – spróbuj ponownie za minutę.' : err.message;
      });
    };
    load();
    setInterval(function () { if (document.visibilityState !== 'hidden') load(); }, 60000);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && Date.now() - asked > 30000) load(); });
  }

  // ── Start ──
  function showUser() {
    var who = $('who');
    if (!session.user) {
      $('login').hidden = !site.authReady;
      return;
    }
    who.textContent = '';
    if (session.user.avatar) who.appendChild(el('img', { src: session.user.avatar, alt: '', referrerpolicy: 'no-referrer' }));
    who.appendChild(el('span', { text: session.user.name || session.user.username || '' }));
    // Hammer Launcher's own site: the name leads to „Mój profil” (signing out is a button there).
    var profileLink = document.querySelector('a.nav-profile');
    if (profileLink) {
      var openProfile = function () { location.href = profileLink.getAttribute('href'); };
      who.setAttribute('role', 'link');
      who.setAttribute('tabindex', '0');
      who.setAttribute('title', 'Mój profil');
      who.classList.add('who-link');
      if (PAGE === 'profil') who.setAttribute('aria-current', 'page');
      who.addEventListener('click', openProfile);
      who.addEventListener('keydown', function (event) { if (event.key === 'Enter') { event.preventDefault(); openProfile(); } });
      return;
    }
    // The name is also the way out – on a shared computer the codes and the referral link must not stay open for a month.
    who.setAttribute('role', 'button');
    who.setAttribute('tabindex', '0');
    who.setAttribute('title', 'Kliknij, aby się wylogować');
    who.style.cursor = 'pointer';
    var signOut = function () {
      if (!window.confirm('Wylogować się z ' + location.host + '?')) return;
      post('/api/shop/logout', {}).then(function () { location.reload(); }, function () { toast('Nie udało się wylogować. Spróbuj ponownie.', true); });
    };
    who.addEventListener('click', signOut);
    who.addEventListener('keydown', function (event) { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); signOut(); } });
  }
  if (params.get('auth') === 'failed') toast('Logowanie przez Discord nie powiodło się. Spróbuj ponownie.', true);
  if (params.get('auth') === 'unavailable') toast('Logowanie przez Discord nie jest jeszcze uruchomione.', true);
  if (params.get('auth') === 'cancelled' && params.get('download') !== '1') toast('Logowanie przez Discord anulowane.', true);
  if (params.get('download') === 'none') toast('Launcher nie jest jeszcze dostępny do pobrania – już wkrótce!');
  if (params.get('download') === 'soon') toast('Pobieranie ruszy w dniu premiery – zajrzyj wtedy tutaj albo na naszego Discorda!');
  if (params.get('invited') && $('invited')) $('invited').hidden = false;
  // (?download=1 stays until the download has started – downloadAfterSignIn; ?payment=… until afterPayment has read it)
  if ($('ref-out')) confirmTicket(); // ?potwierdz=… is kept in the tab before the address is cleaned
  var dealtWith = ['auth', 'connected', 'joined', 'invited', 'potwierdz'].concat(params.get('download') === 'none' || params.get('download') === 'soon' ? ['download'] : []).filter(function (n) { return params.has(n); });
  if (dealtWith.length && params.get('download') !== '1') cleanAddress(dealtWith);

  if ($('plans')) { plusForm(); codesFold(); }
  if ($('hammer-packs')) hammersPage();
  if ($('ref-out')) referralForm();
  if ($('contact-form')) contactForm();
  if ($('status-list')) statusPage();

  // The installer and the news: only where a page shows them (a download button, the news, the version).
  if (downloads.length || $('news')) {
    var loadFeed = function () { return api('/api/launcher/news'); };
    ($('news') ? loadFeed() : remembered('hs_feed', 3, loadFeed)).then(function (feed) {
      release = feed.release || null;
      premiere = feed.premiere || null;
      showRelease();
      if (showVerify) showVerify();
      downloadAfterSignIn();
      showNews(feed);
    }).catch(function () {
      feedFailed = true;
      showRelease();
      if (showVerify) showVerify();
      showNews({ release: null, news: [] });
    });
  }
  // The Discord invite and whether sign-in is set up: the same on every page.
  var siteInfo = remembered('hs_site', 10, function () {
    return api('/api/shop/store').then(function (store) { return { discord: httpsOnly(store.discordUrl), authReady: Boolean(store.authReady) }; });
  }).catch(function () { return site; });
  siteInfo.then(function (info) {
    if (info.discord) all('[data-discord]').forEach(function (a) { a.href = info.discord; a.hidden = false; });
  });
  var asked = [api('/api/shop/session').catch(function () { return { user: null }; }), siteInfo];
  if ($('plans')) asked.push(api('/api/shop/plus').catch(function () { return plus; }));
  Promise.all(asked).then(function (r) {
    session = r[0];
    seasonLevel();
    site = r[1];
    signedKnown = true;
    showUser();
    showRelease();
    downloadAfterSignIn();
    contactName();
    if ($('ref-out')) {
      showReferrals();
      confirmLauncher(Boolean(session.user));
    }
    if (!$('plans')) return;
    plus = r[2];
    showPlans();
    if (!afterPayment()) showCodes(null);
    // Signed in because of a "Kup" click → carry on with that plan.
    var wanted = null;
    try { wanted = sessionStorage.getItem('hs_plan'); sessionStorage.removeItem('hs_plan'); } catch (e) { /* private mode */ }
    var plan = wanted && session.user && plus.plans.filter(function (p) { return p.id === wanted; })[0];
    if (plan && params.get('connected')) choose(plan);
  });

  // ── The look: the header, the menu on small screens, scroll reveal, clips, tabs, 3D, themes ──
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var mouse = window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches;
  var bar = $('top');
  var onScroll = function () { bar.classList.toggle('scrolled', window.scrollY > 8); };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  var nav = $('nav');
  var toggle = $('nav-toggle');
  function menu(open) {
    bar.classList.toggle('menu-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.querySelector('.sr-only').textContent = open ? 'Zamknij menu' : 'Menu';
  }
  toggle.addEventListener('click', function () { menu(!bar.classList.contains('menu-open')); });
  nav.addEventListener('click', function (event) { if (event.target.closest('a')) menu(false); });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && bar.classList.contains('menu-open')) { menu(false); toggle.focus(); }
  });
  document.addEventListener('click', function (event) { if (bar.classList.contains('menu-open') && !bar.contains(event.target)) menu(false); });

  var watch = 'IntersectionObserver' in window;
  // Parts of a page ease in as they come into view; once settled, the classes go (so they never fight hover or tilt).
  if (watch && !calm && all('.reveal').length) {
    root.classList.add('reveal-on');
    var shown = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var node = entry.target;
        node.classList.add('in');
        shown.unobserve(node);
        setTimeout(function () { node.classList.remove('reveal', 'in'); }, 1200);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
    all('.reveal').forEach(function (node) { shown.observe(node); });
  }

  // ── The clips: muted looping videos that play only while on screen (and in the open tab), never with less motion ──
  var clips = all('video.clip');
  var seen = new Map();
  function syncClips() {
    clips.forEach(function (video) {
      var panel = video.closest('.tabpanel');
      var hiddenTab = panel && document.querySelector('[data-tabs].tabs-ready') && !panel.classList.contains('is-active');
      var part = video.closest('.part');
      var hiddenPart = part && root.hasAttribute('data-part') && root.getAttribute('data-part') !== part.id; // a part of Funkcje that is not shown
      var go = !calm && !document.hidden && seen.get(video) && !hiddenTab && !hiddenPart && !video.userPaused;
      if (go && video.paused) {
        var playing = video.play();
        if (playing && playing.catch) playing.catch(function () { /* autoplay refused – the poster stays */ });
      } else if (!go && !video.paused) video.pause();
    });
  }
  if (clips.length) {
    clips.forEach(function (video) {
      var button = video.parentNode.querySelector('.clip-toggle');
      if (!button || calm) return;
      button.hidden = false;
      button.addEventListener('click', function () {
        video.userPaused = !video.userPaused;
        button.classList.toggle('paused', video.userPaused);
        button.querySelector('.sr-only').textContent = video.userPaused ? 'Odtwórz nagranie' : 'Zatrzymaj nagranie';
        syncClips();
      });
    });
    // The posters (first frames) come only when a clip is near – a browser fetches a poster at once otherwise.
    var posterOf = function (video) { if (!video.poster && video.getAttribute('data-poster')) video.poster = video.getAttribute('data-poster'); };
    if (watch) {
      var near = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) { if (entry.isIntersecting) { posterOf(entry.target); near.unobserve(entry.target); } });
      }, { rootMargin: '300px 0px' });
      var onScreen = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) { seen.set(entry.target, entry.isIntersecting); });
        syncClips();
      }, { threshold: 0.3 });
      clips.forEach(function (video) { near.observe(video); onScreen.observe(video); });
      document.addEventListener('visibilitychange', syncClips);
    } else clips.forEach(posterOf);
  }

  // Tabs (the features): arrows, Home and End move between them, as in any tab list.
  all('[data-tabs]').forEach(function (box) {
    var tabs = Array.prototype.slice.call(box.querySelectorAll('[role="tab"]'));
    function select(tab, focus) {
      tabs.forEach(function (t) {
        var on = t === tab;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        $(t.getAttribute('aria-controls')).classList.toggle('is-active', on);
      });
      if (focus) tab.focus();
      syncClips();
    }
    tabs.forEach(function (tab, i) {
      tab.addEventListener('click', function () { select(tab, false); });
      tab.addEventListener('keydown', function (event) {
        var next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        select(tabs[(next + tabs.length) % tabs.length], true);
      });
    });
    box.classList.add('tabs-ready');
    syncClips();
  });

  // ── Funkcje: one page, three parts (Launcher, Hammer Client, Wygląd) – one shown at a time ──
  // launcher-head.js has written the part the address names on <html data-part> before the first paint (launcher.css
  // hides the other two). Here the switcher becomes a tab list (arrows, Home, End), the address follows the part
  // (/funkcje#hammer-client, #wyglad – so Back, Forward and a shared link work) and a link to something inside
  // another part opens that part first.
  var partTabs = all('.part-tab');
  if (partTabs.length && root.hasAttribute('data-part')) {
    var parts = partTabs.map(function (tab) { return $(tab.getAttribute('href').slice(1)); });
    /** The part an id belongs to – the part itself or the one that holds that element; the first part for anything else. */
    var partOf = function (id) {
      var target = id ? $(id) : null;
      var part = target && target.closest('.part');
      return part && parts.indexOf(part) >= 0 ? part : parts[0];
    };
    var showPart = function (part) {
      root.setAttribute('data-part', part.id);
      partTabs.forEach(function (tab, i) {
        var on = parts[i] === part;
        tab.setAttribute('aria-selected', String(on));
        tab.tabIndex = on ? 0 : -1;
      });
      try { sessionStorage.setItem('hs_part', part.id); } catch (e) { /* private mode */ } // a sign-in started here comes back to this part
      syncClips();
    };
    /**
     * Where the page stands after a part has been opened: at its top (target null), or at something inside the part.
     * At once – another part is like another page, and the site's smooth scrolling would glide over content that has
     * just been swapped (and gets cut short by it).
     */
    var jumpTo = function (target) {
      try {
        if (target) target.scrollIntoView({ behavior: 'instant', block: 'start' });
        else window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      } catch (e) { // a browser that does not know these options
        if (target) target.scrollIntoView();
        else window.scrollTo(0, 0);
      }
    };
    /** The address of a part (the first one is the page itself) or of something inside one. */
    var addressOf = function (part, id) { return location.pathname + location.search + (id === part.id && part === parts[0] ? '' : '#' + id); };
    $('parts').setAttribute('role', 'tablist');
    partTabs.forEach(function (tab, i) {
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', parts[i].id);
      parts[i].setAttribute('role', 'tabpanel');
      parts[i].setAttribute('aria-labelledby', tab.id);
      tab.addEventListener('keydown', function (event) {
        if (event.key === ' ') { event.preventDefault(); return tab.click(); } // a tab answers to Space like a button
        var next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: parts.length - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        next = (next + parts.length) % parts.length;
        history.replaceState(null, '', addressOf(parts[next], parts[next].id));
        showPart(parts[next]);
        partTabs[next].focus();
      });
    });
    // A click on the switcher, or on any link of this page that leads into a part („Zobacz Hammer Client”, the footer).
    document.addEventListener('click', function (event) {
      var link = event.target.closest ? event.target.closest('a[href*="#"]') : null;
      if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (link.pathname !== location.pathname || link.search !== location.search || link.target === '_blank') return;
      var id = link.hash.slice(1);
      var target = id ? $(id) : null;
      var part = target && target.closest('.part');
      if (!part || parts.indexOf(part) < 0) return;
      event.preventDefault();
      var address = addressOf(part, id);
      if (address !== location.pathname + location.search + location.hash) history.pushState(null, '', address); // (a click on the open part adds no step)
      showPart(part);
      if (target !== part) return jumpTo(target);
      if (partTabs.indexOf(link) >= 0) return; // the switcher itself: the page stays where it is
      jumpTo(null); // from further down the page: up to the switcher and the start of the part
      partTabs[parts.indexOf(part)].focus({ preventScroll: true });
    });
    // Back, Forward, or a # typed into the address (a browser tells about each with popstate, hashchange or both): the
    // part the address names now. Where the page stands is the browser's business – it restores the place on Back and
    // Forward and goes to what a new # names – except for something inside a part that was closed until now: it was
    // not on the screen for the browser to go to.
    var follow = function () {
      var id = location.hash.slice(1);
      var target = id ? $(id) : null;
      var part = partOf(id);
      var changed = root.getAttribute('data-part') !== part.id;
      showPart(part);
      if (changed && target && target !== part) jumpTo(target);
    };
    window.addEventListener('popstate', follow);
    window.addEventListener('hashchange', follow);
    // The start: what the head script chose (it knows the three parts), or the part that holds what the # names.
    var startId = location.hash.slice(1);
    var startPart = startId ? partOf(startId) : $(root.getAttribute('data-part')) || parts[0];
    showPart(startPart);
    if (!startId && startPart !== parts[0]) history.replaceState(null, '', addressOf(startPart, startPart.id)); // (back from a sign-in on that part)
    if (startId && $(startId) && $(startId) !== startPart && startPart !== parts[0]) jumpTo($(startId));
  }

  // ── Pomoc: an address that names an answer (/pomoc#bez-ramki, sent to somebody who asks) opens it; and a question that is
  //    opened writes its own address, ready to be copied ──
  var answers = all('.faq-list details[id]');
  if (answers.length) {
    var openAnswer = function () {
      var id = location.hash.slice(1);
      var answer = answers.filter(function (d) { return d.id === id; })[0];
      if (!answer) return;
      answer.open = true;
      answer.scrollIntoView();
    };
    answers.forEach(function (d) {
      d.querySelector('summary').addEventListener('click', function () {
        if (!d.open) history.replaceState(null, '', location.pathname + location.search + '#' + d.id); // (the click opens it a moment later)
      });
    });
    window.addEventListener('hashchange', openAnswer);
    openAnswer();
  }

  // ── 3D: the app in the hero follows the mouse and lifts with the scroll; cards tilt toward the mouse ──
  var stage = $('stage-3d');
  var hero = stage && stage.closest('.hero');
  if (stage && !calm) {
    var frame = 0;
    var shot = stage.querySelector('.stage-shot');
    var aim = function (x, y) {
      var r = stage.getBoundingClientRect();
      var dx = Math.max(-1, Math.min(1, (x - (r.left + r.width / 2)) / (r.width / 1.2)));
      var dy = Math.max(-1, Math.min(1, (y - (r.top + r.height / 2)) / (r.height / 1.2)));
      stage.style.setProperty('--ty', (dx * 9).toFixed(2) + 'deg');
      stage.style.setProperty('--tx', (-dy * 6).toFixed(2) + 'deg');
      var s = shot.getBoundingClientRect();
      shot.style.setProperty('--mx', ((x - s.left) / s.width * 100).toFixed(1) + '%');
      shot.style.setProperty('--my', ((y - s.top) / s.height * 100).toFixed(1) + '%');
      shot.style.setProperty('--shine', '1');
    };
    if (mouse) {
      hero.addEventListener('pointermove', function (event) {
        var x = event.clientX;
        var y = event.clientY;
        stage.classList.add('tilting');
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(function () { aim(x, y); });
      });
      hero.addEventListener('pointerleave', function () {
        cancelAnimationFrame(frame);
        stage.classList.remove('tilting');
        stage.style.setProperty('--ty', '0deg');
        stage.style.setProperty('--tx', '0deg');
        shot.style.setProperty('--shine', '.5');
      });
    }
    // The scroll lifts the app and lets the blocks float up at their own speeds (only while the hero is on screen).
    var ticking = false;
    var lift = function () {
      ticking = false;
      var h = hero.offsetHeight || 1;
      var p = Math.max(0, Math.min(1, window.scrollY / h));
      hero.style.setProperty('--sp', p.toFixed(3));
    };
    window.addEventListener('scroll', function () {
      if (ticking || window.scrollY > hero.offsetHeight * 1.2) return;
      ticking = true;
      requestAnimationFrame(lift);
    }, { passive: true });
    lift();
  }
  if (mouse && !calm) {
    var tiltOn = function (node, max) {
      node.classList.add('tilt');
      var frame = 0;
      node.addEventListener('pointermove', function (event) {
        var x = event.clientX;
        var y = event.clientY;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(function () {
          var r = node.getBoundingClientRect();
          var px = (x - r.left) / r.width;
          var py = (y - r.top) / r.height;
          node.classList.add('tilting');
          node.style.setProperty('--ry', ((px - 0.5) * max).toFixed(2) + 'deg');
          node.style.setProperty('--rx', ((0.5 - py) * max).toFixed(2) + 'deg');
          node.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
          node.style.setProperty('--my', (py * 100).toFixed(1) + '%');
        });
      });
      node.addEventListener('pointerleave', function () {
        cancelAnimationFrame(frame);
        node.classList.remove('tilting');
        node.style.setProperty('--ry', '0deg');
        node.style.setProperty('--rx', '0deg');
      });
    };
    all('.tile, .client-list li, .step, .cosm-card, .collab-cards .card, .go-card, .plus-how li, .shop-list li').forEach(function (node) { tiltOn(node, 9); });
    all('.tabpanel .shot, .live-card .shot, .client-shot').forEach(function (node) { tiltOn(node, 5); });
  }

  // ── Ranking FPS (/ranking): the cards with the most results, and the best players of one card (src/web/community.js) ──
  var rankBox = $('ranking');
  if (rankBox) {
    var rankSelect = $('rank-gpu');
    var fps = function (n) { return n == null ? '–' : String(n); };
    var drawRanking = function (data) {
      var stats = $('rank-stats');
      stats.textContent = '';
      [['Graczy', data.players], ['Wyników', data.results], ['Kart graficznych', data.cards.length]].forEach(function (s) {
        stats.appendChild(el('span', {}, [s[0] + ': ', el('b', { text: String(s[1]) })]));
      });
      var list = $('rank-card-list');
      list.textContent = '';
      if (rankSelect.options.length <= 1) data.cards.forEach(function (c) { rankSelect.appendChild(el('option', { value: c.key, text: c.label })); });
      data.cards.slice(0, 15).forEach(function (c) {
        var b = el('button', { type: 'button', 'aria-pressed': String(c.key === data.gpu) }, [
          el('span', { class: 'gpu', text: c.label }),
          el('span', { class: 'fps', text: fps(c.median) + ' FPS' }),
          el('small', { text: c.players + (c.players === 1 ? ' wynik' : c.players % 10 >= 2 && c.players % 10 <= 4 && (c.players % 100 < 12 || c.players % 100 > 14) ? ' wyniki' : ' wyników') + ' · najlepszy ' + fps(c.best) + ' FPS' }),
        ]);
        b.addEventListener('click', function () { rankSelect.value = c.key === data.gpu ? '' : c.key; loadRanking(); });
        list.appendChild(el('li', {}, [b]));
      });
      var body = $('rank-body');
      body.textContent = '';
      data.entries.forEach(function (e, i) {
        body.appendChild(el('tr', {}, [
          el('td', { class: 'pos', text: String(i + 1) }),
          el('td', { class: 'who', text: e.name || '—' }),
          el('td', { class: 'gpu', text: e.gpu }),
          el('td', { class: 'num' }, [el('b', { text: fps(e.avg) })]),
          el('td', { class: 'num', text: fps(e.low1) }),
          el('td', { class: 'opt', text: e.version || '–' }),
          el('td', { class: 'opt', text: e.renderDistance ? e.renderDistance + ' ch.' : '–' }),
        ]));
      });
      $('rank-table').hidden = !data.entries.length;
      $('rank-empty').hidden = data.entries.length > 0 || Boolean(data.gpu);
    };
    var loadRanking = function () {
      api('/api/community/ranking?gpu=' + encodeURIComponent(rankSelect.value)).then(drawRanking, function (err) { toast(err.message, true); });
    };
    rankSelect.addEventListener('change', loadRanking);
    loadRanking();
  }

  // ── Galeria graczy (/galeria): approved screenshots, 24 at a time, a click opens one big ──
  var galleryBox = $('gallery');
  if (galleryBox) {
    var galleryMore = $('gallery-more');
    var galleryView = $('gallery-view');
    var galleryLast = null;
    var galleryWhen = function (at) { try { return new Date(at).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } };
    var openPicture = function (p) {
      $('gallery-view-img').src = p.url;
      $('gallery-view-img').alt = p.title;
      var cap = $('gallery-view-cap');
      cap.textContent = '';
      cap.appendChild(el('b', { text: p.title }));
      cap.appendChild(document.createTextNode(' · ' + (p.name || 'gracz') + (p.world ? ' · ' + p.world : '') + ' · ' + galleryWhen(p.at)));
      if (galleryView.showModal) galleryView.showModal();
    };
    $('gallery-close').addEventListener('click', function () { galleryView.close(); });
    galleryView.addEventListener('click', function (e) { if (e.target === galleryView) galleryView.close(); });
    var loadGallery = function () {
      galleryMore.disabled = true;
      api('/api/community/gallery' + (galleryLast ? '?before=' + galleryLast : '')).then(function (data) {
        data.pictures.forEach(function (p) {
          var item = el('button', { type: 'button', class: 'gallery-item', 'aria-label': p.title + ' – ' + (p.name || 'gracz') }, [
            el('img', { src: p.url, alt: '', loading: 'lazy', width: String(p.width), height: String(p.height) }),
            el('span', {}, [el('b', { text: p.title }), el('small', { text: (p.name || 'gracz') + (p.world ? ' · ' + p.world : '') + ' · ' + galleryWhen(p.at) })]),
          ]);
          item.addEventListener('click', function () { openPicture(p); });
          galleryBox.appendChild(item);
          galleryLast = p.at;
        });
        galleryMore.hidden = !data.galleryMore;
        galleryMore.disabled = false;
        $('gallery-empty').hidden = galleryBox.children.length > 0;
      }, function (err) { galleryMore.disabled = false; toast(err.message, true); });
    };
    galleryMore.addEventListener('click', loadGallery);
    loadGallery();
  }

  // ── Player profiles: „Mój profil” (/profil), linking an account (/profil/polacz) – src/web/profiles.js ──
  var hoursText = function (minutes) {
    if (!minutes) return '—';
    if (minutes < 60) return minutes + ' min';
    return Math.floor(minutes / 60) + ' h' + (minutes % 60 ? ' ' + (minutes % 60) + ' min' : '');
  };
  var dayText = function (ms) { try { return new Date(ms).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } };
  /** The Minecraft head: the skin twice (the face and the hat layer), cut out by .mc-head's CSS. */
  var mcHead = function (mc, big) {
    var src = '/api/profile/skin/' + mc;
    return el('span', { class: 'mc-head' + (big ? ' big' : ''), 'aria-hidden': 'true' }, [el('img', { src: src, alt: '', decoding: 'async' }), el('img', { class: 'hat', src: src, alt: '', decoding: 'async' })]);
  };
  var avatarInto = function (box, url) {
    box.textContent = '';
    if (httpsOnly(url)) box.appendChild(el('img', { src: url, alt: '', referrerpolicy: 'no-referrer' }));
    else box.innerHTML = '<svg class="ico" aria-hidden="true"><use href="#i-user"/></svg>';
  };
  var pill = function (text, kind, icon) {
    var node = el('span', { class: 'pill' + (kind ? ' ' + kind : '') });
    if (icon) node.innerHTML = '<svg class="ico" aria-hidden="true"><use href="#i-' + icon + '"/></svg>';
    node.appendChild(document.createTextNode(text));
    return node;
  };
  var signOut = function () {
    post('/api/shop/logout', {}).then(function () { location.href = '/'; }, function () { toast('Nie udało się wylogować. Spróbuj ponownie.', true); });
  };

  /**
   * „Panel twórcy” on /profil: the player's own creator code(s) – purchases, people, młotki earned, the last 30 days as
   * bars, the newest purchases (src/web/creators.js). Hidden for everybody who has no creator code.
   */
  var creatorPicked = '';
  var showCreator = function (panel) {
    var box = $('creator-panel');
    if (!box) return;
    box.hidden = !panel;
    if (!panel) return;
    var number = function (n) { try { return Number(n).toLocaleString('pl-PL'); } catch (e) { return String(n); } };
    var c = panel.codes.filter(function (x) { return x.code === creatorPicked; })[0] || panel.codes[0];
    $('creator-sub').textContent = (panel.name ? 'Cześć, ' + panel.name + '! ' : '') + 'Widzisz go tylko Ty.';
    $('creator-wallet').hidden = !panel.account;
    if (panel.account) {
      $('creator-wallet-sum').textContent = number(panel.account.hammers);
      $('creator-wallet-nick').textContent = 'masz teraz' + (panel.account.nick ? ' · ' + panel.account.nick : '');
    }
    // more codes: one shown at a time
    var tabs = $('creator-codes');
    tabs.textContent = '';
    tabs.hidden = panel.codes.length < 2;
    panel.codes.forEach(function (x) {
      var b = el('button', { type: 'button', class: 'theme-pick', 'aria-pressed': String(x === c) }, [x.code]);
      b.addEventListener('click', function () { creatorPicked = x.code; showCreator(panel); });
      tabs.appendChild(b);
    });
    $('creator-code').textContent = c.code;
    var pills = $('creator-pills');
    pills.textContent = '';
    pills.appendChild(pill(c.stateName, c.state === 'on' ? 'ok' : 'bad'));
    if (c.label) pills.appendChild(pill(c.label + ' dla widzów', 'gold'));
    if (c.expiresAt) pills.appendChild(pill('ważny do ' + dayText(c.expiresAt)));
    if (c.left !== null) pills.appendChild(pill('zostało użyć: ' + number(c.left)));
    var copier = function (button, text, said) {
      button.onclick = function () { copyText(text, function () { toast(said); }, function () { window.prompt('Skopiuj:', text); }); };
    };
    copier($('creator-copy'), c.code, 'Kod ' + c.code + ' skopiowany.');
    copier($('creator-link'), c.link, 'Link skopiowany – otwiera Hammer+ z Twoim kodem już wpisanym.');
    // the numbers
    var stats = $('creator-stats');
    stats.textContent = '';
    var tile = function (value, label, note, coin) {
      stats.appendChild(el('li', { class: coin ? 'coin' : '' }, [el('span', { text: label }), el('b', {}, [number(value), coin ? el('i', { class: 'mlotek', 'aria-label': 'młotków' }) : null].filter(Boolean)), note ? el('small', { text: note }) : null].filter(Boolean)));
    };
    tile(c.earned, 'Zarobione młotki', c.fromSupport ? number(c.fromCode) + ' z kodu + ' + number(c.fromSupport) + ' ze „Wspieraj twórcę”' : c.reward || c.support ? 'od początku' : 'ten kod nie daje młotków', true);
    tile(c.buys, 'Zakupy z kodem', 'Hammer+, paczki młotków i oferty');
    tile(c.people, 'Osoby', !c.people ? 'nikt jeszcze nie użył kodu' : c.people === 1 ? 'jedna osoba użyła kodu' : 'tyle różnych osób użyło kodu');
    if (c.support) tile(c.support.now, 'Wspierają Cię teraz', 'zakupy w Sklepie od początku: ' + number(c.support.buys));
    // the bars: młotki a day – or purchases, when the code pays none
    var byHammers = c.days.some(function (d) { return d.hammers > 0; }) || Boolean(c.reward || c.support);
    var valueOf = function (d) { return byHammers ? d.hammers : d.buys; };
    var total = c.days.reduce(function (s, d) { return s + valueOf(d); }, 0);
    var buys = c.days.reduce(function (s, d) { return s + d.buys; }, 0);
    var most = Math.max.apply(null, c.days.map(valueOf));
    // a round top of the scale: 1, 2 or 5 and noughts
    var top = 1;
    for (var step = 1; top < most; step *= 10) [1, 2, 5, 10].some(function (k) { top = k * step; return top >= most; });
    var dayName = function (day) { try { return new Date(day + 'T12:00:00Z').toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', timeZone: 'UTC' }); } catch (e) { return day; } };
    var words = function (d) { return number(d.buys) + ' ' + pl(d.buys, 'zakup', 'zakupy', 'zakupów') + (byHammers ? ' · ' + number(d.hammers) + ' ' + pl(d.hammers, 'młotek', 'młotki', 'młotków') : ''); };
    $('creator-chart-title').textContent = byHammers ? 'Młotki w ostatnich 30 dniach' : 'Zakupy w ostatnich 30 dniach';
    $('creator-chart-sum').textContent = byHammers ? 'razem ' + number(total) + ' ' + pl(total, 'młotek', 'młotki', 'młotków') + ' z ' + number(buys) + ' ' + pl(buys, 'zakupu', 'zakupów', 'zakupów') : 'razem ' + number(total);
    var chart = $('creator-chart');
    chart.textContent = '';
    chart.setAttribute('aria-label', $('creator-chart-title').textContent + ': ' + $('creator-chart-sum').textContent + '. Dokładne liczby są w tabeli niżej.');
    chart.classList.toggle('empty', !total);
    [top, top / 2].forEach(function (v) {
      if (!total || v % 1) return; // (a scale up to one purchase has no half)
      var line = el('span', { class: 'cchart-line' }, [el('i', { text: number(v) })]);
      line.style.setProperty('--at', String(v / top));
      chart.appendChild(line);
    });
    var tip = el('span', { class: 'cchart-tip', hidden: 'hidden' });
    var bars = el('span', { class: 'cchart-bars' });
    c.days.forEach(function (d, i) {
      var bar = el('span', { class: 'cchart-col' + (valueOf(d) ? '' : ' none') }, [el('i')]);
      bar.style.setProperty('--v', String(valueOf(d) / top));
      var show = function () {
        tip.textContent = '';
        tip.appendChild(el('b', { text: dayName(d.day) }));
        tip.appendChild(document.createTextNode(words(d)));
        tip.style.setProperty('--x', String((i + 0.5) / c.days.length));
        tip.classList.toggle('left', i > c.days.length * 0.66);
        tip.classList.toggle('right', i < c.days.length * 0.33);
        tip.hidden = false;
      };
      bar.addEventListener('pointerenter', show);
      bar.addEventListener('click', show);
      bars.appendChild(bar);
    });
    bars.addEventListener('pointerleave', function () { tip.hidden = true; });
    chart.appendChild(bars);
    chart.appendChild(tip);
    var axis = el('span', { class: 'cchart-axis' });
    [0, Math.floor(c.days.length / 2), c.days.length - 1].forEach(function (i) { axis.appendChild(el('span', { text: i === c.days.length - 1 ? 'dziś' : dayName(c.days[i].day) })); });
    chart.appendChild(axis);
    if (!total) chart.appendChild(el('span', { class: 'cchart-none', text: 'W ostatnich 30 dniach nikt jeszcze nie kupił z Twoim kodem. Wrzuć link pod film albo na czat streama.' }));
    var rows = $('creator-rows');
    rows.textContent = '';
    c.days.slice().reverse().forEach(function (d) {
      if (d.buys || d.hammers) rows.appendChild(el('tr', {}, [el('td', { text: dayName(d.day) }), el('td', { text: number(d.buys) }), el('td', { text: number(d.hammers) })]));
    });
    document.querySelector('.creator-table').hidden = !rows.children.length;
    var recent = $('creator-recent');
    recent.textContent = '';
    c.recent.forEach(function (u) {
      recent.appendChild(el('li', {}, [el('span', {}, [el('b', { text: u.what }), el('small', { text: dayText(u.at) })]), u.hammers ? el('span', { class: 'plus' }, ['+' + number(u.hammers) + ' ', el('i', { class: 'mlotek', 'aria-label': 'młotków' })]) : null].filter(Boolean)));
    });
    if (!c.recent.length) recent.appendChild(el('li', { class: 'none', text: 'Jeszcze żadnych. Pierwszy zakup zobaczysz tutaj od razu.' }));
    var how = $('creator-how');
    how.textContent = '';
    var line = function (text) { how.appendChild(el('li', { text: text })); };
    if (c.discounts.length) line('Zniżka dla widzów: ' + c.discounts.map(function (d) { return d.name + ' ' + d.label; }).join(', ') + '.');
    else if (c.label) line('Zniżka dla widzów: ' + c.label + ' na Hammer+, paczki młotków i oferty – na stronie i w Sklepie launchera.');
    if (c.reward) line('Dla Ciebie: ' + c.reward + '. Młotki trafiają na Twoje konto Minecraft od razu po zakupie.');
    if (c.support) line('„Wspieraj twórcę”: gracz wpisuje Twój kod w Sklepie launchera i przez ' + c.support.days + ' ' + dayWord(c.support.days) + ' dostajesz ' + c.support.percent + '% młotków z każdego jego zakupu. On płaci tyle samo.');
    line('Nie pokazujemy, kto kupił – tylko ile osób i kiedy.');
  };

  var profileBox = $('profile-page');
  if (profileBox) {
    var profileData = null;
    // Back from /profil/polacz: say what was linked, once (the address loses it, so a refresh does not say it again)
    var justLinked = String(params.get('polaczono') || '').replace(/[^\w]/g, '').slice(0, 16);
    if (params.has('polaczono')) {
      try { history.replaceState(null, '', '/profil'); } catch (e) { /* an old browser keeps the address */ }
      toast(justLinked ? 'Połączono konto ' + justLinked + ' z Twoim Discordem.' : 'Konto jest połączone z Twoim Discordem.');
    }
    var aboutBox = $('profile-about');
    var aboutLeft = function () {
      var max = (profileData && profileData.limits && profileData.limits.about) || 200;
      var left = max - aboutBox.value.length;
      $('profile-about-left').textContent = left >= 0 ? left + ' ' + pl(left, 'znak został', 'znaki zostały', 'znaków zostało') : 'Za długo o ' + -left + ' ' + pl(-left, 'znak', 'znaki', 'znaków');
      $('profile-about-left').classList.toggle('bad', left < 0);
    };
    var showProfile = function (data, keepForm) {
      profileData = data;
      $('profile-wait').hidden = true;
      $('profile-out').hidden = true;
      $('profile-in').hidden = false;
      avatarInto($('profile-avatar'), data.user.avatar);
      $('profile-name').textContent = data.user.name || 'Gracz';
      var badges = $('profile-badges');
      badges.textContent = '';
      var plusOn = data.accounts.some(function (a) { return a.plus; });
      if (plusOn) badges.appendChild(pill('Hammer+', 'gold', 'crown'));
      if (data.totals.wins) badges.appendChild(pill(data.totals.wins === 1 ? 'Zwycięzca konkursu' : 'Zwycięstwa w konkursach: ' + data.totals.wins, '', 'spark'));
      if (data.totals.fps) badges.appendChild(pill('W rankingu FPS', '', 'gauge'));
      if (!data.accounts.length) badges.appendChild(pill('Bez połączonego konta', ''));
      badges.hidden = !badges.children.length;
      // the numbers of all the linked accounts together
      $('profile-time').textContent = hoursText(data.totals.playtime);
      $('profile-fps').textContent = data.totals.fps ? data.totals.fps.avg + ' FPS' : '—';
      $('profile-gpu').textContent = data.totals.fps ? data.totals.fps.gpu || '' : '';
      $('profile-pics').textContent = String(data.totals.pictures);
      $('profile-friends').textContent = String(data.totals.friends);
      showCreator(data.creator || null);
      // the accounts
      var list = $('profile-accounts');
      list.textContent = '';
      data.accounts.forEach(function (a) {
        var info = el('div', { class: 'profile-account-text' }, [el('b', { text: a.name || 'gracz' })]);
        var line = [];
        if (a.plus) line.push(a.plus.until ? 'Hammer+ do ' + dayText(a.plus.until) : 'Hammer+ na zawsze');
        line.push('czas gry: ' + hoursText(a.stats.playtime));
        if (a.stats.fps) line.push('FPS: ' + a.stats.fps.avg);
        info.appendChild(el('small', { text: line.join(' · ') }));
        if (a.blocked) info.appendChild(el('small', { class: 'bad', text: 'Konto zablokowane w społeczności – nie ma profilu publicznego.' }));
        var acts = el('div', { class: 'acts' });
        if (data.settings.public && !a.blocked) acts.appendChild(el('a', { class: 'btn small ghost', href: '/u/' + encodeURIComponent(a.name) }, ['Profil publiczny']));
        var off = el('button', { class: 'btn small ghost', type: 'button' }, ['Odłącz']);
        off.addEventListener('click', function () {
          if (!window.confirm('Odłączyć konto ' + a.name + ' od Twojego Discorda? Połączysz je znowu z Hammer Launchera.')) return;
          off.disabled = true;
          api('/api/profile/accounts/' + a.mc, { method: 'DELETE', headers: { accept: 'application/json' } }).then(function (next) {
            toast('Odłączono konto ' + a.name + '.');
            showProfile(next, true);
          }, function (err) { off.disabled = false; toast(err.message, true); });
        });
        acts.appendChild(off);
        list.appendChild(el('li', { class: 'profile-account' }, [mcHead(a.mc), info, acts]));
      });
      $('profile-count').textContent = data.accounts.length + ' z ' + data.max;
      $('profile-how').hidden = data.accounts.length >= data.max;
      $('profile-how-title').textContent = data.accounts.length ? 'Masz jeszcze jedno konto? Połącz je tak samo' : 'Połącz swoje konto Minecraft';
      // the form – not when only the accounts changed (what is being typed stays)
      if (!keepForm) {
        aboutBox.value = data.settings.about || '';
        $('profile-public').checked = data.settings.public;
        $('profile-discord').checked = data.settings.showDiscord;
        aboutLeft();
      }
      // contest prizes
      var prizes = $('profile-prize-list');
      prizes.textContent = '';
      (data.prizes || []).forEach(function (p) {
        var item = el('li', { class: 'profile-prize' }, [
          el('b', { text: p.place + '. miejsce – ' + p.title }),
          el('small', { text: '+' + p.days + ' ' + dayWord(p.days) + ' Hammer+ na koncie ' + (p.name || 'Minecraft') + (p.until === 0 ? ' · Hammer+ na zawsze' : p.until ? ' · ważny do ' + dayText(p.until) : !p.granted ? ' · nagroda czeka na wydanie' : ' · wygasł') }),
        ]);
        if (p.code) {
          var codeBox = el('div', { class: 'ref-link' }, [el('input', { type: 'text', readonly: 'readonly', value: p.code, 'aria-label': 'Kod Hammer+', spellcheck: 'false' })]);
          var copy = el('button', { class: 'btn small gold', type: 'button' }, ['Kopiuj kod']);
          copy.addEventListener('click', function () {
            var input = codeBox.querySelector('input');
            copyText(p.code, function () { toast('Kod skopiowany. Wklej go w Hammer Launcherze: Sklep → „Hammer+ i młotki” → „Mam kod”.'); }, function () { input.select(); toast('Zaznaczyłem kod – skopiuj go (Ctrl+C).'); });
          });
          codeBox.appendChild(copy);
          item.appendChild(codeBox);
        }
        prizes.appendChild(item);
      });
      $('profile-prizes').hidden = !prizes.children.length;
      // screenshots
      var grid = $('profile-shot-grid');
      grid.textContent = '';
      (data.pictures || []).forEach(function (p) {
        grid.appendChild(el('a', { class: 'profile-shot', href: p.url, target: '_blank', rel: 'noopener' }, [
          el('img', { src: p.url, alt: p.title, loading: 'lazy', width: String(p.width || 16), height: String(p.height || 9) }),
          el('span', { text: p.title + (data.accounts.length > 1 ? ' · ' + p.name : '') }),
        ]));
      });
      $('profile-shots').hidden = !grid.children.length;
    };
    api('/api/profile/me').then(function (data) {
      if (data.user) return showProfile(data);
      $('profile-wait').hidden = true;
      $('profile-out').hidden = false;
    }, function (err) {
      $('profile-wait').hidden = true;
      if (err.status === 401) $('profile-out').hidden = false;
      else {
        $('profile-wait').hidden = false;
        $('profile-wait').className = 'notice bad';
        $('profile-wait').textContent = err.message;
      }
    });
    aboutBox.addEventListener('input', aboutLeft);
    $('profile-logout').addEventListener('click', function () { if (window.confirm('Wylogować się z ' + location.host + '?')) signOut(); });
    $('profile-form').addEventListener('submit', function (event) {
      event.preventDefault();
      var save = $('profile-save');
      var error = $('profile-error');
      error.hidden = true;
      save.disabled = true;
      api('/api/profile/me', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ about: aboutBox.value, public: $('profile-public').checked, showDiscord: $('profile-discord').checked }),
      }).then(function (data) {
        save.disabled = false;
        showProfile(data);
        toast('Zapisano profil.');
      }, function (err) {
        save.disabled = false;
        error.textContent = err.message;
        error.hidden = false;
      });
    });
  }

  var linkBox = $('link-page');
  if (linkBox) {
    var linkCode = String(params.get('kod') || '').trim().toLowerCase();
    var codeOk = /^[a-hjkmnp-z2-9]{12}$/.test(linkCode);
    var linkStep = function (which) {
      ['link-wait', 'link-out', 'link-ask', 'link-bad'].forEach(function (id) { $(id).hidden = id !== which; });
    };
    var linkBad = function (message) {
      $('link-bad-text').textContent = message;
      linkStep('link-bad');
    };
    // Signing in comes back to this page – with the code (the server checks it: src/web/server.js authStart).
    var signInHref = '/api/shop/auth/start?next=polacz' + (codeOk ? '&kod=' + linkCode : '');
    $('link-login').href = signInHref;
    if ($('login')) $('login').href = signInHref;
    var linkTimer = null;
    var showLeft = function (until) {
      clearInterval(linkTimer);
      var tick = function () {
        var left = Math.max(0, Math.round((until - Date.now()) / 60000));
        $('link-left').textContent = left > 0 ? left + ' min' : 'chwilę';
      };
      tick();
      linkTimer = setInterval(tick, 15000);
    };
    // Linked (now or before) → straight on to the profile; the profile page says what was linked.
    var toProfile = function (name) { location.replace('/profil' + (name ? '?polaczono=' + encodeURIComponent(name) : '')); };
    if (!codeOk) linkBad('W tym adresie nie ma kodu połączenia albo jest niepełny. W Hammer Launcherze kliknij „Zobacz swój profil” – otworzy się właściwy link.');
    else {
      api('/api/profile/link?kod=' + linkCode).then(function (data) {
        if (!data.signedIn) return linkStep('link-out');
        if (data.state !== 'ok') return linkBad(data.message || 'Ten link do połączenia nie działa.');
        if (data.already) return toProfile('');
        // The same computer as the launcher and nothing to move: linked without asking (src/web/profiles.js)
        if (data.auto) {
          $('link-wait').textContent = 'Łączę konto ' + (data.account.name || 'Minecraft') + ' z Twoim Discordem…';
          return post('/api/profile/link', { kod: linkCode }).then(function (done) { toProfile(done.linked.name || data.account.name); }, function (err) {
            if (err.status === 410) return linkBad(err.message);
            linkBad(err.message || 'Nie udało się połączyć konta. Spróbuj jeszcze raz z Hammer Launchera.');
          });
        }
        var headBox = $('link-mc-head');
        headBox.textContent = '';
        headBox.appendChild(mcHead(data.account.mc, true));
        avatarInto($('link-avatar'), data.you.avatar);
        $('link-mc').textContent = data.account.name || 'gracz';
        $('link-you').textContent = data.you.name || 'Discord';
        $('link-moving').hidden = !data.moving;
        $('link-full').hidden = !data.full;
        showLeft(data.until);
        linkStep('link-ask');
      }, function (err) { linkBad(err.message); });
      $('link-yes').addEventListener('click', function () {
        var yes = $('link-yes');
        var error = $('link-error');
        error.hidden = true;
        yes.disabled = true;
        post('/api/profile/link', { kod: linkCode }).then(function (done) {
          clearInterval(linkTimer);
          toProfile(done.linked.name);
        }, function (err) {
          yes.disabled = false;
          if (err.status === 410) return linkBad(err.message);
          error.textContent = err.message;
          error.hidden = false;
        });
      });
    }
  }

  // ── „Głosowanie” (/glosowanie) – src/web/polls.js ──
  var voteBox = $('vote-page');
  if (voteBox) {
    var voteNow = null; // the voting that runs, as the server sent it
    var voteChosen = []; // what is ticked now
    var voteEditing = false; // „Zmień głos”: the list to tick instead of the results
    var voteClock = null;
    var voteSignedIn = false;
    var VOTE_KEEP = 'hs_vote'; // what was ticked before the Discord sign-in
    var voteKept = function (id) { try { var kept = JSON.parse(sessionStorage.getItem(VOTE_KEEP) || 'null'); return kept && kept.poll === id && Array.isArray(kept.picks) ? kept.picks : []; } catch (e) { return []; } };
    var voteKeep = function (value) { try { if (value) sessionStorage.setItem(VOTE_KEEP, JSON.stringify(value)); else sessionStorage.removeItem(VOTE_KEEP); } catch (e) { /* a private window without storage */ } };
    var votePeople = function (n) { return n + ' ' + pl(n, 'osoba zagłosowała', 'osoby zagłosowały', 'osób zagłosowało'); };
    var voteStates = function (o) { return o.state ? pill(o.stateName, o.state === 'done' ? 'ok' : 'gold', o.state === 'done' ? 'check' : 'bolt') : null; };
    var voteCard = function (o, tag, props, extra, mine) {
      var tags = [mine ? pill('Twój głos', 'gold', 'check') : null, o.area ? pill(o.area) : null, voteStates(o)].filter(Boolean);
      return el(tag, props, [
        el('span', { class: 'vote-icon', 'aria-hidden': 'true', text: o.icon }),
        el('span', { class: 'vote-option-text' }, [el('b', { text: o.title }), o.text ? el('span', { text: o.text }) : null, tags.length ? el('span', { class: 'profile-pills' }, tags) : null]),
      ].concat(extra));
    };
    var voteResult = function (o, mine) {
      var bar = el('span', { class: 'vote-fill' });
      bar.style.setProperty('--p', String(o.percent / 100));
      return voteCard(o, 'div', { class: 'vote-option result' + (mine ? ' mine' : '') + (o.first ? ' first' : '') }, [
        el('span', { class: 'vote-score' }, [el('b', { text: o.percent + '%' }), el('small', { text: o.votes + ' ' + pl(o.votes, 'głos', 'głosy', 'głosów') })]),
        el('span', { class: 'vote-track', 'aria-hidden': 'true' }, [bar]),
      ], mine);
    };
    var voteTick = function () {
      if (!voteNow || !voteNow.end) return;
      var left = voteNow.end - Date.now();
      var s = Math.max(0, Math.floor(left / 1000));
      var d = Math.floor(s / 86400);
      var two = function (n) { return (n < 10 ? '0' : '') + n; };
      $('vote-clock').textContent = (d ? d + ' ' + dayWord(d) + ' ' : '') + two(Math.floor((s % 86400) / 3600)) + ':' + two(Math.floor((s % 3600) / 60)) + ':' + two(s % 60);
      if (left <= 0) { clearInterval(voteClock); voteClock = null; setTimeout(loadVote, 1500); }
    };
    var drawVote = function () {
      var p = voteNow;
      var picking = !p.results || voteEditing;
      var box = $('vote-options');
      var focused = document.activeElement && document.activeElement.getAttribute('data-option');
      box.textContent = '';
      box.classList.toggle('results', !picking);
      p.options.forEach(function (o) {
        if (!picking) return box.appendChild(voteResult(o, p.mine.indexOf(o.id) >= 0));
        var on = voteChosen.indexOf(o.id) >= 0;
        var b = voteCard(o, 'button', { type: 'button', class: 'vote-option', 'aria-pressed': String(on), 'data-option': o.id }, [el('span', { class: 'vote-check', 'aria-hidden': 'true' })]);
        b.addEventListener('click', function () {
          if (on) voteChosen = voteChosen.filter(function (id) { return id !== o.id; });
          else if (p.picks === 1) voteChosen = [o.id];
          else if (voteChosen.length < p.picks) voteChosen = voteChosen.concat(o.id);
          else return toast('Możesz wybrać najwyżej ' + p.picks + ' – odznacz coś, żeby zmienić zdanie.', true);
          drawVote();
        });
        box.appendChild(b);
        if (focused === o.id) b.focus();
      });
      $('vote-change').hidden = picking;
      $('vote-cancel').hidden = !(picking && p.results);
      $('vote-send').hidden = !picking;
      $('vote-send').textContent = voteSignedIn ? (p.results ? 'Zapisz zmianę' : 'Oddaj głos') : 'Zaloguj się przez Discord i zagłosuj';
      $('vote-send').disabled = !voteChosen.length;
      $('vote-hint').textContent = !picking ? 'Dzięki za głos! Tak głosują gracze.' : p.picks === 1 ? (voteChosen.length ? 'Wybrane – teraz oddaj głos.' : 'Wybierz jeden pomysł. Wyniki zobaczysz po oddaniu głosu.')
        : voteChosen.length ? 'Wybrane: ' + voteChosen.length + ' z ' + p.picks + '.' : 'Wybierz najwyżej ' + p.picks + ' ' + pl(p.picks, 'pomysł', 'pomysły', 'pomysłów') + '. Wyniki zobaczysz po oddaniu głosu.';
    };
    var showVote = function (data) {
      voteSignedIn = data.signedIn;
      voteNow = data.poll;
      $('vote-wait').hidden = true;
      $('vote-now').hidden = !voteNow;
      $('vote-none').hidden = Boolean(voteNow);
      clearInterval(voteClock);
      if (voteNow) {
        var p = voteNow;
        voteEditing = false;
        voteChosen = p.mine.length ? p.mine.slice() : voteKept(p.id).filter(function (id) { return p.options.some(function (o) { return o.id === id; }); }).slice(0, p.picks);
        $('vote-title').textContent = p.title;
        $('vote-text').textContent = p.text;
        $('vote-text').hidden = !p.text;
        var pills = $('vote-pills');
        pills.textContent = '';
        pills.appendChild(pill('Trwa', 'ok'));
        pills.appendChild(pill(p.people ? votePeople(p.people) : 'Zagłosuj jako pierwszy'));
        if (p.picks > 1) pills.appendChild(pill('do ' + p.picks + ' ' + pl(p.picks, 'wyboru', 'wyborów', 'wyborów') + ' na osobę'));
        $('vote-clock-box').hidden = !p.end;
        if (p.end) { voteTick(); voteClock = setInterval(voteTick, 1000); }
        drawVote();
      }
      var past = $('vote-past-list');
      past.textContent = '';
      data.past.forEach(function (p) {
        past.appendChild(el('article', { class: 'vote-past-item' }, [
          el('header', {}, [el('h3', { text: p.title }), el('small', { text: 'do ' + dayText(p.end) + ' · ' + votePeople(p.people) })]),
          el('div', { class: 'vote-options results' }, p.options.slice(0, 3).map(function (o) { return voteResult(o, p.mine.indexOf(o.id) >= 0); })),
        ]));
      });
      $('vote-past').hidden = !data.past.length;
    };
    var loadVote = function () {
      return api('/api/vote').then(showVote, function (err) {
        $('vote-wait').hidden = false;
        $('vote-wait').className = 'notice bad';
        $('vote-wait').textContent = err.message;
      });
    };
    $('vote-send').addEventListener('click', function () {
      if (!voteChosen.length) return;
      if (!voteSignedIn) { voteKeep({ poll: voteNow.id, picks: voteChosen }); location.href = signInHere; return; }
      var button = this;
      button.disabled = true;
      post('/api/vote', { poll: voteNow.id, picks: voteChosen }).then(function (data) { voteKeep(null); toast('Głos zapisany – dzięki!'); showVote(data); }, function (err) { toast(err.message, true); button.disabled = false; if (err.status === 409 || err.status === 404) loadVote(); });
    });
    $('vote-change').addEventListener('click', function () { voteEditing = true; voteChosen = voteNow.mine.slice(); drawVote(); });
    $('vote-cancel').addEventListener('click', function () { voteEditing = false; voteChosen = voteNow.mine.slice(); drawVote(); });
    loadVote();
  }

  // ── „Konkurs na zrzut ekranu” (/konkurs) – src/web/contests.js ──
  var contestBox = $('contest-page');
  if (contestBox) {
    var contestNow = null;
    var contestClock = null;
    var contestView = $('contest-view');
    var votesText = function (n) { return n + ' ' + pl(n, 'głos', 'głosy', 'głosów'); };
    var leftText = function (ms) {
      var s = Math.max(0, Math.floor(ms / 1000));
      var d = Math.floor(s / 86400);
      var h = Math.floor((s % 86400) / 3600);
      var m = Math.floor((s % 3600) / 60);
      var pad = function (n) { return (n < 10 ? '0' : '') + n; };
      return (d ? d + ' ' + dayWord(d) + ' ' : '') + pad(h) + ':' + pad(m) + ':' + pad(s % 60);
    };
    var whenText = function (ms) { try { return new Date(ms).toLocaleString('pl-PL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };
    var zoom = function (e) {
      $('contest-view-img').src = e.url;
      $('contest-view-img').alt = e.title;
      $('contest-view-cap').textContent = '';
      $('contest-view-cap').appendChild(el('b', { text: e.title }));
      $('contest-view-cap').appendChild(document.createTextNode(' · ' + (e.name || 'gracz') + (typeof e.votes === 'number' ? ' · ' + votesText(e.votes) : '')));
      if (contestView.showModal) contestView.showModal();
    };
    $('contest-close').addEventListener('click', function () { contestView.close(); });
    contestView.addEventListener('click', function (event) { if (event.target === contestView) contestView.close(); });

    var contestSend = function (request, done) {
      return request.then(function (data) { if (done) toast(done); showContest(data); }, function (err) { toast(err.message, true); loadContest(); });
    };
    var vote = function (c, entry) { return contestSend(post('/api/contest/vote', { contest: c.id, entry: entry ? entry.id : null }), entry ? 'Oddano głos na „' + entry.title + '”.' : 'Cofnięto głos.'); };

    var tick = function () {
      var c = contestNow;
      if (!c) return;
      var target = c.state === 'upcoming' ? c.start : c.end;
      if (c.state === 'running' || c.state === 'upcoming') {
        var left = target - Date.now();
        $('contest-clock-label').textContent = c.state === 'upcoming' ? 'Start za' : 'Do końca głosowania';
        $('contest-clock').textContent = leftText(left);
        if (left <= 0) { clearInterval(contestClock); contestClock = null; setTimeout(loadContest, 1500); }
      } else {
        $('contest-clock-label').textContent = 'Zakończony';
        $('contest-clock').textContent = whenText(c.end);
      }
    };

    var showMe = function (c, me) {
      var box = $('contest-me');
      box.textContent = '';
      var say = function (text, cls) { box.appendChild(el('p', { class: cls || 'soft', text: text })); };
      if (c.state === 'settled' || c.state === 'ended') {
        say(c.state === 'settled' ? 'Konkurs rozstrzygnięty – dzięki za wszystkie zrzuty i głosy!' : 'Głosowanie zakończone. Zwycięzców ogłosimy wkrótce.');
        return;
      }
      if (!me) {
        say(c.state === 'upcoming' ? 'Zaloguj się przez Discord – gdy konkurs ruszy, zgłosisz swój zrzut i zagłosujesz.' : 'Zaloguj się przez Discord, żeby zgłosić swój zrzut i głosować.');
        box.appendChild(el('div', {}, [el('a', { class: 'btn primary', href: '/api/shop/auth/start?next=konkurs' }, ['Zaloguj się przez Discord'])]));
        return;
      }
      if (!me.linked) {
        say('Żeby głosować i zgłosić zrzut, połącz swoje konto Minecraft z Discordem: w Hammer Launcherze (Ustawienia) kliknij „Zobacz swój profil”.');
        box.appendChild(el('div', {}, [el('a', { class: 'btn ghost', href: '/profil' }, ['Przejdź do „Mój profil”'])]));
        return;
      }
      if (c.state === 'upcoming') { say('Konkurs jeszcze się nie zaczął – wróć, gdy ruszy, i zgłoś swój najlepszy zrzut.'); return; }
      if (me.entered.length) say('Twoje zgłoszenie: ' + me.entered.join(', ') + '. Powodzenia!', 'notice ok');
      if (me.pictures.length) {
        box.appendChild(el('h3', { text: me.entered.length ? 'Zgłoś zrzut z innego konta' : 'Wybierz swój zrzut do konkursu' }));
        var picks = el('div', { class: 'contest-picks' });
        me.pictures.forEach(function (p) {
          var b = el('button', { type: 'button', class: 'contest-pick', 'aria-label': 'Zgłoś „' + p.title + '”' }, [
            el('img', { src: p.url, alt: '', loading: 'lazy' }),
            el('span', {}, [el('b', { text: p.title }), el('small', { text: p.name })]),
          ]);
          b.addEventListener('click', function () {
            if (!window.confirm('Zgłosić „' + p.title + '” (konto ' + p.name + ') do konkursu? Jedno konto może mieć jedno zgłoszenie.')) return;
            b.disabled = true;
            contestSend(post('/api/contest/entry', { contest: c.id, picture: p.id }), 'Zgłoszono „' + p.title + '”. Powodzenia!');
          });
          picks.appendChild(b);
        });
        box.appendChild(picks);
      } else if (!me.entered.length) {
        say('Nie masz jeszcze zatwierdzonych zrzutów w galerii. W Hammer Launcherze otwórz Galerię i kliknij „Wyślij do galerii graczy” – gdy zespół go zatwierdzi, zgłosisz go tutaj.');
      }
      say(me.vote ? 'Twój głos jest oddany – możesz go zmienić do końca konkursu.' : 'Masz jeden głos – kliknij „Głosuj” pod zrzutem, który podoba Ci się najbardziej.', 'muted small');
    };

    var showContest = function (data) {
      $('contest-wait').hidden = true;
      var c = data.current;
      contestNow = c;
      $('contest-now').hidden = !c;
      $('contest-none').hidden = Boolean(c);
      if (c) {
        var labels = { running: ['Trwa', 'ok'], upcoming: ['Wkrótce', 'gold'], ended: ['Głosowanie zakończone', 'warn'], settled: ['Wyniki', 'gold'] };
        $('contest-state').textContent = labels[c.state][0];
        $('contest-state').className = 'pill ' + labels[c.state][1];
        $('contest-title').textContent = c.title;
        $('contest-desc').textContent = c.description || '';
        var prizes = $('contest-prizes');
        prizes.textContent = '';
        [c.prize.first, c.prize.second, c.prize.third].forEach(function (d, i) {
          if (d) prizes.appendChild(el('li', {}, [el('span', { class: 'contest-place p' + (i + 1), text: String(i + 1) }), el('span', {}, [el('b', { text: '+' + d + ' ' + dayWord(d) }), ' Hammer+'])]));
        });
        prizes.hidden = !prizes.children.length;
        showMe(c, data.me);
        // the winners
        var winners = $('contest-winner-list');
        winners.textContent = '';
        c.winners.forEach(function (w) {
          var card = el('li', { class: 'contest-winner p' + w.place }, [el('span', { class: 'contest-place p' + w.place, text: String(w.place) })]);
          if (w.url) {
            var pic = el('button', { type: 'button', class: 'contest-zoom', 'aria-label': 'Powiększ „' + (w.title || 'zrzut') + '”' }, [el('img', { src: w.url, alt: w.title || '', loading: 'lazy' })]);
            pic.addEventListener('click', function () { zoom({ url: w.url, title: w.title || 'Zrzut', name: w.name, votes: w.votes }); });
            card.appendChild(pic);
          }
          card.appendChild(el('div', { class: 'contest-winner-text' }, [el('b', { text: w.name }), el('small', { text: (w.title ? '„' + w.title + '” · ' : '') + votesText(w.votes) + (w.days ? ' · +' + w.days + ' ' + dayWord(w.days) + ' Hammer+' : '') })]));
          winners.appendChild(card);
        });
        $('contest-winners').hidden = !winners.children.length;
        // the entries
        var grid = $('contest-entries');
        grid.textContent = '';
        var canVote = c.state === 'running' && data.me && data.me.canVote;
        c.entries.forEach(function (e) {
          var pic = el('button', { type: 'button', class: 'contest-zoom', 'aria-label': 'Powiększ „' + e.title + '”' }, [el('img', { src: e.url, alt: e.title, loading: 'lazy', width: String(e.width || 16), height: String(e.height || 9) })]);
          pic.addEventListener('click', function () { zoom(e); });
          var side = el('div', { class: 'contest-entry-act' });
          if (e.mine) {
            side.appendChild(el('span', { class: 'pill', text: 'Twój zrzut' }));
            if (c.state === 'running') {
              var out = el('button', { type: 'button', class: 'btn small ghost' }, ['Wycofaj']);
              out.addEventListener('click', function () {
                if (!window.confirm('Wycofać „' + e.title + '” z konkursu? Głosy na ten zrzut przepadną.')) return;
                out.disabled = true;
                contestSend(api('/api/contest/entry?contest=' + encodeURIComponent(c.id) + '&entry=' + encodeURIComponent(e.id), { method: 'DELETE', headers: { accept: 'application/json' } }), 'Wycofano zgłoszenie.');
              });
              side.appendChild(out);
            }
          } else if (canVote) {
            var b = el('button', { type: 'button', class: 'btn small ' + (e.voted ? 'gold' : 'ghost'), 'aria-pressed': e.voted ? 'true' : 'false' }, [e.voted ? 'Twój głos ✓' : 'Głosuj']);
            if (e.voted) b.setAttribute('title', 'Kliknij, żeby cofnąć głos');
            b.addEventListener('click', function () { b.disabled = true; vote(c, e.voted ? null : e); });
            side.appendChild(b);
          }
          grid.appendChild(el('article', { class: 'contest-entry' + (e.voted ? ' voted' : '') }, [
            pic,
            el('div', { class: 'contest-entry-body' }, [
              el('div', { class: 'contest-entry-text' }, [el('b', { text: e.title }), el('small', { text: e.name + ' · ' + votesText(e.votes) })]),
              side,
            ]),
          ]));
        });
        $('contest-entries-title').textContent = c.state === 'settled' ? 'Wszystkie zgłoszenia' : 'Zgłoszone zrzuty';
        var none = $('contest-noentries');
        none.textContent = c.state === 'upcoming' ? 'Zgłoszenia ruszą razem z konkursem.' : c.state === 'running' ? 'Nie ma jeszcze zgłoszeń – Twój zrzut może być pierwszy!' : 'W tym konkursie nie było zgłoszeń.';
        none.hidden = c.entries.length > 0;
        tick();
        if (!contestClock && (c.state === 'running' || c.state === 'upcoming')) contestClock = setInterval(tick, 1000);
      }
      // past contests
      var past = $('contest-past-list');
      past.textContent = '';
      data.past.forEach(function (x) {
        var names = x.winners.map(function (w) { return w.place + '. ' + w.name + ' (' + votesText(w.votes) + ')'; }).join(' · ');
        past.appendChild(el('div', { class: 'contest-past-item' }, [el('b', { text: x.title }), el('small', { text: 'Zakończony ' + dayText(x.end) + (names ? ' · ' + names : ' · bez zwycięzców') })]));
      });
      $('contest-past').hidden = !past.children.length;
    };
    var loadContest = function () {
      return api('/api/contest').then(showContest, function (err) {
        $('contest-wait').className = 'notice bad';
        $('contest-wait').textContent = err.message;
        $('contest-wait').hidden = false;
      });
    };
    loadContest();
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && contestNow && contestNow.state === 'running') loadContest(); });
  }

  // ── „Klimaty”: one place in the game in ten moods – a click swaps the big picture (it comes only when asked for) ──
  all('[data-moods]').forEach(function (box) {
    var stage = box.querySelector('.mood-stage');
    var picture = box.querySelector('.mood-img');
    var caption = box.querySelector('.mood-caption');
    var moodPicks = Array.prototype.slice.call(box.querySelectorAll('.mood-pick'));
    var chosen = moodPicks.filter(function (p) { return p.getAttribute('aria-pressed') === 'true'; })[0] || moodPicks[0];
    var showMood = function (pick) {
      chosen = pick;
      moodPicks.forEach(function (p) { p.setAttribute('aria-pressed', String(p === pick)); });
      caption.textContent = '';
      caption.appendChild(el('b', { text: pick.querySelector('span').textContent }));
      caption.appendChild(el('span', { text: pick.getAttribute('data-text') }));
      var loader = new Image();
      loader.onload = function () {
        if (chosen !== pick) return; // another one was clicked meanwhile
        picture.src = loader.src;
        picture.alt = pick.getAttribute('data-alt');
        stage.classList.remove('swap');
        void stage.offsetWidth; // the swap animation starts again
        stage.classList.add('swap');
      };
      loader.src = pick.getAttribute('data-src');
    };
    // Until somebody picks one, the moods take turns while the strip is on screen (never with less motion).
    var turn = 0;
    var visible = false;
    var stop = function () { clearInterval(turn); turn = -1; };
    moodPicks.forEach(function (pick) {
      pick.addEventListener('click', function () { stop(); showMood(pick); });
    });
    if (watch && !calm) {
      box.addEventListener('pointerenter', function () { visible = false; });
      box.addEventListener('focusin', stop);
      new IntersectionObserver(function (entries) { visible = entries[0].isIntersecting; }, { threshold: 0.6 }).observe(stage);
      turn = setInterval(function () {
        if (!visible || document.hidden) return;
        var next = moodPicks[(moodPicks.indexOf(chosen) + 1) % moodPicks.length];
        if (next === moodPicks[0]) next = moodPicks[1] || next; // „Bez klimatu” only when clicked
        showMood(next);
      }, 3200);
      box.addEventListener('pointerleave', function () { if (turn !== -1) visible = true; });
    }
  });

  // ── „Sprawdź plik sam”: the installer's SHA-512 from the launcher's own update file, the command that prints it on
  //    Windows, and a field that compares what the visitor got. Nothing is sent anywhere. ──
  var verifyBox = $('verify-box');
  if (verifyBox) {
    var toHex = function (base64) {
      var bytes = atob(base64);
      var hex = '';
      for (var i = 0; i < bytes.length; i += 1) hex += ('0' + bytes.charCodeAt(i).toString(16)).slice(-2);
      return hex;
    };
    var copyButton = function (button, text) {
      button.addEventListener('click', function () {
        var done = function () { button.textContent = 'Skopiowano'; setTimeout(function () { button.textContent = 'Kopiuj'; }, 1600); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text()).then(done, function () {});
      });
    };
    // (asked only when the feed named a release – without one the address answers 404, an error in the console)
    showVerify = function () {
      showVerify = null;
      (release ? fetch('/updates/latest.yml', { credentials: 'omit' }).then(function (res) { return res.ok ? res.text() : ''; }) : Promise.resolve('')).then(function (yml) {
        var file = (/^path: (.+)$/m.exec(yml) || [])[1];
        var sum = (/^sha512: (.+)$/m.exec(yml) || [])[1];
        var hex = '';
        try { hex = sum ? toHex(sum.trim()) : ''; } catch (e) { hex = ''; }
        if (!file || hex.length !== 128) throw new Error('no release');
        file = file.trim();
        var command = '(Get-FileHash "$HOME\\Downloads\\' + file + '" -Algorithm SHA512).Hash';
        $('verify-file').textContent = file;
        $('verify-cmd').textContent = command;
        $('verify-hash').textContent = hex.toUpperCase();
        $('verify-alt-cmd').textContent = 'certutil -hashfile "%USERPROFILE%\\Downloads\\' + file + '" SHA512';
        copyButton($('verify-cmd-copy'), function () { return command; });
        copyButton($('verify-hash-copy'), function () { return hex.toUpperCase(); });
        var result = $('verify-result');
        var say = function (kind, text) { result.className = 'verify-result' + (kind ? ' ' + kind : ''); result.textContent = text; };
        $('verify-input').addEventListener('input', function () {
          var typed = this.value.toLowerCase().replace(/[^0-9a-f]/g, ' ');
          var joined = typed.replace(/ /g, '');
          var runs = typed.split(' ').filter(function (run) { return run.length >= 32; });
          if (!this.value.trim()) say('', '');
          else if (joined.indexOf(hex) !== -1) say('ok', '✔ Zgadza się. To dokładnie ten plik, który wystawiliśmy.');
          else if (runs.some(function (run) { return run.length === 64; }) && joined.length < 128) say('hint', 'To wygląda na SHA-256. Użyj polecenia z ramki wyżej – ma na końcu „-Algorithm SHA512”.');
          else if (joined.length >= 128) say('bad', '✖ Nie zgadza się. Nie uruchamiaj tego pliku – pobierz go jeszcze raz z tej strony i sprawdź ponownie. Jeśli znowu się nie zgodzi, napisz do nas.');
          else say('hint', 'Wklej cały wynik – odcisk ma 128 znaków.');
        });
        $('verify-wait').hidden = true;
        $('verify-data').hidden = false;
      }).catch(function () {
        $('verify-wait').textContent = 'Odcisk pojawi się tutaj razem z wersją do pobrania.';
      });
    };
  }

  // ── „Wygląd po Twojemu”: a 3D deck of the launcher's themes – the chosen one in front, the rest turned away ──
  var deck = $('theme-deck');
  if (deck) {
    var THEMES = {
      domyslny: ['Domyślny', 'Ciepły pomarańcz Hammera – za darmo dla każdego.'],
      nether: ['Nether', 'Lawa, żar i popiół w ruchomym tle.'],
      end: ['End', 'Fiolet pustki, gwiazdy i blask prętów Endu.'],
      ocean: ['Ocean', 'Pryzmaryn, bąbelki i światło z góry.'],
      wisnia: ['Wiśniowy gaj', 'Różowe barwy i spadające płatki wiśni.'],
      mrok: ['Głęboki mrok', 'Pulsujący sculk prosto z głębin.'],
    };
    var picks = all('.theme-pick');
    var cards = Array.prototype.slice.call(deck.querySelectorAll('.theme-card'));
    var showTheme = function (id) {
      var info = THEMES[id];
      if (!info) return;
      var at = cards.map(function (c) { return c.getAttribute('data-theme'); }).indexOf(id);
      var narrow = window.innerWidth < 640;
      var n = cards.length;
      cards.forEach(function (card, i) {
        var d = (((i - at) % n) + n) % n; // the deck goes round: there are always themes on both sides
        if (d > n / 2) d -= n;
        var far = Math.abs(d);
        card.style.setProperty('--tx', (d * (narrow ? 62 : 46)) + '%');
        card.style.setProperty('--tz', (-far * (narrow ? 260 : 210)) + 'px');
        card.style.setProperty('--ry', (Math.sign(d) * Math.min(far, 2) * -24) + 'deg');
        card.style.setProperty('--o', far > 2 ? '0' : String(1 - far * 0.18));
        card.style.setProperty('--dim', String(Math.min(0.6, far * 0.32)));
        card.style.setProperty('--z', String(10 - far));
        card.setAttribute('aria-hidden', String(d !== 0));
      });
      picks.forEach(function (p) { p.setAttribute('aria-pressed', String(p.getAttribute('data-theme') === id)); });
      $('theme-stage').setAttribute('data-theme', id);
      var caption = $('theme-caption');
      caption.textContent = '';
      caption.appendChild(el('b', { text: info[0] }));
      caption.appendChild(document.createTextNode(' ' + info[1]));
    };
    deck.classList.add('deck-ready');
    picks.forEach(function (pick) { pick.addEventListener('click', function () { showTheme(pick.getAttribute('data-theme')); }); });
    cards.forEach(function (card) { card.addEventListener('click', function () { showTheme(card.getAttribute('data-theme')); }); });
    var current = function () { return (picks.filter(function (p) { return p.getAttribute('aria-pressed') === 'true'; })[0] || picks[0]).getAttribute('data-theme'); };
    window.addEventListener('resize', function () { showTheme(current()); });
    showTheme('domyslny');
  }
})();
