package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.fabric.FabricPlatform;

/** The client tick (20 per second, also while a menu is open), and F3 without coordinates in streamer mode. */
@Mixin(Minecraft.class)
public abstract class MinecraftMixin {
    @Inject(method = "runTick", at = @At("HEAD"))
    private void hammer$pace(CallbackInfo ci) {
        pl.hammershop.client.fabric.LoadingPainter.pace((Minecraft) (Object) this);
        FabricPlatform.frame();
    }

    @Inject(method = "tick", at = @At("TAIL"))
    private void hammer$tick(CallbackInfo ci) {
        FabricPlatform.tick();
    }

    @Inject(method = "showOnlyReducedInfo", at = @At("HEAD"), cancellable = true)
    private void hammer$streamer(CallbackInfoReturnable<Boolean> cir) {
        if (FabricPlatform.streamerHidesCoords()) cir.setReturnValue(true);
    }
}
