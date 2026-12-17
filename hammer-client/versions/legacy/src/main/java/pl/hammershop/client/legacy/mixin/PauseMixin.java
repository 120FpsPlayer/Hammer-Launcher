package pl.hammershop.client.legacy.mixin;

import net.minecraft.client.gui.screen.GameMenuScreen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.legacy.LegacyPlatform;

/** Our buttons beside the vanilla pause menu. */
@Mixin(GameMenuScreen.class)
public abstract class PauseMixin {
    @Inject(method = "render", at = @At("TAIL"))
    private void hammer$overlay(int mouseX, int mouseY, float tickDelta, CallbackInfo ci) {
        LegacyPlatform.pauseOverlay();
    }
}
