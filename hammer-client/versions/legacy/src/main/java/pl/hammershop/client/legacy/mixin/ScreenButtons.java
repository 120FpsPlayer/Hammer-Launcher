package pl.hammershop.client.legacy.mixin;

import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.widget.ButtonWidget;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;
import org.spongepowered.asm.mixin.gen.Invoker;

import java.util.List;

/** A screen's buttons and what a click on one does – for „Menu gry” over the game's pause menu. */
@Mixin(Screen.class)
public interface ScreenButtons {
    @Accessor("buttons")
    List<ButtonWidget> getHammerButtons();

    @Invoker("buttonClicked")
    void hammerPress(ButtonWidget button);
}
