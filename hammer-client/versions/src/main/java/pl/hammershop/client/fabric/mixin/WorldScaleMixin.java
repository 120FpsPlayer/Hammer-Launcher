package pl.hammershop.client.fabric.mixin;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.WorldScale;

/** „Rozdzielczość świata”, and when the world is being drawn at all ({@link WorldScale#looksFromHere}): the world is drawn into a picture of its own size ({@link WorldScale}); the end of it stands in MotionBlurMixin, before our effects. */
@Mixin(value = net.minecraft.client.renderer.GameRenderer.class, priority = 900)
public abstract class WorldScaleMixin {
    @Inject(method = "renderLevel", at = @At("HEAD"))
    private void hammer$worldBegins(CallbackInfo ci) {
        WorldScale.begin();
        WorldScale.looksFromHere(true);
    }

    @Inject(method = "renderLevel", at = @At("RETURN"))
    private void hammer$worldEnds(CallbackInfo ci) {
        WorldScale.looksFromHere(false);
    }
}
