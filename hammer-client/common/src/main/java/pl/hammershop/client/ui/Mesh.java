package pl.hammershop.client.ui;

/**
 * Builds the quads of rounded shapes for {@link pl.hammershop.client.api.Gfx#mesh}: a fill, a ring along the edge, soft
 * edges one real pixel wide. Every outline of one shape has the same number of points in the same order, so two outlines
 * (the edge, and the same edge moved inwards) make a strip between them.
 *
 * One instance is used over and over by the painter – nothing is allocated per shape.
 */
final class Mesh {
    /** Room for the largest shape: 4 corners of 12 steps in up to a dozen strips. */
    private static final int MAX = 4096;
    final float[] xy = new float[MAX * 2];
    final float[] uv = new float[MAX * 2];
    final int[] argb = new int[MAX];
    int corners;

    /** Points of an outline: x, y, and the direction outwards. */
    static final int POINTS = 128;

    static final class Outline {
        final float[] x = new float[POINTS];
        final float[] y = new float[POINTS];
        final float[] nx = new float[POINTS];
        final float[] ny = new float[POINTS];
        int n;
    }

    void clear() {
        corners = 0;
    }

    boolean room(int more) {
        return corners + more <= MAX;
    }

    private static final int STEPS_MAX = 14;
    private static final float[][] COS = new float[STEPS_MAX + 1][];
    private static final float[][] SIN = new float[STEPS_MAX + 1][];

    static {
        for (int s = 1; s <= STEPS_MAX; s++) {
            COS[s] = new float[4 * (s + 1)];
            SIN[s] = new float[4 * (s + 1)];
            for (int c = 0; c < 4; c++) {
                for (int i = 0; i <= s; i++) {
                    // from the top of the top-left corner down the left side, round the bottom, up the right side
                    double a = Math.toRadians(270 - 90.0 * c - 90.0 * i / s);
                    COS[s][c * (s + 1) + i] = (float) Math.cos(a);
                    SIN[s][c * (s + 1) + i] = (float) Math.sin(a);
                }
            }
        }
    }

    /** How many steps a corner of this radius (real pixels) needs to look round: nowhere more than 0.15 px beside the circle. */
    static int steps(float realRadius) {
        if (realRadius < 0.75f) return 1;
        return Math.max(2, Math.min(STEPS_MAX, (int) Math.ceil((float) Math.sqrt(realRadius) * 1.4f)));
    }

    /**
     * The outline of a rounded rectangle, moved outwards by `by` (inwards when negative). The number of points depends on
     * `steps` only, so outlines of the same rectangle fit each other.
     */
    static void outline(Outline o, float x, float y, float w, float h, float r, float by, int steps) {
        r = Math.max(0, Math.min(r, Math.min(w, h) / 2f));
        x -= by;
        y -= by;
        w = Math.max(0, w + 2 * by);
        h = Math.max(0, h + 2 * by);
        r = Math.max(0, Math.min(r + by, Math.min(w, h) / 2f));
        float[] cos = COS[steps], sin = SIN[steps];
        int per = steps + 1;
        for (int c = 0; c < 4; c++) {
            float cx = c == 0 || c == 1 ? x + r : x + w - r;
            float cy = c == 0 || c == 3 ? y + r : y + h - r;
            for (int i = 0; i < per; i++) {
                int k = c * per + i;
                o.nx[k] = cos[k];
                o.ny[k] = sin[k];
                o.x[k] = cx + cos[k] * r;
                o.y[k] = cy + sin[k] * r;
            }
        }
        o.n = 4 * per;
    }

    void corner(float x, float y, int c) {
        xy[corners * 2] = x;
        xy[corners * 2 + 1] = y;
        argb[corners] = c;
        corners++;
    }

    void corner(float x, float y, float u, float v, int c) {
        uv[corners * 2] = u;
        uv[corners * 2 + 1] = v;
        corner(x, y, c);
    }

    /** What colour a point of a shape has. */
    interface Paint {
        int at(float x, float y);
    }

    /** The colour across the edge: `side` is how much the edge looks up (ny −1 … 1) and to the left (nx). */
    interface EdgePaint {
        int at(float nx, float ny);
    }

    /** The inside of an outline, as a fan from its middle. */
    void fan(Outline o, float cx, float cy, Paint p) {
        int middle = p.at(cx, cy);
        for (int i = 0; i < o.n; i += 2) {
            int a = i, b = (i + 1) % o.n, c = (i + 2) % o.n;
            corner(cx, cy, middle);
            corner(o.x[a], o.y[a], p.at(o.x[a], o.y[a]));
            corner(o.x[b], o.y[b], p.at(o.x[b], o.y[b]));
            corner(o.x[c], o.y[c], p.at(o.x[c], o.y[c]));
        }
    }

    /** The inside of an outline in one colour. */
    void fan(Outline o, float cx, float cy, int argb) {
        for (int i = 0; i < o.n; i += 2) {
            int b = (i + 1) % o.n, c = (i + 2) % o.n;
            corner(cx, cy, argb);
            corner(o.x[i], o.y[i], argb);
            corner(o.x[b], o.y[b], argb);
            corner(o.x[c], o.y[c], argb);
        }
    }

    /** The strip between two outlines, each with its own colours per point. */
    void strip(Outline out, Outline in, int[] outer, int[] inner) {
        for (int i = 0; i < out.n; i++) {
            int j = i + 1 == out.n ? 0 : i + 1;
            corner(out.x[i], out.y[i], outer[i]);
            corner(out.x[j], out.y[j], outer[j]);
            corner(in.x[j], in.y[j], inner[j]);
            corner(in.x[i], in.y[i], inner[i]);
        }
    }

    void strip(Outline out, Outline in, int outer, int inner) {
        for (int i = 0; i < out.n; i++) {
            int j = i + 1 == out.n ? 0 : i + 1;
            corner(out.x[i], out.y[i], outer);
            corner(out.x[j], out.y[j], outer);
            corner(in.x[j], in.y[j], inner);
            corner(in.x[i], in.y[i], inner);
        }
    }
}
