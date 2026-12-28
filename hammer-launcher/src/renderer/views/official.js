'use strict';
/* The player's "normal" Minecraft (the official launcher): the quiet offer to bring its settings over right after a new
   instance. Worlds, settings, servers and packs of it and of every other client at any time: views/bring.js. */

(() => {
  const { api, h, icon, attempt } = HS;

  const BACKUP = 'options.txt.przed-importem';

  /** What this computer's official Minecraft has: { available, options } – asked once a minute at most. */
  let seen = null;
  function info() {
    if (!seen || Date.now() - seen.at > 60_000) seen = { at: Date.now(), promise: api.official.info().catch(() => ({ available: false, options: false })) };
    return seen.promise;
  }

  /**
   * „Przenieś ustawienia z Minecrafta”: says plainly what is overwritten and what stays, then replaces the
   * instance's options.txt with the official Minecraft's.
   */
  function importOptions(instance) {
    const point = (ic, kind, title, text) => h('div.why-item', h(`div.why-icon${kind ? `.${kind}` : ''}`, icon(ic)), h('div', h('b', title), h('p', text)));
    const go = h('button.btn.primary', { type: 'button' }, icon('sliders'), 'Przenieś ustawienia');
    const m = HS.modal({
      title: 'Przenieść ustawienia z Minecrafta?',
      icon: 'sliders',
      body: h(
        'div.form',
        h('p.muted', `Instancja „${instance.name}” dostanie ustawienia ze zwykłego Minecrafta (z oficjalnego launchera) – nie trzeba ustawiać wszystkiego od nowa.`),
        h(
          'div.why',
          point('warning', 'warn', 'Co zostanie nadpisane', 'Plik options.txt tej instancji: klawisze, czułość myszy, ustawienia grafiki i dźwięku, język gry oraz lista włączonych paczek zasobów. Same pliki paczek dodasz w zakładce Mody.'),
          point('check', 'ok', 'Co zostaje', `Dotychczasowe ustawienia tej instancji – także klawisze modów – zostaną obok w pliku ${BACKUP}. Światy, mody i serwery są bez zmian, a w zwykłym Minecrafcie nic się nie zmienia.`),
        ),
      ),
      foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj'), go],
    });
    go.onclick = () =>
      HS.busy(go, async () => {
        const res = await attempt(() => api.official.importOptions(instance.id));
        if (!res) return;
        m.close();
        HS.toast('ok', `Ustawienia z Minecrafta są w instancji „${instance.name}”.${res.backup ? ` Poprzednie zostały w pliku ${res.backup}.` : ''}`, 7000);
      });
  }

  /**
   * Right after a new instance was made: one quiet offer to bring the settings over – a message in the corner
   * with a button, gone by itself after a while. Nothing appears when there is no official Minecraft here.
   */
  async function offerOptions(instance) {
    if (!instance?.id) return;
    const has = await info();
    if (!has.options) return;
    HS.toast('info', `Masz na tym komputerze zwykłego Minecrafta. Chcesz przenieść z niego klawisze i ustawienia do instancji „${instance.name}”?`, 14000, { label: 'Przenieś ustawienia', onClick: () => importOptions(instance) });
  }

  HS.officialUi = { info, importOptions, offerOptions };
})();
