package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.resources.sounds.SoundInstance;
import net.minecraft.client.sounds.SoundEngine;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.fabric.FabricPlatform;

/** Sound volumes (the Sounds module): steps, explosions, rain, players and music each louder or quieter. */
@Mixin(SoundEngine.class)
public abstract class SoundVolumeMixin {
    @Inject(method = "calculateVolume(Lnet/minecraft/client/resources/sounds/SoundInstance;)F", at = @At("RETURN"), cancellable = true)
    private void hammer$volume(SoundInstance sound, CallbackInfoReturnable<Float> cir) {
        float k = FabricPlatform.soundVolume(sound);
        if (k != 1f) cir.setReturnValue(cir.getReturnValueF() * k);
    }
}
