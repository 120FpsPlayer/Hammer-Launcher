package pl.hammershop.client.fabric.mixin;

//#if MC < 1.19.4

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiComponent;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractButton;
import net.minecraft.client.gui.components.AbstractSliderButton;
import net.minecraft.client.gui.components.AbstractWidget;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.GameDress;

/** The game's buttons and sliders in our look – before 1.19.4 both are drawn in one place (see ButtonDressMixin, SliderDressMixin). */
@Mixin(AbstractWidget.class)
public abstract class OldButtonDressMixin {
    @Shadow
    protected float alpha;

    @Shadow
    protected abstract void renderBg(GuiGraphicsExtractor graphics, Minecraft minecraft, int mouseX, int mouseY);

    @Inject(method = "renderButton", at = @At("HEAD"), cancellable = true)
    private void hammer$body(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick, CallbackInfo ci) {
        AbstractWidget self = (AbstractWidget) (Object) this;
        if (self instanceof AbstractSliderButton) {
            if (GameDress.slider(graphics, self, ((SliderAccessor) self).getHammerValue(), alpha)) ci.cancel();
            return;
        }
        if (!(self instanceof AbstractButton) || !GameDress.button(graphics, self, alpha)) return;
        renderBg(graphics, Minecraft.getInstance(), mouseX, mouseY);
        if (!GameDress.label(graphics, self, alpha)) {
            //#if MC >= 1.19.3
            int x = self.getX(), y = self.getY();
            //#else
            int x = self.x, y = self.y;
            //#endif
            GuiComponent.drawCenteredString(graphics, Minecraft.getInstance().font, self.getMessage(), x + self.getWidth() / 2, y + (self.getHeight() - 8) / 2, (self.active ? 0xFFFFFF : 0xA0A0A0) | (int) Math.ceil(alpha * 255f) << 24);
        }
        ci.cancel();
    }
}
//#endif
