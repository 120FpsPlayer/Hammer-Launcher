package pl.hammershop.client.fabric.mixin;

//#if MC < 1.17
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.inventory.CreativeModeInventoryScreen;
import net.minecraft.world.item.ItemStack;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.ItemPreviewTooltip;

/**
 * Before 1.17 a tooltip had no pictures: the item whose tooltip is drawn is noted here, and OldTooltipDrawMixin draws
 * its shulker box or map right under the text (module "Podgląd przedmiotów"). The creative inventory has its own.
 */
@Mixin({Screen.class, CreativeModeInventoryScreen.class})
public abstract class OldTooltipMixin {
    @Inject(method = "renderTooltip(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/world/item/ItemStack;II)V", at = @At("HEAD"))
    private void hammer$item(PoseStack pose, ItemStack stack, int x, int y, CallbackInfo ci) {
        ItemPreviewTooltip.pending(stack);
    }

    @Inject(method = "renderTooltip(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/world/item/ItemStack;II)V", at = @At("RETURN"))
    private void hammer$itemDone(PoseStack pose, ItemStack stack, int x, int y, CallbackInfo ci) {
        ItemPreviewTooltip.pending(null);
    }
}
//#endif
