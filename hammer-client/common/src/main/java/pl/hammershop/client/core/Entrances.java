package pl.hammershop.client.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.module.Modules;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.TimeUnit;

/**
 * „Wejście z efektem”: a player who joins a server appears with the show they picked in the launcher
 * ({@link EntranceScenes}), at their feet, once. One's own starts about a second after the world is seen and is told to
 * the website (`POST entrance`); the players around learn it from the poll of the emotes ({@link Emotes}: its answer's
 * "entrances" {"&lt;uuid&gt;": {"entrance": "…", "ago": 800}}) and see it where that player stands. The game's server
 * hears nothing. A server behind the same address (a lobby → a mode) is a new world and counts too, but never sooner
 * than {@link #GAP_MS} after the last one; the Nether, the End and coming back to life do not. The camera flies out to
 * show the player and back in ({@link Arrival}); the show begins as it comes back, for everybody at that moment.
 */
public final class Entrances {
    /** Between two entrances of one player (the website allows no more). */
    static final long GAP_MS = 20_000L;
    /** The website tells an entrance for this long. */
    static final long KEEP_MS = 9_000L;
    /** The world is seen this many ticks before the show begins. */
    static final int SEEN_TICKS = 20;
    /** A player who looks at something else (another window) enters after this long anyway. */
    static final long PATIENCE_MS = 10_000L;
    /** A player who has just come near is asked about for this long, known to have Hammer Client or not. */
    static final long NEW_MS = 6_000L;
    static final int MAX_NEW = 8;
    /** Running shows, and how many of them (the nearest) are drawn. */
    static final int MAX_PLAYS = 8, MAX_DRAWN = 3;
    static final double RANGE = 64;
    /** Of a show that is nearly over there is nothing left to see. */
    private static final float LEAST_S = 0.7f;

    /** One running show. */
    static final class Play {
        final int kind, salt;
        final boolean own;
        final double x, y, z;
        /** In epoch ms; others' ones began a moment ago. */
        final long at;
        /** The way the show faces; not a number before its first frame. */
        float facing = Float.NaN;
        /** Sounds up to this second were played. */
        float heard;
        double far;

        Play(int kind, boolean own, double x, double y, double z, long at, long now) {
            this.kind = kind;
            this.own = own;
            this.x = x;
            this.y = y;
            this.z = z;
            this.at = at;
            this.salt = (int) (Double.doubleToLongBits(x * 31 + z) >>> 20) ^ kind * 7919;
            this.heard = (now - at) / 1000f - 0.001f;
        }

        float seconds(long now) {
            return (now - at) / 1000f;
        }
    }

    private static final List<Play> PLAYS = new ArrayList<>();
    private static final Play[] NEAR = new Play[MAX_DRAWN];
    /** Account → when their last entrance began: each is shown once. */
    private static final Map<String, Long> SHOWN = new HashMap<>();
    /** Account → since when they are near us. */
    private static final Map<String, Long> SINCE = new HashMap<>();
    /** What the website's answer brought, for the next tick (it arrives on another thread). */
    private static final ConcurrentLinkedQueue<Runnable> LATER = new ConcurrentLinkedQueue<>();

    // where the player is
    private static Object level, connection;
    private static String dimension = "";
    // the entrance that waits for the world to be seen
    private static boolean waits;
    private static long since;
    private static int seen;
    /** When the player's own last one began. */
    private static long ownAt;
    // „Wypróbuj”
    private static int trial = -1;
    private static long trialAt;
    /** The show that waits for the camera to come round ({@link Arrival}), -1 = none; and whether it is only a try. */
    private static int coming = -1;
    private static boolean comingTrial;

    private static volatile boolean busy;
    private static HttpClient http;

    private Entrances() {
    }

    public static boolean on() {
        return Modules.entrance != null && Hammer.config() != null && Modules.entrance.enabled();
    }

    /** Others' ones are worth asking about (the poll runs for them alone too). */
    public static boolean showOthers() {
        return on() && Modules.entrance.others();
    }

    // ───────────── others' ─────────────

    /**
     * The players near us who have just appeared and are not asked about yet – one of them may be entering right now
     * ({@link Presence} does not know them in their first seconds). At most {@link #MAX_NEW}, the nearest first.
     */
    static void addNewcomers(List<String> near, String me, List<String> ask, long now) {
        if (!showOthers()) {
            SINCE.clear();
            return;
        }
        SINCE.keySet().retainAll(near);
        int added = 0;
        for (String id : near) {
            Long first = SINCE.putIfAbsent(id, now);
            if (added >= MAX_NEW || first != null && now - first > NEW_MS || id.equals(me) || ask.contains(id)) continue;
            ask.add(id);
            added++;
        }
    }

