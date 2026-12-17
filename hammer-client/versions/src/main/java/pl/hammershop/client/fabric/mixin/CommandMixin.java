package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.multiplayer.ClientPacketListener;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.fabric.FabricPlatform;
//#if MC >= 1.21.6
import net.minecraft.client.gui.screens.Screen;
//#else
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
//#endif

/**
 * Our own client commands never reach the server: a click on coordinates in chat runs "/hammerwp …", which adds
 * them as a waypoint. A chat line that starts with "=" and is a sum is answered by the chat calculator and not sent.
 */
//#if MC >= 1.19.3
@Mixin(ClientPacketListener.class)
public abstract class CommandMixin {
    @Inject(method = "sendChat", at = @At("HEAD"), cancellable = true)
    private void hammer$said(String message, CallbackInfo ci) {
        if (Hammer.ownChat(message)) ci.cancel();
    }

    @Inject(method = "sendCommand", at = @At("HEAD"), cancellable = true)
    private void hammer$typed(String command, CallbackInfo ci) {
        if (Hammer.localCommand(command)) ci.cancel();
    }

    //#if MC >= 1.21.6
    @Inject(method = "sendUnattendedCommand", at = @At("HEAD"), cancellable = true)
    private void hammer$clicked(String command, Screen back, CallbackInfo ci) {
        if (!Hammer.localCommand(command)) return;
        FabricPlatform.setScreen(back); // as the game does after a command from a click
        ci.cancel();
    }
    //#else
    @Inject(method = "sendUnsignedCommand", at = @At("HEAD"), cancellable = true)
    private void hammer$clicked(String command, CallbackInfoReturnable<Boolean> cir) {
        if (Hammer.localCommand(command)) cir.setReturnValue(true);
    }
    //#endif
}
//#elif MC >= 1.19
// Before 1.19.3 the player itself sent chat lines and commands (signed, or unsigned from a click).
@Mixin(net.minecraft.client.player.LocalPlayer.class)
public abstract class CommandMixin {
    @Inject(method = "chatSigned", at = @At("HEAD"), cancellable = true)
    private void hammer$said(String message, net.minecraft.network.chat.Component preview, CallbackInfo ci) {
        if (Hammer.ownChat(message)) ci.cancel();
    }

    @Inject(method = "commandSigned", at = @At("HEAD"), cancellable = true)
    private void hammer$typed(String command, net.minecraft.network.chat.Component preview, CallbackInfo ci) {
        if (Hammer.localCommand(command)) ci.cancel();
    }

    @Inject(method = "commandUnsigned", at = @At("HEAD"), cancellable = true)
    private void hammer$clicked(String command, CallbackInfoReturnable<Boolean> cir) {
        if (Hammer.localCommand(command)) cir.setReturnValue(true);
    }
}
//#else
// Before 1.19 one method sent both: a chat line, or a command when it starts with a slash.
@Mixin(net.minecraft.client.player.LocalPlayer.class)
public abstract class CommandMixin {
    @Inject(method = "chat", at = @At("HEAD"), cancellable = true)
    private void hammer$said(String message, CallbackInfo ci) {
        if (message.startsWith("/") ? Hammer.localCommand(message.substring(1)) : Hammer.ownChat(message)) ci.cancel();
    }
}
//#endif
