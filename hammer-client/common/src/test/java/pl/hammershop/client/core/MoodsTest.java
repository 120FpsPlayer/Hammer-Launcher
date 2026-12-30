package pl.hammershop.client.core;

import com.google.gson.Gson;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** „Klimaty” and „Filtr kolorów”: a mood gives every setting back exactly, Hammer+ stays Hammer+, the looks are sane. */
class MoodsTest {
    /** The modules as plain maps; Hammer+ options are locked unless `plus`. */
    static final class Fake implements Moods.Target {
        final Map<String, Map<String, Object>> values = new LinkedHashMap<>();
        final Map<String, Boolean> switches = new HashMap<>();
        boolean plus;
        int toggles;

        Fake(String... modules) {
            for (String m : modules) values.put(m, new LinkedHashMap<>());
        }

        @Override
        public boolean present(String module) {
            return values.containsKey(module);
        }

        @Override
        public Boolean enabledRaw(String module) {
            return switches.get(module);
        }

        @Override
        public boolean enabled(String module) {
            return Boolean.TRUE.equals(switches.get(module));
        }

        @Override
        public void setEnabled(String module, boolean on) {
            switches.put(module, on);
            toggles++;
        }

        @Override
        public void restoreEnabled(String module, Boolean raw) {
            if (raw == null) switches.remove(module);
            else switches.put(module, raw);
        }

        @Override
        public Map<String, Object> values(String module) {
            return values.get(module);
        }

        @Override
        public boolean locked(String module, String key, String option) {
            if (plus) return false;
            if (key.equals("sky")) return Skies.index(option) >= Skies.FREE;
            if (key.equals("amb_kind")) return Arrays.asList(AmbientParticles.MODES).indexOf(option) >= AmbientParticles.FREE;
            return false;
        }

        Map<String, Map<String, Object>> copy() {
            Map<String, Map<String, Object>> out = new LinkedHashMap<>();
            values.forEach((k, v) -> out.put(k, new LinkedHashMap<>(v)));
            return out;
        }
    }

    private static Fake player() {
        Fake t = new Fake("sky", "fog", "ambience", "timechanger", "colorfilter", "neongrid");
        // a player with settings of their own: some set, some never touched, one module on, one off, the rest untouched
        t.values.get("sky").put("sky", "sky_sunset");
        t.values.get("sky").put("stars", 0.35);
        t.values.get("sky").put("quality", "q_ultra");
        t.values.get("sky").put("favorite", true);
        t.values.get("fog").put("fog_mode", "fog_none");
        t.values.get("fog").put("fog_color", 0xFF112233L);
        t.values.get("ambience").put("amb_density", 2.5);
        t.values.get("neongrid").put("grid_radius", 11.0);
        t.switches.put("sky", true);
        t.switches.put("fog", false);
        return t;
    }

    @Test
    void aMoodGivesEverySettingBackExactly() {
        for (boolean plus : new boolean[] {false, true}) {
            Fake t = player();
            t.plus = plus;
            Map<String, Map<String, Object>> before = t.copy();
            Map<String, Boolean> switches = new HashMap<>(t.switches);
            Map<String, Object> backup = Moods.backup(t);
            for (int i = 0; i < Moods.ALL.length; i++) {
                Moods.apply(t, i); // from one mood to the next, the first backup stays
                assertTrue(t.enabled("sky"), Moods.IDS[i] + " has a sky");
                assertEquals("q_ultra", t.values.get("sky").get("quality"), "what a mood does not set stays");
                assertEquals(11.0, t.values.get("neongrid").get("grid_radius"));
            }
            assertFalse(before.equals(t.copy()));
            Moods.restore(t, backup);
            assertEquals(before, t.copy(), "every value back, and nothing left behind");
            assertEquals(switches, t.switches, "switches back – also „never touched” (no stored switch)");
        }
    }

