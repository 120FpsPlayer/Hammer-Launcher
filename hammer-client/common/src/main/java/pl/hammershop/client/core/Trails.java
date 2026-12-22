package pl.hammershop.client.core;

import java.util.Random;

/**
 * Hammer+ trails: the particles a player picked in the launcher, left behind while they walk (sparkles, flames,
 * hearts, snowflakes, a rainbow). The list comes from cosmetics.json ({@link Cosmetics#trail}); the game version calls
 * {@link #tick} once a tick for every player who wears one and spawns what it is told.
 */
public final class Trails {
    /** How far a player has to move sideways in a tick (blocks) to leave a trail: standing still leaves only the glow. */
    static final double MIN_STEP = 0.03;
    /** How far sideways from the line of the step a particle may land (blocks, each way). */
    static final double SPREAD = 0.3;
    /**
     * Where along the step the particles land: from a bit ahead of the last place (toward the player – seen from the
     * first person too, looking down) to a whole step further back. A line behind the player, not a dot.
     */
    static final double AHEAD = 0.35;
    static final double BACK = 1.0;
    /** Standing still: once in so many ticks a speck glows by the feet (a ring around them), so the trail shows it is on. */
    static final int IDLE_EVERY = 4;
    static final double IDLE_RADIUS = 0.45;

    /** Spawns one particle of the trail: its type (see {@link Cosmetics.TrailParticle}), place, colour, size and speed. */
    public interface Spawner {
        void spawn(String type, double x, double y, double z, int color, float size, double vx, double vy, double vz);
    }

    private Trails() {
    }

    /**
     * One tick of a player's trail. time: the world's game time (all players' rainbows move together); x, y, z: where
     * the player is now; xo, zo: where they were a tick ago – the particles land along that step and behind it.
     */
    public static void tick(Cosmetics.Trail trail, long time, double x, double y, double z, double xo, double zo, Random rnd, Spawner out) {
        if (trail == null || out == null || trail.particles().isEmpty()) return;
        double dx = x - xo;
        double dz = z - zo;
        if (dx * dx + dz * dz < MIN_STEP * MIN_STEP) {
            idle(trail, time, x, y, z, rnd, out);
            return;
        }
        for (Cosmetics.TrailParticle p : trail.particles()) {
            if (Math.floorMod(time, p.every()) != 0) continue;
            for (int n = 0; n < p.count(); n++) {
                double back = rnd.nextDouble(); // 0: a bit ahead of the last place (toward the player) … 1: a whole step further back
                double along = AHEAD - back * (AHEAD + BACK);
                spawn(p, time, n, back, y, xo + dx * along, zo + dz * along, SPREAD, rnd, out);
            }
        }
    }

    /** Standing still: now and then one speck of the trail's own kind glows on a ring around the feet. */
    private static void idle(Cosmetics.Trail trail, long time, double x, double y, double z, Random rnd, Spawner out) {
        if (Math.floorMod(time, IDLE_EVERY) != 0) return;
        Cosmetics.TrailParticle p = trail.particles().get(0);
        for (Cosmetics.TrailParticle q : trail.particles()) {
            if (q.type().equals("dust")) {
                p = q; // the dust glows the softest; a flame trail without dust keeps its small flames
                break;
            }
        }
        double angle = rnd.nextDouble() * Math.PI * 2;
        spawn(p, time, 0, 0.5, y - 0.05, x + Math.cos(angle) * IDLE_RADIUS, z + Math.sin(angle) * IDLE_RADIUS, 0.05, rnd, out);
    }

    /** A trail of this many colours or fewer is a mix of shades (each speck its own); more are a row that goes round in order (the rainbow). */
    static final int MIXED = 6;

    /**
     * One speck. n: which of this tick's specks it is; back: how far down the trail it lands (0 by the player … 1 at
     * the end) – the specks get smaller and lie lower towards the end, and a smaller speck of dust also goes out
     * sooner, so the trail thins out to a point instead of stopping at a line.
     */
    private static void spawn(Cosmetics.TrailParticle p, long time, int n, double back, double y, double cx, double cz, double spread, Random rnd, Spawner out) {
        double px = cx + (rnd.nextDouble() * 2 - 1) * spread;
        double pz = cz + (rnd.nextDouble() * 2 - 1) * spread;
        double py = y + 0.08 + rnd.nextDouble() * (0.45 - 0.2 * back);
        int[] colors = p.colors();
        int color = 0xFFFFFF;
        if (colors.length > 0) {
            long turn = time / p.every();
            color = colors[(int) Math.floorMod(colors.length <= MIXED ? turn + n : turn, (long) colors.length)];
            // a glint here and there: one speck in five is paler
            if (colors.length <= MIXED && rnd.nextInt(5) == 0) color = paler(color);
        }
        float size = (float) (p.size() * (1.2 - 0.65 * back) * (0.85 + 0.3 * rnd.nextDouble()));
        double drift = (rnd.nextDouble() - 0.5) * 0.02;
        switch (p.type()) {
            case "end_rod" -> out.spawn(p.type(), px, py, pz, color, size, drift, 0.03, (rnd.nextDouble() - 0.5) * 0.02);
            case "flame", "small_flame" -> out.spawn(p.type(), px, py - 0.05, pz, color, size, 0, 0.015, 0);
            case "snowflake" -> out.spawn(p.type(), px, py + 0.2, pz, color, size, drift, -0.01, (rnd.nextDouble() - 0.5) * 0.02);
            case "heart" -> out.spawn(p.type(), px, py + 0.3, pz, color, size, 0, 0, 0);
            // a note takes its colour from its "speed": each one another colour of the scale
            case "note" -> out.spawn(p.type(), px, py + 0.35, pz, color, size, rnd.nextInt(25) / 24.0, 0, 0);
            // sparks jump apart, letters of magic fall in from above and around, stardust drifts, petals sink
            case "electric_spark" -> out.spawn(p.type(), px, py + 0.1, pz, color, size, (rnd.nextDouble() - 0.5) * 0.12, rnd.nextDouble() * 0.08, (rnd.nextDouble() - 0.5) * 0.12);
            case "enchant" -> out.spawn(p.type(), px, py + 0.15, pz, color, size, (rnd.nextDouble() - 0.5) * 0.9, 0.5 + rnd.nextDouble() * 0.5, (rnd.nextDouble() - 0.5) * 0.9);
            case "firework" -> out.spawn(p.type(), px, py + 0.1, pz, color, size, drift * 2, 0.02, (rnd.nextDouble() - 0.5) * 0.04);
            case "cherry" -> out.spawn(p.type(), px, py + 0.35, pz, color, size, 0, 0, 0);
            default -> out.spawn(p.type(), px, py, pz, color, size, 0, 0, 0);
        }
    }

    /** The same colour a good deal lighter. */
    static int paler(int color) {
        int r = color >> 16 & 0xFF;
        int g = color >> 8 & 0xFF;
        int b = color & 0xFF;
        return (r + (255 - r) * 45 / 100) << 16 | (g + (255 - g) * 45 / 100) << 8 | (b + (255 - b) * 45 / 100);
    }
}
