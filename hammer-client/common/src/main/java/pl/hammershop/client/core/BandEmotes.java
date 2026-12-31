package pl.hammershop.client.core;

import static pl.hammershop.client.core.Emotes.*;

import java.util.ArrayList;
import java.util.List;

/**
 * The emotes with an instrument: „Gitara”, „Trąbka”, „Perkusja”, and for a crew „Kapela” (everybody another instrument, a circle that plays
 * to each other) and „Ognisko” (round a fire, one with a guitar). All but the guitar go by one clock, {@link #BEAT}: what the hands do, the
 * lights ({@code EmoteScenes}) and the notes one hears are on the same beats.
 *
 * <p>The instruments are made by tools/gen_band.py from the same numbers as the poses here. A hand does not swing by angles: it is told a
 * place – a fret, a key, the skin of a drum – and the arm turns so that its end (or the tip of the stick in it) lies there, however the
 * body leans at that moment ({@link #hand}, {@link #stick}). Places are model pixels in the player's own frame: x to the player's left,
 * y down from the neck (the ground is 24), -z ahead; what is worn on the body counts in the body's frame, which is the same while one
 * stands straight ({@link #onBody} and {@link #onArm} turn such a place into the player's frame).
 */
final class BandEmotes {
    /** One beat (seconds): 125 a minute. */
    static final float BEAT = 0.48f;
    /** What everybody holds in „Kapela” and at „Ognisko”, by the place in the crew (ids of the props in cosmetics.json, null: nothing). */
    static final String[] BAND = {"guitar", "drumkit", "trumpet", "keytar", "micstand"}, CAMP = {"campguitar", "marshmallow", null, "tambourine", "marshmallow"};

    // ───────────── moments (seconds) ─────────────

    /** „Gitara”: the first chord, the windmill (the arm comes down on the strings at _HIT), the solo, the leap and its landing. */
    static final float GUITAR_FIRST = 0.4f, GUITAR_MILL_FROM = 1.6f, GUITAR_MILL_HIT = 2.2f, GUITAR_SOLO_FROM = 2.3f, GUITAR_SOLO_TO = 3.36f, GUITAR_LEAP = 3.38f, GUITAR_LAND = 3.74f;
    /** „Trąbka”: three blasts (when each begins; how long it is held), the quick run, the last long high note, the deepest of the bow. */
    static final float[] TRUMPET_BLASTS = {2 * BEAT, 3 * BEAT, 4 * BEAT};
    static final float TRUMPET_BLAST = 0.3f, TRUMPET_RUN_FROM = 5 * BEAT, TRUMPET_RUN_TO = 7 * BEAT, TRUMPET_HIGH_FROM = 7.25f * BEAT, TRUMPET_HIGH_TO = 8.75f * BEAT, TRUMPET_BOW = 9.35f * BEAT;
    /** „Perkusja”: the sticks clicked together overhead, the fill round the toms, both arms high, the crash on both cymbals. */
    static final float[] DRUM_CLICKS = {BEAT, 1.5f * BEAT};
    static final float DRUMS_FILL_FROM = 8 * BEAT, DRUMS_UP = 10.3f * BEAT, CRASH = 11 * BEAT;
    /** „Kapela”: the build-up, the drop, the last chord. */
    static final float BAND_BUILD = 8 * BEAT, BAND_DROP = 12 * BEAT, BAND_END = 19 * BEAT;
    /** „Ognisko”: everybody sits, all of them cheer, they get up; the beats between which one claps along (on every one of them). */
    static final float CAMP_SAT = 1.4f * BEAT, CAMP_CHEER = 16 * BEAT, CAMP_UP = 18.4f * BEAT;
    static final int CAMP_CLAP_FROM = 3, CAMP_CLAP_TO = 14;

    // ───────────── the drums ─────────────

    /** The drums and cymbals ({@link Hit#drum}, {@link #DRUMS}). */
    static final int SNARE = 0, TOM_LEFT = 1, TOM_RIGHT = 2, FLOOR_TOM = 3, HIHAT = 4, CRASH_LEFT = 5, CRASH_RIGHT = 6, KICK = 7;
    /** The middle of what is struck: a skin, a cymbal – and of the front of the bass drum. */
    static final float[][] DRUMS = {{0, 15.2f, -12}, {3.7f, 9.6f, -15.2f}, {-3.7f, 9.6f, -15.2f}, {-11.2f, 14.3f, -11}, {10.4f, 12.4f, -12.2f}, {9.6f, 4.6f, -14.4f}, {-9.6f, 4.6f, -14.4f}, {0, 17.4f, -21.6f}};

    /** Something that is struck: when (seconds), which drum, with the right hand (the kick: the right foot). */
    record Hit(float t, int drum, boolean right) {
    }

    /** Everything „Perkusja” strikes, and the drummer of „Kapela”, in order. */
    static final Hit[] DRUM_HITS = drumHits(), BAND_HITS = bandHits();
    /** Where the drummer's hands go: the hits, and what is between them ({t, x, y, z, 1 = struck}), right and left. */
    private static final float[][][] DRUM_TRACK = {track(DRUM_HITS, true, false), track(DRUM_HITS, false, false)}, BAND_TRACK = {track(BAND_HITS, true, true), track(BAND_HITS, false, true)};
    /** From the shoulder to the tip of a stick, and how far the tip is lifted off the arm's own line (the hand holds the stick so). */
    static final float STICK = 13.5f, STICK_LIFT = 0.275f;
    /** How deep the drummer's hips sink onto the stool. */
    static final float STOOL = 5;

    // ───────────── where things are ─────────────

    /** The middles of the amplifiers' lower and upper cones behind the guitarist (root), left and right. */
    static final float[][] AMP_CONES = {{12.5f, 19.4f, 6.6f}, {12.5f, 10.2f, 6.6f}, {-12.5f, 19.4f, 6.6f}, {-12.5f, 10.2f, 6.6f}};
    /** The guitar (on the body): its bridge, the way along its neck; how far up the neck the hand of a low chord lies, where the strings are struck, where they end. */
    static final float[] GUITAR = {-4.4f, 11.2f, -4.9f}, GUITAR_NECK = way(0.86f, -0.42f, -0.36f);
    static final float FRET = 12.4f, STRUM = 3.2f, GUITAR_HEAD = 19;
    /** The acoustic guitar on the lap (on the body). */
    static final float[] CAMP_GUITAR = {-5.0f, 6.4f, -4.7f}, CAMP_NECK = way(0.88f, -0.27f, -0.38f);
    static final float CAMP_FRET = 13.2f, CAMP_STRUM = 4.6f;
    /** The keytar (on the body): the low end of its keys, the way along it; the keys reach so far, the hand on its neck lies there. */
    static final float[] KEYTAR = {-8.2f, 10.6f, -5.6f}, KEYTAR_NECK = way(0.93f, -0.26f, -0.24f);
    static final float KEYS = 12.5f, KEYTAR_GRIP = 16;
    /**
     * The trumpet as it is played (the body's frame, nothing leaning): the right hand under its valves, the left one before it, its mouthpiece
     * and the middle of its bell. {@link #bell} says where the bell is at any moment.
     */
    static final float[] VALVES = {-1.3f, 1.2f, -8.6f}, TUBE = {1.6f, 1.3f, -9.2f}, LIPS = {0, -1.6f, -4.4f}, BELL = {0.6f, -1.6f, -17.6f};
    /** The microphone's head before the singer's lips, where a hand holds the stand, the lamp of the monitor on the ground (root). */
    static final float[] MIC = {0, -0.7f, -7.9f}, MIC_STAND = {0, 6.0f, -9.7f}, MONITOR = {-9.5f, 20.6f, -12.5f};
    /** The marshmallow on its stick, in the right arm's frame ({@link #onArm}). */
    static final float[] MARSHMALLOW = {-1, 20.4f, -4.2f};
    /** What stands or hangs by a dancer (root): the mirror ball, the two speakers of the boombox. */
    static final float[] DISCO_BALL = {0, -22, 0};
    static final float[][] BOOMBOX = {{7.4f, 19.6f, 5.1f}, {15.7f, 19.6f, 2.6f}};

