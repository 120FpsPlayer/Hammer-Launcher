package pl.hammershop.client.core;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.module.feature.TntTimer;
import pl.hammershop.client.preview.FakePlatform;

import java.nio.file.Files;

import static org.junit.jupiter.api.Assertions.*;

/** „Licznik TNT”: the time over a lit TNT ({@link TntClock}) and how it looks ({@link TntLabel}). */
class TntTimerTest {
    static final Object WORLD = new Object();
    long now = 1_000_000;

    @BeforeAll
    static void init() throws Exception {
        Hammer.init(new FakePlatform(Files.createTempDirectory("hammer-tnt")));
    }

    @BeforeEach
    void fresh() {
        TntClock.clear();
    }

    /** One picture with these TNT ({id, fuse, x, y, z}); how many labels. */
    private int picture(boolean told, String server, TntClock.Sight sight, double[]... tnt) {
        TntClock.begin(WORLD, server, now, told);
        for (double[] t : tnt) TntClock.add((int) t[0], (int) t[1], t[2], t[3], t[4], false);
        return TntClock.end(0, 0, 1.6, 0, 40, sight);
    }

    private static double[] tnt(int id, int fuse, double x) {
        return new double[] {id, fuse, x, 1, 5};
    }

    /** Lights TNT `id` and lets its fuse burn from 80 to `until`; every picture one tick. */
    private void burn(boolean told, String server, int id, int until) {
        for (int fuse = 80; fuse >= until; fuse--, now += 50) picture(told, server, null, tnt(id, fuse, 0));
    }

    @Test
    void itCountsTheGamesOwnFuse() {
        assertEquals(0, picture(true, "", null));
        assertEquals(1, picture(true, "", null, tnt(1, 80, 0)));
        assertEquals(80, TntClock.label(0).left);
        assertEquals(80, TntClock.label(0).whole);
        TntClock.begin(WORLD, "", now, true);
        TntClock.add(1, 41, 0, 1, 5, false);
        assertEquals(1, TntClock.end(0.5f, 0, 1.6, 0, 40, null));
        assertEquals(40.5f, TntClock.label(0).left, 1e-4, "between two ticks too");
        assertEquals(1, picture(true, "", null, tnt(1, 0, 0)));
        assertEquals(0, TntClock.label(0).left, "never less than nothing");
        // told of a fuse of its own (a chain, a map, /summon): exactly that one
        assertEquals(1, picture(true, "", null, tnt(2, 17, 0)));
        assertEquals(17, TntClock.label(0).left);
        assertEquals(80, TntClock.label(0).whole, "a short fuse has a short bar");
        assertEquals(1, picture(true, "", null, tnt(3, 200, 0)));
        assertEquals(200, TntClock.label(0).left);
        assertEquals(200, TntClock.label(0).whole);
    }

    @Test
    void aServerWithAShorterFuseIsLearnedFromTheFirstExplosion() {
        burn(true, "mc.example.org", 1, 80 - 52);
        assertEquals(0, TntClock.learned(), "nothing is known yet");
        picture(true, "mc.example.org", null); // gone with 28 ticks of its fuse left
        assertEquals(52, TntClock.learned());
        now += 5000;
        assertEquals(1, picture(true, "mc.example.org", null, tnt(2, 80, 0)));
        assertEquals(52, TntClock.label(0).left, "the next one counts from what it takes there");
        assertEquals(52, TntClock.label(0).whole);
        // one that lives longer takes it back
        burn(true, "mc.example.org", 3, 80 - 57);
        assertEquals(0, TntClock.learned());
        assertEquals(80 - 57, TntClock.label(0).left);
        // another server starts anew
        burn(true, "mc.example.org", 4, 40);
        picture(true, "mc.example.org", null);
        assertEquals(40, TntClock.learned());
        picture(true, "play.example.net", null, tnt(5, 80, 0));
        assertEquals(80, TntClock.label(0).left);
    }

