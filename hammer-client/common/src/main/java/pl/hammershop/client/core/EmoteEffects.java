package pl.hammershop.client.core;

import java.util.Random;

/**
 * What some emotes add besides the pose: a prop in the hands (a guitar, boxing gloves – items of cosmetics.json with
 * the slot "prop", drawn on the arms or the body by the game version: {@link #prop}) and particles around the player
 * ({@link #tick}): notes from the guitar and over a dance, confetti over a cheer, tears, sparks of a robot, a flash
 * where the hands meet or a punch lands – each on the very moment of the pose it belongs to (the beats and hits are
 * {@link Emotes}' own numbers). Everything follows from the emote's id and how far into it the player is, so
 * every Hammer Client – on any Minecraft version – shows the same, and nothing more goes over the network.
 */
public final class EmoteEffects {
    /** Seconds in a game tick. */
    static final float TICK = 0.05f;
    private static final int[] CONFETTI = {0xFF3B5C, 0xFFC93B, 0x3BE07A, 0x3BB8FF, 0xB45CFF, 0xFF7AD9, 0xFFFFFF};
    private static final int[] DISCO = {0xFF3BD0, 0x3BF0FF, 0xFFE93B, 0x7CFF3B};

    private static final int[] EMBERS = {0xFFE08A, 0xFFA52E, 0xFF6A14, 0xFFD15A, 0xE2400A};
    private static final int[] ICE = {0xE8FBFF, 0x8FD8FF, 0xFFB3D4, 0xB8F0FF};
    private static final int[] WATER = {0x24E0F4, 0xECFFFF, 0x3BA8FF, 0x92F8FF, 0x30C0E0};
    /** Model pixels to a block, as the game draws a player (15/16 of the model's size). */
    private static final double PIXELS = 16 / 0.9375;

    private EmoteEffects() {
    }

    /** The prop an emote holds (the id of a cosmetics.json item of the slot "prop"), or null. */
    public static String prop(String emote) {
        if (emote == null) return null;
        return switch (emote) {
            case "guitar" -> "guitar";
            case "boxing" -> "gloves";
            case "s1forging" -> "s1anvil";
            default -> null;
        };
    }

    /**
     * What is drawn for an emote besides the player's own things: its prop – or the ice skates of „Jazda na lodzie”, under
     * whoever wears no shoes of their own; null for nothing.
     */
    public static Cosmetics.Item propItem(String emote, Cosmetics.Look look) {
        if ("s2skate".equals(emote)) return look != null && look.worn(Cosmetics.SHOES) != null ? null : Cosmetics.item(Cosmetics.SHOES, "s2skates");
        return Cosmetics.item(prop(emote));
    }

    /** The prop is in the hands now: not in the first moment (the arms are still on their way) nor the last one. */
    public static boolean holding(String emote, float t) {
        return (prop(emote) != null || "s2skate".equals(emote)) && t >= 0.12f && t <= Emotes.length(emote) / 1000f - 0.12f;
    }

    /**
     * One game tick of an emote's particles. t: seconds into the emote; x, y, z: the player's feet; yaw: which way the
     * body faces (degrees, the game's: 0 = towards +z). Spawns through `out` (a particle type of
     * {@link Cosmetics.TrailParticle}, or one of: note – vx is its colour 0–1 –, crit, electric_spark, falling_water,
     * enchant – flies from (x + vx, y + vy, z + vz) into (x, y, z) –, firework, white_ash, lava, splash, bubble_pop).
     */
    public static void tick(String emote, float t, double x, double y, double z, float yaw, Random rnd, Trails.Spawner out) {
        tick(emote, t, 0, x, y, z, yaw, 0, rnd, out);
    }

