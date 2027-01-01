package pl.hammershop.client.preview;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Gfx;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.FxHub;
import pl.hammershop.client.core.Music;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.screens.ChatScreen;
import pl.hammershop.client.screens.ModMenuScreen;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Glass;

import java.nio.file.Files;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.function.Supplier;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Every single module: switched on and off, each of its settings pushed to its ends, drawn on the HUD in the game and in the
 * editor and opened in the panel – nothing may throw – and proof for each that its switch really changes something.
 */
class EveryModuleTest {
    static FakePlatform platform;

    /** A surface that paints nothing, counts everything and is strict about what it is given. */
    static final class Counting implements Gfx {
        final int w, h;
        final double scale;
        long marks;

        Counting(int realW, int realH, double scale) {
            this.w = (int) (realW / scale);
            this.h = (int) (realH / scale);
            this.scale = scale;
        }

        public int width() { return w; }
        public int height() { return h; }
        public double guiScale() { return scale; }
        public void fill(int x1, int y1, int x2, int y2, int argb) { marks = marks * 31 + x1 + 7L * y1 + 13L * x2 + 17L * y2 + argb; }
        public void gradient(int x1, int y1, int x2, int y2, int top, int bottom) { fill(x1, y1, x2, y2, top ^ bottom); }
        public void image(String texture, int x, int y, int w, int h, float u, float v, int uw, int vh, int texW, int texH, int argb) { marks = marks * 31 + texture.hashCode() + x + 7L * y + argb; }
        public void mesh(String texture, float[] xy, float[] uv, int[] argb, int corners) {
            assertEquals(0, corners % 4, "whole quads");
            for (int i = 0; i < corners * 2; i++) assertTrue(Float.isFinite(xy[i]), "a corner of a shape is nowhere");
            if (texture != null) for (int i = 0; i < corners * 2; i++) assertTrue(uv[i] >= 0 && uv[i] <= 1, "a shape reads beside its picture: " + uv[i]);
            marks = marks * 31 + corners + argb[0] + Float.floatToIntBits(xy[0]);
        }
        public String glass() { return "glass_behind"; }
        public int mcTextWidth(String text) { return text.length() * 6; }
        public void mcText(String text, int x, int y, int argb, boolean shadow) { marks = marks * 31 + text.hashCode() + x + argb; }
        public void item(Object stack, int x, int y) { marks = marks * 31 + String.valueOf(stack).hashCode(); }
        public void push() { }
        public void pop() { }
        public void translate(float x, float y) { assertTrue(Float.isFinite(x) && Float.isFinite(y), "moved nowhere"); }
        public void scale(float sx, float sy) { assertTrue(Float.isFinite(sx) && Float.isFinite(sy) && sx != 0 && sy != 0, "scaled to nothing"); }
        public void rotate(float radians) { }
        public void clip(int x1, int y1, int x2, int y2) { }
        public void unclip() { }
    }

