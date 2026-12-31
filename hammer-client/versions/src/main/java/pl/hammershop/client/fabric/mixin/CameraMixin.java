package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.Camera;
import net.minecraft.world.entity.Entity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyArg;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.fabric.FabricPlatform;

/**
 * Freelook: the camera looks where the freelook module says, the player keeps facing where they were. 1.7 sneaking
 * (the 1.7 animations module): the camera goes down and up at once instead of gliding. Photo mode: the game's own
 * third-person camera at the distance picked there (the game still pulls it in front of any block in the way) and
 * tilted to the side. An entrance ({@link pl.hammershop.client.core.Arrival}): the same camera flies out and back in.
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
        return Hammer.cameraYaw(yaw);
    }

    @ModifyVariable(method = "setRotation", at = @At("HEAD"), argsOnly = true, ordinal = 1)
    private float hammer$pitch(float pitch) {
        return Hammer.cameraPitch(pitch);
    }

    //#if MC >= 1.19.3
    /** The game turns the camera with rotationYXZ(yaw, pitch, 0): the last number is the tilt to the side. */
    @ModifyArg(method = "setRotation", at = @At(value = "INVOKE", target = "Lorg/joml/Quaternionf;rotationYXZ(FFF)Lorg/joml/Quaternionf;", remap = false), index = 2)
    private float hammer$roll(float roll) {
        return Hammer.cameraRoll(roll);
    }
    //#endif

    // A replay: the camera stands where the figure stood, before the game moves it back (and stops it at the first block).
    @ModifyVariable(method = "setPosition(DDD)V", at = @At("HEAD"), argsOnly = true, ordinal = 0)
    private double hammer$x(double x) {
        return Hammer.cameraAt(0, x);
    }

    @ModifyVariable(method = "setPosition(DDD)V", at = @At("HEAD"), argsOnly = true, ordinal = 1)
    private double hammer$y(double y) {
        return Hammer.cameraAt(1, y);
    }

    @ModifyVariable(method = "setPosition(DDD)V", at = @At("HEAD"), argsOnly = true, ordinal = 2)
    private double hammer$z(double z) {
        return Hammer.cameraAt(2, z);
    }

    /** How far behind the player the camera may go; the method itself then stops at the first block in the way. */
    @ModifyVariable(method = "getMaxZoom", at = @At("HEAD"), argsOnly = true)
    //#if MC >= 1.21
    private float hammer$distance(float distance) {
        return Hammer.cameraDistance(distance);
    }
    //#else
    private double hammer$distance(double distance) {
        return Hammer.cameraDistance((float) distance);
    }
    //#endif
}
