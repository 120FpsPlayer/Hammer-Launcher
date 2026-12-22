package pl.hammershop.client.core;

/**
 * Which of the things the player hit has just died – for „Efekty zabójstwa”. Only from what the game client knows
 * anyway: the player's own attack (the game's attack call) and the moment the game itself shows that entity dying.
 * A kill counts when the entity dies within {@link #WINDOW_MS} of the player's last hit on it, each entity once. An
 * entity that simply disappears (it walked out of sight, the server took it away) is forgotten – never a kill.
 * Bounded: the last {@link #MAX} targets; nothing is allocated while playing.
 */
public final class Kills {
    public static final int MAX = 8;
    /** A death counts as the player's this long after their last hit (a burning or poisoned mob dies a little later). */
    public static final long WINDOW_MS = 3500;

    /** Told about every kill ({@link #poll}). */
    public interface Sink {
        /** The entity's feet (x, y, z), its size, what it is (the game's id, "zombie") and whether it is a player. */
        void killed(int id, double x, double y, double z, float width, float height, String type, boolean player);
    }

    private final int[] id = new int[MAX];
    private final long[] hitAt = new long[MAX];
    private final double[] x = new double[MAX], y = new double[MAX], z = new double[MAX];
    private final float[] w = new float[MAX], h = new float[MAX];
    private final String[] type = new String[MAX];
    private final boolean[] player = new boolean[MAX], dead = new boolean[MAX], gone = new boolean[MAX];
    private int n;

    /** The player hit entity `entity` now, at this place. */
    public void hit(int entity, long now, double px, double py, double pz, float width, float height, String kind, boolean isPlayer) {
        int i = find(entity);
        if (i < 0) {
            if (n < MAX) i = n++;
            else {
                // the one hit longest ago makes room
                i = 0;
                for (int k = 1; k < MAX; k++) if (hitAt[k] < hitAt[i]) i = k;
            }
            id[i] = entity;
            dead[i] = false;
        }
        hitAt[i] = now;
        x[i] = px;
        y[i] = py;
        z[i] = pz;
        w[i] = width;
        h[i] = height;
        type[i] = kind == null ? "" : kind;
        player[i] = isPlayer;
        gone[i] = false;
    }

    public int count() {
        return n;
    }

    /** The entity id of target `i` (0 … {@link #count} − 1). */
    public int id(int i) {
        return id[i];
    }

    /** What the game shows of target `i` this tick: where it is and whether it is dying. */
    public void seen(int i, double px, double py, double pz, boolean dying) {
        if (i < 0 || i >= n) return;
        x[i] = px;
        y[i] = py;
        z[i] = pz;
        dead[i] = dying;
        gone[i] = false;
    }

    /** The game no longer has target `i`. */
    public void gone(int i) {
        if (i >= 0 && i < n) gone[i] = true;
    }

    /** Reports the kills of this tick and forgets targets that are done; returns how many kills. */
    public int poll(long now, Sink sink) {
        int kills = 0;
        for (int i = 0; i < n; i++) {
            boolean fresh = now - hitAt[i] <= WINDOW_MS && now >= hitAt[i];
            if (dead[i] && fresh) {
                kills++;
                if (sink != null) sink.killed(id[i], x[i], y[i], z[i], w[i], h[i], type[i], player[i]);
            } else if (!gone[i] && fresh) continue; // still alive and still ours
            // dead (counted or too late), gone or too long ago: forget
            n--;
            id[i] = id[n];
            hitAt[i] = hitAt[n];
            x[i] = x[n];
            y[i] = y[n];
            z[i] = z[n];
            w[i] = w[n];
            h[i] = h[n];
            type[i] = type[n];
            player[i] = player[n];
            dead[i] = dead[n];
            gone[i] = gone[n];
            type[n] = null;
            i--;
        }
        return kills;
    }

    public void clear() {
        n = 0;
    }

    private int find(int entity) {
        for (int i = 0; i < n; i++) if (id[i] == entity) return i;
        return -1;
    }
}
