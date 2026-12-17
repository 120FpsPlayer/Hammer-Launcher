package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.20
import net.minecraft.client.gui.GuiGraphicsExtractor;
//#else
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.gui.GuiComponent;
//#endif
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.VanillaHudHooks;

/**
 * The scoreboard's size is the rectangles the game fills for it (see VanillaHudHooks), and their colour is its background
 * (made lighter or gone with the module's setting); any other fill costs a check or two.
 */
//#if MC >= 1.20
@Mixin(GuiGraphicsExtractor.class)
public abstract class FillMixin {
    @Inject(method = "fill(IIIII)V", at = @At("HEAD"))
    private void hammer$fill(int x1, int y1, int x2, int y2, int color, CallbackInfo ci) {
        VanillaHudHooks.fill(x1, y1, x2, y2);
    }

    @ModifyVariable(method = "fill(IIIII)V", at = @At("HEAD"), argsOnly = true, ordinal = 4)
    private int hammer$fillColor(int color) {
        return VanillaHudHooks.fillColor(color);
    }
}
//#else
// Before 1.20 fills were GuiComponent's static fill(PoseStack, …).
@Mixin(GuiComponent.class)
public abstract class FillMixin {
    @Inject(method = "fill(Lcom/mojang/blaze3d/vertex/PoseStack;IIIII)V", at = @At("HEAD"))
    private static void hammer$fill(PoseStack pose, int x1, int y1, int x2, int y2, int color, CallbackInfo ci) {
        VanillaHudHooks.fill(x1, y1, x2, y2);
    }

    @ModifyVariable(method = "fill(Lcom/mojang/blaze3d/vertex/PoseStack;IIIII)V", at = @At("HEAD"), argsOnly = true, ordinal = 4)
    private static int hammer$fillColor(int color) {
        return VanillaHudHooks.fillColor(color);
    }
}
//#endif
