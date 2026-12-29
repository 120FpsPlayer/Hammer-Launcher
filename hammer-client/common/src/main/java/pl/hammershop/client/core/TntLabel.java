package pl.hammershop.client.core;

import pl.hammershop.client.module.feature.TntTimer;
import pl.hammershop.client.ui.Font;

import java.util.HashMap;
import java.util.Map;

/**
 * How „Licznik TNT” looks over a lit TNT: the seconds in our own font with a dark edge, from green over yellow to red, a bar that
 * burns down under them, „×5” beside them for a pile, a beat in the last second and a half. Quads of {@link Cosmetics#STRIDE}
 * numbers a corner (x to the right, y up from the TNT), all of one picture ({@link #TEXTURE}); the version layer turns them to the
 * camera with {@link #matrix} and hands them to the game among the world's own things, so what stands in front of them hides them.
 */
public final class TntLabel {
    private static final Font.Atlas FONT = Font.BOLD.atlas(72);
    public static final String TEXTURE = FONT.texture;
    /** Blocks: how tall the numbers are, how high over the TNT, how wide and tall the bar is. */
    static final float HEIGHT = 0.34f, AIR = 0.3f, BAR = 0.78f, THICK = 0.055f;
    /** The dark edge of the letters, and how far in front of it they lie. */
    private static final float EDGE = 0.026f, NEAR = 0.008f;
    /** From here on (blocks) a label no longer gets smaller with the distance, until it is this many times its size. */
    private static final double STILL = 9;
    private static final float MOST = 3.2f;
    private static final int STEPS = 60;
    static final int DARK = 0x120E0D;

    /** Some quads in one colour (ARGB). */
    public static final class Piece {
        public float[] quads;
        public int color;
    }

    /** One label ready to be drawn: `n` pieces, the back ones first. */
    public static final class Look {
        public final Piece[] pieces = {new Piece(), new Piece(), new Piece(), new Piece(), new Piece(), new Piece()};
        public int n;

        private void add(float[] quads, int color) {
            pieces[n].quads = quads;
            pieces[n++].color = color;
        }
    }

    private static final Map<String, float[][]> WORDS = new HashMap<>();
    private static final float[][] BARS = new float[STEPS + 1][];
    private static float[] back;

    private TntLabel() {
    }

    /** What stands over it: „3.4s”, or whole seconds „4s” – always rounded up, so nothing is said to be over before it is. */
    public static String words(float ticks, boolean tenths) {
        int n = (int) Math.ceil(Math.max(0, ticks) / (tenths ? 2 : 20) - 1e-4);
        return tenths ? n / 10 + "." + n % 10 + "s" : n + "s";
    }

    /** The colour of so much time (RGB): green, yellow at a second and a half, orange, red at the end. */
    public static int tint(float ticks) {
        if (ticks >= 50) return 0x62E67E;
        if (ticks >= 30) return mix(0xFFDA4D, 0x62E67E, (ticks - 30) / 20f);
        if (ticks >= 16) return mix(0xFF8A2E, 0xFFDA4D, (ticks - 16) / 14f);
        return mix(0xFF3B30, 0xFF8A2E, Math.max(0, ticks) / 16f);
    }

    /** How solid it is that far away: it fades out over the last tenth of the range. */
    static float solid(double away, double range) {
        return (float) Math.max(0, Math.min(1, (range - away) / Math.max(1, range * 0.1)));
    }

    /** How big it is: the picked size, the same on the screen from {@link #STILL} blocks on, and a beat twice a second at the end. */
    static float size(double away, float ticks, float picked, boolean beat) {
        float s = picked * (float) Math.max(1, Math.min(MOST, away / STILL));
        if (beat && ticks < 30) {
            float after = 1 - ticks % 10 / 10;
            s *= 1 + 0.2f * (1 - after) * (1 - after) * (1 - after);
        }
        return s;
    }

    /** This label as the module wants it, into `out`; false: nothing to see. */
    public static boolean build(TntClock.Label l, TntTimer m, Look out) {
        out.n = 0;
        float solid = solid(l.away, m.range());
        if (solid < 0.04f) return false;
        int alpha = Math.round(solid * 255) << 24, rim = Math.round(solid * 225) << 24 | DARK, color = m.color(l.left);
        if (m.bar()) {
            if (back == null) back = box(-BAR / 2 - 0.028f, -0.028f, BAR / 2 + 0.028f, THICK + 0.028f, 0);
            out.add(back, rim);
            float[] left = bar(l.left / l.whole);
            if (left.length > 0) out.add(left, alpha | color);
        }
        String words = words(l.left, m.tenths());
        float[][] time = lay(words, 1, 0);
        out.add(time[1], rim);
        out.add(time[0], alpha | mix(color, 0xFFFFFF, 0.12f));
        if (l.count > 1) {
            float[][] more = lay("×" + Math.min(999, l.count), 0.62f, wide(words) / 2 + 0.07f);
            out.add(more[1], rim);
            out.add(more[0], alpha | 0xF2ECE6);
        }
        return true;
    }

