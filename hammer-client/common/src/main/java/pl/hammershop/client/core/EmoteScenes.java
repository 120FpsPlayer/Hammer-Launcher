package pl.hammershop.client.core;

/**
 * The light show of every emote (the owner, 31 December: „większość emotek jest nudna … zrób takie dojebane”): sound waves out of a guitar,
 * a disco floor, fireworks, a storm cloud over a facepalm. Each is a plain function of the time since the emote began – the same second
 * gives the same picture everywhere, nothing is kept between frames and nothing is made anew.
 *
 * <p>A show stands round the player: s – to the player's left, u – up from the feet, f – ahead (blocks). Coloured quads only
 * ({@link Fx.Pen}), never more than {@link #SHARE} vertices.
 *
 * <p><b>The launcher shows the very same thing</b>: {@code tools/scenes2js.js} turns this file into JavaScript
 * (hammer-launcher/src/renderer/assets/emotes/scenes.js) – run it after every change here; a test in the launcher says when it was
 * forgotten. That is why the code below keeps to simple Java: static fields and methods, {@code float} / {@code int} locals, no whole-number
 * division (use {@link #idiv}), one statement after „case … ->”, and what differs between the two stands between the marks „@native”.
 */
public final class EmoteScenes {
    /** The most vertices one show writes a frame. */
    public static final int SHARE = 7000;
    private static final int HEAD = 0, BODY = 1, RIGHT = 2, LEFT = 3, RFOOT = 4, LFOOT = 5;
    private static final int GOLD = 0xFFC23A, AMBER = 0xFF8A1E, FIRE = 0xFF5A12, CYAN = 0x4FE3FF, BLUE = 0x4A8BFF, PINK = 0xFF5FB4, VIOLET = 0xB45CFF, GREEN = 0x5CFF8A, RED = 0xFF3B3B, WHITE = 0xFFFFFF, ICE = 0xBFE9FF;
    private static final int[] DISCO = {0xFF4FA0, 0x4FD8FF, 0xFFD84A, 0x8A6BFF, 0x5CFF9E, 0xFF8A3C};
    private static final int[] PARTY = {0xFF5A6E, 0xFFC93C, 0x5CE07A, 0x4FB6FF, 0xC07BFF, 0xFF8FC8, 0xFFFFFF};

    private static final int[] NOTE = Fx.runs("...XXXXX", "...XXXXX", "...X...X", "...X...X", "...X...X", ".XXX.XXX", "XXXXXXXX", ".XX..XX.");
    private static final int[] SOLO = Fx.runs("..XX..", "..XXX.", "..X.XX", "..X..X", "..X...", ".XX...", "XXX...", ".X....");
    private static final int[] HEART = Fx.runs(".XX...XX.", "XXXX.XXXX", "XXXXXXXXX", "XXXXXXXXX", ".XXXXXXX.", "..XXXXX..", "...XXX...", "....X....");
    private static final int[] CHECK = Fx.runs("........XX", ".......XXX", "......XXX.", "XX...XXX..", "XXX.XXX...", ".XXXXX....", "..XXX.....", "...X......");
    private static final int[] CROSS = Fx.runs("XX....XX", "XXX..XXX", ".XXXXXX.", "..XXXX..", "..XXXX..", ".XXXXXX.", "XXX..XXX", "XX....XX");
    private static final int[] ASK = Fx.runs(".XXXXX.", "XXX.XXX", "XX...XX", "....XXX", "...XXX.", "...XX..", ".......", "...XX..", "...XX..");
    private static final int[] BANG = Fx.runs("XXX", "XXX", "XXX", "XXX", "XXX", "...", "XXX", "XXX");
    private static final int[] STAR = Fx.runs("....X....", "....X....", "...XXX...", "XXXXXXXXX", ".XXXXXXX.", "..XXXXX..", "..XXXXX..", ".XXX.XXX.", ".X.....X.");
    private static final int[] FACE = Fx.runs("...XXXXX...", ".XXXXXXXXX.", ".XXXXXXXXX.", "XXXXXXXXXXX", "XXXXXXXXXXX", "XXXXXXXXXXX", "XXXXXXXXXXX", "XXXXXXXXXXX", ".XXXXXXXXX.", ".XXXXXXXXX.", "...XXXXX...");
    private static final int[] GRIN = Fx.runs("...........", "...........", "...........", "..XX...XX..", ".X..X.X..X.", "...........", "..XXXXXXX..", "..XXXXXXX..", "...XXXXX...", "...........", "...........");
    private static final int[] HALF = Fx.runs(".XX..", "XXXX.", "XXXXX", "XXXX.", ".XXXX", "..XX.", "...XX", "....."), HALVE = Fx.runs("..XX.", ".XXXX", "XXXXX", ".XXXX", "XXXX.", ".XX..", "XX...", ".....");
    private static final int[] SKULL = Fx.runs(".XXXXX.", "XXXXXXX", "X..X..X", "X..X..X", "XXX.XXX", ".XXXXX.", ".X.X.X.");
    private static final int[] BULB = Fx.runs("..XXXX..", ".XXXXXX.", "XXXXXXXX", "XXXXXXXX", "XXXXXXXX", ".XXXXXX.", "..XXXX..", "........", "..XXXX..", "...XX...");
    private static final int[] BAT = Fx.runs("X.........X", "XX..X.X..XX", "XXXXXXXXXXX", ".XXXXXXXXX.", "..X.XXX.X..", ".....X.....");
    private static final int[] FISH = Fx.runs("...XXX...X", ".XXXXXX.XX", "XXXXXXXXXX", ".XXXXXX.XX", "...XXX...X");
    private static final int[] DROP = Fx.runs("..X..", "..X..", ".XXX.", "XXXXX", "XXXXX", ".XXX.");
    private static final int[] ROSE = Fx.runs(".XXX.", "XX.XX", "X.X.X", "XX.XX", ".XXX.");
    private static final int[] CROWN = Fx.runs("X...X...X", "XX.XXX.XX", "XXXXXXXXX", "XXXXXXXXX", ".XXXXXXX.", ".........", ".XXXXXXX.");
    private static final int[] PALM = Fx.runs(".X.X.X.", ".X.X.X.X", ".X.X.X.X", ".XXXXXXX", "XXXXXXXX", "XXXXXXX.", ".XXXXX..", "..XXX...");

    // the show being written (one thread draws)
    private static Fx.Pen p;
    private static float x, y, z;
    /** The player's left and front on the ground. */
    private static float lx, lz, nx, nz;
    private static int seed;
    private static float dense = 1;
    /** In an emote played together: the place in the group, how many they are, and how far ahead its middle is (blocks). */
    private static int role, count;
    private static float mid;
    /** Where {@link #at} found a point of the body. */
    private static float hs, hu, hf;

    private EmoteScenes() {
    }

    //@native (the launcher has its own of these: scenes2js.js)
    /** Model pixels to a block, as the game draws a player (15/16 of the model's size). */
    private static final float PIXEL = 0.9375f / 16;
    private static final float TAU = (float) (Math.PI * 2);
    private static final float[] POSE = new float[Emotes.SIZE], RIG = new float[EmoteRig.SIZE];
    private static String emote;
    private static int crowd;

    private static float sin(float a) {
        return (float) Math.sin(a);
    }

    private static float cos(float a) {
        return (float) Math.cos(a);
    }

    private static float sqrt(float a) {
        return (float) Math.sqrt(a);
    }

    private static int floor(float a) {
        return (int) Math.floor(a);
    }

    private static int idiv(int a, int b) {
        return Math.floorDiv(a, b);
    }

    private static int argb(int rgb, float a) {
        return Fx.argb(rgb, a);
    }

    private static int mix(int a, int b, float t) {
        return Fx.mix(a, b, t);
    }

    private static int hue(float v) {
        return Fx.hue(v);
    }

    /** A steady number 0 … 1 for the i-th thing of the k-th kind. */
    private static float h(int i, int k) {
        return Show.hash(i + seed * 131, k);
    }

    /** Where a point of a body part (its own space, model pixels) is `t` seconds into the emote: into hs, hu, hf. */
    private static void at(int bone, float t, float px, float py, float pz) {
        Emotes.pose(emote, Math.max(0, t), role, crowd, POSE);
        EmoteRig.stand(RIG);
        EmoteRig.apply(POSE, RIG);
        int o = bone * 6;
        float cx = cos(RIG[o + 3]), sx = sin(RIG[o + 3]), cy = cos(RIG[o + 4]), sy = sin(RIG[o + 4]), cz = cos(RIG[o + 5]), sz = sin(RIG[o + 5]);
        float mx = RIG[o] + cz * cy * px + (cz * sy * sx - sz * cx) * py + (cz * sy * cx + sz * sx) * pz;
        float my = RIG[o + 1] + sz * cy * px + (sz * sy * sx + cz * cx) * py + (sz * sy * cx - cz * sx) * pz;
        float mz = RIG[o + 2] - sy * px + cy * sx * py + cy * cx * pz;
        hs = mx * PIXEL;
        hu = (24 - my) * PIXEL;
        hf = -mz * PIXEL;
    }

    /**
     * Writes the show of `id`, `t` seconds after the emote began, round the player whose feet are at (wx, wy, wz) and whose body looks `yaw`
     * degrees (the game's: 0 = towards +z; in an emote played together to the partner or the middle of the group, `ahead` blocks away).
     * `few`: a slow computer or somebody far away – about half of the pieces.
     */
    public static void draw(Fx.Pen pen, String id, float t, int part, int many, float ahead, double wx, double wy, double wz, float yaw, int salt, boolean few) {
        if (id == null || t < 0 || t >= Emotes.length(id) / 1000f) return;
        p = pen;
        x = pen.relX(wx);
        y = pen.relY(wy);
        z = pen.relZ(wz);
        float a = (float) Math.toRadians(yaw);
        nx = -sin(a);
        nz = cos(a);
        lx = cos(a);
        lz = sin(a);
        emote = id;
        crowd = Math.max(1, many);
        role = part;
        count = crowd;
        mid = ahead;
        seed = salt & 63;
        dense = few ? 0.5f : 1;
        int before = pen.limit;
        pen.limit = Math.min(before, pen.vertices + (few ? SHARE / 2 : SHARE));
        show(id, t, Emotes.length(id) / 1000f);
        pen.limit = before;
        pen.layer(0);
    }

    /** What the drummer strikes in this emote: {when, s, u, f, which drum}. */
    private static float[][] hits() {
        return "drums".equals(emote) ? DRUM_HITS : BAND_HITS;
    }

    private static final float[][] DRUM_HITS = local(BandEmotes.DRUM_HITS), BAND_HITS = local(BandEmotes.BAND_HITS);

    private static float[][] local(BandEmotes.Hit[] hits) {
        float[][] all = new float[hits.length][];
        for (int i = 0; i < all.length; i++) {
            float[] at = BandEmotes.DRUMS[hits[i].drum()];
            all[i] = new float[]{hits[i].t(), at[0] * PIXEL, (24 - at[1]) * PIXEL, -at[2] * PIXEL, hits[i].drum()};
        }
        return all;
    }

    /** Every emote has a show (the tests ask). */
    static boolean has(String id) {
        return id != null && Emotes.known(id);
    }
    //@end

    /** How much of the show is there at this moment: nothing pops in at the start or out at the end. */
    private static float left = 1;

    private static int lit(int rgb, float a) {
        return argb(rgb, a * left);
    }

    private static void show(String id, float t, float len) {
        left = ramp(t, 0, 0.1f) * (1 - ramp(t, len - 0.28f, len - 0.02f));
        switch (id) {
            case "nod" -> nod(t, len);
            case "headshake" -> headshake(t, len);
            case "shrug" -> shrug(t, len);
            case "wave" -> wave(t, len);
            case "dance" -> dance(t, len);
            case "clap" -> clap(t, len);
            case "cheer" -> cheer(t, len);
            case "bow" -> bow(t, len);
            case "facepalm" -> facepalm(t, len);
            case "point" -> point(t, len);
            case "dab" -> dab(t, len);
            case "floss" -> floss(t, len);
            case "robot" -> robot(t, len);
            case "guitar" -> guitar(t, len);
            case "zombie" -> zombie(t, len);
            case "salute" -> salute(t, len);
            case "tpose" -> tpose(t, len);
            case "laugh" -> laugh(t, len);
            case "cry" -> cry(t, len);
            case "kick" -> kick(t, len);
            case "think" -> think(t, len);
            case "boxing" -> boxing(t, len);
            case "jacks" -> jacks(t, len);
            case "chicken" -> chicken(t, len);
            case "backflip" -> backflip(t, len);
            case "breakdance" -> breakdance(t, len);
            case "hero" -> hero(t, len);
            case "meditate" -> meditate(t, len);
            case "dj" -> dj(t, len);
            case "rich" -> rich(t, len);
            case "trophy" -> trophy(t, len);
            case "boom" -> boom(t, len);
            case "magic" -> magic(t, len);
            case "s1forging" -> forging(t, len);
            case "s2skate" -> skate(t, len);
            case "s3swim" -> swim(t, len);
            case "highfive" -> highfive(t, len);
            case "hug" -> hug(t, len);
            case "duodance" -> duodance(t, len);
            case "teamhands" -> teamhands(t, len);
            case "teamwave" -> teamwave(t, len);
            case "teamdance" -> teamdance(t, len);
            case "trumpet" -> trumpet(t, len);
            case "drums" -> drums(t, len);
            case "teamband" -> band(t, len);
            case "teamcamp" -> camp(t, len);
            default -> {
            }
        }
    }

    // ───────────── small sums ─────────────

    private static int few(int n) {
        return Math.max(1, floor(n * dense + 0.5f));
    }

    private static float ramp(float t, float a, float b) {
        float v = Math.max(0, Math.min(1, (t - a) / (b - a)));
        return v * v * (3 - 2 * v);
    }

    /** Up over `up` seconds at the start, down over `down` at the end. */
    private static float fade(float t, float len, float up, float down) {
        return ramp(t, 0, up) * (1 - ramp(t, len - down, len - 0.03f));
    }

    private static float fract(float v) {
        return v - floor(v);
    }

    /** 1 on the beat, gone before the next one. */
    private static float beat(float b) {
        float v = 1 - fract(b);
        return b < 0 ? 0 : v * v;
    }

    /** Fast at first, then slower and slower. */
    private static float out(float v) {
        float r = 1 - Math.max(0, Math.min(1, v));
        return 1 - r * r * r;
    }

    /** Grows past its size and settles (0 … 1). */
    private static float pop(float v) {
        if (v <= 0) return 0;
        if (v >= 1) return 1;
        float r = v - 1;
        return 1 + 2.7f * r * r * r + 1.7f * r * r;
    }

    /** … −1 to 1. */
    private static float pm(int i, int k) {
        return h(i, k) * 2 - 1;
    }

    // ───────────── light and shapes ─────────────

    private static float wx(float s, float f) {
        return x + lx * s + nx * f;
    }

    private static float wz(float s, float f) {
        return z + lz * s + nz * f;
    }

    private static void glow(float s, float u, float f, float r, int rgb, float a) {
        if (a > 0.01f && r > 0.004f) p.lamp(wx(s, f), y + u, wz(s, f), r, rgb, a * left);
    }

    /** A hot light: white in the middle, its colour round it. */
    private static void hot(float s, float u, float f, float r, int rgb, float a) {
        glow(s, u, f, r, rgb, a * 0.75f);
        glow(s, u, f, r * 0.45f, mix(rgb, WHITE, 0.75f), a);
    }

    private static void line(float s0, float u0, float f0, float s1, float u1, float f1, float w0, float w1, int c0, int c1) {
        p.line(wx(s0, f0), y + u0, wz(s0, f0), wx(s1, f1), y + u1, wz(s1, f1), w0, w1, c0, c1);
    }

    /** A line of light with a white core. */
    private static void neon(float s0, float u0, float f0, float s1, float u1, float f1, float w, int rgb, float a) {
        if (a <= 0.01f) return;
        line(s0, u0, f0, s1, u1, f1, w * 3, w * 3, lit(rgb, a * 0.5f), lit(rgb, a * 0.5f));
        line(s0, u0, f0, s1, u1, f1, w, w, lit(mix(rgb, WHITE, 0.6f), a), lit(mix(rgb, WHITE, 0.6f), a));
    }

    private static void quad(float s0, float u0, float f0, float s1, float u1, float f1, float s2, float u2, float f2, float s3, float u3, float f3, int c0, int c1, int c2, int c3) {
        p.quad(wx(s0, f0), y + u0, wz(s0, f0), wx(s1, f1), y + u1, wz(s1, f1), wx(s2, f2), y + u2, wz(s2, f2), wx(s3, f3), y + u3, wz(s3, f3), c0, c1, c2, c3);
    }

    /** Four thin points of light. */
    private static void twinkle(float s, float u, float f, float size, float turn, int rgb, float a) {
        if (a <= 0.01f || size <= 0.004f) return;
        float px = wx(s, f), py = y + u, pz = wz(s, f);
        int full = lit(rgb, a), none = rgb & 0xFFFFFF;
        for (int k = 0; k < 2; k++) {
            float c = cos(turn + k * TAU / 4), n = sin(turn + k * TAU / 4), w = size * 0.13f;
            float ax = p.rx * c + p.ux * n, ay = p.ry * c + p.uy * n, az = p.rz * c + p.uz * n, bx = p.ux * c - p.rx * n, by = p.uy * c - p.ry * n, bz = p.uz * c - p.rz * n;
            p.quad(px - ax * size, py - ay * size, pz - az * size, px - bx * w, py - by * w, pz - bz * w, px + ax * size, py + ay * size, pz + az * size, px + bx * w, py + by * w, pz + bz * w, none, full, none, full);
        }
    }

    /** A ring lying on the ground (or in the air at `u`), soft on both sides. */
    private static void ring(float s, float u, float f, float r, float half, int rgb, float a, int n) {
        if (a <= 0.01f || r <= 0) return;
        p.ringOnGround(wx(s, f), y + u, wz(s, f), r, half, lit(rgb, a), n < 18 ? n : Math.max(18, few(n)));
    }

    /** A soft pool of light on the ground. */
    private static void pool(float s, float f, float r, int rgb, float a) {
        if (a <= 0.01f) return;
        p.band(wx(s, f), y + 0.015f, wz(s, f), 0, r * 0.45f, lit(rgb, a), lit(rgb, a * 0.6f), Math.max(8, few(18)), 0, TAU);
        p.band(wx(s, f), y + 0.015f, wz(s, f), r * 0.45f, r, lit(rgb, a * 0.6f), rgb & 0xFFFFFF, Math.max(8, few(18)), 0, TAU);
    }

    /** Light standing on a circle, fading upwards. */
    private static void wall(float s, float f, float r, float high, int rgb, float a, int n) {
        if (a <= 0.01f || high <= 0.01f) return;
        int m = Math.max(8, few(n)), none = rgb & 0xFFFFFF;
        // seen from the side its two edges would stand there as bright lines: it thins out towards them
        float l = Math.max(0.01f, sqrt(p.fx * p.fx + p.fz * p.fz)), vs = (p.fx * lx + p.fz * lz) / l, vf = (p.fx * nx + p.fz * nz) / l, c0 = 1, n0 = 0, a0 = a * Math.abs(vs);
        for (int i = 1; i <= m; i++) {
            float c1 = cos(TAU * i / m), n1 = sin(TAU * i / m), a1 = a * Math.abs(c1 * vs + n1 * vf);
            quad(s + c0 * r, 0.02f, f + n0 * r, s + c1 * r, 0.02f, f + n1 * r, s + c1 * r, high, f + n1 * r, s + c0 * r, high, f + n0 * r, lit(rgb, a0), lit(rgb, a1), none, none);
            c0 = c1;
            n0 = n1;
            a0 = a1;
        }
    }

    /** What runs out over the ground from a hit `t` seconds ago: two rings, a low wall of light, a flash. */
    private static void shock(float s, float f, float t, float reach, int rgb, float a) {
        if (t < 0 || t > 0.9f) return;
        float v = t / 0.75f, r = 0.2f + reach * out(v);
        p.layer(2);
        if (v < 1) {
            ring(s, 0.04f, f, r, 0.1f + 0.3f * v, rgb, a * (1 - v), 30);
            ring(s, 0.05f, f, r, 0.05f, mix(rgb, WHITE, 0.7f), a * (1 - v), 30);
            wall(s, f, r, 0.55f * (1 - v), rgb, a * 0.7f * (1 - v), 24);
        }
        float w = (t - 0.14f) / 0.75f;
        if (w > 0 && w < 1) ring(s, 0.04f, f, 0.15f + reach * 0.7f * out(w), 0.12f, rgb, a * 0.6f * (1 - w), 26);
        pool(s, f, reach * 0.6f, rgb, a * 0.7f * (1 - ramp(t, 0, 0.35f)));
        p.layer(0);
    }

    /** A hoop of light round the axis that looks `yaw` (0 = ahead, positive: to the player's left) and `pitch` up: a sound wave. */
    private static void hoop(float s, float u, float f, float yaw, float pitch, float r, float half, int rgb, float a, int n) {
        if (a <= 0.01f || r <= 0.01f) return;
        float as = cos(yaw), af = -sin(yaw), bs = -sin(yaw) * sin(pitch), bu = cos(pitch), bf = -cos(yaw) * sin(pitch);
        int m = n < 14 ? n : Math.max(14, few(n)), core = lit(rgb, a), none = rgb & 0xFFFFFF;
        float c0 = 1, n0 = 0;
        for (int i = 1; i <= m; i++) {
            float c1 = cos(TAU * i / m), n1 = sin(TAU * i / m);
            float ds0 = as * c0 + bs * n0, du0 = bu * n0, df0 = af * c0 + bf * n0, ds1 = as * c1 + bs * n1, du1 = bu * n1, df1 = af * c1 + bf * n1;
            float r0 = Math.max(0.01f, r - half), r2 = r + half;
            quad(s + ds0 * r0, u + du0 * r0, f + df0 * r0, s + ds0 * r, u + du0 * r, f + df0 * r, s + ds1 * r, u + du1 * r, f + df1 * r, s + ds1 * r0, u + du1 * r0, f + df1 * r0, none, core, core, none);
            quad(s + ds0 * r, u + du0 * r, f + df0 * r, s + ds0 * r2, u + du0 * r2, f + df0 * r2, s + ds1 * r2, u + du1 * r2, f + df1 * r2, s + ds1 * r, u + du1 * r, f + df1 * r, core, none, none, core);
            c0 = c1;
            n0 = n1;
        }
    }

