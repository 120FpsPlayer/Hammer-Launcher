package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.20.5

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractWidget;
//#if MC >= 1.21.11
import net.minecraft.client.gui.components.AbstractStringWidget;
//#endif
import net.minecraft.client.gui.components.StringWidget;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.GameDress;

/** The title over the game's screens („Opcje”, „Wiele graczy”) in our typeface (GameDress); other lines of text stay the game's. */
//#if MC >= 1.21.11
@Mixin(AbstractStringWidget.class)
//#else
@Mixin(StringWidget.class)
//#endif
public abstract class TitleDressMixin extends AbstractWidget {
    protected TitleDressMixin(int x, int y, int width, int height, Component message) {
        super(x, y, width, height, message);
    }

    //#if MC >= 26.4
    @Inject(method = "extractWidgetRenderState", at = @At("HEAD"), cancellable = true, require = 0)
    private void hammer$title(GuiGraphicsExtractor graphics, CallbackInfo ci) {
    //#elif MC >= 26.1
    @Inject(method = "extractWidgetRenderState", at = @At("HEAD"), cancellable = true, require = 0)
    private void hammer$title(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick, CallbackInfo ci) {
    //#else
    @Inject(method = "renderWidget", at = @At("HEAD"), cancellable = true, require = 0)
    private void hammer$title(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick, CallbackInfo ci) {
    //#endif
        if ((Object) this instanceof StringWidget && GameDress.title(graphics, this)) ci.cancel();
    }
}
//#endif
