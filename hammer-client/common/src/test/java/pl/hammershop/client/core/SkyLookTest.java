package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;

import java.lang.management.ManagementFactory;
import java.util.Arrays;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

/** Niebo's settings ({@link Skies.Look}): every quality within its budget, the palette maths, the motes, no surprises. */
class SkyLookTest {
    private static final float[] TIMES = {0f, 0.2f, 0.25f, 0.5f, 0.75f};
    private static final double[] SECONDS = {0.3, 77.7, 500.1};

    private static Skies.Look look(int quality) {
        Skies.Look l = new Skies.Look();
        l.quality = quality;
        return l;
    }

    /** Every slider at its top. */
    private static Skies.Look maxed(int quality) {
        Skies.Look l = look(quality);
        l.stars = l.twinkle = l.clouds = l.aurora = l.horizon = l.bloom = 2f;
        l.meteors = 3f;
        l.heroSize = 2.5f;
        l.heroEl = 40f;
        l.saturation = 2f;
        l.brightness = 1.5f;
        return l;
    }

    @Test
    void theBudgetsGrowWithTheQualityAndUltraIsTheFramesSize() {
        assertEquals(4, Skies.BUDGETS.length);
        for (int q = 1; q < 4; q++) assertTrue(Skies.BUDGETS[q] > Skies.BUDGETS[q - 1]);
        assertEquals(Skies.SKY_BUDGET, Skies.BUDGETS[Skies.Look.ULTRA]);
        assertEquals(Skies.Look.HIGH, new Skies.Look().quality, "„Wysoka” unless the player or the launcher says otherwise");
    }

    @Test
    void everyQualityStaysWithinItsBudget() {
        Skies.Frame f = new Skies.Frame();
        int capacity = f.argb.length;
        for (int q = Skies.Look.LOW; q <= Skies.Look.ULTRA; q++) {
            Skies.Look plain = look(q), max = maxed(q);
            for (String id : Skies.IDS) {
                for (float time : TIMES) {
                    for (double seconds : SECONDS) {
                        Skies.frame(id, seconds, time, 0f, true, plain, f);
                        assertTrue(f.vertices <= Skies.BUDGETS[q], id + " q" + q + ": " + f.vertices);
                        assertEquals(0, f.dropped, id + " q" + q + " at " + time + ": the default look is never cut off");
                        Skies.frame(id, seconds, time, 1f, true, max, f);
                        assertTrue(f.vertices <= Skies.BUDGETS[q], id + " q" + q + " maxed: " + f.vertices);
                        assertEquals(0, f.vertices % 4, "whole quads");
                        if (q == Skies.Look.ULTRA) assertEquals(0, f.dropped, id + ": „Ultra” has room for every slider at its top");
                        Skies.effects(f, false, seconds, time, 1f, 3, 1f, 1f);
                        assertTrue(f.vertices <= capacity);
                    }
                }
            }
        }
        assertEquals(capacity, f.argb.length, "the frame never had to grow");
    }

    @Test
    void lowerQualityDrawsLess() {
        Skies.Frame f = new Skies.Frame();
        for (String id : new String[] {"sky_starry", "sky_galaxy", "sky_ringworld", "sky_violet"}) {
            int last = Integer.MAX_VALUE;
            for (int q = Skies.Look.ULTRA; q >= Skies.Look.LOW; q--) {
                Skies.frame(id, 40, 0.5f, 0f, true, look(q), f);
                assertTrue(f.vertices <= last, id + " q" + q);
                last = f.vertices;
            }
            Skies.frame(id, 40, 0.5f, 0f, true, look(Skies.Look.ULTRA), f);
            assertTrue(last < f.vertices * 0.75, id + ": „Niska” is clearly cheaper than „Ultra”");
        }
    }

