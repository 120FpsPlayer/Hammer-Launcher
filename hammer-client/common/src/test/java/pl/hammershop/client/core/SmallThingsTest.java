package pl.hammershop.client.core;

import com.google.gson.JsonObject;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.module.feature.StreamerMode;
import pl.hammershop.client.preview.FakePlatform;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Small things a search through the whole client found (December 2026), each with the situation it went wrong in. */
class SmallThingsTest {
    private static final String A = "0123456789abcdef0123456789abcdef";
    @TempDir
    Path dir;
    private FakePlatform platform;

    @BeforeEach
    void start() {
        platform = new FakePlatform(dir);
        Hammer.init(platform);
    }

    @AfterEach
    void tidy() {
        platform.language = "pl_pl";
        Hammer.tick();
        Emotes.clear();
        assertEquals(0, Hammer.problemCount());
    }

    /** The game's language changed while playing: numbers and the titles over the heads change with the texts. */
    @Test
    void numbersFollowTheLanguage() {
        Hammer.tick();
        assertEquals("1,5", Fmt.num(1.5, 1));
        platform.language = "en_us";
        Hammer.tick();
        assertEquals("1.5", Fmt.num(1.5, 1));
        assertEquals("titles_en", Titles.sheet().texture);
        platform.language = "PL_pl";
        Hammer.tick();
        assertEquals("1,5", Fmt.num(1.5, 1));
        assertEquals("titles_pl", Titles.sheet().texture);
    }

    /** „Słaby komputer” lowers the sky once, also when Niebo is off at the start – not in the middle of what the player picks later. */
    @Test
    void theWeakPresetReachesASkyThatIsOff(@TempDir Path other) throws Exception {
        Files.writeString(other.resolve("hammerclient-launcher.json"), "{\"graphics\":\"low\"}");
        Hammer.init(new FakePlatform(other));
        assertFalse(Modules.sky.enabled());
        Modules.sky.setEnabled(true);
        assertEquals(Skies.Look.LOW, Modules.sky.look().quality);
        assertFalse(Modules.sky.launcherGraphics("low"), "asked once");
    }

    /** A damaged list of the player's is kept beside, not written over. */
    @Test
    void aBrokenFileIsKept(@TempDir Path other) throws Exception {
        Path in = Files.createDirectories(other.resolve("hammerclient"));
        for (String name : List.of("waypoints.json", "todo.json", "servers.json")) Files.writeString(in.resolve(name), "{\"mc.example.pl\": [{\"name\": \"Dom\", ");
        Waypoints.load(other);
        Todo.load(other);
        ServerMemory.load(other);
        assertTrue(Waypoints.of("mc.example.pl").isEmpty());
        assertTrue(Todo.add("mc.example.pl", "zbierz drewno"));
        Todo.save();
        for (String name : List.of("waypoints.json", "todo.json", "servers.json")) {
            assertTrue(Files.readString(in.resolve(name + ".broken")).contains("Dom"), name);
        }
        assertTrue(Files.readString(in.resolve("todo.json")).contains("zbierz drewno"));
    }

    /** The website's answer comes on a thread of the web client: the players around are looked through (and the camera turned) on the game's. */
    @Test
    void duoAnswersWaitForTheGame() throws Exception {
        platform.around = List.of(new Game.Nearby(A, "Kasia", platform.px + 1, platform.py, platform.pz));
        Modules.emotes.setEnabled(true);
        Thread web = new Thread(() -> Emotes.answered(List.of(), "{\"emotes\":{},\"invite\":{\"from\":\"" + A + "\",\"emote\":\"highfive\",\"ago\":0,\"left\":9000}}", System.currentTimeMillis(), "me"));
        web.start();
        web.join();
        assertNull(Duo.offer(), "nothing happened on that thread");
        Emotes.later();
        assertNotNull(Duo.offer());
        assertEquals("Kasia", Duo.offer().name());
        // rubbish in an answer never reaches the game as an error
        Emotes.answered(List.of(A), "{\"emotes\":{\"" + A + "\":{\"emote\":\"wave\",\"ago\":\"wczoraj\"}}}", 0, "me");
        Emotes.later();
    }