    @Test
    void whatWentOffInTimeOrWasTakenAwayTeachesNothing() {
        burn(true, "a", 1, 1);
        picture(true, "a", null);
        assertEquals(0, TntClock.learned(), "in time");
        burn(true, "a", 2, 6);
        picture(true, "a", null);
        assertEquals(0, TntClock.learned(), "a few ticks early: the line to the server");
        burn(true, "a", 3, 30);
        now += 1500; // a long stop between two pictures: it burned down meanwhile
        picture(true, "a", null);
        assertEquals(0, TntClock.learned());
        burn(true, "a", 4, 76);
        picture(true, "a", null);
        assertEquals(0, TntClock.learned(), "taken away at once");
        for (int fuse = 80; fuse >= 40; fuse--, now += 50) {
            TntClock.begin(WORLD, "a", now, true);
            TntClock.add(5, fuse, 0, 1, 5 + (80 - fuse), false);
            TntClock.end(0, 0, 1.6, 0, 40, null);
        }
        picture(true, "a", null);
        assertEquals(0, TntClock.learned(), "too far away to say that it went off");
        burn(true, "a", 6, 50);
        TntClock.begin(new Object(), "a", now, true);
        TntClock.end(0, 0, 1.6, 0, 40, null);
        assertEquals(0, TntClock.learned(), "another world, not an explosion");
        for (int fuse = 80; fuse >= 40; fuse--, now += 50) {
            TntClock.begin(WORLD, "a", now, true);
            TntClock.add(7, fuse, 0, 1, 5, true);
            TntClock.end(0, 0, 1.6, 0, 40, null);
        }
        picture(true, "a", null);
        assertEquals(0, TntClock.learned(), "a minecart says nothing about TNT");
    }

    @Test
    void aChainOldGamesAreNotToldCountsFromItsLongest() {
        burn(false, "a", 1, 1);
        // it goes off and lights the next one, which this game believes to burn for four seconds
        assertEquals(1, picture(false, "a", null, tnt(2, 80, 3)));
        assertEquals(TntClock.CHAIN, TntClock.label(0).left);
        for (int fuse = 80; fuse > 80 - 33; fuse--, now += 50) picture(false, "a", null, tnt(2, fuse, 3));
        assertEquals(48, TntClock.label(0).left, "still there: not lit by it after all");
        // the other way round: the new one was seen a moment before the old one was gone
        TntClock.clear();
        burn(false, "a", 1, 2);
        picture(false, "a", null, tnt(1, 1, 0), tnt(2, 80, 3), tnt(3, 80, 30));
        now += 50;
        assertEquals(2, picture(false, "a", null, tnt(2, 79, 3), tnt(3, 79, 30)));
        assertEquals(TntClock.CHAIN - 1, TntClock.label(0).left);
        assertEquals(79, TntClock.label(1).left, "too far from the explosion");
        // newer games are told: nothing is guessed there
        TntClock.clear();
        burn(true, "a", 1, 1);
        picture(true, "a", null, tnt(2, 80, 3));
        assertEquals(80, TntClock.label(0).left);
    }

    @Test
    void aPileHasOneLabelAndNoneGoesThroughAWall() {
        assertEquals(2, picture(true, "", null, tnt(1, 60, 0), tnt(2, 44, 0.3), tnt(3, 70, 0.1), tnt(4, 50, 4)));
        assertEquals(44, TntClock.label(0).left, "the soonest one speaks for the pile");
        assertEquals(3, TntClock.label(0).count);
        assertEquals(1, TntClock.label(1).count);
        assertEquals(1, picture(true, "", (x, y, z) -> x > 2, tnt(1, 60, 0), tnt(2, 44, 0.3), tnt(4, 50, 4)));
        assertEquals(4, TntClock.label(0).x);
        assertEquals(0, picture(true, "", null, tnt(9, 60, 45)), "out of range");
        double[][] many = new double[400][];
        for (int i = 0; i < many.length; i++) many[i] = new double[] {100 + i, 80 - i % 30, i % 20 - 10, 1, i / 20 + 3};
        assertEquals(TntClock.MOST, picture(true, "", null, many));
        int[] looks = {0};
        assertEquals(0, picture(true, "", (x, y, z) -> looks[0]++ < 0, many));
        assertTrue(looks[0] <= 3 * TntClock.MOST, "a hidden store of TNT costs little: " + looks[0]);
    }

    @Test
    void theNumbersAreRoundedUpAndTheColourWarns() {
        assertEquals("4.0s", TntLabel.words(80, true));
        assertEquals("4.0s", TntLabel.words(79.2f, true));
        assertEquals("0.1s", TntLabel.words(0.3f, true));
        assertEquals("0.0s", TntLabel.words(0, true));
        assertEquals("4s", TntLabel.words(80, false));
        assertEquals("1s", TntLabel.words(3, false));
        assertEquals("12.5s", TntLabel.words(250, true));
        int green = TntLabel.tint(80), yellow = TntLabel.tint(30), red = TntLabel.tint(0);
        assertTrue((green >> 8 & 255) > (green >> 16 & 255) && (yellow >> 16 & 255) > 240 && (yellow >> 8 & 255) > 180 && (red >> 16 & 255) > 240 && (red >> 8 & 255) < 80);
        for (float t = 0; t < 79; t += 0.25f) {
            int a = TntLabel.tint(t), b = TntLabel.tint(t + 0.25f);
            for (int c = 0; c < 24; c += 8) assertTrue(Math.abs((a >> c & 255) - (b >> c & 255)) < 14, "no jump at " + t);
        }
    }