    /**
     * The same for an emote played by two ({@link Emotes#DUO}): `role` 0 for who invited, 1 for who accepted; `yaw`
     * then is the way the drawn body faces – towards the partner – and `apart` how far the two stand (blocks, between
     * their feet). What belongs to both (the slap of the high five, the hearts of a hug, the double five of the dance)
     * comes from the inviter's side only, half-way between them, so it is never doubled.
     */
    public static void tick(String emote, float t, int role, double x, double y, double z, float yaw, double apart, Random rnd, Trails.Spawner out) {
        if (emote == null || out == null || t < 0 || t > Emotes.length(emote) / 1000f) return;
        Frame f = new Frame(x, y, z, yaw);
        int tick = Math.round(t / TICK);
        if (Emotes.duo(emote)) {
            duo(emote, t, tick, role, f, Math.max(0.6, Math.min(4, apart)), rnd, out);
            return;
        }
        switch (emote) {
            case "guitar" -> {
                // a note off the strings on every strum (two to a beat), a new colour each time; a ring of sparks when
                // the windmill comes down on the strings; in the solo the notes come twice as fast
                boolean solo = t > 2.3f && t < 3.5f;
                if (t > 0.3f && (crossed(t, Emotes.GUITAR_BEAT * 2, 0) || (solo && crossed(t, Emotes.GUITAR_BEAT * 2, 0.5f)))) {
                    f.note(out, 0.5, -0.4 + rnd.nextDouble() * 0.7, 1.05 + rnd.nextDouble() * 0.55, (tick / 2 % 24) / 24.0);
                }
                if (t > 0.3f && crossed(t, Emotes.GUITAR_BEAT, 0)) f.put(out, "dust", 0.55, -0.15, 0.9, DISCO[tick / 8 % DISCO.length], 0.9f, 0, 0, 0);
                if (at(t, 2.2f)) {
                    for (int i = 0; i < 8; i++) {
                        double a = i * Math.PI / 4;
                        f.put(out, "electric_spark", 0.55, -0.1, 0.95, 0, 1f, Math.cos(a) * 0.12, 0.05 + Math.sin(a) * 0.12, 0);
                    }
                }
            }
            case "dance" -> {
                // a note over the head on every beat, disco lights going round the dancer at knee to shoulder height
                // (never across the face), and a ring of sparkles under the spin
                if (crossed(t, Emotes.DANCE_BEAT, 0)) f.note(out, (rnd.nextDouble() - 0.5) * 0.8, (rnd.nextDouble() - 0.5) * 0.9, 2.2 + rnd.nextDouble() * 0.2, rnd.nextInt(24) / 24.0);
                if (tick % 2 == 0) {
                    double a = t * Emotes.DANCE_BEAT * Math.PI + (tick % 4 == 0 ? Math.PI : 0);
                    f.put(out, "dust", Math.cos(a) * 0.9, Math.sin(a) * 0.9, 0.35 + 0.9 * (0.5 + 0.5 * Math.sin(t * 3.1)), DISCO[tick / 2 % DISCO.length], 1.1f + 0.3f * (tick / 2 % 3), 0, 0, 0);
                }
                float beat = t * Emotes.DANCE_BEAT;
                if (beat > 8.2f && beat < 10.5f) {
                    double a = t * 14;
                    f.put(out, "end_rod", Math.cos(a) * 0.6, Math.sin(a) * 0.6, 0.15, 0, 1f, 0, 0.03, 0);
                }
            }
            case "cheer" -> {
                // a burst of sparks at the top of each jump, and confetti raining down round the player – over the
                // head and to the sides, not in front of the face
                for (float top : Emotes.CHEER_TOPS) {
                    if (!at(t, top - 0.1f)) continue;
                    for (int i = 0; i < 10; i++) {
                        double a = i * Math.PI / 5;
                        f.put(out, "firework", 0, 0, 2.5, 0xFFFFFF, 1f, Math.cos(a) * 0.09, 0.13 + rnd.nextDouble() * 0.07, Math.sin(a) * 0.09);
                    }
                }
                if (t > 0.35f && t < 2.2f) {
                    for (int i = 0; i < 3; i++) {
                        double a = rnd.nextDouble() * Math.PI * 2;
                        double r = 0.45 + rnd.nextDouble() * 0.65;
                        f.put(out, "dust", Math.cos(a) * r, Math.sin(a) * r, 2.15 + rnd.nextDouble() * 0.8,
                                CONFETTI[rnd.nextInt(CONFETTI.length)], 0.7f + rnd.nextFloat() * 0.7f, 0, 0, 0);
                    }
                }
            }
            case "cry" -> {
                // tears from under the fists with every sob (three quick ones, then a breath), one eye after the other
                float sob = t < 0.3f ? 1 : ((t - 0.3f) / 0.85f) % 1f;
                if (sob < 0.6f && tick % 2 == 0) f.put(out, "falling_water", 0.3, tick % 4 == 0 ? 0.13 : -0.13, 1.42, 0, 1f, 0, 0, 0);
            }
            case "clap" -> {
                // a flash where the hands meet, on every clap
                float c = t - Emotes.CLAP_FIRST;
                if (c >= 0 && c * Emotes.CLAP_RATE < Emotes.CLAP_COUNT - 0.5f && (c < TICK || crossed(c, Emotes.CLAP_RATE, 0.0f))) {
                    for (int i = 0; i < 4; i++) f.put(out, "crit", 0.62, 0, 1.18, 0, 1f, (rnd.nextDouble() - 0.5) * 0.3, rnd.nextDouble() * 0.2, (rnd.nextDouble() - 0.5) * 0.3);
                }
            }
            case "robot" -> {
                // sparks at the joints and a cyan flicker by the shoulders as the robot stops in each new pose
                if (crossed(t, Emotes.ROBOT_RATE, 0.3f)) {
                    for (int i = 0; i < 5; i++) f.put(out, "electric_spark", (rnd.nextDouble() - 0.5) * 0.5, (i % 2 == 0 ? 0.42 : -0.42) + (rnd.nextDouble() - 0.5) * 0.2, 1.25 + rnd.nextDouble() * 0.3, 0, 1f,
                            (rnd.nextDouble() - 0.5) * 0.1, rnd.nextDouble() * 0.06, (rnd.nextDouble() - 0.5) * 0.1);
                    for (int i = 0; i < 4; i++) f.put(out, "dust", (rnd.nextDouble() - 0.5) * 0.6, (i % 2 == 0 ? 0.5 : -0.5), 1.1 + rnd.nextDouble() * 0.5, i % 2 == 0 ? 0x7FE8FF : 0xE8FFFF, 0.8f, 0, 0, 0);
                }
            }
            case "boxing" -> {
                // a hit where each punch lands: the jabs and the hook from the left fist, the cross from the right
                // one, the uppercut higher up
                for (int i = 0; i < Emotes.PUNCH_AT.length; i++) {
                    if (at(t, Emotes.PUNCH_AT[i])) f.hit(out, rnd, 0.85, Emotes.PUNCH_RIGHT[i] ? 0.2 : -0.2, i == Emotes.PUNCH_AT.length - 1 ? 1.75 : 1.35);
                }
            }
            case "kick" -> {
                // a hit where the foot is out furthest – the second one, out of the spin, with a ring of dust at the feet
                if (at(t, Emotes.KICK_HITS[0])) f.hit(out, rnd, 0.8, 0.15, 1.0);
                if (at(t, Emotes.KICK_HITS[1])) {
                    f.hit(out, rnd, 0.8, 0.2, 1.1);
                    for (int i = 0; i < 6; i++) {
                        double a = i * Math.PI / 3;
                        f.put(out, "poof", Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0.1, 0, 1f, Math.cos(a) * 0.04, 0.01, Math.sin(a) * 0.04);
                    }
                }
            }
            case "think" -> {
                // letters of thought drifting into the head from above and behind – and at "aha!" a little star-burst
                // over it
                if (tick % 3 == 0 && t < Emotes.THINK_IDEA) {
                    f.put(out, "enchant", -0.05, 0, 2.05, 0, 1f, (rnd.nextDouble() - 0.5) * 1.4, 0.5 + rnd.nextDouble() * 0.6, (rnd.nextDouble() - 0.5) * 1.4);
                }
                if (at(t, Emotes.THINK_IDEA + 0.08f)) {
                    for (int i = 0; i < 8; i++) {
                        double a = i * Math.PI / 4;
                        f.put(out, "dust", Math.cos(a) * 0.28, Math.sin(a) * 0.28, 2.6, i % 2 == 0 ? 0xFFE45C : 0xFFFFFF, 1.2f, 0, 0, 0);
                    }
                    f.put(out, "firework", 0, 0, 2.6, 0xFFE45C, 1f, 0, 0.02, 0);
                }
            }
            case "s1forging" -> {
                // glowing steel on the anvil: embers float up from it all the time; every blow throws a fan of sparks and
                // drops of fire off the blade, the last one a ring of them, and it rings like an anvil
                double at = 0.68, up = 0.55;
                if (t > 0.3f && t < 4.1f && tick % 3 == 0) f.put(out, "small_flame", at + (rnd.nextDouble() - 0.5) * 0.12, (rnd.nextDouble() - 0.6) * 0.4, up, 0, 1f, 0, 0.012, 0);
                if (t > 0.3f && t < 4.1f && tick % 2 == 0) f.put(out, "dust", at + (rnd.nextDouble() - 0.5) * 0.3, (rnd.nextDouble() - 0.6) * 0.5, up + 0.05 + rnd.nextDouble() * 0.45, EMBERS[rnd.nextInt(EMBERS.length)], 0.5f + rnd.nextFloat() * 0.4f, 0, 0.02, 0);
                for (int i = 0; i < Emotes.FORGE_HITS.length; i++) {
                    if (!at(t, Emotes.FORGE_HITS[i])) continue;
                    boolean big = i == Emotes.FORGE_HITS.length - 1;
                    for (int k = 0; k < (big ? 14 : 8); k++) {
                        double a = rnd.nextDouble() * Math.PI * 2, v = (big ? 0.34 : 0.24) * (0.5 + rnd.nextDouble() * 0.7);
                        f.put(out, "crit", at, 0.05, up, 0xFFD27A, 1f, Math.cos(a) * v, 0.12 + rnd.nextDouble() * (big ? 0.34 : 0.22), Math.sin(a) * v);
                    }
                    for (int k = 0; k < (big ? 7 : 3); k++) f.put(out, "lava", at, 0.05, up, 0, 1f, 0, 0, 0);
                    for (int k = 0; k < (big ? 6 : 3); k++) {
                        double a = rnd.nextDouble() * Math.PI * 2;
                        f.put(out, "flame", at, 0.05, up + 0.04, 0, 1f, Math.cos(a) * 0.05, 0.03 + rnd.nextDouble() * 0.05, Math.sin(a) * 0.05);
                    }
                    if (big) {
                        for (int k = 0; k < 12; k++) {
                            double a = k * Math.PI / 6;
                            f.put(out, "small_flame", at + Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0.08, 0, 1f, 0, 0.01, 0);
                            f.put(out, "dust", at + Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.08, EMBERS[k % EMBERS.length], 1.1f, 0, 0, 0);
                        }
                    }
                    if (FxHub.sounds != null) FxHub.sounds.play(FxHub.Sounds.ANVIL, x, y + 0.6, z, big ? 0.22f : 0.13f, big ? 0.95f : 1.35f + i * 0.08f);
                }
            }
            case "s2skate" -> {
                // the ice under the blades: a cold line drawn on the ground that stays a moment, chips off the edge in every
                // push; flakes turning with the jump, and a crown of ice where it lands
                float round = Emotes.skateRound(t);
                double ahead = -Emotes.skateZ(round) / PIXELS, right = -Emotes.skateX(round) / PIXELS;
                boolean air = t > Emotes.SKATE_JUMP && t < Emotes.SKATE_LAND;
                if (!air && t > Emotes.SKATE_FROM - 0.1f && t < 4.7f) {
                    float before = Emotes.skateRound(t - TICK * 0.5f);
                    for (int k = 0; k < 2; k++) {
                        double fa = k == 0 ? ahead : -Emotes.skateZ(before) / PIXELS, fr = k == 0 ? right : -Emotes.skateX(before) / PIXELS;
                        f.put(out, "dust", fa, fr, 0.04, k == 0 ? 0xE8FBFF : 0x8FD8FF, 0.75f, 0, 0, 0);
                    }
                    if (tick % 2 == 0) f.put(out, "snowflake", ahead + (rnd.nextDouble() - 0.5) * 0.3, right + (rnd.nextDouble() - 0.5) * 0.3, 0.1, 0, 1f, (rnd.nextDouble() - 0.5) * 0.06, 0.02 + rnd.nextDouble() * 0.04, (rnd.nextDouble() - 0.5) * 0.06);
                }
                if (air) {
                    double a = t * 15;
                    for (int k = 0; k < 2; k++, a += Math.PI) f.put(out, k == 0 ? "end_rod" : "snowflake", Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0.5 + (t - Emotes.SKATE_JUMP) * 1.3, 0, 1f, 0, 0.01, 0);
                }
                if (at(t, Emotes.SKATE_LAND)) {
                    for (int k = 0; k < 14; k++) {
                        double a = k * Math.PI / 7;
                        f.put(out, "snowflake", Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0.08, 0, 1f, Math.cos(a) * 0.12, 0.05 + rnd.nextDouble() * 0.05, Math.sin(a) * 0.12);
                        f.put(out, "dust", Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0.05, ICE[k % ICE.length], 1.1f, 0, 0, 0);
                    }
                }
                // a heart of ice over the last pose
                if (at(t, 4.4f)) f.put(out, "heart", 0, 0, 2.05, 0, 1f, 0, 0, 0);
            }
            case "s3swim" -> {
                // splashes where it dives in and leaps out, water off the hands of every stroke, bubbles rising all round
                // and the feet beating foam behind
                boolean lying = t > Emotes.SWIM_FROM - 0.1f && t < Emotes.SWIM_LEAP;
                if (at(t, Emotes.SWIM_FROM - 0.12f) || at(t, Emotes.SWIM_LEAP + 0.08f)) {
                    boolean last = t > Emotes.SWIM_TO;
                    for (int k = 0; k < (last ? 22 : 14); k++) {
                        double a = k * Math.PI * 2 / (last ? 22 : 14), r = last ? 0.35 : 0.5;
                        f.put(out, "splash", Math.cos(a) * r, Math.sin(a) * r, 0.75, 0, 1f, Math.cos(a) * 0.2, 0.2, Math.sin(a) * 0.2);
                        f.put(out, "dust", Math.cos(a) * r * 1.3, Math.sin(a) * r * 1.3, 0.7 + rnd.nextDouble() * 0.3, WATER[k % WATER.length], 1.2f, 0, 0, 0);
                    }
                }
                if (lying) {
                    if (tick % 2 == 0) f.put(out, "bubble_pop", (rnd.nextDouble() - 0.4) * 1.7, (rnd.nextDouble() - 0.5) * 1.2, 0.35 + rnd.nextDouble() * 1.0, 0, 1f, 0, 0.03, 0);
                    f.put(out, "dust", (rnd.nextDouble() - 0.45) * 1.8, (rnd.nextDouble() - 0.5) * 1.3, 0.3 + rnd.nextDouble() * 0.9, WATER[rnd.nextInt(WATER.length)], 0.5f + rnd.nextFloat() * 0.5f, 0, 0.02, 0);
                    // the feet
                    if (t < Emotes.SWIM_TO) f.put(out, "splash", -0.85, (rnd.nextDouble() - 0.5) * 0.35, 0.85, 0, 1f, 0, 0.1, 0);
                    // a hand goes in ahead: the right one, half a stroke later the left one
                    for (int k = 0; k < 2; k++) {
                        if (t < Emotes.SWIM_FROM || t > Emotes.SWIM_TO || !crossed(t - Emotes.SWIM_FROM, Emotes.SWIM_RATE, k == 0 ? 0.94f : 0.44f)) continue;
                        for (int i = 0; i < 6; i++) f.put(out, "splash", 0.95, k == 0 ? 0.32 : -0.32, 0.9, 0, 1f, (rnd.nextDouble() - 0.5) * 0.2, 0.15, (rnd.nextDouble() - 0.5) * 0.2);
                    }
                }
            }
            case "chicken" -> {
                // feathers off the flapping elbows, more of them in the tail shake, and a burst at the crow
                boolean flap = Math.sin(t * 2 * Math.PI * Emotes.CHICKEN_FLAP) > 0.5 && t < Emotes.CHICKEN_SHAKE;
                boolean shake = t >= Emotes.CHICKEN_SHAKE + 0.1f && t < 3.0f;
                if (tick % 3 == 0 && flap) f.put(out, "white_ash", 0, rnd.nextBoolean() ? 0.5 : -0.5, 1.25, 0, 1f, 0, -0.02, 0);
                if (tick % 2 == 0 && shake) f.put(out, "white_ash", -0.45, (rnd.nextDouble() - 0.5) * 0.5, 0.75 + rnd.nextDouble() * 0.2, 0, 1f, 0, -0.02, 0);
                if (at(t, Emotes.CHICKEN_CROW)) {
                    for (int i = 0; i < 8; i++) f.put(out, "white_ash", (rnd.nextDouble() - 0.5) * 0.5, i % 2 == 0 ? 0.7 : -0.7, 1.3 + rnd.nextDouble() * 0.5, 0, 1f, 0, -0.02, 0);
                }
            }
            case "facepalm" -> {
                // the smack: a little flash at the forehead, gone at once
                if (at(t, 0.5f)) {
                    for (int i = 0; i < 3; i++) f.put(out, "crit", 0.3, -0.1, 1.82, 0, 1f, (rnd.nextDouble() - 0.5) * 0.25, 0.1 + rnd.nextDouble() * 0.1, (rnd.nextDouble() - 0.5) * 0.25);
                }
            }
            case "dab" -> {
                // the hit: sparkles shooting out along the raised arm
                if (at(t, 0.44f)) {
                    for (int i = 0; i < 5; i++) f.put(out, "dust", 0.05, 0.55 + i * 0.16, 1.75 + i * 0.13, i % 2 == 0 ? 0xFFFFFF : 0xFFD54A, 1.3f - i * 0.12f, 0, 0, 0);
                }
            }
            case "tpose" -> {
                // a slow ring of pale specks under the figure that floats and turns
                if (t > 0.5f && t < 2.6f && tick % 2 == 0) {
                    double a = t * 5;
                    f.put(out, "dust", Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0.06, tick % 4 == 0 ? 0xE8FFFF : 0x9FE8FF, 0.8f, 0, 0, 0);
                }
            }
            case "zombie" -> {
                // a few dark specks drifting off the zombie
                if (tick % 5 == 0 && t > 0.4f) f.put(out, "dust", (rnd.nextDouble() - 0.5) * 0.7, (rnd.nextDouble() - 0.5) * 0.7, 0.3 + rnd.nextDouble() * 1.2, tick % 10 == 0 ? 0x4F7A3A : 0x39552C, 0.9f, 0, 0, 0);
            }
            case "point" -> {
                // "there!": three sparks shooting off the fingertip
                if (at(t, 0.5f)) {
                    for (int i = 0; i < 3; i++) f.put(out, "crit", 0.95 + i * 0.12, 0.3, 1.38, 0, 1f, 0, 0.02, 0);
                }
            }
            default -> {
            }
        }
    }

