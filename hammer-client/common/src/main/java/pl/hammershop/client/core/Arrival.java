package pl.hammershop.client.core;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.module.Modules;

/**
 * The camera of „Wejście z efektem” ({@link Entrances}): once the world is there, it leaves the player's eyes, swings round
 * to show who has come, waits a moment and flies back into the eyes – and while it flies in, the entrance goes off.
 *
 * <p>It is the game's own third-person camera, as in photo mode: the player turns as usual, the camera only stands to the
 * side of where they look, and the game stops it at the first block in the way – so it shows nothing F5 would not show.
 * Whatever the player does – a click, a screen, F5, a hit taken – brings the first person back at once.
 */
public final class Arrival {
    /** Seconds: out of the eyes, the look at the player, back into the eyes; then the lens settles in first person. */
    static final float OUT = 1.05f, STAY = 0.55f, IN = 1.4f, SETTLE = 0.35f;
    /** The entrance begins as the camera starts to fly in. */
    static final float SHOW = OUT + STAY - 0.1f;
    /** The way back when the player wants the game now. */
    static final float QUICK = 0.18f;
    /** How far the camera goes (blocks) and how near it comes before the eyes take over. */
    static final float FAR = 5.6f, NEAR = 0.75f;
    /** Nearer than this (blocks) the camera is inside the wings. */
    static final float WITHIN = 1.1f;
    /** Where it stands to look at the player: this much round them (degrees) and this much from above. */
    static final float ROUND = 152f, ABOVE = 15f;
    /** A frame counts for no more than this: a world that stutters while it loads does not eat the flight. */
    private static final float LONGEST_FRAME = 0.05f;
    /** No picture for this long (a window in the background): it is over. */
    private static final long LOST_MS = 2500;

    private static boolean active;
    /** Seconds of the flight seen so far. */
    private static float at;
    /** Seconds of the quick way back ({@link #hurry}), 0 = not on it; and where it began. */
    private static float quick;
    private static float quickDistance, quickRound, quickAbove;
    private static long lastFrame;
    private static long lastSeen;
    private static boolean eyes;
    private static boolean hudBefore;
    private static int hurt;

    private Arrival() {
    }

    /** The camera is on its way (its last moments, in first person already, count too). */
    public static boolean active() {
        return active;
    }

    /** The camera is outside the player. */
    public static boolean outside() {
        return active && !eyes;
    }

    /**
     * The camera is so near the eyes (going out or coming back) that it stands inside what the player wears: their own wings,
     * hat and backpack are not drawn for those few frames – they would fill the picture from within.
     */
    public static boolean within() {
        return active && (eyes || distance() < WITHIN);
    }

    /** The moment for the entrance has come (or the flight was cut short). */
    static boolean due() {
        return !active || at >= SHOW || quick > 0;
    }

    /** Takes off, if this is a good moment: the player looks out of their own eyes and no other camera of ours is at work. */
    static boolean start(Platform p, long now) {
        if (active) return true;
        if (Modules.entrance == null || !Modules.entrance.camera() || !Hammer.animations()) return false;
        if (p.cameraMode() != 0 || !p.inGameFocus() || p.hudHidden() || Hammer.freelook() || p.game().health() <= 0) return false;
        active = true;
        eyes = false;
        at = 0;
        quick = 0;
        lastFrame = 0;
        lastSeen = now;
        hurt = p.game().hurtTime();
        hudBefore = p.hudHidden();
        p.setCameraMode(1);
        p.setHudHidden(true);
        return true;
    }

    /** 20 times per second: is the player already playing? */
    static void tick(Platform p, long now) {
        if (!active) return;
        if (!p.game().inWorld() || now - lastSeen > LOST_MS) {
            end(p, true);
            return;
        }
        if (eyes) return;
        if (p.cameraMode() != 1 || Modules.freelook != null && Modules.freelook.active()) {
            // F5 or freelook: the camera is somebody else's now
            end(p, false);
            return;
        }
        if (!p.inGameFocus()) {
            end(p, true);
            return;
        }
        int h = p.game().hurtTime();
        if (h > hurt || p.mouseHeld(0) || p.mouseHeld(1)) hurry();
        hurt = h;
    }

