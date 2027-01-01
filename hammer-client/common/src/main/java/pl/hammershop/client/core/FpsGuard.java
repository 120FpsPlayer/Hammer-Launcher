package pl.hammershop.client.core;

/**
 * „Strażnik FPS”: keeps the game at the frames per second the player asked for. As long as it is fast enough nothing happens.
 * When it falls below – a fight, a crowd, an explosion, a wide field of view, a big base – things are taken away step by step,
 * those nobody misses first: some particles, dropped items far away, chests and mobs far away, a little of the world's resolution
 * (the HUD keeps all of it), then the fog comes nearer (what lies behind it is not drawn at all). When there is room again they come back, one by one.
 *
 * Only what the player sees on their own screen changes, other players are always drawn, and nothing it does needs the world to
 * be built again – so a step costs nothing by itself.
 *
 * It learns from what happens: a step that brought no frames is given back (then the processor or the server is what the game
 * waits for, and less scenery would only look worse), and after a step back that did not hold it waits twice as long before
 * the next try, so the picture does not pump in and out.
 */
public final class FpsGuard {
    /** All there is to take: 0 = nothing. */
    public static final int STEPS = 10;
    /** A look at the frames takes this long. */
    static final long WINDOW = 500_000_000L;
    /** Right after a step the frames do not count: culling and the fog need a moment. */
    private static final long SETTLE = 250_000_000L;
    /** Windows at the target before something comes back, and the most they can grow to. */
    private static final int PATIENCE = 12, MOST = 240;
    /** After steps that brought nothing it lets the game be for so many windows. */
    private static final int REST = 60;

    private int level;
    private int patience = PATIENCE, good, bad, rest, restFor = REST;
    private long since, last;
    private int frames = -1;
    private boolean lowered;
    private float fps;
    /** The row of steps being taken: where it began, and the FPS there. */
    private int from;
    private float fromFps;
    private boolean climbing;
    /** Looking whether they were worth it: everything of the row is back for a moment. */
    private int proving, top;
    private float topFps, sum, lately;
    private boolean proven;

    /** Steps taken away now. */
    public int level() {
        return level;
    }

    /** How much is taken, 0–1. */
    public float share() {
        return level / (float) STEPS;
    }

    /** What the last look showed. */
    public float fps() {
        return fps;
    }

    /** Everything back at once: switched off, another world. */
    public void reset() {
        level = 0;
        patience = PATIENCE;
        restFor = REST;
        good = bad = rest = proving = 0;
        since = last = 0;
        frames = -1;
        lowered = climbing = proven = false;
        lately = 0;
    }

    /**
     * Once a frame. counts: the player is playing – no menu, the window in front, the world loaded; limit: the most frames the
     * game may draw now (its own limit, VSync), 0 = no limit.
     */
    public void frame(long now, boolean counts, float target, float limit) {
        long gap = now - last;
        last = now;
        if (!counts || gap < 0 || gap > 400_000_000L || since == 0) { // (a menu, a loading screen, a stutter of half a second: no measure of the scene)
            since = now + SETTLE;
            frames = -1;
            return;
        }
        if (now < since) return;
        if (frames < 0) { // the window opens with this frame
            since = now;
            frames = 0;
            return;
        }
        frames++;
        long took = now - since;
        if (took < WINDOW) return;
        look(frames * 1e9f / took, limit > 0 ? Math.min(target, limit) : target, limit);
        since = now + SETTLE;
        frames = -1;
    }

    /** One look: so many frames per second, so many wanted. */
    public void look(float fps, float target, float limit) {
        this.fps = fps;
        float two = lately > 0 ? (lately + fps) / 2 : fps; // (one look alone is a roll of the dice)
        lately = fps;
        if (proving > 0) {
            prove(fps);
            return;
        }
        if (rest > 0) rest--;
        if (fps < target * 0.94f) {
            good = 0;
            if (lowered) { // what came back was too much
                lowered = false;
                patience = Math.min(MOST, patience * 2);
                level = Math.min(STEPS, level + 1);
                return;
            }
            if (++bad < 2 || rest > 0) return;
            bad = 0;
            if (!climbing) {
                climbing = true;
                proven = false;
                from = level;
                fromFps = two;
            } else if (!proven && level - from >= 3 && two < fromFps * (1 + 0.015f * (level - from))) {
                // three steps and hardly a frame more: look at it without them
                top = level;
                topFps = two;
                level = from;
                proving = 3;
                sum = 0;
                return;
            }
            level = Math.min(STEPS, level + (fps < target * 0.7f ? 2 : 1));
            return;
        }
        bad = 0;
        climbing = false;
        good++;
        if (lowered && good >= 6) { // it holds
            lowered = false;
            patience = Math.max(PATIENCE, patience / 2);
        }
        // far above the target (and no limit in the way): there is room, no need to wait
        boolean plenty = fps > target * 1.3f && !(limit > 0 && fps > limit * 0.9f);
        if (level > 0 && !lowered && good >= (plenty ? 3 : patience)) {
            level--;
            lowered = true;
            good = 0;
        }
    }

