package pl.hammershop.client.core;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Kreator peleryny 2 (the owner, 30 December: many shapes, and the player decides where each stands): a cape made of layers – the ground
 * (a pattern, two colours, a frame) and up to 16 shapes with a place, a size, a turn, a colour and a look of their own. The code is
 * described in the launcher's js/capedesign2.js; both take the same integer steps (capedesign2-fixture.json keeps them equal), so
 * everybody sees the cape as it was made and no picture is ever sent. What the shapes look like: assets/hammerclient/capedesign2.json
 * (tools/gen_capedesign2.py).
 */
public final class CapeDesign2 {
    public static final int W = 512, H = 256;
    private static final int FW = 80, FH = 128, OFF = 40, MIN_SIZE = 3, MAX_SIZE = 240, MASK = 48;
    private static final int HEAD = 24, LAYER = 20, UNDER = 18;
    private static final String FILE = "/assets/hammerclient/capedesign2.json";
    private static final Pattern CODE = Pattern.compile("k2[0-9a-z]{2}[0-9a-f]{12}[1-5][0-9a-z][0-9a-f]{6}(?:-[0-9a-z]{12}[0-9a-f]{6}[0-9a-z]{2})*");
    private static final int[] FADES = {255, 191, 128, 64}, UNITS = {5, 8, 10, 16, 20}, RAYS = {24, 20, 18, 12, 8};
    private static final int EDGE_DARK = 1, EDGE_LIGHT = 2, EDGE_GLOW = 3;
    private static final int BLACK = 0, WHITE = 0xFFFFFF, OUTLINE = 0x0A0705, PALE = 0xFAF6F0;

    /** A parsed design: numbers as in the code, colours as 0xRRGGBB. */
    record Design(int pattern, int base, int accent, int size, int frame, boolean frameUnder, int frameColor, List<Layer> layers) {
    }

    record Layer(int shape, int x, int y, int w, int h, int turn, int color, int look) {
        boolean flipX() {
            return (look & 1) != 0;
        }

        boolean flipY() {
            return (look & 2) != 0;
        }

        boolean mirror() {
            return (look & 4) != 0;
        }

        int edge() {
            return look >> 3 & 3;
        }

        int opacity() {
            return FADES[look >> 5 & 3];
        }

        boolean relief() {
            return (look & 128) != 0;
        }
    }

    /** What there is: how many patterns and frames, the masks of the shapes, the sine of 0 … 90° × 1024. */
    private record Data(int patterns, int frames, List<byte[]> shapes, int[] sin, int maxLayers) {
    }

    private static volatile Data data;

    private CapeDesign2() {
    }

    static Design parse(String code) {
        if (code == null || !code.startsWith("k2")) return null;
        Data d = data();
        if (code.length() > HEAD + d.maxLayers * (LAYER + 1) || !CODE.matcher(code).matches()) return null;
        int pattern = number(code, 2, 2), frame = number(code, 17, 1);
        boolean under = frame >= UNDER;
        if (under) frame -= UNDER;
        if (pattern >= d.patterns || frame >= d.frames) return null;
        List<Layer> layers = new ArrayList<>();
        for (int at = HEAD + 1; at < code.length(); at += LAYER + 1) {
            int shape = number(code, at, 2), x = number(code, at + 2, 2), y = number(code, at + 4, 2), w = number(code, at + 6, 2), h = number(code, at + 8, 2), turn = number(code, at + 10, 2), look = number(code, at + 18, 2);
            if (shape >= d.shapes.size() || x > FW + 2 * OFF || y > FH + 2 * OFF || w < MIN_SIZE || w > MAX_SIZE || h < MIN_SIZE || h > MAX_SIZE || turn > 359 || look > 255) return null;
            layers.add(new Layer(shape, x - OFF, y - OFF, w, h, turn, rgb(code, at + 12), look));
        }
        return new Design(pattern, rgb(code, 4), rgb(code, 10), code.charAt(16) - '0', frame, under, rgb(code, 18), layers);
    }

    private static int number(String s, int at, int len) {
        return Integer.parseInt(s.substring(at, at + len), 36);
    }

    private static int rgb(String s, int at) {
        return Integer.parseInt(s.substring(at, at + 6), 16);
    }

    // ───────────── the drawing: integer steps only, the same as js/capedesign2.js ─────────────

