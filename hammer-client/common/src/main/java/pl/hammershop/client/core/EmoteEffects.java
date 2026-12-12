package pl.hammershop.client.core;

import java.util.Random;

/**
 * What some emotes add besides the pose: a prop in the hands (a guitar, boxing gloves – items of cosmetics.json with
 * the slot "prop", drawn on the arms or the body by the game version: {@link #prop}) and particles around the player
 * ({@link #tick}): notes from the guitar and over a dance, confetti over a cheer, tears, sparks of a robot, a flash
 * where the hands meet or a punch lands. Everything follows from the emote's id and how far into it the player is, so
 * every Hammer Client – on any Minecraft version – shows the same, and nothing more goes over the network.
 */
public final class EmoteEffects {
    /** Seconds in a game tick. */
    static final float TICK = 0.05f;
    private static final int[] CONFETTI = {0xFF3B5C, 0xFFC93B, 0x3BE07A, 0x3BB8FF, 0xB45CFF, 0xFF7AD9, 0xFFFFFF};
    private static final int[] DISCO = {0xFF3BD0, 0x3BF0FF, 0xFFE93B, 0x7CFF3B};

    private EmoteEffects() {
    }

    /** The prop an emote holds (the id of a cosmetics.json item of the slot "prop"), or null. */
    public static String prop(String emote) {
        if (emote == null) return null;
        return switch (emote) {
            case "guitar" -> "guitar";
            case "boxing" -> "gloves";
            default -> null;
        };
    }

    /** The prop is in the hands now: not in the first moment (the arms are still on their way) nor the last one. */
    public static boolean holding(String emote, float t) {
        return prop(emote) != null && t >= 0.12f && t <= Emotes.length(emote) / 1000f - 0.12f;
    }

