package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.LoadingOverlay;
import net.minecraft.server.packs.resources.ReloadInstance;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Constant;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyConstant;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.LoadingPainter;

/**
 * The game's start screen (and the one while resource packs load) in the Hammer look. The game's own drawing goes on –
 * it also fades the next screen in – but on our dark ground, with its logo and bar left out, and our picture over it.
 */
@Mixin(LoadingOverlay.class)
public abstract class LoadingOverlayMixin {
    @Shadow
    @Final
    private ReloadInstance reload;
    @Shadow
    @Final
    private boolean fadeIn;
    @Shadow
    private long fadeOutStart;
    @Shadow
    private long fadeInStart;

    //#if MC >= 26.1
    private static final String DRAW = "extractRenderState";
    //#else
    private static final String DRAW = "render";
    //#endif

    //#if MC >= 1.17
    @Redirect(method = DRAW, at = @At(value = "INVOKE", target = "Ljava/util/function/IntSupplier;getAsInt()I", remap = false))
    private int hammer$ground(java.util.function.IntSupplier brand) {
        return LoadingPainter.ground(brand.getAsInt());
    }
    //#else
    @Redirect(method = DRAW, at = @At(value = "FIELD", target = "Lnet/minecraft/client/gui/screens/LoadingOverlay;BRAND_BACKGROUND:I"))
    private int hammer$ground() {
        return LoadingPainter.ground(0xFFEF323D);
    }

    @Redirect(method = DRAW, at = @At(value = "FIELD", target = "Lnet/minecraft/client/gui/screens/LoadingOverlay;BRAND_BACKGROUND_NO_ALPHA:I"))
    private int hammer$groundSoft() {
        return LoadingPainter.ground(0xFFEF323D) & 0xFFFFFF;
    }
    //#endif

    /** The game's logo is a quarter of the window high: none of it when ours is there. */
    @ModifyConstant(method = DRAW, constant = @Constant(doubleValue = 0.25))
    private double hammer$logo(double part) {
        return LoadingPainter.on() ? 0 : part;
    }

    /** … and its bar, 83 % down the window, goes below it. */
    @ModifyConstant(method = DRAW, constant = @Constant(doubleValue = 0.8325))
    private double hammer$bar(double part) {
        return LoadingPainter.on() ? 3 : part;
    }

    @Inject(method = DRAW, at = @At("HEAD"))
    private void hammer$quicker(CallbackInfo ci) {
        if (fadeOutStart > -1L) fadeOutStart = LoadingPainter.quicker(fadeOutStart, 2.4f);
    }

    //#if MC >= 26.4
    @Inject(method = DRAW, at = @At("TAIL"))
    private void hammer$loading(GuiGraphicsExtractor graphics, CallbackInfo ci) {
        LoadingPainter.overlay(graphics, fadeIn, reload.getActualProgress(), fadeInStart, fadeOutStart);
    }
    //#else
    @Inject(method = DRAW, at = @At("TAIL"))
    private void hammer$loading(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick, CallbackInfo ci) {
        LoadingPainter.overlay(graphics, fadeIn, reload.getActualProgress(), fadeInStart, fadeOutStart);
    }
    //#endif
}
