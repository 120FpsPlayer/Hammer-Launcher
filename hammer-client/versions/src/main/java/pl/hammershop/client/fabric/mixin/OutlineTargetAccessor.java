package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.21.2 && MC < 1.21.5
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** The picture the outlines of glowing things are drawn in: it has to be as large as the world's ({@link pl.hammershop.client.fabric.WorldScale}); the game's own getter knows it only in the middle of a frame. */
@Mixin(net.minecraft.client.renderer.LevelRenderer.class)
public interface OutlineTargetAccessor {
    @Accessor("entityOutlineTarget")
    com.mojang.blaze3d.pipeline.RenderTarget hammer$outlineTarget();
}
//#endif
