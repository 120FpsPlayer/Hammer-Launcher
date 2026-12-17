package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.VanillaHudHooks;
//#if MC < 26.4
import net.minecraft.client.DeltaTracker;
//#endif

/**
 * The title in the middle of the screen and the action bar above the hotbar can be moved and resized in the HUD
 * editor: the game's own drawing methods are wrapped (start → moved, every return → back), and the place of the text
 * comes from the game's layout (VanillaHudHooks.beginText). Before 1.20.5 both are drawn inside Gui.render: the wraps sit
 * around their blocks there.
 */
//#if MC >= 26.2
@Mixin(net.minecraft.client.gui.Hud.class)
//#else
@Mixin(net.minecraft.client.gui.Gui.class)
//#endif
public abstract class TitleMixin {
    @Shadow
    private Component title;
    @Shadow
    private Component subtitle;
    @Shadow
    private int titleTime;
    @Shadow
    private Component overlayMessageString;
    @Shadow
    private int overlayMessageTime;

    @Unique
    private boolean hammer$titleMoved;
    @Unique
    private boolean hammer$barMoved;

    //#if MC >= 26.4
    @Inject(method = "extractTitle(Lnet/minecraft/client/gui/GuiGraphicsExtractor;)V", at = @At("HEAD"))
    private void hammer$titleStart(GuiGraphicsExtractor graphics, CallbackInfo ci) {
        hammer$titleMoved = VanillaHudHooks.beginText(graphics, true, title, subtitle, titleTime);
    }

    @Inject(method = "extractTitle(Lnet/minecraft/client/gui/GuiGraphicsExtractor;)V", at = @At("RETURN"))
    private void hammer$titleEnd(GuiGraphicsExtractor graphics, CallbackInfo ci) {
        VanillaHudHooks.end(graphics, hammer$titleMoved);
        hammer$titleMoved = false;
    }

    @Inject(method = "extractOverlayMessage(Lnet/minecraft/client/gui/GuiGraphicsExtractor;)V", at = @At("HEAD"))
    private void hammer$barStart(GuiGraphicsExtractor graphics, CallbackInfo ci) {
        hammer$barMoved = VanillaHudHooks.beginText(graphics, false, overlayMessageString, null, overlayMessageTime);
    }

    @Inject(method = "extractOverlayMessage(Lnet/minecraft/client/gui/GuiGraphicsExtractor;)V", at = @At("RETURN"))
    private void hammer$barEnd(GuiGraphicsExtractor graphics, CallbackInfo ci) {
        VanillaHudHooks.end(graphics, hammer$barMoved);
        hammer$barMoved = false;
    }
    //#else
    //#if MC >= 26.1
    @Inject(method = "extractTitle(Lnet/minecraft/client/gui/GuiGraphicsExtractor;Lnet/minecraft/client/DeltaTracker;)V", at = @At("HEAD"))
    //#elif MC >= 1.20.5
    @Inject(method = "renderTitle(Lnet/minecraft/client/gui/GuiGraphics;Lnet/minecraft/client/DeltaTracker;)V", at = @At("HEAD"))
    //#else
    @Inject(method = "render(Lnet/minecraft/client/gui/GuiGraphics;F)V", at = @At(value = "INVOKE_STRING", target = "Lnet/minecraft/util/profiling/ProfilerFiller;push(Ljava/lang/String;)V", args = "ldc=titleAndSubtitle", shift = At.Shift.AFTER))
    //#endif
    private void hammer$titleStart(GuiGraphicsExtractor graphics, DeltaTracker delta, CallbackInfo ci) {
        hammer$titleMoved = VanillaHudHooks.beginText(graphics, true, title, subtitle, titleTime);
    }

    //#if MC >= 26.1
    @Inject(method = "extractTitle(Lnet/minecraft/client/gui/GuiGraphicsExtractor;Lnet/minecraft/client/DeltaTracker;)V", at = @At("RETURN"))
    //#elif MC >= 1.20.5
    @Inject(method = "renderTitle(Lnet/minecraft/client/gui/GuiGraphics;Lnet/minecraft/client/DeltaTracker;)V", at = @At("RETURN"))
    //#else
    @Inject(method = "render(Lnet/minecraft/client/gui/GuiGraphics;F)V", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/components/SubtitleOverlay;render(Lnet/minecraft/client/gui/GuiGraphics;)V"))
    //#endif
    private void hammer$titleEnd(GuiGraphicsExtractor graphics, DeltaTracker delta, CallbackInfo ci) {
        VanillaHudHooks.end(graphics, hammer$titleMoved);
        hammer$titleMoved = false;
    }

    //#if MC >= 26.1
    @Inject(method = "extractOverlayMessage(Lnet/minecraft/client/gui/GuiGraphicsExtractor;Lnet/minecraft/client/DeltaTracker;)V", at = @At("HEAD"))
    //#elif MC >= 1.20.5
    @Inject(method = "renderOverlayMessage(Lnet/minecraft/client/gui/GuiGraphics;Lnet/minecraft/client/DeltaTracker;)V", at = @At("HEAD"))
    //#else
    @Inject(method = "render(Lnet/minecraft/client/gui/GuiGraphics;F)V", at = @At(value = "INVOKE_STRING", target = "Lnet/minecraft/util/profiling/ProfilerFiller;push(Ljava/lang/String;)V", args = "ldc=overlayMessage", shift = At.Shift.AFTER))
    //#endif
    private void hammer$barStart(GuiGraphicsExtractor graphics, DeltaTracker delta, CallbackInfo ci) {
        hammer$barMoved = VanillaHudHooks.beginText(graphics, false, overlayMessageString, null, overlayMessageTime);
    }

    //#if MC >= 26.1
    @Inject(method = "extractOverlayMessage(Lnet/minecraft/client/gui/GuiGraphicsExtractor;Lnet/minecraft/client/DeltaTracker;)V", at = @At("RETURN"))
    //#elif MC >= 1.20.5
    @Inject(method = "renderOverlayMessage(Lnet/minecraft/client/gui/GuiGraphics;Lnet/minecraft/client/DeltaTracker;)V", at = @At("RETURN"))
    //#else
    // (the first look at the title comes right after the action bar's block, whether it was drawn or not)
    @Inject(method = "render(Lnet/minecraft/client/gui/GuiGraphics;F)V", at = @At(value = "FIELD", target = "Lnet/minecraft/client/gui/Gui;title:Lnet/minecraft/network/chat/Component;", opcode = org.objectweb.asm.Opcodes.GETFIELD, ordinal = 0))
    //#endif
    private void hammer$barEnd(GuiGraphicsExtractor graphics, DeltaTracker delta, CallbackInfo ci) {
        VanillaHudHooks.end(graphics, hammer$barMoved);
        hammer$barMoved = false;
    }
    //#endif
}
