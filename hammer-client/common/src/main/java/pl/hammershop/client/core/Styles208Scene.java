package pl.hammershop.client.core;

import pl.hammershop.client.api.Platform;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * What stands on the stage of „Kuźnia stylów” ({@link Styles208Stage}): the very thing a style is made for, built from the
 * game's own pictures – a sword with its thickness, the shield, an End Crystal with its two cages turning, blocks with an
 * ore between them, armour on a figure, a burning fire, a shower of particles, a figure being hit or in its hitbox.
 */
public final class Styles208Scene {
    private final Platform.Textures textures;
    private final Styles208Stage stage;
    private int generation = -1;
    private final Map<String, float[]> shapes = new HashMap<>();
    private final Map<String, Styles208Paint.Range> ranges = new HashMap<>();
    private final float[] at = new float[16], other = new float[16];
    private float yaw, pitch;

    public Styles208Scene(Platform.Textures textures, Styles208Stage stage) {
        this.textures = textures;
        this.stage = stage;
    }

    /** The game loaded its pictures anew: what was made of the old ones is forgotten. */
    private void fresh() {
        int g = textures.generation();
        if (g == generation) return;
        generation = g;
        shapes.clear();
        ranges.clear();
        meshes.clear();
    }

    /** The pictures of a thing this game version has, those one can turn round on the stage (an item's kinds); at least empty. */
    public List<Styles208Things.Paint> kinds(Styles208Things.Thing thing) {
        List<Styles208Things.Paint> out = new ArrayList<>();
        for (Styles208Things.Paint p : thing.paints()) {
            if ((p.layout() == Styles208Things.Layout.ITEM || p.layout() == Styles208Things.Layout.FACE) && !p.id().contains("_in_hand") && !p.id().contains("crossbow_arrow") && !p.id().contains("crossbow_firework")
                    && textures.picture(p.id()) != null) out.add(p);
        }
        return out;
    }

    /** One frame of a picture, painted in the style (spec null: as the game has it): what is on the screen at this moment. */
    private int[] painted(Styles208Things.Thing thing, Styles208Things.Paint paint, Styles208.Spec spec, Platform.Picture p, float time) {
        int n = p.w() * p.h(), frames = Math.max(1, p.height() / p.h());
        int[] px = new int[n];
        int frame = frames == 1 ? 0 : (int) (time * 18) % frames;
        for (int y = 0; y < p.h(); y++) System.arraycopy(p.levels()[0], (frame * p.h() + y) * p.rowW(), px, y * p.w(), p.w());
        if (spec == null || !spec.paints()) return px;
        Platform.Picture rock = paint.rock() == null ? null : textures.picture(paint.rock());
        if (paint.rock() != null && (rock == null || rock.w() != p.w())) return px;
        int[] base = rock == null ? null : rock.levels()[0];
        Styles208Paint.Range range = ranges.computeIfAbsent(thing.id() + ' ' + paint.id(), k -> Styles208Paint.range(thing, paint.layout(), p.levels()[0], p.rowW(), p.w(), p.h(), base));
        return Styles208Paint.paint(thing, paint.layout(), spec, px, p.w(), p.w(), p.h(), base, range, time);
    }

    /**
     * Draws the thing: w × h pixels, turned by yaw and pitch (radians). kind: which of {@link #kinds}. spec null: as in the
     * game. Returns the pixels (see {@link Styles208Stage#argb}).
     */
    public int[] draw(Styles208Things.Thing thing, Styles208.Spec spec, int kind, int w, int h, float yaw, float pitch, float time, boolean little) {
        return draw(thing, spec, null, kind, w, h, yaw, pitch, time, little);
    }