    /** Sound: hoops that leave (s, u, f) one after another, `rate` a second between two moments, flying `reach` blocks and growing from r0 to r1. */
    private static void sound(float t, float from, float to, float rate, float s, float u, float f, float yaw, float pitch, float reach, float r0, float r1, int rgb, float a) {
        float life = 0.7f, ds = sin(yaw) * cos(pitch), du = sin(pitch), df = cos(yaw) * cos(pitch);
        int last = floor((Math.min(t, to) - from) * rate);
        for (int i = Math.max(0, last - 2); i <= last; i++) {
            float age = (t - from - i / rate) / life;
            if (age < 0 || age >= 1) continue;
            float go = reach * out(age);
            hoop(s + ds * go, u + du * go, f + df * go, yaw, pitch, r0 + (r1 - r0) * out(age), 0.035f + 0.05f * age, rgb, a * (1 - age), 20);
        }
    }

    /** One wave of sound that left `t` seconds ago. */
    private static void blast(float t, float life, float s, float u, float f, float yaw, float pitch, float reach, float r0, float r1, int rgb, float a) {
        if (t < 0 || t >= life) return;
        float v = t / life, go = reach * out(v);
        hoop(s + sin(yaw) * cos(pitch) * go, u + sin(pitch) * go, f + cos(yaw) * cos(pitch) * go, yaw, pitch, r0 + (r1 - r0) * out(v), 0.05f + 0.1f * v, rgb, a * (1 - v), 26);
    }

    /** Sparks thrown out of a point `t` seconds ago: thin lines along their flight that fall. */
    private static void sparks(int n, int k, float t, float s, float u, float f, float speed, float up, float life, int bright, int cold) {
        if (t < 0 || t > life * 1.3f) return;
        p.layer(3);
        for (int i = 0; i < few(n); i++) {
            float own = life * (0.6f + 0.7f * h(i, k)), v = t / own;
            if (v >= 1) continue;
            float a = TAU * h(i, k + 1), go = speed * (0.35f + 0.65f * h(i, k + 2)), high = up * (0.3f + 0.7f * h(i, k + 3)), t0 = Math.max(0, t - 0.055f);
            float vs = cos(a) * go, vf = sin(a) * go, bu = u + high * t - 4.6f * t * t;
            if (bu < 0.02f) continue;
            line(s + vs * t0, Math.max(0.02f, u + high * t0 - 4.6f * t0 * t0), f + vf * t0, s + vs * t, bu, f + vf * t, 0.005f, 0.026f, cold & 0xFFFFFF, lit(mix(bright, cold, v), Math.min(1, (1 - v) * 2.2f)));
        }
        p.layer(0);
    }

    /** A rocket that burst `t` seconds ago: rays that open, bend down and glitter. */
    private static void rocket(int k, float t, float s, float u, float f, float big, int c0, int c1) {
        if (t < 0 || t > 1.15f) return;
        if (t < 0.22f) hot(s, u, f, big * (0.35f + 2.4f * t), c0, 0.95f * (1 - t / 0.22f));
        float r = big * out(t / 0.8f), r0 = big * out(Math.max(0, t - 0.13f) / 0.8f), a = 1 - ramp(t, 0.45f, 1.12f), fall = 0.55f * t * t;
        p.layer(2);
        for (int i = 0; i < few(24); i++) {
            float up = 1 - 2 * (i + 0.5f) / few(24), w = sqrt(Math.max(0, 1 - up * up)), g = i * 2.399f + k, own = 0.8f + 0.2f * h(i, k);
            float ds = cos(g) * w * own, df = sin(g) * w * own, du = up * own;
            int c = i % 3 == 0 ? c1 : c0;
            line(s + ds * r0, u + du * r0 - fall, f + df * r0, s + ds * r, u + du * r - fall, f + df * r, 0.004f, 0.026f * big, lit(c, 0.1f * a), lit(mix(c, WHITE, 0.35f), a));
            if (t > 0.35f && h(i + floor(t * 22) * 31, k + 7) > 0.55f) twinkle(s + ds * r, u + du * r - fall, f + df * r, 0.1f * big, i, WHITE, a);
        }
        p.layer(0);
    }

    /** A tail of light that climbs to where a rocket bursts. */
    private static void climb(float t, float life, float s0, float f0, float s1, float u1, float f1, int rgb) {
        if (t < 0 || t >= life) return;
        float v = out(t / life), w = out(Math.max(0, t - 0.12f) / life);
        line(s0 + (s1 - s0) * w, u1 * w, f0 + (f1 - f0) * w, s0 + (s1 - s0) * v, u1 * v, f0 + (f1 - f0) * v, 0.01f, 0.05f, rgb & 0xFFFFFF, lit(mix(rgb, WHITE, 0.5f), 0.95f));
    }

    /** Paper thrown up `t` seconds ago that turns and sails down. */
    private static void confetti(int n, int k, float t, float s, float u, float f, float wide, float high, float life) {
        if (t < 0 || t > life) return;
        for (int i = 0; i < few(n); i++) {
            float a = TAU * h(i, k), r = wide * (0.25f + 0.75f * h(i, k + 1)), slow = 1 - (float) Math.exp(-3.2f * t);
            float up = u + high * (0.45f + 0.55f * h(i, k + 2)) * slow - (0.55f + 0.5f * h(i, k + 3)) * t * Math.min(1, t * 1.4f);
            if (up < 0.03f) up = 0.03f;
            float ps = s + cos(a) * r * slow + 0.12f * sin(t * 4 + i), pf = f + sin(a) * r * slow + 0.1f * cos(t * 3.4f + i * 2), w = 0.042f, turn = i * 1.7f + t * (3 + 4 * h(i, k + 4)), tip = i + t * 7;
            float cs = cos(turn) * w, cf = sin(turn) * w, ts = -sin(turn) * cos(tip) * w * 1.6f, tu = sin(tip) * w * 1.6f, tf = cos(turn) * cos(tip) * w * 1.6f;
            int c = lit(mix(PARTY[i % PARTY.length], 0x000000, 0.22f * (1 + sin(tip))), 1 - ramp(t, life - 0.5f, life));
            quad(ps - cs - ts, up - tu, pf - cf - tf, ps + cs - ts, up - tu, pf + cf - tf, ps + cs + ts, up + tu, pf + cf + tf, ps - cs + ts, up + tu, pf - cf + tf, c, c, c, c);
        }
    }

    /** Fire that burns at (s, u, f): tongues that rise, get redder and go out. */
    private static void fire(float s, float u, float f, float wide, float high, float t, int k, float a) {
        if (a <= 0.01f) return;
        for (int i = 0; i < few(11); i++) {
            float v = fract(t * (1.15f + 0.5f * h(i, k)) + h(i, k + 1)), g = TAU * h(i + floor(t * 1.4f + h(i, k + 1)) * 17, k + 2), r = wide * (0.7f - 0.6f * v) * h(i, k + 3);
            float w = wide * (0.62f - 0.45f * v), px = s + cos(g) * r + 0.05f * sin(t * 9 + i * 2), pf = f + sin(g) * r, pu = u + high * v * (0.75f + 0.25f * h(i, k + 4));
            int c = v < 0.25f ? mix(0xFFF6C8, 0xFFC440, v * 4) : v < 0.6f ? mix(0xFFC440, 0xFF6A14, (v - 0.25f) / 0.35f) : mix(0xFF6A14, 0xF03408, (v - 0.6f) / 0.4f);
            p.layer(i % 3);
            glow(px, pu, pf, w * 1.15f, c, a * (1 - v * v) * 0.95f);
            float tall = high * 0.34f * (1 - 0.6f * v);
            line(px, pu - tall * 0.4f, pf, px + 0.04f * sin(t * 13 + i), pu + tall, pf, w * 0.5f, 0.004f, lit(mix(c, WHITE, 0.35f), a * (1 - v)), c & 0xFFFFFF);
        }
        p.layer(0);
    }

    /** A jet of fire that shoots up at `t` = 0 for `life` seconds. */
    private static void jet(float s, float f, float t, float life, float high, int k) {
        if (t < 0 || t > life + 0.25f) return;
        float a = (1 - ramp(t, life - 0.1f, life + 0.25f)), up = high * out(t / 0.16f);
        pool(s, f, 0.9f, AMBER, 0.65f * a);
        line(s, 0, f, s, up, f, 0.26f, 0.12f, lit(0xFF8A1E, 0.75f * a), 0xFF5A12);
        line(s, 0, f, s, up * 0.8f, f, 0.12f, 0.04f, lit(0xFFF3C0, 0.9f * a), 0xFFB02E);
        fire(s, 0.05f, f, 0.34f, up, t * 1.7f, k, a);
        fire(s, 0.05f, f, 0.24f, up * 0.75f, t * 1.9f + 0.4f, k + 3, a);
    }

    /** Smoke: soft and dark, it grows and thins. */
    private static void smoke(int n, int k, float t, float life, float s, float u, float f, float wide, float high, int rgb, float a) {
        if (t < 0 || t > life) return;
        float v = t / life;
        for (int i = 0; i < few(n); i++) {
            float g = TAU * h(i, k), r = wide * out(v) * (0.3f + 0.7f * h(i, k + 1));
            p.layer(i % 3);
            glow(s + cos(g) * r, u + high * v * (0.3f + 0.7f * h(i, k + 2)), f + sin(g) * r, wide * (0.22f + 0.35f * v), mix(rgb, WHITE, 0.12f * h(i, k + 3)), a * (1 - v) * (0.6f + 0.4f * h(i, k + 4)));
        }
        p.layer(0);
    }

    /** A jagged bolt between two points: a wide glow, a bright body and a white core. */
    private static void bolt(int k, float s0, float u0, float f0, float s1, float u1, float f1, int parts, float jag, float width, int rgb, float a) {
        if (a <= 0.01f) return;
        float ps = s0, pu = u0, pf = f0;
        for (int i = 1; i <= parts; i++) {
            float v = i / (float) parts, bend = i == parts ? 0 : jag;
            float qs = s0 + (s1 - s0) * v + pm(k * 53 + i, 11) * bend, qu = u0 + (u1 - u0) * v + pm(k * 53 + i, 12) * bend * 0.6f, qf = f0 + (f1 - f0) * v + pm(k * 53 + i, 13) * bend;
            p.layer(1);
            line(ps, pu, pf, qs, qu, qf, width * 4, width * 4, lit(rgb, a * 0.45f), lit(rgb, a * 0.45f));
            p.layer(3);
            line(ps, pu, pf, qs, qu, qf, width, width, lit(mix(rgb, WHITE, 0.75f), a), lit(mix(rgb, WHITE, 0.75f), a));
            ps = qs;
            pu = qu;
            pf = qf;
        }
        p.layer(0);
    }

    /** A crack in the ground that glows, from the middle outwards. */
    private static void cracks(float s, float f, float t, float reach, int n, int bright, int rgb, float a) {
        if (t < 0 || a <= 0.01f) return;
        float grown = out(t / 0.2f);
        for (int i = 0; i < few(n); i++) {
            float g = TAU * (i + 0.6f * h(i, 31)) / few(n), ps = s + cos(g) * 0.15f, pf = f + sin(g) * 0.15f;
            for (int j = 0; j < 4; j++) {
                float part = Math.max(0, Math.min(1, grown * 4 - j)), l = reach * (0.6f + 0.5f * h(i * 7 + j, 32)) / 4 * part, b = g + pm(i * 7 + j, 33) * 0.7f;
                if (part <= 0) break;
                float qs = ps + cos(b) * l, qf = pf + sin(b) * l, w = 0.05f * (1 - j * 0.22f);
                p.layer(1);
                line(ps, 0.03f, pf, qs, 0.03f, qf, w * 3.4f, w * 2.6f, lit(rgb, 0.6f * a), lit(rgb, 0.5f * a));
                p.layer(3);
                line(ps, 0.035f, pf, qs, 0.035f, qf, w, w * 0.7f, lit(bright, a), lit(bright, a * 0.9f));
                quad(ps, 0.03f, pf, qs, 0.03f, qf, qs, 0.4f * (1 - j * 0.2f), qf, ps, 0.4f * (1 - j * 0.2f), pf, lit(rgb, 0.4f * a), lit(rgb, 0.4f * a), rgb & 0xFFFFFF, rgb & 0xFFFFFF);
                ps = qs;
                pf = qf;
            }
        }
        p.layer(0);
    }

    /** A little picture made of pixels that looks at us: a dark rim, the picture, a soft light behind it. */
    private static void icon(int[] runs, float s, float u, float f, float pixel, float tilt, int rgb, float a) {
        if (a <= 0.01f || pixel <= 0.001f) return;
        float c = cos(tilt), n = sin(tilt), px = wx(s, f), py = y + u, pz = wz(s, f), k = pixel * 0.32f;
        float ax = p.rx * c + p.ux * n, ay = p.ry * c + p.uy * n, az = p.rz * c + p.uz * n, bx = p.ux * c - p.rx * n, by = p.uy * c - p.ry * n, bz = p.uz * c - p.rz * n;
        p.layer(1);
        p.glow(px, py, pz, pixel * runs[0] * 0.95f, rgb, 0.4f * a * left);
        p.layer(4);
        int dark = lit(mix(rgb, 0x000000, 0.72f), a);
        p.bitmap(px + ax * k - bx * k, py + ay * k - by * k, pz + az * k - bz * k, ax, ay, az, bx, by, bz, pixel, runs, dark);
        p.bitmap(px - ax * k - bx * k, py - ay * k - by * k, pz - az * k - bz * k, ax, ay, az, bx, by, bz, pixel, runs, dark);
        p.layer(7);
        p.bitmap(px, py, pz, ax, ay, az, bx, by, bz, pixel, runs, lit(rgb, a));
        p.layer(8);
        p.bitmap(px + bx * pixel * 0.16f, py + by * pixel * 0.16f, pz + bz * pixel * 0.16f, ax, ay, az, bx, by, bz, pixel * 0.86f, runs, lit(mix(rgb, WHITE, 0.4f), a * 0.65f));
        p.layer(0);
    }

    /** A face that laughs: a yellow round, over it its eyes and the open mouth. */
    private static void grin(float s, float u, float f, float pixel, float tilt, int rgb, float a) {
        if (a <= 0.01f || pixel <= 0.001f) return;
        icon(FACE, s, u, f, pixel, tilt, rgb, a);
        float c = cos(tilt), n = sin(tilt);
        p.layer(10);
        p.bitmap(wx(s, f), y + u, wz(s, f), p.rx * c + p.ux * n, p.ry * c + p.uy * n, p.rz * c + p.uz * n, p.ux * c - p.rx * n, p.uy * c - p.ry * n, p.uz * c - p.rz * n, pixel, GRIN, lit(0x5A2A08, a));
        p.layer(0);
    }

    /** Notes that leave a place one after another and dance upwards, each its own colour. */
    private static void notes(float t, float from, float to, float rate, float s, float u, float f, float wide, float high) {
        int last = floor((Math.min(t, to) - from) * rate);
        for (int i = Math.max(0, last - 5); i <= last; i++) {
            float age = t - from - i / rate, life = 1.25f;
            if (age < 0 || age >= life) continue;
            float v = age / life, side = i % 2 == 0 ? 1 : -1;
            icon(i % 3 == 1 ? SOLO : NOTE, s + side * wide * (0.3f + 0.7f * h(i, 71)) * out(v) + 0.07f * sin(age * 9 + i), u + high * v, f + 0.25f * pm(i, 72) * v, 0.034f * pop(age / 0.2f), 0.25f * sin(age * 6 + i), hue(i * 0.137f), 1 - ramp(v, 0.65f, 1));
        }
    }

    /** Rays of light that turn behind the player: a sun. */
    private static void rays(float u, float f, float turn, int n, float r0, float r1, int rgb, float a) {
        if (a <= 0.01f) return;
        for (int i = 0; i < n; i++) {
            float g = turn + TAU * i / n, w = TAU / n * 0.27f, far = r1 * (i % 2 == 0 ? 1 : 0.74f);
            quad(cos(g - w * 0.5f) * r0, u + sin(g - w * 0.5f) * r0, f, cos(g + w * 0.5f) * r0, u + sin(g + w * 0.5f) * r0, f, cos(g + w) * far, u + sin(g + w) * far, f, cos(g - w) * far, u + sin(g - w) * far, f,
                    lit(rgb, a), lit(rgb, a), rgb & 0xFFFFFF, rgb & 0xFFFFFF);
        }
        glow(0, u, f - 0.02f, r0 * 2.4f, rgb, a * 0.9f);
    }

    /** A cone of light from a lamp in the air to a spot on the ground. */
    private static void lamp(float s0, float u0, float f0, float s1, float f1, float r, int rgb, float a) {
        if (a <= 0.01f) return;
        int n = Math.max(8, few(14)), top = lit(rgb, a * 0.8f), low = lit(rgb, a * 0.16f);
        float c0 = 1, n0 = 0;
        for (int i = 1; i <= n; i++) {
            float c1 = cos(TAU * i / n), n1 = sin(TAU * i / n);
            quad(s0 + c0 * 0.06f, u0, f0 + n0 * 0.06f, s0 + c1 * 0.06f, u0, f0 + n1 * 0.06f, s1 + c1 * r, 0.03f, f1 + n1 * r, s1 + c0 * r, 0.03f, f1 + n0 * r, top, top, low, low);
            c0 = c1;
            n0 = n1;
        }
        pool(s1, f1, r * 1.15f, rgb, a * 1.3f);
        hot(s0, u0, f0, 0.2f, rgb, a * 1.6f);
    }

    /** A ribbon behind a point of the body: where it was in the last `back` seconds. */
    private static void trail(int bone, float px, float py, float pz, float t, float back, int n, float wide, int c0, int c1, float a) {
        if (a <= 0.01f) return;
        int m = few(n);
        at(bone, t, px, py, pz);
        float s0 = hs, u0 = hu, f0 = hf;
        for (int i = 1; i <= m; i++) {
            float v = i / (float) m;
            at(bone, t - back * v, px, py, pz);
            float w0 = 1 - (i - 1) / (float) m, w1 = 1 - v;
            int a0 = mix(c0, c1, 1 - w0), a1 = mix(c0, c1, v);
            p.layer(1);
            line(s0, u0, f0, hs, hu, hf, wide * w0, wide * w1, lit(a0, a * w0 * 0.7f), lit(a1, a * w1 * 0.7f));
            p.layer(2);
            line(s0, u0, f0, hs, hu, hf, wide * 0.35f * w0, wide * 0.35f * w1, lit(mix(a0, WHITE, 0.65f), a * w0), lit(mix(a1, WHITE, 0.65f), a * w1));
            s0 = hs;
            u0 = hu;
            f0 = hf;
        }
        p.layer(0);
    }

    /** What a whole limb swept over in the last moment: a blade of light from py0 to py1 of the part. */
    private static void sweep(int bone, float px, float py0, float py1, float pz, float t, float back, int n, int rgb, int far, float a) {
        if (a <= 0.01f) return;
        int m = few(n);
        at(bone, t, px, py0, pz);
        float s0 = hs, u0 = hu, f0 = hf;
        at(bone, t, px, py1, pz);
        float s1 = hs, u1 = hu, f1 = hf;
        for (int i = 1; i <= m; i++) {
            float w0 = 1 - (i - 1) / (float) m, w1 = 1 - i / (float) m, was = t - back * i / m;
            at(bone, was, px, py0, pz);
            float s2 = hs, u2 = hu, f2 = hf;
            at(bone, was, px, py1, pz);
            quad(s0, u0, f0, s1, u1, f1, hs, hu, hf, s2, u2, f2, lit(rgb, 0.05f * a * w0), lit(far, a * w0 * w0), lit(far, a * w1 * w1), lit(rgb, 0.05f * a * w1));
            s0 = s2;
            u0 = u2;
            f0 = f2;
            s1 = hs;
            u1 = hu;
            f1 = hf;
        }
    }

    /** A floor of tiles that change with the beat. */
    private static void tiles(float s, float f, int half, float size, float b, float a) {
        int now = floor(b);
        float hit = beat(b);
        for (int i = -half; i <= half; i++) {
            for (int j = -half; j <= half; j++) {
                float far = sqrt(i * i + j * j) / (half + 0.4f);
                if (far > 1.05f) continue;
                int key = (i + 9) * 31 + (j + 9) * 7 + now * 13;
                boolean on = h(key, 81) > 0.45f;
                int c = DISCO[floor(h(key, 82) * 5.99f)];
                float al = a * (1 - 0.65f * far) * (on ? 0.4f + 0.5f * hit : 0.14f), w = size * 0.46f, ps = s + i * size, pf = f + j * size;
                quad(ps - w, 0.02f, pf - w, ps + w, 0.02f, pf - w, ps + w, 0.02f, pf + w, ps - w, 0.02f, pf + w, lit(c, al), lit(c, al), lit(mix(c, WHITE, 0.3f), al), lit(c, al));
                if (on && hit > 0.25f && far > 0.35f) quad(ps - w, 0.02f, pf, ps + w, 0.02f, pf, ps + w, 0.5f * hit, pf, ps - w, 0.5f * hit, pf, lit(c, al * 0.55f), lit(c, al * 0.55f), c, c);
            }
        }
    }

    /** Bars of an equaliser that stand on a part of a circle (angles from the player's left, against the clock seen from above) and jump with the beat. */
    private static void bars(float s, float f, float r, float from, float to, int n, float high, float b, float first, float a) {
        for (int i = 0; i < n; i++) {
            float g = from + (to - from) * (i + 0.5f) / n, ps = s + cos(g) * r, pf = f + sin(g) * r, w = Math.abs(to - from) * r / n * 0.36f, ws = -sin(g) * w, wf = cos(g) * w;
            int now = floor(b * 2);
            float was = h(i + now * 41, 91), next = h(i + now * 41 + 41, 91), tall = high * (0.18f + 0.82f * (was + (next - was) * fract(b * 2)) * (0.45f + 0.55f * beat(b)));
            int c = hue(first + 0.55f * i / n);
            quad(ps - ws, 0.02f, pf - wf, ps + ws, 0.02f, pf + wf, ps + ws, tall, pf + wf, ps - ws, tall, pf - wf, lit(c, 0.25f * a), lit(c, 0.25f * a), lit(mix(c, WHITE, 0.25f), 0.85f * a), lit(mix(c, WHITE, 0.25f), 0.85f * a));
            quad(ps - ws, tall + 0.03f, pf - wf, ps + ws, tall + 0.03f, pf + wf, ps + ws, tall + 0.07f, pf + wf, ps - ws, tall + 0.07f, pf - wf, lit(WHITE, 0.9f * a), lit(WHITE, 0.9f * a), lit(c, 0.9f * a), lit(c, 0.9f * a));
        }
    }

