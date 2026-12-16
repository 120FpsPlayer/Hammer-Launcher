package pl.hammershop.client.module.feature;

import pl.hammershop.client.core.Skies;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

/**
 * Niebo: one of our own skies ({@link Skies}) instead of the game's – a galaxy, an aurora, hellfire, a sunset, a black
 * hole … The first {@link Skies#FREE} are for everyone; of the rest, Hammer+ gives those of its set (the launcher file's
 * "plusSet.skies" – every one from an older launcher) and the others are the player's once bought in the launcher's shop
 * or unlocked with a code ("unlocked.skies"). Only on your screen; the time of day,
 * the time changer and the rain still change it. Picked in the module panel (the „Świat” tab), where every part of it
 * can be set: its colours (a ready palette or two of your own), light and colour, how much of each layer it shows, the
 * big object on it (which one, how big, where), the motion, how much of its colour the world takes, the specks in the
 * air and the quality ({@link Skies.Look}).
 */
public final class SkyModule extends Module {
    private final Setting.Choice sky = choice("sky", 3, Skies.IDS);
    private final Setting.Bool night = bool("sky_night", true);
    /** Before the „Barwa świata” slider: the fog in the sky's colour or not (kept only to read an older choice). */
    private final Setting.Bool fog = bool("sky_fog", true);
    private final Setting.Bool clouds = bool("sky_clouds", true);

    private final Setting.Choice palette = head("sky_colors", choice("palette", 0, Skies.PALETTES));
    private final Setting.Color palDark = color("pal_dark", 0xFF1C0A36, false);
    private final Setting.Color palLight = color("pal_light", 0xFFFFD2F4, false);
    private final Setting.Slider palMix = slider("pal_mix", 0.85f, 0f, 1f, 0.05f, "%");
    private final Setting.Slider bright = slider("bright", 1f, 0.5f, 1.5f, 0.05f, "%");
    private final Setting.Slider satur = slider("satur", 1f, 0f, 2f, 0.05f, "%");

    private final Setting.Slider stars = head("sky_layers", slider("stars", 1f, 0f, 2f, 0.05f, "%"));
    private final Setting.Slider twinkle = slider("twinkle", 1f, 0f, 2f, 0.05f, "%");
    private final Setting.Slider gas = slider("gas", 1f, 0f, 2f, 0.05f, "%");
    private final Setting.Slider aurora = slider("aurora", 1f, 0f, 2f, 0.05f, "%");
    private final Setting.Slider meteors = slider("meteors", 1f, 0f, 3f, 0.1f, "%");
    private final Setting.Slider horizon = slider("horizon", 1f, 0f, 2f, 0.05f, "%");
    private final Setting.Slider bloom = slider("bloom", 1f, 0f, 2f, 0.05f, "%");
    private final Setting.Slider speed = slider("speed", 1f, 0f, 3f, 0.1f, "%");

    private final Setting.Choice hero = head("sky_object", choice("hero", 0, Skies.HEROES));
    private final Setting.Slider heroSize = slider("hero_size", 1f, 0.5f, 2.5f, 0.05f, "%");
    private final Setting.Slider heroAz = slider("hero_az", 0f, -180f, 180f, 5f, "°");
    private final Setting.Slider heroEl = slider("hero_el", 0f, -30f, 40f, 1f, "°");
    private final Setting.Choice heroPalette = choice("hero_pal", 0, HERO_PALETTES);

    private final Setting.Slider tint = head("sky_world", slider("world_tint", 1f, 0f, 2f, 0.05f, "%"));
    private final Setting.Slider motes = slider("motes", 0.3f, 0f, 1f, 0.05f, "%");
    private final Setting.Choice quality = choice("quality", Skies.Look.HIGH, QUALITIES);

    /** The object's palette: like the sky, then the ready palettes ({@link Skies#PALETTES} without the own colours). */
    public static final String[] HERO_PALETTES = heroPalettes();

    private static String[] heroPalettes() {
        String[] p = java.util.Arrays.copyOf(Skies.PALETTES, Skies.PAL_CUSTOM);
        p[0] = "pal_sky";
        return p;
    }

    /** „Jakość”: Niska … Ultra ({@link Skies.Look#LOW} … {@link Skies.Look#ULTRA}). */
    public static final String[] QUALITIES = {"q_low", "q_medium", "q_high", "q_ultra"};

    private final Skies.Look look = new Skies.Look();
    private long lookAt = Long.MIN_VALUE;
    private int lookRevision = -1;

    public SkyModule() {
        super("sky", "sky", Category.WORLD, false);
        sky.premiumFrom = Skies.FREE;
        // a sky unlocked with a code in the launcher ("unlocked.skies") is the player's own, with or without Hammer+
        sky.owned = i -> pl.hammershop.client.Hammer.config() != null && pl.hammershop.client.Hammer.config().owns(pl.hammershop.client.core.Config.UNLOCKED_SKIES, Skies.IDS[i]);
        // Hammer+ gives the skies of its set ("plusSet.skies" – every one from an older launcher), the rest is bought
        sky.inPlus = i -> pl.hammershop.client.Hammer.config() == null || pl.hammershop.client.Hammer.config().plusCovers(pl.hammershop.client.core.Config.UNLOCKED_SKIES, Skies.IDS[i]);
        fog.shown = () -> false;
        palDark.shown = palLight.shown = () -> palette.get() == Skies.PAL_CUSTOM;
        palMix.shown = () -> palette.get() != 0;
        // the big objects of the new skies are Hammer+, like those skies (the sky's own object and none are for everyone)
        hero.premiumFrom = 2;
        heroSize.shown = heroAz.shown = heroEl.shown = heroPalette.shown = () -> hero.get() != 1;
    }

