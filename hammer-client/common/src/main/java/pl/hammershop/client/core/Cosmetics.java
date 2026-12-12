package pl.hammershop.client.core;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import pl.hammershop.client.Hammer;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Dodatki (Hammer+): wings, a halo, hats and a pet Hammer Client draws on players, and the moving capes. What they look like
 * comes from assets/hammerclient/cosmetics.json (written by tools/gen_cosmetics.py together with the textures): boxes
 * on the head or the body – or, for a pet, in its own frame – built exactly like Minecraft builds its own models. They
 * are turned into ready quads once; the game version only moves them with the player's bones (a pet: where
 * {@link Pets} walks or flies it) and draws them. Your own come from the launcher (while Hammer+ is active, or the ones
 * unlocked there with a code), other players' from the shop's server together with their capes ({@link Capes}).
 */
public final class Cosmetics {
    public static final String WINGS = "wings";
    public static final String HALO = "halo";
    public static final String HAT = "hat";
    public static final String PET = "pet";
    public static final String TRAIL = "trail";

    /** What a player wears: a cape (null = none), wings, a halo, a hat, a pet and a trail (ids, null = none). */
    public record Look(String cape, String wings, String halo, String hat, String pet, String trail) {
        public static final Look NONE = new Look(null, null, null, null, null, null);

        /** No wings, halo, hat, pet or trail (a cape may still be there). */
        public boolean bare() {
            return wings == null && halo == null && hat == null && pet == null && trail == null;
        }
    }

    /**
     * A Hammer+ trail: particles left behind a walking player. type: end_rod, flame, small_flame, heart, snowflake or
     * dust; every: once in how many ticks of walking; count: how many at a time; size and colors (0xRRGGBB, used in
     * turn): for dust only.
     */
    public record TrailParticle(String type, int every, int count, float size, int[] colors) {
    }

    public record Trail(String id, List<TrailParticle> particles) {
    }

    /** Where a part hangs: on the player's head or body, or in a pet's own frame (a pet goes its own way). */
    /** Where a part hangs: the head, the body, a pet's root – or an arm (the props some emotes hold, {@link EmoteEffects#prop}). */
    public enum Bone { HEAD, BODY, PET, RIGHT_ARM, LEFT_ARM }

    public enum Anim {
        NONE, FLAP_LEFT, FLAP_RIGHT, BOB,
        // a pet's parts
        BODY, HEAD, TAIL, LEG_FL, LEG_FR, LEG_BL, LEG_BR, BEAT_LEFT, BEAT_RIGHT, BUZZ_LEFT, BUZZ_RIGHT
    }

    /** One piece on a bone: quads in its own space, hung at the pivot (block units) and moved by its animation. */
    public static final class Part {
        public final Bone bone;
        public final float px;
        public final float py;
        public final float pz;
        public final Anim anim;
        /** A pet's part that hangs on another one (a leg on the body): that part's index, or -1. */
        public final int parent;
        /** Per vertex: x, y, z (blocks), u, v (0–1), normal x, y, z – four vertices per quad. */
        public final float[] quads;

        Part(Bone bone, float px, float py, float pz, Anim anim, int parent, float[] quads) {
            this.bone = bone;
            this.px = px;
            this.py = py;
            this.pz = pz;
            this.anim = anim;
            this.parent = parent;
            this.quads = quads;
        }

        public int vertices() {
            return quads.length / STRIDE;
        }
    }

    /** One cosmetic: its slot (wings / halo / hat), its texture (hammerclient:textures/cosmetics/&lt;id&gt;.png) and parts. */
    public static final class Item {
        public final String id;
        public final String slot;
        /** Drawn at full brightness and see-through where the texture is (the halo's glow). */
        public final boolean glow;
        public final List<Part> parts;
        /** A pet that walks on the ground (the fox); the others fly. */
        public final boolean walks;
        /** How high a flying pet keeps above its player's feet (blocks). */
        public final float hover;

        /** The highest and the lowest point (blocks on its bone, y grows downwards). */
        public final float top;
        public final float bottom;

        Item(String id, String slot, boolean glow, List<Part> parts, boolean walks, float hover) {
            this.id = id;
            this.slot = slot;
            this.glow = glow;
            this.parts = parts;
            this.walks = walks;
            this.hover = hover;
            float t = Float.MAX_VALUE;
            float b = -Float.MAX_VALUE;
            for (Part p : parts) {
                for (int i = 1; i < p.quads.length; i += STRIDE) {
                    t = Math.min(t, p.py + p.quads[i]);
                    b = Math.max(b, p.py + p.quads[i]);
                }
            }
            top = parts.isEmpty() ? 0 : t;
            bottom = parts.isEmpty() ? 0 : b;
        }

