'use strict';

/**
 * Dodatki na postać (Hammer+) – wings, a halo, hats, a pet (a small voxel friend that follows the player in the game) and
 * a trail (particles behind a walking player, Hammer Client 2.7)
 * Hammer Client draws on and next to the player model. The list and the flat pictures for the tiles and the skin
 * preview ship with the launcher (src/renderer/assets/cosmetics: cosmetics.json = [{ id, slot, name, nameEn, front,
 * back }] and <id>-front.png / <id>-back.png, drawn by hammer-client/tools/gen_cosmetics.py together with the mod's
 * own models). A player wears at most one per slot: wings, a halo, a hat, a pet, a trail. The launcher only stores what
 * was picked; the mod draws it and the shop tells other players' games.
 */

const fs = require('node:fs');
const path = require('node:path');

const FILE = path.join(__dirname, '..', 'renderer', 'assets', 'cosmetics', 'cosmetics.json');
/**
 * Skórki przedmiotów (Hammer Client 3.0.1): the look of the sword, the pickaxe and the bow in the hand – worn like a
 * cosmetic, one per slot. The list and the 16×16 pictures (src/renderer/assets/itemskins: itemskins.json = { slots,
 * items: [{ id, slot, name, full, … }] } and <id>.png) are drawn by hammer-client/tools/gen_itemskins.py with the mod's own.
 */
const ITEM_FILE = path.join(__dirname, '..', 'renderer', 'assets', 'itemskins', 'itemskins.json');
const ITEM_SKIN_SLOTS = ['sword', 'pickaxe', 'bow'];
/**
 * The wardrobe (22 December, the owner: „dodaj nawet spodnie, koszulki… żeby naprawdę było co wybierać”): clothes drawn
 * over the skin – a shirt or hoodie (body + arms), trousers (legs), shoes – a thing on the face, a thing on the back
 * and an aura round the player. One per slot, in cosmetics.json like the hats; drawn by Hammer Client from 3.0.3.
 */
const { WARDROBE_SLOTS } = require('./plusset');
const SLOTS = ['wings', 'halo', 'hat', 'pet', 'trail', ...WARDROBE_SLOTS, ...ITEM_SKIN_SLOTS];
/** The settings key of each slot (settings.js). */
const KEYS = {
  wings: 'cosmeticWings', halo: 'cosmeticHalo', hat: 'cosmeticHat', pet: 'cosmeticPet', trail: 'cosmeticTrail', sword: 'cosmeticSword', pickaxe: 'cosmeticPickaxe', bow: 'cosmeticBow',
  shirt: 'cosmeticShirt', pants: 'cosmeticPants', shoes: 'cosmeticShoes', hands: 'cosmeticHands', neck: 'cosmeticNeck', face: 'cosmeticFace', back: 'cosmeticBack', aura: 'cosmeticAura',
};

/**
 * Where a flat picture goes on the skin preview: { x, y, w, h (skin pixels), under, skin } – null when it is not usable. The
 * figure is x 0–16; a pet stands or floats beside it (left of it from the front, right of it from behind), so x reaches -12…26;
 * an aura goes round the whole figure (up to 30 wide, from over the head down to the feet). skin: clothes – drawn right on the skin, under the cape's edge,
 * the hat and everything else worn.
 */
function place(p) {
  const ok = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
  if (!p || !ok(p.x, -12, 26) || !ok(p.y, -12, 34) || !ok(p.w, 0.5, 30) || !ok(p.h, 0.5, 42) || p.x + p.w > 30 || p.y + p.h > 34) return null;
  return { x: p.x, y: p.y, w: p.w, h: p.h, under: p.under === true, ...(p.skin === true && { skin: true }) };
}

/**
 * [{ id, slot, name, front, back }] from cosmetics.json, then the item skins [{ id, slot, name, full, frames, frameMs,
 * front: null, back: null }] from itemskins.json – what a missing or broken file would give is left out.
 */