    /** … and mark: how the launcher's „Przekuwanie” made this item skin over (its colour, its glow, its letters), or null. */
    public int[] draw(Styles208Things.Thing thing, Styles208.Spec spec, Forge.Mark mark, int kind, int w, int h, float yaw, float pitch, float time, boolean little) {
        fresh();
        this.yaw = yaw;
        this.pitch = pitch;
        float side = Math.min(w, h), size = spec == null || !thing.sizes() ? 1 : 0.55f + 0.45f * spec.size() / 100f;
        List<Styles208Things.Paint> kinds = kinds(thing);
        Styles208Things.Paint shown = kinds.isEmpty() ? null : kinds.get(Math.floorMod(kind, kinds.size()));
        switch (thing.stage()) {
            case ITEM -> {
                stage.begin(w, h, yaw, pitch, side * (little ? 0.86f : 0.68f) * size);
                item(thing, shown, spec, time);
            }
            case SHIELD -> {
                stage.begin(w, h, yaw, pitch, side * 0.60f * size);
                shield(thing, spec, time);
            }
            case CRYSTAL -> {
                stage.begin(w, h, yaw, pitch, side * (little ? 0.72f : 0.62f) * size);
                crystal(thing, spec, time);
            }
            case BLOCK -> {
                stage.begin(w, h, yaw, pitch, side * (little ? 0.60f : 0.27f));
                blocks(thing, kinds, Math.max(0, kind), spec, time, little);
            }
            case ARMOR -> {
                if (little || shown == null) {
                    stage.begin(w, h, yaw, pitch, side * 0.86f);
                    item(thing, shown, spec, time);
                } else {
                    stage.begin(w, h, yaw, pitch, side * 0.41f);
                    armor(thing, shown, spec, time);
                }
            }
            case FIRE -> {
                stage.begin(w, h, yaw, pitch, side * (little ? 0.72f : 0.56f));
                fire(thing, shown, spec, time);
            }
            case SPARKS -> {
                stage.begin(w, h, yaw, pitch, side * 0.80f);
                sparks(thing, spec, time, little);
            }
            case SKIN -> skin(thing, spec, mark, w, h, side * size, time, little);
            default -> stage.begin(w, h, yaw, pitch, side);
        }
        float strong = spec == null || !thing.glows() ? 0 : spec.glow() / 100f;
        if (strong <= 0 && mark != null && mark.glows()) return stage.finish(mark.glow(), 0.9f, Math.round(side * 0.20f));
        if (spec != null && spec.moving()) strong *= 0.88f + 0.12f * (float) Math.sin(time * 2.6f);
        return stage.finish(spec == null ? 0 : spec.light(), strong, Math.round(side * 0.20f));
    }

    private void item(Styles208Things.Thing thing, Styles208Things.Paint paint, Styles208.Spec spec, float time) {
        Platform.Picture p = paint == null ? null : textures.picture(paint.id());
        if (p == null) return;
        int[] px = painted(thing, paint, spec, p, time);
        float[] shape = shapes.computeIfAbsent(paint.id(), k -> ItemMesh.extrude(px, p.w(), p.h()));
        middle(0.5f, 0.5f, 0.5f);
        stage.quads(shape, at, px, p.w(), p.h(), 0, p.h(), spec == null || !thing.glows() ? 0 : spec.glow() / 100f, 0, 1);
    }

    private final Map<String, ItemMesh> meshes = new HashMap<>();

