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
 * „Przekuwanie”: the same thing, only one's own – a colour, a glow (that may breathe, run through the rainbow or flash), specks round it and – on item
 * skins and wings – up to three engravings in letters of one's choice. One's own comes from the launcher's file ("forge": {"&lt;slot&gt;": {"color", "glow",
 * "pulse", "specks", "text", "at", "font", "ink", "text2", "at2", "text3", "at3"}}, read again with the look while the game runs), another player's from the website
 * with their look ("forge" with the short keys c, g, e, s, t, p, f, i, u, q, v, w; a pet: n, k). A pet has a name instead of letters ({@link PetNames}). Only what is worn is listed, by its slot: the cosmetics' slots, "cape" and the item skins'.
 * Everything here is a picture on the screen; the Minecraft server never hears of it.
 */
public final class Forge {
    public static final String CAPE = "cape";
    /** The kinds of specks, in the launcher's order. */
    public static final List<String> SPECKS = List.of("sparks", "snow", "hearts", "stars", "bubbles", "leaves", "notes", "embers", "petals", "bolts", "skulls", "crowns", "hammers", "souls");
    /** What a glow may do beside simply being there ({@link #light}, {@link #strength}). */
    public static final List<String> PULSES = List.of("breath", "rainbow", "flash");
    /** The letters there are beside our plain ones (tools/gen_forge_fonts.py; ui/Font {@code Atlas forge}). */
    public static final List<String> FONTS = List.of("pixel", "gothic", "comic", "script", "future", "army", "rock", "glitch");
    public static final int MAX_TEXT = 12, MAX_NAME = 16;

    /** Where the engraving stands: −100 … 100 along the item and across it (0, 0 = the usual place, see {@link ItemMesh}), 40 … 130 % of its size. */
    public record Place(int along, int across, int size) {
    }

    /** One engraving: the letters and where they stand (null = the usual place). */
    public record Word(String text, Place at) {
    }

    /**
     * What one thing was reforged into: colours as 0xRRGGBB or -1 for none; pulse: what the glow does, one of {@link #PULSES} or null; a kind of
     * {@link #SPECKS} or null; the engravings, none to three; font: their letters, one of {@link #FONTS} or null for the plain ones; ink: their colour, -1 = after
     * the glow or the colour; name: the words over a pet or null, tint: their colour, -1 = white.
     */
    public record Mark(int color, int glow, String pulse, String specks, List<Word> words, String font, int ink, String name, int tint) {
        public Mark(int color, int glow, String specks, String text) {
            this(color, glow, specks, text, null);
        }

        public Mark(int color, int glow, String specks, String text, Place at) {
            this(color, glow, specks, text, at, null, -1);
        }

        public Mark(int color, int glow, String specks, String text, Place at, String name, int tint) {
            this(color, glow, null, specks, text == null ? List.of() : List.of(new Word(text, at)), null, -1, name, tint);
        }

        public boolean colored() {
            return color >= 0;
        }

        public boolean glows() {
            return glow >= 0;
        }

        /** The glow's colour at this moment (0xRRGGBB) – only the rainbow changes it. */
        public int light(long ms) {
            return Forge.light(pulse, glow, ms);
        }

        /** How strong the glow is at this moment, 0 … 1. */
        public float strength(long ms) {
            return Forge.strength(pulse, ms);
        }

        /** The colour of the letters themselves: the picked one, else nearly white with a little of the glow's or the thing's colour. */
        public int letters(long ms) {
            return ink >= 0 ? Fx.mix(ink, 0xFFFFFF, 0.10f) : Fx.mix(base(ms), 0xFFFFFF, 0.78f);
        }

        /** … and of the dark edge round them, so they read on anything. */
        public int rim(long ms) {
            return Fx.mix(ink >= 0 ? ink : base(ms), 0x000000, ink >= 0 ? 0.80f : 0.72f);
        }

        private int base(long ms) {
            return glows() ? light(ms) : colored() ? color : 0xFFE9A6;
        }

        boolean plain() {
            return color < 0 && glow < 0 && specks == null && words.isEmpty() && name == null;
        }
    }

