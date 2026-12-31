package pl.hammershop.client.core;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import pl.hammershop.client.Hammer;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Item skins („Skórki przedmiotów”): a sword, a pickaxe, a bow, a shield, an axe, a trident and a fishing rod with a look of their own. A cosmetic like a cape –
 * picked in the launcher, worn with Hammer+ or when the player owns that one (the launcher's "unlocked"), and seen by
 * the player and by other Hammer Client players. Only what is drawn changes: the item in the hand stays the very item
 * the server knows, with its enchantment glint and the bow's pull; nothing is sent to the Minecraft server.
 *
 * <p>A skin belongs to a slot – the kind of item it dresses, whatever the material (a wooden and a netherite sword
 * both). The slots and the skins of each come from assets/hammerclient/itemskins.json, written by
 * tools/gen_itemskins.py together with the textures and models; a skin's id is also the name of its model
 * ("hammerclient:&lt;id&gt;"). A new kind of item is a new slot there and one line in the platform's "which slot is
 * this item" – nothing else here.
 */
public final class ItemSkins {
    public static final String SWORD = "sword";
    public static final String PICKAXE = "pickaxe";
    public static final String BOW = "bow";
    public static final String SHIELD = "shield";
    public static final String AXE = "axe";
    public static final String TRIDENT = "trident";
    /** A fishing rod (Hammer Client 3.0.6) – with a second picture for when its line is out; the seasons have none. */
    public static final String ROD = "rod";
    /** The namespace of the skins' models and textures. */
    public static final String NAMESPACE = "hammerclient";

    private static final String FILE = "/assets/hammerclient/itemskins.json";
    /** The skins the seasons gave → their season („season” in the file); they stand in the slots' lists like the others. */
    private static final Map<String, Integer> SEASONS = new LinkedHashMap<>();
    private static final Map<String, List<String>> SKINS = load();
    /** The slots, in the file's order (sword, pickaxe, bow, shield, axe, trident, rod). */
    public static final List<String> SLOTS = List.copyOf(SKINS.keySet());

    /** What the shop said other players hold, account id → slot → skin. Filled by {@link Capes} with every answer. */
    private static final Map<String, Map<String, String>> OTHERS = new ConcurrentHashMap<>();

    private ItemSkins() {
    }

    private static Map<String, List<String>> load() {
        Map<String, List<String>> out = new LinkedHashMap<>();
        try (InputStream in = ItemSkins.class.getResourceAsStream(FILE)) {
            if (in != null) {
                JsonObject root = pl.hammershop.client.core.Json.parse(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject();
                if (root.get("season") instanceof JsonObject from) for (Map.Entry<String, JsonElement> e : from.entrySet()) SEASONS.put(e.getKey(), e.getValue().getAsInt());
                for (Map.Entry<String, JsonElement> slot : root.entrySet()) {
                    if (!(slot.getValue() instanceof JsonArray list)) continue;
                    List<String> ids = new java.util.ArrayList<>();
                    for (JsonElement e : list) ids.add(e.getAsString());
                    out.put(slot.getKey(), List.copyOf(ids));
                }
            }
        } catch (Exception e) {
            Log.warn("Nie udało się wczytać skórek przedmiotów", e);
            out.clear();
        }
        return Collections.unmodifiableMap(out);
    }

    /** The skins of a slot, in the launcher's order (empty for a slot nobody knows). */
    public static List<String> ids(String slot) {
        return SKINS.getOrDefault(slot, List.of());
    }

    /** Every skin of every slot – up to Minecraft 1.21.3 their models are asked for by name. */
    public static List<String> all() {
        List<String> out = new java.util.ArrayList<>();
        for (List<String> ids : SKINS.values()) out.addAll(ids);
        return out;
    }

    /** The season a skin comes from (nobody can buy it – only shown to who has it), 0 = none. */
    public static int season(String id) {
        return id == null ? 0 : SEASONS.getOrDefault(id, 0);
    }

    /** The id when it is a skin of this slot, else null. */
    public static String valid(String slot, String id) {
        return id != null && ids(slot).contains(id) ? id : null;
    }

    /** {"sword": "sword_fire", "bow": "bow_ice", …} → slot → skin; anything unknown is left out. Never null. */
    public static Map<String, String> parse(JsonElement e) {
        if (!(e instanceof JsonObject o)) return Map.of();
        Map<String, String> out = new LinkedHashMap<>();
        for (String slot : SLOTS) {
            JsonElement v = o.get(slot);
            String id = v != null && v.isJsonPrimitive() && v.getAsJsonPrimitive().isString() ? valid(slot, v.getAsString()) : null;
            if (id != null) out.put(slot, id);
        }
        return out.isEmpty() ? Map.of() : Collections.unmodifiableMap(out);
    }

    /**
     * The skin a player's item of this slot is drawn with, or null for the game's own look. Called for every drawn
     * item in a hand – it never waits. Yourself: what the launcher picked ({@link #own}). Others: what the shop said –
     * unless „Skórki przedmiotów innych graczy” is off, then their items are drawn as the game draws them.
     */
    public static String of(String uuid, boolean self, String slot) {
        Config c = Hammer.config();
        if (c == null || slot == null) return null;
        if (self) return own(c, slot, Hammer.plus());
        if (!c.otherItemSkins || uuid == null || !Capes.asked(c, uuid)) return null;
        Map<String, String> look = OTHERS.get(uuid);
        return look == null ? null : look.get(slot);
    }

    /** Your own skin of a slot: one a running Hammer+ covers ("plusSet"), or one the launcher says is yours ("unlocked"). */
    static String own(Config c, String slot, boolean plus) {
        String id = valid(slot, c.itemSkins.get(slot));
        return id != null && c.mayUse(plus, slot, id) ? id : null;
    }

    /** What is known about another player right now (empty for nothing) – for the tests. */
    static Map<String, String> others(String uuid) {
        return OTHERS.getOrDefault(uuid, Map.of());
    }

    /** One player's part of the shop's answer ("looks"[account]); null or nothing known in it → no skins. */
    static void accept(String uuid, JsonElement look) {
        Map<String, String> skins = parse(look);
        if (skins.isEmpty()) OTHERS.remove(uuid);
        else OTHERS.put(uuid, skins);
    }
}
