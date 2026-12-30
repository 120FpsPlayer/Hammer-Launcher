package pl.hammershop.client.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The capes of layers ({@link CapeDesign2}): the game draws exactly what the launcher's Kreator peleryny showed. */
class CapeDesign2Test {
    private static JsonObject fixture() throws Exception {
        try (InputStream in = CapeDesign2Test.class.getResourceAsStream("/capedesign2-fixture.json")) {
            assertNotNull(in, "capedesign2-fixture.json");
            return JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject();
        }
    }

    @Test
    void drawsTheSamePixelsAsTheLauncher() throws Exception {
        JsonObject valid = fixture().getAsJsonObject("valid");
        assertTrue(valid.size() >= 200, "every pattern in every size, every frame, every shape");
        for (Map.Entry<String, JsonElement> e : valid.entrySet()) {
            CapeDesign2.Design d = CapeDesign2.parse(e.getKey());
            assertNotNull(d, e.getKey());
            assertEquals(e.getValue().getAsString(), CapeDesign.hash(CapeDesign2.pixels(d)), e.getKey());
        }
    }

    @Test
    void refusesWhatIsNotADesign() throws Exception {
        for (JsonElement e : fixture().getAsJsonArray("invalid")) {
            assertNull(CapeDesign2.parse(e.getAsString()), e.getAsString());
            assertFalse(CapeDesign.valid(e.getAsString()), e.getAsString());
        }
        assertNull(CapeDesign2.parse(null));
    }

    /** Both kinds of codes are worn, and a picture is handed out once it is drawn – never waited for. */
    @Test
    void aPictureIsDrawnBesideTheGame() throws Exception {
        String two = fixture().getAsJsonObject("valid").entrySet().iterator().next().getKey();
        for (String code : new String[] {two, "stars-3b1f7a-ffd166-moon-ffd166-silver"}) {
            assertTrue(CapeDesign.valid(code));
            assertTrue(("textures/capes/design/" + code + ".png").matches("[a-z0-9/._-]+"), "a name the game takes for a texture");
            byte[] png = CapeDesign.drawn(code);
            assertNull(png, "on its way");
            for (int k = 0; k < 500 && png == null; k++) {
                Thread.sleep(10);
                png = CapeDesign.drawn(code);
            }
            assertNotNull(png);
            java.awt.image.BufferedImage img = javax.imageio.ImageIO.read(new ByteArrayInputStream(png));
            assertEquals(2, img.getWidth() / img.getHeight());
            assertEquals(code.equals(two) ? 512 : 128, img.getWidth());
            assertEquals(255, img.getRGB(img.getWidth() / 32, img.getHeight() / 8) >>> 24);
        }
        byte[] none = null;
        CapeDesign.drawn("k2nothing");
        for (int k = 0; k < 500 && none == null; k++) {
            Thread.sleep(10);
            none = CapeDesign.drawn("k2nothing");
        }
        assertEquals(0, none.length, "no picture: said once, so nobody asks for ever");
        var look = Cosmetics.parseLook(JsonParser.parseString("{\"cape\":\"design\",\"capeDesign\":\"" + two + "\"}"));
        assertEquals("design/" + two, look.cape());
    }
}
