package pl.hammershop.client.core;

import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

/**
 * Hammer+ pets out in the world. Every player with a pet gets one that follows them by itself: the fox trots on the
 * ground a step behind them on their right – it walks round, hops up onto a block, falls, swims, and sits down when they
 * stand still – and the flying pets keep beside their head, lagging a little behind and leaning into fast flight.
 * Everything here is plain maths on what the game tells each tick (where the player is, what the ground under a point
 * is like); the game version only draws the pets ({@link Cosmetics#petMatrix}). The pets live on each client only, so
 * everyone with Hammer Client sees the same pet doing the same kind of thing, not the very same steps.
 *
 * <p>On its player's word ({@link PetTricks}) a pet stops following for a while: it sits down where it is, comes round
 * to the front to show a trick, runs up for a heart, or stands beside its player and dances along. This class takes it
 * there and turns it the right way; the moves themselves are {@link PetMoves}.
 */
public final class Pets {
    /** The ground under a point, from the game's blocks. */
    public interface Floor {
        /**
         * The top of what a pet can stand on in the column at (x, z), looking down from height `from` to `to`: the
         * first block there with a collision shape (its top – above `from` when that block is a wall) or the surface
         * of water or lava. water[0] is always set: true when it is a liquid. NaN when there is nothing in that range
         * or the chunk is not loaded.
         */
        double at(double x, double z, double from, double to, boolean[] water);
    }

    /** A pet between two ticks: everything its drawing needs. */
    public static final class View {
        public double x;
        public double y;
        public double z;
        /** Degrees, the game's own (0 = looking south, 90 = west). */
        public float yaw;
        /** The walking cycle (radians). */
        public float phase;
        /** How much it walks or flies: 0 standing / hovering … 1 trotting / flying fast. */
        public float amount;
        /** 0 standing … 1 sitting. */
        public float sit;
        /** The body leaning (radians, positive = nose down): a jump, fast flight. */
        public float lean;
        /** The wings' beat cycle (radians). */
        public float flap;
        /** A walker off the ground: 0 … 1. */
        public float air;
        /** A walker swimming: 0 … 1. */
        public float swim;
        /** 0 … 1: how freely it looks around (it does while standing still). */
        public float look;
        /** The pet's age in ticks, with the partial tick. */
        public float ticks;
        /** It does a trick or dances ({@link PetMoves}): which one, how much of it (0 … 1) and how far into it (seconds). */
        boolean acting;
        int act;
        float show;
        /** How far up it looks to see its player's face (radians). */
        float gaze;
        final float[] move = new float[PetMoves.SIZE];
        PetMoves.Build build;
    }

    /** One pet and where it is. */
    public static final class Pet {
        /** Its player wears big wings ({@link #winged}). */
        boolean winged;
        public final String owner;
        String id;
        Cosmetics.Item item;
        final float seed;
        double x, y, z, ox, oy, oz;
        float yaw, oyaw;
        float phase, ophase;
        float amount, oamount;
        float sit, osit;
        float lean, olean;
        float flap, oflap;
        float air, oair;
        float swim, oswim;
        float look, olook;
        double vx, vy, vz;
        float speed;
        boolean ground;
        boolean moving;
        boolean hidden = true;
        int idle;
        int stuck;
        int age;
        long seen;
        PetMoves.Build build;
        /** What it does on its player's word (PetMoves), how much of it, since when (seconds) and the emote it dances along with. */
        int act;
        float show, oshow;
        float time, otime;
        String with;
        float gaze, ogaze;
        /** What it was told and where it does it; `off`: its player went too far away, so that word no longer holds. */
        int told;
        String toldWith;
        float toldTime;
        boolean off;
        double sx, sy, sz;
        float syaw;
        /** Turned towards its player's face, wherever they go – or just to `syaw`. */
        boolean facing;

        Pet(String owner) {
            this.owner = owner;
            this.seed = (owner.hashCode() & 0xFFFF) / 65535f * 1000f;
        }

        public Cosmetics.Item item() {
            return item;
        }

        public boolean hidden() {
            return hidden;
        }

        /** What it does now ({@link PetMoves}: SIT …, NONE) – once it has got to its place – and how far into it (seconds). */
        int act() {
            return show > 0.5f ? act : PetMoves.NONE;
        }

