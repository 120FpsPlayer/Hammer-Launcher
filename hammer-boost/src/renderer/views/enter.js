'use strict';

/* The way in (the owner, 31 December: „zanim dołączysz, daj menu, w którym musisz kupić dostęp”): three ways to buy, a code, and the free days for
   whoever is new. The same page again when the time is over – with a button that takes every change back – and for buying more from the settings. */
HB.pages.enter = (root, input) => {
  const { el, state, line, icon, clear, bus, call } = HB;
  root.className = 'page enter';
  const more = Boolean(input?.more); // opened from the settings by somebody who has access
  const WORDS = {
    month: { per: 'za miesiąc', lines: ['Płacisz raz', 'Nic się nie odnawia'] },
    sub: { per: 'co miesiąc', lines: ['Odnawia się sama', 'Anulujesz jednym kliknięciem'] },
    year: { per: 'za rok', lines: ['Płacisz raz na cały rok', 'Nic się nie odnawia'] },
  };
  const a = () => state.access;
  let ours = 0; // what Boost has changed on this computer
  let code = '';

  function words() {
    const x = a();
    const days = x.trial.days;
    if (more) return ['Dostęp', 'Graj dalej z Boostem', 'Kupiony czas dopiszemy do tego, co jeszcze masz.'];
    if (x.state === 'ask') return ['Dostęp', 'Połącz się z internetem', 'Dawno nie sprawdzaliśmy Twojego dostępu. Wystarczy chwila z internetem i grasz dalej.'];
    if (x.state === 'over') return ['Dostęp', x.kind && x.kind !== 'trial' ? 'Twój dostęp się skończył' : 'Darmowe dni się skończyły', 'Wybierz, jak chcesz grać dalej. To, co już włączyłeś, zostało na komputerze.'];
    return ['Witaj w Hammer Boost', 'Więcej FPS, równiejszy ping', days ? `Sprawdź wszystko przez ${HB.count(days, 'dzień', 'dni', 'dni')} za darmo. Bez karty.` : 'Wybierz, jak chcesz zacząć.'];
  }
  function card(p) {
    const w = WORDS[p.id];
    const best = p.id === 'year';
    return el(`article.plan.panel${best ? '.best' : ''}`, p.less > 0 && el('span.less', `${p.less}% taniej`), el('h2', p.name), el('div.price', el('b', p.text.replace(/ zł$/, '')), el('span', 'zł', el('small', w.per))),
      el('p.per', p.id === 'year' ? `Wychodzi ${p.perMonth} za miesiąc` : p.id === 'sub' ? 'Najwygodniej' : 'Bez zobowiązań'), el('ul', w.lines.map((t) => el('li', icon('check'), t))),
      HB.button(best ? '.hot' : '', p.id === 'sub' ? 'Wybierz subskrypcję' : `Wybierz ${p.name}`, () => buy(p)));
  }
  async function use(field) {
    const text = field.value.trim();
    if (!text) return void field.focus();
    take(await call('accessCode', { code: text }));
    HB.sound('done');
    HB.toast('Kod działa', until(), 'good');
    code = '';
    inside();
    return undefined;
  }
  const until = () => (a().until === 0 ? 'Masz dostęp na zawsze.' : `Masz dostęp do ${HB.day(a().until)}.`);
  const take = (v) => HB.took(v);
  /** In: the app opens. */
  function inside() {
    if (a().ok) HB.go(more ? 'settings' : 'start');
  }

  /** What is bought, the box of the law, then Stripe's page in the browser; the window waits for it. */
  async function buy(p) {
    const w = WORDS[p.id];
    const tick = el('button.tick', { role: 'checkbox', 'aria-checked': 'false', 'aria-label': 'Chcę dostać zakup od razu' });
    const go = HB.button('.hot', 'Przejdź do płatności', async () => {
      take(await call('accessBuy', { plan: p.id, consent: tick.getAttribute('aria-checked') === 'true' }));
      shown = true;
      wait();
    });
    go.disabled = true;
    const flip = () => {
      const on = tick.getAttribute('aria-checked') !== 'true';
      tick.setAttribute('aria-checked', String(on));
      go.disabled = !on;
      HB.sound('tick');
    };
    let shown = false;
    let body;
    let foot;
    let shut;
    const off = bus.on('access', () => shown && wait());
    function wait() {
      const x = a();
      if (x.waiting) {
        clear(body, el('div.waiting', el('i.spin'), el('div', el('b', 'Czekam na płatność'), el('p', 'Strona Stripe otworzyła się w przeglądarce. Gdy zapłacisz, Boost odblokuje się sam.'))));
        clear(foot, el('button.btn.quiet', { onclick: async () => (take(await call('accessGiveUp')), shut()) }, 'Anuluj'), HB.button('', 'Otwórz stronę jeszcze raz', () => call('accessAgain')));
      } else if (x.ok && x.code) {
        HB.sound('done');
        shown = false;
        clear(body, el('div.paid', el('b', 'Dziękujemy!'), el('p', until()), el('p', 'To Twój kod. Zapisz go – wpiszesz go po zmianie systemu albo na drugim komputerze.'), codeRow(x.code)));
        clear(foot, el('button.btn.hot', { onclick: () => (shut(), inside()) }, 'Gramy'));
        foot.querySelector('button').focus();
      } else shut();
    }
    await HB.sheet(p.id === 'sub' ? 'Subskrypcja Hammer Boost' : `Hammer Boost na ${p.name.replace('1 ', '')}`, p.id === 'sub' ? 'Płatność co miesiąc, aż ją anulujesz.' : 'Jedna płatność. Nic nie odnawia się samo.', (b, close) => {
      body = b;
      shut = close;
      b.append(el('div.sum.soft', el('span', p.name), el('b', p.text, el('small', ` ${w.per}`))), el('div.agree', { onclick: (e) => e.target.closest('.tick') || flip() }, tick, el('span', 'Chcę dostać zakup od razu. Wiem, że to produkt cyfrowy: po jego dostarczeniu tracę prawo odstąpienia od umowy i nie ma zwrotów.')), el('p.fine', 'Płacisz bezpiecznie przez Stripe w przeglądarce. ', link('Regulamin', 'regulamin#boost')));
      tick.addEventListener('click', flip);
    }, { foot: (close) => [el('button.btn.quiet', { onclick: () => close() }, 'Anuluj'), go] , onfoot: (f) => (foot = f) });
    off();
    if (a().waiting) take(await call('accessGiveUp'));
    if (a().ok && shown === false && a().code && !more && HB.page() === 'enter') inside();
  }
  const link = (text, page) => el('button.link', { onclick: () => call('open', `https://hammerclient.com/${page}`).catch(HB.oops) }, text);
  const codeRow = HB.codeRow;

  function draw() {
    const x = a();
    const [over, title, text] = words();
    const fresh = x.state === 'new' && !more;
    const field = el('input.field', { type: 'text', placeholder: 'np. HB-7K2M-9QXR-4TWZ', maxlength: '40', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Kod dostępu', value: code });
    field.addEventListener('input', () => (code = field.value));
    const put = HB.button('', 'Użyj kodu', () => use(field));
    field.addEventListener('keydown', (e) => e.key === 'Enter' && put.click());
    clear(root,
      el('header.hello', el('span.overline', over), el('h1', title), el('p', text)),
      x.state === 'ask' ? el('div.start', HB.button('.hot.big', 'Sprawdź teraz', async () => {
        take(await call('access', { check: true }));
        if (!a().ok) throw new Error(a().there ? 'Dostęp się skończył.' : 'Nie ma połączenia z hammerclient.com. Sprawdź internet.');
        inside();
      }))
        : fresh && x.trial.days > 0 && !x.trial.used ? el('div.start', HB.button('.hot.big', [line('bolt'), `Zacznij ${HB.count(x.trial.days, 'dzień', 'dni', 'dni')} za darmo`], async () => {
          take(await call('accessTrial'));
          HB.sound('boost');
          inside();
        })) : null,
      el('section.plans', x.plans.map(card)),
      el('section.code.panel', el('div', el('h2', 'Mam kod'), el('p', 'Od nas albo z Twojego zakupu.')), field, put),
      el('footer', more && el('button.btn.sm.quiet', { onclick: () => HB.go('settings') }, 'Wróć'),
        !more && x.state === 'over' && ours > 0 && HB.button('.sm', `Cofnij zmiany Boosta (${ours})`, back),
        el('span.by', 'By Hammer Launcher', el('i'), 'Developed by ', el('strong', '120FpsPlayer')), el('span.links', link('Regulamin', 'regulamin#boost'), link('Prywatność', 'prywatnosc#boost'), link('Pomoc', 'kontakt'))));
  }
  async function back() {
    if (!(await HB.ask('Cofnąć wszystkie zmiany?', 'Windows wróci do tego, co było przed Boostem. Może raz zapytać o zgodę.', 'Cofnij wszystko'))) return;
    const r = await call('revert', { ids: null });
    state.tweaks = r.tweaks;
    bus.emit('tweaks');
    ours = r.history.ours.length + (r.history.graphics?.length ?? 0);
    if (r.failed.length) HB.toast('Nie wszystko wróciło', r.failed[0].why, 'bad');
    else HB.toast('Cofnięte', 'Windows jest taki, jaki był.', 'good');
    draw();
  }
  draw();
  if (a().state === 'over') call('history').then((h) => ((ours = h.ours.length + (h.graphics?.length ?? 0)), ours && draw()), () => null);
  return bus.on('access', () => document.querySelector('.over') || (document.activeElement?.classList.contains('field') && code ? null : draw()));
};
