package pl.hammershop.client.preview;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.screens.MainMenuScreen;
import pl.hammershop.client.screens.RealmsScreen;
import pl.hammershop.client.screens.ServersScreen;
import pl.hammershop.client.screens.WorldsScreen;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.io.File;
import java.nio.file.Files;
import java.util.HashMap;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The Realms list in the Hammer look, against a fake of the game's Realms list (the real one needs a signed-in
 * Minecraft account and cannot be reached from a test).
 */
class RealmsScreenTest {
    private static final int W = 1366;
    private static final int H = 768;
    static FakePlatform platform;
    static File out;

    @BeforeAll
    static void init() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-realms"));
        Hammer.init(platform);
        out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
        out.mkdirs();
    }

    @BeforeEach
    void fresh() {
        Hammer.init(platform);
        platform.inWorld = true; // a plain backdrop: the software renderer of the tests is then quick
        platform.realms = new FakeRealms().sample();
        platform.realmsBlocked = null;
        platform.missing.clear();
        platform.opened.clear();
        Hammer.config().realmsScreen = true;
        Hammer.input().reset();
        Lang.load("pl_pl");
    }

    @AfterEach
    void tidy() {
        platform.realms = null;
        Hammer.input().reset();
        Lang.load("pl_pl");
    }

    private static Java2DGfx frame(UiScreen screen, float x, float y) {
        Java2DGfx g = new Java2DGfx(W, H, 2);
        assertTrue(Hammer.renderScreen(screen, g, x, y), "the screen draws");
        return g;
    }

    private static RealmsScreen open() {
        RealmsScreen screen = new RealmsScreen(new MainMenuScreen());
        screen.state.opened = System.nanoTime() - 4_000_000_000L;
        screen.state.probe = new HashMap<>();
        screen.opened();
        frame(screen, 0, 0);
        frame(screen, 0, 0);
        return screen;
    }

    private static float[] at(UiScreen screen, String id) {
        float[] r = screen.state.probe.get(id);
        assertNotNull(r, "widget " + id + " is on the screen");
        float s = Ui.uiScale(new Java2DGfx(W, H, 2));
        return new float[] {(r[0] + r[2] / 2f) * s, (r[1] + r[3] / 2f) * s};
    }

    private static void click(UiScreen screen, String id) {
        float[] p = at(screen, id);
        frame(screen, p[0], p[1]);
        Hammer.input().mouseDown(0);
        frame(screen, p[0], p[1]);
        Hammer.input().mouseUp(0);
        frame(screen, p[0], p[1]);
    }

    private static void key(UiScreen screen, int key) {
        Hammer.input().key(key, 0);
        frame(screen, 0, 0);
    }

    @Test
    void theListIsTheGamesAndJoinIsTheGamesOwnPlay() {
        FakeRealms book = platform.realms;
        RealmsScreen screen = open();
        assertEquals(1, book.opened);
        assertTrue(book.ticks > 0, "the game's data fetcher is ticked while the screen is open");
        assertEquals(4101, screen.picked(), "the first Realm is picked");
        click(screen, "realms.card.5207.join");
        assertEquals(List.of("play:5207"), book.calls);

        // arrows pick, Enter joins
        book.calls.clear();
        RealmsScreen keys = open();
        key(keys, Input.KEY_RIGHT);
        key(keys, Input.KEY_RIGHT);
        assertEquals(6033, keys.picked());
        key(keys, Input.KEY_ENTER);
        assertEquals(List.of("play:6033"), book.calls);
        keys.closed();
        assertEquals(1, book.closed);
    }

    @Test
    void aRealmTheGameWouldNotLetInCannotBeJoinedFromOursEither() {
        FakeRealms book = platform.realms;
        RealmsScreen screen = open();
        click(screen, "realms.card.7310.join"); // closed
        click(screen, "realms.card.8122.join"); // expired
        click(screen, "realms.card.9004.join"); // another version
        assertTrue(book.calls.isEmpty(), "the game's own rule for its Play button holds: " + book.calls);
        click(screen, "realms.card.7310");
        assertEquals(7310, screen.picked());
        key(screen, Input.KEY_ENTER);
        assertTrue(book.calls.isEmpty());
    }

    @Test
    void theGamesOwnScreenIsAlwaysOneClickAway() {
        RealmsScreen screen = open();
        click(screen, "realms.classic");
        assertEquals(List.of("vanilla:" + Platform.Vanilla.REALMS), platform.opened);
        platform.opened.clear();
        click(open(), "realms.manage");
        assertEquals(List.of("vanilla:" + Platform.Vanilla.REALMS), platform.opened, "invitations and settings are the game's");

        // no Realm yet: buying and invitations are on the game's screen
        platform.opened.clear();
        platform.realms.realms.clear();
        click(open(), "realms.empty.open");
        assertEquals(List.of("vanilla:" + Platform.Vanilla.REALMS), platform.opened);

        // while the game is still asking, the link is there too
        platform.opened.clear();
        platform.realms.status = 0;
        RealmsScreen waiting = open();
        assertNull(waiting.state.probe.get("realms.card.4101"));
        click(waiting, "realms.classic");
        assertEquals(List.of("vanilla:" + Platform.Vanilla.REALMS), platform.opened);
    }

    @Test
    void invitationsHaveAButtonAndTroubleIsSaidHere() throws Exception {
        FakeRealms book = platform.realms;
        book.invites = 2;
        RealmsScreen screen = open();
        frame(screen, 0, 0).save(new File(out, "realms-invites.png"));
        click(screen, "realms.invites");
        assertEquals(List.of("invites"), book.calls);
        // the game says no: the reason stands on our screen, the game's own words are a click away
        for (String what : List.of("client", "consent", "account", "error")) {
            book.calls.clear();
            book.opened = 0;
            book.status = 2;
            book.trouble = what;
            RealmsScreen none = open();
            assertTrue(Lang.has("realms.trouble." + what) && Lang.has("realms.trouble." + what + ".text"), what);
            assertNull(none.state.probe.get("realms.card.4101"));
            assertNull(none.state.probe.get("realms.invites"));
            frame(none, 0, 0).save(new File(out, "realms-trouble-" + what + ".png"));
            click(none, "realms.trouble");
            assertEquals(List.of("trouble"), book.calls);
            click(none, "realms.again");
            assertEquals(2, book.opened, "asked again");
        }
    }

    @Test
    void oursOpensOnlyWhenSwitchedOnSupportedAndAllowed() {
        platform.inWorld = false;
        ServersScreen servers = new ServersScreen(new MainMenuScreen());
        assertTrue(Hammer.realmsScreen());
        Hammer.openRealms(servers);
        assertTrue(platform.shown instanceof RealmsScreen, "ours opens");
        assertTrue(platform.opened.isEmpty());

        Hammer.config().realmsScreen = false;
        Hammer.openRealms(servers);
        assertEquals(List.of("vanilla:" + Platform.Vanilla.REALMS), platform.opened, "switched off: the game's own");
        Hammer.config().realmsScreen = true;

        platform.opened.clear();
        platform.missing.add(Platform.Feature.REALMS_SCREEN);
        assertFalse(Hammer.realmsScreen(), "a game version we did not write it for keeps the game's screen");
        platform.missing.clear();
        platform.realmsBlocked = "Tryb wieloosobowy jest wyłączony";
        assertFalse(Hammer.realmsScreen(), "an account that may not play online gets the game's own answer");
        platform.realmsBlocked = null;
        platform.realms = null;
        assertFalse(Hammer.realmsScreen());
    }

    @Test
    void theMenuAsksForTheGamesOwnScreensWhenOursAreSwitchedOff() {
        platform.worlds = new FakeWorlds().sample();
        try {
            // ours, while the switches are on
            click(menu(), "menu.single");
            assertTrue(platform.shown instanceof WorldsScreen, "„Jeden gracz” opens the Hammer world screen");
            click(menu(), "menu.realms");
            assertTrue(platform.shown instanceof RealmsScreen, "„Realms” opens the Hammer Realms screen");
            assertTrue(platform.opened.isEmpty(), platform.opened.toString());

            // switched off in the settings: the very same entries ask for the game's own screens
            Hammer.config().worldsScreen = false;
            Hammer.config().realmsScreen = false;
            click(menu(), "menu.single");
            assertEquals(List.of("vanilla:" + Platform.Vanilla.SINGLEPLAYER), platform.opened, "the game's own world list");
            platform.opened.clear();
            click(menu(), "menu.realms");
            assertEquals(List.of("vanilla:" + Platform.Vanilla.REALMS), platform.opened, "the game's own Realms screen");
        } finally {
            Hammer.config().worldsScreen = true;
            Hammer.config().realmsScreen = true;
            platform.worlds = new FakeWorlds();
        }
    }

    private static MainMenuScreen menu() {
        MainMenuScreen screen = new MainMenuScreen();
        screen.state.opened = System.nanoTime() - 4_000_000_000L;
        screen.state.probe = new HashMap<>();
        frame(screen, 0, 0);
        return screen;
    }

    @Test
    void pictures() throws Exception {
        platform.inWorld = false;
        for (String lang : new String[] {"pl_pl", "en_us"}) {
            Lang.load(lang);
            String tag = lang.substring(0, 2);
            RealmsScreen screen = new RealmsScreen(new MainMenuScreen());
            shot("S-realms-01-" + tag + "-1366", screen, W, H);
        }
        Lang.load("pl_pl");
        shot("S-realms-02-pl-854", new RealmsScreen(new MainMenuScreen()), 854, 480);
        shot("S-realms-03-pl-1920", new RealmsScreen(new MainMenuScreen()), 1920, 1080);
        platform.realms.realms.subList(2, platform.realms.realms.size()).clear();
        shot("S-realms-04-pl-two", new RealmsScreen(new MainMenuScreen()), W, H);
        platform.realms.realms.clear();
        shot("S-realms-05-pl-empty", new RealmsScreen(new MainMenuScreen()), W, H);
        platform.realms.status = 0;
        shot("S-realms-06-pl-loading", new RealmsScreen(new MainMenuScreen()), W, H);
        assertEquals(0, Hammer.problemCount(), "nothing failed while drawing");
    }

    private static void shot(String name, UiScreen screen, int w, int h) throws Exception {
        Java2DGfx g = null;
        screen.state.opened = System.nanoTime() - 4_000_000_000L;
        for (int frame = 0; frame < 3; frame++) {
            g = new Java2DGfx(w, h, 2);
            assertTrue(Hammer.renderScreen(screen, g, 0, 0), name + " did not draw");
            Thread.sleep(40);
        }
        g.save(new File(out, name + ".png"));
    }
}
