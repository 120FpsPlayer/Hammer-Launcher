package pl.hammershop.client.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.Setting;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The effects one also picks in the launcher (Szafa → „Efekty”, Hammer Launcher 2.0.6): kill and hit effects, the
 * sword trail, „Energia”, the jump ring, the dissolve and the colour of the enchantment glint – the same switches and
 * options as in the module panel, in both places, whichever was touched last.
 *
 * <ul>
 * <li>Launcher → game: "effects": { "killfx": { "at": ms, "on": true, "set": { "kill_style": "kill_cards" } } } in
 * config/hammerclient-launcher.json. Each effect counts once per "at" (when it was picked), and only when that is newer
 * than what this game has – then it goes into every profile, like the things one wears.</li>
 * <li>Game → launcher: a change made in the module panel is written to config/hammerclient-effects.json in the same form;
 * the launcher takes what is newer than its own. Changing the profile is not a change of the effects.</li>
 * </ul>
 */
public final class EffectSync {
    /** The modules the launcher knows, in its order (its own list, effects.json, is written from these – EffectsJson). */
    public static final List<String> IDS = List.of("killfx", "hitfx", "swordtrail", "aura", "jumpring", "dissolve", "glintcolor");
    public static final String FILE = "hammerclient-effects.json";
    /** What a game had before the launcher knew the effects (or a set-up older than this file) counts as older than any pick. */
    static final long BEFORE = 1;

    private EffectSync() {
    }

    /** The settings of each effect as last seen, for the profile `seenProfile`. */
    private static final Map<String, String> SEEN = new LinkedHashMap<>();
    private static String seenProfile;
    /** The first look of this game was taken (after the launcher's graphics preset had its say). */
    private static boolean begun;

    /** A new game (or a test): nothing is known about the settings yet. */
    public static void reset() {
        SEEN.clear();
        seenProfile = null;
        begun = false;
    }

    /** Puts what the launcher picked into the modules – only what is newer than this game has. True when anything changed. */
    public static boolean apply(JsonObject effects) {
        Config config = Hammer.config();
        if (effects == null || config == null) return false;
        boolean any = false;
        for (String id : IDS) {
            Module m = Modules.byId(id);
            if (m == null || !(effects.get(id) instanceof JsonObject o)) continue;
            long at = time(o.get("at"));
            if (at <= config.effectAt(id)) continue;
            boolean was = m.enabled();
            Boolean on = o.get("on") instanceof JsonPrimitive p && p.isBoolean() ? p.getAsBoolean() : null;
            Map<String, Object> values = o.get("set") instanceof JsonObject set ? clean(m, set) : Map.of();
            boolean whole = o.get("set") instanceof JsonObject;
            // an amount or a detail the player set is theirs: „Słaby komputer” does not lower it at this start any more
            boolean own = m.settings.stream().anyMatch(s -> (s instanceof Setting.Slider || s instanceof Setting.Bool) && values.containsKey(s.id));
            for (Config.Profile profile : config.profiles.values()) {
                Config.ModuleData d = profile.modules.computeIfAbsent(id, k -> new Config.ModuleData());
                if (on != null) d.enabled = on;
                // "set" is every option that was touched: one that is not in it is at its default („Przywróć domyślne”)
                if (whole) for (Setting<?> s : m.settings) {
                    d.values.remove(s.id);
                    d.values.remove(s.id + ".chroma");
                }
                d.values.putAll(values);
                if (own && !config.graphics.isEmpty()) d.values.put(pl.hammershop.client.module.feature.SkyModule.LAUNCHER_GRAPHICS, config.graphics);
            }
            Setting.touched();
            // „Słaby komputer” had its say about this effect before and nobody set an amount: it lowers the default again
            if (whole && !own && m instanceof pl.hammershop.client.module.feature.FxModules.Effect effect
                    && m.data().values.remove(pl.hammershop.client.module.feature.SkyModule.LAUNCHER_GRAPHICS) != null) effect.launcherGraphics(config.lastingGraphics());
            config.effectsAt.put(id, at);
            config.markDirty();
            if (m.enabled() != was) {
                if (was) m.onDisable();
                else m.onEnable();
            }
            any = true;
        }
        if (any) look(); // the launcher's own pick is not a change made here
        return any;
    }

