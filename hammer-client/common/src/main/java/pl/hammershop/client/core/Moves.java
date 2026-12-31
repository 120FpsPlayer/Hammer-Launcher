package pl.hammershop.client.core;

import java.util.List;

/**
 * „Chód” and „Poza” (the owner, 29 December): how a player walks and how they stand when nothing happens – a ninja, a king,
 * a zombie, arms crossed on the chest… Two slots of the look worn by id like a title ({@link Styles#WALK},
 * {@link Styles#POSE}), picked in the launcher and seen by everybody with Hammer Client.
 *
 * <p>This class is only the motion: numbers in, joints out, the same for the game ({@link Movers} says when and how much),
 * the launcher (hammer-client … MoveBakeTest samples it for its figures) and the tests. A pose is written into the numbers of
 * an emote ({@link Emotes}' HEAD … GLIDE_Z) and laid over the model by {@link EmoteRig} – see {@link #lay}. Unlike an
 * emote's, the three numbers of the HEAD are added to where the player looks: a look is never hidden or turned away by more
 * than {@link #HEAD_MOST}.
 *
 * <p>A walk is a function of the way walked, not of time: `cycle` counts pairs of steps, so the feet keep pace with the
 * ground, everything slower (a king's wave, a zombie's twitch) counts in steps too, and all of it repeats after
 * {@link #round} cycles. A pose is a function of seconds and repeats after {@link #seconds}.
 *
 * <p>Looks only: nothing here moves the player. The drawn body stays where the game has it – no step aside, the head and the
 * chest over the feet, no more than about two pixels up or down (MovesTest holds every one of them to it).
 */
public final class Moves {
    /** The game's own pace: one unit of its walking counter is this many cycles of two steps. */
    public static final float CYCLES = 0.6662f / (float) (Math.PI * 2);
    /** The head is turned or bowed by a walk or a pose by no more than this (radians); tilted to a shoulder a little more. */
    public static final float HEAD_MOST = 0.22f, TILT_MOST = 0.36f;

    private static final float PI = (float) Math.PI;
    private static final float TAU = (float) (Math.PI * 2);
    private static final int HEAD = Emotes.HEAD, BODY = Emotes.BODY, RIGHT_ARM = Emotes.RIGHT_ARM, LEFT_ARM = Emotes.LEFT_ARM, RIGHT_LEG = Emotes.RIGHT_LEG, LEFT_LEG = Emotes.LEFT_LEG;

    private Moves() {
    }

    public static List<String> walks() {
        return Styles.WALKS;
    }

    public static List<String> poses() {
        return Styles.POSES;
    }

    /** How many pairs of steps this walk makes while the game's own makes one: a king strides, a penguin patters. */
    public static float rate(String walk) {
        return switch (walk) {
            case "walk_ninja" -> 1.05f;
            case "walk_king" -> 0.56f;
            case "walk_zombie" -> 0.5f;
            case "walk_cool" -> 0.6f;
            case "walk_robot" -> 0.6f;
            case "walk_tiptoe" -> 0.55f;
            case "walk_skip" -> 0.58f;
            case "walk_soldier" -> 0.6f;
            case "walk_penguin" -> 0.9f;
            default -> 1;
        };
    }

    /** After this many cycles a walk begins anew. */
    public static int round(String walk) {
        return switch (walk) {
            case "walk_king" -> 8;
            case "walk_zombie", "walk_plane" -> 4;
            case "walk_robot", "walk_tiptoe", "walk_cool" -> 2;
            default -> 1;
        };
    }

    /** After this many seconds a pose begins anew. */
    public static int seconds(String pose) {
        return switch (pose) {
            case "pose_beat" -> 4;
            case "pose_salute" -> 10;
            default -> 8;
        };
    }

    /** The moment that tells best what it is: cycles of a walk, seconds of a pose (the launcher's tiles). */
    public static float still(String id) {
        return switch (id) {
            case "walk_ninja" -> 0.02f;
            case "walk_king" -> 5.5f;
            case "walk_zombie" -> 0.42f;
            case "walk_cool" -> 0.56f;
            case "walk_robot" -> 0.2f;
            case "walk_tiptoe" -> 0.24f;
            case "walk_skip" -> 0.27f;
            case "walk_soldier" -> 0.36f;
            case "walk_penguin" -> 0.25f;
            case "walk_plane" -> 1.02f;
            case "pose_beat" -> 0.75f;
            case "pose_think" -> 1.1f;
            case "pose_shy" -> 2.2f;
            default -> 1;
        };
    }

    // ───────────── walks ─────────────

