package pl.hammershop.client.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

/**
 * Emotki w duecie: a high five, a hug, a dance for two. A player picks one on the emote wheel's page „W duecie” while
 * looking at another player (or with one right in front, {@link #RANGE} blocks at most); Hammer's website keeps the
 * invite for {@link #INVITE_MS}. The invited player's Hammer Client learns of it from the poll it makes anyway
 * ({@link Emotes}) and shows „Nick zaprasza: Piątka – naciśnij U, żeby przyjąć” with a bar running out. Accepted (the
 * two within {@link #ACCEPT_RANGE} blocks), the website starts the emote for both at the same moment, a little ahead –
 * every Hammer Client around plays it in sync, each player their own half, the drawn bodies turned to each other.
 *
 * <p>Animation only: the real characters never move or turn, and nothing goes to the game's server. Only who invites
 * must own the emote ({@link Emotes#FREE_DUO} everyone may invite to); the invited player needs just Hammer Client.
 * „Zaproszenia do emotek w duecie” off (Emotki's settings): invites are never shown. The names come from the game's own
 * player list, as in the chat – streamer mode swaps only the player's own nick ({@link #shown}).
 *
 * <p>Emotki dla ekipy ({@link Emotes#CREW}) go the same way for up to {@link #CREW} players: one calls everybody within {@link #CREW_RANGE}
 * blocks ({@link #call}), each of them sees the same card and joins with the same key, and the website starts it for all who came – as soon
 * as everybody asked is there, or ten seconds later ({@link Crew}).
 */
public final class Duo {
    /** Whom an invite can go to: the player looked at, or the nearest in front, this many blocks away at most. */
    public static final double RANGE = 5;
    /** Accepting needs the two this close (blocks). */
    public static final double ACCEPT_RANGE = 3.5;
    /** The most that play a crew emote, how far one may stand to be called, and to join (blocks). */
    public static final int CREW = 5;
    public static final double CREW_RANGE = 6;
    public static final double CREW_JOIN = 7;
    /** An invite waits this long (the website says how long is left; this is the most). */
    public static final long INVITE_MS = 15_000;
    /** A duo is told to the players at most this long before it starts (the website starts it 1.2 s after accepting). */
    static final long LEAD_MAX_MS = 3000;
    /** How long a short note („Podejdź bliżej…”) stays. */
    static final long NOTE_MS = 2600;

    /** An invite that waits for this player: who sent it (account, nickname), which emote, until when. */
    public record Offer(String from, String name, String emote, long at, long until) {
        /** What is left of it, 1 … 0. */
        public float left(long now) {
            return until <= at ? 0 : Math.max(0, Math.min(1, (until - now) / (float) (until - at)));
        }

        public boolean over(long now) {
            return now >= until;
        }
    }

    /** This player's own invite, waiting for the other one. */
    public record Sent(String to, String name, String emote, long at, long until) {
        public float left(long now) {
            return until <= at ? 0 : Math.max(0, Math.min(1, (until - now) / (float) (until - at)));
        }
    }

    /** A crew this player called or joined that still waits for the others: how many are there, how many were asked, when it starts. */
    public record Crew(String from, String emote, int joined, int asked, long at, long starts) {
        public float left(long now) {
            return starts <= at ? 0 : Math.max(0, Math.min(1, (starts - now) / (float) (starts - at)));
        }

        public boolean over(long now) {
            return now >= starts;
        }
    }

    private static volatile Crew crew;
    private static volatile Offer offer;
    private static volatile Sent sent;
    private static volatile String note = "";
    private static volatile long noteAt;
    private static volatile boolean busy;
    private static HttpClient http;

    private Duo() {
    }

    // ───────────── the numbers of a duo (pure – the tests use them) ─────────────

    /** How close the two want to be for an emote (blocks between their middles): hands meet, arms reach round. */
    public static double contact(String id) {
        return switch (id == null ? "" : id) {
            case "hug" -> 0.62;
            case "duodance" -> 0.76;
            default -> 0.8;
        };
    }

