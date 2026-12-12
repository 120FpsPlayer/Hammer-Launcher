package pl.hammershop.client.core;

import java.util.Random;

/**
 * The skies of the "Niebo" module: our own looks drawn instead of the game's sky – a galaxy, an aurora, hellfire, a
 * sunset, a black hole … Everything is plain coloured geometry: a dome around the camera (vertex colours) plus stars,
 * suns, moons, planets, rings and ribbons on top. The game version only draws the quads this class writes into a
 * {@link Frame} (directions on a unit sphere, scaled to a distance behind the terrain) and asks {@link #fog} for the
 * colour the horizon and the distant terrain should fade to.
 *
 * <p>Directions: x east, y up, z south (the game's own). Azimuth 0 = north, 90 = east, 180 = south, 270 = west.
 */
public final class Skies {
    /** Option ids, in the order of the picker. The first {@link #FREE} are for everyone, the rest need Hammer+. */
    public static final String[] IDS = {
            "sky_blue", "sky_sunset", "sky_starry", "sky_galaxy", "sky_aurora", "sky_hellfire",
            "sky_space", "sky_blackhole", "sky_eclipse", "sky_retro", "sky_nebula", "sky_bloodmoon",
            "sky_golden", "sky_dawn", "sky_pastel", "sky_icy", "sky_storm", "sky_toxic",
            "sky_ocean", "sky_alien", "sky_rainbow", "sky_cherry", "sky_amethyst", "sky_neon",
    };
    public static final int FREE = 6;

    /** Dome: azimuth segments and the elevations (degrees) of its rings – denser near the horizon. */
    static final int SEGMENTS = 72;
    static final float[] RINGS = {-90, -40, -16, -8, -4, -1, 1, 3, 5, 7.5f, 10, 13, 16.5f, 20, 24.5f, 29, 35, 42, 50, 59, 68, 78, 90};
    /** The ring at 1° – the horizon the fog fades to – and the lowest ring with a colour of its own (-1°). */
    static final int HORIZON_RING = 6, LOW_RING = 5;
    /**
     * Everything is written back to front and the game draws it in that order (the preview pictures too). Newer games
     * sort translucent quads by the distance of the middle of their vertices 0 and 2 before drawing them, so every
     * quad is scaled (towards or away from the eye: it looks the same) until that middle lies a little nearer than the
     * one before ({@link #QUAD_STEP}), and everything after the dome a bit nearer still ({@link #AFTER_DOME}).
     */
    static final float AFTER_DOME = 0.985f, QUAD_STEP = 1e-6f;

    private Skies() {
    }

    public static int index(String id) {
        for (int i = 0; i < IDS.length; i++) if (IDS[i].equals(id)) return i;
        return -1;
    }

    /** What one frame of a sky is made of: quads, four vertices each. */
    public static final class Frame {
        /** x, y, z of every vertex: a direction (≈ unit length) – the game multiplies it by the dome's distance. */
        public float[] xyz = new float[3 * 16384];
        public int[] argb = new int[16384];
        public int vertices;
        /** The first vertex after the dome (everything before it is the dome). */
        int domeEnd = Integer.MAX_VALUE;
        /** The horizon ring of this frame (RGB per segment), for {@link #fog}. */
        final int[] horizon = new int[SEGMENTS + 1];
        boolean hasHorizon;

        void begin() {
            vertices = 0;
            domeEnd = Integer.MAX_VALUE;
        }

        void ensure(int more) {
            if (vertices + more <= argb.length) return;
            int n = Math.max(argb.length * 2, vertices + more);
            argb = java.util.Arrays.copyOf(argb, n);
            xyz = java.util.Arrays.copyOf(xyz, n * 3);
        }

        void vertex(double x, double y, double z, int c) {
            int i = vertices % 4 * 3;
            quad[i] = x;
            quad[i + 1] = y;
            quad[i + 2] = z;
            argb[vertices++] = c;
            if (vertices % 4 == 0) place();
        }

        private final double[] quad = new double[12];

        /** Writes the finished quad, scaled so the game's sort key (the middle of vertices 0 and 2) keeps our order. */
        private void place() {
            int first = vertices - 4;
            double want = first < domeEnd ? 1.0 - (first >> 2) * QUAD_STEP : AFTER_DOME - ((first - domeEnd) >> 2) * QUAD_STEP;
            double mx = (quad[0] + quad[6]) / 2, my = (quad[1] + quad[7]) / 2, mz = (quad[2] + quad[8]) / 2;
            double mid = Math.sqrt(mx * mx + my * my + mz * mz);
            double k = mid > 1e-6 ? want / mid : want;
            for (int j = 0; j < 12; j++) xyz[first * 3 + j] = (float) (quad[j] * k);
        }
    }

    /** What changes from frame to frame: time, where the sun is, rain. */
    static final class Ctx {
        double t;
        /** The sun's direction (follows the time of day). */
        double sx, sy, sz;
        /** The angle the night sky has turned by (radians, around the north–south axis like the sun). */
        double turn;
        /** 0 at night … 1 by day (like the game's own sky darkening). */
        float day;
        float rain;
        /** Day skies get dark at night and show stars (the module's switch). */
        boolean darkenAtNight;
    }

    // ───────────── public entry points ─────────────

    private static final Ctx CTX = new Ctx();
    private static final DomeCache CACHE = new DomeCache();

    /**
     * Writes one frame of the sky `id` into `out`. seconds: a steady clock (animations); timeOfDay: the game's own
     * 0 … 1 (0 = noon, 0.5 = midnight); rain 0 … 1. Returns false for an unknown sky.
     */
    public static boolean frame(String id, double seconds, float timeOfDay, float rain, boolean darkenAtNight, Frame out) {
        int sky = index(id);
        if (sky < 0) return false;
        Ctx c = ctx(seconds, timeOfDay, rain, darkenAtNight);
        out.begin();
        CACHE.dome(sky, c, out);
        extras(sky, c, out);
        return true;
    }

    private static Ctx ctx(double seconds, float timeOfDay, float rain, boolean darkenAtNight) {
        Ctx c = CTX;
        c.t = seconds;
        double a = timeOfDay * Math.PI * 2;
        c.sx = -Math.sin(a);
        c.sy = Math.cos(a);
        c.sz = 0;
        c.turn = a;
        c.day = clamp((float) Math.cos(a) * 2f + 0.5f, 0f, 1f);
        c.rain = clamp(rain, 0f, 1f);
        c.darkenAtNight = darkenAtNight;
        return c;
    }

    /** How many meteors „Efekty na niebie” shows: off, now and then, often, a shower. */
    private static final double[] METEOR_PERIOD = {0, 14, 6, 2.2};
    private static final int[] METEOR_LANES = {0, 1, 1, 3};

    /**
     * „Efekty na niebie” of one frame, written after what `out` holds (fresh: start an empty frame – over the game's
     * own sky): shooting stars at night (meteors: 0 off … 3 a shower), a rainbow opposite the sun (rainbow 0 … 1, by
     * day) and an aurora (aurora 0 … 1, at night). Returns false when nothing was written.
     */
    public static boolean effects(Frame out, boolean fresh, double seconds, float timeOfDay, float rain, int meteors, float rainbow, float aurora) {
        Ctx c = ctx(seconds, timeOfDay, rain, true);
        if (fresh) out.begin();
        int before = out.vertices;
        float night = (1f - c.day) * (1f - c.rain);
        if (aurora > 0.01f && night > 0.02f) aurora(out, c, aurora * night * 0.85f);
        int m = Math.max(0, Math.min(METEOR_PERIOD.length - 1, meteors));
        if (m > 0 && night > 0.2f) {
            for (int lane = 0; lane < METEOR_LANES[m]; lane++) meteor(out, c, METEOR_PERIOD[m], 9101 + lane * 37, lane * 0.73, night);
        }
        if (rainbow > 0.01f && c.day > 0.05f) {
            // opposite the sun, low enough that the arc stands well above the horizon whatever the hour
            double az = c.sx > 0 ? 270 : 90;
            double sunEl = Math.toDegrees(Math.asin(clamp((float) c.sy, -1f, 1f)));
            rainbow(out, rainbow * c.day * (1f - c.rain * 0.5f), az, -Math.max(4, Math.min(14, sunEl)));
        }
        return out.vertices > before;
    }

    /** A meteor with a glowing head now and then (period: seconds between two, offset: shifts the lane in time). */
    private static void meteor(Frame f, Ctx c, double period, int seed, double offset, float bright) {
        double t = c.t + offset * period;
        long slot = (long) Math.floor(t / period);
        Random r = new Random(slot * 131L + seed);
        double start = slot * period + r.nextDouble() * Math.max(0.5, period - 1.3);
        double length = 0.7 + r.nextDouble() * 0.5;
        double p = (t - start) / length;
        if (p < 0 || p > 1) return;
        double[] a = dir(r.nextDouble() * 360, 38 + r.nextDouble() * 40);
        double[] b = dir(Math.toDegrees(Math.atan2(a[0], -a[2])) + (r.nextBoolean() ? 1 : -1) * (22 + r.nextDouble() * 22), 12 + r.nextDouble() * 18);
        double h0 = Math.max(0, p - 0.4), h1 = p;
        double[] p0 = slerp(a, b, h0), p1 = slerp(a, b, h1);
        float fade = (float) Math.sin(p * Math.PI) * bright;
        int warm = r.nextInt(4) == 0 ? 0xFFE2B0 : 0xE8F0FF;
        streak(f, p0, p1, 0.0045, argb(0, warm), argb(fade * 0.9f, warm));
        billboard(f, p1[0], p1[1], p1[2], 0.006, argb(fade, 0xFFFFFF));
        billboard(f, p1[0], p1[1], p1[2], 0.016, argb(fade * 0.25f, warm));
    }

    /**
     * The colour (RGB) the fog and the far terrain should fade to when looking along (lookX, lookZ): the horizon of
     * the last frame in that direction. -1 before any frame.
     */
    public static int fog(Frame f, double lookX, double lookZ) {
        if (f == null || !f.hasHorizon) return -1;
        double az = Math.toDegrees(Math.atan2(lookX, -lookZ));
        if (az < 0) az += 360;
        double s = az / 360.0 * SEGMENTS;
        int i = (int) Math.floor(s);
        float w = (float) (s - i);
        return mixRgb(f.horizon[i % (SEGMENTS + 1)], f.horizon[Math.min(SEGMENTS, i + 1)], w);
    }

    // ───────────── the dome ─────────────

    /** Directions of the dome's grid (static) and its colours (recomputed only when the look changes). */
    private static final class DomeCache {
        final float[] gx = new float[RINGS.length * (SEGMENTS + 1)];
        final float[] gy = new float[gx.length];
        final float[] gz = new float[gx.length];
        final int[] col = new int[gx.length];
        long key = Long.MIN_VALUE;

        DomeCache() {
            for (int r = 0; r < RINGS.length; r++) {
                double el = Math.toRadians(RINGS[r]);
                for (int s = 0; s <= SEGMENTS; s++) {
                    double az = Math.toRadians(s * 360.0 / SEGMENTS);
                    int i = r * (SEGMENTS + 1) + s;
                    gx[i] = (float) (Math.cos(el) * Math.sin(az));
                    gy[i] = (float) Math.sin(el);
                    gz[i] = (float) (-Math.cos(el) * Math.cos(az));
                }
            }
        }

