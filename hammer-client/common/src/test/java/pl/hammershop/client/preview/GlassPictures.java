package pl.hammershop.client.preview;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.screens.*;
import pl.hammershop.client.ui.UiScreen;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.File;
import java.nio.file.Files;
import java.util.Set;

/**
 * Pictures of the glass over a picture of the game, to look at while drawing it (not a test):
 *   java … GlassPictures &lt;picture of the world&gt; &lt;folder&gt; [what,…] [1366x768x3] [pl_pl] [light|dark|color|classic] [low]
 */
public final class GlassPictures {
    static FakePlatform platform;
    static BufferedImage world;
    static File out;
    static int w = 1366, h = 768;
    static double scale = 3;

    private GlassPictures() {
    }

    static Java2DGfx ground() {
        Java2DGfx g = new Java2DGfx(w, h, scale);
        g.behind(world);
        return g;
    }

    static void hud(String name, String... on) throws Exception {
        Set<String> wanted = Set.of(on);
        for (Module m : Modules.ALL) m.setEnabled(wanted.contains(m.id));
        Java2DGfx g = null;
        for (int i = 0; i < 12; i++) {
            g = ground();
            Hammer.renderHud(g);
            Thread.sleep(25);
        }
        g.save(new File(out, name + ".png"));
        for (Module m : Modules.ALL) m.data().enabled = null;
    }

    static void screen(String name, UiScreen s, boolean inWorld, float mx, float my) throws Exception {
        platform.inWorld = inWorld;
        s.state.opened = System.nanoTime() - 4_000_000_000L;
        Java2DGfx g = null;
        for (int i = 0; i < 4; i++) {
            g = ground();
            platform.shown = s;
            if (inWorld && !(s instanceof HudEditorScreen)) Hammer.renderHud(g);
            if (!Hammer.renderScreen(s, g, mx, my)) throw new IllegalStateException(name);
            Thread.sleep(60);
        }
        g.save(new File(out, name + ".png"));
        platform.inWorld = true;
        platform.shown = null;
    }

    public static void main(String[] args) throws Exception {
        world = ImageIO.read(new File(args[0]));
        out = new File(args[1]);
        Set<String> what = args.length > 2 ? Set.of(args[2].split(",")) : Set.of("hud", "panel");
        if (args.length > 3) size(args[3]);
        platform = new FakePlatform(Files.createTempDirectory("hammer-glass"));
        platform.effects = java.util.List.of();
        if (args.length > 4) platform.language = args[4];
        Hammer.init(platform);
        Hammer.config().welcomed = true;
        if (args.length > 5) Hammer.config().glass = args[5];
        if (args.length > 6) Hammer.config().graphics = args[6];
        if (what.contains("hud")) hud("hud", "fps", "coords", "ping", "target", "cps", "armor", "keystrokes", "potions");
        if (what.contains("music")) {
            long[] clock = {1_700_000_000_000L};
            pl.hammershop.client.core.Music.time = () -> clock[0];
            pl.hammershop.client.core.Music.direct = true;
            for (int[] at : new int[][] {{0, 51_600}, {1, 49_750}, {2, 58_900}}) {
                pl.hammershop.client.core.Music.put(pl.hammershop.client.core.Music.sample(), at[1], true);
                Set<String> wanted = new java.util.HashSet<>(Set.of("fps", "ping", "coords", "target", "nowplaying", "lyrics"));
                if (what.contains("crowd")) wanted.addAll(Set.of("minimap", "clock", "potions", "compass"));
                for (Module m : Modules.ALL) m.setEnabled(wanted.contains(m.id));
                Java2DGfx g = null;
                for (int i = 0; i < 14; i++) {
                    g = ground();
                    Hammer.renderHud(g);
                    if (i < 13) clock[0] += i < 11 ? 90 : 0;
                    pl.hammershop.client.core.Music.put(pl.hammershop.client.core.Music.sample(), at[1], true);
                }
                g.save(new File(out, "music-" + at[0] + ".png"));
            }
            for (Module m : Modules.ALL) m.data().enabled = null;
        }
        if (what.contains("panel")) {
            screen("panel", new ModMenuScreen(), true, 0, 0);
            screen("panel-module", new ModMenuScreen(Modules.byId("target")), true, 0, 0);
            screen("panel-settings", ModMenuScreen.settings(), true, 0, 0);
            screen("panel-glass", ModMenuScreen.glass(), true, 0, 0);
            screen("panel-sky", new ModMenuScreen(Modules.byId("sky")), true, 0, 0);
            screen("panel-lyrics", new ModMenuScreen(Modules.byId("lyrics")), true, 0, 0);
            screen("panel-combo", new ModMenuScreen(Modules.byId("fps")), true, 0, 0);
        }
        if (what.contains("screens")) screens();
        if (what.contains("rest")) rest();
        System.exit(0);
    }

