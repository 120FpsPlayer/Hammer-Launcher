package pl.hammershop.client.fabric.mixin;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** The game's frame-to-frame resource pool, which post effects (motion blur) take their temporary targets from. */
@Mixin(net.minecraft.client.renderer.GameRenderer.class)
public interface GameRendererAccessor {
    //#if MC >= 1.21.5
    @Accessor("resourcePool")
    com.mojang.blaze3d.resource.CrossFrameResourcePool hammer$resourcePool();
    //#endif
    //#if MC >= 26.3
    @Accessor("hud3DTarget")
    com.mojang.blaze3d.pipeline.RenderTarget hammer$hud3DTarget();
    //#endif
}
