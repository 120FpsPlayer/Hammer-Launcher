package pl.hammershop.client.core;

import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;

/**
 * „Ślady stóp”: footprints left in snow, sand, mud … by you and the players around you, fading after a while. Only on
 * your screen. Kept as plain numbers: the game version says where a foot stepped ({@link #walk}) and draws the quads
 * this class writes (relative to the camera).
 */
public final class Footprints {
    private static final int MAX = 480;
    /** A step every this many blocks walked on the ground. */
    private static final double STRIDE = 0.78;
    /** Half the distance between the feet. */
    private static final double FEET = 0.12;
    private static final double[] X = new double[MAX], Y = new double[MAX], Z = new double[MAX];
    private static final float[] YAW = new float[MAX];
    private static final int[] COLOR = new int[MAX];
    private static final long[] START = new long[MAX];
    private static int count;
    /** Per walker (entity id): where it was, how far it walked since the last step and which foot is next. */
    private static final Map<Integer, double[]> WALKERS = new HashMap<>();
    private static long cleanedAt;

    private Footprints() {
    }

    /**
     * A walker (an entity id) is on the ground at (x, y, z) facing `yaw` (the game's degrees: 0 south, 90 west).
     * `rgb` is the colour of the block it walks on, or -1 when that block keeps no footprints – the walk still counts.
     */
    public static synchronized void walk(int id, double x, double y, double z, float yaw, int rgb, long now) {
        double[] w = WALKERS.get(id);
        if (w == null) {
            WALKERS.put(id, new double[] {x, z, 0, 0, now});
            return;
        }
        double dx = x - w[0], dz = z - w[1];
        double moved = Math.sqrt(dx * dx + dz * dz);
        w[0] = x;
        w[1] = z;
        w[4] = now;
        if (moved > 2) { // a teleport or a respawn
            w[2] = 0;
            return;
        }
        w[2] += moved;
        if (w[2] < STRIDE) return;
        w[2] -= STRIDE;
        if (w[2] > STRIDE) w[2] = 0;
        boolean left = w[3] == 0;
        w[3] = left ? 1 : 0;
        if (rgb < 0) return;
        // to the side of the walking line: the left foot to the left
        double a = Math.toRadians(yaw);
        double lx = Math.cos(a), lz = Math.sin(a); // the walker's left
        double side = left ? FEET : -FEET;
        add(x + lx * side, y, z + lz * side, yaw, rgb, now);
    }

    /** A walker stepped off the ground (jumping, flying, swimming): its next step starts afresh. */
    public static synchronized void lift(int id) {
        double[] w = WALKERS.get(id);
        if (w != null) w[2] = 0;
    }

    private static void add(double x, double y, double z, float yaw, int rgb, long now) {
        if (count == MAX) {
            System.arraycopy(X, 1, X, 0, MAX - 1);
            System.arraycopy(Y, 1, Y, 0, MAX - 1);
            System.arraycopy(Z, 1, Z, 0, MAX - 1);
            System.arraycopy(YAW, 1, YAW, 0, MAX - 1);
            System.arraycopy(COLOR, 1, COLOR, 0, MAX - 1);
            System.arraycopy(START, 1, START, 0, MAX - 1);
            count--;
        }
        X[count] = x;
        Y[count] = y;
        Z[count] = z;
        YAW[count] = yaw;
        COLOR[count] = rgb & 0xFFFFFF;
        START[count] = now;
        count++;
    }

    public static synchronized void clear() {
        count = 0;
        WALKERS.clear();
    }

    /** Drops the faded footprints (and walkers not seen for a while); true while any footprint is left. */
    public static synchronized boolean active(long now, float seconds) {
        long life = Math.round(seconds * 1000);
        int n = 0;
        for (int i = 0; i < count; i++) {
            if (now - START[i] >= life || now < START[i]) continue;
            X[n] = X[i];
            Y[n] = Y[i];
            Z[n] = Z[i];
            YAW[n] = YAW[i];
            COLOR[n] = COLOR[i];
            START[n] = START[i];
            n++;
        }
        count = n;
        if (now - cleanedAt > 10_000) {
            cleanedAt = now;
            for (Iterator<double[]> it = WALKERS.values().iterator(); it.hasNext(); ) if (now - (long) it.next()[4] > 10_000) it.remove();
        }
        return n > 0;
    }

