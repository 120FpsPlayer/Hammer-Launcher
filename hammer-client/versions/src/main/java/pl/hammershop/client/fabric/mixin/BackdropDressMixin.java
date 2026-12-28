package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.GameDress;

/** Behind the game's menus outside a world: the living Hammer scene in place of the turning panorama (older games: the dirt). */
@Mixin(Screen.class)
public abstract class BackdropDressMixin {
    //#if MC >= 26.4
    @Inject(method = "extractPanorama", at = @At("HEAD"), cancellable = true)
    private void hammer$scene(GuiGraphicsExtractor graphics, CallbackInfo ci) {
    //#elif MC >= 26.1
    @Inject(method = "extractPanorama", at = @At("HEAD"), cancellable = true)
    private void hammer$scene(GuiGraphicsExtractor graphics, float partialTick, CallbackInfo ci) {
    //#elif MC >= 1.20.5
    @Inject(method = "renderPanorama", at = @At("HEAD"), cancellable = true)
    private void hammer$scene(GuiGraphicsExtractor graphics, float partialTick, CallbackInfo ci) {
    //#elif MC >= 1.19.4
    @Inject(method = "renderDirtBackground", at = @At("HEAD"), cancellable = true)
    private void hammer$scene(GuiGraphicsExtractor graphics, CallbackInfo ci) {
    //#else
    @Inject(method = "renderDirtBackground", at = @At("HEAD"), cancellable = true)
    private void hammer$scene(int offset, CallbackInfo ci) {
        com.mojang.blaze3d.vertex.PoseStack graphics = new com.mojang.blaze3d.vertex.PoseStack(); // (this one is drawn without one: the screen as it stands)
    //#endif
        if (GameDress.backdrop(graphics, (Screen) (Object) this)) ci.cancel();
    }
}
