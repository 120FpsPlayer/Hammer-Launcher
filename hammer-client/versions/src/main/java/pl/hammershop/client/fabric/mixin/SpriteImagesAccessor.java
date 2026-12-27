package pl.hammershop.client.fabric.mixin;

import com.mojang.blaze3d.platform.NativeImage;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** The pixels of a picture on one of the game's sheets, as it keeps them in memory: all its frames, and every smaller copy (GameTextures). */
//#if MC >= 1.19.3
@Mixin(net.minecraft.client.renderer.texture.SpriteContents.class)
//#else
@Mixin(net.minecraft.client.renderer.texture.TextureAtlasSprite.class)
//#endif
public interface SpriteImagesAccessor {
    //#if MC >= 1.19.3
    @Accessor("byMipLevel")
    //#else
    @Accessor("mainImage")
    //#endif
    NativeImage[] hammerImages();
}
