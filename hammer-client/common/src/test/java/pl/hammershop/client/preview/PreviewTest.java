package pl.hammershop.client.preview;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.screens.HudEditorScreen;
import pl.hammershop.client.screens.MainMenuScreen;
import pl.hammershop.client.screens.ModMenuScreen;
import pl.hammershop.client.screens.PhotoScreen;
import pl.hammershop.client.ui.UiScreen;

import java.io.File;
import java.nio.file.Files;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Renders every screen of the client into build/preview/*.png and checks that nothing throws. */
class PreviewTest {
    static FakePlatform platform;
    static File out;

    @BeforeAll
    static void init() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-preview"));
        Files.writeString(platform.dir.resolve("hammerclient-launcher.json"), "{\"discordUrl\":\"https://discord.gg/gRqFb6MmWX\",\"shopUrl\":\"https://hammershop.pl\",\"brand\":\"HammerShop\"}");
        Hammer.init(platform);
        out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
    }

    /** Draws a screen a few frames (so animations settle) and saves the last one. */
    static Java2DGfx shot(String name, UiScreen screen, int w, int h, double guiScale, boolean world, float mouseX, float mouseY) throws Exception {
        Java2DGfx g = null;
        screen.state.opened = System.nanoTime() - 4_000_000_000L;
        for (int frame = 0; frame < 3; frame++) {
            g = new Java2DGfx(w, h, guiScale);
            if (world) fakeWorld(g);
            assertTrue(Hammer.renderScreen(screen, g, mouseX, mouseY), name + " did not draw");
            Thread.sleep(60);
        }
        g.save(new File(out, name + ".png"));
        return g;
    }

    static void fakeWorld(Java2DGfx g) {
        g.gradient(0, 0, g.width(), g.height() * 6 / 10, 0xFF7EB6FF, 0xFFCFE6FF);
        g.gradient(0, g.height() * 6 / 10, g.width(), g.height(), 0xFF5E9E4A, 0xFF2F5E27);
    }

    /** „Wygląd menu gry”: two pictures to pick from, at the top of the client's own settings. */
    @Test
    void menuStyles() throws Exception {
        platform.inWorld = true;
        Hammer.config().menusAt = 0;
        shot("78-menu-look", ModMenuScreen.settings(), 1920, 1080, 3, true, 0, 0);
        pl.hammershop.client.core.MenuStyle.pick("classic");
        assertFalse(Hammer.config().serversScreen);
        assertFalse(Hammer.config().pauseScreen);
        assertTrue(Hammer.config().gameScreens);
        shot("78-menu-look-classic", ModMenuScreen.settings(), 1366, 768, 2, true, 0, 0);
        pl.hammershop.client.core.MenuStyle.one(() -> Hammer.config().serversScreen = true);
        assertEquals("own", pl.hammershop.client.core.MenuStyle.current(Hammer.config()));
        String told = java.nio.file.Files.readString(platform.configDir().resolve("hammerclient-menus.json"));
        assertTrue(told.contains("\"style\":\"own\""), told);
        pl.hammershop.client.core.MenuStyle.pick("hammer");
    }

    /** Pingi: the wheel, and marks in the world – near, far, at the edge of the screen. */
    @Test
    void pings() throws Exception {
        platform.inWorld = true;
        shot("79-pings-wheel", new pl.hammershop.client.screens.PingsScreen(), 1366, 768, 2, true, 341 + 60, 192 - 10);
        for (Object[] m : new Object[][] {{"here", 3.0, -1.0, -12.0}, {"danger", -9.0, 2.0, -30.0}, {"loot", 60.0, 0.0, -4.0}}) {
            platform.aimed = new double[] {platform.x() + (double) m[1], platform.y() + (double) m[2], platform.z() + (double) m[3]};
            pl.hammershop.client.core.Pings.tick();
            platform.pressed.add("ping");
            platform.heldKeys.add("ping");
            pl.hammershop.client.core.Pings.tick();
            platform.heldKeys.remove("ping");
            pl.hammershop.client.core.Pings.ping((String) m[0]);
            pl.hammershop.client.core.Pings.tick();
            Thread.sleep(470);
        }
        assertTrue(pl.hammershop.client.core.Pings.marks().size() >= 3);
        Hammer.renderHud(new Java2DGfx(1366, 768, 2)); // (the field of view is known from the first frame on)
        Java2DGfx g = new Java2DGfx(1366, 768, 2);
        fakeWorld(g);
        Hammer.renderHud(g);
        g.save(new File(out, "79-pings-world.png"));
        // out of the world: nothing of it stays for the next one
        platform.inWorld = false;
        pl.hammershop.client.core.Pings.tick();
        assertEquals(0, pl.hammershop.client.core.Pings.marks().size());
        platform.inWorld = true;
    }

    @Test
    void mainMenu() throws Exception {
        platform.inWorld = false;
        shot("01-menu-1080p", new MainMenuScreen(), 1920, 1080, 4, false, 300, 150);
        shot("02-menu-720p", new MainMenuScreen(), 1280, 720, 2, false, 0, 0);
        shot("03-menu-480p", new MainMenuScreen(), 854, 480, 2, false, 0, 0);
        platform.inWorld = true;
    }

    @Test
    void christmas() throws Exception {
        var cfg = Hammer.config();
        assertTrue(pl.hammershop.client.core.Lang.has("christmas.greeting"));
        platform.inWorld = false;
        try {
            // without the season (the usual look, also after the holidays) nothing of Christmas is drawn
            Java2DGfx g = shot("02-menu-720p", new MainMenuScreen(), 1280, 720, 2, false, 0, 0);
            assertTrue(g.used.contains("background") && !g.used.contains("christmas_background") && !g.used.contains("christmas_hat"), g.used.toString());

            cfg.season = pl.hammershop.client.core.Config.CHRISTMAS;
            g = shot("26-menu-christmas", new MainMenuScreen(), 1920, 1080, 4, false, 300, 150);
            assertTrue(g.used.contains("christmas_background") && g.used.contains("christmas_hat") && !g.used.contains("background"), g.used.toString());
            shot("26b-menu-christmas-720p", new MainMenuScreen(), 1280, 720, 2, false, 0, 0);
            shot("26c-menu-christmas-480p", new MainMenuScreen(), 854, 480, 2, false, 0, 0);

            // the player's own Hammer+ background stays: only the snow and the hat come on top of it
            cfg.plusActive = true;
            cfg.menuBackground = "aurora";
            g = shot("27-menu-christmas-plus-aurora", new MainMenuScreen(), 1280, 720, 2, false, 0, 0);
            assertTrue(g.used.contains("background_mono") && g.used.contains("christmas_hat") && !g.used.contains("christmas_background"), g.used.toString());
            cfg.plusActive = false;
            cfg.menuBackground = "default";

            platform.inWorld = true;
            shot("28-mods-christmas", new ModMenuScreen(), 1920, 1080, 3, true, 280, 150);
        } finally {
            cfg.season = "";
            cfg.plusActive = false;
            cfg.menuBackground = "default";
            platform.inWorld = true;
        }
        assertEquals(0, Hammer.problemCount());
    }

    @Test
    void modMenu() throws Exception {
        shot("04-mods", new ModMenuScreen(), 1920, 1080, 3, true, 280, 150);
        Module keystrokes = Modules.byId("keystrokes");
        shot("05-mod-settings", new ModMenuScreen(keystrokes), 1920, 1080, 3, true, 0, 0);
        shot("05b-mod-settings-coords", new ModMenuScreen(Modules.byId("coords")), 1920, 1080, 3, true, 0, 0);
        shot("05c-mod-settings-minimap", new ModMenuScreen(Modules.byId("minimap")), 1920, 1080, 3, true, 0, 0);
        shot("05d-mod-settings-autowalk", new ModMenuScreen(Modules.byId("autowalk")), 1920, 1080, 3, true, 0, 0);
        shot("05e-mod-settings-sky", new ModMenuScreen(Modules.byId("sky")), 1920, 1080, 3, true, 0, 0);
        shot("05f-mod-settings-clouds", new ModMenuScreen(Modules.byId("clouds")), 1920, 1080, 3, true, 0, 0);
        shot("05g-mod-settings-fog", new ModMenuScreen(Modules.byId("fog")), 1920, 1080, 3, true, 0, 0);
        shot("05h-mod-settings-skyfx", new ModMenuScreen(Modules.byId("skyfx")), 1920, 1080, 3, true, 0, 0);
        shot("05i-mod-settings-footprints", new ModMenuScreen(Modules.byId("footprints")), 1920, 1080, 3, true, 0, 0);
        shot("05f-mod-settings-sky-720p", new ModMenuScreen(Modules.byId("sky")), 1280, 720, 2, true, 0, 0);
        ModMenuScreen settings = new ModMenuScreen();
        java.lang.reflect.Field tab = ModMenuScreen.class.getDeclaredField("tab");
        tab.setAccessible(true);
        tab.set(settings, "settings");
        shot("06-client-settings", settings, 1920, 1080, 3, true, 0, 0);
        shot("07-mods-720p", new ModMenuScreen(), 1280, 720, 2, true, 0, 0);
        shot("08-mods-480p", new ModMenuScreen(), 854, 480, 2, true, 0, 0);
    }

    @Test
    void crosshairEditor() throws Exception {
        var cfg = Hammer.config();
        boolean plus = cfg.plusActive;
        cfg.plusActive = true;
        try {
            var ch = Modules.crosshair;
            shot("40-crosshair-settings", new ModMenuScreen(ch), 1920, 1080, 3, true, 0, 0);
            var editor = new pl.hammershop.client.screens.CrosshairEditorScreen(ch);
            shot("41-crosshair-editor", editor, 1920, 1080, 3, true, 600, 400);
            shot("41b-crosshair-editor-480p", new pl.hammershop.client.screens.CrosshairEditorScreen(ch), 854, 480, 2, true, 0, 0);
            // the drawing is saved as you go and the crosshair can switch to it
            assertTrue(!ch.pixels().empty());
            ch.useCustom();
            ch.setEnabled(true);
            assertTrue(ch.custom());
            Java2DGfx g = new Java2DGfx(1920, 1080, 3);
            fakeWorld(g);
            Hammer.renderHud(g);
            g.save(new File(out, "42-crosshair-custom-in-game.png"));
            // without Hammer+ the drawn style is locked and the default shape is used
            cfg.plusActive = false;
            assertTrue(!ch.custom());
        } finally {
            cfg.plusActive = plus;
            Modules.crosshair.resetSettings();
            Modules.crosshair.data().enabled = null;
        }
        assertEquals(0, Hammer.problemCount(), "the crosshair editor failed while drawing (see the log)");
    }

    @Test
    void hud() throws Exception {
        for (Module m : Modules.ALL) m.setEnabled(true);
        Java2DGfx g = new Java2DGfx(1920, 1080, 3);
        fakeWorld(g);
        Hammer.renderHud(g);
        Thread.sleep(30);
        g = new Java2DGfx(1920, 1080, 3);
        fakeWorld(g);
        Hammer.renderHud(g);
        g.save(new File(out, "09-hud.png"));
        shot("10-hud-editor", new HudEditorScreen(), 1920, 1080, 3, true, 60, 40);
        Hammer.config().hudFont = "hammer";
        g = new Java2DGfx(1920, 1080, 3);
        fakeWorld(g);
        Hammer.renderHud(g);
        g.save(new File(out, "11-hud-smooth-font.png"));
        Hammer.config().hudFont = "minecraft";
        for (Module m : Modules.ALL) m.data().enabled = null;
        assertEquals(0, Hammer.problemCount(), "a HUD module or screen failed while drawing (see the log)");
    }

    @Test
    void logo() throws Exception {
        // The player list badges: 8 pixels tall – one per GUI pixel, like the game's font next to them – and the
        // Hammer+ one clearly wider (the game checks the same once its fonts are loaded).
        var hammer = javax.imageio.ImageIO.read(getClass().getResource("/assets/hammerclient/textures/font/badge_hammer.png"));
        var plus = javax.imageio.ImageIO.read(getClass().getResource("/assets/hammerclient/textures/font/badge_plus.png"));
        assertEquals(8, hammer.getHeight());
        assertEquals(8, plus.getHeight());
        assertTrue(hammer.getWidth() >= 6 && hammer.getWidth() <= 10, "hammer badge " + hammer.getWidth() + " px wide");
        assertTrue(plus.getWidth() >= hammer.getWidth() + 3, "Hammer+ badge " + plus.getWidth() + " px wide");

        // The logo at the sizes the client uses (HUD 14, editor 24, panels 28, main menu 60) at every real scale the
        // game can pick: each row is one scale (1×, 1.5×, 2× … 6× real pixels per unit). Every rendering logo.json
        // names gets drawn here, and Java2DGfx checks the texture sizes.
        float[] units = {1, 1.5f, 2, 2.5f, 3, 4, 5, 6};
        int width = 0;
        int height = 8;
        for (float u : units) {
            width = Math.max(width, Math.round((14 + 24 + 28 + 60 + 14 + 6 * 8) * u));
            height += Math.round(64 * u) + 8;
        }
        Java2DGfx g = new Java2DGfx(width, height, 1);
        g.fill(0, 0, width, height, 0xFF140E08);
        pl.hammershop.client.ui.Draw d = new pl.hammershop.client.ui.Draw(g);
        float y = 8;
        for (float u : units) {
            d.push();
            d.translate(8, y);
            d.scale(u);
            float x = 0;
            d.pixelLogo(x, 0, 14, 0xFFFFFFFF, true);
            x += 14 + 8;
            for (int size : new int[] {14, 24, 28, 60}) {
                d.logo(x, 0, size, 0xFFFFFFFF);
                x += size + 8;
            }
            d.pop();
            y += Math.round(64 * u) + 8;
        }
        g.save(new File(out, "25-logo.png"));

        // Small, it is pixel art drawn at whole real pixels: no colour but the hammer's own (nothing blurred).
        var sprites = javax.imageio.ImageIO.read(getClass().getResource("/assets/hammerclient/textures/logo_pixel.png"));
        java.util.Set<Integer> palette = new java.util.HashSet<>();
        for (int py = 0; py < sprites.getHeight(); py++) for (int px = 0; px < sprites.getWidth(); px++) palette.add(sprites.getRGB(px, py));
        for (float u : new float[] {1, 1.5f, 2, 3}) {
            for (boolean blocky : new boolean[] {true, false}) {
                Java2DGfx small = new Java2DGfx(120, 120, 1);
                pl.hammershop.client.ui.Draw sd = new pl.hammershop.client.ui.Draw(small);
                sd.translate(3.3f, 7.7f);
                sd.scale(u);
                sd.pixelLogo(1.2f, 0.6f, blocky ? 14 : 30 / u, 0xFFFFFFFF, blocky);
                for (int py = 0; py < 120; py++) {
                    for (int px = 0; px < 120; px++) {
                        int c = small.image.getRGB(px, py);
                        assertTrue((c >>> 24) == 0 || palette.contains(c), "a blended pixel at " + u + "× (" + px + ", " + py + ")");
                    }
                }
            }
        }
    }

    @Test
    void modulesHaveTextsAndIcons() {
        for (Module m : Modules.ALL) {
            assertTrue(!m.name().startsWith("module."), "name of " + m.id);
            assertTrue(!m.description().startsWith("module."), "description of " + m.id);
            assertTrue(pl.hammershop.client.ui.Draw.hasIcon(m.icon), "icon of " + m.id + ": " + m.icon);
            for (var s : m.settings) assertTrue(!s.label().startsWith("setting."), "label of " + m.id + "." + s.id);
        }
        // 101 + 9 effects and moods + the 13 of the „Wydajność” tab and the new HUDs + Graffiti and „Wejście z efektem” + „Tytuły nad nickiem”
        // + „Co teraz gra” and „Tekst piosenki” + „Wiadomości znajomych” + „Kuźnia stylów” + „Chód i poza” + „Licznik TNT”
        // + „Pingi” + „Nasycenie kolorów” + „Klipy” + „Powtórki”, „Hologram budowli”, „Miarka”, „Pomocnik kowadła” and „Znajomi na kolorowo” + „Strażnik FPS”
        assertEquals(123 + 2 + 1 + 2 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 5 + 1 + 1, Modules.ALL.size());
    }

    @Test
    void tabBadges() {
        var P = pl.hammershop.client.core.Presence.class;
        var cfg = Hammer.config();
        String me = platform.playerUuid();
        String other = "11111111111141118111111111111111";
        String plus = "22222222222242228222222222222222";
        String nobody = "33333333333343338333333333333333";
        pl.hammershop.client.core.Presence.clear();
        try {
            // Your own name: the hammer, with a + for Hammer+ – also without any server.
            assertEquals(1, Hammer.tabBadge(me, true));
            cfg.plusActive = true;
            assertEquals(2, Hammer.tabBadge(me, true));
            cfg.plusActive = false;
            // Others: nothing without a server, and nothing until it has answered.
            assertEquals(0, Hammer.tabBadge(other, false));
            cfg.api = "https://example.invalid/api/launcher";
            assertEquals(0, Hammer.tabBadge(other, false));
            pl.hammershop.client.core.Presence.accept(java.util.List.of(other, plus, nobody), "{\"players\":{\"" + other + "\":\"h\",\"" + plus + "\":\"p\",\"x\":\"p\"}}");
            assertEquals(1, Hammer.tabBadge(other, false));
            assertEquals(2, Hammer.tabBadge(plus, false));
            assertEquals(0, Hammer.tabBadge(nobody, false));
            // "No badge" is asked again soon (a player who joins with us announces himself a moment later), less often while it stays so.
            assertEquals(java.util.List.of(15_000L, 30_000L, 60_000L, 120_000L, 120_000L), java.util.stream.IntStream.range(0, 5).mapToObj(m -> pl.hammershop.client.core.Presence.keep(0, m)).toList());
            assertEquals(120_000L, pl.hammershop.client.core.Presence.keep(1, 0));
            assertEquals(120_000L, pl.hammershop.client.core.Presence.keep(2, 0));
            // Offline-mode ids (not version 4) and broken ids never get one.
            assertEquals(0, Hammer.tabBadge("11111111111131118111111111111111", false));
            assertEquals(0, Hammer.tabBadge("steve", false));
            assertEquals(0, Hammer.tabBadge(null, false));
            // The "players online" HUD counts them: me and the two others on the list.
            assertEquals(3, pl.hammershop.client.core.Presence.count(platform.online, me));
            // What is sent: who I am (or null when I do not want to be shown) and who I ask about.
            assertEquals("{\"me\":\"" + me + "\",\"uuids\":[\"" + other + "\"]}", pl.hammershop.client.core.Presence.request(me, java.util.List.of(other), false));
            assertEquals("{\"me\":null,\"uuids\":[]}", pl.hammershop.client.core.Presence.request("", java.util.List.of(), false));
            // „Pokazuj innym, że gram na Hammer Client” off: said so once – never together with „I am playing”
            assertEquals("{\"me\":null,\"uuids\":[],\"hidden\":true}", pl.hammershop.client.core.Presence.request("", java.util.List.of(), true));
            assertEquals("{\"me\":\"" + me + "\",\"uuids\":[]}", pl.hammershop.client.core.Presence.request(me, java.util.List.of(), true));
            // A broken answer changes nothing and is reported to the caller.
            org.junit.jupiter.api.Assertions.assertThrows(RuntimeException.class, () -> pl.hammershop.client.core.Presence.accept(java.util.List.of(other), "<html>502</html>"));
            org.junit.jupiter.api.Assertions.assertThrows(RuntimeException.class, () -> pl.hammershop.client.core.Presence.accept(java.util.List.of(other), "{\"capes\":{}}"));
            assertEquals(1, Hammer.tabBadge(other, false));
            // The module switched off: no badge anywhere, not even your own.
            Modules.tabBadge.setEnabled(false);
            assertEquals(0, Hammer.tabBadge(me, true));
            assertEquals(0, Hammer.tabBadge(plus, false));
        } finally {
            Modules.tabBadge.data().enabled = null;
            cfg.api = "";
            cfg.plusActive = false;
            pl.hammershop.client.core.Presence.clear();
        }
        assertTrue(P != null);
    }

    @Test
    void offlineServerPlayersAreFoundUnderTheirAccount() {
        var A = pl.hammershop.client.core.Accounts.class;
        var cfg = Hammer.config();
        // A server without Microsoft sign-in makes the id up from the nickname (version 3).
        String lampus = java.util.UUID.nameUUIDFromBytes("OfflinePlayer:Lampus".getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString().replace("-", "");
        String nobody = java.util.UUID.nameUUIDFromBytes("OfflinePlayer:Nikt".getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString().replace("-", "");
        String real = "44444444444444448444444444444444";
        assertTrue(!pl.hammershop.client.core.Accounts.real(lampus) && pl.hammershop.client.core.Accounts.real(real));
        pl.hammershop.client.core.Accounts.clear();
        pl.hammershop.client.core.Presence.clear();
        try {
            // Without the website nothing is asked: the made-up id stays.
            assertEquals(lampus, pl.hammershop.client.core.Accounts.of(lampus, "Lampus"));
            cfg.api = "https://example.invalid/api/launcher";
            // A real id is used as it is; a made-up one until the website has answered.
            assertEquals(real, pl.hammershop.client.core.Accounts.of(real, "Lampus"));
            assertEquals(lampus, pl.hammershop.client.core.Accounts.of(lampus, "Lampus"));
            pl.hammershop.client.core.Accounts.accept(java.util.List.of("Lampus", "Nikt", "Zly"),
                    "{\"accounts\":{\"Lampus\":\"44444444-4444-4444-8444-444444444444\",\"Zly\":\"33333333333333338333333333333333\"}}");
            assertEquals(real, pl.hammershop.client.core.Accounts.of(lampus, "Lampus"));
            assertEquals(nobody, pl.hammershop.client.core.Accounts.of(nobody, "Nikt"));
            // only a real account is taken from the answer
            assertEquals(lampus, pl.hammershop.client.core.Accounts.of(lampus, "Zly"));
            // names that cannot be nicknames (an NPC's coloured name) are never asked about
            assertEquals(lampus, pl.hammershop.client.core.Accounts.of(lampus, "\u00a7aSklep"));
            assertEquals(lampus, pl.hammershop.client.core.Accounts.of(lampus, null));
            // …and under the account the badge (and so the emotes) and the cosmetics are found
            pl.hammershop.client.core.Presence.accept(java.util.List.of(real), "{\"players\":{\"" + real + "\":\"p\"}}");
            assertEquals(2, Hammer.tabBadge(pl.hammershop.client.core.Accounts.of(lampus, "Lampus"), false));
            assertEquals(0, Hammer.tabBadge(lampus, false));
            // A broken answer changes nothing and is reported to the caller.
            org.junit.jupiter.api.Assertions.assertThrows(RuntimeException.class, () -> pl.hammershop.client.core.Accounts.accept(java.util.List.of("Lampus"), "<html>502</html>"));
            org.junit.jupiter.api.Assertions.assertThrows(RuntimeException.class, () -> pl.hammershop.client.core.Accounts.accept(java.util.List.of("Lampus"), "{\"players\":{}}"));
            assertEquals(real, pl.hammershop.client.core.Accounts.of(lampus, "Lampus"));
        } finally {
            cfg.api = "";
            pl.hammershop.client.core.Accounts.clear();
            pl.hammershop.client.core.Presence.clear();
        }
        assertTrue(A != null);
    }

    @Test
    void aWorldOpenedToFriendsIsNotPlayedAlone() {
        boolean[] state = {false, false}; // singleplayer, opened to others
        var game = (pl.hammershop.client.api.Game) java.lang.reflect.Proxy.newProxyInstance(getClass().getClassLoader(), new Class<?>[] {pl.hammershop.client.api.Game.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "singleplayer" -> state[0];
                    case "sharedWorld" -> state[1];
                    default -> method.isDefault() ? java.lang.reflect.InvocationHandler.invokeDefault(proxy, method, args) : null;
                });
        assertTrue(!game.alone());
        state[0] = true;
        assertTrue(game.alone());
        state[1] = true;
        assertTrue(!game.alone());
    }

    @Test
    void everyChoiceOptionHasAText() {
        for (Module m : Modules.ALL) {
            for (var s : m.settings) {
                if (!(s instanceof pl.hammershop.client.module.Setting.Choice c)) continue;
                for (String option : c.options) assertTrue(pl.hammershop.client.core.Lang.has("option." + option), "text of option " + option + " (" + m.id + ")");
            }
        }
        for (String id : pl.hammershop.client.core.Config.HUD_STYLES) assertTrue(pl.hammershop.client.core.Lang.has("option.hud_" + id), id);
        for (String id : pl.hammershop.client.core.Config.MENU_BACKGROUNDS) assertTrue(pl.hammershop.client.core.Lang.has("option.bg_" + id), id);
        for (String id : pl.hammershop.client.core.Capes.KNOWN) assertTrue(pl.hammershop.client.core.Lang.has("cape." + id), id);
    }

    /** Raw keys such as „key.emotes” in the panel: every Hammer key needs its text in both languages, and both files the same entries. */
    @Test
    void everyKeyHasATextInBothLanguages() throws Exception {
        java.util.Map<String, java.util.Set<String>> files = new java.util.HashMap<>();
        for (String lang : new String[] {"en_us", "pl_pl"}) {
            try (var in = PreviewTest.class.getResourceAsStream("/assets/hammerclient/lang/" + lang + ".json")) {
                assertNotNull(in, lang);
                files.put(lang, com.google.gson.JsonParser.parseReader(new java.io.InputStreamReader(in, java.nio.charset.StandardCharsets.UTF_8)).getAsJsonObject().keySet());
            }
        }
        assertEquals(files.get("en_us"), files.get("pl_pl"), "en_us.json and pl_pl.json have the same entries");
        for (String lang : files.keySet()) {
            // the same name twice: the later one wins without a word, and something else loses its text
            var seen = new java.util.HashSet<String>();
            try (var in = PreviewTest.class.getResourceAsStream("/assets/hammerclient/lang/" + lang + ".json")) {
                for (var m = java.util.regex.Pattern.compile("(?m)^\\s*\"([^\"]+)\"\\s*:").matcher(new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8)); m.find(); ) assertTrue(seen.add(m.group(1)), lang + ": twice " + m.group(1));
            }
        }
        var ids = new java.util.HashSet<String>();
        for (var m : Modules.ALL) assertTrue(ids.add(m.id), "two modules with the id " + m.id);
        for (pl.hammershop.client.api.Keys k : pl.hammershop.client.api.Keys.values()) {
            assertTrue(files.get("en_us").contains("hammerclient.key." + k.id), "the panel's text of key " + k.id);
            assertTrue(files.get("en_us").contains(k.binding()), "the game's Controls text of key " + k.id);
        }
        // every emote has its name on the wheel, in both languages
        for (String id : pl.hammershop.client.core.Emotes.IDS) assertTrue(files.get("en_us").contains("hammerclient.emote." + id), "the name of emote " + id);
        for (String k : new String[] {"title", "hint", "pages", "release", "click", "stop", "locked", "more"}) assertTrue(files.get("en_us").contains("hammerclient.emotes." + k), k);
    }

    @Test
    void waypoints() throws Exception {
        var W = pl.hammershop.client.core.Waypoints.class;
        String world = platform.worldKey();
        for (var p : new java.util.ArrayList<>(pl.hammershop.client.core.Waypoints.of(world))) pl.hammershop.client.core.Waypoints.remove(world, p);
        var home = pl.hammershop.client.core.Waypoints.here(platform, "Dom", 0xFFFF9F43);
        home.x += 14;
        home.z -= 60;
        var mine = pl.hammershop.client.core.Waypoints.here(platform, "Kopalnia diamentów", 0xFF5CA8FF);
        mine.x -= 40;
        mine.z -= 90;
        mine.y = 12;
        var portal = pl.hammershop.client.core.Waypoints.here(platform, "Portal", 0xFFB18CFF);
        portal.dim = "minecraft:the_nether";
        var hidden = pl.hammershop.client.core.Waypoints.here(platform, "Farma", 0xFF5EE08D);
        hidden.visible = false;
        for (var p : java.util.List.of(home, mine, portal, hidden)) assertTrue(pl.hammershop.client.core.Waypoints.add(world, p));
        // dying leaves exactly one death point, however often it happens
        var stats = new pl.hammershop.client.core.Stats();
        for (int i = 0; i < 2; i++) {
            platform.health = 18;
            stats.tick(platform);
            platform.health = 0;
            stats.tick(platform);
            stats.tick(platform);
        }
        platform.health = 18;
        assertEquals(2, stats.deaths());
        assertEquals(1, pl.hammershop.client.core.Waypoints.of(world).stream().filter(p -> p.death).count());
        assertEquals(5, pl.hammershop.client.core.Waypoints.of(world).size());

        shot("12-waypoints", new pl.hammershop.client.screens.WaypointsScreen(), 1920, 1080, 3, true, 0, 0);
        shot("13-waypoints-480p", new pl.hammershop.client.screens.WaypointsScreen(), 854, 480, 2, true, 0, 0);
        Java2DGfx g = new Java2DGfx(1920, 1080, 3);
        fakeWorld(g);
        Hammer.renderHud(g);
        g.save(new File(out, "14-waypoints-hud.png"));

        // saved and read back
        pl.hammershop.client.core.Waypoints.save();
        assertTrue(Files.exists(platform.dir.resolve("hammerclient/waypoints.json")));
        pl.hammershop.client.core.Waypoints.load(platform.dir);
        assertEquals(5, pl.hammershop.client.core.Waypoints.of(world).size());
        assertEquals("Dom", pl.hammershop.client.core.Waypoints.of(world).get(0).name);
        assertEquals(0, Hammer.problemCount());
        assertTrue(W != null);
    }

    @Test
    void wholeHudCanBeShrunk() throws Exception {
        var cfg = Hammer.config();
        for (Module m : Modules.ALL) m.setEnabled(true);
        Java2DGfx g = new Java2DGfx(1280, 720, 3);
        fakeWorld(g);
        Hammer.renderHud(g);
        var fps = (pl.hammershop.client.module.HudModule) Modules.byId("fps");
        fps.scale.reset();
        float full = fps.scaledW();
        assertTrue(full > 10);
        cfg.setHudScale(0.6f);
        assertEquals(0.6f, cfg.hudScaleInUse(), 0.001f);
        assertEquals(full * 0.6f, fps.scaledW(), 0.01f);
        fps.scale.set(2f);
        assertEquals(full * 1.2f, fps.scaledW(), 0.01f, "a module's own size still counts");
        fps.scale.reset();
        g = new Java2DGfx(1280, 720, 3);
        fakeWorld(g);
        Hammer.renderHud(g);
        g = new Java2DGfx(1280, 720, 3);
        fakeWorld(g);
        Hammer.renderHud(g);
        g.save(new File(out, "22-hud-60-percent.png"));
        shot("23-hud-editor-60-percent", new HudEditorScreen(), 1280, 720, 3, true, 0, 0);
        // out-of-range and broken values are brought back into range
        cfg.setHudScale(9f);
        assertEquals(1.5f, cfg.hudScaleInUse(), 0.001f);
        cfg.setHudScale(0.01f);
        assertEquals(0.5f, cfg.hudScaleInUse(), 0.001f);
        cfg.hudScale = Float.NaN;
        assertEquals(1f, cfg.hudScaleInUse(), 0.001f);
        cfg.hudScale = 1f;
        g = new Java2DGfx(1280, 720, 3);
        fakeWorld(g);
        Hammer.renderHud(g);
        g.save(new File(out, "22-hud-100-percent.png"));
        for (Module m : Modules.ALL) m.data().enabled = null;
        assertEquals(0, Hammer.problemCount());
    }

    @Test
    void everyModuleHasItsOwnSize() throws Exception {
        // only two modules on the screen, so "empty space" really is empty
        for (Module m : Modules.ALL) m.setEnabled(false);
        var fps = (pl.hammershop.client.module.HudModule) Modules.byId("fps");
        var cps = (pl.hammershop.client.module.HudModule) Modules.byId("cps");
        fps.setEnabled(true);
        cps.setEnabled(true);
        fps.scale.reset();
        cps.scale.reset();
        Hammer.input().reset();
        HudEditorScreen editor = new HudEditorScreen();
        editor.state.opened = System.nanoTime() - 4_000_000_000L;
        Java2DGfx g = new Java2DGfx(1280, 720, 3);
        assertTrue(Hammer.renderScreen(editor, g, 0, 0));
        assertTrue(Hammer.renderScreen(editor, g, 0, 0));
        assertEquals(null, editor.selected());
        // a click on the FPS module selects it …
        float x = fps.left(g.width()) + 3;
        float y = fps.top(g.height()) + 3;
        Hammer.input().mouseDown(0);
        assertTrue(Hammer.renderScreen(editor, g, x, y));
        Hammer.input().mouseUp(0);
        assertTrue(Hammer.renderScreen(editor, g, x, y));
        assertEquals(fps, editor.selected());
        assertTrue(!fps.placed(), "a click only selects – the module stays in its automatic stack");
        // … and its buttons change only that module
        editor.resizeSelected(0.25f);
        assertEquals(1.25f, fps.scale.value(), 0.001f);
        assertEquals(1f, cps.scale.value(), 0.001f);
        editor.resizeSelected(-0.5f);
        assertEquals(0.75f, fps.scale.value(), 0.001f);
        editor.resizeSelected(-9f);
        assertEquals(fps.scale.min, fps.scale.value(), 0.001f, "never smaller than the limit");
        editor.resizeSelected(9f);
        assertEquals(fps.scale.max, fps.scale.value(), 0.001f, "never bigger than the limit");
        fps.scale.set(1.5f);
        // the "+" button next to the module: one press = one step
        g = new Java2DGfx(1280, 720, 3);
        fakeWorld(g);
        assertTrue(Hammer.renderScreen(editor, g, 0, 0));
        float s = pl.hammershop.client.ui.Ui.uiScale(g);
        float tbx = (fps.left(g.width()) + fps.scaledW()) / s + 8;
        float tby = Math.max(2, (fps.top(g.height()) + fps.scaledH() / 2f) / s - 11);
        float plusX = (tbx + 92 - 14) * s;
        float plusY = (tby + 11) * s;
        Hammer.input().mouseDown(0);
        assertTrue(Hammer.renderScreen(editor, g, plusX, plusY));
        Hammer.input().mouseUp(0);
        assertTrue(Hammer.renderScreen(editor, g, plusX, plusY));
        assertEquals(1.55f, fps.scale.value(), 0.001f, "the + button");
        assertEquals(fps, editor.selected(), "pressing a size button keeps the module selected");
        assertEquals(1f, cps.scale.value(), 0.001f);
        // a clean, settled frame for the picture
        for (int i = 0; i < 2; i++) {
            g = new Java2DGfx(1280, 720, 3);
            fakeWorld(g);
            assertTrue(Hammer.renderScreen(editor, g, plusX, plusY));
        }
        g.save(new File(out, "24-hud-editor-selected.png"));
        // dragging the corner handle resizes it too
        float hx = fps.left(g.width()) + fps.scaledW();
        float hy = fps.top(g.height()) + fps.scaledH();
        float before = fps.scale.value();
        Hammer.input().mouseDown(0);
        assertTrue(Hammer.renderScreen(editor, g, hx, hy));
        assertTrue(Hammer.renderScreen(editor, g, hx * 0.6f, hy * 0.6f));
        Hammer.input().mouseUp(0);
        assertTrue(Hammer.renderScreen(editor, g, hx * 0.6f, hy * 0.6f));
        assertTrue(fps.scale.value() < before - 0.2f, "dragging the handle towards the corner makes it smaller: " + fps.scale.value());
        assertEquals(1f, cps.scale.value(), 0.001f);
        // the neighbour moved down to make room, nothing overlaps
        assertTrue(cps.top(g.height()) >= fps.top(g.height()) + fps.scaledH(), "CPS sits below the resized FPS");
        // pressing and moving the mouse drags the module to a place of its own
        float dx = fps.left(g.width()) + 3;
        float dy = fps.top(g.height()) + 3;
        Hammer.input().mouseDown(0);
        assertTrue(Hammer.renderScreen(editor, g, dx, dy));
        assertTrue(Hammer.renderScreen(editor, g, dx + 120, dy + 90));
        Hammer.input().mouseUp(0);
        assertTrue(Hammer.renderScreen(editor, g, dx + 120, dy + 90));
        assertTrue(fps.placed(), "dragging places the module");
        assertTrue(fps.left(g.width()) > 100 && fps.top(g.height()) > 70, fps.left(g.width()) + ", " + fps.top(g.height()));
        fps.resetPosition();
        // a click on empty space takes the selection away
        Hammer.input().mouseDown(0);
        assertTrue(Hammer.renderScreen(editor, g, g.width() - 5, g.height() / 2f - 60));
        Hammer.input().mouseUp(0);
        assertTrue(Hammer.renderScreen(editor, g, g.width() - 5, g.height() / 2f - 60));
        assertEquals(null, editor.selected());
        fps.scale.reset();
        for (Module m : Modules.ALL) m.data().enabled = null;
        Hammer.input().reset();
        assertEquals(0, Hammer.problemCount());
    }

    @Test
    void projection() {
        // Looking south (yaw 0): +Z is ahead, east (+X) is on the left, up is up.
        float[] ahead = pl.hammershop.client.core.Waypoints.project(0, 0, 10, 0, 0, 0, 0f, 0f, 70, 1920, 1080);
        assertEquals(960f, ahead[0], 0.01f);
        assertEquals(540f, ahead[1], 0.01f);
        assertTrue(pl.hammershop.client.core.Waypoints.project(5, 0, 10, 0, 0, 0, 0f, 0f, 70, 1920, 1080)[0] < 960f, "east is left when facing south");
        assertTrue(pl.hammershop.client.core.Waypoints.project(0, 5, 10, 0, 0, 0, 0f, 0f, 70, 1920, 1080)[1] < 540f, "higher is higher on screen");
        assertTrue(pl.hammershop.client.core.Waypoints.project(0, 0, -10, 0, 0, 0, 0f, 0f, 70, 1920, 1080) == null, "behind the camera");
        // Facing west (yaw 90): -X is ahead and north (-Z) is on the right.
        float[] west = pl.hammershop.client.core.Waypoints.project(-10, 0, -3, 0, 0, 0, 90f, 0f, 70, 1920, 1080);
        assertTrue(west[0] > 960f);
        // Looking down 45°: the horizon is above the middle; a point at the top edge of a 90° view sits on that edge.
        assertTrue(pl.hammershop.client.core.Waypoints.project(0, 0, 10, 0, 0, 0, 0f, 45f, 70, 1920, 1080)[1] < 540f);
        float[] edge = pl.hammershop.client.core.Waypoints.project(0, 10, 10, 0, 0, 0, 0f, 0f, 90, 1920, 1080);
        assertEquals(0f, edge[1], 0.01f);
    }

    @Test
    void killsAreCountedOnce() {
        var stats = new pl.hammershop.client.core.Stats();
        stats.tick(platform);
        stats.attacked(2.5, 77);
        stats.tick(platform);
        assertEquals(0, stats.kills());
        assertTrue(stats.sinceHit() < 1000);
        platform.dead.add(77);
        stats.tick(platform);
        stats.tick(platform);
        assertEquals(1, stats.kills(), "the dead target counts once");
        stats.attacked(2.5, 78);
        stats.tick(platform);
        assertEquals(1, stats.kills(), "a living target is not a kill");
        platform.dead.clear();
    }

    @Test
    void benchmarkNumbers() {
        assertEquals(0, pl.hammershop.client.core.Benchmark.seconds(null));
        assertEquals(0, pl.hammershop.client.core.Benchmark.seconds("abc"));
        assertEquals(0, pl.hammershop.client.core.Benchmark.seconds("0"));
        assertEquals(5, pl.hammershop.client.core.Benchmark.seconds("1"));
        assertEquals(30, pl.hammershop.client.core.Benchmark.seconds(" 30 "));
        assertEquals(180, pl.hammershop.client.core.Benchmark.seconds("9999"));
        // 198 frames of 5 ms and 2 of 50 ms: average 1 / 5.45 ms, 1% low = the two slow frames
        float[] times = new float[200];
        java.util.Arrays.fill(times, 0.005f);
        times[10] = 0.05f;
        times[150] = 0.05f;
        double[] s = pl.hammershop.client.core.Benchmark.summary(times, 200);
        assertEquals(200 / 1.09, s[0], 0.2);
        assertEquals(20.0, s[1], 0.01);
        assertEquals(20.0, s[2], 0.01);
        assertEquals(200.0, s[3], 0.01);
        assertEquals(0.0, pl.hammershop.client.core.Benchmark.summary(times, 0)[0]);
        assertTrue(!pl.hammershop.client.core.Benchmark.running(), "no test without the launcher's switch");
    }

    @Test
    void capes() {
        var cfg = Hammer.config();
        String me = "0123456789ab4def0123456789abcdef";
        String other = "aaaaaaaaaaaa4aaaaaaaaaaaaaaaaaaa";
        String third = "bbbbbbbbbbbb4bbbbbbbbbbbbbbbbbbb";
        String offline = "cccccccccccc3ccccccccccccccccccc";
        cfg.cape = "gold";
        cfg.plusActive = false;
        assertEquals(null, Hammer.cape(me, true), "a Hammer+ cape needs Hammer+");
        cfg.cape = "ember";
        assertEquals("ember", Hammer.cape(me, true), "Żar is for everybody");
        cfg.cape = "hammer";
        assertEquals("hammer", Hammer.cape(me, true), "and so is Hammer");
        // One's own picture (Hammer+): loaded once from config/hammerclient/cape.png as textures/capes/custom.png.
        cfg.cape = "custom";
        assertEquals(null, Hammer.cape(me, true), "one's own cape needs Hammer+");
        cfg.cape = "gold";
        cfg.plusActive = true;
        assertEquals("gold", Hammer.cape(me, true));
        cfg.plusUntil = System.currentTimeMillis() / 1000 - 10;
        assertEquals(null, Hammer.cape(me, true), "Hammer+ ran out");
        cfg.plusUntil = 0;
        cfg.cape = "nope";
        assertEquals(null, Hammer.cape(me, true), "unknown cape");
        try {
            java.nio.file.Path capeFile = cfg.customCapeImage();
            java.nio.file.Files.createDirectories(capeFile.getParent());
            java.nio.file.Files.write(capeFile, new byte[] {1, 2, 3});
            platform.imageSize = new int[] {128, 64};
            cfg.cape = "custom";
            assertEquals("custom", Hammer.cape(me, true));
            assertEquals("custom", Hammer.cape(me, true));
            assertEquals(1, platform.loaded.stream().filter("capes/custom"::equals).count(), "the picture is loaded once");
            java.nio.file.Files.delete(capeFile);
        } catch (java.io.IOException e) {
            throw new java.io.UncheckedIOException(e);
        } finally {
            platform.imageSize = null;
        }
        cfg.cape = "";
        cfg.plusActive = false;

        // other players: only what the shop's server said, and only when the player allows asking
        cfg.api = "";
        assertEquals(null, Hammer.cape(other, false));
        cfg.api = "https://shop.invalid/api/launcher";
        assertEquals(null, Hammer.cape(other, false), "not known yet");
        pl.hammershop.client.core.Capes.accept(java.util.List.of(other, third), "{\"capes\":{\"" + other + "\":\"ember\",\"" + third + "\":\"<script>\"}}");
        assertEquals("ember", Hammer.cape(other, false));
        assertEquals(null, Hammer.cape(third, false), "a cape we do not ship is ignored");
        assertEquals(null, Hammer.cape(offline, false), "offline accounts are never asked about");
        cfg.otherCapes = false;
        assertEquals(null, Hammer.cape(other, false));
        cfg.otherCapes = true;
        cfg.api = "";
        org.junit.jupiter.api.Assertions.assertThrows(RuntimeException.class, () -> pl.hammershop.client.core.Capes.accept(java.util.List.of(other), "[]"));
    }

    @Test
    void cosmeticsAreBuiltFromTheirFile() throws Exception {
        // every cosmetic of the file: quads with texture coordinates inside its texture, on the head, the body or (a pet) the root
        var items = pl.hammershop.client.core.Cosmetics.items();
        assertEquals(java.util.List.of("angel", "dragon", "butterfly", "phoenix", "icewings", "batwings", "fairy", "mech", "galaxy", "dragonfly", "leafwings", "crystalwings",
                "bonewings", "pixelwings", "cloudwings", "blackwings", "demonwings", "seraphwings", "isiswings", "steamwings", "halo", "halofrost", "halofire", "halorainbow", "halovoid", "haloneon", "halonature", "halostar", "halocandy",
                "haloroyal", "halocyber", "haloheart", "halodragon", "haloclock", "halosun", "haloblackhole", "halosakura", "halopixel", "crown", "tophat", "santa", "wizard", "viking", "headphones", "catears", "devilhorns", "partyhat",
                "cap", "flowercrown", "strawhat", "astronaut", "bunnyears", "pirate", "chef", "cowboy", "beanie", "propeller", "mushroom", "knighthelm",
                "kabuto", "beret", "unicornhorn", "dinohood", "froghat", "cakehat", "antlers", "ushanka", "hardhat", "tvhead", "sombrero", "dragonskull", "ravencrown", "crystalcrown", "jester", "cyberhood", "octohat", "volcano", "pharaoh", "aviator", "wolfhood", "spartan", "ramhorns", "fox",
                "babydragon", "ghost", "bee", "minihammer", "cat", "dog", "panda", "penguin", "owl", "axolotl", "slime", "robot",
                "turtle", "bat", "bunny", "duck", "hedgehog", "parrot", "unicorn", "ufo", "snowman", "frog", "capybara", "jellyfish", "redpanda", "griffin", "golem", "octopus", "gloomling", "bluephoenix", "cerberus", "clockowl", "scarab", "astrocat", "mimic", "mushroomling",
                "hoodie", "suit", "leather", "tracksuit", "kimono", "spacesuit", "xmassweater", "tshirt", "jersey", "neonvest", "flannel", "puffer",
                "knightarmor", "samuraiarmor", "piratecoat", "varsity", "basketball", "cybersuit", "labcoat", "hawaiian", "wizardrobe", "racing", "skeletonhoodie", "candysweater", "ninjagarb", "dragonmail", "royalcoat", "streetjacket",
                "jeans", "joggers", "camo", "shorts", "suitpants", "trackpants", "rippedjeans", "spacepants", "hakama", "neonpants", "knightlegs", "samurailegs",
                "piratepants", "basketshorts", "cyberpants", "racingpants", "plaidpants", "wizardpants", "ninjapants", "dragonlegs", "streetcargo", "sneakers", "boots", "goldshoes", "neonkicks", "bunnyslippers", "wingedshoes",
                "knightboots", "samuraisandals", "pirateboots", "basketshoes", "cyberboots", "cowboyboots", "flipflops", "rocketboots", "tabi", "dragonboots", "highkicks", "rollerskates", "pawslippers", "demonhooves", "mittens", "boxinggloves", "goldbracelets", "cybergauntlets",
                "knightgauntlets", "studbands", "fingerless", "watch", "ninjabracers", "dragonclaws", "demonfists", "steamglove", "rabands", "catpaws", "stormgauntlets", "lightgauntlets", "scarf", "goldchain", "tie", "bowtie", "kerchief", "medal", "neckphones", "lei", "eyeamulet", "snake", "spikedcollar", "pharaohcollar", "wolfpelt", "pocketwatch", "monkbeads",
                "glasses", "sunglasses", "ninjamask", "bandana", "eyepatch", "cybervisor", "respirator", "monocle", "skigoggles", "glasses3d", "heartglasses", "onimask",
                "beard", "vrheadset", "kitsune", "skullmask", "ledmask", "anubis", "pixelshades", "plaguemask", "backpack", "katana", "jetpack", "backguitar", "quiver", "backshield", "turtleshell", "balloons", "skateboard", "teddy",
                "banner", "anchor", "boombox", "battleaxe", "twinblades", "soulscythe", "dragonegg", "aquarium", "stormhammer", "parasol", "steamengine", "arcade", "magiccircle", "stars", "planets", "bubble", "lanterns", "firering", "energyrings", "stormcloud",
                "heartaura", "blizzard", "butterflies", "musicaura", "spiritdragon", "swordstorm", "lotus", "hellgate", "gears", "koipond", "runestones",
                "boat_drakkar", "boat_duck", "boat_flamingo", "boat_shark", "boat_gondola", "boat_pirate", "boat_rocket", "boat_icedragon", "boat_bathtub", "boat_steamer",
                "horse_knight", "horse_dragon", "horse_pegasus", "horse_royal", "horse_neon", "horse_travel", "horse_winter", "horse_sakura", "horse_hell", "horse_steam",
                "gloves", "djdesk", "purse", "goldcup", "shades", "magichat",
                "guitar", "drumkit", "trumpet", "keytar", "micstand", "campguitar", "marshmallow", "tambourine", "discoball", "blaster", "pompoms", "glowsticks"), items.stream().filter(i -> i.season == 0).map(i -> i.id).toList());
        // … and what the seasons give, twelve things to wear a month (and the anvil of „Kucie”), under the names of their files: an id belongs to its slot
        assertEquals(java.util.List.of("wings_s1phoenix", "halo_s1embers", "hat_s1smith", "pet_s1phoenix", "shirt_s1apron", "pants_s1smith", "shoes_s1magma", "hands_s1lava", "neck_s1amulet", "face_s1ashmask", "back_s1hammer", "aura_s1forge",
                "wings_s2queen", "halo_s2icecrown", "hat_s2hood", "pet_s2wolf", "shirt_s2coat", "pants_s2frost", "shoes_s2skates", "hands_s2frost", "neck_s2locket", "face_s2mask", "back_s2shards", "aura_s2aurora",
                "wings_s3manta", "halo_s3pearls", "hat_s3poseidon", "pet_s3jelly", "shirt_s3scale", "pants_s3scale", "shoes_s3fins", "hands_s3coral", "neck_s3pearls", "face_s3diver", "back_s3shell", "aura_s3whirl",
                "prop_s1anvil"), items.stream().filter(i -> i.season > 0).map(i -> i.file).toList());
        // the props of emotes are not worn (no slot of the look takes them), so they need no name
        for (var item : items) if (!item.slot.equals("prop")) assertFalse(Hammer.t("cosmetic." + item.file).startsWith("cosmetic."), item.file + " has a name in the game");
        for (String slot : new String[] {"wings", "halo", "hat", "pet", "shirt", "pants", "shoes", "hands", "neck", "face", "back", "aura", "boat", "horse"}) assertEquals(null, pl.hammershop.client.core.Cosmetics.valid(slot, "guitar"), "a prop is no " + slot);
        for (var item : items) {
            for (int f = 0; f < item.frames; f++) assertTrue(getClass().getResource("/assets/hammerclient/" + item.texture(f)) != null, item.texture(f) + " is there");
            assertSame(item, pl.hammershop.client.core.Cosmetics.item(item.slot, item.id), item.file);
            assertTrue(item.parts.stream().mapToInt(pl.hammershop.client.core.Cosmetics.Part::vertices).sum() >= 16, item.id + " is there to be seen");
            for (var part : item.parts) {
                // (a joint that only carries other parts has no boxes of its own – and a side nothing is painted on is left out: tools/faces.py)
                assertEquals(0, part.vertices() % 4, item.id);
                for (int i = 0; i < part.quads.length; i += pl.hammershop.client.core.Cosmetics.STRIDE) {
                    float u = part.quads[i + 3];
                    float v = part.quads[i + 4];
                    assertTrue(u >= 0 && u <= 1 && v >= 0 && v <= 1, item.id + " uv " + u + "," + v);
                    float n = part.quads[i + 5] * part.quads[i + 5] + part.quads[i + 6] * part.quads[i + 6] + part.quads[i + 7] * part.quads[i + 7];
                    assertEquals(1f, n, 1e-4f, item.id + " normal");
                }
            }
        }
        // a wing starts at the back and reaches outwards, as far to the left as to the right
        for (String id : new String[] {"angel", "dragonfly", "blackwings"}) {
            float left = 0, right = 0;
            for (var piece : pl.hammershop.client.core.Cosmetics.item(id).parts) {
                assertEquals(pl.hammershop.client.core.Cosmetics.Bone.BODY, piece.bone);
                left = Math.min(left, piece.px);
                right = Math.max(right, piece.px);
            }
            assertEquals(left, -right, 0.01f, id);
        }
        // the halos: a closed ring above the head that glows – golden, frost, fire, rainbow and the dark one (with spikes)
        String[] halos = {"halo", "halofrost", "halofire", "halorainbow", "halovoid"};
        var halo = pl.hammershop.client.core.Cosmetics.item("halo");
        for (String id : halos) {
            var h = pl.hammershop.client.core.Cosmetics.item(id);
            assertEquals("halo", h.slot, id);
            assertTrue(h.glow || h.parts.stream().anyMatch(p -> p.glow), id + " glows");
            float minX = 9, maxX = -9, minZ = 9, maxZ = -9;
            for (var part : h.parts) {
                assertEquals(pl.hammershop.client.core.Cosmetics.Bone.HEAD, part.bone);
                for (int i = 0; i < part.quads.length; i += pl.hammershop.client.core.Cosmetics.STRIDE) {
                    minX = Math.min(minX, part.quads[i]);
                    maxX = Math.max(maxX, part.quads[i]);
                    minZ = Math.min(minZ, part.quads[i + 2]);
                    maxZ = Math.max(maxZ, part.quads[i + 2]);
                }
            }
            assertTrue(h.bottom < -0.5f, id + " above the head (the head's top is at -0.5): " + h.bottom);
            assertTrue(maxX - minX > 0.4f || h.parts.size() > 12, id + " goes round the head");
        }
        // hats sit on the head, outside the second skin layer (which is 0.5 pixel bigger than the head)
        for (String id : new String[] {"crown", "tophat", "santa", "wizard", "viking", "headphones", "catears", "devilhorns", "partyhat", "cap", "flowercrown"}) {
            var hat = pl.hammershop.client.core.Cosmetics.item(id);
            assertEquals("hat", hat.slot);
            float lowest = -9;
            for (var part : hat.parts) for (int i = 0; i < part.quads.length; i += pl.hammershop.client.core.Cosmetics.STRIDE) lowest = Math.max(lowest, part.py + part.quads[i + 1]);
            assertTrue(lowest <= 0.35f, id + " stays on the head (braids and cheek pieces may hang down a little): " + lowest);
            for (String hid : halos) {
                var h = pl.hammershop.client.core.Cosmetics.item(hid);
                float lift = pl.hammershop.client.core.Cosmetics.haloLift(h, hat);
                assertTrue(h.bottom + lift + 0.7f / 16 < hat.top, "the " + hid + " floats above the " + id + " (even when it bobs down)");
            }
        }
        assertEquals(0f, pl.hammershop.client.core.Cosmetics.haloLift(null), "without a hat the halo stays where it is");
        // … and one that stands behind the head like a sun never leaves it, whatever is worn (the ears of a jackal's mask)
        for (var worn : items) if (worn.slot.equals("hat") || worn.slot.equals("face")) {
            assertEquals(0f, pl.hammershop.client.core.Cosmetics.haloLift(pl.hammershop.client.core.Cosmetics.item("halosun"), worn), worn.id);
        }
        // the wheels of wings, gloves and skates turn round their own axle (they used to spin like a coin), a carp beats its tail
        float[] move = new float[pl.hammershop.client.core.Cosmetics.MOVE];
        var still = new pl.hammershop.client.core.Cosmetics.Motion();
        still.ticks = 20;
        for (String[] wheel : new String[][] {{"mech", "TURN", "5"}, {"steamwings", "TURN", "5"}, {"steamglove", "ROLL", "3"}, {"rollerskates", "ROLL", "3"}, {"koipond", "SWAY", "4"}}) {
            var item = pl.hammershop.client.core.Cosmetics.item(wheel[0]);
            var part = item.parts.stream().filter(p -> p.anim.name().equals(wheel[1])).findFirst().orElseThrow();
            pl.hammershop.client.core.Cosmetics.animate(item, part, still, move);
            for (int i = 0; i < 6; i++) assertEquals(i == Integer.parseInt(wheel[2]), move[i] != 0, wheel[0] + " " + i);
        }
        // the title over a player starts over whatever stands on their head (the owner, 29 December: it stood in a cowboy hat)
        assertEquals(0f, pl.hammershop.client.core.Cosmetics.peak(null, null));
        assertEquals(0f, pl.hammershop.client.core.Cosmetics.nameLift(0), "nothing on the head: the name stays where the game has it");
        for (String id : new String[] {"cowboy", "wizard", "s3poseidon"}) {
            var hat = pl.hammershop.client.core.Cosmetics.item(pl.hammershop.client.core.Cosmetics.HAT, id);
            assertEquals(-hat.top, pl.hammershop.client.core.Cosmetics.peak(hat, null), 1e-6f, id);
            float up = pl.hammershop.client.core.Cosmetics.nameLift(-hat.top);
            assertTrue(up >= 0 && up < 1.2f && 0.644f + up >= -hat.top * 0.9375f + 0.049f, "the name hangs over the " + id + " (+" + up + ")");
            assertTrue(-hat.top > 0.8f, id + " stands over the head");
            var ring = pl.hammershop.client.core.Cosmetics.item(pl.hammershop.client.core.Cosmetics.HALO, "halofire");
            assertTrue(pl.hammershop.client.core.Cosmetics.peak(hat, ring) > -hat.top, "and over the halo that floats above the " + id);
        }
        // the ears of a fox mask stand over the head too: the name and a halo go over them, not into them
        var ears = pl.hammershop.client.core.Cosmetics.item(pl.hammershop.client.core.Cosmetics.FACE, "kitsune");
        var plainGlasses = pl.hammershop.client.core.Cosmetics.item(pl.hammershop.client.core.Cosmetics.FACE, "glasses");
        var tall = pl.hammershop.client.core.Cosmetics.item("wizard");
        assertSame(ears, pl.hammershop.client.core.Cosmetics.higher(null, ears));
        assertSame(tall, pl.hammershop.client.core.Cosmetics.higher(tall, plainGlasses));
        assertSame(tall, pl.hammershop.client.core.Cosmetics.higher(tall, null));
        assertTrue(pl.hammershop.client.core.Cosmetics.peak(ears, null) > 0.7f);
        // the same box layout as Minecraft's: a 8×8×8 head box at texture 0,0 has its face at 8,8–16,16 (64×64)
        var quads = new java.util.ArrayList<float[]>();
        java.lang.reflect.Method box = pl.hammershop.client.core.Cosmetics.class.getDeclaredMethod("box", java.util.List.class, float[].class, float[].class, float[].class, float.class, boolean.class, float.class, float.class, float.class);
        box.setAccessible(true);
        box.invoke(null, quads, new float[] {-4, -8, -4}, new float[] {8, 8, 8}, new float[] {0, 0}, 0f, false, 1f, 64f, 64f);
        assertEquals(6, quads.size());
        float[] front = quads.get(3); // north: the face
        assertEquals(-1f, front[22]);
        java.util.Set<String> corners = new java.util.TreeSet<>();
        for (int v = 0; v < 4; v++) corners.add(front[v * 5 + 3] * 64 + "," + front[v * 5 + 4] * 64);
        assertEquals(java.util.Set.of("8.0,8.0", "16.0,8.0", "8.0,16.0", "16.0,16.0"), corners);

        // moving capes: strips of frames, known to the client and shown in turn
        for (String id : new String[] {"flame", "sparks", "waves"}) {
            var cape = pl.hammershop.client.core.Cosmetics.movingCape(id);
            assertTrue(cape != null && cape.frames() == 24 && cape.fps() == 12, id);
            assertTrue(pl.hammershop.client.core.Capes.known(id));
            var strip = javax.imageio.ImageIO.read(getClass().getResource("/assets/hammerclient/textures/capes/" + id + ".png"));
            assertEquals(strip.getWidth() / 2 * cape.frames(), strip.getHeight(), id + " is a strip of " + cape.frames() + " cape pictures");
            assertEquals(0, cape.frameAt(0));
            assertEquals(1, cape.frameAt(100)); // (12 a second)
            assertEquals(0, cape.frameAt(1000L * cape.frames() / cape.fps()), "a loop");
        }
        assertEquals(null, pl.hammershop.client.core.Cosmetics.movingCape("gold"), "a still cape");
        // the cape lists name the same moving capes
        String list = new String(getClass().getResourceAsStream("/assets/hammerclient/capes.json").readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
        for (String id : new String[] {"flame", "sparks", "waves"}) assertTrue(list.contains("\"id\": \"" + id + "\""), id);
    }

    @Test
    void emotePropsSitInTheHands() {
        // the guitar hangs in front of the body, its neck out to the left; the gloves are on the ends of both arms
        var guitar = pl.hammershop.client.core.Cosmetics.item("guitar");
        assertEquals("prop", guitar.slot);
        float far = -9;
        int worn = 0;
        for (var part : guitar.parts) {
            if (part.bone == pl.hammershop.client.core.Cosmetics.Bone.ROOT) continue; // (the amplifiers behind)
            assertEquals(pl.hammershop.client.core.Cosmetics.Bone.BODY, part.bone);
            worn++;
            float front = 9;
            float left = -9;
            for (int i = 0; i < part.quads.length; i += pl.hammershop.client.core.Cosmetics.STRIDE) {
                front = Math.min(front, part.quads[i + 2] + part.pz);
                left = Math.max(left, part.quads[i] + part.px);
            }
            far = Math.max(far, left);
            if (left > 8f / 16) assertTrue(front < -2f / 16, "in front of the body (its front is at -2 pixels)");
        }
        assertTrue(worn > 0 && far > 8f / 16, "the neck reaches out to the left");
        var gloves = pl.hammershop.client.core.Cosmetics.item("gloves");
        assertEquals("prop", gloves.slot);
        assertEquals(java.util.List.of(pl.hammershop.client.core.Cosmetics.Bone.RIGHT_ARM, pl.hammershop.client.core.Cosmetics.Bone.LEFT_ARM), gloves.parts.stream().map(p -> p.bone).toList());
        for (var part : gloves.parts) {
            float top = 9, bottom = -9, minX = 9, maxX = -9;
            for (int i = 0; i < part.quads.length; i += pl.hammershop.client.core.Cosmetics.STRIDE) {
                top = Math.min(top, part.quads[i + 1] + part.py);
                bottom = Math.max(bottom, part.quads[i + 1] + part.py);
                minX = Math.min(minX, part.quads[i] + part.px);
                maxX = Math.max(maxX, part.quads[i] + part.px);
            }
            // the arm is 12 pixels long from the shoulder: the glove covers its last 6 and a bit past the hand
            assertTrue(top > 5f / 16 && bottom > 12f / 16 && bottom < 13f / 16, part.bone + " on the hand");
            float middle = (minX + maxX) / 2 * 16;
            assertEquals(part.bone == pl.hammershop.client.core.Cosmetics.Bone.RIGHT_ARM ? -1f : 1f, middle, 0.01f, part.bone + " round the arm");
        }
        // which emote holds what, and only while the arms are there
        assertEquals("guitar", pl.hammershop.client.core.EmoteEffects.prop("guitar"));
        assertEquals("gloves", pl.hammershop.client.core.EmoteEffects.prop("boxing"));
        assertEquals(null, pl.hammershop.client.core.EmoteEffects.prop("wave"));
        assertEquals(null, pl.hammershop.client.core.EmoteEffects.prop(null));
        assertFalse(pl.hammershop.client.core.EmoteEffects.holding("guitar", 0.05f), "the arms are on their way");
        assertTrue(pl.hammershop.client.core.EmoteEffects.holding("guitar", 2f));
        assertFalse(pl.hammershop.client.core.EmoteEffects.holding("guitar", 3.95f), "put away just before the end");
        assertFalse(pl.hammershop.client.core.EmoteEffects.holding("wave", 1f));
    }

    @Test
    void emoteEffectsSpawnTheirParticles() {
        // a whole emote, tick by tick: which particles come out, and where
        record Spawned(String type, double x, double y, double z, int color, double vx) {
        }
        java.util.function.BiFunction<String, Float, java.util.List<Spawned>> run = (emote, yaw) -> {
            var out = new java.util.ArrayList<Spawned>();
            var rnd = new java.util.Random(7);
            for (int tick = 0; tick * 0.05f <= pl.hammershop.client.core.Emotes.length(emote) / 1000f; tick++) {
                pl.hammershop.client.core.EmoteEffects.tick(emote, tick * 0.05f, 100, 64, -20, yaw, rnd,
                        (type, x, y, z, color, size, vx, vy, vz) -> out.add(new Spawned(type, x, y, z, color, vx)));
            }
            return out;
        };
        var guitar = run.apply("guitar", 0f);
        var notes = guitar.stream().filter(s -> s.type.equals("note")).toList();
        assertTrue(notes.size() >= 15, "notes from the guitar: " + notes.size());
        assertTrue(guitar.stream().allMatch(s -> s.type.equals("note") || s.type.equals("dust") || s.type.equals("electric_spark")), "notes and sparkles");
        assertEquals(8, guitar.stream().filter(s -> s.type.equals("electric_spark")).count(), "one ring of sparks off the windmill");
        assertTrue(notes.stream().allMatch(s -> s.vx >= 0 && s.vx <= 1), "a note's colour is 0–1");
        assertTrue(notes.stream().map(s -> s.vx).distinct().count() > 5, "the notes change colour");
        // facing +z (yaw 0): in front is +z, the player's right is -x
        assertTrue(guitar.stream().allMatch(s -> s.z > -20 + 0.4 && Math.abs(s.x - 100) < 0.5 && s.y > 64.8), "in front of the player, from the strings");
        assertTrue(notes.stream().anyMatch(s -> s.x < 100) && notes.stream().anyMatch(s -> s.x > 100), "a little apart");
        var turned = run.apply("guitar", 90f);
        assertTrue(turned.stream().allMatch(s -> s.x < 100 - 0.4), "facing -x (yaw 90) the notes are at -x");

        var cheer = run.apply("cheer", 0f);
        assertEquals(20, cheer.stream().filter(s -> s.type.equals("firework")).count(), "a burst of sparks at the top of each of the two jumps");
        var confetti = cheer.stream().filter(s -> s.type.equals("dust")).toList();
        assertTrue(confetti.size() > 60 && confetti.stream().map(Spawned::color).distinct().count() >= 5, "colourful confetti");
        assertTrue(confetti.stream().allMatch(s -> s.y > 64 + 2.1), "over the head");
        assertTrue(confetti.stream().allMatch(s -> Math.hypot(s.x - 100, s.z + 20) > 0.4), "round the player, not in front of the face");

        var boxing = run.apply("boxing", 0f);
        assertTrue(boxing.stream().allMatch(s -> s.type.equals("crit")) && boxing.size() == 5 * 5, "a hit where each of the five punches lands: " + boxing.size());
        assertEquals(4 * 7, run.apply("clap", 0f).stream().filter(s -> s.type.equals("crit")).count(), "a flash at each of the seven claps");
        assertTrue(run.apply("cry", 0f).stream().allMatch(s -> s.type.equals("falling_water")));
        assertTrue(run.apply("robot", 0f).stream().anyMatch(s -> s.type.equals("electric_spark")) && run.apply("robot", 0f).stream().anyMatch(s -> s.type.equals("dust")));
        var think = run.apply("think", 0f);
        assertTrue(think.stream().filter(s -> s.type.equals("enchant")).count() > 10 && think.stream().anyMatch(s -> s.type.equals("firework")), "letters of thought, then the idea");
        assertEquals(10, run.apply("kick", 0f).stream().filter(s -> s.type.equals("crit")).count(), "a hit at each of the two kicks");
        assertTrue(run.apply("chicken", 0f).stream().anyMatch(s -> s.type.equals("white_ash")));
        var dance = run.apply("dance", 0f);
        assertTrue(dance.stream().anyMatch(s -> s.type.equals("note")) && dance.stream().anyMatch(s -> s.type.equals("dust")));
        // the quiet ones stay quiet, and nothing comes after the end
        for (String id : new String[] {"nod", "headshake", "shrug", "wave", "bow"}) assertTrue(run.apply(id, 0f).isEmpty(), id);
        var none = new java.util.ArrayList<String>();
        pl.hammershop.client.core.EmoteEffects.tick("guitar", 4.5f, 0, 0, 0, 0, new java.util.Random(), (type, x, y, z, color, size, vx, vy, vz) -> none.add(type));
        pl.hammershop.client.core.EmoteEffects.tick(null, 1f, 0, 0, 0, 0, new java.util.Random(), (type, x, y, z, color, size, vx, vy, vz) -> none.add(type));
        assertTrue(none.isEmpty());
    }

    @Test
    void wingsBeatFasterWhenFlying() {
        for (String id : new String[] {"angel", "dragon", "butterfly", "phoenix", "icewings"}) {
            var item = pl.hammershop.client.core.Cosmetics.item(id);
            var wing = item.parts.stream().filter(p -> p.anim == pl.hammershop.client.core.Cosmetics.Anim.FLAP_LEFT).findFirst().orElseThrow();
            var other = item.parts.stream().filter(p -> p.anim == pl.hammershop.client.core.Cosmetics.Anim.FLAP_RIGHT).findFirst().orElseThrow();
            float[] a = new float[pl.hammershop.client.core.Cosmetics.MOVE];
            float[] b = new float[pl.hammershop.client.core.Cosmetics.MOVE];
            var ground = new pl.hammershop.client.core.Cosmetics.Motion();
            var air = new pl.hammershop.client.core.Cosmetics.Motion();
            var sneaking = new pl.hammershop.client.core.Cosmetics.Motion();
            double idleMin = 9, idleMax = -9, flyMin = 9, flyMax = -9, idleSum = 0, sneakSum = 0;
            int n = 0;
            for (float t = 0; t < 480; t += 0.5f) {
                ground.advance(t, false, false, 0, 0, 64);
                air.advance(t, true, false, 0, 0, 64);
                sneaking.advance(t, false, true, 0, 0, 64);
                pl.hammershop.client.core.Cosmetics.animate(item, wing, ground, a);
                pl.hammershop.client.core.Cosmetics.animate(item, other, ground, b);
                // (wings that shiver – fire, ice – tremble each by itself: that much they may differ)
                assertEquals(a[4], -b[4], 1e-6f + 2 * (float) Math.toRadians(item.wing.shiver()), id + ": the wings move as mirror images");
                assertEquals(a[5], -b[5], 1e-6f, id);
                assertTrue(a[4] < 0, id + ": folded backwards (+z) – the left wing turns the other way round the y axis");
                idleMin = Math.min(idleMin, a[4]);
                idleMax = Math.max(idleMax, a[4]);
                if (t > 60) {
                    idleSum += a[4];
                    pl.hammershop.client.core.Cosmetics.animate(item, wing, sneaking, b);
                    sneakSum += b[4];
                    n++;
                }
                pl.hammershop.client.core.Cosmetics.animate(item, wing, air, a);
                flyMin = Math.min(flyMin, a[4]);
                flyMax = Math.max(flyMax, a[4]);
            }
            assertTrue(flyMax - flyMin > 2.5 * (idleMax - idleMin), id + ": big beats while flying, gentle ones on the ground");
            assertTrue(air.beat > 3 * ground.beat, id + ": and fast ones");
            assertTrue(sneakSum / n < idleSum / n - 0.2, id + ": folded further back while sneaking");
            // every piece of a wing hangs on the one before it, and the outer ones do move against it
            for (var p : item.parts) {
                boolean outer = p.anim == pl.hammershop.client.core.Cosmetics.Anim.FOLD_LEFT || p.anim == pl.hammershop.client.core.Cosmetics.Anim.FOLD_RIGHT;
                if (!outer) continue;
                assertTrue(p.parent >= 0 && p.parent < item.parts.indexOf(p), id + ": a wing's tip hangs on the wing");
                float lo = 9, hi = -9;
                for (float t = 0; t < 40; t += 0.5f) {
                    air.advance(480 + t, true, false, 0, 0, 64);
                    pl.hammershop.client.core.Cosmetics.animate(item, p, air, a);
                    lo = Math.min(lo, a[4]);
                    hi = Math.max(hi, a[4]);
                }
                assertTrue(hi - lo > 0.1f, id + ": the tip trails behind the beat");
            }
        }
        // the five kinds do not move alike: after the same time in the air their wings are somewhere else
        java.util.Set<Integer> seen = new java.util.HashSet<>();
        for (String id : new String[] {"angel", "dragon", "butterfly", "phoenix", "icewings"}) {
            var item = pl.hammershop.client.core.Cosmetics.item(id);
            var m = new pl.hammershop.client.core.Cosmetics.Motion();
            float[] a = new float[pl.hammershop.client.core.Cosmetics.MOVE];
            for (float t = 0; t <= 100; t += 0.5f) m.advance(t, true, false, 0, 0, 64);
            pl.hammershop.client.core.Cosmetics.animate(item, item.parts.get(0), m, a);
            seen.add(Math.round(a[4] * 1000));
        }
        assertEquals(5, seen.size(), "each kind of wings has its own beat");
        // the halo floats up and down, less than a pixel – and the ring turns slowly
        var halo = pl.hammershop.client.core.Cosmetics.item("halo");
        var ring = halo.parts.get(0);
        float[] a = new float[pl.hammershop.client.core.Cosmetics.MOVE];
        var m = new pl.hammershop.client.core.Cosmetics.Motion();
        float lo = 9, hi = -9;
        float turned = 0;
        for (float t = 0; t < 64; t++) {
            m.advance(t, false, false, 0, 0, 64);
            pl.hammershop.client.core.Cosmetics.animate(halo, ring, m, a);
            lo = Math.min(lo, a[1]);
            hi = Math.max(hi, a[1]);
            turned = a[4];
            assertEquals(1f, a[7], "the ring is solid");
        }
        assertTrue(hi - lo > 0.05f && hi - lo < 0.1f);
        assertTrue(Math.abs(turned) > 0.5f, "the ring turns");
        // what hangs on a hat swings when the head turns quickly, and comes to rest again
        var swing = new pl.hammershop.client.core.Cosmetics.Motion();
        for (float t = 0; t < 20; t += 0.5f) swing.advance(t, false, false, 0, 0, 64);
        assertEquals(0f, swing.swingZ, 1e-4f);
        for (float t = 20; t < 24; t += 0.5f) swing.advance(t, false, false, 0, (t - 20) * 30, 64);
        float thrown = Math.abs(swing.swingZ);
        assertTrue(thrown > 0.08f, "thrown to the side: " + thrown);
        for (float t = 24; t < 200; t += 0.5f) swing.advance(t, false, false, 0, 120, 64);
        assertTrue(Math.abs(swing.swingZ) < 0.02f && Math.abs(swing.swingX) < 0.02f, "at rest again");
    }

    @Test
    void cosmeticsNeedHammerPlusAndComeFromTheShop() throws Exception {
        var cfg = Hammer.config();
        String me = "0123456789ab4def0123456789abcdef";
        String other = "abababababab4abababababababababa";
        String old = "acacacacacac4acacacacacacacacaca";
        // your own: from the launcher's file, only with Hammer+
        Files.writeString(platform.dir.resolve("hammerclient-launcher.json"), "{\"plus\":{\"active\":true,\"until\":0},\"cape\":\"flame\",\"cosmetics\":{\"wings\":\"angel\",\"halo\":true,\"hat\":\"<b>\",\"pet\":\"fox\"}}");
        var fresh = pl.hammershop.client.core.Config.load(platform.dir);
        assertEquals("angel", fresh.wings);
        assertEquals("halo", fresh.halo, "a launcher before 1.0.3 says only \"halo\": true – the golden one");
        assertEquals("", fresh.hat, "not an id");
        assertEquals("fox", fresh.pet);
        Files.writeString(platform.dir.resolve("hammerclient-launcher.json"), "{\"discordUrl\":\"https://discord.gg/gRqFb6MmWX\",\"shopUrl\":\"https://hammershop.pl\",\"brand\":\"HammerShop\"}");
        // the launcher 1.0.3 says which halo; a style this client does not know is the golden one
        Files.writeString(platform.dir.resolve("hammerclient-launcher.json"), "{\"cosmetics\":{\"halo\":true,\"haloStyle\":\"halofire\"}}");
        assertEquals("halofire", pl.hammershop.client.core.Config.load(platform.dir).halo);
        Files.writeString(platform.dir.resolve("hammerclient-launcher.json"), "{\"cosmetics\":{\"halo\":true,\"haloStyle\":\"crown\"}}");
        assertEquals("halo", pl.hammershop.client.core.Config.load(platform.dir).halo, "a hat is no halo");
        Files.writeString(platform.dir.resolve("hammerclient-launcher.json"), "{\"cosmetics\":{\"halo\":false,\"haloStyle\":\"halofire\"}}");
        assertEquals("", pl.hammershop.client.core.Config.load(platform.dir).halo, "halo off");
        Files.writeString(platform.dir.resolve("hammerclient-launcher.json"), "{\"discordUrl\":\"https://discord.gg/gRqFb6MmWX\",\"shopUrl\":\"https://hammershop.pl\",\"brand\":\"HammerShop\"}");
        cfg.wings = "dragon";
        cfg.halo = "halorainbow";
        cfg.hat = "crown";
        cfg.pet = "babydragon";
        cfg.cape = "flame";
        cfg.plusActive = false;
        assertEquals(null, Hammer.look(me, true), "cosmetics are Hammer+");
        assertEquals(null, Hammer.cape(me, true), "and so are moving capes");
        cfg.plusActive = true;
        cfg.plusUntil = 0;
        assertEquals(new pl.hammershop.client.core.Cosmetics.Look(null, "dragon", "halorainbow", "crown", "babydragon", null), Hammer.look(me, true));
        assertEquals("flame", Hammer.cape(me, true));
        cfg.hat = "angel";
        assertEquals(null, Hammer.look(me, true).hat(), "wings are not a hat");
        cfg.pet = "crown";
        assertEquals(null, Hammer.look(me, true).pet(), "a hat is not a pet");
        cfg.pet = "babydragon";
        // every pet is in the catalogue, in its own frame: the fox walks (its legs hang on its body), the rest fly
        for (String pet : new String[] {"fox", "babydragon", "ghost", "bee", "minihammer"}) {
            var item = pl.hammershop.client.core.Cosmetics.item(pet);
            assertNotNull(item, pet);
            assertEquals(pl.hammershop.client.core.Cosmetics.PET, item.slot);
            assertEquals(pet.equals("fox"), item.walks, pet);
            for (int i = 0; i < item.parts.size(); i++) {
                var part = item.parts.get(i);
                assertEquals(pl.hammershop.client.core.Cosmetics.Bone.PET, part.bone, pet);
                assertTrue(part.parent < i, pet + ": a parent comes first");
            }
            var still = new pl.hammershop.client.core.Pets.View();
            var later = new pl.hammershop.client.core.Pets.View();
            later.ticks = 13.7f;
            later.phase = 1.3f;
            later.amount = 1;
            float[] a = new float[pl.hammershop.client.core.Cosmetics.MOVE];
            float[] b = new float[pl.hammershop.client.core.Cosmetics.MOVE];
            pl.hammershop.client.core.Cosmetics.animatePet(item, item.parts.get(item.parts.size() - 1), still, a);
            pl.hammershop.client.core.Cosmetics.animatePet(item, item.parts.get(item.parts.size() - 1), later, b);
            assertFalse(java.util.Arrays.equals(a, b), pet + " moves");
        }
        ModMenuScreen scrolled = settingsTab();
        for (String field : new String[] {"scroll", "scrollTarget"}) {
            java.lang.reflect.Field f = pl.hammershop.client.ui.UiState.class.getDeclaredField(field);
            f.setAccessible(true);
            @SuppressWarnings("unchecked")
            java.util.Map<String, Float> m = (java.util.Map<String, Float>) f.get(scrolled.state);
            m.put("client", 520f);
        }
        shot("06b-client-settings-cosmetics", scrolled, 1920, 1080, 3, true, 0, 0);

        // Przedmioty na kod: without Hammer+ only what the launcher says is owned through a code is worn – an item cape
        // ("item/<key>", its picture from the shop) and the wings here; the hat, halo and pet stay off
        cfg.plusActive = false;
        cfg.cape = "item/abc123def456";
        java.lang.reflect.Field unlocked = pl.hammershop.client.core.Config.class.getDeclaredField("unlocked");
        unlocked.setAccessible(true);
        unlocked.set(cfg, java.util.Map.of("capes", java.util.Set.of("item/abc123def456"), "wings", java.util.Set.of(cfg.wings)));
        try {
            assertEquals("item/abc123def456", Hammer.cape(me, true));
            assertEquals(new pl.hammershop.client.core.Cosmetics.Look(null, cfg.wings, null, null, null, null), Hammer.look(me, true));
            assertNotEquals("cape.item", Hammer.t("cape.item"), "named in the panel");
            shot("06c-client-settings-code-items", scrolled, 1920, 1080, 3, true, 0, 0);
        } finally {
            unlocked.set(cfg, java.util.Map.of());
        }
        assertNull(Hammer.cape(me, true), "not owned any more: no cape without Hammer+");
        cfg.wings = "";
        cfg.halo = "";
        cfg.hat = "";
        cfg.pet = "";
        cfg.cape = "";
        cfg.plusActive = false;

        // other players: the server's "looks" (newer servers) say everything, "capes" alone is what older ones send
        cfg.api = "https://shop.invalid/api/launcher";
        cfg.otherCapes = true;
        cfg.otherCosmetics = true;
        pl.hammershop.client.core.Capes.accept(java.util.List.of(other, old), "{\"capes\":{\"" + other + "\":\"ember\",\"" + old + "\":\"gold\"},\"looks\":{\"" + other
                + "\":{\"cape\":\"flame\",\"wings\":\"angel\",\"halo\":true,\"hat\":\"tophat\",\"pet\":\"ghost\"}}}");
        assertEquals("flame", Hammer.cape(other, false), "the moving cape, not the still one older clients get");
        assertEquals(new pl.hammershop.client.core.Cosmetics.Look("flame", "angel", "halo", "tophat", "ghost", null), Hammer.look(other, false));
        assertEquals("gold", Hammer.cape(old, false), "not in looks: the cape list counts");
        assertEquals(null, Hammer.look(old, false));
        pl.hammershop.client.core.Capes.accept(java.util.List.of(other), "{\"capes\":{},\"looks\":{\"" + other + "\":{\"cape\":\"<x>\",\"wings\":\"tophat\",\"halo\":\"yes\",\"hat\":\"santa\",\"pet\":\"angel\"}}}");
        assertEquals(null, Hammer.cape(other, false), "unknown ids are dropped");
        assertEquals(new pl.hammershop.client.core.Cosmetics.Look(null, null, null, "santa", null, null), Hammer.look(other, false));
        pl.hammershop.client.core.Capes.accept(java.util.List.of(other), "{\"capes\":{},\"looks\":{\"" + other + "\":{\"halo\":true,\"haloStyle\":\"halovoid\",\"hat\":\"wizard\"}}}");
        assertEquals(new pl.hammershop.client.core.Cosmetics.Look(null, null, "halovoid", "wizard", null, null), Hammer.look(other, false), "the halo's style");
        // an item cape (Przedmioty na kod) comes in "looks"; "capes" carries a still one for older clients
        pl.hammershop.client.core.Capes.accept(java.util.List.of(other), "{\"capes\":{\"" + other + "\":\"gold\"},\"looks\":{\"" + other + "\":{\"cape\":\"item/abc123def456\"}}}");
        assertEquals("item/abc123def456", Hammer.cape(other, false));
        pl.hammershop.client.core.Capes.accept(java.util.List.of(other), "{\"capes\":{\"" + other + "\":\"gold\"},\"looks\":{\"" + other + "\":{\"cape\":\"item/no\"}}}");
        assertEquals("gold", Hammer.cape(other, false), "a key that is not one: the still cape");
        pl.hammershop.client.core.Capes.accept(java.util.List.of(other), "{\"capes\":{},\"looks\":{\"" + other + "\":{\"pet\":\"bee\"}}}");
        assertEquals(new pl.hammershop.client.core.Cosmetics.Look(null, null, null, null, "bee", null), Hammer.look(other, false), "a pet alone is worn too");
        cfg.otherCosmetics = false;
        assertEquals(null, Hammer.look(other, false), "the player turned them off");
        cfg.otherCosmetics = true;
        cfg.api = "";
    }

    /** A tap on the key leaves a wheel open even when the computer needed long for its first frame; a hold closes it. */
    @Test
    void aTapLeavesTheWheelOpenOnASlowComputer() throws Exception {
        boolean wasInWorld = platform.inWorld;
        platform.inWorld = true;
        try {
            for (String key : new String[] {"emotes", "reactions"}) {
                java.util.function.Supplier<UiScreen> wheel = () -> key.equals("emotes") ? new pl.hammershop.client.screens.EmotesScreen(0) : new pl.hammershop.client.screens.ReactionsScreen();
                // tapped: the key is up again long before the first frame
                UiScreen tapped = wheel.get();
                platform.show(tapped);
                Thread.sleep(260);
                frame(tapped, 320, 180);
                Thread.sleep(260);
                frame(tapped, 320, 180);
                assertSame(tapped, platform.shown(), key + ": waits for a click");
                // held and let go in the middle: nothing picked, the wheel closes
                UiScreen held = wheel.get();
                platform.show(held);
                platform.heldKeys.add(key);
                frame(held, 320, 180);
                Thread.sleep(260);
                frame(held, 320, 180);
                assertSame(held, platform.shown(), key + ": open while held");
                platform.heldKeys.clear();
                frame(held, 320, 180);
                assertNotSame(held, platform.shown(), key + ": closed after the hold");
            }
        } finally {
            platform.heldKeys.clear();
            platform.show(null);
            platform.inWorld = wasInWorld;
        }
    }

    /**
     * Emotki w duecie and Reakcje: the wheel's page „W duecie” (with Hammer+, without it, alone in a world), the invite
     * waiting on the screen with its key and bar, the own one waiting for an answer, and the reactions' quick wheel.
     */
    @Test
    void duoEmotesAndReactions() throws Exception {
        var cfg = Hammer.config();
        boolean plus = cfg.plusActive;
        boolean wasInWorld = platform.inWorld;
        platform.inWorld = true;
        pl.hammershop.client.core.Emotes.clear();
        int duo = pl.hammershop.client.core.Emotes.duoPage();
        try {
            cfg.plusActive = true;
            cfg.plusUntil = 0;
            shot("62e-emotes-duo-page", new pl.hammershop.client.screens.EmotesScreen(duo), 1920, 1080, 3, true, 320, 148);
            shot("62f-emotes-duo-highfive", new pl.hammershop.client.screens.EmotesScreen(duo), 1920, 1080, 3, true, 320, 61);
            shot("62f2-emotes-duo-480p", new pl.hammershop.client.screens.EmotesScreen(duo), 854, 480, 2, true, 213, 60);
            cfg.plusActive = false;
            shot("62g-emotes-duo-locked", new pl.hammershop.client.screens.EmotesScreen(duo), 1920, 1080, 3, true, 381, 209);
            platform.solo = true;
            shot("62g2-emotes-duo-alone", new pl.hammershop.client.screens.EmotesScreen(duo), 1920, 1080, 3, true, 320, 148);
            platform.solo = false;
            // nobody around: picking the high five says what to do, nothing is sent
            var wheel = new pl.hammershop.client.screens.EmotesScreen(duo);
            Hammer.input().key(pl.hammershop.client.ui.Input.KEY_1, 0);
            frame(wheel, 320, 148);
            assertEquals(Hammer.t("duo.no_target"), pl.hammershop.client.core.Duo.note(System.currentTimeMillis()));
            assertNull(pl.hammershop.client.core.Emotes.own(), "a duo never starts alone");

            // an invite from the player next to us: the card with the key and the bar running out
            String from = "fedcba9876543210fedcba9876543210";
            platform.around = java.util.List.of(new pl.hammershop.client.api.Game.Nearby(from, "Kowal_77", 1, 64, 2));
            com.google.gson.JsonObject o = new com.google.gson.JsonObject();
            o.addProperty("from", from);
            o.addProperty("emote", "hug");
            o.addProperty("ago", 4000);
            o.addProperty("left", 11000);
            pl.hammershop.client.core.Duo.clear();
            pl.hammershop.client.core.Duo.offered(o, System.currentTimeMillis());
            assertEquals("Kowal_77", pl.hammershop.client.core.Duo.offer().name());
            Java2DGfx g = new Java2DGfx(1920, 1080, 3);
            fakeWorld(g);
            Hammer.renderHud(g);
            g.save(new File(out, "62h-duo-invite.png"));
            pl.hammershop.client.core.Duo.clear();

            // the reactions' quick wheel, the heart pointed at (up and right of the middle)
            shot("62i-reactions", new pl.hammershop.client.screens.ReactionsScreen(), 1920, 1080, 3, true, 320, 180);
            shot("62j-reactions-heart", new pl.hammershop.client.screens.ReactionsScreen(), 1920, 1080, 3, true, 360, 140);
            shot("62k-reactions-480p", new pl.hammershop.client.screens.ReactionsScreen(), 854, 480, 2, true, 213, 120);
        } finally {
            cfg.plusActive = plus;
            platform.inWorld = wasInWorld;
            platform.around = java.util.List.of();
            platform.solo = false;
            pl.hammershop.client.core.Emotes.clear();
        }
        assertEquals(0, Hammer.problemCount(), "the duo / reactions screens failed while drawing (see the log)");
    }

    /** The graffiti picker (with and without Hammer+, a locked one pointed at) and the wall of entrances in the module panel. */
    @Test
    void graffitiAndEntrances() throws Exception {
        var cfg = Hammer.config();
        boolean wasInWorld = platform.inWorld, plus = cfg.plusActive;
        var styles = cfg.styles;
        platform.inWorld = true;
        try {
            cfg.plusActive = false;
            shot("63-graffiti-free", new pl.hammershop.client.screens.SpraysScreen(), 1920, 1080, 3, true, 250, 100);
            shot("63b-graffiti-locked", new pl.hammershop.client.screens.SpraysScreen(), 1920, 1080, 3, true, 250, 230);
            cfg.plusActive = true;
            cfg.plusUntil = 0;
            Modules.graffiti.pick("spray_dragon");
            shot("63c-graffiti-plus", new pl.hammershop.client.screens.SpraysScreen(), 1920, 1080, 3, true, 0, 0);
            shot("63d-graffiti-480p", new pl.hammershop.client.screens.SpraysScreen(), 854, 480, 2, true, 0, 0);
            cfg.styles = java.util.Map.of("entrance", "entrance_portal");
            shot("64-entrances", new ModMenuScreen(Modules.entrance), 1920, 1080, 3, true, 330, 150);
            cfg.styles = java.util.Map.of("walk", "walk_ninja", "pose", "pose_crossed");
            shot("64g-moves", new ModMenuScreen(Modules.moves), 1920, 1080, 3, true, 0, 0);
            cfg.styles = java.util.Map.of();
            shot("64h-moves-none", new ModMenuScreen(Modules.moves), 854, 480, 2, true, 0, 0);
            cfg.plusActive = false;
            shot("64b-entrances-none", new ModMenuScreen(Modules.entrance), 1280, 720, 2, true, 0, 0);
            shot("64c-graffiti-module", new ModMenuScreen(Modules.graffiti), 1920, 1080, 3, true, 0, 0);
            // the emote wheel's page „Graffiti”: a free one pointed at, a locked one, all of them, with Hammer+
            int page = pl.hammershop.client.core.Emotes.sprayPage();
            Modules.graffiti.pick("spray_gg");
            shot("64d-graffiti-wheel", new pl.hammershop.client.screens.EmotesScreen(page), 1920, 1080, 3, true, 320, 70);
            var wheel = new pl.hammershop.client.screens.EmotesScreen(page);
            Hammer.input().key(pl.hammershop.client.ui.Input.KEY_1 + 4, 0);
            shot("64e-graffiti-wheel-locked", wheel, 1920, 1080, 3, true, 320, 139);
            assertEquals("spray_crown", wheel.note());
            cfg.plusActive = true;
            Modules.graffiti.pick("spray_boom");
            shot("64f-graffiti-wheel-plus", new pl.hammershop.client.screens.EmotesScreen(page), 854, 480, 2, true, 160, 60);
            Hammer.input().key(pl.hammershop.client.ui.Input.KEY_1 + 7, 0);
            frame(new pl.hammershop.client.screens.EmotesScreen(page), 320, 139);
            assertTrue(platform.shown instanceof pl.hammershop.client.screens.SpraysScreen, "the last slice opens the wall");
            platform.shown = null;
        } finally {
            platform.inWorld = wasInWorld;
            cfg.plusActive = plus;
            cfg.styles = styles;
        }
        assertEquals(0, Hammer.problemCount(), "the graffiti / entrance screens failed while drawing (see the log)");
    }

    /** The wheel's page „Zwierzak”: the player's own pet on the five slices; without one, where to get it. */
    @Test
    void petsPageOfTheWheel() throws Exception {
        var cfg = Hammer.config();
        boolean plus = cfg.plusActive;
        String pet = cfg.pet;
        boolean wasInWorld = platform.inWorld;
        platform.inWorld = true;
        platform.solo = true;
        pl.hammershop.client.core.Emotes.clear();
        pl.hammershop.client.core.PetTricks.clear();
        int page = pl.hammershop.client.core.Emotes.petPage();
        try {
            cfg.plusActive = true;
            cfg.plusUntil = 0;
            cfg.pet = "fox";
            assertEquals("fox", pl.hammershop.client.core.PetTricks.pet());
            shot("62l-pet-page", new pl.hammershop.client.screens.EmotesScreen(page), 1920, 1080, 3, true, 320, 148);
            shot("62m-pet-page-spin", new pl.hammershop.client.screens.EmotesScreen(page), 1920, 1080, 3, true, 381, 90);
            cfg.pet = "panda";
            shot("62n-pet-page-sit-480p", new pl.hammershop.client.screens.EmotesScreen(page), 854, 480, 2, true, 213, 60);
            cfg.pet = "babydragon";
            shot("62o-pet-page-love", new pl.hammershop.client.screens.EmotesScreen(page), 1920, 1080, 3, true, 258, 90);
            // key 1 gives the word and closes the wheel; the pet sits, the slice now says „Wstań”, the same key calls it off
            cfg.pet = "minihammer";
            var wheel = new pl.hammershop.client.screens.EmotesScreen(page);
            Hammer.input().key(pl.hammershop.client.ui.Input.KEY_1, 0);
            frame(wheel, 320, 148);
            assertTrue(pl.hammershop.client.core.PetTricks.sitting());
            assertNull(pl.hammershop.client.core.Emotes.own(), "a trick is no emote");
            shot("62p-pet-page-get-up", new pl.hammershop.client.screens.EmotesScreen(page), 1920, 1080, 3, true, 320, 61);
            Hammer.input().key(pl.hammershop.client.ui.Input.KEY_1, 0);
            frame(new pl.hammershop.client.screens.EmotesScreen(page), 320, 148);
            assertFalse(pl.hammershop.client.core.PetTricks.sitting());
            // no pet: nobody to give the word to, and the page says where one comes from
            pl.hammershop.client.core.PetTricks.clear();
            cfg.pet = "";
            assertNull(pl.hammershop.client.core.PetTricks.pet());
            shot("62q-pet-page-none", new pl.hammershop.client.screens.EmotesScreen(page), 1920, 1080, 3, true, 320, 61);
            Hammer.input().key(pl.hammershop.client.ui.Input.KEY_1 + 1, 0);
            frame(new pl.hammershop.client.screens.EmotesScreen(page), 320, 148);
            assertNull(pl.hammershop.client.core.PetTricks.of(null, true));
        } finally {
            cfg.plusActive = plus;
            cfg.pet = pet;
            platform.inWorld = wasInWorld;
            platform.solo = false;
            pl.hammershop.client.core.PetTricks.clear();
        }
        assertEquals(0, Hammer.problemCount(), "the pet's page failed while drawing (see the log)");
    }

    @Test
    void emotesWheelAndPoses() throws Exception {
        var cfg = Hammer.config();
        boolean wasInWorld = platform.inWorld;
        platform.inWorld = true;
        pl.hammershop.client.core.Emotes.clear();
        try {
            // every emote eases in from the game's pose, plays and eases out; the wheel's figures use the same poses
            float[] pose = new float[pl.hammershop.client.core.Emotes.SIZE];
            int weight = pl.hammershop.client.core.Emotes.WEIGHT;
            for (String id : pl.hammershop.client.core.Emotes.IDS) {
                float len = pl.hammershop.client.core.Emotes.length(id) / 1000f;
                pl.hammershop.client.core.Emotes.pose(id, 0, pose);
                assertEquals(0f, pose[weight], 1e-4f, id + " starts from the game's pose");
                pl.hammershop.client.core.Emotes.pose(id, len / 2, pose);
                assertEquals(1f, pose[weight], 1e-3f, id);
                boolean moves = pose[pl.hammershop.client.core.Emotes.BEND] != 0;
                for (int i = 0; i < pl.hammershop.client.core.Emotes.BEND; i++) if (!Float.isNaN(pose[i])) moves = true;
                assertTrue(moves, id + " moves something");
                pl.hammershop.client.core.Emotes.pose(id, len + 0.1f, pose);
                assertEquals(0f, pose[weight], id + " is over");
                assertNotEquals("emote." + id, Hammer.t("emote." + id), id + " has a name");
            }

            // without Hammer+: the free emotes play, the Hammer+ ones are darker, locked, marked „Hammer+”; the way to it below
            // (1920×1080 at GUI scale 3: the middle of the wheel is about (320, 139), the slice at the bottom about (320, 221))
            cfg.plusActive = false;
            shot("60-emotes-locked", new pl.hammershop.client.screens.EmotesScreen(0), 1920, 1080, 3, true, 320, 139);
            shot("60b-emotes-locked-hover", new pl.hammershop.client.screens.EmotesScreen(0), 1920, 1080, 3, true, 320, 221);
            shot("60c-emotes-locked-page2", new pl.hammershop.client.screens.EmotesScreen(1), 1920, 1080, 3, true, 320, 139);
            shot("60d-emotes-locked-free-hover", new pl.hammershop.client.screens.EmotesScreen(0), 1920, 1080, 3, true, 320, 57);
            pl.hammershop.client.core.Emotes.play("wave");
            assertNull(pl.hammershop.client.core.Emotes.own(), "a Hammer+ emote needs Hammer+");
            for (String id : pl.hammershop.client.core.Emotes.FREE) {
                pl.hammershop.client.core.Emotes.play(id);
                assertEquals(id, pl.hammershop.client.core.Emotes.own().id(), "a free emote plays without Hammer+");
                pl.hammershop.client.core.Emotes.stop();
            }
            platform.camera = 0;
            // picking a Hammer+ one on the wheel (key 4: "wave" on the first page) only shows a note – the wheel stays open
            var wheel = new pl.hammershop.client.screens.EmotesScreen(0);
            Hammer.input().key(pl.hammershop.client.ui.Input.KEY_1 + 3, 0);
            shot("60e-emotes-locked-note", wheel, 1920, 1080, 3, true, 320, 139);
            assertEquals("wave", wheel.note());
            assertNull(pl.hammershop.client.core.Emotes.own(), "nothing plays");
            // key 1 plays the first free one ("nod") at once
            Hammer.input().key(pl.hammershop.client.ui.Input.KEY_1, 0);
            frame(wheel, 320, 139);
            assertEquals("nod", pl.hammershop.client.core.Emotes.own().id());
            pl.hammershop.client.core.Emotes.stop();
            platform.camera = 0;

            // the pages: Q / E, the arrow keys and the mouse wheel (a whole notch – a touchpad's bits add up), going round
            int pages = pl.hammershop.client.core.Emotes.pages();
            var turning = new pl.hammershop.client.screens.EmotesScreen(0);
            Hammer.input().key(pl.hammershop.client.ui.Input.KEY_E, 0);
            frame(turning, 320, 139);
            assertEquals(1, turning.page());
            Hammer.input().key(pl.hammershop.client.ui.Input.KEY_LEFT, 0);
            frame(turning, 320, 139);
            assertEquals(0, turning.page());
            Hammer.input().key(pl.hammershop.client.ui.Input.KEY_Q, 0);
            frame(turning, 320, 139);
            assertEquals(pages - 1, turning.page(), "back from the first page: the last one");
            Hammer.input().key(pl.hammershop.client.ui.Input.KEY_RIGHT, 0);
            frame(turning, 320, 139);
            assertEquals(0, turning.page(), "on from the last page: the first one");
            Hammer.input().scroll(-0.5);
            frame(turning, 320, 139);
            assertEquals(0, turning.page(), "half a notch does nothing yet");
            Hammer.input().scroll(-0.5);
            frame(turning, 320, 139);
            assertEquals(1, turning.page(), "wheel down: the next page");
            Hammer.input().scroll(1);
            frame(turning, 320, 139);
            assertEquals(0, turning.page(), "wheel up: the page before");
            Hammer.input().scroll(-1);
            frame(turning, 320, 139);
            assertEquals(1, new pl.hammershop.client.screens.EmotesScreen().page(), "the wheel opens on the page shown last");
            // keys 1–8 pick on the page shown: key 1 on the second page is its first emote (a Hammer+ one: the note)
            Hammer.input().key(pl.hammershop.client.ui.Input.KEY_1, 0);
            frame(turning, 320, 139);
            assertEquals(pl.hammershop.client.core.Emotes.at(1, 0), turning.note());
            assertNull(pl.hammershop.client.core.Emotes.own());

            // Przedmioty na kod: an emote unlocked with a code in the launcher plays without Hammer+ – its slice is not
            // locked, key 4 plays it at once (the slice of "wave", down and right, is about (378, 197) here)
            java.lang.reflect.Field owned = pl.hammershop.client.core.Config.class.getDeclaredField("unlocked");
            owned.setAccessible(true);
            owned.set(cfg, java.util.Map.of("emotes", java.util.Set.of("wave")));
            try {
                shot("60f-emotes-owned-hover", new pl.hammershop.client.screens.EmotesScreen(0), 1920, 1080, 3, true, 378, 197);
                var ownedWheel = new pl.hammershop.client.screens.EmotesScreen(0);
                Hammer.input().key(pl.hammershop.client.ui.Input.KEY_1 + 3, 0);
                frame(ownedWheel, 320, 139);
                assertNull(ownedWheel.note(), "no Hammer+ note");
                assertEquals("wave", pl.hammershop.client.core.Emotes.own().id(), "an emote owned through a code plays without Hammer+");
                pl.hammershop.client.core.Emotes.stop();
                platform.camera = 0;
                pl.hammershop.client.core.Emotes.play("dance");
                assertNull(pl.hammershop.client.core.Emotes.own(), "only the one that is owned");
            } finally {
                owned.set(cfg, java.util.Map.of());
            }

            // with Hammer+: every emote plays; pointing at one lights its slice and its figure dances (the middle of the wheel
            // is about (320, 148) here, the bottom slice about (320, 235), the one down and right about (381, 209))
            cfg.plusActive = true;
            cfg.plusUntil = 0;
            shot("61-emotes", new pl.hammershop.client.screens.EmotesScreen(0), 1920, 1080, 3, true, 320, 148);
            shot("62-emotes-dance", new pl.hammershop.client.screens.EmotesScreen(0), 1920, 1080, 3, true, 320, 235);
            shot("62a-emotes-page2-floss", new pl.hammershop.client.screens.EmotesScreen(1), 1920, 1080, 3, true, 381, 209);
            shot("62c-emotes-page3", new pl.hammershop.client.screens.EmotesScreen(2), 1920, 1080, 3, true, 381, 209);
            shot("62b-emotes-720p", new pl.hammershop.client.screens.EmotesScreen(0), 1280, 720, 2, true, 320, 90);
            shot("62d-emotes-480p", new pl.hammershop.client.screens.EmotesScreen(1), 854, 480, 2, true, 213, 60);
            for (String id : pl.hammershop.client.core.Emotes.IDS) {
                pl.hammershop.client.core.Emotes.play(id);
                assertEquals(id, pl.hammershop.client.core.Emotes.own().id(), id + " plays with Hammer+");
            }
            pl.hammershop.client.core.Emotes.stop();
            platform.camera = 0;

            // picking one plays it and turns the camera to the front – and back when it stops
            platform.camera = 0;
            pl.hammershop.client.core.Emotes.play("dance");
            assertEquals("dance", pl.hammershop.client.core.Emotes.own().id());
            assertEquals(2, platform.camera, "the camera looks at you");
            assertTrue(pl.hammershop.client.core.Emotes.poseOf(null, true, pose) || pose[weight] == 0);
            shot("63-emotes-playing", new pl.hammershop.client.screens.EmotesScreen(0), 1920, 1080, 3, true, 320, 148);
            pl.hammershop.client.core.Emotes.stop();
            assertNull(pl.hammershop.client.core.Emotes.own());
            assertEquals(0, platform.camera, "and back to first person");

            // other players' emotes come from the website: an unknown id or one that is over plays nothing
            String other = "abababababab4abababababababababa";
            String quiet = "cdcdcdcdcdcd4cdcdcdcdcdcdcdcdcdc";
            long now = System.currentTimeMillis();
            pl.hammershop.client.core.Emotes.accept(java.util.List.of(other, quiet), "{\"emotes\":{\"" + other + "\":{\"emote\":\"clap\",\"ago\":500}}}", now);
            assertEquals("clap", pl.hammershop.client.core.Emotes.of(other, false).id());
            assertNull(pl.hammershop.client.core.Emotes.of(quiet, false));
            assertTrue(pl.hammershop.client.core.Emotes.poseOf(other, false, pose));
            pl.hammershop.client.core.Emotes.accept(java.util.List.of(other), "{\"emotes\":{\"" + other + "\":{\"emote\":\"<x>\"}}}", now);
            assertNull(pl.hammershop.client.core.Emotes.of(other, false), "unknown emote");
            pl.hammershop.client.core.Emotes.accept(java.util.List.of(other), "{\"emotes\":{\"" + other + "\":{\"emote\":\"bow\",\"ago\":9000}}}", now);
            assertNull(pl.hammershop.client.core.Emotes.of(other, false), "already over");
            pl.hammershop.client.core.Emotes.accept(java.util.List.of(other), "{\"emotes\":{\"" + other + "\":{\"emote\":\"dab\",\"ago\":100}}}", now);
            Modules.emotes.setEnabled(false);
            assertNull(pl.hammershop.client.core.Emotes.of(other, false), "the player turned the emotes off");
            Modules.emotes.setEnabled(true);
            // the newer emotes (free and Hammer+) come through too
            pl.hammershop.client.core.Emotes.accept(java.util.List.of(other, quiet), "{\"emotes\":{\"" + other + "\":{\"emote\":\"shrug\",\"ago\":100},\"" + quiet + "\":{\"emote\":\"floss\",\"ago\":100}}}", now);
            assertEquals("shrug", pl.hammershop.client.core.Emotes.of(other, false).id());
            assertEquals("floss", pl.hammershop.client.core.Emotes.of(quiet, false).id());

            // whom the wheel asks about: everyone with Hammer Client ("h"), not only those with Hammer+ ("p")
            cfg.api = "https://hammer.invalid/api/launcher";
            pl.hammershop.client.core.Presence.clear();
            String plain = "efefefefefef4efefefefefefefefefe";
            pl.hammershop.client.core.Presence.accept(java.util.List.of(other, quiet, plain), "{\"players\":{\"" + other + "\":\"h\",\"" + quiet + "\":\"p\"}}");
            assertTrue(pl.hammershop.client.core.Presence.hammer(other) && !pl.hammershop.client.core.Presence.plus(other), "Hammer Client without Hammer+");
            assertTrue(pl.hammershop.client.core.Presence.hammer(quiet) && pl.hammershop.client.core.Presence.plus(quiet), "with Hammer+");
            assertFalse(pl.hammershop.client.core.Presence.hammer(plain), "no Hammer Client");
            assertFalse(pl.hammershop.client.core.Presence.hammer("abababababab1abababababababababa"), "not a real (online) account");
        } finally {
            cfg.plusActive = false;
            cfg.api = "";
            platform.inWorld = wasInWorld;
            pl.hammershop.client.core.Emotes.clear();
            pl.hammershop.client.core.Presence.clear();
        }
    }

    /**
     * Hammer+ with the launcher's set ("plusSet", 16 December): what the set gives plays and is picked, the rest is locked
     * and marked „Sklep” (bought in the launcher's shop) instead of „Hammer+” on the emote wheel.
     */
    @Test
    void plusSetLocksWhatIsBought() throws Exception {
        var cfg = Hammer.config();
        boolean wasInWorld = platform.inWorld;
        platform.inWorld = true;
        java.lang.reflect.Field set = pl.hammershop.client.core.Config.class.getDeclaredField("plusSet");
        set.setAccessible(true);
        java.util.Map<String, java.util.Set<String>> lists = java.util.Map.of(
                "emotes", java.util.Set.of("wave", "dance", "clap", "cheer"),
                "skies", java.util.Set.of("sky_space", "sky_blackhole", "sky_eclipse", "sky_retro"));
        pl.hammershop.client.core.Emotes.clear();
        int sky = Modules.sky.choice().get();
        try {
            cfg.plusActive = true;
            cfg.plusUntil = 0;
            set.set(cfg, lists);
            // the first page: free ones and the set play; „bow”, „facepalm”… are locked with „Sklep”
            shot("90-emotes-plusset", new pl.hammershop.client.screens.EmotesScreen(0), 1920, 1080, 3, true, 381, 209);
            shot("90b-emotes-plusset-page2", new pl.hammershop.client.screens.EmotesScreen(1), 1920, 1080, 3, true, 381, 209);
            shot("90c-emotes-plusset-duo", new pl.hammershop.client.screens.EmotesScreen(pl.hammershop.client.core.Emotes.duoPage()), 1920, 1080, 3, true, 381, 209);
            pl.hammershop.client.core.Emotes.play("wave");
            assertEquals("wave", pl.hammershop.client.core.Emotes.own().id(), "in the set: plays with Hammer+");
            pl.hammershop.client.core.Emotes.stop();
            platform.camera = 0;
            pl.hammershop.client.core.Emotes.play("floss");
            assertNull(pl.hammershop.client.core.Emotes.own(), "not in the set: bought in the launcher's shop");
            assertFalse(pl.hammershop.client.core.Emotes.unlocked("hug"));
            assertTrue(pl.hammershop.client.core.Emotes.unlocked("highfive"), "the free duo emote");

            // without Hammer+ the set's things say „Hammer+”, the rest „Sklep”; the skies are everybody's (30 December)
            cfg.plusActive = false;
            for (String id : pl.hammershop.client.core.Skies.IDS) assertTrue(Modules.sky.pick(id) && Modules.sky.sky().equals(id), id + " is free");
            Modules.sky.pick("sky_nebula");
            shot("90d-emotes-plusset-without-plus", new pl.hammershop.client.screens.EmotesScreen(0), 1920, 1080, 3, true, 381, 209);
            shot("91-sky-free", new ModMenuScreen(Modules.sky), 1920, 1080, 3, true, 0, 0);

            // an older launcher (no set): Hammer+ gives every emote, as before
            cfg.plusActive = true;
            set.set(cfg, null);
            pl.hammershop.client.core.Emotes.play("floss");
            assertEquals("floss", pl.hammershop.client.core.Emotes.own().id());
            pl.hammershop.client.core.Emotes.stop();
            platform.camera = 0;
        } finally {
            set.set(cfg, null);
            cfg.plusActive = false;
            Modules.sky.choice().set(sky);
            platform.inWorld = wasInWorld;
            pl.hammershop.client.core.Emotes.clear();
        }
        assertEquals(0, Hammer.problemCount(), "the wheel or the sky grid failed while drawing (see the log)");
    }

    /** One frame of a screen (its keys and clicks are handled), nothing saved. */
    static void frame(UiScreen screen, float mouseX, float mouseY) {
        Java2DGfx g = new Java2DGfx(1920, 1080, 3);
        assertTrue(Hammer.renderScreen(screen, g, mouseX, mouseY));
    }

    private static pl.hammershop.client.api.Platform.KeyBind bind(String id) {
        return platform.keyBinds().stream().filter(b -> b.id().equals(id)).findFirst().orElseThrow();
    }

    @Test
    void everyKeyCanBeChangedInThePanel() throws Exception {
        platform.bound.clear();
        platform.capturing = null;
        try {
            // our keys in the client settings are buttons; the panel has a way out without Esc
            ModMenuScreen scrolled = settingsTab();
            shot("50-client-settings-keys", scrolled, 1920, 1080, 3, true, 0, 0); // (learns how long the page is)
            for (String field : new String[] {"scroll", "scrollTarget"}) {
                java.lang.reflect.Field f = pl.hammershop.client.ui.UiState.class.getDeclaredField(field);
                f.setAccessible(true);
                @SuppressWarnings("unchecked")
                java.util.Map<String, Float> m = (java.util.Map<String, Float>) f.get(scrolled.state);
                m.put("client", 2000f);
            }
            platform.bound.put("key.hammerclient.hud", "H");
            Java2DGfx g = shot("50-client-settings-keys", scrolled, 1920, 1080, 3, true, 0, 0);
            assertTrue(g.used.contains("icons"), g.used.toString());

            // the list of every key; a click on a key waits for the new one
            var keys = new pl.hammershop.client.screens.KeysScreen();
            shot("51-keys", keys, 1920, 1080, 3, true, 0, 0);
            pl.hammershop.client.Hammer.input().mouseDown(0);
            // 1920×1080 at GUI scale 3: 960×540 UI units, 2/3 of a GUI pixel each; the first key ("W") sits at 694–764 × 170–190
            assertTrue(Hammer.renderScreen(keys, new Java2DGfx(1920, 1080, 3), 729 * 2 / 3f, 180 * 2 / 3f));
            pl.hammershop.client.Hammer.input().mouseUp(0);
            assertEquals("key.forward", platform.capturingKey(), "a click on the key waits for a new one");
            shot("52-keys-waiting", keys, 1920, 1080, 3, true, 0, 0);
            platform.pressKey("Z");
            assertEquals("Z", bind("key.forward").key());
            assertFalse(bind("key.forward").isDefault());
            shot("53-keys-changed", keys, 1920, 1080, 3, true, 0, 0);

            // a key used twice is marked on both – but, as in the game's Controls, not keys that share their
            // defaults (our zoom on C reads the keyboard itself and works next to "save toolbar")
            assertNull(bind("key.hammerclient.zoom").conflict());
            platform.captureKey("key.jump");
            platform.pressKey("Z");
            assertEquals("Skok", bind("key.forward").conflict());
            assertEquals("Idź do przodu", bind("key.jump").conflict());
            platform.captureKey("key.saveToolbarActivator");
            platform.pressKey("B");
            assertEquals("Waypointy", bind("key.saveToolbarActivator").conflict());
            assertEquals("Zapisz pasek", bind("key.hammerclient.waypoints").conflict());
            shot("53b-keys-conflict", keys, 1920, 1080, 3, true, 0, 0);
            // Backspace leaves a binding without a key – never a conflict
            platform.captureKey("key.jump");
            platform.pressKey("");
            assertTrue(bind("key.jump").unbound());
            assertNull(bind("key.forward").conflict());
            // the search finds actions, keys and categories
            assertEquals(java.util.List.of("key.inventory", "key.drop"), pl.hammershop.client.screens.KeysScreen.filter(platform.keyBinds(), "ekwip").stream().map(b -> b.id()).toList());
            shot("54-keys-480p", new pl.hammershop.client.screens.KeysScreen(), 854, 480, 2, true, 0, 0);
            // one key or all of them back to the defaults
            platform.resetKey("key.forward");
            assertTrue(bind("key.forward").isDefault());
            platform.resetKey(null);
            for (var b : platform.keyBinds()) assertTrue(b.isDefault(), b.id());
            // closing the screen stops waiting
            platform.captureKey("key.jump");
            keys.closed();
            assertNull(platform.capturingKey());
        } finally {
            platform.bound.clear();
            platform.capturing = null;
        }
    }

    private static ModMenuScreen settingsTab() throws Exception {
        ModMenuScreen settings = new ModMenuScreen();
        java.lang.reflect.Field tab = ModMenuScreen.class.getDeclaredField("tab");
        tab.setAccessible(true);
        tab.set(settings, "settings");
        return settings;
    }

    @Test
    void capesOfOtherPlayersComeFromTheShop() throws Exception {
        var cfg = Hammer.config();
        String withCape = "dddddddddddd4ddddddddddddddddddd";
        String without = "eeeeeeeeeeee4eeeeeeeeeeeeeeeeeee";
        java.util.List<String> asked = new java.util.concurrent.CopyOnWriteArrayList<>();
        var server = com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api/launcher/capes", ex -> {
            asked.add(ex.getRequestURI().getQuery());
            byte[] body = ("{\"capes\":{\"" + withCape + "\":\"frost\"}}").getBytes(java.nio.charset.StandardCharsets.UTF_8);
            ex.getResponseHeaders().add("Content-Type", "application/json");
            ex.sendResponseHeaders(200, body.length);
            ex.getResponseBody().write(body);
            ex.close();
        });
        server.start();
        try {
            cfg.api = "http://127.0.0.1:" + server.getAddress().getPort() + "/api/launcher";
            cfg.otherCapes = true;
            assertEquals(null, Hammer.cape(withCape, false), "asked in the background, never while drawing");
            assertEquals(null, Hammer.cape(without, false));
            long end = System.currentTimeMillis() + 8000;
            while (System.currentTimeMillis() < end && Hammer.cape(withCape, false) == null) {
                for (int i = 0; i < 40; i++) pl.hammershop.client.core.Capes.tick();
                Thread.sleep(50);
            }
            assertEquals("frost", Hammer.cape(withCape, false));
            assertEquals(null, Hammer.cape(without, false));
            assertEquals(1, asked.size(), "one request for both players");
            assertTrue(asked.get(0).startsWith("uuids=") && asked.get(0).contains(withCape) && asked.get(0).contains(without), asked.get(0));
            // known answers are not asked for again
            for (int i = 0; i < 200; i++) pl.hammershop.client.core.Capes.tick();
            Thread.sleep(200);
            assertEquals(1, asked.size());
        } finally {
            server.stop(0);
            cfg.api = "";
        }
    }

    @Test
    void hammerPlusButtonOpensHammerPlusOnTheWebsite() throws Exception {
        // The launcher says where Hammer+ is sold (its website) – the shop link is HammerShop's plugin shop.
        java.nio.file.Path dir = Files.createTempDirectory("hammer-plus-url");
        Files.writeString(dir.resolve("hammerclient-launcher.json"), "{\"shopUrl\":\"https://hammershop.pl\",\"plusUrl\":\"https://hammerclient.com/launcher#plus\"}");
        var cfg = pl.hammershop.client.core.Config.load(dir);
        assertEquals("https://hammerclient.com/launcher#plus", cfg.plusShopUrl());
        assertEquals("https://hammershop.pl", cfg.shopUrl, "the main menu's shop button stays the shop");
        // An older launcher without plusUrl: the shop, as before. Never anything but https.
        Files.writeString(dir.resolve("hammerclient-launcher.json"), "{\"shopUrl\":\"https://hammershop.pl\",\"plusUrl\":\"javascript:x\"}");
        assertEquals("https://hammershop.pl", pl.hammershop.client.core.Config.load(dir).plusShopUrl());
    }

    @Test
    void hammerPlus() throws Exception {
        var cfg = Hammer.config();
        Module crosshair = Modules.byId("crosshair");
        var style = (pl.hammershop.client.module.Setting.Choice) crosshair.settings.stream().filter(s -> s.id.equals("crosshair_style")).findFirst().orElseThrow();
        var anim = (pl.hammershop.client.module.Setting.Choice) crosshair.settings.stream().filter(s -> s.id.equals("crosshair_anim")).findFirst().orElseThrow();

        // without Hammer+: premium choices fall back, the stored choice is kept for later
        cfg.plusActive = false;
        style.set(7);
        anim.set(3);
        cfg.hudStyle = "neon";
        cfg.menuBackground = "aurora";
        assertEquals(0, (int) style.get());
        assertEquals(0, (int) anim.get());
        assertTrue(style.locked(5) && !style.locked(4));
        assertEquals("classic", cfg.hudStyleInUse());
        assertEquals("default", cfg.menuBackgroundInUse());
        style.set(3);
        assertEquals(3, (int) style.get(), "free shapes work without Hammer+");
        style.set(7);
        shot("15-crosshair-locked", new ModMenuScreen(crosshair), 1920, 1080, 3, true, 0, 0);

        // with Hammer+
        cfg.plusActive = true;
        cfg.plusUntil = 1900000000L;
        cfg.cape = "royal";
        assertTrue(Hammer.plus());
        assertEquals(7, (int) style.get());
        assertEquals(3, (int) anim.get());
        assertEquals("neon", cfg.hudStyleInUse());
        assertEquals("aurora", cfg.menuBackgroundInUse());
        platform.inWorld = false;
        shot("16-menu-plus-aurora", new MainMenuScreen(), 1920, 1080, 4, false, 0, 0);
        for (String bg : new String[] {"night", "lava", "gold", "custom"}) {
            cfg.menuBackground = bg;
            shot("17-menu-plus-" + bg, new MainMenuScreen(), 1280, 720, 2, false, 0, 0);
        }
        platform.inWorld = true;
        ModMenuScreen settings = new ModMenuScreen();
        java.lang.reflect.Field tab = ModMenuScreen.class.getDeclaredField("tab");
        tab.setAccessible(true);
        tab.set(settings, "settings");
        shot("18-client-settings-plus", settings, 1920, 1080, 3, true, 0, 0);
        shot("19-crosshair-plus", new ModMenuScreen(crosshair), 1920, 1080, 3, true, 0, 0);
        for (Module m : Modules.ALL) m.setEnabled(true);
        for (String hud : new String[] {"glass", "neon", "outline"}) {
            cfg.hudStyle = hud;
            Java2DGfx g = new Java2DGfx(1920, 1080, 3);
            fakeWorld(g);
            Hammer.renderHud(g);
            g.save(new File(out, "20-hud-" + hud + ".png"));
        }
        // every crosshair shape and animation draws
        for (int i = 0; i < style.options.length; i++) {
            style.set(i);
            for (int a = 0; a < anim.options.length; a++) {
                anim.set(a);
                Java2DGfx g = new Java2DGfx(640, 360, 2);
                fakeWorld(g);
                Hammer.renderHud(g);
                if (a == 0) g.save(new File(out, "21-crosshair-" + style.options[i] + ".png"));
            }
        }
        for (Module m : Modules.ALL) m.data().enabled = null;
        crosshair.resetSettings();

        // Hammer+ that has run out behaves like none
        cfg.plusUntil = System.currentTimeMillis() / 1000 - 5;
        assertTrue(!Hammer.plus());
        assertEquals("classic", cfg.hudStyleInUse());
        cfg.plusActive = false;
        cfg.plusUntil = 0;
        cfg.cape = "";
        cfg.hudStyle = "classic";
        cfg.menuBackground = "default";
        assertEquals(0, Hammer.problemCount());
    }

    @SuppressWarnings("unchecked")
    private static <T> pl.hammershop.client.module.Setting<T> setting(pl.hammershop.client.module.Module m, String id) {
        return (pl.hammershop.client.module.Setting<T>) m.settings.stream().filter(x -> x.id.equals(id)).findFirst().orElseThrow();
    }

    @Test
    void visuals() {
        var outline = Modules.outline;
        var hit = Modules.hitColor;
        var hands = Modules.hands;
        var particles = Modules.particles;
        assertNotNull(outline);
        // Off: the game draws everything as it always does.
        assertEquals(0x66000000, Hammer.outlineColor(0x66000000));
        assertEquals(2f, Hammer.outlineWidth(2f));
        assertEquals(0xB2FF0000, Hammer.hitTint(0xB2FF0000));
        assertNull(Hammer.hand(true));
        assertTrue(Hammer.particle(pl.hammershop.client.module.feature.Visuals.Particles.BLOCK));
        try {
            outline.setEnabled(true);
            setValue(outline, "color", 0xFFFF0000);
            setValue(outline, "outline_width", 2f);
            assertEquals(0xFFFF0000, Hammer.outlineColor(0x66000000));
            assertEquals(3f, Hammer.outlineWidth(1.5f), 1e-6);

            hit.setEnabled(true);
            setValue(hit, "color", 0xFF00FF00);
            setValue(hit, "strength", 0.5f);
            assertEquals((127 << 24) | 0x00FF00, Hammer.hitTint(0xB2FF0000), "green at half strength");
            setValue(hit, "strength", 0.3f);
            setValue(hit, "color", 0xFFFF0000);
            assertEquals(0xB2FF0000, Hammer.hitTint(0), "0.3 of red = the game's own");

            hands.setEnabled(true);
            setValue(hands, "hand_size", 0.6f);
            setValue(hands, "offhand_down", 0.2f);
            assertArrayEquals(new float[] {0.6f, 0f, 0f}, Hammer.hand(true), 1e-6f);
            assertArrayEquals(new float[] {0.6f, 0f, -0.2f}, Hammer.hand(false), 1e-6f, "the other hand sits lower");

            particles.setEnabled(true);
            setValue(particles, "particle_amount", 1f); // (the module's own default lets six in ten through – by chance)
            setValue(particles, "particle_blocks", false);
            assertFalse(Hammer.particle(pl.hammershop.client.module.feature.Visuals.Particles.BLOCK));
            assertTrue(Hammer.particle(pl.hammershop.client.module.feature.Visuals.Particles.HIT));
            setValue(particles, "particle_amount", 0f);
            assertFalse(Hammer.particle(pl.hammershop.client.module.feature.Visuals.Particles.OTHER), "none at all");
        } finally {
            for (var m : new pl.hammershop.client.module.Module[] {outline, hit, hands, particles}) {
                m.resetSettings();
                m.setEnabled(false);
            }
        }
    }

    @Test
    void chatMentions() {
        java.util.function.BiFunction<String, String, int[]> at = pl.hammershop.client.module.feature.ChatTweaks::mentions;
        assertArrayEquals(new int[] {4, 15}, at.apply("Hej HammerGracz, chodź", "HammerGracz"));
        assertArrayEquals(new int[] {6, 17}, at.apply("<Ala> hammergracz?", "HammerGracz"), "any letter case");
        assertArrayEquals(new int[0], at.apply("<HammerGracz> siema", "HammerGracz"), "my own message");
        assertArrayEquals(new int[0], at.apply("[VIP] HammerGracz: siema", "HammerGracz"), "my own message with a rank");
        assertArrayEquals(new int[0], at.apply("HammerGracz » hej", "HammerGracz"));
        assertArrayEquals(new int[0], at.apply("HammerGraczPL wbił na serwer", "HammerGracz"), "a longer nick is someone else");
        assertArrayEquals(new int[0], at.apply("xHammerGracz", "HammerGracz"));
        assertArrayEquals(new int[] {13, 24}, at.apply("[Gracz] Ala: HammerGracz", "HammerGracz"), "after someone else's name");
        assertArrayEquals(new int[] {0, 11, 20, 31}, at.apply("HammerGracz wygrał, HammerGracz!", "HammerGracz"), "not a sender (no separator) – both lit");
        assertArrayEquals(new int[0], at.apply("Hej Ab", "Ab"), "too short to mean anyone");
        assertArrayEquals(new int[0], at.apply(null, "HammerGracz"));
    }

    @Test
    void friendsAnswer() {
        var o = com.google.gson.JsonParser.parseString("""
            {"friends": [
              {"mc": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "name": "Ala", "status": "playing", "server": "mc.hypixel.net", "seen": 5},
              {"mc": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", "name": "Bartek", "status": "playing", "server": "<b>zły</b>", "hosting": {"domain": "Ab-Cd.e4mc.link"}},
              {"mc": "cccccccccccccccccccccccccccccccc", "name": "\u00a7cCelina", "status": "weird", "server": "mc.x.pl"},
              {"mc": "nie-uuid", "name": "Zły"}, 7, null],
             "incoming": [{"mc": "dddddddddddddddddddddddddddddddd", "name": "Darek", "at": 10}],
             "outgoing": [{"mc": "x", "name": "Nikt"}],
             "calls": [{"mc": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "name": "Ala", "server": "play.example.com:25566", "at": 20},
                       {"mc": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "name": "Ala", "server": "zły adres"}]}
            """).getAsJsonObject();
        var l = pl.hammershop.client.core.Friends.read(o);
        assertEquals(3, l.friends().size(), "only real account ids");
        assertEquals("mc.hypixel.net", l.friends().get(0).server());
        assertEquals("", l.friends().get(1).server(), "no junk address");
        assertEquals("ab-cd.e4mc.link", l.friends().get(1).hosting());
        assertEquals("Celina", l.friends().get(2).name(), "colour codes out");
        assertEquals("offline", l.friends().get(2).status());
        assertEquals("", l.friends().get(2).server(), "an offline friend shows no server");
        assertEquals(1, l.incoming().size());
        assertEquals(0, l.outgoing().size());
        assertEquals(1, l.calls().size());
        assertEquals("play.example.com:25566", l.calls().get(0).server());
        // the chat command a click runs
        assertArrayEquals(new String[] {"join", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "play.example.com"},
            pl.hammershop.client.core.Friends.parse("/hammerfriend join aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa play.example.com"));
        assertArrayEquals(new String[] {"open"}, pl.hammershop.client.core.Friends.parse("hammerfriend open"));
        assertArrayEquals(new String[] {"open"}, pl.hammershop.client.core.Friends.parse("hammerfriend join x y; rm"), "junk only opens the list");
        assertNull(pl.hammershop.client.core.Friends.parse("hammerwp 1 2 3 -"));
        assertNull(pl.hammershop.client.core.Friends.parse("hammerfriendly"));
        // servers a friend can be asked to
        assertTrue(pl.hammershop.client.core.Friends.callable("mc.hypixel.net"));
        assertTrue(pl.hammershop.client.core.Friends.callable("play.example.com:25566"));
        for (String no : new String[] {"", "sp:Świat", "127.0.0.1:25565", "localhost", "192.168.1.5", "10.0.0.2", "a b"}) {
            assertFalse(pl.hammershop.client.core.Friends.callable(no), no);
        }
    }

    /** A press and release at (x, y) GUI pixels. */
    private static void clickAt(UiScreen screen, Java2DGfx g, float x, float y) {
        Hammer.input().mouseDown(0);
        assertTrue(Hammer.renderScreen(screen, g, x, y));
        Hammer.input().mouseUp(0);
        assertTrue(Hammer.renderScreen(screen, g, x, y));
    }

    @Test
    void hudEditorPanelMovesOutOfTheWay() throws Exception {
        var fps = (pl.hammershop.client.module.HudModule) Modules.byId("fps");
        fps.setEnabled(true);
        fps.scale.reset();
        Modules.lyrics.setEnabled(false); // the words of a song stand right there and are drawn over it
        HudEditorScreen.resetPanel();
        Hammer.input().reset();
        try {
            HudEditorScreen editor = new HudEditorScreen();
            editor.state.opened = System.nanoTime() - 4_000_000_000L;
            Java2DGfx g = new Java2DGfx(1280, 720, 3);
            assertTrue(Hammer.renderScreen(editor, g, 0, 0));
            assertTrue(Hammer.renderScreen(editor, g, 0, 0)); // (by now the bar has found its spot: the one with the fewest elements under it)
            float s = pl.hammershop.client.ui.Ui.uiScale(g);
            float uw = g.width() / s;
            float uh = g.height() / s;
            float[] r = HudEditorScreen.panelRect(uw, uh);
            // a module right behind the panel (the owner's screenshot): a click there hits the panel
            fps.moveTo((r[0] + 40) * s, (r[1] + r[3] - 30) * s, g.width(), g.height());
            float mx = fps.left(g.width()) + fps.scaledW() / 2f;
            float my = fps.top(g.height()) + fps.scaledH() / 2f;
            clickAt(editor, g, mx, my);
            assertNull(editor.selected(), "the panel is over it");
            Hammer.config().setHudScale(1f); // (the click landed on the bar's slider)

            // grab the panel by a free spot (its text) and drag it into the top-left corner
            float gx = (r[0] + 20) * s;
            float gy = (r[1] + 57) * s;
            Hammer.input().mouseDown(0);
            assertTrue(Hammer.renderScreen(editor, g, gx, gy));
            assertTrue(Hammer.renderScreen(editor, g, gx - 500 * s, gy - 400 * s));
            Hammer.input().mouseUp(0);
            assertTrue(Hammer.renderScreen(editor, g, gx - 500 * s, gy - 400 * s));
            float[] moved = HudEditorScreen.panelRect(uw, uh);
            assertEquals(2, moved[0], 0.01f, "kept on the screen");
            assertEquals(2, moved[1], 0.01f);
            assertFalse(fps.placed() && fps.left(g.width()) < 5, "moving the panel does not move the module");
            g = new Java2DGfx(1280, 720, 3);
            fakeWorld(g);
            assertTrue(Hammer.renderScreen(editor, g, 0, 0));
            g.save(new File(out, "25a-hud-editor-panel-moved.png"));
            // now the module behind it can be taken
            clickAt(editor, g, mx, my);
            assertEquals(fps, editor.selected(), "the module is free once the panel is moved");

            // or fold the panel with the arrow in its corner …
            HudEditorScreen.resetPanel();
            assertTrue(Hammer.renderScreen(editor, g, 0, 0));
            r = HudEditorScreen.panelRect(uw, uh);
            clickAt(editor, g, (r[0] + r[2] - 20) * s, (r[1] + 20) * s);
            assertTrue(HudEditorScreen.folded(), "the arrow folds the panel");
            float[] bar = HudEditorScreen.panelRect(uw, uh);
            assertTrue(bar[3] < 40 && bar[2] < 200, "a small bar: " + bar[2] + "x" + bar[3]);
            clickAt(editor, g, mx, my);
            assertEquals(fps, editor.selected(), "the folded bar leaves the module free");
            for (int i = 0; i < 2; i++) {
                g = new Java2DGfx(1280, 720, 3);
                fakeWorld(g);
                assertTrue(Hammer.renderScreen(editor, g, 0, 0));
            }
            g.save(new File(out, "25b-hud-editor-folded.png"));
            // … and unfold it again
            clickAt(editor, g, (bar[0] + bar[2] - 40) * s, (bar[1] + 15) * s);
            assertFalse(HudEditorScreen.folded());
            assertEquals(0, Hammer.problemCount(), "the HUD editor failed while drawing (see the log)");
        } finally {
            HudEditorScreen.resetPanel();
            fps.resetPosition();
            fps.scale.reset();
            fps.data().enabled = null;
            Modules.lyrics.data().enabled = null;
            Hammer.config().setHudScale(1f);
            Hammer.input().reset();
        }
    }

    // ───────────── 2.9: photo mode, session card, to-do list, pause panel, warnings, sky codes ─────────────

    /** The HUD drawn twice (the anchors use the sizes measured the frame before) and saved. */
    static Java2DGfx hudShot(String name) throws Exception {
        Java2DGfx g = null;
        for (int frame = 0; frame < 2; frame++) {
            g = new Java2DGfx(1920, 1080, 3);
            fakeWorld(g);
            Hammer.renderHud(g);
            Thread.sleep(30);
        }
        if (name != null) g.save(new File(out, name + ".png"));
        return g;
    }

    private static void launcherFile(String json, long later) throws Exception {
        java.nio.file.Path file = platform.dir.resolve("hammerclient-launcher.json");
        long before = Files.getLastModifiedTime(file).toMillis();
        Files.writeString(file, json);
        Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(before + later));
        assertTrue(Hammer.config().reloadLook(), "the launcher file is read again");
    }

    /** Every sky and every big object on it is free (the owner, 30 December) – and a sky somebody once unlocked with a code simply goes on working. */
    @Test
    void everySkyIsFree() throws Exception {
        var cfg = Hammer.config();
        var sky = (pl.hammershop.client.module.feature.SkyModule) Modules.byId("sky");
        String before = Files.readString(platform.dir.resolve("hammerclient-launcher.json"));
        try {
            cfg.plusActive = false;
            sky.resetSettings();
            for (var s : sky.settings) if (s instanceof pl.hammershop.client.module.Setting.Choice c) for (int i = 0; i < c.options.length; i++) assertFalse(c.locked(i), c.id + ": " + c.options[i]);
            assertTrue(sky.pick("sky_blackhole"));
            launcherFile("{\"discordUrl\":\"https://discord.gg/gRqFb6MmWX\",\"unlocked\":{\"skies\":[\"sky_blackhole\"]}}", 5000);
            assertEquals("sky_blackhole", sky.sky());
            assertTrue(sky.pick("sky_eclipse"));
            assertFalse(sky.pick("sky_nope"));
            assertEquals("sky_eclipse", sky.sky(), "the pick stays");
            sky.setEnabled(true);
            shot("60-sky-free", new ModMenuScreen(sky), 1920, 1080, 3, true, 0, 0);
        } finally {
            cfg.plusActive = false;
            sky.resetSettings();
            sky.data().enabled = null;
            launcherFile(before, 20000);
        }
        assertEquals(0, Hammer.problemCount());
    }

    @Test
    void photoMode() throws Exception {
        var photo = Hammer.photo();
        var module = Modules.photo;
        assertNotNull(module);
        platform.camera = 0;
        platform.hudHidden = false;
        platform.shots = 0;
        PhotoScreen screen = new PhotoScreen();
        try {
            screen.opened();
            assertTrue(photo.active());
            assertEquals(1, platform.camera, "the game's third-person camera");
            assertTrue(platform.hudHidden, "the HUD is away");
            assertTrue(Hammer.freelook(), "the camera turns without the player");
            assertEquals(module.distance.value(), Hammer.cameraDistance(4f), 1e-6f);
            assertTrue(Hammer.cameraDistance(4f) <= pl.hammershop.client.core.PhotoMode.MAX_DISTANCE, "never further than a few blocks");
            assertEquals(0f, Hammer.cameraRoll(0f), 1e-6f);
            photo.setRoll(999f);
            assertEquals(Math.toRadians(pl.hammershop.client.core.PhotoMode.MAX_ROLL), Hammer.cameraRoll(0f), 1e-5f);
            photo.setRoll(-12f);
            module.vignette.set(0.5f);
            module.bars.set(true);
            module.grid.set(true);
            module.filter.set(3);
            Hammer.tick();
            assertEquals(3, platform.filter, "the picked filter goes to the game");
            shot("61-photo-mode", screen, 1920, 1080, 3, true, 700, 400);
            shot("61b-photo-mode-480p", screen, 854, 480, 2, true, 0, 0);

            // the picture: the panel goes, a few clean frames are drawn, then the game's own screenshot is taken
            photo.shoot();
            assertTrue(photo.hidingPanel());
            Hammer.tick();
            assertEquals(0, platform.shots, "not before clean frames were drawn");
            shot("61c-photo-mode-clean-frame", screen, 1920, 1080, 3, true, 700, 400);
            Hammer.tick();
            assertEquals(1, platform.shots);
            assertFalse(photo.hidingPanel());
            assertTrue(photo.shotMessage().contains("Zapisano"), photo.shotMessage());
            Hammer.tick();
            assertEquals(1, platform.shots, "one press, one picture");
        } finally {
            screen.closed();
            module.resetSettings();
        }
        assertFalse(photo.active());
        assertEquals(0, platform.camera, "the camera as it was");
        assertFalse(platform.hudHidden, "the HUD is back");
        assertEquals(0, platform.filter, "no filter left behind");
        assertEquals(4f, Hammer.cameraDistance(4f), "outside photo mode the game's own distance");
        assertEquals(0f, Hammer.cameraRoll(0f));
        assertEquals(0, Hammer.problemCount());
    }

    @Test
    void sessionCardAndPausePanel() throws Exception {
        var session = Hammer.session();
        Hammer.tick(); // (in the world: the session of this world runs)
        for (int i = 0; i < 37; i++) session.placed();
        for (int i = 0; i < 112; i++) session.broke();
        session.picked(259);
        session.killed();
        session.died();
        platform.shots = 0;
        var card = new pl.hammershop.client.screens.SessionScreen();
        shot("62-session-card", card, 1920, 1080, 3, true, 0, 0);
        var tiles = session.tiles(System.currentTimeMillis());
        assertEquals("37", tiles.get(3)[1]);
        assertEquals("112", tiles.get(4)[1]);
        assertEquals("259", tiles.get(5)[1]);
        // „Zapisz jako obrazek”: the buttons go, clean frames are drawn, the game's own screenshot is taken
        platform.shown = card;
        try {
            java.lang.reflect.Field wanted = pl.hammershop.client.screens.SessionScreen.class.getDeclaredField("shotWanted");
            wanted.setAccessible(true);
            wanted.set(card, true);
            Hammer.tick();
            assertEquals(0, platform.shots, "not before clean frames were drawn");
            shot("62d-session-card-as-saved", card, 1920, 1080, 3, true, 0, 0);
            Hammer.tick();
            assertEquals(1, platform.shots);
            Hammer.tick();
            assertEquals(1, platform.shots);
        } finally {
            platform.shown = null;
        }
        shot("62b-session-card-480p", card, 854, 480, 2, true, 0, 0);
        shot("62c-session-card-720p", card, 1280, 720, 2, false, 0, 0);

        // the Hammer panel on the pause menu: the session, quick switches, shortcuts
        var cfg = Hammer.config();
        boolean buttons = cfg.pauseButtons;
        try {
            assertTrue(Modules.pauseMenu.enabled(), "on by default");
            Java2DGfx p = new Java2DGfx(1920, 1080, 3);
            fakeWorld(p);
            Hammer.renderPauseOverlay(p, 0, 0);
            p.save(new File(out, "63-pause-panel.png"));
            assertTrue(pl.hammershop.client.screens.PauseOverlay.fits(1920, 3));
            assertNotNull(Hammer.pauseSpot("session"), "the session card's button");
            assertNotNull(Hammer.pauseSpot("hud"));
            // no stars yet: the everyday switches, and a click on one switches the module
            assertEquals(java.util.List.of("fullbright", "minimap", "coords", "togglesprint"), pl.hammershop.client.screens.PauseOverlay.switches().stream().map(m -> m.id).toList());
            Module bright = Modules.byId("fullbright");
            boolean was = bright.enabled();
            float[] sw = Hammer.pauseSpot("switch:fullbright");
            assertNotNull(sw);
            assertTrue(Hammer.pauseClick(sw[0] + sw[2] / 2, sw[1] + sw[3] / 2));
            assertEquals(!was, bright.enabled());
            bright.data().enabled = null;
            // the card opens from there
            float[] cardSpot = Hammer.pauseSpot("session");
            assertTrue(Hammer.pauseClick(cardSpot[0] + cardSpot[2] / 2, cardSpot[1] + cardSpot[3] / 2));
            assertTrue(platform.shown instanceof pl.hammershop.client.screens.SessionScreen);
            platform.shown = null;
            assertFalse(Hammer.pauseClick(900, 500), "a click beside the panel is the game's");
            // a starred module takes the place of the defaults
            Module coords = Modules.byId("coords"), fps = Modules.byId("fps");
            fps.setFavorite(true);
            coords.setFavorite(true);
            assertEquals(java.util.List.of("fps", "coords"), pl.hammershop.client.screens.PauseOverlay.switches().stream().map(m -> m.id).toList());
            p = new Java2DGfx(1920, 1080, 3);
            fakeWorld(p);
            Hammer.renderPauseOverlay(p, 0, 0);
            p.save(new File(out, "63b-pause-panel-favourites.png"));
            assertNotNull(Hammer.pauseSpot("switch:fps"));
            assertNull(Hammer.pauseSpot("switch:fullbright"));
            fps.setFavorite(false);
            coords.setFavorite(false);
            assertFalse(fps.favorite());
            // a small window has no room beside the game's buttons: only the buttons stay
            p = new Java2DGfx(854, 480, 3);
            Hammer.renderPauseOverlay(p, 0, 0);
            assertFalse(pl.hammershop.client.screens.PauseOverlay.fits(854, 3));
            assertNull(Hammer.pauseSpot("session"), "no room on 854×480 at GUI scale 3");
            // switched off: nothing of the panel
            Modules.pauseMenu.setEnabled(false);
            p = new Java2DGfx(1920, 1080, 3);
            Hammer.renderPauseOverlay(p, 0, 0);
            assertNull(Hammer.pauseSpot("session"));
        } finally {
            cfg.pauseButtons = buttons;
            Modules.pauseMenu.data().enabled = null;
        }
        assertEquals(0, Hammer.problemCount());
    }

    @Test
    void toDoListAndTimer() throws Exception {
        String world = platform.worldKey();
        var T = pl.hammershop.client.core.Todo.class;
        for (var t : new java.util.ArrayList<>(pl.hammershop.client.core.Todo.of(world))) pl.hammershop.client.core.Todo.remove(world, t);
        shot("64-todo-empty", new pl.hammershop.client.screens.TodoScreen(), 1920, 1080, 3, true, 0, 0);
        assertNotNull(T);
        pl.hammershop.client.core.Todo.add(world, "Zbierz 32 żelaza");
        pl.hammershop.client.core.Todo.add(world, "Zbuduj farmę kurczaków");
        pl.hammershop.client.core.Todo.add(world, "Znajdź wioskę");
        pl.hammershop.client.core.Todo.toggle(pl.hammershop.client.core.Todo.of(world).get(0));
        shot("64b-todo", new pl.hammershop.client.screens.TodoScreen(), 1920, 1080, 3, true, 0, 0);
        shot("64c-todo-480p", new pl.hammershop.client.screens.TodoScreen(), 854, 480, 2, true, 0, 0);
        var todo = Modules.todo;
        var timer = Modules.timer;
        try {
            todo.setEnabled(true);
            timer.setEnabled(true);
            timer.press();
            assertTrue(timer.countdown.running());
            assertTrue(platform.actionBars.stream().anyMatch(t -> t.startsWith("Minutnik: start")), platform.actionBars.toString());
            Hammer.config().hudFont = "minecraft"; // (its letters are written down by the test's surface)
            Java2DGfx h = hudShot("65-hud-todo-timer");
            assertTrue(h.texts.stream().anyMatch(t -> t.contains("Zadania 1/3")), h.texts.toString());
            assertTrue(h.texts.stream().anyMatch(t -> t.contains("Znajdź wioskę")));
            timer.press();
            assertFalse(timer.countdown.running(), "the key pauses it");
        } finally {
            Hammer.config().hudFont = "hammer";
            timer.countdown.reset();
            todo.data().enabled = null;
            timer.data().enabled = null;
            for (var t : new java.util.ArrayList<>(pl.hammershop.client.core.Todo.of(world))) pl.hammershop.client.core.Todo.remove(world, t);
        }
        assertEquals(0, Hammer.problemCount());
    }

    @Test
    void chatCalculatorAnswersOnlyThePlayer() {
        platform.chat.clear();
        assertTrue(Hammer.ownChat("=64*9+3"), "a sum is ours: not sent");
        assertEquals(java.util.List.of("64*9+3 = 579  (9 stacków + 3)"), platform.chat);
        platform.chat.clear();
        assertFalse(Hammer.ownChat("64*9+3"), "without = it is chat");
        assertFalse(Hammer.ownChat("=)"), "a smile goes to the chat");
        assertFalse(Hammer.ownChat("= super!"));
        assertFalse(Hammer.ownChat(null));
        assertTrue(Hammer.ownChat("=1/0"), "an error is said to the player, not sent");
        assertEquals(1, platform.chat.size());
        Modules.calculator.setEnabled(false);
        try {
            assertFalse(Hammer.ownChat("=2+2"), "switched off: everything is chat");
        } finally {
            Modules.calculator.data().enabled = null;
        }
        platform.chat.clear();
    }

    @Test
    void warningsOfHungerInventoryAndHealth() throws Exception {
        var food = Modules.lowFood;
        var health = Modules.lowHealth;
        Module inv = Modules.byId("invfull");
        int foodBefore = platform.food;
        float healthBefore = platform.health;
        try {
            food.setEnabled(true);
            inv.setEnabled(true);
            health.setEnabled(true);
            platform.food = 17;
            platform.health = 18;
            Java2DGfx g = hudShot(null);
            assertFalse(g.texts.stream().anyMatch(t -> t.startsWith("Głód")), "fed: no warning");
            platform.food = 4;
            platform.health = 3;
            platform.softSounds.clear();
            Hammer.tick();
            g = hudShot("66-hud-warnings");
            assertTrue(g.texts.stream().anyMatch(t -> t.startsWith("Głód")), g.texts.toString());
            assertEquals(1, platform.softSounds.stream().filter(k -> k == 0).count(), "one quiet sound when hunger gets low (health's is off by default)");
            Hammer.tick();
            Hammer.tick();
            assertEquals(1, platform.softSounds.size(), "not again while it stays low");
        } finally {
            platform.food = foodBefore;
            platform.health = healthBefore;
            food.data().enabled = null;
            inv.data().enabled = null;
            health.data().enabled = null;
        }
        assertEquals(0, Hammer.problemCount());
    }

    @Test
    void streamerModeOnTheSessionCardTheToDoListAndTheDeathPoint() throws Exception {
        var streamer = Modules.streamer;
        String world = platform.worldKey();
        String server = pl.hammershop.client.core.Session.worldName(world);
        String single = pl.hammershop.client.core.Session.worldName("sp:Mój świat");
        double x = platform.px;
        try {
            // streamer mode off: the nick and the server's address, as before
            assertEquals("HammerGracz", Hammer.ownName());
            assertEquals(server, Hammer.worldLabel(world));
            assertFalse(server.isEmpty());

            // on, nothing picked as a name: the card leaves the nick out; the address is „Serwer ukryty”
            streamer.setEnabled(true);
            assertEquals("", Hammer.ownName(), "no nick on the card");
            assertEquals(Hammer.t("summary.hidden_server"), Hammer.worldLabel(world));
            assertEquals(single, Hammer.worldLabel("sp:Mój świat"), "a single-player world keeps its name");
            assertEquals("", Hammer.worldLabel(""));
            // a name picked for the stream stands in for the nick
            streamer.data().values.put("streamer_alias", " Kowal ");
            assertEquals("Kowal", Hammer.ownName());
            Hammer.tick();
            shot("62e-session-card-streamer", new pl.hammershop.client.screens.SessionScreen(), 1920, 1080, 3, true, 0, 0);
            shot("64e-todo-streamer", new pl.hammershop.client.screens.TodoScreen(), 1920, 1080, 3, true, 0, 0);

            // the death point's chat line: with the coordinates hidden it says only how far (or which dimension)
            var point = pl.hammershop.client.module.feature.Extras.DeathPoint.class;
            assertNotNull(point);
            String shown = pl.hammershop.client.module.feature.Extras.DeathPoint.chatText("12, 76, 6", "18 m", "Nether", false);
            assertTrue(shown.contains("12, 76, 6") && shown.contains("18 m"), shown);
            String hidden = pl.hammershop.client.module.feature.Extras.DeathPoint.chatText("12, 76, 6", "18 m", "Nether", true);
            assertTrue(hidden.contains("18 m") && !hidden.contains("76") && !hidden.contains("%"), hidden);
            String far = pl.hammershop.client.module.feature.Extras.DeathPoint.chatText("12, 76, 6", null, "Nether", false);
            assertTrue(far.contains("12, 76, 6") && far.contains("Nether"), far);
            String farHidden = pl.hammershop.client.module.feature.Extras.DeathPoint.chatText("12, 76, 6", null, "Nether", true);
            assertTrue(farHidden.contains("Nether") && !farHidden.contains("76") && !farHidden.contains("%"), farHidden);
            // … and through the module, after a real death 30 blocks away
            for (var p : new java.util.ArrayList<>(pl.hammershop.client.core.Waypoints.of(world))) pl.hammershop.client.core.Waypoints.remove(world, p);
            platform.chat.clear();
            Modules.deathPoint.setEnabled(true);
            pl.hammershop.client.core.Waypoints.died(platform);
            Modules.deathPoint.died(platform.dimension);
            var died = pl.hammershop.client.core.Waypoints.of(world).stream().filter(p -> p.death).findFirst().orElseThrow();
            platform.px = x + 30;
            Modules.deathPoint.respawned(platform);
            assertEquals(1, platform.chat.size());
            assertTrue(platform.chat.get(0).contains("30 m"), platform.chat.toString());
            assertFalse(platform.chat.get(0).contains(died.x + ", " + died.y), "no coordinates on a stream: " + platform.chat);
            streamer.data().values.put("streamer_coords", false);
            platform.chat.clear();
            Modules.deathPoint.respawned(platform);
            assertTrue(platform.chat.get(0).contains(died.x + ", " + died.y + ", " + died.z), platform.chat.toString());

            // each switch of streamer mode on its own
            streamer.data().values.put("streamer_nick", false);
            assertEquals("HammerGracz", Hammer.ownName());
            streamer.data().values.put("streamer_server", false);
            assertEquals(server, Hammer.worldLabel(world));
        } finally {
            platform.px = x;
            platform.chat.clear();
            for (var p : new java.util.ArrayList<>(pl.hammershop.client.core.Waypoints.of(world))) pl.hammershop.client.core.Waypoints.remove(world, p);
            for (String key : new String[] {"streamer_alias", "streamer_nick", "streamer_server", "streamer_coords"}) streamer.data().values.remove(key);
            streamer.data().enabled = null;
            Modules.deathPoint.data().enabled = null;
        }
    }

    @Test
    void deathPointPerDimensionAndCompassMarkers() throws Exception {
        String world = platform.worldKey();
        var W = pl.hammershop.client.core.Waypoints.class;
        assertNotNull(W);
        for (var p : new java.util.ArrayList<>(pl.hammershop.client.core.Waypoints.of(world))) pl.hammershop.client.core.Waypoints.remove(world, p);
        double x = platform.px, z = platform.pz;
        try {
            platform.chat.clear();
            pl.hammershop.client.core.Waypoints.died(platform);
            assertEquals(1, pl.hammershop.client.core.Waypoints.of(world).stream().filter(p -> p.death).count());
            // dying again in the same dimension moves the point; another dimension gets its own
            platform.px = x + 40;
            pl.hammershop.client.core.Waypoints.died(platform);
            assertEquals(1, pl.hammershop.client.core.Waypoints.of(world).stream().filter(p -> p.death).count(), "one per dimension");
            platform.dimension = "minecraft:the_nether";
            pl.hammershop.client.core.Waypoints.died(platform);
            assertEquals(2, pl.hammershop.client.core.Waypoints.of(world).stream().filter(p -> p.death).count());
            // back alive in the overworld, 30 blocks from the first point: the chat says where and how far
            platform.dimension = "minecraft:overworld";
            Modules.deathPoint.died("minecraft:overworld");
            platform.px = x + 10;
            Modules.deathPoint.respawned(platform);
            assertEquals(1, platform.chat.size());
            assertTrue(platform.chat.get(0).contains("Zginąłeś") && platform.chat.get(0).contains("30 m"), platform.chat.toString());

            // the compass strip shows the points of this dimension, the death point as a skull
            var compass = (pl.hammershop.client.module.hud.Compass) Modules.byId("compass");
            var markers = compass.markers(platform, 200f, false);
            assertEquals(1, markers.size(), markers.toString());
            assertTrue(markers.get(0).death());
            assertEquals(30.0, markers.get(0).distance(), 0.6);
            compass.setEnabled(true);
            hudShot("67-hud-compass-markers");
            compass.data().enabled = null;

            // the module off: no new death points
            Modules.deathPoint.setEnabled(false);
            for (var p : new java.util.ArrayList<>(pl.hammershop.client.core.Waypoints.of(world))) pl.hammershop.client.core.Waypoints.remove(world, p);
            pl.hammershop.client.core.Waypoints.died(platform);
            assertTrue(pl.hammershop.client.core.Waypoints.of(world).isEmpty());
        } finally {
            platform.px = x;
            platform.pz = z;
            platform.dimension = "minecraft:overworld";
            platform.chat.clear();
            Modules.deathPoint.data().enabled = null;
            for (var p : new java.util.ArrayList<>(pl.hammershop.client.core.Waypoints.of(world))) pl.hammershop.client.core.Waypoints.remove(world, p);
        }
        assertEquals(0, Hammer.problemCount());
    }

    @Test
    void afkModeLimitsFramesOnlyWhenAway() {
        var afk = Modules.afk;
        assertFalse(afk.enabled(), "off until the player wants it");
        try {
            Hammer.afk().input(0);
            assertEquals(144, Hammer.framerateLimit(144, true), "off: nothing, however long the player is away");
            afk.setEnabled(true);
            Hammer.activity();
            assertFalse(afk.away());
            assertEquals(144, Hammer.framerateLimit(144, true), "at the computer: the game's own limit");
            Hammer.afk().input(System.currentTimeMillis() - afk.afterMs() - 1000);
            assertTrue(afk.away());
            assertEquals(10, Hammer.framerateLimit(144, true), "away: a few frames are enough");
            assertEquals(5, Hammer.framerateLimit(5, true), "never above the game's limit");
            Hammer.activity();
            assertEquals(144, Hammer.framerateLimit(144, true), "the first key brings everything back");
        } finally {
            afk.data().enabled = null;
            Hammer.activity();
        }
    }

    @Test
    void everyDefaultKeyReachesTheGame() throws Exception {
        // FabricPlatform.defaultKey() turns our keys into the game's own constants (26.3 renumbered them); a key left
        // out there starts unbound in the game although it has a default here.
        String src = Files.readString(java.nio.file.Path.of("..", "versions", "src", "main", "java", "pl", "hammershop", "client", "fabric", "FabricPlatform.java"));
        for (Keys k : Keys.values()) {
            if (k.defaultKey < 0) continue;
            assertTrue(src.contains("case " + k.name() + " -> InputConstants.KEY_"), k.name() + " has a default key but no case in FabricPlatform.defaultKey()");
        }
    }

    @Test
    void coordsLinesCanBeSwitchedOff() {
        var coords = Modules.ALL.stream().filter(m -> m.id.equals("coords")).findFirst().orElseThrow();
        var hud = (pl.hammershop.client.module.TextHud) coords;
        java.util.function.Function<String, pl.hammershop.client.module.Setting.Bool> bool = id -> (pl.hammershop.client.module.Setting.Bool)
            coords.settings.stream().filter(s -> s.id.equals(id)).findFirst().orElseThrow();
        try {
            java.util.function.Supplier<java.util.List<String>> labels = () -> hud.currentLines(platform, false).stream().map(l -> l[0]).toList();
            assertEquals(java.util.List.of("XYZ", "Kierunek", "Biom"), labels.get(), "all three by default");
            bool.apply("show_xyz").set(false);
            assertEquals(java.util.List.of("Kierunek", "Biom"), labels.get(), "without XYZ");
            bool.apply("biome").set(false);
            assertEquals(java.util.List.of("Kierunek"), labels.get());
            bool.apply("direction").set(false);
            assertTrue(labels.get().isEmpty(), "everything off: nothing in the game");
            assertEquals(1, hud.currentLines(platform, true).size(), "but still something to grab in the HUD editor");
            assertTrue(pl.hammershop.client.core.Lang.has("setting.show_xyz"));
            // the minimap has its own switch for the coordinates under the map
            var minimap = Modules.ALL.stream().filter(m -> m.id.equals("minimap")).findFirst().orElseThrow();
            assertTrue(minimap.settings.stream().anyMatch(s -> s.id.equals("map_coords")));
        } finally {
            coords.resetSettings();
        }
    }

    @Test
    void hitboxesColoursAndLines() throws Exception {
        var h = Modules.hitboxes;
        assertNotNull(h, "Hitboxy are in the Visuals list");
        h.data().enabled = null;
        h.resetSettings();
        try {
            assertFalse(h.enabled(), "off until the player turns it on – like F3+B");
            assertNull(Hammer.hitboxes(), "nothing is drawn while it is off");
            h.setEnabled(true);
            assertEquals(h, Hammer.hitboxes());
            assertEquals(0xFF4FD8FF, h.color(pl.hammershop.client.module.feature.Visuals.Hitboxes.Kind.PLAYER, false), "players: own colour");
            assertEquals(0xFFFF5A5A, h.color(pl.hammershop.client.module.feature.Visuals.Hitboxes.Kind.MONSTER, false));
            assertEquals(0xFF62E27A, h.color(pl.hammershop.client.module.feature.Visuals.Hitboxes.Kind.ANIMAL, false));
            assertEquals(0, h.color(pl.hammershop.client.module.feature.Visuals.Hitboxes.Kind.ITEM, false), "items are off at first – less clutter than F3+B");
            assertEquals(0, h.color(pl.hammershop.client.module.feature.Visuals.Hitboxes.Kind.OTHER, false));
            assertEquals(0xFFFFFFFF, h.color(pl.hammershop.client.module.feature.Visuals.Hitboxes.Kind.ITEM, true), "what you aim at is lit up, whatever its kind");
            ((pl.hammershop.client.module.Setting.Bool) h.settings.stream().filter(x -> x.id.equals("hitbox_players")).findFirst().orElseThrow()).set(false);
            assertEquals(0, h.color(pl.hammershop.client.module.feature.Visuals.Hitboxes.Kind.PLAYER, false), "players switched off");
            ((pl.hammershop.client.module.Setting.Bool) h.settings.stream().filter(x -> x.id.equals("hitbox_target")).findFirst().orElseThrow()).set(false);
            assertEquals(0, h.color(pl.hammershop.client.module.feature.Visuals.Hitboxes.Kind.PLAYER, true), "no target light – the kind decides");
            assertFalse(h.corners(), "a full box at first");
            assertTrue(h.note().contains("ściany"), h.note());

            float[] out = new float[24 * 6];
            int n = pl.hammershop.client.module.feature.Visuals.Hitboxes.lines(0, 0, 0, 0.6f, 1.8f, 0.6f, false, out);
            assertEquals(12, n, "a box has 12 edges");
            float total = 0;
            for (int i = 0; i < n; i++) {
                float dx = Math.abs(out[i * 6 + 3] - out[i * 6]), dy = Math.abs(out[i * 6 + 4] - out[i * 6 + 1]), dz = Math.abs(out[i * 6 + 5] - out[i * 6 + 2]);
                int axes = (dx > 0 ? 1 : 0) + (dy > 0 ? 1 : 0) + (dz > 0 ? 1 : 0);
                assertEquals(1, axes, "each edge runs along one axis");
                total += dx + dy + dz;
            }
            assertEquals(4 * (0.6f + 1.8f + 0.6f), total, 1e-4f, "the edges together: 4× width, height and depth");
            n = pl.hammershop.client.module.feature.Visuals.Hitboxes.lines(0, 0, 0, 0.6f, 1.8f, 0.6f, true, out);
            assertEquals(24, n, "3 short pieces at each of the 8 corners");
            float corners = 0;
            for (int i = 0; i < n; i++) {
                float x = out[i * 6], y = out[i * 6 + 1], z = out[i * 6 + 2];
                assertTrue((x == 0 || x == 0.6f) && (y == 0 || y == 1.8f) && (z == 0 || z == 0.6f), "each piece starts at a corner");
                corners += Math.abs(out[i * 6 + 3] - x) + Math.abs(out[i * 6 + 4] - y) + Math.abs(out[i * 6 + 5] - z);
            }
            assertEquals(total / 2, corners, 1e-4f, "a quarter of each edge from both ends = half of every edge");
            h.resetSettings();
            h.setEnabled(true);
            shot("05e-mod-settings-hitboxes", new ModMenuScreen(h), 1920, 1080, 3, true, 0, 0);
        } finally {
            h.resetSettings();
            h.data().enabled = null;
        }
    }

    @Test
    void autoWalkAndAutoSprint() {
        var walk = Modules.autoWalk;
        var sprint = Modules.autoSprint;
        platform.held.clear();
        platform.pressed.clear();
        walk.data().enabled = null;
        sprint.data().enabled = null;
        try {
            assertFalse(walk.enabled(), "off until the player turns it on");
            assertFalse(sprint.enabled());
            assertTrue(walk.note().contains("Y"), walk.note());
            walk.setEnabled(true);
            walk.tick();
            assertFalse(walk.walking(), "on, but walking starts only with its key");
            assertTrue(walk.currentLines(platform, false).isEmpty());

            platform.pressed.add(Keys.AUTOWALK.id);
            walk.tick();
            assertTrue(walk.walking());
            assertTrue(platform.held.contains(Platform.Move.FORWARD), "holds W");
            assertFalse(platform.held.contains(Platform.Move.SPRINT), "no sprint unless asked");
            assertEquals("Auto chodzenie", walk.currentLines(platform, false).get(0)[1], "the HUD says it walks");

            // a screen lets go of the keys; walking goes on once it closes
            platform.held.clear();
            platform.shown = new HudEditorScreen();
            walk.tick();
            assertFalse(platform.held.contains(Platform.Move.FORWARD));
            platform.shown = null;
            walk.tick();
            assertTrue(platform.held.contains(Platform.Move.FORWARD));

            // the key again stops it
            platform.pressed.add(Keys.AUTOWALK.id);
            walk.tick();
            assertFalse(walk.walking());
            assertFalse(platform.held.contains(Platform.Move.FORWARD));

            // S stops it too
            platform.pressed.add(Keys.AUTOWALK.id);
            walk.tick();
            assertTrue(walk.walking());
            platform.held.add(Platform.Move.BACK);
            walk.tick();
            assertFalse(walk.walking());
            assertFalse(platform.held.contains(Platform.Move.FORWARD));
            platform.held.remove(Platform.Move.BACK);

            // with "sprint while walking" it also holds sprint – and lets go of it after
            ((pl.hammershop.client.module.Setting.Bool) walk.settings.stream().filter(s -> s.id.equals("autowalk_sprint")).findFirst().orElseThrow()).set(true);
            platform.pressed.add(Keys.AUTOWALK.id);
            walk.tick();
            assertTrue(platform.held.contains(Platform.Move.SPRINT));
            // death stops it: no walking on by itself after a respawn
            platform.health = 0;
            walk.tick();
            assertFalse(walk.walking());
            assertFalse(platform.held.contains(Platform.Move.SPRINT));
            platform.health = 18;

            // turning the module off lets go of the key
            platform.pressed.add(Keys.AUTOWALK.id);
            walk.tick();
            walk.setEnabled(false);
            assertFalse(walk.walking());
            assertFalse(platform.held.contains(Platform.Move.FORWARD));

            // Auto sprint holds sprint only while in the game (not in a screen or the menu) and lets go when off
            sprint.setEnabled(true);
            platform.shown = new HudEditorScreen();
            sprint.tick();
            assertFalse(platform.held.contains(Platform.Move.SPRINT));
            platform.shown = null;
            sprint.tick();
            assertTrue(platform.held.contains(Platform.Move.SPRINT));
            sprint.setEnabled(false);
            assertFalse(platform.held.contains(Platform.Move.SPRINT));
            platform.inWorld = false;
            sprint.setEnabled(true);
            sprint.tick();
            assertFalse(platform.held.contains(Platform.Move.SPRINT), "never in the main menu");
        } finally {
            platform.inWorld = true;
            platform.shown = null;
            platform.health = 18;
            walk.setEnabled(false);
            sprint.setEnabled(false);
            walk.data().enabled = null;
            sprint.data().enabled = null;
            walk.resetSettings();
            platform.held.clear();
            platform.pressed.clear();
        }
    }

    @Test
    void serverProfiles() {
        var cfg = new pl.hammershop.client.core.Config();
        var first = new pl.hammershop.client.core.Config.Profile();
        first.name = "Domyślny";
        cfg.profiles.put("default", first);
        cfg.profile = "default";
        String pvp = cfg.addProfile("PvP", true);
        assertTrue(cfg.profiles.get(pvp).servers.isEmpty(), "a copy does not take the servers");
        cfg.bindServer(pvp, " Mc.Example.PL ", true);
        assertEquals(pvp, cfg.profileFor("mc.example.pl"), "any letter case and spaces");
        assertNull(cfg.profileFor("inny.pl"));
        assertNull(cfg.profileFor("sp:Nowy świat"), "never in singleplayer");
        cfg.bindServer("default", "mc.example.pl", true);
        assertEquals("default", cfg.profileFor("mc.example.pl"), "a server has one profile");
        assertTrue(cfg.profiles.get(pvp).servers.isEmpty());
        cfg.bindServer("default", "mc.example.pl", false);
        assertNull(cfg.profileFor("mc.example.pl"));
        assertEquals("", pl.hammershop.client.core.Config.serverKey("sp:Świat"));
    }

    @Test
    void chatTabs() {
        java.util.List<String> online = java.util.List.of("Ala", "Bartek_99");
        java.util.function.Function<String, Integer> kind = t -> pl.hammershop.client.screens.ChatTabsOverlay.kind(t, "HammerGracz", online);
        int player = pl.hammershop.client.screens.ChatTabsOverlay.PLAYER;
        int mention = pl.hammershop.client.screens.ChatTabsOverlay.MENTION;
        assertEquals(player, kind.apply("<Ala> siema"), "the game's own chat");
        assertEquals(player, kind.apply("[12:30] <Kto> siema"), "after our time, a name not on the list");
        assertEquals(player, kind.apply("[VIP] Bartek_99 » hej"), "a server's format with a name from the list");
        assertEquals(player, kind.apply("[Gracz] HammerGracz: moja wiadomość"), "your own message, no mention");
        assertEquals(player | mention, kind.apply("<Ala> HammerGracz chodź tu"));
        assertEquals(0, kind.apply("[Server] Serwer startuje"));
        assertEquals(0, kind.apply("[Ogłoszenie] Wygrałeś: nagrodę dnia"), "no player before the colon");
        assertEquals(mention, kind.apply("Gracz HammerGracz dołączył do drużyny"));
        assertEquals(0, kind.apply("Ala dołączyła do gry"), "no separator: the server talks about a player");
        assertEquals(0, kind.apply(null));

        var tabs = new pl.hammershop.client.screens.ChatTabsOverlay();
        assertTrue(tabs.shows(0) && tabs.shows(player), "everything at first");
    }

    @Test
    void chatWaypoints() {
        java.util.function.Function<String, String> one = text -> {
            var f = pl.hammershop.client.core.ChatWaypoints.find(text);
            return f.isEmpty() ? null : f.get(0).command() + " @" + f.get(0).start() + "-" + f.get(0).end();
        };
        assertEquals("hammerwp 120 64 -340 - @8-19", one.apply("baza na 120 64 -340, chodź"));
        assertEquals("hammerwp 120 64 -340 - @7-27", one.apply("jestem x: 120 y: 64 z: -340"));
        assertEquals("hammerwp 120 64 -340 - @0-16", one.apply("X120, Y64, Z-340"));
        assertEquals("hammerwp 5 70 -12 - @0-10", one.apply("5, 70, -12"));
        assertEquals("hammerwp 120 64 -340 minecraft:overworld Baza @6-36",
            one.apply("<Ala> [Waypoint] Baza: 120, 64, -340"), "shared from the list");
        assertEquals("hammerwp 12 70 -40 minecraft:the_nether Portal domu @0-44",
            one.apply("[Waypoint] Portal domu: 12, 70, -40 (Nether)"));
        assertNull(one.apply("mam 1 2 3 diamenty"), "three small numbers are not a place");
        assertNull(one.apply("120 500 -340"), "above the world");
        assertNull(one.apply("wersja 1.21.8 i 26.3"), "versions are not coordinates");
        assertNull(one.apply("100 200 300%"));
        assertNull(one.apply("o 12:30 albo 14:45"));
        assertEquals(2, pl.hammershop.client.core.ChatWaypoints.find("dom 100 64 200, portal 5 70 -12").size());

        var p = new pl.hammershop.client.core.Waypoints.Point();
        p.name = "Baza: główna";
        p.x = 120;
        p.y = 64;
        p.z = -340;
        p.dim = "minecraft:the_end";
        String msg = pl.hammershop.client.core.ChatWaypoints.share(p);
        assertEquals("[Waypoint] Baza główna: 120, 64, -340 (End)", msg);
        var back = pl.hammershop.client.core.ChatWaypoints.find("<Gracz> " + msg).get(0);
        assertArrayEquals(new String[] {"120", "64", "-340", "minecraft:the_end", "Baza główna"},
            pl.hammershop.client.core.ChatWaypoints.parse("/" + back.command()), "what we share comes back the same");
        assertNull(pl.hammershop.client.core.ChatWaypoints.parse("/tp 1 2 3"));
        assertNull(pl.hammershop.client.core.ChatWaypoints.parse("hammerwp a b c -"));
        assertArrayEquals(new String[] {"1", "2", "3", "-", ""}, pl.hammershop.client.core.ChatWaypoints.parse("hammerwp 1 2 3 -"));
    }

    @Test
    void itemPreview() {
        var m = Modules.itemPreview;
        assertNotNull(m, "on every version");
        assertTrue(m.enabled(), "on by default");
        assertTrue(m.shulkers() && m.maps());
        assertEquals(3, pl.hammershop.client.module.feature.ItemPreview.rows(0), "one item: still the box's 3 rows");
        assertEquals(3, pl.hammershop.client.module.feature.ItemPreview.rows(26));
        assertEquals(4, pl.hammershop.client.module.feature.ItemPreview.rows(27));
        assertEquals(6, pl.hammershop.client.module.feature.ItemPreview.rows(53));
        assertEquals(6, pl.hammershop.client.module.feature.ItemPreview.rows(200), "never taller than a double chest");
        assertEquals(0xB02E26, m.boxColor(14), "a red box");
        assertEquals(0x8E5F8E, m.boxColor(-1), "an undyed box");
    }

    @Test
    void backgroundFpsAndScoreboard() {
        var fps = Modules.backgroundFps;
        assertTrue(fps.enabled(), "on by default");
        assertEquals(240, Hammer.framerateLimit(240, true), "the active window keeps its frames");
        assertEquals(30, Hammer.framerateLimit(240, false), "30 in the background");
        assertEquals(10, Hammer.framerateLimit(10, false), "a lower limit of the game (minimised) stays");
        setValue(fps, "background_fps", 60f);
        assertEquals(60, Hammer.framerateLimit(260, false));
        fps.setEnabled(false);
        assertEquals(240, Hammer.framerateLimit(240, false), "off: as in the game");
        fps.resetSettings();
        fps.setEnabled(true);

        var board = Modules.scoreboard;
        assertFalse(board.hideNumbers());
        assertEquals(0x4C000000, board.background(0x4C000000), "off: the game's background");
        try {
            board.setEnabled(true);
            assertEquals(0x4C000000, board.background(0x4C000000), "on, untouched: still the game's");
            setValue(board, "hide_numbers", true);
            assertTrue(board.hideNumbers());
            setValue(board, "background_opacity", 0.5f);
            assertEquals(0x26000000, board.background(0x4C000000), "half as dark");
            setValue(board, "background_opacity", 0f);
            assertEquals(0x00000000, board.background(0x66000000), "no background");
        } finally {
            board.resetSettings();
            board.setEnabled(false);
        }
    }

    private static <T> void setValue(pl.hammershop.client.module.Module m, String id, T value) {
        PreviewTest.<T>setting(m, id).set(value);
    }
}
