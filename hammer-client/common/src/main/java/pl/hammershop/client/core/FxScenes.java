package pl.hammershop.client.core;

import java.util.HashMap;
import java.util.Map;
import java.util.Random;

/**
 * What the „Efekty” modules show, built from {@link Fx}'s particles and bursts: the kill effects, the hit effects, the
 * jump ring, the dissolve of a dying mob and the specks of a mood. Every scene is bounded by the pool – asking for more
 * than fits simply shows less. Only the player's own screen; the places and colours come from what the game draws anyway.
 */
public final class FxScenes {
    private FxScenes() {
    }

    // ───────────── kill effects ─────────────

    /** „Efekty zabójstwa”: option ids in the order of the choice; the last one picks another effect every time. */
    public static final String[] KILLS = {"kill_bolt", "kill_cards", "kill_hearts", "kill_party", "kill_soul", "kill_shock", "kill_pixels", "kill_coins", "kill_random"};
    public static final int KILL_BOLT = 0, KILL_CARDS = 1, KILL_HEARTS = 2, KILL_PARTY = 3, KILL_SOUL = 4, KILL_SHOCK = 5, KILL_PIXELS = 6, KILL_COINS = 7, KILL_RANDOM = 8;
    /** Each effect's own colour (RGB). */
    static final int[] KILL_COLORS = {0xAFC4FF, 0xD4203A, 0xFF5C8A, 0xFFD23A, 0x8FF0FF, 0xFFB03A, 0xFFFFFF, 0xFFC83A};
    private static int lastRandom = -1;

