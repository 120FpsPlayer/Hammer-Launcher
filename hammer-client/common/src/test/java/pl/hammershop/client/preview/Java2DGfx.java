package pl.hammershop.client.preview;

import pl.hammershop.client.api.Gfx;

import javax.imageio.ImageIO;
import java.awt.AlphaComposite;
import java.awt.Color;
import java.awt.Font;
import java.awt.GradientPaint;
import java.awt.Graphics2D;
import java.awt.Rectangle;
import java.awt.RenderingHints;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.io.File;
import java.io.InputStream;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.Map;

/** Offline renderer: draws a frame of the Hammer UI into an image with Java2D, so screens can be checked without the game. */
public final class Java2DGfx implements Gfx {
    private static final Map<String, BufferedImage> TEXTURES = new HashMap<>();
    private static final Map<String, BufferedImage> TINTED = new HashMap<>();
    /** Words in running colours need a lot of coloured copies: thrown away together when they fill about 130 MB. */
    private static long tintedPixels;
    private static final Map<String, Boolean> BLUR = new HashMap<>();

    public final BufferedImage image;
    private final Graphics2D g;
    private final double scale;
    private final AffineTransform base;
    private final Deque<AffineTransform> stack = new ArrayDeque<>();
    private final Deque<int[]> clips = new ArrayDeque<>();
    private final Font mcFont = new Font(Font.MONOSPACED, Font.BOLD, 8);
    /** The names of the textures drawn into this image. */
    public final java.util.Set<String> used = new java.util.HashSet<>();
    /** What was written in the game's font (the HUD's texts), in the order drawn. */
    public final java.util.List<String> texts = new java.util.ArrayList<>();
    /** What was written in our own smooth font, letter after letter (spaces are not drawn, so there are none). */
    public final StringBuilder smooth = new StringBuilder();
    private static final java.util.Map<String, java.util.Map<Long, Character>> LETTERS = new java.util.HashMap<>();

    /** The letter at this place of a font's picture. */
    private static char letter(String font, float u, float v) {
        return LETTERS.computeIfAbsent(font, name -> {
            java.util.Map<Long, Character> out = new java.util.HashMap<>();
            try (var in = Java2DGfx.class.getResourceAsStream("/assets/hammerclient/glyphs/" + name + ".json")) {
                var glyphs = pl.hammershop.client.core.Json.parse(new java.io.InputStreamReader(in, java.nio.charset.StandardCharsets.UTF_8)).getAsJsonObject().getAsJsonObject("glyphs");
                for (var e : glyphs.entrySet()) {
                    var g = e.getValue().getAsJsonArray();
                    out.put(Math.round((double) g.get(0).getAsFloat()) * 100_000 + Math.round((double) g.get(1).getAsFloat()), (char) Integer.parseInt(e.getKey()));
                }
            } catch (java.io.IOException e) {
                throw new IllegalStateException(e);
            }
            return out;
        }).getOrDefault(Math.round((double) u) * 100_000 + Math.round((double) v), '?');
    }

