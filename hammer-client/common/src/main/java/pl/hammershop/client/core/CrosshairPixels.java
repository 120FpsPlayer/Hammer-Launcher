package pl.hammershop.client.core;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;
import java.util.zip.DataFormatException;
import java.util.zip.Deflater;
import java.util.zip.Inflater;

/**
 * A crosshair drawn by hand (Hammer+): a square grid of pixels around the aim point, each empty or one of
 * {@link #PALETTE}'s colours. Colour 1 is "your crosshair colour" (the module's colour setting, rainbow included), so
 * the same drawing can be recoloured without being redrawn.
 *
 * Stored in the profile as {@link #SIZE}² digits '0'…'8', row by row. Shared as a code anyone can paste:
 * "HX1." + base64url(deflate(the digits as bytes + the ARGB of colour 1)).
 */
public final class CrosshairPixels {
    /** Pixels per side; odd, so one pixel sits exactly on the aim point. */
    public static final int SIZE = 17;
    public static final int CENTER = SIZE / 2;
    /** Index 0 = empty, 1 = the crosshair's own colour (filled in when drawn), then fixed colours. */
    public static final int[] PALETTE = {0, 0, 0xFFFFFFFF, 0xFF000000, 0xFFFF4D4D, 0xFFFFD84A, 0xFF5EE08D, 0xFF4DD9E6, 0xFFFF7EB6};
    public static final String CODE_PREFIX = "HX1.";
    private static final int CODE_MAX = 600;

    private final byte[] cells = new byte[SIZE * SIZE];

    public CrosshairPixels() {
    }

    public CrosshairPixels(CrosshairPixels other) {
        System.arraycopy(other.cells, 0, cells, 0, cells.length);
    }

    public int get(int x, int y) {
        return x < 0 || y < 0 || x >= SIZE || y >= SIZE ? 0 : cells[y * SIZE + x];
    }

    public void set(int x, int y, int value) {
        if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
        cells[y * SIZE + x] = (byte) Math.max(0, Math.min(PALETTE.length - 1, value));
    }

    /** Sets a pixel and its mirror images: 0 = just this one, 1 = left↔right, 2 = all four quarters. */
    public void paint(int x, int y, int value, int mirror) {
        int mx = SIZE - 1 - x;
        int my = SIZE - 1 - y;
        set(x, y, value);
        if (mirror >= 1) set(mx, y, value);
        if (mirror >= 2) {
            set(x, my, value);
            set(mx, my, value);
        }
    }

    public void clear() {
        Arrays.fill(cells, (byte) 0);
    }

    public boolean empty() {
        for (byte b : cells) if (b != 0) return false;
        return true;
    }

    @Override
    public boolean equals(Object o) {
        return o instanceof CrosshairPixels p && Arrays.equals(cells, p.cells);
    }

    @Override
    public int hashCode() {
        return Arrays.hashCode(cells);
    }

    // ───────────── storage ─────────────

    /** The profile form: SIZE² digits. */
    public String store() {
        StringBuilder sb = new StringBuilder(cells.length);
        for (byte b : cells) sb.append((char) ('0' + b));
        return sb.toString();
    }

    /** From the profile form; anything broken gives an empty drawing. */
    public static CrosshairPixels load(Object stored) {
        CrosshairPixels p = new CrosshairPixels();
        if (stored instanceof String s && s.length() == SIZE * SIZE) {
            for (int i = 0; i < s.length(); i++) {
                int v = s.charAt(i) - '0';
                if (v < 0 || v >= PALETTE.length) {
                    p.clear();
                    break;
                }
                p.cells[i] = (byte) v;
            }
        }
        return p;
    }

    // ───────────── share codes ─────────────

    /** The code to send to a friend: the drawing and the crosshair colour. */
    public String code(int color) {
        byte[] raw = new byte[cells.length + 4];
        System.arraycopy(store().getBytes(StandardCharsets.US_ASCII), 0, raw, 0, cells.length);
        raw[cells.length] = (byte) (color >>> 24);
        raw[cells.length + 1] = (byte) (color >>> 16);
        raw[cells.length + 2] = (byte) (color >>> 8);
        raw[cells.length + 3] = (byte) color;
        Deflater def = new Deflater(Deflater.BEST_COMPRESSION);
        def.setInput(raw);
        def.finish();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[256];
        while (!def.finished()) out.write(buf, 0, def.deflate(buf));
        def.end();
        return CODE_PREFIX + Base64.getUrlEncoder().withoutPadding().encodeToString(out.toByteArray());
    }

