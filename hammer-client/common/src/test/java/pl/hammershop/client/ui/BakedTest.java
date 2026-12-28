package pl.hammershop.client.ui;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Gfx;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.core.Fmt;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.preview.FakePlatform;

import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Random;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** What is kept from one frame for the next must be the very same picture – and what changes must never be taken from there. */
class BakedTest {
    /** Writes down every shape it is given. */
    private static final class Recorder implements Gfx {
        final List<float[]> xy = new ArrayList<>(), uv = new ArrayList<>();
        final List<int[]> argb = new ArrayList<>();
        double scale = 3;

        public int width() {
            return 640;
        }

        public int height() {
            return 360;
        }

        public double guiScale() {
            return scale;
        }

        public void fill(int x1, int y1, int x2, int y2, int argb) {
        }

        public void gradient(int x1, int y1, int x2, int y2, int argbTop, int argbBottom) {
        }

        public void image(String texture, int x, int y, int w, int h, float u, float v, int uw, int vh, int texW, int texH, int argb) {
        }

        public int mcTextWidth(String text) {
            return text.length() * 6;
        }

        public void mcText(String text, int x, int y, int argb, boolean shadow) {
        }

        public void item(Object stack, int x, int y) {
        }

        public void push() {
        }

        public void pop() {
        }

        public void translate(float x, float y) {
        }

        public void scale(float sx, float sy) {
        }

        public void rotate(float radians) {
        }

        public void mesh(String texture, float[] xy, float[] uv, int[] argb, int corners) {
            this.xy.add(Arrays.copyOf(xy, corners * 2));
            this.uv.add(texture == null ? new float[0] : Arrays.copyOf(uv, corners * 2));
            this.argb.add(Arrays.copyOf(argb, corners));
        }

        public String glass() {
            return "glass_behind";
        }

        public void clip(int x1, int y1, int x2, int y2) {
        }

        public void unclip() {
        }
    }

    @BeforeAll
    static void init() throws Exception {
        Hammer.init(new FakePlatform(Files.createTempDirectory("hammer-baked-test")));
    }

    @AfterEach
    void defaults() {
        Hammer.config().glass = new Config().glass;
        Hammer.config().glassShadow = new Config().glassShadow;
        Baked.clear();
    }

    /** One frame of a HUD: plates of several kinds, moved and scaled as modules are; `step` changes one of them. */
    private static Recorder frame(int step, double scale) {
        Recorder g = new Recorder();
        g.scale = scale;
        Draw d = new Draw(g);
        for (int i = 0; i < 12; i++) {
            d.push();
            d.translate(5.3f + i * 31.7f, 4 + i * 17.2f);
            d.scale(0.8f + i * 0.07f);
            Glass.plate(d, 0, 0, 40 + i * 6, 12 + i % 4 * 9, 6, i == 3 ? 0.4f + step * 0.01f : 1f, i % 5 == 0 ? 0x3366CC : -1);
            if (i % 3 == 0) Glass.panel(d, 2, 30, 90, 44, 9, 1f);
            if (i % 4 == 1) Glass.tile(d, 1, 2, 50, 20, 5, 0.3f, i / 12f);
            d.pop();
        }
        return g;
    }

    private static void same(Recorder a, Recorder b, String when) {
        assertEquals(a.xy.size(), b.xy.size(), when);
        for (int i = 0; i < a.xy.size(); i++) {
            assertArrayEquals(a.xy.get(i), b.xy.get(i), when + " – shape " + i);
            assertArrayEquals(a.uv.get(i), b.uv.get(i), when + " – picture of shape " + i);
            assertArrayEquals(a.argb.get(i), b.argb.get(i), when + " – colours of shape " + i);
        }
    }

    @Test
    void aKeptShapeIsTheSameToTheLastCorner() {
        for (String style : new String[] {"light", "dark", "color"}) {
            Hammer.config().glass = style;
            Baked.clear();
            Recorder made = frame(0, 3);
            frame(0, 3); // the second time everything is kept
            assertTrue(Baked.kept() > 5000, "kept: " + Baked.kept());
            same(made, frame(0, 3), style + ", kept");
            // one plate fades: it is drawn anew, the others stay as they were
            Recorder faded = frame(7, 3);
            Baked.clear();
            same(frame(7, 3), faded, style + ", one of them changed");
            // another size of the interface: nothing of the old one is used
            frame(7, 3);
            Recorder small = frame(7, 2);
            Baked.clear();
            same(frame(7, 2), small, style + ", another GUI scale");
        }
        // a setting that is changed shows at once
        frame(0, 3);
        frame(0, 3);
        Hammer.config().glassShadow = 90;
        Recorder darker = frame(0, 3);
        Baked.clear();
        same(frame(0, 3), darker, "another shadow");
    }

    @Test
    void whatChangesAllTheTimeIsNeverKeptAndTheRestHasALimit() {
        Recorder g = new Recorder();
        Draw d = new Draw(g);
        for (int i = 0; i < 3000; i++) Glass.plate(d, 0, 0, 40, 12, 6, 0.2f + i * 0.0002f, -1);
        int after = Baked.kept();
        assertTrue(after < 12_000, "of a plate that fades only the few steps it shows twice stay: " + after);
        for (int i = 0; i < 4000; i++) for (int twice = 0; twice < 2; twice++) Glass.plate(d, 0, 0, 30 + i * 0.5f % 300, 12 + i % 50, 6, 1f, i);
        assertTrue(Baked.kept() <= 200_000, "never more than its limit: " + Baked.kept());
    }

    @Test
    void numbersReadAsBefore() {
        boolean comma = Fmt.comma;
        try {
            Random r = new Random(7);
            for (int i = 0; i < 20_000; i++) {
                double v = (r.nextDouble() - 0.5) * Math.pow(10, r.nextInt(8));
                int n = r.nextInt(4);
                Fmt.comma = false;
                String was = String.format(Locale.ROOT, "%." + n + "f", v);
                assertEquals(was, Fmt.num(v, n), v + " with " + n);
                Fmt.comma = true;
                assertEquals(was.replace('.', ','), Fmt.num(v, n));
            }
            for (long s : new long[] {0, 5, 59, 60, 61, 599, 600, 3599, 3600, 3661, 36_000, 360_000}) {
                long h = s / 3600, m = s % 3600 / 60;
                assertEquals(h > 0 ? String.format("%d:%02d:%02d", h, m, s % 60) : String.format("%d:%02d", m, s % 60), Fmt.clock(s));
            }
        } finally {
            Fmt.comma = comma;
        }
    }

    @Test
    void wordsTakeTheirPartsInOrder() {
        Lang.load("pl_pl");
        String text = Lang.t("welcome.text");
        assertTrue(text.contains("%s"), text);
        assertEquals(text.replace("%s", "a%s$1\\b"), Lang.t("welcome.text", "a%s$1\\b"));
        assertEquals(text, Lang.t("welcome.text")); // nothing given: as it is written
        assertEquals("nie.ma.takiego", Lang.t("nie.ma.takiego", 1));
        assertTrue(Lang.has("welcome.title") && !Lang.has("hammerclient.welcome.title"));
    }
}
