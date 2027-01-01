package pl.hammershop.client;

import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Gfx;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.Benchmark;
import pl.hammershop.client.core.Capes;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.core.Fmt;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.core.Presence;
import pl.hammershop.client.core.Stats;
import pl.hammershop.client.core.Waypoints;
import pl.hammershop.client.module.HudCanvas;
import pl.hammershop.client.module.HudLayout;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.screens.MainMenuScreen;
import pl.hammershop.client.screens.ModMenuScreen;
import pl.hammershop.client.screens.PauseOverlay;
import pl.hammershop.client.screens.WaypointsScreen;
import pl.hammershop.client.screens.WelcomeHint;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.io.InputStream;
import java.util.Properties;

/**
 * Hammer Client – the heart shared by every Minecraft version. The per-version platform code calls in here
 * (init, tick, render, input, a few hooks) and everything else – modules, HUD, menus – is version independent.
 */
public final class Hammer {
    private static Platform platform;
    private static Config config;
    private static final Input INPUT = new Input();
    private static final Stats STATS = new Stats();
    private static final pl.hammershop.client.core.Session SESSION = new pl.hammershop.client.core.Session();
    private static final pl.hammershop.client.core.Afk AFK = new pl.hammershop.client.core.Afk();
    private static final pl.hammershop.client.core.PhotoMode PHOTO = new pl.hammershop.client.core.PhotoMode();
    /** The card „Twoja sesja” waits for the main menu (the player just left a world). */
    private static boolean sessionCardWaits;
    private static String version = "dev";
    private static int ticks;
    private static boolean wasInWorld;
    private static int lookTicks;
    private static boolean announcedMenu;

    private Hammer() {
    }

    public static void init(Platform p) {
        platform = p;
        try (InputStream in = Hammer.class.getResourceAsStream("/hammerclient.properties")) {
            if (in != null) {
                Properties props = new Properties();
                props.load(in);
                version = props.getProperty("version", version);
            }
        } catch (Exception ignored) {
            // keep "dev"
        }
        pl.hammershop.client.core.LookSync.reset(); // (before the launcher's file is read)
        config = Config.load(p.configDir());
        language(p.language());
        Waypoints.load(p.configDir());
        pl.hammershop.client.core.Todo.load(p.configDir());
        pl.hammershop.client.core.ServerMemory.load(p.configDir());
        pl.hammershop.client.core.WorldMap.init(p.configDir());
        Modules.init(p);
        pl.hammershop.client.module.HudShare.heal(); // (the game fell while a HUD from a code was tried on)
        // the launcher's „Słaby komputer” / „Maks. FPS” set the sky's quality low (once per preset picked)
        // – also while the module is off: switched on later in this game it must not start in full quality
        if (Modules.sky != null) Modules.sky.launcherGraphics(config.lastingGraphics());
        if (Modules.wetWorld != null) Modules.wetWorld.launcherGraphics(config.lastingGraphics());
        // the effects picked in the launcher (Szafa → „Efekty”), before the modules start
        pl.hammershop.client.core.EffectSync.reset();
        pl.hammershop.client.core.EffectSync.apply(config.takeEffects());
        Modules.apply(true);
        Log.info("Gotowe – wersja " + version + " dla Minecrafta " + p.minecraftVersion() + ", " + Modules.ALL.size() + " modułów, panel: " + p.keyName(Keys.MENU.id));
    }

    /** Our texts, the numbers („1,5” / “1.5”) and the titles over the heads in the language of the game – also when it is changed while playing. */
    private static void language(String code) {
        Lang.load(code);
        Fmt.comma = code != null && code.regionMatches(true, 0, "pl", 0, 2);
    }

    public static Platform platform() {
        return platform;
    }

    public static Game game() {
        return platform.game();
    }

    public static Config config() {
        return config;
    }

    public static Input input() {
        return INPUT;
    }

    public static Stats stats() {
        return STATS;
    }

    /** What the player did since joining this world („Podsumowanie sesji”). */
    public static pl.hammershop.client.core.Session session() {
        return SESSION;
    }

    public static pl.hammershop.client.core.Afk afk() {
        return AFK;
    }

    private static final pl.hammershop.client.core.Replay REPLAY = new pl.hammershop.client.core.Replay();

    public static pl.hammershop.client.core.Replay replay() {
        return REPLAY;
    }

    /** There is a kill, a death or some seconds to watch again. */
    public static boolean canReplay() {
        return config != null && REPLAY.any(platform);
    }

    public static pl.hammershop.client.core.PhotoMode photo() {
        return PHOTO;
    }

    public static String version() {
        return version;
    }

    /** Hammer+ is active (the launcher verified the player's code; it may run out while the game is open). */
    public static boolean plus() {
        return config != null && config.plusActive && (config.plusUntil == 0 || config.plusUntil * 1000L > System.currentTimeMillis());
    }

    public static boolean animations() {
        return config == null || config.animations;
    }

    public static String t(String key, Object... args) {
        return Lang.t(key, args);
    }

    // ───────────── game loop ─────────────

    /** 20 times per second. */
    public static void tick() {
        if (platform == null) return;
        try {
            tickNow();
        } catch (RuntimeException e) {
            problem("Błąd w obsłudze modułów", e);
        }
    }

