package pl.hammershop.client.fabric.mixin;

import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.renderer.entity.ItemEntityRenderer;
import net.minecraft.util.RandomSource;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import pl.hammershop.client.fabric.FabricPlatform;
//#if MC >= 1.21.4
import net.minecraft.client.renderer.entity.state.ItemClusterRenderState;
import net.minecraft.client.renderer.entity.state.ItemEntityRenderState;
//#else
import com.llamalad7.mixinextras.sugar.Local;
import net.minecraft.client.renderer.entity.ItemRenderer;
import net.minecraft.client.resources.model.BakedModel;
import net.minecraft.world.item.ItemStack;
//#endif
//#if MC >= 1.21.9
import net.minecraft.client.renderer.SubmitNodeCollector;
//#else
import net.minecraft.client.renderer.MultiBufferSource;
//#endif
//#if MC >= 1.21.5
import net.minecraft.world.phys.AABB;
//#endif

/**
 * Item physics (the module): items on the ground keep still instead of bobbing and turning, and flat ones (most
 * items) lie on the ground. The game's own drawing of the item, only placed differently right before it.
 */
@Mixin(ItemEntityRenderer.class)
public abstract class ItemPhysicsMixin {
    //#if MC >= 1.21.9
    @WrapOperation(method = "submit", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/entity/ItemEntityRenderer;submitMultipleFromCount(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;ILnet/minecraft/client/renderer/entity/state/ItemClusterRenderState;Lnet/minecraft/util/RandomSource;Lnet/minecraft/world/phys/AABB;)V"))
    private void hammer$physics(PoseStack pose, SubmitNodeCollector out, int light, ItemClusterRenderState state, RandomSource random, AABB box, Operation<Void> original) {
        FabricPlatform.itemPhysics(pose, !state.item.usesBlockLight(), state instanceof ItemEntityRenderState s ? s.bobOffset : 0f);
        original.call(pose, out, light, state, random, box);
    }
    //#elif MC >= 1.21.5
    @WrapOperation(method = "render", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/entity/ItemEntityRenderer;renderMultipleFromCount(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;ILnet/minecraft/client/renderer/entity/state/ItemClusterRenderState;Lnet/minecraft/util/RandomSource;Lnet/minecraft/world/phys/AABB;)V"))
    private void hammer$physics(PoseStack pose, MultiBufferSource out, int light, ItemClusterRenderState state, RandomSource random, AABB box, Operation<Void> original) {
        FabricPlatform.itemPhysics(pose, !state.item.usesBlockLight(), state instanceof ItemEntityRenderState s ? s.bobOffset : 0f);
        original.call(pose, out, light, state, random, box);
    }
    //#elif MC >= 1.21.4
    @WrapOperation(method = "render", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/entity/ItemEntityRenderer;renderMultipleFromCount(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;ILnet/minecraft/client/renderer/entity/state/ItemClusterRenderState;Lnet/minecraft/util/RandomSource;)V"))
    private void hammer$physics(PoseStack pose, MultiBufferSource out, int light, ItemClusterRenderState state, RandomSource random, Operation<Void> original) {
        FabricPlatform.itemPhysics(pose, !state.item.isGui3d(), state instanceof ItemEntityRenderState s ? s.bobOffset : 0f);
        original.call(pose, out, light, state, random);
    }
    //#elif MC >= 1.21.2
    @WrapOperation(method = "render", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/entity/ItemEntityRenderer;renderMultipleFromCount(Lnet/minecraft/client/renderer/entity/ItemRenderer;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;ILnet/minecraft/world/item/ItemStack;Lnet/minecraft/client/resources/model/BakedModel;ZLnet/minecraft/util/RandomSource;)V"))
    private void hammer$physics(ItemRenderer items, PoseStack pose, MultiBufferSource out, int light, ItemStack stack, BakedModel model, boolean gui3d, RandomSource random, Operation<Void> original,
            @Local(argsOnly = true) net.minecraft.client.renderer.entity.state.ItemEntityRenderState state) {
        FabricPlatform.itemPhysics(pose, !gui3d, state.bobOffset);
        original.call(items, pose, out, light, stack, model, gui3d, random);
    }
    //#elif MC >= 1.20.5
    @WrapOperation(method = "render(Lnet/minecraft/world/entity/item/ItemEntity;FFLcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;I)V", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/entity/ItemEntityRenderer;renderMultipleFromCount(Lnet/minecraft/client/renderer/entity/ItemRenderer;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;ILnet/minecraft/world/item/ItemStack;Lnet/minecraft/client/resources/model/BakedModel;ZLnet/minecraft/util/RandomSource;)V"))
    private void hammer$physics(ItemRenderer items, PoseStack pose, MultiBufferSource out, int light, ItemStack stack, BakedModel model, boolean gui3d, RandomSource random, Operation<Void> original,
            @Local(argsOnly = true) net.minecraft.world.entity.item.ItemEntity entity) {
        FabricPlatform.itemPhysics(pose, !gui3d, entity.bobOffs);
        original.call(items, pose, out, light, stack, model, gui3d, random);
    }
    //#else
    // Before 1.20.5 the items were drawn inside render itself: placed right after the game's bobbing and turning.
    @org.spongepowered.asm.mixin.injection.Inject(method = "render(Lnet/minecraft/world/entity/item/ItemEntity;FFLcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;I)V", at = @At(value = "INVOKE", target = "Lcom/mojang/blaze3d/vertex/PoseStack;mulPose(Lorg/joml/Quaternionf;)V", ordinal = 0, shift = At.Shift.AFTER))
    private void hammer$physics(net.minecraft.world.entity.item.ItemEntity entity, float yaw, float partialTick, PoseStack pose, MultiBufferSource out, int light,
            org.spongepowered.asm.mixin.injection.callback.CallbackInfo ci, @Local(ordinal = 0) boolean gui3d) {
        FabricPlatform.itemPhysics(pose, !gui3d, entity.bobOffs);
    }
    //#endif
}
