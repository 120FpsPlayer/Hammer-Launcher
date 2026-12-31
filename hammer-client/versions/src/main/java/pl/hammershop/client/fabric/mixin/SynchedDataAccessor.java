package pl.hammershop.client.fabric.mixin;

import net.minecraft.network.syncher.SynchedEntityData;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** Everything the server said about an entity („Powtórki”). */
@Mixin(SynchedEntityData.class)
public interface SynchedDataAccessor {
    //#if MC >= 1.20.5
    @Accessor("itemsById")
    SynchedEntityData.DataItem<?>[] getHammerItems();
    //#elif MC >= 1.17
    @Accessor("itemsById")
    it.unimi.dsi.fastutil.ints.Int2ObjectMap<SynchedEntityData.DataItem<?>> getHammerItems();
    //#else
    @Accessor("itemsById")
    java.util.Map<Integer, SynchedEntityData.DataItem<?>> getHammerItems();
    //#endif
}