    /**
     * Plays kill effect `style` where something died: its feet at (x, y, z), `w` wide and `h` high. amount 0.5 … 2;
     * rgb: the player's colour or -1 for the effect's own; c0 and c1: the colours of what died (the pixels use them).
     * Returns the style really played (a random one picks).
     */
    public static int kill(int style, long now, double x, double y, double z, float w, float h, float amount, int rgb, int c0, int c1) {
        Random r = Fx.random();
        if (style < 0 || style >= KILL_RANDOM) {
            int pick = r.nextInt(KILL_RANDOM);
            if (pick == lastRandom) pick = (pick + 1 + r.nextInt(KILL_RANDOM - 1)) % KILL_RANDOM;
            lastRandom = style = pick;
        }
        amount = Math.max(0.25f, Math.min(2f, amount));
        w = Math.max(0.3f, Math.min(4f, w));
        h = Math.max(0.3f, Math.min(5f, h));
        int col = rgb >= 0 ? rgb & 0xFFFFFF : KILL_COLORS[style];
        double my = y + h * 0.5;
        switch (style) {
            case KILL_BOLT -> {
                Fx.bolt(x, y, z, 22f, 0.6f, col);
                Fx.flash(x, my, z, 4.5f, 0.3f, Fx.mix(col, 0xFFFFFF, 0.6f));
                Fx.ring(Fx.RING_SHOCK, x, y, z, 2.8f + w, 0.55f, col, 0xFFFFFF);
                Fx.later(now, 160, Fx.LATER_FLASH, x, my, z, 0xFFFFFF, 2.2f);
                int n = Math.round(12 * amount);
                for (int i = 0; i < n; i++) {
                    double a = r.nextDouble() * Math.PI * 2;
                    Fx.spawn(Fx.ZAP, x + Math.cos(a) * w * 0.5, y + r.nextDouble() * h, z + Math.sin(a) * w * 0.5, 0, 0, 0, 0.5f + r.nextFloat() * 0.5f, 0.25f + r.nextFloat() * 0.3f, col, 0xFFFFFF);
                    int s = Fx.spawn(Fx.STREAK, x, y + 0.2, z, Math.cos(a) * (3 + r.nextDouble() * 4), 2.5 + r.nextDouble() * 4, Math.sin(a) * (3 + r.nextDouble() * 4), 0.08f, 0.5f + r.nextFloat() * 0.3f, 0xFFFFFF, col);
                    Fx.tune(s, 12f, 1.2f, 0f, 0f);
                }
            }
            case KILL_CARDS -> {
                Fx.flash(x, my, z, 1.8f, 0.22f, 0xFFFFFF);
                int n = Math.round(22 * amount);
                for (int i = 0; i < n; i++) {
                    double a = r.nextDouble() * Math.PI * 2, out = 1.2 + r.nextDouble() * 2.6;
                    // red and blue backs, like two decks thrown into the air
                    int back = rgb >= 0 ? (i % 2 == 0 ? col : Fx.mix(col, 0x000000, 0.45f)) : i % 2 == 0 ? 0xC8102E : 0x1E3FA8;
                    int c = Fx.spawn(Fx.CARD, x, my, z, Math.cos(a) * out, 3.2 + r.nextDouble() * 3.4, Math.sin(a) * out, 0.36f, 1.5f + r.nextFloat() * 0.8f, back, back);
                    Fx.tune(c, 7.5f, 0.9f, (r.nextBoolean() ? 1 : -1) * (5f + r.nextFloat() * 6f), 0f);
                }
                stars(r, x, my, z, Math.round(6 * amount), 0xFFFFFF, 0xFFE9A8, 2.2f);
            }
            case KILL_HEARTS -> {
                Fx.flash(x, my, z, 1.6f, 0.25f, Fx.mix(col, 0xFFFFFF, 0.5f));
                int n = Math.round(14 * amount);
                for (int i = 0; i < n; i++) {
                    double a = r.nextDouble() * Math.PI * 2, out = 0.3 + r.nextDouble() * 1.1;
                    int p = Fx.spawn(Fx.HEART, x + Math.cos(a) * w * 0.4, y + r.nextDouble() * h, z + Math.sin(a) * w * 0.4, Math.cos(a) * out, 1.1 + r.nextDouble() * 1.5, Math.sin(a) * out,
                            0.24f + r.nextFloat() * 0.16f, 1.3f + r.nextFloat() * 0.8f, Fx.mix(col, 0xFFFFFF, r.nextFloat() * 0.35f), Fx.mix(col, 0x7A0030, 0.35f));
                    Fx.tune(p, -0.5f, 1.1f, 0f, 0.25f);
                }
                for (int i = 0; i < Math.round(5 * amount); i++) {
                    double a = r.nextDouble() * Math.PI * 2;
                    int p = Fx.spawn(Fx.RINGLET, x + Math.cos(a) * w * 0.6, y + r.nextDouble() * h, z + Math.sin(a) * w * 0.6, 0, 0.5 + r.nextDouble(), 0, 0.12f, 0.8f + r.nextFloat() * 0.5f, 0xFFFFFF, col);
                    Fx.tune(p, 0f, 0.5f, 0f, 1.6f);
                }
            }
            case KILL_PARTY -> {
                int n = Math.round(42 * amount);
                for (int i = 0; i < n; i++) {
                    double a = r.nextDouble() * Math.PI * 2, out = 0.6 + r.nextDouble() * 2.6;
                    int c = rgb >= 0 ? Fx.mix(col, 0xFFFFFF, r.nextFloat() * 0.6f) : Fx.hue(r.nextFloat());
                    int p = Fx.spawn(Fx.CONFETTI, x, my, z, Math.cos(a) * out, 3.4 + r.nextDouble() * 4.2, Math.sin(a) * out, 0.14f + r.nextFloat() * 0.08f, 1.8f + r.nextFloat() * 1.2f, c, c);
                    Fx.tune(p, 6.5f, 1.7f, (r.nextBoolean() ? 1 : -1) * (6f + r.nextFloat() * 8f), 0f);
                }
                int rockets = amount >= 1.4f ? 3 : amount >= 0.7f ? 2 : 1;
                for (int i = 0; i < rockets; i++) {
                    double a = r.nextDouble() * Math.PI * 2, far = 0.6 + r.nextDouble() * 1.8;
                    Fx.later(now, 140 + i * 230L, Fx.LATER_FIREWORK, x + Math.cos(a) * far, y + h + 2.2 + r.nextDouble() * 1.8, z + Math.sin(a) * far,
                            rgb >= 0 ? Fx.mix(col, Fx.hue(r.nextFloat()), 0.35f) : Fx.hue(r.nextFloat()), amount);
                }
                Fx.ring(Fx.RING_SIMPLE, x, y, z, 2.2f, 0.5f, col, 0xFFFFFF);
            }
            case KILL_SOUL -> {
                int deep = Fx.mix(col, 0x2040C0, 0.55f);
                Fx.ring(Fx.RING_RUNES, x, y, z, 1.1f + w * 0.5f, 1.7f, col, deep);
                Fx.beam(x, y, z, 3.4f + h, 1.5f, col);
                int soul = Fx.spawn(Fx.ORB, x, my, z, 0, 1.25, 0, 0.26f, 2.3f, 0xFFFFFF, col);
                Fx.tune(soul, -0.35f, 0.1f, 0f, -0.35f);
                int n = Math.round(16 * amount);
                for (int i = 0; i < n; i++) {
                    double a = r.nextDouble() * Math.PI * 2, rad = 0.15 + r.nextDouble() * 0.4;
                    int p = Fx.spawn(Fx.SPECK, x + Math.cos(a) * rad, y + r.nextDouble() * h, z + Math.sin(a) * rad, Math.cos(a + 1.6) * 0.5, 0.5 + r.nextDouble() * 1.3, Math.sin(a + 1.6) * 0.5,
                            0.07f + r.nextFloat() * 0.06f, 1.2f + r.nextFloat() * 1.1f, col, deep);
                    Fx.tune(p, -0.4f, 0.5f, 0f, -0.5f);
                }
            }
            case KILL_SHOCK -> {
                float size = 3.6f + w;
                Fx.flash(x, y + 0.3, z, 2.6f, 0.22f, Fx.mix(col, 0xFFFFFF, 0.6f));
                Fx.ring(Fx.RING_SHOCK, x, y, z, size, 0.65f, col, Fx.mix(col, 0xFFFFFF, 0.5f));
                Fx.later(now, 130, Fx.LATER_RING, x, y, z, Fx.mix(col, 0xFFFFFF, 0.4f), size / 1.6f * 0.7f);
                Fx.later(now, 260, Fx.LATER_RING, x, y, z, col, size / 1.6f * 0.45f);
                int n = Math.round(22 * amount);
                for (int i = 0; i < n; i++) {
                    double a = Math.PI * 2 * i / n + r.nextDouble() * 0.2, speed = 5 + r.nextDouble() * 3.5;
                    int p = Fx.spawn(Fx.STREAK, x, y + 0.12, z, Math.cos(a) * speed, 0.3 + r.nextDouble() * 1.2, Math.sin(a) * speed, 0.09f, 0.4f + r.nextFloat() * 0.25f, 0xFFFFFF, col);
                    Fx.tune(p, 2.5f, 2.6f, 0f, 0f);
                }
            }
            case KILL_PIXELS -> {
                int n = Math.round(64 * amount);
                // an even grid of little cubes filling what died, in its own colours
                int side = Math.max(2, (int) Math.round(Math.cbrt(n * w / h)));
                int rows = Math.max(2, n / (side * side));
                for (int iy = 0; iy < rows; iy++) {
                    for (int ix = 0; ix < side; ix++) {
                        for (int iz = 0; iz < side; iz++) {
                            double ox = ((ix + 0.5) / side - 0.5) * w, oz = ((iz + 0.5) / side - 0.5) * w, oy = (iy + 0.5) / rows * h;
                            int c = rgb >= 0 ? Fx.mix(col, 0xFFFFFF, r.nextFloat() * 0.4f) : Fx.mix((ix + iy + iz) % 2 == 0 ? c0 : c1, 0xFFFFFF, r.nextFloat() * 0.18f);
                            float delay = (float) (oy / h) * 0.25f;
                            int p = Fx.spawn(Fx.PIXEL, x + ox, y + oy, z + oz, ox * (1.2 + r.nextDouble()), 0.4 + r.nextDouble() * 1.4 + delay * 2, oz * (1.2 + r.nextDouble()),
                                    Math.max(0.06f, Math.min(0.16f, w / side * 0.8f)), 0.7f + r.nextFloat() * 0.7f + delay, c, Fx.mix(c, 0xFFFFFF, 0.5f));
                            Fx.tune(p, -1.6f, 0.8f, 0f, -0.75f);
                        }
                    }
                }
                Fx.flash(x, my, z, 1.2f + w, 0.2f, 0xFFFFFF);
            }
            default -> { // KILL_COINS
                Fx.flash(x, y + 0.4, z, 2f, 0.25f, Fx.mix(col, 0xFFFFFF, 0.4f));
                int n = Math.round(26 * amount);
                for (int i = 0; i < n; i++) {
                    double a = r.nextDouble() * Math.PI * 2, out = 0.4 + r.nextDouble() * 1.9;
                    int p = Fx.spawn(Fx.COIN, x, y + h * 0.4, z, Math.cos(a) * out, 5 + r.nextDouble() * 3.6, Math.sin(a) * out, 0.2f + r.nextFloat() * 0.06f, 1.7f + r.nextFloat() * 0.9f, col, col);
                    Fx.tune(p, 15f, 0.25f, (r.nextBoolean() ? 1 : -1) * (9f + r.nextFloat() * 7f), 0f);
                    Fx.floor(p, y + 0.11);
                }
                stars(r, x, y + h * 0.6, z, Math.round(8 * amount), 0xFFFFFF, col, 2.6f);
                Fx.ring(Fx.RING_SIMPLE, x, y, z, 1.8f, 0.45f, col, 0xFFFFFF);
            }
        }
        return style;
    }

