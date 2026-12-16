package pl.hammershop.client.preview;

import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.util.Arrays;

/**
 * A tiny software renderer for the preview pictures: textured quads with a depth buffer, seen without perspective,
 * drawn twice as big and shrunk for smooth edges. It draws the very quads and matrices the game draws (model pixels,
 * y grows downwards, -z is the front), so a picture made here shows what the model does in the game.
 */
final class Soft3D {
    /** Drawn this many times bigger and averaged down. */
    static final int SS = 2;
    final int w;
    final int h;
    private final int[] rgb;
    private final float[] depth;
    private int clipX0;
    private int clipY0;
    private int clipX1;
    private int clipY1;
    private double[] view = ident();
    private double ox;
    private double oy;
    private double zoom = 1;

    Soft3D(int w, int h) {
        this.w = w;
        this.h = h;
        rgb = new int[w * SS * h * SS];
        depth = new float[rgb.length];
        Arrays.fill(depth, Float.MAX_VALUE);
        for (int y = 0; y < h * SS; y++) {
            float t = y / (float) (h * SS);
            int c = 0xFF000000 | ((int) (0x2A + (0x15 - 0x2A) * t) << 16) | ((int) (0x24 + (0x11 - 0x24) * t) << 8) | (int) (0x20 + (0x0E - 0x20) * t);
            Arrays.fill(rgb, y * w * SS, (y + 1) * w * SS, c);
        }
    }

    /**
     * What follows is drawn into the cell (x, y, cw, ch): the point (0, 0, 0) of the model at (x + cx, y + cy), `scale`
     * picture pixels per model pixel, turned by `yaw` (0 = seen from the front, positive = its left side towards us)
     * and seen from above by `pitch` (radians).
     */
    void cell(int x, int y, int cw, int ch, double cx, double cy, double scale, double yaw, double pitch) {
        clipX0 = x * SS;
        clipY0 = y * SS;
        clipX1 = (x + cw) * SS;
        clipY1 = (y + ch) * SS;
        ox = (x + cx) * SS;
        oy = (y + cy) * SS;
        zoom = scale * SS;
        view = mul(rotX(pitch), rotY(yaw));
        for (int py = clipY0; py < clipY1; py++) Arrays.fill(depth, py * w * SS + clipX0, py * w * SS + clipX1, Float.MAX_VALUE);
    }

    /** A soft dark disc on the ground (y = `ground` model pixels) – jumps and steps read against it. */
    void shadow(double ground, double radius) {
        int n = 20;
        for (int i = 0; i < n; i++) {
            double a0 = i * 2 * Math.PI / n;
            double a1 = (i + 1) * 2 * Math.PI / n;
            double[][] p = {{0, ground, 0}, {Math.cos(a0) * radius, ground, Math.sin(a0) * radius}, {Math.cos(a1) * radius, ground, Math.sin(a1) * radius}};
            double[][] s = new double[3][];
            for (int k = 0; k < 3; k++) s[k] = project(apply(view, p[k]));
            // far behind everything: the ground never hides the figure
            for (double[] q : s) q[2] = 1e6;
            tri(s[0], s[1], s[2], null, null, 0xFF1C1714, 1, false);
        }
    }