    private static void tickNow() {
        Game g = platform.game();
        boolean inWorld = g.inWorld();
        long now = System.currentTimeMillis();
        if (inWorld && !g.menuOpen() && pl.hammershop.client.core.Tuner.news() != null) open(new pl.hammershop.client.screens.TuneScreen());
        if (inWorld) {
            SESSION.tick(g.worldKey(), g.x(), g.y(), g.z(), g.flying(), now);
            if (g.singleplayer() && !g.worldKey().equals(namedKey)) learnName(g.worldKey());
            sessionCardWaits = false;
        } else SESSION.left(now);
        if (wasInWorld && !inWorld) {
            // the card „Twoja sesja” shows up on the main menu after a session of a minute or more
            sessionCardWaits = Modules.summary != null && Modules.summary.enabled() && Modules.summary.onLeave() && SESSION.playedMs(now) >= 60_000;
            STATS.leftWorld();
            pl.hammershop.client.core.WorldMap.flush();
            pl.hammershop.client.core.Footprints.clear();
            RAIN_DROPS.clear();
        }
        wasInWorld = inWorld;
        language(platform.language());
        STATS.tick(platform);
        // a look picked in the launcher while playing (a trail, wings, a cape …) shows up within two seconds
        if (config != null && ++lookTicks % 40 == 0 && config.reloadLook()) {
            Capes.lookAgain();
            pl.hammershop.client.core.EffectSync.apply(config.takeEffects());
            boolean live = config.takeLive(), window = config.takeWindow();
            // (going live changes a full screen that is there; it never makes one out of a window)
            if ((window || live && platform.fullscreen()) && platform.supports(Platform.Feature.BORDERLESS)) platform.borderless(pl.hammershop.client.core.WindowFrame.on(), false);
        }
        // an effect changed in the module panel: the launcher hears about it
        if (config != null && lookTicks % 10 == 0) pl.hammershop.client.core.EffectSync.watch();
        // „Tryb laptopa” switched in the launcher while playing: the game's own video options follow at once
        if (config != null) {
            java.util.Map<String, String> order = config.takeOptions();
            if (order != null) platform.gameOptions(order);
        }
        pl.hammershop.client.core.Accounts.tick();
        Capes.tick();
        Presence.tick();
        pl.hammershop.client.core.Friends.tick();
        pl.hammershop.client.core.Chats.tick();
        pl.hammershop.client.core.Pings.tick();
        pl.hammershop.client.core.Clips.tick();
        pl.hammershop.client.core.Measure.tick();
        pl.hammershop.client.core.Plans.tick();
        pl.hammershop.client.core.Emotes.tick();
        pl.hammershop.client.core.Duo.tick();
        pl.hammershop.client.core.SharedKeys.tick(platform);
        pl.hammershop.client.core.Sprays.tick();
        pl.hammershop.client.core.Entrances.tick();
        pl.hammershop.client.core.UpdateNotice.tick(platform);
        pl.hammershop.client.core.ScreenshotShare.tick(platform);
        pl.hammershop.client.core.Music.tick(platform, Modules.nowPlaying != null && Modules.nowPlaying.enabled(), Modules.lyrics != null && Modules.lyrics.enabled());
        if (Modules.nowPlaying != null && Modules.nowPlaying.enabled() && platform.inGameFocus()) pl.hammershop.client.core.Music.keys(platform);
        pl.hammershop.client.core.Music.mix(platform, platform.shown() instanceof pl.hammershop.client.screens.GameMenuScreen);
        if (platform.keyPressed(Keys.EMOTES.id) && inWorld && platform.inGameFocus() && Modules.emotes != null && Modules.emotes.enabled()) open(new pl.hammershop.client.screens.EmotesScreen());
        if (platform.keyPressed(Keys.REACTIONS.id) && inWorld && platform.inGameFocus() && pl.hammershop.client.core.Reactions.on()) open(new pl.hammershop.client.screens.ReactionsScreen());
        if (platform.keyPressed(Keys.FRIENDS.id) && platform.inGameFocus()) open(new pl.hammershop.client.screens.FriendsScreen());
        if (platform.keyPressed(Keys.CHAT.id) && inWorld && platform.inGameFocus()) open(new pl.hammershop.client.screens.ChatScreen());
        if (platform.keyPressed(Keys.WAYPOINTS.id) && inWorld && platform.inGameFocus() && Modules.waypoints != null && Modules.waypoints.enabled()) open(new WaypointsScreen());
        if (platform.keyPressed(Keys.MENU.id) && inWorld && platform.inGameFocus()) open(new ModMenuScreen());
        if (platform.keyPressed(Keys.MAP.id) && inWorld && platform.inGameFocus() && Modules.worldMap != null && Modules.worldMap.enabled()) open(new pl.hammershop.client.screens.WorldMapScreen());
        if (platform.keyPressed(Keys.HUD.id)) {
            config.hudVisible = !config.hudVisible;
            config.markDirty();
        }
        if (platform.keyPressed(Keys.STOPWATCH.id)) STATS.stopwatchPress();
        if (platform.keyPressed(Keys.CHUNKS.id) && inWorld && Modules.chunkBorders != null) switchModule(Modules.chunkBorders);
        if (platform.keyPressed(Keys.STREAMER.id) && Modules.streamer != null) switchModule(Modules.streamer);
        if (platform.keyPressed(Keys.PHOTO.id) && inWorld && platform.inGameFocus() && Modules.photo != null && Modules.photo.enabled()) open(new pl.hammershop.client.screens.PhotoScreen());
        if (platform.keyPressed(Keys.REPLAY.id) && inWorld && platform.inGameFocus() && Modules.replay != null && Modules.replay.enabled()) open(new pl.hammershop.client.screens.ReplayScreen(null));
        if (platform.keyPressed(Keys.SESSION.id) && inWorld && platform.inGameFocus() && Modules.summary != null && Modules.summary.enabled()) open(new pl.hammershop.client.screens.SessionScreen());
        if (platform.keyPressed(Keys.TODO.id) && inWorld && platform.inGameFocus() && Modules.todo != null && Modules.todo.enabled()) open(new pl.hammershop.client.screens.TodoScreen());
        if (platform.keyPressed(Keys.TIMER.id) && Modules.timer != null && Modules.timer.enabled()) Modules.timer.press();
        if (sessionCardWaits && platform.shown() instanceof MainMenuScreen menu) {
            sessionCardWaits = false;
            pl.hammershop.client.screens.SessionScreen card = new pl.hammershop.client.screens.SessionScreen();
            card.parent = menu;
            open(card);
        }
        REPLAY.tick(platform);
        PHOTO.tick(platform, Modules.photo != null ? Modules.photo.filterIndex() : 0);
        if (platform.shown() instanceof pl.hammershop.client.screens.SessionScreen card) card.tick(platform);
        String world = inWorld ? g.worldKey() : "";
        if (!world.equals(lastWorld)) {
            lastWorld = world;
            if (!world.isEmpty()) serverProfile(world);
        }
        Modules.tick();
        if (++ticks % 100 == 0) {
            config.saveIfDirty();
            Waypoints.save();
            pl.hammershop.client.core.Todo.save();
        }
    }

    /** A module switched with its key: on / off, with a short line over the hotbar saying which. */
    private static void switchModule(pl.hammershop.client.module.Module m) {
        m.toggle();
        platform.actionBar(m.name() + ": " + t(m.enabled() ? "on" : "off"));
    }

    /** The 1.7 animations that are on (bits, see Visuals.OldAnimations), 0 when the module is off. */
    public static int oldAnimations() {
        var m = Modules.oldAnimations;
        return m != null && config != null && m.enabled() ? m.mode() : 0;
    }

    /** Item physics (bits, see Visuals.ItemPhysics), 0 when the module is off. */
    public static int itemPhysics() {
        var m = Modules.itemPhysics;
        return m != null && config != null && m.enabled() ? m.mode() : 0;
    }

    /** Hammer+ glint colour (RGB) for this moment, 0 = the game's own. */
    public static int glintColor() {
        var m = Modules.glintColor;
        return m != null && config != null && m.enabled() ? m.tint() : 0;
    }

    /** Motion blur strength step 0–4, -1 when the module is off. */
    public static int motionBlur() {
        var m = Modules.motionBlur;
        return m != null && config != null && m.enabled() ? m.level() : -1;
    }

    /** The Sounds module's volume for this sound, 1 when off. */
    public static float soundVolume(String path, String source) {
        var m = Modules.sounds;
        return m != null && config != null && m.enabled() ? m.volume(path, source) : 1f;
    }

    /** Streamer mode when it is on, else null. */
    public static pl.hammershop.client.module.feature.StreamerMode streamer() {
        var m = Modules.streamer;
        return m != null && config != null && m.enabled() ? m : null;
    }

    /** Streamer mode hides your coordinates (the Hammer HUD and F3). */
    public static boolean streamerCoords() {
        var m = streamer();
        return m != null && m.hideCoords();
    }

    /** Streamer mode hides the server address. */
    public static boolean streamerServer() {
        var m = streamer();
        return m != null && m.hideServer();
    }

    /**
     * The player's own name for Hammer's own screens (the session card): streamer mode swaps the nick for the name picked
     * there, or leaves it out ("") when none was picked – see {@link pl.hammershop.client.module.feature.StreamerMode#ownName}.
     */
    public static String ownName() {
        String nick = platform == null ? "" : platform.game().playerName();
        var m = streamer();
        return pl.hammershop.client.module.feature.StreamerMode.ownName(nick, m != null && m.hideNick(), m == null ? "" : m.pickedAlias());
    }

