package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;
import pl.hammershop.client.preview.SkyPictures;

import java.awt.image.BufferedImage;
import java.lang.management.ManagementFactory;
import java.util.Arrays;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

/** The skies of "Niebo" and "Efekty na niebie": what they may cost, and what stays true however rich they look. */
class SkiesTest {
    /** Noon, afternoon, dusk (stars and clouds together), night, dawn – the game's 0 = noon, 0.5 = midnight. */
    private static final float[] TIMES = {0f, 0.12f, 0.2f, 0.245f, 0.26f, 0.3f, 0.4f, 0.5f, 0.62f, 0.73f, 0.775f, 0.82f, 0.9f};
    private static final double[] SECONDS = {0.3, 12, 77.7, 500.1, 86_400.5};

    @Test
    void theOrderAndTheFreeSkiesStay() {
        assertEquals(24, Skies.IDS.length);
        assertEquals(6, Skies.FREE);
        assertEquals("sky_blue", Skies.IDS[0]);
        assertEquals("sky_hellfire", Skies.IDS[5]);
        assertEquals("sky_space", Skies.IDS[6]);
        assertEquals("sky_neon", Skies.IDS[23]);
    }

    @Test
    void everySkyStaysWithinItsVertexBudget() {
        Skies.Frame f = new Skies.Frame();
        int capacity = f.argb.length;
        assertEquals(Skies.SKY_BUDGET + Skies.EFFECTS_BUDGET, capacity);
        for (String id : Skies.IDS) {
            for (float time : TIMES) {
                for (float rain : new float[]{0f, 0.5f, 1f}) {
                    for (double seconds : SECONDS) {
                        assertTrue(Skies.frame(id, seconds, time, rain, true, f));
                        int sky = f.vertices;
                        assertEquals(0, sky % 4, id + ": whole quads");
                        assertTrue(sky <= Skies.SKY_BUDGET, id + " at " + time + ": " + sky + " vertices");
                        // everything "Efekty na niebie" has at once, over it
                        Skies.effects(f, false, seconds, time, rain, 3, 1f, 1f);
                        assertEquals(0, f.vertices % 4, "effects: whole quads");
                        assertTrue(f.vertices - sky <= Skies.EFFECTS_BUDGET, "effects at " + time + ": " + (f.vertices - sky) + " vertices");
                    }
                }
            }
        }
        assertEquals(capacity, f.argb.length, "the frame never had to grow");
        assertEquals(capacity * 3, f.xyz.length);
    }

    @Test
    void aFrameIsBuiltWithoutAllocating() {
        assumeTrue(ManagementFactory.getThreadMXBean() instanceof com.sun.management.ThreadMXBean, "this JVM counts no allocations");
        com.sun.management.ThreadMXBean bean = (com.sun.management.ThreadMXBean) ManagementFactory.getThreadMXBean();
        assumeTrue(bean.isThreadAllocatedMemorySupported() && bean.isThreadAllocatedMemoryEnabled());
        long thread = Thread.currentThread().getId();
        Skies.Frame f = new Skies.Frame();
        int frames = 250;
        for (String id : Skies.IDS) {
            // what is worked out once (the dome's colours, star sets, clouds, a moon's craters) is made on first use
            for (int i = 0; i < frames; i++) build(id, i, f);
            long before = bean.getThreadAllocatedBytes(thread);
            for (int i = 0; i < frames; i++) build(id, i, f);
            long bytes = bean.getThreadAllocatedBytes(thread) - before;
            assertTrue(bytes <= frames * 16L, id + ": " + bytes / frames + " bytes a frame");
        }
    }

    /** A frame of a sky with all the effects over it, the day going round once in 200 frames, rain in every third. */
    private static void build(String id, int i, Skies.Frame f) {
        float time = i % 200 / 200f, rain = i % 3 == 0 ? 0.6f : 0f;
        Skies.frame(id, 40 + i / 60.0, time, rain, true, f);
        Skies.effects(f, false, 40 + i / 60.0, time, rain, 3, 1f, 1f);
    }

    @Test
    void theSameMomentIsTheSameFrame() {
        // nothing random from frame to frame: a moment looks the same whenever it is drawn
        Skies.Frame a = new Skies.Frame(), b = new Skies.Frame();
        for (String id : Skies.IDS) {
            for (float time : new float[]{0.1f, 0.5f}) {
                Skies.frame(id, 33.3, time, 0f, true, a);
                Skies.effects(a, false, 33.3, time, 0f, 3, 1f, 1f);
                Skies.frame(id, 901.7, 0.3f, 1f, true, b);
                Skies.frame(id, 33.3, time, 0f, true, b);
                Skies.effects(b, false, 33.3, time, 0f, 3, 1f, 1f);
                assertEquals(a.vertices, b.vertices, id);
                assertArrayEquals(Arrays.copyOf(a.argb, a.vertices), Arrays.copyOf(b.argb, b.vertices), id);
                assertArrayEquals(Arrays.copyOf(a.xyz, a.vertices * 3), Arrays.copyOf(b.xyz, b.vertices * 3), id);
            }
        }
    }

