package pl.hammershop.client.fabric.mixin;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** What a picture of the game is drawn into – exchanged while the world is drawn in another size ({@link pl.hammershop.client.fabric.WorldScale}). */
@Mixin(com.mojang.blaze3d.pipeline.RenderTarget.class)
public interface RenderTargetAccessor {
    //#if MC >= 26.3
    @Accessor("colorTexture")
    com.mojang.renderpearl.api.textures.GpuTexture hammer$color();

    @Accessor("colorTexture")
    void hammer$setColor(com.mojang.renderpearl.api.textures.GpuTexture texture);

    @Accessor("depthTexture")
    com.mojang.renderpearl.api.textures.GpuTexture hammer$depth();

    @Accessor("depthTexture")
    void hammer$setDepth(com.mojang.renderpearl.api.textures.GpuTexture texture);

    @Accessor("colorTextureView")
    com.mojang.renderpearl.api.textures.GpuTextureView hammer$colorView();

    @Accessor("colorTextureView")
    void hammer$setColorView(com.mojang.renderpearl.api.textures.GpuTextureView view);

    @Accessor("depthTextureView")
    com.mojang.renderpearl.api.textures.GpuTextureView hammer$depthView();

    @Accessor("depthTextureView")
    void hammer$setDepthView(com.mojang.renderpearl.api.textures.GpuTextureView view);
    //#elif MC >= 1.21.5
    @Accessor("colorTexture")
    com.mojang.blaze3d.textures.GpuTexture hammer$color();

    @Accessor("colorTexture")
    void hammer$setColor(com.mojang.blaze3d.textures.GpuTexture texture);

    @Accessor("depthTexture")
    com.mojang.blaze3d.textures.GpuTexture hammer$depth();

    @Accessor("depthTexture")
    void hammer$setDepth(com.mojang.blaze3d.textures.GpuTexture texture);
    //#if MC >= 1.21.6

    @Accessor("colorTextureView")
    com.mojang.blaze3d.textures.GpuTextureView hammer$colorView();

    @Accessor("colorTextureView")
    void hammer$setColorView(com.mojang.blaze3d.textures.GpuTextureView view);

    @Accessor("depthTextureView")
    com.mojang.blaze3d.textures.GpuTextureView hammer$depthView();

    @Accessor("depthTextureView")
    void hammer$setDepthView(com.mojang.blaze3d.textures.GpuTextureView view);
    //#endif
    //#else
    @Accessor("colorTextureId")
    int hammer$color();

    @Accessor("colorTextureId")
    void hammer$setColor(int texture);

    @Accessor("depthBufferId")
    int hammer$depth();

    @Accessor("depthBufferId")
    void hammer$setDepth(int texture);
    //#endif
}
