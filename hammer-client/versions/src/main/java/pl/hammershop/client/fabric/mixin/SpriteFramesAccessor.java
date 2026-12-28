package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.21.11
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** From 1.21.11 on every frame of an animated picture is a texture of its own: these are painted over too (GameTextures). */
@Mixin(net.minecraft.client.renderer.texture.SpriteContents.AnimationState.class)
public interface SpriteFramesAccessor {
    @Accessor("frameTexturesByIndex")
    it.unimi.dsi.fastutil.ints.Int2ObjectMap<?> hammerFrames();
}
//#endif