    private static <S extends Setting<?>> S head(String section, S s) {
        s.section = section;
        return s;
    }

    /** The picked sky's id (a Hammer+ one falls back to the default once it is neither covered by Hammer+ nor owned). */
    public String sky() {
        return Skies.IDS[Math.max(0, Math.min(Skies.IDS.length - 1, sky.get()))];
    }

    public Setting.Choice choice() {
        return sky;
    }

    /** The palette option (the panel draws it as colour chips). */
    public Setting.Choice paletteChoice() {
        return palette;
    }

    /** Picks a sky by id; false for an unknown one or a Hammer+ one the player neither has Hammer+ for nor owns. */
    public boolean pick(String id) {
        int i = Skies.index(id);
        if (i < 0 || sky.locked(i)) return false;
        sky.set(i);
        return true;
    }

    /** Day skies get dark at night and show stars. */
    public boolean darkenAtNight() {
        return night.on();
    }

    /** The fog and the far terrain fade to the sky's horizon instead of the game's blue (any „Barwa świata” above 0). */
    public boolean fog() {
        return tint() > 0.004f;
    }

    /**
     * „Barwa świata”, 0 … 2: how much of the sky's colour the fog and the far terrain take (1 = all of it), above 1
     * the fog comes nearer and a thin veil of the sky's colour lies over the world. An older „no fog in the sky's
     * colour” counts as 0 until the slider is moved.
     */
    public float tint() {
        if (!data().values.containsKey("world_tint") && !fog.on()) return 0f;
        return tint.value();
    }

    /** „Drobinki w powietrzu”, 0 … 1. */
    public float motes() {
        return motes.value();
    }

    /** „Prędkość ruchu”, 0 (still) … 3. */
    public float speed() {
        return speed.value();
    }

    /** „Jakość”: {@link Skies.Look#LOW} … {@link Skies.Look#ULTRA}. */
    public int quality() {
        return quality.get();
    }

    /** Sets „Jakość” (the launcher's „Słaby komputer” and „Maks. FPS” presets ask for the low one). */
    public void setQuality(int q) {
        quality.set(Math.max(Skies.Look.LOW, Math.min(Skies.Look.ULTRA, q)));
    }

    /** Kept next to the settings (not one: „reset” leaves it): the launcher's graphics preset last followed. */
    public static final String LAUNCHER_GRAPHICS = "launcher_graphics";

    /**
     * The launcher's graphics preset of this game ({@link pl.hammershop.client.core.Config#graphics}): when it changes
     * to „Słaby komputer” ("low") or „Maks. FPS” ("fps"), „Jakość” goes to „Niska” – once per change, so the player can
     * raise it again. True when the quality was lowered.
     */
    public boolean launcherGraphics(String preset) {
        if (preset == null || preset.isEmpty() || preset.equals(data().values.get(LAUNCHER_GRAPHICS))) return false;
        data().values.put(LAUNCHER_GRAPHICS, preset);
        pl.hammershop.client.Hammer.config().markDirty();
        if (!preset.equals("low") && !preset.equals("fps")) return false;
        setQuality(Skies.Look.LOW);
        return true;
    }

    /** The game's own clouds: kept over the day skies when switched on, never over the night and space ones. */
    public boolean gameClouds() {
        return clouds.on() && Skies.cloudy(sky());
    }

    /**
     * Every setting of the sky as one {@link Skies.Look} – the same object each time, read again only when a setting
     * changed or a quarter of a second has passed (reading the settings boxes numbers – not in every frame).
     */
    public Skies.Look look() {
        long now = System.nanoTime();
        int rev = Setting.revision();
        if (rev == lookRevision && now - lookAt < 250_000_000L) return look;
        lookRevision = rev;
        lookAt = now;
        Skies.Look l = look;
        l.palette = palette.get();
        l.customDark = palDark.get() & 0xFFFFFF;
        l.customLight = palLight.get() & 0xFFFFFF;
        l.paletteMix = palMix.value();
        l.brightness = bright.value();
        l.saturation = satur.value();
        l.stars = stars.value();
        l.twinkle = twinkle.value();
        l.clouds = gas.value();
        l.aurora = aurora.value();
        l.meteors = meteors.value();
        l.horizon = horizon.value();
        l.bloom = bloom.value();
        l.hero = hero.get();
        l.heroSize = heroSize.value();
        l.heroAz = heroAz.value();
        l.heroEl = heroEl.value();
        l.heroPalette = heroPalette.get();
        l.quality = quality.get();
        return l;
    }
}
