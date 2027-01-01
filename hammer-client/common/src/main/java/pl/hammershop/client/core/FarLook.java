package pl.hammershop.client.core;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.module.Modules;

import java.util.Arrays;

/**
 * How much of what a player wears is worth drawing from where the camera stands. A whole season set is up to eight hundred
 * little boxes; from across an arena most of them are a pixel or two – they cost as much as a big one, and only twinkle.
 * So every face knows its own size, and a player far away is drawn without the faces nobody could make out:
 *
 * <ul>
 * <li>up to {@link #NEAR} blocks: everything;</li>
 * <li>further: only faces as big as a pixel or two on this very screen (its height, the field of view, the zoom);</li>
 * <li>past {@link #MIDDLE}: nothing small at all (chains, spikes, props), the light in a texture stands still, no soft shell
 * round a glowing thing, no specks;</li>
 * <li>past {@link #FAR}: only what makes the figure's outline – wings, a cape, a hat.</li>
 * </ul>
 *
 * The distances are halved while „Tryb turbo” or one of the launcher's two light presets is on, and stretched by a zoom, as
 * the thing is then nearer for the eye. The player themselves and everybody in photo mode always get everything. Nothing is
 * allocated while drawing: the shortened lists of faces are made once per part, when first needed.
 */
public final class FarLook {
    /** Blocks (at the usual field of view of 70°). */
    static final float NEAR = 12, MIDDLE = 32, FAR = 64;
    /**
     * The smallest face worth drawing: the side of a square as big as it, in pixels – at {@link #NEAR}, growing evenly to the
     * one at {@link #MIDDLE} and staying there; and the smallest in blocks past that (two of the model's pixels).
     */
    private static final float PIXELS = 1.5f, FAR_PIXELS = 3f, SMALL = 0.12f;
    /** The steps the list of faces is shortened in: a face smaller than a square with this side (blocks) is left out. */
    static final float[] STEPS = {0, 0.012f, 0.018f, 0.026f, 0.036f, 0.048f, 0.064f, 0.088f, 0.120f, 0.150f, 0.190f, 0.250f};
    /** A face this much thinner than that square is a line nobody sees, however long it is. */
    private static final float THIN = 0.3f;
    private static final float USUAL = (float) Math.tan(Math.toRadians(35));
    private static final float[] NOTHING = new float[0];

    /** How tall the picture is, in real pixels – told by the game version every tick. */
    public static int height = 1080;

    /** Everything is drawn, whatever the distance (only for measuring). */
    public static boolean off;

    // what the camera is like, once a frame at most
    private static float pixel = 0.0012f, stretch = 1;
    private static long told;

    private FarLook() {
    }

    /** The camera of this moment: its field of view (degrees, up and down), the picture's height in pixels; strained: a slow computer. */
    static void camera(double fov, int height, boolean strained) {
        double half = Math.tan(Math.toRadians(Math.max(1, Math.min(170, fov))) / 2);
        pixel = (float) (2 * half / Math.max(200, height));
        stretch = (float) (USUAL / half) * (strained ? 0.5f : 1);
    }

    /** Looks at the camera again when a few milliseconds have passed: every player of a frame is judged by the same one. */
    private static void camera() {
        long now = System.nanoTime();
        if (now - told < 4_000_000 && now >= told) return;
        told = now;
        Config c = Hammer.config();
        boolean strained = Hammer.strained();
        camera(Hammer.lastFov(), height, strained);
    }

    /**
     * How a player (or a pet) this many blocks away is drawn: a number for the questions below. all: whatever the distance –
     * the player themselves, everybody in photo mode.
     */
    public static int at(double distance, boolean all) {
        if (all || off || Hammer.photo().active()) return 0;
        camera();
        return level(distance);
    }

    static int level(double distance) {
        float far = (float) distance / stretch;
        if (far <= NEAR) return 0;
        boolean small = far > MIDDLE;
        float need = pixel * (float) distance * (small ? FAR_PIXELS : PIXELS + (FAR_PIXELS - PIXELS) * (far - NEAR) / (MIDDLE - NEAR));
        if (small) need = Math.max(need, SMALL);
        int step = 0;
        while (step + 1 < STEPS.length && STEPS[step + 1] <= need) step++;
        return step | (small ? 16 : 0) | (far > FAR ? 32 : 0) | 64;
    }

