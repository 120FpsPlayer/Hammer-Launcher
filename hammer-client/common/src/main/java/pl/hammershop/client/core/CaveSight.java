package pl.hammershop.client.core;

import pl.hammershop.client.api.Platform;

import java.util.Arrays;

/**
 * What the maps may show under the Nether's roof: the floor of the caves the player is really in, and nothing else.
 * <p>
 * The maps used to read "the block at the player's height" in every column, also deep inside the rock – so ancient
 * debris, closed lava pockets and caves nobody had found lay open on the map: an x-ray. Here a column is only looked at
 * when it can be reached from the player through open air: a search spreads from the player's head from column to column
 * (over a hill, under a low ceiling), and in each column it goes down to the first thing that stops it. Rock is never
 * asked what it is made of – a column that was not reached has no colour, whether it is solid or hides a cave.
 * <p>
 * Two searches run a little in every frame: a small one that keeps up with digging and opened doors, and one as wide as
 * the map. The finished picture of each stays until the next one is ready, so the maps never blink. Only for the
 * render thread.
 */
public final class CaveSight {
    /** A column that was not reached (or not yet). */
    static final long NOTHING = Long.MIN_VALUE;
    /** How far the wide search goes: as far as the world map reads (12 chunks and the one the player stands in). */
    static final int FAR = 208;
    /** The small search that is made again all the time. */
    static final int NEAR = 24;
    /** So far up it follows a slope or a wall when the next column is solid at the height it came from. */
    static final int CLIMB = 16;
    /** The Nether's roof: from below the search does not get out through a hole in it (the plain on top would take the caves' place). */
    static final int ROOF = 127;
    /** So far down it looks for the ground. */
    static final int DEPTH = 96;
    /** A column the search went through without finding any ground: the void – or a chunk that has come but is still empty for a moment. */
    private static final int BOTTOMLESS = WorldMap.UNKNOWN + 1;
    /** Something was still missing (that, or a chunk that has not come yet): looked at again this soon, so many times from one place. */
    private static final long AGAIN_MS = 1_500L;
    private static final int AGAIN = 4;
    /** How long the searches may take per call. */
    private static final long BUDGET_NS = 500_000L;

    /** The blocks of the world, as {@link Platform#block} gives them (a test brings its own). */
    interface Blocks {
        int at(int x, int y, int z);
    }

    private static final CaveSight SHARED = new CaveSight(NEAR, FAR);

    private final Search near;
    private final Search far;
    private String world = "";

    CaveSight(int near, int far) {
        this.near = new Search(near, 1_000L, 2, 2);
        this.far = new Search(far, 15_000L, 16, 4);
    }

    /** The one both maps read. `world` = world and dimension: another one starts from nothing. */
    public static CaveSight shared() {
        return SHARED;
    }

    /** Called by the map that is on, once per frame while the player is under the roof: goes on with the searches. */
    public void look(Platform p, String world, double x, double y, double z) {
        look(p::block, world, (int) Math.floor(x), (int) Math.floor(y), (int) Math.floor(z), System.currentTimeMillis(), BUDGET_NS);
    }

    void look(Blocks blocks, String world, int x, int y, int z, long now, long budget) {
        if (!world.equals(this.world)) {
            this.world = world;
            near.forget();
            far.forget();
        }
        long until = System.nanoTime() + budget;
        if (near.due(x, y, z, now)) near.start(blocks, x, y, z, now);
        near.go(blocks, until);
        if (far.due(x, y, z, now)) far.start(blocks, x, y, z, now);
        far.go(blocks, until);
    }

    /** The ground of the cave at column (x, z), packed like {@link Platform#surface} – {@link Long#MIN_VALUE} when it was not reached. */
    public long ground(int x, int z) {
        long s = near.making.at(x, z);
        if (s == NOTHING) s = near.done.at(x, z);
        if (s == NOTHING) s = far.making.at(x, z);
        return s != NOTHING ? s : far.done.at(x, z);
    }

    /** Whether the whole neighbourhood was searched: a column without a ground is then rock (or something behind rock – nobody tells). */
    public boolean searched(int x, int z) {
        return far.done.inside(x, z);
    }

    /** One finished or growing picture: a square of columns round (cx, cz). */
    private static final class Picture {
        final int r;
        final int w;
        int cx;
        int cz;
        boolean used;
        int[] low;
        short[] height;

        Picture(int r) {
            this.r = r;
            this.w = 2 * r + 1;
        }

        void begin(int cx, int cz) {
            if (low == null) {
                low = new int[w * w];
                height = new short[w * w];
            }
            Arrays.fill(low, WorldMap.UNKNOWN);
            this.cx = cx;
            this.cz = cz;
            used = true;
        }

        boolean inside(int x, int z) {
            return used && Math.abs(x - cx) <= r && Math.abs(z - cz) <= r;
        }

        int index(int x, int z) {
            return (z - cz + r) * w + x - cx + r;
        }

