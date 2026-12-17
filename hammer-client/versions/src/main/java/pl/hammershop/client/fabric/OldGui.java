package pl.hammershop.client.fabric;

//#if MC < 1.20
import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiComponent;
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.world.item.ItemStack;

/**
 * The few calls of 1.20's GuiGraphics our drawing uses, for game versions before it: there the game hands every
 * GUI method a PoseStack (versions/renames.txt turns GuiGraphics into PoseStack there) and draws through static
 * helpers. Each user keeps one and re-aims it at the frame's PoseStack.
 */
public final class OldGui {
    private PoseStack pose;

    public OldGui aim(PoseStack pose) {
        this.pose = pose;
        return this;
    }

    public PoseStack pose() {
        return pose;
    }

    public int guiWidth() {
        return Minecraft.getInstance().getWindow().getGuiScaledWidth();
    }

    public int guiHeight() {
        return Minecraft.getInstance().getWindow().getGuiScaledHeight();
    }

    public void fill(int x1, int y1, int x2, int y2, int argb) {
        GuiComponent.fill(pose, x1, y1, x2, y2, argb);
    }

    public void fillGradient(int x1, int y1, int x2, int y2, int argbTop, int argbBottom) {
        Gradient.gradient(pose, x1, y1, x2, y2, argbTop, argbBottom);
    }

    public int drawString(Font font, String text, int x, int y, int argb, boolean shadow) {
        return shadow ? font.drawShadow(pose, text, x, y, argb) : font.draw(pose, text, x, y, argb);
    }

    //#if MC >= 1.19.4
    public void renderItem(ItemStack stack, int x, int y) {
        Minecraft.getInstance().getItemRenderer().renderAndDecorateItem(pose, stack, x, y);
    }

    public void renderItemDecorations(Font font, ItemStack stack, int x, int y) {
        Minecraft.getInstance().getItemRenderer().renderGuiItemDecorations(pose, font, stack, x, y);
    }
    //#else
    // Before 1.19.4 items in the GUI were drawn with the model-view stack, not a PoseStack: ours is put on it for the call.
    public void renderItem(ItemStack stack, int x, int y) {
        withPose(() -> Minecraft.getInstance().getItemRenderer().renderAndDecorateItem(stack, x, y));
    }

    public void renderItemDecorations(Font font, ItemStack stack, int x, int y) {
        withPose(() -> Minecraft.getInstance().getItemRenderer().renderGuiItemDecorations(font, stack, x, y));
    }

    private void withPose(Runnable draw) {
        //#if MC < 1.17
        // (1.16 and older: the fixed-function matrix stack)
        RenderSystem.pushMatrix();
        RenderSystem.multMatrix(pose.last().pose());
        try {
            draw.run();
        } finally {
            RenderSystem.popMatrix();
        }
        //#else
        PoseStack view = RenderSystem.getModelViewStack();
        view.pushPose();
        view.mulPoseMatrix(pose.last().pose());
        RenderSystem.applyModelViewMatrix();
        try {
            draw.run();
        } finally {
            view.popPose();
            RenderSystem.applyModelViewMatrix();
        }
        //#endif
    }
    //#endif

    public void enableScissor(int x1, int y1, int x2, int y2) {
        //#if MC >= 1.19
        GuiComponent.enableScissor(x1, y1, x2, y2);
        //#else
        // Before 1.19 there is only the window's scissor: GUI units turned into window pixels, counted from the bottom.
        com.mojang.blaze3d.platform.Window window = Minecraft.getInstance().getWindow();
        double scale = window.getGuiScale();
        int w = Math.max(0, x2 - x1), h = Math.max(0, y2 - y1);
        RenderSystem.enableScissor((int) (x1 * scale), (int) (window.getHeight() - (y1 + h) * scale), (int) (w * scale), (int) (h * scale));
        //#endif
    }

    public void disableScissor() {
        //#if MC >= 1.19
        GuiComponent.disableScissor();
        //#else
        RenderSystem.disableScissor();
        //#endif
    }

    public MultiBufferSource.BufferSource bufferSource() {
        return Minecraft.getInstance().renderBuffers().bufferSource();
    }

    /** GuiComponent's fillGradient is protected: reached through a subclass. */
    private abstract static class Gradient extends GuiComponent {
        //#if MC >= 1.17
        static void gradient(PoseStack pose, int x1, int y1, int x2, int y2, int top, int bottom) {
            fillGradient(pose, x1, y1, x2, y2, top, bottom, 0);
        }
        //#else
        // (before 1.17 the method was the GuiComponent's own: one is kept for it)
        private static final Gradient OWN = new Gradient() {
        };

        static void gradient(PoseStack pose, int x1, int y1, int x2, int y2, int top, int bottom) {
            OWN.fillGradient(pose, x1, y1, x2, y2, top, bottom);
        }
        //#endif
    }

    public void flush() {
        RenderSystem.disableDepthTest();
        bufferSource().endBatch();
        RenderSystem.enableDepthTest();
    }
}
//#endif
