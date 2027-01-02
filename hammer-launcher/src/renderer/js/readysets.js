'use strict';
/* „Gotowe zestawy”: outfits put together by us – things that belong together, worn with one click (Szafa → „Zestawy”). Only what stands on the
 * body is part of one; the skin, the cape, the trail, the items, the title and the way of walking stay as they are. Used by the page
 * (window.HS_SETS) and the tests; test/readysets.test.js says when one names a thing that is not there. */
(() => {
  const SETS = [
    { id: 'hell', name: 'Władca piekieł', wears: { wings: 'demonwings', hat: 'ramhorns', hands: 'demonfists', neck: 'spikedcollar', shirt: 'dragonmail', pants: 'dragonlegs', shoes: 'demonhooves', pet: 'cerberus', aura: 'hellgate' } },
    { id: 'seraph', name: 'Serafin', wears: { wings: 'seraphwings', halo: 'halosun', hands: 'lightgauntlets', shirt: 'royalcoat', pants: 'knightlegs', shoes: 'goldshoes' } },
    { id: 'inventor', name: 'Wynalazca', wears: { wings: 'steamwings', hat: 'aviator', hands: 'steamglove', neck: 'pocketwatch', shirt: 'leather', pants: 'suitpants', shoes: 'boots', pet: 'clockowl', aura: 'gears' } },
    { id: 'pharaoh', name: 'Strażnik piramidy', wears: { wings: 'isiswings', face: 'anubis', hands: 'rabands', neck: 'pharaohcollar', pants: 'shorts', shoes: 'flipflops', pet: 'scarab' } },
    { id: 'storm', name: 'Władca burzy', wears: { back: 'stormhammer', hat: 'viking', hands: 'stormgauntlets', neck: 'wolfpelt', shirt: 'knightarmor', pants: 'knightlegs', shoes: 'knightboots', aura: 'runestones' } },
    { id: 'sakura', name: 'Ogród wiśni', wears: { back: 'parasol', halo: 'halosakura', neck: 'monkbeads', shirt: 'kimono', pants: 'hakama', shoes: 'samuraisandals', pet: 'mushroomling', aura: 'koipond' } },
    { id: 'arcade', name: 'Gracz retro', wears: { back: 'arcade', halo: 'halopixel', face: 'pixelshades', shirt: 'varsity', pants: 'streetcargo', shoes: 'rollerskates', pet: 'mimic' } },
    { id: 'wolf', name: 'Nocny wilk', wears: { hat: 'wolfhood', halo: 'haloblackhole', hands: 'catpaws', shirt: 'puffer', pants: 'joggers', shoes: 'pawslippers', pet: 'astrocat' } },
    { id: 'dragon', name: 'Smoczy wojownik', wears: { hat: 'dragonskull', hands: 'dragonclaws', neck: 'eyeamulet', shirt: 'dragonmail', pants: 'dragonlegs', shoes: 'dragonboots', aura: 'spiritdragon' } },
    { id: 'king', name: 'Król serwera', wears: { hat: 'crown', hands: 'goldbracelets', neck: 'goldchain', shirt: 'royalcoat', pants: 'suitpants', shoes: 'goldshoes', pet: 'griffin' } },
    { id: 'fox', name: 'Cichy lis', wears: { face: 'kitsune', hands: 'ninjabracers', shirt: 'ninjagarb', pants: 'ninjapants', shoes: 'tabi', pet: 'redpanda', aura: 'swordstorm' } },
    { id: 'cosmos', name: 'Kosmonauta', wears: { hat: 'astronaut', back: 'jetpack', shirt: 'spacesuit', pants: 'spacepants', shoes: 'rocketboots', pet: 'robot', aura: 'planets' } },
    { id: 'samurai', name: 'Samuraj', wears: { hat: 'kabuto', face: 'onimask', back: 'katana', shirt: 'samuraiarmor', pants: 'samurailegs', shoes: 'samuraisandals', pet: 'owl', aura: 'lanterns' } },
    { id: 'cyber', name: 'Cyber łowca', wears: { wings: 'mech', hat: 'cyberhood', face: 'cybervisor', hands: 'cybergauntlets', shirt: 'cybersuit', pants: 'cyberpants', shoes: 'cyberboots', pet: 'ufo', aura: 'energyrings' } },
    { id: 'pirate', name: 'Kapitan piratów', wears: { hat: 'pirate', face: 'eyepatch', back: 'anchor', shirt: 'piratecoat', pants: 'piratepants', shoes: 'pirateboots', pet: 'parrot' } },
    { id: 'beach', name: 'Wakacje', wears: { hat: 'strawhat', face: 'sunglasses', neck: 'lei', shirt: 'hawaiian', pants: 'shorts', shoes: 'flipflops', pet: 'duck' } },
  ];
  /** The places one fills; what it does not name there is taken off. */
  const BODY = ['wings', 'halo', 'hat', 'face', 'neck', 'back', 'hands', 'shirt', 'pants', 'shoes', 'pet', 'aura'];
  const api = { SETS, BODY };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else window.HS_SETS = api;
})();
