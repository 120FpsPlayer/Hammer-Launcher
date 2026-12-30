package pl.hammershop.client.preview;

import org.junit.jupiter.api.Test;
import pl.hammershop.client.core.Cosmetics;
import pl.hammershop.client.core.EmoteEffects;
import pl.hammershop.client.core.Emotes;
import pl.hammershop.client.core.Pets;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.File;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The cosmetics and the emotes on a player, without the game: a little figure built like the game's player model
 * (six boxes on the same joints) wears every hat, halo and pair of wings and plays every emote, drawn with a small
 * software renderer ({@link Soft3D}) from the same quads, poses and matrices the game uses. The pictures go to
 * build/preview/8*.png: sheets of the items, and filmstrips – several moments side by side – of the wings' beat, the
 * things that swing and every emote, so motion can be judged from pictures.
 */
class CosmeticsPreviewTest {
    private static final String[] HATS = {"crown", "tophat", "santa", "wizard", "viking", "headphones", "catears", "devilhorns", "partyhat", "cap", "flowercrown",
        "strawhat", "astronaut", "bunnyears", "pirate", "chef", "cowboy", "beanie", "propeller", "mushroom",
            "knighthelm", "kabuto", "beret", "unicornhorn", "dinohood", "froghat", "cakehat", "antlers", "ushanka", "hardhat", "tvhead", "sombrero"};
    private static final String[] HALOS = {"halo", "halofrost", "halofire", "halorainbow", "halovoid", "haloneon", "halonature", "halostar",
            "halocandy", "haloroyal", "halocyber", "haloheart"};
    private static final String[] WINGS = {"angel", "dragon", "butterfly", "phoenix", "icewings", "batwings", "fairy", "mech", "galaxy",
            "dragonfly", "leafwings", "crystalwings", "bonewings", "pixelwings", "cloudwings", "blackwings"};
    private static final String[] PETS = {"fox", "babydragon", "ghost", "bee", "minihammer", "cat", "dog", "panda", "penguin", "owl", "axolotl", "slime", "robot", "turtle", "bat",
            "bunny", "duck", "hedgehog", "parrot", "unicorn", "ufo", "snowman", "frog", "capybara", "jellyfish"};
    private static final String[] SHIRTS = {"hoodie", "suit", "leather", "tracksuit", "kimono", "spacesuit", "xmassweater", "tshirt", "jersey", "neonvest", "flannel", "puffer"};
    private static final String[] PANTS = {"jeans", "joggers", "camo", "shorts", "suitpants", "trackpants", "rippedjeans", "spacepants", "hakama", "neonpants"};
    private static final String[] SHOES = {"sneakers", "boots", "goldshoes", "neonkicks", "bunnyslippers", "wingedshoes"};
    private static final String[] FACES = {"glasses", "sunglasses", "ninjamask", "bandana", "eyepatch", "cybervisor"};
    private static final String[] BACKS = {"backpack", "katana", "jetpack", "backguitar", "quiver", "backshield"};
    private static final String[] AURAS = {"magiccircle", "stars", "planets", "bubble", "lanterns", "firering"};
    // the things added after the first wardrobe (tools/gen_wardrobe2.py) – on sheets of their own
    private static final String[] SHIRTS2 = {"knightarmor", "samuraiarmor", "piratecoat", "varsity", "basketball", "cybersuit", "labcoat", "hawaiian", "wizardrobe", "racing", "skeletonhoodie", "candysweater"};
    private static final String[] PANTS2 = {"knightlegs", "samurailegs", "piratepants", "basketshorts", "cyberpants", "racingpants", "plaidpants", "wizardpants"};
    private static final String[] SHOES2 = {"knightboots", "samuraisandals", "pirateboots", "basketshoes", "cyberboots", "cowboyboots", "flipflops", "rocketboots"};
    private static final String[] FACES2 = {"respirator", "monocle", "skigoggles", "glasses3d", "heartglasses", "onimask", "beard", "vrheadset"};
    private static final String[] BACKS2 = {"turtleshell", "balloons", "skateboard", "teddy", "banner", "anchor", "boombox", "battleaxe"};
    private static final String[] AURAS2 = {"energyrings", "stormcloud", "heartaura", "blizzard", "butterflies", "musicaura"};
    private static final Map<String, BufferedImage> TEXTURES = new HashMap<>();

    // ───────────── the figure ─────────────

    /** The player model's boxes (origin and size in model pixels around the joint) and where they are in the skin. */
    private static final float[][] BOX = {
        {-4, -8, -4, 8, 8, 8, 0, 0},
        {-4, 0, -2, 8, 12, 4, 16, 16},
        {-3, -2, -2, 4, 12, 4, 40, 16},
        {-1, -2, -2, 4, 12, 4, 32, 48},
        {-2, 0, -2, 4, 12, 4, 0, 16},
        {-2, 0, -2, 4, 12, 4, 16, 48}};
    private static final float[][] FIGURE = new float[6][];
    /** The same figure with the slim arms (three pixels wide, half a pixel lower – the game's „Alex” model). */
    private static final float[][] BOX_SLIM = {BOX[0], BOX[1], {-2, -2, -2, 3, 12, 4, 40, 16}, {-1, -2, -2, 3, 12, 4, 32, 48}, BOX[4], BOX[5]};
    private static final float[][] FIGURE_SLIM = new float[6][];
    private static final BufferedImage SKIN = skin();
    /** Which figure is drawn now: sleeves made for the other arms are left out, as the game does. */
    private static boolean slim;

