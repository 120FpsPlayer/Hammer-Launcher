package pl.hammershop.client.core;

import java.util.Random;

/**
 * „Fala przy lądowaniu”: a ring of particles that runs out from your feet when you land after a fall. Only on your
 * screen; the game version gives the particles ({@link Trails.Spawner}, type "ground" = bits of the block you land on).
 */
public final class Landing {
    /** Styles of the wave: the first is free, the rest come with Hammer+. */
    public static final String[] STYLES = {"wave_dust", "wave_snow", "wave_sparks", "wave_fire", "wave_magic"};
    public static final int FREE = 1;

    private double top = Double.NaN;

    /**
     * One tick of your player. `skip`: flying, swimming, gliding, climbing, riding – no fall is counted then. Returns
     * the height of the fall when you have just landed, else 0.
     */
    public double tick(boolean onGround, boolean skip, double y) {
        if (skip) {
            top = Double.NaN;
            return 0;
        }
        if (!onGround) {
            top = Double.isNaN(top) ? y : Math.max(top, y);
            return 0;
        }
        double fall = Double.isNaN(top) ? 0 : top - y;
        top = Double.NaN;
        return Math.max(0, fall);
    }

    /** The wave after a fall of `fall` blocks, at your feet (x, y, z). */
    public static void wave(int style, double fall, double x, double y, double z, Random rnd, Trails.Spawner out) {
        if (out == null) return;
        double power = Math.min(1.0, Math.max(0.0, (fall - 1) / 12));
        int n = 28 + (int) Math.round(power * 24);
        double speed = 0.16 + power * 0.16;
        double turn = rnd.nextDouble() * Math.PI * 2;
        for (int i = 0; i < n; i++) {
            double a = turn + i * Math.PI * 2 / n;
            double cos = Math.cos(a), sin = Math.sin(a);
            double px = x + cos * 0.35, pz = z + sin * 0.35, py = y + 0.05;
            double v = speed * (0.85 + rnd.nextDouble() * 0.3);
            switch (style) {
                case 1 -> { // snow: flakes and white puffs
                    out.spawn("snowflake", px, py + 0.1, pz, 0, 0, cos * v, 0.04 + rnd.nextDouble() * 0.04, sin * v);
                    if (i % 2 == 0) out.spawn("poof", px, py, pz, 0, 0, cos * v * 0.6, 0.01, sin * v * 0.6);
                }
                case 2 -> { // sparks: twinkling sparks that last, a flash of electric ones and a few crits
                    out.spawn("firework", px, py + 0.15, pz, 0, 0, cos * v * 0.9, 0.06 + rnd.nextDouble() * 0.05, sin * v * 0.9);
                    // (the game's electric sparks live two or three ticks – alone they were hardly seen)
                    if (i % 2 == 0) out.spawn("electric_spark", px, py + 0.1, pz, 0, 0, cos * v * 2.2, 0.05, sin * v * 2.2);
                    if (i % 3 == 0) out.spawn("crit", px, py + 0.1, pz, 0, 0, cos * v, 0.15, sin * v);
                }
                case 3 -> { // fire: a ring of flames that runs out over the ground
                    out.spawn("flame", px, py + 0.05, pz, 0, 0, cos * v * 0.55, 0.01, sin * v * 0.55);
                    if (i % 2 == 0) out.spawn("small_flame", px, py + 0.1, pz, 0, 0, cos * v * 0.35, 0.03, sin * v * 0.35);
                }
                case 4 -> { // magic: glowing specks and purple dust
                    out.spawn("end_rod", px, py + 0.1, pz, 0, 0, cos * v * 0.45, 0.02, sin * v * 0.45);
                    if (i % 2 == 0) out.spawn("dust", px, py + 0.15, pz, i % 4 == 0 ? 0xC77DFF : 0x7DE3FF, 1.1f, 0, 0, 0);
                }
                default -> { // dust: bits of the ground and soft puffs
                    out.spawn("ground", px, py + 0.1, pz, 0, 0, cos * v * 2.5, 0.25, sin * v * 2.5);
                    if (i % 2 == 0) out.spawn("ground", px, py + 0.1, pz, 0, 0, cos * v * 1.4, 0.12, sin * v * 1.4);
                    if (i % 2 == 0) out.spawn("poof", px, py, pz, 0, 0, cos * v * 0.6, 0.01, sin * v * 0.6);
                }
            }
        }
    }
}
