package pl.hammershop.client.core;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import pl.hammershop.client.Hammer;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ThreadLocalRandom;
import java.util.regex.Pattern;

/**
 * „Czat ze znajomymi” in the game – the very conversations of Hammer Launcher (the website: hammershop-bot src/web/chat.js):
 * messages between friends and in groups, answered without leaving Minecraft. Only with friends switched on
 * ({@link Friends}: in the launcher or here); nothing of it goes to the server one plays on.
 *
 * <p>A thread of its own asks the website one question at a time, which waits there up to 25 seconds for something new – a
 * message is here at once, and nothing is asked every second. What comes back is handed to the game's thread
 * ({@link #tick}); everything here but that queue belongs to the game's thread.
 */
public final class Chats {
    public static final int WAIT = 25;
    private static final int KEEP = 300; // messages held per conversation
    private static final long TYPING_MS = 6000;
    private static final long TYPING_GAP_MS = 3000;
    private static final long[] RETRY_MS = {4000, 10_000, 30_000, 60_000};
    private static final Pattern MC = Pattern.compile("[0-9a-f]{32}");
    private static final Pattern ROOM = Pattern.compile("[dg]_[0-9a-f]{16}");
    private static final Pattern NAME = Pattern.compile("\\w{1,16}");
    private static final Pattern SERVER = Pattern.compile("[a-z0-9-]{1,63}(\\.[a-z0-9-]{1,63})+(:\\d{1,5})?");
    private static final Pattern VERSION = Pattern.compile("\\d{1,2}\\.\\d{1,3}(\\.\\d{1,3})?");
    /** Why somebody reports a message, as the website names it. */
    public static final String[] REASONS = {"obraza", "oszustwo", "spam", "inne"};

    /** OFF: friends are not switched on (or no launcher). DISABLED: the player switched the chat off. */
    public enum Status { OFF, CONNECTING, ON, OFFLINE, MISSING, SIGNIN, DISABLED }

    /** „Come and play”: a server to join with one click. */
    public record Join(String server, String version, String name) {
    }

    /** A message; `sys` (null = somebody wrote it) is a line of the group itself: create, name, add, kick, leave, owner. */
    public record Message(long id, String by, long at, String text, Join join, String sys, String who, String name, boolean gone, String nonce) {
    }

    /** What was sent and has not come back yet; `failed` says why it did not go. */
    public static final class Pending {
        public final String nonce;
        public final String text;
        public final Join join;
        public final long at;
        public String failed = "";

        Pending(String nonce, String text, Join join, long at) {
            this.nonce = nonce;
            this.text = text;
            this.join = join;
            this.at = at;
        }
    }

    public static final class Room {
        public final String id;
        public final boolean group;
        public String name = "";
        public String icon = "users";
        public String owner = "";
        public List<String> members = List.of();
        public int unread;
        public boolean muted;
        public Message last;
        public boolean can = true;
        public String why = "";
        /** What is held of it, oldest first – asked for when it is opened. */
        public final List<Message> messages = new ArrayList<>();
        public boolean loaded;
        public boolean more;
        boolean loading;

        Room(String id) {
            this.id = id;
            this.group = id.startsWith("g_");
        }

        /** The other one of a conversation of two. */
        public String other() {
            for (String m : members) if (!m.equals(me)) return m;
            return me;
        }

        public String title() {
            return group ? name : nameOf(other());
        }
    }

    /** A message to tell about on the screen. */
    public record Note(String room, String from, String group, String text, boolean join, long at) {
    }

    private static final Map<String, Room> ROOMS = new HashMap<>();
    private static final Map<String, String> PEOPLE = new HashMap<>();
    private static final Map<String, Long> TYPING = new HashMap<>(); // "room mc" → until
    private static final Map<String, List<Pending>> PENDING = new HashMap<>(); // room, or "@" + a friend's account
    private static final Deque<Note> NOTES = new ArrayDeque<>();
    private static final Set<String> BLOCKED = new HashSet<>();
    private static final ConcurrentLinkedQueue<Runnable> DONE = new ConcurrentLinkedQueue<>();
    private static volatile String me = "";
    private static Status status = Status.OFF;
    private static String ban = "";
    private static long rev;
    private static int maxText = 500;
    private static int maxMembers = 20;
    /** The conversation on the screen: nothing is told about it, and it is read. */
    private static String open = "";
    private static String message = "";
    private static boolean messageBad;
    private static long messageAt;
    private static long typedAt;
    /** Goes up with every change, for a screen that keeps what it worked out. */
    private static int changes;