    @Test
    void theBackupSurvivesTheConfigFile() {
        Fake t = player();
        Map<String, Map<String, Object>> before = t.copy();
        Map<String, Boolean> switches = new HashMap<>(t.switches);
        // the profile is saved as JSON and read again while the mood is on
        Gson gson = new Gson();
        Map<?, ?> backup = gson.fromJson(gson.toJson(Moods.backup(t)), Map.class);
        Moods.apply(t, Moods.index("mood_cyber"));
        assertTrue(t.enabled("neongrid") && t.enabled("fog") && t.enabled("timechanger"));
        Moods.restore(t, backup);
        assertEquals(switches, t.switches);
        assertEquals(before.keySet(), t.copy().keySet());
        for (String module : before.keySet()) {
            assertEquals(before.get(module).keySet(), t.values.get(module).keySet(), module);
            for (String key : before.get(module).keySet()) {
                Object a = before.get(module).get(key), b = t.values.get(module).get(key);
                // JSON knows one kind of number (the settings read any)
                if (a instanceof Number x && b instanceof Number y) assertEquals(x.doubleValue(), y.doubleValue(), module + "." + key);
                else assertEquals(a, b, module + "." + key);
            }
        }
        Moods.restore(t, null);
        Moods.restore(t, Map.of("sky", "broken"));
        assertEquals(switches, t.switches, "a broken backup changes nothing");
    }

    @Test
    void hammerPlusSkiesAndParticlesStayHammerPlus() {
        Fake free = player(), plus = player();
        plus.plus = true;
        int plusSkies = 0;
        for (int i = 0; i < Moods.ALL.length; i++) {
            Moods.apply(free, i);
            Moods.apply(plus, i);
            String sky = (String) free.values.get("sky").get("sky"), own = (String) plus.values.get("sky").get("sky");
            assertTrue(Skies.index(sky) >= 0 && Skies.index(sky) < Skies.FREE, Moods.IDS[i] + " without Hammer+: a free sky, got " + sky);
            assertEquals(Moods.ALL[i].value("sky", "sky"), own, "with Hammer+: the mood's own sky");
            if (Skies.index(own) >= Skies.FREE) {
                plusSkies++;
                assertTrue(!sky.equals(own));
            } else assertNull(free.values.get("sky").get("palette"), "a free sky needs no palette to stand in");
            Object kind = free.values.get("ambience").get("amb_kind");
            if (free.enabled("ambience")) {
                assertNotNull(kind);
                assertTrue(Arrays.asList(AmbientParticles.MODES).indexOf(kind) < AmbientParticles.FREE, Moods.IDS[i] + ": free particles only, got " + kind);
            }
        }
        assertTrue(plusSkies >= 6, "most moods have a Hammer+ sky of their own");
        // „Płonący świat”: embers are Hammer+ and have no free twin – the module stays off, the mood's own specks still fall
        Moods.apply(free, Moods.index("mood_inferno"));
        assertFalse(free.enabled("ambience"));
        assertEquals(FxScenes.AIR_EMBERS, Moods.ALL[Moods.index("mood_inferno")].air);
        Moods.apply(plus, Moods.index("mood_inferno"));
        assertTrue(plus.enabled("ambience"));
        assertEquals("amb_embers", plus.values.get("ambience").get("amb_kind"));
    }

