package pl.hammershop.client.module.feature;

import pl.hammershop.client.core.ColorGrade;
import pl.hammershop.client.core.FxScenes;
import pl.hammershop.client.core.SwordTrail;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

/**
 * The „Efekty” modules – things that happen only on your own screen and change nothing in the game: kill effects, hit
 * effects, the sword trail, the jump ring, the dissolve of dying mobs, the neon grid, the aura and the colour filter.
 * They only read what the game shows anyway (your own hits, an entity the game draws dying, where you stand); nothing
 * is sent to a server and nothing is seen through a wall. All of them are free.
 */
public final class FxModules {
    private FxModules() {
    }

    /** Kept next to a module's settings: the launcher's graphics preset its amounts were last lowered for. */
    static final String LAUNCHER_GRAPHICS = SkyModule.LAUNCHER_GRAPHICS;

    /** True once per newly picked weak preset („Słaby komputer” / „Maks. FPS”) – the module then lowers its amounts. */
    static boolean weakPreset(Module m, String preset) {
        if (preset == null || preset.isEmpty() || preset.equals(m.data().values.get(LAUNCHER_GRAPHICS))) return false;
        m.data().values.put(LAUNCHER_GRAPHICS, preset);
        pl.hammershop.client.Hammer.config().markDirty();
        return preset.equals("low") || preset.equals("fps");
    }

    private static <S extends Setting<?>> S head(String section, S s) {
        s.section = section;
        return s;
    }

    /** A module of this file that lowers itself for the launcher's weak presets. */
    public abstract static class Effect extends Module {
        Effect(String id, String icon, Category category) {
            super(id, icon, category, false);
        }

        /** The launcher's graphics preset: lower the amounts once when a weak one was picked. */
        public void launcherGraphics(String preset) {
        }
    }

    /** „Efekty zabójstwa”: when your hit finishes a mob or a player, an effect plays where it died. */
    public static final class KillEffects extends Effect {
        private final Setting.Choice style = choice("kill_style", 0, FxScenes.KILLS);
        private final Setting.Slider amount = slider("kill_amount", 1f, 0.5f, 2f, 0.25f, "x");
        private final Setting.Bool ownColor = bool("kill_own_color", false);
        private final Setting.Color color = color("kill_color", 0xFFFFD23A, true);
        private final Setting.Bool mobs = head("kill_who", bool("kill_mobs", true));
        private final Setting.Bool players = bool("kill_players", true);
        private final Setting.Bool sound = head("kill_more", bool("kill_sound", true));

        public KillEffects() {
            super("killfx", "skull", Category.VISUAL);
            color.shown = ownColor::on;
        }

        public int style() {
            return style.get();
        }

        public float amount() {
            return amount.value();
        }

        /** Your colour (RGB), or -1 for each effect's own. */
        public int color() {
            return ownColor.on() ? color.argb() & 0xFFFFFF : -1;
        }

        public boolean counts(boolean player) {
            return player ? players.on() : mobs.on();
        }

        public boolean sound() {
            return sound.on();
        }

        @Override
        public void launcherGraphics(String preset) {
            if (weakPreset(this, preset) && amount.value() > 0.5f) amount.set(0.5f);
        }
    }

    /** „Efekty trafienia”: particles where your hit lands, more on a critical hit, and a hit sound of your choice. */
    public static final class HitEffects extends Effect {
        public static final String[] SOUNDS = {"snd_none", "snd_ding", "snd_orb", "snd_pop", "snd_glass", "snd_anvil", "snd_crit", "snd_blast"};
        private final Setting.Choice style = choice("hit_style", 0, FxScenes.HITS);
        private final Setting.Slider amount = slider("hit_amount", 1f, 0.5f, 3f, 0.25f, "x");
        private final Setting.Bool crit = bool("hit_crit", true);
        private final Setting.Bool ownColor = bool("hit_own_color", false);
        private final Setting.Color color = color("hit_color", 0xFFFFE27A, true);
        private final Setting.Choice sound = head("hit_sounds", choice("hit_sound", 0, SOUNDS));
        private final Setting.Slider volume = slider("hit_volume", 0.6f, 0.1f, 1f, 0.05f, "%");

        public HitEffects() {
            super("hitfx", "star", Category.VISUAL);
            color.shown = ownColor::on;
            volume.shown = () -> sound.get() != 0;
        }