        public String texture() {
            return "textures/cosmetics/" + id + ".png";
        }
    }

    /** A moving cape: its texture is a strip of `frames` cape pictures, one under the other, shown `fps` per second. */
    public record MovingCape(String id, int frames, int fps, String fallback) {
        /** The frame to show at this moment (the same for everybody, so all players' capes move together). */
        public int frameAt(long millis) {
            return (int) ((millis * fps / 1000) % frames);
        }
    }

    public static final int STRIDE = 8;
    private static final String FILE = "/assets/hammerclient/cosmetics.json";

    private static volatile Catalog catalog;

    private record Catalog(Map<String, Item> items, Map<String, MovingCape> capes, Map<String, Trail> trails) {
    }

    private Cosmetics() {
    }

    private static Catalog catalog() {
        Catalog c = catalog;
        if (c == null) {
            synchronized (Cosmetics.class) {
                if (catalog == null) catalog = load();
                c = catalog;
            }
        }
        return c;
    }

    private static Catalog load() {
        try (InputStream in = Cosmetics.class.getResourceAsStream(FILE)) {
            if (in == null) throw new IllegalStateException("brak " + FILE);
            return parse(JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject());
        } catch (Exception e) {
            Log.warn("Nie udało się wczytać dodatków (cosmetics.json)", e);
            return new Catalog(Map.of(), Map.of(), Map.of());
        }
    }

    /** The cosmetic with this id, or null. */
    public static Item item(String id) {
        return id == null ? null : catalog().items.get(id);
    }

    /** Every cosmetic, in the order of the file. */
    public static List<Item> items() {
        return List.copyOf(catalog().items.values());
    }

    /** The moving cape with this id, or null (a still cape, or unknown). */
    public static MovingCape movingCape(String id) {
        return id == null ? null : catalog().capes.get(id);
    }

    /** The trail with this id, or null. */
    public static Trail trail(String id) {
        return id == null ? null : catalog().trails.get(id);
    }

    /** Every trail, in the order of the file. */
    public static List<Trail> trails() {
        return List.copyOf(catalog().trails.values());
    }

    /** An id of a cosmetic of this slot – anything else is null. */
    public static String valid(String slot, String id) {
        if (TRAIL.equals(slot)) return trail(id) != null ? id : null;
        Item item = item(id);
        return item != null && item.slot.equals(slot) ? id : null;
    }

    /**
     * Your own cosmetics (from the launcher): while Hammer+ is active – or without it, each one the launcher says the
     * player owns through a code ("unlocked"). The cape is left to {@link Capes#own}.
     */
    public static Look own(Config c) {
        return own(c, Hammer.plus());
    }

    static Look own(Config c, boolean plus) {
        if (c == null) return Look.NONE;
        return new Look(null, mine(c, WINGS, c.wings, plus), mine(c, HALO, c.halo, plus), mine(c, HAT, c.hat, plus), mine(c, PET, c.pet, plus), mine(c, TRAIL, c.trail, plus));
    }

    /** A cosmetic of this slot the player may wear: with Hammer+, or owned through a code. */
    private static String mine(Config c, String slot, String id, boolean plus) {
        String v = valid(slot, id);
        return v != null && (plus || c.owns(slot, v)) ? v : null;
    }

    /**
     * Which halo `{"halo": true, "haloStyle": "halofire"}` means: the style when this client knows it, else the golden
     * one (a style from a newer version); null without a halo. Older launchers and the website say only "halo": true.
     */
    public static String haloOf(JsonObject o) {
        if (!(o.get(HALO) instanceof JsonElement h && h.isJsonPrimitive() && h.getAsJsonPrimitive().isBoolean() && h.getAsBoolean())) return null;
        String style = valid(HALO, text(o, "haloStyle"));
        return style != null ? style : valid(HALO, HALO);
    }

