package pl.hammershop.client.core;

import pl.hammershop.client.ui.Draw;

import java.util.Random;

/**
 * The cover of a song and everything painted from it for „Co teraz gra”: its own colours, the cover with round corners,
 * the soft backdrop of the card, the label of the record – and the record and its arm themselves. All of it plain
 * pixels (0xAARRGGBB) in exactly the size it is drawn in, worked out once per song on a thread of our own, so a frame
 * only has to show finished pictures. What gets turned or squeezed is painted finer than it is shown (`over`) from
 * softened pixels: that stays smooth although the game picks single texels.
 */
public final class CoverArt {
    /** Tells pictures apart (the file's name, or what a drawn one was made from). */
    public final String key;
    private final int[] argb;
    private final int side;
    /** Two lively colours of the picture – for glows, the progress bar and the words – and a deep one behind text. */
    public final int first;
    public final int second;
    public final int deep;

    private CoverArt(String key, int[] argb, int side) {
        this.key = key;
        this.argb = argb;
        this.side = side;
        int[] c = colours(argb);
        first = c[0];
        second = c[1];
        deep = c[2];
    }

    /** A square picture (side × side). */
    public static CoverArt of(String key, int[] argb, int side) {
        return new CoverArt(key, argb, side);
    }

    /** Drawn by us from the title – the player gave no cover (or not yet). */
    public boolean drawn() {
        return key.startsWith("plain:");
    }

    // ───────────── colours ─────────────

    private static final int HUES = 24;

    /**
     * {first, second, deep}: the hue that carries the picture (big and colourful counts), another one well away from it
     * – a neighbour when there is none –, both lifted until they glow on a dark plate. A grey picture gives warm whites.
     */
    static int[] colours(int[] argb) {
        double[] weight = new double[HUES], sat = new double[HUES], cos = new double[HUES], sin = new double[HUES];
        int step = Math.max(1, argb.length / 6000);
        double all = 0, colour = 0;
        for (int i = 0; i < argb.length; i += step) {
            int c = argb[i];
            int r = c >> 16 & 0xFF, g = c >> 8 & 0xFF, b = c & 0xFF;
            int max = Math.max(r, Math.max(g, b)), min = Math.min(r, Math.min(g, b));
            all++;
            if (max < 28 || max - min < 18) continue;
            double s = (max - min) / (double) max, v = max / 255.0, w = s * s * (0.25 + v);
            double h = Draw.hue(c);
            int bin = Math.min(HUES - 1, (int) (h * HUES));
            weight[bin] += w;
            sat[bin] += s * w;
            cos[bin] += Math.cos(h * 2 * Math.PI) * w;
            sin[bin] += Math.sin(h * 2 * Math.PI) * w;
            colour += w;
        }
        if (all == 0 || colour / all < 0.012) return new int[] {0xFFFFE9D2, 0xFFFFC58A, 0xFF1C1815};
        int a = -1;
        double best = 0;
        for (int i = 0; i < HUES; i++) {
            double w = weight[i] + 0.5 * (weight[(i + 1) % HUES] + weight[(i + HUES - 1) % HUES]);
            if (w > best) {
                best = w;
                a = i;
            }
        }
        int b = -1;
        double next = best * 0.14; // smaller than this it is only a speck
        for (int i = 0; i < HUES; i++) {
            int d = Math.abs(i - a);
            d = Math.min(d, HUES - d);
            if (d < 4) continue;
            double w = (weight[i] + 0.5 * (weight[(i + 1) % HUES] + weight[(i + HUES - 1) % HUES])) * (1 + d / 5.0);
            if (w > next) {
                next = w;
                b = i;
            }
        }
        float h1 = hueOf(a, cos, sin), h2 = b >= 0 ? hueOf(b, cos, sin) : h1 + 0.09f;
        float s1 = (float) Math.min(0.78, 0.35 + sat[a] / Math.max(1e-6, weight[a]) * 0.45);
        float s2 = b >= 0 ? (float) Math.min(0.72, 0.32 + sat[b] / Math.max(1e-6, weight[b]) * 0.42) : s1 * 0.75f;
        return new int[] {bright(h1, s1), bright(h2, s2), Draw.hsv(h1, Math.min(0.62f, s1), 0.13f)};
    }

