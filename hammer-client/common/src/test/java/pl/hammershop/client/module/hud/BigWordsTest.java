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

    /** The words keep clear of what stands beside them: here an element right of the middle, at their height. */
    @Test
    void theWordsLeaveRoomForTheirNeighbours() throws Exception {
        var platform = new pl.hammershop.client.preview.FakePlatform(java.nio.file.Files.createTempDirectory("hammer-words"));
        pl.hammershop.client.Hammer.init(platform);
        var words = pl.hammershop.client.module.Modules.lyrics;
        var card = pl.hammershop.client.module.Modules.nowPlaying;
        for (var m : pl.hammershop.client.module.Modules.ALL) m.setEnabled(m == words || m == card);
        words.w = BigWords.WIDTH;
        words.h = BigWords.HEIGHT;
        card.w = 176;
        card.h = 58;
        float sw = 683, sh = 384;
        List<pl.hammershop.client.module.HudModule> all = pl.hammershop.client.module.Modules.HUD;
        words.moveTo((sw - words.scaledW()) / 2, 200, sw, sh);
        card.moveTo(sw - card.scaledW(), 20, sw, sh);
        assertEquals(BigWords.WIDTH, pl.hammershop.client.module.HudLayout.room(words, all, sw, sh, BigWords.WIDTH), 0.01f, "the card is higher up");
        card.moveTo(sw - card.scaledW() - 60, 210, sw, sh);
        float room = pl.hammershop.client.module.HudLayout.room(words, all, sw, sh, BigWords.WIDTH);
        assertTrue(room < BigWords.WIDTH, "narrower: " + room);
        assertTrue(words.left(sw) + words.scaledW() / 2 + room * words.size() / 2 < card.left(sw), "and clear of the card");
        for (var m : pl.hammershop.client.module.Modules.ALL) m.data().enabled = null;
        words.resetPosition();
        card.resetPosition();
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
