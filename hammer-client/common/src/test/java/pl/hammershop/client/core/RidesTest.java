package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/** „W drodze”: the elytra's looks, the things round a boat and on a horse – what is worn, where it stands, that it covers nobody's view. */
class RidesTest {
    private static final String ASSETS = "/assets/hammerclient/";

    private static Config launcher(String json) throws Exception {
        Path dir = Files.createTempDirectory("hammer-rides");
        Files.writeString(dir.resolve("hammerclient-launcher.json"), json);
        return Config.load(dir);
    }

    private static List<Cosmetics.Item> of(String slot) {
        return Cosmetics.items().stream().filter(i -> i.slot.equals(slot)).toList();
    }

    /** A point (blocks) through a matrix kept column after column. */
    private static float[] at(float[] m, float x, float y, float z) {
        float[] out = new float[3];
        for (int r = 0; r < 3; r++) out[r] = m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r];
        return out;
    }

    @Test
    void wornLikeTheWardrobeButNotOnTheBody() throws Exception {
        assertEquals(List.of("elytra", "boat", "horse"), Cosmetics.TRAVEL_SLOTS);
        for (String slot : Cosmetics.TRAVEL_SLOTS) assertTrue(Config.UNLOCK_SLOTS.contains(slot) && !Cosmetics.WORN_SLOTS.contains(slot), slot);
        String look = "\"cosmetics\":{\"elytra\":\"elytra_dragon\",\"boat\":\"boat_duck\",\"horse\":\"boat_duck\",\"hat\":\"crown\"}";
        Config c = launcher("{" + look + ",\"unlocked\":{\"boat\":[\"boat_duck\"]}}");
        assertEquals(Map.of("elytra", "elytra_dragon", "boat", "boat_duck"), Cosmetics.own(c, true).worn(), "a boat's thing does not fit a horse");
        assertEquals(Map.of("boat", "boat_duck"), Cosmetics.own(c, false).worn(), "without Hammer+ only what is one's own");
        // others': as the website says it; what this client does not know is left out
        Cosmetics.Look other = Cosmetics.parseLook(Json.parse("{\"cape\":\"gold\",\"elytra\":\"elytra_ice\",\"boat\":\"boat_of_tomorrow\",\"horse\":\"horse_royal\"}"));
        assertEquals(Map.of("elytra", "elytra_ice", "horse", "horse_royal"), other.worn());
        assertFalse(other.bare());
        assertTrue(Cosmetics.own(launcher("{\"cosmetics\":{\"elytra\":7,\"boat\":\"yacht\"}}"), true).worn().isEmpty());
        // nothing of it can be reforged
        for (String slot : Cosmetics.TRAVEL_SLOTS) assertFalse(Forge.SLOTS.contains(slot), slot);
        assertTrue(Forge.SLOTS.contains(ItemSkins.ROD));
    }

    @Test
    void everyElytraHasItsStripOfPictures() throws Exception {
        assertTrue(Cosmetics.elytras().size() >= 10);
        for (Cosmetics.Elytra e : Cosmetics.elytras().values()) {
            assertTrue(e.id().matches("elytra_[a-z]{1,24}"), e.id());
            try (InputStream in = getClass().getResourceAsStream(ASSETS + "textures/elytra/" + e.id() + ".png")) {
                assertNotNull(in, e.id());
                BufferedImage strip = ImageIO.read(in);
                int k = strip.getWidth() / Cosmetics.Elytra.W;
                assertEquals(0, strip.getWidth() % Cosmetics.Elytra.W, e.id());
                assertEquals(k * Cosmetics.Elytra.H * e.frames(), strip.getHeight(), e.id());
                for (int f = 0; f < e.frames(); f++) {
                    int top = f * k * Cosmetics.Elytra.H, out = 0, in2 = 0;
                    for (int y = 2 * k; y < 22 * k; y++) for (int x = 0; x < 10 * k; x++) {
                        boolean outside = strip.getRGB(14 * k + x, top + y) >>> 24 > 128, inside = strip.getRGB(12 * k - 1 - x, top + y) >>> 24 > 128;
                        out += outside ? 1 : 0;
                        in2 += outside == inside ? 1 : 0;
                    }
                    int all = 200 * k * k;
                    assertTrue(out > all * 0.45, e.id() + ": a wing, not a rag – " + out + " of " + all);
                    assertTrue(in2 > all * 0.93, e.id() + " " + f + ": from inside the same wing as from outside – " + in2 + " of " + all);
                    // nothing where the game's texture ends beside the wing's faces
                    for (int y = 0; y < 2 * k; y++) for (int x = 0; x < 2 * k; x++) assertEquals(0, strip.getRGB(x, top + y) >>> 24, e.id());
                }
                assertTrue(e.frameAt(1_000_000L) < e.frames());
            }
            assertEquals(e.id(), Cosmetics.valid("elytra", e.id()));
        }
        assertNull(Cosmetics.valid("elytra", "dragon"), "the wings of that name are something else");
        assertNull(Cosmetics.elytra(null));
    }

    @Test
    void theThingsStandInTheVehiclesOwnSpace() {
        for (String slot : List.of("boat", "horse")) {
            List<Cosmetics.Item> all = of(slot);
            assertTrue(all.size() >= 8, slot);
            for (Cosmetics.Item item : all) {
                assertTrue(item.id.startsWith(slot + "_"), item.id);
                int draws = 0, corners = 0;
                for (int i = 0; i < item.parts.size(); i++) {
                    Cosmetics.Part p = item.parts.get(i);
                    assertEquals(Cosmetics.Bone.ROOT, p.bone, item.id);
                    assertTrue(p.parent < i, item.id);
                    draws++;
                    corners += p.vertices();
                    for (int v = 0; v < p.quads.length; v += Cosmetics.STRIDE) {
                        float x = p.px + p.quads[v], y = p.py + p.quads[v + 1], z = p.pz + p.quads[v + 2];
                        assertTrue(Math.abs(x) < 3 && y > -3 && y < 1.6f && Math.abs(z) < 3, item.id + " is a thing on a " + slot + ": " + x + " " + y + " " + z);
                    }
                }
                // what stands still is drawn at once (its boxes merged), however many joints it was built of
                long still = item.parts.stream().filter(p -> p.anim == Cosmetics.Anim.NONE && p.parent < 0).count();
                assertTrue(still <= 5, item.id + ": " + still + " still pieces");
                assertTrue(draws <= 40 && corners < 10_000, item.id + ": " + draws + " draws, " + corners + " corners");
            }
        }
    }

    /** From the driver's eyes (1.17 blocks over the boat): nothing of a boat's thing in front of them reaches higher than well under the horizon. */
    @Test
    void noBoatCoversItsDriversView() {
        float eye = 0.375f - 1.17f; // (in the thing's space y grows downwards from the middle of the hull)
        for (Cosmetics.Item item : of("boat")) {
            for (Cosmetics.Part p : item.parts) {
                boolean low = (p.hide & Cosmetics.HIDE_EYES) != 0;
                if (low) assertTrue(item.low > 0, item.id);
                for (int v = 0; v < p.quads.length; v += Cosmetics.STRIDE) {
                    float x = p.px + p.quads[v], y = p.py + p.quads[v + 1] + (low ? item.low : 0), z = p.pz + p.quads[v + 2];
                    float ahead = -z;
                    if (ahead < 0.5f || Math.abs(x) > ahead) continue; // (beside or behind the driver)
                    double down = Math.toDegrees(Math.atan2(y - eye, Math.hypot(ahead, x)));
                    assertTrue(down > 4, item.id + ": " + Math.round(down) + "° under the horizon at " + x + " " + y + " " + z);
                }
            }
        }
    }

    @Test
    void theFrameIsTheOneOfTheGame() {
        float[] m = new float[16];
        // a boat that looks north (yaw 180): its bow (−z of its things) points to −z, up is up, its left (+x) is west
        Rides.boat(180, 0, 0, 1, 0, m);
        assertArrayEquals(new float[] {0, 0.375f, -1}, at(m, 0, 0, -1), 1e-5f);
        assertArrayEquals(new float[] {-1, 0.375f, 0}, at(m, 1, 0, 0), 1e-5f);
        assertArrayEquals(new float[] {0, 0, 0}, at(m, 0, 6 / 16f, 0), 1e-5f, "the keel lies where the boat is");
        // to the south
        Rides.boat(0, 0, 0, 1, 0, m);
        assertArrayEquals(new float[] {0, 0.375f, 1}, at(m, 0, 0, -1), 1e-5f);
        // hit, it rocks about its long axis … no longer than it is hurt
        Rides.boat(180, 8, 20, 1, 0, m);
        assertNotEquals(0.375f, at(m, 0, 0, -1)[1], 1e-3f);
        Rides.boat(180, -0.5f, 20, 1, 0, m);
        assertEquals(0.375f, at(m, 0, 0, -1)[1], 1e-5f);
        // over bubbles it leans – as far as the game leans it, and stays as big as it is
        Rides.boat(180, 0, 0, 1, 30, m);
        float[] a = at(m, 1, 0, 0), b = at(m, 0, 0, 0);
        assertEquals(1, Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]) + (a[2] - b[2]) * (a[2] - b[2])), 1e-5);
        assertTrue(Math.abs(a[1] - b[1]) > 0.2);
        // a horse stands on the ground (24 pixels under the middle of its model) and is as big as the game draws it
        Rides.horse(180, Rides.size("horse"), 0, m);
        assertEquals(0, at(m, 0, 24 / 16f, 0)[1], 2e-3f);
        assertEquals(1.1f * 21 / 16f, at(m, 0, 3 / 16f, 0)[1], 2e-3f, "its back");
        // rearing, its croup stays where it turns and its shoulders go up
        float before = at(m, 0, 3 / 16f, -12 / 16f)[1];
        Rides.horse(180, 1.1f, 1, m);
        assertTrue(at(m, 0, 3 / 16f, -12 / 16f)[1] > before + 0.5);
        assertEquals(0, Rides.size("llama"));
        assertEquals(0, Rides.size("camel"));
        assertEquals(0, Rides.size(null));
        assertTrue(Rides.size("donkey") < Rides.size("mule") && Rides.size("mule") < Rides.size("skeleton_horse"));
    }
}
