package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.BossHealthOverlay;
import net.minecraft.world.BossEvent;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.VanillaHudHooks;

/**
 * The boss bars at the top can be moved and resized in the HUD editor. The drawing method calls itself once inside
 * our transform and the outer call stops there – so the transform is always undone, even when another mod stops the
 * drawing at its start. Each bar is measured as it is drawn.
 */
@Mixin(BossHealthOverlay.class)
public abstract class BossBarMixin {
    @Unique
    private boolean hammer$inside;

    //#if MC >= 26.1
    @Shadow
    public abstract void extractRenderState(GuiGraphicsExtractor graphics);

    @Inject(method = "extractRenderState(Lnet/minecraft/client/gui/GuiGraphicsExtractor;)V", at = @At("HEAD"), cancellable = true)
    //#else
    @Shadow
    public abstract void render(GuiGraphicsExtractor graphics);

    @Inject(method = "render(Lnet/minecraft/client/gui/GuiGraphics;)V", at = @At("HEAD"), cancellable = true)
    //#endif
    private void hammer$draw(GuiGraphicsExtractor graphics, CallbackInfo ci) {
        if (hammer$inside) return;
        hammer$inside = true;
        boolean moved = false;
        try {
            moved = VanillaHudHooks.begin(graphics, false);
            //#if MC >= 26.1
            extractRenderState(graphics);
            //#else
            render(graphics);
            //#endif
        } finally {
            VanillaHudHooks.end(graphics, moved);
            hammer$inside = false;
        }
        ci.cancel();
    }

    //#if MC >= 26.1
    @Inject(method = "extractBar(Lnet/minecraft/client/gui/GuiGraphicsExtractor;IILnet/minecraft/world/BossEvent;)V", at = @At("HEAD"))
    //#else
    @Inject(method = "drawBar(Lnet/minecraft/client/gui/GuiGraphics;IILnet/minecraft/world/BossEvent;)V", at = @At("HEAD"))
    //#endif
    private void hammer$bar(GuiGraphicsExtractor graphics, int x, int y, BossEvent event, CallbackInfo ci) {
        VanillaHudHooks.bossBar(graphics, x, y, event);
    }
}