    private BandEmotes() {
    }

    static boolean has(String id) {
        return switch (id) {
            case "guitar", "trumpet", "drums", "teamband", "teamcamp" -> true;
            default -> false;
        };
    }

    static void pose(String id, float t, float len, int role, int count, float[] pose) {
        blank(pose);
        for (int k = HEAD; k < HEAD + 18; k++) pose[k] = 0;
        pose[RIGHT_ARM + 2] = 0.07f;
        pose[LEFT_ARM + 2] = -0.07f;
        switch (id) {
            case "guitar" -> guitar(t, len, pose);
            case "trumpet" -> trumpet(t, len, pose);
            case "drums" -> drums(t, len, pose);
            case "teamband" -> band(t / BEAT, len / BEAT, role, pose);
            case "teamcamp" -> camp(t / BEAT, len / BEAT, role, pose);
            default -> pose[WEIGHT] = 0;
        }
    }

    // ───────────── „Gitara” ─────────────

    private static void guitar(float t, float len, float[] pose) {
        float e = Math.min(ramp(t, 0, 0.26f), ramp(len - t, 0, 0.3f)), b = t * GUITAR_BEAT;
        float mill = millOf(t, GUITAR_MILL_FROM, GUITAR_MILL_HIT), milling = bump(t, GUITAR_MILL_FROM - 0.06f, GUITAR_MILL_FROM + 0.2f, GUITAR_MILL_HIT + 0.02f);
        float solo = snap(t, GUITAR_SOLO_FROM, GUITAR_SOLO_FROM + 0.34f) * (1 - ramp(t, GUITAR_SOLO_TO - 0.2f, GUITAR_SOLO_TO));
        float air = arc(t, GUITAR_LEAP, GUITAR_LAND), crouch = bump(t, GUITAR_LEAP - 0.2f, GUITAR_LEAP - 0.06f, GUITAR_LEAP + 0.04f) + 1.1f * bump(t, GUITAR_LAND - 0.03f, GUITAR_LAND + 0.05f, len);
        // the first chord: the arm goes up before it, and comes down hard
        float first = bump(t, 0.08f, 0.26f, GUITAR_FIRST), hit = 1.5f * bump(t, GUITAR_MILL_HIT - 0.16f, GUITAR_MILL_HIT + 0.02f, GUITAR_MILL_HIT + 0.24f);
        float riff = (1 - milling) * (1 - Math.min(1, solo)) * ramp(t, GUITAR_FIRST - 0.05f, GUITAR_FIRST) * (1 - ramp(t, GUITAR_LEAP - 0.2f, GUITAR_LEAP));
        float bang = down(b - 0.06f) * riff, stomp = (float) Math.pow(Math.max(0, sin(frac(b) * PI)), 1.5) * riff;
        float pick = riff * -cos(b * TAU) + solo * 0.42f * sin(t * TAU * 8);
        boolean right = Math.floorMod((int) Math.floor(b), 2) == 0;

        pose[BEND] = (0.10f * riff + 0.34f * bang - 0.10f * first - 0.62f * solo - 0.16f * milling + 0.24f * hit + 0.3f * crouch - 0.3f * air) * e;
        pose[LEAN] = (-0.10f * solo - 0.07f * milling + 0.05f * sin(b * PI * 0.5) * riff) * e;
        pose[BODY + 1] = (-0.10f + 0.16f * solo + 0.14f * milling - 0.12f * bang) * e;
        pose[HEAD] = (0.10f + 0.62f * down(b - 0.14f) * riff - 0.12f * first - 0.36f * solo - 0.25f * milling + 0.5f * hit - 0.35f * air) * e;
        pose[HEAD + 1] = (0.12f - 0.42f * solo - 0.5f * milling) * e;
        pose[HEAD + 2] = (0.26f * solo * sin(t * TAU * 1.9) + 0.10f * sin(b * PI) * riff) * e;
        // a wide stance, a boot that comes down on every beat; in the solo he hangs far back over bent legs, in the leap they fly apart
        float wide = 0.24f * e;
        pose[RIGHT_LEG] = (-0.12f - 0.42f * (right ? stomp : 0) - 0.16f * solo + 0.55f * air) * e;
        pose[LEFT_LEG] = (0.14f - 0.42f * (right ? 0 : stomp) + 0.10f * solo - 0.95f * air) * e;
        pose[RIGHT_LEG + 1] = 0.22f * e;
        pose[LEFT_LEG + 1] = -0.22f * e;
        pose[RIGHT_LEG + 2] = wide + 0.1f * air;
        pose[LEFT_LEG + 2] = -wide - 0.1f * air;
        pose[SWAY] = (1.1f * sin(b * PI * 0.5) * riff - 0.8f * solo) * e;
        ends(pose, (0.9f + 0.5f * bang + 1.0f * solo + 1.8f * crouch) * e, 7.5f * air + 0.7f * (1 - down(b)) * riff * e);

        guitarHands(pose, GUITAR, GUITAR_NECK, FRET - 4.6f * solo * (0.75f + 0.25f * sin(t * TAU * 1.9)) + 0.9f * sin(b * PI * 0.5) * riff, STRUM, pick, Math.max(first, 0.8f * air), mill, milling, e);
    }

    /** The turn of a windmill, 0 … 1 (slowly away from the strings, fast over the top and down into them). */
    private static float millOf(float t, float from, float to) {
        float u = clamp((t - from) / (to - from));
        return 0.35f * smooth(u) + 0.65f * (float) Math.pow(u, 1.8);
    }

    /**
     * Both hands on a guitar: the left one round its neck `fret` pixels up it, the right one before the strings – `pick` across them (-1 above,
     * 1 below), `up` lifted for a chord; mill 0 … 1: that arm goes right round, back and over the top (`milling`: how far it is away from the
     * strings then).
     */
    private static void guitarHands(float[] pose, float[] at, float[] neck, float fret, float strum, float pick, float up, float mill, float milling, float e) {
        // (across the strings, downwards)
        float nx = neck[0], ny = neck[1], nz = neck[2], flat = (float) Math.sqrt(nx * nx + ny * ny);
        float ax = -ny / flat, ay = nx / flat;
        hand(pose, LEFT_ARM, at[0] + nx * fret, at[1] + ny * fret + 0.4f, at[2] + nz * fret, 0, e);
        float across = 1.7f * pick;
        hand(pose, RIGHT_ARM, at[0] + nx * strum + ax * across - 3.5f * up, at[1] + ny * strum + ay * across - 9 * up, at[2] + nz * strum - 2.3f - 1.5f * up, 0, e);
        if (mill > 0 && mill < 1) {
            pose[RIGHT_ARM] += TAU * mill;
            pose[RIGHT_ARM + 1] *= 1 - milling;
            pose[RIGHT_ARM + 2] += (0.34f - pose[RIGHT_ARM + 2]) * milling;
        }
    }

