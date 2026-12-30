package pl.hammershop.client.core;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.CRC32;
import java.util.zip.Deflater;

/**
 * Kreator peleryny (Hammer+): a designed cape is a short code – pattern, two colours, an emblem, its colour and a trim,
 * e.g. "stripes-1b2a4a-ffbd78-hammer-ffd166-gold" – not a picture. The launcher (js/capedesign.js) and this class draw
 * the same pixels from it with the same integer steps (a fixture of pixel hashes – capedesign-fixture.json in the
 * tests – keeps them equal), so other players see a design without any picture being sent around. The patterns,
 * emblem masks and trims come from assets/hammerclient/capedesign.json (tools/gen_capedesign.py).
 *
 * The texture is the Minecraft cape layout at twice the usual size (128×64): the outside (what others see from behind)
 * is 20×32 pixels at (2, 2), the inside at (24, 2), the edges around them and the elytra part at (44, 0).
 *
 * Since 30 December the launcher makes capes of layers ({@link CapeDesign2}); a code of this first kind goes on working.
 */
public final class CapeDesign {
    public static final int W = 128;
    public static final int H = 64;
    /** The cape id of a design inside the client: "design/" + its code – the texture is hammerclient:textures/capes/design/&lt;code&gt;.png. */
    public static final String PREFIX = "design/";
    private static final String FILE = "/assets/hammerclient/capedesign.json";
    private static final int FW = 20;
    private static final int FH = 32;
    private static final int EX = 4;
    private static final int EY = 8;
    private static final int MAX_CODE = 64;
    private static final Pattern CODE = Pattern.compile("([a-z]+)-([0-9a-f]{6})-([0-9a-f]{6})-([a-z]+)-([0-9a-f]{6})-([a-z]+)");
    private static final int[] BLACK = {0, 0, 0};
    private static final int[] WHITE = {255, 255, 255};
    private static final int[] OUTLINE = {10, 7, 5};

    /** A parsed design (colours as {r, g, b}). */
    public record Design(String code, String pattern, int[] base, int[] accent, String emblem, int[] emblemColor, String trim) {
    }

    private record Data(List<String> patterns, Map<String, boolean[][]> emblems, Map<String, int[]> trims) {
    }

    private static volatile Data data;

    private CapeDesign() {
    }

    /** The design of a code, or null when it is not a valid one. */
    public static Design parse(String code) {
        if (code == null || code.length() > MAX_CODE) return null;
        Matcher m = CODE.matcher(code);
        if (!m.matches()) return null;
        Data d = data();
        String pattern = m.group(1);
        String emblem = m.group(4);
        String trim = m.group(6);
        if (!d.patterns.contains(pattern) || !d.emblems.containsKey(emblem) || !d.trims.containsKey(trim)) return null;
        return new Design(code, pattern, rgb(m.group(2)), rgb(m.group(3)), emblem, rgb(m.group(5)), trim);
    }

    /** Is this a valid design code – of this first Kreator or of the one with layers ({@link CapeDesign2})? */
    public static boolean valid(String code) {
        return parse(code) != null || CapeDesign2.parse(code) != null;
    }

    /** The texture of a design code as a PNG file, or null for an invalid one. (A cape of many layers takes some milliseconds.) */
    public static byte[] picture(String code) {
        Design d = parse(code);
        if (d != null) return png(pixels(d), W, H);
        CapeDesign2.Design two = CapeDesign2.parse(code);
        return two == null ? null : png(CapeDesign2.pixels(two), CapeDesign2.W, CapeDesign2.H);
    }

    private static final byte[] NONE = {};
    private static final Map<String, byte[]> DRAWN = new java.util.concurrent.ConcurrentHashMap<>();
    private static final java.util.Set<String> DRAWING = java.util.concurrent.ConcurrentHashMap.newKeySet();
    private static java.util.concurrent.ExecutorService painter;

    /**
     * The same, drawn beside the game so no frame waits for it: null while it is on its way (ask again in the next frame), an empty
     * array when there is no picture; handed out once.
     */
    public static synchronized byte[] drawn(String code) {
        byte[] done = DRAWN.remove(code);
        if (done != null) return done;
        if (DRAWING.add(code)) {
            if (painter == null) painter = java.util.concurrent.Executors.newSingleThreadExecutor(r -> {
                Thread t = new Thread(r, "Hammer-Peleryny");
                t.setDaemon(true);
                t.setPriority(Thread.MIN_PRIORITY + 1);
                return t;
            });
            painter.execute(() -> {
                byte[] png = null;
                try {
                    png = picture(code);
                } catch (RuntimeException e) {
                    Log.warn("Nie udało się narysować peleryny z kreatora", e);
                }
                DRAWN.put(code, png == null ? NONE : png);
                DRAWING.remove(code);
            });
        }
        return null;
    }

