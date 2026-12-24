package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.17

import net.minecraft.client.gui.screens.ConnectScreen;
import net.minecraft.client.multiplayer.ServerData;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import pl.hammershop.client.fabric.LoadingPainter;

/** Which server is being joined – its name stands on our loading screen. */
@Mixin(ConnectScreen.class)
public abstract class ConnectingMixin {
    @ModifyVariable(method = "startConnecting", at = @At("HEAD"), argsOnly = true)
    private static ServerData hammer$server(ServerData server) {
        LoadingPainter.joining(server);
        return server;
    }
}
//#endif
