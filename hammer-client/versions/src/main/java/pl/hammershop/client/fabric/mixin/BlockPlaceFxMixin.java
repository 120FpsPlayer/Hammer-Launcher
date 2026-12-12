package pl.hammershop.client.fabric.mixin;

import net.minecraft.world.InteractionResult;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.context.BlockPlaceContext;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.fabric.FabricPlatform;

/** Animacje bloków: a block you place (the game places it on your screen at once, before the server answers). */
@Mixin(BlockItem.class)
public abstract class BlockPlaceFxMixin {
    @Inject(method = "place", at = @At("RETURN"))
    private void hammer$placed(BlockPlaceContext context, CallbackInfoReturnable<InteractionResult> cir) {
        InteractionResult result = cir.getReturnValue();
        if (result != null && result.consumesAction() && context.getLevel().isClientSide()) FabricPlatform.blockPlaced(context.getClickedPos());
    }
}