    /** The poll's "entrances" (null when the answer has none). Each one plays once, from the moment it is at. */
    static void accept(List<String> asked, JsonObject answer, long now) {
        if (answer == null) return;
        for (String uuid : asked) {
            if (!(answer.get(uuid) instanceof JsonObject o)) continue;
            JsonElement id = o.get("entrance");
            int kind = id instanceof JsonPrimitive v ? EntranceScenes.kind(v.getAsString()) : -1;
            long ago = o.get("ago") instanceof JsonPrimitive v && v.isNumber() ? Math.max(0, Math.min(KEEP_MS, v.getAsLong())) : 0;
            if (kind >= 0) LATER.add(() -> begin(uuid, kind, now - ago, System.currentTimeMillis()));
        }
    }

    /** Another player's show begins where they stand now – unless it was shown already or is as good as over. */
    static void begin(String uuid, int kind, long at, long now) {
        Platform p = Hammer.platform();
        if (p == null || !showOthers()) return;
        Long before = SHOWN.get(uuid);
        if (before != null && Math.abs(before - at) < GAP_MS / 2) return;
        if (EntranceScenes.length(kind) - (now - at) / 1000f < LEAST_S) {
            SHOWN.put(uuid, at);
            return;
        }
        for (Game.Nearby n : p.game().playersAround(RANGE)) {
            if (!n.uuid().equals(uuid)) continue;
            SHOWN.put(uuid, at);
            if (SHOWN.size() > 256) SHOWN.values().removeIf(t -> now - t > 60_000L);
            play(new Play(kind, false, n.x(), n.y(), n.z(), at, now));
            return;
        }
        // not in sight yet (still loading): the next answer tells it again
    }

    private static void play(Play play) {
        if (PLAYS.size() >= MAX_PLAYS) {
            for (int i = 0; i < PLAYS.size(); i++) {
                if (PLAYS.get(i).own) continue;
                PLAYS.remove(i);
                break;
            }
        }
        PLAYS.add(play);
    }

    // ───────────── one's own ─────────────

    /** Plays a show at the player's feet, only on this screen: „Wypróbuj”. The panel closes, so it can be seen. */
    public static void tryOut(int kind) {
        if (kind < 0 || kind >= EntranceScenes.count() || !Hammer.game().inWorld()) return;
        trial = kind;
        trialAt = System.currentTimeMillis() + 350;
    }

    /** Every tick: has the player joined, has the world been seen, which sounds are due. */
    public static void tick() {
        for (Runnable r; (r = LATER.poll()) != null; ) r.run();
        Platform p = Hammer.platform();
        Sprays.World w = Sprays.world;
        if (p == null || w == null) return;
        Game g = p.game();
        long now = System.currentTimeMillis();
        where(w, g, now);
        if (level == null || Modules.entrance == null) return;
        if (trial >= 0 && now >= trialAt) {
            int kind = trial;
            trial = -1;
            arrive(p, kind, true, now);
        }
        if (!on()) {
            waits = false;
            PLAYS.removeIf(x -> !x.own);
        }
        if (waits) {
            if (p.inGameFocus() && around(w, g)) seen++;
            if (seen >= SEEN_TICKS || now - since > PATIENCE_MS) {
                waits = false;
                int kind = EntranceScenes.kind(Styles.own(Styles.ENTRANCE));
                if (kind >= 0 && !w.spectator() && (!g.alone() || Modules.entrance.singleplayer())) arrive(p, kind, false, now);
            }
        }
        Arrival.tick(p, now);
        if (coming >= 0 && Arrival.due()) {
            int kind = coming;
            coming = -1;
            enter(g, kind, !comingTrial && !g.alone(), now);
        }
        sounds(now);
    }

    /** The world is there: not only under the player's feet but all round them, so the camera has something to show. */
    private static boolean around(Sprays.World w, Game g) {
        int x = (int) Math.floor(g.x()), z = (int) Math.floor(g.z());
        for (int i = -1; i <= 1; i++) for (int k = -1; k <= 1; k++) if (!w.loaded(x + i * 16, z + k * 16)) return false;
        return true;
    }

    /** The camera takes off and the show waits for its way back; without the camera it begins now. */
    private static void arrive(Platform p, int kind, boolean only, long now) {
        coming = kind;
        comingTrial = only;
        if (Arrival.start(p, now) && Modules.entrance.sound() && FxHub.sounds != null) {
            Game g = p.game();
            FxHub.sounds.play(FxHub.Sounds.WHOOSH, g.x(), g.y() + 1, g.z(), 0.3f, 0.7f);
        }
    }

    /** Notices a new world: the first one, another server behind the same address – not another dimension or a new life. */
    private static void where(Sprays.World w, Game g, long now) {
        Object l = g.inWorld() ? w.level() : null;
        if (l == level) return;
        Object c = w.connection();
        String d = g.dimension();
        if (l != null && joined(level != null, c != connection, d.equals(dimension))) {
            waits = now - ownAt >= GAP_MS;
            since = now;
            seen = 0;
        } else if (l == null) waits = false;
        level = l;
        // nothing of the old game is held on to
        connection = l == null ? null : c;
        dimension = d;
        PLAYS.clear();
        SINCE.clear();
        trial = -1;
        coming = -1;
        Arrival.cancel(Hammer.platform());
    }