    @BeforeAll
    static void init() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-every"));
        Hammer.init(platform);
    }

    @BeforeEach
    void fresh() {
        Hammer.init(platform);
        Hammer.config().welcomed = true;
        Hammer.config().plusActive = true;
        Hammer.config().plusUntil = 0;
        for (Module m : Modules.ALL) m.setEnabled(false);
        platform.inWorld = true;
        platform.shown = null;
        platform.heldKeys.clear();
        platform.pressed.clear();
    }

    @AfterEach
    void tidy() {
        for (Module m : Modules.ALL) {
            m.data().enabled = null;
            m.data().values.clear();
        }
        Hammer.config().glass = "light";
        Hammer.config().plusActive = false;
        platform.camera = 0;
        platform.shown = null;
        platform.heldKeys.clear();
        Music.reset();
    }

    private static long hud(boolean editor) {
        Counting g = new Counting(1366, 768, 3);
        if (editor) Hammer.drawHud(new Draw(g), true);
        else Hammer.renderHud(g);
        return g.marks;
    }

    /** What a setting is pushed to. */
    private static List<Runnable> ends(Setting<?> s) {
        List<Runnable> out = new ArrayList<>();
        if (s instanceof Setting.Bool b) {
            out.add(() -> b.set(!b.on()));
            out.add(() -> b.set(!b.on()));
        } else if (s instanceof Setting.Slider l) {
            out.add(() -> l.set(l.min));
            out.add(() -> l.set(l.max));
        } else if (s instanceof Setting.Choice c) {
            for (int i = 0; i < c.options.length; i++) {
                int to = i;
                out.add(() -> c.set(to));
            }
        } else if (s instanceof Setting.Color c) {
            out.add(() -> c.set(0x00000000));
            out.add(() -> c.set(0xFFFFFFFF));
            if (c.allowChroma) out.add(() -> c.setChroma(true));
        } else if (s instanceof Setting.Text t) {
            out.add(() -> t.set("ą".repeat(80)));
            out.add(() -> t.set(" , ,, §k"));
            out.add(() -> t.set(""));
        }
        return out;
    }

    @Test
    void everySettingOfEveryModuleHoldsAtItsEnds() {
        Music.put(Music.sample(), 50_000, true);
        for (String look : new String[] {"light", "color", "classic"}) {
            Hammer.config().glass = look;
            for (Module m : Modules.ALL) {
                int before = Hammer.problemCount();
                m.setEnabled(true);
                m.tick();
                hud(false);
                hud(true);
                for (Setting<?> s : m.settings) {
                    for (Runnable end : ends(s)) {
                        end.run();
                        m.tick();
                        hud(false);
                        hud(true);
                        assertEquals(before, Hammer.problemCount(), look + ": " + m.id + "." + s.id + " at an end of its range failed while drawing (see the log)");
                    }
                    assertTrue(!s.label().startsWith("setting."), "the name of " + m.id + "." + s.id);
                }
                m.resetSettings();
                m.setEnabled(false);
                m.tick();
                assertEquals(before, Hammer.problemCount(), m.id);
            }
        }
    }

    @Test
    void everyModuleOpensInThePanel() {
        int before = Hammer.problemCount();
        for (String look : new String[] {"light", "classic"}) {
            Hammer.config().glass = look;
            for (int[] size : new int[][] {{854, 480, 2}, {1366, 768, 3}, {1920, 1080, 4}}) {
                for (Module m : Modules.ALL) {
                    m.setEnabled(true);
                    ModMenuScreen s = new ModMenuScreen(m);
                    s.state.opened = System.nanoTime() - 4_000_000_000L;
                    s.state.probe = new java.util.HashMap<>();
                    for (int i = 0; i < 2; i++) assertTrue(Hammer.renderScreen(s, new Counting(size[0], size[1], size[2]), 5, 5), m.id + " at " + size[0]);
                    assertTrue(s.state.probe.containsKey("toggle." + m.id), m.id + " has its switch");
                    assertTrue(s.state.probe.containsKey("reset"), m.id + " can go back to its defaults");
                    m.setEnabled(false);
                }
            }
        }
        assertEquals(before, Hammer.problemCount());
    }

    /** Every module is found under one of the entries on the left, and by its name in the search. */
    @Test
    void everyModuleHasItsPlace() {
        var tabs = new TreeSet<String>();
        for (Module m : Modules.ALL) {
            tabs.add(m.category.id);
            assertNotEquals(m.category, m.also, m.id);
        }
        assertEquals(new TreeSet<>(List.of("hud", "combat", "gameplay", "visual", "world", "music", "performance")), tabs);
    }

    // ───────────── on and off ─────────────

    /** What can be seen, heard or asked – with the module's defaults, as a player who only flips the switch has it – from outside
     * while a module that has no place on the HUD is on – and is gone when it is off. */
    private static Map<String, Supplier<Object>> effects() {
        Map<String, Supplier<Object>> e = new LinkedHashMap<>();
        e.put("zoom", () -> {
            platform.heldKeys.add(Keys.ZOOM.id);
            Modules.zoom.tick();
            for (int i = 0; i < 3; i++) Hammer.fov(70);
            sleep(30);
            double fov = Hammer.fov(70);
            platform.heldKeys.clear();
            Modules.zoom.tick();
            return fov < 60;
        });
        e.put("freelook", () -> {
            platform.heldKeys.add(Keys.FREELOOK.id);
            if (Modules.freelook.enabled()) Modules.freelook.tick();
            boolean on = Hammer.freelook();
            platform.heldKeys.clear();
            if (Modules.freelook.enabled()) Modules.freelook.tick();
            return on;
        });
        e.put("waypoints", Hammer::chatWaypoints);
        e.put("worldmap", () -> opens(Keys.MAP));
        e.put("chat", Hammer::chatTabs);
        e.put("emotes", () -> opens(Keys.EMOTES));
        e.put("reactions", () -> opens(Keys.REACTIONS));
        e.put("graffiti", () -> pl.hammershop.client.core.Sprays.on());
        e.put("entrance", () -> pl.hammershop.client.core.Entrances.on());
        e.put("autosprint", () -> {
            platform.held.clear();
            if (Modules.autoSprint.enabled()) Modules.autoSprint.tick();
            return platform.held.contains(Platform.Move.SPRINT);
        });
        e.put("togglesneak", () -> platform.toggleSneak());
        e.put("deathpoint", () -> {
            var w = pl.hammershop.client.core.Waypoints.of(platform.worldKey());
            for (var p : new ArrayList<>(w)) pl.hammershop.client.core.Waypoints.remove(platform.worldKey(), p);
            pl.hammershop.client.core.Waypoints.died(platform);
            boolean there = !pl.hammershop.client.core.Waypoints.of(platform.worldKey()).isEmpty();
            for (var p : new ArrayList<>(pl.hammershop.client.core.Waypoints.of(platform.worldKey()))) pl.hammershop.client.core.Waypoints.remove(platform.worldKey(), p);
            return there;
        });
        e.put("summary", () -> opens(Keys.SESSION));
        e.put("calculator", () -> Hammer.ownChat("=2+2"));
        e.put("pausemenu", () -> {
            Hammer.config().pauseButtons = false;
            Hammer.renderPauseOverlay(new Counting(1366, 768, 3), 0, 0);
            Counting g = new Counting(1366, 768, 3);
            Hammer.renderPauseOverlay(g, 0, 0);
            Hammer.config().pauseButtons = true;
            return g.marks != 0;
        });
        e.put("sounds", () -> {
            return Hammer.soundVolume("weather.rain", "weather") < 0.9f;
        });
        e.put("photo", () -> opens(Keys.PHOTO));
        e.put("fullbright", () -> platform.gamma() > 2);
        e.put("nohurtcam", () -> platform.damageTilt() == 0);
        e.put("staticfov", () -> platform.fovEffects() == 0);
        e.put("tabping", Hammer::tabPing);
        e.put("tabbadge", () -> Hammer.tabBadge(platform.playerUuid(), true) != 0);
        e.put("titles", () -> pl.hammershop.client.core.Titles.on());
        e.put("moves", () -> pl.hammershop.client.core.Movers.on());
        e.put("overlays", () -> Hammer.lowFire() > 0 || Hammer.hidePumpkin() || Hammer.hideVignette());
        e.put("outline", () -> Hammer.outlineColor(0x66000000) != 0x66000000);
        e.put("hitcolor", () -> Hammer.hitTint(0xB2FF0000) != 0xB2FF0000); // (that is the game's own red)
        e.put("hitboxes", () -> Hammer.hitboxes() != null);
        e.put("pings", () -> pl.hammershop.client.core.Pings.on());
        e.put("tnttimer", () -> Hammer.tntTimer() != null);
        e.put("chunkborders", () -> Hammer.chunkBorders() != null);
        e.put("hands", () -> Hammer.hand(true) != null && !java.util.Arrays.equals(new float[] {1, 0, 0}, Hammer.hand(true)));
        e.put("oldanimations", () -> Hammer.oldAnimations() != 0);
        e.put("itemphysics", () -> Hammer.itemPhysics() != 0);
        e.put("motionblur", () -> Hammer.motionBlur() >= 0);
        e.put("styleforge", () -> {
            Modules.styleForge.set("sword", new pl.hammershop.client.core.Styles208.Spec("neon", -1, 60, 0, 100, false, 50));
            return Hammer.style("sword") != null;
        });
        e.put("glintcolor", () -> Hammer.glintColor() != 0);
        e.put("itempreview", () -> Hammer.shulkerPreview() && Hammer.mapPreview());
        e.put("killfx", () -> FxHub.kills() != null);
        e.put("hitfx", () -> FxHub.hits() != null);
        e.put("swordtrail", () -> FxHub.swordTrail() != null);
        e.put("aura", () -> FxHub.aura() != null);
        e.put("crosshair", () -> Hammer.hideVanillaCrosshair() && hudHas());
        e.put("moods", () -> FxHub.moods() != null);
        e.put("sky", () -> Hammer.sky() != null);
        e.put("weather", () -> Hammer.weather() != null);
        e.put("timechanger", () -> Hammer.dayTime(4242) != 4242);
        e.put("clouds", () -> Hammer.clouds() != null && Hammer.clouds().mode() != pl.hammershop.client.module.feature.World.Clouds.GAME);
        e.put("fog", () -> Hammer.fog() != null);
        e.put("skyfx", () -> Hammer.skyEffects() != null);
        e.put("ambience", () -> Hammer.ambience() != null);
        e.put("raindrops", () -> Modules.rainScreen.enabled());
        e.put("breath", () -> Hammer.breath() != null);
        e.put("footprints", () -> Hammer.footprints() != null);
        e.put("wetworld", () -> Hammer.wetWorld() != null);
        e.put("landingwave", () -> Hammer.landingWave() != null);
        e.put("blockanims", () -> Hammer.blockAnimations() != null);
        e.put("jumpring", () -> FxHub.jumpRing() != null);
        e.put("dissolve", () -> FxHub.dissolve() != null);
        e.put("neongrid", () -> FxHub.grid() != null);
        e.put("clips", () -> Modules.clips.enabled());
        e.put("colorsaturation", () -> pl.hammershop.client.core.ColorGrade.saturation() != 100);
        e.put("colorfilter", () -> FxHub.colorFilter() != null && FxHub.colorFilter().effect() != null);
        e.put("fpsguard", () -> {
            Modules.fpsGuard.onDisable(); // (it starts from nothing)
            for (int i = 0; i < 12; i++) Modules.fpsGuard.sees(20 + i); // (a slow game that gets better with every step)
            return Hammer.hideEntity(pl.hammershop.client.module.feature.Perf.ITEM, 250_000, 2) && Hammer.guardFog(192) < 1f;
        });
        e.put("turbo", Glass::saving);
        e.put("worldsize", () -> Hammer.worldScale() < 1f);
        e.put("entitylimit", () -> Hammer.limitsEntities() && Hammer.hideEntity(pl.hammershop.client.module.feature.Perf.ITEM, 250_000, 1));
        e.put("blocklimit", () -> Hammer.limitsBlocks() && Hammer.hideBlockEntity(pl.hammershop.client.module.feature.Perf.CHEST, 9000, 60, 9000));
        e.put("namelimit", () -> Hammer.hideName(true, 250_000));
        e.put("noanimations", Hammer::freezeTextures);
        e.put("particles", () -> {
            int kept = 0;
            for (int i = 0; i < 400; i++) for (String kind : new String[] {"explosion", "hit", "block", "weather", "other"}) if (Hammer.particle(kind)) kept++;
            return kept < 2000;
        });
        e.put("backgroundfps", () -> Hammer.framerateLimit(144, false) < 144);
        e.put("menufps", () -> {
            platform.menu = true;
            int limit = Hammer.framerateLimit(240, true);
            platform.menu = false;
            return limit < 240;
        });
        e.put("afk", () -> {
            Hammer.afk().input(System.currentTimeMillis() - 3_600_000L);
            int limit = Hammer.framerateLimit(240, true);
            Hammer.activity();
            return limit < 240;
        });
        e.put("ownname", Hammer::ownNameTag);
        e.put("replay", () -> opens(Keys.REPLAY));
        e.put("plans", () -> {
            platform.shown = null;
            platform.pressed.clear();
            platform.pressed.add(Keys.MEASURE.id);
            platform.heldKeys.add(Keys.MEASURE.id);
            Hammer.tick();
            sleep(500);
            Hammer.tick();
            platform.pressed.clear();
            platform.heldKeys.clear();
            boolean open = platform.shown != null;
            platform.shown = null;
            Hammer.tick();
            return open;
        });
        e.put("anvil", () -> Hammer.enchantTip("minecraft:mending", true, false) != null);
        e.put("friendcolor", () -> {
            String friend = "0123456789abcdef0123456789abcdef";
            befriend(friend);
            boolean colored = Hammer.friendColor(friend, false) != -1;
            befriend(null);
            return colored;
        });
        return e;
    }

    private static void befriend(String account) {
        List<pl.hammershop.client.core.Friends.Friend> all = account == null ? List.of() : List.of(new pl.hammershop.client.core.Friends.Friend(account, "Steve", "online", "", "", 0));
        pl.hammershop.client.core.Friends.put(new pl.hammershop.client.core.Friends.List_(all, List.of(), List.of(), List.of()));
    }

    private static void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private static boolean opens(Keys key) {
        platform.shown = null;
        platform.pressed.clear();
        platform.pressed.add(key.id);
        Hammer.tick();
        boolean open = platform.shown != null;
        platform.shown = null;
        platform.pressed.clear();
        return open;
    }

    private static boolean hudHas() {
        return hud(false) != 0;
    }

    @Test
    void everySwitchChangesSomething() {
        Map<String, Supplier<Object>> effects = effects();
        List<String> wrong = new ArrayList<>();
        Music.put(Music.sample(), 50_000, true);
        for (Module m : Modules.ALL) {
            Supplier<Object> effect = effects.remove(m.id);
            if (m instanceof HudModule && effect == null) {
                // on the HUD: something is drawn while it is on (with sample content, as in the editor), nothing when it is off
                long off = hud(true);
                m.setEnabled(true);
                m.tick();
                long on = hud(true);
                hud(true);
                m.setEnabled(false);
                long again = hud(true);
                if (off != 0 || again != 0) wrong.add(m.id + " draws while it is off");
                if (on == 0) wrong.add(m.id + " draws nothing while it is on");
                continue;
            }
            if (effect == null) {
                wrong.add(m.id + " – say here what it does");
                continue;
            }
            Object off = effect.get();
            m.setEnabled(true);
            Object on = effect.get();
            m.setEnabled(false);
            Object again = effect.get();
            if (!Boolean.FALSE.equals(off)) wrong.add(m.id + " works while it is off");
            if (!Boolean.TRUE.equals(on)) wrong.add(m.id + " does nothing while it is on");
            if (!Boolean.FALSE.equals(again)) wrong.add(m.id + " goes on after it was switched off");
        }
        assertTrue(effects.isEmpty(), "no such modules: " + effects.keySet());
        assertTrue(wrong.isEmpty(), String.join("\n", wrong));
    }

    /** „Mój nick pod F5” is the one switch of the own name: a title over the head brings none along. */
    @Test
    void theOwnNameHasOneSwitch() {
        Hammer.config().styles = Map.of(pl.hammershop.client.core.Styles.TITLE, "title_pvpking");
        Modules.titles.setEnabled(true);
        assertFalse(Hammer.ownNameTag(), "a title is worn, the switch is off: no nick");
        assertTrue(Modules.titles.settings.stream().noneMatch(s -> s.id.equals("name")), "the second switch is gone");
        Modules.titles.data().values.put("name", true); // what an older version saved
        assertFalse(Hammer.ownNameTag());
        Modules.ownName.setEnabled(true);
        assertTrue(Hammer.ownNameTag());
        Modules.ownName.setEnabled(false);
        assertFalse(Hammer.ownNameTag());
        Hammer.config().styles = Map.of();
    }
}
