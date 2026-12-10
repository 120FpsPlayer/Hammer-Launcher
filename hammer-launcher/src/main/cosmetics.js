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
const SLOTS = ['wings', 'halo', 'hat', 'pet', 'trail'];
/** The settings key of each slot (settings.js). */
const KEYS = { wings: 'cosmeticWings', halo: 'cosmeticHalo', hat: 'cosmeticHat', pet: 'cosmeticPet', trail: 'cosmeticTrail' };

/**
 * Where a flat picture goes on the skin preview: { x, y, w, h (skin pixels), under } – null when it is not usable. The
 * figure is x 0–16; a pet stands or floats beside it (left of it from the front, right of it from behind), so x reaches -12…26.
 */
function place(p) {
  const ok = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
  if (!p || !ok(p.x, -12, 26) || !ok(p.y, -12, 34) || !ok(p.w, 0.5, 24) || !ok(p.h, 0.5, 34) || p.x + p.w > 30) return null;
  return { x: p.x, y: p.y, w: p.w, h: p.h, under: p.under === true };
}

/** [{ id, slot, name, front, back }] from cosmetics.json – an empty list when the file is missing or broken. */
function loadCosmetics(file = FILE) {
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
    if (typeof id !== 'string' || !/^[a-z0-9_-]{1,32}$/.test(id) || seen.has(id) || !SLOTS.includes(entry.slot)) continue;
    seen.add(id);
    out.push({ id, slot: entry.slot, name: typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim().slice(0, 40) : id, front: place(entry.front), back: place(entry.back) });
  }
  return out;
}

/** The ids of one slot ('wings' | 'hat' | 'pet' | 'trail'), as a Set. */
const idsOf = (slot, list = loadCosmetics()) => new Set(list.filter((c) => c.slot === slot).map((c) => c.id));

/**
 * What a player wears, cleaned: { wings, halo, hat, pet, trail } – ids, '' = none; unknown ids count as none. `halo: true` (what
 * launchers before 1.0.3 kept – there was one halo then) is the golden one, 'halo'.
 */
function cleanLook(look, list = loadCosmetics()) {
  const known = (slot, id) => typeof id === 'string' && list.some((c) => c.slot === slot && c.id === id);
  const pick = (slot) => (known(slot, look?.[slot]) ? look[slot] : '');
  const halo = look?.halo === true ? 'halo' : look?.halo;
  return { wings: pick('wings'), halo: known('halo', halo) ? halo : '', hat: pick('hat'), pet: pick('pet'), trail: pick('trail') };
}

/** Is anything worn? */
const wearsAny = (look) => Boolean(look && (look.wings || look.halo || look.hat || look.pet || look.trail));

module.exports = { loadCosmetics, idsOf, cleanLook, wearsAny, SLOTS, KEYS, FILE };