        void dome(int sky, Ctx c, Frame out) {
            long key = sky;
            key = key * 131 + Math.round(c.day * 48);
            key = key * 131 + Math.round(c.rain * 16);
            key = key * 3 + (c.darkenAtNight ? 1 : 0);
            if (sunOnDome(sky)) key = key * 1031 + Math.round(Math.atan2(c.sx, c.sy) * 160);
            if (animatedDome(sky)) key = key * 100003 + (long) Math.floor(c.t * 10);
            if (key != this.key) {
                this.key = key;
                float[] rgb = new float[3];
                for (int i = LOW_RING * (SEGMENTS + 1); i < col.length; i++) {
                    domeColor(sky, gx[i], gy[i], gz[i], c, rgb);
                    finish(sky, c, rgb, gy[i]);
                    col[i] = argb(1f, rgb);
                }
                // below the horizon: the colour at -1°, a little darker further down – solid all the way, so nothing
                // of the game's own sky (its sunset glow, its dark lower half) ever shows through
                for (int r = 0; r < LOW_RING; r++) {
                    float dark = 1f - 0.3f * Math.min(1f, -RINGS[r] / 40f);
                    for (int s = 0; s <= SEGMENTS; s++) {
                        int low = col[LOW_RING * (SEGMENTS + 1) + s];
                        rgb[0] = (low >> 16 & 255) / 255f * dark;
                        rgb[1] = (low >> 8 & 255) / 255f * dark;
                        rgb[2] = (low & 255) / 255f * dark;
                        col[r * (SEGMENTS + 1) + s] = argb(1f, rgb);
                    }
                }
                // the horizon (the ring at 1°) – the fog fades to it
                for (int s = 0; s <= SEGMENTS; s++) out.horizon[s] = col[HORIZON_RING * (SEGMENTS + 1) + s] & 0xFFFFFF;
                out.hasHorizon = true;
            } else if (!out.hasHorizon) {
                for (int s = 0; s <= SEGMENTS; s++) out.horizon[s] = col[HORIZON_RING * (SEGMENTS + 1) + s] & 0xFFFFFF;
                out.hasHorizon = true;
            }
            float flash = flash(sky, c);
            out.ensure((RINGS.length - 1) * SEGMENTS * 4);
            for (int r = 0; r < RINGS.length - 1; r++) {
                for (int s = 0; s < SEGMENTS; s++) {
                    int a = r * (SEGMENTS + 1) + s, b = a + 1, d = a + SEGMENTS + 1, e = d + 1;
                    put(out, a, flash);
                    put(out, b, flash);
                    put(out, e, flash);
                    put(out, d, flash);
                }
            }
            out.domeEnd = out.vertices;
        }

        private void put(Frame out, int i, float flash) {
            int c = col[i];
            if (flash > 0) c = lighten(c, flash);
            out.vertex(gx[i], gy[i], gz[i], c);
        }
    }

    /** Skies whose dome colours follow the moving sun. */
    private static boolean sunOnDome(int sky) {
        return sky == 0;
    }

    /** Skies whose dome itself moves (drifting clouds). */
    private static boolean animatedDome(int sky) {
        return sky == 16 || sky == 5 || sky == 17;
    }

    /** Skies the game's own clouds fit (the day ones and the storm); the night and space ones hide them. */
    public static boolean cloudy(String id) {
        int sky = index(id);
        return sky >= 0 && (daySky(sky) || sky == 16);
    }

    /**
     * The game's time of day (0 = noon, 0.5 = midnight, as the game's own sky has it) for a day time in ticks: the
     * sun lingers a little longer by day, like in the game.
     */
    public static float timeOfDay(double dayTime) {
        double d = dayTime / 24000.0 - 0.25;
        d -= Math.floor(d);
        double e = 0.5 - Math.cos(d * Math.PI) / 2.0;
        return (float) ((d * 2.0 + e) / 3.0);
    }

    /** Day skies: dark at night if the player wants (the time of day is then the game's own). */
    static boolean daySky(int sky) {
        return switch (sky) {
            case 0, 1, 12, 13, 14, 15, 20, 21 -> true;
            default -> false;
        };
    }

    /** Night-time and rain applied to a dome colour. */
    private static void finish(int sky, Ctx c, float[] rgb, float y) {
        if (daySky(sky) && c.darkenAtNight && c.day < 1f) {
            float night = 1f - c.day;
            // a deep blue night that keeps a hint of the sky's own colour, lighter toward the horizon
            float h = 1f - Math.max(0f, y);
            float nr = rgb[0] * 0.09f + 0.012f + 0.03f * h, ng = rgb[1] * 0.09f + 0.02f + 0.04f * h, nb = rgb[2] * 0.12f + 0.06f + 0.07f * h;
            rgb[0] = lerp(rgb[0], nr, night);
            rgb[1] = lerp(rgb[1], ng, night);
            rgb[2] = lerp(rgb[2], nb, night);
        }
        if (c.rain > 0) {
            float grey = (rgb[0] * 0.3f + rgb[1] * 0.59f + rgb[2] * 0.11f);
            float k = c.rain * 0.6f;
            rgb[0] = lerp(rgb[0], grey * 0.7f, k);
            rgb[1] = lerp(rgb[1], grey * 0.72f, k);
            rgb[2] = lerp(rgb[2], grey * 0.78f, k);
        }
    }

    /** The base colour of the dome in direction (x, y, z). */
    static void domeColor(int sky, double x, double y, double z, Ctx c, float[] o) {
        double el = Math.toDegrees(Math.asin(clampD(y, -1, 1)));
        double az = Math.toDegrees(Math.atan2(x, -z));
        switch (sky) {
            case 0 -> { // Błękit: a clear, deep blue day with a warm glow around the real sun
                grad(el, o, -8, 0xA9C9EC, 0, 0xC4E0FF, 6, 0x9BCBFF, 20, 0x5FA0F2, 45, 0x3F7FE3, 90, 0x2E63D0);
                double g = glow(x, y, z, c.sx, c.sy, c.sz, 0.22);
                double low = 1 - Math.min(1, Math.abs(c.sy) * 3); // sunrise / sunset: an orange glow
                addRgb(o, 0xFFF4D6, (float) (g * 0.35));
                addRgb(o, 0x9CC8FF, (float) (glow(x, y, z, c.sx, c.sy, c.sz, 0.7) * 0.12));
                addRgb(o, 0xFF9A4A, (float) (glow(x, y, z, c.sx, c.sy, c.sz, 0.9) * low * 0.6 * (1 - Math.min(1, Math.max(0, el / 35)))));
                wisps(x, y, z, el, o, 0xFFFFFF, 0.28f, 3.0, 0.58, c.t * 0.002);
            }
            case 1 -> { // Zachód słońca: orange at the sun, magenta and purple above, dark blue at the top
                double sun = glow(x, y, z, SUNSET_X, SUNSET_Y, SUNSET_Z, 1.0);
                grad(el, o, -8, 0x6E2C4F, 0, 0xF0766A, 5, 0xE95F79, 14, 0xB84C8E, 30, 0x5B3E94, 55, 0x2B2D6B, 90, 0x161A45);
                float hot = (float) (sun * Math.max(0, 1 - Math.max(0, el) / 30));
                mixRgb(o, 0xFF8A2A, hot * 0.85f);
                addRgb(o, 0xFFD36B, (float) (glow(x, y, z, SUNSET_X, SUNSET_Y, SUNSET_Z, 0.25) * 0.8));
                streaks(x, y, z, el, o, 0xFF9C7A, 0x6A3570, sun, c.t);
            }
            case 2 -> { // Noc gwiaździsta
                grad(el, o, -8, 0x0E1630, 0, 0x22325E, 12, 0x162246, 35, 0x0D1633, 90, 0x060A1A);
                band(x, y, z, o, 0x2A3460, 0.5f, 0.35);
            }
            case 3 -> { // Galaktyka
                grad(el, o, -8, 0x1A0B33, 0, 0x2A1450, 20, 0x170A33, 60, 0x0B0620, 90, 0x07041A);
                galaxy(x, y, z, o);
            }
            case 4 -> { // Zorza polarna: dark teal night, a green glow over the north
                grad(el, o, -8, 0x0A1E26, 0, 0x123C46, 10, 0x0C2A36, 30, 0x081A2A, 90, 0x040914);
                double north = Math.max(0, -z) * Math.max(0, 1 - el / 40);
                addRgb(o, 0x1FAF7A, (float) (north * 0.28));
            }
            case 5 -> { // Piekło: black-red top, glowing orange horizon, drifting smoke
                grad(el, o, -8, 0x7A1406, 0, 0xFF5A14, 4, 0xD8380C, 12, 0x8A1A0A, 28, 0x3A0608, 60, 0x1A0305, 90, 0x0C0103);
                double n = fbm(x * 2.2 + c.t * 0.01, y * 3.4, z * 2.2 - c.t * 0.006, 4);
                float smoke = (float) smooth(0.45, 0.75, n) * (float) Math.min(1, Math.max(0, (el + 2) / 20));
                mixRgb(o, 0x14080A, smoke * 0.75f);
                float lit = (float) smooth(0.62, 0.8, fbm(x * 5 + 7, y * 5, z * 5 + c.t * 0.02, 3)) * (float) Math.max(0, 1 - el / 50);
                addRgb(o, 0xFF4A10, lit * 0.35f);
            }
            case 6 -> { // Kosmos: black with a faint blue haze
                grad(el, o, -8, 0x05070E, 0, 0x0A0E1C, 30, 0x04060E, 90, 0x020308);
                double n = fbm(x * 1.6 + 3, y * 1.6, z * 1.6, 4);
                addRgb(o, 0x2B4C8A, (float) smooth(0.55, 0.85, n) * 0.22f);
            }
            case 7 -> { // Czarna dziura
                grad(el, o, -8, 0x120A20, 0, 0x1B0F2E, 30, 0x0C0718, 90, 0x06040E);
                addRgb(o, 0x6A3CC8, (float) (glow(x, y, z, BH_X, BH_Y, BH_Z, 0.5) * 0.35));
                addRgb(o, 0xFF8A3A, (float) (glow(x, y, z, BH_X, BH_Y, BH_Z, 0.22) * 0.25));
            }
            case 8 -> { // Zaćmienie: dark blue above, a sunset glow all around the horizon
                grad(el, o, -8, 0x5A2E2A, 0, 0xD47A3E, 4, 0xA9583E, 12, 0x4A3A55, 30, 0x1A2340, 60, 0x0C1428, 90, 0x080D1E);
                addRgb(o, 0x5B7BB8, (float) (glow(x, y, z, EC_X, EC_Y, EC_Z, 0.55) * 0.35));
            }
            case 9 -> { // Retro (synthwave)
                grad(el, o, -8, 0x5A1260, 0, 0xFF4FA0, 6, 0xD9268F, 14, 0x9A167F, 30, 0x4A0D6A, 55, 0x23084A, 90, 0x10032A);
                addRgb(o, 0xFF7A4A, (float) (glow(x, y, z, RETRO_X, RETRO_Y, RETRO_Z, 0.55) * 0.4 * Math.max(0, 1 - el / 25)));
            }
            case 10 -> { // Mgławica
                grad(el, o, -8, 0x07131F, 0, 0x0E2230, 20, 0x08131F, 90, 0x040810);
                nebula(x, y, z, o);
            }
            case 11 -> { // Krwawy księżyc
                grad(el, o, -8, 0x2A050A, 0, 0x5A0C14, 10, 0x3A0710, 35, 0x1E030A, 90, 0x0E0106);
                addRgb(o, 0xB0101A, (float) (glow(x, y, z, BM_X, BM_Y, BM_Z, 0.6) * 0.4));
            }
            case 12 -> { // Złota godzina
                grad(el, o, -8, 0xC9752E, 0, 0xFF9E3D, 5, 0xFFB35A, 14, 0xF2C27E, 28, 0xB9C4B6, 50, 0x7FA9D6, 90, 0x5A8CCB);
                addRgb(o, 0xFFD27A, (float) (glow(x, y, z, GOLD_X, GOLD_Y, GOLD_Z, 0.35) * 0.45));
                addRgb(o, 0xFF8A2A, (float) (glow(x, y, z, GOLD_X, GOLD_Y, GOLD_Z, 0.9) * 0.18 * Math.max(0, 1 - el / 30)));
                puffs(x, y, z, el, o, 0xFFE0A8, 0xB8683A, glow(x, y, z, GOLD_X, GOLD_Y, GOLD_Z, 1.2), 0.56, 0.8f);
            }
            case 13 -> { // Świt
                grad(el, o, -8, 0xD9906E, 0, 0xFFC08A, 5, 0xFBA9A9, 14, 0xD9A3C6, 30, 0x95B3E0, 60, 0x6B95D4, 90, 0x5580C6);
                addRgb(o, 0xFFE6A8, (float) (glow(x, y, z, DAWN_X, DAWN_Y, DAWN_Z, 0.3) * 0.5));
                puffs(x, y, z, el, o, 0xFFD9E2, 0xB87A9A, glow(x, y, z, DAWN_X, DAWN_Y, DAWN_Z, 1.2), 0.58, 0.7f);
            }
            case 14 -> { // Pastelowe
                grad(el, o, -8, 0xEDB3CB, 0, 0xFFD3E5, 8, 0xFFB8D6, 22, 0xDDB0F0, 45, 0xB3AEFF, 90, 0x86B0FF);
                puffs(x, y, z, el, o, 0xFFFFFF, 0xF7A8CC, 0.5, 0.52, 0.85f);
            }
            case 15 -> { // Lodowe
                grad(el, o, -8, 0xB4DCEC, 0, 0xDDF4FF, 8, 0xB5E2F7, 25, 0x7FC2E6, 50, 0x4E92C8, 90, 0x2A5E99);
                wisps(x, y, z, el, o, 0xFFFFFF, 0.35f, 2.4, 0.55, 0);
            }
            case 16 -> { // Burza
                grad(el, o, -8, 0x2A323A, 0, 0x55626E, 8, 0x404A56, 25, 0x2A313B, 90, 0x14181E);
                double n = fbm(x * 2.4 + c.t * 0.03, y * 3.2, z * 2.4 + c.t * 0.012, 5);
                float cloud = (float) smooth(0.4, 0.62, n) * (float) Math.min(1, Math.max(0, (el + 4) / 12));
                mixRgb(o, 0x0C0E12, cloud * 0.8f);
                addRgb(o, 0x7A8C99, (float) (smooth(0.55, 0.62, n) * (1 - smooth(0.62, 0.7, n))) * 0.45f);
                addRgb(o, 0x6E5A8A, (float) (glow(x, y, z, 0.7, 0.3, -0.6, 0.6) * 0.15));
            }
            case 17 -> { // Toksyczne
                grad(el, o, -8, 0x4E7A18, 0, 0xA8E61D, 5, 0x7DBA1A, 15, 0x3F7A14, 35, 0x1F4010, 90, 0x0A180A);
                double n = fbm(x * 2.5 + c.t * 0.015, y * 2.5, z * 2.5, 4);
                mixRgb(o, 0x1A3A0A, (float) smooth(0.5, 0.8, n) * 0.55f);
                addRgb(o, 0xC6FF4A, (float) smooth(0.68, 0.85, n) * 0.25f * (float) Math.max(0, 1 - el / 40));
            }
            case 18 -> { // Głębia oceanu: light from above
                grad(el, o, -8, 0x011E33, 0, 0x01304F, 15, 0x03507A, 40, 0x0277BD, 70, 0x2BA4DE, 90, 0x6FD2F5);
                double n = fbm(x * 4, y * 4, z * 4, 3);
                addRgb(o, 0x8FE8FF, (float) smooth(0.6, 0.8, n) * 0.12f * (float) Math.max(0, el / 90));
            }
            case 19 -> { // Obca planeta
                grad(el, o, -8, 0x1F6A6A, 0, 0x2FC7B5, 6, 0x2A8C9A, 18, 0x3A3A86, 40, 0x2A1E62, 90, 0x170C36);
                addRgb(o, 0xB45CFF, (float) (glow(x, y, z, AL_X, AL_Y, AL_Z, 0.8) * 0.18));
            }
            case 20 -> { // Tęcza: a soft blue after the rain
                grad(el, o, -8, 0xBFD8EE, 0, 0xE2F0FB, 10, 0xB9DAF6, 30, 0x86BDEE, 60, 0x5E9DE2, 90, 0x4D8BD9);
                puffs(x, y, z, el, o, 0xFFFFFF, 0xD7E6F2, 0.4, 0.6, 0.8f);
            }
            case 21 -> { // Wiśniowe
                grad(el, o, -8, 0xD98AA6, 0, 0xFFB8CC, 7, 0xF79AB9, 18, 0xD982B5, 36, 0x9C72BE, 65, 0x6A58A6, 90, 0x4A3C80);
                addRgb(o, 0xFFD9B0, (float) (glow(x, y, z, CHERRY_X, CHERRY_Y, CHERRY_Z, 0.3) * 0.45));
                puffs(x, y, z, el, o, 0xFFE0EA, 0xC2709A, glow(x, y, z, CHERRY_X, CHERRY_Y, CHERRY_Z, 1.2), 0.58, 0.7f);
            }
            case 22 -> { // Ametyst
                grad(el, o, -8, 0x3A1A5E, 0, 0x5B2A86, 10, 0x3D1A66, 30, 0x1E0C3E, 90, 0x0D0420);
                band(x, y, z, o, 0x7A3AB8, 0.6f, 0.45);
            }
            default -> { // Neon: cyan on one side, magenta on the other
                grad(el, o, -8, 0x1A0B3D, 0, 0x2A1460, 8, 0x1A0B3D, 25, 0x0E0628, 90, 0x05010F);
                float side = (float) (0.5 + 0.5 * Math.sin(Math.toRadians(az)));
                float low = (float) Math.max(0, 1 - Math.max(0, el) / 14);
                addRgb(o, 0x00C8FF, low * side * 0.85f);
                addRgb(o, 0xFF1AC8, low * (1 - side) * 0.85f);
                addRgb(o, 0x7A2AFF, (float) Math.max(0, 1 - Math.abs(el - 18) / 14) * 0.18f);
            }
        }
    }

