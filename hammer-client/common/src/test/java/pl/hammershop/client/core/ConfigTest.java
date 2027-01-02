package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** config/hammerclient.json must never keep the mod – or the game – from starting, whatever is in it. */
class ConfigTest {
    private static Path dirWith(String json) throws Exception {
        Path dir = Files.createTempDirectory("hammer-config");
        if (json != null) Files.writeString(dir.resolve("hammerclient.json"), json);
        return dir;
    }

    @Test
    void emptyEntriesLeftByAHandEditAreDropped() throws Exception {
        // "default": null and a module set to null: both used to end in a NullPointerException while loading.
        Config c = Config.load(dirWith("{\"profile\":\"default\",\"profiles\":{\"default\":null,\"pvp\":{\"name\":null,\"modules\":{\"fps\":null,\"cps\":{\"x\":0.5,\"y\":0.25,\"values\":null}}}}}"));
        assertEquals("pvp", c.profile, "the profile that is left");
        assertEquals(1, c.profiles.size());
        Config.Profile p = c.profiles.get("pvp");
        assertEquals("Domyślny", p.name, "a profile always has a name to show");
        assertEquals(1, p.modules.size());
        assertNotNull(p.modules.get("cps").values);
        assertEquals(0.5f, p.modules.get("cps").x);
    }

    @Test
    void aFileThatIsNotSettingsStartsTheDefaultsAndIsKeptAside() throws Exception {
        for (String broken : new String[] {"{\"profiles\":{\"default\":{\"modules\":", "[1,2,3]", "{\"profiles\":\"tak\"}", "\u0000\u0000\u0000"}) {
            Path dir = dirWith(broken);
            Config c = Config.load(dir);
            assertEquals("default", c.profile, broken);
            assertTrue(c.profiles.containsKey("default"), broken);
            assertEquals(broken, Files.readString(dir.resolve("hammerclient.json.broken")), "kept for the player");
            c.save();
            assertNotNull(Config.load(dir).profiles.get("default"));
        }
        // An empty file and no file at all: the defaults, nothing to keep.
        Path empty = dirWith("");
        assertEquals("default", Config.load(empty).profile);
        Path none = dirWith(null);
        assertEquals("default", Config.load(none).profile);
        assertFalse(Files.exists(none.resolve("hammerclient.json.broken")));
    }

    @Test
    void aPositionThatIsNotANumberNeverStopsSaving() throws Exception {
        Path dir = dirWith(null);
        Config c = Config.load(dir);
        Config.ModuleData m = new Config.ModuleData();
        m.x = Float.NaN; // worked out on a window of no size
        m.y = Float.POSITIVE_INFINITY;
        m.values.put("scale", Double.NaN);
        m.values.put("text", "abc");
        c.profiles.get(c.profile).modules.put("fps", m);
        c.hudScale = 1.25f;
        c.save();
        assertTrue(Files.exists(dir.resolve("hammerclient.json")), "written");
        assertFalse(Files.exists(dir.resolve("hammerclient.json.tmp")), "no temporary file left");
        Config back = Config.load(dir);
        assertFalse(Files.exists(dir.resolve("hammerclient.json.broken")), "what was written can be read");
        Config.ModuleData saved = back.profiles.get(back.profile).modules.get("fps");
        assertEquals(-1f, saved.x, "back to the module's default place");
        assertEquals(-1f, saved.y);
        assertEquals("abc", saved.values.get("text"));
        assertEquals(1.25f, back.hudScale);
    }

    private static Path launcherFile(String json) throws Exception {
        Path dir = dirWith(null);
        if (json != null) Files.writeString(dir.resolve("hammerclient-launcher.json"), json);
        return dir;
    }

    private static Config withLauncherFile(String json) throws Exception {
        return Config.load(launcherFile(json));
    }