    /**
     * One moment of a walk.
     *
     * @param cycle   pairs of steps walked so far (the right leg is furthest back at every whole number, as in the game)
     * @param amount  how fast: 0 (standing) … 1 (walking and running) – the steps are as long as that
     * @param run     0 walking … 1 sprinting
     * @param turn    how sharply the player turns: -1 (to the right) … 1 (to the left)
     * @param holdR   0 … 1: the right hand holds something (and so does not wave) – holdL: the left one
     */
    public static void walk(String id, float cycle, float amount, float run, float turn, float holdR, float holdL, float[] pose) {
        clear(pose);
        float a = clamp(amount);
        // once round is TAU; the way is folded first – a float this far on would lose its small numbers
        float n = round(id);
        cycle -= (float) Math.floor(cycle / n) * n;
        float c = cycle * TAU;
        float s = sin(c), q = cos(c);
        // how deep the knees give (the hips sink, the feet slide apart)
        float squat = 0;
        switch (id) {
            case "walk_ninja" -> {
                // the run everybody knows from the cartoons: the whole trunk thrown forward from the hips and quite still, both
                // arms straight back beside it like the tails of a scarf, the hands trembling in the wind; under it the legs do
                // all the work – long, quick, one right behind the other, the hips lowest where the step is longest, so the feet
                // stay at the ground instead of flying over it
                float low = 0.3f + 0.22f * run;
                float reach = (0.86f + 0.24f * run) * a, fore = 0.1f + 0.08f * run;
                legs(pose, reach * q - fore * a, -reach * q - fore * a);
                float wind = (0.018f + 0.022f * run) * a, late = cos(c - 0.6);
                float back = 0.68f + 0.04f * run;
                arm(pose, RIGHT_ARM, back + 0.045f * late * a + wind * sin(5 * c), 0, 0.09f + wind * sin(4 * c + 1));
                arm(pose, LEFT_ARM, back - 0.045f * late * a + wind * sin(5 * c + 2), 0, -0.09f - wind * sin(4 * c + 2.4));
                // (a blade in the hand is held a little lower, so its point does not drag over the ground)
                held(pose, RIGHT_ARM, holdR, 0.42f + 0.08f * run + 0.05f * late * a, 0, 0.16f);
                held(pose, LEFT_ARM, holdL, 0.42f + 0.08f * run - 0.05f * late * a, 0, -0.16f);
                pose[BODY + 1] = 0.05f * late * a;
                pose[Emotes.BEND] = low + 0.02f * cos(2 * c - 0.5f) * a;
                pose[Emotes.LEAN] = 0.13f * turn;
                pose[Emotes.GLIDE_Z] = 16 * sin(low) - 2.6f;
                pose[Emotes.HOP] = (0.5f * s * s - 1.15f * q * q) * a;
            }
            case "walk_king" -> {
                // stately: a long step, a breath, the next one – the chest out, the chin up, the left hand on the small of
                // the back, the right one swinging as if there were all the time in the world; every eighth step or so it goes
                // up for the people at the side: two slow turns of the hand and a gracious tilt of the head
                float step = hold(q, 0.62f);
                legs(pose, 0.52f * step * a, -0.52f * step * a);
                float up = Math.min(ramp(cycle, 4.35f, 5.0f), 1 - ramp(cycle, 6.55f, 7.3f)) * (1 - holdR);
                float back = bump(cycle, 4.0f, 4.3f, 4.7f) * (1 - holdR);
                float wave = sin((cycle - 5) * TAU * 1.5) * up;
                float late = cos(c - 0.5);
                arm(pose, RIGHT_ARM, (-0.36f * late * a - 0.04f) * (1 - up) + 0.3f * back - 0.42f * up, 0.3f * wave, 0.14f + 2.3f * up + 0.1f * wave);
                arm(pose, LEFT_ARM, 0.6f - 0.06f * late * a, 0, 0.42f);
                held(pose, RIGHT_ARM, holdR, -0.34f - 0.16f * late * a, 0, 0.12f);
                held(pose, LEFT_ARM, holdL, -0.34f + 0.16f * late * a, 0, -0.12f);
                pose[BODY + 1] = 0.12f * late * a - 0.08f * up;
                pose[Emotes.BEND] = -0.075f - 0.02f * s * s * a;
                pose[Emotes.GLIDE_Z] = -0.7f;
                pose[Emotes.SWAY] = 0.75f * s * a;
                pose[Emotes.LEAN] = -0.03f * s * a + 0.05f * up;
                pose[Emotes.HOP] = (0.35f * s * s - 0.75f * q * q) * a;
                head(pose, -0.07f, -0.16f * up, 0.045f * sin(c - 0.6) * a + 0.13f * up);
            }
            case "walk_zombie" -> {
                // a leg that no longer obeys: it is dragged behind, the body falls onto it and hauls itself up again over the
                // good one; the arms are out in front, one lower than the other, bobbing after every lurch, the head lolls –
                // and now and then something twitches
                float w = c + 0.5f * sin(c + 0.6f); // the good leg stands long, the bad one only for a moment
                float ws = sin(w), wq = cos(w);
                float late = sin(w - 0.9);
                legs(pose, (0.17f + 0.27f * wq) * a, (-0.1f - 0.42f * wq) * a);
                pose[RIGHT_LEG + 1] = -0.32f; // the bad foot is turned in
                pose[RIGHT_LEG + 2] = 0.05f;
                float fall = Math.max(0, -ws);
                float twitch = bump(cycle, 2.5f, 2.58f, 2.9f);
                float slow = sin(cycle * TAU / 4);
                arm(pose, RIGHT_ARM, -1.46f + (0.12f * late + 0.05f * slow) * a - 0.22f * twitch, -0.06f, 0.06f + 0.06f * late * a);
                arm(pose, LEFT_ARM, -1.14f - (0.13f * late - 0.05f * slow) * a, 0.12f, -0.04f + 0.06f * late * a);
                held(pose, RIGHT_ARM, holdR, -0.98f + 0.12f * late * a, -0.06f, 0.08f);
                held(pose, LEFT_ARM, holdL, -0.9f - 0.12f * late * a, 0.1f, -0.06f);
                pose[BODY + 1] = 0.12f * wq * a;
                pose[Emotes.BEND] = 0.13f + 0.07f * fall * a;
                pose[Emotes.GLIDE_Z] = 1.4f;
                pose[Emotes.LEAN] = (0.055f * ws - 0.08f * fall) * a - 0.02f;
                pose[Emotes.SWAY] = 0.55f * ws * a;
                pose[Emotes.HOP] = -1.35f * fall * a;
                head(pose, 0.1f + 0.05f * late * a, 0.1f * slow, 0.24f + 0.07f * late * a - 0.5f * twitch);
            }
            case "walk_cool" -> {
                // the one everybody knows: a dip on every other step, the shoulders rolling, one arm swinging wide across the
                // body and the other hand in the pocket, the head nodding a beat behind it all
                float dip = pow(0.5f + 0.5f * cos(c - PI - 0.35), 3); // just after the right foot has landed
                float late = cos(c - 0.45);
                legs(pose, 0.56f * hold(q, 0.8f) * a, -0.56f * hold(q, 0.8f) * a);
                float fore = Math.max(0, late);
                arm(pose, RIGHT_ARM, (-0.62f * late + 0.06f) * a, -0.55f * fore * a, 0.16f + (0.16f * (1 - fore) + 0.1f * dip) * a);
                arm(pose, LEFT_ARM, 0.24f + 0.05f * late * a, 0, -0.03f + 0.1f * fore * a);
                held(pose, RIGHT_ARM, holdR, -0.32f - 0.26f * late * a, 0, 0.16f + 0.08f * dip);
                held(pose, LEFT_ARM, holdL, -0.32f + 0.2f * late * a, 0, -0.12f);
                pose[BODY + 1] = 0.26f * late * a;
                pose[Emotes.BEND] = -0.07f + 0.09f * dip * a;
                pose[Emotes.GLIDE_Z] = -0.4f;
                pose[Emotes.LEAN] = (-0.1f * dip + 0.035f * s) * a - 0.01f;
                pose[Emotes.SWAY] = 0.9f * s * a;
                squat = 0.55f * dip * a;
                pose[Emotes.HOP] = -0.6f * dip * a;
                float nod = sin(c - 1.1);
                head(pose, -0.05f + 0.07f * pow(0.5f + 0.5f * cos(2 * c - 1.2), 2) * a, -0.06f * late * a, -0.1f * nod * a + 0.05f);
            }
            case "walk_robot" -> {
                // a machine: every quarter of a step snaps into place, overshoots, shudders and stands; the arms work like
                // pistons, the chest clicks from side to side and the head has a look round of its own
                float f = cycle * 4;
                int k = (int) f;
                float u = f - k, go = snap(u, 0, 0.42f), shudder = (float) Math.exp(-9 * u) * sin(u * TAU * 3);
                float leg = at(ROBOT_LEG, k, go), arms = at(ROBOT_ARM, k, go), look = at(ROBOT_LOOK, k, go);
                legs(pose, 0.52f * leg * a, -0.52f * leg * a);
                // forward: the arm held out level, back: straight down and a little behind
                arm(pose, RIGHT_ARM, piston(-arms) + 0.05f * shudder, 0, 0.04f);
                arm(pose, LEFT_ARM, piston(arms) - 0.05f * shudder, 0, -0.04f);
                held(pose, RIGHT_ARM, holdR, -0.55f - 0.35f * arms, 0, 0.04f);
                held(pose, LEFT_ARM, holdL, -0.55f + 0.35f * arms, 0, -0.04f);
                pose[BODY + 1] = 0.17f * arms * (0.4f + 0.6f * a);
                pose[Emotes.LEAN] = 0.045f * at(ROBOT_LEAN, k, go) * a;
                pose[Emotes.SWAY] = 0.6f * at(ROBOT_LEAN, k, go) * a;
                pose[Emotes.BEND] = 0.02f * shudder * a;
                pose[Emotes.HOP] = (-0.9f * Math.abs(leg) + 0.35f * shudder) * a;
                head(pose, 0, 0.2f * look, 0.03f * shudder);
            }
            case "walk_tiptoe" -> {
                // a cat burglar: hunched, the paws up under the chin; a knee comes up high, waits, the toes feel for the floor
                // and the weight follows without a sound; a look over each shoulder on the way
                float right = sneak(frac(cycle)), left = sneak(frac(cycle + 0.5f));
                legs(pose, right * a, left * a);
                float rise = s * s;
                float late = sin(c - 0.5);
                arm(pose, RIGHT_ARM, -1.12f + 0.2f * late * a, -0.4f, 0.02f);
                arm(pose, LEFT_ARM, -1.12f - 0.2f * late * a, 0.4f, -0.02f);
                held(pose, RIGHT_ARM, holdR, -0.7f + 0.14f * late * a, -0.12f, 0.05f);
                held(pose, LEFT_ARM, holdL, -0.7f - 0.14f * late * a, 0.12f, -0.05f);
                pose[BODY + 1] = -0.1f * late * a;
                pose[Emotes.BEND] = 0.24f - 0.05f * rise * a;
                pose[Emotes.GLIDE_Z] = 1.9f;
                pose[Emotes.SWAY] = 0.95f * s * a;
                pose[Emotes.LEAN] = -0.04f * late * a;
                squat = 0.35f;
                pose[Emotes.HOP] = 1.15f * rise * a;
                float over = hold(sin(cycle * TAU / 2), 0.5f);
                head(pose, 0.03f * rise * a, 0.2f * over, 0.07f * late * a);
            }
            case "walk_skip" -> {
                // the best day of the year: a step and a hop, a step and a hop – one knee up, the other arm thrown up in front
                // of it, the head swinging along
                float h = frac(cycle * 2);
                float air = arc(h, 0.22f, 0.96f), push = bump(h, -0.1f, 0.1f, 0.3f) + bump(h, 0.9f, 1.1f, 1.3f);
                legs(pose, hopLeg(frac(cycle)) * a, hopLeg(frac(cycle + 0.5f)) * a);
                float late = sin(c - 0.25);
                arm(pose, RIGHT_ARM, (1.0f * late - 0.38f * late * late) * a - 0.08f, 0, 0.16f + 0.2f * air * a);
                arm(pose, LEFT_ARM, (-1.0f * late - 0.38f * late * late) * a - 0.08f, 0, -0.16f - 0.2f * air * a);
                held(pose, RIGHT_ARM, holdR, -0.32f + 0.4f * late * a, 0, 0.16f + 0.1f * air * a);
                held(pose, LEFT_ARM, holdL, -0.32f - 0.4f * late * a, 0, -0.16f - 0.1f * air * a);
                pose[BODY + 1] = -0.16f * late * a;
                pose[Emotes.BEND] = (0.07f * push - 0.06f * air) * a;
                pose[Emotes.LEAN] = 0.07f * s * a + 0.05f * turn;
                pose[Emotes.SWAY] = 0.5f * s * a;
                squat = 0.75f * push * a;
                pose[Emotes.HOP] = 2.0f * air * a;
                head(pose, -0.06f * air * a, 0, 0.13f * sin(c - 0.7) * a);
            }
            case "walk_soldier" -> {
                // on parade: the straight leg swings up and comes down flat, the arms swing from the belt buckle to well behind
                // and stand still at each end; a jolt runs up the back with every step
                float h = frac(cycle * 2);
                float jolt = (float) Math.exp(-6 * h) * (1 - (float) Math.exp(-28 * h));
                legs(pose, march(frac(cycle)) * a, march(frac(cycle + 0.5f)) * a);
                float beat = hold(cos(c - 0.12), 0.5f);
                float r = Math.max(0, beat), l = Math.max(0, -beat);
                arm(pose, RIGHT_ARM, (-0.74f * r + 0.62f * l) * a, -0.62f * r * a, 0.03f);
                arm(pose, LEFT_ARM, (-0.74f * l + 0.62f * r) * a, 0.62f * l * a, -0.03f);
                // a weapon is carried straight up in front of the shoulder
                held(pose, RIGHT_ARM, holdR, -0.62f + 0.03f * jolt, -0.1f, 0.02f);
                held(pose, LEFT_ARM, holdL, -0.62f + 0.03f * jolt, 0.1f, -0.02f);
                pose[BODY + 1] = 0.05f * beat * a;
                pose[Emotes.BEND] = -0.045f + 0.03f * jolt * a;
                pose[Emotes.GLIDE_Z] = -0.4f;
                pose[Emotes.SWAY] = 0.35f * s * a;
                pose[Emotes.HOP] = (0.3f * s * s - 0.95f * jolt - 0.45f * q * q) * a;
                head(pose, -0.05f + 0.05f * jolt * a, 0, 0);
            }
            case "walk_penguin" -> {
                // short legs, big belly: the whole bird tips from foot to foot, the wings held off the sides and paddling, the
                // toes turned out
                float late = sin(c - 0.5);
                legs(pose, 0.33f * q * a, -0.33f * q * a);
                pose[RIGHT_LEG + 1] = 0.42f;
                pose[LEFT_LEG + 1] = -0.42f;
                float flap = sin(2 * c - 0.6);
                arm(pose, RIGHT_ARM, 0.16f, 0, 0.56f + (0.13f * flap - 0.12f * late) * a);
                arm(pose, LEFT_ARM, 0.16f, 0, -0.56f - (0.13f * flap + 0.12f * late) * a);
                held(pose, RIGHT_ARM, holdR, -0.3f, 0, 0.4f + 0.08f * flap * a);
                held(pose, LEFT_ARM, holdL, -0.3f, 0, -0.4f - 0.08f * flap * a);
                pose[BODY + 1] = 0.1f * q * a;
                pose[Emotes.LEAN] = 0.15f * s * a;
                pose[Emotes.SWAY] = 0.55f * s * a;
                pose[Emotes.BEND] = -0.08f;
                pose[Emotes.GLIDE_Z] = -0.9f;
                squat = 0.8f;
                pose[Emotes.HOP] = 0.55f * s * s * a;
                head(pose, 0.05f, 0, -0.13f * late * a);
            }
            case "walk_plane" -> {
                // arms out and off we go: bent forward over the nose, swept wings, banking slowly from side to side – and hard
                // into every bend the player really takes; the engine rattles
                float nose = 0.14f + 0.16f * run;
                float reach = (0.8f + 0.2f * run) * a;
                legs(pose, reach * q, -reach * q);
                float bank = 0.14f * sin(cycle * TAU / 4) * a + 0.2f * turn;
                bank = Math.max(-0.24f, Math.min(0.24f, bank));
                float engine = 0.018f * sin(7 * c) * a;
                arm(pose, RIGHT_ARM, 0.22f, 0, 1.46f + 0.5f * bank + engine);
                arm(pose, LEFT_ARM, 0.22f, 0, -1.46f + 0.5f * bank + engine);
                held(pose, RIGHT_ARM, holdR, 0.1f, 0, 1.2f + 0.4f * bank);
                held(pose, LEFT_ARM, holdL, 0.1f, 0, -1.2f + 0.4f * bank);
                pose[Emotes.BEND] = nose + 0.02f * cos(2 * c - 0.5f) * a;
                pose[Emotes.GLIDE_Z] = 12 * sin(nose) * 0.62f;
                pose[Emotes.LEAN] = bank;
                pose[Emotes.SWAY] = -4 * bank;
                pose[Emotes.HOP] = (0.5f * s * s - 1.5f * q * q) * a; // (lowest where the step is longest: the feet stay at the ground)
                head(pose, 0, 0, 0.45f * bank);
            }
            default -> pose[Emotes.WEIGHT] = 0;
        }
        sink(pose, squat);
    }

