package pl.hammershop.client.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.Feature;

/**
 * „Pełny ekran bez ramki” (the owner, 31 December – a streamer's live chat vanished behind the full screen): full screen is a plain window without a
 * frame, as large as the monitor. It looks the same, but other windows that stay on top can be seen over it, and Alt+Tab is quick. F11 goes in and
 * out of it as before.
 *
 * <p>One switch, two doors to it – here and in the launcher's settings; what was picked last counts:
 * game → launcher config/hammerclient-window.json { at, on }, launcher → game "borderless" { at, on } in its file.
 * How a window loses its frame is the platform's thing ({@link Platform#borderless(boolean, boolean)}).
 *
 * <p>Whoever goes live and has never touched the switch has it on for that game: the launcher saw a program such as TikTok LIVE Studio or
 * OBS and says so ("live" in its file) – the window with the viewers' chat would vanish behind an ordinary full screen.
 */
public final class WindowFrame {
    public static final String FILE = "hammerclient-window.json";

    private WindowFrame() {
    }

    public static boolean offered() {
        Platform p = Hammer.platform();
        return p != null && p.supports(Feature.BORDERLESS);
    }

    /** What full screen is to be: without a frame (true), or as the game does it. */
    public static boolean on() {
        Config c = Hammer.config();
        return c != null && (c.borderless || c.live() && c.borderlessAt == 0);
    }

    /** What the switch shows: newer games have such a full screen of their own, and there the game's option is the truth. */
    public static boolean shown() {
        Platform p = Hammer.platform();
        return p != null && p.borderless();
    }

    /** Switched here, by the player. */
    public static void pick(boolean on) {
        Config c = Hammer.config();
        if (c == null) return;
        c.borderless = on;
        c.borderlessAt = Math.max(System.currentTimeMillis(), c.borderlessAt + 1);
        c.markDirty();
        JsonObject o = new JsonObject();
        o.addProperty("at", c.borderlessAt);
        o.addProperty("on", on);
        MenuStyle.write(c, FILE, o);
        Hammer.platform().borderless(on, true);
    }

    /** The launcher's file: { at, on } – newer than the last pick here, it counts. True: that was news. */
    static boolean read(Config c, JsonElement e) {
        if (!(e instanceof JsonObject o) || !(o.get("at") instanceof JsonPrimitive at) || !at.isNumber() || !(o.get("on") instanceof JsonPrimitive on) || !on.isBoolean()) return false;
        long when = at.getAsLong();
        if (when <= c.borderlessAt) return false;
        c.borderlessAt = when;
        c.borderless = on.getAsBoolean();
        c.markDirty();
        return true;
    }
}
