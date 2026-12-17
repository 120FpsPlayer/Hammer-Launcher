package pl.hammershop.client.legacy.mixin;

import net.minecraft.client.sound.Sound;
import net.minecraft.client.sound.SoundCategory;
import net.minecraft.client.sound.SoundInstance;
import net.minecraft.client.sound.SoundSystem;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.legacy.LegacyPlatform;

/** „Głośność dźwięków”: footsteps, explosions, rain, players and music each with their own volume. */
@Mixin(SoundSystem.class)
public abstract class SoundVolumeMixin {
    // method_7100 is the game's own volume of a sound (instance × sound × category slider)
    @Inject(method = "method_7100", at = @At("RETURN"), cancellable = true)
    private void hammer$volume(SoundInstance instance, Sound sound, SoundCategory category, CallbackInfoReturnable<Float> cir) {
        float factor = LegacyPlatform.soundVolume(instance, category);
        if (factor != 1f) cir.setReturnValue(cir.getReturnValueF() * factor);
    }
}