    @Test
    void theLauncherTurnsTheChristmasLookOn() throws Exception {
        Path dir = launcherFile("{\"shopUrl\":\"https://hammershop.pl\",\"season\":\"christmas\"}");
        Config c = Config.load(dir);
        assertTrue(c.christmas());
        assertEquals("christmas", c.season);
        assertEquals("https://hammershop.pl", c.shopUrl, "the rest of the file is read as before");
        assertTrue(withLauncherFile("{\"season\":\" Christmas \"}").christmas(), "written a little differently");
        // the season is the launcher's: never written into the player's own file
        c.save();
        assertFalse(Files.readString(dir.resolve("hammerclient.json")).contains("season"));
    }

    @Test
    void aLookPickedWhilePlayingIsReadAgain() throws Exception {
        Path dir = launcherFile("{\"discordUrl\":\"https://discord.gg/abc\",\"plus\":{\"active\":true,\"until\":0},\"cape\":\"gold\",\"cosmetics\":{\"wings\":\"angel\",\"halo\":false,\"hat\":\"\",\"pet\":\"\"}}");
        Config c = Config.load(dir);
        assertEquals("", c.trail);
        assertFalse(c.reloadLook(), "nothing new: nothing read");
        Path file = dir.resolve("hammerclient-launcher.json");
        // the launcher writes its file again: a trail picked, the wings taken off, another cape
        Files.writeString(file, "{\"discordUrl\":\"https://discord.gg/other\",\"plus\":{\"active\":true,\"until\":0},\"cape\":\"diamond\",\"cosmetics\":{\"wings\":\"\",\"halo\":false,\"hat\":\"\",\"pet\":\"\",\"trail\":\"rainbow\"}}");
        Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(Files.getLastModifiedTime(file).toMillis() + 5000));
        assertTrue(c.reloadLook());
        assertEquals("rainbow", c.trail);
        assertEquals("", c.wings);
        assertEquals("diamond", c.cape);
        assertTrue(c.plusActive);
        assertEquals("https://discord.gg/abc", c.discordUrl, "the links stay as they were at the start");
        assertFalse(c.reloadLook(), "read once");
        // everything taken off (the launcher leaves "cosmetics" out) and Hammer+ removed
        Files.writeString(file, "{\"plus\":{\"active\":false,\"until\":0},\"cape\":\"\"}");
        Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(Files.getLastModifiedTime(file).toMillis() + 10000));
        assertTrue(c.reloadLook());
        assertEquals("", c.trail);
        assertEquals("", c.cape);
        assertFalse(c.plusActive);
    }

    @Test
    void theLaunchersOrderForTheGameOptionsCountsOnce() throws Exception {
        long before = Config.started;
        try {
            Config.started = 1_000_000;
            // an order left in the file by an earlier game (written before this one started) is never carried out
            Path dir = launcherFile("{\"options\":{\"id\":999999,\"set\":{\"maxFps\":\"260\"}}}");
            Config c = Config.load(dir);
            assertEquals(null, c.takeOptions(), "an old order");
            Path file = dir.resolve("hammerclient-launcher.json");
            // „Tryb laptopa” switched off in the launcher while this game runs (each write gets a later time stamp than the
            // one before: two writes within one millisecond would otherwise look like the same file)
            Files.writeString(file, "{\"options\":{\"id\":1000500,\"set\":{\"maxFps\":\"144\",\"renderDistance\":\"16\",\"simulationDistance\":\"12\",\"particles\":\"0\",\"entityShadows\":\"true\",\"gamma\":\"5\",\"fov\":\"x\"}}}");
            Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(Files.getLastModifiedTime(file).toMillis() + 5000));
            assertTrue(c.reloadLook());
            assertEquals(java.util.Map.of("maxFps", "144", "renderDistance", "16", "simulationDistance", "12", "particles", "0", "entityShadows", "true"), c.takeOptions(), "only the keys of the laptop mode");
            assertEquals(null, c.takeOptions(), "handed over once");
            // the launcher writes the file again for a new look: the same order is not carried out twice
            Files.writeString(file, "{\"cape\":\"gold\",\"options\":{\"id\":1000500,\"set\":{\"maxFps\":\"144\"}}}");
            Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(Files.getLastModifiedTime(file).toMillis() + 10000));
            assertTrue(c.reloadLook());
            assertEquals(null, c.takeOptions());
            // a newer order (the switch turned on again on battery); a broken value is left out
            Files.writeString(file, "{\"options\":{\"id\":1000900,\"set\":{\"maxFps\":\"60\",\"renderDistance\":\"8 chunks\",\"entityShadows\":\"false\"}}}");
            Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(Files.getLastModifiedTime(file).toMillis() + 15000));
            assertTrue(c.reloadLook());
            assertEquals(java.util.Map.of("maxFps", "60", "entityShadows", "false"), c.takeOptions());
            // an order written while the game was still starting is carried out too
            Path lateDir = launcherFile("{\"options\":{\"id\":1000001,\"set\":{\"renderDistance\":\"12\"}}}");
            Config late = Config.load(lateDir);
            assertEquals(java.util.Map.of("renderDistance", "12"), late.takeOptions());
            // nothing of it is ever written into the player's own file
            late.save();
            assertFalse(Files.readString(lateDir.resolve("hammerclient.json")).contains("options"));
        } finally {
            Config.started = before;
        }
    }

    @Test
    void aHalfWrittenFileIsReadOnTheNextRound() throws Exception {
        Path dir = launcherFile("{\"plus\":{\"active\":true,\"until\":0},\"cosmetics\":{\"trail\":\"snow\"}}");
        Config c = Config.load(dir);
        Path file = dir.resolve("hammerclient-launcher.json");
        Files.writeString(file, "{\"plus\":{\"active\":true,\"un");
        Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(Files.getLastModifiedTime(file).toMillis() + 5000));
        assertFalse(c.reloadLook());
        assertEquals("snow", c.trail, "what was worn stays");
        assertTrue(c.plusActive);
        Files.writeString(file, "{\"plus\":{\"active\":true,\"until\":0},\"cosmetics\":{\"trail\":\"hearts\"}}");
        Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(Files.getLastModifiedTime(file).toMillis() + 5000));
        assertTrue(c.reloadLook());
        assertEquals("hearts", c.trail);
    }

    @Test
    void withoutTheSeasonTheMenusLookAsAlways() throws Exception {
        String[] files = {
                null, "{}", "{\"shopUrl\":\"https://hammershop.pl\"}", "{\"season\":null}", "{\"season\":\"\"}", "{\"season\":\"easter\"}",
                "{\"season\":\"christmas2\"}", "{\"season\":\"x-christmas\"}", "{\"season\":1}", "{\"season\":true}", "{\"season\":[\"christmas\"]}",
                "{\"season\":{\"name\":\"christmas\"}}", "{\"season\":\"christmas\"", "[\"christmas\"]", "season=christmas", "",
        };
        for (String json : files) {
            Config c = withLauncherFile(json);
            assertFalse(c.christmas(), String.valueOf(json));
            assertEquals("", c.season, String.valueOf(json));
        }
    }

    @Test
    void aBrokenValueElsewhereInTheLauncherFileKeepsTheSeason() throws Exception {
        Config c = withLauncherFile("{\"plus\":{\"active\":true,\"until\":\"soon\"},\"season\":\"christmas\"}");
        assertTrue(c.christmas());
    }

    @Test
    void savingReplacesTheFileInOneStep() throws Exception {
        Path dir = dirWith(null);
        Config c = Config.load(dir);
        c.accent = "blue";
        c.save();
        String first = Files.readString(dir.resolve("hammerclient.json"));
        c.accent = "green";
        c.save();
        String second = Files.readString(dir.resolve("hammerclient.json"));
        assertTrue(first.contains("blue") && second.contains("green"));
        try (var files = Files.list(dir)) {
            assertEquals(1, files.count(), "only hammerclient.json is left in the folder");
        }
    }
}
