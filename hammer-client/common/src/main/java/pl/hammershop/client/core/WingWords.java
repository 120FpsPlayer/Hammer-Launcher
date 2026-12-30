package pl.hammershop.client.core;

import pl.hammershop.client.ui.Font;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * „Napis” on a pair of wings („Przekuwanie”; the owner, 30 December: no word is painted on any wings – who wants one adds it in the
 * forge): the whole word on each wing, right way round from behind and from the front. A wing beats in pieces that hang on one
 * another: every letter moves with the piece its middle lies on, whole (30 December: cut at the joint, the bend swallowed a part
 * of it – „KRUK” read „‹RUK”). The launcher shows it with the same numbers (js/forgecolor.js PLACES.wings, js/figure3d.js wingWords).
 */
public final class WingWords {
    /**
     * Where the word goes on a wing that is 30 wide (a smaller wing: everything in proportion): how far out from the back its middle is, how
     * high over the wing's joint, no turn, the longest and the tallest it may be, how far it may be moved out / in and up / down, the usual place.
     */
    static final float[] PLACE = {15.5f, -1.5f, 0, 19, 5.2f, 6, 9, 0};
    private static final float PX = 1 / 16f, WIDE = 30;
    /** How far before the pieces the letters lie: the big wings have bones and plates, the small ones are flat (pixels). */
    private static final float OVER = 1.5f, FLAT = 0.35f;
    private static final int SMALL = 12;
    /** The letters beside a joint stand a little away from it, or a bend towards us would lay them on one another: a part of a letter's width, at most so many pixels. */
    private static final float ASIDE = 0.13f, ASIDE_MOST = 0.6f;
    /** … and seen from behind, where the big wings bend towards us, never less than this. */
    private static final float ASIDE_BEHIND = 0.45f;

    private static final Map<String, ItemMesh.Letters[]> WORDS = new HashMap<>();

    private WingWords() {
    }

    /** The bits of this word by the part of the wings they move with (null where there is none); null: nothing to write. font: its letters, null for the plain ones. */
    public static ItemMesh.Letters[] of(Cosmetics.Item item, Forge.Word word, String font) {
        if (item == null || word == null || word.text().isEmpty() || !Cosmetics.WINGS.equals(item.slot)) return null;
        String key = item.file + ' ' + font + ' ' + word.at() + ' ' + word.text();
        ItemMesh.Letters[] made = WORDS.get(key);
        if (made != null) return made;
        if (WORDS.size() > 256) WORDS.clear();
        WORDS.put(key, made = lay(item, word.text(), word.at(), Font.forge(font)));
        return made;
    }

    /** How wide one wing is, as far as its pieces say (one made of loose blades has none: as wide as they reach). */
    static float width(Cosmetics.Item item) {
        float root = Float.MAX_VALUE, far = 0;
        for (Cosmetics.Part p : item.parts) {
            if (!left(p)) continue;
            root = Math.min(root, at(p));
            float out = 0;
            for (int i = 0; i < p.quads.length; i += Cosmetics.STRIDE) out = Math.max(out, p.quads[i] * 16);
            far = Math.max(far, at(p) + out);
        }
        float w = far - root;
        return w < 8 ? 26 : w;
    }

    /** How far to the side a piece hangs (pixels; a part itself counts in blocks). */
    private static float at(Cosmetics.Part p) {
        return p.px * 16;
    }

    private static boolean left(Cosmetics.Part p) {
        return p.anim == Cosmetics.Anim.FLAP_LEFT || p.anim == Cosmetics.Anim.FOLD_LEFT;
    }

    private static boolean right(Cosmetics.Part p) {
        return p.anim == Cosmetics.Anim.FLAP_RIGHT || p.anim == Cosmetics.Anim.FOLD_RIGHT;
    }

