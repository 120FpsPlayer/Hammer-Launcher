package pl.hammershop.client.module;

import pl.hammershop.client.Hammer;

/**
 * A module drawn on the in-game HUD. Until the player drags it somewhere, it sits in one of the corner / centre
 * stacks ({@link Anchor}) with the other modules of that stack, so nothing ever overlaps by default. Dragging it in
 * the HUD editor gives it its own place (kept as shares of the screen, so it fits any window size).
 */
public abstract class HudModule extends Module {
    public enum Anchor {
        TOP_LEFT, TOP_RIGHT, BOTTOM_LEFT, BOTTOM_RIGHT, TOP_CENTER, MIDDLE, BOTTOM_CENTER
    }

    public final Anchor anchor;
    /** Place inside the stack: lower numbers come first (nearest the corner). */
    public int order;
    public final Setting.Slider scale;
    /** Size of the last frame, before scaling (0 = drew nothing). */
    public float w = 40;
    public float h = 12;
    /** Where the automatic layout put it (GUI pixels). */
    float autoX;
    float autoY;
    /** What {@link KeptHud} keeps of it between two frames. */
    KeptHud.Kept kept;
    /** In the HUD editor: how far beside its place (GUI pixels) and how big (1 = its size) it is drawn this moment – it glides there. */
    public float glideX, glideY, glideS = 1;

    /** In the HUD editor: 0 … 1, how much this one is meant now (under the mouse, selected) – what only shows up now and then steps back otherwise. */
    public float meant = 1;

    /** Drawn right where it stands. */
    public void still() {
        glideX = glideY = 0;
        glideS = meant = 1;
    }

    protected HudModule(String id, String icon, boolean defaultOn, Anchor anchor) {
        this(id, icon, Category.HUD, defaultOn, anchor);
    }

    protected HudModule(String id, String icon, Category category, boolean defaultOn, Anchor anchor) {
        super(id, icon, category, defaultOn);
        this.anchor = anchor;
        this.scale = slider("scale", 1f, 0.5f, 2.5f, 0.05f, "x");
    }

    protected abstract void draw(HudCanvas c);

    /** Turns with the player's view, or moves all the time: it is never left alone for longer than a few milliseconds. */
    public boolean lively() {
        return false;
    }

    public final void render(HudCanvas c) {
        c.w = 0;
        c.h = 0;
        draw(c);
        w = c.w;
        h = c.h;
    }

    private static float clamp01(float v) {
        return Float.isNaN(v) ? 0f : Math.max(0f, Math.min(1f, v));
    }

    /** Sits in one of the corner / centre stacks until placed by hand (the game's own HUD parts keep their own place). */
    public boolean stacked() {
        return true;
    }

    /**
     * Something of the game's own the stacks must go round while it is on the screen (a boss bar, a server's scoreboard): where it
     * is – {left, top, right, bottom} on a HUD of sw × sh – or null.
     */
    public float[] obstacle(float sw, float sh, boolean editor) {
        return null;
    }

    /** The player placed it by hand. */
    public boolean placed() {
        return data().x >= 0 && data().y >= 0;
    }

    /**
     * The glass HUD is a little finer than the blocky one on a large interface: its lines are measured against the height of the
     * window (the drawing has 17 px letters at 768), never blown up on a small interface. Set before each frame of the HUD.
     */
    private static float fine = 1f;

    static void measure(float realHeight, double guiScale) {
        fine = fineOn((float) (realHeight / guiScale), pl.hammershop.client.ui.Glass.on());
    }

    /** The same for a HUD of this height in GUI pixels. */
    static float fineOn(float sh, boolean glass) {
        return glass ? Math.max(0.62f, Math.min(1f, sh * 0.0225f / 8)) : 1f;
    }

    /** How big the module is drawn: its own size × the size of the whole HUD. */
    public float size() {
        return scale.value() * Hammer.config().hudScaleInUse() * (stacked() ? fine : 1f);
    }

    public float scaledW() {
        return w * size();
    }

    public float scaledH() {
        return h * size();
    }

    /** Top-left corner on a HUD of sw × sh GUI pixels. */
    public float left(float sw) {
        return placed() ? clamp01(data().x) * Math.max(0, sw - scaledW()) : autoX;
    }

    public float top(float sh) {
        return placed() ? clamp01(data().y) * Math.max(0, sh - scaledH()) : autoY;
    }

    /** Stores a dragged top-left corner as shares of the free space. */
    public void moveTo(float px, float py, float sw, float sh) {
        data().x = sw > scaledW() ? clamp01(px / (sw - scaledW())) : 0f;
        data().y = sh > scaledH() ? clamp01(py / (sh - scaledH())) : 0f;
        Hammer.config().markDirty();
    }

    public void resetPosition() {
        data().x = -1f;
        data().y = -1f;
        Hammer.config().markDirty();
    }
}
