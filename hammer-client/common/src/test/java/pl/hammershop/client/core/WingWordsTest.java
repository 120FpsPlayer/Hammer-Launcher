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
    void everyLetterIsWholeAndMovesWithOnePiece() {
        for (Cosmetics.Item item : wings()) {
            for (String text : new String[] {"KRUK", "MMMMMMMM", "GG", "HammerGracz"}) {
                ItemMesh.Letters[] words = WingWords.of(item, new Forge.Word(text, null), null);
                int letters = 0;
                java.util.Set<Float> wide = new java.util.TreeSet<>();
                for (ItemMesh.Letters l : words) {
                    if (l == null) continue;
                    float[] q = l.quads();
                    letters += q.length / (4 * Cosmetics.STRIDE);
                    for (int o = 0; o < q.length; o += 4 * Cosmetics.STRIDE) wide.add(Math.round(Math.abs(q[o + Cosmetics.STRIDE] - q[o]) * 1e4f) / 1e4f);
                    assertEquals(q.length * 4, l.edge().length, "a dark edge four times round");
                }
                assertEquals(text.length() * 4, letters, item.id + " „" + text + "”: on both wings, from both sides, once each");
                assertEquals(text.chars().distinct().count(), wide.size(), item.id + " „" + text + "”: the same letter is as wide wherever it stands");
            }
        }
        // a long word goes over the joints: on three pieces of each wing at least, and the letters keep their order
        ItemMesh.Letters[] words = WingWords.of(Cosmetics.item(Cosmetics.WINGS, "angel"), new Forge.Word("MMMMMMMM", null), null);
        assertTrue(java.util.Arrays.stream(words).filter(java.util.Objects::nonNull).count() >= 6);
        List<float[]> all = corners(Cosmetics.item(Cosmetics.WINGS, "angel"), words, 1);
        List<Float> middles = new ArrayList<>();
        for (int i = 0; i < all.size(); i += 4) if (all.get(i)[4] > 0) middles.add((all.get(i)[0] + all.get(i + 1)[0]) / 2);
        middles.sort(null);
        float least = 99, most = 0;
        for (int i = 1; i < middles.size(); i++) {
            least = Math.min(least, middles.get(i) - middles.get(i - 1));
            most = Math.max(most, middles.get(i) - middles.get(i - 1));
        }
        assertTrue(least > 1 && most > least + 0.05f && most < least * 1.2f, "one step after another, a little more over a joint: " + least + " " + most);
    }
}
