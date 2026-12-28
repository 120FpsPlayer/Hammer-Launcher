package pl.hammershop.client.ui;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import pl.hammershop.client.api.Gfx;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Hammer Client's painter on top of {@link Gfx}: rounded panels, soft shadows, glows, icons and the smooth font –
 * all made of tinted sprites (ui.png, icons.png, font atlases), so they look the same on every Minecraft version.
 * It also tracks its own transform (uniform scale + translation), which gives correct clipping and sharp fonts.
 */
public final class Draw {
    private static final int UI = 256; // ui.png size
    private static final int DISC_U = 160; // the disc in it, 64×64: whole it is a dot, its quarters are round corners
    private static final int DISC_V = 104;
    private static final Map<String, Integer> ICONS = new HashMap<>();
    private static int iconCell = 64;
    private static int iconCols = 8;
    private static int iconW = 512;
    private static int iconH = 512;

    static {
        try (InputStream in = Draw.class.getResourceAsStream("/assets/hammerclient/icons.json")) {
            if (in != null) {
                JsonObject o = pl.hammershop.client.core.Json.parse(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject();
                iconCell = o.get("cell").getAsInt();
                iconCols = o.get("cols").getAsInt();
                iconW = o.get("width").getAsInt();
                iconH = o.get("height").getAsInt();
                for (Map.Entry<String, JsonElement> e : o.getAsJsonObject("icons").entrySet()) ICONS.put(e.getKey(), e.getValue().getAsInt());
            }
        } catch (Exception e) {
            throw new IllegalStateException("icons.json", e);
        }
    }

    // The logo (tools/gen_logo.py): smooth renderings {size, u, v} smallest first, and pixel-art hammers {grid, u, v, w, h}.
    public static final float PIXEL_LOGO_BELOW = 36; // real pixels: smaller than this, the pixel-art hammer reads better
    private static final int[][] LOGO;
    private static final int[][] LOGO_PIXEL;
    private static final int[] LOGO_TEX = new int[4]; // logo.png width, height; logo_pixel.png width, height

    static {
        try (InputStream in = Draw.class.getResourceAsStream("/assets/hammerclient/logo.json")) {
            JsonObject o = pl.hammershop.client.core.Json.parse(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject();
            JsonObject smooth = o.getAsJsonObject("smooth");
            JsonObject pixel = o.getAsJsonObject("pixel");
            LOGO = ints(smooth.getAsJsonArray("levels"));
            LOGO_PIXEL = ints(pixel.getAsJsonArray("sprites"));
            LOGO_TEX[0] = smooth.get("width").getAsInt();
            LOGO_TEX[1] = smooth.get("height").getAsInt();
            LOGO_TEX[2] = pixel.get("width").getAsInt();
            LOGO_TEX[3] = pixel.get("height").getAsInt();
        } catch (Exception e) {
            throw new IllegalStateException("logo.json", e);
        }
    }

    private static int[][] ints(com.google.gson.JsonArray rows) {
        int[][] out = new int[rows.size()][];
        for (int i = 0; i < out.length; i++) {
            com.google.gson.JsonArray row = rows.get(i).getAsJsonArray();
            out[i] = new int[row.size()];
            for (int j = 0; j < out[i].length; j++) out[i][j] = row.get(j).getAsInt();
        }
        return out;
    }

    public final Gfx g;
    private float scale = 1f;
    private float tx;
    private float ty;
    private final Deque<float[]> stack = new ArrayDeque<>();
    private final Deque<int[]> clips = new ArrayDeque<>();

    public Draw(Gfx g) {
        this.g = g;
        Theme.refresh(); // the player may have switched between glass and the classic look
    }

    // ───────────── transform ─────────────

    /** Saved transforms that are free again – a frame that pushes hundreds of times (the scene) allocates once. */
    private final Deque<float[]> spare = new ArrayDeque<>();

    public void push() {
        float[] s = spare.isEmpty() ? new float[3] : spare.pop();
        s[0] = scale;
        s[1] = tx;
        s[2] = ty;
        stack.push(s);
        g.push();
    }

    public void pop() {
        float[] s = stack.pop();
        scale = s[0];
        tx = s[1];
        ty = s[2];
        spare.push(s);
        g.pop();
    }

    /** How deep the transform and clip stacks are right now – see {@link #rewind}. */
    public int[] mark() {
        return new int[] {stack.size(), clips.size()};
    }

    /** After a failure in the middle of drawing: drops every push and clip made since {@link #mark}. */
    public void rewind(int[] mark) {
        while (clips.size() > mark[1]) unclip();
        while (stack.size() > mark[0]) pop();
    }

    /** After a failure: hands the game back a clean state (no clip, no transform of ours left). */
    public void unwind() {
        rewind(new int[] {0, 0});
    }

    public void translate(float x, float y) {
        tx += x * scale;
        ty += y * scale;
        g.translate(x, y);
    }

    public void scale(float s) {
        scale *= s;
        g.scale(s, s);
    }

    /** Current scale relative to GUI pixels. */
    public float scale() {
        return scale;
    }

    /** Real pixels per unit of the current space. */
    public float unit() {
        return (float) (g.guiScale() * scale);
    }

    /**
     * Pushes a space of whole screen pixels – one unit is one real pixel and the origin sits on a pixel corner – near
     * the point (x, y) of the current space, and returns where that point is in it. Close it with {@link #pop}.
     */
    public float[] pushRealPixels(float x, float y) {
        float gs = (float) g.guiScale();
        float rx = (tx + x * scale) * gs;
        float ry = (ty + y * scale) * gs;
        float ox = (float) Math.floor(rx);
        float oy = (float) Math.floor(ry);
        float unit = unit();
        push();
        translate((ox / gs - tx) / scale, (oy / gs - ty) / scale);
        scale(1 / unit);
        return new float[] {rx - ox, ry - oy};
    }

    /** Clips to a rectangle of the current space (nested clips intersect). */
    public void clip(float x, float y, float w, float h) {
        int x1 = (int) Math.floor(x * scale + tx);
        int y1 = (int) Math.floor(y * scale + ty);
        int x2 = (int) Math.ceil((x + w) * scale + tx);
        int y2 = (int) Math.ceil((y + h) * scale + ty);
        int[] top = clips.peek();
        if (top != null) {
            x1 = Math.max(x1, top[0]);
            y1 = Math.max(y1, top[1]);
            x2 = Math.min(x2, top[2]);
            y2 = Math.min(y2, top[3]);
        }
        if (x2 < x1) x2 = x1;
        if (y2 < y1) y2 = y1;
        clips.push(new int[] {x1, y1, x2, y2});
        g.clip(x1, y1, x2, y2);
    }

    public void unclip() {
        clips.pop();
        g.unclip();
    }

    /** Whether a point of the current space is inside the active clip. */
    public boolean visible(float x, float y) {
        int[] top = clips.peek();
        if (top == null) return true;
        float gx = x * scale + tx;
        float gy = y * scale + ty;
        return gx >= top[0] && gx < top[2] && gy >= top[1] && gy < top[3];
    }

    // ───────────── shapes ─────────────

    public void fill(float x, float y, float w, float h, int argb) {
        if (w <= 0 || h <= 0 || (argb >>> 24) == 0) return;
        g.fill(Math.round(x), Math.round(y), Math.round(x + w), Math.round(y + h), argb);
    }

    public void gradient(float x, float y, float w, float h, int top, int bottom) {
        if (w <= 0 || h <= 0) return;
        g.gradient(Math.round(x), Math.round(y), Math.round(x + w), Math.round(y + h), top, bottom);
    }

    private void sprite(float x, float y, float w, float h, float u, float v, int uw, int vh, int argb) {
        if (w <= 0 || h <= 0 || (argb >>> 24) == 0) return;
        g.image("ui", Math.round(x), Math.round(y), Math.round(x + w) - Math.round(x), Math.round(y + h) - Math.round(y), u, v, uw, vh, UI, UI, argb);
    }

    // Rounded shapes are meshes of our own (see Mesh): their corners are round at every size, their edges one real pixel
    // soft, and a see-through shape has no seams. The rectangle is laid on whole real pixels, so straight edges stay sharp.
    private static final Mesh MESH = new Mesh();
    private static final Mesh.Outline OUTER = new Mesh.Outline();
    private static final Mesh.Outline EDGE = new Mesh.Outline();
    private static final Mesh.Outline INNER = new Mesh.Outline();
    private static final Mesh.Outline CORE = new Mesh.Outline();

    /** One real pixel in units of the current space. */
    public float pixel() {
        return 1f / unit();
    }

    /** The nearest x (y) of the current space that lies on the edge of a real pixel. */
    public float snapX(float x) {
        float gs = (float) g.guiScale();
        return (Math.round((tx + x * scale) * gs) / gs - tx) / scale;
    }

    public float snapY(float y) {
        float gs = (float) g.guiScale();
        return (Math.round((ty + y * scale) * gs) / gs - ty) / scale;
    }

    /** Where a point of the current space is on the screen, as a share of its width (height). */
    float shareX(float x) {
        return (tx + x * scale) / g.width();
    }

    float shareY(float y) {
        return (ty + y * scale) / g.height();
    }

    void mesh(Mesh m, String texture) {
        if (m.corners > 0) g.mesh(texture, m.xy, m.uv, m.argb, m.corners);
    }

    /** Filled rectangle with rounded corners. */
    public void rrect(float x, float y, float w, float h, float r, int argb) {
        if (w <= 0 || h <= 0 || (argb >>> 24) == 0) return;
        r = Math.max(0, Math.min(r, Math.min(w, h) / 2f));
        if (r <= 0.05f) {
            fill(x, y, w, h, argb);
            return;
        }
        shape(x, y, w, h, r, null, argb, 0, 0);
    }

    /**
     * A rounded rectangle with a border `t` wide (0 = none) in one draw: the fill – one colour, or `paint` – never lies
     * under the border, so both may be see-through.
     */
    void shape(float x, float y, float w, float h, float r, Mesh.Paint paint, int fill, int border, float t) {
        float px = pixel(), half = px / 2f;
        float x0 = snapX(x), y0 = snapY(y);
        w = Math.max(px, snapX(x + w) - x0);
        h = Math.max(px, snapY(y + h) - y0);
        x = x0;
        y = y0;
        int steps = Mesh.steps(r * unit());
        Mesh m = MESH;
        m.clear();
        Mesh.outline(OUTER, x, y, w, h, r, half, steps);
        Mesh.outline(EDGE, x, y, w, h, r, -half, steps);
        float cx = x + w / 2f, cy = y + h / 2f;
        if ((border >>> 24) != 0 && t > 0) {
            m.strip(OUTER, EDGE, border & 0xFFFFFF, border);
            Mesh.outline(INNER, x, y, w, h, r, -Math.max(half, t - half), steps);
            m.strip(EDGE, INNER, border, border);
            Mesh.outline(CORE, x, y, w, h, r, -(t + half), steps);
            if (paint == null && (fill >>> 24) == 0) {
                m.strip(INNER, CORE, border, border & 0xFFFFFF);
            } else {
                for (int i = 0; i < CORE.n; i++) {
                    EDGE_COLORS[i] = border;
                    CORE_COLORS[i] = paint == null ? fill : paint.at(CORE.x[i], CORE.y[i]);
                }
                m.strip(INNER, CORE, EDGE_COLORS, CORE_COLORS);
                if (paint == null) m.fan(CORE, cx, cy, fill);
                else m.fan(CORE, cx, cy, paint);
            }
        } else if (paint == null) {
            m.strip(OUTER, EDGE, fill & 0xFFFFFF, fill);
            m.fan(EDGE, cx, cy, fill);
        } else {
            for (int i = 0; i < EDGE.n; i++) {
                CORE_COLORS[i] = paint.at(EDGE.x[i], EDGE.y[i]);
                EDGE_COLORS[i] = CORE_COLORS[i] & 0xFFFFFF;
            }
            m.strip(OUTER, EDGE, EDGE_COLORS, CORE_COLORS);
            m.fan(EDGE, cx, cy, paint);
        }
        mesh(m, null);
    }

    private static final int[] EDGE_COLORS = new int[Mesh.POINTS];
    private static final int[] CORE_COLORS = new int[Mesh.POINTS];

    /** A thin outline that follows the rounded corners – works over see-through plates. */
    public void frame(float x, float y, float w, float h, float r, float t, int argb) {
        if (w <= 0 || h <= 0 || (argb >>> 24) == 0) return;
        shape(x, y, w, h, Math.max(0, r), null, 0, argb, t);
    }

    /** Rounded panel with a 1-unit border; in the glass look a dark ground turns to glass by itself. */
    public void panel(float x, float y, float w, float h, float r, int fill, int border) {
        if (w <= 0 || h <= 0) return;
        // every ground of ours is a nearly solid, very dark brown; what fades in or out says so with its alpha
        if (Glass.menus() && ((fill >> 16) & 0xFF) <= 0x2C && ((fill >> 8) & 0xFF) <= 0x2C && (fill & 0xFF) <= 0x2C && fill != Theme.FIELD) {
            Glass.panel(this, x, y, w, h, r, Math.min(1f, (fill >>> 24) / 205f));
            return;
        }
        if ((border >>> 24) != 0) shape(x, y, w, h, r, null, fill, border, Glass.menus() ? Math.max(pixel(), 0.6f) : 1f);
        else rrect(x, y, w, h, r, fill);
    }

    /** Vertical gradient with rounded corners. */
    public void rgradient(float x, float y, float w, float h, float r, int top, int bottom) {
        if (w <= 0 || h <= 0) return;
        r = Math.max(0, Math.min(r, Math.min(w, h) / 2f));
        if (r <= 0.05f) {
            gradient(x, y, w, h, top, bottom);
            return;
        }
        final float y0 = y, height = h;
        shape(x, y, w, h, r, (px, py) -> mix(top, bottom, (py - y0) / height), 0, 0, 0);
    }

    /** The same from the left to the right. */
    public void hgradient(float x, float y, float w, float h, float r, int left, int right) {
        if (w <= 0 || h <= 0) return;
        final float x0 = x, width = w;
        shape(x, y, w, h, Math.max(0, Math.min(r, Math.min(w, h) / 2f)), (px, py) -> mix(left, right, (px - x0) / width), 0, 0, 0);
    }

    /** Soft drop shadow around a rectangle. */
    public void shadow(float x, float y, float w, float h, float size, int argb) {
        float c = Math.min(size * 2, Math.min(w, h) / 2f + size);
        float ox = x - size;
        float oy = y - size;
        float ow = w + size * 2;
        float oh = h + size * 2;
        // 9-slice of the 96×96 blur at (64, 0): 40 px corners, 16 px centre
        float[] us = {64, 104, 120};
        int[] uw = {40, 16, 40};
        float[] vs = {0, 40, 56};
        float[] xs = {ox, ox + c, ox + ow - c};
        float[] ws = {c, ow - 2 * c, c};
        float[] ys = {oy, oy + c, oy + oh - c};
        float[] hs = {c, oh - 2 * c, c};
        for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) sprite(xs[i], ys[j], ws[i], hs[j], us[i], vs[j], uw[i], uw[j], argb);
    }

    public void circle(float cx, float cy, float r, int argb) {
        sprite(cx - r, cy - r, r * 2, r * 2, DISC_U, DISC_V, 64, 64, argb);
    }

    public void ring(float cx, float cy, float r, int argb) {
        sprite(cx - r, cy - r, r * 2, r * 2, 0, 96, 64, 64, argb);
    }

    public void check(float x, float y, float size, int argb) {
        sprite(x, y, size, size, 64, 96, 64, 64, argb);
    }

    /** Radial glow centred on (cx, cy). */
    public void glow(float cx, float cy, float r, int argb) {
        sprite(cx - r, cy - r, r * 2, r * 2, 160, 0, 96, 96, argb);
    }

    /** Horizontal fade: opaque at the left, transparent at the right (flip = the other way round). */
    public void fade(float x, float y, float w, float h, int argb, boolean flip) {
        sprite(x, y, w, h, flip ? 128.5f : 0.5f, 178, 63, 12, argb);
    }

    /** The hue spectrum (for colour sliders). */
    public void hueBar(float x, float y, float w, float h) {
        sprite(x, y, w, h, 0.5f, 210, 63, 12, 0xFFFFFFFF);
    }

    public void icon(String name, float x, float y, float size, int argb) {
        Integer i = ICONS.get(name);
        if (i == null || (argb >>> 24) == 0) return;
        g.image("icons", Math.round(x), Math.round(y), Math.round(size), Math.round(size), (i % iconCols) * iconCell, (i / iconCols) * iconCell, iconCell, iconCell, iconW, iconH, argb);
    }

    public static boolean hasIcon(String name) {
        return ICONS.containsKey(name);
    }

    // ───────────── logo ─────────────

    /**
     * The Hammer logo (the voxel hammer with its sparks) centred in a size × size square. Smooth, from the rendering
     * closest to the real pixel size (never scaled down more than 1.33×); so small that the voxels would blur into each
     * other, the pixel-art hammer instead.
     */
    public void logo(float x, float y, float size, int argb) {
        if ((argb >>> 24) == 0 || size <= 0) return;
        float real = size * unit();
        if (real < PIXEL_LOGO_BELOW) {
            pixelLogo(x, y, size, argb, false);
            return;
        }
        int[] level = LOGO[LOGO.length - 1];
        for (int[] l : LOGO) {
            if (l[0] >= real * 0.98f) {
                level = l;
                break;
            }
        }
        g.image("logo", Math.round(x), Math.round(y), Math.round(size), Math.round(size), level[1], level[2], level[0], level[0], LOGO_TEX[0], LOGO_TEX[1], argb);
    }

    /**
     * The pixel-art hammer centred in a size × size square, every pixel of it a whole number of real pixels, so it is
     * crisp at any scale. blocky: one pixel of the 16-pixel hammer per pixel of the current space, like the game's own
     * font and items (for the HUD); otherwise the biggest hammer that fits, the more detailed one when it is nearly as big.
     */
    public void pixelLogo(float x, float y, float size, int argb, boolean blocky) {
        if ((argb >>> 24) == 0 || size <= 0) return;
        float unit = unit();
        float real = size * unit;
        int[] sprite = LOGO_PIXEL[0];
        int k = Math.max(1, Math.round(unit));
        if (!blocky) {
            int biggest = 0;
            for (int[] s : LOGO_PIXEL) biggest = Math.max(biggest, Math.max(s[3], s[4]) * (int) (real / Math.max(s[3], s[4])));
            k = 1;
            for (int[] s : LOGO_PIXEL) {
                int side = Math.max(s[3], s[4]);
                int f = (int) (real / side);
                if (f >= 1 && side * f >= biggest * 0.9f) {
                    sprite = s; // the list goes from the plainest hammer to the most detailed
                    k = f;
                }
            }
        }
        // the corner of the hammer on whole real pixels, then one unit = k real pixels
        float gs = (float) g.guiScale();
        float rx = Math.round((tx + x * scale) * gs + (real - sprite[3] * k) / 2f);
        float ry = Math.round((ty + y * scale) * gs + (real - sprite[4] * k) / 2f);
        push();
        translate((rx / gs - tx) / scale, (ry / gs - ty) / scale);
        scale(k / unit);
        g.image("logo_pixel", 0, 0, sprite[3], sprite[4], sprite[1], sprite[2], sprite[3], sprite[4], LOGO_TEX[2], LOGO_TEX[3], argb);
        pop();
    }

    /**
     * A part of a texture in a rounded rectangle with soft edges – (u0, v0) to (u1, v1) in shares of the texture. For
     * pictures that lie in glass: a map, a face, a cover.
     */
    public void picture(String texture, float x, float y, float w, float h, float r, float u0, float v0, float u1, float v1, int argb) {
        if (w <= 0 || h <= 0 || (argb >>> 24) == 0) return;
        float px = pixel(), x0 = snapX(x), y0 = snapY(y);
        w = Math.max(px, snapX(x + w) - x0);
        h = Math.max(px, snapY(y + h) - y0);
        r = Math.max(0, Math.min(r, Math.min(w, h) / 2f));
        int steps = Mesh.steps(r * unit());
        Mesh.outline(OUTER, x0, y0, w, h, r, px / 2f, steps);
        Mesh.outline(EDGE, x0, y0, w, h, r, -px / 2f, steps);
        Mesh m = MESH;
        m.clear();
        float ku = (u1 - u0) / w, kv = (v1 - v0) / h;
        int n = OUTER.n, clear = argb & 0xFFFFFF;
        for (int i = 0; i < n; i++) {
            int j = i + 1 == n ? 0 : i + 1;
            corner(m, OUTER, i, x0, y0, w, h, u0, v0, ku, kv, clear);
            corner(m, OUTER, j, x0, y0, w, h, u0, v0, ku, kv, clear);
            corner(m, EDGE, j, x0, y0, w, h, u0, v0, ku, kv, argb);
            corner(m, EDGE, i, x0, y0, w, h, u0, v0, ku, kv, argb);
        }
        for (int i = 0; i < n; i += 2) {
            m.corner(x0 + w / 2f, y0 + h / 2f, (u0 + u1) / 2f, (v0 + v1) / 2f, argb);
            corner(m, EDGE, i, x0, y0, w, h, u0, v0, ku, kv, argb);
            corner(m, EDGE, (i + 1) % n, x0, y0, w, h, u0, v0, ku, kv, argb);
            corner(m, EDGE, (i + 2) % n, x0, y0, w, h, u0, v0, ku, kv, argb);
        }
        mesh(m, texture);
    }

    /** (never beyond the part of the texture that was asked for: its neighbour in an atlas would bleed in) */
    private static void corner(Mesh m, Mesh.Outline o, int i, float x, float y, float w, float h, float u0, float v0, float ku, float kv, int argb) {
        m.corner(o.x[i], o.y[i], u0 + Math.max(0, Math.min(w, o.x[i] - x)) * ku, v0 + Math.max(0, Math.min(h, o.y[i] - y)) * kv, argb);
    }

    /** A whole texture stretched into the rectangle. */
    public void image(String texture, int texW, int texH, float x, float y, float w, float h, int argb) {
        g.image(texture, Math.round(x), Math.round(y), Math.round(w), Math.round(h), 0, 0, texW, texH, texW, texH, argb);
    }

    /** A part of a texture (u, v, uw × vh in texture pixels) stretched into the rectangle – one tile of an atlas. */
    public void region(String texture, int texW, int texH, float u, float v, int uw, int vh, float x, float y, float w, float h, int argb) {
        g.image(texture, Math.round(x), Math.round(y), Math.round(w), Math.round(h), u, v, uw, vh, texW, texH, argb);
    }

    /** A texture cropped to cover the rectangle (like CSS background-size: cover), shifted by (px, py) in −1…1. */
    public void cover(String texture, int texW, int texH, float x, float y, float w, float h, float zoom, float px, float py, int argb) {
        float target = w / h;
        float source = (float) texW / texH;
        float uw = texW;
        float vh = texH;
        if (target > source) vh = texW / target;
        else uw = texH * target;
        uw /= zoom;
        vh /= zoom;
        float u = (texW - uw) / 2f * (1 + px);
        float v = (texH - vh) / 2f * (1 + py);
        g.image(texture, Math.round(x), Math.round(y), Math.round(w), Math.round(h), u, v, Math.round(uw), Math.round(vh), texW, texH, argb);
    }

    // ───────────── text ─────────────

    public float textWidth(String text, float size, Font font) {
        Font.Atlas a = font.atlas(size * unit(), text);
        return a.width(text) * size / a.size;
    }

    /** Height of a line of text of this size. */
    public float lineHeight(float size, Font font) {
        Font.Atlas a = font.atlas(size * unit());
        return (a.ascent + a.descent) * size / a.size;
    }

    /** Draws text with its line box starting at (x, y). Returns the x after the last glyph. */
    public float text(String text, float x, float y, float size, int argb, Font font) {
        if (text.isEmpty() || (argb >>> 24) == 0) return x;
        Font.Atlas a = font.atlas(size * unit(), text);
        float k = size / a.size;
        push();
        translate(x, y);
        scale(k);
        float pen = 0;
        for (int i = 0; i < text.length(); i++) {
            float[] gl = a.glyph(text.charAt(i));
            if (gl[2] > 0) g.image(a.texture, Math.round(pen + gl[4]), Math.round(gl[5]), (int) gl[2], (int) gl[3], gl[0], gl[1], (int) gl[2], (int) gl[3], a.texW, a.texH, argb);
            pen += gl[6];
        }
        pop();
        return x + pen * k;
    }

    public void textCentered(String text, float cx, float y, float size, int argb, Font font) {
        text(text, cx - textWidth(text, size, font) / 2f, y, size, argb, font);
    }

    public void textRight(String text, float right, float y, float size, int argb, Font font) {
        text(text, right - textWidth(text, size, font), y, size, argb, font);
    }

    /** Text vertically centred in a box of height h. */
    public float textIn(String text, float x, float y, float h, float size, int argb, Font font) {
        return text(text, x, y + (h - lineHeight(size, font)) / 2f, size, argb, font);
    }

    public String ellipsis(String text, float maxWidth, float size, Font font) {
        if (textWidth(text, size, font) <= maxWidth) return text;
        String s = text;
        while (s.length() > 1 && textWidth(s + "…", size, font) > maxWidth) s = s.substring(0, s.length() - 1);
        return s.stripTrailing() + "…";
    }

    /** Breaks text into lines no wider than maxWidth (at most maxLines; the last one gets an ellipsis). */
    public List<String> wrap(String text, float maxWidth, float size, Font font, int maxLines) {
        List<String> lines = new ArrayList<>();
        StringBuilder line = new StringBuilder();
        for (String word : text.split(" ")) {
            String candidate = line.isEmpty() ? word : line + " " + word;
            if (textWidth(candidate, size, font) <= maxWidth || line.isEmpty()) {
                line.setLength(0);
                line.append(candidate);
            } else {
                lines.add(line.toString());
                line.setLength(0);
                line.append(word);
                if (lines.size() == maxLines) break;
            }
        }
        if (lines.size() < maxLines && !line.isEmpty()) lines.add(line.toString());
        else if (lines.size() == maxLines && !line.isEmpty()) lines.set(maxLines - 1, ellipsis(lines.get(maxLines - 1) + " " + line, maxWidth, size, font));
        return lines;
    }

    // ───────────── colours ─────────────

    public static int alpha(int argb, float a) {
        int al = Math.round(((argb >>> 24) & 0xFF) * Math.max(0f, Math.min(1f, a)));
        return (al << 24) | (argb & 0xFFFFFF);
    }

    public static int mix(int a, int b, float t) {
        t = Math.max(0f, Math.min(1f, t));
        int r = 0;
        for (int shift = 24; shift >= 0; shift -= 8) {
            int ca = (a >>> shift) & 0xFF;
            int cb = (b >>> shift) & 0xFF;
            r |= (Math.round(ca + (cb - ca) * t) & 0xFF) << shift;
        }
        return r;
    }

    public static int hsv(float h, float s, float v) {
        h = (h % 1f + 1f) % 1f;
        int i = (int) (h * 6);
        float f = h * 6 - i;
        float p = v * (1 - s);
        float q = v * (1 - f * s);
        float t = v * (1 - (1 - f) * s);
        float r;
        float gg;
        float b;
        switch (i % 6) {
            case 0 -> { r = v; gg = t; b = p; }
            case 1 -> { r = q; gg = v; b = p; }
            case 2 -> { r = p; gg = v; b = t; }
            case 3 -> { r = p; gg = q; b = v; }
            case 4 -> { r = t; gg = p; b = v; }
            default -> { r = v; gg = p; b = q; }
        }
        return 0xFF000000 | (Math.round(r * 255) << 16) | (Math.round(gg * 255) << 8) | Math.round(b * 255);
    }

    /** Hue (0–1) of a colour. */
    public static float hue(int rgb) {
        float r = ((rgb >> 16) & 0xFF) / 255f;
        float g = ((rgb >> 8) & 0xFF) / 255f;
        float b = (rgb & 0xFF) / 255f;
        float max = Math.max(r, Math.max(g, b));
        float min = Math.min(r, Math.min(g, b));
        if (max == min) return 0;
        float d = max - min;
        float h = max == r ? ((g - b) / d + (g < b ? 6 : 0)) : max == g ? (b - r) / d + 2 : (r - g) / d + 4;
        return h / 6f;
    }
}
