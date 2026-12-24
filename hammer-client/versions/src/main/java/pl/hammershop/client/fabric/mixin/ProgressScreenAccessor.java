package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.screens.ProgressScreen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** A longer job of the game: what it is, its step and how far. */
@Mixin(ProgressScreen.class)
public interface ProgressScreenAccessor {
    @Accessor("header")
    Component getHammerHeader();

    @Accessor("stage")
    Component getHammerStage();

    @Accessor("progress")
    int getHammerProgress();

    @Accessor("stop")
    boolean isHammerStopped();
}