    static {
        try {
            Method box = Cosmetics.class.getDeclaredMethod("box", List.class, float[].class, float[].class, float[].class, float.class, boolean.class, float.class, float.class, float.class);
            box.setAccessible(true);
            for (int i = 0; i < 12; i++) {
                List<float[]> quads = new ArrayList<>();
                float[] b = (i < 6 ? BOX : BOX_SLIM)[i % 6];
                box.invoke(null, quads, new float[] {b[0], b[1], b[2]}, new float[] {b[3], b[4], b[5]}, new float[] {b[6], b[7]}, 0f, false, 1f, 64f, 64f);
                float[] data = new float[quads.size() * 32];
                int at = 0;
                for (float[] q : quads) {
                    for (int v = 0; v < 4; v++) {
                        System.arraycopy(q, v * 5, data, at, 5);
                        System.arraycopy(q, 20, data, at + 5, 3);
                        at += 8;
                    }
                }
                (i < 6 ? FIGURE : FIGURE_SLIM)[i % 6] = data;
            }
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException(e);
        }
    }

    /** A skin painted here: light skin, dark hair, the orange Hammer hoodie with a golden badge, brown trousers. */
    private static BufferedImage skin() {
        BufferedImage img = new BufferedImage(64, 64, BufferedImage.TYPE_INT_ARGB);
        int skin = 0xFFE9C4A0;
        int skinDark = 0xFFD2A882;
        int hair = 0xFF4A2F1E;
        int hairLight = 0xFF5E3D28;
        int hoodie = 0xFFE8892F;
        int hoodieDark = 0xFFC96F1E;
        int hoodieLight = 0xFFF5A54A;
        int pants = 0xFF4E3B52;
        int pantsDark = 0xFF3B2C40;
        int shoe = 0xFF2A2226;
        paint(img, BOX[0], (face, x, y, w, h) -> {
            if (face == 0) return (x + y) % 3 == 0 ? hairLight : hair;
            if (face == 1) return skinDark;
            if (face == 3) {
                if (y < 2 || (y == 2 && (x < 1 || x > 6))) return x % 3 == 1 ? hairLight : hair;
                if (y == 4 && (x == 1 || x == 5)) return 0xFFFFFFFF;
                if (y == 4 && (x == 2 || x == 6)) return 0xFF3A2A5A;
                if (y == 6 && x >= 3 && x <= 4) return 0xFFB06A5A;
                return y == 7 ? skinDark : skin;
            }
            if (face == 5) return y < 6 ? (x % 3 == 1 ? hairLight : hair) : skinDark;
            return y < 3 ? hair : y == 7 ? skinDark : skin;
        });
        paint(img, BOX[1], (face, x, y, w, h) -> {
            if (face == 0) return hoodieLight;
            if (face == 1) return pantsDark;
            if (face == 3 && y >= 3 && y <= 5 && x >= 3 && x <= 4) return 0xFFFFD24A;
            if (y >= 10) return hoodieDark;
            return face == 3 || face == 5 ? (y == 0 ? hoodieLight : hoodie) : hoodieDark;
        });
        for (int arm = 2; arm <= 3; arm++) {
            paint(img, BOX[arm], (face, x, y, w, h) -> {
                if (face == 0) return hoodieLight;
                if (face == 1) return skinDark;
                if (y >= 9) return y == 11 ? skinDark : skin;
                return y == 8 ? hoodieDark : face == 3 || face == 5 ? hoodie : hoodieDark;
            });
        }
        for (int leg = 4; leg <= 5; leg++) {
            paint(img, BOX[leg], (face, x, y, w, h) -> {
                if (face == 1 || y >= 10) return shoe;
                return face == 3 || face == 5 ? pants : pantsDark;
            });
        }
        return img;
    }

    private interface Painter {
        int at(int face, int x, int y, int w, int h);
    }

    /** Paints the six faces of a box where the game's layout has them: 0 top, 1 bottom, 2 right, 3 front, 4 left, 5 back. */
    private static void paint(BufferedImage img, float[] box, Painter p) {
        int w = (int) box[3];
        int h = (int) box[4];
        int d = (int) box[5];
        int u = (int) box[6];
        int v = (int) box[7];
        int[][] rects = {{u + d, v, w, d}, {u + d + w, v, w, d}, {u, v + d, d, h}, {u + d, v + d, w, h}, {u + d + w, v + d, d, h}, {u + d + w + d, v + d, w, h}};
        for (int f = 0; f < 6; f++) {
            for (int y = 0; y < rects[f][3]; y++) {
                for (int x = 0; x < rects[f][2]; x++) img.setRGB(rects[f][0] + x, rects[f][1] + y, p.at(f, x, y, rects[f][2], rects[f][3]));
            }
        }
    }

    private static BufferedImage texture(Cosmetics.Item item) {
        return TEXTURES.computeIfAbsent(item.file, id -> {
            try {
                return ImageIO.read(CosmeticsPreviewTest.class.getResource("/assets/hammerclient/" + item.texture()));
            } catch (java.io.IOException e) {
                throw new java.io.UncheckedIOException(e);
            }
        });
    }

    // ───────────── what the game does with the model (the parts of the code under test) ─────────────

    /** How a player moves at the moment that is drawn – what the wings and the hanging things follow. */
    private record Moving(float ticks, float flight, float sneak, float speed, float turn) {
        static Moving still(float ticks) {
            return new Moving(ticks, 0, 0, 0, 0);
        }
    }