    // ───────────── „Trąbka” ─────────────

    private static void trumpet(float t, float len, float[] pose) {
        float e = Math.min(ramp(t, 0, 0.26f), ramp(len - t, 0, 0.3f)), b = t / BEAT;
        float raise = snap(t, 0.24f, 0.66f) * (1 - ramp(t, TRUMPET_HIGH_TO, TRUMPET_HIGH_TO + 0.26f)), wind = bump(t, 0.02f, 0.2f, 0.4f);
        float breath = 0, blast = 0, kick = 0;
        for (int i = 0; i < TRUMPET_BLASTS.length; i++) {
            float at = TRUMPET_BLASTS[i], more = 1 + 0.18f * i;
            breath += more * bump(t, at - 0.2f, at - 0.07f, at + 0.03f);
            blast += more * (at > t + 0.05f ? 0 : snap(t, at - 0.05f, at + 0.09f)) * (1 - ramp(t, at + TRUMPET_BLAST - 0.06f, at + TRUMPET_BLAST + 0.1f));
            kick += bump(t, at - 0.06f, at + 0.04f, at + 0.26f);
        }
        float run = ramp(t, TRUMPET_RUN_FROM - 0.1f, TRUMPET_RUN_FROM + 0.1f) * (1 - ramp(t, TRUMPET_RUN_TO - 0.1f, TRUMPET_RUN_TO + 0.06f));
        float gather = bump(t, TRUMPET_RUN_TO - 0.14f, TRUMPET_HIGH_FROM - 0.12f, TRUMPET_HIGH_FROM + 0.04f);
        float high = snap(t, TRUMPET_HIGH_FROM - 0.06f, TRUMPET_HIGH_FROM + 0.2f) * (1 - ramp(t, TRUMPET_HIGH_TO - 0.04f, TRUMPET_HIGH_TO + 0.2f)), shake = sin(t * TAU * 6.5f) * high;
        float bow = bump(t, TRUMPET_HIGH_TO + 0.06f, TRUMPET_BOW, len + 0.12f);
        float hips = sin(b * PI) * run, twice = Math.abs(sin(b * PI)) * run;

        pose[HEAD] = 0.14f * breath - 0.30f * blast - 0.05f * run + 0.18f * gather - 0.52f * high + 0.35f * bow + 0.015f * shake;
        pose[BEND] = 0.22f * wind + 0.20f * breath - 0.26f * blast + 0.05f * twice + 0.32f * gather - 0.40f * high + 0.72f * bow;
        pose[LEAN] = -0.13f * hips;
        // (the head goes round with the shoulders: the mouthpiece stays at the lips)
        pose[BODY + 1] = pose[HEAD + 1] = 0.16f * hips - 0.10f * wind;
        pose[SWAY] = 2.6f * hips;
        pose[RIGHT_LEG] = -0.10f * blast - 0.30f * Math.max(0, hips) + 0.16f * high - 0.10f * bow;
        pose[LEFT_LEG] = 0.14f * blast - 0.30f * Math.max(0, -hips) - 0.62f * high * ramp(t, TRUMPET_HIGH_FROM + 0.1f, TRUMPET_HIGH_FROM + 0.34f) + 0.12f * bow;
        pose[RIGHT_LEG + 2] = 0.12f * e;
        pose[LEFT_LEG + 2] = -0.12f * e;
        ends(pose, (0.5f + 0.7f * wind + 0.9f * breath + 1.5f * gather + 0.5f * twice) * e, 1.6f * kick * Math.max(0, 1 - breath) + 0.9f * twice + 0.6f * high);
        trumpetHands(pose, raise, wind, bow, e);
    }

    /**
     * The trumpet hangs in the right hand and is swung up to the lips (`raise`): the arm goes there together with the head, so the mouthpiece
     * stays at the mouth however it looks up. The left hand comes under it.
     */
    private static void trumpetHands(float[] pose, float raise, float wind, float bow, float e) {
        float r = Math.max(0, raise), pitch = pose[HEAD] * Math.min(1, r);
        float[] m = MATRIX.get(), q = POINT.get();
        // where its tube is in the frame of the right arm, as it lies there at the lips
        aim(m, VALVES[0] + 5, VALVES[1] - 2, VALVES[2]);
        into(m, TUBE[0] + 5, TUBE[1] - 2, TUBE[2], q);
        // from beside the hip, a little back first, up to the lips
        aim(m, -0.6f + (VALVES[0] + 5.6f) * r - 0.8f * bow, 10 + (VALVES[1] - 12) * r, -1.5f + (VALVES[2] + 1.5f) * r + (4.5f * wind + 2 * bow) * Math.max(0, 1 - r));
        about(m, pitch);
        store(m, pose, RIGHT_ARM);
        out(m, q[0], q[1], q[2], q);
        ease(pose, RIGHT_ARM, e);
        float with = smooth((r - 0.5f) / 0.42f), free = 1 - with;
        hand(pose, LEFT_ARM, 5.7f + (q[0] - 10.7f) * with + 2.5f * bow * free, 12 + (q[1] - 10) * with - 2.5f * bow * free, -0.6f + (q[2] + 0.6f) * with - 1.5f * bow * free, 0, e);
    }

    /** The middle of the trumpet's bell in the player's own frame, for a pose that holds one. */
    static void bell(float[] pose, float[] out) {
        float[] m = MATRIX.get(), q = POINT.get();
        aim(m, VALVES[0] + 5, VALVES[1] - 2, VALVES[2]);
        into(m, BELL[0] + 5, BELL[1] - 2, BELL[2], q);
        onArm(pose, RIGHT_ARM, q[0], q[1], q[2], out);
    }

    // ───────────── „Perkusja” ─────────────

    private static void drums(float t, float len, float[] pose) {
        float b = t / BEAT, sit = ramp(t, 0.05f, 0.42f) * (1 - ramp(t, len - 0.42f, len - 0.06f));
        float up = bump(b, 9.9f, 10.4f, 10.98f), crash = ring(b, 11, 1.1f, 2.2f) + 0.6f * bump(b, 10.9f, 11.05f, 11.7f), fill = ramp(b, 7.8f, 8.2f) * (1 - ramp(b, 9.8f, 10.1f)), clicks = bump(b, 0.55f, 1.1f, 1.95f);
        drummer(b, sit, up, crash, fill, clicks, DRUM_TRACK, DRUM_HITS, t, pose);
    }