    /**
     * One game tick of an emote's particles. t: seconds into the emote; x, y, z: the player's feet; yaw: which way the
     * body faces (degrees, the game's: 0 = towards +z). Spawns through `out` (a particle type of
     * {@link Cosmetics.TrailParticle}, or one of: note – vx is its colour 0–1 –, crit, electric_spark, falling_water,
     * enchant – flies from (x + vx, y + vy, z + vz) into (x, y, z) –, firework, white_ash).
     */
    public static void tick(String emote, float t, double x, double y, double z, float yaw, Random rnd, Trails.Spawner out) {
        if (emote == null || out == null || t < 0 || t > Emotes.length(emote) / 1000f) return;
        Frame f = new Frame(x, y, z, yaw);
        int tick = Math.round(t / TICK);
        switch (emote) {
            case "guitar" -> {
                // notes flying off the strings five times a second, a new colour each time (a note lives only six
                // ticks, so they come often and a little apart to be seen), now and then a sparkle from the strum
                if (t > 0.25f && tick % 4 == 0) {
                    f.note(out, 0.5, -0.4 + rnd.nextDouble() * 0.7, 1.05 + rnd.nextDouble() * 0.55, (tick / 4 % 24) / 24.0);
                }
                if (t > 0.25f && tick % 8 == 2) f.put(out, "dust", 0.55, -0.15, 0.9, DISCO[tick / 8 % DISCO.length], 0.9f, 0, 0, 0);
            }
            case "dance" -> {
                // notes over the head and disco lights going round the dancer
                if (tick % 8 == 0) f.note(out, (rnd.nextDouble() - 0.5) * 0.8, (rnd.nextDouble() - 0.5) * 0.9, 2.15 + rnd.nextDouble() * 0.2, rnd.nextInt(24) / 24.0);
                if (tick % 2 == 0) {
                    double a = t * 4.2 + (tick % 4 == 0 ? Math.PI : 0);
                    f.put(out, "dust", Math.cos(a) * 0.85, Math.sin(a) * 0.85, 0.4 + 1.2 * (0.5 + 0.5 * Math.sin(t * 3.1)), DISCO[tick / 2 % DISCO.length], 1.2f, 0, 0, 0);
                }
            }
            case "cheer" -> {
                // a burst of sparks as the arms go up, then confetti raining over the head
                if (tick == 4) {
                    for (int i = 0; i < 8; i++) {
                        double a = i * Math.PI / 4;
                        f.put(out, "firework", 0, 0, 2.2, 0xFFFFFF, 1f, Math.cos(a) * 0.08, 0.12 + rnd.nextDouble() * 0.06, Math.sin(a) * 0.08);
                    }
                }
                if (t > 0.2f && t < 2.3f) {
                    for (int i = 0; i < 3; i++) {
                        f.put(out, "dust", (rnd.nextDouble() - 0.5) * 1.5, (rnd.nextDouble() - 0.5) * 1.5, 1.9 + rnd.nextDouble() * 0.8,
                                CONFETTI[rnd.nextInt(CONFETTI.length)], 0.8f + rnd.nextFloat() * 0.5f, 0, 0, 0);
                    }
                }
            }
            case "cry" -> {
                // tears from under the hands, one eye after the other
                if (tick % 3 == 0 && t > 0.3f) f.put(out, "falling_water", 0.3, tick % 6 == 0 ? 0.13 : -0.13, 1.45, 0, 1f, 0, 0, 0);
            }
            case "clap" -> {
                // a flash where the hands meet – two and a half claps a second
                if (crossed(t, 2.6f, 0.0f)) {
                    for (int i = 0; i < 4; i++) f.put(out, "crit", 0.62, 0, 1.18, 0, 1f, (rnd.nextDouble() - 0.5) * 0.3, rnd.nextDouble() * 0.2, (rnd.nextDouble() - 0.5) * 0.3);
                }
            }
            case "robot" -> {
                // sparks and a cyan flicker around the head at every snap of the robot
                if (crossed(t, 2.1f, 0.0f)) {
                    for (int i = 0; i < 5; i++) f.put(out, "electric_spark", (rnd.nextDouble() - 0.5) * 0.6, (rnd.nextDouble() - 0.5) * 0.6, 1.55 + rnd.nextDouble() * 0.45, 0, 1f,
                            (rnd.nextDouble() - 0.5) * 0.1, rnd.nextDouble() * 0.06, (rnd.nextDouble() - 0.5) * 0.1);
                    for (int i = 0; i < 6; i++) f.put(out, "dust", (rnd.nextDouble() - 0.5) * 0.8, (rnd.nextDouble() - 0.5) * 0.8, 1.4 + rnd.nextDouble() * 0.7, i % 2 == 0 ? 0x7FE8FF : 0xE8FFFF, 0.9f, 0, 0, 0);
                }
            }
            case "boxing" -> {
                // a hit at the end of each punch: the right fist, then the left one
                if (crossed(t, 1.3f, 0.25f)) f.hit(out, rnd, 0.85, -0.25, 1.35);
                if (crossed(t, 1.3f, 0.75f)) f.hit(out, rnd, 0.85, 0.25, 1.35);
            }
            case "kick" -> {
                // a hit where the foot is highest
                if (t > 0.35f && crossed(t - 0.35f, 0.9f, 0.25f)) f.hit(out, rnd, 0.75, -0.2, 1.05);
            }
            case "think" -> {
                // letters of thought flying into the head
                if (tick % 3 == 0) f.put(out, "enchant", 0, 0, 2.05, 0, 1f, (rnd.nextDouble() - 0.5) * 1.6, 0.4 + rnd.nextDouble() * 0.6, (rnd.nextDouble() - 0.5) * 1.6);
            }
            case "chicken" -> {
                // feathers off the flapping arms
                if (tick % 3 == 0 && Math.sin(t * 2 * Math.PI * 2.6) > 0.5) f.put(out, "white_ash", 0, rnd.nextBoolean() ? 0.45 : -0.45, 1.25, 0, 1f, 0, -0.02, 0);
            }
            default -> {
            }
        }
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