    /** A pasted code → { drawing, colour } – null when it is not one of ours (spaces and line breaks are ignored). */
    public static Decoded decode(String text) {
        if (text == null) return null;
        String s = text.replaceAll("\\s+", "");
        if (!s.startsWith(CODE_PREFIX) || s.length() > CODE_MAX) return null;
        byte[] packed;
        try {
            packed = Base64.getUrlDecoder().decode(s.substring(CODE_PREFIX.length()));
        } catch (IllegalArgumentException e) {
            return null;
        }
        byte[] raw = new byte[SIZE * SIZE + 4];
        Inflater inf = new Inflater();
        try {
            inf.setInput(packed);
            int n = 0;
            while (n < raw.length && !inf.finished()) {
                int got = inf.inflate(raw, n, raw.length - n);
                if (got == 0 && (inf.needsInput() || inf.needsDictionary())) break;
                n += got;
            }
            // exactly our length: a longer stream is not ours
            if (n != raw.length) return null;
            if (!inf.finished() && inf.inflate(new byte[1]) > 0) return null;
            if (!inf.finished()) return null;
        } catch (DataFormatException e) {
            return null;
        } finally {
            inf.end();
        }
        CrosshairPixels p = load(new String(raw, 0, SIZE * SIZE, StandardCharsets.US_ASCII));
        if (p.empty()) return null;
        int c = ((raw[SIZE * SIZE] & 0xFF) << 24) | ((raw[SIZE * SIZE + 1] & 0xFF) << 16) | ((raw[SIZE * SIZE + 2] & 0xFF) << 8) | (raw[SIZE * SIZE + 3] & 0xFF);
        return new Decoded(p, c);
    }

    public record Decoded(CrosshairPixels pixels, int color) {
    }

    // ───────────── the ready-made shapes as a starting point ─────────────

    /**
     * One of the crosshair module's shapes ("cross", "plus", "dot", "circle", "square", "chevron", "tee", "diamond")
     * drawn into the grid in colour 1, with the module's size, gap and thickness (in GUI pixels, cut to fit).
     */
    public static CrosshairPixels preset(String style, int size, int gap, int thickness) {
        CrosshairPixels p = new CrosshairPixels();
        int c = CENTER;
        int t = Math.max(1, Math.min(4, thickness));
        int lo = -(t - 1) / 2; // the band of a line t pixels thick around the middle
        int hi = lo + t - 1;
        switch (style) {
            case "dot" -> {
                double r = t * 0.9 + 0.6;
                for (int y = 0; y < SIZE; y++) for (int x = 0; x < SIZE; x++) if (Math.hypot(x - c, y - c) <= r) p.set(x, y, 1);
            }
            case "circle" -> {
                double r = Math.max(2, Math.min(CENTER - 0.5, size));
                for (int y = 0; y < SIZE; y++) for (int x = 0; x < SIZE; x++) if (Math.abs(Math.hypot(x - c, y - c) - r) < 0.5 * t + 0.05) p.set(x, y, 1);
            }
            case "square" -> {
                int s = Math.max(2, Math.min(CENTER, size));
                for (int y = -s; y <= s; y++) for (int x = -s; x <= s; x++) if (Math.max(Math.abs(x), Math.abs(y)) > s - t) p.set(c + x, c + y, 1);
            }
            case "chevron" -> {
                int g = Math.min(gap, CENTER - 2);
                int s = Math.max(2, Math.min(CENTER - g, size));
                for (int i = 0; i <= s; i++) for (int k = lo; k <= hi; k++) {
                    p.set(c - i + k, c + g + i, 1);
                    p.set(c + i + k, c + g + i, 1);
                }
            }
            case "diamond" -> {
                int r = Math.max(2, Math.min(CENTER, size + gap));
                for (int y = -r; y <= r; y++) for (int x = -r; x <= r; x++) {
                    int d = Math.abs(x) + Math.abs(y);
                    if (d <= r && d > r - t) p.set(c + x, c + y, 1);
                }
            }
            default -> {
                boolean plus = style.equals("plus");
                boolean top = !style.equals("tee");
                int g = plus ? 0 : Math.min(gap, CENTER - 2);
                int s = Math.max(1, Math.min(CENTER - g, size));
                for (int i = g + 1; i <= g + s; i++) for (int k = lo; k <= hi; k++) {
                    if (top) p.set(c + k, c - i, 1);
                    p.set(c + k, c + i, 1);
                    p.set(c - i, c + k, 1);
                    p.set(c + i, c + k, 1);
                }
                if (plus) for (int y = lo; y <= hi; y++) for (int x = lo; x <= hi; x++) p.set(c + x, c + y, 1);
            }
        }
        return p;
    }
}
