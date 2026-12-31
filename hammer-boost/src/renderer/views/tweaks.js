'use strict';

/* Tweaki: the list with real switches, and beside it everything about the chosen one – what it does, how much it honestly gives, what it writes. */
HB.pages.tweaks = (root, input) => {
  const { el, state, clear, bus, count } = HB;
  const CATS = [['fps', 'FPS', (t) => t.cat === 'fps' && t.level !== 'adv'], ['input', 'Mysz i klawiatura', (t) => t.cat === 'input'], ['net', 'Internet', (t) => t.cat === 'net' && t.level !== 'adv'], ['adv', 'Dla zaawansowanych', (t) => t.level === 'adv'], ['myths', 'Tego nie ruszamy', null]];
  let cat = input?.cat ?? 'fps';
  let chosen = null;
  const tabs = el('div.tabs', { role: 'tablist' });
  const body = el('div');
  const head = el('div.right');
  root.append(el('header.head', el('div', el('h1', 'Tweaki'), el('p', 'Przy każdym piszemy wprost, ile daje. Zmieniamy tylko ustawienia Windowsa, więc anti-cheat nie ma się do czego przyczepić.')), head), tabs, body);

  function detail(t) {
    return el('aside.panel.detail', { 'aria-live': 'polite' }, el('h2', t.title), el('p', t.what), HB.gain(t.gain), t.fit ? el('p.why', t.fit) : null, t.note && el('div.note', t.note),
      el('div.tags', { css: { 'margin-top': '16px', display: 'flex', gap: '6px', 'flex-wrap': 'wrap' } }, t.scope === 'machine' && el('span.tag', 'Windows zapyta o zgodę'), t.restart === 'pc' && el('span.tag', 'Działa po restarcie'), t.on && el('span.tag.good', t.ours ? `Włączone przez Boost, ${HB.when(t.ours)}` : 'Było już włączone')),
      t.changes.length > 0 && el('details', el('summary', 'Co dokładnie zmienia?'), el('ul.keys', t.changes.map((c) => el('li', el('b', `${c.name} = ${c.to}`), c.where)))));
  }
  function row(t) {
    const r = el(`div.tw${chosen === t.id ? '.on-view' : ''}${t.fit ? '.off' : ''}`, { onclick: () => {
      chosen = t.id;
      draw();
    } }, el('div', el('b', t.title), el('div.tags', t.fit ? el('span.tag', 'Nie dla tego komputera') : t.advised && !t.on ? el('span.tag.warn', 'Polecane') : null, t.on && el('span.tag.good', 'Włączone'), t.restart === 'pc' && !t.fit && el('span.tag', 'restart'))), HB.gain(t.gain), HB.tweakSwitch(t));
    return r;
  }
  function draw() {
    clear(tabs, CATS.map(([id, name, of]) => {
      const n = of ? HB.todo().filter(of).length : 0;
      return el(`button${id === cat ? '.on' : ''}`, { role: 'tab', 'aria-selected': String(id === cat), onclick: () => ((cat = id), (chosen = null), draw()) }, name, n > 0 && el('small', String(n)));
    }));
    const todo = HB.todo();
    clear(head, todo.length > 0 && el('button.btn.hot', { onclick: () => HB.boost().catch(HB.oops) }, `Włącz polecane (${todo.length})`));
    if (cat === 'myths') {
      clear(body, el('p', { css: { 'margin-bottom': '16px', color: 'var(--soft)', 'max-width': '70ch' } }, 'Te porady krążą w filmikach i płatnych „optimizerach”. Nic nie dają albo szkodzą, dlatego ich tu nie ma.'), el('div.myths', state.catalog.myths.map((m) => el('section.panel', el('h2', m.title), el('p', m.text)))));
      return;
    }
    const list = HB.tweaks().filter(CATS.find((c) => c[0] === cat)[2]);
    if (!state.tweaks) return void clear(body, el('div.panel.empty', el('b', 'Czytam ustawienia Windowsa…')));
    const t = list.find((x) => x.id === chosen) ?? list.find((x) => x.advised && !x.on) ?? list[0];
    chosen = t?.id ?? null;
    clear(body, el('div.split', el('section.panel.list', list.map(row)), t && detail(t)));
  }
  const off = [bus.on('tweaks', draw), bus.on('facts', () => state.tweaks || draw())];
  draw();
  void count;
  return () => off.forEach((f) => f());
};
