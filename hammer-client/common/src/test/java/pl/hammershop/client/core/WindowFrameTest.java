package pl.hammershop.client.core;

import com.google.gson.JsonObject;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.preview.FakePlatform;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** „Pełny ekran bez ramki”: while the player goes live, always or never – one setting, two doors, and the last pick counts, here or in the launcher. */
class WindowFrameTest {
    @TempDir
    Path dir;

    @BeforeEach
    void fresh() {
        Hammer.init(new FakePlatform(dir));
    }

    private static JsonObject order(Object at, Object on) {
        JsonObject o = new JsonObject();
        if (at instanceof Number n) o.addProperty("at", n);
        if (at instanceof String s) o.addProperty("at", s);
        if (on instanceof Boolean b) o.addProperty("on", b);
        if (on instanceof String s) o.addProperty("on", s);
        return o;
    }

    @Test
    void pickedHereTheLauncherHearsIt() throws Exception {
        assertFalse(WindowFrame.on(), "full screen stays as the game does it until somebody picks this");
        assertEquals(WindowFrame.Mode.LIVE, WindowFrame.mode());
        WindowFrame.pick(WindowFrame.Mode.ALWAYS);
        assertTrue(WindowFrame.on());
        assertEquals(WindowFrame.Mode.ALWAYS, WindowFrame.mode());
        assertEquals("{\"at\":" + Hammer.config().borderlessAt + ",\"on\":true}", told());
        long first = Hammer.config().borderlessAt;
        WindowFrame.pick(WindowFrame.Mode.NEVER);
        assertFalse(WindowFrame.on());
        assertEquals(WindowFrame.Mode.NEVER, WindowFrame.mode());
        assertTrue(Hammer.config().borderlessAt > first, "later even within one millisecond");
        assertEquals("{\"at\":" + Hammer.config().borderlessAt + ",\"on\":false,\"never\":true}", told());
        WindowFrame.pick(WindowFrame.Mode.LIVE);
        assertFalse(WindowFrame.on());
        assertEquals(WindowFrame.Mode.LIVE, WindowFrame.mode());
        assertEquals("{\"at\":" + Hammer.config().borderlessAt + ",\"on\":false}", told());
        assertEquals(WindowFrame.Mode.values().length, WindowFrame.labels().length);
    }

    private static String told() throws Exception {
        return new String(Files.readAllBytes(Hammer.config().directory().resolve(WindowFrame.FILE)), java.nio.charset.StandardCharsets.UTF_8);
    }

    @Test
    void theLaterPickCounts() {
        Config c = Hammer.config();
        assertTrue(WindowFrame.read(c, order(100, true)));
        assertTrue(c.borderless);
        assertFalse(WindowFrame.read(c, order(100, false)), "the same order twice is no news");
        assertFalse(WindowFrame.read(c, order(50, false)), "an older one");
        assertTrue(c.borderless);
        for (JsonObject bad : new JsonObject[] {order(null, true), order("200", true), order(200, "on"), order(200, null), new JsonObject()}) assertFalse(WindowFrame.read(c, bad));
        assertFalse(WindowFrame.read(c, null));
        assertTrue(WindowFrame.read(c, order(200, false)), "switched off is an order too");
        assertFalse(c.borderless);
        JsonObject never = order(300, false);
        never.addProperty("never", true);
        assertTrue(WindowFrame.read(c, never));
        assertEquals(WindowFrame.Mode.NEVER, WindowFrame.mode());
        never.addProperty("at", 400);
        never.addProperty("on", true); // (both at once: „on” is what it says)
        assertTrue(WindowFrame.read(c, never));
        assertEquals(WindowFrame.Mode.ALWAYS, WindowFrame.mode());
        assertTrue(WindowFrame.read(c, order(500, false)));
        assertEquals(WindowFrame.Mode.LIVE, WindowFrame.mode(), "never is over as well");
    }

    private void launcherSays(String json) throws Exception {
        Path file = Hammer.config().directory().resolve("hammerclient-launcher.json");
        Files.write(file, json.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(stamp += 2000));
        assertTrue(Hammer.config().reloadLook());
    }

    private long stamp = 1_800_000_000_000L;

    /** The launcher sees TikTok LIVE Studio or OBS: no frame for this game – unless the player has said „Nigdy”. */
    @Test
    void goingLiveTakesTheFrameOff() throws Exception {
        Config c = Hammer.config();
        launcherSays("{\"live\":true}");
        assertTrue(c.takeLive(), "told once …");
        assertFalse(c.takeLive());
        assertFalse(c.takeWindow(), "… and not as a pick of the player's");
        assertTrue(WindowFrame.on());
        assertEquals(WindowFrame.Mode.LIVE, WindowFrame.mode(), "the choice still says what was picked");
        assertFalse(c.borderless, "nothing is kept of it");
        launcherSays("{\"live\":true,\"cape\":\"gold\"}");
        assertFalse(c.takeLive(), "the same once more is no news");
        launcherSays("{}");
        assertTrue(c.takeLive());
        assertFalse(WindowFrame.on());
        // „Nigdy”, here or in the launcher: going live changes nothing any more
        WindowFrame.pick(WindowFrame.Mode.NEVER);
        launcherSays("{\"live\":true}");
        assertFalse(WindowFrame.on());
    }

    /** The streamer of 2 January: tried the switch of 3.0.6 and put it back – its file says „off” and knows nothing of „never”. Going live helps all the same. */
    @Test
    void switchedOffBeforeThereWereThreeChoices() throws Exception {
        Path file = Hammer.config().directory().resolve("hammerclient.json");
        Files.write(file, "{\"borderless\":false,\"borderlessAt\":1798700000000}".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        Hammer.init(new FakePlatform(dir));
        Config c = Hammer.config();
        assertEquals(1798700000000L, c.borderlessAt);
        launcherSays("{\"live\":true,\"borderless\":{\"at\":1798700000000,\"on\":false}}");
        assertEquals(WindowFrame.Mode.LIVE, WindowFrame.mode());
        assertTrue(WindowFrame.on());
        // … and switched on with it, it stays on, live or not
        launcherSays("{\"borderless\":{\"at\":1798700000001,\"on\":true}}");
        assertEquals(WindowFrame.Mode.ALWAYS, WindowFrame.mode());
        assertTrue(WindowFrame.on());
    }

    /** Minecraft 26.3 and newer does it with an option of its own: that one is the truth – only what a live took for a while is not the player's pick. */
    @Test
    void theGamesOwnOptionIsTheTruth() {
        FakePlatform game = new FakePlatform(dir);
        game.bareByGame = true;
        Hammer.init(game);
        Config c = Hammer.config();
        assertEquals(WindowFrame.Mode.ALWAYS, WindowFrame.mode(), "such a game never has a frame unless it is told to");
        c.borderlessLent = true;
        assertEquals(WindowFrame.Mode.LIVE, WindowFrame.mode());
        c.borderlessLent = false;
        game.bareByGame = false;
        assertEquals(WindowFrame.Mode.LIVE, WindowFrame.mode());
        c.borderlessNever = true;
        assertEquals(WindowFrame.Mode.NEVER, WindowFrame.mode());
    }
}
