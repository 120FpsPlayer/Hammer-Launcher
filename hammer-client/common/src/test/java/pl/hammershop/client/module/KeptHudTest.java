package pl.hammershop.client.module;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.preview.FakePlatform;
import pl.hammershop.client.preview.Java2DGfx;
import pl.hammershop.client.ui.Draw;

import java.nio.file.Files;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The HUD kept from frame to frame: what stands still is left alone, what changes is there at once. */
class KeptHudTest {
    static FakePlatform platform;
    private static final long MS = 1_000_000;

    /** A module that says how often it was asked. */
    static final class Probe extends HudModule {
        int drawn;
        String text = "1";
        boolean lively, broken;

        Probe() {
            super("fps", "fps", true, Anchor.TOP_LEFT);
        }

        @Override
        protected void draw(HudCanvas c) {
            drawn++;
            if (broken) throw new IllegalStateException("broken on purpose");
            c.plate(40, 14, 0x70000000);
            c.text(text, 4, 3, 0xFFFFFFFF, false);
            c.size(40, 14);
        }

        @Override
        public boolean lively() {
            return lively;
        }
    }

    private final Probe probe = new Probe();
    private KeptHud hud;
    private java.util.List<HudModule> real;
    private long now;

    @BeforeAll
    static void init() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-kept"));
        Hammer.init(platform);
    }

    @BeforeEach
    void alone() {
        real = new java.util.ArrayList<>(Modules.HUD);
        Modules.HUD.clear();
        Modules.HUD.add(probe);
        hud = new KeptHud();
        now = 1_000_000_000L;
    }

    @AfterEach
    void back() {
        Modules.HUD.clear();
        Modules.HUD.addAll(real);
        platform.held.clear();
    }

    private Java2DGfx frame(long later) {
        now += later;
        Java2DGfx g = new Java2DGfx(600, 300, 2);
        hud.draw(new Draw(g), platform, platform, true, now);
        return g;
    }

    @Test
    void whatStandsStillIsLeftAlone() {
        frame(0);
        frame(4 * MS); // (the stack has learned how large it is)
        int before = probe.drawn;
        for (int i = 0; i < 250; i++) assertTrue(frame(4 * MS).meshQuads > 0, "it is drawn with every frame all the same");
        int asked = probe.drawn - before;
        assertTrue(asked <= 24, "a second of 250 frames, asked " + asked + " times");
        assertTrue(asked >= 15, "but not forgotten: " + asked);
    }

    @Test
    void whatChangesIsAskedOften() {
        frame(0);
        int before = probe.drawn;
        for (int i = 0; i < 250; i++) {
            probe.text = String.valueOf(i);
            frame(4 * MS);
        }
        int asked = probe.drawn - before;
        assertTrue(asked >= 55 && asked <= 90, "asked " + asked + " times");
        probe.lively = true;
        before = probe.drawn;
        for (int i = 0; i < 250; i++) {
            probe.text = String.valueOf(i);
            frame(4 * MS);
        }
        assertTrue(probe.drawn - before >= 110, "what turns with the view more often: " + (probe.drawn - before));
        before = probe.drawn;
        for (int i = 0; i < 250; i++) frame(4 * MS);
        asked = probe.drawn - before;
        assertTrue(asked >= 55 && asked <= 90, "… and while the player looks at one place no more than anything else: " + asked);
    }

    @Test
    void aKeyIsShownWithTheNextFrame() {
        frame(0);
        for (int i = 0; i < 60; i++) frame(4 * MS);
        int before = probe.drawn;
        frame(MS / 10);
        assertEquals(before, probe.drawn);
        platform.held.add(Platform.Move.LEFT);
        frame(MS / 10);
        assertEquals(before + 1, probe.drawn, "pressed");
        platform.held.clear();
        frame(MS / 10);
        assertEquals(before + 2, probe.drawn, "let go");
    }

    @Test
    void anotherWindowIsAnotherHud() {
        frame(0);
        for (int i = 0; i < 60; i++) frame(4 * MS);
        int before = probe.drawn;
        Java2DGfx g = new Java2DGfx(900, 500, 3);
        hud.draw(new Draw(g), platform, platform, true, now + MS / 10);
        assertEquals(before + 1, probe.drawn);
        assertTrue(g.meshQuads > 0);
    }

    @Test
    void aBrokenModuleIsOnlyGone() {
        frame(0);
        int problems = Hammer.problemCount();
        probe.broken = true;
        Java2DGfx g = frame(60 * MS);
        assertEquals(0, g.meshQuads, "nothing of it is left on the screen");
        assertTrue(Hammer.problemCount() > problems);
        probe.broken = false;
        assertTrue(frame(60 * MS).meshQuads > 0, "and it comes back");
        Hammer.forgetProblems();
    }
}
