'use strict';

/* What several pages do: switching settings of Windows on and off with everything the player should know about it. */
(() => {
  const { el, state, call, sheet, sound, toast, count, bus, toggle } = HB;
  const RESTART = { pc: 'po restarcie', game: 'od następnego startu gry' };

  HB.reload = async () => {
    state.tweaks = await call('tweaks');
    bus.emit('tweaks');
  };
  const take = (r) => {
    state.tweaks = r.tweaks;
    bus.emit('tweaks');
  };
  const report = (HB.report = (r, on) => {
    if (r.failed.length) {
      const t = state.tweaks.find((x) => x.id === r.failed[0].id);
      if (r.cancelled) toast('Windows nie dostał zgody', `${count(r.failed.length, 'ustawienie czeka', 'ustawienia czekają', 'ustawień czeka')} na Twoje „Tak” w oknie Windowsa.`, 'bad');
      else toast(`Nie udało się: ${t?.title ?? r.failed[0].id}`, r.failed[0].why, 'bad');
    }
    if (r.theirs) toast('Część została po Twojemu', 'Ktoś zmienił te ustawienia po nas, więc zostawiliśmy nowszą wartość.');
    const needs = (when) => r.done.some((id) => state.tweaks.find((t) => t.id === id)?.restart === when);
    if (needs('pc')) toast('Uruchom komputer ponownie', on ? 'Część zmian zadziała dopiero po restarcie.' : 'Część ustawień wróci dopiero po restarcie.');
    else if (on && state.session && needs('game')) toast('Uruchom grę ponownie', 'Część zmian gra zobaczy dopiero od następnego startu.');
    if (r.later?.length) toast('Zadziała po ponownym zalogowaniu', r.later.map((id) => state.tweaks.find((t) => t.id === id)?.title ?? id).join(', '));
  });

  /** One switch in a list. */
  HB.tweakSwitch = (t) => {
    const b = toggle(t.on, t.title, async (want) => {
      const r = want ? await call('apply', { ids: [t.id] }) : await off(t);
      if (!r) return t.on;
      take(r);
      report(r, want);
      const now = state.tweaks.find((x) => x.id === t.id);
      if (now.on === want) sound(want ? 'done' : 'tick');
      return now.on;
    });
    b.disabled = Boolean(t.fit);
    return b;
  };
  async function off(t) {
    if (t.ours) return call('revert', { ids: [t.id] });
    toast('To nie my to włączyliśmy', 'Tak było w Twoim Windowsie wcześniej, więc nie mamy czego cofać.');
    return null;
  }

  /** The list before BOOST: what will be changed, ticked, with what each one needs. → { done, failed, … } or null. */
  HB.boost = async (onStep) => {
    const list = HB.todo();
    if (!list.length) return null;
    const chosen = new Set(list.map((t) => t.id));
    const label = () => `Włącz ${count(chosen.size, 'ustawienie', 'ustawienia', 'ustawień')}`;
    const go = el('button.btn.hot', label());
    const ok = await sheet('To włączymy na Twoim komputerze', 'Dobrane do Twojego sprzętu. Każdą zmianę cofniesz osobno albo wszystkie naraz.', (body) => {
      body.append(el('ul.things', list.map((t) => {
        const tick = el('button.tick', { role: 'checkbox', 'aria-checked': 'true', 'aria-label': t.title });
        tick.addEventListener('click', () => {
          const on = !chosen.has(t.id);
          on ? chosen.add(t.id) : chosen.delete(t.id);
          tick.setAttribute('aria-checked', String(on));
          sound('tick');
          go.textContent = label();
          go.disabled = !chosen.size;
        });
        return el('li.thing', tick, el('div', el('b', t.title), el('p', t.what)), el('div.tags', t.flag && el('span.tag', t.flag), t.restart !== 'none' && el('span.tag', RESTART[t.restart])), HB.gain(t.gain));
      })));
    }, {
      wide: true,
      foot: (close) => {
        go.addEventListener('click', () => close(true));
        const admin = list.filter((t) => t.scope === 'machine').length;
        return [admin > 0 && el('span.left', 'Windows raz zapyta o zgodę. Kliknij „Tak”.'), el('button.btn.quiet', { onclick: () => close(false) }, 'Nie teraz'), go];
      },
    });
    if (!ok || !chosen.size) return null;
    sound('boost');
    const stop = bus.on('step', onStep ?? (() => {}));
    try {
      const r = await call('apply', { ids: [...chosen] });
      take(r);
      if (r.done.length) sound('done');
      report(r, true);
      return r;
    } finally {
      stop();
    }
  };
  /** What to click for something found on this computer. */
  HB.fixButton = (f) => {
    const x = f.fix;
    if (f.steps?.length) return el('button.btn.sm', { onclick: () => sheet(f.title, f.text, (b) => b.append(el('ol.steps', f.steps.map((s) => el('li', el('span', s))))), { foot: (close) => el('button.btn.hot', { onclick: () => close() }, 'Rozumiem') }) }, 'Pokaż, jak to zrobić');
    if (!x) return null;
    if (x.do === 'go') return el('button.btn.sm', { onclick: () => HB.go(x.page) }, x.label);
    if (x.do === 'open') return HB.button('.sm', x.label, () => call('open', x.what));
    if (x.do === 'link') return HB.button('.sm', x.label, () => call('open', x.url));
    if (x.do === 'hz') return HB.button('.sm', x.label, async () => {
      const r = await call('fix', { what: 'hz', id: x.id, hz: x.hz });
      Object.assign(state, { facts: r.facts, findings: r.findings });
      if (!(await stays(r.now))) {
        const back = await call('fix', { what: 'hz', id: x.id, hz: r.before });
        Object.assign(state, { facts: back.facts, findings: back.findings });
      } else toast(`Monitor działa na ${r.now} Hz`, 'Ustaw w grach limit FPS wyżej niż dotąd.', 'good');
      bus.emit('facts');
    });
    return HB.button('.sm', x.label, async () => {
      Object.assign(state, await call('fix', { what: x.do }));
      bus.emit('facts');
      toast('Naprawione', '', 'good');
    });
  };
  /** After a new refresh rate: back by itself after 15 seconds, in case the picture is gone. */
  function stays(hz) {
    let left = 15;
    let timer;
    return sheet(`Zostawić ${hz} Hz?`, 'Jeśli obraz jest w porządku, potwierdź. Inaczej wrócimy do poprzedniej wartości.', (body, close) => {
      const n = el('b', `${left} s`);
      body.append(el('p', 'Powrót za ', n));
      timer = setInterval(() => {
        left -= 1;
        n.textContent = `${left} s`;
        if (left <= 0) close(false);
      }, 1000);
    }, { stay: true, foot: (close) => [el('button.btn.quiet', { onclick: () => close(false) }, 'Wróć'), el('button.btn.hot', { onclick: () => close(true) }, 'Zostaw')] }).finally(() => clearInterval(timer));
  }
})();
