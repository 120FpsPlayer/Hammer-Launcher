package pl.hammershop.client.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.feature.ClipsModule;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

/**
 * „Klipy”: a key saves the last seconds of the game as a video. The launcher records (its src/main/clips.js) – the game only says
 * „save it now” and shows what came of it, so nothing here costs a frame. Two small files in the config folder:
 *
 * <pre>
 * hammerclient-clips.json  (the launcher)  { on, seconds, ready, done { id, ok, seconds, error } }
 * hammerclient-clip.json   (the game)      { id, why: "key" | "kill" | "death", w, h } – w × h: the game's picture without the window's frame
 * </pre>
 *
 * When the player wants it, a player beaten or an own death asks by itself, a moment later – so the clip shows how it ended.
 */
public final class Clips {
    static final String STATE = "hammerclient-clips.json", ORDER = "hammerclient-clip.json";
    /** How long after a kill (a death) the clip is saved; more kills in a row become one clip, at most this long after the first. */
    static final long AFTER_KILL_MS = 4000, AFTER_DEATH_MS = 2500, STREAK_MS = 12_000;
    private static final long NOTE_MS = 3200, WAIT_MS = 35_000;

    /** What the launcher says: is it there, is it switched on, does it record already. */
    record State(boolean there, boolean on, boolean ready, int seconds) {
    }

    private static State state = new State(false, false, false, 0);
    private static String read = "";
    private static int ticks;
    private static long asked; // the id of the order that waits for an answer, 0 = none
    private static long askedAt;
    private static long lastId;
    private static String lastWhy = "key";
    private static int w, h; // the size the launcher knows
    private static long first, saveAt; // an event of the game that will become a clip
    private static String why = "";
    private static String note = "", icon = "";
    private static long noteAt;
    private static boolean good;

    private Clips() {
    }

    private static ClipsModule module() {
        ClipsModule m = Modules.clips;
        return m != null && m.enabled() ? m : null;
    }

    /** 20 times a second, on the game's thread. */
    public static void tick() {
        Platform p = Hammer.platform();
        ClipsModule m = module();
        if (p == null || m == null) return;
        Game g = p.game();
        long now = System.currentTimeMillis();
        if (p.keyPressed(Keys.CLIP.id) && g.inWorld() && p.inGameFocus()) save("key", now);
        if (saveAt != 0 && now >= saveAt) {
            saveAt = 0;
            if (state.ready()) save(why, now); // (nobody asked for it: no word when it cannot be)
        }
        if (++ticks % 10 == 0) look(p.configDir(), now);
    }

    /** Something worth a clip happened: "kill" – a player beaten, "death" – the own one. */
    public static void event(String what) {
        ClipsModule m = module();
        if (m == null || !m.wants(what)) return;
        long now = System.currentTimeMillis();
        if (saveAt == 0) first = now;
        why = what;
        saveAt = what.equals("death") ? now + AFTER_DEATH_MS : Math.min(now + AFTER_KILL_MS, first + STREAK_MS);
    }

    /** A clip can be saved now: the launcher is there, switched on, and records. */
    public static boolean ready() {
        return module() != null && state.there() && state.on() && state.ready() && asked == 0;
    }

    /** A replay was just played for a clip. */
    public static void replay() {
        save("key", System.currentTimeMillis());
    }

    static void save(String reason, long now) {
        if (asked != 0) return; // one is being put together
        if (!state.there()) say("clips.note.launcher", "info", false, now);
        else if (!state.on()) say("clips.note.off", "info", false, now);
        else if (!state.ready()) say("clips.note.starting", "timer", false, now);
        else {
            lastId = Math.max(now, lastId + 1);
            lastWhy = reason;
            if (write()) {
                asked = lastId;
                askedAt = now;
                say("clips.note.saving", "video", true, now);
            } else say("clips.note.failed", "error", false, now);
        }
    }

    /** The game's file: the last order (the launcher takes each once) and the size of the picture. */
    private static boolean write() {
        JsonObject o = new JsonObject();
        o.add("id", new JsonPrimitive(lastId));
        o.add("why", new JsonPrimitive(lastWhy));
        o.add("w", new JsonPrimitive(w));
        o.add("h", new JsonPrimitive(h));
        Path file = Hammer.platform().configDir().resolve(ORDER), part = file.resolveSibling(ORDER + ".tmp");
        try {
            Files.write(part, o.toString().getBytes(StandardCharsets.UTF_8));
            Files.move(part, file, StandardCopyOption.REPLACE_EXISTING);
            return true;
        } catch (IOException e) {
            return false;
        }
    }