    /** The robot's eight clicks: where the legs, the arms, the head and the weight are after each of them. */
    private static final float[] ROBOT_LEG = {1, 0, -1, 0, 1, 0, -1, 0};
    private static final float[] ROBOT_ARM = {1, 1, -1, -1, 1, 1, -1, -1};
    private static final float[] ROBOT_LEAN = {0, 1, 0, -1, 0, 1, 0, -1};
    private static final float[] ROBOT_LOOK = {0, 0, 1, 1, 0, 0, -1, -1};

    /** From one click to the next (the last one goes on to the first). */
    private static float at(float[] row, int k, float go) {
        float from = row[k & 7], to = row[k + 1 & 7];
        return from + (to - from) * go;
    }

    /** The arm of a machine: -1 straight out in front, 1 behind the hip. */
    private static float piston(float v) {
        return v < 0 ? 1.42f * v : 0.34f * v;
    }

    /** A sneaking leg over one cycle: up high and slowly down in front (the first half), then drawn back under the body. */
    private static float sneak(float p) {
        if (p >= 0.5f) return 0.24f - 0.56f * (1 - (p - 0.5f) * 2);
        float u = p * 2;
        return 0.24f - 0.56f * smooth(u) - 0.92f * pow(sin(u * PI), 1.4f);
    }

