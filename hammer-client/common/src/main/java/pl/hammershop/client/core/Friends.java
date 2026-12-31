package pl.hammershop.client.core;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/**
 * Hammer Launcher's friends inside the game: the same list as in the launcher (Hammer's website), invitations by nick,
 * and „come and play with me” – a friend gets a line in their chat with [Dołącz] that connects them to your server.
 *
 * <p>Nothing is sent until the player switches friends on – in the launcher, or in the game (the friends screen asks once). Then the client
 * signs in the way the launcher does – the game's Minecraft sign-in goes to Hammer's website once, which checks it with
 * Mojang and forgets it, and answers with a session for a few days – and asks for the list every 45 seconds while the
 * player is in a world (every 10 s while the list is open). The session is kept in memory only.
 */
public final class Friends {
    private static final long POLL_MS = 45_000L;
    private static final long POLL_OPEN_MS = 10_000L;
    private static final long RETRY_MS = 60_000L;
    private static final Pattern MC = Pattern.compile("[0-9a-f]{32}");
    private static final Pattern NAME = Pattern.compile("\\w{1,16}");
    private static final Pattern SERVER = Pattern.compile("[\\w.-]{1,100}(:\\d{1,5})?");
    /** The client command a click in chat runs to join a friend's server. */
    public static final String COMMAND = "hammerfriend";

    public record Friend(String mc, String name, String status, String server, String hosting, long seen) {
        public boolean online() {
            return !status.equals("offline");
        }
    }

    public record Person(String mc, String name, long at) {
    }

    public record Call(String mc, String name, String server, long at) {
    }

    /** One answer of the website: the friends (playing first), invitations to me and from me, and calls to me. */
    public record List_(List<Friend> friends, List<Person> incoming, List<Person> outgoing, List<Call> calls) {
        static final List_ EMPTY = new List_(List.of(), List.of(), List.of(), List.of());
    }

    private static volatile List_ list = List_.EMPTY;
    /** The accounts of the list, for the many who ask while a frame is drawn; made anew with each new list. */
    private static volatile Set<String> accounts = Set.of();
    private static volatile List_ accountsOf = List_.EMPTY;
    private static volatile boolean loaded;
    private static volatile String session = "";
    private static volatile long sessionUntil;
    private static volatile String account = "";
    private static volatile boolean busy;
    private static volatile long nextAt;
    /** What the last action said ("Wysłano zaproszenie…", an error) and when. */
    private static volatile String message = "";
    private static volatile boolean messageBad;
    private static volatile long messageAt;
    /** Calls and invitations already told about in chat. */
    private static final Set<String> told = new HashSet<>();
    private static boolean firstList = true;
    private static volatile boolean screenOpen;
    /** A new list came (on the HTTP thread): its news go to chat on the game's thread. */
    private static volatile boolean fresh;
    private static HttpClient http;

    private Friends() {
    }

    /** The player switched friends on in the game, and the launcher gave the website's address. */
    public static boolean enabled() {
        Config c = Hammer.config();
        return c != null && c.friendsOn() && !c.api.isEmpty();
    }

    public static boolean available() {
        Config c = Hammer.config();
        return c != null && !c.api.isEmpty();
    }

    /** Switches friends on (the player agreed on the friends screen) and asks for the list right away. */
    public static void enable() {
        Config c = Hammer.config();
        if (c == null) return;
        c.friends = true;
        c.friendsDecided = true;
        c.markDirty();
        nextAt = 0;
    }

    public static void disable() {
        Config c = Hammer.config();
        if (c == null) return;
        c.friends = false;
        c.friendsDecided = true;
        c.markDirty();
        session = "";
        list = List_.EMPTY;
        loaded = false;
    }

    public static List_ list() {
        return list;
    }

    /** This account (32 hex digits) is a friend. */
    public static boolean isFriend(String account) {
        List_ now = list;
        if (now != accountsOf) {
            Set<String> next = new HashSet<>();
            for (Friend f : now.friends()) next.add(f.mc());
            accounts = next;
            accountsOf = now;
        }
        return !accounts.isEmpty() && accounts.contains(account);
    }

    /** Tests: these are the friends. */
    public static void put(List_ next) {
        list = next;
    }

    public static boolean loaded() {
        return loaded;
    }

    public static boolean busy() {
        return busy;
    }

    public static String message() {
        return System.currentTimeMillis() - messageAt < 6000 ? message : "";
    }