    /** … and how far from the middle of the group each of a crew of `count` wants to be: shoulder to shoulder in the dance, a pile of hands. */
    public static double circle(String id, int count) {
        int n = Math.max(2, Math.min(CREW, count));
        // (a drum kit and a fire need room)
        if ("teamband".equals(id)) return 2.1 + 0.15 * Math.max(0, n - 3);
        if ("teamcamp".equals(id)) return 1.35 + 0.12 * Math.max(0, n - 3);
        return "teamdance".equals(id) ? Math.max(0.62, 1.16 / (2 * Math.sin(Math.PI / n))) : 0.72 + 0.06 * Math.max(0, n - 3);
    }

    /** {@link #reach} for whoever plays it with others: `distance` to the partner – or, in a crew, to the middle of the group. */
    public static float reach(String id, double distance, int count) {
        if (!Emotes.crew(id)) return reach(id, distance);
        return distance > 0 ? (float) (Math.max(0, Math.min(1.5, distance - circle(id, count))) * 16) : 0;
    }

    /** Whom a crew emote calls: the nearest within {@link #CREW_RANGE} blocks, {@link #CREW} − 1 at most. */
    static List<Game.Nearby> around(double x, double y, double z, List<Game.Nearby> players) {
        List<Game.Nearby> out = new java.util.ArrayList<>();
        for (Game.Nearby p : players) if (p.uuid() != null && away(x, y, z, p) <= CREW_RANGE) out.add(p);
        out.sort(java.util.Comparator.comparingDouble(p -> away(x, y, z, p)));
        return out;
    }

    private static double away(double x, double y, double z, Game.Nearby p) {
        return Math.sqrt((p.x() - x) * (p.x() - x) + (p.y() - y) * (p.y() - y) + (p.z() - z) * (p.z() - z));
    }

    /**
     * How far (model pixels) each of the two figures steps towards the other at the emote's closest ({@link
     * Emotes#STEP} = 1): half of what keeps them from {@link #contact}, at most a block and a half. Only the drawn
     * figure steps – the real character stays where it is.
     */
    public static float reach(String id, double distance) {
        if (!(distance > 0)) return 0;
        return (float) (Math.max(0, Math.min(1.5, (distance - contact(id)) / 2)) * 16);
    }

    /**
     * The turn (radians, as {@link Emotes#TURN}) that makes a body facing `bodyYaw` (degrees, the game's: 0 = towards +z,
     * 90 = towards -x) face the point (px, pz) from (x, z) – between -π and π.
     */
    public static float face(float bodyYaw, double x, double z, double px, double pz) {
        double dx = px - x;
        double dz = pz - z;
        if (dx * dx + dz * dz < 1e-6) return 0;
        double want = Math.toDegrees(Math.atan2(-dx, dz));
        double d = ((want - bodyYaw) % 360 + 540) % 360 - 180;
        return (float) Math.toRadians(d);
    }

    /**
     * Whom an invite goes to: the player looked at (from the eyes at (x, y + 1.62, z) along yaw / pitch, the body within
     * a little of the line of sight), else the nearest one in front (within 60° of where the player faces); {@link
     * #RANGE} blocks at most either way. Null when there is nobody.
     */
    public static Game.Nearby target(double x, double y, double z, float yaw, float pitch, List<Game.Nearby> players) {
        double ry = Math.toRadians(yaw);
        double rp = Math.toRadians(pitch);
        double lx = -Math.sin(ry) * Math.cos(rp);
        double ly = -Math.sin(rp);
        double lz = Math.cos(ry) * Math.cos(rp);
        double ey = y + 1.62;
        Game.Nearby looked = null;
        double best = Double.MAX_VALUE;
        Game.Nearby front = null;
        double nearest = Double.MAX_VALUE;
        for (Game.Nearby p : players) {
            double dx = p.x() - x;
            double dz = p.z() - z;
            double flat = Math.hypot(dx, dz);
            if (flat > RANGE || p.uuid() == null) continue;
            // the line of sight passes the body (from the feet to the top of the head) closely enough?
            double along = Math.max(0.1, dx * lx + (p.y() + 0.9 - ey) * ly + dz * lz);
            double px = x + lx * along;
            double py = ey + ly * along;
            double pz = z + lz * along;
            double side = Math.hypot(px - p.x(), pz - p.z());
            double above = py < p.y() ? p.y() - py : py > p.y() + 1.9 ? py - p.y() - 1.9 : 0;
            double miss = Math.hypot(side, above);
            if (dx * lx + dz * lz > 0 && miss < 0.55 && miss < best) {
                best = miss;
                looked = p;
            }
            // in front: within 60° of the way the player faces
            double cos = flat < 1e-6 ? 1 : (dx * -Math.sin(ry) + dz * Math.cos(ry)) / flat;
            if (cos > 0.5 && flat < nearest) {
                nearest = flat;
                front = p;
            }
        }
        return looked != null ? looked : front;
    }