    /**
     * What the shop's server says one player wears: {"cape":…, "capeDesign":…, "wings":…, "halo":true, "haloStyle":…,
     * "hat":…, "pet":…, "trail":…} – unknown ids are dropped. A designed cape is "cape": "design" with its code in "capeDesign"; an
     * item cape (Przedmioty na kod) is "cape": "item/&lt;key&gt;" – its picture comes from the shop ({@link ItemCapes}).
     */
    public static Look parseLook(JsonElement e) {
        if (e == null || !e.isJsonObject()) return Look.NONE;
        JsonObject o = e.getAsJsonObject();
        String cape = text(o, "cape");
        if (Capes.DESIGN.equals(cape)) {
            String code = text(o, "capeDesign");
            cape = CapeDesign.valid(code) ? CapeDesign.PREFIX + code : null;
        } else if (cape != null && (cape.startsWith(CapeDesign.PREFIX) || !Capes.known(cape))) {
            cape = null;
        }
        return new Look(cape, valid(WINGS, text(o, "wings")), haloOf(o), valid(HAT, text(o, "hat")), valid(PET, text(o, "pet")), valid(TRAIL, text(o, "trail")));
    }

    private static String text(JsonObject o, String key) {
        JsonElement v = o.get(key);
        return v != null && v.isJsonPrimitive() && v.getAsJsonPrimitive().isString() ? v.getAsString() : null;
    }

    /** How far the golden halo goes up to float above this hat – see {@link #haloLift(Item, Item)}. */
    public static float haloLift(Item hat) {
        return haloLift(item(HALO), hat);
    }

    /** How far a halo goes up (blocks, negative = up) to float a pixel and a half above this hat; 0 = it is high enough. */
    public static float haloLift(Item halo, Item hat) {
        if (hat == null || halo == null) return 0;
        return Math.min(0, hat.top - 1.5f / 16 - halo.bottom);
    }

    // ───────────── animation ─────────────

    /**
     * Moves a part for this moment: out = {dx, dy, dz (blocks, on top of the pivot), rx, ry, rz (radians, applied z,
     * then y, then x)}. ticks: the player's age in ticks (with the partial tick, so it is smooth and every player has
     * their own rhythm); flight: 0 = on the ground, 1 = flying or falling – the wings open wide and beat fast.
     */
    public static void animate(Part p, float ticks, float flight, float[] out) {
        out[0] = out[1] = out[2] = out[3] = out[4] = out[5] = 0;
        switch (p.anim) {
            case FLAP_LEFT, FLAP_RIGHT -> {
                float f = Math.max(0, Math.min(1, flight));
                // folded back a little and beating slowly – or wide open and beating fast
                double idle = Math.sin(ticks * 2 * Math.PI / 56);
                double fast = Math.sin(ticks * 2 * Math.PI / 9);
                double fold = lerp(24 + 5 * idle, 8 + 6 * fast, f);
                double beat = lerp(-8 + 5 * idle, -6 + 28 * fast, f);
                float sign = p.anim == Anim.FLAP_LEFT ? 1 : -1;
                out[4] = (float) Math.toRadians(-fold * sign);
                out[5] = (float) Math.toRadians(beat * sign);
            }
            case BOB -> out[1] = (float) (Math.sin(ticks * 2 * Math.PI / 64) * 0.7 / 16);
            default -> {
            }
        }
    }

    // ───────────── pets ─────────────

    private static final double TAU = 2 * Math.PI;