    /** The one on the stool: the body goes with the beat, the head with the hands, the right foot with the kick – and each stick from hit to hit. */
    private static void drummer(float b, float sit, float up, float crash, float fill, float clicks, float[][][] track, Hit[] hits, float t, float[] pose) {
        float play = sit * (1 - Math.min(1, up)), groove = play * (1 - clicks);
        float[] right = POINT.get(), left = OTHER.get();
        place(track[0], t, right);
        place(track[1], t, left);
        float side = clamp((right[0] + left[0]) / 22 + 0.5f) - 0.5f; // where the hands are, right to left
        pose[HEAD] = (0.16f + 0.34f * down(b - 0.12f)) * groove - 0.55f * up * sit + 0.5f * crash * sit - 0.12f * clicks;
        pose[HEAD + 1] = -0.7f * side * play;
        pose[HEAD + 2] = 0.10f * sin(b * PI) * groove;
        pose[BODY + 1] = -0.42f * side * play;
        pose[BEND] = (0.12f + 0.08f * down(b)) * groove + 0.10f * fill * play - 0.26f * up * sit + 0.22f * crash * sit;
        pose[LEAN] = 0.34f * side * play + 0.04f * sin(b * PI) * groove;
        // the legs round the snare, the right foot on the pedal
        float kick = 0;
        for (Hit h : hits) if (h.drum == KICK) kick += bump(t, h.t - 0.16f, h.t - 0.07f, h.t + 0.01f);
        legs(pose, STOOL * sit, 0.52f);
        ground(pose, 0);
        pose[RIGHT_LEG] -= 0.16f * kick * sit;
        pose[LEFT_LEG] -= 0.07f * down(b - 0.5f) * groove;
        pose[HOP] += (0.35f * down(b - 0.5f) * groove + 2.2f * up) * sit;
        stick(pose, RIGHT_ARM, right[0], right[1], right[2], sit);
        stick(pose, LEFT_ARM, left[0], left[1], left[2], sit);
    }

    /** Alternating hands on the eighths, a kick on every beat: crash, hi-hat, snare, hi-hat …, a fill in sixteenths round the toms, both arms high, and the crash. */
    private static Hit[] drumHits() {
        List<Hit> all = new ArrayList<>();
        int[] bar = {CRASH_RIGHT, HIHAT, SNARE, HIHAT, FLOOR_TOM, HIHAT, SNARE, HIHAT, CRASH_RIGHT, HIHAT, SNARE, TOM_LEFT};
        for (int k = 0; k < bar.length; k++) all.add(new Hit((2 + k * 0.5f) * BEAT, bar[k], k % 2 == 0));
        fill(all, 8);
        for (float b = 2; b < 10; b++) all.add(new Hit(b * BEAT, KICK, true));
        crash(all, 11);
        return sorted(all);
    }

    /** The same for „Kapela”: a verse, a roll that gets thicker, the drop on both cymbals, a wilder second part, a fill and the last chord. */
    private static Hit[] bandHits() {
        List<Hit> all = new ArrayList<>();
        int[] verse = {FLOOR_TOM, HIHAT, SNARE, HIHAT}, loud = {CRASH_RIGHT, HIHAT, SNARE, CRASH_LEFT, FLOOR_TOM, HIHAT, SNARE};
        for (int k = 0; k < 12; k++) all.add(new Hit((2 + k * 0.5f) * BEAT, verse[k % 4], k % 2 == 0));
        for (int k = 0; k < 4; k++) all.add(new Hit((8 + k * 0.5f) * BEAT, SNARE, k % 2 == 0));
        for (int k = 0; k < 6; k++) all.add(new Hit((10 + k * 0.25f) * BEAT, k < 4 ? SNARE : k == 4 ? TOM_RIGHT : TOM_LEFT, k % 2 == 0));
        crash(all, 12);
        for (int k = 0; k < loud.length; k++) all.add(new Hit((13 + k * 0.5f) * BEAT, loud[k], k % 2 == 0));
        fill(all, 16.5f);
        for (float b = 2; b < 10; b++) all.add(new Hit(b * BEAT, KICK, true));
        for (float b = 10; b < 11.6f; b += 0.5f) all.add(new Hit(b * BEAT, KICK, true));
        for (float b = 13; b < 18.4f; b++) all.add(new Hit(b * BEAT, KICK, true));
        crash(all, 19);
        return sorted(all);
    }

    /** Sixteenths: snare, the left tom, the right one, the snare again and the big one on the floor. */
    private static void fill(List<Hit> all, float beat) {
        int[] round = {SNARE, SNARE, TOM_LEFT, TOM_LEFT, TOM_RIGHT, TOM_RIGHT, SNARE, FLOOR_TOM};
        for (int k = 0; k < round.length; k++) all.add(new Hit((beat + k * 0.25f) * BEAT, round[k], k % 2 == 1));
    }

    private static void crash(List<Hit> all, float beat) {
        all.add(new Hit(beat * BEAT, CRASH_RIGHT, true));
        all.add(new Hit(beat * BEAT, CRASH_LEFT, false));
        all.add(new Hit(beat * BEAT, KICK, true));
    }

    private static Hit[] sorted(List<Hit> all) {
        all.sort((a, b) -> Float.compare(a.t, b.t));
        return all.toArray(new Hit[0]);
    }

    /** What one hand does: its hits, both sticks clicked overhead before them, held high before a crash – and ready over the snare at both ends. */
    private static float[][] track(Hit[] hits, boolean right, boolean band) {
        float s = right ? -1 : 1, before = 0;
        List<float[]> keys = new ArrayList<>();
        keys.add(new float[] {0.1f, 5.8f * s, 14, -9, 0});
        keys.add(new float[] {0.72f * BEAT, 3.6f * s, -3.5f, -9, 0});
        for (float click : DRUM_CLICKS) keys.add(new float[] {click, -0.1f * s, -3.2f, -9.2f, 1});
        for (Hit h : hits) {
            if (h.drum == KICK || h.right != right) continue;
            float[] at = DRUMS[h.drum];
            // both arms up before a crash on both cymbals
            if (h.t == CRASH && !band || band && (h.t == BAND_DROP || h.t == BAND_END)) {
                float high = band ? h.t - 0.36f * BEAT : DRUMS_UP;
                keys.add(new float[] {high, 6.5f * s, -12, -5, 0});
                if (!band) keys.add(new float[] {high + 0.28f * BEAT, 7.5f * s, -13, -3, 0});
            }
            // (each hand its own side of the skin, and only as far across the kit as the stick reaches)
            float x = at[0] + (h.drum == SNARE ? 1.0f * s : h.drum == TOM_LEFT && right ? -1.4f : h.drum == TOM_RIGHT && !right ? 1.4f : 0);
            keys.add(new float[] {h.t, x, at[1], at[2] + (h.drum == SNARE || h.drum == HIHAT || h.drum == FLOOR_TOM ? 0.4f : 1.0f), 1});
            before = h.t;
        }
        keys.add(new float[] {before + 0.62f * BEAT, 9 * s, -5, -10, 0});
        keys.add(new float[] {before + 1.0f * BEAT, 7 * s, 8, -10, 0});
        return keys.toArray(new float[0][]);
    }

    /** Where a stick's tip is on its way: up off what it struck, and down onto the next one faster than it rose. */
    private static void place(float[][] track, float t, float[] out) {
        int n = track.length;
        if (t <= track[0][0] || t >= track[n - 1][0]) {
            System.arraycopy(track[t <= track[0][0] ? 0 : n - 1], 1, out, 0, 3);
            return;
        }
        int i = 0;
        while (t >= track[i + 1][0]) i++;
        float[] a = track[i], b = track[i + 1];
        float time = b[0] - a[0], u = (t - a[0]) / time, w = smooth(u);
        float lift = b[4] > 0 ? (a[4] > 0 ? 9.5f : 2.5f) * Math.min(1, time / BEAT + 0.12f) * sin(Math.pow(u, 1.3) * Math.PI) : 0;
        out[0] = a[1] + (b[1] - a[1]) * w;
        out[1] = a[2] + (b[2] - a[2]) * w - lift;
        out[2] = a[3] + (b[3] - a[3]) * w + 0.32f * lift;
    }

