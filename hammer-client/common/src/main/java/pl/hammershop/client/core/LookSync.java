package pl.hammershop.client.core;

import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import pl.hammershop.client.Hammer;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * An item skin picked in the game („Kuźnia stylów” → „Z Szafy”) is the launcher's pick too – one wardrobe, two doors to it
 * (Hammer Launcher 2.0.8):
 *
 * <ul>
 * <li>Game → launcher: config/hammerclient-look.json, { "items": { "sword": { "at": ms, "id": "sword_fire" } } }, "" = none.
 * The launcher takes what is newer than it has – within two seconds while it is open, else before the next start –, tells
 * the shop (other players see it) and writes its own file again.</li>
 * <li>Launcher → game: "itemsAt" in config/hammerclient-launcher.json says up to which pick of this game it knows; a pick
 * made here since then stays, also when the file was written for another reason in that very moment.</li>
 * </ul>
 */
public final class LookSync {
    public static final String FILE = "hammerclient-look.json";

    private record Pick(long at, String id) {
    }

    /** What was picked in this game and the launcher has not said it knows yet, by slot. */
    private static final Map<String, Pick> PICKED = new LinkedHashMap<>();
    /** How a skin was reforged, as last read – so one that is put on again looks so at once, not when the launcher has answered. */
    private static final Map<String, Forge.Mark> MARKS = new LinkedHashMap<>();

    private LookSync() {
    }

    /** A new game (or a test). */
    public static void reset() {
        PICKED.clear();
        MARKS.clear();
    }

    /** How this skin was reforged in the launcher, as far as this game has seen it – null for as it was made. */
    public static Forge.Mark mark(String id) {
        return id == null ? null : MARKS.get(id);
    }

    /** Puts a skin on this kind of item, or takes it off (id null). False when the player may not wear it. */
    public static boolean pick(String slot, String id) {
        Config c = Hammer.config();
        if (c == null || !ItemSkins.SLOTS.contains(slot)) return false;
        if (id != null && (ItemSkins.valid(slot, id) == null || !c.mayUse(Hammer.plus(), slot, id))) return false;
        long before = PICKED.containsKey(slot) ? PICKED.get(slot).at() : 0;
        PICKED.put(slot, new Pick(Math.max(System.currentTimeMillis(), before + 1), id == null ? "" : id));
        put(c, slot, id);
        write(c);
        return true;
    }

    private static void put(Config c, String slot, String id) {
        Map<String, String> skins = new LinkedHashMap<>(c.itemSkins);
        Map<String, Forge.Mark> marks = new LinkedHashMap<>(c.forge);
        skins.remove(slot);
        marks.remove(slot);
        if (id != null && !id.isEmpty()) {
            skins.put(slot, id);
            Forge.Mark mark = MARKS.get(id);
            if (mark != null) marks.put(slot, mark);
        }
        c.itemSkins = skins;
        c.forge = marks;
    }

    /** The launcher's file was read: what it does not know yet of the picks made here is put on again. itemsAt: up to when it knows, by slot. */
    static void read(Config c, JsonObject itemsAt) {
        for (Map.Entry<String, String> worn : c.itemSkins.entrySet()) {
            Forge.Mark mark = c.forge.get(worn.getKey());
            if (mark == null) MARKS.remove(worn.getValue());
            else MARKS.put(worn.getValue(), mark);
        }
        PICKED.entrySet().removeIf(e -> itemsAt != null && itemsAt.get(e.getKey()) instanceof JsonPrimitive p && p.isNumber() && p.getAsLong() >= e.getValue().at());
        for (Map.Entry<String, Pick> e : PICKED.entrySet()) if (!e.getValue().id().equals(c.itemSkins.getOrDefault(e.getKey(), ""))) put(c, e.getKey(), e.getValue().id());
    }

    private static void write(Config c) {
        if (c.directory() == null) return;
        Path file = c.directory().resolve(FILE);
        JsonObject items = new JsonObject();
        try {
            // (picks of an earlier game the launcher has not seen yet – it was closed – stay in the file)
            if (Files.exists(file) && Json.parse(Files.readString(file, StandardCharsets.UTF_8)) instanceof JsonObject was && was.get("items") instanceof JsonObject old) items = old;
        } catch (Exception ignored) {
            // a damaged file: only the picks of now
        }
        for (Map.Entry<String, Pick> e : PICKED.entrySet()) {
            JsonObject one = new JsonObject();
            one.addProperty("at", e.getValue().at());
            one.addProperty("id", e.getValue().id());
            items.add(e.getKey(), one);
        }
        JsonObject all = new JsonObject();
        all.add("items", items);
        try {
            Path part = c.directory().resolve(FILE + ".tmp");
            Files.writeString(part, all.toString(), StandardCharsets.UTF_8);
            try {
                Files.move(part, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (java.io.IOException held) {
                Files.move(part, file, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (Exception e) {
            Log.warn("Nie udało się zapisać wyboru z Kuźni dla launchera", e);
        }
    }
}
