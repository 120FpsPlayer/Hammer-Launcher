package pl.hammershop.client.fabric;

import net.minecraft.ChatFormatting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractButton;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Checkbox;
import net.minecraft.client.gui.screens.AlertScreen;
import net.minecraft.client.gui.screens.BackupConfirmScreen;
import net.minecraft.client.gui.screens.ConfirmLinkScreen;
import net.minecraft.client.gui.screens.ConfirmScreen;
import net.minecraft.client.gui.screens.DeathScreen;
import net.minecraft.client.gui.screens.DisconnectedScreen;
import net.minecraft.client.gui.screens.ErrorScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.Style;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.fabric.mixin.AlertAccessor;
import pl.hammershop.client.fabric.mixin.BackupAccessor;
import pl.hammershop.client.fabric.mixin.ConfirmAccessor;
import pl.hammershop.client.fabric.mixin.DeathAccessor;
import pl.hammershop.client.fabric.mixin.DisconnectedAccessor;
import pl.hammershop.client.fabric.mixin.ErrorAccessor;
import pl.hammershop.client.screens.DialogScreen;
import pl.hammershop.client.screens.DialogScreen.Choice;
import pl.hammershop.client.screens.DialogScreen.Kind;
import pl.hammershop.client.screens.DialogScreen.State;
import pl.hammershop.client.screens.GameWidgets;

import java.util.ArrayList;
import java.util.List;

/**
 * The game's own screens in our look: its messages and questions as a whole ({@link DialogScreen}), of every other screen the
 * buttons, sliders, tick boxes, tabs and what stands behind them ({@link GameWidgets}). The screen of the game stays open and
 * does its work – here is only read what it says, and drawn. Switched off in the panel's settings („Wszystkie menu gry Hammer”),
 * and by itself when something cannot be drawn.
 */
public final class GameDress {
    private static final State STATE = new State();
    /** What the widget being drawn right now is drawn on – newer games hand its words over without it. */
    private static GuiGraphicsExtractor canvas;

    private GameDress() {
    }

    public static boolean on() {
        return FabricPlatform.ok() && Hammer.gameScreens();
    }

    // ───────────── a frame of ours inside the game's ─────────────

    private static boolean draw(GuiGraphicsExtractor g, Runnable what) {
        //#if MC >= 1.20 && MC < 1.21.6
        g.flush(); // what the game has drawn so far goes first
        //#endif
        FabricPlatform.GFX.begin(g);
        try {
            return Hammer.dressed(what);
        } finally {
            FabricPlatform.GFX.end();
        }
    }

    private static float x(AbstractWidget w) {
        //#if MC >= 1.19.3
        return w.getX();
        //#else
        return w.x;
        //#endif
    }

    private static float y(AbstractWidget w) {
        //#if MC >= 1.19.3
        return w.getY();
        //#else
        return w.y;
        //#endif
    }

    private static boolean active(AbstractWidget w) {
        //#if MC >= 26.4
        return w.isActive();
        //#else
        return w.active;
        //#endif
    }

    private static boolean hot(AbstractWidget w) {
        //#if MC >= 26.4
        return w.isHighlighted();
        //#elif MC >= 1.18
        return w.isHoveredOrFocused();
        //#else
        return w.isHovered();
        //#endif
    }

