package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.screens.BackupConfirmScreen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** „Make a backup first?”: the words of that question. */
@Mixin(BackupConfirmScreen.class)
public interface BackupAccessor {
    @Accessor("description")
    Component getHammerDescription();
}