    private static int[] rgb(String hex) {
        int v = Integer.parseInt(hex, 16);
        return new int[] {(v >> 16) & 255, (v >> 8) & 255, v & 255};
    }

    // ───────────── the drawing: integer steps only, the same as js/capedesign.js ─────────────

    private static int clamp(int v) {
        return v < 0 ? 0 : Math.min(v, 255);
    }

    /** a + (b − a)·t/255, rounded the same way everywhere. */
    private static int[] mix(int[] a, int[] b, int t) {
        int[] c = new int[3];
        for (int k = 0; k < 3; k++) c[k] = (a[k] * (255 - t) + b[k] * t + 127) / 255;
        return c;
    }

    private static int[] pattern(Design d, int i, int j) {
        int[] a = d.base;
        int[] b = d.accent;
        switch (d.pattern) {
            case "gradient":
                return mix(a, b, (j * 255) / (FH - 1));
            case "stripes":
                return ((j >> 2) & 1) != 0 ? b : a;
            case "vstripes":
                return ((i >> 2) & 1) != 0 ? b : a;
            case "split":
                return i < FW / 2 ? a : b;
            case "diagonal":
                return (((i + j) >> 2) & 1) != 0 ? b : a;
            case "checker":
                return (((i >> 2) + (j >> 2)) & 1) != 0 ? b : a;
            case "chevron":
                return (((j + (Math.abs(2 * i - (FW - 1)) >> 1)) >> 2) & 1) != 0 ? b : a;
            case "dots":
                return i % 5 >= 2 && i % 5 <= 3 && j % 5 >= 2 && j % 5 <= 3 ? b : a;
            case "stars": {
                int n = (i + 1) * 92821 + (j + 1) * 68917;
                n = ((n ^ (n >> 7)) % 9973) * 2971;
                int s = (n ^ (n >> 9)) % 101;
                return s < 6 ? b : s < 9 ? mix(a, b, 110) : a;
            }
            default:
                return a;
        }
    }

    /** Cloth: a little grain, a lighter top row and a darker bottom. */
    private static int[] cloth(int[] c, int i, int j) {
        int v = (((i * 7 + j * 13 + i * j * 3) % 5) - 2) * 3 + (j == 0 ? 8 : 0) - (j >= 24 ? (j - 24) * 2 : 0);
        return new int[] {clamp(c[0] + v), clamp(c[1] + v), clamp(c[2] + v)};
    }

    private static int[] trimColor(Design d, Data data) {
        if ("none".equals(d.trim)) return null;
        if ("accent".equals(d.trim)) return d.accent;
        return data.trims.get(d.trim);
    }

    private static boolean onTrim(int i, int j) {
        return ((i == 1 || i == FW - 2) && j >= 1 && j <= FH - 2) || ((j == 1 || j == FH - 2) && i >= 1 && i <= FW - 2) || (j == 27 && i >= 4 && i <= 15);
    }

    private static boolean filled(boolean[][] mask, int x, int y) {
        return x >= EX && x < EX + 11 && y >= EY && y < EY + 12 && mask[y - EY][x - EX];
    }

