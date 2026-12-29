package pl.hammershop.client.fabric.mixin;

import net.minecraft.world.entity.Entity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.fabric.FabricPlatform;

/**
 * „Własna pogoda” is only a picture: whether somebody stands in the rain is asked about the world's real weather. Else a
 * Riptide trident flew in dry weather with own rain (the server knows nothing of it – to an anti-cheat that is a cheat),
 * and did not in real rain with „Bezchmurnie”.
 */
@Mixin(Entity.class)
public abstract class RealRainMixin {
    @Inject(method = "isInRain", at = @At("HEAD"))
    private void hammer$ask(CallbackInfoReturnable<Boolean> cir) {
        FabricPlatform.realWeather(true);
    }

    @Inject(method = "isInRain", at = @At("RETURN"))
    private void hammer$asked(CallbackInfoReturnable<Boolean> cir) {
        FabricPlatform.realWeather(false);
    }
}
