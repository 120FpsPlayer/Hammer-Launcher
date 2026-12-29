package pl.hammershop.client.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonNull;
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
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

/**
 * Emotki: the player nods, waves, dances, flosses… for a few seconds – picked on the emote wheel. A few of them
 * ({@link #FREE}) every Hammer Client player can play; the rest come with Hammer+ – or one by one with a code typed in
 * the launcher (Przedmioty na kod: its "unlocked" emotes, which the website allows that account too). Your own plays at
 * once; Hammer's website passes it on, so the players with Hammer Client around you see it too.
 *
 * <p>Sync: starting (or stopping) an emote is sent to the website with the same sign-in the friends use (the game's
 * Minecraft sign-in goes there once, is checked with Mojang and forgotten). Other players' emotes are asked about once a
 * second – only while a player with Hammer Client is close by ({@link Presence#hammer}), so a server full of players
 * without it costs nothing. The website keeps them in memory for ten seconds. Nothing here can stall or break the game.
 *
 * <p>Poses: {@link #pose} says how the body moves at a moment of an emote – rotations of the head, body, arms and legs
 * (radians, the game's model axes; NaN = as the game has it), a bend and a lean at the hips, the hips swaying, the
 * whole figure hopping and turning, and how much of it is shown (eased in and out). {@link EmoteRig} lays that over
 * the model's joints, the same way in every game version. Every emote is a little piece of animation of its own: it
 * winds up before a big move, the head and the arms follow the body a moment later, the weight shifts from leg to leg,
 * and it ends back in a standing figure. How long an emote lasts never changes – players' clients count it themselves.
 */
public final class Emotes {
    /** The emotes every Hammer Client player can play (no Hammer+ needed) – first on the wheel. The website has the same list. */
    public static final List<String> FREE = List.of("nod", "headshake", "shrug");
    /**
     * Every emote in the order of the wheel: the free ones, then the Hammer+ ones (the first eight as they always were,
     * then the newer). The wheel shows them {@link #PAGE} at a time, clockwise from the top.
     */
    public static final List<String> IDS = List.of("nod", "headshake", "shrug",
            "wave", "dance", "clap", "cheer", "bow", "facepalm", "point", "dab",
            "floss", "robot", "guitar", "zombie", "salute", "tpose", "laugh", "cry", "kick", "think", "boxing", "jacks", "chicken");
    /**
     * The emotes of the seasons („Sezon”, {@link Seasons}): won by playing in their month, never lent by Hammer+ and never
     * sold. The wheel shows them only to who has them, on a page of their own after the others ({@link #at}).
     */
    public static final List<String> SEASON = List.of("s1forging", "s2skate", "s3swim");
    /** Emotes on one page of the wheel (its eight slices). */
    public static final int PAGE = 8;
    /**
     * Emotki w duecie: played by two players face to face – one invites ({@link Duo}), the other accepts, and both play
     * it from the same moment, each their own half. Only who invites must own it; {@link #FREE_DUO} everyone may invite
     * to. The website has the same lists. They are on the wheel's page „W duecie” ({@link #duoPage}).
     */
    public static final List<String> DUO = List.of("highfive", "hug", "duodance");
    public static final List<String> FREE_DUO = List.of("highfive");
    /** Where the duo emotes sit on their page: top, bottom right, bottom left – the 1st, 4th and 6th slice. */
    private static final int[] DUO_SLOTS = {0, 3, 5};
    private static final Map<String, Integer> LENGTH_MS = Map.ofEntries(
            Map.entry("nod", 1800), Map.entry("headshake", 1800), Map.entry("shrug", 2200),
            Map.entry("wave", 2600), Map.entry("dance", 5600), Map.entry("clap", 2600), Map.entry("cheer", 2600), Map.entry("bow", 2400),
            Map.entry("facepalm", 2800), Map.entry("point", 2600), Map.entry("dab", 1900),
            Map.entry("floss", 4200), Map.entry("robot", 4800), Map.entry("guitar", 4000), Map.entry("zombie", 4000), Map.entry("salute", 2400),
            Map.entry("tpose", 3000), Map.entry("laugh", 3200), Map.entry("cry", 3400), Map.entry("kick", 2600), Map.entry("think", 3400),
            Map.entry("boxing", 3000), Map.entry("jacks", 3200), Map.entry("chicken", 3800),
            Map.entry("s1forging", 4400), Map.entry("s2skate", 5200), Map.entry("s3swim", 5200),
            Map.entry("highfive", 3200), Map.entry("hug", 4200), Map.entry("duodance", 6000));

    public static final int HEAD = 0;
    public static final int BODY = 3;
    public static final int RIGHT_ARM = 6;
    public static final int LEFT_ARM = 9;
    public static final int RIGHT_LEG = 12;
    public static final int LEFT_LEG = 15;
    /** pose[BEND]: the upper body leans forward at the hips by this angle (radians). */
    public static final int BEND = 18;
    /** pose[WEIGHT]: 0 = the game's own pose, 1 = the emote's. */
    public static final int WEIGHT = 19;
    /** pose[LEAN]: the upper body leans sideways at the hips (radians, positive: towards the player's left). */
    public static final int LEAN = 20;
    /** pose[HOP]: the whole figure off the ground (model pixels, 16 to a block; negative: sunk a little). */
    public static final int HOP = 21;
    /** pose[SWAY]: the hips go to a side (model pixels, positive: the player's left) – the feet stay where they are. */
    public static final int SWAY = 22;
    /** pose[TURN]: the whole figure turns round where it stands (radians). */
    public static final int TURN = 23;
    /**
     * pose[STEP]: a duo emote's steps towards the partner, 0 (where the player stands) … 1 (as close as the emote wants,
     * {@link Duo#reach}). Who draws the figure turns it into model pixels; the real character never moves.
     */
    public static final int STEP = 24;
    /**
     * pose[FACE]: a duo emote's figure turns towards the partner by this angle (radians, the same way as {@link #TURN}).
     * The emote itself leaves it 0; who draws the figure knows where the partner stands. The steps go this way.
     */
    public static final int FACE = 25;
    /**
     * pose[GLIDE_X], pose[GLIDE_Z]: the whole figure stands beside its place by so much (model pixels; x to the player's
     * left, z to the back, whichever way the figure itself is turned) – a skater going round. Only the drawing moves.
     */
    public static final int GLIDE_X = 26;
    public static final int GLIDE_Z = 27;
    public static final int SIZE = 28;

    private static final long POLL_MS = 1000L;
    private static final long KEEP_MS = 10_000L;

    /**
     * An emote that plays: which one and when it started (System.currentTimeMillis() – a duo emote is learnt a moment
     * before it starts, so this can lie ahead). One in a duo also has the partner's account (`with`, 32 hex digits) and
     * its half: role 0 = who invited, 1 = who accepted.
     */
    public record Playing(String id, long startedAt, String with, int role) {
        public Playing(String id, long startedAt) {
            this(id, startedAt, null, 0);
        }

        public boolean duo() {
            return with != null;
        }

        public float seconds(long now) {
            return (now - startedAt) / 1000f;
        }

        public boolean over(long now) {
            return now - startedAt >= length(id);
        }
    }

    private static volatile Playing own;
    private static final Map<String, Playing> OTHERS = new ConcurrentHashMap<>();
    /** The camera view before an emote turned it to the front (-1 = it did not). */
    private static int cameraBefore = -1;
    private static boolean wasMoving;
    private static volatile boolean busyPoll;
    private static volatile boolean busySend;
    private static volatile long nextPoll;
    private static volatile long quietUntil;
    /** The last change sent (an id, or "" for stop) – sent again when the website was busy. */
    private static volatile String pending;
    /**
     * Answers of the website wait here for the game's own thread: an invite looks through the players around, a duo that
     * starts turns the camera – from the web client's thread that ran into the frame being drawn.
     */
    private static final java.util.concurrent.ConcurrentLinkedQueue<Runnable> LATER = new java.util.concurrent.ConcurrentLinkedQueue<>();
    private static HttpClient http;

    private Emotes() {
    }

    public static boolean known(String id) {
        return id != null && LENGTH_MS.containsKey(id);
    }

    /** A duo emote ({@link #DUO}): played by two, never alone. */
    public static boolean duo(String id) {
        return DUO.contains(id);
    }

    /** How long an emote plays (ms). */
    public static int length(String id) {
        Integer ms = LENGTH_MS.get(id);
        return ms == null ? 2000 : ms;
    }

    /** A free emote: every Hammer Client player may play it. */
    public static boolean free(String id) {
        return FREE.contains(id);
    }

    /** This game version can pose the model (so emotes can be played at all). */
    public static boolean available() {
        return Hammer.platform() != null && Hammer.platform().supports(Platform.Feature.EMOTES);
    }

    /** The player may play this emote now: a free one always, the others covered by a running Hammer+ or owned. */
    public static boolean unlocked(String id) {
        return available() && allowed(id, Hammer.plus(), Hammer.config());
    }

    /**
     * An emote this player may play: a free one; one Hammer+ covers while it runs (the launcher's "plusSet" – every one
     * from an older launcher); or one the launcher says they own (bought in the shop or unlocked with a code).
     */
    public static boolean allowed(String id, boolean plus, Config c) {
        if (!known(id)) return false;
        if (free(id) || FREE_DUO.contains(id)) return true;
        return c == null ? plus : c.mayUse(plus, Config.UNLOCKED_EMOTES, id);
    }

    /** A locked emote Hammer+ would give (it covers it) – false for one bought only in the launcher's shop. */
    public static boolean inPlus(String id, Config c) {
        return c == null || c.plusCovers(Config.UNLOCKED_EMOTES, id);
    }

    private static List<String> wheel = IDS;
    private static int wheelOf;

    /** The emotes played alone the wheel shows: {@link #IDS} – and after them, from a new page on, the season ones the player has won. */
    public static List<String> wheel() {
        Config c = Hammer.config();
        int have = 0;
        if (c != null) for (int i = 0; i < SEASON.size(); i++) if (c.owns(Config.UNLOCKED_EMOTES, SEASON.get(i))) have |= 1 << i;
        if (have != wheelOf) {
            wheelOf = have;
            List<String> all = new ArrayList<>(IDS);
            for (int i = 0; i < SEASON.size(); i++) if ((have >> i & 1) != 0) all.add(SEASON.get(i));
            wheel = have == 0 ? IDS : List.copyOf(all);
        }
        return wheel;
    }

    /** How many pages of {@link #PAGE} the wheel has: the emotes played alone, „W duecie”, „Zwierzak” and – where there is graffiti – „Graffiti”. */
    public static int pages() {
        return petPage() + (Sprays.on() ? 2 : 1);
    }

    /** The page after the emotes played alone, „W duecie”: the duo emotes ({@link #DUO}). */
    public static int duoPage() {
        return (wheel().size() + PAGE - 1) / PAGE;
    }

    /** The page „Zwierzak”: the tricks of the player's pet ({@link PetTricks#at} – no emotes there). */
    public static int petPage() {
        return duoPage() + 1;
    }

    /** The page „Graffiti”, the last one: seven pictures ({@link Sprays#wheel}) and the way to all of them; -1 without graffiti. */
    public static int sprayPage() {
        return Sprays.on() ? petPage() + 1 : -1;
    }

    /** The emote in slot `slot` (0 … PAGE - 1, clockwise from the top) of page `page`, or null for an empty slot. */
    public static String at(int page, int slot) {
        if (page == duoPage()) {
            for (int k = 0; k < DUO_SLOTS.length && k < DUO.size(); k++) if (DUO_SLOTS[k] == slot) return DUO.get(k);
            return null;
        }
        int i = page * PAGE + slot;
        return page < 0 || page > duoPage() || slot < 0 || slot >= PAGE || i >= wheel().size() ? null : wheel().get(i);
    }

    /** Page `page` moved by `by`, going round (after the last page comes the first). */
    public static int turn(int page, int by) {
        int n = pages();
        return ((page + by) % n + n) % n;
    }

    private static boolean showOthers() {
        return Modules.emotes == null || Modules.emotes.others();
    }

    // ───────────── your own ─────────────

    /** Starts an emote (from the wheel); another one that plays stops. A Hammer+ one does nothing without Hammer+ (unless owned through a code). */
    public static void play(String id) {
        if (!unlocked(id) || duo(id)) return;
        begin(new Playing(id, System.currentTimeMillis()));
        send(id);
    }