    private static int div(int a, int b) {
        return Math.floorDiv(a, b);
    }

    private static int mod(int a, int b) {
        return Math.floorMod(a, b);
    }

    private static int clamp(int v) {
        return v < 0 ? 0 : Math.min(v, 255);
    }

    private static int sin(int deg) {
        int[] t = data().sin;
        int a = mod(deg, 360);
        return a <= 90 ? t[a] : a <= 180 ? t[180 - a] : a <= 270 ? -t[a - 180] : -t[360 - a];
    }

    private static int cos(int deg) {
        return sin(deg + 90);
    }

    /** Looks random, is the same everywhere: 0 … 9972. */
    private static int hash(int a, int b, int k) {
        int n = (mod(a, 512) + 1) * 9282 + (mod(b, 512) + 1) * 6891 + k * 773;
        n = (n ^ n >> 7) % 9973;
        n = n * 2971 + k;
        return (n ^ n >> 9) % 9973;
    }

    /** Soft noise 0 … 255 with hills `u` pixels wide. */
    private static int noise(int i, int j, int u, int k) {
        int a = div(i, u), b = div(j, u), x = i - a * u, y = j - b * u;
        int top = hash(a, b, k) % 256 * (u - x) + hash(a + 1, b, k) % 256 * x;
        int low = hash(a, b + 1, k) % 256 * (u - x) + hash(a + 1, b + 1, k) % 256 * x;
        return div(top * (u - y) + low * y, u * u);
    }

    private static int saw(int v, int u) {
        return Math.abs(mod(v, 2 * u) - u);
    }

