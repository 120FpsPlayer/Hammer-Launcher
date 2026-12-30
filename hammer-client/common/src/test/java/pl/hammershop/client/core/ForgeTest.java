package pl.hammershop.client.core;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * „Przekuwanie”: the colour formula and what is read about reforged things. {@code forge-colors.json} is written by this
 * test (HAMMER_BAKE_FORGE=1) and read by the launcher's test too, so a thing looks the same in both.
 */
class ForgeTest {
    private static final Path FIXTURE = Path.of("src/test/resources/forge-colors.json");
    private static final String[] COLORS = {"ff9f43", "ff3b30", "ffd60a", "34c759", "40c8e0", "0a84ff", "bf5af2", "ff2d92", "7a4a1c", "102040", "ffffff", "8e8e93", "000000", "01ff00", "ff00ff"};

    private static String hex(int argb) {
        return String.format("%08x", argb);
    }

    /** Pixels of every kind: greys, near-white highlights, both sides of the highlight's limits, dark and strong colours, see-through ones. */
    private static int[] pixels() {
        java.util.List<Integer> out = new java.util.ArrayList<>();
        for (int g : new int[] {0, 1, 40, 128, 216, 217, 218, 230, 255}) out.add(0xFF000000 | g << 16 | g << 8 | g);
        for (long p : new long[] {0xFFFFE1E1L, 0xFFFFE0E0L, 0xFFE0FFFFL, 0xFFDCF0FFL, 0xFFFF0000L, 0xFF00FF00L, 0xFF0000FFL, 0xFFFFFF00L, 0xFF00FFFFL, 0xFFFF00FFL, 0xFF2B1A0EL, 0xFF8A5A2BL,
                0xFFE3B778L, 0xFF3C7BD9L, 0xFF1B7F4BL, 0xFFB03060L, 0xFF5C5C6EL, 0x80FF9F43L, 0x01FFFFFFL, 0x00FFFFFFL, 0x00123456L, 0xFFC7E0F2L, 0xFF7F1D1DL, 0xFFFFC27EL}) {
            out.add((int) p);
        }
        java.util.Random r = new java.util.Random(208);
        for (int i = 0; i < 40; i++) out.add(0xFF000000 | r.nextInt(0x1000000));
        return out.stream().mapToInt(Integer::intValue).toArray();
    }

    private static String fixture() {
        StringBuilder s = new StringBuilder("{\n  \"note\": \"Przekuwanie: the colour formula of core/ForgeColor.java, pixel by pixel. Written by ForgeTest (HAMMER_BAKE_FORGE=1); the launcher's test reads the same file. "
                + "A picked colour without a hue (white, greys, black) leaves every pixel its own hue.\",\n  \"pixels\": [");
        int[] pixels = pixels();
        for (int i = 0; i < pixels.length; i++) s.append(i == 0 ? "" : ", ").append('"').append(hex(pixels[i])).append('"');
        s.append("],\n  \"colors\": {\n");
        for (int c = 0; c < COLORS.length; c++) {
            int[] made = ForgeColor.apply(pixels, Integer.parseInt(COLORS[c], 16));
            s.append("    \"").append(COLORS[c]).append("\": [");
            for (int i = 0; i < made.length; i++) s.append(i == 0 ? "" : ", ").append('"').append(hex(made[i])).append('"');
            s.append(c < COLORS.length - 1 ? "],\n" : "]\n");
        }
        // what a glow does with the time: [pulse, colour, ms, the colour then, how strong (thousandths)]
        s.append("  },\n  \"lights\": [\n");
        String[] pulses = {null, "breath", "rainbow", "flash"};
        for (int i = 0; i < pulses.length; i++) {
            for (int t = 0; t < 24; t++) {
                long ms = 1_798_000_000_000L + t * 263L;
                s.append(String.format("    [%s, \"ff9f43\", %d, \"%06x\", %d]%s\n", pulses[i] == null ? "null" : '"' + pulses[i] + '"', ms, Forge.light(pulses[i], 0xFF9F43, ms), Math.round(1000 * Forge.strength(pulses[i], ms)), i == pulses.length - 1 && t == 23 ? "" : ","));
            }
        }
        return s.append("  ]\n}\n").toString();
    }

