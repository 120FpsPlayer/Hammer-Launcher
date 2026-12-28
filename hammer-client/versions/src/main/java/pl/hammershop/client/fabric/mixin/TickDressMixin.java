package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Checkbox;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.GameDress;

/** The game's tick boxes in our look (GameDress). */
@Mixin(Checkbox.class)
public abstract class TickDressMixin extends AbstractWidget {
    @Shadow
    public abstract boolean selected();

    protected TickDressMixin(int x, int y, int width, int height, Component message) {
        super(x, y, width, height, message);
    }

    //#if MC >= 26.4
    @Inject(method = "extractContents", at = @At("HEAD"), cancellable = true)
    private void hammer$ours(GuiGraphicsExtractor graphics, CallbackInfo ci) {
    //#else
    //#if MC >= 26.1
    @Inject(method = "extractContents", at = @At("HEAD"), cancellable = true)
    //#elif MC >= 1.21.11
    @Inject(method = "renderContents", at = @At("HEAD"), cancellable = true)
    //#elif MC >= 1.19.4
    @Inject(method = "renderWidget", at = @At("HEAD"), cancellable = true)
    //#else
    @Inject(method = "renderButton", at = @At("HEAD"), cancellable = true)
    //#endif
    private void hammer$ours(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick, CallbackInfo ci) {
    //#endif
        //#if MC >= 1.20.3
        float size = 17; // (its line of text and four pixels round it)
        //#else
        float size = 20;
        //#endif
        if (GameDress.tick(graphics, this, size, selected(), alpha)) ci.cancel();
    }
}
