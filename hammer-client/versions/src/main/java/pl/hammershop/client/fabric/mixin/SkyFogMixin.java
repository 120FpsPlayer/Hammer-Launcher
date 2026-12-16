package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.Camera;
import net.minecraft.client.multiplayer.ClientLevel;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import pl.hammershop.client.fabric.SkyRenderer;
import pl.hammershop.client.fabric.WorldLook;
//#if MC >= 1.21.2
import org.joml.Vector4f;
//#endif
//#if MC >= 26.1
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
//#elif MC >= 1.21.2
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
//#else
import com.mojang.blaze3d.systems.RenderSystem;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
//#endif

/**
 * Niebo: the fog, the far terrain and the empty space below the horizon take the colour of the sky's horizon where you
 * look ({@link SkyRenderer#fog}) instead of the game's blue – the world melts into a galaxy, a sunset or hellfire.
 * Under water, in lava and with blindness the game's own fog stays. Mgła: the player's own fog colour, as bright as
 * the game's would be (a white mist stays dark at night).
 */
//#if MC >= 1.21.6
@Mixin(net.minecraft.client.renderer.fog.FogRenderer.class)
//#else
@Mixin(net.minecraft.client.renderer.FogRenderer.class)
//#endif
public abstract class SkyFogMixin {
    //#if MC >= 26.1
    @Inject(method = "computeFogColor", at = @At("TAIL"))
    private void hammer$skyFog(Camera camera, float partialTick, ClientLevel level, int renderDistance, float darken, Vector4f out, CallbackInfo ci) {
        int c = SkyRenderer.fog(camera, rgb(out));
        if (c < 0) c = WorldLook.fogColor(camera, rgb(out));
        if (c >= 0) out.set((c >> 16 & 255) / 255f, (c >> 8 & 255) / 255f, (c & 255) / 255f, out.w);
    }
    //#elif MC >= 1.21.11
    @Inject(method = "computeFogColor", at = @At("RETURN"), cancellable = true)
    private void hammer$skyFog(Camera camera, float partialTick, ClientLevel level, int renderDistance, float darken, CallbackInfoReturnable<Vector4f> cir) {
        int c = SkyRenderer.fog(camera, rgb(cir.getReturnValue()));
        if (c < 0) c = WorldLook.fogColor(camera, rgb(cir.getReturnValue()));
        if (c >= 0) cir.setReturnValue(new Vector4f((c >> 16 & 255) / 255f, (c >> 8 & 255) / 255f, (c & 255) / 255f, cir.getReturnValue().w));
    }
    //#elif MC >= 1.21.6
    @Inject(method = "computeFogColor", at = @At("RETURN"), cancellable = true)
    private void hammer$skyFog(Camera camera, float partialTick, ClientLevel level, int renderDistance, float darken, boolean thick, CallbackInfoReturnable<Vector4f> cir) {
        int c = SkyRenderer.fog(camera, rgb(cir.getReturnValue()));
        if (c < 0) c = WorldLook.fogColor(camera, rgb(cir.getReturnValue()));
        if (c >= 0) cir.setReturnValue(new Vector4f((c >> 16 & 255) / 255f, (c >> 8 & 255) / 255f, (c & 255) / 255f, cir.getReturnValue().w));
    }
    //#elif MC >= 1.21.2
    @Inject(method = "computeFogColor", at = @At("RETURN"), cancellable = true)
    private static void hammer$skyFog(Camera camera, float partialTick, ClientLevel level, int renderDistance, float darken, CallbackInfoReturnable<Vector4f> cir) {
        int c = SkyRenderer.fog(camera, rgb(cir.getReturnValue()));
        if (c < 0) c = WorldLook.fogColor(camera, rgb(cir.getReturnValue()));
        if (c >= 0) cir.setReturnValue(new Vector4f((c >> 16 & 255) / 255f, (c >> 8 & 255) / 255f, (c & 255) / 255f, cir.getReturnValue().w));
    }
    //#else
    @Shadow
    private static float fogRed;
    @Shadow
    private static float fogGreen;
    @Shadow
    private static float fogBlue;

    @Inject(method = "setupColor", at = @At("TAIL"))
    private static void hammer$skyFog(Camera camera, float partialTick, ClientLevel level, int renderDistance, float darken, CallbackInfo ci) {
        int game = Math.min(255, Math.round(fogRed * 255)) << 16 | Math.min(255, Math.round(fogGreen * 255)) << 8 | Math.min(255, Math.round(fogBlue * 255));
        int c = SkyRenderer.fog(camera, game);
        if (c < 0) c = WorldLook.fogColor(camera, game);
        if (c < 0) return;
        fogRed = (c >> 16 & 255) / 255f;
        fogGreen = (c >> 8 & 255) / 255f;
        fogBlue = (c & 255) / 255f;
        RenderSystem.clearColor(fogRed, fogGreen, fogBlue, 0f);
    }
    //#endif

    //#if MC >= 1.21.2
    /** A colour (0–1 each) as RGB. */
    private static int rgb(Vector4f v) {
        return Math.round(Math.max(0, Math.min(1, v.x())) * 255) << 16 | Math.round(Math.max(0, Math.min(1, v.y())) * 255) << 8 | Math.round(Math.max(0, Math.min(1, v.z())) * 255);
    }
    //#endif
}
