package pl.hammershop.client.legacy.mixin;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.entity.player.PlayerInventory;
import net.minecraft.resource.ResourcePack;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.legacy.LegacyHooks;
import pl.hammershop.client.legacy.LegacyPlatform;
import pl.hammershop.client.legacy.LegacyWindow;

import java.util.List;

@Mixin(MinecraftClient.class)
public abstract class MinecraftMixin {
    @Shadow
    @Final
    private List<ResourcePack> resourcePacks;

    @Inject(method = "tick", at = @At("HEAD"))
    private void hammer$tick(CallbackInfo ci) {
        LegacyPlatform.tick();
    }

    /** Once for every frame. */
    @Inject(method = "runGameLoop", at = @At("HEAD"))
    private void hammer$frame(CallbackInfo ci) {
        LegacyPlatform.frame();
    }

    /** The vanilla title screen becomes our main menu. */
    @ModifyVariable(method = "setScreen", at = @At("HEAD"), argsOnly = true)
    private Screen hammer$swap(Screen screen) {
        return LegacyPlatform.swap(screen);
    }

    /** Our assets (textures, key names) as a resource pack that is always on – before the game reads its packs. */
    @Inject(method = "reloadResources", at = @At("HEAD"))
    private void hammer$assets(CallbackInfo ci) {
        LegacyHooks.addPack(resourcePacks);
    }

    /** With the zoom key held the mouse wheel zooms instead of changing the hotbar slot. */
    @Redirect(method = "tick", at = @At(value = "INVOKE", target = "Lnet/minecraft/entity/player/PlayerInventory;scrollInHotbar(I)V"))
    private void hammer$scroll(PlayerInventory inventory, int amount) {
        if (!LegacyPlatform.scroll(amount)) inventory.scrollInHotbar(amount);
    }

    @Shadow
    private int width;

    /** „Pełny ekran bez ramki”: a window without a frame where the game would take the monitor for itself. */
    @Redirect(method = {"setDisplayBounds", "toggleFullscreen"}, at = @At(value = "INVOKE", target = "Lorg/lwjgl/opengl/Display;setFullscreen(Z)V", remap = false))
    private void hammer$fullscreen(boolean full) throws org.lwjgl.LWJGLException {
        LegacyWindow.fullscreen(full);
    }

    /** (at the start the game asks the window how wide it is – the column beyond the monitor is not its to draw) */
    @Inject(method = "setDisplayBounds", at = @At("TAIL"))
    private void hammer$visible(CallbackInfo ci) {
        width -= LegacyWindow.more;
    }

    /** „Mniej FPS w tle” and „Tryb AFK”: a lower frame limit while the window is in the background or nobody plays. */
    @Inject(method = "getMaxFramerate()I", at = @At("RETURN"), cancellable = true)
    private void hammer$framerate(CallbackInfoReturnable<Integer> cir) {
        int limit = cir.getReturnValueI();
        int lower = LegacyPlatform.framerateLimit(limit);
        if (lower != limit) cir.setReturnValue(lower);
    }
}
