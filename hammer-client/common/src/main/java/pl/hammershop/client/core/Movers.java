package pl.hammershop.client.core;

import pl.hammershop.client.module.Modules;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Who walks how, and when it may be seen: for every drawn player the walk and the pose they wear ({@link Styles#WALK},
 * {@link Styles#POSE}) come in and go out softly, laid over the game's own animation by {@link Moves#lay}.
 *
 * <p>The rule (the owner's „legit” line): a look, never an advantage. Nothing is sent, the player and the hitbox are the
 * game's; and whatever matters in a fight looks as the game shows it – the arm that strikes, draws a bow, blocks, throws,
 * eats or holds a loaded crossbow is the game's the very moment it begins ({@link Seen#rightBusy}), and there is no walk and no
 * pose at all while the player sneaks, swims, crawls, glides, climbs, rides, sleeps, dies or plays an emote
 * ({@link Seen#upright}). A pose waits until the player really just stands, and is gone with the first step, blow or hit.
 */
public final class Movers {
    /** What the game says about a player in the moment they are drawn – filled in anew for each of them. */
    public static final class Seen {
        /** The game's walking counter and how fast it runs (0 standing … 1 walking and running). */
        public float limb, speed;
        /** The way the body faces (degrees). */
        public float bodyYaw;
        public boolean sprinting;
        /** On their feet and doing nothing the game has an animation of its own for. */
        public boolean upright;
        public boolean grounded;
        /** Hit a moment ago. */
        public boolean hurt;
        /** The arm does something of the game's own: a blow, a bow, a shield, a meal, a loaded crossbow. */
        public boolean rightBusy, leftBusy;
        public boolean rightHolds, leftHolds;
        /** How fast they go up (blocks a tick; below 0: down). */
        public float rise;
        /** In water, or flying about: no jump, however far from the ground. */
        public boolean floats;
    }

    /** How long coming in and going out takes, the same for one arm after a blow and for an item taken into the hand (ms). */
    static final float EASE_MS = 200;
    /** An arm that struck stays the game's for this long after (a fight does not flicker), and the pose for longer. */
    static final long ARM_REST_MS = 450, CALM_MS = 1600;
    /** Standing this long before the pose begins; under this pace somebody stands. */
    static final long STAND_MS = 220;
    static final float STANDS = 0.045f;
    /** Not drawn for this long: they are seen anew, as if they had always been like that; for the second: forgotten. */
    private static final long GONE_MS = 600, FORGET_MS = 20_000;
    /** The jump: going up faster than this somebody jumped, falling faster than that they fell from high up; the longest look of a slow flight; the landing. */
    static final float JUMPS = 0.06f, FALLS = 0.45f;
    static final long HANG_MS = 760, LAND_MS = 320;
    /** The parts of one picture (the skin, each piece of armour) are posed one after another: all of them get the same moment. */
    private static final long SAME_MS = 3;

    /** One player: what they wear as it is shown now, and how far everything has come. All ease between 0 and 1. */
    static final class Mover {
        long at, stoodAt, calmAt, poseAt, rightAt, leftAt;
        String walk, pose;
        /** Allowed at all; the walk and the pose of now; sprinting; the arms; the hands; the turn of the body. */
        float on, walkOn, poseOn, run, right = 1, left = 1, holdR, holdL, turn;
        float yaw;
        /** The jump: since when off the ground (0: on it), when they landed, whether it is one, how much of it is seen, its pace, whose knee it is. */
        long offAt, landAt;
        boolean leaps, knee, fell;
        float air, pace;
    }

    private static final Map<String, Mover> MOVERS = new ConcurrentHashMap<>();
    private static final float[] POSE = new float[Emotes.SIZE], STAND = new float[Emotes.SIZE];
    private static long sweptAt;

    private Movers() {
    }

    /** Is anything to be shown at all? (The module, and the game version can pose a player.) */
    public static boolean on() {
        return Modules.moves != null && Modules.moves.enabled();
    }

    /** The walk (or the pose) somebody wears now – account as 32 hex digits; self: the player's own – or null. */
    public static String of(String slot, String uuid, boolean self) {
        if (!on()) return null;
        if (self) return Modules.moves.own() ? Styles.own(slot) : null;
        return Modules.moves.others() ? Styles.other(uuid, slot) : null;
    }

    /**
     * Lays what this player wears over the joints the game has just posed. False: nothing was changed. `who`: anything that
     * tells players apart (their account).
     */
    public static boolean pose(String who, boolean self, Seen s, long now, float[] rig) {
        if (who == null) return false;
        String walk = of(Styles.WALK, who, self), pose = of(Styles.POSE, who, self);
        boolean jump = jumps(who, self);
        Mover m = MOVERS.get(who);
        if (m == null) {
            if (walk == null && pose == null && !jump) return false;
            sweep(now);
            MOVERS.put(who, m = new Mover());
        }
        step(m, walk, pose, s, now);
        return lay(m, s, now, rig, jump);
    }

    /** „Animacja skoku”: one and the same for everybody who plays on Hammer Client – nothing to pick, nothing to buy. */
    static boolean jumps(String who, boolean self) {
        return Modules.moves != null && Modules.moves.jump() && (self || Modules.moves.others() && Presence.hammer(who));
    }

    /** Everything a step further, by the time that has passed since this player was last drawn. */
    static void step(Mover m, String walk, String pose, Seen s, long now) {
        long passed = now - m.at;
        if (m.at != 0 && passed >= 0 && passed < SAME_MS) return;
        boolean anew = m.at == 0 || passed < 0 || passed > GONE_MS;
        m.at = now;
        float by = anew ? 1 : passed / EASE_MS;
        boolean busy = s.rightBusy || s.leftBusy;
        if (s.rightBusy) m.rightAt = now;
        if (s.leftBusy) m.leftAt = now;
        if (busy || s.hurt) m.calmAt = now;
        boolean walks = s.speed > STANDS;
        if (walks || !s.grounded || !s.upright) m.stoodAt = now;
        if (anew) {
            // (somebody who comes into sight standing has been standing)
            if (!walks) m.stoodAt = now - STAND_MS;
            if (!busy && !s.hurt) m.calmAt = now - CALM_MS;
            m.yaw = s.bodyYaw;
            m.turn = 0;
        }
        m.on = to(m.on, s.upright, by);
        m.run = to(m.run, s.sprinting, by * 0.8f);
        // an arm is the game's at once, and only slowly the look's again
        m.right = s.rightBusy ? 0 : to(m.right, anew || now - m.rightAt >= ARM_REST_MS, by);
        m.left = s.leftBusy ? 0 : to(m.left, anew || now - m.leftAt >= ARM_REST_MS, by);
        m.holdR = to(m.holdR, s.rightHolds, by);
        m.holdL = to(m.holdL, s.leftHolds, by);
        // how sharply the body turns: four radians a second are as much as there is
        if (!anew) {
            float turned = (float) Math.IEEEremainder(s.bodyYaw - m.yaw, 360) / Math.max(1, passed) * 1000 * (float) (Math.PI / 180);
            float want = Math.max(-1, Math.min(1, -turned / 4));
            m.turn += (want - m.turn) * Math.min(1, passed / 260f);
            m.yaw = s.bodyYaw;
        }
        air(m, s, now, passed, anew, by);
        // another one picked: the old one goes first
        boolean stands = !walks && now - m.stoodAt >= STAND_MS && now - m.calmAt >= CALM_MS;
        boolean other = m.walk != null && !m.walk.equals(walk);
        m.walkOn = to(m.walkOn, walk != null && !other, by);
        if (m.walkOn <= 0 || m.walk == null) {
            if (anew || other) m.walkOn = walk == null ? 0 : anew ? 1 : 0;
            m.walk = walk;
        }
        boolean next = m.pose != null && !m.pose.equals(pose);
        m.poseOn = to(m.poseOn, pose != null && !next && stands, stands ? by * 0.7f : by * 1.3f);
        if (m.poseOn <= 0 || m.pose == null) {
            m.pose = pose;
            m.poseAt = now;
            if (anew && stands && pose != null) m.poseOn = 1;
        }
    }

    /** Off the ground, over the top, down and on the feet again. */
    private static void air(Mover m, Seen s, long now, long passed, boolean anew, float by) {
        if (anew) {
            m.offAt = m.landAt = 0;
            m.leaps = false;
            m.air = 0;
        }
        if (s.grounded || s.floats || !s.upright) {
            if (m.leaps && s.grounded && s.upright) m.landAt = now;
            m.leaps = m.fell = false;
            m.offAt = 0;
        } else {
            // (another player's short touch of the ground between two jumps is often not told: down and up again is a new one)
            if (m.offAt == 0 || m.fell && s.rise > JUMPS) {
                m.offAt = now;
                m.leaps = m.fell = false;
            }
            if (s.rise < -JUMPS) m.fell = true;
            if (!m.leaps && (s.rise > JUMPS && now - m.offAt < 250 || s.rise < -FALLS)) {
                m.leaps = true;
                m.knee = !m.knee;
                m.pace = s.rise > 0 ? 1 : 0;
                m.landAt = 0;
            }
            float want = Math.max(-1, Math.min(1, s.rise / 0.34f));
            m.pace += (want - m.pace) * Math.min(1, passed / 60f);
        }
        // (who hangs in the air – slow falling, a creative flight – stands in it as the game has them)
        m.air = to(m.air, m.leaps && (now - m.offAt < HANG_MS || s.rise < -0.3f), by * 2.2f);
    }

    private static boolean lay(Mover m, Seen s, long now, float[] rig, boolean jump) {
        float on = soft(m.on);
        if (on <= 0) return false;
        // the walk comes with the first step: the longer the steps, the more of it
        float walk = m.walk == null ? 0 : soft(m.walkOn) * soft(s.speed / 0.4f) * on;
        float pose = m.pose == null ? 0 : soft(m.poseOn) * on;
        float air = jump ? soft(m.air) * on : 0, down = jump && m.landAt > 0 ? (now - m.landAt) / (float) LAND_MS : 1;
        float feet = down >= 0 && down < 1 ? (1 - soft((down - 0.3f) / 0.7f)) * (1 - 0.5f * soft(s.speed)) * on : 0;
        if (walk <= 0 && pose <= 0 && air <= 0 && feet <= 0) return false;
        if (walk <= 0 && pose <= 0) POSE[Emotes.WEIGHT] = 0;
        if (walk > 0) Moves.walk(m.walk, s.limb * Moves.CYCLES * Moves.rate(m.walk), s.speed, soft(m.run), m.turn, soft(m.holdR), soft(m.holdL), POSE);
        if (pose > 0) Moves.pose(m.pose, (now - m.poseAt) / 1000f, soft(m.holdR), soft(m.holdL), walk > 0 ? STAND : POSE);
        if (walk > 0 && pose > 0) Moves.mix(POSE, STAND, pose / (walk + pose));
        POSE[Emotes.WEIGHT] *= Math.min(1, walk + pose);
        if (feet > 0) {
            Moves.land(down, s.speed, soft(m.holdR), soft(m.holdL), STAND);
            over(POSE, STAND, feet);
        }
        if (air > 0) {
            Moves.leap(m.pace, soft(m.run), m.knee, soft(m.holdR), soft(m.holdL), STAND);
            over(POSE, STAND, air);
        }
        Moves.lay(POSE, soft(m.right), soft(m.left), rig);
        return true;
    }

    /** `top` laid over `pose` by `w`: whatever was there before gives way by as much. */
    private static void over(float[] pose, float[] top, float w) {
        float was = pose[Emotes.WEIGHT], all = was + w - was * w;
        if (all <= 0) return;
        if (was <= 0) System.arraycopy(top, 0, pose, 0, Emotes.SIZE);
        else Moves.mix(pose, top, w / all);
        pose[Emotes.WEIGHT] = all;
    }

    /** Towards 1 (or back to 0) by `by`. */
    private static float to(float v, boolean up, float by) {
        return up ? Math.min(1, v + by) : Math.max(0, v - by);
    }

    private static float soft(float v) {
        return v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v);
    }

    /** Forgets who has not been drawn for a while. */
    private static void sweep(long now) {
        if (now - sweptAt < FORGET_MS && now >= sweptAt) return;
        sweptAt = now;
        MOVERS.values().removeIf(m -> now - m.at > FORGET_MS || now < m.at);
    }

    /** Another world: everybody is seen anew. */
    public static void clear() {
        MOVERS.clear();
    }

    /** For the tests. */
    static Mover of(String who) {
        return MOVERS.get(who);
    }
}
