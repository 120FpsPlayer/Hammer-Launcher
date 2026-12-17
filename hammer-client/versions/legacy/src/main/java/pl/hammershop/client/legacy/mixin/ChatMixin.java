package pl.hammershop.client.legacy.mixin;

import net.minecraft.entity.player.ClientPlayerEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.legacy.LegacyPlatform;

/** Our own client commands (a click on a chat action, the chat calculator) never reach the server. */
@Mixin(ClientPlayerEntity.class)
public abstract class ChatMixin {
    @Inject(method = "sendChatMessage", at = @At("HEAD"), cancellable = true)
    private void hammer$said(String message, CallbackInfo ci) {
        if (LegacyPlatform.ownChat(message)) ci.cancel();
    }
}
