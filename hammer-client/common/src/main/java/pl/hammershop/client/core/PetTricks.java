package pl.hammershop.client.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonNull;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.ui.Draw;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

/**
 * Sztuczki zwierzaka: what a pet does on its player's word – sits down and stays, spins, turns a somersault, dances, says
 * it with a heart. Picked on the emote wheel's page „Zwierzak” (all free, every pet can, each in its own way:
 * {@link PetMoves}); Hammer's website passes it on like an emote (POST trick with the player's own session, null = the pet
 * gets up again), and the players with Hammer Client around learn it from the poll of the emotes ({@link Emotes}: its
 * answer's "tricks" {"&lt;uuid&gt;": {"trick": "sit", "ago": 800}}).
 *
 * <p>A pet also dances along by itself for as long as its player plays a dancing emote ({@link #dances}). That needs no
 * word at all: every client knows the emote, so everybody sees the pet join in on the same beat.
 */
public final class PetTricks {
    /** Every trick, in the order of the wheel. The website has the same list (ingame.js TRICKS). */
    public static final List<String> IDS = List.of("sit", "spin", "flip", "dance", "love");
    /** Where they sit on the wheel's page, clockwise from the top (the 1st, 2nd, 4th, 6th and 8th slice). */
    private static final int[] SLOTS = {0, 1, 3, 5, 7};
    /** One trick per account this often (the website says the same; getting up is always taken). */
    public static final long GAP_MS = 900;
    /** „Siad” holds until it is called off – or until its player is this far away (blocks), and for ten minutes at most. */
    public static final double SIT_FAR = 10;
    static final long SIT_MS = 10 * 60_000L;
    /** The beats of a pet's own dance per second. */
    static final float BEAT = 2.1f;

    /** A trick being done: which one and since when (System.currentTimeMillis()). */
    public record Doing(String id, long at) {
        public float seconds(long now) {
            return (now - at) / 1000f;
        }

        public boolean over(long now) {
            return now - at >= length(id) || now < at - 1000;
        }
    }

    private static volatile Doing own;
    private static final Map<String, Doing> OTHERS = new ConcurrentHashMap<>();
    /** The newest word not sent yet (an id, or "" for getting up): goes out when the one on its way is answered. */
    private static volatile String pending;
    private static volatile long pendingAt;
    private static volatile boolean busy;
    private static volatile long quietUntil;
    private static volatile long sentAt;
    private static HttpClient http;

    private PetTricks() {
    }

    public static boolean known(String id) {
        return id != null && IDS.contains(id);
    }

    /** How long a trick takes (ms). „Siad” lasts until it is called off. */
    public static long length(String id) {
        return switch (id) {
            case "sit" -> SIT_MS;
            case "spin" -> 3400;
            case "flip" -> 3700;
            case "dance" -> 5600;
            case "love" -> 4200;
            default -> 0;
        };
    }

    /** The trick in slot `slot` of the wheel's page (clockwise from the top), or null for an empty one. */
    public static String at(int slot) {
        for (int k = 0; k < SLOTS.length; k++) if (SLOTS[k] == slot) return IDS.get(k);
        return null;
    }

    // ── the wheel's pictures: textures/pet_tricks.png, a row per pet and a column per trick (made by PetWheelBakeTest) ──
    /** One picture, in pixels. */
    public static final int CELL = 128;
    private static List<String> rows;

    /** A pet's row in the atlas (-1: none). */
    public static int row(String pet) {
        return rows().indexOf(pet);
    }

    public static int atlasHeight() {
        return rows().size() * CELL;
    }

    private static List<String> rows() {
        if (rows == null) {
            List<String> all = new java.util.ArrayList<>();
            for (Cosmetics.Item i : Cosmetics.items()) if (Cosmetics.PET.equals(i.slot)) all.add(i.id);
            rows = all;
        }
        return rows;
    }

    /** Every pet there is, in the order of cosmetics.json. */
    public static List<String> pets() {
        return java.util.Collections.unmodifiableList(rows());
    }

    /** A pet doing a trick, `size` across, centred on (cx, cy), tinted `argb` (white = as drawn). */
    public static void picture(Draw d, String pet, String trick, float cx, float cy, float size, int argb) {
        picture(d, pet, trick, cx, cy, size, size, argb);
    }

    /** The same, `w` × `h` (standing on the same ground as a square `h` high would). */
    public static void picture(Draw d, String pet, String trick, float cx, float cy, float w, float h, int argb) {
        int r = row(pet);
        int c = IDS.indexOf(trick);
        if (r < 0 || c < 0 || w <= 0.5f || h <= 0.5f) return;
        d.push();
        d.translate(cx - w / 2f, cy - h / 2f);
        d.g.scale(w / CELL, h / CELL);
        d.g.image("pet_tricks", 0, 0, CELL, CELL, c * CELL, r * CELL, CELL, CELL, IDS.size() * CELL, atlasHeight(), argb);
        d.pop();
    }

