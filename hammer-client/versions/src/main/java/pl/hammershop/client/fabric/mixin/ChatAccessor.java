package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.components.ChatComponent;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;
import org.spongepowered.asm.mixin.gen.Invoker;

import java.util.List;

/** The chat's messages (newest first), so the same message again can take the place of the one before ("(x3)"). */
@Mixin(ChatComponent.class)
public interface ChatAccessor {
    @Accessor("allMessages")
    List<Object> hammerAllMessages();

    /** Lays the remaining messages out again into lines. */
    //#if MC >= 1.20.5
    @Invoker("refreshTrimmedMessages")
    //#else
    @Invoker("refreshTrimmedMessage")
    //#endif
    void hammerRefreshTrimmed();
}