    /** A skipping leg over one cycle: the knee comes up with the hop (the first half), then it is the one that jumps. */
    private static float hopLeg(float p) {
        if (p >= 0.5f) return 0.34f - 0.56f * (1 - (p - 0.5f) * 2);
        float u = p * 2;
        return 0.34f - 0.56f * smooth(u) - 0.86f * pow(sin(u * PI), 1.2f);
    }

    /** A marching leg over one cycle: swung up straight, held for a moment and set down (the first half), then drawn back. */
    private static float march(float p) {
        if (p >= 0.5f) return 0.4f - 0.78f * (1 - (p - 0.5f) * 2);
        float u = p * 2;
        return 0.4f - 1.1f * smooth(u / 0.62f) + 0.32f * smooth((u - 0.74f) / 0.26f);
    }

    // ───────────── poses ─────────────

    /**
     * One moment of a pose, `t` seconds after it began.
     *
     * @param holdR 0 … 1: the right hand holds something – that arm hangs with it and the pose is told by the rest; holdL: the left
     */
    public static void pose(String id, float t, float holdR, float holdL, float[] pose) {
        clear(pose);
        float len = seconds(id);
        t -= (float) Math.floor(t / len) * len;
        float turns = t / len * TAU; // once round in the whole pose
        // a breath: in a little faster than out
        float breath = sin(turns * breaths(id) - 0.35f * sin(turns * breaths(id)));
        // (the arm with an item, as the game carries it – breathing along)
        float carry = -0.314f - 0.02f * breath;
        float squat = 0;
        switch (id) {
            case "pose_crossed" -> {
                // arms crossed on the chest, the weight on one leg and after a while on the other; a foot loses its patience
                float side = hold(sin(turns), 0.45f), late = hold(sin(turns - 0.22f), 0.45f);
                float tap = Math.max(0, sin((t - 1.4f) * TAU * 2.5)) * Math.min(ramp(t, 1.3f, 1.5f), 1 - ramp(t, 2.7f, 2.9f));
                arm(pose, RIGHT_ARM, -1.3f - 0.035f * breath, -1.22f, 0);
                arm(pose, LEFT_ARM, -1.0f - 0.035f * breath, 1.2f, 0);
                held(pose, RIGHT_ARM, holdR, carry, 0, 0.08f);
                held(pose, LEFT_ARM, holdL, carry, 0, -0.08f);
                pose[BODY + 1] = 0.05f * late;
                pose[Emotes.BEND] = -0.06f - 0.014f * breath;
                pose[Emotes.GLIDE_Z] = -0.3f;
                pose[Emotes.SWAY] = 1.0f * side;
                pose[Emotes.LEAN] = -0.045f * late;
                legs(pose, -0.12f * Math.max(0, side) - 0.13f * tap, -0.12f * Math.max(0, -side));
                pose[RIGHT_LEG + 1] = 0.26f * Math.max(0, side);
                pose[LEFT_LEG + 1] = -0.26f * Math.max(0, -side);
                pose[RIGHT_LEG + 2] = 0.05f;
                pose[LEFT_LEG + 2] = -0.05f;
                pose[Emotes.HOP] = 0.15f * breath;
                head(pose, -0.04f + 0.02f * breath, 0.08f * late, 0.08f * late);
            }
            case "pose_relax" -> {
                // nothing to do and all day to do it: the hands folded behind the head, the elbows to the sides, leaning back on
                // one leg; a slow stretch up onto the toes, a deep breath out, the other leg
                float side = hold(sin(turns), 0.5f), late = hold(sin(turns - 0.3f), 0.5f);
                float stretch = bump(t, 3.1f, 4.2f, 5.6f);
                arm(pose, RIGHT_ARM, -3.6f + 0.02f * breath + 0.1f * stretch, 0, 0.3f + 0.03f * breath + 0.12f * stretch);
                arm(pose, LEFT_ARM, -3.6f + 0.02f * breath + 0.1f * stretch, 0, -0.3f - 0.03f * breath - 0.12f * stretch);
                held(pose, RIGHT_ARM, holdR, carry, 0, 0.1f);
                held(pose, LEFT_ARM, holdL, carry, 0, -0.1f);
                pose[BODY + 1] = 0.05f * late;
                pose[Emotes.BEND] = -0.07f - 0.02f * breath - 0.05f * stretch;
                pose[Emotes.GLIDE_Z] = -0.8f;
                pose[Emotes.SWAY] = 0.85f * side;
                pose[Emotes.LEAN] = -0.05f * late;
                legs(pose, -0.17f * Math.max(0, side), -0.17f * Math.max(0, -side));
                pose[RIGHT_LEG + 1] = 0.3f * Math.max(0, side);
                pose[LEFT_LEG + 1] = -0.3f * Math.max(0, -side);
                pose[RIGHT_LEG + 2] = 0.05f;
                pose[LEFT_LEG + 2] = -0.05f;
                pose[Emotes.HOP] = 0.12f * breath + 0.5f * stretch;
                head(pose, -0.06f - 0.12f * stretch, 0.1f * late, 0.07f * late);
            }
            case "pose_back" -> {
                // hands behind the back, like someone who has time: up onto the toes and down again, twice, then a look round
                float up = bump(t, 0.7f, 1.15f, 1.75f) + bump(t, 1.75f, 2.2f, 2.95f);
                float look = bump(t, 3.7f, 4.4f, 5.4f) - bump(t, 5.2f, 6.1f, 7.2f);
                arm(pose, RIGHT_ARM, 0.6f + 0.02f * breath, 0, -0.46f);
                arm(pose, LEFT_ARM, 0.66f + 0.02f * breath, 0, 0.42f);
                held(pose, RIGHT_ARM, holdR, carry, 0, 0.08f);
                held(pose, LEFT_ARM, holdL, carry, 0, -0.08f);
                pose[RIGHT_LEG + 2] = 0.04f;
                pose[LEFT_LEG + 2] = -0.04f;
                legs(pose, 0.05f * up, 0.05f * up);
                pose[Emotes.BEND] = -0.04f + 0.05f * up - 0.014f * breath;
                pose[Emotes.GLIDE_Z] = -0.3f;
                pose[Emotes.HOP] = 0.55f * up + 0.12f * breath;
                pose[BODY + 1] = 0.1f * look;
                pose[Emotes.SWAY] = 0.5f * look;
                head(pose, -0.05f * up, 0.2f * look, -0.06f * look);
            }
            case "pose_think" -> {
                // the chin on the hand, the other arm under the elbow; a finger taps, the eyes go up for the answer – almost …
                // no, not that either
                float tap = Math.max(0, sin((t - 0.6f) * TAU * 2)) * Math.min(ramp(t, 0.6f, 0.8f), 1 - ramp(t, 2.4f, 2.6f));
                float up = bump(t, 3.0f, 3.7f, 5.6f), no = sin((t - 5.6f) * TAU * 1.5) * bump(t, 5.6f, 6.2f, 7.0f);
                float left = holdR * (1 - holdL); // the right hand is busy: the left one goes to the chin
                float chin = -1.62f - 0.06f * tap - 0.03f * up, under = -0.86f - 0.02f * breath;
                arm(pose, RIGHT_ARM, chin + (under - chin) * left, -0.74f - 0.16f * left, 0.02f);
                arm(pose, LEFT_ARM, under + (chin - under) * left, 0.9f - 0.16f * left, -0.02f);
                held(pose, RIGHT_ARM, holdR, carry, 0, 0.08f);
                held(pose, LEFT_ARM, holdL, carry, 0, -0.08f);
                float to = 1 - 2 * left;
                pose[Emotes.SWAY] = (0.85f + 0.12f * sin(turns)) * to;
                pose[Emotes.LEAN] = (0.035f - 0.03f * up) * to;
                pose[BODY + 1] = (-0.1f + 0.05f * up) * to;
                pose[Emotes.BEND] = 0.05f - 0.06f * up - 0.01f * breath;
                legs(pose, left > 0.5f ? 0 : -0.1f * (1 - 2 * left), left > 0.5f ? -0.1f * (2 * left - 1) : 0);
                pose[RIGHT_LEG + 1] = 0.2f * (1 - left);
                pose[LEFT_LEG + 1] = -0.2f * left;
                pose[RIGHT_LEG + 2] = 0.07f;
                pose[LEFT_LEG + 2] = -0.07f;
                pose[Emotes.HOP] = 0.12f * breath;
                head(pose, 0.05f - 0.2f * up + 0.03f * tap, (-0.06f + 0.18f * up) * to + 0.12f * no, (0.16f - 0.1f * up) * to);
            }
            case "pose_guard" -> {
                // on guard: legs apart, the hands folded in front of the belt, nothing moves but the eyes – to one side, a long
                // look, to the other; with a weapon in the hand it is held up in front and the other arm rests on the back
                float scan = hold(sin(turns), 0.4f), late = hold(sin(turns - 0.3f), 0.4f);
                arm(pose, RIGHT_ARM, -0.6f - 0.015f * breath, -0.66f, 0);
                arm(pose, LEFT_ARM, -0.7f - 0.015f * breath, 0.62f, 0);
                held(pose, LEFT_ARM, holdR, 0.6f, 0, 0.42f);
                held(pose, RIGHT_ARM, holdL, 0.6f, 0, -0.42f);
                held(pose, RIGHT_ARM, holdR, -0.86f - 0.03f * breath, -0.34f, 0);
                held(pose, LEFT_ARM, holdL, -0.86f - 0.03f * breath, 0.34f, 0);
                pose[RIGHT_LEG + 2] = 0.17f;
                pose[LEFT_LEG + 2] = -0.17f;
                legs(pose, 0, 0);
                pose[BODY + 1] = 0.05f * late;
                pose[Emotes.BEND] = -0.05f - 0.014f * breath;
                pose[Emotes.GLIDE_Z] = -0.4f;
                pose[Emotes.SWAY] = 0.3f * late;
                pose[Emotes.HOP] = -0.2f + 0.12f * breath;
                head(pose, -0.03f, 0.21f * scan, 0);
            }
            case "pose_beat" -> {
                // eight beats of a song only this one hears: the knees give on every beat, the hips go from side to side, the
                // hands keep time in front of the chest and go up on the last two
                float b = t * 2; // 120 a minute
                float hit = pow(0.5f + 0.5f * cos(b * TAU), 2), hop = sin(b * PI) * sin(b * PI);
                float side = hold(cos(b * PI), 0.6f), late = cos(b * PI - 0.7);
                float up = Math.min(ramp(b, 5.6f, 6.1f), 1 - ramp(b, 7.5f, 7.95f));
                float pump = 0.26f * late;
                arm(pose, RIGHT_ARM, -0.95f - pump - 0.16f * hit - 1.45f * up, -0.34f * (1 - up), 0.1f - 0.45f * up - 0.16f * side * up);
                arm(pose, LEFT_ARM, -0.95f + pump - 0.16f * hit - 1.45f * up, 0.34f * (1 - up), -0.1f + 0.45f * up - 0.16f * side * up);
                held(pose, RIGHT_ARM, holdR, -0.42f - 0.12f * hit - 0.08f * late, 0, 0.12f);
                held(pose, LEFT_ARM, holdL, -0.42f - 0.12f * hit + 0.08f * late, 0, -0.12f);
                pose[BODY + 1] = 0.13f * late;
                pose[Emotes.SWAY] = 1.15f * side;
                pose[Emotes.LEAN] = -0.07f * side;
                pose[Emotes.BEND] = 0.03f + 0.05f * hit - 0.07f * up;
                pose[Emotes.HOP] = 0.35f * hop - 0.4f * hit;
                squat = 0.28f + 0.2f * hit; // (the feet stay a little apart: they must not slide with every beat)
                legs(pose, -0.16f * Math.max(0, side) * hop, -0.16f * Math.max(0, -side) * hop);
                head(pose, 0.17f * hit - 0.08f * up, -0.08f * late, 0.1f * cos(b * PI - 1.1));
            }
            case "pose_salute" -> {
                // to attention, the hand at the brow, straight as a post; after a good while it cuts down to the side, a click of
                // the heels – and up again
                float down = snap(t, 6.3f, 6.6f) * (1 - snap(t, 8.5f, 8.85f));
                float swing = t >= 6.6f && t < 8.5f ? (float) Math.exp(-7 * (t - 6.6f)) * sin((t - 6.6f) * TAU * 3) : 0;
                float quiver = t >= 8.85f ? (float) Math.exp(-7 * (t - 8.85f)) * sin((t - 8.85f) * TAU * 7) : 0;
                float click = arc(t, 7.3f, 7.62f), up = 1 - down;
                arm(pose, RIGHT_ARM, -2.6f * up + 0.14f * swing, 0, 0.03f + 0.08f * up + 0.05f * quiver);
                arm(pose, LEFT_ARM, 0.02f, 0, -0.03f);
                // with a weapon in it the hand presents it in front of the chest instead
                held(pose, RIGHT_ARM, holdR, -1.12f * up - 0.32f * down + 0.03f * quiver, -0.4f * up, 0.02f);
                held(pose, LEFT_ARM, holdL, carry, 0, -0.05f);
                legs(pose, 0, 0);
                pose[RIGHT_LEG + 2] = 0.05f * click;
                pose[LEFT_LEG + 2] = -0.05f * click;
                pose[Emotes.BEND] = -0.05f - 0.012f * breath;
                pose[Emotes.GLIDE_Z] = -0.4f;
                pose[Emotes.HOP] = 0.12f * breath + 0.55f * click;
                head(pose, -0.05f, 0, 0);
            }
            case "pose_shy" -> {
                // would rather be somewhere else: the hands folded low in front, toes turned in, the shoulders twisting this way
                // and that, a toe drawing circles – and a quick look up
                float twist = sin(turns), late = sin(turns - 0.5);
                float peek = bump(t, 4.6f, 5.0f, 6.2f);
                float toe = Math.min(ramp(t, 1.0f, 1.5f), 1 - ramp(t, 3.4f, 3.9f));
                arm(pose, RIGHT_ARM, -0.5f - 0.02f * breath - 0.05f * twist, -0.72f, 0);
                arm(pose, LEFT_ARM, -0.56f - 0.02f * breath + 0.05f * twist, 0.72f, 0);
                held(pose, RIGHT_ARM, holdR, carry - 0.1f, -0.25f, 0.02f);
                held(pose, LEFT_ARM, holdL, carry - 0.1f, 0.25f, -0.02f);
                pose[BODY + 1] = 0.17f * twist;
                legs(pose, toe * (0.16f + 0.07f * cos(t * TAU)), 0);
                pose[RIGHT_LEG + 1] = -0.3f + 0.2f * toe * sin(t * TAU);
                pose[LEFT_LEG + 1] = 0.26f;
                pose[RIGHT_LEG + 2] = 0.02f + 0.04f * toe * sin(t * TAU);
                pose[LEFT_LEG + 2] = -0.02f;
                pose[Emotes.SWAY] = 0.45f * late + 0.7f * toe;
                pose[Emotes.LEAN] = -0.03f * late;
                pose[Emotes.BEND] = 0.075f - 0.01f * breath;
                pose[Emotes.GLIDE_Z] = 0.5f;
                pose[Emotes.HOP] = 0.12f * breath;
                squat = 0.25f;
                head(pose, 0.2f - 0.24f * peek, -0.16f * twist * (1 - peek), 0.14f * late);
            }
            default -> pose[Emotes.WEIGHT] = 0;
        }
        sink(pose, squat);
    }

