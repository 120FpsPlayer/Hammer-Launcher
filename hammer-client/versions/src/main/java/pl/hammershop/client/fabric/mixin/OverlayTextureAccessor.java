package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.renderer.texture.OverlayTexture;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Mutable;
import org.spongepowered.asm.mixin.gen.Accessor;
//#if MC >= 26.4
import com.mojang.renderpearl.api.textures.GpuTextureView;
//#else
import net.minecraft.client.renderer.texture.DynamicTexture;
//#endif

/** The texture that holds the hit colour (HitTint rewrites it). */
@Mixin(OverlayTexture.class)
public interface OverlayTextureAccessor {
    //#if MC >= 26.4
    @Accessor("textureView")
    GpuTextureView hammerTextureView();

    /** The game closes the texture right after it fills it, so a new colour needs a new texture (HitTint). */
    @Mutable
    @Accessor("textureView")
    void hammerSetTextureView(GpuTextureView view);
    //#else
    @Accessor("texture")
    DynamicTexture hammerTexture();
    //#endif
}