        long at(int x, int z) {
            if (!inside(x, z)) return NOTHING;
            int i = index(x, z);
            return low[i] == WorldMap.UNKNOWN || low[i] == BOTTOMLESS ? NOTHING : (long) height[i] << 32 | (low[i] & 0xFFFFFFFFL);
        }
    }

    private static final class Search {
        final int r;
        final long every;
        final int moved;
        final int climbed;
        Picture making;
        Picture done;
        /** The height a column was reached at (its cells from there down to the ground are open). */
        private short[] level;
        private int[] queue;
        private int head;
        private int tail;
        private boolean running;
        private int px, py, pz;
        private int top;
        private long startedAt;
        private boolean gaps;
        private int again;

        Search(int r, long every, int moved, int climbed) {
            this.r = r;
            this.every = every;
            this.moved = moved;
            this.climbed = climbed;
            making = new Picture(r);
            done = new Picture(r);
        }

        void forget() {
            making.used = done.used = false;
            running = false;
            startedAt = 0;
        }

        /** Time for a new search: none yet, the player went on, or the blocks may have changed meanwhile. */
        boolean due(int x, int y, int z, long now) {
            if (startedAt == 0) return true;
            int far = Math.max(Math.abs(x - px), Math.abs(z - pz));
            if (running) return far > r / 2; // (teleported: what is being searched is of no use)
            return far >= moved || Math.abs(y - py) >= climbed || now - startedAt >= (gaps && again < AGAIN ? Math.min(AGAIN_MS, every) : every) || now < startedAt;
        }

        void start(Blocks blocks, int x, int y, int z, long now) {
            // the head's height first: the feet may stand in a slab or on a carpet
            int from = Integer.MIN_VALUE;
            for (int up : new int[] {1, 0, 2}) {
                if (from == Integer.MIN_VALUE && blocks.at(x, y + up, z) == Platform.OPEN) from = y + up;
            }
            again = gaps && x == px && y == py && z == pz ? again + 1 : 0;
            gaps = false;
            px = x;
            py = y;
            pz = z;
            startedAt = now;
            if (from == Integer.MIN_VALUE) return; // (inside a block: what was seen before stays)
            making.begin(x, z);
            if (level == null) {
                level = new short[making.w * making.w];
                queue = new int[making.w * making.w];
            }
            head = tail = 0;
            running = true;
            top = from <= ROOF ? ROOF : Integer.MAX_VALUE;
            reach(blocks, x, z, from);
        }

        /** Goes on from where it stopped, until the time is up. */
        void go(Blocks blocks, long until) {
            if (!running) return;
            Picture p = making;
            while (head < tail) {
                int i = queue[head++];
                int x = i % p.w - r + p.cx;
                int z = i / p.w - r + p.cz;
                step(blocks, x, z, i, x + 1, z);
                step(blocks, x, z, i, x - 1, z);
                step(blocks, x, z, i, x, z + 1);
                step(blocks, x, z, i, x, z - 1);
                if ((head & 7) == 0 && System.nanoTime() >= until) return;
            }
            running = false;
            making = done;
            done = p;
            making.used = false;
        }

        /** From the reached column (x, z) to the one beside it: through any cell that is open in both. */
        private void step(Blocks blocks, int x, int z, int i, int nx, int nz) {
            if (!making.inside(nx, nz)) return;
            if (making.low[making.index(nx, nz)] != WorldMap.UNKNOWN) return;
            int from = level[i];
            int at = blocks.at(nx, from, nz);
            if (at == Platform.OPEN) {
                reach(blocks, nx, nz, from);
                return;
            }
            if (at == Platform.UNLOADED) {
                gaps = true;
                return;
            }
            // a lower ceiling: the highest opening above this column's ground
            for (int y = from - 1; y > making.height[i]; y--) {
                if (blocks.at(nx, y, nz) == Platform.OPEN) {
                    reach(blocks, nx, nz, y);
                    return;
                }
            }
            // a slope: up along the open cells of this column until the next one opens
            for (int y = from + 1; y <= from + CLIMB && y <= top; y++) {
                if (blocks.at(x, y, z) != Platform.OPEN) return;
                if (blocks.at(nx, y, nz) == Platform.OPEN) {
                    reach(blocks, nx, nz, y);
                    return;
                }
            }
        }

        /** Column (x, z) is open at height y: its ground is the first thing below that is not. */
        private void reach(Blocks blocks, int x, int z, int y) {
            int i = making.index(x, z);
            int low = BOTTOMLESS;
            int ground = y;
            for (int n = 0; n < DEPTH; n++) {
                int b = blocks.at(x, --ground, z);
                if (b == Platform.OPEN) continue;
                if (b != Platform.UNLOADED) low = b & ~Platform.SOLID;
                break;
            }
            if (low == BOTTOMLESS) gaps = true;
            making.low[i] = low;
            making.height[i] = (short) Math.max(Short.MIN_VALUE, Math.min(Short.MAX_VALUE, ground));
            level[i] = (short) y;
            queue[tail++] = i;
        }
    }
}
