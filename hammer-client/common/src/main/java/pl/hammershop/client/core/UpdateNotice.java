package pl.hammershop.client.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import pl.hammershop.client.api.Platform;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Pattern;

/**
 * „Jest nowa aktualizacja” in the player's own chat. The launcher writes config/hammerclient-update.json
 * ({"version": "1.0.4", "ready": true}) when a new launcher version waits (hammer-launcher/src/main/updatenotice.js)
 * and removes it when there is none; the file is looked at every few seconds, so a version that comes out while the
 * game runs is heard too. One line per version and state in a game session, a few seconds after the world opens (so
 * it does not drown in the server's join messages).
 */
public final class UpdateNotice {
    public static final String FILE = "hammerclient-update.json";
    static final int CHECK_EVERY = 100; // ticks – 5 s
    static final int SETTLE = 100; // ticks in a world before the line
    private static final Pattern VERSION = Pattern.compile("\\d{1,9}\\.\\d{1,9}\\.\\d{1,9}(-[0-9A-Za-z.-]{1,40})?");

    private static long seenModified = Long.MIN_VALUE;
    private static String version = "";
    private static boolean ready;
    private static String announced = "";
    private static int inWorldTicks;
    private static int ticks;

    private UpdateNotice() {
    }

    public static void tick(Platform p) {
        inWorldTicks = p.game().inWorld() ? inWorldTicks + 1 : 0;
        if (ticks++ % CHECK_EVERY == 0) read(p.configDir().resolve(FILE));
        if (version.isEmpty() || inWorldTicks < SETTLE) return;
        String key = (ready ? "ready:" : "new:") + version;
        if (key.equals(announced)) return;
        announced = key;
        p.localChat(Lang.t(ready ? "update.chat" : "update.chat_new", version));
        p.pingSound();
    }

    private static void read(Path file) {
        try {
            if (!Files.isRegularFile(file)) {
                seenModified = Long.MIN_VALUE;
                version = "";
                return;
            }
            long modified = Files.getLastModifiedTime(file).toMillis();
            if (modified == seenModified) return;
            seenModified = modified;
            version = "";
            JsonElement root = JsonParser.parseString(Files.readString(file, StandardCharsets.UTF_8));
            if (!(root instanceof JsonObject o)) return;
            JsonElement v = o.get("version");
            if (v == null || !v.isJsonPrimitive() || !VERSION.matcher(v.getAsString()).matches()) return;
            JsonElement r = o.get("ready");
            ready = r != null && r.isJsonPrimitive() && r.getAsJsonPrimitive().isBoolean() && r.getAsBoolean();
            version = v.getAsString();
        } catch (Exception e) {
            version = ""; // a half-written or broken file – the next look reads it again
            seenModified = Long.MIN_VALUE;
        }
    }

    /** Tests: forget what was read and said. */
    public static void reset() {
        seenModified = Long.MIN_VALUE;
        version = "";
        ready = false;
        announced = "";
        inWorldTicks = 0;
        ticks = 0;
    }
}
