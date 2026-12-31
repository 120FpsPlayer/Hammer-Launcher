package pl.hammershop.client.core;

import java.util.Random;

/**
 * The effects engine of the „Efekty” modules (kill effects, hit effects, the sword trail, the jump ring, the dissolve,
 * the aura, the grid): a bounded pool of particles drawn as little shapes of our own – stars, streaks, hearts, playing
 * cards, coins … – plus a few bigger „bursts” (ground rings, a lightning bolt, a flash, a pillar of light). Only
 * numbers: the game version hands in the camera and draws the coloured quads this class writes (relative to the
 * camera, like {@link BlockFx} and {@link Wet}). Everything is seen only by the player; nothing here knows about the
 * server. Bounded and allocation-free while running: {@link #MAX_PARTICLES} particles, {@link #MAX_BURSTS} bursts,
 * {@link #BUDGET} vertices a frame – what does not fit is simply not drawn.
 */
public final class Fx {
    /** The most vertices of one frame (four per quad). */
    public static final int BUDGET = 16384;
    public static final int MAX_PARTICLES = 768, MAX_BURSTS = 48, MAX_LATER = 24;
    /** Nothing further than this from the camera is drawn (blocks). */
    public static final double RANGE = 48;

    /** Particle shapes. */
    public static final byte SPECK = 0, STAR = 1, STREAK = 2, SLASH = 3, HEART = 4, NOTE = 5, FLAKE = 6, CARD = 7, COIN = 8, CONFETTI = 9,
            PIXEL = 10, ORB = 11, ZAP = 12, PETAL = 13, RINGLET = 14, SPARK = 15, SKULL = 16, CROWN = 17, HAMMER = 18, SOUL = 19;
    /** Burst kinds. */
    public static final byte RING = 0, BOLT = 1, FLASH = 2, BEAM = 3;
    /** Ring styles ({@link #ring}): one ring, two, a shock wave with a low wall of light, a turning circle of runes. */
    public static final int RING_SIMPLE = 0, RING_DOUBLE = 1, RING_SHOCK = 2, RING_RUNES = 3;
    /** What {@link #later} can start after a delay. */
    public static final int LATER_FIREWORK = 0, LATER_RING = 1, LATER_FLASH = 2;

    private Fx() {
    }

    // ───────────── the quads of one frame ─────────────

    /**
     * Writes quads relative to the camera. Every quad is turned to face the camera (the game may cull back faces), and
     * a layer drawn over another one is moved a hair toward the camera, so the game's sorting keeps it on top.
     */
    public static final class Pen {
        public final float[] xyz = new float[BUDGET * 3];
        public final int[] argb = new int[BUDGET];
        public int vertices;
        /** Quads that did not fit into this frame. */
        public int dropped;
        /** Quads past this many vertices are left out ({@link EntranceScenes} gives every scene its share). */
        int limit = BUDGET;
        /** Quads nearer to the camera than this many blocks thin out (0 = none): a show round one's own eyes leaves the view free. */
        float clear;
        double cx, cy, cz;
        /** The camera's right, up and forward. */
        float rx, ry, rz, ux, uy, uz, fx, fy, fz;
        private float near = 1f;

        /** Starts a frame: the camera's place and where it looks (the game's yaw and pitch, degrees). */
        public void begin(double camX, double camY, double camZ, float yaw, float pitch) {
            vertices = 0;
            dropped = 0;
            limit = BUDGET;
            clear = 0f;
            near = 1f;
            cx = camX;
            cy = camY;
            cz = camZ;
            double y = Math.toRadians(yaw), p = Math.toRadians(pitch);
            fx = (float) (-Math.sin(y) * Math.cos(p));
            fy = (float) -Math.sin(p);
            fz = (float) (Math.cos(y) * Math.cos(p));
            rx = (float) -Math.cos(y);
            ry = 0f;
            rz = (float) -Math.sin(y);
            ux = ry * fz - rz * fy;
            uy = rz * fx - rx * fz;
            uz = rx * fy - ry * fx;
        }

        /** Layer 0 is drawn as it is; higher layers lie over lower ones at the same place. */
        public void layer(int k) {
            near = 1f - 0.0015f * k;
        }

        public boolean room(int quads) {
            return vertices + quads * 4 <= limit;
        }

        private void put(float x, float y, float z, int c) {
            int o = vertices * 3;
            xyz[o] = x * near;
            xyz[o + 1] = y * near;
            xyz[o + 2] = z * near;
            argb[vertices++] = c;
        }

        /** One quad (camera-relative corners in order round it), each corner its own colour. */
        public void quad(float ax, float ay, float az, float bx, float by, float bz, float qx, float qy, float qz, float dx, float dy, float dz,
                         int ca, int cb, int cq, int cd) {
            if (vertices + 4 > limit) {
                dropped++;
                return;
            }
            if (clear > 0) {
                float mx = (ax + qx) * 0.5f, my = (ay + qy) * 0.5f, mz = (az + qz) * 0.5f;
                float k = ((float) Math.sqrt(mx * mx + my * my + mz * mz) - clear * 0.5f) / (clear * 0.5f);
                if (k <= 0) return;
                if (k < 1) {
                    ca = thin(ca, k);
                    cb = thin(cb, k);
                    cq = thin(cq, k);
                    cd = thin(cd, k);
                }
            }
            if (((ca | cb | cq | cd) >>> 24) == 0) return; // nothing to see
            float e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = qx - ax, e2y = qy - ay, e2z = qz - az;
            float nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
            // the front is where the corners run counter-clockwise: its normal points back at the camera
            if (nx * (ax + qx) + ny * (ay + qy) + nz * (az + qz) > 0) {
                put(ax, ay, az, ca);
                put(dx, dy, dz, cd);
                put(qx, qy, qz, cq);
                put(bx, by, bz, cb);
            } else {
                put(ax, ay, az, ca);
                put(bx, by, bz, cb);
                put(qx, qy, qz, cq);
                put(dx, dy, dz, cd);
            }
        }

        private static int thin(int c, float k) {
            return Math.round((c >>> 24) * k) << 24 | c & 0xFFFFFF;
        }

        /** A rectangle round (x, y, z) in the plane of the unit axes a and b, hw × hh half-sizes, one colour. */
        public void rect(float x, float y, float z, float ax, float ay, float az, float bx, float by, float bz, float hw, float hh, int c) {
            float wx = ax * hw, wy = ay * hw, wz = az * hw, hx = bx * hh, hy = by * hh, hz = bz * hh;
            quad(x - wx - hx, y - wy - hy, z - wz - hz, x + wx - hx, y + wy - hy, z + wz - hz,
                    x + wx + hx, y + wy + hy, z + wz + hz, x - wx + hx, y - wy + hy, z - wz + hz, c, c, c, c);
        }

        /** A square that faces the camera, turned by `rot` radians. */
        public void sprite(float x, float y, float z, float hw, float hh, float rot, int c) {
            float cos = (float) Math.cos(rot), sin = (float) Math.sin(rot);
            rect(x, y, z, rx * cos + ux * sin, ry * cos + uy * sin, rz * cos + uz * sin, -rx * sin + ux * cos, -ry * sin + uy * cos, -rz * sin + uz * cos, hw, hh, c);
        }