    /** What a glow of this colour looks like at a moment (ms of any clock): „rainbow” goes once round the colours in six seconds. The launcher's figure does the same (js/forgecolor.js light). */
    static int light(String pulse, int rgb, long ms) {
        if (!"rainbow".equals(pulse) || rgb < 0) return rgb;
        double h = Math.floorMod(ms, 6000L) / 1000.0, f = h - Math.floor(h), low = 0.22, up = low + (1 - low) * f, down = 1 - (1 - low) * f;
        double[] c = switch ((int) h) {
            case 0 -> new double[] {1, up, low};
            case 1 -> new double[] {down, 1, low};
            case 2 -> new double[] {low, 1, up};
            case 3 -> new double[] {low, down, 1};
            case 4 -> new double[] {up, low, 1};
            default -> new double[] {1, low, down};
        };
        return (int) Math.floor(c[0] * 255 + 0.5) << 16 | (int) Math.floor(c[1] * 255 + 0.5) << 8 | (int) Math.floor(c[2] * 255 + 0.5);
    }

    /** Where in its three seconds „flash” is how bright: {from ms, to ms} of each flash – between them the light only smoulders. */
    private static final int[][] FLASHES = {{0, 90}, {170, 260}, {330, 620}, {1500, 1580}, {1660, 1980}};

    /** How strong the glow is at a moment: „breath” swells and fades in 2.6 s, „flash” goes off like lightning, the others are simply there. */
    static float strength(String pulse, long ms) {
        if ("breath".equals(pulse)) return (float) (0.62 - 0.38 * Math.cos(Math.floorMod(ms, 2600L) / 2600.0 * Math.PI * 2));
        if (!"flash".equals(pulse)) return 1;
        long t = Math.floorMod(ms, 3000L);
        for (int[] f : FLASHES) if (t >= f[0] && t < f[1]) return (float) (1 - 0.72 * (t - f[0]) / (double) (f[1] - f[0]) * (f[1] - f[0] > 150 ? 1 : 0));
        return 0.28f;
    }

    /** Another player's reforged things, account → slot → mark. Filled by {@link Capes} with every answer. */
    private static final Map<String, Map<String, Mark>> OTHERS = new ConcurrentHashMap<>();
    static final List<String> SLOTS = slots();

    private Forge() {
    }

    private static List<String> slots() {
        List<String> out = new java.util.ArrayList<>(List.of(CAPE, Cosmetics.WINGS, Cosmetics.HALO, Cosmetics.HAT, Cosmetics.PET, Cosmetics.TRAIL));
        out.addAll(Cosmetics.WORN_SLOTS);
        out.addAll(List.of(ItemSkins.SWORD, ItemSkins.PICKAXE, ItemSkins.AXE, ItemSkins.BOW, ItemSkins.SHIELD, ItemSkins.TRIDENT, ItemSkins.ROD));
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
            boolean words = ItemSkins.SLOTS.contains(slot) || Cosmetics.WINGS.equals(slot), trail = Cosmetics.TRAIL.equals(slot);
            String name = Cosmetics.PET.equals(slot) ? words(text(m, "name", "n"), MAX_NAME) : null;
            List<Word> engraved = new java.util.ArrayList<>(3);
            if (words) for (String[] k : KEYS) {
                String text = letters(text(m, k[0], k[1]));
                if (text != null) engraved.add(new Word(text, place(m.has(k[2]) ? m.get(k[2]) : m.get(k[3]))));
            }
            int glow = trail ? -1 : color(m, "glow", "g");
            boolean said = !engraved.isEmpty() || name != null;
            Mark mark = new Mark(color(m, "color", "c"), glow, glow < 0 ? null : one(PULSES, text(m, "pulse", "e")), trail ? null : one(SPECKS, text(m, "specks", "s")), List.copyOf(engraved),
                    said ? one(FONTS, text(m, "font", "f")) : null, engraved.isEmpty() ? -1 : color(m, "ink", "i"), name, name == null ? -1 : color(m, "tint", "k"));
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
        return Math.abs(v[0]) <= 100 && Math.abs(v[1]) <= 100 && v[2] >= 40 && v[2] <= 130 ? new Place(v[0], v[1], v[2]) : null;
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

    /** The three engravings: {text, short, place, short}. */
    private static final String[][] KEYS = {{"text", "t", "at", "p"}, {"text2", "u", "at2", "q"}, {"text3", "v", "at3", "w"}};

    private static String one(List<String> of, String id) {
        return id != null && of.contains(id) ? id : null;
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
