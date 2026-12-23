package pl.hammershop.client.core;

import static pl.hammershop.client.core.Fx.TAU;
import static pl.hammershop.client.core.Fx.argb;
import static pl.hammershop.client.core.Fx.mix;

/**
 * The twelve shows of „Wejście z efektem”. Each is a plain function of the time since it began: the same second gives the
 * same picture on every computer, whatever the frames were, nothing is kept between frames and nothing is made anew.
 * A scene writes coloured quads into the frame's pen, never more than its share ({@link #SHARE}); on a slow computer it
 * uses fewer pieces ({@code density}). The pictures of the launcher are drawn by this very code (EntrancePictures).
 */
public final class EntranceScenes {
    /** The ids in the order of the scenes below. */
    static final String[] IDS = {"entrance_lightning", "entrance_portal", "entrance_fireworks", "entrance_confetti", "entrance_hammerfall", "entrance_meteor",
            "entrance_smoke", "entrance_beam", "entrance_blossom", "entrance_iceburst", "entrance_firepillar", "entrance_glitch"};
    /** How long each lasts (seconds). */
    private static final float[] LENGTH = {2.9f, 3.3f, 3.7f, 3.7f, 3.3f, 3.3f, 3.1f, 3.4f, 3.6f, 3.3f, 3.3f, 3.1f};
    /** The most vertices one scene writes a frame. */
    public static final int SHARE = 4800;
    /** Its best moment (seconds): the launcher's picture. */
    private static final float[] BEST = {0.24f, 1.5f, 1.45f, 1.05f, 0.7f, 0.61f, 0.76f, 1.35f, 1.6f, 1.25f, 1.5f, 1.02f};

    // the sounds: {second, sound, volume, pitch, …}
    private static final float[][] CUES = {
            {0.16f, FxHub.Sounds.THUNDER, 0.55f, 1.15f, 0.46f, FxHub.Sounds.THUNDER, 0.35f, 1.45f},
            {0f, FxHub.Sounds.MIRROR, 0.6f, 0.75f, 2.62f, FxHub.Sounds.WHOOSH, 0.4f, 1.3f},
            {0f, FxHub.Sounds.LAUNCH, 0.45f, 1f, 0.55f, FxHub.Sounds.BIG_BLAST, 0.45f, 1f, 0.8f, FxHub.Sounds.BLAST, 0.45f, 1.1f, 1.05f, FxHub.Sounds.BIG_BLAST, 0.4f, 0.9f, 1.4f, FxHub.Sounds.BLAST, 0.45f, 0.8f, 1.6f, FxHub.Sounds.TWINKLE, 0.4f, 1f},
            {0f, FxHub.Sounds.BLAST, 0.5f, 1.5f, 0.1f, FxHub.Sounds.POP, 0.6f, 0.8f, 0.35f, FxHub.Sounds.LEVEL_UP, 0.3f, 1.3f},
            {0.05f, FxHub.Sounds.WHOOSH, 0.25f, 0.6f, 0.5f, FxHub.Sounds.ANVIL, 0.35f, 0.6f, 0.5f, FxHub.Sounds.BOOM, 0.35f, 1.2f, 2.0f, FxHub.Sounds.ORB, 0.3f, 0.7f},
            {0f, FxHub.Sounds.FIRE, 0.45f, 0.7f, 0.75f, FxHub.Sounds.BOOM, 0.5f, 0.9f},
            {0.08f, FxHub.Sounds.HISS, 0.45f, 0.8f, 0.55f, FxHub.Sounds.SWEEP, 0.5f, 1.3f, 0.72f, FxHub.Sounds.SWEEP, 0.5f, 1.5f, 0.92f, FxHub.Sounds.SWEEP, 0.5f, 1.15f},
            {0.05f, FxHub.Sounds.BEACON, 0.55f, 1.3f, 0.5f, FxHub.Sounds.ORB, 0.3f, 0.6f},
            {0f, FxHub.Sounds.SWEEP, 0.3f, 0.6f, 0.3f, FxHub.Sounds.DING, 0.25f, 0.8f, 0.8f, FxHub.Sounds.DING, 0.2f, 1.2f, 1.4f, FxHub.Sounds.DING, 0.2f, 1f},
            {0.14f, FxHub.Sounds.GLASS, 0.5f, 0.6f, 1.7f, FxHub.Sounds.GLASS, 0.6f, 1.1f, 1.78f, FxHub.Sounds.GLASS, 0.4f, 1.6f},
            {0.05f, FxHub.Sounds.FIRE, 0.55f, 0.8f, 0.7f, FxHub.Sounds.FIRE, 0.4f, 0.6f, 1.5f, FxHub.Sounds.FIRE, 0.3f, 0.9f},
            {0f, FxHub.Sounds.DING, 0.25f, 0.5f, 0.3f, FxHub.Sounds.DING, 0.25f, 0.7f, 0.6f, FxHub.Sounds.DING, 0.25f, 0.9f, 1.55f, FxHub.Sounds.LEVEL_UP, 0.3f, 1.7f},
    };

    // the scene being written (one thread draws)
    private static Fx.Pen p;
    private static float x, y, z;
    private static int seed;
    private static float density;
    /** The show's own right and front on the ground, the same from its first to its last frame: the way the camera stood when it began. */
    private static float rx, rz, nx, nz;
    /** The camera's right and the way to the camera in this very frame: flat things that always face it. */
    private static float bx, bz, lx, lz;
    /** Seen through one's own eyes. */
    private static boolean eyes;
    /** How bright the sides of boxes are (1 = they glow by themselves). */
    private static float shade = 0.8f;
    /** The axes of the box being drawn ({@link #orient}). */
    private static final float[] A = new float[3], B = new float[3], C = new float[3];

    private EntranceScenes() {
    }

    public static int count() {
        return IDS.length;
    }

    /** The scene of an id („entrance_portal”), or -1. */
    public static int kind(String id) {
        for (int i = 0; i < IDS.length; i++) if (IDS[i].equals(id)) return i;
        return -1;
    }

    public static float length(int kind) {
        return LENGTH[kind];
    }

    public static float best(int kind) {
        return BEST[kind];
    }

    static float[] cues(int kind) {
        return CUES[kind];
    }

    /**
     * Writes scene `kind` as it is `t` seconds after it began, standing on (wx, wy, wz) – the player's feet – in the
     * world. `facing`: which way it faces ({@link #facing} when it began). `own`: it is one's own and seen through one's
     * own eyes, so what is right in front of the camera stays free. `few`: a slow computer – about half of the pieces.
     */
    public static void draw(Fx.Pen pen, int kind, float t, double wx, double wy, double wz, float facing, int salt, boolean own, boolean few) {
        if (t < 0 || t >= LENGTH[kind]) return;
        p = pen;
        x = pen.relX(wx);
        y = pen.relY(wy);
        z = pen.relZ(wz);
        seed = salt;
        density = few ? 0.5f : 1f;
        nx = sin(facing);
        nz = cos(facing);
        rx = nz;
        rz = -nx;
        float now = facing(pen, wx, wz);
        lx = sin(now);
        lz = cos(now);
        bx = lz;
        bz = -lx;
        eyes = own;
        int before = pen.limit;
        pen.limit = Math.min(before, pen.vertices + SHARE);
        pen.clear = eyes ? 2.2f : 0f;
        switch (kind) {
            case 0 -> lightning(t);
            case 1 -> portal(t);
            case 2 -> fireworks(t);
            case 3 -> confetti(t);
            case 4 -> hammerfall(t);
            case 5 -> meteor(t);
            case 6 -> smoke(t);
            case 7 -> beam(t);
            case 8 -> blossom(t);
            case 9 -> iceburst(t);
            case 10 -> firepillar(t);
            case 11 -> glitch(t);
            default -> {
            }
        }
        pen.clear = 0f;
        pen.limit = before;
        pen.layer(0);
    }

    /** The way from (wx, wz) to the camera (radians round the vertical); from inside the show against the way the camera looks. */
    public static float facing(Fx.Pen pen, double wx, double wz) {
        float dx = -pen.relX(wx), dz = -pen.relZ(wz);
        if (dx * dx + dz * dz < 0.36f) {
            dx = -pen.fx;
            dz = -pen.fz;
        }
        return (float) Math.atan2(dx, dz);
    }

    // ───────────── small helpers ─────────────

    /** The pieces of a circle: fewer on a slow computer. */
    private static int seg(int n) {
        return density < 1 ? n * 5 / 8 : n;
    }

    /** A steady number 0 … 1 for the i-th thing of the k-th kind in this show. */
    private static float h(int i, int k) {
        return Show.hash(i + seed * 31, k);
    }

    /** −1 … 1. */
    private static float s(int i, int k) {
        return h(i, k) * 2 - 1;
    }

    private static int few(int n) {
        return Math.max(1, Math.round(n * density));
    }

    /** 0 before `a`, 1 after `b`, straight between. */
    private static float ramp(float t, float a, float b) {
        return t <= a ? 0 : t >= b ? 1 : (t - a) / (b - a);
    }

    private static float out(float t) {
        float u = 1 - t;
        return 1 - u * u * u;
    }

    private static float smooth(float t) {
        return t * t * (3 - 2 * t);
    }

    /** Comes a little too far and swings back. */
    private static float back(float t) {
        float u = t - 1;
        return 1 + 2.7f * u * u * u + 1.7f * u * u;
    }

    private static float sin(float a) {
        return (float) Math.sin(a);
    }

    private static float cos(float a) {
        return (float) Math.cos(a);
    }

    /** A big soft light that falls off like real light: its edge is never seen ({@link Fx.Pen#glow} is for small ones). */
    private static void halo(float px, float py, float pz, float radius, int rgb, float alpha) {
        if (alpha <= 0.01f || radius <= 0.01f) return;
        int mid = argb(rgb, alpha), one = argb(rgb, alpha * 0.5f), two = argb(rgb, alpha * 0.15f), rim = rgb & 0xFFFFFF;
        float c0 = 1, s0 = 0;
        for (int i = 1; i <= 14; i++) {
            float c1 = cos(TAU * i / 14), s1 = sin(TAU * i / 14);
            if ((i & 1) == 0) {
                float c = cos(TAU * (i - 2) / 14), n = sin(TAU * (i - 2) / 14);
                ray(px, py, pz, radius * 0.3f, c, n, c0, s0, c1, s1, mid, one);
            }
            belt(px, py, pz, radius * 0.3f, radius * 0.62f, c0, s0, c1, s1, one, two);
            belt(px, py, pz, radius * 0.62f, radius, c0, s0, c1, s1, two, rim);
            c0 = c1;
            s0 = s1;
        }
    }

    private static void ray(float px, float py, float pz, float r, float c0, float s0, float c1, float s1, float c2, float s2, int mid, int rim) {
        p.quad(px, py, pz, px + (p.rx * c0 + p.ux * s0) * r, py + (p.ry * c0 + p.uy * s0) * r, pz + (p.rz * c0 + p.uz * s0) * r,
                px + (p.rx * c1 + p.ux * s1) * r, py + (p.ry * c1 + p.uy * s1) * r, pz + (p.rz * c1 + p.uz * s1) * r,
                px + (p.rx * c2 + p.ux * s2) * r, py + (p.ry * c2 + p.uy * s2) * r, pz + (p.rz * c2 + p.uz * s2) * r, mid, rim, rim, rim);
    }

    private static void belt(float px, float py, float pz, float r0, float r1, float c0, float s0, float c1, float s1, int in, int rim) {
        p.quad(px + (p.rx * c0 + p.ux * s0) * r0, py + (p.ry * c0 + p.uy * s0) * r0, pz + (p.rz * c0 + p.uz * s0) * r0,
                px + (p.rx * c0 + p.ux * s0) * r1, py + (p.ry * c0 + p.uy * s0) * r1, pz + (p.rz * c0 + p.uz * s0) * r1,
                px + (p.rx * c1 + p.ux * s1) * r1, py + (p.ry * c1 + p.uy * s1) * r1, pz + (p.rz * c1 + p.uz * s1) * r1,
                px + (p.rx * c1 + p.ux * s1) * r0, py + (p.ry * c1 + p.uy * s1) * r0, pz + (p.rz * c1 + p.uz * s1) * r0, in, rim, rim, in);
    }

    /** Four thin points of light. */
    private static void twinkle(float px, float py, float pz, float size, float rot, int rgb, float alpha) {
        if (alpha <= 0.01f) return;
        int full = argb(rgb, alpha), none = rgb & 0xFFFFFF;
        for (int k = 0; k < 2; k++) {
            float a = rot + k * TAU / 4, c = cos(a), n = sin(a), w = size * 0.13f;
            float ax = p.rx * c + p.ux * n, ay = p.ry * c + p.uy * n, az = p.rz * c + p.uz * n, bx = -p.rx * n + p.ux * c, by = -p.ry * n + p.uy * c, bz = -p.rz * n + p.uz * c;
            p.quad(px - ax * size, py - ay * size, pz - az * size, px - bx * w, py - by * w, pz - bz * w, px + ax * size, py + ay * size, pz + az * size, px + bx * w, py + by * w, pz + bz * w, none, full, none, full);
        }
    }

    /** A kite: its tip `front` ahead of (px, py, pz) along (ax, ay, az), its tail `rear` behind, `half` wide along (bx, by, bz). */
    private static void kite(float px, float py, float pz, float ax, float ay, float az, float bx, float by, float bz, float front, float rear, float half, int tip, int side, int tail) {
        p.quad(px + ax * front, py + ay * front, pz + az * front, px + bx * half, py + by * half, pz + bz * half,
                px - ax * rear, py - ay * rear, pz - az * rear, px - bx * half, py - by * half, pz - bz * half, tip, side, tail, side);
    }

    /** A strip on the ground from one point to another (offsets from the middle), its core lit, its edges dark. */
    private static void strip(float x0, float z0, float x1, float z1, float up, float w0, float w1, int c0, int c1) {
        float dx = x1 - x0, dz = z1 - z0, l = (float) Math.sqrt(dx * dx + dz * dz);
        if (l < 1e-5f) return;
        float sx = -dz / l, sz = dx / l;
        int e0 = c0 & 0xFFFFFF, e1 = c1 & 0xFFFFFF;
        float g = y + up;
        p.quad(x + x0 - sx * w0, g, z + z0 - sz * w0, x + x0, g, z + z0, x + x1, g, z + z1, x + x1 - sx * w1, g, z + z1 - sz * w1, e0, c0, c1, e1);
        p.quad(x + x0, g, z + z0, x + x0 + sx * w0, g, z + z0 + sz * w0, x + x1 + sx * w1, g, z + z1 + sz * w1, x + x1, g, z + z1, c0, e0, e1, c1);
    }