    public static boolean messageBad() {
        return messageBad;
    }

    /** The friends screen is open: ask more often, and once now. */
    public static void screenOpen(boolean open) {
        if (open && !screenOpen) nextAt = 0;
        screenOpen = open;
    }

    /** 20 times per second. */
    public static void tick() {
        if (fresh) {
            fresh = false;
            tell(list);
        }
        if (busy || !enabled()) return;
        Game g = Hammer.game();
        if (!g.inWorld() && !screenOpen) return;
        long now = System.currentTimeMillis();
        if (now < nextAt) return;
        nextAt = now + (screenOpen ? POLL_OPEN_MS : POLL_MS);
        run("GET", null, false);
    }

    // ───────────── actions ─────────────

    /** An invitation by Minecraft nickname. */
    public static void invite(String name) {
        String n = name == null ? "" : name.trim();
        if (!NAME.matcher(n).matches()) {
            say(Lang.t("friends.bad_name"), true);
            return;
        }
        JsonObject body = new JsonObject();
        body.addProperty("name", n);
        run("POST", body, true);
    }

    /** accept · decline · remove · cancel · dismiss (a call). */
    public static void act(String action, String mc) {
        if (mc == null || !MC.matcher(mc).matches()) return;
        JsonObject body = new JsonObject();
        body.addProperty("action", action);
        body.addProperty("mc", mc);
        run("POST", body, false);
    }

    /** „Come and play with me” on the server the player is on. */
    public static void call(String mc, String server) {
        if (mc == null || !MC.matcher(mc).matches() || server == null || !SERVER.matcher(server.trim()).matches()) return;
        JsonObject body = new JsonObject();
        body.addProperty("action", "call");
        body.addProperty("mc", mc);
        body.addProperty("server", server.trim());
        run("POST", body, true);
    }

    /** A server address a friend can be asked to (not singleplayer, not a LAN address). */
    public static boolean callable(String server) {
        if (server == null || server.isEmpty() || server.startsWith("sp:")) return false;
        String s = server.toLowerCase(Locale.ROOT);
        if (s.startsWith("127.") || s.startsWith("localhost") || s.startsWith("192.168.") || s.startsWith("10.")) return false;
        return SERVER.matcher(server).matches();
    }

    // ───────────── talking to the website ─────────────

    private static void run(String method, JsonObject body, boolean answer) {
        Config c = Hammer.config();
        if (c == null || c.api.isEmpty() || busy) return;
        busy = true;
        CompletableFuture.runAsync(() -> {
            try {
                for (int attempt = 0; attempt < 2; attempt++) {
                    if (session.isEmpty() || System.currentTimeMillis() > sessionUntil - 3_600_000L) signIn(c);
                    HttpResponse<String> res = send(c, method, body, true);
                    if (res.statusCode() == 401 && attempt == 0) {
                        session = ""; // ran out or the website started over: sign in once more
                        continue;
                    }
                    JsonObject o = json(res.body());
                    if (res.statusCode() != 200) {
                        say(errorOf(o, res.statusCode()), true);
                        break;
                    }
                    if (o.has("friends")) accept(o);
                    else if (answer && o.has("state")) {
                        String name = str(o, "name");
                        say(switch (str(o, "state")) {
                            case "friends" -> Lang.t("friends.now_friends", name);
                            case "already" -> Lang.t("friends.already", name);
                            case "called" -> Lang.t("friends.called", name);
                            default -> Lang.t("friends.sent", name);
                        }, false);
                        nextAt = 0; // show the change at once
                    }
                    break;
                }
            } catch (SignInException e) {
                say(e.getMessage(), true);
                nextAt = System.currentTimeMillis() + RETRY_MS;
            } catch (Exception e) {
                say(Lang.t("friends.offline"), true);
                nextAt = System.currentTimeMillis() + RETRY_MS;
            } finally {
                busy = false;
            }
        });
    }

    static final class SignInException extends Exception {
        SignInException(String message) {
            super(message);
        }
    }

    /**
     * The website session for other things that need to say who the player is (the emotes): signs in the same way when
     * there is none yet (or it runs out soon). Blocking – call it off the game's thread. Throws when it cannot.
     */
    static synchronized String session() throws Exception {
        Config c = Hammer.config();
        if (c == null || c.api.isEmpty()) throw new IllegalStateException("no website");
        if (session.isEmpty() || System.currentTimeMillis() > sessionUntil - 3_600_000L) signIn(c);
        return session;
    }

