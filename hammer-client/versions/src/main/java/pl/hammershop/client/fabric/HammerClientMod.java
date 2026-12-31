package pl.hammershop.client.fabric;

import net.fabricmc.api.ClientModInitializer;
import pl.hammershop.client.core.Log;

/** Fabric entry point. The game is still starting here, so only the key bindings and the drawing of pets, hitboxes and the sky are registered; the rest waits. */
public final class HammerClientMod implements ClientModInitializer {
    @Override
    public void onInitializeClient() {
        FabricPlatform.registerKeys();
        ClassWarmup.start(FabricPlatform::loadHookedClasses);
        try {
            PetRenderer.register();
            RideRenderer.register();
            TitleRenderer.register(); // before the reactions: they pop above a title
            ReactionRenderer.register();
        } catch (LinkageError e) {
            // a Fabric API without the drawing events the pets need must never stop the game from starting
            Log.warn("Zwierzaki Hammer+ wyłączone – brak potrzebnej części Fabric API", e);
        }
        try {
            HitboxRenderer.register();
        } catch (LinkageError e) {
            Log.warn("Hitboxy wyłączone – brak potrzebnej części Fabric API", e);
        }
        try {
            TntRenderer.register();
        } catch (LinkageError e) {
            Log.warn("Licznik TNT wyłączony – brak potrzebnej części Fabric API", e);
        }
        try {
            ItemSkinRenderer.register();
        } catch (LinkageError e) {
            Log.warn("Skórki przedmiotów wyłączone – brak potrzebnej części Fabric API", e);
        }
        try {
            FxRenderer.register();
        } catch (LinkageError e) {
            Log.warn("Efekty wyłączone – brak potrzebnej części Fabric API", e);
        }
        try {
            SprayRenderer.register();
            ShowRenderer.register();
        } catch (LinkageError e) {
            Log.warn("Graffiti i wejścia z efektem wyłączone – brak potrzebnej części Fabric API", e);
        }
        try {
            EnchantTips.register();
        } catch (LinkageError e) {
            Log.warn("Opisy zaklęć wyłączone – brak potrzebnej części Fabric API", e);
        }
        try {
            PlanRenderer.register();
        } catch (LinkageError e) {
            Log.warn("Hologram budowli wyłączony – brak potrzebnej części Fabric API", e);
        }
        try {
            SkyRenderer.register();
        } catch (LinkageError e) {
            Log.warn("Niebo wyłączone – brak potrzebnej części Fabric API", e);
        }
    }
}
