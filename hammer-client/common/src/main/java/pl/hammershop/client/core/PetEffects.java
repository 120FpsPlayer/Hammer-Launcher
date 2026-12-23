package pl.hammershop.client.core;

import java.util.Random;

/**
 * The particles of the pets' tricks ({@link PetMoves}): sparks flung out of a spin – each pet's own: flames from the little
 * dragon, snow from the penguin, a rainbow from the unicorn –, a puff of dust under every jump and landing, notes over a
 * dance, hearts with a kiss. Each on the very moment of the move it belongs to. A few a tick at most, only for pets near
 * the camera; on the weak-computer presets half of them.
 */
public final class PetEffects {
    private static final int[] GOLD = {0xFFE08A, 0xFFB52E, 0xFFF6D8};
    private static final int[] RAINBOW = {0xFF5C7A, 0xFFB03B, 0xFFE93B, 0x5CE07A, 0x3BB8FF, 0xB46CFF};
    private static final int[] SLIME = {0x8CF07A, 0x5CC84E, 0xD6FFC4};
    private static final int[] SEA = {0x7FE8FF, 0xFF9AE0, 0xC9B8FF};
    private static final int[] SAUCER = {0x7CFFB0, 0x3BF0FF, 0xE8FFFF};
    private static final int[] HONEY = {0xFFD43B, 0xFFE98A, 0x3A2A12};
    private static final int[] LEAVES = {0x9BD85C, 0xD8B06A, 0x6FA83C};
    private static final int[] TROPIC = {0xFF4B4B, 0xFFD43B, 0x3BA8FF, 0x5CE07A};

    private PetEffects() {
    }

    /** Every tick: the particles of every pet no further than √rangeSq from the camera. */
    public static void tick(double ex, double ey, double ez, double rangeSq, Random rnd, Trails.Spawner out) {
        Config c = pl.hammershop.client.Hammer.config();
        boolean few = c != null && ("low".equals(c.graphics) || "fps".equals(c.graphics));
        for (Pets.Pet p : Pets.all()) {
            double dx = p.x - ex, dy = p.y - ey, dz = p.z - ez;
            if (dx * dx + dy * dy + dz * dz <= rangeSq) tick(p, few, rnd, out);
        }
    }

    /** One tick of one pet's particles (nothing when it does no trick). few: half as many. */
    public static void tick(Pets.Pet p, boolean few, Random rnd, Trails.Spawner out) {
        int act = p.hidden() ? PetMoves.NONE : p.act();
        if (act == PetMoves.NONE || act == PetMoves.SIT || out == null) return;
        float t = p.time - PetMoves.GO;
        boolean walks = p.item().walks;
        double head = p.y + (walks ? Math.min(0.9, -p.item().top) : 0.35);
        double feet = p.y + (walks ? 0.05 : -0.15);
        switch (act) {
            case PetMoves.SPIN -> {
                // flung out all round, in a turning ring that opens
                if (t > 0.3f && t < 1.9f && (!few || p.age % 2 == 0)) {
                    double a = t * 11;
                    double r = 0.35 + 0.12 * Math.sin(t * 5);
                    for (int i = 0; i < 2; i++, a += Math.PI) {
                        spark(p, p.x + Math.cos(a) * r, feet + 0.12 + 0.35 * ((t * 1.7) % 1), p.z + Math.sin(a) * r, Math.cos(a) * 0.05, 0.03, Math.sin(a) * 0.05, rnd, out);
                    }
                }
                if (at(p, 0.26f) && walks) puff(p, feet, few ? 3 : 6, out);
            }
            case PetMoves.FLIP -> {
                if (walks && (at(p, 0.25f) || at(p, 0.82f) || at(p, 1.27f) || at(p, 2.02f))) puff(p, feet, few ? 3 : 6, out);
                boolean hammer = "minihammer".equals(p.id);
                if (hammer && at(p, 1.42f)) {
                    // the strike
                    for (int i = 0; i < 10; i++) {
                        double a = i * Math.PI / 5;
                        out.spawn("crit", p.x, p.y - 0.05, p.z, 0xFFFFFF, 1f, Math.cos(a) * 0.3, 0.12 + rnd.nextDouble() * 0.15, Math.sin(a) * 0.3);
                    }
                }
                // a trail of sparks through the big jump, a burst at its end
                if (t > 1.3f && t < 2.0f && !hammer && (!few || p.age % 2 == 0)) spark(p, p.x + (rnd.nextDouble() - 0.5) * 0.5, p.y + 0.35 + rnd.nextDouble() * 0.6, p.z + (rnd.nextDouble() - 0.5) * 0.5, 0, 0.02, 0, rnd, out);
                if (at(p, hammer ? 2.2f : 2.3f)) {
                    for (int i = 0; i < (few ? 4 : 8); i++) {
                        double a = i * Math.PI * (few ? 0.5 : 0.25);
                        spark(p, p.x + Math.cos(a) * 0.3, head, p.z + Math.sin(a) * 0.3, Math.cos(a) * 0.05, 0.06, Math.sin(a) * 0.05, rnd, out);
                    }
                }
            }
            case PetMoves.DANCE, PetMoves.ALONG -> {
                float now = beat(p, p.time);
                float before = beat(p, p.otime);
                boolean own = act == PetMoves.DANCE;
                if ((int) now != (int) before && now > 0.5f) {
                    int b = (int) now;
                    // (along with its player's emote every other beat: that one has notes of its own)
                    if (own || b % 2 == 0) out.spawn("note", p.x + (rnd.nextDouble() - 0.5) * 0.5, head + 0.18 + rnd.nextDouble() * 0.15, p.z + (rnd.nextDouble() - 0.5) * 0.5, 0, 1f, (b * 5 % 24) / 24.0, 0, 0);
                    if (own && !few) {
                        double a = b * 2.4;
                        spark(p, p.x + Math.cos(a) * 0.45, feet + 0.1, p.z + Math.sin(a) * 0.45, 0, 0.03, 0, rnd, out);
                    }
                }
            }
            case PetMoves.LOVE -> {
                for (int i = 0; i < PetMoves.HEARTS.length; i++) {
                    if (!at(p, PetMoves.HEARTS[i])) continue;
                    boolean last = i == PetMoves.HEARTS.length - 1;
                    for (int k = 0; k < (last ? few ? 3 : 5 : 1); k++) {
                        out.spawn("heart", p.x + (rnd.nextDouble() - 0.5) * (last ? 0.9 : 0.4), head + 0.12 + rnd.nextDouble() * (last ? 0.5 : 0.15), p.z + (rnd.nextDouble() - 0.5) * (last ? 0.9 : 0.4), 0xFF5C7A, 1f, 0, 0, 0);
                    }
                }
            }
            default -> {
            }
        }
    }

