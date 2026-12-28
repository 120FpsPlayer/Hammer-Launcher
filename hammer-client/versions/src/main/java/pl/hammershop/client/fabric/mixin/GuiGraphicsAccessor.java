package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.21.2
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** Where the game collects what a frame of its flat screens draws: our rounded shapes (GfxImpl.mesh) go to the same place. */
@Mixin(net.minecraft.client.gui.GuiGraphicsExtractor.class)
public interface GuiGraphicsAccessor {
    //#if MC >= 1.21.6
    @Accessor("guiRenderState")
    net.minecraft.client.renderer.state.gui.GuiRenderState getHammerState();
    //#else
    @Accessor("bufferSource")
    net.minecraft.client.renderer.MultiBufferSource.BufferSource getHammerSource();
    //#endif
}
//#endif
