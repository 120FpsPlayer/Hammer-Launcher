package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.preview.FakePlatform;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The maps under the Nether's roof: the caves one can get to, never what is hidden in the rock (it was an x-ray once). */
class CaveSightTest {
    private static final int ROCK = 0x700200, DEBRIS = 0x191919, LAVA = 0xFF0000, SOUL = 0x664C33;

    /** A pretend Nether: rock everywhere, and what was dug or put into it. */
    private static final class Nether {
        final Map<Long, Integer> put = new HashMap<>();
        /** Every block the maps asked about. */
        final Map<Long, Integer> asked = new HashMap<>();
        boolean loaded = true;

        static long key(int x, int y, int z) {
            return (long) (x + 4096) << 40 | (long) (z + 4096) << 16 | y;
        }

        void box(int x0, int y0, int z0, int x1, int y1, int z1, int block) {
            for (int x = x0; x <= x1; x++) for (int y = y0; y <= y1; y++) for (int z = z0; z <= z1; z++) put.put(key(x, y, z), block);
        }

        void open(int x0, int y0, int z0, int x1, int y1, int z1) {
            box(x0, y0, z0, x1, y1, z1, Platform.OPEN);
        }

        void solid(int x, int y, int z, int color) {
            put.put(key(x, y, z), Platform.SOLID | color);
        }

        int at(int x, int y, int z) {
            if (!loaded || Math.abs(x) > 60 || Math.abs(z) > 60) return Platform.UNLOADED;
            int b = y < 0 ? Platform.SOLID : put.getOrDefault(key(x, y, z), y > 127 ? Platform.OPEN : Platform.SOLID | ROCK);
            asked.merge(key(x, y, z), 1, Integer::sum);
            return b;
        }
    }

    /** The cave the player stands in at (0, 60, 0): a hall with a hill, a low passage and a second hall behind it. */
    private static Nether cave() {
        Nether n = new Nether();
        n.open(-10, 60, -10, 10, 75, 10);
        n.solid(3, 59, 3, SOUL);                                     // a patch of soul sand in the floor
        for (int h = 0; h < 6; h++) n.box(5 + h, 60, -10, 5 + h, 60 + h, 10, Platform.SOLID | ROCK); // a slope up to y 65
        n.open(-20, 60, 0, -11, 61, 0);                              // a passage two blocks high
        n.open(-30, 55, -5, -21, 70, 5);                             // the second hall, its floor five blocks lower
        n.box(-30, 54, -5, -21, 54, 5, Platform.SOLID | LAVA);       // … a lake of lava, open to the air
        return n;
    }

    /** Everything hidden that the old map showed: ore at foot level, closed lava, a cave nobody found, a shaft under the floor. */
    private static void hide(Nether n) {
        for (int i = 0; i < 6; i++) n.solid(12 + 2 * i, 60, -8 + 3 * i, DEBRIS);
        n.solid(0, 58, 0, DEBRIS);                                   // right under the floor
        n.box(20, 58, 20, 26, 63, 26, Platform.SOLID | LAVA);        // a closed pocket of lava through the player's height
        n.open(20, 60, -30, 40, 66, -20);                            // a closed cave at the player's height
        n.solid(30, 59, -25, DEBRIS);
        n.open(-5, 20, -5, 5, 40, 5);                                // a cave below the floor
        n.open(-9, 78, -9, 9, 90, 9);                                // and one above the ceiling
    }

    private static CaveSight looked(Nether n, int x, int y, int z) {
        CaveSight s = new CaveSight(8, 48);
        s.look(n::at, "w", x, y, z, 1_000L, Long.MAX_VALUE / 4);
        return s;
    }

    private static long[] picture(CaveSight s) {
        long[] out = new long[101 * 101];
        for (int z = -50; z <= 50; z++) for (int x = -50; x <= 50; x++) out[(z + 50) * 101 + x + 50] = s.ground(x, z);
        return out;
    }

    private static int color(long ground) {
        return (int) ground & 0xFFFFFF;
    }

    private static int height(long ground) {
        return (int) (ground >> 32);
    }

    @Test
    void showsTheCaveOneIsIn() {
        CaveSight s = looked(cave(), 0, 60, 0);
        assertEquals(59, height(s.ground(0, 0)));
        assertEquals(ROCK, color(s.ground(0, 0)));
        assertEquals(SOUL, color(s.ground(3, 3)), "what the floor is made of is there to be seen");
        assertEquals(65, height(s.ground(10, 4)), "up the slope");
        assertEquals(59, height(s.ground(-15, 0)), "through the low passage");
        assertEquals(LAVA, color(s.ground(-25, 3)), "the lava lake of the next hall");
        assertEquals(54, height(s.ground(-25, 3)));
    }

