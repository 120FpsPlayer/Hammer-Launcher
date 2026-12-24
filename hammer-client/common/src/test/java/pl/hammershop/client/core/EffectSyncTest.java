package pl.hammershop.client.core;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.preview.FakePlatform;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * „Efekty” in the launcher and in the module panel are one thing: what was picked last counts, in both directions. And
 * the launcher's list of them (effects.json) is written from the modules themselves:
 *
 * <pre>HAMMER_BAKE_EFFECTS=1 ./gradlew :common:cleanTest :common:test --tests '*EffectSyncTest*'</pre>
 */
class EffectSyncTest {
    private static final Path ASSET = Path.of("..", "..", "hammer-launcher", "src", "renderer", "assets", "effects", "effects.json");
    @TempDir
    Path tmp;
    private int games;

    private Path game() throws Exception {
        return Files.createDirectories(tmp.resolve("game" + games++));
    }

    private static void launcher(Path dir, String effects) throws Exception {
        Path f = dir.resolve("hammerclient-launcher.json");
        long before = Files.exists(f) ? Files.getLastModifiedTime(f).toMillis() : 0;
        Files.writeString(f, "{\"discordUrl\":\"\",\"effects\":" + effects + "}");
        Files.setLastModifiedTime(f, java.nio.file.attribute.FileTime.fromMillis(Math.max(System.currentTimeMillis(), before + 1000)));
    }

    private static void start(Path dir) {
        Hammer.init(new FakePlatform(dir));
        EffectSync.watch();
    }

    private static JsonObject told(Path dir) throws Exception {
        Path f = dir.resolve(EffectSync.FILE);
        return Files.exists(f) ? ((JsonObject) Json.parse(Files.readString(f))).getAsJsonObject("effects") : null;
    }

    @SuppressWarnings("unchecked")
    private static <T> void set(Module m, String id, T value) {
        for (Setting<?> s : m.settings) if (s.id.equals(id)) ((Setting<T>) s).set(value);
    }

    @BeforeEach
    void clean() {
        EffectSync.reset();
    }

    @Test
    void whatTheLauncherPickedIsInTheGameAtTheStart() throws Exception {
        Path dir = game();
        launcher(dir, "{\"killfx\":{\"at\":1000,\"on\":true,\"set\":{\"kill_style\":\"kill_cards\",\"kill_amount\":9,\"kill_own_color\":true,\"kill_color\":4294901760,\"kill_color.chroma\":true}},"
                + "\"hitfx\":{\"at\":1000,\"on\":false,\"set\":{}}}");
        start(dir);
        assertTrue(Modules.killEffects.enabled());
        assertEquals("kill_cards", FxScenes.KILLS[Modules.killEffects.style()]);
        assertEquals(2f, Modules.killEffects.amount(), "an amount past the limit stays inside it");
        assertFalse(Modules.hitEffects.enabled());
        assertFalse(Modules.swordTrail.enabled(), "not named: as it was");
        assertEquals(1000, Hammer.config().effectAt("killfx"));
        assertNull(told(dir), "the launcher's own pick is not told back");
    }

    @Test
    void aWeakComputerLowersOnlyWhatThePlayerDidNotSet() throws Exception {
        Path dir = game();
        Files.writeString(dir.resolve("hammerclient-launcher.json"), "{\"graphics\":\"low\",\"effects\":{\"killfx\":{\"at\":1000,\"on\":true,\"set\":{\"kill_amount\":1.5}},\"hitfx\":{\"at\":1000,\"on\":true,\"set\":{\"hit_style\":\"hit_snow\"}}}}");
        Hammer.init(new FakePlatform(dir));
        FxHub.launcherGraphics(Hammer.config().graphics); // what the first tick does
        assertEquals(1.5f, Modules.killEffects.amount(), "set by the player in the launcher");
        assertEquals(0.5f, Modules.hitEffects.amount(), "never set: lighter on a weak computer");
        assertFalse(EffectSync.watch(), "and that is no change of the player's");
        assertNull(told(dir));
    }

