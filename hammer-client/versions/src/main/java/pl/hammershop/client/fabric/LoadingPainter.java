package pl.hammershop.client.fabric;

import net.minecraft.ChatFormatting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.screens.ConnectScreen;
import net.minecraft.client.gui.screens.LevelLoadingScreen;
import net.minecraft.client.gui.screens.ProgressScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.network.chat.Component;
import net.minecraft.util.Util;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.fabric.mixin.ConnectScreenAccessor;
import pl.hammershop.client.fabric.mixin.LevelLoadingAccessor;
import pl.hammershop.client.fabric.mixin.ProgressScreenAccessor;
import pl.hammershop.client.screens.LoadingScreen;
import pl.hammershop.client.screens.LoadingScreen.Kind;
import pl.hammershop.client.screens.LoadingScreen.State;

/**
 * What the game's loading screens know, handed to ours ({@link LoadingScreen}). The game's screen stays the one that is
 * open: it loads, closes itself, takes the click on „Cancel” – and is painted over at the end of its own drawing. When
 * ours cannot be drawn (once), the game's screens are simply seen again until the game is closed.
 */
public final class LoadingPainter {
    private static final State STATE = new State();
    /** The server being joined, until another one is. */
    private static ServerData server;

    private LoadingPainter() {
    }

    /** Ours are painted: switched on, this game version can do it and nothing went wrong so far. */
    public static boolean on() {
        return FabricPlatform.ok() && Hammer.loadingScreens();
    }

    public static void joining(ServerData to) {
        server = to;
    }

    /** The server being joined or played on, null when there was none yet. */
    static ServerData server() {
        ServerData now = Minecraft.getInstance().getCurrentServer();
        return now != null ? now : server;
    }

    /** Its name – an address typed by hand has only the game's „Minecraft Server” for one: the address says more. */
    static String serverName(ServerData to) {
        String name = to.name == null ? "" : strip(to.name);
        return name.isEmpty() || name.equals(net.minecraft.client.resources.language.I18n.get("selectServer.defaultName")) ? strip(String.valueOf(to.ip)) : name;
    }

    /** The colour under the game's start screen: ours, so nothing flashes while it fades. */
    public static int ground(int brand) {
        return on() ? LoadingScreen.GROUND : brand;
    }

    static boolean visible(AbstractWidget widget) {
        //#if MC >= 26.4
        return widget.isVisible();
        //#else
        return widget.visible;
        //#endif
    }

    private static String words(Component text) {
        String plain = text == null ? null : ChatFormatting.stripFormatting(text.getString());
        return plain == null ? "" : plain.strip();
    }

    private static boolean draw(GuiGraphicsExtractor g, State s) {
        Minecraft mc = Minecraft.getInstance();
        FabricPlatform.GFX.begin(g);
        GlassBlur.loading = true;
        try {
            return Hammer.renderLoading(FabricPlatform.GFX, s, FabricPlatform.mouseX(mc), FabricPlatform.mouseY(mc));
        } finally {
            GlassBlur.loading = false;
            FabricPlatform.GFX.end();
        }
    }

    /**
     * Until 1.21.5 the flat screens have depth: the game's letters lie a little in front of the screen they are on (and items
     * and tooltips far in front), so whatever is drawn flat after them stays behind them. Ours goes well above.
     */
    private static void lift(GuiGraphicsExtractor g, float by) {
        //#if MC < 1.21.6
        //#if MC >= 1.20
        g.flush();
        g.pose().pushPose();
        g.pose().translate(0f, 0f, by);
        //#else
        g.pushPose();
        g.translate(0f, 0f, by);
        //#endif
        //#endif
    }

    private static void lower(GuiGraphicsExtractor g) {
        //#if MC < 1.21.6
        //#if MC >= 1.20
        g.flush();
        g.pose().popPose();
        //#else
        g.popPose();
        //#endif
        //#endif
    }