    // fixed bodies of the fixed-look skies (unit directions)
    private static final double[] SUNSET = dir(270, 3), BH = dir(200, 32), EC = dir(150, 42), RETRO = dir(180, 7), BM = dir(100, 24);
    private static final double[] GOLD = dir(250, 8), DAWN = dir(90, 4), AL = dir(60, 30), CHERRY = dir(240, 10);
    private static final double SUNSET_X = SUNSET[0], SUNSET_Y = SUNSET[1], SUNSET_Z = SUNSET[2];
    private static final double BH_X = BH[0], BH_Y = BH[1], BH_Z = BH[2];
    private static final double EC_X = EC[0], EC_Y = EC[1], EC_Z = EC[2];
    private static final double RETRO_X = RETRO[0], RETRO_Y = RETRO[1], RETRO_Z = RETRO[2];
    private static final double BM_X = BM[0], BM_Y = BM[1], BM_Z = BM[2];
    private static final double GOLD_X = GOLD[0], GOLD_Y = GOLD[1], GOLD_Z = GOLD[2];
    private static final double DAWN_X = DAWN[0], DAWN_Y = DAWN[1], DAWN_Z = DAWN[2];
    private static final double AL_X = AL[0], AL_Y = AL[1], AL_Z = AL[2];
    private static final double CHERRY_X = CHERRY[0], CHERRY_Y = CHERRY[1], CHERRY_Z = CHERRY[2];

