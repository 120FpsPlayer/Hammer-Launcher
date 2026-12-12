package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.multiplayer.MultiPlayerGameMode;
import net.minecraft.core.BlockPos;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.fabric.FabricPlatform;

/** Animacje bloków: a block you break (its look is read before it goes). */
@Mixin(MultiPlayerGameMode.class)
public abstract class BlockFxMixin {
    @Inject(method = "destroyBlock", at = @At("HEAD"))
    private void hammer$before(BlockPos pos, CallbackInfoReturnable<Boolean> cir) {
        FabricPlatform.blockBreaking(pos);
    }

    @Inject(method = "destroyBlock", at = @At("RETURN"))
    private void hammer$after(BlockPos pos, CallbackInfoReturnable<Boolean> cir) {
        if (cir.getReturnValueZ()) FabricPlatform.blockBroken(pos);
    }
}
