package pl.hammershop.client.legacy.mixin;

import net.minecraft.client.network.AbstractClientPlayerEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.legacy.LegacyPlatform;

/** „Stały FOV”: the field of view no longer jumps when sprinting, flying, under speed or with a drawn bow. */
@Mixin(AbstractClientPlayerEntity.class)
public abstract class FovEffectsMixin {
    @Inject(method = "getSpeed()F", at = @At("RETURN"), cancellable = true)
    private void hammer$fov(CallbackInfoReturnable<Float> cir) {
        float scale = LegacyPlatform.fovEffectsScale();
        if (scale < 1) cir.setReturnValue(1 + (cir.getReturnValueF() - 1) * scale);
    }
}