    /**
     * Moves a pet's part for this moment, like {@link #animate} (out: dx, dy, dz in blocks, rx, ry, rz in radians, on
     * top of the part's joint – for a part with a parent, in the parent's frame). The fox trots (the diagonal legs
     * together, the body bobbing, the tail up and wagging fast), tucks its legs up in a jump, paddles in water and sits
     * down with its hind legs folded; a flyer leans into fast flight with its legs trailing and its wings beating faster.
     */
    public static void animatePet(Item item, Part p, Pets.View v, float[] out) {
        out[0] = out[1] = out[2] = out[3] = out[4] = out[5] = 0;
        float t = v.ticks;
        float a = v.amount;
        // looking round now and then while standing still: a slow turn left and right, a nod
        double lookYaw = (0.42 * Math.sin(t * TAU / 150) + 0.16 * Math.sin(t * TAU / 41)) * v.look;
        double lookPitch = 0.13 * Math.sin(t * TAU / 97) * v.look;
        if (item.walks) {
            float ground = 1 - v.air;
            switch (p.anim) {
                case BODY -> {
                    out[1] = (float) (-Math.abs(Math.sin(v.phase)) * 0.02 * a * ground * (1 - v.swim) + Math.sin(t * 0.09) * 0.003 * (1 - a));
                    // sitting: the hind end goes down to the ground (the body turns round the front legs)
                    out[3] = -0.52f * v.sit + v.lean;
                }
                case HEAD -> {
                    // stays level when the body leans or sits, looks up a little while sitting, nods with the steps
                    out[3] = (float) (0.52 * v.sit - 0.2 * v.sit - v.lean * 0.8 + Math.sin(v.phase * 2) * 0.05 * a + lookPitch - 0.25 * v.swim);
                    out[4] = (float) lookYaw;
                }
                case TAIL -> {
                    double period = 22 - 13 * a;
                    out[4] = (float) (Math.sin(t * TAU / period) * (0.2 + 0.22 * a) * (1 - 0.7 * v.sit));
                    // (a positive turn lifts it) held out while trotting, lying on the ground behind it while
                    // sitting, flat on the water while swimming
                    out[3] = (float) (0.06 * a - 0.12 * v.sit - 0.24 * v.swim);
                }
                case LEG_FL, LEG_FR, LEG_BL, LEG_BR -> {
                    boolean front = p.anim == Anim.LEG_FL || p.anim == Anim.LEG_FR;
                    double off = p.anim == Anim.LEG_FL || p.anim == Anim.LEG_BR ? 0 : Math.PI;
                    double trot = Math.sin(v.phase + off) * 0.85 * a * ground;
                    double tuck = v.air * (front ? -0.75 : 0.75);
                    double paddle = Math.sin(t * 0.85 + off) * 0.65;
                    // sitting: the front legs stay straight up, the hind legs fold forward under the body
                    double sit = front ? 0.52 * v.sit : -1.0 * v.sit;
                    out[3] = (float) ((trot + tuck) * (1 - v.swim) + paddle * v.swim + sit);
                }
                default -> {
                }
            }
            return;
        }
        switch (p.anim) {
            case BODY -> {
                out[1] = (float) (Math.sin(t * TAU / 46) * 0.035);
                out[3] = v.lean;
                switch (item.id) {
                    // the ghost sways and looks round with its whole self, the little hammer rocks, the bee wobbles
                    case "ghost" -> {
                        out[5] = (float) (Math.sin(t * TAU / 70) * 0.09);
                        out[4] = (float) lookYaw;
                        out[3] = v.lean * 0.6f + (float) lookPitch;
                    }
                    case "minihammer" -> {
                        out[5] = (float) (Math.sin(t * TAU / 58) * 0.14 * (1 - a));
                        out[4] = (float) lookYaw;
                        out[3] = v.lean * 1.1f + (float) lookPitch;
                    }
                    case "bee" -> {
                        out[5] = (float) (Math.sin(t * TAU / 17) * 0.07);
                        out[1] += (float) (Math.sin(t * TAU / 9) * 0.012);
                    }
                    default -> {
                    }
                }
            }
            case HEAD -> {
                out[3] = (float) (-v.lean * 0.7 + lookPitch);
                out[4] = (float) lookYaw;
            }
            case TAIL -> {
                out[4] = (float) (Math.sin(t * TAU / (32 - 14 * a)) * 0.28);
                out[3] = (float) (-0.25 * a - v.lean * 0.4);
            }
            case LEG_FL, LEG_FR, LEG_BL, LEG_BR -> {
                // hanging down, trailing behind in fast flight, swinging a little
                boolean front = p.anim == Anim.LEG_FL || p.anim == Anim.LEG_FR;
                out[3] = (float) (0.55 * a + Math.sin(t * 0.11 + (front ? 0 : 1.3)) * 0.08 - v.lean * 0.5);
            }
            case BEAT_LEFT, BEAT_RIGHT -> {
                float sign = p.anim == Anim.BEAT_LEFT ? 1 : -1;
                out[4] = (float) Math.toRadians(-18 * sign);
                out[5] = (float) Math.toRadians((12 + (24 + 14 * a) * Math.sin(v.flap)) * -sign);
            }
            case BUZZ_LEFT, BUZZ_RIGHT -> {
                float sign = p.anim == Anim.BUZZ_LEFT ? 1 : -1;
                out[5] = (float) Math.toRadians((14 + 22 * Math.sin(t * TAU / 2.6)) * -sign);
            }
            default -> {
            }
        }
    }

