package pl.hammershop.client.core;

import java.util.Random;

/**
 * Hammer+ trails: the particles a player picked in the launcher, left behind while they walk (sparkles, flames,
 * hearts, snowflakes, a rainbow). The list comes from cosmetics.json ({@link Cosmetics#trail}); the game version calls
 * {@link #tick} once a tick for every player who wears one and spawns what it is told.
 */
public final class Trails {
    /** How far a player has to move sideways in a tick (blocks) to leave a trail: standing still leaves nothing. */
    static final double MIN_STEP = 0.03;
    /** How far from the player's last place a particle may land (blocks, each way). */
    static final double SPREAD = 0.22;

    /** Spawns one particle of the trail: its type (see {@link Cosmetics.TrailParticle}), place, colour, size and speed. */
    public interface Spawner {
        void spawn(String type, double x, double y, double z, int color, float size, double vx, double vy, double vz);
    }

    private Trails() {
    }

    /**
     * One tick of a player's trail. time: the world's game time (all players' rainbows move together); x, y, z: where
     * the player is now; xo, zo: where they were a tick ago – the particles land there, behind them.
     */
    public static void tick(Cosmetics.Trail trail, long time, double x, double y, double z, double xo, double zo, Random rnd, Spawner out) {
        if (trail == null || out == null) return;
        double dx = x - xo;
        double dz = z - zo;
        if (dx * dx + dz * dz < MIN_STEP * MIN_STEP) return;
        for (Cosmetics.TrailParticle p : trail.particles()) {
            if (Math.floorMod(time, p.every()) != 0) continue;
            for (int n = 0; n < p.count(); n++) spawn(p, time, y, xo, zo, rnd, out);
        }
    }

    private static void spawn(Cosmetics.TrailParticle p, long time, double y, double xo, double zo, Random rnd, Spawner out) {
        double px = xo + (rnd.nextDouble() * 2 - 1) * SPREAD;
        double pz = zo + (rnd.nextDouble() * 2 - 1) * SPREAD;
        double py = y + 0.08 + rnd.nextDouble() * 0.3;
        int color = p.colors().length == 0 ? 0xFFFFFF : p.colors()[(int) Math.floorMod(time / p.every(), (long) p.colors().length)];
        double drift = (rnd.nextDouble() - 0.5) * 0.02;
        switch (p.type()) {
            case "end_rod" -> out.spawn(p.type(), px, py, pz, color, p.size(), drift, 0.02, (rnd.nextDouble() - 0.5) * 0.02);
            case "flame", "small_flame" -> out.spawn(p.type(), px, py - 0.05, pz, color, p.size(), 0, 0.012, 0);
            case "snowflake" -> out.spawn(p.type(), px, py + 0.15, pz, color, p.size(), drift, -0.01, (rnd.nextDouble() - 0.5) * 0.02);
            case "heart" -> out.spawn(p.type(), px, py + 0.25, pz, color, p.size(), 0, 0, 0);
            default -> out.spawn(p.type(), px, py, pz, color, p.size(), 0, 0, 0);
        }
    }
}
