package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.screens.LevelLoadingScreen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** How far a world is, as the game's own loading screen knows it. */
@Mixin(LevelLoadingScreen.class)
public interface LevelLoadingAccessor {
    //#if MC >= 1.21.9
    @Accessor("loadTracker")
    net.minecraft.client.multiplayer.LevelLoadTracker getHammerTracker();
    //#else
    @Accessor("progressListener")
    net.minecraft.server.level.progress.StoringChunkProgressListener getHammerListener();
    //#endif
}
