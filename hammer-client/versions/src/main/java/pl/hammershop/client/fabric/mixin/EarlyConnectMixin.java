package pl.hammershop.client.fabric.mixin;

//#if MC < 1.19

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.ConnectScreen;
//#if MC >= 1.17
import net.minecraft.client.multiplayer.resolver.ServerAddress;
//#endif
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * A game started straight onto a server („Dołącz” in the launcher) waits until it is loaded. These versions connect at
 * once: on a quick server the world came before the block models, and with Sodium the game closed with an error. Newer
 * versions wait by themselves.
 */
@Mixin(ConnectScreen.class)
public abstract class EarlyConnectMixin {
    @Unique
    private Runnable hammer$waiting;

    @Unique
    private static boolean hammer$loading() {
        Minecraft mc = Minecraft.getInstance();
        return mc.getOverlay() != null || mc.getModelManager() == null || mc.getModelManager().getMissingModel() == null;
    }

    //#if MC >= 1.17
    @Shadow
    private void connect(Minecraft mc, ServerAddress address) {
    }

    @Inject(method = "connect", at = @At("HEAD"), cancellable = true)
    private void hammer$afterLoading(Minecraft mc, ServerAddress address, CallbackInfo ci) {
        if (!hammer$loading()) return;
        hammer$waiting = () -> connect(mc, address);
        ci.cancel();
    }
    //#else
    @Shadow
    private void connect(String host, int port) {
    }

    @Inject(method = "connect", at = @At("HEAD"), cancellable = true)
    private void hammer$afterLoading(String host, int port, CallbackInfo ci) {
        if (!hammer$loading()) return;
        hammer$waiting = () -> connect(host, port);
        ci.cancel();
    }
    //#endif

    @Inject(method = "tick", at = @At("HEAD"))
    private void hammer$connectNow(CallbackInfo ci) {
        if (hammer$waiting == null || hammer$loading()) return;
        Runnable go = hammer$waiting;
        hammer$waiting = null;
        go.run();
    }
}
//#endif
