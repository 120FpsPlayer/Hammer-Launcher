package pl.hammershop.client.module.feature;

import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

/**
 * The „Świat” tab's own modules: the clouds, the fog, shooting stars and a rainbow, raindrops on the screen, breath in
 * the frost and footprints. All of them change only what this screen draws – the server and other players see their
 * own world.
 */
public final class World {
    private World() {
    }

    /** „Chmury”: off, flat or full whatever the game's options say, in your colour and at your height. */
    public static final class Clouds extends Module {
        /** As the game's options say, off, flat (the game's "fast") or full (its "fancy"). */
        public static final int GAME = 0, OFF = 1, FLAT = 2, FULL = 3;
        private final Setting.Choice mode = choice("clouds_mode", GAME, "clouds_game", "clouds_off", "clouds_flat", "clouds_full");
        private final Setting.Color color = color("clouds_color", 0xFFFFFFFF, true);
        private final Setting.Slider height = slider("clouds_height", 0f, -64f, 128f, 8f, "");

        public Clouds() {
            super("clouds", "cloud", Category.WORLD, false);
            color.chromaPremium = true;
        }

        public int mode() {
            return Math.max(GAME, Math.min(FULL, mode.get()));
        }

        /** The clouds' colour (RGB) the game's own colour is multiplied by – white keeps it, dark stays dark at night. */
        public int tint() {
            return color.argb() & 0xFFFFFF;
        }

        /** Blocks the clouds are moved up (or down). */
        public float lift() {
            return height.value();
        }

        /** The game's cloud colour (RGB, 0–1 each) with this tint: night and rain keep darkening it. */
        public static float[] tinted(float r, float g, float b, int tint) {
            return new float[] {r * (tint >> 16 & 255) / 255f, g * (tint >> 8 & 255) / 255f, b * (tint & 255) / 255f};
        }
    }

    /** „Mgła”: no fog, lighter, thick or a heavy mist – and, if you want, in your own colour. */
    public static final class Fog extends Module {
        public static final int NONE = 0, LIGHT = 1, THICK = 2, MIST = 3;
        /** How far the fog starts and ends compared with the game's (NONE: far beyond the render distance). */
        private static final float[] SCALE = {1000f, 1.7f, 0.45f, 0.16f};
        private final Setting.Choice mode = choice("fog_mode", LIGHT, "fog_none", "fog_light", "fog_thick", "fog_mist");
        private final Setting.Bool own = bool("fog_own_color", false);
        private final Setting.Color color = color("fog_color", 0xFFE4ECF4, false);
        private final Setting.Bool liquids = bool("fog_liquids", false);

        public Fog() {
            super("fog", "fog", Category.WORLD, false);
        }

        public int mode() {
            return Math.max(NONE, Math.min(MIST, mode.get()));
        }

        /** The fog's distances times this (the game's when 1). */
        public float scale() {
            return SCALE[mode()];
        }

        /** Also under water and in lava (only "no fog" and "lighter" – a thicker fog there would blind you). */
        public boolean liquids() {
            return liquids.on() && mode() <= LIGHT;
        }

        /**
         * The fog colour (RGB) for the game's own `rgb`, or -1 to keep it: your colour, as bright as the game's would
         * be now – a white mist stays dark at night.
         */
        public int color(int rgb) {
            if (!own.on()) return -1;
            return shade(color.get() & 0xFFFFFF, rgb);
        }

        /** `target` as bright as `game` (by luminance; a little brighter so the mist reads as mist). */
        public static int shade(int target, int game) {
            float lum = (0.299f * (game >> 16 & 255) + 0.587f * (game >> 8 & 255) + 0.114f * (game & 255)) / 255f;
            float tl = Math.max(0.05f, (0.299f * (target >> 16 & 255) + 0.587f * (target >> 8 & 255) + 0.114f * (target & 255)) / 255f);
            float k = Math.min(1.15f, lum * 1.1f) / tl;
            int r = Math.min(255, Math.round((target >> 16 & 255) * k));
            int g = Math.min(255, Math.round((target >> 8 & 255) * k));
            int b = Math.min(255, Math.round((target & 255) * k));
            return r << 16 | g << 8 | b;
        }
    }

    /** „Efekty na niebie”: shooting stars at night, a rainbow after the rain and an aurora – over any sky. */
    public static final class SkyEffects extends Module {
        public static final int METEORS_OFF = 0, METEORS_RARE = 1, METEORS_OFTEN = 2, METEORS_SHOWER = 3;
        public static final int AURORA_OFF = 0, AURORA_COLD = 1, AURORA_ALWAYS = 2;
        private final Setting.Choice meteors = choice("skyfx_meteors", METEORS_OFTEN, "meteors_off", "meteors_rare", "meteors_often", "meteors_shower");
        private final Setting.Bool rainbow = bool("skyfx_rainbow", true);
        private final Setting.Choice aurora = choice("skyfx_aurora", AURORA_OFF, "aurora_off", "aurora_cold", "aurora_always");

