package pl.hammershop.client.core;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.module.Modules;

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

/**
 * Who else plays on Hammer Client – for the badge in front of names in the player list (Tab): the hammer, with a + for Hammer+
 * (which the website knows by the account: it is there whatever game, mods or launcher that player uses).
 * The client tells the shop's server "this account is playing now" and asks about the accounts on the list, in small
 * batches, in the background, remembered for a while. The server only keeps that in memory for a few minutes.
 * Nothing here can stall or break the game: every failure just means "no badge".
 */
public final class Presence {
    public static final int NONE = 0;
    public static final int HAMMER = 1;
    public static final int PLUS = 2;

    private static final long KEEP_MS = 2 * 60_000L;
    /** "I am playing" is said again at least this often (the server forgets after five minutes). */
    private static final long BEAT_MS = 90_000L;
    private static final int BATCH = 80;

    /**
     * A "no badge" answer is asked again sooner: someone who joins together with us announces themselves a moment
     * after we first ask about them – their badge must not wait two minutes for that. 15 s, then 30 s, 1 min, 2 min.
     */
    private static final long MISS_MS = 15_000L;

    /** An answer: the badge, when it came and how many "no badge" answers in a row (0 for a badge). */
    private record Entry(int badge, long at, int misses) {
        boolean stale(long now) {
            return now - at > keep(badge, misses);
        }
    }

    /** How long an answer holds (ms): a badge two minutes; "no badge" 15 s, then 30 s, 1 min and 2 min when it stays so. */
    public static long keep(int badge, int misses) {
        return badge != NONE ? KEEP_MS : Math.min(KEEP_MS, MISS_MS << Math.max(0, Math.min(misses, 3)));
    }

    private static final Map<String, Entry> CACHE = new ConcurrentHashMap<>();
    private static final Set<String> QUEUE = ConcurrentHashMap.newKeySet();
    /** Being asked about right now – not queued again until the answer is in. */
    private static final Set<String> PENDING = ConcurrentHashMap.newKeySet();
    private static volatile boolean busy;
    private static volatile long nextAt;
    private static volatile long lastBeat;
    /** The website was told that this account wants no badge – once per game is enough: it writes that down. */
    private static volatile boolean hidden;
    /** When something other than the player list last asked who plays on Hammer Client (the emotes): the asking goes on a while. */
    private static volatile long wantedAt;
    private static int ticks;
    private static HttpClient http;

    private Presence() {
    }

    private static boolean on() {
        return Modules.tabBadge != null && Modules.tabBadge.enabled();
    }

    /**
     * Does the player let others know they play on Hammer Client ("Pokazuj innym, że gram na Hammer Client", on by
     * default)? Also with the badges switched off on their own screen – the players around need it to see their emotes.
     */
    private static boolean announcing() {
        return Modules.tabBadge != null && Modules.tabBadge.announce();
    }

    /** The badge of a player (account id as 32 hex digits). Called for every name on the list – it never waits. */
    public static int of(String uuid, boolean self) {
        Config c = Hammer.config();
        if (c == null || uuid == null || !on()) return NONE;
        if (self) return Modules.tabBadge.own() ? (Hammer.plus() ? PLUS : HAMMER) : NONE;
        if (c.api.isEmpty()) return NONE;
        // Only real (online-mode) accounts play on Hammer Launcher: their ids are version 4.
        if (uuid.length() != 32 || uuid.charAt(12) != '4') return NONE;
        Entry e = CACHE.get(uuid);
        if ((e == null || e.stale(System.currentTimeMillis())) && QUEUE.size() < 600 && !PENDING.contains(uuid)) QUEUE.add(uuid);
        return e == null ? NONE : e.badge;
    }

    /**
     * Does this player (account id as 32 hex digits) have Hammer+ running, as far as the website said lately? It asks
     * the same way the badge does, even with the badge in Tab switched off. Never waits.
     */
    public static boolean plus(String uuid) {
        return wanted(uuid) == PLUS;
    }

    /**
     * Does this player (account id as 32 hex digits) play on Hammer Client, with or without Hammer+, as far as the
     * website said lately? For the emotes (the free ones are played without Hammer+) – asked like {@link #plus}. Never waits.
     */
    public static boolean hammer(String uuid) {
        return wanted(uuid) != NONE;
    }

    /** The badge of a player asked about by something other than the player list: the asking goes on a while. */
    private static int wanted(String uuid) {
        Config c = Hammer.config();
        if (c == null || uuid == null || c.api.isEmpty() || uuid.length() != 32 || uuid.charAt(12) != '4') return NONE;
        wantedAt = System.currentTimeMillis();
        Entry e = CACHE.get(uuid);
        if ((e == null || e.stale(System.currentTimeMillis())) && QUEUE.size() < 600 && !PENDING.contains(uuid)) QUEUE.add(uuid);
        return e == null ? NONE : e.badge;
    }

    /** How many of these accounts are known to play on Hammer Client (the player counts as one). */
    public static int count(List<String> uuids, String self) {
        int n = 0;
        for (String id : uuids) if (of(id, id.equals(self)) != NONE || id.equals(self)) n++;
        return n;
    }

