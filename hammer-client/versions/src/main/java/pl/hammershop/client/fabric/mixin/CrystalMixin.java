package pl.hammershop.client.fabric.mixin;

import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.renderer.entity.EndCrystalRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Styles208;
import pl.hammershop.client.fabric.HeldLook;

/**
 * „Kuźnia stylów” – an End Crystal drawn bigger or smaller round its own middle, bright in the dark and turning at its own
 * speed (CrystalSpinMixin). Only its picture: the entity, its hitbox and what an explosion does are the server's.
 */
@Mixin(EndCrystalRenderer.class)
public abstract class CrystalMixin {
    /** The game doubles the model right before it draws it: ours comes round that, about the crystal's middle (one block up). */
    //#if MC >= 26.1
    @WrapOperation(method = "submit(Lnet/minecraft/client/renderer/entity/state/EndCrystalRenderState;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;Lnet/minecraft/client/renderer/state/level/CameraRenderState;)V",
    //#elif MC >= 1.21.9
    @WrapOperation(method = "submit(Lnet/minecraft/client/renderer/entity/state/EndCrystalRenderState;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;Lnet/minecraft/client/renderer/state/CameraRenderState;)V",
    //#elif MC >= 1.21.2
    @WrapOperation(method = "render(Lnet/minecraft/client/renderer/entity/state/EndCrystalRenderState;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;I)V",
    //#else
    @WrapOperation(method = "render(Lnet/minecraft/world/entity/boss/enderdragon/EndCrystal;FFLcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;I)V",
    //#endif
            at = @At(value = "INVOKE", target = "Lcom/mojang/blaze3d/vertex/PoseStack;scale(FFF)V", ordinal = 0), require = 0)
    private void hammer$size(PoseStack pose, float x, float y, float z, Operation<Void> original) {
        Styles208.Spec s = Hammer.style("crystal");
        float k = s == null ? 1 : s.size() / 100f;
        if (k != 1) {
            pose.translate(0f, 1 - k, 0f);
            pose.scale(k, k, k);
        }
        original.call(pose, x, y, z);
    }

    //#if MC >= 1.21.9
    @org.spongepowered.asm.mixin.injection.Inject(method = "extractRenderState(Lnet/minecraft/world/entity/boss/enderdragon/EndCrystal;Lnet/minecraft/client/renderer/entity/state/EndCrystalRenderState;F)V", at = @At("RETURN"), require = 0)
    private void hammer$bright(net.minecraft.world.entity.boss.enderdragon.EndCrystal crystal, net.minecraft.client.renderer.entity.state.EndCrystalRenderState state, float partial,
            org.spongepowered.asm.mixin.injection.callback.CallbackInfo ci) {
        Styles208.Spec s = Hammer.style("crystal");
        if (s != null) state.lightCoords = HeldLook.bright(state.lightCoords, s.glow());
    }
    //#elif MC >= 1.21.2
    @org.spongepowered.asm.mixin.injection.ModifyVariable(method = "render(Lnet/minecraft/client/renderer/entity/state/EndCrystalRenderState;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;I)V", at = @At("HEAD"), argsOnly = true, require = 0)
    private int hammer$bright(int light) {
        Styles208.Spec s = Hammer.style("crystal");
        return s == null ? light : HeldLook.bright(light, s.glow());
    }
    //#else
    @org.spongepowered.asm.mixin.injection.ModifyVariable(method = "render(Lnet/minecraft/world/entity/boss/enderdragon/EndCrystal;FFLcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;I)V", at = @At("HEAD"), argsOnly = true, require = 0)
    private int hammer$bright(int light) {
        Styles208.Spec s = Hammer.style("crystal");
        return s == null ? light : HeldLook.bright(light, s.glow());
    }
    //#endif
}
