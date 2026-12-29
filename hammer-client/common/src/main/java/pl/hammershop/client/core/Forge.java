package pl.hammershop.client.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import pl.hammershop.client.Hammer;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * „Przekuwanie”: the same thing, only one's own – a colour, a glow, specks round it and (item skins only) a few letters
 * engraved on it. One's own comes from the launcher's file ("forge": {"&lt;slot&gt;": {"color", "glow", "specks", "text"}},
 * read again with the look while the game runs), another player's from the website with their look ("forge" with the
 * short keys c, g, s, t, p, n, k). A pet has a name instead of letters ({@link PetNames}). Only what is worn is listed, by its slot: the cosmetics' slots, "cape" and the item skins'.
 * Everything here is a picture on the screen; the Minecraft server never hears of it.
 */
public final class Forge {
    public static final String CAPE = "cape";
    /** The kinds of specks, in the launcher's order. */
    public static final List<String> SPECKS = List.of("sparks", "snow", "hearts", "stars", "bubbles", "leaves", "notes", "embers");
    public static final int MAX_TEXT = 12, MAX_NAME = 16;

    /** Where the engraving stands: −100 … 100 along the item and across it (0, 0 = the usual place, see {@link ItemMesh}), 70 … 130 % of its size. */
    public record Place(int along, int across, int size) {
    }

    /**
     * What one thing was reforged into: colours as 0xRRGGBB or -1 for none, a kind of {@link #SPECKS} or null, letters or null;
     * at: where the letters stand, null for the usual place; name: the words over a pet or null, tint: their colour, -1 = white.
     */
    public record Mark(int color, int glow, String specks, String text, Place at, String name, int tint) {
        public Mark(int color, int glow, String specks, String text) {
            this(color, glow, specks, text, null);
        }

        public Mark(int color, int glow, String specks, String text, Place at) {
            this(color, glow, specks, text, at, null, -1);
        }

        public boolean colored() {
            return color >= 0;
        }

        public boolean glows() {
            return glow >= 0;
        }

        boolean plain() {
            return color < 0 && glow < 0 && specks == null && text == null && name == null;
        }
    }

    /** Another player's reforged things, account → slot → mark. Filled by {@link Capes} with every answer. */
    private static final Map<String, Map<String, Mark>> OTHERS = new ConcurrentHashMap<>();
    static final List<String> SLOTS = slots();

    private Forge() {
    }

    private static List<String> slots() {
        List<String> out = new java.util.ArrayList<>(List.of(CAPE, Cosmetics.WINGS, Cosmetics.HALO, Cosmetics.HAT, Cosmetics.PET, Cosmetics.TRAIL));
        out.addAll(Cosmetics.WORN_SLOTS);
        out.addAll(List.of(ItemSkins.SWORD, ItemSkins.PICKAXE, ItemSkins.AXE, ItemSkins.BOW, ItemSkins.SHIELD, ItemSkins.TRIDENT));
        return List.copyOf(out);
    }

    /**
     * How the thing in this slot of a player was reforged, or null for as it was made. Called for everything drawn – it
     * never waits. Others' ones follow the switches for others' cosmetics, capes and item skins: those are not drawn then.
     */
    public static Mark of(String uuid, boolean self, String slot) {
        Config c = Hammer.config();
        if (c == null || slot == null) return null;
        if (self) return c.forge.get(slot);
        if (uuid == null) return null;
        Map<String, Mark> look = OTHERS.get(uuid);
        return look == null ? null : look.get(slot);
    }

    /** Anything of this player's is reforged at all (a cheap first question). */
    public static boolean any(String uuid, boolean self) {
        Config c = Hammer.config();
        return self ? c != null && !c.forge.isEmpty() : uuid != null && OTHERS.containsKey(uuid);
    }

    /** One player's part of the shop's answer ("looks"[account]) – its "forge", with the short keys; null → nothing reforged. */
    static void accept(String uuid, JsonElement look) {
        Map<String, Mark> marks = look instanceof JsonObject o ? parse(o.get("forge")) : Map.of();
        if (marks.isEmpty()) OTHERS.remove(uuid);
        else OTHERS.put(uuid, marks);
    }

    /** {"wings": {"color": "ff9f43", …}} or {"wings": {"c": "ff9f43", …}} → slot → mark. What is not right is left out. Never null. */
    static Map<String, Mark> parse(JsonElement e) {
        if (!(e instanceof JsonObject o)) return Map.of();
        Map<String, Mark> out = new LinkedHashMap<>();
        for (String slot : SLOTS) {
            if (!(o.get(slot) instanceof JsonObject m)) continue;
            boolean item = ItemSkins.SLOTS.contains(slot), trail = Cosmetics.TRAIL.equals(slot);
            String name = Cosmetics.PET.equals(slot) ? words(text(m, "name", "n"), MAX_NAME) : null;
            Mark mark = new Mark(color(m, "color", "c"), trail ? -1 : color(m, "glow", "g"), trail ? null : specks(text(m, "specks", "s")), item ? letters(text(m, "text", "t")) : null, item ? place(m.has("at") ? m.get("at") : m.get("p")) : null, name, name == null ? -1 : color(m, "tint", "k"));
            if (!mark.plain()) out.put(slot, mark);
        }
        return out.isEmpty() ? Map.of() : Collections.unmodifiableMap(out);
    }

    /** [along, across, size] in their limits; anything else is the usual place. */
    static Place place(JsonElement e) {
        if (!(e instanceof com.google.gson.JsonArray a) || a.size() != 3) return null;
        int[] v = new int[3];
        for (int i = 0; i < 3; i++) {
            if (!(a.get(i) instanceof JsonPrimitive p) || !p.isNumber()) return null;
            v[i] = p.getAsInt();
        }
        return Math.abs(v[0]) <= 100 && Math.abs(v[1]) <= 100 && v[2] >= 70 && v[2] <= 130 ? new Place(v[0], v[1], v[2]) : null;
    }

    private static String text(JsonObject o, String key, String shorter) {
        JsonElement v = o.has(key) ? o.get(key) : o.get(shorter);
        return v instanceof JsonPrimitive p && p.isString() ? p.getAsString() : null;
    }

    private static int color(JsonObject o, String key, String shorter) {
        String v = text(o, key, shorter);
        if (v == null) return -1;
        if (v.startsWith("#")) v = v.substring(1);
        return v.matches("[0-9a-fA-F]{6}") ? Integer.parseInt(v, 16) : -1;
    }

    private static String specks(String id) {
        return id != null && SPECKS.contains(id) ? id : null;
    }

    /** Letters (Polish ones too), digits, a space and - _ ! – at most {@link #MAX_TEXT}; anything else is no engraving. */
    static String letters(String text) {
        return words(text, MAX_TEXT);
    }

    private static String words(String text, int most) {
        if (text == null) return null;
        String t = text.trim().replaceAll("\\s+", " ");
        return t.isEmpty() || t.length() > most || !t.matches("[A-Za-z0-9ĄĆĘŁŃÓŚŹŻąćęłńóśźż _!-]+") ? null : t;
    }
}
