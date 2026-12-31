package pl.hammershop.client.fabric.mixin;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import net.minecraft.client.player.AbstractClientPlayer;
import pl.hammershop.client.fabric.TitleRenderer;
//#if MC >= 1.21.9
import net.minecraft.client.renderer.entity.player.AvatarRenderer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.world.entity.Avatar;
//#elif MC >= 1.21.2
import net.minecraft.client.renderer.entity.player.PlayerRenderer;
import net.minecraft.client.renderer.entity.state.PlayerRenderState;
//#else
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.entity.player.PlayerRenderer;
import net.minecraft.network.chat.Component;
//#endif

/**
 * The name of a player with a high hat (or a halo) hangs over it, not in it ({@link TitleRenderer#lift}), and a friend's is written in colour
 * („Znajomi na kolorowo”). Only its place and colour change, never whether it shows; never required.
 */
//#if MC >= 1.21.9
@Mixin(AvatarRenderer.class)
//#else
@Mixin(PlayerRenderer.class)
//#endif
public abstract class NameLiftMixin {
    //#if MC >= 1.21.9
    @Inject(method = "extractRenderState(Lnet/minecraft/world/entity/Avatar;Lnet/minecraft/client/renderer/entity/state/AvatarRenderState;F)V", at = @At("TAIL"), require = 0)
    private void hammer$name(Avatar entity, AvatarRenderState state, float partial, CallbackInfo ci) {
        if (state.nameTagAttachment == null || !(entity instanceof AbstractClientPlayer player)) return;
        double up = TitleRenderer.lift(player);
        if (up > 0) state.nameTagAttachment = state.nameTagAttachment.add(0, up, 0);
        net.minecraft.network.chat.Component friend = pl.hammershop.client.fabric.FabricPlatform.overHead(player, state.nameTag);
        if (friend != null) state.nameTag = friend;
    }
    //#elif MC >= 1.21.2
    @Inject(method = "extractRenderState(Lnet/minecraft/client/player/AbstractClientPlayer;Lnet/minecraft/client/renderer/entity/state/PlayerRenderState;F)V", at = @At("TAIL"), require = 0)
    private void hammer$name(AbstractClientPlayer player, PlayerRenderState state, float partial, CallbackInfo ci) {
        if (state.nameTagAttachment == null) return;
        double up = TitleRenderer.lift(player);
        if (up > 0) state.nameTagAttachment = state.nameTagAttachment.add(0, up, 0);
        net.minecraft.network.chat.Component friend = pl.hammershop.client.fabric.FabricPlatform.overHead(player, state.nameTag);
        if (friend != null) state.nameTag = friend;
    }
    //#elif MC >= 1.20.5
    @Inject(method = "renderNameTag(Lnet/minecraft/client/player/AbstractClientPlayer;Lnet/minecraft/network/chat/Component;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;IF)V",
        at = @At(value = "INVOKE", target = "Lcom/mojang/blaze3d/vertex/PoseStack;pushPose()V", ordinal = 0, shift = At.Shift.AFTER), require = 0)
    private void hammer$name(AbstractClientPlayer player, Component name, PoseStack pose, MultiBufferSource buffers, int light, float partial, CallbackInfo ci) {
        pose.translate(0.0, TitleRenderer.lift(player), 0.0);
    }

    @org.spongepowered.asm.mixin.injection.ModifyVariable(method = "renderNameTag(Lnet/minecraft/client/player/AbstractClientPlayer;Lnet/minecraft/network/chat/Component;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;IF)V",
        at = @At("HEAD"), argsOnly = true, require = 0)
    private Component hammer$friend(Component name, AbstractClientPlayer player) {
        Component friend = pl.hammershop.client.fabric.FabricPlatform.overHead(player, name);
        return friend != null ? friend : name;
    }
    //#else
    @Inject(method = "renderNameTag(Lnet/minecraft/client/player/AbstractClientPlayer;Lnet/minecraft/network/chat/Component;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;I)V",
        at = @At(value = "INVOKE", target = "Lcom/mojang/blaze3d/vertex/PoseStack;pushPose()V", ordinal = 0, shift = At.Shift.AFTER), require = 0)
    private void hammer$name(AbstractClientPlayer player, Component name, PoseStack pose, MultiBufferSource buffers, int light, CallbackInfo ci) {
        pose.translate(0.0, TitleRenderer.lift(player), 0.0);
    }

    @org.spongepowered.asm.mixin.injection.ModifyVariable(method = "renderNameTag(Lnet/minecraft/client/player/AbstractClientPlayer;Lnet/minecraft/network/chat/Component;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/MultiBufferSource;I)V",
        at = @At("HEAD"), argsOnly = true, require = 0)
    private Component hammer$friend(Component name, AbstractClientPlayer player) {
        Component friend = pl.hammershop.client.fabric.FabricPlatform.overHead(player, name);
        return friend != null ? friend : name;
    }
    //#endif
}
