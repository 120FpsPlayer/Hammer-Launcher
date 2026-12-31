package pl.hammershop.client.fabric.mixin;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import net.minecraft.client.renderer.entity.EntityRenderer;
import net.minecraft.world.entity.Entity;
import pl.hammershop.client.fabric.FabricPlatform;

/** The lamps of an emote's light show reach the player who dances in them. Only how the picture is lit – the world's light stays; never required. */
@Mixin(EntityRenderer.class)
public abstract class EmoteLightMixin {
    @Inject(method = "getPackedLightCoords", at = @At("RETURN"), cancellable = true, require = 0)
    private void hammer$stage(Entity entity, float partial, CallbackInfoReturnable<Integer> cir) {
        int was = cir.getReturnValueI(), now = FabricPlatform.stageLight(entity, was);
        if (now != was) cir.setReturnValue(now);
    }
}