    /**
     * The matrix (column after column, like JOML's) of part `index` of a pet in the pet's frame for this moment: its
     * joint and animation, on top of its parent's. scratch: 6 floats.
     */
    public static void petMatrix(Item item, int index, Pets.View v, float[] out, float[] scratch) {
        Part p = item.parts.get(index);
        identity(out);
        if (p.parent >= 0 && p.parent < index) {
            Part q = item.parts.get(p.parent);
            animatePet(item, q, v, scratch);
            translate(out, q.px + scratch[0], q.py + scratch[1], q.pz + scratch[2]);
            rotate(out, scratch[3], scratch[4], scratch[5]);
            animatePet(item, p, v, scratch);
            translate(out, p.px - q.px + scratch[0], p.py - q.py + scratch[1], p.pz - q.pz + scratch[2]);
        } else {
            animatePet(item, p, v, scratch);
            translate(out, p.px + scratch[0], p.py + scratch[1], p.pz + scratch[2]);
        }
        rotate(out, scratch[3], scratch[4], scratch[5]);
    }

    private static void identity(float[] m) {
        java.util.Arrays.fill(m, 0);
        m[0] = m[5] = m[10] = m[15] = 1;
    }

    /** m = m · translation. */
    private static void translate(float[] m, float x, float y, float z) {
        for (int r = 0; r < 4; r++) m[12 + r] += m[r] * x + m[4 + r] * y + m[8 + r] * z;
    }

    /** m = m · Rz · Ry · Rx (the order of the game's model parts). */
    private static void rotate(float[] m, float rx, float ry, float rz) {
        if (rx == 0 && ry == 0 && rz == 0) return;
        float[][] cols = {turn(1, 0, 0, rx, ry, rz), turn(0, 1, 0, rx, ry, rz), turn(0, 0, 1, rx, ry, rz)};
        float[] old = java.util.Arrays.copyOf(m, 12);
        for (int j = 0; j < 3; j++) {
            for (int r = 0; r < 4; r++) m[j * 4 + r] = old[r] * cols[j][0] + old[4 + r] * cols[j][1] + old[8 + r] * cols[j][2];
        }
    }

    private static double lerp(double a, double b, float t) {
        return a + (b - a) * t;
    }

    // ───────────── cosmetics.json → quads ─────────────

    static Catalog parse(JsonObject root) {
        Map<String, MovingCape> capes = new LinkedHashMap<>();
        if (root.get("capes") instanceof JsonArray list) {
            for (JsonElement e : list) {
                JsonObject o = e.getAsJsonObject();
                String id = o.get("id").getAsString();
                int frames = o.get("frames").getAsInt();
                int fps = o.get("fps").getAsInt();
                if (frames >= 1 && frames <= 64 && fps >= 1 && fps <= 30) capes.put(id, new MovingCape(id, frames, fps, text(o, "fallback")));
            }
        }
        Map<String, Item> items = new LinkedHashMap<>();
        for (JsonElement e : root.getAsJsonArray("items")) {
            JsonObject o = e.getAsJsonObject();
            JsonArray size = o.getAsJsonArray("texture");
            float tw = size.get(0).getAsFloat();
            float th = size.get(1).getAsFloat();
            float density = o.get("density").getAsFloat();
            List<Part> parts = new ArrayList<>();
            for (JsonElement pe : o.getAsJsonArray("parts")) {
                Part part = part(pe.getAsJsonObject(), density, tw, th);
                Part last = parts.isEmpty() ? null : parts.get(parts.size() - 1);
                // parts that hang at the same place and move together become one (the halo's ring is one draw, not
                // twelve) – not a pet's: their parents are counted by place in the list
                if (last != null && part.bone != Bone.PET && last.bone == part.bone && last.anim == part.anim && last.px == part.px && last.py == part.py && last.pz == part.pz) {
                    float[] both = java.util.Arrays.copyOf(last.quads, last.quads.length + part.quads.length);
                    System.arraycopy(part.quads, 0, both, last.quads.length, part.quads.length);
                    parts.set(parts.size() - 1, new Part(part.bone, part.px, part.py, part.pz, part.anim, -1, both));
                } else parts.add(part);
            }
            String id = o.get("id").getAsString();
            boolean walks = "walk".equals(text(o, "move"));
            float hover = o.has("hover") ? o.get("hover").getAsFloat() : 1.5f;
            items.put(id, new Item(id, o.get("slot").getAsString(), o.has("glow") && o.get("glow").getAsBoolean(), Collections.unmodifiableList(parts), walks, hover));
        }
        Map<String, Trail> trails = new LinkedHashMap<>();
        if (root.get("trails") instanceof JsonArray list) {
            for (JsonElement e : list) {
                JsonObject o = e.getAsJsonObject();
                List<TrailParticle> particles = new ArrayList<>();
                for (JsonElement pe : o.getAsJsonArray("particles")) {
                    JsonObject po = pe.getAsJsonObject();
                    int[] colors = po.get("colors") instanceof JsonArray cl ? new int[cl.size()] : new int[0];
                    for (int i = 0; i < colors.length; i++) colors[i] = po.getAsJsonArray("colors").get(i).getAsInt() & 0xFFFFFF;
                    float size = po.has("size") ? Math.max(0.1f, Math.min(4f, po.get("size").getAsFloat())) : 1f;
                    int count = po.has("count") ? Math.max(1, Math.min(8, po.get("count").getAsInt())) : 1; // (a handful a tick at most – every player around has one)
                    particles.add(new TrailParticle(po.get("type").getAsString(), Math.max(1, po.get("every").getAsInt()), count, size, colors));
                }
                String id = o.get("id").getAsString();
                trails.put(id, new Trail(id, List.copyOf(particles)));
            }
        }
        return new Catalog(Collections.unmodifiableMap(items), Collections.unmodifiableMap(capes), Collections.unmodifiableMap(trails));
    }

