package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.screens.ConfirmScreen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** A question of the game: its words under the title. */
@Mixin(ConfirmScreen.class)
public interface ConfirmAccessor {
    //#if MC >= 1.19
    @Accessor("message")
    //#else
    @Accessor("title2")
    //#endif
    Component getHammerMessage();
}
