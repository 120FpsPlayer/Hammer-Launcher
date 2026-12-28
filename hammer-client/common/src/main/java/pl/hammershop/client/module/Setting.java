package pl.hammershop.client.module;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.ui.Draw;

import java.util.Map;

/** One option of a module, stored in the active profile. */
public abstract class Setting<T> {
    public final Module module;
    public final String id;
    protected final T def;
    /** A Hammer+ option: without Hammer+ it is shown locked and behaves like its default. */
    public boolean premium;
    /** A heading the panel prints above this option (a lang key, "setting.&lt;section&gt;"), or null. */
    public String section;
    /** When the panel shows this option at all (null: always) – e.g. own colours only with the own palette. */
    public java.util.function.BooleanSupplier shown;

    protected Setting(Module module, String id, T def) {
        this.module = module;
        this.id = id;
        this.def = def;
    }

    /** "setting.&lt;module&gt;.&lt;id&gt;" if it exists, else the shared "setting.&lt;id&gt;". */
    public String label() {
        String own = "setting." + module.id + "." + id;
        return Lang.has(own) ? Lang.t(own) : Lang.t("setting." + id);
    }

    protected Map<String, Object> values() {
        return module.data().values;
    }

    /** Whether the stored value may be used right now. */
    protected boolean unlocked() {
        return !premium || Hammer.plus();
    }

    /** The player set this to something else than it comes with. */
    public boolean changed() {
        return values().containsKey(id) && !def.equals(get());
    }

    protected void store(Object value) {
        values().put(id, value);
        revision++;
        Hammer.config().markDirty();
    }

    private static int revision;

    /** Goes up with every change of any setting (a module that keeps its settings in one object reads them again). */
    public static int revision() {
        return revision;
    }

    /** Settings were written past this class (the launcher's effects – EffectSync): what is kept in one object is read again. */
    public static void touched() {
        revision++;
    }

    public abstract T get();

    public abstract void set(T value);

    public void reset() {
        values().remove(id);
        values().remove(id + ".chroma");
        revision++;
        Hammer.config().markDirty();
    }

    public static final class Bool extends Setting<Boolean> {
        public Bool(Module m, String id, boolean def) {
            super(m, id, def);
        }

        public Boolean get() {
            return unlocked() && values().get(id) instanceof Boolean b ? b : def;
        }

        public void set(Boolean value) {
            store(value);
        }

        public boolean on() {
            return get();
        }
    }

    public static final class Slider extends Setting<Float> {
        public final float min;
        public final float max;
        public final float step;
        /** "%", "x", "" … shown after the number; values with step ≥ 1 are shown as whole numbers. */
        public final String suffix;

        public Slider(Module m, String id, float def, float min, float max, float step, String suffix) {
            super(m, id, def);
            this.min = min;
            this.max = max;
            this.step = step;
            this.suffix = suffix;
        }

        public Float get() {
            return unlocked() && values().get(id) instanceof Number n ? Math.max(min, Math.min(max, n.floatValue())) : def;
        }

        public void set(Float value) {
            store((double) Math.round(value * 1000f) / 1000.0);
        }

        public float value() {
            return get();
        }

        public String text() {
            float v = get();
            String num = step >= 1 ? String.valueOf(Math.round(v)) : suffix.equals("%") ? String.valueOf(Math.round(v * 100)) : String.format(java.util.Locale.ROOT, "%.2f", v).replaceAll("0$", "");
            return num + suffix;
        }
    }

    public static final class Choice extends Setting<Integer> {
        /** Option ids; their labels are "option.&lt;id&gt;". */
        public final String[] options;
        /** Options from this index on need Hammer+ (the earlier ones are free). */
        public int premiumFrom = Integer.MAX_VALUE;
        /** Hammer+ options the player owns anyway (unlocked with a code in the launcher) – theirs without Hammer+. */
        public java.util.function.IntPredicate owned;
        /**
         * Of the Hammer+ options, those Hammer+ itself gives (the launcher's "plusSet"); the others are only bought in the
         * launcher's shop. null = every one from {@link #premiumFrom} on.
         */
        public java.util.function.IntPredicate inPlus;