    /**
     * A world's name for Hammer's own screens (the session card, the to-do list): the single-player world's name or the
     * server's address – „Serwer ukryty” while streamer mode hides the address. `worldKey` as {@link Game#worldKey()}.
     */
    public static String worldLabel(String worldKey) {
        if (worldKey == null || worldKey.isEmpty()) return "";
        if (streamerServer() && !worldKey.startsWith("sp:")) return t("summary.hidden_server");
        return worldKey.equals(namedKey) ? namedAs : pl.hammershop.client.core.Session.worldName(worldKey);
    }

    /** The world played now and the name the player gave it: the key holds only its folder („World”, „Nowy świat (2)”). */
    private static String namedKey;
    private static String namedAs;

    private static void learnName(String worldKey) {
        var book = platform.pauseBook();
        String name = book == null ? "" : book.worldName();
        if (name == null || name.isBlank()) return;
        namedKey = worldKey;
        namedAs = name;
    }

    /** Once for every frame of the game, before it is drawn – the HUD may be drawn less often (other mods do that). */
    public static void frame() {
        if (platform == null || config == null) return;
        if (!platform.game().inWorld()) {
            if (pl.hammershop.client.core.Tuner.running()) pl.hammershop.client.core.Tuner.cancel(platform);
            return;
        }
        try {
            STATS.frame(platform);
            pl.hammershop.client.module.feature.Perf.frame();
            if (Modules.perfStats != null && Modules.perfStats.enabled()) Modules.perfStats.frame();
            if (Modules.fpsGuard != null && Modules.fpsGuard.enabled()) Modules.fpsGuard.frame(platform);
            Benchmark.frame(platform);
            pl.hammershop.client.core.Tuner.frame(platform, STATS.lastFrame);
        } catch (RuntimeException e) {
            problem("Błąd w obsłudze klatki", e);
        }
    }

    /** The frame whose marks are on the screen already ({@link #renderMarks}). */
    private static long marksAt = -1;

    /** What stands at a place in the world – waypoints and pings: it moves with every frame, or it would swim over the picture. */
    private static void marks(Draw d) {
        if (Modules.waypoints != null && Modules.waypoints.enabled()) Waypoints.render(d, platform.game());
        pl.hammershop.client.core.Pings.render(d, platform.game());
    }

    /**
     * The marks alone, before the HUD – where another mod draws the HUD less often than the world (Gnetum: every third frame, at
     * most 60 times a second).
     */
    public static void renderMarks(Gfx g) {
        if (platform == null || config == null || !platform.game().inWorld()) return;
        marksAt = STATS.frames;
        UiScreen over = platform.shown();
        if (!config.hudVisible || over != null && over.hidesHud()) return;
        Draw d = new Draw(g);
        try {
            marks(d);
        } catch (RuntimeException e) {
            d.unwind();
            problem("Znaczniki w świecie nie narysowały się", e);
        }
    }

    /** Draws the HUD modules (and the custom crosshair) over the game. A failure never reaches the game. */
    public static void renderHud(Gfx g) {
        if (platform == null || !platform.game().inWorld()) return;
        Draw d = new Draw(g);
        try {
            if (Modules.worldMap != null && Modules.worldMap.enabled()) Modules.worldMap.frame();
            WelcomeHint.render(d);
            rainDrops(d);
            warningVignettes(d);
            UiScreen over = platform.shown();
            if (config.hudVisible && !(over != null && over.hidesHud())) {
                if (marksAt != STATS.frames) marks(d);
                if (Modules.crosshair != null && Modules.crosshair.enabled() && !(Modules.crosshair.hiddenInThirdPerson() && platform.cameraMode() != 0)) {
                    Modules.crosshair.render(d, g.width() / 2f, g.height() / 2f);
                }
                drawHud(d, false);
            }
            // duo invites and the own reaction's echo: also with the HUD hidden – an invite is not missed
            float sw = d.g.width() / d.scale(), sh = d.g.height() / d.scale();
            pl.hammershop.client.core.Duo.render(d, sw, sh);
            pl.hammershop.client.core.Clips.render(d, sw);
            pl.hammershop.client.core.UpdateNotice.render(d, sw, false);
            pl.hammershop.client.screens.ReplayScreen.hint(d, sw, sh);
            pl.hammershop.client.core.Reactions.renderEcho(d, sw, sh, platform.cameraMode());
            Benchmark.render(d); // on top of the HUD, and also when the HUD is hidden
            afkVeil(d);
        } catch (RuntimeException e) {
            d.unwind();
            problem("HUD nie narysował się", e);
        }
    }

    /** The soft red (few hearts) and amber (hunger) edges of the screen – the warnings' vignettes. */
    private static void warningVignettes(Draw d) {
        Game game = platform.game();
        float sw = d.g.width() / d.scale(), sh = d.g.height() / d.scale();
        float pulse = 0.82f + 0.18f * (float) Math.sin(System.currentTimeMillis() / 260.0);
        float red = Modules.lowHealth != null && Modules.lowHealth.enabled() ? Modules.lowHealth.vignette(game) : 0f;
        if (red > 0) pl.hammershop.client.screens.Vignette.draw(d, sw, sh, 0xFFC81414, red * pulse);
        float amber = Modules.lowFood != null && Modules.lowFood.enabled() ? Modules.lowFood.vignette(game) : 0f;
        if (amber > 0 && red <= 0) pl.hammershop.client.screens.Vignette.draw(d, sw, sh, 0xFFC87814, amber * pulse);
    }

    /** „Tryb AFK”: away from the keyboard the screen dims, with "AFK – 12:34" in the middle. */
    private static void afkVeil(Draw d) {
        var m = Modules.afk;
        if (m == null || !m.enabled() || !m.dims()) return;
        long now = System.currentTimeMillis();
        float a = AFK.fade(now, m.afterMs());
        if (a <= 0) return;
        float sw = d.g.width() / d.scale(), sh = d.g.height() / d.scale();
        pl.hammershop.client.screens.Vignette.afk(d, sw, sh, a, Fmt.clock(AFK.awayFor(now) / 1000), t("afk.title"), t("afk.hint"));
    }

    private static final pl.hammershop.client.screens.RainDrops RAIN_DROPS = new pl.hammershop.client.screens.RainDrops();

    /** „Krople na ekranie”: under the HUD, over the world – also with the HUD hidden, like a lens. */
    private static void rainDrops(Draw d) {
        var m = Modules.rainScreen;
        if (m == null || !m.enabled()) {
            RAIN_DROPS.clear();
            return;
        }
        Game game = platform.game();
        float rain = game.rainOnCamera(), snow = m.snow() ? game.snowOnCamera() : 0f;
        RAIN_DROPS.render(d, d.g.width() / d.scale(), d.g.height() / d.scale(), rain, snow, m.lookUp() ? lookFactor(game.cameraPitch()) : 1f, m.amount());
    }

    /** More drops looking up into the rain (2×), fewer looking down (¼). */
    static float lookFactor(float pitch) {
        float p = Math.max(-90f, Math.min(90f, pitch));
        return p < 0 ? 1f - p / 90f : 1f - 0.75f * p / 90f;
    }

    private static long lastProblem;
    private static int problems;

    /** How many failures of ours were caught so far (the tests expect none). */
    public static int problemCount() {
        return problems;
    }

    /** After a test that breaks something on purpose. */
    public static void forgetProblems() {
        problems = 0;
    }

    /** Logs a failure of ours at most once every ten seconds (a broken frame would repeat it 60 times a second). */
    private static void problem(String what, Throwable e) {
        problems++;
        long now = System.currentTimeMillis();
        if (now - lastProblem < 10_000) return;
        lastProblem = now;
        Log.warn(what, e);
    }

    private static final pl.hammershop.client.module.KeptHud KEPT_HUD = new pl.hammershop.client.module.KeptHud();