    @Test
    void moodsOnlyUseWhatTheModulesReallyHave() {
        assertEquals(Moods.IDS.length, Moods.ALL.length);
        assertTrue(Moods.ALL.length >= 8);
        List<String> fog = List.of("fog_none", "fog_light", "fog_thick", "fog_mist");
        List<String> times = List.of("time_morning", "time_noon", "time_sunset", "time_night", "time_midnight", "time_sunrise");
        int needFilter = 0;
        for (int i = 0; i < Moods.ALL.length; i++) {
            Moods.Mood m = Moods.ALL[i];
            assertEquals(Moods.IDS[i], m.id);
            assertTrue(Skies.index((String) m.value("sky", "sky")) >= 0, m.id);
            assertTrue(fog.contains(m.value("fog", "fog_mode")), m.id);
            if (m.turnsOn("ambience")) assertTrue(Arrays.asList(AmbientParticles.MODES).contains(m.value("ambience", "amb_kind")), m.id);
            if (m.turnsOn("timechanger")) assertTrue(times.contains(m.value("timechanger", "time_of_day")), m.id);
            if (m.turnsOn("colorfilter")) {
                assertTrue(ColorGrade.index((String) m.value("colorfilter", "cf_filter")) >= 0, m.id);
                float strength = ((Number) m.value("colorfilter", "cf_strength")).floatValue();
                assertTrue(strength >= 25 && strength <= 100 && strength % 25 == 0, m.id);
            }
            if (m.needsFilter) needFilter++;
            assertTrue(m.air >= FxScenes.AIR_NONE && m.air <= FxScenes.AIR_FIREFLIES);
        }
        assertEquals(1, needFilter, "only Noir is nothing without the colour filter");
        assertTrue(Moods.ALL[Moods.NOIR].needsFilter);
        // a game version without some of the modules: the mood sets the ones that are there
        Fake old = new Fake("sky", "fog");
        Map<String, Object> backup = Moods.backup(old);
        assertEquals(2, backup.size());
        Moods.apply(old, Moods.index("mood_winter"));
        assertTrue(old.enabled("sky") && old.enabled("fog"));
        Moods.restore(old, backup);
        assertTrue(old.values.get("sky").isEmpty() && old.values.get("fog").isEmpty() && old.switches.isEmpty());
    }

    // ───────────── the colour filter ─────────────

    @Test
    void theLooksKeepGreyWhereTheyShouldAndStayInRange() {
        float[] grey = {0.5f, 0.5f, 0.5f}, red = {0.8f, 0.2f, 0.2f};
        int vivid = ColorGrade.index("grade_vivid"), mono = ColorGrade.index("grade_mono"), warm = ColorGrade.index("grade_warm"), cold = ColorGrade.index("grade_cold"), sepia = ColorGrade.index("grade_sepia");
        assertArrayEquals(grey, ColorGrade.through(vivid, 4, grey), 1e-4f, "more colour leaves grey alone");
        float[] v = ColorGrade.through(vivid, 4, red), half = ColorGrade.through(vivid, 2, red);
        assertTrue(v[0] > half[0] && half[0] > red[0], "stronger step, redder red");
        float[] m = ColorGrade.through(mono, 4, red);
        assertEquals(m[0], m[1], 1e-5f);
        assertEquals(m[1], m[2], 1e-5f);
        float[] quarter = ColorGrade.through(mono, 1, red);
        assertTrue(quarter[0] - quarter[1] > 0.3f, "25 % only takes a quarter of the colour");
        assertTrue(ColorGrade.through(warm, 4, grey)[0] > ColorGrade.through(warm, 4, grey)[2]);
        assertTrue(ColorGrade.through(cold, 4, grey)[2] > ColorGrade.through(cold, 4, grey)[0]);
        float[] s = ColorGrade.through(sepia, 4, grey);
        assertTrue(s[0] > s[1] && s[1] > s[2], "sepia: brown");
        for (int f = 0; f < ColorGrade.FILTERS.length; f++) {
            for (int step = 1; step <= ColorGrade.STEPS; step++) {
                float[] look = ColorGrade.at(f, step);
                assertTrue(look[12] > 0.5f && look[12] < 1.6f && look[13] >= 0f && look[13] <= 0.7f, ColorGrade.FILTERS[f]);
                for (float[] in : new float[][] {{0, 0, 0}, {1, 1, 1}, {1, 0, 0}, {0, 1, 0}, {0, 0, 1}}) {
                    for (float out : ColorGrade.through(f, step, in)) assertTrue(out >= 0f && out <= 1f, ColorGrade.FILTERS[f]);
                }
            }
        }
        assertEquals(1, ColorGrade.step(25));
        assertEquals(3, ColorGrade.step(75));
        assertEquals(4, ColorGrade.step(100));
        assertEquals(4, ColorGrade.step(500));
        assertEquals("grade_noir_4", ColorGrade.effect(ColorGrade.index("grade_noir"), 4));
    }