    /** A little solid box that turns: only its sides that look at us, lit from above. */
    private static void cube(float s, float u, float f, float half, float yaw, float pitch, int rgb, float a) {
        if (a <= 0.01f || half <= 0.003f) return;
        float px = wx(s, f), py = y + u, pz = wz(s, f), cy = cos(yaw), sy = sin(yaw), cx = cos(pitch), sx = sin(pitch);
        side(px, py, pz, cy, 0, -sy, sy * sx, cx, cy * sx, sy * cx, -sx, cy * cx, half, rgb, a);
        side(px, py, pz, sy * sx, cx, cy * sx, sy * cx, -sx, cy * cx, cy, 0, -sy, half, rgb, a);
        side(px, py, pz, sy * cx, -sx, cy * cx, cy, 0, -sy, sy * sx, cx, cy * sx, half, rgb, a);
    }

    private static void side(float px, float py, float pz, float ax, float ay, float az, float bx, float by, float bz, float cx, float cy, float cz, float half, int rgb, float a) {
        float d = ax * px + ay * py + az * pz, dir = d > 0 ? -1 : 1, light = 0.72f + 0.3f * ay * dir;
        p.rect(px + ax * half * dir, py + ay * half * dir, pz + az * half * dir, bx, by, bz, cx, cy, cz, half, half, lit(light > 1 ? rgb : mix(0x000000, rgb, light), a));
    }

    /** A straight piece of wood: flat towards us, its lower side in the shade. */
    private static void plank(float s0, float u0, float f0, float s1, float u1, float f1, float w, int rgb, float a) {
        for (int k = 0; k < 2; k++) {
            float dy = k == 0 ? w * 0.35f : -w * 0.35f, dx = s1 - s0, dz = f1 - f0, l = Math.max(0.01f, sqrt(dx * dx + dz * dz)), ns = -dz / l * w * 0.5f, nf = dx / l * w * 0.5f;
            int c = lit(k == 0 ? rgb : mix(rgb, 0x000000, 0.45f), a);
            // its top and the side below it
            if (k == 0) quad(s0 - ns, u0 + dy, f0 - nf, s1 - ns, u1 + dy, f1 - nf, s1 + ns, u1 + dy, f1 + nf, s0 + ns, u0 + dy, f0 + nf, c, c, c, c);
            else for (int side = -1; side <= 1; side += 2) quad(s0 + ns * side, u0 + w * 0.35f, f0 + nf * side, s1 + ns * side, u1 + w * 0.35f, f1 + nf * side, s1 + ns * side, u1 + dy, f1 + nf * side, s0 + ns * side, u0 + dy, f0 + nf * side, c, c, c, c);
        }
    }

    /** A coin that turns. */
    private static void coin(float s, float u, float f, float r, float turn, float a) {
        float c = Math.max(0.14f, Math.abs(cos(turn)));
        float px = wx(s, f), py = y + u, pz = wz(s, f);
        for (int k = 0; k < 2; k++) {
            float q = k == 0 ? r : r * 0.66f, w = q * c;
            int e = lit(k == 0 ? 0xC98A14 : mix(0xFFD34A, WHITE, 0.55f * (1 - c)), a);
            p.layer(k * 2);
            p.quad(px - p.rx * w - p.ux * q * 0.45f, py - p.ry * w - p.uy * q * 0.45f, pz - p.rz * w - p.uz * q * 0.45f, px - p.rx * w * 0.5f - p.ux * q, py - p.ry * w * 0.5f - p.uy * q, pz - p.rz * w * 0.5f - p.uz * q,
                    px + p.rx * w * 0.5f - p.ux * q, py + p.ry * w * 0.5f - p.uy * q, pz + p.rz * w * 0.5f - p.uz * q, px + p.rx * w - p.ux * q * 0.45f, py + p.ry * w - p.uy * q * 0.45f, pz + p.rz * w - p.uz * q * 0.45f, e, e, e, e);
            p.quad(px - p.rx * w - p.ux * q * 0.45f, py - p.ry * w - p.uy * q * 0.45f, pz - p.rz * w - p.uz * q * 0.45f, px + p.rx * w - p.ux * q * 0.45f, py + p.ry * w - p.uy * q * 0.45f, pz + p.rz * w - p.uz * q * 0.45f,
                    px + p.rx * w + p.ux * q * 0.45f, py + p.ry * w + p.uy * q * 0.45f, pz + p.rz * w + p.uz * q * 0.45f, px - p.rx * w + p.ux * q * 0.45f, py - p.ry * w + p.uy * q * 0.45f, pz - p.rz * w + p.uz * q * 0.45f, e, e, e, e);
            p.quad(px - p.rx * w + p.ux * q * 0.45f, py - p.ry * w + p.uy * q * 0.45f, pz - p.rz * w + p.uz * q * 0.45f, px + p.rx * w + p.ux * q * 0.45f, py + p.ry * w + p.uy * q * 0.45f, pz + p.rz * w + p.uz * q * 0.45f,
                    px + p.rx * w * 0.5f + p.ux * q, py + p.ry * w * 0.5f + p.uy * q, pz + p.rz * w * 0.5f + p.uz * q, px - p.rx * w * 0.5f + p.ux * q, py - p.ry * w * 0.5f + p.uy * q, pz - p.rz * w * 0.5f + p.uz * q, e, e, e, e);
        }
        p.layer(0);
        if (c > 0.93f) twinkle(s, u, f, r * 1.9f, 0.5f, 0xFFF6C8, a);
    }

    /** The star of a hit as in a comic: spikes round the place, white inside. */
    private static void bam(float t, float life, float s, float u, float f, float big, int rgb) {
        if (t < 0 || t >= life) return;
        float v = t / life, r = big * pop(Math.min(1, v * 3)), a = 1 - ramp(v, 0.55f, 1), px = wx(s, f), py = y + u, pz = wz(s, f);
        for (int k = 0; k < 2; k++) {
            float q = k == 0 ? r : r * 0.62f;
            int core = lit(k == 0 ? rgb : 0xFFF4B8, a), tip = lit(k == 0 ? mix(rgb, RED, 0.45f) : WHITE, a);
            p.layer(5 + k * 2);
            for (int i = 0; i < 9; i++) {
                float g = TAU * i / 9 + 0.3f, w = TAU / 18, far = q * (i % 2 == 0 ? 1 : 0.78f), nr = q * 0.46f;
                float c0 = cos(g - w) * nr, n0 = sin(g - w) * nr, c1 = cos(g) * far, n1 = sin(g) * far, c2 = cos(g + w) * nr, n2 = sin(g + w) * nr;
                p.quad(px, py, pz, px + p.rx * c0 + p.ux * n0, py + p.ry * c0 + p.uy * n0, pz + p.rz * c0 + p.uz * n0, px + p.rx * c1 + p.ux * n1, py + p.ry * c1 + p.uy * n1, pz + p.rz * c1 + p.uz * n1,
                        px + p.rx * c2 + p.ux * n2, py + p.ry * c2 + p.uy * n2, pz + p.rz * c2 + p.uz * n2, core, core, tip, core);
            }
        }
        p.layer(3);
        glow(s, u, f, big * 1.7f, rgb, 0.6f * a);
        p.layer(0);
    }

    // ───────────── the shows ─────────────

    private static void nod(float t, float len) {
        // a big tick jumps up beside the head, a green wave runs out with every nod
        float a = fade(t, len, 0.15f, 0.3f);
        pool(0, 0, 1.5f, GREEN, 0.4f * a);
        for (int i = 0; i < 3; i++) shock(0, 0, t - 0.34f - i * 0.4f, 1.5f, GREEN, 0.75f);
        float v = t - 0.3f, up = pop(v / 0.3f);
        rays(2.35f, -0.35f, t * 0.6f, 10, 0.3f, 0.95f * up, GREEN, 0.4f * a * up);
        icon(CHECK, 0, 2.4f + 0.04f * sin(t * 7), 0, 0.062f * up, 0.08f * sin(t * 9), GREEN, a);
        sparks(18, 101, v, 0, 2.4f, 0, 1.8f, 1.7f, 0.6f, WHITE, GREEN);
        for (int i = 0; i < few(12); i++) {
            float g = i * 2.4f, q = fract(t * 0.7f + h(i, 103));
            twinkle(cos(g) * (0.6f + 0.5f * h(i, 104)), 0.1f + 2 * q, sin(g) * (0.6f + 0.5f * h(i, 104)), 0.07f, g, mix(GREEN, WHITE, 0.5f), a * sin(q * 3.14f));
        }
    }

    private static void headshake(float t, float len) {
        // a red cross, arcs that swing from side to side with the head, sparks
        float a = fade(t, len, 0.15f, 0.3f), swing = sin(t * TAU * 1.6f);
        pool(0, 0, 1.5f, RED, 0.45f * a);
        float up = pop((t - 0.25f) / 0.3f);
        icon(CROSS, 0.12f * swing, 2.42f, 0, 0.064f * up, -0.16f * swing, RED, a);
        sparks(18, 111, t - 0.25f, 0, 2.4f, 0, 1.9f, 1.6f, 0.6f, 0xFFE0C0, RED);
        for (int i = 0; i < 5; i++) {
            float when = 0.3f + i * 0.27f, side = i % 2 == 0 ? 1 : -1;
            blast(t - when, 0.5f, side * 0.3f, 1.55f, 0.1f, side * TAU / 4, 0, 0.8f, 0.16f, 0.5f, i % 2 == 0 ? RED : AMBER, 0.9f);
        }
        for (int i = 0; i < 3; i++) shock(0, 0, t - 0.35f - i * 0.42f, 1.4f, RED, 0.6f);
    }

    private static void shrug(float t, float len) {
        // questions pop up over the head and go round it
        float a = fade(t, len, 0.2f, 0.35f);
        pool(0, 0, 1.4f, VIOLET, 0.4f * a);
        for (int i = 0; i < 5; i++) {
            float up = pop((t - 0.25f - i * 0.1f) / 0.3f), g = t * 1.7f + TAU * i / 5;
            icon(ASK, cos(g) * 0.85f, 2.35f + 0.2f * sin(t * 3 + i * 1.7f), sin(g) * 0.55f, 0.04f * up, 0.25f * sin(t * 5 + i), DISCO[i], a);
        }
        for (int i = 0; i < 2; i++) ring(0, 0.05f + 0.9f * fract(t * 0.55f + i * 0.5f), 0, 0.75f, 0.09f, i == 0 ? VIOLET : CYAN, 0.6f * a * (1 - fract(t * 0.55f + i * 0.5f)), 26);
        smoke(9, 121, t - 0.3f, 0.8f, 0, 1.2f, -0.1f, 0.9f, 0.6f, VIOLET, 0.35f);
    }

    private static void wave(float t, float len) {
        // a rainbow grows over the player, the waving hand draws one of its own, hearts fly off it
        float a = fade(t, len, 0.25f, 0.4f), grown = ramp(t, 0.15f, 1.0f) * TAU / 2;
        for (int c = 0; c < 6; c++) {
            float r = 1.62f - c * 0.085f;
            int rgb = hue(c / 6.5f), n = few(16);
            for (int i = 0; i < n; i++) {
                float g0 = grown * i / n, g1 = grown * (i + 1) / n;
                quad(cos(g0) * r, 0.55f + sin(g0) * r, -0.75f, cos(g0) * (r - 0.085f), 0.55f + sin(g0) * (r - 0.085f), -0.75f, cos(g1) * (r - 0.085f), 0.55f + sin(g1) * (r - 0.085f), -0.75f, cos(g1) * r, 0.55f + sin(g1) * r, -0.75f,
                        lit(rgb, 0.62f * a), lit(rgb, 0.62f * a), lit(rgb, 0.62f * a), lit(rgb, 0.62f * a));
            }
        }
        hot(cos(grown) * 1.4f, 0.55f + sin(grown) * 1.4f, -0.7f, 0.28f, 0xFFF0B0, a * (1 - ramp(t, 1.0f, 1.3f)));
        for (int side = -1; side <= 1; side += 2) for (int i = 0; i < 7; i++) glow(side * 1.4f + 0.26f * pm(i, 131), 0.48f + 0.16f * h(i, 132), -0.68f, 0.24f + 0.1f * h(i, 133), 0xF4F8FF, 0.6f * a);
        for (int c = 0; c < 4; c++) trail(RIGHT, -1, 8 + c * 1.8f, 0, t, 0.42f, 10, 0.06f, hue(c * 0.2f), hue(c * 0.2f + 0.15f), a);
        for (int i = 0; i < 6; i++) {
            float age = t - 0.6f - i * 0.26f;
            if (age < 0 || age > 1.1f) continue;
            at(RIGHT, 0.6f + i * 0.26f, -1, 11, 0);
            icon(HEART, hs + 0.3f * pm(i, 133) * age, hu + 0.75f * age, hf, 0.027f * pop(age / 0.2f), 0.3f * sin(age * 6 + i), i % 2 == 0 ? PINK : 0xFF5A6E, 1 - ramp(age, 0.7f, 1.1f));
        }
        pool(0, 0, 1.6f, GOLD, 0.35f * a);
    }

    private static void dance(float t, float len) {
        // a disco: tiles under the feet, lamps that go round, spots of the mirror ball over the floor, notes
        float a = fade(t, len, 0.3f, 0.45f), b = t * Emotes.DANCE_BEAT;
        tiles(0, 0, 3, 0.52f, b, a);
        for (int i = 0; i < 4; i++) {
            float g = t * (i % 2 == 0 ? 1.1f : -0.9f) + i * TAU / 4;
            lamp(cos(i * TAU / 4 + 0.6f) * 1.5f, 3.3f, sin(i * TAU / 4 + 0.6f) * 1.2f - 0.3f, cos(g) * 0.9f, sin(g) * 0.9f, 0.5f, DISCO[(floor(b * 0.5f) + i) % 6], 0.32f * a);
        }
        for (int i = 0; i < few(26); i++) {
            float g = t * 0.8f + i * 2.399f, r = 0.5f + 1.7f * sqrt(h(i, 141));
            glow(cos(g) * r, 0.05f, sin(g) * r, 0.09f, i % 3 == 0 ? WHITE : DISCO[i % 6], 0.7f * a);
        }
        // light off the ball's mirrors
        for (int i = 0; i < few(9); i++) {
            float g = t * 0.9f + TAU * i / 9, tilt = -0.25f - 0.5f * h(i, 142);
            line(0, 2.72f, 0, cos(g) * 1.8f, 2.72f + tilt * 1.8f, sin(g) * 1.8f, 0.02f, 0.09f, lit(WHITE, 0.4f * a), DISCO[i % 6]);
        }
        glow(0, 2.72f, 0, 0.55f + 0.2f * beat(b), 0xDDEBFF, 0.55f * a);
        notes(t, 0.3f, len - 0.9f, 2.14f, 0, 1.6f, 0, 1.1f, 1.3f);
        shock(0, 0, fract(b * 0.5f) / Emotes.DANCE_BEAT * 2, 1.9f, DISCO[floor(b * 0.5f) % 6], 0.55f * a);
    }

    private static void clap(float t, float len) {
        // every clap sends a wave ahead, brighter and bigger each time – and at the last one confetti flies
        float a = fade(t, len, 0.2f, 0.35f);
        for (int i = 0; i < Emotes.CLAP_COUNT; i++) {
            float when = Emotes.CLAP_FIRST + i / Emotes.CLAP_RATE, age = t - when, k = 0.5f + 0.5f * i / 6;
            blast(age, 0.55f, 0, 1.2f, 0.55f, 0, 0, 0.9f, 0.08f, 0.35f + 0.5f * k, i % 2 == 0 ? GOLD : AMBER, 1);
            blast(age, 0.45f, 0, 1.2f, 0.5f, 0, 0, 0.1f, 0.1f, 0.7f * k + 0.2f, WHITE, 0.55f);
            if (age >= 0 && age < 0.2f) hot(0, 1.2f, 0.55f, 0.4f + 0.3f * k, GOLD, 1 - age / 0.2f);
            sparks(9, 151 + i * 5, age, 0, 1.2f, 0.55f, 1.6f + k, 1.8f, 0.5f, 0xFFF3C0, AMBER);
            // hands of others that clap along on both sides
            if (age >= 0 && age < 0.9f) for (int side = -1; side <= 1; side += 2) icon(PALM, side * (0.8f + 0.15f * (i % 3)), 0.9f + 1.4f * age + 0.2f * (i % 2), -0.35f, 0.032f * pop(age / 0.15f), side * 0.2f, i % 2 == 0 ? GOLD : 0xFFE9B0, 1 - ramp(age, 0.5f, 0.9f));
        }
        float end = Emotes.CLAP_FIRST + (Emotes.CLAP_COUNT - 1) / Emotes.CLAP_RATE;
        confetti(44, 191, t - end + 0.02f, 0, 1.3f, 0.4f, 1.3f, 1.7f, len - end);
        pool(0, 0, 1.4f, GOLD, 0.35f * a);
    }

    private static void cheer(float t, float len) {
        // rockets go up on both sides at every jump, paper rains, a sun turns behind
        float a = fade(t, len, 0.25f, 0.4f);
        rays(1.3f, -0.8f, t * 0.5f, 16, 0.35f, 2.1f, GOLD, 0.42f * a);
        for (int i = 0; i < 2; i++) {
            float when = Emotes.CHEER_TOPS[i], side = i == 0 ? 1 : -1;
            climb(t - when + 0.42f, 0.42f, 1.2f * side, -0.6f, 1.25f * side, 2.7f, -0.6f, GOLD);
            climb(t - when + 0.2f, 0.42f, -1.1f * side, -0.7f, -1.2f * side, 2.4f, -0.7f, PINK);
            rocket(3 + i, t - when, 1.25f * side, 2.7f, -0.6f, 0.95f, i == 0 ? 0xFF6A5A : CYAN, GOLD);
            rocket(5 + i, t - when - 0.22f, -1.2f * side, 2.4f, -0.7f, 0.85f, i == 0 ? 0x7AA8FF : 0x9CFF7A, WHITE);
            shock(0, 0, t - when - 0.24f, 1.7f, GOLD, 0.7f);
        }
        rocket(9, t - 1.75f, 0, 3.0f, -0.7f, 1.1f, VIOLET, 0xFFE27A);
        confetti(46, 201, t - 0.35f, 0, 1.5f, 0, 1.5f, 1.9f, len - 0.35f);
        for (int hand = RIGHT; hand <= LEFT; hand++) trail(hand, hand == RIGHT ? -1 : 1, 11, 0, t, 0.3f, 8, 0.1f, GOLD, AMBER, 0.85f * a);
    }

    private static void bow(float t, float len) {
        // a stage: a red carpet rolls out, a lamp finds the player, roses and stars are thrown
        float a = fade(t, len, 0.25f, 0.4f), roll = 2.6f * ramp(t, 0.05f, 0.6f);
        quad(-0.5f, 0.015f, 0.9f - roll, 0.5f, 0.015f, 0.9f - roll, 0.5f, 0.015f, 0.9f, -0.5f, 0.015f, 0.9f, lit(0x7A0A16, 0.9f * a), lit(0x7A0A16, 0.9f * a), lit(0xC41C2C, 0.95f * a), lit(0xC41C2C, 0.95f * a));
        for (int side = -1; side <= 1; side += 2) neon(side * 0.5f, 0.03f, 0.9f - roll, side * 0.5f, 0.03f, 0.9f, 0.016f, GOLD, 0.8f * a);
        lamp(-1.3f, 3.6f, -0.2f, 0, 0, 0.95f, 0xFFF0C0, 0.4f * a);
        lamp(1.3f, 3.6f, -0.2f, 0, 0, 0.95f, 0xFFD88A, 0.34f * a);
        for (int i = 0; i < few(12); i++) {
            float when = 0.7f + 0.1f * i, age = t - when, life = 0.6f;
            if (age < 0) continue;
            float v = Math.min(1, age / life), g = -0.5f + 4.1f * h(i, 211), r = 0.55f + 0.7f * h(i, 212), far = 2.1f;
            float ps = cos(g) * (far + (r - far) * v), pf = sin(g) * (far + (r - far) * v) * 0.8f + 0.2f, pu = 0.08f + 1.3f * v * (1 - v) * 2.4f + (1 - v) * 1.1f;
            icon(ROSE, ps, pu, pf, 0.03f, age * 6 * (1 - v) + i, i % 3 == 0 ? 0xFF8FB0 : 0xFF3048, a);
            line(ps, pu - 0.05f, pf, ps + 0.05f, Math.max(0.02f, pu - 0.24f), pf, 0.014f, 0.008f, lit(0x3FA84A, a), lit(0x2A7A34, a));
        }
        for (int i = 0; i < few(16); i++) {
            float q = fract(t * 0.45f + h(i, 214));
            twinkle(1.4f * pm(i, 215), 3.1f - 2.9f * q, 0.8f * pm(i, 216), 0.08f, i, 0xFFE9A8, 0.9f * a * sin(q * 3.14f));
        }
    }

    private static void facepalm(float t, float len) {
        // his own little storm: a cloud over the head, rain, a flash when the palm lands
        float a = fade(t, len, 0.35f, 0.45f), flash = Math.max(beat((t - 0.75f) * 1.4f) * (t < 1.4f ? 1 : 0), t > 1.9f ? beat((t - 1.9f) * 1.6f) * (t < 2.5f ? 1 : 0) : 0);
        for (int i = 0; i < few(18); i++) {
            float g = i * 2.4f + t * 0.3f, r = 0.72f * sqrt((i + 0.5f) / 18);
            p.layer(i % 3);
            glow(cos(g) * r * 1.35f, 2.75f + 0.16f * h(i, 221) - 0.1f * r, sin(g) * r, 0.34f + 0.16f * h(i, 222), mix(i % 3 == 0 ? 0x7A86A8 : 0x39415C, 0xDCE8FF, 0.8f * flash), 0.85f * a);
        }
        p.layer(0);
        for (int i = 0; i < few(34); i++) {
            float q = fract(t * 1.7f + h(i, 223)), g = i * 2.4f, r = 0.85f * sqrt(h(i, 224)), ps = cos(g) * r * 1.2f, pf = sin(g) * r, top = 2.6f - 2.55f * q;
            line(ps, top, pf, ps + 0.02f, Math.max(0.02f, top - 0.2f), pf, 0.012f, 0.012f, lit(0xBFD8FF, 0.75f * a), lit(0x7FA8F0, 0.2f * a));
            if (q > 0.93f) ring(ps, 0.03f, pf, 0.03f + (q - 0.93f) * 2.2f, 0.02f, 0xBFD8FF, a * (1 - q) * 12, 10);
        }
        if (flash > 0.15f) {
            int way = floor(t * 24);
            bolt(way, 0.5f, 2.65f, -0.2f, 0.9f + 0.2f * pm(way, 225), 0.03f, -0.35f, 7, 0.16f, 0.026f, 0x7FB2FF, flash);
            bolt(way + 40, -0.45f, 2.65f, -0.1f, -0.85f + 0.2f * pm(way, 226), 0.03f, 0.2f, 7, 0.16f, 0.02f, 0x7FB2FF, flash * 0.8f);
        }
        p.band(x, y + 0.015f, z, 0, 0.95f * a, lit(0x4C76C8, 0.55f * a), lit(0x2A4A90, 0.1f * a), Math.max(8, few(20)), 0, TAU);
        ring(0, 0.03f, 0, 0.95f * a, 0.05f, 0xA8C8FF, 0.6f * a, 26);
    }

