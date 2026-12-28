package pl.hammershop.client.fabric.mixin;

//#if MC >= 26.3
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.llamalad7.mixinextras.sugar.Local;
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.item.ItemStackRenderState;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.HumanoidArm;
import net.minecraft.world.item.ItemStack;
import org.spongepowered.asm.mixin.injection.At;
import pl.hammershop.client.fabric.Opts;
//#else
import com.llamalad7.mixinextras.injector.wrapmethod.WrapMethod;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.mojang.blaze3d.vertex.PoseStack;
//#if MC >= 1.21.9
import net.minecraft.client.renderer.SubmitNodeCollector;
//#else
import net.minecraft.client.renderer.MultiBufferSource;
//#endif
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.item.ItemDisplayContext;
import net.minecraft.world.item.ItemStack;
//#endif
import org.spongepowered.asm.mixin.Mixin;
import pl.hammershop.client.fabric.HeldLook;

/**
 * An item in a hand in first person (up to 1.21.1 in third person too): its look goes through HeldLook – the size, the glow
 * and the light round it of „Kuźnia stylów”, a reforged skin. The game's own drawing is called from there.
 */
//#if MC >= 26.3
@Mixin(net.minecraft.client.renderer.FirstPersonHandsAndItemsRenderer.class)
//#else
@Mixin(net.minecraft.client.renderer.ItemInHandRenderer.class)
//#endif
public abstract class HeldItemMixin {
    //#if MC >= 26.3
    @WrapOperation(method = "submitArmWithItem", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/item/ItemStackRenderState;submit(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;III)V"))
    private void hammer$held(ItemStackRenderState item, PoseStack pose, SubmitNodeCollector out, int light, int overlay, int outline, Operation<Void> original,
            @Local(argsOnly = true) ItemStack stack, @Local(argsOnly = true) InteractionHand hand) {
        Minecraft mc = Minecraft.getInstance();
        boolean left = hand == InteractionHand.MAIN_HAND == (Opts.mainHand(mc.options) == HumanoidArm.LEFT);
        HeldLook.draw(pose, out, light, stack, true, left, mc.player, l -> original.call(item, pose, out, l, overlay, outline));
    }
    //#elif MC >= 1.21.9
    @WrapMethod(method = "renderItem")
    private void hammer$held(LivingEntity holder, ItemStack stack, ItemDisplayContext context, PoseStack pose, SubmitNodeCollector out, int light, Operation<Void> original) {
        HeldLook.draw(pose, out, light, stack, HeldLook.first(context), HeldLook.left(context), HeldLook.inHand(context) ? holder : null, l -> original.call(holder, stack, context, pose, out, l));
    }
    //#elif MC >= 1.21.5
    @WrapMethod(method = "renderItem")
    private void hammer$held(LivingEntity holder, ItemStack stack, ItemDisplayContext context, PoseStack pose, MultiBufferSource out, int light, Operation<Void> original) {
        HeldLook.draw(pose, out, light, stack, HeldLook.first(context), HeldLook.left(context), HeldLook.inHand(context) ? holder : null, l -> original.call(holder, stack, context, pose, out, l));
    }
    //#else
    @WrapMethod(method = "renderItem")
    private void hammer$held(LivingEntity holder, ItemStack stack, ItemDisplayContext context, boolean leftHand, PoseStack pose, MultiBufferSource out, int light, Operation<Void> original) {
        HeldLook.draw(pose, out, light, stack, HeldLook.first(context), leftHand, HeldLook.inHand(context) ? holder : null, l -> original.call(holder, stack, context, leftHand, pose, out, l));
    }
    //#endif
}
