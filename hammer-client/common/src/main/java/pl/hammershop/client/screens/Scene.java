package pl.hammershop.client.screens;

import com.google.gson.JsonObject;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

/**
 * The living scene behind Hammer's own game screens – „a forge above the clouds at dusk”: the menu's picture far
 * away, floating voxel islands in several depths that drift and bob, the forge island with its hammer striking the
 * anvil, smoke, a lava fall, rays of light, a sea of clouds, embers. Every screen has its own {@link Place} in the
 * scene and one camera glides from place to place when the player goes from screen to screen; the layers shift
 * against each other with the camera and a little with the mouse.
 *
 * Drawn with the 2D toolkit alone (pieces of the atlas {@code scene.png}, made by tools/gen_scene.py), so it is the
 * same on every game version and in the preview pictures. Hard limits, as for {@code core/Fx}: at most
 * {@link #MAX_QUADS} quads a frame and nothing allocated by our code while drawing. With animations off, or on the launcher's
 * graphics presets „Słaby komputer” / „Maks. FPS”, it stands still: one frame, no glide.
 */
public final class Scene {
    /** Where a screen stands in the scene: the camera's middle (in screen heights), how close it is, how far above the clouds. */
    public enum Place {
        MENU(0f, 0f, 1f, 0f),
        WORLDS(0.60f, -0.16f, 1.22f, 1f),
        SERVERS(-0.52f, -0.05f, 1.12f, 0.7f),
        REALMS(1.08f, -0.30f, 1.5f, 1f),
        /** Behind the loading screens: close to the forge, which stands over the words and the bar. */
        LOADING(-0.05f, 0.17f, 1.24f, 0.1f);

        final float x;
        final float y;
        final float zoom;
        final float lift;

        Place(float x, float y, float zoom, float lift) {
            this.x = x;
            this.y = y;
            this.zoom = zoom;
            this.lift = lift;
        }
    }

    public static final int MAX_QUADS = 240;
    /** Seconds the camera takes from one place to the next. */
    public static final float GLIDE = 0.45f;
    /** The moment shown when the scene stands still: the hammer has just struck, sparks in the air. */
    private static final float STILL_TIME = 3.36f;
    private static final float STRIKE_EVERY = 4.2f;
    private static final float STRIKE_AT = 0.76f;

    private static final String TEX = "scene";
    private static int texW;
    private static int texH;
    // pieces of the atlas: {x, y, w, h}
    private static int[] forge;
    private static int[] hammer;
    private static int[] isleTree;
    private static int[] isleTower;
    private static int[] isleCrystal;
    private static int[] rockA;
    private static int[] rockB;
    private static int[] cloudA;
    private static int[] cloudB;
    private static int[] sea;
    private static int[] shaft;
    // points on the forge island and the hammer, in their pieces' pixels
    private static float[] anvil;
    private static float[] chimney;
    private static float[] door;
    private static float[] pool;
    private static float[] fall;
    private static float[] face;
    private static float[] beacon;

