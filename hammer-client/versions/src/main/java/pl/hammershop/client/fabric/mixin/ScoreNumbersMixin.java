package pl.hammershop.client.fabric.mixin;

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