    /** The two are close enough to start (blocks, on the ground: the height difference counts too). */
    public static boolean closeEnough(double x, double y, double z, Game.Nearby other) {
        if (other == null) return false;
        double dx = other.x() - x;
        double dy = other.y() - y;
        double dz = other.z() - z;
        return dx * dx + dy * dy + dz * dz <= ACCEPT_RANGE * ACCEPT_RANGE;
    }

    /**
     * A player's name as the duo notes print it: as the game's player list shows it – streamer mode, which hides only the
     * player's own nick (in the chat, the list and the session card), swaps it here too.
     */
    public static String shown(String name) {
        if (name == null || name.isEmpty()) return Lang.t("duo.player");
        var m = Hammer.streamer();
        Platform p = Hammer.platform();
        if (m != null && m.hideNick() && p != null && name.equalsIgnoreCase(p.game().playerName())) return Hammer.ownName().isEmpty() ? Lang.t("duo.player") : Hammer.ownName();
        return name;
    }

    // ───────────── state ─────────────

    /** Invites are wanted: Emotki is on with „Zaproszenia do emotek w duecie” (the poll then sends the session along). */
    public static boolean listening() {
        return Modules.emotes != null && Modules.emotes.duoInvites();
    }

    /** This player's own invite waits for an answer (the poll asks about the player's own account meanwhile). */
    public static boolean waiting() {
        Sent s = sent;
        Crew c = crew;
        long now = System.currentTimeMillis();
        return s != null && now < s.until || c != null && now < c.starts + 1500;
    }

    public static Crew crew() {
        return crew;
    }

    /** The answer's "crew" { from, emote, joined, asked, in }: the crew this player is in and that still waits; null: there is none (any more). */
    static void gathered(JsonObject o, long now) {
        Crew before = crew;
        if (o == null) {
            // (gone from the website a moment before it starts here: the bar runs out by itself)
            if (before != null && before.starts - now > LEAD_MAX_MS) crew = null;
            return;
        }
        String from = str(o, "from"), emote = str(o, "emote");
        if (!from.matches("[0-9a-f]{32}") || !Emotes.crew(emote)) return;
        long in = Math.max(0, Math.min(INVITE_MS, num(o, "in", 0)));
        int joined = (int) Math.max(1, Math.min(CREW, num(o, "joined", 1))), asked = (int) Math.max(joined, Math.min(CREW, num(o, "asked", joined)));
        boolean same = before != null && before.from.equals(from) && before.emote.equals(emote);
        // the same one keeps its bar, unless it starts sooner now (everybody is there)
        long starts = same && Math.abs(before.starts - (now + in)) < 900 ? before.starts : now + in;
        crew = new Crew(from, emote, joined, asked, same ? before.at : now, starts);
        Offer w = offer;
        if (w != null && w.from.equals(from)) offer = null;
    }

    public static Offer offer() {
        return offer;
    }

    public static Sent sent() {
        return sent;
    }

    /** The note shown now ("" for none). */
    public static String note(long now) {
        return now - noteAt < NOTE_MS ? note : "";
    }