    @Test
    void theLabelStandsOverTheTntAndDoesNotDance() {
        TntTimer m = new TntTimer();
        TntClock.Label l = new TntClock.Label();
        l.whole = 80;
        l.count = 1;
        l.away = 6;
        TntLabel.Look look = new TntLabel.Look();
        float width = -1;
        for (float left = 79; left > 1; left -= 2) {
            l.left = left;
            assertTrue(TntLabel.build(l, m, look));
            assertEquals(4, look.n, "the bar and the numbers, each with its dark edge");
            float[] box = box(look.pieces[2].quads);
            assertEquals(0, (box[0] + box[2]) / 2, 0.03, "in the middle: " + left);
            assertTrue(box[1] > 0 && box[3] < 0.5f, box[1] + " " + box[3]);
            if (width > 0) assertEquals(width, box[2] - box[0], 0.045, "digits of one width");
            width = box[2] - box[0];
            float[] back = box(look.pieces[0].quads), bar = box(look.pieces[1].quads);
            assertTrue(bar[0] > back[0] && bar[1] > back[1] && bar[2] < back[2] && bar[3] < back[3], "the bar lies in its frame");
            assertEquals(left / 80, (bar[2] - bar[0]) / TntLabel.BAR, 0.02, "and burns down with the time");
        }
        l.count = 7;
        TntLabel.build(l, m, look);
        assertEquals(6, look.n);
        assertTrue(box(look.pieces[4].quads)[0] > box(look.pieces[2].quads)[2] - 0.02, "„×7” stands beside the numbers");
        l.away = 39.9;
        assertFalse(TntLabel.build(l, m, look), "gone at the end of its range");
        for (TntLabel.Piece p : look.pieces) if (p.quads != null) for (int i = 0; i < p.quads.length; i += Cosmetics.STRIDE) assertTrue(p.quads[i + 3] >= 0 && p.quads[i + 3] <= 1 && p.quads[i + 4] >= 0 && p.quads[i + 4] <= 1);
    }

    @Test
    void farAwayItStaysReadableAndBeatsAtTheEnd() {
        assertEquals(1, TntLabel.size(2, 70, 1, true));
        assertEquals(1.5f, TntLabel.size(2, 70, 1.5f, true));
        assertEquals(2, TntLabel.size(18, 70, 1, true), 1e-5);
        assertEquals(3.2f, TntLabel.size(64, 70, 1, true), 1e-5);
        assertTrue(TntLabel.size(2, 19.9f, 1, true) > 1.15f && TntLabel.size(2, 11, 1, true) < 1.01f);
        assertEquals(1, TntLabel.size(2, 19.9f, 1, false), "animations switched off");
        TntTimer m = new TntTimer();
        TntClock.Label l = new TntClock.Label();
        l.x = 10;
        l.y = 64;
        l.z = -3;
        l.left = 70;
        l.away = 18;
        float[] at = new float[16];
        TntLabel.matrix(l, m, 8, 65, -3, 30, 10, true, at);
        assertArrayEquals(new float[] {2, 64 + TntLabel.AIR - 65, 0, 1}, new float[] {at[12], at[13], at[14], at[15]}, 1e-4f);
        assertEquals(2, Math.sqrt(at[0] * at[0] + at[1] * at[1] + at[2] * at[2]), 1e-4, "twice as big eighteen blocks away");
        assertEquals(0, at[3]);
    }

    /** {left, bottom, right, top} of some quads. */
    private static float[] box(float[] q) {
        float[] b = {9, 9, -9, -9};
        for (int i = 0; i < q.length; i += Cosmetics.STRIDE) {
            b[0] = Math.min(b[0], q[i]);
            b[1] = Math.min(b[1], q[i + 1]);
            b[2] = Math.max(b[2], q[i]);
            b[3] = Math.max(b[3], q[i + 1]);
        }
        return b;
    }
}
