package pl.hammershop.client.core;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The „Efekty” engine: kill detection, bounded pools, quads that face the camera, the sword trail and the grid. */
class FxTest {
    @BeforeEach
    void clean() {
        Fx.clear();
        Fx.seed(42);
        SwordTrail.clear();
    }

    // ───────────── kill detection ─────────────

    @Test
    void aKillIsADeathRightAfterMyOwnHit() {
        Kills k = new Kills();
        List<String> got = new ArrayList<>();
        Kills.Sink sink = (id, x, y, z, w, h, type, player) -> got.add(id + ":" + type + ":" + player + "@" + x);
        assertEquals(0, k.poll(500, sink), "nothing was hit: nothing can be a kill");
        k.hit(7, 1000, 1, 64, 3, 0.6f, 1.95f, "zombie", false);
        k.seen(0, 1, 64, 3, false);
        assertEquals(0, k.poll(1050, sink), "still alive");
        assertEquals(1, k.count());
        k.seen(0, 2.5, 64, 3, true);
        assertEquals(1, k.poll(1100, sink), "the game shows it dying right after my hit");
        assertEquals(List.of("7:zombie:false@2.5"), got, "at the place it died, not where it was hit");
        assertEquals(0, k.count(), "each kill once");
        assertEquals(0, k.poll(1150, sink));
        assertEquals(1, got.size());
    }

    @Test
    void aLateDeathOrAVanishedTargetIsNoKill() {
        Kills k = new Kills();
        List<Integer> got = new ArrayList<>();
        Kills.Sink sink = (id, x, y, z, w, h, type, player) -> got.add(id);
        // dies long after my hit (someone else finished it, or it fell): not mine
        k.hit(8, 2000, 0, 0, 0, 1, 1, "pig", false);
        k.seen(0, 0, 0, 0, false);
        assertEquals(0, k.poll(2000 + Kills.WINDOW_MS + 1, sink));
        assertEquals(0, k.count(), "forgotten after the window");
        // the game no longer has it and never showed it dying: it left, not died
        k.hit(9, 9000, 0, 0, 0, 1, 1, "player", true);
        k.gone(0);
        assertEquals(0, k.poll(9050, sink));
        assertEquals(0, k.count());
        // a later hit starts the window again; a death inside it counts
        k.hit(10, 20_000, 0, 0, 0, 1, 1, "cow", false);
        k.seen(0, 0, 0, 0, false);
        assertEquals(0, k.poll(23_000, sink));
        k.hit(10, 23_100, 0, 0, 0, 1, 1, "cow", false);
        k.seen(0, 0, 0, 0, true);
        assertEquals(1, k.poll(23_100 + Kills.WINDOW_MS, sink));
        assertEquals(List.of(10), got);
    }

    @Test
    void onlyTheLastFewTargetsAreKept() {
        Kills k = new Kills();
        for (int i = 0; i < 40; i++) k.hit(100 + i, 1000 + i, 0, 0, 0, 1, 1, "bat", false);
        assertEquals(Kills.MAX, k.count());
        List<Integer> got = new ArrayList<>();
        for (int i = 0; i < k.count(); i++) k.seen(i, 0, 0, 0, true);
        assertEquals(Kills.MAX, k.poll(1100, (id, x, y, z, w, h, type, player) -> got.add(id)));
        assertTrue(got.contains(139) && !got.contains(100), "the newest stay, the oldest made room: " + got);
        // two targets at once: a sweep that finishes both counts both, each once
        k.hit(1, 5000, 0, 0, 0, 1, 1, "zombie", false);
        k.hit(2, 5000, 3, 0, 0, 1, 1, "zombie", false);
        k.seen(0, 0, 0, 0, true);
        k.seen(1, 3, 0, 0, true);
        assertEquals(2, k.poll(5050, null));
    }

    // ───────────── the pool and the pen ─────────────

