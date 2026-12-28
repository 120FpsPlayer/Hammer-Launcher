package pl.hammershop.client.core;

import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;

/**
 * What Hammer Client reads from its own files once – the letters, the icons, every cosmetic with its model – read ahead on a
 * thread of its own while the game starts. Each of these used to be read by the frame that needed it first: the first frame of
 * the loading screen, and the first one in a world, stood still for a tenth of a second (three on a slow laptop).
 *
 * Nothing here is needed to be ready: whoever asks earlier reads the file itself, as before, and whoever asks in the middle of
 * the reading waits for the rest of it.
 */
public final class Warmup {
    private Warmup() {
    }

    public static void files() {
        run(() -> Font.values()[0].atlas(16)); // every size of both weights
        run(() -> Draw.hasIcon("back"));
        run(() -> load("pl.hammershop.client.screens.Scene"));
        run(Cosmetics::items);
        run(() -> load("pl.hammershop.client.core.ItemSkins"));
        run(() -> load("pl.hammershop.client.core.CapeDesign"));
        run(() -> load("pl.hammershop.client.core.Titles"));
        run(() -> load("pl.hammershop.client.core.Styles"));
    }

    private static void load(String name) {
        try {
            Class.forName(name, true, Warmup.class.getClassLoader());
        } catch (ClassNotFoundException e) {
            throw new IllegalStateException(e);
        }
    }

    private static void run(Runnable part) {
        try {
            part.run();
        } catch (RuntimeException | LinkageError e) {
            Log.warn("Nie udało się wczytać z wyprzedzeniem", e); // the one who needs it says what is wrong
        }
    }
}
