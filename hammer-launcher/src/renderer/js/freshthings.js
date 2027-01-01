'use strict';
/* What came with this launcher („Nowe” on its tile, first in its place – Szafa and Sklep): the website's own list (hammershop-bot/src/web/shop.js
 * NEW_IN_301), kept equal by test/cosmetics.test.js. The next version starts a new list. */
(() => {
  const KEYS = new Set([
    'wings/demonwings', 'wings/seraphwings', 'wings/isiswings', 'wings/steamwings', 'halo/halosun', 'halo/haloblackhole', 'halo/halosakura', 'halo/halopixel', 'hat/aviator',
    'hat/wolfhood', 'hat/spartan', 'hat/ramhorns', 'pet/cerberus', 'pet/clockowl', 'pet/scarab', 'pet/astrocat', 'pet/mimic', 'pet/mushroomling', 'shoes/rollerskates',
    'shoes/pawslippers', 'shoes/demonhooves', 'hands/demonfists', 'hands/steamglove', 'hands/rabands', 'hands/catpaws', 'hands/stormgauntlets', 'hands/lightgauntlets',
    'neck/spikedcollar', 'neck/pharaohcollar', 'neck/wolfpelt', 'neck/pocketwatch', 'neck/monkbeads', 'face/anubis', 'face/pixelshades', 'face/plaguemask', 'back/stormhammer',
    'back/parasol', 'back/steamengine', 'back/arcade', 'aura/hellgate', 'aura/gears', 'aura/koipond', 'aura/runestones', 'elytra/elytra_demon', 'elytra/elytra_isis',
    'elytra/elytra_canvas', 'elytra/elytra_glass', 'boat/boat_bathtub', 'boat/boat_steamer', 'horse/horse_hell', 'horse/horse_steam',
  ]);
  const HS = (window.HS ??= {});
  HS.fresh = {
    KEYS,
    is: (key) => KEYS.has(key),
    /** The new ones first, everything else in its order. */
    first: (list, keyOf = (t) => t.key) => [...list.filter((t) => KEYS.has(keyOf(t))), ...list.filter((t) => !KEYS.has(keyOf(t)))],
  };
})();
