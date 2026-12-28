package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.21.11
import net.minecraft.client.renderer.texture.SpriteContents;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.fabric.GameTextures;

/** Remembers which frames belong to an animated picture when the game makes them (GameTextures). Never required: then those stay as they are. */
@Mixin(SpriteContents.class)
public abstract class SpriteFramesMixin {
    @Inject(method = "createAnimationState", at = @At("RETURN"), require = 0)
    private void hammer$frames(CallbackInfoReturnable<SpriteContents.AnimationState> cir) {
        GameTextures.framesOf(this, cir.getReturnValue());
    }
}
//#endif
