package pl.hammershop.client.fabric.mixin;

//#if MC < 1.20.2

import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.EditBox;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import pl.hammershop.client.fabric.GameDress;

/** FieldDressMixin for the games that drew a text field as two rectangles: the frame, then the black in it. */
@Mixin(EditBox.class)
public abstract class OldFieldDressMixin {
    /** Our frame stands: the black of the game stays out. */
    @Unique
    private boolean hammer$ours;

    //#if MC >= 1.20
    @WrapOperation(method = "renderWidget", require = 0, at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/GuiGraphics;fill(IIIII)V", ordinal = 0))
    private void hammer$frame(GuiGraphicsExtractor graphics, int x0, int y0, int x1, int y1, int color, Operation<Void> original) {
        hammer$ours = GameDress.field(graphics, (AbstractWidget) (Object) this, x0, y0, x1 - x0, y1 - y0);
        if (!hammer$ours) original.call(graphics, x0, y0, x1, y1, color);
    }

    @WrapOperation(method = "renderWidget", require = 0, at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/GuiGraphics;fill(IIIII)V", ordinal = 1))
    private void hammer$black(GuiGraphicsExtractor graphics, int x0, int y0, int x1, int y1, int color, Operation<Void> original) {
        if (!hammer$ours) original.call(graphics, x0, y0, x1, y1, color);
    }
    //#else
    //#if MC >= 1.19.4
    @WrapOperation(method = "renderWidget", require = 0, at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/components/EditBox;fill(Lcom/mojang/blaze3d/vertex/PoseStack;IIIII)V", ordinal = 0))
    //#else
    @WrapOperation(method = "renderButton", require = 0, at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/components/EditBox;fill(Lcom/mojang/blaze3d/vertex/PoseStack;IIIII)V", ordinal = 0))
    //#endif
    private void hammer$frame(GuiGraphicsExtractor graphics, int x0, int y0, int x1, int y1, int color, Operation<Void> original) {
        hammer$ours = GameDress.field(graphics, (AbstractWidget) (Object) this, x0, y0, x1 - x0, y1 - y0);
        if (!hammer$ours) original.call(graphics, x0, y0, x1, y1, color);
    }

    //#if MC >= 1.19.4
    @WrapOperation(method = "renderWidget", require = 0, at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/components/EditBox;fill(Lcom/mojang/blaze3d/vertex/PoseStack;IIIII)V", ordinal = 1))
    //#else
    @WrapOperation(method = "renderButton", require = 0, at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/components/EditBox;fill(Lcom/mojang/blaze3d/vertex/PoseStack;IIIII)V", ordinal = 1))
    //#endif
    private void hammer$black(GuiGraphicsExtractor graphics, int x0, int y0, int x1, int y1, int color, Operation<Void> original) {
        if (!hammer$ours) original.call(graphics, x0, y0, x1, y1, color);
    }
    //#endif
}
//#endif
