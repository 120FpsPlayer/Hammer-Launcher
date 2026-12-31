package pl.hammershop.client.core;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.ui.Font;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * An item as plain quads of our own, the way the game builds it from its model file: a flat picture given a thickness, or
 * boxes. Reforged item skins are drawn from it (the game's own drawing knows only one picture for everybody), the soft
 * light round a glowing item is laid out after it, and the big picture of „Kuźnia stylów” is made of it.
 *
 * <p>Space: one block is 1, the item fills 0 … 1, y grows upwards. Quads as in {@link Cosmetics}: four vertices of
 * {@link Cosmetics#STRIDE} numbers (x, y, z, u, v, the normal), u and v 0 … 1 on the whole picture (one frame of it).
 */
public final class ItemMesh {
    /** The quads with one picture. texture: "namespace:item/name"; glow: at full brightness whatever the light is. */
    public record Layer(String texture, float[] quads, boolean glow) {
    }

    private static final float PX = 1 / 16f;

    public final List<Layer> layers;
    /** Where a hand holds it: the model's "display" – {rotation x, y, z (degrees), translation (blocks), scale}. */
    private final Map<String, float[]> display;
    /** It is a flat picture with a thickness (its light can be laid round its outline). */
    public final boolean flat;

    private ItemMesh(List<Layer> layers, Map<String, float[]> display, boolean flat) {
        this.layers = List.copyOf(layers);
        this.display = display;
        this.flat = flat;
    }

    // ───────────── reading a model ─────────────

    /** The model "namespace:item/name" with everything its parents say; null when it cannot be made of plain quads. */
    public static ItemMesh load(Platform.Textures files, String model) {
        try {
            Map<String, float[]> display = new HashMap<>();
            Map<String, String> pictures = new HashMap<>();
            JsonArray elements = null;
            boolean flat = false;
            String at = model;
            for (int deep = 0; at != null && deep < 8; deep++) {
                String[] id = split(at);
                if (id[1].equals("builtin/generated") || id[1].equals("item/generated")) flat = elements == null;
                if (id[1].startsWith("builtin/")) break;
                String text = files.text(id[0] + ":models/" + id[1] + ".json");
                if (text == null) break;
                JsonObject o = Json.parse(text).getAsJsonObject();
                if (o.get("display") instanceof JsonObject d) for (Map.Entry<String, JsonElement> e : d.entrySet()) if (e.getValue() instanceof JsonObject t) display.putIfAbsent(e.getKey(), transform(t));
                if (o.get("textures") instanceof JsonObject t) for (Map.Entry<String, JsonElement> e : t.entrySet()) if (e.getValue().isJsonPrimitive()) pictures.putIfAbsent(e.getKey(), e.getValue().getAsString());
                if (elements == null && o.get("elements") instanceof JsonArray list) elements = list;
                at = o.has("parent") ? o.get("parent").getAsString() : null;
            }
            if (elements != null) return new ItemMesh(boxes(elements, pictures), display, false);
            String picture = picture(pictures, "#layer0");
            if (!flat || picture == null) return null;
            String[] id = split(picture);
            Platform.Raw raw = files.file(id[0] + ":textures/" + id[1] + ".png");
            if (raw == null) return null;
            int side = Math.min(raw.w(), raw.h()); // (an animated picture: its frames one under the other)
            return new ItemMesh(List.of(new Layer(id[0] + ":" + id[1], extrude(raw.argb(), raw.w(), raw.w() <= raw.h() ? side : raw.h()), false)), display, true);
        } catch (RuntimeException e) {
            Log.warn("Nie udało się odczytać modelu " + model, e);
            return null;
        }
    }

    /** Only where a hand holds this model (a shield or a trident of the game's own: its shape is in the game's code) – null when its file is not there. */
    public static ItemMesh held(Platform.Textures files, String model) {
        try {
            Map<String, float[]> display = new HashMap<>();
            String at = model;
            for (int deep = 0; at != null && deep < 8; deep++) {
                String[] id = split(at);
                String text = id[1].startsWith("builtin/") ? null : files.text(id[0] + ":models/" + id[1] + ".json");
                if (text == null) break;
                JsonObject o = Json.parse(text).getAsJsonObject();
                if (o.get("display") instanceof JsonObject d) for (Map.Entry<String, JsonElement> e : d.entrySet()) if (e.getValue() instanceof JsonObject t) display.putIfAbsent(e.getKey(), transform(t));
                at = o.has("parent") ? o.get("parent").getAsString() : null;
            }
            return display.isEmpty() ? null : new ItemMesh(List.of(), display, false);
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static String[] split(String id) {
        int c = id.indexOf(':');
        return c < 0 ? new String[] {"minecraft", id} : new String[] {id.substring(0, c), id.substring(c + 1)};
    }

    private static String picture(Map<String, String> pictures, String ref) {
        for (int i = 0; i < 8 && ref != null && ref.startsWith("#"); i++) ref = pictures.get(ref.substring(1));
        return ref;
    }

    private static float[] transform(JsonObject t) {
        float[] r = three(t.get("rotation"), 0), m = three(t.get("translation"), 0), s = three(t.get("scale"), 1);
        return new float[] {r[0], r[1], r[2], limit(m[0] * PX, 5), limit(m[1] * PX, 5), limit(m[2] * PX, 5), limit(s[0], 4), limit(s[1], 4), limit(s[2], 4)};
    }

    private static float limit(float v, float max) {
        return Math.max(-max, Math.min(max, v));
    }

    private static float[] three(JsonElement e, float def) {
        float[] out = {def, def, def};
        if (e instanceof JsonArray a) for (int i = 0; i < 3 && i < a.size(); i++) out[i] = a.get(i).getAsFloat();
        return out;
    }

    /**
     * Where the hand of this kind ("firstperson" / "thirdperson") holds it, as a matrix (column after column): what the
     * game does right before it draws the item, down to moving the item's middle to the hand. A left hand without words of
     * its own is the right one seen in a mirror – as in the game.
     */
    public void hold(String kind, boolean left, float[] out) {
        float[] t = display.get(kind + (left ? "_lefthand" : "_righthand"));
        if (t == null && left) t = display.get(kind + "_righthand");
        java.util.Arrays.fill(out, 0, 16, 0);
        out[0] = out[5] = out[10] = out[15] = 1;
        if (t != null) {
            int m = left ? -1 : 1;
            Cosmetics.translate(out, m * t[3], t[4], t[5]);
            // the game turns round x, then y, then z of the turned item (Rx · Ry · Rz)
            Cosmetics.rotate(out, (float) Math.toRadians(t[0]), 0, 0);
            Cosmetics.rotate(out, 0, (float) Math.toRadians(m * t[1]), 0);
            Cosmetics.rotate(out, 0, 0, (float) Math.toRadians(m * t[2]));
            Cosmetics.scale(out, t[6], t[7], t[8]);
        }
        Cosmetics.translate(out, -0.5f, -0.5f, -0.5f);
    }

    // ───────────── a flat picture with a thickness ─────────────

    private static final float FRONT = 8.5f * PX, BACK = 7.5f * PX;

    /** The game's own way to make an item of a picture: its front, its back, and a side wherever a pixel ends. */
    static float[] extrude(int[] argb, int w, int h) {
        List<float[]> quads = new ArrayList<>();
        add(quads, 0, 0, FRONT, 1, 0, FRONT, 1, 1, FRONT, 0, 1, FRONT, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1);
        add(quads, 1, 0, BACK, 0, 0, BACK, 0, 1, BACK, 1, 1, BACK, 1, 1, 0, 1, 0, 0, 1, 0, 0, 0, -1);
        // runs of pixels that end on the same line share one side
        for (int y = 0; y < h; y++) {
            for (int dir = -1; dir <= 1; dir += 2) {
                for (int x = 0; x < w; x++) {
                    if (!edge(argb, w, h, x, y, 0, dir)) continue;
                    int to = x + 1;
                    while (to < w && edge(argb, w, h, to, y, 0, dir)) to++;
                    float x0 = (float) x / w, x1 = (float) to / w, yy = 1 - (float) (dir < 0 ? y : y + 1) / h, v = (y + 0.5f) / h;
                    if (dir < 0) add(quads, x0, yy, FRONT, x1, yy, FRONT, x1, yy, BACK, x0, yy, BACK, x0, v, x1, v, x1, v, x0, v, 0, 1, 0);
                    else add(quads, x0, yy, BACK, x1, yy, BACK, x1, yy, FRONT, x0, yy, FRONT, x0, v, x1, v, x1, v, x0, v, 0, -1, 0);
                    x = to - 1;
                }
            }
        }
        for (int x = 0; x < w; x++) {
            for (int dir = -1; dir <= 1; dir += 2) {
                for (int y = 0; y < h; y++) {
                    if (!edge(argb, w, h, x, y, dir, 0)) continue;
                    int to = y + 1;
                    while (to < h && edge(argb, w, h, x, to, dir, 0)) to++;
                    float y1 = 1 - (float) y / h, y0 = 1 - (float) to / h, xx = (float) (dir < 0 ? x : x + 1) / w, u = (x + 0.5f) / w, v1 = (float) y / h, v0 = (float) to / h;
                    if (dir < 0) add(quads, xx, y0, BACK, xx, y0, FRONT, xx, y1, FRONT, xx, y1, BACK, u, v0, u, v0, u, v1, u, v1, -1, 0, 0);
                    else add(quads, xx, y0, FRONT, xx, y0, BACK, xx, y1, BACK, xx, y1, FRONT, u, v0, u, v0, u, v1, u, v1, 1, 0, 0);
                    y = to - 1;
                }
            }
        }
        return join(quads);
    }

    private static boolean edge(int[] argb, int w, int h, int x, int y, int dx, int dy) {
        if ((argb[y * w + x] >>> 24) < 26) return false;
        int nx = x + dx, ny = y + dy;
        return nx < 0 || ny < 0 || nx >= w || ny >= h || (argb[ny * w + nx] >>> 24) < 26;
    }

    private static void add(List<float[]> out, float x0, float y0, float z0, float x1, float y1, float z1, float x2, float y2, float z2, float x3, float y3, float z3,
                            float u0, float v0, float u1, float v1, float u2, float v2, float u3, float v3, float nx, float ny, float nz) {
        out.add(new float[] {x0, y0, z0, u0, v0, nx, ny, nz, x1, y1, z1, u1, v1, nx, ny, nz, x2, y2, z2, u2, v2, nx, ny, nz, x3, y3, z3, u3, v3, nx, ny, nz});
    }

    static float[] join(List<float[]> quads) {
        float[] out = new float[quads.size() * 4 * Cosmetics.STRIDE];
        int at = 0;
        for (float[] q : quads) {
            System.arraycopy(q, 0, out, at, q.length);
            at += q.length;
        }
        return out;
    }

    // ───────────── boxes ─────────────

    private static List<Layer> boxes(JsonArray elements, Map<String, String> pictures) {
        Map<String, List<float[]>> by = new LinkedHashMap<>();
        for (JsonElement e : elements) {
            JsonObject b = e.getAsJsonObject();
            float[] f = three(b.get("from"), 0), t = three(b.get("to"), 0);
            boolean glow = b.has("light_emission") && b.get("light_emission").getAsInt() > 7;
            float[] turn = null;
            if (b.get("rotation") instanceof JsonObject r && r.has("axis")) {
                float[] o = three(r.get("origin"), 8);
                String axis = r.get("axis").getAsString();
                turn = new float[] {o[0] * PX, o[1] * PX, o[2] * PX, axis.equals("x") ? 0 : axis.equals("y") ? 1 : 2, (float) Math.toRadians(r.get("angle").getAsFloat())};
            }
            float x0 = f[0] * PX, y0 = f[1] * PX, z0 = f[2] * PX, x1 = t[0] * PX, y1 = t[1] * PX, z1 = t[2] * PX;
            for (Map.Entry<String, JsonElement> face : b.getAsJsonObject("faces").entrySet()) {
                JsonObject o = face.getValue().getAsJsonObject();
                String picture = picture(pictures, o.get("texture").getAsString());
                if (picture == null || !(o.get("uv") instanceof JsonArray uv)) continue;
                float u0 = uv.get(0).getAsFloat() / 16, v0 = uv.get(1).getAsFloat() / 16, u1 = uv.get(2).getAsFloat() / 16, v1 = uv.get(3).getAsFloat() / 16;
                List<float[]> one = new ArrayList<>(1);
                switch (face.getKey()) {
                    case "south" -> add(one, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, u0, v1, u1, v1, u1, v0, u0, v0, 0, 0, 1);
                    case "north" -> add(one, x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, u0, v1, u1, v1, u1, v0, u0, v0, 0, 0, -1);
                    case "west" -> add(one, x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, u0, v1, u1, v1, u1, v0, u0, v0, -1, 0, 0);
                    case "east" -> add(one, x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, u0, v1, u1, v1, u1, v0, u0, v0, 1, 0, 0);
                    case "up" -> add(one, x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0, u0, v1, u1, v1, u1, v0, u0, v0, 0, 1, 0);
                    default -> add(one, x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, u0, v1, u1, v1, u1, v0, u0, v0, 0, -1, 0);
                }
                if (turn != null) turn(one.get(0), turn);
                String[] id = split(picture);
                by.computeIfAbsent((glow ? "*" : "") + id[0] + ":" + id[1], k -> new ArrayList<>()).add(one.get(0));
            }
        }
        List<Layer> out = new ArrayList<>();
        for (Map.Entry<String, List<float[]>> e : by.entrySet()) {
            boolean glow = e.getKey().startsWith("*");
            out.add(new Layer(glow ? e.getKey().substring(1) : e.getKey(), join(e.getValue()), glow));
        }
        return out;
    }

    private static void turn(float[] q, float[] by) {
        float cos = (float) Math.cos(by[4]), sin = (float) Math.sin(by[4]);
        int a = by[3] == 0 ? 1 : by[3] == 1 ? 2 : 0, b = by[3] == 0 ? 2 : by[3] == 1 ? 0 : 1; // the two axes it turns in
        for (int i = 0; i < q.length; i += Cosmetics.STRIDE) {
            float p = q[i + a] - by[a], r = q[i + b] - by[b], n = q[i + 5 + a], m = q[i + 5 + b];
            q[i + a] = by[a] + p * cos - r * sin;
            q[i + b] = by[b] + p * sin + r * cos;
            q[i + 5 + a] = n * cos - m * sin;
            q[i + 5 + b] = n * sin + m * cos;
        }
    }

    // ───────────── the light round it ─────────────

    /** How far the light round a flat item reaches, as a share of the item (4 of 16 pixels). */
    public static final float HALO = 0.25f;

    /**
     * The picture of the light round a flat item: white, as strong as the light is there – strongest at the outline and
     * gone {@link #HALO} away, nothing where the item itself is. size × size, the item in the middle.
     */
    public static int[] halo(int[] argb, int w, int h, int size) {
        float[] solid = new float[size * size];
        float in = 1 / (1 + 2 * HALO);
        for (int y = 0; y < size; y++) {
            for (int x = 0; x < size; x++) {
                float u = ((x + 0.5f) / size - 0.5f) / in + 0.5f, v = ((y + 0.5f) / size - 0.5f) / in + 0.5f;
                if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
                solid[y * size + x] = (argb[(int) (v * h) * w + (int) (u * w)] >>> 24) >= 26 ? 1 : 0;
            }
        }
        // twice softened: a tight bright line and a wide faint one
        float[] near = blur(blur(solid, size, size / 40), size, size / 40), far = blur(blur(solid, size, size / 13), size, size / 13);
        int[] out = new int[size * size];
        for (int i = 0; i < out.length; i++) {
            float a = Math.min(1, near[i] * 0.75f + far[i] * 1.05f);
            int x = i % size, y = i / size, rim = Math.min(Math.min(x, y), Math.min(size - 1 - x, size - 1 - y));
            a *= Math.min(1, rim / (size * 0.08f)); // never cut off by the edge of the picture
            out[i] = Math.round(255 * a) << 24 | 0xFFFFFF;
        }
        return out;
    }

    private static float[] blur(float[] in, int size, int r) {
        if (r < 1) r = 1;
        float[] mid = new float[in.length], out = new float[in.length];
        for (int pass = 0; pass < 2; pass++) {
            float[] from = pass == 0 ? in : mid, to = pass == 0 ? mid : out;
            int step = pass == 0 ? 1 : size, line = pass == 0 ? size : 1;
            for (int a = 0; a < size; a++) {
                float sum = 0;
                for (int b = -r; b < size; b++) {
                    if (b + r < size) sum += from[a * line + (b + r) * step];
                    if (b - r - 1 >= 0) sum -= from[a * line + (b - r - 1) * step];
                    if (b >= 0) to[a * line + b * step] = Math.max(0, sum) / (2 * r + 1);
                }
            }
        }
        return out;
    }

    /** The one quad the {@link #halo} is drawn on: through the middle of the item, so the item covers its inside. */
    public static final float[] HALO_QUAD = {
            -HALO, -HALO, 0.5f, 0, 1, 0, 0, 1, 1 + HALO, -HALO, 0.5f, 1, 1, 0, 0, 1, 1 + HALO, 1 + HALO, 0.5f, 1, 0, 0, 0, 1, -HALO, 1 + HALO, 0.5f, 0, 0, 0, 0, 1};

    /**
     * The same quads a little bigger all round (blocks): each one lifted off its face and stretched past its edges by
     * `by` – drawn faintly in the glow's colour, a few of these make a soft shell of light round boxes and wings.
     */
    public static float[] shell(float[] quads, float by) {
        float[] out = quads.clone();
        int s = Cosmetics.STRIDE;
        for (int q = 0; q + 4 * s <= quads.length; q += 4 * s) {
            float cx = 0, cy = 0, cz = 0;
            for (int i = 0; i < 4; i++) {
                cx += quads[q + i * s] / 4;
                cy += quads[q + i * s + 1] / 4;
                cz += quads[q + i * s + 2] / 4;
            }
            for (int i = 0; i < 4; i++) {
                int at = q + i * s;
                float dx = quads[at] - cx, dy = quads[at + 1] - cy, dz = quads[at + 2] - cz, l = (float) Math.sqrt(dx * dx + dy * dy + dz * dz);
                if (l < 1e-6f) continue;
                out[at] += quads[at + 5] * by + dx / l * by * 1.3f;
                out[at + 1] += quads[at + 6] * by + dy / l * by * 1.3f;
                out[at + 2] += quads[at + 7] * by + dz / l * by * 1.3f;
            }
        }
        return out;
    }

    /** The silhouettes of the two things that are models of the game's own code: {what of 32 × 32 is solid, the quad it lies on}. */
    private static final int SIL = 32;

    /**
     * The light round a shield, a trident (its outline from the front, as the game holds it) or a cape: the picture – as from
     * {@link #halo} – and the quad it is drawn on. null for any other slot.
     */
    public static Light outline(String slot, int size) {
        int[] solid = new int[SIL * SIL];
        float cy;
        if (ItemSkins.SHIELD.equals(slot)) {
            for (int y = 5; y < 27; y++) for (int x = 10; x < 22; x++) solid[y * SIL + x] = -1;
            cy = 0;
        } else if (ItemSkins.TRIDENT.equals(slot)) {
            for (int y = 2; y < 31; y++) for (int x = 15; x < 17; x++) solid[y * SIL + x] = -1;
            for (int y = 3; y < 9; y++) for (int x : new int[] {12, 13, 18, 19}) solid[y * SIL + x] = -1;
            for (int x = 12; x < 20; x++) solid[8 * SIL + x] = solid[9 * SIL + x] = -1;
            cy = -10;
        } else if (Forge.CAPE.equals(slot)) {
            // a cape hangs down from its middle's top edge (y grows downwards there)
            for (int y = 8; y < 24; y++) for (int x = 11; x < 21; x++) solid[y * SIL + x] = -1;
            cy = 8;
        } else return null;
        float half = SIL / 32f * (1 + 2 * HALO), z = ItemSkins.SHIELD.equals(slot) ? 1.5f / 16 : Forge.CAPE.equals(slot) ? -0.5f / 16 : 0, y0 = cy / 16 - half, y1 = cy / 16 + half;
        return new Light(halo(solid, SIL, SIL, size), new float[] {-half, y0, z, 0, 1, 0, 0, 1, half, y0, z, 1, 1, 0, 0, 1, half, y1, z, 1, 0, 0, 0, 1, -half, y1, z, 0, 0, 0, 0, 1});
    }

    // ───────────── letters ─────────────

    /**
     * Letters laid on an item: the picture of the letters (hammerclient:textures/&lt;texture&gt;.png), the quads (both sides)
     * and the same letters four times round about, a hair further in – drawn dark, they are the cut's edge.
     */
    public record Letters(String texture, float[] quads, float[] edge) {
    }

    /** A light round a thing: its picture (white, as strong as the light) and the quads it is drawn on. */
    public record Light(int[] argb, float[] quads) {
    }

    /**
     * Where letters go on each kind of item: the middle (1/16 block), which way they run (degrees from "to the right",
     * upwards), the longest they may be, how tall, how far they may be moved along that way and across it, the usual place
     * across (−100 … 100) – the launcher shows them with the same numbers (js/forgecolor.js PLACES) –, then how far in front of
     * and behind the item's middle they lie; a model has its faces in other places than a flat picture.
     */
    private static final Map<String, float[]> PLACES = Map.of(
            ItemSkins.SWORD, new float[] {9.9f, 9.9f, 45, 10.2f, 2.7f, 3, 1.1f, 0, 8.62f, 7.38f},
            ItemSkins.PICKAXE, new float[] {6.7f, 6.7f, 45, 9.4f, 2.4f, 3.4f, 2.2f, 0, 8.62f, 7.38f},
            ItemSkins.AXE, new float[] {6.3f, 6.3f, 45, 8.8f, 2.4f, 3.8f, 2.6f, 0, 8.62f, 7.38f},
            ItemSkins.BOW, new float[] {6.6f, 9.4f, 45, 9.5f, 2.3f, 2.6f, 1.8f, 0, 8.62f, 7.38f},
            ItemSkins.SHIELD, new float[] {0, 0, 0, 9.4f, 3.2f, 2.6f, 8.8f, 75, 2.42f, 0.92f},
            ItemSkins.TRIDENT, new float[] {0, -2.4f, 90, 7.4f, 1.5f, 5.4f, 0.4f, 0, 0.78f, -0.78f},
            ItemSkins.ROD, new float[] {9.9f, 9.9f, 45, 9.2f, 1.6f, 2.6f, 0.4f, 0, 8.62f, 7.38f});

    private static final Map<String, Letters> LETTERS = new HashMap<>();

    /** This engraving on an item of this slot, or null (nothing to write, or a kind of item without a place for it). font: its letters, null for the plain ones. */
    public static Letters letters(String slot, Forge.Word word, String font) {
        float[] place = PLACES.get(slot);
        if (place == null || word == null || word.text().isEmpty()) return null;
        if (LETTERS.size() > 256) LETTERS.clear();
        return LETTERS.computeIfAbsent(slot + ' ' + font + ' ' + word.at() + ' ' + word.text(), k -> lay(place, word.text(), word.at(), Font.forge(font)));
    }

    /** The middle of the words and how big they are drawn: {x, y, scale}. They move only as far as they still lie on the thing – long words less than short ones. */
    static float[] place(float[] p, Forge.Place at, float wide) {
        float along = at == null ? 0 : at.along(), across = at == null ? p[7] : at.across(), size = at == null ? 100 : at.size();
        float scale = Math.min(size / 100f, (p[3] + 1.6f) / Math.max(0.1f, wide));
        float far = Math.min(p[5], Math.max(0.4f, (p[3] + 1.6f - wide * scale) / 2f + p[5] * 0.35f));
        float a = along / 100f * far, b = across / 100f * p[6];
        double turn = Math.toRadians(p[2]);
        return new float[] {(float) (p[0] + a * Math.cos(turn) - b * Math.sin(turn)), (float) (p[1] + a * Math.sin(turn) + b * Math.cos(turn)), scale};
    }

    private static Letters lay(float[] at, String text, Forge.Place chosen, Font.Atlas a) {
        float k = at[4] / (a.ascent + a.descent) * 1.25f;
        float[] where = place(at, chosen, a.width(text) * k);
        k *= where[2];
        double turn = Math.toRadians(at[2]);
        float cos = (float) Math.cos(turn), sin = (float) Math.sin(turn);
        List<float[]> quads = new ArrayList<>(), edge = new ArrayList<>();
        for (int side = 0; side < 2; side++) {
            // the back is written the other way, so it reads from there too
            float dir = side == 0 ? 1 : -1, z = at[8 + side] * PX;
            float pen = -a.width(text) * k / 2, top = (a.ascent + a.descent) * k / 2;
            for (int i = 0; i < text.length(); i++) {
                float[] g = a.glyph(text.charAt(i));
                if (g[2] > 0) {
                    float x0 = (pen + g[4] * k) * dir, x1 = (pen + (g[4] + g[2]) * k) * dir, y1 = top - g[5] * k, y0 = y1 - g[3] * k;
                    float u0 = g[0] / a.texW, u1 = (g[0] + g[2]) / a.texW, v0 = g[1] / a.texH, v1 = (g[1] + g[3]) / a.texH;
                    float[] q = new float[4 * Cosmetics.STRIDE];
                    float[][] c = {{x0, y0, u0, v1}, {x1, y0, u1, v1}, {x1, y1, u1, v0}, {x0, y1, u0, v0}};
                    for (int j = 0; j < 4; j++) {
                        int o = j * Cosmetics.STRIDE;
                        q[o] = (where[0] + c[j][0] * cos - c[j][1] * sin) * PX;
                        q[o + 1] = (where[1] + c[j][0] * sin + c[j][1] * cos) * PX;
                        q[o + 2] = z;
                        q[o + 3] = c[j][2];
                        q[o + 4] = c[j][3];
                        q[o + 7] = dir;
                    }
                    quads.add(q);
                    for (int corner = 0; corner < 4; corner++) {
                        float[] e = q.clone();
                        for (int j = 0; j < 4; j++) {
                            int o = j * Cosmetics.STRIDE;
                            e[o] += ((corner & 1) == 0 ? -0.17f : 0.17f) * PX;
                            e[o + 1] += (corner < 2 ? -0.17f : 0.17f) * PX;
                            e[o + 2] -= dir * 0.05f * PX;
                        }
                        edge.add(e);
                    }
                }
                pen += g[6] * k;
            }
        }
        return new Letters(a.texture, join(quads), join(edge));
    }
}
