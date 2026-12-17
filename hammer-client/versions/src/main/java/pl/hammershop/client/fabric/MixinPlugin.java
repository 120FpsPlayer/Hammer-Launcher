package pl.hammershop.client.fabric;

import net.fabricmc.loader.api.FabricLoader;
import org.objectweb.asm.tree.ClassNode;
import org.spongepowered.asm.mixin.extensibility.IMixinConfigPlugin;
import org.spongepowered.asm.mixin.extensibility.IMixinInfo;

import java.util.List;
import java.util.Set;

/** Leaves out the mixins whose target another mod replaces on this game version (the mod then gets its own mixin). */
public final class MixinPlugin implements IMixinConfigPlugin {
    @Override
    public boolean shouldApplyMixin(String targetClassName, String mixinClassName) {
        //#if MC < 1.21
        // Sodium 0.4.9+ / 0.5 overwrites LevelRenderer.renderClouds; SodiumCloudsMixin changes its own renderer instead.
        // Older Sodium (0.4.4 on 1.19.2 and before) leaves the game's clouds alone, so CloudLookMixin stays.
        if (mixinClassName.endsWith(".CloudLookMixin") && sodiumDrawsClouds()) return false;
        //#endif
        return true;
    }

    //#if MC < 1.21
    private static boolean sodiumDrawsClouds() {
        return FabricLoader.getInstance().getModContainer("sodium")
                .map(mod -> mod.findPath("me/jellysquid/mods/sodium/client/render/immediate/CloudRenderer.class").isPresent())
                .orElse(false);
    }
    //#endif

    @Override
    public void onLoad(String mixinPackage) {
    }

    @Override
    public String getRefMapperConfig() {
        return null;
    }

    @Override
    public void acceptTargets(Set<String> myTargets, Set<String> otherTargets) {
    }

    @Override
    public List<String> getMixins() {
        return null;
    }

    @Override
    public void preApply(String targetClassName, ClassNode targetClass, String mixinClassName, IMixinInfo mixinInfo) {
    }

    @Override
    public void postApply(String targetClassName, ClassNode targetClass, String mixinClassName, IMixinInfo mixinInfo) {
    }
}