    private static float hueOf(int bin, double[] cos, double[] sin) {
        int l = (bin + HUES - 1) % HUES, r = (bin + 1) % HUES;
        double h = Math.atan2(sin[bin] + 0.5 * (sin[l] + sin[r]), cos[bin] + 0.5 * (cos[l] + cos[r])) / (2 * Math.PI);
        return (float) (h < 0 ? h + 1 : h);
    }

    /** A hue as a light that can be read on a dark ground: blues and reds need more white than yellows and greens. */
    private static int bright(float h, float s) {
        for (int i = 0; i < 12; i++) {
            int c = Draw.hsv(h, s, 1f);
            if (light(c) >= 0.5) return c;
            s -= 0.05f;
        }
        return Draw.hsv(h, Math.max(0.1f, s), 1f);
    }

    /** How light a colour looks, 0–1. */
    public static double light(int c) {
        return (0.299 * (c >> 16 & 0xFF) + 0.587 * (c >> 8 & 0xFF) + 0.114 * (c & 0xFF)) / 255;
    }

    // ───────────── sampling ─────────────

    /** The picture softened round (u, v) – in its own pixels – over `r` pixels, as {r, g, b}. */
    private void soft(double u, double v, double r, double[] out) {
        double sr = 0, sg = 0, sb = 0, sum = 0;
        int x0 = (int) Math.floor(u - r + 0.5), x1 = (int) Math.ceil(u + r - 0.5), y0 = (int) Math.floor(v - r + 0.5), y1 = (int) Math.ceil(v + r - 0.5);
        for (int y = y0; y <= y1; y++) {
            double wy = 1 - Math.abs(y + 0.5 - v) / r;
            if (wy <= 0) continue;
            int row = Math.max(0, Math.min(side - 1, y)) * side;
            for (int x = x0; x <= x1; x++) {
                double w = (1 - Math.abs(x + 0.5 - u) / r) * wy;
                if (w <= 0) continue;
                int c = argb[row + Math.max(0, Math.min(side - 1, x))];
                sr += (c >> 16 & 0xFF) * w;
                sg += (c >> 8 & 0xFF) * w;
                sb += (c & 0xFF) * w;
                sum += w;
            }
        }
        out[0] = sr / sum;
        out[1] = sg / sum;
        out[2] = sb / sum;
    }

    private static int pack(double a, double r, double g, double b) {
        return clamp(a * 255) << 24 | clamp(r) << 16 | clamp(g) << 8 | clamp(b);
    }

    private static int clamp(double v) {
        return (int) Math.max(0, Math.min(255, Math.round(v)));
    }

    /** Signed distance to a rectangle with round corners (negative inside). */
    private static double box(double x, double y, double w, double h, double r) {
        double qx = Math.abs(x - w / 2) - w / 2 + r, qy = Math.abs(y - h / 2) - h / 2 + r;
        return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
    }

    private static double cover(double distance) {
        return Math.max(0, Math.min(1, 0.5 - distance));
    }

    private static double smooth(double t) {
        t = Math.max(0, Math.min(1, t));
        return t * t * (3 - 2 * t);
    }

    // ───────────── painted once per song ─────────────

    /** The cover px × px with round corners, a light on its upper edge and a faint gloss; (px·over)² pixels. */
    public int[] square(int px, float radius, int over) {
        int n = px * over;
        int[] out = new int[n * n];
        double[] c = new double[3];
        double scale = (double) side / px, r = Math.max(1, scale);
        for (int y = 0; y < n; y++) {
            for (int x = 0; x < n; x++) {
                double px0 = (x + 0.5) / over, py0 = (y + 0.5) / over;
                double d = box(px0, py0, px, px, radius), a = cover(d);
                if (a <= 0) continue;
                soft(px0 * scale, py0 * scale, r, c);
                double gloss = 0.10 * smooth(1 - (px0 + py0 * 1.35) / (px * 1.1)); // from the upper left
                double edge = cover(-d - 1.1) * (py0 < px / 2.0 ? 0.34 : 0.12); // the rim
                double shade = 1 - 0.16 * smooth((py0 / px - 0.55) / 0.45);
                double add = 255 * (gloss + edge);
                out[y * n + x] = pack(a, c[0] * shade + add * (1 - c[0] / 255), c[1] * shade + add * (1 - c[1] / 255), c[2] * shade + add * (1 - c[2] / 255));
            }
        }
        return out;
    }

