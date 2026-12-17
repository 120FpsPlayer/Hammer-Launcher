package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.17
import net.minecraft.client.gui.screens.inventory.tooltip.ClientTooltipComponent;
import net.minecraft.world.inventory.tooltip.TooltipComponent;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.fabric.ItemPreviewTooltip;

/** Our tooltip picture draws itself; the game would not know it and throw. */
@Mixin(ClientTooltipComponent.class)
public interface TooltipFactoryMixin {
    @Inject(method = "create(Lnet/minecraft/world/inventory/tooltip/TooltipComponent;)Lnet/minecraft/client/gui/screens/inventory/tooltip/ClientTooltipComponent;", at = @At("HEAD"), cancellable = true)
    private static void hammer$preview(TooltipComponent data, CallbackInfoReturnable<ClientTooltipComponent> cir) {
        if (data instanceof ItemPreviewTooltip preview) cir.setReturnValue(preview);
    }
}
//#endif