    /** A module of the HUD failed while it was drawn. */
    public static void hudProblem(HudModule m, RuntimeException e) {
        problem("Moduł " + m.id + " nie narysował się", e);
    }

    /** All enabled HUD modules at their places; the editor draws them too, with sample content. */
    public static void drawHud(Draw d, boolean editor) {
        boolean smooth = "hammer".equals(config.hudFont);
        Game game = platform.game();
        if (!editor && platform.keepsHud() && pl.hammershop.client.core.BenchPlan.flag("kept")) {
            KEPT_HUD.draw(d, game, platform, smooth);
            return;
        }
        float sw = d.g.width() / d.scale();
        float sh = d.g.height() / d.scale();
        arrangeHud(d, sw, sh, editor);
        for (HudModule m : Modules.HUD) {
            if (!m.enabled()) continue;
            int[] mark = d.mark();
            d.push();
            d.translate(m.left(sw) + (editor ? m.glideX : 0), m.top(sh) + (editor ? m.glideY : 0));
            d.scale(m.size() * (editor ? m.glideS : 1));
            try {
                m.render(new HudCanvas(d, game, platform, editor, smooth));
                d.pop();
            } catch (RuntimeException e) {
                // One broken module must never take the whole HUD (or the game) down.
                d.rewind(mark);
                m.w = 0;
                m.h = 0;
                problem("Moduł " + m.id + " nie narysował się", e);
            }
        }
    }

    /** Gives every module of the stacks its place on a HUD of sw × sh GUI pixels. */
    public static void arrangeHud(Draw d, float sw, float sh, boolean editor) {
        // The game draws its own effect icons in the top-right corner (helpful ones in the first row, harmful below).
        float effects = 0;
        for (Game.Effect e : platform.game().effects()) effects = Math.max(effects, e.beneficial() ? 27 : 53);
        HudLayout.measure(d.g);
        HudLayout.arrange(Modules.HUD, sw, sh, effects, editor);
    }

    /** Draws one of our screens for this frame (mouse in GUI pixels). False = it failed and should be closed. */
    public static boolean renderScreen(UiScreen screen, Gfx g, float mouseX, float mouseY) {
        Ui ui = new Ui(g, screen.state, INPUT, mouseX, mouseY);
        try {
            screen.render(ui);
            // a friend writes while the player is in our main menu or „Menu gry”, where there is no HUD
            if (Modules.friendChat != null && Modules.friendChat.enabled() && (screen instanceof MainMenuScreen || screen instanceof pl.hammershop.client.screens.GameMenuScreen)) Modules.friendChat.overMenu(ui.d, ui.w, screen instanceof MainMenuScreen ? 44 : 10);
            if (screen instanceof MainMenuScreen || screen instanceof pl.hammershop.client.screens.GameMenuScreen) pl.hammershop.client.core.UpdateNotice.render(ui.d, ui.w, true);
            ui.end();
            return true;
        } catch (RuntimeException e) {
            ui.d.unwind();
            problems++;
            Log.warn("Ekran " + screen.getClass().getSimpleName() + " nie narysował się – zamykam go", e);
            // the game's own screen stands in from now on, so the player is never left without a server list or options
            if (screen instanceof pl.hammershop.client.screens.ServersScreen) serversBroken = true;
            if (screen instanceof pl.hammershop.client.screens.OptionsScreen) optionsBroken = true;
            if (screen instanceof pl.hammershop.client.screens.WorldsScreen) worldsBroken = true;
            if (screen instanceof pl.hammershop.client.screens.RealmsScreen) realmsBroken = true;
            if (screen instanceof pl.hammershop.client.screens.GameMenuScreen) pauseScreenBroken = true;
            return false;
        }
    }

    // ───────────── „Kuźnia stylów” ─────────────

    /** There is a „Kuźnia stylów” to open (the panel shows its entry only then). */
    public static boolean styleForge() {
        return Modules.styleForge != null;
    }

    // ───────────── screens ─────────────

    public static void open(UiScreen screen) {
        INPUT.reset();
        platform.show(screen);
    }

    /** „Kuźnia stylów”, over whatever screen of ours is open now (Esc leads back to it). */
    public static void openStyleForge() {
        openStyleForge(null);
    }

    /** … on this thing („crystal”, „hit” …; null = the swords). */
    public static void openStyleForge(String thing) {
        if (Modules.styleForge == null) return;
        pl.hammershop.client.screens.StyleForgeScreen s = thing == null ? new pl.hammershop.client.screens.StyleForgeScreen() : new pl.hammershop.client.screens.StyleForgeScreen(thing);
        s.parent = platform.shown();
        open(s);
    }

    /** Leaves a screen: to its parent, or back to the game / main menu. */
    public static void back(UiScreen screen) {
        config.saveIfDirty();
        Waypoints.save();
        pl.hammershop.client.core.Todo.save();
        INPUT.reset();
        platform.show(screen.parent);
    }

    /** Esc on one of our screens; closes popups first. */
    public static void escape(UiScreen screen) {
        if (!screen.escapeWhileTyping() && screen.state.focusOrPopupClosed()) return;
        if (screen.escape()) back(screen);
    }

    /** The screen that replaces the vanilla title screen, or null when the player turned that off. */
    public static UiScreen mainMenu() {
        if (config == null || !config.customMenu) return null;
        if (!announcedMenu) {
            announcedMenu = true;
            Log.info("Menu główne Hammer otwarte");
        }
        return new MainMenuScreen();
    }

    /** „Wiele graczy” is our own screen: the player has not switched it off and this game version can do it. */
    public static boolean serversScreen() {
        return config != null && config.serversScreen && !serversBroken && platform.supports(pl.hammershop.client.api.Platform.Feature.SERVERS_SCREEN) && platform.servers() != null;
    }

    /** „Jeden gracz” is our own screen: the player has not switched it off and this game version can do it. */
    public static boolean worldsScreen() {
        return config != null && config.worldsScreen && !worldsBroken && platform.supports(pl.hammershop.client.api.Platform.Feature.WORLDS_SCREEN) && platform.worlds() != null;
    }

    /** The Realms list is our own screen: not switched off, this game version can do it, Realms may be used. */
    public static boolean realmsScreen() {
        return config != null && config.realmsScreen && !realmsBroken && platform.supports(pl.hammershop.client.api.Platform.Feature.REALMS_SCREEN)
                && platform.realmsBlocked() == null && platform.realms() != null;
    }

    /** „Realms” on one of our screens: our Realms list, or the game's own Realms screen; Back there comes back to `from`. */
    public static void openRealms(UiScreen from) {
        if (realmsScreen()) open(new pl.hammershop.client.screens.RealmsScreen(from));
        else platform.showVanilla(pl.hammershop.client.api.Platform.Vanilla.REALMS, from);
    }

    /** „Ustawienia gry” is our own screen: the player has not switched it off and this game version can do it. */
    public static boolean optionsScreen() {
        return config != null && config.settingsScreen && !optionsBroken && platform.supports(pl.hammershop.client.api.Platform.Feature.OPTIONS_SCREEN) && platform.options() != null;
    }

    /** The pause menu is our own screen: the player has not switched it off and this game version can do it. */
    public static boolean pauseScreen() {
        return config != null && config.pauseScreen && !pauseScreenBroken && platform.supports(pl.hammershop.client.api.Platform.Feature.PAUSE_SCREEN) && platform.pauseBook() != null;
    }