        /** This pet `partial` of the way from the last tick to the next one. */
        public View view(float partial, View out) {
            float p = Math.max(0, Math.min(1, partial));
            out.x = ox + (x - ox) * p;
            out.y = oy + (y - oy) * p;
            out.z = oz + (z - oz) * p;
            out.yaw = oyaw + wrap(yaw - oyaw) * p;
            out.phase = ophase + (phase - ophase) * p;
            out.amount = oamount + (amount - oamount) * p;
            out.sit = osit + (sit - osit) * p;
            out.lean = olean + (lean - olean) * p;
            out.flap = oflap + (flap - oflap) * p;
            out.air = oair + (air - oair) * p;
            out.swim = oswim + (swim - oswim) * p;
            out.look = olook + (look - olook) * p;
            out.ticks = age - 1 + p + seed;
            out.gaze = ogaze + (gaze - ogaze) * p;
            out.show = oshow + (show - oshow) * p;
            out.act = act;
            out.build = build;
            out.acting = act != PetMoves.NONE && out.show > 0.002f;
            if (out.acting) {
                float t = otime + (time - otime) * p;
                PetMoves.fill(item, build, act, t, act == PetMoves.ALONG ? PetTricks.beatOf(with, t) : Math.max(0, t - PetMoves.GO) * PetTricks.BEAT, with, out.move);
            }
            return out;
        }
    }

    /** Wings of more parts than this are the big ones, two blocks wide each (Cosmetics; WingWords counts the same way). */
    static final int BIG_WINGS = 12;
    // a walker keeps to this spot: right of its player and a little behind (blocks)
    static final double WALK_SIDE = 0.85;
    static final double WALK_BACK = 0.6;
    // … beside big wings a little further out and ahead of them: behind them it would stand in the feathers
    static final double WING_SIDE = 1.05;
    static final double WING_BACK = -0.35;
    /** It sets off when the spot is further than this, and stops when it is this close. */
    static final double WALK_START = 0.7;
    static final double WALK_STOP = 0.2;
    /** Blocks per tick at most – faster than a sprinting player (0.28), so it catches up. */
    static final float WALK_MAX = 0.6f;
    /** Up to this much higher it simply steps up; more (to 1.25) it jumps. */
    static final double STEP = 0.6;
    static final double JUMP = 0.42;
    static final double GRAVITY = 0.08;
    /** How deep a swimming walker floats under the surface: its back level with the water, the head above it. */
    static final double SINK = 0.36;
    /** Radians of the walking cycle per block walked: short legs, quick steps. */
    static final float STRIDE = 6.2f;
    /** Ticks of standing still before a walker sits down. */
    static final int SIT_AFTER = 60;
    // a flyer keeps beside its player's head
    static final double FLY_SIDE = 0.75;
    static final double FLY_BACK = 0.4;
    static final double FLY_WING_SIDE = 0.95;
    static final double FLY_WING_BACK = -0.3;
    /** Further than this from its player (blocks), a pet is put back beside them at once. */
    static final double FAR = 18;
    /** A trick (but „Siad”, {@link PetTricks#SIT_FAR}) ends when its player has gone this far: it runs after them. */
    static final double SHOW_FAR = 6;
    /** This far ahead of a player looking straight on, the ground – and a pet on it – is in their sight (blocks). */
    private static final double EYES = 3.2;

    private static final Map<String, Pet> PETS = new HashMap<>();
    private static final boolean[] WATER = new boolean[1];
    private static long tick;
    private static long tickAt = System.nanoTime();

    private Pets() {
    }

    /** Every pet there is now (some may be hidden). Only touched on the game's thread. */
    public static Collection<Pet> all() {
        return Collections.unmodifiableCollection(PETS.values());
    }

    /** How far the game is between the last tick and the next one (0–1), for smooth drawing. */
    public static float partial() {
        return Math.max(0, Math.min(1, (System.nanoTime() - tickAt) / 50_000_000f));
    }