    /** The heart of it: with and without everything that is hidden the picture is the same, to the last column. */
    @Test
    void whatIsHiddenChangesNothing() {
        long[] plain = picture(looked(cave(), 0, 60, 0));
        Nether full = cave();
        hide(full);
        CaveSight s = looked(full, 0, 60, 0);
        assertArrayEquals(plain, picture(s));
        for (int i = 0; i < 6; i++) assertEquals(CaveSight.NOTHING, s.ground(12 + 2 * i, -8 + 3 * i), "ancient debris in the rock");
        assertEquals(CaveSight.NOTHING, s.ground(23, 23), "a closed pocket of lava");
        assertEquals(CaveSight.NOTHING, s.ground(30, -25), "a cave nobody has found");
        assertTrue(s.searched(30, -25), "– and that is told apart from „not looked at yet”");
        for (long g : picture(s)) assertNotEquals(DEBRIS, g == CaveSight.NOTHING ? 0 : color(g));
        // not even asked: nothing two blocks deep in the rock, only what stands against the open air
        assertFalse(full.asked.containsKey(Nether.key(0, 58, 0)));
        assertFalse(full.asked.containsKey(Nether.key(23, 60, 23)));
        assertFalse(full.asked.containsKey(Nether.key(30, 60, -25)));
    }

    /** Off the ground (a slab, a carpet) the head counts; quite inside a block nothing is searched and what was there stays. */
    @Test
    void startsAtTheHead() {
        Nether n = cave();
        n.solid(0, 60, 0, SOUL);
        assertEquals(60, height(looked(n, 0, 60, 0).ground(0, 0)));
        CaveSight s = looked(cave(), 0, 60, 0);
        long[] before = picture(s);
        s.look(cave()::at, "w", 40, 60, 40, 2_000L, Long.MAX_VALUE / 4);
        assertArrayEquals(before, picture(s));
    }

    /** A hole in the roof (a way to the plain above it): from below it leads nowhere; on top the plain is the map. */
    @Test
    void doesNotLeaveThroughTheRoof() {
        Nether n = new Nether();
        n.open(-3, 110, -3, 3, 118, 3);
        n.open(0, 119, 0, 0, 127, 0);
        CaveSight below = looked(n, 0, 110, 0);
        assertEquals(109, height(below.ground(2, 2)));
        assertEquals(CaveSight.NOTHING, below.ground(20, 20));
        CaveSight above = looked(n, 10, 128, 10);
        assertEquals(127, height(above.ground(20, 20)));
    }

    @Test
    void digsOnAndForgetsAnotherWorld() {
        Nether n = cave();
        CaveSight s = looked(n, 0, 60, 0);
        assertEquals(CaveSight.NOTHING, s.ground(0, 12));
        n.open(0, 60, 11, 0, 61, 14); // the player digs a tunnel: the small search has it a second later
        s.look(n::at, "w", 0, 60, 9, 2_100L, Long.MAX_VALUE / 4);
        assertEquals(59, height(s.ground(0, 12)));
        Nether other = new Nether();
        other.open(0, 60, 0, 1, 61, 1);
        s.look(other::at, "another", 0, 60, 0, 2_200L, Long.MAX_VALUE / 4);
        assertEquals(CaveSight.NOTHING, s.ground(5, 5));
        assertEquals(59, height(s.ground(1, 1)));
    }

