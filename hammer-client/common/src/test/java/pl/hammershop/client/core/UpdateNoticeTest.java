package pl.hammershop.client.core;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.preview.FakePlatform;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** „Jest nowa aktualizacja” in the chat – from the file the launcher writes (hammer-launcher/src/main/updatenotice.js). */
class UpdateNoticeTest {
    private FakePlatform p;
    private Path file;

    @BeforeEach
    void setUp() throws Exception {
        p = new FakePlatform(Files.createTempDirectory("hammer-update"));
        file = p.dir.resolve(UpdateNotice.FILE);
        UpdateNotice.reset();
        Lang.load("pl_pl");
    }

    @AfterEach
    void tearDown() {
        UpdateNotice.reset();
    }

    private void ticks(int n) {
        for (int i = 0; i < n; i++) UpdateNotice.tick(p);
    }

    private void write(String json, long modified) throws Exception {
        Files.writeString(file, json);
        Files.setLastModifiedTime(file, FileTime.fromMillis(modified));
    }

    @Test
    void readyUpdateIsSaidOnceAfterTheWorldSettles() throws Exception {
        write("{\"version\":\"1.0.4\",\"ready\":true}", 1_000_000);
        ticks(UpdateNotice.SETTLE - 1);
        assertEquals(0, p.chat.size(), "not while the server's join messages still come");
        ticks(1);
        assertEquals(1, p.chat.size());
        assertTrue(p.chat.get(0).contains("1.0.4") && p.chat.get(0).contains("gotowa"), p.chat.get(0));
        assertEquals(1, p.pings);
        ticks(1000);
        assertEquals(1, p.chat.size(), "once per version in a game session");
    }

    @Test
    void aVersionThatComesOutDuringTheGameIsHeardToo() throws Exception {
        ticks(300);
        assertEquals(0, p.chat.size(), "no file – nothing to say");
        write("{\"version\":\"1.0.4\",\"ready\":false}", 2_000_000);
        ticks(UpdateNotice.CHECK_EVERY);
        assertEquals(1, p.chat.size());
        assertTrue(p.chat.get(0).contains("Wyszła nowa aktualizacja Hammer Launcher 1.0.4"), p.chat.get(0));
        write("{\"version\":\"1.0.4\",\"ready\":true}", 3_000_000); // downloaded meanwhile: the player knows already
        ticks(UpdateNotice.CHECK_EVERY);
        assertEquals(1, p.chat.size(), "once per version, whatever its state");
        write("{\"version\":\"1.0.5\",\"ready\":false,\"loading\":true}", 4_000_000);
        ticks(UpdateNotice.CHECK_EVERY);
        assertEquals(2, p.chat.size());
        assertTrue(p.chat.get(1).contains("1.0.5") && p.chat.get(1).contains("już ją pobiera"), p.chat.get(1));
    }

    @Test
    void outsideAWorldItWaits() throws Exception {
        write("{\"version\":\"1.0.4\",\"ready\":true}", 1_000_000);
        p.inWorld = false;
        ticks(500);
        assertEquals(0, p.chat.size(), "the main menu has no chat");
        p.inWorld = true;
        ticks(UpdateNotice.SETTLE);
        assertEquals(1, p.chat.size());
    }

    @Test
    void brokenOrRemovedFilesSayNothing() throws Exception {
        write("{\"version\":\"<b>zła</b>\",\"ready\":true}", 1_000_000);
        ticks(300);
        write("nie json", 2_000_000);
        ticks(300);
        write("[1,2]", 3_000_000);
        ticks(300);
        assertEquals(0, p.chat.size());
        write("{\"version\":\"1.0.5-beta.1\"}", 4_000_000);
        ticks(UpdateNotice.CHECK_EVERY);
        assertEquals(1, p.chat.size());
        Files.delete(file);
        ticks(1000);
        assertEquals(1, p.chat.size(), "the launcher removed it – the update was installed");
    }

    @Test
    void englishPlayersReadEnglish() throws Exception {
        Lang.load("en_us");
        try {
            write("{\"version\":\"1.0.4\",\"ready\":true}", 1_000_000);
            ticks(UpdateNotice.SETTLE);
            assertEquals("Hammer Launcher 1.0.4 is ready – it installs by itself once you close the game and the launcher.", p.chat.get(0));
        } finally {
            Lang.load("pl_pl");
        }
    }
}
