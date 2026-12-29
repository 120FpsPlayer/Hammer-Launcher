package pl.hammershop.client.core;

import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.module.HudShare;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Locale;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The codes of „Układ HUD na kod” ({@link HudShare}): the website keeps a layout under a short code (hammershop-bot
 * src/web/hudcodes.js) – asked only when the player clicks „Kopiuj kod” or „Pokaż”. One question at a time, off the game's
 * thread; the HUD editor takes the answer ({@link #take}).
 */
public final class HudCodes {
    /** Letters and digits nobody mixes up – as the website makes them. */
    private static final String SIGN = "[23456789BCDFGHJKMNPQRSTVWXZ]";
    private static final Pattern CODE = Pattern.compile("(?<![A-Z0-9])HUD[-–—_ ]*(" + SIGN + "{4})[-–—_ ]*(" + SIGN + "{4})(?![A-Z0-9])");

    /** What came of a question: the code made of this screen's layout, a layout under a code, or a sentence why not. */
    public record Answer(boolean made, String code, HudShare.Layout layout, String error) {
    }

    private static volatile boolean busy;
    private static volatile Answer answer;
    private static HttpClient http;

    private HudCodes() {
    }

    /** The code in what was typed or copied (also in the middle of a message): „HUD-7K2M-9QXR”, or null. */
    public static String codeOf(String text) {
        if (text == null) return null;
        Matcher m = CODE.matcher(text.length() > 400 ? text.substring(0, 400).toUpperCase(Locale.ROOT) : text.toUpperCase(Locale.ROOT));
        return m.find() ? "HUD-" + m.group(1) + "-" + m.group(2) : null;
    }

    public static boolean busy() {
        return busy;
    }

    /** The answer that came since the last time, or null. */
    public static Answer take() {
        Answer a = answer;
        answer = null;
        return a;
    }

    /** Nobody waits for it any more. */
    public static void forget() {
        answer = null;
    }

    /** Asks for a code for this layout. */
    public static void make(HudShare.Layout layout) {
        JsonObject body = new JsonObject();
        body.add("layout", HudShare.json(layout));
        String text = body.toString();
        ask(true, () -> {
            for (int attempt = 0; ; attempt++) {
                String session;
                try {
                    session = Friends.session();
                } catch (Friends.SignInException e) {
                    return new Answer(true, null, null, Lang.t("editor.code.signin"));
                }
                HttpResponse<String> res = send(HttpRequest.newBuilder(URI.create(base() + "/hud")).header("Content-Type", "application/json")
                        .header("X-Hammer-Session", session).POST(HttpRequest.BodyPublishers.ofString(text)));
                if (res.statusCode() == 401 && attempt == 0) {
                    Friends.forgetSession();
                    continue;
                }
                JsonObject o = json(res.body());
                String code = res.statusCode() == 200 ? codeOf(word(o, "code")) : null;
                return new Answer(true, code, null, code == null ? errorOf(o, res.statusCode()) : null);
            }
        });
    }

    /** Asks for the layout under this code ({@link #codeOf}). */
    public static void find(String code) {
        ask(false, () -> {
            HttpResponse<String> res = send(HttpRequest.newBuilder(URI.create(base() + "/hud?code=" + code)).GET());
            JsonObject o = json(res.body());
            HudShare.Layout layout = res.statusCode() == 200 ? HudShare.read(o.get("layout")) : null;
            return new Answer(false, code, layout, layout != null ? null : res.statusCode() == 200 ? Lang.t("editor.code.offline") : errorOf(o, res.statusCode()));
        });
    }

    private interface Question {
        Answer ask() throws Exception;
    }

    private static void ask(boolean made, Question q) {
        if (busy) return;
        answer = null;
        if (Hammer.config().api.isEmpty()) {
            answer = new Answer(made, null, null, Lang.t("editor.code.offline"));
            return;
        }
        busy = true;
        try {
            CompletableFuture.runAsync(() -> {
                Answer a;
                try {
                    a = q.ask();
                } catch (Exception | LinkageError e) {
                    a = new Answer(made, null, null, Lang.t("editor.code.offline")); // no internet, the website is not there
                }
                answer = a;
                busy = false;
            });
        } catch (RuntimeException e) {
            busy = false;
            answer = new Answer(made, null, null, Lang.t("editor.code.offline"));
        }
    }

    private static String base() {
        return Hammer.config().api;
    }

    private static HttpResponse<String> send(HttpRequest.Builder b) throws Exception {
        if (http == null) http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();
        HttpRequest req = b.timeout(Duration.ofSeconds(10)).header("Accept", "application/json").header("User-Agent", "HammerClient/" + Hammer.version()).build();
        return http.sendAsync(req, HttpResponse.BodyHandlers.ofString()).get(12, TimeUnit.SECONDS);
    }

    private static JsonObject json(String body) {
        try {
            return Json.parse(body) instanceof JsonObject o ? o : new JsonObject();
        } catch (RuntimeException e) {
            return new JsonObject(); // a page of the hosting instead of an answer
        }
    }

    private static String word(JsonObject o, String key) {
        return o.get(key) instanceof JsonPrimitive p && p.isString() ? p.getAsString() : "";
    }

    /** The website's own sentence – but not a bare „Nie znaleziono” of one that does not know these codes yet. */
    private static String errorOf(JsonObject o, int status) {
        String e = word(o, "error");
        if (status >= 500 || e.isEmpty() || e.equals("Nie znaleziono")) return Lang.t("editor.code.offline");
        return e.length() > 160 ? e.substring(0, 160) : e;
    }

    /** For the tests: this answer came. */
    public static void set(Answer a) {
        busy = false;
        answer = a;
    }
}
