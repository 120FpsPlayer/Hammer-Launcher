package pl.hammershop.client.preview;

import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.Styles208Things;

import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Pictures for „Kuźnia stylów” in the tests, made up here – nothing of the game's: rock is grey noise, an ore the same
 * noise with marks of its own colour, an item a slanted shape with a see-through ground, a model filled all over. Models
 * and pictures of our own mod come from its files.
 */
public final class MadeTextures implements Platform.Textures {
    /** What was painted last over each picture (null after „the game's own again”) and how often anything was. */
    public final Map<String, int[][]> shown = new LinkedHashMap<>();
    public int paints;
    public int generation = 1;
    /** Names this „version” does not have. */
    public final java.util.Set<String> missing = new java.util.HashSet<>();
    private final Map<String, Platform.Picture> made = new HashMap<>();

    @Override
    public Platform.Picture picture(String id) {
        if (missing.contains(id)) return null;
        // (our own item skins: their real pictures)
        if (id.startsWith("hammerclient:")) return made.computeIfAbsent(id, k -> own(file("hammerclient:textures/" + k.substring(13) + ".png")));
        return made.computeIfAbsent(id, MadeTextures::make);
    }

    private static Platform.Picture own(Platform.Raw r) {
        return r == null ? null : new Platform.Picture(r.w(), r.h() > r.w() && r.h() % r.w() == 0 ? r.w() : r.h(), r.w(), new int[][] {r.argb()});
    }

    private static int noise(int x, int y, int k) {
        int h = x * 374761393 + y * 668265263 + k * 1274126177;
        h = (h ^ h >>> 13) * 1103515245;
        return (h ^ h >>> 16) & 255;
    }

    private static final java.util.Set<String> ROCKS = new java.util.HashSet<>();

    static {
        for (Styles208Things.Thing t : Styles208Things.things()) for (Styles208Things.Paint p : t.paints()) if (p.rock() != null) ROCKS.add(p.rock());
    }

    /** The ore's own marks: here and nowhere else its picture differs from the bare rock's. */
    public static boolean mark(int x, int y) {
        int dx = Math.floorMod(x, 8) - 4, dy = Math.floorMod(y + x / 8 * 3, 8) - 4;
        return dx * dx + dy * dy < 5;
    }

    private static Platform.Picture make(String id) {
        Styles208Things.Paint paint = null;
        for (Styles208Things.Thing t : Styles208Things.things()) for (Styles208Things.Paint p : t.paints()) if (p.id().equals(id)) paint = p;
        int size = 16, frames = id.startsWith("block/fire") ? 3 : 1;
        String rock = paint != null && paint.rock() != null ? paint.rock() : ROCKS.contains(id) ? id : null;
        int[][] levels = new int[paint != null && paint.layout() == Styles208Things.Layout.FACE ? 3 : 1][];
        int h = size * frames;
        int[] px = new int[size * h];
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < size; x++) {
                int c;
                if (rock != null) {
                    int g = 90 + noise(x, y, rock.hashCode()) / 5;
                    c = 0xFF000000 | g << 16 | g << 8 | g;
                    if (!id.equals(rock) && mark(x, y)) c = 0xFF000000 | (0x3050A0 ^ id.hashCode() & 0x7F7F7F);
                } else {
                    int v = 40 + noise(x, y, id.hashCode()) * 3 / 4;
                    c = 0xFF000000 | v << 16 | Math.min(255, v + 20) << 8 | Math.max(0, v - 10);
                    if (paint == null || paint.layout() == Styles208Things.Layout.ITEM) {
                        // a blade from the lower left to the upper right on a clear ground
                        int off = x + y - 15;
                        if (Math.abs(off) > 2) c = 0;
                    } else if (id.contains("glass") || id.contains("fire")) c = c & 0xFFFFFF | noise(x, y, 7) << 24;
                }
                px[y * size + x] = c;
            }
        }
        levels[0] = px;
        for (int l = 1; l < levels.length; l++) {
            int w = size >> l, lh = h >> l;
            levels[l] = new int[w * lh];
            for (int y = 0; y < lh; y++) for (int x = 0; x < w; x++) levels[l][y * w + x] = px[(y << l) * size + (x << l)];
        }
        return new Platform.Picture(size, h, size, levels);
    }

    @Override
    public boolean paint(String id, int[][] levels) {
        paints++;
        shown.put(id, levels);
        return true;
    }

    @Override
    public int generation() {
        return generation;
    }

    private static InputStream ours(String path) {
        return path.startsWith("hammerclient:") ? MadeTextures.class.getResourceAsStream("/assets/hammerclient/" + path.substring("hammerclient:".length())) : null;
    }

    @Override
    public Platform.Raw file(String path) {
        try (InputStream in = ours(path)) {
            if (in == null) return null;
            BufferedImage b = javax.imageio.ImageIO.read(in);
            int[] px = b.getRGB(0, 0, b.getWidth(), b.getHeight(), null, 0, b.getWidth());
            return new Platform.Raw(b.getWidth(), b.getHeight(), px);
        } catch (IOException e) {
            return null;
        }
    }

    /** The game's „held like a tool” with numbers of our own: a flat item, turned in the hand. */
    private static final String HELD = "{\"parent\":\"item/generated\",\"display\":{\"thirdperson_righthand\":{\"rotation\":[0,-80,50],\"translation\":[0,4,1],\"scale\":[0.8,0.8,0.8]},"
            + "\"firstperson_righthand\":{\"rotation\":[0,-85,20],\"translation\":[1,3,1],\"scale\":[0.7,0.7,0.7]}}}";

    @Override
    public String text(String path) {
        if (path.equals("minecraft:models/item/handheld.json") || path.equals("minecraft:models/item/handheld_rod.json") || path.equals("minecraft:models/item/bow.json")) return HELD;
        try (InputStream in = ours(path)) {
            return in == null ? null : new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return null;
        }
    }
}
