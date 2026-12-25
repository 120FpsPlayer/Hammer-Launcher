package pl.hammershop.client.ui;

import java.util.ArrayList;
import java.util.List;

/**
 * Keeps what is drawn later on top where drawing is collected into batches (Minecraft 1.21.2 – 1.21.5).
 *
 * The game itself paints a batch as soon as another kind of drawing begins, so the order holds by itself. ImmediatelyFast
 * – in the launcher's set of FPS mods – keeps every kind open for the whole HUD and paints the kinds one after another
 * in the order they were first used: a fill made after a picture lands in the fills' batch, which was opened before
 * the picture, and ends up under it. That hid the player's arrow and the „N” of the minimap.
 *
 * A kind that is used again after another one needs everything painted first; a kind used for the first time does not,
 * so the batches stay as large as the order allows.
 */
public final class DrawOrder {
    /** Plain coloured areas and gradients. */
    public static final String FILL = "#fill";
    /** The game's own text and items: a batching mod paints these after the rest, so nothing else may follow them. */
    public static final String TEXT = "#text";
    public static final String ITEM = "#item";

    private final List<String> open = new ArrayList<>();

    /** Everything before was painted (or nothing was drawn yet). */
    public void painted() {
        open.clear();
    }

    /** The next thing drawn is of this kind; true = paint what waits first. */
    public boolean mustPaint(String kind) {
        int n = open.size();
        String last = n == 0 ? "" : open.get(n - 1);
        if (last.equals(kind)) return false;
        boolean must = last.equals(TEXT) || last.equals(ITEM) || open.contains(kind);
        if (must) open.clear();
        open.add(kind);
        return must;
    }
}
