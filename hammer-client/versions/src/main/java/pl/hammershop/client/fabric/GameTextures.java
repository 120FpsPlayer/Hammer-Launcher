package pl.hammershop.client.fabric;

import com.mojang.blaze3d.platform.NativeImage;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.TextureAtlas;
import net.minecraft.client.renderer.texture.TextureAtlasSprite;
import net.minecraft.resources.Identifier;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.fabric.mixin.SpriteImagesAccessor;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/**
 * The game's own pictures for „Kuźnia stylów” ({@link Platform.Textures}). Blocks, items and shields lie together on big
 * sheets (atlases); the game keeps every picture of a sheet in memory too – with its smaller copies and all frames of an
 * animated one – so those are painted over there and put onto the sheet at their place: the very pixels change, no model,
 * no chunk and no pack is loaded again, and an animated picture goes on moving by itself. Armour, crystals and arrows are
 * single textures: those are read from the packs and filled again, as the glint colour does it ({@link GlintTint}).
 */
public final class GameTextures implements Platform.Textures {
    /** The game loads its pictures anew when the player changes the resource packs: seen by these two being other objects. */
    private static final String[] PROBES = {"block/stone", "item/diamond_sword"};
    private final Object[] seen = new Object[PROBES.length];
    private int generation;
    /** What the game loaded under a name (null: nothing) – read once, before anything is painted over it. */
    private final Map<String, Platform.Picture> pictures = new HashMap<>();
    /** At most so many pixels of originals are kept (a pack of very big pictures: the rest is left as it is). */
    private static final int MOST = 24_000_000;
    private int kept;

    @Override
    public int generation() {
        boolean changed = false;
        for (int i = 0; i < PROBES.length; i++) {
            Object now = images(sprite(PROBES[i]));
            if (now != seen[i]) {
                seen[i] = now;
                changed = true;
            }
        }
        if (changed) {
            generation++;
            pictures.clear();
            kept = 0;
        }
        return generation;
    }

    /** The memory pictures of a sprite are the ones of this load of the game's packs (for {@link #generation}). */
    private static Object images(TextureAtlasSprite s) {
        //#if MC >= 1.19.3
        return s == null ? null : s.contents();
        //#else
        return s;
        //#endif
    }

    // ───────────── on a sheet ─────────────

    /** A name without a namespace is the game's own; the item skins' have ours („hammerclient:item/sword_fire”). */
    private static Identifier name(String id) {
        int c = id.indexOf(':');
        return c < 0 ? Identifier.withDefaultNamespace(id) : Identifier.fromNamespaceAndPath(id.substring(0, c), id.substring(c + 1));
    }

    /** The picture of this name on one of the game's sheets, or null. */
    private static TextureAtlasSprite sprite(String full) {
        Identifier name = name(full);
        String id = name.getPath();
        if (id.startsWith("block/")) return on(0, name);
        if (id.startsWith("item/")) {
            //#if MC >= 1.21.11
            TextureAtlasSprite s = on(1, name);
            return s != null ? s : on(0, name);
            //#else
            return on(0, name);
            //#endif
        }
        return id.startsWith("entity/shield") ? on(2, name) : null;
    }

    private static TextureAtlas sheet(int which) {
        Minecraft mc = Minecraft.getInstance();
        //#if MC >= 1.21.11
        return mc.getAtlasManager().getAtlasOrThrow(which == 0 ? net.minecraft.data.AtlasIds.BLOCKS : which == 1 ? net.minecraft.data.AtlasIds.ITEMS : net.minecraft.data.AtlasIds.SHIELD_PATTERNS);
        //#elif MC >= 1.21.9
        return mc.getAtlasManager().getAtlasOrThrow(which == 2 ? net.minecraft.data.AtlasIds.SHIELD_PATTERNS : net.minecraft.data.AtlasIds.BLOCKS);
        //#else
        return mc.getModelManager().getAtlas(Identifier.withDefaultNamespace(which == 2 ? "textures/atlas/shield_patterns.png" : "textures/atlas/blocks.png"));
        //#endif
    }

