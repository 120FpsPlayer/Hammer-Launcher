package pl.hammershop.client.core;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.preview.FakePlatform;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

import static org.junit.jupiter.api.Assertions.*;

/** The emotes and entrances a season gives: played only by who won them, seen by everybody, and what happens round them. */
class SeasonEmotesTest {
    private static Config with(String unlocked) throws Exception {
        Path dir = Files.createTempDirectory("hammer-season");
        Files.writeString(dir.resolve("hammerclient-launcher.json"), "{\"plus\":{\"active\":true,\"until\":0},\"unlocked\":{\"emotes\":[" + unlocked + "]}}");
        return Config.load(dir);
    }

    private static FakePlatform platform;
    private static long stamp = System.currentTimeMillis();

    @BeforeAll
    static void start() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-season"));
        Hammer.init(platform);
    }

    /** The launcher writes its file anew while the game runs. */
    private static void launcher(String json) throws Exception {
        Path file = platform.dir.resolve("hammerclient-launcher.json");
        Files.writeString(file, json);
        Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(stamp += 5000));
        assertTrue(Hammer.config().reloadLook());
    }

    @Test
    void onlyWhoWonOneMayPlayIt() throws Exception {
        Config none = with(""), one = with("\"s2skate\"");
        for (String id : Emotes.SEASON) {
            assertTrue(Emotes.known(id), "every client can draw it");
            assertFalse(Emotes.IDS.contains(id) || Emotes.DUO.contains(id));
            assertTrue(Seasons.of(Config.UNLOCKED_EMOTES, id) > 0, id);
            assertFalse(Emotes.allowed(id, true, none), "Hammer+ never lends it");
            assertEquals(id.equals("s2skate"), Emotes.allowed(id, false, one), id);
            assertFalse(("emote." + id).equals(Hammer.t("emote." + id)), id + " has a name");
        }
        assertEquals(Styles.ofSeasons("emote").keySet(), new java.util.LinkedHashSet<>(Emotes.SEASON), "the list the website and the launcher have");
    }

    @Test
    void theWheelShowsThemAfterTheOthersOnceTheyAreWon() throws Exception {
        int before = Emotes.duoPage(), pages = Emotes.pages(), n = Emotes.IDS.size();
        assertEquals(Emotes.IDS, Emotes.wheel(), "nothing to look at for who has none");
        try {
            launcher("{\"unlocked\":{\"emotes\":[\"s3swim\",\"s1forging\"]}}");
            // the next two free slots – a page more only when the last one is full
            int more = (n + 2 + Emotes.PAGE - 1) / Emotes.PAGE - (n + Emotes.PAGE - 1) / Emotes.PAGE;
            assertEquals(before + more, Emotes.duoPage());
            assertEquals(pages + more, Emotes.pages());
            assertEquals("s1forging", Emotes.at(n / Emotes.PAGE, n % Emotes.PAGE));
            assertEquals("s3swim", Emotes.at((n + 1) / Emotes.PAGE, (n + 1) % Emotes.PAGE));
            assertNull(Emotes.at((n + 2) / Emotes.PAGE, 7), "the rest of that page is empty");
            assertEquals("highfive", Emotes.at(Emotes.duoPage(), 0));
        } finally {
            launcher("{}");
        }
        assertEquals(before, Emotes.duoPage());
    }

    @Test
    void theFigureStaysNearItsPlaceAndEndsStandingOnIt() {
        float[] pose = new float[Emotes.SIZE], rig = new float[EmoteRig.SIZE], last = new float[EmoteRig.SIZE];
        for (String id : Emotes.SEASON) {
            float len = Emotes.length(id) / 1000f, most = 0;
            for (float t = 0; t <= len; t += 1 / 60f) {
                Emotes.pose(id, t, pose);
                EmoteRig.stand(rig);
                EmoteRig.apply(pose, rig);
                for (float v : rig) assertTrue(Float.isFinite(v), id + " at " + t);
                most = Math.max(most, (float) Math.hypot(rig[EmoteRig.BODY], rig[EmoteRig.BODY + 2] ));
                // nothing jumps: no joint goes more than a few pixels in a sixtieth of a second
                if (t > 0) for (int p = 0; p < EmoteRig.SIZE; p += 6) for (int k = 0; k < 3; k++) assertTrue(Math.abs(rig[p + k] - last[p + k]) < 3.2f, id + " at " + t + ": part " + p / 6 + " jumps " + (rig[p + k] - last[p + k]));
                System.arraycopy(rig, 0, last, 0, rig.length);
            }
            assertTrue(most < 17, id + " goes " + most + " pixels away");
            Emotes.pose(id, len, pose);
            assertEquals(0, pose[Emotes.WEIGHT], 1e-5);
        }
    }

    @Test
    void sparksFlyWhenTheHammerComesDown() {
        List<Integer> sparks = new ArrayList<>();
        int[] n = new int[1];
        for (int tick = 0; tick * 0.05f < 4.4f; tick++) {
            n[0] = 0;
            EmoteEffects.tick("s1forging", tick * 0.05f, 0, 64, 0, 0, new Random(tick), (type, x, y, z, color, size, vx, vy, vz) -> {
                assertTrue(Double.isFinite(x + y + z + vx + vy + vz));
                if (type.equals("crit")) n[0]++;
                // the anvil stands ahead of the player (yaw 0 looks along +z)
                if (type.equals("crit")) assertTrue(z > 0.5 && z < 0.9 && y > 64.3 && y < 64.9);
            });
            if (n[0] > 0) sparks.add(tick);
        }
        assertEquals(Emotes.FORGE_HITS.length, sparks.size(), "one fan a blow: " + sparks);
        for (int i = 0; i < sparks.size(); i++) assertEquals(Emotes.FORGE_HITS[i], sparks.get(i) * 0.05f, 0.051f);
        for (String id : List.of("s2skate", "s3swim")) {
            int[] all = new int[1];
            for (int tick = 0; tick * 0.05f < 5.2f; tick++) EmoteEffects.tick(id, tick * 0.05f, 0, 64, 0, 90, new Random(tick), (type, x, y, z, color, size, vx, vy, vz) -> all[0]++);
            assertTrue(all[0] > 100 && all[0] < 700, id + ": " + all[0]);
        }
    }

    @Test
    void theSkatesAreThereOnlyForWhoWearsNoShoes() {
        assertNull(EmoteEffects.propItem("nod", null));
        assertNull(EmoteEffects.propItem(null, null));
        Cosmetics.Item skates = Cosmetics.item(Cosmetics.SHOES, "s2skates");
        assertSame(skates, EmoteEffects.propItem("s2skate", null));
        assertNull(EmoteEffects.propItem("s2skate", new Cosmetics.Look(null, null, null, null, null, null, java.util.Map.of(Cosmetics.SHOES, "sneakers"))));
        assertTrue(EmoteEffects.holding("s2skate", 1f));
        assertTrue(EmoteEffects.holding("s1forging", 1f));
        assertFalse(EmoteEffects.holding("s1forging", 0.05f));
        assertFalse(EmoteEffects.holding("s3swim", 1f));
    }
}