    /**
     * Quads as the game has them (per vertex x, y, z, u, v, normal – eight floats, four vertices a quad) under the
     * matrix `m` (model pixels); `unit` scales their coordinates first (16 for quads in blocks). glow: full brightness
     * and see-through where the texture is (drawn over what is there, the depth is left alone).
     */
    void quads(float[] q, double[] m, double unit, BufferedImage tex, boolean glow, double alpha) {
        double[] mv = mul(view, m);
        int count = q.length / 32;
        double[][][] corners = new double[count][][];
        double[][][] coords = new double[count][][];
        double[] lights = new double[count];
        Integer[] order = new Integer[count];
        for (int k = 0, j = 0; k + 32 <= q.length; k += 32, j++) {
            double[][] s = new double[4][];
            double[][] uv = new double[4][];
            for (int c = 0; c < 4; c++) {
                int i = k + c * 8;
                s[c] = project(apply(mv, new double[] {q[i] * unit, q[i + 1] * unit, q[i + 2] * unit}));
                uv[c] = new double[] {q[i + 3], q[i + 4]};
            }
            double[] n = rotate(mv, q[k + 5], q[k + 6], q[k + 7]);
            double len = Math.max(1e-9, Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]));
            // lit from the upper left, a little from the front; flat things (wings) are lit from both sides
            double d = (n[0] * -0.42 + n[1] * -0.74 + n[2] * -0.52) / len;
            corners[j] = s;
            coords[j] = uv;
            lights[j] = glow ? alpha : 0.6 + 0.4 * Math.max(d, -d * 0.55);
            order[j] = j;
        }
        // see-through quads go far ones first, as the game sorts them – a ghost's face is not washed out by its back
        if (glow) java.util.Arrays.sort(order, (a, b) -> Double.compare(far(corners[b]), far(corners[a])));
        for (int j : order) {
            double[][] s = corners[j];
            double[][] uv = coords[j];
            tri(s[0], s[1], s[2], new double[][] {uv[0], uv[1], uv[2]}, tex, 0, lights[j], glow);
            tri(s[0], s[2], s[3], new double[][] {uv[0], uv[2], uv[3]}, tex, 0, lights[j], glow);
        }
    }

    private static double far(double[][] quad) {
        return quad[0][2] + quad[1][2] + quad[2][2] + quad[3][2];
    }

    private double[] project(double[] p) {
        return new double[] {ox + p[0] * zoom, oy + p[1] * zoom, p[2]};
    }

    private void tri(double[] a, double[] b, double[] c, double[][] uv, BufferedImage tex, int color, double light, boolean glow) {
        int x0 = (int) Math.max(clipX0, Math.floor(Math.min(a[0], Math.min(b[0], c[0]))));
        int x1 = (int) Math.min(clipX1 - 1, Math.ceil(Math.max(a[0], Math.max(b[0], c[0]))));
        int y0 = (int) Math.max(clipY0, Math.floor(Math.min(a[1], Math.min(b[1], c[1]))));
        int y1 = (int) Math.min(clipY1 - 1, Math.ceil(Math.max(a[1], Math.max(b[1], c[1]))));
        double area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (Math.abs(area) < 1e-9) return;
        int stride = w * SS;
        for (int y = y0; y <= y1; y++) {
            for (int x = x0; x <= x1; x++) {
                double px = x + 0.5;
                double py = y + 0.5;
                double w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
                double w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
                double w2 = 1 - w0 - w1;
                if (w0 < 0 || w1 < 0 || w2 < 0) continue;
                float z = (float) (w0 * a[2] + w1 * b[2] + w2 * c[2]);
                int i = y * stride + x;
                if (z >= depth[i]) continue;
                int argb = color;
                if (uv != null) {
                    double u = w0 * uv[0][0] + w1 * uv[1][0] + w2 * uv[2][0];
                    double v = w0 * uv[0][1] + w1 * uv[1][1] + w2 * uv[2][1];
                    int tx = (int) Math.min(tex.getWidth() - 1, Math.max(0, Math.floor(u * tex.getWidth())));
                    int ty = (int) Math.min(tex.getHeight() - 1, Math.max(0, Math.floor(v * tex.getHeight())));
                    argb = tex.getRGB(tx, ty);
                }
                int alpha = argb >>> 24;
                if (glow) {
                    if (alpha == 0) continue;
                    double k = alpha / 255.0 * Math.min(1, light);
                    int old = rgb[i];
                    int r = (int) (((argb >> 16) & 0xFF) * k + ((old >> 16) & 0xFF) * (1 - k));
                    int g = (int) (((argb >> 8) & 0xFF) * k + ((old >> 8) & 0xFF) * (1 - k));
                    int bl = (int) ((argb & 0xFF) * k + (old & 0xFF) * (1 - k));
                    rgb[i] = 0xFF000000 | (r << 16) | (g << 8) | bl;
                    continue;
                }
                if (alpha < 26) continue; // cut out, like the game's entity render type
                depth[i] = z;
                int r = (int) Math.min(255, ((argb >> 16) & 0xFF) * light);
                int g = (int) Math.min(255, ((argb >> 8) & 0xFF) * light);
                int bl = (int) Math.min(255, (argb & 0xFF) * light);
                rgb[i] = 0xFF000000 | (r << 16) | (g << 8) | bl;
            }
        }
    }

    /** The finished picture; `labels` writes on it (texts, lines). */
    BufferedImage image(java.util.function.Consumer<Graphics2D> labels) {
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
        int stride = w * SS;
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int r = 0;
                int g = 0;
                int b = 0;
                for (int dy = 0; dy < SS; dy++) {
                    for (int dx = 0; dx < SS; dx++) {
                        int c = rgb[(y * SS + dy) * stride + x * SS + dx];
                        r += (c >> 16) & 0xFF;
                        g += (c >> 8) & 0xFF;
                        b += c & 0xFF;
                    }
                }
                int n = SS * SS;
                img.setRGB(x, y, 0xFF000000 | ((r / n) << 16) | ((g / n) << 8) | (b / n));
            }
        }
        Graphics2D g = img.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setFont(new Font(Font.SANS_SERIF, Font.BOLD, 14));
        g.setColor(new Color(255, 214, 160));
        if (labels != null) labels.accept(g);
        g.dispose();
        return img;
    }

    // ───────────── 4 × 4 matrices, row by row ─────────────

    static double[] ident() {
        return new double[] {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1};
    }

    static double[] mul(double[] a, double[] b) {
        double[] r = new double[16];
        for (int i = 0; i < 4; i++) {
            for (int j = 0; j < 4; j++) {
                double s = 0;
                for (int k = 0; k < 4; k++) s += a[i * 4 + k] * b[k * 4 + j];
                r[i * 4 + j] = s;
            }
        }
        return r;
    }

    static double[] mul(double[]... ms) {
        double[] r = ms[0];
        for (int i = 1; i < ms.length; i++) r = mul(r, ms[i]);
        return r;
    }

    static double[] move(double x, double y, double z) {
        double[] m = ident();
        m[3] = x;
        m[7] = y;
        m[11] = z;
        return m;
    }

    static double[] scale(double x, double y, double z) {
        double[] m = ident();
        m[0] = x;
        m[5] = y;
        m[10] = z;
        return m;
    }

    static double[] rotX(double a) {
        double c = Math.cos(a);
        double s = Math.sin(a);
        return new double[] {1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1};
    }

    static double[] rotY(double a) {
        double c = Math.cos(a);
        double s = Math.sin(a);
        return new double[] {c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1};
    }

    static double[] rotZ(double a) {
        double c = Math.cos(a);
        double s = Math.sin(a);
        return new double[] {c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1};
    }

    /** Like the game's model parts and JOML's rotateZYX: z, then y, then x (R = Rz·Ry·Rx). */
    static double[] zyx(double rz, double ry, double rx) {
        return mul(rotZ(rz), rotY(ry), rotX(rx));
    }

    /** A matrix the game hands over column after column (JOML's order). */
    static double[] columns(float[] m) {
        double[] r = new double[16];
        for (int row = 0; row < 4; row++) for (int col = 0; col < 4; col++) r[row * 4 + col] = m[col * 4 + row];
        return r;
    }

    static double[] apply(double[] m, double[] p) {
        return new double[] {m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]};
    }

    private static double[] rotate(double[] m, double x, double y, double z) {
        return new double[] {m[0] * x + m[1] * y + m[2] * z, m[4] * x + m[5] * y + m[6] * z, m[8] * x + m[9] * y + m[10] * z};
    }
}
