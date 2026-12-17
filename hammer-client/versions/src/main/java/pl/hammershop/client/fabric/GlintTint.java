package pl.hammershop.client.fabric;

import com.mojang.blaze3d.platform.NativeImage;
import net.minecraft.client.Minecraft;
import net.minecraft.resources.Identifier;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Log;

/**
 * Hammer+ glint colour (Visuals.GlintColor): the game's two glint pictures (items and armour) are painted again in the
 * chosen colour, straight into the textures the game already has – their wrapping and filtering stay as they are. The
 * pictures come from the resource packs; a resource reload brings the game's own back, so while a colour is on they are
 * painted again every few seconds (and on every step of the rainbow). Off: the game's own pixels go back once.
 */
public final class GlintTint {
    private static final String[] PATHS = {
        "textures/misc/enchanted_glint_item.png",
        //#if MC >= 1.21.5
        "textures/misc/enchanted_glint_armor.png",
        //#else
        "textures/misc/enchanted_glint_entity.png",
        //#endif
    };
    static final int REPAINT = 100; // ticks: after a resource reload the colour is back within 5 s
    static final int REREAD = 600; // ticks: the pack's pictures are read again (another resource pack)

    private static int[][] pixels; // the game's own pictures, ARGB
    private static int[][] sizes;
    private static int applied; // 0 = the game's own
    private static int age;
    private static int readAge;
    private static boolean broken;

    private GlintTint() {
    }

    public static void refresh() {
        if (broken) return;
        int want = Hammer.glintColor();
        age++;
        readAge++;
        if (want == applied && (want == 0 || age < REPAINT)) return;
        Minecraft mc = Minecraft.getInstance();
        if (mc == null || mc.getTextureManager() == null || mc.getResourceManager() == null) return;
        try {
            if (pixels == null || readAge >= REREAD) read(mc);
            for (int i = 0; i < PATHS.length; i++) {
                if (pixels[i] == null) continue;
                write(mc, Identifier.withDefaultNamespace(PATHS[i]), want == 0 ? pixels[i] : tinted(pixels[i], want), sizes[i][0], sizes[i][1]);
            }
            applied = want;
            age = 0;
        } catch (Throwable t) {
            broken = true; // never again this session – the game keeps its purple
            Log.warn("Kolor połysku: nie udało się zmienić tekstury", t);
        }
    }

    /** The picture again with every pixel's brightness in `rgb` (the glint is drawn added on top, so dark = clear). */
    static int[] tinted(int[] argb, int rgb) {
        int r = rgb >> 16 & 0xFF, g = rgb >> 8 & 0xFF, b = rgb & 0xFF;
        int[] out = new int[argb.length];
        for (int i = 0; i < argb.length; i++) {
            int p = argb[i];
            int v = Math.max(p >> 16 & 0xFF, Math.max(p >> 8 & 0xFF, p & 0xFF));
            // a little brighter than plain: the game's purple is light, a plain colour would look dimmer
            int k = Math.min(255, v * 5 / 4);
            out[i] = (p & 0xFF000000) | (r * k / 255) << 16 | (g * k / 255) << 8 | (b * k / 255);
        }
        return out;
    }

    private static void read(Minecraft mc) throws java.io.IOException {
        int[][] all = new int[PATHS.length][];
        int[][] size = new int[PATHS.length][];
        for (int i = 0; i < PATHS.length; i++) {
            //#if MC >= 1.19
            var res = mc.getResourceManager().getResource(Identifier.withDefaultNamespace(PATHS[i]));
            if (res.isEmpty()) continue;
            try (java.io.InputStream in = res.get().open(); NativeImage image = NativeImage.read(in)) {
            //#else
            net.minecraft.server.packs.resources.Resource res;
            try {
                res = mc.getResourceManager().getResource(Identifier.withDefaultNamespace(PATHS[i]));
            } catch (java.io.FileNotFoundException missing) {
                continue;
            }
            try (res; java.io.InputStream in = res.getInputStream(); NativeImage image = NativeImage.read(in)) {
            //#endif
                int w = image.getWidth(), h = image.getHeight();
                if (w < 1 || h < 1 || w > 1024 || h > 1024) continue;
                int[] p = new int[w * h];
                for (int y = 0; y < h; y++) {
                    for (int x = 0; x < w; x++) p[y * w + x] = get(image, x, y);
                }
                all[i] = p;
                size[i] = new int[] {w, h};
            }
        }
        pixels = all;
        sizes = size;
        readAge = 0;
    }

    private static int get(NativeImage image, int x, int y) {
        //#if MC >= 1.21.2
        return image.getPixel(x, y);
        //#else
        int abgr = image.getPixelRGBA(x, y);
        return (abgr & 0xFF00FF00) | (abgr >> 16 & 0xFF) | (abgr & 0xFF) << 16;
        //#endif
    }

    private static void write(Minecraft mc, Identifier id, int[] argb, int w, int h) {
        try (NativeImage image = new NativeImage(w, h, false)) {
            for (int y = 0; y < h; y++) {
                for (int x = 0; x < w; x++) {
                    int c = argb[y * w + x];
                    //#if MC >= 1.21.2
                    image.setPixel(x, y, c);
                    //#else
                    image.setPixelRGBA(x, y, (c & 0xFF00FF00) | (c >> 16 & 0xFF) | (c & 0xFF) << 16);
                    //#endif
                }
            }
            //#if MC >= 26.4
            var texture = mc.getTextureManager().getTexture(id).textureView().texture();
            if (texture.getWidth(0) != w || texture.getHeight(0) != h) return;
            image.writeToGpuTexture(com.mojang.blaze3d.systems.RenderSystem.getDevice().createCommandEncoder(), texture);
            //#elif MC >= 1.21.5
            var texture = mc.getTextureManager().getTexture(id).getTexture();
            if (texture.getWidth(0) != w || texture.getHeight(0) != h) return;
            com.mojang.blaze3d.systems.RenderSystem.getDevice().createCommandEncoder().writeToTexture(texture, image);
            //#elif MC >= 1.21.4
            mc.getTextureManager().getTexture(id).bind();
            image.upload(0, 0, 0, 0, 0, w, h, false);
            //#else
            mc.getTextureManager().getTexture(id).bind();
            image.upload(0, 0, 0, 0, 0, w, h, true, false, false, false); // blur as the glint draws, repeat, no mipmaps
            //#endif
        }
    }
}