    @Test
    void rubbishFromTheFileIsLeftOut() throws Exception {
        Path dir = game();
        launcher(dir, "{\"killfx\":{\"at\":1000,\"on\":\"tak\",\"set\":{\"kill_style\":\"kill_rakieta\",\"kill_amount\":\"dużo\",\"kill_sound\":1,\"inne\":true}},\"zoom\":{\"at\":5,\"on\":true},\"hitfx\":7,\"aura\":{\"on\":true}}");
        start(dir);
        assertFalse(Modules.killEffects.enabled());
        assertEquals(0, Modules.killEffects.style());
        assertTrue(Modules.killEffects.data().values.isEmpty());
        assertFalse(Modules.aura.enabled(), "without a time it is not a pick");
        assertNull(Hammer.config().effectsAt.get("zoom"));
        launcher(dir, "[]");
        assertTrue(Hammer.config().reloadLook());
        assertFalse(EffectSync.apply(Hammer.config().takeEffects()));
    }

    @Test
    void aPickWhileTheGameRunsComesAtOnceAndOnlyOnce() throws Exception {
        Path dir = game();
        start(dir);
        launcher(dir, "{\"swordtrail\":{\"at\":2000,\"on\":true,\"set\":{\"trail_style\":\"trail_ice\"}}}");
        assertTrue(Hammer.config().reloadLook());
        assertTrue(EffectSync.apply(Hammer.config().takeEffects()));
        assertTrue(Modules.swordTrail.enabled());
        assertEquals(SwordTrail.ICE, Modules.swordTrail.style());
        assertFalse(EffectSync.watch(), "nothing to tell: it came from the launcher");
        // the player then switches it off in the panel; the same file read again does not bring it back
        Modules.swordTrail.setEnabled(false);
        assertTrue(EffectSync.watch());
        launcher(dir, "{\"swordtrail\":{\"at\":2000,\"on\":true,\"set\":{\"trail_style\":\"trail_ice\"}}}");
        assertTrue(Hammer.config().reloadLook());
        assertFalse(EffectSync.apply(Hammer.config().takeEffects()));
        assertFalse(Modules.swordTrail.enabled());
    }

    @Test
    void aChangeInThePanelIsToldToTheLauncher() throws Exception {
        Path dir = game();
        start(dir);
        assertFalse(EffectSync.watch());
        assertNull(told(dir));
        long before = System.currentTimeMillis();
        Modules.killEffects.setEnabled(true);
        set(Modules.killEffects, "kill_style", 7);
        set(Modules.killEffects, "kill_color", 0xFF38D8FF);
        assertTrue(EffectSync.watch());
        JsonObject kill = told(dir).getAsJsonObject("killfx");
        assertTrue(kill.get("on").getAsBoolean());
        assertEquals("kill_coins", kill.getAsJsonObject("set").get("kill_style").getAsString());
        assertEquals(0xFF38D8FFL, kill.getAsJsonObject("set").get("kill_color").getAsLong());
        assertEquals("4281915647", kill.getAsJsonObject("set").get("kill_color").getAsString(), "a whole number, no 4.28E9");
        assertTrue(kill.get("at").getAsLong() >= before);
        assertNull(told(dir).get("hitfx"), "only what was touched");
        assertFalse(EffectSync.watch(), "told once");
        // … and it is still so after the next start, with an older pick in the launcher's file
        Hammer.config().save();
        launcher(dir, "{\"killfx\":{\"at\":5,\"on\":false,\"set\":{}}}");
        start(dir);
        assertTrue(Modules.killEffects.enabled());
        assertEquals(7, Modules.killEffects.style());
    }

