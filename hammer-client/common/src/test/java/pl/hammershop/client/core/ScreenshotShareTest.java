package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Zrzut → launcher: only plain screenshot names, only the two actions, and the launcher's answer read safely. */
class ScreenshotShareTest {
    @Test
    void onlyPlainScreenshotNames() {
        assertTrue(ScreenshotShare.validName("2026-12-10_18.04.33.png"));
        assertTrue(ScreenshotShare.validName("2026-12-10_18.04.33_2.png"));
        for (String bad : new String[] {null, "", "../x.png", "a/b.png", "a\\b.png", "x.jpg", ".png", "a..b.png", "x.png ", "zrzut ąę.png", "a".repeat(90) + ".png"}) {
            assertFalse(ScreenshotShare.validName(bad), String.valueOf(bad));
        }
    }

    @Test
    void theCommandFromTheChatButtons() {
        assertArrayEquals(new String[] {"copy", "2026-12-10_18.04.33.png"}, ScreenshotShare.parse("hammershot copy 2026-12-10_18.04.33.png"));
        assertArrayEquals(new String[] {"gallery", "a.png"}, ScreenshotShare.parse("hammershot GALLERY a.png"));
        assertNull(ScreenshotShare.parse("hammershot delete a.png"));
        assertNull(ScreenshotShare.parse("hammershot copy ../../secret.png"));
        assertNull(ScreenshotShare.parse("hammershot copy"));
        assertNull(ScreenshotShare.parse("other copy a.png"));
        assertNull(ScreenshotShare.parse(null));
    }

    @Test
    void theLaunchersAnswer() throws Exception {
        Path f = Files.createTempFile("share", ".json");
        Files.writeString(f, "{\"id\":\"ab12\",\"ok\":true}");
        assertArrayEquals(new String[] {"ok", ""}, ScreenshotShare.answer(f, "ab12"));
        assertNull(ScreenshotShare.answer(f, "ff00"), "an answer to another request");
        Files.writeString(f, "{\"id\":\"ab12\",\"ok\":false,\"reason\":\"brak\\nsieci " + "x".repeat(200) + "\"}");
        String[] a = ScreenshotShare.answer(f, "ab12");
        assertTrue(a[0].equals("fail") && a[1].startsWith("brak sieci") && a[1].length() <= 120, a[1]);
        Files.writeString(f, "{\"id\":\"ab1");
        assertNull(ScreenshotShare.answer(f, "ab12"), "half-written");
        Files.delete(f);
        assertNull(ScreenshotShare.answer(f, "ab12"));
    }
}