    private static ItemMesh.Letters[] lay(Cosmetics.Item item, String text, Forge.Place at, Font.Atlas a) {
        float size = width(item) / WIDE, k = PLACE[4] / (a.ascent + a.descent) * 1.25f;
        float[] where = ItemMesh.place(PLACE, at, a.width(text) * k);
        k *= where[2] * size;
        ItemMesh.Letters[] out = new ItemMesh.Letters[item.parts.size()];
        for (int side = 1; side >= -1; side -= 2) {
            List<Integer> pieces = new ArrayList<>();
            for (int i = 0; i < item.parts.size(); i++) if (side > 0 ? left(item.parts.get(i)) : right(item.parts.get(i))) pieces.add(i);
            if (pieces.isEmpty()) continue;
            // where each piece begins, counted outwards from the middle of the back
            float[] from = new float[pieces.size()];
            for (int n = 0; n < from.length; n++) from[n] = Math.abs(at(item.parts.get(pieces.get(n))));
            boolean small = item.parts.size() <= SMALL;
            float aside = Math.min(ASIDE_MOST * size, ASIDE * a.width(text) * k / text.length()), behind = small ? aside : Math.max(ASIDE_BEHIND * size, aside);
            for (int n = 0; n < from.length; n++) {
                out[pieces.get(n)] = bit(a, text, k, side, from[0] + where[0] * size, where[1] * size, from, n, behind, aside, item.parts.get(pieces.get(n)), small ? FLAT : OVER);
            }
        }
        return out;
    }

    /** The piece a letter with its middle here moves with. */
    private static int pieceAt(float[] from, float middle) {
        int n = 0;
        for (int i = 1; i < from.length; i++) if (from[i] <= middle) n++;
        return n;
    }

    /** The letters that move with piece n – from both sides. middle: of the word, outwards from the middle of the back; up: over the joint. */
    private static ItemMesh.Letters bit(Font.Atlas a, String text, float k, int side, float middle, float up, float[] from, int n, float behind, float before, Cosmetics.Part piece, float over) {
        List<float[]> quads = new ArrayList<>(), edge = new ArrayList<>();
        float rim = Math.max(0.12f, 0.17f * k * 27);
        for (int face = 1; face >= -1; face -= 2) {
            // seen from behind (face 1) one reads towards -x: a body's space is turned upside down, its left hand is at +x
            float pen = -a.width(text) * k / 2, top = (a.ascent + a.descent) * k / 2, sum = 0;
            for (int i = 0; i < text.length(); i++) {
                float wide = a.glyph(text.charAt(i))[6] * k;
                sum += pieceAt(from, middle - side * face * (pen + wide / 2));
                pen += wide;
            }
            float step = (n - Math.round(sum / text.length())) * (face > 0 ? behind : before); // (away from the word's own piece)
            pen = -a.width(text) * k / 2;
            for (int i = 0; i < text.length(); i++) {
                float[] g = a.glyph(text.charAt(i));
                if (g[2] > 0 && pieceAt(from, middle - side * face * (pen + g[6] * k / 2)) == n) {
                    float p0 = pen + g[4] * k, p1 = p0 + g[2] * k, y1 = top - g[5] * k, y0 = y1 - g[3] * k;
                    float u0 = g[0] / a.texW, u1 = (g[0] + g[2]) / a.texW, v0 = g[1] / a.texH, v1 = (g[1] + g[3]) / a.texH;
                    float x0 = side * (middle - side * face * p0 + step) - at(piece), x1 = side * (middle - side * face * p1 + step) - at(piece);
                    float[] q = new float[4 * Cosmetics.STRIDE];
                    float[][] c = {{x0, y0, u0, v1}, {x1, y0, u1, v1}, {x1, y1, u1, v0}, {x0, y1, u0, v0}};
                    for (int j = 0; j < 4; j++) {
                        int o = j * Cosmetics.STRIDE;
                        q[o] = c[j][0] * PX;
                        q[o + 1] = -(up + c[j][1]) * PX;
                        q[o + 2] = face * over * PX;
                        q[o + 3] = c[j][2];
                        q[o + 4] = c[j][3];
                        q[o + 7] = face;
                    }
                    quads.add(q);
                    for (int corner = 0; corner < 4; corner++) {
                        float[] e = q.clone();
                        for (int j = 0; j < 4; j++) {
                            int o = j * Cosmetics.STRIDE;
                            e[o] += ((corner & 1) == 0 ? -rim : rim) * PX;
                            e[o + 1] += (corner < 2 ? -rim : rim) * PX;
                            e[o + 2] -= face * 0.08f * PX;
                        }
                        edge.add(e);
                    }
                }
                pen += g[6] * k;
            }
        }
        return quads.isEmpty() ? null : new ItemMesh.Letters(a.texture, ItemMesh.join(quads), ItemMesh.join(edge));
    }
}
