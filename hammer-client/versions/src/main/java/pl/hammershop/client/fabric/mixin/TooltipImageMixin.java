package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.17
import net.minecraft.world.inventory.tooltip.TooltipComponent;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.fabric.ItemPreviewTooltip;

import java.util.Optional;

/** Shulker boxes and maps get a picture in their tooltip (module "Podgląd przedmiotów"). */
@Mixin(Item.class)
public abstract class TooltipImageMixin {
    @Inject(method = "getTooltipImage(Lnet/minecraft/world/item/ItemStack;)Ljava/util/Optional;", at = @At("HEAD"), cancellable = true)
    private void hammer$preview(ItemStack stack, CallbackInfoReturnable<Optional<TooltipComponent>> cir) {
        ItemPreviewTooltip preview = ItemPreviewTooltip.of(stack);
        if (preview != null) cir.setReturnValue(Optional.of(preview));
    }
}
//#endif