    /** Light standing up from a line on the ground. */
    private static void curtain(float x0, float z0, float x1, float z1, float height, int c0, int c1) {
        p.quad(x + x0, y + 0.02f, z + z0, x + x1, y + 0.02f, z + z1, x + x1, y + height, z + z1, x + x0, y + height, z + z0, c0, c1, c1 & 0xFFFFFF, c0 & 0xFFFFFF);
    }

    /** A glowing crack in the ground from the middle outwards, jagged, with light standing in it. */
    private static void crack(int i, float angle, float from, float length, float grown, float width, int hot, int glow, float alpha, float stand) {
        int n = 5;
        float px = cos(angle) * from, pz = sin(angle) * from;
        for (int k = 0; k < n; k++) {
            if (grown * n <= k) return;
            float part = Math.min(1, grown * n - k), l = length / n * (0.7f + 0.6f * h(i * 7 + k, 41)) * part;
            float a = angle + s(i * 7 + k, 42) * 0.75f;
            float qx = px + cos(a) * l, qz = pz + sin(a) * l;
            float w0 = width * (1 - k / (float) n), w1 = width * (1 - (k + part) / n);
            float al = alpha * (1 - 0.55f * k / n);
            p.layer(1);
            strip(px, pz, qx, qz, 0.03f, w0 * 3.6f + 0.05f, w1 * 3.6f + 0.03f, argb(glow, 0.55f * al), argb(glow, 0.45f * al));
            p.layer(3);
            strip(px, pz, qx, qz, 0.035f, w0, w1 + 0.008f, argb(hot, al), argb(hot, al * 0.9f));
            if (stand > 0) {
                p.layer(2);
                curtain(px, pz, qx, qz, stand * (1 - 0.75f * k / n), argb(glow, 0.42f * al), argb(glow, 0.32f * al));
            }
            px = qx;
            pz = qz;
        }
    }

    /** A jagged bolt between two points (offsets from the middle): a wide glow, a bright body and a white core. */
    private static void bolt(int key, float x0, float y0, float z0, float x1, float y1, float z1, int parts, float jag, float width, int rgb, float alpha) {
        if (alpha <= 0.01f) return;
        float px = x0, py = y0, pz = z0;
        for (int k = 1; k <= parts; k++) {
            float f = k / (float) parts, bend = k == parts ? 0 : jag * (0.5f + 0.5f * sin(f * 3.1f));
            float qx = x0 + (x1 - x0) * f + s(key * 53 + k, 11) * bend, qy = y0 + (y1 - y0) * f + s(key * 53 + k, 12) * bend * 0.35f, qz = z0 + (z1 - z0) * f + s(key * 53 + k, 13) * bend;
            p.layer(0);
            p.line(x + px, y + py, z + pz, x + qx, y + qy, z + qz, width * 5, argb(rgb, alpha * 0.4f));
            p.layer(2);
            p.line(x + px, y + py, z + pz, x + qx, y + qy, z + qz, width * 1.7f, argb(mix(rgb, 0xFFFFFF, 0.45f), alpha * 0.95f));
            p.layer(4);
            p.line(x + px, y + py, z + pz, x + qx, y + qy, z + qz, width * 0.7f, argb(0xFFFFFF, alpha));
            px = qx;
            py = qy;
            pz = qz;
        }
    }

    /** Sparks thrown up and out of a point (offsets): thin lines along their flight that fall. */
    private static void sparks(int n, int k, float t, float ox, float oy, float oz, float speed, float up, float life, float gravity, float width, int hot, int cold) {
        if (t < 0 || t > life * 1.3f) return;
        p.layer(3);
        for (int i = 0; i < few(n); i++) {
            float own = life * (0.6f + 0.7f * h(i, k)), f = t / own;
            if (f >= 1) continue;
            float a = TAU * h(i, k + 1), v = speed * (0.35f + 0.65f * h(i, k + 2)), u = up * (0.3f + 0.7f * h(i, k + 3));
            float vx = cos(a) * v, vz = sin(a) * v, t0 = Math.max(0, t - 0.055f);
            float ax = ox + vx * t0, ay = oy + u * t0 - gravity * t0 * t0 / 2, az = oz + vz * t0, bx = ox + vx * t, by = oy + u * t - gravity * t * t / 2, bz = oz + vz * t;
            if (by < 0.02f) continue;
            float al = Math.min(1, (1 - f) * 2.2f);
            p.line(x + ax, y + Math.max(0.02f, ay), z + az, x + bx, y + by, z + bz, width * 0.2f, width, argb(cold, 0), argb(mix(hot, cold, f), al));
        }
    }

    /** Turns the box axes: yaw round the vertical, then pitch, then roll (radians). */
    private static void orient(float yaw, float pitch, float roll) {
        float cy = cos(yaw), sy = sin(yaw), cx = cos(pitch), sx = sin(pitch), cz = cos(roll), sz = sin(roll);
        A[0] = cy * cz + sy * sx * sz;
        A[1] = cx * sz;
        A[2] = -sy * cz + cy * sx * sz;
        B[0] = -cy * sz + sy * sx * cz;
        B[1] = cx * cz;
        B[2] = sy * sz + cy * sx * cz;
        C[0] = sy * cx;
        C[1] = -sx;
        C[2] = cy * cx;
    }

    /** A solid box (camera-relative middle, half sizes along the axes): only the sides that face the camera, `cell` > 0 cuts them into voxels. */
    private static void box(float mx, float my, float mz, float ha, float hb, float hc, int ca, int cb, int cc, float alpha, float cell) {
        side(mx, my, mz, A, ha, B, hb, C, hc, ca, alpha, cell);
        side(mx, my, mz, B, hb, C, hc, A, ha, cb, alpha, cell);
        side(mx, my, mz, C, hc, A, ha, B, hb, cc, alpha, cell);
    }

    private static void side(float mx, float my, float mz, float[] n, float hn, float[] a, float ha, float[] b, float hb, int rgb, float alpha, float cell) {
        float d = n[0] * mx + n[1] * my + n[2] * mz;
        float dir = d > hn ? -1 : d < -hn ? 1 : 0;
        if (dir == 0) return;
        float fx = mx + n[0] * hn * dir, fy = my + n[1] * hn * dir, fz = mz + n[2] * hn * dir;
        // the light comes from above
        float light = shade + 0.24f * n[1] * dir;
        int c = mix(0x000000, rgb, Math.min(1, light));
        if (light > 1) c = mix(c, 0xFFFFFF, (light - 1) * 2);
        if (cell <= 0) {
            p.rect(fx, fy, fz, a[0], a[1], a[2], b[0], b[1], b[2], ha, hb, argb(c, alpha));
            return;
        }
        p.rect(fx, fy, fz, a[0], a[1], a[2], b[0], b[1], b[2], ha, hb, argb(mix(c, 0x000000, 0.28f), alpha));
        int na = Math.max(1, Math.round(ha * 2 / cell)), nb = Math.max(1, Math.round(hb * 2 / cell));
        float wa = ha / na, wb = hb / nb, up = 0.004f * dir;
        for (int i = 0; i < na; i++) {
            for (int j = 0; j < nb; j++) {
                float oa = -ha + wa * (2 * i + 1), ob = -hb + wb * (2 * j + 1);
                int cc = mix(c, 0xFFFFFF, 0.16f * Show.hash(i * 7 + j * 13, 5));
                p.rect(fx + a[0] * oa + b[0] * ob + n[0] * up, fy + a[1] * oa + b[1] * ob + n[1] * up, fz + a[2] * oa + b[2] * ob + n[2] * up,
                        a[0], a[1], a[2], b[0], b[1], b[2], wa * 0.93f, wb * 0.93f, argb(cc, alpha));
            }
        }
    }

    /** A small turning cube of one colour at an offset from the middle. */
    private static void cube(float ox, float oy, float oz, float half, float yaw, float pitch, int rgb, float alpha) {
        if (alpha <= 0.01f || half <= 0.002f) return;
        orient(yaw, pitch, 0);
        box(x + ox, y + oy, z + oz, half, half, half, rgb, mix(rgb, 0xFFFFFF, 0.25f), mix(rgb, 0x000000, 0.18f), alpha, 0);
    }

    /** A soft pool of light on the ground. */
    private static void pool(float radius, int rgb, float alpha, float up) {
        p.band(x, y + up, z, 0f, radius * 0.45f, argb(rgb, alpha), argb(rgb, alpha * 0.62f), 20, 0, TAU);
        p.band(x, y + up, z, radius * 0.45f, radius, argb(rgb, alpha * 0.62f), rgb & 0xFFFFFF, 20, 0, TAU);
    }

    /** A wave that runs out over the ground. */
    private static void wave(float t, float life, float radius, float half, int rgb, float alpha) {
        if (t < 0 || t >= life) return;
        float f = t / life;
        p.ringOnGround(x, y + 0.05f, z, 0.3f + radius * out(f), half * (0.5f + f), argb(rgb, alpha * (1 - f)), 30);
    }

    /** Moves the rest of the scene away from the camera's side: what would hit one's own eyes happens in front of them. */
    private static void ahead(float blocks) {
        x -= nx * blocks;
        z -= nz * blocks;
    }

    // ───────────── 0 · Piorun ─────────────

    private static void lightning(float t) {
        if (eyes) ahead(3.2f);
        float end = 1 - ramp(t, 2.3f, 2.9f);
        // its own storm cloud over the head
        float cloud = ramp(t, 0, 0.14f) * (1 - ramp(t, 1.1f, 1.9f));
        float flash = t < 0.16f ? 0 : t < 0.44f ? 1 - (t - 0.16f) / 0.3f : t < 0.8f ? 0.8f * (1 - (t - 0.44f) / 0.36f) : 0;
        if (cloud > 0) {
            for (int i = 0; i < few(20); i++) {
                float a = i * 2.4f + t * 0.25f, r = 2.1f * (float) Math.sqrt((i + 0.5f) / 20);
                p.layer(i % 3);
                p.glow(x + cos(a) * r * 1.25f, y + 5.5f + 0.45f * h(i, 1) - 0.1f * r, z + sin(a) * r, 1.0f + 0.7f * h(i, 2), mix(i % 3 == 0 ? 0x5B6485 : 0x232840, 0xC9DBFF, 0.75f * flash), (0.8f - 0.12f * r) * cloud);
            }
            p.layer(4);
            halo(x, y + 5.1f, z, 3f, 0xA9C9FF, 0.85f * flash);
        }
        // a thin leader feels its way down first
        if (t < 0.16f) bolt(90 + (int) (t * 40), 0.3f, 5.3f, 0, s(3, 9) * 0.6f, 5.3f - 4.6f * t / 0.16f, 0, 7, 0.4f, 0.018f, 0x86B6FF, 0.8f);
        // the strikes: every 1/22 s the bolt finds a new way
        float a1 = t >= 0.16f && t < 0.42f ? 1 - ramp(t, 0.27f, 0.42f) : 0, a2 = t >= 0.46f && t < 0.68f ? 0.9f * (1 - ramp(t, 0.54f, 0.68f)) : 0;
        float now = Math.max(a1, a2);
        if (now > 0) {
            int way = (int) (t * 22);
            boolean second = a2 > 0;
            bolt(way, second ? -0.5f : 0.35f, 5.4f, 0.1f, 0, 0.02f, 0, 13, 0.62f, second ? 0.05f : 0.075f, 0x5E9BFF, now);
            for (int b = 0; b < few(second ? 3 : 5); b++) {
                float from = 4.9f - b * 0.72f, a = TAU * h(way * 11 + b, 21), l = 1.1f + 1.3f * h(way * 11 + b, 22);
                bolt(way * 7 + b + 200, s(way * 11 + b, 23) * 0.3f, from, s(way * 11 + b, 24) * 0.3f, cos(a) * l, from - 0.9f - 1.1f * h(b, 25), sin(a) * l, 5, 0.3f, 0.026f, 0x7FB2FF, now * 0.85f);
            }
        }
        // the flash
        p.layer(5);
        if (flash > 0) {
            halo(x, y + 0.5f, z, 3.4f, 0xCFE2FF, 0.6f * flash * flash);
            halo(x, y + 0.9f, z, 1.5f, 0xFFFFFF, 0.55f * flash * flash);
        }
        float after = t - 0.16f;
        if (after < 0) return;
        p.layer(0);
        pool(4.6f, 0x8FBBFF, 0.55f * flash, 0.02f);
        // scorched ground, its rim still glowing
        float burn = Math.min(1, after / 0.12f) * end;
        p.band(x, y + 0.022f, z, 0f, 1.25f, argb(0x0B0A12, 0.72f * burn), argb(0x0B0A12, 0.6f * burn), seg(24), 0, TAU);
        p.band(x, y + 0.022f, z, 1.25f, 2.1f, argb(0x0B0A12, 0.6f * burn), 0x0B0A12, seg(24), 0, TAU);
        float cool = ramp(after, 0.5f, 2.2f);
        int rim = mix(0xBFDBFF, 0x4E7BFF, cool);
        p.layer(2);
        p.ringOnGround(x, y + 0.04f, z, 1.55f, 0.2f, argb(rim, 0.95f * burn * (1 - 0.6f * cool)), seg(36));
        p.ringOnGround(x, y + 0.04f, z, 1.55f, 0.05f, argb(0xFFFFFF, 0.9f * burn * (1 - cool)), seg(36));
        p.wall(x, y + 0.03f, z, 1.55f, 0.55f + 0.2f * sin(t * 17), argb(rim, 0.5f * burn * (1 - cool)), seg(24));
        for (int i = 0; i < few(9); i++) crack(i, TAU * (i + 0.6f * h(i, 31)) / 9, 0.25f, 1.7f + 1.6f * h(i, 32), out(Math.min(1, after / 0.16f)), 0.05f, 0xF2F8FF, 0x4F86FF, burn * (1 - ramp(after, 0.7f, 1.9f)), 0.5f * (1 - ramp(after, 0.2f, 0.9f)));
        p.layer(2);
        wave(after, 0.5f, 5.2f, 0.45f, 0xBBD6FF, 0.95f);
        wave(after - 0.28f, 0.45f, 3.8f, 0.3f, 0x7FA8FF, 0.8f);
        // small arcs crawl round the player
        float crawl = 1 - ramp(after, 0.9f, 1.7f);
        if (crawl > 0 && after > 0.52f) {
            int beat = (int) (t * 18);
            for (int i = 0; i < few(6); i++) {
                if (h(beat * 9 + i, 51) > 0.72f) continue;
                float a = TAU * h(beat * 9 + i, 52), b = a + 0.9f + 0.8f * h(beat * 9 + i, 53), r = 0.65f + 0.5f * h(beat * 9 + i, 54);
                bolt(beat * 9 + i + 700, cos(a) * r, 0.1f + 1.7f * h(beat * 9 + i, 55), sin(a) * r, cos(b) * r * 1.3f, 0.05f, sin(b) * r * 1.3f, 5, 0.2f, 0.013f, 0x8FC0FF, crawl);
            }
        }
        sparks(46, 60, after, 0, 0.15f, 0, 5.2f, 6.2f, 0.95f, 11f, 0.032f, 0xFFFFFF, 0x4B8BFF);
        sparks(24, 66, after - 0.3f, 0, 0.15f, 0, 3.6f, 4.8f, 0.8f, 11f, 0.026f, 0xFFFFFF, 0x7FA8FF);
        // smoke off the burnt ground
        p.layer(0);
        for (int i = 0; i < few(10); i++) {
            float f = ramp(after, 0.15f + 0.1f * i, 1.5f + 0.1f * i);
            if (f <= 0 || f >= 1) continue;
            float a = TAU * h(i, 71), r = 0.5f + 0.9f * h(i, 72);
            p.glow(x + cos(a) * r, y + 0.2f + 1.7f * f, z + sin(a) * r, 0.35f + 0.75f * f, 0x8A90A6, 0.32f * smooth(1 - f) * Math.min(1, f * 6));
        }
    }