    /** The thread that asks – another number means it is over. */
    private static volatile int run;
    private static boolean running;
    private static HttpClient http;
    private static java.util.concurrent.ExecutorService sender;

    private Chats() {
    }

    // ───────────── what the screens read ─────────────

    public static Status status() {
        return status;
    }

    public static String ban() {
        return ban;
    }

    public static int maxText() {
        return maxText;
    }

    public static int maxMembers() {
        return maxMembers;
    }

    public static String me() {
        return me;
    }

    public static int changes() {
        return changes;
    }

    /** The conversations, the one with the newest message first. */
    public static List<Room> rooms() {
        List<Room> out = new ArrayList<>(ROOMS.values());
        out.sort((a, b) -> Long.compare(b.last == null ? 0 : b.last.at(), a.last == null ? 0 : a.last.at()));
        return out;
    }

    public static Room room(String id) {
        return ROOMS.get(id);
    }

    /** The conversation with this friend – null before the first message. */
    public static Room with(String mc) {
        for (Room r : ROOMS.values()) if (!r.group && r.members.contains(mc)) return r;
        return null;
    }

    public static String nameOf(String mc) {
        String n = PEOPLE.get(mc);
        if (n != null) return n;
        for (Friends.Friend f : Friends.list().friends()) if (f.mc().equals(mc)) return f.name();
        return "?";
    }

    public static boolean blocked(String mc) {
        return BLOCKED.contains(mc);
    }

    /** Messages not read yet, muted conversations left out. */
    public static int unread() {
        int n = 0;
        for (Room r : ROOMS.values()) if (!r.muted) n += r.unread;
        return n;
    }

    /** Who writes there right now. */
    public static List<String> typing(String room) {
        long now = System.currentTimeMillis();
        List<String> out = new ArrayList<>();
        for (Map.Entry<String, Long> e : TYPING.entrySet()) if (e.getValue() > now && e.getKey().startsWith(room + " ")) out.add(nameOf(e.getKey().substring(room.length() + 1)));
        return out;
    }

    public static List<Pending> pending(String key) {
        return PENDING.getOrDefault(key, List.of());
    }

    /** The newest message to tell about, or null; {@link #noteSeen} takes it away. */
    public static Note note() {
        return NOTES.peekLast();
    }

    public static int notes() {
        return NOTES.size();
    }

    public static void noteSeen() {
        NOTES.clear();
    }

    /** What the last action said, for a few seconds. */
    public static String message() {
        return System.currentTimeMillis() - messageAt < 6000 ? message : "";
    }

    public static boolean messageBad() {
        return messageBad;
    }

    private static void say(String text, boolean bad) {
        message = text == null ? "" : text;
        messageBad = bad;
        messageAt = System.currentTimeMillis();
    }

    // ───────────── the game's loop ─────────────

    /** 20 times per second. */
    public static void tick() {
        for (Runnable r = DONE.poll(); r != null; r = DONE.poll()) r.run();
        boolean want = Friends.enabled();
        if (want && !running && mayAsk(System.currentTimeMillis())) start();
        else if (!want && status != Status.OFF) {
            stop();
            clear();
        }
        if (!TYPING.isEmpty()) {
            long now = System.currentTimeMillis();
            TYPING.values().removeIf(until -> until <= now);
        }
    }

    /** A chat that was switched off for the account may be on again (in the launcher, on another computer): looked at once a minute. */
    static final long ASK_AGAIN_MS = 60_000;
    private static long offAt;

    static boolean mayAsk(long now) {
        return status != Status.DISABLED || now - offAt >= ASK_AGAIN_MS || now < offAt;
    }

