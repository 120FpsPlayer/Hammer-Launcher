package pl.hammershop.client.fabric.mixin;

import net.minecraft.world.entity.LivingEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.FabricPlatform;

/**
 * „Rozpad” with „Bez dymu gry”: the game's puff of smoke at the end of a death (entity event 60, which does nothing
 * else) is left out for a mob that dissolved on the player's screen. Only what is drawn changes.
 */
@Mixin(LivingEntity.class)
public abstract class DeathPoofMixin {
    // require = 0: a game version that handles this event elsewhere simply keeps its smoke
    @Inject(method = "handleEntityEvent", at = @At("HEAD"), cancellable = true, require = 0)
    private void hammer$poof(byte id, CallbackInfo ci) {
        if (id == 60 && FabricPlatform.hidesDeathSmoke((LivingEntity) (Object) this)) ci.cancel();
    }
}
