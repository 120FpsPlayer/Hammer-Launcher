package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.particle.AttackSweepParticle;
import net.minecraft.client.particle.CritParticle;
import net.minecraft.client.particle.HugeExplosionParticle;
import net.minecraft.client.particle.HugeExplosionSeedParticle;
import net.minecraft.client.particle.Particle;
import net.minecraft.client.particle.ParticleEngine;
import net.minecraft.client.particle.TerrainParticle;
import net.minecraft.client.particle.WaterDropParticle;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.fabric.FabricPlatform;
import pl.hammershop.client.module.feature.Visuals;

/**
 * Fewer particles (Visuals.Particles): every particle the game starts goes through ParticleEngine.add – one that is
 * not kept is simply never added, so it is neither ticked nor drawn. A Hammer+ trail is not thinned out: it was picked
 * to be seen and is only a few specks a tick.
 */
@Mixin(ParticleEngine.class)
public abstract class ParticlesMixin {
    @Inject(method = "add", at = @At("HEAD"), cancellable = true)
    private void hammer$particle(Particle particle, CallbackInfo ci) {
        if (particle != null && !FabricPlatform.spawningTrail() && !Hammer.particle(hammer$kind(particle))) ci.cancel();
    }

    @Unique
    private static String hammer$kind(Particle p) {
        if (p instanceof TerrainParticle) return Visuals.Particles.BLOCK; // breaking, hitting and walking on blocks
        if (p instanceof HugeExplosionParticle || p instanceof HugeExplosionSeedParticle) return Visuals.Particles.EXPLOSION;
        if (p instanceof CritParticle || p instanceof AttackSweepParticle) return Visuals.Particles.HIT; // crits, sharpness, damage hearts, sweeps
        if (p instanceof WaterDropParticle) return Visuals.Particles.WEATHER; // rain drops and splashes
        return Visuals.Particles.OTHER;
    }
}