        /** As {@link #glow}, for whoever stands right beside it: the more of the screen a light takes, the thinner it is – no flash blinds. */
        public void lamp(float x, float y, float z, float radius, int rgb, float alpha) {
            float near = (x * x + y * y + z * z) / (radius * radius * 5);
            glow(x, y, z, radius, rgb, near < 1 ? alpha * (0.3f + 0.7f * near) : alpha);
        }

        /** A soft round light that faces the camera: `rgb` at `alpha` in the middle, nothing at the rim. */
        public void glow(float x, float y, float z, float radius, int rgb, float alpha) {
            int mid = argb(rgb, alpha), rim = rgb & 0xFFFFFF;
            if ((mid >>> 24) == 0 || !room(4)) return;
            if (radius * radius > 0.16f * (x * x + y * y + z * z) && room(8)) {
                // so big on the screen that eight sides would be seen: sixteen
                for (int i = 0; i < 8; i++) {
                    int k = i * 4;
                    float a0 = ROUND[k] * radius, b0 = ROUND[k + 1] * radius, a1 = ROUND[k + 2] * radius, b1 = ROUND[k + 3] * radius;
                    float a2 = ROUND[(k + 4) % 32] * radius, b2 = ROUND[(k + 5) % 32] * radius;
                    quad(x, y, z, x + rx * a0 + ux * b0, y + ry * a0 + uy * b0, z + rz * a0 + uz * b0,
                            x + rx * a1 + ux * b1, y + ry * a1 + uy * b1, z + rz * a1 + uz * b1,
                            x + rx * a2 + ux * b2, y + ry * a2 + uy * b2, z + rz * a2 + uz * b2, mid, rim, rim, rim);
                }
                return;
            }
            for (int i = 0; i < 4; i++) {
                // each quad covers two of the eight pieces
                float a0 = OCT[i * 4] * radius, b0 = OCT[i * 4 + 1] * radius;
                float a1 = OCT[i * 4 + 2] * radius, b1 = OCT[i * 4 + 3] * radius;
                float a2 = OCT[(i * 4 + 4) % 16] * radius, b2 = OCT[(i * 4 + 5) % 16] * radius;
                quad(x, y, z, x + rx * a0 + ux * b0, y + ry * a0 + uy * b0, z + rz * a0 + uz * b0,
                        x + rx * a1 + ux * b1, y + ry * a1 + uy * b1, z + rz * a1 + uz * b1,
                        x + rx * a2 + ux * b2, y + ry * a2 + uy * b2, z + rz * a2 + uz * b2, mid, rim, rim, rim);
            }
        }

        /**
         * A line of light from a to b that faces the camera: `core` along the middle, fading to nothing `half` blocks
         * to each side.
         */
        public void line(float ax, float ay, float az, float bx, float by, float bz, float half, int core) {
            line(ax, ay, az, bx, by, bz, half, half, core, core);
        }

        /** As {@link #line}, with its own half-width and colour at each end. */
        public void line(float ax, float ay, float az, float bx, float by, float bz, float halfA, float halfB, int coreA, int coreB) {
            float dx = bx - ax, dy = by - ay, dz = bz - az;
            float mx = (ax + bx) * 0.5f, my = (ay + by) * 0.5f, mz = (az + bz) * 0.5f;
            float sx = dy * mz - dz * my, sy = dz * mx - dx * mz, sz = dx * my - dy * mx;
            float l = (float) Math.sqrt(sx * sx + sy * sy + sz * sz);
            if (l < 1e-6f) return;
            sx /= l;
            sy /= l;
            sz /= l;
            int edgeA = coreA & 0xFFFFFF, edgeB = coreB & 0xFFFFFF;
            quad(ax - sx * halfA, ay - sy * halfA, az - sz * halfA, ax, ay, az, bx, by, bz, bx - sx * halfB, by - sy * halfB, bz - sz * halfB, edgeA, coreA, coreB, edgeB);
            quad(ax, ay, az, ax + sx * halfA, ay + sy * halfA, az + sz * halfA, bx + sx * halfB, by + sy * halfB, bz + sz * halfB, bx, by, bz, coreA, edgeA, edgeB, coreB);
        }

        /** A little picture of square pixels ({@link #runs}) in the plane of a and b, its middle at (x, y, z). */
        public void bitmap(float x, float y, float z, float ax, float ay, float az, float bx, float by, float bz, float px, int[] runs, int c) {
            float w = runs[0] * px * 0.5f, h = runs[1] * px * 0.5f;
            for (int i = 2; i + 2 < runs.length; i += 3) {
                float x0 = runs[i + 1] * px - w, x1 = runs[i + 2] * px - w, y1 = h - runs[i] * px, y0 = y1 - px;
                quad(x + ax * x0 + bx * y0, y + ay * x0 + by * y0, z + az * x0 + bz * y0, x + ax * x1 + bx * y0, y + ay * x1 + by * y0, z + az * x1 + bz * y0,
                        x + ax * x1 + bx * y1, y + ay * x1 + by * y1, z + az * x1 + bz * y1, x + ax * x0 + bx * y1, y + ay * x0 + by * y1, z + az * x0 + bz * y1, c, c, c, c);
            }
        }

        /**
         * A flat band on the ground round (x, y, z): from radius r0 (colour c0) to r1 (colour c1), `segments` pieces
         * of the circle from angle `from` to `to` (radians).
         */
        public void band(float x, float y, float z, float r0, float r1, int c0, int c1, int segments, float from, float to) {
            if (((c0 | c1) >>> 24) == 0) return;
            float step = (to - from) / segments;
            float cos0 = (float) Math.cos(from), sin0 = (float) Math.sin(from);
            for (int i = 1; i <= segments; i++) {
                float a = from + step * i;
                float cos1 = (float) Math.cos(a), sin1 = (float) Math.sin(a);
                quad(x + cos0 * r0, y, z + sin0 * r0, x + cos0 * r1, y, z + sin0 * r1, x + cos1 * r1, y, z + sin1 * r1, x + cos1 * r0, y, z + sin1 * r0, c0, c1, c1, c0);
                cos0 = cos1;
                sin0 = sin1;
            }
        }

        /** A ring on the ground with soft edges: `core` at radius r, nothing `half` blocks to each side. */
        public void ringOnGround(float x, float y, float z, float r, float half, int core, int segments) {
            int edge = core & 0xFFFFFF;
            band(x, y, z, Math.max(0.01f, r - half), r, edge, core, segments, 0f, TAU);
            band(x, y, z, r, r + half, core, edge, segments, 0f, TAU);
        }

        /** A low wall of light standing on a circle: `core` at the ground, nothing at its top. */
        public void wall(float x, float y, float z, float r, float height, int core, int segments) {
            int top = core & 0xFFFFFF;
            float cos0 = 1f, sin0 = 0f;
            for (int i = 1; i <= segments; i++) {
                float a = TAU * i / segments;
                float cos1 = (float) Math.cos(a), sin1 = (float) Math.sin(a);
                quad(x + cos0 * r, y, z + sin0 * r, x + cos1 * r, y, z + sin1 * r, x + cos1 * r, y + height, z + sin1 * r, x + cos0 * r, y + height, z + sin0 * r, core, core, top, top);
                cos0 = cos1;
                sin0 = sin1;
            }
        }