    /** The search is made in small pieces: a frame does not wait for it, and the last picture stays meanwhile. */
    /** A chunk that has just come is all air for a moment: no hole stays on the map where the search went through it then. */
    @Test
    void anEmptyChunkIsLookedAtAgain() {
        Nether n = cave();
        CaveSight s = new CaveSight(8, 48);
        CaveSight.Blocks early = (x, y, z) -> x < -20 ? Platform.OPEN : n.at(x, y, z);
        s.look(early, "w", 0, 60, 0, 1_000L, Long.MAX_VALUE / 4);
        assertEquals(CaveSight.NOTHING, s.ground(-25, 0), "nothing is known of it yet");
        assertNotEquals(CaveSight.NOTHING, s.ground(-15, 0));
        s.look(n::at, "w", 0, 60, 0, 2_000L, Long.MAX_VALUE / 4);
        assertEquals(CaveSight.NOTHING, s.ground(-25, 0));
        s.look(n::at, "w", 0, 60, 0, 2_600L, Long.MAX_VALUE / 4); // (not only after a quarter of a minute)
        assertEquals(LAVA, color(s.ground(-25, 0)));
        assertEquals(54, height(s.ground(-25, 0)));
        // a real void: asked a few times more, then as seldom as ever
        int[] asked = {0};
        CaveSight.Blocks empty = (x, y, z) -> {
            asked[0]++;
            return x < -20 ? Platform.OPEN : n.at(x, y, z);
        };
        CaveSight v = new CaveSight(8, 48);
        for (long t = 1_000L; t < 14_000L; t += 100) v.look(empty, "w", 0, 60, 0, t, Long.MAX_VALUE / 4);
        int before = asked[0];
        for (int i = 0; i < 9; i++) v.look(empty, "w", 0, 60, 0, 14_000L + i * 100, Long.MAX_VALUE / 4);
        assertTrue(asked[0] - before < before / 4, "the wide search rests: " + (asked[0] - before) + " of " + before);
    }

    @Test
    void goesOnBitByBit() {
        Nether n = cave();
        CaveSight s = new CaveSight(8, 48);
        int looks = 0;
        while (!s.searched(0, 0) && looks < 100_000) {
            s.look(n::at, "w", 0, 60, 0, 1_000L, 0);
            looks++;
        }
        assertTrue(looks > 5 && looks < 100_000, "steps: " + looks);
        long[] whole = picture(s);
        assertArrayEquals(picture(looked(cave(), 0, 60, 0)), whole);
        s.look(n::at, "w", 0, 60, 0, 60_000L, 0); // begins again
        assertArrayEquals(whole, picture(s));
    }

    /** The world map: the same rule in its tiles; what was seen once stays when the player goes down to another floor. */
    @Test
    void theWorldMapFollows(@TempDir Path dir) throws Exception {
        Path old = dir.resolve("hammerclient").resolve("worldmap").resolve("srv-12345678").resolve(WorldMap.folder("minecraft:the_nether_cave"));
        Path plain = old.resolveSibling(WorldMap.folder("minecraft:the_nether"));
        Files.createDirectories(old);
        Files.createDirectories(plain);
        Files.write(old.resolve("0_0.bin"), new byte[] {1, 2, 3});
        Files.write(plain.resolve("0_0.bin"), new byte[] {1, 2, 3});
        WorldMap.dropOldCaves(dir.resolve("hammerclient").resolve("worldmap"));
        assertFalse(Files.exists(old), "the pieces saved by the versions that looked into the rock go away");
        assertTrue(Files.exists(plain.resolve("0_0.bin")), "nothing else does");

        FakePlatform p = new FakePlatform(dir);
        Nether n = cave();
        hide(n);
        p.land = n::at;
        p.dimension = "minecraft:the_nether";
        p.worldKey = "cave-sight-test";
        p.px = 0.5;
        p.py = 60;
        p.pz = 0.5;
        WorldMap.init(dir);
        long until = System.currentTimeMillis() + 15_000; // (a chunk is copied again after a second)
        while (System.currentTimeMillis() < until && (WorldMap.heightAt(0, 0) == Integer.MIN_VALUE || WorldMap.heightAt(-25, 3) == Integer.MIN_VALUE)) WorldMap.frame(p, true);
        assertEquals(59, WorldMap.heightAt(0, 0));
        assertEquals(54, WorldMap.heightAt(-25, 3));
        assertEquals(Integer.MIN_VALUE, WorldMap.heightAt(23, 23));
        assertEquals(Integer.MIN_VALUE, WorldMap.heightAt(30, -25));
        WorldMap.Tile t = WorldMap.tile(0, 0, false);
        for (int px : WorldMap.pixels(t)) {
            int most = Math.max(px >> 16 & 0xFF, Math.max(px >> 8 & 0xFF, px & 0xFF));
            assertTrue(px == 0 || most > 0x30, "a black square (ancient debris) on the map");
        }
    }

    /** What is written in the background can be read again. */
    @Test
    void tilesComeBackFromDisk() {
        WorldMap.Tile t = new WorldMap.Tile(3, -4);
        t.low[17] = 0x123456;
        t.height[17] = 77;
        WorldMap.Tile back = WorldMap.decode(WorldMap.encode(t.low, t.height), 3, -4);
        assertArrayEquals(t.low, back.low);
        assertArrayEquals(t.height, back.height);
        assertTrue(back.known());
    }
}
