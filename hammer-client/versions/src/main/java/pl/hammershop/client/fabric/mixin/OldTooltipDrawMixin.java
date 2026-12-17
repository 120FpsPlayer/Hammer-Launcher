package pl.hammershop.client.fabric.mixin;

//#if MC < 1.17
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.util.FormattedCharSequence;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.ItemPreviewTooltip;

import java.util.List;

/** Draws the noted item's picture under the tooltip text the game has just drawn (see OldTooltipMixin). */
@Mixin(Screen.class)
public abstract class OldTooltipDrawMixin {
    @Shadow
    public int width;
    @Shadow
    public int height;
    @Shadow
    protected Font font;

    @Inject(method = "renderTooltip(Lcom/mojang/blaze3d/vertex/PoseStack;Ljava/util/List;II)V", at = @At("TAIL"))
    private void hammer$picture(PoseStack pose, List<? extends FormattedCharSequence> lines, int x, int y, CallbackInfo ci) {
        int textWidth = 0;
        for (FormattedCharSequence line : lines) textWidth = Math.max(textWidth, font.width(line));
        ItemPreviewTooltip.under(pose, font, lines.size(), x, y, textWidth, width, height);
    }
}
//#endif