    @Test
    void thePoolAndTheFrameAreBounded() {
        for (int i = 0; i < 5000; i++) Fx.spawn((byte) (i % 15), i % 7, 65, i % 5, 1, 2, 1, 0.2f, 5f, 0xFF8800, 0xFFFFFF);
        assertEquals(Fx.MAX_PARTICLES, Fx.particles());
        assertTrue(Fx.refused() > 0);
        for (int i = 0; i < 200; i++) Fx.ring(i % 4, 0, 64, 0, 3f, 5f, 0x33CCFF, 0xFFFFFF);
        for (int i = 0; i < 200; i++) Fx.bolt(1, 64, 1, 20f, 5f, 0xAACCFF);
        assertEquals(Fx.MAX_BURSTS, Fx.bursts());
        for (int i = 0; i < 200; i++) Fx.later(0, 100, Fx.LATER_FIREWORK, 0, 70, 0, 0xFF00FF, 2f);
        Fx.Pen p = new Fx.Pen();
        p.begin(0, 66, -6, 0f, 0f);
        Fx.step(1000);
        Fx.step(1016);
        Fx.draw(p);
        assertTrue(p.vertices > 0 && p.vertices <= Fx.BUDGET, "vertices: " + p.vertices);
        assertEquals(0, p.vertices % 4);
        assertTrue(p.dropped > 0, "what does not fit is dropped, not written past the end");
        assertEquals(Fx.MAX_PARTICLES, Fx.particles(), "a full pool takes no firework either");
        // everything ends by itself
        for (long t = 1100; t < 9000; t += 100) Fx.step(t);
        assertEquals(0, Fx.particles());
        assertEquals(0, Fx.bursts());
        assertFalse(Fx.active());
    }

    @Test
    void everyQuadFacesTheCamera() {
        Fx.Pen p = new Fx.Pen();
        float[][] cameras = {{0f, 0f}, {90f, 30f}, {200f, -50f}, {-45f, 80f}};
        for (float[] cam : cameras) {
            Fx.clear();
            Fx.seed(7);
            for (int style = 0; style < FxScenes.KILL_RANDOM; style++) FxScenes.kill(style, 0, 2 + style, 64, 5, 0.6f, 1.9f, 1f, -1, 0x4C7A3A, 0x2F5FA8);
            for (int style = 0; style < FxScenes.HITS.length; style++) FxScenes.hit(style, 1, 65, 4, 0, 0, -1, true, 1f, -1);
            for (int style = 0; style < FxScenes.RINGS.length; style++) FxScenes.jump(style, -2, 64, 3, 1f, 0x33CCFF, 0xFFFFFF, true, false);
            Fx.step(0);
            Fx.step(90);
            p.begin(0.5, 66, -3, cam[0], cam[1]);
            Fx.draw(p);
            assertTrue(p.vertices > 400, "the scenes draw: " + p.vertices);
            for (int q = 0; q + 3 < p.vertices; q += 4) {
                float ax = p.xyz[q * 3], ay = p.xyz[q * 3 + 1], az = p.xyz[q * 3 + 2];
                float bx = p.xyz[q * 3 + 3], by = p.xyz[q * 3 + 4], bz = p.xyz[q * 3 + 5];
                float cx = p.xyz[q * 3 + 6], cy = p.xyz[q * 3 + 7], cz = p.xyz[q * 3 + 8];
                float nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
                // the front of a quad (corners counter-clockwise, like the game's own) looks back at the camera
                assertTrue(nx * (ax + cx) + ny * (ay + cy) + nz * (az + cz) <= 1e-6f, "quad " + q / 4 + " faces away");
            }
        }
    }

    @Test
    void scenesShowSomethingAndCritsShowMore() {
        for (int style = 0; style < FxScenes.KILL_RANDOM; style++) {
            Fx.clear();
            assertEquals(style, FxScenes.kill(style, 0, 0, 64, 0, 0.6f, 1.9f, 1f, -1, 0x4C7A3A, 0x2F5FA8));
            assertTrue(Fx.active(), FxScenes.KILLS[style] + " shows something");
            int normal = Fx.particles() + Fx.bursts();
            Fx.clear();
            FxScenes.kill(style, 0, 0, 64, 0, 0.6f, 1.9f, 2f, 0xFF00FF, 0x4C7A3A, 0x2F5FA8);
            assertTrue(Fx.particles() + Fx.bursts() >= normal, FxScenes.KILLS[style] + ": a bigger amount is never less");
        }
        // „Losowy” never plays the same effect twice in a row
        int last = -1;
        for (int i = 0; i < 40; i++) {
            int style = FxScenes.kill(FxScenes.KILL_RANDOM, 0, 0, 64, 0, 0.6f, 1.9f, 0.5f, -1, 0, 0);
            assertTrue(style >= 0 && style < FxScenes.KILL_RANDOM && style != last);
            last = style;
        }
        for (int style = 0; style < FxScenes.HITS.length; style++) {
            Fx.clear();
            FxScenes.hit(style, 0, 65, 0, 0, 0, 1, false, 1f, -1);
            int plain = Fx.particles() + Fx.bursts();
            assertTrue(plain > 0, FxScenes.HITS[style]);
            Fx.clear();
            FxScenes.hit(style, 0, 65, 0, 0, 0, 1, true, 1f, -1);
            assertTrue(Fx.particles() + Fx.bursts() > plain, FxScenes.HITS[style] + ": a critical hit bursts more");
        }
        // fireworks start after their delay, not at once
        Fx.clear();
        FxScenes.kill(FxScenes.KILL_PARTY, 1000, 0, 64, 0, 0.6f, 1.9f, 1f, -1, 0, 0);
        int confetti = Fx.particles();
        Fx.step(1000);
        Fx.step(1100);
        assertEquals(confetti, Fx.particles());
        Fx.step(1200);
        assertTrue(Fx.particles() > confetti, "the first rocket bursts 140 ms later");
    }

