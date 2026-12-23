package pl.hammershop.client.core;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.module.Modules;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/**
 * Tytuły nad nickiem: the small line over a player's name tag – which one somebody wears ({@link Styles#TITLE}: picked in
 * the launcher, the players around learn it from the website) and how it is drawn. A title is a picture made beforehand
 * (tools/gen_titles.py → textures/titles_pl.png, titles_en.png, laid out in assets/hammerclient/titles.json): letters in
 * two colours, a little picture of its own, for the best eight a lit plate. Here it becomes a few quads: the picture itself
 * from the size that fits how far it is, a band of light sliding over the letters every few seconds, and for the best ones
 * sparks running round the plate. The version layer (TitleRenderer) turns them to the camera and hands them to the game –
 * where the game shows the name tag, and nowhere else.
 *
 * <p>Nothing here allocates while a frame is drawn, and nothing of it goes to the game's server.
 */
public final class Titles {
    /** Blocks per pixel of the drawing (the game's name tag has 0.025 per pixel of its font). */
    public static final float SCALE = 0.0205f;
    /** The light slides over the letters once in this many seconds, for this long. */
    static final float SHINE_EVERY = 3.6f, SHINE_FOR = 0.95f;
    /** Further than this (blocks) a title is the still picture alone: the light and the sparks would only flicker. */
    static final float SHINE_RANGE = 26, SPARK_RANGE = 18;
    /** Half the band of light, and how far its top leans over its bottom (pixels). */
    private static final float BAND = 9, SLANT = 5;
    /** Sparks: this many runners round the plate, each with a tail of this many smaller ones; and glints on the picture. */
    private static final int RUNNERS = 2, TAIL = 4, GLINTS = 1;
    /** „CEO” – the one title nobody else has – gets twice the sparks. */
    private static final int OWNER_RUNNERS = 4;
    public static final int MAX_QUADS = 4 + 2 + OWNER_RUNNERS * TAIL + GLINTS;

    /** One title as its file says: the two colours (0xRRGGBB), the picture's number, a plate or not. */
    public record Title(String id, String pl, String en, int from, int to, int icon, boolean plate) {
    }

    /** Where the titles of a language lie in its picture. */
    public static final class Sheet {
        /** The texture's name in assets/hammerclient/textures. */
        public final String texture;
        public final int width, height;
        final int[][] levels;
        final int maskX, maskY, sparkX, sparkY, sparkSize;
        final Map<String, int[]> rects = new HashMap<>();

        Sheet(String lang, JsonObject o) {
            texture = "titles_" + lang;
            int[] size = ints(o.get("atlas"));
            width = size[0];
            height = size[1];
            JsonArray l = o.get("levels").getAsJsonArray();
            levels = new int[l.size()][];
            for (int i = 0; i < levels.length; i++) levels[i] = ints(l.get(i));
            int[] m = ints(o.get("mask")), s = ints(o.get("spark"));
            maskX = m[0];
            maskY = m[1];
            sparkX = s[0];
            sparkY = s[1];
            sparkSize = s[2];
            for (Map.Entry<String, JsonElement> e : o.get("rects").getAsJsonObject().entrySet()) rects.put(e.getKey(), ints(e.getValue()));
        }

        private static int[] ints(JsonElement e) {
            JsonArray a = e.getAsJsonArray();
            int[] out = new int[a.size()];
            for (int i = 0; i < out.length; i++) out[i] = a.get(i).getAsInt();
            return out;
        }
    }

    /**
     * The quads of one title, four corners each: x to the right and y up from the middle of the title's bottom edge (blocks),
     * `near` – how much of the way to the camera it stands (1 = where the title is, 0.95 = a twentieth nearer; it stays at
     * the same place on the screen, only what lies behind it is painted first), then the place in the texture; and a colour.
     */
    public static final class Shape {
        public static final int FLOATS = 5;
        public final float[] corners = new float[MAX_QUADS * 4 * FLOATS];
        public final int[] colors = new int[MAX_QUADS * 4];
        public int quads;

