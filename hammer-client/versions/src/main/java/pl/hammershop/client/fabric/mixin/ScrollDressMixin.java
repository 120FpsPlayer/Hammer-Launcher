package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.21.4

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractScrollArea;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.GameDress;

/** The scroll bar of the game's lists and long texts in our look (GameDress; before 1.21.4 it is part of the list – ListDressMixin). */
@Mixin(AbstractScrollArea.class)
public abstract class ScrollDressMixin extends AbstractWidget {
    protected ScrollDressMixin(int x, int y, int width, int height, Component message) {
        super(x, y, width, height, message);
    }

    @Shadow
    public abstract int maxScrollAmount();

    @Shadow
    protected abstract int scrollerHeight();

    @Shadow
    protected abstract int scrollBarX();

    //#if MC >= 26.1
    @Shadow
    public abstract int scrollBarY();
    //#else
    @Shadow
    protected abstract int scrollBarY();
    //#endif

    //#if MC >= 26.4
    @Inject(method = "extractScrollbar", at = @At("HEAD"), cancellable = true, require = 0)
    private void hammer$bar(GuiGraphicsExtractor graphics, CallbackInfo ci) {
    //#elif MC >= 26.1
    @Inject(method = "extractScrollbar", at = @At("HEAD"), cancellable = true, require = 0)
    private void hammer$bar(GuiGraphicsExtractor graphics, int mouseX, int mouseY, CallbackInfo ci) {
    //#elif MC >= 1.21.9
    @Inject(method = "renderScrollbar", at = @At("HEAD"), cancellable = true, require = 0)
    private void hammer$bar(GuiGraphicsExtractor graphics, int mouseX, int mouseY, CallbackInfo ci) {
    //#else
    @Inject(method = "renderScrollbar", at = @At("HEAD"), cancellable = true, require = 0)
    private void hammer$bar(GuiGraphicsExtractor graphics, CallbackInfo ci) {
    //#endif
        if (maxScrollAmount() > 0 && GameDress.scrollbar(graphics, this, scrollBarX(), scrollBarY(), scrollerHeight())) ci.cancel();
    }
}
//#endif