    private static float beat(Pets.Pet p, float time) {
        return p.act == PetMoves.ALONG ? PetTricks.beatOf(p.with, time) : Math.max(0, time - PetMoves.GO) * PetTricks.BEAT;
    }

    /** The moment `when` (seconds after {@link PetMoves#GO}) falls into this tick. */
    private static boolean at(Pets.Pet p, float when) {
        float w = when + PetMoves.GO;
        return p.otime < w && p.time >= w;
    }

    /** A little ring of dust from under its feet. */
    private static void puff(Pets.Pet p, double y, int n, Trails.Spawner out) {
        for (int i = 0; i < n; i++) {
            double a = i * Math.PI * 2 / n + p.age;
            out.spawn("dust", p.x + Math.cos(a) * 0.3, y, p.z + Math.sin(a) * 0.3, i % 2 == 0 ? 0xE4D8C2 : 0xC3B294, 0.75f, 0, 0, 0);
        }
    }

    /** One spark of this pet's own kind. */
    private static void spark(Pets.Pet p, double x, double y, double z, double vx, double vy, double vz, Random rnd, Trails.Spawner out) {
        switch (p.id) {
            case "babydragon" -> out.spawn("small_flame", x, y, z, 0, 1f, vx * 0.4, vy, vz * 0.4);
            case "penguin", "snowman" -> out.spawn("snowflake", x, y, z, 0, 1f, vx, vy, vz);
            case "ghost" -> out.spawn("end_rod", x, y, z, 0, 1f, vx * 0.6, vy, vz * 0.6);
            case "robot", "minihammer" -> out.spawn("electric_spark", x, y, z, 0, 1f, vx * 2, vy, vz * 2);
            case "bunny" -> out.spawn("cherry", x, y, z, 0, 1f, vx, vy, vz);
            default -> {
                int[] colors = switch (p.id) {
                    case "unicorn" -> RAINBOW;
                    case "slime", "frog" -> SLIME;
                    case "jellyfish", "axolotl" -> SEA;
                    case "ufo" -> SAUCER;
                    case "bee" -> HONEY;
                    case "turtle", "hedgehog", "panda" -> LEAVES;
                    case "parrot" -> TROPIC;
                    default -> GOLD;
                };
                out.spawn("dust", x, y, z, colors[rnd.nextInt(colors.length)], 0.7f + rnd.nextFloat() * 0.5f, 0, 0, 0);
            }
        }
    }
}