    /** One pixel of the outside of the cape. */
    private static int[] face(Design d, boolean[][] mask, int[] trim, int i, int j) {
        int[] c = cloth(pattern(d, i, j), i, j);
        if (trim != null && onTrim(i, j)) c = cloth(trim, i, j);
        if (mask == null) return c;
        if (filled(mask, i, j)) {
            if (!filled(mask, i, j - 1) || !filled(mask, i - 1, j)) return mix(d.emblemColor, WHITE, 100);
            if (!filled(mask, i, j + 1) || !filled(mask, i + 1, j)) return mix(d.emblemColor, BLACK, 90);
            return d.emblemColor;
        }
        for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) if (filled(mask, i + dx, j + dy)) return mix(c, OUTLINE, 190);
        int n = 0;
        for (int dy = -2; dy <= 2; dy++) for (int dx = -2; dx <= 2; dx++) if (filled(mask, i + dx, j + dy)) n++;
        return n > 0 ? mix(c, d.emblemColor, Math.min(n * 12, 120)) : c;
    }

    /** The cape texture of a design: RGBA bytes (as 0–255 ints), 128×64, rows from the top. */
    public static int[] pixels(Design d) {
        Data data = data();
        int[] out = new int[W * H * 4];
        boolean[][] mask = data.emblems.get(d.emblem);
        int[] trim = trimColor(d, data);
        int[] edge = trim != null ? trim : mix(d.base, BLACK, 80);
        for (int y = 0; y < H; y++) {
            for (int x = 0; x < W; x++) {
                int[] c;
                if (x >= 2 && x < 22 && y >= 2 && y < 34) c = face(d, mask, trim, x - 2, y - 2);
                else if (x >= 24 && x < 44 && y >= 2 && y < 34) c = mix(cloth(pattern(d, x - 24, y - 2), x - 24, y - 2), BLACK, 110);
                else if ((x < 2 || (x >= 22 && x < 24)) && y >= 2 && y < 34) c = edge;
                else if (y < 2 && x >= 2 && x < 42) c = edge;
                else if (x >= 44 && x < 92 && y < 44) c = cloth(pattern(d, (x - 44) % FW, y % FH), (x - 44) % FW, y % FH);
                else continue;
                int o = (y * W + x) * 4;
                out[o] = c[0];
                out[o + 1] = c[1];
                out[o + 2] = c[2];
                out[o + 3] = 255;
            }
        }
        return out;
    }

    /** FNV-1a over the pixels, as 8 hex digits – what the fixture compares with the launcher's. */
    public static String hash(int[] px) {
        int h = 0x811c9dc5;
        for (int v : px) h = (h ^ v) * 0x01000193;
        return String.format("%08x", h);
    }

    /** A picture as a PNG file (RGBA, 8 bits) – for the game's image loader. */
    static byte[] png(int[] px, int w, int h) {
        byte[] raw = new byte[h * (w * 4 + 1)];
        int k = 0;
        for (int y = 0; y < h; y++) {
            raw[k++] = 0; // no filter
            for (int x = 0; x < w * 4; x++) raw[k++] = (byte) px[y * w * 4 + x];
        }
        Deflater deflater = new Deflater(Deflater.BEST_SPEED);
        deflater.setInput(raw);
        deflater.finish();
        ByteArrayOutputStream z = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        while (!deflater.finished()) z.write(buf, 0, deflater.deflate(buf));
        deflater.end();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.writeBytes(new byte[] {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'});
        byte[] header = new byte[13];
        putInt(header, 0, w);
        putInt(header, 4, h);
        header[8] = 8; // bits per channel
        header[9] = 6; // RGBA
        chunk(out, "IHDR", header);
        chunk(out, "IDAT", z.toByteArray());
        chunk(out, "IEND", new byte[0]);
        return out.toByteArray();
    }

    private static void putInt(byte[] b, int at, int v) {
        b[at] = (byte) (v >>> 24);
        b[at + 1] = (byte) (v >>> 16);
        b[at + 2] = (byte) (v >>> 8);
        b[at + 3] = (byte) v;
    }

    private static void chunk(ByteArrayOutputStream out, String type, byte[] body) {
        byte[] len = new byte[4];
        putInt(len, 0, body.length);
        out.writeBytes(len);
        byte[] t = type.getBytes(StandardCharsets.US_ASCII);
        out.writeBytes(t);
        out.writeBytes(body);
        CRC32 crc = new CRC32();
        crc.update(t);
        crc.update(body);
        byte[] c = new byte[4];
        putInt(c, 0, (int) crc.getValue());
        out.writeBytes(c);
    }

    // ───────────── capedesign.json ─────────────

    private static Data data() {
        Data d = data;
        if (d == null) {
            synchronized (CapeDesign.class) {
                if (data == null) data = load();
                d = data;
            }
        }
        return d;
    }

    private static Data load() {
        try (InputStream in = CapeDesign.class.getResourceAsStream(FILE)) {
            if (in == null) throw new IllegalStateException("brak " + FILE);
            return read(pl.hammershop.client.core.Json.parse(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject());
        } catch (Exception e) {
            Log.warn("Nie udało się wczytać kreatora peleryn (capedesign.json)", e);
            return new Data(List.of(), Map.of(), Map.of());
        }
    }

    static Data read(JsonObject root) {
        List<String> patterns = new ArrayList<>();
        for (JsonElement e : root.getAsJsonArray("patterns")) patterns.add(e.getAsJsonObject().get("id").getAsString());
        Map<String, boolean[][]> emblems = new LinkedHashMap<>();
        for (JsonElement e : root.getAsJsonArray("emblems")) {
            JsonObject o = e.getAsJsonObject();
            boolean[][] mask = null;
            if (o.get("mask") instanceof JsonArray rows) {
                mask = new boolean[12][11];
                for (int y = 0; y < 12 && y < rows.size(); y++) {
                    String row = rows.get(y).getAsString();
                    for (int x = 0; x < 11 && x < row.length(); x++) mask[y][x] = row.charAt(x) == '#';
                }
            }
            emblems.put(o.get("id").getAsString(), mask);
        }
        Map<String, int[]> trims = new LinkedHashMap<>();
        for (JsonElement e : root.getAsJsonArray("trims")) {
            JsonObject o = e.getAsJsonObject();
            int[] color = null;
            if (o.get("color") instanceof JsonArray c && c.size() == 3) color = new int[] {c.get(0).getAsInt(), c.get(1).getAsInt(), c.get(2).getAsInt()};
            trims.put(o.get("id").getAsString(), color);
        }
        return new Data(List.copyOf(patterns), emblems, trims);
    }
}
