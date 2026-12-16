package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;

import java.lang.management.ManagementFactory;
import java.util.Arrays;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

/** „Mokry świat”: how fast the ground gets wet and dries, where puddles lie, and what one frame may cost. */
class WetTest {
    /** Level ground everywhere round (0, 64, 0), as far as the high quality looks. */
    private static Wet.Ground flatGround() {
        Wet.Ground g = new Wet.Ground();
        int r = Wet.RADIUS[Wet.HIGH];
        for (int z = -r; z <= r; z++) for (int x = -r; x <= r; x++) assertTrue(g.add(x, 64f, z, true));
        return g;
    }

    @Test
    void itGetsWetInTheRainAndDriesSlowly() {
        float wet = 0;
        int seconds = 0;
        while (wet < 1f && seconds < 1000) {
            wet = Wet.step(wet, 1f, 1f);
            seconds++;
        }
        assertEquals(Wet.WET_SECONDS, seconds, 1, "full rain wets it in about 20 s");
        int drying = 0;
        while (wet > 0f && drying < 10_000) {
            wet = Wet.step(wet, 0f, 1f);
            drying++;
        }
        assertEquals(Wet.DRY_SECONDS, drying, 1, "it dries in about two and a half minutes");
        assertTrue(drying > seconds * 5, "drying is much slower than getting wet");
        // a light drizzle wets slower, a pause or a lag spike never jumps
        assertTrue(Wet.step(0f, 0.5f, 1f) < Wet.step(0f, 1f, 1f));
        assertEquals(Wet.step(0f, 1f, 1f), Wet.step(0f, 1f, 30f), "a long pause counts as one second at most");
        assertEquals(0.5f, Wet.step(0.5f, 1f, 0f));
        assertEquals(0f, Wet.step(Float.NaN, 1f, 1f));
    }

    @Test
    void puddlesAreSteadyAndAsManyAsWanted() {
        int none = 0, some = 0, all = 0;
        for (int x = -100; x < 100; x++) {
            for (int z = -100; z < 100; z++) {
                float p = Wet.puddle(x, z, 0.5f);
                assertEquals(p, Wet.puddle(x, z, 0.5f), "the same block, the same puddle");
                if (p > 0) {
                    some++;
                    assertTrue(p >= 0.55f && p <= 1f);
                }
                if (Wet.puddle(x, z, 0f) > 0) none++;
                if (Wet.puddle(x, z, 1f) > 0) all++;
            }
        }
        assertEquals(0, none, "„Kałuże” at 0 %: none");
        assertEquals(0.275, some / 40_000.0, 0.02, "50 % → over a quarter of the level blocks");
        assertEquals(0.55, all / 40_000.0, 0.02, "at most 55 %");
    }

    @Test
    void aFrameStaysInItsBudgetAroundTheCamera() {
        Wet.Ground g = flatGround();
        Wet.Frame f = new Wet.Frame();
        for (int q = Wet.LOW; q <= Wet.HIGH; q++) {
            int v = Wet.build(f, g, 0.5, 66.62, 0.5, 1f, 1f, 12.5, 1f, 1f, 1f, q, 0x203060, 0x8090B0);
            assertTrue(v > 0 && v <= Wet.BUDGET, "q" + q + ": " + v);
            assertEquals(0, v % 4, "whole quads");
            for (int i = 0; i < v; i++) {
                float x = f.xyz[i * 3], y = f.xyz[i * 3 + 1], z = f.xyz[i * 3 + 2];
                assertTrue(Math.hypot(x, z) <= Wet.RADIUS[q] + 1.5, "q" + q + ": within its circle");
                assertTrue(y < -2.5f && y > -2.7f, "a hair above the ground: " + y);
            }
        }
        int low = Wet.build(f, g, 0.5, 66.62, 0.5, 1f, 1f, 12.5, 1f, 1f, 1f, Wet.LOW, 0, 0);
        int high = Wet.build(f, g, 0.5, 66.62, 0.5, 1f, 1f, 12.5, 1f, 1f, 1f, Wet.HIGH, 0, 0);
        assertTrue(low * 3 < high, "the low quality is much cheaper");
    }

    @Test
    void ringsOnlyInTheRainAndPuddlesOnlyWhenWet() {
        Wet.Ground g = flatGround();
        Wet.Frame f = new Wet.Frame();
        int raining = Wet.build(f, g, 0.5, 66.62, 0.5, 1f, 1f, 12.5, 1f, 1f, 1f, Wet.HIGH, 0, 0);
        int after = Wet.build(f, g, 0.5, 66.62, 0.5, 1f, 0f, 12.5, 1f, 1f, 1f, Wet.HIGH, 0, 0);
        int noRings = Wet.build(f, g, 0.5, 66.62, 0.5, 1f, 1f, 12.5, 1f, 1f, 0f, Wet.HIGH, 0, 0);
        assertTrue(after < raining, "the rings stop with the rain");
        assertEquals(after, noRings, "„Kręgi” at 0 %: none");
        int damp = Wet.build(f, g, 0.5, 66.62, 0.5, 0.2f, 0f, 12.5, 1f, 1f, 1f, Wet.HIGH, 0, 0);
        int flatOnly = Wet.build(f, g, 0.5, 66.62, 0.5, 1f, 0f, 12.5, 1f, 0f, 1f, Wet.HIGH, 0, 0);
        assertEquals(flatOnly, damp, "a damp ground has no puddles yet");
        assertEquals(0, Wet.build(f, g, 0.5, 66.62, 0.5, 0f, 1f, 12.5, 1f, 1f, 1f, Wet.HIGH, 0, 0), "dry: nothing");
        assertEquals(0, Wet.build(f, g, 0.5, 66.62, 0.5, 1f, 1f, 12.5, 0f, 1f, 1f, Wet.HIGH, 0, 0), "„Mokrość” at 0 %: nothing");
        // only the ground below the eye
        assertEquals(0, Wet.build(f, g, 0.5, 60, 0.5, 1f, 1f, 12.5, 1f, 1f, 1f, Wet.HIGH, 0, 0));
    }