    /** How much of the second colour stands at a pixel of the cape: 0 … 255. */
    private static int ground(int kind, int size, int i, int j) {
        int u = UNITS[size - 1];
        switch (kind) {
            case 1:
                return div(j * 255, FH - 1);
            case 2:
                return div(i * 255, FW - 1);
            case 3:
                return div((i + j) * 255, FW + FH - 2);
            case 4: {
                int x = 2 * i - 79, y = 2 * j - 108;
                return 255 - Math.min(255, div((x * x + y * y) * 255, 4 * (30 + 2 * u) * (30 + 2 * u)));
            }
            case 5: {
                int n = RAYS[size - 1], step = 360 / n, x = 2 * i - 79, y = 2 * j - 108;
                for (int k = 0; k < n; k++) if (cos(k * step) * y - sin(k * step) * x >= 0 && cos((k + 1) * step) * y - sin((k + 1) * step) * x < 0) return (k & 1) != 0 ? 255 : 0;
                return 0;
            }
            case 6:
                return odd(div(j, u));
            case 7:
                return odd(div(i, u));
            case 8:
                return i < 40 ? 0 : 255;
            case 9:
                return j < 64 ? 0 : 255;
            case 10:
                return Math.abs(2 * i - 79) < 4 * u ? 255 : 0;
            case 11:
                return i < 40 == j < 64 ? 0 : 255;
            case 12:
                return odd(div(i + j, u));
            case 13:
                return odd(div(i - j + 1280, u));
            case 14:
                return odd(div(i, u) + div(j, u));
            case 15:
                return saw(i, u) * 3 + saw(j, div(u * 3, 2)) * 2 < u * 3 ? 255 : 0;
            case 16:
                return odd(div(j + div(Math.abs(2 * i - 79), 2), u));
            case 17:
                return odd(div(j + saw(i, u), u));
            case 18:
                return odd(div(j + 1280 + div(sin(div(i * 360, u * 4)) * u, 2560), u));
            case 19: {
                int c = Math.max(8, u), row = div(j, c), x = 2 * mod(i + (row & 1) * (c >> 1), c) - c + 1, y = 2 * mod(j, c) - c + 1;
                return (x * x + y * y) * 9 < 4 * c * c ? 255 : 0;
            }
            case 20: {
                int x = 2 * i - 79, y = 2 * j - 108, d = x * x + y * y, k = 0;
                while (4 * (k + 1) * (k + 1) * u * u <= d) k++;
                return odd(k);
            }
            case 21:
                return scatter(i, j, Math.max(6, u), 7);
            case 22: {
                int h = Math.max(4, u >> 1), row = div(j, h), up = mod(j, h), side = mod(i + (row & 1) * h, 2 * h);
                return up == 0 || side == 0 ? 255 : u >= 10 && (up == 1 || side == 1) ? 90 : 0;
            }
            case 23: {
                int row = div(j, u);
                for (int r = row; r <= row + 1; r++) {
                    int x = mod(i + (r & 1) * u, 2 * u) - u, y = j - r * u, d = x * x + y * y;
                    if (d < u * u) return d >= (u - 2) * (u - 2) ? 255 : r == row ? div((u - y) * 90, u) : div((2 * u - (y + u)) * 40, u);
                }
                return 255;
            }
            case 24: {
                int n = noise(i, j, 2 * u, 3) + div(noise(i, j, u, 5), 2);
                return n > 210 ? 255 : n > 165 ? 120 : 0;
            }
            case 25: {
                int x = mod(i, u), y = mod(j, u);
                return x == 0 || y == 0 ? 255 : u >= 10 && (x == 1 || y == 1) ? 80 : 0;
            }
            case 26:
                return ((div(i, u) & 1) != 0 ? 105 : 0) + ((div(j, u) & 1) != 0 ? 105 : 0) + (mod(i, 2 * u) == div(u, 2) || mod(j, 2 * u) == div(u, 2) ? 45 : 0);
            case 27:
                return Math.abs(i * 128 - j * 80) < u * 72 || Math.abs((79 - i) * 128 - j * 80) < u * 72 ? 255 : 0;
            case 28:
                return Math.abs(2 * i - 79) < 2 * u || Math.abs(2 * j - 88) < 2 * u ? 255 : 0;
            case 29: {
                int c = 2 * u, tall = 26 + hash(div(i, c), 1, 11) % 34 + 2 * u;
                int up = tall - div(saw(i + (c >> 1), c >> 1) * tall, c) - (FH - 1 - j) - div(noise(i, j, 6, 13), 32);
                return up > 14 ? 255 : up > 0 ? 130 : 0;
            }
            case 30: {
                int c = Math.max(8, u), tall = 12 + hash(div(i, c), 2, 17) % 58, x = 2 * mod(i, c) - c + 1;
                return j * 2 < tall * 2 - div(x * x, c) || j < 8 ? 255 : 0;
            }
            case 31: {
                int n = hash(div(i, u), div(j, u), 23) % 100;
                return n < 30 ? 255 : n < 50 ? 120 : 0;
            }
            case 32: {
                int n = noise(i, j, 24, 29) + noise(i, j, 11, 31);
                return Math.max(clamp(div((n - 200) * 3, 2)), scatter(i, j, Math.max(6, u), 37));
            }
            case 33: {
                int c = Math.max(6, u), row = div(j, c), x = 2 * mod(i + (row & 1) * (c >> 1), c) - c + 1, y = 2 * mod(j, c) - c + 1, r = div(c * (j + 12), 118);
                return x * x + y * y < r * r ? 255 : 0;
            }
            default:
                return 0;
        }
    }

    private static int odd(int n) {
        return (n & 1) != 0 ? 255 : 0;
    }

    /** One star in most of the cells: a point, a plus or a little diamond. */
    private static int scatter(int i, int j, int c, int k) {
        int n = hash(div(i, c), div(j, c), k);
        if (n % 10 < 4) return 0;
        int r = n % 7 == 0 ? 2 : n % 3 == 0 ? 1 : 0, room = c - 2 * r;
        int d = Math.abs(mod(i, c) - r - div(n, 10) % room) + Math.abs(mod(j, c) - r - div(n, 97) % room);
        return d > r ? 0 : d == 0 ? 255 : 170;
    }

    /** Is a pixel of the outside on the frame? */
    private static boolean framed(int kind, int i, int j) {
        int low = FH - 1 - j, side = Math.min(i, FW - 1 - i), top = Math.min(j, low), e = Math.min(side, top);
        switch (kind) {
            case 1:
                return e >= 4 && e < 8 || j >= 108 && j < 112 && i >= 16 && i < 64;
            case 2:
                return e >= 3 && e < 5;
            case 3:
                return e >= 2 && e < 4 || e >= 6 && e < 9;
            case 4:
                return e < 7;
            case 5:
                return e >= 3 && e < 7 && side < 24 && top < 24;
            case 6:
                return e >= 4 && e < 6 && (top >= 4 && top < 6 ? mod(i, 8) < 5 : mod(j, 8) < 5);
            case 7: {
                boolean row = top < 10;
                int x = row ? 2 * (i % 10) - 9 : 2 * side - 9, y = row ? 2 * top - 9 : 2 * ((j - 10) % 12) - 11;
                return (row || side < 10) && x * x + y * y <= 34;
            }
            case 8:
                return low < 16 && low != 3 && low != 12;
            case 9:
                return low < 8 + div(saw(i, 8) * 9, 8);
            case 10:
                return j < 12 && j != 9;
            case 11:
                return low < 14 + div(sin(i * 18) * 4, 1024);
            default:
                return false;
        }
    }

