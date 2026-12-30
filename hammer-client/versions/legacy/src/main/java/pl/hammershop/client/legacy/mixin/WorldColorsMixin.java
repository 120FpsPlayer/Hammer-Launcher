package pl.hammershop.client.legacy.mixin;

import net.minecraft.client.render.GameRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.legacy.LegacyColors;

/** The world and the hand are drawn, the HUD not yet: „Nasycenie kolorów”. */
@Mixin(GameRenderer.class)
public abstract class WorldColorsMixin {
    @Inject(method = "renderWorld(FJ)V", at = @At("TAIL"), require = 0)
    private void hammer$colours(float tickDelta, long limitTime, CallbackInfo ci) {
        LegacyColors.world();
    }
}