    /** How often this one breathes in a whole round. */
    private static int breaths(String pose) {
        return switch (pose) {
            case "pose_beat" -> 1;
            case "pose_salute" -> 3;
            default -> 2;
        };
    }

    // ───────────── the jump ─────────────

    /**
     * One moment in the air – the one jump everybody with Hammer Client has: off the ground with a knee and the other arm thrown up, tucked
     * up at the top, the arms open like wings on the way down. Running it is a leap: one leg far ahead, the other far behind.
     *
     * @param pace  how fast the player goes up (1 just off the ground … 0 at the top … -1 coming down)
     * @param run   0 on the spot … 1 sprinting
     * @param right the right knee goes up this time (the next jump it is the left one's turn)
     */
    public static void leap(float pace, float run, boolean right, float holdR, float holdL, float[] pose) {
        clear(pose);
        float k = Math.max(-1, Math.min(1, pace)), up = Math.max(0, k), down = Math.max(0, -k), top = 1 - Math.abs(k), r = clamp(run), o = 1 - r;
        up = up * up * (3 - 2 * up);
        down = down * down * (3 - 2 * down);
        top = 1 - up - down;
        int knee = right ? RIGHT_LEG : LEFT_LEG, other = right ? LEFT_LEG : RIGHT_LEG, high = right ? LEFT_ARM : RIGHT_ARM, low = right ? RIGHT_ARM : LEFT_ARM;
        float out = right ? -1 : 1; // the side of the arm that goes up (the right one: 1)
        pose[knee] = o * (-1.05f * up - 1.0f * top - 0.3f * down) + r * (-1.15f * up - 1.25f * top - 0.62f * down);
        pose[other] = o * (0.34f * up - 0.42f * top + 0.1f * down) + r * (0.8f * up + 0.92f * top + 0.34f * down);
        pose[RIGHT_LEG + 2] = o * (0.05f * top + 0.15f * down);
        pose[LEFT_LEG + 2] = -pose[RIGHT_LEG + 2];
        // (an arm that points up is opened the other way round: from over the shoulder out to the side, never across the face)
        arm(pose, high, o * (-2.85f * up - 2.95f * top - 3.0f * down) + r * (-2.4f * up - 1.8f * top - 0.8f * down), 0,
            out * (o * (-0.34f * up - 0.95f * top - 1.42f * down) + r * (-0.24f * up + 0.1f * top + 0.95f * down)));
        arm(pose, low, o * (0.62f * up - 0.3f * top - 0.35f * down) + r * (0.95f * up + 0.8f * top + 0.1f * down), 0,
            -out * (o * (0.3f * up + 1.15f * top + 1.6f * down) + r * (0.22f * up + 0.4f * top + 0.9f * down)));
        // a sword, a block: the hand keeps it in front, so it is not waved about over the head
        held(pose, RIGHT_ARM, holdR, -0.55f - 0.55f * up - 0.25f * top, 0, 0.18f + 0.3f * top + 0.5f * down);
        held(pose, LEFT_ARM, holdL, -0.55f - 0.55f * up - 0.25f * top, 0, -0.18f - 0.3f * top - 0.5f * down);
        pose[BODY + 1] = out * -0.13f * (up + 0.6f * top);
        float bend = o * (-0.07f * up + 0.1f * top + 0.12f * down) + r * (0.16f * up + 0.2f * top + 0.1f * down);
        pose[Emotes.BEND] = bend;
        pose[Emotes.GLIDE_Z] = Math.max(0, 16 * sin(bend) - 2.2f);
        pose[Emotes.HOP] = 0.5f * up + 1.2f * top + 0.2f * down;
        head(pose, -0.1f * up + 0.06f * top + 0.12f * down, 0, 0);
    }

