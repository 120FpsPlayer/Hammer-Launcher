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
    private static final String[] HATS = {"crown", "tophat", "santa", "wizard", "viking", "headphones", "catears", "devilhorns", "partyhat", "cap", "flowercrown"};
    private static final String[] HALOS = {"halo", "halofrost", "halofire", "halorainbow", "halovoid"};
    private static final String[] WINGS = {"angel", "dragon", "butterfly", "phoenix", "icewings"};
    private static final String[] PETS = {"fox", "babydragon", "ghost", "bee", "minihammer"};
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
    private static final BufferedImage SKIN = skin();

    static {
        try {
            Method box = Cosmetics.class.getDeclaredMethod("box", List.class, float[].class, float[].class, float[].class, float.class, boolean.class, float.class, float.class, float.class);
            box.setAccessible(true);
            for (int i = 0; i < 6; i++) {
                List<float[]> quads = new ArrayList<>();
                float[] b = BOX[i];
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
                FIGURE[i] = data;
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
        return TEXTURES.computeIfAbsent(item.id, id -> {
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
        for (int i = 0; i < 6; i++) g.quads(FIGURE[i], bone(rig[i]), 1, SKIN, false, 1);
    }

    private static int boneOf(Cosmetics.Bone bone) {
        return switch (bone) {
            case HEAD -> 0;
            case RIGHT_ARM -> 2;
            case LEFT_ARM -> 3;
            default -> 1;
        };
    }

    /** One cosmetic on the figure's bones; glow: only the glowing items (they go last), else only the solid ones. */
    private static void wear(Soft3D g, float[][] rig, String id, Moving m, float lift, boolean glow) {
        Cosmetics.Item item = Cosmetics.item(id);
        if (item == null) return;
        float[] alpha = new float[1];
        for (int i = 0; i < item.parts.size(); i++) {
            Cosmetics.Part p = item.parts.get(i);
            if (p.glow != glow) continue;
            double[] part = worn(item, i, m, lift, alpha);
            if (part == null) continue;
            g.quads(p.quads, Soft3D.mul(bone(rig[boneOf(p.bone)]), part), 16, texture(item), glow, Math.min(1, alpha[0]));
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
        Cosmetics.Item item = Cosmetics.item(id);
        for (int i = 0; i < item.parts.size(); i++) {
            double[] part = petPart(item, i, v);
            if (part == null) continue;
            g.quads(item.parts.get(i).quads, Soft3D.mul(Soft3D.move(x, y, z), part), 16, texture(item), item.glow, 1);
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
        Soft3D g = new Soft3D(cols * cell, 2 * cell);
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
        while (at < Emotes.IDS.size()) {
            // a long emote takes two rows, so that every beat of it shows
            List<String> ids = new ArrayList<>();
            int rows = 0;
            while (at < Emotes.IDS.size()) {
                int need = Emotes.length(Emotes.IDS.get(at)) > 3000 ? 2 : 1;
                if (rows + need > rowsPerSheet) break;
                ids.add(Emotes.IDS.get(at++));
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
}
