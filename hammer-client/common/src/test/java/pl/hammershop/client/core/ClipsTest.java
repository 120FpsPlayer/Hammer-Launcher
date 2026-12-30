package pl.hammershop.client.core;

import com.google.gson.JsonObject;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.preview.FakePlatform;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** „Klipy”: the game asks with one small file, the launcher answers with another – and the player always hears what came of it. */
class ClipsTest {
    private FakePlatform platform;
    private Path state, order;

    @BeforeEach
    void fresh() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-clips"));
        platform.inWorld = true;
        Hammer.init(platform);
        state = platform.configDir().resolve(Clips.STATE);
        order = platform.configDir().resolve(Clips.ORDER);
        Clips.forget();
    }

    @AfterEach
    void tidy() {
        Clips.forget();
    }

    private void launcher(String text) throws Exception {
        Files.writeString(state, text);
        for (int i = 0; i < 10; i++) Clips.tick();
    }

    private void press() {
        platform.pressed.add(Keys.CLIP.id);
        Clips.tick();
    }

    private JsonObject asked() throws Exception {
        return Json.parse(Files.readString(order)).getAsJsonObject();
    }

    @Test
    void theKeyAsksAndTheAnswerIsShown() throws Exception {
        launcher("{\"v\":1,\"on\":true,\"seconds\":45,\"ready\":true}");
        press();
        JsonObject o = asked();
        assertEquals("key", o.get("why").getAsString());
        assertEquals(Lang.t("clips.note.saving"), Clips.note());
        // once more while it is being made: still one
        long id = o.get("id").getAsLong();
        press();
        assertEquals(id, asked().get("id").getAsLong());
        launcher("{\"v\":1,\"on\":true,\"seconds\":45,\"ready\":true,\"done\":{\"id\":5,\"ok\":true,\"seconds\":3}}");
        assertEquals(Lang.t("clips.note.saving"), Clips.note(), "the answer to another one");
        launcher("{\"v\":1,\"on\":true,\"seconds\":45,\"ready\":true,\"done\":{\"id\":" + id + ",\"ok\":true,\"seconds\":45}}");
        assertEquals(Lang.t("clips.note.saved", 45), Clips.note());
        // and the next one can be asked for
        press();
        assertTrue(asked().get("id").getAsLong() > id);
        launcher("{\"v\":1,\"on\":true,\"seconds\":45,\"ready\":true,\"done\":{\"id\":" + asked().get("id") + ",\"ok\":false,\"error\":\"disk\"}}");
        assertEquals(Lang.t("clips.note.disk"), Clips.note());
    }

    @Test
    void whenItCannotBeThePlayerIsToldWhy() throws Exception {
        press();
        assertEquals(Lang.t("clips.note.launcher"), Clips.note());
        launcher("{\"v\":1,\"on\":false,\"seconds\":30,\"ready\":false}");
        press();
        assertEquals(Lang.t("clips.note.off"), Clips.note());
        launcher("{\"v\":1,\"on\":true,\"seconds\":30,\"ready\":false}");
        press();
        assertEquals(Lang.t("clips.note.starting"), Clips.note());
        assertFalse(Files.exists(order), "nothing was asked for");
        // the size of the picture is told by itself, with the order of before – never a new one
        platform.picture = new int[] {1280, 720};
        launcher("{\"v\":1,\"on\":true,\"seconds\":30,\"ready\":false,\"x\":1}");
        assertEquals("{\"id\":0,\"why\":\"key\",\"w\":1280,\"h\":720}", Files.readString(order));
        platform.picture = null;
        // rubbish in the file changes nothing and breaks nothing
        for (String text : new String[] {"{", "[]", "null", "{\"on\":{}}", "{\"done\":7}"}) launcher(text);
        // the launcher is closed: its file is gone
        Files.delete(state);
        for (int i = 0; i < 10; i++) Clips.tick();
        assertFalse(Clips.state().there());
    }

    @Test
    void aBeatenPlayerOrADeathSavesByItselfOnlyWhenWanted() throws Exception {
        launcher("{\"v\":1,\"on\":true,\"seconds\":30,\"ready\":true}");
        Clips.event("kill");
        Clips.event("death");
        assertFalse(Modules.clips.wants("kill") || Modules.clips.wants("death"), "off until the player picks it");
        for (var s : Modules.clips.settings) if (s instanceof Setting.Bool b) b.set(true);
        assertTrue(Modules.clips.wants("kill") && Modules.clips.wants("death") && !Modules.clips.wants("key"));
        Clips.event("death");
        Clips.tick();
        assertFalse(Files.exists(order), "a moment later, so one sees how it ended");
        Thread.sleep(Clips.AFTER_DEATH_MS + 60);
        Clips.tick();
        assertEquals("death", asked().get("why").getAsString());
    }

    @Test
    void theModuleOffIsOff() throws Exception {
        launcher("{\"v\":1,\"on\":true,\"seconds\":30,\"ready\":true}");
        Modules.clips.setEnabled(false);
        press();
        assertFalse(Files.exists(order));
        Modules.clips.setEnabled(true);
    }
}