    // ───────────── 1 · Portal ─────────────

    private static void portal(float t) {
        float open = back(ramp(t, 0.05f, 0.6f)), close = ramp(t, 2.25f, 2.7f), size = Math.max(0, open) * (1 - close * close);
        // through one's own eyes it stands a few steps ahead
        float ahead = eyes ? 3.4f : 0f, mx = x - nx * ahead, my = y + 1.32f, mz = z - nz * ahead;
        float w = 1.42f * size, hh = 1.95f * size, spin = t * 2.6f;
        float ground = Math.min(1, size);
        p.layer(0);
        p.band(mx, y + 0.02f, mz, 0, 1.3f, argb(0xA84DFF, 0.5f * ground), argb(0x8A2BE2, 0.35f * ground), seg(22), 0, TAU);
        p.band(mx, y + 0.02f, mz, 1.3f, 3.4f, argb(0x8A2BE2, 0.35f * ground), 0x8A2BE2, seg(22), 0, TAU);
        if (size > 0.02f) {
            // its glow lies in the disc's own plane and only outside it: a light turned to the camera would cut through
            // the disc for somebody who looks up at it, half of it over the disc and half under
            int parts = seg(24);
            for (int i = 0; i < parts; i++) {
                float a0 = TAU * i / parts, a1 = TAU * (i + 1) / parts;
                aura(mx, my, mz, w, hh, w + 0.75f * size, hh + 0.75f * size, a0, a1, argb(0x8E3BFF, 0.3f), argb(0x8E3BFF, 0.1f));
                aura(mx, my, mz, w + 0.75f * size, hh + 0.75f * size, w + 1.9f * size, hh + 1.9f * size, a0, a1, argb(0x8E3BFF, 0.1f), 0x8E3BFF);
            }
            // the disc: arms of light turning into a dark middle
            int seg = density < 1 ? 20 : 30, rings = density < 1 ? 5 : 7;
            for (int r = 0; r < rings; r++) {
                float r0 = r / (float) rings, r1 = (r + 1) / (float) rings;
                for (int i = 0; i < seg; i++) disc(mx, my, mz, w, hh, r0, r1, TAU * i / seg, TAU * (i + 1) / seg, spin, 0.97f);
            }
            // its rim: a bright band with tongues of fire
            float px = 0, py = 0;
            int n = density < 1 ? 28 : 44;
            for (int i = 0; i <= n; i++) {
                float a = TAU * i / n, wob = 1 + 0.035f * sin(a * 5 + t * 6) + 0.02f * sin(a * 9 - t * 9);
                float qx = cos(a) * w * wob, qy = sin(a) * hh * wob;
                if (i > 0) {
                    p.layer(2);
                    p.line(mx + bx * px, my + py, mz + bz * px, mx + bx * qx, my + qy, mz + bz * qx, 0.3f * size, argb(0xB44CFF, 0.75f));
                    p.layer(4);
                    p.line(mx + bx * px, my + py, mz + bz * px, mx + bx * qx, my + qy, mz + bz * qx, 0.09f * size, argb(0xFFD9FF, 1f));
                }
                px = qx;
                py = qy;
                float len = (0.16f + 0.42f * h(i + (int) (t * 11) * 50, 14)) * size, ox = cos(a - 0.5f), oy = sin(a - 0.5f);
                p.layer(3);
                kite(mx + bx * qx, my + qy, mz + bz * qx, bx * ox, oy, bz * ox, -bx * oy, ox, -bz * oy, len, 0.1f, 0.075f * size, 0xD07BFF, argb(0xE7A6FF, 0.85f), argb(0xFFFFFF, 0.9f));
            }
            // splinters of dark stone circle it
            for (int i = 0; i < few(18); i++) {
                float a = TAU * i / 18 + t * (0.9f + 0.35f * (i % 3)), far = 1.22f + 0.25f * h(i, 3), depth = 0.35f * sin(a * 2 + i);
                float ox = cos(a) * w * far, oy = sin(a) * hh * far;
                orient(t * 2 + i, t * 1.4f + i * 2, 0);
                float half = (0.05f + 0.06f * h(i, 4)) * size;
                p.layer(3);
                box(mx + bx * ox + lx * depth, my + oy, mz + bz * ox + lz * depth, half, half * 1.5f, half, 0x3B1B66, 0xB77CFF, 0x5A2A99, 1f, 0);
            }
            // dust is drawn in along spirals
            for (int i = 0; i < few(60); i++) {
                float f = t * (0.55f + 0.4f * h(i, 5)) + h(i, 6);
                f -= (float) Math.floor(f);
                float r = 2.5f * (1 - f) + 0.1f, a = TAU * h(i, 7) + 5.2f * f, dep = s(i, 8) * 0.9f * (1 - f);
                float ox = cos(a) * r * 0.8f * size, oy = sin(a) * r * size, al = Math.min(1, f * 5) * Math.min(1, (1 - f) * 5), half = 0.024f + 0.028f * h(i, 9);
                p.layer(4);
                p.sprite(mx + bx * ox + lx * dep, my + oy, mz + bz * ox + lz * dep, half, half, a, argb(i % 3 == 0 ? 0xFFFFFF : i % 3 == 1 ? 0xE08BFF : 0x9A5BFF, al));
            }
            p.layer(5);
            halo(mx, my, mz, 0.65f * size * (1 + 0.12f * sin(t * 8)), 0xF7DCFF, 0.7f);
        }
        // it opens with a wave and shuts with a star
        p.layer(1);
        flatRing(mx, my, mz, t - 0.1f, 0.55f, 3.2f, 0xD28BFF, 0.8f);
        float shut = t - 2.66f;
        if (shut > 0) {
            float f = Math.min(1, shut / 0.5f);
            p.layer(5);
            twinkle(mx, my, mz, 2.6f * out(Math.min(1, f * 2)) * (1 - f * 0.4f), 0.2f + f, 0xFFFFFF, 1 - f);
            twinkle(mx, my, mz, 1.5f * out(Math.min(1, f * 2)), 0.98f - f, 0xDDA2FF, 1 - f);
            halo(mx, my, mz, 1.7f * (0.5f + f), 0xC46BFF, 0.8f * (1 - f));
            p.layer(1);
            flatRing(mx, my, mz, shut, 0.5f, 3.4f, 0xB565FF, 0.95f);
            for (int i = 0; i < few(50); i++) {
                float a = TAU * h(i, 31), e = s(i, 32), v = (1.2f + 2.6f * h(i, 33)) * out(f), c = (float) Math.sqrt(1 - e * e), half = 0.05f * (1 - f) + 0.01f;
                p.sprite(mx + cos(a) * c * v, my + e * v - 0.7f * f * f, mz + sin(a) * c * v, half, half, a * 3, argb(i % 2 == 0 ? 0xF1C8FF : 0xA45CFF, 1 - f));
            }
        }
    }

    private static int swirl(float r, float a, float spin) {
        float arm = 0.5f + 0.5f * sin(a * 3 + r * 7.5f + spin * 1.6f), fine = 0.5f + 0.5f * sin(a * 7 - r * 11 + spin * 2.3f);
        int c = mix(0x14052E, 0x7A25E0, arm * (0.35f + 0.75f * r));
        c = mix(c, 0xFF6BF2, arm * fine * arm * fine * 0.85f);
        return mix(c, 0xF3D0FF, 0.75f * r * r * r * r * r);
    }

    /** One piece of the portal's disc: between two radii and two angles. */
    private static void disc(float mx, float my, float mz, float w, float hh, float r0, float r1, float a0, float a1, float spin, float alpha) {
        float c0 = cos(a0), s0 = sin(a0), c1 = cos(a1), s1 = sin(a1);
        p.quad(mx + bx * c0 * r0 * w, my + s0 * r0 * hh, mz + bz * c0 * r0 * w, mx + bx * c0 * r1 * w, my + s0 * r1 * hh, mz + bz * c0 * r1 * w,
                mx + bx * c1 * r1 * w, my + s1 * r1 * hh, mz + bz * c1 * r1 * w, mx + bx * c1 * r0 * w, my + s1 * r0 * hh, mz + bz * c1 * r0 * w,
                argb(swirl(r0, a0, spin), alpha), argb(swirl(r1, a0, spin), alpha), argb(swirl(r1, a1, spin), alpha), argb(swirl(r0, a1, spin), alpha));
    }

    /** One piece of the light round the portal, from one oval to a wider one in the portal's plane. */
    private static void aura(float mx, float my, float mz, float w0, float h0, float w1, float h1, float a0, float a1, int in, int out) {
        float c0 = cos(a0), s0 = sin(a0), c1 = cos(a1), s1 = sin(a1);
        p.quad(mx + bx * c0 * w0, my + s0 * h0, mz + bz * c0 * w0, mx + bx * c0 * w1, my + s0 * h1, mz + bz * c0 * w1,
                mx + bx * c1 * w1, my + s1 * h1, mz + bz * c1 * w1, mx + bx * c1 * w0, my + s1 * h0, mz + bz * c1 * w0, in, out, out, in);
    }

    /** A ring that grows upright, facing the camera. */
    private static void flatRing(float mx, float my, float mz, float t, float life, float radius, int rgb, float alpha) {
        if (t < 0 || t >= life) return;
        float f = t / life, r = 0.2f + radius * out(f), half = 0.28f * (0.4f + f), px = r, py = 0;
        for (int i = 1; i <= 30; i++) {
            float a = TAU * i / 30, qx = cos(a) * r, qy = sin(a) * r;
            p.line(mx + bx * px, my + py, mz + bz * px, mx + bx * qx, my + qy, mz + bz * qx, half, argb(rgb, alpha * (1 - f)));
            px = qx;
            py = qy;
        }
    }

    // ───────────── 2 · Fajerwerki ─────────────

    private static final int[][] FIRE = {{0xFFD23E, 0xFF8A1E}, {0xFF4D6D, 0xFF9EB5}, {0x3FD8FF, 0x2F7BFF}, {0x9BFF5A, 0x2ED573}, {0xE26BFF, 0x8B5CFF}, {0xFFFFFF, 0xFFC83D}};

    private static float rocketAt(int r) {
        return r < 5 ? r * 0.27f : 1.45f;
    }

    private static void fireworks(float t) {
        // two golden fountains at the sides
        float jet = ramp(t, 0, 0.12f) * (1 - ramp(t, 2.4f, 2.8f));
        for (int k = 0; k < 2; k++) {
            float fx = rx * (k == 0 ? -1.55f : 1.55f), fz = rz * (k == 0 ? -1.55f : 1.55f);
            p.layer(2);
            p.glow(x + fx, y + 0.25f, z + fz, 0.75f, 0xFFB52E, 0.75f * jet);
            for (int i = 0; i < few(46); i++) {
                float life = 0.75f + 0.35f * h(i, 2 + k), f = t / life + h(i, 4 + k);
                int turn = (int) f;
                f -= turn;
                float born = t - f * life;
                if (born < 0 || born > 2.4f) continue;
                int q = i + turn * 97;
                float a = TAU * h(q, 6 + k), v = 0.95f * h(q, 8 + k), up = 5.6f + 1.6f * h(q, 10 + k), on = f * life, was = Math.max(0, on - 0.05f);
                float px = fx + cos(a) * v * on, pz = fz + sin(a) * v * on, py = up * on - 5.2f * on * on, qx = fx + cos(a) * v * was, qz = fz + sin(a) * v * was, qy = up * was - 5.2f * was * was;
                if (py < 0) continue;
                p.line(x + qx, y + qy, z + qz, x + px, y + py, z + pz, 0.016f, 0.055f, 0xFF9A1E, argb(mix(0xFFFFFF, 0xFFB52E, f * 1.6f), 1 - f * f));
            }
        }
        float light = 0;
        for (int r = 0; r < 6; r++) {
            float up = t - rocketAt(r);
            if (up < 0) continue;
            float side = r == 5 ? 0 : (r % 2 == 0 ? -1 : 1) * (1.1f + 0.75f * (r / 2)), depth = r == 5 ? 0 : s(r, 12) * 1.4f;
            float ox = rx * side + nx * depth, oz = rz * side + nz * depth, top = r == 5 ? 5.6f : 3.7f + 0.5f * ((r * 2) % 5);
            int[] colors = FIRE[(r + seed & 0x7FFFFFFF) % 6];
            if (up < 0.52f) {
                float f = up / 0.52f, py = top * out(f) * 0.98f, wob = 0.12f * sin(up * 40);
                p.layer(4);
                p.glow(x + ox + rx * wob, y + py, z + oz + rz * wob, 0.3f, colors[0], 0.9f);
                for (int i = 1; i < 9; i++) {
                    float g = Math.max(0, f - i * 0.05f), gy = top * out(g) * 0.98f, gw = 0.12f * sin(g * 0.52f * 40);
                    p.sprite(x + ox + rx * gw, y + gy, z + oz + rz * gw, 0.05f * (1 - i / 10f), 0.05f * (1 - i / 10f), i, argb(mix(0xFFF1C2, 0xFF8A1E, i / 9f), 0.95f * (1 - i / 9f)));
                }
                continue;
            }
            float b = up - 0.52f;
            if (b < 0.5f) light = Math.max(light, 1 - b * 2);
            burst(r, b, x + ox, y + top, z + oz, colors[0], colors[1], r == 5 ? 1.35f : 1f);
        }
        p.layer(0);
        pool(4.8f, 0xFFD9A0, 0.35f * light + 0.2f * jet, 0.02f);
    }