    @Test
    void outOfRangeSettingsAreClampedNotBroken() {
        Skies.Look wild = new Skies.Look();
        wild.quality = 99;
        wild.stars = 50f;
        wild.clouds = -3f;
        wild.aurora = Float.NaN;
        wild.heroSize = 100f;
        wild.heroAz = 9000f;
        wild.heroEl = -500f;
        wild.palette = 400;
        wild.heroPalette = -7;
        wild.hero = 77;
        wild.paletteMix = 9f;
        wild.brightness = 0f;
        Skies.Frame f = new Skies.Frame();
        for (String id : Skies.IDS) {
            assertTrue(Skies.frame(id, 12, 0.5f, 0f, true, wild, f));
            assertTrue(f.vertices <= Skies.SKY_BUDGET);
            for (int i = 0; i < f.vertices * 3; i++) assertTrue(Float.isFinite(f.xyz[i]), id + ": a vertex not a number");
        }
    }

    @Test
    void theDefaultLookIsTheSkyAsItIsMade() {
        Skies.Frame a = new Skies.Frame(), b = new Skies.Frame();
        for (String id : Skies.IDS) {
            Skies.frame(id, 33.3, 0.4f, 0f, true, a);
            Skies.frame(id, 33.3, 0.4f, 0f, true, new Skies.Look(), b);
            assertArrayEquals(Arrays.copyOf(a.argb, a.vertices), Arrays.copyOf(b.argb, b.vertices), id);
        }
    }

    @Test
    void theSameMomentWithTheSameSettingsIsTheSameFrame() {
        Skies.Look l = maxed(Skies.Look.HIGH);
        l.palette = Skies.PAL_CUSTOM;
        l.customDark = 0x102030;
        l.customLight = 0xF0E0A0;
        l.hero = 2;
        l.heroAz = 45;
        Skies.Frame a = new Skies.Frame(), b = new Skies.Frame();
        for (String id : Skies.IDS) {
            Skies.frame(id, 61.25, 0.5f, 0f, true, l, a);
            Skies.frame(id, 900, 0.1f, 1f, true, look(Skies.Look.LOW), b);
            Skies.frame(id, 61.25, 0.5f, 0f, true, l, b);
            assertEquals(a.vertices, b.vertices, id);
            assertArrayEquals(Arrays.copyOf(a.argb, a.vertices), Arrays.copyOf(b.argb, b.vertices), id);
            assertArrayEquals(Arrays.copyOf(a.xyz, a.vertices * 3), Arrays.copyOf(b.xyz, b.vertices * 3), id);
        }
    }

    @Test
    void paletteMaths() {
        // the tone keeps the alpha and, at no strength, the colour
        assertEquals(0x80FF0000, Skies.tone(0x80FF0000, null, 0f, 1f, 1f));
        // saturation 0: grey of the same light
        int grey = Skies.tone(0xFF3080F0, null, 0f, 0f, 1f);
        assertEquals(grey >> 16 & 255, grey >> 8 & 255, 2);
        assertEquals(grey >> 8 & 255, grey & 255, 2);
        // brighter with more brightness, darker with less
        assertTrue(lum(Skies.tone(0xFF406080, null, 0f, 1f, 1.5f)) > lum(0xFF406080));
        assertTrue(lum(Skies.tone(0xFF406080, null, 0f, 1f, 0.5f)) < lum(0xFF406080));
        // a palette maps dark to its dark and light to its light, keeping the order of light
        int[] pal = {0x100020, 0x8040F0, 0xF8F0FF};
        int black = Skies.tone(0xFF000000, pal, 1f, 1f, 1f), white = Skies.tone(0xFFFFFFFF, pal, 1f, 1f, 1f), mid = Skies.tone(0xFF808080, pal, 1f, 1f, 1f);
        assertEquals(0xFF100020, black);
        assertEquals(0xFFF8F0FF, white);
        assertTrue(lum(black) < lum(mid) && lum(mid) < lum(white));
        // „Twoje kolory”: the two picked, the main one between them
        assertEquals(0x102030, Skies.paletteColor(Skies.PAL_CUSTOM, 0, 0xFF102030, 0xFFF0E0A0));
        assertEquals(0xF0E0A0, Skies.paletteColor(Skies.PAL_CUSTOM, 2, 0xFF102030, 0xFFF0E0A0));
        int main = Skies.paletteColor(Skies.PAL_CUSTOM, 1, 0x102030, 0xF0E0A0);
        assertTrue(lum(0xFF000000 | main) > lum(0xFF102030) && lum(0xFF000000 | main) < lum(0xFFF0E0A0));
        assertEquals(-1, Skies.paletteColor(0, 1, 0, 0), "the sky's own colours have no swatch");
        for (int p = 1; p < Skies.PAL_CUSTOM; p++) assertTrue(lum(0xFF000000 | Skies.paletteColor(p, 0, 0, 0)) < lum(0xFF000000 | Skies.paletteColor(p, 2, 0, 0)), Skies.PALETTES[p]);
        assertEquals(Skies.PALETTES.length - 1, Skies.PAL_CUSTOM);
    }

