package pl.hammershop.client.ui;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The smooth letters: big text gets a big picture, and no character turns into a question mark on the way. */
class FontTest {
    @Test
    void everySizeKnowsWhatItDraws() {
        assertEquals(18, Font.BOLD.atlas(12).size);
        assertEquals(72, Font.BOLD.atlas(60).size);
        assertEquals(144, Font.BOLD.atlas(110, "Zażółć gęślą jaźń, don't (ooo) – „tak”…").size, "the words of a song on a large screen");
        assertEquals(72, Font.BOLD.atlas(110, "1 · 2").size, "a character the largest does not have");
        String all = "ĄĆĘŁŃÓŚŹŻąćęłńóśźż0123456789„”‚’“–—…•·×°±€«»¿¡§?!()[]{}'\"&%+-=/\\#@*^~$_<>|,.;:";
        for (float px : new float[] {10, 30, 60, 120}) {
            Font.Atlas a = Font.BOLD.atlas(px, all);
            float unknown = a.glyph(0xFFFF)[0] + 10_000 * a.glyph(0xFFFF)[1];
            for (char c : all.toCharArray()) if (c != '?') assertTrue(a.glyph(c)[0] + 10_000 * a.glyph(c)[1] != unknown, "„" + c + "” at " + px + " px");
            // the same words are as wide at every size
            assertEquals(Font.BOLD.atlas(30).width("Iskry nad miastem") / 36f, a.width("Iskry nad miastem") / a.size, 0.06f, px + " px");
        }
    }
}
