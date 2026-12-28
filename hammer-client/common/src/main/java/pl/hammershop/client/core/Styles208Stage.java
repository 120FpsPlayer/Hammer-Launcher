package pl.hammershop.client.core;

/**
 * The big turning picture of „Kuźnia stylów” (and the little ones on its tiles): a small renderer of its own that draws
 * quads with the game's pictures into an array of pixels – the same on every Minecraft version, in any screen, without the
 * game's drawing. Every pixel is worked out twice as fine each way and brought together, so edges are smooth while the
 * thing's own pixels stay sharp. Nothing is allocated from one picture to the next of the same size.
 */
public final class Styles208Stage {
    private int w, h, fine;
    private int[] color = {};
    private float[] depth = {}, mask = {}, soft = {}, scratch = {};
    /** Row after row, 0xAARRGGBB – the finished picture. */
    public int[] argb = {};
    private final float[] view = new float[16];
    private float zoom;
    /** The light comes from the upper left, a little from the front. */
    private static final float LX = -0.45f, LY = 0.72f, LZ = 0.53f;

    /** Starts a picture of w × h, looked at from in front, turned by yaw and pitch (radians); size: pixels one block takes; (0, 0, 0) is the middle. */
    public void begin(int w, int h, float yaw, float pitch, float size) {
        begin(w, h, yaw, pitch, size, 2);
    }

    void begin(int w, int h, float yaw, float pitch, float size, int fine) {
        if (this.w != w || this.h != h || this.fine != fine) {
            this.w = w;
            this.h = h;
            this.fine = fine;
            color = new int[w * h * fine * fine];
            depth = new float[color.length];
            argb = new int[w * h];
        }
        java.util.Arrays.fill(color, 0);
        java.util.Arrays.fill(depth, Float.MAX_VALUE);
        identity(view);
        Cosmetics.rotate(view, pitch, 0, 0);
        Cosmetics.rotate(view, 0, yaw, 0);
        zoom = size * fine;
    }

    public int width() {
        return w;
    }

    public int height() {
        return h;
    }

    static void identity(float[] m) {
        java.util.Arrays.fill(m, 0, 16, 0);
        m[0] = m[5] = m[10] = m[15] = 1;
    }

    private final float[] px = new float[4], py = new float[4], pz = new float[4], pu = new float[4], pv = new float[4], all = new float[16];

    /**
     * Draws quads (as in {@link ItemMesh}) moved by `at` (a matrix, or null). picture: texW × texH pixels; frame: where in
     * the picture its frame begins, v 0 … 1 covering frameH rows; bright: 0 lit by the light, 1 bright by itself; tint: laid
     * over the picture (ARGB, its alpha is how strongly – a hit flash); see: how solid it is (below 1 it lets shine through).
     */
    public void quads(float[] quads, float[] at, int[] picture, int texW, int texH, int frameRow, int frameH, float bright, int tint, float see) {
        multiply(view, at, all);
        int s = Cosmetics.STRIDE, fw = w * fine, fh = h * fine;
        for (int q = 0; q + 4 * s <= quads.length; q += 4 * s) {
            float ox = quads[q + 5], oy = quads[q + 6], oz = quads[q + 7];
            float nx = all[0] * ox + all[4] * oy + all[8] * oz, ny = all[1] * ox + all[5] * oy + all[9] * oz, nz = all[2] * ox + all[6] * oy + all[10] * oz;
            float nl = (float) Math.sqrt(nx * nx + ny * ny + nz * nz);
            boolean ok = true;
            for (int i = 0; i < 4; i++) {
                float x = quads[q + i * s], y = quads[q + i * s + 1], z = quads[q + i * s + 2];
                float vx = all[0] * x + all[4] * y + all[8] * z + all[12], vy = all[1] * x + all[5] * y + all[9] * z + all[13], vz = all[2] * x + all[6] * y + all[10] * z + all[14];
                // a gentle perspective: the eye stands five blocks away
                float far = 5 - vz;
                if (far < 0.4f) {
                    ok = false;
                    break;
                }
                float k = 5 / far;
                px[i] = fw / 2f + vx * k * zoom;
                py[i] = fh / 2f - vy * k * zoom;
                pz[i] = far;
                pu[i] = quads[q + i * s + 3];
                pv[i] = quads[q + i * s + 4];
            }
            if (!ok) continue;
            // both sides are drawn: the light falls on the one that is seen
            if (nz < 0) {
                nx = -nx;
                ny = -ny;
                nz = -nz;
            }
            float light = nl <= 0 ? 1 : 0.56f + 0.50f * Math.max(0, (nx * LX + ny * LY + nz * LZ) / nl);
            light = Math.min(1.06f, light + (1.03f - light) * bright);
            triangle(0, 1, 2, picture, texW, texH, frameRow, frameH, light, tint, see, fw, fh);
            triangle(0, 2, 3, picture, texW, texH, frameRow, frameH, light, tint, see, fw, fh);
        }
    }