    private static void burst(int r, float t, float mx, float my, float mz, int c0, int c1, float big) {
        boolean willow = r == 3 || r == 5;
        float life = willow ? 1.55f : 1.15f;
        if (t >= life) return;
        float f = t / life, reach = 2.2f * big * (1 - (float) Math.exp(-t * 5.2f)), fall = (willow ? 0.85f : 0.45f) * t * t;
        float al = smooth(Math.min(1, (1 - f) * 1.7f));
        p.layer(5);
        if (t < 0.24f) {
            halo(mx, my, mz, 2.1f * big, mix(c0, 0xFFFFFF, 0.6f), 0.85f * (1 - t / 0.24f));
            twinkle(mx, my, mz, 2.2f * big * (t / 0.24f), 0.3f, 0xFFFFFF, 1 - t / 0.24f);
        }
        // the burst lights the air round it
        p.layer(0);
        halo(mx, my, mz, 2.7f * big, c0, 0.3f * al);
        int n = few(r == 5 ? 72 : 50);
        for (int i = 0; i < n; i++) {
            float dx, dy, dz;
            if (r == 1) { // a ring round a smaller one
                float a = TAU * i / n * 2, q = i % 2 == 1 ? 0.42f : 1f;
                dx = rx * cos(a) * q;
                dy = sin(a) * q * 0.85f + cos(a) * 0.3f * q;
                dz = rz * cos(a) * q;
            } else { // points spread evenly over a ball
                float e = 1 - 2 * (i + 0.5f) / n, a = i * 2.39996f + r, c = (float) Math.sqrt(1 - e * e);
                float q = r == 2 ? (i % 2 == 0 ? 1f : 0.55f) : 0.86f + 0.14f * h(i, 40);
                dx = cos(a) * c * q;
                dy = e * q;
                dz = sin(a) * c * q;
            }
            float tail = willow ? 0.55f : 0.72f;
            float px = mx + dx * reach, py = my + dy * reach - fall, pz = mz + dz * reach;
            float qx = mx + dx * reach * tail, qy = my + dy * reach * tail - fall * tail * tail, qz = mz + dz * reach * tail;
            int c = mix(r == 2 && i % 2 == 1 ? 0xFFFFFF : c0, c1, f * 1.5f);
            p.layer(3);
            p.line(qx, qy, qz, px, py, pz, 0.012f, 0.085f * big, c1 & 0xFFFFFF, argb(c, al));
            // the last sparks crackle
            if (f > 0.45f && h(i + (int) (t * 24) * 61, 44) < 0.45f) continue;
            p.layer(4);
            p.sprite(px, py, pz, 0.052f * big, 0.052f * big, i, argb(mix(c, 0xFFFFFF, 0.75f), al));
        }
    }

    // ───────────── 3 · Deszcz konfetti ─────────────

    private static final int[] PARTY = {0xFF4D6D, 0xFFC83D, 0x2ED573, 0x38B6FF, 0xB66BFF, 0xFF8A1E, 0xFF7BD5, 0x7CF5E6};

    private static void confetti(float t) {
        float end = 1 - ramp(t, 3.1f, 3.7f);
        p.layer(0);
        pool(4f, 0xFFE2A8, 0.32f * ramp(t, 0, 0.1f) * (1 - ramp(t, 0.3f, 1.6f)), 0.02f);
        // two cannons bang at the sides
        float bang = ramp(t, 0, 0.28f);
        if (bang < 1) for (int k = -1; k <= 1; k += 2) {
            float ox = rx * 1.7f * k, oz = rz * 1.7f * k;
            p.layer(5);
            p.glow(x + ox, y + 0.35f, z + oz, 1.6f * (0.4f + 0.6f * bang), 0xFFE9A6, 0.9f * (1 - bang));
            twinkle(x + ox, y + 0.35f, z + oz, 1.5f * bang, 0.4f, 0xFFFFFF, 1 - bang);
        }
        // the paper: shot up, then sailing down in its own zigzag
        int n = few(330), shotUp = Math.round(n * 0.62f);
        for (int i = 0; i < n; i++) {
            float from = i % 2 == 0 ? -1.7f : 1.7f, late = i < shotUp ? 0.02f * h(i, 1) : 0.45f + 0.9f * h(i, 1), a = t - late;
            if (a < 0) continue;
            float px, py, pz, spin = (4 + 7 * h(i, 2)) * a + i;
            if (i < shotUp) {
                float up = 3f + 3.6f * h(i, 3), rise = 1 - (float) Math.exp(-a * 3.6f);
                py = 0.35f + up * rise - 1.02f * Math.max(0, a - 0.35f) * (0.8f + 0.6f * h(i, 7));
                px = from + (s(i, 4) * 1.5f - Math.signum(from) * (0.6f + 1.7f * h(i, 5))) * rise;
                pz = s(i, 6) * 1.9f * rise;
            } else {
                py = 5.4f + 1.2f * h(i, 3) - (1.35f + 0.8f * h(i, 7)) * a;
                px = s(i, 4) * 3.1f;
                pz = s(i, 6) * 2.4f;
            }
            float sway = 0.22f * sin(a * (3 + 2 * h(i, 8)) + i), fade = end * Math.min(1, a * 20);
            boolean down = py < 0.03f;
            if (down) py = 0.03f + 0.012f * h(i, 9);
            float wx = x + rx * (px + sway) + nx * pz, wz = z + rz * (px + sway) + nz * pz;
            float ax = cos(i), az = sin(i), tip = down ? 1 : cos(spin), lift = down ? 0 : sin(spin);
            // the back of the paper is darker, and it glints when it turns to the light
            int c = PARTY[(i / 2) % PARTY.length];
            c = tip < 0 ? mix(c, 0x000000, 0.28f) : mix(c, 0xFFFFFF, 0.45f * Math.max(0, lift * lift * lift));
            float big = 0.062f + 0.03f * h(i, 10);
            p.layer(1 + i % 3);
            p.rect(wx, y + py, wz, ax, 0, az, -az * tip, lift, ax * tip, big, big * (i % 3 == 0 ? 1f : 0.55f), argb(c, 0.98f * fade));
        }
        // paper ribbons curl out of both cannons
        for (int i = 0; i < few(12); i++) {
            float from = i % 2 == 0 ? -1.7f : 1.7f, a = t - 0.03f * (i / 2);
            if (a <= 0) continue;
            float shot = 1 - (float) Math.exp(-a * 3.2f), dirx = -Math.signum(from) * (0.2f + 1.5f * h(i, 21)) + s(i, 22) * 0.7f, dep = s(i, 23) * 1.6f, up = 3.4f + 2.2f * h(i, 24);
            int c = PARTY[(i * 3) % PARTY.length];
            float ox = 0, oy = 0, oz = 0;
            for (int k = 0; k <= 13; k++) {
                float g = Math.max(0, shot - k * 0.035f * (1 + 0.5f * shot)), curl = k * 0.95f + a * 5 + i, wide = 0.13f * Math.min(1, a * 3);
                float py = 0.35f + up * g - 0.9f * Math.max(0, a - 0.5f) * (0.7f + 0.4f * h(i, 25)) - k * 0.035f;
                float qx = from + dirx * g + cos(curl) * wide, qz = dep * g + sin(curl) * wide;
                float wx = x + rx * qx + nx * qz, wz = z + rz * qx + nz * qz, wy = y + Math.max(0.05f, py);
                if (k > 0) {
                    int cc = argb(mix(c, sin(curl) > 0 ? 0xFFFFFF : 0x000000, 0.22f), end);
                    p.layer(2);
                    p.quad(ox, oy - 0.045f, oz, ox, oy + 0.045f, oz, wx, wy + 0.045f, wz, wx, wy - 0.045f, wz, cc, cc, cc, cc);
                }
                ox = wx;
                oy = wy;
                oz = wz;
            }
        }
        // balloons go up behind it all
        for (int i = 0; i < few(7); i++) {
            float a = t - 0.12f - 0.13f * i;
            if (a <= 0) continue;
            float ang = TAU * i / 7 + 0.4f, r = 1.5f + 0.5f * h(i, 31), py = 0.4f + 1.5f * a + 0.25f * a * a, al = Math.min(1, a * 5) * end * (1 - ramp(py, 5.2f, 6.8f));
            balloon(x + cos(ang) * r + 0.12f * sin(a * 2 + i), y + py, z + sin(ang) * r, 0.3f * back(Math.min(1, a / 0.35f)), PARTY[(i * 5 + 1) % PARTY.length], al, a + i);
        }
        // glitter
        if (t > 0.2f) for (int i = 0; i < few(26); i++) {
            float blink = sin(t * (6 + 4 * h(i, 41)) + i * 3);
            if (blink < 0.55f) continue;
            p.layer(5);
            twinkle(x + s(i, 42) * 2.6f, y + 0.5f + 4.2f * h(i, 43), z + s(i, 44) * 2.6f, 0.36f * (blink - 0.45f), 0.4f, 0xFFF6D8, end * blink);
        }
    }

    private static void balloon(float px, float py, float pz, float w, int rgb, float alpha, float sway) {
        if (alpha <= 0.02f) return;
        // an oval of eight pieces, lit from the upper left
        int dark = argb(mix(rgb, 0x000000, 0.3f), alpha), light = argb(mix(rgb, 0xFFFFFF, 0.3f), alpha), plain = argb(rgb, alpha);
        float hx = -w * 0.25f, hy = w * 0.3f;
        p.layer(2);
        for (int i = 0; i < 8; i++) {
            float a0 = TAU * i / 8, a1 = TAU * (i + 0.5f) / 8, a2 = TAU * (i + 1) / 8;
            float x0 = cos(a0) * w, y0 = sin(a0) * w * 1.18f, x1 = cos(a1) * w, y1 = sin(a1) * w * 1.18f, x2 = cos(a2) * w, y2 = sin(a2) * w * 1.18f;
            p.quad(px + bx * hx, py + hy, pz + bz * hx, px + bx * x0, py + y0, pz + bz * x0, px + bx * x1, py + y1, pz + bz * x1, px + bx * x2, py + y2, pz + bz * x2,
                    light, y0 < -0.01f ? dark : plain, y1 < 0 ? dark : plain, y2 < -0.01f ? dark : plain);
        }
        p.layer(4);
        p.sprite(px - bx * w * 0.36f, py + w * 0.5f, pz - bz * w * 0.36f, w * 0.09f, w * 0.19f, 0.5f, argb(0xFFFFFF, 0.75f * alpha));
        float ox = px, oy = py - w * 1.2f;
        for (int k = 1; k <= 3; k++) {
            float qx = px + bx * 0.05f * sin(sway * 3 + k * 1.7f), qy = oy - 0.24f;
            p.line(ox, oy, pz, qx, qy, pz, 0.012f, argb(0xFFFFFF, 0.75f * alpha));
            ox = qx;
            oy = qy;
        }
    }

    // ───────────── 4 · Uderzenie młota ─────────────

    private static void hammerfall(float t) {
        float hitAt = 0.5f, after = t - hitAt, end = 1 - ramp(t, 2.8f, 3.3f);
        // it falls head first, stands in the ground for a moment, swings up over the player and turns to embers
        float fall = ramp(t, 0.05f, hitAt), up = smooth(ramp(t, 0.95f, 1.5f)), melt = ramp(t, 2.05f, 2.95f);
        float hy = after < 0 ? 0.62f + 9.5f * (1 - fall * fall) : 0.62f + 0.1f * (float) Math.exp(-after * 9) * sin(after * 60) + 2.75f * up + 0.08f * sin(t * 4) * up;
        float yaw = (float) Math.atan2(nx, nz) + 0.55f + (after < 0 ? (1 - fall) * 5f : 0) + up * TAU * out(ramp(t, 0.95f, 2.9f)) * 1.25f, scale = 0.92f - 0.22f * up;
        float al = Math.min(1, t * 9) * (1 - ramp(melt, 0.55f, 1f)), px = x, pz = z;
        // it strikes right beside the player, a step back – not on them
        ahead(eyes ? 3.4f : 0.8f);
        x -= rx * (eyes ? 0.8f : 1.35f);
        z -= rz * (eyes ? 0.8f : 1.35f);
        if (al > 0.01f) {
            float over = eyes ? 0 : up, hx = x + (px - x) * over, hz = z + (pz - z) * over;
            p.layer(3);
            hammer(hx, y + hy, hz, scale * (1 - 0.25f * melt), yaw, 0.12f * up, al);
            p.layer(0);
            halo(hx, y + hy + 0.2f, hz, 3f * scale, 0xFF8A1E, (after < 0 ? 0.42f : 0.36f) * al);
        }
        if (after < 0) {
            // the air tears behind it
            p.layer(1);
            for (int i = 0; i < few(26); i++) {
                float a = TAU * h(i, 1), r = 0.35f + 1.05f * h(i, 2), l = (1.4f + 3f * h(i, 3)) * fall, base = hy + 0.6f + 1.4f * h(i, 4);
                p.line(x + cos(a) * r, y + base, z + sin(a) * r, x + cos(a) * r, y + base + l, z + sin(a) * r, 0.05f, 0.01f, argb(i % 3 == 0 ? 0xFFFFFF : 0xFFB04A, 0.7f * fall), 0xFF8A1E);
            }
            // its shadow and the mark where it will land
            p.layer(0);
            p.ringOnGround(x, y + 0.04f, z, 2.2f - 1.1f * fall, 0.12f, argb(0xFFB04A, 0.85f * fall), seg(30));
            p.band(x, y + 0.02f, z, 0, 1.5f, argb(0x000000, 0.45f * fall), 0x000000, seg(22), 0, TAU);
            return;
        }
        // the ground: a crater of light, cracks, waves
        float hot = 1 - ramp(after, 0.6f, 2.3f), flash = 1 - ramp(after, 0, 0.3f);
        p.layer(0);
        p.band(x, y + 0.02f, z, 0, 1.9f, argb(0x1B0D06, 0.7f * end), 0x1B0D06, seg(24), 0, TAU);
        pool(3.4f, 0xFF7A1A, 0.6f * hot * end, 0.024f);
        for (int i = 0; i < few(14); i++) crack(i, TAU * (i + 0.5f * h(i, 31)) / 14, 0.45f, 2.2f + 2.1f * h(i, 32), out(Math.min(1, after / 0.2f)), 0.085f, 0xFFF3C4, 0xFF7A1A, hot * end, (0.35f + 0.9f * flash + 0.25f * h(i, 33)) * hot);
        p.layer(4);
        wave(after, 0.55f, 5.6f, 0.6f, 0xFFE2A0, 1f);
        wave(after - 0.09f, 0.65f, 4.3f, 0.35f, 0xFF9A3C, 0.9f);
        if (flash > 0) {
            p.layer(5);
            halo(x, y + 0.45f, z, 3.4f, 0xFFD27A, 0.8f * flash);
            twinkle(x + nx * 0.8f, y + 0.5f, z + nz * 0.8f, 3.2f * out(1 - flash), 0.35f, 0xFFFFFF, flash);
        }
        // dust rolls out
        p.layer(1);
        for (int i = 0; i < few(26); i++) {
            float f = after / (0.9f + 0.6f * h(i, 41));
            if (f >= 1) continue;
            float a = TAU * (i + h(i, 42)) / 26, r = 0.9f + 3f * out(f) * (0.65f + 0.35f * h(i, 43));
            p.glow(x + cos(a) * r, y + 0.2f + 0.55f * f, z + sin(a) * r, 0.42f + 0.75f * f, i % 2 == 0 ? 0xB99A78 : 0x8E7357, 0.5f * smooth(1 - f));
        }
        // stones fly
        p.layer(2);
        for (int i = 0; i < few(22); i++) {
            float a = TAU * h(i, 51), v = 1.4f + 2.8f * h(i, 52), u = 3.4f + 3.6f * h(i, 53), py = u * after - 5.6f * after * after;
            if (py < 0) continue;
            cube(cos(a) * v * after, 0.1f + py, sin(a) * v * after, 0.05f + 0.08f * h(i, 54), after * 7 + i, after * 5 + i * 2, i % 3 == 0 ? 0xFFB04A : i % 3 == 1 ? 0x7D7F88 : 0x6B4A2E, 1f);
        }
        sparks(54, 60, after, 0, 0.3f, 0, 5.6f, 6.6f, 1.05f, 10f, 0.036f, 0xFFF6CF, 0xFF7A1A);
        // the hammer melts into rising embers
        if (!eyes) {
            x = px;
            z = pz;
        }
        for (int i = 0; i < few(70); i++) {
            float at = 0.75f * h(i, 71), f = ramp(t, 1.95f + at, 2.65f + at);
            if (f <= 0 || f >= 1) continue;
            float a = TAU * h(i, 72) + f * 1.5f, r = 0.95f * (float) Math.sqrt(h(i, 73)) + 0.35f * f, half = 0.05f * (1 - f) + 0.012f;
            p.layer(4);
            p.sprite(x + cos(a) * r, y + 2.7f + 1.5f * h(i, 74) + 1.6f * f, z + sin(a) * r, half, half, a, argb(mix(0xFFF1C2, 0xFF6A14, f), 1 - f));
        }
    }

