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
        return s.append("  }\n}\n").toString();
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
        JsonObject o = Json.parse("{\"wings\": {\"color\": \"ff9f43\", \"glow\": \"40c8e0\", \"specks\": \"snow\", \"text\": \"NIE TU\"}, \"sword\": {\"c\": \"#0A84FF\", \"t\": \" Żółw_1! \"},"
                + "\"trail\": {\"c\": \"ff0000\", \"g\": \"ff0000\", \"s\": \"snow\"}, \"cape\": {\"g\": \"12\"}, \"hat\": 5, \"title\": {\"c\": \"ffffff\"}, \"bow\": {\"t\": \"1234567890123\"}, \"axe\": {\"t\": \"<b>\", \"s\": \"rain\"}}").getAsJsonObject();
        Map<String, Forge.Mark> m = Forge.parse(o);
        assertEquals(new Forge.Mark(0xFF9F43, 0x40C8E0, "snow", null), m.get("wings"), "letters only on item skins");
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
        assertEquals(new Forge.Place(40, -100, 120), at.get("sword").at());
        assertEquals(new Forge.Place(0, 5, 70), at.get("bow").at());
        for (String slot : List.of("axe", "shield", "hat")) assertNull(at.get(slot).at(), slot);
    }
}
