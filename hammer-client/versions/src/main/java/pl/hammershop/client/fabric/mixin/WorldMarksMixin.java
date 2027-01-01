package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.21
import net.minecraft.client.gui.GuiGraphicsExtractor;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyArg;
import pl.hammershop.client.fabric.FabricPlatform;

/**
 * Just before the game draws its HUD: waypoints and pings, which move with every frame. Needed only where another mod draws the
 * HUD less often than the world (see {@link FabricPlatform#marks}); without this hook they go with the HUD, as always.
 */
//#if MC >= 26.2
@Mixin(net.minecraft.client.gui.Gui.class)
//#else
@Mixin(net.minecraft.client.renderer.GameRenderer.class)
//#endif
public abstract class WorldMarksMixin {
    //#if MC >= 26.4
    @ModifyArg(method = "extractRenderState(Lnet/minecraft/client/DeltaTracker;ZZ)V", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/Hud;extractRenderState(Lnet/minecraft/client/gui/GuiGraphicsExtractor;)V"), index = 0, require = 0)
    //#elif MC >= 26.2
    @ModifyArg(method = "extractRenderState", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/Hud;extractRenderState(Lnet/minecraft/client/gui/GuiGraphicsExtractor;Lnet/minecraft/client/DeltaTracker;)V"), index = 0, require = 0)
    //#elif MC >= 26.1
    @ModifyArg(method = "extractGui", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/Gui;extractRenderState(Lnet/minecraft/client/gui/GuiGraphicsExtractor;Lnet/minecraft/client/DeltaTracker;)V"), index = 0, require = 0)
    //#else
    @ModifyArg(method = "render", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/Gui;render(Lnet/minecraft/client/gui/GuiGraphicsExtractor;Lnet/minecraft/client/DeltaTracker;)V"), index = 0, require = 0)
    //#endif
    private GuiGraphicsExtractor hammer$marks(GuiGraphicsExtractor graphics) {
        FabricPlatform.marks(graphics);
        return graphics;
    }
}
//#endif
