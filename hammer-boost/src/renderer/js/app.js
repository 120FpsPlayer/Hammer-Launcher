'use strict';

/* The frame: the rail, the pages, what the app says by itself. */
(() => {
  const { el, state, call, bus, clear, pages, icon, line, time } = HB;
  const RAIL = [['start', 'Start'], ['games', 'Gry'], ['tweaks', 'Tweaki'], ['ping', 'Ping'], ['clean', 'Porządki'], ['fps', 'Test FPS'], null, ['history', 'Cofnij'], ['settings', 'Ustawienia']];
  const view = document.getElementById('view');
  const rail = document.getElementById('rail');
  let page = null;
  let leave = null;

  for (const item of RAIL) {
    if (!item) {
      rail.append(el('div.gap'));
      continue;
    }
    rail.append(el('button', { 'data-page': item[0], onclick: () => HB.go(item[0]) }, line(item[0]), el('span', item[1])));
  }
  HB.go = (name, input) => {
    if (!pages[name]) return;
    if (!state.access?.ok) [name, input] = ['enter', {}]; // (nobody is further in than the door without access)
    if (typeof leave === 'function') leave();
    leave = null;
    page = name;
    document.body.dataset.page = name;
    for (const b of rail.querySelectorAll('button')) {
      b.classList.toggle('on', b.dataset.page === name);
      if (b.dataset.page === name) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    HB.stage.show(name === 'enter' ? 'start' : name, name === 'start' && Boolean(state.session));
    view.classList.toggle('flat', name === 'start');
    const root = el('div.page');
    clear(view, root);
    view.scrollTop = 0;
    leave = pages[name](root, input) ?? null;
  };
  HB.page = () => page;

  /* what the website says about the access: the door opens and shuts, and the last days stand in the title bar */
  const pass = document.getElementById('pass');
  function days() {
    const a = state.access;
    const left = a?.ok && a.left !== null && a.until !== 0 ? Math.ceil(a.left / 86_400_000) : null;
    const soon = left !== null && (a.state === 'trial' || (left <= 5 && !['active', 'past_due'].includes(a.sub?.state)));
    pass.hidden = !soon;
    if (soon) clear(pass, line('bolt'), el('b', a.state === 'trial' ? (left > 1 ? `Próba: ${HB.count(left, 'dzień', 'dni', 'dni')}` : 'Próba: ostatni dzień') : left > 1 ? `Dostęp: ${HB.count(left, 'dzień', 'dni', 'dni')}` : 'Dostęp: ostatni dzień'));
  }
  pass.addEventListener('click', () => HB.go('enter', { more: true }));
  setInterval(() => state.access?.left && ((state.access.left = Math.max(0, state.access.left - 60_000)), days()), 60_000);
  HB.took = (v) => {
    if (!v) return v;
    const was = state.access?.ok;
    state.access = v;
    days();
    bus.emit('access', v);
    if (was && !v.ok && page !== 'enter') {
      HB.go('enter');
      HB.toast(v.kind === 'trial' ? 'Darmowe dni się skończyły' : 'Twój dostęp się skończył', 'Ustawienia, które włączyłeś, zostały na komputerze.');
    }
    return v;
  };

  /* the line in the title bar: is a game running? */
  const status = document.getElementById('status');
  let clock = null;
  function say() {
    clearInterval(clock);
    const s = state.session;
    if (s) {
      const t = el('small');
      const put = () => (t.textContent = time((Date.now() - s.at) / 1000));
      put();
      clock = setInterval(put, 20_000);
      status.classList.add('playing');
      clear(status, el('i'), el('b', s.name), t);
    } else {
      status.classList.remove('playing');
      clear(status, el('i'), state.settings.session ? 'Czekam na grę' : 'Pilnowanie gier wyłączone');
    }
    const sound = document.getElementById('w-sound');
    clear(sound, icon(state.settings.sounds ? 'volume' : 'volume-off'));
    sound.classList.toggle('off', !state.settings.sounds);
  }
  function dots() {
    const b = rail.querySelector('[data-page=tweaks]');
    b.querySelector('.dot')?.remove();
    const n = state.tweaks ? HB.todo().length : 0;
    if (n) b.append(el('span.dot', String(n)));
  }
  bus.on('tweaks', dots);
  bus.on('settings', say);

  /* While a game runs, or nobody sees the window, nothing moves here: every bit of the computer belongs to the game. */
  let seen = true;
  let behind = false;
  const rest = () => {
    const hold = Boolean(state.session) || !seen || behind || document.hidden;
    HB.stage.hold(hold);
    document.documentElement.classList.toggle('hold', hold);
  };
  document.addEventListener('visibilitychange', rest);
  // twenty seconds behind another window: that may be a game Boost does not know
  let away = 0;
  addEventListener('blur', () => (away = setTimeout(() => ((behind = true), rest()), 20_000)));
  addEventListener('focus', () => {
    clearTimeout(away);
    behind = false;
    rest();
  });
  HB.motion = () => {
    document.documentElement.classList.toggle('still', state.settings.motion === false);
    HB.stage.calm();
  };

  HB.api.on((name, data) => {
    if (name === 'access') return void HB.took(data);
    if (name === 'session') {
      state.session = data;
      say();
      if (data) HB.stage.hold(false), bus.emit('session', data), setTimeout(rest, 1600);
      else rest(), bus.emit('session', null);
      return;
    }
    if (name === 'played') {
      state.played = data.played;
      state.settings.last = data.id;
      HB.toast(`${data.name}: ${time(data.seconds)}`, 'Twój zwykły plan zasilania już wrócił.', 'good');
    }
    if (name === 'games') state.games = data;
    if (name === 'seen') {
      seen = data;
      rest();
    }
    bus.emit(name, data);
  });

  for (const [id, what] of [['w-min', 'min'], ['w-max', 'max'], ['w-close', 'close']]) document.getElementById(id).addEventListener('click', () => call('window', what));
  document.getElementById('w-sound').addEventListener('click', async () => {
    state.settings = await call('set', { key: 'sounds', value: !state.settings.sounds });
    say();
    HB.sound('tick');
  });
  addEventListener('keydown', (e) => {
    if (e.ctrlKey && /^[1-8]$/.test(e.key)) HB.go(RAIL.filter(Boolean)[e.key - 1][0]);
  });

  (async () => {
    try {
      Object.assign(state, await call('start'));
    } catch (err) {
      HB.oops(err);
    }
    HB.motion();
    say();
    days();
    HB.go('start');
    await HB.look().catch(HB.oops);
  })();
  /** Looks at the computer, the games and the settings again. */
  HB.look = async () => {
    state.looking = true;
    state.failed = null;
    bus.emit('facts');
    try {
      if (state.known) HB.reload().catch(() => null); // (what is known from the last time shows at once)
      Object.assign(state, await call('look'), { known: true });
      await HB.reload();
      state.gfx = await call('graphics').catch(() => ({}));
    } catch (err) {
      if (!state.known) state.failed = err.message;
      throw err;
    } finally {
      state.looking = false;
      bus.emit('facts');
      bus.emit('games');
    }
  };
})();