    /** An item skin: the very model the game holds, in the middle of the stage and as big as it fits there. */
    private void skin(Styles208Things.Thing thing, Styles208.Spec spec, Forge.Mark mark, int w, int h, float side, float time, boolean little) {
        ItemMesh mesh = meshes.computeIfAbsent(thing.id(), k -> ItemMesh.load(textures, ItemSkins.NAMESPACE + ":item/" + k));
        if (mesh == null || mesh.layers.isEmpty()) {
            stage.begin(w, h, yaw, pitch, side);
            return;
        }
        float[] box = {9, 9, 9, -9, -9, -9};
        for (ItemMesh.Layer l : mesh.layers) {
            for (int i = 0; i < l.quads().length; i += Cosmetics.STRIDE) {
                for (int a = 0; a < 3; a++) {
                    box[a] = Math.min(box[a], l.quads()[i + a]);
                    box[a + 3] = Math.max(box[a + 3], l.quads()[i + a]);
                }
            }
        }
        // (a flat one is a square of one block with its corners empty; a model fills its box)
        float tall = Math.max(box[3] - box[0], box[4] - box[1]);
        stage.begin(w, h, yaw, pitch, side * (little ? 0.86f : mesh.flat ? 0.68f : 0.80f) / Math.max(0.5f, tall));
        middle((box[0] + box[3]) / 2, (box[1] + box[4]) / 2, (box[2] + box[5]) / 2);
        boolean styled = spec != null && spec.paints();
        float bright = spec != null && spec.glow() > 0 ? spec.glow() / 100f : mark != null && mark.glows() ? 1 : 0;
        for (ItemMesh.Layer l : mesh.layers) {
            Platform.Picture p = textures.picture(l.texture());
            if (p == null) continue;
            Styles208Things.Paint paint = thing.paints().get(0);
            for (Styles208Things.Paint one : thing.paints()) if (one.id().equals(l.texture())) paint = one;
            // (what shines by itself on it keeps its own light: only the body takes a style)
            int[] px = painted(thing, paint, l.glow() && !paint.id().equals(l.texture()) ? null : spec, p, time);
            if (!styled && mark != null && mark.colored()) px = ForgeColor.apply(px, mark.color());
            stage.quads(l.quads(), at, px, p.w(), p.h(), 0, p.h(), l.glow() ? 1 : bright, 0, 1);
        }
        if (mark == null || mark.text() == null) return;
        ItemMesh.Letters letters = ItemMesh.letters(Styles208Things.slotOf(thing.id()), mark.text(), mark.at());
        Platform.Raw font = letters == null ? null : fonts.computeIfAbsent(letters.texture(), k -> textures.file("hammerclient:textures/" + k + ".png"));
        if (font == null) return;
        // (the inks of the game's own drawing – HeldLook)
        int ink = mark.glows() ? mark.glow() : mark.colored() ? mark.color() : 0xFFE9A6;
        stage.quads(letters.edge(), at, font.argb(), font.w(), font.h(), 0, font.h(), 1, 0xFF000000 | Styles208Paint.mix(ink, 0x000000, 0.72f), 0.85f);
        stage.quads(letters.quads(), at, font.argb(), font.w(), font.h(), 0, font.h(), 1, 0xFF000000 | Styles208Paint.mix(ink, 0xFFFFFF, 0.78f), 1);
    }

    private final Map<String, Platform.Raw> fonts = new HashMap<>();

    /** at = the space moved so that (x, y, z) is the middle. */
    private void middle(float x, float y, float z) {
        Styles208Stage.identity(at);
        Cosmetics.translate(at, -x, -y, -z);
    }

    // ───────────── boxes of the game's own models (its pixels, y downwards there: turned upright here) ─────────────

    /** Boxes {x, y, z, w, h, d, u, v, grow}, … on a picture of tw × th, upright, one block = 1. */
    private float[] boxes(String name, float tw, float th, float[]... boxes) {
        return shapes.computeIfAbsent("box:" + name, k -> {
            List<float[]> quads = new ArrayList<>();
            for (float[] b : boxes) Cosmetics.box(quads, new float[] {b[0], b[1], b[2]}, new float[] {b[3], b[4], b[5]}, new float[] {b[6], b[7]}, b[8], b.length > 9, 1, tw, th);
            float[] out = new float[quads.size() * 4 * Cosmetics.STRIDE];
            int o = 0;
            for (float[] q : quads) {
                for (int v = 0; v < 4; v++) {
                    out[o++] = q[v * 5] / 16;
                    out[o++] = -q[v * 5 + 1] / 16;
                    out[o++] = -q[v * 5 + 2] / 16;
                    out[o++] = q[v * 5 + 3];
                    out[o++] = q[v * 5 + 4];
                    out[o++] = q[20];
                    out[o++] = -q[21];
                    out[o++] = -q[22];
                }
            }
            return out;
        });
    }

    private Styles208Things.Paint first(Styles208Things.Thing thing, String... ids) {
        for (String id : ids) for (Styles208Things.Paint p : thing.paints()) if (p.id().equals(id) && textures.picture(id) != null) return p;
        return null;
    }

