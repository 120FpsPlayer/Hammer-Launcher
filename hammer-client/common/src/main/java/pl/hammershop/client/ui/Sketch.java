package pl.hammershop.client.ui;

import pl.hammershop.client.api.Gfx;

import java.util.Arrays;
import java.util.Objects;

/**
 * Writes down what is drawn instead of drawing it: quads in the space of the screen, items and the game's own words with the
 * place they stand at. One module of the HUD is one sketch – compared with the one before it, kept while nothing changes, and
 * put together with the others into a few large draws ({@link SketchBook}).
 */
public final class Sketch implements Gfx {
    /** What lies under what in the whole HUD (see {@link #plate}). */
    public static final int SHADOW = 0, GLASS = 1, FILM = 2, CONTENT = 3;
    static final int MESH = 0, ITEM = 1, WORDS = 2;

    /** One thing drawn. */
    static final class Op {
        int kind, layer, epoch;
        String texture;
        boolean tinted;
        int tint;
        int[] clip;
        int from, corners;
        float left, top, right, bottom;
        /** The item, or the words. */
        Object what;
        float a, b, c, d, e, f;
        int x, y, argb;
        boolean shadow;

        boolean meets(Op o) {
            return left < o.right && o.left < right && top < o.bottom && o.top < bottom;
        }

        boolean joins(Op o) {
            return kind == MESH && o.kind == MESH && tinted == o.tinted && tint == o.tint && Objects.equals(texture, o.texture) && Arrays.equals(clip, o.clip);
        }

        private boolean same(Op o) {
            return kind == o.kind && layer == o.layer && epoch == o.epoch && from == o.from && corners == o.corners && tinted == o.tinted && tint == o.tint
                    && x == o.x && y == o.y && argb == o.argb && shadow == o.shadow && a == o.a && b == o.b && c == o.c && d == o.d && e == o.e && f == o.f
                    && Objects.equals(texture, o.texture) && (kind == ITEM ? what == o.what : Objects.equals(what, o.what)) && Arrays.equals(clip, o.clip);
        }
    }

    float[] xy = new float[512];
    float[] uv = new float[512];
    int[] argb = new int[256];
    int corners;
    Op[] ops = new Op[16];
    int count;
    /** How many times a plate had to be laid on something that was there already (see {@link #plate}). */
    int epochs;

    private Gfx real;
    private int width, height;
    private double scale;
    private boolean apart;
    private String glass;
    private boolean flipped;

    private float a, b, c, d, e, f;
    private float[] stack = new float[6 * 16];
    private int depth;
    private int layer, epoch;
    private final java.util.ArrayDeque<int[]> clips = new java.util.ArrayDeque<>();

    /** Empty, for what is drawn on this surface now. */
    public Sketch begin(Gfx real) {
        this.real = real;
        width = real.width();
        height = real.height();
        scale = real.guiScale();
        apart = real.tintsApart();
        glass = real.glass();
        flipped = real.glassFlipped();
        for (int i = 0; i < count; i++) ops[i].what = null;
        corners = count = depth = epoch = epochs = 0;
        layer = CONTENT;
        a = d = 1;
        b = c = e = f = 0;
        clips.clear();
        return this;
    }

    /** As if nothing had been drawn. */
    public void clear() {
        corners = count = depth = epochs = 0;
        clips.clear();
    }

    /** Nothing was drawn. */
    public boolean empty() {
        return count == 0;
    }

    /** The very same picture as that one? */
    public boolean same(Sketch o) {
        if (count != o.count || corners != o.corners) return false;
        for (int i = 0; i < count; i++) if (!ops[i].same(o.ops[i])) return false;
        return Arrays.equals(argb, 0, corners, o.argb, 0, corners) && Arrays.equals(xy, 0, corners * 2, o.xy, 0, corners * 2) && Arrays.equals(uv, 0, corners * 2, o.uv, 0, corners * 2);
    }

    // ───────────── what is drawn ─────────────

    private void room(int more) {
        int need = corners + more;
        if (need <= argb.length) return;
        int size = Math.max(need, argb.length * 2);
        xy = Arrays.copyOf(xy, size * 2);
        uv = Arrays.copyOf(uv, size * 2);
        argb = Arrays.copyOf(argb, size);
    }

