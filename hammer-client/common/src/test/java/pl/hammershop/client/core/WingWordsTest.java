package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/** A word on wings ({@link WingWords}): on each of the two, right way round from both sides, cut where the wing's pieces meet. */
class WingWordsTest {
    private static List<Cosmetics.Item> wings() {
        List<Cosmetics.Item> out = new ArrayList<>();
        for (Cosmetics.Item i : Cosmetics.items()) if (Cosmetics.WINGS.equals(i.slot)) out.add(i);
        assertTrue(out.size() >= 19, "every pair of wings: " + out.size());
        return out;
    }

    /** Every corner of the word on one wing as it lies at rest: {x, y, z} in pixels of the body, u, and which face. */
    private static List<float[]> corners(Cosmetics.Item item, ItemMesh.Letters[] words, int side) {
        List<float[]> out = new ArrayList<>();
        for (int i = 0; i < words.length; i++) {
            if (words[i] == null) continue;
            Cosmetics.Part p = item.parts.get(i);
            if (Math.signum(p.px) != side) continue;
            float[] q = words[i].quads();
            for (int o = 0; o < q.length; o += Cosmetics.STRIDE) out.add(new float[] {(p.px + q[o]) * 16, (p.py + q[o + 1]) * 16, q[o + 2] * 16, q[o + 3], q[o + 7]});
        }
        return out;
    }

    @Test
    void everyPairTakesAWordAnywhereAndItStaysOnTheWing() {
        for (Cosmetics.Item item : wings()) {
            float wide = WingWords.width(item);
            assertTrue(wide > 12 && wide < 36, item.id + " is " + wide + " wide");
            for (String text : new String[] {"GG", "Żółw_1!", "MMMMMMMMMMMM"}) {
                for (Forge.Place at : new Forge.Place[] {null, new Forge.Place(100, 100, 130), new Forge.Place(-100, -100, 130), new Forge.Place(-100, 100, 70)}) {
                    ItemMesh.Letters[] words = WingWords.of(item, new Forge.Word(text, at), null);
                    assertNotNull(words, item.id);
                    assertSame(words, WingWords.of(item, new Forge.Word(text, at), null), "made once");
                    for (int side = -1; side <= 1; side += 2) {
                        List<float[]> all = corners(item, words, side);
                        assertFalse(all.isEmpty());
                        for (float[] c : all) {
                            assertTrue(c[0] * side > 0.4f && c[0] * side < wide + 4, item.id + " „" + text + "” " + at + ": x " + c[0]);
                            assertTrue(Math.abs(c[1]) < 22, item.id + ": y " + c[1]);
                            assertEquals(c[4], Math.signum(c[2]), "each face before its own side");
                        }
                    }
                }
            }
        }
        assertNull(WingWords.of(wings().get(0), null, null));
        assertNull(WingWords.of(null, new Forge.Word("GG", null), null));
        assertNull(WingWords.of(Cosmetics.item(Cosmetics.HAT, "crown"), new Forge.Word("GG", null), null), "only on wings");
    }

    @Test
    void oneReadsItFromBehindAndFromTheFrontOnBothWings() {
        for (Cosmetics.Item item : wings()) {
            ItemMesh.Letters[] words = WingWords.of(item, new Forge.Word("LI", null), null);
            for (int side = -1; side <= 1; side += 2) {
                for (int face = -1; face <= 1; face += 2) {
                    float low = Float.MAX_VALUE, high = -Float.MAX_VALUE;
                    int n = 0;
                    List<float[]> all = corners(item, words, side);
                    for (float[] c : all) if (c[4] == face) low = Math.min(low, c[3]);
                    for (float[] c : all) if (c[4] == face) high = Math.max(high, c[3]);
                    for (int i = 0; i < words.length; i++) {
                        if (words[i] == null || Math.signum(item.parts.get(i).px) != side) continue;
                        float[] q = words[i].quads();
                        for (int o = 0; o + 4 * Cosmetics.STRIDE <= q.length; o += 4 * Cosmetics.STRIDE) {
                            if (q[o + 7] != face) continue;
                            // along a letter from its left edge in the picture to its right one
                            float dx = q[o + Cosmetics.STRIDE] - q[o], du = q[o + Cosmetics.STRIDE + 3] - q[o + 3];
                            assertTrue(du > 0 && dx * face < 0, item.id + ": not mirrored");
                            // and it stands upright (y grows downwards in a body's space): the picture's lower edge below
                            assertTrue(q[o + 1] > q[o + 2 * Cosmetics.STRIDE + 1] && q[o + 4] > q[o + 2 * Cosmetics.STRIDE + 4], item.id + ": upright");
                            n++;
                        }
                    }
                    assertTrue(n >= 2 && high > low, item.id);
                }
            }
        }
    }

    @Test
    void aLetterOverAJointIsCutInTwoThatMeet() {
        Cosmetics.Item angel = Cosmetics.item(Cosmetics.WINGS, "angel");
        ItemMesh.Letters[] words = WingWords.of(angel, new Forge.Word("MMMMMMMM", null), null);
        int with = 0;
        for (int i = 0; i < words.length; i++) {
            if (words[i] == null) continue;
            with++;
            Cosmetics.Part p = angel.parts.get(i);
            // nothing of a bit reaches back before its own piece
            if (p.anim == Cosmetics.Anim.FOLD_LEFT) for (int o = 0; o < words[i].quads().length; o += Cosmetics.STRIDE) assertTrue(words[i].quads()[o] > -1e-4f);
            assertEquals(words[i].quads().length * 4, words[i].edge().length, "a dark edge four times round");
        }
        assertTrue(with >= 6, "on three pieces of each wing at least: " + with);
        float total = 0;
        for (ItemMesh.Letters l : words) if (l != null) for (int o = 0; o < l.quads().length; o += 4 * Cosmetics.STRIDE) total += Math.abs(l.quads()[o + Cosmetics.STRIDE] - l.quads()[o]);
        ItemMesh.Letters[] one = WingWords.of(angel, new Forge.Word("M", null), null);
        float single = 0;
        for (ItemMesh.Letters l : one) if (l != null) for (int o = 0; o < l.quads().length; o += 4 * Cosmetics.STRIDE) single += Math.abs(l.quads()[o + Cosmetics.STRIDE] - l.quads()[o]);
        assertTrue(total > single * 3, "nothing gets lost at the joints: " + total + " " + single);
    }
}