    /** Whether this player wears big wings now: their pet keeps out of them. Asked for before {@link #follow}. */
    public static void winged(String owner, String wings) {
        Pet p = PETS.get(owner);
        if (p == null) return;
        Cosmetics.Item item = wings == null ? null : Cosmetics.item(Cosmetics.WINGS, wings);
        p.winged = item != null && item.parts.size() > BIG_WINGS;
    }

    /** No world any more: every pet goes. */
    public static void clear() {
        PETS.clear();
    }

    /** A new tick starts: the players with pets are given next with {@link #follow}, then {@link #end}. */
    public static void begin() {
        tick++;
        tickAt = System.nanoTime();
    }

    /** The tick is over: the pets of players who are gone (or took their pet off) go too. */
    public static void end() {
        PETS.values().removeIf(p -> p.seen != tick);
    }

    /**
     * One player and their pet for this tick. owner: who it is (any key that stays the same); feet at (x, y, z);
     * bodyYaw: where their body looks (degrees); shown: false while they are invisible, a spectator, asleep or dead.
     */
    public static void follow(String owner, String petId, double x, double y, double z, float bodyYaw, boolean shown, Floor floor) {
        follow(owner, petId, x, y, z, bodyYaw, shown, floor, PetMoves.NONE, 0, null, false);
    }

    /**
     * The same for a pet that was given a word: `act` ({@link PetMoves}; NONE: it just follows) since `seconds` ago;
     * `with`: the emote it dances along with; `eyes`: we look through its player's own eyes, so it comes out where they
     * see all of it (from outside it stays close by their side).
     */
    static void follow(String owner, String petId, double x, double y, double z, float bodyYaw, boolean shown, Floor floor, int act, float seconds, String with, boolean eyes) {
        Cosmetics.Item item = Cosmetics.item(Cosmetics.PET, petId);
        if (item == null) return;
        Pet p = PETS.computeIfAbsent(owner, Pet::new);
        p.seen = tick;
        if (!item.id.equals(p.id)) {
            p.id = item.id;
            p.item = item;
            p.build = new PetMoves.Build(item);
            p.hidden = true;
        }
        p.ox = p.x;
        p.oy = p.y;
        p.oz = p.z;
        p.oyaw = p.yaw;
        p.ophase = p.phase;
        p.oamount = p.amount;
        p.osit = p.sit;
        p.olean = p.lean;
        p.oflap = p.flap;
        p.oair = p.air;
        p.oswim = p.swim;
        p.olook = p.look;
        p.oshow = p.show;
        p.otime = p.time;
        p.ogaze = p.gaze;
        p.age++;
        if (!shown) {
            p.hidden = true;
            return;
        }
        double r = Math.toRadians(bodyYaw);
        double fx = -Math.sin(r);
        double fz = Math.cos(r);
        // the player's right hand side
        double rx = -Math.cos(r);
        double rz = -Math.sin(r);
        word(p, x, y, z, bodyYaw, fx, fz, rx, rz, floor, act, seconds, with, eyes);
        if (item.walks) walk(p, x, y, z, bodyYaw, fx, fz, rx, rz, floor);
        else fly(p, x, y, z, bodyYaw, fx, fz, rx, rz, floor);
        if (p.phase > 6283) {
            p.phase -= 6283.1853f;
            p.ophase -= 6283.1853f;
        }
        if (p.flap > 6283) {
            p.flap -= 6283.1853f;
            p.oflap -= 6283.1853f;
        }
    }

    // ───────────── walking ─────────────

