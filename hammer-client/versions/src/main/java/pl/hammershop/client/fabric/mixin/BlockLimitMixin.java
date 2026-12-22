package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.renderer.blockentity.BlockEntityRenderDispatcher;
import net.minecraft.core.BlockPos;
import net.minecraft.world.level.block.entity.BlockEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
//#if MC >= 1.21.10
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
//#else
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
//#endif
import pl.hammershop.client.Hammer;
import pl.hammershop.client.fabric.PerfKinds;

/**
 * „Limit skrzyń i tabliczek”: far chests, signs and other blocks the game draws one by one are skipped (the block
 * being broken keeps its cracks). Never required.
 */
@Mixin(BlockEntityRenderDispatcher.class)
public abstract class BlockLimitMixin {
    //#if MC >= 26.2
    @Inject(method = "tryExtractRenderState", at = @At("HEAD"), cancellable = true, require = 0)
    private void hammer$limit(BlockEntity be, float partial, net.minecraft.client.renderer.feature.ModelFeatureRenderer.CrumblingOverlay breaking, boolean flag,
            CallbackInfoReturnable<net.minecraft.client.renderer.blockentity.state.BlockEntityRenderState> cir) {
        if (breaking == null && hammer$hidden(be)) cir.setReturnValue(null);
    }
    //#elif MC >= 1.21.10
    @Inject(method = "tryExtractRenderState", at = @At("HEAD"), cancellable = true, require = 0)
    private void hammer$limit(BlockEntity be, float partial, net.minecraft.client.renderer.feature.ModelFeatureRenderer.CrumblingOverlay breaking,
            CallbackInfoReturnable<net.minecraft.client.renderer.blockentity.state.BlockEntityRenderState> cir) {
        if (breaking == null && hammer$hidden(be)) cir.setReturnValue(null);
    }
    //#else
    @Inject(method = "render(Lnet/minecraft/world/level/block/entity/BlockEntity;FLcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;)V",
            at = @At("HEAD"), cancellable = true, require = 0)
    private void hammer$limit(BlockEntity be, float partial, com.mojang.blaze3d.vertex.PoseStack stack, net.minecraft.client.renderer.MultiBufferSource buffers, CallbackInfo ci) {
        if (hammer$hidden(be)) ci.cancel();
    }
    //#endif

    @Unique
    private static boolean hammer$hidden(BlockEntity be) {
        if (be == null || !Hammer.limitsBlocks()) return false;
        int kind = PerfKinds.of(be);
        if (kind < 0) return false;
        BlockPos p = be.getBlockPos();
        return Hammer.hideBlockEntity(kind, p.getX() + 0.5, p.getY() + 0.5, p.getZ() + 0.5);
    }
}
