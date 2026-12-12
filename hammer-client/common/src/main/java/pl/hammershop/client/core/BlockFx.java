package pl.hammershop.client.core;

/**
 * „Animacje bloków”: a block you break shrinks and fades in the block's colour, a block you place flashes and an
 * outline springs out of it. Only on your screen. Kept as plain numbers: the game version draws the quads and the
 * lines this class writes (relative to the camera).
 */
public final class BlockFx {
    private static final int MAX = 24;
    private static final long BREAK_MS = 320, PLACE_MS = 420;
    private static final int[] X = new int[MAX], Y = new int[MAX], Z = new int[MAX], COLOR = new int[MAX];
    private static final boolean[] PLACE = new boolean[MAX];
    private static final long[] START = new long[MAX];
    private static int count;
    /** How bright each face is: down, up, north, south, west, east – so the ghost reads as a cube. */
    private static final float[] SHADE = {0.5f, 1f, 0.8f, 0.8f, 0.62f, 0.62f};

    private BlockFx() {
    }

    public static void broke(int x, int y, int z, int rgb, long now) {
        add(x, y, z, rgb, false, now);
    }

    public static void placed(int x, int y, int z, int rgb, long now) {
        add(x, y, z, rgb, true, now);
    }

    private static synchronized void add(int x, int y, int z, int rgb, boolean place, long now) {
        // a new one at the same block replaces the old one; when full, the oldest goes
        int at = -1;
        for (int i = 0; i < count; i++) if (X[i] == x && Y[i] == y && Z[i] == z) at = i;
        if (at < 0) {
            if (count == MAX) {
                System.arraycopy(X, 1, X, 0, MAX - 1);
                System.arraycopy(Y, 1, Y, 0, MAX - 1);
                System.arraycopy(Z, 1, Z, 0, MAX - 1);
                System.arraycopy(COLOR, 1, COLOR, 0, MAX - 1);
                System.arraycopy(PLACE, 1, PLACE, 0, MAX - 1);
                System.arraycopy(START, 1, START, 0, MAX - 1);
                count--;
            }
            at = count++;
        }
        X[at] = x;
        Y[at] = y;
        Z[at] = z;
        COLOR[at] = (rgb & 0xFFFFFF) == 0 ? 0xE8E8E8 : rgb & 0xFFFFFF;
        PLACE[at] = place;
        START[at] = now;
    }

    /** Drops the finished animations; true while any still runs. */
    public static synchronized boolean active(long now, float speed) {
        int n = 0;
        for (int i = 0; i < count; i++) {
            if (progress(i, now, speed) >= 1f) continue;
            X[n] = X[i];
            Y[n] = Y[i];
            Z[n] = Z[i];
            COLOR[n] = COLOR[i];
            PLACE[n] = PLACE[i];
            START[n] = START[i];
            n++;
        }
        count = n;
        return n > 0;
    }

    public static synchronized void clear() {
        count = 0;
    }

    private static float progress(int i, long now, float speed) {
        long length = Math.max(60, Math.round((PLACE[i] ? PLACE_MS : BREAK_MS) / Math.max(0.25f, speed)));
        return Math.max(0f, Math.min(1f, (now - START[i]) / (float) length));
    }

    /**
     * The filled faces of every running animation as quads (four vertices each, x y z relative to the camera at cx,
     * cy, cz) into xyz / argb; returns the number of vertices. xyz needs room for 72, argb for 24 per animation.
     */
    public static synchronized int quads(long now, float speed, double cx, double cy, double cz, float[] xyz, int[] argb) {
        int v = 0;
        for (int i = 0; i < count; i++) {
            float t = progress(i, now, speed);
            if (t >= 1f || (v + 24) > argb.length || (v + 24) * 3 > xyz.length) continue;
            float scale, alpha;
            int color;
            if (PLACE[i]) {
                // a quick light flash over the new block
                scale = 1.02f;
                alpha = 0.5f * (1 - t) * (1 - t);
                color = mix(COLOR[i], 0xFFFFFF, 0.55f);
            } else {
                // the broken block shrinks to its middle and fades
                float e = t * t;
                scale = 1f - 0.85f * e;
                alpha = 0.7f * (1 - t);
                color = COLOR[i];
            }
            v = cube(X[i] + 0.5 - cx, Y[i] + 0.5 - cy, Z[i] + 0.5 - cz, scale * 0.5f, color, alpha, xyz, argb, v);
        }
        return v;
    }