    /**
     * A duo emote starts for this player: accepted here, or the invited player accepted ours ({@link Duo}). The website
     * knows already – it started it for both – so nothing is sent.
     */
    static void playDuo(Playing p) {
        if (p == null || !p.duo() || !available()) return;
        Playing before = own;
        if (before != null && before.id.equals(p.id) && p.with.equals(before.with) && Math.abs(before.startedAt - p.startedAt) < 1500) return;
        begin(p);
    }

    private static void begin(Playing p) {
        own = p;
        wasMoving = true; // keys still held from before do not stop it – only a new move does
        Platform pl = Hammer.platform();
        if (cameraBefore < 0 && (Modules.emotes == null || Modules.emotes.camera()) && pl.cameraMode() == 0) {
            cameraBefore = 0;
            pl.setCameraMode(2);
        }
    }

    /** Stops your emote (you moved, or picked "stop" on the wheel). */
    public static void stop() {
        if (own == null) return;
        own = null;
        restoreCamera();
        send("");
    }

    public static Playing own() {
        return own;
    }

    private static void restoreCamera() {
        Platform p = Hammer.platform();
        if (cameraBefore >= 0 && p != null) {
            if (p.cameraMode() == 2) p.setCameraMode(cameraBefore);
            cameraBefore = -1;
        }
    }

    /** The emote a player plays now (account id as 32 hex digits), or null. Called for every drawn player – it never waits. */
    public static Playing of(String uuid, boolean self) {
        long now = System.currentTimeMillis();
        if (self) {
            Playing p = own;
            return p != null && !p.over(now) ? p : null;
        }
        if (uuid == null || !showOthers()) return null;
        Playing p = OTHERS.get(uuid);
        if (p != null && p.over(now)) {
            OTHERS.remove(uuid, p);
            return null;
        }
        return p;
    }

    /** Fills `pose` for the emote a player plays now; false (and nothing filled) when there is none. */
    public static boolean poseOf(String uuid, boolean self, float[] pose) {
        return poseAt(of(uuid, self), System.currentTimeMillis(), pose);
    }

    /** Fills `pose` for an emote that plays (from {@link #of}) at the moment `now`; false when there is none to show. */
    public static boolean poseAt(Playing p, long now, float[] pose) {
        if (p == null) return false;
        pose(p.id, p.seconds(now), p.role, pose);
        return pose[WEIGHT] > 0;
    }

    // ───────────── 20 times per second ─────────────

    public static void tick() {
        Platform p = Hammer.platform();
        if (p == null) return;
        later();
        Game g = p.game();
        long now = System.currentTimeMillis();
        Playing mine = own;
        if (mine != null) {
            boolean moving = p.moveKey(Platform.Move.FORWARD) || p.moveKey(Platform.Move.BACK) || p.moveKey(Platform.Move.LEFT) || p.moveKey(Platform.Move.RIGHT)
                    || p.moveKey(Platform.Move.JUMP) || p.moveKey(Platform.Move.SNEAK) || p.moveKey(Platform.Move.ATTACK) || p.moveKey(Platform.Move.USE);
            boolean startedMoving = moving && !wasMoving;
            wasMoving = moving;
            if (!g.inWorld() || startedMoving) stop();
            else if (mine.over(now)) {
                own = null;
                restoreCamera();
            }
        }
        if (pending != null && !busySend && now >= quietUntil) send(pending);
        PetTricks.tick(g, now);
        poll(g, now);
    }

    /** What the website answered since the last tick. */
    static void later() {
        for (Runnable r; (r = LATER.poll()) != null; ) r.run();
    }

    /** An answer that came on any thread: read there, taken over on the game's. */
    static void answered(List<String> ask, String body, long at, String me) {
        JsonObject o = answer(body);
        LATER.add(() -> {
            try {
                accept(ask, o, at, me);
            } catch (RuntimeException e) {
                nextPoll = System.currentTimeMillis() + 20_000L; // something odd in it: not asked again at once
            }
        });
    }

    // ───────────── talking to the website ─────────────

    private static void send(String id) {
        Config c = Hammer.config();
        Game g = Hammer.platform().game();
        if (c == null || c.api.isEmpty() || !g.inWorld() || g.alone()) {
            pending = null;
            return;
        }
        if (busySend) {
            pending = id; // the newest change goes out when the one on its way is answered
            return;
        }
        pending = null;
        busySend = true;
        CompletableFuture.runAsync(() -> {
            try {
                for (int attempt = 0; attempt < 2; attempt++) {
                    String session = Friends.session();
                    JsonObject body = new JsonObject();
                    if (id.isEmpty()) body.add("emote", JsonNull.INSTANCE);
                    else body.addProperty("emote", id);
                    HttpRequest req = HttpRequest.newBuilder(URI.create(c.api + "/emote")).timeout(Duration.ofSeconds(8))
                            .header("Accept", "application/json").header("Content-Type", "application/json").header("User-Agent", "HammerClient/" + Hammer.version())
                            .header("X-Hammer-Session", session).POST(HttpRequest.BodyPublishers.ofString(body.toString())).build();
                    HttpResponse<String> res = client().sendAsync(req, HttpResponse.BodyHandlers.ofString()).get(10, TimeUnit.SECONDS);
                    if (res.statusCode() == 401 && attempt == 0) {
                        Friends.forgetSession(); // ran out or the website started over: sign in once more
                        continue;
                    }
                    if (res.statusCode() == 429) quietUntil = System.currentTimeMillis() + 1500;
                    break;
                }
            } catch (Exception e) {
                // no website, no sign-in (an offline account): the emote still plays here
                quietUntil = System.currentTimeMillis() + 30_000L;
            } finally {
                busySend = false;
            }
        });
    }