    private static void walk(Pet p, double x, double y, double z, float bodyYaw, double fx, double fz, double rx, double rz, Floor floor) {
        boolean busy = p.told != PetMoves.NONE && !p.off && !p.hidden;
        double side = p.winged ? WING_SIDE : WALK_SIDE, back = p.winged ? WING_BACK : WALK_BACK;
        double tx = busy ? p.sx : x + rx * side - fx * back;
        double tz = busy ? p.sz : z + rz * side - fz * back;
        double fromX = p.x - x;
        double fromZ = p.z - z;
        // too far behind (a teleport, a gallop on a horse), far above its player (they went down a hole) or stuck
        if (p.hidden || fromX * fromX + fromZ * fromZ > FAR * FAR || p.y - y > 6 || p.y - y < -30 || p.stuck > 40) {
            // (back) beside its player: on the ground under that spot – or under the player when the spot is in a
            // wall – and nowhere while there is no ground under them at all (flying high over the sea)
            double sx = tx;
            double sz = tz;
            double g = floor.at(tx, tz, y + 1.5, y - 24, WATER);
            if (Double.isNaN(g) || g > y + 1.5) {
                sx = x;
                sz = z;
                g = floor.at(x, z, y + 1, y - 24, WATER);
            }
            if (Double.isNaN(g) || g > y + 1.5) {
                p.hidden = true;
                return;
            }
            place(p, sx, WATER[0] ? g - SINK : g, sz, bodyYaw);
            p.swim = p.oswim = WATER[0] ? 1 : 0;
            return;
        }
        double dx = tx - p.x;
        double dz = tz - p.z;
        double d = Math.hypot(dx, dz);
        if (!p.moving && d > (busy ? 0.3 : WALK_START)) p.moving = true;
        else if (p.moving && d < (busy ? 0.1 : WALK_STOP)) p.moving = false;
        // it gets up before it walks off
        float want = p.moving && p.sit < 0.3f ? (float) Math.min(WALK_MAX, (busy ? 0.09 : 0.05) + d * 0.21) : 0;
        p.speed += Math.max(busy ? -0.12f : -0.07f, Math.min(busy ? 0.08f : 0.045f, want - p.speed));
        if (p.speed < 0.004f && !p.moving) p.speed = 0;
        double step = Math.min(p.speed, d);
        double bx = p.x;
        double bz = p.z;
        if (step > 1e-4) {
            double mx = dx / d * step;
            double mz = dz / d * step;
            // straight on, or sliding along a wall
            if (!stepTo(p, p.x + mx, p.z + mz, y, floor) && !stepTo(p, p.x + mx, p.z, y, floor)) stepTo(p, p.x, p.z + mz, y, floor);
        }
        fall(p, floor);
        double moved = Math.hypot(p.x - bx, p.z - bz);
        // the legs go with the ground covered; facing where it goes, or – standing – the way its player looks
        p.phase += (float) moved * STRIDE * (p.swim > 0.5f ? 0.6f : 1);
        p.amount += (Math.min(1f, (float) moved / 0.11f) - p.amount) * 0.35f;
        if (moved > 0.008) turn(p, (float) Math.toDegrees(Math.atan2(-(p.x - bx), p.z - bz)), 24);
        else if (busy) turn(p, p.facing ? towards(p, x, z) : p.syaw, 16);
        else if (p.idle > 8) turn(p, bodyYaw, 4);
        boolean still = !p.moving && moved < 0.004 && p.ground && p.swim < 0.5f;
        p.idle = still && (!busy || p.told == PetMoves.SIT) ? p.idle + 1 : 0;
        if (busy && still && p.told == PetMoves.SIT) p.idle = Math.max(p.idle, SIT_AFTER + 1); // at once, on the word
        p.sit += Math.max(-0.2f, Math.min(0.1f, (p.idle > SIT_AFTER ? 1 : 0) - p.sit));
        p.look += ((p.moving || busy ? 0 : 1) - p.look) * (busy ? 0.25f : 0.06f);
        perform(p, x, y, z, busy, d < 0.45 || p.stuck > 6);
        p.air += ((p.ground || p.swim > 0.5f ? 0 : 1) - p.air) * 0.4f;
        p.lean = p.ground ? p.lean * 0.6f : (float) Math.max(-0.4, Math.min(0.35, -p.vy * 1.3));
        // walking into a wall it cannot get over: after two seconds it comes round by itself
        p.stuck = p.moving && d > 2.5 && moved < 0.01 ? p.stuck + 1 : 0;
    }

    /** Walks to (nx, nz) when it can: false in front of a wall, a deep drop or a step it is still jumping up. */
    private static boolean stepTo(Pet p, double nx, double nz, double ownerY, Floor floor) {
        double g = floor.at(nx, nz, p.y + 1.3, p.y - 8, WATER);
        if (!Double.isNaN(g)) {
            if (g > p.y + 1.3) return false;
            if (g > p.y + STEP) {
                // up a block: jump, and go on only once high enough
                if (p.ground && p.swim < 0.5f) {
                    p.vy = JUMP;
                    p.ground = false;
                }
                if (p.y + 0.05 < g && !(p.swim > 0.5f && g < p.y + 1.0)) return false;
            }
        } else if (ownerY > p.y - 2) {
            return false; // no ground for 8 blocks: it does not jump off a cliff after a player who did not go down
        }
        p.x = nx;
        p.z = nz;
        return true;
    }

