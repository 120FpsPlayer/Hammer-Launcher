package pl.hammershop.client.core;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * „Kuźnia stylów” – what can be given a style, and which pictures of the game that is. A picture is named as the game
 * names it since 1.13 („item/diamond_sword”, „entity/end_crystal/end_crystal”); names a version does not have are simply
 * not there ({@link pl.hammershop.client.api.Platform.Textures#picture} says null), so new and old ones stand side by side.
 *
 * <p><b>The line.</b> A block's picture never becomes see-through and never changes its shape ({@link Styles208Paint} leaves
 * the alpha alone). Where ores hide – stone, deepslate, the Nether – the picture also stays as light and as dark as it was
 * ({@link Thing#even}), and of an ore only the rock round it is coloured ({@link Paint#rock}): its marks are the game's own,
 * pixel by pixel, and stand out no more than before.
 */
public final class Styles208Things {
    /** What the big picture in the forge shows. SKIN: an item skin of the Szafa, whatever its shape. */
    public enum Stage { ITEM, SHIELD, CRYSTAL, BLOCK, ARMOR, FIRE, SPARKS, FIGURE, SKIN }

    /** How a picture is laid out, for the patterns: an item in the hand (its long axis from the lower left), a block's face, an unfolded model. */
    public enum Layout { ITEM, FACE, MODEL }

    /** One picture of a thing. rock: the picture of the bare rock (an ore: only the pixels it shares with that are painted), or null. */
    public record Paint(String id, Layout layout, String rock) {
    }

    /**
     * One thing with a style of its own.
     * group: the entry in the list on the left it belongs to; blade: the guard and the wooden handle are told apart; even:
     * keeps the light of every pixel (see above); mix: how much of the style is laid over the picture (wool keeps a good part
     * of its own colour, so teams are still told apart; rock stays muted, so an ore's own colours do not jump out of it); glows / sizes: whether these sliders do anything; extra: the lang
     * key of its own slider, or null; shows: what the big picture shows; face: the picture on the tiles.
     */
    public record Thing(String id, String group, Stage stage, List<Paint> paints, boolean blade, boolean even, float mix, boolean glows, boolean sizes, String extra, int extraDefault, String face) {
    }

    private static final Map<String, Thing> THINGS = new LinkedHashMap<>();
    private static final String[] METALS = {"diamond", "netherite", "iron", "golden", "stone", "wooden", "copper"};
    private static final String[] WOODS = {"oak", "spruce", "birch", "jungle", "acacia", "dark_oak", "mangrove", "cherry", "pale_oak", "poplar"};
    private static final String[] DYES = {"white", "light_gray", "gray", "black", "brown", "red", "orange", "yellow", "lime", "green", "cyan", "light_blue", "blue", "purple", "magenta", "pink"};

    private static List<Paint> paints(Layout layout, String prefix, String... names) {
        List<Paint> out = new ArrayList<>();
        for (String n : names) out.add(new Paint(prefix + n, layout, null));
        return out;
    }

    private static List<Paint> each(String[] of, String... patterns) {
        List<Paint> out = new ArrayList<>();
        for (String p : patterns) for (String m : of) out.add(new Paint("item/" + p.replace("*", m), Layout.ITEM, null));
        return out;
    }

    private static List<Paint> ores(String rock, String prefix, String... names) {
        List<Paint> out = new ArrayList<>();
        for (String n : names) out.add(new Paint("block/" + prefix + n, Layout.FACE, "block/" + rock));
        return out;
    }

    @SafeVarargs
    private static List<Paint> all(List<Paint>... lists) {
        List<Paint> out = new ArrayList<>();
        for (List<Paint> l : lists) out.addAll(l);
        return List.copyOf(out);
    }

    private static void thing(String id, String group, Stage stage, List<Paint> paints, boolean blade, boolean even, float mix, boolean glows, boolean sizes, String extra, int extraDefault, String face) {
        THINGS.put(id, new Thing(id, group, stage, paints, blade, even, mix, glows, sizes, extra, extraDefault, face));
    }

    static {
        thing("sword", "sword", Stage.ITEM, all(each(METALS, "*_sword", "*_spear", "*_spear_in_hand"), paints(Layout.ITEM, "item/", "mace")), true, false, 1, true, true, null, 50, "item/diamond_sword");
        thing("tools", "tools", Stage.ITEM, all(each(METALS, "*_pickaxe", "*_axe", "*_shovel", "*_hoe"), paints(Layout.ITEM, "item/", "fishing_rod", "fishing_rod_cast", "shears", "flint_and_steel")),
                false, false, 1, true, true, null, 50, "item/diamond_pickaxe");
        // (before 1.21.5 the shield's picture lay right in entity/)
        thing("shield", "shield", Stage.SHIELD, paints(Layout.MODEL, "entity/", "shield_base_nopattern", "shield_base", "shield/shield_base_nopattern", "shield/shield_base"), false, false, 1, true, true, null, 50, "entity/shield_base_nopattern");
        thing("totem", "totem", Stage.ITEM, paints(Layout.ITEM, "item/", "totem_of_undying"), false, false, 1, true, true, null, 50, "item/totem_of_undying");
        thing("bow", "bow", Stage.ITEM, paints(Layout.ITEM, "item/", "bow", "bow_pulling_0", "bow_pulling_1", "bow_pulling_2", "crossbow_standby", "crossbow_pulling_0", "crossbow_pulling_1", "crossbow_pulling_2",
                "crossbow_arrow", "crossbow_firework", "trident"), false, false, 1, true, true, null, 50, "item/bow");
        thing("armor", "armor", Stage.ARMOR, armor(), false, false, 1, false, false, null, 50, "item/diamond_chestplate");
        thing("crystal", "crystal", Stage.CRYSTAL, all(paints(Layout.MODEL, "entity/end_crystal/", "end_crystal", "end_crystal_beam"), paints(Layout.ITEM, "item/", "end_crystal")), false, false, 1, true, true, "forge.spin", 50, "item/end_crystal");

        thing("obsidian", "blocks", Stage.BLOCK, paints(Layout.FACE, "block/", "obsidian", "crying_obsidian"), false, false, 1, false, false, null, 50, "block/obsidian");
        thing("stone", "blocks", Stage.BLOCK, all(paints(Layout.FACE, "block/", "stone", "cobblestone", "mossy_cobblestone", "smooth_stone", "smooth_stone_slab_side", "stone_bricks", "mossy_stone_bricks",
                "cracked_stone_bricks", "chiseled_stone_bricks", "andesite", "diorite", "granite", "polished_andesite", "polished_diorite", "polished_granite"),
                ores("stone", "", "coal_ore", "iron_ore", "copper_ore", "gold_ore", "redstone_ore", "lapis_ore", "diamond_ore", "emerald_ore")), false, true, 0.62f, false, false, null, 50, "block/stone");
        thing("deepslate", "blocks", Stage.BLOCK, all(paints(Layout.FACE, "block/", "deepslate", "deepslate_top", "cobbled_deepslate", "polished_deepslate", "deepslate_bricks", "cracked_deepslate_bricks",
                "deepslate_tiles", "cracked_deepslate_tiles", "chiseled_deepslate", "tuff"),
                ores("deepslate", "deepslate_", "coal_ore", "iron_ore", "copper_ore", "gold_ore", "redstone_ore", "lapis_ore", "diamond_ore", "emerald_ore")), false, true, 0.62f, false, false, null, 50, "block/deepslate");
        thing("wood", "blocks", Stage.BLOCK, wood(), false, false, 0.9f, false, false, null, 50, "block/oak_planks");
        thing("glass", "blocks", Stage.BLOCK, paints(Layout.FACE, "block/", "glass", "glass_pane_top", "tinted_glass"), false, false, 1, false, false, null, 50, "block/glass");
        thing("wool", "blocks", Stage.BLOCK, wool(), false, false, 0.42f, false, false, null, 50, "block/white_wool");
        thing("nether", "blocks", Stage.BLOCK, all(paints(Layout.FACE, "block/", "netherrack", "nether_bricks", "red_nether_bricks", "blackstone", "blackstone_top", "polished_blackstone", "polished_blackstone_bricks",
                "basalt_side", "basalt_top", "smooth_basalt"), ores("netherrack", "", "nether_gold_ore", "nether_quartz_ore")), false, true, 0.62f, false, false, null, 50, "block/netherrack");
        thing("end", "blocks", Stage.BLOCK, paints(Layout.FACE, "block/", "end_stone", "end_stone_bricks", "purpur_block", "purpur_pillar", "purpur_pillar_top", "purpur_pillar_side"), false, false, 1, false, false, null, 50, "block/end_stone");
        thing("sand", "blocks", Stage.BLOCK, paints(Layout.FACE, "block/", "sand", "sandstone", "sandstone_top", "sandstone_bottom", "cut_sandstone", "chiseled_sandstone"), false, false, 1, false, false, null, 50, "block/sand");

        thing("fire", "fire", Stage.FIRE, paints(Layout.FACE, "block/", "fire_0", "fire_1", "soul_fire_0", "soul_fire_1", "campfire_fire", "soul_campfire_fire"), false, false, 1, false, false, "forge.fire_height", 100, "block/fire_0");
        // particles have no picture of their own to paint: their colour is set as the game starts them (Styles208.speck)
        thing("p_hit", "fire", Stage.SPARKS, List.of(), false, false, 1, false, true, null, 50, "particle/critical_hit");
        thing("p_totem", "fire", Stage.SPARKS, List.of(), false, false, 1, false, true, null, 50, "particle/glitter_7");
        thing("p_boom", "fire", Stage.SPARKS, List.of(), false, false, 1, false, true, null, 50, "particle/explosion_4");

        thing("pearl", "pearl", Stage.ITEM, paints(Layout.ITEM, "item/", "ender_pearl", "ender_eye"), false, false, 1, false, false, null, 50, "item/ender_pearl");
        thing("arrow", "pearl", Stage.ITEM, all(paints(Layout.MODEL, "entity/projectiles/", "arrow", "spectral_arrow", "arrow_spectral"), paints(Layout.ITEM, "item/", "arrow", "spectral_arrow")), false, false, 1, false, false, null, 50, "item/arrow");
        thing("throw", "pearl", Stage.ITEM, all(paints(Layout.ITEM, "item/", "snowball", "egg", "blue_egg", "brown_egg", "wind_charge", "experience_bottle"), paints(Layout.MODEL, "entity/projectiles/", "wind_charge")), false, false, 1, false, false, null, 50, "item/snowball");
    }

    // ───────────── the item skins of the launcher's Szafa ─────────────

    /** The kinds of items with skins ({@link ItemSkins}) an entry of the list dresses, in order. */
    private static final Map<String, List<String>> SLOTS = Map.of("sword", List.of(ItemSkins.SWORD), "tools", List.of(ItemSkins.PICKAXE, ItemSkins.AXE, ItemSkins.ROD), "shield", List.of(ItemSkins.SHIELD),
            "bow", List.of(ItemSkins.BOW, ItemSkins.TRIDENT));

    /**
     * Every item skin is a thing of its own („sword_fire”): what is worn from the Szafa starts as it was drawn there, a
     * style of the forge is laid over that very skin and kept for it alone, and „as it was” is the skin again – not the
     * game's plain sword.
     */
    private static final Map<String, Thing> SKINS = skins();

    private static Map<String, Thing> skins() {
        Map<String, Thing> out = new LinkedHashMap<>();
        for (Map.Entry<String, List<String>> group : SLOTS.entrySet()) {
            for (String slot : group.getValue()) {
                boolean model = slot.equals(ItemSkins.SHIELD) || slot.equals(ItemSkins.TRIDENT);
                for (String id : ItemSkins.ids(slot)) {
                    String own = ItemSkins.NAMESPACE + ":item/" + id;
                    List<Paint> paints = new ArrayList<>(List.of(new Paint(own, model ? Layout.MODEL : Layout.ITEM, null)));
                    if (slot.equals(ItemSkins.BOW)) for (int i = 0; i < 3; i++) paints.add(new Paint(own + "_pulling_" + i, Layout.ITEM, null));
                    if (slot.equals(ItemSkins.ROD)) paints.add(new Paint(own + "_cast", Layout.ITEM, null));
                    out.put(id, new Thing(id, group.getKey(), Stage.SKIN, List.copyOf(paints), slot.equals(ItemSkins.SWORD), false, 1, true, true, null, 50, own));
                }
            }
        }
        return out;
    }

    /** The kinds of items an entry of the list has skins for („tools”: pickaxe, axe and fishing rod) – empty for the others. */
    public static List<String> slots(String group) {
        return SLOTS.getOrDefault(group, List.of());
    }

    /** The kind of item a skin dresses („sword_fire” → „sword”), or null for a thing of the game's own. */
    public static String slotOf(String thing) {
        if (thing == null || !SKINS.containsKey(thing)) return null;
        for (String slot : ItemSkins.SLOTS) if (ItemSkins.valid(slot, thing) != null) return slot;
        return null;
    }

    /** The thing of the game's own this is: itself, or what a skin lies over („pickaxe_ice” → „tools”). */
    public static String plain(String thing) {
        Thing t = SKINS.get(thing);
        return t == null ? thing : t.group();
    }

    private static List<Paint> armor() {
        List<Paint> out = new ArrayList<>();
        // (leather is left alone: the game dyes its grey picture in the colour somebody chose)
        for (String m : new String[] {"diamond", "netherite", "iron", "gold", "chainmail", "copper", "turtle", "turtle_scute"}) {
            for (String p : new String[] {"models/armor/" + m + "_layer_1", "models/armor/" + m + "_layer_2", "entity/equipment/humanoid/" + m, "entity/equipment/humanoid_leggings/" + m, "entity/equipment/humanoid_baby/" + m}) {
                out.add(new Paint(p, Layout.MODEL, null));
            }
        }
        for (String m : new String[] {"diamond", "netherite", "iron", "golden", "chainmail", "copper", "turtle"}) {
            for (String p : new String[] {"helmet", "chestplate", "leggings", "boots"}) out.add(new Paint("item/" + m + "_" + p, Layout.ITEM, null));
        }
        out.add(new Paint("entity/elytra", Layout.MODEL, null));
        out.add(new Paint("entity/equipment/wings/elytra", Layout.MODEL, null));
        out.add(new Paint("item/elytra", Layout.ITEM, null));
        return List.copyOf(out);
    }

    private static List<Paint> wood() {
        List<Paint> out = new ArrayList<>();
        for (String w : WOODS) {
            for (String p : new String[] {w + "_planks", w + "_log", w + "_log_top", "stripped_" + w + "_log", "stripped_" + w + "_log_top"}) out.add(new Paint("block/" + p, Layout.FACE, null));
        }
        for (String w : new String[] {"crimson", "warped"}) {
            for (String p : new String[] {w + "_planks", w + "_stem", w + "_stem_top", "stripped_" + w + "_stem", "stripped_" + w + "_stem_top"}) out.add(new Paint("block/" + p, Layout.FACE, null));
        }
        for (String p : new String[] {"bamboo_planks", "bookshelf"}) out.add(new Paint("block/" + p, Layout.FACE, null));
        return List.copyOf(out);
    }

    private static List<Paint> wool() {
        List<Paint> out = new ArrayList<>();
        for (String d : DYES) out.add(new Paint("block/" + d + "_wool", Layout.FACE, null));
        return List.copyOf(out);
    }

    private Styles208Things() {
    }

    public static Thing thing(String id) {
        return id == null ? null : THINGS.containsKey(id) ? THINGS.get(id) : SKINS.get(id);
    }

    /** Everything a style can be laid over: the game's things, then the item skins. */
    public static List<Thing> things() {
        return EVERY;
    }

    private static final List<Thing> EVERY = every(THINGS.values(), SKINS.values());

    private static List<Thing> every(Collection<Thing> a, Collection<Thing> b) {
        List<Thing> out = new ArrayList<>(a);
        out.addAll(b);
        return List.copyOf(out);
    }

    /** The game's own things of one entry of the list, in order. */
    public static List<Thing> of(String group) {
        List<Thing> out = new ArrayList<>();
        for (Thing t : THINGS.values()) if (t.group().equals(group)) out.add(t);
        return out;
    }

    /** The entries of the list on the left that hold things, in order. */
    public static Set<String> groups() {
        Set<String> out = new LinkedHashSet<>();
        for (Thing t : THINGS.values()) out.add(t.group());
        return out;
    }

    // Codes for a friend count things by number: the order above may change, these numbers never do (new things go to the end).
    private static final List<String> NUMBERS = List.of("sword", "tools", "shield", "totem", "bow", "armor", "crystal", "obsidian", "stone", "deepslate", "wood", "glass", "wool", "nether", "end", "sand",
            "fire", "p_hit", "p_totem", "p_boom", "pearl", "arrow", "throw");

    /** (a style laid over a skin goes to a friend as a style of that kind of item: whoever gets it need not have the skin) */
    static int index(String slot) {
        return NUMBERS.indexOf(plain(slot));
    }

    static String at(int number) {
        return number >= 0 && number < NUMBERS.size() ? NUMBERS.get(number) : null;
    }
}
