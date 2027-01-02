//#if MC < 26.3
package pl.hammershop.client.fabric.mixin;

import com.mojang.blaze3d.platform.Monitor;
//#if MC >= 26.2
import com.mojang.blaze3d.platform.MonitorManager;
//#else
import com.mojang.blaze3d.platform.ScreenManager;
//#endif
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
 * frame and becomes as large as the monitor – as Minecraft itself does it from 26.3 on (26.1 and 26.2 have a
 * „soft” full screen on Windows, but it still lies over everything and hides itself when another window is clicked). The game still thinks it is in full screen, so F11, its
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
    //#if MC >= 26.2
    private MonitorManager monitorManager;
    //#else
    private ScreenManager screenManager;
    //#endif
    @Unique
    private boolean hammer$bare;
    @Unique
    private int hammer$more;
    /** Where the window without a frame was put: x, y, width (with the columns beyond the monitor), height. */
    @Unique
    private int[] hammer$place;
    @Unique
    private int hammer$tries, hammer$looks;

    @Shadow
    protected abstract void setMode();

    //#if MC >= 26.2
    @Shadow
    protected abstract boolean isSoftScreen();
    //#endif

    /** How many columns of the window are not the game's to draw – 26.2 leaves the one of its own full screen out itself. */
    @Unique
    private int hammer$beyond() {
        //#if MC >= 26.2
        return this.hammer$more > 0 && this.isSoftScreen() ? this.hammer$more - 1 : this.hammer$more;
        //#else
        return this.hammer$more;
        //#endif
    }

    @Unique
    private long hammer$id() {
        //#if MC >= 1.21.9
        return ((Window) (Object) this).handle();
        //#else
        return ((Window) (Object) this).getWindow();
        //#endif
    }

    @Unique
    private Monitor hammer$monitor() {
        //#if MC >= 26.2
        return this.monitorManager.findBestMonitor((Window) (Object) this);
        //#else
        return this.screenManager.findBestMonitor((Window) (Object) this);
        //#endif
    }

    /** Where a monitor lies and how large it is right now: { x, y, width, height }. */
    @Unique
    private static int[] hammer$area(Monitor monitor) {
        //#if MC >= 26.2
        GLFWVidMode now = GLFW.glfwGetVideoMode(monitor.monitor());
        return new int[] {monitor.x(), monitor.y(), now != null ? now.width() : monitor.currentMode().getWidth(), now != null ? now.height() : monitor.currentMode().getHeight()};
        //#else
        GLFWVidMode now = GLFW.glfwGetVideoMode(monitor.getMonitor());
        return new int[] {monitor.getX(), monitor.getY(), now != null ? now.width() : monitor.getCurrentMode().getWidth(), now != null ? now.height() : monitor.getCurrentMode().getHeight()};
        //#endif
    }

    @Inject(method = "setMode", at = @At("HEAD"), cancellable = true)
    private void hammer$frame(CallbackInfo ci) {
        long id = this.hammer$id();
        Monitor monitor = this.fullscreen && BorderlessWindow.wanted() ? this.hammer$monitor() : null;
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
        int[] area = hammer$area(monitor);
        // given back, the monitor has its own resolution again – only then is it asked for it
        if (own) {
            GLFW.glfwSetWindowMonitor(id, 0L, area[0], area[1], Math.max(1, this.windowedWidth), Math.max(1, this.windowedHeight), GLFW.GLFW_DONT_CARE);
            area = hammer$area(monitor);
        }
        this.x = area[0];
        this.y = area[1];
        this.width = area[2];
        this.height = area[3];
        this.hammer$more = BorderlessWindow.WINDOWS ? 1 : 0;
        this.hammer$place = new int[] {this.x, this.y, this.width + this.hammer$more, this.height};
        GLFW.glfwSetWindowMonitor(id, 0L, this.x, this.y, this.width + this.hammer$more, this.height, GLFW.GLFW_DONT_CARE);
        ci.cancel();
    }

    /** The column beyond the monitor is not the game's to draw. */
    @ModifyVariable(method = "onFramebufferResize", at = @At("HEAD"), argsOnly = true, ordinal = 0)
    private int hammer$visible(int wide) {
        int beyond = this.hammer$beyond();
        return wide > beyond ? wide - beyond : wide;
    }

    @Inject(method = "refreshFramebufferSize", at = @At("TAIL"))
    private void hammer$visible(CallbackInfo ci) {
        int beyond = this.hammer$beyond();
        if (this.framebufferWidth > beyond) this.framebufferWidth -= beyond;
    }

    @Override
    public void hammer$again() {
        if (this.fullscreen) this.setMode();
    }

    @Override
    public boolean hammer$bare() {
        return this.hammer$bare;
    }

    @Override
    public void hammer$settle() {
        if (!BorderlessWindow.SETTLES || !this.fullscreen || !this.hammer$bare || this.hammer$place == null) return;
        long id = this.hammer$id();
        if (GLFW.glfwGetWindowAttrib(id, GLFW.GLFW_ICONIFIED) != GLFW.GLFW_FALSE) {
            this.hammer$tries = 0; // (hidden: looked at once it is back)
            return;
        }
        int[] left = {0}, top = {0}, wide = {0}, high = {0};
        GLFW.glfwGetWindowPos(id, left, top);
        GLFW.glfwGetWindowSize(id, wide, high);
        int[] now = {left[0], top[0], wide[0], high[0]};
        boolean there = java.util.Arrays.equals(now, this.hammer$place);
        if (there && ++this.hammer$looks % 20 != 0) { // (the monitor itself is asked only every five seconds)
            this.hammer$tries = 0;
            return;
        }
        Monitor monitor = this.hammer$monitor();
        if (monitor == null) return;
        int[] area = hammer$area(monitor);
        area[2] += this.hammer$more;
        if (java.util.Arrays.equals(now, area)) {
            this.hammer$place = area;
            this.hammer$tries = 0;
        } else if (this.hammer$tries++ < 3) { // (somebody else who holds it in another place wins: never a fight)
            pl.hammershop.client.core.Log.info("Okno gry bez ramki wraca na swoje miejsce: " + now[2] + "×" + now[3] + " → " + area[2] + "×" + area[3]);
            this.setMode();
        }
    }
}
//#endif
