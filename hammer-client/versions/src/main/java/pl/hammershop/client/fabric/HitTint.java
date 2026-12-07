package pl.hammershop.client.fabric;

import com.mojang.blaze3d.platform.NativeImage;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.OverlayTexture;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.fabric.mixin.OverlayTextureAccessor;
//#if MC >= 26.4
import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.renderpearl.api.GpuFormat;
import com.mojang.renderpearl.api.device.GpuDevice;
import com.mojang.renderpearl.api.textures.GpuTexture;
import com.mojang.renderpearl.api.textures.GpuTextureView;
//#else
import net.minecraft.client.renderer.texture.DynamicTexture;
//#endif

/**
 * The colour an entity flashes when it is hit (Visuals.HitColor). The game keeps it in the upper half of a small 16×16
 * texture made once at start (OverlayTexture: red, 70 %); this rewrites that half when the setting changes – checked
 * every tick, written only on a change. From 26.4 the game closes that texture once it is filled, so a change puts a
 * new texture of the same kind in its place (the old one is closed a second later, when no frame uses it any more).
 */
public final class HitTint {
    /** The game's own: red at 70 %. */
    private static final int VANILLA = 0xB2FF0000;
    private static int applied = VANILLA;
    private static boolean broken;

    private HitTint() {
    }

    public static void refresh() {
        //#if MC >= 26.4
        retire();
        //#endif
        if (broken) return;
        int want = Hammer.hitTint(VANILLA);
        if (want == applied) return;
        Minecraft mc = Minecraft.getInstance();
        if (mc == null || mc.gameRenderer == null) return;
        try {
            write(mc.gameRenderer.overlayTexture(), want);
            applied = want;
        } catch (Throwable t) {
            broken = true; // never again this session – the game keeps its red
            Log.warn("Kolor uderzenia: nie udało się zmienić tekstury", t);
        }
    }

    //#if MC >= 26.4
    /** The view this replaced and when (ticks) it may be closed. */
    private static GpuTextureView retired;
    private static int retireIn;

    private static void retire() {
        if (retired != null && --retireIn <= 0) {
            retired.close();
            retired = null;
        }
    }

    private static void write(OverlayTexture overlay, int tint) {
        OverlayTextureAccessor access = (OverlayTextureAccessor) overlay;
        GpuDevice device = RenderSystem.getDevice();
        // the same texture the game makes: 16×16 RGBA, copied into and sampled
        GpuTexture texture = device.createTexture(() -> "Hammer hit colour", GpuTexture.USAGE_COPY_DST | GpuTexture.USAGE_TEXTURE_BINDING, GpuFormat.RGBA8_UNORM, 16, 16, 1, 1);
        GpuTextureView view;
        try (NativeImage image = new NativeImage(16, 16, false)) {
            view = device.createTextureView(texture);
            for (int y = 0; y < 16; y++) {
                for (int x = 0; x < 16; x++) {
                    // the lower half is the game's white "flash" ramp, written again as it was
                    image.setPixel(x, y, y < 8 ? tint : ((int) ((1.0F - x / 15.0F * 0.75F) * 255.0F) << 24) | 0xFFFFFF);
                }
            }
            image.writeToGpuTexture(device.createCommandEncoder(), texture);
        } finally {
            texture.close(); // the view keeps it, as in the game
        }
        GpuTextureView old = access.hammerTextureView();
        access.hammerSetTextureView(view);
        if (retired != null) retired.close();
        retired = old;
        retireIn = 20;
    }
    //#else
    private static void write(OverlayTexture overlay, int tint) {
        DynamicTexture texture = ((OverlayTextureAccessor) overlay).hammerTexture();
        NativeImage image = texture.getPixels();
        if (image == null) return;
        for (int y = 0; y < 8; y++) {
            for (int x = 0; x < 16; x++) {
                //#if MC >= 1.21.2
                image.setPixel(x, y, tint);
                //#else
                image.setPixelRGBA(x, y, (tint & 0xFF00FF00) | ((tint >> 16) & 0xFF) | ((tint & 0xFF) << 16)); // ABGR
                //#endif
            }
        }
        texture.upload();
    }
    //#endif
}
