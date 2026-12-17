package pl.hammershop.client.fabric.mixin;

import com.llamalad7.mixinextras.sugar.Local;
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.Minecraft;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.HumanoidArm;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.Hammer;

/**
 * Hands in first person (Visuals.Hands): each hand with its item is drawn smaller or bigger around where it stands,
 * moved up or down and sideways, and the other hand (shield, totem) can sit lower. One push of the pose around the
 * game's own drawing of that hand, taken back after it.
 */
//#if MC >= 26.3
@Mixin(net.minecraft.client.renderer.FirstPersonHandsAndItemsRenderer.class)
//#else
@Mixin(net.minecraft.client.renderer.ItemInHandRenderer.class)
//#endif
public abstract class HandsMixin {
    /** Where the game puts a hand (applyItemArmTransform): x for the right arm, y, z. Scaled around this point. */
    @Unique
    private static final float HAND_X = 0.56f, HAND_Y = -0.52f, HAND_Z = -0.72f;

    @Unique
    private PoseStack hammer$pushed;

    //#if MC >= 26.2
    @Inject(method = "submitArmWithItem", at = @At("HEAD"))
    //#else
    @Inject(method = "renderArmWithItem", at = @At("HEAD"))
    //#endif
    private void hammer$hand(CallbackInfo ci, @Local(argsOnly = true) InteractionHand hand, @Local(argsOnly = true) PoseStack pose) {
        hammer$pushed = null;
        boolean main = hand == InteractionHand.MAIN_HAND;
        float[] t = Hammer.hand(main);
        if (t == null || pose == null) return;
        HumanoidArm mainArm = pl.hammershop.client.fabric.Opts.mainHand(Minecraft.getInstance().options);
        HumanoidArm arm = main ? mainArm : mainArm.getOpposite();
        float side = arm == HumanoidArm.RIGHT ? 1f : -1f;
        float x = side * HAND_X;
        pose.pushPose();
        pose.translate(x + side * t[1], HAND_Y + t[2], HAND_Z);
        pose.scale(t[0], t[0], t[0]);
        pose.translate(-x, -HAND_Y, -HAND_Z);
        hammer$pushed = pose;
    }

    //#if MC >= 26.2
    @Inject(method = "submitArmWithItem", at = @At("RETURN"))
    //#else
    @Inject(method = "renderArmWithItem", at = @At("RETURN"))
    //#endif
    private void hammer$handDone(CallbackInfo ci) {
        if (hammer$pushed != null) {
            hammer$pushed.popPose();
            hammer$pushed = null;
        }
    }
}
