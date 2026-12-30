package pl.hammershop.client.module.feature;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

import java.util.concurrent.ThreadLocalRandom;

/** How the world looks around you: the outline of the block you aim at, the hit colour, your hands, particles. */
public final class Visuals {
    private Visuals() {
    }

    /** The outline of the block you look at: colour, thickness (where the game version allows it), rainbow with Hammer+. */
    public static final class BlockOutline extends Module {
        private final Setting.Color color = color("color", 0xE6FFB35C, true); // (the game's own is 0x66000000: switched on, the module has to show)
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
        private final Setting.Color color = color("color", 0xFFFF7A1E, false);
        /** How much of the colour shows on the hit entity: 0.3 is the game's own red, 1 = all colour. */
        private final Setting.Slider strength = slider("strength", 0.45f, 0.1f, 1f, 0.05f, "%");

        public HitColor() {
            super("hitcolor", "drop", Category.COMBAT, false);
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
            super("hitboxes", "target", Category.COMBAT, false);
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

    /**
     * Chunk borders – the game's F3+G made nicer: posts at the corners of your chunk, a grid on its walls every two
     * blocks, the chunks around yours, and section lines every 16 blocks up when you want them. Your own colours.
     */
    public static final class ChunkBorders extends Module {
        /** Grid lines every this many blocks (like the game). */
        static final int STEP = 2;

        private final Setting.Color color = color("chunk_color", 0xFFFFC23D, true);
        private final Setting.Bool grid = bool("chunk_grid", true);
        private final Setting.Color gridColor = color("chunk_grid_color", 0x8CFFE3A0, true);
        private final Setting.Bool neighbours = bool("chunk_neighbours", true);
        private final Setting.Color neighbourColor = color("chunk_neighbour_color", 0xFFFF5A5A, true);
        private final Setting.Bool sections = bool("chunk_sections", false);
        private final Setting.Choice height = choice("chunk_height", 0, "chunk_near", "chunk_world");
        private final Setting.Slider width;

        /** `width`: this game version lets lines be drawn thicker (1.21.11 and newer). */
        public ChunkBorders(boolean width) {
            super("chunkborders", "grid", Category.VISUAL, false);
            for (Setting<?> s : settings) if (s instanceof Setting.Color c) c.chromaPremium = true;
            this.width = width ? slider("chunk_width", 1f, 0.5f, 3f, 0.25f, "x") : null;
        }

        public float width(float vanilla) {
            return width == null ? vanilla : vanilla * width.value();
        }

        /**
         * The lines around the chunk the player (px, py, pz) stands in, relative to the camera (cx, cy, cz), into `out`
         * ({x0, y0, z0, x1, y1, z1} each) and their colours into `colors`; minY / maxY are the world's height limits.
         * Returns how many lines were written (never more than `colors` has room for).
         */
        public int lines(double camX, double camY, double camZ, double px, double py, double pz, int minY, int maxY, float[] out, int[] colors) {
            int cx = (int) Math.floor(px) >> 4;
            int cz = (int) Math.floor(pz) >> 4;
            double y0;
            double y1;
            if (height.get() == 1) {
                y0 = minY;
                y1 = maxY;
            } else {
                y0 = Math.max(minY, Math.floor(py) - 24);
                y1 = Math.min(maxY, Math.floor(py) + 24);
            }
            if (y1 <= y0) return 0;
            Lines l = new Lines(out, colors, camX, camY, camZ);
            int own = color.argb();
            double x0 = cx * 16.0;
            double z0 = cz * 16.0;
            if (neighbours.on()) {
                int c = neighbourColor.argb(0.3f);
                for (int i = -1; i <= 2; i++) {
                    for (int j = -1; j <= 2; j++) {
                        if ((i == 0 || i == 1) && (j == 0 || j == 1)) continue; // your own corners come below
                        l.add(x0 + i * 16, y0, z0 + j * 16, x0 + i * 16, y1, z0 + j * 16, c);
                    }
                }
            }
            if (grid.on()) {
                int c = gridColor.argb(0.15f);
                for (int k = STEP; k < 16; k += STEP) {
                    l.add(x0 + k, y0, z0, x0 + k, y1, z0, c);
                    l.add(x0 + k, y0, z0 + 16, x0 + k, y1, z0 + 16, c);
                    l.add(x0, y0, z0 + k, x0, y1, z0 + k, c);
                    l.add(x0 + 16, y0, z0 + k, x0 + 16, y1, z0 + k, c);
                }
                for (double y = Math.ceil(y0 / STEP) * STEP; y <= y1; y += STEP) {
                    if (sections.on() && Math.floorMod((long) y, 16) == 0) continue; // drawn brighter below
                    l.ring(x0, y, z0, c);
                }
            }
            if (sections.on()) {
                for (double y = Math.ceil(y0 / 16) * 16; y <= y1; y += 16) l.ring(x0, y, z0, own);
            }
            l.add(x0, y0, z0, x0, y1, z0, own);
            l.add(x0 + 16, y0, z0, x0 + 16, y1, z0, own);
            l.add(x0, y0, z0 + 16, x0, y1, z0 + 16, own);
            l.add(x0 + 16, y0, z0 + 16, x0 + 16, y1, z0 + 16, own);
            return l.n;
        }

        /** How many lines {@link #lines} can write at most, for a world this high. */
        public static int maxLines(int minY, int maxY) {
            int levels = (maxY - minY) / STEP + 2;
            return 12 + 28 + levels * 4 + ((maxY - minY) / 16 + 2) * 4 + 4;
        }

        /** Writes lines relative to the camera, stopping when there is no room left. */
        private static final class Lines {
            final float[] out;
            final int[] colors;
            final double cx;
            final double cy;
            final double cz;
            int n;

            Lines(float[] out, int[] colors, double cx, double cy, double cz) {
                this.out = out;
                this.colors = colors;
                this.cx = cx;
                this.cy = cy;
                this.cz = cz;
            }

            void add(double ax, double ay, double az, double bx, double by, double bz, int color) {
                if (n >= colors.length || (n + 1) * 6 > out.length) return;
                int i = n * 6;
                out[i] = (float) (ax - cx);
                out[i + 1] = (float) (ay - cy);
                out[i + 2] = (float) (az - cz);
                out[i + 3] = (float) (bx - cx);
                out[i + 4] = (float) (by - cy);
                out[i + 5] = (float) (bz - cz);
                colors[n++] = color;
            }

            /** The four walls of the chunk at height y. */
            void ring(double x0, double y, double z0, int color) {
                add(x0, y, z0, x0 + 16, y, z0, color);
                add(x0 + 16, y, z0, x0 + 16, y, z0 + 16, color);
                add(x0 + 16, y, z0 + 16, x0, y, z0 + 16, color);
                add(x0, y, z0 + 16, x0, y, z0, color);
            }
        }
    }

    /**
     * 1.7 animations, each one switchable: the hand does not dip after a hit (no attack cooldown animation), a new item
     * is in the hand at once, and sneaking moves the camera down at once instead of gliding.
     */
    public static final class OldAnimations extends Module {
        private final Setting.Bool noDip = bool("anim_no_dip", true);
        private final Setting.Bool instantSwitch = bool("anim_instant_switch", false);
        private final Setting.Bool sneak = bool("anim_sneak", true);

        public OldAnimations() {
            super("oldanimations", "rotation", Category.COMBAT, false);
        }

        /** Bits: 1 = no dip, 2 = instant switch, 4 = 1.7 sneaking. */
        public int mode() {
            return (noDip.on() ? 1 : 0) | (instantSwitch.on() ? 2 : 0) | (sneak.on() ? 4 : 0);
        }
    }

    /** Hammer+: the enchantment glint in your own colour (or a rainbow) – on items, in the hand and on armour. */
    public static final class GlintColor extends Module {
        private final Setting.Color color = plus(color("glint_color", 0xFF38D8FF, true));

        public GlintColor() {
            super("glintcolor", "wand", Category.VISUAL, false);
        }

        /** The colour (RGB) to paint the glint with now; 0 = the game's own (or no Hammer+). */
        public int tint() {
            if (!Hammer.plus()) return 0;
            int rgb = color.argb(0) & 0xFFFFFF;
            return rgb == 0 ? 0x010101 : rgb; // black would read as "off"
        }
    }

    /** Motion blur: every frame is mixed with the ones before it, so fast turns leave a soft trail. */
    public static final class MotionBlur extends Module {
        private final Setting.Slider strength = slider("blur_strength", 0.5f, 0.2f, 0.8f, 0.15f, "%");

        public MotionBlur() {
            super("motionblur", "wind", Category.VISUAL, false);
        }

        /** The strength step 0–4 (the game's post effects motion_blur_1 … motion_blur_5). */
        public int level() {
            return Math.max(0, Math.min(4, Math.round((strength.value() - 0.2f) / 0.15f)));
        }
    }

    /** „Nasycenie kolorów”: the picture of the world in stronger or paler colours, 0 % (grey) to 200 % – the HUD and the menus stay as they are. */
    public static final class Saturation extends Module {
        private final Setting.Slider amount = slider("sat_amount", 140f, 0f, 200f, 10f, "%");

        public Saturation() {
            super("colorsaturation", "contrast", Category.VISUAL, false);
        }

        /** The percent there is an effect for (tens). */
        public int percent() {
            return pl.hammershop.client.core.ColorGrade.percent(amount.value());
        }
    }

    /** Item physics: dropped items keep still on the ground (no bobbing, no turning) and flat ones lie down. */
    public static final class ItemPhysics extends Module {
        private final Setting.Bool still = bool("physics_still", true);
        private final Setting.Bool flat = bool("physics_flat", true);

        public ItemPhysics() {
            super("itemphysics", "items", Category.VISUAL, false);
        }

        /** Bits: 1 = still, 2 = flat items lie down. */
        public int mode() {
            return (still.on() ? 1 : 0) | (flat.on() ? 2 : 0);
        }
    }

    /** Your hands in first person: smaller or bigger, higher or lower, and the other hand (shield, totem) out of the way. */
    public static final class Hands extends Module {
        private final Setting.Slider size = slider("hand_size", 0.85f, 0.4f, 1.5f, 0.05f, "x");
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

        private final Setting.Slider amount = slider("particle_amount", 0.6f, 0f, 1f, 0.05f, "%");
        private final Setting.Bool explosions = bool("particle_explosions", true);
        private final Setting.Bool hits = bool("particle_hits", true);
        private final Setting.Bool blocks = bool("particle_blocks", true);
        private final Setting.Bool rain = bool("particle_weather", true);

        public Particles() {
            super("particles", "particles", Category.PERFORMANCE, false);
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
            super("backgroundfps", "battery", Category.PERFORMANCE, true);
        }

        /** The frame limit for this frame: the game's own, or lower while the window is not the active one. */
        public int limit(int vanilla, boolean focused) {
            if (focused) return vanilla;
            return Math.min(vanilla, Math.round(fps.value()));
        }
    }
}
