package pl.hammershop.client.fabric.mixin;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** A post effect's frame-to-frame targets, so motion blur can start clean (the game has closePersistentTargets() only from 26.3). */
@Mixin(net.minecraft.client.renderer.PostChain.class)
public interface PostChainAccessor {
    //#if MC >= 1.21.8
    @Accessor("persistentTargets")
    java.util.Map<net.minecraft.resources.Identifier, com.mojang.blaze3d.pipeline.RenderTarget> hammer$persistentTargets();
    //#endif
}