    private static void point(float t, float len) {
        // light gathers in the finger, a beam shoots out, a target opens where it hits
        float a = fade(t, len, 0.2f, 0.35f), load = ramp(t, 0.35f, Emotes.POINT_AT) * (1 - ramp(t, Emotes.POINT_AT, Emotes.POINT_AT + 0.1f)), on = ramp(t, Emotes.POINT_AT - 0.04f, Emotes.POINT_AT + 0.06f) * (1 - ramp(t, len - 0.5f, len - 0.2f));
        at(RIGHT, t, -1, 10, 0);
        float s0 = hs, u0 = hu, f0 = hf;
        at(RIGHT, t, -1, 0, 0);
        float ds = s0 - hs, du = u0 - hu, df = f0 - hf, l = Math.max(0.1f, sqrt(ds * ds + du * du + df * df));
        ds /= l;
        du /= l;
        df /= l;
        for (int i = 0; i < few(16); i++) {
            float q = fract(t * 1.6f + h(i, 231)), g = i * 2.4f, r = 0.75f * (1 - q);
            line(s0 + cos(g) * r, u0 + sin(g) * r, f0 + 0.3f * pm(i, 232) * (1 - q), s0 + cos(g) * r * 0.75f, u0 + sin(g) * r * 0.75f, f0, 0.004f, 0.022f, GOLD, lit(0xFFE9A0, load * q));
        }
        hot(s0, u0, f0, 0.12f + 0.3f * load + 0.12f * on, GOLD, Math.max(load, on));
        float far = 2.4f * on, es = s0 + ds * far, eu = u0 + du * far, ef = f0 + df * far;
        neon(s0, u0, f0, es, eu, ef, 0.03f + 0.008f * sin(t * 40), GOLD, on);
        float yaw = (float) Math.atan2(ds, df), pitch = (float) Math.asin(Math.max(-1, Math.min(1, du)));
        for (int i = 0; i < 3; i++) hoop(es, eu, ef, yaw, pitch, (0.16f + 0.17f * i) * pop(on), 0.03f, i == 1 ? WHITE : AMBER, on, 24);
        for (int i = 0; i < 4; i++) {
            float g = t * 2.2f + i * TAU / 4;
            twinkle(es + cos(g) * 0.5f * cos(yaw), eu + sin(g) * 0.5f, ef - cos(g) * 0.5f * sin(yaw), 0.16f, g, 0xFFE9A0, on);
        }
        for (int i = 0; i < 4; i++) {
            float q = fract(t * 1.8f + i * 0.25f);
            hoop(s0 + ds * far * q, u0 + du * far * q, f0 + df * far * q, yaw, pitch, 0.09f + 0.05f * q, 0.02f, 0xFFE9A0, on * (1 - q), 14);
        }
        sparks(24, 235, t - Emotes.POINT_AT, es, eu, ef, 2.4f, 2.2f, 0.7f, 0xFFF3C0, AMBER);
        icon(BANG, 0, 2.45f, 0, 0.055f * pop((t - Emotes.POINT_AT) / 0.25f), 0, GOLD, on);
        shock(0, 0, t - Emotes.POINT_AT, 1.8f, GOLD, 0.8f);
        pool(0, 0, 1.3f, AMBER, 0.35f * a);
    }

    private static void dab(float t, float len) {
        // the arms cut the air: a slash of light through both hands, a star, a wave out of the ground
        float hit = 0.42f, age = t - hit, a = fade(t, len, 0.15f, 0.3f), hold = age < 0 ? 0 : 1 - ramp(t, len - 0.45f, len - 0.15f);
        rays(1.35f, -0.7f, 0.4f + t * 0.35f, 14, 0.3f, 2.2f * out(Math.max(0, age) / 0.3f), CYAN, 0.45f * hold);
        for (int hand = RIGHT; hand <= LEFT; hand++) {
            sweep(hand, 0, 2, 12, 0, t, 0.22f, 8, WHITE, hand == RIGHT ? CYAN : VIOLET, 0.95f * (1 - ramp(t, 0.6f, 0.9f)));
            trail(hand, hand == RIGHT ? -1 : 1, 11, 0, t, 0.3f, 8, 0.09f, hand == RIGHT ? CYAN : VIOLET, BLUE, a);
        }
        at(LEFT, t, 1, 12, 0);
        float s0 = hs, u0 = hu, f0 = hf;
        at(RIGHT, t, -1, 12, 0);
        float k = 1 + 0.9f * out(Math.max(0, age) / 0.25f), ms = (s0 + hs) / 2, mu = (u0 + hu) / 2, mf = (f0 + hf) / 2;
        neon(ms + (s0 - ms) * k, mu + (u0 - mu) * k, mf + (f0 - mf) * k, ms + (hs - ms) * k, mu + (hu - mu) * k, mf + (hf - mf) * k, 0.045f, CYAN, hold * (1 - ramp(age, 0.35f, 0.8f)));
        icon(STAR, s0, u0 + 0.12f, f0, 0.034f * pop(age / 0.25f), t * 2, GOLD, hold);
        shock(0, 0, age, 2.2f, CYAN, 1);
        sparks(30, 241, age, 0, 1.4f, 0, 2.6f, 2.4f, 0.7f, WHITE, CYAN);
        if (age > 0 && age < 0.2f) hot(ms, mu, mf, 1.1f, CYAN, 0.8f * (1 - age / 0.2f));
    }

    private static void floss(float t, float len) {
        // neon: both sticks draw in the air, a grid pulses under the feet, bars jump behind
        float a = fade(t, len, 0.25f, 0.4f), b = t * 2.5f;
        for (int i = -4; i <= 4; i++) {
            float v = i * 0.42f, w = 0.012f + 0.02f * beat(b), l = sqrt(Math.max(0, 1.9f * 1.9f - v * v));
            int c = i % 2 == 0 ? CYAN : PINK;
            line(v, 0.02f, -l, v, 0.02f, l, w, w, lit(c, 0.5f * a), lit(c, 0.5f * a));
            line(-l, 0.02f, v, l, 0.02f, v, w, w, lit(c, 0.5f * a), lit(c, 0.5f * a));
        }
        bars(0, 0.2f, 1.55f, TAU / 2 + 0.35f, TAU - 0.35f, 18, 1.7f, b, 0.5f, 0.85f * a);
        trail(LEFT, 1, 12, 0, t, 0.5f, 14, 0.13f, CYAN, BLUE, a);
        trail(RIGHT, -1, 12, 0, t, 0.5f, 14, 0.13f, PINK, VIOLET, a);
        ring(0, 0.04f, 0, 0.6f + 1.3f * fract(b), 0.12f, floor(b) % 2 == 0 ? CYAN : PINK, 0.7f * a * (1 - fract(b)), 28);
        notes(t, 0.4f, len - 1, 2.5f, 0, 1.9f, -0.2f, 1.2f, 0.9f);
        for (int i = 0; i < few(12); i++) {
            float q = fract(t * 0.6f + h(i, 251)), g = i * 2.4f + t;
            cube(cos(g) * 1.35f, 0.1f + 2.2f * q, sin(g) * 0.9f - 0.2f, 0.035f, t * 3 + i, t * 2, i % 2 == 0 ? CYAN : PINK, a * sin(q * 3.14f));
        }
    }

    private static void robot(float t, float len) {
        // a scanner goes up and down the body, a hologram grid stands round it, arcs at the joints on every stop, eyes that shine
        float a = fade(t, len, 0.3f, 0.45f), b = t * Emotes.ROBOT_RATE, scan = 1 + 0.98f * sin(t * 2.6f);
        ring(0, scan, 0, 0.62f, 0.035f, CYAN, a, 28);
        ring(0, scan, 0, 0.62f, 0.14f, CYAN, 0.45f * a, 28);
        p.band(x, y + scan, z, 0.1f, 0.62f, lit(CYAN, 0.03f), lit(CYAN, 0.24f * a), Math.max(8, few(22)), 0, TAU);
        for (int i = 0; i < 6; i++) {
            float g0 = TAU * i / 6 + t * 0.25f, g1 = TAU * (i + 1) / 6 + t * 0.25f, r = 1.25f;
            neon(cos(g0) * r, 0.03f, sin(g0) * r, cos(g1) * r, 0.03f, sin(g1) * r, 0.018f, CYAN, 0.8f * a);
            neon(cos(g0) * r * 0.62f, 0.03f, sin(g0) * r * 0.62f, cos(g1) * r * 0.62f, 0.03f, sin(g1) * r * 0.62f, 0.012f, BLUE, 0.7f * a);
            line(cos(g0) * r, 0.03f, sin(g0) * r, cos(g0) * r, 1.0f, sin(g0) * r, 0.03f, 0.03f, lit(CYAN, 0.55f * a), CYAN);
            quad(cos(g0) * r, 0.02f, sin(g0) * r, cos(g1) * r, 0.02f, sin(g1) * r, cos(g1) * r, 0.65f, sin(g1) * r, cos(g0) * r, 0.65f, sin(g0) * r, lit(CYAN, 0.2f * a), lit(CYAN, 0.2f * a), CYAN, CYAN);
        }
        // squares of a screen that light up in the air
        for (int i = 0; i < few(16); i++) {
            int key = i + floor(b) * 37;
            float side = i % 2 == 0 ? 1 : -1, ps = side * (0.95f + 0.7f * h(key, 261)), pu = 0.5f + 1.9f * h(key, 262), w = 0.05f + 0.09f * h(key, 263), on = a * Math.max(0, 1 - fract(b) * 1.15f);
            quad(ps - w, pu - w * 0.6f, -0.45f, ps + w, pu - w * 0.6f, -0.45f, ps + w, pu + w * 0.6f, -0.45f, ps - w, pu + w * 0.6f, -0.45f, lit(CYAN, 0.15f * on), lit(CYAN, 0.55f * on), lit(WHITE, 0.6f * on), lit(CYAN, 0.55f * on));
        }
        float zap = 1 - ramp(fract(b), 0.05f, 0.45f);
        if (zap > 0.05f) {
            int way = floor(t * 24);
            for (int hand = RIGHT; hand <= LEFT; hand++) {
                at(hand, t, 0, 0, 0);
                float s0 = hs, u0 = hu, f0 = hf;
                at(hand, t, 0, 11, 0);
                bolt(way * 3 + hand, s0, u0, f0, hs, hu, hf, 5, 0.09f, 0.014f, CYAN, zap * a);
                hot(hs, hu, hf, 0.2f, CYAN, zap * a);
            }
        }
        for (int side = -1; side <= 1; side += 2) {
            at(HEAD, t, side * 2, -3.6f, -4.1f);
            hot(hs, hu, hf, 0.075f, floor(b) % 4 == 3 ? RED : CYAN, a);
            float s0 = hs, u0 = hu, f0 = hf;
            at(HEAD, t, side * 2.6f, -3.2f, -22);
            line(s0, u0, f0, hs, hu, hf, 0.02f, 0.09f, lit(floor(b) % 4 == 3 ? RED : CYAN, 0.6f * a), floor(b) % 4 == 3 ? RED : CYAN);
        }
    }

    private static void guitar(float t, float len) {
        // the amplifiers behind throw waves on every beat, fire shoots up at the sides, lightning at the windmill, the solo in a storm of light
        float a = fade(t, len, 0.25f, 0.4f), b = t * Emotes.GUITAR_BEAT, solo = ramp(t, BandEmotes.GUITAR_SOLO_FROM - 0.05f, BandEmotes.GUITAR_SOLO_FROM + 0.2f) * (1 - ramp(t, BandEmotes.GUITAR_LAND, len - 0.05f)), mill = t - BandEmotes.GUITAR_MILL_HIT;
        pool(0, 0, 2.1f, FIRE, (0.35f + 0.3f * beat(b)) * a);
        amps(t, b, 1 / Emotes.GUITAR_BEAT, AMBER, 0.95f * a);
        at(BODY, t, -1.5f, 9.5f, -5);
        hot(hs, hu, hf, 0.24f + 0.16f * beat(b * 2), AMBER, 0.55f * a);
        sound(t, 0.35f, len - 0.5f, Emotes.GUITAR_BEAT, hs, hu, hf, 0, 0.05f, 0.9f, 0.1f, 0.42f, GOLD, 0.75f);
        for (int i = 0; i < 3; i++) jet(i % 2 == 0 ? 1.55f : -1.55f, -0.5f, t - 0.4f - i * 0.8f, 0.4f, 1.9f, 271 + i * 7);
        jet(1.55f, -0.5f, mill, 1.35f, 2.4f, 291);
        jet(-1.55f, -0.5f, mill, 1.35f, 2.4f, 299);
        if (mill > -0.7f && mill < 0.1f) sweep(RIGHT, -1, 3, 12, 0, t, 0.2f, 8, GOLD, FIRE, 1);
        if (mill > 0 && mill < 0.5f) {
            int way = floor(t * 22);
            for (int i = 0; i < 3; i++) bolt(way * 5 + i, hs, hu, hf, 1.7f * cos(i * 2.1f + 0.4f), i == 1 ? 2.9f : 0.05f, 1.2f * sin(i * 2.1f + 0.4f), 7, 0.2f, 0.024f, 0xFFB040, 1 - mill / 0.5f);
        }
        shock(0, 0, mill, 2.4f, AMBER, 1);
        sparks(40, 281, mill, hs, hu, hf, 3, 3, 0.9f, 0xFFF3C0, FIRE);
        rays(1.3f, -0.95f, t * 0.7f, 16, 0.3f, 2.3f, AMBER, 0.5f * solo);
        at(LEFT, t, 1, 11, 0);
        for (int i = 0; i < few(10); i++) {
            float q = fract(t * 2.2f + i * 0.1f), g = i * 2.4f;
            line(hs, hu, hf, hs + cos(g) * 0.5f * q, hu + 0.25f + 0.6f * q, hf + sin(g) * 0.5f * q, 0.004f, 0.03f, lit(WHITE, 0.2f * solo), lit(i % 2 == 0 ? GOLD : FIRE, solo * (1 - q)));
        }
        shock(0, 0, t - BandEmotes.GUITAR_LAND, 2.6f, 0xFFE27A, 1);
        notes(t, 0.35f, len - 0.9f, t > 2.3f ? 5 : 2.5f, 0, 1.5f, 0.2f, 1.25f, 1.25f);
    }

    private static void zombie(float t, float len) {
        // a sick green mist creeps out of the cracked ground, a pale moon stands behind with bats before it, souls come up
        float a = fade(t, len, 0.4f, 0.5f);
        int none = 0xD8E8B0;
        for (int i = 0; i < few(24); i++) {
            float g0 = TAU * i / few(24), g1 = TAU * (i + 1) / few(24);
            quad(0, 2.05f, -1.1f, cos(g0) * 0.92f, 2.05f + sin(g0) * 0.92f, -1.1f, cos(g1) * 0.92f, 2.05f + sin(g1) * 0.92f, -1.1f, 0, 2.05f, -1.1f, lit(0xF4FFD8, 0.8f * a), lit(0xBFD890, 0.72f * a), lit(0xBFD890, 0.72f * a), lit(0xF4FFD8, 0.8f * a));
        }
        glow(0, 2.05f, -1.15f, 1.75f, 0xB8E070, 0.5f * a);
        for (int i = 0; i < 5; i++) glow(0.6f * pm(i, 311), 2.05f + 0.55f * pm(i, 312), -1.07f, 0.13f + 0.1f * h(i, 313), 0x8FA868, 0.55f * a);
        for (int i = 0; i < 5; i++) {
            float q = fract(t * 0.23f + i * 0.21f), flap = 0.85f + 0.3f * sin(t * 16 + i);
            icon(BAT, -1.9f + 3.8f * q, 1.9f + 0.55f * sin(q * 7 + i * 2) + 0.15f * i, -0.95f, 0.021f * flap, 0.2f * sin(t * 5 + i), 0x2A2440, a * sin(q * 3.14f));
        }
        cracks(0, 0, t - 0.2f, 1.9f, 8, 0xE8FF9A, 0x6CE02E, a);
        for (int i = 0; i < few(26); i++) {
            float g = i * 2.4f + t * 0.35f * (i % 2 == 0 ? 1 : -1), r = 1.9f * sqrt((i + 0.5f) / 26), v = 0.5f + 0.5f * sin(t * 1.3f + i);
            p.layer(i % 3);
            glow(cos(g) * r, 0.12f + 0.16f * v, sin(g) * r, 0.42f, i % 3 == 0 ? 0x9CFF5A : 0x3F9A2E, 0.34f * a);
        }
        p.layer(0);
        for (int i = 0; i < 4; i++) {
            float q = fract(t * 0.4f + i * 0.27f), g = i * 1.7f + 0.5f;
            icon(SKULL, cos(g) * 1.2f + 0.1f * sin(t * 4 + i), 0.2f + 1.9f * q, sin(g) * 0.8f - 0.25f, 0.034f, 0.2f * sin(t * 3 + i), 0xB6FF7A, 0.8f * a * sin(q * 3.14f));
        }
        for (int side = -1; side <= 1; side += 2) {
            at(HEAD, t, side * 2, -3.6f, -4.15f);
            hot(hs, hu, hf, 0.085f, 0xA6FF3A, a);
        }
        for (int hand = RIGHT; hand <= LEFT; hand++) trail(hand, 0, 11, 0, t, 0.6f, 10, 0.12f, 0x8CFF4A, 0x2E7A1E, 0.6f * a);
    }

    private static void salute(float t, float len) {
        // a golden sun rises behind, three stars line up over the head, two beams of light cross
        float a = fade(t, len, 0.3f, 0.4f), on = ramp(t, Emotes.SALUTE_CLICK - 0.35f, Emotes.SALUTE_CLICK + 0.15f), after = t - Emotes.SALUTE_CLICK;
        rays(1.25f, -0.85f, t * 0.25f, 18, 0.4f, 2.4f * on, GOLD, 0.6f * a * on);
        for (int side = -1; side <= 1; side += 2) lamp(side * 1.6f, 0.05f, -0.7f, side * 0.3f, -0.7f, 0.01f, GOLD, 0);
        for (int side = -1; side <= 1; side += 2) {
            float lean = side * (0.55f + 0.3f * sin(t * 1.6f));
            line(side * 1.25f, 0.05f, -0.7f, side * 1.25f - lean * 1.7f, 3.4f, -0.7f, 0.07f, 0.42f, lit(0xFFF0C0, 0.7f * a), 0xFFD88A);
            hot(side * 1.25f, 0.08f, -0.7f, 0.22f, 0xFFF0C0, a);
        }
        for (int i = 0; i < 3; i++) {
            float up = pop((after - 0.05f - i * 0.12f) / 0.28f), g = (i - 1) * 0.55f;
            icon(STAR, sin(g) * 0.95f, 2.05f + cos(g) * 0.6f, -0.1f, (i == 1 ? 0.046f : 0.036f) * up, 0.12f * sin(t * 4 + i), GOLD, a);
            twinkle(sin(g) * 0.95f + 0.1f, 2.15f + cos(g) * 0.6f, 0, 0.3f * up * (0.6f + 0.4f * sin(t * 9 + i * 2)), 0.4f, WHITE, a * up);
        }
        at(RIGHT, t, -1, 11, 0);
        if (after > 0 && after < 0.3f) hot(hs, hu, hf, 0.55f, WHITE, 1 - after / 0.3f);
        trail(RIGHT, -1, 11, 0, t, 0.28f, 8, 0.09f, GOLD, AMBER, 1 - ramp(after, 0.1f, 0.35f));
        shock(0, 0, after, 2.1f, GOLD, 1);
        sparks(24, 321, after, hs, hu, hf, 2, 1.6f, 0.7f, WHITE, GOLD);
        for (int i = 0; i < few(18); i++) {
            float q = fract(t * 0.35f + h(i, 322));
            glow(1.7f * pm(i, 323), 2.8f * q, -0.4f + 0.7f * pm(i, 324), 0.045f, 0xFFE9A8, a * sin(q * 3.14f));
        }
    }

    private static void tpose(float t, float len) {
        // the glitch: hoops of light round the arms, a column of light, cubes in orbit, broken squares of red, green and blue
        float a = fade(t, len, 0.3f, 0.45f), on = ramp(t, 0.35f, 0.75f) * a;
        line(0, 0, -0.35f, 0, 3.6f, -0.35f, 0.75f * on, 0.55f * on, lit(CYAN, 0.42f * on), CYAN);
        for (int i = 0; i < 4; i++) {
            float q = fract(t * 0.7f + i * 0.25f), side = i % 2 == 0 ? 1 : -1;
            hoop(side * (0.35f + 1.1f * q), 1.42f, 0, TAU / 4, 0, 0.26f + 0.24f * q, 0.035f, i % 2 == 0 ? CYAN : PINK, on * (1 - q), 22);
        }
        for (int i = 0; i < 3; i++) ring(0, 0.05f + 2.3f * fract(t * 0.5f + i / 3f), 0, 0.72f, 0.05f, i == 0 ? CYAN : i == 1 ? PINK : 0xF4FF6A, on * (1 - fract(t * 0.5f + i / 3f)), 28);
        for (int i = 0; i < 10; i++) {
            float g = t * 1.4f + TAU * i / 10;
            cube(cos(g) * 1.25f, 1.2f + 0.5f * sin(g * 2 + t), sin(g) * 1.25f, 0.075f, t * 2 + i, t * 1.4f, i % 3 == 0 ? PINK : i % 3 == 1 ? CYAN : 0xF4FF6A, on);
        }
        int tick = floor(t * 14);
        for (int i = 0; i < few(14); i++) {
            int key = i + tick * 29;
            if (h(key, 331) > 0.5f) continue;
            float ps = 1.7f * pm(key, 332), pu = 0.2f + 2.3f * h(key, 333), w = 0.08f + 0.3f * h(key, 334), v = 0.018f + 0.03f * h(key, 335);
            int c = lit(i % 3 == 0 ? 0xFF2A5A : i % 3 == 1 ? 0x2AFFC8 : 0x4A6AFF, 0.75f * on);
            quad(ps - w, pu - v, 0.32f * pm(key, 336), ps + w, pu - v, 0.32f * pm(key, 336), ps + w, pu + v, 0.32f * pm(key, 336), ps - w, pu + v, 0.32f * pm(key, 336), c, c, c, c);
        }
        shock(0, 0, t - 0.55f, 2, CYAN, 0.9f);
        pool(0, 0, 1.6f, CYAN, 0.5f * on);
    }

