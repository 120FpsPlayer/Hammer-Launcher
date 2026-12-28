package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.21.6
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.GlassBlur;

/**
 * The game draws its flat screens in two parts when something asks for the background to be blurred: what is behind, the blur,
 * the rest. Our glass asks the same way, but takes a small blurred copy instead – the screen itself stays sharp.
 */
@Mixin(net.minecraft.client.renderer.GameRenderer.class)
public abstract class GlassBehindMixin {
    @Inject(method = "processBlurEffect", at = @At("HEAD"), cancellable = true)
    private void hammer$glass(CallbackInfo ci) {
        if (GlassBlur.takeBehind()) ci.cancel();
    }
}
//#endif