    private void triangle(int a, int b, int c, int[] tex, int texW, int texH, int frameRow, int frameH, float light, int tint, float see, int fw, int fh) {
        float area = (px[b] - px[a]) * (py[c] - py[a]) - (px[c] - px[a]) * (py[b] - py[a]);
        if (Math.abs(area) < 0.01f) return;
        int x0 = Math.max(0, (int) Math.floor(Math.min(px[a], Math.min(px[b], px[c])))), x1 = Math.min(fw - 1, (int) Math.ceil(Math.max(px[a], Math.max(px[b], px[c]))));
        int y0 = Math.max(0, (int) Math.floor(Math.min(py[a], Math.min(py[b], py[c])))), y1 = Math.min(fh - 1, (int) Math.ceil(Math.max(py[a], Math.max(py[b], py[c]))));
        float ia = 1 / pz[a], ib = 1 / pz[b], ic = 1 / pz[c], over = 1 / area;
        int ta = tint >>> 24, tr = tint >> 16 & 255, tg = tint >> 8 & 255, tb = tint & 255;
        for (int y = y0; y <= y1; y++) {
            for (int x = x0; x <= x1; x++) {
                float sx = x + 0.5f, sy = y + 0.5f;
                float wc = ((px[b] - px[a]) * (sy - py[a]) - (sx - px[a]) * (py[b] - py[a])) * over, wb = ((sx - px[a]) * (py[c] - py[a]) - (px[c] - px[a]) * (sy - py[a])) * over, wa = 1 - wb - wc;
                if (wa < -1e-4f || wb < -1e-4f || wc < -1e-4f) continue;
                float inv = wa * ia + wb * ib + wc * ic, far = 1 / inv;
                int at = y * fw + x;
                if (far >= depth[at]) continue;
                float u = (wa * ia * pu[a] + wb * ib * pu[b] + wc * ic * pu[c]) * far, v = (wa * ia * pv[a] + wb * ib * pv[b] + wc * ic * pv[c]) * far;
                int cx = Math.max(0, Math.min(texW - 1, (int) (u * texW))), cy = frameRow + Math.max(0, Math.min(frameH - 1, (int) (v * frameH)));
                int p = tex[(cy < texH ? cy : texH - 1) * texW + cx], alpha = p >>> 24;
                if (alpha < 26) continue;
                float r = (p >> 16 & 255) * light, g = (p >> 8 & 255) * light, bl = (p & 255) * light;
                if (ta > 0) {
                    float t = ta / 255f;
                    r += (tr - r) * t;
                    g += (tg - g) * t;
                    bl += (tb - bl) * t;
                }
                float solid = alpha < 250 ? see * alpha / 255f : see;
                if (solid < 0.995f) {
                    // see-through: laid over what is there already, and what comes later may still lie behind it
                    int under = color[at];
                    float ua = (under >>> 24) / 255f, oa = solid + ua * (1 - solid);
                    color[at] = Math.round(oa * 255) << 24 | channel(((under >> 16 & 255) * ua * (1 - solid) + r * solid) / oa) << 16 | channel(((under >> 8 & 255) * ua * (1 - solid) + g * solid) / oa) << 8
                            | channel(((under & 255) * ua * (1 - solid) + bl * solid) / oa);
                } else {
                    color[at] = 0xFF000000 | channel(r) << 16 | channel(g) << 8 | channel(bl);
                    depth[at] = far;
                }
            }
        }
    }

    private static int channel(float v) {
        return v <= 0 ? 0 : v >= 255 ? 255 : (int) (v + 0.5f);
    }

    /** out = a · b (b null: a). */
    static void multiply(float[] a, float[] b, float[] out) {
        if (b == null) {
            System.arraycopy(a, 0, out, 0, 16);
            return;
        }
        for (int c = 0; c < 4; c++) {
            for (int r = 0; r < 4; r++) out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
        }
    }