    /** The joints of the figure for an emote's pose (null = standing): per part x, y, z, then the x, y, z rotations. */
    private static float[][] rig(float[] pose) {
        float[] flat = new float[pl.hammershop.client.core.EmoteRig.SIZE];
        pl.hammershop.client.core.EmoteRig.stand(flat);
        if (pose != null) pl.hammershop.client.core.EmoteRig.apply(pose, flat);
        float[][] r = new float[6][6];
        for (int i = 0; i < 6; i++) System.arraycopy(flat, i * 6, r[i], 0, 6);
        return r;
    }

    /** A player's motion as the cosmetics feel it at a still moment: the beat where it would be after `ticks` of the same. */
    private static Cosmetics.Motion motion(Moving m) {
        Cosmetics.Motion motion = new Cosmetics.Motion();
        motion.ticks = m.ticks;
        motion.flight = m.flight;
        motion.sneak = m.sneak;
        motion.speed = m.speed;
        motion.beat = m.ticks * 2 * Math.PI / (58 - 47 * Math.max(m.flight, 0.45f * m.speed));
        motion.swingZ = m.turn * 0.45f;
        motion.swingX = m.speed * 0.3f * (float) Math.sin(m.ticks * 0.66);
        return motion;
    }

    /**
     * The matrix of a worn part on its bone (model pixels), or null when it is not drawn at this moment; alpha[0]: how
     * solid it is.
     */
    private static double[] worn(Cosmetics.Item item, int index, Moving m, float lift, float[] alpha) {
        float[] matrix = new float[16];
        float[] scratch = new float[Cosmetics.MOVE];
        if (!Cosmetics.wornMatrix(item, index, motion(m), lift, matrix, scratch)) return null;
        alpha[0] = scratch[7];
        double[] r = Soft3D.columns(matrix);
        r[3] *= 16;
        r[7] *= 16;
        r[11] *= 16;
        return r;
    }

    /** The matrix of a pet's part in the pet's frame (model pixels), or null when it is not drawn at this moment. */
    private static double[] petPart(Cosmetics.Item item, int index, Pets.View v) {
        float[] m = new float[16];
        if (!Cosmetics.petMatrix(item, index, v, m, new float[Cosmetics.MOVE])) return null;
        double[] r = Soft3D.columns(m);
        r[3] *= 16;
        r[7] *= 16;
        r[11] *= 16;
        return r;
    }

    // ───────────── drawing ─────────────

    private static double[] bone(float[] r) {
        return Soft3D.mul(Soft3D.move(r[0], r[1], r[2]), Soft3D.zyx(r[5], r[4], r[3]));
    }

    private static void figure(Soft3D g, float[][] rig) {
        for (int i = 0; i < 6; i++) g.quads((slim ? FIGURE_SLIM : FIGURE)[i], bone(rig[i]), 1, SKIN, false, 1);
    }

    private static int boneOf(Cosmetics.Bone bone) {
        return switch (bone) {
            case HEAD -> 0;
            case RIGHT_ARM -> 2;
            case LEFT_ARM -> 3;
            case RIGHT_LEG -> 4;
            case LEFT_LEG -> 5;
            case ROOT -> -1;
            default -> 1;
        };
    }

    /** The joints of a sneaking player, as the game's model sets them. */
    private static float[][] sneaking() {
        float[][] r = rig(null);
        r[0][1] = 4.2f;
        r[1][1] = 3.2f;
        r[1][3] = 0.5f;
        for (int arm = 2; arm <= 3; arm++) {
            r[arm][1] = 5.2f;
            r[arm][3] += 0.4f;
        }
        for (int leg = 4; leg <= 5; leg++) {
            r[leg][1] = 12.2f;
            r[leg][2] = 4;
        }
        return r;
    }

    /** The joints for the slim model: the arms hang half a pixel lower. */
    private static float[][] slimRig(float[][] r) {
        r[2][1] += 0.5f;
        r[3][1] += 0.5f;
        return r;
    }

    /** An item by its id – a season's by "slot/id", because its id stands in several slots. */
    private static Cosmetics.Item item(String id) {
        int cut = id == null ? -1 : id.indexOf('/');
        return cut < 0 ? Cosmetics.item(id) : Cosmetics.item(id.substring(0, cut), id.substring(cut + 1));
    }

    /** One cosmetic on the figure's bones; glow: only the glowing items (they go last), else only the solid ones. */
    private static void wear(Soft3D g, float[][] rig, String id, Moving m, float lift, boolean glow) {
        Cosmetics.Item item = item(id);
        if (item == null) return;
        float[] alpha = new float[1];
        for (int i = 0; i < item.parts.size(); i++) {
            Cosmetics.Part p = item.parts.get(i);
            // (what is see-through goes with the lights: over what is there)
            if ((p.glow || p.clear) != glow || !p.fits(slim)) continue;
            double[] part = worn(item, i, m, lift, alpha);
            if (part == null) continue;
            int on = boneOf(p.bone);
            g.quads(p.quads, on < 0 ? part : Soft3D.mul(bone(rig[on]), part), 16, texture(item), glow, Math.min(1, alpha[0]));
        }
    }