        /** World → camera-relative. */
        public float relX(double x) {
            return (float) (x - cx);
        }

        public float relY(double y) {
            return (float) (y - cy);
        }

        public float relZ(double z) {
            return (float) (z - cz);
        }
    }

    static final float TAU = (float) (Math.PI * 2);
    /** Eight points of a unit circle (x, y pairs), the first again at the end. */
    private static final float[] OCT = new float[18], ROUND = new float[32];

    static {
        for (int i = 0; i <= 8; i++) {
            OCT[i * 2 % 18] = (float) Math.cos(i * Math.PI / 4);
            OCT[(i * 2 + 1) % 18] = (float) Math.sin(i * Math.PI / 4);
        }
        for (int i = 0; i < 16; i++) {
            ROUND[i * 2] = (float) Math.cos(i * Math.PI / 8);
            ROUND[i * 2 + 1] = (float) Math.sin(i * Math.PI / 8);
        }
    }

    /** A picture of pixels as runs: {width, height, row, from, to, row, from, to, …} (rows from the top). */
    public static int[] runs(String... rows) {
        int n = 0;
        for (String row : rows) {
            for (int i = 0; i < row.length(); i++) if (row.charAt(i) != '.' && (i == 0 || row.charAt(i - 1) == '.')) n++;
        }
        int[] out = new int[2 + n * 3 + 1];
        out[0] = rows[0].length();
        out[1] = rows.length;
        int o = 2;
        for (int r = 0; r < rows.length; r++) {
            String row = rows[r];
            for (int i = 0; i < row.length(); i++) {
                if (row.charAt(i) == '.') continue;
                int j = i;
                while (j < row.length() && row.charAt(j) != '.') j++;
                out[o++] = r;
                out[o++] = i;
                out[o++] = j;
                i = j;
            }
        }
        return out;
    }

    static final int[] HEART_RUNS = runs(".XX.XX.", "XXXXXXX", "XXXXXXX", ".XXXXX.", "..XXX..", "...X...");
    static final int[] NOTE_RUNS = runs("...XXXX", "...X..X", "...X..X", "...X..X", ".XXX.XX", "XXXX.XX", ".XX....");
    /** Little pictures like the note: a bolt, a skull, a crown, our hammer, a soul – from {@link #SPARK} on. */
    private static final int[][] SIGN_RUNS = {
            runs("...XXX.", "..XXX..", ".XXX...", "XXXXXX.", "..XXX..", ".XXX...", ".XX....", ".X....."),
            runs(".XXXXX.", "XXXXXXX", "X..X..X", "X..X..X", "XXX.XXX", ".XXXXX.", ".X.X.X."),
            runs("X..X..X", "X.XXX.X", "XXXXXXX", "XXXXXXX", ".XXXXX.", ".XXXXX."),
            runs(".XXXX..", "XXXXXX.", "XXXXXXX", ".XXXX.X", "..XX...", "..XX...", "..XX...", "..XX..."),
            runs("..X....", "..XX...", ".XXXX..", "XX.X.XX", "XX.X.XX", "XXXXXXX", ".XXXXX.", "..XXX.."),
    };
    private static final int[][] SUIT_RUNS = {
            runs(".X.X.", "XXXXX", "XXXXX", ".XXX.", "..X.."), // hearts
            runs("..X..", ".XXX.", "XXXXX", ".XXX.", "..X.."), // diamonds
            runs("..X..", ".XXX.", "XXXXX", "XXXXX", "..X..", ".XXX."), // spades
            runs(".XXX.", ".XXX.", "XXXXX", "XXXXX", "..X..", ".XXX."), // clubs
    };

    public static int argb(int rgb, float alpha) {
        return Math.round(Math.max(0f, Math.min(1f, alpha)) * 255) << 24 | rgb & 0xFFFFFF;
    }

    public static int mix(int a, int b, float t) {
        t = Math.max(0f, Math.min(1f, t));
        int r = Math.round((a >> 16 & 255) * (1 - t) + (b >> 16 & 255) * t);
        int g = Math.round((a >> 8 & 255) * (1 - t) + (b >> 8 & 255) * t);
        int bl = Math.round((a & 255) * (1 - t) + (b & 255) * t);
        return r << 16 | g << 8 | bl;
    }

    /** A rainbow colour (RGB) for hue 0 … 1. */
    public static int hue(float h) {
        h = (h - (float) Math.floor(h)) * 6f;
        float x = 1f - Math.abs(h % 2f - 1f);
        float r = h < 1 ? 1 : h < 2 ? x : h < 4 ? 0 : h < 5 ? x : 1;
        float g = h < 1 ? x : h < 3 ? 1 : h < 4 ? x : 0;
        float b = h < 2 ? 0 : h < 3 ? x : h < 5 ? 1 : x;
        return Math.round(60 + r * 195) << 16 | Math.round(60 + g * 195) << 8 | Math.round(60 + b * 195);
    }

    // ───────────── particles ─────────────

    private static final double[] PX = new double[MAX_PARTICLES], PY = new double[MAX_PARTICLES], PZ = new double[MAX_PARTICLES];
    private static final float[] VX = new float[MAX_PARTICLES], VY = new float[MAX_PARTICLES], VZ = new float[MAX_PARTICLES];
    private static final float[] AGE = new float[MAX_PARTICLES], LIFE = new float[MAX_PARTICLES], SIZE = new float[MAX_PARTICLES], GROW = new float[MAX_PARTICLES];
    private static final float[] ROT = new float[MAX_PARTICLES], SPIN = new float[MAX_PARTICLES], GRAV = new float[MAX_PARTICLES], DRAG = new float[MAX_PARTICLES];
    /** The height a particle bounces on (coins) – NaN for none. */
    private static final float[] FLOOR = new float[MAX_PARTICLES];
    private static final int[] C0 = new int[MAX_PARTICLES], C1 = new int[MAX_PARTICLES], SEED = new int[MAX_PARTICLES];
    private static final byte[] SHAPE = new byte[MAX_PARTICLES];
    private static int count;
    /** Particles asked for while the pool was full. */
    private static long refused;

    private static final Random RND = new Random();
    private static long last = Long.MIN_VALUE;

    /** The same effects again for the same calls (tests). */
    public static void seed(long seed) {
        RND.setSeed(seed);
    }

    static Random random() {
        return RND;
    }

    /**
     * Adds a particle: where, how fast (blocks a second), how big (blocks), how long (seconds) and its colour at the
     * start and at the end (RGB). Returns its index for {@link #tune}, or -1 when the pool is full.
     */
    public static int spawn(byte shape, double x, double y, double z, double vx, double vy, double vz, float size, float life, int c0, int c1) {
        if (count >= MAX_PARTICLES) {
            refused++;
            return -1;
        }
        int i = count++;
        SHAPE[i] = shape;
        PX[i] = x;
        PY[i] = y;
        PZ[i] = z;
        VX[i] = (float) vx;
        VY[i] = (float) vy;
        VZ[i] = (float) vz;
        SIZE[i] = size;
        LIFE[i] = Math.max(0.05f, life);
        AGE[i] = 0f;
        C0[i] = c0 & 0xFFFFFF;
        C1[i] = c1 & 0xFFFFFF;
        GROW[i] = 0f;
        ROT[i] = RND.nextFloat() * TAU;
        SPIN[i] = 0f;
        GRAV[i] = 0f;
        DRAG[i] = 0f;
        FLOOR[i] = Float.NaN;
        SEED[i] = RND.nextInt();
        return i;
    }

