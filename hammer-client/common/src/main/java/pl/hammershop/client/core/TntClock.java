package pl.hammershop.client.core;

import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

/**
 * „Licznik TNT”: how long until every lit TNT the game draws goes off. The time is the game's own – it keeps the fuse of each lit
 * TNT to make it flash white – so nothing is asked of the server and nothing is guessed about TNT one does not see.
 *
 * <p>Two things the game itself does not know are worked out from what has been seen: (1) many servers with games of their own
 * (and every server behind an old protocol) shorten the fuse and never tell the game, which goes on thinking of four seconds. The
 * first TNT that goes off early there says how long it really takes ({@link #learned}); one that lives longer than that takes it
 * back. (2) TNT lit by another explosion has a short random fuse. Newer games are told it, 1.8.9 is not ({@code told}): there such a
 * TNT counts from the longest it can have.
 *
 * <p>Only touched on the render thread. The version layer calls {@link #begin}, {@link #add} for each and {@link #end}.
 */
public final class TntClock {
    /** The game's own fuse (ticks): lit by hand, by fire or by redstone. */
    public static final int FUSE = 80;
    /** The longest fuse of TNT another explosion lights (the game: 10 to 29). */
    static final int CHAIN = 29;
    /** TNT that is gone with so much of its fuse left (ticks) went off early. */
    private static final int EARLY = 8;
    /** At most so many labels in one picture; the soonest first. */
    public static final int MOST = 24;
    /** Lit TNT closer together than this (blocks) has one label: the soonest, with how many there are. */
    static final double PILE = 0.8, PILE_UP = 1.2;
    /** An explosion lights TNT no further away (blocks) and no later (ms) than this. */
    private static final double REACH = 9;
    private static final long SOON = 250;
    /** What vanishes further away than this may simply have left the part of the world the game is told about. */
    private static final double NEAR = 32;

    /** One label: where (the middle of the top of the TNT), how long still, out of how much, and how many TNT it stands for. */
    public static final class Label {
        public double x, y, z;
        /** Ticks (1/20 s) left, with the part of a tick the picture is made at, and a full bar: the whole fuse as it is there. */
        public float left, whole;
        public int count;
        /** Blocks from the camera. */
        public double away;
    }

    /** Whether the camera sees this place (no block in front of it). */
    public interface Sight {
        boolean sees(double x, double y, double z);
    }

    private static final class Lit {
        int first, fuse;
        double x, y, z, away;
        long since, seen, frame;
        boolean chained, cart;
        float left, whole;
    }

    private static final Map<Integer, Lit> LIT = new HashMap<>();
    private static final List<Lit> ORDER = new ArrayList<>();
    private static final Label[] LABELS = new Label[MOST];
    /** The last explosions: x, y, z, when. */
    private static final double[][] BOOMS = new double[16][4];
    private static int booms;
    /** (only looked at: a world one has left must not be kept in memory) */
    private static WeakReference<Object> world = new WeakReference<>(null);
    private static String server = "";
    private static int learned;
    private static long frame, now;
    private static boolean told;

    private TntClock() {
    }

    /**
     * A new picture. `world`: the world the game shows now, `server`: which server it is on (a short fuse is learned for one server),
     * `told`: this version of the game hears from the server how long a fuse is.
     */
    public static void begin(Object world, String server, long now, boolean told) {
        if (world != TntClock.world.get()) {
            LIT.clear();
            booms = 0;
            TntClock.world = new WeakReference<>(world);
        }
        String s = server == null ? "" : server;
        if (!s.equals(TntClock.server)) {
            learned = 0;
            TntClock.server = s;
        }
        TntClock.now = now;
        TntClock.told = told;
        frame++;
    }

    /**
     * A lit TNT the game draws: its number, the fuse the game keeps for it (ticks), the middle of its top. `cart`: a minecart with TNT –
     * it always takes the game's own time.
     */
    public static void add(int id, int fuse, double x, double y, double z, boolean cart) {
        Lit t = LIT.get(id);
        if (t == null || fuse > t.fuse + 3) {
            t = new Lit();
            t.first = fuse;
            t.since = now;
            t.cart = cart;
            t.chained = !told && !cart && plain(fuse) && boomed(x, y, z, now);
            LIT.put(id, t);
        }
        t.fuse = fuse;
        t.x = x;
        t.y = y;
        t.z = z;
        t.seen = now;
        t.frame = frame;
    }