    /** The figure with what it wears (ids, null entries skipped), the solid things first and the glowing ones over them. */
    private static void dressed(Soft3D g, float[][] rig, Moving m, String wings, String hat, String halo, String prop) {
        figure(g, rig);
        Cosmetics.Item hatItem = Cosmetics.item(hat);
        Cosmetics.Item haloItem = Cosmetics.item(halo);
        float lift = haloItem == null ? 0 : Cosmetics.haloLift(haloItem, hatItem);
        for (boolean glow : new boolean[] {false, true}) {
            if (wings != null) wear(g, rig, wings, m, 0, glow);
            if (hat != null) wear(g, rig, hat, m, 0, glow);
            if (halo != null) wear(g, rig, halo, m, lift, glow);
            if (prop != null) wear(g, rig, prop, m, 0, glow);
        }
    }

    private static void pet(Soft3D g, String id, Pets.View v, double x, double y, double z) {
        Cosmetics.Item item = item(id);
        // the solid parts first, then what glows or is see-through (a robot's lamps, a slime's jelly)
        for (boolean glow : new boolean[] {false, true}) {
            for (int i = 0; i < item.parts.size(); i++) {
                Cosmetics.Part p = item.parts.get(i);
                if ((p.clear || (p.glow && !item.glow)) != glow) continue;
                double[] part = petPart(item, i, v);
                if (part == null) continue;
                g.quads(p.quads, Soft3D.mul(Soft3D.move(x, y, z), part), 16, texture(item), item.glow || glow, 1);
            }
        }
    }

    /** The figure in clothes and whatever else of the wardrobe (ids, null entries skipped). */
    private static void clothed(Soft3D g, float[][] rig, Moving m, String... ids) {
        figure(g, rig);
        for (boolean glow : new boolean[] {false, true}) {
            for (String id : ids) if (id != null) wear(g, rig, id, m, 0, glow);
        }
    }

    private static void save(Soft3D g, String name, java.util.function.Consumer<java.awt.Graphics2D> labels) throws Exception {
        File out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
        out.mkdirs();
        ImageIO.write(g.image(labels), "png", new File(out, name + ".png"));
    }

    // ───────────── the sheets ─────────────

    @Test
    void hatsAndHalos() throws Exception {
        int cell = 250;
        int cols = 6;
        List<String[]> shown = new ArrayList<>();
        for (String hat : HATS) shown.add(new String[] {hat, null});
        for (String halo : HALOS) shown.add(new String[] {null, halo});
        shown.add(new String[] {"tophat", "halo"});
        shown.add(new String[] {"crown", "halofire"});
        int rows = (shown.size() + cols - 1) / cols;
        Soft3D g = new Soft3D(cols * cell, rows * cell);
        for (int i = 0; i < shown.size(); i++) {
            String[] s = shown.get(i);
            // head and shoulders, a little from the left and from above
            g.cell(i % cols * cell, i / cols * cell, cell, cell, cell / 2.0, cell * 0.78, 9.2, -0.5, 0.3);
            dressed(g, rig(null), Moving.still(20 + i * 7), null, s[0], s[1], null);
        }
        save(g, "80-cosmetics-hats-halos", t -> {
            for (int i = 0; i < shown.size(); i++) {
                String[] s = shown.get(i);
                t.drawString(s[0] == null ? s[1] : s[1] == null ? s[0] : s[0] + " + " + s[1], i % cols * cell + 10, i / cols * cell + 22);
            }
        });
    }

    @Test
    void hatsFromBehind() throws Exception {
        int cell = 250;
        int cols = 6;
        Soft3D g = new Soft3D(cols * cell, (HATS.length + cols - 1) / cols * cell);
        for (int i = 0; i < HATS.length; i++) {
            g.cell(i % cols * cell, i / cols * cell, cell, cell, cell / 2.0, cell * 0.78, 9.2, Math.PI - 0.6, 0.3);
            dressed(g, rig(null), Moving.still(20 + i * 7), null, HATS[i], null, null);
        }
        save(g, "80b-cosmetics-hats-back", t -> {
            for (int i = 0; i < HATS.length; i++) t.drawString(HATS[i], i % cols * cell + 10, i / cols * cell + 22);
        });
    }

    @Test
    void wings() throws Exception {
        int cw = 330;
        int ch = 300;
        Soft3D g = new Soft3D(WINGS.length * cw, 2 * ch);
        for (int i = 0; i < WINGS.length; i++) {
            // from behind, a little from the right and from above: standing, and in the air with the wings spread
            g.cell(i * cw, 0, cw, ch, cw / 2.0, ch * 0.44, 6.6, Math.PI - 0.45, 0.22);
            g.shadow(24, 9);
            dressed(g, rig(null), Moving.still(14), WINGS[i], null, null, null);
            g.cell(i * cw, ch, cw, ch, cw / 2.0, ch * 0.44, 6.6, Math.PI - 0.45, 0.22);
            dressed(g, rig(null), new Moving(2.25f, 1, 0, 0, 0), WINGS[i], null, null, null);
        }
        save(g, "81-cosmetics-wings", t -> {
            for (int i = 0; i < WINGS.length; i++) {
                t.drawString(WINGS[i], i * cw + 10, 22);
                t.drawString(WINGS[i] + " – w powietrzu", i * cw + 10, ch + 22);
            }
        });
    }

