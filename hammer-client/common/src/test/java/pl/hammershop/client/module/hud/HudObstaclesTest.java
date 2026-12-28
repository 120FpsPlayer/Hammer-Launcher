package pl.hammershop.client.module.hud;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.module.HudLayout;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.preview.FakePlatform;

import java.nio.file.Files;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Our HUD does not lie on what the game itself shows: „Cel” under a boss bar, the card of the song under a server's scoreboard. */
class HudObstaclesTest {
    private static final float SW = 683, SH = 384;

    private HudModule target, minimap;

    @BeforeEach
    void clean() throws Exception {
        Hammer.init(new FakePlatform(Files.createTempDirectory("hammer-obstacles")));
        for (HudModule m : Modules.HUD) if (m.id.equals("target")) target = m;
        else if (m.id.equals("minimap")) minimap = m;
        for (var m : Modules.ALL) m.setEnabled(m == target || m == Modules.nowPlaying || m == minimap || m == Modules.scoreboard || m == Modules.bossBar);
        size(target, 144, 46);
        size(minimap, 110, 130);
        size(Modules.nowPlaying, 176, 58);
        for (var m : Modules.HUD) m.resetPosition();
    }

    @AfterEach
    void back() {
        for (var m : Modules.ALL) m.data().enabled = null;
        for (var m : Modules.HUD) m.resetPosition();
    }

    private static void size(HudModule m, float w, float h) {
        m.w = w;
        m.h = h;
    }

    private static void seen(VanillaHud m, float x, float y, float w, float h) {
        m.beginMeasure();
        m.measure(x, y, x + w, y + h);
        m.endMeasure();
    }

    private static boolean apart(HudModule m, float x, float y, float w, float h) {
        return m.left(SW) >= x + w || m.left(SW) + m.scaledW() <= x || m.top(SH) >= y + h || m.top(SH) + m.scaledH() <= y;
    }

    @Test
    void theyKeepTheirPlaceWithNothingInTheWay() {
        HudLayout.arrange(Modules.HUD, SW, SH, 0, false);
        assertTrue(target.top(SH) < 8, "at the very top: " + target.top(SH));
        assertEquals(SW, Modules.nowPlaying.left(SW) + Modules.nowPlaying.scaledW(), 8, "at the right edge");
    }

    @Test
    void theyGoRoundTheBossBarAndTheScoreboard() {
        seen((VanillaHud) Modules.bossBar, 250, 3, 182, 14);
        seen(Modules.scoreboard, SW - 1 - 100, 110, 100, 150);
        HudLayout.arrange(Modules.HUD, SW, SH, 0, false);
        assertTrue(target.top(SH) >= 17, "under the bar: " + target.top(SH));
        assertTrue(apart(Modules.nowPlaying, SW - 101, 110, 100, 150), "beside the board: " + Modules.nowPlaying.left(SW) + " / " + Modules.nowPlaying.top(SH));
        assertEquals(SW, Modules.nowPlaying.left(SW) + Modules.nowPlaying.scaledW(), 8, "still at the right edge, out of the way of the crosshair");
        // a tall board that leaves no room under it: beside it
        seen(Modules.scoreboard, SW - 1 - 100, 110, 100, 230);
        HudLayout.arrange(Modules.HUD, SW, SH, 0, false);
        assertTrue(apart(Modules.nowPlaying, SW - 101, 110, 100, 230));
        assertTrue(Modules.nowPlaying.left(SW) > SW / 2, "on the right half");
        seen(Modules.scoreboard, SW - 1 - 100, 110, 100, 150);
        // the same while the player has switched our hold on them off: the game draws them all the same
        Modules.bossBar.setEnabled(false);
        Modules.scoreboard.setEnabled(false);
        HudLayout.arrange(Modules.HUD, SW, SH, 0, false);
        assertTrue(target.top(SH) >= 17);
        assertTrue(apart(Modules.nowPlaying, SW - 101, 110, 100, 150));
    }

    /** The editor shows a sample board and everything one has on: nothing of ours may end up on top of something else of ours. */
    @Test
    void inTheEditorNothingIsPushedOffTheScreen() {
        for (var m : Modules.ALL) if (m == Modules.friendChat || m.id.equals("potions") || m.id.equals("todo")) m.setEnabled(true);
        for (var m : Modules.HUD) if (m.enabled() && m.stacked() && m != target && m != minimap && m != Modules.nowPlaying) size(m, 176, 46);
        size(Modules.scoreboard, 90, 37);
        size(Modules.bossBar, 182, 14);
        HudLayout.arrange(Modules.HUD, SW, SH, 0, true);
        var right = Modules.HUD.stream().filter(m -> m.enabled() && m.stacked() && !m.placed() && m.anchor == HudModule.Anchor.TOP_RIGHT).toList();
        assertTrue(right.size() >= 5);
        for (HudModule a : right) for (HudModule b : right) if (a != b) assertTrue(apart(a, b.left(SW), b.top(SH), b.scaledW(), b.scaledH()), a.id + " on " + b.id);
        assertTrue(target.top(SH) >= 17, "the sample of the boss bar has room of its own");
    }

    @Test
    void whatThePlayerPlacedStaysWhereItIs() {
        target.moveTo(260, 4, SW, SH);
        float x = target.left(SW), y = target.top(SH);
        seen((VanillaHud) Modules.bossBar, 250, 3, 182, 14);
        HudLayout.arrange(Modules.HUD, SW, SH, 0, false);
        assertEquals(x, target.left(SW), 1e-3);
        assertEquals(y, target.top(SH), 1e-3);
    }
}