    /**
     * Once a second while a player with Hammer Client is near: what are they playing (and which reactions pop up over
     * them)? With the player's own session the answer also carries a duo invite waiting for them ({@link Duo}); while
     * the player's own invite waits, their own account is asked about too – it starts when the other one accepts.
     * With nobody known to have Hammer Client near, the few players right next to the player are asked about every
     * three seconds: one of them may be inviting.
     */
    private static void poll(Game g, long now) {
        if (busyPoll || now < nextPoll) return;
        Config c = Hammer.config();
        boolean others = showOthers();
        boolean social = Duo.listening() || Reactions.showOthers() || Entrances.showOthers() || PetTricks.showOthers();
        if (c == null || c.api.isEmpty() || !g.inWorld() || g.alone() || !(others || social)) {
            OTHERS.clear();
            return;
        }
        nextPoll = now + POLL_MS;
        String me = g.playerUuid();
        List<String> ask = new ArrayList<>();
        List<String> near = g.nearbyPlayers(48);
        for (String id : near) {
            if (ask.size() >= 40) break;
            // the free emotes are played without Hammer+ too: everyone with Hammer Client is worth asking about
            if (!id.equals(me) && Presence.hammer(id)) ask.add(id);
        }
        Entrances.addNewcomers(near, me, ask, now);
        String session = Duo.listening() ? Friends.cachedSession() : "";
        if (ask.isEmpty() && !session.isEmpty()) {
            for (String id : g.nearbyPlayers(Duo.RANGE + 1)) if (!id.equals(me) && ask.size() < 4) ask.add(id);
            nextPoll = now + 3 * POLL_MS;
        }
        if (Duo.waiting() && me != null && !me.isEmpty()) ask.add(me);
        if (ask.isEmpty()) {
            OTHERS.clear();
            return;
        }
        busyPoll = true;
        try {
            HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(c.api + "/emotes?uuids=" + String.join(",", ask))).timeout(Duration.ofSeconds(6))
                    .header("Accept", "application/json").header("User-Agent", "HammerClient/" + Hammer.version());
            if (!session.isEmpty()) b.header("X-Hammer-Session", session);
            HttpRequest req = b.GET().build();
            client().sendAsync(req, HttpResponse.BodyHandlers.ofString()).orTimeout(8, TimeUnit.SECONDS).whenComplete((res, err) -> {
                try {
                    if (err != null || res.statusCode() != 200) throw new IllegalStateException(err != null ? String.valueOf(err.getMessage()) : "HTTP " + res.statusCode());
                    answered(ask, res.body(), System.currentTimeMillis(), me);
                } catch (RuntimeException e) {
                    nextPoll = System.currentTimeMillis() + 20_000L; // the website is unreachable or slow: ask again later
                } finally {
                    busyPoll = false;
                }
            });
        } catch (RuntimeException e) {
            busyPoll = false;
            nextPoll = now + 20_000L;
        } catch (LinkageError e) {
            busyPoll = false;
            nextPoll = Long.MAX_VALUE;
        }
    }

    /** {@link #accept(List, String, long, String)} without the player's own account (the tests of plain emotes). */
    public static void accept(List<String> asked, String body, long now) {
        accept(asked, body, now, null);
    }

    /**
     * Stores an answer {"emotes": {"&lt;uuid&gt;": {"emote": "wave", "ago": 1200}}}: everyone asked about and not in it
     * plays nothing. An emote that is already playing keeps its start (so it does not jump back a little each second).
     * A duo emote also says "with" (the partner's account) and "role", and comes a moment before it starts ("ago"
     * below zero – every client around starts it on the same frame). `me` is the player's own account: asked about
     * while their invite waits, its duo is started here ({@link Duo#started}). The optional "reactions" go to
     * {@link Reactions}, "entrances" to {@link Entrances}, "tricks" to {@link PetTricks}, the "invite" waiting for this player to {@link Duo#offered}.
     */
    public static void accept(List<String> asked, String body, long now, String me) {
        accept(asked, answer(body), now, me);
    }

    /** The answer as JSON; an exception when it is something else (the asking then waits a while). */
    private static JsonObject answer(String body) {
        JsonElement root = pl.hammershop.client.core.Json.parse(body);
        if (!root.isJsonObject() || !(root.getAsJsonObject().get("emotes") instanceof JsonObject)) throw new IllegalStateException("bad answer");
        return root.getAsJsonObject();
    }

    private static void accept(List<String> asked, JsonObject o, long now, String me) {
        JsonObject emotes = o.getAsJsonObject("emotes");
        for (String uuid : asked) {
            Playing p = parse(emotes.get(uuid), now);
            if (uuid.equals(me)) {
                if (p != null && p.duo()) Duo.started(p, now);
                continue;
            }
            if (p == null) {
                OTHERS.remove(uuid);
                continue;
            }
            Playing before = OTHERS.get(uuid);
            if (before != null && before.id.equals(p.id) && java.util.Objects.equals(before.with, p.with) && Math.abs(before.startedAt - p.startedAt) < 1500) continue;
            if (p.over(now)) OTHERS.remove(uuid);
            else OTHERS.put(uuid, p);
        }
        Reactions.accept(asked, o.get("reactions") instanceof JsonObject r ? r : null, now);
        Entrances.accept(asked, o.get("entrances") instanceof JsonObject r ? r : null, now);
        PetTricks.accept(asked, o.get("tricks") instanceof JsonObject r ? r : null, now);
        if (o.get("invite") instanceof JsonObject invite) Duo.offered(invite, now);
    }

    /** One entry of the answer's "emotes" as it plays here, or null (nothing, an unknown emote, a duo without a partner). */
    static Playing parse(JsonElement e, long now) {
        if (e == null || !e.isJsonObject()) return null;
        JsonObject o = e.getAsJsonObject();
        String id = o.get("emote") instanceof JsonPrimitive v ? v.getAsString() : null;
        if (!known(id)) return null;
        long ago = o.get("ago") instanceof JsonPrimitive v ? v.getAsLong() : 0;
        if (!duo(id)) return new Playing(id, now - Math.max(0, Math.min(KEEP_MS, ago)));
        String with = o.get("with") instanceof JsonPrimitive v ? v.getAsString() : "";
        int role = o.get("role") instanceof JsonPrimitive v && v.getAsInt() == 1 ? 1 : 0;
        if (!with.matches("[0-9a-f]{32}")) return null;
        return new Playing(id, now - Math.max(-Duo.LEAD_MAX_MS, Math.min(KEEP_MS, ago)), with, role);
    }

    private static HttpClient client() {
        if (http == null) http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build();
        return http;
    }

    /** Forgets everything (the tests start clean). */
    public static void clear() {
        own = null;
        LATER.clear();
        OTHERS.clear();
        Duo.clear();
        Reactions.clear();
        Entrances.clear();
        PetTricks.clear();
        Movers.clear();
        cameraBefore = -1;
        pending = null;
        nextPoll = 0;
        quietUntil = 0;
    }

    // ───────────── poses ─────────────

    private static final float PI = (float) Math.PI;
    private static final float TAU = (float) (Math.PI * 2);

    // Moments the particles of EmoteEffects go by – the same numbers the poses use, so a flash sits on its clap.
    /** Claps: the hands first meet at CLAP_FIRST seconds, then CLAP_RATE times a second, CLAP_COUNT times in all. */
    static final float CLAP_FIRST = 0.32f;
    static final float CLAP_RATE = 3.4f;
    static final int CLAP_COUNT = 7;
    /** The dance and the air guitar: beats a second (a whole number of beats fits the emote, so it loops cleanly). */
    static final float DANCE_BEAT = 12 / 5.6f;
    static final float GUITAR_BEAT = 2.5f;
    /** The robot snaps into a new pose this many times a second. */
    static final float ROBOT_RATE = 10 / 4.8f;
    /** A cheer: the top of the two jumps. */
    static final float[] CHEER_TOPS = {0.54f, 1.25f};
    /** A kick: the moments the foot is out furthest. */
    static final float[] KICK_HITS = {0.62f, 1.78f};
    /** Boxing: when each punch lands, and which fist it is (true = the right one). */
    static final float[] PUNCH_AT = {0.5f, 0.8f, 1.15f, 1.75f, 2.27f};
    static final boolean[] PUNCH_RIGHT = {false, false, true, false, true};
    /** Thinking: the moment of "aha!". */
    static final float THINK_IDEA = 2.42f;
    /** The chicken: wing flaps a second while it struts, when the tail shake starts and when it crows with a hop. */
    static final float CHICKEN_FLAP = 3f;
    static final float CHICKEN_SHAKE = 2.15f;
    static final float CHICKEN_CROW = 3.3f;
    /** Jumping jacks: the first one starts here and each takes this long. */
    static final float JACKS_FIRST = 0.25f;
    static final float JACKS_EACH = 0.675f;
    /** The high five: the moment the hands meet. */
    static final float HIGHFIVE_HIT = 1.02f;
    /** The hug: the squeezes (a heart rises over the two at each). */
    static final float[] HUG_SQUEEZE = {1.5f, 2.15f, 2.75f};
    /** The dance for two: beats a second, and the moment of the double high five. */
    static final float DUO_BEAT = 2f;
    static final float DUO_FIVE = 3.75f;

    /** Kucie: when the hammer comes down on the blade – three blows and, after a wind-up, the big one. */
    static final float[] FORGE_HITS = {0.95f, 1.6f, 2.25f, 3.35f};
    /** Skating: a round on the ice between these two moments, then a jump with two turns in the air. */
    static final float SKATE_FROM = 0.3f, SKATE_TO = 3.0f;
    static final float SKATE_JUMP = 3.3f, SKATE_LAND = 4.08f;
    /** How wide the skater's round is (model pixels from its middle). */
    static final float SKATE_ROUND = 7f;
    /** Swimming: the figure lies in the water between these two moments, so many strokes of the crawl a second. */
    static final float SWIM_FROM = 0.75f, SWIM_TO = 3.42f;
    static final float SWIM_RATE = 1 / 1.3f;
    /** … and out of it with a leap. */
    static final float SWIM_LEAP = 3.8f;

    /**
     * The robot's poses, one after another: right arm x, z, left arm x, z, head turn, body turn, lean, bend, right leg,
     * left leg. The first and the last are a standing figure.
     */
    private static final float[][] ROBOT = {
        {0, 0.07f, 0, -0.07f, 0, 0, 0, 0, 0, 0},
        {-1.57f, 0, 0, -0.07f, 0, 0, 0, 0, 0, 0},
        {-1.57f, 0, -1.57f, 0, 0.6f, 0, 0, 0, 0, 0},
        {-1.57f, 0, -1.57f, 0, -0.6f, 0.4f, 0, 0, -0.4f, 0},
        {0, 1.57f, -1.57f, 0, 0, 0.4f, 0.14f, 0, 0, 0},
        {0, 1.57f, 0, -1.57f, 0, 0, -0.14f, 0, 0, 0},
        {-2.9f, 0, 0, -1.57f, 0.5f, -0.4f, 0, 0, 0, -0.4f},
        {-2.9f, 0, -2.9f, 0, 0, 0, 0, 0, 0, 0},
        {-1.2f, 0, -1.2f, 0, 0, 0, 0, 0.42f, 0, 0},
        {0, 0.07f, 0, -0.07f, 0, 0, 0, 0.42f, 0, 0},
        {0, 0.07f, 0, -0.07f, 0, 0, 0, 0, 0, 0}};

    /** The moment of an emote that tells best what it is (seconds) – the emote wheel shows its figures like that. */
    public static float still(String id) {
        return switch (id == null ? "" : id) {
            case "nod" -> 0.4f;
            case "headshake" -> 0.3f;
            case "shrug" -> 0.9f;
            case "wave" -> 0.78f;
            case "dance" -> 0.95f;
            case "clap" -> 0.76f;
            case "cheer" -> 0.5f;
            case "bow" -> 1.2f;
            case "facepalm" -> 1.2f;
            case "point" -> 0.75f;
            case "dab" -> 0.75f;
            case "floss" -> 0.875f;
            case "robot" -> 2.75f;
            case "guitar" -> 1.0f;
            case "zombie" -> 1.05f;
            case "salute" -> 1.0f;
            case "tpose" -> 0.48f;
            case "laugh" -> 0.8f;
            case "cry" -> 1.0f;
            case "kick" -> 0.63f;
            case "think" -> 1.25f;
            case "boxing" -> 1.16f;
            case "jacks" -> 0.56f;
            case "chicken" -> 0.58f;
            case "s1forging" -> 0.94f;
            case "s2skate" -> 4.4f;
            case "s3swim" -> 1.62f;
            case "highfive" -> HIGHFIVE_HIT;
            case "hug" -> 1.9f;
            case "duodance" -> 2.6f;
            default -> length(id) / 1000f * 0.42f;
        };
    }

    private static float sin(double v) {
        return (float) Math.sin(v);
    }

    private static float cos(double v) {
        return (float) Math.cos(v);
    }

    private static float clamp(float t) {
        return t < 0 ? 0 : t > 1 ? 1 : t;
    }

    private static float smooth(float t) {
        t = clamp(t);
        return t * t * (3 - 2 * t);
    }

    /** 0 before `from`, 1 after `to` (seconds), eased at both ends. */
    private static float ramp(float t, float from, float to) {
        return smooth((t - from) / (to - from));
    }

    /** Like {@link #ramp}, but fast at first and slowing down into the end. */
    private static float out(float t, float from, float to) {
        float v = 1 - clamp((t - from) / (to - from));
        return 1 - v * v * v;
    }

    /** Like {@link #ramp}, but slow at first and fastest at the end – a swing that lands. */
    private static float in(float t, float from, float to) {
        float v = clamp((t - from) / (to - from));
        return v * v * v;
    }

    /** Like {@link #ramp}, but it shoots a little past 1 and comes back: a move that snaps into place. */
    private static float snap(float t, float from, float to) {
        float v = clamp((t - from) / (to - from)) - 1;
        return 1 + 2.70158f * v * v * v + 1.70158f * v * v;
    }

    /** 0 → 1 → 0: rises from `from` to `top`, falls until `to`. */
    private static float bump(float t, float from, float top, float to) {
        if (t <= from || t >= to) return 0;
        return t < top ? smooth((t - from) / (top - from)) : smooth((to - t) / (to - top));
    }

    /** The height of a jump from `from` to `to`: 0 at both ends, 1 in the middle. */
    private static float arc(float t, float from, float to) {
        float v = (t - from) / (to - from);
        return v <= 0 || v >= 1 ? 0 : 4 * v * (1 - v);
    }

    /** Where on its round the skater is, 0 … 1. */
    static float skateRound(float t) {
        return smoothRun((t - SKATE_FROM) / (SKATE_TO - SKATE_FROM));
    }

    /** … and how far that is to the left and to the back of its place (model pixels): the round lies about the place itself. */
    static float skateX(float round) {
        return SKATE_ROUND * (1 - cos(TAU * round)) - SKATE_ROUND * smooth(round * 5) * smooth((1 - round) * 5);
    }

    static float skateZ(float round) {
        return -SKATE_ROUND * sin(TAU * round);
    }

    /** 0 → 1 at an even pace, eased a little where it starts and where it ends. */
    private static float smoothRun(float t) {
        t = clamp(t);
        float w = 0.16f, v = 1 / (1 - w);
        if (t < w) return v * t * t / (2 * w);
        if (t > 1 - w) return 1 - v * (1 - t) * (1 - t) / (2 * w);
        return v * (t - w / 2);
    }

    /** One arm of the crawl (`turns`: how many strokes so far): quickly over the back to the front, then a long pull under the belly to the hip. */
    private static float stroke(float turns) {
        float f = frac(turns);
        return f < 0.36f ? 0.35f + (PI - 0.2f) * smooth(f / 0.36f) : -PI + 0.15f + (PI + 0.2f) * smooth((f - 0.36f) / 0.64f);
    }

    /** What is left of a move that stopped at `at`: it rings on, `rate` times a second, dying away. */
    private static float ring(float t, float at, float rate, float fade) {
        if (t < at) return 0;
        float u = t - at;
        return (float) (Math.exp(-fade * u) * Math.sin(u * TAU * rate));
    }

    /** A sine that stays longer at its ends and goes quickly through the middle. */
    private static float swing(double turns) {
        float s = (float) Math.sin(turns * TAU);
        return Math.signum(s) * (float) Math.pow(Math.abs(s), 0.55);
    }

    private static float frac(float v) {
        return v - (float) Math.floor(v);
    }

    /** One nod of three (the chin drops fast and comes up slower), each smaller than the one before. */
    private static float nodAt(float t) {
        float p = (t - 0.22f) / 0.44f;
        if (p < 0 || p >= 3) return 0;
        float f = frac(p);
        float d = f < 0.36f ? smooth(f / 0.36f) : 1 - smooth((f - 0.36f) / 0.64f);
        return d * (1 - 0.2f * (float) Math.floor(p));
    }

    /** The head going left and right for "no", each turn smaller than the one before. */
    private static float shakeAt(float t) {
        float u = t - 0.16f;
        if (u < 0) return 0;
        return sin(u * TAU * 2.05) * (1 - 0.45f * clamp(u / 1.4f)) * (1 - ramp(t, 1.3f, 1.62f));
    }

    /** A punch that lands at `at`: out in a flash, back a little slower. */
    private static float punch(float t, float at) {
        return out(t, at - 0.1f, at) * (1 - ramp(t, at + 0.03f, at + 0.22f));
    }

    /**
     * How the body moves `t` seconds into emote `id`: pose[HEAD … LEFT_LEG + 2] = x, y, z rotations of the head, body,
     * right arm, left arm, right leg and left leg (NaN = leave the game's), then pose[BEND], pose[WEIGHT], pose[LEAN],
     * pose[HOP], pose[SWAY] and pose[TURN]. Nothing is allocated: the game asks for every drawn player every frame.
     */
    public static void pose(String id, float t, float[] pose) {
        pose(id, t, 0, pose);
    }

    /**
     * {@link #pose(String, float, float[])} for one half of an emote: role 0 (who invited a duo emote, and every emote
     * played alone) or 1 (who accepted). Two players face to face play the high five and the dance for two as each
     * other's mirror image – the hand raised is the one on the partner's side; in the hug both reach over the same
     * shoulder of their own (so their arms cross), the one who accepted a moment later.
     */
    public static void pose(String id, float t, int role, float[] pose) {
        float len = length(id) / 1000f;
        boolean second = role == 1 && duo(id);
        // the hug: who accepted follows a moment behind (the weight still eases in and out on the shared clock)
        poseOf(id, second && "hug".equals(id) ? t - 0.08f : t, len, pose);
        if (pose[WEIGHT] > 0) pose[WEIGHT] = t < 0 || t > len ? 0 : Math.min(smooth(t / 0.22f), smooth((len - t) / 0.3f));
        if (second && !"hug".equals(id)) mirror(pose);
    }

    /** The pose as seen in a mirror: left and right swapped, every turn and tilt the other way round. */
    static void mirror(float[] pose) {
        for (int k = 0; k < 3; k++) {
            float r = pose[RIGHT_ARM + k];
            pose[RIGHT_ARM + k] = pose[LEFT_ARM + k];
            pose[LEFT_ARM + k] = r;
            float l = pose[RIGHT_LEG + k];
            pose[RIGHT_LEG + k] = pose[LEFT_LEG + k];
            pose[LEFT_LEG + k] = l;
        }
        for (int part = HEAD; part <= LEFT_LEG; part += 3) {
            pose[part + 1] = -pose[part + 1];
            pose[part + 2] = -pose[part + 2];
        }
        pose[LEAN] = -pose[LEAN];
        pose[SWAY] = -pose[SWAY];
        pose[TURN] = -pose[TURN];
        pose[GLIDE_X] = -pose[GLIDE_X];
    }

    private static void poseOf(String id, float t, float len, float[] pose) {
        Arrays.fill(pose, 0, HEAD + 18, Float.NaN);
        pose[BEND] = 0;
        pose[LEAN] = 0;
        pose[HOP] = 0;
        pose[SWAY] = 0;
        pose[TURN] = 0;
        pose[STEP] = 0;
        pose[FACE] = 0;
        pose[GLIDE_X] = 0;
        pose[GLIDE_Z] = 0;
        pose[WEIGHT] = 1;
        // how deep the knees give (model pixels): the hips sink and the feet slide apart, so they stay on the ground
        float squat = 0;
        switch (id) {
            case "nod" -> {
                // "yes": the chin lifts a little, then three nods – down fast, up slower, each one smaller; the
                // shoulders go with the head a moment later
                float n = nodAt(t);
                float late = nodAt(t - 0.07f);
                float lift = bump(t, 0.02f, 0.14f, 0.32f);
                pose[HEAD] = -0.15f * lift + 0.6f * n;
                pose[HEAD + 1] = 0;
                pose[HEAD + 2] = 0;
                pose[BEND] = 0.12f * late - 0.03f * lift;
                pose[HOP] = -0.3f * late;
                arm(pose, RIGHT_ARM, -0.1f * late, 0, 0.07f + 0.03f * late);
                arm(pose, LEFT_ARM, -0.1f * late, 0, -0.07f - 0.03f * late);
            }
            case "headshake" -> {
                // "no": the head winds up a little, then goes left and right, each turn smaller; the shoulders turn
                // against it a moment later and the weight rocks from foot to foot
                float s = shakeAt(t);
                float late = shakeAt(t - 0.09f);
                float e = Math.min(ramp(t, 0, 0.2f), ramp(len - t, 0, 0.3f));
                pose[HEAD] = 0.12f * e;
                pose[HEAD + 1] = 0.68f * s - 0.14f * bump(t, 0, 0.1f, 0.22f);
                pose[HEAD + 2] = 0.06f * s;
                pose[BODY + 1] = -0.12f * late;
                pose[SWAY] = 0.45f * late;
                pose[LEAN] = -0.02f * late;
                arm(pose, RIGHT_ARM, 0.08f * late, 0, 0.07f);
                arm(pose, LEFT_ARM, -0.08f * late, 0, -0.07f);
            }
            case "shrug" -> {
                // "dunno": a little dip, then the hands pop out to the sides (palms up) and the shoulders go up onto
                // the toes; the head tilts a moment later; two more little lifts, then the arms drop and swing out
                float dip = bump(t, 0, 0.12f, 0.3f);
                float gone = 1 - ramp(t, 1.5f, 1.95f);
                float pop = snap(t, 0.16f, 0.52f) * gone;
                float lift = bump(t, 0.62f, 0.8f, 1.0f) + 0.7f * bump(t, 1.02f, 1.2f, 1.4f);
                float fall = ring(t, 1.9f, 2.4f, 8);
                arm(pose, RIGHT_ARM, -0.82f * pop + 0.12f * dip + 0.1f * fall, 0.42f * pop, 0.07f + (0.4f + 0.13f * lift) * pop);
                arm(pose, LEFT_ARM, -0.82f * pop + 0.12f * dip + 0.1f * fall, -0.42f * pop, -0.07f - (0.4f + 0.13f * lift) * pop);
                pose[HEAD] = -0.1f * pop + 0.1f * dip;
                pose[HEAD + 1] = 0;
                pose[HEAD + 2] = 0.3f * snap(t, 0.24f, 0.62f) * (1 - ramp(t, 1.42f, 1.88f));
                pose[BEND] = 0.06f * dip - 0.07f * pop;
                pose[LEAN] = -0.05f * pop;
                pose[HOP] = (0.5f + 0.35f * lift) * pop;
                squat = 0.45f * dip;
            }
            case "wave" -> {
                // the hand swings back a little, shoots up over the head and waves from the shoulder; the body leans
                // away from it and rocks with every wave, up on the toes; then the arm drops and swings out
                float gone = 1 - ramp(t, 1.95f, 2.4f);
                float up = snap(t, 0.12f, 0.5f) * gone;
                float back = bump(t, 0, 0.1f, 0.24f);
                float waving = ramp(t, 0.42f, 0.6f) * (1 - ramp(t, 1.85f, 2.1f));
                float w = sin((t - 0.45f) * TAU * 2.3) * waving;
                float late = sin((t - 0.55f) * TAU * 2.3) * waving;
                float drop = ring(t, 2.36f, 2.2f, 8);
                arm(pose, RIGHT_ARM, -0.22f * up + 0.24f * back + 0.14f * drop, 0, 0.07f + 2.36f * up + 0.42f * w);
                arm(pose, LEFT_ARM, 0.08f * up - 0.1f * drop, 0, -0.07f - 0.2f * up - 0.06f * late);
                pose[HEAD] = -0.08f * up;
                pose[HEAD + 2] = 0.1f * up + 0.07f * late;
                pose[LEAN] = 0.09f * up + 0.04f * late;
                pose[SWAY] = -0.7f * up - 0.25f * late;
                pose[HOP] = (0.45f + 0.3f * Math.abs(w)) * up;
                pose[BEND] = 0.04f * back - 0.04f * up;
            }
            case "dance" -> {
                // a disco dance in three bars of four beats: pointing up and across with the hips popping the other
                // way, then both arms pumping in turn with the knees coming up, then a spin with the arms flung out
                // that ends in one last point up; the whole body bounces on every beat and the head follows late
                float e = Math.min(ramp(t, 0, 0.35f), ramp(len - t, 0, 0.45f));
                float b = t * DANCE_BEAT;
                float q = cos(b * PI);
                float side = Math.signum(q) * (float) Math.pow(Math.abs(q), 0.5);
                float late = cos((b - 0.22f) * PI);
                float bounce = Math.abs(sin(b * PI));
                float bar2 = ramp(b, 3.7f, 4.3f) * (1 - ramp(b, 7.7f, 8.3f));
                float bar3 = ramp(b, 7.7f, 8.3f);
                float bar1 = 1 - ramp(b, 3.7f, 4.3f);
                float spin = smooth((b - 8.2f) / 2.4f);
                float last = ramp(b, 10.5f, 10.95f);
                float flung = bar3 * (1 - last);
                float up = 0.5f + 0.5f * side;
                // bar one: the right arm points up to the side, then down across the body; the left hand on the hip
                float rz = bar1 * (-0.5f + 3.0f * up) + bar2 * (0.35f + 2.2f * Math.max(0, side)) + flung * 1.35f + last * 0.3f;
                float rx = bar1 * (-0.75f + 0.5f * up) + bar2 * -0.3f + last * 0.15f;
                float lz = bar1 * -0.5f + bar2 * -(0.35f + 2.2f * Math.max(0, -side)) + flung * -1.35f + last * -2.6f;
                float lx = bar1 * 0.18f + bar2 * -0.3f + last * -0.2f;
                arm(pose, RIGHT_ARM, rx * e, 0, 0.07f + (rz - 0.07f) * e);
                arm(pose, LEFT_ARM, lx * e, 0, -0.07f + (lz + 0.07f) * e);
                float hips = (bar1 + bar2) * side + last * -0.8f;
                pose[SWAY] = 1.7f * hips * e;
                pose[LEAN] = -0.09f * hips * e;
                pose[BODY + 1] = (0.22f * bar1 * side + 0.3f * bar2 * side) * e;
                pose[HOP] = (0.75f * bounce + 1.6f * arc(b, 8.3f, 10.5f)) * e;
                // the leg without the weight comes up a little
                float free = (bar1 * 0.6f + bar2) * e;
                pose[RIGHT_LEG] = -0.42f * Math.max(0, side) * bounce * free;
                pose[LEFT_LEG] = -0.42f * Math.max(0, -side) * bounce * free;
                pose[RIGHT_LEG + 2] = 0.12f * flung * e;
                pose[LEFT_LEG + 2] = -0.12f * flung * e;
                pose[HEAD] = (0.14f * Math.abs(sin((b - 0.15f) * PI)) - 0.05f - 0.22f * last) * e;
                pose[HEAD + 1] = (-0.3f * late * (bar1 + bar2) + 0.4f * last) * e;
                pose[HEAD + 2] = 0.08f * late * (bar1 + bar2) * e;
                pose[TURN] = spin >= 1 ? 0 : TAU * spin;
            }
            case "clap" -> {
                // applause: the hands come up and meet seven times – fast together, a little jolt, then apart; the body
                // leans in, bounces between the claps and turns slowly from side to side, the head nodding along
                float up = out(t, 0.02f, 0.3f) * (1 - ramp(t, 2.2f, 2.52f));
                float c = (t - CLAP_FIRST) * CLAP_RATE;
                boolean clapping = c >= -0.5f && c <= CLAP_COUNT - 0.5f;
                float open = clapping ? (float) Math.pow(Math.abs(sin(c * PI)), 0.7) : 1;
                float jolt = c >= 0 && c <= CLAP_COUNT ? (float) Math.exp(-7 * frac(c)) : 0;
                float turn = sin(t * TAU * 0.55);
                float in = 0.62f - 0.36f * open;
                arm(pose, RIGHT_ARM, (-1.3f - 0.07f * jolt + 0.05f * turn) * up, -in * up, 0.07f * (1 - up));
                arm(pose, LEFT_ARM, (-1.3f - 0.07f * jolt - 0.05f * turn) * up, in * up, -0.07f * (1 - up));
                pose[HEAD] = (0.07f + 0.07f * jolt) * up;
                pose[HEAD + 1] = 0.12f * sin((t - 0.14f) * TAU * 0.55) * up;
                pose[BODY + 1] = 0.16f * turn * up;
                pose[SWAY] = 0.55f * turn * up;
                pose[BEND] = (0.08f + 0.025f * jolt) * up;
                pose[HOP] = 0.4f * (clapping ? open : 0) * up;
            }
            case "cheer" -> {
                // "yeah!": down into the knees with the arms back, then a jump with both arms thrown up in a V; landing
                // into the knees and straight up again, a little lower; then the fists shake overhead before they drop
                float gone = 1 - ramp(t, 2.0f, 2.45f);
                float down = bump(t, 0, 0.14f, 0.28f) + 0.7f * bump(t, 0.8f, 0.9f, 1.02f) + 0.6f * bump(t, 1.5f, 1.6f, 1.8f);
                float j1 = arc(t, 0.24f, 0.84f);
                float j2 = arc(t, 0.98f, 1.52f);
                float up = snap(t, 0.2f, 0.5f) * gone;
                float between = bump(t, 0.8f, 0.92f, 1.1f);
                float shake = sin(t * TAU * 4.2) * ramp(t, 1.5f, 1.7f) * (1 - ramp(t, 1.95f, 2.15f));
                float back = bump(t, 0, 0.13f, 0.26f);
                float v = (2.58f - 0.75f * between + 0.16f * shake) * up;
                arm(pose, RIGHT_ARM, -0.25f * up + 0.6f * back, 0, 0.07f + v);
                arm(pose, LEFT_ARM, -0.25f * up + 0.6f * back, 0, -0.07f - v);
                pose[HEAD] = -0.36f * up + 0.3f * down;
                pose[HEAD + 1] = 0;
                pose[BEND] = 0.24f * down - 0.1f * (j1 + j2);
                pose[HOP] = 4.4f * j1 + 3.0f * j2;
                pose[RIGHT_LEG] = 0.3f * j1 + 0.12f * j2;
                pose[LEFT_LEG] = -0.26f * j1 - 0.2f * j2;
                pose[RIGHT_LEG + 2] = 0.12f * (j1 + j2);
                pose[LEFT_LEG + 2] = -0.12f * (j1 + j2);
                squat = 1.0f * down;
            }
            case "bow" -> {
                // a gallant bow: standing tall first, then the right hand sweeps round to the chest as the body goes
                // down at the hips, the left arm behind the back, the right foot sliding back; the head goes down last
                // and comes up last
                float pre = bump(t, 0, 0.14f, 0.34f);
                float b = ramp(t, 0.22f, 0.86f) - ramp(t, 1.5f, 2.1f);
                float head = ramp(t, 0.32f, 1.0f) - ramp(t, 1.64f, 2.22f);
                float sweep = bump(t, 0.1f, 0.42f, 0.82f);
                pose[BEND] = -0.07f * pre + 0.9f * b + 0.04f * ring(t, 0.86f, 1.5f, 5) - 0.04f * ring(t, 2.1f, 1.8f, 6);
                arm(pose, RIGHT_ARM, -1.05f * b - 0.15f * sweep, -0.62f * b, 0.07f + 0.85f * sweep);
                arm(pose, LEFT_ARM, 0.6f * b, 0.32f * b, -0.07f - 0.1f * sweep);
                pose[HEAD] = 0.3f * head - 0.12f * pre;
                pose[HEAD + 1] = 0;
                pose[HEAD + 2] = 0;
                pose[RIGHT_LEG] = 0.3f * b;
                pose[LEFT_LEG] = -0.08f * b;
                pose[HOP] = -0.35f * b;
            }
            case "facepalm" -> {
                // the head goes back in disbelief, the hand swings up faster and faster and smacks the face – the head
                // is knocked down and rings; a slow shake of the head inside the hand, a sigh, and the hand slides off
                float pre = bump(t, 0, 0.14f, 0.36f);
                float h = in(t, 0.2f, 0.5f) * (1 - ramp(t, 2.25f, 2.65f));
                float jolt = t < 0.5f ? 0 : (float) (Math.exp(-6 * (t - 0.5f)) * Math.cos((t - 0.5f) * TAU * 2.2));
                float shake = sin((t - 0.95f) * TAU * 1.5) * ramp(t, 0.95f, 1.15f) * (1 - ramp(t, 1.9f, 2.15f));
                float sigh = bump(t, 1.55f, 1.9f, 2.3f);
                arm(pose, RIGHT_ARM, -2.2f * h + 0.2f * pre, (-0.5f + 0.13f * shake) * h, 0.07f * (1 - h));
                arm(pose, LEFT_ARM, 0.12f * h, 0, -0.07f - 0.4f * h);
                pose[HEAD] = 0.44f * h - 0.2f * pre + 0.14f * jolt;
                pose[HEAD + 1] = 0.17f * shake;
                pose[HEAD + 2] = 0;
                pose[BEND] = 0.14f * h + 0.06f * jolt + 0.06f * sigh - 0.04f * pre;
                pose[SWAY] = 0.6f * h;
                pose[LEAN] = -0.03f * h;
                pose[HOP] = -0.25f * sigh;
            }
            case "point" -> {
                // "there!": the arm draws back with the shoulder, then shoots out as the body turns in behind it and
                // the right foot steps forward; two more jabs with a nod each; the left hand on the hip
                float wind = bump(t, 0, 0.16f, 0.3f);
                float thrust = snap(t, 0.24f, 0.5f) * (1 - ramp(t, 2.05f, 2.45f));
                float pull = bump(t, 0.98f, 1.06f, 1.2f) + bump(t, 1.44f, 1.52f, 1.66f);
                float jab = bump(t, 1.04f, 1.2f, 1.44f) + bump(t, 1.5f, 1.66f, 1.95f);
                arm(pose, RIGHT_ARM, -1.66f * thrust + 0.55f * wind + 0.2f * pull, 0.05f * thrust, 0.07f * (1 - thrust));
                arm(pose, LEFT_ARM, 0.2f * thrust - 0.3f * wind, 0, -0.07f - 0.45f * thrust);
                pose[BODY + 1] = 0.3f * wind - 0.32f * thrust - 0.06f * jab;
                pose[HEAD] = -0.08f * thrust + 0.1f * jab;
                pose[HEAD + 1] = 0;
                pose[BEND] = 0.1f * thrust + 0.05f * jab - 0.05f * wind;
                pose[RIGHT_LEG] = -0.3f * thrust;
                pose[LEFT_LEG] = 0.26f * thrust;
                pose[HOP] = -0.42f * thrust;
            }
            case "dab" -> {
                // both arms swing down to the other side, then snap up into the dab – the head into the elbow, the
                // body leaning into it with the hips out; the pose rings from the hit, one more little dip, and out
                float wind = bump(t, 0, 0.15f, 0.3f);
                float hit = snap(t, 0.24f, 0.44f) * (1 - ramp(t, 1.4f, 1.8f));
                float jolt = ring(t, 0.44f, 3, 8);
                float dip = bump(t, 0.88f, 0.98f, 1.2f);
                arm(pose, RIGHT_ARM, -0.35f * hit, 0, 0.07f + 2.24f * hit - 0.55f * wind + 0.06f * jolt);
                arm(pose, LEFT_ARM, -0.65f * hit, 0, -0.07f + 2.34f * hit - 0.4f * wind + 0.06f * jolt);
                pose[HEAD] = 0.5f * hit + 0.1f * dip;
                pose[HEAD + 1] = 0.55f * hit - 0.2f * wind;
                pose[HEAD + 2] = -0.16f * hit;
                pose[LEAN] = -0.2f * hit + 0.12f * wind + 0.04f * jolt - 0.05f * dip;
                pose[SWAY] = 1.1f * hit - 0.5f * wind;
                pose[BEND] = 0.1f * hit + 0.07f * dip;
                pose[LEFT_LEG + 2] = -0.2f * hit;
                pose[HOP] = -0.2f * hit;
            }
            case "floss" -> {
                // the floss: straight arms snap from side to side while the hips go the other way – the arm that
                // crosses the body goes behind the back one time and in front the next; a little bounce on each swing
                float e = Math.min(ramp(t, 0, 0.3f), ramp(len - t, 0, 0.4f));
                float turns = t / len * 6;
                float s = swing(turns) * e;
                float front = cos(turns * PI) >= 0 ? 1 : -1;
                arm(pose, RIGHT_ARM, -0.62f * s * front, 0, 0.07f + 0.8f * s);
                arm(pose, LEFT_ARM, 0.62f * s * front, 0, -0.07f + 0.8f * s);
                pose[SWAY] = -2.3f * s;
                pose[LEAN] = -0.06f * s;
                pose[BODY + 1] = 0.14f * s * front;
                pose[HOP] = 0.6f * (1 - Math.abs(swing(turns))) * e;
                pose[HEAD] = 0.05f * e;
                pose[HEAD + 1] = 0;
                pose[HEAD + 2] = 0.07f * swing(turns - 0.04) * e;
            }
            case "robot" -> {
                // the robot: ten stiff poses, each snapped into with a little overshoot and a shudder, then held – the
                // arms in right angles, the head and the body turning in steps, a stiff bow at the end ("power down")
                float f = Math.max(0, Math.min(t * ROBOT_RATE, ROBOT.length - 1.001f));
                int k = (int) f;
                float u = f - k;
                float go = snap(u, 0, 0.3f);
                float shudder = ring(u, 0.3f, 7, 14);
                float[] a = ROBOT[k];
                float[] b = ROBOT[k + 1];
                arm(pose, RIGHT_ARM, a[0] + (b[0] - a[0]) * go, 0, a[1] + (b[1] - a[1]) * go);
                arm(pose, LEFT_ARM, a[2] + (b[2] - a[2]) * go, 0, a[3] + (b[3] - a[3]) * go);
                float body = a[5] + (b[5] - a[5]) * go;
                pose[BODY + 1] = body;
                pose[HEAD] = 0;
                pose[HEAD + 1] = a[4] + (b[4] - a[4]) * go + body;
                pose[HEAD + 2] = 0;
                pose[LEAN] = a[6] + (b[6] - a[6]) * go;
                pose[BEND] = a[7] + (b[7] - a[7]) * go + 0.02f * shudder;
                pose[RIGHT_LEG] = a[8] + (b[8] - a[8]) * go;
                pose[LEFT_LEG] = a[9] + (b[9] - a[9]) * go;
                pose[HOP] = 0.25f * shudder;
            }
            case "guitar" -> {
                // air guitar in a wide stance: the left hand on the neck, the right one strumming down and up, the
                // head banging on the beat; then a windmill – the strumming arm goes right round – and a solo leaning
                // far back with the neck up
                float e = Math.min(ramp(t, 0, 0.3f), ramp(len - t, 0, 0.4f));
                float b = t * GUITAR_BEAT;
                float mill = smooth((t - 1.6f) / 0.62f);
                float milling = bump(t, 1.52f, 1.75f, 2.26f);
                float solo = ramp(t, 2.3f, 2.6f) * (1 - ramp(t, 3.35f, 3.7f));
                float strum = sin(b * TAU * 2) * (1 - milling);
                float bang = (float) Math.pow(Math.abs(sin((b - 0.12f) * PI)), 1.6) * (1 - solo) * (1 - milling);
                arm(pose, LEFT_ARM, (-1.15f - 0.3f * solo) * e, -0.6f * e, -0.07f - 0.05f * e);
                arm(pose, RIGHT_ARM, (-0.72f + (0.26f + 0.1f * solo) * strum) * e - (mill >= 1 ? 0 : TAU * mill), -0.62f * e * (1 - milling), 0.07f + 0.05f * e + 0.25f * milling);
                pose[HEAD] = (0.04f + 0.42f * bang - 0.34f * solo - 0.2f * milling) * e;
                pose[HEAD + 1] = 0.14f * e;
                pose[HEAD + 2] = 0.1f * solo * sin(t * TAU * 1.25);
                pose[BEND] = (-0.1f + 0.16f * bang - 0.24f * solo - 0.08f * milling) * e;
                pose[HOP] = 0.5f * Math.abs(sin(b * PI)) * e * (1 - solo) + 1.2f * arc(t, 2.16f, 2.5f);
                pose[SWAY] = 0.7f * sin(b * PI * 0.5) * e;
                pose[RIGHT_LEG] = (-0.16f - 0.2f * solo) * e;
                pose[LEFT_LEG] = (0.14f + 0.16f * solo) * e;
                pose[RIGHT_LEG + 2] = 0.16f * e;
                pose[LEFT_LEG + 2] = -0.16f * e;
            }
            case "zombie" -> {
                // a zombie: the arms out in front, one lower than the other and bobbing after every lurch, the head
                // lolling on one shoulder; it shuffles on the spot dragging a leg, lurching from side to side – and
                // twitches
                float e = Math.min(ramp(t, 0, 0.4f), ramp(len - t, 0, 0.45f));
                float step = sin(t * TAU * 0.95);
                float lurch = swing(t * 0.95) * e;
                float late = sin((t - 0.15f) * TAU * 0.95);
                float slow = sin(t * TAU * 0.475);
                float twitch = bump(t, 2.02f, 2.08f, 2.3f);
                arm(pose, RIGHT_ARM, (-1.52f + 0.11f * late) * e, 0.1f * e, 0.07f - 0.02f * e);
                arm(pose, LEFT_ARM, (-1.26f - 0.11f * late) * e, -0.14f * e, -0.07f + 0.02f * e);
                pose[HEAD] = (0.2f + 0.06f * late) * e;
                pose[HEAD + 1] = 0.2f * slow * e;
                pose[HEAD + 2] = (0.36f + 0.08f * late - 0.6f * twitch) * e;
                pose[BEND] = (0.15f + 0.05f * Math.abs(late)) * e;
                pose[LEAN] = 0.1f * lurch;
                pose[SWAY] = 1.0f * lurch;
                pose[TURN] = 0.12f * slow * e;
                pose[RIGHT_LEG] = 0.36f * step * e;
                pose[LEFT_LEG] = -0.22f * step * e;
                pose[RIGHT_LEG + 1] = -0.2f * e;
                pose[HOP] = -0.25f * e;
            }
            case "salute" -> {
                // to attention with a click of the heels, the hand snaps up to the brow and quivers to a stop; held
                // straight as a post; then the hand cuts down and slaps the side
                float gone = 1 - ramp(t, 2.0f, 2.35f);
                float att = snap(t, 0, 0.2f) * gone;
                float up = snap(t, 0.22f, 0.44f) * (1 - out(t, 1.72f, 1.9f));
                float quiver = 0.05f * ring(t, 0.44f, 9, 9) + 0.09f * ring(t, 1.9f, 5, 8);
                arm(pose, RIGHT_ARM, -2.74f * up, -0.14f * up, 0.07f * (1 - att) - 0.1f * up + quiver);
                arm(pose, LEFT_ARM, 0, 0, -0.07f * (1 - att) - 0.02f * att);
                pose[HEAD] = -0.1f * att;
                pose[HEAD + 1] = 0;
                pose[HEAD + 2] = 0;
                pose[RIGHT_LEG] = 0;
                pose[LEFT_LEG] = 0;
                pose[BEND] = -0.05f * att;
                pose[HOP] = 0.55f * arc(t, 0.02f, 0.2f) + 0.2f * att;
            }
            case "tpose" -> {
                // the T-pose: the arms spring straight out and wobble to a stop, then the stiff figure lifts off the
                // ground and turns once round, like a model on a stand
                float gone = 1 - ramp(t, 2.5f, 2.9f);
                float in = snap(t, 0.05f, 0.3f) * gone;
                float wobble = 0.12f * ring(t, 0.3f, 5, 6);
                float spin = smooth((t - 0.6f) / 1.85f);
                arm(pose, RIGHT_ARM, 0, 0, 0.07f + (1.5008f + wobble) * in);
                arm(pose, LEFT_ARM, 0, 0, -0.07f - (1.5008f + wobble) * in);
                pose[HEAD] = 0;
                pose[HEAD + 1] = 0;
                pose[HEAD + 2] = 0;
                pose[RIGHT_LEG] = 0;
                pose[LEFT_LEG] = 0;
                pose[TURN] = spin >= 1 ? 0 : TAU * spin;
                pose[HOP] = (1.5f + 0.3f * sin(t * TAU * 0.8)) * ramp(t, 0.3f, 0.75f) * (1 - ramp(t, 2.35f, 2.75f));
            }
            case "laugh" -> {
                // a breath in, then laughing at the sky with the hands on the belly, the shoulders shaking; doubled
                // over slapping the knee, with a stomp; and straightening up to wipe a tear, still chuckling
                float breath = bump(t, 0, 0.12f, 0.26f);
                float back = ramp(t, 0.14f, 0.4f) * (1 - ramp(t, 1.15f, 1.45f));
                float fold = ramp(t, 1.2f, 1.55f) * (1 - ramp(t, 2.42f, 2.78f));
                float wipe = ramp(t, 2.5f, 2.75f) * (1 - ramp(t, 2.92f, 3.12f));
                float loud = (back + fold + 0.4f * wipe) * (0.7f + 0.3f * sin(t * TAU * 1.1));
                float ha = sin(t * TAU * 6.2) * loud;
                float late = sin((t - 0.05f) * TAU * 6.2) * loud;
                float slap = fold * Math.max(0, sin((t - 1.5f) * TAU * 2.6));
                float stomp = bump(t, 1.86f, 1.98f, 2.1f);
                pose[BEND] = -0.26f * back + 0.52f * fold + 0.04f * ha - 0.05f * breath;
                pose[HEAD] = -0.52f * back + 0.16f * fold + 0.08f * late - 0.14f * wipe - 0.1f * breath;
                pose[HEAD + 1] = 0;
                pose[HEAD + 2] = 0.08f * sin(t * TAU * 0.9) * (back + fold);
                pose[HOP] = 0.35f * Math.max(0, ha);
                pose[LEAN] = 0.07f * sin(t * TAU * 0.9) * (back + fold);
                arm(pose, RIGHT_ARM, -0.55f * back + (0.1f - 0.6f * slap) * fold - 2.05f * wipe, -0.65f * back - 0.15f * fold - 0.42f * wipe, 0.07f + 0.03f * (back + fold));
                arm(pose, LEFT_ARM, -0.55f * (back + fold), 0.65f * (back + fold), -0.07f - 0.03f * (back + fold));
                pose[RIGHT_LEG] = -0.4f * stomp;
                pose[LEFT_LEG] = 0;
            }
            case "cry" -> {
                // slumped with both fists rubbing the eyes: three quick sobs that shake the shoulders, then a long
                // shaky breath in that lifts the whole body – over and over; the toes turned in, swaying a little
                float e = Math.min(ramp(t, 0, 0.35f), ramp(len - t, 0, 0.45f));
                float f = t < 0.3f ? 0.99f : frac((t - 0.3f) / 0.85f);
                float sob = f < 0.6f ? sin(f / 0.6f * TAU * 3) * (1 - 0.4f * f / 0.6f) : 0;
                float breath = f >= 0.6f ? sin((f - 0.6f) / 0.4f * PI) : 0;
                float rub = sin(t * TAU * 1.7);
                arm(pose, RIGHT_ARM, (-2.08f + 0.06f * sob + 0.06f * rub) * e, -0.5f * e, 0.07f * (1 - e));
                arm(pose, LEFT_ARM, (-2.08f + 0.06f * sob - 0.06f * rub) * e, 0.5f * e, -0.07f * (1 - e));
                pose[HEAD] = (0.44f + 0.07f * sob - 0.16f * breath) * e;
                pose[HEAD + 1] = 0;
                pose[HEAD + 2] = 0.08f * sin(t * TAU * 0.6) * e;
                pose[BEND] = (0.2f + 0.035f * sob - 0.08f * breath) * e;
                pose[HOP] = (0.4f * breath + 0.2f * Math.max(0, sob) - 0.3f) * e;
                pose[SWAY] = 0.5f * sin(t * TAU * 0.45) * e;
                pose[RIGHT_LEG + 1] = -0.24f * e;
                pose[LEFT_LEG + 1] = 0.24f * e;
            }
            case "kick" -> {
                // karate: into a guard, bouncing on the toes; a front kick – the knee comes up, the foot snaps out and
                // back while the body leans away and the arms swing for balance; then a jump round with a second kick
                // out of the spin, landing in the knees
                float guard = snap(t, 0.02f, 0.28f) * (1 - ramp(t, 2.2f, 2.5f));
                float lift1 = ramp(t, 0.3f, 0.46f) * (1 - ramp(t, 0.86f, 1.02f));
                float k1 = in(t, 0.42f, 0.6f) * (1 - ramp(t, 0.68f, 0.92f));
                float spin = smooth((t - 1.1f) / 0.7f);
                float lift2 = ramp(t, 1.2f, 1.42f) * (1 - ramp(t, 1.9f, 2.06f));
                float k2 = in(t, 1.54f, 1.76f) * (1 - ramp(t, 1.82f, 2.04f));
                float k = Math.max(k1, k2);
                float jump = arc(t, 1.14f, 1.9f);
                float land = bump(t, 1.88f, 1.98f, 2.24f);
                float toes = Math.abs(sin(t * TAU * 1.6)) * guard * (1 - Math.max(lift1, lift2));
                arm(pose, RIGHT_ARM, (-1.25f + 1.6f * k) * guard, (-0.5f + 0.5f * k) * guard, 0.07f + 0.35f * k);
                arm(pose, LEFT_ARM, (-1.35f + 0.25f * k) * guard, (0.45f - 0.2f * k) * guard, -0.07f - 0.3f * k2);
                pose[RIGHT_LEG] = -0.55f * Math.max(lift1, lift2) - 0.95f * k + 0.2f * guard * (1 - Math.max(lift1, lift2));
                pose[RIGHT_LEG + 2] = 0.3f * k1 + 0.6f * k2;
                pose[LEFT_LEG] = -0.18f * guard * (1 - k);
                pose[BODY + 1] = (0.26f - 0.2f * k1) * guard;
                pose[BEND] = -0.3f * k + 0.1f * land + 0.05f * guard;
                pose[LEAN] = 0.1f * k;
                pose[HEAD] = 0.12f * k + 0.1f * land;
                pose[HEAD + 1] = 0;
                pose[HOP] = 0.35f * toes + 2.4f * jump;
                pose[TURN] = spin >= 1 ? 0 : TAU * spin;
                squat = 0.6f * land;
            }
            case "think" -> {
                // "hmm…": the hand comes up to the chin, the other arm across under it, the weight on one leg; the
                // eyes wander up left and right while a finger taps – then "aha!": a hop and the finger shoots up
                float up = ramp(t, 0.05f, 0.5f) * (1 - ramp(t, THINK_IDEA - 0.12f, THINK_IDEA));
                float idea = snap(t, THINK_IDEA - 0.06f, THINK_IDEA + 0.14f) * (1 - ramp(t, 2.95f, 3.3f));
                float tap = Math.max(0, sin((t - 0.7f) * TAU * 2.4)) * ramp(t, 0.7f, 0.9f) * up;
                float look = sin((t - 0.3f) * TAU * 0.45);
                arm(pose, RIGHT_ARM, -1.98f * up - 0.07f * tap - 2.78f * idea, -0.72f * up - 0.08f * idea, 0.07f * (1 - up));
                arm(pose, LEFT_ARM, -0.9f * up, 0.84f * up, -0.07f * (1 - up) - 0.42f * idea);
                pose[HEAD] = -0.16f * up - 0.3f * idea + 0.04f * tap;
                pose[HEAD + 1] = (-0.18f + 0.24f * look) * up;
                pose[HEAD + 2] = 0.22f * up;
                pose[SWAY] = 0.9f * up;
                pose[LEAN] = 0.04f * up;
                pose[BODY + 1] = -0.1f * up;
                pose[BEND] = 0.05f * up - 0.07f * idea;
                pose[RIGHT_LEG + 2] = 0.07f * up;
                pose[HOP] = 1.5f * arc(t, THINK_IDEA - 0.04f, THINK_IDEA + 0.3f) + 0.4f * idea;
            }
            case "boxing" -> {
                // a boxer: the guard up, bouncing on the toes with the left foot ahead; jab, jab, a cross with the
                // whole shoulder behind it, a slip to the side, a left hook swung round and an uppercut off the ground
                float guard = snap(t, 0.02f, 0.3f) * (1 - ramp(t, 2.6f, 2.9f));
                float jab = punch(t, PUNCH_AT[0]) + punch(t, PUNCH_AT[1]);
                float cross = punch(t, PUNCH_AT[2]);
                float hook = punch(t, PUNCH_AT[3]);
                float upper = punch(t, PUNCH_AT[4]);
                float slip = bump(t, 1.26f, 1.4f, 1.6f);
                float load = bump(t, 1.52f, 1.63f, 1.72f);
                float drop = bump(t, 2.02f, 2.14f, 2.24f);
                float toes = Math.abs(sin(t * TAU * 1.7));
                arm(pose, LEFT_ARM, (-1.32f - 0.3f * jab - 0.2f * hook) * guard, (0.5f - 0.48f * jab - 0.85f * load + 0.6f * hook) * guard, -0.07f - (0.02f + 0.55f * load + 0.2f * hook) * guard);
                arm(pose, RIGHT_ARM, (-1.26f - 0.38f * cross + 0.85f * drop - 1.3f * upper) * guard, (-0.5f + 0.46f * cross + 0.2f * upper) * guard, 0.07f + 0.02f * guard);
                pose[BODY + 1] = (0.24f + 0.26f * jab - 0.55f * cross - 0.3f * load + 0.5f * hook - 0.35f * upper) * guard;
                pose[HEAD] = (0.12f + 0.12f * slip - 0.2f * upper) * guard;
                pose[HEAD + 1] = 0;
                pose[HEAD + 2] = -0.12f * slip;
                pose[BEND] = (0.08f + 0.05f * (jab + cross) + 0.2f * slip + 0.14f * drop - 0.12f * upper) * guard;
                pose[LEAN] = (0.24f * slip - 0.06f * cross + 0.06f * hook) * guard;
                pose[SWAY] = (1.3f * slip - 0.5f * cross) * guard;
                pose[RIGHT_LEG] = 0.24f * guard;
                pose[LEFT_LEG] = -0.2f * guard;
                pose[HOP] = (0.5f * toes * (1 - slip) * (1 - drop) + 1.6f * arc(t, 2.2f, 2.52f)) * guard;
                squat = 0.5f * drop;
            }
            case "jacks" -> {
                // four jumping jacks: a dip, then every jack is two hops – landing with the feet apart and the hands
                // overhead, landing with the feet together and the arms down; the head and a little bend keep time
                float j = (t - JACKS_FIRST) / JACKS_EACH;
                boolean on = j >= 0 && j < 4;
                float f = on ? frac(j) : 0;
                float open = on ? 0.5f - 0.5f * cos(f * TAU) : 0;
                float arms = on ? 0.5f - 0.5f * cos(Math.min(1, f * 1.06f) * TAU) : 0;
                float hop = on ? (float) Math.pow(Math.abs(sin(f * TAU)), 0.85) : 0;
                float dip = bump(t, 0.04f, 0.16f, 0.27f) + bump(t, JACKS_FIRST + 4 * JACKS_EACH - 0.02f, JACKS_FIRST + 4 * JACKS_EACH + 0.07f, len - 0.02f);
                arm(pose, RIGHT_ARM, -0.14f * arms + 0.25f * dip, 0, 0.07f + 2.86f * arms);
                arm(pose, LEFT_ARM, -0.14f * arms + 0.25f * dip, 0, -0.07f - 2.86f * arms);
                pose[RIGHT_LEG] = 0;
                pose[LEFT_LEG] = 0;
                pose[RIGHT_LEG + 2] = 0.36f * open;
                pose[LEFT_LEG + 2] = -0.36f * open;
                pose[HEAD] = -0.12f * open + 0.14f * dip;
                pose[HEAD + 1] = 0;
                pose[BEND] = 0.1f * dip + 0.03f * (1 - hop) * (on ? 1 : 0);
                // feet apart on the ground stand a little lower: the hop starts and ends there
                pose[HOP] = 2.3f * hop - (12 - 12 * cos(0.36f * open)) * (1 - hop);
                squat = 0.7f * dip;
            }
            case "chicken" -> {
                // the chicken: strutting with the elbows flapping, the head pecking forward and the knees coming up
                // high; then bent over shaking the tail, sinking and rising; and one big flap with a hop – "ko-ko!"
                float e = Math.min(ramp(t, 0, 0.3f), ramp(len - t, 0, 0.35f));
                float strut = 1 - ramp(t, CHICKEN_SHAKE - 0.1f, CHICKEN_SHAKE + 0.12f);
                float shake = ramp(t, CHICKEN_SHAKE - 0.05f, CHICKEN_SHAKE + 0.2f) * (1 - ramp(t, 2.95f, 3.12f));
                float crow = ramp(t, 3.02f, 3.2f) * (1 - ramp(t, 3.46f, 3.66f));
                float flap = Math.max(0, sin(t * TAU * CHICKEN_FLAP)) * strut + 0.5f * Math.abs(sin(t * TAU * 4.5)) * shake;
                float peck = (float) Math.pow(Math.max(0, sin(t * TAU * 1.5)), 2) * strut;
                float late = (float) Math.pow(Math.max(0, sin((t - 0.08f) * TAU * 1.5)), 2) * strut;
                float step = sin(t * TAU * 1.5) * strut;
                float wag = sin(t * TAU * 4.5) * shake;
                float low = sin(clamp((t - CHICKEN_SHAKE) / 0.9f) * PI) * shake;
                float big = sin(clamp((t - 3.05f) / 0.5f) * PI);
                arm(pose, RIGHT_ARM, -0.3f * e, 0.28f * e, 0.07f + (0.26f + 0.78f * flap + 1.5f * big * crow) * e);
                arm(pose, LEFT_ARM, -0.3f * e, -0.28f * e, -0.07f - (0.26f + 0.78f * flap + 1.5f * big * crow) * e);
                pose[HEAD] = (-0.2f * strut + 0.6f * peck + 0.1f * shake - 0.42f * crow) * e;
                pose[HEAD + 1] = 0.12f * wag;
                pose[HEAD + 2] = 0;
                pose[BEND] = (0.2f * strut + 0.08f * late + 0.34f * shake - 0.04f * crow) * e;
                pose[RIGHT_LEG] = -0.55f * Math.max(0, step) * e;
                pose[LEFT_LEG] = -0.55f * Math.max(0, -step) * e;
                pose[SWAY] = (0.5f * step + 1.7f * wag) * e;
                pose[BODY + 1] = 0.12f * wag * e;
                pose[HOP] = (0.45f * Math.abs(step) + 2.6f * arc(t, CHICKEN_CROW - 0.18f, CHICKEN_CROW + 0.26f)) * e;
                squat = 1.3f * low * e;
            }
            case "s1forging" -> {
                // at the anvil: the left hand holds the blade, the right one swings the hammer – up over the shoulder, a
                // moment's rest at the top, down with the whole body behind it, and it bounces off the steel; the fourth
                // blow winds up from the toes. Then the smith straightens up and looks at the work
                float e = Math.min(ramp(t, 0.02f, 0.4f), ramp(len - t, 0.05f, 0.5f));
                float up = 0, hit = 0, big = 0, jolt = 0;
                for (int i = 0; i < FORGE_HITS.length; i++) {
                    float at = FORGE_HITS[i], raise = i == 0 ? 0.12f : i == 3 ? 2.42f : at - 0.52f;
                    float u = ramp(t, raise, at - (i == 3 ? 0.34f : 0.16f)) * (1 - in(t, at - 0.17f, at));
                    up = Math.max(up, u);
                    if (i == 3) big = u;
                    // down on the steel: a short bounce, then the hammer rests until the next swing
                    float rest = i == 3 ? 3.72f : FORGE_HITS[i + 1] - 0.5f;
                    if (t >= at - 0.17f) hit = Math.max(hit, in(t, at - 0.17f, at) * (1 - ramp(t, rest, rest + 0.3f)));
                    jolt += ring(t, at, 5.5f, 11) * (i == 3 ? 1.5f : 1);
                }
                float look = bump(t, 3.7f, 3.98f, 4.36f);
                float bounce = Math.max(0, jolt);
                arm(pose, RIGHT_ARM, (-0.62f - 2.0f * up - 0.35f * big + 0.36f * hit - 0.5f * bounce) * e, (-0.12f * hit) * e, 0.07f + (0.16f * up - 0.42f * hit - 0.08f) * e);
                arm(pose, LEFT_ARM, (-0.86f + 0.1f * jolt - 0.35f * look) * e, 0.1f * e, -0.07f + 0.02f * e);
                pose[HEAD] = (0.34f + 0.1f * hit - 0.42f * up * 0.5f - 0.16f * look) * e;
                pose[HEAD + 1] = (-0.1f - 0.12f * up) * e;
                pose[HEAD + 2] = 0.16f * look * e;
                pose[BODY + 1] = (0.34f * up + 0.12f * big - 0.24f * hit) * e;
                pose[BEND] = (0.2f - 0.26f * up - 0.12f * big + 0.12f * hit + 0.05f * jolt - 0.12f * look) * e;
                pose[LEAN] = -0.05f * up * e;
                pose[RIGHT_LEG] = 0.26f * e;
                pose[LEFT_LEG] = -0.24f * e;
                pose[RIGHT_LEG + 2] = 0.1f * e;
                pose[LEFT_LEG + 2] = -0.08f * e;
                pose[HOP] = 0.9f * big * e;
                squat = (0.35f + 0.45f * hit + 0.25f * jolt) * e * (1 - big);
            }
            case "s2skate" -> {
                // on the ice: a push off, a round in long strokes – leaning into the bend, the free leg far out behind,
                // the arms swinging across –, then down into the knees and up: two turns in the air with the arms and
                // legs crossed; the landing on one foot, the other leg high behind, arms wide; and up straight
                float e = Math.min(ramp(t, 0, 0.3f), ramp(len - t, 0, 0.4f));
                float round = skateRound(t);
                float glide = ramp(t, SKATE_FROM - 0.1f, SKATE_FROM + 0.35f) * (1 - ramp(t, SKATE_TO - 0.3f, SKATE_TO + 0.08f));
                float stroke = swing((t - SKATE_FROM) / 1.35);
                float late = swing((t - SKATE_FROM - 0.12) / 1.35);
                float push = Math.abs(sin((t - SKATE_FROM) / 1.35 * TAU));
                float ready = bump(t, SKATE_TO - 0.16f, SKATE_JUMP - 0.12f, SKATE_JUMP + 0.08f);
                float air = arc(t, SKATE_JUMP, SKATE_LAND);
                float tight = ramp(t, SKATE_JUMP + 0.02f, SKATE_JUMP + 0.2f) * (1 - ramp(t, SKATE_LAND - 0.2f, SKATE_LAND + 0.02f));
                float spin = smooth((t - SKATE_JUMP - 0.02f) / (SKATE_LAND - SKATE_JUMP));
                float held = snap(t, SKATE_LAND - 0.08f, SKATE_LAND + 0.26f) * (1 - ramp(t, 4.66f, 5.0f));
                float land = bump(t, SKATE_LAND - 0.05f, SKATE_LAND + 0.08f, SKATE_LAND + 0.4f);
                float r = Math.max(0, stroke), l = Math.max(0, -stroke);
                // where on the ice: once round, to the left
                float a = TAU * round;
                pose[GLIDE_X] = skateX(round);
                pose[GLIDE_Z] = skateZ(round);
                pose[TURN] = (round >= 1 ? 0 : -a) - (spin >= 1 ? 0 : 2 * TAU * spin);
                arm(pose, RIGHT_ARM, (-0.75f * late * glide + 0.9f * ready - 1.15f * tight + 0.12f * held) * e, (-0.95f * tight) * e, 0.07f + (0.55f * glide + 0.45f * ready + 1.45f * held - 0.05f * tight) * e);
                arm(pose, LEFT_ARM, (0.75f * late * glide + 0.9f * ready - 1.15f * tight + 0.12f * held) * e, (0.95f * tight) * e, -0.07f - (0.55f * glide + 0.45f * ready + 1.45f * held - 0.05f * tight) * e);
                // the leg that pushes goes out behind and to its side; the other one carries, a little bent
                pose[RIGHT_LEG] = (0.72f * r * push * glide - 0.2f * l * glide - 0.1f * tight + 0.06f * held) * e;
                pose[LEFT_LEG] = (0.72f * l * push * glide - 0.2f * r * glide + 0.1f * tight + 1.25f * held) * e;
                pose[RIGHT_LEG + 2] = (0.42f * r * push * glide - 0.16f * tight) * e;
                pose[LEFT_LEG + 2] = (-0.42f * l * push * glide + 0.16f * tight - 0.1f * held) * e;
                pose[BEND] = (0.34f * glide + 0.42f * ready - 0.04f * tight + 0.62f * held) * e;
                pose[LEAN] = (0.2f * glide - 0.1f * stroke * glide) * e;
                pose[SWAY] = -0.9f * stroke * glide * e;
                pose[BODY + 1] = 0.22f * late * glide * e;
                pose[HEAD] = (-0.2f * glide - 0.2f * ready - 0.7f * held + 0.06f * tight) * e;
                pose[HEAD + 1] = (0.3f * glide - 0.2f * late * glide) * e;
                pose[HEAD + 2] = -0.1f * glide * e;
                pose[HOP] = 8.5f * air + 0.3f * push * glide * e;
                squat = 0.95f * ready + 0.7f * land + 0.18f * glide * (1 - push);
            }
            case "s3swim" -> {
                // a dive into water that is not there: down into the knees, a leap that ends lying on it; the crawl –
                // an arm over, an arm under, the body rolling with them, the feet fluttering, the head turned for air
                // every other stroke; then under and up again, the arms pressed down, and out of it with a leap
                float e = Math.min(ramp(t, 0, 0.2f), ramp(len - t, 0, 0.4f));
                float dip = bump(t, 0, 0.18f, 0.42f);
                float lie = ramp(t, 0.28f, SWIM_FROM) * (1 - ramp(t, SWIM_LEAP - 0.12f, SWIM_LEAP + 0.24f));
                float crawl = ramp(t, SWIM_FROM - 0.05f, SWIM_FROM + 0.2f) * (1 - ramp(t, SWIM_TO - 0.12f, SWIM_TO + 0.05f));
                float under = bump(t, SWIM_TO - 0.05f, SWIM_LEAP - 0.12f, SWIM_LEAP + 0.16f);
                float leap = arc(t, SWIM_LEAP - 0.02f, 4.46f);
                float out = snap(t, SWIM_LEAP + 0.02f, SWIM_LEAP + 0.3f) * (1 - ramp(t, 4.4f, 4.8f));
                float turns = (t - SWIM_FROM) * SWIM_RATE;
                float roll = sin(turns * TAU + 0.5);
                // the arms go right round, half a turn apart: over the back forwards (−π), down under the belly to the hip
                float first = stroke(turns + 0.42f), second = stroke(turns + 0.92f);
                float still = -3.0f * lie * (1 - crawl) * (1 - under) - 0.35f * under - 0.3f * out + 0.5f * dip;
                arm(pose, RIGHT_ARM, first * crawl + still, 0, 0.07f + (0.1f * crawl + 0.5f * under + 2.2f * out) * e);
                arm(pose, LEFT_ARM, second * crawl + still, 0, -0.07f - (0.1f * crawl + 0.5f * under + 2.2f * out) * e);
                float breath = (float) Math.pow(Math.max(0, sin(turns * TAU * 0.5 + 0.4)), 3) * crawl;
                pose[HEAD] = (-0.95f * lie + 0.35f * breath + 0.5f * under - 0.3f * out + 0.2f * dip) * e;
                pose[HEAD + 1] = 1.0f * breath * e;
                pose[HEAD + 2] = 0;
                pose[BEND] = (1.42f * lie + 0.34f * dip + 0.18f * under - 0.12f * out) * e;
                pose[LEAN] = 0.3f * roll * crawl * e;
                float kick = sin(t * TAU * 3.1) * lie;
                pose[RIGHT_LEG] = (1.42f * lie + 0.26f * kick * (1 - under) + 0.25f * sin((t - SWIM_TO) * TAU * 1.5) * under) * e + 0.2f * leap;
                pose[LEFT_LEG] = (1.42f * lie - 0.26f * kick * (1 - under) + 0.25f * sin((t - SWIM_TO) * TAU * 1.5) * under) * e - 0.24f * leap;
                pose[RIGHT_LEG + 2] = 0.05f * lie;
                pose[LEFT_LEG + 2] = -0.05f * lie;
                pose[HOP] = (3.2f * lie + 0.7f * sin(t * TAU * 0.75) * crawl - 3.4f * under + 3.2f * arc(t, 0.26f, 0.8f)) * e + 6.5f * leap;
                pose[GLIDE_Z] = (3.5f * lie - 5.5f * crawl * clamp((t - SWIM_FROM) / (SWIM_TO - SWIM_FROM))) * (1 - out) * e;
                squat = 0.95f * dip + 0.5f * bump(t, 4.4f, 4.5f, 4.75f);
            }
            case "highfive" -> {
                // the high five: a little dip with the hand drawn back low, two quick steps in while it swings up high;
                // the slap – the body leans into it, the shoulder comes round, a hop; the hand bounces off and is shaken
                // out, a laugh in the shoulders; then the arm drops and two steps back
                float hit = HIGHFIVE_HIT;
                float dip = bump(t, 0, 0.14f, 0.32f);
                float back = bump(t, 0.02f, 0.2f, 0.42f);
                float up = snap(t, 0.3f, hit - 0.14f) * (1 - ramp(t, 1.8f, 2.35f));
                float push = bump(t, hit - 0.14f, hit, hit + 0.18f);
                float rebound = ring(t, hit, 3.2f, 7);
                float shake = sin((t - 1.3f) * TAU * 3.6) * bump(t, 1.22f, 1.42f, 1.78f);
                float laugh = Math.abs(sin((t - 1.1f) * TAU * 3)) * bump(t, 1.1f, 1.35f, 1.95f);
                float drop = ring(t, 2.3f, 2.2f, 8);
                float walk = stride(t, 0.16f, 0.78f) - stride(t, 2.2f, 2.92f);
                pose[STEP] = ramp(t, 0.16f, 0.82f) - ramp(t, 2.2f, 2.95f);
                arm(pose, RIGHT_ARM, 0.42f * back - 2.42f * up - 0.24f * push + 0.2f * rebound + 0.12f * drop, -0.2f * up, 0.07f + 0.3f * up + 0.1f * shake);
                arm(pose, LEFT_ARM, 0.18f * up + 0.22f * push - 0.3f * walk * (1 - up), 0, -0.07f - 0.1f * up);
                pose[HEAD] = -0.3f * up + 0.1f * dip + 0.12f * laugh;
                pose[HEAD + 1] = 0.05f * shake;
                pose[HEAD + 2] = -0.08f * up;
                pose[BODY + 1] = 0.2f * back - 0.26f * push + 0.05f * shake;
                pose[BEND] = 0.08f * dip + 0.12f * push - 0.05f * up + 0.07f * laugh;
                pose[LEAN] = 0.07f * up;
                pose[RIGHT_LEG] = -0.42f * walk;
                pose[LEFT_LEG] = 0.42f * walk;
                pose[HOP] = 1.7f * arc(t, hit - 0.12f, hit + 0.3f) + 0.35f * Math.abs(walk) + 0.25f * laugh;
                squat = 0.6f * dip;
            }
            case "hug" -> {
                // the hug: arms thrown open and up on the toes, steps in; the arms wrap round – the right one over the
                // partner's shoulder, the left under the arm – the head rests to one side; the two rock from side to
                // side and squeeze three times, a few pats on the back; then the arms open, drop and two steps back
                float open = snap(t, 0.04f, 0.42f) * (1 - ramp(t, 0.95f, 1.3f)) + bump(t, 3.0f, 3.2f, 3.5f) * 0.6f;
                float wrap = snap(t, 0.95f, 1.35f) * (1 - ramp(t, 3.0f, 3.4f));
                float hold = ramp(t, 1.2f, 1.6f) * (1 - ramp(t, 2.9f, 3.2f));
                float rock = sin((t - 1.35f) * TAU * 0.62) * hold;
                float squeeze = 0;
                for (float at : HUG_SQUEEZE) squeeze += bump(t, at - 0.16f, at, at + 0.3f);
                float pat = Math.abs(sin((t - 2.4f) * TAU * 2.2)) * bump(t, 2.35f, 2.5f, 2.95f);
                float walk = stride(t, 0.3f, 1.02f) - stride(t, 3.25f, 3.95f);
                pose[STEP] = ramp(t, 0.3f, 1.08f) - ramp(t, 3.25f, 3.98f);
                float rest = 1 - open - wrap;
                arm(pose, RIGHT_ARM, -0.5f * open - (1.95f + 0.08f * squeeze) * wrap + 0.3f * pat - 0.2f * walk * rest,
                        -(0.95f + 0.15f * squeeze) * wrap, 0.07f + 1.15f * open + 0.25f * wrap);
                arm(pose, LEFT_ARM, -0.5f * open - (1.2f + 0.06f * squeeze) * wrap + 0.2f * walk * rest,
                        (0.95f + 0.15f * squeeze) * wrap, -0.07f - 1.15f * open - 0.18f * wrap);
                pose[HEAD] = -0.14f * open + 0.14f * wrap;
                pose[HEAD + 1] = 0.38f * wrap;
                pose[HEAD + 2] = 0.16f * wrap + 0.04f * rock;
                pose[BODY + 1] = 0.1f * rock;
                pose[BEND] = -0.06f * open + (0.1f + 0.04f * squeeze) * wrap;
                pose[LEAN] = 0.05f * rock;
                pose[SWAY] = 0.7f * rock;
                pose[RIGHT_LEG] = -0.4f * walk;
                pose[LEFT_LEG] = 0.4f * walk;
                pose[HOP] = 0.45f * open + 0.3f * Math.abs(walk) - 0.35f * squeeze;
            }
            case "duodance" -> {
                // the dance for two, in three bars of four beats, each the partner's mirror image: a groove stepping in,
                // fists pumping and the hips going side to side; the outer arm waving over the head, then both hands up
                // into a double high five; a spin with the arms flung out, pointing at each other, two steps back
                float e = Math.min(ramp(t, 0, 0.3f), ramp(len - t, 0, 0.4f));
                float b = t * DUO_BEAT;
                float q = cos(b * PI);
                float side = Math.signum(q) * (float) Math.pow(Math.abs(q), 0.5);
                float late = cos((b - 0.25f) * PI);
                float bounce = Math.abs(sin(b * PI));
                float bar1 = 1 - ramp(b, 3.7f, 4.3f);
                float bar2 = ramp(b, 3.7f, 4.3f) * (1 - ramp(b, 7.7f, 8.3f));
                float bar3 = ramp(b, 7.7f, 8.3f);
                float five = DUO_FIVE * DUO_BEAT;
                float reach = ramp(b, 5.9f, 6.6f) * (1 - ramp(b, 7.8f, 8.4f));
                float clap = bump(b, five - 0.35f, five, five + 0.45f);
                float wave = (1 - reach) * bar2;
                float spin = smooth((b - 8.2f) / 1.8f);
                float flung = bar3 * bump(b, 8.0f, 8.6f, 10.1f);
                float point = bump(b, 10.0f, 10.4f, 11.5f);
                float walk = stride(t, 0.1f, 0.85f) - stride(t, 5.05f, 5.75f);
                pose[STEP] = (0.7f * ramp(t, 0.1f, 0.9f) + 0.3f * reach) * (1 - ramp(t, 5.05f, 5.8f));
                // the right arm: pumping in front, then waving over the head and up into the double five, flung out, pointing
                float pump = sin(b * PI);
                float rx = bar1 * (-0.95f - 0.35f * pump) + wave * -0.25f + reach * (-2.55f - 0.12f * clap) + flung * -0.2f + point * -1.55f;
                float rz = bar1 * 0.15f + wave * (2.3f + 0.35f * sin(b * PI * 2)) + reach * 0.3f + flung * 1.4f + point * 0.05f;
                float ry = reach * -0.3f;
                float lx = bar1 * (-0.95f + 0.35f * pump) + wave * 0.2f + reach * (-2.55f - 0.12f * clap) + flung * -0.2f;
                float lz = bar1 * -0.15f + wave * -0.45f + reach * -0.3f + flung * -1.4f + point * -0.2f;
                float ly = wave * 0.5f + reach * 0.3f;
                arm(pose, RIGHT_ARM, rx * e, ry * e, 0.07f + (rz - 0.07f) * e);
                arm(pose, LEFT_ARM, lx * e, ly * e, -0.07f + (lz + 0.07f) * e);
                float hips = (bar1 + bar2 * (1 - reach)) * side;
                pose[SWAY] = 1.5f * hips * e;
                pose[LEAN] = (-0.08f * hips + 0.06f * wave) * e;
                pose[BODY + 1] = (0.2f * bar1 * side - 0.12f * point) * e;
                pose[HEAD] = (0.12f * bounce - 0.05f - 0.25f * reach) * e;
                pose[HEAD + 1] = -0.25f * late * (bar1 + bar2) * (1 - reach) * e;
                pose[HEAD + 2] = 0.08f * late * (bar1 + bar2) * e;
                pose[BEND] = (0.05f * bounce * bar1 + 0.08f * clap) * e;
                float free = (bar1 * 0.6f + bar2 * (1 - reach)) * e;
                pose[RIGHT_LEG] = -0.4f * Math.max(0, side) * bounce * free - 0.4f * walk;
                pose[LEFT_LEG] = -0.4f * Math.max(0, -side) * bounce * free + 0.4f * walk;
                pose[HOP] = (0.6f * bounce * (1 - reach) + 1.5f * arc(b, five - 0.6f, five + 0.5f) + 1.2f * arc(b, 8.3f, 9.9f)) * e;
                pose[TURN] = spin >= 1 ? 0 : TAU * spin;
            }
            default -> pose[WEIGHT] = 0;
        }
        if (squat > 0) {
            float a = (float) Math.acos(1 - Math.min(squat, 6) / 12);
            pose[HOP] -= squat;
            pose[RIGHT_LEG + 2] = (Float.isNaN(pose[RIGHT_LEG + 2]) ? 0 : pose[RIGHT_LEG + 2]) + a;
            pose[LEFT_LEG + 2] = (Float.isNaN(pose[LEFT_LEG + 2]) ? 0 : pose[LEFT_LEG + 2]) - a;
        }
    }

    /**
     * Legs walking two steps between `from` and `to` (seconds): -1 … 1, the right leg forward first, then the left;
     * 0 outside.
     */
    private static float stride(float t, float from, float to) {
        if (t <= from || t >= to) return 0;
        return sin((t - from) / (to - from) * TAU) * (float) Math.pow(sin((t - from) / (to - from) * PI), 0.4);
    }

    private static void arm(float[] pose, int at, float x, float y, float z) {
        pose[at] = x;
        pose[at + 1] = y;
        pose[at + 2] = z;
    }
}
