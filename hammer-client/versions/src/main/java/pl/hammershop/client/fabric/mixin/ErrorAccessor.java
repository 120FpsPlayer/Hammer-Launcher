package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.screens.ErrorScreen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** What went wrong, in the game's words. */
@Mixin(ErrorScreen.class)
public interface ErrorAccessor {
    //#if MC >= 26.3
    @Accessor("messageText")
    //#else
    @Accessor("message")
    //#endif
    Component getHammerMessage();
}
