package pl.hammershop.client.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Pattern;

/**
 * „Jest nowa aktualizacja” in the game: a golden card at the top of the screen and a line in the player's own chat. The
 * launcher writes config/hammerclient-update.json ({"version": "1.0.4", "ready": false, "loading": true}) the moment it
 * finds a new version of itself (hammer-launcher/src/main/updatenotice.js – a minute or two after it is published) and
 * removes it when there is none; the file is looked at every other second. Said once per version in a game session: the line
 * a few seconds after the world opens (so it does not drown in the server's join messages), the card also in our menus.
 */
public final class UpdateNotice {
    public static final String FILE = "hammerclient-update.json";
    static final int CHECK_EVERY = 40; // ticks – 2 s
    static final int SETTLE = 100; // ticks in a world before the line
    private static final Pattern VERSION = Pattern.compile("\\d{1,9}\\.\\d{1,9}\\.\\d{1,9}(-[0-9A-Za-z.-]{1,40})?");

    private static long seenModified = Long.MIN_VALUE;
    private static String version = "";
    private static boolean ready, loading;
    private static String announced = "", carded = "";
    private static long cardAt;
    static final long CARD_MS = 9000;
    private static int inWorldTicks;
    private static int ticks;

    private UpdateNotice() {
    }

    public static void tick(Platform p) {
        inWorldTicks = p.game().inWorld() ? inWorldTicks + 1 : 0;
        if (ticks++ % CHECK_EVERY == 0) read(p.configDir().resolve(FILE));
        if (version.isEmpty() || inWorldTicks < SETTLE) return;
        if (version.equals(announced)) return;
        announced = version;
        p.localChat(Lang.t(ready ? "update.chat" : loading ? "update.chat_loading" : "update.chat_new", version));
        p.pingSound();
        if (carded.equals(version)) return;
        carded = version;
        cardAt = System.currentTimeMillis();
    }

    /** The card at the top of the screen, `w` wide. menu: over one of our menus – there it comes as soon as the version is known. */
    public static void render(Draw d, float w, boolean menu) {
        long now = System.currentTimeMillis();
        if (menu && !version.isEmpty() && !carded.equals(version)) {
            carded = version;
            cardAt = now;
        }
        long age = now - cardAt;
        if (cardAt == 0 || age > CARD_MS || version.isEmpty()) return;
        boolean moves = Hammer.animations();
        float in = moves ? Math.min(1f, age / 260f) : 1f, out = Math.min(1f, (CARD_MS - age) / 400f);
        float a = Math.max(0f, Math.min(in, out)), ease = 1 - (1 - in) * (1 - in);
        String title = Lang.t("update.card", version), said = Lang.t(ready ? "update.card.ready" : loading ? "update.card.loading" : "update.card.new");
        float cw = Math.max(d.textWidth(title, 10, Font.BOLD), d.textWidth(said, 8, Font.MEDIUM)) + 54, h = 36, x = (w - cw) / 2f, y = 14 - (1 - ease) * 22;
        int gold = 0xFFFFC15A;
        d.shadow(x, y, cw, h, 12, Draw.alpha(0xFF000000, 0.45f * a));
        d.panel(x, y, cw, h, 10, Draw.alpha(0xFF1A110A, 0.94f * a), Draw.alpha(gold, 0.6f * a));
        d.rrect(x + 8, y + 8, 20, 20, 6, Draw.alpha(gold, 0.2f * a));
        float bob = moves ? (float) Math.abs(Math.sin(age / 320.0)) * 2f : 0;
        d.icon("download", x + 12, y + 11 + bob, 12, Draw.alpha(gold, a));
        d.text(title, x + 37, y + 7, 10, Draw.alpha(Theme.TEXT, a), Font.BOLD);
        d.text(said, x + 37, y + 21, 8, Draw.alpha(Theme.MUTED, a), Font.MEDIUM);
        float left = 1f - age / (float) CARD_MS;
        d.rrect(x + 10, y + h - 2.5f, (cw - 20) * left, 1.5f, 0.75f, Draw.alpha(gold, 0.8f * a));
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
            JsonElement root = pl.hammershop.client.core.Json.parse(Files.readString(file, StandardCharsets.UTF_8));
            if (!(root instanceof JsonObject o)) return;
            JsonElement v = o.get("version");
            if (v == null || !v.isJsonPrimitive() || !VERSION.matcher(v.getAsString()).matches()) return;
            JsonElement r = o.get("ready");
            ready = r != null && r.isJsonPrimitive() && r.getAsJsonPrimitive().isBoolean() && r.getAsBoolean();
            JsonElement l = o.get("loading");
            loading = l != null && l.isJsonPrimitive() && l.getAsJsonPrimitive().isBoolean() && l.getAsBoolean();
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
        loading = false;
        announced = "";
        carded = "";
        cardAt = 0;
        inWorldTicks = 0;
        ticks = 0;
    }
}
