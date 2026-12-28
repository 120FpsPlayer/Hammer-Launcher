package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.21.11
import net.minecraft.client.renderer.texture.TextureAtlasSprite;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** How wide a border the game leaves round a picture on its sheet (GameTextures). */
@Mixin(TextureAtlasSprite.class)
public interface SpritePlaceAccessor {
    @Accessor("padding")
    int hammerPadding();
}
//#endif