    /** Stands on the ground, steps up a little, falls or swims. */
    private static void fall(Pet p, Floor floor) {
        double g = floor.at(p.x, p.z, p.y + STEP, p.y - 8, WATER);
        boolean water = !Double.isNaN(g) && WATER[0];
        if (water) {
            // floating with its back level with the surface, the head held up
            double top = g - SINK;
            if (p.vy > 0 && p.y < g) {
                p.y += p.vy;
                p.vy -= GRAVITY;
            } else {
                p.y += (top - p.y) * 0.3;
                p.vy = 0;
            }
            p.ground = true;
            p.swim += (1 - p.swim) * 0.3f;
            return;
        }
        p.swim += (0 - p.swim) * 0.3f;
        if (!Double.isNaN(g) && p.vy <= 0 && p.y <= g + 1e-3) {
            p.y = g;
            p.vy = 0;
            p.ground = true;
            return;
        }
        // like the game's own mobs: move, then gravity and air drag (a jump of 0.42 goes 1.25 blocks up)
        p.y += p.vy;
        p.vy = (p.vy - GRAVITY) * 0.98;
        p.ground = false;
        if (!Double.isNaN(g) && p.y <= g) {
            p.y = g;
            p.vy = 0;
            p.ground = true;
        }
    }

    // ───────────── flying ─────────────

    private static void fly(Pet p, double x, double y, double z, float bodyYaw, double fx, double fz, double rx, double rz, Floor floor) {
        float t = p.age + p.seed;
        // its own little wander round the spot, so it never hangs dead still
        double side = p.winged ? FLY_WING_SIDE : FLY_SIDE, back = p.winged ? FLY_WING_BACK : FLY_BACK;
        double tx = x + rx * side - fx * back + Math.sin(t / 37.0) * 0.12;
        double ty = y + p.item.hover + Math.sin(t / 23.0) * 0.07;
        double tz = z + rz * side - fz * back + Math.cos(t / 41.0) * 0.12;
        boolean busy = p.told != PetMoves.NONE && !p.off && !p.hidden;
        boolean sits = busy && p.told == PetMoves.SIT;
        if (busy) {
            tx = p.sx;
            ty = p.sy;
            tz = p.sz;
        }
        double fromX = p.x - x;
        double fromY = p.y - y;
        double fromZ = p.z - z;
        if (p.hidden || fromX * fromX + fromY * fromY + fromZ * fromZ > FAR * FAR) {
            place(p, tx, ty, tz, bodyYaw);
            p.vx = p.vy = p.vz = 0;
            return;
        }
        // pulled towards the spot like on a soft spring, slowed by the air
        double pull = busy ? 0.09 : 0.05;
        double air = busy ? 0.72 : 0.84;
        p.vx = (p.vx + (tx - p.x) * pull) * air;
        p.vy = (p.vy + (ty - p.y) * pull) * air;
        p.vz = (p.vz + (tz - p.z) * pull) * air;
        double v = Math.sqrt(p.vx * p.vx + p.vy * p.vy + p.vz * p.vz);
        if (v > 1.2) {
            p.vx *= 1.2 / v;
            p.vy *= 1.2 / v;
            p.vz *= 1.2 / v;
        }
        p.x += p.vx;
        p.y += p.vy;
        p.z += p.vz;
        // never through the ground under it
        double g = floor.at(p.x, p.z, p.y + 0.5, p.y - 1, WATER);
        double above = sits ? p.item.bottom : 0.2;
        if (!Double.isNaN(g) && g <= p.y + 0.5 && p.y < g + above) {
            p.y = g + above;
            p.vy = Math.max(0, p.vy);
        }
        double h = Math.hypot(p.vx, p.vz);
        double left = Math.hypot(tx - p.x, tz - p.z);
        if (busy && left < 0.9) turn(p, p.facing ? towards(p, x, z) : p.syaw, 18);
        else if (h > 0.035) turn(p, (float) Math.toDegrees(Math.atan2(-p.vx, p.vz)), 14);
        else turn(p, bodyYaw, 4);
        float fast = (float) Math.min(1, h / 0.32 + Math.max(0, p.vy) * 2.5);
        p.amount += (fast - p.amount) * 0.25f;
        p.lean += ((float) Math.min(0.5, h * 1.5) - p.lean) * 0.2f;
        // the wings beat about twice a second hovering, four times a second flying fast
        p.flap += (float) (2 * Math.PI / (13 - 7 * p.amount));
        p.look += ((h < 0.05 && !busy ? 1 : 0) - p.look) * (busy ? 0.25f : 0.05f);
        // landed: it folds its wings
        p.sit += Math.max(-0.15f, Math.min(0.12f, (sits && left < 0.25 && p.y - ty < 0.06 ? 1 : 0) - p.sit));
        perform(p, x, y, z, busy, left < 0.5);
    }

