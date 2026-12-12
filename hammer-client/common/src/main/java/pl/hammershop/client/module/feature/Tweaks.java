package pl.hammershop.client.module.feature;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.Move;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.module.TextHud;

import java.util.List;

/** Small switches built on the game's own options and a few client-side visuals. */
public final class Tweaks {
    private Tweaks() {
    }

    /** Vanilla "Sprint: Toggle" with a small indicator on the HUD. */
    public static final class ToggleSprint extends TextHud {
        private final Setting.Bool indicator = bool("indicator", true);

        public ToggleSprint() {
            super("togglesprint", "sprint", Category.GAMEPLAY, false, Anchor.TOP_LEFT);
            order = 7;
        }

        @Override
        public void onEnable() {
            Hammer.platform().setToggleSprint(true);
        }

        @Override
        public void onDisable() {
            Hammer.platform().setToggleSprint(false);
        }

        @Override
        protected void lines(Game g, boolean editor, List<String[]> out) {
            if (!indicator.on()) return;
            if (g.sprinting() || editor) out.add(line("", Lang.t("hud.sprinting")));
        }
    }

    /** Sprints whenever the player moves forward – no Ctrl. Holds the game's sprint key; the game decides the rest. */
    public static final class AutoSprint extends Module {
        public AutoSprint() {
            super("autosprint", "sprint", Category.GAMEPLAY, false);
        }

        @Override
        public void tick() {
            Platform p = Hammer.platform();
            // The player's own Ctrl press / release (or a closed screen) lets go of the key – hold it again.
            if (p.game().inWorld() && p.inGameFocus()) p.holdMoveKey(Move.SPRINT, true);
        }

        @Override
        public void onDisable() {
            Hammer.platform().holdMoveKey(Move.SPRINT, false);
        }
    }

    /**
     * Walks forward without holding W: its key (Y) starts and stops it, S stops it too. Optional sprint while walking.
     * Holds the game's forward key – the movement itself is the game's own.
     */
    public static final class AutoWalk extends TextHud {
        private final Setting.Bool sprint = bool("autowalk_sprint", false);
        private final Setting.Bool indicator = bool("indicator", true);
        private boolean walking;

        public AutoWalk() {
            super("autowalk", "move", Category.GAMEPLAY, false, Anchor.TOP_LEFT);
            order = 8;
        }

        @Override
        public String note() {
            return Lang.t("module.autowalk.note", Hammer.platform().keyName(Keys.AUTOWALK.id));
        }

        public boolean walking() {
            return walking;
        }

        @Override
        public void tick() {
            Platform p = Hammer.platform();
            // Out of the world or dead: never walk on by itself after a respawn.
            if (!p.game().inWorld() || p.game().health() <= 0) {
                stop(p);
                return;
            }
            if (p.keyPressed(Keys.AUTOWALK.id) && p.inGameFocus()) {
                if (walking) {
                    stop(p);
                    return;
                }
                walking = true;
            }
            if (!walking) return;
            if (p.moveKey(Move.BACK)) {
                stop(p);
                return;
            }
            // A screen is open: the game let go of the keys – walking goes on once it closes.
            if (!p.inGameFocus()) return;
            p.holdMoveKey(Move.FORWARD, true);
            if (sprint.on()) p.holdMoveKey(Move.SPRINT, true);
        }

        private void stop(Platform p) {
            if (!walking) return;
            walking = false;
            p.holdMoveKey(Move.FORWARD, false);
            if (sprint.on() && !(Modules.autoSprint != null && Modules.autoSprint.enabled())) p.holdMoveKey(Move.SPRINT, false);
        }

        @Override
        public void onDisable() {
            stop(Hammer.platform());
        }

        @Override
        protected void lines(Game g, boolean editor, List<String[]> out) {
            if (indicator.on() && (walking || editor)) out.add(line("", Lang.t("hud.autowalk")));
        }
    }

    /** Vanilla "Sneak: Toggle". */
    public static final class ToggleSneak extends Module {
        public ToggleSneak() {
            super("togglesneak", "sneak", Category.GAMEPLAY, false);
        }

        @Override
        public void onEnable() {
            Hammer.platform().setToggleSneak(true);
        }

        @Override
        public void onDisable() {
            Hammer.platform().setToggleSneak(false);
        }
    }

    /** Brightness far above the vanilla maximum: caves and nights are fully lit. */
    public static final class Fullbright extends Module {
        private static final double BRIGHT = 14.0;

        public Fullbright() {
            super("fullbright", "fullbright", Category.VISUAL, false);
        }

