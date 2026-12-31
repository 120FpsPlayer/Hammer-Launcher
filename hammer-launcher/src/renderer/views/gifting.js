'use strict';
/* „Prezent dla znajomego” (the owner, 29 December: „kupujesz rzecz komuś z listy znajomych, a jemu wyskakuje „Prezent od…””) – a
   thing of the Sklep bought with one's own młotki for a friend (main: hammers.js giftOffer / gift; the website:
   hammershop-bot/src/web/friendgifts.js – it says the price, who has the thing already, and takes the młotki).
   HS.giftUi.open(key, { to }) – the window: for whom, a few words, the price;  HS.giftUi.pick(friend) – „Podaruj coś” beside a
   friend: the shelves first, then the same window. What the friend sees is views/codegift.js (presents with `from`). */

(() => {
  const { h, clear, icon, fmt, api } = HS;
  const ui = () => HS.shopUi;
  const RANK = { playing: 0, online: 1, offline: 2 };
  const SAYS = { playing: 'W grze', online: 'W launcherze', offline: 'Offline' };
  /** Can this thing be given right now? (on a shelf, not an edition that is over or has not begun) */
  const canGive = (e) => Boolean(e?.price) && Boolean(ui().entryOf(e.key)) && (!e.limited || HS.limited.stateOf(e.limited) === 'runs') && e.left !== 0;

  /** The window. to: the friend's account picked already; onDone: after a present went out. */
  function open(key, { to = null, onDone = () => {} } = {}) {
    const e = ui().entryOf(key);
    if (!e) return HS.toast('warning', 'Tej rzeczy nie ma już w Sklepie – odśwież Sklep.');
    const body = h('div.gf');
    const foot = h('div.shop-buy-foot');
    const m = HS.modal({ title: 'Podaruj znajomemu', icon: 'gift', body, foot, wide: true });
    let offer = null;
    let picked = to;
    let words = '';
    let query = '';
    let sending = false;

    const box = () =>
      h(
        'div.gf-thing',
        h('div.gf-pic', h('span.gf-rays', { 'aria-hidden': 'true' }), ui().pic(e, 104), h('span.gf-ribbon', { 'aria-hidden': 'true' })),
        h('b.gf-name', ui().nameText(e)),
        h('small', ui().kindLabel(e)),
      );

    async function ask() {
      clear(body, box(), h('div.gf-side', h('div.gf-wait', h('span.spinner'))));
      clear(foot, h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj'));
      try {
        offer = await api.hammers.giftOffer(key);
      } catch (err) {
        if (!m.box.isConnected) return;
        clear(body, box(), h('div.gf-side', HS.empty('gift', 'Teraz nie da się tego podarować', err.message, h('button.btn', { type: 'button', onclick: ask }, icon('refresh'), 'Spróbuj ponownie'))));
        return;
      }
      if (!m.box.isConnected) return;
      const pre = offer.friends.find((f) => f.mc === picked);
      if (!pre || pre.has) picked = pre ? null : offer.friends.length === 1 && !offer.friends[0].has ? offer.friends[0].mc : null;
      draw();
    }

    function draw() {
      const friends = [...offer.friends].sort((a, b) => Number(a.has) - Number(b.has) || Number(Boolean(b.wants)) - Number(Boolean(a.wants)) || RANK[a.status] - RANK[b.status] || a.name.localeCompare(b.name, 'pl'));
      if (!friends.length) {
        clear(
          body,
          box(),
          h('div.gf-side', HS.empty('users', 'Nie masz jeszcze znajomych w launcherze', 'Prezent dostaje ktoś z Twojej listy znajomych. Dodaj kogoś po nicku z Minecrafta i wróć tutaj.', h('button.btn.primary', { type: 'button', onclick: () => (m.close(), HS.go('friends')) }, icon('user-plus'), 'Dodaj znajomego'))),
        );
        clear(foot, h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Zamknij'));
        return;
      }
      const list = h('div.gf-friends', { role: 'radiogroup', 'aria-label': 'Dla kogo?' });
      const price = h('div.shop-buy-price');
      const send = h('button.btn.primary.gf-send', { type: 'button' });

      const drawList = () => {
        const w = HS.plain(query);
        const shown = friends.filter((f) => !w || HS.plain(f.name).includes(w));
        clear(
          list,
          shown.length
            ? shown.map((f) =>
                h(
                  `button.gf-friend.${f.status}${f.mc === picked ? '.on' : ''}`,
                  { type: 'button', role: 'radio', 'aria-checked': String(f.mc === picked), disabled: f.has, 'data-mc': f.mc, onclick: () => ((picked = f.mc), drawList(), drawPrice()) },
                  h('span.friend-head', HS.head({ name: f.name }, 34), h(`i.fdot.${f.status}`)),
                  h('span.gf-who', HS.raw(h('b.ellipsis', f.name)), h('small', f.has ? 'Ma to już na zawsze' : f.wants ? h('span.gf-wants', icon('heart'), 'Ma to na liście życzeń') : SAYS[f.status])),
                  h('span.gf-tick', { 'aria-hidden': 'true' }, icon('check')),
                ),
              )
            : h('p.muted', 'Nie ma takiego znajomego na liście.'),
        );
      };
      const drawPrice = () => {
        const { coins, coin } = ui();
        const short = Math.max(0, offer.price - offer.balance);
        clear(
          price,
          h('div.shop-buy-line', h('span', 'Prezent kosztuje'), h('div.shop-buy-val', offer.was ? h('s', fmt.num(offer.was)) : null, coins(offer.price, '.big'))),
          h('div.shop-buy-line', h('span', 'Masz'), coins(offer.balance)),
          short ? h('div.shop-buy-line.short', h('span', 'Brakuje Ci'), coins(short)) : h('div.shop-buy-line.after', h('span', 'Po zakupie zostanie'), coins(offer.balance - offer.price)),
        );
        const friend = friends.find((f) => f.mc === picked);
        const none = !offer.left;
        send.disabled = !friend || none;
        clear(send, icon('gift'), friend ? h('span', 'Podaruj za') : h('span', 'Wybierz znajomego'), friend ? coins(offer.price) : null);
        clear(foot, h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj'), short ? h('button.btn.primary', { type: 'button', onclick: () => (m.close(), ui().openPacks()) }, coin(), h('span', 'Kup młotki')) : send);
      };
      const count = h('small.gf-count', `${words.length}/${offer.text}`);
      const note = h('input.input', { type: 'text', maxLength: offer.text, value: words, placeholder: 'np. Wszystkiego najlepszego!', autocomplete: 'off', 'aria-label': 'Dopisek do prezentu', oninput: (ev) => ((words = ev.currentTarget.value), (count.textContent = `${words.length}/${offer.text}`)) });
      send.onclick = () =>
        HS.busy(send, async () => {
          if (sending) return undefined;
          sending = true;
          let res = null;
          try {
            res = await api.hammers.gift({ key, to: picked, text: words.trim(), price: offer.price, requestId: offer.requestId });
          } catch (err) {
            HS.toast('err', err.message);
            // dearer now, the friend has it already, no longer a friend: what the window shows is asked again (the words stay)
            if (/cena|ma to już|znajomych|limitowan|nie ma już/i.test(err.message)) await ask();
          }
          sending = false;
          if (res) sent(res.given);
          return undefined;
        });
      clear(
        body,
        box(),
        h(
          'div.gf-side',
          h('div.gf-head', h('h3', 'Dla kogo?'), friends.length > 6 ? h('input.input.gf-search', { type: 'search', placeholder: 'Szukaj znajomego…', 'aria-label': 'Szukaj znajomego', value: query, oninput: (ev) => ((query = ev.currentTarget.value.trim()), drawList()) }) : null),
          list,
          offer.text ? h('label.gf-note', h('span', 'Dopisek', ' ', h('small', '(jeśli chcesz)')), h('div.gf-note-in', note, count)) : null,
          price,
          h('p.shop-buy-note', icon('info'), h('span', offer.left ? 'Znajomy dostaje to na zawsze, także bez Hammer+. Prezentu nie da się cofnąć.' : 'Na dziś to już wszystkie prezenty – kolejne możesz dać jutro.')),
        ),
      );
      drawList();
      drawPrice();
      list.querySelector('.on')?.scrollIntoView?.({ block: 'nearest' });
    }

    function sent(given) {
      HS.sound?.play?.('success');
      if (given.support?.amount) HS.toast('ok', `Twój zakup wsparł ${given.support.creator}: +${fmt.num(given.support.amount)} ${fmt.plural(given.support.amount, 'młotek', 'młotki', 'młotków')} dla twórcy.`, 5000);
      HS.seasonUi.gained(given.season);
      const name = given.to.name || offer.friends.find((f) => f.mc === given.to.mc)?.name || '';
      const online = offer.friends.find((f) => f.mc === given.to.mc)?.status !== 'offline';
      clear(
        body,
        h(
          'div.gf-sent',
          h('span.gf-rays', { 'aria-hidden': 'true' }),
          h('div.gf-fly', { 'aria-hidden': 'true' }, h('div.gf-pic.small', ui().pic(e, 72), h('span.gf-ribbon')), icon('arrow-right'), HS.head({ name }, 64)),
          h('h3', h('span', 'Prezent wysłany do'), ' ', HS.raw(h('b', name)), '!'),
          h('p', h('b', ui().nameText(e)), h('span', online ? ' – znajomy zobaczy prezent za chwilę, razem z Twoim nickiem.' : ' – znajomy zobaczy prezent, gdy włączy launcher, razem z Twoim nickiem.')),
        ),
      );
      clear(foot, h('button.btn.primary', { type: 'button', onclick: () => m.close() }, 'Super!'));
      onDone();
    }
    ui().loadLists().then(() => m.box.isConnected && !offer && body.querySelector('.gf-thing')?.replaceWith(box()));
    ask();
    return m;
  }

  /** „Podaruj coś” beside a friend: everything the Sklep sells, by its shelves – a click goes on to the window above. */
  function pick(friend) {
    const body = h('div.gf-pick');
    const m = HS.modal({ title: 'Podaruj coś', icon: 'gift', body, wide: true, foot: h('div.shop-buy-foot', h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Anuluj')) });
    let shelf = 'all';
    let query = '';
    let shown = 0;
    const field = h('input.input', { type: 'search', placeholder: 'Szukaj, np. „skrzydła”…', 'aria-label': 'Szukaj rzeczy', autocomplete: 'off' });
    field.oninput = () => ((query = field.value.trim()), draw());
    const tabs = h('div.gf-tabs', { role: 'tablist' });
    const grid = h('div.gf-grid');
    const scroll = h('div.gf-scroll', grid);
    let rest = [];
    let wishes = []; // what the friend wishes for – first of all
    const more = () => {
      const next = rest.slice(shown, shown + 48);
      shown += next.length;
      grid.append(
        ...next.map((e) =>
          h(
            'button.gf-item.slot',
            { type: 'button', 'data-key': e.key, title: ui().nameText(e), onclick: () => (m.close(), open(e.key, { to: friend.mc })) },
            h('span.gf-item-pic', ui().pic(e), wishes.includes(e.key) ? h('i.gf-heart', { title: 'Na liście życzeń' }, icon('heart')) : null),
            h('b.ellipsis', ui().nameText(e)),
            ui().coins(e.giftPrice ?? e.price),
          ),
        ),
      );
    };
    scroll.onscroll = () => shown < rest.length && scroll.scrollTop + scroll.clientHeight > scroll.scrollHeight - 400 && more();
    function draw() {
      const all = (ui().current()?.catalogue ?? []).filter(canGive);
      const kinds = ui().ORDER.filter((k) => all.some((e) => ui().shelfOf(e.kind) === k));
      const words = HS.plain(query);
      rest = all.filter((e) => (words ? HS.plain(`${ui().nameText(e)} ${ui().kindLabel(e)}`).includes(words) : shelf === 'wish' ? wishes.includes(e.key) : shelf === 'all' || ui().shelfOf(e.kind) === shelf));
      shown = 0;
      clear(tabs, [...(wishes.length ? [['wish', 'Lista życzeń', 'heart']] : []), ['all', 'Wszystko', 'store'], ...kinds.map((k) => [k, ui().KINDS[k][1], ui().KINDS[k][2]])].map(([id, label, ic]) => h(`button.wd-tab${shelf === id && !words ? '.on' : ''}`, { type: 'button', role: 'tab', 'aria-selected': String(shelf === id), 'data-tab': id, onclick: () => ((shelf = id), (query = field.value = ''), draw()) }, icon(ic), h('span', label))));
      clear(grid, rest.length ? null : HS.empty('search', 'Nie ma takiej rzeczy', 'Spróbuj innej nazwy albo rodzaju, np. „skrzydła”.'));
      scroll.scrollTop = 0;
      more();
    }
    const start = async () => {
      clear(body, h('div.gf-wait', h('span.spinner')));
      try {
        const [theirs] = await Promise.all([api.hammers.wishesOf(friend.mc).catch(() => null), ui().load(), ui().loadLists()]);
        // (only what the Sklep sells right now, in the order of their list)
        wishes = (theirs?.things ?? []).map((t) => t.key).filter((key) => canGive(ui().entryOf(key)));
        if (wishes.length) shelf = 'wish';
      } catch (err) {
        if (m.box.isConnected) clear(body, HS.empty('store', 'Sklep jest teraz niedostępny', err.message, h('button.btn', { type: 'button', onclick: start }, icon('refresh'), 'Spróbuj ponownie')));
        return;
      }
      if (!m.box.isConnected) return;
      clear(body, h('div.gf-for', HS.head({ name: friend.name }, 34), h('span', h('span', 'Prezent dla'), ' ', HS.raw(h('b', friend.name))), h('span.grow'), field), tabs, scroll);
      draw();
    };
    start();
    return m;
  }

  HS.giftUi = { open, pick, canGive };
})();
