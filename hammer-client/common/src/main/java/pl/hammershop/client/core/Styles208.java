package pl.hammershop.client.core;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * „Kuźnia stylów” – the ready looks, and what a player makes of one ({@link Spec}). A style is a few rows of colours from
 * dark to light and a way to lay them; {@link Styles208Paint} lays them over the pictures the game has loaded (also those
 * of the player's resource pack), so every shape, edge and shade of the thing stays. Nothing here is anybody's texture.
 */
public final class Styles208 {
    /** The ways a style's colours are laid – see {@link Styles208Paint}. */
    public enum Pattern {
        /** No colours of its own: the thing keeps the game's ({@link #GAME}). */
        NONE,
        /** One row of colours by how light the pixel is. */
        PLAIN,
        /** Two rows, one on each side of the thing's long axis (the two edges of a blade). */
        SPLIT,
        /** The first row at one end, the second at the other. */
        SWEEP,
        /** Slanted stripes of the two rows. */
        STRIPES,
        /** Flames: brighter tongues licking along the thing. */
        EMBERS,
        /** A dark sky with stars that twinkle. */
        STARS,
        /** Thin glowing cracks of the second row. */
        VEINS,
        /** A few thin lightning lines of the second row. */
        LIGHTNING,
        /** Facets, some of them catching the light. */
        CRYSTAL,
        /** Slow waves. */
        WAVES,
        /** Round bubbles of the second row. */
        BUBBLES,
        /** Every colour, one after another. */
        RAINBOW,
        /** Mother-of-pearl: the hue drifts a little from place to place. */
        PEARL
    }

    /**
     * One ready look. ramp / second: six colours from dark to light (second: the other row, or null); hilt: the row for
     * what holds the thing (a sword's guard), or null to leave that as it is; key: the colour the look is known by – picking
     * an own colour turns every colour of the look by the way from here to there; light: the colour of its glow.
     */
    public record Style(String id, Pattern pattern, int[] ramp, int[] second, int[] hilt, int key, int light) {
    }

    private static final int[] GOLD_HILT = {0x3D2003, 0x7F4708, 0xC07C12, 0xF0B429, 0xFFD978, 0xFFF3C8};
    private static final int[] SILVER_HILT = {0x20222E, 0x474B60, 0x7E849D, 0xB5BBCF, 0xDDE1EC, 0xFFFFFF};
    private static final int[] DARK_HILT = {0x050408, 0x120F1C, 0x231E36, 0x3B3357, 0x5E5383, 0x9A8FC4};
    private static final int[] INDIGO_HILT = {0x080414, 0x150C33, 0x2A1C63, 0x4B3BB0, 0x7F74E6, 0xC9C2FF};

    /** „Jak w grze”: the game's own colours – the size, the glow, the shine and an own colour can still be set. */
    public static final Style GAME = new Style("game", Pattern.NONE, null, null, null, 0xFFE9C8, 0xFFF1D6);

    private static final Map<String, Style> ALL = new LinkedHashMap<>();

    private static void add(String id, Pattern pattern, int[] ramp, int[] second, int[] hilt, int key, int light) {
        ALL.put(id, new Style(id, pattern, ramp, second, hilt, key, light));
    }

    private static int[] row(int... c) {
        return c;
    }

    static {
        add("neon", Pattern.SPLIT, row(0x12061F, 0x4A0A5E, 0x9B1490, 0xE332C3, 0xFF7BE6, 0xFFE0FB), row(0x04121F, 0x06405C, 0x0A86A8, 0x22C9E6, 0x86F0FF, 0xE2FDFF), INDIGO_HILT, 0xE332C3, 0xFF5FE0);
        add("hammer", Pattern.VEINS, row(0x17120F, 0x3A2F28, 0x6E6056, 0xA99A8D, 0xD8CDC2, 0xFFF6EA), row(0x5C1D02, 0xB04707, 0xF07A1C, 0xFF9F43, 0xFFC27E, 0xFFF0DC), GOLD_HILT, 0xFF9F43, 0xFF9F43);
        add("fire", Pattern.EMBERS, row(0x2A0703, 0x7A1505, 0xCF3A08, 0xFF7A18, 0xFFBB3C, 0xFFF2B0), null, row(0x120806, 0x2A1510, 0x4A2A20, 0x6E4231, 0x9A6248, 0xD79A78), 0xFF7A18, 0xFF8A2A);
        add("ice", Pattern.CRYSTAL, row(0x0D2447, 0x1F57A0, 0x4A9BE0, 0x8CCDF7, 0xC8ECFF, 0xFFFFFF), null, row(0x0B1A3A, 0x173A7A, 0x2B63B8, 0x5B95E0, 0x9CC6F5, 0xE4F4FF), 0x8CCDF7, 0x9ADCFF);
        add("cosmos", Pattern.STARS, row(0x0A0620, 0x1F0F52, 0x43219A, 0x7440E0, 0xAF86FF, 0xEFE4FF), row(0x5E2A8C, 0x9C4BD0, 0xD97BFF, 0xF6B6FF, 0xFFE4FF, 0xFFFFFF), SILVER_HILT, 0x7440E0, 0xA978FF);
        add("emerald", Pattern.CRYSTAL, row(0x03210F, 0x0B5A2B, 0x16994A, 0x37D673, 0x8CF5AC, 0xE6FFEE), null, GOLD_HILT, 0x37D673, 0x5CF09A);
        add("gold", Pattern.PLAIN, row(0x3D2003, 0x8A4D08, 0xCF8A12, 0xF9C02E, 0xFFE27A, 0xFFFBE0), null, row(0x2E1503, 0x6B3407, 0xA85C0E, 0xD98A1E, 0xF7BC52, 0xFFE9A8), 0xF9C02E, 0xFFCC4A);
        add("ruby", Pattern.CRYSTAL, row(0x2B0208, 0x770714, 0xC0122A, 0xF03A4E, 0xFF8792, 0xFFE3E6), null, GOLD_HILT, 0xF03A4E, 0xFF4C62);
        add("cherry", Pattern.WAVES, row(0x4A1730, 0x97405F, 0xD77A9B, 0xF7ABC4, 0xFFD4E2, 0xFFF6FA), null, GOLD_HILT, 0xF7ABC4, 0xFFB0CC);
        add("toxic", Pattern.BUBBLES, row(0x0D2102, 0x2C5C04, 0x5CA307, 0x95E015, 0xC8FF5C, 0xF4FFD6), row(0x3A6B00, 0x7FC800, 0xC4FF2E, 0xE6FF85, 0xF6FFCB, 0xFFFFFF), GOLD_HILT, 0x95E015, 0xA9F52B);
        add("candy", Pattern.STRIPES, row(0x6B1145, 0xB52B7C, 0xF062B4, 0xFF9DD6, 0xFFCDEB, 0xFFF4FB), row(0x0B5A55, 0x1C9C90, 0x4AD9C6, 0x92F3E4, 0xCFFFF6, 0xFFFFFF), GOLD_HILT, 0xF062B4, 0xFF9DD6);
        add("aurora", Pattern.SWEEP, row(0x04201F, 0x0A5E55, 0x12A889, 0x3FE9B6, 0x9BFFDF, 0xEAFFF8), row(0x180A35, 0x3E1A7D, 0x6C35C9, 0xA06BFF, 0xCFB2FF, 0xF3EBFF), GOLD_HILT, 0x3FE9B6, 0x62F5C8);
        add("lava", Pattern.VEINS, row(0x120404, 0x2C0C08, 0x541A10, 0x86301C, 0xB95230, 0xE88A58), row(0x8F1D06, 0xE84D0A, 0xFF7A12, 0xFFA32A, 0xFFD25A, 0xFFF3A8), GOLD_HILT, 0xFF7A12, 0xFF6A1A);
        add("storm", Pattern.LIGHTNING, row(0x10162B, 0x2A3A66, 0x55699F, 0x8CA2D6, 0xC4D4F7, 0xFFFFFF), row(0xB08A10, 0xE8C22A, 0xFFE45C, 0xFFF39A, 0xFFFAD0, 0xFFFFFF), GOLD_HILT, 0x8CA2D6, 0xB9CCFF);
        add("ghost", Pattern.WAVES, row(0x2C3B41, 0x5F7B82, 0x9FBCC0, 0xCDE3E4, 0xEAF7F6, 0xFFFFFF), null, GOLD_HILT, 0xCDE3E4, 0xD8FFFB);
        add("shadow", Pattern.PLAIN, row(0x030305, 0x0E0D14, 0x201E2B, 0x3A3747, 0x5F5A70, 0xA9A3BD), null, DARK_HILT, 0x3A3747, 0x7A6FA8);
        add("amethyst", Pattern.CRYSTAL, row(0x1C0730, 0x4A1577, 0x8330BE, 0xB562EE, 0xDBA6FF, 0xF8EBFF), null, GOLD_HILT, 0xB562EE, 0xC77DFF);
        add("ocean", Pattern.WAVES, row(0x031B33, 0x08416F, 0x0D76B4, 0x21AEE6, 0x7ADCFF, 0xE4F9FF), null, GOLD_HILT, 0x21AEE6, 0x48C8FF);
        add("rainbow", Pattern.RAINBOW, row(0x2B0A0A, 0x8A1F1F, 0xE04040, 0xFF6B6B, 0xFFA8A8, 0xFFEDED), null, SILVER_HILT, 0xFF6B6B, 0xFFFFFF);
        add("sapphire", Pattern.CRYSTAL, row(0x050D36, 0x10247F, 0x1F45CC, 0x4A79FF, 0x9DB8FF, 0xEAF0FF), null, SILVER_HILT, 0x4A79FF, 0x6F95FF);
        add("amber", Pattern.BUBBLES, row(0x331202, 0x7A3304, 0xC96A0A, 0xF79C22, 0xFFCD6E, 0xFFF3D4), row(0xA04A05, 0xE07F14, 0xFFB03A, 0xFFD27A, 0xFFEBBE, 0xFFFFFF), DARK_HILT, 0xF79C22, 0xFFB347);
        add("mint", Pattern.STRIPES, row(0x0B3A30, 0x1F7863, 0x44B797, 0x86E6C8, 0xC3FBE6, 0xF4FFFA), row(0x3B4A48, 0x76908B, 0xB4CEC8, 0xDDF0EB, 0xF4FCFA, 0xFFFFFF), SILVER_HILT, 0x86E6C8, 0x9BF7DA);
        add("sunset", Pattern.SWEEP, row(0x36061F, 0x851238, 0xDB2F4C, 0xFF6D4F, 0xFFB37A, 0xFFECCF), row(0x1D0B45, 0x4A1D86, 0x8436C2, 0xC760D9, 0xF0A1E6, 0xFFE4FB), DARK_HILT, 0xFF6D4F, 0xFF7F6B);
        add("pearl", Pattern.PEARL, row(0x4B4652, 0x8F8799, 0xC9C1D0, 0xE9E2EC, 0xF8F3FA, 0xFFFFFF), null, GOLD_HILT, 0xE9E2EC, 0xF5E6FF);
    }

    /** The ready looks, in the order of the tiles. */
    public static final List<Style> STYLES = List.copyOf(ALL.values());

    private Styles208() {
    }

    /** The look with this id ("game" too), or null. */
    public static Style style(String id) {
        return id == null ? null : id.equals("game") ? GAME : ALL.get(id);
    }

    /**
     * What the player made of a look for one thing. color: an own colour (0xRRGGBB) in place of the look's, or -1; glow and
     * shine 0–100; size 50–150 (% of the thing in the hand, 100 = as in the game); moving: the colours drift; extra 0–100:
     * the thing's own slider (how high the fire is, how fast the crystal turns, how long the trail is …).
     */
    public record Spec(String style, int color, int glow, int shine, int size, boolean moving, int extra) {
        public static final int NO_COLOR = -1;

        public Spec {
            style = Styles208.style(style) != null ? style : "game";
            color = color < 0 ? NO_COLOR : color & 0xFFFFFF;
            glow = range(glow, 0, 100);
            shine = range(shine, 0, 100);
            size = range(size, 50, 150);
            extra = range(extra, 0, 100);
        }

        public Style look() {
            return Styles208.style(style);
        }

        /** The picture itself is painted (not only the size or the glow set). */
        public boolean paints() {
            return look() != GAME || color >= 0 || shine > 0;
        }

        /** The colours change by themselves: the picture is painted again and again. */
        public boolean alive() {
            return moving && look() != GAME || shine > 0;
        }

        public Spec withStyle(String id) {
            return new Spec(id, NO_COLOR, glow, shine, size, moving, extra);
        }

        public Spec withColor(int rgb) {
            return new Spec(style, rgb, glow, shine, size, moving, extra);
        }

        public Spec withGlow(int v) {
            return new Spec(style, color, v, shine, size, moving, extra);
        }

        public Spec withShine(int v) {
            return new Spec(style, color, glow, v, size, moving, extra);
        }

        public Spec withSize(int v) {
            return new Spec(style, color, glow, shine, v, moving, extra);
        }

        public Spec withMoving(boolean v) {
            return new Spec(style, color, glow, shine, size, v, extra);
        }

        public Spec withExtra(int v) {
            return new Spec(style, color, glow, shine, size, moving, v);
        }

        /** The colour it is known by: the player's own, or the look's. */
        public int key() {
            return color >= 0 ? color : look().key();
        }

        /** The colour of its glow: the look's, turned with an own colour. */
        public int light() {
            return color < 0 ? look().light() : look() == GAME ? color : Shift.of(this).apply(look().light());
        }
    }

    private static int range(int v, int min, int max) {
        return Math.max(min, Math.min(max, v));
    }

    // ───────────── an own colour ─────────────

    /**
     * How an own colour turns a look: every colour of the look moves by the difference between the look's key colour and
     * the picked one – round the colour wheel, paler or stronger, darker or lighter – so two-coloured looks stay two-coloured.
     */
    public static final class Shift {
        private static final Shift NONE = new Shift(0, 1, 1, false);
        private final float hue, saturation, value;
        private final boolean on;

        private Shift(float hue, float saturation, float value, boolean on) {
            this.hue = hue;
            this.saturation = saturation;
            this.value = value;
            this.on = on;
        }

        public static Shift of(Spec spec) {
            if (spec.color() < 0) return NONE;
            float[] from = hsv(spec.look().key()), to = hsv(spec.color());
            // the shadow style's key is nearly grey: there is no hue to turn from, so everything simply takes the picked one
            float s = from[1] < 0.05f ? 1 : to[1] / from[1];
            return new Shift(to[1] < 0.02f ? 0 : to[0] - from[0], Math.max(0, Math.min(2.5f, s)), 0.45f + 0.55f * Math.max(0.1f, Math.min(1.8f, to[2] / Math.max(0.2f, from[2]))), true);
        }

        public int apply(int rgb) {
            if (!on) return rgb;
            float[] c = hsv(rgb);
            return rgb(c[0] + hue, Math.min(1, c[1] * saturation), Math.min(1, c[2] * value));
        }

        int[] apply(int[] row) {
            if (!on || row == null) return row;
            int[] out = new int[row.length];
            for (int i = 0; i < row.length; i++) out[i] = apply(row[i]);
            return out;
        }
    }

    /** {hue 0–1, saturation, value} of a colour. */
    public static float[] hsv(int rgb) {
        float r = (rgb >> 16 & 255) / 255f, g = (rgb >> 8 & 255) / 255f, b = (rgb & 255) / 255f;
        float v = Math.max(r, Math.max(g, b)), d = v - Math.min(r, Math.min(g, b));
        float h = d <= 0 ? 0 : v == r ? (g - b) / d + (g < b ? 6 : 0) : v == g ? (b - r) / d + 2 : (r - g) / d + 4;
        return new float[] {h / 6, v <= 0 ? 0 : d / v, v};
    }

    public static int rgb(float h, float s, float v) {
        h = (h - (float) Math.floor(h)) * 6;
        int i = (int) h % 6;
        float f = h - (int) h, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
        float r = i == 0 || i == 5 ? v : i == 1 ? q : i == 4 ? t : p, g = i == 1 || i == 2 ? v : i == 0 ? t : i == 3 ? q : p, b = i == 3 || i == 4 ? v : i == 2 ? t : i == 5 ? q : p;
        return Math.round(r * 255) << 16 | Math.round(g * 255) << 8 | Math.round(b * 255);
    }

    // ───────────── as text: in the profile, and as a code for a friend ─────────────

    /** The code of a style starts with this. */
    public static final String CODE = "HS1-";
    private static final String DIGITS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // no 0 / O, 1 / I: it may be read out loud

    /**
     * A style of one thing as a short code a friend can paste („Wyślij znajomemu”): the thing, the look and every slider,
     * with a check sum – nothing about the player and nothing on the network.
     */
    public static String code(String slot, Spec s) {
        int at = Styles208Things.index(slot), look = STYLES.indexOf(s.look()) + 1; // 0: as in the game
        if (at < 0) return "";
        long hi = at, lo;
        hi = hi << 6 | look;
        hi = hi << 1 | (s.moving() ? 1 : 0);
        hi = hi << 1 | (s.color() >= 0 ? 1 : 0);
        hi = hi << 24 | (s.color() >= 0 ? s.color() : 0); // 6 + 6 + 1 + 1 + 24 = 38
        lo = s.glow();
        lo = lo << 7 | s.shine();
        lo = lo << 7 | s.size() - 50;
        lo = lo << 7 | s.extra(); // 28
        StringBuilder out = new StringBuilder();
        write(out, hi, 40);
        write(out, lo, 30);
        write(out, check(hi, lo), 10);
        return CODE + out.substring(0, 4) + "-" + out.substring(4, 8) + "-" + out.substring(8, 12) + "-" + out.substring(12);
    }

    private static void write(StringBuilder out, long v, int bits) {
        for (int b = bits - 5; b >= 0; b -= 5) out.append(DIGITS.charAt((int) (v >> b & 31)));
    }

    private static int check(long hi, long lo) {
        long x = hi * 0x9E3779B97F4A7C15L ^ lo * 0xC2B2AE3D27D4EB4FL;
        x ^= x >>> 29;
        return (int) (x * 0xBF58476D1CE4E5B9L >>> 54); // 10 bits
    }

    /** What a pasted code holds. */
    public record Read(String slot, Spec spec) {
    }

    /** Reads a code out of a pasted text (spaces, small letters and words round it do not matter); null when there is no right one. */
    public static Read read(String text) {
        if (text == null || text.length() > 400) return null;
        String t = text.toUpperCase(java.util.Locale.ROOT);
        int from = t.indexOf(CODE);
        if (from < 0) return null;
        long hi = 0, lo = 0, sum = 0;
        int n = 0;
        for (int i = from + CODE.length(); i < t.length() && n < 16; i++) {
            char c = t.charAt(i);
            if (c == '-' || c == ' ') continue;
            int d = DIGITS.indexOf(c);
            if (d < 0) return null;
            if (n < 8) hi = hi << 5 | d;
            else if (n < 14) lo = lo << 5 | d;
            else sum = sum << 5 | d;
            n++;
        }
        if (n < 16 || sum != check(hi, lo)) return null;
        String slot = Styles208Things.at((int) (hi >> 32 & 63));
        int look = (int) (hi >> 26 & 63);
        if (slot == null || look > STYLES.size()) return null;
        return new Read(slot, new Spec(look == 0 ? GAME.id() : STYLES.get(look - 1).id(), (hi >> 24 & 1) != 0 ? (int) (hi & 0xFFFFFF) : -1, (int) (lo >> 21 & 127), (int) (lo >> 14 & 127), (int) (lo >> 7 & 127) + 50,
                (hi >> 25 & 1) != 0, (int) (lo & 127)));
    }

    /** As the profile keeps it: "neon;c=ff9f43;g=72;p=45;s=100;m=1;x=50". */
    public static String save(Spec s) {
        return s.style() + ";c=" + (s.color() < 0 ? "-" : String.format("%06x", s.color())) + ";g=" + s.glow() + ";p=" + s.shine() + ";s=" + s.size() + ";m=" + (s.moving() ? 1 : 0) + ";x=" + s.extra();
    }

    /** Back from {@link #save}; null for anything else (also a look this version does not know). */
    public static Spec load(Object saved) {
        if (!(saved instanceof String text)) return null;
        String[] parts = text.split(";");
        if (style(parts[0]) == null) return null;
        int color = -1, glow = 0, shine = 0, size = 100, extra = 50;
        boolean moving = false;
        for (int i = 1; i < parts.length; i++) {
            if (parts[i].length() < 3 || parts[i].charAt(1) != '=') continue;
            String v = parts[i].substring(2);
            try {
                switch (parts[i].charAt(0)) {
                    case 'c' -> color = v.matches("[0-9a-f]{6}") ? Integer.parseInt(v, 16) : -1;
                    case 'g' -> glow = Integer.parseInt(v);
                    case 'p' -> shine = Integer.parseInt(v);
                    case 's' -> size = Integer.parseInt(v);
                    case 'm' -> moving = v.equals("1");
                    case 'x' -> extra = Integer.parseInt(v);
                    default -> {
                    }
                }
            } catch (NumberFormatException ignored) {
                // that one stays as it is
            }
        }
        return new Spec(parts[0], color, glow, shine, size, moving, extra);
    }
}
