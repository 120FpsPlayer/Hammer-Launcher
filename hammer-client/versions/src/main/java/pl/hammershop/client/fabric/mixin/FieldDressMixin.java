package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.20.2

import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.resources.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import pl.hammershop.client.fabric.GameDress;

/** The frame of the game's text fields in our look; what is typed in them stays the game's (GameDress). */
@Mixin(EditBox.class)
public abstract class FieldDressMixin {
    //#if MC >= 26.4
    @WrapOperation(method = "extractWidgetRenderState", require = 0, at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/GuiGraphicsExtractor;blitSprite(Lnet/minecraft/client/gui/GuiPipeline;Lnet/minecraft/resources/Identifier;IIII)V"))
    private void hammer$frame(GuiGraphicsExtractor graphics, net.minecraft.client.gui.GuiPipeline how, Identifier sprite, int x, int y, int width, int height, Operation<Void> original) {
        if (!GameDress.field(graphics, (AbstractWidget) (Object) this, x, y, width, height)) original.call(graphics, how, sprite, x, y, width, height);
    }
    //#elif MC >= 26.3
    @WrapOperation(method = "extractWidgetRenderState", require = 0, at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/GuiGraphicsExtractor;blitSprite(Lcom/mojang/renderpearl/api/pipeline/RenderPipeline;Lnet/minecraft/resources/Identifier;IIII)V"))
    private void hammer$frame(GuiGraphicsExtractor graphics, com.mojang.renderpearl.api.pipeline.RenderPipeline how, Identifier sprite, int x, int y, int width, int height, Operation<Void> original) {
        if (!GameDress.field(graphics, (AbstractWidget) (Object) this, x, y, width, height)) original.call(graphics, how, sprite, x, y, width, height);
    }
    //#elif MC >= 26.1
    @WrapOperation(method = "extractWidgetRenderState", require = 0, at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/GuiGraphicsExtractor;blitSprite(Lcom/mojang/blaze3d/pipeline/RenderPipeline;Lnet/minecraft/resources/Identifier;IIII)V"))
    private void hammer$frame(GuiGraphicsExtractor graphics, com.mojang.blaze3d.pipeline.RenderPipeline how, Identifier sprite, int x, int y, int width, int height, Operation<Void> original) {
        if (!GameDress.field(graphics, (AbstractWidget) (Object) this, x, y, width, height)) original.call(graphics, how, sprite, x, y, width, height);
    }
    //#elif MC >= 1.21.11
    @WrapOperation(method = "renderWidget", require = 0, at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/GuiGraphics;blitSprite(Lcom/mojang/blaze3d/pipeline/RenderPipeline;Lnet/minecraft/resources/Identifier;IIII)V"))
    private void hammer$frame(GuiGraphicsExtractor graphics, com.mojang.blaze3d.pipeline.RenderPipeline how, Identifier sprite, int x, int y, int width, int height, Operation<Void> original) {
        if (!GameDress.field(graphics, (AbstractWidget) (Object) this, x, y, width, height)) original.call(graphics, how, sprite, x, y, width, height);
    }
    //#elif MC >= 1.21.6
    @WrapOperation(method = "renderWidget", require = 0, at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/GuiGraphics;blitSprite(Lcom/mojang/blaze3d/pipeline/RenderPipeline;Lnet/minecraft/resources/ResourceLocation;IIII)V"))
    private void hammer$frame(GuiGraphicsExtractor graphics, com.mojang.blaze3d.pipeline.RenderPipeline how, Identifier sprite, int x, int y, int width, int height, Operation<Void> original) {
        if (!GameDress.field(graphics, (AbstractWidget) (Object) this, x, y, width, height)) original.call(graphics, how, sprite, x, y, width, height);
    }
    //#elif MC >= 1.21.2
    @WrapOperation(method = "renderWidget", require = 0, at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/GuiGraphics;blitSprite(Ljava/util/function/Function;Lnet/minecraft/resources/ResourceLocation;IIII)V"))
    private void hammer$frame(GuiGraphicsExtractor graphics, java.util.function.Function<?, ?> how, Identifier sprite, int x, int y, int width, int height, Operation<Void> original) {
        if (!GameDress.field(graphics, (AbstractWidget) (Object) this, x, y, width, height)) original.call(graphics, how, sprite, x, y, width, height);
    }
    //#else
    @WrapOperation(method = "renderWidget", require = 0, at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/GuiGraphics;blitSprite(Lnet/minecraft/resources/ResourceLocation;IIII)V"))
    private void hammer$frame(GuiGraphicsExtractor graphics, Identifier sprite, int x, int y, int width, int height, Operation<Void> original) {
        if (!GameDress.field(graphics, (AbstractWidget) (Object) this, x, y, width, height)) original.call(graphics, sprite, x, y, width, height);
    }
    //#endif
}
//#endif