    // ───────────── „Kapela” ─────────────

    private static void band(float b, float len, int role, float[] pose) {
        float e = Math.min(ramp(b, 0, 0.7f), ramp(len - b, 0, 0.6f));
        float verse = ramp(b, 0.8f, 1.2f) * (1 - ramp(b, 7.8f, 8.6f)), build = ramp(b, 7.8f, 9) * (1 - ramp(b, 11.6f, 11.95f)), harder = build * ramp(b, 8.5f, 11.6f);
        float load = bump(b, 11.45f, 11.8f, 12.02f) + bump(b, 18.35f, 18.78f, 19.02f), air = arc(b, 11.94f, 12.74f), land = bump(b, 12.68f, 12.84f, 13.2f);
        float solo = ramp(b, 12.7f, 13.2f) * (1 - ramp(b, 18.0f, 18.5f)), end = snap(b, 18.8f, 19.16f) * (1 - ramp(b, 19.55f, 20.1f));
        if (b < 18.8f) end = 0;
        if (role == 1) {
            float sit = ramp(b, 0.1f, 0.9f) * (1 - ramp(b, 19.2f, 19.9f));
            float up = bump(b, 11.4f, 11.72f, 11.98f) + bump(b, 18.4f, 18.7f, 18.98f), crash = ring(b, 12, 1.1f, 2.2f) + ring(b, 19, 1.1f, 2.2f) + 0.6f * (bump(b, 11.9f, 12.05f, 12.6f) + bump(b, 18.9f, 19.05f, 19.7f));
            drummer(b, sit, up, crash, harder * 0.8f + ramp(b, 16.3f, 16.7f) * (1 - ramp(b, 18.3f, 18.6f)), bump(b, 0.55f, 1.1f, 1.95f), BAND_TRACK, BAND_HITS, b * BEAT, pose);
            return;
        }
        float nod = down(b), late = down(b - 0.12f), side = sin(b * PI * 0.5), hips = sin(b * PI);
        float beat = 0.55f * verse + (0.6f + 0.6f * harder) * build + 0.35f * solo;
        // everybody: the head and the knees on every beat, lower and stronger towards the drop, then all of them off the ground at once
        pose[HEAD] = (0.06f + 0.42f * late) * beat - 0.35f * air + 0.25f * load - 0.42f * end;
        pose[HEAD + 1] = 0.10f * side * verse;
        pose[HEAD + 2] = 0.07f * hips * (verse + solo);
        pose[BEND] = (0.04f + 0.13f * nod) * beat + 0.20f * harder + 0.34f * load + 0.2f * land - 0.14f * air - 0.24f * end;
        pose[LEAN] = 0.05f * side * verse;
        pose[SWAY] = 1.0f * side * (verse + 0.4f * solo);
        pose[RIGHT_LEG] = (-0.12f + 0.75f * air) * e;
        pose[LEFT_LEG] = (0.12f - 0.85f * air) * e;
        pose[RIGHT_LEG + 1] = 0.16f * e;
        pose[LEFT_LEG + 1] = -0.16f * e;
        pose[RIGHT_LEG + 2] = 0.18f * e;
        pose[LEFT_LEG + 2] = -0.18f * e;
        float low = (0.4f + 0.7f * nod * beat + 1.3f * harder + 1.9f * load + 1.4f * land) * e, off = 8.5f * air + 0.5f * (1 - nod) * verse;
        switch (role) {
            case 0 -> {
                // the guitar: a riff, a windmill into the second part, the solo leaning far back, the last chord with the arm thrown up
                float mill = millOf(b, 13.0f, 14.0f), milling = bump(b, 12.94f, 13.3f, 14.03f), lead = snap(b, 14.1f, 14.7f) * (1 - ramp(b, 17.9f, 18.4f)), riff = (1 - milling) * (1 - Math.min(1, lead)) * e;
                float up = bump(b, 0.3f, 0.7f, 1) + bump(b, 11.4f, 11.75f, 12) + bump(b, 18.4f, 18.76f, 19) + 1.25f * end * ramp(b, 19.0f, 19.3f);
                pose[BEND] += -0.52f * lead - 0.14f * milling;
                pose[LEAN] += -0.09f * lead;
                pose[BODY + 1] = -0.08f * e + 0.14f * lead;
                pose[HEAD] += -0.42f * lead - 0.2f * milling;
                pose[HEAD + 1] += 0.1f * e - 0.42f * lead;
                pose[HEAD + 2] += 0.22f * lead * hips;
                pose[RIGHT_LEG] += -0.14f * lead;
                ends(pose, low + 0.7f * lead, off);
                float pick = -cos(b * TAU * (build > 0.5f ? 2 : 1)) * riff + 0.42f * lead * sin(b * TAU * 4);
                guitarHands(pose, GUITAR, GUITAR_NECK, FRET - 4.6f * lead * (0.75f + 0.25f * hips) + 0.8f * side * verse, STRUM, pick, up, mill, milling, e);
            }
            case 2 -> {
                // the trumpet: short soft notes in the verse, long ones in the build-up, blasts to the sky after the drop
                float raise = snap(b, 0.7f, 1.5f) * (1 - ramp(b, 19.7f, 20.1f)), blast = 0, breath = 0;
                for (int k = 0; k < 11; k++) {
                    float at = k < 3 ? 2 + 2 * k : k < 5 ? 8 + 2 * (k - 3) : k < 10 ? 13 + (k - 5) : 19, more = at < 8 ? 0.45f : at < 12 ? 0.6f : 1;
                    breath += more * bump(b, at - 0.42f, at - 0.15f, at + 0.06f);
                    if (b > at - 0.1f) blast += more * snap(b, at - 0.1f, at + 0.18f) * (1 - ramp(b, at + 0.5f, at + 0.8f));
                }
                blast += 0.6f * air;
                pose[HEAD] = 0.10f * breath - 0.36f * blast + 0.12f * load + 0.10f * nod * verse;
                pose[HEAD + 2] = 0;
                pose[BEND] = 0.05f * nod * beat + 0.16f * breath - 0.26f * blast + 0.2f * harder + 0.24f * load - 0.1f * end;
                pose[LEAN] = -0.09f * hips * (verse + solo);
                pose[SWAY] = 2.0f * hips * (verse + solo);
                pose[BODY + 1] = pose[HEAD + 1] = 0.12f * hips * (verse + solo);
                pose[LEFT_LEG] += -0.32f * Math.max(0, -hips) * solo;
                pose[RIGHT_LEG] += -0.32f * Math.max(0, hips) * solo;
                ends(pose, low + 0.4f * breath, off + 1.2f * Math.max(0, blast) * solo);
                trumpetHands(pose, raise, bump(b, 0, 0.5f, 1), 0, e);
            }
            case 3 -> {
                // the keytar: the right hand runs up and down the keys, hammers in the build-up, then the whole thing is swung up high
                float rate = build > 0.5f ? 4 : 2, run = 0.5f + 0.5f * sin(b * PI * 0.5f * (1 + smooth((b - 12.4f) / 0.6f)) + (b > 12.4f ? PI : 0) * 0);
                float press = Math.abs(sin(b * rate * PI)), high = bump(b, 13.8f, 15.2f, 17.6f), up = bump(b, 11.4f, 11.75f, 12) + bump(b, 18.4f, 18.76f, 19) + 1.1f * end * ramp(b, 19.0f, 19.3f);
                pose[LEAN] += -0.22f * high * e + 0.06f * side * solo;
                pose[BEND] += -0.34f * high + 0.06f * solo;
                pose[BODY + 1] = -0.12f * e + (0.16f * side * (1 - high) + 0.1f * high) * (verse + solo);
                pose[HEAD] += -0.3f * high + 0.16f * verse;
                pose[HEAD + 1] += (0.16f - 0.35f * run) * e;
                pose[RIGHT_LEG] += -0.2f * high;
                ends(pose, low + 0.6f * high, off);
                float s = 1.8f + (KEYS - 4.2f) * run, grip = KEYTAR_GRIP + 0.5f * side;
                float[] k = KEYTAR, n = KEYTAR_NECK; // (its keys lie on the lower half of it)
                hand(pose, LEFT_ARM, k[0] + n[0] * grip, k[1] + n[1] * grip + 0.5f, k[2] + n[2] * grip, 0, e);
                hand(pose, RIGHT_ARM, k[0] + n[0] * s - 3 * up, k[1] + n[1] * s + 0.9f - 1.6f * press - 9 * up, k[2] + n[2] * s - 2.6f - 0.7f * press, 0, e);
            }
            case 4 -> {
                // the singer: one hand on the stand, the other one tells the story; both pull at it in the build-up; that arm goes up with the drop and waves the crowd along
                float point = bump(b, 3.2f, 4, 5.2f) + bump(b, 6.4f, 7.1f, 8.2f), open = bump(b, 1.4f, 2.4f, 3.6f) + bump(b, 4.8f, 5.6f, 6.8f), wave = solo * hips;
                float wide = b < 18.7f ? 0 : snap(b, 18.7f, 19.24f) * (1 - ramp(b, 19.55f, 20.1f)), fist = b < 11.75f ? 0 : snap(b, 11.75f, 12.1f) * (1 - ramp(b, 18.0f, 18.5f));
                // (the mouth stays before the microphone: the knees go with the beat, the back hardly does)
                float shaken = sin(b * TAU * 2) * harder;
                pose[BEND] = (0.08f + 0.05f * nod) * (verse + build) + 0.05f * solo + 0.10f * load - 0.14f * air - 0.24f * end - 0.06f * fist;
                pose[HEAD] = (0.05f + 0.16f * late) * beat - 0.10f * (verse + build) + 0.10f * load - 0.35f * air - 0.10f * fist - 0.42f * end;
                pose[HEAD + 1] = 0.10f * side * (verse + solo) + 0.22f * shaken;
                pose[HEAD + 2] = 0.12f * side * verse + 0.10f * wave + 0.10f * shaken;
                pose[SWAY] = 0.6f * side * verse + 1.2f * wave + 0.5f * shaken;
                pose[LEAN] += 0.09f * wave;
                ends(pose, low, off);
                reach(pose, RIGHT_ARM, MIC_STAND[0] - 0.4f, MIC_STAND[1] + 0.8f * nod * build, MIC_STAND[2], 0, e);
                raise(pose, RIGHT_ARM, -11.5f, -5.5f, -3, wide * e);
                reach(pose, LEFT_ARM, MIC_STAND[0] + 0.4f, MIC_STAND[1] + 3.4f + 0.8f * nod * build, MIC_STAND[2], 0, build * e);
                raise(pose, LEFT_ARM, 6.5f, 1.5f + 1.2f * late, -8, Math.min(1, open) * verse * (1 - build));
                raise(pose, LEFT_ARM, 4.0f, -5.5f, -9, Math.min(1, point) * (1 - build));
                raise(pose, LEFT_ARM, 6.5f + 4.2f * wave, -10 + 2.0f * late * solo, -3.5f, fist * e);
                raise(pose, LEFT_ARM, 11.5f, -5.5f, -3, wide * e);
            }
            default -> {
            }
        }
    }

