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

    /**
     * Entity hitboxes – the game's F3+B made nicer: a colour for each kind (players, monsters, animals, items, the
     * rest), only the kinds you want, the entity you aim at lit up, a full box or only its corners, the look line and the
     * eye height when you want them. Drawn like the game's own: hidden behind walls, never for invisible entities and
     * not at all where the server asks for reduced debug info.
     */
    public static final class Hitboxes extends Module {
        /** What an entity is, for its colour. */
        public enum Kind { PLAYER, MONSTER, ANIMAL, ITEM, OTHER }

        /** Corner pieces are this part of their edge (a quarter from each end). */
        static final float CORNER = 0.25f;

        private final Setting.Choice style = choice("hitbox_style", 0, "hitbox_box", "hitbox_corners");
        private final Setting.Bool players = bool("hitbox_players", true);
        private final Setting.Color playerColor = color("hitbox_player_color", 0xFF4FD8FF, true);
        private final Setting.Bool monsters = bool("hitbox_monsters", true);
        private final Setting.Color monsterColor = color("hitbox_monster_color", 0xFFFF5A5A, true);
        private final Setting.Bool animals = bool("hitbox_animals", true);
        private final Setting.Color animalColor = color("hitbox_animal_color", 0xFF62E27A, true);
        private final Setting.Bool items = bool("hitbox_items", false);
        private final Setting.Color itemColor = color("hitbox_item_color", 0xFFFFD34D, true);
        private final Setting.Bool other = bool("hitbox_other", false);
        private final Setting.Color otherColor = color("hitbox_other_color", 0xFFC8C8D0, true);
        private final Setting.Bool target = bool("hitbox_target", true);
        private final Setting.Color targetColor = color("hitbox_target_color", 0xFFFFFFFF, true);
        private final Setting.Bool look = bool("hitbox_look", false);
        private final Setting.Bool eyes = bool("hitbox_eyes", false);
        private final Setting.Bool self = bool("hitbox_self", false);
        private final Setting.Slider range = slider("hitbox_range", 32, 8, 64, 4, "");
        private final Setting.Slider width;

        /** `width`: this game version lets lines be drawn thicker (1.21.11 and newer). */
        public Hitboxes(boolean width) {
            super("hitboxes", "target", Category.VISUAL, false);
            for (Setting<?> s : settings) if (s instanceof Setting.Color c) c.chromaPremium = true;
            this.width = width ? slider("hitbox_width", 1.5f, 0.5f, 3f, 0.25f, "x") : null; // a bit bolder than F3+B
        }

        /** The colour of this entity's box (ARGB, rainbow too), or 0 = not drawn. The aimed-at one wins over its kind. */
        public int color(Kind kind, boolean aimed) {
            if (aimed && target.on()) return targetColor.argb();
            return switch (kind) {
                case PLAYER -> players.on() ? playerColor.argb() : 0;
                case MONSTER -> monsters.on() ? monsterColor.argb() : 0;
                case ANIMAL -> animals.on() ? animalColor.argb() : 0;
                case ITEM -> items.on() ? itemColor.argb() : 0;
                case OTHER -> other.on() ? otherColor.argb() : 0;
            };
        }

        public boolean corners() {
            return style.get() == 1;
        }

        public boolean look() {
            return look.on();
        }

        public boolean eyes() {
            return eyes.on();
        }

        /** Your own box too, when the camera is behind or in front of you (F5). */
        public boolean self() {
            return self.on();
        }

        /** Blocks from the camera. */
        public float range() {
            return range.value();
        }

        public float width(float vanilla) {
            return width == null ? vanilla : vanilla * width.value();
        }

        /**
         * The lines of a box, as {x0, y0, z0, x1, y1, z1} one after another in `out` (room for 24 lines): its 12 edges,
         * or with `corners` the 24 short pieces at its 8 corners. Returns how many lines were written.
         */
        public static int lines(float x0, float y0, float z0, float x1, float y1, float z1, boolean corners, float[] out) {
            int n = 0;
            float[] xs = {x0, x1};
            float[] ys = {y0, y1};
            float[] zs = {z0, z1};
            if (!corners) {
                for (float y : ys) for (float z : zs) n = put(out, n, x0, y, z, x1, y, z);
                for (float x : xs) for (float z : zs) n = put(out, n, x, y0, z, x, y1, z);
                for (float x : xs) for (float y : ys) n = put(out, n, x, y, z0, x, y, z1);
                return n;
            }
            float dx = (x1 - x0) * CORNER;
            float dy = (y1 - y0) * CORNER;
            float dz = (z1 - z0) * CORNER;
            for (int i = 0; i < 2; i++) {
                for (int j = 0; j < 2; j++) {
                    for (int k = 0; k < 2; k++) {
                        float x = xs[i];
                        float y = ys[j];
                        float z = zs[k];
                        float sx = i == 0 ? dx : -dx;
                        float sy = j == 0 ? dy : -dy;
                        float sz = k == 0 ? dz : -dz;
                        n = put(out, n, x, y, z, x + sx, y, z);
                        n = put(out, n, x, y, z, x, y + sy, z);
                        n = put(out, n, x, y, z, x, y, z + sz);
                    }
                }
            }
            return n;
        }

        private static int put(float[] out, int n, float ax, float ay, float az, float bx, float by, float bz) {
            int i = n * 6;
            out[i] = ax;
            out[i + 1] = ay;
            out[i + 2] = az;
            out[i + 3] = bx;
            out[i + 4] = by;
            out[i + 5] = bz;
            return n + 1;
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