        public SkyEffects() {
            super("skyfx", "meteor", Category.WORLD, false);
            meteors.premiumFrom = METEORS_SHOWER;
            aurora.premiumFrom = AURORA_COLD;
        }

        public int meteors() {
            return Math.max(METEORS_OFF, Math.min(METEORS_SHOWER, meteors.get()));
        }

        public boolean rainbow() {
            return rainbow.on();
        }

        public int aurora() {
            return Math.max(AURORA_OFF, Math.min(AURORA_ALWAYS, aurora.get()));
        }
    }

    /** „Krople na ekranie”: raindrops land on the screen and run down when it rains on you; snowflakes melt on it. */
    public static final class RainScreen extends Module {
        private final Setting.Slider amount = slider("drops_amount", 1f, 0.25f, 2f, 0.25f, "x");
        private final Setting.Bool snow = bool("drops_snow", true);
        private final Setting.Bool lookUp = bool("drops_look_up", true);

        public RainScreen() {
            super("raindrops", "rain", Category.WORLD, false);
        }

        public float amount() {
            return amount.value();
        }

        public boolean snow() {
            return snow.on();
        }

        /** More drops when you look up into the rain, fewer when you look down. */
        public boolean lookUp() {
            return lookUp.on();
        }
    }

    /** „Oddech na mrozie”: a little cloud of breath in front of the face in the cold (snowy places, your snow). */
    public static final class Breath extends Module {
        private final Setting.Bool others = bool("breath_others", true);
        private final Setting.Bool own = bool("breath_own", true);

        public Breath() {
            super("breath", "snowflake", Category.WORLD, false);
        }

        public boolean others() {
            return others.on();
        }

        /** Your own breath in front of the camera (in first person it is a puff at the bottom of the screen). */
        public boolean own() {
            return own.on();
        }
    }

    /** „Ślady stóp”: footprints stay behind you (and other players) in snow, sand and mud for a while. */
    public static final class Footprints extends Module {
        public static final int SOFT = 0, ALL = 1;
        private final Setting.Choice where = choice("steps_where", SOFT, "steps_soft", "steps_all");
        private final Setting.Slider seconds = slider("steps_seconds", 20f, 5f, 60f, 5f, " s");
        private final Setting.Bool others = bool("steps_others", true);

        public Footprints() {
            super("footprints", "steps", Category.WORLD, false);
        }

        /** Footprints on every block, not only on snow, sand, mud, gravel and dirt. */
        public boolean everywhere() {
            return where.get() == ALL;
        }

        public float seconds() {
            return seconds.value();
        }

        public boolean others() {
            return others.on();
        }
    }

    /**
     * Mokry świat: in rain – the server's or „Własna pogoda” – the ground round you gets darker with a sheen of the
     * sky, puddles on level ground mirror the sky and the drops make rings in them; afterwards it dries slowly. Only on
     * your screen ({@link pl.hammershop.client.core.Wet}); not where it snows or never rains.
     */
    public static final class WetWorld extends Module {
        private final Setting.Slider wetness = slider("wet_amount", 0.8f, 0f, 1f, 0.05f, "%");
        private final Setting.Slider puddles = slider("wet_puddles", 0.6f, 0f, 1f, 0.05f, "%");
        private final Setting.Slider ripples = slider("wet_ripples", 0.8f, 0f, 1f, 0.05f, "%");
        private final Setting.Choice quality = choice("wet_quality", pl.hammershop.client.core.Wet.MEDIUM, "q_low", "q_medium", "q_high");

        public WetWorld() {
            super("wetworld", "rain", Category.WORLD, false);
        }

        /** „Mokrość”, „Kałuże”, „Kręgi na wodzie”: 0 … 1 each. */
        public float wetness() {
            return wetness.value();
        }

        public float puddles() {
            return puddles.value();
        }

        public float ripples() {
            return ripples.value();
        }

        /** {@link pl.hammershop.client.core.Wet#LOW} … {@link pl.hammershop.client.core.Wet#HIGH}. */
        public int quality() {
            return quality.get();
        }

        /** The launcher's „Słaby komputer” / „Maks. FPS”: the low quality, once per preset picked (like Niebo). */
        public boolean launcherGraphics(String preset) {
            if (preset == null || preset.isEmpty() || preset.equals(data().values.get(SkyModule.LAUNCHER_GRAPHICS))) return false;
            data().values.put(SkyModule.LAUNCHER_GRAPHICS, preset);
            pl.hammershop.client.Hammer.config().markDirty();
            if (!preset.equals("low") && !preset.equals("fps")) return false;
            quality.set(pl.hammershop.client.core.Wet.LOW);
            return true;
        }
    }
}