    @Test
    void saturationKeepsGreyAndLight() {
        // grey stays grey at every step, 0 % leaves only light, 100 % changes nothing, 200 % pushes a colour further from grey
        for (int percent = 0; percent <= ColorGrade.SAT_MAX; percent += ColorGrade.SAT_STEP) {
            float[] m = ColorGrade.saturation(percent);
            for (int r = 0; r < 3; r++) assertEquals(1f, m[r * 3] + m[r * 3 + 1] + m[r * 3 + 2], 1e-5f);
            assertEquals(1f, m[12]);
            assertEquals(0f, m[13]);
        }
        float[] grey = ColorGrade.saturation(0), same = ColorGrade.saturation(100), strong = ColorGrade.saturation(200);
        for (int c = 0; c < 3; c++) assertEquals(grey[c], grey[3 + c], 1e-6f);
        for (int i = 0; i < 9; i++) assertEquals(i % 4 == 0 ? 1f : 0f, same[i], 1e-6f);
        assertTrue(strong[0] > 1.6f && strong[1] < 0f);
        assertEquals(140, ColorGrade.percent(143f));
        assertEquals(200, ColorGrade.percent(999f));
        assertEquals(0, ColorGrade.percent(-5f));
        // the older games draw the same numbers themselves
        assertArrayEquals(ColorGrade.at(ColorGrade.index("grade_noir"), 3), ColorGrade.byName("grade_noir_3"));
        assertEquals(PhotoMode.look(1)[2][1], ColorGrade.of(PhotoMode.look(1))[7]);
    }

    @Test
    void theEffectFilesAreWrittenFromTheCode() throws Exception {
        // versions/…/post_effect/grade_<name>_<step>.json come from ColorGrade.json (./gradlew :common:gradeEffects)
        Path effects = Path.of("..", "versions", "src", "main", "resources", "assets", "hammerclient", "post_effect");
        int n = 0;
        for (int f = 0; f < ColorGrade.FILTERS.length; f++) {
            for (int step = 1; step <= ColorGrade.STEPS; step++, n++) {
                Path file = effects.resolve(ColorGrade.effect(f, step) + ".json");
                assertTrue(Files.exists(file), file + " – run ./gradlew :common:gradeEffects");
                assertEquals(ColorGrade.json(f, step), Files.readString(file), file.getFileName() + " – run ./gradlew :common:gradeEffects");
                com.google.gson.JsonObject pass = com.google.gson.JsonParser.parseString(Files.readString(file)).getAsJsonObject().getAsJsonArray("passes").get(0).getAsJsonObject();
                assertEquals("hammerclient:post/grade", pass.get("fragment_shader").getAsString());
                assertEquals(5, pass.getAsJsonObject("uniforms").getAsJsonArray("GradeConfig").size());
            }
        }
        try (var all = Files.list(effects)) {
            assertEquals(n, all.filter(p -> p.getFileName().toString().startsWith("grade_")).count(), "no stale effect files");
        }
        for (int percent = 0; percent <= ColorGrade.SAT_MAX; percent += ColorGrade.SAT_STEP) {
            Path file = effects.resolve(ColorGrade.satEffect(percent) + ".json");
            assertEquals(percent != 100, Files.exists(file), file + " – run ./gradlew :common:gradeEffects");
            if (percent != 100) assertEquals(ColorGrade.json(ColorGrade.saturation(percent)), Files.readString(file), file.getFileName() + " – run ./gradlew :common:gradeEffects");
        }
        String shader = Files.readString(effects.resolve("..").resolve("shaders").resolve("post").resolve("grade.fsh"));
        for (String name : List.of("GradeConfig", "Red", "Green", "Blue", "Lift", "Shape")) assertTrue(shader.contains(name), name);
    }
}
