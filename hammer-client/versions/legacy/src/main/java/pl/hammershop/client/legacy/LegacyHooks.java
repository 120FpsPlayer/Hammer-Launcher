package pl.hammershop.client.legacy;

import net.minecraft.resource.ResourcePack;

import java.util.List;

/** Small hooks of the mixins that need no state of their own. */
public final class LegacyHooks {
    private LegacyHooks() {
    }

    /** Our resource pack goes into the game's list of packs that are always on (once). */
    public static void addPack(List<ResourcePack> packs) {
        if (packs != null && !packs.contains(HammerResourcePack.INSTANCE)) packs.add(HammerResourcePack.INSTANCE);
    }
}