    /** Ours is painted over the whole of this screen. */
    static boolean covers(Screen screen) {
        if (!on()) return false;
        if (screen instanceof ProgressScreen job) return !((ProgressScreenAccessor) job).isHammerStopped();
        //#if MC < 1.21.9
        if (screen instanceof net.minecraft.client.gui.screens.ReceivingLevelScreen) return true;
        //#endif
        return screen instanceof LevelLoadingScreen || screen instanceof ConnectScreen || screen instanceof net.minecraft.client.gui.screens.GenericMessageScreen;
    }

    /** One of the game's loading screens has just been drawn: ours over it. */
    public static void paint(GuiGraphicsExtractor g, Screen screen) {
        if (!on()) return;
        lift(g, 400f);
        try {
            over(g, screen);
        } finally {
            lower(g);
        }
    }

    /** How large one chunk of the map is: older games load 45 × 45 of them, that map would push the bar away. */
    private static int cell(Minecraft mc, int side) {
        return side * 2 > mc.getWindow().getGuiScaledHeight() * 0.3f ? 1 : 2;
    }

    private static void over(GuiGraphicsExtractor g, Screen screen) {
        Minecraft mc = Minecraft.getInstance();
        State s = STATE;
        if (screen instanceof LevelLoadingScreen loading) {
            boolean own = mc.getSingleplayerServer() != null;
            s.clear(own ? Kind.WORLD : Kind.TERRAIN);
            if (own) s.title = worldName(mc);
            LevelLoadingAccessor a = (LevelLoadingAccessor) loading;
            //#if MC >= 1.21.9
            net.minecraft.client.multiplayer.LevelLoadTracker tracker = a.getHammerTracker();
            if (tracker.hasProgress()) s.progress = tracker.serverProgress();
            net.minecraft.server.level.progress.ChunkLoadStatusView chunks = tracker.statusView();
            // the map comes with its first chunk: an empty black square says nothing
            boolean map = chunks != null && chunks.get(chunks.radius(), chunks.radius()) != null;
            int side = chunks == null ? 0 : chunks.radius() * 2 + 1;
            int cell = cell(mc, side);
            if (map) s.map = side * cell;
            if (draw(g, s) && map) {
                int x = Math.round(s.mapX), y = Math.round(s.mapY);
                //#if MC >= 26.4
                LevelLoadingScreen.extractChunksForRendering(g, x, y, cell, 0, chunks, false);
                //#elif MC >= 26.1
                LevelLoadingScreen.extractChunksForRendering(g, x, y, cell, 0, chunks);
                //#else
                LevelLoadingScreen.renderChunks(g, x, y, cell, 0, chunks);
                //#endif
            }
            //#else
            net.minecraft.server.level.progress.StoringChunkProgressListener chunks = a.getHammerListener();
            s.progress = Math.max(0, Math.min(100, chunks.getProgress())) / 100f;
            int side = chunks.getDiameter();
            boolean map = chunks.getStatus(side / 2, side / 2) != null;
            int cell = cell(mc, side);
            if (map) s.map = side * cell;
            if (draw(g, s) && map) LevelLoadingScreen.renderChunks(g, chunks, Math.round(s.mapX), Math.round(s.mapY), cell, 0);
            //#endif
            return;
        }
        if (screen instanceof ConnectScreen connect) {
            s.clear(Kind.SERVER);
            ServerData to = server != null ? server : mc.getCurrentServer();
            if (Hammer.streamerServer()) s.title = Hammer.t("summary.hidden_server");
            else if (to != null) s.title = serverName(to);
            s.detail = words(((ConnectScreenAccessor) connect).getHammerStatus());
            for (Object child : connect.children()) {
                if (!(child instanceof AbstractWidget button) || !visible(button)) continue;
                //#if MC >= 1.19.3
                s.cancel = new float[] {button.getX(), button.getY(), button.getWidth(), button.getHeight()};
                //#else
                s.cancel = new float[] {button.x, button.y, button.getWidth(), button.getHeight()};
                //#endif
                s.cancelLabel = words(button.getMessage());
                break;
            }
        } else if (screen instanceof ProgressScreen job) {
            ProgressScreenAccessor a = (ProgressScreenAccessor) job;
            if (a.isHammerStopped()) return; // it closes itself now
            s.clear(Kind.MESSAGE);
            s.title = words(a.getHammerHeader());
            s.detail = words(a.getHammerStage());
            if (a.getHammerProgress() > 0) s.progress = Math.min(100, a.getHammerProgress()) / 100f;
        //#if MC < 1.21.9
        } else if (screen instanceof net.minecraft.client.gui.screens.ReceivingLevelScreen) {
            s.clear(Kind.TERRAIN);
        //#endif
        } else {
            s.clear(Kind.MESSAGE);
            s.title = words(screen.getTitle());
        }
        draw(g, s);
    }