    /**
     * Brings the fine pixels together into {@link #argb}, with a soft light behind the thing: `glow` its colour, `strong`
     * 0 … 1 how bright, `wide` how many pixels it reaches.
     */
    public int[] finish(int glow, float strong, int wide) {
        int n = fine * fine;
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int a = 0, r = 0, g = 0, b = 0;
                for (int j = 0; j < fine; j++) {
                    for (int i = 0; i < fine; i++) {
                        int p = color[(y * fine + j) * w * fine + x * fine + i], pa = p >>> 24;
                        a += pa;
                        r += (p >> 16 & 255) * pa;
                        g += (p >> 8 & 255) * pa;
                        b += (p & 255) * pa;
                    }
                }
                argb[y * w + x] = a == 0 ? 0 : (a / n) << 24 | (r / a) << 16 | (g / a) << 8 | (b / a);
            }
        }
        if (strong <= 0.004f || wide < 1) return argb;
        // the light: the thing's outline at a quarter of the size, softened, back at full size behind the thing
        int qw = (w + 3) / 4, qh = (h + 3) / 4;
        if (mask.length != qw * qh) {
            mask = new float[qw * qh];
            soft = new float[qw * qh];
            scratch = new float[qw * qh];
        }
        java.util.Arrays.fill(mask, 0);
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) mask[y / 4 * qw + x / 4] += (argb[y * w + x] >>> 24) / (255f * 16);
        float[] near = blur(mask, soft, qw, qh, Math.max(1, wide / 12)), far = blur(mask, scratch, qw, qh, Math.max(2, wide / 4));
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int at = y * w + x, p = argb[at], pa = p >>> 24;
                if (pa == 255) continue;
                float gx = (x + 0.5f) / 4 - 0.5f, gy = (y + 0.5f) / 4 - 0.5f;
                float l = Math.min(1, (sample(near, gx, gy, qw, qh) * 0.55f + sample(far, gx, gy, qw, qh) * 1.15f) * strong) * (1 - pa / 255f);
                // nothing ends in a line at the picture's edge
                int rim = Math.min(Math.min(x, y), Math.min(w - 1 - x, h - 1 - y));
                if (rim < 24) l *= rim / 24f;
                float out = pa / 255f + l;
                if (out <= 0.002f) continue;
                float t = l / out;
                argb[at] = Math.round(Math.min(1, out) * 255) << 24 | channel((p >> 16 & 255) + ((glow >> 16 & 255) - (p >> 16 & 255)) * t) << 16
                        | channel((p >> 8 & 255) + ((glow >> 8 & 255) - (p >> 8 & 255)) * t) << 8 | channel((p & 255) + ((glow & 255) - (p & 255)) * t);
            }
        }
        return argb;
    }

    private static float sample(float[] m, float x, float y, int w, int h) {
        int x0 = Math.max(0, Math.min(w - 1, (int) Math.floor(x))), y0 = Math.max(0, Math.min(h - 1, (int) Math.floor(y))), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
        float fx = Math.max(0, x - x0), fy = Math.max(0, y - y0);
        float a = m[y0 * w + x0] + (m[y0 * w + x1] - m[y0 * w + x0]) * fx, b = m[y1 * w + x0] + (m[y1 * w + x1] - m[y1 * w + x0]) * fx;
        return a + (b - a) * fy;
    }

    private float[] turned = {};

    /** Softened three times over (close to a bell curve). in stays as it is. */
    private float[] blur(float[] in, float[] out, int w, int h, int r) {
        if (turned.length != in.length) turned = new float[in.length];
        System.arraycopy(in, 0, out, 0, in.length);
        for (int pass = 0; pass < 3; pass++) {
            for (int y = 0; y < h; y++) {
                float sum = 0;
                for (int x = -r; x < w; x++) {
                    if (x + r < w) sum += out[y * w + x + r];
                    if (x - r - 1 >= 0) sum -= out[y * w + x - r - 1];
                    if (x >= 0) turned[y * w + x] = sum / (2 * r + 1);
                }
            }
            for (int x = 0; x < w; x++) {
                float sum = 0;
                for (int y = -r; y < h; y++) {
                    if (y + r < h) sum += turned[(y + r) * w + x];
                    if (y - r - 1 >= 0) sum -= turned[(y - r - 1) * w + x];
                    if (y >= 0) out[y * w + x] = Math.max(0, sum / (2 * r + 1));
                }
            }
        }
        return out;
    }
}