    /** The game's loading screens are painted over with ours. */
    public static boolean loadingScreens() {
        return config != null && config.loadingScreens && !loadingBroken && platform.supports(pl.hammershop.client.api.Platform.Feature.LOADING_SCREENS);
    }

    /** The game's messages, questions and widgets are drawn in our look. */
    public static boolean gameScreens() {
        return config != null && config.gameScreens && !gameScreensBroken && platform.supports(pl.hammershop.client.api.Platform.Feature.GAME_SCREENS);
    }

    private static boolean gameScreensBroken;
    private static final pl.hammershop.client.screens.DialogScreen DIALOG = new pl.hammershop.client.screens.DialogScreen();

    /** One frame of a message or a question of the game in our look; false when it failed – the game draws its own again until it is closed. */
    public static boolean renderDialog(Gfx g, pl.hammershop.client.screens.DialogScreen.State state, float mouseX, float mouseY) {
        return dressed(() -> DIALOG.render(g, state, mouseX, mouseY));
    }

    /** Draws something of the game's screens in our look (a button, what is behind a menu) behind the same safety net. */
    public static boolean dressed(Runnable draw) {
        if (!gameScreens()) return false;
        try {
            draw.run();
            return true;
        } catch (RuntimeException | LinkageError e) {
            gameScreensBroken = true;
            Log.warn("Ekran gry w stylu Hammer nie narysował się – zostają ekrany gry", e);
            return false;
        }
    }

    private static boolean pauseScreenBroken;
    private static boolean loadingBroken;
    private static final pl.hammershop.client.screens.LoadingScreen LOADING = new pl.hammershop.client.screens.LoadingScreen();

    /** One frame of a loading screen of ours over the game's; false when it failed – then the game's own screens stay until the game is closed. */
    public static boolean renderLoading(Gfx g, pl.hammershop.client.screens.LoadingScreen.State state, float mouseX, float mouseY) {
        if (!loadingScreens()) return false;
        try {
            LOADING.render(g, state, mouseX, mouseY);
            return true;
        } catch (RuntimeException | LinkageError e) {
            loadingBroken = true;
            Log.warn("Ekran ładowania Hammer nie narysował się – zostają ekrany gry", e);
            return false;
        }
    }

    /** One of the two screens failed while drawing: the game's own screen takes over until the game is closed. */
    private static boolean serversBroken;
    private static boolean optionsBroken;
    private static boolean worldsBroken;
    private static boolean realmsBroken;

    private static final PauseOverlay PAUSE = new PauseOverlay();

    /** Extra buttons drawn over the vanilla pause menu. */
    public static void renderPauseOverlay(Gfx g, float mouseX, float mouseY) {
        if (config == null || !pauseOverlay() || pauseBroken) return;
        try {
            PAUSE.render(g, mouseX, mouseY);
        } catch (RuntimeException e) {
            pauseBroken = true; // the vanilla pause menu stays as it is
            Log.warn("Przyciski Hammer w menu pauzy nie narysowały się – wyłączam je do końca gry", e);
        }
    }

    private static boolean pauseBroken;

    private static final pl.hammershop.client.screens.AnvilHelp ANVIL = new pl.hammershop.client.screens.AnvilHelp();
    private static boolean anvilBroken;

    /** „Pomocnik kowadła” beside the open anvil, whose window goes from `left` to `right`. */
    public static void renderAnvil(Gfx g, float left, float right, float mouseX, float mouseY) {
        if (config == null || anvilBroken || Modules.anvil == null || !Modules.anvil.enabled() || !Modules.anvil.plan()) return;
        try {
            ANVIL.render(g, left, right, mouseX, mouseY);
        } catch (RuntimeException e) {
            anvilBroken = true; // the anvil itself stays as it is
            Log.warn("Pomocnik kowadła nie narysował się – wyłączam go do końca gry", e);
        }
    }

    /** A click beside the anvil; true = our plate took it. */
    public static boolean anvilClick(float mouseX, float mouseY) {
        return config != null && !anvilBroken && Modules.anvil != null && Modules.anvil.enabled() && Modules.anvil.plan() && ANVIL.click(mouseX, mouseY);
    }

    /** What this enchantment does („minecraft:mending”), in one line – null when it is not to be written under it. */
    public static String enchantTip(String id, boolean book, boolean shift) {
        if (config == null || Modules.anvil == null || !Modules.anvil.enabled() || !Modules.anvil.tips(book, shift)) return null;
        String key = "enchant." + id.replaceFirst("^minecraft:", "");
        return Lang.has(key) ? Lang.t(key) : null;
    }

    /** Something of ours is on the pause menu: the buttons, or the „Menu pauzy Hammer” panel. */
    private static boolean pauseOverlay() {
        return config.pauseButtons || Modules.pauseMenu != null && Modules.pauseMenu.enabled();
    }

    /** Where a button or switch of ours is on the pause menu ({x, y, w, h} in GUI pixels), null when it is not drawn. */
    public static float[] pauseSpot(String what) {
        return PAUSE.spot(what);
    }

    /** A click on the pause menu; true = one of our buttons took it. */
    public static boolean pauseClick(float mouseX, float mouseY) {
        return config != null && pauseOverlay() && !pauseBroken && PAUSE.click(mouseX, mouseY);
    }

    // ───────────── hooks called from the game (mixins) ─────────────

    public static double fov(double fov) {
        double out = Modules.zoom != null ? Modules.zoom.apply(fov) : fov;
        if (PHOTO.active() && Modules.photo != null) out = Modules.photo.fov.value(); // photo mode's own lens
        else out = pl.hammershop.client.core.Arrival.fov(out);
        lastFov = out;
        return out;
    }

    public static boolean zoomScroll(double amount) {
        return Modules.zoom != null && Modules.zoom.scroll(amount);
    }

    public static void attacked(double distance, int entityId) {
        STATS.attacked(distance, entityId);
        REPLAY.hit(entityId);
    }

    private static double lastFov = 70;

    /** The vertical field of view the world was last drawn with (zoom included) – waypoints are projected with it. */
    public static double lastFov() {
        return lastFov;
    }

    /** Cape of a player (UUID without dashes): the own Hammer+ cape, or another player's from the shop's server; null = none. */
    public static String cape(String uuid, boolean self) {
        return Capes.of(uuid, self);
    }

    /** Wings, halo and hat of a player (UUID without dashes): your own (Hammer+) or another player's from the shop's server; null = none. */
    public static pl.hammershop.client.core.Cosmetics.Look look(String uuid, boolean self) {
        return Capes.look(uuid, self);
    }

    /**
     * The badge in front of a name in the player list (Tab): 0 = none, 1 = the hammer (plays on Hammer Client), 2 = the
     * hammer with a + (with Hammer+). `uuid` is the account id without dashes.
     */
    public static int tabBadge(String uuid, boolean self) {
        return Presence.of(uuid, self);
    }

    /** „Znajomi na kolorowo”: the colour (RGB) of this friend's name on the player list or over their head, -1 for everybody else. */
    public static int friendColor(String account, boolean overHead) {
        var m = Modules.friendColor;
        return m != null && config != null && m.enabled() ? m.of(account, overHead) : -1;
    }

    public static boolean tabPing() {
        return Modules.tabPing != null && Modules.tabPing.enabled();
    }

    /** Draws a player's ping as a number in the tab list (x, y, width = the player's row, like the vanilla icon); false = it failed. */
    public static boolean renderTabPing(Gfx g, int x, int y, int width, int latency) {
        Draw d = new Draw(g);
        try {
            Modules.tabPing.render(g, x, y, width, latency);
            return true;
        } catch (RuntimeException e) {
            d.unwind();
            problem("Ping w Tab nie narysował się", e);
            return false;
        }
    }

