package pl.hammershop.client.core;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonParser;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Hammer+ trails: the list from cosmetics.json, who wears one, and what a walking player leaves behind. */
class TrailsTest {
    private static Config launcher(String json) throws Exception {
        Path dir = Files.createTempDirectory("hammer-trails");
        Files.writeString(dir.resolve("hammerclient-launcher.json"), json);
        return Config.load(dir);
    }

    @Test
    void theSameTrailsAsTheLauncherShows() throws Exception {
        Path ui = Path.of("..", "..", "hammer-launcher", "src", "renderer", "assets", "cosmetics", "cosmetics.json");
        List<String> launcher = new ArrayList<>();
        for (JsonElement e : JsonParser.parseString(Files.readString(ui)).getAsJsonArray()) {
            if ("trail".equals(e.getAsJsonObject().get("slot").getAsString())) launcher.add(e.getAsJsonObject().get("id").getAsString());
        }
        assertEquals(List.of("sparkle", "flame", "hearts", "snow", "rainbow"), Cosmetics.trails().stream().map(Cosmetics.Trail::id).toList());
        assertEquals(launcher, Cosmetics.trails().stream().map(Cosmetics.Trail::id).toList());
        Set<String> known = Set.of("end_rod", "flame", "small_flame", "heart", "snowflake", "dust");
        for (Cosmetics.Trail t : Cosmetics.trails()) {
            assertTrue(!t.particles().isEmpty(), t.id());
            for (Cosmetics.TrailParticle p : t.particles()) {
                assertTrue(known.contains(p.type()), p.type());
                assertTrue(!p.type().equals("dust") || p.colors().length > 0, t.id() + ": dust needs a colour");
            }
        }
    }

    @Test
    void ownTrailOnlyWithHammerPlusAndOthersFromTheServer() throws Exception {
        Config c = launcher("{\"cosmetics\":{\"trail\":\"rainbow\"}}");
        assertEquals("rainbow", c.trail);
        assertEquals("rainbow", Cosmetics.own(c, true).trail());
        assertNull(Cosmetics.own(c, false).trail(), "a trail is Hammer+ only");
        assertTrue(Cosmetics.own(c, false).bare());
        assertTrue(!Cosmetics.own(c, true).bare(), "a trail alone is something worn");
        assertNull(Cosmetics.own(launcher("{\"cosmetics\":{\"trail\":\"lava\"}}"), true).trail(), "unknown ids are dropped");

        assertEquals("hearts", Cosmetics.parseLook(JsonParser.parseString("{\"trail\":\"hearts\",\"wings\":\"angel\"}")).trail());
        assertNull(Cosmetics.parseLook(JsonParser.parseString("{\"trail\":\"angel\"}")).trail(), "wings are not a trail");
        assertNull(Cosmetics.parseLook(JsonParser.parseString("{\"trail\":7}")).trail());
        assertNull(Cosmetics.valid(Cosmetics.WINGS, "rainbow"));
    }

    private record Spawned(String type, double x, double y, double z, int color) {
    }

    private static List<Spawned> run(String id, long from, long to, double step) {
        List<Spawned> out = new ArrayList<>();
        Random rnd = new Random(1);
        for (long t = from; t < to; t++) {
            double x = t * step;
            Trails.tick(Cosmetics.trail(id), t, x, 64, 0, x - step, 0, rnd, (type, px, py, pz, color, size, vx, vy, vz) -> out.add(new Spawned(type, px, py, pz, color)));
        }
        return out;
    }

    @Test
    void walkingLeavesParticlesBehindStandingStillNothing() {
        assertEquals(List.of(), run("rainbow", 0, 40, 0), "standing still");
        assertEquals(List.of(), run("rainbow", 0, 40, 0.01), "barely moving");
        List<Spawned> walk = run("rainbow", 0, 24, 0.2);
        assertEquals(48, walk.size(), "the rainbow: two specks every tick");
        // the colours go round the rainbow in order, and every speck lands near where the player was a tick ago
        int[] colors = Cosmetics.trail("rainbow").particles().get(0).colors();
        for (int i = 0; i < walk.size(); i++) {
            Spawned s = walk.get(i);
            assertEquals(colors[(i / 2) % colors.length], s.color());
            double behind = (i / 2) * 0.2 - 0.2;
            assertTrue(Math.abs(s.x() - behind) <= Trails.SPREAD + 1e-9 && Math.abs(s.z()) <= Trails.SPREAD + 1e-9, "near the last place: " + s);
            assertTrue(s.y() >= 64 && s.y() < 64.6, "at the feet: " + s.y());
        }
        List<Spawned> hearts = run("hearts", 0, 70, 0.2);
        assertEquals(10, hearts.stream().filter(s -> s.type().equals("heart")).count(), "a heart once in 7 ticks");
        assertEquals(70, hearts.stream().filter(s -> s.type().equals("dust")).count());
        assertNotNull(Cosmetics.trail("flame"));
        Trails.tick(null, 0, 1, 2, 3, 0, 0, new Random(), (type, x, y, z, color, size, vx, vy, vz) -> {
            throw new AssertionError("no trail, nothing spawned");
        });
    }

    @Test
    void launcherPicturesExistForEveryTrail() {
        JsonArray list = new JsonArray();
        for (Cosmetics.Trail t : Cosmetics.trails()) {
            for (String view : new String[] {"front", "back"}) {
                Path pic = Path.of("..", "..", "hammer-launcher", "src", "renderer", "assets", "cosmetics", t.id() + "-" + view + ".png");
                assertTrue(Files.isRegularFile(pic), pic.toString());
            }
            list.add(t.id());
        }
        assertEquals(5, list.size());
    }
}