        private void corner(int i, float x, float y, float near, float u, float v, int color) {
            int at = (quads * 4 + i) * FLOATS;
            corners[at] = x;
            corners[at + 1] = y;
            corners[at + 2] = near;
            corners[at + 3] = u;
            corners[at + 4] = v;
            colors[quads * 4 + i] = color;
        }
    }

    private static final JsonObject FILE = load();
    /** The drawing's height (pixels) and how many texels a pixel has in the largest picture. */
    public static final int HEIGHT = number("height", 16), UNIT = number("unit", 4);
    private static final Map<String, Title> TITLES = titles();
    private static final Sheet PL = sheet("pl"), EN = sheet("en");

    private Titles() {
    }

    // ───────────── the file ─────────────

    private static JsonObject load() {
        try (InputStream in = Titles.class.getResourceAsStream("/assets/hammerclient/titles.json")) {
            if (in != null) return Json.parse(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject();
        } catch (Exception e) {
            Log.warn("Nie udało się wczytać wyglądu tytułów", e);
        }
        return new JsonObject();
    }

    private static int number(String key, int otherwise) {
        return FILE.has(key) ? FILE.get(key).getAsInt() : otherwise;
    }

    private static Map<String, Title> titles() {
        Map<String, Title> out = new HashMap<>();
        if (!FILE.has("styles")) return out;
        for (Map.Entry<String, JsonElement> e : FILE.get("styles").getAsJsonObject().entrySet()) {
            JsonObject o = e.getValue().getAsJsonObject();
            JsonArray c = o.get("colors").getAsJsonArray();
            out.put(e.getKey(), new Title(e.getKey(), o.get("pl").getAsString(), o.get("en").getAsString(),
                    Integer.parseInt(c.get(0).getAsString().substring(1), 16), Integer.parseInt(c.get(1).getAsString().substring(1), 16),
                    o.get("icon").getAsInt(), o.has("plate") && o.get("plate").getAsBoolean()));
        }
        return out;
    }

    private static Sheet sheet(String lang) {
        return FILE.has(lang) ? new Sheet(lang, FILE.get(lang).getAsJsonObject()) : null;
    }

    /** A title by its id, or null. */
    public static Title title(String id) {
        return id == null ? null : TITLES.get(id);
    }

    /** The titles in the language of the game (Polish, else English); null when the file is missing. */
    public static Sheet sheet() {
        return Fmt.comma ? PL : EN;
    }

    static Sheet sheet(boolean polish) {
        return polish ? PL : EN;
    }

    // ───────────── who wears what ─────────────

    /** The module is on: titles are drawn. */
    public static boolean on() {
        return Modules.titles != null && Modules.titles.enabled() && sheet() != null;
    }

    /** The title over a player's name now (account as 32 hex digits; self = the player's own, seen in F5), or null. */
    public static String of(String uuid, boolean self) {
        if (!on()) return null;
        if (self) return Modules.titles.own() ? Styles.own(Styles.TITLE) : null;
        return Modules.titles.others() ? Styles.other(uuid, Styles.TITLE) : null;
    }

    // ───────────── how it is drawn ─────────────

    /** „Animacja”: the light and the sparks move – not on the launcher's presets for weak computers, there a title is still. */
    public static boolean moving() {
        Config c = Hammer.config();
        return Modules.titles != null && Modules.titles.animate() && c != null && !"low".equals(c.graphics) && !"fps".equals(c.graphics);
    }

    /** How many pixels of the screen a pixel of the drawing covers, `distance` blocks away on a screen this many pixels high, with this field of view (degrees, the zoom included). */
    public static float pixels(float distance, float screenHeight, double fov) {
        double seen = fov > 1 && fov < 179 ? fov : 70;
        return (float) (SCALE * screenHeight / (2 * Math.max(0.1, distance) * Math.tan(Math.toRadians(seen) / 2)));
    }

    /** The picture to take for that: the smallest one that still has as many texels as the screen has pixels (a little less will do). */
    static int level(Sheet s, float pixels) {
        for (int i = s.levels.length - 1; i > 0; i--) if (UNIT / (float) s.levels[i][2] >= pixels * 0.86f) return i;
        return 0;
    }

    /** Half a title's width in blocks. */
    public static float half(Sheet s, String id) {
        int[] r = s.rects.get(id);
        return r == null ? 0 : r[2] / (float) UNIT * SCALE / 2;
    }

    /**
     * Lays out one title. `seconds`: a clock of the game (any start); `seed`: anything of the player, so that two titles side
     * by side do not shine in step; `alpha`: how solid it is; `distance` from the camera in blocks; `pixels` from {@link
     * #pixels}; `moving`: the light and the sparks. False when there is no such title.
     */
    public static boolean build(Shape out, Sheet s, String id, double seconds, int seed, float alpha, float distance, float pixels, boolean moving) {
        out.quads = 0;
        int[] r = s.rects.get(id);
        Title title = TITLES.get(id);
        if (r == null || title == null) return false;
        float w = r[2] / (float) UNIT;
        int level = level(s, pixels);
        int white = color(0xFFFFFF, alpha);
        float t = (float) ((seconds + (seed & 1023) * 0.0071) % SHINE_EVERY);
        float a = 0, b = 0, c = 0;
        boolean shine = moving && distance < SHINE_RANGE && t < SHINE_FOR;
        if (shine) {
            // from before the left edge to behind the right one, quick in the middle
            float u = t / SHINE_FOR;
            b = -BAND - SLANT + (w + 2 * (BAND + SLANT)) * (u * u * (3 - 2 * u));
            a = b - BAND;
            c = b + BAND;
        }
        // The game paints see-through quads from the furthest to the nearest, by their middles: the picture is cut along the
        // band, so that each part of the light lies on a part of the picture with the very same middle and comes after it.
        if (shine) {
            strip(out, s, r, w, level, -99, a, white, white, 1);
            strip(out, s, r, w, level, a, b, white, white, 1);
            strip(out, s, r, w, level, b, c, white, white, 1);
            strip(out, s, r, w, level, c, w + 99, white, white, 1);
            int lit = color(mix(0xFFFFFF, title.to, 0.10f), alpha * 0.92f), none = color(0xFFFFFF, 0);
            strip(out, s, r, w, -1, a, b, none, lit, 0.9985f);
            strip(out, s, r, w, -1, b, c, lit, none, 0.9985f);
        } else {
            strip(out, s, r, w, level, -99, w + 99, white, white, 1);
        }
        if (moving && title.plate && distance < SPARK_RANGE) sparks(out, s, title, w, seconds, seed, alpha * Math.min(1, (SPARK_RANGE - distance) / 4), distance);
        return true;
    }

    /** The part of the title between two leaning lines (x at half height, pixels) – from the picture of a level, or the light's mask (-1). */
    private static void strip(Shape out, Sheet s, int[] r, float w, int level, float from, float to, int left, int right, float near) {
        float fromTop = clamp(from + SLANT, w), fromLow = clamp(from - SLANT, w), toTop = clamp(to + SLANT, w), toLow = clamp(to - SLANT, w);
        if (toTop - fromTop < 0.01f && toLow - fromLow < 0.01f) return;
        int ox = level < 0 ? s.maskX : s.levels[level][0], oy = level < 0 ? s.maskY : s.levels[level][1], n = level < 0 ? 2 : s.levels[level][2];
        float per = UNIT / (float) n; // texels per pixel
        float u = ox + r[0] / (float) n, v = oy + r[1] / (float) n;
        float v0 = v / s.height, v1 = (v + HEIGHT * per) / s.height;
        float top = HEIGHT * SCALE;
        out.corner(0, (fromLow - w / 2) * SCALE, 0, near, (u + fromLow * per) / s.width, v1, left);
        out.corner(1, (toLow - w / 2) * SCALE, 0, near, (u + toLow * per) / s.width, v1, right);
        out.corner(2, (toTop - w / 2) * SCALE, top, near, (u + toTop * per) / s.width, v0, right);
        out.corner(3, (fromTop - w / 2) * SCALE, top, near, (u + fromTop * per) / s.width, v0, left);
        out.quads++;
    }

    /** Runners with their tails along the plate's edge, and a glint on the little picture. */
    private static void sparks(Shape out, Sheet s, Title title, float w, double seconds, int seed, float alpha, float distance) {
        if (alpha <= 0.02f) return;
        // near enough to be painted after every part of the plate, wherever along it the spark is
        float half = w * SCALE / 2;
        float near = 1 - Math.min(0.3f, (half * half / (2 * distance) + 0.02f) / distance);
        // the plate's edge, in pixels from the title's bottom left corner (gen_titles.py: x 3 … w−2, y 1 … 14 from the top)
        float x0 = 3.5f, x1 = w - 2.5f, y0 = HEIGHT - 13.5f, y1 = HEIGHT - 1.5f;
        float round = 2 * (x1 - x0) + 2 * (y1 - y0);
        double go = seconds * 34 + (seed & 255);
        int runners = Styles.OWNER_TITLES.contains(title.id) ? OWNER_RUNNERS : RUNNERS;
        for (int k = 0; k < runners; k++) {
            for (int i = 0; i < TAIL; i++) {
                float at = (float) ((go + k * round / runners - i * 3.4) % round);
                if (at < 0) at += round;
                float x, y;
                if (at < x1 - x0) {
                    x = x0 + at;
                    y = y1;
                } else if ((at -= x1 - x0) < y1 - y0) {
                    x = x1;
                    y = y1 - at;
                } else if ((at -= y1 - y0) < x1 - x0) {
                    x = x1 - at;
                    y = y0;
                } else {
                    x = x0;
                    y = y0 + at - (x1 - x0);
                }
                float fade = 1 - i / (float) TAIL;
                int c = mix(0xFFFFFF, mix(title.from, title.to, x / w), i == 0 ? 0.15f : 0.55f);
                spark(out, s, x, y, w, (i == 0 ? 9.5f : 6.5f * fade + 1.5f), near, color(c, alpha * (i == 0 ? 1 : 0.75f * fade)));
            }
        }
        for (int k = 0; k < GLINTS; k++) {
            double beat = (seconds * 0.8 + (seed & 63) * 0.13) % 2.4;
            if (beat > 0.6) continue;
            float size = (float) Math.sin(beat / 0.6 * Math.PI);
            spark(out, s, 14, HEIGHT - 4.5f, w, 11 * size, near, color(0xFFFFFF, alpha * size));
        }
    }

    private static void spark(Shape out, Sheet s, float x, float y, float w, float size, float near, int color) {
        if (size < 0.5f || out.quads >= MAX_QUADS) return;
        float h = size / 2;
        float u0 = (s.sparkX + 0.5f) / s.width, u1 = (s.sparkX + s.sparkSize - 0.5f) / s.width;
        float v0 = (s.sparkY + 0.5f) / s.height, v1 = (s.sparkY + s.sparkSize - 0.5f) / s.height;
        out.corner(0, (x - h - w / 2) * SCALE, (y - h) * SCALE, near, u0, v1, color);
        out.corner(1, (x + h - w / 2) * SCALE, (y - h) * SCALE, near, u1, v1, color);
        out.corner(2, (x + h - w / 2) * SCALE, (y + h) * SCALE, near, u1, v0, color);
        out.corner(3, (x - h - w / 2) * SCALE, (y + h) * SCALE, near, u0, v0, color);
        out.quads++;
    }

    private static float clamp(float v, float most) {
        return v < 0 ? 0 : Math.min(v, most);
    }

    private static int color(int rgb, float alpha) {
        return Math.round(Math.max(0, Math.min(1, alpha)) * 255) << 24 | rgb & 0xFFFFFF;
    }

    private static int mix(int a, int b, float t) {
        int r = Math.round((a >> 16 & 255) + ((b >> 16 & 255) - (a >> 16 & 255)) * t);
        int g = Math.round((a >> 8 & 255) + ((b >> 8 & 255) - (a >> 8 & 255)) * t);
        int l = Math.round((a & 255) + ((b & 255) - (a & 255)) * t);
        return r << 16 | g << 8 | l;
    }
}