    /**
     * The matrix (column after column) that stands this label over its TNT, facing the camera. cx, cy, cz: the camera; yaw, pitch: its
     * turn in degrees, as the game counts them.
     */
    public static void matrix(TntClock.Label l, TntTimer m, double cx, double cy, double cz, float yaw, float pitch, boolean beat, float[] out) {
        float s = size(l.away, l.left, m.size(), beat);
        PetNames.face(l.x - cx, l.y + AIR - cy, l.z - cz, yaw, pitch, out);
        for (int i = 0; i < 12; i++) if ((i & 3) != 3) out[i] *= s;
    }

    private static float[] bar(float left) {
        int step = Math.round(Math.max(0, Math.min(1, left)) * STEPS);
        if (BARS[step] == null) BARS[step] = step == 0 ? new float[0] : box(-BAR / 2, 0, -BAR / 2 + BAR * step / STEPS, THICK, NEAR);
        return BARS[step];
    }

    /** A plain rectangle: painted with the middle of the „|”, which is solid. */
    private static float[] box(float x0, float y0, float x1, float y1, float z) {
        float[] g = FONT.glyph('|'), out = new float[4 * Cosmetics.STRIDE];
        float u = (g[0] + g[2] / 2) / FONT.texW, v = (g[1] + g[3] / 2) / FONT.texH;
        PetNames.quad(out, 0, x0, y0, x1, y1, z, u, v, u, v);
        return out;
    }

    /** Every digit is as wide as the widest one, or the numbers would dance while they run. */
    private static float step(char c) {
        if (c < '0' || c > '9') return FONT.glyph(c)[6];
        float most = 0;
        for (char d = '0'; d <= '9'; d++) most = Math.max(most, FONT.glyph(d)[6]);
        return most;
    }

    private static float wide(String words) {
        float w = 0;
        for (int i = 0; i < words.length(); i++) w += step(words.charAt(i));
        return w * HEIGHT / (FONT.ascent + FONT.descent);
    }

    /** {letters, their edge}: standing on the bar, in the middle (`from` 0) or from there to the right. Made once for each. */
    private static float[][] lay(String words, float scale, float from) {
        if (WORDS.size() > 400) WORDS.clear();
        return WORDS.computeIfAbsent(from == 0 ? words : words + "|" + from, key -> {
            float k = HEIGHT * scale / (FONT.ascent + FONT.descent), pen = from == 0 ? -wide(words) * scale / 2 : from, foot = THICK + 0.02f;
            int n = words.length(), l = 0, e = 0;
            float[] letters = new float[n * 4 * Cosmetics.STRIDE], edge = new float[n * 8 * 4 * Cosmetics.STRIDE];
            for (int i = 0; i < n; i++) {
                char c = words.charAt(i);
                float[] g = FONT.glyph(c);
                float x0 = pen + (g[4] + (step(c) - g[6]) / 2) * k, x1 = x0 + g[2] * k, y1 = foot + HEIGHT * scale - g[5] * k, y0 = y1 - g[3] * k;
                float u0 = g[0] / FONT.texW, u1 = (g[0] + g[2]) / FONT.texW, v0 = g[1] / FONT.texH, v1 = (g[1] + g[3]) / FONT.texH;
                l = PetNames.quad(letters, l, x0, y0, x1, y1, NEAR, u0, v0, u1, v1);
                for (int side = 0; side < 8; side++) {
                    float dx = (float) Math.cos(side * Math.PI / 4) * EDGE, dy = (float) Math.sin(side * Math.PI / 4) * EDGE;
                    e = PetNames.quad(edge, e, x0 + dx, y0 + dy, x1 + dx, y1 + dy, 0, u0, v0, u1, v1);
                }
                pen += step(c) * k;
            }
            return new float[][] {letters, edge};
        });
    }

    private static int mix(int a, int b, float t) {
        return PetNames.mix(a, b, Math.max(0, Math.min(1, t)));
    }
}
