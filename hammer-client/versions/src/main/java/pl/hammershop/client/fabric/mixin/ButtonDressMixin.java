package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.19.4

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractButton;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.GameDress;

/** Every button of the game's screens in our look: its body and, when our typeface has all the letters, its words (GameDress). */
@Mixin(AbstractButton.class)
public abstract class ButtonDressMixin extends AbstractWidget {
    protected ButtonDressMixin(int x, int y, int width, int height, Component message) {
        super(x, y, width, height, message);
    }

    //#if MC >= 1.21.11
    //#if MC >= 26.1
    @Inject(method = "extractDefaultSprite", at = @At("HEAD"), cancellable = true)
    //#else
    @Inject(method = "renderDefaultSprite", at = @At("HEAD"), cancellable = true)
    //#endif
    private void hammer$body(GuiGraphicsExtractor graphics, CallbackInfo ci) {
        if (GameDress.button(graphics, this, alpha)) ci.cancel();
    }

    //#if MC >= 26.1
    @Inject(method = "extractDefaultLabel", at = @At("HEAD"), cancellable = true)
    //#else
    @Inject(method = "renderDefaultLabel", at = @At("HEAD"), cancellable = true)
    //#endif
    private void hammer$words(net.minecraft.client.gui.ActiveTextCollector output, CallbackInfo ci) {
        if (GameDress.label(this, alpha)) ci.cancel();
    }
    //#else
    @org.spongepowered.asm.mixin.Shadow
    public abstract void renderString(GuiGraphicsExtractor graphics, net.minecraft.client.gui.Font font, int color);

    @Inject(method = "renderWidget", at = @At("HEAD"), cancellable = true)
    private void hammer$body(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick, CallbackInfo ci) {
        if (!GameDress.button(graphics, this, alpha)) return;
        // (a button with a picture beside its words writes them itself – the way it always does)
        renderString(graphics, net.minecraft.client.Minecraft.getInstance().font, (active ? 0xFFFFFF : 0xA0A0A0) | (int) Math.ceil(alpha * 255f) << 24);
        ci.cancel();
    }

    @Inject(method = "renderString", at = @At("HEAD"), cancellable = true)
    private void hammer$words(GuiGraphicsExtractor graphics, net.minecraft.client.gui.Font font, int color, CallbackInfo ci) {
        if (GameDress.label(graphics, this, alpha)) ci.cancel();
    }
    //#endif
}
//#endif
