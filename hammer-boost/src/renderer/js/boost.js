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
  const needs = (r, when) => r.done.some((id) => state.tweaks.find((t) => t.id === id)?.restart === when);
  /** brief: the summary after BOOST says itself what waits for a restart. */
  const report = (HB.report = (r, on, brief = false) => {
    if (r.failed.length) {
      const t = state.tweaks.find((x) => x.id === r.failed[0].id);
      if (r.cancelled) toast('Windows nie dostał zgody', `${count(r.failed.length, 'ustawienie czeka', 'ustawienia czekają', 'ustawień czeka')} na Twoje „Tak” w oknie Windowsa.`, 'bad');
      else toast(`Nie udało się: ${t?.title ?? r.failed[0].id}`, r.failed[0].why, 'bad');
    }
    if (r.theirs) toast('Część została po Twojemu', 'Ktoś zmienił te ustawienia po nas, więc zostawiliśmy nowszą wartość.');
    if (brief) return;
    if (needs(r, 'pc')) toast('Uruchom komputer ponownie', on ? 'Część zmian zadziała dopiero po restarcie.' : 'Część ustawień wróci dopiero po restarcie.');
    else if (on && state.session && needs(r, 'game')) toast('Uruchom grę ponownie', 'Część zmian gra zobaczy dopiero od następnego startu.');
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

  /** Starts a game – always, whatever is switched on or still waits. → did it start? */
  HB.play = async (g) => {
    try {
      await call('play', { id: g.id });
    } catch (err) {
      HB.oops(err);
      return false;
    }
    state.settings.last = g.id;
    toast(`Uruchamiam: ${g.name}`, state.settings.session === false || state.settings.calm === false ? '' : 'Gdy gra się pokaże, programy w tle same jej ustąpią.');
    return true;
  };
  /** Can this game's graphics be set here, and has nobody done it yet? */
  HB.gfxTodo = (g) => {
    const x = g && state.gfx?.[g.id];
    return x?.there && !x.active ? x : null;
  };
  /**
   * The list before BOOST: what will be changed in Windows, ticked, and the graphics of the game one plays – that is where most of the FPS is.
   * → { done, failed, graphics } or null.
   */
  HB.boost = async (onStep, g = null) => {
    const list = HB.todo();
    const gfx = HB.gfxTodo(g);
    if (!list.length && !gfx) return null;
    const chosen = new Set(list.map((t) => t.id));
    let preset = gfx ? (state.weak ? 'fps' : 'sharp') : null;
    const go = el('button.btn.hot');
    const label = () => {
      go.textContent = chosen.size ? `Włącz ${count(chosen.size, 'ustawienie', 'ustawienia', 'ustawień')}${preset ? ' i grafikę' : ''}` : preset ? 'Ustaw grafikę' : 'Nic nie wybrane';
      go.disabled = !chosen.size && !preset;
    };
    label();
    const ok = await sheet('To włączymy na Twoim komputerze', 'Dobrane do Twojego sprzętu. Każdą zmianę cofniesz osobno albo wszystkie naraz.', (body) => {
      if (gfx) {
        const pick = el('div.tabs.pick');
        const what = el('p');
        const draw = () => {
          HB.clear(pick, [...gfx.presets, { id: null, name: 'Zostaw moje' }].map((p) => el(`button${p.id === preset ? '.on' : ''}`, { onclick: () => ((preset = p.id), sound('tick'), draw(), label()) }, p.name)));
          what.textContent = gfx.presets.find((p) => p.id === preset)?.what ?? 'Ustawienia w grze zostaną takie, jakie masz.';
        };
        draw();
        body.append(el('section.gamefx', el('div', HB.tile(g), el('div', el('b', `Grafika w ${g.name}`), el('small', gfx.gives ?? 'Tu zyskasz najwięcej FPS. Zmieniamy tylko to, co jest w menu gry.'))), pick, what));
      }
      body.append(el('ul.things', list.map((t) => {
        const tick = el('button.tick', { role: 'checkbox', 'aria-checked': 'true', 'aria-label': t.title });
        tick.addEventListener('click', () => {
          const on = !chosen.has(t.id);
          on ? chosen.add(t.id) : chosen.delete(t.id);
          tick.setAttribute('aria-checked', String(on));
          sound('tick');
          label();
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
    if (!ok || (!chosen.size && !preset)) return null;
    sound('boost');
    const stop = bus.on('step', onStep ?? (() => {}));
    try {
      let set = null;
      if (preset) {
        onStep?.({ i: 0, title: `Grafika w ${g.name}` });
        try {
          set = await call('configApply', { game: g.id, preset, scale: gfx.scale?.set ?? null });
          state.gfx[g.id] = set;
          bus.emit('gfx');
        } catch (err) {
          toast(`Grafika w ${g.name} została po staremu`, err.message, 'bad');
        }
      }
      const r = chosen.size ? await call('apply', { ids: [...chosen] }) : { done: [], failed: [], later: [], tweaks: state.tweaks };
      take(r);
      if (r.done.length || set) sound('done');
      report(r, true, true);
      if (r.done.length || set) await after(r, set && g, set);
      return { ...r, graphics: set };
    } finally {
      stop();
    }
  };
  /** What has happened, what goes on by itself from now on – and what gives even more, but only hands can do. */
  const after = (r, g, set) => {
    const more = state.findings.filter((f) => f.level === 'big' || f.proof).filter((f) => f.id !== 'hvci').slice(0, 3);
    const s = state.settings;
    return sheet('Gotowe', null, (body) => body.append(el('ul.doneList',
      set && el('li', el('b', `Grafika w ${g.name}: ${set.presets.find((p) => p.id === set.active)?.name ?? 'ustawiona'}`), el('p', 'Zobaczysz ją przy następnym uruchomieniu gry.')),
      r.done.length > 0 && el('li', el('b', `Windows: ${count(r.done.length, 'ustawienie włączone', 'ustawienia włączone', 'ustawień włączonych')}`), el('p', r.done.map((id) => state.tweaks.find((t) => t.id === id)?.title).filter(Boolean).join(' · '))),
      s.session !== false && el('li', el('b', 'W każdej grze, samo'), el('p', [s.calm !== false && 'programy w tle ustępują grze procesora', s.power !== false && 'procesor ma pełną moc', s.priority !== false && 'gra ma pierwszeństwo'].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase()).concat('.')), s.calm !== false && HB.proof(state.proofs?.calm))),
    more.length > 0 && el('section.more', el('h3', 'To da jeszcze więcej, ale musisz zrobić to sam'), el('ul', more.map((f) => el(`li.find.soft${f.level === 'big' ? '.big' : ''}`, el('b', f.title), HB.proof(f.proof), el('div.acts', HB.fixButton(f), HB.doneButton(f))))))), {
      wide: more.length > 0,
      foot: (close) => [needs(r, 'pc') && el('span.left', 'Uruchom komputer ponownie, żeby zadziałało wszystko.'), el('button.btn.quiet', { onclick: () => (close(), HB.go('fps', { game: g?.id })) }, 'Zmierz FPS'), el('button.btn.hot', { onclick: () => close() }, 'Super')],
    });
  };
  /** Who measured it: a tag with the number, and behind it what was tested and where to read it. */
  HB.proof = (p) => p && el('button.tag.proof', { title: 'Skąd to wiemy', onclick: () => sheet(p.gives, p.text, null, { foot: (close) => [el('span.left', `Źródło: ${p.name}`), p.url && HB.button('.quiet', 'Zobacz test', () => call('open', p.url)), el('button.btn.hot', { onclick: () => close() }, 'Jasne')] }) }, p.gives);
  /** „Zrobione”: what only the player can see is not asked about again. */
  HB.doneButton = (f) => f.manual && HB.button('.sm.quiet', 'Zrobione', async () => {
    state.findings = await call('checked', { id: f.id });
    sound('tick');
    bus.emit('facts');
  });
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
