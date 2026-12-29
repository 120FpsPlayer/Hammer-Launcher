'use strict';
/* „Kod-prezent” – the window after a gift code worked (main: codeitems.js cleanGift, services.js giftTaken; the
   website: hammershop-bot/src/web/giftcodes.js). One code from a giveaway, a contest or the team gives młotki 🔨,
   Hammer+ and looks at once; this shows what came: „+500 młotków”, „Hammer+ na 30 dni”, every thing with its picture,
   and what is still to come (a part the website could not give now is given when the same code is entered again).
   „Prezent dla Ciebie!” (presents) is the same window for what the team gave everybody without a code.
   HS.codeGift.show(gift, { picture, onWardrobe, inShop }) – the Szafa's „Mam kod” and the Sklep's own „Mam kod”
   (views/shopplus.js – Hammer+ and młotki only) use it (api.codes.redeem answers { …, gift }). */

(() => {
  const { h, icon, fmt } = HS;

  /** The picture of a Sklep thing by its kind and id (the shop's tiles draw the same files). */
  function thingPic(t) {
    const ui = HS.shopUi;
    const entry = ui?.entryOf?.(t.key) ?? null;
    if (t.kind === 'cape') return HS.capeDesign.isMaker(t.id) ? HS.capeDesign.makerPic(t.id, 48) : HS.capeView(`assets/capes/${t.id}.png`, 52, { frames: entry?.moving === false ? 1 : 0, fps: 10 }); // (0: as many frames as the picture has)
    if (t.kind === 'emote') return h('div.shop-emote', icon(ui?.EMOTES?.[t.id]?.[1] ?? 'smile'));
    if (t.kind === 'sky') return h('img.shop-sky', { src: `assets/skies/${t.id.replace(/^sky_/, '')}.png`, alt: '', draggable: 'false' });
    if (ui?.ITEM_KINDS?.includes(t.kind)) return ui.itemSkinPic({ id: t.id });
    if (ui?.KINDS_OF_STYLE?.includes(t.kind)) return t.kind === 'title' ? ui.titlePic(t.id, t.name) : ui.stylePic(t.kind, t.id);
    if (['wings', 'halo', 'hat', 'pet', 'trail', ...(HS.shopUi.WORN_KINDS ?? [])].includes(t.kind)) return h(`div.shop-cos.${t.kind}`, h('img', { src: `assets/cosmetics/${t.id}-${(HS.shopUi.BACK_PICS ?? ['wings']).includes(t.kind) ? 'back' : 'front'}.png`, alt: '', draggable: 'false' }));
    return h('div.cg-none', icon('gem'));
  }
  /** „Skrzydła”, „Peleryna z obrazka”… – the kind of a thing in a few words. */
  function thingKind(t) {
    if (t.kind === 'item') return 'Przedmiot na kod';
    return HS.shopUi?.kindLabel?.({ kind: t.kind, id: t.id }) ?? 'Wygląd';
  }
  const coinsText = (n) => `${fmt.num(n)} ${fmt.plural(n, 'młotek', 'młotki', 'młotków')}`;
  const plusText = (days) => (days === 0 ? 'Hammer+ na zawsze' : `Hammer+ na ${fmt.count(days, 'dzień', 'dni', 'dni')}`);

  /** One line of the list: a picture, what it is, a few words under it, and a tag on the right. */
  const row = (cls, pic, title, sub, tag) => h(`div.cg-row${cls}`, h('div.cg-pic', pic), h('div.cg-text', h('b', title), sub ? h('small', sub) : null), tag ?? null);

  /**
   * Shows what a gift code gave. gift: codeitems.js cleanGift, with `plus.active` from services.js. picture(thing) may
   * draw a thing itself (the Szafa draws items on a code with their own pictures); onWardrobe opens the wardrobe.
   */
  function show(gift, { picture = null, onWardrobe = null, inShop = false, present = false, onClose = null } = {}) {
    if (!gift) return null;
    const from = present ? gift.from ?? null : null; // a friend bought it (views/gifting.js) – else it is from the team
    const rows = [];
    if (gift.hammers) {
      const left = Number.isInteger(gift.hammers.balance) ? `Masz teraz ${coinsText(gift.hammers.balance)} – wydasz je w Sklepie.` : 'Są już w Twoim portfelu – wydasz je w Sklepie.';
      rows.push(row('.coins', HS.shopUi?.coin ? HS.shopUi.coin('.xl') : icon('coins'), `+${coinsText(gift.hammers.amount)}`, left, h('span.cg-tag.gold', icon('check'), 'w portfelu')));
    }
    if (gift.plus) {
      const p = gift.plus;
      const sub = p.had
        ? 'Masz już Hammer+ na zawsze – nic się nie zmieniło.'
        : !p.active
          ? (present ? 'Włączy się samo za kilka minut – nic nie wpisujesz.' : 'Włączy się na koncie, na którym wpisałeś(-aś) kod – wybierz je w prawym górnym rogu.')
          : p.until
            ? present ? `Działa do ${fmt.date(p.until * 1000)}. Jeśli Hammer+ już działał, te dni doszły na jego koniec.` : `Działa do ${fmt.date(p.until * 1000)}. Jeśli Hammer+ już działał, dni z kodu doszły na jego koniec.`
            : 'Działa na zawsze – bez odnawiania.';
      rows.push(row('.plus', icon('crown'), plusText(p.days), sub, h(`span.cg-tag${p.had ? '' : '.gold'}`, icon(p.had ? 'info' : p.active ? 'check' : 'clock'), p.had ? 'już masz' : p.active ? 'włączony' : present ? 'w drodze' : 'czeka')));
    }
    for (const t of gift.things) {
      const pic = (picture && picture(t)) || thingPic(t);
      const sub = [thingKind(t), t.had ? 'już to miałeś(-aś) – nic się nie dubluje' : 'czeka w Twojej Szafie, działa bez Hammer+'].join(' · ');
      rows.push(row(t.had ? '.had' : '', pic, t.n ? `${t.name} #${t.n}` : t.name, sub, h(`span.cg-tag${t.had ? '' : '.ok'}`, icon(t.had ? 'info' : 'check'), t.had ? 'już masz' : 'Twoje')));
    }
    for (const f of gift.failed) {
      rows.push(row('.bad', icon('warning'), f.name, `${f.reason ? `${f.reason} ` : ''}Wpisz ten sam kod jeszcze raz za chwilę – dokończymy, a to, co już masz, nie doliczy się drugi raz.`, h('span.cg-tag.bad', icon('clock'), 'czeka')));
    }
    const wardrobe = onWardrobe && gift.things.some((t) => !t.had)
      ? h('button.btn.primary', { type: 'button', onclick: () => (m.close(), onWardrobe(gift.things.find((t) => !t.had))) }, icon('shirt'), 'Do Szafy')
      : null;
    // (typed in the Sklep itself – inShop: the młotki are on the page already, no „Do Sklepu”)
    const shop = gift.hammers && HS.go && !inShop ? h('button.btn', { type: 'button', onclick: () => (m.close(), HS.go('shop')) }, icon('store'), 'Do Sklepu') : null;
    const m = HS.modal({
      title: present ? (from ? 'Masz prezent!' : 'Prezent dla Ciebie!') : gift.already ? 'Ten kod już wpisałeś(-aś)' : 'Kod-prezent odebrany!',
      icon: 'gift',
      wide: true,
      onClose,
      body: h(
        `div.cg${present ? '.present' : ''}`,
        h(
          'div.cg-head',
          h('span.cg-glow', { 'aria-hidden': 'true' }),
          from ? h('div.cg-friend', HS.head({ name: from.name }, 64), h('span.cg-friend-gift', icon('gift'))) : h('div.cg-box', icon('gift')),
          from
            ? h('div.cg-title', h('b.cg-name', h('span', 'Prezent od'), ' ', HS.raw(h('span', from.name))), gift.text ? HS.raw(h('span.cg-words', gift.text)) : h('span.cg-from', 'Coś ze Sklepu – specjalnie dla Ciebie!'))
            : h('div.cg-title', h('b.cg-name', gift.name), present ? h('span.cg-from', gift.text ? `„${gift.text}”` : 'od zespołu Hammer Launcher') : h('span.cg-code', gift.code)),
        ),
        h('div.cg-list', rows),
        h('p.hint.cg-hint', from
          ? 'To Twoje na zawsze, także bez Hammer+. Załóż to w Szafie – albo odwdzięcz się: Znajomi → ikona prezentu przy nicku.'
          : present
          ? 'Nic nie musisz wpisywać – wszystko jest już na Twoim koncie Minecraft. Rzeczy założysz w Szafie, a młotki wydasz w Sklepie.'
          : gift.already
          ? 'Ten kod został już użyty na tym koncie – tu widzisz, co z niego masz. Każde konto może wpisać kod tylko raz.'
          : 'Wszystko jest już na Twoim koncie Minecraft. Rzeczy założysz w Szafie, a młotki wydasz w Sklepie.'),
      ),
      foot: [h('button.btn.ghost', { type: 'button', onclick: () => m.close() }, 'Super!'), shop, wardrobe],
    });
    return m;
  }

  /** A toast for a field that has no room for the window: „Kod-prezent: +500 młotków, Hammer+ na 30 dni, 2 rzeczy”. */
  function summary(gift) {
    const bits = [
      gift.hammers ? `+${coinsText(gift.hammers.amount)}` : null,
      gift.plus && !gift.plus.had ? plusText(gift.plus.days) : null,
      gift.things.length ? fmt.count(gift.things.length, 'rzecz', 'rzeczy', 'rzeczy') : null,
    ].filter(Boolean);
    return `Kod-prezent: ${bits.join(', ') || gift.name}`;
  }

  /**
   * „Prezent dla Ciebie!”: what the team gave without a code (services.js 'gifts:new') – one window after another, each
   * once. It waits while another window is open or the launcher is hidden: a present never lies on top of something
   * the player is doing. (window: false – the team wanted only the note on the screen, main.js giftNotify.)
   */
  const waiting = [];
  const shown = new Set();
  let open = false;
  function presents(list) {
    for (const g of Array.isArray(list) ? list : []) if (g?.id && g.window !== false && !shown.has(g.id) && !waiting.some((w) => w.id === g.id)) waiting.push(g);
    nextPresent();
  }
  function nextPresent() {
    if (open || !waiting.length) return;
    if (document.hidden || document.getElementById('modal-root')?.lastElementChild || document.querySelector('.tour')) return void setTimeout(nextPresent, 1500);
    const gift = waiting.shift();
    shown.add(gift.id);
    open = true;
    show(gift, { present: true, onWardrobe: () => HS.go('skin'), onClose: () => ((open = false), setTimeout(nextPresent, 250)) });
    Promise.resolve(HS.api.codes.presentSeen?.(gift.id)).catch(() => null);
    HS.sound?.play?.('success');
    HS.bus.emit('codes'); // an open Szafa or Sklep draws the new things
  }

  HS.codeGift = { show, summary, presents };
})();