    // ───────────── „Ognisko” ─────────────

    private static void camp(float b, float len, int role, float[] pose) {
        float stand = CAMP_UP / BEAT, sit = ramp(b, 0.15f, CAMP_SAT / BEAT) * (1 - ramp(b, stand, len - 0.25f)), e = Math.min(ramp(b, 0.2f, 1.3f), ramp(len - b, 0, 1.2f));
        float stoop = bump(b, 0.1f, 0.7f, 1.5f) + bump(b, stand - 0.3f, stand + 0.4f, len);
        float cheer = b < 15.7f ? 0 : snap(b, 15.7f, 16.15f) * (1 - ramp(b, 17.6f, 18.3f)), song = ramp(b, 1.6f, 2.6f) * (1 - ramp(b, 15.4f, 15.9f)), low = bump(b, 15.2f, 15.6f, 15.95f);
        // to one side for two beats, to the other for two: all of them together
        float sway = sin((b - 1) * PI * 0.5) * song, late = sin((b - 1.35f) * PI * 0.5) * song, bounce = Math.abs(sin((b - 16) * PI)) * cheer;
        pose[LEAN] = 0.15f * sway + 0.07f * sin((b - 16) * PI) * cheer;
        pose[BEND] = 0.10f * e + 0.42f * stoop + 0.18f * low - 0.24f * cheer;
        pose[HEAD] = 0.04f + 0.10f * down(b * 0.5f) * song - 0.3f * cheer + 0.2f * low - 0.2f * stoop;
        pose[HEAD + 2] = 0.13f * late;
        legs(pose, 10 * sit, 0.46f);
        pose[GLIDE_Z] = 2.5f * sit;
        ground(pose, 1.6f * bounce);
        switch (role) {
            case 0 -> {
                // one with the guitar on the lap: down on the beat, up between them, the eyes on the frets now and then
                float look = bump(b, 3.5f, 4.4f, 6.2f) + bump(b, 10.5f, 11.4f, 13);
                pose[HEAD] += 0.10f * e + 0.14f * look;
                pose[HEAD + 1] = 0.06f * e - 0.38f * look;
                pose[BODY + 1] = -0.10f * e;
                // (another chord every four beats)
                float bar = b / 4, chord = 1.1f * (Math.floorMod((int) Math.floor(bar), 2) == 0 ? 1 : -1) * (1 - 2 * smooth(frac(bar) * 6 - 5)) * song;
                guitarHands(pose, CAMP_GUITAR, CAMP_NECK, CAMP_FRET + chord, CAMP_STRUM, -0.85f * cos(b * TAU) * song, 0, 0, 0, e);
                raise(pose, RIGHT_ARM, -7.5f - 1.2f * bounce, -9.5f, -4, cheer);
            }
            case 1, 4 -> {
                // a marshmallow over the fire, turned slowly; it catches fire once, is shaken out, looked at – and goes back in
                float own = role == 1 ? 0 : 3.2f, fire = bump(b, 6.6f + own, 7.1f + own, 8.6f + own), shake = sin(b * TAU * 1.8f) * bump(b, 6.9f + own, 7.3f + own, 8.3f + own), look = bump(b, 8.2f + own, 9.0f + own, 10.6f + own);
                pose[HEAD] += -0.12f * fire + 0.05f * look;
                pose[HEAD + 1] = (role == 1 ? 0.10f : -0.10f) * song - 0.12f * look;
                pose[BODY + 1] = -0.12f * e - 0.10f * fire;
                reach(pose, RIGHT_ARM, -3.0f + 2.6f * shake + 0.5f * sway, 16.2f - 2.8f * fire - 1.6f * look, -10, 0, e);
                turned(pose, RIGHT_ARM, 0.7f * sin(b * PI * 0.25) * (1 - fire) * song);
                // the other hand on the knee; it waves the smoke away
                hand(pose, LEFT_ARM, 5.6f, 10.4f, -7.4f, 0, e);
                raise(pose, LEFT_ARM, 2.4f + 1.8f * shake, 1.8f - shake, -9, Math.min(1, 1.2f * fire));
                raise(pose, RIGHT_ARM, -7 - 1.2f * bounce, -8.5f, -6, cheer);
                raise(pose, LEFT_ARM, 7.5f + 1.2f * bounce, -9.5f, -4, cheer);
            }
            case 2 -> {
                // clapping along – on the beat, the hands wide between
                float open = 1 - clapping(b);
                pose[HEAD] += -0.06f * song;
                pose[HEAD + 1] = 0.22f * late;
                float x = 1.9f + 4.6f * open;
                hand(pose, RIGHT_ARM, -x, 3.4f + 0.8f * open, -8.4f, 0, e);
                hand(pose, LEFT_ARM, x, 3.4f + 0.8f * open, -8.4f, 0, e);
                raise(pose, RIGHT_ARM, -7 - 1.6f * bounce, -9.5f, -4, cheer);
                raise(pose, LEFT_ARM, 7 + 1.6f * bounce, -9.5f, -4, cheer);
            }
            case 3 -> {
                // the tambourine: into the palm on every second beat, shaken in between – and a long roll before the cheer
                float struck = (float) Math.pow(Math.max(0, cos(b * PI)), 5) * song, roll = bump(b, 13.6f, 15.2f, 16.1f), shake = sin(b * TAU * 2) * (song * 0.55f * (1 - struck) + roll);
                pose[HEAD] += -0.05f * song;
                pose[HEAD + 1] = -0.16f * late;
                hand(pose, RIGHT_ARM, -4.6f + 2.6f * struck + 0.7f * shake, 1.4f + 2.2f * struck - 2.5f * roll, -9 + 0.3f * shake, 0, e);
                hand(pose, LEFT_ARM, 1.8f + 2.2f * (1 - struck), 5.6f, -8, 0, e);
                raise(pose, RIGHT_ARM, -7, -10, -3, cheer);
                turned(pose, RIGHT_ARM, 0.34f * shake + 0.4f * sin(b * TAU * 2) * cheer);
                raise(pose, LEFT_ARM, 7.5f + 1.4f * bounce, -9.5f, -4, cheer);
            }
            default -> {
            }
        }
    }

