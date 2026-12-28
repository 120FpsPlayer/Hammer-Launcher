package pl.hammershop.client.core;

/**
 * The colour of a reforged thing („Przekuwanie”): one formula, the same in the launcher's figure (JavaScript) and in
 * every game version – {@code common/src/test/resources/forge-colors.json} holds pairs both must reproduce.
 *
 * <p>Per pixel, in HSV, all numbers 0 … 1 and doubles: hue = the picked colour's; saturation = clamp(0.35 × its own +
 * 0.75 × the colour's); value = clamp(its own × (0.55 + 0.6 × the colour's value)). A white highlight (own saturation
 * below 0.12 and value above 0.85) keeps 70 % of itself: every channel is 0.7 × its own + 0.3 × the new one. Alpha is
 * never touched. A picked colour without a hue of its own (white, a grey, black) leaves every pixel its own hue.
 * Channels are rounded half up at the very end.
 */
public final class ForgeColor {
    private ForgeColor() {
    }

    /** One pixel (ARGB) in the colour `rgb` (0xRRGGBB). */
    public static int apply(int argb, int rgb) {
        double cr = (rgb >> 16 & 255) / 255.0, cg = (rgb >> 8 & 255) / 255.0, cb = (rgb & 255) / 255.0;
        double cv = Math.max(cr, Math.max(cg, cb)), cd = cv - Math.min(cr, Math.min(cg, cb));
        double cs = cv <= 0 ? 0 : cd / cv;
        return apply(argb, cd <= 0 ? -1 : hue(cr, cg, cb, cv, cd), cs, cv);
    }

    /** Every pixel of a picture in the colour `rgb`; the picture itself stays as it is. */
    public static int[] apply(int[] argb, int rgb) {
        double cr = (rgb >> 16 & 255) / 255.0, cg = (rgb >> 8 & 255) / 255.0, cb = (rgb & 255) / 255.0;
        double cv = Math.max(cr, Math.max(cg, cb)), cd = cv - Math.min(cr, Math.min(cg, cb));
        double cs = cv <= 0 ? 0 : cd / cv, ch = cd <= 0 ? -1 : hue(cr, cg, cb, cv, cd);
        int[] out = new int[argb.length];
        int last = 0, made = 0; // (a texture is full of runs of one colour)
        for (int i = 0; i < argb.length; i++) {
            int p = argb[i];
            if ((p >>> 24) == 0) {
                out[i] = p;
                continue;
            }
            if (p != last) {
                last = p;
                made = apply(p, ch, cs, cv);
            }
            out[i] = made;
        }
        return out;
    }

    /** ch: the picked colour's hue (0 … 6), below 0 for a colour without one. */
    private static int apply(int argb, double ch, double cs, double cv) {
        double r = (argb >> 16 & 255) / 255.0, g = (argb >> 8 & 255) / 255.0, b = (argb & 255) / 255.0;
        double v = Math.max(r, Math.max(g, b)), d = v - Math.min(r, Math.min(g, b));
        double s = v <= 0 ? 0 : d / v;
        double h = ch >= 0 ? ch : d <= 0 ? 0 : hue(r, g, b, v, d);
        double ns = clamp(0.35 * s + 0.75 * cs), nv = clamp(v * (0.55 + 0.6 * cv));
        int i = (int) Math.floor(h) % 6;
        double f = h - Math.floor(h), p = nv * (1 - ns), q = nv * (1 - f * ns), t = nv * (1 - (1 - f) * ns);
        double nr = i == 0 || i == 5 ? nv : i == 1 ? q : i == 4 ? t : p;
        double ng = i == 1 || i == 2 ? nv : i == 0 ? t : i == 3 ? q : p;
        double nb = i == 3 || i == 4 ? nv : i == 2 ? t : i == 5 ? q : p;
        if (s < 0.12 && v > 0.85) {
            nr = 0.7 * r + 0.3 * nr;
            ng = 0.7 * g + 0.3 * ng;
            nb = 0.7 * b + 0.3 * nb;
        }
        return argb & 0xFF000000 | channel(nr) << 16 | channel(ng) << 8 | channel(nb);
    }

    /** Hue 0 … 6 of a colour that has one (v its largest channel, d the largest minus the smallest). */
    private static double hue(double r, double g, double b, double v, double d) {
        double h = v == r ? (g - b) / d : v == g ? 2 + (b - r) / d : 4 + (r - g) / d;
        return h < 0 ? h + 6 : h;
    }

    private static double clamp(double x) {
        return x < 0 ? 0 : x > 1 ? 1 : x;
    }

    private static int channel(double x) {
        return Math.max(0, Math.min(255, (int) Math.floor(x * 255 + 0.5)));
    }
}
