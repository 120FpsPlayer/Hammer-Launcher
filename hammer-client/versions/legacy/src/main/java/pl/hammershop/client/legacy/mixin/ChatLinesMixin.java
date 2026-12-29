package pl.hammershop.client.legacy.mixin;

import net.minecraft.client.gui.hud.ChatHud;
import net.minecraft.text.Text;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import pl.hammershop.client.legacy.LegacyPlatform;

/** „Tryb streamera”: a line that comes into the chat without your nick, a private message without its words (also when the chat is laid out again). */
@Mixin(ChatHud.class)
public abstract class ChatLinesMixin {
    @ModifyVariable(method = "addMessage(Lnet/minecraft/text/Text;IIZ)V", at = @At("HEAD"), argsOnly = true)
    private Text hammer$line(Text message) {
        return LegacyPlatform.chatLine(message);
    }
}