    /** Past the middle distance: moving light stands still, no shells of light, no specks, no props. */
    public static boolean plain(int look) {
        return (look & 16) != 0;
    }

    /** So far away that only the outline counts. */
    public static boolean outline(int look) {
        return (look & 32) != 0;
    }

    /** Not right beside the camera: one soft layer round a glowing thing is as good as three. */
    public static boolean away(int look) {
        return look != 0;
    }

    /** Nothing of this part would be seen (asked before anything is worked out for it). */
    public static boolean gone(Cosmetics.Part part, int look) {
        int step = look & 15;
        return step != 0 && part.biggest < STEPS[step];
    }

    /** The faces of a part that show from there – its own list when that is all of them; perhaps none. */
    public static float[] quads(Cosmetics.Part part, int look) {
        int step = look & 15;
        if (step == 0) return part.quads;
        float[] q = part.far[step];
        return q != null ? q : (part.far[step] = shorter(part.all, part.traits, STEPS[step]));
    }

    /** {@link Cosmetics.Part#shut} for the faces {@link #quads} gives from there. */
    public static boolean[] shut(Cosmetics.Part part, int look) {
        int step = look & 15;
        if (step == 0 || part.traits == null) return part.shut;
        boolean[] b = part.farShut[step];
        return b != null ? b : (part.farShut[step] = shut(part.all, part.traits, STEPS[step]));
    }

    /** The side of a square as big as this face, in blocks – 0 for one that is only a line at this size. */
    static float size(float[] q, int at, float smallest) {
        float a = edge(q, at, at + Cosmetics.STRIDE), b = edge(q, at + Cosmetics.STRIDE, at + 2 * Cosmetics.STRIDE);
        return Math.min(a, b) < smallest * THIN ? 0 : (float) Math.sqrt(a * b);
    }

    private static float edge(float[] q, int a, int b) {
        float x = q[a] - q[b], y = q[a + 1] - q[b + 1], z = q[a + 2] - q[b + 2];
        return (float) Math.sqrt(x * x + y * y + z * z);
    }

    static float biggest(float[] quads) {
        float most = 0;
        for (int i = 0; i + 4 * Cosmetics.STRIDE <= quads.length; i += 4 * Cosmetics.STRIDE) most = Math.max(most, size(quads, i, 0));
        return most;
    }

    /**
     * The faces at least this big. Close by (0) one that another box lies on is not needed; from further away it is – the box
     * on it may be too small to be drawn there, and one would look through a hole.
     */
    static float[] shorter(float[] quads, byte[] traits, float smallest) {
        int face = 4 * Cosmetics.STRIDE, n = 0;
        float[] out = new float[quads.length];
        for (int i = 0; i + face <= quads.length; i += face) {
            if (left(quads, traits, i, smallest)) continue;
            System.arraycopy(quads, i, out, n, face);
            n += face;
        }
        return n == quads.length ? quads : n == 0 ? NOTHING : Arrays.copyOf(out, n);
    }

    static boolean[] shut(float[] quads, byte[] traits, float smallest) {
        if (traits == null) return null;
        int face = 4 * Cosmetics.STRIDE, n = 0;
        boolean any = false;
        boolean[] out = new boolean[traits.length];
        for (int i = 0; i + face <= quads.length; i += face) if (!left(quads, traits, i, smallest)) any |= out[n++] = (traits[i / face] & Cosmetics.SHUT) != 0;
        return any ? Arrays.copyOf(out, n) : null;
    }

    private static boolean left(float[] quads, byte[] traits, int i, float smallest) {
        if (smallest > 0) return size(quads, i, smallest) < smallest;
        return traits != null && (traits[i / (4 * Cosmetics.STRIDE)] & Cosmetics.PRESSED) != 0;
    }
}
