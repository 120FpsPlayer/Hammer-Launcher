package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The landing wave, the ambient particles, the block animations and the sky's drawing order. */
class WorldEffectsTest {
    private record Spawned(String type, double x, double y, double z, double vx, double vy, double vz) {
    }

    @Test
    void landingCountsTheFallFromTheHighestPoint() {
        Landing l = new Landing();
        assertEquals(0, l.tick(true, false, 64), 1e-9);
        assertEquals(0, l.tick(false, false, 65), 1e-9);
        assertEquals(0, l.tick(false, false, 67), 1e-9);
        assertEquals(0, l.tick(false, false, 62), 1e-9);
        assertEquals(7, l.tick(true, false, 60), 1e-9, "from 67 down to 60");
        assertEquals(0, l.tick(true, false, 60), 1e-9, "standing is no landing");
        // flying, swimming, gliding: the fall starts again from where that ends
        l.tick(false, false, 80);
        l.tick(false, true, 75);
        l.tick(false, false, 70);
        assertEquals(1, l.tick(true, false, 69), 1e-9);
    }

    @Test
    void theWaveRunsOutwardInARing() {
        for (int style = 0; style < Landing.STYLES.length; style++) {
            List<Spawned> out = new ArrayList<>();
            Landing.wave(style, 6, 10.5, 64, -3.5, new Random(1), (t, x, y, z, c, s, vx, vy, vz) -> out.add(new Spawned(t, x, y, z, vx, vy, vz)));
            assertTrue(out.size() >= 20, Landing.STYLES[style]);
            double sx = 0, sz = 0;
            for (Spawned p : out) {
                double dx = p.x - 10.5, dz = p.z + 3.5;
                assertEquals(0.35, Math.hypot(dx, dz), 1e-6, "on a ring around the feet");
                if (p.vx != 0 || p.vz != 0) assertTrue(dx * p.vx + dz * p.vz > 0, "outward");
                sx += dx;
                sz += dz;
            }
            assertEquals(0, sx / out.size(), 0.1, "all round");
            assertEquals(0, sz / out.size(), 0.1, "all round");
        }
        List<Spawned> small = new ArrayList<>(), big = new ArrayList<>();
        Landing.wave(0, 2, 0, 0, 0, new Random(1), (t, x, y, z, c, s, vx, vy, vz) -> small.add(new Spawned(t, x, y, z, vx, vy, vz)));
        Landing.wave(0, 20, 0, 0, 0, new Random(1), (t, x, y, z, c, s, vx, vy, vz) -> big.add(new Spawned(t, x, y, z, vx, vy, vz)));
        assertTrue(big.size() > small.size(), "a bigger fall, a bigger wave");
        assertTrue(small.stream().anyMatch(p -> p.type.equals("ground")), "bits of the ground under the feet");
    }

    @Test
    void ambienceFollowsTheTimeOfDayAndStaysNearby() {
        assertEquals(AmbientParticles.FIREFLIES, AmbientParticles.resolve(AmbientParticles.AUTO, true, true, false));
        assertEquals(AmbientParticles.MOTES, AmbientParticles.resolve(AmbientParticles.AUTO, true, false, false));
        assertEquals(-1, AmbientParticles.resolve(AmbientParticles.AUTO, true, true, true), "nothing in the rain");
        assertEquals(-1, AmbientParticles.resolve(AmbientParticles.AUTO, false, true, false), "nothing in the Nether");
        assertEquals(AmbientParticles.SNOW, AmbientParticles.resolve(AmbientParticles.SNOW, false, true, true));
        for (int kind = 1; kind < AmbientParticles.MODES.length; kind++) {
            List<Spawned> out = new ArrayList<>();
            Random rnd = new Random(kind);
            for (int t = 0; t < 200; t++) AmbientParticles.tick(kind, 1f, 100, 70, 100, rnd, (ty, x, y, z, c, s, vx, vy, vz) -> out.add(new Spawned(ty, x, y, z, vx, vy, vz)));
            assertFalse(out.isEmpty(), AmbientParticles.MODES[kind]);
            for (Spawned p : out) {
                assertTrue(Math.abs(p.x - 100) <= 12 && Math.abs(p.z - 100) <= 12, "near the player");
                assertTrue(p.y >= 68 && p.y <= 81, "around the eyes or above " + p.y);
            }
            List<Spawned> dense = new ArrayList<>();
            Random rnd2 = new Random(kind);
            for (int t = 0; t < 200; t++) AmbientParticles.tick(kind, 3f, 100, 70, 100, rnd2, (ty, x, y, z, c, s, vx, vy, vz) -> dense.add(new Spawned(ty, x, y, z, vx, vy, vz)));
            assertTrue(dense.size() > out.size() * 2, "the amount slider works");
        }
        assertTrue(AmbientParticles.outdoor("firefly") && AmbientParticles.outdoor("snowflake"));
        assertFalse(AmbientParticles.outdoor("end_rod"), "magic also in a cave");
    }

