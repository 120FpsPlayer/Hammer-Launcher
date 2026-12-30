package pl.hammershop.client.core;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.ui.Font;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * „Imię zwierzaka”: the words a player gave their pet, over the pet ({@link Forge.Mark#name}, in the colour {@link
 * Forge.Mark#tint} – bought and set in the launcher, others' come from the website with their look, both checked for bad words
 * there). Letters of our own font with a dark edge, turned to the camera; the version layer (PetRenderer)
 * hands them to the game with the pet itself – so a wall hides them as it hides the pet, F1 hides them, and nothing of it
 * goes to the game's server.
 */
public final class PetNames {
    /** Blocks from the bottom of the letters to their top (the game's own name tag: 0.2) and between the pet and its name. */
    static final float HEIGHT = 0.23f, AIR = 0.1f;
    /** Further than this (blocks) nobody reads it: it fades out on the way there. */
    public static final double RANGE = 22;
    private static final double FADE = 5;
    /** How far in front of their edge the letters lie (the game paints see-through sides from the furthest). */
    private static final float NEAR = 0.006f;
    /** How thick the edge of the letters is. */
    private static final float EDGE = 0.019f;

    /** A name laid out: quads of {@link Cosmetics#STRIDE} numbers a corner, x to the right and y up from the middle of its lower edge. */
    public record Tag(String texture, float[] letters, float[] edge, float width) {
    }

    private static final Map<String, Tag> TAGS = new HashMap<>();

    private PetNames() {
    }

    /** The words over this pet now, or null: none given, others' switched off, or it would say the nick streamer mode hides. */
    public static String of(Forge.Mark mark, boolean self) {
        if (mark == null || mark.name() == null) return null;
        if (!self && Modules.emotes != null && !Modules.emotes.petNames()) return null;
        return secret(mark.name(), Hammer.streamer() != null && Hammer.streamer().hideNick() ? Hammer.platform().game().playerName() : null) ? null : mark.name();
    }

    /** Would these words give away a nick that is hidden now (null: none is)? */
    static boolean secret(String words, String nick) {
        return nick != null && nick.length() > 2 && plain(words).contains(plain(nick));
    }

    private static String plain(String s) {
        return s.toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}]", "");
    }

    /** The name laid out – made once, then kept (only on the render thread). */
    public static Tag tag(String words, String font) {
        if (TAGS.size() > 200) TAGS.clear();
        return TAGS.computeIfAbsent(font == null ? words : font + '\n' + words, k -> lay(words, Font.forge(font)));
    }

    /** How solid it is that far away (blocks): 1 near, 0 from {@link #RANGE} on. */
    public static float solid(double away) {
        return (float) Math.max(0, Math.min(1, (RANGE - away) / FADE));
    }

    /** How high over the pet's place its name stands (blocks). */
    public static float over(Cosmetics.Item pet) {
        return -pet.top + AIR;
    }

    /** The letters' colour: the picked one, light enough to read on the dark edge – white without one. */
    public static int ink(int tint) {
        return tint < 0 ? 0xFFFFFF : mix(tint, 0xFFFFFF, 0.42f);
    }

    /** The edge round them: nearly black, with a little of the colour. */
    public static int rim(int tint) {
        return tint < 0 ? 0x14100F : mix(tint, 0x000000, 0.86f);
    }

    static int mix(int a, int b, float t) {
        int r = Math.round((a >> 16 & 255) * (1 - t) + (b >> 16 & 255) * t), g = Math.round((a >> 8 & 255) * (1 - t) + (b >> 8 & 255) * t), l = Math.round((a & 255) * (1 - t) + (b & 255) * t);
        return r << 16 | g << 8 | l;
    }

    /**
     * The matrix (column after column) that stands a tag at (x, y, z) from the camera, facing it. yaw, pitch: the camera's,
     * degrees, as the game counts them.
     */
    public static void face(double x, double y, double z, float yaw, float pitch, float[] out) {
        double a = Math.toRadians(yaw), b = Math.toRadians(pitch);
        // where the camera looks, its right and its up
        float fx = (float) (-Math.sin(a) * Math.cos(b)), fy = (float) -Math.sin(b), fz = (float) (Math.cos(a) * Math.cos(b));
        float rx = (float) -Math.cos(a), rz = (float) -Math.sin(a);
        java.util.Arrays.fill(out, 0, 16, 0);
        out[0] = rx;
        out[2] = rz;
        out[4] = -fy * rz;
        out[5] = rz * fx - rx * fz;
        out[6] = rx * fy;
        out[8] = -fx;
        out[9] = -fy;
        out[10] = -fz;
        out[12] = (float) x;
        out[13] = (float) y;
        out[14] = (float) z;
        out[15] = 1;
    }

    private static Tag lay(String words, Font.Atlas a) {
        float k = HEIGHT / (a.ascent + a.descent), wide = a.width(words) * k, pen = -wide / 2;
        int n = 0;
        for (int i = 0; i < words.length(); i++) if (a.glyph(words.charAt(i))[2] > 0) n++;
        float[] letters = new float[n * 4 * Cosmetics.STRIDE], edge = new float[n * 8 * 4 * Cosmetics.STRIDE];
        int l = 0, e = 0;
        for (int i = 0; i < words.length(); i++) {
            float[] g = a.glyph(words.charAt(i));
            if (g[2] > 0) {
                float x0 = pen + g[4] * k, x1 = x0 + g[2] * k, y1 = HEIGHT - g[5] * k, y0 = y1 - g[3] * k;
                float u0 = g[0] / a.texW, u1 = (g[0] + g[2]) / a.texW, v0 = g[1] / a.texH, v1 = (g[1] + g[3]) / a.texH;
                l = quad(letters, l, x0, y0, x1, y1, NEAR, u0, v0, u1, v1);
                for (int side = 0; side < 8; side++) {
                    float dx = (float) Math.cos(side * Math.PI / 4) * EDGE, dy = (float) Math.sin(side * Math.PI / 4) * EDGE;
                    e = quad(edge, e, x0 + dx, y0 + dy, x1 + dx, y1 + dy, 0, u0, v0, u1, v1);
                }
            }
            pen += g[6] * k;
        }
        return new Tag(a.texture, letters, edge, wide);
    }

    static int quad(float[] out, int at, float x0, float y0, float x1, float y1, float z, float u0, float v0, float u1, float v1) {
        for (int j = 0; j < 4; j++, at += Cosmetics.STRIDE) {
            boolean right = j == 1 || j == 2, up = j > 1;
            out[at] = right ? x1 : x0;
            out[at + 1] = up ? y1 : y0;
            out[at + 2] = z;
            out[at + 3] = right ? u1 : u0;
            out[at + 4] = up ? v0 : v1;
            out[at + 7] = 1;
        }
        return at;
    }
}
