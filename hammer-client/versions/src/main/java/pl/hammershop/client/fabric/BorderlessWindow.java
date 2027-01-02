package pl.hammershop.client.fabric;

import pl.hammershop.client.core.WindowFrame;

import java.util.Locale;

/** The game's window as BorderlessMixin made it (up to 26.2; newer games do it themselves). */
public interface BorderlessWindow {
    String OS = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
    boolean WINDOWS = OS.contains("win") && !OS.contains("darwin");
    /** Other systems place a window as they like (-Dhammerclient.window.settle=true: looked after there too – for trying it out). */
    boolean SETTLES = WINDOWS || Boolean.getBoolean("hammerclient.window.settle");

    /** Full screen without a frame is wanted, and this system can do it (on a Mac full screen is a space of its own). */
    static boolean wanted() {
        return WindowFrame.on() && !OS.contains("mac");
    }

    /** Fills the screen anew, the way that is wanted now. */
    void hammer$again();

    /** It has no frame now. */
    boolean hammer$bare();

    /**
     * Called now and then: a window without a frame that does not stand where it should takes its place. Windows gives a hidden window no new place – and
     * hidden it is whenever somebody leaves an ordinary full screen to pick another one in the launcher: back from the taskbar it would be exactly as
     * large as the monitor, a real full screen to a graphics driver, and the live chat behind it once more. The same after the monitor got another
     * resolution.
     */
    void hammer$settle();
}