    /** 1 where the hands meet, on every beat of the song. */
    private static float clapping(float b) {
        if (b < CAMP_CLAP_FROM - 0.5f || b > CAMP_CLAP_TO + 0.5f) return 0;
        return (float) Math.pow(Math.abs(cos(b * PI)), 2.4);
    }

    // ───────────── what moves the figure ─────────────

    private static final float PI = (float) Math.PI;
    private static final ThreadLocal<float[]> JOINTS = ThreadLocal.withInitial(() -> new float[EmoteRig.SIZE]), MATRIX = ThreadLocal.withInitial(() -> new float[9]),
            POINT = ThreadLocal.withInitial(() -> new float[3]), OTHER = ThreadLocal.withInitial(() -> new float[3]);

    private static float frac(float v) {
        return v - (float) Math.floor(v);
    }

    /** 1 on every beat, 0 between two of them. */
    static float down(float b) {
        return (float) Math.pow(Math.abs(cos(b * Math.PI)), 2.2);
    }

    /** Legs that let the hips sink by `down` pixels: they go forward (this model has no knees), `apart` to the sides – at ten the figure sits on the ground. */
    private static void legs(float[] pose, float down, float apart) {
        if (down <= 0) return;
        float a = (0.165f + (float) Math.acos((12 - Math.min(12, down)) / 12.166f)) * smooth(down / 2.5f);
        pose[RIGHT_LEG] = pose[LEFT_LEG] = -a;
        pose[RIGHT_LEG + 1] = apart * smooth(down / 4);
        pose[LEFT_LEG + 1] = -apart * smooth(down / 4);
    }

    /** The knees give by `low`, and the figure stands on what is lowest of it – or `air` pixels over the ground. */
    private static void ends(float[] pose, float low, float air) {
        squat(pose, low);
        ground(pose, air);
    }

    /** The figure touches the ground with whatever is lowest of it, or is `air` pixels over it. */
    private static void ground(float[] pose, float air) {
        float[] rig = JOINTS.get();
        EmoteRig.stand(rig);
        pose[HOP] = 0;
        EmoteRig.apply(pose, rig);
        pose[HOP] = EmoteRig.lowest(rig) - EmoteRig.GROUND + air;
    }

    /** A place in the player's own frame as the leaning body has it: the hop, the sway, the bend and the turn of the shoulders taken off. */
    private static void inBody(float[] pose, float x, float y, float z, float[] out) {
        x -= pose[SWAY] + pose[GLIDE_X];
        y += pose[HOP] - 12;
        z -= pose[GLIDE_Z];
        float cz = cos(pose[LEAN]), sz = sin(pose[LEAN]), cx = cos(pose[BEND]), sx = sin(pose[BEND]), cy = cos(pose[BODY + 1]), sy = sin(pose[BODY + 1]);
        float x1 = cz * x + sz * y, y1 = -sz * x + cz * y;
        float y2 = cx * y1 + sx * z, z2 = -sx * y1 + cx * z;
        out[0] = cy * x1 - sy * z2;
        out[1] = y2 + 12;
        out[2] = sy * x1 + cy * z2;
    }

    /** … and back: a place on the body (what is worn there goes with it) in the player's own frame, for the pose of this moment. */
    static void onBody(float[] pose, float x, float y, float z, float[] out) {
        float cz = cos(pose[LEAN]), sz = sin(pose[LEAN]), cx = cos(pose[BEND]), sx = sin(pose[BEND]), cy = cos(pose[BODY + 1]), sy = sin(pose[BODY + 1]);
        float x1 = cy * x + sy * z, z1 = -sy * x + cy * z, y1 = y - 12;
        float y2 = cx * y1 - sx * z1, z2 = sx * y1 + cx * z1;
        out[0] = cz * x1 - sz * y2 + pose[SWAY] + pose[GLIDE_X];
        out[1] = 12 + sz * x1 + cz * y2 - pose[HOP];
        out[2] = z2 + pose[GLIDE_Z];
    }

    /** A place in an arm's frame (what is held in that hand: a stick's tip, the marshmallow) in the player's own frame. arm: Emotes.RIGHT_ARM or LEFT_ARM. */
    static void onArm(float[] pose, int arm, float x, float y, float z, float[] out) {
        double a = pose[arm], b = pose[arm + 1], c = pose[arm + 2];
        double y1 = y * Math.cos(a) - z * Math.sin(a), z1 = y * Math.sin(a) + z * Math.cos(a);
        double x2 = x * Math.cos(b) + z1 * Math.sin(b), z2 = -x * Math.sin(b) + z1 * Math.cos(b);
        onBody(pose, (float) (x2 * Math.cos(c) - y1 * Math.sin(c)) + (arm == RIGHT_ARM ? -5 : 5), (float) (x2 * Math.sin(c) + y1 * Math.cos(c)) + 2, (float) z2, out);
    }