    /** How a particle from {@link #spawn} moves on: gravity (blocks/s² down), drag (per second), spin (radians/s), growth over its life. */
    public static void tune(int i, float gravity, float drag, float spin, float grow) {
        if (i < 0 || i >= count) return;
        GRAV[i] = gravity;
        DRAG[i] = drag;
        SPIN[i] = spin;
        GROW[i] = grow;
    }

    /** The particle bounces on this height instead of falling through it. */
    public static void floor(int i, double y) {
        if (i >= 0 && i < count) FLOOR[i] = (float) y;
    }

    public static int particles() {
        return count;
    }

    public static int bursts() {
        return burstCount;
    }

    public static long refused() {
        return refused;
    }

    // ───────────── bursts ─────────────

    private static final byte[] BK = new byte[MAX_BURSTS];
    private static final double[] BX = new double[MAX_BURSTS], BY = new double[MAX_BURSTS], BZ = new double[MAX_BURSTS];
    private static final float[] BAGE = new float[MAX_BURSTS], BLIFE = new float[MAX_BURSTS], BSIZE = new float[MAX_BURSTS];
    private static final int[] BC0 = new int[MAX_BURSTS], BC1 = new int[MAX_BURSTS], BSEED = new int[MAX_BURSTS], BSTYLE = new int[MAX_BURSTS];
    private static int burstCount;

    private static int burst(byte kind, double x, double y, double z, float size, float life, int c0, int c1, int style) {
        int i;
        if (burstCount >= MAX_BURSTS) {
            // the oldest one makes room
            i = 0;
            for (int k = 1; k < burstCount; k++) if (BAGE[k] / BLIFE[k] > BAGE[i] / BLIFE[i]) i = k;
        } else i = burstCount++;
        BK[i] = kind;
        BX[i] = x;
        BY[i] = y;
        BZ[i] = z;
        BSIZE[i] = size;
        BLIFE[i] = Math.max(0.05f, life);
        BAGE[i] = 0f;
        BC0[i] = c0 & 0xFFFFFF;
        BC1[i] = c1 & 0xFFFFFF;
        BSEED[i] = RND.nextInt();
        BSTYLE[i] = style;
        return i;
    }

    /** A ring that runs out over the ground from (x, y, z) to `radius` blocks in `life` seconds. */
    public static void ring(int style, double x, double y, double z, float radius, float life, int rgb, int rgb2) {
        burst(RING, x, y, z, radius, life, rgb, rgb2, Math.max(RING_SIMPLE, Math.min(RING_RUNES, style)));
    }

    /** A drawn lightning bolt that strikes (x, y, z) from `height` blocks above it. */
    public static void bolt(double x, double y, double z, float height, float life, int rgb) {
        burst(BOLT, x, y, z, height, life, rgb, 0xFFFFFF, 0);
    }

    /** A soft flash of light. */
    public static void flash(double x, double y, double z, float radius, float life, int rgb) {
        burst(FLASH, x, y, z, radius, life, rgb, rgb, 0);
    }

    /** A pillar of light standing on (x, y, z). */
    public static void beam(double x, double y, double z, float height, float life, int rgb) {
        burst(BEAM, x, y, z, height, life, rgb, rgb, 0);
    }

    // ───────────── started after a delay ─────────────

    private static final long[] LDUE = new long[MAX_LATER];
    private static final int[] LKIND = new int[MAX_LATER], LCOLOR = new int[MAX_LATER];
    private static final double[] LX = new double[MAX_LATER], LY = new double[MAX_LATER], LZ = new double[MAX_LATER];
    private static final float[] LAMOUNT = new float[MAX_LATER];
    private static int laterCount;

    /** Starts something `delayMs` from `now`: a firework ({@link #LATER_FIREWORK}), a ring, a flash. */
    public static void later(long now, long delayMs, int kind, double x, double y, double z, int rgb, float amount) {
        if (laterCount >= MAX_LATER) return;
        int i = laterCount++;
        LDUE[i] = now + delayMs;
        LKIND[i] = kind;
        LX[i] = x;
        LY[i] = y;
        LZ[i] = z;
        LCOLOR[i] = rgb;
        LAMOUNT[i] = amount;
    }

    /** A firework's burst: streaks flying apart, a flash and glitter that falls slowly. */
    public static void firework(double x, double y, double z, int rgb, float amount) {
        flash(x, y, z, 2.6f, 0.28f, mix(rgb, 0xFFFFFF, 0.5f));
        int n = Math.round(26 * Math.max(0.25f, amount));
        for (int i = 0; i < n; i++) {
            // evenly over a sphere, a little uneven
            double u = RND.nextDouble() * 2 - 1, a = RND.nextDouble() * Math.PI * 2, s = Math.sqrt(1 - u * u);
            double speed = 4.2 + RND.nextDouble() * 2.2;
            int p = spawn(STREAK, x, y, z, Math.cos(a) * s * speed, u * speed, Math.sin(a) * s * speed, 0.09f, 0.75f + RND.nextFloat() * 0.35f, mix(rgb, 0xFFFFFF, 0.35f), rgb);
            tune(p, 3.2f, 2.6f, 0f, -0.4f);
            if (i % 3 == 0) {
                int g = spawn(STAR, x, y, z, Math.cos(a) * s * speed * 0.6, u * speed * 0.6, Math.sin(a) * s * speed * 0.6, 0.1f, 1.1f + RND.nextFloat() * 0.5f, 0xFFFFFF, rgb);
                tune(g, 1.6f, 2.2f, 3f, 0f);
            }
        }
    }

    // ───────────── time ─────────────