    /** Cloth over everything: a little grain, soft folds that open downwards, light at the top, shade at the bottom. */
    private static int light(int i, int j) {
        int a = i >> 1, b = j >> 1, grain = (a * 7 + b * 13 + a * b * 3) % 5 - 2, fold = saw(i + (j >> 4), 10) - 5;
        return grain * 2 + div(fold * (j + 24), 90) + (j < 4 ? 9 : 0) - (j >= 96 ? j - 96 >> 2 : 0);
    }

    private static int mix(int a, int b, int t) {
        int out = 0;
        for (int s = 16; s >= 0; s -= 8) out |= ((a >> s & 255) * (255 - t) + (b >> s & 255) * t + 127) / 255 << s;
        return out;
    }

    private static int lit(int c, int by) {
        return clamp((c >> 16 & 255) + by) << 16 | clamp((c >> 8 & 255) + by) << 8 | clamp((c & 255) + by);
    }

    /** Lays one layer over the outside of the cape. */
    private static void lay(int[] c, Layer l) {
        byte[] m = data().shapes.get(l.shape);
        int co = cos(l.turn), si = sin(l.turn), reach = (l.w + l.h >> 1) + 8;
        byte[] cover = new byte[FW * FH]; // how much of each pixel the shape covers: 0 … 16
        int x0 = FW, x1 = -1, y0 = Math.max(0, l.y - reach), y1 = Math.min(FH - 1, l.y + reach);
        for (int other = 0; other < (l.mirror() ? 2 : 1); other++) {
            int mid = other == 1 ? FW - l.x : l.x, from = Math.max(0, mid - reach), to = Math.min(FW - 1, mid + reach);
            x0 = Math.min(x0, from);
            x1 = Math.max(x1, to);
            for (int j = y0; j <= y1; j++) {
                for (int i = from; i <= to; i++) {
                    int n = 0;
                    for (int sy = 1; sy < 8; sy += 2) {
                        int dy = 8 * (j - l.y) + sy;
                        for (int sx = 1; sx < 8; sx += 2) {
                            int dx = other == 1 ? 8 * (FW - 1 - i - l.x) + 8 - sx : 8 * (i - l.x) + sx;
                            int u = div((dx * co + dy * si) * 3, 512 * l.w) + 24, v = div((dy * co - dx * si) * 3, 512 * l.h) + 24;
                            if (u < 0 || u >= MASK || v < 0 || v >= MASK) continue;
                            if (l.flipX()) u = MASK - 1 - u;
                            if (l.flipY()) v = MASK - 1 - v;
                            n += m[v * MASK + u];
                        }
                    }
                    int o = j * FW + i;
                    if (n > cover[o]) cover[o] = (byte) n;
                }
            }
        }
        int bright = mix(l.color, WHITE, 95), dark = mix(l.color, BLACK, 85), op = l.opacity(), edge = l.edge();
        for (int j = y0; j <= y1; j++) {
            for (int i = x0; i <= x1; i++) {
                int o = j * FW + i, a = cover[o];
                if (edge != 0 && a < 16) {
                    int sum = 0, most = 0, r = edge == EDGE_GLOW ? 5 : 2, round = edge == EDGE_GLOW ? 25 : 5;
                    for (int y = -r; y <= r; y++) {
                        for (int x = -r; x <= r; x++) {
                            if (x * x + y * y > round) continue;
                            int v = at(cover, i + x, j + y);
                            sum += v;
                            most = Math.max(most, v);
                        }
                    }
                    if (edge == EDGE_GLOW) {
                        if (sum > 0) c[o] = mix(c[o], l.color, Math.min(170, sum / 4) * op / 255);
                    } else if (most > 0) c[o] = mix(c[o], edge == EDGE_DARK ? OUTLINE : PALE, most * 225 / 16 * op / 255);
                }
                if (a == 0) continue;
                int col = l.color;
                if (l.relief()) col = at(cover, i - 2, j) < 8 || at(cover, i, j - 2) < 8 ? bright : at(cover, i + 2, j) < 8 || at(cover, i, j + 2) < 8 ? dark : col;
                c[o] = mix(c[o], col, a * op / 16);
            }
        }
    }

