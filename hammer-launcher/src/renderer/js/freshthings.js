'use strict';
/* What came with this launcher („Nowe” on its tile, first in its place – Szafa and Sklep): the website's own list (hammershop-bot/src/web/shop.js
 * NEW_IN_211, NEW_KINDS_IN_211), kept equal by test/cosmetics.test.js. The next version starts a new list. */
(() => {
  const KEYS = new Set([
    'cape/dragonfire', 'cape/jadedragon', 'cape/ronin', 'cape/blackhole', 'cape/wolfmoon', 'cape/nightexpress', 'cape/clockwork', 'cape/koipond', 'cape/skyisland', 'cape/stainedglass',
    'cape/crystalcave', 'cape/spellbook', 'wings/blackwings', 'halo/halodragon', 'halo/haloclock', 'hat/dragonskull', 'hat/ravencrown', 'hat/crystalcrown', 'hat/jester', 'hat/cyberhood',
    'hat/octohat', 'hat/volcano', 'hat/pharaoh', 'pet/redpanda', 'pet/griffin', 'pet/golem', 'pet/octopus', 'pet/gloomling', 'pet/bluephoenix', 'shirt/ninjagarb', 'shirt/dragonmail',
    'shirt/royalcoat', 'shirt/streetjacket', 'pants/ninjapants', 'pants/dragonlegs', 'pants/streetcargo', 'shoes/tabi', 'shoes/dragonboots', 'shoes/highkicks', 'hands/ninjabracers',
    'hands/dragonclaws', 'neck/eyeamulet', 'neck/snake', 'face/kitsune', 'face/skullmask', 'face/ledmask', 'back/twinblades', 'back/soulscythe', 'back/dragonegg', 'back/aquarium',
    'aura/spiritdragon', 'aura/swordstorm', 'aura/lotus', 'emote/backflip', 'emote/breakdance', 'emote/hero', 'emote/meditate', 'emote/dj', 'emote/rich', 'emote/trophy', 'emote/boom',
    'emote/magic', 'sword/sword_vampire', 'sword/sword_sakura', 'sword/sword_dragon', 'sword/sword_bone', 'pickaxe/pickaxe_vampire', 'pickaxe/pickaxe_sakura', 'pickaxe/pickaxe_dragon',
    'pickaxe/pickaxe_bone', 'bow/bow_vampire', 'bow/bow_sakura', 'bow/bow_dragon', 'bow/bow_bone', 'shield/shield_vampire', 'shield/shield_sakura', 'shield/shield_dragon', 'shield/shield_bone',
    'axe/axe_vampire', 'axe/axe_sakura', 'axe/axe_dragon', 'axe/axe_bone', 'trident/trident_vampire', 'trident/trident_sakura', 'trident/trident_dragon', 'trident/trident_bone', 'walk/walk_ninja',
    'walk/walk_king', 'walk/walk_zombie', 'walk/walk_cool', 'walk/walk_robot', 'walk/walk_tiptoe', 'walk/walk_skip', 'walk/walk_soldier', 'walk/walk_penguin', 'walk/walk_plane',
    'pose/pose_crossed', 'pose/pose_relax', 'pose/pose_back', 'pose/pose_think', 'pose/pose_guard', 'pose/pose_beat', 'pose/pose_salute', 'pose/pose_shy', 'spray/spray_samurai',
    'spray/spray_dragonring', 'spray/spray_shark', 'spray/spray_fireskull', 'spray/spray_astronaut', 'spray/spray_robot', 'spray/spray_stormwolf', 'spray/spray_can', 'spray/spray_dagger',
    'spray/spray_tntcube', 'spray/spray_mushking', 'spray/spray_catmask', 'spray/spray_diamondhand', 'spray/spray_wow', 'spray/spray_koi',
  ]);
  const HS = (window.HS ??= {});
  HS.fresh = {
    KEYS,
    is: (key) => KEYS.has(key),
    /** The new ones first, everything else in its order. */
    first: (list, keyOf = (t) => t.key) => [...list.filter((t) => KEYS.has(keyOf(t))), ...list.filter((t) => !KEYS.has(keyOf(t)))],
  };
})();