    @Test
    void aPaletteRecoloursTheWholeSky() {
        Skies.Look l = new Skies.Look();
        l.palette = Arrays.asList(Skies.PALETTES).indexOf("pal_mono");
        l.paletteMix = 1f;
        Skies.Frame f = new Skies.Frame();
        Skies.frame("sky_sunset", 20, 0.24f, 0f, true, l, f);
        int coloured = 0;
        for (int i = 0; i < f.vertices; i++) {
            int c = f.argb[i];
            int r = c >> 16 & 255, g = c >> 8 & 255, b = c & 255;
            if (Math.max(r, Math.max(g, b)) - Math.min(r, Math.min(g, b)) > 24) coloured++;
        }
        assertTrue(coloured < f.vertices / 50, "black and white: " + coloured + " of " + f.vertices + " vertices still coloured");
    }

    @Test
    void theObjectCanBeChangedMovedAndGrown() {
        Skies.Frame f = new Skies.Frame();
        Skies.Look none = new Skies.Look();
        none.hero = 1;
        Skies.frame("sky_ringworld", 30, 0.5f, 0f, true, f);
        int with = f.vertices;
        Skies.frame("sky_ringworld", 30, 0.5f, 0f, true, none, f);
        assertTrue(f.vertices < with - 1000, "no planet without the object");
        // any sky can carry any object
        for (int hero = 2; hero < Skies.HEROES.length; hero++) {
            Skies.Look l = new Skies.Look();
            l.hero = hero;
            Skies.frame("sky_blue", 30, 0.5f, 0f, true, l, f);
            int v = f.vertices;
            Skies.frame("sky_blue", 30, 0.5f, 0f, true, none, f);
            assertTrue(v > f.vertices, Skies.HEROES[hero] + " is drawn on the blue sky");
        }
        // a different spot and size change where the vertices are
        Skies.Look moved = new Skies.Look();
        moved.heroAz = 120;
        moved.heroSize = 2f;
        Skies.Frame a = new Skies.Frame();
        Skies.frame("sky_ringworld", 30, 0.5f, 0f, true, a);
        Skies.frame("sky_ringworld", 30, 0.5f, 0f, true, moved, f);
        assertFalse(Arrays.equals(Arrays.copyOf(a.xyz, a.vertices * 3), Arrays.copyOf(f.xyz, f.vertices * 3)));
    }

    @Test
    void lessOfALayerMeansFewerVertices() {
        Skies.Frame f = new Skies.Frame();
        Skies.frame("sky_starry", 30, 0.5f, 0f, true, f);
        int all = f.vertices;
        Skies.Look l = new Skies.Look();
        l.stars = 0;
        Skies.frame("sky_starry", 30, 0.5f, 0f, true, l, f);
        assertTrue(f.vertices < all * 0.8, "no stars");
        l = new Skies.Look();
        l.clouds = 0;
        Skies.frame("sky_blue", 30, 0f, 0f, true, f);
        all = f.vertices;
        Skies.frame("sky_blue", 30, 0f, 0f, true, l, f);
        assertTrue(f.vertices < all, "no clouds");
    }

