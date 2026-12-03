'use strict';
/* „Zgłoś błąd” – one window from the launcher to the team (src/main/social.js → the website → Discord): what went
   wrong, the computer and – when the player agrees – the game's and the launcher's logs without sign-in tokens. On
   Discord it becomes a ticket of its author: straight away for a player whose accounts are linked, after a „to ja”
   in a DM for one who gave their Discord name, otherwise the team gets it and the player gets its number. */

(() => {
  const { api, h, clear, icon, state, attempt } = HS;

  const KINDS = [
    { value: 'bug', label: 'Błąd', icon: 'warning' },
    { value: 'crash', label: 'Gra się wyłącza', icon: 'x-circle' },
    { value: 'idea', label: 'Pomysł', icon: 'sparkles' },
    { value: 'other', label: 'Inne', icon: 'info' },
  ];

  /** Where the report went, in plain words. */
  function done(res) {
    const text =
      res.state === 'ticket'
        ? 'Otworzyliśmy Ci ticket na naszym Discordzie – zespół odpowie tam. Zgłoszenie i logi już w nim są.'
        : res.state === 'confirm'
          ? 'Sprawdź wiadomości prywatne na Discordzie: bot zapyta, czy to Twoje zgłoszenie. Kliknij „Tak, to ja”, a otworzy Ci ticket.'
          : 'Zespół dostał Twoje zgłoszenie. Jeśli napiszesz do nas na Discordzie, podaj jego numer – od razu je znajdziemy.';
    const m = HS.modal({
      title: res.state === 'ticket' ? 'Ticket otwarty' : res.state === 'confirm' ? 'Potwierdź na Discordzie' : 'Zgłoszenie wysłane',
      icon: 'check-circle',
      body: h('div.form', h('p', text), res.id ? h('div.report-id', h('small', 'Numer zgłoszenia'), h('b', res.id), h('button.btn.sm', { type: 'button', onclick: () => HS.copyText(res.id, 'Skopiowano numer zgłoszenia.') }, icon('copy'), 'Kopiuj')) : null),
      foot: [res.url ? h('button.btn.primary', { type: 'button', onclick: () => HS.open(res.url) }, icon('discord'), 'Przejdź do ticketu') : null, h('button.btn', { type: 'button', onclick: () => m.close() }, 'Gotowe')],
    });
  }

  /** opts: { instanceId, kind, text } – what the window starts with (Konsola after a crash: the instance and „Gra się wyłącza”). */
  async function open(opts = {}) {
    const status = await api.social.status().catch(() => null);
    if (!status?.signedIn) {
      const m = HS.modal({
        title: 'Zgłoś błąd',
        icon: 'bullhorn',
        body: h('p.muted', 'Zgłoszenie wysyłasz ze swoim kontem Minecraft – dzięki temu zespół wie, komu odpowiedzieć. Zaloguj się kontem Microsoft i spróbuj ponownie.'),
        foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj'), h('button.btn.primary', { type: 'button', onclick: () => (m.close(), HS.login()) }, icon('microsoft'), 'Zaloguj się')],
      });
      return;
    }
    let kind = KINDS.some((k) => k.value === opts.kind) ? opts.kind : 'bug';
    const text = h('textarea.input.prose', { rows: 6, maxLength: 2000, placeholder: 'Co się stało? Co robiłeś, zanim to się stało? Czy dzieje się to za każdym razem?', 'aria-label': 'Opis problemu' });
    text.value = opts.text ?? '';
    const count = h('small.dim');
    const counted = () => (count.textContent = `${text.value.trim().length} / 2000`);
    text.addEventListener('input', counted);
    counted();
    const instanceSel = h(
      'select.select',
      { 'aria-label': 'Instancja' },
      h('option', { value: '' }, 'Nie dotyczy gry (launcher)'),
      state.instances.map((i) => HS.raw(h('option', { value: i.id, selected: i.id === (opts.instanceId ?? state.instance?.id) }, i.name))),
    );
    const logs = h('input', { type: 'checkbox', checked: true });
    const discord = h('input.input', { value: status.reportDiscord || '', placeholder: 'np. gracz123', maxLength: 40, spellcheck: false, autocomplete: 'off', 'aria-label': 'Twoja nazwa na Discordzie' });
    const problem = h('div.hint.warn', { hidden: true });
    const send = h('button.btn.primary', { type: 'button' }, icon('send'), 'Wyślij zgłoszenie');
    const m = HS.modal({
      title: 'Zgłoś błąd',
      icon: 'bullhorn',
      wide: true,
      body: h(
        'div.form',
        h('div.field', h('span', 'Czego dotyczy zgłoszenie?'), HS.seg(KINDS, kind, (v) => (kind = v))),
        h('label.field', h('span', 'Opis', count), text),
        HS.field('Instancja', instanceSel, 'Do zgłoszenia trafi wersja Minecrafta i – jeśli zaznaczysz niżej – log ostatniej gry tej instancji.'),
        h('label.check', logs, 'Dołącz logi gry i launchera (bez danych logowania)'),
        HS.field('Twoja nazwa na Discordzie (nieobowiązkowo)', discord, 'Jeśli jesteś na naszym serwerze Discord, otworzymy Ci ticket – zespół odpowie właśnie tam.'),
        h('p.hint', icon('info'), ' Wyślemy: opis, wersję launchera, system, procesor, kartę graficzną i ilość pamięci. Zespół zobaczy też nazwę Twojego konta Minecraft.'),
        problem,
      ),
      foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj'), send],
    });
    send.onclick = async () => {
      problem.hidden = true;
      if (text.value.trim().length < 10) {
        problem.textContent = 'Opisz problem w kilku słowach (co najmniej 10 znaków).';
        problem.hidden = false;
        return text.focus();
      }
      const res = await HS.busy(send, () => attempt(() => api.social.report({ text: text.value, kind, discord: discord.value.trim(), logs: logs.checked, instanceId: instanceSel.value || null })));
      if (!res) return;
      m.close();
      done(res);
    };
  }

  HS.reportUi = { open };
})();