    @Test
    void wingsBeatFilmstrip() throws Exception {
        int cw = 200;
        int ch = 190;
        // six moments of a beat in the air, three of the calm breathing on the ground, one sneaking
        String[] labels = {"lot 1", "lot 2", "lot 3", "lot 4", "lot 5", "lot 6", "stoi 1", "stoi 2", "stoi 3", "skrada się"};
        Soft3D g = new Soft3D(labels.length * cw, WINGS.length * ch);
        for (int row = 0; row < WINGS.length; row++) {
            for (int c = 0; c < labels.length; c++) {
                Moving m = c < 6 ? new Moving(40 + c * 1.5f, 1, 0, 0, 0) : c < 9 ? Moving.still(40 + (c - 6) * 18.7f) : new Moving(40, 0, 1, 0, 0);
                // from above and behind: how far the wings fold and how their tips trail shows best from here
                g.cell(c * cw, row * ch, cw, ch, cw / 2.0, ch * 0.5, 4.4, Math.PI - 0.35, 0.75);
                dressed(g, rig(null), m, WINGS[row], null, null, null);
            }
        }
        save(g, "82-wings-beat", t -> {
            for (int row = 0; row < WINGS.length; row++) {
                for (int c = 0; c < labels.length; c++) t.drawString(c == 0 ? WINGS[row] + " – " + labels[c] : labels[c], c * cw + 8, row * ch + 20);
            }
        });
    }

    @Test
    void halosAndHatsInMotion() throws Exception {
        int cell = 190;
        String[][] rows = {{null, "halo"}, {null, "halofire"}, {null, "halovoid"}, {"santa", null}, {"partyhat", null}, {"catears", null}, {"wizard", null}, {"crown", null}};
        int cols = 8;
        Soft3D g = new Soft3D(cols * cell, rows.length * cell);
        for (int row = 0; row < rows.length; row++) {
            for (int c = 0; c < cols; c++) {
                // a second and a half apart for the halos; the hats while the player turns and runs
                boolean hat = rows[row][0] != null;
                Moving m = hat ? new Moving(30 + c * 3.3f, 0, 0, c >= 2 && c <= 5 ? 1 : 0, c >= 2 && c <= 4 ? 1 : c == 5 ? -1 : 0) : Moving.still(c * 9.5f);
                g.cell(c * cell, row * cell, cell, cell, cell / 2.0, cell * 0.8, 7.2, -0.5, 0.3);
                dressed(g, rig(null), m, null, rows[row][0], rows[row][1], null);
            }
        }
        save(g, "83-halos-hats-motion", t -> {
            for (int row = 0; row < rows.length; row++) t.drawString(rows[row][0] == null ? rows[row][1] : rows[row][0], 8, row * cell + 20);
        });
    }

    @Test
    void everyEmoteAsAFilmstrip() throws Exception {
        int cw = 128;
        int ch = 186;
        int cols = 14;
        int rowsPerSheet = 9;
        float[] pose = new float[Emotes.SIZE];
        int sheet = 0;
        int at = 0;
        List<String> every = new ArrayList<>(Emotes.IDS);
        every.addAll(Emotes.SEASON);
        while (at < every.size()) {
            // a long emote takes two rows, so that every beat of it shows
            List<String> ids = new ArrayList<>();
            int rows = 0;
            while (at < every.size()) {
                int need = Emotes.length(every.get(at)) > 3000 ? 2 : 1;
                if (rows + need > rowsPerSheet) break;
                ids.add(every.get(at++));
                rows += need;
            }
            Soft3D g = new Soft3D(cols * cw, rows * ch);
            int[] top = new int[ids.size()];
            int row = 0;
            for (int n = 0; n < ids.size(); n++) {
                String id = ids.get(n);
                float len = Emotes.length(id) / 1000f;
                int frames = cols * (len > 3 ? 2 : 1);
                top[n] = row;
                for (int c = 0; c < frames; c++) {
                    // from the first moment to the last one, evenly: the start, the loop and the return all show
                    float t = len * (c + 0.5f) / frames;
                    Emotes.pose(id, t, pose);
                    assertTrue(pose[Emotes.WEIGHT] >= 0 && pose[Emotes.WEIGHT] <= 1, id);
                    for (int k = 0; k < Emotes.SIZE; k++) assertTrue(k < Emotes.BEND ? !Float.isInfinite(pose[k]) : Float.isFinite(pose[k]), id + " at " + t + ": pose[" + k + "]");
                    g.cell(c % cols * cw, (row + c / cols) * ch, cw, ch, cw / 2.0, ch * 0.47, 3.9, -0.42, 0.16);
                    g.shadow(24, 8);
                    dressed(g, rig(pose), Moving.still(t * 20), null, null, null, EmoteEffects.holding(id, t) ? EmoteEffects.prop(id) : null);
                }
                row += frames / cols;
            }
            List<String> shown = ids;
            save(g, "84-emotes-" + (++sheet), t -> {
                for (int n = 0; n < shown.size(); n++) {
                    String id = shown.get(n);
                    t.drawString(id + "  (" + Emotes.length(id) / 1000f + " s)", 8, top[n] * ch + 18);
                    t.setColor(new java.awt.Color(0x30FFFFFF, true));
                    t.drawLine(0, top[n] * ch, cols * cw, top[n] * ch);
                    t.setColor(new java.awt.Color(255, 214, 160));
                }
            });
        }
    }

    @Test
    void petsStandingAround() throws Exception {
        int cell = 200;
        int cols = 8;
        Soft3D g = new Soft3D(cols * cell, PETS.length * cell);
        for (int row = 0; row < PETS.length; row++) {
            Cosmetics.Item item = Cosmetics.item(PETS[row]);
            for (int c = 0; c < cols; c++) {
                // waiting by a player who stands still: every second and a bit, looking round
                Pets.View v = new Pets.View();
                v.ticks = 12 + c * 23.5f;
                v.look = 1;
                v.flap = v.ticks * 0.5f;
                g.cell(c * cell, row * cell, cell, cell, cell / 2.0, cell * (item.walks ? 0.72 : 0.52), 13, -0.55, 0.3);
                if (item.walks) g.shadow(0, 5);
                pet(g, PETS[row], v, 0, 0, 0);
            }
        }
        save(g, "85-pets-idle", t -> {
            for (int row = 0; row < PETS.length; row++) t.drawString(PETS[row], 8, row * cell + 20);
        });
    }

