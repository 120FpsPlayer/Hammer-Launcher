package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.Hammer;

/**
 * "Mniej FPS w tle": the frame limit the game asks for every frame, lowered while its window is not the active one
 * (another window on top, alt-tab). The game's own limits (menus, a minimised window, AFK) still apply when lower.
 */
//#if MC >= 1.21.2
@Mixin(com.mojang.blaze3d.platform.FramerateLimitTracker.class)
//#else
@Mixin(Minecraft.class)
//#endif
public abstract class FramerateMixin {
    //#if MC >= 1.21.2
    /** During an FPS test nobody touches the mouse: the game must not take that for a player who went away (30 FPS after a minute). */
    @Inject(method = "getFramerateLimit()I", at = @At("HEAD"))
    private void hammer$test(CallbackInfoReturnable<Integer> cir) {
        if (pl.hammershop.client.core.Benchmark.running()) ((com.mojang.blaze3d.platform.FramerateLimitTracker) (Object) this).onInputReceived();
    }

    //#endif
    @Inject(method = "getFramerateLimit()I", at = @At("RETURN"), cancellable = true)
    private void hammer$background(CallbackInfoReturnable<Integer> cir) {
        Minecraft mc = Minecraft.getInstance();
        if (mc == null) return;
        int limit = cir.getReturnValueI();
        int lower = Hammer.framerateLimit(limit, mc.isWindowActive());
        if (lower != limit) cir.setReturnValue(lower);
    }
}