    /** The game version can show pets (so there is something to give the word to). */
    public static boolean available() {
        return Emotes.available();
    }

    /** The player's own pet now (an id of cosmetics.json), or null. */
    public static String pet() {
        Cosmetics.Look look = Hammer.look("", true);
        return look == null ? null : Cosmetics.valid(Cosmetics.PET, look.pet());
    }

    /** „Sztuczki innych zwierzaków”: others' pets do tricks and dance here too. */
    public static boolean showOthers() {
        return Modules.emotes == null || Modules.emotes.petTricks();
    }

    // ───────────── dancing along ─────────────

    /** The beats per second of an emote a pet dances along with, 0 for one it only watches. */
    static float beats(String emote) {
        return switch (emote) {
            case "dance" -> Emotes.DANCE_BEAT;
            case "floss" -> 12 / 4.2f;
            case "guitar" -> Emotes.GUITAR_BEAT;
            case "dj" -> Emotes.DJ_BEAT;
            case "breakdance" -> 2f;
            case "robot" -> Emotes.ROBOT_RATE;
            case "chicken" -> 3f;
            case "jacks" -> 2 / Emotes.JACKS_EACH;
            case "duodance" -> Emotes.DUO_BEAT;
            case "cheer" -> 1 / 0.71f;
            default -> 0;
        };
    }

    /** The moment (seconds) of the emote's first beat – the pet lands on the same ones as its player. */
    private static float first(String emote) {
        return switch (emote) {
            case "jacks" -> Emotes.JACKS_FIRST;
            case "cheer" -> 0.24f;
            default -> 0;
        };
    }

    /** An emote a pet joins in with. */
    public static boolean dances(String emote) {
        return emote != null && beats(emote) > 0;
    }

    /** How many beats into an emote its player (and the pet) is at `t` seconds. */
    static float beatOf(String emote, float t) {
        return Math.max(0, (t - first(emote)) * beats(emote));
    }

    // ───────────── who does what ─────────────

    /** The trick a player's pet does now (account as 32 hex digits; self = the player's own), or null. Never waits. */
    public static Doing of(String uuid, boolean self) {
        long now = System.currentTimeMillis();
        if (self) {
            Doing d = own;
            return d != null && !d.over(now) ? d : null;
        }
        if (uuid == null || !showOthers()) return null;
        Doing d = OTHERS.get(uuid);
        if (d != null && d.over(now)) {
            OTHERS.remove(uuid, d);
            return null;
        }
        return d;
    }

    /**
     * One player and their pet for this tick ({@link Pets#follow}), doing what its player told it to or dancing along with
     * their emote. A word given during a dance goes first – except „Siad”: a sitting pet gets up to dance.
     */
    public static void follow(String uuid, boolean self, String petId, double x, double y, double z, float bodyYaw, boolean shown, Pets.Floor floor) {
        long now = System.currentTimeMillis();
        int act = PetMoves.NONE;
        float t = 0;
        String with = null;
        Doing d = of(uuid, self);
        if (d != null) {
            act = act(d.id);
            t = d.seconds(now);
        }
        if ((act == PetMoves.NONE || act == PetMoves.SIT) && (self ? Modules.emotes == null || Modules.emotes.petDances() : showOthers())) {
            Emotes.Playing e = Emotes.of(uuid, self);
            // (a duo emote is known a moment before it starts)
            if (e != null && dances(e.id()) && e.seconds(now) >= 0) {
                act = PetMoves.ALONG;
                t = e.seconds(now);
                with = e.id();
            }
        }
        Platform plat = Hammer.platform();
        Pets.follow(uuid, petId, x, y, z, bodyYaw, shown, floor, act, t, with, self && plat != null && plat.cameraMode() == 0);
        if (act == PetMoves.SIT && Pets.released(uuid) && self) stop();
    }

    private static int act(String id) {
        return switch (id) {
            case "sit" -> PetMoves.SIT;
            case "spin" -> PetMoves.SPIN;
            case "flip" -> PetMoves.FLIP;
            case "dance" -> PetMoves.DANCE;
            case "love" -> PetMoves.LOVE;
            default -> PetMoves.NONE;
        };
    }

