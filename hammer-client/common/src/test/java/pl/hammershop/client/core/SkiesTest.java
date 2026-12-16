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
        assertEquals(28, Skies.IDS.length);
        assertEquals(6, Skies.FREE);
        assertEquals("sky_blue", Skies.IDS[0]);
        assertEquals("sky_hellfire", Skies.IDS[5]);
        assertEquals("sky_space", Skies.IDS[6]);
        assertEquals("sky_neon", Skies.IDS[23]);
        // the new ones come after the old (a player's stored pick stays the same sky)
        assertEquals(java.util.List.of("sky_ringworld", "sky_moonrise", "sky_comet", "sky_violet"), java.util.List.of(Skies.IDS).subList(24, 28));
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
                        // the default look (quality „Wysoka”) fits its budget whole: nothing is cut off
                        assertTrue(sky <= Skies.BUDGETS[Skies.Look.HIGH], id + " at " + time + ": " + sky + " vertices");
                        assertEquals(0, f.dropped, id + " at " + time + ": cut off at the budget");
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
    void theFogIsTheHorizonThatIsDrawnAroundTheLookDirection() {
        // the far terrain fades into the fog colour: it has to come from the colours the dome has at the horizon (1°)
        // around the look direction – the mean of the 45° to each side, the middle counting most, as the game has one
        // fog colour for a screen that shows about a hundred degrees. Also between the vertices of a coarse dome
        // and on a dome that turns (the storm, the nebula). The moments are ones without lightning: it strikes in
        // the first 4.1 s of every 5.
        double sinHorizon = Math.sin(Math.toRadians(1));
        int segments = 72, span = Skies.FOG_SPAN;
        Skies.Frame f = new Skies.Frame();
        int[] ring = new int[segments];
        boolean[] drawn = new boolean[segments];
        for (String id : Skies.IDS) {
            for (float time : new float[]{0f, 0.26f, 0.5f}) {
                for (double seconds : new double[]{4.5, 64.5, 1234.5}) {
                    Skies.frame(id, seconds, time, 0f, true, f);
                    // the ring as it is drawn: the colours at its vertices, every 5° from the first one found
                    java.util.Arrays.fill(drawn, false);
                    double first = Double.NaN;
                    int onHorizon = 0;
                    for (int i = 0; i < f.domeEnd && i < f.vertices; i++) {
                        double x = f.xyz[i * 3], y = f.xyz[i * 3 + 1], z = f.xyz[i * 3 + 2], l = Math.sqrt(x * x + y * y + z * z);
                        if (Math.abs(y / l - sinHorizon) > 1e-4) continue;
                        double az = Math.toDegrees(Math.atan2(x, -z));
                        if (Double.isNaN(first)) first = az;
                        double steps = (az - first) / 5;
                        assertEquals(Math.rint(steps), steps, 1e-3, id + ": the ring's vertices lie 5° apart");
                        int j = Math.floorMod((int) Math.rint(steps), segments);
                        if (drawn[j]) same(ring[j], f.argb[i], 0, id + ": one colour per vertex of the ring");
                        ring[j] = f.argb[i] & 0xFFFFFF;
                        drawn[j] = true;
                        onHorizon++;
                    }
                    assertTrue(onHorizon >= 48, id + ": the dome has a ring at the horizon");
                    // between the vertices of a coarse dome a quad shows the colours of its two ends mixed
                    for (int j = 0; j < segments; j++) {
                        if (drawn[j]) continue;
                        int a = j, b = j;
                        while (!drawn[Math.floorMod(a, segments)]) a--;
                        while (!drawn[Math.floorMod(b, segments)]) b++;
                        ring[j] = mix(ring[Math.floorMod(a, segments)], ring[Math.floorMod(b, segments)], (j - a) / (double) (b - a));
                    }
                    boolean calm = true;
                    for (int j = 1; j < segments; j++) calm &= ring[j] == ring[0];
                    for (double look = 0; look < 360; look += 7.3) {
                        double r = 0, g = 0, b = 0, sum = 0;
                        for (int j = 0; j < segments; j++) {
                            double away = Math.abs(Math.IEEEremainder(first + j * 5 - look, 360)) / 5;
                            double weight = Math.max(0, span - away);
                            r += weight * (ring[j] >> 16 & 255);
                            g += weight * (ring[j] >> 8 & 255);
                            b += weight * (ring[j] & 255);
                            sum += weight;
                        }
                        assertEquals(span * span, sum, 1e-6, "the weights of the horizon");
                        int mean = (int) Math.round(r / sum) << 16 | (int) Math.round(g / sum) << 8 | (int) Math.round(b / sum);
                        int fog = Skies.fog(f, Math.sin(Math.toRadians(look)), -Math.cos(Math.toRadians(look)));
                        // with the glow drawn along the horizon over the dome taken in as it is drawn
                        same(glow(f, mean), fog, 2, id + " looking " + look + "°");
                        if (calm) same(glow(f, ring[0]), fog, 0, id + ": a horizon of one colour is the fog colour");
                    }
                }
            }
        }
    }

    /** The dome's horizon with the frame's horizon glow over it, as {@link Skies#fog} mixes it. */
    private static int glow(Skies.Frame f, int rgb) {
        return f.glowK > 0 ? Skies.mixRgb(rgb, f.glowRgb, Math.min(0.45f, f.glowK * 0.5f)) : rgb;
    }

    private static int mix(int a, int b, double t) {
        int out = 0;
        for (int shift = 0; shift <= 16; shift += 8) {
            out |= (int) Math.round((a >> shift & 255) + ((b >> shift & 255) - (a >> shift & 255)) * t) << shift;
        }
        return out;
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
