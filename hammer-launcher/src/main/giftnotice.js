'use strict';

/**
 * „Masz prezent!”: the note in the corner of the screen when the team gave this account something (codeitems.js presents) and
 * wants it told at once – while the launcher sits in the background or a game runs (main.js giftNotify, overlaynote.js). The
 * title and the words are the owner's own (the website's /admin → „Przedmioty” → „Wyślij też powiadomienie na ekran”) and are
 * shown as they are; what was left empty the launcher says itself, in its own language.
 *
 * Pure functions – no Electron.
 */

const plural = (n, one, few, many) => (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many);
const NAMED = 2; // things named in the note, the rest counted

/** The presents of a list that still have to be told with a note. */
const toTell = (list) => (Array.isArray(list) ? list : []).filter((g) => g?.id && g.notify && !g.noted);

/** What a present holds, in words: ['+500 młotków', 'Hammer+ na 7 dni', 'Skrzydła: Galaktyczne'] – without what the player had. */
function contents(gift, t = (text) => text) {
  const out = [];
  if (gift.hammers?.amount) out.push(t(`+${gift.hammers.amount.toLocaleString('pl-PL')} ${plural(gift.hammers.amount, 'młotek', 'młotki', 'młotków')}`));
  if (gift.plus && !gift.plus.had) out.push(t(gift.plus.days ? `Hammer+ na ${gift.plus.days} ${gift.plus.days === 1 ? 'dzień' : 'dni'}` : 'Hammer+ na zawsze'));
  for (const thing of gift.things ?? []) if (!thing.had) out.push(t(thing.name));
  return out;
}

/**
 * The note about these presents (the oldest first; one note for all of them – the newest speaks) → { title, body, page }.
 * page: where a click leads when the launcher shows no window about it ('skin' – a new look, 'shop' – młotki or Hammer+).
 */
function giftNote(list, { t = (text) => text } = {}) {
  const due = toTell(list);
  if (!due.length) return null;
  const last = due.at(-1);
  const what = due.flatMap((g) => contents(g, t));
  const more = what.length - NAMED;
  const own = what.length
    ? `${t('Czeka na Ciebie:')} ${what.slice(0, NAMED).join(', ')}${more > 0 ? ` ${t(`i jeszcze ${more}`)}` : ''}. ${t('Kliknij, żeby zobaczyć.')}`
    : t('Kliknij, żeby zobaczyć, co dostałeś(-aś).');
  const silent = due.every((g) => g.window === false);
  // from a friend: „Prezent od Steve” – the thing and their words; said by the launcher itself, in its own language
  if (last.from && due.length === 1) {
    return { title: `${t('Prezent od')} ${last.from.name}`, body: last.text ? `${what.join(', ')} – „${last.text}”` : `${what.join(', ')}. ${t('Kliknij, żeby zobaczyć.')}`, page: null };
  }
  return {
    title: (!last.from && last.notify.title) || t(due.length > 1 ? 'Masz nowe prezenty!' : 'Masz prezent!'),
    body: (!last.from && last.notify.text) || own,
    page: silent ? (due.some((g) => (g.things ?? []).some((x) => !x.had)) ? 'skin' : 'shop') : null,
  };
}

/**
 * What to do about a list of presents that just came: { noted: [id] (told now – no second note), seen: [id] (the note was all
 * there is to them), note | null }. on: the player wants these notes; focused: the player is looking at the launcher – its own
 * window „Prezent dla Ciebie!” says it then, unless the team wanted only the note.
 */
function plan(list, { on = true, focused = false, t } = {}) {
  const due = toTell(list);
  const silent = due.filter((g) => g.window === false);
  return { noted: due.map((g) => g.id), seen: silent.map((g) => g.id), note: on && !(focused && !silent.length) ? giftNote(due, { t }) : null };
}

module.exports = { plan, giftNote, toTell, contents };
