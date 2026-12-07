package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.ChatScreen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.FabricPlatform;

/** The chat tabs (Wszystko / Gracze / Serwer / Do mnie) over the open chat. */
@Mixin(ChatScreen.class)
public abstract class ChatScreenMixin {
    //#if MC >= 26.4
    @Inject(method = "extractRenderState", at = @At("TAIL"))
    private void hammer$tabs(GuiGraphicsExtractor graphics, CallbackInfo ci) {
        FabricPlatform.chatOverlay(graphics);
    }
    //#else
    //#if MC >= 26.1
    @Inject(method = "extractRenderState", at = @At("TAIL"))
    //#else
    @Inject(method = "render", at = @At("TAIL"))
    //#endif
    private void hammer$tabs(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick, CallbackInfo ci) {
        FabricPlatform.chatOverlay(graphics);
    }
    //#endif
}
