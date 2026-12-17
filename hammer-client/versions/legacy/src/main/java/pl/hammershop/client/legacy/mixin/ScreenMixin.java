package pl.hammershop.client.legacy.mixin;

import net.minecraft.client.gui.screen.Screen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.legacy.LegacyPlatform;

/** A left click on one of our buttons on the pause menu is ours, not the vanilla button's under it. */
@Mixin(Screen.class)
public abstract class ScreenMixin {
    @Inject(method = "mouseClicked", at = @At("HEAD"), cancellable = true)
    private void hammer$click(int mouseX, int mouseY, int button, CallbackInfo ci) {
        if (button == 0 && LegacyPlatform.pauseClick()) ci.cancel();
    }

    /** Any key or click counts as the player being at the computer (AFK mode, break reminder). */
    @Inject(method = "handleInput", at = @At("HEAD"))
    private void hammer$active(CallbackInfo ci) {
        LegacyPlatform.activity();
    }
}
