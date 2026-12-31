'use strict';

/**
 * „Taniej z Twojej listy życzeń”: the website says with every answer of the Sklep what on the player's list costs less today than usual
 * (hammers.js `wishes.cheaper`). Told once per thing and price – a deal that comes back next month is news again – and never while the player is
 * looking at the Sklep anyway (main.js decides where it is shown).
 *
 * createWishWatch({ file, emit, on, now }) → { heard(state) } – `wish:cheaper` { title, body, key, more }
 */

const fs = require('node:fs');
const path = require('node:path');

const FORGET_MS = 14 * 86_400_000;

/** The words: „Smocze skrzydła: 490 zamiast 700 młotków”, and how many more. */
function words(things, t = (x) => x) {
  const [first] = things;
  const more = things.length - 1;
  const line = `${t(first.name)}: ${first.price} ${t('zamiast')} ${first.was} ${t('młotków')}`;
  return { title: t('Taniej z Twojej listy życzeń'), body: more > 0 ? `${line} · ${t('i jeszcze')} ${more}` : line };
}

function createWishWatch({ file, emit = () => {}, on = () => true, now = () => Date.now() }) {
  let told = null; // { '<account>|<key>|<price>': when }
  const load = () => {
    if (told) return told;
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      told = Object.fromEntries(Object.entries(raw && typeof raw === 'object' ? raw : {}).filter(([k, v]) => typeof k === 'string' && k.length < 200 && Number.isFinite(v)).slice(0, 2000));
    } catch {
      told = {};
    }
    return told;
  };
  /** The Sklep's state just came: is there something to tell? Never throws. */
  function heard(state) {
    try {
      const cheaper = state?.wishes?.cheaper ?? [];
      const me = state?.account?.id;
      if (!me || !cheaper.length || !on()) return null;
      const t = load();
      const fresh = cheaper.filter((c) => !(now() - (t[`${me}|${c.key}|${c.price}`] ?? -Infinity) < FORGET_MS));
      if (!fresh.length) return null;
      for (const c of fresh) t[`${me}|${c.key}|${c.price}`] = now();
      for (const [k, at] of Object.entries(t)) if (now() - at > FORGET_MS) delete t[k];
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(t));
      const note = { things: fresh, key: fresh[0].key };
      emit('wish:cheaper', note);
      return note;
    } catch {
      return null; // the Sklep itself works anyway
    }
  }
  return { heard };
}

module.exports = { createWishWatch, words, FORGET_MS };
