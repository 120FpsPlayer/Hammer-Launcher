package pl.hammershop.client.fabric.mixin;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import pl.hammershop.client.fabric.WorldLook;
//#if MC >= 1.21.2
import org.spongepowered.asm.mixin.injection.ModifyVariable;
//#else
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.renderer.DimensionSpecialEffects;
import net.minecraft.world.phys.Vec3;
import org.spongepowered.asm.mixin.injection.Redirect;
//#endif

/**
 * Chmury: the game's clouds in the player's colour (the game's own colour times it – night and rain still darken
 * them) and higher or lower. From 1.21.2 the cloud renderer is handed both; before it the level renderer asks for them.
 */
//#if MC >= 1.21.2
@Mixin(net.minecraft.client.renderer.CloudRenderer.class)
//#else
@Mixin(net.minecraft.client.renderer.LevelRenderer.class)
//#endif
public abstract class CloudLookMixin {
    //#if MC >= 26.3
    @ModifyVariable(method = "prepare(ILnet/minecraft/client/CloudStatus;FILnet/minecraft/world/phys/Vec3;JF)V", at = @At("HEAD"), argsOnly = true, ordinal = 0)
    private int hammer$color(int color) {
        return WorldLook.cloudColor(color);
    }

    @ModifyVariable(method = "prepare(ILnet/minecraft/client/CloudStatus;FILnet/minecraft/world/phys/Vec3;JF)V", at = @At("HEAD"), argsOnly = true, ordinal = 0)
    private float hammer$height(float height) {
        return WorldLook.cloudHeight(height);
    }
    //#elif MC >= 1.21.2
    @ModifyVariable(method = "render", at = @At("HEAD"), argsOnly = true, ordinal = 0)
    private int hammer$color(int color) {
        return WorldLook.cloudColor(color);
    }

    @ModifyVariable(method = "render", at = @At("HEAD"), argsOnly = true, ordinal = 0)
    private float hammer$height(float height) {
        return WorldLook.cloudHeight(height);
    }
    //#else
    // With Sodium 0.4 / 0.5 (1.20.6 and older) MixinPlugin leaves this out – SodiumCloudsMixin does the same there
    @Redirect(method = "renderClouds", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/multiplayer/ClientLevel;getCloudColor(F)Lnet/minecraft/world/phys/Vec3;"))
    private Vec3 hammer$color(ClientLevel level, float partialTick) {
        Vec3 c = level.getCloudColor(partialTick);
        float[] own = WorldLook.cloudColor((float) c.x, (float) c.y, (float) c.z);
        return own == null ? c : new Vec3(own[0], own[1], own[2]);
    }

    @Redirect(method = "renderClouds", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/DimensionSpecialEffects;getCloudHeight()F"))
    private float hammer$height(DimensionSpecialEffects effects) {
        return WorldLook.cloudHeight(effects.getCloudHeight());
    }
    //#endif
}