    private static void start() {
        running = true;
        int mine = ++run;
        if (status != Status.ON && status != Status.DISABLED) status = Status.CONNECTING; // (still off until the website says otherwise)
        Thread t = new Thread(() -> ask(mine), "Hammer Chat");
        t.setDaemon(true); // (never keeps the game from closing)
        t.start();
    }

    private static void stop() {
        run++;
        running = false;
    }

    /** The asking thread. It holds nothing of the chat itself: what came goes to the game's thread. */
    private static void ask(int mine) {
        long since = 0;
        long heard = 0; // the last ping („Pingi”: friends' marks come with the same answers)
        int fails = 0;
        while (mine == run) {
            long asked = System.currentTimeMillis();
            long sleep = 0;
            try {
                JsonObject o = call("GET", "/chat?since=" + since + "&wait=" + (since == 0 ? 0 : WAIT) + "&pings=" + heard, null, WAIT + 15);
                if (mine != run) return;
                fails = 0;
                boolean first = since == 0;
                since = Math.max(1, num(o, "rev"));
                List<JsonObject> marks = objects(o, "pings", 20);
                for (JsonObject p : marks) heard = Math.max(heard, num(p, "id"));
                me = Friends.account();
                DONE.add(() -> {
                    if (mine == run) accept(o, first);
                });
                if (flag(o, "off")) return; // switched off: nothing to ask until the player switches it on
                if (!first && objects(o, "rooms", 1).isEmpty() && objects(o, "typing", 1).isEmpty() && marks.isEmpty() && System.currentTimeMillis() - asked < 1000) sleep = 2000; // let go at once with nothing in it: not in a circle
            } catch (Refused e) {
                fails++;
                boolean missing = e.status == 404;
                sleep = missing ? 15 * 60_000L : RETRY_MS[Math.min(fails, RETRY_MS.length) - 1];
                trouble(mine, missing ? Status.MISSING : Status.OFFLINE, fails);
            } catch (Friends.SignInException e) {
                fails++;
                sleep = 60_000;
                trouble(mine, Status.SIGNIN, 2);
            } catch (Exception | LinkageError e) {
                fails++;
                sleep = RETRY_MS[Math.min(fails, RETRY_MS.length) - 1];
                trouble(mine, Status.OFFLINE, fails);
            }
            if (sleep > 0) {
                try {
                    Thread.sleep(sleep);
                } catch (InterruptedException e) {
                    return;
                }
            }
        }
    }

    /** One lost question is nothing to show – the next one comes in a moment. */
    private static void trouble(int mine, Status what, int fails) {
        DONE.add(() -> {
            if (mine != run || (status == Status.ON && what == Status.OFFLINE && fails < 2) || status == Status.DISABLED) return;
            status = what;
            changes++;
        });
    }

    // ───────────── the website's answer (nothing in it is trusted blindly) ─────────────

    /** What is new, into the list. `first`: everything there is – it tells about nothing. */
    static void accept(JsonObject o, boolean first) {
        changes++;
        if (flag(o, "off")) {
            clear();
            status = Status.DISABLED;
            offAt = System.currentTimeMillis();
            running = false;
            return;
        }
        long before = rev;
        boolean all = first || flag(o, "reset");
        if (all) for (Room r : ROOMS.values()) forget(r);
        status = Status.ON;
        people(o);
        if (o.get("limits") instanceof JsonObject l) {
            maxText = (int) Math.max(50, Math.min(2000, num(l, "text")));
            maxMembers = (int) Math.max(2, Math.min(100, num(l, "members")));
        }
        for (JsonObject r : objects(o, "rooms", 400)) {
            Room room = takeRoom(r);
            if (room == null) continue;
            List<Message> fresh = messages(r);
            if (flag(r, "more")) forget(room); // more than one answer holds: asked for again when it is open
            else merge(room, fresh);
            if (all || room.muted || room.unread == 0 || room.id.equals(open)) continue;
            Message news = null;
            for (Message m : fresh) if (m.id() > before && m.sys() == null && !m.gone() && !m.by().equals(me)) news = m;
            if (news != null) {
                NOTES.addLast(new Note(room.id, nameOf(news.by()), room.group ? room.name : "", news.text(), news.join() != null, System.currentTimeMillis()));
                while (NOTES.size() > 20) NOTES.removeFirst();
            }
        }
        if (o.get("ids") instanceof JsonArray ids) {
            Set<String> there = new HashSet<>();
            for (JsonElement e : ids) if (e.isJsonPrimitive()) there.add(e.getAsString());
            ROOMS.keySet().removeIf(id -> !there.contains(id));
        }
        NOTES.removeIf(n -> !ROOMS.containsKey(n.room()) || ROOMS.get(n.room()).unread == 0); // read in the launcher meanwhile
        if (o.get("blocks") instanceof JsonArray list) {
            BLOCKED.clear();
            for (JsonElement e : list) if (e.isJsonPrimitive()) BLOCKED.add(e.getAsString());
        }
        ban = str(o, "ban", 300);
        for (JsonObject p : objects(o, "pings", 20)) Pings.accept(p);
        TYPING.clear();
        long now = System.currentTimeMillis();
        for (JsonObject t : objects(o, "typing", 50)) TYPING.put(str(t, "room", 20) + " " + str(t, "mc", 32), now + TYPING_MS);
        rev = Math.max(num(o, "rev"), all ? 0 : rev);
        Room shown = ROOMS.get(open);
        if (shown != null && !shown.loaded) load(shown, false);
    }