        @Override
        public void onEnable() {
            double now = Hammer.platform().gamma();
            if (now <= 1.0) data().values.put("saved_gamma", now);
            Hammer.platform().setGamma(BRIGHT);
        }

        @Override
        public void onDisable() {
            Object saved = data().values.get("saved_gamma");
            Hammer.platform().setGamma(saved instanceof Number n ? Math.max(0, Math.min(1, n.doubleValue())) : 0.5);
        }

        @Override
        public void tick() {
            // The options screen clamps brightness back to 0–1; put it up again.
            if (Hammer.platform().gamma() < BRIGHT - 0.5) Hammer.platform().setGamma(BRIGHT);
        }
    }

    /** No camera shake when you take damage (vanilla "Damage Tilt" at 0). */
    public static final class NoHurtCam extends Module {
        public NoHurtCam() {
            super("nohurtcam", "hurtcam", Category.VISUAL, false);
        }

        @Override
        public void onEnable() {
            double now = Hammer.platform().damageTilt();
            if (now > 0) data().values.put("saved", now);
            Hammer.platform().setDamageTilt(0);
        }

        @Override
        public void onDisable() {
            Hammer.platform().setDamageTilt(data().values.get("saved") instanceof Number n ? n.doubleValue() : 1.0);
        }
    }

    /** The field of view no longer jumps when sprinting or under speed effects (vanilla "FOV Effects" at 0). */
    public static final class StaticFov extends Module {
        public StaticFov() {
            super("staticfov", "fov", Category.VISUAL, false);
        }

        @Override
        public void onEnable() {
            double now = Hammer.platform().fovEffects();
            if (now > 0) data().values.put("saved", now);
            Hammer.platform().setFovEffects(0);
        }

        @Override
        public void onDisable() {
            Hammer.platform().setFovEffects(data().values.get("saved") instanceof Number n ? n.doubleValue() : 1.0);
        }
    }

    /** Your own time of day – only you see it. „Jak na zegarku” follows the clock of your computer. */
    public static final class TimeChanger extends Module {
        private static final long[] TIMES = {1000, 6000, 12000, 13000, 18000, 23000};
        private static final int CLOCK = 6;
        private final Setting.Choice time = choice("time_of_day", 1, "time_morning", "time_noon", "time_sunset", "time_night", "time_midnight", "time_sunrise", "time_clock");

        public TimeChanger() {
            super("timechanger", "time", Category.WORLD, false);
        }

        public long time() {
            int i = time.get();
            return i == CLOCK ? clockTime(java.time.LocalTime.now()) : TIMES[Math.max(0, Math.min(TIMES.length - 1, i))];
        }

        /** The game's day time for a clock time: 6:00 is the game's 0 (sunrise), noon 6000, midnight 18000. */
        public static long clockTime(java.time.LocalTime t) {
            long minutes = t.getHour() * 60L + t.getMinute();
            return Math.floorMod(Math.round((minutes - 360) * 1000 / 60.0 + t.getSecond() * 1000 / 3600.0), 24000L);
        }
    }

    /**
     * Your own weather on your screen: clear, rain, a thunderstorm with flashes or snow. Only you see it; the server's
     * weather is untouched (the weather HUD still shows the real one).
     */
    public static final class Weather extends Module {
        public static final int CLEAR = 0, RAIN = 1, THUNDER = 2, SNOW = 3;
        private final Setting.Choice mode = choice("weather_mode", CLEAR, "weather_clear", "weather_rain", "weather_thunder", "weather_snow");
        private final Setting.Slider strength = slider("weather_strength", 1f, 0.2f, 1f, 0.05f, "%");
        private final Setting.Bool flashes = bool("weather_flashes", true);
        private final java.util.Random random = new java.util.Random();
        private int nextFlash = 100;

        public Weather() {
            super("weather", "weather", Category.WORLD, false);
        }

        public int mode() {
            return Math.max(CLEAR, Math.min(SNOW, mode.get()));
        }

        /** Rain (or snow) strength on your screen, 0 for clear skies. */
        public float rain() {
            return mode() == CLEAR ? 0f : strength.value();
        }

        public float thunder() {
            return mode() == THUNDER ? strength.value() : 0f;
        }

        public boolean snow() {
            return mode() == SNOW;
        }

        @Override
        public void tick() {
            if (mode() != THUNDER || !flashes.on() || --nextFlash > 0) return;
            // A flash every 8–30 s, more often in a stronger storm.
            nextFlash = Math.round((160 + random.nextInt(440)) / (0.5f + strength.value() * 0.5f));
            Hammer.platform().weatherFlash(random.nextFloat());
        }
    }
}