    /** Moves everything on to `now` (milliseconds); a pause never makes it jump. */
    public static void step(long now) {
        float dt = last == Long.MIN_VALUE ? 0f : Math.max(0f, Math.min(0.1f, (now - last) / 1000f));
        last = now;
        for (int i = 0; i < laterCount; i++) {
            if (LDUE[i] > now) continue;
            int kind = LKIND[i];
            double x = LX[i], y = LY[i], z = LZ[i];
            int color = LCOLOR[i];
            float amount = LAMOUNT[i];
            laterCount--;
            LDUE[i] = LDUE[laterCount];
            LKIND[i] = LKIND[laterCount];
            LX[i] = LX[laterCount];
            LY[i] = LY[laterCount];
            LZ[i] = LZ[laterCount];
            LCOLOR[i] = LCOLOR[laterCount];
            LAMOUNT[i] = LAMOUNT[laterCount];
            i--;
            switch (kind) {
                case LATER_FIREWORK -> firework(x, y, z, color, amount);
                case LATER_RING -> ring(RING_SIMPLE, x, y, z, 1.6f * amount, 0.55f, color, color);
                default -> flash(x, y, z, 1.5f * amount, 0.3f, color);
            }
        }
        if (dt <= 0f) return;
        for (int i = 0; i < count; i++) {
            float age = AGE[i] + dt;
            if (age >= LIFE[i]) {
                count--;
                move(count, i);
                i--;
                continue;
            }
            AGE[i] = age;
            float keep = Math.max(0f, 1f - DRAG[i] * dt);
            VX[i] *= keep;
            VY[i] = VY[i] * keep - GRAV[i] * dt;
            VZ[i] *= keep;
            PX[i] += VX[i] * dt;
            PY[i] += VY[i] * dt;
            PZ[i] += VZ[i] * dt;
            ROT[i] += SPIN[i] * dt;
            float floor = FLOOR[i];
            if (floor == floor && PY[i] < floor) {
                PY[i] = floor;
                if (VY[i] < -1.2f) {
                    VY[i] = -VY[i] * 0.42f;
                    VX[i] *= 0.6f;
                    VZ[i] *= 0.6f;
                    SPIN[i] *= 0.7f;
                } else {
                    VX[i] = VY[i] = VZ[i] = 0f;
                    GRAV[i] = 0f;
                    SPIN[i] = 0f;
                }
            }
        }
        for (int i = 0; i < burstCount; i++) {
            BAGE[i] += dt;
            if (BAGE[i] < BLIFE[i]) continue;
            burstCount--;
            BK[i] = BK[burstCount];
            BX[i] = BX[burstCount];
            BY[i] = BY[burstCount];
            BZ[i] = BZ[burstCount];
            BAGE[i] = BAGE[burstCount];
            BLIFE[i] = BLIFE[burstCount];
            BSIZE[i] = BSIZE[burstCount];
            BC0[i] = BC0[burstCount];
            BC1[i] = BC1[burstCount];
            BSEED[i] = BSEED[burstCount];
            BSTYLE[i] = BSTYLE[burstCount];
            i--;
        }
    }

    private static void move(int from, int to) {
        if (from == to) return;
        SHAPE[to] = SHAPE[from];
        PX[to] = PX[from];
        PY[to] = PY[from];
        PZ[to] = PZ[from];
        VX[to] = VX[from];
        VY[to] = VY[from];
        VZ[to] = VZ[from];
        AGE[to] = AGE[from];
        LIFE[to] = LIFE[from];
        SIZE[to] = SIZE[from];
        GROW[to] = GROW[from];
        ROT[to] = ROT[from];
        SPIN[to] = SPIN[from];
        GRAV[to] = GRAV[from];
        DRAG[to] = DRAG[from];
        FLOOR[to] = FLOOR[from];
        C0[to] = C0[from];
        C1[to] = C1[from];
        SEED[to] = SEED[from];
    }

    /** Everything away (the player left the world). */
    public static void clear() {
        count = 0;
        burstCount = 0;
        laterCount = 0;
        last = Long.MIN_VALUE;
    }

    /** Something is alive or waits to start. */
    public static boolean active() {
        return count > 0 || burstCount > 0 || laterCount > 0;
    }

    // ───────────── drawing ─────────────

    /** Writes the bursts and the particles of this moment into the pen ({@link Pen#begin} was called). */
    public static void draw(Pen p) {
        for (int i = 0; i < burstCount; i++) burst(p, i);
        for (int i = 0; i < count; i++) particle(p, i);
        p.layer(0);
    }

    private static float fade(float t, float in, float out) {
        return Math.min(1f, Math.min(t / in, (1f - t) / out));
    }

    private static float rnd(int seed, int k) {
        int h = seed * 0x9E3779B1 + k * 0x85EBCA6B;
        h ^= h >>> 15;
        h *= 0x2C1B3C6D;
        h ^= h >>> 12;
        return (h & 0xFFFFFF) / (float) 0x1000000;
    }