    private void shield(Styles208Things.Thing thing, Styles208.Spec spec, float time) {
        Styles208Things.Paint paint = first(thing, "entity/shield/shield_base_nopattern", "entity/shield_base_nopattern");
        Platform.Picture p = paint == null ? null : textures.picture(paint.id());
        if (p == null) return;
        int[] px = painted(thing, paint, spec, p, time);
        float bright = spec == null ? 0 : spec.glow() / 100f;
        float[] shape = boxes("shield", 64, 64, new float[] {-6, -11, -2, 12, 22, 1, 0, 0, 0}, new float[] {-1, -3, -1, 2, 6, 6, 26, 0, 0});
        middle(0, 0, 0);
        stage.quads(shape, at, px, p.w(), p.h(), 0, p.h(), bright, 0, 1);
    }

    private void crystal(Styles208Things.Thing thing, Styles208.Spec spec, float time) {
        Styles208Things.Paint paint = first(thing, "entity/end_crystal/end_crystal");
        Platform.Picture p = paint == null ? null : textures.picture(paint.id());
        if (p == null) return;
        int[] px = painted(thing, paint, spec, p, time);
        float bright = spec == null ? 0 : 0.25f + 0.75f * spec.glow() / 100f, spin = time * 60 * speed(spec);
        float[] glass = boxes("glass", 64, 32, new float[] {-4, -4, -4, 8, 8, 8, 0, 0, 0}), cube = boxes("cube", 64, 32, new float[] {-4, -4, -4, 8, 8, 8, 32, 0, 0});
        // as the game turns them: the cages stand on a corner, each inside the other, the core in the middle
        middle(0, -(float) Math.sin(time * 1.9f) * 0.05f, 0);
        Cosmetics.scale(at, 1.5f, 1.5f, 1.5f);
        Cosmetics.rotate(at, 0, (float) Math.toRadians(spin), 0);
        tilt(at);
        System.arraycopy(at, 0, other, 0, 16);
        cage(other, spin);
        Cosmetics.scale(other, 0.875f, 0.875f, 0.875f);
        float[] core = new float[16];
        System.arraycopy(other, 0, core, 0, 16);
        cage(core, spin);
        Cosmetics.scale(core, 0.765f, 0.765f, 0.765f);
        stage.quads(cube, core, px, p.w(), p.h(), 0, p.h(), bright, 0, 1);
        stage.quads(glass, other, px, p.w(), p.h(), 0, p.h(), bright, 0, 1);
        stage.quads(glass, at, px, p.w(), p.h(), 0, p.h(), bright, 0, 1);
    }

    private static void cage(float[] m, float spin) {
        tilt(m);
        Cosmetics.rotate(m, 0, (float) Math.toRadians(spin), 0);
    }

    /** 60° round the diagonal between x and z – what makes a cube stand on its corner. */
    private static void tilt(float[] m) {
        Cosmetics.rotate(m, 0, (float) Math.toRadians(-45), 0);
        Cosmetics.rotate(m, (float) Math.toRadians(60), 0, 0);
        Cosmetics.rotate(m, 0, (float) Math.toRadians(45), 0);
    }

    /** How many times faster than in the game a crystal with this style turns (the slider in the middle: as in the game). */
    public static float speed(Styles208.Spec spec) {
        if (spec == null) return 1;
        float x = spec.extra() / 50f;
        return x <= 1 ? x : 1 + (x - 1) * 4;
    }

    /** Which other pictures lie round the one shown: the ore of the rock, the logs of the planks … */
    private static final Map<String, String[]> TOGETHER = Map.of(
            "obsidian", new String[] {"block/obsidian", "block/obsidian", "block/crying_obsidian"},
            "stone", new String[] {"block/cobblestone", "block/diamond_ore", "block/stone_bricks"},
            "deepslate", new String[] {"block/cobbled_deepslate", "block/deepslate_gold_ore", "block/deepslate_tiles"},
            "wood", new String[] {"block/oak_log", "block/spruce_planks", "block/birch_planks"},
            "glass", new String[] {"block/glass", "block/glass", "block/glass"},
            "wool", new String[] {"block/red_wool", "block/blue_wool", "block/lime_wool"},
            "nether", new String[] {"block/nether_bricks", "block/nether_quartz_ore", "block/blackstone"},
            "end", new String[] {"block/end_stone_bricks", "block/purpur_block", "block/end_stone"},
            "sand", new String[] {"block/sandstone", "block/cut_sandstone", "block/sand"});
    private static final float[][] CLUSTER = {{0, 0, 0}, {1, 0, 0}, {0, 0, -1}, {0, 1, -1}};

