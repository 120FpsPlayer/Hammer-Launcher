package pl.hammershop.client.core;

import java.util.zip.DataFormatException;
import java.util.zip.Inflater;

/**
 * A small, strict PNG reader for the pictures our own launcher writes (8-bit RGB / RGBA, not interlaced) – so a cover
 * can be read away from the render thread and without the game's image classes, the same on every version. Anything
 * else is answered with null.
 */
public final class MiniPng {
    /** Pixels as 0xAARRGGBB, row by row. */
    public record Picture(int[] argb, int width, int height) {
    }

    private static final long SIGNATURE = 0x89504E470D0A1A0AL;

    private MiniPng() {
    }

    public static Picture read(byte[] b, int maxSide) {
        try {
            return b == null ? null : decode(b, maxSide);
        } catch (IndexOutOfBoundsException | DataFormatException e) {
            return null; // cut off or damaged
        }
    }

    private static int int4(byte[] b, int at) {
        return (b[at] & 0xFF) << 24 | (b[at + 1] & 0xFF) << 16 | (b[at + 2] & 0xFF) << 8 | b[at + 3] & 0xFF;
    }

    private static Picture decode(byte[] b, int maxSide) throws DataFormatException {
        if (b.length < 45 || ((long) int4(b, 0) << 32 | int4(b, 4) & 0xFFFFFFFFL) != SIGNATURE) return null;
        if (int4(b, 8) != 13 || int4(b, 12) != 0x49484452) return null; // IHDR
        int w = int4(b, 16), h = int4(b, 20), type = b[25];
        if (w < 1 || h < 1 || w > maxSide || h > maxSide || b[24] != 8 || (type != 2 && type != 6) || b[28] != 0) return null;
        int bpp = type == 6 ? 4 : 3, stride = w * bpp + 1;
        byte[] raw = new byte[stride * h];
        int filled = 0;
        Inflater inflater = new Inflater();
        try {
            int at = 33;
            while (at + 12 <= b.length && filled < raw.length) {
                int length = int4(b, at), name = int4(b, at + 4);
                if (length < 0 || length > b.length - at - 12) return null;
                if (name == 0x49454E44) break; // IEND
                if (name == 0x49444154) { // IDAT
                    inflater.setInput(b, at + 8, length);
                    while (!inflater.needsInput() && !inflater.finished() && filled < raw.length) {
                        int n = inflater.inflate(raw, filled, raw.length - filled);
                        if (n == 0 && inflater.needsDictionary()) return null;
                        filled += n;
                    }
                }
                at += length + 12;
            }
        } finally {
            inflater.end();
        }
        if (filled < raw.length) return null;
        return new Picture(pixels(raw, w, h, bpp, stride), w, h);
    }

    /** Undoes the filters of the rows and packs the pixels. */
    private static int[] pixels(byte[] raw, int w, int h, int bpp, int stride) {
        int[] out = new int[w * h];
        for (int y = 0; y < h; y++) {
            int row = y * stride + 1, up = row - stride, filter = raw[row - 1];
            for (int i = 0; i < w * bpp; i++) {
                int left = i >= bpp ? raw[row + i - bpp] & 0xFF : 0;
                int above = y > 0 ? raw[up + i] & 0xFF : 0;
                int corner = i >= bpp && y > 0 ? raw[up + i - bpp] & 0xFF : 0;
                int add = switch (filter) {
                    case 0 -> 0;
                    case 1 -> left;
                    case 2 -> above;
                    case 3 -> (left + above) / 2;
                    case 4 -> paeth(left, above, corner);
                    default -> throw new IndexOutOfBoundsException("filter " + filter);
                };
                raw[row + i] += (byte) add;
            }
            for (int x = 0; x < w; x++) {
                int p = row + x * bpp;
                out[y * w + x] = (bpp == 4 ? (raw[p + 3] & 0xFF) << 24 : 0xFF000000) | (raw[p] & 0xFF) << 16 | (raw[p + 1] & 0xFF) << 8 | raw[p + 2] & 0xFF;
            }
        }
        return out;
    }

    private static int paeth(int a, int b, int c) {
        int p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
    }
}