    @Test
    void anotherProfileIsNotAChangeAndAPickGoesIntoEveryProfile() throws Exception {
        Path dir = game();
        start(dir);
        String second = Hammer.config().addProfile("PvP", false);
        Modules.hitEffects.setEnabled(true);
        assertTrue(EffectSync.watch());
        long at = Hammer.config().effectAt("hitfx");
        Hammer.config().profile = second;
        assertFalse(Modules.hitEffects.enabled());
        assertFalse(EffectSync.watch(), "the profile changed, not the effect");
        assertEquals(at, Hammer.config().effectAt("hitfx"));
        launcher(dir, "{\"hitfx\":{\"at\":" + (at + 10) + ",\"on\":true,\"set\":{\"hit_style\":\"hit_notes\"}}}");
        assertTrue(Hammer.config().reloadLook());
        assertTrue(EffectSync.apply(Hammer.config().takeEffects()));
        for (Config.Profile p : Hammer.config().profiles.values()) {
            assertEquals(true, p.modules.get("hitfx").enabled);
            assertEquals("hit_notes", p.modules.get("hitfx").values.get("hit_style"));
        }
    }

    @Test
    void whatWasSetBeforeIsToldOnceAsOlderThanAnyPick() throws Exception {
        Path dir = game();
        Files.writeString(dir.resolve("hammerclient.json"), "{\"profile\":\"default\",\"profiles\":{\"default\":{\"name\":\"D\",\"modules\":{\"glintcolor\":{\"enabled\":true,\"values\":{\"glint_color\":4.294902015E9}}}}}}");
        start(dir);
        JsonObject glint = told(dir).getAsJsonObject("glintcolor");
        assertEquals(EffectSync.BEFORE, glint.get("at").getAsLong());
        assertEquals(4294902015L, glint.getAsJsonObject("set").get("glint_color").getAsLong());
        launcher(dir, "{\"glintcolor\":{\"at\":2,\"on\":false,\"set\":{}}}");
        assertTrue(Hammer.config().reloadLook());
        assertTrue(EffectSync.apply(Hammer.config().takeEffects()));
        assertFalse(Modules.glintColor.enabled());
    }

    // ───────────── the launcher's list ─────────────

    /** Everything the launcher shows of these modules: names, options, limits and when an option is there at all. */
    private JsonObject list() throws Exception {
        start(game());
        for (String id : EffectSync.IDS) Modules.byId(id).resetSettings();
        Map<String, String> names = new LinkedHashMap<>();
        Lang.load("en_us");
        for (String id : EffectSync.IDS) texts(Modules.byId(id), names);
        Map<String, String> en = new LinkedHashMap<>(names);
        names.clear();
        Lang.load("pl_pl");
        for (String id : EffectSync.IDS) texts(Modules.byId(id), names);
        JsonArray effects = new JsonArray();
        for (String id : EffectSync.IDS) {
            Module m = Modules.byId(id);
            JsonObject o = new JsonObject();
            o.addProperty("id", id);
            text(o, "name", "m", names, en, id);
            JsonArray settings = new JsonArray();
            for (Setting<?> s : m.settings) settings.add(setting(m, s, names, en));
            o.add("settings", settings);
            effects.add(o);
        }
        JsonObject all = new JsonObject();
        all.add("effects", effects);
        return all;
    }

    private static void texts(Module m, Map<String, String> out) {
        out.put(m.id + "/m", m.name());
        for (Setting<?> s : m.settings) {
            out.put(m.id + "/" + s.id, s.label());
            if (s.section != null) out.put(m.id + "/" + s.id + "/section", Lang.t("setting." + s.section));
            if (s instanceof Setting.Choice c) for (String option : c.options) out.put(m.id + "/" + s.id + "/" + option, Lang.t("option." + option));
        }
    }

    private static void text(JsonObject o, String key, String at, Map<String, String> pl, Map<String, String> en, String id) {
        o.addProperty(key, pl.get(id + "/" + at));
        o.addProperty(key + "En", en.get(id + "/" + at));
    }

