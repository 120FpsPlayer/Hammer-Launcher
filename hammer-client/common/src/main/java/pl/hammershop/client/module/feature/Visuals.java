package pl.hammershop.client.module.feature;

import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

import java.util.concurrent.ThreadLocalRandom;

/** How the world looks around you: the outline of the block you aim at, the hit colour, your hands, particles. */
public final class Visuals {
    private Visuals() {
    }

    /** The outline of the block you look at: colour, thickness (where the game version allows it), rainbow with Hammer+. */
    public static final class BlockOutline extends Module {
        private final Setting.Color color = color("color", 0x66000000, true);
        private final Setting.Slider width;

        /** `width`: this game version lets the outline be drawn thicker (1.21.11 and newer). */
        public BlockOutline(boolean width) {
            super("outline", "outline", Category.VISUAL, false);
            color.chromaPremium = true;
            this.width = width ? slider("outline_width", 1f, 0.5f, 4f, 0.25f, "x") : null;
        }

        /** The outline colour (ARGB), the rainbow too. */
        public int color() {
            return color.argb();
        }

        public float width(float vanilla) {
            return width == null ? vanilla : vanilla * width.value();
        }
    }

    /** The colour an entity flashes when it is hit (red in the game). */
    public static final class HitColor extends Module {
        private final Setting.Color color = color("color", 0xFFFF0000, false);
        /** How much of the colour shows on the hit entity: 0.3 is the game's own red, 1 = all colour. */
        private final Setting.Slider strength = slider("strength", 0.3f, 0.1f, 1f, 0.05f, "%");

        public HitColor() {
            super("hitcolor", "drop", Category.VISUAL, false);
        }

        /**
         * The hit tint as the game's overlay texture stores it (ARGB). Its alpha is how much of the entity's own colour
         * stays (the shader mixes overlay.rgb → colour.rgb by overlay.a): the game's red is 0xB2 = 70 % pig, 30 % red.
         */
        public int tint() {
            int a = (int) ((1f - strength.value()) * 255f); // cut like the game does: 0.3 → 0xB2
            return (a << 24) | (color.get() & 0xFFFFFF);
        }
    }

    /** Your hands in first person: smaller or bigger, higher or lower, and the other hand (shield, totem) out of the way. */
    public static final class Hands extends Module {
        private final Setting.Slider size = slider("hand_size", 1f, 0.4f, 1.5f, 0.05f, "x");
        private final Setting.Slider height = slider("hand_height", 0f, -0.3f, 0.3f, 0.02f, "");
        private final Setting.Slider side = slider("hand_side", 0f, -0.3f, 0.3f, 0.02f, "");
        private final Setting.Slider offhandDown = slider("offhand_down", 0.15f, 0f, 0.5f, 0.05f, "");

        public Hands() {
            super("hands", "hand", Category.VISUAL, false);
        }

        /** {scale, move sideways (outwards), move up} for the main hand or the other one, in the game's hand units. */
        public float[] transform(boolean mainHand) {
            float up = height.value() - (mainHand ? 0f : offhandDown.value());
            return new float[] {size.value(), side.value(), up};
        }
    }

    /** Fewer particles for more FPS and a clearer view: an overall amount and some kinds switched off. */
    public static final class Particles extends Module {
        public static final String EXPLOSION = "explosion";
        public static final String HIT = "hit";
        public static final String BLOCK = "block";
        public static final String WEATHER = "weather";
        public static final String OTHER = "other";

        private final Setting.Slider amount = slider("particle_amount", 1f, 0f, 1f, 0.05f, "%");
        private final Setting.Bool explosions = bool("particle_explosions", true);
        private final Setting.Bool hits = bool("particle_hits", true);
        private final Setting.Bool blocks = bool("particle_blocks", true);
        private final Setting.Bool rain = bool("particle_weather", true);

        public Particles() {
            super("particles", "particles", Category.VISUAL, false);
        }

        /** Whether one particle of this kind is shown (the amount is a chance, so it thins out evenly). */
        public boolean keep(String kind) {
            boolean shown = switch (kind) {
                case EXPLOSION -> explosions.on();
                case HIT -> hits.on();
                case BLOCK -> blocks.on();
                case WEATHER -> rain.on();
                default -> true;
            };
            if (!shown) return false;
            float a = amount.value();
            return a >= 0.999f || ThreadLocalRandom.current().nextFloat() < a;
        }
    }

    /** Fewer frames while the game is in the background (another window on top): less heat, noise and power. */
    public static final class BackgroundFps extends Module {
        private final Setting.Slider fps = slider("background_fps", 30f, 5f, 120f, 5f, "");

        public BackgroundFps() {
            super("backgroundfps", "battery", Category.GAMEPLAY, true);
        }

        /** The frame limit for this frame: the game's own, or lower while the window is not the active one. */
        public int limit(int vanilla, boolean focused) {
            if (focused) return vanilla;
            return Math.min(vanilla, Math.round(fps.value()));
        }
    }
}