    private static void particle(Pen p, int i) {
        float x = p.relX(PX[i]), y = p.relY(PY[i]), z = p.relZ(PZ[i]);
        float d2 = x * x + y * y + z * z;
        if (d2 > RANGE * RANGE || d2 < 0.0025f) return;
        float t = AGE[i] / LIFE[i];
        float size = SIZE[i] * Math.max(0.05f, 1f + GROW[i] * t);
        int rgb = mix(C0[i], C1[i], t);
        float rot = ROT[i];
        p.layer(0);
        switch (SHAPE[i]) {
            case STAR -> {
                float a = fade(t, 0.1f, 0.45f);
                float tw = 0.75f + 0.25f * (float) Math.sin(AGE[i] * 17f + SEED[i]);
                float len = size * 1.7f * tw, wid = size * 0.26f;
                p.glow(x, y, z, size * 1.9f, rgb, a * 0.3f);
                p.layer(1);
                int white = argb(mix(rgb, 0xFFFFFF, 0.7f), a);
                p.sprite(x, y, z, len, wid, rot, white);
                p.sprite(x, y, z, wid, len, rot, white);
            }
            case STREAK -> {
                float a = fade(t, 0.05f, 0.5f);
                float speed = (float) Math.sqrt(VX[i] * VX[i] + VY[i] * VY[i] + VZ[i] * VZ[i]);
                float len = Math.min(1.4f, 0.06f + speed * 0.07f);
                float k = speed > 1e-4f ? len / speed : 0f;
                p.line(x, y, z, x - VX[i] * k, y - VY[i] * k, z - VZ[i] * k, size * 0.55f, size * 0.15f, argb(mix(rgb, 0xFFFFFF, 0.55f), a), rgb);
                p.layer(1);
                p.sprite(x, y, z, size * 0.32f, size * 0.32f, 0.785f, argb(0xFFFFFF, a));
            }
            case SLASH -> slash(p, x, y, z, size, rot, rgb, t);
            case HEART -> {
                float a = fade(t, 0.12f, 0.4f);
                float beat = 1f + 0.12f * (float) Math.sin(AGE[i] * 11f);
                float sway = (float) Math.sin(AGE[i] * 3.1f + SEED[i]) * 0.25f;
                float cos = (float) Math.cos(sway), sin = (float) Math.sin(sway);
                p.glow(x, y, z, size * 0.9f, rgb, a * 0.22f);
                p.layer(1);
                p.bitmap(x, y, z, p.rx * cos + p.ux * sin, p.ry * cos + p.uy * sin, p.rz * cos + p.uz * sin, -p.rx * sin + p.ux * cos, -p.ry * sin + p.uy * cos, -p.rz * sin + p.uz * cos,
                        size * beat / 6.5f, HEART_RUNS, argb(rgb, a));
                p.layer(2);
                // the shine of a sweet
                float px = size * beat / 6.5f;
                p.sprite(x + (p.rx * cos + p.ux * sin) * -px * 1.5f + (-p.rx * sin + p.ux * cos) * px * 1.5f, y + (p.ry * cos + p.uy * sin) * -px * 1.5f + (-p.ry * sin + p.uy * cos) * px * 1.5f,
                        z + (p.rz * cos + p.uz * sin) * -px * 1.5f + (-p.rz * sin + p.uz * cos) * px * 1.5f, px * 0.5f, px * 0.5f, sway, argb(0xFFFFFF, a * 0.85f));
            }
            case NOTE, SPARK, SKULL, CROWN, HAMMER, SOUL -> {
                float a = fade(t, 0.12f, 0.4f);
                float sway = (float) Math.sin(AGE[i] * 4f + SEED[i]) * 0.3f;
                float cos = (float) Math.cos(sway), sin = (float) Math.sin(sway);
                p.glow(x, y, z, size * 1.2f, rgb, a * 0.2f);
                p.layer(1);
                p.bitmap(x, y, z, p.rx * cos + p.ux * sin, p.ry * cos + p.uy * sin, p.rz * cos + p.uz * sin, -p.rx * sin + p.ux * cos, -p.ry * sin + p.uy * cos, -p.rz * sin + p.uz * cos,
                        size / 5.5f, SHAPE[i] == NOTE ? NOTE_RUNS : SIGN_RUNS[SHAPE[i] - SPARK], argb(rgb, a));
            }
            case FLAKE -> {
                float a = fade(t, 0.1f, 0.4f);
                int c = argb(mix(rgb, 0xFFFFFF, 0.5f), a);
                p.glow(x, y, z, size * 1.3f, rgb, a * 0.22f);
                p.layer(1);
                for (int k = 0; k < 3; k++) p.sprite(x, y, z, size, size * 0.13f, rot + k * 1.0472f, c);
            }
            case CARD -> card(p, i, x, y, z, size, t);
            case COIN -> coin(p, i, x, y, z, size, t);
            case CONFETTI, PETAL -> {
                float a = fade(t, 0.05f, 0.3f);
                // a slip of paper that tumbles: it turns round a level axis that itself turns
                double al = rot, be = rot * 1.7 + SEED[i];
                float ax = (float) Math.cos(al), az = (float) Math.sin(al);
                float bx = (float) (-Math.sin(al) * Math.sin(be)), by = (float) Math.cos(be), bz = (float) (Math.cos(al) * Math.sin(be));
                float lit = 0.62f + 0.38f * Math.abs(by);
                int c = argb(mix(0x000000, rgb, lit), a);
                if (SHAPE[i] == PETAL) p.rect(x, y, z, ax, 0f, az, bx, by, bz, size * 0.5f, size * 0.32f, c);
                else p.rect(x, y, z, ax, 0f, az, bx, by, bz, size * 0.5f, size * 0.3f, c);
            }
            case PIXEL -> p.sprite(x, y, z, size * 0.5f, size * 0.5f, 0f, argb(rgb, fade(t, 0.04f, 0.45f)));
            case ORB -> {
                float a = fade(t, 0.15f, 0.35f);
                float breathe = 1f + 0.1f * (float) Math.sin(AGE[i] * 9f);
                p.glow(x, y, z, size * 2.6f * breathe, rgb, a * 0.35f);
                p.layer(1);
                p.glow(x, y, z, size * 1.1f, mix(rgb, 0xFFFFFF, 0.6f), a * 0.9f);
                p.layer(2);
                p.sprite(x, y, z, size * 0.3f, size * 0.3f, 0.785f, argb(0xFFFFFF, a));
            }
            case ZAP -> zap(p, i, x, y, z, size, rgb, t);
            case RINGLET -> {
                // a little ring that faces the camera (a bubble, a ripple of light)
                float a = fade(t, 0.15f, 0.4f) * 0.8f;
                int core = argb(rgb, a), edge = rgb;
                float r1 = size, r0 = size * 0.72f;
                for (int k = 0; k < 8; k++) {
                    float a0 = OCT[k * 2], b0 = OCT[k * 2 + 1], a1 = OCT[k * 2 + 2], b1 = OCT[k * 2 + 3];
                    p.quad(x + (p.rx * a0 + p.ux * b0) * r0, y + (p.ry * a0 + p.uy * b0) * r0, z + (p.rz * a0 + p.uz * b0) * r0,
                            x + (p.rx * a0 + p.ux * b0) * r1, y + (p.ry * a0 + p.uy * b0) * r1, z + (p.rz * a0 + p.uz * b0) * r1,
                            x + (p.rx * a1 + p.ux * b1) * r1, y + (p.ry * a1 + p.uy * b1) * r1, z + (p.rz * a1 + p.uz * b1) * r1,
                            x + (p.rx * a1 + p.ux * b1) * r0, y + (p.ry * a1 + p.uy * b1) * r0, z + (p.rz * a1 + p.uz * b1) * r0, edge, core, core, edge);
                }
            }
            default -> { // SPECK
                float a = fade(t, 0.08f, 0.5f);
                p.glow(x, y, z, size * 1.8f, rgb, a * 0.4f);
                p.layer(1);
                p.sprite(x, y, z, size * 0.34f, size * 0.34f, 0.785f, argb(mix(rgb, 0xFFFFFF, 0.65f), a));
            }
        }
    }

    /** A cut: a thin crescent that is drawn from one end to the other and then fades. */
    private static void slash(Pen p, float x, float y, float z, float size, float rot, int rgb, float t) {
        float drawn = Math.min(1f, t / 0.3f);
        float a = t < 0.3f ? 1f : Math.max(0f, 1f - (t - 0.3f) / 0.7f);
        int n = 6;
        float span = 2.0f;
        float px = 0, py = 0, pw = 0;
        boolean has = false;
        float ax = p.rx, ay = p.ry, az = p.rz, bx = p.ux, by = p.uy, bz = p.uz;
        for (int k = 0; k <= n; k++) {
            float u = k / (float) n;
            if (u > drawn + 1e-4f) break;
            float ang = rot - span / 2 + span * u;
            float cx = (float) Math.cos(ang) * size, cy = (float) Math.sin(ang) * size;
            float w = (float) Math.sin(Math.PI * u) * size * 0.2f * (0.4f + 0.6f * a);
            if (has) {
                float ox0 = px * (1 - pw / size), oy0 = py * (1 - pw / size), ox1 = cx * (1 - w / size), oy1 = cy * (1 - w / size);
                int outer = argb(mix(rgb, 0xFFFFFF, 0.75f), a), inner = argb(rgb, a * 0.15f);
                p.quad(x + ax * ox0 + bx * oy0, y + ay * ox0 + by * oy0, z + az * ox0 + bz * oy0, x + ax * px + bx * py, y + ay * px + by * py, z + az * px + bz * py,
                        x + ax * cx + bx * cy, y + ay * cx + by * cy, z + az * cx + bz * cy, x + ax * ox1 + bx * oy1, y + ay * ox1 + by * oy1, z + az * ox1 + bz * oy1, inner, outer, outer, inner);
            }
            px = cx;
            py = cy;
            pw = w;
            has = true;
        }
    }