    /** "[12:34] " to put in front of a chat message, or null. */
    public static String chatPrefix() {
        return Modules.chat != null && Modules.chat.enabled() ? Modules.chat.prefix() : null;
    }

    /** The time in front of a chat message can be clicked to copy the message. */
    public static boolean chatCopy() {
        return Modules.chat != null && Modules.chat.enabled() && Modules.chat.clickToCopy();
    }

    /** The same message again is shown once, with "(x3)". */
    public static boolean chatStack() {
        return Modules.chat != null && Modules.chat.enabled() && Modules.chat.stackDuplicates();
    }

    /**
     * Where your nick or one of your mention words is written in a message by somebody else ({start, end} pairs) –
     * empty when off or none.
     */
    public static int[] chatMentions(String plain, String self) {
        if (Modules.chat == null || !Modules.chat.enabled() || !Modules.chat.highlightMentions()) return new int[0];
        return pl.hammershop.client.module.feature.ChatTweaks.highlights(plain, self, Modules.chat.mentionWords());
    }

    /** The colour mentions are lit up with (RGB). */
    public static int chatMentionColor() {
        return Modules.chat != null ? Modules.chat.mentionColor() : 0xFFFF55;
    }

    public static boolean chatMentionSound() {
        return Modules.chat != null && Modules.chat.enabled() && Modules.chat.mentionSound();
    }

    /** How many chat messages the game keeps (vanilla: 100). */
    public static int chatHistory(int vanilla) {
        return Modules.chat != null && Modules.chat.enabled() && Modules.chat.longHistory() ? 16384 : vanilla;
    }

    /** How far the fire on your screen is pushed down (0 = vanilla), in the game's overlay units. */
    public static float lowFire() {
        return Modules.overlays != null && Modules.overlays.enabled() ? Modules.overlays.fireOffset() : 0f;
    }

    // ───────────── Visuals (called by the platform's mixins; cheap and never throwing) ─────────────

    /** The block outline colour (ARGB) instead of the game's, or `vanilla` when the module is off. */
    public static int outlineColor(int vanilla) {
        var m = Modules.outline;
        return m != null && config != null && m.enabled() ? m.color() : vanilla;
    }

    public static float outlineWidth(float vanilla) {
        var m = Modules.outline;
        return m != null && config != null && m.enabled() ? m.width(vanilla) : vanilla;
    }

    /** The Chunk borders module when it is on, else null (called while the world is drawn). */
    public static pl.hammershop.client.module.feature.Visuals.ChunkBorders chunkBorders() {
        var m = Modules.chunkBorders;
        return m != null && config != null && m.enabled() ? m : null;
    }

    /** The Niebo module when it is on, else null. */
    public static pl.hammershop.client.module.feature.SkyModule sky() {
        var m = Modules.sky;
        return m != null && config != null && m.enabled() ? m : null;
    }

    /** The landing wave module when it is on, else null. */
    public static pl.hammershop.client.module.feature.Effects.LandingWave landingWave() {
        var m = Modules.landingWave;
        return m != null && config != null && m.enabled() ? m : null;
    }

    /** The ambient particles module when it is on, else null. */
    public static pl.hammershop.client.module.feature.Effects.Ambience ambience() {
        var m = Modules.ambience;
        return m != null && config != null && m.enabled() ? m : null;
    }

    /** The clouds module when it is on, else null. */
    public static pl.hammershop.client.module.feature.World.Clouds clouds() {
        var m = Modules.clouds;
        return m != null && config != null && m.enabled() ? m : null;
    }

    /** The fog module when it is on, else null. */
    public static pl.hammershop.client.module.feature.World.Fog fog() {
        var m = Modules.fog;
        return m != null && config != null && m.enabled() ? m : null;
    }

    /** The sky effects module (shooting stars, rainbow, aurora) when it is on, else null. */
    public static pl.hammershop.client.module.feature.World.SkyEffects skyEffects() {
        var m = Modules.skyEffects;
        return m != null && config != null && m.enabled() ? m : null;
    }

    /** The breath in the frost module when it is on, else null. */
    public static pl.hammershop.client.module.feature.World.Breath breath() {
        var m = Modules.breath;
        return m != null && config != null && m.enabled() ? m : null;
    }

    /** „Mokry świat” when it is on, else null. */
    public static pl.hammershop.client.module.feature.World.WetWorld wetWorld() {
        var m = Modules.wetWorld;
        return m != null && config != null && m.enabled() ? m : null;
    }

    /** The footprints module when it is on, else null. */
    public static pl.hammershop.client.module.feature.World.Footprints footprints() {
        var m = Modules.footprints;
        return m != null && config != null && m.enabled() ? m : null;
    }

    /** The block animations module when it is on, else null. */
    public static pl.hammershop.client.module.feature.Effects.BlockAnimations blockAnimations() {
        var m = Modules.blockAnimations;
        return m != null && config != null && m.enabled() ? m : null;
    }

    /** „Licznik TNT” when it is on, else null. */
    public static pl.hammershop.client.module.feature.TntTimer tntTimer() {
        var m = Modules.tntTimer;
        return m != null && config != null && m.enabled() ? m : null;
    }

    /** The Hitboxes module when it is on (the platform draws the boxes), else null. */
    public static pl.hammershop.client.module.feature.Visuals.Hitboxes hitboxes() {
        var m = Modules.hitboxes;
        return m != null && config != null && m.enabled() ? m : null;
    }

    /** The hit tint the overlay texture should hold (ARGB), or `vanilla` when the module is off. */
    public static int hitTint(int vanilla) {
        var m = Modules.hitColor;
        return m != null && config != null && m.enabled() ? m.tint() : vanilla;
    }

    /** The style („Kuźnia stylów”) a thing wears – „sword”, „crystal” … – or null for as in the game. Asked while drawing: cheap. */
    public static pl.hammershop.client.core.Styles208.Spec style(String thing) {
        var m = Modules.styleForge;
        return m == null || config == null || thing == null ? null : m.spec(thing);
    }

    /** {scale, sideways, up} for a first-person hand, or null to leave it as the game draws it. */
    public static float[] hand(boolean mainHand) {
        var m = Modules.hands;
        return m != null && config != null && m.enabled() ? m.transform(mainHand) : null;
    }

    /** Whether one particle of this kind (Visuals.Particles.EXPLOSION …) is shown. */
    public static boolean particle(String kind) {
        var m = Modules.particles;
        if (config == null) return true;
        if (m != null && m.enabled() && !m.keep(kind)) return false;
        if (Modules.fpsGuard != null && !Modules.fpsGuard.keepParticle()) return false;
        var turbo = Modules.turbo;
        return turbo == null || !turbo.enabled() || turbo.keepParticle();
    }

    /** The computer has only the graphics card inside its processor – also as long as nobody knows (the game has just started: nothing heavier goes on then). */
    public static boolean cardInside() {
        return config == null || config.cardInside;
    }

    // ── „Wydajność” (module/feature/Perf): what is left undrawn on the player's own screen – one block ──

    /** Cheap first questions for the platform, asked for every entity / block entity of every frame. */
    public static boolean limitsEntities() {
        var m = Modules.entityLimit;
        return m != null && config != null && (m.enabled() || Modules.fpsGuard != null && Modules.fpsGuard.limits());
    }

    public static boolean limitsBlocks() {
        var m = Modules.blockLimit;
        return m != null && config != null && (m.enabled() || Modules.fpsGuard != null && Modules.fpsGuard.limits());
    }

