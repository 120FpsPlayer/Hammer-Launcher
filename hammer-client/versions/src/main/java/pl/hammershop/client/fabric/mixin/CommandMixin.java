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
 * them as a waypoint.
 */
@Mixin(ClientPacketListener.class)
public abstract class CommandMixin {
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
