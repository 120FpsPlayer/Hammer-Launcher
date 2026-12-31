'use strict';
/* What came with this launcher („Nowe” on its tile, first in its place – Szafa and Sklep): the website's own list (hammershop-bot/src/web/shop.js
 * NEW_IN_212, NEW_KINDS_IN_212), kept equal by test/cosmetics.test.js. The next version starts a new list. */
(() => {
  const KEYS = new Set([
    'elytra/elytra_dragon', 'elytra/elytra_angel', 'elytra/elytra_hussar', 'elytra/elytra_butterfly', 'elytra/elytra_galaxy', 'elytra/elytra_fire', 'elytra/elytra_ice', 'elytra/elytra_neon',
    'elytra/elytra_mech', 'elytra/elytra_sakura', 'boat/boat_drakkar', 'boat/boat_duck', 'boat/boat_flamingo', 'boat/boat_shark', 'boat/boat_gondola', 'boat/boat_pirate', 'boat/boat_rocket',
    'boat/boat_icedragon', 'horse/horse_knight', 'horse/horse_dragon', 'horse/horse_pegasus', 'horse/horse_royal', 'horse/horse_neon', 'horse/horse_travel', 'horse/horse_winter',
    'horse/horse_sakura', 'emote/trumpet', 'emote/drums', 'emote/teamwave', 'emote/teamdance', 'emote/teamband', 'emote/teamcamp', 'rod/rod_hammer', 'rod/rod_fire', 'rod/rod_ice',
    'rod/rod_neon', 'rod/rod_emerald', 'rod/rod_cosmic', 'rod/rod_vampire', 'rod/rod_sakura', 'rod/rod_dragon', 'rod/rod_bone',
  ]);
  const HS = (window.HS ??= {});
  HS.fresh = {
    KEYS,
    is: (key) => KEYS.has(key),
    /** The new ones first, everything else in its order. */
    first: (list, keyOf = (t) => t.key) => [...list.filter((t) => KEYS.has(keyOf(t))), ...list.filter((t) => !KEYS.has(keyOf(t)))],
  };
})();
