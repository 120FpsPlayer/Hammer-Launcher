package pl.hammershop.client.legacy;

import net.fabricmc.api.ClientModInitializer;

/** Legacy Fabric entry point. The game is still starting here; Hammer Client itself starts on first use (LegacyPlatform.ok). */
public final class HammerLegacyMod implements ClientModInitializer {
    @Override
    public void onInitializeClient() {
        LegacyPlatform.keyBindings();
    }
}
