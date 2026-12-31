package pl.hammershop.client.core;

/**
 * What {@code ShowRenderer} draws in the world besides the „Efekty” modules: the mist of the spray can (Graffiti) and
 * the entrances („Wejście z efektem”). One pen of coloured quads a frame ({@link Fx.Pen}), nothing made anew while
 * playing. Everything here is a function of the time since it began, so a frame more or less changes nothing.
 */
public final class Show {
    public static final Fx.Pen PEN = new Fx.Pen();
    /** The spray that mists now, or null. */
    private static Sprays.Mark misting;
    /** How long the mist is seen (seconds): the spraying and a breath after it. */
    private static final float MIST_S = Sprays.SPRAY_MS / 1000f + 0.5f;
    private static final int PUFFS = 26;
    private static final float[] AIM = new float[2];
    private static final double[] SPOT = new double[3];

    private Show() {
    }

    /** One's own graffiti is being sprayed: colour flies from the hand to the wall. */
    static void mist(Sprays.Mark m) {
        misting = m;
    }

    public static boolean busy() {
        return misting != null || Entrances.playing() || EmoteShow.busy();
    }

    /**
     * Writes this frame's quads into {@link #PEN}; the number of its vertices. The camera, whether it is the player's
     * own eyes, where the player's feet are and which way their body is turned (degrees).
     */
    public static int frame(long now, double camX, double camY, double camZ, float yaw, float pitch, boolean firstPerson, double px, double py, double pz, float body) {
        PEN.begin(camX, camY, camZ, yaw, pitch);
        Sprays.Mark m = misting;
        if (m != null) {
            float t = (now - m.shownAt) / 1000f;
            if (t < 0 || t > MIST_S || m.washedAt != 0) misting = null;
            else mist(PEN, m, t, firstPerson, px, py, pz, body);
        }
        if (Entrances.playing()) Entrances.draw(PEN, now, firstPerson);
        if (EmoteShow.busy()) EmoteShow.draw(PEN, now);
        return PEN.vertices;
    }

    /** The can's mist: puffs of the picture's colours fly from the hand to where the can points, spread on the wall and thin out. */
    static void mist(Fx.Pen p, Sprays.Mark m, float t, boolean firstPerson, double px, double py, double pz, float body) {
        float hx, hy, hz;
        if (firstPerson) {
            // low on the right of the view, where the hand is
            hx = p.fx * 0.62f + p.rx * 0.36f - p.ux * 0.26f;
            hy = p.fy * 0.62f + p.ry * 0.36f - p.uy * 0.26f;
            hz = p.fz * 0.62f + p.rz * 0.36f - p.uz * 0.26f;
        } else {
            double a = Math.toRadians(body);
            float fx = (float) -Math.sin(a), fz = (float) Math.cos(a);
            hx = p.relX(px + fx * 0.45 - fz * 0.36);
            hy = p.relY(py + 1.15);
            hz = p.relZ(pz + fz * 0.45 + fx * 0.36);
        }
        int[] colors = Sprays.colors(m.spray);
        float spraying = Sprays.SPRAY_MS / 1000f;
        for (int i = 0; i < PUFFS; i++) {
            float born = spraying * i / PUFFS, age = t - born;
            if (age < 0 || age > 0.5f) continue;
            float f = age / 0.5f, fly = Math.min(1f, age / 0.09f);
            Sprays.aim(born / spraying, AIM);
            Sprays.spot(m, AIM[0] + (hash(i, 1) - 0.5f) * 0.1f, AIM[1] + (hash(i, 2) - 0.5f) * 0.1f, SPOT);
            float wx = p.relX(SPOT[0]), wy = p.relY(SPOT[1]), wz = p.relZ(SPOT[2]);
            // it stops a little before the wall and drifts back from it
            float reach = fly * (0.97f - 0.05f * f);
            float x = hx + (wx - hx) * reach, y = hy + (wy - hy) * reach + 0.05f * f, z = hz + (wz - hz) * reach;
            int rgb = colors[i % 3 == 2 ? 1 + i % 2 : 0];
            float size = 0.03f + 0.13f * fly * (0.6f + hash(i, 3)) + 0.12f * f;
            p.layer(1 + i % 3);
            p.glow(x, y, z, size, rgb, 0.5f * (1 - f) * (1 - f));
            // droplets
            for (int k = 0; k < 3; k++) {
                float a = Fx.TAU * hash(i * 3 + k, 4), r = (0.05f + 0.22f * f) * (0.4f + hash(i * 3 + k, 5));
                float dx = (p.rx * (float) Math.cos(a) + p.ux * (float) Math.sin(a)) * r, dy = p.uy * (float) Math.sin(a) * r - 0.12f * f * f, dz = (p.rz * (float) Math.cos(a) + p.uz * (float) Math.sin(a)) * r;
                p.sprite(x + dx, y + dy, z + dz, 0.011f, 0.011f, a, Fx.argb(Fx.mix(rgb, 0xFFFFFF, 0.25f), 0.85f * (1 - f)));
            }
        }
        if (t < spraying) {
            // the jet itself, from the nozzle
            Sprays.aim(t / spraying, AIM);
            Sprays.spot(m, AIM[0], AIM[1], SPOT);
            float wx = p.relX(SPOT[0]), wy = p.relY(SPOT[1]), wz = p.relZ(SPOT[2]);
            p.layer(0);
            p.line(hx, hy, hz, wx, wy, wz, 0.02f, 0.2f, Fx.argb(colors[0], 0.55f), Fx.argb(colors[0], 0.05f));
        }
        p.layer(0);
    }

    /** A steady number 0 … 1 for the i-th thing of the k-th kind. */
    static float hash(int i, int k) {
        int h = i * 0x9E3779B1 ^ k * 0x85EBCA6B;
        h ^= h >>> 15;
        h *= 0x2C1B3C6D;
        h ^= h >>> 12;
        h *= 0x297A2D39;
        h ^= h >>> 15;
        return (h >>> 8) / (float) (1 << 24);
    }

    /** Forgets everything (the tests start clean). */
    public static void clear() {
        misting = null;
    }
}