    private static void forget(Room r) {
        r.messages.clear();
        r.loaded = false;
        r.more = false;
    }

    private static void people(JsonObject o) {
        if (!(o.get("people") instanceof JsonObject p)) return;
        for (Map.Entry<String, JsonElement> e : p.entrySet()) {
            if (!MC.matcher(e.getKey()).matches() || !e.getValue().isJsonPrimitive()) continue;
            String n = e.getValue().getAsString();
            if (NAME.matcher(n).matches()) PEOPLE.put(e.getKey(), n);
        }
    }

    private static Room takeRoom(JsonObject o) {
        String id = str(o, "id", 20);
        if (!ROOM.matcher(id).matches()) return null;
        Room r = ROOMS.computeIfAbsent(id, Room::new);
        r.name = ChatText.readable(str(o, "name", 40));
        r.icon = str(o, "icon", 16);
        r.owner = str(o, "owner", 32);
        List<String> members = new ArrayList<>();
        if (o.get("members") instanceof JsonArray list) for (JsonElement e : list) if (e.isJsonPrimitive() && MC.matcher(e.getAsString()).matches() && members.size() < 100) members.add(e.getAsString());
        r.members = members;
        r.unread = (int) Math.min(999, Math.max(0, num(o, "unread")));
        r.muted = flag(o, "muted");
        r.last = o.get("last") instanceof JsonObject m ? message(m) : null;
        r.can = !(o.get("can") instanceof JsonPrimitive p) || !p.isBoolean() || p.getAsBoolean();
        r.why = r.can ? "" : str(o, "why", 300);
        return r;
    }

    private static List<Message> messages(JsonObject o) {
        List<Message> out = new ArrayList<>();
        for (JsonObject m : objects(o, "messages", 100)) {
            Message x = message(m);
            if (x != null) out.add(x);
        }
        return out;
    }

    private static Message message(JsonObject o) {
        long id = num(o, "id");
        if (id < 1) return null;
        String by = str(o, "by", 32);
        Join join = null;
        if (o.get("join") instanceof JsonObject j) {
            String server = str(j, "server", 120).toLowerCase(Locale.ROOT);
            String version = str(j, "version", 12);
            if (SERVER.matcher(server).matches()) join = new Join(server, VERSION.matcher(version).matches() ? version : "", ChatText.readable(str(j, "name", 60)));
        }
        String sys = null, who = "", name = "";
        if (o.get("sys") instanceof JsonObject s) {
            sys = str(s, "kind", 10);
            who = str(s, "who", 32);
            name = ChatText.readable(str(s, "name", 40));
        }
        boolean gone = flag(o, "deleted") || flag(o, "blocked");
        return new Message(id, MC.matcher(by).matches() ? by : "", num(o, "at"), gone ? "" : ChatText.readable(lines(o, "text", 600)), gone ? null : join, sys, who, name, gone, str(o, "nonce", 40));
    }

