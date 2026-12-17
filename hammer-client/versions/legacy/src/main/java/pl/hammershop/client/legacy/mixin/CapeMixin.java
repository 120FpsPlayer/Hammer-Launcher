package pl.hammershop.client.legacy.mixin;

import net.minecraft.client.network.AbstractClientPlayerEntity;
import net.minecraft.util.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.legacy.LegacyPlatform;

/** A Hammer cape. (In the Legacy Yarn names of 1.8.9 this method is the cape's texture, the one the cape layer draws.) */
@Mixin(AbstractClientPlayerEntity.class)
public abstract class CapeMixin {
    @Inject(method = "getSkinId()Lnet/minecraft/util/Identifier;", at = @At("RETURN"), cancellable = true)
    private void hammer$cape(CallbackInfoReturnable<Identifier> cir) {
        Identifier cape = LegacyPlatform.cape((AbstractClientPlayerEntity) (Object) this);
        if (cape != null) cir.setReturnValue(cape);
    }
}