    // ───────────── the wardrobe: clothes, the face, the back, auras ─────────────

    @Test
    void shirtsOnWideAndSlimArms() throws Exception {
        shirts(SHIRTS, PANTS, SHOES, "86-wardrobe-shirts");
        shirts(SHIRTS2, new String[] {"knightlegs", "samurailegs", "piratepants", "jeans", "basketshorts", "cyberpants", "suitpants", "shorts", "wizardpants", "racingpants", "plaidpants", "joggers"},
                new String[] {"knightboots", "samuraisandals", "pirateboots", "sneakers", "basketshoes", "cyberboots", "boots", "flipflops", "goldshoes", "rocketboots", "cowboyboots", "bunnyslippers"}, "86b-wardrobe-shirts-more");
    }

    private void shirts(String[] SHIRTS, String[] PANTS, String[] SHOES, String file) throws Exception {
        int cw = 170;
        int ch = 250;
        String[] labels = {"przód", "tył", "smukłe ręce", "smukłe – tył", "skrada się", "z boku"};
        Soft3D g = new Soft3D(labels.length * cw, SHIRTS.length * ch);
        for (int row = 0; row < SHIRTS.length; row++) {
            String pants = PANTS[row % PANTS.length];
            String shoes = SHOES[row % SHOES.length];
            for (int c = 0; c < labels.length; c++) {
                slim = c == 2 || c == 3;
                double yaw = c == 0 || c == 2 ? -0.35 : c == 1 || c == 3 ? Math.PI - 0.4 : c == 4 ? -0.9 : -1.45;
                g.cell(c * cw, row * ch, cw, ch, cw / 2.0, ch * 0.43, 5.6, yaw, 0.18);
                g.shadow(24, 8);
                float[][] rig = c == 4 ? sneaking() : rig(null);
                clothed(g, slim ? slimRig(rig) : rig, new Moving(30 + c * 7, 0, c == 4 ? 1 : 0, 0, 0), pants, shoes, SHIRTS[row]);
            }
        }
        slim = false;
        save(g, file, t -> {
            for (int row = 0; row < SHIRTS.length; row++) {
                for (int c = 0; c < labels.length; c++) t.drawString(c == 0 ? SHIRTS[row] + " + " + PANTS[row % PANTS.length] + " + " + SHOES[row % SHOES.length] : labels[c], c * cw + 6, row * ch + 18);
            }
        });
    }

    @Test
    void trousersAndShoes() throws Exception {
        trousers(PANTS, SHOES, "87-wardrobe-trousers-shoes");
        trousers(PANTS2, SHOES2, "87b-wardrobe-trousers-shoes-more");
    }

    private void trousers(String[] PANTS, String[] SHOES, String file) throws Exception {
        int cw = 170;
        int ch = 250;
        Soft3D g = new Soft3D(PANTS.length * cw, 3 * ch);
        for (int i = 0; i < PANTS.length; i++) {
            for (int row = 0; row < 3; row++) {
                // from the front, from behind and a step of a walk from the side – without a shirt, so the waist shows
                double yaw = row == 0 ? -0.35 : row == 1 ? Math.PI - 0.4 : -1.2;
                g.cell(i * cw, row * ch, cw, ch, cw / 2.0, ch * 0.3, 7.0, yaw, 0.2);
                g.shadow(24, 8);
                float[][] rig = rig(null);
                if (row == 2) {
                    rig[4][3] = 0.6f;
                    rig[5][3] = -0.6f;
                }
                clothed(g, rig, Moving.still(20 + i * 5), PANTS[i], SHOES[i % SHOES.length]);
            }
        }
        save(g, file, t -> {
            for (int i = 0; i < PANTS.length; i++) t.drawString(PANTS[i] + " + " + SHOES[i % SHOES.length], i * cw + 6, 18);
        });
    }

    @Test
    void clothesFollowAnEmote() throws Exception {
        int cw = 150;
        int ch = 230;
        String[] emotes = {"dance", "wave", "cheer"};
        int cols = 10;
        float[] pose = new float[Emotes.SIZE];
        Soft3D g = new Soft3D(cols * cw, emotes.length * ch);
        for (int row = 0; row < emotes.length; row++) {
            float len = Emotes.length(emotes[row]) / 1000f;
            for (int c = 0; c < cols; c++) {
                float time = len * (c + 0.5f) / cols;
                Emotes.pose(emotes[row], time, pose);
                g.cell(c * cw, row * ch, cw, ch, cw / 2.0, ch * 0.45, 4.9, -0.42, 0.16);
                g.shadow(24, 8);
                clothed(g, rig(pose), Moving.still(time * 20), PANTS[row], SHOES[row], SHIRTS[row * 2], row == 1 ? "backpack" : null, row == 2 ? "sunglasses" : null);
            }
        }
        save(g, "88-wardrobe-emotes", t -> {
            for (int row = 0; row < emotes.length; row++) t.drawString(emotes[row] + " – " + SHIRTS[row * 2] + ", " + PANTS[row] + ", " + SHOES[row], 8, row * ch + 18);
        });
    }

