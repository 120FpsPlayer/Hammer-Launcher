//#if MC < 26.1
package pl.hammershop.client.fabric.mixin;

import com.mojang.blaze3d.platform.Monitor;
import com.mojang.blaze3d.platform.ScreenManager;
import com.mojang.blaze3d.platform.Window;
import org.lwjgl.glfw.GLFW;
import org.lwjgl.glfw.GLFWVidMode;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.BorderlessWindow;

/**
 * „Pełny ekran bez ramki” ({@link pl.hammershop.client.core.WindowFrame}): where the game would take the whole monitor for itself, its window loses the
 * frame and becomes as large as the monitor – as Minecraft itself does it from 26.1 on. The game still thinks it is in full screen, so F11, its
 * option and the size of the window to come back to work as ever.
 *
 * <p>On Windows the window is one pixel wider than the monitor: a window of exactly that size a graphics driver takes for a real full screen, and other
 * windows vanish behind it again. The game does not draw into that column.
 */
@Mixin(Window.class)
public abstract class BorderlessMixin implements BorderlessWindow {
    @Shadow
    private int windowedX, windowedY, windowedWidth, windowedHeight, x, y, width, height, framebufferWidth;
    @Shadow
    private boolean fullscreen;
    @Shadow
    @Final
    private ScreenManager screenManager;
    @Unique
    private boolean hammer$bare;
    @Unique
    private int hammer$more;

    @Shadow
    protected abstract void setMode();

    @Inject(method = "setMode", at = @At("HEAD"), cancellable = true)
    private void hammer$frame(CallbackInfo ci) {
        //#if MC >= 1.21.9
        long id = ((Window) (Object) this).handle();
        //#else
        long id = ((Window) (Object) this).getWindow();
        //#endif
        Monitor monitor = this.fullscreen && BorderlessWindow.wanted() ? this.screenManager.findBestMonitor((Window) (Object) this) : null;
        if (monitor == null) {
            if (!this.hammer$bare) return;
            // the frame comes back, and the game finds the window it knows from before
            this.hammer$bare = false;
            this.hammer$more = 0;
            this.x = this.windowedX;
            this.y = this.windowedY;
            this.width = this.windowedWidth;
            this.height = this.windowedHeight;
            GLFW.glfwSetWindowAttrib(id, GLFW.GLFW_DECORATED, GLFW.GLFW_TRUE);
            return;
        }
        boolean own = GLFW.glfwGetWindowMonitor(id) != 0L; // the monitor is the game's alone
        if (!own && !this.hammer$bare) {
            this.windowedX = this.x;
            this.windowedY = this.y;
            this.windowedWidth = this.width;
            this.windowedHeight = this.height;
        }
        this.hammer$bare = true;
        GLFW.glfwSetWindowAttrib(id, GLFW.GLFW_DECORATED, GLFW.GLFW_FALSE);
        // given back, the monitor has its own resolution again – only then is it asked for it
        if (own) GLFW.glfwSetWindowMonitor(id, 0L, monitor.getX(), monitor.getY(), Math.max(1, this.windowedWidth), Math.max(1, this.windowedHeight), GLFW.GLFW_DONT_CARE);
        GLFWVidMode now = GLFW.glfwGetVideoMode(monitor.getMonitor());
        this.x = monitor.getX();
        this.y = monitor.getY();
        this.width = now != null ? now.width() : monitor.getCurrentMode().getWidth();
        this.height = now != null ? now.height() : monitor.getCurrentMode().getHeight();
        this.hammer$more = BorderlessWindow.WINDOWS ? 1 : 0;
        GLFW.glfwSetWindowMonitor(id, 0L, this.x, this.y, this.width + this.hammer$more, this.height, GLFW.GLFW_DONT_CARE);
        ci.cancel();
    }

    /** The column beyond the monitor is not the game's to draw. */
    @ModifyVariable(method = "onFramebufferResize", at = @At("HEAD"), argsOnly = true, ordinal = 0)
    private int hammer$visible(int wide) {
        return wide > this.hammer$more ? wide - this.hammer$more : wide;
    }

    @Inject(method = "refreshFramebufferSize", at = @At("TAIL"))
    private void hammer$visible(CallbackInfo ci) {
        if (this.framebufferWidth > this.hammer$more) this.framebufferWidth -= this.hammer$more;
    }

    @Override
    public void hammer$again() {
        if (this.fullscreen) this.setMode();
    }

    @Override
    public boolean hammer$bare() {
        return this.hammer$bare;
    }
}
//#endif
