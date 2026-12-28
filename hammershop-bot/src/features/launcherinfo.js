'use strict';

/**
 * Hammer Launcher on Discord: the card of the #launcher channel (/build posts it under the banner) and of /launcher.
 * The download and Hammer+ buttons lead to the launcher's pages of the website (the start page and the Hammer+ page –
 * src/web/pages.js); the admin panel's news and new versions are posted into the same channel
 * (src/features/website.js → announce).
 */

const { env } = require('../env');
const db = require('../lib/db');
const { COLORS, e, ce } = require('../lib/theme');
const { container, text, divider, header, linkBtn, row } = require('../lib/v2');
const { truncate, ts } = require('../lib/utils');

/**
 * A page of the launcher's part of the website – the start page (the download), or one by its id ('hammer-plus',
 * 'polecaj' …): under /launcher on the shop's site, the site itself on the launcher's own (src/web/pages.js).
 */
const page = (id = 'start') => (env.web.publicUrl ? `${env.web.publicUrl}${require('../web/pages').pathOf(id)}` : null);
const channel = (guild, key, fallback) => (db.channelId(guild.id, key) ? `<#${db.channelId(guild.id, key)}>` : fallback);

/** The newest published installer – null when the website is off or nothing is published yet. */
function currentRelease() {
  if (!env.web.enabled) return null;
  return require('../web/releases').publicInfo(env.web.publicUrl);
}

/**
 * The card. live: also say which version is out right now and what is new in it (for /launcher – the channel's card
 * stays the same between versions, the versions themselves are announced under it).
 */
function card(guild, { live = false } = {}) {
  const E = (name) => e(guild, name);
  const c = container(COLORS.brand);
  header(c, `# ${E('rocket')} Hammer Launcher\nNasz własny, autorski launcher Minecrafta – za darmo. Wszystko w jednym miejscu:`, guild.iconURL?.({ size: 256 }) ?? null);
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      `> ${E('sparkles')} **Nowy wygląd** – sceny 3D z Twoją postacią i Twoim skinem na każdej stronie, a wszystko pod ośmioma ikonami\n` +
        `> ${E('folder')} **Instancje** – różne wersje gry, światy, serwery i skórki bez szukania po folderach; import światów i modów z Lunar Client, Dawn, Modrinth, CurseForge i innych, skrót na pulpicie\n` +
        `> ${E('flame')} **FPS boost jednym kliknięciem** – pamięć, Java i mody wydajnościowe dobrane pod Twój komputer, Kontrola modów, Test FPS i Tryb laptopa na baterii\n` +
        `> ${E('box')} **Ponad tysiąc modów** z Modrinth – zależności instalują się same\n` +
        `> ${E('sparkles')} **Hammer Client w grze** – ponad 120 darmowych modułów: Klimaty, efekty, własne niebo, tryb foto, emotki i edytor HUD\n` +
        `> ${E('group')} **Znajomi** – widać, kto gra, dołączasz jednym kliknięciem, a swój świat otwierasz znajomym bez serwera\n` +
        `> ${E('home')} **Mój serwer** – własny serwer Minecraft za darmo, na Twoim komputerze: pluginy, mody i adres z nazwą serwera dla znajomych\n` +
        `> ${E('camera')} **Galeria** – zrzuty ekranu z gry, edytor i Galeria graczy na stronie\n` +
        `> ${E('trophy')} **Sezon** – co miesiąc 30 poziomów za samo granie, a na nich młotki i rzeczy tylko z tego sezonu\n` +
        `> ${E('mlotek')} **Sklep** – ubrania, zwierzaki i reszta wyglądu postaci za młotki, po jednej rzeczy i na zawsze\n` +
        `> ${E('refresh')} **Aktualizuje się sam** – o nowej wersji powie Ci sam launcher, a listę zmian publikujemy na ${channel(guild, 'updates', channel(guild, 'launcher', 'tym serwerze'))}`,
    ),
  );
  const release = live ? currentRelease() : null;
  if (release) {
    c.addSeparatorComponents(divider());
    c.addTextDisplayComponents(text(`${E('download')} **Aktualna wersja: ${release.version}** (beta) · ${ts(Date.parse(release.date), 'D')}${release.notes ? `\n${truncate(release.notes, 600)}` : ''}`));
  }
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      `${E('star')} **Hammer+** – nosisz wszystkie peleryny, ubrania, dodatki i emotki ze Sklepu, masz złotą ścieżkę w Sezonie i 10 młotków dziennie. Sam wygląd i wygoda, żadnej przewagi w grze. Kupisz go w launcherze: **Sklep → „Hammer+ i młotki”** – także jako subskrypcję co miesiąc.\n` +
        `${E('gift')} **Zaproś znajomego** – +1 dzień Hammer+ za każdego, kto z Twojego linku pobierze launcher i się w nim zaloguje – a gdy masz już Hammer+ **na zawsze**, zamiast dnia dostajesz **+20 młotków** za każdego. Link bierzesz na stronie launchera po zalogowaniu przez Discorda.\n` +
        `-# Potrzebujesz oryginalnego Minecrafta: Java Edition (konto Microsoft). Coś nie działa? Napisz na ${channel(guild, 'tickets', 'kanale z ticketami')}.`,
    ),
  );
  if (page()) c.addActionRowComponents(row(linkBtn(page(), release || !live ? 'Pobierz launcher' : 'Strona launchera', ce(guild, 'download')), linkBtn(page('hammer-plus'), 'Hammer+', ce(guild, 'star'))));
  else if (live) c.addTextDisplayComponents(text('-# Strona launchera nie jest jeszcze uruchomiona – link do pobrania pojawi się tutaj.'));
  return c;
}

module.exports = { card, currentRelease, page };