    @Test
    void theFormulaIsTheOneInTheFixture() throws Exception {
        if ("1".equals(System.getenv("HAMMER_BAKE_FORGE"))) Files.writeString(FIXTURE, fixture(), StandardCharsets.UTF_8);
        assertEquals(Files.readString(FIXTURE, StandardCharsets.UTF_8), fixture(), "HAMMER_BAKE_FORGE=1 ./gradlew :common:test --tests '*ForgeTest*' and tell the launcher");
        JsonObject o = Json.parse(Files.readString(FIXTURE, StandardCharsets.UTF_8)).getAsJsonObject();
        JsonArray in = o.getAsJsonArray("pixels");
        for (Map.Entry<String, com.google.gson.JsonElement> e : o.getAsJsonObject("colors").entrySet()) {
            for (int i = 0; i < in.size(); i++) {
                int p = (int) Long.parseLong(in.get(i).getAsString(), 16), made = ForgeColor.apply(p, Integer.parseInt(e.getKey(), 16));
                assertEquals(p >>> 24, made >>> 24, "alpha is never touched");
                if ((p >>> 24) != 0) assertEquals(e.getValue().getAsJsonArray().get(i).getAsString(), hex(made));
            }
        }
    }

    @Test
    void theColourIsWhatTheContractSays() {
        // a grey stone takes the colour's hue, a brighter pixel stays brighter, a white highlight stays nearly white
        int dark = ForgeColor.apply(0xFF404040, 0x0A84FF), light = ForgeColor.apply(0xFFB0B0B0, 0x0A84FF), shine = ForgeColor.apply(0xFFFFFFFF, 0x0A84FF);
        assertTrue((dark & 255) > (dark >> 16 & 255) && (light & 255) > (dark & 255));
        assertTrue((shine >> 16 & 255) > 170 && (shine & 255) == 255);
        // white has no hue: the thing keeps its own, only paler
        int red = ForgeColor.apply(0xFFC02020, 0xFFFFFF);
        assertTrue((red >> 16 & 255) > (red & 255), "a red thing stays red under white, not some other colour");
    }

    @Test
    void whatIsReadFromTheLauncherAndTheWebsite() {
        JsonObject o = Json.parse("{\"wings\": {\"color\": \"ff9f43\", \"glow\": \"40c8e0\", \"specks\": \"snow\", \"text\": \"GG\"}, \"sword\": {\"c\": \"#0A84FF\", \"t\": \" Żółw_1! \"},"
                + "\"trail\": {\"c\": \"ff0000\", \"g\": \"ff0000\", \"s\": \"snow\"}, \"cape\": {\"g\": \"12\"}, \"hat\": 5, \"halo\": {\"t\": \"NIE TU\"}, \"title\": {\"c\": \"ffffff\"}, \"bow\": {\"t\": \"1234567890123\"}, \"axe\": {\"t\": \"<b>\", \"s\": \"rain\"}}").getAsJsonObject();
        Map<String, Forge.Mark> m = Forge.parse(o);
        assertEquals(new Forge.Mark(0xFF9F43, 0x40C8E0, "snow", "GG"), m.get("wings"), "a word on wings too – on nothing else one wears");
        assertEquals(new Forge.Mark(0x0A84FF, -1, null, "Żółw_1!"), m.get("sword"));
        assertEquals(new Forge.Mark(0xFF0000, -1, null, null), m.get("trail"), "a trail takes a colour only");
        assertEquals(List.of("wings", "trail", "sword"), List.copyOf(m.keySet()), "what is not right is left out");
        assertTrue(Forge.parse(null).isEmpty() && Forge.parse(new JsonPrimitive("x")).isEmpty() && Forge.parse(new JsonObject()).isEmpty());
        assertNull(Forge.letters("  "));
        // a pet's name and its colour – under either key, and only on a pet
        Map<String, Forge.Mark> pets = Forge.parse(Json.parse("{\"pet\": {\"name\": \" Pan  Żbik \", \"tint\": \"3ae07a\", \"text\": \"x\"}, \"hat\": {\"n\": \"Nie\"}}").getAsJsonObject());
        assertEquals(Map.of("pet", new Forge.Mark(-1, -1, null, null, null, "Pan Żbik", 0x3AE07A)), pets);
        assertEquals(new Forge.Mark(0xFF0000, -1, null, null, null, "Rudy", -1), Forge.parse(Json.parse("{\"pet\": {\"c\": \"ff0000\", \"n\": \"Rudy\", \"k\": \"zielony\"}}").getAsJsonObject()).get("pet"));
        for (String bad : List.of("siedemnaście znak", "a.b", "")) assertTrue(Forge.parse(Json.parse("{\"pet\": {\"n\": \"" + bad + "\", \"k\": \"ffffff\"}}").getAsJsonObject()).isEmpty(), bad);
        // where the words stand: under either key, only inside its limits
        Map<String, Forge.Mark> at = Forge.parse(Json.parse("{\"sword\": {\"text\": \"GG\", \"at\": [40, -100, 120]}, \"bow\": {\"t\": \"GG\", \"p\": [0, 5, 70]}, \"axe\": {\"t\": \"GG\", \"p\": [101, 0, 100]}, \"shield\": {\"t\": \"GG\", \"p\": \"x\"}, \"hat\": {\"c\": \"ffffff\", \"p\": [1, 2, 100]}}").getAsJsonObject());
        assertEquals(new Forge.Place(40, -100, 120), at.get("sword").words().get(0).at());
        assertEquals(new Forge.Place(0, 5, 70), at.get("bow").words().get(0).at());
        for (String slot : List.of("axe", "shield")) assertNull(at.get(slot).words().get(0).at(), slot);
        assertTrue(at.get("hat").words().isEmpty());
    }