    @Test
    void everyQuadFacesUpLikeTheTopOfABlock() {
        // the game draws these quads one-sided: each must go round like a block's top face seen from above
        // ((x0, z0), (x0, z1), (x1, z1), (x1, z0)), or it is not drawn at all
        Wet.Ground g = flatGround();
        Wet.Frame f = new Wet.Frame();
        for (int q = Wet.LOW; q <= Wet.HIGH; q++) {
            for (double t = 0; t < 3; t += 0.37) {
                int v = Wet.build(f, g, 0.5, 66.62, 0.5, 1f, 1f, t, 1f, 1f, 1f, q, 0x203060, 0xA0B0C0);
                assertTrue(v > 0 && v % 4 == 0);
                for (int i = 0; i < v; i += 4) {
                    double area = 0;
                    for (int k = 0; k < 4; k++) {
                        int a = (i + k) * 3, b = (i + (k + 1) % 4) * 3;
                        area += f.xyz[a] * f.xyz[b + 2] - f.xyz[b] * f.xyz[a + 2];
                    }
                    assertTrue(area <= 1e-6, "quad " + i / 4 + " faces down (quality " + q + ")");
                }
            }
        }
    }

    @Test
    void theSkyIsSeenAlongTheGroundNotStraightDown() {
        assertTrue(Wet.fresnel(0, -1, 0) < 0.06f, "looking straight down: almost no mirror");
        assertTrue(Wet.fresnel(10, -0.3, 0) > 0.8f, "along the ground: the sky");
        assertTrue(Wet.fresnel(3, -1, 0) < Wet.fresnel(6, -1, 0));
        assertEquals(0x203060, Wet.reflection(0f, 0x203060, 0x203060));
        assertEquals(0xA0B0C0, Wet.reflection(1f, 0x203060, 0xA0B0C0), "along the ground: the horizon");
    }

    @Test
    void theSameMomentIsTheSameFrameAndNothingIsAllocated() {
        Wet.Ground g = flatGround();
        Wet.Frame a = new Wet.Frame(), b = new Wet.Frame();
        Wet.build(a, g, 0.3, 66.62, -0.2, 0.9f, 0.8f, 77.7, 0.8f, 0.6f, 0.8f, Wet.HIGH, 0x203060, 0x8090B0);
        Wet.build(b, g, 9, 70, 9, 0.2f, 0f, 1.0, 1f, 1f, 1f, Wet.LOW, 0, 0);
        Wet.build(b, g, 0.3, 66.62, -0.2, 0.9f, 0.8f, 77.7, 0.8f, 0.6f, 0.8f, Wet.HIGH, 0x203060, 0x8090B0);
        assertEquals(a.vertices, b.vertices);
        assertArrayEquals(Arrays.copyOf(a.argb, a.vertices), Arrays.copyOf(b.argb, b.vertices));
        assertArrayEquals(Arrays.copyOf(a.xyz, a.vertices * 3), Arrays.copyOf(b.xyz, b.vertices * 3));

        assumeTrue(ManagementFactory.getThreadMXBean() instanceof com.sun.management.ThreadMXBean, "this JVM counts no allocations");
        com.sun.management.ThreadMXBean bean = (com.sun.management.ThreadMXBean) ManagementFactory.getThreadMXBean();
        assumeTrue(bean.isThreadAllocatedMemorySupported() && bean.isThreadAllocatedMemoryEnabled());
        long thread = Thread.currentThread().getId();
        for (int i = 0; i < 100; i++) Wet.build(a, g, i * 0.01, 66.62, 0, 1f, 1f, i / 60.0, 1f, 1f, 1f, Wet.HIGH, 0x203060, 0x8090B0);
        long before = bean.getThreadAllocatedBytes(thread);
        for (int i = 0; i < 100; i++) Wet.build(a, g, i * 0.01, 66.62, 0, 1f, 1f, i / 60.0, 1f, 1f, 1f, Wet.HIGH, 0x203060, 0x8090B0);
        long bytes = bean.getThreadAllocatedBytes(thread) - before;
        assertTrue(bytes <= 100 * 16L, bytes / 100 + " bytes a frame");
    }
}
