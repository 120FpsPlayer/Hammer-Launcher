/* Hammer AI – the owner's page /agent: the conversation (with voice), the project live, and tasks for Claude Code. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  function el(tag, props, children) {
    const node = document.createElement(tag);
    Object.keys(props || {}).forEach((k) => {
      if (k === 'class') node.className = props[k];
      else if (k === 'text') node.textContent = props[k];
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), props[k]);
      else node.setAttribute(k, props[k]);
    });
    (children || []).forEach((c) => {
      if (c !== null && c !== undefined && c !== false) node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return node;
  }
  /* One control room with the admin panel: every request says which browser tab sent it (X-HS-Tab) and that it is
     Hammer AI (X-HS-From) – the shared „Dziennik zmian” then reads „Hammer AI”, and this tab does not refresh twice. */
  const TAB = 'a' + Math.random().toString(36).slice(2, 12);
  const HEADERS = () => ({ accept: 'application/json', 'x-hs-tab': TAB, 'x-hs-from': 'agent' });
  function api(method, route, body) {
    const options = { method, credentials: 'same-origin', headers: HEADERS() };
    if (body !== undefined) {
      options.headers['content-type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    return fetch('/api/agent/' + route, options).then((res) =>
      res
        .json()
        .catch(() => ({}))
        .then((data) => {
          if (!res.ok) throw Object.assign(new Error(data.error || 'Coś poszło nie tak. Spróbuj ponownie.'), { status: res.status });
          return data;
        }),
    );
  }
  const store = {
    get(k) {
      try {
        return localStorage.getItem('hammer-ai:' + k);
      } catch (e) {
        return null;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem('hammer-ai:' + k, v);
      } catch (e) {
        /* private window – only for this visit */
      }
    },
  };
  function toast(kind, text, ms) {
    const t = el('div', { class: 'toast ' + kind, role: 'status', text });
    $('toasts').appendChild(t);
    setTimeout(() => t.remove(), ms || 5000);
  }
  const fmtTime = (ms) => (ms ? new Date(ms).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
  function ago(ms) {
    if (!ms) return '';
    const m = Math.round((Date.now() - ms) / 60000);
    if (m < 1) return 'przed chwilą';
    if (m < 60) return m + ' min temu';
    const h = Math.round(m / 60);
    if (h < 48) return h + ' h temu';
    return Math.round(h / 24) + ' dni temu';
  }

  /* ── the core ── */
  const STATES = { idle: 'Gotowy', thinking: 'Myślę…', listening: 'Słucham…', speaking: 'Mówię…', error: 'Problem' };
  function core(state, sub) {
    $('core').dataset.state = state;
    $('core-state').textContent = STATES[state] || state;
    if (sub !== undefined) $('core-sub').textContent = sub;
  }
  let subtitle = 'Hammer AI';

  /* ── text: **bold**, „- ” lists, paragraphs – built as nodes, never as HTML ── */
  function inline(text) {
    const frag = document.createDocumentFragment();
    String(text)
      .split(/(\*\*[^*]+\*\*)/g)
      .forEach((part) => {
        if (/^\*\*[^*]+\*\*$/.test(part)) frag.appendChild(el('b', { text: part.slice(2, -2) }));
        else if (part) frag.appendChild(document.createTextNode(part));
      });
    return frag;
  }
  function rich(text) {
    const box = document.createDocumentFragment();
    let list = null;
    String(text || '')
      .split('\n')
      .forEach((line) => {
        const item = /^\s*(?:[-•*]|\d+[.)])\s+(.*)$/.exec(line);
        if (item) {
          if (!list) box.appendChild((list = el('ul')));
          list.appendChild(el('li', {}, [inline(item[1])]));
          return;
        }
        list = null;
        if (line.trim()) box.appendChild(el('p', {}, [inline(line)]));
      });
    return box;
  }
  const plain = (text) => String(text || '').replace(/\*\*/g, '').replace(/^\s*[-•*]\s+/gm, '').replace(/\s+/g, ' ').trim();

  /* ── voice ── */
  let voiceOn = store.get('voice') === '1';
  function setVoice(on) {
    voiceOn = on;
    store.set('voice', on ? '1' : '0');
    $('voice').setAttribute('aria-pressed', on ? 'true' : 'false');
    if (!on && window.speechSynthesis) window.speechSynthesis.cancel();
  }
  function speak(text) {
    if (!voiceOn || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(plain(text).slice(0, 1200));
    u.lang = 'pl-PL';
    const pl = window.speechSynthesis.getVoices().find((v) => /^pl/i.test(v.lang));
    if (pl) u.voice = pl;
    u.onstart = () => core('speaking');
    u.onend = u.onerror = () => core('idle');
    window.speechSynthesis.speak(u);
  }
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let listening = null;
  function listen() {
    if (listening) {
      listening.stop();
      return;
    }
    const r = new Recognition();
    r.lang = 'pl-PL';
    r.interimResults = true;
    r.maxAlternatives = 1;
    let finalText = '';
    r.onstart = () => {
      listening = r;
      $('mic').classList.add('on');
      core('listening');
    };
    r.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript;
        else interim += e.results[i][0].transcript;
      }
      $('ask').value = (finalText + interim).trim();
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('bad', 'Przeglądarka nie pozwoliła na mikrofon – zezwól na niego przy adresie strony.');
      else if (e.error !== 'no-speech' && e.error !== 'aborted') toast('bad', 'Rozpoznawanie mowy nie zadziałało (' + e.error + ').');
    };
    r.onend = () => {
      listening = null;
      $('mic').classList.remove('on');
      core('idle');
      if (finalText.trim()) ask(finalText.trim());
    };
    try {
      r.start();
    } catch (e) {
      toast('bad', 'Nie udało się włączyć mikrofonu.');
    }
  }

  /* ── the conversation ── */
  let messages = [];
  let busy = false;
  function draftCard(text) {
    const area = el('textarea', { rows: '3', maxlength: '2000', 'aria-label': 'Treść zadania dla Claude Code' });
    area.value = text;
    const send = el('button', {
      type: 'button',
      class: 'btn small primary',
      text: 'Wyślij do Claude Code',
      onclick: () => {
        send.disabled = true;
        createTask(area.value)
          .then(() => {
            card.replaceChildren(el('b', { text: 'Wysłane do Claude Code' }), el('p', { class: 'small', text: area.value }));
          })
          .catch(() => (send.disabled = false));
      },
    });
    const card = el('div', { class: 'draft' }, [el('b', { text: 'Szkic zadania dla Claude Code' }), area, el('div', { class: 'row' }, [send, el('span', { class: 'muted small', text: 'Możesz go najpierw poprawić.' })])]);
    return card;
  }
  let meName = '';
  /** An empty conversation: a short morning report instead of a blank box. */
  function welcome() {
    const hour = new Date().getHours();
    const hello = (hour < 5 ? 'Dobranoc' : hour < 18 ? 'Dzień dobry' : 'Dobry wieczór') + (meName ? ', ' + meName.split(' ')[0] : '') + '.';
    const lines = [];
    const live = lastLive;
    if (live && live.premiere) {
      const p = live.premiere;
      const when = countdown(p);
      if (p.finished) {
        /* after the premiere: nothing about it any more */
      } else if (p.locked) lines.push('Premiera ' + (when || p.label || '') + ' – pobieranie czeka na start. Gdy będziesz gotowy, napisz „startujemy”.');
      else if (p.openedAt) lines.push('Premiera wystartowała ' + fmtTime(p.openedAt) + ' – pobieranie jest otwarte.');
      const missing = (live.checklist || []).filter((c) => c.ok === false).map((c) => c.label);
      if (missing.length) lines.push('Do zrobienia: ' + missing.join('; ') + '.');
    }
    if (live && live.services) lines.push(live.services.overall === 'ok' ? 'Usługi działają.' : live.services.overall === 'down' ? 'Uwaga: któraś usługa ma awarię.' : 'Status usług: ' + (live.services.overall || 'sprawdzam') + '.');
    if (live && live.reports) lines.push(live.reports.total ? 'Zgłoszenia graczy (24 h): ' + live.reports.total + '.' : 'Gracze nic nie zgłaszali przez ostatnią dobę.');
    return el('li', { class: 'msg ai welcome' }, [el('p', {}, [el('strong', { text: hello })]), ...lines.map((t) => el('p', { text: t })), el('p', { class: 'muted small', text: 'Zapytaj o cokolwiek w projekcie albo wybierz temat poniżej. Klawisz / ustawia kursor w polu.' })]);
  }
  function renderChat() {
    const list = $('chat');
    list.replaceChildren();
    if (!messages.length && !busy) list.appendChild(welcome());
    messages.forEach((m) => {
      const li = el('li', { class: 'msg ' + (m.role === 'owner' ? 'owner' : 'ai') + (m.error ? ' error' : '') }, [rich(m.text)]);
      if (m.at) li.appendChild(el('span', { class: 'meta', text: fmtTime(m.at) }));
      (m.drafts || []).forEach((d) => li.appendChild(draftCard(d)));
      (m.actions || []).forEach((a, i) => li.appendChild(a.kind === 'panel' ? panelCard(a, m.id, i) : a.kind === 'bot' ? botCard(a, m.id, i) : actionCard(a)));
      list.appendChild(li);
    });
    if (busy) list.appendChild(el('li', { class: 'msg ai' }, [el('span', { class: 'typing', 'aria-label': 'Hammer AI pisze' }, [el('i'), el('i'), el('i')])]));
    list.scrollTop = list.scrollHeight;
  }
  function ask(text) {
    text = String(text || '').trim();
    if (!text || busy) return;
    busy = true;
    $('send').disabled = true;
    $('ask').value = '';
    messages.push({ role: 'owner', text, at: Date.now() });
    renderChat();
    core('thinking');
    api('POST', 'chat', { text })
      .then((data) => {
        messages = data.messages || messages;
        busy = false;
        renderChat();
        core('idle');
        if (data.answer) speak(data.answer.text);
      })
      .catch((err) => {
        busy = false;
        messages.push({ role: 'ai', text: err.message, error: true, at: Date.now() });
        renderChat();
        core('error');
        setTimeout(() => core('idle'), 4000);
      })
      .finally(() => {
        $('send').disabled = false;
      });
  }

  /* ── „Premiera”: the switch for launch day – the AI only prepares the button, the owner clicks and confirms ── */
  let lastLive = null;
  const CHECK = { true: '✓', false: '✕', null: '•' };
  function daysTo(date) {
    if (!date) return null;
    const now = new Date();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const [y, m, d] = date.split('-').map(Number);
    return Math.round((Date.UTC(y, m - 1, d) - today) / 86400000);
  }
  function countdown(p) {
    const days = daysTo(p.date);
    if (days === null) return '';
    if (days > 1) return 'za ' + days + ' dni';
    const at = p.time ? ' o ' + p.time : '';
    if (days === 1) return 'jutro' + at;
    if (days === 0) return 'dziś' + at;
    return '';
  }
  /** The form for „Startujemy”: the announcement (editable, can be switched off) and the big button. */
  function startForm(onDone) {
    const live = lastLive || {};
    const d = live.draft || { title: '', text: '', buttonLabel: '', buttonUrl: '' };
    const p = live.premiere || {};
    const on = el('input', { type: 'checkbox', id: 'ann-on-' + Math.random().toString(36).slice(2) });
    on.checked = true;
    const title = el('input', { type: 'text', maxlength: '120', 'aria-label': 'Tytuł ogłoszenia' });
    title.value = d.title;
    const text = el('textarea', { rows: '7', maxlength: '3500', 'aria-label': 'Treść ogłoszenia' });
    text.value = d.text;
    const ping = el('select', { 'aria-label': 'Kogo powiadomić' }, [
      el('option', { value: 'everyone', text: '@everyone' + (live.members ? ' (' + live.members + ' osób)' : '') }),
      el('option', { value: 'role', text: 'rola 📢 Ogłoszenia' }),
      el('option', { value: 'none', text: 'bez pingu' }),
    ]);
    const fields = el('div', { class: 'ann-fields' }, [title, text, el('label', { class: 'small row' }, [el('span', { text: 'Powiadom:' }), ping])]);
    on.addEventListener('change', () => (fields.hidden = !on.checked));
    const go = el('button', { type: 'button', class: 'btn primary launch-btn', text: '🚀 Startujemy – otwórz pobieranie' });
    go.addEventListener('click', () => {
      const announce = on.checked ? { title: title.value, text: text.value, buttonLabel: d.buttonLabel, buttonUrl: d.buttonUrl, ping: ping.value, confirmEveryone: ping.value === 'everyone' } : null;
      const sure = 'Startujemy? Pobieranie Hammer Launchera ' + (p.release ? p.release.version + ' ' : '') + 'otworzy się dla wszystkich' + (announce ? ', a na Discordzie pojawi się ogłoszenie' + (announce.ping === 'everyone' ? ' z @everyone' : '') : '') + '.';
      if (!confirm(sure)) return;
      go.disabled = true;
      core('thinking');
      api('POST', 'premiere/open', { announce })
        .then((data) => {
          celebrate();
          const msg = 'Startujemy! Pobieranie jest otwarte dla wszystkich.' + (data.announced ? ' Ogłoszenie jest na Discordzie.' : '');
          toast('ok', msg + (data.announceError ? ' Ogłoszenie nie wyszło: ' + data.announceError : ''), 10000);
          speak(msg);
          if (onDone) onDone(data);
          refresh();
        })
        .catch((err) => {
          go.disabled = false;
          core('error');
          setTimeout(() => core('idle'), 4000);
          toast('bad', err.message, 8000);
        });
    });
    return el('div', { class: 'start-form' }, [el('label', { class: 'small row check' }, [on, el('span', { text: 'Wyślij ogłoszenie na Discordzie' })]), fields, go]);
  }
  function lockButton(onDone) {
    const b = el('button', { type: 'button', class: 'btn small', text: '🔒 Zablokuj pobieranie do premiery' });
    b.addEventListener('click', () => {
      if (!confirm('Zablokować pobieranie do premiery? Strona pokaże datę premiery zamiast pobierania. Ty i admini dalej pobieracie, a zainstalowane launchery dalej się aktualizują.')) return;
      b.disabled = true;
      api('POST', 'premiere/lock', {})
        .then(() => {
          toast('ok', 'Zablokowane – pobieranie ruszy, gdy powiesz „startujemy”.', 7000);
          if (onDone) onDone();
          refresh();
        })
        .catch((err) => {
          b.disabled = false;
          toast('bad', err.message);
        });
    });
    return b;
  }
  /* ── Panel cards: a change the AI prepared – the owner corrects the fields and clicks „Zrób to”. The page sends it to
     the admin panel's own API (/api/admin/…), with the panel's checks and log line; then the card turns into a note. ── */
  function adminApi(method, route, body) {
    const options = { method, credentials: 'same-origin', headers: HEADERS() };
    if (body !== undefined) {
      options.headers['content-type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    return fetch('/api/admin/' + route, options).then((res) =>
      res
        .json()
        .catch(() => ({}))
        .then((data) => {
          if (!res.ok) throw Object.assign(new Error(data.error || 'Coś poszło nie tak. Spróbuj ponownie.'), { status: res.status });
          return data;
        }),
    );
  }
  const PANEL_TITLE = { plan: '💎 Hammer+ – cennik', release: '🚀 Publikacja wersji launchera', news: '📰 Aktualność w launcherze', announcement: '📢 Ogłoszenie na Discordzie', alert: '🔔 Komunikat w launcherze', grant: '🎁 Kod Hammer+', hammers: '🔨 Młotki dla gracza', promo: '🏷️ Kod z rabatem', codeitem: '🎁 Przedmiot na kod', limited: '⏳ Edycja limitowana', gift: '🎁 Kod-prezent', pingsdm: '🔔 Powiadomienia na priv', pingspanel: '🔔 Przycisk „Wybierz powiadomienia”', giveaway: '🎉 Giveaway na Discordzie' };
  const people = (n) => (Number(n) === 1 ? 'osoby' : 'osób'); // „do 1 osoby”, „do 5 osób”
  const ANN_KIND_LABEL = { ogloszenie: 'Ogłoszenie', aktualizacja: 'Aktualizacja', wydarzenie: 'Wydarzenie', wazne: 'Ważne' };
  const LEVEL_LABEL = { info: 'Informacja', warning: 'Ostrzeżenie', critical: 'Ważne' };
  const money = (amount, currency) => {
    try {
      return new Intl.NumberFormat('pl-PL', { style: 'currency', currency: String(currency || 'eur').toUpperCase() }).format(amount);
    } catch (e) {
      return Number(amount).toFixed(2) + ' ' + String(currency || '').toUpperCase();
    }
  };
  function field(label, input, hint) {
    return el('label', { class: 'pf' }, [el('span', { class: 'pf-label', text: label }), input, hint ? el('span', { class: 'hint', text: hint }) : null]);
  }
  function input(type, value, props) {
    const node = el(type === 'textarea' ? 'textarea' : 'input', Object.assign(type === 'textarea' ? { rows: '4' } : { type }, props || {}));
    node.value = value === undefined || value === null ? '' : String(value);
    return node;
  }
  function checkbox(label, checked) {
    const box = el('input', { type: 'checkbox' });
    box.checked = Boolean(checked);
    return { box, row: el('label', { class: 'small row check' }, [box, el('span', { text: label })]) };
  }
  function select(options, value) {
    const node = el('select', {}, Object.keys(options).map((k) => el('option', { value: k, text: options[k] })));
    node.value = value;
    return node;
  }
  /* ── More cards of the panel (src/web/agentmore.js): a featured server added / removed, the season theme ── */
  PANEL_TITLE.featured = '⭐ Polecany serwer w launcherze';
  PANEL_TITLE.season = '🎄 Motyw sezonowy';
  /** „Launcher pokaże to w ciągu N minut” under a card – N is the launcher's own refresh time, sent with the card. */
  const launcherSoon = (minutes, what) => (Number(minutes) > 0 ? el('p', { class: 'small muted card-eta', text: 'Launcher ' + what + ' przy następnym odświeżeniu – zwykle w ciągu ' + Number(minutes) + ' minut.' }) : null);
  function moreForm(a) {
    const f = a.fields || {};
    if (a.type === 'featured' && a.op === 'remove') {
      return {
        body: [
          el('p', { class: 'small', text: 'Z listy „Polecane serwery” w launcherze zniknie: ' + f.name + ' (' + f.address + ').' }),
          f.partner ? el('p', { class: 'small muted', text: 'To serwer partnera albo streamera – jego karta i kanał na Discordzie zostają (Panel admina → Partnerstwa).' }) : null,
          launcherSoon(a.refresh, 'przestanie go pokazywać'),
        ],
        summary: () => 'Zdjąć serwer ' + f.name + ' z polecanych w launcherze?',
        run: () => adminApi('DELETE', 'featured/' + encodeURIComponent(f.id)).then(() => ({ note: 'Serwer ' + f.name + ' zdjęty z polecanych' })),
      };
    }
    if (a.type === 'featured') {
      const name = input('text', f.name, { maxlength: '40' });
      const address = input('text', f.address, { maxlength: '100', autocomplete: 'off', spellcheck: 'false', placeholder: 'mc.example.pl' });
      const description = input('text', f.description, { maxlength: '200' });
      const tags = input('text', f.tags, { maxlength: '120', placeholder: 'survival, pvp' });
      const mc = input('text', f.mc, { maxlength: '12', placeholder: 'dowolna' });
      const loaders = { '': 'dowolny' };
      (a.loaders || []).forEach((l) => (loaders[l] = l));
      const loader = select(loaders, f.loader || '');
      return {
        body: [
          el('div', { class: 'pf-grid' }, [field('Nazwa serwera', name), field('Adres (host albo host:port)', address)]),
          field('Opis dla graczy', description),
          el('div', { class: 'pf-grid' }, [field('Tagi po przecinku', tags), field('Wersja Minecrafta', mc), field('Loader', loader)]),
          launcherSoon(a.refresh, 'pokaże go'),
        ],
        summary: () => 'Dodać serwer ' + name.value.trim() + ' (' + address.value.trim() + ') do polecanych w launcherze?',
        run: () =>
          adminApi('POST', 'featured', { name: name.value, address: address.value, description: description.value, tags: tags.value, mc: mc.value.trim(), loader: loader.value }).then((r) => ({ note: 'Polecany serwer ' + r.server.name + ' (' + r.server.address + ') jest na liście launchera' })),
      };
    }
    if (a.type === 'season') {
      const labels = a.labels || {};
      const mode = select(labels, f.mode);
      return {
        body: [
          field('Motyw', mode, f.before && labels[f.before] ? 'Teraz: ' + labels[f.before] + '.' : ''),
          el('p', { class: 'small muted', text: 'Zmienia wygląd launchera i strony, a na Discordzie ikonę i nazwę serwera.' }),
          launcherSoon(a.refresh, 'zmieni wygląd'),
        ],
        summary: () => 'Ustawić motyw sezonowy: ' + (labels[mode.value] || mode.value) + '?',
        run: () => adminApi('PUT', 'season', { mode: mode.value }).then((r) => ({ note: 'Motyw sezonowy: ' + ((r.labels || labels)[r.mode] || r.mode) })),
      };
    }
    return null;
  }
  /** → { body: [nodes], summary(), run() → Promise<{ note, extra? }> } for one kind of card. */
  function panelForm(a) {
    const f = a.fields || {};
    const more = moreForm(a); // (featured servers, the season theme)
    if (more) return more;
    if (a.type === 'plan') {
      if (a.op === 'remove') {
        return {
          body: [el('p', { class: 'small', text: 'Plan „' + f.name + '” (' + (f.days ? f.days + ' dni' : 'na zawsze') + ', ' + money(f.price, a.currency) + ') zniknie ze strony – nikt go już nie kupi. Kupione wcześniej kody działają dalej.' })],
          summary: () => 'Usunąć plan „' + f.name + '” z cennika Hammer+?',
          run: () =>
            adminApi('GET', 'plus').then((r) => {
              const plans = r.plans.filter((p) => p.id !== f.id).map((p) => ({ id: p.id, name: p.name, days: p.days, price: p.price }));
              return adminApi('PUT', 'plus/plans', { plans }).then(() => ({ note: 'Usunięto plan „' + f.name + '”' }));
            }),
        };
      }
      const name = input('text', f.name, { maxlength: '60' });
      const days = input('number', f.days, { min: '0', max: '36500', step: '1' });
      const price = input('number', f.price, { min: '0.5', step: '0.01' });
      const plan = () => ({ name: name.value.trim(), days: Number(days.value), price: Math.round(Number(String(price.value).replace(',', '.')) * 100) });
      return {
        body: [el('div', { class: 'pf-grid' }, [field('Nazwa', name), field('Dni (0 = na zawsze)', days), field('Cena (' + String(a.currency || '').toUpperCase() + ')', price)])],
        summary: () => (a.op === 'add' ? 'Dodać plan „' : 'Zapisać plan „') + name.value.trim() + '” – ' + (Number(days.value) ? days.value + ' dni' : 'na zawsze') + ' za ' + money(Number(price.value), a.currency) + '? Pojawi się na stronie od razu.',
        run: () =>
          adminApi('GET', 'plus').then((r) => {
            const plans = r.plans.map((p) => ({ id: p.id, name: p.name, days: p.days, price: p.price }));
            const next = plan();
            if (a.op === 'add') plans.push(next);
            else {
              const i = plans.findIndex((p) => p.id === f.id);
              if (i < 0) throw new Error('Tego planu już nie ma w cenniku – odśwież panel.');
              plans[i] = Object.assign(plans[i], next);
            }
            return adminApi('PUT', 'plus/plans', { plans }).then(() => ({ note: (a.op === 'add' ? 'Dodano plan „' : 'Zmieniono plan „') + next.name + '” – ' + money(next.price / 100, a.currency) }));
          }),
      };
    }
    if (a.type === 'release') {
      const version = input('text', f.version, { maxlength: '40' });
      const notes = input('textarea', f.notes, { maxlength: '2000', placeholder: '– Nowa zakładka…' });
      const discord = checkbox(f.locked ? 'Ogłoś na Discordzie (poczeka na premierę)' : 'Ogłoś nową wersję na Discordzie', f.discord);
      const lock = f.premiereLock ? checkbox('Zablokuj pobieranie do premiery – zespół pobiera od razu, wszyscy po „Startujemy”', true) : null;
      return {
        body: [
          el('p', { class: 'small muted', text: 'Plik: ' + f.file + (f.blockmap ? ' (+ .blockmap)' : '') + (f.signed ? ' · podpisany ✔' : ' · bez podpisu') }),
          el('div', { class: 'pf-grid' }, [field('Wersja', version)]),
          field('Co nowego (pokaże się w launcherze)', notes),
          discord.row,
          lock ? lock.row : null,
          f.locked ? el('p', { class: 'small muted', text: '🔒 Pobieranie czeka na premierę: wersja trafi od razu do zespołu i zainstalowanych launcherów.' }) : null,
        ],
        summary: () => 'Opublikować wersję ' + version.value.trim() + '? Zainstalowane launchery pobiorą ten plik i zaktualizują się do niego – upewnij się, że to przetestowany instalator.',
        run: () =>
          adminApi('POST', 'releases', { version: version.value.trim(), file: f.file, blockmap: f.blockmap || '', notes: notes.value, discord: discord.box.checked, premiereLock: Boolean(lock && lock.box.checked) }).then((r) => ({
            note: 'Opublikowano wersję ' + version.value.trim() + (r.release && r.release.signed ? ' (podpisaną)' : '') + (r.announceHeld ? ' – ogłoszenie na Discordzie poczeka na premierę' : discord.box.checked ? ' i ogłoszono ją na Discordzie' : ''),
          })),
      };
    }
    if (a.type === 'news') {
      const title = input('text', f.title, { maxlength: '120' });
      const body = input('textarea', f.body, { maxlength: '600' });
      const discord = checkbox('Opublikuj też na Discordzie', f.discord);
      return {
        body: [field('Tytuł', title), field('Treść', body), discord.row],
        summary: () => 'Opublikować aktualność „' + title.value.trim() + '” w launcherze' + (discord.box.checked ? ' i na Discordzie' : '') + '?',
        run: () => adminApi('POST', 'news', { title: title.value, body: body.value, discord: discord.box.checked }).then((r) => ({ note: 'Aktualność „' + r.item.title + '” jest w launcherze' + (r.discord ? ' i na Discordzie' : '') })),
      };
    }
    if (a.type === 'announcement') {
      const title = input('text', f.title, { maxlength: '120' });
      const text = input('textarea', f.text, { maxlength: '3500', rows: '6' });
      const kind = select(ANN_KIND_LABEL, f.kind || 'ogloszenie');
      const ping = select({ none: 'bez pingu', role: 'rola 📢 Ogłoszenia', everyone: '@everyone' + (lastLive && lastLive.members ? ' (' + lastLive.members + ' osób)' : '') }, f.ping || 'none');
      return {
        body: [field('Tytuł', title), field('Treść', text), el('div', { class: 'pf-grid' }, [field('Rodzaj', kind), field('Powiadom', ping)])],
        summary: () => 'Wysłać ogłoszenie „' + title.value.trim() + '” na Discordzie' + (ping.value === 'everyone' ? ' z @everyone' : ping.value === 'role' ? ' z pingiem roli' : '') + '?',
        run: () => adminApi('POST', 'announcements', { title: title.value, text: text.value, kind: kind.value, ping: ping.value, confirmEveryone: ping.value === 'everyone' }).then((r) => ({ note: 'Ogłoszenie „' + title.value.trim() + '” jest na Discordzie', url: r.url })),
      };
    }
    if (a.type === 'alert') {
      if (a.op === 'off') {
        return { body: [el('p', { class: 'small', text: 'Pasek komunikatu zniknie z launchera.' })], summary: () => 'Wyłączyć komunikat w launcherze?', run: () => adminApi('DELETE', 'alert').then(() => ({ note: 'Komunikat w launcherze wyłączony' })) };
      }
      const text = input('text', f.text, { maxlength: '240' });
      const level = select(LEVEL_LABEL, f.level || 'info');
      const hours = input('number', f.hours || '', { min: '0', max: '1440', step: '1', placeholder: 'do odwołania' });
      return {
        body: [field('Treść', text), el('div', { class: 'pf-grid' }, [field('Rodzaj', level), field('Ile godzin (puste = do odwołania)', hours)])],
        summary: () => 'Pokazać w launcherze komunikat: „' + text.value.trim() + '”?',
        run: () => adminApi('PUT', 'alert', { text: text.value, level: level.value, hours: Number(hours.value) > 0 ? Number(hours.value) : null }).then(() => ({ note: 'Komunikat w launcherze: „' + text.value.trim() + '”' })),
      };
    }
    if (a.type === 'grant') {
      const nick = input('text', f.nick, { maxlength: '16', autocomplete: 'off', spellcheck: 'false' });
      const days = input('number', f.days, { min: '0', max: '36500', step: '1' });
      return {
        body: [el('div', { class: 'pf-grid' }, [field('Nick Minecraft', nick), field('Dni (0 = na zawsze)', days)])],
        summary: () => 'Wystawić kod Hammer+ dla konta ' + nick.value.trim() + ' (' + (Number(days.value) ? days.value + ' dni' : 'na zawsze') + ')?',
        run: () => adminApi('POST', 'plus/grant', { nick: nick.value.trim(), days: Number(days.value) }).then((r) => ({ note: 'Kod Hammer+ dla ' + r.record.nick + ' wystawiony (' + (Number(days.value) ? days.value + ' dni' : 'na zawsze') + ')', code: r.code })),
      };
    }
    if (a.type === 'hammers') {
      const nick = input('text', f.nick, { maxlength: '16', autocomplete: 'off', spellcheck: 'false' });
      const amount = input('number', f.amount, { min: '-1000000', max: '1000000', step: '1' });
      const note = input('text', f.note, { maxlength: '80', placeholder: 'Prezent od Hammer Launchera' });
      const what = () => (Number(amount.value) < 0 ? 'Zabrać ' + -Number(amount.value) + ' młotków z konta ' : 'Dopisać ' + Number(amount.value) + ' młotków na konto ') + nick.value.trim();
      return {
        body: [el('div', { class: 'pf-grid' }, [field('Nick Minecraft', nick), field('Ile młotków (minus = zabierz)', amount)]), field('Opis w historii portfela gracza', note)],
        summary: () => what() + '?',
        run: () => adminApi('POST', 'shop/grant', { nick: nick.value.trim(), amount: Number(amount.value), note: note.value.trim() }).then((r) => ({ note: (r.amount > 0 ? r.amount + ' młotków dla ' : 'Zabrano ' + -r.amount + ' młotków z konta ') + r.nick + ' – ma teraz ' + r.hammers + ' 🔨' })),
      };
    }
    if (a.type === 'promo') {
      const code = input('text', f.code, { maxlength: '24', autocomplete: 'off', spellcheck: 'false', class: 'mono' });
      const kind = select({ promo: 'Kod promocyjny', creator: 'Kod twórcy' }, f.kind);
      const value = input('number', f.value, { min: '1', max: '90', step: '1', placeholder: 'np. 10' });
      const max = input('number', f.maxUses, { min: '1', step: '1', placeholder: 'bez limitu' });
      const days = input('number', f.days, { min: '1', step: '1', placeholder: 'bez końca' });
      const creator = input('text', f.creatorName, { maxlength: '40' });
      const creatorDiscord = input('text', f.creatorDiscord, { maxlength: '40', placeholder: 'nick z serwera (opcjonalnie)' });
      const channels = ['tiktok', 'twitch', 'kick', 'youtube'].map((x) => ({ key: 'creator' + x[0].toUpperCase() + x.slice(1), label: { tiktok: 'TikTok', twitch: 'Twitch', kick: 'Kick', youtube: 'YouTube' }[x], box: input('text', f['creator' + x[0].toUpperCase() + x.slice(1)] || '', { maxlength: '120', placeholder: 'opcjonalnie' }) }));
      const once = checkbox('Raz na osobę', f.oncePerPerson);
      const first = checkbox('Tylko przy pierwszym zakupie', f.firstOnly);
      // A plan / pack: its tick box and the small „%” field of its own percent (empty = the main percent).
      const own = f.percents || {};
      const product = (id, name, on, percent) => {
        const c = checkbox(name, on);
        const pct = input('number', percent, { min: '1', max: '90', step: '1', inputmode: 'numeric', 'aria-label': 'Własny rabat w procentach – ' + name });
        return { id, name, box: c.box, pct, row: el('div', { class: 'pf-product' }, [c.row, el('span', { class: 'pf-own' }, [pct, el('span', { class: 'pf-own-unit', 'aria-hidden': 'true', text: '%' })])]) };
      };
      const plans = (a.plans || []).map((p) => product(p.id, p.name, (f.plans || []).indexOf(p.id) !== -1, (own.plans || {})[p.id]));
      // What the code works on (Hammer+ on the website, packs of młotki in the launcher) and the creator's młotki.
      const onPlus = checkbox('Hammer+ na stronie', f.plus !== false);
      const onHammers = checkbox('Paczki młotków 🔨 w launcherze', f.hammers === true);
      const onOffers = checkbox('Oferty i subskrypcje w launcherze', f.offers === true);
      const packs = (a.packs || []).map((p) => product(p.id, p.hammers + ' 🔨', (f.packs || []).indexOf(p.id) !== -1, (own.packs || {})[p.id]));
      const creatorNick = input('text', f.creatorNick || '', { maxlength: '16', autocomplete: 'off', spellcheck: 'false', placeholder: 'tu trafiają młotki' });
      const rewardType = select({ none: 'Bez nagrody', fixed: 'Stała liczba 🔨', percent: 'Procent kwoty' }, f.rewardType || 'none');
      const rewardValue = input('number', f.rewardValue || '', { min: '1', step: '1', placeholder: 'np. 100' });
      const creatorRow = el('div', { class: 'pf' }, [
        el('div', { class: 'pf-grid' }, [field('Twórca / streamer', creator), field('Discord – nick (dostanie szczegóły na priv)', creatorDiscord)]),
        el('div', { class: 'pf-grid' }, channels.map((c) => field(c.label, c.box))),
        el('div', { class: 'pf-grid' }, [field('Nick twórcy w Minecrafcie', creatorNick), field('Młotki dla twórcy', rewardType), field('Ile za zakup (🔨 albo %)', rewardValue)]),
      ]);
      const OWN_HINT = 'Pole „%” = własny rabat tylko dla tego produktu. Puste = rabat z góry.';
      const plansLabel = el('span', { class: 'pf-label' });
      const packsLabel = el('span', { class: 'pf-label' });
      const plansRow = plans.length ? el('div', { class: 'pf' }, [plansLabel].concat(plans.map((p) => p.row), [el('span', { class: 'hint', text: OWN_HINT })])) : null;
      const packsRow = packs.length ? el('div', { class: 'pf' }, [packsLabel].concat(packs.map((p) => p.row), [el('span', { class: 'hint', text: OWN_HINT })])) : null;
      // A creator code always works on everything (codes.js): the three kinds are ticked and fixed, no product is picked
      // – only the „%” fields stay.
      const scopeRow = el('div', { class: 'pf' }, [el('span', { class: 'pf-label', text: 'Na co działa kod' }), onPlus.row, onHammers.row, onOffers.row]);
      const allNote = el('p', { class: 'pf-all', text: '🎬 Kod twórcy działa na wszystko: każdy plan Hammer+, każdą paczkę młotków i każdą ofertę. W Sklepie z kosmetykami widzowie wpisują go w „Wspieraj twórcę” – bez rabatu, a twórca dostaje procent z ich zakupów w młotkach.' });
      const sync = () => {
        const all = kind.value === 'creator';
        creatorRow.hidden = !all;
        scopeRow.hidden = all;
        allNote.hidden = !all;
        if (all) {
          [onPlus, onHammers, onOffers].forEach((c) => { c.box.checked = true; });
          plans.concat(packs).forEach((p) => { p.box.checked = false; });
        }
        [plansRow, packsRow].forEach((row) => { if (row) row.classList.toggle('all', all); });
        plansLabel.textContent = all ? 'Plany Hammer+ – własny „%” (puste = rabat z góry)' : 'Na które plany (nic = każdy)';
        packsLabel.textContent = all ? 'Paczki młotków – własny „%” (puste = rabat z góry)' : 'Na które paczki (nic = każda)';
        rewardValue.disabled = rewardType.value === 'none';
        if (plansRow) plansRow.hidden = !onPlus.box.checked;
        if (packsRow) packsRow.hidden = !onHammers.box.checked;
        // the main percent is the „%” fields' placeholder; once some are ticked, the code works only on those
        [plans, packs].forEach((list) => {
          const some = list.some((p) => p.box.checked);
          list.forEach((p) => {
            p.pct.disabled = some && !p.box.checked;
            p.pct.placeholder = Number(value.value) >= 1 && Number(value.value) <= 90 ? String(Number(value.value)) : '';
          });
        });
      };
      [kind, rewardType, onPlus.box, onHammers.box].concat(plans.map((p) => p.box), packs.map((p) => p.box)).forEach((x) => x.addEventListener('change', sync));
      value.addEventListener('input', sync);
      sync();
      // The own percents as the panel takes them ({ id: n }) and as the summary says them („Hammer+ na zawsze −25%”).
      const ownOf = (list, on) => (on ? list.filter((p) => !p.pct.disabled && p.pct.value.trim() !== '') : []);
      const ownMap = (list, on) => ownOf(list, on).reduce((out, p) => { out[p.id] = Number(p.pct.value.trim().replace(',', '.')); return out; }, {});
      const ownSaid = () => ownOf(plans, onPlus.box.checked).concat(ownOf(packs, onHammers.box.checked)).map((p) => p.name + ' −' + p.pct.value.trim() + '%');
      const label = () => '−' + value.value + '%';
      const things = () => {
        const all = [onPlus.box.checked ? 'Hammer+' : '', onHammers.box.checked ? 'młotki' : '', onOffers.box.checked ? 'oferty' : ''].filter(Boolean);
        return all.length > 1 ? all.slice(0, -1).join(', ') + ' i ' + all[all.length - 1] : all[0] || '…';
      };
      const earns = () => (kind.value === 'creator' && rewardType.value !== 'none' && Number(rewardValue.value) >= 1 ? ' Twórca dostaje ' + (rewardType.value === 'percent' ? rewardValue.value + '% zapłaconej kwoty w młotkach' : rewardValue.value + ' 🔨 za każdy zakup') + '.' : '');
      return {
        body: [
          el('div', { class: 'pf-grid' }, [field('Kod', code), field('Rodzaj', kind), field('Rabat w % (1–90)', value)]),
          creatorRow,
          el('div', { class: 'pf-grid' }, [field('Limit użyć', max), field('Ile dni działa', days)]),
          scopeRow,
          allNote,
          plansRow,
          packsRow,
          once.row,
          first.row,
        ],
        summary: () => 'Dodać ' + (kind.value === 'creator' ? 'kod twórcy ' : 'kod promocyjny ') + code.value.trim().toUpperCase() + ' (' + label() + ' na ' + things() + (ownSaid().length ? ', osobno: ' + ownSaid().join(', ') : '') + ')?' + earns() + ' Zacznie działać od razu.',
        run: () => {
          const body = {
            code: code.value.trim(), kind: kind.value, discountType: 'percent', maxUses: max.value, expiresAt: Number(days.value) > 0 ? Date.now() + Number(days.value) * 86400000 : '',
            plus: onPlus.box.checked, plans: plans.filter((p) => p.box.checked).map((p) => p.id), hammers: onHammers.box.checked, packs: packs.filter((p) => p.box.checked).map((p) => p.id), offers: onOffers.box.checked,
            oncePerPerson: once.box.checked, firstOnly: first.box.checked, creatorName: creator.value.trim(), creatorDiscord: creatorDiscord.value.trim().replace(/^@/, ''),
            creatorNick: creatorNick.value.trim(), rewardType: rewardType.value, rewardValue: rewardValue.value === '' ? '' : Number(rewardValue.value),
          };
          channels.forEach((c) => { body[c.key] = c.box.value.trim(); });
          body.percent = Number(String(value.value).replace(',', '.'));
          body.percents = { plans: ownMap(plans, onPlus.box.checked), packs: ownMap(packs, onHammers.box.checked) };
          return adminApi('POST', 'codes/promos', body).then((r) => ({
            note: (r.promo.kind === 'creator' ? 'Kod twórcy ' : 'Kod promocyjny ') + r.promo.code + ' działa (' + (r.promo.label || label()) + ')' + (r.dm === true ? ' – szczegóły poszły do twórcy na priv' : r.dm === false ? ' – wiadomość do twórcy nie doszła (zamknięte DM?)' : ''),
            ...(r.promo.plus !== false && {
              copy: location.origin + '/hammer-plus?kod=' + encodeURIComponent(r.promo.code),
              copyHint: 'Link do zakupu z wpisanym kodem – do wysłania twórcy albo wrzucenia w opis filmu:',
            }),
          }));
        },
      };
    }
    if (a.type === 'pingsdm') {
      if (a.op === 'stop') {
        return {
          body: [el('p', { class: 'small', text: 'Wysyłka do osób z rolą „' + f.roleName + '” się zatrzyma (wysłano ' + f.sent + ' z ' + f.total + '). Reszta dostanie wiadomość, gdy wyślesz ją jeszcze raz.' })],
          summary: () => 'Zatrzymać wysyłkę na priv?',
          run: () => adminApi('POST', 'pings/dm/stop').then((r) => ({ note: 'Wysyłka zatrzymana – wysłano ' + r.job.sent + ' z ' + r.job.total })),
        };
      }
      const gap = Number(f.gapSeconds) || 3;
      // f.ask: one notification role as a yes / no question („Ping giveaway”) instead of the whole list
      if (f.ask) {
        const askAgain = checkbox('Zapytaj też tych, którzy już dostali to pytanie (' + f.already + ')', f.again);
        const question = input('textarea', f.text, { maxlength: '500', rows: '2', placeholder: 'puste = „' + (f.question || 'Czy chcesz dostawać te powiadomienia?') + '”' });
        const open = Math.max(0, f.members - (f.has || 0));
        const askCount = () => (askAgain.box.checked ? open : f.toSend);
        const askMins = () => Math.max(1, Math.ceil((askCount() * gap) / 60));
        const askInfo = el('p', { class: 'small muted' });
        const askSync = () => {
          askInfo.textContent = 'Pójdzie do ' + askCount() + ' ' + people(askCount()) + '. Każdy zobaczy kartę „' + f.askLabel + '” z pytaniem i przyciskami „Tak, chcę” / „Nie, dzięki”. Bot wysyła powoli – jedna wiadomość co ok. ' + gap + ' s – więc potrwa to ok. ' + askMins() + ' min. Osoby z zamkniętym priv jej nie dostaną.';
        };
        askAgain.box.addEventListener('change', askSync);
        askSync();
        return {
          body: [
            el('p', { class: 'small', text: 'Rola: ' + f.roleName + ' · ' + f.members + ' zweryfikowanych, ' + (f.has || 0) + ' ma już rolę „' + f.askLabel + '” (ich nie pytam), ' + f.already + ' już dostało to pytanie.' }),
            askInfo,
            askAgain.row,
            field('Pytanie (opcjonalnie – inne niż domyślne)', question),
          ],
          summary: () => 'Wysłać na priv pytanie o rolę „' + f.askLabel + '” do ' + askCount() + ' ' + people(askCount()) + ' z rolą „' + f.roleName + '”? Potrwa ok. ' + askMins() + ' min.',
          run: () =>
            adminApi('POST', 'pings/dm', { role: f.role, ask: f.ask, again: askAgain.box.checked, text: question.value }).then((r) => ({
              note: 'Wysyłka ruszyła – pytanie o „' + f.askLabel + '” do ' + r.job.total + ' ' + people(r.job.total) + ' z rolą „' + r.job.roleName + '”, potrwa ok. ' + askMins() + ' min; wynik przyjdzie na kanał logów',
            })),
        };
      }
      const again = checkbox('Wyślij też tym, którzy już dostali listę (' + f.already + ')', f.again);
      const intro = input('textarea', f.text, { maxlength: '500', rows: '3', placeholder: 'puste = „Cześć! Wybierz z listy, o czym mamy dawać Ci znać pingiem…”' });
      const count = () => (again.box.checked ? f.members : f.toSend);
      const mins = () => Math.max(1, Math.ceil((count() * gap) / 60));
      const info = el('p', { class: 'small muted' });
      const sync = () => {
        info.textContent = 'Pójdzie do ' + count() + ' ' + people(count()) + '. Bot wysyła powoli – jedna wiadomość co ok. ' + gap + ' s, żeby Discord nie uznał tego za spam – więc potrwa to ok. ' + mins() + ' min. Osoby z zamkniętym priv jej nie dostaną.';
      };
      again.box.addEventListener('change', sync);
      sync();
      return {
        body: [el('p', { class: 'small', text: 'Rola: ' + f.roleName + ' · ' + f.members + ' zweryfikowanych, ' + f.already + ' już dostało listę.' }), info, again.row, field('Pierwsze zdanie wiadomości (opcjonalnie)', intro)],
        summary: () => 'Wysłać listę „Powiadomienia” na priv do ' + count() + ' ' + people(count()) + ' z rolą „' + f.roleName + '”? Potrwa ok. ' + mins() + ' min.',
        run: () =>
          adminApi('POST', 'pings/dm', { role: f.role, again: again.box.checked, text: intro.value }).then((r) => ({
            note: 'Wysyłka ruszyła – do ' + r.job.total + ' ' + people(r.job.total) + ' z rolą „' + r.job.roleName + '”, potrwa ok. ' + mins() + ' min; wynik przyjdzie na kanał logów',
          })),
      };
    }
    if (a.type === 'pingspanel') {
      const names = {};
      (a.channels || []).forEach((c) => {
        names[c.id] = '#' + c.name + (c.category ? ' (' + c.category + ')' : '');
      });
      if (!names[f.channel]) names[f.channel] = '#' + f.channelName;
      const channel = select(names, f.channel);
      const intro = input('textarea', f.text, { maxlength: '500', rows: '3', placeholder: 'puste = „Wybierz, o czym chcesz dostawać pingi – kliknij przycisk…”' });
      return {
        body: [el('div', { class: 'pf-grid' }, [field('Kanał', channel)]), field('Opis nad przyciskiem (opcjonalnie)', intro), el('p', { class: 'small muted', text: 'Każdy klika „Wybierz powiadomienia” i zaznacza na swojej prywatnej liście, o czym chce dostawać pingi – to, co już ma, jest zaznaczone.' })],
        summary: () => 'Wrzucić kartę z przyciskiem „Wybierz powiadomienia” na ' + names[channel.value] + '?',
        run: () => adminApi('POST', 'pings/panel', { channel: channel.value, text: intro.value }).then((r) => ({ note: 'Przycisk „Wybierz powiadomienia” jest na #' + r.channelName })),
      };
    }
    // A giveaway on Discord (giveaway_discord): end it early, reroll, or start one – with the prizes the bot hands out
    // itself (młotki, Hammer+, Sklep looks, items on a code – for everyone or per place).
    if (a.type === 'giveaway') {
      const pl = (n) => Number(n).toLocaleString('pl-PL');
      if (a.op === 'end') {
        return {
          body: [el('p', { class: 'small', text: 'Giveaway „' + f.prize + '” skończy się teraz: bot wylosuje ' + (f.winners === 1 ? 'zwycięzcę' : 'zwycięzców (' + f.winners + ')') + ' spośród ' + f.entries + ' zgłoszeń i ogłosi wyniki na kanale.' + (f.gets ? ' Bot wyda sam: ' + f.gets + '.' : f.hammers ? ' Każdy zwycięzca dostanie ' + pl(f.hammers) + ' 🔨.' : '') })],
          summary: () => 'Zakończyć giveaway „' + f.prize + '” teraz?',
          run: () => adminApi('POST', 'giveaways/' + encodeURIComponent(f.id) + '/end', {}).then((r) => ({ note: 'Giveaway „' + f.prize + '” zakończony – ' + (r.winners.length ? 'zwycięzców: ' + r.winners.length : 'bez ważnych zgłoszeń') })),
        };
      }
      if (a.op === 'reroll' && f.premium) {
        return {
          body: [el('p', { class: 'small', text: 'Giveaway „' + f.prize + '”: bot zabierze wygraną zwycięzcom, którzy nie mają konta Minecraft połączonego z Discordem (bez premium nie da się odebrać nagrody)' + (f.noPremium ? ' – takich osób jest ' + f.noPremium : '') + ', i wylosuje za każdą z nich nową osobę z połączonym kontem. Kto ma połączone konto albo już odebrał nagrodę, zostaje. Od teraz ten giveaway jest „tylko Minecraft premium”.' })],
          summary: () => 'Wylosować za osoby bez Minecraft premium w „' + f.prize + '”?',
          run: () => adminApi('POST', 'giveaways/' + encodeURIComponent(f.id) + '/reroll', { premium: true }).then((r) => ({ note: 'Giveaway „' + f.prize + '”: wymienionych ' + (r.replaced || []).length + ', nowych zwycięzców ' + r.winners.length })),
        };
      }
      if (a.op === 'reroll') {
        const count = input('number', f.winners, { min: '1', max: '20', step: '1' });
        return {
          body: [
            el('p', { class: 'small', text: 'Bot wylosuje nową osobę w giveawayu „' + f.prize + '”. Kto już odebrał nagrodę, zachowuje ją; kto nie odebrał – traci prawo do niej, a nowa osoba bierze jego miejsce.' + (f.gets ? ' Nagrody: ' + f.gets + '.' : f.hammers ? ' Nowy zwycięzca też dostanie ' + pl(f.hammers) + ' 🔨.' : '') }),
            el('div', { class: 'pf-grid' }, [field('Ilu nowych zwycięzców', count)]),
          ],
          summary: () => 'Wylosować ponownie w giveawayu „' + f.prize + '”?',
          run: () => adminApi('POST', 'giveaways/' + encodeURIComponent(f.id) + '/reroll', { winners: Number(count.value) || 1 }).then((r) => ({ note: 'Ponowne losowanie w „' + f.prize + '” – ' + (r.winners.length ? 'nowych zwycięzców: ' + r.winners.length : 'nikogo nie udało się wylosować') })),
        };
      }
      const chans = {};
      (a.channels || []).forEach((c) => {
        chans[c.id] = '#' + c.name + (c.category ? ' (' + c.category + ')' : '');
      });
      if (!chans[f.channel]) chans[f.channel] = '#' + f.channelName;
      const roleNames = { '': 'każdy może dołączyć' };
      (a.roles || []).forEach((r) => {
        roleNames[r.id] = r.name;
      });
      if (f.requiredRole && !roleNames[f.requiredRole]) roleNames[f.requiredRole] = f.requiredRoleName;
      // the prizes Hammer AI picked by name: one chip each, ✕ takes it out (what is left goes to the panel's API)
      const sets = f.rewards ? { all: (f.rewards.all || []).slice(), places: (f.rewards.places || []).map((x) => x.slice()) } : null;
      const setsBox = el('div', { class: 'pf-gw-sets' });
      const MEDALS = ['🥇', '🥈', '🥉'];
      const drawSets = () => {
        setsBox.textContent = '';
        if (!sets) return;
        const rows = sets.places.map((set, i) => [(MEDALS[i] || '🏅') + ' ' + (i + 1) + '. miejsce', set]);
        if (sets.all.length || !sets.places.length) rows.push([sets.places.length ? '🎁 Pozostali' : '🎁 Każdy zwycięzca', sets.all]);
        rows.forEach(([label, set]) => {
          setsBox.appendChild(el('div', { class: 'pf-gw-set' }, [
            el('b', { class: 'small', text: label }),
            el('div', { class: 'pf-gw-chips' }, set.length ? set.map((p, i) => el('span', { class: 'pf-gw-chip' }, [
              el('span', { text: p.label }),
              el('button', { type: 'button', class: 'pf-gw-x', title: 'Usuń', 'aria-label': 'Usuń: ' + p.label, text: '✕', onclick: () => { set.splice(i, 1); drawSets(); sum(); } }),
            ])) : [el('span', { class: 'small muted', text: 'nic – zespół wyda nagrodę w tickecie' })]),
          ]));
        });
      };
      const prize = input('text', f.prize, { maxlength: '120', placeholder: sets ? 'puste = nazwa z nagród niżej' : 'puste = nazwa z młotków / Hammer+' });
      const hammers = input('number', f.hammers || '', { min: '0', max: String(a.maxHammers || 100000), step: '1', placeholder: 'bez młotków' });
      const plus = input('number', f.plusDays === null || f.plusDays === undefined ? '' : f.plusDays, { min: '0', max: '3650', step: '1', placeholder: 'bez Hammer+' });
      const duration = input('text', f.duration, { maxlength: '20', placeholder: 'np. 2h, 1d, 1d12h', autocomplete: 'off', spellcheck: 'false' });
      const winners = input('number', f.winners, { min: '1', max: '20', step: '1' });
      const channel = select(chans, f.channel);
      const role = select(roleNames, f.requiredRole || '');
      const invites = input('number', f.minInvites || '', { min: '0', max: '100', step: '1', placeholder: 'bez wymogu' });
      const text = input('textarea', f.description, { maxlength: '600', rows: '2', placeholder: 'opcjonalnie' });
      const ping = checkbox('Pingnij rolę „Ping giveaway”', f.ping);
      // „Nagroda jako kod”: each winner gets a one-use gift code – no Minecraft nick (src/web/giftcodes.js)
      const asCode = checkbox('🎁 Nagroda jako kod-prezent (zwycięzca wpisze go w launcherze: Szafa → „Mam kod”)', f.asCode !== false);
      // „Tylko Minecraft premium”: only members whose Discord account is linked to a Minecraft account may join
      const premium = checkbox('🎮 Tylko Minecraft premium (konto Minecraft połączone z Discordem) – odznacz, gdy nagroda nie jest z launchera', f.premiumOnly !== false && a.canPremium !== false);
      if (a.canPremium === false) premium.box.disabled = true;
      const total = el('p', { class: 'small muted' });
      /** Młotki all the winners can get at most: each place's set, then everyone else's. */
      const coinsOf = () => {
        if (!sets) return (Number(hammers.value) || 0) * (Number(winners.value) || 1);
        let n = 0;
        for (let i = 0; i < (Number(winners.value) || 1); i += 1) (i < sets.places.length ? sets.places[i] : sets.all).forEach((p) => { if (p.type === 'hammers') n += p.amount; });
        return n;
      };
      const sum = () => {
        const h = Number(hammers.value) || 0;
        const w = Number(winners.value) || 1;
        if (sets) {
          const c = coinsOf();
          total.textContent = (asCode.box.checked ? 'Każdy zwycięzca dostanie kod-prezent z nagrodą swojego miejsca – nick nie jest potrzebny.' : 'Bot wyda każdą nagrodę sam, raz, na konto Minecraft, które poda zwycięzca.') + (c ? ' Razem najwyżej ' + pl(c) + ' 🔨.' : '') + (sets.places.length > w ? ' ⚠️ Miejsc jest więcej niż zwycięzców.' : '');
          return;
        }
        total.textContent = h ? 'Każdy zwycięzca dostanie ' + pl(h) + ' 🔨 ' + (asCode.box.checked ? 'w kodzie-prezencie' : 'na konto Minecraft, które sam poda') + ' – razem najwyżej ' + pl(h * w) + ' 🔨. Bot wydaje je sam, raz na zwycięzcę.' : 'Bez młotków: Hammer+ bot wyda sam (kod), inne nagrody wydaje zespół w tickecie.';
      };
      asCode.box.addEventListener('change', sum);
      hammers.addEventListener('input', sum);
      winners.addEventListener('input', sum);
      drawSets();
      sum();
      const strip = (set) => set.map((p) => ({ type: p.type, ...(p.amount !== undefined && { amount: p.amount }), ...(p.days !== undefined && { days: p.days }), ...(p.key !== undefined && { key: p.key }) }));
      const body = () => ({
        prize: prize.value.trim(), hammers: sets || hammers.value === '' ? null : Number(hammers.value), plusDays: sets || plus.value === '' ? null : Number(plus.value), duration: duration.value.trim(), winners: Number(winners.value) || 1,
        channel: channel.value, requiredRole: role.value, minInvites: invites.value === '' ? null : Number(invites.value), description: text.value, ping: ping.box.checked, asCode: asCode.box.checked, premiumOnly: premium.box.checked,
        ...(sets && { rewards: { all: strip(sets.all), ...(sets.places.length && { places: sets.places.map(strip) }) } }),
      });
      return {
        body: [
          field('Nagroda (nazwa na karcie)', prize),
          sets ? el('div', {}, [el('p', { class: 'small', text: 'Co bot wyda sam:' }), setsBox]) : el('div', { class: 'pf-grid' }, [field('🔨 Młotki dla każdego zwycięzcy', hammers), field('Hammer+ na ile dni (0 = na zawsze)', plus)]),
          el('div', { class: 'pf-grid' }, [field('Jak długo', duration), field('Ilu zwycięzców', winners)]),
          el('div', { class: 'pf-grid' }, [field('Kanał', channel), field('Wymagana rola', role)]),
          el('div', { class: 'pf-grid' }, [field('Min. zaproszeń', invites)]),
          field('Opis na karcie giveawayu', text),
          ping.row,
          asCode.row,
          premium.row,
          total,
        ],
        summary: () => {
          const b = body();
          if (sets) return 'Zacząć giveaway na ' + chans[channel.value] + (coinsOf() ? ' – razem do ' + pl(coinsOf()) + ' młotków dla ' + b.winners + ' zwycięzców' : '') + '?';
          return 'Zacząć giveaway na ' + chans[channel.value] + (b.hammers ? ' – ' + pl(b.hammers) + ' młotków dla każdego z ' + b.winners + ' zwycięzców (razem do ' + pl(b.hammers * b.winners) + ')' : '') + '?';
        },
        run: () => adminApi('POST', 'giveaways', body()).then((r) => ({ note: 'Giveaway „' + r.started.prize + '” wystartował' + (r.started.url ? ' – ' + r.started.url : '') })),
      };
    }
    if (a.type === 'limited') {
      // („dostępne tylko do…” – src/web/limited.js; the same as /admin → Sklep → „Edycje limitowane”)
      const nice = (ms) => new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(ms);
      const has = Number(f.owners) || 0;
      const keep = has ? 'Kto ją ma (' + has + '), ten ją zachowuje.' : 'Nikt jej jeszcze nie ma.';
      if (a.op === 'end') {
        return {
          body: [el('p', { class: 'small', text: f.label + ' – edycja miała trwać do ' + nice(f.until) + '. Po kliknięciu nikt nowy już jej nie dostanie. ' + keep })],
          summary: () => 'Zakończyć teraz edycję limitowaną: ' + f.label + '?',
          run: () => adminApi('PUT', 'shop/limited', { key: f.key, end: true }).then(() => ({ note: 'Edycja limitowana zakończona: ' + f.label })),
        };
      }
      const out = checkbox('Wyjmij z Hammer+ (limitowanej rzeczy Hammer+ nie pożycza)', true);
      // (the dates can be put right here – in the time of the browser the owner sits at)
      const local = (ms) => { if (!ms) return ''; const d = new Date(ms); return new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
      const from = input('datetime-local', local(f.from));
      const until = input('datetime-local', local(f.until));
      const at = (node, given) => (node.value === local(given) ? given || null : node.value ? new Date(node.value).getTime() : null);
      return {
        body: [
          el('p', { class: 'small', text: f.label + (f.price ? ' – ' + f.price + ' 🔨' : ' – cena 0, więc nie stoi w Sklepie') }),
          el('div', { class: 'pf-grid' }, [field('Od kiedy (puste = od zaraz)', from), field('Do kiedy', until)]),
          el('p', { class: 'small', text: 'Po tej dacie nikt nowy jej nie dostanie – ani w Sklepie, ani kodem, ani w giveawayu. ' + keep }),
          f.inPlus ? out.row : null,
          f.inPlus ? el('p', { class: 'small muted', text: 'Gracze, którzy noszą ją tylko dzięki Hammer+, przestaną ją mieć – muszą ją kupić.' }) : null,
        ],
        summary: () => 'Ustawić edycję limitowaną: ' + f.label + (at(until, f.until) ? ' do ' + nice(at(until, f.until)) : '') + '?',
        run: () => adminApi('PUT', 'shop/limited', { key: f.key, from: at(from, f.from), until: at(until, f.until), outOfPlus: Boolean(f.inPlus) && out.box.checked }).then((r) => ({ note: 'Edycja limitowana: ' + f.label + ' do ' + nice(r.row.until) })),
      };
    }
    if (a.type === 'codeitem') {
      const name = input('text', f.name, { maxlength: '40' });
      const code = input('text', f.code, { maxlength: '24', autocomplete: 'off', spellcheck: 'false', class: 'mono' });
      const max = input('number', f.maxPeople, { min: '1', step: '1', placeholder: 'bez limitu' });
      const days = input('number', f.days, { min: '1', step: '1', placeholder: 'na zawsze' });
      const valid = input('number', f.validDays, { min: '1', max: '1000', step: '1', placeholder: 'bez końca' });
      const og = checkbox('Odznaka OG w launcherze', f.og);
      const plusOnly = checkbox('Tylko dla graczy z Hammer+', f.plusOnly);
      const nicks = input('text', f.nicks, { maxlength: '2000', placeholder: 'puste = dla każdego' });
      return {
        body: [
          el('p', { class: 'small muted', text: f.label + ' – gracz wpisuje kod w launcherze: Szafa → „Mam kod”.' }),
          el('div', { class: 'pf-grid' }, [field('Nazwa', name), field('Kod', code)]),
          el('div', { class: 'pf-grid' }, [field('Ile osób może go dostać', max), field('Na ile dni', days)]),
          field('Przez ile dni działa kod', valid, 'Potem nikt nowy go nie użyje. Kto zdążył, zatrzymuje rzecz.'),
          og.row, plusOnly.row, field('Tylko dla tych kont Minecraft', nicks),
        ],
        summary: () => 'Dodać przedmiot „' + name.value.trim() + '” na kod ' + code.value.trim().toUpperCase() + '?',
        run: () => {
          const body = { type: f.slot === 'emote' ? 'emote' : 'cosmetic', name: name.value.trim(), code: code.value.trim(), maxPeople: max.value, days: days.value, expiresAt: Number(valid.value) > 0 ? Date.now() + Number(valid.value) * 86400000 : '', og: og.box.checked, plusOnly: plusOnly.box.checked, nicks: nicks.value };
          if (f.slot === 'emote') body.emote = f.id;
          else { body.slot = f.slot; body.ref = f.id; }
          return adminApi('POST', 'codes/items', body).then((r) => ({ note: 'Przedmiot „' + r.item.name + '” na kod ' + r.item.code + ' działa', copy: r.item.code, copyHint: 'Kod do wysłania graczom – wpisują go w launcherze: Szafa → „Mam kod”:' }));
        },
      };
    }
    if (a.type === 'gift') {
      // „Kod-prezent” (src/web/giftcodes.js): the prizes as chips (✕ takes one out), the people, the validity
      const parts = (f.parts || []).slice();
      const chips = el('div', { class: 'pf-gw-chips' });
      const drawChips = () => {
        chips.replaceChildren(...(parts.length ? parts.map((p, i) => el('span', { class: 'pf-gw-chip' }, [
          el('span', { text: p.label }),
          el('button', { type: 'button', class: 'pf-gw-x', title: 'Usuń', 'aria-label': 'Usuń: ' + p.label, text: '✕', onclick: () => { parts.splice(i, 1); drawChips(); } }),
        ])) : [el('span', { class: 'small muted', text: 'nic – dodaj nagrody w panelu albo poproś Hammer AI jeszcze raz' })]));
      };
      drawChips();
      const name = input('text', f.name, { maxlength: '60', placeholder: 'puste = nazwa z nagród' });
      const code = input('text', f.code, { maxlength: '24', autocomplete: 'off', spellcheck: 'false', class: 'mono', placeholder: 'puste = losowy (HG-…)' });
      const max = input('number', f.maxUses, { min: '1', step: '1' });
      const days = input('number', f.days, { min: '1', step: '1', placeholder: 'bez końca' });
      const note = input('text', f.note, { maxlength: '200', placeholder: 'opcjonalnie – dla kogo' });
      return {
        body: [
          el('p', { class: 'small muted', text: 'Gracz wpisuje kod w launcherze: Szafa → „Mam kod” – wszystko trafia na konto Minecraft zalogowane w launcherze, raz na konto.' }),
          el('div', { class: 'pf-gw-set' }, [el('b', { class: 'small', text: '🎁 Kod daje' }), chips]),
          el('div', { class: 'pf-grid' }, [field('Nazwa', name), field('Kod', code)]),
          el('div', { class: 'pf-grid' }, [field('Ilu osobom zadziała', max), field('Ważny przez dni', days)]),
          field('Notatka', note),
        ],
        summary: () => 'Zrobić kod-prezent (' + parts.map((p) => p.label).join(' · ') + ') dla ' + (Number(max.value) || 1) + ' ' + people(Number(max.value) || 1) + '?',
        run: () => {
          if (!parts.length) return Promise.reject(new Error('Kod musi coś dawać – dodaj nagrodę.'));
          const body = { parts: parts.map((p) => ({ type: p.type, ...(p.amount !== undefined && { amount: p.amount }), ...(p.days !== undefined && { days: p.days }), ...(p.key !== undefined && { key: p.key }) })), name: name.value.trim(), code: code.value.trim(), maxUses: max.value, days: days.value, note: note.value, from: 'agent' };
          return adminApi('POST', 'codes/gifts', body).then((r) => ({ note: 'Kod-prezent „' + r.gift.name + '” działa', copy: r.gift.code, copyHint: 'Kod do wysłania – gracz wpisuje go w launcherze: Szafa → „Mam kod”:' }));
        },
      };
    }
    return null;
  }
  // The way back: each kind of card belongs to a tab of the admin panel – „Otwórz w panelu” leads there (/admin#kody).
  const PANEL_TAB = { plan: 'cennik', release: 'wersje', news: 'aktualnosci', announcement: 'ogloszenia', alert: 'komunikat', grant: 'plus', hammers: 'mlotki', promo: 'kody', codeitem: 'kody-przedmioty', limited: 'limitowane', gift: 'kody-prezenty', featured: 'serwery', season: 'motyw' };
  const PANEL_TAB_NAME = { cennik: 'Cennik w złotych', mlotki: 'Młotki graczy', 'kody-przedmioty': 'Przedmioty na kod', limitowane: 'Edycje limitowane', 'kody-prezenty': 'Kody-prezenty', motyw: 'Motyw sezonowy', plus: 'Kody Hammer+', wersje: 'Wersje launchera', aktualnosci: 'Aktualności', ogloszenia: 'Ogłoszenia', komunikat: 'Komunikat', sklep: 'Sklep', kody: 'Kody', serwery: 'Polecane serwery' };
  function panelLink(a, text) {
    const tab = PANEL_TAB[a.type];
    return tab ? el('a', { class: 'small panel-go', href: '/admin#' + tab, title: 'Panel admina → ' + (PANEL_TAB_NAME[tab] || tab), text: text || 'Otwórz w panelu →' }) : null;
  }
  function panelCard(a, id, index) {
    const head = el('b', { text: PANEL_TITLE[a.type] || 'Zmiana w panelu' });
    if (a.done) return el('div', { class: 'draft action done' }, [head, el('p', { class: 'small', text: '✓ ' + a.done.note + ' · ' + fmtTime(a.done.at) }), panelLink(a)]);
    const form = panelForm(a);
    if (!form) return el('div');
    const card = el('div', { class: 'draft action pcard' });
    const error = el('p', { class: 'small bad-text', role: 'alert', hidden: '' });
    const go = el('button', { type: 'button', class: 'btn primary', text: '✓ Zrób to' });
    go.addEventListener('click', () => {
      if (!confirm(form.summary())) return;
      go.disabled = true;
      error.hidden = true;
      core('thinking');
      form
        .run()
        .then((r) => {
          core('idle', subtitle);
          toast('ok', r.note + '.', 7000);
          const after = [head, el('p', { class: 'small', text: '✓ ' + r.note })];
          if (r.code) {
            const copy = el('button', { type: 'button', class: 'btn small', text: 'Kopiuj kod' });
            copy.addEventListener('click', () => navigator.clipboard.writeText(r.code).then(() => toast('ok', 'Skopiowano.'), () => toast('bad', 'Zaznacz kod i skopiuj ręcznie.')));
            after.push(el('p', { class: 'small muted', text: 'Wyślij go graczowi – wpisuje go w launcherze: Sklep → „Hammer+ i młotki” → „Mam kod”. Kod widzisz tylko teraz.' }), el('code', { class: 'code-box', text: r.code }), el('div', { class: 'row' }, [copy]));
          }
          if (r.copy) {
            const copyIt = el('button', { type: 'button', class: 'btn small', text: 'Kopiuj' });
            copyIt.addEventListener('click', () => navigator.clipboard.writeText(r.copy).then(() => toast('ok', 'Skopiowano.'), () => toast('bad', 'Zaznacz i skopiuj ręcznie.')));
            after.push(el('p', { class: 'small muted', text: r.copyHint || '' }), el('code', { class: 'code-box', text: r.copy }), el('div', { class: 'row' }, [copyIt]));
          }
          const back = panelLink(a, 'Zobacz to w panelu →');
          if (back) after.push(back);
          card.replaceChildren(...after);
          card.classList.add('done');
          if (id) api('POST', 'actions/done', { id, index, note: r.note }).catch(() => null);
          refresh();
        })
        .catch((err) => {
          go.disabled = false;
          core('error');
          setTimeout(() => core('idle', subtitle), 3000);
          error.textContent = err.message;
          error.hidden = false;
        });
    });
    card.append(head, ...form.body.filter(Boolean), error, el('div', { class: 'row' }, [go, el('span', { class: 'muted small', text: 'Możesz najpierw poprawić pola.' }), panelLink(a, 'albo zrób to w panelu →')]));
    return card;
  }
  /* ── The bot itself: deploy a new version from GitHub, restart, roll back, the installer from GitHub Actions ── */
  /** Waits until the bot answers again after a restart → onBack(); gives up after 3 minutes → onLost(). */
  function waitForReturn(onBack, onLost) {
    const t0 = Date.now();
    let sawDown = false;
    const tick = () =>
      fetch('/api/agent/me', { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' } })
        .then((r) => {
          if (!r.ok) throw new Error(String(r.status));
          return r.json();
        })
        .then(() => {
          if (sawDown || Date.now() - t0 > 25000) onBack();
          else setTimeout(tick, 2000);
        })
        .catch(() => {
          sawDown = true;
          if (Date.now() - t0 > 180000) onLost();
          else setTimeout(tick, 2500);
        });
    setTimeout(tick, 3500);
  }
  /** Follows a background job (deploy / installer) → resolves with its result, rejects with its error. */
  function followJob(name, onStep) {
    return new Promise((resolve, reject) => {
      const tick = () =>
        api('GET', 'bot/job')
          .then((j) => {
            const job = j[name];
            if (!job) return reject(new Error('Zadanie zniknęło – odśwież stronę.'));
            if (job.state === 'running') {
              onStep(job.step);
              return setTimeout(tick, 1500);
            }
            return job.state === 'done' ? resolve(job.result) : reject(new Error(job.error || 'Nie udało się.'));
          })
          .catch(() => setTimeout(tick, 3000)); // a restart in between – try again
      setTimeout(tick, 800);
    });
  }
  const RESTART_NOTE = { panel: 'Restart przez panel WispByte.', exit: 'Bot zakończy proces, a panel WispByte uruchomi go ponownie (gdyby nie wrócił w ciągu minuty – kliknij „Start” w panelu).' };
  /** A card for the bot – in the conversation (id, index: to keep „done”) or in the side card (no id). */
  function botCard(a, id, index) {
    const titles = { deploy: '🔄 Nowa wersja bota', restart: '🔁 Restart bota', rollback: '↩️ Cofnij ostatnie wdrożenie', installer: '📥 Instalator launchera z GitHuba' };
    const head = el('b', { text: titles[a.op] || 'Bot' });
    if (a.done) return el('div', { class: 'draft action done' }, [head, el('p', { class: 'small', text: '✓ ' + a.done.note + ' · ' + fmtTime(a.done.at) })]);
    const card = el('div', { class: 'draft action pcard bot-action' });
    const status = el('p', { class: 'small muted step', hidden: '' });
    const error = el('pre', { class: 'small bad-text err-box', role: 'alert', hidden: '' });
    const body = [];
    let label = '';
    let sure = '';
    if (a.op === 'deploy') {
      body.push(el('p', { class: 'small', text: (a.unknown ? 'Wersja na serwerze nie jest znana (wgrana z ZIP-a) – najnowsze zmiany:' : 'Co przyjdzie:') }));
      body.push(el('ul', { class: 'commits' }, (a.pending || []).map((c) => el('li', {}, [el('code', { text: c.short }), ' ' + c.message]))));
      body.push(el('p', { class: 'small muted', text: 'Przed podmianą bot sprawdzi nową wersję (npm run check) – gdy coś jest nie tak, nic się nie zmieni. Restart tylko wtedy, gdy zmienił się kod bota – same zmiany strony i panelu działają od razu. ' + (RESTART_NOTE[a.restart] || '') }));
      label = '🔄 Wdróż';
      sure = 'Wdrożyć wersję ' + a.short + '? Gdy zmienił się kod bota, strona i bot Discord znikną na kilkanaście sekund (restart).';
    } else if (a.op === 'restart') {
      body.push(el('p', { class: 'small muted', text: 'Bot i strona znikną na kilkanaście sekund. Po zmianie .env restart zwykle nie jest potrzebny – zapisany plik bot wczytuje sam (poza DISCORD_TOKEN, GUILD_ID, WEB_PORT). ' + (RESTART_NOTE[a.restart] || '') }));
      label = '🔁 Zrestartuj';
      sure = 'Zrestartować bota? Strona i bot Discord znikną na kilkanaście sekund.';
    } else if (a.op === 'rollback') {
      body.push(el('p', { class: 'small muted', text: 'Pliki sprzed ostatniego wdrożenia wrócą – restart tylko, gdy zmienił się kod bota.' }));
      label = '↩️ Cofnij wdrożenie';
      sure = 'Cofnąć ostatnie wdrożenie?';
    } else if (a.op === 'installer') {
      const f = a.artifact || {};
      body.push(el('p', { class: 'small', text: 'Zbudowany ' + fmtTime(f.at) + ' z commita ' + (f.sha || '?') + (f.size ? ' · ' + Math.round(f.size / 1048576) + ' MB (paczka)' : '') + '.' }));
      body.push(el('p', { class: 'small muted', text: 'Bot pobierze go z GitHub Actions prosto na serwer. Potem pojawi się karta publikacji wersji.' }));
      label = '📥 Pobierz na serwer';
      sure = 'Pobrać instalator z GitHuba na serwer? (Opublikujesz go osobnym kliknięciem.)';
    }
    const go = el('button', { type: 'button', class: 'btn primary', text: label });
    const finish = (note) => {
      card.replaceChildren(head, el('p', { class: 'small', text: '✓ ' + note }));
      card.classList.add('done');
      if (id) api('POST', 'actions/done', { id, index, note }).catch(() => null);
    };
    const failed = (err) => {
      go.disabled = false;
      status.hidden = true;
      core('error');
      setTimeout(() => core('idle', subtitle), 3000);
      error.textContent = err.message;
      error.hidden = false;
    };
    /** No restart was needed (only the site's files changed): they work already – the page reloads itself to show them. */
    const liveNow = (doneNote) => {
      core('idle', subtitle);
      finish(doneNote + ' – bez restartu, działa od razu');
      toast('ok', 'Wdrożono bez restartu – odświeżam stronę za chwilę…', 4000);
      setTimeout(() => location.reload(), 3500);
    };
    const comeBack = (doneNote) => {
      status.textContent = '⏳ Bot się restartuje – czekam, aż wróci…';
      status.hidden = false;
      core('thinking', 'Restart…');
      waitForReturn(
        () => {
          core('idle', subtitle);
          if (!$('bot-slot').contains(card)) $('bot-slot').replaceChildren(); // a side card opened before is out of date now
          api('GET', 'bot')
            .then((b) => finish(doneNote + (b.current ? ' – działa wersja ' + b.current.short : '')))
            .catch(() => finish(doneNote));
          toast('ok', 'Bot wrócił po restarcie.', 6000);
          refresh();
        },
        () => failed(new Error('Bot nie wrócił w ciągu 3 minut. Zajrzyj do konsoli w panelu WispByte – ewentualnie kliknij „Start”.')),
      );
    };
    go.addEventListener('click', () => {
      if (!confirm(sure)) return;
      go.disabled = true;
      error.hidden = true;
      status.hidden = false;
      status.textContent = '⏳ Zaczynam…';
      core('thinking');
      if (a.op === 'deploy') {
        api('POST', 'bot/deploy', { sha: a.sha })
          .then(() => followJob('deploy', (step) => (status.textContent = '⏳ ' + step)))
          .then((r) => (r.restarting === false ? liveNow : comeBack)('Wdrożono ' + r.short + ' (' + r.changed + ' zmienionych, ' + r.added + ' nowych plików)' + (r.warn ? ' – ' + r.warn : '')))
          .catch(failed);
      } else if (a.op === 'restart') {
        api('POST', 'bot/restart').then(() => comeBack('Bot zrestartowany')).catch(failed);
      } else if (a.op === 'rollback') {
        api('POST', 'bot/rollback').then((r) => (r.restarting === false ? liveNow : comeBack)('Cofnięto wdrożenie ' + String(r.undone).slice(0, 7))).catch(failed);
      } else if (a.op === 'installer') {
        api('POST', 'bot/installer', { id: a.artifact && a.artifact.id })
          .then(() => followJob('installer', (step) => (status.textContent = '⏳ ' + step)))
          .then((r) => {
            core('idle', subtitle);
            finish('Na serwerze: ' + r.files.join(', '));
            if (r.action) card.after(panelCard(r.action, null, 0));
            else if (r.note) toast('bad', r.note, 9000);
          })
          .catch(failed);
      }
    });
    card.append(head, ...body, status, error, el('div', { class: 'row' }, [go]));
    return card;
  }
  function sideCard(build) {
    const slot = $('bot-slot');
    slot.replaceChildren(el('p', { class: 'small muted', text: 'Sprawdzam…' }));
    build()
      .then((card) => slot.replaceChildren(card))
      .catch((err) => slot.replaceChildren(el('p', { class: 'small bad-text', text: err.message })));
  }
  function wireBot() {
    $('bot-check').addEventListener('click', checkBot);
    $('bot-restart').addEventListener('click', () => sideCard(() => Promise.resolve(botCard({ kind: 'bot', op: 'restart', restart: (lastLive && lastLive.bot && lastLive.bot.restart) || 'exit' }))));
  }
  /** A button the AI prepared under its answer. */
  function actionCard(a) {
    const p = (lastLive && lastLive.premiere) || {};
    const card = el('div', { class: 'draft action' });
    const done = (text) => card.replaceChildren(el('b', { text }));
    if (a.kind === 'open') {
      if (p.locked === false && p.openedAt) return el('div', { class: 'draft action' }, [el('b', { text: '🚀 Premiera wystartowała ' + fmtTime(p.openedAt) })]);
      card.append(el('b', { text: '🚀 Start premiery' }), el('p', { class: 'small muted', text: 'Sprawdź ogłoszenie – możesz je poprawić albo wyłączyć.' }), startForm(() => done('🚀 Wystartowało – pobieranie otwarte.')));
    } else {
      if (p.locked) return el('div', { class: 'draft action' }, [el('b', { text: '🔒 Pobieranie jest zablokowane do premiery' })]);
      card.append(el('b', { text: '🔒 Blokada do premiery' }), lockButton(() => done('🔒 Zablokowane do premiery.')));
    }
    return card;
  }
  function celebrate() {
    core('speaking', 'Premiera! 🚀');
    const layer = el('div', { class: 'confetti', 'aria-hidden': 'true' });
    for (let i = 0; i < 80; i += 1) layer.appendChild(el('i', { class: 'c' + (i % 5) + ' d' + (i % 7) + ' x' + (i % 10) }));
    document.body.appendChild(layer);
    setTimeout(() => layer.remove(), 4200);
    setTimeout(() => core('idle', subtitle), 4500);
  }
  function renderPremiere(live) {
    const p = live.premiere;
    const card = $('premiere-card');
    // after „Startujemy” the premiere is history: its card, its tile and its chat chip go away
    $('chip-premiere').hidden = Boolean(p && p.finished);
    if (!p || p.finished) return (card.hidden = true);
    card.hidden = false;
    const when = countdown(p);
    const badge = $('premiere-badge');
    badge.className = 'badge ' + (p.locked ? 'warn' : p.openedAt ? 'ok' : '');
    badge.textContent = p.locked ? 'zablokowane do startu' : p.openedAt ? 'wystartowało' : 'pobieranie otwarte';
    $('premiere-title').textContent = p.label ? p.label + (when ? ' · ' + when : '') : 'Data premiery nie jest ustawiona';
    $('premiere-note').textContent = p.locked
      ? 'Strona pokazuje datę premiery zamiast pobierania. Ty i admini pobieracie normalnie. Powiedz mi „startujemy” albo kliknij poniżej.'
      : p.openedAt
        ? 'Pobieranie otwarte od ' + fmtTime(p.openedAt) + '. Gratulacje! 🎉'
        : 'Pobieranie nie ma blokady – kto wejdzie na stronę, może pobrać launcher' + (p.release ? '' : ' (gdy wgrasz wersję)') + '.';
    const items = live.checklist || [];
    $('checklist').replaceChildren(
      ...items.map((c) =>
        el('li', { class: 'check-' + String(c.ok) }, [el('span', { class: 'mark', 'aria-hidden': 'true', text: CHECK[String(c.ok)] }), el('span', { class: 'grow' }, [el('span', { text: c.label }), c.hint && c.ok !== true ? el('span', { class: 'hint', text: c.hint }) : null])]),
      ),
    );
    const box = $('premiere-actions');
    const key = [p.locked, Boolean(p.release), Boolean(p.openedAt)].join('/');
    if (box.dataset.key === key) return; // the same state: the form (and what the owner typed in it) stays
    box.dataset.key = key;
    if (p.locked && p.release) box.replaceChildren(startForm());
    else if (p.locked) box.replaceChildren(el('p', { class: 'muted small', text: 'Najpierw instalator na stronę: zakładka „Bot i GitHub” → „Instalator z GitHuba” (albo Panel admina → Launcher → Wersje launchera, także plik z komputera) – potem możesz wystartować.' }));
    else if (!p.openedAt) box.replaceChildren(lockButton());
    else box.replaceChildren();
    const sub = p.locked ? 'Premiera ' + (when || p.label || '') : p.openedAt ? 'Po premierze 🚀' : null;
    if (sub && $('core').dataset.state === 'idle') $('core-sub').textContent = subtitle + ' · ' + sub;
  }

  /* ── tasks for Claude Code ── */
  function createTask(text) {
    return api('POST', 'tasks', { text })
      .then((data) => {
        const w = data.wake || {};
        toast('ok', w.fired ? 'Zadanie ' + data.task.id + ' wysłane – Claude Code już nad nim siedzi.' : 'Zadanie ' + data.task.id + ' zapisane. ' + wakeWhy(w.reason), 7000);
        openDeck('claude');
        refresh();
        return data;
      })
      .catch((err) => {
        toast('bad', err.message);
        throw err;
      });
  }
  function wakeWhy(reason) {
    if (reason === 'limit') return 'Dzisiejszy limit pobudek się skończył – Claude Code weźmie je przy najbliższym przeglądzie.';
    if (reason === 'error') return 'Nie udało się obudzić Claude Code (sprawdź AGENT_FIRE_URL / AGENT_FIRE_TOKEN) – weźmie je przy najbliższym przeglądzie.';
    return 'Claude Code weźmie je przy najbliższym przeglądzie (8:37 albo 20:37).';
  }
  function taskAction(task, action) {
    if (action === 'reject' && !confirm('Odrzucić propozycję do zadania ' + task.id + '?')) return;
    if (action === 'cancel' && !confirm('Anulować zadanie ' + task.id + '?')) return;
    api('POST', 'tasks/' + task.id + '/' + action, {})
      .then((data) => {
        if (action === 'approve') toast('ok', data.wake && data.wake.fired ? 'Zatwierdzone – Claude Code wprowadza zmiany.' : 'Zatwierdzone. ' + wakeWhy(data.wake && data.wake.reason), 7000);
        refresh();
      })
      .catch((err) => toast('bad', err.message));
  }
  const WHO = { owner: 'Ty', claude: 'Claude Code' };
  const STATE_WORD = { queued: 'zlecone', working: 'pracuje', proposal: 'plan', approved: 'zatwierdzone', done: 'zrobione', failed: 'nie wyszło', rejected: 'odrzucone', cancelled: 'anulowane' };
  const OPEN_STATES = ['queued', 'working', 'proposal', 'approved'];
  const STEPS = ['Zlecone', 'Plan', 'Zatwierdzone', 'Zrobione'];
  let taskFilter = store.get('tasks') === 'all' ? 'all' : 'open';
  const repoUrl = () => 'https://github.com/' + ((lastLive && lastLive.repo) || '120FpsPlayer/Hammer-Launcher');
  /** How far the task got: 0 zlecone · 1 plan · 2 zatwierdzone · 3 zrobione (a closed one stops where it was). */
  function stepOf(t) {
    const was = (state) => t.log.some((l) => l.state === state);
    if (t.state === 'done') return 3;
    if (t.state === 'approved' || was('approved')) return 2;
    if (t.state === 'proposal' || was('proposal')) return 1;
    return 0;
  }
  function stepper(t) {
    const at = stepOf(t);
    const ended = ['failed', 'rejected', 'cancelled'].includes(t.state);
    return el(
      'ol',
      { class: 'stepper' + (ended ? ' ended' : ''), 'aria-label': 'Postęp zadania' },
      STEPS.map((label, i) => el('li', { class: i < at ? 'past' : i === at ? (ended ? 'stop' : t.state === 'done' ? 'past' : 'now') : '' }, [el('span', { text: label })])),
    );
  }
  function nowLine(t) {
    const c = (lastLive && lastLive.claude) || {};
    if (t.state === 'queued') return 'Czeka na Claude Code – ' + (c.wake ? 'pobudka poszła, zaraz przyjdzie plan.' : 'weźmie je przy najbliższym przeglądzie (8:37 / 20:37).');
    if (t.state === 'working') return 'Claude Code nad tym pracuje…';
    if (t.state === 'proposal') return 'Plan jest gotowy – przeczytaj go i kliknij „Zatwierdź” albo „Odrzuć”.';
    if (t.state === 'approved') return 'Zatwierdzone – Claude Code wprowadza zmiany, testuje i wysyła commit.';
    if (t.state === 'done') return t.commit ? 'Zrobione – commit ' + t.commit.slice(0, 7) + '. Zmiany bota działają po wdrożeniu (Bot i GitHub → Sprawdź aktualizacje); launcher – po nowym instalatorze.' : 'Zrobione.';
    if (t.state === 'failed') return 'Nie wyszło – powód w ostatnim wpisie Claude Code.';
    if (t.state === 'rejected') return 'Odrzuciłeś propozycję.';
    if (t.state === 'cancelled') return 'Anulowane.';
    return t.stateLabel || t.state;
  }
  function renderTasks(tasks) {
    const list = $('tasks');
    const open = tasks.filter((t) => OPEN_STATES.includes(t.state));
    const shown = taskFilter === 'all' ? tasks : open;
    list.replaceChildren();
    if (!shown.length) {
      list.appendChild(el('li', { class: 'muted small empty-note', text: tasks.length ? 'Nic otwartego – wszystkie zadania są zamknięte (przełącz na „Wszystkie”).' : 'Brak zadań. Napisz wyżej, co zrobić – albo poproś Hammer AI o szkic.' }));
      return;
    }
    shown.slice(0, 20).forEach((t) => {
      const last = [...t.log].reverse().find((l) => l.who === 'claude');
      const actions = [];
      if (t.state === 'proposal') {
        actions.push(el('button', { type: 'button', class: 'btn small primary', text: 'Zatwierdź', onclick: () => taskAction(t, 'approve') }));
        actions.push(el('button', { type: 'button', class: 'btn small danger', text: 'Odrzuć', onclick: () => taskAction(t, 'reject') }));
      } else if (['queued', 'working'].includes(t.state)) {
        actions.push(el('button', { type: 'button', class: 'btn small', text: 'Anuluj', onclick: () => taskAction(t, 'cancel') }));
      }
      if (t.state === 'done' && t.commit) actions.push(el('button', { type: 'button', class: 'btn small primary', text: '🔄 Sprawdź wdrożenie bota', onclick: () => (openDeck('bot'), checkBot()) }));
      if (t.commit) actions.push(el('a', { class: 'btn small', href: repoUrl() + '/commit/' + t.commit, target: '_blank', rel: 'noopener', text: 'Commit ' + t.commit.slice(0, 7) }));
      if (t.session) actions.push(el('a', { class: 'btn small', href: t.session, target: '_blank', rel: 'noopener', text: 'Rozmowa Claude Code' }));
      const isOpen = OPEN_STATES.includes(t.state);
      list.appendChild(
        el('li', { class: 'task ' + t.state }, [
          el('div', { class: 'head' }, [el('span', { class: 'id', text: t.id }), el('span', { class: 'state ' + t.state, text: t.stateLabel }), el('span', { class: 'muted', text: 'zlecone ' + fmtTime(t.at) }), el('span', { class: 'muted right', text: ago(t.updatedAt) })]),
          stepper(t),
          el('div', { class: 'text', text: t.text }),
          el('p', { class: 'now-line small' }, [el('b', { text: 'Teraz: ' }), nowLine(t)]),
          last ? el('div', { class: 'last' }, [el('p', { class: 'last-head', text: (t.state === 'proposal' ? 'Plan Claude Code' : t.state === 'done' ? 'Wynik' : 'Claude Code') + ' · ' + fmtTime(last.at) }), rich(last.text)]) : null,
          actions.length ? el('div', { class: 'actions' }, actions) : null,
          t.log.length > 1
            ? el('details', isOpen ? { open: '' } : {}, [
                el('summary', { text: 'Przebieg (' + t.log.length + ' wpisów)' }),
                el(
                  'ol',
                  { class: 'log' },
                  t.log.map((l) => el('li', { class: l.who }, [el('span', { class: 'log-head', text: (WHO[l.who] || l.who) + ' · ' + fmtTime(l.at) + (l.state ? ' · ' + (STATE_WORD[l.state] || l.state) : '') + (l.commit ? ' · ' + String(l.commit).slice(0, 7) : '') }), el('div', {}, [rich(l.text)])])),
                ),
              ])
            : null,
        ]),
      );
    });
    if (shown.length > 20) list.appendChild(el('li', { class: 'muted small empty-note', text: '… i ' + (shown.length - 20) + ' starszych.' }));
  }
  function renderClaude(live) {
    const c = live.claude || {};
    const tasks = live.tasks || [];
    const proposals = tasks.filter((t) => t.state === 'proposal').length;
    const open = tasks.filter((t) => OPEN_STATES.includes(t.state)).length;
    $('claude-badge').className = 'badge ' + (proposals ? 'warn' : c.wake ? 'ok' : '');
    $('claude-badge').textContent = proposals ? proposals + ' czeka na Ciebie' : c.wake ? 'połączony' : 'przeglądy 2× dziennie';
    $('claude-note').textContent = c.wake
      ? 'Zadanie od razu budzi Claude Code (Twój plan Claude). Najpierw dostajesz plan – kod zmienia się dopiero po „Zatwierdź”, a potem wdrażasz go w zakładce Bot i GitHub.'
      : 'Pobudka nie jest ustawiona (AGENT_FIRE_URL / AGENT_FIRE_TOKEN w .env) – zadania Claude Code weźmie przy przeglądzie o 8:37 i 20:37.';
    const b = c.budget || {};
    const facts = [
      ['Pobudka od razu', c.wake ? 'tak' : 'nie – tylko przeglądy', c.wake ? 'ok' : 'warn'],
      ['Skrzynka (AGENT_INBOX_TOKEN)', c.inbox ? 'jest' : 'brak – Claude Code nie zobaczy zadań', c.inbox ? 'ok' : 'bad'],
      ['Pobudki dziś (Twoje / alarmy)', b.owner ? b.owner.used + ' z ' + b.owner.max + ' · ' + b.alerts.used + ' z ' + b.alerts.max : '–', b.owner && b.owner.used >= b.owner.max ? 'warn' : ''],
      ['Przeglądy automatyczne', 'codziennie 8:37 i 20:37', ''],
      ['Zadania otwarte / czeka na Ciebie', open + ' / ' + proposals, proposals ? 'warn' : ''],
    ];
    $('claude-facts').replaceChildren(...facts.map((f) => el('li', { class: f[2] ? 'f-' + f[2] : '' }, [el('span', { text: f[0] }), el('b', { text: f[1] })])));
    renderTasks(tasks);
    setCount('count-claude', proposals, true);
  }
  function setCount(id, n, hot) {
    const node = $(id);
    if (!node) return;
    node.hidden = !n;
    node.textContent = n ? String(n) : '';
    node.classList.toggle('hot', Boolean(hot && n));
  }

  /* ── the deck: Przegląd · Claude Code · Gracze · Panel admina · Bot i GitHub ── */
  const DECKS = ['przeglad', 'claude', 'gracze', 'panel', 'bot'];
  let deck = 'przeglad';
  function openDeck(name, { focus = false } = {}) {
    if (!DECKS.includes(name)) name = 'przeglad';
    deck = name;
    document.querySelectorAll('.deck-tabs [data-deck]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.deck === name)));
    DECKS.forEach((d) => ($('deck-' + d).hidden = d !== name));
    store.set('deck', name);
    try {
      history.replaceState(null, '', '#' + name);
    } catch (e) {
      /* fine */
    }
    if (name === 'gracze') loadReports();
    if (name === 'bot') loadBot();
    if (focus) {
      const tab = document.querySelector('.deck-tabs [data-deck="' + name + '"]');
      if (tab) tab.focus();
    }
  }

  /* ── the strip: the six things that matter right now – each opens its part ── */
  const SERVICE = { ok: 'działa', degraded: 'wolno', down: 'awaria', unknown: 'brak danych' };
  function tile(label, value, sub, state, target) {
    return el('button', { type: 'button', class: 'tile ' + (state || ''), onclick: () => openDeck(target, { focus: true }) }, [el('span', { class: 'tile-label', text: label }), el('b', { text: value }), el('span', { class: 'tile-sub', text: sub || '' })]);
  }
  function renderStrip(live) {
    const s = live.services || { list: [] };
    const down = s.list.filter((x) => x.state === 'down').map((x) => x.label);
    const slow = s.list.filter((x) => x.state === 'degraded').map((x) => x.label);
    const known = s.list.some((x) => x.state !== 'unknown');
    const p = live.premiere || {};
    const n = live.launcher || {};
    const r = live.reports || {};
    const tasks = live.tasks || [];
    const proposals = tasks.filter((t) => t.state === 'proposal').length;
    const panel = live.panel || {};
    const waiting = proposals + (panel.messages || 0) + (panel.gallery || 0);
    const bot = live.bot || {};
    const when = countdown(p);
    const tiles = [
      tile('Usługi', !known ? '…' : down.length ? 'awaria' : slow.length ? 'utrudnienia' : 'działają', down.concat(slow).join(', ') || 'Microsoft · Mojang · Modrinth · Fabric', !known ? '' : down.length ? 'bad' : slow.length ? 'warn' : 'ok', 'przeglad'),
      p.finished ? null : tile('Premiera', p.locked ? when || p.label || 'zablokowane' : p.openedAt ? 'wystartowała' : 'otwarte', p.locked ? 'pobieranie czeka na start' : p.openedAt ? 'od ' + fmtTime(p.openedAt) : 'bez blokady', p.locked ? 'warn' : p.openedAt ? 'ok' : '', 'przeglad'),
      tile('Launcher', n.release ? n.release : 'brak wersji', (n.downloadsToday || 0) + ' pobrań dziś · ' + (n.playing || 0) + ' w grze', n.release ? '' : 'bad', 'panel'),
      tile('Zgłoszenia 24 h', String(r.total || 0), r.alerts && r.alerts.length ? '⚠ ' + r.alerts.length + ' alarm(y)' : r.topics && r.topics[0] ? 'najczęściej: ' + r.topics[0].label : 'cisza', r.alerts && r.alerts.length ? 'warn' : '', 'gracze'),
      tile('Bot', bot.current ? bot.current.short : 'z ZIP-a', bot.current ? 'wdrożony ' + ago(bot.current.at) : 'wersja nieznana', '', 'bot'),
      tile('Czeka na Ciebie', String(waiting), [proposals ? proposals + ' plan(y)' : '', panel.messages ? panel.messages + ' wiad.' : '', panel.gallery ? panel.gallery + ' zdjęć' : ''].filter(Boolean).join(' · ') || 'nic', waiting ? 'warn' : 'ok', proposals ? 'claude' : 'panel'),
    ].filter(Boolean);
    $('strip').style.setProperty('--tiles', String(tiles.length));
    $('strip').replaceChildren(...tiles);
  }

  /* ── Przegląd ── */
  function miniChart(id, days) {
    const box = $(id);
    if (!box) return;
    const list = days || [];
    const max = Math.max(1, ...list.map((d) => d.value || 0));
    box.replaceChildren(
      ...list.map((d) => {
        const bar = el('i');
        bar.style.height = Math.max(2, Math.round(((d.value || 0) / max) * 100)) + '%';
        return el('div', { class: 'mc-bar', title: d.day + ': ' + (d.value || 0) }, [bar]);
      }),
    );
  }
  function renderOverview(live) {
    const s = live.services || { list: [] };
    const overall = s.list.length && s.list.every((x) => x.state === 'unknown') ? 'unknown' : s.overall; // (before the first checks)
    $('services-badge').className = 'badge ' + (overall === 'ok' ? 'ok' : overall === 'down' ? 'bad' : overall === 'degraded' ? 'warn' : '');
    $('services-badge').textContent = overall === 'ok' ? 'wszystko działa' : overall === 'down' ? 'awaria' : overall === 'degraded' ? 'utrudnienia' : 'brak danych';
    $('services').replaceChildren(...s.list.map((x) => el('li', {}, [el('span', { class: 'dot ' + x.state }), el('span', { class: 'grow', text: x.label }), el('span', { class: 'muted small', text: (SERVICE[x.state] || x.state) + (x.since && x.state !== 'ok' ? ' od ' + fmtTime(x.since) : '') })])));
    const n = live.launcher || {};
    const num = (value, label) => el('div', { class: 'num' }, [el('b', { text: value === null || value === undefined ? '–' : String(value) }), el('span', { text: label })]);
    $('nums').replaceChildren(num(n.downloadsToday, 'pobrania dziś'), num(n.downloads7, 'pobrania 7 dni'), num(n.playing, 'teraz w grze'), num(n.startsToday, 'uruchomienia dziś'), num(n.starts7, 'uruch. 7 dni'), num(n.plusActive, 'Hammer+ aktywne'));
    miniChart('chart-downloads', n.days && n.days.downloads);
    miniChart('chart-starts', n.days && n.days.starts);
    $('nums-more').textContent = ['Wersja na stronie: ' + (n.release || '–'), 'konta na stronie: ' + (n.accounts ?? '–')].join(' · ');
    renderJournal($('journal-short'), ((live.activity && live.activity.items) || []).slice(0, 6), true);
  }

  /* ── Gracze ── */
  let reportHours = Number(store.get('hours')) === 168 ? 168 : 24;
  let reportsAt = 0;
  function loadReports(force) {
    if (!force && Date.now() - reportsAt < 15000) return;
    reportsAt = Date.now();
    api('GET', 'reports?hours=' + reportHours)
      .then(renderReports)
      .catch((err) => $('excerpts').replaceChildren(el('li', { class: 'small bad-text', text: err.message })));
  }
  const barOf = (share) => {
    const i = el('i');
    i.style.width = Math.max(3, Math.round(share * 100)) + '%';
    return i;
  };
  const SOURCE_WORD = { ticket: 'ticket', report: 'launcher', launcher: 'launcher', status: 'status' };
  function renderReports(r) {
    $('reports-total').textContent = r.total ? r.total + ' zgłoszeń · ' + (r.hours === 168 ? '7 dni' : '24 h') : 'Tematy';
    const box = $('reports');
    box.replaceChildren();
    if (!r.total) box.appendChild(el('p', { class: 'muted small', text: 'Cisza – nikt nie zgłaszał problemów w tym czasie.' }));
    else {
      const max = Math.max(1, ...r.topics.map((t) => t.count));
      box.appendChild(el('ul', { class: 'topics bars' }, r.topics.map((t) => el('li', {}, [el('span', { class: 'grow', text: t.label }), el('span', { class: 'bar-track' }, [barOf(t.count / max)]), el('b', { text: String(t.count) })]))));
    }
    if (r.alerts && r.alerts.length) box.appendChild(el('ul', { class: 'alerts' }, r.alerts.map((a) => el('li', { text: '⚠ ' + a.label + ' – ' + a.count + ' zgłoszeń w ' + a.minutes + ' min · ' + fmtTime(a.at) + (a.fired ? ' · Claude Code obudzony' : '') }))));
    if (r.outages && r.outages.length) box.appendChild(el('p', { class: 'muted small', text: 'Awarie usług w tym czasie: ' + r.outages.map((o) => o.label + ' (' + fmtTime(o.at) + ')').join(', ') }));
    const list = $('excerpts');
    const items = r.signals || [];
    list.replaceChildren(
      ...(items.length
        ? items.map((x) =>
            el('li', {}, [
              el('div', { class: 'ex-head' }, [el('b', { text: x.topic || 'inne' }), el('span', { class: 'muted', text: [SOURCE_WORD[x.source] || x.source, x.launcher ? 'launcher ' + x.launcher : '', x.game ? 'MC ' + x.game : '', x.os || ''].filter(Boolean).join(' · ') }), el('span', { class: 'muted right', text: fmtTime(x.at) })]),
              x.excerpt ? el('q', { text: x.excerpt }) : el('span', { class: 'muted small', text: '(bez fragmentu)' }),
            ]),
          )
        : [el('li', { class: 'muted small', text: 'Brak zgłoszeń z treścią.' })]),
    );
    setCount('count-gracze', (r.alerts || []).length, true);
  }

  /* ── Panel admina: its state now and the shared „Dziennik zmian” ── */
  const LEVEL_WORD = { info: 'informacja', warning: 'ostrzeżenie', critical: 'ważne' };
  const SEASON_WORD = { auto: 'automatycznie (1 XII – 6 I)', christmas: 'świąteczny – włączony na stałe', normal: 'zwykły' };
  function stateRow(label, value, sub, tab, state) {
    return el('div', { class: 'ps-row' + (state ? ' ps-' + state : '') }, [
      el('dt', { text: label }),
      el('dd', {}, [el('b', { text: value }), sub ? el('span', { class: 'muted small', text: sub }) : null]),
      el('a', { class: 'small ps-go', href: '/admin#' + tab, text: 'zmień →' }),
    ]);
  }
  function renderPanel(live) {
    const p = live.panel || {};
    const rows = [];
    rows.push(stateRow('Komunikat w launcherze', p.alert ? '„' + p.alert.text + '”' : 'brak', p.alert ? (LEVEL_WORD[p.alert.level] || p.alert.level) + (p.alert.until ? ' · do ' + fmtTime(p.alert.until) : ' · do odwołania') : 'pasek na górze launchera jest schowany', 'komunikat', p.alert ? 'warn' : ''));
    if (p.season) rows.push(stateRow('Motyw sezonowy', p.season.current === 'christmas' ? '🎄 świąteczny' : 'zwykły', SEASON_WORD[p.season.mode] || p.season.mode, 'komunikat'));
    rows.push(stateRow('Wersja launchera', p.release ? p.release.version : 'brak', p.release ? 'opublikowana ' + fmtTime(p.release.at) + ' · ' + p.release.downloads + ' pobrań · wersji na liście: ' + p.release.count : 'przycisk „Pobierz” na stronie jest wyłączony', 'wersje', p.release ? '' : 'bad'));
    rows.push(stateRow('Aktualności', String((p.news && p.news.count) || 0), p.news && p.news.latest ? 'ostatnia: „' + p.news.latest.title + '” · ' + fmtTime(p.news.latest.at) : 'brak', 'aktualnosci'));
    const plans = (p.plus && p.plus.plans) || [];
    rows.push(stateRow('Hammer+ – cennik', plans.length ? plans.length + ' plan(y)' : 'sprzedaż wyłączona', plans.map((x) => x.name + ' ' + money(x.price / 100, p.plus.currency)).join(' · ') + (p.plus && p.plus.active !== null && p.plus.active !== undefined ? (plans.length ? ' · ' : '') + 'aktywne konta: ' + p.plus.active : ''), 'plus'));
    rows.push(stateRow('Ostatnie ogłoszenie (Discord)', p.announcement ? '„' + p.announcement.title + '”' : 'brak', p.announcement ? fmtTime(p.announcement.at) : '', 'ogloszenia'));
    rows.push(stateRow('Wiadomości ze strony', p.messages ? p.messages + ' nieprzeczytane' : 'wszystko przeczytane', '', 'wiadomosci', p.messages ? 'warn' : ''));
    rows.push(stateRow('Galeria graczy', p.gallery ? p.gallery + ' do sprawdzenia' : 'nic nie czeka', '', 'spolecznosc', p.gallery ? 'warn' : ''));
    if (p.featured !== null && p.featured !== undefined) rows.push(stateRow('Polecane serwery', String(p.featured), '', 'serwery'));
    if (p.partners !== null && p.partners !== undefined) rows.push(stateRow('Partnerzy i streamerzy', String(p.partners), '', 'partnerstwa'));
    $('panel-state').replaceChildren(...rows);
    setCount('count-panel', (p.messages || 0) + (p.gallery || 0));
    renderJournal($('journal'), ((live.activity && live.activity.items) || []).filter((i) => !journalSource || i.source === journalSource));
  }
  const SOURCE_LABEL = { panel: 'Panel', agent: 'Hammer AI', claude: 'Claude Code', bot: 'Bot' };
  // (the server names each line's kind – its icon, its name and the panel's tab: src/web/activity.js LOOKS; this is the list for older answers)
  const AREA_TAB = { news: 'aktualnosci', alert: 'komunikat', season: 'komunikat', releases: 'wersje', plus: 'plus', offers: 'plus', shop: 'sklep', codes: 'kody', contests: 'konkursy', orders: 'zamowienia', discord: 'pulpit', announcements: 'ogloszenia', messages: 'wiadomosci', partners: 'partnerstwa', featured: 'serwery', community: 'spolecznosc', stats: 'pulpit', premiere: 'pulpit' };
  const AREA_DECK = { tasks: ['claude', 'zadania →'], bot: ['bot', 'bot →'] };
  let journalSource = '';
  function renderJournal(list, items, short) {
    if (!list) return;
    list.replaceChildren(
      ...(items.length
        ? items.map((i) => {
            const deck = AREA_DECK[i.area];
            const tab = i.go === undefined ? AREA_TAB[i.area] : i.go;
            const go = deck ? el('button', { type: 'button', class: 'link-btn small', text: deck[1], onclick: () => openDeck(deck[0]) }) : tab ? el('a', { class: 'small', href: '/admin#' + tab, text: 'w panelu →' }) : null;
            return el('li', { class: 'j-' + i.source + ' k-' + i.area }, [
              el('span', { class: 'j-kind', title: i.label || '', 'aria-hidden': 'true', text: i.icon || '•' }),
              el('div', { class: 'j-body' }, [
                el('div', { class: 'j-text' }, [inline(i.text)]),
                el('div', { class: 'j-meta' }, [
                  el('span', { class: 'src src-' + i.source, text: SOURCE_LABEL[i.source] || i.source }),
                  i.label ? el('span', { class: 'j-label', text: i.label }) : null,
                  el('span', { class: 'muted small', text: [i.by && i.by.name, fmtTime(i.at)].filter(Boolean).join(' · ') }),
                ]),
              ]),
              short ? null : go,
            ]);
          })
        : [el('li', { class: 'muted small empty-note', text: 'Jeszcze nic się nie zmieniło – tu pojawi się każda zmiana z panelu, Hammer AI, od Claude Code i to, co bot zrobił sam.' })]),
    );
  }

  /* ── Bot i GitHub ── */
  function renderBot(bot) {
    if (!bot) return;
    $('bot-badge').className = 'badge ' + (bot.current ? 'ok' : '');
    $('bot-badge').textContent = bot.current ? bot.current.short : 'wersja z ZIP-a';
    $('bot-note').textContent = bot.current ? bot.current.message + ' · wdrożona ' + fmtTime(bot.current.at) : 'Wersja nieznana – wgrana ręcznie. Pierwsze wdrożenie z tej strony ją zapamięta.';
    $('bot-installer').hidden = !bot.installer;
  }
  let botAt = 0;
  function loadBot(force) {
    if (!force && Date.now() - botAt < 30000) return Promise.resolve(null);
    botAt = Date.now();
    return api('GET', 'bot' + (force ? '?fresh=1' : ''))
      .then((b) => {
        renderBotDetail(b);
        return b;
      })
      .catch((err) => {
        $('bot-facts').replaceChildren(el('li', { class: 'f-bad' }, [el('span', { text: 'GitHub' }), el('b', { text: err.message })]));
        return null;
      });
  }
  function renderBotDetail(b) {
    renderBot(b);
    const g = b.github || {};
    const facts = [
      ['Działa', b.current ? b.current.short + ' – ' + b.current.message : 'nieznana wersja (z ZIP-a)', b.current ? 'ok' : ''],
      ['Na GitHubie', g.error ? 'nie udało się sprawdzić: ' + g.error : g.upToDate ? 'nic nowego – bot jest aktualny' : g.latest ? (g.pending || []).length + ' zmian(y) czeka – najnowsza ' + g.latest.short : 'brak zmian bota', g.error ? 'bad' : g.upToDate ? 'ok' : g.latest ? 'warn' : ''],
      ['Restart', b.restart === 'panel' ? 'przez API panelu WispByte' : 'proces się kończy, WispByte uruchamia go ponownie', ''],
      ['Cofnięcie wdrożenia', b.canRollback ? 'możliwe (pliki sprzed ostatniego wdrożenia są zapisane)' : 'nie ma czego cofać', ''],
    ];
    $('bot-facts').replaceChildren(...facts.map((f) => el('li', { class: f[2] ? 'f-' + f[2] : '' }, [el('span', { text: f[0] }), el('b', { text: f[1] })])));
    const slot = $('bot-slot');
    if (!slot.querySelector('.bot-action:not(.done)')) {
      if (!g.error && g.latest && !g.upToDate) slot.replaceChildren(botCard({ kind: 'bot', op: 'deploy', sha: g.latest.sha, short: g.latest.short, pending: g.pending, unknown: g.unknown, restart: g.restart }));
      else if (b.canRollback) slot.replaceChildren(el('div', { class: 'row' }, [el('button', { type: 'button', class: 'btn small', text: '↩️ Cofnij ostatnie wdrożenie', onclick: () => slot.replaceChildren(botCard({ kind: 'bot', op: 'rollback', restart: b.restart })) })]));
      else slot.replaceChildren();
    }
    // the installer: what GitHub built vs what the site gives
    const info = $('installer-info');
    const built = b.built;
    const rel = b.release;
    const lines = [];
    lines.push(el('p', {}, [el('span', { text: 'Na stronie: ' }), el('b', { text: rel ? rel.version + ' (opublikowana ' + fmtTime(rel.at) + ')' : 'brak opublikowanej wersji' })]));
    if (!b.installer) lines.push(el('p', { class: 'muted', text: 'Pobieranie z GitHuba wymaga GITHUB_TOKEN w .env bota (token tylko do odczytu „Contents” i „Actions”). Bez niego wgrywasz plik w Panelu admina → Wersje launchera.' }));
    else if (built && built.error) lines.push(el('p', { class: 'bad-text', text: 'GitHub: ' + built.error }));
    else if (built) lines.push(el('p', {}, [el('span', { text: 'GitHub zbudował: ' }), el('b', { text: 'commit ' + built.sha + ' · ' + fmtTime(built.at) }), built.size ? el('span', { class: 'muted', text: ' · ' + Math.round(built.size / 1048576) + ' MB' }) : null]));
    else lines.push(el('p', { class: 'muted', text: 'GitHub nie ma jeszcze zbudowanego instalatora dla gałęzi (albo wygasł po 90 dniach).' }));
    info.replaceChildren(...lines);
    $('bot-installer').hidden = !(b.installer && built && !built.error);
    $('bot-installer').onclick = () => $('installer-slot').replaceChildren(botCard({ kind: 'bot', op: 'installer', artifact: built }));
  }
  function checkBot() {
    sideCard(() =>
      api('GET', 'bot?fresh=1').then((b) => {
        botAt = Date.now();
        renderBotDetail(b);
        const g = b.github || {};
        if (g.error) throw new Error(g.error);
        if (g.upToDate) return el('p', { class: 'small', text: '✓ Bot działa na najnowszej wersji (' + g.latest.short + ').' });
        if (!g.latest) return el('p', { class: 'small muted', text: 'Na GitHubie nie ma zmian bota.' });
        return botCard({ kind: 'bot', op: 'deploy', sha: g.latest.sha, short: g.latest.short, pending: g.pending, unknown: g.unknown, restart: g.restart });
      }),
    );
  }

  /* ── the project live ── */
  function render(live) {
    const first = !lastLive;
    lastLive = live;
    renderPremiere(live);
    renderBot(live.bot);
    if (first && (!messages.length || messages.some((m) => m.actions && m.actions.length))) renderChat(); // the welcome and the AI's buttons need the live data
    renderStrip(live);
    renderOverview(live);
    renderClaude(live);
    renderPanel(live);
    if (live.activity) journalRev = Math.max(journalRev, live.activity.rev || 0);
    if (!$('deck-gracze').hidden) loadReports();
    // players' reports: the count on the tab even before it is opened
    setCount('count-gracze', ((live.reports && live.reports.alerts) || []).length, true);

    // Minecraft
    const mc = live.minecraft;
    $('minecraft').replaceChildren(
      ...(mc
        ? [el('div', { class: 'row' }, [el('span', { text: 'Wydanie' }), el('b', { class: 'right', text: mc.release || '–' })]), el('div', { class: 'row' }, [el('span', { text: 'Wersja testowa' }), el('b', { class: 'right', text: mc.snapshot || '–' })]), el('p', { class: 'muted small', text: 'Mojang · ' + (mc.snapshotAt ? 'test z ' + fmtTime(mc.snapshotAt) : '') })]
        : [el('span', { class: 'muted small', text: 'Sprawdzam u Mojang…' })]),
    );

    // CI
    const ci = live.ci;
    const runs = $('runs');
    runs.replaceChildren();
    if (!ci) runs.appendChild(el('li', { class: 'muted small', text: 'Sprawdzam na GitHubie…' }));
    else {
      $('ci-link').hidden = false;
      $('ci-link').href = 'https://github.com/' + ci.repo + '/actions';
      ci.runs.forEach((x) => {
        const state = x.status !== 'completed' ? 'degraded' : x.conclusion === 'success' ? 'ok' : x.conclusion === 'skipped' || x.conclusion === 'cancelled' ? 'unknown' : 'down';
        const word = x.status !== 'completed' ? 'w toku' : x.conclusion === 'success' ? 'przeszło' : x.conclusion === 'cancelled' ? 'przerwane' : x.conclusion === 'skipped' ? 'pominięte' : 'błąd';
        runs.appendChild(
          el('li', {}, [
            el('span', { class: 'dot ' + state, title: word }),
            x.url ? el('a', { href: x.url, target: '_blank', rel: 'noopener', text: x.title || x.name }) : el('span', { text: x.title || x.name }),
            el('span', { class: 'sub', text: word + ' · ' + x.name + ' · ' + x.branch + ' · ' + x.sha + ' · ' + ago(x.at) }),
          ]),
        );
      });
    }
    $('updated').textContent = 'Odświeżone ' + fmtTime(live.at) + ' · zmiany z panelu admina widać po kilku sekundach';
  }
  let timer = null;
  function refresh() {
    return api('GET', 'live')
      .then(render)
      .catch((err) => {
        if (err.status === 401 || err.status === 403) location.reload();
        else if (!err.status) console.error(err); // a mistake on the page itself – visible in the console, not swallowed
      });
  }
  function poll() {
    clearInterval(timer);
    timer = setInterval(() => {
      if (!document.hidden) refresh();
    }, 20000);
  }
  /* „Dziennik zmian”: every 6 s – a change made in the admin panel (or by Claude Code) refreshes this page at once */
  let journalRev = 0;
  let watching = false;
  function watch() {
    if (watching) return;
    watching = true;
    const tick = () => {
      if (document.hidden) return setTimeout(tick, 6000);
      adminApi('GET', 'activity?since=' + journalRev + '&limit=20')
        .then((a) => {
          const fresh = (a.items || []).filter((i) => i.tab !== TAB);
          const moved = a.rev !== journalRev;
          journalRev = a.rev;
          if (fresh.length && !a.reset) {
            const i = fresh[0];
            toast('ok', (SOURCE_LABEL[i.source] || 'Panel') + (i.by && i.by.name ? ' (' + i.by.name + ')' : '') + ': ' + i.text.replace(/\*\*/g, ''), 6000);
            if (i.area === 'bot') botAt = 0;
          }
          if (moved) refresh();
        })
        .catch(() => null)
        .then(() => setTimeout(tick, 6000));
    };
    setTimeout(tick, 6000);
  }

  /* ── start ── */
  function gate(title, text, login) {
    $('gate-title').textContent = title;
    $('gate-text').textContent = text;
    $('gate-login').hidden = !login;
  }
  api('GET', 'me')
    .then((me) => {
      $('gate').hidden = true;
      $('app').hidden = false;
      $('who').replaceChildren(...[me.user.avatar ? el('img', { src: me.user.avatar, alt: '' }) : null, el('span', { text: me.user.name })].filter(Boolean));
      meName = me.user.name || '';
      subtitle = me.ai.ready ? 'Hammer AI · ' + me.ai.label : 'Hammer AI';
      core('idle', subtitle);
      if (!me.ai.ready) {
        $('ai-off').hidden = false;
        $('ai-off').textContent = 'Rozmowa potrzebuje modelu AI bota: wpisz GROQ_API_KEY w .env (darmowy klucz z console.groq.com) i zapisz plik – bot wczyta go sam w kilka sekund, bez restartu. Panel na żywo i zadania dla Claude Code działają już teraz.';
      }
      if (Recognition) $('mic').hidden = false;
      setVoice(voiceOn);
      api('GET', 'chat')
        .then((data) => {
          messages = data.messages || [];
          renderChat();
        })
        .catch(() => null);
      refresh();
      poll();
      watch();
    })
    .catch((err) => {
      if (err.status === 401) gate('Hammer AI', 'Zaloguj się przez Discord – Hammer AI jest tylko dla właściciela serwera.', true);
      else if (err.status === 403) gate('Brak dostępu', err.message, false);
      else gate('Hammer AI', err.message, false);
    });

  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    e.preventDefault();
    $('ask').focus();
  });
  $('composer').addEventListener('submit', (e) => {
    e.preventDefault();
    ask($('ask').value);
  });
  $('ask').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      ask($('ask').value);
    }
  });
  $('chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ask]');
    if (b) ask(b.dataset.ask);
  });

  /* ── Opened from the admin panel: /agent?temat=<tab> – what Hammer AI can do in that area and ready questions.
     Only the keys below are known (anything else in the address is ignored), the texts are ours and go on the page as
     text – a link can never put its own words or HTML here. A question ending with „…” waits in the box to be finished;
     a whole one is sent by the click. Nothing is ever sent just by opening the page. ── */
  const TOPICS = {
    pulpit: { title: 'Pulpit', can: 'Hammer AI widzi to samo, co Pulpit: liczby, usługi, połączenia i dziennik zmian.', asks: [['Raport', 'Co się dzieje w projekcie? Krótki raport.'], ['Połączenia', 'Sprawdź połączenia panelu: Discord, launcher, płatności – co wymaga mojej uwagi?']] },
    aktualnosci: { title: 'Aktualności', can: 'Hammer AI napisze aktualność do launchera – dostaniesz kartę do poprawienia, publikuje dopiero Twoje kliknięcie.', asks: [['Napisz aktualność', 'Przygotuj aktualność do launchera o …'], ['Co już jest?', 'Jakie aktualności są teraz w launcherze?']] },
    ogloszenia: { title: 'Ogłoszenia', can: 'Hammer AI przygotuje ogłoszenie na Discorda – kartę z tytułem, treścią i pingiem do poprawienia.', asks: [['Napisz ogłoszenie', 'Przygotuj ogłoszenie na Discorda o …'], ['Ostatnie ogłoszenie', 'Jakie było ostatnie ogłoszenie na Discordzie?']] },
    komunikat: { title: 'Komunikat', can: 'Hammer AI ustawi albo wyłączy komunikat w launcherze i zmieni motyw sezonowy.', asks: [['Co jest teraz?', 'Jaki komunikat i jaki motyw sezonowy są teraz w launcherze?'], ['Ustaw komunikat', 'Ustaw komunikat w launcherze: …'], ['Wyłącz komunikat', 'Wyłącz komunikat w launcherze.']] },
    wersje: { title: 'Wersje launchera', can: 'Hammer AI pobierze instalator z GitHuba i przygotuje publikację wersji – publikujesz Ty, jednym kliknięciem.', asks: [['Czy coś czeka?', 'Czy na serwerze czeka instalator do publikacji? Jeśli tak, przygotuj publikację.'], ['Jaka wersja jest na stronie?', 'Jaka wersja launchera jest teraz opublikowana i ile było pobrań oraz uruchomień w tym tygodniu?']] },
    plus: { title: 'Hammer+', can: 'Hammer AI zmieni cennik Hammer+ i wystawi kod dla gracza.', asks: [['Cennik', 'Pokaż cennik Hammer+ i ile kont ma teraz aktywny Hammer+.'], ['Kod dla gracza', 'Wystaw kod Hammer+ na 30 dni dla gracza …']] },
    kody: { title: 'Kody', can: 'Hammer AI zrobi kod rabatowy, kod twórcy z nagrodą w młotkach i przedmiot na kod.', asks: [['Jak idą kody?', 'Jakie kody rabatowe i kody twórców są aktywne i ile było z nich zakupów?'], ['Kod twórcy', 'Zrób kod twórcy dla …'], ['Przedmiot na kod', 'Zrób przedmiot na kod: …']] },
    sklep: { title: 'Sklep', can: 'Hammer AI da albo zabierze młotki graczowi, ustawi edycję limitowaną (rzecz tylko do daty) i powie, jak idzie Sklep. Ceny, paczki i okazję dnia zmieniasz w panelu.', asks: [['Jak idzie Sklep?', 'Jak idzie Sklep w launcherze: ile młotków jest w portfelach, jaka jest okazja dnia i jakie są ceny paczek?'], ['Daj młotki', 'Daj młotki graczowi …'], ['Edycja limitowana', 'Zrób edycję limitowaną: … do …']] },
    serwery: { title: 'Polecane serwery', can: 'Hammer AI doda albo zdejmie polecany serwer w launcherze – dostaniesz kartę do poprawienia.', asks: [['Lista', 'Jakie serwery są teraz polecane w launcherze?'], ['Dodaj serwer', 'Dodaj polecany serwer: …'], ['Zdejmij serwer', 'Zdejmij z polecanych serwer …']] },
    partnerstwa: { title: 'Partnerstwa', can: 'Hammer AI zna partnerów i streamerów (kto, od kiedy, jakie kanały). Dodajesz i zmieniasz ich w panelu – tam wgrywa się logo.', asks: [['Partnerzy i streamerzy', 'Ilu mamy partnerów i streamerów? Wypisz ich.']] },
    spolecznosc: { title: 'Społeczność', can: 'Hammer AI zna galerię graczy i zgłoszenia. Zdjęcia zatwierdzasz w panelu.', asks: [['Co czeka?', 'Co czeka w galerii graczy i co gracze zgłaszali w ostatnich 24 godzinach?']] },
    konkursy: { title: 'Konkursy', can: 'Hammer AI zna trwający konkurs i jego zgłoszenia. Tworzysz go i rozstrzygasz w panelu.', asks: [['Jaki konkurs trwa?', 'Jaki konkurs teraz trwa, do kiedy i ile ma zgłoszeń?']] },
    zamowienia: { title: 'Zamówienia', can: 'Hammer AI policzy wpłaty z tygodnia i miesiąca i sprawdzi, czy płatności działają.', asks: [['Wpłaty', 'Ile było wpłat w ostatnich 7 i 30 dniach i czy płatności działają?']] },
    wiadomosci: { title: 'Wiadomości', can: 'Hammer AI powie, ile wiadomości ze strony czeka. Odpowiadasz na nie w panelu.', asks: [['Ile czeka?', 'Ile wiadomości ze strony czeka na odpowiedź?']] },
    platnosci: { title: 'Płatności', tab: 'pulpit', can: 'Hammer AI sprawdzi, co z płatnościami, i powie krok po kroku, co ustawić. Kluczy nie widzi i nie zmienia – wpisujesz je sam w pliku .env.', asks: [['Co jest nie tak?', 'Sprawdź połączenia panelu i powiedz krok po kroku, co mam ustawić, żeby płatności kartą działały.']] },
  };
  function showTopic(key) {
    const t = Object.prototype.hasOwnProperty.call(TOPICS, key) ? TOPICS[key] : null; // (only our own keys – never „constructor” or the like)
    if (!t || !$('topic')) return;
    $('topic-title').textContent = t.title;
    $('topic-can').textContent = t.can;
    $('topic-back').href = '/admin#' + (t.tab || key);
    $('topic-chips').replaceChildren(
      ...t.asks.map(([label, question]) => {
        const open = /…$/.test(question); // to be finished by the owner
        return el('button', {
          type: 'button',
          class: 'chip gold',
          text: label + (open ? ' …' : ''),
          title: question,
          onclick: () => {
            if (!open) return ask(question);
            const box = $('ask');
            box.value = question.replace(/…$/, '');
            box.focus();
            box.setSelectionRange(box.value.length, box.value.length);
          },
        });
      }),
    );
    $('topic').hidden = false;
    // the first whole question waits in the box – one Enter sends it
    const first = t.asks.find(([, q]) => !/…$/.test(q));
    if (first && !$('ask').value) $('ask').value = first[1];
  }
  if ($('topic-close')) $('topic-close').addEventListener('click', () => {
    $('topic').hidden = true;
    try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) { /* fine */ }
  });
  showTopic(String(new URLSearchParams(location.search).get('temat') || '').slice(0, 24));
  $('mic').addEventListener('click', listen);
  $('voice').addEventListener('click', () => {
    setVoice(!voiceOn);
    toast('ok', voiceOn ? 'Odpowiedzi będą czytane na głos.' : 'Czytanie na głos wyłączone.', 2500);
  });
  $('clear-chat').addEventListener('click', () => {
    if (!confirm('Wyczyścić całą rozmowę z Hammer AI?')) return;
    api('DELETE', 'chat')
      .then(() => {
        messages = [];
        renderChat();
      })
      .catch((err) => toast('bad', err.message));
  });
  wireBot();
  // the deck's tabs (arrow keys move between them) – the address keeps the open one (/agent#claude), the panel links there
  document.querySelectorAll('.deck-tabs [data-deck]').forEach((b) => b.addEventListener('click', () => openDeck(b.dataset.deck)));
  document.querySelector('.deck-tabs').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const i = DECKS.indexOf(deck);
    openDeck(DECKS[(i + (e.key === 'ArrowRight' ? 1 : DECKS.length - 1)) % DECKS.length], { focus: true });
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-open]');
    if (b) openDeck(b.dataset.open);
  });
  window.addEventListener('hashchange', () => {
    const h = location.hash.slice(1);
    if (DECKS.includes(h) && h !== deck) openDeck(h);
  });
  openDeck(DECKS.includes(location.hash.slice(1)) ? location.hash.slice(1) : store.get('deck') || 'przeglad');
  const seg = (id, attr, onPick) =>
    $(id).addEventListener('click', (e) => {
      const b = e.target.closest('button[' + attr + ']');
      if (!b) return;
      $(id).querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      onPick(b.getAttribute(attr));
    });
  const pressed = (id, attr, value) => $(id).querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x.getAttribute(attr) === String(value))));
  pressed('task-filter', 'data-filter', taskFilter);
  pressed('reports-range', 'data-hours', reportHours);
  seg('task-filter', 'data-filter', (v) => {
    taskFilter = v;
    store.set('tasks', v);
    if (lastLive) renderTasks(lastLive.tasks || []);
  });
  seg('reports-range', 'data-hours', (v) => {
    reportHours = Number(v) === 168 ? 168 : 24;
    store.set('hours', String(reportHours));
    loadReports(true);
  });
  seg('journal-filter', 'data-source', (v) => {
    journalSource = v;
    if (lastLive) renderPanel(lastLive);
  });
  $('reports-ask').addEventListener('click', () => ask('Przeanalizuj zgłoszenia graczy z ostatnich ' + (reportHours === 168 ? '7 dni' : '24 godzin') + ': co się powtarza, jaka może być przyczyna i czy przygotować zadanie dla Claude Code?'));
  $('task-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('task-text').value.trim();
    if (!text) return;
    createTask(text)
      .then(() => ($('task-text').value = ''))
      .catch(() => null);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !$('app').hidden) refresh();
  });
  if (window.speechSynthesis) window.speechSynthesis.getVoices(); // (Chrome loads the voices on the first ask)
})();