    public Java2DGfx(int realW, int realH, double guiScale) {
        image = new BufferedImage(realW, realH, BufferedImage.TYPE_INT_ARGB);
        g = image.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
        g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_OFF);
        scale = guiScale;
        g.scale(guiScale, guiScale);
        base = g.getTransform();
    }

    /** Something to look at behind the HUD (a picture stretched over the whole window). */
    public void behind(BufferedImage picture) {
        g.drawImage(picture, 0, 0, width(), height(), null);
    }

    public void save(File file) throws java.io.IOException {
        file.getParentFile().mkdirs();
        ImageIO.write(image, "png", file);
    }

    @Override
    public int width() {
        return (int) (image.getWidth() / scale);
    }

    @Override
    public int height() {
        return (int) (image.getHeight() / scale);
    }

    @Override
    public double guiScale() {
        return scale;
    }

    @Override
    public void fill(int x1, int y1, int x2, int y2, int argb) {
        g.setColor(new Color(argb, true));
        g.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
    }

    @Override
    public void gradient(int x1, int y1, int x2, int y2, int top, int bottom) {
        g.setPaint(new GradientPaint(0, y1, new Color(top, true), 0, y2, new Color(bottom, true)));
        g.fillRect(x1, y1, x2 - x1, y2 - y1);
    }

    private static BufferedImage texture(String name) {
        return TEXTURES.computeIfAbsent(name, n -> {
            try (InputStream in = Java2DGfx.class.getResourceAsStream("/assets/hammerclient/textures/" + n + ".png")) {
                if (in == null) throw new IllegalStateException("Missing texture " + n);
                BufferedImage src = ImageIO.read(in);
                BufferedImage out = new BufferedImage(src.getWidth(), src.getHeight(), BufferedImage.TYPE_INT_ARGB);
                out.getGraphics().drawImage(src, 0, 0, null);
                return out;
            } catch (java.io.IOException e) {
                throw new IllegalStateException(e);
            }
        });
    }

    /** Like the game: a texture is filtered smoothly only when its .mcmeta says "blur", otherwise point-sampled. */
    /** A picture made by a test (a world's or a server's icon) under the name the screens will draw it with. */
    public static void put(String name, BufferedImage picture) {
        BufferedImage out = new BufferedImage(picture.getWidth(), picture.getHeight(), BufferedImage.TYPE_INT_ARGB);
        out.getGraphics().drawImage(picture, 0, 0, null);
        TEXTURES.put(name, out);
        BLUR.put(name, false);
        TINTED.keySet().removeIf(k -> k.startsWith(name + "#")); // the same name with another picture
    }

    private static boolean blur(String name) {
        return BLUR.computeIfAbsent(name, n -> {
            try (InputStream in = Java2DGfx.class.getResourceAsStream("/assets/hammerclient/textures/" + n + ".png.mcmeta")) {
                return in != null && new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8).replace(" ", "").contains("\"blur\":true");
            } catch (java.io.IOException e) {
                throw new IllegalStateException(e);
            }
        });
    }

    private static BufferedImage tinted(String name, int rgb) {
        if ((rgb & 0xFFFFFF) == 0xFFFFFF) return texture(name);
        if (TINTED.size() > 400 || tintedPixels > 32_000_000) {
            TINTED.clear();
            tintedPixels = 0;
        }
        return TINTED.computeIfAbsent(name + "#" + (rgb & 0xFFFFFF), k -> {
            BufferedImage src = texture(name);
            BufferedImage out = new BufferedImage(src.getWidth(), src.getHeight(), BufferedImage.TYPE_INT_ARGB);
            tintedPixels += (long) src.getWidth() * src.getHeight();
            int r = (rgb >> 16) & 0xFF;
            int gg = (rgb >> 8) & 0xFF;
            int b = rgb & 0xFF;
            for (int y = 0; y < src.getHeight(); y++) {
                for (int x = 0; x < src.getWidth(); x++) {
                    int p = src.getRGB(x, y);
                    int pr = ((p >> 16) & 0xFF) * r / 255;
                    int pg = ((p >> 8) & 0xFF) * gg / 255;
                    int pb = (p & 0xFF) * b / 255;
                    out.setRGB(x, y, (p & 0xFF000000) | (pr << 16) | (pg << 8) | pb);
                }
            }
            return out;
        });
    }

    @Override
    public void image(String texture, int x, int y, int w, int h, float u, float v, int uw, int vh, int texW, int texH, int argb) {
        if (texture.startsWith("font/")) smooth.append(letter(texture.substring(5), u, v));
        used.add(texture);
        BufferedImage tex = tinted(texture, argb);
        if (tex.getWidth() != texW || tex.getHeight() != texH) throw new IllegalStateException(texture + " is " + tex.getWidth() + "x" + tex.getHeight() + ", not " + texW + "x" + texH);
        float alpha = ((argb >>> 24) & 0xFF) / 255f;
        if (alpha <= 0 || w <= 0 || h <= 0) return;
        java.awt.Composite old = g.getComposite();
        if (alpha < 1f) g.setComposite(AlphaComposite.SrcOver.derive(alpha));
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, blur(texture) ? RenderingHints.VALUE_INTERPOLATION_BILINEAR : RenderingHints.VALUE_INTERPOLATION_NEAREST_NEIGHBOR);
        g.drawImage(tex, x, y, x + w, y + h, Math.round(u), Math.round(v), Math.round(u + uw), Math.round(v + vh), null);
        g.setComposite(old);
    }

    /** Like the game's font: "§" and the character after it are a style code, not text ("§l" = bold, a step wider). */
    @Override
    public int mcTextWidth(String text) {
        float w = 0;
        boolean bold = false;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c == '§' && i + 1 < text.length()) {
                char code = Character.toLowerCase(text.charAt(++i));
                if (code == 'l') bold = true;
                else if (code == 'r' || "0123456789abcdef".indexOf(code) >= 0) bold = false;
                continue;
            }
            w += bold ? 6.6f : 5.6f;
        }
        return (int) Math.ceil(w);
    }

    @Override
    public void mcText(String text, int x, int y, int argb, boolean shadow) {
        texts.add(text);
        g.setFont(mcFont);
        for (int pass = shadow ? 0 : 1; pass < 2; pass++) {
            g.setColor(pass == 0 ? new Color(((argb >>> 24) << 24) | 0x3F3F3F & 0xFFFFFF | ((argb >>> 24) << 24), true) : new Color(argb, true));
            int o = pass == 0 ? 1 : 0;
            float pen = 0;
            boolean bold = false;
            for (int i = 0; i < text.length(); i++) {
                char c = text.charAt(i);
                if (c == '§' && i + 1 < text.length()) {
                    char code = Character.toLowerCase(text.charAt(++i));
                    if (code == 'l') bold = true;
                    else if (code == 'r' || "0123456789abcdef".indexOf(code) >= 0) bold = false;
                    continue;
                }
                g.drawString(String.valueOf(c), x + o + pen, y + o + 7);
                if (bold) g.drawString(String.valueOf(c), x + o + pen + 1, y + o + 7);
                pen += bold ? 6.6f : 5.6f;
            }
        }
    }

    @Override
    public void item(Object stack, int x, int y) {
        int hash = String.valueOf(stack).hashCode();
        Color c = Color.getHSBColor((hash & 0xFF) / 255f, 0.45f, 0.85f);
        g.setColor(c.darker());
        g.fillRoundRect(x + 1, y + 1, 14, 14, 4, 4);
        g.setColor(c);
        g.fillRoundRect(x + 2, y + 2, 12, 9, 3, 3);
    }

    @Override
    public void push() {
        stack.push(g.getTransform());
    }

    @Override
    public void pop() {
        g.setTransform(stack.pop());
    }

    @Override
    public void translate(float x, float y) {
        g.translate(x, y);
    }

    @Override
    public void scale(float sx, float sy) {
        g.scale(sx, sy);
    }

    @Override
    public void rotate(float radians) {
        g.rotate(radians);
    }

    // ───────────── meshes and the glass ─────────────

    /** The blurred picture behind the glass, made like the game's: the image so far, smaller, softened, its colours a little stronger. */
    private BufferedImage behind;
    /** No blurred picture in this image (as on 1.8.9 or when the game cannot make one): the glass is tinted. */
    public boolean noGlass;

    @Override
    public String glass() {
        if (noGlass) return null;
        if (behind == null) glassBehind();
        return "glass_behind";
    }

    @Override
    public void glassBehind() {
        int step = pl.hammershop.client.ui.Glass.blurStep();
        if (noGlass || step == 0) return;
        int w = 480, h = 270;
        BufferedImage small = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        Graphics2D s = small.createGraphics();
        s.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        BufferedImage half = image;
        while (half.getWidth() > w * 2) {
            BufferedImage next = new BufferedImage(half.getWidth() / 2, half.getHeight() / 2, BufferedImage.TYPE_INT_RGB);
            Graphics2D n = next.createGraphics();
            n.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            n.drawImage(half, 0, 0, next.getWidth(), next.getHeight(), null);
            n.dispose();
            half = next;
        }
        s.drawImage(half, 0, 0, w, h, null);
        s.dispose();
        float[][] c = new float[3][w * h];
        for (int i = 0; i < w * h; i++) {
            int p = small.getRGB(i % w, i / w);
            for (int k = 0; k < 3; k++) c[k][i] = ((p >> (16 - 8 * k)) & 255) / 255f;
        }
        int radius = Math.max(1, Math.round(step * 0.62f));
        for (int k = 0; k < 3; k++) for (int pass = 0; pass < 3; pass++) c[k] = box(box(c[k], w, h, radius, true), w, h, radius, false);
        BufferedImage out = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
        for (int i = 0; i < w * h; i++) {
            float r = c[0][i], g = c[1][i], b = c[2][i], l = 0.2126f * r + 0.7152f * g + 0.0722f * b;
            float sat = 1.42f, tone = l <= 0.42f ? 1f : (0.42f + (l - 0.42f) * 0.26f) / l;
            int rgb = 0xFF;
            for (float v : new float[] {r, g, b}) rgb = (rgb << 8) | Math.max(0, Math.min(255, Math.round((l + (v - l) * sat) * tone * 255f)));
            out.setRGB(i % w, i / w, rgb);
        }
        behind = out;
    }

    private static float[] box(float[] in, int w, int h, int r, boolean across) {
        float[] out = new float[in.length];
        int lines = across ? h : w, n = across ? w : h, step = across ? 1 : w, line = across ? w : 1;
        for (int l = 0; l < lines; l++) {
            float sum = 0;
            for (int i = -r; i <= r; i++) sum += in[l * line + Math.max(0, Math.min(n - 1, i)) * step];
            for (int i = 0; i < n; i++) {
                out[l * line + i * step] = sum / (2 * r + 1);
                sum += in[l * line + Math.min(n - 1, i + r + 1) * step] - in[l * line + Math.max(0, i - r) * step];
            }
        }
        return out;
    }

    /** How many quads were drawn as meshes (tests that watch how much a frame costs). */
    public int meshQuads;

    @Override
    public void mesh(String texture, float[] xy, float[] uv, int[] argb, int corners) {
        if (corners % 4 != 0) throw new IllegalStateException(corners + " corners are no whole quads");
        meshQuads += corners / 4;
        BufferedImage tex = texture == null ? null : texture.equals("glass_behind") ? behind : texture(texture);
        if (texture != null) used.add(texture);
        int[] pixels = ((java.awt.image.DataBufferInt) image.getRaster().getDataBuffer()).getData();
        java.awt.Shape clip = clips.peek() == null ? null : new Rectangle((int) Math.round(clips.peek()[0] * scale), (int) Math.round(clips.peek()[1] * scale),
                (int) Math.round((clips.peek()[2] - clips.peek()[0]) * scale), (int) Math.round((clips.peek()[3] - clips.peek()[1]) * scale));
        double[] m = new double[6];
        g.getTransform().getMatrix(m);
        float[] px = new float[4], py = new float[4];
        for (int q = 0; q < corners; q += 4) {
            for (int i = 0; i < 4; i++) {
                float x = xy[(q + i) * 2], y = xy[(q + i) * 2 + 1];
                if (!Float.isFinite(x) || !Float.isFinite(y)) throw new IllegalStateException("a corner at " + x + ", " + y);
                px[i] = (float) (m[0] * x + m[2] * y + m[4]);
                py[i] = (float) (m[1] * x + m[3] * y + m[5]);
            }
            triangle(pixels, clip, tex, px, py, uv, argb, q, 0, 1, 2);
            triangle(pixels, clip, tex, px, py, uv, argb, q, 2, 3, 0);
        }
    }

    /** One triangle, coloured and textured as the game would – and, like the game, not at all when it shows its back. */
    private void triangle(int[] pixels, java.awt.Shape clip, BufferedImage tex, float[] px, float[] py, float[] uv, int[] argb, int q, int a, int b, int c) {
        float area = (px[b] - px[a]) * (py[c] - py[a]) - (px[c] - px[a]) * (py[b] - py[a]);
        if (area >= -1e-6f) {
            if (area > 0.75f) throw new IllegalStateException("a mesh shows its back: " + area);
            return;
        }
        int w = image.getWidth(), h = image.getHeight();
        int x0 = 0, y0 = 0, x1 = w, y1 = h;
        if (clip != null) {
            Rectangle r = clip.getBounds();
            x0 = Math.max(0, r.x);
            y0 = Math.max(0, r.y);
            x1 = Math.min(w, r.x + r.width);
            y1 = Math.min(h, r.y + r.height);
        }
        x0 = Math.max(x0, (int) Math.floor(Math.min(px[a], Math.min(px[b], px[c])) - 0.5f));
        y0 = Math.max(y0, (int) Math.floor(Math.min(py[a], Math.min(py[b], py[c])) - 0.5f));
        x1 = Math.min(x1, (int) Math.ceil(Math.max(px[a], Math.max(px[b], px[c])) + 0.5f));
        y1 = Math.min(y1, (int) Math.ceil(Math.max(py[a], Math.max(py[b], py[c])) + 0.5f));
        int ca = argb[q + a], cb = argb[q + b], cc = argb[q + c];
        int[] t = tex == null ? null : ((java.awt.image.DataBufferInt) tex.getRaster().getDataBuffer()).getData();
        int tw = tex == null ? 0 : tex.getWidth(), th = tex == null ? 0 : tex.getHeight();
        boolean flat = ca == cb && cb == cc && tex == null;
        double[] row = new double[2];
        Edge A = EDGES[0].aim(px[b], py[b], px[c], py[c]), B = EDGES[1].aim(px[c], py[c], px[a], py[a]), C = EDGES[2].aim(px[a], py[a], px[b], py[b]);
        for (int y = y0; y < y1; y++) {
            // only the pixels of this row the triangle can reach (thin rims have huge boxes round them)
            row[0] = x0;
            row[1] = x1;
            reach(row, px[b], py[b], px[c], py[c], y + 0.5);
            reach(row, px[c], py[c], px[a], py[a], y + 0.5);
            reach(row, px[a], py[a], px[b], py[b], y + 0.5);
            int from = Math.max(x0, (int) row[0]), to = Math.min(x1, (int) Math.ceil(row[1]));
            for (int x = from; x < to; x++) {
                float sx = x + 0.5f, sy = y + 0.5f;
                double ea = A.at(sx, sy), eb = B.at(sx, sy), ec = C.at(sx, sy);
                if (ea < 0 || eb < 0 || ec < 0 || ea == 0 && !A.owns || eb == 0 && !B.owns || ec == 0 && !C.owns) continue;
                float wa = (float) (ea / -area), wb = (float) (eb / -area), wc = 1 - wa - wb;
                float al = 0, r = 0, gg = 0, bl = 0;
                if (flat) {
                    al = ca >>> 24;
                    r = (ca >> 16) & 255;
                    gg = (ca >> 8) & 255;
                    bl = ca & 255;
                } else for (int i = 0; i < 3; i++) {
                    int col = i == 0 ? ca : i == 1 ? cb : cc;
                    float k = i == 0 ? wa : i == 1 ? wb : wc;
                    al += k * (col >>> 24);
                    r += k * ((col >> 16) & 255);
                    gg += k * ((col >> 8) & 255);
                    bl += k * (col & 255);
                }
                al /= 255f;
                if (tex != null) {
                    float u = wa * uv[(q + a) * 2] + wb * uv[(q + b) * 2] + wc * uv[(q + c) * 2];
                    float v = wa * uv[(q + a) * 2 + 1] + wb * uv[(q + b) * 2 + 1] + wc * uv[(q + c) * 2 + 1];
                    int s = sample(t, tw, th, u, v);
                    al *= (s >>> 24) / 255f;
                    r *= ((s >> 16) & 255) / 255f;
                    gg *= ((s >> 8) & 255) / 255f;
                    bl *= (s & 255) / 255f;
                }
                if (al <= 0.001f) continue;
                int p = pixels[y * w + x];
                float da = (p >>> 24) / 255f, oa = al + da * (1 - al);
                int or = Math.round((r * al + ((p >> 16) & 255) * da * (1 - al)) / oa), og = Math.round((gg * al + ((p >> 8) & 255) * da * (1 - al)) / oa);
                int ob = Math.round((bl * al + (p & 255) * da * (1 - al)) / oa);
                pixels[y * w + x] = Math.round(oa * 255f) << 24 | clamp(or) << 16 | clamp(og) << 8 | clamp(ob);
            }
        }
    }

    /** Narrows row[0] … row[1] to the pixels of a row on the inner side of a line, one pixel to spare on each side. */
    private static void reach(double[] row, double ax, double ay, double bx, double by, double y) {
        // inside where (bx - ax) * (y - ay) - (by - ay) * (x - ax) <= 0
        double slope = by - ay, at = (bx - ax) * (y - ay);
        if (slope == 0) return;
        double x = ax + at / slope;
        if (slope > 0) row[0] = Math.max(row[0], x - 1.5);
        else row[1] = Math.min(row[1], x + 1.5);
    }

    /**
     * One side of a triangle: how far inside a point is – worked out the same way from both ends, so two triangles agree about
     * their common edge – and whether the pixels right on it belong to this one (the rule of every graphics card).
     */
    private static final class Edge {
        private double x, y, dx, dy, sign;
        boolean owns;

        Edge aim(float ax, float ay, float bx, float by) {
            boolean turned = ax > bx || ax == bx && ay > by;
            x = turned ? bx : ax;
            y = turned ? by : ay;
            dx = turned ? (double) ax - bx : (double) bx - ax;
            dy = turned ? (double) ay - by : (double) by - ay;
            sign = turned ? 1 : -1;
            owns = by - ay > 0 || by - ay == 0 && bx - ax < 0;
            return this;
        }

        double at(float px, float py) {
            return sign * (dx * (py - y) - dy * (px - x));
        }
    }

    private static final Edge[] EDGES = {new Edge(), new Edge(), new Edge()};

    private static int clamp(int v) {
        return Math.max(0, Math.min(255, v));
    }

    private static int sample(int[] t, int w, int h, float u, float v) {
        float x = u * w - 0.5f, y = v * h - 0.5f;
        int x0 = (int) Math.floor(x), y0 = (int) Math.floor(y);
        float fx = x - x0, fy = y - y0;
        int left = Math.max(0, Math.min(w - 1, x0)), right = Math.max(0, Math.min(w - 1, x0 + 1)), up = Math.max(0, Math.min(h - 1, y0)) * w, down = Math.max(0, Math.min(h - 1, y0 + 1)) * w;
        int a = t[up + left], b = t[up + right], c = t[down + left], d = t[down + right], out = 0;
        for (int shift = 24; shift >= 0; shift -= 8) {
            float top = ((a >>> shift) & 255) * (1 - fx) + ((b >>> shift) & 255) * fx, low = ((c >>> shift) & 255) * (1 - fx) + ((d >>> shift) & 255) * fx;
            out |= clamp(Math.round(top * (1 - fy) + low * fy)) << shift;
        }
        return out;
    }

    private void applyClip() {
        AffineTransform cur = g.getTransform();
        g.setTransform(base);
        int[] c = clips.peek();
        g.setClip(c == null ? null : new Rectangle(c[0], c[1], c[2] - c[0], c[3] - c[1]));
        g.setTransform(cur);
    }

    @Override
    public void clip(int x1, int y1, int x2, int y2) {
        clips.push(new int[] {x1, y1, x2, y2});
        applyClip();
    }

    @Override
    public void unclip() {
        clips.pop();
        applyClip();
    }
}