    /** 20 times per second: every two seconds asks about the names seen since the last time, and says "I am here". */
    public static void tick() {
        if (++ticks % 40 != 0 || busy) return;
        Config c = Hammer.config();
        Game game = Hammer.game();
        long now = System.currentTimeMillis();
        boolean wanted = now - wantedAt < 10_000L;
        // „Pokazuj innym, że gram na Hammer Client” is off: said once, because the badge of Hammer+ is there without us saying a word
        boolean hide = !announcing() && Modules.tabBadge != null && !hidden;
        if (c == null || c.api.isEmpty() || !(on() || wanted || announcing() || hide) || !game.inWorld() || game.alone()) {
            QUEUE.clear();
            return;
        }
        if (now < nextAt) return;
        String me = announcing() ? game.playerUuid() : "";
        boolean beat = !me.isEmpty() && now - lastBeat > BEAT_MS;
        if (QUEUE.isEmpty() && !beat && !hide) return;
        List<String> ask = new ArrayList<>();
        for (String id : QUEUE) {
            if (ask.size() >= BATCH) break;
            Entry known = CACHE.get(id);
            if (id.matches("[0-9a-f]{32}") && (known == null || known.stale(now))) ask.add(id);
            else QUEUE.remove(id);
        }
        QUEUE.removeAll(ask);
        if (ask.isEmpty() && !beat && !hide) return;
        PENDING.addAll(ask);
        busy = true;
        try {
            if (http == null) http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build();
            // Off the game's thread: "I am playing" goes with the player's own launcher session (signing in when there
            // is none yet) – the website then counts it however many players share this internet address.
            java.util.concurrent.CompletableFuture.runAsync(() -> {
                try {
                    String session = "";
                    if (!me.isEmpty() || hide) {
                        try {
                            session = Friends.session();
                        } catch (Exception e) {
                            // no sign-in (an offline account) or no website: said without it, as before
                        }
                    }
                    HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(c.api + "/presence"))
                            .timeout(Duration.ofSeconds(8)).header("Accept", "application/json").header("Content-Type", "application/json")
                            .header("User-Agent", "HammerClient/" + Hammer.version());
                    if (!session.isEmpty()) b.header("X-Hammer-Session", session);
                    HttpResponse<String> res = http.sendAsync(b.PUT(HttpRequest.BodyPublishers.ofString(request(me, ask, hide && !session.isEmpty()))).build(), HttpResponse.BodyHandlers.ofString())
                            .get(10, TimeUnit.SECONDS);
                    if (res.statusCode() != 200) throw new IllegalStateException("HTTP " + res.statusCode());
                    accept(ask, res.body());
                    if (!me.isEmpty()) {
                        lastBeat = System.currentTimeMillis();
                        hidden = false;
                    } else if (hide) {
                        hidden = true;
                        lastBeat = 0; // (switched on again: said at once)
                    }
                } catch (Exception e) {
                    nextAt = System.currentTimeMillis() + 60_000L; // the shop is unreachable: try again in a minute
                } finally {
                    PENDING.removeAll(ask);
                    busy = false;
                }
            });
        } catch (RuntimeException e) {
            PENDING.removeAll(ask);
            busy = false;
            nextAt = System.currentTimeMillis() + 60_000L;
        } catch (LinkageError e) {
            // a Java runtime without the HTTP client: other players simply get no badge
            PENDING.removeAll(ask);
            busy = false;
            nextAt = Long.MAX_VALUE;
        }
    }

    /** {"me": "<uuid>" | null, "uuids": [...]} – and "hidden": true when this account wants no badge (it counts only with its own session). */
    public static String request(String me, List<String> ask, boolean hide) {
        JsonObject body = new JsonObject();
        if (me == null || me.isEmpty()) body.add("me", com.google.gson.JsonNull.INSTANCE);
        else body.addProperty("me", me);
        JsonArray list = new JsonArray();
        for (String id : ask) list.add(new com.google.gson.JsonPrimitive(id)); // JsonArray.add(String) came with Gson 2.4 – 1.8.9 brings 2.2.4
        body.add("uuids", list);
        if (hide && (me == null || me.isEmpty())) body.addProperty("hidden", true);
        return body.toString();
    }

    /** Stores an answer {"players": {"&lt;uuid&gt;": "h" | "p"}}; everyone asked about and not in it has no badge. */
    public static void accept(List<String> asked, String body) {
        JsonObject players = null;
        JsonElement root = pl.hammershop.client.core.Json.parse(body);
        if (root.isJsonObject() && root.getAsJsonObject().get("players") instanceof JsonObject o) players = o;
        if (players == null) throw new IllegalStateException("bad answer");
        long now = System.currentTimeMillis();
        for (String id : asked) {
            JsonElement v = players.get(id);
            String kind = v != null && v.isJsonPrimitive() ? v.getAsString() : "";
            int badge = "p".equals(kind) ? PLUS : "h".equals(kind) ? HAMMER : NONE;
            Entry before = CACHE.get(id);
            CACHE.put(id, new Entry(badge, now, badge != NONE ? 0 : before != null && before.badge == NONE ? before.misses + 1 : 0));
        }
    }

    /** Forgets every answer (the tests start clean). */
    public static void clear() {
        CACHE.clear();
        QUEUE.clear();
        PENDING.clear();
        lastBeat = 0;
        nextAt = 0;
        wantedAt = 0;
        hidden = false;
    }
}
