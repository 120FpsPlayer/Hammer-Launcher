package pl.hammershop.client.preview;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Styles208;
import pl.hammershop.client.core.Styles208Things;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.screens.StyleForgeScreen;
import pl.hammershop.client.ui.Ui;

import java.io.File;
import java.nio.file.Files;
import java.util.HashMap;

import static org.junit.jupiter.api.Assertions.*;

/** The window „Kuźnia stylów” with made-up pictures ({@link MadeTextures}): every page draws, a click dresses a thing, a code goes to a friend and back. */
class StyleForgeScreenTest {
    private static final int W = 1366, H = 768;
    private static FakePlatform platform;
    private static File out;

    @BeforeAll
    static void init() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-forge"));
        platform.textures = new MadeTextures();
        out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
        out.mkdirs();
    }

    @BeforeEach
    void fresh() {
        Hammer.init(platform);
        platform.missing.clear();
        Hammer.input().reset();
        for (Styles208Things.Thing t : Styles208Things.things()) Modules.styleForge.set(t.id(), null);
        while (!Modules.styleForge.saved().isEmpty()) Modules.styleForge.forget(0);
        platform.copied = null;
    }

    private static Java2DGfx frame(StyleForgeScreen s, int w, int h, float x, float y) {
        Java2DGfx g = new Java2DGfx(w, h, 2);
        int before = Hammer.problemCount();
        assertTrue(Hammer.renderScreen(s, g, x, y), "the forge drew");
        assertEquals(before, Hammer.problemCount(), "nothing went wrong");
        return g;
    }

    private static StyleForgeScreen open(String what) {
        StyleForgeScreen s = new StyleForgeScreen(what);
        s.state.probe = new HashMap<>();
        s.state.opened = System.nanoTime() - 4_000_000_000L;
        s.opened();
        platform.shown = s;
        frame(s, W, H, 0, 0);
        frame(s, W, H, 0, 0);
        return s;
    }

    private static void click(StyleForgeScreen s, String id) {
        float[] r = s.state.probe.get(id);
        assertNotNull(r, "„" + id + "” is there: " + s.state.probe.keySet());
        float k = Ui.uiScale(new Java2DGfx(W, H, 2)), x = (r[0] + r[2] / 2) * k, y = (r[1] + r[3] / 2) * k;
        frame(s, W, H, x, y);
        Hammer.input().mouseDown(0);
        frame(s, W, H, x, y);
        Hammer.input().mouseUp(0);
        frame(s, W, H, x, y);
    }

    @Test
    void everyPageDrawsAtEverySizeInBothLanguages() throws Exception {
        for (Styles208Things.Thing t : Styles208Things.things()) {
            StyleForgeScreen s = open(t.id());
            assertEquals(t.id(), s.shown());
            for (int i = 0; i < 6; i++) frame(s, W, H, 400, 300);
            if (t.id().equals("sword")) frame(s, W, H, 0, 0).save(new File(out, "F-kuznia.png"));
        }
        for (String more : new String[] {"hit", "hitbox", "sword"}) {
            for (int[] size : new int[][] {{1920, 1080}, {854, 480}, {640, 480}}) {
                StyleForgeScreen s = open(more);
                frame(s, size[0], size[1], 10, 10);
            }
        }
        platform.textures = null;
        try {
            // pictures that cannot be reached: the window still opens, nothing breaks
            frame(open("sword"), W, H, 0, 0);
        } finally {
            platform.textures = new MadeTextures();
        }
    }

    @Test
    void aClickDressesAThingAndAsInTheGameTakesItOffAgain() {
        StyleForgeScreen s = open("sword");
        String look = Styles208.STYLES.get(2).id();
        click(s, "look." + look);
        assertEquals(look, Hammer.style("sword").look().id());
        assertNull(Hammer.style("tools"), "only the sword");
        click(s, "look.game");
        assertNull(Hammer.style("sword"), "as in the game");
        Modules.styleForge.set("sword", new Styles208.Spec(look, -1, 0, 0, 100, false, 50));
        Modules.styleForge.setEnabled(false);
        assertNull(Hammer.style("sword"), "the module off: everything is the game's");
        Modules.styleForge.setEnabled(true);
        assertNotNull(Hammer.style("sword"), "and what was chosen is kept");
    }

    @Test
    void aCodeGoesToAFriendAndBack() {
        StyleForgeScreen s = open("totem");
        Styles208.Spec mine = new Styles208.Spec(Styles208.STYLES.get(5).id(), 0x22CC88, 60, 20, 125, true, 50);
        Modules.styleForge.set("totem", mine);
        frame(s, W, H, 0, 0);
        click(s, "send");
        assertEquals(Styles208.code("totem", mine), platform.copied);
        Modules.styleForge.set("totem", null);
        StyleForgeScreen friend = open("sword");
        platform.clip = "masz: nic";
        click(friend, "paste");
        assertNull(Hammer.style("totem"), "no code there");
        platform.clip = platform.copied;
        click(friend, "paste");
        assertEquals(mine, Hammer.style("totem"));
        assertEquals("totem", friend.shown(), "it goes to the thing the code is for");
    }
}