    private static void stars(Random r, double x, double y, double z, int n, int c0, int c1, float speed) {
        for (int i = 0; i < n; i++) {
            double u = r.nextDouble() * 2 - 1, a = r.nextDouble() * Math.PI * 2, s = Math.sqrt(1 - u * u), v = speed * (0.5 + r.nextDouble() * 0.6);
            int p = Fx.spawn(Fx.STAR, x, y, z, Math.cos(a) * s * v, u * v + 0.6, Math.sin(a) * s * v, 0.1f + r.nextFloat() * 0.07f, 0.55f + r.nextFloat() * 0.4f, c0, c1);
            Fx.tune(p, 2.2f, 2.4f, (r.nextFloat() - 0.5f) * 5f, -0.3f);
        }
    }

    // ───────────── hit effects ─────────────

    /** „Efekty trafienia”: option ids in the order of the choice. */
    public static final String[] HITS = {"hit_stars", "hit_sparks", "hit_slashes", "hit_hearts", "hit_snow", "hit_notes", "hit_zaps", "hit_pixels"};
    public static final int HIT_STARS = 0, HIT_SPARKS = 1, HIT_SLASHES = 2, HIT_HEARTS = 3, HIT_SNOW = 4, HIT_NOTES = 5, HIT_ZAPS = 6, HIT_PIXELS = 7;
    static final int[] HIT_COLORS = {0xFFE27A, 0xFF9A3A, 0xFFFFFF, 0xFF5C8A, 0xCDEBFF, 0x7CF0A0, 0x9FD2FF, 0xFF4A4A};

