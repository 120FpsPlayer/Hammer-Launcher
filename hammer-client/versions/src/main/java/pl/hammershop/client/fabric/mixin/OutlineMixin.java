package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.renderer.LevelRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import pl.hammershop.client.Hammer;
//#if MC >= 1.21.2
import org.spongepowered.asm.mixin.injection.ModifyVariable;
//#else
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.world.phys.shapes.VoxelShape;
//#endif

/**
 * The outline of the block you aim at (Visuals.BlockOutline): its colour, from 1.21.11 on its thickness too. With the
 * game's „high contrast” outline on, the thick black line behind it stays black.
 */
@Mixin(LevelRenderer.class)
public abstract class OutlineMixin {
    //#if MC >= 1.21.2
    //#if MC >= 26.2
    @ModifyVariable(method = "submitHitOutline", at = @At("HEAD"), argsOnly = true)
    //#else
    @ModifyVariable(method = "renderHitOutline", at = @At("HEAD"), argsOnly = true)
    //#endif
    private int hammer$color(int color) {
        return color == 0xFF000000 ? color : Hammer.outlineColor(color);
    }
    //#endif

    //#if MC >= 1.21.11
    //#if MC >= 26.2
    @ModifyVariable(method = "submitHitOutline", at = @At("HEAD"), argsOnly = true)
    //#else
    @ModifyVariable(method = "renderHitOutline", at = @At("HEAD"), argsOnly = true)
    //#endif
    private float hammer$width(float width) {
        return Hammer.outlineWidth(width);
    }
    //#endif

    //#if MC < 1.21.2
    // 1.21.1: the colour is written into the call that draws the shape (black, 40 %).
    @WrapOperation(method = "renderHitOutline", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/LevelRenderer;renderShape(Lcom/mojang/blaze3d/vertex/PoseStack;Lcom/mojang/blaze3d/vertex/VertexConsumer;Lnet/minecraft/world/phys/shapes/VoxelShape;DDDFFFF)V"))
    private void hammer$shape(PoseStack pose, VertexConsumer lines, VoxelShape shape, double x, double y, double z, float r, float g, float b, float a, Operation<Void> original) {
        int vanilla = (Math.round(a * 255f) << 24) | (Math.round(r * 255f) << 16) | (Math.round(g * 255f) << 8) | Math.round(b * 255f);
        int c = Hammer.outlineColor(vanilla);
        if (c == vanilla) {
            original.call(pose, lines, shape, x, y, z, r, g, b, a);
            return;
        }
        original.call(pose, lines, shape, x, y, z, ((c >> 16) & 0xFF) / 255f, ((c >> 8) & 0xFF) / 255f, (c & 0xFF) / 255f, ((c >>> 24) & 0xFF) / 255f);
    }
    //#endif
}
