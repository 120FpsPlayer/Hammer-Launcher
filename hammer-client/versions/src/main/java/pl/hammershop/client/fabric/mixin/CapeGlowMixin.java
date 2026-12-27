package pl.hammershop.client.fabric.mixin;

import com.mojang.blaze3d.vertex.PoseStack;
//#if MC >= 1.21.9
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
//#else
import net.minecraft.client.renderer.MultiBufferSource;
//#endif
import net.minecraft.client.renderer.entity.layers.CapeLayer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import com.llamalad7.mixinextras.sugar.Local;
import pl.hammershop.client.fabric.FabricPlatform;
import pl.hammershop.client.fabric.HeldLook;

/** „Przekuwanie” – a reforged cape that glows: bright in the dark, with a soft light round it. */
@Mixin(CapeLayer.class)
public abstract class CapeGlowMixin {
    //#if MC >= 1.21.2
    @org.spongepowered.asm.mixin.Shadow
    @org.spongepowered.asm.mixin.Final
    //#if MC >= 1.21.9
    private net.minecraft.client.model.HumanoidModel<AvatarRenderState> model;
    //#else
    private net.minecraft.client.model.HumanoidModel<net.minecraft.client.renderer.entity.state.PlayerRenderState> model;
    //#endif
    //#endif

    //#if MC >= 1.21.9
    @org.spongepowered.asm.mixin.Unique
    private static final String DRAW = "submit(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;ILnet/minecraft/client/renderer/entity/state/AvatarRenderState;FF)V";

    @ModifyVariable(method = DRAW, at = @At("HEAD"), argsOnly = true, ordinal = 0, require = 0)
    private int hammer$bright(int light, @Local(argsOnly = true) AvatarRenderState state) {
        return HeldLook.capeLight(HeldLook.player(state.id), light);
    }

    @Inject(method = DRAW, at = @At(value = "INVOKE", target = "Lcom/mojang/blaze3d/vertex/PoseStack;popPose()V"), require = 0)
    private void hammer$glow(PoseStack pose, SubmitNodeCollector out, int light, AvatarRenderState state, float a, float b, CallbackInfo ci) {
        int glow = FabricPlatform.capeGlow(HeldLook.player(state.id));
        if (glow < 0) return;
        model.setupAnim(state); // (where the cape hangs in this frame)
        HeldLook.capeShine(pose, out, glow, model.body);
    }
    //#elif MC >= 1.21.2
    @org.spongepowered.asm.mixin.Unique
    private static final String DRAW = "render(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;ILnet/minecraft/client/renderer/entity/state/PlayerRenderState;FF)V";

    @ModifyVariable(method = DRAW, at = @At("HEAD"), argsOnly = true, ordinal = 0, require = 0)
    private int hammer$bright(int light, @Local(argsOnly = true) net.minecraft.client.renderer.entity.state.PlayerRenderState state) {
        return HeldLook.capeLight(HeldLook.player(state.id), light);
    }

    @Inject(method = DRAW, at = @At(value = "INVOKE", target = "Lcom/mojang/blaze3d/vertex/PoseStack;popPose()V"), require = 0)
    private void hammer$glow(PoseStack pose, MultiBufferSource out, int light, net.minecraft.client.renderer.entity.state.PlayerRenderState state, float a, float b, CallbackInfo ci) {
        int glow = FabricPlatform.capeGlow(HeldLook.player(state.id));
        if (glow < 0) return;
        model.setupAnim(state); // (where the cape hangs in this frame)
        HeldLook.capeShine(pose, out, glow, model.body);
    }
    //#else
    @org.spongepowered.asm.mixin.Unique
    private static final String DRAW = "render(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;ILnet/minecraft/client/player/AbstractClientPlayer;FFFFFF)V";

    @ModifyVariable(method = DRAW, at = @At("HEAD"), argsOnly = true, ordinal = 0, require = 0)
    private int hammer$bright(int light, @Local(argsOnly = true) net.minecraft.client.player.AbstractClientPlayer player) {
        return HeldLook.capeLight(player, light);
    }

    @Inject(method = DRAW, at = @At(value = "INVOKE", target = "Lcom/mojang/blaze3d/vertex/PoseStack;popPose()V"), require = 0)
    private void hammer$glow(PoseStack pose, MultiBufferSource out, int light, net.minecraft.client.player.AbstractClientPlayer player, float a, float b, float c, float d, float e, float f, CallbackInfo ci) {
        int glow = FabricPlatform.capeGlow(player);
        if (glow >= 0) HeldLook.capeShine(pose, out, glow, null);
    }
    //#endif
}