    /**
     * Back on the ground: the knees give, the arms swing down and back, and all of it springs up again.
     *
     * @param t    0 (the feet touch) … 1 (over)
     * @param move how fast the player goes on (0 … 1): whoever runs on hardly bows
     */
    public static void land(float t, float move, float holdR, float holdL, float[] pose) {
        clear(pose);
        float q = clamp(t), deep = (q < 0.28f ? soft(q / 0.28f) : 1 - soft((q - 0.28f) / 0.72f)) * (1 - 0.55f * clamp(move)), spring = bump(q, 0.55f, 0.75f, 1);
        arm(pose, RIGHT_ARM, 0.75f * deep - 0.12f * spring, 0, 0.1f + 0.4f * deep);
        arm(pose, LEFT_ARM, 0.75f * deep - 0.12f * spring, 0, -0.1f - 0.4f * deep);
        held(pose, RIGHT_ARM, holdR, -0.32f + 0.2f * deep, 0, 0.06f + 0.16f * deep);
        held(pose, LEFT_ARM, holdL, -0.32f + 0.2f * deep, 0, -0.06f - 0.16f * deep);
        float bend = 0.2f * deep;
        pose[Emotes.BEND] = bend;
        pose[Emotes.GLIDE_Z] = Math.max(0, 16 * sin(bend) - 2.2f);
        legs(pose, -0.12f * deep, 0.12f * deep);
        head(pose, 0.1f * deep, 0, 0);
        sink(pose, 1.7f * deep);
        pose[Emotes.HOP] += 0.35f * spring;
    }