    /**
     * Plays hit effect `style` at the spot the player's hit landed. (dx, dy, dz): from that spot toward the player –
     * the specks fly a little that way so they are seen. A critical hit bursts more than twice as much. rgb: the
     * player's colour or -1 for the effect's own.
     */
    public static void hit(int style, double x, double y, double z, double dx, double dy, double dz, boolean crit, float amount, int rgb) {
        Random r = Fx.random();
        style = Math.max(0, Math.min(HITS.length - 1, style));
        amount = Math.max(0.25f, Math.min(3f, amount)) * (crit ? 2.3f : 1f);
        int col = rgb >= 0 ? rgb & 0xFFFFFF : HIT_COLORS[style];
        double len = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (len > 1e-6) {
            dx /= len;
            dy /= len;
            dz /= len;
        }
        if (crit) {
            Fx.flash(x, y, z, 1.25f, 0.18f, Fx.mix(col, 0xFFFFFF, 0.6f));
            int ring = Fx.spawn(Fx.RINGLET, x, y, z, 0, 0, 0, 0.16f, 0.32f, 0xFFFFFF, col);
            Fx.tune(ring, 0f, 0f, 0f, 4.5f);
        }
        switch (style) {
            case HIT_SPARKS -> {
                int n = Math.round(9 * amount);
                for (int i = 0; i < n; i++) {
                    double speed = 3.5 + r.nextDouble() * 4.5;
                    int p = Fx.spawn(Fx.STREAK, x, y, z, around(r, dx) * speed, around(r, dy) * speed + 1.2, around(r, dz) * speed, 0.07f + r.nextFloat() * 0.03f, 0.3f + r.nextFloat() * 0.3f,
                            Fx.mix(col, 0xFFFFFF, 0.6f), rgb >= 0 ? col : 0xFF3B1F);
                    Fx.tune(p, 11f, 1.4f, 0f, 0f);
                }
            }
            case HIT_SLASHES -> {
                int n = crit ? 3 : Math.max(1, Math.round(amount));
                for (int i = 0; i < n; i++) {
                    Fx.spawn(Fx.SLASH, x + (r.nextDouble() - 0.5) * 0.25, y + (r.nextDouble() - 0.5) * 0.25, z + (r.nextDouble() - 0.5) * 0.25, 0, 0, 0,
                            0.5f + r.nextFloat() * 0.3f + (crit ? 0.2f : 0f), 0.26f + i * 0.05f, col, Fx.mix(col, 0xFFFFFF, 0.3f));
                }
                int sparks = Math.round(4 * amount);
                for (int i = 0; i < sparks; i++) {
                    double speed = 2.5 + r.nextDouble() * 3;
                    int p = Fx.spawn(Fx.STREAK, x, y, z, around(r, dx) * speed, around(r, dy) * speed + 0.8, around(r, dz) * speed, 0.06f, 0.25f + r.nextFloat() * 0.2f, 0xFFFFFF, col);
                    Fx.tune(p, 9f, 1.5f, 0f, 0f);
                }
            }
            case HIT_HEARTS -> {
                int n = Math.round(4 * amount);
                for (int i = 0; i < n; i++) {
                    int p = Fx.spawn(Fx.HEART, x + (r.nextDouble() - 0.5) * 0.4, y + (r.nextDouble() - 0.5) * 0.3, z + (r.nextDouble() - 0.5) * 0.4, around(r, dx) * 0.9, 0.9 + r.nextDouble() * 0.9, around(r, dz) * 0.9,
                            0.2f + r.nextFloat() * 0.1f, 0.7f + r.nextFloat() * 0.4f, Fx.mix(col, 0xFFFFFF, r.nextFloat() * 0.3f), col);
                    Fx.tune(p, -0.4f, 1.4f, 0f, 0.2f);
                }
            }
            case HIT_SNOW -> {
                int n = Math.round(8 * amount);
                for (int i = 0; i < n; i++) {
                    double speed = 1.2 + r.nextDouble() * 2;
                    int p = Fx.spawn(Fx.FLAKE, x, y, z, around(r, dx) * speed, around(r, dy) * speed + 0.9, around(r, dz) * speed, 0.09f + r.nextFloat() * 0.07f, 0.7f + r.nextFloat() * 0.6f, 0xFFFFFF, col);
                    Fx.tune(p, 2.4f, 2.2f, (r.nextFloat() - 0.5f) * 6f, 0f);
                }
            }
            case HIT_NOTES -> {
                int n = Math.round(4 * amount);
                for (int i = 0; i < n; i++) {
                    int c = rgb >= 0 ? Fx.mix(col, 0xFFFFFF, r.nextFloat() * 0.4f) : Fx.hue(r.nextFloat());
                    int p = Fx.spawn(Fx.NOTE, x + (r.nextDouble() - 0.5) * 0.4, y + (r.nextDouble() - 0.5) * 0.3, z + (r.nextDouble() - 0.5) * 0.4, around(r, dx) * 0.8, 1 + r.nextDouble() * 0.9, around(r, dz) * 0.8,
                            0.22f + r.nextFloat() * 0.08f, 0.75f + r.nextFloat() * 0.4f, c, c);
                    Fx.tune(p, -0.3f, 1.2f, 0f, 0.1f);
                }
            }
            case HIT_ZAPS -> {
                int n = Math.round(5 * amount);
                for (int i = 0; i < n; i++) {
                    Fx.spawn(Fx.ZAP, x, y, z, 0, 0, 0, 0.35f + r.nextFloat() * 0.45f + (crit ? 0.2f : 0f), 0.16f + r.nextFloat() * 0.2f, col, 0xFFFFFF);
                }
                if (!crit) Fx.flash(x, y, z, 0.6f, 0.12f, col);
            }
            case HIT_PIXELS -> {
                int n = Math.round(10 * amount);
                for (int i = 0; i < n; i++) {
                    double speed = 1.8 + r.nextDouble() * 2.8;
                    int c = Fx.mix(col, 0x000000, r.nextFloat() * 0.35f);
                    int p = Fx.spawn(Fx.PIXEL, x, y, z, around(r, dx) * speed, around(r, dy) * speed + 1.6, around(r, dz) * speed, 0.07f + r.nextFloat() * 0.05f, 0.5f + r.nextFloat() * 0.4f, c, c);
                    Fx.tune(p, 10f, 1f, 0f, -0.4f);
                }
            }
            default -> stars(r, x, y, z, Math.round(7 * amount), 0xFFFFFF, col, 2.4f); // HIT_STARS
        }
    }