    private static String strip(String text) {
        String plain = ChatFormatting.stripFormatting(text);
        return plain == null ? "" : plain.strip();
    }

    static String worldName(Minecraft mc) {
        try {
            return mc.getSingleplayerServer() == null ? "" : strip(mc.getSingleplayerServer().getWorldData().getLevelName());
        } catch (RuntimeException e) {
            return ""; // the world is not that far yet
        }
    }

    /** The game's loading picture is there and still loads (false: everything is ready, it only fades away). */
    private static boolean working;
    private static long lastFrame;
    /** While the game reads its resources a frame every 33 ms is enough … */
    private static final long FRAME = 33_000_000L;

    /**
     * … and the time between two frames goes to the loading. The game reads its resources on other threads, but every one of
     * the hundred steps ends on this one – and there it waited until the next frame was drawn, which is up to 1/60 s each time.
     * Here the steps are taken as they come in, until the next frame is due.
     */
    public static void pace(Minecraft mc) {
        boolean now = working && on();
        working = false; // (said again by the next frame of the picture)
        long time = System.nanoTime();
        if (!now) {
            lastFrame = time;
            return;
        }
        long due = lastFrame + FRAME;
        if (time < due) ((pl.hammershop.client.fabric.mixin.EventLoopInvoker) mc).hammer$block(() -> System.nanoTime() >= due);
        lastFrame = System.nanoTime();
    }

    private static long fadeSeen, fadeReal;

    /**
     * Once all is loaded the game keeps its picture for two more seconds – one the full bar, one the fading – and takes no
     * click until it is gone. The same two seconds run by in under one here: the time the fading began, moved back a little
     * more with every frame.
     */
    public static long quicker(long began, float times) {
        if (began <= -1L || !on()) return began;
        if (began != fadeSeen) fadeReal = began;
        long now = Util.getMillis();
        fadeSeen = Math.min(began, now - (long) ((now - fadeReal) * times));
        return fadeSeen;
    }

    /**
     * The game's start screen (fadeIn false) or the one while resource packs load has just been drawn. Its times: it
     * comes in half a second, and once all is loaded its bar goes for a second, then its ground fades for another.
     */
    public static void overlay(GuiGraphicsExtractor g, boolean fadeIn, float progress, long fadeInStart, long fadeOutStart) {
        if (!on()) return;
        working = fadeOutStart <= -1L;
        long now = Util.getMillis();
        float out = fadeOutStart > -1L ? (now - fadeOutStart) / 1000f : -1f;
        if (out >= 1f) return; // only the ground is left, the screen underneath shows through it
        float veil = 0f;
        if (out >= 0f) {
            veil = (out - 0.45f) / 0.5f; // the full bar is seen for a moment, then the picture goes dark
            progress = 1f;
        } else if (fadeIn) {
            float in = fadeInStart > -1L ? (now - fadeInStart) / 500f : -1f;
            if (in < 1f) return; // the ground is still coming
            veil = 1f - (in - 1f) / 0.6f;
        }
        STATE.clear(fadeIn ? Kind.RELOAD : Kind.START);
        STATE.progress = Math.max(0f, Math.min(1f, progress));
        STATE.veil = Math.max(0f, Math.min(1f, veil));
        lift(g, 700f);
        try {
            draw(g, STATE);
        } finally {
            lower(g);
        }
    }
}