    /**
     * The outlines of every running animation as lines (six numbers each, relative to the camera) into lines /
     * colors; returns the number of lines. lines needs room for 72, colors for 12 per animation.
     */
    public static synchronized int lines(long now, float speed, double cx, double cy, double cz, float[] lines, int[] colors) {
        int n = 0;
        for (int i = 0; i < count; i++) {
            float t = progress(i, now, speed);
            if (t >= 1f || (n + 12) > colors.length || (n + 12) * 6 > lines.length) continue;
            float scale, alpha;
            if (PLACE[i]) {
                // springs out of the block and fades
                float e = 1 - (1 - t) * (1 - t) * (1 - t);
                scale = 1.0f + 0.32f * e;
                alpha = 1 - t;
            } else {
                scale = 1f - 0.85f * t * t;
                alpha = 0.9f * (1 - t);
            }
            int color = argb(alpha, mix(COLOR[i], 0xFFFFFF, 0.65f));
            n = edges(X[i] + 0.5 - cx, Y[i] + 0.5 - cy, Z[i] + 0.5 - cz, scale * 0.5f, color, lines, colors, n);
        }
        return n;
    }

    private static int cube(double mx, double my, double mz, float h, int rgb, float alpha, float[] xyz, int[] argb, int v) {
        float x0 = (float) (mx - h), x1 = (float) (mx + h), y0 = (float) (my - h), y1 = (float) (my + h), z0 = (float) (mz - h), z1 = (float) (mz + h);
        float[][] faces = {
                {x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1}, // down
                {x0, y1, z0, x0, y1, z1, x1, y1, z1, x1, y1, z0}, // up
                {x0, y0, z0, x0, y1, z0, x1, y1, z0, x1, y0, z0}, // north
                {x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1}, // south
                {x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0}, // west
                {x1, y0, z0, x1, y1, z0, x1, y1, z1, x1, y0, z1}, // east
        };
        for (int f = 0; f < 6; f++) {
            int c = argb(alpha, shade(rgb, SHADE[f]));
            for (int k = 0; k < 4; k++) {
                xyz[v * 3] = faces[f][k * 3];
                xyz[v * 3 + 1] = faces[f][k * 3 + 1];
                xyz[v * 3 + 2] = faces[f][k * 3 + 2];
                argb[v++] = c;
            }
        }
        return v;
    }

    private static int edges(double mx, double my, double mz, float h, int color, float[] l, int[] c, int n) {
        float x0 = (float) (mx - h), x1 = (float) (mx + h), y0 = (float) (my - h), y1 = (float) (my + h), z0 = (float) (mz - h), z1 = (float) (mz + h);
        float[][] e = {
                {x0, y0, z0, x1, y0, z0}, {x0, y0, z1, x1, y0, z1}, {x0, y1, z0, x1, y1, z0}, {x0, y1, z1, x1, y1, z1},
                {x0, y0, z0, x0, y1, z0}, {x1, y0, z0, x1, y1, z0}, {x0, y0, z1, x0, y1, z1}, {x1, y0, z1, x1, y1, z1},
                {x0, y0, z0, x0, y0, z1}, {x1, y0, z0, x1, y0, z1}, {x0, y1, z0, x0, y1, z1}, {x1, y1, z0, x1, y1, z1},
        };
        for (float[] line : e) {
            System.arraycopy(line, 0, l, n * 6, 6);
            c[n++] = color;
        }
        return n;
    }

    private static int shade(int rgb, float k) {
        int r = Math.round((rgb >> 16 & 255) * k), g = Math.round((rgb >> 8 & 255) * k), b = Math.round((rgb & 255) * k);
        return r << 16 | g << 8 | b;
    }

    private static int mix(int a, int b, float t) {
        int r = Math.round((a >> 16 & 255) * (1 - t) + (b >> 16 & 255) * t);
        int g = Math.round((a >> 8 & 255) * (1 - t) + (b >> 8 & 255) * t);
        int bl = Math.round((a & 255) * (1 - t) + (b & 255) * t);
        return r << 16 | g << 8 | bl;
    }

    private static int argb(float alpha, int rgb) {
        return Math.round(Math.max(0f, Math.min(1f, alpha)) * 255) << 24 | rgb & 0xFFFFFF;
    }
}
