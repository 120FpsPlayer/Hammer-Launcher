package pl.hammershop.client.core;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

/** What is drawn of a dressed player from further and further away – and that nobody near, and nobody in one's own eyes, loses anything. */
class FarLookTest {
    @BeforeEach
    void usual() {
        FarLook.camera(70, 1080, false);
    }

    @AfterAll
    static void back() {
        FarLook.camera(70, 1080, false);
    }

    /** Everything a season gives to wear, on one player. */
    private static List<Cosmetics.Part> dressed(int season) {
        List<Cosmetics.Part> out = new ArrayList<>();
        for (Cosmetics.Item i : Cosmetics.items()) if (i.season == season && !i.slot.equals("prop") && !i.slot.equals(Cosmetics.PET)) for (Cosmetics.Part p : i.parts) if (p.fits(false)) out.add(p);
        return out;
    }

    private static int faces(List<Cosmetics.Part> parts, int look) {
        int n = 0;
        for (Cosmetics.Part p : parts) if (!FarLook.gone(p, look)) n += FarLook.quads(p, look).length / (4 * Cosmetics.STRIDE);
        return n;
    }

    @Test
    void nearEverythingFarOnlyWhatShows() {
        for (int season = 1; season <= 3; season++) {
            List<Cosmetics.Part> parts = dressed(season);
            assertTrue(parts.size() > 30, "season " + season);
            // (close by a face another box lies on is left out – further away it is needed again: that box may be too small to be drawn there)
            int all = faces(parts, 0), before = parts.stream().mapToInt(p -> p.all.length / (4 * Cosmetics.STRIDE)).sum();
            assertTrue(all <= before);
            StringBuilder line = new StringBuilder("sezon " + season + ": " + all + " ścianek");
            for (double d = 1; d <= 90; d += 0.5) {
                int look = FarLook.level(d), n = faces(parts, look);
                assertTrue(n <= before, "never more from further away");
                if (d <= FarLook.NEAR) assertEquals(all, n, "whole at " + d);
                else before = n;
                if (d == 16 || d == 24 || d == 32 || d == 40 || d == 60) line.append(" · ").append((int) d).append(" m: ").append(n);
            }
            System.out.println(line);
            assertTrue(faces(parts, FarLook.level(31)) < all * 0.8, "season " + season + " at 31 blocks");
            assertTrue(faces(parts, FarLook.level(40)) < all * 0.65, "season " + season + " at 40 blocks");
            assertTrue(faces(parts, FarLook.level(60)) < 620, "season " + season + " at 60 blocks");
        }
    }

    @Test
    void whatIsLeftIsPartOfTheThingAndIsMadeOnce() {
        for (Cosmetics.Item item : Cosmetics.items()) {
            for (Cosmetics.Part p : item.parts) {
                Set<String> own = new HashSet<>();
                int face = 4 * Cosmetics.STRIDE;
                for (int i = 0; i < p.all.length; i += face) own.add(java.util.Arrays.toString(java.util.Arrays.copyOfRange(p.all, i, i + face)));
                for (double d : new double[] {5, 13, 20, 31, 33, 50, 63, 70}) {
                    int look = FarLook.level(d);
                    float[] q = FarLook.quads(p, look);
                    assertSame(q, FarLook.quads(p, look), "made once, then only looked up");
                    for (int i = 0; i < q.length; i += face) assertTrue(own.contains(java.util.Arrays.toString(java.util.Arrays.copyOfRange(q, i, i + face))), item.file);
                    if (FarLook.gone(p, look)) assertEquals(0, q.length, item.file + ": what is called gone has nothing left");
                }
            }
        }
    }

    /** Wings, a cape and a hat make the outline: from sixty blocks something of them is still there. */
    @Test
    void theOutlineStays() {
        for (Cosmetics.Item item : Cosmetics.items()) {
            if (!item.slot.equals(Cosmetics.WINGS) && !item.slot.equals(Cosmetics.HAT)) continue;
            float biggest = 0;
            for (Cosmetics.Part p : item.parts) biggest = Math.max(biggest, p.biggest);
            if (biggest < 0.32f) continue; // (a cat's ears are not a pixel there)
            int n = 0;
            for (Cosmetics.Part p : item.parts) if (!FarLook.gone(p, FarLook.level(80))) n += FarLook.quads(p, FarLook.level(80)).length;
            assertTrue(n > 0, item.file);
        }
    }

    @Test
    void theZoomTheScreenAndASlowComputerCount() {
        int far = FarLook.level(40);
        assertTrue(FarLook.plain(far) && FarLook.away(far) && !FarLook.outline(far));
        assertTrue(FarLook.outline(FarLook.level(65)));
        assertFalse(FarLook.plain(FarLook.level(31)));
        assertFalse(FarLook.away(FarLook.level(12)));
        // zoomed in four times, forty blocks are ten
        FarLook.camera(2 * Math.toDegrees(Math.atan(Math.tan(Math.toRadians(35)) / 4)), 1080, false);
        assertEquals(0, FarLook.level(40));
        assertFalse(FarLook.outline(FarLook.level(200)));
        // „Tryb turbo” and the light presets: half the distances
        FarLook.camera(70, 1080, true);
        assertTrue(FarLook.away(FarLook.level(7)) && FarLook.plain(FarLook.level(17)) && FarLook.outline(FarLook.level(33)));
        assertEquals(0, FarLook.level(5.9));
        // a small picture has bigger pixels: less of it shows
        List<Cosmetics.Part> parts = dressed(1);
        FarLook.camera(70, 2160, false);
        int fine = faces(parts, FarLook.level(20));
        FarLook.camera(70, 600, false);
        assertTrue(faces(parts, FarLook.level(20)) < fine);
    }

    @Test
    void yourselfIsAlwaysWhole() {
        assertEquals(0, FarLook.at(500, true));
    }
}
