package pl.hammershop.client.fabric.mixin;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.Constant;
import org.spongepowered.asm.mixin.injection.ModifyConstant;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Styles208Scene;

/** „Kuźnia stylów” – how fast an End Crystal turns: the game turns it three degrees a tick. Its floating up and down stays the game's. */
//#if MC >= 1.21.11
@Mixin(net.minecraft.client.model.object.crystal.EndCrystalModel.class)
//#elif MC >= 1.21.2
@Mixin(net.minecraft.client.model.EndCrystalModel.class)
//#else
@Mixin(net.minecraft.client.renderer.entity.EndCrystalRenderer.class)
//#endif
public abstract class CrystalSpinMixin {
    //#if MC >= 1.21.2
    @ModifyConstant(method = "setupAnim(Lnet/minecraft/client/renderer/entity/state/EndCrystalRenderState;)V", constant = @Constant(floatValue = 3.0F), require = 0)
    //#else
    @ModifyConstant(method = "render(Lnet/minecraft/world/entity/boss/enderdragon/EndCrystal;FFLcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;I)V", constant = @Constant(floatValue = 3.0F), require = 0)
    //#endif
    private float hammer$spin(float degrees) {
        return degrees * Styles208Scene.speed(Hammer.style("crystal"));
    }
}