    private static void merge(Room r, List<Message> fresh) {
        for (Message m : fresh) {
            if (!m.nonce().isEmpty()) for (List<Pending> q : PENDING.values()) q.removeIf(p -> p.nonce.equals(m.nonce()));
            if (!r.loaded) continue;
            int at = -1;
            for (int i = r.messages.size() - 1; i >= 0; i--) if (r.messages.get(i).id() == m.id()) at = i;
            if (at >= 0) r.messages.set(at, m);
            else if (r.messages.isEmpty() || m.id() > r.messages.get(0).id() || !r.more) r.messages.add(m);
        }
        r.messages.sort((a, b) -> Long.compare(a.id(), b.id()));
        while (r.messages.size() > KEEP) {
            r.messages.remove(0);
            r.more = true;
        }
    }

    // ───────────── what the player does ─────────────

    /** This conversation is on the screen ("" – none): it is loaded, and nothing is told about it. */
    public static void show(String room) {
        open = room == null ? "" : room;
        NOTES.removeIf(n -> n.room().equals(open));
        Room r = ROOMS.get(open);
        if (r != null && !r.loaded) load(r, false);
    }

    /** The messages before the ones held. */
    public static void older(Room r) {
        if (r.loaded && r.more && !r.messages.isEmpty() && r.messages.size() < KEEP) load(r, true);
    }

    private static void load(Room r, boolean older) {
        if (r.loading) return;
        r.loading = true;
        String query = "/chat/room?id=" + r.id + (older ? "&before=" + r.messages.get(0).id() : "");
        send("GET", query, null, o -> {
            r.loading = false;
            people(o);
            List<Message> page = messages(o);
            if (!older) r.messages.clear();
            r.messages.addAll(0, page);
            r.loaded = true;
            r.more = flag(o, "more");
            changes++;
        }, why -> r.loading = false);
    }

    /** Read up to its newest message – in the launcher too. */
    public static void read(Room r) {
        if (r.unread == 0 || r.last == null || !r.loaded) return;
        r.unread = 0;
        JsonObject body = action("read", r);
        body.addProperty("upTo", r.last.id());
        send("POST", "/chat", body, o -> { }, why -> { });
    }

    public static void typed(Room r) {
        long now = System.currentTimeMillis();
        if (now - typedAt < TYPING_GAP_MS) return;
        typedAt = now;
        send("POST", "/chat", action("typing", r), o -> { }, why -> { });
    }

    /** Sends a message: into a conversation, or to a friend (`to`) one has none with yet. */
    public static void write(Room r, String to, String text, Join join) {
        String t = text == null ? "" : text.trim();
        if (t.isEmpty() && join == null || r == null && !MC.matcher(to).matches()) return;
        String nonce = "g" + Long.toString(System.currentTimeMillis(), 36) + Long.toString(ThreadLocalRandom.current().nextLong(1L << 40), 36);
        Pending p = new Pending(nonce, t, join, System.currentTimeMillis());
        PENDING.computeIfAbsent(r != null ? r.id : "@" + to, k -> new ArrayList<>()).add(p);
        post(r, to, p);
    }

    /** A message that did not go, once more. */
    public static void again(Room r, String to, Pending p) {
        p.failed = "";
        post(r, to, p);
    }

    public static void drop(Pending p) {
        for (List<Pending> q : PENDING.values()) q.remove(p);
    }

    private static void post(Room r, String to, Pending p) {
        JsonObject body = new JsonObject();
        if (r != null) body.addProperty("room", r.id);
        else body.addProperty("to", to);
        body.addProperty("text", p.text);
        body.addProperty("nonce", p.nonce);
        if (p.join != null) {
            JsonObject j = new JsonObject();
            j.addProperty("server", p.join.server());
            j.addProperty("version", p.join.version());
            j.addProperty("loader", "fabric");
            j.addProperty("name", p.join.name());
            body.add("join", j);
        }
        changes++;
        send("POST", "/chat", body, o -> {
            Room now = o.get("room") instanceof JsonObject x ? takeRoom(x) : null;
            drop(p);
            Message sent = o.get("message") instanceof JsonObject m ? message(m) : null;
            if (now != null && sent != null) merge(now, List.of(sent));
            changes++;
        }, why -> {
            p.failed = why;
            changes++;
        });
    }

