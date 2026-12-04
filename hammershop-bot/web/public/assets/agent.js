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
  function api(method, route, body) {
    const options = { method, credentials: 'same-origin', headers: { accept: 'application/json' } };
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
  function renderChat() {
    const list = $('chat');
    list.replaceChildren();
    messages.forEach((m) => {
      const li = el('li', { class: 'msg ' + (m.role === 'owner' ? 'owner' : 'ai') + (m.error ? ' error' : '') }, [rich(m.text)]);
      if (m.at) li.appendChild(el('span', { class: 'meta', text: fmtTime(m.at) }));
      (m.drafts || []).forEach((d) => li.appendChild(draftCard(d)));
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

  /* ── tasks for Claude Code ── */
  function createTask(text) {
    return api('POST', 'tasks', { text })
      .then((data) => {
        const w = data.wake || {};
        toast('ok', w.fired ? 'Zadanie ' + data.task.id + ' wysłane – Claude Code już nad nim siedzi.' : 'Zadanie ' + data.task.id + ' zapisane. ' + wakeWhy(w.reason), 7000);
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
  function renderTasks(tasks) {
    const list = $('tasks');
    list.replaceChildren();
    if (!tasks.length) {
      list.appendChild(el('li', { class: 'muted small', text: 'Brak zadań. Napisz wyżej, co zrobić – albo poproś Hammer AI o szkic.' }));
      return;
    }
    tasks.slice(0, 12).forEach((t) => {
      const last = [...t.log].reverse().find((l) => l.who === 'claude');
      const actions = [];
      if (t.state === 'proposal') {
        actions.push(el('button', { type: 'button', class: 'btn small primary', text: 'Zatwierdź', onclick: () => taskAction(t, 'approve') }));
        actions.push(el('button', { type: 'button', class: 'btn small danger', text: 'Odrzuć', onclick: () => taskAction(t, 'reject') }));
      } else if (['queued', 'working'].includes(t.state)) {
        actions.push(el('button', { type: 'button', class: 'btn small', text: 'Anuluj', onclick: () => taskAction(t, 'cancel') }));
      }
      if (t.session) actions.push(el('a', { class: 'btn small', href: t.session, target: '_blank', rel: 'noopener', text: 'Rozmowa Claude Code' }));
      list.appendChild(
        el('li', { class: 'task ' + t.state }, [
          el('div', { class: 'head' }, [el('span', { class: 'id', text: t.id }), el('span', { class: 'state ' + t.state, text: t.stateLabel }), el('span', { class: 'muted right', text: ago(t.updatedAt) })]),
          el('div', { class: 'text', text: t.text }),
          last ? el('div', { class: 'last' }, [el('b', { text: 'Claude Code: ' }), rich(last.text)]) : null,
          t.commit ? el('div', { class: 'small muted', text: 'Commit ' + t.commit }) : null,
          actions.length ? el('div', { class: 'actions' }, actions) : null,
          t.log.length > 1
            ? el('details', {}, [
                el('summary', { text: 'Historia (' + t.log.length + ')' }),
                el('ol', { class: 'log' }, t.log.map((l) => el('li', { class: l.who }, [el('b', { text: (WHO[l.who] || l.who) + ' · ' + fmtTime(l.at) + ': ' }), l.text]))),
              ])
            : null,
        ]),
      );
    });
  }

  /* ── the project live ── */
  const SERVICE = { ok: 'działa', degraded: 'wolno', down: 'awaria', unknown: 'brak danych' };
  function render(live) {
    // Claude Code
    const c = live.claude || {};
    const proposals = (live.tasks || []).filter((t) => t.state === 'proposal').length;
    $('claude-badge').className = 'badge ' + (proposals ? 'warn' : c.wake ? 'ok' : '');
    $('claude-badge').textContent = proposals ? proposals + ' czeka na Ciebie' : c.wake ? 'połączony' : 'przeglądy 2× dziennie';
    $('claude-note').textContent = c.wake
      ? 'Zadanie od razu budzi Claude Code (Twój plan Claude). Najpierw dostajesz plan – kod zmienia się dopiero po „Zatwierdź”.'
      : 'Pobudka nie jest ustawiona (AGENT_FIRE_URL / AGENT_FIRE_TOKEN w .env) – zadania Claude Code weźmie przy przeglądzie o 8:37 i 20:37.' + (c.inbox ? '' : ' Brakuje też AGENT_INBOX_TOKEN – bez niego Claude Code nie zobaczy zadań.');
    renderTasks(live.tasks || []);

    // services
    const s = live.services || { list: [] };
    const overall = s.list.length && s.list.every((x) => x.state === 'unknown') ? 'unknown' : s.overall; // (before the first checks)
    $('services-badge').className = 'badge ' + (overall === 'ok' ? 'ok' : overall === 'down' ? 'bad' : overall === 'degraded' ? 'warn' : '');
    $('services-badge').textContent = overall === 'ok' ? 'wszystko działa' : overall === 'down' ? 'awaria' : overall === 'degraded' ? 'utrudnienia' : 'brak danych';
    $('services').replaceChildren(...s.list.map((x) => el('li', {}, [el('span', { class: 'dot ' + x.state }), el('span', { class: 'grow', text: x.label }), el('span', { class: 'muted small', text: SERVICE[x.state] || x.state })])));

    // launcher
    const n = live.launcher || {};
    const num = (value, label) => el('div', { class: 'num' }, [el('b', { text: value === null || value === undefined ? '–' : String(value) }), el('span', { text: label })]);
    $('nums').replaceChildren(num(n.downloadsToday, 'pobrania dziś'), num(n.downloads7, 'pobrania 7 dni'), num(n.playing, 'teraz w grze'), num(n.startsToday, 'uruchomienia dziś'), num(n.starts7, 'uruch. 7 dni'), num(n.plusActive, 'Hammer+ aktywne'));
    const more = ['Wersja: ' + (n.release || '–'), 'konta: ' + (n.accounts ?? '–')];
    if (n.unreadMessages) more.push('nieprzeczytane wiadomości: ' + n.unreadMessages);
    if (n.galleryWaiting) more.push('zdjęcia do sprawdzenia: ' + n.galleryWaiting);
    $('nums-more').textContent = more.join(' · ');

    // players' reports
    const r = live.reports || { topics: [], alerts: [] };
    const box = $('reports');
    box.replaceChildren();
    if (!r.total) box.appendChild(el('p', { class: 'muted small', text: 'Cisza – nikt nie zgłaszał problemów.' }));
    else {
      box.appendChild(el('p', { class: 'small', text: r.total + ' zgłoszeń' }));
      box.appendChild(el('ul', { class: 'topics' }, r.topics.map((t) => el('li', {}, [el('span', { text: t.label }), el('b', { text: String(t.count) })]))));
    }
    if (r.alerts.length) box.appendChild(el('ul', { class: 'alerts' }, r.alerts.map((a) => el('li', { text: '⚠ ' + a.label + ' – ' + a.count + ' w ' + a.minutes + ' min · ' + fmtTime(a.at) }))));
    if (r.outages && r.outages.length) box.appendChild(el('p', { class: 'muted small', text: 'Awarie usług: ' + r.outages.map((o) => o.label).join(', ') }));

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
        runs.appendChild(
          el('li', {}, [
            el('span', { class: 'dot ' + state, title: x.status !== 'completed' ? 'w toku' : x.conclusion || '' }),
            x.url ? el('a', { href: x.url, target: '_blank', rel: 'noopener', text: x.title || x.name }) : el('span', { text: x.title || x.name }),
            el('span', { class: 'sub', text: x.name + ' · ' + x.branch + ' · ' + ago(x.at) }),
          ]),
        );
      });
    }
    $('updated').textContent = 'Odświeżone ' + fmtTime(live.at) + ' · co 20 s';
  }
  let timer = null;
  function refresh() {
    return api('GET', 'live')
      .then(render)
      .catch((err) => {
        if (err.status === 401 || err.status === 403) location.reload();
      });
  }
  function poll() {
    clearInterval(timer);
    timer = setInterval(() => {
      if (!document.hidden) refresh();
    }, 20000);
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
      subtitle = me.ai.ready ? 'Hammer AI · ' + me.ai.label : 'Hammer AI';
      core('idle', subtitle);
      if (!me.ai.ready) {
        $('ai-off').hidden = false;
        $('ai-off').textContent = 'Rozmowa potrzebuje modelu AI bota: wpisz GROQ_API_KEY w .env (darmowy klucz z console.groq.com) i uruchom bota ponownie. Panel na żywo i zadania dla Claude Code działają już teraz.';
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
    })
    .catch((err) => {
      if (err.status === 401) gate('Hammer AI', 'Zaloguj się przez Discord – Hammer AI jest tylko dla właściciela serwera.', true);
      else if (err.status === 403) gate('Brak dostępu', err.message, false);
      else gate('Hammer AI', err.message, false);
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
