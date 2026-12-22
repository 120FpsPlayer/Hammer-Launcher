package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** The screen the game's multiplayer screen goes back to – the Hammer server screen in its place goes back there too. */
@Mixin(JoinMultiplayerScreen.class)
public interface JoinScreenAccessor {
    @Accessor("lastScreen")
    Screen getHammerLastScreen();
}