    // ───────────── on its player's word ─────────────

    /** Takes in what the pet is told this tick; a new word finds it a place to do it at. */
    private static void word(Pet p, double x, double y, double z, float bodyYaw, double fx, double fz, double rx, double rz, Floor floor, int act, float seconds, String with, boolean eyes) {
        if (act == PetMoves.NONE || p.hidden) {
            // (one that is not there yet takes the word in once it has come)
            p.told = PetMoves.NONE;
            p.toldWith = null;
            p.off = false;
            return;
        }
        boolean fresh = act != p.told || !java.util.Objects.equals(with, p.toldWith) || seconds < p.toldTime - 0.5f;
        p.told = act;
        p.toldWith = with;
        p.toldTime = seconds;
        if (!fresh) {
            // its player walked off: a sitting pet gets up when they are far away, the others leave it at that sooner
            double far = act == PetMoves.SIT ? PetTricks.SIT_FAR : SHOW_FAR;
            double dx = p.x - x;
            double dy = p.y - y;
            double dz = p.z - z;
            if (dx * dx + dy * dy + dz * dz > far * far) p.off = true;
            return;
        }
        p.off = false;
        p.stuck = 0;
        p.facing = act != PetMoves.ALONG;
        p.syaw = bodyYaw;
        boolean walks = p.item.walks;
        switch (act) {
            case PetMoves.SIT -> {
                p.sx = p.x;
                p.sy = p.y;
                p.sz = p.z;
                // where it is – or, seen through its player's eyes, out in front
                if (eyes) stand(p, x, y, z, fx, fz, rx, rz, EYES, 0.5, floor);
                if (!walks) {
                    // down onto whatever is under it (over a hole it stays in the air)
                    double g = floor.at(p.sx, p.sz, p.y + 0.3, p.y - 8, WATER);
                    if (!Double.isNaN(g) && g <= p.y + 0.3) p.sy = g + p.item.bottom + (WATER[0] ? 0.05 : 0);
                }
            }
            case PetMoves.LOVE -> {
                boolean far = eyes && walks;
                if (!stand(p, x, y, z, fx, fz, rx, rz, far ? EYES - 0.4 : eyes ? 1.5 : 0.55, eyes ? 0.2 : 0.7, floor)) stand(p, x, y, z, fx, fz, rx, rz, 0.3, 0.75, floor);
                if (!walks) p.sy = y + 1.4;
            }
            case PetMoves.ALONG -> {
                // beside its player, a little apart, facing the same way
                if (!stand(p, x, y, z, fx, fz, rx, rz, 0.1, 1.15, floor)) stand(p, x, y, z, fx, fz, rx, rz, 0.1, -1.15, floor);
                if (!walks) p.sy = y + p.item.hover - 0.2;
            }
            default -> {
                // out in front, a little to the right, where its player sees it – or beside them when there is no room
                if (!stand(p, x, y, z, fx, fz, rx, rz, eyes ? EYES : 1.1, eyes ? 0.5 : 1.0, floor) && !stand(p, x, y, z, fx, fz, rx, rz, 1.2, 0.3, floor)) stand(p, x, y, z, fx, fz, rx, rz, 0.1, 1.1, floor);
                if (!walks) p.sy = y + Math.min(1.25, p.item.hover);
            }
        }
    }