    private static void laugh(float t, float len) {
        // laughing faces jump out like popcorn, waves of laughter, a thump when he falls down laughing
        float a = fade(t, len, 0.2f, 0.4f);
        pool(0, 0, 1.7f, GOLD, 0.45f * a);
        for (int i = 0; i < 13; i++) {
            float age = t - 0.25f - i * 0.2f;
            if (age < 0 || age > 1.15f) continue;
            float g = i * 2.4f + 0.4f, r = (0.6f + 0.6f * h(i, 341)) * age * 1.25f + 0.25f, u = 1.5f + 2.5f * age - 2.6f * age * age;
            grin(cos(g) * r, Math.max(0.2f, u), 0.55f * sin(g) * r - 0.15f, (0.03f + 0.012f * h(i, 342)) * pop(age / 0.2f), age * 1.6f * pm(i, 343), i % 3 == 0 ? 0xFFB02E : 0xFFD84A, 1 - ramp(age, 0.8f, 1.15f));
        }
        for (int i = floor(t * 4) - 2; i <= floor(t * 4); i++) if (i >= 1) blast(t - i / 4f, 0.55f, 0, 1.45f, 0.2f, 0, 0.25f, 0.55f, 0.12f, 0.55f, i % 2 == 0 ? GOLD : WHITE, 0.7f * a);
        shock(0, -0.2f, t - Emotes.LAUGH_FALL, 2.2f, GOLD, 1);
        smoke(12, 345, t - Emotes.LAUGH_FALL, 0.8f, 0, 0.1f, -0.2f, 1.1f, 0.3f, 0xE8D8B0, 0.5f);
        for (int side = -1; side <= 1; side += 2) for (int i = 0; i < 4; i++) {
            float q = fract(t * 1.6f + i * 0.25f);
            at(HEAD, t - q * 0.4f, side * 4, -4, -3);
            glow(hs + side * 0.45f * q, hu + 0.3f * q - 0.9f * q * q, hf, 0.05f, 0x9CD8FF, a * (1 - q));
        }
    }

    private static void cry(float t, float len) {
        // fountains of tears to both sides, a pool that grows, a heart that breaks
        float a = fade(t, len, 0.3f, 0.45f), full = ramp(t, 0.4f, 2.4f);
        for (int side = -1; side <= 1; side += 2) {
            at(HEAD, t, side * 2.2f, -3.6f, -4.2f);
            for (int j = 0; j < 2; j++) for (int i = 0; i < few(14); i++) {
                float q0 = fract(t * 1.35f + i / (float) few(14)) * 0.85f, q1 = q0 + 0.07f, vs = side * (1.0f + 0.35f * j), vu = 1.5f + 0.5f * j;
                float u0 = hu + vu * q0 - 3.3f * q0 * q0, u1 = hu + vu * q1 - 3.3f * q1 * q1;
                if (u1 < 0.02f) continue;
                line(hs + vs * q0, u0, hf + 0.45f * q0, hs + vs * q1, u1, hf + 0.45f * q1, 0.028f, 0.034f, lit(0xD8F2FF, 0.95f * a), lit(0x5CB4FF, 0.9f * a));
            }
        }
        p.band(x, y + 0.016f, z, 0, 0.7f + 0.75f * full, lit(0x5CB4FF, 0.62f * a), lit(0x2E7AE0, 0.32f * a), Math.max(8, few(24)), 0, TAU);
        ring(0, 0.03f, 0, 0.7f + 0.75f * full, 0.06f, 0xD8F2FF, 0.8f * a, 28);
        for (int i = 0; i < 3; i++) {
            float q = fract(t * 0.9f + i / 3f);
            ring((i - 1) * 0.65f, 0.035f, 0.35f, 0.08f + 0.5f * q, 0.03f, WHITE, 0.55f * a * (1 - q), 18);
        }
        float broken = ramp(t, 1.2f, 1.5f), up = pop((t - 0.35f) / 0.3f);
        float gone = a * (1 - ramp(t, 2.4f, 2.9f)), drop = 0.55f * ramp(t, 1.5f, 2.9f);
        if (broken < 0.01f) icon(HEART, 0, 2.5f, 0, 0.048f * up * (1 + 0.08f * beat(t * 2.5f)), 0, 0xFF4A6E, gone);
        else for (int side = -1; side <= 1; side += 2) {
            // (each half to its side as we see it)
            float away = side * (0.12f + 0.16f * broken);
            icon(side < 0 ? HALF : HALVE, away * (p.rx * lx + p.rz * lz), 2.5f - drop, away * (p.rx * nx + p.rz * nz), 0.05f, -side * (0.12f + 0.5f * ramp(t, 1.5f, 2.9f)), 0xFF4A6E, gone);
        }
        for (int i = 0; i < few(10); i++) icon(DROP, 1.3f * pm(i, 351), 2.6f - 2.5f * fract(t * 0.8f + h(i, 352)), -0.3f + 0.5f * pm(i, 353), 0.018f, 0, 0x7FC8FF, 0.8f * a);
    }

    private static void kick(float t, float len) {
        // the foot draws a blade of fire, every hit bursts like in a comic
        float a = fade(t, len, 0.15f, 0.35f);
        pool(0, 0, 1.5f, FIRE, 0.4f * a);
        for (int k = 0; k < 2; k++) {
            float when = Emotes.KICK_HITS[k], near = 1 - ramp(Math.abs(t - when), 0.2f, 0.5f);
            if (near > 0.02f) {
                sweep(RFOOT, 0, 4, 13, 0, t, 0.26f, 10, 0xFFE27A, FIRE, near);
                trail(RFOOT, 0, 12, -1, t, 0.32f, 10, 0.14f, 0xFFD24A, RED, near);
                at(RFOOT, t, 0, 12, -1);
                fire(hs, hu - 0.1f, hf, 0.16f, 0.5f, t, 361 + k * 9, near);
            }
            at(RFOOT, when, 0, 12, -1);
            float s0 = hs, u0 = hu, f0 = hf;
            bam(t - when, 0.42f, s0, u0, f0 + 0.15f, k == 0 ? 0.42f : 0.62f, k == 0 ? GOLD : AMBER);
            blast(t - when, 0.5f, s0, u0, f0, 0, 0.1f, 1.1f, 0.15f, 0.8f + 0.3f * k, AMBER, 1);
            sparks(26, 371 + k * 6, t - when, s0, u0, f0, 3.2f, 2.4f, 0.7f, 0xFFF3C0, FIRE);
            shock(0, 0, t - when, 1.6f + 0.6f * k, AMBER, 0.8f);
        }
    }

    private static void think(float t, float len) {
        // wheels turn over the head, questions pass by – and then the bulb: it bursts into light
        float a = fade(t, len, 0.3f, 0.45f), idea = t - Emotes.THINK_IDEA, before = a * (1 - ramp(idea, -0.1f, 0.05f)), on = idea < 0 ? 0 : 1;
        for (int k = 0; k < 2; k++) {
            float cs = k == 0 ? 0.42f : -0.3f, cu = k == 0 ? 2.72f : 2.5f, r = k == 0 ? 0.33f : 0.24f, turn = (k == 0 ? 1 : -1.37f) * t * 2.2f;
            hoop(cs, cu, -0.3f, 0, 0, r, 0.05f, k == 0 ? CYAN : VIOLET, before, 22);
            hoop(cs, cu, -0.3f, 0, 0, r * 0.4f, 0.03f, k == 0 ? CYAN : VIOLET, before, 14);
            for (int i = 0; i < 8; i++) {
                float g = turn + TAU * i / 8;
                neon(cs + cos(g) * r, cu + sin(g) * r, -0.3f, cs + cos(g) * r * 1.27f, cu + sin(g) * r * 1.27f, -0.3f, 0.026f, k == 0 ? CYAN : VIOLET, before);
            }
        }
        for (int i = 0; i < 5; i++) {
            float q = fract(t * 0.38f + i * 0.2f), g = i * 1.9f + t * 0.8f;
            icon(ASK, cos(g) * (0.95f - 0.4f * q), 1.5f + 1.2f * q, sin(g) * 0.6f - 0.15f, 0.024f, 0.3f * sin(t * 3 + i), i % 2 == 0 ? CYAN : VIOLET, before * sin(q * 3.14f));
        }
        float up = pop(idea / 0.28f);
        rays(2.72f, -0.25f, t * 0.8f, 14, 0.28f, 1.5f * up, 0xFFE45C, 0.75f * a * on);
        icon(BULB, 0, 2.7f, 0, 0.056f * up, 0.1f * sin(t * 8), 0xFFE45C, a * on);
        hot(0, 2.75f, -0.05f, 0.8f * on, 0xFFE45C, a * on * (0.55f + 0.45f * (1 - ramp(idea, 0, 0.3f))));
        sparks(30, 381, idea, 0, 2.7f, 0, 2.4f, 2.2f, 0.8f, WHITE, 0xFFD24A);
        shock(0, 0, idea, 2, 0xFFE45C, 0.9f);
        pool(0, 0, 1.4f, on > 0 ? 0xFFE45C : VIOLET, 0.4f * a);
    }

    private static void boxing(float t, float len) {
        // fists on fire, a star out of a comic at every punch, the last one blows up
        float a = fade(t, len, 0.2f, 0.35f);
        pool(0, 0, 1.5f, RED, 0.4f * a);
        for (int hand = RIGHT; hand <= LEFT; hand++) {
            trail(hand, 0, 10, 0, t, 0.2f, 8, 0.17f, 0xFFB02E, RED, 0.95f * a);
            at(hand, t, 0, 10, 0);
            fire(hs, hu - 0.05f, hf, 0.17f, 0.42f, t, 391 + hand * 7, 0.85f * a);
        }
        for (int i = 0; i < 5; i++) {
            float when = Emotes.PUNCH_AT[i], last = i == 4 ? 1 : 0;
            at(Emotes.PUNCH_RIGHT[i] ? RIGHT : LEFT, when, 0, 11, 0);
            float s0 = hs, u0 = hu, f0 = hf + 0.12f;
            bam(t - when, 0.36f + 0.15f * last, s0, u0, f0, 0.36f + 0.34f * last, i % 2 == 0 ? GOLD : AMBER);
            blast(t - when, 0.45f, s0, u0, f0, 0, last * 1.2f, 0.9f, 0.1f, 0.55f + 0.5f * last, i % 2 == 0 ? RED : AMBER, 0.95f);
            sparks(14 + floor(26 * last), 401 + i * 5, t - when, s0, u0, f0, 2.6f + last, 2 + 1.5f * last, 0.6f, 0xFFF3C0, RED);
            if (i == 4) {
                shock(0, 0, t - when, 2.3f, RED, 1);
                rocket(11, t - when, s0, u0 + 0.3f, f0, 0.9f, AMBER, 0xFFE27A);
            }
        }
        // the ropes of a ring behind, two posts, the sides fade towards us
        for (int k = 0; k < 3; k++) {
            float u = 0.5f + 0.36f * k, sag = 0.02f * sin(t * 9 + k);
            int c = k == 1 ? WHITE : RED;
            neon(-1.35f, u, -0.95f, 0, u + sag, -0.98f, 0.014f, c, 0.8f * a);
            neon(0, u + sag, -0.98f, 1.35f, u, -0.95f, 0.014f, c, 0.8f * a);
            for (int side = -1; side <= 1; side += 2) line(side * 1.35f, u, -0.95f, side * 1.35f, u, 0.75f, 0.022f, 0.022f, lit(c, 0.75f * a), c & 0xFFFFFF);
        }
        for (int side = -1; side <= 1; side += 2) {
            line(side * 1.35f, 0, -0.95f, side * 1.35f, 1.4f, -0.95f, 0.05f, 0.05f, lit(0xD8D8E4, 0.95f * a), lit(0xD8D8E4, 0.95f * a));
            cube(side * 1.35f, 1.43f, -0.95f, 0.07f, 0, 0, side < 0 ? RED : BLUE, a);
        }
    }

    private static void jacks(float t, float len) {
        // wings of light under the swinging arms, a coloured wave at every landing, bars all round
        float a = fade(t, len, 0.25f, 0.4f), b = Math.max(0, (t - Emotes.JACKS_FIRST) / Emotes.JACKS_EACH);
        for (int hand = RIGHT; hand <= LEFT; hand++) {
            sweep(hand, 0, 1, 13, 0, t, 0.3f, 10, WHITE, hue(0.12f * b + (hand == RIGHT ? 0 : 0.5f)), 0.8f * a);
            trail(hand, 0, 12, 0, t, 0.34f, 10, 0.12f, hue(0.12f * b + (hand == RIGHT ? 0 : 0.5f)), VIOLET, a);
        }
        bars(0, 0, 1.6f, 0, TAU, 32, 0.95f, b * 2, 0.1f * b, 0.75f * a);
        for (int i = floor(b * 2) - 1; i <= floor(b * 2); i++) if (i >= 1) shock(0, 0, t - Emotes.JACKS_FIRST - i * Emotes.JACKS_EACH * 0.5f, 1.8f, hue(i * 0.13f), 0.75f * a);
        for (int i = 0; i < few(16); i++) {
            float q = fract(t * 0.9f + h(i, 421)), g = i * 2.4f;
            line(cos(g) * 1.1f, 2.6f * q, sin(g) * 1.1f, cos(g) * 1.1f, 2.6f * q + 0.22f, sin(g) * 1.1f, 0.004f, 0.02f, hue(i * 0.1f) & 0xFFFFFF, lit(hue(i * 0.1f), a * sin(q * 3.14f)));
        }
    }

    private static void chicken(float t, float len) {
        // feathers everywhere, and when it crows the sun comes up behind – and there lies a golden egg
        float a = fade(t, len, 0.25f, 0.4f), crow = ramp(t, Emotes.CHICKEN_CROW - 0.5f, Emotes.CHICKEN_CROW + 0.1f);
        for (int i = 0; i < few(52); i++) {
            float born = 0.25f + 2.7f * h(i, 431), age = t - born;
            if (age < 0 || age > 1.5f) continue;
            float g = TAU * h(i, 432), r = 0.35f + 0.9f * out(age / 0.9f) * (0.4f + 0.6f * h(i, 433)), u = 1.2f + 0.7f * h(i, 434) + 0.5f * out(age / 0.4f) - 0.85f * age, turn = age * 3 + i, sway = 0.12f * sin(age * 5 + i);
            if (u < 0.03f) u = 0.03f;
            float ps = cos(g) * r + sway, pf = sin(g) * r, ls = cos(turn) * 0.16f, lu = 0.09f * sin(turn * 1.3f), lf = sin(turn) * 0.16f;
            int c = lit(i % 4 == 0 ? 0xFFE9B0 : WHITE, 0.95f * (1 - ramp(age, 1.1f, 1.5f)));
            quad(ps - ls, u - lu, pf - lf, ps - lf * 0.36f, u + 0.02f, pf + ls * 0.36f, ps + ls, u + lu, pf + lf, ps + lf * 0.36f, u - 0.02f, pf - ls * 0.36f, c, c, lit(0xD8D0C0, 0.9f * (1 - ramp(age, 1.1f, 1.5f))), c);
        }
        rays(0.5f + 0.75f * crow, -0.9f, t * 0.4f, 16, 0.55f, 2.4f * crow, AMBER, 0.65f * a * crow);
        glow(0, 0.4f + 0.75f * crow, -0.92f, 0.95f, 0xFFD24A, 0.95f * a * crow);
        sound(t, Emotes.CHICKEN_CROW - 0.2f, len - 0.2f, 6, 0, 1.75f, 0.3f, 0, 0.35f, 0.9f, 0.07f, 0.45f, GOLD, 0.95f);
        notes(t, Emotes.CHICKEN_CROW - 0.2f, len - 0.2f, 7, 0, 1.9f, 0.2f, 0.8f, 0.8f);
        // the egg: boxes one on another, as eggs are here
        float up = pop((t - 2.55f) / 0.3f) * a, es = 0.62f, ef = 0.35f;
        for (int i = 0; i < 6; i++) {
            float w = (i == 0 ? 0.075f : i == 1 ? 0.105f : i == 2 ? 0.115f : i == 3 ? 0.1f : i == 4 ? 0.075f : 0.045f) * up;
            cube(es, 0.075f + i * 0.055f * up, ef, w, 0.5f, 0, 0xFFC73A, up);
        }
        glow(es, 0.24f, ef, 0.6f, GOLD, 0.6f * up);
        for (int i = 0; i < 4; i++) twinkle(es + 0.22f * cos(t * 2 + i * 1.6f), 0.28f + 0.2f * sin(t * 3 + i * 1.6f), ef + 0.1f, 0.14f, i, WHITE, up * (0.5f + 0.5f * sin(t * 8 + i * 2)));
        sparks(20, 435, t - 2.55f, es, 0.2f, ef, 1.8f, 2, 0.6f, WHITE, GOLD);
        for (int i = floor(t * Emotes.CHICKEN_FLAP) - 1; i <= floor(t * Emotes.CHICKEN_FLAP); i++) if (i >= 1) shock(0, 0, t - i / Emotes.CHICKEN_FLAP, 1.2f, 0xFFE9B0, 0.45f * a);
    }

    private static void backflip(float t, float len) {
        // the feet draw a whole circle of light, the ground breaks where he lands
        float a = fade(t, len, 0.2f, 0.4f), land = t - Emotes.FLIP_LAND;
        trail(RFOOT, 0, 12, 0, t, 0.55f, 18, 0.13f, CYAN, BLUE, 1 - ramp(land, 0.1f, 0.5f));
        trail(LFOOT, 0, 12, 0, t, 0.55f, 18, 0.13f, GOLD, FIRE, 1 - ramp(land, 0.1f, 0.5f));
        if (t > Emotes.FLIP_OFF && land < 0.1f) {
            sweep(RFOOT, 2, 2, 12, 0, t, 0.3f, 10, WHITE, CYAN, 0.6f);
            hoop(0, 1.2f, 0, TAU / 4, 0, 1.05f, 0.05f, WHITE, 0.45f * (1 - ramp(land, -0.1f, 0.1f)), 30);
        }
        shock(0, 0, t - Emotes.FLIP_OFF, 1.3f, CYAN, 0.7f);
        shock(0, 0, land, 2.7f, GOLD, 1);
        shock(0, 0, land - 0.12f, 1.8f, CYAN, 0.8f);
        cracks(0, 0, land, 1.9f, 9, 0xFFF3C0, AMBER, land < 0 ? 0 : 1 - ramp(land, 0.5f, 1.15f));
        sparks(42, 441, land, 0, 0.1f, 0, 3.6f, 3.6f, 0.9f, WHITE, GOLD);
        smoke(12, 445, land, 0.7f, 0, 0.1f, 0, 1.3f, 0.3f, 0xD8D0C8, 0.45f);
        for (int i = 0; i < 5; i++) {
            float up = pop((land - 0.25f - i * 0.07f) / 0.25f), g = TAU / 4 + (i - 2) * 0.5f;
            icon(STAR, cos(g) * 1.05f, 1.55f + sin(g) * 0.95f, -0.2f, 0.034f * up, t * 2 + i, i % 2 == 0 ? GOLD : CYAN, a);
        }
    }

    private static void breakdance(float t, float len) {
        // a neon mat, two tails of colour behind the whirling feet, the boombox thumps, a flash at the freeze
        float a = fade(t, len, 0.3f, 0.45f), b = t * 2, spin = ramp(t, Emotes.MILL_FROM - 0.3f, Emotes.MILL_FROM + 0.2f) * (1 - ramp(t, Emotes.MILL_TO, Emotes.MILL_TO + 0.3f)), freeze = t - Emotes.FREEZE;
        for (int k = 0; k < 3; k++) ring(0, 0.025f, 0, 0.7f + 0.45f * k + 0.05f * beat(b), 0.035f, DISCO[(floor(b) + k) % 6], 0.85f * a, 34);
        for (int i = 0; i < 12; i++) {
            float g = TAU * i / 12 + t * (0.5f + 5 * spin), r = 0.78f, q = 1.06f;
            neon(cos(g) * r, 0.03f, sin(g) * r, cos(g + 0.3f) * q, 0.03f, sin(g + 0.3f) * q, 0.016f, hue(i / 12f + t * 0.2f), 0.75f * a);
        }
        trail(RFOOT, 0, 12, 0, t, 0.32f, 14, 0.15f, CYAN, VIOLET, a);
        trail(LFOOT, 0, 12, 0, t, 0.32f, 14, 0.15f, PINK, AMBER, a);
        if (spin > 0.02f) for (int i = 0; i < few(12); i++) {
            float g = t * 11 + i * TAU / few(12), r = 1.15f + 0.3f * sin(t * 5 + i), q = 0.32f;
            line(cos(g) * r, 0.25f + 0.6f * h(i, 451), sin(g) * r, cos(g - q) * r, 0.25f + 0.6f * h(i, 451), sin(g - q) * r, 0.03f, 0.004f, lit(hue(i * 0.12f), spin), hue(i * 0.12f) & 0xFFFFFF);
        }
        for (int i = floor(b) - 1; i <= floor(b); i++) if (i >= 1) blast(t - i / 2f, 0.6f, 1.2f, 0.4f, -0.75f, -0.4f, 0.1f, 0.8f, 0.12f, 0.6f, i % 2 == 0 ? PINK : CYAN, 0.8f * a);
        shock(0, 0, freeze, 2.5f, PINK, 1);
        if (freeze > 0 && freeze < 0.25f) hot(0, 0.9f, 0, 1.6f, WHITE, 0.8f * (1 - freeze / 0.25f));
        rays(0.95f, -0.75f, t * 0.9f, 16, 0.3f, 2.1f, PINK, 0.55f * ramp(freeze, 0, 0.12f) * (1 - ramp(freeze, 0.7f, 1.05f)));
        sparks(36, 455, freeze, 0, 0.9f, 0, 3, 2.6f, 0.8f, WHITE, CYAN);
        notes(t, 0.3f, len - 1, 2, 1.1f, 0.7f, -0.7f, 0.6f, 1.4f);
    }

