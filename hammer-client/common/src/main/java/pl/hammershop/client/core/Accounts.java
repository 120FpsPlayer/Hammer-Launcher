package pl.hammershop.client.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import pl.hammershop.client.Hammer;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/**
 * The real account behind a player on a server without Microsoft sign-in (offline mode, "non-premium"). Such a server
 * makes the player's id up from the nickname (a version 3 id), but capes, cosmetics, emotes and the Tab badge are all
 * kept under the real account (a version 4 id) – so nothing would be found and friends would not see each other's looks.
 * The nickname is asked about instead (GET accounts?names=…: which Hammer Launcher account has it), in small batches,
 * in the background, remembered for a while. A real id is used as it is and nothing is asked. On such a server anybody
 * may take any nickname: the worst that does is somebody else's cosmetics drawn on that player.
 * Nothing here can stall or break the game: every failure just means "not known".
 */
public final class Accounts {
    private static final long KEEP_MS = 10 * 60_000L;
    /** A nickname with no Hammer Launcher account is asked about again sooner – a friend may start the launcher meanwhile. */
    private static final long MISS_MS = 3 * 60_000L;
    private static final int BATCH = 80;
    private static final Pattern NAME = Pattern.compile("\\w{1,16}");

    private record Entry(String account, long at) {
    }

    private static final Map<String, Entry> CACHE = new ConcurrentHashMap<>();
    private static final Set<String> QUEUE = ConcurrentHashMap.newKeySet();
    private static final Set<String> PENDING = ConcurrentHashMap.newKeySet();
    private static volatile boolean busy;
    private static volatile long nextAt;
    private static int ticks;
    private static HttpClient http;

    private Accounts() {
    }

    /** Is this (32 hex digits) a real Minecraft account's id – the ones Microsoft sign-in gives are version 4? */
    public static boolean real(String id) {
        return id != null && id.length() == 32 && id.charAt(12) == '4';
    }

    /**
     * The account to look a player up under: their own id when it is a real one; on a server that made it up, the
     * Hammer Launcher account their nickname belongs to – or the made-up id while that is not known (yet). Called for
     * every drawn player and every name on the list – it never waits.
     */
    public static String of(String id, String name) {
        if (id == null || real(id) || name == null) return id;
        Config c = Hammer.config();
        if (c == null || c.api.isEmpty() || !NAME.matcher(name).matches()) return id;
        Entry e = CACHE.get(name);
        long now = System.currentTimeMillis();
        if ((e == null || now - e.at > (e.account == null ? MISS_MS : KEEP_MS)) && QUEUE.size() < 400 && !PENDING.contains(name)) QUEUE.add(name);
        return e == null || e.account == null ? id : e.account;
    }

    /** 20 times per second: every two seconds asks about the nicknames seen since the last time. */
    public static void tick() {
        if (++ticks % 40 != 0 || busy || QUEUE.isEmpty()) return;
        Config c = Hammer.config();
        if (c == null || c.api.isEmpty()) {
            QUEUE.clear();
            return;
        }
        long now = System.currentTimeMillis();
        if (now < nextAt) return;
        List<String> ask = new ArrayList<>();
        for (String name : QUEUE) {
            if (ask.size() >= BATCH) break;
            Entry known = CACHE.get(name);
            if (NAME.matcher(name).matches() && (known == null || now - known.at > (known.account == null ? MISS_MS : KEEP_MS))) ask.add(name);
            else QUEUE.remove(name);
        }
        QUEUE.removeAll(ask);
        if (ask.isEmpty()) return;
        PENDING.addAll(ask);
        busy = true;
        try {
            if (http == null) http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build();
            HttpRequest req = HttpRequest.newBuilder(URI.create(c.api + "/accounts?names=" + String.join(",", ask)))
                    .timeout(Duration.ofSeconds(8)).header("Accept", "application/json").header("User-Agent", "HammerClient/" + Hammer.version()).GET().build();
            http.sendAsync(req, HttpResponse.BodyHandlers.ofString()).orTimeout(10, TimeUnit.SECONDS).whenComplete((res, err) -> {
                try {
                    // a website from before this question: ask again much later
                    if (err == null && res.statusCode() == 404) {
                        nextAt = System.currentTimeMillis() + 30 * 60_000L;
                        return;
                    }
                    if (err != null || res.statusCode() != 200) throw new IllegalStateException(err != null ? String.valueOf(err.getMessage()) : "HTTP " + res.statusCode());
                    accept(ask, res.body());
                } catch (RuntimeException e) {
                    nextAt = System.currentTimeMillis() + 60_000L; // the website is unreachable: try again in a minute
                } finally {
                    PENDING.removeAll(ask);
                    busy = false;
                }
            });
        } catch (RuntimeException e) {
            PENDING.removeAll(ask);
            busy = false;
            nextAt = now + 60_000L;
        } catch (LinkageError e) {
            // a Java runtime without the HTTP client: players on such servers simply keep their made-up ids
            PENDING.removeAll(ask);
            busy = false;
            nextAt = Long.MAX_VALUE;
        }
    }

    /** Stores an answer {"accounts": {"&lt;name&gt;": "&lt;uuid&gt;"}}; every nickname asked about and not in it has no account. */
    public static void accept(List<String> asked, String body) {
        JsonElement root = JsonParser.parseString(body);
        if (!root.isJsonObject() || !(root.getAsJsonObject().get("accounts") instanceof JsonObject accounts)) throw new IllegalStateException("bad answer");
        long now = System.currentTimeMillis();
        for (String name : asked) {
            JsonElement v = accounts.get(name);
            String id = v != null && v.isJsonPrimitive() ? v.getAsString().replace("-", "").toLowerCase(java.util.Locale.ROOT) : null;
            CACHE.put(name, new Entry(id != null && id.matches("[0-9a-f]{32}") && real(id) ? id : null, now));
        }
    }

    /** Forgets every answer (the tests start clean). */
    public static void clear() {
        CACHE.clear();
        QUEUE.clear();
        PENDING.clear();
        nextAt = 0;
        busy = false;
    }
}