    @Test
    void faceAndBack() throws Exception {
        faceAndBack(FACES, BACKS, "89-wardrobe-face-back");
        faceAndBack(FACES2, BACKS2, "89b-wardrobe-face-back-more");
    }

    private void faceAndBack(String[] FACES, String[] BACKS, String file) throws Exception {
        int cell = 230;
        int cols = Math.max(FACES.length, BACKS.length);
        Soft3D g = new Soft3D(cols * cell, 4 * cell);
        for (int i = 0; i < FACES.length; i++) {
            g.cell(i * cell, 0, cell, cell, cell / 2.0, cell * 0.82, 10.5, -0.45, 0.12);
            clothed(g, rig(null), Moving.still(20 + i * 11), FACES[i]);
            g.cell(i * cell, cell, cell, cell, cell / 2.0, cell * 0.82, 10.5, -1.5, 0.1);
            clothed(g, rig(null), Moving.still(31 + i * 11), FACES[i]);
        }
        for (int i = 0; i < BACKS.length; i++) {
            g.cell(i * cell, 2 * cell, cell, cell, cell / 2.0, cell * 0.36, 6.6, Math.PI - 0.5, 0.2);
            clothed(g, rig(null), Moving.still(20 + i * 11), BACKS[i]);
            g.cell(i * cell, 3 * cell, cell, cell, cell / 2.0, cell * 0.36, 6.6, -0.5, 0.2);
            clothed(g, rig(null), Moving.still(20 + i * 11), BACKS[i]);
        }
        save(g, file, t -> {
            for (int i = 0; i < FACES.length; i++) t.drawString(FACES[i], i * cell + 8, 20);
            for (int i = 0; i < BACKS.length; i++) t.drawString(BACKS[i], i * cell + 8, 2 * cell + 20);
        });
    }

    private static final String[] HANDS = {"mittens", "boxinggloves", "goldbracelets", "cybergauntlets", "knightgauntlets", "studbands", "fingerless", "watch"};
    private static final String[] NECKS = {"scarf", "goldchain", "tie", "bowtie", "kerchief", "medal", "neckphones", "lei"};

    @Test
    void handsAndNeck() throws Exception {
        int cw = 250;
        int ch = 330;
        Soft3D g = new Soft3D(HANDS.length * cw, 4 * ch);
        for (int i = 0; i < HANDS.length; i++) {
            // on the bare skin from the front; over a hoodie with slim arms; from the side while walking; from behind
            g.cell(i * cw, 0, cw, ch, cw / 2.0, ch * 0.4, 7.4, -0.45, 0.16);
            clothed(g, rig(null), Moving.still(20 + i * 11), HANDS[i], NECKS[i]);
            g.cell(i * cw, ch, cw, ch, cw / 2.0, ch * 0.4, 7.4, 0.5, 0.16);
            clothed(g, slimRig(rig(null)), Moving.still(31 + i * 11), "jeans", "hoodie", HANDS[i], NECKS[i]);
            g.cell(i * cw, 2 * ch, cw, ch, cw / 2.0, ch * 0.4, 7.4, -1.2, 0.12);
            clothed(g, rig(null), new Moving(40 + i * 7, 1, 0, 0, 0), "jeans", "tshirt", HANDS[i], NECKS[i]);
            g.cell(i * cw, 3 * ch, cw, ch, cw / 2.0, ch * 0.4, 7.4, Math.PI - 0.5, 0.16);
            clothed(g, rig(null), Moving.still(20 + i * 11), HANDS[i], NECKS[i]);
        }
        save(g, "91-wardrobe-hands-neck", t -> {
            for (int i = 0; i < HANDS.length; i++) t.drawString(HANDS[i] + " + " + NECKS[i], i * cw + 8, 20);
        });
    }

    @Test
    void auras() throws Exception {
        auras(AURAS, "90-wardrobe-auras");
        auras(AURAS2, "90b-wardrobe-auras-more");
    }

    private void auras(String[] AURAS, String file) throws Exception {
        int cw = 300;
        int ch = 330;
        int cols = 5;
        Soft3D g = new Soft3D(cols * cw, AURAS.length * ch);
        for (int row = 0; row < AURAS.length; row++) {
            for (int c = 0; c < cols; c++) {
                // four moments a second and a half apart, then the same while sneaking (it stays on the ground)
                g.cell(c * cw, row * ch, cw, ch, cw / 2.0, ch * 0.5, 5.0, -0.5, 0.32);
                g.shadow(24, 8);
                clothed(g, c == 4 ? sneaking() : rig(null), new Moving(10 + c * 31, 0, c == 4 ? 1 : 0, 0, 0), AURAS[row]);
            }
        }
        save(g, file, t -> {
            for (int row = 0; row < AURAS.length; row++) t.drawString(AURAS[row], 8, row * ch + 20);
        });
    }