    static void note(String text) {
        note = text == null ? "" : text;
        noteAt = System.currentTimeMillis();
    }

    /**
     * The poll's "invite" {from, emote, ago, left}: an invite waits for this player. Shown only while invites are wanted;
     * a known one keeps its bar; the nickname is the one the player list gives that account.
     */
    public static void offered(JsonObject o, long now) {
        if (!listening() || o == null) return;
        String from = str(o, "from");
        String emote = str(o, "emote");
        if (!from.matches("[0-9a-f]{32}") || !Emotes.duo(emote) && !Emotes.crew(emote)) return;
        long left = Math.max(0, Math.min(INVITE_MS, num(o, "left", INVITE_MS)));
        long ago = Math.max(0, Math.min(INVITE_MS, num(o, "ago", 0)));
        if (left <= 0) return;
        Offer before = offer;
        if (before != null && before.from.equals(from) && before.emote.equals(emote) && !before.over(now)) return;
        offer = new Offer(from, nameOf(from), emote, now - ago, now + left);
    }

    /**
     * The poll says the player's own account plays a duo: the invited player accepted. It starts here on the same
     * moment as for them; the waiting invite is done.
     */
    static void started(Emotes.Playing p, long now) {
        if (p == null || !p.duo() || p.over(now)) return;
        Sent s = sent;
        if (s != null && s.to.equals(p.with())) sent = null;
        if (p.crew() != null) crew = null;
        Emotes.playDuo(p);
    }

    /** Forgets everything (the tests start clean, a world is left). */
    public static void clear() {
        LATER.clear();
        offer = null;
        sent = null;
        crew = null;
        note = "";
        noteAt = 0;
    }

    // ───────────── 20 times per second ─────────────

    public static void tick() {
        for (Runnable r; (r = LATER.poll()) != null; ) r.run();
        Platform p = Hammer.platform();
        if (p == null) return;
        Game g = p.game();
        long now = System.currentTimeMillis();
        Offer o = offer;
        if (o != null && (o.over(now) || !listening() || !g.inWorld())) offer = o = null;
        Sent s = sent;
        if (s != null && (now >= s.until || !g.inWorld())) sent = null;
        Crew cr = crew;
        if (cr != null && (now > cr.starts + 2500 || !g.inWorld())) crew = null;
        if (p.keyPressed(Keys.DUO.id) && o != null && p.inGameFocus()) accept(o);
    }

    // ───────────── talking to the website ─────────────

    /** From the wheel: invites the player looked at (or the nearest in front) to the duo emote `id`. */
    public static void invite(String id) {
        Platform p = Hammer.platform();
        Config c = Hammer.config();
        if (p == null || !Emotes.duo(id) || !Emotes.available()) return;
        Game g = p.game();
        if (!g.inWorld() || g.alone()) {
            note(Lang.t("duo.alone"));
            return;
        }
        Game.Nearby to = target(g.x(), g.y(), g.z(), g.yaw(), g.pitch(), g.playersAround(RANGE + 1));
        if (to == null) {
            note(Lang.t("duo.no_target"));
            return;
        }
        if (c == null || c.api.isEmpty() || busy) return;
        String who = shown(to.name());
        JsonObject body = new JsonObject();
        body.addProperty("invite", id);
        body.addProperty("to", to.uuid());
        call(c, body, res -> {
            int code = res.statusCode();
            if (code == 200) {
                long now = System.currentTimeMillis();
                long expires = num(json(res.body()), "expires", INVITE_MS);
                sent = new Sent(to.uuid(), to.name(), id, now, now + Math.max(1000, Math.min(INVITE_MS, expires)));
                note("");
            } else if (code == 403) note(Lang.t("emotes.duo.locked"));
            else if (code == 404) note(Lang.t("duo.not_hammer", who));
            else if (code == 409) note(Lang.t("duo.busy", who));
            else if (code == 429) note(Lang.t("duo.slow"));
            else note(Lang.t("duo.failed"));
        });
    }

