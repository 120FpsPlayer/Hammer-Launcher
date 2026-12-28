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
        assertEquals(List.of("sparkle", "flame", "hearts", "snow", "rainbow", "notes", "electric", "magic", "cherry", "stardust",
                "souls", "leaves", "fireflies", "shadow", "ocean", "toxic", "s1ash", "s2hearts", "s3bubbles"), Cosmetics.trails().stream().map(Cosmetics.Trail::id).toList());
        assertEquals(launcher, Cosmetics.trails().stream().map(Cosmetics.Trail::id).toList());
        Set<String> known = Set.of("end_rod", "flame", "small_flame", "heart", "snowflake", "dust", "note", "electric_spark", "enchant", "firework", "cherry", "soul", "soul_flame", "leaf", "firefly", "ash", "falling_water", "spore");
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
    void walkingLeavesALineBehindStandingStillOnlyAGlow() {
        // standing still: one soft speck by the feet once in IDLE_EVERY ticks, on a ring around them
        List<Spawned> still = run("rainbow", 0, 40, 0);
        assertEquals(40 / Trails.IDLE_EVERY, still.size(), "standing still: a glow now and then");
        for (Spawned s : still) {
            double r = Math.hypot(s.x(), s.z());
            assertTrue(Math.abs(r - Trails.IDLE_RADIUS) <= 0.05 * Math.sqrt(2) + 1e-9, "on the ring around the feet: " + r);
        }
        assertEquals(10, run("rainbow", 0, 40, 0.01).size(), "barely moving counts as standing");

        List<Spawned> walk = run("rainbow", 0, 24, 0.2);
        int per = Cosmetics.trail("rainbow").particles().get(0).count();
        assertEquals(24 * per, walk.size(), "the rainbow: a handful of specks every tick");
        assertTrue(per >= 5, "enough to be seen at all");
        assertTrue(Cosmetics.trail("rainbow").particles().get(0).size() >= 1.5f, "big enough to be seen at all");
        // the colours go round the rainbow in order, and every speck lands on the line of the step, behind the player
        int[] colors = Cosmetics.trail("rainbow").particles().get(0).colors();
        for (int i = 0; i < walk.size(); i++) {
            Spawned s = walk.get(i);
            int tick = i / per;
            assertEquals(colors[tick % colors.length], s.color());
            double now = tick * 0.2;
            double last = now - 0.2;
            assertTrue(s.x() <= last + 0.2 * Trails.AHEAD + Trails.SPREAD + 1e-9 && s.x() >= last - 0.2 * Trails.BACK - Trails.SPREAD - 1e-9, "along the step: " + s);
            assertTrue(s.x() < now + Trails.SPREAD, "never far in front of the player: " + s);
            assertTrue(Math.abs(s.z()) <= Trails.SPREAD + 1e-9, "near the line: " + s);
            assertTrue(s.y() >= 64 && s.y() < 64.6, "at the feet: " + s.y());
        }
        List<Spawned> hearts = run("hearts", 0, 60, 0.2);
        assertEquals(20, hearts.stream().filter(s -> s.type().equals("heart")).count(), "a heart once in 3 ticks");
        assertEquals(240, hearts.stream().filter(s -> s.type().equals("dust")).count());
        List<Spawned> flame = run("flame", 0, 10, 0);
        assertTrue(!flame.isEmpty() && flame.stream().allMatch(s -> s.type().equals("dust")), "a flame trail glows with its dust when standing");
        Trails.tick(null, 0, 1, 2, 3, 0, 0, new Random(), (type, x, y, z, color, size, vx, vy, vz) -> {
            throw new AssertionError("no trail, nothing spawned");
        });
    }

    @Test
    void launcherPicturesExistForEveryTrail() {
        JsonArray list = new JsonArray();
        for (Cosmetics.Trail t : Cosmetics.trails()) {
            for (String view : new String[] {"front", "back"}) {
                Path pic = Path.of("..", "..", "hammer-launcher", "src", "renderer", "assets", "cosmetics", (t.season() > 0 ? "trail_" : "") + t.id() + "-" + view + ".png"); // (a season's files are named by slot and id)
                assertTrue(Files.isRegularFile(pic), pic.toString());
            }
            list.add(t.id());
        }
        assertEquals(16 + 3, list.size());
    }
}