    private static TextureAtlasSprite on(int which, Identifier name) {
        try {
            TextureAtlas sheet = sheet(which);
            TextureAtlasSprite s = sheet == null ? null : sheet.getSprite(name);
            // (what is not there comes back as the pink and black one)
            //#if MC >= 1.19.3
            return s != null && s.contents().name().equals(name) ? s : null;
            //#else
            return s != null && s.getName().equals(name) ? s : null;
            //#endif
        } catch (RuntimeException e) {
            return null; // the sheet is not there yet
        }
    }

    private static NativeImage[] memory(TextureAtlasSprite s) {
        //#if MC >= 1.19.3
        return ((SpriteImagesAccessor) s.contents()).hammerImages();
        //#else
        return ((SpriteImagesAccessor) s).hammerImages();
        //#endif
    }

    private static int width(TextureAtlasSprite s) {
        //#if MC >= 1.19.3
        return s.contents().width();
        //#else
        return s.getWidth();
        //#endif
    }

    private static int height(TextureAtlasSprite s) {
        //#if MC >= 1.19.3
        return s.contents().height();
        //#else
        return s.getHeight();
        //#endif
    }

    // ───────────── Platform.Textures ─────────────

    @Override
    public Platform.Picture picture(String id) {
        if (pictures.containsKey(id)) return pictures.get(id);
        Platform.Picture p = null;
        try {
            TextureAtlasSprite s = sprite(id);
            if (s != null) {
                NativeImage[] images = memory(s);
                int[][] levels = new int[images.length][];
                if (kept + images[0].getWidth() * images[0].getHeight() < MOST) {
                    for (int i = 0; i < images.length; i++) levels[i] = read(images[i]);
                    p = new Platform.Picture(width(s), height(s), images[0].getWidth(), levels);
                    kept += levels[0].length * 4 / 3;
                }
            } else {
                Identifier name = name(id);
                Platform.Raw raw = file(name.getNamespace() + ":textures/" + name.getPath() + ".png");
                if (raw != null && raw.argb().length <= 1 << 20) p = new Platform.Picture(raw.w(), raw.h() > raw.w() && raw.h() % raw.w() == 0 && id.startsWith("particle/") ? raw.w() : raw.h(), raw.w(), new int[][] {raw.argb()});
            }
        } catch (RuntimeException e) {
            Log.warn("Kuźnia stylów: nie udało się odczytać obrazka " + id, e);
        }
        pictures.put(id, p);
        return p;
    }