    /**
     * Whether a new world means that the player has joined a server. The game makes a new one for another dimension too:
     * that one has another name. The same dimension anew or another connection is another server.
     */
    static boolean joined(boolean wasInWorld, boolean newConnection, boolean sameDimension) {
        return !wasInWorld || newConnection || sameDimension;
    }

    private static void enter(Game g, int kind, boolean told, long now) {
        if (!comingTrial) ownAt = now;
        PLAYS.removeIf(x -> x.own);
        play(new Play(kind, true, g.x(), g.y(), g.z(), now, now));
        if (told) tell(EntranceScenes.IDS[kind]);
    }

    private static void tell(String id) {
        Config c = Hammer.config();
        if (c == null || c.api.isEmpty() || busy) return;
        busy = true;
        try {
            CompletableFuture.runAsync(() -> {
                try {
                    for (int attempt = 0; attempt < 2; attempt++) {
                        JsonObject body = new JsonObject();
                        body.addProperty("entrance", id);
                        HttpRequest req = HttpRequest.newBuilder(URI.create(c.api + "/entrance")).timeout(Duration.ofSeconds(8))
                                .header("Accept", "application/json").header("Content-Type", "application/json").header("User-Agent", "HammerClient/" + Hammer.version())
                                .header("X-Hammer-Session", Friends.session()).POST(HttpRequest.BodyPublishers.ofString(body.toString())).build();
                        HttpResponse<String> res = client().sendAsync(req, HttpResponse.BodyHandlers.ofString()).get(10, TimeUnit.SECONDS);
                        if (res.statusCode() != 401 || attempt > 0) break;
                        Friends.forgetSession();
                    }
                } catch (Exception e) {
                    // no website, no sign-in (an offline account): it was seen here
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

    // ───────────── the show ─────────────

    /** Plays the sounds whose moment has come and forgets the shows that are over. */
    private static void sounds(long now) {
        for (int i = PLAYS.size() - 1; i >= 0; i--) {
            Play play = PLAYS.get(i);
            float t = play.seconds(now);
            if (Modules.entrance.sound() && FxHub.sounds != null) {
                float[] cues = EntranceScenes.cues(play.kind);
                for (int k = 0; k + 3 < cues.length; k += 4) {
                    if (cues[k] > play.heard && cues[k] <= t) FxHub.sounds.play((int) cues[k + 1], play.x, play.y + 1, play.z, cues[k + 2], cues[k + 3]);
                }
            }
            play.heard = Math.max(play.heard, t);
            if (t >= EntranceScenes.length(play.kind)) PLAYS.remove(i);
        }
    }

    static boolean playing() {
        return !PLAYS.isEmpty();
    }

    static int plays() {
        return PLAYS.size();
    }

    /** Draws the nearest shows into the frame's pen, far ones first; `eyes`: the camera is the player's own. */
    static void draw(Fx.Pen pen, long now, boolean eyes) {
        int n = 0;
        for (int i = 0; i < PLAYS.size(); i++) {
            Play play = PLAYS.get(i);
            float t = play.seconds(now);
            if (t < 0 || t >= EntranceScenes.length(play.kind)) continue;
            double dx = pen.relX(play.x), dy = pen.relY(play.y), dz = pen.relZ(play.z);
            play.far = dx * dx + dy * dy + dz * dz;
            if (play.far > (RANGE + 16) * (RANGE + 16)) continue;
            // the three nearest, in order
            int at = Math.min(n, MAX_DRAWN);
            while (at > 0 && NEAR[at - 1].far > play.far) at--;
            if (at == MAX_DRAWN) continue;
            for (int k = Math.min(n, MAX_DRAWN - 1); k > at; k--) NEAR[k] = NEAR[k - 1];
            NEAR[at] = play;
            if (n < MAX_DRAWN) n++;
        }
        boolean few = few();
        for (int k = n - 1; k >= 0; k--) {
            Play play = NEAR[k];
            if (Float.isNaN(play.facing)) play.facing = EntranceScenes.facing(pen, play.x, play.z);
            EntranceScenes.draw(pen, play.kind, play.seconds(now), play.x, play.y, play.z, play.facing, play.salt, eyes && play.own, few || k > 0 && play.far > 24 * 24);
            NEAR[k] = null;
        }
    }

    /** The launcher's presets for slow computers: half of the pieces. */
    private static boolean few() {
        Config c = Hammer.config();
        return c != null && ("low".equals(c.graphics) || "fps".equals(c.graphics));
    }

    /** Forgets everything (the tests start clean). */
    public static void clear() {
        PLAYS.clear();
        SHOWN.clear();
        SINCE.clear();
        LATER.clear();
        level = null;
        connection = null;
        dimension = "";
        waits = false;
        ownAt = 0;
        trial = -1;
        coming = -1;
        Arrival.clear();
    }
}
