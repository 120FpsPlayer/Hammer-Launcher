package pl.hammershop.client.legacy;

import org.lwjgl.LWJGLException;
import org.lwjgl.opengl.Display;
import org.lwjgl.opengl.DisplayMode;
import pl.hammershop.client.core.WindowFrame;

import java.util.Locale;

/**
 * „Pełny ekran bez ramki” on LWJGL 2: whether a window has a frame is asked when it is made, and every new display mode makes it anew.
 * As on newer versions it is a pixel wider than the monitor on Windows, or a graphics driver takes it for a real full screen.
 */
public final class LegacyWindow {
    private static final String FRAMELESS = "org.lwjgl.opengl.Window.undecorated";
    private static final String OS = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
    /** How much wider than the monitor the window is now. */
    public static int more;
    private static boolean bare;

    private LegacyWindow() {
    }

    static boolean wanted() {
        return WindowFrame.on() && !OS.contains("mac");
    }

    static boolean bare() {
        return bare;
    }

    /** In place of the game's Display.setFullscreen. */
    public static void fullscreen(boolean full) throws LWJGLException {
        if (full && wanted()) {
            bare = true;
            more = OS.contains("win") ? 1 : 0;
            System.setProperty(FRAMELESS, "true");
            DisplayMode desktop = Display.getDesktopDisplayMode();
            Display.setFullscreen(false);
            Display.setLocation(0, 0);
            Display.setDisplayMode(new DisplayMode(desktop.getWidth() + more, desktop.getHeight()));
            Display.setLocation(0, 0);
            return;
        }
        if (bare) {
            // the frame comes back with a window made anew, in the middle of the monitor
            bare = false;
            more = 0;
            System.setProperty(FRAMELESS, "false");
            Display.setLocation(-1, -1);
            Display.setDisplayMode(full ? Display.getDesktopDisplayMode() : Display.getDisplayMode());
        }
        Display.setFullscreen(full);
    }
}
