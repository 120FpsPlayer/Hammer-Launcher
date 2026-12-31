package pl.hammershop.client.fabric;

import pl.hammershop.client.core.WindowFrame;

import java.util.Locale;

/** The game's window as BorderlessMixin made it (up to 1.21.11; newer games do it themselves). */
public interface BorderlessWindow {
    String OS = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
    boolean WINDOWS = OS.contains("win") && !OS.contains("darwin");

    /** Full screen without a frame is wanted, and this system can do it (on a Mac full screen is a space of its own). */
    static boolean wanted() {
        return WindowFrame.on() && !OS.contains("mac");
    }

    /** Fills the screen anew, the way that is wanted now. */
    void hammer$again();

    /** It has no frame now. */
    boolean hammer$bare();
}