    /** The entity with this id, of this kind (Perf.ITEM …), this far from the camera (squared), is not drawn in this frame. */
    public static boolean hideEntity(int kind, double distSq, int id) {
        var m = Modules.entityLimit;
        if (m == null || config == null || kind < 0 || !(m.enabled() && m.hides(kind, distSq) || Modules.fpsGuard != null && Modules.fpsGuard.hides(kind, distSq))) return false;
        pl.hammershop.client.module.feature.Perf.hidEntity(id);
        return true;
    }

    /** A block entity of this kind (Perf.CHEST …) at this block is not drawn in this frame. */
    public static boolean hideBlockEntity(int kind, double x, double y, double z) {
        var m = Modules.blockLimit;
        if (m == null || config == null || kind < 0) return false;
        Game g = platform.game();
        double dx = x - g.cameraX();
        double dy = y - g.cameraY();
        double dz = z - g.cameraZ();
        double distSq = dx * dx + dy * dy + dz * dz;
        if (!(m.enabled() && m.hides(kind, distSq) || Modules.fpsGuard != null && Modules.fpsGuard.hidesBlock(distSq))) return false;
        pl.hammershop.client.module.feature.Perf.hidBlock((int) Math.floor(x), (int) Math.floor(y), (int) Math.floor(z));
        return true;
    }

    /** The name tag of a player (or another living thing) this far from the camera (squared) is not drawn. */
    public static boolean hideName(boolean player, double distSq) {
        var m = Modules.nameLimit;
        return m != null && config != null && m.enabled() && m.hides(player, distSq);
    }

    /** „Strażnik FPS”: what the fog's distance is multiplied with, for a view of so many blocks (1 = as it is). */
    public static float guardFog(float view) {
        return config == null || Modules.fpsGuard == null ? 1f : Modules.fpsGuard.fogScale(view);
    }

    /** Can the world be drawn in another size than the window's right now (a shader pack has pictures of its own)? */
    public static boolean scalesWorld() {
        return Modules.worldSize != null && platform != null && platform.scalesWorld();
    }

    /** How large the world is drawn, 1 = pixel for pixel (asked with every frame): „Rozdzielczość świata” and what the FPS guard takes of it. */
    public static float worldScale() {
        if (config == null || Modules.worldSize == null) return 1f;
        float scale = Modules.worldSize.scale();
        if (photo().active()) return Math.max(1f, scale); // (a photo is never made of fewer pixels)
        if (Modules.fpsGuard != null) scale *= Modules.fpsGuard.worldScale();
        return Math.max(0.5f, Math.min(2f, Math.round(scale * 50) / 50f));
    }

    /** How sharp the world's edges are made when it is drawn smaller, 0–1. */
    public static float worldSharpness() {
        return Modules.worldSize == null ? 1f : Modules.worldSize.sharpness();
    }

    /**
     * Our own looks are drawn in their light form: a light graphics preset of the launcher, „Tryb turbo”, the launcher's weak
     * mode – or „Strażnik FPS” needs the frames right now.
     */
    public static boolean strained() {
        if (config == null) return false;
        return config.turbo || "low".equals(config.graphics) || "fps".equals(config.graphics) || Modules.turbo != null && Modules.turbo.enabled() || Modules.fpsGuard != null && Modules.fpsGuard.lightEffects();
    }

    /** The player is away („Tryb AFK”): fewer frames are meant. */
    public static boolean away() {
        var m = Modules.afk;
        return m != null && m.enabled() && AFK.fade(System.currentTimeMillis(), m.afterMs()) > 0;
    }

    /** Block textures stand still: „Bez animacji tekstur”, or „Tryb turbo” with that switch. */
    public static boolean freezeTextures() {
        if (config == null) return false;
        var m = Modules.noAnimations;
        if (m != null && m.enabled()) return true;
        var turbo = Modules.turbo;
        return turbo != null && turbo.enabled() && turbo.freezesTextures();
    }

    /**
     * The own name tag is drawn in third person: „Mój nick pod F5” is on – that one switch and nothing else (a title over the
     * head brings no name along). Never while streamer mode hides the nick.
     */
    public static boolean ownNameTag() {
        if (config == null || !config.hudVisible) return false;
        var streamer = streamer();
        if (streamer != null && streamer.hideNick()) return false;
        var m = Modules.ownName;
        return m != null && m.enabled();
    }

    /** „Mniej FPS w tle” is on: behind another window its number counts. */
    public static boolean limitsBehind() {
        var m = Modules.backgroundFps;
        return m != null && config != null && m.enabled();
    }

    /** The frame limit while the window is (not) the active one – lower in the background when the module is on. */
    public static int framerateLimit(int vanilla, boolean focused) {
        if (Benchmark.running()) return vanilla; // (an FPS test measures the game, not our own brakes)
        var m = Modules.backgroundFps;
        int limit = m != null && config != null && m.enabled() ? m.limit(vanilla, focused) : vanilla;
        var menu = Modules.menuFps;
        if (menu != null && config != null && menu.enabled()) limit = menu.limit(limit, platform.game().menuOpen());
        var afk = Modules.afk;
        return afk != null && config != null && afk.enabled() ? afk.limit(limit) : limit;
    }

    /** The player pressed a key or a mouse button, turned the wheel or moved the mouse („Tryb AFK” counts from here). */
    public static void activity() {
        AFK.input(System.currentTimeMillis());
    }

    /** The player placed (true) or broke (false) a block – the session's counters. */
    public static void blockChanged(boolean placed) {
        if (placed) SESSION.placed();
        else SESSION.broke();
    }

    /** The player picked up this many items from the ground. */
    public static void pickedUp(int items) {
        if (Modules.pickups != null) Modules.pickups.picked(System.currentTimeMillis());
        SESSION.picked(items);
    }

    /**
     * A chat message the player is about to send. True = it was for us and must not be sent: „Kalkulator w czacie”
     * answers "=64*9+3" in the player's own chat. Anything after "=" that is no sum goes to the chat as usual.
     */
    public static boolean ownChat(String message) {
        var m = Modules.calculator;
        if (platform == null || config == null || m == null || !m.enabled() || message == null || !message.startsWith("=")) return false;
        String answer = pl.hammershop.client.core.Calc.answer(message.substring(1));
        if (answer == null) return false;
        platform.localChat(answer);
        return true;
    }

    /** The third-person camera's distance from the player: photo mode's own, else the game's. */
    public static float cameraDistance(float vanilla) {
        if (REPLAY.active()) return REPLAY.distance();
        return PHOTO.active() && Modules.photo != null ? Modules.photo.distance.value() : pl.hammershop.client.core.Arrival.cameraDistance(vanilla);
    }

    /** The point the third-person camera goes round, axis 0 … 2: in a replay where the figure was, else the game's own. */
    public static double cameraAt(int axis, double vanilla) {
        return REPLAY.active() ? REPLAY.focus(axis) : vanilla;
    }

    /** The camera's tilt to the side in radians (0 = the game's level horizon): photo mode's. */
    public static float cameraRoll(float vanilla) {
        return PHOTO.active() ? (float) Math.toRadians(PHOTO.roll()) : vanilla;
    }

    private static final pl.hammershop.client.screens.ChatTabsOverlay CHAT_TABS = new pl.hammershop.client.screens.ChatTabsOverlay();
    private static boolean chatTabsBroken;

    /** The tabs above the chat input are on. */
    public static boolean chatTabs() {
        var m = Modules.chat;
        return m != null && config != null && m.enabled() && m.tabs() && !chatTabsBroken;
    }

