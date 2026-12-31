package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.inventory.AbstractContainerScreen;
import net.minecraft.client.gui.screens.inventory.AnvilScreen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.FabricPlatform;

/** „Pomocnik kowadła”: our plate beside the open anvil. Never required – the anvil works without it. */
@Mixin(AbstractContainerScreen.class)
public abstract class AnvilHelpMixin {
    @Shadow
    protected int leftPos;

    //#if MC >= 26.4
    @Inject(method = "extractRenderState", at = @At("TAIL"), require = 0)
    private void hammer$anvil(GuiGraphicsExtractor graphics, CallbackInfo ci) {
        if ((Object) this instanceof AnvilScreen) FabricPlatform.anvilOverlay(graphics, leftPos);
    }
    //#else
    //#if MC >= 26.1
    @Inject(method = "extractRenderState", at = @At("TAIL"), require = 0)
    //#else
    @Inject(method = "render", at = @At("TAIL"), require = 0)
    //#endif
    private void hammer$anvil(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick, CallbackInfo ci) {
        if ((Object) this instanceof AnvilScreen) FabricPlatform.anvilOverlay(graphics, leftPos);
    }
    //#endif
}