    /**
     * The place `ahead` in front of the player and `right` of them becomes the pet's stage, when a walker can stand
     * there (dry, no more than a block up or down); otherwise it stays where it is – false.
     */
    private static boolean stand(Pet p, double x, double y, double z, double fx, double fz, double rx, double rz, double ahead, double right, Floor floor) {
        double sx = x + fx * ahead + rx * right;
        double sz = z + fz * ahead + rz * right;
        double g = floor.at(sx, sz, y + 1.3, y - 2, WATER);
        boolean ok = p.item.walks ? !Double.isNaN(g) && g <= y + 1.2 && !WATER[0] : Double.isNaN(g) || g < y + 0.6;
        p.sx = ok ? sx : p.x;
        p.sy = p.y;
        p.sz = ok ? sz : p.z;
        return ok;
    }

    /** Brings the show up once the pet is at its place, and down again when it is over. */
    private static void perform(Pet p, double x, double y, double z, boolean busy, boolean there) {
        if (busy && (p.act == p.told && java.util.Objects.equals(p.with, p.toldWith) || p.show <= 0)) {
            if (p.act != p.told || p.show <= 0) {
                p.act = p.told;
                p.with = p.toldWith;
                p.otime = p.toldTime - 0.05f;
            }
            p.time = p.toldTime;
            if (Math.abs(p.time - p.otime) > 0.5f) p.otime = p.time - 0.05f;
            // (it is late: whatever is left of the trick it still does)
            boolean on = there || p.show > 0 || p.time > PetMoves.GO + 0.8f;
            if (on) p.show = Math.min(1, p.show + 0.2f);
        } else {
            // over, or something else comes next: out of it first
            p.show = Math.max(0, p.show - 0.2f);
            p.time += 0.05f;
            if (p.show <= 0) p.act = PetMoves.NONE;
        }
        // up at its player's face: by how far away and how much higher that is
        float up = 0;
        if (busy && p.facing && there) {
            double dist = Math.hypot(p.x - x, p.z - z);
            double head = p.y + (p.item.walks ? 0.4 : 0.1);
            up = (float) Math.max(-0.25, Math.min(0.55, Math.atan2(y + 1.6 - head, Math.max(0.4, dist)) * 0.75));
        }
        p.gaze += (up - p.gaze) * 0.2f;
    }

    /** The way (degrees) from the pet to its player. */
    private static float towards(Pet p, double x, double z) {
        double dx = x - p.x;
        double dz = z - p.z;
        return dx * dx + dz * dz < 0.01 ? p.yaw : (float) Math.toDegrees(Math.atan2(-dx, dz));
    }

    /** The player has gone too far from a pet that was told to do something: that word no longer holds. */
    static boolean released(String owner) {
        Pet p = PETS.get(owner);
        return p != null && p.off;
    }

    // ───────────── helpers ─────────────

    /** Puts a pet somewhere at once (no sliding there between two ticks). */
    private static void place(Pet p, double x, double y, double z, float yaw) {
        p.x = p.ox = x;
        p.y = p.oy = y;
        p.z = p.oz = z;
        p.yaw = p.oyaw = yaw;
        p.vy = 0;
        p.speed = 0;
        p.ground = true;
        p.moving = false;
        p.hidden = false;
        p.stuck = 0;
        p.idle = 0;
        p.sit = p.osit = 0;
        p.air = p.oair = 0;
        p.lean = p.olean = 0;
        p.show = p.oshow = 0;
        p.gaze = p.ogaze = 0;
        p.act = PetMoves.NONE;
    }

    private static void turn(Pet p, float to, float most) {
        float d = wrap(to - p.yaw);
        p.yaw += Math.max(-most, Math.min(most, d));
        p.yaw = wrap(p.yaw);
        // keep the previous yaw on the same side of the wrap, so drawing turns the short way
        p.oyaw = p.yaw - wrap(p.yaw - p.oyaw);
    }

    static float wrap(float deg) {
        float d = deg % 360;
        if (d >= 180) d -= 360;
        if (d < -180) d += 360;
        return d;
    }
}
