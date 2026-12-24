package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.ConnectScreen;
import net.minecraft.client.gui.screens.LevelLoadingScreen;
import net.minecraft.client.gui.screens.ProgressScreen;
import net.minecraft.client.gui.screens.Screen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.LoadingPainter;

/** The game's loading screens, once drawn, are painted over with ours (screens/LoadingScreen); they themselves go on working. */
@Mixin({
        LevelLoadingScreen.class, ConnectScreen.class, ProgressScreen.class,
        //#if MC < 1.21.9
        net.minecraft.client.gui.screens.ReceivingLevelScreen.class,
        //#endif
        //#if MC < 1.20.5
        net.minecraft.client.gui.screens.GenericMessageScreen.class,
        //#endif
})
public abstract class LoadingMixin {
    //#if MC >= 26.4
    @Inject(method = "extractRenderState", at = @At("TAIL"))
    private void hammer$loading(GuiGraphicsExtractor graphics, CallbackInfo ci) {
        LoadingPainter.paint(graphics, (Screen) (Object) this);
    }
    //#else
    //#if MC >= 26.1
    @Inject(method = "extractRenderState", at = @At("TAIL"))
    //#else
    @Inject(method = "render", at = @At("TAIL"))
    //#endif
    private void hammer$loading(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick, CallbackInfo ci) {
        LoadingPainter.paint(graphics, (Screen) (Object) this);
    }
    //#endif
}
