package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.17 && MC < 26.4

import java.net.InetSocketAddress;
import net.minecraft.client.multiplayer.ServerStatusPinger;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyArg;
import pl.hammershop.client.core.PingName;

/**
 * The server list's ping of „Mój serwer” under its own name says the address DNS led to, as joining does – see {@link PingName}.
 * (1.16.5 and 1.8.9 say that one for both by themselves, 26.4 too.)
 */
@Mixin(ServerStatusPinger.class)
public abstract class PingNameMixin {
    /** The address of the ping this thread is sending (several servers are asked at once). */
    @Unique
    private static final ThreadLocal<InetSocketAddress> hammer$where = new ThreadLocal<>();

    @ModifyArg(method = "pingServer", at = @At(value = "INVOKE",
            //#if MC >= 1.21.11
            target = "Lnet/minecraft/network/Connection;connectToServer(Ljava/net/InetSocketAddress;Lnet/minecraft/server/network/EventLoopGroupHolder;Lnet/minecraft/util/debugchart/LocalSampleLogger;)Lnet/minecraft/network/Connection;"
            //#elif MC >= 1.20.5
            target = "Lnet/minecraft/network/Connection;connectToServer(Ljava/net/InetSocketAddress;ZLnet/minecraft/util/debugchart/LocalSampleLogger;)Lnet/minecraft/network/Connection;"
            //#elif MC >= 1.20.2
            target = "Lnet/minecraft/network/Connection;connectToServer(Ljava/net/InetSocketAddress;ZLnet/minecraft/util/SampleLogger;)Lnet/minecraft/network/Connection;"
            //#else
            target = "Lnet/minecraft/network/Connection;connectToServer(Ljava/net/InetSocketAddress;Z)Lnet/minecraft/network/Connection;"
            //#endif
    ), index = 0, require = 0)
    private InetSocketAddress hammer$address(InetSocketAddress address) {
        hammer$where.set(address);
        return address;
    }

    @ModifyArg(method = "pingServer", at = @At(value = "INVOKE",
            //#if MC >= 1.20.2
            target = "Lnet/minecraft/network/Connection;initiateServerboundStatusConnection(Ljava/lang/String;ILnet/minecraft/network/protocol/status/ClientStatusPacketListener;)V"
            //#else
            target = "Lnet/minecraft/network/protocol/handshake/ClientIntentionPacket;<init>(Ljava/lang/String;ILnet/minecraft/network/ConnectionProtocol;)V"
            //#endif
    ), index = 0, require = 0)
    private String hammer$name(String typed) {
        InetSocketAddress where = hammer$where.get();
        hammer$where.remove();
        return where == null ? typed : PingName.name(typed, where.getHostName());
    }
}
//#endif