    @Test
    void theDissolveAndTheMoodSpecksStayInsideThePool() {
        int[] zombie = FxScenes.colors("zombie"), unknown = FxScenes.colors("something_new");
        assertEquals(0x4C7A3A, zombie[0]);
        assertEquals(FxScenes.colors(null)[0], unknown[0], "a mob the table does not know is grey, never an error");
        for (int tick = 1; tick <= 20; tick++) FxScenes.dissolve(0, 64, 0, 0.6f, 1.95f, zombie[0], zombie[1], 1f, tick / 20f);
        int one = Fx.particles();
        assertTrue(one > 60 && one < 400, "one zombie: " + one + " specks");
        for (int mob = 0; mob < 30; mob++) for (int tick = 1; tick <= 20; tick++) FxScenes.dissolve(mob, 64, 0, 3f, 3f, 1, 2, 2f, tick / 20f);
        assertEquals(Fx.MAX_PARTICLES, Fx.particles(), "a whole farm dying at once just fills the pool");
        Fx.clear();
        // a mood's specks: about two hundred alive at most, and they leave room for the fight
        long now = 0;
        Fx.step(now);
        int most = 0;
        for (int tick = 0; tick < 20 * 30; tick++) {
            FxScenes.air(FxScenes.AIR_EMBERS, 0, 70, 0, 2f);
            Fx.step(now += 50);
            most = Math.max(most, Fx.particles());
        }
        assertTrue(most > 100 && most <= Fx.MAX_PARTICLES - 150, "embers alive: " + most);
        Fx.clear();
        FxScenes.air(FxScenes.AIR_NONE, 0, 70, 0, 2f);
        FxScenes.air(FxScenes.AIR_SNOW, 0, 70, 0, 0f);
        assertEquals(0, Fx.particles());
    }

    // ───────────── the sword trail ─────────────

    @Test
    void theSwordTrailFollowsTheSwingAndFades() {
        Fx.Pen p = new Fx.Pen();
        assertEquals(0f, SwordTrail.headOf(0f));
        assertEquals(1f, SwordTrail.headOf(1f));
        assertTrue(SwordTrail.headOf(0.3f) > 0.5f, "the blade is fast at first");
        for (float s = 0.05f; s <= 1f; s += 0.05f) assertTrue(SwordTrail.headOf(s) >= SwordTrail.headOf(s - 0.05f));
        assertFalse(SwordTrail.active(1000));
        for (boolean first : new boolean[] {true, false}) {
            SwordTrail.clear();
            SwordTrail.update(1000, 0.25f);
            assertTrue(SwordTrail.active(1000));
            p.begin(0, 65.6, 0, 30f, 10f);
            assertTrue(SwordTrail.draw(p, 1000, first, false, 0, 64, 0, 30f, SwordTrail.GRADIENT, 0xFFC83A, 0xFF3A8C, 0.7f, 1f, true, false));
            int during = p.vertices;
            assertTrue(during > 100, "an arc with its glow and its bright edge: " + during);
            assertEquals(0, during % 4);
            SwordTrail.update(1050, 0.6f);
            SwordTrail.update(1150, 0f); // the swing ended
            assertTrue(SwordTrail.active(1150 + SwordTrail.FADE_MS - 1));
            assertTrue(SwordTrail.alphaAt(1150 + SwordTrail.FADE_MS / 2) < 1f);
            assertFalse(SwordTrail.active(1150 + SwordTrail.FADE_MS + 1), "gone a moment after the swing");
            p.begin(0, 65.6, 0, 30f, 10f);
            assertFalse(SwordTrail.draw(p, 1150 + SwordTrail.FADE_MS + 1, first, false, 0, 64, 0, 30f, SwordTrail.SOLID, 0xFFFFFF, 0, 0.7f, 1f, true, false));
            assertEquals(0, p.vertices);
        }
        // no glow: fewer quads
        SwordTrail.clear();
        SwordTrail.update(5000, 0.5f);
        p.begin(0, 65.6, 0, 0f, 0f);
        SwordTrail.draw(p, 5000, true, true, 0, 64, 0, 0f, SwordTrail.RAINBOW, 0, 0, 1f, 2f, true, false);
        int glow = p.vertices;
        p.begin(0, 65.6, 0, 0f, 0f);
        SwordTrail.draw(p, 5000, true, true, 0, 64, 0, 0f, SwordTrail.RAINBOW, 0, 0, 1f, 2f, false, false);
        assertTrue(p.vertices < glow);
        assertTrue(SwordTrail.weapon("diamond_sword") && SwordTrail.weapon("netherite_axe") && SwordTrail.weapon("trident") && SwordTrail.weapon("mace"));
        assertFalse(SwordTrail.weapon("stick") || SwordTrail.weapon("diamond_pickaxe") || SwordTrail.weapon(null));
        assertEquals(SwordTrail.STYLES.length, 6);
    }

