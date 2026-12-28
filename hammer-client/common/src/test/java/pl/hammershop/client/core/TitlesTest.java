package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

/** Tytuły nad nickiem: every title has its picture in both languages, and the quads lie where the game paints them right. */
class TitlesTest {
    /** The eight with a plate and sparks, the owner's „CEO”, „Hammer+” and the seasons' own. */
    private static final List<String> BEST = List.of("title_legend", "title_boss", "title_dragonslayer", "title_nolife", "title_og", "title_champion", "title_creator", "title_millionaire", "title_ceo", "title_plus",
            "title_s1phoenix", "title_s1smith", "title_s2winter", "title_s2heart", "title_s3abyss", "title_s3diver");

    private static final List<String> ALL = Styles.ids(Styles.TITLE);

    @Test
    void everyTitleOfTheListHasItsLook() {
        assertEquals(30, Styles.TITLES.size());
        assertEquals(36, ALL.size(), "two a season beside them");
        Set<String> names = new HashSet<>(), icons = new HashSet<>(), colours = new HashSet<>();
        for (String id : ALL) {
            Titles.Title t = Titles.title(id);
            assertNotNull(t, id);
            assertTrue(names.add(t.pl()), id);
            assertTrue(icons.add("" + t.icon()), id + " has a picture of its own");
            assertTrue(colours.add(t.from() + "/" + t.to()), id + " has colours of its own");
            assertEquals(BEST.contains(id), t.plate(), id);
            for (String name : List.of(t.pl(), t.en())) {
                assertFalse(name.contains("[") || name.contains("]"), "no brackets, a title is no rank of a server: " + name);
                assertFalse(name.toLowerCase().matches(".*\\b(admin|mod|moderator|vip|owner|helper|staff)\\b.*"), name);
            }
        }
        assertNull(Titles.title("title_admin"));
        assertNull(Titles.title(null));
    }

    @Test
    void bothAtlasesHoldEveryTitleAtEveryLevel() throws Exception {
        for (boolean polish : new boolean[] {true, false}) {
            Titles.Sheet s = Titles.sheet(polish);
            BufferedImage im = ImageIO.read(TitlesTest.class.getResourceAsStream("/assets/hammerclient/textures/" + s.texture + ".png"));
            assertEquals(s.width, im.getWidth());
            assertEquals(s.height, im.getHeight());
            assertEquals(ALL.size(), s.rects.size());
            for (String id : ALL) {
                int[] r = s.rects.get(id);
                for (int[] l : s.levels) assertTrue(painted(im, l[0] + r[0] / l[2], l[1] + r[1] / l[2], r[2] / l[2], Titles.HEIGHT * Titles.UNIT / l[2]) > 0.2, id + " at " + l[2]);
                assertTrue(painted(im, s.maskX + r[0] / 2, s.maskY + r[1] / 2, r[2] / 2, Titles.HEIGHT * Titles.UNIT / 2) > 0.1, id + ": the light's mask");
            }
            assertTrue(painted(im, s.sparkX, s.sparkY, s.sparkSize, s.sparkSize) > 0.03);
        }
    }

    private static double painted(BufferedImage im, int x, int y, int w, int h) {
        int n = 0;
        for (int j = 0; j < h; j++) for (int i = 0; i < w; i++) if ((im.getRGB(x + i, y + j) >>> 24) > 100) n++;
        return n / (double) (w * h);
    }

    @Test
    void aFarTitleTakesTheSmallPicture() {
        Titles.Sheet s = Titles.sheet(true);
        // 1080 pixels high, 70 degrees: four blocks away (F5) the big one, a street away the smallest
        assertEquals(1, s.levels[Titles.level(s, Titles.pixels(2, 1080, 70))][2]);
        assertEquals(1, s.levels[Titles.level(s, Titles.pixels(4, 1080, 70))][2]);
        assertEquals(2, s.levels[Titles.level(s, Titles.pixels(10, 1080, 70))][2]);
        assertEquals(8, s.levels[Titles.level(s, Titles.pixels(60, 1080, 70))][2]);
        assertTrue(Titles.level(s, Titles.pixels(30, 1080, 15)) < Titles.level(s, Titles.pixels(30, 1080, 70)), "the zoom brings the bigger one back");
        assertTrue(Titles.pixels(10, 1080, Double.NaN) > 0);
    }

    @Test
    void theLightLiesOnThePictureAndComesAfterIt() {
        Titles.Sheet s = Titles.sheet(true);
        Titles.Shape shape = new Titles.Shape();
        int most = 0;
        for (String id : ALL) {
            float half = Titles.half(s, id), top = Titles.HEIGHT * Titles.SCALE;
            for (int i = 0; i < 400; i++) {
                assertTrue(Titles.build(shape, s, id, i * 0.031, 5, 1, 4, 2, true));
                most = Math.max(most, shape.quads);
                assertTrue(shape.quads >= 1 && shape.quads <= Titles.MAX_QUADS);
                double painted = 0;
                for (int q = 0; q < shape.quads; q++) {
                    float[] c = shape.corners;
                    int at = q * 4 * Titles.Shape.FLOATS;
                    for (int k = 0; k < 4; k++) {
                        int v = at + k * Titles.Shape.FLOATS;
                        assertTrue(Math.abs(c[v]) <= half + 0.2 && c[v + 1] >= -0.2 && c[v + 1] <= top + 0.2, id);
                        assertTrue(c[v + 2] > 0.6 && c[v + 2] <= 1);
                        assertTrue(c[v + 3] >= 0 && c[v + 3] <= 1 && c[v + 4] >= 0 && c[v + 4] <= 1, id + ": inside the texture");
                    }
                    int f = Titles.Shape.FLOATS;
                    if (c[at + 2] == 1) painted += area(c, at, f);
                    if (c[at + 2] == 0.9985f) {
                        // a piece of light has the very same middle (of its corners 0 and 2) as a piece of the picture
                        boolean found = false;
                        for (int p = 0; p < q && !found; p++) {
                            int b = p * 4 * f;
                            found = c[b + 2] == 1 && Math.abs(c[b] + c[b + 2 * f] - c[at] - c[at + 2 * f]) < 1e-5;
                        }
                        assertTrue(found, id);
                    }
                }
                assertEquals(2 * half * top, painted, 1e-3, id + ": the picture is there once, without gaps");
            }
        }
        assertTrue(most > 6, "light and sparks: " + most);
    }

    private static double area(float[] c, int at, int f) {
        double a = 0;
        for (int k = 0; k < 4; k++) {
            int p = at + k * f, n = at + (k + 1) % 4 * f;
            a += c[p] * c[n + 1] - c[n] * c[p + 1];
        }
        return Math.abs(a) / 2;
    }

    @Test
    void aStillOrFarTitleIsOneQuad() {
        Titles.Sheet s = Titles.sheet(false);
        Titles.Shape shape = new Titles.Shape();
        for (int i = 0; i < 200; i++) {
            assertTrue(Titles.build(shape, s, "title_legend", i * 0.05, 1, 0.55f, 5, 2, false));
            assertEquals(1, shape.quads);
            assertEquals(140, shape.colors[0] >>> 24, 1);
            assertTrue(Titles.build(shape, s, "title_legend", i * 0.05, 1, 1, 40, 0.3f, true));
            assertEquals(1, shape.quads);
        }
        assertFalse(Titles.build(shape, s, "title_admin", 0, 1, 1, 5, 2, true));
        assertEquals(0, shape.quads);
    }
}
