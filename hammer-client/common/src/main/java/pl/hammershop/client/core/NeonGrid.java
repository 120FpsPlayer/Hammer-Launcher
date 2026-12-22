package pl.hammershop.client.core;

/**
 * „Siatka”: a neon grid on the ground round the player – the edges of the blocks you could walk on glow and fade with
 * distance, and a wave of light runs out over them. The game finds the ground ({@link Ground}), this class writes the
 * lines of one frame as flat quads a hair above it. Depth-tested like everything else: never seen through a block.
 */
public final class NeonGrid {
    public static final int MAX_R = 12, SIDE = 2 * MAX_R + 1;
    /** The most quads one frame of the grid writes. */
    public static final int MAX_QUADS = 2200;

    private NeonGrid() {
    }

    /** The ground round a block column: the height of the walkable top of each column, NaN where there is none. */
    public static final class Ground {
        public final float[] top = new float[SIDE * SIDE];
        /** The block the middle column stands on. */
        public int cx, cz;
        public int radius;

        public void clear(int centerX, int centerZ, int r) {
            cx = centerX;
            cz = centerZ;
            radius = Math.max(1, Math.min(MAX_R, r));
            java.util.Arrays.fill(top, Float.NaN);
        }

        /** The top of the column at block (x, z). */
        public void set(int x, int z, float y) {
            int dx = x - cx + MAX_R, dz = z - cz + MAX_R;
            if (dx >= 0 && dx < SIDE && dz >= 0 && dz < SIDE) top[dz * SIDE + dx] = y;
        }

        float at(int dx, int dz) {
            int ix = dx + MAX_R, iz = dz + MAX_R;
            return ix < 0 || ix >= SIDE || iz < 0 || iz >= SIDE ? Float.NaN : top[iz * SIDE + ix];
        }
    }

    /**
     * Writes the grid round the player standing at (px, py, pz). rgb / rgb2: the lines' colour and the colour of the
     * wave; width 0.5 … 3; pulse 0 (still) … 1; strength 0 … 1. Returns the quads written.
     */
    public static int build(Fx.Pen p, Ground g, double px, double py, double pz, int rgb, int rgb2, float width, float pulse, float strength, boolean glow, double seconds) {
        if (g == null || strength <= 0.01f) return 0;
        int r = g.radius, start = p.vertices;
        float half = 0.018f * Math.max(0.5f, Math.min(3f, width));
        for (int dz = -r; dz <= r; dz++) {
            for (int dx = -r; dx <= r; dx++) {
                float t = g.at(dx, dz);
                if (t != t) continue;
                // counted from what the pen really took (a line faded to nothing writes no quad)
                if ((p.vertices - start) / 4 + 12 > MAX_QUADS || !p.room(12)) return (p.vertices - start) / 4;
                double x0 = g.cx + dx, z0 = g.cz + dz;
                float y = p.relY(t) + 0.012f;
                float ax = p.relX(x0), az = p.relZ(z0), bx = ax + 1f, bz = az + 1f;
                // each corner's light: fading with distance from the player, lifted by the wave
                int c00 = corner(x0 - px, z0 - pz, r, rgb, rgb2, pulse, strength, seconds);
                int c10 = corner(x0 + 1 - px, z0 - pz, r, rgb, rgb2, pulse, strength, seconds);
                int c01 = corner(x0 - px, z0 + 1 - pz, r, rgb, rgb2, pulse, strength, seconds);
                if (((c00 | c10 | c01) >>> 24) == 0) continue;
                // the west and north edges; the east and south ones only where no neighbour draws them
                edgeZ(p, ax, y, az, bz, half, c00, c01, glow);
                edgeX(p, ax, bx, y, az, half, c00, c10, glow);
                float east = g.at(dx + 1, dz), south = g.at(dx, dz + 1);
                if (east != east || Math.abs(east - t) > 0.01f || dx == r) {
                    int c11 = corner(x0 + 1 - px, z0 + 1 - pz, r, rgb, rgb2, pulse, strength, seconds);
                    edgeZ(p, bx, y, az, bz, half, c10, c11, glow);
                }
                if (south != south || Math.abs(south - t) > 0.01f || dz == r) {
                    int c11 = corner(x0 + 1 - px, z0 + 1 - pz, r, rgb, rgb2, pulse, strength, seconds);
                    edgeX(p, ax, bx, y, bz, half, c01, c11, glow);
                }
            }
        }
        return (p.vertices - start) / 4;
    }

    /** The light (ARGB) of a grid corner (dx, dz) blocks from the player. */
    static int corner(double dx, double dz, int radius, int rgb, int rgb2, float pulse, float strength, double seconds) {
        float d = (float) Math.sqrt(dx * dx + dz * dz);
        float fade = 1f - d / (radius + 0.5f);
        if (fade <= 0f) return 0;
        fade = fade * fade * (3f - 2f * fade);
        float wave = 0f;
        if (pulse > 0.01f) {
            // a ring of light that leaves the player every two and a half seconds
            double phase = d / 5.0 - seconds * 0.4;
            float s = (float) (0.5 + 0.5 * Math.cos(phase * Math.PI * 2));
            wave = s * s * s * s * pulse;
        }
        float a = strength * fade * (0.42f + 0.58f * wave + (pulse <= 0.01f ? 0.3f : 0f));
        return Fx.argb(Fx.mix(rgb, rgb2, wave), a);
    }

    private static int edgeZ(Fx.Pen p, float x, float y, float z0, float z1, float half, int c0, int c1, boolean glow) {
        p.quad(x - half, y, z0, x - half, y, z1, x + half, y, z1, x + half, y, z0, c0, c1, c1, c0);
        if (!glow) return 1;
        float wide = half * 4.5f;
        int e0 = c0 & 0xFFFFFF, e1 = c1 & 0xFFFFFF, s0 = soft(c0), s1 = soft(c1);
        p.quad(x - wide, y, z0, x - wide, y, z1, x, y, z1, x, y, z0, e0, e1, s1, s0);
        p.quad(x, y, z0, x, y, z1, x + wide, y, z1, x + wide, y, z0, s0, s1, e1, e0);
        return 3;
    }

    private static int edgeX(Fx.Pen p, float x0, float x1, float y, float z, float half, int c0, int c1, boolean glow) {
        p.quad(x0, y, z - half, x0, y, z + half, x1, y, z + half, x1, y, z - half, c0, c0, c1, c1);
        if (!glow) return 1;
        float wide = half * 4.5f;
        int e0 = c0 & 0xFFFFFF, e1 = c1 & 0xFFFFFF, s0 = soft(c0), s1 = soft(c1);
        p.quad(x0, y, z - wide, x0, y, z, x1, y, z, x1, y, z - wide, e0, s0, s1, e1);
        p.quad(x0, y, z, x0, y, z + wide, x1, y, z + wide, x1, y, z, s0, e0, e1, s1);
        return 3;
    }

    private static int soft(int c) {
        return c & 0xFFFFFF | ((c >>> 24) * 2 / 5) << 24;
    }
}