    private static float soft(float v) {
        float q = clamp(v);
        return q * q * (3 - 2 * q);
    }

    // ───────────── laying it over the model ─────────────

    /**
     * Two of them at once – `w` of the second (0 … 1): a player who stops goes from the walk to the pose. Both say every
     * number, so there is nothing to choose.
     */
    static void mix(float[] pose, float[] other, float w) {
        if (w <= 0) return;
        for (int i = 0; i < Emotes.SIZE; i++) pose[i] += (other[i] - pose[i]) * w;
    }

    /**
     * Lays a walk or a pose over the joints as the game posed them: as an emote's ({@link EmoteRig#apply}, by the pose's
     * weight), but the head goes on looking where the player looks – the numbers of the HEAD are added to that – and an arm
     * belongs to the game by 1 - armR / armL: at 0 it points exactly where the game points it (a blow, a drawn bow, a shield,
     * a meal), only hanging from the shoulder where that is now.
     */
    public static void lay(float[] pose, float armR, float armL, float[] rig) {
        float w = Math.min(1, pose[Emotes.WEIGHT]);
        if (!(w > 0)) return;
        float hx = rig[EmoteRig.HEAD + 3], hy = rig[EmoteRig.HEAD + 4], hz = rig[EmoteRig.HEAD + 5];
        float rx = rig[EmoteRig.RIGHT_ARM + 3], ry = rig[EmoteRig.RIGHT_ARM + 4], rz = rig[EmoteRig.RIGHT_ARM + 5];
        float lx = rig[EmoteRig.LEFT_ARM + 3], ly = rig[EmoteRig.LEFT_ARM + 4], lz = rig[EmoteRig.LEFT_ARM + 5];
        float ax = pose[HEAD], ay = pose[HEAD + 1], az = pose[HEAD + 2], yaw = pose[BODY + 1];
        pose[HEAD] = pose[HEAD + 1] = pose[HEAD + 2] = Float.NaN;
        // the game turns the shoulders itself in a blow: that is part of what everybody must see
        if (armR <= 0 || armL <= 0) pose[BODY + 1] = Float.NaN;
        EmoteRig.apply(pose, rig);
        pose[HEAD] = ax;
        pose[HEAD + 1] = ay;
        pose[HEAD + 2] = az;
        pose[BODY + 1] = yaw;
        rig[EmoteRig.HEAD + 3] = hx + ax * w;
        rig[EmoteRig.HEAD + 4] = hy + ay * w;
        rig[EmoteRig.HEAD + 5] = hz + az * w;
        back(rig, EmoteRig.RIGHT_ARM, armR, rx, ry, rz);
        back(rig, EmoteRig.LEFT_ARM, armL, lx, ly, lz);
    }

