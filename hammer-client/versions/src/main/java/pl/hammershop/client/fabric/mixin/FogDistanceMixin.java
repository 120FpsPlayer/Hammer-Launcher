package pl.hammershop.client.fabric.mixin;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import pl.hammershop.client.fabric.WorldLook;
//#if MC >= 26.1
import net.minecraft.client.renderer.fog.FogData;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
//#elif MC >= 1.21.6
import org.spongepowered.asm.mixin.injection.ModifyArg;
//#elif MC >= 1.21.2
import net.minecraft.client.Camera;
import net.minecraft.client.renderer.FogParameters;
import net.minecraft.client.renderer.FogRenderer;
import org.joml.Vector4f;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
//#else
import com.mojang.blaze3d.systems.RenderSystem;
import net.minecraft.client.Camera;
import net.minecraft.client.renderer.FogRenderer;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
//#endif

/**
 * Mgła: the fog of the world starts and ends farther away (none at all, or lighter) or much nearer (thick fog, a heavy
 * mist) – {@link WorldLook#fogScale}. Only in the air (in water and lava only if the player wants, and never thicker
 * there), never with blindness or darkness. The sky's own fade to the horizon stays.
 */
//#if MC >= 1.21.6
@Mixin(net.minecraft.client.renderer.fog.FogRenderer.class)
//#else
@Mixin(net.minecraft.client.renderer.FogRenderer.class)
//#endif
public abstract class FogDistanceMixin {
    //#if MC >= 26.1
    @Inject(method = "setupFog", at = @At("RETURN"))
    private void hammer$distance(CallbackInfoReturnable<FogData> cir) {
        FogData fog = cir.getReturnValue();
        float k = WorldLook.fogScale(WorldLook.camera());
        if (fog == null || k == 1f) return;
        fog.environmentalStart *= k;
        fog.environmentalEnd *= k;
        fog.renderDistanceStart *= k;
        fog.renderDistanceEnd *= k;
        if (k < 1f) fog.cloudEnd *= k;
    }
    //#elif MC >= 1.21.6
    // updateBuffer(buffer, offset, colour, environmental start, environmental end, render distance start, render
    // distance end, sky end, cloud end) – called once in setupFog
    @ModifyArg(method = "setupFog", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/fog/FogRenderer;updateBuffer(Ljava/nio/ByteBuffer;ILorg/joml/Vector4f;FFFFFF)V"), index = 3)
    private float hammer$environmentalStart(float v) {
        return v * WorldLook.fogScale(WorldLook.camera());
    }

    @ModifyArg(method = "setupFog", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/fog/FogRenderer;updateBuffer(Ljava/nio/ByteBuffer;ILorg/joml/Vector4f;FFFFFF)V"), index = 4)
    private float hammer$environmentalEnd(float v) {
        return v * WorldLook.fogScale(WorldLook.camera());
    }

    @ModifyArg(method = "setupFog", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/fog/FogRenderer;updateBuffer(Ljava/nio/ByteBuffer;ILorg/joml/Vector4f;FFFFFF)V"), index = 5)
    private float hammer$renderDistanceStart(float v) {
        return v * WorldLook.fogScale(WorldLook.camera());
    }

    @ModifyArg(method = "setupFog", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/fog/FogRenderer;updateBuffer(Ljava/nio/ByteBuffer;ILorg/joml/Vector4f;FFFFFF)V"), index = 6)
    private float hammer$renderDistanceEnd(float v) {
        return v * WorldLook.fogScale(WorldLook.camera());
    }

    @ModifyArg(method = "setupFog", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/fog/FogRenderer;updateBuffer(Ljava/nio/ByteBuffer;ILorg/joml/Vector4f;FFFFFF)V"), index = 8)
    private float hammer$cloudEnd(float v) {
        float k = WorldLook.fogScale(WorldLook.camera());
        return k < 1f ? v * k : v;
    }
    //#elif MC >= 1.21.2
    @Inject(method = "setupFog", at = @At("RETURN"), cancellable = true)
    private static void hammer$distance(Camera camera, FogRenderer.FogMode mode, Vector4f color, float renderDistance, boolean thick, float partialTick, CallbackInfoReturnable<FogParameters> cir) {
        if (mode != FogRenderer.FogMode.FOG_TERRAIN) return;
        float k = WorldLook.fogScale(camera);
        FogParameters f = cir.getReturnValue();
        if (k == 1f || f == null || f == FogParameters.NO_FOG) return;
        cir.setReturnValue(new FogParameters(f.start() * k, f.end() * k, f.shape(), f.red(), f.green(), f.blue(), f.alpha()));
    }
    //#else
    @Inject(method = "setupFog", at = @At("TAIL"))
    //#if MC >= 1.19
    private static void hammer$distance(Camera camera, FogRenderer.FogMode mode, float renderDistance, boolean thick, float partialTick, CallbackInfo ci) {
    //#else
    private static void hammer$distance(Camera camera, FogRenderer.FogMode mode, float renderDistance, boolean thick, CallbackInfo ci) {
    //#endif
        if (mode != FogRenderer.FogMode.FOG_TERRAIN) return;
        float k = WorldLook.fogScale(camera);
        if (k == 1f) return;
        //#if MC >= 1.17
        RenderSystem.setShaderFogStart(RenderSystem.getShaderFogStart() * k);
        RenderSystem.setShaderFogEnd(RenderSystem.getShaderFogEnd() * k);
        //#else
        // (the fixed-function fog of 1.16 and older: read back what the game has just set)
        RenderSystem.fogStart(org.lwjgl.opengl.GL11.glGetFloat(org.lwjgl.opengl.GL11.GL_FOG_START) * k);
        RenderSystem.fogEnd(org.lwjgl.opengl.GL11.glGetFloat(org.lwjgl.opengl.GL11.GL_FOG_END) * k);
        //#endif
    }
    //#endif
}