    /** From the wheel: calls everybody around to the crew emote `id`. */
    public static void call(String id) {
        Platform p = Hammer.platform();
        Config c = Hammer.config();
        if (p == null || !Emotes.crew(id) || !Emotes.available()) return;
        Game g = p.game();
        if (!g.inWorld() || g.alone()) {
            note(Lang.t("crew.alone"));
            return;
        }
        List<Game.Nearby> to = around(g.x(), g.y(), g.z(), g.playersAround(CREW_RANGE + 1));
        if (to.isEmpty()) {
            note(Lang.t("crew.nobody"));
            return;
        }
        if (c == null || c.api.isEmpty() || busy) return;
        JsonObject body = new JsonObject();
        body.addProperty("crew", id);
        com.google.gson.JsonArray who = new com.google.gson.JsonArray();
        for (Game.Nearby n : to) if (who.size() < 12) who.add(new JsonPrimitive(n.uuid()));
        body.add("to", who);
        call(c, body, res -> {
            int code = res.statusCode();
            if (code == 200) {
                gathered(json(res.body()).get("crew") instanceof JsonObject o ? o : null, arrived);
                note("");
            } else if (code == 403) note(Lang.t("emotes.locked"));
            else if (code == 404) note(Lang.t("crew.no_hammer"));
            else if (code == 409) note(Lang.t("crew.busy"));
            else if (code == 429) note(Lang.t("duo.slow"));
            else note(Lang.t("duo.failed"));
        });
    }

    /** The accept key with an invite waiting: the two close enough → the website starts it for both. */
    private static void accept(Offer o) {
        Platform p = Hammer.platform();
        Config c = Hammer.config();
        Game g = p.game();
        Game.Nearby from = null;
        for (Game.Nearby pl : g.playersAround(ACCEPT_RANGE + 12)) if (o.from.equals(pl.uuid())) from = pl;
        if (Emotes.crew(o.emote) ? from == null || away(g.x(), g.y(), g.z(), from) > CREW_JOIN : !closeEnough(g.x(), g.y(), g.z(), from)) {
            note(Lang.t("duo.closer", shown(o.name)));
            return;
        }
        if (c == null || c.api.isEmpty() || busy) return;
        p.clickSound();
        JsonObject body = new JsonObject();
        body.addProperty("accept", o.from);
        call(c, body, res -> {
            if (res.statusCode() == 200) {
                JsonObject a = json(res.body());
                String emote = str(a, "emote");
                long in = Math.max(0, Math.min(LEAD_MAX_MS, num(a, "in", 0)));
                offer = null;
                if (a.get("crew") instanceof JsonObject gathering) gathered(gathering, arrived);
                if (Emotes.duo(emote)) Emotes.playDuo(new Emotes.Playing(emote, arrived + in, o.from, 1));
            } else if (res.statusCode() == 410) {
                offer = null;
                note(Lang.t("duo.expired"));
            } else note(Lang.t("duo.failed"));
        });
    }

    /** Answers wait here for the game's own thread ({@link #tick}): they start an emote and turn the camera. */
    private static final java.util.concurrent.ConcurrentLinkedQueue<Runnable> LATER = new java.util.concurrent.ConcurrentLinkedQueue<>();
    /** When the answer that is taken over now came in (both start on the same moment, whichever tick reads it). */
    private static long arrived;

    static void later(HttpResponse<String> res, long at, java.util.function.Consumer<HttpResponse<String>> done) {
        LATER.add(() -> {
            arrived = at;
            try {
                done.accept(res);
            } catch (RuntimeException e) {
                note(Lang.t("duo.failed"));
            }
        });
    }

