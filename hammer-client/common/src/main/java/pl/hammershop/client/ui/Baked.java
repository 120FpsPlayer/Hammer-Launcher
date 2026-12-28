package pl.hammershop.client.ui;

import java.util.Arrays;

/**
 * Finished shapes, kept for the next frame. A plate of glass is up to two thousand corners, each with its place, its light and
 * its colour – and nearly every plate of the HUD is the very same one in the next frame, a few hundred times a second. So
 * everything a shape is made of is its key, and a shape asked for a second time is kept as it is.
 *
 * One that changes with every frame (it fades, it slides) has a new key each time and is made as before: nothing is kept
 * for it, nothing is allocated. Render thread only.
 */
final class Baked {
    private static final Baked[] TABLE = new Baked[256];
    /** The most corners kept altogether (4 MB); then it starts over – other settings, another window made all of it old. */
    private static final int MOST = 200_000;
    private static int kept;

    private static int[] now = new int[24];
    private static int size;
    private static int place;
    private static boolean again;
    private static long turn;

    private int[] key;
    private float[] xy, uv;
    private int[] argb;
    private long used;

    private Baked() {
    }

    /** A new key: what kind of shape, then everything that decides about its corners. */
    static void key(int kind) {
        size = 0;
        with(kind);
    }

    static void with(int part) {
        if (size == now.length) now = Arrays.copyOf(now, size * 2);
        now[size++] = part;
    }

    static void with(float a) {
        with(Float.floatToRawIntBits(a));
    }

    static void with(float a, float b, float c, float d) {
        with(a);
        with(b);
        with(c);
        with(d);
    }

    /** Draws the shape of this key when it is kept. false: make it and hand it to {@link #draw(Draw, Mesh, String)}. */
    static boolean draw(Draw d, String texture) {
        int h = 0;
        for (int i = 0; i < size; i++) h = (h ^ now[i]) * 0x9E3779B1;
        h ^= h >>> 15;
        h ^= h >>> 9;
        turn++;
        // four places may hold it; when it is in none of them, the one nobody asked for the longest is its place now
        place = -1;
        for (int i = 0; i < 4; i++) {
            int p = h + i & TABLE.length - 1;
            Baked b = TABLE[p];
            if (b != null && b.key.length == size && same(b.key)) {
                b.used = turn;
                place = p;
                again = true;
                if (b.argb == null) return false;
                if (b.argb.length > 0) d.g.mesh(texture, b.xy, b.uv, b.argb, b.argb.length);
                return true;
            }
            if (place < 0 || TABLE[place] != null && (b == null || b.used < TABLE[place].used)) place = p;
        }
        again = false;
        return false;
    }

    private static boolean same(int[] key) {
        for (int i = 0; i < size; i++) if (key[i] != now[i]) return false;
        return true;
    }

    /** The shape of the key asked for just now: drawn, and kept when it was wanted before. */
    static void draw(Draw d, Mesh m, String texture) {
        d.mesh(m, texture);
        Baked b = TABLE[place];
        if (!again) {
            if (b == null) TABLE[place] = b = new Baked();
            else if (b.argb != null) kept -= b.argb.length;
            // (the first time only the key is written down)
            if (b.key == null || b.key.length != size) b.key = new int[size];
            System.arraycopy(now, 0, b.key, 0, size);
            b.used = turn;
            b.xy = b.uv = null;
            b.argb = null;
            return;
        }
        if (kept + m.corners > MOST) {
            clear();
            return;
        }
        b.xy = Arrays.copyOf(m.xy, m.corners * 2);
        b.uv = texture == null ? b.xy : Arrays.copyOf(m.uv, m.corners * 2);
        b.argb = Arrays.copyOf(m.argb, m.corners);
        kept += m.corners;
    }

    static void clear() {
        Arrays.fill(TABLE, null);
        kept = 0;
    }

    /** For the tests: how many corners are kept now. */
    static int kept() {
        return kept;
    }
}
