package pl.hammershop.client.preview;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.module.TextHud;
import pl.hammershop.client.module.feature.Perf;
import pl.hammershop.client.module.hud.PerfHuds;
import pl.hammershop.client.screens.ModMenuScreen;

import java.io.File;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The „Wydajność” tab: what the distance limits leave undrawn, what „Tryb turbo” takes and gives back (also after a
 * restart and when the player changed something by hand), the frame limit in menus, and the new HUDs' numbers.
 */
class PerfTest {
    static FakePlatform platform;
    static File out;

    @BeforeAll
    static void init() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-perf"));
        Hammer.init(platform);
        out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
    }

    @AfterEach
    void clean() {
        for (Module m : Modules.ALL) {
            m.data().enabled = null;
            m.data().values.remove(Perf.Turbo.SAVED);
            m.resetSettings();
        }
        platform.menu = false;
        platform.packs = List.of();
        platform.gliding = false;
        platform.solo = false;
        Hammer.input().reset();
        assertEquals(0, Hammer.problemCount(), "something failed while drawing (see the log)");
    }

    private static Module module(String id) {
        Module m = Modules.byId(id);
        assertNotNull(m, "module " + id);
        return m;
    }

    private static void set(String module, String setting, Object value) {
        for (Setting<?> s : module(module).settings) {
            if (!s.id.equals(setting)) continue;
            if (s instanceof Setting.Bool b) b.set((Boolean) value);
            else if (s instanceof Setting.Slider sl) sl.set(((Number) value).floatValue());
            else throw new AssertionError("a setting of another kind: " + setting);
            return;
        }
        throw new AssertionError("no setting " + setting + " in " + module);
    }

    private static double sq(double d) {
        return d * d;
    }

    @Test
    void theTabHoldsItsModulesAndTheMovedOnesKeepTheirIds() {
        List<String> ids = new ArrayList<>();
        for (Module m : Modules.ALL) if (m.category == Module.Category.PERFORMANCE) ids.add(m.id);
        assertEquals(List.of("fpsguard", "turbo", "worldsize", "entitylimit", "blocklimit", "namelimit", "noanimations", "particles", "backgroundfps", "afk", "menufps", "perfstats"), ids, "the guard and turbo first, then the limits, then what moved here");
        // saved settings are found by the id: the three that moved must keep theirs, and their old default state
        assertTrue(module("backgroundfps").enabled(), "„Mniej FPS w tle” is still on by default");
        assertFalse(module("particles").enabled());
        assertFalse(module("afk").enabled());
        for (String id : ids) if (!id.equals("backgroundfps")) assertFalse(module(id).enabled(), id + " is off until the player turns it on");
        for (String id : List.of("pinggraph", "lag", "pickups", "elytra", "packs", "ownname")) assertFalse(module(id).enabled(), id);
    }

    @Test
    void theLimitsLeaveFarThingsUndrawn() {
        assertFalse(Hammer.hideEntity(Perf.ITEM, sq(200), 101), "off: nothing is hidden");
        assertFalse(Hammer.limitsEntities());
        module("entitylimit").setEnabled(true);
        assertTrue(Hammer.limitsEntities());
        Perf.frame();
        assertFalse(Hammer.hideEntity(Perf.ITEM, sq(23), 102), "an item 23 blocks away is drawn (the limit is 24)");
        assertTrue(Hammer.hideEntity(Perf.ITEM, sq(25), 103));
        assertTrue(Hammer.hideEntity(Perf.XP, sq(17), 104), "XP orbs: 16 blocks");
        assertFalse(Hammer.hideEntity(Perf.STAND, sq(31), 105));
        assertTrue(Hammer.hideEntity(Perf.STAND, sq(33), 106));
        assertTrue(Hammer.hideEntity(Perf.FRAME, sq(33), 107));
        assertFalse(Hammer.hideEntity(Perf.MOB, sq(47), 108));
        assertTrue(Hammer.hideEntity(Perf.MOB, sq(49), 109));
        assertFalse(Hammer.hideEntity(Perf.NONE, sq(500), 110), "players, bosses and the rest are never hidden");
        // the game (or another mod) may ask about the same entity again in one frame: it still counts once
        assertTrue(Hammer.hideEntity(Perf.MOB, sq(49), 9001));
        assertTrue(Hammer.hideEntity(Perf.MOB, sq(49), 9001));
        Perf.frame();
        assertEquals(6, Perf.hiddenEntities(), "the frame's count for the HUD");
        Perf.frame();
        assertEquals(0, Perf.hiddenEntities());
        // each kind has its own switch and distance
        set("entitylimit", "limit_mobs", false);
        assertFalse(Hammer.hideEntity(Perf.MOB, sq(120), 111));
        set("entitylimit", "limit_items_at", 64f);
        assertFalse(Hammer.hideEntity(Perf.ITEM, sq(60), 112));
        assertTrue(Hammer.hideEntity(Perf.ITEM, sq(65), 113));

        // block entities: measured from the camera
        double cx = platform.cameraX();
        double cy = platform.cameraY();
        double cz = platform.cameraZ();
        assertFalse(Hammer.hideBlockEntity(Perf.CHEST, cx + 60, cy, cz), "off");
        module("blocklimit").setEnabled(true);
        assertTrue(Hammer.limitsBlocks());
        assertFalse(Hammer.hideBlockEntity(Perf.CHEST, cx + 31, cy, cz));
        assertTrue(Hammer.hideBlockEntity(Perf.CHEST, cx + 33, cy, cz));
        assertTrue(Hammer.hideBlockEntity(Perf.CHEST, cx + 20, cy + 20, cz + 20), "in a straight line through the air: 34.6 blocks");
        assertFalse(Hammer.hideBlockEntity(Perf.SIGN, cx, cy, cz - 23));
        assertTrue(Hammer.hideBlockEntity(Perf.SIGN, cx, cy, cz - 25));
        assertTrue(Hammer.hideBlockEntity(Perf.OTHER, cx, cy + 33, cz));
        assertFalse(Hammer.hideBlockEntity(Perf.NONE, cx + 300, cy, cz), "beacons and end portals stay");
        set("blocklimit", "limit_signs", false);
        assertFalse(Hammer.hideBlockEntity(Perf.SIGN, cx, cy, cz - 60));
        assertTrue(Hammer.hideBlockEntity(Perf.OTHER, cx, cy + 33, cz), "asked about twice");
        Perf.frame();
        assertEquals(4, Perf.hiddenBlocks(), "every block once");

        // name tags
        assertFalse(Hammer.hideName(true, sq(60)), "off");
        module("namelimit").setEnabled(true);
        assertFalse(Hammer.hideName(true, sq(31)));
        assertTrue(Hammer.hideName(true, sq(33)));
        assertTrue(Hammer.hideName(false, sq(33)), "names of mobs too");
        set("namelimit", "name_mobs", false);
        assertFalse(Hammer.hideName(false, sq(60)));
        set("namelimit", "name_distance", 16f);
        assertTrue(Hammer.hideName(true, sq(17)));
    }

    @Test
    void turboTakesAndGivesBackExactlyWhatItChanged() {
        Perf.Turbo turbo = (Perf.Turbo) module("turbo");
        module("sky").setEnabled(true);
        module("ambience").setEnabled(true);
        module("blocklimit").setEnabled(true); // the player had this one on already
        assertFalse(module("wetworld").enabled());
        assertFalse(module("entitylimit").enabled());

        turbo.setEnabled(true);
        assertFalse(module("sky").enabled(), "heavy effects go off");
        assertFalse(module("ambience").enabled());
        assertTrue(module("entitylimit").enabled(), "the limits go on");
        assertTrue(module("blocklimit").enabled());
        assertTrue(module("namelimit").enabled());
        assertEquals(List.of("entitylimit+", "namelimit+", "sky-", "ambience-"), turbo.held(), "only what it really changed is remembered");

        // the player wants the ambience back while turbo stays on: that is the player's choice from now on
        module("ambience").setEnabled(true);
        turbo.setEnabled(false);
        assertTrue(module("sky").enabled(), "back on");
        assertTrue(module("ambience").enabled());
        assertFalse(module("entitylimit").enabled(), "back off");
        assertFalse(module("namelimit").enabled());
        assertTrue(module("blocklimit").enabled(), "was on before turbo – stays on");
        assertFalse(module("wetworld").enabled(), "was off before turbo – stays off");
        assertNull(turbo.data().values.get(Perf.Turbo.SAVED));
        assertTrue(turbo.held().isEmpty());

        // a limit the player switched off by hand during turbo is not switched off „back” … it was off already
        turbo.setEnabled(true);
        module("entitylimit").setEnabled(false);
        turbo.setEnabled(false);
        assertFalse(module("entitylimit").enabled());
        assertTrue(module("sky").enabled());
    }

    @Test
    void turboSurvivesARestartAndFollowsItsOwnSwitches() {
        Perf.Turbo turbo = (Perf.Turbo) module("turbo");
        module("sky").setEnabled(true);
        module("motionblur").setEnabled(true);
        turbo.setEnabled(true);
        Object saved = turbo.data().values.get(Perf.Turbo.SAVED);
        assertNotNull(saved);
        // the game starts again: every module that is on gets onEnable – turbo must not forget what it took
        Modules.apply(true);
        Modules.tick();
        assertEquals(saved, turbo.data().values.get(Perf.Turbo.SAVED), "the note in the profile is untouched");
        assertFalse(module("sky").enabled());

        // „Wyłącz ciężkie efekty Hammer” switched off while turbo is on: the effects come back, the limits stay
        set("turbo", "turbo_effects", false);
        Modules.tick();
        assertTrue(module("sky").enabled());
        assertTrue(module("motionblur").enabled());
        assertTrue(module("entitylimit").enabled());
        set("turbo", "turbo_limits", false);
        Modules.tick();
        assertFalse(module("entitylimit").enabled());
        set("turbo", "turbo_effects", true);
        Modules.tick();
        assertFalse(module("sky").enabled());
        turbo.setEnabled(false);
        assertTrue(module("sky").enabled());
        assertTrue(module("motionblur").enabled());
        assertFalse(module("entitylimit").enabled());

        // other parts of the client can name their own heavy modules
        assertTrue(Perf.Turbo.HEAVY.containsAll(List.of("sky", "wetworld", "ambience", "motionblur", "skyfx", "raindrops", "footprints", "breath", "landingwave", "blockanims")));
        for (String id : Perf.Turbo.HEAVY) assertNotNull(Modules.byId(id), "a heavy module that does not exist: " + id);
    }

    @Test
    void theLaunchersWeakModeSwitchesTurboOnOnceAndTakesItBack() {
        Perf.Turbo turbo = (Perf.Turbo) module("turbo");
        try {
            module("sky").setEnabled(true);
            Hammer.config().turbo = true;
            Modules.apply(true);
            assertTrue(turbo.enabled(), "the mode switches turbo on");
            assertFalse(module("sky").enabled());
            assertTrue(Hammer.freezeTextures(), "and textures stand still");
            Hammer.config().graphics = "low";
            assertEquals("", Hammer.config().lastingGraphics(), "nothing in the profile is lowered for good – the mode gives everything back");
            // the player switches it off in the game: the next start leaves it off, though the mode is still on
            turbo.setEnabled(false);
            Modules.apply(true);
            assertFalse(turbo.enabled());
            assertFalse(Hammer.freezeTextures());
            turbo.setEnabled(true);
            // the mode is gone: what it had switched on goes off, everything as before
            Hammer.config().turbo = false;
            Modules.apply(true);
            assertFalse(turbo.enabled());
            assertTrue(module("sky").enabled());
            assertNull(turbo.data().values.get(Perf.Turbo.LAUNCHER));
            // turbo was the player's own before the mode: it stays when the mode goes
            turbo.setEnabled(true);
            Hammer.config().turbo = true;
            Modules.apply(true);
            Hammer.config().turbo = false;
            Modules.apply(true);
            assertTrue(turbo.enabled());
            assertEquals("low", Hammer.config().lastingGraphics(), "without the mode the light preset lowers them, as before");
        } finally {
            Hammer.config().turbo = false;
            Hammer.config().graphics = "";
            turbo.setEnabled(false);
            turbo.data().values.remove(Perf.Turbo.LAUNCHER);
        }
    }

    @Test
    void turboThinsParticlesAndCanStopTextures() {
        assertTrue(Hammer.particle("other"));
        assertFalse(Hammer.freezeTextures());
        module("turbo").setEnabled(true);
        set("turbo", "turbo_particles", 0f);
        for (int i = 0; i < 50; i++) assertFalse(Hammer.particle("other"), "none stay at 0%");
        set("turbo", "turbo_particles", 1f);
        for (int i = 0; i < 50; i++) assertTrue(Hammer.particle("other"));
        set("turbo", "turbo_particles", 0.5f);
        int kept = 0;
        for (int i = 0; i < 4000; i++) if (Hammer.particle("other")) kept++;
        assertTrue(kept > 1700 && kept < 2300, "about half stay: " + kept);
        // the „Cząsteczki” module still has its say
        module("particles").setEnabled(true);
        set("particles", "particle_amount", 1f); // (its own share is a chance too: 60 % unless changed)
        set("particles", "particle_explosions", false);
        set("turbo", "turbo_particles", 1f);
        assertFalse(Hammer.particle("explosion"));
        assertTrue(Hammer.particle("other"));

        assertFalse(Hammer.freezeTextures(), "textures move unless asked");
        set("turbo", "turbo_animations", true);
        assertTrue(Hammer.freezeTextures());
        module("turbo").setEnabled(false);
        assertFalse(Hammer.freezeTextures());
        module("noanimations").setEnabled(true);
        assertTrue(Hammer.freezeTextures());
    }

    @Test
    void fewerFramesOnlyWhileAMenuIsOpen() {
        module("backgroundfps").setEnabled(false);
        assertEquals(144, Hammer.framerateLimit(144, true));
        module("menufps").setEnabled(true);
        assertEquals(144, Hammer.framerateLimit(144, true), "playing: the game's own limit");
        platform.menu = true;
        assertEquals(60, Hammer.framerateLimit(144, true), "the pause menu is open");
        assertEquals(30, Hammer.framerateLimit(30, true), "never above the game's own limit");
        set("menufps", "menu_fps", 30f);
        assertEquals(30, Hammer.framerateLimit(144, true));
    }

    @Test
    void theStatisticsAreWorkedOutFromTheFramesThemselves() {
        PerfHuds.Stats stats = (PerfHuds.Stats) module("perfstats");
        stats.clear();
        assertEquals(0f, stats.compute()[0], "no frames, no numbers");
        for (int i = 0; i < 99; i++) stats.frame(10f);
        stats.frame(50f);
        float[] n = stats.compute();
        assertEquals(10.4f, n[2], 0.001f, "mean frame time");
        assertEquals(1000f / 10.4f, n[0], 0.01f, "average FPS");
        assertEquals(20f, n[1], 0.01f, "the worst 1 % of 100 frames is the one of 50 ms");
        // 600 frames are kept: the old ones fall out
        for (int i = 0; i < 600; i++) stats.frame(5f);
        n = stats.compute();
        assertEquals(200f, n[0], 0.01f);
        assertEquals(200f, n[1], 0.01f);
        stats.clear();
    }

    private static Game.Item item(String id, String name, int count) {
        return new Game.Item(id, id, name, count, 0, 0);
    }

    @Test
    void onlyWhatWasPickedUpFromTheGroundIsListed() {
        PerfHuds.Pickups hud = (PerfHuds.Pickups) module("pickups");
        hud.clear();
        long t = 1_000_000;
        hud.watch(List.of(item("minecraft:stone", "Kamień", 10)), t);
        assertTrue(hud.entries().isEmpty(), "what is in the inventory at the start is no pick-up");
        // the game says „picked up”, a moment later the inventory has three diamonds more
        hud.picked(t + 100);
        hud.watch(List.of(item("minecraft:stone", "Kamień", 10), item("minecraft:diamond", "Diament", 3)), t + 150);
        assertEquals(1, hud.entries().size());
        assertEquals("Diament", hud.entries().get(0).name);
        assertEquals(3, hud.entries().get(0).amount);
        // more of the same adds up in the same line – also when the inventory changes a little before the note comes
        hud.watch(List.of(item("minecraft:stone", "Kamień", 10), item("minecraft:diamond", "Diament", 5)), t + 2000);
        assertEquals(3, hud.entries().get(0).amount, "waits for the game's note");
        hud.picked(t + 2100);
        hud.watch(List.of(item("minecraft:stone", "Kamień", 10), item("minecraft:diamond", "Diament", 5)), t + 2150);
        assertEquals(5, hud.entries().get(0).amount);
        // taken out of a chest (no pick-up): not listed
        hud.watch(List.of(item("minecraft:stone", "Kamień", 74), item("minecraft:diamond", "Diament", 5)), t + 6000);
        hud.watch(List.of(item("minecraft:stone", "Kamień", 74), item("minecraft:diamond", "Diament", 5)), t + 7500);
        assertTrue(hud.entries().isEmpty(), "the diamonds' line has faded (4 s), the stone never showed");
        hud.clear();
    }

    @Test
    void theNewHudsSayWhatTheyShould() throws Exception {
        // server lag: only on a server, only after the silence set
        PerfHuds.Lag lag = (PerfHuds.Lag) module("lag");
        assertEquals(-1, lag.silence(platform, 1000), "a second is nothing");
        assertEquals(5.0, lag.silence(platform, 5000), 0.001);
        assertEquals(-1, lag.silence(platform, -1), "no packet yet");
        platform.solo = true;
        assertEquals(-1, lag.silence(platform, 60000), "alone in one's own world the game may simply be paused");
        platform.solo = false;

        // elytra: nothing unless gliding (the fake player wears a chestplate, so even „flying” shows nothing)
        TextHud elytra = (TextHud) module("elytra");
        assertTrue(elytra.currentLines(platform, false).isEmpty());
        platform.gliding = true;
        assertTrue(elytra.currentLines(platform, false).isEmpty(), "creative flight without an elytra");
        assertEquals(4, elytra.currentLines(platform, true).size(), "the editor shows a sample");

        // resource packs
        TextHud packs = (TextHud) module("packs");
        assertTrue(packs.currentLines(platform, false).isEmpty(), "no packs, no HUD");
        platform.packs = List.of("Paczka A", "Paczka B", "Paczka C", "Paczka D", "Paczka E");
        Thread.sleep(5);
        PerfHuds.Packs fresh = new PerfHuds.Packs();
        List<String[]> lines = fresh.currentLines(platform, false);
        assertEquals(6, lines.size(), "a head, four packs and „… i jeszcze 1”");
        assertEquals("Paczki zasobów: 5", lines.get(0)[1]);
        assertEquals("• Paczka A", lines.get(1)[1]);
        assertEquals("… i jeszcze 1", lines.get(5)[1]);

        // the own name tag follows its switch and the HUD's own
        assertFalse(Hammer.ownNameTag());
        module("ownname").setEnabled(true);
        assertTrue(Hammer.ownNameTag());
    }

    @Test
    void picturesOfTheTabAndTheNewHuds() throws Exception {
        Perf.Turbo turbo = (Perf.Turbo) module("turbo");
        // the tab
        ModMenuScreen tab = new ModMenuScreen(turbo);
        tab.escape(); // back from turbo's settings to the tab's tiles
        render(tab, 1920, 1080, 3, 700, 300).save(new File(out, "96-performance-tab.png"));
        render(new ModMenuScreen(turbo), 1920, 1080, 3, 0, 0).save(new File(out, "96b-turbo-settings.png"));
        render(new ModMenuScreen(module("entitylimit")), 1920, 1080, 3, 0, 0).save(new File(out, "96c-entity-limit-settings.png"));
        ModMenuScreen small = new ModMenuScreen(turbo);
        small.escape();
        render(small, 1280, 720, 2, 0, 0).save(new File(out, "96d-performance-tab-720p.png"));
        ModMenuScreen tiny = new ModMenuScreen(turbo);
        tiny.escape();
        render(tiny, 854, 480, 2, 0, 0).save(new File(out, "96e-performance-tab-480p.png"));
        // turbo on: the tab shows what it switched
        turbo.setEnabled(true);
        ModMenuScreen on = new ModMenuScreen(turbo);
        on.escape();
        render(on, 1920, 1080, 3, 0, 0).save(new File(out, "96f-performance-tab-turbo-on.png"));
        turbo.setEnabled(false);

        // the new HUDs alone on the screen, as the editor shows them (samples)
        for (Module m : Modules.ALL) m.setEnabled(false);
        for (String id : List.of("perfstats", "pinggraph", "pickups", "elytra", "lag", "packs")) module(id).setEnabled(true);
        platform.packs = List.of("Paczka A 32x", "Paczka B");
        pl.hammershop.client.screens.HudEditorScreen editor = new pl.hammershop.client.screens.HudEditorScreen();
        pl.hammershop.client.screens.HudEditorScreen.resetPanel();
        Java2DGfx g = null;
        for (int i = 0; i < 3; i++) {
            g = render(editor, 1920, 1080, 3, 0, 0);
            Thread.sleep(30);
        }
        g.save(new File(out, "97-new-huds-in-the-editor.png"));
    }

    private static Java2DGfx render(pl.hammershop.client.ui.UiScreen screen, int w, int h, double scale, float mx, float my) throws Exception {
        screen.state.opened = System.nanoTime() - 4_000_000_000L;
        Java2DGfx g = null;
        for (int frame = 0; frame < 3; frame++) {
            g = new Java2DGfx(w, h, scale);
            PreviewTest.fakeWorld(g);
            assertTrue(Hammer.renderScreen(screen, g, mx, my));
            Thread.sleep(20);
        }
        return g;
    }
}
