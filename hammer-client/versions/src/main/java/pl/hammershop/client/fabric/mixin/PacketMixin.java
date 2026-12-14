package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.multiplayer.ClientPacketListener;
import net.minecraft.network.protocol.game.ClientboundSetTimePacket;
import net.minecraft.network.protocol.game.ClientboundTakeItemEntityPacket;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.fabric.FabricPlatform;

/**
 * The server sends the time once per second of its own clock – that is how the TPS display measures lag. An item that
 * flies to the player counts for the session summary („zebrane przedmioty”).
 */
@Mixin(ClientPacketListener.class)
public abstract class PacketMixin {
    @Inject(method = "handleSetTime", at = @At("TAIL"))
    private void hammer$time(ClientboundSetTimePacket packet, CallbackInfo ci) {
        Hammer.timePacket();
    }

    /** At the head the item is still in the world; the handler runs once on the network thread first, which is skipped. */
    @Inject(method = "handleTakeItemEntity", at = @At("HEAD"))
    private void hammer$taken(ClientboundTakeItemEntityPacket packet, CallbackInfo ci) {
        FabricPlatform.itemTaken(packet);
    }
}
