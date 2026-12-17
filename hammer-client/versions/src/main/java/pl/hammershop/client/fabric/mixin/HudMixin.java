package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.DeltaTracker;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.Entity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.fabric.FabricPlatform;

/** Our HUD is drawn after the game's own; the vanilla crosshair steps aside for the custom one; the pumpkin and vignette overlays can be switched off. */
//#if MC >= 26.2
@Mixin(net.minecraft.client.gui.Hud.class)
//#else
@Mixin(net.minecraft.client.gui.Gui.class)
//#endif
public abstract class HudMixin {
    //#if MC >= 26.4
    // 26.4: the HUD and the crosshair are extracted without the DeltaTracker.
    @Inject(method = "extractRenderState(Lnet/minecraft/client/gui/GuiGraphicsExtractor;)V", at = @At("TAIL"))
    private void hammer$hud(GuiGraphicsExtractor graphics, CallbackInfo ci) {
        FabricPlatform.hud(graphics);
    }

    @Inject(method = "extractCrosshair", at = @At("HEAD"), cancellable = true)
    private void hammer$crosshair(GuiGraphicsExtractor graphics, CallbackInfo ci) {
        if (Hammer.hideVanillaCrosshair()) ci.cancel();
    }
    //#else
    //#if MC >= 26.1
    @Inject(method = "extractRenderState(Lnet/minecraft/client/gui/GuiGraphicsExtractor;Lnet/minecraft/client/DeltaTracker;)V", at = @At("TAIL"))
    //#else
    @Inject(method = "render", at = @At("TAIL"))
    //#endif
    private void hammer$hud(GuiGraphicsExtractor graphics, DeltaTracker delta, CallbackInfo ci) {
        FabricPlatform.hud(graphics);
    }

    //#if MC >= 26.1
    @Inject(method = "extractCrosshair", at = @At("HEAD"), cancellable = true)
    //#else
    @Inject(method = "renderCrosshair", at = @At("HEAD"), cancellable = true)
    //#endif
    //#if MC >= 1.20.5
    private void hammer$crosshair(GuiGraphicsExtractor graphics, DeltaTracker delta, CallbackInfo ci) {
    //#else
    private void hammer$crosshair(GuiGraphicsExtractor graphics, CallbackInfo ci) {
    //#endif
        if (Hammer.hideVanillaCrosshair()) ci.cancel();
    }
    //#endif

    //#if MC < 1.17
    // before 1.17 the pumpkin had a method of its own
    @Inject(method = "renderPumpkin", at = @At("HEAD"), cancellable = true)
    private void hammer$pumpkin(CallbackInfo ci) {
        if (Hammer.hidePumpkin()) ci.cancel();
    }
    //#else
    //#if MC >= 26.1
    @Inject(method = "extractTextureOverlay", at = @At("HEAD"), cancellable = true)
    //#else
    @Inject(method = "renderTextureOverlay", at = @At("HEAD"), cancellable = true)
    //#endif
    //#if MC >= 1.19.4
    private void hammer$pumpkin(GuiGraphicsExtractor graphics, Identifier texture, float alpha, CallbackInfo ci) {
    //#else
    private void hammer$pumpkin(Identifier texture, float alpha, CallbackInfo ci) { // before 1.19.4 without the PoseStack
    //#endif
        if (texture != null && texture.getPath().contains("pumpkinblur") && Hammer.hidePumpkin()) ci.cancel();
    }
    //#endif

    //#if MC >= 26.1
    @Inject(method = "extractVignette", at = @At("HEAD"), cancellable = true)
    //#else
    @Inject(method = "renderVignette", at = @At("HEAD"), cancellable = true)
    //#endif
    //#if MC >= 1.19.4
    private void hammer$vignette(GuiGraphicsExtractor graphics, Entity entity, CallbackInfo ci) {
    //#else
    private void hammer$vignette(Entity entity, CallbackInfo ci) {
    //#endif
        if (Hammer.hideVignette()) ci.cancel();
    }
}