    @Test
    void nothingReachesPastTheFarPlane() {
        // the game draws a direction at 3.2 × the render distance: the corner of the farthest chunk is at √2 ×, the
        // far plane at 4 × – and a quad that spans much of the sky is scaled far out to keep its place in the order
        Skies.Frame f = new Skies.Frame();
        for (String id : Skies.IDS) {
            for (float time : new float[]{0f, 0.245f, 0.5f, 0.8f}) {
                for (double seconds : SECONDS) {
                    Skies.frame(id, seconds, time, 0f, true, f);
                    Skies.effects(f, false, seconds, time, 0f, 3, 1f, 1f);
                    for (int i = 0; i < f.vertices; i++) {
                        double l = Math.sqrt(f.xyz[i * 3] * f.xyz[i * 3] + f.xyz[i * 3 + 1] * f.xyz[i * 3 + 1] + f.xyz[i * 3 + 2] * f.xyz[i * 3 + 2]);
                        assertTrue(l > 0.6 && l < 1.2, id + " quad " + i / 4 + ": a vertex at " + l);
                    }
                }
            }
        }
    }

    @Test
    void theFogIsTheColourOfTheHorizonThatIsDrawn() {
        // the far terrain fades into the fog colour: it has to be the very colour the dome has at the horizon (1°)
        // – also between the vertices of a coarse dome and on a dome that turns (the storm, the nebula). The moments
        // are ones without lightning: it strikes in the first 4.1 s of every 5.
        double sinHorizon = Math.sin(Math.toRadians(1));
        Skies.Frame f = new Skies.Frame();
        double[] v = new double[8];
        for (String id : Skies.IDS) {
            for (float time : new float[]{0f, 0.26f, 0.5f}) {
                for (double seconds : new double[]{4.5, 64.5, 1234.5}) {
                    Skies.frame(id, seconds, time, 0f, true, f);
                    int onHorizon = 0;
                    for (int q = 0; q + 3 < f.domeEnd && q + 3 < f.vertices; q += 4) {
                        for (int k = 0; k < 4; k++) {
                            int i = q + k;
                            double x = f.xyz[i * 3], y = f.xyz[i * 3 + 1], z = f.xyz[i * 3 + 2], l = Math.sqrt(x * x + y * y + z * z);
                            v[k * 2] = Math.abs(y / l - sinHorizon) < 1e-4 ? x / l : Double.NaN;
                            v[k * 2 + 1] = z / l;
                        }
                        for (int k = 0; k < 4; k++) {
                            int n = (k + 1) % 4;
                            if (Double.isNaN(v[k * 2])) continue;
                            onHorizon++;
                            same(f.argb[q + k], Skies.fog(f, v[k * 2], v[k * 2 + 1]), 1, id + " at a vertex");
                            if (Double.isNaN(v[n * 2])) continue;
                            // half-way along the edge the quad shows the mean of its two ends
                            int a = f.argb[q + k], b = f.argb[q + n];
                            int mean = ((a >> 16 & 255) + (b >> 16 & 255) + 1) / 2 << 16 | ((a >> 8 & 255) + (b >> 8 & 255) + 1) / 2 << 8 | ((a & 255) + (b & 255) + 1) / 2;
                            same(mean, Skies.fog(f, v[k * 2] + v[n * 2], v[k * 2 + 1] + v[n * 2 + 1]), 2, id + " between two vertices");
                        }
                    }
                    assertTrue(onHorizon >= 48, id + ": the dome has a ring at the horizon");
                }
            }
        }
    }

    private static void same(int drawn, int fog, int tolerance, String what) {
        for (int shift = 0; shift <= 16; shift += 8) {
            int d = Math.abs((drawn >> shift & 255) - (fog >> shift & 255));
            assertTrue(d <= tolerance, what + ": drawn " + Integer.toHexString(drawn & 0xFFFFFF) + ", fog " + Integer.toHexString(fog & 0xFFFFFF));
        }
    }

    @Test
    void theSkiesMoveWithoutJumps() {
        // two frames 1/60 s apart look almost the same wherever one looks: nothing pops in or out, no loop starts over
        // with a jump. Compared as the mean colour of 8 × 8 pixel blocks of a small picture (a shooting star or a
        // thin line may move by a pixel, a cloud or a moon may not appear at once). Only the storm is left out – its
        // lightning is meant to flash.
        for (int sky = 0; sky < Skies.IDS.length; sky++) {
            if (Skies.IDS[sky].equals("sky_storm")) continue;
            for (float time : new float[]{0.12f, 0.5f}) {
                for (int view = 0; view < 2; view++) {
                    double az = SkyPictures.VIEW[sky][0] + view * 150, up = view == 0 ? SkyPictures.VIEW[sky][1] : 38;
                    float[] last = null;
                    for (int i = 0; i <= 60; i++) {
                        double seconds = 58.9 + sky * 7.31 + i / 60.0;
                        float[] now = blocks(SkyPictures.view(sky, seconds, time, az, up, 128, 72, 1));
                        if (last != null) {
                            for (int k = 0; k < now.length; k++) {
                                assertTrue(Math.abs(now[k] - last[k]) <= 24f, Skies.IDS[sky] + " jumps at " + seconds + " s (block " + k / 3 % 16 + ", " + k / 48 + ")");
                            }
                        }
                        last = now;
                    }
                }
            }
        }
    }

    /** The mean colour of every 8 × 8 pixel block of a picture: r, g, b (0 … 255) per block. */
    private static float[] blocks(BufferedImage picture) {
        int w = picture.getWidth() / 8, h = picture.getHeight() / 8;
        float[] out = new float[w * h * 3];
        for (int y = 0; y < h * 8; y++) {
            for (int x = 0; x < w * 8; x++) {
                int c = picture.getRGB(x, y), o = (y / 8 * w + x / 8) * 3;
                out[o] += (c >> 16 & 255) / 64f;
                out[o + 1] += (c >> 8 & 255) / 64f;
                out[o + 2] += (c & 255) / 64f;
            }
        }
        return out;
    }
}