    /** Our mark, out of voxels: the orange head with its two thicker ends and the brown handle upwards. */
    private static void hammer(float mx, float my, float mz, float k, float yaw, float tilt, float alpha) {
        orient(yaw, tilt, 0);
        float cell = 0.3f * k;
        box(mx, my, mz, 0.62f * k, 0.45f * k, 0.45f * k, 0xF07A24, 0xFFD98A, 0xFFA23A, alpha, cell);
        for (int e = -1; e <= 1; e += 2) {
            float d = 0.86f * k * e;
            box(mx + A[0] * d, my + A[1] * d, mz + A[2] * d, 0.25f * k, 0.6f * k, 0.6f * k, 0xD9561A, 0xFFE596, 0xFFA23A, alpha, cell);
        }
        float a = 1.35f * k;
        box(mx + B[0] * a, my + B[1] * a, mz + B[2] * a, 0.15f * k, 0.9f * k, 0.15f * k, 0x86502C, 0xC08049, 0xC08049, alpha, cell);
        a = 2.5f * k;
        box(mx + B[0] * a, my + B[1] * a, mz + B[2] * a, 0.165f * k, 0.28f * k, 0.165f * k, 0x4A2A16, 0x8A5A38, 0x6E4025, alpha, cell);
    }

    // ───────────── 5 · Meteor ─────────────

    private static void meteor(float t) {
        float land = 0.75f, after = t - land, end = 1 - ramp(t, 2.75f, 3.3f);
        // it comes down slantwise and hits the ground beside the player
        if (eyes) ahead(3.6f);
        float side = 1.75f, across = 6.2f, high = 9.2f, f = ramp(t, 0, land);
        float mx = rx * side, mz = rz * side, px = mx + rx * across * (1 - f), py = 0.42f + high * (1 - f), pz = mz + rz * across * (1 - f);
        float al = Math.min(1, t * 8);
        if (after < 0) {
            float dl = (float) Math.sqrt(across * across + high * high), dx = rx * across / dl, dy = high / dl, dz = rz * across / dl;
            // the burning tail
            int n = few(30), frame = (int) (t * 26) * 31;
            for (int i = n - 1; i >= 0; i--) {
                float g = i / (float) n, d = 0.25f + 5.6f * g * Math.min(1, t * 2.4f), wob = 0.32f * g;
                int c = g < 0.12f ? 0xFFF6CF : g < 0.4f ? mix(0xFFD23E, 0xFF7A1A, (g - 0.12f) / 0.28f) : g < 0.72f ? mix(0xFF7A1A, 0xB3240C, (g - 0.4f) / 0.32f) : mix(0xB3240C, 0x3A2A2A, (g - 0.72f) / 0.28f);
                p.layer(g < 0.4f ? 3 : 1);
                p.glow(x + px + dx * d + s(i + frame, 1) * wob, y + py + dy * d + s(i + frame, 2) * wob, z + pz + dz * d + s(i + frame, 3) * wob, 0.85f * (1 - 0.45f * g), c, 0.85f * (1 - g * 0.75f) * al);
            }
            p.layer(4);
            for (int i = 0; i < few(22); i++) {
                float d = 0.6f + 5f * h(i + frame, 5), w = 0.55f;
                float qx = x + px + dx * d + s(i, 6) * w, qy = y + py + dy * d + s(i, 7) * w, qz = z + pz + dz * d + s(i, 8) * w;
                p.line(qx, qy, qz, qx + dx * 0.7f, qy + dy * 0.7f, qz + dz * 0.7f, 0.035f, 0.005f, argb(0xFFE9A6, 0.95f * al), 0xFF7A1A);
            }
            p.layer(0);
            halo(x + px, y + py, z + pz, 2.3f, 0xFF7A1A, 0.55f * al);
            p.ringOnGround(x + mx, y + 0.04f, z + mz, 1.9f - 1.0f * f, 0.12f, argb(0xFF6A14, 0.9f * f), seg(26));
            p.band(x + mx, y + 0.02f, z + mz, 0, 1.6f, argb(0xFF6A14, 0.3f * f), 0xFF6A14, seg(20), 0, TAU);
            rock(x + px, y + py, z + pz, t * 7, 1, al);
            return;
        }
        rock(x + mx, y + 0.26f, z + mz, 4.1f, 1 - ramp(after, 0.6f, 2f), end);
        // from here on the middle is where it landed
        x += mx;
        z += mz;
        float hot = 1 - ramp(after, 0.5f, 2.2f), flash = 1 - ramp(after, 0, 0.32f);
        p.layer(0);
        p.band(x, y + 0.02f, z, 0, 2.3f, argb(0x120A08, 0.78f * end), 0x120A08, seg(24), 0, TAU);
        pool(4.2f, 0xFF6A14, 0.6f * hot * end, 0.024f);
        for (int i = 0; i < few(10); i++) crack(i + 40, TAU * (i + 0.5f * h(i, 31)) / 10, 0.5f, 1.8f + 1.5f * h(i, 32), out(Math.min(1, after / 0.2f)), 0.07f, 0xFFE9A6, 0xFF5A0A, hot * end, 0.4f * hot);
        p.layer(4);
        wave(after, 0.6f, 5.4f, 0.55f, 0xFFD9A0, 1f);
        wave(after - 0.1f, 0.6f, 3.8f, 0.35f, 0xFF7A1A, 0.85f);
        // the blast: a crown of fire that turns to smoke
        for (int i = 0; i < few(40); i++) {
            float g = after / (0.5f + 0.65f * h(i, 11));
            if (g >= 1) continue;
            float a = TAU * h(i, 12), e = 0.15f + 0.85f * h(i, 13), v = (1.1f + 1.75f * h(i, 14)) * out(g);
            int c = g < 0.18f ? mix(0xFFFBE6, 0xFFD23E, g / 0.18f) : g < 0.45f ? mix(0xFFD23E, 0xFF6A14, (g - 0.18f) / 0.27f) : g < 0.7f ? mix(0xFF6A14, 0x9C200A, (g - 0.45f) / 0.25f) : mix(0x9C200A, 0x3B3434, (g - 0.7f) / 0.3f);
            p.layer(2 + i % 2);
            p.glow(x + cos(a) * v * (1.15f - 0.5f * e), y + 0.25f + v * e * 1.15f, z + sin(a) * v * (1.15f - 0.5f * e), 0.5f + 0.65f * g, c, 0.9f * smooth(1 - g));
        }
        p.layer(5);
        if (flash > 0) {
            halo(x, y + 0.5f, z, 3.8f, 0xFFE3A0, 0.85f * flash);
            twinkle(x, y + 0.6f, z, 3.4f * out(1 - flash), 0.2f, 0xFFFFFF, flash);
        }
        p.layer(1);
        for (int i = 0; i < few(14); i++) {
            float g = ramp(after, 0.25f + 0.07f * i, 1.7f + 0.07f * i);
            if (g <= 0 || g >= 1) continue;
            p.glow(x + s(i, 21) * 0.7f, y + 0.6f + 2.9f * out(g), z + s(i, 22) * 0.7f, 0.5f + 0.8f * g, 0x4C4646, 0.5f * smooth(1 - g) * Math.min(1, g * 6));
        }
        p.layer(3);
        for (int i = 0; i < few(20); i++) {
            float a = TAU * h(i, 51), v = 1.6f + 2.9f * h(i, 52), u = 3.6f + 3.9f * h(i, 53), qy = u * after - 5.4f * after * after;
            if (qy < 0) continue;
            cube(cos(a) * v * after, 0.1f + qy, sin(a) * v * after, 0.05f + 0.07f * h(i, 54), after * 8 + i, after * 6 + i * 2, i % 2 == 0 ? 0xFF7A1A : 0x4A3A34, 1f);
        }
        sparks(56, 60, after, 0, 0.3f, 0, 6f, 7f, 1.2f, 9f, 0.036f, 0xFFF6CF, 0xFF5A0A);
    }

    /** The burning stone: a lump of dark blocks with fire between them. */
    private static void rock(float mx, float my, float mz, float turn, float heat, float alpha) {
        if (alpha <= 0.01f) return;
        p.layer(2);
        halo(mx, my, mz, 1.15f, 0xFF9A2E, 0.85f * heat * alpha);
        orient(turn, turn * 0.7f, 0);
        p.layer(3);
        int stone = mix(0x33262A, 0x5E2A1A, heat), hot = mix(0x3B2C2A, 0xFFB52E, heat);
        box(mx, my, mz, 0.34f, 0.34f, 0.34f, hot, hot, mix(hot, 0xFF6A14, 0.4f * heat), alpha, 0);
        for (int i = 0; i < 12; i++) {
            // a lump on the middle of each of the cube's twelve edges
            float one = (i & 1) == 0 ? 0.27f : -0.27f, two = (i & 2) == 0 ? 0.27f : -0.27f;
            float ea = i < 4 ? 0 : one, eb = i < 4 ? one : i < 8 ? 0 : two, ec = i < 8 ? two : 0;
            float half = 0.13f + 0.05f * Show.hash(i, 77);
            box(mx + A[0] * ea + B[0] * eb + C[0] * ec, my + A[1] * ea + B[1] * eb + C[1] * ec, mz + A[2] * ea + B[2] * eb + C[2] * ec, half, half, half,
                    stone, mix(stone, 0xFFFFFF, 0.12f), mix(stone, 0x000000, 0.15f), alpha, 0);
        }
    }

    // ───────────── 6 · Dym ninja ─────────────

    private static void smoke(float t) {
        float after = t - 0.08f;
        // the bomb drops and bursts
        if (after < 0) {
            p.layer(3);
            cube(0, 1.2f * (1 - t / 0.08f) + 0.1f, 0, 0.09f, t * 9, t * 7, 0x2B2B38, 1f);
            return;
        }
        float flash = 1 - ramp(after, 0, 0.2f);
        p.layer(5);
        if (flash > 0) {
            halo(x, y + 0.6f, z, 2.7f, 0xC9B6FF, 0.9f * flash);
            twinkle(x, y + 0.7f, z, 2.6f * out(1 - flash), 0.3f, 0xFFFFFF, flash);
        }
        p.layer(0);
        pool(3.6f, 0x6C4BFF, 0.4f * (1 - ramp(after, 0.2f, 1.8f)), 0.02f);
        // thick smoke: dark balls with a lit upper edge, rolling outwards and up
        int n = few(64);
        for (int i = 0; i < n; i++) {
            float born = i < n / 2 ? 0 : 0.5f * h(i, 1), f = (after - born) / (1.35f + 1.2f * h(i, 2));
            if (f <= 0 || f >= 1) continue;
            float a = TAU * h(i, 3) + 0.7f * f, far = (0.35f + 1.65f * (float) Math.sqrt(h(i, 4))) * out(Math.min(1, f * 1.7f));
            float py = 0.25f + 2.05f * h(i, 5) * out(Math.min(1, f * 1.5f)) + 0.7f * f, size = 0.4f + 0.75f * out(f), al = smooth(Math.min(1, (1 - f) * 1.45f)) * Math.min(1, f * 14) * (eyes ? 0.4f : 1f);
            float px = x + cos(a) * far, pz = z + sin(a) * far;
            p.layer(1);
            p.glow(px, y + py, pz, size, mix(0x221C3A, 0x544A7C, h(i, 6)), 0.86f * al);
            p.layer(2);
            p.glow(px - rx * size * 0.2f, y + py + size * 0.3f, pz - rz * size * 0.2f, size * 0.55f, mix(0x9A83E0, 0xE6DEFF, h(i, 7)), 0.5f * al);
        }
        // blades of light cut through it
        slash(after - 0.46f, 0.55f, 1.55f, 0xF4EDFF, 0x8F6BFF);
        slash(after - 0.64f, -0.75f, 1.75f, 0xFFF0F4, 0xFF4D7A);
        slash(after - 0.84f, 0.1f, 1.95f, 0xF4EDFF, 0x8F6BFF);
        // stars of light fly out in curves
        for (int i = 0; i < few(8); i++) {
            float g = (after - 0.4f - 0.045f * i) / 1.05f;
            if (g <= 0 || g >= 1) continue;
            float al = Math.min(1, (1 - g) * 3);
            int c = i % 2 == 0 ? 0xB79BFF : 0xFF6A92;
            for (int k = 5; k >= 0; k--) {
                float q = g - k * 0.03f;
                if (q <= 0) continue;
                float a = TAU * i / 8 + 1.5f * q, r = 0.6f + 3.4f * out(q), py = 1.15f + 0.45f * sin(i * 2f) + 0.5f * sin(q * 3.1f);
                float px = x + cos(a) * r, pz = z + sin(a) * r;
                p.layer(3);
                if (k > 0) p.glow(px, y + py, pz, 0.2f - 0.025f * k, c, 0.42f * al * (1 - k / 6f));
                else shuriken(px, y + py, pz, 0.27f, t * 22 + i, c, al);
            }
        }
        // sparks of the bomb
        sparks(30, 60, after, 0, 0.3f, 0, 4.4f, 4.6f, 0.75f, 9f, 0.028f, 0xFFFFFF, 0x9A7BFF);
    }

