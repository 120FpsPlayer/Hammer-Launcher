package pl.hammershop.client.fabric.mixin;

import com.llamalad7.mixinextras.sugar.Local;
import net.minecraft.world.item.ItemDisplayContext;
import net.minecraft.world.item.ItemStack;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import pl.hammershop.client.fabric.ItemSkinRenderer;

/**
 * Item skins (see ItemSkinRenderer): where the game picks the model of an item in somebody's hand, a player who wears
 * a skin for that kind of item gets the skin's model. The item itself is never touched – the game draws the same
 * stack, with its glint and the bow's pull. Minecraft 1.21.4+ picks an item model by name; older versions pick a
 * baked model in the item renderer.
 */
//#if MC >= 1.21.4
@Mixin(net.minecraft.client.renderer.item.ItemModelResolver.class)
//#else
@Mixin(net.minecraft.client.renderer.entity.ItemRenderer.class)
//#endif
public abstract class ItemSkinMixin {
    //#if MC >= 1.21.4
    @org.spongepowered.asm.mixin.injection.ModifyVariable(method = "appendItemLayers", at = @At("STORE"), ordinal = 0)
    private net.minecraft.resources.Identifier hammer$skin(net.minecraft.resources.Identifier model, @Local(argsOnly = true) ItemStack stack,
            @Local(argsOnly = true) ItemDisplayContext context,
            //#if MC >= 1.21.9
            @Local(argsOnly = true) net.minecraft.world.entity.ItemOwner owner) {
        net.minecraft.world.entity.LivingEntity holder = owner == null ? null : owner.asLivingEntity();
            //#else
            @Local(argsOnly = true) net.minecraft.world.entity.LivingEntity holder) {
            //#endif
        net.minecraft.resources.Identifier skin = ItemSkinRenderer.model(stack, context, holder);
        return skin != null ? skin : model;
    }
    //#else
    // the item in a hand: first person (and everybody's on 1.21.1) comes through renderStatic, third person on
    // 1.21.2 / 1.21.3 through resolveItemModel; the inventory asks getModel itself and keeps the real item
    //#if MC < 1.17
    // (before 1.17 without the seed)
    @com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation(method = "renderStatic(Lnet/minecraft/world/entity/LivingEntity;Lnet/minecraft/world/item/ItemStack;Lnet/minecraft/world/item/ItemDisplayContext;ZLcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;Lnet/minecraft/world/level/Level;II)V",
            at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/entity/ItemRenderer;getModel(Lnet/minecraft/world/item/ItemStack;Lnet/minecraft/world/level/Level;Lnet/minecraft/world/entity/LivingEntity;)Lnet/minecraft/client/resources/model/BakedModel;"))
    private net.minecraft.client.resources.model.BakedModel hammer$skin(net.minecraft.client.renderer.entity.ItemRenderer renderer, ItemStack stack,
            net.minecraft.world.level.Level level, net.minecraft.world.entity.LivingEntity holder,
            com.llamalad7.mixinextras.injector.wrapoperation.Operation<net.minecraft.client.resources.model.BakedModel> original,
            @Local(argsOnly = true) ItemDisplayContext context) {
        net.minecraft.client.resources.model.BakedModel skin = ItemSkinRenderer.baked(stack, context, holder, level, 0);
        return skin != null ? skin : original.call(renderer, stack, level, holder);
    }
    //#else
    //#if MC >= 1.21.2
    @com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation(method = {"renderStatic(Lnet/minecraft/world/entity/LivingEntity;Lnet/minecraft/world/item/ItemStack;Lnet/minecraft/world/item/ItemDisplayContext;ZLcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;Lnet/minecraft/world/level/Level;III)V", "resolveItemModel"},
    //#else
    @com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation(method = "renderStatic(Lnet/minecraft/world/entity/LivingEntity;Lnet/minecraft/world/item/ItemStack;Lnet/minecraft/world/item/ItemDisplayContext;ZLcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;Lnet/minecraft/world/level/Level;III)V",
    //#endif
            at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/entity/ItemRenderer;getModel(Lnet/minecraft/world/item/ItemStack;Lnet/minecraft/world/level/Level;Lnet/minecraft/world/entity/LivingEntity;I)Lnet/minecraft/client/resources/model/BakedModel;"))
    private net.minecraft.client.resources.model.BakedModel hammer$skin(net.minecraft.client.renderer.entity.ItemRenderer renderer, ItemStack stack,
            net.minecraft.world.level.Level level, net.minecraft.world.entity.LivingEntity holder, int seed,
            com.llamalad7.mixinextras.injector.wrapoperation.Operation<net.minecraft.client.resources.model.BakedModel> original,
            @Local(argsOnly = true) ItemDisplayContext context) {
        net.minecraft.client.resources.model.BakedModel skin = ItemSkinRenderer.baked(stack, context, holder, level, seed);
        return skin != null ? skin : original.call(renderer, stack, level, holder, seed);
    }
    //#endif

    // a trident in a hand is drawn by the game's own 3D model whatever the baked model says ("is it a trident?" just
    // before) – for the model of a skin the answer is no, so the skin itself is drawn
    //#if MC < 1.17
    @com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation(method = "render", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/item/ItemStack;getItem()Lnet/minecraft/world/item/Item;"))
    private net.minecraft.world.item.Item hammer$tridentSkin(ItemStack stack, com.llamalad7.mixinextras.injector.wrapoperation.Operation<net.minecraft.world.item.Item> original,
            @Local(argsOnly = true) net.minecraft.client.resources.model.BakedModel model) {
        net.minecraft.world.item.Item item = original.call(stack);
        return item == net.minecraft.world.item.Items.TRIDENT && ItemSkinRenderer.tridentSkin(model) ? net.minecraft.world.item.Items.STICK : item;
    }
    //#else
    //#if MC >= 1.21.2
    @com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation(method = "renderItem", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/item/ItemStack;is(Lnet/minecraft/world/item/Item;)Z"))
    //#else
    @com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation(method = "render", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/item/ItemStack;is(Lnet/minecraft/world/item/Item;)Z"))
    //#endif
    private boolean hammer$tridentSkin(ItemStack stack, net.minecraft.world.item.Item item, com.llamalad7.mixinextras.injector.wrapoperation.Operation<Boolean> original,
            @Local(argsOnly = true) net.minecraft.client.resources.model.BakedModel model) {
        return original.call(stack, item) && !(item == net.minecraft.world.item.Items.TRIDENT && ItemSkinRenderer.tridentSkin(model));
    }
    //#endif
    //#endif
}
