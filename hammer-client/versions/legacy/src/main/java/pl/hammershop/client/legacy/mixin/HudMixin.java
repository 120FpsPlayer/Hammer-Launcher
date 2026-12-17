package pl.hammershop.client.legacy.mixin;

import net.minecraft.client.gui.hud.InGameHud;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.legacy.LegacyPlatform;

@Mixin(InGameHud.class)
public abstract class HudMixin {
    @Inject(method = "render", at = @At("TAIL"))
    private void hammer$hud(float tickDelta, CallbackInfo ci) {
        LegacyPlatform.hud();
    }

    /** Our crosshair replaces the game's. */
    @Inject(method = "showCrosshair", at = @At("HEAD"), cancellable = true)
    private void hammer$crosshair(CallbackInfoReturnable<Boolean> cir) {
        if (LegacyPlatform.hideCrosshair()) cir.setReturnValue(false);
    }
}