    /** A crescent of light: a cut across the picture, `tilt` its slope. */
    private static void slash(float t, float tilt, float radius, int core, int glow) {
        if (t < 0 || t > 0.42f) return;
        float f = t / 0.42f, head = out(Math.min(1, f * 2.2f)), tail = smooth(ramp(f, 0.25f, 1f)), al = 1 - f * f;
        int n = 18;
        float c = cos(tilt), sn = sin(tilt);
        for (int i = 0; i < n; i++) {
            float g0 = i / (float) n, g1 = (i + 1) / (float) n;
            if (g1 > head || g0 < tail * 0.8f) continue;
            float a0 = -1.35f + 2.7f * g0, a1 = -1.35f + 2.7f * g1, w0 = 0.62f * sin(g0 * 3.14f), w1 = 0.62f * sin(g1 * 3.14f);
            p.layer(4);
            arc(a0, a1, radius, radius - w0, radius - w1, c, sn, argb(glow, 0.75f * al), glow & 0xFFFFFF);
            p.layer(6);
            arc(a0, a1, radius + 0.02f, radius - w0 * 0.35f, radius - w1 * 0.35f, c, sn, argb(core, al), argb(core, 0.65f * al));
        }
    }

    /** A piece of a crescent, in front of the player: from angle a0 to a1, outside at `r`, inside at i0 and i1. */
    private static void arc(float a0, float a1, float r, float i0, float i1, float c, float sn, int outer, int inner) {
        float ox = x + lx * 1.3f, oy = y + 0.7f, oz = z + lz * 1.3f;
        float x0 = sin(a0) * r, y0 = cos(a0) * r * 0.55f, x1 = sin(a1) * r, y1 = cos(a1) * r * 0.55f, x2 = sin(a1) * i1, y2 = cos(a1) * i1 * 0.55f, x3 = sin(a0) * i0, y3 = cos(a0) * i0 * 0.55f;
        float u0 = x0 * c - y0 * sn, u1 = x1 * c - y1 * sn, u2 = x2 * c - y2 * sn, u3 = x3 * c - y3 * sn;
        p.quad(ox + bx * u0, oy + x0 * sn + y0 * c, oz + bz * u0, ox + bx * u1, oy + x1 * sn + y1 * c, oz + bz * u1,
                ox + bx * u2, oy + x2 * sn + y2 * c, oz + bz * u2, ox + bx * u3, oy + x3 * sn + y3 * c, oz + bz * u3, outer, outer, inner, inner);
    }

    private static void shuriken(float px, float py, float pz, float size, float rot, int rgb, float alpha) {
        p.layer(4);
        p.glow(px, py, pz, size * 1.9f, rgb, 0.6f * alpha);
        p.layer(5);
        float b = size * 0.42f;
        for (int k = 0; k < 4; k++) {
            float a = rot + k * TAU / 4, c = cos(a) * size, n = sin(a) * size, c2 = cos(a + 0.62f) * b, n2 = sin(a + 0.62f) * b, c3 = cos(a - 0.62f) * b, n3 = sin(a - 0.62f) * b;
            p.quad(px + p.rx * c + p.ux * n, py + p.ry * c + p.uy * n, pz + p.rz * c + p.uz * n, px + p.rx * c2 + p.ux * n2, py + p.ry * c2 + p.uy * n2, pz + p.rz * c2 + p.uz * n2,
                    px, py, pz, px + p.rx * c3 + p.ux * n3, py + p.ry * c3 + p.uy * n3, pz + p.rz * c3 + p.uz * n3,
                    argb(0xFFFFFF, alpha), argb(mix(rgb, 0xFFFFFF, 0.6f), alpha), argb(mix(rgb, 0x000000, 0.2f), alpha), argb(rgb, alpha));
        }
    }

    // ───────────── 7 · Promień z nieba ─────────────

    private static void beam(float t) {
        float open = ramp(t, 0, 0.12f), wide = 0.08f + 0.92f * back(ramp(t, 0.22f, 0.6f)), shut = 1 - smooth(ramp(t, 2.5f, 3.1f)), end = 1 - ramp(t, 2.9f, 3.4f);
        float w = wide * (0.25f + 0.75f * shut), al = open * shut;
        float top = 20f, foot = t < 0.14f ? top * (1 - t / 0.14f) : 0;
        // the pillar: three layers of light that narrow and thin out upwards
        if (eyes) {
            // from inside: a thin wall of light all round
            p.wall(x, y, z, 2.6f * w, 9f, argb(0xFFD27A, 0.3f * al), seg(24));
        } else {
            pillar(foot, top, 2.3f * w, 0xFFB52E, 0.34f * al, 0);
            pillar(foot, top, 1.25f * w, 0xFFE08A, 0.55f * al, 1);
            pillar(foot, top, 0.5f * w * (1 + 0.08f * sin(t * 13)), 0xFFFFFF, 0.8f * al, 2);
        }
        for (int i = 0; i < few(12); i++) {
            // thin threads of light run up inside
            float off = s(i, 1) * 1.15f * w, run = t * (2.4f + 2 * h(i, 2)) + h(i, 3) * 6, base = run % 6f - 1f;
            p.layer(3);
            p.line(x + bx * off, y + Math.max(0, base), z + bz * off, x + bx * off, y + base + 2.2f, z + bz * off, 0.03f, 0.01f, argb(0xFFF6D8, 0.7f * al * Math.min(1, base + 1)), 0xFFF6D8);
        }
        // the sign on the ground: two rings, a turning star, rays
        float sign = out(ramp(t, 0.2f, 0.65f)) * end;
        p.layer(0);
        pool(4.4f, 0xFFC04A, 0.6f * Math.max(sign, open) * end, 0.02f);
        p.layer(2);
        p.ringOnGround(x, y + 0.04f, z, 2.05f * sign, 0.14f, argb(0xFFDE8A, 0.95f * sign), seg(40));
        p.ringOnGround(x, y + 0.04f, z, 1.55f * sign, 0.07f, argb(0xFFF6D8, 0.9f * sign), seg(34));
        int star = argb(0xFFE9A6, 0.9f * sign);
        for (int i = 0; i < 8; i++) {
            float a0 = t * (i < 4 ? 0.9f : -0.9f) + TAU * i / 4 + (i < 4 ? 0 : TAU / 8), a1 = a0 + TAU / 4, r = 1.55f * sign;
            strip(cos(a0) * r, sin(a0) * r, cos(a1) * r, sin(a1) * r, 0.045f, 0.06f, 0.06f, star, star);
        }
        for (int i = 0; i < 12; i++) {
            float a = -t * 0.5f + TAU * i / 12, r = 2.2f * sign, far = r + 0.55f + 0.35f * (i % 2);
            strip(cos(a) * r, sin(a) * r, cos(a) * far, sin(a) * far, 0.045f, 0.07f, 0.01f, argb(0xFFDE8A, 0.85f * sign), argb(0xFFDE8A, 0));
        }
        // rings climb the pillar
        for (int i = 0; i < 5; i++) {
            float f = (t - 0.35f) * 0.62f - i * 0.2f;
            if (f <= 0 || f >= 1.35f) continue;
            float py = 5.6f * f, r = (1.7f - 0.35f * f) * w, a = Math.min(1, f * 6) * (1 - ramp(f, 0.8f, 1.35f)) * shut;
            p.layer(3);
            p.band(x, y + py, z, r * 0.8f, r, 0xFFD27A, argb(0xFFF1C2, a), seg(28), 0, TAU);
            p.band(x, y + py, z, r, r * 1.12f, argb(0xFFF1C2, a), 0xFFD27A, seg(28), 0, TAU);
            p.wall(x, y + py, z, r, 0.35f, argb(0xFFD27A, 0.55f * a), seg(24));
        }
        // feathers sink slowly, swaying
        for (int i = 0; i < few(16); i++) {
            float a = t - 0.45f - 0.05f * i;
            if (a <= 0) continue;
            float py = Math.max(0.05f, 4.9f + 0.6f * h(i, 11) - (1.25f + 0.55f * h(i, 12)) * a), ang = TAU * i / 16 + 0.35f * a, r = 0.95f + 1.15f * h(i, 13), sw = sin(a * 2.6f + i * 2);
            feather(x + cos(ang) * r + bx * 0.3f * sw, y + py, z + sin(ang) * r + bz * 0.3f * sw, 0.42f, 0.55f * sw + (i % 2 == 0 ? 0.5f : -0.5f), Math.min(1, a * 4) * end);
        }
        // motes rise
        for (int i = 0; i < few(48); i++) {
            float f = t * (0.4f + 0.45f * h(i, 21)) + h(i, 22);
            f -= (float) Math.floor(f);
            float ang = TAU * h(i, 23) + f * 2, r = (0.35f + 1.5f * h(i, 24)) * Math.max(0.3f, w), size = 0.022f + 0.03f * h(i, 25);
            p.layer(4);
            p.sprite(x + cos(ang) * r, y + 4.6f * f, z + sin(ang) * r, size, size, TAU / 8, argb(i % 3 == 0 ? 0xFFFFFF : 0xFFE08A, al * Math.min(1, f * 8) * (1 - f)));
        }
        float flash = 1 - ramp(t, 0.12f, 0.5f);
        p.layer(5);
        if (t > 0.12f && flash > 0) halo(x, y + 0.6f, z, 3.6f, 0xFFF1C2, 0.75f * flash);
        wave(t - 0.12f, 0.6f, 4.6f, 0.45f, 0xFFE9A6, 0.95f);
        for (int i = 0; i < 5; i++) twinkle(x + s(i, 31) * 1.7f, y + 0.8f + 3f * h(i, 32), z + s(i, 33) * 1.7f, 0.4f * Math.max(0, sin(t * 5 + i * 1.9f)), 0, 0xFFFFFF, al);
    }

    private static void pillar(float foot, float top, float half, int rgb, float alpha, int layer) {
        int full = argb(rgb, alpha), none = rgb & 0xFFFFFF, mid = argb(rgb, alpha * 0.75f);
        p.layer(layer);
        float m = Math.max(foot, 7f);
        for (int side = -1; side <= 1; side += 2) {
            float ex = bx * half * side, ez = bz * half * side;
            if (foot < m) p.quad(x, y + foot, z, x + ex, y + foot, z + ez, x + ex * 0.92f, y + m, z + ez * 0.92f, x, y + m, z, full, none, none, mid);
            p.quad(x, y + m, z, x + ex * 0.92f, y + m, z + ez * 0.92f, x + ex * 0.7f, y + top, z + ez * 0.7f, x, y + top, z, mid, none, none, none);
        }
    }

    private static void feather(float px, float py, float pz, float size, float tilt, float alpha) {
        if (alpha <= 0.02f) return;
        float c = cos(tilt), n = sin(tilt), ax = bx * c, ay = n, az = bz * c, ux = -bx * n, uy = c, uz = -bz * n;
        p.layer(3);
        p.glow(px, py, pz, size * 0.9f, 0xFFE08A, 0.38f * alpha);
        // two vanes that curl round the shaft, the lower one shorter
        p.layer(4);
        kite(px + ux * 0.03f, py + uy * 0.03f, pz + uz * 0.03f, ax + ux * 0.22f, ay + uy * 0.22f, az + uz * 0.22f, ux, uy, uz, size * 0.75f, size * 0.55f, size * 0.15f,
                argb(0xFFFFFF, alpha), argb(0xFFF6DC, 0.98f * alpha), argb(0xFFE3A0, 0.9f * alpha));
        kite(px - ux * 0.02f, py - uy * 0.02f, pz - uz * 0.02f, ax + ux * 0.1f, ay + uy * 0.1f, az + uz * 0.1f, ux, uy, uz, size * 0.55f, size * 0.5f, size * 0.1f,
                argb(0xFFF1C2, alpha), argb(0xFFDE9A, 0.95f * alpha), argb(0xF0B848, 0.85f * alpha));
        p.layer(5);
        p.line(px - ax * size * 0.85f, py - ay * size * 0.85f, pz - az * size * 0.85f, px + ax * size * 0.6f + ux * 0.06f, py + ay * size * 0.6f + uy * 0.06f, pz + az * size * 0.6f + uz * 0.06f, 0.014f, argb(0xC98A2A, alpha));
    }

    // ───────────── 8 · Wir płatków ─────────────

