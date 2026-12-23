package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.19

import java.util.List;
import java.util.concurrent.CompletableFuture;
import net.minecraft.client.gui.screens.worldselection.WorldSelectionList;
import net.minecraft.world.level.storage.LevelSummary;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;
import org.spongepowered.asm.mixin.gen.Invoker;

/**
 * The game's world list reads the saves folder in the background and takes the result while it is drawn. Ours is
 * never drawn, so the Hammer worlds screen hands the finished result over with the list's own method.
 */
@Mixin(WorldSelectionList.class)
public interface WorldListAccessor {
    @Accessor("pendingLevels")
    CompletableFuture<List<LevelSummary>> getHammerPending();

    @Invoker("handleNewLevels")
    void hammerHandleNewLevels(List<LevelSummary> levels);
}
//#endif