    private static void hero(float t, float len) {
        // up in a column of light, down like a meteor – the ground breaks, stones hang in the air
        float a = fade(t, len, 0.2f, 0.5f), land = t - Emotes.HERO_LAND, rise = ramp(t, Emotes.HERO_OFF - 0.1f, Emotes.HERO_OFF + 0.1f) * (1 - ramp(t, 0.75f, 0.95f)), after = land < 0 ? 0 : 1 - ramp(land, 1.4f, 2.2f);
        line(0, 0, 0, 0, 3.6f, 0, 0.4f * rise, 0.2f * rise, lit(CYAN, 0.8f * rise), CYAN);
        ring(0, 0.04f, 0, 0.7f, 0.14f, CYAN, rise, 26);
        if (t > 0.72f && land < 0.12f) {
            at(BODY, t, 0, 6, 0);
            line(hs, hu + 1.9f, hf - 0.5f, hs, hu, hf, 0.02f, 0.5f, FIRE, lit(0xFFB02E, 0.85f));
            fire(hs, hu + 0.2f, hf - 0.1f, 0.45f, 1.5f, t * 1.5f, 461, 0.9f);
        }
        float cs = -0.32f, cf = 0.42f;
        shock(cs, cf, land, 3.1f, AMBER, 1);
        shock(cs, cf, land - 0.13f, 2.2f, 0xFFE27A, 0.9f);
        cracks(cs, cf, land, 2.6f, 11, 0xFFF3C0, FIRE, after);
        sparks(56, 465, land, cs, 0.1f, cf, 4.6f, 4.6f, 1.1f, 0xFFF3C0, FIRE);
        smoke(16, 469, land, 1.1f, cs, 0.1f, cf, 2, 0.5f, 0x9A8878, 0.55f);
        if (land > 0 && land < 0.3f) hot(cs, 0.3f, cf, 2.2f, 0xFFD890, 0.9f * (1 - land / 0.3f));
        for (int i = 0; i < few(14); i++) {
            float g = i * 2.4f, r = 0.7f + 1.1f * h(i, 471), own = 0.35f + 1.2f * h(i, 472), high = own * ramp(land, 0.02f, 0.4f) * (1 - ramp(land, 1.5f, 1.75f)) + 0.07f * sin(t * 2.4f + i);
            if (land > 0) cube(cs + cos(g) * r, Math.max(0.05f, high), cf + sin(g) * r, 0.05f + 0.09f * h(i, 473), t * pm(i, 474) + i, t * 0.7f * pm(i, 475), i % 3 == 0 ? 0x8A8078 : i % 3 == 1 ? 0x6A5A4C : 0x54483E, 1 - ramp(land, 1.75f, 2.1f));
        }
        wall(cs, cf, 0.95f, 1.5f * after, FIRE, 0.5f * after, 24);
        float stand = ramp(t, 2.7f, 3.0f) * a;
        rays(1.3f, -0.85f, t * 0.4f, 16, 0.35f, 2.3f, GOLD, 0.6f * stand);
        pool(cs * after, cf * after, 2, AMBER, 0.5f * Math.max(after, stand));
    }

    private static void meditate(float t, float len) {
        // he floats over a turning circle of signs, a wheel of light opens behind him, five lights go round
        float a = fade(t, len, 0.5f, 0.55f), on = ramp(t, 0.4f, 1.3f) * a;
        for (int k = 0; k < 3; k++) {
            float r = 0.65f + 0.42f * k, turn = t * (k % 2 == 0 ? 0.6f : -0.45f);
            ring(0, 0.025f, 0, r, 0.03f, k == 1 ? GOLD : 0x6AF0E0, on, 36);
            for (int i = 0; i < 8 + k * 4; i++) {
                float g = turn + TAU * i / (8 + k * 4);
                twinkle(cos(g) * r, 0.05f, sin(g) * r, 0.1f, g, k == 1 ? 0xFFE9A8 : 0xB8FFF4, on);
            }
        }
        for (int i = 0; i < 6; i++) {
            float g0 = t * 0.3f + TAU * i / 6, g1 = t * 0.3f + TAU * (i + 2) / 6;
            neon(cos(g0) * 1.07f, 0.03f, sin(g0) * 1.07f, cos(g1) * 1.07f, 0.03f, sin(g1) * 1.07f, 0.012f, 0x6AF0E0, 0.75f * on);
        }
        // the lotus behind: petals in two rows that breathe
        float breath = 1 + 0.06f * sin(t * 4.8f);
        for (int k = 0; k < 2; k++) for (int i = 0; i < 12; i++) {
            float g = TAU * (i + 0.5f * k) / 12 + t * (k == 0 ? 0.15f : -0.12f), r = (k == 0 ? 1.25f : 0.85f) * on * breath, w = 0.17f * on, near = r * 0.42f;
            int c = k == 0 ? VIOLET : PINK;
            quad(cos(g) * near * 0.6f, 1.35f + sin(g) * near * 0.6f, -0.62f - 0.03f * k, cos(g) * r * 0.62f - sin(g) * w, 1.35f + sin(g) * r * 0.62f + cos(g) * w, -0.62f - 0.03f * k, cos(g) * r, 1.35f + sin(g) * r, -0.62f - 0.03f * k, cos(g) * r * 0.62f + sin(g) * w, 1.35f + sin(g) * r * 0.62f - cos(g) * w, -0.62f - 0.03f * k,
                    lit(c, 0.1f * on), lit(c, 0.5f * on), lit(mix(c, WHITE, 0.6f), 0.85f * on), lit(c, 0.5f * on));
        }
        hoop(0, 1.35f, -0.6f, 0, 0, 1.3f * on * breath, 0.035f, 0xFFE9A8, on, 36);
        glow(0, 1.35f, -0.66f, 1.3f, VIOLET, 0.45f * on);
        for (int i = 0; i < 5; i++) {
            float g = t * 1.9f + TAU * i / 5, r = 1.0f, ps = cos(g) * r, pf = sin(g) * r, pu = 1.15f + 0.3f * sin(t * 1.6f + i * 2.1f);
            int c = DISCO[i];
            hot(ps * on, pu, pf * on, 0.15f, c, on);
            for (int j = 1; j <= 6; j++) {
                float q = g - j * 0.12f;
                glow(cos(q) * r * on, 1.15f + 0.3f * sin((t - j * 0.063f) * 1.6f + i * 2.1f), sin(q) * r * on, 0.1f * (1 - j / 7f), c, 0.7f * on * (1 - j / 7f));
            }
        }
        line(0, 0, 0, 0, 3, 0, 0.5f * on, 0.2f * on, lit(0xB8FFF4, 0.24f * on), 0xB8FFF4);
        for (int i = 0; i < few(18); i++) {
            float q = fract(t * 0.3f + h(i, 481)), g = i * 2.4f + t * 0.4f;
            glow(cos(g) * (0.5f + 0.9f * h(i, 482)), 2.5f * q, sin(g) * (0.5f + 0.9f * h(i, 482)), 0.045f, i % 2 == 0 ? 0xB8FFF4 : 0xFFE9A8, on * sin(q * 3.14f));
        }
    }

    private static void dj(float t, float len) {
        // a wall of bars behind, lasers from both sides, waves off the speakers – and the drop: smoke jets, paper, everything at once
        float a = fade(t, len, 0.3f, 0.45f), b = t * Emotes.DJ_BEAT, drop = t - Emotes.DJ_DROP / Emotes.DJ_BEAT, hard = drop > 0 ? 1 : 0;
        bars(0, 0.1f, 1.7f, TAU / 2 + 0.2f, TAU - 0.2f, 26, 1.7f + 0.8f * hard, b, 0.08f * floor(b), 0.9f * a);
        for (int side = -1; side <= 1; side += 2) for (int i = 0; i < 4; i++) {
            float g = 0.55f * sin(t * (2 + hard * 2) + i * 0.8f) + 0.28f * i, on = a * (hard > 0 || (floor(b) + i) % 2 == 0 ? 1 : 0.25f);
            neon(side * 1.3f, 0.95f, 0.5f, side * 1.3f - side * sin(g) * 2.6f, 0.95f + cos(g) * 2.4f, -0.5f - 0.3f * i, 0.013f, DISCO[(floor(b) + i) % 6], on);
        }
        for (int side = -1; side <= 1; side += 2) for (int i = floor(b) - 1; i <= floor(b); i++) if (i >= 1) blast(t - i / Emotes.DJ_BEAT, 0.55f, side * 0.92f, 0.7f, 0.95f, side * 0.25f, 0.05f, 0.8f, 0.14f, 0.6f, i % 2 == 0 ? CYAN : PINK, 0.85f * a);
        ring(0, 0.03f, 0, 0.5f + 1.7f * fract(b), 0.14f, DISCO[floor(b) % 6], 0.75f * a * (1 - fract(b)), 30);
        pool(0, 0, 2, DISCO[floor(b) % 6], 0.45f * a);
        if (drop > 0) {
            for (int side = -1; side <= 1; side += 2) for (int i = 0; i < few(10); i++) {
                float q = fract(drop * 2.3f + i / (float) few(10)), k = 1 - ramp(drop, 0.8f, 1.1f);
                glow(side * (1.45f + 0.16f * q), 2.6f * q, -0.35f, 0.14f + 0.3f * q, WHITE, 0.6f * k * (1 - q));
            }
            if (drop < 0.2f) hot(0, 1.6f, -0.5f, 2, WHITE, 0.8f * (1 - drop / 0.2f));
            float strobe = fract(t * 8) < 0.4f ? 1 : 0;
            rays(1.5f, -0.95f, t * 1.4f, 18, 0.3f, 2.6f, DISCO[floor(t * 8) % 6], 0.55f * strobe * a);
        }
        shock(0, 0, drop, 2.7f, PINK, 1);
        confetti(50, 491, drop, 0, 1.4f, 0, 1.7f, 2, len - Emotes.DJ_DROP / Emotes.DJ_BEAT);
        notes(t, 0.4f, len - 0.9f, Emotes.DJ_BEAT, 0, 1.7f, 0.1f, 1.2f, 1.1f);
    }

    private static void rich(float t, float len) {
        // coins off the palm, then all of them: it rains gold and notes, a heap grows round the feet
        float a = fade(t, len, 0.3f, 0.4f), up = t - Emotes.COIN_THROW;
        pool(0, 0, 1.9f, GOLD, 0.5f * a);
        rays(1.3f, -0.85f, t * 0.4f, 16, 0.35f, 2.2f, GOLD, 0.5f * a);
        for (int i = 0; i < Emotes.COIN_FLICKS; i++) for (int k = 0; k < 4; k++) {
            float age = t - Emotes.COIN_FIRST - i * Emotes.COIN_EACH - k * 0.04f;
            if (age < 0 || age > 0.95f) continue;
            float vf = 0.7f + 0.5f * h(i * 5 + k, 501), vs = -0.5f - 0.5f * k + 0.3f * pm(i * 5 + k, 502), vu = 2.3f + 0.8f * h(i * 5 + k, 503), u = 1.4f + vu * age - 3.4f * age * age;
            if (u > 0.05f) coin(-0.1f + vs * age, u, 0.6f + vf * age, 0.085f, age * 16 + k, 1);
        }
        for (int i = 0; i < few(40); i++) {
            float late = up - 0.018f * (i % 9), g = i * 2.399f, r = 0.3f + 1.35f * sqrt((i + 0.5f) / 40), rise = 4.0f + 1.0f * h(i, 504);
            if (late < 0) continue;
            float u = 1.9f + rise * late - 3.7f * late * late, w = Math.min(1, late / 0.7f);
            if (u < 0.05f) u = 0.04f + 0.03f * (i % 3);
            if (i % 4 == 3) {
                // a green note that sails
                float turn = i + late * 3, ps = cos(g) * r * w + 0.15f * sin(late * 4 + i), pf = sin(g) * r * w, n = Math.max(0.05f, u + 0.5f * late);
                int c = lit(mix(0x3FA85A, 0xA8F0B0, 0.5f + 0.5f * sin(late * 6 + i)), a);
                quad(ps - cos(turn) * 0.13f, n - 0.03f * sin(late * 5 + i), pf - sin(turn) * 0.13f, ps + sin(turn) * 0.07f, n + 0.03f, pf - cos(turn) * 0.07f, ps + cos(turn) * 0.13f, n + 0.03f * sin(late * 5 + i), pf + sin(turn) * 0.13f, ps - sin(turn) * 0.07f, n - 0.03f, pf + cos(turn) * 0.07f, c, c, c, c);
            } else coin(cos(g) * r * w, u, sin(g) * r * w, 0.085f, u > 0.12f ? late * 14 + i : 0.4f + i, a);
        }
        if (up > 0 && up < 0.3f) hot(0, 2, 0, 1.4f, GOLD, 1 - up / 0.3f);
        shock(0, 0, up, 2.2f, GOLD, 0.9f);
        for (int i = 0; i < few(16); i++) twinkle(1.5f * pm(i, 505), 0.2f + 2.3f * h(i, 506), 0.8f * pm(i, 507), 0.15f * Math.max(0, sin(t * 4 + i * 1.9f)), i, 0xFFF3C0, a);
        icon(CROWN, 0, 2.5f + 0.04f * sin(t * 4), 0, 0.04f * pop((up - 0.15f) / 0.3f), 0.05f * sin(t * 3), GOLD, a);
    }

    private static void trophy(float t, float len) {
        // the winner: a sun behind, two lamps that cross, rockets, paper all the time
        float a = fade(t, len, 0.3f, 0.45f), on = ramp(t, Emotes.CUP_FROM - 0.05f, Emotes.CUP_FROM + 0.2f) * a;
        rays(2.2f, -0.6f, t * 0.6f, 18, 0.4f, 2.7f, GOLD, 0.65f * on);
        lamp(-1.7f, 3.7f, -0.4f, 0.25f * sin(t * 2), 0, 0.85f, 0xFFF0C0, 0.36f * a);
        lamp(1.7f, 3.7f, -0.4f, -0.25f * sin(t * 2), 0, 0.85f, 0xFFD88A, 0.36f * a);
        if (t > Emotes.CUP_FROM && t < Emotes.CUP_FROM + 0.3f) hot(0, 2.6f, 0, 1.5f, WHITE, 1 - (t - Emotes.CUP_FROM) / 0.3f);
        for (int k = 0; k < 6; k++) {
            float when = 0.95f + 0.42f * k, side = k % 2 == 0 ? 1 : -1, ps = side * (1.15f + 0.25f * h(k, 511)), pu = 2.3f + 0.75f * h(k, 512);
            climb(t - when + 0.35f, 0.35f, side * 1.1f, -0.7f, ps, pu, -0.75f, DISCO[k]);
            rocket(21 + k, t - when, ps, pu, -0.75f, 0.85f, DISCO[k], k % 2 == 0 ? GOLD : WHITE);
        }
        confetti(44, 515, t - Emotes.CUP_FROM, 0, 1.6f, 0, 1.6f, 1.9f, 2.1f);
        confetti(40, 525, t - 1.9f, 0, 1.6f, 0, 1.6f, 1.9f, len - 1.9f);
        shock(0, 0, t - Emotes.CUP_FROM, 2.3f, GOLD, 1);
        for (int i = 0; i < 3; i++) ring(0, 0.03f, 0, 0.7f + 0.35f * i, 0.035f, GOLD, 0.7f * on * (0.6f + 0.4f * sin(t * 6 - i)), 32);
        for (int i = 0; i < 8; i++) twinkle(0.55f * pm(i + floor(t * 3) * 11, 531), 2.35f + 0.8f * h(i + floor(t * 3) * 11, 532), 0.25f, 0.17f * sin(fract(t * 3) * 3.14f), i, WHITE, on);
    }

    private static void boom(float t, float len) {
        // cool people never look: the fuse behind – and a ball of fire, two waves, stones that fly, a pillar of smoke
        float after = t - Emotes.BOOM, a = fade(t, len, 0.3f, 0.45f), bf = -1.9f;
        float fuse = ramp(t, Emotes.SPARK_THROWN + 0.55f, Emotes.SPARK_THROWN + 0.7f) * (after < 0 ? 1 : 0);
        if (fuse > 0.02f) {
            hot(0, 0.12f, bf, 0.22f + 0.1f * sin(t * 50), 0xFFB02E, fuse);
            for (int i = 0; i < few(12); i++) {
                float q = fract(t * 3 + h(i, 541)), g = i * 2.4f;
                line(cos(g) * 0.4f * q, 0.12f + 0.5f * q, bf + sin(g) * 0.4f * q, cos(g) * 0.48f * q, 0.12f + 0.58f * q, bf + sin(g) * 0.48f * q, 0.004f, 0.02f, FIRE, lit(0xFFE9A0, fuse * (1 - q)));
            }
        }
        if (after < 0) return;
        if (after < 0.35f) hot(0, 0.9f, bf, 4, 0xFFE0A0, 1 - after / 0.35f);
        for (int i = 0; i < few(46); i++) {
            float up = h(i, 542), g = i * 2.399f, w = sqrt(Math.max(0, 1 - up * up)), r = 1.95f * out(after / 0.55f) * (0.45f + 0.55f * h(i, 543)), q = after / (0.75f + 0.5f * h(i, 544));
            if (q >= 1) continue;
            int c = q < 0.25f ? mix(0xFFF8D8, 0xFFC440, q * 4) : q < 0.55f ? mix(0xFFC440, 0xFF5A12, (q - 0.25f) / 0.3f) : mix(0xFF5A12, 0x3A2A28, (q - 0.55f) / 0.45f);
            p.layer(i % 4);
            glow(cos(g) * w * r * 1.25f, 0.25f + up * r * 1.3f + 0.5f * q, bf + sin(g) * w * r * 0.8f, 0.7f + 0.4f * q, c, 0.85f * (1 - q * q));
        }
        p.layer(0);
        for (int i = 0; i < few(30); i++) {
            float q = (after - 0.2f - 0.02f * i) / 1.6f;
            if (q < 0 || q >= 1) continue;
            float g = i * 2.4f, cap = q > 0.45f ? (q - 0.45f) * 1.9f : 0;
            p.layer(i % 3);
            glow(cos(g) * (0.25f + cap * h(i, 545)), 0.4f + 3.1f * out(q), bf + sin(g) * (0.25f + cap * h(i, 545)), 0.45f + 0.4f * q, mix(0x5A4A44, 0x1E1A1C, h(i, 546)), 0.75f * (1 - q));
        }
        p.layer(0);
        shock(0, bf, after, 4, AMBER, 1);
        shock(0, bf, after - 0.13f, 3, 0xFFE27A, 1);
        blast(after, 0.6f, 0, 1.0f, bf, 0, 0, 0.6f, 0.4f, 2.7f, 0xFFD890, 0.8f);
        cracks(0, bf, after, 2.2f, 10, 0xFFF3C0, FIRE, 1 - ramp(after, 0.8f, 1.7f));
        sparks(56, 547, after, 0, 0.5f, bf, 4.2f, 5.2f, 1.2f, 0xFFF3C0, FIRE);
        for (int i = 0; i < few(18); i++) {
            float g = i * 2.4f, v = 1.6f + 2.2f * h(i, 548), u = 0.4f + (3 + 2.6f * h(i, 549)) * after - 4.4f * after * after;
            if (u > 0.04f) cube(cos(g) * v * after, u, bf + sin(g) * v * after * 0.8f, 0.05f + 0.07f * h(i, 550), after * 7 + i, after * 5, i % 3 == 0 ? 0xFF8A3C : 0x4A3E3A, 1 - ramp(after, 1.1f, 1.5f));
        }
        fire(0.55f, 0.03f, bf + 0.2f, 0.32f, 0.85f, t, 561, ramp(after, 0.3f, 0.5f) * a);
        fire(-0.6f, 0.03f, bf - 0.1f, 0.38f, 1.0f, t, 571, ramp(after, 0.3f, 0.5f) * a);
        // embers that blow past him
        for (int i = 0; i < few(20); i++) {
            float q = fract(after * 0.7f + h(i, 551));
            glow(1.6f * pm(i, 552) + 0.1f * sin(t * 5 + i), 0.3f + 2.2f * h(i, 553) + 0.4f * q, bf + 3.2f * q, 0.035f, AMBER, a * sin(q * 3.14f) * ramp(after, 0.1f, 0.4f));
        }
        pool(0, bf * 0.5f, 2.6f, FIRE, 0.6f * a * (1 - ramp(after, 0.6f, 1.8f)) + 0.2f * a);
    }

    private static void magic(float t, float len) {
        // a circle of signs under the feet, stars wound round the hands, cards that fly in a ring, a fountain of stars with the rabbit
        float a = fade(t, len, 0.35f, 0.45f), hat = ramp(t, Emotes.HAT_FROM - 0.05f, Emotes.HAT_FROM + 0.15f) * a, r0 = t - Emotes.RABBIT, hs0 = -0.28f, hf0 = 0.62f;
        for (int k = 0; k < 2; k++) {
            float r = 1.15f + 0.35f * k, turn = t * (k == 0 ? 0.7f : -0.5f);
            ring(0, 0.025f, 0, r, 0.035f, k == 0 ? VIOLET : GOLD, a, 38);
            for (int i = 0; i < 5; i++) {
                float g0 = turn + TAU * i / 5, g1 = turn + TAU * (i + 2) / 5;
                neon(cos(g0) * r, 0.03f, sin(g0) * r, cos(g1) * r, 0.03f, sin(g1) * r, 0.013f, k == 0 ? VIOLET : GOLD, 0.75f * a);
            }
        }
        pool(0, 0, 1.7f, VIOLET, 0.45f * a);
        for (int hand = RIGHT; hand <= LEFT; hand++) trail(hand, 0, 11, 0, t, 0.4f, 10, 0.1f, hand == RIGHT ? VIOLET : GOLD, PINK, 0.9f * a);
        for (int i = 0; i < 10; i++) {
            float g = t * 1.5f + TAU * i / 10, on = ramp(t, 0.8f + i * 0.05f, 1.1f + i * 0.05f) * a, ps = cos(g) * 1.3f, pf = sin(g) * 1.1f, pu = 1.3f + 0.35f * sin(g * 2 + t), turn = g + TAU / 4 + 0.6f * sin(t * 3 + i), w = 0.085f, tall = 0.125f;
            int c = lit(0xFFF8EC, on), e = lit(i % 2 == 0 ? RED : 0x26242E, on);
            quad(ps - cos(turn) * w, pu - tall, pf - sin(turn) * w, ps + cos(turn) * w, pu - tall, pf + sin(turn) * w, ps + cos(turn) * w, pu + tall, pf + sin(turn) * w, ps - cos(turn) * w, pu + tall, pf - sin(turn) * w, c, c, c, c);
            p.layer(2);
            quad(ps, pu - tall * 0.5f, pf, ps + cos(turn) * w * 0.5f, pu, pf + sin(turn) * w * 0.5f, ps, pu + tall * 0.5f, pf, ps - cos(turn) * w * 0.5f, pu, pf - sin(turn) * w * 0.5f, e, e, e, e);
            p.layer(0);
        }
        for (int i = 0; i < few(18); i++) {
            float q = fract(t * 0.8f + i / (float) few(18)), g = q * 9 + i;
            twinkle(hs0 + cos(g) * 0.35f * (0.3f + q), 0.95f + 1.5f * q, hf0 + sin(g) * 0.35f * (0.3f + q), 0.09f, g, i % 3 == 0 ? WHITE : i % 3 == 1 ? VIOLET : GOLD, hat * sin(q * 3.14f));
        }
        smoke(14, 581, t - Emotes.HAT_FROM, 0.8f, hs0, 0.9f, hf0, 0.7f, 0.5f, 0xC8A8FF, 0.75f);
        smoke(14, 585, t - Emotes.HAT_TO, 0.5f, hs0, 0.9f, hf0, 0.7f, 0.5f, 0xC8A8FF, 0.7f);
        rocket(31, r0, hs0, 1.9f, hf0 - 0.1f, 1.0f, VIOLET, GOLD);
        sparks(44, 589, r0, hs0, 1.1f, hf0, 1.7f, 4.4f, 1.1f, WHITE, VIOLET);
        shock(0, 0, r0, 2.2f, VIOLET, 0.95f);
        rays(1.35f, -0.85f, t * 0.6f, 16, 0.3f, 2.2f, VIOLET, 0.55f * ramp(r0, 0, 0.2f) * (1 - ramp(r0, 1.2f, 1.7f)));
    }

