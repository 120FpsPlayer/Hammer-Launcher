package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.screens.PauseScreen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** Whether it is the real pause menu – F3 + Esc only stops the game and shows no buttons. */
@Mixin(PauseScreen.class)
public interface PauseScreenAccessor {
    @Accessor("showPauseMenu")
    boolean isHammerShowPauseMenu();
}
