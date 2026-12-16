package pl.hammershop.client.core;

/**
 * „Mokry świat”: the ground in and after rain, on your own screen only – darker, with a sheen of the sky where you look
 * along it; puddles on level ground that mirror the sky (its colour overhead in the middle, the horizon's at the rim);
 * rings where the drops fall into them. It dries slowly after the rain. Only numbers here – the game finds the ground
 * ({@link Ground}) and draws the quads: how wet it is, which block holds a puddle, and the quads of one frame, a
 * function of the moment that allocates nothing.
 */
public final class Wet {
    public static final int LOW = 0, MEDIUM = 1, HIGH = 2;
    /** How far round the camera the ground gets wet (blocks), per quality. */
    public static final int[] RADIUS = {6, 10, 14};
    /** Rings in the puddles only this near (blocks), per quality – none on the low one. */
    static final float[] RING_RADIUS = {0f, 6f, 9f};
    /** Sides of a ring, per quality. */
    private static final int[] RING_SIDES = {0, 8, 12};
    /** The most ground blocks one frame looks at (the high quality's circle fits in its square). */
    public static final int MAX_COLUMNS = (2 * 14 + 1) * (2 * 14 + 1);
    /** The most vertices of one frame. */
    public static final int BUDGET = 24576;
    /** Full rain wets the ground in this many seconds; it dries in this many after the rain has stopped. */
    public static final float WET_SECONDS = 20f, DRY_SECONDS = 150f;
    /** Puddles show from this wetness on (fully at {@link #PUDDLES_FULL}). */
    static final float PUDDLES_FROM = 0.35f, PUDDLES_FULL = 0.85f;

    private Wet() {
    }

    /** The wetness 0 … 1 after `dt` seconds of rain 0 … 1: up in {@link #WET_SECONDS} of full rain, down slowly without. */
    public static float step(float wet, float rain, float dt) {
        if (!(dt > 0) || !(wet == wet)) return wet == wet ? wet : 0f;
        dt = Math.min(dt, 1f);
        if (rain > 0.15f) return Math.min(1f, wet + dt * Math.min(1f, rain) / WET_SECONDS);
        return Math.max(0f, wet - dt / DRY_SECONDS);
    }

    /**
     * The puddle on top of block (x, z): 0 for none, else its size 0.55 … 1 – always the same for the same block;
     * `amount` 0 … 1 gives one to up to 55 % of the level blocks.
     */
    public static float puddle(int x, int z, float amount) {
        long key = x * 73856093L ^ z * 19349663L;
        if (Skies.rnd(key, 7) >= Math.max(0f, Math.min(1f, amount)) * 0.55) return 0f;
        return (float) (0.55 + 0.45 * Skies.rnd(key, 11));
    }

    /** The ground the game found round the camera: the top face of every block the rain falls on. */
    public static final class Ground {
        public final int[] x = new int[MAX_COLUMNS], z = new int[MAX_COLUMNS];
        /** The height of the block's top face. */
        public final float[] y = new float[MAX_COLUMNS];
        /** The blocks round it are as high (a puddle can lie there). */
        public final boolean[] level = new boolean[MAX_COLUMNS];
        public int n;

        /** Adds a block; false when full. */
        public boolean add(int bx, float top, int bz, boolean flat) {
            if (n >= MAX_COLUMNS) return false;
            x[n] = bx;
            y[n] = top;
            z[n] = bz;
            level[n] = flat;
            n++;
            return true;
        }
    }

    /** The quads of one frame: positions in blocks from the camera. */
    public static final class Frame {
        public final float[] xyz = new float[BUDGET * 3];
        public final int[] argb = new int[BUDGET];
        public int vertices;

        private void vertex(double x, double y, double z, int c) {
            int o = vertices * 3;
            xyz[o] = (float) x;
            xyz[o + 1] = (float) y;
            xyz[o + 2] = (float) z;
            argb[vertices++] = c;
        }

        private boolean room(int more) {
            return vertices + more <= BUDGET;
        }
    }

