package pl.hammershop.client.ui;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Gfx;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.module.HudCanvas;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.preview.FakePlatform;
import pl.hammershop.client.preview.Java2DGfx;

import java.awt.image.BufferedImage;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The HUD written down and put together into a few draws is the same picture as the HUD drawn piece by piece: every module alone,
 * all of them at once, in every look, with keys held down.
 */
class SketchTest {
    static FakePlatform platform;
    private static final int W = 960, H = 620;

    @BeforeAll
    static void init() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-sketch"));
        Hammer.init(platform);
    }

    @BeforeEach
    void fresh() {
        for (Module m : Modules.ALL) m.setEnabled(false);
        platform.inWorld = true;
    }

    @AfterEach
    void tidy() {
        for (Module m : Modules.ALL) {
            m.data().enabled = null;
            m.data().x = m.data().y = -1;
            m.data().values.clear();
        }
        Hammer.config().glass = "light";
        sharp(false);
        assertEquals(0, Hammer.problemCount(), "something failed while drawing (see the log)");
    }

    /** A ground with edges in it: what is see-through shows them. */
    private static BufferedImage ground() {
        BufferedImage i = new BufferedImage(W, H, BufferedImage.TYPE_INT_RGB);
        for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) i.setRGB(x, y, (x / 24 + y / 24) % 2 == 0 ? 0x79A6FF : 0x5E8F35);
        return i;
    }

    private static Java2DGfx surface() {
        Java2DGfx g = new Java2DGfx(W, H, 2);
        g.behind(ground());
        return g;
    }

    private static List<Sketch> sketches(Gfx on, boolean editor) {
        List<Sketch> out = new ArrayList<>();
        Draw probe = new Draw(on);
        float sw = on.width(), sh = on.height();
        // (twice: the stacks know how large the modules are only after they have been drawn once)
        for (int round = 0; round < 2; round++) {
            out.clear();
            Hammer.arrangeHud(probe, sw, sh, editor);
            for (HudModule m : Modules.HUD) {
                if (!m.enabled()) continue;
                Sketch s = new Sketch().begin(on);
                Draw d = new Draw(s);
                d.push();
                d.translate(m.left(sw), m.top(sh));
                d.scale(m.size());
                m.render(new HudCanvas(d, platform, platform, editor, true));
                d.pop();
                out.add(s);
            }
        }
        return out;
    }

    /** One piece after another, in the order they were drawn. */
    private static void plainly(Sketch s, Gfx g) {
        for (int i = 0; i < s.count; i++) {
            Sketch.Op o = s.ops[i];
            if (o.clip != null) g.clip(o.clip[0], o.clip[1], o.clip[2], o.clip[3]);
            if (o.kind == Sketch.MESH) {
                g.mesh(o.texture, Arrays.copyOfRange(s.xy, o.from * 2, (o.from + o.corners) * 2), Arrays.copyOfRange(s.uv, o.from * 2, (o.from + o.corners) * 2), Arrays.copyOfRange(s.argb, o.from, o.from + o.corners), o.corners);
            } else {
                g.push();
                g.translate(o.e, o.f);
                g.scale(o.a, o.d);
                if (o.kind == Sketch.ITEM) g.item(o.what, o.x, o.y);
                else g.mcText((String) o.what, o.x, o.y, o.argb, o.shadow);
                g.pop();
            }
            if (o.clip != null) g.unclip();
        }
    }

    /** {the largest difference of a colour, how many pixels differ by more than `from`}. */
    private static int[] difference(BufferedImage a, BufferedImage b, int from) {
        int most = 0, many = 0;
        for (int y = 0; y < a.getHeight(); y++) {
            for (int x = 0; x < a.getWidth(); x++) {
                int p = a.getRGB(x, y), q = b.getRGB(x, y);
                if (p == q) continue;
                int d = Math.max(Math.abs((p >> 16 & 255) - (q >> 16 & 255)), Math.max(Math.abs((p >> 8 & 255) - (q >> 8 & 255)), Math.abs((p & 255) - (q & 255))));
                most = Math.max(most, d);
                if (d > from) many++;
            }
        }
        return new int[] {most, many};
    }

    private static int[] compare(boolean editor) {
        Java2DGfx one = surface(), all = surface();
        all.glass(); // (the blurred picture behind the glass is made here, before anything is drawn)
        List<Sketch> s = sketches(one, editor);
        for (Sketch k : s) plainly(k, one);
        SketchBook book = new SketchBook();
        book.compose(s);
        book.draw(all);
        return difference(one.image, all.image, 3);
    }

    /** What must be exactly the same: everything but the shadows and glows under the plates. */
    private static void sharp(boolean on) {
        Hammer.config().glassShadow = on ? 0 : new pl.hammershop.client.core.Config().glassShadow;
    }

    private static final String[] LOOKS = {"light", "dark", "color", "classic"};

    @Test
    void everyModuleAloneIsTheSamePicture() {
        for (String look : new String[] {"light", "classic"}) {
            Hammer.config().glass = look;
            for (HudModule m : Modules.HUD) {
                m.setEnabled(true);
                sharp(true);
                int[] d = compare(true);
                assertTrue(d[0] <= 3 || m.id.equals("keystrokes") && d[0] <= 40, look + " / " + m.id + ": " + d[0] + ", " + d[1] + " pixels");
                // all shadows lie under all plates now, not on the rim of the plate beside them: a shade nobody sees
                sharp(false);
                d = compare(true);
                assertTrue(d[0] <= 40 && d[1] <= 6000, look + " / " + m.id + " with its shadows: " + d[0] + ", " + d[1] + " pixels");
                m.setEnabled(false);
            }
        }
    }

    @Test
    void allAtOnceInEveryLook() {
        for (HudModule m : Modules.HUD) if (m.stacked()) m.setEnabled(true);
        Modules.byId("keystrokes").setEnabled(false); // (a held key glows: see above)
        for (String look : LOOKS) {
            Hammer.config().glass = look;
            sharp(true);
            int[] d = compare(true);
            assertTrue(d[0] <= 3, look + ": " + d[0] + ", " + d[1] + " pixels");
            sharp(false);
            d = compare(true);
            assertTrue(d[0] <= 80, look + " with the shadows: " + d[0] + ", " + d[1] + " pixels");
        }
    }

    @Test
    void modulesLaidOnEachOtherKeepTheirOrder() {
        HudModule a = (HudModule) Modules.byId("coords"), b = (HudModule) Modules.byId("potions"), c = (HudModule) Modules.byId("armor"), e = (HudModule) Modules.byId("compass");
        for (HudModule m : new HudModule[] {a, b, c, e}) {
            m.setEnabled(true);
            m.data().x = 0.3f;
            m.data().y = 0.3f;
        }
        sharp(true);
        int[] d = compare(true);
        assertTrue(d[0] <= 3, "laid on each other: " + d[0] + ", " + d[1] + " pixels");
    }

    @Test
    void theUsualHudIsAHandfulOfDraws() {
        for (String id : new String[] {"fps", "cps", "coords", "keystrokes", "clock"}) Modules.byId(id).setEnabled(true);
        SketchBook book = new SketchBook();
        List<Sketch> all = sketches(surface(), false);
        book.compose(all);
        assertTrue(book.draws() <= 8, book.draws() + " draws:\n" + book);
        int corners = book.corners();
        assertTrue(corners > 1000, "and it is all there");
        // one number changes: only the mesh with the numbers is another one
        int[] before = book.versions();
        platform.fps = 204; // (as wide as 240: the plate stays as it is)
        List<Sketch> next = sketches(surface(), false);
        platform.fps = 240;
        assertEquals(all.size(), next.size());
        book.compose(next);
        int[] after = book.versions();
        int changed = 0;
        for (int i = 0; i < before.length; i++) if (before[i] != after[i]) changed++;
        assertEquals(1, changed, "meshes that had to be sent again for one number:\n" + book);
    }

    @Test
    void aSketchKnowsItselfAgain() {
        HudModule m = (HudModule) Modules.byId("coords");
        m.setEnabled(true);
        Java2DGfx g = surface();
        Sketch one = sketches(g, false).get(0), two = sketches(g, false).get(0);
        assertTrue(one.same(two), "nothing has changed");
        m.data().x = 0.5f;
        m.data().y = 0.5f;
        assertFalse(one.same(sketches(g, false).get(0)), "it stands somewhere else");
    }

    @Test
    void theSpaceIsTheGamesOwn() {
        Java2DGfx g = surface();
        Sketch s = new Sketch().begin(g);
        s.push();
        s.translate(10, 20);
        s.scale(2, 2);
        s.rotate((float) Math.PI / 2);
        s.translate(3, 0);
        s.fill(0, 0, 4, 1, 0xFFFF0000);
        s.pop();
        s.fill(0, 0, 1, 1, 0xFF00FF00);
        // (3, 0) turned by a quarter clockwise is (0, 3); doubled and moved: (10, 26)
        assertEquals(10f, s.xy[0], 1e-4f);
        assertEquals(26f, s.xy[1], 1e-4f);
        assertEquals(8f, s.xy[2], 1e-4f, "its left lower corner looks to the left now");
        assertEquals(1, s.count, "both are plain colour: one piece");
        assertEquals(0f, s.xy[8], 1e-4f);
        // out of the clip: not drawn at all
        s.clip(500, 300, 510, 310);
        s.fill(0, 0, 50, 50, 0xFF0000FF);
        s.unclip();
        assertEquals(1, s.count);
    }
}
