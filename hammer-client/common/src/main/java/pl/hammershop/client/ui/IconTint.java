package pl.hammershop.client.ui;

import java.util.HashMap;
import java.util.Map;

/**
 * The colour of a picture (a world's or a server's icon), for the glow our screens draw round it. Whoever hands a
 * picture to the game as a texture tells its pixels here once; the screens only look the colour up.
 */
public final class IconTint {
    private static final Map<String, Integer> KNOWN = new HashMap<>();

    private IconTint() {
    }

    /** Remembers the colour of the texture `name` from its pixels (0xAARRGGBB). */
    public static void learn(String name, int[] argb) {
        if (name != null && argb != null) KNOWN.put(name, pick(argb));
    }

    public static boolean knows(String name) {
        return name != null && KNOWN.containsKey(name);
    }

    /** The colour learnt for this texture, or `fallback`. */
    public static int of(String name, int fallback) {
        Integer c = name == null ? null : KNOWN.get(name);
        return c == null ? fallback : c;
    }

    /**
     * One lively colour of a picture: the mean of its pixels, each counted the more the more colourful it is, then
     * lifted so that it glows on our dark screens. A grey picture gives a soft warm white.
     */
    public static int pick(int[] argb) {
        double r = 0, g = 0, b = 0, sum = 0;
        for (int c : argb) {
            int a = c >>> 24;
            if (a < 128) continue;
            int cr = c >> 16 & 0xFF, cg = c >> 8 & 0xFF, cb = c & 0xFF;
            int max = Math.max(cr, Math.max(cg, cb)), min = Math.min(cr, Math.min(cg, cb));
            double weight = 0.06 + (max - min) / 255.0 * (0.35 + max / 255.0);
            r += cr * weight;
            g += cg * weight;
            b += cb * weight;
            sum += weight;
        }
        if (sum <= 0) return 0xFFFFD9B0;
        r /= sum;
        g /= sum;
        b /= sum;
        double max = Math.max(r, Math.max(g, b)), min = Math.min(r, Math.min(g, b));
        if (max - min < 14) return 0xFFFFE6CC; // no colour to speak of
        // stretch it: the brightest channel to 255, the others pushed away from grey
        double lift = 255.0 / max;
        double grey = (r + g + b) / 3 * lift;
        int or = clamp(grey + (r * lift - grey) * 1.35), og = clamp(grey + (g * lift - grey) * 1.35), ob = clamp(grey + (b * lift - grey) * 1.35);
        return 0xFF000000 | or << 16 | og << 8 | ob;
    }

    private static int clamp(double v) {
        return (int) Math.max(0, Math.min(255, Math.round(v)));
    }
}
