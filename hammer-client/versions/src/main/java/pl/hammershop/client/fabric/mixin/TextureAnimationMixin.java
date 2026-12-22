package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.renderer.texture.TextureAtlas;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.Hammer;

/** „Bez animacji tekstur”: the block atlas is not animated – water, lava, fire and portals keep the frame they have. Never required. */
@Mixin(TextureAtlas.class)
public abstract class TextureAnimationMixin {
    @Inject(method = "cycleAnimationFrames", at = @At("HEAD"), cancellable = true, require = 0)
    private void hammer$freeze(CallbackInfo ci) {
        if (Hammer.freezeTextures() && String.valueOf(((TextureAtlas) (Object) this).location()).contains("atlas/blocks")) ci.cancel();
    }
}
