package pl.hammershop.client.core;

import com.google.gson.JsonObject;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import pl.hammershop.client.Hammer;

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
        assertEquals(30, Styles.TITLES.size());
        assertEquals(8, Styles.EARNED_TITLES.size());
        assertEquals(List.of("title_ceo"), Styles.OWNER_TITLES);
        assertEquals(List.of("title_plus"), Styles.PLUS_TITLES);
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
        // what the seasons gave is known, but in none of the lists of what one can get
        assertEquals(List.of(2, 1, 2), List.of(Styles.TITLE, Styles.ENTRANCE, Styles.SPRAY).stream().map(slot -> Styles.ofSeasons(slot).size() / 3).toList());
        for (String slot : List.of(Styles.TITLE, Styles.ENTRANCE, Styles.SPRAY)) {
            for (Map.Entry<String, Integer> e : Styles.ofSeasons(slot).entrySet()) {
                assertEquals(e.getKey(), Styles.valid(slot, e.getKey()));
                assertEquals(e.getValue(), Styles.season(slot, e.getKey()));
                assertTrue(e.getKey().startsWith(slot + "_s" + e.getValue()), e.getKey());
                assertFalse(Styles.TITLES.contains(e.getKey()) || Styles.ENTRANCES.contains(e.getKey()) || Styles.SPRAYS.contains(e.getKey()), e.getKey());
            }
        }
        assertEquals(0, Styles.season(Styles.TITLE, "title_boss"));
    }

    @Test
    void wornOnlyWithHammerPlusSetOrOwned() throws Exception {
        String look = "\"cosmetics\":{\"title\":\"title_pvpking\",\"entrance\":\"entrance_glitch\",\"walk\":\"walk_ninja\",\"pose\":\"pose_think\"}";
        Config c = launcher("{" + look + ",\"plusSet\":{\"title\":[\"title_pvpking\"],\"spray\":[\"spray_crown\"]},\"unlocked\":{\"spray\":[\"spray_wolf\"]}}");
        assertEquals(Map.of("title", "title_pvpking", "entrance", "entrance_glitch", "walk", "walk_ninja", "pose", "pose_think"), c.styles);
        assertNull(Styles.own(c, Styles.TITLE, false));
        assertNull(Styles.own(c, Styles.TITLE, true), "a title is bought or earned, Hammer+ never lends one – whatever the set says (the owner, 27 December)");
        assertEquals("title_pvpking", Styles.own(launcher("{" + look + ",\"unlocked\":{\"title\":[\"title_pvpking\"]}}"), Styles.TITLE, false));
        assertNull(Styles.own(c, Styles.ENTRANCE, true), "not in the set");
        assertEquals("entrance_glitch", Styles.own(launcher("{" + look + ",\"unlocked\":{\"entrance\":[\"entrance_glitch\"]}}"), Styles.ENTRANCE, false));
        assertEquals(List.of(true, false, true, true, false), List.of(Styles.maySpray(c, "spray_gg", false), Styles.maySpray(c, "spray_crown", false),
                Styles.maySpray(c, "spray_crown", true), Styles.maySpray(c, "spray_wolf", false), Styles.maySpray(c, "spray_duck", true)));
        assertTrue(launcher("{\"cosmetics\":{\"title\":\"title_nowszy\",\"entrance\":5,\"walk\":\"pose_think\",\"pose\":\"pose_nowsza\"}}").styles.isEmpty(), "a newer title is left out");
        // a way of walking and a pose: with Hammer+ or bought, like the entrance
        assertEquals("walk_ninja", Styles.own(launcher("{" + look + "}"), Styles.WALK, true));
        assertNull(Styles.own(launcher("{" + look + "}"), Styles.WALK, false));
        assertNull(Styles.own(launcher("{" + look + ",\"plusSet\":{\"walk\":[\"walk_king\"]}}"), Styles.WALK, true), "not in the set of Hammer+");
        assertEquals("pose_think", Styles.own(launcher("{" + look + ",\"unlocked\":{\"pose\":[\"pose_think\"]}}"), Styles.POSE, false));
    }

    @Test
    void aTitleStandsOverTheOwnName() throws Exception {
        java.nio.file.Files.writeString(tmp.resolve("hammerclient-launcher.json"), "{\"unlocked\":{\"title\":[\"title_pvpking\"]}}");
        pl.hammershop.client.preview.FakePlatform p = new pl.hammershop.client.preview.FakePlatform(tmp);
        Hammer.init(p);
        Config c = Hammer.config();
        c.plusActive = false;
        c.styles = Map.of();
        assertFalse(Hammer.ownNameTag(), "without a title the game shows no name of one's own, as always");
        Config owner = launcher("{\"cosmetics\":{\"title\":\"title_ceo\"},\"unlocked\":{\"title\":[\"title_ceo\"]}}");
        assertEquals("title_ceo", Styles.own(owner, Styles.TITLE, false));
        // nobody else gets „CEO”: not with Hammer+ and its set
        assertNull(Styles.own(launcher("{\"cosmetics\":{\"title\":\"title_ceo\"},\"plusSet\":{\"title\":[\"title_pvpking\"]}}"), Styles.TITLE, true));
        // „Hammer+” goes with a running Hammer+ and leaves with it, whatever set the launcher sends
        for (String set : List.of("", ",\"plusSet\":{\"title\":[]}")) {
            Config plus = launcher("{\"cosmetics\":{\"title\":\"title_plus\"}" + set + "}");
            assertEquals("title_plus", Styles.own(plus, Styles.TITLE, true));
            assertNull(Styles.own(plus, Styles.TITLE, false));
        }
        c.plusActive = true;
        c.plusUntil = 0;
        c.styles = Map.of(Styles.TITLE, "title_pvpking");
        assertTrue(Titles.on());
        assertFalse(Hammer.ownNameTag(), "a title over the head brings no nick along: that has its own switch");
        pl.hammershop.client.module.Modules.ownName.setEnabled(true);
        assertTrue(Hammer.ownNameTag());
        pl.hammershop.client.module.Modules.streamer.setEnabled(true);
        assertFalse(Hammer.ownNameTag(), "streamer mode hides the nick here too");
        pl.hammershop.client.module.Modules.streamer.setEnabled(false);
        pl.hammershop.client.module.Modules.ownName.setEnabled(false);
        assertFalse(Hammer.ownNameTag(), "off is off");
    }

    @Test
    void othersWearWhatTheWebsiteSays() {
        String id = "c".repeat(32);
        JsonObject look = Json.parse("{\"title\":\"title_og\",\"wings\":\"angel\",\"walk\":\"walk_king\"}").getAsJsonObject();
        Styles.accept(id, look);
        assertEquals(Map.of("title", "title_og", "walk", "walk_king"), Styles.others(id));
        Styles.accept(id, null);
        assertEquals(Map.of(), Styles.others(id));
    }
}