    /** A direction near `d` (one axis): mostly random, leaning toward the player. */
    private static double around(Random r, double d) {
        return (r.nextDouble() * 2 - 1) * 0.85 + d * 0.45;
    }

    // ───────────── the jump ring ─────────────

    public static final String[] RINGS = {"ring_simple", "ring_double", "ring_shock", "ring_runes"};

    /** „Krąg skoku”: a ring on the ground under the feet at (x, y, z); `landing` draws it softer and smaller. */
    public static void jump(int style, double x, double y, double z, float size, int rgb, int rgb2, boolean sparks, boolean landing) {
        Random r = Fx.random();
        style = Math.max(0, Math.min(RINGS.length - 1, style));
        float radius = (style == Fx.RING_RUNES ? 0.95f : 1.25f) * size * (landing ? 0.8f : 1f);
        float life = style == Fx.RING_RUNES ? 0.9f : landing ? 0.4f : 0.5f;
        Fx.ring(style, x, y + 0.01, z, radius, life, rgb, rgb2);
        if (!sparks) return;
        int n = landing ? 5 : 8;
        for (int i = 0; i < n; i++) {
            double a = Math.PI * 2 * i / n + r.nextDouble() * 0.5, rad = radius * (0.35 + r.nextDouble() * 0.3);
            int p = Fx.spawn(Fx.SPECK, x + Math.cos(a) * rad, y + 0.05, z + Math.sin(a) * rad, Math.cos(a) * 0.9, landing ? 0.5 + r.nextDouble() * 0.6 : 1.1 + r.nextDouble() * 1.3, Math.sin(a) * 0.9,
                    0.06f + r.nextFloat() * 0.04f, 0.45f + r.nextFloat() * 0.35f, Fx.mix(rgb, 0xFFFFFF, 0.5f), rgb2);
            Fx.tune(p, 1.2f, 1.6f, 0f, -0.5f);
        }
    }