    private void blocks(Styles208Things.Thing thing, List<Styles208Things.Paint> kinds, int kind, Styles208.Spec spec, float time, boolean little) {
        if (kinds.isEmpty()) return;
        float[] cube = shapes.computeIfAbsent("cube1", k -> cube());
        String[] near = TOGETHER.getOrDefault(thing.id(), new String[0]);
        for (int i = 0; i < (little ? 1 : CLUSTER.length); i++) {
            Styles208Things.Paint paint = i == 0 ? kinds.get(kind % kinds.size()) : i <= near.length ? first(thing, near[i - 1]) : null;
            if (paint == null) paint = kinds.get((kind + i) % kinds.size());
            Platform.Picture p = textures.picture(paint.id());
            if (p == null) continue;
            int[] px = painted(thing, paint, spec, p, time);
            float[] c = CLUSTER[i];
            if (little) middle(0.5f, 0.5f, 0.5f);
            else middle(1 - c[0], 1 - c[1] - 0.05f, -c[2]);
            stage.quads(cube, at, px, p.w(), p.h(), 0, p.h(), 0, 0, 1);
        }
    }

    private static float[] cube() {
        List<float[]> q = new ArrayList<>();
        Cosmetics.box(q, new float[] {0, 0, 0}, new float[] {16, 16, 16}, new float[] {0, 0}, 0, false, 1, 64, 32);
        float[] out = new float[q.size() * 4 * Cosmetics.STRIDE];
        float[][] uv = {{1, 0}, {0, 0}, {0, 1}, {1, 1}}; // every face shows the whole picture
        int o = 0;
        for (float[] f : q) {
            for (int v = 0; v < 4; v++) {
                out[o++] = f[v * 5] / 16;
                out[o++] = 1 - f[v * 5 + 1] / 16;
                out[o++] = 1 - f[v * 5 + 2] / 16;
                out[o++] = uv[v][0];
                out[o++] = uv[v][1];
                out[o++] = f[20];
                out[o++] = -f[21];
                out[o++] = -f[22];
            }
        }
        return out;
    }

    // ───────────── figures ─────────────

    /** The boxes of a player: {x, y, z, w, h, d, u, v}, where each hangs (x, y) and whether its picture is mirrored. */
    private static final float[][] BODY = {{-4, -8, -4, 8, 8, 8, 0, 0, 0, 0, 0}, {-4, 0, -2, 8, 12, 4, 16, 16, 0, 0, 0}, {-3, -2, -2, 4, 12, 4, 40, 16, -5, 2, 0}, {-1, -2, -2, 4, 12, 4, 40, 16, 5, 2, 1},
            {-2, 0, -2, 4, 12, 4, 0, 16, -1.9f, 12, 0}, {-2, 0, -2, 4, 12, 4, 0, 16, 1.9f, 12, 1}};
    /** The figure's plain colours: head, body, arms, arms, legs, legs. */
    private static final int[] PLAIN = {0xFFD8B49A, 0xFF4A5568, 0xFFC9A288, 0xFFC9A288, 0xFF343C4C, 0xFF343C4C};

