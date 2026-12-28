package pl.hammershop.client.preview;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.nio.file.Files;
import java.util.HashMap;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.WorldEntry;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.screens.MainMenuScreen;
import pl.hammershop.client.screens.WorldsScreen;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Ui;

/**
 * „Jeden gracz” in the Hammer look against a fake world list: what it shows, what it asks the game for, and its
 * pictures (build/preview/S-worlds-*.png).
 */
class WorldsScreenTest {
    private static final int W = 1366, H = 768;
    private static FakePlatform platform;
    private static File out;

    @BeforeAll
    static void init() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-worlds"));
        Hammer.init(platform);
        out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
        out.mkdirs();
    }

    @BeforeEach
    void fresh() {
        Hammer.init(platform);
        platform.inWorld = false;
        platform.worlds = new FakeWorlds().sample();
        platform.missing.clear();
        platform.opened.clear();
        Hammer.config().worldsScreen = true;
        Hammer.config().worldsList = false;
        Hammer.config().worldsSort = "recent";
        Hammer.config().animations = true;
        Hammer.input().reset();
        Lang.load("pl_pl");
    }

    @AfterEach
    void tidy() {
        Hammer.input().reset();
        Lang.load("pl_pl");
        platform.inWorld = true;
    }

    // ───────────── the words ─────────────

    @Test
    void searchAndSortOnlyChangeTheView() {
        List<WorldEntry> all = platform.worlds.worlds;
        assertEquals(all, WorldsScreen.shown(all, "", "recent"), "as the game orders them");
        List<WorldEntry> byName = WorldsScreen.shown(all, "", "name");
        assertEquals(all.size(), byName.size());
        assertEquals("Baza z ziomkami", byName.get(0).name());
        assertEquals("Farma żelaza i redstone", byName.get(1).name());
        // accents and case do not matter; the folder's name is searched too
        assertEquals(List.of("Wiśniowy gaj"), WorldsScreen.shown(all, "WISNIOWY", "recent").stream().map(WorldEntry::name).toList());
        assertEquals(List.of("Nowy świat"), WorldsScreen.shown(all, "new world", "recent").stream().map(WorldEntry::name).toList());
        assertTrue(WorldsScreen.shown(all, "nie ma takiego", "recent").isEmpty());
    }

    @Test
    void whenAWorldWasPlayed() {
        long now = 1_800_000_000_000L, min = 60_000L, hour = 60 * min, day = 24 * hour;
        assertEquals("", WorldsScreen.ago(0, now), "the game does not know");
        assertEquals("przed chwilą", WorldsScreen.ago(now - 30_000, now));
        assertEquals("12 min temu", WorldsScreen.ago(now - 12 * min, now));
        assertEquals("5 godz. temu", WorldsScreen.ago(now - 5 * hour, now));
        assertEquals("wczoraj", WorldsScreen.ago(now - 30 * hour, now));
        assertEquals("3 dni temu", WorldsScreen.ago(now - 3 * day, now));
        assertTrue(WorldsScreen.ago(now - 90 * day, now).matches("\\d\\d\\.\\d\\d\\.\\d{4}"), "a date once a month has passed");
        Lang.load("en_us");
        assertEquals("3 days ago", WorldsScreen.ago(now - 3 * day, now));
    }

    // ───────────── the screen ─────────────

    private static Java2DGfx frame(WorldsScreen screen, float x, float y) {
        Java2DGfx g = new Java2DGfx(W, H, 2);
        assertTrue(Hammer.renderScreen(screen, g, x, y), "the worlds screen drew");
        return g;
    }

    private static WorldsScreen open() {
        WorldsScreen screen = new WorldsScreen(new MainMenuScreen());
        screen.state.opened = System.nanoTime() - 4_000_000_000L;
        screen.state.probe = new HashMap<>();
        screen.opened();
        frame(screen, 0, 0);
        frame(screen, 0, 0);
        return screen;
    }

    private static float[] at(WorldsScreen screen, String id) {
        float[] r = screen.state.probe.get(id);
        assertNotNull(r, "widget " + id + " is on the screen");
        float s = Ui.uiScale(new Java2DGfx(W, H, 2));
        return new float[] {(r[0] + r[2] / 2f) * s, (r[1] + r[3] / 2f) * s};
    }

    /** Two clicks as quick as a person's: on a surface that paints nothing, however busy this computer is. */
    private static void twice(WorldsScreen screen, String id) {
        float[] p = at(screen, id);
        for (int i = 0; i < 2; i++) {
            screen.state.probe.clear();
            Hammer.input().mouseDown(0);
            assertTrue(Hammer.renderScreen(screen, new EveryModuleTest.Counting(W, H, 2), p[0], p[1]));
            Hammer.input().mouseUp(0);
            assertTrue(Hammer.renderScreen(screen, new EveryModuleTest.Counting(W, H, 2), p[0], p[1]));
        }
    }

    private static Java2DGfx click(WorldsScreen screen, String id) {
        float[] p = at(screen, id);
        frame(screen, p[0], p[1]);
        screen.state.probe.clear();
        Hammer.input().mouseDown(0);
        frame(screen, p[0], p[1]);
        Hammer.input().mouseUp(0);
        return frame(screen, p[0], p[1]);
    }

    private static Java2DGfx key(WorldsScreen screen, int key) {
        Hammer.input().key(key, 0);
        return frame(screen, 0, 0);
    }

    private static void type(WorldsScreen screen, String text) {
        for (int i = 0; i < text.length(); i++) Hammer.input().typed(text.charAt(i));
        frame(screen, 0, 0);
    }

    private Java2DGfx shot(String name, WorldsScreen screen, int w, int h) throws Exception {
        Java2DGfx g = null;
        screen.state.opened = System.nanoTime() - 4_000_000_000L;
        for (int i = 0; i < 3; i++) {
            g = new Java2DGfx(w, h, 2);
            assertTrue(Hammer.renderScreen(screen, g, 0, 0), name + " did not draw");
            Thread.sleep(30);
        }
        g.save(new File(out, name + ".png"));
        return g;
    }

    @Test
    void theGameIsAskedForEverything() {
        FakeWorlds book = platform.worlds;
        WorldsScreen screen = open();
        assertEquals(1, book.opened);
        assertEquals("Baza z ziomkami", screen.picked(), "the world played last is picked");

        // the big button plays, the small ones edit, re-create and delete – each is the game's own action
        click(screen, "worlds.play");
        click(screen, "worlds.edit");
        click(screen, "worlds.recreate");
        click(screen, "worlds.delete");
        assertEquals(List.of("play:0", "edit:0", "recreate:0", "delete:0"), book.calls);

        // the keys: arrows pick, Enter plays, Delete deletes (the game asks its own question), F5 reads again
        book.calls.clear();
        key(screen, Input.KEY_RIGHT);
        key(screen, Input.KEY_RIGHT);
        assertEquals("Miasto", screen.picked());
        key(screen, Input.KEY_LEFT);
        assertEquals("Hardcore 3", screen.picked());
        key(screen, Input.KEY_ENTER);
        key(screen, Input.KEY_DELETE);
        key(screen, Input.KEY_F5);
        assertEquals(List.of("play:1", "delete:1", "reload"), book.calls);

        // „Nowy świat” is the game's own button
        book.calls.clear();
        click(screen, "worlds.new");
        assertEquals(List.of("create"), book.calls);

        // the game's own list is always one click away
        click(screen, "worlds.classic");
        assertEquals(List.of("vanilla:SINGLEPLAYER"), platform.opened);
    }

    @Test
    void aWorldTheGameWouldNotOpenCannotBePlayedFromHere() {
        FakeWorlds book = platform.worlds;
        WorldsScreen screen = open();
        screen.pick("Farma zelaza");
        frame(screen, 0, 0);
        click(screen, "worlds.play");
        click(screen, "worlds.edit");
        click(screen, "worlds.delete");
        key(screen, Input.KEY_ENTER);
        key(screen, Input.KEY_DELETE);
        assertTrue(book.calls.isEmpty(), "the game's own buttons would be greyed out: " + book.calls);
    }

    @Test
    void theCarouselFollowsClicksArrowsAndTheSearch() {
        FakeWorlds book = platform.worlds;
        platform.inWorld = true; // a plain backdrop: quick frames, so two clicks count as a double click
        WorldsScreen screen = open();
        click(screen, "worlds.next");
        assertEquals("Hardcore 3", screen.picked());
        click(screen, "worlds.prev");
        assertEquals("Baza z ziomkami", screen.picked());

        // a click on a neighbour brings it to the middle, and does not play it
        for (int i = 0; i < 12; i++) frame(screen, 0, 0); // the carousel comes to rest first
        click(screen, "worlds.block.Miasto");
        assertEquals("Miasto", screen.picked());
        assertTrue(book.calls.isEmpty());
        for (int i = 0; i < 12; i++) frame(screen, 0, 0);
        // two quick clicks on the middle block play it
        twice(screen, "worlds.block.Miasto");
        assertEquals(List.of("play:2"), book.calls);

        // the search narrows the carousel; the picked world follows what is left
        book.calls.clear();
        click(screen, "worlds.search");
        type(screen, "zim");
        frame(screen, 0, 0);
        assertEquals("Zimowa wioska", screen.picked());
        key(screen, Input.KEY_ENTER);
        assertEquals(List.of("play:4"), book.calls);
    }

    @Test
    void theListModeAndTheSortAreRemembered() {
        WorldsScreen screen = open();
        click(screen, "worlds.view");
        assertTrue(Hammer.config().worldsList);
        frame(screen, 0, 0);
        click(screen, "worlds.row.Wisniowy gaj");
        assertEquals("Wisniowy gaj", screen.picked());
        click(screen, "worlds.sort");
        assertEquals("name", Hammer.config().worldsSort);
        click(screen, "worlds.sort");
        assertEquals("recent", Hammer.config().worldsSort);
        click(screen, "worlds.view");
        assertFalse(Hammer.config().worldsList);
    }

    @Test
    void noWorldsYetIsAFriendlyStartAndLoadingSaysSo() throws Exception {
        FakeWorlds book = platform.worlds;
        book.worlds.clear();
        WorldsScreen screen = open();
        assertNull(screen.picked());
        shot("S-worlds-06-pl-empty", screen, W, H);
        click(screen, "worlds.first");
        assertEquals(List.of("create"), book.calls);

        book.loading = true;
        screen = open();
        Java2DGfx g = shot("S-worlds-07-pl-loading", screen, W, H);
        assertNotNull(g);
        assertFalse(screen.state.probe.containsKey("worlds.first"), "no „create your first world” while the game still reads the folder");
    }

    @Test
    void theSwitchAndTheFlagDecide() {
        assertTrue(Hammer.worldsScreen());
        Hammer.config().worldsScreen = false;
        assertFalse(Hammer.worldsScreen(), "switched off in the settings");
        Hammer.config().worldsScreen = true;
        platform.missing.add(Platform.Feature.WORLDS_SCREEN);
        assertFalse(Hammer.worldsScreen(), "a game version without it keeps the game's screen");
        platform.missing.clear();
        FakeWorlds keep = platform.worlds;
        platform.worlds = null;
        assertFalse(Hammer.worldsScreen());
        platform.worlds = keep;
    }

    @Test
    void pictures() throws Exception {
        WorldsScreen screen = open();
        shot("S-worlds-01-pl-1366", screen, W, H);
        screen.pick("Miasto");
        for (int i = 0; i < 30; i++) frame(screen, 0, 0);
        shot("S-worlds-02-pl-picked", screen, W, H);
        shot("S-worlds-03-pl-1920", screen, 1920, 1080);
        shot("S-worlds-04-pl-854", screen, 854, 480);
        // the picked world's three small buttons carry their names here (the bar is wide enough)
        frame(screen, 0, 0);
        assertTrue(screen.state.probe.get("worlds.recreate")[2] > 55, "„Odtwórz” is written out, not an icon alone");
        Hammer.config().worldsList = true;
        shot("S-worlds-05-pl-list", screen, W, H);
        shot("S-worlds-11-pl-854-list", screen, 854, 480);
        Hammer.config().worldsList = false;

        // one world only, and a hardcore one
        platform.worlds.worlds.subList(2, platform.worlds.worlds.size()).clear();
        platform.worlds.worlds.remove(0);
        screen = open();
        shot("S-worlds-08-pl-one", screen, W, H);

        // a world the game would not open, in English
        platform.worlds = new FakeWorlds().sample();
        Lang.load("en_us");
        screen = open();
        screen.pick("Farma zelaza");
        for (int i = 0; i < 30; i++) frame(screen, 0, 0);
        shot("S-worlds-09-en-locked", screen, W, H);
        Lang.load("pl_pl");

        // nothing fits the search
        screen = open();
        click(screen, "worlds.search");
        type(screen, "kopalnia diamentów");
        shot("S-worlds-10-pl-search", screen, W, H);
        assertEquals(0, Hammer.problemCount());
    }
}