    private static void duo(String emote, float t, int tick, int role, Frame f, double apart, Random rnd, Trails.Spawner out) {
        // the middle between the two (the hands of the inviter's right side and the partner's left meet there)
        double mid = apart / 2;
        boolean first = role == 0;
        switch (emote) {
            case "highfive" -> {
                // the clap of the palms high up between them: a burst of sparks and a white flash
                if (first && at(t, Emotes.HIGHFIVE_HIT)) {
                    for (int i = 0; i < 8; i++) {
                        double a = i * Math.PI / 4;
                        f.put(out, "crit", mid, 0.3, 1.95, 0, 1f, Math.cos(a) * 0.22, 0.05 + Math.sin(a) * 0.18, (rnd.nextDouble() - 0.5) * 0.2);
                    }
                    f.put(out, "firework", mid, 0.3, 1.95, 0xFFFFFF, 1f, 0, 0.03, 0);
                    for (int i = 0; i < 4; i++) f.put(out, "electric_spark", mid, 0.3, 1.95, 0, 1f, (rnd.nextDouble() - 0.5) * 0.3, rnd.nextDouble() * 0.15, (rnd.nextDouble() - 0.5) * 0.3);
                }
            }
            case "hug" -> {
                // hearts rising over the two heads with each squeeze, a soft pink glow round them while they hold
                for (float s : Emotes.HUG_SQUEEZE) {
                    if (first && at(t, s)) {
                        for (int i = 0; i < 3; i++) f.put(out, "heart", mid + (rnd.nextDouble() - 0.5) * 0.4, (rnd.nextDouble() - 0.5) * 0.8, 2.1 + rnd.nextDouble() * 0.3, 0, 1f, 0, 0, 0);
                    }
                }
                if (first && t > 1.4f && t < 2.95f && tick % 3 == 0) {
                    double a = t * 4;
                    f.put(out, "dust", mid + Math.cos(a) * 0.75, Math.sin(a) * 0.75, 0.9 + 0.4 * Math.sin(t * 2.3), tick % 6 == 0 ? 0xFF8FB8 : 0xFFD1E1, 0.9f, 0, 0, 0);
                }
            }
            case "duodance" -> {
                // a note over each dancer's head on every other beat; the double five – a burst high between them;
                // a ring of sparkles under each spinning dancer
                if (crossed(t, Emotes.DUO_BEAT / 2, role * 0.5f)) f.note(out, (rnd.nextDouble() - 0.5) * 0.5, (rnd.nextDouble() - 0.5) * 0.6, 2.2 + rnd.nextDouble() * 0.2, rnd.nextInt(24) / 24.0);
                if (first && at(t, Emotes.DUO_FIVE)) {
                    for (int i = 0; i < 10; i++) {
                        double a = i * Math.PI / 5;
                        f.put(out, "firework", mid, 0, 2.2, CONFETTI[i % CONFETTI.length], 1f, Math.cos(a) * 0.1, 0.08 + Math.sin(a) * 0.08, (rnd.nextDouble() - 0.5) * 0.1);
                    }
                    for (int i = 0; i < 5; i++) f.put(out, "crit", mid, 0, 2.1, 0, 1f, (rnd.nextDouble() - 0.5) * 0.4, rnd.nextDouble() * 0.2, (rnd.nextDouble() - 0.5) * 0.4);
                }
                float b = t * Emotes.DUO_BEAT;
                if (b > 8.3f && b < 10f) {
                    double a = t * 14 + role * Math.PI;
                    f.put(out, "end_rod", Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0.15, 0, 1f, 0, 0.03, 0);
                }
            }
            default -> {
            }
        }
    }

