package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.20.5

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractSelectionList;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
//#if MC >= 1.21.9
import net.minecraft.client.gui.layouts.LayoutElement;
import org.spongepowered.asm.mixin.injection.Coerce;
//#endif
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
//#if MC < 1.21.4
import net.minecraft.util.Mth;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.Redirect;
//#endif
import pl.hammershop.client.fabric.GameDress;

/** The game's lists (servers, worlds, options, packs, keys …) in our look: what they stand on, the rows, the picked one, the scroll bar (GameDress). */
@Mixin(AbstractSelectionList.class)
public abstract class ListDressMixin extends AbstractWidget {
    protected ListDressMixin(int x, int y, int width, int height, Component message) {
        super(x, y, width, height, message);
    }

    //#if MC >= 26.1
    @Inject(method = "extractListBackground", at = @At("HEAD"), cancellable = true, require = 0)
    //#else
    @Inject(method = "renderListBackground", at = @At("HEAD"), cancellable = true, require = 0)
    //#endif
    private void hammer$pane(GuiGraphicsExtractor graphics, CallbackInfo ci) {
        if (GameDress.list(graphics, this)) ci.cancel();
    }

    //#if MC >= 26.1
    @Inject(method = "extractListSeparators", at = @At("HEAD"), cancellable = true, require = 0)
    //#else
    @Inject(method = "renderListSeparators", at = @At("HEAD"), cancellable = true, require = 0)
    //#endif
    private void hammer$edges(GuiGraphicsExtractor graphics, CallbackInfo ci) {
        if (GameDress.edges(graphics, this)) ci.cancel();
    }

    //#if MC >= 26.4
    @Inject(method = "extractItem", at = @At("HEAD"), require = 0)
    private void hammer$row(GuiGraphicsExtractor graphics, @Coerce LayoutElement entry, CallbackInfo ci) {
        GameDress.row(graphics, entry, entry.getX(), entry.getY(), entry.getWidth(), entry.getHeight());
    }
    //#elif MC >= 26.1
    @Inject(method = "extractItem", at = @At("HEAD"), require = 0)
    private void hammer$row(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick, @Coerce LayoutElement entry, CallbackInfo ci) {
        GameDress.row(graphics, entry, entry.getX(), entry.getY(), entry.getWidth(), entry.getHeight());
    }
    //#elif MC >= 1.21.9
    @Inject(method = "renderItem", at = @At("HEAD"), require = 0)
    private void hammer$row(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick, @Coerce LayoutElement entry, CallbackInfo ci) {
        GameDress.row(graphics, entry, entry.getX(), entry.getY(), entry.getWidth(), entry.getHeight());
    }
    //#else
    @Inject(method = "renderItem", at = @At("HEAD"), require = 0)
    private void hammer$row(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick, int index, int left, int top, int width, int height, CallbackInfo ci) {
        java.util.List<?> rows = ((AbstractSelectionList<?>) (Object) this).children();
        GameDress.row(graphics, index >= 0 && index < rows.size() ? rows.get(index) : this, left, top, width, height);
    }
    //#endif

    //#if MC >= 26.1
    @Inject(method = "extractSelection", at = @At("HEAD"), cancellable = true, require = 0)
    private void hammer$picked(GuiGraphicsExtractor graphics, @Coerce LayoutElement entry, int color, CallbackInfo ci) {
        if (GameDress.selection(graphics, entry.getX(), entry.getY(), entry.getWidth(), entry.getHeight())) ci.cancel();
    }
    //#elif MC >= 1.21.9
    @Inject(method = "renderSelection", at = @At("HEAD"), cancellable = true, require = 0)
    private void hammer$picked(GuiGraphicsExtractor graphics, @Coerce LayoutElement entry, int color, CallbackInfo ci) {
        if (GameDress.selection(graphics, entry.getX(), entry.getY(), entry.getWidth(), entry.getHeight())) ci.cancel();
    }
    //#else
    @Inject(method = "renderSelection", at = @At("HEAD"), cancellable = true, require = 0)
    private void hammer$picked(GuiGraphicsExtractor graphics, int top, int width, int height, int outer, int inner, CallbackInfo ci) {
        if (GameDress.selection(graphics, getX() + (getWidth() - width) / 2, top - 2, width, height + 4)) ci.cancel();
    }
    //#endif

    //#if MC < 1.21.4
    @Shadow
    protected abstract boolean scrollbarVisible();

    @Shadow
    protected abstract int getScrollbarPosition();

    @Shadow
    protected abstract int getMaxPosition();

    @Shadow
    public abstract int getMaxScroll();

    @Shadow
    public abstract double getScrollAmount();

    /** The bar is drawn in the middle of the list's own drawing: ours goes there instead, and the game is told there is none. */
    @Redirect(method = "renderWidget", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/components/AbstractSelectionList;scrollbarVisible()Z"), require = 0)
    private boolean hammer$bar(AbstractSelectionList<?> list, GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick) {
        if (!scrollbarVisible()) return false;
        int size = Mth.clamp((int) ((float) (getHeight() * getHeight()) / (float) getMaxPosition()), 32, getHeight() - 8);
        int at = Math.max(getY(), (int) getScrollAmount() * (getHeight() - size) / Math.max(1, getMaxScroll()) + getY());
        return !GameDress.scrollbar(graphics, this, getScrollbarPosition(), at, size);
    }
    //#endif
}
//#endif