    private Op next() {
        if (count == ops.length) ops = Arrays.copyOf(ops, count * 2);
        Op o = ops[count];
        if (o == null) o = ops[count] = new Op();
        count++;
        o.layer = layer;
        o.epoch = epoch;
        o.clip = clips.peek();
        o.texture = null;
        o.tinted = false;
        o.tint = 0;
        o.what = null;
        o.from = corners;
        o.corners = 0;
        o.x = o.y = o.argb = 0;
        o.shadow = false;
        o.a = o.b = o.c = o.d = o.e = o.f = 0;
        epochs = Math.max(epochs, epoch + 1);
        return o;
    }

    /** The corners written from `from` on are one more piece; outside the clip it is dropped. */
    private void piece(String texture, boolean tinted, int tint, int added) {
        float x0 = Float.MAX_VALUE, y0 = Float.MAX_VALUE, x1 = -Float.MAX_VALUE, y1 = -Float.MAX_VALUE;
        for (int i = corners * 2, to = (corners + added) * 2; i < to; i += 2) {
            float x = xy[i], y = xy[i + 1];
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
        }
        int[] clip = clips.peek();
        if (clip != null && (x1 <= clip[0] || x0 >= clip[2] || y1 <= clip[1] || y0 >= clip[3])) return;
        Op last = count == 0 ? null : ops[count - 1];
        if (last == null || last.kind != MESH || last.layer != layer || last.epoch != epoch || last.tinted != tinted || last.tint != tint || last.clip != clip || !Objects.equals(last.texture, texture)) {
            last = next();
            last.kind = MESH;
            last.texture = texture;
            last.tinted = tinted;
            last.tint = tint;
            last.left = x0;
            last.top = y0;
            last.right = x1;
            last.bottom = y1;
        } else {
            last.left = Math.min(last.left, x0);
            last.top = Math.min(last.top, y0);
            last.right = Math.max(last.right, x1);
            last.bottom = Math.max(last.bottom, y1);
        }
        last.corners += added;
        corners += added;
    }

    private void corner(int i, float x, float y, float u, float v, int color) {
        xy[i * 2] = a * x + c * y + e;
        xy[i * 2 + 1] = b * x + d * y + f;
        uv[i * 2] = u;
        uv[i * 2 + 1] = v;
        argb[i] = color;
    }

    @Override
    public void fill(int x1, int y1, int x2, int y2, int argb) {
        gradient(x1, y1, x2, y2, argb, argb);
    }

    @Override
    public void gradient(int x1, int y1, int x2, int y2, int top, int bottom) {
        float l = Math.min(x1, x2), r = Math.max(x1, x2), t = Math.min(y1, y2), m = Math.max(y1, y2);
        room(4);
        corner(corners, l, t, 0, 0, top);
        corner(corners + 1, l, m, 0, 0, bottom);
        corner(corners + 2, r, m, 0, 0, bottom);
        corner(corners + 3, r, t, 0, 0, top);
        piece(null, false, 0, 4);
    }

    @Override
    public void image(String texture, int x, int y, int w, int h, float u, float v, int uw, int vh, int texW, int texH, int color) {
        float u0 = u / texW, u1 = (u + uw) / texW, v0 = v / texH, v1 = (v + vh) / texH;
        room(4);
        corner(corners, x, y, u0, v0, color);
        corner(corners + 1, x, y + h, u0, v1, color);
        corner(corners + 2, x + w, y + h, u1, v1, color);
        corner(corners + 3, x + w, y, u1, v0, color);
        piece(texture, apart, apart ? color : 0, 4);
    }

    @Override
    public void mesh(String texture, float[] from, float[] uvs, int[] colors, int n) {
        if (n <= 0) return;
        room(n);
        int at = corners * 2;
        for (int i = 0; i < n * 2; i += 2) {
            float x = from[i], y = from[i + 1];
            xy[at + i] = a * x + c * y + e;
            xy[at + i + 1] = b * x + d * y + f;
        }
        if (texture != null) System.arraycopy(uvs, 0, uv, at, n * 2);
        else Arrays.fill(uv, at, at + n * 2, 0f);
        System.arraycopy(colors, 0, argb, corners, n);
        piece(texture, false, 0, n);
    }

    private void placed(Op o, float x0, float y0, float x1, float y1) {
        o.a = a;
        o.b = b;
        o.c = c;
        o.d = d;
        o.e = e;
        o.f = f;
        float ax = a * x0 + c * y0 + e, ay = b * x0 + d * y0 + f, bx = a * x1 + c * y1 + e, by = b * x1 + d * y1 + f;
        float cx = a * x1 + c * y0 + e, cy = b * x1 + d * y0 + f, dx = a * x0 + c * y1 + e, dy = b * x0 + d * y1 + f;
        o.left = Math.min(Math.min(ax, bx), Math.min(cx, dx));
        o.right = Math.max(Math.max(ax, bx), Math.max(cx, dx));
        o.top = Math.min(Math.min(ay, by), Math.min(cy, dy));
        o.bottom = Math.max(Math.max(ay, by), Math.max(cy, dy));
    }

