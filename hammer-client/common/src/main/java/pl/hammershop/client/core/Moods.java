package pl.hammershop.client.core;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * „Klimaty”: ready moods of the whole world – one click sets the sky, the fog, the particles in the air, the time of
 * day, the colour filter and the neon grid together („Noir”, „Fioletowa noc”, „Płonący świat” …). A mood only writes
 * the settings of those modules, as the player could by hand; what they were before is kept ({@link #backup}) and
 * given back exactly when the mood is switched off ({@link #restore}). Hammer+ skies and particles stay Hammer+: a
 * player without them gets the nearest free ones. Only data and the saving / restoring here – the module panel and the
 * modules themselves are reached through {@link Target}.
 */
public final class Moods {
    public static final String[] IDS = {"mood_noir", "mood_violet", "mood_inferno", "mood_sakura", "mood_winter", "mood_cyber", "mood_dream", "mood_ocean", "mood_golden", "mood_cosmos"};
    public static final int NOIR = 0;

    /** The modules a mood sets, and every setting of each it writes (the same list for every mood). */
    public static final Map<String, String[]> TOUCHED = new LinkedHashMap<>();

    static {
        TOUCHED.put("sky", new String[] {"sky", "sky_night", "sky_clouds", "palette", "pal_mix", "bright", "satur", "stars", "twinkle", "gas", "aurora", "meteors", "horizon", "bloom", "speed",
                "hero", "hero_size", "hero_az", "hero_el", "hero_pal", "world_tint", "motes"});
        TOUCHED.put("fog", new String[] {"fog_mode", "fog_own_color", "fog_color", "fog_liquids"});
        TOUCHED.put("ambience", new String[] {"amb_kind", "amb_density"});
        TOUCHED.put("timechanger", new String[] {"time_of_day"});
        TOUCHED.put("colorfilter", new String[] {"cf_filter", "cf_strength"});
        TOUCHED.put("neongrid", new String[] {"grid_color", "grid_color2", "grid_pulse"});
    }

    private Moods() {
    }

    /** The modules as a mood sees them (the game's module list; a fake in tests). */
    public interface Target {
        /** The module exists on this game version. */
        boolean present(String module);

        /** The module's stored switch: true, false, or null for „as it comes”. */
        Boolean enabledRaw(String module);

        boolean enabled(String module);

        void setEnabled(String module, boolean on);

        /** Puts a stored switch back (null = as it comes). */
        void restoreEnabled(String module, Boolean raw);

        /** The module's stored settings (changed in place). */
        Map<String, Object> values(String module);

        /** A choice's option the player cannot use (Hammer+ without Hammer+, or not owned). */
        boolean locked(String module, String key, String option);
    }

    /** One mood: what each module is set to. */
    public static final class Mood {
        public final String id;
        /** Needs the colour filter to be what it is (hidden where the game cannot run it). */
        public final boolean needsFilter;
        /** The mood's own specks in the air ({@link FxScenes#AIR_NONE} …). */
        public final int air;
        /** Three colours of the mood's picture tile: the sky's top, its horizon and the ground. */
        public final int top, horizon, ground;
        private final Map<String, Boolean> on = new LinkedHashMap<>();
        private final Map<String, Map<String, Object>> set = new LinkedHashMap<>();
        /** module → key → the option to use when the mood's own one is locked. */
        private final Map<String, Map<String, Object>> free = new LinkedHashMap<>();
        /** module → switched off when its choice is locked and there is no free one. */
        private final List<String> offWhenLocked = new ArrayList<>();
        /** Settings written only together with the free sky (a palette that brings it near the mood's own sky). */
        private final Map<String, Object> withFreeSky = new LinkedHashMap<>();

        Mood(String id, boolean needsFilter, int air, int top, int horizon, int ground) {
            this.id = id;
            this.needsFilter = needsFilter;
            this.air = air;
            this.top = top;
            this.horizon = horizon;
            this.ground = ground;
            for (String m : TOUCHED.keySet()) {
                on.put(m, false);
                set.put(m, new LinkedHashMap<>());
                free.put(m, new LinkedHashMap<>());
            }
        }

        Mood on(String module) {
            on.put(module, true);
            return this;
        }

        Mood put(String module, String key, Object value) {
            // stored the way the settings themselves store: numbers as doubles, colours as unsigned longs
            Object stored = value;
            if (value instanceof Float f) stored = Math.round(f * 1000f) / 1000.0;
            else if (value instanceof Integer i) stored = (long) i & 0xFFFFFFFFL;
            set.get(module).put(key, stored);
            return this;
        }

        /** The sky: the mood's own (may be Hammer+), the free one for everyone else and the palette that goes with the free one. */
        Mood sky(String own, String freeSky, String freePalette) {
            on("sky").put("sky", "sky", own);
            if (freeSky != null) free.get("sky").put("sky", freeSky);
            if (freePalette != null) {
                withFreeSky.put("palette", freePalette);
                withFreeSky.put("pal_mix", 0.85);
            }
            return this;
        }

        Mood fog(String mode, int rgb) {
            on("fog").put("fog", "fog_mode", mode);
            if (rgb >= 0) put("fog", "fog_own_color", true).put("fog", "fog_color", 0xFF000000 | rgb);
            return this;
        }

        /** Particles in the air: the mood's own kind (may be Hammer+) and the free one (null: none without Hammer+). */
        Mood ambience(String kind, String freeKind, float density) {
            on("ambience").put("ambience", "amb_kind", kind).put("ambience", "amb_density", density);
            if (freeKind != null) free.get("ambience").put("amb_kind", freeKind);
            else offWhenLocked.add("ambience");
            return this;
        }

        Mood time(String option) {
            return on("timechanger").put("timechanger", "time_of_day", option);
        }

        Mood filter(String grade, int percent) {
            return on("colorfilter").put("colorfilter", "cf_filter", grade).put("colorfilter", "cf_strength", (float) percent);
        }

        Mood grid(int rgb, int rgb2) {
            return on("neongrid").put("neongrid", "grid_color", 0xFF000000 | rgb).put("neongrid", "grid_color2", 0xFF000000 | rgb2).put("neongrid", "grid_pulse", 0.8f);
        }

        /** The value the mood gives a setting, or null to leave it at its default. */
        public Object value(String module, String key) {
            Map<String, Object> m = set.get(module);
            return m == null ? null : m.get(key);
        }

        public boolean turnsOn(String module) {
            return Boolean.TRUE.equals(on.get(module));
        }
    }

    public static final Mood[] ALL = {
            new Mood("mood_noir", true, FxScenes.AIR_ASH, 0x2A2A2A, 0x8C8C8C, 0x1A1A1A)
                    .sky("sky_storm", "sky_blue", "pal_mono").put("sky", "satur", 0f).put("sky", "world_tint", 1.2f).put("sky", "motes", 0.15f)
                    .fog("fog_thick", 0x9A9A9A).ambience("amb_ash", "amb_motes", 1f).filter("grade_noir", 100),
            new Mood("mood_violet", false, FxScenes.AIR_DREAM, 0x1A0A3A, 0x8A3AD8, 0x241040)
                    .sky("sky_violet", "sky_aurora", "pal_violet").put("sky", "aurora", 1.6f).put("sky", "stars", 1.4f).put("sky", "world_tint", 1.3f).put("sky", "motes", 0.45f)
                    .fog("fog_light", 0x3A1E66).ambience("amb_magic", "amb_fireflies", 1f).time("time_night").filter("grade_violet", 50),
            new Mood("mood_inferno", false, FxScenes.AIR_EMBERS, 0x3A0A04, 0xFF6A1F, 0x2A0C06)
                    .sky("sky_hellfire", null, null).put("sky", "world_tint", 1.5f).put("sky", "bloom", 1.4f).put("sky", "motes", 0.5f)
                    .fog("fog_thick", 0xC8501E).ambience("amb_embers", null, 1.5f).time("time_sunset").filter("grade_ember", 75),
            new Mood("mood_sakura", false, FxScenes.AIR_PETALS, 0xFFB8D8, 0xFFE6F0, 0x7FB86A)
                    .sky("sky_cherry", "sky_sunset", "pal_pink").put("sky", "world_tint", 1.1f).put("sky", "motes", 0.35f)
                    .fog("fog_light", 0xFFD6E6).ambience("amb_cherry", "amb_leaves", 1.25f).time("time_morning").filter("grade_dream", 50),
            new Mood("mood_winter", false, FxScenes.AIR_SNOW, 0x9CC4E8, 0xF0F8FF, 0xE8F0F8)
                    .sky("sky_icy", "sky_blue", "pal_ice").put("sky", "world_tint", 1.2f).put("sky", "motes", 0.2f)
                    .fog("fog_mist", 0xE6F0FA).ambience("amb_snow", "amb_snow", 1.5f).time("time_morning").filter("grade_cold", 50),
            new Mood("mood_cyber", false, FxScenes.AIR_NEON, 0x0A0420, 0xFF3AD8, 0x0C1030)
                    .sky("sky_neon", "sky_galaxy", "pal_violet").put("sky", "bloom", 1.5f).put("sky", "world_tint", 1.2f).put("sky", "motes", 0.3f)
                    .fog("fog_light", 0x1E0A3C).time("time_night").filter("grade_neon", 75).grid(0x3AF0FF, 0xFF3AD8),
            new Mood("mood_dream", false, FxScenes.AIR_DREAM, 0xC8B8FF, 0xFFD8F0, 0xB8A8D8)
                    .sky("sky_pastel", "sky_sunset", "pal_pink").put("sky", "bright", 1.1f).put("sky", "world_tint", 1.3f).put("sky", "motes", 0.6f)
                    .fog("fog_mist", 0xF0D8FF).ambience("amb_magic", "amb_motes", 1f).time("time_sunrise").filter("grade_dream", 100),
            new Mood("mood_ocean", false, FxScenes.AIR_BUBBLES, 0x06284A, 0x1E8AB8, 0x0A3A50)
                    .sky("sky_ocean", "sky_blue", "pal_ocean").put("sky", "world_tint", 1.5f).put("sky", "motes", 0.4f)
                    .fog("fog_thick", 0x0E4A6E).time("time_noon").filter("grade_deep", 75),
            new Mood("mood_golden", false, FxScenes.AIR_FIREFLIES, 0xFF9A3A, 0xFFE08A, 0x8A6A2A)
                    .sky("sky_golden", "sky_sunset", "pal_gold").put("sky", "horizon", 1.4f).put("sky", "world_tint", 1.2f).put("sky", "motes", 0.5f)
                    .fog("fog_light", 0xFFC878).ambience("amb_motes", "amb_motes", 1.25f).time("time_sunset").filter("grade_warm", 75),
            new Mood("mood_cosmos", false, FxScenes.AIR_DREAM, 0x05040F, 0x3A2A8A, 0x0A0A18)
                    .sky("sky_blackhole", "sky_galaxy", null).put("sky", "stars", 1.6f).put("sky", "meteors", 2f).put("sky", "world_tint", 0.8f).put("sky", "motes", 0.25f)
                    .fog("fog_none", -1).time("time_midnight").filter("grade_vivid", 50),
    };

    public static int index(String id) {
        for (int i = 0; i < IDS.length; i++) if (IDS[i].equals(id)) return i;
        return -1;
    }

    // ───────────── saving and giving back ─────────────

    /**
     * What every touched module holds right now: per module its stored switch ("on", left out when it has none), the
     * stored values of the touched settings ("set") and the names of those that hold nothing ("unset").
     */
    public static Map<String, Object> backup(Target t) {
        Map<String, Object> all = new LinkedHashMap<>();
        for (Map.Entry<String, String[]> e : TOUCHED.entrySet()) {
            String module = e.getKey();
            if (!t.present(module)) continue;
            Map<String, Object> one = new LinkedHashMap<>();
            Boolean on = t.enabledRaw(module);
            if (on != null) one.put("on", on);
            Map<String, Object> values = t.values(module), set = new LinkedHashMap<>();
            List<Object> unset = new ArrayList<>();
            for (String key : e.getValue()) {
                if (values.containsKey(key)) set.put(key, values.get(key));
                else unset.add(key);
            }
            one.put("set", set);
            one.put("unset", unset);
            all.put(module, one);
        }
        return all;
    }

    /** Puts everything of a {@link #backup} back; a module the backup does not hold is left alone. */
    public static void restore(Target t, Map<?, ?> backup) {
        if (backup == null) return;
        for (String module : TOUCHED.keySet()) {
            if (!t.present(module) || !(backup.get(module) instanceof Map<?, ?> one)) continue;
            Map<String, Object> values = t.values(module);
            if (one.get("set") instanceof Map<?, ?> set) {
                for (Map.Entry<?, ?> e : set.entrySet()) values.put(String.valueOf(e.getKey()), e.getValue());
            }
            if (one.get("unset") instanceof List<?> unset) {
                for (Object key : unset) values.remove(String.valueOf(key));
            }
            t.restoreEnabled(module, one.get("on") instanceof Boolean b ? b : null);
        }
    }

    /** Writes mood `index` into the modules (a backup must have been taken first). */
    public static void apply(Target t, int index) {
        Mood mood = ALL[Math.max(0, Math.min(ALL.length - 1, index))];
        for (Map.Entry<String, String[]> e : TOUCHED.entrySet()) {
            String module = e.getKey();
            if (!t.present(module)) continue;
            Map<String, Object> values = t.values(module);
            boolean on = mood.turnsOn(module);
            boolean freeSky = false;
            for (String key : e.getValue()) {
                Object v = mood.value(module, key);
                if (v instanceof String option && t.locked(module, key, option)) {
                    Object other = mood.free.get(module).get(key);
                    if (other == null) {
                        if (mood.offWhenLocked.contains(module)) on = false;
                        v = null;
                    } else {
                        v = other;
                        if (module.equals("sky") && key.equals("sky")) freeSky = true;
                    }
                }
                if (v == null) values.remove(key);
                else values.put(key, v);
            }
            if (freeSky) values.putAll(mood.withFreeSky);
            if (on != t.enabled(module)) t.setEnabled(module, on);
        }
    }
}
