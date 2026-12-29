package pl.hammershop.client.module;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.core.Lang;

import java.util.ArrayList;
import java.util.List;

/** A switchable feature in the module panel, with its options. */
public abstract class Module {
    public enum Category {
        HUD("hud", "hud"),
        /** Walka: who you fight, how you hit and what it looks like. */
        COMBAT("combat", "attack"),
        GAMEPLAY("gameplay", "gamepad"),
        VISUAL("visual", "palette"),
        /** Świat: the sky, the weather, the clouds and the fog, particles and effects in the world around you. */
        WORLD("world", "world"),
        /** Muzyka: the song that plays, its words, and how loud the game is beside them. */
        MUSIC("music", "music"),
        /** Wydajność: limits and switches that save frames on the player's own screen, and „Tryb turbo”. */
        PERFORMANCE("performance", "rocket");

        public final String id;
        public final String icon;

        Category(String id, String icon) {
            this.id = id;
            this.icon = icon;
        }

        public String label() {
            return Lang.t("category." + id);
        }
    }

    public final String id;
    public final String icon;
    public final Category category;
    /** A second place where the module panel lists it (the song's card is a part of the HUD and music) – or null. */
    public Category also;
    private final boolean defaultOn;
    public final List<Setting<?>> settings = new ArrayList<>();

    protected Module(String id, String icon, Category category, boolean defaultOn) {
        this.id = id;
        this.icon = icon;
        this.category = category;
        this.defaultOn = defaultOn;
    }

    public String name() {
        return Lang.t("module." + id);
    }

    public String description() {
        return Lang.t("module." + id + ".desc");
    }

    /** Extra line under the description (e.g. "check the server rules"); null = none. */
    public String note() {
        return Lang.has("module." + id + ".note") ? Lang.t("module." + id + ".note") : null;
    }

    private Config.Profile dataOf;
    private Config.ModuleData data;

    public Config.ModuleData data() {
        // (asked for by every module many times a frame: the profile's map is only looked into when the profile is another one)
        Config.Profile now = Hammer.config().active();
        if (now != dataOf || data == null) {
            data = Hammer.config().module(id);
            dataOf = now;
        }
        return data;
    }

    public boolean enabled() {
        Boolean e = data().enabled;
        return e != null ? e : defaultOn;
    }

    /** On for a player who never touched its switch. */
    public boolean onByDefault() {
        return defaultOn;
    }

    public void setEnabled(boolean on) {
        if (on == enabled()) return;
        data().enabled = on;
        Hammer.config().markDirty();
        if (on) onEnable();
        else onDisable();
    }

    public void toggle() {
        setEnabled(!enabled());
    }

    /** Called when switched on (also once at start if enabled) / off (also when the profile changes). */
    public void onEnable() {
    }

    public void onDisable() {
    }

    /** 20 times per second while enabled. */
    public void tick() {
    }

    /** Starred in the module panel: it gets a quick switch on the pause menu's Hammer panel. */
    public boolean favorite() {
        return Boolean.TRUE.equals(data().values.get(FAVORITE));
    }

    public void setFavorite(boolean on) {
        if (on) data().values.put(FAVORITE, true);
        else data().values.remove(FAVORITE);
        Hammer.config().markDirty();
    }

    /** Kept next to the module's settings in the profile (not a setting: "reset" leaves it alone). */
    public static final String FAVORITE = "favorite";

    public void resetSettings() {
        for (Setting<?> s : settings) s.reset();
    }

    /** Marks an option as Hammer+ only. */
    protected <S extends Setting<?>> S plus(S setting) {
        setting.premium = true;
        return setting;
    }

    protected Setting.Bool bool(String id, boolean def) {
        Setting.Bool s = new Setting.Bool(this, id, def);
        settings.add(s);
        return s;
    }

    protected Setting.Slider slider(String id, float def, float min, float max, float step, String suffix) {
        Setting.Slider s = new Setting.Slider(this, id, def, min, max, step, suffix);
        settings.add(s);
        return s;
    }

    protected Setting.Choice choice(String id, int def, String... options) {
        Setting.Choice s = new Setting.Choice(this, id, def, options);
        settings.add(s);
        return s;
    }

    /** A text option; `placeholder` is a lang key ("setting.&lt;key&gt;") shown while the field is empty. */
    protected Setting.Text text(String id, String def, String placeholder) {
        Setting.Text s = new Setting.Text(this, id, def, placeholder);
        settings.add(s);
        return s;
    }

    protected Setting.Color color(String id, int def, boolean chroma) {
        Setting.Color s = new Setting.Color(this, id, def, chroma);
        settings.add(s);
        return s;
    }
}
