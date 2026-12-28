package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.screens.DisconnectedScreen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** Why the connection is gone, in the server's words. */
@Mixin(DisconnectedScreen.class)
public interface DisconnectedAccessor {
    //#if MC >= 1.21
    @Accessor("details")
    net.minecraft.network.DisconnectionDetails getHammerDetails();
    //#else
    @Accessor("reason")
    net.minecraft.network.chat.Component getHammerReason();
    //#endif
}
