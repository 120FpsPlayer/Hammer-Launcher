package pl.hammershop.client.fabric;

import com.mojang.blaze3d.platform.NativeImage;
import java.util.HashMap;
import java.util.Map;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.ui.IconTint;

/**
 * Icons of servers and worlds as textures our screens can draw. Each picture is handed to the game once; its colour
 * is told to {@link IconTint} for the glow round it.
 */
final class Icons {
    /** Pictures already handed to the game: name → drawable (a broken picture is remembered as not). */
    private static final Map<String, Boolean> KNOWN = new HashMap<>();

    private Icons() {
    }

    /** A 64 × 64 PNG (what the game itself takes as an icon) as a texture under `folder`, or null. */
    static String texture(String folder, byte[] png) {
        // a PNG says its size in its first chunk
        if (png == null || png.length < 24 || png[1] != 'P' || png[2] != 'N' || png[3] != 'G' || size(png, 16) != 64 || size(png, 20) != 64) return null;
        String name = folder + "/" + Integer.toHexString(java.util.Arrays.hashCode(png)) + Integer.toHexString(png.length);
        Boolean known = KNOWN.get(name);
        if (known == null) {
            boolean ok = false;
            try {
                ok = FabricPlatform.image(name, new java.io.ByteArrayInputStream(png)) != null;
                if (ok) learn(name, png);
            } catch (Exception e) {
                Log.warn("Ikona się nie wczytała", e);
            }
            KNOWN.put(name, known = ok);
        }
        return known ? name : null;
    }

    private static void learn(String name, byte[] png) {
        try (NativeImage image = NativeImage.read(new java.io.ByteArrayInputStream(png))) {
            int w = image.getWidth(), h = image.getHeight();
            int[] argb = new int[w * h];
            for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) argb[y * w + x] = pixel(image, x, y);
            IconTint.learn(name, argb);
        } catch (Exception e) {
            // no colour for this one: the screens use the accent colour
        }
    }

    private static int pixel(NativeImage image, int x, int y) {
        //#if MC >= 1.21.2
        return image.getPixel(x, y);
        //#else
        int abgr = image.getPixelRGBA(x, y);
        return (abgr & 0xFF00FF00) | (abgr >> 16 & 0xFF) | (abgr & 0xFF) << 16;
        //#endif
    }

    private static int size(byte[] png, int at) {
        return (png[at] & 0xFF) << 24 | (png[at + 1] & 0xFF) << 16 | (png[at + 2] & 0xFF) << 8 | (png[at + 3] & 0xFF);
    }
}
