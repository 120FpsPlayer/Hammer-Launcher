package pl.hammershop.client.module.hud;

import org.junit.jupiter.api.Test;
import pl.hammershop.client.core.Music;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** When the light runs through a line, and where nobody sings. The words are made up. */
class LyricsTest {
    private static final String LINE = "Iskry tańczą, młot wybija rytm";

    private static Music.Line line(long t, String text) {
        return new Music.Line(t, text);
    }

    @Test
    void theLightIsThroughBeforeTheNextLine() {
        for (double gap = 300; gap < 30_000; gap += 100) {
            double sung = LyricsPainter.singing(LINE, gap);
            assertTrue(sung > 0 && sung <= gap, gap + " → " + sung);
        }
        double alone = LyricsPainter.singing(LINE, 25_000);
        assertTrue(alone > 1500 && alone < 6000, "a line before a long rest is not dragged out: " + alone);
        assertTrue(LyricsPainter.singing("O", 25_000) < alone, "a short word is sung faster than a long line");
        assertTrue(LyricsPainter.singing("O", 5) <= 5);
    }

    @Test
    void silencesGetTheirNotes() {
        List<LyricsPainter.Verse> v = LyricsPainter.verses(List.of(
            line(8_000, LINE),      // the song starts with music
            line(12_000, ""),       // a breath: nothing to show
            line(13_000, LINE),
            line(17_000, ""),       // a written rest
            line(26_000, LINE),     // … and one nobody wrote down, up to the next line
            line(50_000, LINE)), 70_000); // (the song plays on without words)
        assertEquals(8, v.size(), "intro, line, line, rest, line, rest, line, end");
        assertNull(v.get(0).text);
        assertEquals(0, v.get(0).from);
        assertEquals(8_000, v.get(0).to);
        assertEquals(LINE, v.get(1).text);
        assertEquals(LINE, v.get(2).text);
        assertNull(v.get(3).text);
        assertEquals(LINE, v.get(4).text);
        assertNull(v.get(5).text);
        assertEquals(50_000, v.get(5).to);
        assertNull(v.get(7).text);
        for (int i = 1; i < v.size(); i++) {
            assertTrue(v.get(i).from >= v.get(i - 1).from, "in order");
            if (v.get(i - 1).text != null) assertTrue(v.get(i - 1).done <= v.get(i).from, "sung before the next one: " + i);
        }
    }

    @Test
    void oddFilesDoNoHarm() {
        assertTrue(LyricsPainter.verses(List.of(), 1000).isEmpty());
        // two lines of one time (a duet, a translation), a song without a known length
        List<LyricsPainter.Verse> v = LyricsPainter.verses(List.of(line(1000, "raz"), line(1000, "dwa"), line(1000, "")), 0);
        assertEquals("raz", v.get(0).text);
        assertEquals("dwa", v.get(1).text);
        assertTrue(v.get(0).done <= 1000 && v.get(1).done >= 1000);
    }
}
