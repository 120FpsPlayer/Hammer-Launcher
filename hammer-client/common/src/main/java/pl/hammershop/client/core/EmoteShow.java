package pl.hammershop.client.core;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.module.Modules;

/**
 * Who plays an emote around the player in this very frame, for their light shows ({@link EmoteScenes}). The game's side fills the list
 * ({@link #begin}, {@link #add}) and {@link Show} draws it. Whoever is far away, or one of many, gets a show of half as many pieces.
 */
public final class EmoteShow {
    /** Further away than this nobody's show is drawn (blocks), and from here on it is a simpler one. */
    public static final double RANGE = 48, FAR = 18;
    /** So many at once, the nearest – and with more than so many all of them are simpler. */
    private static final int MOST = 8, MANY = 2;

    private static final String[] ID = new String[MOST];
    private static final float[] T = new float[MOST], AHEAD = new float[MOST], YAW = new float[MOST];
    private static final int[] ROLE = new int[MOST], COUNT = new int[MOST], SALT = new int[MOST];
    private static final double[] X = new double[MOST], Y = new double[MOST], Z = new double[MOST], AWAY = new double[MOST];
    private static int n;
    /** When a frame with shows was last drawn: where the game version has no place for them the particles of old stay ({@link EmoteEffects}). */
    private static long drawnAt;

    private EmoteShow() {
    }

    /** The switch „Światła emotek” in the module „Emotki”. */
    public static boolean on() {
        return Modules.emotes == null || Modules.emotes.lights();
    }

    /** Somebody plays an emote, so a frame is worth looking through the players for. */
    static boolean busy() {
        return on() && Emotes.anybody();
    }

    /** The shows are really on the screen – then the particles that stood for them before are left out. */
    static boolean seen() {
        return on() && System.currentTimeMillis() - drawnAt < 1000;
    }

    /**
     * The light a player stands in (the game's packed number, block light in bits 4–7) while their own show runs: the lamps reach the one they are
     * for, so nobody dances as a black shape at night. Never darker than it was.
     */
    public static int lit(int packed, String id, float t) {
        if (!on()) return packed;
        int block = packed >> 4 & 15, lamps = Math.round(STAGE * Math.max(0, Math.min(1, Emotes.weight(id, t))));
        return lamps <= block ? packed : packed & ~0xF0 | lamps << 4;
    }

    /** As bright as beside a torch. */
    private static final int STAGE = 13;

    public static void begin() {
        n = 0;
    }

    /**
     * Somebody who plays: `t` seconds into the emote, at (x, y, z) with the body turned `yaw` degrees – for an emote played together to the
     * partner or the middle of the group, `ahead` blocks away –, `away` blocks from the camera.
     */
    public static void add(String id, float t, int role, int count, float ahead, double x, double y, double z, float yaw, int salt, double away) {
        if (away > RANGE) return;
        int at = n;
        if (n == MOST) {
            // the furthest one makes room
            at = 0;
            for (int i = 1; i < MOST; i++) if (AWAY[i] > AWAY[at]) at = i;
            if (AWAY[at] <= away) return;
        } else n++;
        ID[at] = id;
        T[at] = t;
        ROLE[at] = role;
        COUNT[at] = count;
        AHEAD[at] = ahead;
        X[at] = x;
        Y[at] = y;
        Z[at] = z;
        YAW[at] = yaw;
        SALT[at] = salt;
        AWAY[at] = away;
    }

    static void draw(Fx.Pen pen, long now) {
        if (n > 0) drawnAt = now;
        boolean weak = Hammer.config() != null && ("fps".equals(Hammer.config().graphics) || "low".equals(Hammer.config().graphics) || Hammer.config().turbo);
        for (int i = 0; i < n; i++) {
            // (from inside of it – first person – the view stays free)
            pen.clear = AWAY[i] < 1.2 ? 2.2f : 0;
            EmoteScenes.draw(pen, ID[i], T[i], ROLE[i], COUNT[i], AHEAD[i], X[i], Y[i], Z[i], YAW[i], SALT[i], weak || n > MANY || AWAY[i] > FAR);
        }
        pen.clear = 0;
    }
}