        public int style() {
            return style.get();
        }

        public float amount() {
            return amount.value();
        }

        /** A critical hit bursts more. */
        public boolean crit() {
            return crit.on();
        }

        public int color() {
            return ownColor.on() ? color.argb() & 0xFFFFFF : -1;
        }

        /** 0 = no sound, else an index into {@link #SOUNDS}. */
        public int sound() {
            return sound.get();
        }

        public float volume() {
            return volume.value();
        }

        @Override
        public void launcherGraphics(String preset) {
            if (weakPreset(this, preset) && amount.value() > 0.5f) amount.set(0.5f);
        }
    }

    /** „Ślad miecza”: a glowing arc follows your swing, in first person and in F5. */
    public static final class SwordTrailModule extends Effect {
        private final Setting.Choice style = choice("trail_style", SwordTrail.GRADIENT, SwordTrail.STYLES);
        private final Setting.Color color = color("trail_color", 0xFFFFC83A, false);
        private final Setting.Color color2 = color("trail_color2", 0xFFFF3A8C, false);
        private final Setting.Slider length = slider("trail_length", 0.7f, 0.3f, 1f, 0.05f, "%");
        private final Setting.Slider width = slider("trail_width", 1f, 0.5f, 2f, 0.1f, "x");
        private final Setting.Bool glow = bool("trail_glow", true);
        private final Setting.Bool sparks = bool("trail_sparks", true);
        private final Setting.Bool firstPerson = head("trail_when", bool("trail_first", true));
        private final Setting.Bool thirdPerson = bool("trail_third", true);
        private final Setting.Bool weaponOnly = bool("trail_weapon", false);

        public SwordTrailModule() {
            super("swordtrail", "attack", Category.VISUAL);
            color.shown = () -> style.get() == SwordTrail.SOLID || style.get() == SwordTrail.GRADIENT;
            color2.shown = () -> style.get() == SwordTrail.GRADIENT;
        }

        public int style() {
            return style.get();
        }

        public int color() {
            return color.get() & 0xFFFFFF;
        }

        public int color2() {
            return color2.get() & 0xFFFFFF;
        }

        public float length() {
            return length.value();
        }

        public float width() {
            return width.value();
        }

        public boolean glow() {
            return glow.on();
        }

        public boolean sparks() {
            return sparks.on();
        }

        public boolean in(boolean first) {
            return first ? firstPerson.on() : thirdPerson.on();
        }

        /** Only with a sword, an axe, a trident or a mace in the hand. */
        public boolean weaponOnly() {
            return weaponOnly.on();
        }

        @Override
        public void launcherGraphics(String preset) {
            if (weakPreset(this, preset)) {
                glow.set(false);
                sparks.set(false);
            }
        }
    }

    /** „Krąg skoku”: a glowing ring on the ground where you jump (and, if you like, where you land). */
    public static final class JumpRing extends Effect {
        private final Setting.Choice style = choice("ring_style", 1, FxScenes.RINGS);
        private final Setting.Color color = color("ring_color", 0xFF4FE3FF, true);
        private final Setting.Color color2 = color("ring_color2", 0xFFFFFFFF, false);
        private final Setting.Slider size = slider("ring_size", 1f, 0.5f, 2f, 0.1f, "x");
        private final Setting.Bool sparks = bool("ring_sparks", true);
        private final Setting.Bool landing = bool("ring_land", true);

        public JumpRing() {
            super("jumpring", "portal", Category.WORLD);
        }

        public int style() {
            return style.get();
        }

        public int color() {
            return color.argb() & 0xFFFFFF;
        }

        public int color2() {
            return color2.get() & 0xFFFFFF;
        }

        public float size() {
            return size.value();
        }

        public boolean sparks() {
            return sparks.on();
        }

        /** Also a smaller ring where you land (not when „Fala przy lądowaniu” already shows its wave there). */
        public boolean landing() {
            return landing.on();
        }

        @Override
        public void launcherGraphics(String preset) {
            if (weakPreset(this, preset)) sparks.set(false);
        }
    }