    private static Part part(JsonObject o, float density, float tw, float th) {
        float[] pivot = floats(o.getAsJsonArray("pivot"));
        float[] rot = o.has("rot") ? floats(o.getAsJsonArray("rot")) : new float[3];
        float scale = o.has("scale") ? o.get("scale").getAsFloat() : 1f;
        Anim anim = switch (o.has("anim") ? o.get("anim").getAsString() : "") {
            case "flapL" -> Anim.FLAP_LEFT;
            case "flapR" -> Anim.FLAP_RIGHT;
            case "bob" -> Anim.BOB;
            case "body" -> Anim.BODY;
            case "head" -> Anim.HEAD;
            case "tail" -> Anim.TAIL;
            case "legFL" -> Anim.LEG_FL;
            case "legFR" -> Anim.LEG_FR;
            case "legBL" -> Anim.LEG_BL;
            case "legBR" -> Anim.LEG_BR;
            case "beatL" -> Anim.BEAT_LEFT;
            case "beatR" -> Anim.BEAT_RIGHT;
            case "buzzL" -> Anim.BUZZ_LEFT;
            case "buzzR" -> Anim.BUZZ_RIGHT;
            default -> Anim.NONE;
        };
        List<float[]> quads = new ArrayList<>();
        for (JsonElement be : o.getAsJsonArray("boxes")) {
            JsonObject b = be.getAsJsonObject();
            box(quads, floats(b.getAsJsonArray("origin")), floats(b.getAsJsonArray("size")), floats(b.getAsJsonArray("uv")), b.has("inflate") ? b.get("inflate").getAsFloat() : 0f,
                    b.has("mirror") && b.get("mirror").getAsBoolean(), density, tw, th);
        }
        float[] data = new float[quads.size() * 4 * STRIDE];
        double rx = Math.toRadians(rot[0]);
        double ry = Math.toRadians(rot[1]);
        double rz = Math.toRadians(rot[2]);
        int i = 0;
        for (float[] q : quads) {
            for (int v = 0; v < 4; v++) {
                int s = v * 5;
                float[] pos = turn(q[s] * scale, q[s + 1] * scale, q[s + 2] * scale, rx, ry, rz);
                float[] n = turn(q[20], q[21], q[22], rx, ry, rz);
                data[i++] = pos[0] / 16f;
                data[i++] = pos[1] / 16f;
                data[i++] = pos[2] / 16f;
                data[i++] = q[s + 3];
                data[i++] = q[s + 4];
                data[i++] = n[0];
                data[i++] = n[1];
                data[i++] = n[2];
            }
        }
        Bone bone = switch (o.get("bone").getAsString()) {
            case "head" -> Bone.HEAD;
            case "pet" -> Bone.PET;
            case "rightArm" -> Bone.RIGHT_ARM;
            case "leftArm" -> Bone.LEFT_ARM;
            default -> Bone.BODY;
        };
        int parent = o.has("parent") ? o.get("parent").getAsInt() : -1;
        return new Part(bone, pivot[0] / 16f, pivot[1] / 16f, pivot[2] / 16f, anim, parent, data);
    }