    /** POST duo with the player's own session (signing in again once when the website forgot it), off the game's thread; `done` on it. */
    private static void call(Config c, JsonObject body, java.util.function.Consumer<HttpResponse<String>> done) {
        busy = true;
        try {
            CompletableFuture.runAsync(() -> {
                try {
                    for (int attempt = 0; attempt < 2; attempt++) {
                        String session = Friends.session();
                        HttpRequest req = HttpRequest.newBuilder(URI.create(c.api + "/duo")).timeout(Duration.ofSeconds(8))
                                .header("Accept", "application/json").header("Content-Type", "application/json").header("User-Agent", "HammerClient/" + Hammer.version())
                                .header("X-Hammer-Session", session).POST(HttpRequest.BodyPublishers.ofString(body.toString())).build();
                        HttpResponse<String> res = client().sendAsync(req, HttpResponse.BodyHandlers.ofString()).get(10, TimeUnit.SECONDS);
                        if (res.statusCode() == 401 && attempt == 0) {
                            Friends.forgetSession();
                            continue;
                        }
                        later(res, System.currentTimeMillis(), done);
                        break;
                    }
                } catch (Friends.SignInException e) {
                    note(e.getMessage());
                } catch (Exception e) {
                    note(Lang.t("duo.failed"));
                } finally {
                    busy = false;
                }
            });
        } catch (RuntimeException | LinkageError e) {
            busy = false;
        }
    }

    private static HttpClient client() {
        if (http == null) http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build();
        return http;
    }

    /** The nickname of an account among the players drawn around ("" when not one of them). */
    private static String nameOf(String uuid) {
        Platform p = Hammer.platform();
        if (p == null) return "";
        for (Game.Nearby pl : p.game().playersAround(64)) if (uuid.equals(pl.uuid())) return pl.name();
        return "";
    }

    private static JsonObject json(String body) {
        try {
            JsonElement e = pl.hammershop.client.core.Json.parse(body == null ? "" : body);
            return e.isJsonObject() ? e.getAsJsonObject() : new JsonObject();
        } catch (RuntimeException e) {
            return new JsonObject();
        }
    }

    private static String str(JsonObject o, String key) {
        return o != null && o.get(key) instanceof JsonPrimitive v ? v.getAsString() : "";
    }

    private static long num(JsonObject o, String key, long fallback) {
        try {
            return o != null && o.get(key) instanceof JsonPrimitive v ? v.getAsLong() : fallback;
        } catch (RuntimeException e) {
            return fallback;
        }
    }

    // ───────────── on the screen ─────────────

    /**
     * Over the game, under the top of the screen: the invite waiting for this player (who, which emote, the key to
     * accept, a bar running out), this player's own waiting invite, or a short note.
     */
    public static void render(Draw d, float sw, float sh) {
        long now = System.currentTimeMillis();
        Offer o = offer;
        Sent s = sent;
        Crew cr = crew;
        String n = note(now);
        float y = 34;
        if (o != null && !o.over(now)) {
            String key = Hammer.platform().keyName(Keys.DUO.id);
            boolean many = Emotes.crew(o.emote);
            card(d, sw / 2f, y, Lang.t(many ? "crew.invites" : "duo.invites", shown(o.name), Lang.t("emote." + o.emote)), Lang.t(many ? "crew.press" : "duo.press", key), key, o.left(now), now - o.at, true, many);
            y += 46;
        } else if (cr != null && !cr.over(now)) {
            card(d, sw / 2f, y, Lang.t("crew.waiting", Lang.t("emote." + cr.emote), cr.joined, cr.asked), null, null, cr.left(now), now - cr.at, false, true);
            y += 36;
        } else if (s != null && now < s.until) {
            card(d, sw / 2f, y, Lang.t("duo.waiting", shown(s.name), Lang.t("emote." + s.emote)), null, null, s.left(now), now - s.at, false, false);
            y += 36;
        }
        if (!n.isEmpty()) {
            float age = (now - noteAt) / 1000f;
            float a = Math.min(1, age / 0.12f) * Math.min(1, (NOTE_MS / 1000f - age) / 0.35f);
            float w = d.textWidth(n, 8, Font.BOLD) + 28;
            float x = sw / 2f - w / 2f;
            d.shadow(x, y, w, 20, 8, Draw.alpha(0xFF000000, 0.4f * a));
            d.panel(x, y, w, 20, 10, Draw.alpha(Theme.PANEL_SOLID, 0.94f * a), Draw.alpha(Theme.LINE_STRONG, a));
            d.icon("emote", x + 9, y + 6, 8, Draw.alpha(Theme.accent(), a));
            d.textIn(n, x + 21, y, 20, 8, Draw.alpha(Theme.TEXT, a), Font.BOLD);
        }
    }

