package pl.hammershop.client.legacy.mixin;

import net.minecraft.client.render.GameRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.legacy.LegacyPlatform;

/**
 * Zoom, and the angle the world is seen at (the waypoint markers are placed with it). The game asks twice: for the world,
 * and – `changingFov` false, last of all – for the hand, which always has 70: that one is not ours.
 */
@Mixin(GameRenderer.class)
public abstract class FovMixin {
    @Inject(method = "getFov", at = @At("RETURN"), cancellable = true)
    private void hammer$fov(float tickDelta, boolean changingFov, CallbackInfoReturnable<Float> cir) {
        if (changingFov) cir.setReturnValue(LegacyPlatform.fov(cir.getReturnValueF()));
    }
}