    private static int at(byte[] cover, int i, int j) {
        return i < 0 || j < 0 || i >= FW || j >= FH ? 0 : cover[j * FW + i];
    }

    /** The outside of the cape, 80 × 128 colours. */
    private static int[] face(Design d) {
        int[] c = new int[FW * FH];
        for (int j = 0; j < FH; j++) for (int i = 0; i < FW; i++) c[j * FW + i] = mix(d.base, d.accent, ground(d.pattern, d.size, i, j));
        if (d.frameUnder) trim(c, d);
        for (Layer l : d.layers) lay(c, l);
        if (!d.frameUnder) trim(c, d);
        for (int j = 0; j < FH; j++) for (int i = 0; i < FW; i++) c[j * FW + i] = lit(c[j * FW + i], light(i, j));
        return c;
    }

    private static void trim(int[] c, Design d) {
        if (d.frame != 0) for (int j = 0; j < FH; j++) for (int i = 0; i < FW; i++) if (framed(d.frame, i, j)) c[j * FW + i] = d.frameColor;
    }

    private static int cloth(Design d, int i, int j) {
        return lit(mix(d.base, d.accent, ground(d.pattern, d.size, i, j)), light(i, j));
    }

    /** The cape texture of a design: RGBA (as 0–255 ints), 512×256, rows from the top. */
    static int[] pixels(Design d) {
        int[] out = new int[W * H * 4], front = face(d);
        int edge = d.frame == 0 ? mix(d.base, BLACK, 80) : d.frameColor;
        for (int y = 0; y < 176; y++) {
            for (int x = 0; x < 368; x++) {
                int c;
                if (x >= 8 && x < 88 && y >= 8 && y < 136) c = front[(y - 8) * FW + x - 8]; // outside
                else if (x >= 96 && x < 176 && y >= 8 && y < 136) c = mix(cloth(d, x - 96, y - 8), BLACK, 110); // inside
                else if ((x < 8 || x >= 88 && x < 96) && y >= 8 && y < 136) c = edge; // the sides
                else if (y < 8 && x >= 8 && x < 168) c = edge; // top and bottom
                else if (x >= 176) c = cloth(d, (x - 176) % FW, y % FH); // elytra
                else continue;
                int o = (y * W + x) * 4;
                out[o] = c >> 16 & 255;
                out[o + 1] = c >> 8 & 255;
                out[o + 2] = c & 255;
                out[o + 3] = 255;
            }
        }
        return out;
    }

    // ───────────── capedesign2.json ─────────────

    private static Data data() {
        Data d = data;
        if (d == null) {
            synchronized (CapeDesign2.class) {
                if (data == null) data = load();
                d = data;
            }
        }
        return d;
    }

    private static Data load() {
        try (InputStream in = CapeDesign2.class.getResourceAsStream(FILE)) {
            if (in == null) throw new IllegalStateException("brak " + FILE);
            JsonObject root = Json.parse(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject();
            List<byte[]> shapes = new ArrayList<>();
            for (JsonElement e : root.getAsJsonArray("shapes")) {
                String hex = e.getAsJsonObject().get("mask").getAsString();
                byte[] m = new byte[MASK * MASK];
                for (int k = 0; k < m.length; k++) m[k] = (byte) (Character.digit(hex.charAt(k >> 2), 16) >> 3 - (k & 3) & 1);
                shapes.add(m);
            }
            JsonArray sine = root.getAsJsonArray("sin");
            int[] sin = new int[91];
            for (int k = 0; k < 91; k++) sin[k] = sine.get(k).getAsInt();
            return new Data(root.getAsJsonArray("patterns").size(), root.getAsJsonArray("frames").size(), shapes, sin, root.get("maxLayers").getAsInt());
        } catch (Exception e) {
            Log.warn("Nie udało się wczytać kreatora peleryn (capedesign2.json)", e);
            return new Data(0, 0, List.of(), new int[91], 0);
        }
    }
}
