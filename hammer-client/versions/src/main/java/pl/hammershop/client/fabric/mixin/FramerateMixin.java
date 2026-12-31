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
 * Put in before other mods' (the priority): behind another window Dynamic FPS answers this question itself at the very start of
 * the method, and what comes after it is never asked – so while our switch is on we are the first.
 */
//#if MC >= 1.21.2
@Mixin(value = com.mojang.blaze3d.platform.FramerateLimitTracker.class, priority = 900)
//#else
@Mixin(value = Minecraft.class, priority = 900)
//#endif
public abstract class FramerateMixin {
    @Inject(method = "getFramerateLimit()I", at = @At("HEAD"), cancellable = true)
    private void hammer$first(CallbackInfoReturnable<Integer> cir) {
        Minecraft mc = Minecraft.getInstance();
        if (mc == null) return;
        if (pl.hammershop.client.core.Benchmark.running()) {
            //#if MC >= 1.21.2
            // nobody touches the mouse during an FPS test: the game must not take that for a player who went away (30 FPS after a minute)
            ((com.mojang.blaze3d.platform.FramerateLimitTracker) (Object) this).onInputReceived();
            //#endif
            return;
        }
        if (mc.isWindowActive() || !Hammer.limitsBehind()) return;
        //#if MC >= 1.21.2
        int most = mc.options == null ? 60 : mc.options.framerateLimit().get();
        //#else
        int most = mc.getWindow().getFramerateLimit();
        //#endif
        cir.setReturnValue(Hammer.framerateLimit(most, false));
    }

    @Inject(method = "getFramerateLimit()I", at = @At("RETURN"), cancellable = true)
    private void hammer$background(CallbackInfoReturnable<Integer> cir) {
        Minecraft mc = Minecraft.getInstance();
        if (mc == null) return;
        int limit = cir.getReturnValueI();
        int lower = Hammer.framerateLimit(limit, mc.isWindowActive());
        if (lower != limit) cir.setReturnValue(lower);
    }
}
