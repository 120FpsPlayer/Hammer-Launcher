package pl.hammershop.client.preview;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.GameScreen;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.screens.KeysScreen;
import pl.hammershop.client.screens.MainMenuScreen;
import pl.hammershop.client.screens.OptionsScreen;
import pl.hammershop.client.screens.OptionsScreen.Category;
import pl.hammershop.client.ui.Ui;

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
 * „Ustawienia gry” – the Hammer options screen over a fake of the game's options: a row sets the game's option, an
 * option a game version lacks has no row, an option we have no place for still gets one, the search goes over every
 * category, the game's own screens open through the platform and the classic screen is one click away – with
 * pictures in build/preview.
 */
class OptionsScreenTest {
    static FakePlatform platform;
    static File out;

    private static final int W = 1366;
    private static final int H = 768;

    @BeforeAll
    static void init() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-options"));
        Hammer.init(platform);
        out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
        out.mkdirs();
    }

    @BeforeEach
    void fresh() {
        Hammer.init(platform);
        platform.inWorld = false;
        platform.gameOptions = new FakeOptions(false).sample();
        platform.missing.clear();
        platform.opened.clear();
        platform.shown = null;
        Hammer.config().settingsScreen = true;
        Hammer.input().reset();
        Lang.load("pl_pl");
    }

    @AfterEach
    void tidy() {
        Hammer.input().reset();
        Lang.load("pl_pl");
        platform.inWorld = true;
    }

    private static Java2DGfx frame(OptionsScreen screen, float x, float y) {
        Java2DGfx g = new Java2DGfx(W, H, 2);
        assertTrue(Hammer.renderScreen(screen, g, x, y), "the options screen drew");
        return g;
    }

    private static OptionsScreen open(Category category) {
        OptionsScreen screen = new OptionsScreen(new MainMenuScreen());
        screen.category(category);
        screen.state.opened = System.nanoTime() - 4_000_000_000L;
        screen.state.probe = new HashMap<>();
        frame(screen, 0, 0);
        frame(screen, 0, 0);
        return screen;
    }

    private static float scale() {
        return Ui.uiScale(new Java2DGfx(W, H, 2));
    }

    /** A point inside a widget (`fx`, `fy` from 0 to 1), in the mouse's GUI pixels. */
    private static float[] at(OptionsScreen screen, String id, float fx, float fy) {
        float[] r = screen.state.probe.get(id);
        assertNotNull(r, "widget " + id + " is on the screen");
        return new float[] {(r[0] + r[2] * fx) * scale(), (r[1] + r[3] * fy) * scale()};
    }

    private static Java2DGfx click(OptionsScreen screen, String id) {
        float[] p = at(screen, id, 0.5f, 0.5f);
        frame(screen, p[0], p[1]);
        screen.state.probe.clear();
        Hammer.input().mouseDown(0);
        frame(screen, p[0], p[1]);
        Hammer.input().mouseUp(0);
        return frame(screen, p[0], p[1]);
    }

    private static String last(List<String> calls) {
        return calls.isEmpty() ? "" : calls.get(calls.size() - 1);
    }

    @Test
    void aSwitchSetsTheGamesOption() {
        FakeOptions game = platform.gameOptions;
        OptionsScreen screen = open(Category.VIDEO);
        assertEquals(0, game.values.get("enableVsync").position());
        click(screen, "gameopts.o.enableVsync");
        assertEquals("set:enableVsync=1.0", last(game.calls));
        assertEquals(1, game.values.get("enableVsync").position());
        click(screen, "gameopts.o.enableVsync");
        assertEquals("set:enableVsync=0.0", last(game.calls));
    }

    @Test
    void aSliderShowsTheValueWhileDraggedAndSetsItOnRelease() throws Exception {
        FakeOptions game = platform.gameOptions;
        OptionsScreen screen = open(Category.VIDEO);
        float[] from = at(screen, "gameopts.o.renderDistance", 0.3f, 0.5f);
        float[] to = at(screen, "gameopts.o.renderDistance", 1.2f, 0.5f); // past the end: the highest value
        frame(screen, from[0], from[1]);
        Hammer.input().mouseDown(0);
        frame(screen, from[0], from[1]);
        Java2DGfx g = frame(screen, to[0], to[1]);
        assertTrue(game.calls.isEmpty(), "nothing is set while the mouse is still down");
        g.save(new File(out, "E-options-06-dragging.png"));
        Hammer.input().mouseUp(0);
        frame(screen, to[0], to[1]);
        assertEquals("set:renderDistance=1.0", last(game.calls));
        assertEquals("32 chunków", game.values.get("renderDistance").text());
        frame(screen, 0, 0);
        assertEquals(1, game.calls.size(), "set once");
    }

    @Test
    void aListPicksOneOfTheGamesChoices() {
        FakeOptions game = platform.gameOptions;
        OptionsScreen screen = open(Category.CONTROLS);
        // two choices: a click goes to the other one
        click(screen, "gameopts.o.toggleSprint");
        assertEquals("set:toggleSprint=1.0", last(game.calls));
        assertEquals("Przełączanie", game.values.get("toggleSprint").text());
        click(screen, "gameopts.o.toggleSprint");
        assertEquals("set:toggleSprint=0.0", last(game.calls));
    }

    @Test
    void anOptionTheGameVersionLacksHasNoRow() {
        OptionsScreen screen = open(Category.VIDEO);
        assertTrue(screen.shown().contains("graphicsMode"));
        assertFalse(screen.shown().contains("graphicsPreset"), "this game has no presets – no row is made up");
        assertFalse(screen.shown().contains("cloudRange"));
        // an older game: no simulation distance, no entity distance
        platform.gameOptions.values.remove("simulationDistance");
        platform.gameOptions.values.remove("entityDistanceScaling");
        assertFalse(screen.shown().contains("simulationDistance"));
        assertEquals(List.of("graphicsMode", "renderDistance", "maxFps", "enableVsync", "fullscreen", "guiScale", "gamma"), screen.shown().subList(0, 7), "the order stays");
        // a screen the game does not have gets no card
        platform.gameOptions.screens.remove(GameScreen.ONLINE);
        screen.category(Category.INTERFACE);
        screen.state.probe.clear();
        frame(screen, 0, 0);
        assertNull(screen.state.probe.get("gameopts.link.online"));
        assertNotNull(screen.state.probe.get("gameopts.link.access"));
    }

    @Test
    void anOptionWithoutAPlaceStillGetsARow() {
        OptionsScreen screen = open(Category.INTERFACE);
        assertTrue(screen.shown().contains("someNewOption"), "under „Pozostałe opcje gry”");
        int total = 0;
        for (Category c : Category.values()) {
            screen.category(c);
            total += screen.shown().size();
        }
        assertEquals(platform.gameOptions.values.size(), total, "every option of the game is in exactly one category");
    }

    @Test
    void searchGoesOverEveryCategory() throws Exception {
        OptionsScreen screen = open(Category.SOUND);
        screen.search("zasieg"); // without accents
        assertEquals(List.of("renderDistance", "simulationDistance", "entityDistanceScaling"), screen.shown());
        screen.search("czat");
        assertTrue(screen.shown().contains("chatOpacity") && screen.shown().contains("chatScale"));
        screen.search("fov");
        assertTrue(screen.shown().contains("fov"), "the key of options.txt is searched too");
        screen.search("glosnosc");
        Java2DGfx g = frame(screen, 0, 0);
        g.save(new File(out, "E-options-07-search.png"));
        screen.search("nie ma takiej opcji");
        assertTrue(screen.shown().isEmpty());
        g = frame(screen, 0, 0);
        g.save(new File(out, "E-options-08-search-nothing.png"));
    }

    @Test
    void theGamesOwnScreensOpenThroughThePlatform() {
        FakeOptions game = platform.gameOptions;
        OptionsScreen screen = open(Category.VIDEO);
        click(screen, "gameopts.link.video");
        assertEquals("open:VIDEO", last(game.calls), "the full video settings are whatever the game itself opens");
        screen.category(Category.LANGUAGE);
        frame(screen, 0, 0);
        click(screen, "gameopts.link.language");
        assertEquals("open:LANGUAGE", last(game.calls));
        click(screen, "gameopts.link.packs");
        assertEquals("open:PACKS", last(game.calls));
        // skin parts are switches of their own
        click(screen, "gameopts.o.modelPart_cape");
        assertEquals("set:modelPart_cape=0.0", last(game.calls));
        // the classic screen
        click(screen, "gameopts.classic");
        assertEquals("vanilla:OPTIONS", last(platform.opened), "the game's own options screen");
    }

    @Test
    void controlsLeadToOurKeysAndHammerToThePanel() {
        OptionsScreen screen = open(Category.CONTROLS);
        click(screen, "gameopts.link.keys");
        assertTrue(platform.shown instanceof KeysScreen, "our own keys screen");
        assertEquals(screen, platform.shown.parent, "… and back comes here");

        screen.category(Category.HAMMER);
        frame(screen, 0, 0);
        assertTrue(Hammer.config().pauseButtons);
        click(screen, "gameopts.hammer.pause_buttons");
        assertFalse(Hammer.config().pauseButtons, "a Hammer switch is set at once");
        click(screen, "gameopts.hammer.pause_buttons");
        assertNull(screen.state.probe.get("gameopts.link.hud"), "no HUD editor without a world");
        click(screen, "gameopts.link.modules");
        assertTrue(platform.shown instanceof pl.hammershop.client.screens.ModMenuScreen);
    }

    @Test
    void closingSavesTheGamesOptions() {
        FakeOptions game = platform.gameOptions;
        OptionsScreen screen = open(Category.VIDEO);
        screen.closed();
        assertEquals("save", last(game.calls));
    }

    @Test
    void onlyWhenSwitchedOnAndSupported() {
        assertTrue(Hammer.optionsScreen());
        Hammer.config().settingsScreen = false;
        assertFalse(Hammer.optionsScreen(), "switched off in the settings");
        Hammer.config().settingsScreen = true;
        platform.missing.add(Platform.Feature.OPTIONS_SCREEN);
        assertFalse(Hammer.optionsScreen(), "a game version without it keeps the game's screen");
        platform.missing.clear();
        platform.gameOptions = null;
        assertFalse(Hammer.optionsScreen());
    }

    @Test
    void pictures() throws Exception {
        for (String lang : new String[] {"pl_pl", "en_us"}) {
            Lang.load(lang);
            platform.gameOptions = new FakeOptions(lang.equals("en_us")).sample();
            String tag = lang.substring(0, 2);
            OptionsScreen video = open(Category.VIDEO);
            float[] p = at(video, "gameopts.o.gamma", 0.5f, 0.5f);
            shot("E-options-01-" + tag + "-video-1366", video, W, H, false);
            shot("E-options-02-" + tag + "-sound", open(Category.SOUND), W, H, false);
            shot("E-options-03-" + tag + "-language", open(Category.LANGUAGE), W, H, false);
            OptionsScreen small = new OptionsScreen(new MainMenuScreen());
            small.category(Category.CONTROLS);
            shot("E-options-04-" + tag + "-controls-854", small, 854, 480, false);
        }
        Lang.load("pl_pl");
        platform.gameOptions = new FakeOptions(false).sample();
        // from the pause menu: the world stays behind, dimmed
        platform.inWorld = true;
        OptionsScreen inWorld = new OptionsScreen();
        inWorld.category(Category.HAMMER);
        shot("E-options-05-pl-hammer-world", inWorld, W, H, true);
        // a language our own font cannot write: the game's font takes over
        platform.inWorld = false;
        FakeOptions other = new FakeOptions(false);
        other.toggle("enableVsync", "垂直同期", "垂直同期", true);
        other.slider("renderDistance", "描画距離", "描画距離", 0.4, v -> Math.round(2 + v * 30) + " チャンク");
        other.choice("renderClouds", "雲の表示", "雲の表示", 1, "オフ", "処理優先", "描画優先");
        platform.gameOptions = other;
        shot("E-options-09-other-language", open(Category.VIDEO), W, H, false);
        assertEquals(0, Hammer.problemCount(), "nothing failed while drawing");
    }

    /** Draws a screen a few frames (so animations settle) and saves the last one. */
    private static Java2DGfx shot(String name, pl.hammershop.client.ui.UiScreen screen, int w, int h, boolean world) throws Exception {
        Java2DGfx g = null;
        screen.state.opened = System.nanoTime() - 4_000_000_000L;
        for (int frame = 0; frame < 3; frame++) {
            g = new Java2DGfx(w, h, 2);
            if (world) PreviewTest.fakeWorld(g);
            assertTrue(Hammer.renderScreen(screen, g, 0, 0), name + " did not draw");
            Thread.sleep(40);
        }
        g.save(new File(out, name + ".png"));
        return g;
    }
}
