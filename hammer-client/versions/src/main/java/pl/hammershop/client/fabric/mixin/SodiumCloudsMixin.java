package pl.hammershop.client.fabric.mixin;

//#if MC < 1.21
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.renderer.DimensionSpecialEffects;
import net.minecraft.world.phys.Vec3;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;
import pl.hammershop.client.fabric.WorldLook;

/**
 * Chmury with Sodium 0.4 / 0.5 (game versions before 1.21): Sodium replaces the game's cloud drawing with its own
 * renderer, which asks the level for the same colour and height – so they are changed there too. Without Sodium this
 * mixin finds nothing to change and does nothing.
 */
@Pseudo
@Mixin(targets = "me.jellysquid.mods.sodium.client.render.immediate.CloudRenderer", remap = false)
public abstract class SodiumCloudsMixin {
    @Redirect(method = "render", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/multiplayer/ClientLevel;getCloudColor(F)Lnet/minecraft/world/phys/Vec3;", remap = true), require = 0)
    private Vec3 hammer$color(ClientLevel level, float partialTick) {
        Vec3 c = level.getCloudColor(partialTick);
        float[] own = WorldLook.cloudColor((float) c.x, (float) c.y, (float) c.z);
        return own == null ? c : new Vec3(own[0], own[1], own[2]);
    }

    @Redirect(method = "render", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/DimensionSpecialEffects;getCloudHeight()F", remap = true), require = 0)
    private float hammer$height(DimensionSpecialEffects effects) {
        return WorldLook.cloudHeight(effects.getCloudHeight());
    }
}
//#endif
