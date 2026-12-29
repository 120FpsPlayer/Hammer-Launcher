package pl.hammershop.client.fabric.mixin;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.FabricPlatform;
//#if MC >= 1.21.11
import net.minecraft.client.model.player.PlayerModel;
//#else
import net.minecraft.client.model.PlayerModel;
//#endif
//#if MC >= 1.21.9
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
//#elif MC >= 1.21.2
import net.minecraft.client.renderer.entity.state.PlayerRenderState;
//#else
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.world.entity.LivingEntity;
//#endif

/** Emotki, „Chód” and „Poza”: once the game has posed a player's model, the way that player walks or stands – or the emote they play – goes on top. */
@Mixin(PlayerModel.class)
public abstract class EmoteMixin {
    //#if MC >= 1.21.9
    @Inject(method = "setupAnim(Lnet/minecraft/client/renderer/entity/state/AvatarRenderState;)V", at = @At("TAIL"))
    private void hammer$emote(AvatarRenderState state, CallbackInfo ci) {
        FabricPlatform.emotePose((PlayerModel) (Object) this, state.id, state.walkAnimationPos, state.walkAnimationSpeed, state.rightArmPose, state.leftArmPose);
    }
    //#elif MC >= 1.21.2
    @Inject(method = "setupAnim(Lnet/minecraft/client/renderer/entity/state/PlayerRenderState;)V", at = @At("TAIL"))
    private void hammer$emote(PlayerRenderState state, CallbackInfo ci) {
        //#if MC >= 1.21.4
        FabricPlatform.emotePose((PlayerModel) (Object) this, state.id, state.walkAnimationPos, state.walkAnimationSpeed, state.rightArmPose, state.leftArmPose);
        //#else
        FabricPlatform.emotePose((PlayerModel) (Object) this, state.id, state.walkAnimationPos, state.walkAnimationSpeed,
            net.minecraft.client.renderer.entity.player.PlayerRenderer.getArmPose(state, net.minecraft.world.entity.HumanoidArm.RIGHT), net.minecraft.client.renderer.entity.player.PlayerRenderer.getArmPose(state, net.minecraft.world.entity.HumanoidArm.LEFT));
        //#endif
    }
    //#else
    @Inject(method = "setupAnim(Lnet/minecraft/world/entity/LivingEntity;FFFFF)V", at = @At("TAIL"))
    private void hammer$emote(LivingEntity entity, float limbSwing, float limbSwingAmount, float ageInTicks, float headYaw, float headPitch, CallbackInfo ci) {
        // the first-person hand is posed with all zeros: it keeps the game's pose
        if (entity instanceof AbstractClientPlayer player && ageInTicks != 0f) FabricPlatform.emotePose((PlayerModel<?>) (Object) this, player, limbSwing, limbSwingAmount, ((PlayerModel<?>) (Object) this).rightArmPose, ((PlayerModel<?>) (Object) this).leftArmPose);
    }
    //#endif
}