    /** A direction from an azimuth (0 = north, 90 = east) and an elevation, both in degrees. */
    static double[] dir(double azDeg, double elDeg) {
        double az = Math.toRadians(azDeg), el = Math.toRadians(elDeg);
        return new double[] {Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)};
    }

    // ───────────── dome details ─────────────

    /** Thin high clouds. */
    private static void wisps(double x, double y, double z, double el, float[] o, int color, float strength, double scale, double from, double drift) {
        if (el < -2) return;
        double n = fbm(x * scale + drift, y * scale * 2.5, z * scale, 4);
        float a = (float) smooth(from, from + 0.2, n) * strength * (float) Math.min(1, (el + 2) / 10) * (float) Math.max(0, 1 - el / 70);
        mixRgb(o, color, a);
    }

    /** Puffy clouds, lit on the side of `lit` (0 … 1). */
    private static void puffs(double x, double y, double z, double el, float[] o, int light, int shade, double lit, double from, float strength) {
        if (el < -3) return;
        double n = fbm(x * 2.2 + 11, y * 4.5, z * 2.2, 5);
        float a = (float) smooth(from, from + 0.16, n) * strength * (float) Math.min(1, (el + 3) / 8) * (float) Math.max(0, 1 - el / 55);
        if (a <= 0) return;
        int c = mixRgb(shade, light, (float) clampD(0.35 + lit * 0.9 + (n - from) * 1.5, 0, 1));
        mixRgb(o, c, a);
    }

    /** Long thin sunset clouds, bright toward the sun. */
    private static void streaks(double x, double y, double z, double el, float[] o, int light, int dark, double sun, double t) {
        if (el < -2 || el > 40) return;
        double n = fbm(x * 1.4, y * 14, z * 1.4, 4);
        float a = (float) smooth(0.52, 0.7, n) * (float) Math.min(1, (el + 2) / 5) * (float) Math.max(0, 1 - el / 40);
        mixRgb(o, mixRgb(dark, light, (float) clampD(sun * 1.3, 0, 1)), a * 0.8f);
    }

    /** A soft milky-way glow along a great circle. */
    private static void band(double x, double y, double z, float[] o, int color, float strength, double width) {
        double d = x * BAND_N[0] + y * BAND_N[1] + z * BAND_N[2]; // distance from the band's plane
        double n = fbm(x * 3 + 5, y * 3, z * 3, 4);
        float a = (float) (Math.exp(-(d * d) / (width * width * 0.18)) * (0.55 + 0.9 * n)) * strength;
        addRgb(o, color, a);
    }

    private static final double[] BAND_N = bandNormal();

    /** The galaxy: a bright band of coloured nebulae with a warm core. */
    private static void galaxy(double x, double y, double z, float[] o) {
        double d = x * BAND_N[0] + y * BAND_N[1] + z * BAND_N[2];
        double band = Math.exp(-(d * d) / 0.045);
        double n1 = fbm(x * 2.6 + 1, y * 2.6 + 2, z * 2.6 + 3, 5);
        double n2 = fbm(x * 4.2 + 9, y * 4.2, z * 4.2 - 4, 4);
        double dust = smooth(0.5, 0.72, fbm(x * 6 + 2, y * 6, z * 6, 3));
        float glowA = (float) (band * (0.35 + 0.8 * n1));
        addRgb(o, mixRgb(0x8A5CFF, 0xFF4FA3, (float) n2), glowA * 0.75f);
        addRgb(o, 0x3FD0FF, (float) (band * smooth(0.55, 0.8, n2) * 0.45));
        // the core
        double core = glow(x, y, z, GAL_CORE[0], GAL_CORE[1], GAL_CORE[2], 0.42);
        addRgb(o, 0xFFD6A0, (float) (core * 0.75));
        // dark dust lanes across the band
        mixRgb(o, 0x07041A, (float) (band * dust * 0.55));
        // a faint wide glow
        addRgb(o, 0x4A2A8A, (float) (Math.exp(-(d * d) / 0.3) * 0.18));
    }

    private static final double[] GAL_CORE = dir(140, 26);

    /** The milky way: a great circle through the galaxy's core (south-east, low) and high over the west. */
    private static double[] bandNormal() {
        double[] a = dir(140, 26), b = dir(250, 62);
        double[] n = cross(a, b);
        return normalize(n[0], n[1], n[2]);
    }

    /** Big teal and magenta clouds with golden edges. */
    private static void nebula(double x, double y, double z, float[] o) {
        double wx = fbm(x * 1.5 + 4, y * 1.5, z * 1.5, 3) - 0.5;
        double wy = fbm(x * 1.5, y * 1.5 + 7, z * 1.5, 3) - 0.5;
        double n = fbm(x * 2.2 + wx * 1.6, y * 2.2 + wy * 1.6, z * 2.2, 5);
        double m = fbm(x * 2.0 + 13 + wy, y * 2.0, z * 2.0 + wx, 5);
        float a = (float) smooth(0.42, 0.75, n);
        float b = (float) smooth(0.45, 0.78, m);
        addRgb(o, 0x2EC4B6, a * 0.7f);
        addRgb(o, 0xE94BA5, b * 0.65f);
        addRgb(o, 0xFFC86A, (float) (smooth(0.7, 0.8, n) * smooth(0.6, 0.75, m)) * 0.5f);
        mixRgb(o, 0x02060C, (float) smooth(0.55, 0.75, fbm(x * 5 + 3, y * 5, z * 5, 3)) * 0.35f);
    }

    /** Lightning: a bright flash for a moment every few seconds (Burza only). */
    private static float flash(int sky, Ctx c) {
        if (sky != 16) return 0f;
        long slot = (long) Math.floor(c.t / 5.0);
        Random r = new Random(slot * 7919L);
        double at = slot * 5.0 + r.nextDouble() * 3.5;
        double dt = c.t - at;
        if (dt < 0 || dt > 0.45) return 0f;
        // two quick flickers
        double f = dt < 0.08 ? 1 : dt < 0.16 ? 0.25 : dt < 0.24 ? 0.8 : Math.max(0, 1 - (dt - 0.24) / 0.21) * 0.5;
        return (float) f * 0.55f;
    }

    // ───────────── stars, suns, moons, planets, ribbons ─────────────

    private static void extras(int sky, Ctx c, Frame f) {
        boolean dayLook = daySky(sky);
        // stars come out at night over a day sky (and stay for the night skies)
        float starsVisible = dayLook ? (c.darkenAtNight ? 1f - c.day : 0f) : 1f;
        starsVisible *= 1f - c.rain;
        switch (sky) {
            case 0 -> { // the real sun and moon
                stars(f, c, 1, 700, 0.9f * starsVisible, 0xFFFFFF, 0.0045, 0);
                double mx = -c.sx, my = -c.sy, mz = -c.sz;
                if (c.sy > -0.2) sun(f, c.sx, c.sy, c.sz, 0.045, 0xFFF8E6, 0xFFE7A8, 1f - c.rain * 0.8f);
                if (my > -0.2) moon(f, mx, my, mz, 0.035, 0xE9EEF5, 1f - c.rain * 0.7f);
            }
            case 1 -> {
                stars(f, c, 2, 300, 0.5f * Math.max(starsVisible, 0.35f) * (1 - c.rain), 0xFFE6F0, 0.004, 25);
                sun(f, SUNSET_X, SUNSET_Y, SUNSET_Z, 0.07, 0xFFE9A8, 0xFF8A3A, Math.max(c.darkenAtNight ? c.day : 1f, 0.0f) * (1 - c.rain * 0.7f));
            }
            case 2 -> {
                stars(f, c, 3, 1300, 1f * starsVisible, 0xFFFFFF, 0.0048, 0);
                bandStars(f, c, 4, 900, 0.65f * starsVisible, 0xDDE6FF);
                shootingStars(f, c, 5, starsVisible);
            }
            case 3 -> {
                stars(f, c, 6, 1000, starsVisible, 0xFFFFFF, 0.0045, 0);
                bandStars(f, c, 7, 1800, 0.9f * starsVisible, 0xFFE9FF);
                shootingStars(f, c, 8, starsVisible);
            }
            case 4 -> {
                stars(f, c, 9, 900, 0.9f * starsVisible, 0xE8FFF6, 0.0045, 0);
                aurora(f, c, 1f - c.rain * 0.6f);
            }
            case 5 -> {
                hellSun(f, c);
                embers(f, c);
            }
            case 6 -> {
                stars(f, c, 10, 1700, starsVisible, 0xFFFFFF, 0.004, 0);
                planet(f, c);
                moon(f, dir(300, 52), 0.018, 0xCFC8C0, 1f);
            }
            case 7 -> {
                stars(f, c, 11, 1200, starsVisible, 0xFFFFFF, 0.0042, 0);
                blackHole(f, c);
            }
            case 8 -> {
                stars(f, c, 12, 140, 0.9f * starsVisible, 0xFFFFFF, 0.006, 8);
                eclipse(f, c);
            }
            case 9 -> {
                stars(f, c, 13, 380, 0.8f * starsVisible, 0xFFE0FF, 0.0045, 20);
                retroSun(f);
            }
            case 10 -> {
                stars(f, c, 14, 1100, starsVisible, 0xFFFFFF, 0.0045, 0);
                shootingStars(f, c, 15, starsVisible);
            }
            case 11 -> {
                stars(f, c, 16, 800, 0.8f * starsVisible, 0xFFB0B0, 0.0045, 0);
                bloodMoon(f);
            }
            case 12 -> {
                stars(f, c, 17, 500, 0.8f * starsVisible, 0xFFFFFF, 0.0045, 10);
                sun(f, GOLD_X, GOLD_Y, GOLD_Z, 0.06, 0xFFF3C8, 0xFFB050, (c.darkenAtNight ? c.day : 1f) * (1 - c.rain * 0.8f));
            }
            case 13 -> {
                stars(f, c, 18, 500, 0.8f * starsVisible, 0xFFFFFF, 0.0045, 10);
                sun(f, DAWN_X, DAWN_Y, DAWN_Z, 0.055, 0xFFF6DC, 0xFFC48A, (c.darkenAtNight ? c.day : 1f) * (1 - c.rain * 0.8f));
            }
            case 14 -> {
                stars(f, c, 19, 500, 0.8f * starsVisible, 0xFFFFFF, 0.0045, 10);
                sparkles(f, c, 20, 70, 0xFFFFFF, 0.6f * (c.darkenAtNight ? c.day : 1f));
            }
            case 15 -> {
                stars(f, c, 21, 600, 0.8f * starsVisible, 0xE6F8FF, 0.0045, 10);
                sparkles(f, c, 22, 140, 0xFFFFFF, 0.9f);
                auroraIce(f, c);
            }
            case 16 -> bolt(f, c);
            case 17 -> {
                sun(f, dir(210, 26), 0.05, 0xE9FFB0, 0xA8E61D, 0.75f);
                bubbles(f, c);
            }
            case 18 -> {
                rays(f, c);
                motes(f, c);
            }
            case 19 -> {
                stars(f, c, 23, 900, starsVisible, 0xE6FFFF, 0.0045, 0);
                alienRing(f);
                moonDisc(f, AL, 0.17, 0xCFF5C8, 0x5E9A7A, 0.9f);
                moonDisc(f, dir(110, 47), 0.07, 0xFFC08A, 0xA0502A, 1f);
            }
            case 20 -> {
                stars(f, c, 24, 500, 0.8f * starsVisible, 0xFFFFFF, 0.0045, 10);
                rainbow(f, (c.darkenAtNight ? c.day : 1f) * (1 - c.rain * 0.3f));
                sun(f, dir(270, 28), 0.045, 0xFFFBEA, 0xFFE9B0, (c.darkenAtNight ? c.day : 1f) * (1 - c.rain * 0.8f));
            }
            case 21 -> {
                stars(f, c, 25, 500, 0.8f * starsVisible, 0xFFF0F6, 0.0045, 10);
                sun(f, CHERRY_X, CHERRY_Y, CHERRY_Z, 0.05, 0xFFF0DC, 0xFFB8A0, (c.darkenAtNight ? c.day : 1f) * (1 - c.rain * 0.8f));
                petals(f, c);
            }
            case 22 -> {
                stars(f, c, 26, 900, starsVisible, 0xF0DDFF, 0.0045, 0);
                crystals(f, c);
            }
            default -> {
                stars(f, c, 27, 500, 0.8f * starsVisible, 0xE0F8FF, 0.004, 12);
                neonLines(f, c);
            }
        }
    }

    // stars are generated once per seed and kept
    private static final java.util.Map<Long, float[]> STAR_SETS = new java.util.HashMap<>();

    /**
     * Stars: count of them, scattered over the sky above `minEl` degrees (seed picks the pattern), turning slowly with
     * the time of day like the game's own; size: the half-width of a star (unit sphere).
     */
    private static void stars(Frame f, Ctx c, int seed, int count, float bright, int tint, double size, double minEl) {
        if (bright <= 0.01f) return;
        float[] s = STAR_SETS.computeIfAbsent(seed * 1000003L + count, k -> makeStars(seed, count, null, 0));
        drawStars(f, c, s, bright, tint, size, minEl, true);
    }

    /** Extra stars packed along the milky way. */
    private static void bandStars(Frame f, Ctx c, int seed, int count, float bright, int tint) {
        if (bright <= 0.01f) return;
        float[] s = STAR_SETS.computeIfAbsent(seed * 1000003L + count + 7, k -> makeStars(seed, count, BAND_N, 0.16));
        drawStars(f, c, s, bright, tint, 0.0032, -10, true);
    }

    /** {x, y, z, size 0…1, phase, warmth} per star. */
    private static float[] makeStars(int seed, int count, double[] bandNormal, double width) {
        Random r = new Random(seed * 31L + 17);
        float[] s = new float[count * 6];
        for (int i = 0; i < count; i++) {
            double x, y, z;
            while (true) {
                x = r.nextGaussian();
                y = r.nextGaussian();
                z = r.nextGaussian();
                double l = Math.sqrt(x * x + y * y + z * z);
                x /= l;
                y /= l;
                z /= l;
                if (bandNormal == null) break;
                double d = x * bandNormal[0] + y * bandNormal[1] + z * bandNormal[2];
                if (Math.abs(d) < width * Math.abs(r.nextGaussian())) break;
            }
            double big = r.nextDouble();
            s[i * 6] = (float) x;
            s[i * 6 + 1] = (float) y;
            s[i * 6 + 2] = (float) z;
            s[i * 6 + 3] = (float) (big * big * big); // most stars small, a few bright
            s[i * 6 + 4] = (float) (r.nextDouble() * Math.PI * 2);
            s[i * 6 + 5] = (float) r.nextDouble();
        }
        return s;
    }

    private static void drawStars(Frame f, Ctx c, float[] s, float bright, int tint, double size, double minEl, boolean turn) {
        int n = s.length / 6;
        f.ensure(n * 4);
        double ca = Math.cos(turn ? c.turn : 0), sa = Math.sin(turn ? c.turn : 0);
        double minY = Math.sin(Math.toRadians(minEl));
        for (int i = 0; i < n; i++) {
            double x0 = s[i * 6], y0 = s[i * 6 + 1], z = s[i * 6 + 2];
            // turn around the north–south axis (z), like the sun
            double x = x0 * ca - y0 * sa, y = x0 * sa + y0 * ca;
            if (y < minY) continue;
            float big = s[i * 6 + 3];
            float tw = 0.78f + 0.22f * (float) Math.sin(c.t * (1.3 + big * 2.1) + s[i * 6 + 4]);
            float a = bright * (0.35f + 0.65f * big) * tw * (float) Math.min(1, (y - minY) * 8 + 0.2);
            if (a < 0.03f) continue;
            float warm = s[i * 6 + 5];
            int col = warm < 0.15f ? 0xFFD9B0 : warm > 0.85f ? 0xBFD4FF : tint;
            billboard(f, x, y, z, size * (0.55 + 1.3 * big), argb(Math.min(1f, a), col));
        }
    }

    /** A meteor now and then. */
    private static void shootingStars(Frame f, Ctx c, int seed, float bright) {
        if (bright < 0.2f) return;
        double period = 6.0;
        long slot = (long) Math.floor(c.t / period);
        Random r = new Random(slot * 131L + seed);
        double start = slot * period + r.nextDouble() * 3;
        double p = (c.t - start) / 0.9;
        if (p < 0 || p > 1) return;
        double[] a = dir(r.nextDouble() * 360, 35 + r.nextDouble() * 35);
        double[] b = dir(Math.toDegrees(Math.atan2(a[0], -a[2])) + 25 + r.nextDouble() * 20, 15 + r.nextDouble() * 15);
        double h0 = Math.max(0, p - 0.35), h1 = p;
        double[] p0 = slerp(a, b, h0), p1 = slerp(a, b, h1);
        float fade = (float) Math.sin(p * Math.PI) * bright;
        streak(f, p0, p1, 0.0035, argb(0, 0xFFFFFF), argb(fade, 0xFFFFFF));
    }

    /** A sun: a bright disc with a soft glow; alpha fades it (night, rain). */
    private static void sun(Frame f, double x, double y, double z, double r, int core, int halo, float alpha) {
        if (alpha <= 0.01f) return;
        disc(f, x, y, z, r * 5.5, argb(0.35f * alpha, halo), argb(0, halo), 24);
        disc(f, x, y, z, r * 2.2, argb(0.55f * alpha, halo), argb(0, halo), 24);
        disc(f, x, y, z, r, argb(alpha, core), argb(alpha, mixRgb(core, halo, 0.4f)), 28);
    }

    private static void sun(Frame f, double[] d, double r, int core, int halo, float alpha) {
        sun(f, d[0], d[1], d[2], r, core, halo, alpha);
    }

    /** A pale moon with a few darker patches. */
    private static void moon(Frame f, double x, double y, double z, double r, int color, float alpha) {
        if (alpha <= 0.01f || r <= 0) return;
        disc(f, x, y, z, r * 3.2, argb(0.18f * alpha, color), argb(0, color), 24);
        disc(f, x, y, z, r, argb(alpha, color), argb(alpha, mixRgb(color, 0x8A93A6, 0.35f)), 28);
        double[] u = new double[3], v = new double[3];
        frame(x, y, z, u, v);
        int dark = argb(0.35f * alpha, 0x9AA3B5);
        double[][] spots = {{-0.3, 0.25, 0.28}, {0.28, -0.1, 0.22}, {-0.05, -0.4, 0.18}, {0.35, 0.38, 0.12}};
        for (double[] sp : spots) {
            double px = x + (u[0] * sp[0] + v[0] * sp[1]) * r, py = y + (u[1] * sp[0] + v[1] * sp[1]) * r, pz = z + (u[2] * sp[0] + v[2] * sp[1]) * r;
            disc(f, px, py, pz, r * sp[2], dark, argb(0, 0x9AA3B5), 12);
        }
    }

    private static void moon(Frame f, double[] d, double r, int color, float alpha) {
        moon(f, d[0], d[1], d[2], r, color, alpha);
    }

    /** A shaded disc lit from the upper left (moons of the alien sky). */
    private static void moonDisc(Frame f, double[] d, double r, int light, int dark, float alpha) {
        disc(f, d[0], d[1], d[2], r * 1.8, argb(0.25f * alpha, light), argb(0, light), 28);
        double[] u = new double[3], v = new double[3];
        frame(d[0], d[1], d[2], u, v);
        int segs = 36;
        f.ensure(segs * 4);
        for (int i = 0; i < segs; i++) {
            double a0 = i * Math.PI * 2 / segs, a1 = (i + 1) * Math.PI * 2 / segs;
            int e0 = argb(alpha, mixRgb(dark, light, (float) (0.5 + 0.5 * Math.cos(a0 - 2.3)) * 0.6f));
            int e1 = argb(alpha, mixRgb(dark, light, (float) (0.5 + 0.5 * Math.cos(a1 - 2.3)) * 0.6f));
            int cc = argb(alpha, mixRgb(dark, light, 0.75f));
            quad(f, d[0], d[1], d[2], cc, at(d, u, v, Math.cos(a0) * r, Math.sin(a0) * r), e0, at(d, u, v, Math.cos(a1) * r, Math.sin(a1) * r), e1);
        }
        // a lit crescent edge
        ring(f, d, u, v, r * 0.97, r * 1.02, 1, 1, 36, argb(0.5f * alpha, light), argb(0, light), 2.3, 1.6);
    }

    // ───────────── special bodies ─────────────

    private static void hellSun(Frame f, Ctx c) {
        double[] d = dir(205, 14);
        disc(f, d[0], d[1], d[2], 0.45, argb(0.45f, 0xFF3A0A), argb(0, 0xFF3A0A), 28);
        disc(f, d[0], d[1], d[2], 0.2, argb(0.6f, 0xFF6A1A), argb(0, 0xFF5010), 28);
        float pulse = 0.85f + 0.15f * (float) Math.sin(c.t * 1.7);
        disc(f, d[0], d[1], d[2], 0.11, argb(1f, 0xFFD27A), argb(1f, mixRgb(0xFF5A10, 0xFFB040, pulse - 0.7f)), 32);
        // dark bands of smoke across it
        double[] u = new double[3], v = new double[3];
        frame(d[0], d[1], d[2], u, v);
        for (int b = 0; b < 3; b++) {
            double off = -0.05 + b * 0.05 + Math.sin(c.t * 0.2 + b) * 0.01;
            double w = 0.012 + b * 0.004;
            double[] l0 = at(d, u, v, -0.16, off - w), l1 = at(d, u, v, 0.16, off - w), l2 = at(d, u, v, 0.16, off + w), l3 = at(d, u, v, -0.16, off + w);
            quad(f, l0, argb(0, 0x3A0A06), l1, argb(0, 0x3A0A06), l2, argb(0.3f, 0x3A0A06), l3, argb(0.3f, 0x3A0A06));
        }
    }

    /** Glowing embers rising slowly over hellfire. */
    private static void embers(Frame f, Ctx c) {
        float[] s = STAR_SETS.computeIfAbsent(424242L, k -> makeStars(42, 420, null, 0));
        f.ensure(420 * 4);
        for (int i = 0; i < 420; i++) {
            double az = Math.toDegrees(Math.atan2(s[i * 6], -s[i * 6 + 2]));
            double speed = 1.2 + s[i * 6 + 5] * 2.4; // degrees per second
            double el = ((s[i * 6 + 4] * 30 + c.t * speed) % 70) - 5;
            az += Math.sin(c.t * 0.4 + s[i * 6 + 4] * 5) * 3;
            float a = (float) (Math.min(1, (65 - el) / 25) * Math.min(1, (el + 5) / 6)) * (0.4f + 0.6f * s[i * 6 + 3]);
            a *= 0.75f + 0.25f * (float) Math.sin(c.t * 5 + i);
            if (a <= 0.03f) continue;
            double[] d = dir(az, el);
            int col = mixRgb(0xFF5A10, 0xFFD060, s[i * 6 + 3]);
            billboard(f, d[0], d[1], d[2], 0.0035 + 0.004 * s[i * 6 + 3], argb(a, col));
        }
    }

    /** A gas giant with rings, lit from one side. */
    private static void planet(Frame f, Ctx c) {
        double[] d = dir(62, 24);
        double r = 0.24;
        double[] u = new double[3], v = new double[3];
        frame(d[0], d[1], d[2], u, v);
        // tilt the rings
        double tilt = 0.32;
        double ca = Math.cos(0.35), sa = Math.sin(0.35);
        double[] ru = {u[0] * ca + v[0] * sa, u[1] * ca + v[1] * sa, u[2] * ca + v[2] * sa};
        double[] rv = {-u[0] * sa + v[0] * ca, -u[1] * sa + v[1] * ca, -u[2] * sa + v[2] * ca};
        disc(f, d[0], d[1], d[2], r * 1.6, argb(0.22f, 0x6A86C8), argb(0, 0x6A86C8), 32);
        // the back half of the rings (behind the planet)
        ring(f, d, ru, rv, r * 1.35, r * 2.05, 1, tilt, 48, argb(0.75f, 0xD9C6A0), argb(0.4f, 0xA88E6A), 0, Math.PI);
        // the planet: bands of colour, darker on the night side
        int bands = 14;
        int segs = 40;
        f.ensure(bands * segs * 4);
        for (int b = 0; b < bands; b++) {
            double y0 = -1 + 2.0 * b / bands, y1 = -1 + 2.0 * (b + 1) / bands;
            for (int s = 0; s < segs; s++) {
                double x0 = -1 + 2.0 * s / segs, x1 = -1 + 2.0 * (s + 1) / segs;
                quadPlanet(f, d, ru, rv, r, x0, y0, x1, y1);
            }
        }
        // the front half of the rings
        ring(f, d, ru, rv, r * 1.35, r * 2.05, 1, tilt, 48, argb(0.85f, 0xE9D9B5), argb(0.45f, 0xB89E7A), Math.PI, Math.PI * 2);
    }

    private static void quadPlanet(Frame f, double[] d, double[] u, double[] v, double r, double x0, double y0, double x1, double y1) {
        double[][] p = {{x0, y0}, {x1, y0}, {x1, y1}, {x0, y1}};
        int[] col = new int[4];
        boolean any = false;
        for (int i = 0; i < 4; i++) {
            double x = p[i][0], y = p[i][1];
            double rr = x * x + y * y;
            if (rr > 1.0) {
                double l = Math.sqrt(rr);
                p[i][0] = x / l;
                p[i][1] = y / l;
                x = p[i][0];
                y = p[i][1];
                rr = 1;
            } else any = true;
            double zz = Math.sqrt(Math.max(0, 1 - rr));
            double light = clampD(0.25 + 0.95 * (x * -0.55 + y * 0.45 + zz * 0.7), 0, 1);
            double band = 0.5 + 0.5 * Math.sin(y * 13 + Math.sin(x * 3) * 0.6) * 0.8 + 0.2 * Math.sin(y * 31);
            int base = mixRgb(0xC98A55, 0xF2DDB0, (float) band);
            if (Math.abs(y + 0.25) < 0.07) base = mixRgb(base, 0xB05A3A, 0.55f); // a storm band
            col[i] = argb(1f, mulRgb(base, (float) light));
        }
        if (!any) return;
        double[] a = at(d, u, v, p[0][0] * r, p[0][1] * r), b = at(d, u, v, p[1][0] * r, p[1][1] * r);
        double[] cc = at(d, u, v, p[2][0] * r, p[2][1] * r), e = at(d, u, v, p[3][0] * r, p[3][1] * r);
        quad(f, a, col[0], b, col[1], cc, col[2], e, col[3]);
    }

    private static void blackHole(Frame f, Ctx c) {
        double[] d = BH;
        double[] u = new double[3], v = new double[3];
        frame(d[0], d[1], d[2], u, v);
        double ca = Math.cos(-0.3), sa = Math.sin(-0.3);
        double[] ru = {u[0] * ca + v[0] * sa, u[1] * ca + v[1] * sa, u[2] * ca + v[2] * sa};
        double[] rv = {-u[0] * sa + v[0] * ca, -u[1] * sa + v[1] * ca, -u[2] * sa + v[2] * ca};
        double r = 0.1;
        float spin = (float) (c.t * 0.6);
        disc(f, d[0], d[1], d[2], r * 6, argb(0.28f, 0x8A4CFF), argb(0, 0x5A2AA8), 32);
        // the disk behind (seen over the top, bent by the hole's gravity)
        ring(f, d, ru, rv, r * 1.3, r * 2.6, 1, 0.55, 64, argb(0.85f, 0xFFB45A), argb(0f, 0xFF5A1A), Math.PI, Math.PI * 2, spin);
        // the photon ring and the black heart
        disc(f, d[0], d[1], d[2], r * 1.12, argb(1f, 0xFFE8C0), argb(0.9f, 0xFF9A3A), 48);
        disc(f, d[0], d[1], d[2], r, argb(1f, 0x000000), argb(1f, 0x05020A), 48);
        // the disk in front
        ring(f, d, ru, rv, r * 1.25, r * 3.4, 1, 0.16, 72, argb(1f, 0xFFF2D0), argb(0f, 0xFF4A10), 0, Math.PI, spin);
    }

    private static void eclipse(Frame f, Ctx c) {
        double[] d = EC;
        double r = 0.065;
        double[] u = new double[3], v = new double[3];
        frame(d[0], d[1], d[2], u, v);
        disc(f, d[0], d[1], d[2], r * 6, argb(0.35f, 0x9FB8E6), argb(0, 0x5B7BB8), 32);
        // the corona: uneven streaks
        int n = 64;
        f.ensure(n * 4);
        Random rnd = new Random(77);
        for (int i = 0; i < n; i++) {
            double a0 = i * Math.PI * 2 / n, a1 = (i + 1) * Math.PI * 2 / n;
            double len = r * (1.8 + rnd.nextDouble() * 1.6 + 0.4 * Math.sin(c.t * 0.5 + i));
            double[] i0 = at(d, u, v, Math.cos(a0) * r, Math.sin(a0) * r), i1 = at(d, u, v, Math.cos(a1) * r, Math.sin(a1) * r);
            double[] o0 = at(d, u, v, Math.cos(a0) * len, Math.sin(a0) * len), o1 = at(d, u, v, Math.cos(a1) * len, Math.sin(a1) * len);
            quad(f, i0, argb(0.95f, 0xFFFFFF), i1, argb(0.95f, 0xFFFFFF), o1, argb(0, 0xCFE0FF), o0, argb(0, 0xCFE0FF));
        }
        disc(f, d[0], d[1], d[2], r, argb(1f, 0x05070C), argb(1f, 0x0A0D14), 40);
        // the diamond ring
        double[] g = at(d, u, v, Math.cos(2.4) * r, Math.sin(2.4) * r);
        disc(f, g[0], g[1], g[2], r * 0.5, argb(1f, 0xFFFFFF), argb(0, 0xFFFFFF), 20);
        // its flare: bright at the bead, fading out away from the moon (across the moon it read as a line on it)
        double bx = Math.cos(2.4) * r, by = Math.sin(2.4) * r, out = Math.signum(bx);
        streak(f, g, at(d, u, v, bx + out * r * 1.7, by), r * 0.05, argb(0.9f, 0xFFFFFF), argb(0, 0xFFFFFF));
        streak(f, g, at(d, u, v, bx, by + r * 0.9), r * 0.04, argb(0.7f, 0xFFFFFF), argb(0, 0xFFFFFF));
    }

    /** The synthwave sun: yellow to pink with stripes cut through its lower half. */
    private static void retroSun(Frame f) {
        double[] d = RETRO;
        double r = 0.25;
        double[] u = new double[3], v = new double[3];
        frame(d[0], d[1], d[2], u, v);
        disc(f, d[0], d[1], d[2], r * 1.9, argb(0.4f, 0xFF4FA0), argb(0, 0xFF4FA0), 40);
        int rows = 40;
        f.ensure(rows * 4);
        for (int i = 0; i < rows; i++) {
            double y0 = -1 + 2.0 * i / rows, y1 = -1 + 2.0 * (i + 1) / rows;
            // stripes: gaps that get wider toward the bottom
            double mid = (y0 + y1) / 2;
            if (mid < 0.05) {
                double stripe = (mid + 1) * 7;
                double gap = 0.18 + (0.05 - mid) * 0.42;
                if (stripe - Math.floor(stripe) < gap) continue;
            }
            double w0 = Math.sqrt(Math.max(0, 1 - y0 * y0)), w1 = Math.sqrt(Math.max(0, 1 - y1 * y1));
            int c0 = argb(1f, mixRgb(0xFF2E7E, 0xFFE25A, (float) ((y0 + 1) / 2))), c1 = argb(1f, mixRgb(0xFF2E7E, 0xFFE25A, (float) ((y1 + 1) / 2)));
            quad(f, at(d, u, v, -w0 * r, y0 * r), c0, at(d, u, v, w0 * r, y0 * r), c0, at(d, u, v, w1 * r, y1 * r), c1, at(d, u, v, -w1 * r, y1 * r), c1);
        }
    }

    private static void bloodMoon(Frame f) {
        double[] d = BM;
        disc(f, d[0], d[1], d[2], 0.5, argb(0.3f, 0xC0101A), argb(0, 0x80080E), 32);
        disc(f, d[0], d[1], d[2], 0.24, argb(0.45f, 0xFF3A2A), argb(0, 0xC0101A), 32);
        moonDisc(f, d, 0.15, 0xFF6A4A, 0x5A0A0E, 1f);
    }

    /** Aurora: green curtains with violet tops, waving slowly. */
    private static void aurora(Frame f, Ctx c, float alpha) {
        for (int k = 0; k < 4; k++) {
            double az0 = 250 + k * 38 + Math.sin(c.t * 0.05 + k) * 8;
            double span = 120 + k * 10;
            double base = 14 + k * 6;
            int segs = 70;
            f.ensure(segs * 8);
            for (int i = 0; i < segs; i++) {
                double s0 = (double) i / segs, s1 = (double) (i + 1) / segs;
                double[] b0 = curtain(az0, span, base, s0, c.t, k), b1 = curtain(az0, span, base, s1, c.t, k);
                float e0 = (float) (Math.sin(s0 * Math.PI) * (0.6 + 0.4 * Math.sin(s0 * 17 + c.t * 0.9 + k))), e1 = (float) (Math.sin(s1 * Math.PI) * (0.6 + 0.4 * Math.sin(s1 * 17 + c.t * 0.9 + k)));
                double h = 16 + 10 * Math.sin(k * 1.7);
                double[] t0 = dir(b0[0], b0[1] + h), t1 = dir(b1[0], b1[1] + h);
                double[] m0 = dir(b0[0], b0[1] + h * 0.35), m1 = dir(b1[0], b1[1] + h * 0.35);
                double[] p0 = dir(b0[0], b0[1]), p1 = dir(b1[0], b1[1]);
                int green = 0x3DFFA0, violet = 0x8E5CFF;
                quad(f, p0, argb(0.75f * e0 * alpha, green), p1, argb(0.75f * e1 * alpha, green), m1, argb(0.45f * e1 * alpha, 0x4DE8C0), m0, argb(0.45f * e0 * alpha, 0x4DE8C0));
                quad(f, m0, argb(0.45f * e0 * alpha, 0x4DE8C0), m1, argb(0.45f * e1 * alpha, 0x4DE8C0), t1, argb(0, violet), t0, argb(0, violet));
            }
        }
    }

    private static double[] curtain(double az0, double span, double base, double s, double t, int k) {
        double az = az0 + span * s + Math.sin(s * 9 + t * 0.35 + k) * 4;
        double el = base + Math.sin(s * 5 + t * 0.25 + k * 2) * 4 + Math.sin(s * 13 - t * 0.6) * 1.5;
        return new double[] {az, el};
    }

    /** Faint cyan curtains of the icy sky. */
    private static void auroraIce(Frame f, Ctx c) {
        int segs = 60;
        f.ensure(segs * 4);
        for (int i = 0; i < segs; i++) {
            double s0 = (double) i / segs, s1 = (double) (i + 1) / segs;
            double[] b0 = curtain(300, 140, 22, s0, c.t, 1), b1 = curtain(300, 140, 22, s1, c.t, 1);
            float e0 = (float) Math.sin(s0 * Math.PI) * 0.35f, e1 = (float) Math.sin(s1 * Math.PI) * 0.35f;
            quad(f, dir(b0[0], b0[1]), argb(e0, 0x9FF0FF), dir(b1[0], b1[1]), argb(e1, 0x9FF0FF), dir(b1[0], b1[1] + 20), argb(0, 0xFFFFFF), dir(b0[0], b0[1] + 20), argb(0, 0xFFFFFF));
        }
    }

    /** Twinkling crosses: ice crystals, pastel glitter. */
    private static void sparkles(Frame f, Ctx c, int seed, int count, int color, float bright) {
        if (bright <= 0.02f) return;
        float[] s = STAR_SETS.computeIfAbsent(seed * 999L + count, k -> makeStars(seed, count, null, 0));
        f.ensure(count * 8);
        for (int i = 0; i < count; i++) {
            double x = s[i * 6], y = s[i * 6 + 1], z = s[i * 6 + 2];
            if (y < 0.05) continue;
            float tw = (float) Math.max(0, Math.sin(c.t * (0.8 + s[i * 6 + 5]) + s[i * 6 + 4] * 3));
            float a = bright * tw * tw;
            if (a < 0.04f) continue;
            cross(f, x, y, z, 0.006 + 0.01 * s[i * 6 + 3], argb(a, color));
        }
    }

    /** The amethyst sky's big four-pointed crystal stars. */
    private static void crystals(Frame f, Ctx c) {
        float[] s = STAR_SETS.computeIfAbsent(515151L, k -> makeStars(51, 60, null, 0));
        f.ensure(60 * 12);
        for (int i = 0; i < 60; i++) {
            double x = s[i * 6], y = s[i * 6 + 1], z = s[i * 6 + 2];
            if (y < 0.08) continue;
            float tw = 0.55f + 0.45f * (float) Math.sin(c.t * (0.7 + s[i * 6 + 5]) + s[i * 6 + 4]);
            int col = s[i * 6 + 5] < 0.33f ? 0xFF9BEA : s[i * 6 + 5] < 0.66f ? 0xC7A2FF : 0xFFFFFF;
            double size = 0.008 + 0.02 * s[i * 6 + 3];
            disc(f, x, y, z, size * 1.6, argb(0.3f * tw, col), argb(0, col), 12);
            cross(f, x, y, z, size * 1.8, argb(0.85f * tw, col));
        }
    }

    /** Where the storm's lightning strikes at `seconds` (azimuth in degrees), NaN when there is none (for the pictures). */
    public static double boltAzimuth(double seconds) {
        long slot = (long) Math.floor(seconds / 5.0);
        Random r = new Random(slot * 7919L);
        double at = slot * 5.0 + r.nextDouble() * 3.5;
        double dt = seconds - at;
        return dt < 0 || dt > 0.07 ? Double.NaN : r.nextDouble() * 360;
    }

    private static void bolt(Frame f, Ctx c) {
        long slot = (long) Math.floor(c.t / 5.0);
        Random r = new Random(slot * 7919L);
        double at = slot * 5.0 + r.nextDouble() * 3.5;
        double dt = c.t - at;
        if (dt < 0 || dt > 0.3) return;
        float a = dt < 0.08 ? 1f : dt < 0.16 ? 0.2f : 0.8f;
        double az = r.nextDouble() * 360;
        double el = 30 + r.nextDouble() * 10;
        double[] prev = dir(az, el);
        Random jag = new Random(slot);
        for (int i = 1; i <= 9; i++) {
            az += (jag.nextDouble() - 0.5) * 5;
            el -= (30.0 + 5) / 9;
            double[] next = dir(az, el);
            streak(f, prev, next, 0.0022, argb(a, 0xEAF2FF), argb(a, 0xEAF2FF));
            disc(f, next[0], next[1], next[2], 0.03, argb(0.25f * a, 0xBFD4FF), argb(0, 0xBFD4FF), 10);
            prev = next;
        }
    }

    private static void bubbles(Frame f, Ctx c) {
        float[] s = STAR_SETS.computeIfAbsent(616161L, k -> makeStars(61, 90, null, 0));
        f.ensure(90 * 40);
        for (int i = 0; i < 90; i++) {
            double az = Math.toDegrees(Math.atan2(s[i * 6], -s[i * 6 + 2]));
            double el = ((s[i * 6 + 4] * 40 + c.t * (0.8 + s[i * 6 + 5])) % 60) - 3;
            float a = (float) (Math.min(1, (57 - el) / 15) * Math.min(1, (el + 3) / 5)) * 0.5f;
            if (a <= 0.03f) continue;
            double[] d = dir(az + Math.sin(c.t + i) * 2, el);
            double[] u = new double[3], v = new double[3];
            frame(d[0], d[1], d[2], u, v);
            double r = 0.006 + 0.012 * s[i * 6 + 3];
            ring(f, d, u, v, r * 0.8, r, 1, 1, 10, argb(a, 0xD8FF7A), argb(a * 0.6f, 0xA8E61D), 0, Math.PI * 2);
        }
    }

    /** Light coming down through the water, swaying. */
    private static void rays(Frame f, Ctx c) {
        f.ensure(16 * 4);
        for (int i = 0; i < 16; i++) {
            double az = i * 22.5 + Math.sin(c.t * 0.3 + i) * 6;
            double w = 3 + 2 * Math.sin(i * 1.7);
            float a = 0.12f + 0.08f * (float) Math.sin(c.t * 0.7 + i * 2);
            quad(f, dir(az - w, 85), argb(a, 0xBFF4FF), dir(az + w, 85), argb(a, 0xBFF4FF), dir(az + w * 2.5, 10), argb(0, 0x4FC3F7), dir(az - w * 2.5, 10), argb(0, 0x4FC3F7));
        }
    }

    private static void motes(Frame f, Ctx c) {
        float[] s = STAR_SETS.computeIfAbsent(717171L, k -> makeStars(71, 260, null, 0));
        f.ensure(260 * 4);
        for (int i = 0; i < 260; i++) {
            double az = Math.toDegrees(Math.atan2(s[i * 6], -s[i * 6 + 2])) + Math.sin(c.t * 0.2 + i) * 2;
            double el = ((s[i * 6 + 4] * 30 + c.t * 0.5 * (0.5 + s[i * 6 + 5])) % 80) - 4;
            float a = (float) (Math.min(1, (76 - el) / 20) * Math.min(1, (el + 4) / 6)) * 0.45f * (0.4f + 0.6f * s[i * 6 + 3]);
            if (a <= 0.03f) continue;
            double[] d = dir(az, el);
            billboard(f, d[0], d[1], d[2], 0.003 + 0.003 * s[i * 6 + 3], argb(a, 0xCFF7FF));
        }
    }

    /** A thin glowing ring of a giant planet arching over the alien sky. */
    private static void alienRing(Frame f) {
        double[] n = normalize(-0.55, 0.62, 0.56);
        double[] a = normalize(-n[1], n[0], 0);
        double[] b = cross(n, a);
        int segs = 120;
        f.ensure(segs * 8);
        for (int i = 0; i < segs; i++) {
            double t0 = i * Math.PI * 2 / segs, t1 = (i + 1) * Math.PI * 2 / segs;
            for (int band = 0; band < 2; band++) {
                double off = band == 0 ? -0.012 : 0.004, w = band == 0 ? 0.012 : 0.02;
                double[] p0 = ringPoint(a, b, n, t0, off), p1 = ringPoint(a, b, n, t1, off), q0 = ringPoint(a, b, n, t0, off + w), q1 = ringPoint(a, b, n, t1, off + w);
                if (p0[1] < -0.05 && p1[1] < -0.05) continue;
                int col = band == 0 ? 0xE6D7FF : 0xA6F5E6;
                float al = band == 0 ? 0.45f : 0.3f;
                quad(f, p0, argb(al, col), p1, argb(al, col), q1, argb(al * 0.4f, col), q0, argb(al * 0.4f, col));
            }
        }
    }

    private static double[] ringPoint(double[] a, double[] b, double[] n, double t, double off) {
        double x = a[0] * Math.cos(t) + b[0] * Math.sin(t) + n[0] * off;
        double y = a[1] * Math.cos(t) + b[1] * Math.sin(t) + n[1] * off;
        double z = a[2] * Math.cos(t) + b[2] * Math.sin(t) + n[2] * off;
        return normalize(x, y, z);
    }

    /** A rainbow opposite the sun. */
    private static void rainbow(Frame f, float alpha) {
        rainbow(f, alpha, 90, -12); // the centre: opposite a western sun, under the horizon
    }

    /** A rainbow around the point at azimuth `az` and elevation `el` (degrees; under the horizon: an arc). */
    private static void rainbow(Frame f, float alpha, double az, double el) {
        if (alpha <= 0.02f) return;
        double[] anti = dir(az, el);
        double[] u = new double[3], v = new double[3];
        frame(anti[0], anti[1], anti[2], u, v);
        int[] colors = {0x8A4CFF, 0x4C6BFF, 0x3FB8FF, 0x4CE07A, 0xFFE24A, 0xFF9A3A, 0xFF4A4A};
        double inner = Math.toRadians(38), width = Math.toRadians(1.1);
        int segs = 64;
        f.ensure(colors.length * segs * 4);
        for (int k = 0; k < colors.length; k++) {
            double r0 = inner + k * width, r1 = r0 + width;
            for (int i = 0; i < segs; i++) {
                double t0 = Math.PI * i / segs, t1 = Math.PI * (i + 1) / segs;
                double[] p0 = cone(anti, u, v, r0, t0), p1 = cone(anti, u, v, r0, t1), q1 = cone(anti, u, v, r1, t1), q0 = cone(anti, u, v, r1, t0);
                float fade = (float) Math.min(1, Math.min(p0[1], p1[1]) * 6 + 0.2);
                if (fade <= 0) continue;
                float edge = k == 0 || k == colors.length - 1 ? 0.18f : 0.3f;
                quad(f, p0, argb(edge * alpha * fade, colors[k]), p1, argb(edge * alpha * fade, colors[k]), q1, argb(edge * alpha * fade, colors[k]), q0, argb(edge * alpha * fade, colors[k]));
            }
        }
    }

    /** A point at angle `r` from `axis`, turned by `t` around it. */
    private static double[] cone(double[] axis, double[] u, double[] v, double r, double t) {
        double c = Math.cos(r), s = Math.sin(r);
        double x = axis[0] * c + (u[0] * Math.cos(t) + v[0] * Math.sin(t)) * s;
        double y = axis[1] * c + (u[1] * Math.cos(t) + v[1] * Math.sin(t)) * s;
        double z = axis[2] * c + (u[2] * Math.cos(t) + v[2] * Math.sin(t)) * s;
        return new double[] {x, y, z};
    }

    /** Cherry petals drifting across the sky. */
    private static void petals(Frame f, Ctx c) {
        float[] s = STAR_SETS.computeIfAbsent(818181L, k -> makeStars(81, 160, null, 0));
        f.ensure(160 * 4);
        for (int i = 0; i < 160; i++) {
            double az = (Math.toDegrees(Math.atan2(s[i * 6], -s[i * 6 + 2])) + c.t * (2 + 2 * s[i * 6 + 5])) % 360;
            double el = 70 - ((s[i * 6 + 4] * 30 + c.t * (0.8 + s[i * 6 + 3])) % 75);
            float a = (float) (Math.min(1, (el + 3) / 8) * Math.min(1, (70 - el) / 10)) * 0.75f;
            if (a <= 0.03f) continue;
            double[] d = dir(az, el);
            double[] u = new double[3], v = new double[3];
            frame(d[0], d[1], d[2], u, v);
            double rot = c.t * (1 + s[i * 6 + 5]) + i;
            double size = 0.006 + 0.006 * s[i * 6 + 3];
            double cr = Math.cos(rot) * size, sr = Math.sin(rot) * size * 0.55;
            int col = argb(a, s[i * 6 + 5] > 0.5f ? 0xFFC3D9 : 0xFFE3EE);
            quad(f, at(d, u, v, -cr, -sr), col, at(d, u, v, sr * 0.6, -cr * 0.6), col, at(d, u, v, cr, sr), col, at(d, u, v, -sr * 0.6, cr * 0.6), col);
        }
    }

    /** Thin glowing lines along the horizon. */
    private static void neonLines(Frame f, Ctx c) {
        double[] els = {1.2, 3, 5.5, 9, 14, 21};
        int segs = SEGMENTS;
        f.ensure(els.length * segs * 4);
        for (int k = 0; k < els.length; k++) {
            float pulse = 0.65f + 0.35f * (float) Math.sin(c.t * 1.3 + k);
            for (int i = 0; i < segs; i++) {
                double a0 = i * 360.0 / segs, a1 = (i + 1) * 360.0 / segs;
                float s0 = (float) (0.5 + 0.5 * Math.sin(Math.toRadians(a0))), s1 = (float) (0.5 + 0.5 * Math.sin(Math.toRadians(a1)));
                int c0 = mixRgb(0xFF00C8, 0x00E5FF, s0), c1 = mixRgb(0xFF00C8, 0x00E5FF, s1);
                double w = 0.35 + k * 0.08;
                float al = pulse * (1f - k * 0.13f);
                quad(f, dir(a0, els[k] - w), argb(0, c0), dir(a1, els[k] - w), argb(0, c1), dir(a1, els[k]), argb(al, c1), dir(a0, els[k]), argb(al, c0));
                quad(f, dir(a0, els[k]), argb(al, c0), dir(a1, els[k]), argb(al, c1), dir(a1, els[k] + w), argb(0, c1), dir(a0, els[k] + w), argb(0, c0));
            }
        }
    }

    // ───────────── geometry helpers ─────────────

    /** Two tangent directions at d (u roughly east–west, v roughly up). */
    static void frame(double x, double y, double z, double[] u, double[] v) {
        double ux = -z, uy = 0, uz = x; // up × d
        double l = Math.sqrt(ux * ux + uz * uz);
        if (l < 1e-5) {
            ux = 1;
            uz = 0;
            l = 1;
        }
        u[0] = ux / l;
        u[1] = uy;
        u[2] = uz / l;
        // v = d × u
        v[0] = y * u[2] - z * u[1];
        v[1] = z * u[0] - x * u[2];
        v[2] = x * u[1] - y * u[0];
        // v should point up
        if (v[1] < 0) {
            v[0] = -v[0];
            v[1] = -v[1];
            v[2] = -v[2];
            u[0] = -u[0];
            u[2] = -u[2];
        }
    }

    private static double[] at(double[] d, double[] u, double[] v, double a, double b) {
        return new double[] {d[0] + u[0] * a + v[0] * b, d[1] + u[1] * a + v[1] * b, d[2] + u[2] * a + v[2] * b};
    }

    private static void billboard(Frame f, double x, double y, double z, double size, int col) {
        double[] u = TMP_U, v = TMP_V;
        frame(x, y, z, u, v);
        f.ensure(4);
        f.vertex(x - (u[0] + v[0]) * size, y - (u[1] + v[1]) * size, z - (u[2] + v[2]) * size, col);
        f.vertex(x + (u[0] - v[0]) * size, y + (u[1] - v[1]) * size, z + (u[2] - v[2]) * size, col);
        f.vertex(x + (u[0] + v[0]) * size, y + (u[1] + v[1]) * size, z + (u[2] + v[2]) * size, col);
        f.vertex(x - (u[0] - v[0]) * size, y - (u[1] - v[1]) * size, z - (u[2] - v[2]) * size, col);
    }

    private static final double[] TMP_U = new double[3], TMP_V = new double[3];

    /** A four-pointed sparkle: two thin crossed quads. */
    private static void cross(Frame f, double x, double y, double z, double size, int col) {
        double[] u = TMP_U, v = TMP_V;
        frame(x, y, z, u, v);
        double t = size * 0.16;
        f.ensure(8);
        f.vertex(x - u[0] * size - v[0] * t, y - u[1] * size - v[1] * t, z - u[2] * size - v[2] * t, col);
        f.vertex(x + u[0] * size - v[0] * t, y + u[1] * size - v[1] * t, z + u[2] * size - v[2] * t, col);
        f.vertex(x + u[0] * size + v[0] * t, y + u[1] * size + v[1] * t, z + u[2] * size + v[2] * t, col);
        f.vertex(x - u[0] * size + v[0] * t, y - u[1] * size + v[1] * t, z - u[2] * size + v[2] * t, col);
        f.vertex(x - v[0] * size - u[0] * t, y - v[1] * size - u[1] * t, z - v[2] * size - u[2] * t, col);
        f.vertex(x + u[0] * t - v[0] * size, y + u[1] * t - v[1] * size, z + u[2] * t - v[2] * size, col);
        f.vertex(x + v[0] * size + u[0] * t, y + v[1] * size + u[1] * t, z + v[2] * size + u[2] * t, col);
        f.vertex(x + v[0] * size - u[0] * t, y + v[1] * size - u[1] * t, z + v[2] * size - u[2] * t, col);
    }

    /** A filled circle around d: `center` colour in the middle fading to `edge`. */
    private static void disc(Frame f, double x, double y, double z, double r, int center, int edge, int segs) {
        double[] u = new double[3], v = new double[3];
        frame(x, y, z, u, v);
        f.ensure(segs * 4);
        for (int i = 0; i < segs; i++) {
            double a0 = i * Math.PI * 2 / segs, a1 = (i + 1) * Math.PI * 2 / segs;
            double c0 = Math.cos(a0) * r, s0 = Math.sin(a0) * r, c1 = Math.cos(a1) * r, s1 = Math.sin(a1) * r;
            f.vertex(x, y, z, center);
            f.vertex(x + u[0] * c0 + v[0] * s0, y + u[1] * c0 + v[1] * s0, z + u[2] * c0 + v[2] * s0, edge);
            f.vertex(x + u[0] * c1 + v[0] * s1, y + u[1] * c1 + v[1] * s1, z + u[2] * c1 + v[2] * s1, edge);
            f.vertex(x, y, z, center);
        }
    }

    /**
     * A flat ring (an ellipse: `sx`, `sy` squash it) around d in the plane (u, v), between radii `r0` and `r1`, from
     * angle `from` to `to`; colours at its inner and outer edge.
     */
    private static void ring(Frame f, double[] d, double[] u, double[] v, double r0, double r1, double sx, double sy, int segs, int inner, int outer, double from, double to) {
        ring(f, d, u, v, r0, r1, sx, sy, segs, inner, outer, from, to, 0f);
    }

    /** The same with a moving pattern of brighter and darker streaks (spin ≠ 0: an accretion disk). */
    private static void ring(Frame f, double[] d, double[] u, double[] v, double r0, double r1, double sx, double sy, int segs, int inner, int outer, double from, double to, float spin) {
        f.ensure(segs * 4);
        for (int i = 0; i < segs; i++) {
            double a0 = from + (to - from) * i / segs, a1 = from + (to - from) * (i + 1) / segs;
            int in0 = inner, in1 = inner, out0 = outer, out1 = outer;
            if (spin != 0f) {
                float k0 = 0.75f + 0.25f * (float) Math.sin(a0 * 6 + spin * 3), k1 = 0.75f + 0.25f * (float) Math.sin(a1 * 6 + spin * 3);
                in0 = scaleAlpha(inner, k0);
                in1 = scaleAlpha(inner, k1);
            }
            double[] p0 = at(d, u, v, Math.cos(a0) * r0 * sx, Math.sin(a0) * r0 * sy), p1 = at(d, u, v, Math.cos(a1) * r0 * sx, Math.sin(a1) * r0 * sy);
            double[] q1 = at(d, u, v, Math.cos(a1) * r1 * sx, Math.sin(a1) * r1 * sy), q0 = at(d, u, v, Math.cos(a0) * r1 * sx, Math.sin(a0) * r1 * sy);
            quad(f, p0, in0, p1, in1, q1, out1, q0, out0);
        }
    }

    /** A thin line between two directions (a meteor, a bolt). */
    private static void streak(Frame f, double[] a, double[] b, double w, int ca, int cb) {
        double dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
        // across the line and across the view: (b - a) × a
        double nx = dy * a[2] - dz * a[1], ny = dz * a[0] - dx * a[2], nz = dx * a[1] - dy * a[0];
        double l = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (l < 1e-9) return;
        nx = nx / l * w;
        ny = ny / l * w;
        nz = nz / l * w;
        f.ensure(4);
        f.vertex(a[0] - nx, a[1] - ny, a[2] - nz, ca);
        f.vertex(b[0] - nx, b[1] - ny, b[2] - nz, cb);
        f.vertex(b[0] + nx, b[1] + ny, b[2] + nz, cb);
        f.vertex(a[0] + nx, a[1] + ny, a[2] + nz, ca);
    }

    private static void quad(Frame f, double[] a, int ca, double[] b, int cb, double[] c, int cc, double[] d, int cd) {
        f.ensure(4);
        f.vertex(a[0], a[1], a[2], ca);
        f.vertex(b[0], b[1], b[2], cb);
        f.vertex(c[0], c[1], c[2], cc);
        f.vertex(d[0], d[1], d[2], cd);
    }

    private static void quad(Frame f, double x, double y, double z, int ca, double[] b, int cb, double[] c, int cc) {
        f.ensure(4);
        f.vertex(x, y, z, ca);
        f.vertex(b[0], b[1], b[2], cb);
        f.vertex(c[0], c[1], c[2], cc);
        f.vertex(x, y, z, ca);
    }

    private static double[] slerp(double[] a, double[] b, double t) {
        double x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t;
        return normalize(x, y, z);
    }

    static double[] normalize(double x, double y, double z) {
        double l = Math.sqrt(x * x + y * y + z * z);
        return new double[] {x / l, y / l, z / l};
    }

    private static double[] cross(double[] a, double[] b) {
        return new double[] {a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]};
    }

    // ───────────── colour helpers ─────────────

    /** Colour by elevation: pairs of (degrees, RGB), from low to high. */
    static void grad(double el, float[] o, double... stops) {
        int n = stops.length / 2;
        if (el <= stops[0]) {
            set(o, (int) stops[1]);
            return;
        }
        for (int i = 1; i < n; i++) {
            double e1 = stops[i * 2];
            if (el <= e1) {
                double e0 = stops[i * 2 - 2];
                float t = (float) ((el - e0) / (e1 - e0));
                t = t * t * (3 - 2 * t);
                int a = (int) stops[i * 2 - 1], b = (int) stops[i * 2 + 1];
                o[0] = lerp(r(a), r(b), t);
                o[1] = lerp(g(a), g(b), t);
                o[2] = lerp(b(a), b(b), t);
                return;
            }
        }
        set(o, (int) stops[stops.length - 1]);
    }

    /** How close direction (x, y, z) is to (cx, cy, cz): 1 there, falling off over `width` radians. */
    static double glow(double x, double y, double z, double cx, double cy, double cz, double width) {
        double dot = clampD(x * cx + y * cy + z * cz, -1, 1);
        double ang = Math.acos(dot);
        return Math.exp(-(ang * ang) / (width * width));
    }

    private static void set(float[] o, int c) {
        o[0] = r(c);
        o[1] = g(c);
        o[2] = b(c);
    }

    private static void addRgb(float[] o, int c, float a) {
        if (a <= 0) return;
        o[0] = Math.min(1f, o[0] + r(c) * a);
        o[1] = Math.min(1f, o[1] + g(c) * a);
        o[2] = Math.min(1f, o[2] + b(c) * a);
    }

    private static void mixRgb(float[] o, int c, float a) {
        if (a <= 0) return;
        a = Math.min(1f, a);
        o[0] = lerp(o[0], r(c), a);
        o[1] = lerp(o[1], g(c), a);
        o[2] = lerp(o[2], b(c), a);
    }

    static int mixRgb(int a, int b, float t) {
        t = clamp(t, 0f, 1f);
        int rr = Math.round(lerp(r(a), r(b), t) * 255), gg = Math.round(lerp(g(a), g(b), t) * 255), bb = Math.round(lerp(b(a), b(b), t) * 255);
        return rr << 16 | gg << 8 | bb;
    }

    private static int mulRgb(int c, float k) {
        return Math.min(255, Math.round((c >> 16 & 255) * k)) << 16 | Math.min(255, Math.round((c >> 8 & 255) * k)) << 8 | Math.min(255, Math.round((c & 255) * k));
    }

    static int argb(float a, float[] rgb) {
        return Math.round(clamp(a, 0, 1) * 255) << 24 | Math.round(clamp(rgb[0], 0, 1) * 255) << 16 | Math.round(clamp(rgb[1], 0, 1) * 255) << 8 | Math.round(clamp(rgb[2], 0, 1) * 255);
    }

    static int argb(float a, int rgb) {
        return Math.round(clamp(a, 0, 1) * 255) << 24 | (rgb & 0xFFFFFF);
    }

    private static int scaleAlpha(int argb, float k) {
        return Math.round(clamp(((argb >>> 24) / 255f) * k, 0, 1) * 255) << 24 | (argb & 0xFFFFFF);
    }

    private static int lighten(int argb, float k) {
        int a = argb >>> 24;
        int rr = (argb >> 16 & 255), gg = (argb >> 8 & 255), bb = (argb & 255);
        rr = Math.round(rr + (235 - rr) * k);
        gg = Math.round(gg + (240 - gg) * k);
        bb = Math.round(bb + (255 - bb) * k);
        return a << 24 | Math.max(0, Math.min(255, rr)) << 16 | Math.max(0, Math.min(255, gg)) << 8 | Math.max(0, Math.min(255, bb));
    }

    private static float r(int c) {
        return (c >> 16 & 255) / 255f;
    }

    private static float g(int c) {
        return (c >> 8 & 255) / 255f;
    }

    private static float b(int c) {
        return (c & 255) / 255f;
    }

    static float lerp(float a, float b, float t) {
        return a + (b - a) * t;
    }

    static float clamp(float v, float lo, float hi) {
        return v < lo ? lo : v > hi ? hi : v;
    }

    static double clampD(double v, double lo, double hi) {
        return v < lo ? lo : v > hi ? hi : v;
    }

    static double smooth(double e0, double e1, double x) {
        double t = clampD((x - e0) / (e1 - e0), 0, 1);
        return t * t * (3 - 2 * t);
    }

    // ───────────── noise ─────────────

    /** Fractal value noise, roughly 0 … 1. */
    static double fbm(double x, double y, double z, int octaves) {
        double sum = 0, amp = 0.5, norm = 0;
        for (int i = 0; i < octaves; i++) {
            sum += noise(x, y, z) * amp;
            norm += amp;
            amp *= 0.5;
            x = x * 2.03 + 17.1;
            y = y * 2.03 + 3.7;
            z = z * 2.03 + 9.2;
        }
        return sum / norm;
    }

    static double noise(double x, double y, double z) {
        int xi = (int) Math.floor(x), yi = (int) Math.floor(y), zi = (int) Math.floor(z);
        double xf = x - xi, yf = y - yi, zf = z - zi;
        double u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
        double a = hash(xi, yi, zi), b = hash(xi + 1, yi, zi), c = hash(xi, yi + 1, zi), d = hash(xi + 1, yi + 1, zi);
        double e = hash(xi, yi, zi + 1), f = hash(xi + 1, yi, zi + 1), g = hash(xi, yi + 1, zi + 1), h = hash(xi + 1, yi + 1, zi + 1);
        double x1 = a + (b - a) * u, x2 = c + (d - c) * u, x3 = e + (f - e) * u, x4 = g + (h - g) * u;
        double y1 = x1 + (x2 - x1) * v, y2 = x3 + (x4 - x3) * v;
        return y1 + (y2 - y1) * w;
    }

    private static double hash(int x, int y, int z) {
        int h = x * 374761393 + y * 668265263 + z * 1274126177;
        h = (h ^ (h >>> 13)) * 1274126177;
        h ^= h >>> 16;
        return (h & 0xFFFFFF) / (double) 0xFFFFFF;
    }
}