    /**
     * Writes the quads of one frame into `f`: the camera at (cx, cy, cz); wet 0 … 1 ({@link #step}); rain now 0 … 1
     * (rings only while it rains); seconds: a steady clock; the player's „Mokrość”, „Kałuże” and „Kręgi” 0 … 1 and
     * quality; top and horizon: the sky's colour overhead and at the horizon (RGB). Returns the vertices written.
     */
    public static int build(Frame f, Ground g, double cx, double cy, double cz, float wet, float rain, double seconds,
                            float wetness, float puddles, float ripples, int quality, int top, int horizon) {
        f.vertices = 0;
        int q = Math.max(LOW, Math.min(HIGH, quality));
        float w = clamp(wet) * clamp(wetness);
        if (w <= 0.004f || g == null) return 0;
        float r = RADIUS[q], ringR = RING_RADIUS[q];
        int sides = RING_SIDES[q];
        // „Kałuże” sets how many there are; how clear they are follows the wetness alone
        float pk = smooth(PUDDLES_FROM, PUDDLES_FULL, clamp(wet));
        float rk = clamp(rain) * clamp(ripples);
        for (int i = 0; i < g.n; i++) {
            double x0 = g.x[i] - cx, z0 = g.z[i] - cz, y0 = g.y[i] - cy;
            double mx = x0 + 0.5, mz = z0 + 0.5, d = Math.sqrt(mx * mx + mz * mz);
            float fade = 1f - smooth(r - 3f, r, (float) d);
            if (fade <= 0.01f || y0 > -0.05) continue; // only ground below the eye
            if (!f.room(4)) break;
            // the wet ground: darker looking down on it, the sky's sheen looking along it
            double y = y0 + 0.006;
            groundVertex(f, x0, y, z0, w * fade, top, horizon);
            groundVertex(f, x0, y, z0 + 1, w * fade, top, horizon);
            groundVertex(f, x0 + 1, y, z0 + 1, w * fade, top, horizon);
            groundVertex(f, x0 + 1, y, z0, w * fade, top, horizon);
            float size = pk > 0.004f && g.level[i] ? puddle(g.x[i], g.z[i], puddles) : 0f;
            if (size <= 0f) continue;
            long key = g.x[i] * 73856093L ^ g.z[i] * 19349663L;
            double px = mx + (Skies.rnd(key, 12) - 0.5) * 0.16, pz = mz + (Skies.rnd(key, 13) - 0.5) * 0.16;
            // up to most of a block across, spilling over onto the level blocks round it: neighbours run together
            double pr = 0.8 * size * (0.55 + 0.45 * smooth(PUDDLES_FROM, PUDDLES_FULL, clamp(wet)));
            if (!f.room(16)) break;
            puddleQuads(f, key, px, y0 + 0.012, pz, pr, pk * fade, top, horizon);
            if (rk > 0.01f && d < ringR && sides > 0) {
                for (int k = 0; k < 2; k++) {
                    if (!f.room(sides * 4)) break;
                    double h = Skies.rnd(key, 20 + k);
                    double t = seconds * (0.55 + 0.35 * h) + Skies.rnd(key, 30 + k) + k * 0.5;
                    double phase = frac(t);
                    // every drop lands somewhere else in the puddle
                    long drop = key ^ (long) Math.floor(t) * 0x9E3779B1L;
                    double ax = px + (Skies.rnd(drop, 40 + k) - 0.5) * pr, az = pz + (Skies.rnd(drop, 42 + k) - 0.5) * pr;
                    float a = (float) (Math.pow(1 - phase, 1.4) * 0.8) * rk * fade;
                    if (a < 0.01f) continue;
                    double rr = pr * (0.08 + 0.55 * phase);
                    ring(f, ax, y0 + 0.016, az, rr, 0.018 + 0.016 * (1 - phase), sides, Skies.argb(a, Skies.mixRgb(horizon, 0xFFFFFF, 0.65f)));
                }
            }
        }
        return f.vertices;
    }

    /** How much of the sky a wet surface mirrors at this view: little looking straight down, much along it. */
    static float fresnel(double x, double y, double z) {
        double l = Math.sqrt(x * x + y * y + z * z);
        double cos = l > 1e-6 ? Math.abs(y) / l : 1;
        double k = 1 - cos;
        return (float) (0.04 + 0.96 * k * k * k * k);
    }

    /** The sky seen in a wet surface: overhead looking down, the horizon looking along it. */
    static int reflection(float fres, int top, int horizon) {
        return Skies.mixRgb(top, horizon, Math.min(1f, 0.25f + fres));
    }

    private static void groundVertex(Frame f, double x, double y, double z, float k, int top, int horizon) {
        float fr = fresnel(x, y, z);
        int c = Skies.mixRgb(0x000000, reflection(fr, top, horizon), 0.1f + 0.75f * fr);
        f.vertex(x, y, z, Skies.argb(k * (0.24f + 0.34f * fr), c));
    }

    /** A puddle: a soft-edged octagon round (x, z), the middle mirroring more than the rim. */
    private static void puddleQuads(Frame f, long key, double x, double y, double z, double r, float k, int top, int horizon) {
        // a mirror of the sky – brighter than the wet ground round it: the sky high up looking down into it,
        // nearer the horizon the flatter the look
        float fc = fresnel(x, y, z);
        int in = Skies.argb(k * (0.8f + 0.15f * fc), Skies.mixRgb(reflection(Math.min(1f, 0.2f + fc), top, horizon), 0xFFFFFF, 0.12f));
        int rim = Skies.argb(k * 0.55f, reflection(Math.min(1f, 0.45f + fc), top, horizon));
        // each quad of the fan in the game's up-face order (the side seen from above)
        for (int j = 0; j < 8; j += 2) {
            f.vertex(x, y, z, in);
            for (int s = 2; s >= 0; s--) {
                int n = (j + s) % 8;
                double rr = r * (0.8 + 0.2 * Skies.rnd(key, 50 + n));
                double ang = n * (Math.PI / 4) + 0.3 * Skies.rnd(key, 60);
                f.vertex(x + Math.cos(ang) * rr, y, z + Math.sin(ang) * rr, rim);
            }
        }
    }

    /** A thin ring round (x, z): radius r, width w. */
    private static void ring(Frame f, double x, double y, double z, double r, double w, int sides, int c) {
        int edge = c & 0x00FFFFFF;
        double inner = Math.max(0, r - w);
        for (int s = 0; s < sides; s++) {
            double a0 = s * (2 * Math.PI / sides), a1 = (s + 1) * (2 * Math.PI / sides);
            double c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
            // the game's up-face order, the side seen from above
            f.vertex(x + c1 * inner, y, z + s1 * inner, edge);
            f.vertex(x + c1 * r, y, z + s1 * r, c);
            f.vertex(x + c0 * r, y, z + s0 * r, c);
            f.vertex(x + c0 * inner, y, z + s0 * inner, edge);
        }
    }

    private static float clamp(float v) {
        return v == v ? Math.max(0f, Math.min(1f, v)) : 0f;
    }

    private static float smooth(float a, float b, float v) {
        float t = Math.max(0f, Math.min(1f, (v - a) / (b - a)));
        return t * t * (3 - 2 * t);
    }

    private static double frac(double v) {
        return v - Math.floor(v);
    }
}