    /** A group with these friends; `then` gets its id. */
    public static void group(String name, List<String> members, java.util.function.Consumer<String> then) {
        JsonObject body = new JsonObject();
        body.addProperty("action", "group");
        body.addProperty("name", name.trim());
        JsonArray list = new JsonArray();
        for (String m : members) list.add(new JsonPrimitive(m));
        body.add("members", list);
        act(body, o -> {
            Room made = o.get("room") instanceof JsonObject r ? takeRoom(r) : null;
            if (made != null) then.accept(made.id);
        });
    }

    public static void mute(Room r, boolean on) {
        JsonObject body = action("mute", r);
        body.addProperty("on", on);
        r.muted = on;
        act(body, o -> { });
    }

    public static void leave(Room r) {
        act(action("leave", r), o -> ROOMS.remove(r.id));
    }

    public static void delete(Room r, Message m) {
        JsonObject body = action("delete", r);
        body.addProperty("id", m.id());
        act(body, o -> {
            for (int i = 0; i < r.messages.size(); i++) if (r.messages.get(i).id() == m.id()) r.messages.set(i, new Message(m.id(), m.by(), m.at(), "", null, null, "", "", true, ""));
        });
    }

    public static void report(Room r, Message m, String reason) {
        JsonObject body = action("report", r);
        body.addProperty("id", m.id());
        body.addProperty("reason", reason);
        act(body, o -> say(Lang.t("chats.reported"), false));
    }

    public static void block(String mc, boolean on) {
        JsonObject body = new JsonObject();
        body.addProperty("action", on ? "block" : "unblock");
        body.addProperty("mc", mc);
        act(body, o -> {
            if (on) BLOCKED.add(mc);
            else BLOCKED.remove(mc);
            say(Lang.t(on ? "chats.blocked" : "chats.unblocked", nameOf(mc)), false);
        });
    }

    /** The whole chat off for this account (nobody can write to it), or on again – the same in the launcher. */
    public static void setOn(boolean on) {
        JsonObject body = new JsonObject();
        body.addProperty("action", "switch");
        body.addProperty("on", on);
        act(body, o -> {
            stop();
            clear();
            status = on ? Status.OFF : Status.DISABLED; // (OFF: the next tick asks from the start)
            offAt = System.currentTimeMillis();
        });
    }

    /** Friends' games can hear this one: „Znajomi” and the chat are on and the website answers. */
    static boolean listening() {
        return status == Status.ON;
    }

    /** A ping for friends on the same server ({@link Pings}); `then` learns how many games it went to. */
    static void ping(String kind, String place, double x, double y, double z, java.util.function.IntConsumer then) {
        JsonObject body = new JsonObject();
        body.addProperty("action", "ping");
        body.addProperty("kind", kind);
        body.addProperty("place", place);
        body.addProperty("x", x);
        body.addProperty("y", y);
        body.addProperty("z", z);
        send("POST", "/chat", body, o -> then.accept((int) num(o, "to")), why -> {
        }); // (one that did not go is on the player's own screen all the same)
    }

    private static JsonObject action(String action, Room r) {
        JsonObject body = new JsonObject();
        body.addProperty("action", action);
        body.addProperty("room", r.id);
        return body;
    }

    private static void act(JsonObject body, java.util.function.Consumer<JsonObject> then) {
        send("POST", "/chat", body, o -> {
            people(o);
            if (o.get("room") instanceof JsonObject r) takeRoom(r);
            then.accept(o);
            changes++;
        }, why -> say(why, true));
    }

    // ───────────── talking to the website ─────────────

    static final class Refused extends Exception {
        final int status;

        Refused(String message, int status) {
            super(message);
            this.status = status;
        }
    }

