package pl.hammershop.client.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonNull;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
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
 * (radians, the game's model axes; NaN = as the game has it), a bend at the hips and how much of it is shown (eased in
 * and out). The game version only lays that over the model.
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
    /** Emotes on one page of the wheel (its eight slices). */
    public static final int PAGE = 8;
    private static final Map<String, Integer> LENGTH_MS = Map.ofEntries(
            Map.entry("nod", 1800), Map.entry("headshake", 1800), Map.entry("shrug", 2200),
            Map.entry("wave", 2600), Map.entry("dance", 5600), Map.entry("clap", 2600), Map.entry("cheer", 2600), Map.entry("bow", 2400),
            Map.entry("facepalm", 2800), Map.entry("point", 2600), Map.entry("dab", 1900),
            Map.entry("floss", 4200), Map.entry("robot", 4800), Map.entry("guitar", 4000), Map.entry("zombie", 4000), Map.entry("salute", 2400),
            Map.entry("tpose", 3000), Map.entry("laugh", 3200), Map.entry("cry", 3400), Map.entry("kick", 2600), Map.entry("think", 3400),
            Map.entry("boxing", 3000), Map.entry("jacks", 3200), Map.entry("chicken", 3800));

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
    public static final int SIZE = 20;

    private static final long POLL_MS = 1000L;
    private static final long KEEP_MS = 10_000L;

    /** An emote that plays: which one and when it started (System.currentTimeMillis()). */
    public record Playing(String id, long startedAt) {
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
    private static HttpClient http;

    private Emotes() {
    }

    public static boolean known(String id) {
        return id != null && LENGTH_MS.containsKey(id);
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

    /** The player may play this emote now: a free one always, the others with Hammer+ running or owned through a code. */
    public static boolean unlocked(String id) {
        return available() && allowed(id, Hammer.plus(), Hammer.config());
    }

    /** An emote this player may play: a free one, any with Hammer+, or one the launcher says they own through a code. */
    public static boolean allowed(String id, boolean plus, Config c) {
        return known(id) && (free(id) || plus || (c != null && c.owns(Config.UNLOCKED_EMOTES, id)));
    }

    /** How many pages of {@link #PAGE} the wheel has. */
    public static int pages() {
        return (IDS.size() + PAGE - 1) / PAGE;
    }

    /** The emote in slot `slot` (0 … PAGE - 1, clockwise from the top) of page `page`, or null for an empty slot. */
    public static String at(int page, int slot) {
        int i = page * PAGE + slot;
        return page < 0 || slot < 0 || slot >= PAGE || i >= IDS.size() ? null : IDS.get(i);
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
        if (!unlocked(id)) return;
        own = new Playing(id, System.currentTimeMillis());
        wasMoving = true; // keys still held from before do not stop it – only a new move does
        Platform p = Hammer.platform();
        if (cameraBefore < 0 && (Modules.emotes == null || Modules.emotes.camera()) && p.cameraMode() == 0) {
            cameraBefore = 0;
            p.setCameraMode(2);
        }
        send(id);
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
        pose(p.id, p.seconds(now), pose);
        return pose[WEIGHT] > 0;
    }

    // ───────────── 20 times per second ─────────────

    public static void tick() {
        Platform p = Hammer.platform();
        if (p == null) return;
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
        poll(g, now);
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

    /** Once a second while a player with Hammer Client is near: what are they playing? */
    private static void poll(Game g, long now) {
        if (busyPoll || now < nextPoll) return;
        Config c = Hammer.config();
        if (c == null || c.api.isEmpty() || !g.inWorld() || g.alone() || !showOthers()) {
            OTHERS.clear();
            return;
        }
        nextPoll = now + POLL_MS;
        String me = g.playerUuid();
        List<String> ask = new ArrayList<>();
        for (String id : g.nearbyPlayers(48)) {
            if (ask.size() >= 40) break;
            // the free emotes are played without Hammer+ too: everyone with Hammer Client is worth asking about
            if (!id.equals(me) && Presence.hammer(id)) ask.add(id);
        }
        if (ask.isEmpty()) {
            OTHERS.clear();
            return;
        }
        busyPoll = true;
        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create(c.api + "/emotes?uuids=" + String.join(",", ask))).timeout(Duration.ofSeconds(6))
                    .header("Accept", "application/json").header("User-Agent", "HammerClient/" + Hammer.version()).GET().build();
            client().sendAsync(req, HttpResponse.BodyHandlers.ofString()).orTimeout(8, TimeUnit.SECONDS).whenComplete((res, err) -> {
                try {
                    if (err != null || res.statusCode() != 200) throw new IllegalStateException(err != null ? String.valueOf(err.getMessage()) : "HTTP " + res.statusCode());
                    accept(ask, res.body(), System.currentTimeMillis());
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

    /**
     * Stores an answer {"emotes": {"&lt;uuid&gt;": {"emote": "wave", "ago": 1200}}}: everyone asked about and not in it
     * plays nothing. An emote that is already playing keeps its start (so it does not jump back a little each second).
     */
    public static void accept(List<String> asked, String body, long now) {
        JsonElement root = JsonParser.parseString(body);
        if (!root.isJsonObject() || !(root.getAsJsonObject().get("emotes") instanceof JsonObject emotes)) throw new IllegalStateException("bad answer");
        for (String uuid : asked) {
            JsonElement e = emotes.get(uuid);
            String id = null;
            long ago = 0;
            if (e != null && e.isJsonObject()) {
                JsonObject o = e.getAsJsonObject();
                if (o.get("emote") instanceof JsonElement v && v.isJsonPrimitive()) id = v.getAsString();
                if (o.get("ago") instanceof JsonElement v && v.isJsonPrimitive()) ago = Math.max(0, Math.min(KEEP_MS, v.getAsLong()));
            }
            if (!known(id)) {
                OTHERS.remove(uuid);
                continue;
            }
            Playing before = OTHERS.get(uuid);
            long start = now - ago;
            if (before != null && before.id.equals(id) && Math.abs(before.startedAt - start) < 1500) continue;
            Playing p = new Playing(id, start);
            if (p.over(now)) OTHERS.remove(uuid);
            else OTHERS.put(uuid, p);
        }
    }

    private static HttpClient client() {
        if (http == null) http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build();
        return http;
    }

    /** Forgets everything (the tests start clean). */
    public static void clear() {
        own = null;
        OTHERS.clear();
        cameraBefore = -1;
        pending = null;
        nextPoll = 0;
        quietUntil = 0;
    }

    // ───────────── poses ─────────────

    private static final float PI = (float) Math.PI;

    /** The robot's poses, one after another: right arm x, z, left arm x, z, head turn, body turn. */
    private static final float[][] ROBOT = {
        {-1.57f, 0, 0, -0.04f, 0, 0},
        {-1.57f, 0, -1.57f, 0, 0.55f, 0},
        {-1.57f, 0, -1.57f, 0, 0.2f, 0.35f},
        {0, 1.57f, -1.57f, 0, 0.3f, 0.35f},
        {0, 1.57f, 0, -1.57f, 0, 0},
        {-1.57f, 0, 0, -1.57f, -0.3f, -0.35f},
        {-2.9f, 0, 0, -0.04f, -0.55f, 0}};

    private static float sin(double v) {
        return (float) Math.sin(v);
    }

    private static float cos(double v) {
        return (float) Math.cos(v);
    }

    private static float smooth(float t) {
        t = Math.max(0, Math.min(1, t));
        return t * t * (3 - 2 * t);
    }

    /**
     * How the body moves `t` seconds into emote `id`: pose[HEAD … LEFT_LEG + 2] = x, y, z rotations of the head, body,
     * right arm, left arm, right leg and left leg (NaN = leave the game's), pose[BEND] and pose[WEIGHT].
     */
    public static void pose(String id, float t, float[] pose) {
        Arrays.fill(pose, Float.NaN);
        pose[BEND] = 0;
        float len = length(id) / 1000f;
        pose[WEIGHT] = t < 0 || t > len ? 0 : Math.min(smooth(t / 0.22f), smooth((len - t) / 0.3f));
        switch (id) {
            case "wave" -> {
                // the right hand up and waving
                arm(pose, RIGHT_ARM, -0.25f, 0, 2.45f + 0.4f * sin(t * 2 * PI * 2.0));
                pose[HEAD + 2] = 0.06f * sin(t * 2 * PI * 2.0);
            }
            case "dance" -> {
                // a disco dance: the arms point up in turn, the hips sway, the legs step to the beat
                float beat = t * 2.2f;
                float s = sin(beat * PI);
                float up = Math.max(0, s);
                float down = Math.max(0, -s);
                pose[BODY + 1] = 0.32f * s;
                arm(pose, RIGHT_ARM, -0.25f, 0, 0.45f + 2.05f * up);
                arm(pose, LEFT_ARM, -0.25f, 0, -(0.45f + 2.05f * down));
                pose[RIGHT_LEG] = 0.3f * sin(beat * 2 * PI);
                pose[LEFT_LEG] = -0.3f * sin(beat * 2 * PI);
                pose[HEAD + 1] = -0.28f * s;
                pose[HEAD] = 0.12f * Math.abs(sin(beat * 2 * PI)) - 0.05f;
            }
            case "clap" -> {
                // both hands in front, meeting about two and a half times a second
                float open = Math.abs(sin(t * PI * 2.6));
                float in = 0.56f - 0.3f * open;
                arm(pose, RIGHT_ARM, -1.3f, -in, 0);
                arm(pose, LEFT_ARM, -1.3f, in, 0);
                pose[HEAD] = 0.08f;
            }
            case "cheer" -> {
                // both arms up in a V, shaking with joy, the head up
                float shake = 0.18f * sin(t * 2 * PI * 2.4);
                arm(pose, RIGHT_ARM, -0.2f, 0, 2.55f + shake);
                arm(pose, LEFT_ARM, -0.2f, 0, -(2.55f + shake));
                pose[HEAD] = -0.32f;
            }
            case "bow" -> {
                // a bow at the hips: one hand on the belly, the other behind the back
                float b = Math.min(smooth(t / 0.55f), smooth((len - t) / 0.55f));
                pose[BEND] = 0.82f * b;
                arm(pose, RIGHT_ARM, -1.0f * b, -0.55f * b, 0.05f);
                arm(pose, LEFT_ARM, 0.5f * b, 0.25f * b, -0.05f);
                pose[HEAD] = 0.25f * b;
                pose[HEAD + 1] = 0;
            }
            case "facepalm" -> {
                // the right hand on the face, the head down – and shaking a little
                arm(pose, RIGHT_ARM, -2.15f, -0.5f, 0);
                pose[HEAD] = 0.42f;
                pose[HEAD + 1] = t > 0.6f ? 0.15f * sin((t - 0.6f) * 2 * PI * 1.6) : 0;
                pose[BEND] = 0.12f;
            }
            case "point" -> {
                // "there!": the right arm points ahead, the left hand on the hip
                arm(pose, RIGHT_ARM, -1.72f + 0.05f * sin(t * 2 * PI * 1.3), 0.05f, 0);
                arm(pose, LEFT_ARM, 0.15f, 0, -0.6f);
                pose[HEAD] = -0.08f;
                pose[HEAD + 1] = 0;
            }
            case "dab" -> {
                // the right arm out and up, the left one across the face, the head down into the elbow
                float in = smooth(t / 0.16f);
                arm(pose, RIGHT_ARM, -0.35f * in, 0, 2.25f * in);
                arm(pose, LEFT_ARM, -0.6f * in, 0, 2.3f * in);
                pose[HEAD] = 0.55f * in;
                pose[HEAD + 1] = 0.5f * in;
            }
            case "nod" -> {
                // "yes": the head nods three times, the upper body joins in a little
                float n = 0.5f - 0.5f * cos(t * 2 * PI * 1.7);
                pose[HEAD] = -0.08f + 0.5f * n;
                pose[HEAD + 1] = 0;
                pose[HEAD + 2] = 0;
                pose[BEND] = 0.07f * n;
            }
            case "headshake" -> {
                // "no": the head turns left and right, the shoulders a little against it
                float s = sin(t * 2 * PI * 2.2);
                pose[HEAD] = 0.12f;
                pose[HEAD + 1] = 0.6f * s;
                pose[HEAD + 2] = 0;
                pose[BODY + 1] = -0.07f * s;
            }
            case "shrug" -> {
                // "dunno": both hands out to the sides, palms up, with a little lift; the head tilted to one side
                float pop = smooth((t - 0.05f) / 0.3f);
                float lift = 0.12f * Math.max(0, sin((t - 0.35f) * 2 * PI * 1.1)) * pop;
                arm(pose, RIGHT_ARM, -0.78f * pop, 0.4f * pop, (0.42f + lift) * pop);
                arm(pose, LEFT_ARM, -0.78f * pop, -0.4f * pop, -(0.42f + lift) * pop);
                pose[HEAD] = -0.06f;
                pose[HEAD + 1] = 0;
                pose[HEAD + 2] = 0.26f * pop;
                pose[BEND] = -0.05f * pop;
            }
            case "floss" -> {
                // the floss: both arms swing together from side to side, in front of the body and behind it in turn,
                // and the hips go the other way
                float s = sin(t * 2 * PI * 1.15);
                arm(pose, RIGHT_ARM, -0.55f * s, 0, 0.72f * s);
                arm(pose, LEFT_ARM, 0.55f * s, 0, 0.72f * s);
                pose[RIGHT_LEG + 2] = -0.22f * s;
                pose[LEFT_LEG + 2] = -0.22f * s;
                pose[BODY + 1] = 0.12f * s;
                pose[HEAD] = 0.06f * Math.abs(s);
                pose[HEAD + 1] = -0.1f * s;
            }
            case "robot" -> {
                // the robot: stiff moves that snap from one pose to the next, the head turning in steps
                float f = t * 2.1f;
                int k = (int) f;
                float snap = smooth((f - k) / 0.28f);
                float[] a = ROBOT[k % ROBOT.length];
                float[] b = ROBOT[(k + 1) % ROBOT.length];
                float[] m = new float[6];
                for (int i = 0; i < 6; i++) m[i] = a[i] + (b[i] - a[i]) * snap;
                arm(pose, RIGHT_ARM, m[0], 0, m[1]);
                arm(pose, LEFT_ARM, m[2], 0, m[3]);
                pose[BODY + 1] = m[5];
                pose[HEAD] = 0;
                pose[HEAD + 1] = m[4] + m[5];
                pose[HEAD + 2] = 0;
                pose[RIGHT_LEG] = 0;
                pose[LEFT_LEG] = 0;
            }
            case "guitar" -> {
                // air guitar: the left hand holds the neck out in front, the right one strums, the head bangs
                float strum = sin(t * 2 * PI * 3.4);
                float bang = Math.abs(sin(t * 2 * PI * 1.7));
                arm(pose, LEFT_ARM, -1.15f, -0.6f, -0.12f);
                arm(pose, RIGHT_ARM, -0.72f + 0.24f * strum, -0.62f, 0.12f);
                pose[HEAD] = 0.02f + 0.4f * bang;
                pose[HEAD + 1] = 0.12f;
                pose[BEND] = -0.12f + 0.16f * bang;
                pose[RIGHT_LEG] = -0.18f;
                pose[LEFT_LEG] = 0.16f;
            }
            case "zombie" -> {
                // a zombie: the arms stretched out in front, the head lolling to the side, shuffling on the spot
                float step = sin(t * 2 * PI * 0.9);
                float sway = sin(t * 2 * PI * 0.45);
                arm(pose, RIGHT_ARM, -1.52f + 0.07f * step, 0.08f, 0.03f);
                arm(pose, LEFT_ARM, -1.52f - 0.07f * step, -0.08f, -0.03f);
                pose[HEAD] = 0.16f;
                pose[HEAD + 1] = 0.18f * sway;
                pose[HEAD + 2] = 0.3f + 0.06f * sway;
                pose[BODY + 1] = 0.1f * sway;
                pose[RIGHT_LEG] = 0.32f * step;
                pose[LEFT_LEG] = -0.32f * step;
                pose[BEND] = 0.08f;
            }
            case "salute" -> {
                // a salute: the right hand snaps to the forehead and holds there, standing straight
                float in = smooth(t / 0.28f);
                arm(pose, RIGHT_ARM, -2.72f * in, -0.12f * in, -0.08f * in);
                arm(pose, LEFT_ARM, 0, 0, -0.03f);
                pose[HEAD] = (-0.08f + 0.04f * sin(t * 2 * PI * 0.8)) * in;
                pose[HEAD + 1] = 0;
                pose[HEAD + 2] = 0;
                pose[RIGHT_LEG] = 0;
                pose[LEFT_LEG] = 0;
                pose[BEND] = -0.04f * in;
            }
            case "tpose" -> {
                // the T-pose: the arms snap straight out to the sides, then the whole stiff figure turns slowly
                float in = smooth(t / 0.2f);
                float turn = 0.45f * sin((t - 0.3f) * 2 * PI * 0.33) * smooth((t - 0.3f) / 0.5f);
                arm(pose, RIGHT_ARM, 0, 0, 1.5708f * in);
                arm(pose, LEFT_ARM, 0, 0, -1.5708f * in);
                pose[BODY + 1] = turn;
                pose[HEAD] = 0;
                pose[HEAD + 1] = turn;
                pose[HEAD + 2] = 0;
                pose[RIGHT_LEG] = 0;
                pose[LEFT_LEG] = 0;
            }
            case "laugh" -> {
                // laughing hard: leaning back with the hands on the belly, then bent over slapping the thigh – shaking
                float shake = sin(t * 2 * PI * 6.5);
                float fold = smooth((t - 1.25f) / 0.35f);
                float slap = Math.abs(sin(t * 2 * PI * 2.4)) * fold;
                pose[BEND] = -0.2f * (1 - fold) + 0.42f * fold + 0.035f * shake;
                pose[HEAD] = -0.5f * (1 - fold) - 0.05f * fold + 0.07f * shake;
                pose[HEAD + 1] = 0;
                arm(pose, RIGHT_ARM, -0.55f * (1 - fold) + (0.1f - 0.45f * slap) * fold, -0.65f * (1 - fold) - 0.1f * fold, 0.1f);
                arm(pose, LEFT_ARM, -0.55f, 0.65f, -0.1f);
            }
            case "cry" -> {
                // crying: both hands over the eyes, the head down, the shoulders shaking with every sob
                float sob = sin(t * 2 * PI * 3.4);
                arm(pose, RIGHT_ARM, -2.1f + 0.07f * sob, -0.52f, 0);
                arm(pose, LEFT_ARM, -2.1f + 0.07f * sob, 0.52f, 0);
                pose[HEAD] = 0.42f + 0.05f * sob;
                pose[HEAD + 1] = 0;
                pose[HEAD + 2] = 0.06f * sin(t * 2 * PI * 0.7);
                pose[BEND] = 0.16f + 0.03f * sob;
            }
            case "kick" -> {
                // a karate kick: the fists up in a guard, the right leg kicks out high – twice
                float k = t < 0.35f ? 0 : (float) Math.pow(Math.max(0, sin((t - 0.35f) * 2 * PI * 0.9)), 0.7);
                float guard = smooth(t / 0.25f);
                arm(pose, RIGHT_ARM, -1.25f * guard, -0.5f * guard, 0.08f);
                arm(pose, LEFT_ARM, -1.35f * guard, 0.45f * guard, -0.08f);
                pose[RIGHT_LEG] = -1.2f * k;
                pose[RIGHT_LEG + 2] = 0.75f * k;
                pose[LEFT_LEG] = 0;
                pose[BODY + 1] = 0.22f * guard;
                pose[BEND] = -0.22f * k;
                pose[HEAD] = 0.2f * k;
                pose[HEAD + 1] = -0.15f * guard;
            }
            case "think" -> {
                // "hmm…": the right hand at the chin, the left arm across under it, the head tilted, a finger tapping
                float tap = 0.05f * Math.max(0, sin(t * 2 * PI * 2.2));
                arm(pose, RIGHT_ARM, -1.96f - tap, -0.72f, 0);
                arm(pose, LEFT_ARM, -0.9f, 0.82f, 0);
                pose[HEAD] = -0.14f;
                pose[HEAD + 1] = -0.18f + 0.06f * sin(t * 2 * PI * 0.4);
                pose[HEAD + 2] = 0.2f;
            }
            case "boxing" -> {
                // boxing: the fists up by the chin, jabbing straight ahead in turn, the shoulders turning into each punch
                float s = sin(t * 2 * PI * 1.3);
                float right = s > 0 ? s * s : 0;
                float left = s < 0 ? s * s : 0;
                float guard = smooth(t / 0.25f);
                arm(pose, RIGHT_ARM, (-1.3f - 0.32f * right) * guard, -0.5f * (1 - right) * guard, 0.08f);
                arm(pose, LEFT_ARM, (-1.3f - 0.32f * left) * guard, 0.5f * (1 - left) * guard, -0.08f);
                pose[BODY + 1] = 0.3f * (left - right);
                pose[HEAD] = 0.12f;
                pose[HEAD + 1] = 0.3f * (left - right);
                pose[RIGHT_LEG] = 0.22f;
                pose[LEFT_LEG] = -0.18f;
                pose[BEND] = 0.06f + 0.03f * sin(t * 2 * PI * 2.6);
            }
            case "jacks" -> {
                // jumping jacks: the arms swing from the sides up over the head while the legs open and close
                float s = 0.5f - 0.5f * cos(t * 2 * PI * 1.4);
                arm(pose, RIGHT_ARM, 0, 0, 0.12f + 2.75f * s);
                arm(pose, LEFT_ARM, 0, 0, -(0.12f + 2.75f * s));
                pose[RIGHT_LEG] = 0;
                pose[LEFT_LEG] = 0;
                pose[RIGHT_LEG + 2] = 0.34f * s;
                pose[LEFT_LEG + 2] = -0.34f * s;
                pose[HEAD] = -0.12f * s;
                pose[HEAD + 1] = 0;
            }
            case "chicken" -> {
                // the chicken dance: the hands tucked under the arms flapping like wings, the head pecking, the feet stepping
                float flap = Math.max(0, sin(t * 2 * PI * 2.6));
                float peck = Math.abs(sin(t * 2 * PI * 1.3));
                float step = sin(t * 2 * PI * 1.3);
                arm(pose, RIGHT_ARM, -0.25f, 0.2f, 0.25f + 0.6f * flap);
                arm(pose, LEFT_ARM, -0.25f, -0.2f, -(0.25f + 0.6f * flap));
                pose[HEAD] = -0.15f + 0.45f * peck;
                pose[HEAD + 1] = 0;
                pose[BEND] = 0.2f;
                pose[RIGHT_LEG] = 0.25f * step;
                pose[LEFT_LEG] = -0.25f * step;
            }
            default -> pose[WEIGHT] = 0;
        }
    }

    private static void arm(float[] pose, int at, float x, float y, float z) {
        pose[at] = x;
        pose[at + 1] = y;
        pose[at + 2] = z;
    }
}
