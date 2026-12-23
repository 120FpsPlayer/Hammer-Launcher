package pl.hammershop.client.core;

import com.google.gson.JsonObject;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/** Titles, entrances and graffiti: the lists, the launcher's file, and what other players wear. */
class StylesTest {
    @TempDir
    Path tmp;

    private Config launcher(String json) throws Exception {
        Path d = Files.createDirectories(tmp.resolve("s" + System.nanoTime()));
        Files.writeString(d.resolve("hammerclient-launcher.json"), json);
        return Config.load(d);
    }

    @Test
    void everyIdIsListedOnceUnderItsKind() throws Exception {
        assertEquals(28, Styles.TITLES.size());
        assertEquals(8, Styles.EARNED_TITLES.size());
        assertEquals(12, Styles.ENTRANCES.size());
        assertEquals(24, Styles.SPRAYS.size());
        assertEquals(Styles.FREE_SPRAYS, Styles.SPRAYS.subList(0, Styles.FREE_SPRAYS.size()));
        assertEquals(List.of("sit", "spin", "flip", "dance", "love"), Styles.TRICKS);
        for (String slot : List.of(Styles.TITLE, Styles.ENTRANCE, Styles.SPRAY)) {
            assertEquals(Styles.ids(slot).size(), new HashSet<>(Styles.ids(slot)).size(), slot);
            for (String id : Styles.ids(slot)) assertTrue(id.startsWith(slot + "_"), id);
            assertTrue(Config.UNLOCK_SLOTS.contains(slot), slot);
        }
        assertNull(Styles.valid(Styles.TITLE, "entrance_portal"));
    }

    @Test
    void wornOnlyWithHammerPlusSetOrOwned() throws Exception {
        String look = "\"cosmetics\":{\"title\":\"title_pvpking\",\"entrance\":\"entrance_glitch\"}";
        Config c = launcher("{" + look + ",\"plusSet\":{\"title\":[\"title_pvpking\"],\"spray\":[\"spray_crown\"]},\"unlocked\":{\"spray\":[\"spray_wolf\"]}}");
        assertEquals(Map.of("title", "title_pvpking", "entrance", "entrance_glitch"), c.styles);
        assertNull(Styles.own(c, Styles.TITLE, false));
        assertEquals("title_pvpking", Styles.own(c, Styles.TITLE, true));
        assertNull(Styles.own(c, Styles.ENTRANCE, true), "not in the set");
        assertEquals("entrance_glitch", Styles.own(launcher("{" + look + ",\"unlocked\":{\"entrance\":[\"entrance_glitch\"]}}"), Styles.ENTRANCE, false));
        assertEquals(List.of(true, false, true, true, false), List.of(Styles.maySpray(c, "spray_gg", false), Styles.maySpray(c, "spray_crown", false),
                Styles.maySpray(c, "spray_crown", true), Styles.maySpray(c, "spray_wolf", false), Styles.maySpray(c, "spray_duck", true)));
        assertTrue(launcher("{\"cosmetics\":{\"title\":\"title_nowszy\",\"entrance\":5}}").styles.isEmpty(), "a newer title is left out");
    }

    @Test
    void othersWearWhatTheWebsiteSays() {
        String id = "c".repeat(32);
        JsonObject look = Json.parse("{\"title\":\"title_og\",\"wings\":\"angel\"}").getAsJsonObject();
        Styles.accept(id, look);
        assertEquals(Map.of("title", "title_og"), Styles.others(id));
        Styles.accept(id, null);
        assertEquals(Map.of(), Styles.others(id));
    }
}
