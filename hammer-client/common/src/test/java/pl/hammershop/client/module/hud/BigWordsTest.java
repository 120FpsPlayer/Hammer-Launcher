package pl.hammershop.client.module.hud;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** „Duże słowa”: a line's time is shared out among its words, in order and without holes. */
class BigWordsTest {
    @Test
    void aLongWordTakesLongerThanAShortOne() {
        List<BigWords.Word> w = BigWords.words("Iskry nad miastem i ja");
        assertEquals(List.of("Iskry", "nad", "miastem", "i", "ja"), w.stream().map(BigWords.Word::text).toList());
        float before = -0.001f;
        for (BigWords.Word x : w) {
            assertTrue(x.from() > before, x.text() + " begins after the one before");
            assertTrue(x.to() > x.from(), x.text() + " lasts");
            before = x.from();
        }
        assertEquals(0f, w.get(0).from(), 0.001f, "the first word begins with the line");
        assertTrue(w.get(w.size() - 1).to() <= 1f, "the last one is over before the line is");
        assertTrue(w.get(2).to() - w.get(2).from() > 2 * (w.get(3).to() - w.get(3).from()), "„miastem” against „i”");
    }

    @Test
    void oddLinesAreNoTrouble() {
        assertTrue(BigWords.words("").isEmpty());
        assertTrue(BigWords.words("    ").isEmpty());
        assertEquals(1, BigWords.words("  Raz  ").size());
        assertEquals("(ooo-ooo!)", BigWords.words("(ooo-ooo!)").get(0).text());
        List<BigWords.Word> many = BigWords.words("na ".repeat(60));
        assertEquals(60, many.size());
        assertTrue(many.get(59).to() <= 1f);
    }
}