    /** „Rozpad”: a dying mob falls apart into rising specks in its own colours. */
    public static final class Dissolve extends Effect {
        private final Setting.Choice whom = choice("dis_whom", 1, "dis_mine", "dis_all");
        private final Setting.Slider amount = slider("dis_amount", 1f, 0.5f, 2f, 0.25f, "x");
        private final Setting.Bool smoke = bool("dis_smoke", true);

        public Dissolve() {
            super("dissolve", "magic", Category.WORLD);
        }

        /** Only what you killed yourself (else every mob that dies near you). */
        public boolean mineOnly() {
            return whom.get() == 0;
        }

        public float amount() {
            return amount.value();
        }

        /** The game's own puff of smoke is left out where a mob dissolves. */
        public boolean hideSmoke() {
            return smoke.on();
        }

        @Override
        public void launcherGraphics(String preset) {
            if (weakPreset(this, preset) && amount.value() > 0.5f) amount.set(0.5f);
        }
    }

    /** „Siatka”: a neon grid on the ground round you that fades with distance and pulses. */
    public static final class NeonGridModule extends Effect {
        private final Setting.Color color = color("grid_color", 0xFF3AF0FF, true);
        private final Setting.Color color2 = color("grid_color2", 0xFFFF3AD8, false);
        private final Setting.Slider radius = slider("grid_radius", 8f, 4f, 12f, 1f, "");
        private final Setting.Slider width = slider("grid_width", 1f, 0.5f, 3f, 0.25f, "x");
        private final Setting.Slider pulse = slider("grid_pulse", 0.8f, 0f, 1f, 0.05f, "%");
        private final Setting.Slider strength = slider("grid_strength", 0.8f, 0.2f, 1f, 0.05f, "%");
        private final Setting.Bool glow = bool("grid_glow", true);

        public NeonGridModule() {
            super("neongrid", "grid", Category.WORLD);
        }

        public int color() {
            return color.argb() & 0xFFFFFF;
        }

        public int color2() {
            return color2.get() & 0xFFFFFF;
        }

        public int radius() {
            return Math.round(radius.value());
        }

        public float width() {
            return width.value();
        }

        public float pulse() {
            return pulse.value();
        }

        public float strength() {
            return strength.value();
        }

        public boolean glow() {
            return glow.on();
        }

        @Override
        public void launcherGraphics(String preset) {
            if (weakPreset(this, preset)) {
                glow.set(false);
                if (radius.value() > 6f) radius.set(6f);
            }
        }
    }

    /** „Aura”: lights that circle you, rings of energy or a magic circle under your feet – seen in F5, only by you. */
    public static final class Aura extends Effect {
        public static final String[] STYLES = {"aura_orbs", "aura_rings", "aura_circle", "aura_flame"};
        public static final int ORBS = 0, RINGS = 1, CIRCLE = 2, FLAME = 3;
        private final Setting.Choice style = choice("aura_style", 0, STYLES);
        private final Setting.Color color = color("aura_color", 0xFFFFC83A, true);
        private final Setting.Color color2 = color("aura_color2", 0xFFFF5CA8, false);
        private final Setting.Slider amount = slider("aura_amount", 1f, 0.5f, 2f, 0.25f, "x");
        private final Setting.Bool first = bool("aura_first", false);

        public Aura() {
            super("aura", "fire", Category.VISUAL);
        }

        public int style() {
            return style.get();
        }

        public int color() {
            return color.argb() & 0xFFFFFF;
        }

        public int color2() {
            return color2.get() & 0xFFFFFF;
        }

        public float amount() {
            return amount.value();
        }

        /** Also in first person (the magic circle and the rings round your feet). */
        public boolean firstPerson() {
            return first.on();
        }

        @Override
        public void launcherGraphics(String preset) {
            if (weakPreset(this, preset) && amount.value() > 0.5f) amount.set(0.5f);
        }
    }

    /** „Filtr kolorów”: the whole world through a colour look, as strong as you like. */
    public static final class ColorFilter extends Effect {
        private final Setting.Choice filter = choice("cf_filter", 0, ColorGrade.FILTERS);
        private final Setting.Slider strength = slider("cf_strength", 75f, 25f, 100f, 25f, "%");

        public ColorFilter() {
            super("colorfilter", "contrast", Category.WORLD);
        }

        /** The post effect to run now ("grade_vivid_3"). */
        public String effect() {
            return ColorGrade.effect(filter.get(), ColorGrade.step(strength.value()));
        }
    }
}