    /**
     * All of them have been added: works out what to draw, into {@link #label}; how many. `partial`: the part of a tick this picture is
     * made at, `range`: blocks.
     */
    public static int end(float partial, double cx, double cy, double cz, double range, Sight sight) {
        for (Iterator<Lit> it = LIT.values().iterator(); it.hasNext(); ) {
            Lit t = it.next();
            if (t.frame == frame) continue;
            it.remove();
            gone(t);
        }
        ORDER.clear();
        for (Lit t : LIT.values()) {
            double dx = t.x - cx, dy = t.y - cy, dz = t.z - cz;
            t.away = Math.sqrt(dx * dx + dy * dy + dz * dz);
            time(t, partial);
            if (t.away <= range) ORDER.add(t);
        }
        if (ORDER.isEmpty()) return 0;
        ORDER.sort(SOONEST);
        int n = 0, looks = 0;
        next:
        for (Lit t : ORDER) {
            for (int i = 0; i < n; i++) {
                Label l = LABELS[i];
                double dx = t.x - l.x, dz = t.z - l.z;
                if (dx * dx + dz * dz < PILE * PILE && Math.abs(t.y - l.y) < PILE_UP) {
                    l.count++;
                    continue next;
                }
            }
            // (a room full of lit TNT behind a wall must not cost a hundred looks a picture)
            if (n == MOST || ++looks > 3 * MOST) continue;
            if (sight != null && !sight.sees(t.x, t.y, t.z)) continue;
            Label l = LABELS[n] != null ? LABELS[n] : (LABELS[n] = new Label());
            n++;
            l.x = t.x;
            l.y = t.y;
            l.z = t.z;
            l.left = t.left;
            l.whole = t.whole;
            l.away = t.away;
            l.count = 1;
        }
        return n;
    }

    private static final Comparator<Lit> SOONEST = (a, b) -> a.left != b.left ? Float.compare(a.left, b.left) : Double.compare(a.away, b.away);

    public static Label label(int i) {
        return LABELS[i];
    }

    /** Two labels change places (for a game that has to be handed them from the furthest). */
    public static void swap(int a, int b) {
        Label l = LABELS[a];
        LABELS[a] = LABELS[b];
        LABELS[b] = l;
    }

    /** What this server's TNT really takes (ticks), or 0: the game's own time as far as anybody has seen. */
    static int learned() {
        return learned;
    }

    /** Nothing is known any more (the module was switched off). */
    public static void clear() {
        LIT.clear();
        booms = 0;
        world.clear();
        server = "";
        learned = 0;
    }

    /** The game was told nothing special about this fuse (a picture or two may have passed before it was first seen). */
    private static boolean plain(int fuse) {
        return fuse > FUSE - 4 && fuse <= FUSE;
    }

    private static void time(Lit t, float partial) {
        int age = t.first - t.fuse;
        int whole = t.first, all = Math.max(FUSE, t.first); // (a short fuse has a short bar from the start)
        if (!t.cart && plain(t.first)) {
            if (t.chained && age > CHAIN + 2) t.chained = false; // (not lit by that explosion after all)
            if (t.chained) whole = CHAIN;
            else if (learned > 0) {
                if (age > learned + 3) learned = 0; // it takes longer here than that one did
                else all = whole = learned;
            }
        }
        t.whole = all;
        t.left = Math.max(0, Math.min(whole - age, t.fuse) - partial);
    }

    /** One is not there any more: it went off, or it was taken away. */
    private static void gone(Lit t) {
        if (t.cart || t.away > NEAR) return;
        // (between two pictures the fuse went on burning, and the server's word may be a few ticks late or early)
        if (t.fuse - (now - t.seen) / 50 >= EARLY && plain(t.first)) {
            int life = t.first - t.fuse;
            // (what another explosion lit is always quicker, and says nothing of the others)
            if (life > CHAIN + 1) learned = life;
            else if (life < 8) return; // taken away again at once
        }
        double[] boom = BOOMS[booms++ % BOOMS.length];
        boom[0] = t.x;
        boom[1] = t.y;
        boom[2] = t.z;
        boom[3] = now;
        // the TNT it lit may have come a moment before it went
        if (!told) for (Lit o : LIT.values()) if (!o.cart && plain(o.first) && now - o.since <= SOON && near(o.x - t.x, o.y - t.y, o.z - t.z)) o.chained = true;
    }

    private static boolean boomed(double x, double y, double z, long now) {
        for (int i = Math.max(0, booms - BOOMS.length); i < booms; i++) {
            double[] b = BOOMS[i % BOOMS.length];
            if (now - b[3] <= SOON && near(b[0] - x, b[1] - y, b[2] - z)) return true;
        }
        return false;
    }

    private static boolean near(double dx, double dy, double dz) {
        return dx * dx + dy * dy + dz * dz <= REACH * REACH;
    }
}