    /** The player wants the game now: straight back into the eyes. */
    private static void hurry() {
        if (quick > 0 || at >= OUT + STAY + IN - QUICK) return;
        quickDistance = distance();
        quickRound = round();
        quickAbove = above();
        quick = 0.0001f;
    }

    /** Off at once: another world, or another camera of ours (photo mode, freelook) is about to take over. */
    public static void cancel(Platform p) {
        if (active) end(p, true);
    }

    private static void end(Platform p, boolean ownEyes) {
        if (!eyes) land(p, ownEyes);
        active = false;
    }

    private static void land(Platform p, boolean ownEyes) {
        eyes = true;
        if (ownEyes) p.setCameraMode(0);
        p.setHudHidden(hudBefore);
    }

    /** Called for every picture, before the camera is placed; the game's own thread. */
    static void frame(long nanos) {
        if (!active) return;
        lastSeen = System.currentTimeMillis();
        float dt = lastFrame == 0 ? 0 : Math.max(0, Math.min(LONGEST_FRAME, (nanos - lastFrame) / 1e9f));
        lastFrame = nanos;
        at += dt;
        if (quick > 0) quick += dt;
        if (!eyes && (quick > 0 ? quick >= QUICK : at >= OUT + STAY + IN)) {
            at = OUT + STAY + IN;
            quick = 0;
            land(Hammer.platform(), true);
        }
        if (eyes && at >= OUT + STAY + IN + SETTLE) active = false;
    }

    // ───────────── where the camera is ─────────────

    private static float slow(float t) {
        t = Math.max(0, Math.min(1, t));
        return t * t * t * (t * (t * 6 - 15) + 10);
    }

    /** 0 in the eyes … 1 out there: it bursts out and comes in faster and faster – it never hangs behind the player's head. */
    private static float away() {
        if (at < OUT) {
            float rest = 1 - at / OUT;
            return 1 - rest * rest * rest;
        }
        if (at < OUT + STAY) return 1;
        float t = Math.min(1, (at - OUT - STAY) / IN);
        return 1 - t * t * (0.6f + 0.4f * t);
    }

    /** 0 = looking the player's own way … 1 = at them; gentle at both ends and done a little before the eyes are reached. */
    private static float turned() {
        if (at < OUT) return slow(at / OUT);
        if (at < OUT + STAY) return 1;
        return 1 - slow((at - OUT - STAY) / (IN * 0.88f));
    }

    private static float back() {
        float t = Math.min(1, quick / QUICK);
        return 1 - t * t * (3 - 2 * t);
    }

    /** How far behind the camera the player is, blocks. */
    static float distance() {
        if (quick > 0) return NEAR + (quickDistance - NEAR) * back();
        return NEAR + (FAR - NEAR) * away();
    }

    /** How far round the player the camera stands (degrees; 0 = behind them). It never stops quite still. */
    static float round() {
        if (quick > 0) return quickRound * back();
        float drift = 7 * slow((at - OUT * 0.8f) / (STAY + OUT * 0.4f));
        return (ROUND + drift) * turned();
    }

    /** How much the camera looks down at them instead of where they look themselves, 0–1. */
    static float above() {
        return quick > 0 ? quickAbove * back() : turned();
    }

    /** The lens opens a little on the way in and settles once in the eyes: that is what makes it rush. */
    public static double fov(double fov) {
        if (!active || quick > 0) return fov;
        float in = at - OUT - STAY;
        if (in <= 0) return fov;
        float k = in < IN ? slow(in / IN) : 1 - slow((in - IN) / SETTLE);
        return Math.min(140, fov * (1 + 0.16 * k));
    }

    public static float yaw(float yaw) {
        if (!active) return yaw;
        frame(System.nanoTime());
        return outside() ? yaw + round() : yaw;
    }

    public static float pitch(float pitch) {
        return outside() ? pitch + (ABOVE - pitch) * above() : pitch;
    }

    public static float cameraDistance(float vanilla) {
        // (the picture in which the eyes take over is still drawn from outside)
        return !active ? vanilla : eyes ? NEAR : distance();
    }

    /** Forgets everything (the tests start clean). */
    static void clear() {
        active = false;
        eyes = false;
        at = quick = 0;
        lastFrame = 0;
    }
}
