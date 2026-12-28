package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.19
import net.minecraft.client.gui.screens.GenericWaitingScreen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** What the game is busy with. */
@Mixin(GenericWaitingScreen.class)
public interface WaitingAccessor {
    @Accessor("messageText")
    Component getHammerMessage();
}
//#endif
