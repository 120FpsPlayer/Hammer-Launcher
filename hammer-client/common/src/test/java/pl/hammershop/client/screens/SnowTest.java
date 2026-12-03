package pl.hammershop.client.screens;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The Christmas snow: the same at every start, as fast at any frame rate, always on the screen. */
class SnowTest {
    /** How far apart two shares of the screen are when leaving at one edge means coming in at the other. */
    private static float apart(float a, float b) {
        float d = Math.abs(a - b);
        return Math.min(d, 1 - d);
    }

    @Test
    void theSameSeedGivesTheSameSnowEveryStart() {
        Snow a = new Snow(110, 42);
        Snow b = new Snow(110, 42);
        Snow other = new Snow(110, 43);
        assertEquals(110, a.count());
        int differs = 0;
        for (int i = 0; i < a.count(); i++) {
            assertEquals(a.x(i), b.x(i));
            assertEquals(a.y(i), b.y(i));
            if (apart(a.x(i), other.x(i)) > 1e-3f) differs++;
        }
        assertTrue(differs > 100, "another seed, other snow");
        for (int f = 0; f < 120; f++) {
            a.step(1 / 60f);
            b.step(1 / 60f);
        }
        for (int i = 0; i < a.count(); i++) assertEquals(a.y(i), b.y(i));
    }

    @Test
    void itFallsAsFastAtThirtyAsAtThreeHundredFps() {
        Snow slow = new Snow(110, 7);
        Snow fast = new Snow(110, 7);
        for (int f = 0; f < 30 * 20; f++) slow.step(1 / 30f);   // 20 seconds at 30 FPS
        for (int f = 0; f < 300 * 20; f++) fast.step(1 / 300f); // the same 20 seconds at 300 FPS
        for (int i = 0; i < slow.count(); i++) {
            assertEquals(0, apart(slow.y(i), fast.y(i)), 2e-3, "flake " + i + " down the screen");
            assertEquals(0, apart(slow.x(i), fast.x(i)), 2e-3, "flake " + i + " across");
        }
    }

    @Test
    void flakesFallGentlyAndComeBackAtTheTop() {
        Snow s = new Snow(110, 7);
        float[] start = new float[s.count()];
        for (int i = 0; i < s.count(); i++) start[i] = s.y(i);
        for (int f = 0; f < 60; f++) s.step(1 / 60f);
        for (int i = 0; i < s.count(); i++) {
            float fell = s.y(i) - start[i];
            if (fell < 0) fell += 1; // went out at the bottom and came back in at the top
            assertTrue(fell > 0.03f && fell < 0.12f, "flake " + i + " fell " + fell + " of the screen in a second");
        }
        // a minute later every flake has crossed the screen at least twice, and none ever left it
        boolean[] wrapped = new boolean[s.count()];
        float[] last = new float[s.count()];
        for (int i = 0; i < s.count(); i++) last[i] = s.y(i);
        for (int f = 0; f < 60 * 60; f++) {
            s.step(1 / 60f);
            for (int i = 0; i < s.count(); i++) {
                float x = s.x(i);
                float y = s.y(i);
                assertTrue(x >= 0 && x < 1 && y >= 0 && y < 1, "flake " + i + " at " + x + ", " + y);
                if (y < last[i]) wrapped[i] = true;
                last[i] = y;
            }
        }
        for (int i = 0; i < s.count(); i++) assertTrue(wrapped[i], "flake " + i + " came back at the top");
    }

    @Test
    void aLongPauseIsOneShortStepNotAJump() {
        Snow paused = new Snow(20, 1);
        Snow step = new Snow(20, 1);
        Snow still = new Snow(20, 1);
        Snow fresh = new Snow(20, 1);
        paused.step(30f); // the window was hidden for half a minute
        step.step(Snow.MAX_STEP);
        still.step(0f);
        still.step(-1f);
        still.step(Float.NaN);
        for (int i = 0; i < paused.count(); i++) {
            assertEquals(step.y(i), paused.y(i));
            assertEquals(step.x(i), paused.x(i));
            assertEquals(fresh.y(i), still.y(i));
            assertEquals(fresh.x(i), still.x(i));
        }
    }
}
