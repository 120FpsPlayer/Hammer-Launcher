package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.20.3
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.MutableComponent;
import net.minecraft.network.chat.numbers.NumberFormat;
import net.minecraft.world.scores.PlayerScoreEntry;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.fabric.VanillaHudHooks;

/**
 * "Ukryj czerwone liczby": while the game draws the scoreboard, a line's number is empty – the game then leaves out the
 * gap before it too, so the board gets narrower. Anywhere else (the tab list, commands) numbers stay as they are.
 */
@Mixin(PlayerScoreEntry.class)
public abstract class ScoreNumbersMixin {
    @Inject(method = "formatValue(Lnet/minecraft/network/chat/numbers/NumberFormat;)Lnet/minecraft/network/chat/MutableComponent;", at = @At("HEAD"), cancellable = true)
    private void hammer$hide(NumberFormat format, CallbackInfoReturnable<MutableComponent> cir) {
        if (VanillaHudHooks.hideScores()) cir.setReturnValue(Component.empty());
    }
}
//#elif MC >= 1.20
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;
import pl.hammershop.client.fabric.VanillaHudHooks;

/**
 * "Ukryj czerwone liczby" before 1.20.3, when the game drew a line's number itself: the number is not drawn and the
 * board is laid out without it.
 */
@Mixin(net.minecraft.client.gui.Gui.class)
public abstract class ScoreNumbersMixin {
    @Redirect(method = "displayScoreboardSidebar", at = @At(value = "INVOKE", target = "Ljava/lang/Integer;toString(I)Ljava/lang/String;"))
    private String hammer$width(int score) {
        return VanillaHudHooks.hideScores() ? "" : Integer.toString(score);
    }

    @Redirect(method = "displayScoreboardSidebar", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/GuiGraphics;drawString(Lnet/minecraft/client/gui/Font;Ljava/lang/String;IIIZ)I"))
    private int hammer$draw(GuiGraphics graphics, Font font, String text, int x, int y, int color, boolean shadow) {
        return VanillaHudHooks.hideScores() ? 0 : graphics.drawString(font, text, x, y, color, shadow);
    }
}
//#else
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.gui.Font;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;
import pl.hammershop.client.fabric.VanillaHudHooks;

/**
 * "Ukryj czerwone liczby" before 1.20: the game drew the number with the font itself (the only plain string the
 * sidebar draws) and measured it with {@code Integer.toString}.
 */
@Mixin(net.minecraft.client.gui.Gui.class)
public abstract class ScoreNumbersMixin {
    @Redirect(method = "displayScoreboardSidebar", at = @At(value = "INVOKE", target = "Ljava/lang/Integer;toString(I)Ljava/lang/String;"))
    private String hammer$width(int score) {
        return VanillaHudHooks.hideScores() ? "" : Integer.toString(score);
    }

    @Redirect(method = "displayScoreboardSidebar", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/Font;draw(Lcom/mojang/blaze3d/vertex/PoseStack;Ljava/lang/String;FFI)I"))
    private int hammer$draw(Font font, PoseStack pose, String text, float x, float y, int color) {
        return VanillaHudHooks.hideScores() ? 0 : font.draw(pose, text, x, y, color);
    }
}
//#endif
