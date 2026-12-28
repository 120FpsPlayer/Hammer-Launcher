package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.screens.AlertScreen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** A message of the game with one button: its words. */
@Mixin(AlertScreen.class)
public interface AlertAccessor {
    //#if MC >= 1.19
    @Accessor("messageText")
    //#else
    @Accessor("text")
    //#endif
    Component getHammerMessage();
}
