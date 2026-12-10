package pl.hammershop.client.core;

import com.google.gson.Gson;
import com.google.gson.JsonObject;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ThreadLocalRandom;
import java.util.regex.Pattern;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;

/**
 * „Zrzut → link w grze”: after F2 a chat line with „[Kopiuj obrazek]” and „[Wyślij do galerii]”. Both are done by the
 * launcher, which has the clipboard and the player's sign-in: a click writes a request into
 * config/hammerclient-share.json and the launcher answers in config/hammerclient-share-done.json. The line is shown
 * only when the launcher said it can (its file's "share": true, launcher 1.0.4 on).
 */
public final class ScreenshotShare {
    public static final String REQUEST = "hammerclient-share.json";
    public static final String ANSWER = "hammerclient-share-done.json";
    public static final String COMMAND = "hammershot";
    static final int CHECK_EVERY = 10; // ticks
    static final int GIVE_UP = 20 * 90; // ticks – an upload over a slow connection can take a while
    /** The names the game gives screenshots ("2026-12-10_21.04.33.png", "…_1.png"); nothing that leaves the folder. */
    private static final Pattern NAME = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._-]{0,79}\\.png");
    private static final Gson GSON = new Gson();

    private static String pendingId = "";
    private static String pendingAction = "";
    private static int waited;

    private ScreenshotShare() {
    }

    /** A file name the game could have given a screenshot. */
    public static boolean validName(String name) {
        return name != null && NAME.matcher(name).matches() && !name.contains("..");
    }

    /** The chat said a screenshot was saved as `name` (in the game's screenshots folder). */
    public static void taken(Platform p, String name) {
        Config c = Hammer.config();
        if (p == null || c == null || !c.share || !validName(name)) return;
        p.localChatActions(Lang.t("shot.saved"), List.of(
                new String[]{Lang.t("shot.copy"), COMMAND + " copy " + name, Lang.t("shot.copy_hint")},
                new String[]{Lang.t("shot.gallery"), COMMAND + " gallery " + name, Lang.t("shot.gallery_hint")}));
    }

    /** "/hammershot copy|gallery <file>" from a click in chat. True = it was ours (never sent to the server). */
    public static boolean command(Platform p, String command) {
        String[] a = parse(command);
        if (a == null) return command != null && (command.equals(COMMAND) || command.startsWith(COMMAND + " "));
        if (p == null) return true;
        if (!pendingId.isEmpty()) {
            p.localChat(Lang.t("shot.busy"));
            return true;
        }
        Path file = p.configDir().getParent().resolve("screenshots").resolve(a[1]);
        if (!Files.isRegularFile(file)) {
            p.localChat(Lang.t("shot.missing"));
            return true;
        }
        String id = Long.toHexString(ThreadLocalRandom.current().nextLong() & Long.MAX_VALUE);
        JsonObject o = new JsonObject();
        o.addProperty("id", id);
        o.addProperty("action", a[0]);
        o.addProperty("file", file.toAbsolutePath().normalize().toString());
        o.addProperty("at", System.currentTimeMillis());
        try {
            Path dir = p.configDir();
            Files.deleteIfExists(dir.resolve(ANSWER));
            Path tmp = dir.resolve(REQUEST + ".tmp");
            Files.writeString(tmp, GSON.toJson(o), StandardCharsets.UTF_8);
            Files.move(tmp, dir.resolve(REQUEST), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (Exception e) {
            Log.warn("Nie udało się przekazać zrzutu launcherowi", e);
            p.localChat(Lang.t("shot.failed", Lang.t("shot.no_file")));
            return true;
        }
        pendingId = id;
        pendingAction = a[0];
        waited = 0;
        p.localChat(Lang.t("shot.wait"));
        return true;
    }

    /** [action, file] of "hammershot copy|gallery &lt;file&gt;", or null. */
    static String[] parse(String command) {
        if (command == null) return null;
        String[] w = command.trim().split(" ");
        if (w.length != 3 || !w[0].equals(COMMAND)) return null;
        String action = w[1].toLowerCase(Locale.ROOT);
        if (!action.equals("copy") && !action.equals("gallery")) return null;
        return validName(w[2]) ? new String[]{action, w[2]} : null;
    }

    /** Every tick: waits for the launcher's answer to the last request. */
    public static void tick(Platform p) {
        if (pendingId.isEmpty() || p == null) return;
        waited++;
        if (waited > GIVE_UP) {
            pendingId = "";
            p.localChat(Lang.t("shot.no_answer"));
            return;
        }
        if (waited % CHECK_EVERY != 0) return;
        Path file = p.configDir().resolve(ANSWER);
        String[] answer = answer(file, pendingId);
        if (answer == null) return;
        pendingId = "";
        try {
            Files.deleteIfExists(file);
        } catch (Exception ignored) {
            // the launcher writes a new one next time anyway
        }
        if (answer[0].equals("ok")) p.localChat(Lang.t(pendingAction.equals("copy") ? "shot.copied" : "shot.sent"));
        else p.localChat(Lang.t("shot.failed", answer[1].isEmpty() ? Lang.t("shot.unknown") : answer[1]));
        p.pingSound();
    }

    /** ["ok" | "fail", reason] from the launcher's answer to request `id`; null while there is none (or another). */
    static String[] answer(Path file, String id) {
        try {
            if (!Files.isRegularFile(file)) return null;
            JsonObject o = GSON.fromJson(Files.readString(file, StandardCharsets.UTF_8), JsonObject.class);
            if (o == null || !o.has("id") || !id.equals(o.get("id").getAsString())) return null;
            boolean ok = o.has("ok") && o.get("ok").isJsonPrimitive() && o.get("ok").getAsBoolean();
            String reason = o.has("reason") && o.get("reason").isJsonPrimitive() ? o.get("reason").getAsString() : "";
            reason = reason.replaceAll("[\\p{Cntrl}]", " ").trim();
            if (reason.length() > 120) reason = reason.substring(0, 119) + "…";
            return new String[]{ok ? "ok" : "fail", reason};
        } catch (Exception e) {
            return null; // half-written – read again in a moment
        }
    }
}
