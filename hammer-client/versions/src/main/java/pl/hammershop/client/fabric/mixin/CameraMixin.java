package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.Camera;
import net.minecraft.world.entity.Entity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.fabric.FabricPlatform;

/**
 * Freelook: the camera looks where the freelook module says, the player keeps facing where they were. 1.7 sneaking
 * (the 1.7 animations module): the camera goes down and up at once instead of gliding.
 */
@Mixin(Camera.class)
public abstract class CameraMixin {
    @Shadow
    private Entity entity;
    @Shadow
    private float eyeHeight;
    @Shadow
    private float eyeHeightOld;

    @Inject(method = "tick", at = @At("TAIL"))
    private void hammer$oldSneak(CallbackInfo ci) {
        if (entity != null && (FabricPlatform.oldHands() & FabricPlatform.OLD_SNEAK) != 0) {
            eyeHeight = entity.getEyeHeight();
            eyeHeightOld = eyeHeight;
        }
    }

    @ModifyVariable(method = "setRotation", at = @At("HEAD"), argsOnly = true, ordinal = 0)
    private float hammer$yaw(float yaw) {
        return Hammer.freelook() ? Hammer.freelookYaw() : yaw;
    }

    @ModifyVariable(method = "setRotation", at = @At("HEAD"), argsOnly = true, ordinal = 1)
    private float hammer$pitch(float pitch) {
        return Hammer.freelook() ? Hammer.freelookPitch() : pitch;
    }
}