    private static void blossom(float t) {
        float end = 1 - ramp(t, 3f, 3.6f), whirl = smooth(ramp(t, 0, 0.5f)), burst = ramp(t, 2.15f, 2.75f);
        p.layer(0);
        pool(3.8f, 0xFF9EC9, 0.42f * whirl * end, 0.02f);
        // ribbons of soft light wind upwards
        for (int k = 0; k < 3; k++) {
            float ox = 0, oy = 0, oz = 0;
            int n = 30;
            for (int i = 0; i <= n; i++) {
                float f = i / (float) n, shown = ramp(t, 0.1f + 0.9f * f, 0.35f + 0.9f * f) * (1 - burst), a = TAU * k / 3 + f * 5.6f - t * 3.4f, r = 0.95f + 0.85f * f + 1.2f * burst;
                float qx = x + cos(a) * r, qy = y + 0.1f + 4.1f * f, qz = z + sin(a) * r;
                if (i > 0 && shown > 0.02f) {
                    p.layer(1);
                    p.line(ox, oy, oz, qx, qy, qz, 0.24f, argb(k == 1 ? 0xFFFFFF : 0xFF8FC2, 0.5f * shown * (1 - 0.7f * f)));
                    p.layer(2);
                    p.line(ox, oy, oz, qx, qy, qz, 0.045f, argb(0xFFF0F7, 0.9f * shown * (1 - 0.7f * f)));
                }
                ox = qx;
                oy = qy;
                oz = qz;
            }
        }
        // the petals ride the whirl, then burst out and sink
        for (int i = 0; i < few(270); i++) {
            float born = 0.75f * h(i, 1), a = t - born;
            if (a <= 0) continue;
            float lift = (0.3f + 0.35f * h(i, 2)) * Math.min(a, 2.15f - born) + h(i, 3) * 0.72f;
            float f = lift - (float) Math.floor(lift), py = 0.12f + 4.3f * f, r = (0.7f + 1.15f * f + 0.55f * s(i, 4)) * (0.35f + 0.65f * whirl), ang = TAU * h(i, 5) - 3.4f * t * (1.25f - 0.45f * f) * (0.8f + 0.4f * h(i, 6));
            float fade = Math.min(1, f * 9) * Math.min(1, (1 - f) * 7);
            if (burst > 0) {
                float b = t - 2.15f;
                r += out(burst) * (0.7f + 1.9f * h(i, 7));
                py = Math.max(0.04f, py + 0.5f * out(burst) - 1.5f * b * b * (0.55f + 0.6f * h(i, 8)));
            }
            petal(x + cos(ang) * r, y + py, z + sin(ang) * r, 0.085f + 0.06f * h(i, 10), t * (3 + 4 * h(i, 9)) + i, i * 1.7f, i % 4, fade * end * Math.min(1, a * 5));
        }
        // whole flowers open between them
        for (int i = 0; i < few(9); i++) {
            float a = t - 0.45f - 0.13f * i;
            if (a <= 0) continue;
            float open = back(Math.min(1, a / 0.4f)), ang = TAU * i / 9f * 2 - t * 1.6f, r = 1.3f + 0.3f * (i % 3) + 1.4f * out(burst), py = 0.55f + 3f * h(i, 21) + 0.12f * sin(t * 3 + i);
            flower(x + cos(ang) * r, y + py, z + sin(ang) * r, (0.21f + 0.07f * h(i, 22)) * open, t * 0.8f + i, end * (1 - 0.3f * burst));
        }
        if (t > 0.3f) for (int i = 0; i < few(24); i++) {
            float blink = sin(t * 5 + i * 2.1f);
            if (blink < 0.5f) continue;
            p.layer(5);
            twinkle(x + s(i, 31) * 2.2f, y + 0.4f + 3.8f * h(i, 32), z + s(i, 33) * 2.2f, 0.16f * blink, 0.4f, 0xFFF0F7, end * blink);
        }
        p.layer(1);
        wave(t - 2.15f, 0.7f, 4f, 0.5f, 0xFFB7D6, 0.8f);
    }

    private static final int[] PETALS = {0xFFB7D6, 0xFF9AC6, 0xFFD9EA, 0xFF7FB6};

    private static void petal(float px, float py, float pz, float size, float spin, float lean, int shade, float alpha) {
        if (alpha <= 0.02f) return;
        // a petal tumbles: it narrows and widens as it turns
        float c = cos(spin), n = sin(spin), w = 0.3f + 0.55f * Math.abs(cos(spin * 0.7f + lean));
        int rgb = PETALS[shade];
        p.layer(3);
        kite(px, py, pz, p.rx * c + p.ux * n, p.ry * c + p.uy * n, p.rz * c + p.uz * n, -p.rx * n + p.ux * c, -p.ry * n + p.uy * c, -p.rz * n + p.uz * c,
                size * 0.8f, size * 1.25f, size * w, argb(mix(rgb, 0xFFFFFF, 0.75f), alpha), argb(rgb, alpha), argb(mix(rgb, 0xD6457F, 0.6f), alpha));
    }

    private static void flower(float px, float py, float pz, float size, float turn, float alpha) {
        p.layer(2);
        p.glow(px, py, pz, size * 2.3f, 0xFF8FC2, 0.4f * alpha);
        p.layer(4);
        for (int k = 0; k < 5; k++) {
            float a = turn + TAU * k / 5, c = cos(a), n = sin(a), d = size * 0.62f;
            float ax = p.rx * c + p.ux * n, ay = p.ry * c + p.uy * n, az = p.rz * c + p.uz * n;
            kite(px + ax * d, py + ay * d, pz + az * d, ax, ay, az, -p.rx * n + p.ux * c, -p.ry * n + p.uy * c, -p.rz * n + p.uz * c, size * 0.55f, size * 0.62f, size * 0.42f,
                    argb(0xFFFFFF, alpha), argb(0xFFC4DE, alpha), argb(0xE85A98, alpha));
        }
        p.layer(5);
        p.sprite(px, py, pz, size * 0.17f, size * 0.17f, turn, argb(0xFFD23E, alpha));
    }

    // ───────────── 9 · Lodowy wybuch ─────────────

    private static final int OUTER = 10, CRYSTALS = 17;

    /** Which way crystal i of the two crowns stands. */
    private static float crystalAngle(int i) {
        return i < OUTER ? TAU * (i + 0.35f * s(i, 1)) / OUTER : TAU * (i - OUTER + 0.4f * h(i, 1)) / (CRYSTALS - OUTER) + 0.3f;
    }

    private static void iceburst(float t) {
        float after = t - 1.7f, end = 1 - ramp(t, 2.8f, 3.3f), cold = ramp(t, 0, 0.25f) * end;
        p.layer(0);
        pool(4.2f, 0x7FD8FF, 0.5f * cold, 0.02f);
        p.band(x, y + 0.024f, z, 0, 2.7f, argb(0xE9F9FF, 0.55f * cold), 0xBFEBFF, seg(26), 0, TAU);
        // a snow crystal grows over the ground
        float grow = out(ramp(t, 0.02f, 0.4f)) * 3.1f;
        p.layer(2);
        for (int i = 0; i < 6; i++) {
            float a = TAU * i / 6 + 0.26f, cx = cos(a), cz = sin(a);
            strip(0, 0, cx * grow, cz * grow, 0.04f, 0.075f, 0.02f, argb(0xFFFFFF, 0.95f * cold), argb(0xA9E6FF, 0.6f * cold));
            for (int k = 1; k <= 3; k++) {
                float at = grow * (0.24f + 0.22f * k), l = grow * (0.34f - 0.075f * k);
                for (int d = -1; d <= 1; d += 2) strip(cx * at, cz * at, cx * at + cos(a + d * 0.95f) * l, cz * at + sin(a + d * 0.95f) * l, 0.04f, 0.05f, 0.012f, argb(0xF2FCFF, 0.9f * cold), argb(0xA9E6FF, 0.35f * cold));
            }
        }
        if (after < 0) {
            // two crowns of crystals burst out of the ground, leaning away
            for (int i = 0; i < CRYSTALS; i++) {
                boolean outer = i < OUTER;
                float a = crystalAngle(i), grown = back(ramp(t, 0.12f + 0.012f * i, 0.4f + 0.012f * i)), r = outer ? 1.7f + 0.3f * h(i, 2) : 1.02f + 0.12f * h(i, 2);
                float len = (outer ? 1.25f + 0.75f * h(i, 3) : 1.95f + 0.95f * h(i, 3)) * grown, lean = outer ? 0.62f + 0.18f * h(i, 4) : 0.24f + 0.12f * h(i, 4);
                float shiver = t > 1.5f ? 0.025f * sin(t * 90 + i) : 0;
                crystal(cos(a) * r + shiver, sin(a) * r, a, lean, len, outer ? 0.2f + 0.06f * h(i, 5) : 0.24f + 0.07f * h(i, 5), i, (t - 0.6f) * 1.6f % 1.3f);
            }
        } else {
            // they break: splinters fly, turning
            p.layer(3);
            for (int i = 0; i < few(150); i++) {
                int of = i % CRYSTALS;
                boolean outer = of < OUTER;
                float f = after / (0.75f + 0.6f * h(i, 14));
                if (f >= 1) continue;
                float a = crystalAngle(of), along = h(i, 11) * (outer ? 1.6f : 2.4f), lean = outer ? 0.7f : 0.3f;
                float r = (outer ? 1.85f : 1.08f) + along * sin(lean), v = 1.1f + 2.8f * h(i, 12), u = 1.2f + 3f * h(i, 13), b = a + s(i, 15) * 0.7f;
                float qx = cos(a) * r + cos(b) * v * after, qz = sin(a) * r + sin(b) * v * after, qy = Math.max(0.04f, along * cos(lean) + u * after - 4.6f * after * after);
                float spin = i + after * (5 + 6 * h(i, 16)), size = (0.07f + 0.13f * h(i, 17)) * (1 - 0.4f * f), c = cos(spin), n = sin(spin), w = 0.25f + 0.3f * Math.abs(sin(spin * 1.3f)), al = 1 - f * f;
                kite(x + qx, y + qy, z + qz, p.rx * c + p.ux * n, p.ry * c + p.uy * n, p.rz * c + p.uz * n, -p.rx * n + p.ux * c, -p.ry * n + p.uy * c, -p.rz * n + p.uz * c,
                        size * 1.3f, size * 0.7f, size * w, argb(0xFFFFFF, al), argb(0x9FE2FF, 0.95f * al), argb(0x3E9BE8, 0.9f * al));
            }
            p.layer(5);
            halo(x, y + 1.2f, z, 3.4f, 0xE3F7FF, 0.75f * (1 - ramp(after, 0, 0.25f)));
            p.layer(2);
            wave(after, 0.55f, 4.8f, 0.5f, 0xC9F0FF, 0.95f);
        }
        p.layer(4);
        wave(t - 0.12f, 0.5f, 4.6f, 0.45f, 0xE3F7FF, 0.95f);
        // cold mist rolls low
        p.layer(1);
        for (int i = 0; i < few(18); i++) {
            float f = ramp(t, 0.1f + 0.05f * i, 1.9f + 0.05f * i);
            if (f <= 0 || f >= 1) continue;
            float a = TAU * i / 18 + 0.4f * f, r = 0.9f + 2.1f * out(f);
            p.glow(x + cos(a) * r, y + 0.22f + 0.15f * h(i, 21), z + sin(a) * r, 0.7f + 0.5f * f, 0xDDF5FF, 0.36f * smooth(1 - f) * Math.min(1, f * 8));
        }
        // snow and glints
        p.layer(4);
        for (int i = 0; i < few(60); i++) {
            float f = t * (0.35f + 0.25f * h(i, 31)) + h(i, 32);
            f -= (float) Math.floor(f);
            float a = TAU * h(i, 33) + f, r = 0.5f + 2.3f * h(i, 34), size = 0.02f + 0.025f * h(i, 35);
            p.sprite(x + cos(a) * r + 0.2f * sin(t * 2 + i), y + 4.2f * (1 - f), z + sin(a) * r, size, size, t + i, argb(0xFFFFFF, 0.95f * cold * Math.min(1, f * 6) * Math.min(1, (1 - f) * 6)));
        }
        p.layer(5);
        if (t > 0.35f) for (int i = 0; i < few(13); i++) {
            float blink = sin(t * 6 + i * 2.4f);
            if (blink > 0.4f) twinkle(x + s(i, 41) * 2f, y + 0.5f + 2.2f * h(i, 42), z + s(i, 43) * 2f, 0.4f * blink, 0, 0xFFFFFF, end * blink);
        }
    }

    /** One ice crystal: a leaning six-sided spike with a pointed end, its sides lit differently, the far ones showing through. */
    private static void crystal(float ox, float oz, float a, float lean, float len, float thick, int key, float glint) {
        if (len <= 0.02f) return;
        float dx = cos(a) * sin(lean), dy = cos(lean), dz = sin(a) * sin(lean), ex = -sin(a), ez = cos(a);
        // across the crystal: e (level) and e × d
        float fx = -ez * dy, fy = ez * dx - ex * dz, fz = ex * dy;
        float bx = x + ox, by = y - 0.05f, bz = z + oz, neck = len * 0.7f, k = 0.86f;
        float nxx = bx + dx * neck, nyy = by + dy * neck, nzz = bz + dz * neck, tx = bx + dx * len, ty = by + dy * len, tz = bz + dz * len;
        float px = 0, py = 0, pz = 0;
        for (int i = 0; i <= 6; i++) {
            float w = TAU * i / 6 + key, c = cos(w) * thick, n = sin(w) * thick;
            float qx = ex * c + fx * n, qy = fy * n, qz = ez * c + fz * n;
            if (i > 0) {
                float mx = (px + qx) * 0.5f, my = (py + qy) * 0.5f, mz = (pz + qz) * 0.5f;
                boolean front = mx * (bx + mx) + my * (by + my) + mz * (bz + mz) < 0;
                float lit = Show.hash(i + key * 7, 81), al = front ? 0.88f : 0.6f;
                int body = mix(0x2F8FE0, 0xBDEBFF, front ? 0.35f + 0.65f * lit : 0.3f * lit);
                float run = Math.max(0, 1 - Math.abs(glint - 0.12f * (key % 5)) * 5);
                body = mix(body, 0xFFFFFF, 0.6f * run);
                int foot = argb(mix(body, 0x1660B0, 0.45f), al), up = argb(body, al), tip = argb(mix(body, 0xFFFFFF, front ? 0.65f : 0.3f), al), end = argb(0xFFFFFF, al);
                p.layer(front ? 3 : 1);
                p.quad(bx + px, by + py, bz + pz, bx + qx, by + qy, bz + qz, nxx + qx * k, nyy + qy * k, nzz + qz * k, nxx + px * k, nyy + py * k, nzz + pz * k, foot, foot, up, up);
                p.quad(nxx + px * k, nyy + py * k, nzz + pz * k, nxx + qx * k, nyy + qy * k, nzz + qz * k, tx, ty, tz, tx, ty, tz, tip, tip, end, end);
                if (front) {
                    p.layer(4);
                    p.line(bx + px, by + py, bz + pz, nxx + px * k, nyy + py * k, nzz + pz * k, 0.018f, argb(0xFFFFFF, 0.8f));
                }
            }
            px = qx;
            py = qy;
            pz = qz;
        }
    }

    // ───────────── 10 · Słup ognia ─────────────

    private static int flame(float f) {
        return f < 0.18f ? mix(0xFFFBE0, 0xFFDF5A, f / 0.18f) : f < 0.45f ? mix(0xFFDF5A, 0xFF8A1E, (f - 0.18f) / 0.27f) : f < 0.75f ? mix(0xFF8A1E, 0xE0300C, (f - 0.45f) / 0.3f) : mix(0xE0300C, 0x4A1410, (f - 0.75f) / 0.25f);
    }