    /** The moment `at` (seconds) came during the last tick. */
    static boolean at(float t, float at) {
        return t >= at && t - TICK < at;
    }

    /** The beat `rate` times a second reached phase `at` (0–1) during the last tick. */
    static boolean crossed(float t, float rate, float at) {
        if (t < TICK) return false;
        double now = t * rate - at;
        double before = (t - TICK) * rate - at;
        return Math.floor(now) != Math.floor(before) && now >= 0;
    }

    /** Places around a player: ahead, to the right, up – in blocks, from the feet. */
    private record Frame(double x, double y, double z, float yaw) {
        void put(Trails.Spawner out, String type, double ahead, double right, double up, int color, float size, double vx, double vy, double vz) {
            double r = Math.toRadians(yaw);
            double fx = -Math.sin(r);
            double fz = Math.cos(r);
            // the player's right, looking along (fx, fz)
            double rx = -fz;
            double rz = fx;
            out.spawn(type, x + fx * ahead + rx * right, y + up, z + fz * ahead + rz * right, color, size, vx, vy, vz);
        }

        void note(Trails.Spawner out, double ahead, double right, double up, double colour) {
            put(out, "note", ahead, right, up, 0, 1f, colour, 0, 0);
        }

        void hit(Trails.Spawner out, Random rnd, double ahead, double right, double up) {
            for (int i = 0; i < 5; i++) put(out, "crit", ahead, right, up, 0, 1f, (rnd.nextDouble() - 0.5) * 0.4, (rnd.nextDouble() - 0.3) * 0.3, (rnd.nextDouble() - 0.5) * 0.4);
        }
    }
}