    // ───────────── the dissolve ─────────────

    private static final Map<String, int[]> MOB_COLORS = new HashMap<>();
    private static final int[] PLAIN = {0xD8D8D8, 0x8A8A8A};

    private static void mob(int c0, int c1, String... ids) {
        int[] c = {c0, c1};
        for (String id : ids) MOB_COLORS.put(id, c);
    }

    static {
        mob(0x4C7A3A, 0x2F5FA8, "zombie", "zombie_villager", "giant");
        mob(0x8C7A55, 0x5E5340, "husk");
        mob(0x56B8A6, 0x2F6E75, "drowned");
        mob(0xC8C8C8, 0x8E8E8E, "skeleton", "skeleton_horse", "bogged");
        mob(0x7E9AA5, 0x55707A, "stray");
        mob(0x2A2A2A, 0x555555, "wither_skeleton", "wither");
        mob(0x4DB84D, 0x1F6B1F, "creeper");
        mob(0x3B2F2A, 0xA01010, "spider", "cave_spider");
        mob(0x161616, 0xCC66FF, "enderman", "endermite", "ender_dragon", "shulker");
        mob(0xF0A5A2, 0xD98580, "pig");
        mob(0x4A3222, 0xE8E8E8, "cow", "panda");
        mob(0xA01E1E, 0xD8D8D8, "mooshroom");
        mob(0xEDEDED, 0xC9B79A, "sheep", "goat", "polar_bear", "snow_golem");
        mob(0xFFFFFF, 0xD03A2B, "chicken");
        mob(0x7BC96F, 0x4E9A45, "slime", "frog", "turtle");
        mob(0xFF8A1A, 0x5A1206, "magma_cube", "strider");
        mob(0xFFC83A, 0xFF7A1A, "blaze");
        mob(0xF2F2F2, 0xC8C8C8, "ghast", "happy_ghast");
        mob(0x4A2E6B, 0x2F7A3A, "witch");
        mob(0xBD8B72, 0x5B3A29, "villager", "wandering_trader");
        mob(0xDADADA, 0x74A04A, "iron_golem");
        mob(0xE8A074, 0x8A4B2A, "piglin", "piglin_brute", "hoglin");
        mob(0xD98C8C, 0x6B8F4E, "zombified_piglin", "zoglin");
        mob(0x4A5FA8, 0x8FA0D8, "phantom", "vex", "allay");
        mob(0x5F8F86, 0xE07A3A, "guardian", "elder_guardian");
        mob(0x2A4466, 0x4A6A90, "squid", "dolphin");
        mob(0x49E8D0, 0x2A6A70, "glow_squid", "warden");
        mob(0x4A3A2E, 0x2A2019, "bat", "ravager");
        mob(0xD8D8D8, 0xA8A098, "wolf", "cat", "ocelot", "rabbit", "llama", "trader_llama");
        mob(0xE8843A, 0xFFFFFF, "fox", "tropical_fish", "salmon", "cod", "pufferfish");
        mob(0xFFD23A, 0x3A2A10, "bee");
        mob(0x8A5A32, 0x4A2E18, "horse", "donkey", "mule", "camel", "sniffer", "armadillo");
        mob(0xF2A0C8, 0xFFD6E8, "axolotl");
        mob(0x8A8F96, 0x5A5F66, "silverfish", "pillager", "vindicator", "evoker", "illusioner");
        mob(0x9FC8E8, 0x5A8AC0, "breeze");
        mob(0x6B6B6B, 0xE87A2A, "creaking");
        mob(0xC68C6B, 0x3A6EA5, "player");
    }