    public static synchronized int count() {
        return count;
    }

    /**
     * Every footprint as two flat quads – the sole and the heel – a hair above the ground, x y z relative to the camera
     * at (cx, cy, cz), into xyz / argb; returns the number of vertices. Only those within `range` blocks of the camera.
     */
    public static synchronized int quads(long now, float seconds, double cx, double cy, double cz, double range, float[] xyz, int[] argb) {
        long life = Math.round(seconds * 1000);
        double range2 = range * range;
        int v = 0;
        for (int i = count - 1; i >= 0; i--) { // the newest first: when room runs out, the oldest are left out
            if (v + 8 > argb.length || (v + 8) * 3 > xyz.length) break;
            double dx = X[i] - cx, dz = Z[i] - cz, dy = Y[i] - cy;
            if (dx * dx + dz * dz + dy * dy > range2) continue;
            float t = (now - START[i]) / (float) life;
            if (t >= 1f || t < 0f) continue;
            // a fresh print is a cool shadow pressed into the ground; it fades away over the last 40 % of its life
            float alpha = 0.58f * Math.min(1f, (1f - t) / 0.4f);
            int c = argb(alpha, shadow(COLOR[i]));
            double a = Math.toRadians(YAW[i]);
            double lx = Math.cos(a), lz = Math.sin(a), fx = -Math.sin(a), fz = Math.cos(a);
            float y = (float) (dy + 0.012);
            // the sole (front of the foot) and the heel, a gap between them
            v = rect(dx, y, dz, lx, lz, fx, fz, -0.075, 0.075, -0.02, 0.17, c, xyz, argb, v);
            v = rect(dx, y, dz, lx, lz, fx, fz, -0.062, 0.062, -0.17, -0.06, c, xyz, argb, v);
        }
        return v;
    }

    /** A rectangle between u0…u1 along the walker's left and v0…v1 along its facing, in the game's up-face order. */
    private static int rect(double x, float y, double z, double lx, double lz, double fx, double fz, double u0, double u1, double v0, double v1, int c, float[] xyz, int[] argb, int v) {
        double[][] corners = {{u0, v0}, {u0, v1}, {u1, v1}, {u1, v0}};
        for (double[] k : corners) {
            xyz[v * 3] = (float) (x + lx * k[0] + fx * k[1]);
            xyz[v * 3 + 1] = y;
            xyz[v * 3 + 2] = (float) (z + lz * k[0] + fz * k[1]);
            argb[v++] = c;
        }
        return v;
    }

    /**
     * Blocks that keep footprints by default: snow, sand, mud, gravel, dirt, clay, soul sand. `id` is the block's
     * registry id without the namespace ("snow", "red_sand").
     */
    public static boolean soft(String id) {
        return switch (id) {
            case "snow", "snow_block", "powder_snow", "sand", "red_sand", "suspicious_sand", "gravel", "suspicious_gravel",
                 "mud", "muddy_mangrove_roots", "dirt", "coarse_dirt", "rooted_dirt", "podzol", "mycelium", "dirt_path",
                 "farmland", "clay", "soul_sand", "soul_soil" -> true;
            default -> false;
        };
    }

    /** The ground's colour pressed down: darker and a little blue, like a shadow in snow. */
    static int shadow(int rgb) {
        int r = Math.round((rgb >> 16 & 255) * 0.5f), g = Math.round((rgb >> 8 & 255) * 0.56f), b = Math.round((rgb & 255) * 0.7f);
        return r << 16 | g << 8 | b;
    }

    private static int argb(float alpha, int rgb) {
        return Math.round(Math.max(0f, Math.min(1f, alpha)) * 255) << 24 | rgb & 0xFFFFFF;
    }
}
