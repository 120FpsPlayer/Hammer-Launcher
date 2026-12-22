package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.19

import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.options.OptionsScreen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** The screen the game's options screen goes back to (the pause menu, the title) – the Hammer options screen goes back there too. */
@Mixin(OptionsScreen.class)
public interface OptionsScreenAccessor {
    @Accessor("lastScreen")
    Screen getHammerLastScreen();
}
//#endif