    /** One after another on a thread of their own, so two messages never overtake each other. */
    private static void send(String method, String path, JsonObject body, java.util.function.Consumer<JsonObject> done, java.util.function.Consumer<String> failed) {
        if (sender == null) {
            sender = java.util.concurrent.Executors.newSingleThreadExecutor(r -> {
                Thread t = new Thread(r, "Hammer Chat Send");
                t.setDaemon(true);
                return t;
            });
        }
        sender.execute(() -> {
            String why;
            try {
                JsonObject o = call(method, path, body, 15);
                DONE.add(() -> done.accept(o));
                return;
            } catch (Refused | Friends.SignInException e) {
                why = e.getMessage();
            } catch (Exception | LinkageError e) {
                why = Lang.t("chats.offline_send");
            }
            String text = why;
            DONE.add(() -> failed.accept(text));
        });
    }

    /** Blocking. A 401: a new session and one more try. */
    private static JsonObject call(String method, String path, JsonObject body, int seconds) throws Exception {
        Config c = Hammer.config();
        if (c == null || c.api.isEmpty()) throw new IllegalStateException("no website");
        for (int attempt = 0; ; attempt++) {
            HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(c.api + path)).timeout(Duration.ofSeconds(seconds)).header("Accept", "application/json").header("User-Agent", "HammerClient/" + Hammer.version())
                    .header("X-Hammer-Session", Friends.session());
            if (body == null) b.method(method, HttpRequest.BodyPublishers.noBody());
            else b.header("Content-Type", "application/json").method(method, HttpRequest.BodyPublishers.ofString(body.toString()));
            HttpResponse<String> res = client().send(b.build(), HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() == 401 && attempt == 0) {
                Friends.forgetSession();
                continue;
            }
            JsonElement e = null;
            try {
                e = Json.parse(res.body());
            } catch (RuntimeException ignored) {
                // not the website's own words
            }
            JsonObject o = e != null && e.isJsonObject() ? e.getAsJsonObject() : new JsonObject();
            if (res.statusCode() == 200) return o;
            String error = str(o, "error", 300);
            throw new Refused(error.isEmpty() ? Lang.t(res.statusCode() == 429 ? "friends.slow" : "chats.offline_send") : error, res.statusCode());
        }
    }

    private static synchronized HttpClient client() {
        if (http == null) http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();
        return http;
    }

    /** Everything held goes (friends switched off, the chat switched off, the tests). */
    static void clear() {
        ROOMS.clear();
        TYPING.clear();
        PENDING.clear();
        NOTES.clear();
        BLOCKED.clear();
        ban = "";
        rev = 0;
        status = Status.OFF;
        changes++;
    }

    /** For the tests: the account that plays, and the answers as the website gives them. */
    static void test(String account, String answer, boolean first) {
        me = account;
        accept(Json.parse(answer).getAsJsonObject(), first);
    }

    // ───────────── JSON helpers ─────────────

    private static List<JsonObject> objects(JsonObject o, String key, int max) {
        List<JsonObject> out = new ArrayList<>();
        if (o.get(key) instanceof JsonArray a) for (JsonElement e : a) if (out.size() < max && e.isJsonObject()) out.add(e.getAsJsonObject());
        return out;
    }

    private static String lines(JsonObject o, String key, int max) {
        if (!(o.get(key) instanceof JsonPrimitive p)) return "";
        String s = p.getAsString().replaceAll("\\u00a7.?", "").replaceAll("[\\p{Cntrl}&&[^\\n]]", " ").trim(); // no colour codes, no control characters
        return s.length() > max ? s.substring(0, max) : s;
    }

    static String str(JsonObject o, String key, int max) {
        return lines(o, key, max).replace('\n', ' ');
    }

    private static boolean flag(JsonObject o, String key) {
        return o.get(key) instanceof JsonPrimitive p && p.isBoolean() && p.getAsBoolean();
    }

    static long num(JsonObject o, String key) {
        try {
            return o.get(key) instanceof JsonPrimitive p && p.isNumber() ? p.getAsLong() : 0;
        } catch (RuntimeException e) {
            return 0;
        }
    }

    /** What the launcher shows as pictures, keyed by the group's icon (some have another name here). */
    public static String iconOf(Room r) {
        String icon = r.icon.equals("bolt") ? "sprint" : r.icon;
        return GROUP_ICONS.contains(icon) ? icon : "users";
    }

    private static final Set<String> GROUP_ICONS = Set.of("users", "hammer", "crown", "star", "fire", "gamepad", "heart", "sprint", "rocket", "skull", "music", "cube");
}
