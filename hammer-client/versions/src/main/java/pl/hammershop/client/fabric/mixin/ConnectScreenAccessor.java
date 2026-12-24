package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.screens.ConnectScreen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** The step of joining a server, in the game's words. */
@Mixin(ConnectScreen.class)
public interface ConnectScreenAccessor {
    @Accessor("status")
    Component getHammerStatus();
}