    @Test
    void upToThreeEngravingsInLettersOfOnesChoice() {
        String launcher = "{\"sword\": {\"glow\": \"40c8e0\", \"pulse\": \"breath\", \"text\": \"GG\", \"font\": \"gothic\", \"ink\": \"ff0000\", \"text2\": \"WP\", \"at2\": [100, 0, 40], \"text3\": \"ok\"}}";
        String website = "{\"sword\": {\"g\": \"40c8e0\", \"e\": \"breath\", \"t\": \"GG\", \"f\": \"gothic\", \"i\": \"ff0000\", \"u\": \"WP\", \"q\": [100, 0, 40], \"v\": \"ok\"}}";
        Forge.Mark want = new Forge.Mark(-1, 0x40C8E0, "breath", null, List.of(new Forge.Word("GG", null), new Forge.Word("WP", new Forge.Place(100, 0, 40)), new Forge.Word("ok", null)), "gothic", 0xFF0000, null, -1);
        for (String said : List.of(launcher, website)) assertEquals(Map.of("sword", want), Forge.parse(Json.parse(said).getAsJsonObject()));
        // what belongs to something that is not there is not there either; what nobody knows is left out
        assertEquals(new Forge.Mark(0xFF0000, -1, null, null), Forge.parse(Json.parse("{\"hat\": {\"c\": \"ff0000\", \"e\": \"flash\", \"f\": \"comic\", \"i\": \"00ff00\", \"u\": \"GG\"}}").getAsJsonObject()).get("hat"));
        assertEquals(new Forge.Mark(-1, 0xFF0000, null, "GG"), Forge.parse(Json.parse("{\"bow\": {\"g\": \"ff0000\", \"e\": \"disco\", \"t\": \"GG\", \"f\": \"arial\"}}").getAsJsonObject()).get("bow"));
        assertEquals("script", Forge.parse(Json.parse("{\"pet\": {\"n\": \"Reksio\", \"f\": \"script\"}}").getAsJsonObject()).get("pet").font());
        // every font has every letter an engraving may have, and a capital is as tall in each as in ours
        for (String font : Forge.FONTS) {
            pl.hammershop.client.ui.Font.Atlas a = pl.hammershop.client.ui.Font.forge(font), plain = pl.hammershop.client.ui.Font.forge(null);
            for (char c : "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789ĄĆĘŁŃÓŚŹŻąćęłńóśźż-_!".toCharArray()) assertTrue(a.glyph(c)[2] > 0, font + " has no " + c);
            assertEquals(plain.glyph('H')[3], a.glyph('H')[3], 5, font);
            assertTrue(getClass().getResource("/assets/hammerclient/textures/" + a.texture + ".png") != null, font);
        }
    }

    @Test
    void aGlowThatDoesSomething() {
        for (long t = 0; t < 12_000; t += 7) {
            float breath = Forge.strength("breath", t), flash = Forge.strength("flash", t);
            assertTrue(breath >= 0.2f && breath <= 1 && flash >= 0.2f && flash <= 1, t + ": " + breath + " " + flash);
            assertEquals(1, Forge.strength("rainbow", t));
            assertEquals(1, Forge.strength(null, t));
            assertEquals(0x40C8E0, Forge.light("breath", 0x40C8E0, t));
            int c = Forge.light("rainbow", 0x40C8E0, t), next = Forge.light("rainbow", 0x40C8E0, t + 7);
            for (int s = 0; s <= 16; s += 8) assertTrue(Math.abs((c >> s & 255) - (next >> s & 255)) <= 3, "no jumps");
        }
        assertEquals(-1, Forge.light("rainbow", -1, 5), "no glow, no rainbow");    }
}
