package pl.hammershop.client.fabric.mixin;

//#if MC < 1.20.5

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractSelectionList;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.GameDress;

/**
 * The game's lists painted dirt behind their rows and over and under themselves (until 1.20.5): outside a world our scene stands
 * there instead (BackdropDressMixin). Before 1.19.4 the dirt over and under also hid the rows that stick out, so there the list is
 * cut to its own height while it draws.
 */
@Mixin(AbstractSelectionList.class)
public abstract class OldListDressMixin {
    @Shadow
    private boolean renderBackground;
    //#if MC < 1.20.2
    @Shadow
    private boolean renderTopAndBottom;
    //#endif
    //#if MC < 1.19.4
    @Shadow
    protected int y0;
    @Shadow
    protected int y1;
    //#endif

    //#if MC >= 1.20.3
    @Inject(method = "renderWidget", at = @At("HEAD"))
    //#else
    @Inject(method = "render", at = @At("HEAD"))
    //#endif
    private void hammer$bare(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick, CallbackInfo ci) {
        if (!GameDress.outside()) return;
        renderBackground = false;
        //#if MC < 1.20.2
        renderTopAndBottom = false;
        //#endif
        //#if MC < 1.19.4
        GameDress.cut(y0, y1);
        //#endif
    }

    //#if MC < 1.19.4
    @Inject(method = "render", at = @At("RETURN"))
    private void hammer$whole(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick, CallbackInfo ci) {
        if (GameDress.outside()) GameDress.cut(0, 0);
    }
    //#endif
}
//#endif
