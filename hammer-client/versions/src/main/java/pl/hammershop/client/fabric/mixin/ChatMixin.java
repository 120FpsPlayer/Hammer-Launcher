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
    //#else
    @ModifyVariable(method = "addMessage(Lnet/minecraft/network/chat/Component;Lnet/minecraft/network/chat/MessageSignature;Lnet/minecraft/client/GuiMessageTag;)V", at = @At("HEAD"), argsOnly = true)
    //#endif
    private Component hammer$time(Component message) {
        return FabricPlatform.chat(message, (ChatAccessor) (Object) this);
    }

    //#if MC >= 26.1
    @Inject(method = "addMessage", at = @At("TAIL"))
    //#else
    @Inject(method = "addMessage(Lnet/minecraft/network/chat/Component;Lnet/minecraft/network/chat/MessageSignature;Lnet/minecraft/client/GuiMessageTag;)V", at = @At("TAIL"))
    //#endif
    private void hammer$added(CallbackInfo ci) {
        FabricPlatform.chatAdded((ChatAccessor) (Object) this);
    }

    @Inject(method = "addMessageToDisplayQueue", at = @At("HEAD"), cancellable = true)
    private void hammer$tab(GuiMessage message, CallbackInfo ci) {
        if (!FabricPlatform.chatShows(message.content())) ci.cancel();
    }

    @ModifyConstant(method = {"addMessageToDisplayQueue", "addMessageToQueue", "addRecentChat"}, constant = @Constant(intValue = 100))
    private int hammer$history(int limit) {
        return Hammer.chatHistory(limit);
    }
}