    private static void firepillar(float t) {
        float rise = out(ramp(t, 0.05f, 0.6f)), die = smooth(ramp(t, 2.45f, 3.1f)), end = 1 - ramp(t, 2.7f, 3.3f), pow = rise * (1 - die), height = 5.4f * rise;
        p.layer(0);
        p.band(x, y + 0.02f, z, 0, 2.2f, argb(0x140805, 0.72f * Math.min(1, t * 5) * end), 0x140805, seg(24), 0, TAU);
        pool(4.6f, 0xFF6A14, 0.62f * pow, 0.024f);
        halo(x, y + 1.9f, z, 3.6f * (0.9f + 0.06f * sin(t * 21)), 0xFF7A1A, 0.42f * pow);
        // two bands of fire wind up round the player
        for (int k = 0; k < 2; k++) {
            float ox = 0, oy = 0, oz = 0;
            int n = 40;
            for (int i = 0; i <= n; i++) {
                float f = i / (float) n, a = TAU * k / 2 + f * 9.5f - t * 6.5f, r = 1.02f + 0.3f * f + 0.07f * sin(t * 15 + i), qx = x + cos(a) * r, qy = y + 0.05f + height * f, qz = z + sin(a) * r;
                float al = pow * (1 - f * f);
                if (i > 0) {
                    p.layer(1);
                    p.line(ox, oy, oz, qx, qy, qz, 0.42f, argb(mix(0xFF9A1E, 0xE0300C, f), 0.8f * al));
                    p.layer(3);
                    p.line(ox, oy, oz, qx, qy, qz, 0.13f, argb(mix(0xFFFBE0, 0xFFB52E, f), al));
                    // tongues lick up off the band
                    if (i % 2 == 0) {
                        float len = 0.35f + 0.6f * h(i + k * 50 + (int) (t * 14) * 90, 5);
                        p.layer(2);
                        kite(qx, qy + 0.1f, qz, 0.35f * sin(a), 0.93f, -0.35f * cos(a), p.rx, 0, p.rz, len, 0.16f, 0.13f, 0xE0300C, argb(0xFF8A1E, 0.9f * al), argb(0xFFE98A, al));
                    }
                }
                ox = qx;
                oy = qy;
                oz = qz;
            }
        }
        // flames race up the column
        for (int i = 0; i < few(150); i++) {
            float life = 0.55f + 0.5f * h(i, 11), g = t / life + h(i, 12);
            int turn = (int) g;
            float f = g - turn, born = t - f * life;
            if (born < 0.03f || born > 2.6f) continue;
            int q = i + turn * 211;
            float a = TAU * h(q, 13) - 2.6f * f, r = (0.75f + 0.55f * h(q, 14)) * (1 + 0.25f * f), py = 0.1f + (2.6f + 2.6f * h(q, 15)) * f, size = (0.34f - 0.2f * f) * (0.7f + 0.6f * h(q, 16)), al = Math.min(1, f * 10) * (1 - f * f) * Math.min(1, pow * 1.4f + 0.15f);
            float fx = x + cos(a) * r, fy = y + py, fz = z + sin(a) * r, dx = -0.24f * sin(a), dz = 0.24f * cos(a);
            // a soft body and a bright heart: tongues, not cut paper
            p.layer(1 + i % 2);
            kite(fx, fy, fz, dx, 0.97f, dz, p.rx, 0, p.rz, size * 2.7f, size * 0.7f, size * 0.66f, argb(flame(f + 0.3f), 0), argb(flame(f + 0.12f), 0.62f * al), argb(flame(f * 0.7f), 0.75f * al));
            p.layer(3);
            kite(fx, fy, fz, dx, 0.97f, dz, p.rx, 0, p.rz, size * 1.5f, size * 0.45f, size * 0.3f, argb(flame(f + 0.1f), 0.1f * al), argb(flame(f * 0.6f), 0.95f * al), argb(flame(f * 0.3f), al));
        }
        // a wild wreath of fire on the ground
        for (int i = 0; i < few(44); i++) {
            int q = i + (int) (t * 9 + h(i, 22)) * 44;
            float lick = t * 9 + h(i, 22), part = lick - (float) Math.floor(lick), a = TAU * (i + 0.8f * h(i, 23)) / 44 + t * 0.5f, r = 1.45f + 0.55f * h(i, 24);
            float len = (0.3f + 0.95f * h(q, 21) * h(q, 21)) * (0.7f + 0.5f * sin(part * 3.14f)) * pow, half = 0.07f + 0.07f * h(i, 25), fx = x + cos(a) * r, fz = z + sin(a) * r, lean = 0.35f * s(q, 26);
            p.layer(2);
            kite(fx, y + 0.12f, fz, -sin(a) * lean, 0.94f, cos(a) * lean, p.rx, 0, p.rz, len, 0.12f, half * 1.5f, argb(0xE0300C, 0), argb(0xFF6A14, 0.85f * pow), argb(0xFFC23E, 0.95f * pow));
            p.layer(3);
            kite(fx, y + 0.1f, fz, -sin(a) * lean, 0.94f, cos(a) * lean, p.rx, 0, p.rz, len * 0.55f, 0.08f, half * 0.75f, argb(0xFFDF5A, 0.2f * pow), argb(0xFFE98A, pow), argb(0xFFFFFF, pow));
        }
        // the crown at the top, smoke over it, embers everywhere
        p.layer(4);
        if (rise > 0.3f) p.glow(x, y + height * 0.96f, z, 1.1f, 0xFFB52E, 0.45f * pow);
        p.layer(0);
        for (int i = 0; i < few(12); i++) {
            float f = ramp(t, 0.6f + 0.14f * i, 1.9f + 0.14f * i);
            if (f <= 0 || f >= 1) continue;
            p.glow(x + s(i, 31) * 0.9f, y + 4.4f + 2f * f, z + s(i, 32) * 0.9f, 0.6f + 0.7f * f, 0x3A3030, 0.42f * smooth(1 - f) * Math.min(1, f * 5));
        }
        p.layer(5);
        for (int i = 0; i < few(64); i++) {
            float f = t * (0.45f + 0.4f * h(i, 41)) + h(i, 42);
            f -= (float) Math.floor(f);
            float a = TAU * h(i, 43) - 2 * f + 0.4f * sin(t * 3 + i), r = 0.7f + 1.6f * h(i, 44) * (0.5f + 0.5f * f), size = 0.022f + 0.026f * h(i, 45);
            p.sprite(x + cos(a) * r, y + 5.6f * f, z + sin(a) * r, size, size, t * 4 + i, argb(mix(0xFFF1C2, 0xFF5A0A, f), Math.min(1, t * 4) * end * Math.min(1, f * 8) * (1 - f)));
        }
        p.layer(4);
        wave(t - 0.05f, 0.5f, 4.4f, 0.5f, 0xFFC46A, 0.95f);
        p.layer(5);
        if (t > 0.05f) halo(x, y + 0.5f, z, 3.2f, 0xFFD98A, 0.75f * (1 - ramp(t, 0.05f, 0.35f)));
    }

    // ───────────── 11 · Cyfrowy błąd ─────────────

    /** The body in cubes of a quarter of a block: {right, up, depth} of each middle. */
    private static final float[][] BODY = body();

    private static float[][] body() {
        java.util.List<float[]> out = new java.util.ArrayList<>();
        // head 8×8×8, body and arms 16×12×4, legs 8×12×4 model pixels; a cube is 4 of them
        for (int r = 0; r < 2; r++) for (int d = 0; d < 2; d++) for (int k = 0; k < 2; k++) out.add(new float[] {-0.117f + 0.234f * r, 1.53f + 0.234f * k, -0.117f + 0.234f * d});
        for (int k = 0; k < 3; k++) {
            for (int r = 0; r < 4; r++) out.add(new float[] {-0.352f + 0.234f * r, 0.82f + 0.234f * k, 0});
            for (int r = 1; r < 3; r++) out.add(new float[] {-0.352f + 0.234f * r, 0.117f + 0.234f * k, 0});
        }
        return out.toArray(new float[0][]);
    }

    private static final int[] NIL = Fx.runs("XXX", "X.X", "X.X", "X.X", "XXX"), ONE = Fx.runs(".X.", "XX.", ".X.", ".X.", "XXX");
    private static final int[] TORN = {0xFF2A6D, 0x16E9FF, 0xFFFFFF, 0x4DFF88};

    private static void glitch(float t) {
        float end = 1 - ramp(t, 2.6f, 3.1f), on = Math.min(1, t * 6), done = 1.5f;
        int beat = (int) (t * 15);
        // the grid the player is printed on
        p.layer(0);
        pool(3.4f, 0x16D9FF, 0.3f * on * end, 0.02f);
        float reach = 2.7f * out(ramp(t, 0, 0.45f));
        p.layer(1);
        for (int i = -5; i <= 5; i++) {
            float o = i * 0.5f, l = (float) Math.sqrt(Math.max(0, reach * reach - o * o));
            if (l <= 0.05f) continue;
            int c = argb(0x6BF2FF, (i == 0 ? 0.95f : 0.62f) * on * end * (0.75f + 0.25f * h(beat + i, 1)));
            for (int d = -1; d <= 1; d += 2) {
                strip(o, 0, o, d * l, 0.03f, 0.03f, 0.03f, c, 0x16D9FF);
                strip(0, o, d * l, o, 0.03f, 0.03f, 0.03f, c, 0x16D9FF);
            }
        }
        // the cubes of light fly in from all sides and snap into place, from the feet up
        shade = 0.98f;
        float gone = ramp(t, done + 0.1f, done + 0.75f), yaw = (float) Math.atan2(nx, nz);
        for (int i = 0; i < BODY.length; i++) {
            float[] b = BODY[i];
            float at = 0.12f + 0.55f * b[1] + 0.18f * h(i, 2), f = ramp(t, at - 0.42f, at), e = out(f), al = Math.min(1, f * 3) * (1 - gone);
            if (al <= 0.01f) continue;
            float a = TAU * h(i, 3), far = (1 - e) * (2f + 1.6f * h(i, 4)), half = 0.128f * (0.55f + 0.45f * e) * (1 + 0.5f * gone);
            float ox = rx * b[0] + nx * b[2] + cos(a) * far, oy = b[1] + (1 - e) * (1.4f * s(i, 5) + 0.6f), oz = rz * b[0] + nz * b[2] + sin(a) * far;
            // where the colours come apart
            float split = (0.13f * (1 - e) + 0.035f) * (h(beat * 7 + i, 6) > 0.8f ? 3f : 1f) + 0.35f * gone;
            p.layer(2);
            p.sprite(x + ox - rx * split, y + oy, z + oz - rz * split, half, half, 0, argb(0xFF2A5F, 0.75f * al));
            p.sprite(x + ox + rx * split, y + oy, z + oz + rz * split, half, half, 0, argb(0x16E9FF, 0.75f * al));
            p.layer(4);
            cube(ox, oy, oz, half, yaw + (1 - e) * 4, (1 - e) * 3, f < 1 ? 0xD8FDFF : mix(0x4FEFFF, 0xF4FFFF, h(beat * 3 + i, 7)), (0.92f - 0.3f * ramp(t, at, at + 0.4f)) * al);
        }
        shade = 0.8f;
        // torn strips and blocks of colour
        for (int i = 0; i < few(44); i++) {
            int q = beat * 61 + i;
            if (h(q, 11) > 0.55f) continue;
            float al = (0.45f + 0.5f * h(q, 12)) * end * on * (1 - 0.5f * ramp(t, done, 2.4f)), ox = s(q, 13) * 1.45f, oy = 0.1f + 2.4f * h(q, 14), dep = s(q, 15) * 0.8f;
            p.layer(3 + i % 2);
            p.rect(x + rx * ox + nx * dep, y + oy, z + rz * ox + nz * dep, rx, 0, rz, 0, 1, 0, 0.05f + 0.34f * h(q, 16), i % 3 == 0 ? 0.075f : 0.022f, argb(TORN[i % 4], al));
        }
        // scan lines
        p.layer(5);
        int thin = argb(0x9FF7FF, 0.3f * on * (1 - gone) * end);
        for (int i = 0; i < 18; i++) p.rect(x + nx * 0.42f, y + 0.06f + i * 0.125f, z + nz * 0.42f, rx, 0, rz, 0, 1, 0, 0.75f, 0.009f, thin);
        // the bright frame that prints the player from the feet up
        if (t < done + 0.15f) {
            float al = on * (1 - ramp(t, done, done + 0.15f)), r = 0.95f, up = y + 2.25f * ramp(t, 0.15f, done);
            p.layer(4);
            for (int i = 0; i < 4; i++) {
                float a0 = i == 0 || i == 3 ? -r : r, b0 = i < 2 ? -r : r, a1 = i < 2 ? r : -r, b1 = i == 0 || i == 3 ? -r : r;
                float qx = x + rx * a0 + nx * b0, qz = z + rz * a0 + nz * b0, wx = x + rx * a1 + nx * b1, wz = z + rz * a1 + nz * b1;
                p.line(qx, up, qz, wx, up, wz, 0.11f, argb(0x16E9FF, 0.75f * al));
                p.line(qx, up, qz, wx, up, wz, 0.03f, argb(0xFFFFFF, al));
            }
            p.rect(x, up, z, rx, 0, rz, nx, 0, nz, r, r, argb(0x16E9FF, 0.2f * al));
        }
        // ones and zeros rise round it
        p.layer(3);
        for (int i = 0; i < few(26); i++) {
            float f = t * (0.35f + 0.3f * h(i, 21)) + h(i, 22);
            f -= (float) Math.floor(f);
            float a = TAU * i / 26, r = 1.35f + 0.75f * h(i, 23), al = on * end * Math.min(1, f * 6) * (1 - f);
            p.bitmap(x + cos(a) * r, y + 0.15f + 3f * f, z + sin(a) * r, rx, 0, rz, 0, 1, 0, 0.032f, h(i + beat / 3 * 31, 24) > 0.5f ? ONE : NIL, argb(i % 3 == 0 ? 0xFFFFFF : i % 3 == 1 ? 0x4DFF88 : 0x3FE9FF, 0.95f * al));
        }
        // printed: a clean flash
        float ok = t - done;
        if (ok > 0 && ok < 0.55f) {
            float f = ok / 0.55f;
            p.layer(5);
            halo(x, y + 1.05f, z, 2.4f * (0.6f + 0.4f * f), 0xBFFBFF, 0.7f * (1 - f));
            p.layer(2);
            wave(ok, 0.55f, 4f, 0.35f, 0x6BF2FF, 0.95f);
            p.layer(1);
            flatRing(x, y + 1.05f, z, ok, 0.5f, 2.2f, 0xFF4D8F, 0.6f);
            flatRing(x, y + 1.05f, z, ok - 0.05f, 0.45f, 2.2f, 0x3FE9FF, 0.6f);
        }
    }
}
