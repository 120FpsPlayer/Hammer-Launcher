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
    private static final int[] GOLD = {0xFFD24A, 0xFFF3B0, 0xE8A21E, 0xFFE27A};
    private static final int[] CALM = {0x6AF0E0, 0xB48CFF, 0xFFE08A};
    private static final int[] MAGIC = {0xB45CFF, 0xFFD84A, 0x6AE8FF};
    /** The breaths of the one who meditates: when he leaves the ground, twice in the air, and when he is back. */
    private static final float[] BREATHS = {0.6f, 1.9f, 3.2f, 4.45f};
    /** Particles of something solid – they stay beside a light show. */
    private static final java.util.Set<String> MATTER = java.util.Set.of("poof", "crit", "lava", "falling_water", "splash", "bubble_pop");
    /** Model pixels to a block, as the game draws a player (15/16 of the model's size). */
    private static final double PIXELS = 16 / 0.9375;

    private EmoteEffects() {
    }

    /** The prop an emote holds (the id of a cosmetics.json item of the slot "prop"), or null. */
    public static String prop(String emote) {
        return prop(emote, 0);
    }

    /** … in an emote played together: `role` is the place in the group – a band has another instrument for everybody. */
    public static String prop(String emote, int role) {
        if (emote == null) return null;
        return switch (emote) {
            case "guitar" -> "guitar";
            case "trumpet" -> "trumpet";
            case "dance" -> "discoball";
            case "breakdance" -> "blaster";
            case "cheer" -> "pompoms";
            case "floss" -> "glowsticks";
            case "drums" -> "drumkit";
            case "teamband" -> BandEmotes.BAND[Math.floorMod(role, BandEmotes.BAND.length)];
            case "teamcamp" -> BandEmotes.CAMP[Math.floorMod(role, BandEmotes.CAMP.length)];
            case "boxing" -> "gloves";
            case "s1forging" -> "s1anvil";
            case "dj" -> "djdesk";
            case "rich" -> "purse";
            case "trophy" -> "goldcup";
            case "boom" -> "shades";
            case "magic" -> "magichat";
            default -> null;
        };
    }

    /**
     * What is drawn for an emote besides the player's own things: its prop – or the ice skates of „Jazda na lodzie”, under
     * whoever wears no shoes of their own; null for nothing.
     */
    public static Cosmetics.Item propItem(String emote, Cosmetics.Look look) {
        return propItem(emote, 0, look);
    }

    public static Cosmetics.Item propItem(String emote, int role, Cosmetics.Look look) {
        if ("s2skate".equals(emote)) return look != null && look.worn(Cosmetics.SHOES) != null ? null : Cosmetics.item(Cosmetics.SHOES, "s2skates");
        return Cosmetics.item(prop(emote, role));
    }

    /**
     * The prop is there now: not in the first moment (the arms are still on their way) nor the last one – and what comes out
     * of a flash or a puff of smoke, or is put on, only from then on.
     */
    public static boolean holding(String emote, float t) {
        if (emote == null) return false;
        return switch (emote) {
            case "trophy" -> t >= Emotes.CUP_FROM && t <= Emotes.CUP_TO;
            case "boom" -> t >= Emotes.GLASSES_ON && t <= Emotes.GLASSES_OFF;
            case "magic" -> t >= Emotes.HAT_FROM && t <= Emotes.HAT_TO;
            case "rich" -> t >= 0.2f && t <= Emotes.COIN_THROW;
            default -> (prop(emote) != null || "s2skate".equals(emote)) && t >= 0.12f && t <= Emotes.length(emote) / 1000f - 0.12f;
        };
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
        tick(emote, t, role, 2, x, y, z, yaw, apart, rnd, out);
    }

    /** … and for a crew of `count` ({@link Emotes#CREW}): `yaw` looks to the middle of the group, `apart` is twice the way there. */
    public static void tick(String emote, float t, int role, int count, double x, double y, double z, float yaw, double apart, Random rnd, Trails.Spawner out) {
        if (emote == null || out == null || t < 0 || t > Emotes.length(emote) / 1000f) return;
        if (EmoteShow.seen()) {
            // the light show draws what these specks once stood for: only smoke, chips and drops are left of them
            Trails.Spawner all = out;
            out = (type, px, py, pz, color, size, vx, vy, vz) -> {
                if (MATTER.contains(type)) all.spawn(type, px, py, pz, color, size, vx, vy, vz);
            };
        }
        Frame f = new Frame(x, y, z, yaw);
        int tick = Math.round(t / TICK);
        if (Emotes.duo(emote)) {
            duo(emote, t, tick, role, f, Math.max(0.6, Math.min(4, apart)), rnd, out);
            return;
        }
        if (Emotes.crew(emote)) {
            crew(emote, t, tick, role, count, f, Math.max(0.3, Math.min(3, apart / 2)), rnd, out);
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
                // a hit where the foot is out furthest – the second one after an arc of light the foot draws all the way round; dust
                // where it leaves the ground and where it comes down
                if (at(t, 1.2f) || at(t, 2.0f)) f.burst(out, "poof", 8, 0.3, 0.06, 0.07, 0.01);
                if (t > 1.42f && t < 1.9f) {
                    for (int i = 0; i < 4; i++) {
                        float u = (t - i * TICK / 4 - 1.16f) / 0.92f;
                        double a = u * u * (3 - 2 * u) * Math.PI * 2, r = 0.82;
                        f.put(out, "dust", -Math.sin(a) * r, Math.cos(a) * r, 1.12, i % 2 == 0 ? 0xFFFFFF : 0xFFB02E, 1.0f, 0, 0, 0);
                    }
                }
                if (at(t, Emotes.KICK_HITS[0])) f.hit(out, rnd, 0.8, 0.15, 1.0);
                if (at(t, Emotes.KICK_HITS[1])) {
                    f.hit(out, rnd, 0.85, 0.05, 1.12);
                    f.star(out, "firework", 0.85, 0.05, 1.12, 6, 0.07);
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
            case "backflip" -> {
                // dust off the ground, an arc of light drawn by the feet going over, and a ring that runs out from the landing
                if (at(t, Emotes.FLIP_OFF)) f.burst(out, "poof", 10, 0.25, 0.08, 0.07, 0.01);
                if (t > Emotes.FLIP_OFF + 0.05f && t < Emotes.FLIP_LAND) {
                    for (int i = 0; i < 4; i++) {
                        float u = t - i * TICK / 4;
                        double a = Emotes.flipped(u) - 1.1, r = 0.72, hip = 0.7 + Emotes.flying(emote, u) / PIXELS;
                        for (int side = -1; side <= 1; side += 2) f.put(out, "dust", -Math.sin(a) * r, side * 0.14, hip - Math.cos(a) * r, i % 2 == 0 ? 0xFFFFFF : side < 0 ? 0x5CE8FF : 0xFFC64A, 0.9f, 0, 0, 0);
                    }
                }
                shock(f, out, t, Emotes.FLIP_LAND, 0, 0, 1.0, GOLD);
                if (at(t, Emotes.FLIP_LAND)) {
                    f.burst(out, "poof", 12, 0.3, 0.06, 0.11, 0.02);
                    f.burst(out, "crit", 10, 0.25, 0.1, 0.3, 0.3);
                }
                if (at(t, 1.95f)) for (int side = -1; side <= 1; side += 2) f.star(out, "firework", 0.05, side * 0.62, 2.0, 6, 0.06);
            }
            case "breakdance" -> {
                // a note on every beat, two streamers of colour behind the whirling feet and dust off the floor, stars round the freeze
                if (t > 0.2f && crossed(t, 2, 0)) f.note(out, (rnd.nextDouble() - 0.5) * 0.6, (tick / 10 % 2 == 0 ? 0.8 : -0.8), 1.7 + rnd.nextDouble() * 0.4, rnd.nextInt(24) / 24.0);
                if (t > Emotes.MILL_FROM && t < Emotes.MILL_TO + 0.1f) {
                    for (int i = 0; i < 2; i++) {
                        double a = -Emotes.milled(t - i * TICK / 2);
                        for (int k = 0; k < 2; k++) f.put(out, "dust", Math.cos(a + (k == 0 ? 0.55 : -0.55)) * 1.05, Math.sin(a + (k == 0 ? 0.55 : -0.55)) * 1.05, 0.85 + 0.15 * k, DISCO[(tick / 3 + k * 2) % DISCO.length], 1.1f, 0, 0, 0);
                    }
                    if (tick % 3 == 0) f.put(out, "poof", (rnd.nextDouble() - 0.5) * 0.7, (rnd.nextDouble() - 0.5) * 0.7, 0.08, 0, 1f, 0, 0.01, 0);
                }
                shock(f, out, t, Emotes.FREEZE, 0, 0, 0.8, DISCO);
                if (at(t, Emotes.FREEZE)) for (int i = 0; i < 12; i++) f.put(out, "firework", 0, Math.cos(i * Math.PI / 6) * 0.5, 0.9 + Math.sin(i * Math.PI / 6) * 0.5, 0xFFFFFF, 1f, 0, 0.02, 0);
                if (at(t, 4.4f)) f.star(out, "electric_spark", 0, 0, 1.75, 8, 0.12);
                if (at(t, Emotes.BREAK_UP)) f.burst(out, "poof", 8, 0.3, 0.06, 0.08, 0.01);
            }
            case "hero" -> {
                // up on a column of dust, down with fire behind; the fist: rings, cracks that glow in the ground, stones that hang in the air
                if (at(t, Emotes.HERO_OFF)) f.burst(out, "poof", 12, 0.25, 0.06, 0.09, 0.02);
                if (t > Emotes.HERO_OFF && t < Emotes.HERO_LAND) {
                    double high = Emotes.flying(emote, t) / PIXELS;
                    if (t < 0.72f) f.put(out, "poof", (rnd.nextDouble() - 0.5) * 0.3, (rnd.nextDouble() - 0.5) * 0.3, high * 0.7, 0, 1f, 0, 0, 0);
                    else for (int i = 0; i < 4; i++) {
                        f.put(out, i % 2 == 0 ? "flame" : "dust", (rnd.nextDouble() - 0.5) * 0.5, (rnd.nextDouble() - 0.5) * 0.8, high + 1.2 + rnd.nextDouble() * 0.9, EMBERS[rnd.nextInt(EMBERS.length)], 1.2f, 0, 0.05, 0);
                    }
                }
                // the fist comes down a little ahead and to the right
                double fa = 0.5, fr = 0.37;
                shock(f, out, t, Emotes.HERO_LAND, fa * 0.5, fr * 0.5, 1.5, EMBERS);
                if (at(t, Emotes.HERO_LAND)) {
                    f.burst(out, "poof", 18, 0.45, 0.08, 0.2, 0.02);
                    for (int i = 0; i < 16; i++) {
                        double a = rnd.nextDouble() * Math.PI * 2;
                        f.shoot(out, "crit", fa, fr, 0.1, 0, Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.3 + rnd.nextDouble() * 0.6);
                    }
                    for (int i = 0; i < 6; i++) f.put(out, "lava", fa, fr, 0.15, 0, 1f, 0, 0, 0);
                    sound(FxHub.Sounds.BOOM, x, y, z, 0.16f, 1.25f);
                }
                if (t >= Emotes.HERO_LAND && t < 2.3f && tick % 4 == 0) {
                    float cool = (t - Emotes.HERO_LAND) / 1.2f;
                    int glow = cool < 0.3f ? 0xFFE08A : cool < 0.65f ? 0xFF8A1E : 0xB8380A;
                    for (int c = 0; c < 6; c++) {
                        double a = c * Math.PI / 3 + 0.4;
                        for (int i = 1; i <= 5; i++) {
                            double r = i * 0.2, bent = a + 0.22 * Math.sin(i * 2.3 + c * 1.9);
                            f.put(out, "dust", fa + Math.cos(bent) * r, fr + Math.sin(bent) * r, 0.03, glow, 0.95f - i * 0.11f, 0, 0, 0);
                        }
                    }
                }
                if (t > Emotes.HERO_LAND + 0.1f && t < 2.75f) {
                    float u = (t - Emotes.HERO_LAND - 0.1f) / 1.55f, high = u < 0.2f ? u * 4 : u < 0.8f ? 0.8f + (u - 0.2f) * 0.5f : 1.1f - (u - 0.8f) * 5.4f;
                    for (int s = 0; s < 7; s++) {
                        double a = 0.95 + s * 0.73, r = 0.95 + 0.22 * Math.sin(s * 2.7); // (beside and behind him: nothing before the face)
                        f.put(out, "dust", Math.cos(a) * r, Math.sin(a) * r, Math.max(0.03, high * (0.55 + 0.45 * Math.abs(Math.sin(s * 1.7)))), s % 3 == 0 ? 0x8A8078 : s % 3 == 1 ? 0x6A5A4C : 0xA89888, 1.0f, 0, 0, 0);
                    }
                }
                if (at(t, 2.9f)) f.star(out, "firework", -0.4, 0, 1.3, 12, 0.11);
            }
            case "meditate" -> {
                // three lights going round, letters drawn in, a slow ring on the ground with every breath out
                if (t > 0.8f && t < 4.3f) {
                    double wide = 0.95 * Math.min(1, (t - 0.8) / 0.6) * Math.min(1, (4.3 - t) / 0.4) + 0.1;
                    for (int k = 0; k < 3; k++) {
                        double a = t * 2.6 + k * Math.PI * 2 / 3;
                        f.put(out, "dust", Math.cos(a) * wide, Math.sin(a) * wide, 1.15 + 0.35 * Math.sin(t * 1.7 + k * 2.1), CALM[k], 1.35f, 0, 0, 0);
                        if ((tick + k * 2) % 6 == 0) f.put(out, "end_rod", Math.cos(a) * wide, Math.sin(a) * wide, 1.15 + 0.35 * Math.sin(t * 1.7 + k * 2.1), 0, 1f, 0, 0.01, 0);
                    }
                    if (tick % 3 == 0) f.put(out, "enchant", 0, 0, 1.35, 0, 1f, (rnd.nextDouble() - 0.5) * 2.2, 0.4 + rnd.nextDouble() * 0.8, (rnd.nextDouble() - 0.5) * 2.2);
                }
                for (float breath : BREATHS) shock(f, out, t, breath, 0, 0, 0.9, CALM);
            }
            case "dj" -> {
                // notes off the two records on every beat, lights standing up behind that change with it; the drop: sparks, confetti and all lights at once
                float b = t * Emotes.DJ_BEAT;
                boolean drop = b >= Emotes.DJ_DROP;
                int beat = (int) b;
                if (t > 0.3f && t < 5.3f && crossed(t, Emotes.DJ_BEAT * (drop ? 2 : 1), 0)) f.note(out, 0.7, (tick / 4 % 2 == 0 ? 0.72 : -0.72) + (rnd.nextDouble() - 0.5) * 0.3, 1.1 + rnd.nextDouble() * 0.3, rnd.nextInt(24) / 24.0);
                if (t > 0.2f && t < 5.35f) {
                    for (int side = -1; side <= 1; side += 2) {
                        // (one side, then the other – both after the drop)
                        if (!drop && (beat % 2 == 0) != (side < 0)) continue;
                        double up = 0.1 + (b - beat) * 2.3;
                        for (int i = 0; i < 2; i++) f.put(out, "dust", -0.45, side * (0.95 + 0.12 * i), up + i * 0.12, DISCO[(beat + (side < 0 ? 0 : 2)) % DISCO.length], 1.3f, 0, 0, 0);
                    }
                }
                if (at(t, Emotes.DJ_DROP / Emotes.DJ_BEAT)) {
                    f.star(out, "firework", 0.2, 0, 2.5, 14, 0.12);
                    shock(f, out, t, t, 0, 0, 1.2, DISCO);
                }
                if (drop && t < 5.1f) for (int i = 0; i < 2; i++) confetti(f, out, rnd);
            }
            case "rich" -> {
                // coins: three fly off the palm at every flick, turning and glinting; the whole purse goes up – and it rains gold
                for (int i = 0; i < Emotes.COIN_FLICKS; i++) {
                    float at = Emotes.COIN_FIRST + i * Emotes.COIN_EACH, age = t - at;
                    if (age < 0 || age > 0.75f) continue;
                    if (at(t, at)) {
                        for (int k = 0; k < 3; k++) f.shoot(out, "crit", 0.66, 0, 1.4, 0, 0.3 + rnd.nextDouble() * 0.3, rnd.nextDouble() * 0.5, 0.2 + rnd.nextDouble() * 0.2);
                        sound(FxHub.Sounds.ORB, x, y + 1, z, 0.06f, 1.3f + 0.12f * i);
                    }
                    for (int k = 0; k < 3; k++) {
                        // (out to his right and ahead, never across his face)
                        double va = 0.9 + 0.5 * Math.sin(i * 3.1 + k * 2.2), vr = 0.8 + 0.5 * k + 0.25 * Math.sin(i * 1.7 + k), vu = 1.7 + 0.35 * Math.sin(i * 2.3 + k * 1.3);
                        coin(f, out, 0.66 + va * age, -0.1 + vr * age, 1.4 + vu * age - 3.6 * age * age, tick + k);
                    }
                }
                float up = t - Emotes.COIN_THROW;
                if (at(t, Emotes.COIN_THROW + 0.05f)) {
                    f.star(out, "firework", -0.3, 0, 2.35, 10, 0.12);
                    sound(FxHub.Sounds.DING, x, y + 1, z, 0.1f, 1.5f);
                }
                if (up > 0) {
                    for (int k = 0; k < 26; k++) {
                        // all together up out of the hands, then down one after another, wherever they like
                        double a = k * 2.399, r = 0.25 + 0.95 * Math.sqrt((k + 0.5) / 26), rise = 3.1 + 0.9 * Math.sin(k * 1.9), late = up - 0.02 * (k % 7);
                        double high = 2.0 + rise * late - 3.4 * late * late, out0 = Math.min(1, Math.max(0, late) / 0.75);
                        if (late < 0 || high < 0.05 || t > 3.9f) continue;
                        if (late > 0.35 && (tick + k) % 2 == 0) continue;
                        coin(f, out, Math.cos(a) * r * out0, Math.sin(a) * r * out0, high, tick + k);
                    }
                }
            }
            case "trophy" -> {
                // a flash of gold over the head and the cup is there; it glitters, confetti comes down all the while, rockets at the last leap
                if (at(t, Emotes.CUP_FROM)) {
                    f.star(out, "firework", 0.05, 0, 2.55, 14, 0.13);
                    for (int i = 0; i < 14; i++) f.put(out, "dust", 0.05, Math.cos(i * Math.PI / 7) * 0.55, 2.55 + Math.sin(i * Math.PI / 7) * 0.45, GOLD[i % GOLD.length], 1.4f, 0, 0, 0);
                    sound(FxHub.Sounds.LEVEL_UP, x, y + 1, z, 0.14f, 1.2f);
                }
                if (t > 0.7f && t < Emotes.CUP_TO) {
                    if (tick % 2 == 0) f.put(out, "dust", (rnd.nextDouble() - 0.5) * 0.5, (rnd.nextDouble() - 0.5) * 1.0, 2.5 + rnd.nextDouble() * 0.6, GOLD[rnd.nextInt(GOLD.length)], 0.6f, 0, 0, 0);
                    if (tick % 7 == 0) f.put(out, "end_rod", 0.1, (rnd.nextDouble() - 0.5) * 0.7, 2.5 + rnd.nextDouble() * 0.5, 0, 1f, 0, 0.02, 0);
                    for (int i = 0; i < 2; i++) confetti(f, out, rnd);
                }
                if (at(t, 3.12f)) {
                    for (int side = -1; side <= 1; side += 2) {
                        for (int i = 0; i < 8; i++) f.put(out, "firework", 0, side * 0.95, 2.5 + 0.2 * side, 0xFFFFFF, 1f, Math.cos(i * Math.PI / 4) * 0.09, 0.03 + Math.sin(i * Math.PI / 4) * 0.09, Math.sin(i * 2.1) * 0.06);
                    }
                    sound(FxHub.Sounds.TWINKLE, x, y + 2, z, 0.2f, 1.1f);
                }
                if (at(t, Emotes.CUP_TO)) for (int i = 0; i < 16; i++) f.put(out, "dust", (rnd.nextDouble() - 0.5) * 0.5, (rnd.nextDouble() - 0.5) * 0.9, 2.2 + rnd.nextDouble() * 0.7, GOLD[i % GOLD.length], 1f, 0, 0, 0);
            }
            case "boom" -> {
                // the spark over the shoulder, a fuse behind his back – and the fireball, two waves of it, a pillar of smoke and embers blowing past
                double back = -2.0, fuse = 0.55;
                float fly = t - Emotes.SPARK_THROWN;
                if (fly >= 0 && fly < fuse) {
                    double u = fly / fuse;
                    f.put(out, "small_flame", 0.05 + (back - 0.05) * u, 0.3 * (1 - u), 2.05 + 0.9 * 4 * u * (1 - u) * 0.6 - 1.95 * u, 0, 1f, 0, 0, 0);
                    f.put(out, "dust", 0.05 + (back - 0.05) * u, 0.3 * (1 - u), 2.05 + 0.9 * 4 * u * (1 - u) * 0.6 - 1.95 * u, 0xFFE08A, 0.7f, 0, 0, 0);
                }
                if (fly >= fuse && t < Emotes.BOOM) {
                    f.shoot(out, "crit", back, 0, 0.15, 0, (rnd.nextDouble() - 0.5) * 0.3, (rnd.nextDouble() - 0.5) * 0.3, 0.3 + rnd.nextDouble() * 0.3);
                    if (tick % 3 == 0) f.put(out, "small_flame", back, 0, 0.15, 0, 1f, 0, 0.02, 0);
                }
                float after = t - Emotes.BOOM;
                shock(f, out, t, Emotes.BOOM, back, 0, 1.5, EMBERS);
                if (at(t, Emotes.BOOM)) {
                    for (int i = 0; i < 24; i++) {
                        double a = rnd.nextDouble() * Math.PI * 2, v = 0.06 + rnd.nextDouble() * 0.12;
                        f.shoot(out, "flame", back + Math.cos(a) * 0.4, Math.sin(a) * 0.5, 0.3 + rnd.nextDouble() * 0.9, 0, Math.cos(a) * v, Math.sin(a) * v, 0.05 + rnd.nextDouble() * 0.12);
                    }
                    for (int i = 0; i < 14; i++) f.put(out, "lava", back, (rnd.nextDouble() - 0.5) * 0.8, 0.5 + rnd.nextDouble() * 0.6, 0, 1f, 0, 0, 0);
                    f.burst(out, "poof", 16, back, 0, 0.5, 0.1, 0.2, 0.03);
                    f.star(out, "firework", back, 0, 1.2, 12, 0.2);
                    sound(FxHub.Sounds.BOOM, x, y, z, 0.32f, 0.9f);
                }
                if (after >= 0 && after < 0.35f) {
                    // the ball of fire, growing: white in the middle, red outside
                    double r = 0.45 + after * 2.4;
                    for (int i = 0; i < 16; i++) {
                        double a = rnd.nextDouble() * Math.PI * 2, e = rnd.nextDouble() * Math.PI / 2, q = r * (0.4 + 0.6 * rnd.nextDouble());
                        f.put(out, "dust", back + Math.cos(a) * Math.cos(e) * q, Math.sin(a) * Math.cos(e) * q, 0.3 + Math.sin(e) * q * 1.3, q < r * 0.55 ? 0xFFF2B0 : q < r * 0.8 ? 0xFFA52E : 0xE2400A, 2.4f, 0, 0, 0);
                    }
                }
                if (after > 0.25f && after < 1.7f) {
                    double u = after / 1.7;
                    f.put(out, "dust", back + (rnd.nextDouble() - 0.5) * 0.7, (rnd.nextDouble() - 0.5) * 0.8, 0.5 + u * 2.2 + rnd.nextDouble() * 0.5, tick % 3 == 0 ? 0x5A4A40 : 0x38302C, 3f, 0, 0, 0);
                    if (tick % 2 == 0) f.put(out, "flame", back + (rnd.nextDouble() - 0.5) * 0.9, (rnd.nextDouble() - 0.5) * 1.1, 0.15 + rnd.nextDouble() * 0.5, 0, 1f, 0, 0.04, 0);
                    // embers past him on both sides
                    if (tick % 2 == 0) f.shoot(out, "small_flame", -0.6, (rnd.nextBoolean() ? 1 : -1) * (0.55 + rnd.nextDouble() * 0.6), 0.5 + rnd.nextDouble() * 1.5, 0, 0.05 + rnd.nextDouble() * 0.05, 0, 0.015);
                }
                if (at(t, 3.0f)) for (int side = -1; side <= 1; side += 2) for (int i = 0; i < 3; i++) f.shoot(out, "crit", 1.7 + i * 0.1, side * 0.3, 1.38, 0, 0.3, 0, 0.05);
            }
            case "magic" -> {
                // sparks wound round the empty spot, smoke – a hat; stars out of it, more at every tug, and a fountain of them with the rabbit; smoke again
                double ahead = 0.6, aside = 0.28;
                if (t > 0.4f && t < Emotes.HAT_FROM) {
                    double u = (t - 0.4) / (Emotes.HAT_FROM - 0.4);
                    for (int k = 0; k < 3; k++) {
                        double a = t * 13 + k * Math.PI * 2 / 3;
                        f.put(out, "dust", ahead + Math.cos(a) * 0.5 * (1 - 0.7 * u), aside + Math.sin(a) * 0.5 * (1 - 0.7 * u), 0.35 + 0.75 * u, MAGIC[k], 1f, 0, 0, 0);
                    }
                }
                for (int i = 0; i < 2; i++) {
                    float puff = i == 0 ? Emotes.HAT_FROM : Emotes.HAT_TO;
                    if (!at(t, puff)) continue;
                    f.burst(out, "poof", 14, ahead, aside, 0.2, 0.35, 0.05, 0.03);
                    f.burst(out, "poof", 8, ahead, aside, 0.15, 0.85, 0.05, 0.04);
                    for (int k = 0; k < 12; k++) f.put(out, "dust", ahead + (rnd.nextDouble() - 0.5) * 0.8, aside + (rnd.nextDouble() - 0.5) * 0.8, 0.3 + rnd.nextDouble() * 0.9, MAGIC[k % MAGIC.length], 1.2f, 0, 0, 0);
                    if (i == 1) f.burst(out, "poof", 8, 0.25, 0.33, 0.12, 2.35, 0.04, 0.02);
                    sound(FxHub.Sounds.POP, x, y + 0.6, z, 0.25f, i == 0 ? 0.7f : 0.55f);
                }
                if (t > 1.15f && t < Emotes.RABBIT && tick % 3 == 0) f.put(out, "dust", ahead + (rnd.nextDouble() - 0.5) * 0.4, aside + (rnd.nextDouble() - 0.5) * 0.4, 1.12 + rnd.nextDouble() * 0.35, MAGIC[rnd.nextInt(MAGIC.length)], 0.8f, 0, 0, 0);
                if (at(t, 1.84f) || at(t, 2.18f)) for (int k = 0; k < 5; k++) f.shoot(out, "crit", ahead, aside, 1.1, 0, (rnd.nextDouble() - 0.5) * 0.5, (rnd.nextDouble() - 0.5) * 0.5, 0.35 + rnd.nextDouble() * 0.3);
                if (at(t, Emotes.RABBIT)) {
                    for (int k = 0; k < 14; k++) {
                        double a = k * Math.PI / 7;
                        f.shoot(out, "firework", ahead, aside, 1.1, 0xFFFFFF, Math.cos(a) * 0.06, Math.sin(a) * 0.06, 0.14 + 0.05 * (k % 3));
                    }
                    f.star(out, "electric_spark", ahead, aside, 1.15, 10, 0.2);
                    sound(FxHub.Sounds.POP, x, y + 1, z, 0.3f, 1.5f);
                    sound(FxHub.Sounds.TWINKLE, x, y + 1, z, 0.12f, 1.4f);
                }
                if (t > Emotes.RABBIT + 0.15f && t < Emotes.HAT_TO - 0.1f && tick % 2 == 0) {
                    double a = t * 7;
                    f.put(out, "dust", 0.2 + Math.cos(a) * 0.45, 0.3 + Math.sin(a) * 0.45, 2.1 + 0.4 * Math.sin(t * 5), MAGIC[tick / 2 % MAGIC.length], 0.8f, 0, 0, 0);
                }
                if (at(t, 2.95f) || at(t, 3.4f)) f.put(out, "heart", 0.25, 0.35, 2.95, 0, 1f, 0, 0, 0);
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
            case "salute" -> {
                // dust under every stamp, and a star at the brow as the hand comes to rest there
                if (at(t, 0.38f)) f.burst(out, "poof", 4, 0.05, -0.1, 0.12, 0.05, 0.03, 0.01);
                if (at(t, 0.74f)) f.burst(out, "poof", 4, 0.05, 0.1, 0.12, 0.05, 0.03, 0.01);
                if (at(t, Emotes.SALUTE_CLICK)) f.burst(out, "poof", 8, 0.22, 0.05, 0.05, 0.01);
                if (at(t, Emotes.SALUTE_CLICK + 0.22f)) {
                    for (int i = 0; i < 9; i++) {
                        double a = i * Math.PI / 4, r = i == 8 ? 0 : i % 2 == 0 ? 0.17 : 0.08;
                        f.put(out, "dust", 0.42, 0.3 + Math.cos(a) * r, 1.86 + Math.sin(a) * r, i % 2 == 0 ? 0xFFD54A : 0xFFFFFF, i == 8 ? 0.8f : 0.45f, 0, 0, 0);
                    }
                }
            }
            case "laugh" -> {
                // tears of laughter springing off both sides of the face, dust where he falls over
                boolean up = t > 0.3f && t < 0.8f, down = t > Emotes.LAUGH_FALL && t < 2.45f;
                if (up && tick % 2 == 0) f.put(out, "splash", 0.1, tick % 4 == 0 ? 0.3 : -0.3, 1.72, 0, 1f, 0, 0.1, 0);
                if (down && tick % 3 == 0) f.put(out, "splash", -0.75, (tick % 2 == 0 ? 0.3 : -0.3), 0.4, 0, 1f, 0, 0.1, 0);
                if (at(t, Emotes.LAUGH_FALL)) f.burst(out, "poof", 10, -0.3, 0, 0.45, 0.06, 0.05, 0.01);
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
                // "there!": a line of sparks off the fingertip, the way it points
                if (at(t, Emotes.POINT_AT)) {
                    for (int i = 0; i < 5; i++) f.put(out, "dust", 0.4 + i * 0.08, 1.05 + i * 0.17, 1.72 + i * 0.07, i % 2 == 0 ? 0xFFFFFF : 0xFFD54A, 1.2f - i * 0.12f, 0, 0, 0);
                    for (int i = 0; i < 4; i++) f.shoot(out, "crit", 0.4, 1.0, 1.7, 0, 0.2, 0.5 + 0.1 * i, 0.1 + 0.05 * i);
                }
            }
            default -> {
            }
        }
    }

    /** A ring that runs out over the ground from (ahead, right), `far` blocks in four ticks. */
    private static void shock(Frame f, Trails.Spawner out, float t, float at, double ahead, double right, double far, int[] colors) {
        if (t < at || t - 4 * TICK >= at) return;
        int wave = (int) ((t - at) / TICK + 0.001f), n = 10 + wave * 4;
        double r = far * (0.35 + 0.65 * Math.sqrt(wave / 3.0));
        for (int i = 0; i < n; i++) {
            double a = (i + 0.5 * (wave % 2)) * Math.PI * 2 / n;
            f.put(out, "dust", ahead + Math.cos(a) * r, right + Math.sin(a) * r, 0.05, colors[(i + wave) % colors.length], 1.3f - 0.2f * wave, 0, 0, 0);
        }
    }

    /** A speck of confetti coming down round the player, never in front of the face. */
    private static void confetti(Frame f, Trails.Spawner out, Random rnd) {
        double a = rnd.nextDouble() * Math.PI * 2, r = 0.5 + rnd.nextDouble() * 0.75;
        f.put(out, "dust", Math.cos(a) * r, Math.sin(a) * r, 1.7 + rnd.nextDouble() * 1.4, CONFETTI[rnd.nextInt(CONFETTI.length)], 0.6f + rnd.nextFloat() * 0.6f, 0, 0, 0);
    }

    /** A coin in the air at this moment: bright and dark by turns, as it spins. */
    private static void coin(Frame f, Trails.Spawner out, double ahead, double right, double up, int turn) {
        f.put(out, "dust", ahead, right, up, GOLD[Math.floorMod(turn, GOLD.length)], 0.9f, 0, 0, 0);
    }

    private static void sound(int sound, double x, double y, double z, float volume, float pitch) {
        if (FxHub.sounds != null) FxHub.sounds.play(sound, x, y, z, volume, pitch);
    }

    /** A crew's: what belongs to all of them comes out of the middle, from who called it only. */
    private static void crew(String emote, float t, int tick, int role, int count, Frame f, double mid, Random rnd, Trails.Spawner out) {
        boolean first = role == 0;
        switch (emote) {
            case "teamhands" -> {
                for (float p : CrewEmotes.PUMPS) if (first && at(t, p)) f.burst(out, "crit", 6, mid, 0, 0.12, 1.0, 0.14, 0.05);
                if (first && at(t, CrewEmotes.THROW)) {
                    for (int i = 0; i < 26; i++) {
                        double a = i * Math.PI * 2 / 13, s = 0.05 + rnd.nextDouble() * 0.12;
                        f.put(out, "firework", mid, 0, 1.7 + rnd.nextDouble() * 0.5, CONFETTI[i % CONFETTI.length], 1f, Math.cos(a) * s, 0.12 + rnd.nextDouble() * 0.16, Math.sin(a) * s);
                    }
                }
                if (at(t, CrewEmotes.THROW)) f.burst(out, "electric_spark", 6, 0.2, 2.1, 0.08, 0.06);
            }
            case "teamwave" -> {
                for (int r = 0; r < CrewEmotes.WAVE_ROUNDS; r++) {
                    if (!at(t, CrewEmotes.up(role, count, r))) continue;
                    for (int i = 0; i < 7; i++) f.put(out, "dust", (rnd.nextDouble() - 0.5) * 0.7, (rnd.nextDouble() - 0.5) * 0.9, 2.1 + rnd.nextDouble() * 0.5, DISCO[(role * 2 + i) % DISCO.length], 1.2f, 0, 0.05, 0);
                    f.put(out, "firework", 0, 0, 2.3, CONFETTI[role % CONFETTI.length], 1f, 0, 0.08, 0);
                }
            }
            case "teamdance" -> {
                float b = CrewEmotes.beat(t), before = CrewEmotes.beat(t - TICK);
                if (b < CrewEmotes.DANCE_BEATS && Math.floor(b) != Math.floor(before) && (int) b % Math.max(1, count) == role) f.note(out, (rnd.nextDouble() - 0.5) * 0.5, (rnd.nextDouble() - 0.5) * 0.6, 2.2 + rnd.nextDouble() * 0.2, rnd.nextInt(24) / 24.0);
                if (first && b > 0 && b < CrewEmotes.DANCE_BEATS && tick % 3 == 0) {
                    double a = b * Math.PI / 4;
                    f.put(out, "dust", mid + Math.cos(a) * mid * 0.6, Math.sin(a) * mid * 0.6, 0.15, DISCO[tick / 3 % DISCO.length], 1.3f, 0, 0.02, 0);
                }
                if (first && at(t, CrewEmotes.DANCE_END)) {
                    for (int i = 0; i < 22; i++) {
                        double a = i * Math.PI * 2 / 11;
                        f.put(out, "firework", mid, 0, 1.4, CONFETTI[i % CONFETTI.length], 1f, Math.cos(a) * 0.12, 0.14 + rnd.nextDouble() * 0.14, Math.sin(a) * 0.12);
                    }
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

        /** Like {@link #put}, but the speed too goes by the player: ahead, to the right, up. */
        void shoot(Trails.Spawner out, String type, double ahead, double right, double up, int color, double va, double vr, double vu) {
            double r = Math.toRadians(yaw), fx = -Math.sin(r), fz = Math.cos(r);
            put(out, type, ahead, right, up, color, 1f, fx * va - fz * vr, vu, fz * va + fx * vr);
        }

        /** `n` of them in a ring flat round the player, flying apart. */
        void burst(Trails.Spawner out, String type, int n, double radius, double up, double speed, double rise) {
            burst(out, type, n, 0, 0, radius, up, speed, rise);
        }

        void burst(Trails.Spawner out, String type, int n, double ahead, double right, double radius, double up, double speed, double rise) {
            for (int i = 0; i < n; i++) {
                double a = i * Math.PI * 2 / n;
                shoot(out, type, ahead + Math.cos(a) * radius, right + Math.sin(a) * radius, up, 0xFFFFFF, Math.cos(a) * speed, Math.sin(a) * speed, rise);
            }
        }

        /** `n` of them out of one point, flying apart in a ring that stands upright facing ahead. */
        void star(Trails.Spawner out, String type, double ahead, double right, double up, int n, double speed) {
            for (int i = 0; i < n; i++) {
                double a = i * Math.PI * 2 / n;
                shoot(out, type, ahead, right, up, 0xFFFFFF, 0, Math.cos(a) * speed, Math.sin(a) * speed);
            }
        }

        void note(Trails.Spawner out, double ahead, double right, double up, double colour) {
            put(out, "note", ahead, right, up, 0, 1f, colour, 0, 0);
        }

        void hit(Trails.Spawner out, Random rnd, double ahead, double right, double up) {
            for (int i = 0; i < 5; i++) put(out, "crit", ahead, right, up, 0, 1f, (rnd.nextDouble() - 0.5) * 0.4, (rnd.nextDouble() - 0.3) * 0.3, (rnd.nextDouble() - 0.5) * 0.4);
        }
    }
}