    /** A playing card that tumbles: a white face with its suit, a red back. */
    private static void card(Pen p, int i, float x, float y, float z, float size, float t) {
        float a = fade(t, 0.04f, 0.25f);
        double al = ROT[i], be = ROT[i] * 1.37 + (SEED[i] & 1023) * 0.01;
        float ax = (float) Math.cos(al), az = (float) Math.sin(al);
        float bx = (float) (-Math.sin(al) * Math.sin(be)), by = (float) Math.cos(be), bz = (float) (Math.cos(al) * Math.sin(be));
        // the card's normal a × b: its face looks along it
        float nx = -az * by, ny = az * bx - ax * bz, nz = ax * by;
        boolean face = nx * x + ny * y + nz * z < 0;
        float hw = size * 0.5f, hh = size * 0.72f;
        float lit = 0.72f + 0.28f * Math.abs(ny);
        if (face) {
            int suit = SEED[i] >>> 10 & 3;
            p.rect(x, y, z, ax, 0f, az, bx, by, bz, hw, hh, argb(mix(0x000000, 0xFAF6EE, lit), a));
            p.layer(1);
            int ink = suit < 2 ? 0xD4203A : 0x1C1C26;
            p.bitmap(x, y, z, ax, 0f, az, bx, by, bz, size * 0.13f, SUIT_RUNS[suit], argb(ink, a));
            // the corner marks
            p.rect(x - ax * hw * 0.68f + bx * hh * 0.74f, y + by * hh * 0.74f, z - az * hw * 0.68f + bz * hh * 0.74f, ax, 0f, az, bx, by, bz, size * 0.06f, size * 0.09f, argb(ink, a));
            p.rect(x + ax * hw * 0.68f - bx * hh * 0.74f, y - by * hh * 0.74f, z + az * hw * 0.68f - bz * hh * 0.74f, ax, 0f, az, bx, by, bz, size * 0.06f, size * 0.09f, argb(ink, a));
        } else {
            p.rect(x, y, z, ax, 0f, az, bx, by, bz, hw, hh, argb(mix(0x000000, 0xFAF6EE, lit), a));
            p.layer(1);
            p.rect(x, y, z, ax, 0f, az, bx, by, bz, hw * 0.84f, hh * 0.89f, argb(mix(0x000000, C0[i], lit), a));
            p.layer(2);
            p.rect(x, y, z, ax, 0f, az, bx, by, bz, hw * 0.4f, hh * 0.4f, argb(mix(0x000000, mix(C0[i], 0xFFFFFF, 0.55f), lit), a));
        }
    }

    /** A gold coin that spins round its upright axis and glints. */
    private static void coin(Pen p, int i, float x, float y, float z, float size, float t) {
        float a = fade(t, 0.04f, 0.3f);
        float turn = (float) Math.cos(ROT[i]);
        float w = Math.max(0.12f, Math.abs(turn));
        int rgb = C0[i];
        int rim = argb(mix(rgb, 0x4A2A00, 0.45f), a), fill = argb(mix(rgb, 0xFFFFFF, 0.25f * w), a);
        float r = size * 0.5f;
        octagon(p, x, y, z, r * w, r, rim);
        p.layer(1);
        octagon(p, x, y, z, r * w * 0.74f, r * 0.74f, fill);
        if (w > 0.75f) {
            p.layer(2);
            p.glow(x - p.rx * r * 0.2f + p.ux * r * 0.25f, y - p.ry * r * 0.2f + p.uy * r * 0.25f, z - p.rz * r * 0.2f + p.uz * r * 0.25f, r * 0.7f, 0xFFFFFF, a * (w - 0.75f) * 3.2f);
        }
    }

    /** An eight-sided disc facing the camera, rw × rh half-sizes, as three quads. */
    private static void octagon(Pen p, float x, float y, float z, float rw, float rh, int c) {
        float k = 0.4142f; // tan(22.5°)
        float rx = p.rx, ry = p.ry, rz = p.rz, ux = p.ux, uy = p.uy, uz = p.uz;
        // top, middle, bottom
        quadIn(p, x, y, z, rx, ry, rz, ux, uy, uz, -rw * k, rh, rw * k, rh, rw, rh * k, -rw, rh * k, c);
        quadIn(p, x, y, z, rx, ry, rz, ux, uy, uz, -rw, rh * k, rw, rh * k, rw, -rh * k, -rw, -rh * k, c);
        quadIn(p, x, y, z, rx, ry, rz, ux, uy, uz, -rw, -rh * k, rw, -rh * k, rw * k, -rh, -rw * k, -rh, c);
    }

    private static void quadIn(Pen p, float x, float y, float z, float ax, float ay, float az, float bx, float by, float bz,
                               float x0, float y0, float x1, float y1, float x2, float y2, float x3, float y3, int c) {
        p.quad(x + ax * x0 + bx * y0, y + ay * x0 + by * y0, z + az * x0 + bz * y0, x + ax * x1 + bx * y1, y + ay * x1 + by * y1, z + az * x1 + bz * y1,
                x + ax * x2 + bx * y2, y + ay * x2 + by * y2, z + az * x2 + bz * y2, x + ax * x3 + bx * y3, y + ay * x3 + by * y3, z + az * x3 + bz * y3, c, c, c, c);
    }

    /** A little zigzag of electricity that jumps to a new shape a few times in its short life. */
    private static void zap(Pen p, int i, float x, float y, float z, float size, int rgb, float t) {
        float a = fade(t, 0.05f, 0.5f);
        int frame = (int) (AGE[i] / 0.05f);
        float ang = ROT[i];
        float dx = (float) Math.cos(ang), dy = (float) Math.sin(ang);
        float lx = 0, ly = 0;
        int core = argb(mix(rgb, 0xFFFFFF, 0.8f), a);
        for (int k = 1; k <= 4; k++) {
            float along = size * k / 4f, off = (rnd(SEED[i] + frame * 31, k) - 0.5f) * size * 0.55f * (k == 4 ? 0.3f : 1f);
            float nx = dx * along - dy * off, ny = dy * along + dx * off;
            p.line(x + p.rx * lx + p.ux * ly, y + p.ry * lx + p.uy * ly, z + p.rz * lx + p.uz * ly, x + p.rx * nx + p.ux * ny, y + p.ry * nx + p.uy * ny, z + p.rz * nx + p.uz * ny, size * 0.09f, core);
            lx = nx;
            ly = ny;
        }
    }

    private static void burst(Pen p, int i) {
        float x = p.relX(BX[i]), y = p.relY(BY[i]), z = p.relZ(BZ[i]);
        if (x * x + y * y + z * z > (RANGE + 24) * (RANGE + 24)) return;
        float t = BAGE[i] / BLIFE[i];
        int rgb = BC0[i];
        p.layer(0);
        switch (BK[i]) {
            case BOLT -> bolt(p, i, x, y, z, t);
            case FLASH -> {
                float a = (1f - t) * (1f - t);
                p.glow(x, y, z, BSIZE[i] * (0.6f + 0.4f * t), rgb, a * 0.75f);
                p.layer(1);
                p.glow(x, y, z, BSIZE[i] * 0.35f, 0xFFFFFF, a * 0.8f);
            }
            case BEAM -> {
                float a = fade(t, 0.12f, 0.6f);
                float h = BSIZE[i] * (0.4f + 0.6f * Math.min(1f, t * 3f)), half = 0.55f * (1f - 0.5f * t);
                p.line(x, y, z, x, y + h, z, half, half * 0.35f, argb(rgb, a * 0.55f), rgb);
                p.layer(1);
                p.line(x, y, z, x, y + h * 0.85f, z, half * 0.28f, half * 0.08f, argb(mix(rgb, 0xFFFFFF, 0.7f), a * 0.8f), rgb);
            }
            default -> ringBurst(p, i, x, y, z, t);
        }
    }

    private static float easeOut(float t) {
        float u = 1f - Math.max(0f, Math.min(1f, t));
        return 1f - u * u * u;
    }

