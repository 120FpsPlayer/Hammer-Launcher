package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.worldselection.SelectWorldScreen;
import net.minecraft.client.gui.screens.worldselection.WorldSelectionList;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/**
 * The game's world screen: the list it reads the worlds into (the Hammer worlds screen shows that very list) and the
 * screen it goes back to (the Hammer worlds screen in its place goes back there too).
 */
@Mixin(SelectWorldScreen.class)
public interface SelectWorldAccessor {
    @Accessor("list")
    WorldSelectionList getHammerList();

    @Accessor("lastScreen")
    Screen getHammerLastScreen();
}
