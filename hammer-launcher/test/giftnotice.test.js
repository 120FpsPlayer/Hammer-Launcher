'use strict';

// „Masz prezent!” (src/main/giftnotice.js): what the note about a present says, when there is one, and that it comes once.
const test = require('node:test');
const assert = require('node:assert/strict');
const { plan, giftNote, contents } = require('../src/main/giftnotice');
const { tr } = require('../src/main/i18n');

const CROWN = { key: 'hat/crown', kind: 'hat', id: 'crown', name: 'Czapka: Korona', had: false };
const WINGS = { key: 'wings/galaxy', kind: 'wings', id: 'galaxy', name: 'Skrzydła: Galaktyczne', had: false };
const gift = (over = {}) => ({ id: 'aa11bb22cc', name: 'Prezent', text: '', hammers: null, plus: null, things: [CROWN], notify: { title: '', text: '' }, ...over });
const en = (text) => tr(text, 'en');

test('the owner\'s own title and words are shown as they are – what was left empty the launcher says itself', () => {
  assert.deepEqual(giftNote([gift({ notify: { title: 'Wesołych świąt!', text: 'Kliknij i odbierz.' } })]), { title: 'Wesołych świąt!', body: 'Kliknij i odbierz.', page: null });
  assert.deepEqual(giftNote([gift({ notify: { title: 'Kliknij, żeby zobaczyć.', text: '' } })], { t: en }).title, 'Kliknij, żeby zobaczyć.', 'the owner\'s words are never translated');
  assert.deepEqual(giftNote([gift()]), { title: 'Masz prezent!', body: 'Czeka na Ciebie: Czapka: Korona. Kliknij, żeby zobaczyć.', page: null });
  const full = gift({ hammers: { amount: 12500 }, plus: { days: 7, had: false }, things: [CROWN, WINGS] });
  assert.equal(giftNote([full]).body.replace(/\u00a0/g, ' '), 'Czeka na Ciebie: +12 500 młotków, Hammer+ na 7 dni i jeszcze 2. Kliknij, żeby zobaczyć.');
  assert.equal(giftNote([gift({ things: [{ ...CROWN, had: true }] })]).body, 'Kliknij, żeby zobaczyć, co dostałeś(-aś).');
});

test('in words: how many młotki, how long Hammer+, only what the player did not have', () => {
  const of = (amount) => contents(gift({ things: [], hammers: { amount } }))[0];
  assert.deepEqual([1, 2, 5, 12, 22, 100].map(of), ['+1 młotek', '+2 młotki', '+5 młotków', '+12 młotków', '+22 młotki', '+100 młotków']);
  assert.deepEqual([1, 30, 0].map((days) => contents(gift({ things: [], plus: { days, had: false } }))[0]), ['Hammer+ na 1 dzień', 'Hammer+ na 30 dni', 'Hammer+ na zawsze']);
  assert.deepEqual(contents(gift({ plus: { days: 0, had: true }, things: [{ ...CROWN, had: true }, WINGS] })), ['Skrzydła: Galaktyczne']);
});

test('in English nothing Polish is left', () => {
  const all = giftNote([gift({ hammers: { amount: 500 }, plus: { days: 7, had: false }, things: [CROWN, WINGS] })], { t: en });
  assert.deepEqual(all, { title: 'You have a gift!', body: 'Waiting for you: +500 hammers, Hammer+ for 7 days and 2 more. Click to see it.', page: null });
  assert.equal(giftNote([gift(), gift({ id: 'bb11bb22cc', things: [WINGS] })], { t: en }).title, 'You have new gifts!');
  assert.equal(giftNote([gift({ things: [], hammers: { amount: 1 } })], { t: en }).body, 'Waiting for you: +1 hammer. Click to see it.');
  assert.equal(giftNote([gift({ things: [] })], { t: en }).body, 'Click to see what you got.');
});

test('told once; not while the player looks at the launcher; not when the player does not want notes', () => {
  assert.deepEqual(plan([gift({ notify: undefined })]), { noted: [], seen: [], note: null }, 'the box was not ticked');
  assert.deepEqual(plan([gift({ noted: true })]), { noted: [], seen: [], note: null });
  assert.deepEqual(plan(null).noted, []);
  const away = plan([gift()]);
  assert.deepEqual([away.noted, away.seen, away.note.title], [['aa11bb22cc'], [], 'Masz prezent!']);
  assert.deepEqual(plan([gift()], { focused: true }), { noted: ['aa11bb22cc'], seen: [], note: null }, 'the window „Prezent dla Ciebie!” says it');
  assert.deepEqual(plan([gift()], { on: false }), { noted: ['aa11bb22cc'], seen: [], note: null });
  // the note alone: also in front of the player, and a click leads to where the thing lies
  const only = plan([gift({ window: false })], { focused: true });
  assert.deepEqual([only.noted, only.seen, only.note.page], [['aa11bb22cc'], ['aa11bb22cc'], 'skin']);
  assert.equal(plan([gift({ window: false, things: [], hammers: { amount: 5 } })]).note.page, 'shop');
});

test('several at once make one note: the newest speaks, everything is counted', () => {
  const two = giftNote([gift({ hammers: { amount: 50 } }), gift({ id: 'bb11bb22cc', things: [WINGS], notify: { title: '', text: '' } })]);
  assert.deepEqual([two.title, two.body], ['Masz nowe prezenty!', 'Czeka na Ciebie: +50 młotków, Czapka: Korona i jeszcze 1. Kliknij, żeby zobaczyć.']);
  assert.equal(giftNote([gift({ notify: { title: 'Pierwszy', text: 'a' } }), gift({ id: 'bb11bb22cc', notify: { title: 'Drugi', text: 'b' } })]).title, 'Drugi');
});

test('from a friend: the note says who and what, in the launcher\'s language, with the friend\'s own words', () => {
  const from = { mc: 'a'.repeat(32), name: 'Steve' };
  const one = gift({ from, text: 'Wszystkiego najlepszego!', notify: { title: 'Prezent od Steve', text: 'Czapka: Korona' } });
  assert.deepEqual(giftNote([one]), { title: 'Prezent od Steve', body: 'Czapka: Korona – „Wszystkiego najlepszego!”', page: null });
  assert.deepEqual(giftNote([{ ...one, text: '' }], { t: en }), { title: 'A present from Steve', body: 'Hat: Crown. Click to see it.', page: null });
  assert.equal(giftNote([one, { ...one, id: 'bb11bb22cc' }]).title, 'Masz nowe prezenty!', 'two at once: one note for both');
});
