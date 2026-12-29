package pl.hammershop.client.legacy.mixin;

import net.minecraft.client.gui.hud.DebugHud;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.Hammer;

/** „Tryb streamera” hides the coordinates: F3 then shows as little as with the game's own „Reduced Debug Info”. */
@Mixin(DebugHud.class)
public abstract class DebugMixin {
    @Inject(method = "hasReducedDebugInfo", at = @At("HEAD"), cancellable = true)
    private void hammer$streamer(CallbackInfoReturnable<Boolean> cir) {
        if (Hammer.streamerCoords()) cir.setReturnValue(true);
    }
}