    private static void ringBurst(Pen p, int i, float x, float y, float z, float t) {
        int rgb = BC0[i], rgb2 = BC1[i];
        float size = BSIZE[i];
        float r = size * (0.18f + 0.82f * easeOut(t));
        float a = (1f - t) * (1f - t * 0.5f);
        float half = size * (0.05f + 0.1f * (1f - t));
        int seg = size > 2.5f ? 36 : 24;
        float gy = y + 0.02f;
        switch (BSTYLE[i]) {
            case RING_DOUBLE -> {
                p.ringOnGround(x, gy, z, r, half, argb(mix(rgb, 0xFFFFFF, 0.4f), a), seg);
                float t2 = Math.max(0f, t * 1.25f - 0.25f);
                if (t2 > 0f) p.ringOnGround(x, gy, z, size * 0.62f * (0.18f + 0.82f * easeOut(t2)), half * 0.8f, argb(rgb2, a * 0.85f), seg);
                p.band(x, gy, z, 0.01f, r, argb(rgb, a * 0.1f), rgb, seg, 0f, TAU);
            }
            case RING_SHOCK -> {
                p.ringOnGround(x, gy, z, r, half * 1.3f, argb(mix(rgb, 0xFFFFFF, 0.5f), a), seg);
                p.wall(x, gy, z, r, size * 0.22f * (1f - t), argb(rgb, a * 0.55f), seg);
                p.band(x, gy, z, r * 0.55f, r, rgb, argb(rgb2, a * 0.28f), seg, 0f, TAU);
            }
            case RING_RUNES -> {
                float turn = BAGE[i] * 1.6f + (BSEED[i] & 255) * 0.05f;
                float grow = 0.55f + 0.45f * easeOut(Math.min(1f, t * 2.2f));
                float rr = size * grow;
                float al = fade(t, 0.08f, 0.45f);
                int core = argb(mix(rgb, 0xFFFFFF, 0.35f), al), soft = argb(rgb2, al * 0.8f);
                p.ringOnGround(x, gy, z, rr, size * 0.035f, core, seg);
                p.ringOnGround(x, gy, z, rr * 0.78f, size * 0.022f, soft, seg);
                // rune marks between the two rings, turning
                for (int k = 0; k < 12; k++) {
                    float a0 = turn + k * TAU / 12f;
                    p.band(x, gy, z, rr * 0.82f, rr * 0.96f, soft, soft, 1, a0, a0 + (k % 3 == 0 ? 0.2f : 0.09f));
                }
                // two squares crossed inside (an eight-pointed figure – plain geometry), turning the other way
                p.layer(1);
                for (int k = 0; k < 8; k++) {
                    float a0 = -turn * 0.7f + k * TAU / 8f, a1 = a0 + TAU / 4f;
                    float sx = (float) Math.cos(a0) * rr * 0.78f, sz = (float) Math.sin(a0) * rr * 0.78f;
                    float ex = (float) Math.cos(a1) * rr * 0.78f, ez = (float) Math.sin(a1) * rr * 0.78f;
                    flatLine(p, x + sx, gy, z + sz, x + ex, gy, z + ez, size * 0.02f, soft);
                }
                p.layer(0);
                p.band(x, gy, z, 0.01f, rr, argb(rgb, al * 0.12f), argb(rgb, al * 0.04f), seg, 0f, TAU);
            }
            default -> {
                p.ringOnGround(x, gy, z, r, half, argb(mix(rgb, 0xFFFFFF, 0.4f), a), seg);
                p.band(x, gy, z, r * 0.5f, r, rgb, argb(rgb2, a * 0.22f), seg, 0f, TAU);
            }
        }
    }

    /** A thin line lying on the ground. */
    static void flatLine(Pen p, float ax, float ay, float az, float bx, float by, float bz, float half, int c) {
        float dx = bx - ax, dz = bz - az;
        float l = (float) Math.sqrt(dx * dx + dz * dz);
        if (l < 1e-5f) return;
        float sx = -dz / l * half, sz = dx / l * half;
        p.quad(ax - sx, ay, az - sz, ax + sx, ay, az + sz, bx + sx, by, bz + sz, bx - sx, by, bz - sz, c, c, c, c);
    }

    /** The lightning: a jagged line from the sky with two branches that jumps to a new shape while it flickers. */
    private static void bolt(Pen p, int i, float x, float y, float z, float t) {
        float age = BAGE[i];
        // two strikes and an afterglow
        float flick = age < 0.14f ? 1f : age < 0.2f ? 0.25f : age < 0.3f ? 0.9f : Math.max(0f, 1f - (t - 0.3f / BLIFE[i]) * 1.8f) * 0.6f;
        if (flick <= 0.01f) return;
        int frame = (int) (age / 0.07f);
        int seed = BSEED[i] + frame * 7919;
        float height = BSIZE[i];
        int rgb = BC0[i];
        int n = 10;
        float lx = x, ly = y + height, lz = z;
        // the top starts a little to the side, the last piece lands on the spot
        lx += (rnd(seed, 90) - 0.5f) * height * 0.25f;
        lz += (rnd(seed, 91) - 0.5f) * height * 0.25f;
        float sx0 = lx, sz0 = lz;
        for (int k = 1; k <= n; k++) {
            float u = k / (float) n;
            float jitter = k == n ? 0f : height * 0.07f;
            float nx = sx0 + (x - sx0) * u + (rnd(seed, k * 2) - 0.5f) * 2f * jitter;
            float nz = sz0 + (z - sz0) * u + (rnd(seed, k * 2 + 1) - 0.5f) * 2f * jitter;
            float ny = y + height * (1f - u);
            p.layer(0);
            p.line(lx, ly, lz, nx, ny, nz, 0.75f, argb(rgb, 0.3f * flick));
            p.layer(1);
            p.line(lx, ly, lz, nx, ny, nz, 0.2f, argb(mix(rgb, 0xFFFFFF, 0.85f), flick));
            // branches leave the bolt a third and two thirds of the way down
            if (k == 3 || k == 6) {
                float bx = nx, by = ny, bz = nz;
                float dirX = rnd(seed, 40 + k) - 0.5f, dirZ = rnd(seed, 50 + k) - 0.5f;
                for (int b = 1; b <= 3; b++) {
                    float ex = bx + dirX * height * 0.16f + (rnd(seed, 60 + k * 4 + b) - 0.5f) * height * 0.06f;
                    float ez = bz + dirZ * height * 0.16f + (rnd(seed, 70 + k * 4 + b) - 0.5f) * height * 0.06f;
                    float ey = by - height * 0.07f;
                    p.layer(0);
                    p.line(bx, by, bz, ex, ey, ez, 0.4f, 0.25f, argb(rgb, 0.22f * flick), argb(rgb, 0.1f * flick));
                    p.layer(1);
                    p.line(bx, by, bz, ex, ey, ez, 0.1f, 0.05f, argb(mix(rgb, 0xFFFFFF, 0.8f), flick * 0.9f), argb(0xFFFFFF, flick * 0.4f));
                    bx = ex;
                    by = ey;
                    bz = ez;
                }
            }
            lx = nx;
            ly = ny;
            lz = nz;
        }
        p.layer(0);
        p.glow(x, y + 0.4f, z, 3.2f, rgb, 0.45f * flick);
    }
}