    private static void forging(float t, float len) {
        // every blow of the hammer throws a fountain of sparks, the anvil glows hotter, embers rise
        float a = fade(t, len, 0.35f, 0.45f), as = -0.05f, af = 0.7f, heat = ramp(t, 0.6f, 3.2f);
        pool(as, af, 1.7f, FIRE, (0.3f + 0.35f * heat) * a);
        for (int i = 0; i < 4; i++) {
            float age = t - Emotes.FORGE_HITS[i], k = i == 3 ? 1.6f : 1;
            sparks(floor(40 * k), 601 + i * 5, age, as, 0.55f, af, 2.6f * k, 3.4f * k, 0.95f, 0xFFF6D0, FIRE);
            if (age >= 0 && age < 0.22f) hot(as, 0.56f, af, 0.75f * k, 0xFFB040, 1 - age / 0.22f);
            blast(age, 0.45f, as, 0.58f, af, 0, TAU / 4, 0.35f, 0.12f, 0.7f * k, AMBER, 0.9f);
            shock(as, af, age, 1.7f * k, AMBER, 0.8f);
            bam(age, 0.3f, as, 0.66f, af, 0.28f * k, AMBER);
        }
        trail(RIGHT, -1, 11, -8, t, 0.2f, 8, 0.13f, 0xFFD24A, FIRE, 0.9f * a);
        for (int side = -1; side <= 1; side += 2) fire(side * 1.25f, 0.05f, -0.5f, 0.3f, 1.0f + 0.3f * heat, t, 621 + side * 5, a);
        for (int i = 0; i < few(24); i++) {
            float q = fract(t * 0.45f + h(i, 623)), g = i * 2.4f;
            glow(cos(g) * 1.3f * h(i, 624) + 0.1f * sin(t * 3 + i), 0.2f + 2.6f * q, sin(g) * 0.9f * h(i, 624), 0.032f, i % 2 == 0 ? AMBER : 0xFFD24A, a * sin(q * 3.14f));
        }
        float last = t - Emotes.FORGE_HITS[3];
        rays(1.3f, -0.85f, t * 0.5f, 16, 0.3f, 2.2f, AMBER, 0.6f * ramp(last, 0, 0.15f) * (1 - ramp(last, 0.6f, 1)));
    }

    private static void skate(float t, float len) {
        // ice under the blades and the line they cut, snow, a northern light behind, crystals at the landing
        float a = fade(t, len, 0.4f, 0.5f), land = t - Emotes.SKATE_LAND;
        p.band(x, y + 0.014f, z, 0, 1.3f, lit(0xD8F4FF, 0.55f * a), lit(0x8CD0FF, 0.45f * a), Math.max(8, few(26)), 0, TAU);
        p.band(x, y + 0.014f, z, 1.3f, 2.1f, lit(0x8CD0FF, 0.45f * a), 0x8CD0FF, Math.max(8, few(26)), 0, TAU);
        trail(RFOOT, 0, 12.6f, 0, t, 1.3f, 22, 0.07f, WHITE, CYAN, a);
        trail(LFOOT, 0, 12.6f, 0, t, 1.3f, 22, 0.07f, ICE, BLUE, a);
        for (int k = 0; k < 2; k++) for (int i = 0; i < few(18); i++) {
            float u0 = i / (float) few(18), u1 = (i + 1) / (float) few(18), s0 = -2.1f + 4.2f * u0, s1 = -2.1f + 4.2f * u1;
            float l0 = 1.5f + 0.35f * k + 0.2f * sin(u0 * 7 + t * 1.2f + k), l1 = 1.5f + 0.35f * k + 0.2f * sin(u1 * 7 + t * 1.2f + k), v = 0.65f + 0.35f * sin(u0 * 13 + t * 2 + k * 2);
            int c = mix(k == 0 ? GREEN : CYAN, VIOLET, u0), al = lit(c, 0.6f * a * v * sin(u0 * 3.14f)), ar = lit(c, 0.6f * a * v * sin(u1 * 3.14f));
            quad(s0, l0, -1.1f - 0.12f * k, s1, l1, -1.1f - 0.12f * k, s1, l1 + 1.15f, -1.2f - 0.12f * k, s0, l0 + 1.15f, -1.2f - 0.12f * k, al, ar, c & 0xFFFFFF, c & 0xFFFFFF);
        }
        for (int i = 0; i < few(40); i++) {
            float q = fract(t * 0.32f + h(i, 631));
            twinkle(1.8f * pm(i, 632) + 0.15f * sin(t * 2 + i), 2.9f - 2.85f * q, 1.2f * pm(i, 633), 0.05f + 0.035f * h(i, 634), t + i, WHITE, 0.9f * a * Math.min(1, q * 8));
        }
        shock(0, 0, land, 2.2f, ICE, 1);
        sparks(36, 635, land, 0, 0.1f, 0, 2.8f, 2.8f, 0.8f, WHITE, CYAN);
        if (land > 0) for (int i = 0; i < 9; i++) {
            float g = TAU * i / 9, up = pop((land - 0.02f * i) / 0.2f) * (1 - ramp(land, 0.6f, 0.95f)), w = 0.09f, tall = (0.5f + 0.35f * h(i, 636)) * up, cs = cos(g) * 1.05f, cf = sin(g) * 1.05f;
            quad(cs - w, 0.02f, cf, cs, 0.02f, cf + w, cs + cos(g) * 0.25f, tall, cf + sin(g) * 0.25f, cs - w, 0.02f, cf, lit(0x7FC8FF, 0.85f), lit(0xD8F4FF, 0.9f), lit(WHITE, 0.95f), lit(0x7FC8FF, 0.85f));
            quad(cs, 0.02f, cf + w, cs + w, 0.02f, cf, cs + cos(g) * 0.25f, tall, cf + sin(g) * 0.25f, cs, 0.02f, cf + w, lit(0xD8F4FF, 0.9f), lit(0x4FA0F0, 0.85f), lit(WHITE, 0.95f), lit(0xD8F4FF, 0.9f));
        }
    }

    private static void swim(float t, float len) {
        // the sea comes up round him: a surface that moves, rays from above, bubbles, fish – and a splash at the leap
        float a = fade(t, len, 0.5f, 0.55f), high = 1.55f * ramp(t, 0.15f, 0.8f) * (1 - ramp(t, len - 0.75f, len - 0.2f)), leap = t - Emotes.SWIM_LEAP;
        int n = few(9);
        for (int i = 0; i < n; i++) for (int j = 0; j < n; j++) {
            float s0 = -1.8f + 3.6f * i / n, s1 = -1.8f + 3.6f * (i + 1) / n, f0 = -1.5f + 3.0f * j / n, f1 = -1.5f + 3.0f * (j + 1) / n;
            float w0 = high + 0.09f * sin(s0 * 3 + t * 3) + 0.06f * sin(f0 * 4 - t * 2.3f), w1 = high + 0.09f * sin(s1 * 3 + t * 3) + 0.06f * sin(f0 * 4 - t * 2.3f), w2 = high + 0.09f * sin(s1 * 3 + t * 3) + 0.06f * sin(f1 * 4 - t * 2.3f), w3 = high + 0.09f * sin(s0 * 3 + t * 3) + 0.06f * sin(f1 * 4 - t * 2.3f);
            quad(s0, w0, f0, s1, w1, f0, s1, w2, f1, s0, w3, f1, lit(mix(0x2E8AE0, 0xC8F4FF, (w0 - high) * 4 + 0.35f), 0.42f * a), lit(mix(0x2E8AE0, 0xC8F4FF, (w1 - high) * 4 + 0.35f), 0.42f * a), lit(mix(0x2E8AE0, 0xC8F4FF, (w2 - high) * 4 + 0.35f), 0.42f * a), lit(mix(0x2E8AE0, 0xC8F4FF, (w3 - high) * 4 + 0.35f), 0.42f * a));
        }
        // the far side of the water, darker below
        quad(-1.8f, 0, -1.5f, 1.8f, 0, -1.5f, 1.8f, high, -1.5f, -1.8f, high, -1.5f, lit(0x0E3A7A, 0.7f * a), lit(0x0E3A7A, 0.7f * a), lit(0x3FA0E8, 0.4f * a), lit(0x3FA0E8, 0.4f * a));
        for (int side = -1; side <= 1; side += 2) quad(side * 1.8f, 0, -1.5f, side * 1.8f, 0, 1.5f, side * 1.8f, high, 1.5f, side * 1.8f, high, -1.5f, lit(0x0E3A7A, 0.5f * a), lit(0x0E3A7A, 0.15f * a), lit(0x3FA0E8, 0.12f * a), lit(0x3FA0E8, 0.35f * a));
        for (int i = 0; i < 6; i++) {
            float ps = -1.4f + 0.55f * i + 0.15f * sin(t + i);
            line(ps, high, -0.7f, ps - 0.35f, 0.03f, -0.5f, 0.05f, 0.2f, lit(0xD8F8FF, 0.45f * a), 0x9CE0FF);
        }
        for (int i = 0; i < 6; i++) {
            float q = fract(t * 0.16f + i * 0.17f), way = i % 2 == 0 ? 1 : -1;
            icon(FISH, -way * (1.9f - 3.8f * q), 0.3f + 0.2f * i + 0.08f * sin(t * 3 + i), -1.1f + 0.15f * i, way * 0.024f, 0.1f * sin(t * 6 + i), DISCO[i % 6], a * sin(q * 3.14f));
        }
        for (int i = 0; i < few(30); i++) {
            float q = fract(t * 0.5f + h(i, 641)), ps = 1.5f * pm(i, 642) + 0.06f * sin(t * 5 + i), pf = 1.1f * pm(i, 643), r = 0.025f + 0.035f * h(i, 644);
            hoop(ps, high * q, pf, 0, 0, r, 0.012f, 0xD8F8FF, 0.9f * a * Math.min(1, (1 - q) * 6), 9);
        }
        for (int hand = RIGHT; hand <= LEFT; hand++) trail(hand, 0, 11, 0, t, 0.35f, 8, 0.09f, WHITE, CYAN, 0.7f * a);
        sparks(50, 645, leap, 0, high, 0, 2.4f, 4, 1, WHITE, CYAN);
        blast(leap, 0.6f, 0, high, 0, 0, TAU / 4, 0.1f, 0.3f, 1.7f, WHITE, 0.9f);
    }

    private static void highfive(float t, float len) {
        // the slap: a flash between the two, waves to both sides, stars, paper
        float hit = t - Emotes.HIGHFIVE_HIT, a = fade(t, len, 0.25f, 0.4f);
        trail(role == 0 ? RIGHT : LEFT, 0, 11, 0, t, 0.25f, 8, 0.12f, role == 0 ? GOLD : CYAN, role == 0 ? FIRE : BLUE, 1 - ramp(hit, 0.05f, 0.4f));
        pool(0, 0, 1.2f, role == 0 ? GOLD : CYAN, 0.35f * a);
        if (role != 0 || hit < 0) return;
        float u = 1.95f;
        if (hit < 0.3f) hot(0, u, mid, 1.7f, 0xFFF3C0, 1 - hit / 0.3f);
        bam(hit, 0.5f, 0, u, mid, 0.55f, GOLD);
        for (int side = 0; side < 2; side++) blast(hit, 0.6f, 0, u, mid, side * TAU / 2, 0, 1.2f, 0.15f, 1, side == 0 ? CYAN : GOLD, 1);
        blast(hit, 0.6f, 0, u, mid, TAU / 4, 0, 0, 0.2f, 1.7f, WHITE, 0.9f);
        shock(0, mid, hit, 2.6f, GOLD, 1);
        sparks(48, 651, hit, 0, u, mid, 3, 2.6f, 0.9f, WHITE, GOLD);
        confetti(48, 655, hit, 0, u, mid, 1.5f, 1.5f, len - Emotes.HIGHFIVE_HIT);
        for (int i = 0; i < 6; i++) {
            float g = TAU * i / 6 + 0.3f, r = 1.1f * out(hit / 0.5f);
            icon(STAR, cos(g) * r, u + sin(g) * r * 0.75f, mid, 0.034f, hit * 5 + i, i % 2 == 0 ? GOLD : CYAN, 1 - ramp(hit, 0.6f, 1.1f));
        }
    }

    private static void hug(float t, float len) {
        // one big heart of light round both, small ones rise, it beats with every squeeze
        float a = fade(t, len, 0.5f, 0.55f), press = 0;
        if (role != 0) return;
        for (float q : Emotes.HUG_SQUEEZE) press = Math.max(press, 1 - ramp(Math.abs(t - q), 0, 0.28f));
        float on = ramp(t, 0.8f, 1.5f) * a, big = (1 + 0.1f * press) * on;
        float s0 = 0, u0 = 0, f0 = 0;
        for (int i = 0; i <= 40; i++) {
            // the curve of a heart, seen from the side the two are seen from
            float g = TAU * i / 40, c = sin(g), hx = c * c * c * 1.35f, hy = (13 * cos(g) - 5 * cos(2 * g) - 2 * cos(3 * g) - cos(4 * g)) / 13;
            float s1 = 0.55f, u1 = 1.35f + 1.3f * hy * big, f1 = mid + hx * big;
            if (i > 0) {
                neon(-s1, u0, f0, -s1, u1, f1, 0.032f, PINK, on);
                neon(s1, u0, f0, s1, u1, f1, 0.02f, 0xFF8FC8, 0.7f * on);
            }
            u0 = u1;
            f0 = f1;
        }
        glow(0, 1.2f, mid, 1.9f, PINK, (0.35f + 0.3f * press) * on);
        pool(0, mid, 2.1f, PINK, (0.45f + 0.3f * press) * a);
        for (float q : Emotes.HUG_SQUEEZE) shock(0, mid, t - q, 2, PINK, 0.85f);
        for (int i = 0; i < 14; i++) {
            float q = fract(t * 0.42f + h(i, 661)), g = i * 2.4f + t * 0.6f, r = 0.75f + 0.5f * h(i, 662);
            icon(HEART, cos(g) * r, 0.2f + 2.5f * q, mid + sin(g) * r, 0.018f + 0.012f * h(i, 663), 0.3f * sin(t * 3 + i), i % 3 == 0 ? 0xFF4A6E : i % 3 == 1 ? PINK : 0xFFB0D8, a * sin(q * 3.14f));
        }
        sparks(26, 665, t - Emotes.HUG_SQUEEZE[2], 0, 1.6f, mid, 1.8f, 2, 0.8f, WHITE, PINK);
    }

    private static void duodance(float t, float len) {
        // a floor of light under both, two lamps in two colours, ribbons from the hands, the double five sparks
        float a = fade(t, len, 0.35f, 0.5f), b = t * Emotes.DUO_BEAT, five = t - Emotes.DUO_FIVE;
        int mine = role == 0 ? CYAN : PINK;
        for (int hand = RIGHT; hand <= LEFT; hand++) trail(hand, 0, 11, 0, t, 0.4f, 10, 0.1f, mine, role == 0 ? BLUE : VIOLET, 0.95f * a);
        lamp(role == 0 ? -1.2f : 1.2f, 3.5f, -1.1f, 0.2f * sin(t * 3), -0.45f, 0.62f, mine, 0.3f * a);
        notes(t, 0.4f, len - 1, 1.5f, 0, 1.8f, -0.2f, 0.8f, 1.0f);
        if (role != 0) return;
        tiles(0, mid, 3, 0.55f, b, a);
        shock(0, mid, fract(b * 0.5f) / Emotes.DUO_BEAT * 2, 2.1f, DISCO[floor(b * 0.5f) % 6], 0.6f * a);
        for (int i = 0; i < few(26); i++) {
            float g = -t * 0.8f + i * 2.399f, r = 0.6f + 1.7f * sqrt(h(i, 671));
            glow(cos(g) * r, 0.05f, mid + sin(g) * r, 0.09f, DISCO[i % 6], 0.7f * a);
        }
        if (five > 0 && five < 0.25f) hot(0, 1.5f, mid, 1.3f, WHITE, 1 - five / 0.25f);
        bam(five, 0.4f, 0, 1.5f, mid, 0.42f, GOLD);
        sparks(40, 675, five, 0, 1.5f, mid, 2.8f, 2.6f, 0.9f, WHITE, PINK);
        shock(0, mid, five, 2.6f, PINK, 1);
        confetti(44, 679, five, 0, 1.6f, mid, 1.5f, 1.7f, len - Emotes.DUO_FIVE);
    }

    private static void teamhands(float t, float len) {
        // power gathers under the hands, stronger with every pump – then a pillar of light and rockets
        float a = fade(t, len, 0.35f, 0.5f), up = t - CrewEmotes.THROW, load = ramp(t, 0.6f, CrewEmotes.THROW);
        trail(RIGHT, 0, 11, 0, t, 0.3f, 8, 0.12f, DISCO[role % 6], WHITE, a);
        neon(0, 0.03f, 0.1f, 0, 0.03f, mid, 0.02f, DISCO[role % 6], 0.9f * a * ramp(t, 0.4f, 0.9f));
        if (role != 0) return;
        ring(0, 0.03f, mid, Math.max(0.5f, mid), 0.05f, GOLD, 0.8f * a, 36);
        pool(0, mid, 1.5f, GOLD, (0.3f + 0.4f * load) * a);
        if (up < 0.1f) hot(0, 1.12f, mid, 0.2f + 0.5f * load, GOLD, 0.85f * load * a);
        for (float q : CrewEmotes.PUMPS) {
            shock(0, mid, t - q, 1.9f, GOLD, 0.85f);
            blast(t - q, 0.45f, 0, 1.12f, mid, 0, TAU / 4, 0.1f, 0.15f, 0.9f, WHITE, 0.8f);
            sparks(18, 681, t - q, 0, 1.12f, mid, 1.8f, 1.6f, 0.5f, WHITE, GOLD);
        }
        if (up > 0) {
            float on = 1 - ramp(up, 0.5f, 1.3f), tall = 5 * out(up / 0.25f);
            line(0, 0, mid, 0, tall, mid, 0.55f * on, 0.35f * on, lit(GOLD, 0.8f * on), GOLD);
            line(0, 0, mid, 0, tall, mid, 0.2f * on, 0.12f * on, lit(WHITE, 0.95f * on), 0xFFF3C0);
            if (up < 0.3f) hot(0, 1.8f, mid, 2.2f, WHITE, 1 - up / 0.3f);
        }
        shock(0, mid, up, 3.6f, GOLD, 1);
        shock(0, mid, up - 0.12f, 2.6f, AMBER, 1);
        for (int k = 0; k < 5; k++) {
            float g = TAU * k / 5 + 0.4f;
            rocket(41 + k, up - 0.12f - 0.1f * k, cos(g) * 1.3f, 2.9f + 0.4f * h(k, 685), mid + sin(g) * 1.3f, 0.95f, DISCO[k], k % 2 == 0 ? GOLD : WHITE);
        }
        confetti(60, 687, up, 0, 1.8f, mid, 1.9f, 2.2f, len - CrewEmotes.THROW);
    }

    private static void teamwave(float t, float len) {
        // a wall of light runs round the circle with the wave, everybody it lifts is lit in their own colour
        float a = fade(t, len, 0.35f, 0.5f);
        int mine = hue(role / (float) count * 0.85f);
        for (int r = 0; r < CrewEmotes.WAVE_ROUNDS; r++) {
            float age = t - CrewEmotes.WAVE_FROM - CrewEmotes.WAVE_ROUND * (r + role / (float) count);
            float on = 1 - ramp(Math.abs(age), 0, 0.45f);
            line(0, 0, -0.35f, 0, 3.2f, -0.35f, 0.65f * on, 0.4f * on, lit(mine, 0.6f * on * a), mine);
            shock(0, 0, age, 1.3f, mine, 0.9f);
            sparks(16, 691 + r * 5, age, 0, 2.2f, 0, 1.6f, 1.6f, 0.6f, WHITE, mine);
        }
        for (int hand = RIGHT; hand <= LEFT; hand++) trail(hand, 0, 11, 0, t, 0.35f, 9, 0.12f, mine, WHITE, 0.9f * a);
        if (role != 0) return;
        float r1 = Math.max(0.8f, mid) + 0.75f, head = (t - CrewEmotes.WAVE_FROM) / CrewEmotes.WAVE_ROUND, on = ramp(t, CrewEmotes.WAVE_FROM - 0.5f, CrewEmotes.WAVE_FROM) * (1 - ramp(t, CrewEmotes.WAVE_FROM + CrewEmotes.WAVE_ROUND * 3, CrewEmotes.WAVE_FROM + CrewEmotes.WAVE_ROUND * 3 + 0.4f));
        for (int i = 0; i < few(48); i++) {
            // the angle a place of the circle has, seen from its middle: the first one stands straight behind the front
            float v = i / (float) few(48), w = (i + 1) / (float) few(48), near = fract(head - v), tall = near < 0.42f ? 1.7f * sin(near / 0.42f * 3.14f) * (1 - near) : 0.05f, n2 = fract(head - w), tall2 = n2 < 0.42f ? 1.7f * sin(n2 / 0.42f * 3.14f) * (1 - n2) : 0.05f;
            float g0 = -TAU / 4 + TAU * v, g1 = -TAU / 4 + TAU * w;
            int c = hue(v * 0.85f), d = hue(w * 0.85f);
            quad(cos(g0) * r1, 0.02f, mid + sin(g0) * r1, cos(g1) * r1, 0.02f, mid + sin(g1) * r1, cos(g1) * r1, tall2, mid + sin(g1) * r1, cos(g0) * r1, tall, mid + sin(g0) * r1, lit(c, 0.75f * on), lit(d, 0.75f * on), lit(mix(d, WHITE, 0.4f), 0.35f * on), lit(mix(c, WHITE, 0.4f), 0.35f * on));
        }
        ring(0, 0.03f, mid, r1, 0.06f, WHITE, 0.7f * a, 44);
        pool(0, mid, r1, hue(head * 0.3f), 0.35f * a);
    }