    /** The two main colours of a mob by the game's id ("zombie"); grey for one this table does not know. */
    public static int[] colors(String type) {
        int[] c = type == null ? null : MOB_COLORS.get(type);
        return c != null ? c : PLAIN;
    }

    /**
     * „Rozpad”, one tick of a dying mob: specks in its colours leave its body and rise. `progress` 0 … 1 through the
     * death; amount 0.5 … 2.
     */
    public static void dissolve(double x, double y, double z, float w, float h, int c0, int c1, float amount, float progress) {
        Random r = Fx.random();
        w = Math.max(0.3f, Math.min(4f, w));
        h = Math.max(0.3f, Math.min(5f, h));
        // more as it goes, and more for a bigger body
        int n = Math.round((3f + 5f * progress) * Math.max(0.25f, Math.min(2f, amount)) * Math.min(2.5f, 0.6f + w * h * 0.5f));
        for (int i = 0; i < n; i++) {
            double ox = (r.nextDouble() - 0.5) * w, oz = (r.nextDouble() - 0.5) * w, oy = r.nextDouble() * h;
            int c = Fx.mix(r.nextBoolean() ? c0 : c1, 0xFFFFFF, r.nextFloat() * 0.2f);
            boolean glow = i % 4 == 3;
            int p = Fx.spawn(glow ? Fx.SPECK : Fx.PIXEL, x + ox, y + oy, z + oz, ox * 0.6, 0.5 + r.nextDouble() * 1.2, oz * 0.6,
                    glow ? 0.06f + r.nextFloat() * 0.04f : 0.07f + r.nextFloat() * 0.06f, 0.8f + r.nextFloat() * 0.8f, c, Fx.mix(c, 0xFFFFFF, 0.55f));
            Fx.tune(p, -1.1f, 0.7f, 0f, -0.7f);
        }
    }

    // ───────────── the specks of a mood ─────────────

    /** What a mood lets fall or rise round the player („Klimaty”). */
    public static final int AIR_NONE = 0, AIR_EMBERS = 1, AIR_PETALS = 2, AIR_SNOW = 3, AIR_NEON = 4, AIR_DREAM = 5, AIR_BUBBLES = 6, AIR_ASH = 7, AIR_FIREFLIES = 8;

