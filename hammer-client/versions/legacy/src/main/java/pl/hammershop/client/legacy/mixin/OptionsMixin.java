package pl.hammershop.client.legacy.mixin;

import net.minecraft.client.option.GameOptions;
import net.minecraft.client.option.KeyBinding;
import org.apache.commons.lang3.ArrayUtils;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.legacy.LegacyPlatform;

/** Our key bindings join the game's list before it reads options.txt, so they show up in Controls and are saved. */
@Mixin(GameOptions.class)
public abstract class OptionsMixin {
    @Shadow
    public KeyBinding[] allKeys;

    @Inject(method = "<init>(Lnet/minecraft/client/MinecraftClient;Ljava/io/File;)V",
        at = @At(value = "INVOKE", target = "Lnet/minecraft/client/option/GameOptions;load()V"))
    private void hammer$keys(CallbackInfo ci) {
        allKeys = ArrayUtils.addAll(allKeys, LegacyPlatform.keyBindings());
    }
}
