package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.components.ChatComponent;
import net.minecraft.client.multiplayer.chat.GuiMessage;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Constant;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.ModifyConstant;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.fabric.FabricPlatform;

/**
 * Chat: the time in front of every new message, the same message again as one with "(x3)", your nick lit up, room
 * for far more than the last 100 messages, and only the messages of the chosen chat tab.
 */
@Mixin(ChatComponent.class)
public abstract class ChatMixin {
    //#if MC >= 26.1
    @ModifyVariable(method = "addMessage", at = @At("HEAD"), argsOnly = true)
    //#elif MC >= 1.19
    @ModifyVariable(method = "addMessage(Lnet/minecraft/network/chat/Component;Lnet/minecraft/network/chat/MessageSignature;Lnet/minecraft/client/GuiMessageTag;)V", at = @At("HEAD"), argsOnly = true)
    //#else
    @ModifyVariable(method = "addMessage(Lnet/minecraft/network/chat/Component;)V", at = @At("HEAD"), argsOnly = true)
    //#endif
    private Component hammer$time(Component message) {
        return FabricPlatform.chat(message, (ChatAccessor) (Object) this);
    }

    //#if MC >= 26.1
    @Inject(method = "addMessage", at = @At("TAIL"))
    //#elif MC >= 1.19
    @Inject(method = "addMessage(Lnet/minecraft/network/chat/Component;Lnet/minecraft/network/chat/MessageSignature;Lnet/minecraft/client/GuiMessageTag;)V", at = @At("TAIL"))
    //#else
    @Inject(method = "addMessage(Lnet/minecraft/network/chat/Component;)V", at = @At("TAIL"))
    //#endif
    private void hammer$added(CallbackInfo ci) {
        FabricPlatform.chatAdded((ChatAccessor) (Object) this);
    }

    //#if MC >= 1.20.5
    @Inject(method = "addMessageToDisplayQueue", at = @At("HEAD"), cancellable = true)
    private void hammer$tab(GuiMessage message, CallbackInfo ci) {
        if (!FabricPlatform.chatShows(message.content())) ci.cancel();
    }

    @ModifyConstant(method = {"addMessageToDisplayQueue", "addMessageToQueue", "addRecentChat"}, constant = @Constant(intValue = 100))
    //#elif MC >= 1.19
    // Before 1.20.5 one private method lays a message out into lines (the first List.add) and keeps it (the second):
    // a message of another chat tab gets no lines but is still kept, so it comes back when its tab is chosen.
    @org.spongepowered.asm.mixin.injection.Redirect(method = "addMessage(Lnet/minecraft/network/chat/Component;Lnet/minecraft/network/chat/MessageSignature;ILnet/minecraft/client/GuiMessageTag;Z)V", at = @At(value = "INVOKE", target = "Ljava/util/List;add(ILjava/lang/Object;)V", ordinal = 0))
    private void hammer$tab(java.util.List<Object> lines, int index, Object line, Component message, net.minecraft.network.chat.MessageSignature signature, int time, net.minecraft.client.GuiMessageTag tag, boolean refresh) {
        if (FabricPlatform.chatShows(message)) lines.add(index, line);
    }
    //#else
    // Before 1.19 the same private method has the line id instead of the signature and the tag.
    @org.spongepowered.asm.mixin.injection.Redirect(method = "addMessage(Lnet/minecraft/network/chat/Component;IIZ)V", at = @At(value = "INVOKE", target = "Ljava/util/List;add(ILjava/lang/Object;)V", ordinal = 0))
    private void hammer$tab(java.util.List<Object> lines, int index, Object line, Component message, int id, int time, boolean refresh) {
        if (FabricPlatform.chatShows(message)) lines.add(index, line);
    }
    //#endif

    //#if MC >= 1.20.5
    //#elif MC >= 1.20.2
    @ModifyConstant(method = {"addMessage(Lnet/minecraft/network/chat/Component;Lnet/minecraft/network/chat/MessageSignature;ILnet/minecraft/client/GuiMessageTag;Z)V", "addRecentChat"}, constant = @Constant(intValue = 100))
    //#elif MC >= 1.19
    @ModifyConstant(method = "addMessage(Lnet/minecraft/network/chat/Component;Lnet/minecraft/network/chat/MessageSignature;ILnet/minecraft/client/GuiMessageTag;Z)V", constant = @Constant(intValue = 100))
    //#else
    @ModifyConstant(method = "addMessage(Lnet/minecraft/network/chat/Component;IIZ)V", constant = @Constant(intValue = 100))
    //#endif
    private int hammer$history(int limit) {
        return Hammer.chatHistory(limit);
    }
}
