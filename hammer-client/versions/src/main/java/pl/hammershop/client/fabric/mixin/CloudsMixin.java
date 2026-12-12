package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.CloudStatus;
import net.minecraft.client.Options;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.fabric.SkyRenderer;
import pl.hammershop.client.fabric.WorldLook;

/**
 * Niebo: no white blocky clouds across a galaxy or a black hole – the game's clouds are hidden over the night and space
 * skies (over the day ones the player decides). Chmury: off, flat or full whatever the options say. The clouds setting
 * itself (options.txt) is untouched.
 */
@Mixin(Options.class)
public abstract class CloudsMixin {
    //#if MC >= 26.1
    @Inject(method = "getCloudStatus", at = @At("HEAD"), cancellable = true)
    //#else
    @Inject(method = "getCloudsType", at = @At("HEAD"), cancellable = true)
    //#endif
    private void hammer$clouds(CallbackInfoReturnable<CloudStatus> cir) {
        if (SkyRenderer.hidesClouds()) {
            cir.setReturnValue(CloudStatus.OFF);
            return;
        }
        CloudStatus own = WorldLook.clouds();
        if (own != null) cir.setReturnValue(own);
    }
}
