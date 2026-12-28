package pl.hammershop.client.fabric.mixin;

import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import pl.hammershop.client.fabric.GameDress;

/** Where the game draws the screen that is open: its messages and questions are drawn by us instead (GameDress.dialog). */
//#if MC >= 1.19.3
@Mixin(Screen.class)
//#else
@Mixin(net.minecraft.client.renderer.GameRenderer.class)
//#endif
public abstract class DialogMixin {
    //#if MC >= 26.4
    @WrapOperation(method = "extractRenderStateWithTooltipAndSubtitles", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/screens/Screen;extractRenderState(Lnet/minecraft/client/gui/GuiGraphicsExtractor;)V"))
    private void hammer$dialog(Screen screen, GuiGraphicsExtractor graphics, Operation<Void> original) {
        if (!GameDress.dialog(graphics, screen)) original.call(screen, graphics);
    }
    //#else
    //#if MC >= 26.1
    @WrapOperation(method = "extractRenderStateWithTooltipAndSubtitles", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/screens/Screen;extractRenderState(Lnet/minecraft/client/gui/GuiGraphicsExtractor;IIF)V"))
    //#elif MC >= 1.21.9
    @WrapOperation(method = "renderWithTooltipAndSubtitles", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/screens/Screen;render(Lnet/minecraft/client/gui/GuiGraphics;IIF)V"))
    //#elif MC >= 1.19.3
    @WrapOperation(method = "renderWithTooltip", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/screens/Screen;render(Lnet/minecraft/client/gui/GuiGraphics;IIF)V"))
    //#else
    @WrapOperation(method = "render", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/screens/Screen;render(Lnet/minecraft/client/gui/GuiGraphics;IIF)V"))
    //#endif
    private void hammer$dialog(Screen screen, GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick, Operation<Void> original) {
        if (!GameDress.dialog(graphics, screen)) original.call(screen, graphics, mouseX, mouseY, partialTick);
    }
    //#endif

    // What the game draws behind a screen – its turning picture, then six passes of blur over the whole window – is left out
    // where ours covers all of it: it cost more than everything we draw.
    //#if MC >= 26.4
    @WrapOperation(method = "extractRenderStateWithTooltipAndSubtitles", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/screens/Screen;extractBackground(Lnet/minecraft/client/gui/GuiGraphicsExtractor;)V"))
    private void hammer$behind(Screen screen, GuiGraphicsExtractor graphics, Operation<Void> original) {
        if (!GameDress.covered(screen)) original.call(screen, graphics);
    }
    //#elif MC >= 1.20.5
    //#if MC >= 26.1
    @WrapOperation(method = "extractRenderStateWithTooltipAndSubtitles", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/screens/Screen;extractBackground(Lnet/minecraft/client/gui/GuiGraphicsExtractor;IIF)V"))
    //#elif MC >= 1.21.9
    @WrapOperation(method = "renderWithTooltipAndSubtitles", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/screens/Screen;renderBackground(Lnet/minecraft/client/gui/GuiGraphics;IIF)V"))
    //#elif MC >= 1.21.6
    @WrapOperation(method = "renderWithTooltip", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/screens/Screen;renderBackground(Lnet/minecraft/client/gui/GuiGraphics;IIF)V"))
    //#else
    @WrapOperation(method = "render", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/screens/Screen;renderBackground(Lnet/minecraft/client/gui/GuiGraphics;IIF)V"))
    //#endif
    private void hammer$behind(Screen screen, GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick, Operation<Void> original) {
        if (!GameDress.covered(screen)) original.call(screen, graphics, mouseX, mouseY, partialTick);
    }
    //#endif
}