    /** One tick of a mood's specks round the camera; density 0 … 2. At most about 200 of them are alive at once. */
    public static void air(int kind, double cx, double cy, double cz, float density) {
        if (kind <= AIR_NONE || density <= 0.01f) return;
        Random r = Fx.random();
        // leave room for the kill and hit effects
        if (Fx.particles() > Fx.MAX_PARTICLES - 160) return;
        float rate = 2.4f * Math.min(2f, density);
        int n = (int) rate + (r.nextFloat() < rate - (int) rate ? 1 : 0);
        for (int i = 0; i < n; i++) {
            double x = cx + (r.nextDouble() * 2 - 1) * 13, z = cz + (r.nextDouble() * 2 - 1) * 13, y;
            int p;
            switch (kind) {
                case AIR_EMBERS -> {
                    y = cy + 2 + r.nextDouble() * 8;
                    p = Fx.spawn(r.nextInt(5) == 0 ? Fx.STREAK : Fx.SPECK, x, y, z, 0.4 + r.nextDouble() * 0.6, -(0.7 + r.nextDouble() * 1.1), (r.nextDouble() - 0.5) * 0.6,
                            0.05f + r.nextFloat() * 0.05f, 3f + r.nextFloat() * 1.5f, r.nextBoolean() ? 0xFFB03A : 0xFF6A1F, 0xC81E0A);
                    Fx.tune(p, 0.15f, 0.1f, 0f, -0.4f);
                }
                case AIR_PETALS -> {
                    y = cy + 2 + r.nextDouble() * 7;
                    p = Fx.spawn(Fx.PETAL, x, y, z, 0.5 + r.nextDouble() * 0.5, -(0.5 + r.nextDouble() * 0.5), (r.nextDouble() - 0.5) * 0.5,
                            0.13f + r.nextFloat() * 0.07f, 3.4f + r.nextFloat() * 1.4f, r.nextBoolean() ? 0xFFC1DC : 0xFF9CC6, 0xFFE3EF);
                    Fx.tune(p, 0.1f, 0.15f, (r.nextBoolean() ? 1 : -1) * (1.2f + r.nextFloat() * 1.6f), 0f);
                }
                case AIR_SNOW -> {
                    y = cy + 2 + r.nextDouble() * 8;
                    p = Fx.spawn(Fx.FLAKE, x, y, z, (r.nextDouble() - 0.5) * 0.5, -(0.7 + r.nextDouble() * 0.6), (r.nextDouble() - 0.5) * 0.5,
                            0.05f + r.nextFloat() * 0.05f, 3.2f + r.nextFloat() * 1.4f, 0xFFFFFF, 0xCFE8FF);
                    Fx.tune(p, 0.05f, 0.1f, (r.nextFloat() - 0.5f) * 2f, 0f);
                }
                case AIR_NEON -> {
                    y = cy - 3 + r.nextDouble() * 6;
                    int c = r.nextBoolean() ? 0x3AF0FF : 0xFF3AD8;
                    p = Fx.spawn(Fx.PIXEL, x, y, z, 0, 0.5 + r.nextDouble() * 0.9, 0, 0.05f + r.nextFloat() * 0.04f, 2.4f + r.nextFloat() * 1.4f, c, c);
                    Fx.tune(p, 0f, 0f, 0f, -0.3f);
                }
                case AIR_DREAM -> {
                    y = cy - 2 + r.nextDouble() * 7;
                    p = Fx.spawn(Fx.STAR, x, y, z, (r.nextDouble() - 0.5) * 0.25, 0.1 + r.nextDouble() * 0.25, (r.nextDouble() - 0.5) * 0.25,
                            0.06f + r.nextFloat() * 0.05f, 2.6f + r.nextFloat() * 1.6f, 0xFFFFFF, r.nextBoolean() ? 0xFFC8F0 : 0xC8D8FF);
                    Fx.tune(p, 0f, 0f, (r.nextFloat() - 0.5f) * 1.2f, 0f);
                }
                case AIR_BUBBLES -> {
                    y = cy - 3 + r.nextDouble() * 5;
                    p = Fx.spawn(Fx.RINGLET, x, y, z, (r.nextDouble() - 0.5) * 0.2, 0.5 + r.nextDouble() * 0.7, (r.nextDouble() - 0.5) * 0.2,
                            0.05f + r.nextFloat() * 0.06f, 3f + r.nextFloat() * 1.5f, 0xCFF6FF, 0x5AC8FF);
                    Fx.tune(p, -0.1f, 0.2f, 0f, 0.3f);
                }
                case AIR_ASH -> {
                    y = cy + 1 + r.nextDouble() * 8;
                    int c = 0x5A5A5A + r.nextInt(0x30) * 0x010101;
                    p = Fx.spawn(Fx.PIXEL, x, y, z, (r.nextDouble() - 0.5) * 0.4, -(0.25 + r.nextDouble() * 0.35), (r.nextDouble() - 0.5) * 0.4, 0.04f + r.nextFloat() * 0.03f, 3.5f + r.nextFloat() * 1.5f, c, c);
                    Fx.tune(p, 0f, 0.05f, 0f, 0f);
                }
                default -> { // AIR_FIREFLIES
                    y = cy - 2 + r.nextDouble() * 5;
                    p = Fx.spawn(Fx.SPECK, x, y, z, (r.nextDouble() - 0.5) * 0.7, (r.nextDouble() - 0.5) * 0.3, (r.nextDouble() - 0.5) * 0.7,
                            0.05f + r.nextFloat() * 0.03f, 2.8f + r.nextFloat() * 1.6f, 0xE8FF7A, 0x9CFF5A);
                    Fx.tune(p, 0f, 0.3f, 0f, 0f);
                }
            }
        }
    }
}