    @Test
    void motesStayInTheirBoxAndBudget() {
        Skies.Frame f = new Skies.Frame();
        assertFalse(Skies.motes(f, "sky_violet", null, 10, 0, 64, 0, 0f, 1f, 0f), "none at 0 %");
        int capacity = f.argb.length;
        double half = Skies.MOTE_BOX / 2 + 1;
        for (String id : Skies.IDS) {
            for (int q = 0; q < 4; q++) {
                assertTrue(Skies.motes(f, id, look(q), 123.4, 1000.5, 70, -88.25, 1f, 1f, 0f), id);
                assertTrue(f.vertices <= Skies.MOTES * 32);
                assertEquals(0, f.vertices % 4);
                for (int i = 0; i < f.vertices * 3; i++) assertTrue(Math.abs(f.xyz[i]) <= half, id + ": a mote outside its box");
            }
        }
        assertEquals(capacity, f.argb.length, "never grows");
        // the same moment from the same place is the same picture; they belong to the world, not the camera
        Skies.Frame a = new Skies.Frame(), b = new Skies.Frame();
        Skies.motes(a, "sky_galaxy", null, 50, 10, 70, 10, 1f, 1f, 0f);
        Skies.motes(b, "sky_galaxy", null, 50, 10, 70, 10, 1f, 1f, 0f);
        assertArrayEquals(Arrays.copyOf(a.xyz, a.vertices * 3), Arrays.copyOf(b.xyz, b.vertices * 3));
        Skies.motes(b, "sky_galaxy", null, 50, 12, 70, 10, 1f, 1f, 0f);
        assertNotEquals(a.xyz[0], b.xyz[0]);
        // fewer in the rain and with fewer wanted
        Skies.motes(a, "sky_galaxy", null, 50, 10, 70, 10, 1f, 1f, 0f);
        Skies.motes(b, "sky_galaxy", null, 50, 10, 70, 10, 0.3f, 1f, 1f);
        assertTrue(b.vertices < a.vertices / 3);
    }

    @Test
    void framesAndMotesWithSettingsAreBuiltWithoutAllocating() {
        assumeTrue(ManagementFactory.getThreadMXBean() instanceof com.sun.management.ThreadMXBean, "this JVM counts no allocations");
        com.sun.management.ThreadMXBean bean = (com.sun.management.ThreadMXBean) ManagementFactory.getThreadMXBean();
        assumeTrue(bean.isThreadAllocatedMemorySupported() && bean.isThreadAllocatedMemoryEnabled());
        long thread = Thread.currentThread().getId();
        Skies.Look l = maxed(Skies.Look.ULTRA);
        l.palette = Skies.PAL_CUSTOM;
        l.heroPalette = 3;
        l.hero = 5;
        l.heroAz = -60;
        Skies.Frame f = new Skies.Frame(), m = new Skies.Frame();
        int frames = 120;
        for (String id : Skies.IDS) {
            for (int i = 0; i < frames; i++) build(id, i, l, f, m);
            long before = bean.getThreadAllocatedBytes(thread);
            for (int i = 0; i < frames; i++) build(id, i, l, f, m);
            long bytes = bean.getThreadAllocatedBytes(thread) - before;
            assertTrue(bytes <= frames * 16L, id + ": " + bytes / frames + " bytes a frame");
        }
    }

    private static void build(String id, int i, Skies.Look l, Skies.Frame f, Skies.Frame m) {
        float time = i % 120 / 120f;
        Skies.frame(id, 40 + i / 60.0, time, i % 3 == 0 ? 0.6f : 0f, true, l, f);
        Skies.motes(m, id, l, 40 + i / 60.0, i * 0.1, 70, 0, 1f, 1f, 0f);
    }

    private static float lum(int argb) {
        return 0.3f * (argb >> 16 & 255) + 0.59f * (argb >> 8 & 255) + 0.11f * (argb & 255);
    }
}
