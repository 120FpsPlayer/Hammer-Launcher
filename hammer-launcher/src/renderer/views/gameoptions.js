'use strict';
/* „Szybkie ustawienia gry” (the instance menu): the game's own options.txt changed without starting Minecraft –
   FOV, mouse sensitivity, brightness, GUI scale, render distance, the game's language and the main keys
   (src/main/gameoptions.js keeps every other line as it was). Locked while that instance's game runs: Minecraft
   writes its own file when it closes and would undo the changes. */

(() => {
  const { api, h, clear, icon, state, attempt } = HS;

  // The game's languages the dialog offers – the names as each language calls itself (not translated).
  const LANGS = [
    ['pl_pl', 'Polski'],
    ['en_us', 'English (US)'],
    ['en_gb', 'English (UK)'],
    ['de_de', 'Deutsch'],
    ['cs_cz', 'Čeština'],
    ['sk_sk', 'Slovenčina'],
    ['uk_ua', 'Українська'],
    ['ru_ru', 'Русский'],
    ['es_es', 'Español'],
    ['fr_fr', 'Français'],
    ['it_it', 'Italiano'],
    ['pt_br', 'Português (Brasil)'],
    ['nl_nl', 'Nederlands'],
    ['sv_se', 'Svenska'],
    ['tr_tr', 'Türkçe'],
    ['ja_jp', '日本語'],
    ['zh_cn', '简体中文'],
  ];
  // The keys the dialog changes, in the game's order (gameoptions.js → KEY_ACTIONS has the same actions).
  const ACTIONS = [
    ['key.forward', 'Do przodu'],
    ['key.left', 'W lewo'],
    ['key.back', 'Do tyłu'],
    ['key.right', 'W prawo'],
    ['key.jump', 'Skok'],
    ['key.sneak', 'Skradanie'],
    ['key.sprint', 'Sprint'],
    ['key.inventory', 'Ekwipunek'],
    ['key.drop', 'Wyrzuć przedmiot'],
    ['key.swapOffhand', 'Zamień ręce'],
    ['key.chat', 'Czat'],
    ['key.command', 'Komenda'],
    ['key.playerlist', 'Lista graczy'],
    ['key.togglePerspective', 'Zmień widok'],
    ['key.screenshot', 'Zrzut ekranu'],
    ['key.attack', 'Atak / niszczenie'],
    ['key.use', 'Użyj / postaw'],
    ['key.pickItem', 'Wybierz blok'],
  ];
  const DEFAULTS = {
    'key.forward': 'key.keyboard.w', 'key.left': 'key.keyboard.a', 'key.back': 'key.keyboard.s', 'key.right': 'key.keyboard.d', 'key.jump': 'key.keyboard.space',
    'key.sneak': 'key.keyboard.left.shift', 'key.sprint': 'key.keyboard.left.control', 'key.inventory': 'key.keyboard.e', 'key.drop': 'key.keyboard.q',
    'key.swapOffhand': 'key.keyboard.f', 'key.chat': 'key.keyboard.t', 'key.command': 'key.keyboard.slash', 'key.playerlist': 'key.keyboard.tab',
    'key.togglePerspective': 'key.keyboard.f5', 'key.screenshot': 'key.keyboard.f2', 'key.attack': 'key.mouse.left', 'key.use': 'key.mouse.right', 'key.pickItem': 'key.mouse.middle',
  };

  /* ── a key pressed in the browser → the game's name for it („key.keyboard.left.shift”) ── */
  const CODES = {
    Space: 'space', Enter: 'enter', Tab: 'tab', Backspace: 'backspace', CapsLock: 'caps.lock', ShiftLeft: 'left.shift', ShiftRight: 'right.shift',
    ControlLeft: 'left.control', ControlRight: 'right.control', AltLeft: 'left.alt', AltRight: 'right.alt', MetaLeft: 'left.win', MetaRight: 'right.win',
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Insert: 'insert', Delete: 'delete', Home: 'home', End: 'end',
    PageUp: 'page.up', PageDown: 'page.down', Minus: 'minus', Equal: 'equal', BracketLeft: 'left.bracket', BracketRight: 'right.bracket',
    Backslash: 'backslash', Semicolon: 'semicolon', Quote: 'apostrophe', Backquote: 'grave.accent', Comma: 'comma', Period: 'period', Slash: 'slash',
    NumpadAdd: 'keypad.add', NumpadSubtract: 'keypad.subtract', NumpadMultiply: 'keypad.multiply', NumpadDivide: 'keypad.divide',
    NumpadDecimal: 'keypad.decimal', NumpadEnter: 'keypad.enter', NumLock: 'num.lock', ScrollLock: 'scroll.lock', Pause: 'pause', PrintScreen: 'print.screen', ContextMenu: 'menu',
  };
  function keyFromCode(code) {
    let m;
    if ((m = /^Key([A-Z])$/.exec(code))) return `key.keyboard.${m[1].toLowerCase()}`;
    if ((m = /^Digit(\d)$/.exec(code))) return `key.keyboard.${m[1]}`;
    if ((m = /^Numpad(\d)$/.exec(code))) return `key.keyboard.keypad.${m[1]}`;
    if ((m = /^F(\d{1,2})$/.exec(code))) return `key.keyboard.f${m[1]}`;
    return CODES[code] ? `key.keyboard.${CODES[code]}` : null;
  }
  const MOUSE = { 0: 'key.mouse.left', 1: 'key.mouse.middle', 2: 'key.mouse.right', 3: 'key.mouse.4', 4: 'key.mouse.5' };

  /* ── the game's name → what the player reads on the button ── */
  const NAMES = {
    space: 'Spacja', enter: 'Enter', tab: 'Tab', backspace: 'Backspace', 'caps.lock': 'Caps Lock', 'left.shift': 'Lewy Shift', 'right.shift': 'Prawy Shift',
    'left.control': 'Lewy Ctrl', 'right.control': 'Prawy Ctrl', 'left.alt': 'Lewy Alt', 'right.alt': 'Prawy Alt', 'left.win': 'Lewy Win', 'right.win': 'Prawy Win',
    up: 'Strzałka w górę', down: 'Strzałka w dół', left: 'Strzałka w lewo', right: 'Strzałka w prawo', insert: 'Insert', delete: 'Delete', home: 'Home', end: 'End',
    'page.up': 'Page Up', 'page.down': 'Page Down', minus: '-', equal: '=', 'left.bracket': '[', 'right.bracket': ']', backslash: '\\', semicolon: ';',
    apostrophe: "'", 'grave.accent': '`', comma: ',', period: '.', slash: '/', unknown: 'Brak',
  };
  function keyName(key) {
    const k = String(key ?? '');
    if (k === 'key.mouse.left') return 'Lewy przycisk myszy';
    if (k === 'key.mouse.right') return 'Prawy przycisk myszy';
    if (k === 'key.mouse.middle') return 'Środkowy przycisk myszy';
    let m;
    if ((m = /^key\.mouse\.(\d)$/.exec(k))) return `Przycisk myszy ${m[1]}`;
    const name = k.replace(/^key\.keyboard\./, '');
    if (NAMES[name]) return NAMES[name];
    if ((m = /^keypad\.(.+)$/.exec(name))) return ['Num', { add: '+', subtract: '-', multiply: '*', divide: '/', decimal: '.', enter: 'Enter' }[m[1]] ?? m[1]].join(' ');
    return name.length <= 3 ? name.toUpperCase() : name.replace(/\./g, ' ');
  }

  function open(instance) {
    let data = null; // what the launcher read
    let form = null; // what the dialog shows now
    let capture = null; // the action whose key is being set
    const body = h('div.form.go-form');
    const save = h('button.btn.primary', { type: 'button', disabled: true }, icon('save'), 'Zapisz');
    const cancel = h('button.btn.ghost', { type: 'button' }, 'Anuluj');

    const slider = (key, min, max, step, show) => {
      const value = h('b.go-value');
      const input = HS.range(h('input', { type: 'range', min, max, step, value: form[key], disabled: data.running, 'aria-label': key }));
      const paint = () => (value.textContent = show(Number(input.value)));
      input.addEventListener('input', () => {
        form[key] = Number(input.value);
        paint();
      });
      paint();
      return h('div.go-slider', input, value);
    };

    function stopCapture() {
      capture = null;
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('mousedown', onMouse, true);
    }
    function setKey(action, key) {
      form.keys[action] = key;
      stopCapture();
      draw();
    }
    function onKey(e) {
      if (!capture) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        stopCapture();
        return draw();
      }
      const key = keyFromCode(e.code);
      if (key) setKey(capture, key);
      else HS.toast('warning', 'Tego klawisza gra nie obsługuje – wybierz inny.');
    }
    function onMouse(e) {
      if (!capture || !e.target.closest?.('.go-key.listening')) return;
      // a click on the button being set picks that mouse button (the left one only after the button showed „Naciśnij…”)
      e.preventDefault();
      e.stopPropagation();
      if (MOUSE[e.button]) setKey(capture, MOUSE[e.button]);
    }

    function keysSection() {
      if (data.legacyKeys) return h('p.cloud-note', icon('info'), 'W tej wersji Minecrafta klawisze zmienisz w grze: Opcje → Sterowanie.');
      const used = new Map();
      for (const [action] of ACTIONS) {
        const k = form.keys[action];
        if (k && k !== 'key.keyboard.unknown') used.set(k, (used.get(k) ?? 0) + 1);
      }
      return h(
        'div.go-keys',
        ACTIONS.map(([action, label]) => {
          const key = form.keys[action];
          const listening = capture === action;
          const twice = used.get(key) > 1;
          return h(
            `div.go-key-row${twice ? '.twice' : ''}`,
            h('span.go-key-label', label),
            h(
              `button.go-key${listening ? '.listening' : ''}${key !== DEFAULTS[action] ? '.changed' : ''}`,
              {
                type: 'button',
                disabled: data.running,
                title: twice ? 'Tego samego klawisza używa też inna akcja' : 'Kliknij i naciśnij klawisz albo przycisk myszy',
                oncontextmenu: (e) => e.preventDefault(),
                onclick: () => {
                  if (capture === action) return;
                  stopCapture();
                  capture = action;
                  // after this click: the next key or mouse button is the new one
                  setTimeout(() => {
                    if (capture !== action) return;
                    document.addEventListener('keydown', onKey, true);
                    document.addEventListener('mousedown', onMouse, true);
                  });
                  draw();
                },
              },
              listening ? [icon('keyboard'), 'Naciśnij klawisz…'] : [key.startsWith('key.mouse.') ? icon('mouse') : icon('keyboard'), h('span', keyName(key))],
            ),
            twice ? h('span.go-twice', { title: 'Tego samego klawisza używa też inna akcja' }, icon('warning')) : null,
          );
        }),
      );
    }

    function draw() {
      if (!data) return clear(body, h('div.skeleton', { style: { height: '220px' } }));
      const langs = LANGS.some(([code]) => code === form.lang) || !form.lang ? LANGS : [[form.lang, form.lang], ...LANGS];
      const keyCount = ACTIONS.filter(([a]) => form.keys[a] !== DEFAULTS[a]).length;
      clear(
        body,
        h('div.go-instance', HS.tile(instance, 40), h('div.grow', { style: { minWidth: 0 } }, HS.raw(h('b.ellipsis', instance.name)), h('small', `Minecraft ${instance.mcVersion} · plik options.txt`))),
        data.running ? h('p.cloud-note.warn', icon('warning'), 'Gra jest uruchomiona – zamknij ją, żeby zmienić ustawienia. Minecraft zapisuje swoje ustawienia przy wyjściu i nadpisałby zmiany.') : null,
        !data.exists && !data.running ? h('p.cloud-note', icon('info'), 'Ta instancja nie była jeszcze uruchomiona – launcher utworzy plik ustawień, a gra dopisze resztę przy pierwszym starcie.') : null,
        h('div.sub-head', icon('monitor'), h('div.grow', h('h3', 'Obraz'))),
        h(
          'div.go-grid',
          HS.field('Pole widzenia (FOV)', slider('fov', 30, 110, 1, (v) => (v === 70 ? '70 – Normalne' : v === 110 ? '110 – Quake Pro' : String(v)))),
          HS.field('Jasność', slider('brightness', 0, 100, 1, (v) => (v === 0 ? 'Ciemno' : v === 100 ? 'Jasno' : `${v}%`))),
          HS.field('Zasięg widzenia', slider('renderDistance', 2, 32, 1, (v) => `${v} ${HS.fmt.plural(v, 'chunk', 'chunki', 'chunków')}`)),
          HS.field('Skala interfejsu', HS.select([{ value: 0, label: 'Automatyczna' }, ...[1, 2, 3, 4, 5, 6].map((n) => ({ value: n, label: `${n}×` }))], form.guiScale, (v) => (form.guiScale = Number(v)))),
        ),
        h('div.sub-head', icon('mouse'), h('div.grow', h('h3', 'Sterowanie'))),
        h(
          'div.go-grid',
          HS.field('Czułość myszy', slider('sensitivity', 0, 200, 1, (v) => (v === 0 ? 'Wolno' : v === 200 ? 'Hiperszybko' : `${v}%`))),
          HS.field('Język gry', HS.raw(HS.select([{ value: '', label: '—' }, ...langs.map(([code, name]) => ({ value: code, label: name }))], form.lang, (v) => (form.lang = v)))),
        ),
        h(
          'div.sub-head',
          icon('keyboard'),
          h('div.grow', h('h3', 'Klawisze'), h('p.muted', 'Kliknij klawisz i naciśnij nowy – albo przycisk myszy. Esc anuluje.')),
          !data.legacyKeys && keyCount ? h('button.btn.ghost.sm', { type: 'button', disabled: data.running, onclick: () => ((form.keys = { ...DEFAULTS }), stopCapture(), draw()) }, icon('undo'), 'Domyślne klawisze') : null,
        ),
        keysSection(),
      );
      save.disabled = data.running;
      body.classList.toggle('locked', Boolean(data.running));
      for (const el of body.querySelectorAll('select')) el.disabled = data.running;
    }

    const m = HS.modal({
      title: 'Szybkie ustawienia gry',
      icon: 'gamepad',
      wide: true,
      body,
      foot: [cancel, save],
      onClose: stopCapture,
    });
    m.box.classList.add('go-modal');
    cancel.onclick = () => m.close();
    save.onclick = () =>
      HS.busy(save, async () => {
        const res = await attempt(() => api.gameOptions.write(instance.id, form));
        if (!res) return;
        m.close();
        HS.toast('ok', res.changed ? 'Zapisano – zmiany zobaczysz przy następnym uruchomieniu gry.' : 'Nic się nie zmieniło – ustawienia są takie jak w grze.', 6000);
      });
    draw();
    (async () => {
      const res = await attempt(() => api.gameOptions.read(instance.id));
      if (!res) return m.close();
      data = res;
      form = { fov: res.fov, sensitivity: res.sensitivity, brightness: res.brightness, guiScale: res.guiScale, renderDistance: res.renderDistance, lang: res.lang, keys: { ...res.keys } };
      if (body.isConnected) draw();
    })();
  }

  HS.gameOptionsUi = { open, keyFromCode, keyName };
})();
