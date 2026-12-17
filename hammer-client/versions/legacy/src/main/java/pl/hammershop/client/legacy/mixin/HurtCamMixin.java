package pl.hammershop.client.legacy.mixin;

import net.minecraft.client.render.GameRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.legacy.LegacyPlatform;

/** „Bez bujania przy obrażeniach”: the camera does not shake when the player is hurt. */
@Mixin(GameRenderer.class)
public abstract class HurtCamMixin {
    @Inject(method = "bobViewWhenHurt(F)V", at = @At("HEAD"), cancellable = true)
    private void hammer$hurt(float tickDelta, CallbackInfo ci) {
        if (LegacyPlatform.noHurtCam()) ci.cancel();
    }
}