function loadCosmetics(file = FILE, itemFile = file === FILE ? ITEM_FILE : null) {
  return [...loadFigure(file), ...loadItemSkins(itemFile)];
}

function loadFigure(file) {
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const entry of raw) {
    const id = entry?.id;
    if (typeof id !== 'string' || !/^[a-z0-9_-]{1,32}$/.test(id) || seen.has(id) || !SLOTS.includes(entry.slot) || ITEM_SKIN_SLOTS.includes(entry.slot)) continue;
    seen.add(id);
    out.push({ id, slot: entry.slot, name: typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim().slice(0, 40) : id, front: place(entry.front), back: place(entry.back) });
  }
  return out;
}

/**
 * The item skins of itemskins.json – no pictures on the figure (front / back null); full: „Ognisty miecz”; frames /
 * frameMs: a moving one's picture is a strip of frames (1 = still).
 */
function loadItemSkins(file) {
  let raw;
  try {
    raw = file ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  } catch {
    return [];
  }
  if (!Array.isArray(raw?.items)) return [];
  const seen = new Set();
  const out = [];
  for (const entry of raw.items) {
    const id = entry?.id;
    if (typeof id !== 'string' || !/^[a-z0-9_-]{1,32}$/.test(id) || seen.has(id) || !ITEM_SKIN_SLOTS.includes(entry.slot)) continue;
    seen.add(id);
    const name = typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim().slice(0, 40) : id;
    // a moving one is a strip of frames side by side, each shown frameMs
    const frames = Number.isInteger(entry.frames) && entry.frames > 1 && entry.frames <= 16 ? entry.frames : 1;
    const frameMs = Number.isInteger(entry.frameMs) && entry.frameMs >= 50 && entry.frameMs <= 2000 ? entry.frameMs : 200;
    out.push({ id, slot: entry.slot, name, full: typeof entry.full === 'string' && entry.full.trim() ? entry.full.trim().slice(0, 60) : name, frames, frameMs, front: null, back: null });
  }
  return out;
}

/** The ids of one slot ('wings' | 'hat' | 'pet' | 'trail' | 'shirt' | 'pants' | … | 'sword' | 'pickaxe' | 'bow'), as a Set. */
const idsOf = (slot, list = loadCosmetics()) => new Set(list.filter((c) => c.slot === slot).map((c) => c.id));

/**
 * What a player wears, cleaned: { wings, halo, hat, pet, trail, shirt, pants, shoes, hands, neck, face, back, aura, sword, pickaxe, bow } – ids, '' = none; unknown ids count as none. `halo: true` (what
 * launchers before 1.0.3 kept – there was one halo then) is the golden one, 'halo'.
 */
function cleanLook(look, list = loadCosmetics()) {
  const known = (slot, id) => typeof id === 'string' && list.some((c) => c.slot === slot && c.id === id);
  const pick = (slot) => (known(slot, look?.[slot]) ? look[slot] : '');
  const halo = look?.halo === true ? 'halo' : look?.halo;
  return { wings: pick('wings'), halo: known('halo', halo) ? halo : '', hat: pick('hat'), pet: pick('pet'), trail: pick('trail'), ...Object.fromEntries(WARDROBE_SLOTS.map((slot) => [slot, pick(slot)])), sword: pick('sword'), pickaxe: pick('pickaxe'), bow: pick('bow') };
}

/** Is anything worn? */
const wearsAny = (look) => Boolean(look && (look.wings || look.halo || look.hat || look.pet || look.trail || WARDROBE_SLOTS.some((s) => look[s]) || ITEM_SKIN_SLOTS.some((s) => look[s])));

module.exports = { loadCosmetics, idsOf, cleanLook, wearsAny, SLOTS, ITEM_SKIN_SLOTS, WARDROBE_SLOTS, KEYS, FILE, ITEM_FILE };