    /** The three sets of the seasons, drawn by the game's own code from the files that ship: worn, from behind, slim, sneaking, in flight. */
    @Test
    void theSeasons() throws Exception {
        String[][] sets = {
                {"shirt/s1apron", "pants/s1smith", "shoes/s1magma", "hands/s1lava", "neck/s1amulet", "face/s1ashmask", "hat/s1smith", "halo/s1embers", "wings/s1phoenix", "back/s1hammer", "aura/s1forge"},
                {"shirt/s2coat", "pants/s2frost", "shoes/s2skates", "hands/s2frost", "neck/s2locket", "face/s2mask", "hat/s2hood", "halo/s2icecrown", "wings/s2queen", "back/s2shards", "aura/s2aurora"},
                {"shirt/s3scale", "pants/s3scale", "shoes/s3fins", "hands/s3coral", "neck/s3pearls", "face/s3diver", "hat/s3poseidon", "halo/s3pearls", "wings/s3manta", "back/s3shell", "aura/s3whirl"}};
        int cw = 420;
        int ch = 470;
        int cols = 6;
        Soft3D g = new Soft3D(cols * cw, sets.length * ch);
        for (int row = 0; row < sets.length; row++) {
            for (String id : sets[row]) assertTrue(item(id) != null && item(id).season == row + 1, id);
            for (int c = 0; c < cols; c++) {
                double yaw = c == 1 || c == 4 || c == 5 ? Math.PI - 0.4 : -0.4;
                g.cell(c * cw, row * ch, cw, ch, cw / 2.0, ch * 0.46, 7.0, yaw, 0.2);
                g.shadow(24, 8);
                boolean bare = c == 2 || c == 5; // without the wings and the ground, with what is on the back
                String[] worn = sets[row].clone();
                worn[bare ? 8 : 9] = null;
                if (c < 3) worn[10] = null;
                slim = c == 2;
                Moving m = c == 4 ? new Moving(31, 1, 0, 0.6f, 0) : c == 3 ? new Moving(20, 0, 1, 0, 0) : Moving.still(12);
                clothed(g, c == 2 ? slimRig(rig(null)) : c == 3 ? sneaking() : rig(null), m, worn);
                slim = false;
            }
        }
        String[] of = {"front", "back", "slim arms", "sneaking", "in flight", "on the back"};
        save(g, "93-seasons", t -> {
            for (int c = 0; c < cols; c++) t.drawString(of[c], c * cw + 8, 20);
        });
    }

    @Test
    void aLookWithASlotOrAThingThisVersionDoesNotKnowIsReadWithoutIt() {
        // the way an older Hammer Client meets „hands” and „neck”: a slot it has no name for and ids of a later version
        Cosmetics.Look look = Cosmetics.parseLook(com.google.gson.JsonParser.parseString(
                "{\"wings\":\"angel\",\"hands\":\"mittens\",\"neck\":\"scarf\",\"tail\":\"foxtail\",\"shirt\":\"from-a-later-version\",\"shoes\":7,\"face\":null}"));
        assertTrue("angel".equals(look.wings()), "the wings stay");
        assertTrue(Map.of("hands", "mittens", "neck", "scarf").equals(look.worn()), look.worn().toString());
    }

    @Test
    void theWholeWardrobeIsInTheFile() {
        // every id the sheets above draw is there, in its slot – and nothing is in a slot the game would not draw
        Map<String, String[]> slots = Map.of("shirt", join(SHIRTS, SHIRTS2), "pants", join(PANTS, PANTS2), "shoes", join(SHOES, SHOES2), "face", join(FACES, FACES2), "back", join(BACKS, BACKS2), "aura", join(AURAS, AURAS2),
                "hat", HATS, "halo", HALOS, "wings", WINGS, "pet", PETS);
        slots = new java.util.HashMap<>(slots);
        slots.put("hands", HANDS);
        slots.put("neck", NECKS);
        for (Map.Entry<String, String[]> e : slots.entrySet()) {
            for (String id : e.getValue()) {
                Cosmetics.Item item = Cosmetics.item(id);
                assertTrue(item != null && item.slot.equals(e.getKey()), id + " is a " + e.getKey());
                assertTrue(Cosmetics.valid(e.getKey(), id) != null, id + " may be worn as a " + e.getKey());
            }
        }
        for (String slot : Cosmetics.WORN_SLOTS) assertTrue(slots.containsKey(slot), slot);
        // a sleeve exists once for wide and once for slim arms; clothes never glow by themselves unless a part says so
        for (String id : join(SHIRTS, SHIRTS2)) {
            if (id.equals("basketball")) continue; // (no sleeves at all)
            Cosmetics.Item item = Cosmetics.item(id);
            long wide = item.parts.stream().filter(p -> p.arms == Cosmetics.ARMS_WIDE).count();
            long thin = item.parts.stream().filter(p -> p.arms == Cosmetics.ARMS_SLIM).count();
            assertTrue(wide >= 2 && wide == thin, id + ": sleeves for both kinds of arms");
            assertTrue(item.parts.stream().anyMatch(p -> p.fits(true) && p.bone == Cosmetics.Bone.RIGHT_ARM) && item.parts.stream().anyMatch(p -> p.fits(false) && p.bone == Cosmetics.Bone.LEFT_ARM), id);
        }
        for (String id : join(PANTS, PANTS2)) {
            Cosmetics.Item item = Cosmetics.item(id);
            assertTrue(item.parts.stream().anyMatch(p -> p.bone == Cosmetics.Bone.RIGHT_LEG) && item.parts.stream().anyMatch(p -> p.bone == Cosmetics.Bone.LEFT_LEG), id + ": both legs");
        }
        for (String id : join(AURAS, AURAS2)) assertTrue(Cosmetics.item(id).parts.stream().allMatch(p -> p.bone == Cosmetics.Bone.ROOT), id + " stands round the player, not on a bone");
    }

    private static String[] join(String[]... lists) {
        return java.util.Arrays.stream(lists).flatMap(java.util.Arrays::stream).toArray(String[]::new);
    }
}
