package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The FPS test counts only frames of a game that is in front. */
class BenchmarkTest {
    private static final long SECOND = 1_000_000_000L;

    @Test
    void framesOfAGameInFrontCountFromTheFirstOne() {
        Benchmark.Front f = new Benchmark.Front();
        for (int i = 0; i < 200; i++) assertTrue(f.counts(true, i * SECOND / 100, 0.01f));
        assertEquals(0, f.waited);
        assertFalse(f.behind);
    }

    @Test
    void behindAnotherWindowTheTestWaitsAndGoesOnWhenThePlayerIsBack() {
        Benchmark.Front f = new Benchmark.Front();
        assertTrue(f.counts(true, 0, 0.01f));
        for (int s = 1; s <= 10; s++) {
            assertFalse(f.counts(false, s * SECOND, 1f), "a frame a second is no result");
            assertTrue(f.away);
        }
        // the first moment back still belongs to the slow game
        assertFalse(f.counts(true, 10 * SECOND + SECOND / 2, 0.5f));
        assertFalse(f.away);
        assertTrue(f.counts(true, 11 * SECOND, 0.01f));
        assertEquals(10f, f.waited, 0.001f);
        assertFalse(f.behind, "nothing slow was measured");
    }

    @Test
    void aGameNobodyComesBackToIsMeasuredAsItIsAndTheResultSaysSo() {
        Benchmark.Front f = new Benchmark.Front();
        int waits = 0;
        long now = 0;
        while (!f.counts(false, now += SECOND, 1f)) assertTrue(++waits < 100, "it does not wait for ever");
        assertTrue(waits >= Benchmark.WAIT, "waited " + waits);
        assertTrue(f.behind);
    }

    @Test
    void theLauncherIsToldNothingWhenNoTestRuns() {
        assertFalse(Benchmark.running());
    }
}
