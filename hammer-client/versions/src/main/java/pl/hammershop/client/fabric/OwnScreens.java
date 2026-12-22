package pl.hammershop.client.fabric;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.fabric.mixin.JoinScreenAccessor;
import pl.hammershop.client.screens.ServersScreen;
import pl.hammershop.client.ui.UiScreen;

import java.util.ArrayDeque;
import java.util.Collections;
import java.util.Map;
import java.util.Set;
import java.util.WeakHashMap;

/**
 * The Hammer screens that stand in for the game's multiplayer and options screens. Whatever way the game opens one
 * of those two – the title screen, the pause menu, „Back to server list” after a disconnect, another mod – the
 * game's screen is swapped for ours at {@code setScreen}. Only the game's very own classes are swapped: a screen of
 * another mod that extends them is left alone, and so is a screen the player asked for through „Klasyczna lista
 * gry” / „Klasyczne ustawienia gry”.
 */
final class OwnScreens {
    /** The game's screen one of ours came from (the pause menu, the game's title screen) – Back goes there. */
    private static final Map<UiScreen, Screen> BACK = new WeakHashMap<>();
    /** The game's own screens opened on purpose: never swapped, also when the game comes back to them. */
    private static final Set<Screen> CLASSIC = Collections.newSetFromMap(new WeakHashMap<>());
    /** An options screen of the game that only opened one of its sub-screens for us → the Hammer screen to come back to. */
    private static final Map<Screen, UiScreen> RETURN = new WeakHashMap<>();
    /** Things our screens ask for while a frame is drawn; the game does them on its next tick. */
    private static final ArrayDeque<Runnable> LATER = new ArrayDeque<>();

    private OwnScreens() {
    }

    /** Our screen for this screen of the game, or null when the game's screen stays. */
    static Screen swap(Screen screen) {
        if (screen == null) return null;
        Class<?> type = screen.getClass();
        if (type == JoinMultiplayerScreen.class) {
            if (CLASSIC.contains(screen) || !Hammer.serversScreen()) return null;
            ServersScreen ui = new ServersScreen();
            remember(ui, ((JoinScreenAccessor) screen).getHammerLastScreen());
            return new BridgeScreen(ui);
        }
        //#if MC >= 1.19
        if (type == net.minecraft.client.gui.screens.options.OptionsScreen.class) {
            UiScreen back = RETURN.get(screen);
            if (back != null) return new BridgeScreen(back);
            if (CLASSIC.contains(screen) || !Hammer.optionsScreen()) return null;
            pl.hammershop.client.screens.OptionsScreen ui = new pl.hammershop.client.screens.OptionsScreen();
            remember(ui, ((pl.hammershop.client.fabric.mixin.OptionsScreenAccessor) screen).getHammerLastScreen());
            return new BridgeScreen(ui);
        }
        //#endif
        return null;
    }

    private static void remember(UiScreen ui, Screen back) {
        if (back != null) BACK.put(ui, back);
    }

    /** The game's screen that Back on this screen of ours leads to, or null (then its own parent decides). */
    static Screen backOf(Screen current) {
        return current instanceof BridgeScreen b ? BACK.get(b.ui) : null;
    }

    /** The screen of the game to hand to a game screen opened from `ui` as its parent. */
    static Screen parentFor(UiScreen ui) {
        if (ui == null) return null;
        Screen back = BACK.get(ui);
        if (back != null) return back;
        return ui.parent == null ? null : new BridgeScreen(ui.parent);
    }

    /** Marks a screen of the game as asked for on purpose (the classic links): it is never swapped. */
    static <T extends Screen> T classic(T screen) {
        CLASSIC.add(screen);
        return screen;
    }

    /** `host` only opens one of its sub-screens; when the game comes back to it, `ui` is shown again. */
    static void returnTo(Screen host, UiScreen ui) {
        RETURN.put(host, ui);
    }

    /** The game's own screen in place of one of ours that failed to draw (Hammer no longer swaps it). */
    static Screen fallback(UiScreen ui) {
        Minecraft mc = Minecraft.getInstance();
        if (ui instanceof ServersScreen) return classic(new JoinMultiplayerScreen(parentFor(ui)));
        //#if MC >= 1.19
        if (ui instanceof pl.hammershop.client.screens.OptionsScreen) return classic(GameOpts.gameScreen(parentFor(ui)));
        //#endif
        return null;
    }

    static void later(Runnable action) {
        synchronized (LATER) {
            LATER.add(action);
        }
    }

    /** Every client tick: what our screens asked for while a frame was drawn. */
    static void tick() {
        while (true) {
            Runnable next;
            synchronized (LATER) {
                next = LATER.poll();
            }
            if (next == null) return;
            try {
                next.run();
            } catch (RuntimeException e) {
                pl.hammershop.client.core.Log.warn("Ekran Hammer: nie udało się wykonać akcji", e);
            }
        }
    }
}