    /** The session signed in already, or "" – never waits (the emote poll sends it along when there is one). */
    static String cachedSession() {
        return System.currentTimeMillis() < sessionUntil - 3_600_000L ? session : "";
    }

    /** The account the session is for (32 hex digits), "" before the first sign-in. */
    static String account() {
        return account;
    }

    /** The website did not take the session (401): the next {@link #session()} signs in again. */
    static void forgetSession() {
        session = "";
    }

    private static void signIn(Config c) throws Exception {
        String token = Hammer.platform().accessToken();
        // an offline (cracked or dev) account has no real sign-in to prove who it is
        if (token == null || token.length() < 20) throw new SignInException(Lang.t("friends.signin"));
        HttpRequest req = HttpRequest.newBuilder(URI.create(c.api + "/session"))
                .timeout(Duration.ofSeconds(12)).header("Accept", "application/json").header("Content-Type", "application/json")
                .header("User-Agent", "HammerClient/" + Hammer.version()).header("X-Minecraft-Token", token)
                .POST(HttpRequest.BodyPublishers.ofString("{}")).build();
        HttpResponse<String> res = client().send(req, HttpResponse.BodyHandlers.ofString());
        JsonObject o = json(res.body());
        if (res.statusCode() != 200 || str(o, "session").isEmpty()) {
            throw new SignInException(res.statusCode() == 401 ? Lang.t("friends.signin") : errorOf(o, res.statusCode()));
        }
        session = str(o, "session");
        account = MC.matcher(str(o, "mc")).matches() ? str(o, "mc") : "";
        long until = o.has("until") && o.get("until").isJsonPrimitive() ? o.get("until").getAsLong() : 0;
        sessionUntil = until > 0 ? until : System.currentTimeMillis() + 86_400_000L;
    }

