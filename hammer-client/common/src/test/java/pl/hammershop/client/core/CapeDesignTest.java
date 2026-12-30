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

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CapeDesignTest {
    private static JsonObject fixture() throws Exception {
        try (InputStream in = CapeDesignTest.class.getResourceAsStream("/capedesign-fixture.json")) {
            assertNotNull(in, "capedesign-fixture.json");
            return JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject();
        }
    }

    /** The launcher (js/capedesign.js) wrote these hashes: the game must draw exactly the same pixels, so others see your design as you made it. */
    @Test
    void drawsTheSamePixelsAsTheLauncher() throws Exception {
        JsonObject valid = fixture().getAsJsonObject("valid");
        assertTrue(valid.size() >= 20);
        for (Map.Entry<String, JsonElement> e : valid.entrySet()) {
            CapeDesign.Design d = CapeDesign.parse(e.getKey());
            assertNotNull(d, e.getKey());
            assertEquals(e.getValue().getAsString(), CapeDesign.hash(CapeDesign.pixels(d)), e.getKey());
        }
    }

    @Test
    void refusesWhatIsNotADesign() throws Exception {
        for (JsonElement e : fixture().getAsJsonArray("invalid")) assertNull(CapeDesign.parse(e.getAsString()), e.getAsString());
        assertNull(CapeDesign.parse(null));
        assertNull(CapeDesign.parse("solid-000000-ffffff-none-000000-none".repeat(2)));
        assertFalse(CapeDesign.valid("gradient-1b2a4a-ff9f43-hammer-ffd166-glitter"));
        assertTrue(CapeDesign.valid("gradient-1b2a4a-ff9f43-hammer-ffd166-gold"));
    }

    /** The PNG the game loads: a valid file with the same pixels (decoded here with the JDK's own reader). */
    @Test
    void writesAPngTheGameCanRead() throws Exception {
        CapeDesign.Design d = CapeDesign.parse("stars-3b1f7a-ffd166-moon-ffd166-silver");
        byte[] png = CapeDesign.picture("stars-3b1f7a-ffd166-moon-ffd166-silver");
        java.awt.image.BufferedImage img = javax.imageio.ImageIO.read(new ByteArrayInputStream(png));
        assertNotNull(img);
        assertEquals(CapeDesign.W, img.getWidth());
        assertEquals(CapeDesign.H, img.getHeight());
        int[] px = CapeDesign.pixels(d);
        int[] back = new int[px.length];
        for (int y = 0; y < CapeDesign.H; y++) {
            for (int x = 0; x < CapeDesign.W; x++) {
                int argb = img.getRGB(x, y);
                int o = (y * CapeDesign.W + x) * 4;
                back[o] = (argb >> 16) & 255;
                back[o + 1] = (argb >> 8) & 255;
                back[o + 2] = argb & 255;
                back[o + 3] = (argb >>> 24) & 255;
            }
        }
        // fully transparent pixels may come back with any colour – only their alpha counts
        for (int k = 0; k < px.length; k += 4) {
            if (px[k + 3] == 0) {
                assertEquals(0, back[k + 3]);
                back[k] = back[k + 1] = back[k + 2] = 0;
            }
        }
        assertArrayEquals(px, back);
    }
}