    /** The launcher records the window; told how big the picture in it is, it leaves the window's frame out. */
    private static void size() {
        int[] now = Hammer.platform().pictureSize();
        if (now == null || now[0] < 1 || now[1] < 1 || now[0] == w && now[1] == h) return;
        w = now[0];
        h = now[1];
        write();
    }

    private static void look(Path dir, long now) {
        String text;
        try {
            Path file = dir.resolve(STATE);
            text = Files.exists(file) ? new String(Files.readAllBytes(file), StandardCharsets.UTF_8) : "";
        } catch (IOException e) {
            return; // being written: the next look reads it
        }
        if (!text.equals(read)) {
            read = text;
            take(text, now);
        }
        if (state.on()) size();
        if (asked != 0 && now - askedAt > WAIT_MS) {
            asked = 0;
            say("clips.note.failed", "error", false, now);
        }
    }

    static void take(String text, long now) {
        if (text.isEmpty()) {
            state = new State(false, false, false, 0);
            return;
        }
        try {
            JsonElement e = Json.parse(text);
            if (!e.isJsonObject()) return;
            JsonObject o = e.getAsJsonObject();
            state = new State(true, flag(o, "on"), flag(o, "ready"), number(o, "seconds"));
            if (asked == 0 || !(o.get("done") instanceof JsonObject done) || !done.has("id") || done.get("id").getAsLong() != asked) return;
            asked = 0;
            if (flag(done, "ok")) {
                say(Lang.t("clips.note.saved", number(done, "seconds")), true, "ok", now);
                Hammer.platform().softSound(1);
            } else {
                String error = done.has("error") ? done.get("error").getAsString() : "";
                say(error.equals("disk") ? "clips.note.disk" : error.equals("off") ? "clips.note.off" : error.equals("starting") ? "clips.note.starting" : "clips.note.failed", "error", false, now);
            }
        } catch (RuntimeException e) {
            // half-written, or of a launcher that says it in another way
        }
    }

    private static boolean flag(JsonObject o, String key) {
        return o.has(key) && o.get(key).isJsonPrimitive() && o.get(key).getAsBoolean();
    }

    private static int number(JsonObject o, String key) {
        return o.has(key) && o.get(key).isJsonPrimitive() ? Math.round(o.get(key).getAsFloat()) : 0;
    }

    private static void say(String key, String picture, boolean fine, long now) {
        say(Lang.t(key), fine, picture, now);
    }

    private static void say(String text, boolean fine, String picture, long now) {
        note = text;
        good = fine;
        icon = picture;
        noteAt = now;
    }

    static String note() {
        return note;
    }

    static State state() {
        return state;
    }

    /** For tests: as when the game has just started. */
    static void forget() {
        state = new State(false, false, false, 0);
        read = "";
        asked = askedAt = lastId = first = saveAt = noteAt = 0;
        w = h = 0;
        note = why = icon = "";
    }

    /** The note at the top of the screen: „Klip zapisany · 45 s”. */
    public static void render(Draw d, float w) {
        ClipsModule m = module();
        long now = System.currentTimeMillis(), age = now - noteAt;
        boolean waits = asked != 0;
        if (m == null || note.isEmpty() || !waits && age > NOTE_MS) return;
        float in = Hammer.animations() ? Math.min(1f, age / 180f) : 1f, out = waits ? 1f : Math.min(1f, (NOTE_MS - age) / 350f);
        float a = Math.max(0f, Math.min(in, out));
        int c = good ? Theme.accentLight() : Theme.WARN;
        float tw = d.textWidth(note, 8.5f, Font.BOLD), pw = tw + 38, x = w / 2f - pw / 2f, y = 26 - (1 - in) * 8;
        d.shadow(x, y, pw, 22, 8, Draw.alpha(0xFF000000, 0.4f * a));
        d.panel(x, y, pw, 22, 8, Draw.alpha(0xFF140E08, 0.9f * a), Draw.alpha(c, 0.5f * a));
        d.icon(icon, x + 9, y + 6, 10, Draw.alpha(c, a));
        d.text(note, x + 26, y + 5.6f, 8.5f, Draw.alpha(Theme.TEXT, a), Font.BOLD);
    }
}