    public static void renderChatTabs(Gfx g, float mouseX, float mouseY) {
        if (!chatTabs()) return;
        try {
            CHAT_TABS.render(g, mouseX, mouseY);
        } catch (RuntimeException e) {
            chatTabsBroken = true;
            CHAT_TABS.reset();
            Log.warn("Zakładki czatu nie narysowały się – wyłączam je do końca gry", e);
        }
    }

    /** A click on the open chat: -1 = not on a tab, 0 = the tab that is on, 1 = another tab (filter the chat again). */
    public static int chatTabClick(float mouseX, float mouseY) {
        return chatTabs() ? CHAT_TABS.click(mouseX, mouseY) : -1;
    }

    /** A tab other than "everything" is chosen. */
    public static boolean chatFiltered() {
        return CHAT_TABS.tab() != pl.hammershop.client.screens.ChatTabsOverlay.ALL;
    }

    public static void chatTabReset() {
        CHAT_TABS.reset();
    }

    /** The chat shows this message under the chosen tab. */
    public static boolean chatShows(String plain, String self, java.util.Collection<String> players) {
        if (!chatFiltered()) return true;
        return CHAT_TABS.shows(pl.hammershop.client.screens.ChatTabsOverlay.kind(plain, self, players));
    }

    private static String lastWorld = "";
    /** The profile that was on before a server's own profile turned on by itself; it comes back on other servers. */
    private static String profileBefore;

    /** The player chose a profile: its modules, layout and settings from now on. */
    public static void switchProfile(String key) {
        profileBefore = null; // the player's own choice stays
        useProfile(key);
    }

    private static void useProfile(String key) {
        if (config == null || !config.profiles.containsKey(key)) return;
        for (pl.hammershop.client.module.Module m : Modules.ALL) if (m.enabled()) m.onDisable();
        config.profile = key;
        config.markDirty();
        Modules.apply(true);
    }

    /** Joined a world: a server with its own profile turns it on; elsewhere the profile from before comes back. */
    private static void serverProfile(String world) {
        String want = config.profileFor(world);
        if (want != null) {
            if (want.equals(config.profile)) return;
            if (profileBefore == null) profileBefore = config.profile;
            useProfile(want);
            platform.localChat(t("profile.auto", config.active().name));
        } else if (profileBefore != null) {
            String back = profileBefore;
            profileBefore = null;
            if (config.profiles.containsKey(back) && !back.equals(config.profile)) {
                useProfile(back);
                platform.localChat(t("profile.back", config.active().name));
            }
        }
    }

    /** Coordinates in chat can be clicked to become a waypoint. */
    public static boolean chatWaypoints() {
        var m = Modules.waypoints;
        return m != null && config != null && m.enabled() && m.chatLinks();
    }

    /**
     * A command the client runs itself instead of sending it to the server – a click on coordinates in chat adds them
     * as a waypoint. True = it was ours (do not send it).
     */
    public static boolean localCommand(String command) {
        if (pl.hammershop.client.core.ScreenshotShare.command(platform, command)) return true;
        String[] f = pl.hammershop.client.core.Friends.parse(command);
        if (f != null) {
            if (platform == null) return true;
            if (f[0].equals("join")) {
                pl.hammershop.client.core.Friends.act("dismiss", f[1]);
                platform.joinServer(f[2]);
            } else open(new pl.hammershop.client.screens.FriendsScreen());
            return true;
        }
        String[] p = pl.hammershop.client.core.ChatWaypoints.parse(command);
        if (p == null) return false;
        if (platform == null || config == null) return true;
        Game g = platform.game();
        String key = g.worldKey();
        if (key.isEmpty()) return true;
        Waypoints.Point w = new Waypoints.Point();
        w.x = Integer.parseInt(p[0]);
        w.y = Integer.parseInt(p[1]);
        w.z = Integer.parseInt(p[2]);
        w.dim = p[3].equals("-") ? g.dimension() : p[3];
        w.name = p[4].isEmpty() ? t("waypoints.from_chat") : p[4];
        for (Waypoints.Point o : Waypoints.of(key)) {
            if (o.x == w.x && o.y == w.y && o.z == w.z && o.dim.equals(w.dim)) {
                platform.localChat(t("waypoints.chat_have", o.name));
                return true;
            }
        }
        if (!Waypoints.add(key, w)) {
            platform.localChat(t("waypoints.chat_full", Waypoints.LIMIT));
            return true;
        }
        Waypoints.save();
        platform.localChat(t("waypoints.chat_added", w.name, platform.keyName(pl.hammershop.client.api.Keys.WAYPOINTS.id)));
        return true;
    }

    /** The shulker box preview in tooltips is on. */
    public static boolean shulkerPreview() {
        var m = Modules.itemPreview;
        return m != null && config != null && m.shulkers();
    }

    /** The colour (RGB) behind a shulker box's slots, for dye id `dye` (-1 = undyed). */
    public static int shulkerColor(int dye) {
        var m = Modules.itemPreview;
        return m == null ? 0 : m.boxColor(dye);
    }

    /** The map picture in tooltips is on. */
    public static boolean mapPreview() {
        var m = Modules.itemPreview;
        return m != null && config != null && m.maps();
    }

    public static boolean hidePumpkin() {
        return Modules.overlays != null && Modules.overlays.enabled() && Modules.overlays.noPumpkin();
    }

    public static boolean hideVignette() {
        return Modules.overlays != null && Modules.overlays.enabled() && Modules.overlays.noVignette();
    }

    public static void timePacket() {
        STATS.timePacket();
    }

    public static boolean hideVanillaCrosshair() {
        return config != null && config.hudVisible && Modules.crosshair != null && Modules.crosshair.enabled();
    }

    /** Client-side time of day, or `real` when the time changer is off. */
    public static long dayTime(long real) {
        return Modules.timeChanger != null && Modules.timeChanger.enabled() ? Modules.timeChanger.time() : real;
    }

    /** The weather module when it is on, else null. */
    public static pl.hammershop.client.module.feature.Tweaks.Weather weather() {
        return Modules.weather != null && Modules.weather.enabled() ? Modules.weather : null;
    }

    /** The camera looks somewhere else than the player: freelook, or photo mode circling them. */
    public static boolean freelook() {
        return PHOTO.active() || REPLAY.active() || Modules.freelook != null && Modules.freelook.active();
    }

    /** Where the camera looks: freelook's and photo mode's own way, else the player's – with the flight of an entrance round it. */
    public static float cameraYaw(float yaw) {
        return freelook() ? freelookYaw() : pl.hammershop.client.core.Arrival.yaw(yaw);
    }

    public static float cameraPitch(float pitch) {
        return freelook() ? freelookPitch() : pl.hammershop.client.core.Arrival.pitch(pitch);
    }

    public static void freelookTurn(double dx, double dy) {
        if (PHOTO.active() || REPLAY.active()) return; // photo mode turns with a drag on its own screen
        if (Modules.freelook != null) Modules.freelook.turn(dx, dy);
    }

    public static float freelookYaw() {
        return REPLAY.active() ? REPLAY.yaw() : PHOTO.active() ? PHOTO.yaw() : Modules.freelook.yaw();
    }

    public static float freelookPitch() {
        return REPLAY.active() ? REPLAY.pitch() : PHOTO.active() ? PHOTO.pitch() : Modules.freelook.pitch();
    }

    public static void shutdown() {
        if (config != null) config.save();
        Waypoints.save();
        pl.hammershop.client.core.Todo.save();
        pl.hammershop.client.core.WorldMap.shutdown();
    }
}
