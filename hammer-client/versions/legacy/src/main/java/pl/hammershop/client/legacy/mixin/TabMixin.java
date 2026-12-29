package pl.hammershop.client.legacy.mixin;

import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.hud.PlayerListHud;
import net.minecraft.client.network.PlayerListEntry;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.legacy.LegacyPlatform;

/** The player list (Tab): the Hammer badge in front of the names of players on Hammer Launcher, with a + for Hammer+. */
@Mixin(PlayerListHud.class)
public abstract class TabMixin {
    @Inject(method = "getPlayerName", at = @At("RETURN"), cancellable = true)
    private void hammer$badge(PlayerListEntry entry, CallbackInfoReturnable<String> cir) {
        String named = LegacyPlatform.tabName(entry, cir.getReturnValue());
        if (named != cir.getReturnValue()) cir.setReturnValue(named);
    }

    @Redirect(method = "render", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/font/TextRenderer;drawWithShadow(Ljava/lang/String;FFI)I"))
    private int hammer$draw(TextRenderer font, String text, float x, float y, int color) {
        int end = font.drawWithShadow(text, x, y, color);
        LegacyPlatform.tabDrawn(text, x, y);
        return end;
    }
}