    /** The arm's own rotation given back to the game, by 1 - `mine`. */
    private static void back(float[] rig, int arm, float mine, float x, float y, float z) {
        if (mine >= 1) return;
        float k = Math.max(0, mine);
        rig[arm + 3] = x + near(rig[arm + 3] - x) * k;
        rig[arm + 4] = y + near(rig[arm + 4] - y) * k;
        rig[arm + 5] = z + near(rig[arm + 5] - z) * k;
    }

    /** An angle the short way round. */
    private static float near(float a) {
        return (float) Math.IEEEremainder(a, TAU);
    }

    // ───────────── small helpers ─────────────

    private static void clear(float[] pose) {
        java.util.Arrays.fill(pose, 0, Emotes.SIZE, 0);
        pose[Emotes.WEIGHT] = 1;
    }

    private static void arm(float[] pose, int at, float x, float y, float z) {
        pose[at] = x;
        pose[at + 1] = y;
        pose[at + 2] = z;
    }

    /** The same arm when the hand holds something, by `k`. */
    private static void held(float[] pose, int at, float k, float x, float y, float z) {
        if (k <= 0) return;
        pose[at] += (x - pose[at]) * k;
        pose[at + 1] += (y - pose[at + 1]) * k;
        pose[at + 2] += (z - pose[at + 2]) * k;
    }

    private static void legs(float[] pose, float right, float left) {
        pose[RIGHT_LEG] = right;
        pose[LEFT_LEG] = left;
    }

    /** What is added to where the head looks: nodded, turned, tilted. */
    private static void head(float[] pose, float nod, float turn, float tilt) {
        pose[HEAD] = nod;
        pose[HEAD + 1] = turn;
        pose[HEAD + 2] = tilt;
    }

    /** The knees give by `squat` model pixels: the hips sink and the feet slide apart, so they stay on the ground. */
    private static void sink(float[] pose, float squat) {
        if (squat <= 0) return;
        float a = (float) Math.acos(1 - Math.min(squat, 6) / 12);
        pose[Emotes.HOP] -= squat;
        pose[RIGHT_LEG + 2] += a;
        pose[LEFT_LEG + 2] -= a;
    }

    private static float sin(double v) {
        return (float) Math.sin(v);
    }

    private static float cos(double v) {
        return (float) Math.cos(v);
    }

    private static float pow(float v, float e) {
        return (float) Math.pow(Math.max(0, v), e);
    }

    private static float frac(float v) {
        return v - (float) Math.floor(v);
    }

    private static float clamp(float t) {
        return t < 0 ? 0 : t > 1 ? 1 : t;
    }

    private static float smooth(float t) {
        t = clamp(t);
        return t * t * (3 - 2 * t);
    }

    private static float ramp(float t, float from, float to) {
        return smooth((t - from) / (to - from));
    }

    /** 0 → 1 → 0: rises from `from` to `top`, falls until `to`. */
    private static float bump(float t, float from, float top, float to) {
        if (t <= from || t >= to) return 0;
        return t < top ? smooth((t - from) / (top - from)) : smooth((to - t) / (to - top));
    }

    /** The height of a hop from `from` to `to`: 0 at both ends, 1 in the middle. */
    private static float arc(float t, float from, float to) {
        float v = (t - from) / (to - from);
        return v <= 0 || v >= 1 ? 0 : 4 * v * (1 - v);
    }

    /** Shoots a little past 1 and comes back: a move that snaps into place. */
    private static float snap(float t, float from, float to) {
        float v = clamp((t - from) / (to - from)) - 1;
        return 1 + 2.70158f * v * v * v + 1.70158f * v * v;
    }

    /** A wave (-1 … 1) that stays longer at its ends and goes quickly through the middle; the smaller `e`, the longer. */
    private static float hold(float v, float e) {
        // (through the middle it would be infinitely steep: a straight piece there keeps it smooth)
        float m = Math.abs(v), k = m < 0.12f ? m * (float) Math.pow(0.12, e - 1) : (float) Math.pow(m, e);
        return Math.signum(v) * k;
    }
}
