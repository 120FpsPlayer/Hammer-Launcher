package pl.hammershop.client.core;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import pl.hammershop.client.Hammer;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * The looks of Hammer Client 3.0.3 that are no model on the player: the title over the nickname („Tytuł nad nickiem” –
 * {@link #TITLE}), what shows where the player joins a server („Wejście z efektem” – {@link #ENTRANCE}), how they walk
 * („Chód” – {@link #WALK}) and how they stand („Poza” – {@link #POSE}, both {@link Moves}), one of each, picked in the
 * launcher; and the graffiti ({@link #SPRAY}), picked in the game. Worn like every cosmetic: with a running
 * Hammer+ that covers it or when the player owns it ({@link Config#mayUse}), and seen by the players with Hammer Client.
 *
 * <p>The ids come from assets/hammerclient/styles.json – the website's own lists (hammershop-bot/src/web/codes.js, its
 * tests compare them). A title is either sold or earned by playing; an earned one is in the launcher's "unlocked" once the
 * account has it, so nothing here treats the two differently.
 */
public final class Styles {
    public static final String TITLE = "title";
    public static final String ENTRANCE = "entrance";
    public static final String SPRAY = "spray";
    public static final String WALK = "walk";
    public static final String POSE = "pose";
    /** The worn ones: a slot of the look, an id each. */
    public static final List<String> WORN = List.of(TITLE, ENTRANCE, WALK, POSE);

    private static final JsonObject FILE = load();
    /** Every title, the sold ones first, then the ones to earn, „CEO” and „Hammer+”; the ones to earn alone; „CEO” – one account's only. */
    public static final List<String> TITLES = lists(TITLE, "sold", "earned", "owner", "plus");
    public static final List<String> EARNED_TITLES = lists(TITLE, "earned");
    public static final List<String> OWNER_TITLES = lists(TITLE, "owner");
    /** „Hammer+” (the owner, 28 December): the one title nobody buys or earns – it goes with a running Hammer+ and leaves with it. */
    public static final List<String> PLUS_TITLES = lists(TITLE, "plus");
    public static final List<String> ENTRANCES = lists(ENTRANCE);
    /** Every way of walking and every pose ({@link Moves} moves them). */
    public static final List<String> WALKS = lists(WALK);
    public static final List<String> POSES = lists(POSE);
    /** Every graffiti, the free ones first; the free ones alone. */
    public static final List<String> SPRAYS = lists(SPRAY, "free", "sold");
    public static final List<String> FREE_SPRAYS = lists(SPRAY, "free");
    /**
     * What the seasons gave („Sezon”): slot → id → the season's number, also of the emotes ("emote"). Known like the others
     * ({@link #ids}, {@link #valid}) but in none of the lists above: nobody can buy them, so they are only shown to who has them.
     */
    private static final Map<String, Map<String, Integer>> SEASONS = seasons();
    /** The tricks of a pet, in the order of the wheel (all free). */
    public static final List<String> TRICKS = lists("trick");

    /** What the website said other players wear, account id → slot → id. Filled by {@link Capes} with every answer. */
    private static final Map<String, Map<String, String>> OTHERS = new ConcurrentHashMap<>();

    private Styles() {
    }

    private static JsonObject load() {
        try (InputStream in = Styles.class.getResourceAsStream("/assets/hammerclient/styles.json")) {
            if (in != null) return Json.parse(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject();
        } catch (Exception e) {
            Log.warn("Nie udało się wczytać tytułów i graffiti", e);
        }
        return new JsonObject();
    }

    /** The ids of a list of the file – one array, or the named arrays of an object one after another. */
    private static List<String> lists(String name, String... parts) {
        List<String> out = new ArrayList<>();
        JsonElement e = FILE.get(name);
        List<JsonElement> arrays = new ArrayList<>();
        if (parts.length == 0) arrays.add(e);
        else if (e instanceof JsonObject o) for (String part : parts) arrays.add(o.get(part));
        for (JsonElement a : arrays) if (a instanceof JsonArray list) for (JsonElement id : list) out.add(id.getAsString());
        return List.copyOf(out);
    }

    /** „season” of the file – { id: number } of all kinds together, told apart by how their ids begin (an emote's has no slot in it). */
    private static Map<String, Map<String, Integer>> seasons() {
        Map<String, Map<String, Integer>> out = new LinkedHashMap<>();
        if (FILE.get("season") instanceof JsonObject from) {
            for (Map.Entry<String, JsonElement> e : from.entrySet()) {
                String slot = "emote";
                for (String s : List.of(TITLE, ENTRANCE, SPRAY)) if (e.getKey().startsWith(s + "_")) slot = s;
                out.computeIfAbsent(slot, k -> new LinkedHashMap<>()).put(e.getKey(), e.getValue().getAsInt());
            }
        }
        out.replaceAll((slot, ids) -> Collections.unmodifiableMap(ids));
        return Collections.unmodifiableMap(out);
    }

    /** The seasons' things of a slot ({@link #TITLE}, {@link #ENTRANCE}, {@link #SPRAY}, "emote") → their season; empty for a slot without any. */
    public static Map<String, Integer> ofSeasons(String slot) {
        return SEASONS.getOrDefault(slot, Map.of());
    }

    /** The season a thing of this slot comes from, 0 = none. */
    public static int season(String slot, String id) {
        return id == null ? 0 : ofSeasons(slot).getOrDefault(id, 0);
    }

    /** Every id of a slot ({@link #WORN}, {@link #SPRAY}), the seasons' own last; empty for anything else. */
    public static List<String> ids(String slot) {
        List<String> sold = switch (slot == null ? "" : slot) {
            case TITLE -> TITLES;
            case ENTRANCE -> ENTRANCES;
            case WALK -> WALKS;
            case POSE -> POSES;
            case SPRAY -> SPRAYS;
            default -> List.of();
        };
        if (sold.isEmpty() || ofSeasons(slot).isEmpty()) return sold;
        List<String> all = new ArrayList<>(sold);
        all.addAll(ofSeasons(slot).keySet());
        return all;
    }

    /** The id when it is one of this slot, else null. */
    public static String valid(String slot, String id) {
        return id != null && ids(slot).contains(id) ? id : null;
    }

    /** {"title": "title_builder", "entrance": …} → slot → id; anything unknown (a newer client's) is left out. Never null. */
    public static Map<String, String> parse(JsonElement e) {
        if (!(e instanceof JsonObject o)) return Map.of();
        Map<String, String> out = new LinkedHashMap<>();
        for (String slot : WORN) {
            JsonElement v = o.get(slot);
            String id = v != null && v.isJsonPrimitive() && v.getAsJsonPrimitive().isString() ? valid(slot, v.getAsString()) : null;
            if (id != null) out.put(slot, id);
        }
        return out.isEmpty() ? Map.of() : Collections.unmodifiableMap(out);
    }

    /** Your own one of a slot: picked in the launcher and yours to use now (Hammer+'s set or owned), else null. */
    public static String own(String slot) {
        Config c = Hammer.config();
        return c == null ? null : own(c, slot, Hammer.plus());
    }

    static String own(Config c, String slot, boolean plus) {
        String id = valid(slot, c.styles.get(slot));
        return id != null && c.mayUse(plus, slot, id) ? id : null;
    }

    /** May the player use this graffiti now: a free one, one of Hammer+'s set while it runs, or an owned one. */
    public static boolean maySpray(Config c, String id, boolean plus) {
        return valid(SPRAY, id) != null && (FREE_SPRAYS.contains(id) || c != null && c.mayUse(plus, SPRAY, id));
    }

    /** What another player wears in a slot, as far as the website said – null for nothing or nobody asked yet. Never waits. */
    public static String other(String uuid, String slot) {
        Config c = Hammer.config();
        if (c == null || uuid == null || !Capes.asked(c, uuid)) return null;
        Map<String, String> look = OTHERS.get(uuid);
        return look == null ? null : look.get(slot);
    }

    /** What is known about another player right now (empty for nothing) – for the tests. */
    static Map<String, String> others(String uuid) {
        return OTHERS.getOrDefault(uuid, Map.of());
    }

    /** One player's part of the website's answer ("looks"[account]); null or nothing known in it → nothing worn. */
    static void accept(String uuid, JsonElement look) {
        Map<String, String> worn = parse(look);
        if (worn.isEmpty()) OTHERS.remove(uuid);
        else OTHERS.put(uuid, worn);
    }
}
