package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.KeyboardHandler;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.Hammer;

/** AFK mode: any key pressed or released means the player is at the computer (the mouse is watched in MouseMixin). */
@Mixin(KeyboardHandler.class)
public abstract class ActivityMixin {
    @Inject(method = "keyPress", at = @At("HEAD"))
    private void hammer$key(CallbackInfo ci) {
        Hammer.activity();
    }
}