    // ───────────── the grid ─────────────

    @Test
    void theGridLiesOnTheGroundAndFadesWithDistance() {
        NeonGrid.Ground g = new NeonGrid.Ground();
        g.clear(10, -4, 6);
        for (int dz = -6; dz <= 6; dz++) for (int dx = -6; dx <= 6; dx++) if (dx * dx + dz * dz <= 42) g.set(10 + dx, -4 + dz, dx > 3 ? 65f : 64f);
        Fx.Pen p = new Fx.Pen();
        p.begin(10.5, 65.62, -3.5, 0f, 30f);
        int quads = NeonGrid.build(p, g, 10.5, 64, -3.5, 0x3AF0FF, 0xFF3AD8, 1f, 0.8f, 0.8f, false, 3.0);
        assertTrue(quads > 150 && quads <= NeonGrid.MAX_QUADS, "quads: " + quads);
        assertEquals(quads * 4, p.vertices);
        for (int v = 0; v < p.vertices; v++) {
            float y = p.xyz[v * 3 + 1] + 65.62f;
            assertTrue(Math.abs(y - 64.012f) < 1e-3f || Math.abs(y - 65.012f) < 1e-3f, "a hair above a block's top: " + y);
        }
        int near = NeonGrid.corner(0.5, 0.5, 6, 0x3AF0FF, 0xFF3AD8, 0f, 1f, 0), mid = NeonGrid.corner(3, 0, 6, 0x3AF0FF, 0xFF3AD8, 0f, 1f, 0), far = NeonGrid.corner(6.4, 0, 6, 0x3AF0FF, 0xFF3AD8, 0f, 1f, 0);
        assertTrue((near >>> 24) > (mid >>> 24) && (mid >>> 24) > (far >>> 24), "fades with distance");
        assertEquals(0, NeonGrid.corner(7, 0, 6, 0x3AF0FF, 0xFF3AD8, 1f, 1f, 0), "nothing beyond its range");
        // the glow triples the quads; no ground, no grid; the budget is never passed
        p.begin(10.5, 65.62, -3.5, 0f, 30f);
        assertEquals(quads * 3, NeonGrid.build(p, g, 10.5, 64, -3.5, 0x3AF0FF, 0xFF3AD8, 1f, 0.8f, 0.8f, true, 3.0));
        g.clear(10, -4, 6);
        p.begin(10.5, 65.62, -3.5, 0f, 30f);
        assertEquals(0, NeonGrid.build(p, g, 10.5, 64, -3.5, 0x3AF0FF, 0xFF3AD8, 1f, 0.8f, 0.8f, true, 3.0));
        g.clear(0, 0, 99);
        assertEquals(NeonGrid.MAX_R, g.radius);
        for (int dz = -12; dz <= 12; dz++) for (int dx = -12; dx <= 12; dx++) g.set(dx, dz, 64f + (dx * 31 + dz * 17 & 3));
        p.begin(0.5, 70, 0.5, 0f, 80f);
        assertTrue(NeonGrid.build(p, g, 0.5, 64, 0.5, 1, 2, 3f, 1f, 1f, true, 1.0) <= NeonGrid.MAX_QUADS);
        assertTrue(p.vertices <= Fx.BUDGET);
    }
}