    /** Rotates like Minecraft's model parts: x first, then y, then z (R = Rz·Ry·Rx). */
    static float[] turn(double x, double y, double z, double rx, double ry, double rz) {
        double y1 = y * Math.cos(rx) - z * Math.sin(rx);
        double z1 = y * Math.sin(rx) + z * Math.cos(rx);
        double x2 = x * Math.cos(ry) + z1 * Math.sin(ry);
        double z2 = -x * Math.sin(ry) + z1 * Math.cos(ry);
        double x3 = x2 * Math.cos(rz) - y1 * Math.sin(rz);
        double y3 = x2 * Math.sin(rz) + y1 * Math.cos(rz);
        return new float[] {(float) x3, (float) y3, (float) z2};
    }

    /**
     * The quads of one box – Minecraft's ModelPart.Cube: the same corners, the same unfolded texture areas and the same
     * corner order, so a texture painted for a vanilla-style box fits. Faces without area (a flat box) are left out.
     * Each quad: 4 × (x, y, z, u, v) in model pixels, then the normal.
     */
    static void box(List<float[]> out, float[] origin, float[] size, float[] uv, float grow, boolean mirror, float density, float tw, float th) {
        float w = size[0];
        float h = size[1];
        float d = size[2];
        float x0 = origin[0] - grow;
        float y0 = origin[1] - grow;
        float z0 = origin[2] - grow;
        float x1 = origin[0] + w + grow;
        float y1 = origin[1] + h + grow;
        float z1 = origin[2] + d + grow;
        if (mirror) {
            float t = x1;
            x1 = x0;
            x0 = t;
        }
        float[][] c = {
                {x0, y0, z0}, {x1, y0, z0}, {x1, y1, z0}, {x0, y1, z0},
                {x0, y0, z1}, {x1, y0, z1}, {x1, y1, z1}, {x0, y1, z1},
        };
        float u = uv[0];
        float v = uv[1];
        float j = u;
        float k = u + d;
        float l = u + d + w;
        float m = u + d + w + w;
        float n = u + d + w + d;
        float o = u + d + w + d + w;
        float p = v;
        float q = v + d;
        float r = v + d + h;
        boolean flat = w * d > 0;
        boolean side = d * h > 0;
        boolean face = w * h > 0;
        if (flat) quad(out, c, new int[] {5, 4, 0, 1}, k, p, l, q, 0, -1, 0, mirror, density, tw, th);
        if (flat) quad(out, c, new int[] {2, 3, 7, 6}, l, q, m, p, 0, 1, 0, mirror, density, tw, th);
        if (side) quad(out, c, new int[] {0, 4, 7, 3}, j, q, k, r, -1, 0, 0, mirror, density, tw, th);
        if (face) quad(out, c, new int[] {1, 0, 3, 2}, k, q, l, r, 0, 0, -1, mirror, density, tw, th);
        if (side) quad(out, c, new int[] {5, 1, 2, 6}, l, q, n, r, 1, 0, 0, mirror, density, tw, th);
        if (face) quad(out, c, new int[] {4, 5, 6, 7}, n, q, o, r, 0, 0, 1, mirror, density, tw, th);
    }

    private static void quad(List<float[]> out, float[][] c, int[] corners, float u1, float v1, float u2, float v2, float nx, float ny, float nz, boolean mirror, float density, float tw, float th) {
        float[][] uv = {{u2, v1}, {u1, v1}, {u1, v2}, {u2, v2}};
        float[] q = new float[23];
        for (int i = 0; i < 4; i++) {
            int src = mirror ? 3 - i : i;
            float[] corner = c[corners[src]];
            q[i * 5] = corner[0];
            q[i * 5 + 1] = corner[1];
            q[i * 5 + 2] = corner[2];
            q[i * 5 + 3] = uv[src][0] * density / tw;
            q[i * 5 + 4] = uv[src][1] * density / th;
        }
        q[20] = mirror ? -nx : nx;
        q[21] = ny;
        q[22] = nz;
        out.add(q);
    }

    private static float[] floats(JsonArray a) {
        float[] out = new float[a.size()];
        for (int i = 0; i < out.length; i++) out[i] = a.get(i).getAsFloat();
        return out;
    }
}