    private float[] limb(int i, float grow) {
        float[] b = BODY[i];
        return boxes("limb" + i + "/" + grow, 64, 32, b[10] == 1 ? new float[] {b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], grow, 1} : new float[] {b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], grow});
    }

    /** Stands a limb where it belongs; the middle of the figure is the middle of the stage. swing: how far arms and legs swing. */
    private void joint(int i, float swing) {
        float[] b = BODY[i];
        Styles208Stage.identity(at);
        Cosmetics.translate(at, b[8] / 16, (8 - b[9]) / 16, 0);
        if (i >= 2) Cosmetics.rotate(at, i == 2 || i == 5 ? swing : -swing, 0, i == 2 ? -0.10f : i == 3 ? 0.10f : 0);
    }

    private void body(float swing, int tint) {
        for (int i = 0; i < 6; i++) {
            joint(i, swing);
            stage.quads(limb(i, 0), at, new int[] {PLAIN[i]}, 1, 1, 0, 1, 0, tint, 1);
        }
        // two eyes
        joint(0, 0);
        float[] eyes = shapes.computeIfAbsent("eyes", k -> new float[] {
                -3 / 16f, 3 / 16f, 4.05f / 16, 0, 0, 0, 0, 1, -1 / 16f, 3 / 16f, 4.05f / 16, 0, 0, 0, 0, 1, -1 / 16f, 4 / 16f, 4.05f / 16, 0, 0, 0, 0, 1, -3 / 16f, 4 / 16f, 4.05f / 16, 0, 0, 0, 0, 1,
                1 / 16f, 3 / 16f, 4.05f / 16, 0, 0, 0, 0, 1, 3 / 16f, 3 / 16f, 4.05f / 16, 0, 0, 0, 0, 1, 3 / 16f, 4 / 16f, 4.05f / 16, 0, 0, 0, 0, 1, 1 / 16f, 4 / 16f, 4.05f / 16, 0, 0, 0, 0, 1});
        stage.quads(eyes, at, new int[] {0xFF2A3A66}, 1, 1, 0, 1, 0.4f, tint, 1);
    }

    private void armor(Styles208Things.Thing thing, Styles208Things.Paint shown, Styles208.Spec spec, float time) {
        body(0.12f, 0);
        String metal = shown.id().substring("item/".length()).replaceAll("_(helmet|chestplate|leggings|boots)$", "");
        if (metal.equals("elytra")) metal = "diamond";
        String m = metal.equals("golden") ? "gold" : metal;
        Styles208Things.Paint upper = first(thing, "entity/equipment/humanoid/" + m, "entity/equipment/humanoid/" + m + "_scute", "models/armor/" + m + "_layer_1");
        Styles208Things.Paint lower = first(thing, "entity/equipment/humanoid_leggings/" + m, "models/armor/" + m + "_layer_2");
        for (int layer = 0; layer < 2; layer++) {
            Styles208Things.Paint paint = layer == 0 ? lower : upper;
            Platform.Picture p = paint == null ? null : textures.picture(paint.id());
            if (p == null) continue;
            int[] px = painted(thing, paint, spec, p, time);
            for (int i = 0; i < 6; i++) {
                if (layer == 0 && (i == 0 || i == 2 || i == 3)) continue;
                joint(i, 0.12f);
                stage.quads(limb(i, layer == 0 ? 0.5f : 1), at, px, p.w(), p.h(), 0, p.h(), 0, 0, 1);
            }
        }
    }

    // ───────────── fire and particles ─────────────

    /** How far down a fire with this style is pushed, as a share of a block (0 = as in the game). */
    public static float sunk(Styles208.Spec spec) {
        return spec == null ? 0 : (100 - spec.extra()) / 100f * 0.8f;
    }

    /** The rows of every frame (h high) moved down by {@link #sunk}: nothing comes in from above. */
    public static int[] lower(int[] px, int rowW, int h, float sunk) {
        int by = Math.round(h * sunk);
        if (by <= 0) return px;
        int[] out = new int[px.length];
        for (int y = 0; y < px.length / rowW; y++) {
            int in = y % h - by;
            if (in >= 0) System.arraycopy(px, (y - by) * rowW, out, y * rowW, rowW);
            else for (int x = 0; x < rowW; x++) out[y * rowW + x] = px[y * rowW + x] & 0xFFFFFF; // (the colour stays: smooth edges take it in)
        }
        return out;
    }

    private void fire(Styles208Things.Thing thing, Styles208Things.Paint shown, Styles208.Spec spec, float time) {
        Platform.Picture p = shown == null ? null : textures.picture(shown.id());
        if (p == null) return;
        int[] px = lower(painted(thing, shown, spec, p, time), p.w(), p.h(), sunk(spec));
        float[] sheet = {0, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 1.3f, 0, 1, 0, 0, 0, 1, 0, 1.3f, 0, 0, 0, 0, 0, 1};
        // as the game stands it on a block: four sheets leaning in and two crossed in the middle
        for (int i = 0; i < 6; i++) {
            Styles208Stage.identity(at);
            Cosmetics.translate(at, 0, -0.62f, 0);
            Cosmetics.rotate(at, 0, (float) Math.toRadians(i < 4 ? i * 90 : i == 4 ? 45 : 135), 0);
            Cosmetics.translate(at, -0.5f, 0, i < 4 ? 0.48f : 0);
            if (i < 4) Cosmetics.rotate(at, (float) Math.toRadians(-12), 0, 0);
            stage.quads(sheet, at, px, p.w(), p.h(), 0, p.h(), 1, 0, 1);
        }
    }

    private static final float[] SPARK = {-0.5f, -0.5f, 0, 0, 1, 0, 0, 1, 0.5f, -0.5f, 0, 1, 1, 0, 0, 1, 0.5f, 0.5f, 0, 1, 0, 0, 0, 1, -0.5f, 0.5f, 0, 0, 0, 0, 0, 1};

    private void sparks(Styles208Things.Thing thing, Styles208.Spec spec, float time, boolean little) {
        String kind = thing.id();
        int many = little ? 8 : kind.equals("p_boom") ? 16 : 60;
        float size = spec == null ? 1 : spec.size() / 100f;
        for (int i = 0; i < many; i++) {
            float a = random(i, 1), b = random(i, 2), c = random(i, 3), life = (time * (0.45f + 0.30f * c) + a) % 1, x, y, z, scale;
            if (little) life = 0.25f + 0.35f * a;
            double turn = little ? i * Math.PI * 2 / 7 : b * Math.PI * 2;
            String picture;
            int color;
            float out = (0.12f + 0.88f * (float) Math.sqrt(life)) * (0.45f + 0.55f * c);
            if (kind.equals("p_boom")) {
                picture = "particle/explosion_" + Math.min(15, (int) (life * 16));
                scale = (little ? 0.62f : 0.50f) * size;
                int grey = 150 + (int) (100 * c);
                color = grey << 16 | grey << 8 | grey;
                y = (random(i, 4) - 0.5f) * 0.55f;
                out = 0.10f + 0.34f * random(i, 5);
            } else if (kind.equals("p_totem")) {
                picture = "particle/glitter_" + Math.max(0, 7 - (int) (life * 8));
                scale = (little ? 0.24f : 0.12f) * size;
                color = c < 0.25f ? 0xE8F23C : 0x6BE04A;
                y = -0.25f + life * 1.5f - 1.1f * life * life + (random(i, 4) - 0.5f) * 0.4f;
                out *= 0.85f;
            } else {
                picture = c < 0.55f ? "particle/critical_hit" : "particle/enchanted_hit";
                scale = (little ? 0.26f : 0.15f * (1 - 0.4f * life)) * size;
                color = c < 0.55f ? 0xD9C9A0 : 0x5AD4D9;
                y = 0.10f + life * 0.9f - 1.3f * life * life + (random(i, 4) - 0.5f) * 0.5f;
                out *= 0.8f;
            }
            x = (float) Math.cos(turn) * out;
            z = (float) Math.sin(turn) * out;
            if (little) {
                // a little star of specks, flat to the eye
                float r = i == 7 ? 0 : 0.30f + 0.06f * c;
                x = (float) Math.cos(turn) * r;
                y = (float) Math.sin(turn) * r;
                z = 0;
            }
            Platform.Picture p = textures.picture(picture);
            if (p == null) continue;
            int own = spec == null ? -1 : Styles208Paint.speck(spec, a);
            if (own >= 0) color = own;
            Styles208Stage.identity(at);
            if (little) {
                Cosmetics.rotate(at, 0, -yaw, 0);
                Cosmetics.rotate(at, -pitch, 0, 0);
                Cosmetics.translate(at, x, y, z);
            } else {
                // each speck faces the eye, wherever the stage is turned
                Cosmetics.translate(at, x, y, z);
                Cosmetics.rotate(at, 0, -yaw, 0);
                Cosmetics.rotate(at, -pitch, 0, 0);
            }
            Cosmetics.scale(at, scale, scale, 1);
            stage.quads(SPARK, at, colored(p, color), p.w(), p.h(), 0, p.h(), 1, 0, life > 0.8f && !kind.equals("p_boom") ? (1 - life) * 5 : 1);
        }
    }

    /** A particle's white picture in a colour, as the game multiplies them. */
    private static int[] colored(Platform.Picture p, int color) {
        int n = p.w() * p.h();
        int[] out = new int[n], in = p.levels()[0];
        for (int i = 0; i < n; i++) {
            int c = in[i];
            out[i] = c & 0xFF000000 | (c >> 16 & 255) * (color >> 16 & 255) / 255 << 16 | (c >> 8 & 255) * (color >> 8 & 255) / 255 << 8 | (c & 255) * (color & 255) / 255;
        }
        return out;
    }

    private static float random(int i, int seed) {
        int n = i * 374761393 + seed * 668265263;
        n = (n ^ n >>> 13) * 1274126177;
        return ((n ^ n >>> 16) & 0xFFFF) / 65536f;
    }

    // ───────────── being hit, a hitbox ─────────────

    /** The figure as it flashes when it is hit: tint – the colour and, in its alpha, how strong. It is hit again and again. */
    public int[] hit(int w, int h, float yaw, float pitch, float time, int tint) {
        fresh();
        stage.begin(w, h, yaw, pitch, Math.min(w, h) * 0.41f);
        float beat = time % 1.4f;
        body(0.35f * (float) Math.sin(time * 4) * (beat < 0.6f ? 0.6f : 0.15f), beat < 0.62f ? tint : 0);
        return stage.finish(tint & 0xFFFFFF, beat < 0.62f ? 0.35f * (1 - beat / 0.62f) : 0, Math.round(Math.min(w, h) * 0.15f));
    }

    /** The figure in its hitbox: the colour of the lines, how wide they are (1 = as in the game) and whether only the corners are drawn. */
    public int[] box(int w, int h, float yaw, float pitch, int color, float width, boolean corners, boolean look) {
        fresh();
        stage.begin(w, h, yaw, pitch, Math.min(w, h) * 0.39f);
        body(0.12f, 0);
        // the game's own size of a player's box – 0.6 × 1.8 blocks – round this figure, which stands two blocks tall
        float r = 0.33f, top = 1.0f, low = -1.0f, t = 0.008f + 0.006f * width;
        int[] px = {color | 0xFF000000};
        for (int e = 0; e < 12; e++) {
            int axis = e / 4, a = (e & 1) == 0 ? -1 : 1, b = (e & 2) == 0 ? -1 : 1;
            float x = axis == 0 ? 0 : a * r, y = axis == 1 ? (top + low) / 2 : axis == 0 ? (a < 0 ? low : top) : (b < 0 ? low : top), z = axis == 2 ? 0 : b * r;
            float len = axis == 1 ? (top - low) / 2 : r;
            for (int part = 0; part < (corners ? 2 : 1); part++) {
                float half = corners ? len * 0.24f : len, off = corners ? (part == 0 ? -1 : 1) * (len - half) : 0;
                line(x + (axis == 0 ? off : 0), y + (axis == 1 ? off : 0), z + (axis == 2 ? off : 0), axis == 0 ? half + t : t, axis == 1 ? half + t : t, axis == 2 ? half + t : t, px);
            }
        }
        if (look) line(0, 0.72f, r + 0.3f, t * 0.8f, t * 0.8f, 0.3f, new int[] {0xFF5A7BFF});
        return stage.finish(color & 0xFFFFFF, 0.25f, Math.round(Math.min(w, h) * 0.12f));
    }

    private void line(float x, float y, float z, float hx, float hy, float hz, int[] px) {
        float[] cube = shapes.computeIfAbsent("cube1", k -> cube());
        Styles208Stage.identity(at);
        Cosmetics.translate(at, x - hx, y - hy, z - hz);
        Cosmetics.scale(at, hx * 2, hy * 2, hz * 2);
        stage.quads(cube, at, px, 1, 1, 0, 1, 1, 0, 1);
    }
}