    /** A chat switched off for the account is asked about again after a while: it may be on again in the launcher. */
    @Test
    void aChatThatWasOffIsLookedAtAgain() {
        JsonObject off = new JsonObject();
        off.addProperty("off", true);
        Chats.accept(off, true);
        long now = System.currentTimeMillis();
        assertEquals(Chats.Status.DISABLED, Chats.status());
        assertFalse(Chats.mayAsk(now));
        assertTrue(Chats.mayAsk(now + Chats.ASK_AGAIN_MS + 1000));
        Chats.clear();
    }

    /** Another picture for the own cape, put in by the launcher while the game runs, is read; the same one is not read again. */
    @Test
    void theOwnCapePictureIsReadAgain() throws Exception {
        Config c = Hammer.config();
        c.cape = Capes.CUSTOM;
        c.plusActive = true;
        platform.imageSize = new int[] {64, 32};
        Path file = c.customCapeImage();
        Files.createDirectories(file.getParent());
        Files.write(file, new byte[] {1});
        Capes.lookAgain();
        assertEquals(Capes.CUSTOM, Capes.own(c, true));
        assertEquals(1, platform.loaded.size());
        Capes.lookAgain();
        assertEquals(Capes.CUSTOM, Capes.own(c, true));
        assertEquals(1, platform.loaded.size(), "the same file");
        Files.write(file, new byte[] {1, 2, 3});
        Files.setLastModifiedTime(file, FileTime.fromMillis(System.currentTimeMillis() + 5000));
        Capes.lookAgain();
        assertEquals(Capes.CUSTOM, Capes.own(c, true));
        assertEquals(2, platform.loaded.size());
        Files.delete(file);
        Capes.lookAgain();
        assertNull(Capes.own(c, true), "taken away: no cape");
    }

    /** Turbo switched off the sky a mood had on; with the mood gone it does not come back as if it were the player's. */
    @Test
    void turboGivesBackOnlyThePlayersOwn() {
        assertFalse(Modules.sky.enabled());
        Modules.moods.setEnabled(true);
        assertTrue(Modules.sky.enabled(), "the mood's sky");
        Modules.turbo.setEnabled(true);
        assertFalse(Modules.sky.enabled());
        Modules.moods.setEnabled(false);
        Modules.turbo.setEnabled(false);
        assertFalse(Modules.sky.enabled(), "the player never had it on");
        // the mood still on: its sky comes back
        Modules.moods.setEnabled(true);
        Modules.turbo.setEnabled(true);
        Modules.turbo.setEnabled(false);
        assertTrue(Modules.sky.enabled());
        Modules.moods.setEnabled(false);
        assertFalse(Modules.sky.enabled());
        // the player's own sky: back in any case
        Modules.sky.setEnabled(true);
        Modules.turbo.setEnabled(true);
        assertFalse(Modules.sky.enabled());
        Modules.moods.setEnabled(true);
        Modules.moods.setEnabled(false);
        Modules.turbo.setEnabled(false);
        assertTrue(Modules.sky.enabled());
        Modules.sky.setEnabled(false);
    }

    /** Colour codes written into the text (old plugins) neither hide a nick from „Tryb streamera” nor a private message. */
    @Test
    void streamerModeReadsColourCodes() {
        assertEquals("§7<§aJa§7> hej", StreamerMode.replaceNick("§7<§aSteve§7> hej", "Steve", "Ja"));
        assertEquals("aSteve", StreamerMode.replaceNick("aSteve", "Steve", "Ja"), "another name");
        assertTrue(StreamerMode.privateMessage("§7[§aAla §7-> §bme§7] hej", null));
    }

    /** L13: what the launcher does not name is at its default – „Przywróć domyślne” reaches every instance. */
    @Test
    void effectsGoBackToTheirDefaults() {
        Modules.killEffects.setEnabled(true);
        for (Setting<?> s : Modules.killEffects.settings) if (s instanceof Setting.Slider slider) slider.set(slider.min);
        assertEquals(0.5f, Modules.killEffects.amount());
        JsonObject effects = Json.parse("{\"killfx\":{\"at\":" + (System.currentTimeMillis() + 60_000) + ",\"on\":true,\"set\":{\"kill_style\":\"kill_cards\"}}}").getAsJsonObject();
        assertTrue(EffectSync.apply(effects));
        assertEquals(1f, Modules.killEffects.amount());
        assertEquals("kill_cards", FxScenes.KILLS[Modules.killEffects.style()]);
        assertTrue(Modules.killEffects.enabled());
    }
}
