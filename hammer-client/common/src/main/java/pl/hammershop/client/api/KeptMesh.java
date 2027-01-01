package pl.hammershop.client.api;

/**
 * Quads that stay the same for many frames, in the space of the whole screen (GUI pixels, no transform): the HUD between two
 * of its changes. The same object comes back frame after frame through {@link Gfx#kept}; {@link #version} goes up when what it
 * holds is another one, so a game version may keep what it has prepared from it in {@link #own}.
 */
public final class KeptMesh {
    /** null = plain colours. */
    public String texture;
    public float[] xy = new float[256];
    public float[] uv = new float[256];
    public int[] argb = new int[128];
    public int corners;
    /** Every corner has the same colour (a picture or a word in one tint): {@link #tint}. */
    public boolean tinted;
    public int tint;
    public float left, top, right, bottom;
    /** {x1, y1, x2, y2} in GUI pixels, or null. */
    public int[] clip;
    public int version;
    /** Belongs to the game version that draws it. */
    public Object own;

    /** Room for this many corners; what was there is not kept. */
    public void room(int need) {
        if (need <= argb.length) return;
        int size = Math.max(need, argb.length * 2);
        xy = new float[size * 2];
        uv = new float[size * 2];
        argb = new int[size];
    }
}