    /**
     * Looks whether the player changed an effect in the module panel (twice a second, and before the game closes) and
     * tells the launcher. Returns whether anything was written.
     */
    public static boolean watch() {
        Config config = Hammer.config();
        if (config == null || config.directory() == null) return false;
        if (!begun) {
            begun = true;
            look();
            // effects set before the launcher knew them: it hears about them once, as older than anything picked there
            return before(config) && write(config);
        }
        if (!config.profile.equals(seenProfile)) {
            look();
            return false;
        }
        boolean changed = false;
        for (String id : IDS) {
            Module m = Modules.byId(id);
            if (m == null) continue;
            String now = state(m);
            if (now.equals(SEEN.put(id, now))) continue;
            config.effectsAt.put(id, Math.max(System.currentTimeMillis(), config.effectAt(id) + 1));
            changed = true;
        }
        if (!changed) return false;
        config.markDirty();
        return write(config);
    }

    private static void look() {
        seenProfile = Hammer.config().profile;
        for (String id : IDS) {
            Module m = Modules.byId(id);
            if (m != null) SEEN.put(id, state(m));
        }
    }

    private static boolean before(Config config) {
        boolean any = false;
        for (String id : IDS) {
            Module m = Modules.byId(id);
            if (m == null || config.effectAt(id) > 0 || m.data().enabled == null) continue; // (a switch never touched)
            config.effectsAt.put(id, BEFORE);
            any = true;
        }
        if (any) config.markDirty();
        return any;
    }

    /** On or off and every option of the module that is not at its default. */
    private static String state(Module m) {
        return m.enabled() + " " + values(m);
    }

    /** The module's own options as they are stored (an option never touched is left out). */
    private static JsonObject values(Module m) {
        JsonObject out = new JsonObject();
        Map<String, Object> stored = m.data().values;
        for (Setting<?> s : m.settings) {
            put(out, s.id, stored.get(s.id));
            if (s instanceof Setting.Color) put(out, s.id + ".chroma", stored.get(s.id + ".chroma"));
        }
        return out;
    }

    private static void put(JsonObject out, String key, Object v) {
        if (v instanceof Boolean b) out.addProperty(key, b);
        else if (v instanceof String s) out.addProperty(key, s);
        else if (v instanceof Number n) {
            // whole numbers (colours) without a point, whichever way the file kept them
            double d = n.doubleValue();
            if (!Double.isFinite(d)) return;
            if (d == Math.rint(d)) out.addProperty(key, (long) d);
            else out.addProperty(key, d);
        }
    }

    /** Only options the module has, each of its own kind and inside its limits. */
    private static Map<String, Object> clean(Module m, JsonObject set) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (Setting<?> s : m.settings) {
            JsonPrimitive v = set.get(s.id) instanceof JsonPrimitive p ? p : null;
            if (s instanceof Setting.Bool) {
                if (v != null && v.isBoolean()) out.put(s.id, v.getAsBoolean());
            } else if (s instanceof Setting.Slider slider) {
                if (v != null && v.isNumber() && Double.isFinite(v.getAsDouble())) out.put(s.id, Math.round(Math.max(slider.min, Math.min(slider.max, v.getAsDouble())) * 1000.0) / 1000.0);
            } else if (s instanceof Setting.Choice choice) {
                if (v != null && v.isString() && List.of(choice.options).contains(v.getAsString())) out.put(s.id, v.getAsString());
            } else if (s instanceof Setting.Color color) {
                if (v != null && v.isNumber()) out.put(s.id, v.getAsLong() & 0xFFFFFFFFL);
                if (color.allowChroma && set.get(s.id + ".chroma") instanceof JsonPrimitive c && c.isBoolean()) out.put(s.id + ".chroma", c.getAsBoolean());
            }
        }
        return out;
    }

    private static long time(JsonElement e) {
        try {
            return e instanceof JsonPrimitive p && p.isNumber() ? p.getAsLong() : 0;
        } catch (NumberFormatException ex) {
            return 0;
        }
    }

    /** The file for the launcher: every effect this game knows the time of. Written beside and moved over, never half. */
    private static boolean write(Config config) {
        JsonObject effects = new JsonObject();
        for (String id : IDS) {
            Module m = Modules.byId(id);
            long at = config.effectAt(id);
            if (m == null || at <= 0) continue;
            JsonObject o = new JsonObject();
            o.addProperty("at", at);
            o.addProperty("on", m.enabled());
            o.add("set", values(m));
            effects.add(id, o);
        }
        JsonObject all = new JsonObject();
        all.add("effects", effects);
        Path file = config.directory().resolve(FILE), tmp = config.directory().resolve(FILE + ".tmp");
        try {
            Files.createDirectories(config.directory());
            Files.write(tmp, all.toString().getBytes(StandardCharsets.UTF_8));
            Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
            return true;
        } catch (Exception e) {
            Log.warn("Nie udało się zapisać efektów dla launchera", e);
            return false;
        }
    }
}