    private static HttpResponse<String> send(Config c, String method, JsonObject body, boolean withSession) throws Exception {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(c.api + "/friends"))
                .timeout(Duration.ofSeconds(12)).header("Accept", "application/json").header("User-Agent", "HammerClient/" + Hammer.version());
        if (withSession) b.header("X-Hammer-Session", session);
        if (body == null) b.method(method, HttpRequest.BodyPublishers.noBody());
        else b.header("Content-Type", "application/json").method(method, HttpRequest.BodyPublishers.ofString(body.toString()));
        return client().sendAsync(b.build(), HttpResponse.BodyHandlers.ofString()).get(15, TimeUnit.SECONDS);
    }

    private static HttpClient client() {
        if (http == null) http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();
        return http;
    }

    private static void say(String text, boolean bad) {
        message = text == null ? "" : text;
        messageBad = bad;
        messageAt = System.currentTimeMillis();
    }

    private static String errorOf(JsonObject o, int status) {
        String e = str(o, "error");
        if (!e.isEmpty()) return e.length() > 160 ? e.substring(0, 160) : e;
        return status == 429 ? Lang.t("friends.slow") : Lang.t("friends.offline");
    }

    // ───────────── reading the answer (nothing in it is trusted blindly) ─────────────

    private static void accept(JsonObject o) {
        List_ next = read(o);
        list = next;
        loaded = true;
        fresh = true;
    }

    /** For the tests and their pictures: this answer as the list. */
    static void set(String answer) {
        list = read(json(answer));
        loaded = true;
    }

    /** The website's friends answer, every field checked. */
    public static List_ read(JsonObject o) {
        List<Friend> friends = new ArrayList<>();
        for (JsonObject f : objects(o, "friends", 200)) {
            String mc = str(f, "mc");
            if (!MC.matcher(mc).matches()) continue;
            String status = str(f, "status");
            if (!status.equals("online") && !status.equals("playing")) status = "offline";
            String server = status.equals("playing") ? str(f, "server") : "";
            if (!SERVER.matcher(server).matches()) server = "";
            String hosting = "";
            if (status.equals("playing") && f.has("hosting") && f.get("hosting").isJsonObject()) {
                String domain = str(f.getAsJsonObject("hosting"), "domain").toLowerCase(Locale.ROOT);
                if (domain.matches("[a-z0-9-]{1,63}(\\.[a-z0-9-]{1,63})+")) hosting = domain;
            }
            long seen = f.has("seen") && f.get("seen").isJsonPrimitive() && f.get("seen").getAsJsonPrimitive().isNumber() ? f.get("seen").getAsLong() : 0;
            friends.add(new Friend(mc, name(f), status, server, hosting, seen));
        }
        return new List_(friends, people(o, "incoming"), people(o, "outgoing"), calls(o));
    }

    private static List<Person> people(JsonObject o, String key) {
        List<Person> out = new ArrayList<>();
        for (JsonObject p : objects(o, key, 100)) {
            String mc = str(p, "mc");
            if (MC.matcher(mc).matches()) out.add(new Person(mc, name(p), num(p, "at")));
        }
        return out;
    }

    private static List<Call> calls(JsonObject o) {
        List<Call> out = new ArrayList<>();
        for (JsonObject p : objects(o, "calls", 20)) {
            String mc = str(p, "mc");
            String server = str(p, "server");
            if (MC.matcher(mc).matches() && SERVER.matcher(server).matches()) out.add(new Call(mc, name(p), server, num(p, "at")));
        }
        return out;
    }

    private static String name(JsonObject o) {
        String n = str(o, "name");
        return NAME.matcher(n).matches() ? n : "?";
    }

    /** New calls and invitations as lines in chat – once each. */
    private static void tell(List_ l) {
        boolean first = firstList;
        firstList = false;
        var p = Hammer.platform();
        if (p == null || !Hammer.game().inWorld()) return;
        for (Call c : l.calls()) {
            String key = "call:" + c.mc() + ":" + c.at();
            if (!told.add(key)) continue;
            p.localChatAction(Lang.t("friends.chat_call", c.name(), c.server()), Lang.t("friends.join"), COMMAND + " join " + c.mc() + " " + c.server(), Lang.t("friends.join_hint", c.server()));
            p.pingSound();
        }
        int added = 0;
        String who = "";
        for (Person in : l.incoming()) {
            if (told.add("in:" + in.mc() + ":" + in.at())) {
                added++;
                who = in.name();
            }
        }
        if (added == 1 && !first) p.localChatAction(Lang.t("friends.chat_invite", who), Lang.t("friends.open"), COMMAND + " open", Lang.t("friends.open"));
        else if (added > 0) p.localChatAction(Lang.t("friends.chat_invites", added), Lang.t("friends.open"), COMMAND + " open", Lang.t("friends.open"));
    }

    /**
     * "hammerfriend join &lt;mc&gt; &lt;server&gt;" / "hammerfriend open" – what a click in chat runs; {@code null} when the
     * command is not ours, else {"join", mc, server} or {"open"}.
     */
    public static String[] parse(String command) {
        if (command == null) return null;
        String c = command.startsWith("/") ? command.substring(1) : command;
        if (!c.equals(COMMAND) && !c.startsWith(COMMAND + " ")) return null;
        String[] p = c.split(" ");
        if (p.length == 4 && p[1].equals("join") && MC.matcher(p[2]).matches() && SERVER.matcher(p[3]).matches()) return new String[] {"join", p[2], p[3]};
        return new String[] {"open"};
    }

    // ───────────── JSON helpers ─────────────

    private static JsonObject json(String body) {
        try {
            JsonElement e = pl.hammershop.client.core.Json.parse(body == null ? "" : body);
            return e != null && e.isJsonObject() ? e.getAsJsonObject() : new JsonObject();
        } catch (RuntimeException e) {
            return new JsonObject();
        }
    }

    private static List<JsonObject> objects(JsonObject o, String key, int max) {
        List<JsonObject> out = new ArrayList<>();
        if (o == null || !o.has(key) || !o.get(key).isJsonArray()) return out;
        JsonArray a = o.getAsJsonArray(key);
        for (JsonElement e : a) {
            if (out.size() >= max) break;
            if (e != null && e.isJsonObject()) out.add(e.getAsJsonObject());
        }
        return out;
    }

    private static String str(JsonObject o, String key) {
        if (o == null || !o.has(key) || !o.get(key).isJsonPrimitive()) return "";
        String s = o.get(key).getAsString();
        return s.replaceAll("\\u00a7.?", "").replaceAll("\\p{Cntrl}", "").trim(); // colour codes and control characters out
    }

    private static long num(JsonObject o, String key) {
        try {
            return o.has(key) && o.get(key).isJsonPrimitive() ? o.get(key).getAsLong() : 0;
        } catch (RuntimeException e) {
            return 0;
        }
    }
}