    private static void teamdance(float t, float len) {
        // the whole circle is a disco: a floor of tiles, lamps, a ball of light over the middle – quicker and quicker – and the shout
        float a = fade(t, len, 0.4f, 0.5f), q0 = Math.max(0, Math.min(1, (t - CrewEmotes.DANCE_FROM) / (CrewEmotes.DANCE_TO - CrewEmotes.DANCE_FROM))), b = CrewEmotes.DANCE_BEATS * (0.6f * q0 + 0.4f * q0 * q0), end = t - CrewEmotes.DANCE_END, fast = b / CrewEmotes.DANCE_BEATS;
        int mine = DISCO[(role + floor(b * 0.25f)) % 6];
        for (int hand = RIGHT; hand <= LEFT; hand++) trail(hand, 0, 11, 0, t, 0.35f, 9, 0.11f, mine, WHITE, 0.9f * a);
        lamp(0, 3.6f, -1.1f, 0.25f * sin(t * 3 + role), -0.5f, 0.55f, mine, 0.32f * a);
        jet(0.55f, -0.55f, end, 0.45f, 2.2f, 701 + role * 9);
        if (role != 0) return;
        tiles(0, mid, 4, 0.6f, b, a);
        shock(0, mid, fract(b * 0.5f) * 0.7f, 2.6f, DISCO[floor(b * 0.5f) % 6], 0.7f * a);
        for (int i = 0; i < few(12); i++) {
            float g = t * (0.9f + 1.6f * fast) + TAU * i / few(12);
            line(0, 2.9f, mid, cos(g) * 2.4f, 1.6f + 1.2f * sin(i * 2.1f), mid + sin(g) * 2.4f, 0.02f, 0.12f, lit(WHITE, 0.6f * a), DISCO[i % 6]);
        }
        hot(0, 2.9f, mid, 0.4f + 0.25f * beat(b), 0xE8F0FF, 0.9f * a);
        notes(t, 0.9f, len - 1.4f, 3, 0, 1.2f, mid, 1.2f, 1.6f);
        shock(0, mid, end, 3.8f, GOLD, 1);
        if (end > 0 && end < 0.3f) hot(0, 1.8f, mid, 2.4f, WHITE, 1 - end / 0.3f);
        for (int k = 0; k < 5; k++) {
            float g = TAU * k / 5;
            rocket(51 + k, end - 0.05f * k, cos(g) * 1.3f, 2.9f + 0.4f * h(k, 705), mid + sin(g) * 1.3f, 0.95f, DISCO[k], GOLD);
        }
        confetti(56, 707, end, 0, 1.8f, mid, 1.9f, 2.1f, len - CrewEmotes.DANCE_END);
    }

    // ───────────── the instruments ─────────────

    /** Sound out of the amplifiers behind the guitarist, on every beat. */
    private static void amps(float t, float b, float every, int rgb, float a) {
        for (int side = -1; side <= 1; side += 2) {
            for (int i = floor(b) - 1; i <= floor(b); i++) if (i >= 1) blast(t - i * every, 0.6f, side * 0.74f, i % 2 == 0 ? 0.32f : 0.86f, -0.3f, side * 0.3f, 0.05f, 0.85f, 0.14f, 0.6f, i % 2 == 0 ? rgb : mix(rgb, WHITE, 0.4f), a);
        }
    }

    /** Every stroke of the drummer: a ring off the skin, a star off a cymbal, a wave ahead and over the ground from the big drum. */
    private static void struck(float t, float a) {
        int i = 0;
        for (float[] q : hits()) {
            float age = t - q[0];
            i++;
            if (age < 0 || age > 0.55f) continue;
            int drum = floor(q[4] + 0.5f), c = DISCO[(drum + 1) % 6];
            if (drum == 7) {
                blast(age, 0.5f, 0, q[2], q[3], 0, 0, 0.75f, 0.2f, 0.7f, AMBER, 0.9f * a);
                if (age < 0.4f) ring(0, 0.03f, 0.5f, 0.6f + 1.4f * out(age / 0.4f), 0.12f, AMBER, 0.75f * a * (1 - age / 0.4f), 30);
            } else if (drum >= 4) {
                float big = drum == 4 ? 0.3f : 0.62f;
                hoop(q[1], q[2], q[3], 0, TAU / 4, big * (0.4f + 0.6f * out(age / 0.4f)), 0.05f, GOLD, a * (1 - age / 0.55f), 22);
                if (age < 0.25f) hot(q[1], q[2], q[3], big * 0.8f, 0xFFE27A, a * (1 - age / 0.25f));
                for (int k = 0; k < few(6); k++) {
                    float g = i * 1.3f + k * 1.05f, r = big * (0.5f + 1.3f * age);
                    twinkle(q[1] + cos(g) * r, q[2] + 0.5f * sin(g * 1.7f) * r, q[3] + sin(g) * r, 0.16f * big, g, WHITE, a * (1 - age / 0.55f));
                }
            } else {
                hoop(q[1], q[2] + 0.45f * out(age / 0.5f), q[3], 0, TAU / 4, 0.16f + 0.2f * out(age / 0.4f), 0.04f, c, a * (1 - age / 0.5f), 18);
                if (age < 0.14f) hot(q[1], q[2], q[3], 0.24f, c, a * (1 - age / 0.14f));
                sparks(5, 801 + (i % 30) * 4, age, q[1], q[2], q[3], 0.7f, 1.9f, 0.45f, WHITE, c);
            }
        }
    }

    private static void trumpet(float t, float len) {
        // gold: a wave out of the bell for every blast, bigger each time, the quick run in a swarm of notes, the last long tone lifts the roof
        float a = fade(t, len, 0.3f, 0.4f), high = ramp(t, BandEmotes.TRUMPET_HIGH_FROM - 0.05f, BandEmotes.TRUMPET_HIGH_FROM + 0.2f) * (1 - ramp(t, BandEmotes.TRUMPET_HIGH_TO, BandEmotes.TRUMPET_HIGH_TO + 0.35f)), b = t / BandEmotes.BEAT;
        at(BODY, t, 0, 0, -8);
        float s0 = hs, u0 = hu, f0 = hf;
        at(BODY, t, 0, -1.6f, -16.8f);
        float bs = hs, bu = hu, bf = hf, up = Math.max(0, Math.min(1.2f, (bu - u0) * 1.5f));
        pool(0, 0, 1.8f, GOLD, 0.45f * a);
        rays(1.35f, -0.85f, t * 0.45f, 18, 0.35f, 2.4f, GOLD, (0.25f + 0.45f * high) * a);
        for (int i = 0; i < 3; i++) {
            float age = t - BandEmotes.TRUMPET_BLASTS[i], k = 0.7f + 0.3f * i;
            for (int j = 0; j < 3; j++) blast(age - j * 0.09f, 0.6f, bs, bu, bf, 0, up * 0.5f, 1.3f * k, 0.1f, 0.65f * k, j == 1 ? 0xFFF3C0 : i == 2 ? AMBER : GOLD, 1);
            if (age >= 0 && age < 0.25f) hot(bs, bu, bf, 0.5f * k, GOLD, 1 - age / 0.25f);
            sparks(16, 811 + i * 4, age, bs, bu, bf, 1.8f, 1.8f, 0.6f, 0xFFF3C0, GOLD);
            shock(0, 0, age, 1.6f + 0.4f * i, GOLD, 0.85f);
            for (int side = -1; side <= 1; side += 2) climb(age, 0.4f, side * 1.3f, -0.6f, side * (1.1f + 0.2f * i), 2.5f + 0.2f * i, -0.7f, GOLD);
            for (int side = 0; side < 2; side++) rocket(61 + i * 2 + side, age - 0.38f, (side == 0 ? 1 : -1) * (1.1f + 0.2f * i), 2.5f + 0.2f * i, -0.7f, 0.65f, i == 0 ? 0xFF6A5A : i == 1 ? CYAN : VIOLET, GOLD);
        }
        notes(t, BandEmotes.TRUMPET_RUN_FROM, BandEmotes.TRUMPET_RUN_TO, 8, bs, bu, bf, 0.9f, 1.1f);
        sound(t, BandEmotes.TRUMPET_RUN_FROM, BandEmotes.TRUMPET_RUN_TO, 8, bs, bu, bf, 0, 0.1f, 0.7f, 0.07f, 0.3f, 0xFFF3C0, 0.8f);
        for (int i = floor(b) - 1; i <= floor(b); i++) if (i >= 5 && i <= 7) shock(0, 0, t - i * BandEmotes.BEAT, 1.5f, AMBER, 0.7f);
        sound(t, BandEmotes.TRUMPET_HIGH_FROM, BandEmotes.TRUMPET_HIGH_TO, 7, bs, bu, bf, 0, up * 0.6f, 1.5f, 0.1f, 0.85f, GOLD, 1);
        hot(bs, bu, bf, 0.35f + 0.08f * sin(t * 40), GOLD, 0.9f * high);
        for (int i = 0; i < few(12); i++) {
            float g = i * 0.52f - 1.1f, q = fract(t * 2.4f + h(i, 821));
            line(bs + sin(g) * q * 1.1f, bu + (0.2f + 0.7f * h(i, 822)) * q, bf + q * 0.9f, bs + sin(g) * (q + 0.14f) * 1.1f, bu + (0.2f + 0.7f * h(i, 822)) * (q + 0.14f), bf + (q + 0.14f) * 0.9f, 0.004f, 0.03f, GOLD, lit(0xFFF3C0, high * (1 - q)));
        }
        confetti(56, 825, t - BandEmotes.TRUMPET_HIGH_FROM, 0, 1.5f, 0, 1.6f, 2, len - BandEmotes.TRUMPET_HIGH_FROM);
        shock(0, 0, t - BandEmotes.TRUMPET_HIGH_FROM, 2.4f, GOLD, 1);
    }

    private static void drums(float t, float len) {
        // light off every skin he hits, bars behind that jump with him, the fill in all colours – and the crash: fire, rockets, a flash
        float a = fade(t, len, 0.3f, 0.4f), b = t / BandEmotes.BEAT, crash = t - BandEmotes.CRASH, fill = ramp(t, BandEmotes.DRUMS_FILL_FROM, BandEmotes.DRUMS_FILL_FROM + 0.2f) * (1 - ramp(crash, 0.2f, 0.5f));
        pool(0, 0.3f, 2, DISCO[floor(b) % 6], (0.3f + 0.25f * beat(b)) * a);
        bars(0, 0.35f, 1.75f, TAU / 2 + 0.25f, TAU - 0.25f, 24, 1.5f + 0.7f * fill, b, 0.06f * floor(b), 0.85f * a);
        for (int i = 0; i < 2; i++) {
            float age = t - BandEmotes.DRUM_CLICKS[i];
            at(RIGHT, BandEmotes.DRUM_CLICKS[i], 0, 14, 0);
            if (age >= 0 && age < 0.2f) hot(hs, hu, hf, 0.35f, 0xFFF3C0, 1 - age / 0.2f);
            blast(age, 0.4f, 0, hu, hf, 0, 0, 0.2f, 0.06f, 0.5f, WHITE, 0.8f);
        }
        struck(t, a);
        rays(1.35f, -1.0f, t * (0.4f + fill), 16, 0.3f, 2.4f, DISCO[floor(b * 2) % 6], 0.5f * fill * a);
        for (int i = 0; i < 2; i++) for (int side = -1; side <= 1; side += 2) lamp(side * 1.5f, 3.5f, -1.1f, side * (0.3f + 0.35f * sin(t * 2.2f + i)), -0.7f, 0.45f, DISCO[(floor(b) + i + (side + 1) * 2) % 6], 0.2f * a);
        for (int side = -1; side <= 1; side += 2) jet(side * 1.6f, -0.35f, crash, 0.4f, 2.5f, 831 + side * 9);
        if (crash > 0 && crash < 0.25f) hot(0, 1.4f, 0.2f, 2, WHITE, 0.85f * (1 - crash / 0.25f));
        shock(0, 0.3f, crash, 2.9f, GOLD, 1);
        for (int i = 0; i < 3; i++) rocket(71 + i, crash - 0.02f - 0.07f * i, (i - 1) * 1.25f, 2.6f + (i == 1 ? 0.4f : 0), -0.8f, 0.95f, DISCO[i], GOLD);
        confetti(50, 835, crash, 0, 1.5f, 0, 1.7f, 2, len - BandEmotes.CRASH);
        notes(t, 0.9f, len - 1.2f, 2.08f, 0, 1.7f, -0.3f, 1.3f, 1);
    }

    private static void band(float t, float len) {
        // a concert: everybody in their own light, a stage of tiles between them; the drop sets the fire off, the last chord the sky
        float a = fade(t, len, 0.4f, 0.45f), b = t / BandEmotes.BEAT, drop = t - BandEmotes.BAND_DROP, end = t - BandEmotes.BAND_END, build = ramp(t, BandEmotes.BAND_BUILD, BandEmotes.BAND_DROP) * (drop < 0 ? 1 : 0), loud = drop > 0 ? 1 : 0.7f;
        int mine = role == 0 ? AMBER : role == 1 ? VIOLET : role == 2 ? GOLD : role == 3 ? CYAN : PINK;
        lamp(0, 3.7f, -1.2f, 0.2f * sin(t * 2 + role), -0.55f, 0.6f, mine, (0.24f + 0.16f * beat(b)) * a);
        pool(0, 0, 1.4f, mine, (0.3f + 0.25f * beat(b)) * a);
        if (role == 0) {
            amps(t, b, BandEmotes.BEAT, AMBER, 0.95f * loud * a);
            at(BODY, t, -2, 9.6f, -5.5f);
            hot(hs, hu, hf, 0.2f + 0.14f * beat(b * 2), GOLD, 0.6f * a);
        } else if (role == 1) struck(t, a);
        else if (role == 2) {
            at(BODY, t, 0, -1.6f, -16.8f);
            for (int i = floor(b) - 1; i <= floor(b); i++) if (i >= 4 && (i % 4 < 2 || drop > 0)) blast(t - i * BandEmotes.BEAT, 0.55f, hs, hu, hf, 0, 0.3f, 0.8f, 0.08f, 0.45f, i % 2 == 0 ? GOLD : 0xFFF3C0, a);
        } else if (role == 3) {
            // a beam of light over every key that is down
            for (int i = 0; i < 6; i++) {
                int key = i + floor(b * 2) * 7;
                if (h(key, 841) > 0.55f) continue;
                at(BODY, t, -7 + 11 * h(key, 842), 10 - 3 * h(key, 842), -7);
                line(hs, hu, hf, hs, hu + 0.9f, hf, 0.05f, 0.02f, lit(hue(h(key, 842)), 0.95f * a * (1 - fract(b * 2))), hue(h(key, 842)) & 0xFFFFFF);
                hot(hs, hu, hf, 0.13f, hue(h(key, 842)), a * (1 - fract(b * 2)));
            }
        } else {
            for (int i = floor(b) - 1; i <= floor(b); i++) if (i >= 2) blast(t - i * BandEmotes.BEAT, 0.6f, 0, 1.45f, 0.45f, 0, 0.35f, 0.6f, 0.1f, 0.55f, i % 2 == 0 ? PINK : WHITE, 0.8f * a);
        }
        notes(t, 0.6f + role * 0.13f, len - 1.2f, drop > 0 ? 2.1f : 1.05f, 0, 1.8f, 0, 0.6f, 1.1f);
        jet(role % 2 == 0 ? 0.95f : -0.95f, -0.7f, drop, 0.5f, 2.3f, 851 + role * 7);
        jet(role % 2 == 0 ? -0.95f : 0.95f, -0.7f, drop - 4 * BandEmotes.BEAT, 0.4f, 2, 854 + role * 7);
        shock(0, 0, drop, 1.6f, mine, 0.9f);
        rocket(81 + role, end - 0.05f * role, 0, 3.2f, -0.6f, 0.95f, mine, GOLD);
        if (role != 0) return;
        tiles(0, mid, 3, 0.55f, b, 0.9f * a);
        for (int i = floor(b) - 1; i <= floor(b); i++) if (i >= 1) shock(0, mid, t - i * BandEmotes.BEAT, (i % 4 == 0 ? 2.6f : 1.6f) * loud, DISCO[i % 6], 0.6f * a);
        // the light gathers over the middle before the drop
        hot(0, 1.7f, mid, 0.15f + 0.6f * build, WHITE, 0.9f * build);
        for (int i = 0; i < few(18); i++) {
            float q = fract(t * 1.3f + h(i, 861)), g = i * 2.4f, r = 1.9f * (1 - q);
            line(cos(g) * r, 1.7f + 1.2f * pm(i, 862) * (1 - q), mid + sin(g) * r, cos(g) * r * 0.8f, 1.7f + 0.96f * pm(i, 862) * (1 - q), mid + sin(g) * r * 0.8f, 0.004f, 0.03f, GOLD, lit(DISCO[i % 6], build * q));
        }
        if (drop > 0 && drop < 0.3f) hot(0, 1.7f, mid, 2.6f, WHITE, 0.95f * (1 - drop / 0.3f));
        shock(0, mid, drop, 3.8f, GOLD, 1);
        float on = ramp(drop, 0, 0.2f) * a;
        for (int i = 0; i < few(10); i++) {
            float g = t * 1.3f + TAU * i / few(10), up = 0.6f + 0.5f * sin(t * 2.3f + i * 1.7f);
            neon(0, 0.1f, mid, cos(g) * 1.9f, 0.1f + 2.8f * up, mid + sin(g) * 1.9f, 0.014f, DISCO[(i + floor(b)) % 6], 0.75f * on);
        }
        confetti(56, 865, drop, 0, 1.7f, mid, 1.9f, 2, 2.4f);
        if (end > 0 && end < 0.25f) hot(0, 1.8f, mid, 2.4f, WHITE, 1 - end / 0.25f);
        shock(0, mid, end, 3.6f, GOLD, 1);
    }

    private static void camp(float t, float len) {
        // a night by the fire: the logs, flames that crackle, sparks up to the stars, fireflies, a song
        float a = fade(t, len, 0.7f, 0.6f), cheer = t - BandEmotes.CAMP_CHEER, b = t / BandEmotes.BEAT;
        glow(0, 1.0f, 0.5f, 0.9f, 0xFFA040, (0.16f + 0.05f * sin(t * 7 + role)) * a);
        if (role == 0) notes(t, 1.2f, len - 1.4f, 1.04f, -0.2f, 1.1f, 0.2f, 0.7f, 1.4f);
        if (role == 2 && b >= BandEmotes.CAMP_CLAP_FROM && b < BandEmotes.CAMP_CLAP_TO + 1) blast(fract(b) * BandEmotes.BEAT, 0.4f, 0, 0.75f, 0.45f, 0, 0.3f, 0.35f, 0.05f, 0.3f, GOLD, 0.8f * a);
        if (role == 3 && b > 1.5f && b < 15) for (int i = 0; i < 5; i++) twinkle(-0.25f + 0.22f * cos(i * 1.3f), 0.85f + 0.22f * sin(i * 1.3f), 0.4f, 0.13f, i, 0xFFF3C0, a * beat(b * 0.5f));
        sparks(14, 871 + role * 5, cheer, 0, 1.6f, 0, 1.3f, 1.6f, 0.7f, WHITE, GOLD);
        if (role != 0) return;
        float wood = ramp(t, 0.1f, 0.5f) * (1 - ramp(t, len - 0.4f, len - 0.05f)), burn = ramp(t, 0.5f, 1.2f) * a, more = 1 + 0.9f * ramp(cheer, 0, 0.15f) * (1 - ramp(cheer, 0.5f, 1.1f));
        for (int i = 0; i < 10; i++) {
            float g = TAU * i / 10;
            cube(cos(g) * 0.62f, 0.07f, mid + sin(g) * 0.62f, 0.085f + 0.03f * h(i, 881), g, 0, i % 3 == 0 ? 0x8E8A88 : i % 3 == 1 ? 0x6E6A6A : 0x7C7674, wood);
        }
        for (int i = 0; i < 5; i++) {
            float g = TAU * i / 5 + 0.3f;
            plank(cos(g) * 0.46f, 0.06f, mid + sin(g) * 0.46f, -cos(g) * 0.05f, 0.42f, mid - sin(g) * 0.05f, 0.13f, i % 2 == 0 ? 0x6E4524 : 0x5A371C, wood);
        }
        pool(0, mid, 3 + 0.12f * sin(t * 9), 0xFF9A3C, (0.5f + 0.06f * sin(t * 11)) * burn);
        fire(0, 0.1f, mid, 0.42f, 1.15f * more, t, 891, burn);
        fire(0.12f, 0.1f, mid + 0.05f, 0.3f, 0.8f * more, t * 1.15f + 0.3f, 896, burn);
        fire(-0.13f, 0.1f, mid - 0.06f, 0.3f, 0.75f * more, t * 0.9f + 0.7f, 901, burn);
        glow(0, 0.5f, mid, 1.3f * more, 0xFF8A2E, 0.45f * burn);
        for (int i = 0; i < few(34); i++) {
            float q = fract(t * (0.28f + 0.2f * h(i, 911)) + h(i, 912)), g = i * 2.4f + 2 * q;
            glow(cos(g) * 0.45f * (0.4f + q), 0.4f + 3.1f * q, mid + sin(g) * 0.45f * (0.4f + q), 0.03f, i % 3 == 0 ? 0xFFE9A0 : AMBER, burn * sin(q * 3.14f));
        }
        // the sky over them
        for (int i = 0; i < few(40); i++) {
            float g = i * 2.399f, r = 1.2f + 1.7f * h(i, 921);
            twinkle(cos(g) * r, 2.7f + 1.0f * h(i, 922), mid + sin(g) * r, 0.06f + 0.05f * h(i, 923), 0.5f, i % 5 == 0 ? 0xFFE9B0 : 0xD8E8FF, a * (0.55f + 0.45f * sin(t * 2.5f + i * 1.7f)));
        }
        float fall = fract(t * 0.31f);
        if (fall < 0.25f) line(1.6f - 10 * fall, 3.5f - 2.2f * fall, mid - 1.6f, 1.6f - 10 * fall + 0.7f, 3.5f - 2.2f * fall + 0.16f, mid - 1.6f, 0.03f, 0.004f, lit(WHITE, a * sin(fall * 12.5f)), 0xBFD8FF);
        for (int i = 0; i < few(14); i++) {
            float g = i * 2.4f + 0.3f * sin(t * 0.8f + i), r = 1.5f + 0.9f * h(i, 931);
            glow(cos(g) * r + 0.15f * sin(t * 1.3f + i), 0.4f + 1.1f * h(i, 932) + 0.15f * sin(t * 1.9f + i * 2), mid + sin(g) * r, 0.05f, 0xD8FF6A, a * Math.max(0, sin(t * 2.1f + i * 2.3f)));
        }
        shock(0, mid, cheer, 2.6f, AMBER, 0.9f);
        sparks(50, 935, cheer, 0, 0.6f, mid, 1.5f, 5.5f, 1.3f, 0xFFF3C0, FIRE);
    }
}