    @Override
    public int mcTextWidth(String text) {
        return real.mcTextWidth(text);
    }

    @Override
    public void mcText(String text, int x, int y, int color, boolean shadow) {
        Op o = next();
        o.kind = WORDS;
        o.what = text;
        o.x = x;
        o.y = y;
        o.argb = color;
        o.shadow = shadow;
        placed(o, x - 1, y - 1, x + real.mcTextWidth(text) + 2, y + 10);
    }

    @Override
    public void item(Object stack, int x, int y) {
        Op o = next();
        o.kind = ITEM;
        o.what = stack;
        o.x = x;
        o.y = y;
        placed(o, x - 1, y - 1, x + 17, y + 17);
    }

    // ───────────── plates of glass ─────────────

    /**
     * All shadows lie under all plates, all plates under all words: then the whole HUD is a handful of draws. That holds as long as
     * no plate is laid on something drawn before it – one that is begins a new epoch, drawn after everything of the last one.
     */
    @Override
    public void plate(float x0, float y0, float x1, float y1) {
        float l = Math.min(a * x0 + c * y0, a * x1 + c * y1) + e, r = Math.max(a * x0 + c * y0, a * x1 + c * y1) + e;
        float t = Math.min(b * x0 + d * y0, b * x1 + d * y1) + f, m = Math.max(b * x0 + d * y0, b * x1 + d * y1) + f;
        for (int i = count - 1; i >= 0 && ops[i].epoch == epoch; i--) {
            Op o = ops[i];
            if (o.layer != CONTENT && o.layer != FILM || l >= o.right || o.left >= r || t >= o.bottom || o.top >= m) continue;
            if (o.layer == FILM && o.corners > 0 && !filmUnder(o, l, t, r, m)) continue; // (films side by side are one piece: looked at closely)
            epoch++;
            break;
        }
        layer = SHADOW;
    }

    /** Does a corner of this film lie in the rectangle? */
    private boolean filmUnder(Op o, float l, float t, float r, float m) {
        for (int i = o.from * 2, to = (o.from + o.corners) * 2; i < to; i += 2) {
            if (xy[i] > l + 0.01f && xy[i] < r - 0.01f && xy[i + 1] > t + 0.01f && xy[i + 1] < m - 0.01f) return true;
        }
        return false;
    }

    @Override
    public void layer(int layer) {
        this.layer = layer;
    }

    @Override
    public String glass() {
        return glass;
    }

    @Override
    public boolean glassFlipped() {
        return flipped;
    }

    // ───────────── the space ─────────────

    @Override
    public int width() {
        return width;
    }

    @Override
    public int height() {
        return height;
    }

    @Override
    public double guiScale() {
        return scale;
    }

    @Override
    public void push() {
        int i = depth++ * 6;
        if (i + 6 > stack.length) stack = Arrays.copyOf(stack, stack.length * 2);
        stack[i] = a;
        stack[i + 1] = b;
        stack[i + 2] = c;
        stack[i + 3] = d;
        stack[i + 4] = e;
        stack[i + 5] = f;
    }

    @Override
    public void pop() {
        int i = --depth * 6;
        a = stack[i];
        b = stack[i + 1];
        c = stack[i + 2];
        d = stack[i + 3];
        e = stack[i + 4];
        f = stack[i + 5];
    }

    @Override
    public void translate(float x, float y) {
        e += a * x + c * y;
        f += b * x + d * y;
    }

    @Override
    public void scale(float sx, float sy) {
        a *= sx;
        b *= sx;
        c *= sy;
        d *= sy;
    }

    @Override
    public void rotate(float radians) {
        float s = (float) Math.sin(radians), k = (float) Math.cos(radians);
        float na = a * k + c * s, nb = b * k + d * s;
        c = c * k - a * s;
        d = d * k - b * s;
        a = na;
        b = nb;
    }

    @Override
    public void clip(int x1, int y1, int x2, int y2) {
        clips.push(new int[] {x1, y1, x2, y2});
    }

    @Override
    public void unclip() {
        clips.pop();
    }
}
