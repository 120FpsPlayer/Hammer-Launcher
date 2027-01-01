package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.InputStream;
import java.util.Arrays;
import java.util.Random;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The faces of the cosmetics nobody can see are not drawn (tools/faces.py, {@link Cosmetics.Part#shut}) – and nobody can see it: every part of every thing
 * is drawn here twice from a few sides, whole and as the game draws it, and both pictures have to be the same.
 */
class FacesTest {
    private static final int N = 72, FACE = 4 * Cosmetics.STRIDE;

    /** A picture: how near (1 / distance) and which pixel of the texture. */
    private static final class Shot {
        final float[] near = new float[N * N];
        final int[] color = new int[N * N];

        void clear() {
            Arrays.fill(near, 0);
            Arrays.fill(color, 0);
        }
    }

    private static final float[] RIGHT = new float[3], UP = new float[3], LOOK = new float[3];

    /** Draws faces as seen from e, looking at c (blocks); cull: the ones of closed boxes that look away are left out as the game does it. */
    private static void draw(Shot out, float[] q, boolean[] shut, float[] e, float[] c, float zoom, BufferedImage tex) {
        float lx = c[0] - e[0], ly = c[1] - e[1], lz = c[2] - e[2], l = (float) Math.sqrt(lx * lx + ly * ly + lz * lz);
        LOOK[0] = lx / l; LOOK[1] = ly / l; LOOK[2] = lz / l;
        float hx = Math.abs(LOOK[1]) > 0.9f ? 1 : 0, hy = 1 - hx; // some other way than the look
        RIGHT[0] = LOOK[1] * 0 - LOOK[2] * hy; RIGHT[1] = LOOK[2] * hx; RIGHT[2] = LOOK[0] * hy - LOOK[1] * hx;
        float r = (float) Math.sqrt(RIGHT[0] * RIGHT[0] + RIGHT[1] * RIGHT[1] + RIGHT[2] * RIGHT[2]);
        for (int i = 0; i < 3; i++) RIGHT[i] /= r;
        UP[0] = RIGHT[1] * LOOK[2] - RIGHT[2] * LOOK[1]; UP[1] = RIGHT[2] * LOOK[0] - RIGHT[0] * LOOK[2]; UP[2] = RIGHT[0] * LOOK[1] - RIGHT[1] * LOOK[0];
        float[] x = new float[4], y = new float[4], w = new float[4];
        for (int f = 0; f + FACE <= q.length; f += FACE) {
            if (shut != null && shut[f / FACE] && Cosmetics.away(q, f, e[0], e[1], e[2], 0.25f)) continue;
            boolean behind = false;
            for (int k = 0; k < 4; k++) {
                int i = f + k * Cosmetics.STRIDE;
                float px = q[i] - e[0], py = q[i + 1] - e[1], pz = q[i + 2] - e[2];
                float d = px * LOOK[0] + py * LOOK[1] + pz * LOOK[2];
                behind |= d < 0.01f;
                w[k] = 1 / d;
                x[k] = (px * RIGHT[0] + py * RIGHT[1] + pz * RIGHT[2]) * w[k] * zoom + N / 2f;
                y[k] = (px * UP[0] + py * UP[1] + pz * UP[2]) * w[k] * zoom + N / 2f;
            }
            if (behind) continue;
            for (int t = 0; t < 2; t++) {
                int a = 0, b = t + 1, d = t + 2;
                float area = (x[b] - x[a]) * (y[d] - y[a]) - (x[d] - x[a]) * (y[b] - y[a]);
                if (Math.abs(area) < 1e-7f) continue;
                int x0 = Math.max(0, (int) Math.floor(Math.min(x[a], Math.min(x[b], x[d])))), x1 = Math.min(N - 1, (int) Math.ceil(Math.max(x[a], Math.max(x[b], x[d]))));
                int y0 = Math.max(0, (int) Math.floor(Math.min(y[a], Math.min(y[b], y[d])))), y1 = Math.min(N - 1, (int) Math.ceil(Math.max(y[a], Math.max(y[b], y[d]))));
                for (int py = y0; py <= y1; py++) for (int px = x0; px <= x1; px++) {
                    float sx = px + 0.5f, sy = py + 0.5f;
                    float wb = ((sx - x[a]) * (y[d] - y[a]) - (x[d] - x[a]) * (sy - y[a])) / area, wd = ((x[b] - x[a]) * (sy - y[a]) - (sx - x[a]) * (y[b] - y[a])) / area, wa = 1 - wb - wd;
                    if (wa < -1e-4f || wb < -1e-4f || wd < -1e-4f) continue;
                    float n = wa * w[a] + wb * w[b] + wd * w[d];
                    int at = py * N + px;
                    if (n <= out.near[at]) continue;
                    int ia = f + a * Cosmetics.STRIDE, ib = f + b * Cosmetics.STRIDE, id = f + d * Cosmetics.STRIDE;
                    float u = (wa * w[a] * q[ia + 3] + wb * w[b] * q[ib + 3] + wd * w[d] * q[id + 3]) / n, v = (wa * w[a] * q[ia + 4] + wb * w[b] * q[ib + 4] + wd * w[d] * q[id + 4]) / n;
                    int argb = tex.getRGB(Math.max(0, Math.min(tex.getWidth() - 1, (int) (u * tex.getWidth()))), Math.max(0, Math.min(tex.getHeight() - 1, (int) (v * tex.getHeight()))));
                    if (argb >>> 24 < 26) continue; // (the game cuts out what is fainter than a tenth)
                    out.near[at] = n;
                    out.color[at] = argb;
                }
            }
        }
    }

    @Test
    void nobodySeesWhatIsLeftOut() throws Exception {
        Random random = new Random(7);
        Shot whole = new Shot(), ours = new Shot();
        long there = 0, drawn = 0, pixels = 0, other = 0;
        String worst = "";
        int most = 0;
        for (Cosmetics.Item item : Cosmetics.items()) {
            BufferedImage tex;
            try (InputStream in = FacesTest.class.getResourceAsStream("/assets/hammerclient/" + item.texture())) {
                assertNotNull(in, item.texture());
                tex = ImageIO.read(in);
            }
            for (Cosmetics.Part part : item.parts) {
                there += part.all.length / FACE;
                if (part.traits == null) {
                    drawn += part.all.length / FACE;
                    continue;
                }
                float[] low = {9, 9, 9}, high = {-9, -9, -9}, c = new float[3], e = new float[3];
                for (int i = 0; i < part.all.length; i += Cosmetics.STRIDE) for (int k = 0; k < 3; k++) {
                    low[k] = Math.min(low[k], part.all[i + k]);
                    high[k] = Math.max(high[k], part.all[i + k]);
                }
                float size = 0.05f;
                for (int k = 0; k < 3; k++) {
                    c[k] = (low[k] + high[k]) / 2;
                    size = Math.max(size, high[k] - low[k]);
                }
                for (int view = 0; view < 3; view++) {
                    double turn = random.nextDouble() * Math.PI * 2, tilt = Math.asin(random.nextDouble() * 2 - 1), far = size * (1.2 + random.nextDouble() * 2) + 0.4;
                    e[0] = c[0] + (float) (Math.cos(turn) * Math.cos(tilt) * far);
                    e[1] = c[1] + (float) (Math.sin(tilt) * far);
                    e[2] = c[2] + (float) (Math.sin(turn) * Math.cos(tilt) * far);
                    float zoom = (float) (N * 0.62 * far / size);
                    whole.clear();
                    ours.clear();
                    draw(whole, part.all, null, e, c, zoom, tex);
                    draw(ours, part.quads, part.shut, e, c, zoom, tex);
                    int bad = 0;
                    for (int i = 0; i < N * N; i++) {
                        if (whole.near[i] == 0 && ours.near[i] == 0) continue;
                        pixels++;
                        if (Math.abs(whole.near[i] - ours.near[i]) > 1e-3f * whole.near[i]) bad++;
                    }
                    other += bad;
                    if (bad > most) {
                        most = bad;
                        worst = item.slot + "/" + item.id + " part " + item.parts.indexOf(part) + ": " + bad + " of " + N * N;
                    }
                    if (view == 0) for (int f = 0; f + FACE <= part.quads.length; f += FACE) if (part.shut == null || !part.shut[f / FACE] || !Cosmetics.away(part.quads, f, e[0], e[1], e[2], 0.25f)) drawn++;
                }
            }
        }
        System.out.println("faces: " + there + " painted, " + drawn + " drawn from one side; pixels " + pixels + ", other than before " + other + "; the most in one picture: " + worst);
        assertTrue(other <= pixels / 20_000, "seen: " + other + " of " + pixels + " pixels, the most in " + worst);
        assertTrue(drawn < there * 0.85, drawn + " of " + there);
    }

    /** Far away the box on a face may be too small to be drawn: then the face under it is there again. */
    @Test
    void farAwayNothingHasAHole() {
        int pressed = 0;
        for (Cosmetics.Item item : Cosmetics.items()) for (Cosmetics.Part part : item.parts) {
            if (part.traits == null) continue;
            assertEquals(part.all.length / FACE, part.traits.length, item.id);
            if (part.shut != null) assertEquals(part.quads.length / FACE, part.shut.length, item.id);
            for (byte t : part.traits) if ((t & Cosmetics.PRESSED) != 0) pressed++;
            int look = 64 | 3;
            float[] far = FarLook.quads(part, look);
            boolean[] shut = FarLook.shut(part, look);
            if (shut != null) assertEquals(far.length / FACE, shut.length, item.id);
            int kept = 0;
            for (int i = 0; i + FACE <= part.all.length; i += FACE) if (FarLook.size(part.all, i, FarLook.STEPS[3]) >= FarLook.STEPS[3]) kept++;
            assertEquals(kept, far.length / FACE, item.id);
        }
        assertTrue(pressed > 500, "pressed faces: " + pressed);
    }

    /** What hangs on another part is worked out from where that one is – kept while a thing is drawn, and to the last bit what it would be anew. */
    @Test
    void jointsAreWorkedOutOnce() {
        Cosmetics.Motion m = new Cosmetics.Motion();
        for (int i = 0; i < 40; i++) m.advance(i * 1.7f, i > 20, i % 9 == 0, 0.2, i * 13, i * 0.1);
        float[] kept = new float[16], anew = new float[16], s1 = new float[Cosmetics.MOVE], s2 = new float[Cosmetics.MOVE];
        int children = 0;
        for (Cosmetics.Item item : Cosmetics.items()) {
            if (item.slot.equals(Cosmetics.PET)) continue;
            boolean[] there = new boolean[item.parts.size()];
            float[][] want = new float[item.parts.size()][];
            for (int i = 0; i < there.length; i++) {
                there[i] = Cosmetics.wornMatrix(item, i, m, 0.1f, anew, s2);
                want[i] = anew.clone();
                if (item.parts.get(i).parent >= 0) children++;
            }
            Cosmetics.begin(item, m);
            for (int i = there.length - 1; i >= 0; i--) { // (in any order)
                assertEquals(there[i], Cosmetics.wornMatrix(item, i, m, 0.1f, kept, s1), item.id);
                if (there[i]) assertTrue(Arrays.equals(want[i], kept), item.slot + "/" + item.id + " part " + i);
            }
            Cosmetics.end();
        }
        assertTrue(children > 300, "parts that hang on others: " + children);
    }

    /** What never moves is one part – and stands where it stood. */
    @Test
    void whatNeverMovesIsOnePart() {
        int parts = 0, pieces = 0;
        for (Cosmetics.Item item : Cosmetics.items()) {
            if (item.slot.equals(Cosmetics.PET)) continue;
            parts += item.parts.size();
            pieces += item.pieces;
            long still = item.parts.stream().filter(Cosmetics.Part::still).count();
            assertTrue(still <= 24, item.slot + "/" + item.id + ": " + still); // (arms, legs, glow, armour over it: a few kinds)
        }
        System.out.println("parts of what is worn: " + pieces + " → " + parts);
        assertTrue(parts < pieces * 0.75, pieces + " → " + parts);
    }
}
