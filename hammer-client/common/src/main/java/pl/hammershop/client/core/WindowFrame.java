package pl.hammershop.client.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.Feature;

/**
 * „Pełny ekran bez ramki” (the owner, 31 December – a streamer's live chat vanished behind the full screen): full screen is a plain window without a
 * frame, as large as the monitor. It looks the same, but other windows that stay on top can be seen over it, the game does not hide itself when
 * something else is clicked, and Alt+Tab is quick. F11 goes in and out of it as before.
 *
 * <p>One setting, two doors to it – here and in the launcher's settings; what was picked last counts:
 * game → launcher config/hammerclient-window.json { at, on, never }, launcher → game "borderless" { at, on, never } in its file.
 * How a window loses its frame is the platform's thing ({@link Platform#borderless(boolean, boolean)}).
 *
 * <p>Three choices ({@link Mode}). „Tylko na live” is where it stands until something is picked: the launcher saw a program such as TikTok LIVE Studio
 * or OBS and says so ("live" in its file) – the window with the viewers' chat would vanish behind an ordinary full screen. Until 3.0.6 there was only a
 * switch: switched off again, it says { on: false } and nothing of „never” – that is „Tylko na live” as well (the streamer of 2 January had tried the
 * switch and put it back; going live has to help them all the same).
 */
public final class WindowFrame {
    public static final String FILE = "hammerclient-window.json";

    /** When full screen has no frame – in the order of the choice. */
    public enum Mode {
        LIVE, ALWAYS, NEVER
    }

    private WindowFrame() {
    }

    public static boolean offered() {
        Platform p = Hammer.platform();
        return p != null && p.supports(Feature.BORDERLESS);
    }

    /** What full screen is to be now: without a frame (true), or as the game does it. */
    public static boolean on() {
        Config c = Hammer.config();
        return c != null && (c.borderless || c.live() && !c.borderlessNever);
    }

    /** What the choice shows: newer games have such a full screen of their own, and there the game's option is the truth. */
    public static Mode mode() {
        Config c = Hammer.config();
        Platform p = Hammer.platform();
        if (c == null) return Mode.LIVE;
        Boolean own = p == null ? null : p.ownBorderless();
        if (own != null ? own && !c.borderlessLent : c.borderless) return Mode.ALWAYS;
        return c.borderlessNever ? Mode.NEVER : Mode.LIVE;
    }

    /** The choices as they are written out, in the order of {@link Mode}. */
    public static String[] labels() {
        return new String[] {Hammer.t("settings.borderless.live"), Hammer.t("settings.borderless.always"), Hammer.t("settings.borderless.never")};
    }

    /** Picked here, by the player. */
    public static void pick(Mode mode) {
        Config c = Hammer.config();
        if (c == null) return;
        c.borderless = mode == Mode.ALWAYS;
        c.borderlessNever = mode == Mode.NEVER;
        c.borderlessAt = Math.max(System.currentTimeMillis(), c.borderlessAt + 1);
        c.markDirty();
        JsonObject o = new JsonObject();
        o.addProperty("at", c.borderlessAt);
        o.addProperty("on", c.borderless);
        if (c.borderlessNever) o.addProperty("never", true);
        MenuStyle.write(c, FILE, o);
        Hammer.platform().borderless(on(), true);
    }

    /** The launcher's file: { at, on, never } – newer than the last pick here, it counts. True: that was news. */
    static boolean read(Config c, JsonElement e) {
        if (!(e instanceof JsonObject o) || !(o.get("at") instanceof JsonPrimitive at) || !at.isNumber() || !(o.get("on") instanceof JsonPrimitive on) || !on.isBoolean()) return false;
        long when = at.getAsLong();
        if (when <= c.borderlessAt) return false;
        c.borderlessAt = when;
        c.borderless = on.getAsBoolean();
        c.borderlessNever = !c.borderless && o.get("never") instanceof JsonPrimitive n && n.isBoolean() && n.getAsBoolean();
        c.markDirty();
        return true;
    }
}
