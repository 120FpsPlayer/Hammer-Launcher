package pl.hammershop.client.preview;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.nio.file.Files;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.PauseBook.Kind;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.screens.GameMenuScreen;
import pl.hammershop.client.screens.HudEditorScreen;
import pl.hammershop.client.screens.LoadingScreen;
import pl.hammershop.client.screens.ModMenuScreen;
import pl.hammershop.client.ui.Ui;

/**
 * „Menu gry” (Esc) and the loading screens in the Hammer look against a pretend game: every button of the game is there
 * and is really pressed, the pictures (build/preview/T-*.png), and the way back to the game's own screens.
 */
class GameMenuTest {
    private static final int W = 1366, H = 768;
    private static FakePlatform platform;
    private static File out;

    @BeforeAll
    static void init() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-gamemenu"));
        Hammer.init(platform);
        out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
        out.mkdirs();
    }

    @BeforeEach
    void fresh() {
        Hammer.init(platform);
        platform.inWorld = true;
        platform.solo = false;
        platform.worldKey = "mc.hammershop.pl";
        platform.pause = new FakePause();
        platform.missing.clear();
        platform.opened.clear();
        platform.unboundKeys.clear();
        platform.shown = null;
        Hammer.config().animations = true;
        Hammer.config().pauseScreen = true;
        Hammer.config().loadingScreens = true;
        Hammer.input().reset();
        Lang.load("pl_pl");
    }

    @AfterEach
    void tidy() {
        Hammer.input().reset();
        Lang.load("pl_pl");
        platform.solo = false;
        platform.worldKey = "mc.hammershop.pl";
    }

    private static Java2DGfx frame(GameMenuScreen screen, int w, int h, float x, float y) {
        Java2DGfx g = new Java2DGfx(w, h, 2);
        assertTrue(Hammer.renderScreen(screen, g, x, y), "the menu drew");
        return g;
    }

    private static GameMenuScreen open(int w, int h) {
        GameMenuScreen screen = new GameMenuScreen();
        screen.state.probe = new HashMap<>();
        screen.state.opened = System.nanoTime() - 4_000_000_000L; // its entrance is over
        screen.opened();
        frame(screen, w, h, 0, 0);
        frame(screen, w, h, 0, 0);
        return screen;
    }

    private static float[] at(GameMenuScreen screen, String id, int w, int h) {
        float[] r = screen.state.probe.get(id);
        assertTrue(r != null, "„" + id + "” is on the menu: " + screen.state.probe.keySet());
        float s = Ui.uiScale(new Java2DGfx(w, h, 2));
        return new float[] {(r[0] + r[2] / 2) * s, (r[1] + r[3] / 2) * s};
    }

    private static void click(GameMenuScreen screen, String id) {
        float[] p = at(screen, id, W, H);
        frame(screen, W, H, p[0], p[1]);
        Hammer.input().mouseDown(0);
        frame(screen, W, H, p[0], p[1]);
        Hammer.input().mouseUp(0);
        frame(screen, W, H, p[0], p[1]);
    }

    @Test
    void everyButtonOfTheGameIsThereAndIsPressed() throws Exception {
        GameMenuScreen screen = open(W, H);
        assertEquals(1, platform.pause.opened, "the game's menu is built once when ours opens");
        String[][] all = {{"gamemenu.settings", "OPTIONS:Ustawienia..."}, {"gamemenu.advancements", "ADVANCEMENTS:Postępy"}, {"gamemenu.stats", "STATS:Statystyki"}, {"gamemenu.friends", "FRIENDS:Znajomi"},
                {"gamemenu.players", "PLAYERS:Inni gracze"}, {"gamemenu.other.7", "OTHER:Linki serwera..."}, {"gamemenu.world", "WORLD:Opcje świata..."}, {"gamemenu.small.5", "BUGS:Zgłoś błędy"},
                {"gamemenu.small.6", "FEEDBACK:Prześlij opinię"}, {"quit", "QUIT:Rozłącz"}};
        for (String[] b : all) {
            platform.pause.pressed.clear();
            click(screen, b[0]);
            assertEquals(List.of(b[1]), platform.pause.pressed, b[0]);
        }
        click(screen, "gamemenu.classic");
        assertEquals(1, platform.pause.classics);
        // back to the game, and one of our own screens that comes back here
        click(screen, "gamemenu.mods");
        assertTrue(platform.shown instanceof ModMenuScreen);
        assertSame(screen, platform.shown.parent);
        click(screen, "gamemenu.hud");
        assertTrue(platform.shown instanceof HudEditorScreen && platform.shown.parent == screen);
        click(screen, "gamemenu.resume");
        assertNull(platform.shown, "back in the game");
        assertTrue(screen.pausesGame(), "a world of one's own stands still, as in the game's menu");
    }

    @Test
    void theSongOnTheComputerHasItsButtonsHere() throws Exception {
        pl.hammershop.client.core.Music.direct = true;
        try {
            pl.hammershop.client.core.Music.reset();
            Hammer.tick();
            GameMenuScreen screen = open(W, H);
            assertFalse(screen.state.probe.containsKey("music.next"), "no song, no buttons");
            pl.hammershop.client.core.Music.put(pl.hammershop.client.core.Music.sample(), 42_000, true);
            pl.hammershop.client.core.Music.put(true, 65);
            screen = open(W, H);
            frame(screen, W, H, 0, 0).save(new File(out, "T-menu-muzyka.png"));
            click(screen, "music.next");
            assertEquals("next", pl.hammershop.client.core.Music.pressed(2000));
            click(screen, "music.toggle");
            assertFalse(pl.hammershop.client.core.Music.playing());
            click(screen, "music.volume"); // in the middle of the slider
            assertEquals(50, pl.hammershop.client.core.Music.volume(), 2);
            click(screen, "music.mute");
            assertEquals(0, pl.hammershop.client.core.Music.volume());
            click(screen, "music.mute");
            assertEquals(50, pl.hammershop.client.core.Music.volume(), 2);
            // the same press on the HUD's card
            platform.shown = null;
            for (String what : new String[] {"volume", "next"}) {
                if (what.equals("next")) pl.hammershop.client.core.Music.press(platform, what);
                Thread.sleep(120);
                Java2DGfx g = new Java2DGfx(W, H, 2);
                Hammer.renderHud(g);
                g.save(new File(out, "T-hud-muzyka-" + what + ".png"));
            }
            assertEquals(0, Hammer.problemCount());
        } finally {
            pl.hammershop.client.core.Music.reset();
            pl.hammershop.client.core.Music.direct = false;
        }
    }

    @Test
    void theWorldIsCalledWhatThePlayerCalledIt() {
        platform.solo = true;
        platform.worldKey = "sp:World"; // the folder
        assertEquals("World", GameMenuScreen.place(Hammer.game()));
        platform.pause.world = "Nowy świat";
        assertEquals("Nowy świat", GameMenuScreen.place(Hammer.game()));
        Hammer.tick(); // the session card and the to-do list say it too, also once the world is left
        assertEquals("Nowy świat", Hammer.worldLabel("sp:World"));
        assertEquals("Inny", Hammer.worldLabel("sp:Inny"));
        platform.solo = false;
        platform.worldKey = "mc.hammershop.pl";
        assertEquals("mc.hammershop.pl", GameMenuScreen.place(Hammer.game()), "on a server its own name");
    }

    @Test
    void aGreyButtonIsNotPressedAndNobodyToReportIsLeftOutAlone() throws Exception {
        platform.solo = true;
        platform.worldKey = "sp:Moja wyspa";
        platform.pause.entries = FakePause.of(Kind.RESUME, "Powrót do gry", true, Kind.LAN, "Otwórz dla sieci LAN", false, Kind.PLAYERS, "Inni gracze", false, Kind.QUIT, "Zapisz i wyjdź", true);
        GameMenuScreen screen = open(W, H);
        assertFalse(screen.state.probe.containsKey("gamemenu.players"));
        click(screen, "gamemenu.lan");
        assertTrue(platform.pause.pressed.isEmpty(), "a grey button does nothing");
    }

    @Test
    void theQuickSwitchesWork() throws Exception {
        boolean before = Modules.byId("minimap").enabled();
        GameMenuScreen screen = open(W, H);
        click(screen, "gamemenu.switch.minimap");
        assertEquals(!before, Modules.byId("minimap").enabled(), "one click, one change");
        click(screen, "gamemenu.switch.minimap");
        assertEquals(before, Modules.byId("minimap").enabled());
        // „Menu pauzy Hammer” switched off: only the game's side stays
        Modules.pauseMenu.toggle();
        try {
            GameMenuScreen plain = open(W, H);
            assertFalse(plain.state.probe.keySet().stream().anyMatch(id -> id.startsWith("gamemenu.switch.")));
        } finally {
            Modules.pauseMenu.toggle();
        }
    }

    @Test
    void itFitsEveryWindowAndNothingLiesOnAnotherButton() throws Exception {
        List<Platform.PauseBook.Entry> many = new java.util.ArrayList<>(FakePause.server());
        for (int i = 0; i < 5; i++) many.add(new Platform.PauseBook.Entry(Kind.OTHER, "Mod numer " + i + " z bardzo długą nazwą", true, 20 + i));
        platform.pause.entries = many;
        for (int[] size : new int[][] {{1366, 768}, {1920, 1080}, {854, 480}, {1024, 600}, {2560, 1080}}) {
            GameMenuScreen screen = open(size[0], size[1]);
            float s = Ui.uiScale(new Java2DGfx(size[0], size[1], 2));
            float uw = new Java2DGfx(size[0], size[1], 2).width() / s, uh = new Java2DGfx(size[0], size[1], 2).height() / s;
            Map<String, float[]> spots = screen.state.probe;
            for (Map.Entry<String, float[]> a : spots.entrySet()) {
                float[] r = a.getValue();
                assertTrue(r[0] >= 0 && r[1] >= 0 && r[0] + r[2] <= uw + 0.5f && r[1] + r[3] <= uh + 0.5f, size[0] + "×" + size[1] + ": " + a.getKey() + " is inside the window");
                for (Map.Entry<String, float[]> b : spots.entrySet()) {
                    if (a == b || a.getKey().compareTo(b.getKey()) >= 0) continue;
                    if (a.getKey().contains("switch.") && b.getKey().contains("switch.")) continue; // the row and its own toggle
                    float[] q = b.getValue();
                    boolean apart = r[0] + r[2] <= q[0] + 1 || q[0] + q[2] <= r[0] + 1 || r[1] + r[3] <= q[1] + 1 || q[1] + q[3] <= r[1] + 1;
                    assertTrue(apart, size[0] + "×" + size[1] + ": " + a.getKey() + " and " + b.getKey() + " do not overlap");
                }
            }
        }
    }

    @Test
    void pictures() throws Exception {
        GameMenuScreen server = open(W, H);
        float[] p = at(server, "gamemenu.advancements", W, H);
        for (int i = 0; i < 6; i++) {
            Thread.sleep(40);
            frame(server, W, H, p[0], p[1]);
        }
        frame(server, W, H, p[0], p[1]).save(new File(out, "T-menu-01-serwer.png"));
        platform.solo = true;
        platform.worldKey = "sp:Moja wyspa";
        platform.pause.entries = FakePause.world();
        frame(open(W, H), W, H, 0, 0).save(new File(out, "T-menu-02-swiat.png"));
        frame(open(854, 480), 854, 480, 0, 0).save(new File(out, "T-menu-03-male-okno.png"));
        Lang.load("en_us");
        platform.solo = false;
        platform.worldKey = "mc.hammershop.pl";
        platform.pause.entries = FakePause.of(Kind.RESUME, "Back to Game", true, Kind.ADVANCEMENTS, "Advancements", true, Kind.STATS, "Statistics", true, Kind.FEEDBACK, "Give Feedback", true,
                Kind.BUGS, "Report Bugs", true, Kind.OPTIONS, "Options...", true, Kind.PLAYERS, "Player Reporting", true, Kind.OTHER, "Mods", true, Kind.QUIT, "Disconnect", true);
        frame(open(W, H), W, H, 0, 0).save(new File(out, "T-menu-04-en.png"));
    }

    @Test
    void theSwitchesAndAMissingGameVersion() {
        assertTrue(Hammer.pauseScreen());
        Hammer.config().pauseScreen = false;
        assertFalse(Hammer.pauseScreen(), "switched off in the settings");
        Hammer.config().pauseScreen = true;
        platform.missing.add(Platform.Feature.PAUSE_SCREEN);
        assertFalse(Hammer.pauseScreen(), "a game version without it keeps the game's menu");
        platform.missing.clear();
        platform.pause = null;
        assertFalse(Hammer.pauseScreen());
        platform.pause = new FakePause();
        assertTrue(Hammer.loadingScreens());
        platform.missing.add(Platform.Feature.LOADING_SCREENS);
        assertFalse(Hammer.loadingScreens());
        assertFalse(Hammer.renderLoading(new Java2DGfx(W, H, 2), new LoadingScreen.State().clear(LoadingScreen.Kind.START), 0, 0), "then nothing is painted over the game's screen");
    }

    // ───────────── the loading screens ─────────────

    private static Java2DGfx loading(LoadingScreen.State s, int w, int h) {
        Java2DGfx g = new Java2DGfx(w, h, 2);
        assertTrue(Hammer.renderLoading(g, s, 0, 0), "the loading screen drew");
        return g;
    }

    private static void still(String name, LoadingScreen.State s, int w, int h) throws Exception {
        for (int i = 0; i < 24; i++) {
            loading(s, w, h);
            Thread.sleep(25);
        }
        loading(s, w, h).save(new File(out, name + ".png"));
    }

    @Test
    void loadingPictures() throws Exception {
        LoadingScreen.State s = new LoadingScreen.State();
        platform.inWorld = false;
        s.clear(LoadingScreen.Kind.START).progress = 0.62f;
        still("T-load-01-start", s, W, H);
        s.clear(LoadingScreen.Kind.WORLD).title = "Moja wyspa";
        s.progress = 0.41f;
        s.map = 66;
        still("T-load-02-swiat", s, W, H);
        assertTrue(s.mapX > 0 && s.mapY > 0, "the game is told where its map goes");
        s.clear(LoadingScreen.Kind.SERVER).title = "Hypixel";
        s.detail = "Logowanie...";
        Java2DGfx g = new Java2DGfx(W, H, 2);
        s.cancel = new float[] {g.width() / 2f - 100, g.height() / 4f + 132, 200, 20};
        s.cancelLabel = "Anuluj";
        still("T-load-03-serwer", s, W, H);
        s.clear(LoadingScreen.Kind.TERRAIN);
        still("T-load-04-teren", s, 854, 480);
        Lang.load("en_us");
        s.clear(LoadingScreen.Kind.RELOAD).progress = 0.2f;
        still("T-load-05-en", s, 1920, 1080);
        platform.inWorld = true;
    }

    @Test
    void theTipsNameTheKeysThePlayerHas() {
        Set<String> seen = new HashSet<>();
        for (String lang : new String[] {"pl_pl", "en_us"}) {
            Lang.load(lang);
            for (int i = 0; i < 24; i++) {
                String tip = LoadingScreen.tip(i);
                assertTrue(tip != null && tip.length() > 20 && !tip.contains("%s") && !tip.contains("loading.tip"), lang + " " + i + ": " + tip);
                assertTrue(seen.add(tip), "every tip once: " + tip);
            }
        }
        platform.unboundKeys.add("photo");
        assertNull(LoadingScreen.tip(7), "a key the player took off is not named");
        assertTrue(LoadingScreen.tip(6) != null);
    }
}
