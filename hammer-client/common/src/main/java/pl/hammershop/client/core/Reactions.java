package pl.hammershop.client.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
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
 * Reakcje: a little picture that pops up over a player's head for {@link #SHOW_MS} – GG, a heart, a laugh, a thumb up,
 * wow, sad, fire or the hammer, all free. Picked on the reactions wheel (its key, Z by default); Hammer's website passes
 * it on like an emote (POST react with the player's own session, one every {@link #GAP_MS}), and the players with
 * Hammer Client around learn it from the poll they make for the emotes anyway ({@link Emotes}: its answer's
 * "reactions"). It pops in with a bounce, floats up a little and fades; in first person the player sees a small echo of
 * their own on the screen. Drawn in the world like the game draws a name tag – never for an invisible player, never
 * through a wall. Nothing goes to the chat or to the game's server.
 *
 * <p>The pictures are one atlas, {@code textures/reactions.png} (tools/gen_reactions.py): {@link #CELL} pixels per
 * reaction, in the order of {@link #IDS}, pixel art with a dark outline so it reads against any sky.
 */
public final class Reactions {
    /** Every reaction, in the order of the wheel and the atlas. The website has the same list. */
    public static final List<String> IDS = List.of("gg", "heart", "laugh", "thumbsup", "wow", "sad", "fire", "hammer");
    /** How long a reaction shows (ms). */
    public static final long SHOW_MS = 3000;
    /** One reaction per account this often (the website says the same). */
    public static final long GAP_MS = 1500;
    /** The atlas: one row of square cells of this many pixels. */
    public static final int CELL = 32;
    public static final int ATLAS_W = CELL * 8;
    public static final int ATLAS_H = CELL;
    /** How long a reaction is kept after it was sent before the website forgets it (ms) – an answer older is stale. */
    private static final long KEEP_MS = 4000;

    /** A reaction that shows: which one and when it popped up (System.currentTimeMillis()). */
    public record Shown(String id, long at) {
        public float seconds(long now) {
            return (now - at) / 1000f;
        }

        public boolean over(long now) {
            return now - at >= SHOW_MS || now < at;
        }
    }

    private static volatile Shown own;
    private static final Map<String, Shown> OTHERS = new ConcurrentHashMap<>();
    private static volatile boolean busy;
    private static volatile long quietUntil;
    private static HttpClient http;

    private Reactions() {
    }

    public static boolean known(String id) {
        return id != null && IDS.contains(id);
    }

    /** The reaction's cell in the atlas (0 …), -1 for an unknown one. */
    public static int index(String id) {
        return id == null ? -1 : IDS.indexOf(id);
    }

    /** The module is on (the key does something and the player's own reaction shows). */
    public static boolean on() {
        return Modules.reactions != null && Modules.reactions.enabled();
    }

    /** „Reakcje innych graczy”: other players' reactions are drawn. */
    public static boolean showOthers() {
        return on() && Modules.reactions.others();
    }

    // ───────────── the pop (pure – the tests and every game version use the same curve) ─────────────

    /**
     * How big the picture is `t` seconds after it popped up (1 = its normal size): out of nothing to a little too big
     * in 0.15 s, a few bounces settling at 1, a little smaller again as it fades. 0 before and after.
     */
    public static float scale(float t) {
        float show = SHOW_MS / 1000f;
        if (t < 0 || t >= show) return 0;
        float s;
        if (t < 0.15f) {
            float u = t / 0.15f;
            s = 1.2f * (1 - (1 - u) * (1 - u) * (1 - u));
        } else {
            float u = t - 0.15f;
            s = 1 + 0.2f * (float) (Math.exp(-8 * u) * Math.cos(u * Math.PI * 2 * 2.2));
        }
        float end = Math.max(0, Math.min(1, (t - (show - 0.35f)) / 0.35f));
        return s * (1 - 0.25f * end);
    }

    /** How far it has floated up (blocks) `t` seconds after it popped up: up to a third of a block, slowing down. */
    public static float rise(float t) {
        float show = SHOW_MS / 1000f;
        float u = Math.max(0, Math.min(1, t / show));
        return 0.34f * (1 - (1 - u) * (1 - u)) + 0.025f * (float) Math.sin(t * Math.PI * 2 * 0.8);
    }

    /** How opaque it is: in within 0.08 s, out over the last half second. */
    public static float alpha(float t) {
        float show = SHOW_MS / 1000f;
        if (t < 0 || t >= show) return 0;
        return Math.min(1, t / 0.08f) * Math.min(1, (show - t) / 0.5f);
    }

    /** A little wiggle as it pops (radians, round the line of sight), dying away within half a second. */
    public static float tilt(float t) {
        if (t < 0) return 0;
        return 0.22f * (float) (Math.exp(-6 * t) * Math.sin(t * Math.PI * 2 * 3));
    }

    // ───────────── who shows what ─────────────

    /** The reaction a player shows now (account as 32 hex digits; self = the player's own), or null. Never waits. */
    public static Shown of(String uuid, boolean self) {
        long now = System.currentTimeMillis();
        if (self) {
            Shown s = own;
            return s != null && on() && !s.over(now) ? s : null;
        }
        if (uuid == null || !showOthers()) return null;
        Shown s = OTHERS.get(uuid);
        if (s != null && s.over(now)) {
            OTHERS.remove(uuid, s);
            return null;
        }
        return s;
    }

    /**
     * The poll's "reactions" {"&lt;uuid&gt;": {"reaction": "gg", "ago": 800}} (null when the answer has none): everyone
     * asked about and not in it shows nothing. One already showing keeps its start.
     */
    static void accept(List<String> asked, JsonObject reactions, long now) {
        for (String uuid : asked) {
            JsonElement e = reactions == null ? null : reactions.get(uuid);
            String id = null;
            long ago = 0;
            if (e != null && e.isJsonObject()) {
                JsonObject o = e.getAsJsonObject();
                if (o.get("reaction") instanceof JsonElement v && v.isJsonPrimitive()) id = v.getAsString();
                if (o.get("ago") instanceof JsonElement v && v.isJsonPrimitive()) ago = Math.max(0, Math.min(KEEP_MS, v.getAsLong()));
            }
            if (!known(id)) {
                OTHERS.remove(uuid);
                continue;
            }
            Shown before = OTHERS.get(uuid);
            long at = now - ago;
            if (before != null && before.id.equals(id) && Math.abs(before.at - at) < 1500) continue;
            Shown s = new Shown(id, at);
            if (s.over(now)) OTHERS.remove(uuid);
            else OTHERS.put(uuid, s);
        }
    }

    /** Forgets everything (the tests start clean). */
    public static void clear() {
        own = null;
        OTHERS.clear();
        quietUntil = 0;
    }

    // ───────────── your own ─────────────

    /**
     * Shows a reaction over the player's head (from the wheel): at once here, and through the website for the players
     * around – not in a world of one's own, where nobody would see it. One per {@link #GAP_MS}: sooner does nothing.
     * True when it showed.
     */
    public static boolean send(String id) {
        Platform p = Hammer.platform();
        if (!known(id) || !on() || p == null) return false;
        long now = System.currentTimeMillis();
        Shown before = own;
        if (before != null && now - before.at < GAP_MS) return false;
        own = new Shown(id, now);
        Config c = Hammer.config();
        Game g = p.game();
        if (c == null || c.api.isEmpty() || !g.inWorld() || g.alone() || busy || now < quietUntil) return true;
        busy = true;
        try {
            CompletableFuture.runAsync(() -> {
                try {
                    for (int attempt = 0; attempt < 2; attempt++) {
                        JsonObject body = new JsonObject();
                        body.addProperty("reaction", id);
                        HttpRequest req = HttpRequest.newBuilder(URI.create(c.api + "/react")).timeout(Duration.ofSeconds(8))
                                .header("Accept", "application/json").header("Content-Type", "application/json").header("User-Agent", "HammerClient/" + Hammer.version())
                                .header("X-Hammer-Session", Friends.session()).POST(HttpRequest.BodyPublishers.ofString(body.toString())).build();
                        HttpResponse<String> res = client().sendAsync(req, HttpResponse.BodyHandlers.ofString()).get(10, TimeUnit.SECONDS);
                        if (res.statusCode() == 401 && attempt == 0) {
                            Friends.forgetSession();
                            continue;
                        }
                        if (res.statusCode() == 429) quietUntil = System.currentTimeMillis() + GAP_MS;
                        break;
                    }
                } catch (Exception e) {
                    // no website, no sign-in (an offline account): it still shows here
                    quietUntil = System.currentTimeMillis() + 30_000L;
                } finally {
                    busy = false;
                }
            });
        } catch (RuntimeException | LinkageError e) {
            busy = false;
        }
        return true;
    }

    private static HttpClient client() {
        if (http == null) http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build();
        return http;
    }

    // ───────────── on the screen ─────────────

    /** One reaction's picture, `size` across, centred on (cx, cy), at opacity `alpha` (1 = as drawn). */
    public static void icon(Draw d, String id, float cx, float cy, float size, float alpha) {
        int i = index(id);
        if (i < 0 || alpha <= 0.01f || size <= 0.5f) return;
        d.push();
        d.translate(cx - size / 2f, cy - size / 2f);
        d.scale(size / CELL);
        d.g.image("reactions", 0, 0, CELL, CELL, i * CELL, 0, CELL, CELL, ATLAS_W, ATLAS_H, Draw.alpha(0xFFFFFFFF, alpha));
        d.pop();
    }

    /**
     * In first person the player does not see their own head: a small echo of their reaction pops up over the
     * crosshair instead, with the same bounce, and floats away.
     */
    public static void renderEcho(Draw d, float sw, float sh, int cameraMode) {
        if (cameraMode != 0 || Modules.reactions == null || !Modules.reactions.echo()) return;
        Shown s = of(null, true);
        if (s == null) return;
        float t = s.seconds(System.currentTimeMillis());
        // Beside the crosshair, not above it: right above it sits the name tag of the player looked at, and an icon
        // there would read as that player's reaction.
        float size = 20 * scale(t);
        float x = sw / 2f + 30, y = sh / 2f - 4 - 22 * rise(t) / 0.34f;
        d.glow(x, y, size * 0.9f, Draw.alpha(0xFF000000, 0.25f * alpha(t)));
        icon(d, s.id(), x, y, size, alpha(t));
    }
}
