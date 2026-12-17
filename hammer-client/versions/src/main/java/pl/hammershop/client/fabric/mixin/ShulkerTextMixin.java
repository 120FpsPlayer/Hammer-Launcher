package pl.hammershop.client.fabric.mixin;

import net.minecraft.network.chat.Component;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.TooltipFlag;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.ItemPreviewTooltip;
//#if MC >= 1.21.5
import net.minecraft.core.component.DataComponentType;
import net.minecraft.core.component.DataComponents;
import net.minecraft.world.item.component.TooltipDisplay;

import java.util.function.Consumer;
//#else
import net.minecraft.world.level.block.ShulkerBoxBlock;

import java.util.List;
//#endif

/** With the shulker preview on, the game's text list of the box's items ("Diamond x5 … and 3 more…") is left out. */
//#if MC >= 1.21.5
@Mixin(ItemStack.class)
//#else
@Mixin(ShulkerBoxBlock.class)
//#endif
public abstract class ShulkerTextMixin {
    //#if MC >= 1.21.5
    @Inject(method = "addToTooltip(Lnet/minecraft/core/component/DataComponentType;Lnet/minecraft/world/item/Item$TooltipContext;Lnet/minecraft/world/item/component/TooltipDisplay;Ljava/util/function/Consumer;Lnet/minecraft/world/item/TooltipFlag;)V", at = @At("HEAD"), cancellable = true)
    private void hammer$hide(DataComponentType<?> type, Item.TooltipContext context, TooltipDisplay display, Consumer<Component> lines, TooltipFlag flag, CallbackInfo ci) {
        if (type == DataComponents.CONTAINER && ItemPreviewTooltip.replacesText((ItemStack) (Object) this)) ci.cancel();
    }
    //#elif MC >= 1.20.5
    @Inject(method = "appendHoverText", at = @At("HEAD"), cancellable = true)
    private void hammer$hide(ItemStack stack, Item.TooltipContext context, List<Component> lines, TooltipFlag flag, CallbackInfo ci) {
        if (ItemPreviewTooltip.replacesText(stack)) ci.cancel();
    }
    //#else
    @Inject(method = "appendHoverText", at = @At("HEAD"), cancellable = true)
    private void hammer$hide(ItemStack stack, net.minecraft.world.level.BlockGetter level, List<Component> lines, TooltipFlag flag, CallbackInfo ci) {
        if (ItemPreviewTooltip.replacesText(stack)) ci.cancel();
    }
    //#endif
}
