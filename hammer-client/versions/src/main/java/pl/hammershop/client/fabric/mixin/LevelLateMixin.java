//#if MC >= 1.21.2
package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.renderer.LevelRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.ShowRenderer;
//#if MC >= 26.3
import com.llamalad7.mixinextras.sugar.Local;
import com.mojang.renderpearl.api.commands.RenderPass;
//#endif

/**
 * „Wejście z efektem” is drawn after the game's clouds, or they would be painted over it: at the end of the world's
 * see-through things (26.3 on, inside the game's own render pass), right after the frame's passes before that. Up to
 * 1.21.1 Fabric has an event at that place. Without it (another mod rewrote the method) the effects are drawn before
 * the clouds, as they were.
 */
@Mixin(LevelRenderer.class)
public abstract class LevelLateMixin {
    //#if MC >= 26.3
    @Inject(method = "executeClassicTransparency", at = @At("TAIL"), require = 0, expect = 0)
    private void hammer$afterClouds(CallbackInfo ci, @Local(argsOnly = true) RenderPass pass) {
        ShowRenderer.late(pass);
    }
    //#else
    @Inject(
            //#if MC >= 26.2
            method = "render",
            //#else
            method = "renderLevel",
            //#endif
            at = @At(value = "INVOKE", target = "Lcom/mojang/blaze3d/framegraph/FrameGraphBuilder;execute(Lcom/mojang/blaze3d/resource/GraphicsResourceAllocator;Lcom/mojang/blaze3d/framegraph/FrameGraphBuilder$Inspector;)V", shift = At.Shift.AFTER),
            require = 0, expect = 0)
    private void hammer$afterClouds(CallbackInfo ci) {
        ShowRenderer.late();
    }
    //#endif
}
//#endif