    /** The words when they are all in one colour (-1 = the usual one), null when the game has to write them itself. */
    private static int[] colour(Component text) {
        int[] rgb = {-2};
        //#if MC >= 26.4
        boolean one = text.<Boolean>visitUnbounded((style, piece) -> {
        //#else
        boolean one = text.<Boolean>visit((style, piece) -> {
        //#endif
            if (piece.isEmpty()) return java.util.Optional.empty();
            int c = style.getColor() == null ? -1 : style.getColor().getValue() & 0xFFFFFF;
            if (rgb[0] == -2) rgb[0] = c;
            return rgb[0] == c && !style.isObfuscated() && !style.isUnderlined() && !style.isStrikethrough() ? java.util.Optional.empty() : java.util.Optional.of(true);
        }, Style.EMPTY).isEmpty();
        return one ? new int[] {rgb[0] == -2 ? -1 : rgb[0]} : null;
    }

    private static String words(Component text) {
        String plain = text == null ? null : ChatFormatting.stripFormatting(text.getString());
        return plain == null ? "" : plain.strip();
    }

    // ───────────── the widgets ─────────────

    /** A button's body in our look; false = the game draws its own. */
    public static boolean button(GuiGraphicsExtractor g, AbstractWidget w, float alpha) {
        if (!on()) return false;
        canvas = g;
        return draw(g, () -> GameWidgets.button(FabricPlatform.GFX, w, x(w), y(w), w.getWidth(), w.getHeight(), active(w), hot(w), alpha));
    }

    /** … and its words; false = the game writes them (letters we do not have, several colours, too long). */
    public static boolean label(GuiGraphicsExtractor g, AbstractWidget w, float alpha) {
        if (!on()) return false;
        int[] rgb = colour(w.getMessage());
        if (rgb == null) return false;
        boolean[] done = {false};
        String text = words(w.getMessage());
        draw(g, () -> done[0] = GameWidgets.label(FabricPlatform.GFX, text, x(w), y(w), w.getWidth(), w.getHeight(), active(w), rgb[0], alpha));
        return done[0];
    }

    /** The words of the button whose body was drawn just now (newer games give a collector of text in place of the canvas). */
    public static boolean label(AbstractWidget w, float alpha) {
        return canvas != null && label(canvas, w, alpha);
    }

    public static boolean slider(GuiGraphicsExtractor g, AbstractWidget w, double value, float alpha) {
        if (!on()) return false;
        String text = words(w.getMessage());
        boolean[] done = {false};
        draw(g, () -> {
            if (colour(w.getMessage()) == null || !GameWidgets.fits(FabricPlatform.GFX, text, w.getWidth())) return;
            GameWidgets.slider(FabricPlatform.GFX, w, x(w), y(w), w.getWidth(), w.getHeight(), (float) value, active(w), hot(w), alpha);
            GameWidgets.label(FabricPlatform.GFX, text, x(w), y(w), w.getWidth(), w.getHeight(), active(w), colour(w.getMessage())[0], alpha);
            done[0] = true;
        });
        return done[0];
    }

    public static boolean tick(GuiGraphicsExtractor g, AbstractWidget w, float size, boolean ticked, float alpha) {
        if (!on() || colour(w.getMessage()) == null) return false;
        String text = words(w.getMessage());
        boolean[] done = {false};
        draw(g, () -> done[0] = GameWidgets.tick(FabricPlatform.GFX, w, text, x(w), y(w), w.getWidth(), size, ticked, active(w), hot(w), alpha));
        return done[0];
    }

    public static boolean tab(GuiGraphicsExtractor g, AbstractWidget w, boolean chosen, float alpha) {
        if (!on()) return false;
        String text = words(w.getMessage());
        boolean[] done = {false};
        draw(g, () -> {
            if (!GameWidgets.fits(FabricPlatform.GFX, text, w.getWidth())) return;
            GameWidgets.tab(FabricPlatform.GFX, w, x(w), y(w), w.getWidth(), w.getHeight(), chosen, hot(w), alpha);
            GameWidgets.label(FabricPlatform.GFX, text, x(w), y(w), w.getWidth(), w.getHeight(), true, -1, alpha);
            done[0] = true;
        });
        return done[0];
    }

    public static boolean field(GuiGraphicsExtractor g, AbstractWidget w, int x, int y, int width, int height) {
        return on() && draw(g, () -> GameWidgets.field(FabricPlatform.GFX, w, x, y, width, height, active(w), w.isFocused()));
    }

    //#if MC >= 1.20.5
    // ───────────── lists and titles ─────────────

    public static boolean list(GuiGraphicsExtractor g, AbstractWidget w) {
        return on() && draw(g, () -> GameWidgets.list(FabricPlatform.GFX, x(w), y(w), w.getWidth(), w.getHeight()));
    }

    public static boolean edges(GuiGraphicsExtractor g, AbstractWidget w) {
        return on() && draw(g, () -> GameWidgets.edges(FabricPlatform.GFX, x(w), y(w), w.getWidth(), w.getHeight()));
    }

    /** A card under a tall row; the rows of the options are buttons already and stay bare. */
    public static void row(GuiGraphicsExtractor g, Object row, int x, int y, int width, int height) {
        if (!on() || height < 28) return;
        Minecraft mc = Minecraft.getInstance();
        float mx = FabricPlatform.mouseX(mc), my = FabricPlatform.mouseY(mc);
        // a hair of room between two rows, whatever the game counts as a row
        //#if MC >= 1.21.9
        float left = x - 2, top = y + 0.5f, w = width + 4, h = height - 1;
        //#else
        float left = x - 2, top = y - 1.5f, w = width, h = height + 3;
        //#endif
        draw(g, () -> GameWidgets.row(FabricPlatform.GFX, row, left, top, w, h, mx >= x && mx < x + width && my >= y && my < y + height));
    }

    public static boolean selection(GuiGraphicsExtractor g, int x, int y, int width, int height) {
        // the very place of the row itself
        //#if MC >= 1.21.9
        float left = x - 2, top = y + 0.5f, w = width + 4, h = height - 1;
        //#else
        float left = x, top = y + 0.5f, w = width, h = height - 1;
        //#endif
        return on() && draw(g, () -> GameWidgets.selection(FabricPlatform.GFX, left, top, w, h));
    }

    public static boolean scrollbar(GuiGraphicsExtractor g, AbstractWidget w, int x, int at, int size) {
        if (!on()) return false;
        Minecraft mc = Minecraft.getInstance();
        float mx = FabricPlatform.mouseX(mc), my = FabricPlatform.mouseY(mc);
        return draw(g, () -> GameWidgets.scrollbar(FabricPlatform.GFX, w, x, y(w), w.getHeight(), at, size, mx >= x - 1 && mx < x + 7 && my >= y(w) && my < y(w) + w.getHeight()));
    }

    /** The words that name the whole screen, over it. Any other line of text stays the game's. */
    public static boolean title(GuiGraphicsExtractor g, AbstractWidget w) {
        if (!on()) return false;
        Screen screen = FabricPlatform.screen();
        if (screen == null || screen.getTitle() == null || w.getMessage() == null || !w.getMessage().equals(screen.getTitle()) || colour(w.getMessage()) == null) return false;
        boolean[] done = {false};
        String text = words(w.getMessage());
        draw(g, () -> done[0] = GameWidgets.title(FabricPlatform.GFX, text, x(w) + w.getWidth() / 2f, y(w), w.getHeight()));
        return done[0];
    }
    //#endif

    /** What stands behind the game's menus when no world is open; not behind the game's own title screen. */
    public static boolean backdrop(GuiGraphicsExtractor g, Screen screen) {
        if (!on() || screen instanceof net.minecraft.client.gui.screens.TitleScreen || Minecraft.getInstance().level != null) return false;
        Minecraft mc = Minecraft.getInstance();
        boolean done = draw(g, () -> GameWidgets.backdrop(FabricPlatform.GFX, FabricPlatform.mouseX(mc), FabricPlatform.mouseY(mc)));
        //#if MC >= 1.20.5 && MC < 1.21.5
        // (next the game blurs what stands here and believes blending is off, as after its own panorama – else the blur turns it black)
        com.mojang.blaze3d.systems.RenderSystem.disableBlend();
        //#endif
        return done;
    }

    /** The game's menus are ours and no world is open: the Hammer scene stands behind them. */
    public static boolean outside() {
        return on() && Minecraft.getInstance().level == null;
    }

    //#if MC < 1.19.4
    /** Only what lies between these two heights of the screen is drawn from now on (0, 0: everything again). */
    public static void cut(int top, int bottom) {
        if (bottom <= top) {
            com.mojang.blaze3d.systems.RenderSystem.disableScissor();
            return;
        }
        com.mojang.blaze3d.platform.Window w = Minecraft.getInstance().getWindow();
        double k = w.getGuiScale();
        com.mojang.blaze3d.systems.RenderSystem.enableScissor(0, (int) (w.getHeight() - bottom * k), w.getWidth(), (int) ((bottom - top) * k));
    }
    //#endif

    // ───────────── messages and questions ─────────────

    /** The message that was drawn by us in the last frame – with the scene behind it, so nothing of the game's own shows. */
    private static java.lang.ref.WeakReference<Screen> ours = new java.lang.ref.WeakReference<>(null);

    /** Ours covers the whole window: what the game would draw behind this screen is not seen. */
    public static boolean covered(Screen screen) {
        return LoadingPainter.covers(screen) || on() && ours.get() == screen && Minecraft.getInstance().level == null;
    }

    /** This screen of the game as one of ours; false = the game draws it. */
    public static boolean dialog(GuiGraphicsExtractor g, Screen screen) {
        boolean done = drawn(g, screen);
        if (done ? ours.get() != screen : ours.get() != null) ours = new java.lang.ref.WeakReference<>(done ? screen : null);
        return done;
    }

    private static boolean drawn(GuiGraphicsExtractor g, Screen screen) {
        if (screen == null || !on()) return false;
        State s = read(screen);
        if (s == null) return false;
        List<AbstractWidget> widgets = new ArrayList<>();
        for (Object child : screen.children()) {
            if (!(child instanceof AbstractWidget w) || !LoadingPainter.visible(w)) continue;
            boolean box = child instanceof Checkbox;
            if (!box && !(child instanceof AbstractButton)) continue; // (the words of newer screens are widgets as well)
            String label = words(w.getMessage());
            if (label.isEmpty()) return false; // a picture of a button: only the game knows what it means
            s.add(label, active(w), w.isFocused(), box ? ((Checkbox) child).selected() : null);
            widgets.add(w);
        }
        Minecraft mc = Minecraft.getInstance();
        if (!draw(g, () -> Hammer.renderDialog(FabricPlatform.GFX, s, FabricPlatform.mouseX(mc), FabricPlatform.mouseY(mc))) || !on()) return false;
        for (int i = 0; i < widgets.size(); i++) {
            AbstractWidget w = widgets.get(i);
            Choice c = s.choices.get(i);
            //#if MC >= 1.19.3
            w.setX(c.x);
            w.setY(c.y);
            //#else
            w.x = c.x;
            w.y = c.y;
            //#endif
            w.setWidth(c.w);
        }
        return true;
    }

    private static State read(Screen screen) {
        State s = STATE;
        Component title = screen.getTitle(), text;
        if (screen instanceof DisconnectedScreen) {
            s.clear(Kind.LOST);
            //#if MC >= 1.21
            text = ((DisconnectedAccessor) screen).getHammerDetails().reason();
            //#else
            text = ((DisconnectedAccessor) screen).getHammerReason();
            //#endif
            ServerData to = LoadingPainter.server();
            if (Hammer.streamerServer()) s.place = Hammer.t("summary.hidden_server");
            else if (to != null) s.place = LoadingPainter.serverName(to);
        } else if (screen instanceof DeathScreen) {
            s.clear(Kind.DEATH);
            text = ((DeathAccessor) screen).getHammerCause();
            Component score = ((DeathAccessor) screen).getHammerScore();
            if (score != null) s.score = ServerBook.spans(score);
        } else if (screen instanceof ConfirmScreen) {
            s.clear(screen instanceof ConfirmLinkScreen ? Kind.LINK : Kind.ASK);
            text = ((ConfirmAccessor) screen).getHammerMessage();
        } else if (screen instanceof BackupConfirmScreen) {
            s.clear(Kind.ASK);
            text = ((BackupAccessor) screen).getHammerDescription();
        } else if (screen instanceof AlertScreen) {
            s.clear(Kind.INFO);
            text = ((AlertAccessor) screen).getHammerMessage();
        } else if (screen instanceof ErrorScreen) {
            s.clear(Kind.INFO);
            text = ((ErrorAccessor) screen).getHammerMessage();
        //#if MC >= 1.19
        } else if (screen instanceof net.minecraft.client.gui.screens.GenericWaitingScreen) {
            s.clear(Kind.WAIT);
            text = ((pl.hammershop.client.fabric.mixin.WaitingAccessor) screen).getHammerMessage();
        //#endif
        } else return null;
        s.title = title == null ? List.of() : ServerBook.spans(title);
        s.text = text == null ? List.of() : ServerBook.spans(text);
        if (s.kind == Kind.ASK && title != null) pack(s, title.getString());
        return s;
    }

    /** „This server requires / recommends its resource pack”: known by the game's own sentence in the language that is on. */
    private static void pack(State s, String title) {
        boolean must = title.equals(net.minecraft.client.resources.language.I18n.get("multiplayer.requiredTexturePrompt.line1"));
        if (!must && !title.equals(net.minecraft.client.resources.language.I18n.get("multiplayer.texturePrompt.line1"))) return;
        s.kind = Kind.PACK;
        s.required = must;
        // what the server itself says stands behind the game's „Message from server:”
        String all = net.minecraft.client.resources.language.I18n.get("multiplayer.texturePrompt.serverPrompt", "\u0001", "\u0002");
        int from = all.indexOf('\u0001'), to = all.indexOf('\u0002');
        s.text = from < 0 || to < from ? List.of() : pl.hammershop.client.core.PackNote.after(s.text, all.substring(from + 1, to));
        ServerData server = LoadingPainter.server();
        if (Hammer.streamerServer()) s.place = Hammer.t("summary.hidden_server");
        else if (server != null) {
            s.place = LoadingPainter.serverName(server);
            s.icon = ServerBook.icon(server);
        }
    }

    /** „Połącz ponownie”: the server the game was on or on its way to. */
    public static boolean canReconnect() {
        return on() && LoadingPainter.server() != null;
    }

    public static void reconnect() {
        ServerData to = LoadingPainter.server();
        if (to != null) ServerBook.connectAgain(to);
    }
}
