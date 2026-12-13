# The stage of TikTok #15. Run as: execute positioned <x> <y> <z> run function film15:stage
# y = the level of the floor planks; the performer stands at ~ ~1 ~ and faces east (+x), the back truss is in the west.
kill @e[type=!minecraft:player,distance=..64]
fill ~-8 ~ ~-8 ~8 ~12 ~8 air
fill ~-4 ~-1 ~-5 ~3 ~-1 ~5 stripped_dark_oak_log
fill ~-4 ~ ~-5 ~3 ~ ~5 spruce_planks
fill ~3 ~ ~-5 ~3 ~ ~5 stripped_dark_oak_log[axis=z]
fill ~4 ~ ~-1 ~4 ~ ~1 spruce_stairs[facing=west]
fill ~-4 ~1 ~-5 ~-4 ~5 ~-5 dark_oak_fence
fill ~-4 ~1 ~5 ~-4 ~5 ~5 dark_oak_fence
fill ~-4 ~6 ~-5 ~-4 ~6 ~5 stripped_dark_oak_log[axis=z]
setblock ~-4 ~5 ~-3 lantern[hanging=true]
setblock ~-4 ~5 ~0 lantern[hanging=true]
setblock ~-4 ~5 ~3 lantern[hanging=true]
setblock ~-3 ~6 ~-4 yellow_wall_banner[facing=east]
setblock ~-3 ~6 ~-2 red_wall_banner[facing=east]
setblock ~-3 ~6 ~0 yellow_wall_banner[facing=east]
setblock ~-3 ~6 ~2 red_wall_banner[facing=east]
setblock ~-3 ~6 ~4 yellow_wall_banner[facing=east]
fill ~-3 ~1 ~-4 ~-3 ~2 ~-4 note_block
setblock ~-3 ~3 ~-4 jukebox
fill ~-3 ~1 ~4 ~-3 ~2 ~4 note_block
setblock ~-3 ~3 ~4 jukebox
setblock ~3 ~1 ~-5 ochre_froglight
setblock ~3 ~1 ~5 ochre_froglight
setblock ~-1 ~1 ~-4 lantern
setblock ~-1 ~1 ~4 lantern
setblock ~2 ~1 ~-3 lantern
setblock ~2 ~1 ~3 lantern
