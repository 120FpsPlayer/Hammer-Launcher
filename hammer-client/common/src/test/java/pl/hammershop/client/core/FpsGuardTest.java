package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;

import java.util.Random;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** „Strażnik FPS” against games that behave like real ones: limited by the card, by the processor, by the screen. */
class FpsGuardTest {
    /** A game: how long a frame takes at this step of the guard, in ms. */
    interface Scene {
        double frame(int level);
    }

    private final FpsGuard guard = new FpsGuard();
    private final Random random = new Random(7);
    private int changes;

    /** So many seconds of it, a look every three quarters of a second; the FPS of the last ten of them. */
    private double play(Scene scene, double seconds, float target, float limit, double noise) {
        double sum = 0;
        int n = 0, looks = (int) (seconds / 0.75);
        for (int i = 0; i < looks; i++) {
            double fps = 1000 / (scene.frame(guard.level()) * (1 + noise * (random.nextDouble() * 2 - 1)));
            if (limit > 0) fps = Math.min(limit, fps);
            int was = guard.level();
            guard.look((float) fps, limit > 0 ? Math.min(target, limit) : target, limit);
            if (guard.level() != was) changes++;
            if (i >= looks - 13) {
                sum += fps;
                n++;
            }
        }
        return sum / n;
    }

    @Test
    void aFastGameIsLeftAlone() {
        play(l -> 5, 600, 144, 0, 0.1);
        assertEquals(0, changes);
        play(l -> 1000 / 144.0, 600, 144, 144, 0.02);
        assertEquals(0, changes, "at the limit of the screen too");
    }

    @Test
    void aHeavySceneComesToTheTargetAndBack() {
        Scene heavy = l -> 24 * Math.pow(0.92, l);
        double fps = play(heavy, 60, 60, 0, 0.03);
        assertTrue(fps >= 56, "comes to the target: " + fps);
        int there = guard.level();
        assertTrue(there >= 3 && there <= 7, "takes what it needs, not all: " + there);
        changes = 0;
        play(heavy, 600, 60, 0, 0.03);
        assertTrue(changes <= 16, "and stays there: " + changes + " changes in ten minutes");
        play(l -> 9 * Math.pow(0.92, l), 40, 60, 0, 0.03);
        assertEquals(0, guard.level(), "the fight is over: all is back within half a minute");
    }

    @Test
    void whatDoesNotHelpIsGivenBack() {
        int most = 0, taken = 0;
        for (int i = 0; i < 400; i++) { // five minutes of a game the server or the processor holds back
            guard.look(40 + random.nextFloat(), 60, 0);
            most = Math.max(most, guard.level());
            if (guard.level() > 0) taken++;
        }
        assertTrue(most <= 4, "not further than a try: " + most);
        assertTrue(taken < 80, "and most of the time nothing is taken: " + taken + " of 400 looks");
    }

    @Test
    void aFightThatGrowsIsNotTakenForSomethingElse() {
        // every step helps, but the scene gets heavier as fast: 20 ms, 22, 24 … at step 0
        double heavy = 20;
        int given = 0;
        for (int i = 0; i < 60; i++) {
            heavy = Math.min(42, heavy + 0.7);
            int was = guard.level();
            guard.look((float) (1000 / (heavy * Math.pow(0.93, guard.level()))), 60, 0);
            if (guard.level() < was) given++;
        }
        assertEquals(FpsGuard.STEPS, guard.level(), "all there is, for it all helps");
        assertTrue(given <= 1, "looked back once at most: " + given);
    }

    @Test
    void withVSyncItDoesNotPump() {
        // 60 Hz: with a step fewer it would be 52 FPS, but nothing shows how much room there is
        Scene scene = l -> 19.2 * Math.pow(0.93, l);
        play(scene, 30, 60, 60, 0.01);
        changes = 0;
        double fps = play(scene, 1200, 60, 60, 0.01);
        assertTrue(fps > 57, "smooth: " + fps);
        assertTrue(changes <= 24, "twenty minutes, " + changes + " changes");
    }

    @Test
    void itCountsOnlyWhilePlaying() {
        long now = 1_000_000_000L;
        for (int i = 0; i < 300; i++) guard.frame(now += 50_000_000L, false, 60, 0); // a menu at 20 FPS
        assertEquals(0, guard.level());
        for (int i = 0; i < 70; i++) guard.frame(now += 50_000_000L, true, 60, 0); // three and a half seconds of the world at 20 FPS
        assertTrue(guard.level() >= 2, "then quickly: " + guard.level());
        assertEquals(20, guard.fps(), 1);
        int level = guard.level();
        guard.frame(now += 3_000_000_000L, true, 60, 0); // one long stutter says nothing about the scene
        for (int i = 0; i < 60; i++) guard.frame(now += 10_000_000L, true, 60, 0);
        assertTrue(guard.level() <= level, "no step for a stutter");
        guard.reset();
        assertEquals(0, guard.level());
    }

    @Test
    void theFogMovesSlowly() {
        FpsGuard g = new FpsGuard();
        long now = 1;
        float last = g.fogTowards(1f, now), biggest = 0, to = FpsGuard.at(FpsGuard.STEPS).fog(false);
        for (int i = 0; i < 1000; i++) {
            float f = g.fogTowards(to, now += 10_000_000);
            biggest = Math.max(biggest, Math.abs(f - last));
            last = f;
        }
        assertEquals(to, last, 1e-4f);
        assertTrue(biggest <= 0.0036f, "a jump of " + biggest);
    }

    @Test
    void everyStepTakesMoreThanTheOneBefore() {
        FpsGuard.Shape before = FpsGuard.at(0);
        assertEquals(new FpsGuard.Shape(1, 0, 0, 0, 1, 1, 1, false), before, "nothing at all");
        for (int i = 1; i <= FpsGuard.STEPS; i++) {
            FpsGuard.Shape s = FpsGuard.at(i);
            assertTrue(s.particles() < before.particles() && s.fog(false) <= before.fog(false) && s.fog(true) <= before.fog(true) && s.size() <= before.size(), "step " + i);
            assertTrue(s.fog(true) >= s.fog(false), "where the world's picture shrinks as well the fog comes less near: step " + i);
            assertTrue(s.smallThings() > 0 && (before.smallThings() == 0 || s.smallThings() <= before.smallThings()));
            assertTrue(before.mobs() == 0 || s.mobs() > 0 && s.mobs() <= before.mobs());
            assertTrue(before.blocks() == 0 || s.blocks() > 0 && s.blocks() <= before.blocks());
            assertTrue(s.light() || !before.light());
            before = s;
        }
        assertTrue(before.mobs() >= 32, "mobs near the player are always there");
    }

    @Test
    void theWorldNeverGetsSoSmallThatOneSeesIt() {
        assertEquals(1f, FpsGuard.at(1).size());
        assertTrue(FpsGuard.at(FpsGuard.STEPS).size() >= 0.6f);
    }
}