    /** An arm points its end at a place of the body's frame; `lift`: what is held in it is lifted off the arm's line by this angle – that is what points there. e: how much of it. */
    private static void hand(float[] pose, int arm, float x, float y, float z, float lift, float e) {
        float s = arm == RIGHT_ARM ? -1 : 1;
        // (from where a hanging hand is)
        x = 5.7f * s + (x - 5.7f * s) * e;
        y = 12 + (y - 12) * e;
        z = -0.1f + (z + 0.1f) * e;
        float[] m = MATRIX.get();
        aim(m, x - 5 * s, y - 2, z);
        if (lift != 0) {
            // (the arm drops away under what its hand points with: M · Rx)
            float c = cos(lift * e), q = sin(lift * e);
            for (int k = 0; k < 9; k += 3) {
                float u = m[k + 1], v = m[k + 2];
                m[k + 1] = c * u + q * v;
                m[k + 2] = -q * u + c * v;
            }
        }
        store(m, pose, arm);
    }

    /** The same for a place in the player's own frame: something that stands on the ground, whatever the body does. */
    private static void reach(float[] pose, int arm, float x, float y, float z, float lift, float e) {
        float[] p = POINT.get();
        inBody(pose, x, y, z, p);
        hand(pose, arm, p[0], p[1], p[2], lift, e);
    }

    /** … and for the tip of the stick in that hand. */
    private static void stick(float[] pose, int arm, float x, float y, float z, float e) {
        reach(pose, arm, x, y, z, STICK_LIFT, e);
    }

    /** From wherever the arm points now, over to a place of the body's frame (`much` 0 … 1). */
    private static void raise(float[] pose, int arm, float x, float y, float z, float much) {
        if (much == 0) return;
        float s = arm == RIGHT_ARM ? -5 : 5;
        double a = pose[arm], b = pose[arm + 1], c = pose[arm + 2];
        // (the way it points now: Rz · Ry · Rx · down)
        double z1 = Math.sin(a), x2 = Math.sin(b) * z1;
        float nx = (float) (Math.cos(c) * x2 - Math.sin(c) * Math.cos(a)) * 10, ny = (float) (Math.sin(c) * x2 + Math.cos(c) * Math.cos(a)) * 10, nz = (float) (Math.cos(b) * z1) * 10;
        float[] m = MATRIX.get();
        // (round in front of the player, never through the shoulder)
        float way = 10 * Math.max(0, much * (1 - much));
        aim(m, nx + (x - s - nx) * much, ny + (y - 2 - ny) * much, nz + (z - nz) * much - way);
        store(m, pose, arm);
    }

    /** The hand turned round the arm's own line. */
    private static void turned(float[] pose, int arm, float angle) {
        if (angle == 0) return;
        float[] m = MATRIX.get();
        double cx = Math.cos(pose[arm]), sx = Math.sin(pose[arm]), cy = Math.cos(pose[arm + 1]), sy = Math.sin(pose[arm + 1]), cz = Math.cos(pose[arm + 2]), sz = Math.sin(pose[arm + 2]);
        double r00 = cz * cy, r02 = cz * sy * cx + sz * sx, r10 = sz * cy, r12 = sz * sy * cx - cz * sx, r20 = -sy, r22 = cy * cx, c = Math.cos(angle), s = Math.sin(angle);
        m[0] = (float) (c * r00 - s * r02);
        m[1] = (float) (cz * sy * sx - sz * cx);
        m[2] = (float) (s * r00 + c * r02);
        m[3] = (float) (c * r10 - s * r12);
        m[4] = (float) (sz * sy * sx + cz * cx);
        m[5] = (float) (s * r10 + c * r12);
        m[6] = (float) (c * r20 - s * r22);
        m[7] = (float) (cy * sx);
        m[8] = (float) (s * r20 + c * r22);
        store(m, pose, arm);
    }

    /**
     * The turn of an arm that points along (x, y, z) from its shoulder: raised straight ahead first, then the shortest way from there – so a hand
     * that goes up, down or across keeps its palm as an arm does, and nothing whirls round when it is overhead. (Row by row.)
     */
    static void aim(float[] m, float x, float y, float z) {
        double n = Math.max(1e-6, Math.sqrt(x * x + y * y + z * z));
        double dx = x / n, dy = y / n, dz = z / n, k = 1 / Math.max(1e-4, 1 - dz);
        // Q turns (0, 0, -1) into the direction, round (dy, -dx, 0); Q · Rx(-90°): the arm's own down is ahead
        m[0] = (float) (1 - k * dx * dx);
        m[1] = (float) dx;
        m[2] = (float) (-k * dx * dy);
        m[3] = (float) (-k * dx * dy);
        m[4] = (float) dy;
        m[5] = (float) (1 - k * dy * dy);
        m[6] = (float) dx;
        m[7] = (float) dz;
        m[8] = (float) dy;
    }

    /** Rx(angle) · M: the whole arm goes up or down with the head. */
    private static void about(float[] m, float angle) {
        float c = cos(angle), s = sin(angle);
        for (int k = 0; k < 3; k++) {
            float y = m[3 + k], z = m[6 + k];
            m[3 + k] = c * y - s * z;
            m[6 + k] = s * y + c * z;
        }
    }

    private static void out(float[] m, float x, float y, float z, float[] to) {
        to[0] = m[0] * x + m[1] * y + m[2] * z;
        to[1] = m[3] * x + m[4] * y + m[5] * z;
        to[2] = m[6] * x + m[7] * y + m[8] * z;
    }

    private static void into(float[] m, float x, float y, float z, float[] to) {
        to[0] = m[0] * x + m[3] * y + m[6] * z;
        to[1] = m[1] * x + m[4] * y + m[7] * z;
        to[2] = m[2] * x + m[5] * y + m[8] * z;
    }

    /** The angles of a turn, in the z-y-x order of the game's model parts. */
    private static void store(float[] m, float[] pose, int arm) {
        if (Math.abs(m[6]) > 0.99999f) {
            pose[arm] = 0;
            pose[arm + 1] = m[6] > 0 ? -PI / 2 : PI / 2;
            pose[arm + 2] = (float) Math.atan2(-m[1], m[4]);
        } else {
            pose[arm] = (float) Math.atan2(m[7], m[8]);
            pose[arm + 1] = (float) -Math.asin(m[6]);
            pose[arm + 2] = (float) Math.atan2(m[3], m[0]);
        }
    }

    /** e of an arm's angles, the rest a hanging arm. */
    private static void ease(float[] pose, int arm, float e) {
        pose[arm] *= e;
        pose[arm + 1] *= e;
        pose[arm + 2] = pose[arm + 2] * e + (arm == RIGHT_ARM ? 0.07f : -0.07f) * (1 - e);
    }

    private static float[] way(float x, float y, float z) {
        float n = (float) Math.sqrt(x * x + y * y + z * z);
        return new float[] {x / n, y / n, z / n};
    }
}
