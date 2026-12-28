package pl.hammershop.client.preview;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Glass;
import pl.hammershop.client.ui.Theme;

import java.awt.image.BufferedImage;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** „Styl szkła”: words can be read on it over anything, the blur's files say the same as its code, and an old file of settings comes along. */
class GlassTest {
    static FakePlatform platform;

    @BeforeAll
    static void init() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-glass-test"));
        Hammer.init(platform);
    }

    @AfterEach
    void defaults() {
        Config c = Hammer.config(), d = new Config();
        c.glass = d.glass;
        c.glassBlur = d.glassBlur;
        c.glassClear = d.glassClear;
        c.glassRound = d.glassRound;
        c.glassShine = d.glassShine;
        c.glassShadow = d.glassShadow;
        c.glassColor = d.glassColor;
        c.graphics = d.graphics;
    }

    private static double linear(double c) {
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }

    private static double light(int rgb) {
        return 0.2126 * linear((rgb >> 16 & 255) / 255.0) + 0.7152 * linear((rgb >> 8 & 255) / 255.0) + 0.0722 * linear((rgb & 255) / 255.0);
    }

    private static BufferedImage ground(int... rgb) {
        BufferedImage i = new BufferedImage(600, 300, BufferedImage.TYPE_INT_RGB);
        for (int y = 0; y < 300; y++) for (int x = 0; x < 600; x++) i.setRGB(x, y, rgb[(x / 20 + y / 20) % rgb.length]);
        return i;
    }

    /** The lightest spot inside a plate that lies on this ground, against the colour of our letters. */
    private static double contrast(BufferedImage world, boolean blur) {
        Java2DGfx g = new Java2DGfx(600, 300, 2);
        g.behind(world);
        g.noGlass = !blur;
        Glass.plate(new Draw(g), 40, 40, 200, 60, 10, 1, -1);
        BufferedImage out = g.image;
        double worst = 99;
        for (int y = 100; y < 180; y += 3) for (int x = 110; x < 450; x += 3) worst = Math.min(worst, (light(Theme.TEXT) + 0.05) / (light(out.getRGB(x, y)) + 0.05));
        return worst;
    }

    @Test
    void lettersReadOnEverything() {
        BufferedImage[] grounds = {ground(0xFFFFFF), ground(0xF4FAFF, 0xE8F2FA), ground(0x79A6FF), ground(0x7DB84A, 0x5E8F35), ground(0xE8D9A0), ground(0x101014), ground(0xFFFFFF, 0x202020), ground(0xFF7A1E)};
        for (String style : new String[] {Glass.LIGHT, Glass.DARK, Glass.COLOR}) {
            Hammer.config().glass = style;
            for (int i = 0; i < grounds.length; i++) {
                for (boolean blur : new boolean[] {true, false}) {
                    double c = contrast(grounds[i], blur);
                    assertTrue(c >= 2.4, style + (blur ? "" : " without the blur") + ", ground " + i + ": " + c);
                }
            }
        }
    }

    @Test
    void theBlurIsTheSameInEveryPlace() throws Exception {
        Path root = Path.of("").toAbsolutePath();
        while (!Files.exists(root.resolve("tools/gen_glass.py"))) root = root.getParent();
        String py = Files.readString(root.resolve("tools/gen_glass.py"));
        String java = Files.readString(root.resolve("versions/src/main/java/pl/hammershop/client/fabric/GlassBlur.java"));
        List<double[]> a = steps(py.substring(py.indexOf("STEPS ="), py.indexOf("\n", py.indexOf("STEPS ="))), "\\((\\d), ([\\d.]+)\\)");
        List<double[]> b = steps(java.substring(java.indexOf("STEPS = {"), java.indexOf("};", java.indexOf("STEPS = {"))), "\\{(\\d), ([\\d.]+)f\\}");
        assertEquals(Glass.BLUR_STEPS, a.size());
        assertEquals(a.size(), b.size());
        double before = 0;
        for (int i = 0; i < a.size(); i++) {
            assertEquals(a.get(i)[0], b.get(i)[0], "step " + (i + 1));
            assertEquals(a.get(i)[1], b.get(i)[1], "step " + (i + 1));
            double reach = Math.pow(2, a.get(i)[0]) * a.get(i)[1];
            assertTrue(reach > before, "each step blurs more than the one before: " + (i + 1));
            before = reach;
            JsonObject effect = new Gson().fromJson(Files.readString(root.resolve("versions/src/main/resources/assets/hammerclient/post_effect/glass_" + (i + 1) + ".json")), JsonObject.class);
            JsonArray passes = effect.getAsJsonArray("passes");
            int levels = (int) a.get(i)[0];
            assertEquals(2 * levels + 1, passes.size(), "passes of step " + (i + 1));
            assertTrue(effect.getAsJsonObject("targets").getAsJsonObject("hammerclient:glass").get("persistent").getAsBoolean());
            JsonObject second = passes.get(1).getAsJsonObject().getAsJsonObject("uniforms").getAsJsonArray("GlassConfig").get(1).getAsJsonObject();
            assertEquals(a.get(i)[1], second.get("value").getAsDouble(), 1e-6);
        }
    }

    private static List<double[]> steps(String text, String pattern) {
        List<double[]> out = new ArrayList<>();
        Matcher m = Pattern.compile(pattern).matcher(text);
        while (m.find()) out.add(new double[] {Double.parseDouble(m.group(1)), Double.parseDouble(m.group(2))});
        return out;
    }

    @Test
    void theBlurStepsAsideOnAWeakComputer() {
        assertTrue(Glass.on());
        assertEquals(7, Glass.blurStep());
        Hammer.config().glassBlur = 0;
        assertEquals(0, Glass.blurStep());
        Hammer.config().glassBlur = 3;
        assertEquals(1, Glass.blurStep());
        Hammer.config().glassBlur = 100;
        assertEquals(10, Glass.blurStep());
        Hammer.config().graphics = "low";
        assertEquals(0, Glass.blurStep(), "„Słaby komputer”");
        assertTrue(Glass.on(), "still glass, only tinted");
        for (String preset : new String[] {"fps", "balanced", "quality", ""}) {
            Hammer.config().graphics = preset;
            assertEquals(10, Glass.blurStep(), preset);
        }
        Modules.turbo.setEnabled(true);
        assertEquals(0, Glass.blurStep(), "„Tryb turbo”");
        Modules.turbo.setEnabled(false);
        Hammer.config().glass = Glass.CLASSIC;
        assertEquals(0, Glass.blurStep());
        assertFalse(Glass.on());
    }

    @Test
    void anOlderFileGetsTheGlassOnceAndKeepsItsModules() throws Exception {
        Path dir = Files.createTempDirectory("hammer-glass-old");
        Files.writeString(dir.resolve("hammerclient.json"), "{\"version\":2,\"hudFont\":\"minecraft\",\"profile\":\"default\",\"profiles\":{\"default\":{\"name\":\"Mój\",\"modules\":{"
                + "\"clouds\":{\"enabled\":true,\"values\":{\"clouds_height\":32}},\"particles\":{\"enabled\":true,\"values\":{}},\"hitcolor\":{\"values\":{}},\"outline\":{\"enabled\":true,\"values\":{\"color\":4278190335}},"
                + "\"titles\":{\"enabled\":true,\"values\":{\"name\":true}},\"ownname\":{\"enabled\":false,\"values\":{}}}}}}");
        Config c = Config.load(dir);
        assertEquals(3, c.version);
        assertEquals(Glass.LIGHT, c.glass);
        assertEquals("hammer", c.hudFont);
        var modules = c.profiles.get("default").modules;
        assertEquals("clouds_game", modules.get("clouds").values.get("clouds_mode"), "switched on before: as it was");
        assertEquals(32.0, modules.get("clouds").values.get("clouds_height"));
        assertEquals(1.0, modules.get("particles").values.get("particle_amount"));
        assertEquals(4278190335.0, modules.get("outline").values.get("color"), "a colour of one's own stays");
        assertTrue(modules.get("hitcolor").values.isEmpty(), "never switched on: gets the new default");
        c.glass = Glass.CLASSIC;
        c.hudFont = "minecraft";
        c.save();
        c = Config.load(dir);
        assertEquals(Glass.CLASSIC, c.glass, "only once: what the player picks afterwards stays");
        assertEquals("minecraft", c.hudFont);
    }

    @Test
    void numbersOutOfRangeAreTakenBack() throws Exception {
        Path dir = Files.createTempDirectory("hammer-glass-range");
        Files.writeString(dir.resolve("hammerclient.json"), "{\"version\":3,\"glass\":\"??\",\"glassBlur\":900,\"glassClear\":-4,\"glassRound\":1000,\"glassShine\":-1,\"glassShadow\":101,\"glassColor\":-1}");
        Config c = Config.load(dir);
        assertEquals(100, c.glassBlur);
        assertEquals(0, c.glassClear);
        assertEquals(100, c.glassRound);
        assertEquals(0, c.glassShine);
        assertEquals(100, c.glassShadow);
        assertEquals(0xFFFFFF, c.glassColor);
        Config mine = Hammer.config();
        mine.glass = "??";
        contrast(ground(0x336699), true); // an unknown style is drawn like the light one, never not at all
    }

    /** Every setting of the glass changes the picture. */
    @Test
    void everySettingShows() {
        BufferedImage world = ground(0x7DB84A, 0xF4FAFF, 0x79A6FF);
        int base = hash(world);
        List<String> same = new ArrayList<>();
        Config c = Hammer.config();
        Object[][] turns = {
                {"dark", (Runnable) () -> c.glass = Glass.DARK}, {"colour", (Runnable) () -> c.glass = Glass.COLOR}, {"classic", (Runnable) () -> c.glass = Glass.CLASSIC},
                {"clear", (Runnable) () -> c.glassClear = 90}, {"round", (Runnable) () -> c.glassRound = 20}, {"shine", (Runnable) () -> c.glassShine = 0},
                {"shadow", (Runnable) () -> c.glassShadow = 100}, {"own colour", (Runnable) () -> c.glassColor = 0x5CA8FF},
        };
        for (Object[] t : turns) {
            defaults();
            ((Runnable) t[1]).run();
            if (hash(world) == base) same.add((String) t[0]);
        }
        assertTrue(same.isEmpty(), "nothing changes: " + same);
    }

    private static int hash(BufferedImage world) {
        Java2DGfx g = new Java2DGfx(600, 300, 2);
        g.behind(world);
        Glass.plate(new Draw(g), 40, 40, 200, 60, 10, 1, -1);
        BufferedImage out = g.image;
        int h = 1;
        for (int y = 0; y < 300; y += 2) for (int x = 0; x < 600; x += 2) h = h * 31 + out.getRGB(x, y);
        return h;
    }

    /** The HUD in glass and in the classic look: both draw, and they differ. */
    @Test
    void theClassicLookIsStillThere() {
        for (Module m : Modules.ALL) m.setEnabled(m.id.equals("fps") || m.id.equals("coords"));
        Java2DGfx glass = new Java2DGfx(854, 480, 2), classic = new Java2DGfx(854, 480, 2);
        Hammer.renderHud(glass);
        assertTrue(glass.meshQuads > 0);
        Hammer.config().glass = Glass.CLASSIC;
        Hammer.renderHud(classic);
        assertNotEquals(glass.image.getRGB(30, 14), 0);
        boolean differs = false;
        for (int x = 0; x < 300 && !differs; x++) differs = glass.image.getRGB(x, 14) != classic.image.getRGB(x, 14);
        assertTrue(differs);
        for (Module m : Modules.ALL) m.data().enabled = null;
    }
}
