package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.particle.Particle;
import net.minecraft.client.particle.ParticleEngine;
import net.minecraft.core.particles.ParticleOptions;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.fabric.FabricPlatform;

/** „Kuźnia stylów” – hits, a totem and explosions in the player's colours and size: set on each particle as the game makes it. */
@Mixin(ParticleEngine.class)
public abstract class ParticleStyleMixin {
    @Inject(method = "makeParticle", at = @At("RETURN"), require = 0)
    private void hammer$style(ParticleOptions options, double x, double y, double z, double vx, double vy, double vz, CallbackInfoReturnable<Particle> cir) {
        if (cir.getReturnValue() != null) FabricPlatform.styleParticle(options, cir.getReturnValue());
    }
}
