package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CrosshairPixelsTest {
    @Test
    void storesAndLoads() {
        CrosshairPixels p = new CrosshairPixels();
        p.set(0, 0, 3);
        p.set(8, 8, 1);
        p.set(16, 16, 8);
        p.set(-1, 3, 1); // outside: ignored
        p.set(3, 3, 99); // cut to the palette
        CrosshairPixels back = CrosshairPixels.load(p.store());
        assertEquals(p, back);
        assertEquals(8, back.get(3, 3));
        // broken storage → an empty drawing, never an exception
        assertTrue(CrosshairPixels.load("12x").empty());
        assertTrue(CrosshairPixels.load("9".repeat(CrosshairPixels.SIZE * CrosshairPixels.SIZE)).empty());
        assertTrue(CrosshairPixels.load(42).empty());
    }

    @Test
    void mirrorPaintsTheOtherQuarters() {
        CrosshairPixels p = new CrosshairPixels();
        p.paint(2, 3, 1, 2);
        int m = CrosshairPixels.SIZE - 1;
        assertEquals(1, p.get(2, 3));
        assertEquals(1, p.get(m - 2, 3));
        assertEquals(1, p.get(2, m - 3));
        assertEquals(1, p.get(m - 2, m - 3));
        CrosshairPixels q = new CrosshairPixels();
        q.paint(2, 3, 1, 1);
        assertEquals(1, q.get(m - 2, 3));
        assertEquals(0, q.get(2, m - 3));
    }

    @Test
    void codesRoundTripAndRejectJunk() {
        CrosshairPixels p = CrosshairPixels.preset("cross", 4, 2, 1);
        p.set(8, 8, 4);
        String code = p.code(0xCC00FF00);
        assertTrue(code.startsWith("HX1.") && code.length() < 120, code);
        CrosshairPixels.Decoded d = CrosshairPixels.decode("  " + code.substring(0, 10) + "\n" + code.substring(10) + " ");
        assertNotNull(d);
        assertEquals(p, d.pixels());
        assertEquals(0xCC00FF00, d.color());

        assertNull(CrosshairPixels.decode(null));
        assertNull(CrosshairPixels.decode("hello"));
        assertNull(CrosshairPixels.decode("HX1.%%%"));
        assertNull(CrosshairPixels.decode("HX1.AAAA"));
        assertNull(CrosshairPixels.decode("HX1." + "A".repeat(700)));
        // an empty drawing is not worth sharing
        assertNull(CrosshairPixels.decode(new CrosshairPixels().code(0xFFFFFFFF)));
    }

    @Test
    void everyShapeFitsTheGrid() {
        for (String s : new String[] {"cross", "plus", "dot", "circle", "square", "chevron", "tee", "diamond"}) {
            for (int size : new int[] {2, 5, 14}) {
                for (int gap : new int[] {0, 2, 8}) {
                    for (int t = 1; t <= 4; t++) {
                        CrosshairPixels p = CrosshairPixels.preset(s, size, gap, t);
                        assertFalse(p.empty(), s + " " + size + " " + gap + " " + t);
                    }
                }
            }
        }
        // the cross is symmetric left↔right and has nothing on the aim point
        CrosshairPixels cross = CrosshairPixels.preset("cross", 4, 2, 1);
        assertEquals(0, cross.get(8, 8));
        for (int y = 0; y < CrosshairPixels.SIZE; y++) for (int x = 0; x < CrosshairPixels.SIZE; x++) assertEquals(cross.get(x, y), cross.get(16 - x, y));
        assertEquals(1, CrosshairPixels.preset("plus", 4, 2, 1).get(8, 8));
        assertEquals(0, CrosshairPixels.preset("tee", 4, 2, 1).get(8, 3));
    }
}