    /** One card: a line, the key to press (or none), the bar of what is left; it pops in during its first 0.3 s. */
    private static void card(Draw d, float cx, float y, String line, String hint, String key, float left, long age, boolean invite, boolean many) {
        float pop = Math.min(1, age / 300f);
        float in = 1 - (1 - pop) * (1 - pop) * (1 - pop);
        float lw = d.textWidth(line, 8.5f, Font.BOLD);
        float hw = hint == null ? 0 : d.textWidth(hint, 7.5f, Font.MEDIUM) + (key != null ? 6 : 0);
        float w = Math.max(lw, hw) + 46;
        float h = hint == null ? 26 : 36;
        float x = cx - w / 2f;
        float top = y - 6 * (1 - in);
        int accent = invite ? Theme.accent() : Theme.accentLight();
        if (invite) d.glow(cx, top + h / 2f, w * 0.6f, Draw.alpha(accent, 0.16f * in));
        d.shadow(x, top, w, h, 9, Draw.alpha(0xFF000000, 0.45f * in));
        d.panel(x, top, w, h, 9, Draw.alpha(Theme.PANEL_SOLID, 0.95f * in), Draw.alpha(Draw.mix(Theme.LINE_STRONG, accent, invite ? 0.55f : 0.25f), in));
        // the „2” badge: a duo – or the crew's sign
        d.circle(x + 15, top + 13, 8, Draw.alpha(accent, 0.9f * in));
        if (many) d.icon("crew", x + 10.5f, top + 8.5f, 9, Draw.alpha(0xFF1A120B, in));
        else d.textCentered("2", x + 15, top + 13 - d.lineHeight(8, Font.BOLD) / 2f, 8, Draw.alpha(0xFF1A120B, in), Font.BOLD);
        d.text(line, x + 30, top + 7, 8.5f, Draw.alpha(Theme.TEXT, in), Font.BOLD);
        if (hint != null) {
            // „naciśnij [U], żeby przyjąć”: the key's real name in a little key cap
            int at = key == null ? -1 : hint.indexOf(key);
            float tx = x + 30;
            float ty = top + 19;
            if (at < 0) d.text(hint, tx, ty, 7.5f, Draw.alpha(Theme.MUTED, in), Font.MEDIUM);
            else {
                String before = hint.substring(0, at);
                String after = hint.substring(at + key.length());
                d.text(before, tx, ty, 7.5f, Draw.alpha(Theme.MUTED, in), Font.MEDIUM);
                tx += d.textWidth(before, 7.5f, Font.MEDIUM);
                float kw = Math.max(12, d.textWidth(key, 7, Font.BOLD) + 7);
                d.panel(tx, ty - 1.5f, kw, 11, 3, Draw.alpha(0xFF2A2017, in), Draw.alpha(accent, in));
                d.textCentered(key, tx + kw / 2f, ty - 1.5f + (11 - d.lineHeight(7, Font.BOLD)) / 2f, 7, Draw.alpha(Theme.TEXT, in), Font.BOLD);
                d.text(after, tx + kw + 1, ty, 7.5f, Draw.alpha(Theme.MUTED, in), Font.MEDIUM);
            }
        }
        // the bar running out
        float bw = (w - 18) * left;
        d.rrect(x + 9, top + h - 5, w - 18, 2, 1, Draw.alpha(0xFF000000, 0.35f * in));
        if (bw > 0.5f) d.rrect(x + 9, top + h - 5, bw, 2, 1, Draw.alpha(left < 0.25f ? Theme.ERR : accent, in));
    }
}
