package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.18.2

import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.client.multiplayer.ServerStatusPinger;
import net.minecraft.network.chat.Component;
import org.slf4j.Logger;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.Unanswered;

/** A server in the list that does not answer is no fault of the game: a quiet line in the log and „offline” in the list. Never required. */
@Mixin(ServerStatusPinger.class)
public abstract class PingFailedMixin {
    @Redirect(method = "onPingFailed", at = @At(value = "INVOKE", target = "Lorg/slf4j/Logger;error(Ljava/lang/String;Ljava/lang/Object;Ljava/lang/Object;)V", remap = false), require = 0)
    private void hammer$quiet(Logger log, String text, Object address, Object why) {
        // said by Unanswered.told
    }

    @Inject(method = "onPingFailed", at = @At("TAIL"), require = 0)
    private void hammer$offline(Component why, ServerData server, CallbackInfo ci) {
        Unanswered.told(server, why);
    }
}
//#endif