    /**
     * The poll's "tricks" (null when the answer has none): everyone asked about and not in it has none now – a sitting
     * pet gets up. One already being done keeps its start, so it does not jump back a little each second.
     */
    static void accept(List<String> asked, JsonObject answer, long now) {
        for (String uuid : asked) {
            JsonElement e = answer == null ? null : answer.get(uuid);
            String id = null;
            long ago = 0;
            if (e != null && e.isJsonObject()) {
                JsonObject o = e.getAsJsonObject();
                if (o.get("trick") instanceof JsonPrimitive v) id = v.getAsString();
                if (o.get("ago") instanceof JsonPrimitive v) ago = Math.max(0, Math.min(SIT_MS, v.getAsLong()));
            }
            if (!known(id)) {
                OTHERS.remove(uuid);
                continue;
            }
            Doing before = OTHERS.get(uuid);
            long at = now - ago;
            if (before != null && before.id.equals(id) && Math.abs(before.at - at) < 1500) continue;
            Doing d = new Doing(id, at);
            if (d.over(now)) OTHERS.remove(uuid);
            else OTHERS.put(uuid, d);
        }
    }

    /** Forgets everything (the tests start clean). */
    public static void clear() {
        own = null;
        OTHERS.clear();
        pending = null;
        quietUntil = 0;
        sentAt = 0;
    }

    // ───────────── your own ─────────────

    /** The player's own pet sits on the word now (the wheel then offers „Wstań”). */
    public static boolean sitting() {
        Doing d = of(null, true);
        return d != null && "sit".equals(d.id);
    }

    /**
     * Gives the player's pet the word (from the wheel): it starts at once here, and through the website for the players
     * around. „Siad” to a sitting pet makes it get up. One per {@link #GAP_MS}. True when the pet does as it is told.
     */
    public static boolean give(String id) {
        if (!known(id) || !available() || pet() == null) return false;
        long now = System.currentTimeMillis();
        if ("sit".equals(id) && sitting()) {
            stop();
            return true;
        }
        Doing before = own;
        if (before != null && now - before.at < GAP_MS) return false;
        own = new Doing(id, now);
        send(id);
        return true;
    }

    /** The pet gets up (or stops what it does). */
    public static void stop() {
        if (own == null) return;
        own = null;
        send("");
    }

    /** Every tick ({@link Emotes#tick}): a word that had to wait goes out; no world or no pet any more – nothing to do. */
    static void tick(Game g, long now) {
        Doing d = own;
        if (d != null && (d.over(now) || !g.inWorld())) own = null;
        String word = pending;
        if (word == null || busy || now < quietUntil) return;
        // a spin from a while ago is no news any more; that the pet sits, or got up, still is
        if (now - pendingAt > 3000 && !word.isEmpty() && !"sit".equals(word)) pending = null;
        else send(word);
    }

    private static void send(String id) {
        Platform p = Hammer.platform();
        Config c = Hammer.config();
        long now = System.currentTimeMillis();
        // in a world of one's own nobody would see it: nothing is sent
        if (p == null || c == null || c.api.isEmpty() || !p.game().inWorld() || p.game().alone()) {
            pending = null;
            return;
        }
        if (busy || now < quietUntil || (!id.isEmpty() && now - sentAt < GAP_MS + 50)) {
            if (!id.equals(pending)) pendingAt = now;
            pending = id;
            return;
        }
        pending = null;
        busy = true;
        sentAt = now;
        try {
            CompletableFuture.runAsync(() -> {
                try {
                    for (int attempt = 0; attempt < 2; attempt++) {
                        JsonObject body = new JsonObject();
                        if (id.isEmpty()) body.add("trick", JsonNull.INSTANCE);
                        else body.addProperty("trick", id);
                        HttpRequest req = HttpRequest.newBuilder(URI.create(c.api + "/trick")).timeout(Duration.ofSeconds(8))
                                .header("Accept", "application/json").header("Content-Type", "application/json").header("User-Agent", "HammerClient/" + Hammer.version())
                                .header("X-Hammer-Session", Friends.session()).POST(HttpRequest.BodyPublishers.ofString(body.toString())).build();
                        HttpResponse<String> res = client().sendAsync(req, HttpResponse.BodyHandlers.ofString()).get(10, TimeUnit.SECONDS);
                        if (res.statusCode() == 401 && attempt == 0) {
                            Friends.forgetSession(); // ran out or the website started over: sign in once more
                            continue;
                        }
                        if (res.statusCode() == 429) quietUntil = System.currentTimeMillis() + GAP_MS;
                        break;
                    }
                } catch (Exception e) {
                    // no website, no sign-in (an offline account): the pet still does it here
                    quietUntil = System.currentTimeMillis() + 30_000L;
                    pending = null;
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
}