    @Test
    void blockAnimationsShrinkFadeAndEnd() {
        BlockFx.clear();
        float[] xyz = new float[24 * 24 * 3];
        int[] argb = new int[24 * 24];
        float[] lines = new float[24 * 12 * 6];
        int[] colors = new int[24 * 12];
        BlockFx.broke(10, 64, 10, 0x7F7F7F, 1000);
        assertTrue(BlockFx.active(1000, 1f));
        assertEquals(24, BlockFx.quads(1000, 1f, 10.5, 64.5, 10.5, xyz, argb), "a cube: 6 faces × 4");
        float start = maxAbs(xyz, 24);
        assertEquals(0.5f, start, 1e-4f, "the whole block around its middle (relative to the camera)");
        int alphaStart = argb[4] >>> 24;
        BlockFx.quads(1250, 1f, 10.5, 64.5, 10.5, xyz, argb);
        assertTrue(maxAbs(xyz, 24) < start, "shrinks");
        assertTrue((argb[4] >>> 24) < alphaStart, "fades");
        assertEquals(12, BlockFx.lines(1100, 1f, 10.5, 64.5, 10.5, lines, colors), "12 edges");
        assertFalse(BlockFx.active(2000, 1f), "over after a moment");
        // a placed block: its outline grows out of it
        BlockFx.placed(0, 0, 0, 0x00AA00, 5000);
        BlockFx.lines(5000, 1f, 0.5, 0.5, 0.5, lines, colors);
        float early = maxAbs(lines, 72);
        BlockFx.lines(5300, 1f, 0.5, 0.5, 0.5, lines, colors);
        assertTrue(maxAbs(lines, 72) > early, "springs out");
        assertTrue(BlockFx.active(5100, 2f) && !BlockFx.active(5300, 2f), "the speed slider makes it shorter");
        // never more than a handful at once
        for (int i = 0; i < 100; i++) BlockFx.broke(i, 0, 0, 0xFFFFFF, 9000);
        assertEquals(24 * 24, BlockFx.quads(9000, 1f, 0, 0, 0, xyz, argb));
        BlockFx.clear();
    }

    private static float maxAbs(float[] a, int n) {
        float m = 0;
        for (int i = 0; i < n; i++) m = Math.max(m, Math.abs(a[i]));
        return m;
    }

    @Test
    void skyQuadsSortInTheOrderTheyAreWritten() {
        // the game sorts translucent quads by the distance of the middle of their vertices 0 and 2, farthest first
        Skies.Frame f = new Skies.Frame();
        for (String id : Skies.IDS) {
            for (float time : new float[]{0f, 0.3f, 0.5f}) {
                if (!Skies.frame(id, 12.5, time, 0f, true, f)) continue;
                double last = Double.MAX_VALUE;
                for (int q = 0; q + 3 < f.vertices; q += 4) {
                    double mx = (f.xyz[q * 3] + f.xyz[(q + 2) * 3]) / 2, my = (f.xyz[q * 3 + 1] + f.xyz[(q + 2) * 3 + 1]) / 2, mz = (f.xyz[q * 3 + 2] + f.xyz[(q + 2) * 3 + 2]) / 2;
                    double d = Math.sqrt(mx * mx + my * my + mz * mz);
                    assertTrue(d < last, id + " quad " + q / 4 + " sorts behind the one before it");
                    last = d;
                }
            }
        }
    }
}