    private static void screens() throws Exception {
        platform.servers.sample();
        FakeWorlds worlds = platform.worlds;
        worlds.sample();
        screen("s-menu", new MainMenuScreen(), false, 0, 0);
        screen("s-worlds", new WorldsScreen(new MainMenuScreen()), false, 0, 0);
        screen("s-servers", new ServersScreen(new MainMenuScreen()), false, 0, 0);
        screen("s-options", new OptionsScreen(new MainMenuScreen()), false, 0, 0);
        screen("s-options-world", new OptionsScreen(), true, 0, 0);
        screen("s-pause", new GameMenuScreen(), true, 0, 0);
        screen("s-keys", new KeysScreen(), true, 0, 0);
        screen("s-waypoints", new WaypointsScreen(), true, 0, 0);
        screen("s-todo", new TodoScreen(), true, 0, 0);
        screen("s-friends", new FriendsScreen(), true, 0, 0);
        screen("s-session", new SessionScreen(), true, 0, 0);
        screen("s-emotes", new EmotesScreen(0), true, 230, 60);
        screen("s-reactions", new ReactionsScreen(), true, 230, 60);
        screen("s-sprays", new SpraysScreen(), true, 0, 0);
        screen("s-map", new WorldMapScreen(), true, 0, 0);
        screen("s-photo", new PhotoScreen(), true, 0, 0);
        screen("s-crosshair", new CrosshairEditorScreen(Modules.crosshair), true, 0, 0);
        screen("s-hud-editor", new HudEditorScreen(), true, 40, 30);
        LoadingScreen.State st = new LoadingScreen.State();
        for (int i = 0; i < 2; i++) {
            st.clear(LoadingScreen.Kind.WORLD).title = "Moja wyspa";
            st.progress = 0.42f;
            Java2DGfx g = ground();
            for (int k = 0; k < 8; k++) {
                g = ground();
                g.noGlass = true;
                Hammer.renderLoading(g, st, 0, 0);
                Thread.sleep(30);
            }
            g.save(new File(out, "s-loading.png"));
        }
    }

    /** What is left: the classic pause menu's side, the tabs over the chat, the moods, the warnings, all small HUD elements in rows. */
    private static void rest() throws Exception {
        Hammer.config().pauseButtons = true;
        Java2DGfx g = ground();
        for (int i = 0; i < 4; i++) {
            g = ground();
            Hammer.renderPauseOverlay(g, 0, 0);
            Thread.sleep(40);
        }
        g.save(new File(out, "r-pause-classic.png"));
        Modules.chat.setEnabled(true);
        for (int i = 0; i < 4; i++) {
            g = ground();
            Hammer.renderChatTabs(g, 0, 0);
            Thread.sleep(40);
        }
        g.save(new File(out, "r-chat-tabs.png"));
        Modules.chat.data().enabled = null;
        screen("r-moods", new ModMenuScreen(Modules.moods), true, 0, 0);
        java.util.List<pl.hammershop.client.module.HudModule> huds = new java.util.ArrayList<>();
        for (Module m : Modules.ALL) if (m instanceof pl.hammershop.client.module.HudModule h && !java.util.List.of("lyrics", "nowplaying", "title", "bossbar", "actionbar", "scoreboard").contains(m.id)) huds.add(h);
        for (int page = 0; page < 2; page++) {
            for (int i = 0; i < 3; i++) {
                g = ground();
                pl.hammershop.client.ui.Draw d = new pl.hammershop.client.ui.Draw(g);
                pl.hammershop.client.module.HudLayout.measure(g);
                float x = 6, y = 6, row = 0, sw = g.width() / d.scale();
                int n = 0;
                for (var h : huds) {
                    if (n++ % 2 != page) continue;
                    h.setEnabled(true);
                    h.tick();
                    if (x + h.scaledW() > sw - 6) {
                        x = 6;
                        y += row + 5;
                        row = 0;
                    }
                    d.push();
                    d.translate(x, y);
                    d.scale(h.size());
                    h.render(new pl.hammershop.client.module.HudCanvas(d, Hammer.game(), platform, true, true));
                    d.pop();
                    x += h.scaledW() + 5;
                    row = Math.max(row, h.scaledH());
                    h.data().enabled = null;
                }
                Thread.sleep(30);
            }
            g.save(new File(out, "r-hud-" + page + ".png"));
        }
    }

    private static void size(String size) {
        String[] p = size.split("x");
        w = Integer.parseInt(p[0]);
        h = Integer.parseInt(p[1]);
        scale = Double.parseDouble(p[2]);
    }
}
