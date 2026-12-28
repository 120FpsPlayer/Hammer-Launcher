package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.19.4

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractSliderButton;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.GameDress;

/** The game's sliders in our look (GameDress). */
@Mixin(AbstractSliderButton.class)
public abstract class SliderDressMixin extends AbstractWidget {
    @Shadow
    protected double value;

    protected SliderDressMixin(int x, int y, int width, int height, Component message) {
        super(x, y, width, height, message);
    }

    //#if MC >= 26.4
    @Inject(method = "extractWidgetRenderState", at = @At("HEAD"), cancellable = true)
    private void hammer$ours(GuiGraphicsExtractor graphics, CallbackInfo ci) {
    //#elif MC >= 26.1
    @Inject(method = "extractWidgetRenderState", at = @At("HEAD"), cancellable = true)
    private void hammer$ours(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick, CallbackInfo ci) {
    //#else
    @Inject(method = "renderWidget", at = @At("HEAD"), cancellable = true)
    private void hammer$ours(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick, CallbackInfo ci) {
    //#endif
        if (GameDress.slider(graphics, this, value, alpha)) ci.cancel();
    }
}
//#endif