    /** The steps are back for three looks (the first does not count): was it slower without them? */
    private void prove(float fps) {
        proving--;
        if (proving == 2) return;
        sum += fps;
        if (proving > 0) return;
        lately = 0;
        if (sum / 2 < topFps * 0.97f) { // it was: the scene itself had got heavier
            level = top;
            proven = true;
            restFor = REST;
        } else { // it was not: the processor, the server or something else holds the game back
            climbing = false;
            rest = restFor;
            restFor = Math.min(MOST * 2, restFor * 2);
        }
    }

    // ───────────── what a step is ─────────────

    private static final float[] PARTICLES = {1f, 0.7f, 0.5f, 0.4f, 0.35f, 0.3f, 0.25f, 0.2f, 0.15f, 0.12f, 0.1f};
    /** Blocks past which dropped items, orbs, frames … are not drawn (0 = no limit). */
    private static final float[] SMALL_THINGS = {0, 40, 32, 28, 24, 24, 20, 20, 16, 16, 16};
    private static final float[] MOBS = {0, 0, 72, 64, 56, 48, 48, 40, 40, 36, 32};
    private static final float[] BLOCKS = {0, 0, 48, 40, 36, 32, 32, 28, 24, 24, 24};
    /** The fog ends at this share of what the player has set. */
    private static final float[] FOG = {1f, 1f, 1f, 0.90f, 0.80f, 0.72f, 0.64f, 0.57f, 0.50f, 0.44f, 0.38f};
    /** The world's picture shrinks to this share of the screen (each way) – made sharp again, it is missed less than the far land. */
    private static final float[] SIZE = {1f, 1f, 0.94f, 0.90f, 0.86f, 0.82f, 0.78f, 0.74f, 0.70f, 0.65f, 0.60f};
    /** … and the fog where that helps along: it has to come less near. */
    private static final float[] FOG_TOO = {1f, 1f, 1f, 1f, 0.93f, 0.86f, 0.78f, 0.70f, 0.62f, 0.54f, 0.46f};
    /** From this step on the sky, the cosmetics of others and our effects are drawn in their light form. */
    private static final int LIGHT = 3;

    /** What is taken at one step; 0 blocks = no limit. */
    public record Shape(float particles, float smallThings, float mobs, float blocks, float fogAlone, float fogToo, float size, boolean light) {
        /** too: the world's picture shrinks as well. */
        public float fog(boolean too) {
            return too ? fogToo : fogAlone;
        }
    }

    private static final Shape[] SHAPES = new Shape[STEPS + 1];

    static {
        for (int i = 0; i <= STEPS; i++) SHAPES[i] = new Shape(PARTICLES[i], SMALL_THINGS[i], MOBS[i], BLOCKS[i], FOG[i], FOG_TOO[i], SIZE[i], i >= LIGHT);
    }

    public static Shape at(int level) {
        return SHAPES[Math.max(0, Math.min(STEPS, level))];
    }

    private float fogNow = 1;
    private long fogAt;

    /** The fog on its way to where it should be: it comes in two seconds and goes in eight, never in a jump. */
    public float fogTowards(float to, long now) {
        if (fogNow == to) {
            fogAt = now;
            return to;
        }
        float dt = Math.max(0, Math.min(0.1f, (now - fogAt) / 1e9f));
        fogAt = now;
        float step = dt * (to < fogNow ? 0.35f : 0.12f);
        fogNow = Math.abs(to - fogNow) <= step ? to : fogNow + Math.signum(to - fogNow) * step;
        return fogNow;
    }
}
