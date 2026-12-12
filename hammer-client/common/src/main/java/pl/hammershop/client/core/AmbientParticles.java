package pl.hammershop.client.core;

import java.util.Random;

/**
 * „Cząsteczki otoczenia”: fireflies at night, specks in the sun, falling leaves, snow, cherry petals, magic, embers,
 * ash, spores or souls in the air around you. Only on your screen. The game version adds each particle only where there is air (and the
 * outdoor kinds only under the open sky).
 */
public final class AmbientParticles {
    /** Kinds: the first five are free, the rest come with Hammer+. "Auto" picks by the time of day. */
    public static final String[] MODES = {"amb_auto", "amb_fireflies", "amb_motes", "amb_leaves", "amb_snow", "amb_cherry", "amb_magic", "amb_embers",
            "amb_ash", "amb_spores", "amb_souls"};
    public static final int FREE = 5;
    public static final int AUTO = 0, FIREFLIES = 1, MOTES = 2, LEAVES = 3, SNOW = 4, CHERRY = 5, MAGIC = 6, EMBERS = 7, ASH = 8, SPORES = 9, SOULS = 10;
    /** Particles per tick at density 1. */
    private static final float[] RATE = {0, 0.8f, 2.2f, 0.9f, 3f, 1.1f, 0.9f, 0.9f, 3f, 2.4f, 0.7f};
    private static final int[] LEAF_GREENS = {0x48B518, 0x5DA82E, 0x6FBF3A, 0x3E8C1E, 0x8CB841};

    private AmbientParticles() {
    }

    /** What "auto" shows now: fireflies at night, specks by day, nothing in the rain or away from the overworld. */
    public static int resolve(int mode, boolean overworld, boolean night, boolean raining) {
        if (mode != AUTO) return mode;
        if (!overworld || raining) return -1;
        return night ? FIREFLIES : MOTES;
    }

    /** One tick around the player at (x, y, z). */
    public static void tick(int kind, float density, double x, double y, double z, Random rnd, Trails.Spawner out) {
        if (kind <= AUTO || kind >= RATE.length || out == null) return;
        float want = RATE[kind] * density;
        int n = (int) want + (rnd.nextFloat() < want - (int) want ? 1 : 0);
        for (int i = 0; i < n; i++) one(kind, x, y, z, rnd, out);
    }

    private static void one(int kind, double x, double y, double z, Random rnd, Trails.Spawner out) {
        // specks and fireflies are small: kept closer, so they read as a glow around you and not as a far-off haze
        double r = switch (kind) {
            case MOTES -> 7;
            case FIREFLIES, MAGIC, EMBERS, SOULS -> 9;
            default -> 12;
        };
        double px = x + (rnd.nextDouble() * 2 - 1) * r, pz = z + (rnd.nextDouble() * 2 - 1) * r;
        switch (kind) {
            case FIREFLIES -> out.spawn("firefly", px, y - 0.5 + rnd.nextDouble() * 4, pz, 0xD8FF6A, 0.6f,
                    (rnd.nextDouble() - 0.5) * 0.02, (rnd.nextDouble() - 0.5) * 0.01, (rnd.nextDouble() - 0.5) * 0.02);
            case MOTES -> out.spawn("white_ash", px, y + rnd.nextDouble() * 6 - 1, pz, 0, 0, 0, 0, 0);
            case LEAVES -> out.spawn("leaf", px, y + 5 + rnd.nextDouble() * 6, pz, LEAF_GREENS[rnd.nextInt(LEAF_GREENS.length)], 1f, 0, -0.02, 0);
            case SNOW -> out.spawn("snowflake", px, y + 5 + rnd.nextDouble() * 6, pz, 0, 0,
                    (rnd.nextDouble() - 0.5) * 0.03, -0.06 - rnd.nextDouble() * 0.04, (rnd.nextDouble() - 0.5) * 0.03);
            case CHERRY -> out.spawn("cherry", px, y + 5 + rnd.nextDouble() * 6, pz, 0, 0, 0, 0, 0);
            case MAGIC -> {
                double py = y + rnd.nextDouble() * 4;
                if (rnd.nextInt(3) == 0) out.spawn("dust", px, py, pz, rnd.nextBoolean() ? 0xC77DFF : 0x7DE3FF, 0.9f, 0, 0, 0);
                else out.spawn("end_rod", px, py, pz, 0, 0, (rnd.nextDouble() - 0.5) * 0.01, 0.01 + rnd.nextDouble() * 0.01, (rnd.nextDouble() - 0.5) * 0.01);
            }
            case EMBERS -> {
                double py = y - 1 + rnd.nextDouble() * 3;
                if (rnd.nextInt(3) == 0) out.spawn("small_flame", px, py, pz, 0, 0, 0, 0.02 + rnd.nextDouble() * 0.02, 0);
                else out.spawn("dust", px, py, pz, rnd.nextBoolean() ? 0xFF7A1A : 0xFFB23A, 0.6f, 0, 0, 0);
            }
            // grey flakes drifting down, as in the basalt deltas
            case ASH -> out.spawn("ash", px, y + rnd.nextDouble() * 7 - 1, pz, 0, 0, 0, 0, 0);
            // green specks floating in the air, as under a spore blossom
            case SPORES -> out.spawn("spore", px, y + rnd.nextDouble() * 6 - 1.5, pz, 0, 0, 0, 0, 0);
            // pale blue souls rising slowly, with a soul flame now and then
            case SOULS -> {
                double py = y - 1.2 + rnd.nextDouble() * 3;
                if (rnd.nextInt(4) == 0) out.spawn("soul_flame", px, py, pz, 0, 0, 0, 0.01 + rnd.nextDouble() * 0.01, 0);
                else out.spawn("soul", px, py, pz, 0, 0, (rnd.nextDouble() - 0.5) * 0.01, 0.02 + rnd.nextDouble() * 0.02, (rnd.nextDouble() - 0.5) * 0.01);
            }
            default -> {
            }
        }
    }

    /** Kinds that only show under the open sky (rain-like: they would look wrong in a cave or a house). */
    public static boolean outdoor(String type) {
        return switch (type) {
            case "firefly", "white_ash", "leaf", "snowflake", "cherry" -> true;
            default -> false;
        };
    }
}