    /** The cover as a disc of px across; `hole` > 0 (px) cuts the middle out like on a record's label. */
    public int[] disc(int px, float hole, int over) {
        int n = px * over;
        int[] out = new int[n * n];
        double[] c = new double[3];
        double scale = (double) side / px, r = Math.max(1, scale), m = px / 2.0;
        for (int y = 0; y < n; y++) {
            for (int x = 0; x < n; x++) {
                double px0 = (x + 0.5) / over, py0 = (y + 0.5) / over, far = Math.hypot(px0 - m, py0 - m);
                double a = cover(far - m);
                if (hole > 0) a *= cover(hole / 2 - far);
                if (a <= 0) continue;
                soft(px0 * scale, py0 * scale, r, c);
                double rim = hole > 0 ? 0.28 * cover(Math.abs(far - m + 1) - 0.8) + 0.3 * cover(Math.abs(far - hole / 2 - 1) - 0.7) : 0.2 * cover(Math.abs(far - m + 0.8) - 0.6);
                out[y * n + x] = pack(a, c[0] * (1 - rim), c[1] * (1 - rim), c[2] * (1 - rim));
            }
        }
        return out;
    }

    /**
     * The ground of the card, w × h with round corners: the cover far out of focus, richer and darker, its light coming
     * from the left where the cover stands, a hairline of light on the upper edge – and a grain nobody sees, so the soft
     * colours do not fall into steps.
     */
    public int[] ground(int w, int h, float radius) {
        final int cells = 7;
        double[][] grid = new double[cells * cells][3];
        for (int y = 0; y < cells; y++) for (int x = 0; x < cells; x++) soft((x + 0.5) * side / cells, (y + 0.5) * side / cells, side / (double) cells, grid[y * cells + x]);
        int[] out = new int[w * h];
        Random grain = new Random(7);
        double dr = deep >> 16 & 0xFF, dg = deep >> 8 & 0xFF, db = deep & 0xFF;
        double[] c = new double[3];
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                double d = box(x + 0.5, y + 0.5, w, h, radius), a = cover(d);
                if (a <= 0) continue;
                double fx = (x + 0.5) / w, fy = (y + 0.5) / h;
                spline(grid, cells, fx * (cells - 1), (0.18 + fy * 0.64) * (cells - 1), c);
                double grey = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
                double dark = 0.50 - 0.20 * smooth(fx * 1.15) - 0.07 * smooth(fy);
                double noise = grain.nextDouble() * 2.4 - 1.2;
                double light = 255 * (0.17 * cover(Math.abs(d + 0.9) - 0.4) * (1 - fy) * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, fx * 1.2))) + 0.045 * cover(-d - 1.1) * smooth(1 - fy * 5));
                double r = (grey + (c[0] - grey) * 1.45) * dark, g = (grey + (c[1] - grey) * 1.45) * dark, b = (grey + (c[2] - grey) * 1.45) * dark;
                out[y * w + x] = pack(a, r * 0.86 + dr * 0.5 + light + noise, g * 0.86 + dg * 0.5 + light + noise, b * 0.86 + db * 0.5 + light + noise);
            }
        }
        return out;
    }

    /** A B-spline over the coarse grid: softer than anything the eye can hold on to. */
    private static void spline(double[][] grid, int cells, double u, double v, double[] out) {
        int iu = (int) Math.floor(u), iv = (int) Math.floor(v);
        double fu = u - iu, fv = v - iv;
        out[0] = out[1] = out[2] = 0;
        for (int j = -1; j <= 2; j++) {
            double wy = basis(j, fv);
            int y = Math.max(0, Math.min(cells - 1, iv + j));
            for (int i = -1; i <= 2; i++) {
                double w = basis(i, fu) * wy;
                double[] c = grid[y * cells + Math.max(0, Math.min(cells - 1, iu + i))];
                out[0] += c[0] * w;
                out[1] += c[1] * w;
                out[2] += c[2] * w;
            }
        }
    }

    private static double basis(int i, double t) {
        return switch (i) {
            case -1 -> (1 - t) * (1 - t) * (1 - t) / 6;
            case 0 -> (3 * t * t * t - 6 * t * t + 4) / 6;
            case 1 -> (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6;
            default -> t * t * t / 6;
        };
    }

    // ───────────── the record player (the same for every song) ─────────────

    /** A black record px across: grooves, the gaps between its songs and two wedges of light that stand still while it turns. */
    public static int[] record(int px) {
        int[] out = new int[px * px];
        double m = px / 2.0;
        for (int y = 0; y < px; y++) {
            for (int x = 0; x < px; x++) {
                double dx = x + 0.5 - m, dy = y + 0.5 - m, far = Math.hypot(dx, dy), t = far / m;
                double a = cover(far - m);
                if (a <= 0) continue;
                double angle = Math.atan2(dy, dx);
                double groove = Math.sin(far * 2.1) * 0.5 + Math.sin(far * 0.83 + 1.3) * 0.5;
                boolean gap = near(t, 0.60, 0.012) || near(t, 0.77, 0.010) || near(t, 0.90, 0.009);
                double wedge = Math.pow(Math.max(0, Math.cos(2 * (angle + 0.95))), 9) * 0.85 + Math.pow(Math.max(0, Math.cos(2 * (angle + 0.95) + 0.55)), 26) * 0.5;
                double shine = wedge * (0.55 + 0.45 * groove) * smooth((t - 0.34) / 0.12) * smooth((1 - t) / 0.05);
                double base = 13 + (gap ? 9 : 3.2 * groove);
                if (t > 0.955) base = 20 + 26 * Math.max(0, Math.cos(angle + 2.2)); // the raised rim
                double light = 92 * shine;
                out[y * px + x] = pack(a, base + light, base + light * 0.98, base + 2 + light * 1.05);
            }
        }
        return out;
    }

    private static boolean near(double v, double at, double by) {
        return Math.abs(v - at) < by;
    }

    /** Where the arm turns, as shares of {@link #arm}'s picture. */
    public static final float ARM_X = 0.5f, ARM_Y = 0.13f;

    /** The arm of the record player, hanging straight down from its pivot, four times as high as wide; (w·over) × (h·over) pixels. */
    public static int[] arm(int w, int h, int over) {
        int nw = w * over, nh = h * over;
        int[] out = new int[nw * nh];
        double u = w / 20.0; // drawn on a sheet of 20 × 80
        for (int y = 0; y < nh; y++) {
            for (int x = 0; x < nw; x++) {
                double px = (x + 0.5) / over / u, py = (y + 0.5) / over / u, k = u;
                double[] s = {0, 0, 0, 0};
                layer(s, Math.hypot(px - 10, py - 10.4) - 7.6, k, 46, 48, 54); // the foot
                layer(s, Math.hypot(px - 10, py - 10.4) - 6.2, k, 24, 25, 29);
                layer(s, box(px - 7.2, py - 0.8, 5.6, 5.6, 1.4), k, 150, 154, 164); // the counterweight
                double bend = py > 52 ? (py - 52) * 0.17 : 0, mid = 10 - bend;
                double tube = py < 6 ? 9 : py > 66 ? 9 : Math.abs(px - mid) - 1.35;
                double round = 1 - Math.abs(px - mid + 0.45) / 1.9;
                layer(s, tube, k, 128 + 120 * round, 132 + 118 * round, 142 + 112 * round);
                layer(s, Math.hypot(px - 10, py - 10.4) - 3.3, k, 206, 210, 220); // the pivot
                layer(s, Math.hypot(px - 9.4, py - 9.7) - 1.3, k, 255, 255, 255);
                double hx = px - (10 - 2.6), hy = py - 64; // the head with its needle
                layer(s, box(hx * 0.985 + hy * 0.17 + 2.9, hy * 0.985 - hx * 0.17 + 0.4, 5.8, 11.5, 1.5), k, 226, 229, 236);
                layer(s, box(hx * 0.985 + hy * 0.17 + 1.7, hy * 0.985 - hx * 0.17 - 1.6, 3.4, 5.2, 0.8), k, 255, 128, 36);
                if (s[3] > 0) out[y * nw + x] = pack(s[3], s[0], s[1], s[2]);
            }
        }
        return out;
    }

    /** Lays a shape (signed distance in sheet units, `k` px per unit) over what is there. */
    private static void layer(double[] s, double distance, double k, double r, double g, double b) {
        double a = cover(distance * k);
        if (a <= 0) return;
        double all = a + s[3] * (1 - a);
        s[0] = (r * a + s[0] * s[3] * (1 - a)) / all;
        s[1] = (g * a + s[1] * s[3] * (1 - a)) / all;
        s[2] = (b * a + s[2] * s[3] * (1 - a)) / all;
        s[3] = all;
    }

    // ───────────── drawn covers ─────────────

    /** A song whose player gives no cover: a note in light on two colours of its own (always the same for one song). */
    public static CoverArt plain(String name) {
        final int n = 128;
        int[] out = new int[n * n];
        float hue = 0.5f + (name.hashCode() * 0x9E3779B9 >>> 16) / 65536f * 0.56f; // from cyan over violet to orange – no mud
        int a = Draw.hsv(hue, 0.72f, 0.62f), b = Draw.hsv(hue + 0.13f, 0.78f, 0.24f), l = Draw.hsv(hue + 0.05f, 0.32f, 1f);
        for (int y = 0; y < n; y++) {
            for (int x = 0; x < n; x++) {
                double fx = (x + 0.5) / n, fy = (y + 0.5) / n;
                int c = Draw.mix(a, b, (float) smooth((fx * 0.45 + fy) / 1.35));
                double glow = Math.exp(-(Math.pow(fx - 0.5, 2) + Math.pow(fy - 0.5, 2)) * 9) * 0.45;
                c = Draw.mix(c, l, (float) glow);
                double d = note(fx * 100, fy * 100);
                c = Draw.mix(c, 0xFFFFFFFF, (float) (cover(d * n / 100) + Math.exp(-Math.max(0, d) / 5) * 0.28));
                out[y * n + x] = c | 0xFF000000;
            }
        }
        return new CoverArt("plain:" + name.hashCode(), out, n);
    }

    /** Distance to a pair of quavers on a 100 × 100 sheet. */
    private static double note(double x, double y) {
        double d = Math.min(egg(x - 34, y - 68), egg(x - 63, y - 62));
        d = Math.min(d, box(x - 40.4, y - 33, 4.4, 35, 1));
        d = Math.min(d, box(x - 69.4, y - 27, 4.4, 35, 1));
        double slope = y + (x - 40.4) * 0.2;
        return Math.min(d, box(x - 40.4, slope - 32.4, 33.4, 9, 1) * 0.97);
    }

    private static double egg(double x, double y) {
        double c = Math.cos(-0.35), s = Math.sin(-0.35), ex = (x * c - y * s) / 10.6, ey = (x * s + y * c) / 7.8;
        return (Math.hypot(ex, ey) - 1) * 8.4;
    }

    /** The cover of the made-up song „Neonowa noc”: a neon sun going down behind a town, a hammer of light above it. */
    public static CoverArt neonNight() {
        final int n = 256;
        int[] out = new int[n * n];
        Random random = new Random(12);
        double[][] stars = new double[46][3];
        for (double[] s : stars) {
            s[0] = random.nextDouble() * 256;
            s[1] = random.nextDouble() * 112;
            s[2] = 0.5 + random.nextDouble() * 0.9;
        }
        int[] towers = new int[33];
        for (int i = 0; i < towers.length; i++) {
            double middle = 1 - Math.abs(i - 16) / 17.0;
            towers[i] = 10 + random.nextInt(18) + (int) ((1 - middle) * 26);
        }
        for (int y = 0; y < n; y++) {
            for (int x = 0; x < n; x++) out[y * n + x] = night(x + 0.5, y + 0.5, stars, towers);
        }
        return new CoverArt("neon", out, n);
    }

    private static int night(double x, double y, double[][] stars, int[] towers) {
        double horizon = 176;
        double f = Math.min(1, y / horizon);
        int c = f < 0.55 ? Draw.mix(0xFF0E0730, 0xFF4A1080, (float) smooth(f / 0.55)) : Draw.mix(0xFF4A1080, 0xFFE0357C, (float) smooth((f - 0.55) / 0.45));
        if (y < horizon) {
            for (double[] s : stars) {
                double d = Math.hypot(x - s[0], y - s[1]);
                if (d < 4) c = Draw.mix(c, 0xFFFFF2FF, (float) (Math.exp(-d * d / (s[2] * 0.9)) * 0.85));
            }
            // the sun with its cuts
            double sun = Math.hypot(x - 128, y - 134) - 58;
            c = Draw.mix(c, 0xFFFF5FA8, (float) (Math.exp(-Math.max(0, sun) / 26) * 0.5));
            double cut = y > 128 ? Math.abs((y - 128) % 12 - 6) - (1 + (y - 128) * 0.06) : 9;
            c = Draw.mix(c, Draw.mix(0xFFFFE36B, 0xFFFF3D86, (float) smooth((y - 84) / 88)), (float) (cover(sun) * cover(-cut)));
            // the town
            int i = (int) (x / 7.76);
            double top = horizon - towers[Math.min(towers.length - 1, i)];
            if (y > top) {
                c = Draw.mix(0xFF1A0838, 0xFF2C0A4E, (float) ((y - top) / 40));
                int wx = (int) (x % 7.76), wy = (int) ((y - top) % 6);
                if ((wx == 2 || wx == 5) && wy >= 2 && wy <= 3 && (i * 31 + (int) ((y - top) / 6) * 17 + wx) % 5 < 2) c = 0xFFFFC46B;
            }
        } else {
            // the ground: a grid of light running to the horizon
            double depth = (y - horizon) / (256 - horizon), z = 1 / (depth + 0.045);
            double gx = (x - 128) * z / 21, line = Math.abs(gx - Math.rint(gx)) / z * 21, row = z * 0.95, across = Math.abs(row - Math.rint(row)) / z * 21 * (depth + 0.05) * 14;
            c = Draw.mix(0xFF2A0A55, 0xFF0B0426, (float) smooth(depth));
            double lit = Math.max(cover(line - 0.55), cover(across - 0.7) * 0.9) + 0.35 * Math.exp(-Math.min(line, across) / 3.2);
            c = Draw.mix(c, Draw.mix(0xFFFF4FA0, 0xFF35E6FF, (float) smooth(depth * 1.3)), (float) Math.min(0.95, lit * (0.35 + 0.65 * smooth(depth * 3))));
            c = Draw.mix(c, 0xFFFF7AB8, (float) (Math.exp(-(y - horizon) / 5) * 0.75));
        }
        // the hammer: a tube of light
        double hx = (x - 128) * 0.866 + (y - 74) * 0.5, hy = -(x - 128) * 0.5 + (y - 74) * 0.866;
        double tube = Math.abs(Math.min(box(hx + 34, hy + 34, 68, 27, 5), box(hx + 6, hy + 14, 12, 69, 4)));
        c = Draw.mix(c, 0xFF37D9FF, (float) (Math.exp(-tube / 6.5) * 0.62));
        c = Draw.mix(c, 0xFFF2FFFF, (float) cover(tube - 1.5));
        return 0xFF000000 | c;
    }
}
