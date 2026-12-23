package pl.hammershop.client.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The capes the client ships: capes.json (what the launcher and the shop know too), the code's list and the pictures. */
class CapesTest {
    private static String text(String path) throws Exception {
        try (java.io.InputStream in = CapesTest.class.getResourceAsStream("/assets/hammerclient/" + path)) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    @Test
    void everyListedCapeIsKnownAndHasItsPicture() throws Exception {
        JsonObject pl = Json.parse(text("lang/pl_pl.json")).getAsJsonObject();
        JsonObject en = Json.parse(text("lang/en_us.json")).getAsJsonObject();
        Set<String> still = new HashSet<>();
        Set<String> names = new HashSet<>();
        int moving = 0;
        for (JsonElement e : Json.parse(text("capes.json")).getAsJsonArray()) {
            JsonObject o = e.getAsJsonObject();
            String id = o.get("id").getAsString();
            assertTrue(names.add(o.get("name").getAsString()), "one Polish name, one cape: " + id);
            assertEquals(o.get("name").getAsString(), pl.get("hammerclient.cape." + id).getAsString(), id);
            assertEquals(o.get("nameEn").getAsString(), en.get("hammerclient.cape." + id).getAsString(), id);
            assertTrue(Capes.known(id), id);
            assertEquals(o.has("free"), Capes.FREE.contains(id), id);
            BufferedImage picture = ImageIO.read(CapesTest.class.getResource("/assets/hammerclient/textures/capes/" + id + ".png"));
            assertNotNull(picture, id);
            int frames = 1;
            Cosmetics.MovingCape cape = Cosmetics.movingCape(id);
            if (o.has("frames")) {
                moving++;
                assertNotNull(cape, id);
                assertFalse(Capes.KNOWN.contains(id), id);
                frames = o.get("frames").getAsInt();
                assertEquals(frames, cape.frames(), id);
                assertEquals(o.get("fps").getAsInt(), cape.fps(), id);
                assertTrue(Capes.KNOWN.contains(cape.fallback()), id + " has a still look-alike");
            } else {
                assertNull(cape, id);
                still.add(id);
            }
            int w = picture.getWidth();
            assertEquals(w / 2 * frames, picture.getHeight(), id + " is in the cape layout");
            assertEquals(0, w % 64, id);
            int s = w / 64;
            for (int f = 0; f < frames; f++) {
                // the outside of the cape is covered everywhere; the corner the layout does not use stays empty
                for (int y = s; y < 17 * s; y += s) for (int x = s; x < 11 * s; x += s) assertTrue(picture.getRGB(x, f * w / 2 + y) >>> 24 > 0, id);
                assertEquals(0, picture.getRGB(w - 1, f * w / 2 + w / 2 - 1) >>> 24, id);
            }
        }
        assertEquals(Capes.KNOWN, still, "the code and capes.json name the same still capes");
        assertTrue(still.size() >= 31 && moving >= 15, still.size() + " still, " + moving + " moving");
    }
}