        public Choice(Module m, String id, int def, String... options) {
            super(m, id, def);
            this.options = options;
        }

        public Integer get() {
            Object v = values().get(id);
            if (unlocked() && v instanceof String s) {
                for (int i = 0; i < options.length; i++) if (options[i].equals(s)) return !locked(i) ? i : def;
            }
            return def;
        }

        /** Whether option `index` needs Hammer+ that the player does not have – or is bought in the shop and not owned. */
        public boolean locked(int index) {
            return index >= premiumFrom && !(Hammer.plus() && covered(index)) && !(owned != null && owned.test(index));
        }

        /** Hammer+ gives option `index` (with no list of its own: every Hammer+ option). */
        public boolean covered(int index) {
            return inPlus == null || inPlus.test(index);
        }

        public void set(Integer value) {
            store(options[Math.max(0, Math.min(options.length - 1, value))]);
        }

        public String option() {
            return options[get()];
        }

        public boolean is(String option) {
            return option().equals(option);
        }

        public String[] labels() {
            String[] l = new String[options.length];
            for (int i = 0; i < options.length; i++) l[i] = Lang.t("option." + options[i]) + (i >= premiumFrom ? "  +" : "");
            return l;
        }
    }

    /** A short text the player types (words to look for in chat, a name to show instead of the nick …). */
    public static final class Text extends Setting<String> {
        /** Most characters the field takes (the panel's text field stops at 64). */
        public static final int MAX = 64;
        /** Shown in the empty field. */
        public final String placeholder;

        public Text(Module m, String id, String def, String placeholder) {
            super(m, id, def);
            this.placeholder = placeholder;
        }

        public String get() {
            return unlocked() && values().get(id) instanceof String s ? s : def;
        }

        public void set(String value) {
            String v = value == null ? "" : value.replaceAll("[\\r\\n\\t]", " ");
            store(v.length() > MAX ? v.substring(0, MAX) : v);
        }

        /** The comma-separated parts, trimmed, without empty ones ("pvp, event" → [pvp, event]). */
        public java.util.List<String> words() {
            java.util.List<String> out = new java.util.ArrayList<>();
            for (String w : get().split(",")) {
                String t = w.trim();
                if (!t.isEmpty()) out.add(t);
            }
            return out;
        }
    }

    public static final class Color extends Setting<Integer> {
        public final boolean allowChroma;
        /** The rainbow needs Hammer+ (the colour itself does not). */
        public boolean chromaPremium;
        private final String chromaKey; // (asked for with every colour of every frame)

        public Color(Module m, String id, int def, boolean allowChroma) {
            super(m, id, def);
            this.allowChroma = allowChroma;
            chromaKey = id + ".chroma";
        }

        public Integer get() {
            return unlocked() && values().get(id) instanceof Number n ? (int) n.longValue() : def;
        }

        public void set(Integer value) {
            store((long) value & 0xFFFFFFFFL);
        }

        public boolean chroma() {
            return chromaAllowed() && values().get(chromaKey) instanceof Boolean b && b;
        }

        /** Whether the rainbow can be switched on right now. */
        public boolean chromaAllowed() {
            return allowChroma && (!chromaPremium || Hammer.plus());
        }

        public void setChroma(boolean on) {
            values().put(chromaKey, on);
            Hammer.config().markDirty();
        }

        /** The colour to draw with right now (animated when rainbow is on); `offset` shifts the rainbow. */
        public int argb(float offset) {
            int c = get();
            if (!chroma()) return c;
            float hue = (System.currentTimeMillis() % 4000L) / 4000f + offset;
            return (c & 0xFF000000) | (Draw.hsv(hue, 0.7f, 1f) & 0xFFFFFF);
        }

        public int argb() {
            return argb(0);
        }
    }
}
