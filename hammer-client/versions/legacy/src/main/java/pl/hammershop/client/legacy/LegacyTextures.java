package pl.hammershop.client.legacy;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.texture.Sprite;
import net.minecraft.client.texture.SpriteAtlasTexture;
import net.minecraft.client.texture.TextureUtil;
import net.minecraft.util.Identifier;
import org.lwjgl.opengl.GL11;
import org.lwjgl.opengl.GL12;
import pl.hammershop.client.api.Platform;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.awt.image.IndexColorModel;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/**
 * The game's own pictures for „Kuźnia stylów” on 1.8.9 ({@link Platform.Textures}; the newer games: fabric/GameTextures).
 * Items and blocks lie on one sheet; what we painted is put onto it again at its place. Of the moving ones (fire) the game
 * keeps every frame in memory as plain numbers – those are painted over too. All others it forgets as soon as its models are
 * made, so they are read from the resource packs once more. The pictures had other names then ({@link #old}).
 */
final class LegacyTextures implements Platform.Textures {
    private final Map<String, Platform.Picture> pictures = new HashMap<>();
    private Object seen;
    private int generation;

    private static MinecraftClient mc() {
        return MinecraftClient.getInstance();
    }

    /** The name of 1.13 and newer → the one of this game (its folders were „items” and „blocks”, its woods and stones named the other way round). */
    static String old(String id) {
        if (id.startsWith("item/")) {
            String n = id.substring(5).replace("golden_", "gold_").replace("wooden_", "wood_");
            return "items/" + switch (n) {
                case "bow" -> "bow_standby";
                case "fishing_rod" -> "fishing_rod_uncast";
                default -> n;
            };
        }
        if (id.startsWith("block/")) {
            String n = id.substring(6);
            if (n.endsWith("_planks")) return "blocks/planks_" + tree(n.substring(0, n.length() - 7));
            if (n.endsWith("_log")) return n.startsWith("stripped_") ? id : "blocks/log_" + tree(n.substring(0, n.length() - 4));
            if (n.endsWith("_log_top")) return n.startsWith("stripped_") ? id : "blocks/log_" + tree(n.substring(0, n.length() - 8)) + "_top";
            if (n.endsWith("_wool")) return "blocks/wool_colored_" + (n.startsWith("light_gray") ? "silver" : n.substring(0, n.length() - 5));
            if (n.startsWith("polished_") && (n.endsWith("site") || n.endsWith("ite"))) return "blocks/stone_" + n.substring(9) + "_smooth";
            return "blocks/" + switch (n) {
                case "andesite", "diorite", "granite" -> "stone_" + n;
                case "mossy_cobblestone" -> "cobblestone_mossy";
                case "smooth_stone" -> "stone_slab_top";
                case "smooth_stone_slab_side" -> "stone_slab_side";
                case "stone_bricks" -> "stonebrick";
                case "mossy_stone_bricks" -> "stonebrick_mossy";
                case "cracked_stone_bricks" -> "stonebrick_cracked";
                case "chiseled_stone_bricks" -> "stonebrick_carved";
                case "nether_bricks" -> "nether_brick";
                case "nether_quartz_ore" -> "quartz_ore";
                case "sandstone" -> "sandstone_normal";
                case "chiseled_sandstone" -> "sandstone_carved";
                case "cut_sandstone" -> "sandstone_smooth";
                case "fire_0" -> "fire_layer_0";
                case "fire_1" -> "fire_layer_1";
                default -> n;
            };
        }
        return switch (id) {
            case "entity/projectiles/arrow" -> "entity/arrow";
            case "entity/end_crystal/end_crystal" -> "entity/endercrystal/endercrystal";
            case "entity/end_crystal/end_crystal_beam" -> "entity/endercrystal/endercrystal_beam";
            default -> id;
        };
    }

    private static String tree(String wood) {
        return wood.equals("dark_oak") ? "big_oak" : wood;
    }

    private static Sprite sprite(String id) {
        if (!id.startsWith("item/") && !id.startsWith("block/")) return null;
        SpriteAtlasTexture sheet = mc().getSpriteAtlasTexture();
        String name = "minecraft:" + old(id);
        Sprite s = sheet == null ? null : sheet.getSprite(name);
        return s != null && s.getName().equals(name) ? s : null;
    }

    /** The picture of a sprite the game keeps no frames of: from the resource packs, with the smaller copies the sheet has. */
    private Platform.Picture still(String id, Sprite s) {
        Platform.Raw r = file("minecraft:textures/" + id + ".png");
        if (r == null || r.w() != s.getWidth() || r.h() != s.getHeight()) return null;
        mc().getTextureManager().bindTexture(SpriteAtlasTexture.BLOCK_ATLAS_TEX);
        int smaller = GL11.glGetTexParameteri(GL11.GL_TEXTURE_2D, GL12.GL_TEXTURE_MAX_LEVEL);
        if (smaller < 0 || smaller > 12) smaller = 0; // (never set: a sheet without smaller copies)
        int[][] levels = new int[smaller + 1][];
        levels[0] = r.argb();
        return new Platform.Picture(r.w(), r.h(), r.w(), smaller == 0 ? levels : TextureUtil.method_7021(smaller, r.w(), levels));
    }

