package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.21.2
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.llamalad7.mixinextras.sugar.Local;
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.player.AbstractClientPlayer;
//#if MC >= 1.21.9
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
//#else
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.entity.state.PlayerRenderState;
//#endif
import net.minecraft.client.renderer.entity.layers.ItemInHandLayer;
import net.minecraft.world.entity.HumanoidArm;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import pl.hammershop.client.fabric.HeldLook;

/** An item in a player's hand seen from outside (from 1.21.2 on the game draws it apart from the first person): through HeldLook, as in HeldItemMixin. */
@Mixin(ItemInHandLayer.class)
public abstract class HeldLayerMixin {
    //#if MC >= 1.21.9
    @WrapOperation(method = "submitArmWithItem", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/item/ItemStackRenderState;submit(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;III)V"))
    private void hammer$held(net.minecraft.client.renderer.item.ItemStackRenderState item, PoseStack pose, SubmitNodeCollector out, int light, int overlay, int outline, Operation<Void> original,
            @Local(argsOnly = true) net.minecraft.client.renderer.entity.state.ArmedEntityRenderState state, @Local(argsOnly = true) HumanoidArm arm) {
        AbstractClientPlayer player = state instanceof AvatarRenderState p ? HeldLook.player(p.id) : null;
        HeldLook.draw(pose, out, light, HeldLook.inArm(player, arm), false, arm == HumanoidArm.LEFT, player, l -> original.call(item, pose, out, l, overlay, outline));
    }
    //#elif MC >= 1.21.4
    @WrapOperation(method = "renderArmWithItem", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/item/ItemStackRenderState;render(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;II)V"))
    private void hammer$held(net.minecraft.client.renderer.item.ItemStackRenderState item, PoseStack pose, MultiBufferSource out, int light, int overlay, Operation<Void> original,
            @Local(argsOnly = true) net.minecraft.client.renderer.entity.state.ArmedEntityRenderState state, @Local(argsOnly = true) HumanoidArm arm) {
        AbstractClientPlayer player = state instanceof PlayerRenderState p ? HeldLook.player(p.id) : null;
        HeldLook.draw(pose, out, light, HeldLook.inArm(player, arm), false, arm == HumanoidArm.LEFT, player, l -> original.call(item, pose, out, l, overlay));
    }
    //#else
    @WrapOperation(method = "renderArmWithItem", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/entity/ItemRenderer;render(Lnet/minecraft/world/item/ItemStack;Lnet/minecraft/world/item/ItemDisplayContext;ZLcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;IILnet/minecraft/client/resources/model/BakedModel;)V"))
    private void hammer$held(net.minecraft.client.renderer.entity.ItemRenderer items, net.minecraft.world.item.ItemStack stack, net.minecraft.world.item.ItemDisplayContext context, boolean left, PoseStack pose,
            MultiBufferSource out, int light, int overlay, net.minecraft.client.resources.model.BakedModel model, Operation<Void> original,
            @Local(argsOnly = true) net.minecraft.client.renderer.entity.state.LivingEntityRenderState state) {
        AbstractClientPlayer player = state instanceof PlayerRenderState p ? HeldLook.player(p.id) : null;
        HeldLook.draw(pose, out, light, stack, false, left, player, l -> original.call(items, stack, context, left, pose, out, l, overlay, model));
    }
    //#endif
}
//#endif
