package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.screens.worldselection.WorldSelectionList;
import net.minecraft.world.level.storage.LevelSummary;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** What the game knows about the world of one row of its world list. */
@Mixin(WorldSelectionList.WorldListEntry.class)
public interface WorldEntryAccessor {
    @Accessor("summary")
    LevelSummary getHammerSummary();
}
