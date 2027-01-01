package pl.hammershop.client.api;

/**
 * Drawing surface of one frame, implemented once per Minecraft version (and by the offline preview renderer).
 * Coordinates are GUI-scaled pixels of the game, transformed by the matrix stack (push / translate / scale).
 * Colours are ARGB ints. Textures are named relative to assets/hammerclient/textures/ without ".png".
 */
public interface Gfx {
    /** Screen size in GUI-scaled pixels. */
    int width();

    int height();

    /** Real (framebuffer) pixels per GUI-scaled pixel. */
    double guiScale();

    void fill(int x1, int y1, int x2, int y2, int argb);

    /** Vertical gradient. */
    void gradient(int x1, int y1, int x2, int y2, int argbTop, int argbBottom);

    /** A tinted part of a texture: (u, v, uw, vh) in texture pixels of a texW × texH texture, drawn into (x, y, w, h). */
    void image(String texture, int x, int y, int w, int h, float u, float v, int uw, int vh, int texW, int texH, int argb);

    /** Minecraft's own font. */
    int mcTextWidth(String text);

    void mcText(String text, int x, int y, int argb, boolean shadow);

    /** A 16×16 item icon; `stack` is an opaque handle from {@link Game}. */
    void item(Object stack, int x, int y);

    void push();

    void pop();

    void translate(float x, float y);

    void scale(float sx, float sy);

    /**
     * What follows lies on top of everything drawn until now – until the pop of the push around it. Up to 1.21.5 flat screens
     * have depth: the game's own letters and items lie in front of what is drawn over them later, unless that is moved up.
     */
    default void above() {
    }

    /** Turns what follows round the origin, clockwise (radians). Inside a push / pop, and only for pictures and fills. */
    void rotate(float radians);

    /**
     * Quads with corners of their own – four after each other, in the order top-left, bottom-left, bottom-right, top-right
     * (the other way round the game would take them for the back of something). `xy` holds x, y per corner in the current
     * space, `uv` u, v per corner as shares (0–1) of the texture, `argb` one colour per corner; `corners` says how many of
     * them count. Without a texture (null) the quads are plain colour and `uv` is not read. The arrays may be used again
     * by the caller right after this call.
     */
    void mesh(String texture, float[] xy, float[] uv, int[] argb, int corners);

    /**
     * A finished mesh, drawn as it is – no transform of this moment applies, its own clip does. Nothing else may lie between two
     * calls that the order of drawing would not put there anyway: it is drawn now, over everything before it.
     */
    default void kept(KeptMesh m) {
        if (m.clip != null) clip(m.clip[0], m.clip[1], m.clip[2], m.clip[3]);
        mesh(m.texture, m.xy, m.uv, m.argb, m.corners);
        if (m.clip != null) unclip();
    }

    /**
     * true: pictures in one tint are drawn in another way than quads with a colour per corner here (the shader for those drops what
     * is nearly clear up to 1.21.1), so the two must not be joined into one {@link KeptMesh}.
     */
    default boolean tintsApart() {
        return false;
    }

    /**
     * For {@link pl.hammershop.client.ui.Sketch}, which puts a whole HUD into a few draws: a plate of glass begins here (its
     * rectangle in the current space), then {@link #layer} says what each part of it is. Drawing straight away needs neither.
     */
    default void plate(float x0, float y0, float x1, float y1) {
    }

    /** 0 the plate's shadow, 1 the blurred picture in it, 2 its film and rim, 3 whatever stands on it (the usual state). */
    default void layer(int layer) {
    }

    /**
     * The blurred picture of what lies behind our glass, as a texture for {@link #mesh} that covers the whole screen –
     * u to the right, v downwards when {@link #glassFlipped} is false. null when there is none (this game version cannot
     * make one, it failed, or this is the first frame): glass is then only tinted.
     */
    default String glass() {
        return null;
    }

    /** The blurred picture stands on its head (v = 0 is the bottom of the screen), as the game's own targets do. */
    default boolean glassFlipped() {
        return false;
    }

    /**
     * Everything drawn until now – the world, the HUD, the picture of a menu – is what lies behind the glass drawn from now
     * on. Only for our own screens, once per frame; without it the glass shows the world alone.
     */
    default void glassBehind() {
    }

    /** Clips to a rectangle given in untransformed GUI-scaled pixels (the matrix stack does not apply). */
    void clip(int x1, int y1, int x2, int y2);

    void unclip();
}