    private static int[] read(NativeImage image) {
        int w = image.getWidth(), h = image.getHeight();
        int[] out = new int[w * h];
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) out[y * w + x] = pixel(image, x, y);
        return out;
    }

    private static int pixel(NativeImage image, int x, int y) {
        //#if MC >= 1.21.2
        return image.getPixel(x, y);
        //#else
        int abgr = image.getPixelRGBA(x, y);
        return abgr & 0xFF00FF00 | abgr >> 16 & 0xFF | (abgr & 0xFF) << 16;
        //#endif
    }

    static void pixel(NativeImage image, int x, int y, int argb) {
        //#if MC >= 1.21.2
        image.setPixel(x, y, argb);
        //#else
        image.setPixelRGBA(x, y, argb & 0xFF00FF00 | argb >> 16 & 0xFF | (argb & 0xFF) << 16);
        //#endif
    }

    @Override
    public boolean paint(String id, int[][] levels) {
        Platform.Picture own = picture(id);
        if (own == null) return false;
        int[][] show = levels == null ? own.levels() : levels;
        TextureAtlasSprite s = sprite(id);
        if (s == null) return id.indexOf(':') < 0 && single(Identifier.withDefaultNamespace("textures/" + id + ".png"), show[0], own.rowW(), own.height());
        NativeImage[] images = memory(s);
        for (int i = 0; i < images.length && i < show.length; i++) {
            int w = images[i].getWidth(), h = images[i].getHeight();
            if (show[i].length != w * h) return false;
            for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) pixel(images[i], x, y, show[i][y * w + x]);
        }
        boolean moves = own.height() > own.h() || own.rowW() > own.w();
        put(s, images, own, moves);
        repainted = true;
        return true;
    }

    private static boolean repainted;

    /** Pictures of items or blocks have been painted since this was asked last (GuiItemsMixin). */
    public static boolean repainted() {
        boolean was = repainted;
        repainted = false;
        return was;
    }

    /** The painted pictures of a sprite onto its sheet. An animated one is put there frame by frame by the game itself. */
    private static void put(TextureAtlasSprite s, NativeImage[] images, Platform.Picture own, boolean moves) {
        //#if MC >= 1.21.11
        // (from 1.21.11 on every frame is a texture of its own that the game copies onto the sheet)
        if (moves) {
            it.unimi.dsi.fastutil.ints.Int2ObjectMap<?> frames = SPRITE_FRAMES.get(s.contents()) == null ? null : ((pl.hammershop.client.fabric.mixin.SpriteFramesAccessor) SPRITE_FRAMES.get(s.contents())).hammerFrames();
            if (frames != null) {
                for (it.unimi.dsi.fastutil.ints.Int2ObjectMap.Entry<?> e : frames.int2ObjectEntrySet()) {
                    int perRow = Math.max(1, own.rowW() / own.w()), fx = e.getIntKey() % perRow * own.w(), fy = e.getIntKey() / perRow * own.h();
                    //#if MC >= 26.3
                    var texture = ((com.mojang.renderpearl.api.textures.GpuTextureView) e.getValue()).texture();
                    //#else
                    var texture = ((com.mojang.blaze3d.textures.GpuTextureView) e.getValue()).texture();
                    //#endif
                    for (int level = 0; level < images.length; level++) {
                        int w = own.w() >> level, h = own.h() >> level;
                        if (w < 1 || h < 1) break;
                        copy(texture, images[level], level, fx >> level, fy >> level, w, h, 0, 0, w, h);
                    }
                }
                if (!Hammer.freezeTextures()) return;
            }
        }
        // the picture and the border round it that repeats its edge (so nothing of the neighbours is smoothed into it)
        int pad = ((pl.hammershop.client.fabric.mixin.SpritePlaceAccessor) s).hammerPadding();
        TextureAtlas sheet = sheet(s.atlasLocation());
        if (sheet == null) return;
        //#if MC >= 26.4
        var texture = sheet.getTexture().texture();
        //#else
        var texture = sheet.getTexture();
        //#endif
        for (int level = 0; level < images.length; level++) {
            int w = own.w() + 2 * pad >> level, h = own.h() + 2 * pad >> level;
            if (w < 1 || h < 1 || level >= texture.getMipLevels()) break;
            copy(texture, images[level], level, 0, 0, Math.max(1, own.w() >> level), Math.max(1, own.h() >> level), s.getX() >> level, s.getY() >> level, w, h);
        }
        //#else
        if (moves && !Hammer.freezeTextures()) return; // (its next frame is on the sheet within a tick or a few)
        var sheet = Minecraft.getInstance().getTextureManager().getTexture(where(s));
        //#if MC >= 1.21.5
        s.uploadFirstFrame(sheet.getTexture());
        //#else
        sheet.bind();
        s.uploadFirstFrame();
        //#endif
        //#endif
    }

    //#if MC >= 1.21.11
    /** What moves the frames of an animated picture (SpriteFramesMixin remembers it when the game makes it). */
    static final Map<Object, Object> SPRITE_FRAMES = java.util.Collections.synchronizedMap(new java.util.WeakHashMap<>());

    public static void framesOf(Object contents, Object state) {
        if (state != null) SPRITE_FRAMES.put(contents, state);
    }

    private static TextureAtlas sheet(Identifier location) {
        for (int i = 0; i < 3; i++) {
            TextureAtlas a = sheet(i);
            if (a != null && a.location().equals(location)) return a;
        }
        return null;
    }

    /** Part (sx, sy, sw × sh) of an image into (x, y, w × h) of a texture's level; what lies past the part's edge repeats the edge. */
    private static void copy(
            //#if MC >= 26.3
            com.mojang.renderpearl.api.textures.GpuTexture to,
            //#else
            com.mojang.blaze3d.textures.GpuTexture to,
            //#endif
            NativeImage from, int level, int sx, int sy, int sw, int sh, int x, int y, int w, int h) {
        int px = (w - sw) / 2, py = (h - sh) / 2;
        try (NativeImage part = new NativeImage(w, h, false)) {
            for (int j = 0; j < h; j++) {
                for (int i = 0; i < w; i++) {
                    int fx = Math.min(from.getWidth() - 1, sx + Math.max(0, Math.min(sw - 1, i - px))), fy = Math.min(from.getHeight() - 1, sy + Math.max(0, Math.min(sh - 1, j - py)));
                    part.setPixel(i, j, from.getPixel(fx, fy));
                }
            }
            //#if MC >= 26.4
            part.writeToGpuTexture(com.mojang.blaze3d.systems.RenderSystem.getDevice().createCommandEncoder(), to, level, 0, x, y);
            //#elif MC >= 26.2
            com.mojang.blaze3d.systems.RenderSystem.getDevice().createCommandEncoder().writeToTexture(to, part, level, 0, x, y);
            //#else
            com.mojang.blaze3d.systems.RenderSystem.getDevice().createCommandEncoder().writeToTexture(to, part, level, 0, x, y, w, h, 0, 0);
            //#endif
        }
    }
    //#else
    private static Identifier where(TextureAtlasSprite s) {
        //#if MC >= 1.19.3
        return s.atlasLocation();
        //#else
        return s.atlas().location();
        //#endif
    }
    //#endif

    // ───────────── a texture of its own ─────────────

    /** Fills one of the game's single textures (armour, a crystal, an arrow) again, when it has this size. */
    private static boolean single(Identifier id, int[] argb, int w, int h) {
        Minecraft mc = Minecraft.getInstance();
        try (NativeImage image = new NativeImage(w, h, false)) {
            for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) pixel(image, x, y, argb[y * w + x]);
            //#if MC >= 26.4
            var texture = mc.getTextureManager().getTexture(id).textureView().texture();
            if (texture.getWidth(0) != w || texture.getHeight(0) != h) return false;
            image.writeToGpuTexture(com.mojang.blaze3d.systems.RenderSystem.getDevice().createCommandEncoder(), texture);
            //#elif MC >= 1.21.5
            var texture = mc.getTextureManager().getTexture(id).getTexture();
            if (texture.getWidth(0) != w || texture.getHeight(0) != h) return false;
            com.mojang.blaze3d.systems.RenderSystem.getDevice().createCommandEncoder().writeToTexture(texture, image);
            //#elif MC >= 1.21.4
            mc.getTextureManager().getTexture(id).bind();
            image.upload(0, 0, 0, 0, 0, w, h, false);
            //#elif MC >= 1.17
            mc.getTextureManager().getTexture(id).bind();
            image.upload(0, 0, 0, 0, 0, w, h, false, false, false, false);
            //#else
            // (before 1.17 the texture is only there once something has been drawn with it: binding loads it)
            mc.getTextureManager().bind(id);
            image.upload(0, 0, 0, 0, 0, w, h, false, false, false, false);
            //#endif
            return true;
        }
    }

    // ───────────── files of the packs ─────────────

    private static InputStream open(String path) throws java.io.IOException {
        int c = path.indexOf(':');
        Identifier id = Identifier.fromNamespaceAndPath(path.substring(0, c), path.substring(c + 1));
        //#if MC >= 1.19
        var res = Minecraft.getInstance().getResourceManager().getResource(id);
        return res.isEmpty() ? null : res.get().open();
        //#else
        try {
            return Minecraft.getInstance().getResourceManager().getResource(id).getInputStream();
        } catch (java.io.FileNotFoundException missing) {
            return null;
        }
        //#endif
    }

    @Override
    public Platform.Raw file(String path) {
        try (InputStream in = open(path)) {
            return in == null ? null : decode(in);
        } catch (java.io.IOException | RuntimeException e) {
            return null;
        }
    }

    /** A PNG's pixels. */
    static Platform.Raw decode(InputStream in) throws java.io.IOException {
        try (NativeImage image = NativeImage.read(in)) {
            return new Platform.Raw(image.getWidth(), image.getHeight(), read(image));
        }
    }

    @Override
    public String text(String path) {
        try (InputStream in = open(path)) {
            return in == null ? null : new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (java.io.IOException | RuntimeException e) {
            return null;
        }
    }
}