    static {
        String path = "/assets/hammerclient/scene.json";
        try (InputStream in = Scene.class.getResourceAsStream(path)) {
            if (in == null) throw new IllegalStateException("Missing " + path);
            JsonObject json = pl.hammershop.client.core.Json.parse(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject();
            texW = json.get("width").getAsInt();
            texH = json.get("height").getAsInt();
            JsonObject p = json.getAsJsonObject("pieces");
            forge = rect(p, "forge");
            hammer = rect(p, "hammer");
            isleTree = rect(p, "isle_tree");
            isleTower = rect(p, "isle_tower");
            isleCrystal = rect(p, "isle_crystal");
            rockA = rect(p, "rock_a");
            rockB = rect(p, "rock_b");
            cloudA = rect(p, "cloud_a");
            cloudB = rect(p, "cloud_b");
            sea = rect(p, "sea");
            shaft = rect(p, "shaft");
            anvil = point(p, "forge", "anvil");
            chimney = point(p, "forge", "chimney");
            door = point(p, "forge", "door");
            pool = point(p, "forge", "pool");
            fall = point(p, "forge", "fall");
            face = point(p, "hammer", "face");
            beacon = point(p, "isle_tower", "beacon");
        } catch (java.io.IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static int[] rect(JsonObject pieces, String name) {
        JsonObject o = pieces.getAsJsonObject(name);
        return new int[] {o.get("x").getAsInt(), o.get("y").getAsInt(), o.get("w").getAsInt(), o.get("h").getAsInt()};
    }

    private static float[] point(JsonObject pieces, String name, String key) {
        com.google.gson.JsonArray a = pieces.getAsJsonObject(name).getAsJsonArray(key);
        return new float[] {a.get(0).getAsFloat(), a.get(1).getAsFloat()};
    }

    /**
     * The far islands: {piece (0 tower, 1 tree, 2 crystal, 3 rock a, 4 rock b), x, y (screen heights from the
     * middle of the scene), depth (0 = infinitely far … 1 = as near as the forge), height (screen heights), phase}.
     */
    private static final float[][] ISLES = {
            {3, -0.42f, -0.36f, 0.30f, 0.085f, 0.3f},
            {2, 0.34f, -0.33f, 0.40f, 0.17f, 1.7f},
            {4, 1.02f, -0.40f, 0.34f, 0.075f, 4.1f},
            {1, -0.92f, -0.17f, 0.52f, 0.25f, 2.6f},
            {0, 0.86f, -0.20f, 0.58f, 0.40f, 0.9f},
            {1, 1.72f, -0.10f, 0.62f, 0.30f, 5.2f},
            {2, -1.50f, -0.30f, 0.46f, 0.20f, 3.3f},
            {0, -1.95f, -0.02f, 0.60f, 0.36f, 1.2f},
            {3, 2.30f, -0.34f, 0.44f, 0.12f, 2.2f},
    };
    /** Clouds adrift between the islands: {piece (0 a, 1 b), x, y, depth, height, speed (screen heights a second)}. */
    private static final float[][] CLOUDS = {
            {0, -0.70f, -0.30f, 0.26f, 0.22f, 0.004f},
            {1, 0.95f, -0.12f, 0.36f, 0.15f, 0.006f},
            {1, -1.60f, 0.06f, 0.46f, 0.17f, 0.008f},
            {0, 1.90f, -0.34f, 0.30f, 0.24f, 0.005f},
    };
    /** How wide the clouds' world is before they come round again (screen heights). */
    private static final float WRAP = 5.2f;
    private static final float FORGE_X = -0.05f;
    private static final float FORGE_Y = 0.05f;
    private static final float FORGE_H = 0.50f;

    private Scene() {
    }

    // ───────────── the camera ─────────────

    private static Place at;
    private static float fromX;
    private static float fromY;
    private static float fromZoom;
    private static float fromLift;
    private static float camX;
    private static float camY;
    private static float camZoom = 1f;
    private static float camLift;
    private static long glideStart;
    private static long lastDraw;
    private static float mouseX;
    private static float mouseY;
    private static final long BORN = System.nanoTime();
    private static int quads;

    /** The quads the last frame of the scene took (the picture far away is one of them). */
    public static int lastQuads() {
        return quads;
    }

    /** Whether the scene stands still: animations switched off, or the launcher's light graphics presets. */
    public static boolean still() {
        if (!Hammer.animations()) return true;
        Config c = Hammer.config();
        return c != null && ("low".equals(c.graphics) || "fps".equals(c.graphics));
    }

    /** Ends the camera's glide at once (tests, pictures). */
    public static void settle() {
        glideStart = 0;
    }

    /** 0 → 1 while the camera glides to the place of the screen shown now; screens fade their panels in with it. */
    public static float arrived() {
        if (at == null || still()) return 1f;
        return Math.min(1f, (System.nanoTime() - glideStart) / 1e9f / GLIDE);
    }

    /**
     * The backdrop of one of our screens: the scene seen from `place`; over a world (a screen opened while playing)
     * just the dimmed game.
     */
    public static void behind(Ui ui, Place place) {
        if (Hammer.game().inWorld()) {
            Backdrop.dim(ui, 0.72f);
            return;
        }
        draw(ui, place);
        // a screen's head and foot hold small text: a soft shade there, so it reads over clouds and the forge's light too
        ui.d.gradient(0, 0, ui.w, 62, 0x8C070403, 0x00070403);
        ui.d.gradient(0, ui.h - 72, ui.w, 72, 0x00070403, 0xB8070403);
        ui.d.g.glassBehind();
    }

    /** One frame of the scene, with the camera on its way to (or at) `place`. */
    public static void draw(Ui ui, Place place) {
        draw(ui, place, false);
    }

    /**
     * One frame of the scene. `leftShade` darkens the left side for the main menu's buttons – behind the forge
     * island, which keeps its light.
     */
    public static void draw(Ui ui, Place place, boolean leftShade) {
        Draw d = ui.d;
        boolean still = still();
        long now = System.nanoTime();
        boolean fresh = at == null || now - lastDraw > 700_000_000L; // nobody looked for a while: no glide from an old place
        lastDraw = now;
        if (place != at || fresh) {
            if (fresh || still) {
                camX = place.x;
                camY = place.y;
                camZoom = place.zoom;
                camLift = place.lift;
            }
            fromX = camX;
            fromY = camY;
            fromZoom = camZoom;
            fromLift = camLift;
            at = place;
            glideStart = fresh || still ? 0 : now;
        }
        float p = still ? 1f : Math.min(1f, (now - glideStart) / 1e9f / GLIDE);
        float e = p < 0.5f ? 4 * p * p * p : 1 - (float) Math.pow(-2 * p + 2, 3) / 2f; // ease in and out
        camX = fromX + (place.x - fromX) * e;
        camY = fromY + (place.y - fromY) * e;
        camZoom = fromZoom + (place.zoom - fromZoom) * e;
        camLift = fromLift + (place.lift - fromLift) * e;
        float t = still ? STILL_TIME : (now - BORN) / 1e9f;
        // the layers lean a little after the mouse
        float wantX = still ? 0f : ui.mx / ui.w - 0.5f;
        float wantY = still ? 0f : ui.my / ui.h - 0.5f;
        float follow = still ? 1f : 1f - (float) Math.exp(-ui.dt * 5f);
        mouseX += (wantX - mouseX) * follow;
        mouseY += (wantY - mouseY) * follow;
        quads = 1;

        // ── far away: the picture of the menu, moved by the camera a little ──
        boolean own = "custom".equals(Hammer.config().menuBackgroundInUse()) && Backdrop.custom() != null;
        float zoom = (own ? 1.06f : 1.10f) + 0.05f * (camZoom - 1f) + 0.03f * camLift;
        float px = clamp(camX * 0.42f + mouseX * 0.05f + (float) Math.sin(t * 0.05f) * 0.18f, -1f, 1f);
        float py = clamp((own ? 0f : 0.2f) + camY * 0.6f - camLift * 0.55f + mouseY * 0.04f, -1f, 1f);
        Backdrop.picture(ui, zoom, px, py, t);
        int light = Backdrop.light();
        float sunX = Backdrop.sunX;
        float sunY = Backdrop.sunY;
        float breathe = 0.5f + 0.5f * (float) Math.sin(t * 0.7f);
        glow(d, sunX, sunY, ui.h * (0.62f + 0.05f * breathe), Draw.alpha(light, 0.10f + 0.05f * breathe));

        // ── rays of light fanning out from the sun ──
        for (int i = 0; i < 4; i++) {
            float sway = 1f + 0.06f * (float) Math.sin(t * 0.19f + i * 2.1f);
            float w = ui.h * (0.75f + 0.42f * i) * sway;
            float h = ui.h * (1.25f - 0.24f * i);
            float a = (0.16f + 0.07f * (float) Math.sin(t * 0.45f + i * 1.7f)) * (0.6f + 0.4f * camLift);
            stretched(d, shaft, sunX - w, sunY - h, w, h, Draw.alpha(light, a));
        }

        float mid = ui.w / 2f;
        // ── the far islands and the clouds between them, the farthest first ──
        int cloud = 0;
        for (int i = 0; i < ISLES.length; i++) {
            float[] o = ISLES[i];
            // a cloud drifts in behind every second island
            if ((i & 1) == 0 && cloud < CLOUDS.length) cloud(ui, CLOUDS[cloud++], t);
            float k = o[3];
            float zk = 1f + (camZoom - 1f) * k;
            float x = mid + (o[1] - camX - mouseX * 0.06f) * k * zk * ui.h;
            float y = ui.h / 2f + (o[2] - camY - mouseY * 0.05f) * k * zk * ui.h + (float) Math.sin(t * 0.5f + o[5]) * ui.h * 0.012f * k;
            float h = o[4] * ui.h * zk;
            int[] r = o[0] == 0 ? isleTower : o[0] == 1 ? isleTree : o[0] == 2 ? isleCrystal : o[0] == 3 ? rockA : rockB;
            float w = h * r[2] / r[3];
            if (x + w < 0 || x - w > ui.w) continue;
            // the air between us and a far island takes some of its colour
            int tint = Draw.alpha(Draw.mix(0xFF8A6A5C, 0xFFFFFFFF, k * 1.25f), 0.62f + 0.38f * k);
            if (o[0] == 0) beam(d, x - w / 2f + beacon[0] * h / r[3], y - h / 2f + beacon[1] * h / r[3], h, t, light);
            piece(d, r, x - w / 2f, y - h / 2f, h, tint);
            if (o[0] == 2) glow(d, x, y - h * 0.32f, h * (0.5f + 0.08f * (float) Math.sin(t * 1.3f + o[5])), Draw.alpha(0xFFFFC870, 0.16f));
        }
        while (cloud < CLOUDS.length) cloud(ui, CLOUDS[cloud++], t);

        // ── the sea of clouds, far layer ──
        seaLayer(ui, t, 0.55f, 0.30f, 0.010f, 0xFFB08A84, 0.85f);

        // ── the forge island ──
        if (leftShade) {
            d.fade(0, 0, ui.w * 0.62f, ui.h, 0xE6080503, false);
            quads++;
        }
        forge(ui, t, light);

        // ── the sea of clouds near us, and two rocks close to the camera ──
        seaLayer(ui, t, 1.1f, 0.42f, 0.022f, 0xFFFFFFFF, 1f);
        near(ui, rockA, -1.02f, 0.30f, 0.34f, t, 0.4f);
        near(ui, rockB, 1.10f, 0.40f, 0.30f, t, 2.9f);

        // ── the dark edges, sparks in the air ──
        d.gradient(0, 0, ui.w, ui.h * 0.4f, 0x99080503, 0x00080503);
        d.gradient(0, ui.h * 0.55f, ui.w, ui.h * 0.45f, 0x00080503, Draw.alpha(0xFF080503, 0.85f - 0.45f * camLift)); // the clouds below keep their light
        quads += 2;
        Backdrop.moon(ui, zoom, px, py);
        if (Christmas.on()) Christmas.snow(ui, 1f);
        else embers(ui, t);
    }

    /** A darker veil over the scene where a screen puts a lot of text (0 = none). */
    public static void shade(Ui ui, float strength) {
        ui.d.fill(0, 0, ui.w, ui.h, Draw.alpha(0xFF080503, strength));
    }

    // ───────────── the pieces ─────────────

    private static float clamp(float v, float lo, float hi) {
        return v < lo ? lo : Math.min(v, hi);
    }

    /** A piece of the atlas `h` units tall with its upper left corner at (x, y) – placed between pixels, so it glides. */
    private static void piece(Draw d, int[] r, float x, float y, float h, int argb) {
        if (quads >= MAX_QUADS || (argb >>> 24) == 0) return;
        quads++;
        d.push();
        d.translate(x, y);
        d.scale(h / r[3]);
        d.g.image(TEX, 0, 0, r[2], r[3], r[0], r[1], r[2], r[3], texW, texH, argb);
        d.pop();
    }

    /** A piece stretched into a rectangle (the rays of light: each at its own angle). */
    private static void stretched(Draw d, int[] r, float x, float y, float w, float h, int argb) {
        if (quads >= MAX_QUADS || (argb >>> 24) == 0) return;
        quads++;
        d.push();
        d.translate(x, y);
        d.g.image(TEX, 0, 0, Math.round(w), Math.round(h), r[0], r[1], r[2], r[3], texW, texH, argb);
        d.pop();
    }

    private static void glow(Draw d, float x, float y, float r, int argb) {
        if (quads >= MAX_QUADS || (argb >>> 24) == 0) return;
        quads++;
        d.push();
        d.translate(x, y);
        d.glow(0, 0, r, argb);
        d.pop();
    }

    private static void dot(Draw d, float x, float y, float r, int argb) {
        if (quads >= MAX_QUADS || (argb >>> 24) == 0) return;
        quads++;
        d.push();
        d.translate(x, y);
        d.circle(0, 0, r, argb);
        d.pop();
    }

    private static void cloud(Ui ui, float[] o, float t) {
        float k = o[3];
        float zk = 1f + (camZoom - 1f) * k;
        // the wind carries it to the right; past the edge of its world it comes back on the other side
        float wx = o[1] + t * o[5] - camX - mouseX * 0.06f;
        wx = ((wx + WRAP / 2f) % WRAP + WRAP) % WRAP - WRAP / 2f;
        int[] r = o[0] == 0 ? cloudA : cloudB;
        float h = o[4] * ui.h * zk;
        float w = h * r[2] / r[3];
        float x = ui.w / 2f + wx * k * zk * ui.h * 2.2f - w / 2f;
        float y = ui.h / 2f + (o[2] - camY - mouseY * 0.05f) * k * zk * ui.h - h / 2f;
        if (x + w < 0 || x > ui.w) return;
        piece(ui.d, r, x, y, h, Draw.alpha(0xFFFFFFFF, 0.55f + 0.4f * k));
    }

    /** One layer of the cloud sea along the bottom: it rises with the camera's lift and drifts sideways. */
    private static void seaLayer(Ui ui, float t, float depth, float height, float speed, int tint, float alpha) {
        if (camLift < 0.02f) return;
        float h = ui.h * height * (1f + (camZoom - 1f) * 0.5f);
        float w = h * sea[2] / sea[3];
        float y = ui.h - h * (0.86f * camLift) + (float) Math.sin(t * 0.3f + depth * 3f) * ui.h * 0.006f - camY * depth * ui.h * 0.25f;
        float shift = ((t * speed + (camX + mouseX * 0.06f) * depth * 0.5f) * ui.h) % w;
        if (shift < 0) shift += w;
        int argb = Draw.alpha(tint, alpha * Math.min(1f, camLift * 1.6f));
        for (float x = -shift; x < ui.w; x += w - 1f) piece(ui.d, sea, x, y, h, argb);
        // under the clouds' edge the screen stays cloud-coloured
        float under = y + h * 0.9f;
        if (under < ui.h) ui.d.fill(0, under, ui.w, ui.h - under, Draw.alpha(Draw.mix(0xFF2E1C2C, tint, 0.2f), alpha * Math.min(1f, camLift * 1.6f)));
    }

    /** A rock close to the camera: big, dark, a soft frame for the picture. */
    private static void near(Ui ui, int[] r, float ox, float oy, float height, float t, float phase) {
        float k = 1.5f;
        float zk = 1f + (camZoom - 1f) * k;
        float h = height * ui.h * zk;
        float w = h * r[2] / r[3];
        float x = ui.w / 2f + (ox - camX - mouseX * 0.06f) * k * zk * ui.h * 0.9f;
        float y = ui.h / 2f + (oy - camY - mouseY * 0.05f) * k * zk * ui.h * 0.9f + (float) Math.sin(t * 0.4f + phase) * ui.h * 0.012f;
        if (x + w < 0 || x - w > ui.w) return;
        piece(ui.d, r, x - w / 2f, y - h / 2f, h, 0xF05A4640);
    }

    /** The light of the tower's beacon: a thin ray straight up and a glow that breathes. */
    private static void beam(Draw d, float x, float y, float h, float t, int light) {
        float b = 0.6f + 0.4f * (float) Math.sin(t * 1.1f);
        glow(d, x, y, h * 0.30f, Draw.alpha(0xFFFFC870, 0.20f + 0.10f * b));
        if (quads + 2 > MAX_QUADS) return;
        quads += 2;
        d.push();
        d.translate(x, y);
        d.gradient(-h * 0.012f, -h * 1.1f, h * 0.024f, h * 1.1f, Draw.alpha(0xFFFFE2A8, 0f), Draw.alpha(0xFFFFE2A8, 0.35f + 0.2f * b));
        d.gradient(-h * 0.04f, -h * 0.8f, h * 0.08f, h * 0.8f, Draw.alpha(light, 0f), Draw.alpha(light, 0.10f + 0.06f * b));
        d.pop();
    }

    /** The forge island: the hammer rises and strikes the anvil, sparks fly, the chimney smokes, lava drips. */
    private static void forge(Ui ui, float t, int light) {
        Draw d = ui.d;
        float k = 0.9f;
        float zk = 1f + (camZoom - 1f) * k;
        float h = FORGE_H * ui.h * zk;
        float s = h / forge[3];
        float w = forge[2] * s;
        float bob = (float) Math.sin(t * 0.55f) * ui.h * 0.010f;
        float x = ui.w / 2f + (FORGE_X - camX - mouseX * 0.06f) * k * zk * ui.h - w / 2f;
        float y = ui.h / 2f + (FORGE_Y - camY - mouseY * 0.05f) * k * zk * ui.h - h / 2f + bob;
        if (x + w * 1.3f < 0 || x - w * 0.3f > ui.w) return;

        // the strike: up slowly, down in a blink, a rest on the anvil
        float cycle = (t % STRIKE_EVERY) / STRIKE_EVERY;
        float since = (cycle - STRIKE_AT) * STRIKE_EVERY; // seconds since the hammer hit (below 0: still on its way)
        float up;
        if (cycle < 0.68f) {
            float u = cycle / 0.68f;
            up = 1f - (1f - u) * (1f - u);
        } else if (cycle < STRIKE_AT) {
            float u = (cycle - 0.68f) / (STRIKE_AT - 0.68f);
            up = 1f - u * u;
        } else up = since < 0.16f ? (float) Math.sin(since / 0.16f * Math.PI) * 0.05f : 0f;
        float flash = since >= 0 ? Math.max(0f, 1f - since / 0.35f) : 0f;

        // light under the island and round the forge
        glow(d, x + w * 0.5f, y + h * 0.78f, h * 0.55f, Draw.alpha(0xFFFF8A3A, 0.16f + 0.04f * (float) Math.sin(t * 0.9f)));
        smoke(d, x + chimney[0] * s, y + chimney[1] * s, s, t);
        piece(d, forge, x, y, h, 0xFFFFFFFF);
        float flicker = 0.7f + 0.3f * (float) Math.sin(t * 7.3f) * (float) Math.sin(t * 3.1f);
        glow(d, x + door[0] * s, y + door[1] * s, 34 * s, Draw.alpha(0xFFFFB45A, 0.30f + 0.16f * flicker));
        glow(d, x + pool[0] * s, y + pool[1] * s, 60 * s, Draw.alpha(0xFFFF8A3A, 0.20f + 0.08f * (float) Math.sin(t * 1.7f)));

        // lava dripping off the end of the fall
        for (int i = 0; i < 4; i++) {
            float u = (t * 0.55f + i * 0.25f) % 1f;
            float fx = x + fall[0] * s + (float) Math.sin(i * 2.4f) * 3 * s;
            float fy = y + fall[1] * s + u * u * 90 * s;
            glow(d, fx, fy, 9 * s, Draw.alpha(0xFFFF8A3A, 0.5f * (1 - u)));
            dot(d, fx, fy, 2.4f * s, Draw.alpha(0xFFFFD98A, 1 - u));
        }

        // the hammer over the anvil
        float ax = x + anvil[0] * s;
        float ay = y + anvil[1] * s;
        float hx = ax - face[0] * s;
        float hy = ay - face[1] * s - up * 70 * s - 3 * s;
        glow(d, ax, ay - up * 60 * s - 30 * s, 70 * s, Draw.alpha(0xFFFFB45A, 0.14f + 0.10f * flash));
        piece(d, hammer, hx, hy, hammer[3] * s, 0xFFFFFFFF);
        if (flash > 0f) {
            glow(d, ax, ay, (40 + 90 * (1 - flash)) * s, Draw.alpha(0xFFFFE2A8, 0.75f * flash));
            glow(d, ax, ay, 150 * s, Draw.alpha(0xFFFF9A44, 0.22f * flash));
        }
        // sparks: each flies out from the anvil, slows, falls and dies
        if (since >= 0 && since < 1.3f) {
            for (int i = 0; i < 18; i++) {
                long seed = (i * 2654435761L + 12345) & 0xFFFFFFL;
                float life = 0.7f + (seed % 60) / 100f;
                if (since > life) continue;
                float ang = (float) (Math.PI * (0.08f + 0.84f * ((seed >> 4) % 1000) / 1000f));
                float speed = (150 + (seed >> 9) % 170) * s;
                float drag = 1f - (float) Math.exp(-since * 2.6f);
                float sx = ax + (float) Math.cos(ang) * speed * drag / 2.6f * 1.6f;
                float sy = ay - (float) Math.sin(ang) * speed * drag / 2.6f * 1.4f + 150 * s * since * since;
                float a = 1f - since / life;
                glow(d, sx, sy, 7 * s, Draw.alpha(0xFFFF9A44, 0.55f * a));
                dot(d, sx, sy, (1.4f + (seed % 3) * 0.5f) * s * (0.6f + 0.4f * a), Draw.alpha(0xFFFFF0C8, a));
            }
        }
    }

    /** Smoke out of the chimney: soft dark puffs that rise, grow, lean with the wind and thin out; an ember now and then. */
    private static void smoke(Draw d, float x, float y, float s, float t) {
        for (int i = 0; i < 7; i++) {
            float u = (t * 0.16f + i / 7f) % 1f;
            float px = x + (u * 46 + (float) Math.sin(u * 5f + i * 1.9f) * 7) * s;
            float py = y - u * 120 * s;
            float a = Math.min(1f, u * 7f) * (1f - u);
            glow(d, px, py, (12 + 34 * u) * s, Draw.alpha(0xFF2A1A1C, 0.62f * a));
        }
        for (int i = 0; i < 3; i++) {
            float u = (t * 0.33f + i * 0.37f) % 1f;
            float px = x + (u * 30 + (float) Math.sin(u * 9f + i * 2.2f) * 9) * s;
            dot(d, px, y - u * 90 * s, 1.6f * s, Draw.alpha(0xFFFFC27A, 1f - u));
        }
    }

    /** Embers rising through the whole picture, the near ones bigger and faster. */
    private static void embers(Ui ui, float t) {
        Draw d = ui.d;
        for (int i = 0; i < 44; i++) {
            long seed = (i * 2654435761L) & 0xFFFFFFL;
            float depth = 0.5f + (seed % 100) / 100f;         // 0.5 far … 1.5 near
            float speed = (7f + seed % 15) * depth;
            float travel = ui.h + 60;
            float y = ui.h + 20 - ((t * speed + (seed % 997) * 3f) % travel);
            float x = ((seed * 31 % 1000) / 1000f * (ui.w + 80) - 40 - (camX + mouseX * 0.06f) * depth * ui.h * 0.35f) % (ui.w + 80);
            if (x < -40) x += ui.w + 80;
            x += (float) Math.sin(t * 0.7f + i) * 10f * depth;
            float life = Math.max(0f, 1f - (ui.h + 20 - y) / travel);
            float r = (2.2f + seed % 3) * depth;
            int c = i % 3 == 0 ? Theme.accentLight() : Theme.accent();
            glow(d, x, y, r * 3.2f, Draw.alpha(c, 0.22f * life));
            dot(d, x, y, r * 0.42f, Draw.alpha(0xFFFFE9CF, 0.75f * life));
        }
    }
}
