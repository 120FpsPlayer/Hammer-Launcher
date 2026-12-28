package pl.hammershop.client.preview;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.module.feature.MoodsModule;
import pl.hammershop.client.module.feature.SkyModule;
import pl.hammershop.client.screens.ModMenuScreen;
import pl.hammershop.client.ui.Glass;
import pl.hammershop.client.ui.Ui;

import java.nio.file.Files;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** „Hammer Mody”: every module and every setting can be reached, wherever it stands now. */
class PanelTest {
    private static final int W = 1366, H = 768;
    static FakePlatform platform;

    @BeforeAll
    static void init() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-panel"));
        Hammer.init(platform);
    }

    @BeforeEach
    void fresh() {
        Hammer.init(platform);
        platform.shown = null;
        platform.inWorld = true;
        Hammer.config().welcomed = true;
        Hammer.config().plusActive = true;
        for (Module m : Modules.ALL) m.data().values.clear();
    }

    @AfterEach
    void tidy() {
        Hammer.config().plusActive = false;
        for (Module m : Modules.ALL) {
            m.data().enabled = null;
            m.data().values.clear();
            m.setFavorite(false);
        }
    }

    private static ModMenuScreen open() {
        ModMenuScreen s = new ModMenuScreen();
        s.state.opened = System.nanoTime() - 4_000_000_000L;
        s.state.probe = new HashMap<>();
        frame(s, 0, 0);
        frame(s, 0, 0);
        return s;
    }

    private static void frame(ModMenuScreen s, float x, float y) {
        s.state.probe.clear();
        assertTrue(Hammer.renderScreen(s, new EveryModuleTest.Counting(W, H, 3), x, y), "the panel draws");
    }

    private static void click(ModMenuScreen s, String id) {
        float[] at = s.state.probe.get(id);
        assertNotNull(at, id + " is on the screen: " + new TreeSet<>(s.state.probe.keySet()));
        float k = Ui.uiScale(new EveryModuleTest.Counting(W, H, 3));
        float x = (at[0] + Math.min(at[2] / 2, 20)) * k, y = (at[1] + at[3] / 2) * k;
        frame(s, x, y);
        Hammer.input().mouseDown(0);
        frame(s, x, y);
        Hammer.input().mouseUp(0);
        frame(s, x, y);
        frame(s, 0, 0);
    }

    /** A notch of the wheel over the middle of the window (it glides there: that takes a moment). */
    private static void down(ModMenuScreen s) {
        Hammer.input().scroll(-2);
        frame(s, W / 6f, H / 6f);
        try {
            Thread.sleep(12);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private static void search(ModMenuScreen s, String text) {
        click(s, "search");
        for (int i = 0; i < text.length(); i++) Hammer.input().typed(text.charAt(i));
        frame(s, 0, 0);
        frame(s, 0, 0);
    }

    private static Set<String> modules(ModMenuScreen s) {
        Set<String> out = new TreeSet<>();
        for (String k : s.state.probe.keySet()) if (k.startsWith("toggle.")) out.add(k.substring(7));
        return out;
    }

    @Test
    void everyModuleStandsUnderAnEntry() {
        ModMenuScreen s = open();
        Set<String> found = new TreeSet<>();
        for (String tab : new String[] {"hud", "combat", "gameplay", "visual", "world", "music", "performance"}) {
            click(s, "tab." + tab);
            // the list is longer than the window: it is scrolled to its end
            for (int i = 0; i < 40; i++) {
                found.addAll(modules(s));
                down(s);
            }
            frame(s, 0, 0);
        }
        Set<String> missing = new TreeSet<>();
        for (Module m : Modules.ALL) if (!found.contains(m.id)) missing.add(m.id);
        assertTrue(missing.isEmpty(), "nowhere to be found: " + missing);
        assertFalse(s.state.probe.containsKey("tab.favorites"), "no star yet: no entry");
        assertFalse(s.state.probe.containsKey("tab.forge"), "no style forge in this build of the test");
    }

    @Test
    void theSearchLooksEverywhereAndDoesNotNeedPolishLetters() {
        for (String[] ask : new String[][] {{"zwierzak", "emotes"}, {"SNIEG", "footprints"}, {"slowa", "lyrics"}, {"fps", "fps"}, {"nick pod", "ownname"}, {"cel", "target"}}) {
            ModMenuScreen s = open();
            search(s, ask[0]);
            assertTrue(modules(s).contains(ask[1]), ask[0] + " → " + modules(s));
        }
        ModMenuScreen s = open();
        search(s, "qqqq");
        assertTrue(modules(s).isEmpty());
    }

    @Test
    void favouritesHaveAnEntryOnceThereIsOne() {
        Modules.byId("minimap").setFavorite(true);
        ModMenuScreen s = open();
        click(s, "tab.favorites");
        assertEquals(Set.of("minimap"), modules(s));
        click(s, "fav.minimap");
        assertTrue(modules(s).isEmpty());
        assertTrue(s.state.probe.containsKey("tab.favorites"), "the page one stands on does not vanish");
        click(s, "tab.hud");
        assertFalse(s.state.probe.containsKey("tab.favorites"));
    }

    @Test
    void aClickOnATileOpensItsSettingsBesideTheList() {
        ModMenuScreen s = open();
        assertTrue(s.state.probe.containsKey("glass.more"), "nothing picked: the glass at a glance");
        click(s, "gear.cps");
        assertTrue(s.state.probe.containsKey("back"));
        assertTrue(s.state.probe.containsKey("toggle.keystrokes"), "the list stays");
        assertTrue(s.state.probe.keySet().stream().anyMatch(k -> k.startsWith("set.cps.")), "its settings are there");
        assertFalse(s.escape(), "Esc goes back to the list first");
        frame(s, 0, 0);
        assertFalse(s.state.probe.containsKey("back"));
        assertTrue(s.escape());
    }

    @Test
    void everySettingHasItsRow() {
        List<String> missing = new ArrayList<>();
        for (Module m : Modules.ALL) {
            m.setEnabled(true);
            if (m instanceof SkyModule || m instanceof MoodsModule) continue; // (their pictures are the choice)
            for (Setting<?> s : m.settings) {
                if (s.shown != null && !s.shown.getAsBoolean() && !reveal(m, s)) {
                    missing.add(m.id + "." + s.id + " is never shown");
                    continue;
                }
                ModMenuScreen screen = new ModMenuScreen(m);
                screen.state.opened = System.nanoTime() - 4_000_000_000L;
                screen.state.probe = new HashMap<>();
                frame(screen, 0, 0);
                if (!screen.state.probe.containsKey("set." + m.id + "." + s.id)) missing.add(m.id + "." + s.id);
                m.data().values.clear();
            }
            m.setEnabled(false);
        }
        assertTrue(missing.isEmpty(), "no row for: " + missing);
    }

    /** Finds the one switch or list that brings a hidden setting out. */
    private static boolean reveal(Module m, Setting<?> hidden) {
        for (Setting<?> s : m.settings) {
            if (s == hidden) continue;
            if (s instanceof Setting.Bool b) {
                b.set(!b.on());
                if (hidden.shown.getAsBoolean()) return true;
                b.set(!b.on());
            } else if (s instanceof Setting.Choice c) {
                int was = c.get();
                for (int i = 0; i < c.options.length; i++) {
                    c.set(i);
                    if (hidden.shown.getAsBoolean()) return true;
                }
                c.set(was);
            }
        }
        return false;
    }

    @Test
    void theGlassPageChangesTheGlass() {
        ModMenuScreen s = open();
        click(s, "tab.glass");
        assertTrue(s.hidesHud(), "its samples stand where the HUD would be");
        click(s, "glass.style.dark");
        assertEquals(Glass.DARK, Hammer.config().glass);
        click(s, "glass.style.classic");
        assertEquals(Glass.CLASSIC, Hammer.config().glass);
        assertTrue(s.state.probe.containsKey("glass.style.light"), "and back again");
        click(s, "glass.style.light");
        assertEquals(Glass.LIGHT, Hammer.config().glass);
        assertTrue(s.state.probe.containsKey("glass.reset"), "back to the defaults: " + new TreeSet<>(s.state.probe.keySet()));
        Hammer.config().glassBlur = 10;
        Hammer.config().glassShine = 0;
        for (int i = 0; i < 30; i++) down(s);
        frame(s, 0, 0);
        click(s, "glass.reset");
        assertEquals(70, Hammer.config().glassBlur);
        assertEquals(62, Hammer.config().glassShine);
    }

    @Test
    void theStyleForgeHasAnEntryOnceItIsThere() {
        assertFalse(Hammer.styleForge());
        boolean[] asked = {false};
        Hammer.styleForge(() -> {
            asked[0] = true;
            return new ModMenuScreen();
        });
        try {
            ModMenuScreen s = open();
            click(s, "tab.forge");
            assertTrue(asked[0], "a click opens it");
            assertNotNull(platform.shown);
        } finally {
            Hammer.styleForge(null);
        }
        assertFalse(Hammer.styleForge());
    }
}