    private static JsonObject setting(Module m, Setting<?> s, Map<String, String> pl, Map<String, String> en) {
        JsonObject o = new JsonObject();
        o.addProperty("key", s.id);
        text(o, "name", s.id, pl, en, m.id);
        if (s.section != null) text(o, "section", s.id + "/section", pl, en, m.id);
        if (s.premium) o.addProperty("plus", true);
        if (s instanceof Setting.Bool b) {
            o.addProperty("type", "switch");
            o.addProperty("def", b.get());
        } else if (s instanceof Setting.Slider l) {
            o.addProperty("type", "slider");
            o.addProperty("def", tidy(l.get()));
            o.addProperty("min", tidy(l.min));
            o.addProperty("max", tidy(l.max));
            o.addProperty("step", tidy(l.step));
            o.addProperty("suffix", l.suffix);
        } else if (s instanceof Setting.Choice c) {
            o.addProperty("type", "choice");
            o.addProperty("def", c.options[c.get()]);
            JsonArray options = new JsonArray();
            for (String option : c.options) {
                JsonObject x = new JsonObject();
                x.addProperty("id", option);
                text(x, "name", s.id + "/" + option, pl, en, m.id);
                options.add(x);
            }
            o.add("options", options);
        } else if (s instanceof Setting.Color c) {
            o.addProperty("type", "color");
            // (a Hammer+ colour reads as its default without Hammer+, which is what is wanted here)
            o.addProperty("def", c.get() & 0xFFFFFFFFL);
            o.addProperty("rainbow", c.allowChroma);
        } else fail("a kind of option the launcher does not know: " + m.id + " " + s.id);
        JsonObject when = when(m, s);
        if (when != null) o.add("when", when);
        return o;
    }

    private static double tidy(float v) {
        return Math.round(v * 1000.0) / 1000.0;
    }

    /** Which other option decides whether this one is there, and with which of its values – tried out on the module. */
    private static JsonObject when(Module m, Setting<?> s) {
        if (s.shown == null) return null;
        for (Setting<?> by : m.settings) {
            if (by == s) continue;
            List<Object> values = new ArrayList<>();
            boolean always = true;
            int all = by instanceof Setting.Bool ? 2 : by instanceof Setting.Choice c ? c.options.length : 0;
            for (int i = 0; i < all; i++) {
                if (by instanceof Setting.Bool b) b.set(i == 1);
                else ((Setting.Choice) by).set(i);
                if (s.shown.getAsBoolean()) values.add(by instanceof Setting.Bool ? (Object) (i == 1) : ((Setting.Choice) by).options[i]);
                else always = false;
            }
            by.reset();
            if (all == 0 || always || values.isEmpty()) continue;
            JsonArray in = new JsonArray();
            for (Object v : values) in.add(v instanceof Boolean b ? new com.google.gson.JsonPrimitive(b) : new com.google.gson.JsonPrimitive((String) v));
            JsonObject o = new JsonObject();
            o.addProperty("key", by.id);
            o.add("in", in);
            return o;
        }
        fail("nothing decides whether " + m.id + " " + s.id + " is shown");
        return null;
    }

    @Test
    void theLaunchersListIsTheModulesOwn() throws Exception {
        String now = new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create().toJson(list()) + "\n";
        if ("1".equals(System.getenv("HAMMER_BAKE_EFFECTS"))) {
            Files.createDirectories(ASSET.getParent());
            Files.write(ASSET, now.getBytes(StandardCharsets.UTF_8));
            return;
        }
        assertTrue(Files.exists(ASSET), "the launcher has no list of the effects – write it: HAMMER_BAKE_EFFECTS=1 ./gradlew :common:cleanTest :common:test --tests '*EffectSyncTest*'");
        assertEquals(now, new String(Files.readAllBytes(ASSET), StandardCharsets.UTF_8), "the modules changed: write the launcher's list again (HAMMER_BAKE_EFFECTS=1 …)");
    }
}
