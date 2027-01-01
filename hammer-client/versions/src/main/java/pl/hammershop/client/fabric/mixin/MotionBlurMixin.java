package pl.hammershop.client.fabric.mixin;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.FabricPlatform;

/** Motion blur and photo mode's colour filter: after the world and the hand are drawn, before the HUD (a no-op where the game lacks the effects). */
@Mixin(net.minecraft.client.renderer.GameRenderer.class)
public abstract class MotionBlurMixin {
    @Inject(method = "renderLevel", at = @At("TAIL"))
    private void hammer$motionBlur(CallbackInfo ci) {
        pl.hammershop.client.fabric.WorldScale.end(); // the world in the window's size, whatever size it was drawn in
        FabricPlatform.motionBlur();
        FabricPlatform.photoFilterPass(); // photo mode's colour filter, over the same picture
        pl.hammershop.client.fabric.GlassBlur.world(); // … and what our glass shows of it
    }
}