    @Override
    public int generation() {
        Object now = sprite("block/stone"); // (a new one with every sheet)
        if (now != seen) {
            seen = now;
            generation++;
            pictures.clear();
        }
        return generation;
    }

    @Override
    public Platform.Picture picture(String id) {
        if (pictures.containsKey(id)) return pictures.get(id);
        Platform.Picture p = null;
        try {
            Sprite s = sprite(id);
            if (s != null && s.getSize() == 0) p = still(id, s);
            else if (s != null) {
                // the frames one under the other, as the newer games keep them
                int n = s.getSize(), w = s.getWidth(), h = s.getHeight(), levels = s.method_5831(0).length;
                int[][] all = new int[levels][];
                int real = 0;
                for (int l = 0; l < levels; l++) {
                    int size = s.method_5831(0)[l] == null ? 0 : s.method_5831(0)[l].length;
                    if (size != Math.max(1, w >> l) * Math.max(1, h >> l)) break;
                    all[l] = new int[size * n];
                    for (int f = 0; f < n; f++) System.arraycopy(s.method_5831(f)[l], 0, all[l], f * size, size);
                    real = l + 1;
                }
                if (real > 0) p = new Platform.Picture(w, h, w, java.util.Arrays.copyOf(all, real));
            } else {
                Platform.Raw r = file("minecraft:textures/" + id + ".png");
                if (r != null) p = new Platform.Picture(r.w(), r.h(), r.w(), new int[][] {r.argb()});
            }
        } catch (RuntimeException e) {
            p = null;
        }
        pictures.put(id, p);
        return p;
    }

    @Override
    public boolean paint(String id, int[][] levels) {
        Platform.Picture own = picture(id);
        if (own == null) return false;
        int[][] show = levels == null ? own.levels() : levels;
        Sprite s = sprite(id);
        if (s == null) {
            BufferedImage image = new BufferedImage(own.w(), own.h(), BufferedImage.TYPE_INT_ARGB);
            image.setRGB(0, 0, own.w(), own.h(), show[0], 0, own.w());
            Identifier texture = new Identifier("minecraft", "textures/" + old(id) + ".png");
            mc().getTextureManager().bindTexture(texture);
            TextureUtil.method_5858(mc().getTextureManager().getTexture(texture).getGlId(), image);
            return true;
        }
        for (int l = 0; l < show.length; l++) {
            int size = Math.max(1, own.w() >> l) * Math.max(1, own.h() >> l);
            for (int f = 0; f < s.getSize(); f++) System.arraycopy(show[l], f * size, s.method_5831(f)[l], 0, size);
        }
        // (an animated one: its next frame comes by itself; the first one now, so the change shows at once)
        mc().getTextureManager().bindTexture(SpriteAtlasTexture.BLOCK_ATLAS_TEX);
        TextureUtil.method_7027(s.getSize() == 0 ? show : s.method_5831(0), s.getWidth(), s.getHeight(), s.getX(), s.getY(), false, false);
        return true;
    }

    private static InputStream open(String path) throws IOException {
        int c = path.indexOf(':');
        String p = path.substring(c + 1);
        if (path.startsWith("minecraft:textures/") && p.endsWith(".png")) p = "textures/" + old(p.substring(9, p.length() - 4)) + ".png";
        return mc().getResourceManager().getResource(new Identifier(path.substring(0, c), p)).getInputStream();
    }

    @Override
    public Platform.Raw file(String path) {
        try (InputStream in = open(path)) {
            BufferedImage b = ImageIO.read(in);
            if (b == null || b.getWidth() > 4096 || b.getHeight() > 4096) return null;
            int w = b.getWidth(), h = b.getHeight();
            int[] px = new int[w * h];
            if (b.getRaster().getNumBands() < 3 && !(b.getColorModel() instanceof IndexColorModel)) {
                // a grey picture: Java would lighten it on the way to colours
                boolean alpha = b.getRaster().getNumBands() == 2;
                int most = (1 << b.getRaster().getSampleModel().getSampleSize(0)) - 1;
                for (int i = 0; i < px.length; i++) {
                    int g = b.getRaster().getSample(i % w, i / w, 0) * 255 / most;
                    px[i] = (alpha ? b.getRaster().getSample(i % w, i / w, 1) * 255 / most : 255) << 24 | g << 16 | g << 8 | g;
                }
            } else b.getRGB(0, 0, w, h, px, 0, w);
            return new Platform.Raw(w, h, px);
        } catch (IOException | RuntimeException e) {
            return null;
        }
    }

    @Override
    public String text(String path) {
        try (InputStream in = open(path)) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException | RuntimeException e) {
            return null;
        }
    }
}
